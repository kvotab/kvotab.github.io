/* ==========================================================================
   SIMPLEFUNCTIONS.HTML: WHAT A GROUNDWATER ANALYSIS SAYS AND LEAVES OUT

   The Simple Functions ask for the ionic strength of the water and for its
   free HCO3-. A laboratory gives neither: it gives an alkalinity, or total
   carbonate, and leaves the ionic strength to be worked out. Here both are
   worked out from the analysis itself, with the constants of the dataset's
   major-ion table and the same activity corrections as the solubilities:

     speciate(plan, water)        every aqueous species of the major ions,
                                  with its charge and its concentration
     ionicStrength(plan, water)   ½ Σ c z² over them
     complete(plan, water, ask)   the ionic strength, the free HCO3- or both,
                                  found together where both are asked for
     report(plan, water)          what is worth knowing of a water before it
                                  is used: its charge balance, its ionic
                                  strength against the one stated, its redox
                                  state, calcite and siderite, and whether it
                                  lies within the range of the tool

   The water is taken as it came out of the ground: what is worked out here
   leaves out the iron that Version B adds from the corrosion products.

   Three constants are not in the dataset, since the tool has no use for
   them: CO2(aq) + H2O = H+ + HCO3- (log K -6.35), H2O = H+ + OH- (-14.00)
   and FeCO3(s) = Fe+2 + CO3-2 (-10.89), all at 25 °C and I = 0.

   No page in it: simplefunctions/tests/test-rules.js runs it under Node.
   One global, SFWater.
   ========================================================================== */
