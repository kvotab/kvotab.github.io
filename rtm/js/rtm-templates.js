/* ==========================================================================
   RTM.HTML: MODELS TO BEGIN FROM

   A model of one's own begins with a text that runs. Each of these asks a
   few things a person knows -- how long the column is, how fast the water
   goes, how long half of it lasts -- and writes the model text they come to:
   short, with a comment for whoever has never seen the language, and run as
   it stands. The text is the model. There is no form behind it to go back to.

     TEMPLATES            [{ id, name, says, draws, asks, make }] in the order
                          they are shown: what it is called, one sentence, what
                          its chart shows, what it asks, and
                          make(values) -> { text, view }
     asksOf(id)           what one asks: [{ key, label, def, hint, unit, of }]
     make(id, answers)    the text and the view its first run opens on, or
                          { faults: [{ key, said }] } where an answer is none

   An answer is what was typed, and where it has a unit the unit chosen
   beside it: { length: '50', 'length.unit': 'cm' }. One left out is the one
   that stands in the box from the start.

   Units: the text is written in the units of the language -- metres, mol/L
   and the time unit the answers are in -- and says in a comment what was
   answered where that is another.

   rtm/tests/test-templates.js compiles and runs every one of them, with the
   answers they start with and with others, and holds what comes out against
   what is known of it without this page.

   One global, RtmTemplates.
   ========================================================================== */