(function (root, factory) {
  'use strict';
  const model = typeof module === 'object' && module.exports ? require('./sf-model.js') : root.SFModel;
  const api = factory(model);
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.SFWater = api;
}(typeof self !== 'undefined' ? self : this, function (SFModel) {
  'use strict';

  const LOGK_CO2 = 6.35;
  const LOGK_WATER = -14.0;
  const LOGK_SIDERITE = -10.89;
  /** Where the tool was built to be used (TR-10-61, chapter 2). */
  const RANGE = { I: 0.2, pH: [6, 11], pe: [-8, 14] };
  /** What stands for a concentration that is not known, as TR-10-61 asks: very small, and not nothing. */
  const TINY = 1e-20;

  const { LIG, LIGANDS, BASIS } = SFModel;

  /** The complexes of the major ions as sums: {id, z, index, q, lig} from the reactions of the dataset. Kept per plan. */
  const compiled = new WeakMap();
  function complexes(plan) {
    let list = compiled.get(plan.major);
    if (list) return list;
    list = [];
    for (const [id, m] of Object.entries(plan.major)) {
      if (id === 'Calcite' || id === 'Magnetite' || id === 'Goethite') continue;
      const rx = SFModel.parseReaction(m.rx);
      const lig = new Array(LIGANDS.length).fill(0);
      let z = 0;
      for (const t of rx.left) if (BASIS[t.formula]) lig[LIG[BASIS[t.formula]]] += t.coef;
      for (const t of rx.right) {
        if (t.formula in BASIS) { if (BASIS[t.formula]) lig[LIG[BASIS[t.formula]]] -= t.coef; } else z = SFModel.chargeOf(t.formula);
      }
      list.push({ id, z, index: m.index, q: m.q, lig });
    }
    compiled.set(plan.major, list);
    return list;
  }

  /** The plan with the water taken as it is given: Eh and iron from the analysis, none from corrosion. */
  const asGiven = (plan) => (plan.options.version === 'A' ? plan : { ...plan, options: { ...plan.options, version: 'A' } });
  const filled = (water) => ({
    ...water,
    Eh: Number.isFinite(water.Eh) ? water.Eh : -200,
    Fe: water.Fe > 0 ? water.Fe : TINY,
    Si: water.Si > 0 ? water.Si : TINY,
  });

  const FREE = [['CO3', -2, 'CO3-2'], ['SO4', -2, 'SO4-2'], ['Cl', -1, 'Cl-'], ['Ca', 2, 'Ca+2'], ['Na', 1, 'Na+'], ['Fe', 2, 'Fe+2'], ['H', 1, 'H+']];

  /**
   * Every aqueous species of the major ions of a water, [{id, z, conc}] in
   * mol/kg: the free ions, OH-, K+ where the analysis has it, CO2(aq), and
   * the complexes of the dataset.
   */
  function speciate(plan, water) {
    const w = filled(water);
    const gw = SFModel.groundwater(asGiven(plan), w, plan.nominal);
    const { lig, q } = gw;
    const logL = Array.from(lig, (x) => (x > 0 ? Math.log10(x) : -Infinity));
    const out = FREE.map(([k, z, id]) => ({ id, z, conc: lig[LIG[k]] }));
    for (const c of complexes(plan)) {
      let v = plan.nominal[c.index];
      for (let z = 0; z < 7; z++) if (c.q[z]) v += c.q[z] * q[z];
      for (let i = 0; i < logL.length; i++) if (c.lig[i]) v += c.lig[i] * logL[i];
      out.push({ id: c.id, z: c.z, conc: Math.pow(10, v) });
    }
    const pH = w.pH;
    const HCO3 = out.find((s) => s.id === 'HCO3-').conc;
    // H2O = H+ + OH-: log K' = log K + q0 - 2 q1; HCO3- + H+ = CO2(aq) + H2O: log K' = log K + 2 q1 - 2 q0.
    out.push({ id: 'OH-', z: -1, conc: Math.pow(10, LOGK_WATER + q[0] - 2 * q[1] + pH) });
    out.push({ id: 'CO2(aq)', z: 0, conc: HCO3 * Math.pow(10, LOGK_CO2 + 2 * q[1] - 2 * q[0] - pH) });
    if (water.K > 0) out.push({ id: 'K+', z: 1, conc: water.K });
    return { species: out, gw };
  }

  const strengthOf = (species) => 0.5 * species.reduce((a, s) => a + s.z * s.z * s.conc, 0);

  /**
   * How much carbonate, or alkalinity, one mole of a species stands for:
   * [mol C, eq].
   */
  const CARBON = {
    'CO3-2': [1, 2], 'HCO3-': [1, 1], 'CO2(aq)': [1, 0], 'CaCO3(aq)': [1, 2], 'CaHCO3+': [1, 1], 'NaCO3-': [1, 2], 'NaHCO3(aq)': [1, 1],
    'FeCO3(aq)': [1, 2], 'FeHCO3+': [1, 1], 'OH-': [0, 1], 'CaOH+': [0, 1], 'FeOH+': [0, 1], 'H+': [0, -1], 'HSO4-': [0, -1], 'FeHSO4+': [0, -1],
  };
  const sumOf = (species, which) => species.reduce((a, s) => a + (CARBON[s.id] ? CARBON[s.id][which] * s.conc : 0), 0);

  /**
   * The free HCO3- of a water whose alkalinity ('alk', eq/kg) or total
   * inorganic carbon ('tic', mol/kg) is `amount`, at the ionic strength it
   * has. The sum rises with the HCO3-, so it is found between bounds, by the
   * secant where that stays inside them. A water whose hydroxide alone makes
   * up its alkalinity has none: TINY.
   */
  function freeHCO3(plan, water, kind, amount) {
    const which = kind === 'tic' ? 0 : 1;
    const sum = (x) => sumOf(speciate(plan, { ...water, HCO3: x }).species, which);
    if (!(amount > 0) || sum(TINY) >= amount) return TINY;
    let lo = Math.log10(TINY), hi = Math.log10(amount) + 0.01;
    while (sum(Math.pow(10, hi)) < amount) { hi += 1; if (hi > 3) return NaN; }
    const f = (lx) => Math.log10(Math.max(1e-300, sum(Math.pow(10, lx)))) - Math.log10(amount);
    let x = Math.log10(amount), fx = f(x);
    for (let k = 0; k < 200; k++) {
      if (fx > 0) hi = Math.min(hi, x); else lo = Math.max(lo, x);
      if (Math.abs(fx) < 1e-13 || hi - lo < 1e-13) break;
      const d = (f(x + 1e-5) - fx) / 1e-5;
      let next = x - fx / d;
      if (!(next > lo && next < hi)) next = 0.5 * (lo + hi);
      x = next;
      fx = f(x);
    }
    return Math.pow(10, x);
  }

  /**
   * A water with what is asked for worked out. ask.I: the ionic strength.
   * ask.HCO3: {kind: 'alk' | 'tic', amount}, the free HCO3-. The two lean on
   * each other, so they are gone round until neither moves by more than
   * `within` of itself.
   */
  function complete(plan, water, ask = {}, within = 1e-12) {
    let w = { ...water };
    if (ask.I) w.I = Number.isFinite(w.I) && w.I > 0 ? w.I : 0.5 * (4 * (w.Ca + w.SO4) + w.Cl + w.Na + (w.HCO3 > 0 ? w.HCO3 : ask.HCO3 ? ask.HCO3.amount : 0));
    if (ask.HCO3) w.HCO3 = ask.HCO3.amount > 0 ? ask.HCO3.amount : TINY;
    for (let k = 0; k < 100; k++) {
      const before = w;
      if (ask.HCO3) w = { ...w, HCO3: freeHCO3(plan, w, ask.HCO3.kind, ask.HCO3.amount) };
      if (ask.I) {
        const I = strengthOf(speciate(plan, w).species);
        if (!Number.isFinite(I)) break;
        w = { ...w, I };
      } else break;
      if (Math.abs(w.I - before.I) <= within * w.I && Math.abs(w.HCO3 - before.HCO3) <= within * w.HCO3) break;
    }
    return w;
  }

  /** The ionic strength of a water by its analysis, whatever is stated. */
  function ionicStrength(plan, water, within) {
    return complete(plan, { ...water, I: NaN }, { I: true }, within).I;
  }

  /**
   * What is worth knowing of a water before it is used:
   *
   *   I          the ionic strength by the analysis
   *   balance    its charges, 100·(cations − anions)/(cations + anions)
   *   gw         the calculation's own water (SFModel.groundwater) with the
   *              plan's redox model, or null where it cannot be had
   *   siderite   the saturation index of siderite in it
   *   flags      [{key, text}]: what lies outside, or does not add up
   */
  function report(plan, water) {
    const flags = [];
    const I = ionicStrength(plan, water, 1e-6);
    const { species } = speciate(plan, water);
    let cations = 0, anions = 0;
    for (const s of species) { if (s.z > 0) cations += s.z * s.conc; else anions -= s.z * s.conc; }
    const balance = cations + anions > 0 ? 100 * (cations - anions) / (cations + anions) : 0;
    let gw = null, siderite = NaN;
    try {
      gw = SFModel.groundwater(plan, water, plan.nominal);
      siderite = Math.log10(gw.lig[LIG.Fe] * gw.lig[LIG.CO3]) + 2 * gw.q[2] - LOGK_SIDERITE;
    } catch (e) { flags.push({ key: 'needs', text: e.message }); }
    if (water.I > RANGE.I) flags.push({ key: 'I', text: `ionic strength ${short(water.I)} mol/kg, above the ${RANGE.I} the activity corrections are meant for` });
    if (water.pH <= RANGE.pH[0] || water.pH >= RANGE.pH[1]) flags.push({ key: 'pH', text: `pH ${short(water.pH)}, outside ${RANGE.pH[0]} to ${RANGE.pH[1]}` });
    // In Version B the pe is the redox model's and not the water's: below -8 at every pH above 8.
    if (gw && plan.options.version === 'A' && (gw.pe <= RANGE.pe[0] || gw.pe >= RANGE.pe[1])) flags.push({ key: 'pe', text: `pe ${gw.pe.toFixed(1)}, outside ${RANGE.pe[0]} to ${RANGE.pe[1]}`.replace(/-/g, '−') });
    if (Math.abs(balance) > 10) flags.push({ key: 'balance', text: `charges out of balance by ${balance.toFixed(0)} %`.replace('-', '−') });
    if (Number.isFinite(I) && water.I > 0 && (water.I > 1.25 * I || water.I < I / 1.25) && Math.abs(water.I - I) > 0.001) flags.push({ key: 'stated', text: `ionic strength ${short(water.I)} mol/kg stated, ${short(I)} by the ions given` });
    return { I, balance, gw, siderite, flags, species };
  }
  const short = (x) => String(Number(x.toPrecision(3))).replace('-', '−');

  return Object.freeze({ speciate, ionicStrength, freeHCO3, complete, report, sumOf: (species, kind) => sumOf(species, kind === 'tic' ? 0 : 1), LOGK_CO2, LOGK_WATER, LOGK_SIDERITE, RANGE, TINY });
}));