(function (root, factory) {
  const api = factory();
  root.RtmTemplates = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /* ---------------------------------------------------------------------
     Units, and numbers as a person writes them
     --------------------------------------------------------------------- */
  // The units of time the language has, by what the menus call them: its word, its seconds, and one of it.
  const TIMES = {
    seconds: { word: 'second', s: 1, a: 'a second' },
    minutes: { word: 'minute', s: 60, a: 'a minute' },
    hours: { word: 'hour', s: 3600, a: 'an hour' },
    days: { word: 'day', s: 86400, a: 'a day' },
    years: { word: 'year', s: 31557600, a: 'a year' },
  };
  const LENGTHS = { m: 1, cm: 0.01, mm: 0.001 };
  const AMOUNTS = { 'mmol/L': 1e-3, 'µmol/L': 1e-6, 'mol/L': 1 };
  const MOLALITIES = { 'mmol/kg': 1e-3, 'µmol/kg': 1e-6, 'mol/kg': 1 };
  // A speed: its length, and the unit of time the model is then written in.
  const SPEEDS = {
    'm a day': [1, 'days'], 'm a year': [1, 'years'], 'cm an hour': [0.01, 'hours'], 'cm a day': [0.01, 'days'], 'm a second': [1, 'seconds'],
  };
  const DIFFUSIVITIES = { 'm²/s': [1, 'seconds'], 'cm²/s': [1e-4, 'seconds'], 'm² a year': [1, 'years'] };

  /** A number as it is written in a model: at most six figures, and with an exponent where nought after nought would be counted. */
  function num(x) {
    const v = Number(x.toPrecision(6));
    if (v !== 0 && (Math.abs(v) < 1e-3 || Math.abs(v) >= 1e6)) return v.toExponential().replace('e+', 'e');
    return String(v);
  }
  /** The next even number up: 1, 1.5, 2, 3, 4, 5, 6 or 8 times a power of ten. */
  function even(x) {
    const p = 10 ** Math.floor(Math.log10(x) + 1e-9);
    const m = [1, 1.5, 2, 3, 4, 5, 6, 8, 10].find((k) => k >= (x / p) * (1 - 1e-9));
    return Number((m * p).toPrecision(3));
  }
  /** The unit of time in which so many seconds are a number to read, 1 to 200 or thereabouts. */
  function timeFor(seconds) {
    const order = ['years', 'days', 'hours', 'minutes'];
    return order.find((u) => seconds >= 2 * TIMES[u].s) || 'seconds';
  }

  const row = (said, comment, at = 24) => (comment ? `${said.length > at - 2 ? `${said}  ` : said.padEnd(at)}# ${comment}` : said);
  const lines = (...xs) => xs.flat().filter((x) => x !== null).join('\n');

  /* ---------------------------------------------------------------------
     The templates
     --------------------------------------------------------------------- */
  const name = (key, label, def, hint) => ({ key, label, def, hint, kind: 'name' });
  const number = (key, label, def, units, hint, more) => ({ key, label, def: String(def), hint, kind: 'number',
    ...(units ? { units: Object.keys(units[0]), unit: units[1] } : {}), ...more });
  const choice = (key, label, of, hint) => ({ key, label, of, def: of[0][0], hint, kind: 'choice' });

  const TEMPLATES = [
    {
      id: 'beaker',
      name: 'A stirred beaker',
      says: 'One substance turns into another in a water that is the same everywhere.',
      draws: 'how much there is of both, against time',
      asks: [
        name('from', 'What turns', 'A'),
        name('into', 'into what', 'B'),
        number('start', 'There is at the start', 1, [AMOUNTS, 'mmol/L']),
        number('half', 'Half of it has turned after', 1, [TIMES, 'hours'], 'its half-life'),
      ],
      make(v) {
        const t = TIMES[v['half.unit']];
        const c0 = v.start * AMOUNTS[v['start.unit']];
        const k = Math.LN2 / v.half;
        const [a, b] = [v.from, v.into];
        const w = Math.max(a.length, b.length, 4) + 2;
        return { text: lines(
          `## ${a} turns into ${b}`,
          `# A stirred beaker: what is in it is the same everywhere, so there is only time.`,
          `# ${a} turns into ${b} at a rate that goes with how much ${a} is left.`,
          '# Everything after a # is a comment.',
          '',
          '<SETTINGS>',
          row('MODE = batch', 'one stirred water, no transport'),
          row(`TEND = ${num(even(5 * v.half))}`, 'how long to run, in the unit below'),
          `TIME_UNIT = ${t.word}`,
          'CONC_UNIT = mol/L',
          '',
          '<SPECIES>',
          row(`${a.padEnd(w)}${num(c0)}`, `a name, then how much there is at the start${v['start.unit'] === 'mol/L' ? '' : `: ${num(v.start)} ${v['start.unit']}`}`),
          `${b.padEnd(w)}0`,
          '',
          '<REACTIONS>',
          row(`${a} => ${b}, k = ${num(k)}`, `${t.a}: ln(2) divided by the half-life, ${num(v.half)} ${v.half === 1 ? t.word : v['half.unit']}`),
          '',
          '# What to try: a third substance that this one turns into in its turn,',
          `# ${b} => C, k = ${num(k / 5)}   with a line for C under <SPECIES>.`,
        ), view: { tab: 'time', picked: [a, b], cell: 0, logT: false, logY: false } };
      },
    },

    {
      id: 'column',
      name: 'A column water flows through',
      says: 'A tracer that goes with the water, and a substance that sticks on the way.',
      draws: 'how far the two have come, against distance',
      asks: [
        number('length', 'The column is', 1, [LENGTHS, 'm'], 'long'),
        number('speed', 'The water moves', 0.1, [SPEEDS, 'm a day'], 'the water itself, between the grains'),
        number('spread', 'On the way it spreads by', 0.02, [LENGTHS, 'm'], 'the dispersivity: a tenth of the length or less, as a rule'),
        number('held', 'The other is held back', 4, null, 'times: 1 is not at all, 4 goes a quarter as fast', { least: 1 }),
        number('comes', 'The water that comes in holds', 1, [AMOUNTS, 'mmol/L'], 'of each'),
      ],
      make(v) {
        const L = v.length * LENGTHS[v['length.unit']];
        const [per, unit] = SPEEDS[v['speed.unit']];
        const t = TIMES[unit];
        const u = v.speed * per;
        const a = v.spread * LENGTHS[v['spread.unit']];
        const c = v.comes * AMOUNTS[v['comes.unit']];
        // Upwinding spreads by half a cell's length on its own: cells enough that this is an eighth of what is asked for, as far as 400 go.
        const cells = Math.min(400, Math.max(50, Math.ceil((4 * L) / a / 10) * 10));
        const through = L / u;
        const tend = even(1.4 * v.held * through);
        const D = a * u;
        const times = [0.25, 0.5, 1].map((x) => num(Number((x * through).toPrecision(2)))).concat(num(Number((v.held * through * 0.75).toPrecision(2))));
        return { text: lines(
          '## A column water flows through',
          '# Water comes in at the left end with a tracer, which goes with it, and with a',
          '# substance that sticks to the grains on the way and so comes later.',
          `# The water needs ${num(through)} ${through === 1 ? t.word : unit} to go through.`,
          '',
          '<SETTINGS>',
          row('MODE = transport', 'a row of cells, one after the other'),
          row(`CELLS = ${cells}`, cells < (4 * L) / a ? 'as many as is quick: more would keep the fronts sharper' : 'enough that the grid adds an eighth to the spreading, at most'),
          row(`LENGTH = ${num(L)}`, 'm'),
          'DIFFUSION = 1',
          'ADVECTION = 1',
          row(`VELOCITY = ${num(u)}`, `m ${t.a}, from left to right: the water's own speed`),
          row('LEFT = robin', 'what the water brings comes in, and nothing goes back out'),
          row('RIGHT = free', 'what reaches the right end leaves with the water'),
          row(`TEND = ${num(tend)}`, 'how long to run, in the unit below'),
          `TIME_UNIT = ${t.word}`,
          'CONC_UNIT = mol/L',
          '',
          '<SPECIES>',
          '# name    start  spreading   in the water that comes in',
          `Tracer    0      D=${num(D)}`.padEnd(29) + `left=${num(c)}`,
          `${`Held      0      D=${num(D)}`.padEnd(29)}left=${num(c)}  R=${num(v.held)}`,
          `# D is the spreading, m2 ${t.a}: the dispersivity, ${num(a)} m, times the speed.`,
          `# R holds back: ${num(v.held)} is as if it went by ${num(Number((100 / v.held).toPrecision(3)))} % of the water's speed.`,
          '',
          '<REACTIONS>',
          '# Nothing reacts. A line such as  Held => , k = 0.05  lets it break down.',
        ), view: { tab: 'profile', picked: ['Tracer', 'Held'], cell: cells - 1, logT: false, logY: false,
          profile: { species: '*ticked', times: times.join(' '), log: false } } };
      },
    },

    {
      id: 'mineral',
      name: 'A mineral dissolving',
      says: 'A solid in pure water, dissolving until the water can hold no more.',
      draws: 'what is dissolved, and how near to saturation it is, against time',
      asks: [
        choice('which', 'The mineral', [['Gypsum', 'Gypsum'], ['Halite', 'Halite, rock salt'], ['Fluorite', 'Fluorite'], ['Quartz', 'Quartz']]),
        number('there', 'There is', 100, [MOLALITIES, 'mmol/kg'], 'to a kilogram of water'),
        number('fast', 'In pure water as much dissolves as', 10, [MOLALITIES, 'mmol/kg'], 'in the time below'),
        number('per', 'in', 1, [TIMES, 'hours'], 'slower the nearer the water is to saturation'),
      ],
      make(v) {
        // What each is made of, and its constant at 25 °C, as phreeqc.dat has it.
        const MINERALS = {
          Gypsum: { gives: ['Ca+2', 'SO4-2'], is: 'Gypsum', eq: 'Ca+2 + SO4-2 + 2 H2O', logK: -4.58, holds: 0.0107, activity: true },
          Halite: { gives: ['Na+', 'Cl-'], is: 'Halite', eq: 'Na+ + Cl-', logK: 1.57, holds: 6.1, activity: false },
          Fluorite: { gives: ['Ca+2', '2 F-'], is: 'Fluorite', eq: 'Ca+2 + 2 F-', logK: -10.6, holds: 2.0e-4, activity: true },
          Quartz: { gives: ['H4SiO4'], is: 'Quartz + 2 H2O', eq: 'H4SiO4', logK: -3.98, holds: 1.05e-4, activity: false },
        };
        const m = MINERALS[v.which];
        const t = TIMES[v['per.unit']];
        const there = v.there * MOLALITIES[v['there.unit']];
        const k = (v.fast * MOLALITIES[v['fast.unit']]) / v.per;
        const goes = Math.min(there, m.holds);
        const made = m.gives.map((x) => x.replace(/^2 /, ''));
        const w = Math.max(v.which.length, ...made.map((x) => x.length)) + 3;
        return { text: lines(
          `## ${v.which} dissolving in pure water`,
          `# ${v.which} dissolves at a rate that falls as the water fills with it, and stops`,
          `# where the water is saturated: its saturation index, SI, is then 0.`,
          ...(there < m.holds ? ['# There is less of it here than the water could hold, so all of it goes.'] : []),
          ...(v.which === 'Gypsum' ? ['# A real water holds half as much again: its calcium and sulfate also pair up.',
            '# New… > A water from PHREEQC has such pairs.'] : []),
          '',
          '<SETTINGS>',
          row('MODE = batch', 'one stirred water, no transport'),
          row(`TEND = ${num(even((6 * goes) / k))}`, 'how long to run, in the unit below'),
          `TIME_UNIT = ${t.word}`,
          row('CONC_UNIT = mol/kgw', 'to a kilogram of water'),
          m.activity ? row('ACTIVITY = davies', 'the charges in the water count: it holds more for them') : null,
          '',
          '<SPECIES>',
          ...made.map((x) => `${x.padEnd(w)}0`),
          row(`${v.which.padEnd(w)}${num(there)}  mineral`, 'the solid'),
          '',
          '<PHASES>',
          `${m.is} <=> ${m.eq}, logK = ${m.logK}`,
          '',
          '<PARAMETERS>',
          row(`k   all   ${num(k)}`, `mol/kgw ${t.a}, in pure water`),
          '',
          '<REACTIONS>',
          '# SR is the saturation ratio: 0 in pure water, 1 where the water is saturated.',
          `${v.which} => ${m.gives.join(' + ')}, r = k*(1 - SR(${v.which}))`,
        ), view: { tab: 'time', picked: [made[0], v.which], cell: 0, logT: false, logY: false } };
      },
    },

    {
      id: 'slab',
      name: 'Diffusion into a slab',
      says: 'Something spreads from a water into a still material: clay, concrete, rock, a film.',
      draws: 'how deep it has come, against distance',
      asks: [
        choice('layers', 'The slab is', [['one', 'one material'], ['two', 'two layers']]),
        number('depth', 'It is', 5, [LENGTHS, 'cm'], 'thick; each layer half of it'),
        number('D', 'It spreads in the pores by', 2e-10, [DIFFUSIVITIES, 'm²/s'], 'the diffusivity; the second layer has a tenth of it'),
        number('pores', 'Of the material are pores', 0.3, null, 'the porosity, 0 to 1', { most: 1 }),
        number('outside', 'The water outside holds', 1, [AMOUNTS, 'mmol/L'], 'all the time'),
      ],
      make(v) {
        const L = v.depth * LENGTHS[v['depth.unit']];
        const [per, unit] = DIFFUSIVITIES[v['D.unit']];
        const perSecond = (v.D * per) / TIMES[unit].s;
        const two = v.layers === 'two';
        // Until it has come through one material: a third of L²/D; through two layers, the slower one decides.
        const seconds = (0.3 * L * L) / perSecond * (two ? 3 : 1);
        const tu = timeFor(seconds);
        const t = TIMES[tu];
        const D = perSecond * t.s;
        const tend = even(seconds / t.s);
        const c = v.outside * AMOUNTS[v['outside.unit']];
        const half = num(L / 2);
        const times = [0.01, 0.05, 0.2, 1].map((x) => num(Number((x * tend).toPrecision(2)))).join(' ');
        return { text: lines(
          two ? '## Diffusion through two layers' : '## Diffusion into a slab',
          '# A still material with a water of a steady concentration at its left side.',
          '# Nothing flows: what is dissolved spreads through the water in the pores.',
          two ? '# The second layer is tighter: fewer pores, and slower to get through.' : null,
          '',
          '<SETTINGS>',
          row('MODE = transport', 'a row of cells, one after the other'),
          `CELLS = ${two ? 80 : 60}`,
          row(`LENGTH = ${num(L)}`, 'm: how thick it is'),
          'DIFFUSION = 1',
          row(`POROSITY = ${two ? 'pores' : num(v.pores)}`, two ? 'given for each layer below' : 'the part of the material that is water'),
          row('LEFT = dirichlet', 'the water at this side keeps what left= says'),
          row('RIGHT = neumann', 'closed: nothing passes the other side'),
          row(`TEND = ${num(tend)}`, 'how long to run, in the unit below'),
          `TIME_UNIT = ${t.word}`,
          'CONC_UNIT = mol/L',
          '# GEOMETRY = sphere makes a ball of it, from its middle outwards.',
          '',
          two ? '<PARAMETERS>' : null,
          two ? '# name    where          value' : null,
          two ? `pores     0-${half}m`.padEnd(25) + num(v.pores) : null,
          two ? `pores     ${half}-${num(L)}m`.padEnd(25) + num(v.pores / 3) : null,
          two ? row(`${`Dp        0-${half}m`.padEnd(25)}${num(D)}`, `m2 ${t.a}`, 38) : null,
          two ? `Dp        ${half}-${num(L)}m`.padEnd(25) + num(D / 10) : null,
          two ? '' : null,
          '<SPECIES>',
          '# name    start  spreading   outside',
          `Tracer    0      D=${two ? 'Dp' : num(D)}`.padEnd(29) + `left=${num(c)}`,
          two ? null : `# D is how fast it spreads in the pore water, m2 ${t.a}.`,
          '',
          '<REACTIONS>',
          '# Nothing reacts. R= on the species line holds it back; a line here uses it up.',
        ), view: { tab: 'profile', picked: ['Tracer'], cell: 0, logT: false, logY: false, profile: { species: 'Tracer', times, log: false } } };
      },
    },

    {
      id: 'microbes',
      name: 'Microbes that feed and grow',
      says: 'Food is eaten the faster the more there are to eat it, until it runs short.',
      draws: 'the food and the microbes, against time',
      asks: [
        name('food', 'The food', 'Acetate'),
        number('start', 'There is at the start', 5, [AMOUNTS, 'mmol/L']),
        number('twice', 'With plenty of food they are twice as many in', 3, [TIMES, 'hours']),
        number('halfway', 'They grow half as fast at', 0.5, [AMOUNTS, 'mmol/L'], 'of food: the half-saturation'),
        number('yield', 'Of what they eat becomes microbes', 0.2, null, 'a part, 0 to 1: the yield', { most: 1 }),
      ],
      make(v) {
        const t = TIMES[v['twice.unit']];
        const c = v.start * AMOUNTS[v['start.unit']];
        const Ks = v.halfway * AMOUNTS[v['halfway.unit']];
        const mu = Math.LN2 / v.twice;
        const x0 = (c * v.yield) / 100;
        const f = v.food;
        const w = Math.max(f.length, 8) + 2;
        // From a hundredth of what they become to all of it, the food's own shortage counted, and as long again for the dying.
        const tend = even(((Math.log(100) * (1 + Ks / c)) / mu) * 2.2);
        return { text: lines(
          `## Microbes that live on ${f}`,
          '# They grow as long as there is food, and the more they are the faster it goes:',
          '# little happens at first, then everything at once. When it is gone they die off.',
          '',
          '<SETTINGS>',
          row('MODE = batch', 'one stirred water, no transport'),
          row(`TEND = ${num(tend)}`, 'how long to run, in the unit below'),
          `TIME_UNIT = ${t.word}`,
          'CONC_UNIT = mol/L',
          '',
          '<SPECIES>',
          row(`${f.padEnd(w)}${num(c)}`, 'a name, then how much there is at the start'),
          row(`${'Microbes'.padEnd(w)}${num(x0)}`, 'counted as the food they are made of'),
          '',
          '<PARAMETERS>',
          row(`mu    all   ${num(mu)}`, `${t.a}: how fast they grow with plenty of food`),
          row(`Ks    all   ${num(Ks)}`, 'mol/L of food at which they grow half as fast'),
          row(`Y     all   ${num(v.yield)}`, 'the part of the food that becomes microbes'),
          row(`dies  all   ${num(mu / 50)}`, `${t.a}: how fast they die`),
          '',
          '<REACTIONS>',
          '# r = is a rate written out. A concentration stands in brackets.',
          `${f} => , r = (mu/Y)*[Microbes]*[${f}]/(Ks + [${f}])`,
          `=> Microbes, r = mu*[Microbes]*[${f}]/(Ks + [${f}])`,
          'Microbes => , k = dies',
        ), view: { tab: 'time', picked: [f, 'Microbes'], cell: 0, logT: false, logY: false } };
      },
    },

    {
      id: 'crack',
      name: 'A crack in rock',
      says: 'Water runs along a crack, and what it carries spreads into the still rock beside it.',
      draws: 'what comes out at the far end, against time',
      asks: [
        number('travel', 'The water is through in', 10, [TIMES, 'years']),
        number('resist', 'The transport resistance F is', 1e5, null, 'years a metre: the wetted surface over the flow'),
        number('De', 'In the rock it spreads by', 1e-14, [DIFFUSIVITIES, 'm²/s'], 'the effective diffusivity'),
        number('pores', 'Of the rock are pores', 0.002, null, 'the porosity, 0 to 1', { most: 1 }),
        number('Kd', 'It sticks to the rock by', 0.001, null, 'm³/kg, its Kd: 0 is not at all', { least: 0 }),
      ],
      make(v) {
        const year = TIMES.years.s;
        const tw = (v.travel * TIMES[v['travel.unit']].s) / year;
        const [per, unit] = DIFFUSIVITIES[v['De.unit']];
        const De = ((v.De * per) / TIMES[unit].s) * year;
        const density = 2700;
        const holds = v.pores + density * v.Kd;
        const F = v.resist;
        // The middle of a breakthrough behind an endless rock: t - tw = F² De (eps + rho Kd) / (4 inverfc(1/2)²).
        const mid = (F * F * De * holds) / (4 * 0.476936 ** 2);
        const midTracer = (F * F * De * v.pores) / (4 * 0.476936 ** 2);
        const tend = even(30 * (tw + mid));
        // Deep enough that the other side is not felt in the time of the run.
        const depth = even(4 * Math.sqrt((De / Math.min(v.pores, holds)) * tend));
        return { text: lines(
          '## A crack in rock',
          '# Water runs along a crack in rock. What it carries spreads out of it, into the',
          '# still water in the pores of the rock beside it, and is held back there; what',
          '# sticks to the rock as well comes later still.',
          `# The water is through in ${num(tw)} ${tw === 1 ? 'year' : 'years'}. Half of what comes in comes out after about`,
          `# ${num(Number((tw + midTracer).toPrecision(2)))} years for the tracer${v.Kd > 0 ? ` and ${num(Number((tw + mid).toPrecision(2)))} years for the one that sticks` : ''}.`,
          '',
          '<SETTINGS>',
          row('MODE = transport', 'a row of cells along the crack'),
          'CELLS = 20',
          row('LENGTH = 100', 'm: any length, for TRAVEL_TIME sets the flow'),
          row(`TRAVEL_TIME = ${num(tw)}`, 'years'),
          row(`TRANSPORT_RESISTANCE = ${num(F)}`, 'years a metre: F'),
          row('PECLET = 10', 'how little it spreads along the crack'),
          'DIFFUSION = 1',
          row('LEFT = robin', 'what the water brings comes in'),
          row('RIGHT = free', 'and leaves with the water at the far end'),
          row(`MATRIX_DEPTH = ${num(depth)}`, 'm of rock beside the crack'),
          row('MATRIX_CELLS = 18', 'layers of it, thin at the crack'),
          row(`MATRIX_POROSITY = ${num(v.pores)}`, 'the part of it that is water'),
          row(`MATRIX_DENSITY = ${density}`, 'kg/m3'),
          row(`TEND = ${num(tend)}`, 'how long to run, in the unit below'),
          'TIME_UNIT = year',
          '',
          '<SPECIES>',
          '# name    start  comes in  into the rock, m2 a year   sticks, m3/kg',
          `Tracer    0      left=1    De=${num(De)}`,
          v.Kd > 0 ? `${`Sticks    0      left=1    De=${num(De)}`.padEnd(54)}Kd=${num(v.Kd)}` : null,
          '',
          '<REACTIONS>',
          v.Kd > 0 ? '# A nuclide decays all along the way:  Sticks => , k = 4.33e-4, on = inventory'
            : '# A nuclide decays all along the way:  Tracer => , k = 4.33e-4, on = inventory',
          '# is a half-life of 1 600 years, of all there is of it, in the water and the rock.',
        ), view: { tab: 'time', picked: v.Kd > 0 ? ['Tracer', 'Sticks'] : ['Tracer'], cell: 19, logT: true, logY: false } };
      },
    },

    {
      id: 'empty',
      name: 'An empty text',
      says: 'The headings a model has, with nothing under them.',
      draws: '',
      asks: [],
      make() {
        return { text: lines(
          '## My model',
          '',
          '<SETTINGS>',
          row('MODE = batch', 'or transport, for a column'),
          row('TEND = 1', 'how long to run, in the unit below'),
          'TIME_UNIT = hour',
          '',
          '<SPECIES>',
          '# a name, then how much there is at the start',
          'A  1',
          '',
          '<REACTIONS>',
          '# what becomes what, and how fast:  A => B, k = 0.5',
          '',
        ), view: { tab: 'time', picked: ['A'], cell: 0, logT: false, logY: false } };
      },
    },
  ];

  /* ---------------------------------------------------------------------
     The answers
     --------------------------------------------------------------------- */
  const templateOf = (id) => TEMPLATES.find((t) => t.id === id) || null;
  const asksOf = (id) => (templateOf(id) ? templateOf(id).asks : []);

  /** A number as it is typed, with a decimal comma or a point; NaN for anything else. */
  function typed(said) {
    const s = String(said).trim().replace(/[\u2212\u2013]/g, '-').replace(/^([+-]?\d*),(\d+(?:[eE][+-]?\d+)?)$/, '$1.$2');
    return s === '' ? NaN : Number(s);
  }

  /** What stands wrong with an answer, in words; '' where it will do. */
  function wrong(ask, said) {
    if (ask.kind === 'choice') return ask.of.some(([k]) => k === said) ? '' : 'Choose one of the list.';
    if (ask.kind === 'name') {
      if (!String(said).trim()) return 'Give it a name.';
      if (!/^[A-Za-z][A-Za-z0-9_()+-]*$/.test(said) || /[+-]$/.test(said) === false && /[+-]/.test(said.replace(/[+-]\d*$/, ''))) {
        return 'A name begins with a letter and has letters, digits and _ after it: A, Fe2, Ca+2.';
      }
      return '';
    }
    const v = typed(said);
    if (String(said).trim() === '') return 'Give a number.';
    if (!Number.isFinite(v)) return 'This is no number.';
    const least = ask.least ?? null;
    if (least !== null ? v < least : !(v > 0)) return least !== null ? `At least ${least}.` : 'It has to be above 0.';
    if (ask.most !== undefined && v > ask.most) return `At most ${ask.most}.`;
    return '';
  }

  /** The text and the view of template id for the answers given, or what is wrong with them. */
  function make(id, answers = {}) {
    const t = templateOf(id);
    if (!t) return { faults: [{ key: '', said: 'There is no such model to begin from.' }] };
    const values = {};
    const faults = [];
    for (const ask of t.asks) {
      const said = answers[ask.key] === undefined ? ask.def : String(answers[ask.key]).trim();
      const w = wrong(ask, said);
      if (w) faults.push({ key: ask.key, said: w });
      values[ask.key] = ask.kind === 'number' ? typed(said) : said;
      if (ask.units) {
        const u = answers[`${ask.key}.unit`];
        values[`${ask.key}.unit`] = ask.units.includes(u) ? u : ask.unit;
      }
    }
    // Two of one name would be one species listed twice.
    const names = t.asks.filter((a) => a.kind === 'name');
    names.forEach((a, i) => {
      if (names.slice(0, i).some((b) => values[b.key] === values[a.key])) faults.push({ key: a.key, said: 'Give it another name than the first.' });
    });
    if (faults.length) return { faults };
    return t.make(values);
  }

  return { TEMPLATES, asksOf, make, typed };
}));
