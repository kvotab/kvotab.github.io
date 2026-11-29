/*
  The compartment system of one intake in the ICRP 60 system: the ICRP 66
  respiratory tract model, the ICRP 30 gastrointestinal tract, the ICRP 67
  bladder, and the element-specific systemic models of ICRP Publications
  56-72, for the parent and each member of its decay chain -- assembled the
  way DCAL's ACTACAL assembles them (ORNL/TM-2001/190, chapters 3, 7 and 9).

  What comes out is plain data the solver reads:

    members    the chain, with decay constants
    comps      one entry per (member, compartment): its name and the source
               region its activity counts toward
    transfers  first-order transfers between compartments of one member, or
               out of the body (to: -1), each with a rate table over age
    decays     ingrowth: compartment of a member -> the same compartment of a
               daughter, with the branching fraction
    init       the activity deposited at the time of intake

  Rates are per day and ages in days, as in DCAL's files. A rate table holds
  the rates at the model's reference ages; between them the rate is
  interpolated linearly in age and beyond them held at the end values
  (ORNL/TM-2001/190, 7.1).
*/
import { buildChain } from './chain.js';
import { regionOf, key, isSink, LUNG_REGIONS, CONTENTS } from './regions.js';

const NOBLE_GASES = new Set(['He', 'Ne', 'Ar', 'Kr', 'Xe', 'Rn']);

const GI = ['St_Cont', 'SI_Cont', 'ULI_Cont', 'LLI_Cont'];
const SI_TRANSIT = 6; // d^-1, SI contents -> ULI contents in the ICRP 30 model

const elementOf = (nuclide) => /^([A-Z][a-z]?)-/.exec(nuclide)[1];

/* DCAL's names for chain members' own models: the member's symbol, then the
   parent's; a one-letter member symbol takes a hyphen (I-TE, U-TH). */
function memberModelName(memberEl, parentEl) {
  const m = memberEl.toUpperCase(), p = parentEl.toUpperCase();
  return (m.length === 1 ? `${m}-` : m) + p;
}

const ROUTE_CODE = { ingestion: 'g', inhalation: 'h', injection: 'j' };

/* Two nuclides of more than 15 days that the ICRP has on bone surfaces all the
   same. 48V (16 d): "it is assumed that V-49 is retained in bone volume and
   all other isotopes are retained on bone surfaces" (the help of the ICRP's
   database of dose coefficients, on vanadium, after Publication 30). 95Nb
   (35 d): its bone surface, red marrow and effective doses in that database
   are the surface model's within 0.1 % at every age and by every route; with
   the volume model the bone surface gets a fifth to a half of them. For the
   other 70 nuclides of the ten elements with such a pair the split at 15 days
   is the database's choice (README). */
const ON_BONE_SURFACES_60 = new Set(['V-48', 'Nb-95']);

/* Systemic models whose "other tissues" take in the mineral bone although
   the model names the bone surfaces. For every other model that names a bone
   region the rest of the body is without the 5 kg of mineral bone (the
   adult's), as DCAL has it and as the ICRP's database of dose coefficients
   shows for 47 nuclides of 35 elements: a tissue the model does not name is
   within 0.5 % of the database's that way, and 4-8 % below it the other way
   where its dose is electrons' or alpha particles'.
   Tellurium is the one the other way round: after 125mTe, 127mTe and 129mTe
   the muscle and the brain were 1.005 to 1.06 of the database's, rising over
   the first month; with the mineral bone in Other they are 0.9996-1.0004 of
   it at every time (README). */
export const BONE_IN_OTHER_60 = new Set(['TE']);

/**
 * Which systemic model file the parent uses (ORNL/TM-2001/190, 3.6 and the
 * notes of $BIODEF.DAT): a nuclide assignment, then an assignment by route of
 * intake, then the form the caller chose among the element's prompts, then
 * the short-lived/long-lived pair (_SUR, _VOL) split at 15 days -- but for
 * ON_BONE_SURFACES_60 --, then the element's own file.
 */
export function parentModelName(models, index, nuclide, route, chosen) {
  const el = elementOf(nuclide);
  const r = ROUTE_CODE[route];
  if (chosen) return key(chosen);
  const byNuc = (models.biodef.nuclide[el] || []).find((a) => a.nuclide === nuclide && (a.route === 'a' || a.route === r));
  if (byNuc) return byNuc.file;
  const byRoute = (models.biodef.intake[el] || []).find((a) => a.route === 'a' || a.route === r);
  if (byRoute) return byRoute.file;
  const prompts = (models.biodef.prompts[el] || []).filter((a) => a.route === 'a' || a.route === r);
  if (prompts.length) return prompts[0].file;
  const E = el.toUpperCase();
  if (models.systemic[`${E}_SUR`] && models.systemic[`${E}_VOL`]) return index[nuclide].T <= 15 || ON_BONE_SURFACES_60.has(nuclide) ? `${E}_SUR` : `${E}_VOL`;
  if (models.systemic[E]) return E;
  throw new Error(`no systemic model for ${nuclide}`);
}

/** The type of a vapour (V) or a gas (G) as the f1 files name it, else null. */
export const vapourType = (type) => (/^[VG]$/.test(type || '') ? type : null);

/** Which f1 file: the caller's, then $F1DEF.DAT's for the model, then the inhaled type's, then the element's. */
export function f1FileName(models, el, route, bioName, type, chosen) {
  if (chosen) return key(chosen);
  const r = ROUTE_CODE[route];
  const a = models.f1def.biokinetic.find((x) => x.file === bioName && (x.route === 'a' || x.route === r));
  if (a) return a.f1;
  const E = el.toUpperCase();
  if (route === 'inhalation' && type && models.f1[`${E}$${type}`]) return `${E}$${type}`;
  if (models.f1[E]) return E;
  return null;
}

/* The f1 value is applied as a transfer coefficient from SI contents to blood,
   lambda_B = f1 lambda_SI / (1 - f1), and it is that coefficient that is
   interpolated in age (ORNL/TM-2001/190, 7.3). An f1 of 1 has no finite
   coefficient; DCAL takes it as 0.99, which leaves 1 % of the activity to pass
   on to the large intestine -- and the ICRP 72 colon doses of the nuclides
   with f1 = 1 (iodine, caesium, organic carbon) are those of 0.99, twice those
   of complete absorption for 131I. */
export const F1_MAX = 0.99;
function siToBlood(f1) {
  const f = Math.min(f1, F1_MAX);
  return (f * SI_TRANSIT) / (1 - f);
}

/* The table of an f1 file, or with `cap` the lower of two files' values at
   every age -- the transfer coefficients compared, as interpolated. */
export function f1Table(models, name, cap = null) {
  const f = models.f1[name];
  if (!f) return null;
  const g = cap && cap !== name ? models.f1[cap] : null;
  if (!g) return { ages: f.ages.slice(), rates: f.f1.map(siToBlood), f1: f.f1.slice(), title: f.title };
  const ages = [...new Set([...f.ages, ...g.ages])].sort((a, b) => a - b);
  const rates = ages.map((x) => Math.min(rateAt(f, x), rateAt(g, x)));
  return { ages, rates, f1: rates.map((r) => r / (r + SI_TRANSIT)), title: `${f.title} (at most ${g.title})` };
}

/* An f1 file's transfer coefficient at an age: linear between its ages, held
   beyond them. */
function rateAt(f, age) {
  const r = f.f1.map(siToBlood);
  if (age <= f.ages[0]) return r[0];
  for (let i = 1; i < f.ages.length; i++) {
    if (age <= f.ages[i]) return r[i - 1] + (r[i] - r[i - 1]) * (age - f.ages[i - 1]) / (f.ages[i] - f.ages[i - 1]);
  }
  return r[r.length - 1];
}

/* Lead isotopes of the natural decay series: the chains ICRP 67 gave
   independent kinetics. */
const PB_NATURAL = new Set(['Pb-210', 'Pb-211', 'Pb-212', 'Pb-214']);

/* Chains that DCAL's batch files run with the progeny's own models and ICRP
   72's coefficients have with the parent's kinetics for every member, as
   the ICRP's database of dose coefficients shows (beside lead's lighter
   isotopes, above):

   - uranium's chains with neptunium and plutonium, 237U, 239U and 240U.
     Publications 69 and 71 give models for thorium, radium, lead and the
     other members of the natural series as uranium's decay products, none
     for neptunium and plutonium (DCAL has NpU.def and PuU.def). With those
     the bone surfaces got 12 times the database's dose after 240U breathed
     in as Type M and the liver 8 times, the kidneys a third of it after
     239U swallowed; with uranium's kinetics every tissue is within 0.3 %
     (240U in childhood 3 %).
   - 226Th. Its progeny, 222Ra, 218Rn, 214Po and 210Pb with 210Bi and 210Po,
     all have their models in thorium's chains, and yet the database's doses
     are those of thorium's kinetics for all of them, within 0.13 % in every
     tissue at every time: with their own the spleen got 77 times the
     database's dose and the muscle 6 times (radium and lead formed in the
     gut and absorbed as such), the bone surfaces a twentieth in the long
     run (210Pb and 210Po left on them with the thorium). Read off the
     database; 230U, whose chain is the same from 226Th on, has the
     progeny's own models there (the spleen and the liver within 2 %, 0.72
     and 0.94 of the database's dose with uranium's kinetics). */
const NO_PROGENY_MODEL_72 = { U: new Set(['Np', 'Pu']) };
const SHARED_72 = new Set(['Th-226']);

/* Where a chain ends is judged by the energy of the first 50 years after
   the intake in ICRP 72's coefficients, where DCAL's ACTACAL takes 100
   years (chain.js). It shows where a long-lived member grows in slowly:
   231Pa after 235U carries 0.0012 of the chain's energy (the alpha energy
   counted 20 times) over 100 years and 0.0006 over 50, and the doses of the
   ICRP's database of dose coefficients have none of it. With it the
   adult's bone surfaces got 1.077 times the database's dose after 235U
   breathed in as Type S and the red marrow 1.030 times, rising over the
   decades as the 231Pa formed in the lungs reached the skeleton; without it
   every tissue is within 0.5 % at every age and time. So 229Th and its
   chain after 233Np (0.0014 and 0.0004 of the energy; the adult's bone
   surface 1.009 of the database's dose with them, every tissue of the adult
   within 0.13 % without). A higher cut over 100 years would not do: it
   would leave out members the database has, 117mSn after 117In (0.00105 of
   the energy over either horizon; the red marrow 0.989 without it), 202mPb
   after 202Bi and 208Tl after 232U (0.0019; the breast 0.95). The other
   chains that the horizon shortens (243Pu, 243Am and 243Cm without 239Pu,
   254Cf without 250Cf, 252Fm without 240Pu) move by 0.1 % or less, 252Fm's
   ovaries by 0.3 %. */
const HORIZON_60 = 50 * 365.25;

/**
 * The ICRP 72 recipe for an intake: DCAL's batch case for it (its FGR-13
 * runs: chain length, kinetics of the progeny, special model and f1 files,
 * adult age), with the two places where ICRP 72 itself did otherwise.
 *
 *   - Lead isotopes outside the natural series take shared kinetics. DCAL's
 *     batch file runs every lead isotope with independent kinetics; ICRP 72's
 *     coefficients for 195mPb ... 209Pb are those of shared kinetics (198Pb:
 *     0.79-0.87 of them independently, 1.00-1.06 shared), those of
 *     210Pb ... 214Pb those of independent kinetics.
 *     (assemble60 has two more such: SHARED_72, NO_PROGENY_MODEL_72.)
 *   - Actinium and protactinium take ICRP 30's models with shared kinetics
 *     (assemble60 does this when it meets the _I30 models).
 *
 * @param {object} cases   cases.json
 * @param {string} route   'ingestion' | 'inhalation'
 * @param {object} pick    {nuclide, bio?, f1file?, type?, lung?}
 */
export function recipe60(cases, route, pick) {
  const list = cases[route] || [];
  const nuc = pick.nuclide;
  const match = list.filter((c) => c.nuclide === nuc
    && (pick.bio == null || (c.bio || null) === (pick.bio ? key(pick.bio) : null))
    && (pick.f1file === undefined || (c.f1 || null) === (pick.f1file ? key(pick.f1file) : null))
    && (route !== 'inhalation' || pick.type == null || c.type === pick.type)
    && (route !== 'inhalation' || pick.lung === undefined || (c.lung || null) === (pick.lung ? key(pick.lung) : null)));
  const c = match[0] || null;
  const spec = {
    nuclide: nuc, route,
    bio: pick.bio ?? c?.bio ?? null, f1file: pick.f1file ?? c?.f1 ?? null,
    kinetics: c?.kinetics || 'S', last: c?.last || null,
    adultAge: c?.adultAge || 7300, type: pick.type ?? c?.type ?? null,
    lung: pick.lung ?? c?.lung ?? null, amad: pick.amad ?? c?.amad ?? 1,
  };
  if (/^Pb-/.test(nuc) && !PB_NATURAL.has(nuc)) spec.kinetics = 'S';
  return spec;
}

/**
 * @param {{index, models}} data
 * @param {object} spec  { nuclide, route, type, lung, amad, bio, f1file, kinetics, last, intakeAge, adultAge }
 */
export function assemble60(data, spec) {
  const { index, models } = data;
  const route = spec.route;
  // The energy that decides where the chain ends: of 50 years (HORIZON_60),
  // by DCAL's reading of 100.
  const horizonDays = spec.icrp72 !== false ? HORIZON_60 : 36525;
  let chain = buildChain(index, spec.nuclide, { last: spec.last || null, horizonDays });
  const parentEl = elementOf(spec.nuclide);
  const notes = [];

  let parentBio = parentModelName(models, index, spec.nuclide, route, spec.bio);
  // The parent's model as ICRP 72's coefficients have it, where DCAL's file is
  // another: ICRP 30's (_I30) or the publication's own read otherwise (_I72;
  // gen-dose-icrp60.mjs says of each what and why). Not where the case names
  // another form of the element, but where it names the nuclide's own file
  // (SB_I, 131Sb swallowed).
  const as72 = [`${parentBio}_I30`, `${parentBio}_I72`].find((name) => models.systemic[name]);
  if (spec.icrp72 !== false && as72 && (!spec.bio || parentBio === parentModelName(models, index, spec.nuclide, route, null))) parentBio = as72;
  if (!models.systemic[parentBio]) throw new Error(`no systemic model file ${parentBio}.DEF`);
  const lungName = route === 'inhalation' ? (spec.lung ? key(spec.lung) : `ICRP66${spec.type}`) : null;
  const lung = lungName ? models.lung[lungName] : null;
  if (route === 'inhalation' && !lung) throw new Error(`no respiratory tract model ${lungName}`);
  const inhaledType = lung && /^ICRP66[FMS]$/.test(lungName) ? spec.type : null;
  // A vapour or a gas has an f1 file of its own where DCAL has one: sulphur's
  // S$V, 0.8 from 1 year (the element's file, for sulphur swallowed, has 1),
  // which is what the ICRP's database absorbs of sulphur dioxide breathed in.
  const parentF1 = f1FileName(models, parentEl, route, parentBio, inhaledType || (lung ? vapourType(spec.type) : null), spec.f1file);
  if (parentF1 && !models.f1[parentF1]) throw new Error(`no f1 file ${parentF1}.GF1`);
  // ICRP 72's actinium and protactinium are ICRP 30's, with ICRP 30's shared
  // kinetics for their progeny; DCAL's batch files run them independently
  // with FGR 13's updated models.
  // And 226Th, and uranium's chains with neptunium and plutonium (SHARED_72,
  // NO_PROGENY_MODEL_72).
  const without = NO_PROGENY_MODEL_72[parentEl];
  const sharedAs72 = /_I30$/.test(parentBio) || SHARED_72.has(spec.nuclide) || (!!without && chain.members.slice(1).some((m) => without.has(elementOf(m.name))));
  const kinetics = spec.kinetics === 'I' && !(spec.icrp72 !== false && sharedAs72) ? 'I' : 'S';
  /* Where a chain ends: a member is followed if it, or what comes through
     it, emits a thousandth of the chain's energy in 50 years (HORIZON_60;
     DCAL's ACTACAL takes 100), the alpha energy counted 20 times (chain.js,
     as in ACTACAL). That is how ICRP
     72's coefficients have the chains with independent kinetics: without
     207Tl after 223Ra and 227Th (0.0009 of the energy so counted), with
     which the walls of the large intestine would get 1.08 and 1.03 of the
     dose of the ICRP's database of dose coefficients. Its chains with shared
     kinetics have the members that carry a thousandth of the energy without
     that weighting too ('either'): the beta and gamma emitters at the end
     of an alpha chain, which give the tissues far from the alpha emitters
     much of their dose. Without 209Tl and 209Pb after 225Ac the muscle got
     0.90 and the uterus 0.86 of the database's dose and the wall of the
     upper large intestine 0.97; without 207Tl after 227Ac and 227Pa the
     walls of the large intestine 0.98 and 0.92; with them all are within
     0.2 %. They also have a member that makes a thousandth of the chain's
     transformations, whatever its energy ('any'): 119mSn after 119mIn,
     0.27 % of the transformations by way of 119In and 0.02 % of the energy,
     is in the database's doses, where indium's model keeps it in the red
     marrow: without it the red marrow got 0.981 of the database's dose
     after 119mIn swallowed at 3 months, with it every tissue is within
     0.2 %; so 117mSn after 117mCd and 117mIn (the kidneys 0.997 without it),
     239Np after 247Bk (the brain 0.997), 237Pu after 241Cm. The chains with
     independent kinetics do not have such members: 207Tl after 223Ra makes a
     sixth of the transformations. */
  if (kinetics === 'S' && spec.icrp72 !== false && !spec.last) chain = buildChain(index, spec.nuclide, { measure: 'any', horizonDays });

  /* ICRP 72 took the actinium and protactinium models from ICRP 30 (see
     gen-dose-icrp60.mjs); DCAL's FGR-13 library has updated ones. */
  const override = spec.icrp72 !== false ? { AC: 'AC_I30', PA: 'PA_I30' } : {};
  /* Each member's systemic model and f1. After an inhalation of Type M or S
     material, a member with no f1 file of its own for that Type is absorbed
     from the gut no more than the parent is: Publication 71 (paragraph 13)
     gives inhaled material of Types M and S the f1 values 0.1 and 0.01
     (0.2 and 0.02 at 3 months) unless the element has lower ones, and the
     parent's file for the Type has them. That is ICRP 72's, not DCAL's: DCAL
     (run in DOSBox-X, 2026-10-06) reads each member's own file, BI.GF1 and
     TL.GF1 for 212Pb Type S, and gives two to three times ICRP 72's kidney
     doses and 1.1 to 1.3 times its testes, spleen and muscle doses, as this
     page did; with the cap 211Pb, 212Pb, 214Pb and 225Ra Type S come within
     a few per cent of ICRP 72 in every organ (the own f1 of bismuth,
     thallium, francium and astatine is 0.05 to 1, the parent's 0.01). For
     Type M thallium's 1 put 207Tl and 208Tl formed in the gut into the blood
     at once: after 211Pb the small intestine's wall got 0.85 of the dose of
     the ICRP's database of dose coefficients and the muscle 1.014, after
     212Pb the wall 0.96; with the cap every tissue is within 0.2 %. Type F
     material is absorbed as the element is, and so are its members (with
     the cap the wall would get 1.05 times the database's after 211Pb). */
  const memberModels = chain.members.map((m, j) => {
    const el = elementOf(m.name);
    if (j === 0) return { bio: parentBio, f1: parentF1, own: true };
    if (kinetics === 'I') {
      const name = memberModelName(el, parentEl);
      if (models.systemic[name]) {
        const own = f1FileName(models, el, route, name, inhaledType, null) || parentF1;
        // The member's f1 as ICRP 72's coefficients have it, where that is
        // not its element's file (RNRA_I72, radon after radium: see
        // gen-dose-icrp60.mjs); it holds whatever the type inhaled.
        const as72 = spec.icrp72 !== false && models.f1[`${name}_I72`] ? `${name}_I72` : null;
        const cap = !as72 && (inhaledType === 'M' || inhaledType === 'S') && !models.f1[`${el.toUpperCase()}$${inhaledType}`] ? parentF1 : null;
        // And its systemic model so, where DCAL's file is another (TESB_I72:
        // 131Sb's tellurium moves as antimony); the f1 stays its own.
        const bio = spec.icrp72 !== false && models.systemic[`${name}_I72`] ? `${name}_I72` : name;
        return { bio, f1: as72 || own, f1cap: cap, own: true };
      }
      notes.push(`${m.name}: no model ${name}.DEF for it as a member of the ${parentEl} chain; it takes the parent's model`);
    }
    return { bio: parentBio, f1: parentF1, own: false };
  });

  /* Compartments: a list per member, created on first use. */
  const comps = [];
  const compIndex = chain.members.map(() => new Map());
  const comp = (j, name, create = true) => {
    const k = key(name);
    let i = compIndex[j].get(k);
    if (i === undefined && create) {
      const region = regionOf(name);
      if (!region) throw new Error(`compartment "${name}" of ${chain.members[j].name} is no source region`);
      i = comps.length;
      comps.push({ member: j, name, region });
      compIndex[j].set(k, i);
    }
    return i;
  };

  const transfers = [];
  const addTransfer = (j, from, to, ages, rates, origin) => {
    const f = comp(j, from);
    const t = isSink(to) ? -1 : comp(j, to);
    transfers.push({ from: f, to: t, ages, rates, origin, sink: t < 0 ? regionOf(to) : null });
  };

  /* Noble gases born in the body under shared kinetics: the exceptions of
     ICRP 30 that DCAL's ACTACAL applies (ORNL/TM-2001/190, 9.1 and 9.3.2).
     A gas that "decays at the site of production" keeps the compartments it
     is born in and moves nowhere; one that "escapes" leaves before decaying,
     which is the same as never being formed in the body; of one the body
     keeps in part, that part moves as the parent does (nobleGasRule). */
  /* A noble gas followed in the chain by a radioactive member that is no
     noble gas stays in the body with the parent (125Xe, followed by 125I);
     the others escape (127Xe, 79Kr). That is ICRP 72's: its coefficients
     for 125Cs are those of the xenon staying, by every route, and for 127Cs
     and 79Rb those of the gas leaving; FGR 13 names only the radon rules. */
  /* So too a noble gas with no model of its own in a chain of independent
     kinetics, which DCAL's files give only radon: 131mXe after 131Te, which
     on tellurium's model went on to the bone surfaces: after 131Te
     swallowed the bone surface then got 1.04-1.10 times the dose of the
     ICRP's database of dose coefficients and the red marrow 1.01-1.02 times
     it; with the gas leaving every tissue is within 0.2 %. DCAL's reading
     keeps the parent's model for it. */
  const keptGas = chain.members.map((m, j) => j > 0 && NOBLE_GASES.has(elementOf(m.name))
    && chain.branches.some((b) => b.from === j && !NOBLE_GASES.has(elementOf(chain.members[b.to].name))));
  const gasFree = (j) => kinetics === 'S' || (kinetics === 'I' && !memberModels[j].own && spec.icrp72 !== false);
  const gasRule = chain.members.map((m, j) => (j > 0 && gasFree(j) ? nobleGasRule(m.name, chain.members[0].name, m.T, keptGas[j]) : null));
  // The kept share of 83mKr (and of 222Rn in bone) moves as the parent does: ICRP 72's reading.
  const gasMoves = (j) => !!gasRule[j]?.moves && spec.icrp72 !== false;

  /* What a noble gas decays to takes no part in its element's systemic model
     in ICRP 72's coefficients: it decays where it is formed. That is 218Po,
     which lives 3 minutes (the others live under a second). DCAL's files
     take polonium out of blood at 100 d-1, a quarter of the 218Po formed
     from radon there, a twentieth of it to the spleen: after 226Ra the
     spleen then gets 1.01 of the dose of the ICRP's database of dose
     coefficients (1.07 in the first year after an intake at 15 years, and
     1.10 on the first day after Type S material is breathed in), the liver
     1.04 on that day; with 218Po left where it is, all are within 0.2 %.
     Polonium formed otherwise does leave blood at that rate (210Po after
     210Pb: the spleen within 0.2 % from the first day on; at the 0.25 d of
     polonium's own model it would be a quarter below), and so do 214Pb and
     214Bi (kept in place they leave the kidneys 3 % low). */
  const stays = chain.members.map((m, j) => {
    if (j === 0 || kinetics !== 'I' || spec.icrp72 === false) return false;
    const from = chain.branches.filter((b) => b.to === j);
    return from.length > 0 && from.every((b) => NOBLE_GASES.has(elementOf(chain.members[b.from].name)));
  });

  const git = models.git;
  const bladder = models.bladder;
  const giKeys = new Set(GI.map(key));
  chain.members.forEach((m, j) => {
    const mm = memberModels[j];
    const sys = models.systemic[mm.bio];
    // No biological transfers: it stays where it is born, or is never born
    // (but the share of a gas the body keeps in part moves as the parent does).
    if (gasRule[j] && !gasMoves(j)) return;
    // Respiratory tract: the parent's model for every member (ICRP 71: the
    // absorption parameters of the parent apply to the whole chain), except
    // noble gases, which leave it: radon at 100 d-1, the others (xenon from
    // iodine) before they decay (ORNL/TM-2001/190, 9.1) -- but for a gas the
    // body keeps (keptGas). Radon leaves at 100 d-1 besides moving as the
    // parent does, absorbed and carried up with it, as the ICRP's database
    // of dose coefficients has it: its notes say that radon formed in the
    // respiratory tract behaved as the parent in Publication 68 and is "now
    // assumed to be removed to the environment with a removal rate of
    // 100/d", and its doses show both; DCAL has the 100 d-1 alone. After
    // 224Ra breathed in as Type F, whose 220Rn lives 56 s, the lungs got
    // 1.04-1.06 times the database's dose with the escape alone, and the
    // extrathoracic airways 1.01 times by every type; with both all are
    // within 1 %. Shorter-lived radon decays before either matters.
    if (lung) {
      const el = elementOf(m.name);
      const gas = j > 0 && NOBLE_GASES.has(el) && (el === 'Rn' || !keptGas[j]) && !gasMoves(j);
      if (gas) {
        const rate = el === 'Rn' ? 100 : 1e5;
        for (const name of lung.compartments) {
          if (giKeys.has(key(name)) || isSink(name) || key(name) === 'BLOOD') continue;
          addTransfer(j, name, 'Excreta', null, [rate], 'noble gas leaves the respiratory tract');
        }
      }
      if (!gas || (el === 'Rn' && spec.icrp72 !== false)) {
        for (const [from, to, rate] of lung.transfers) {
          if (giKeys.has(key(from))) continue; // the GI tract comes from ICRP30.GIT
          addTransfer(j, from, to, null, [rate], 'lung');
        }
      }
    }
    // GI tract.
    for (const [from, to, rates] of git.transfers) addTransfer(j, from, to, git.ages, rates, 'gi');
    const f1 = f1Table(models, mm.f1, mm.f1cap);
    if (f1) addTransfer(j, 'SI_Cont', 'Blood', f1.ages, f1.rates, 'f1');
    else notes.push(`${m.name}: no f1 file, no absorption from the small intestine`);
    // Systemic model (not for a member that stays where it is formed).
    if (!stays[j]) for (const [from, to, rates] of sys.transfers) {
      if (rates.every((r) => r === 0)) { comp(j, from); if (!isSink(to)) comp(j, to); continue; }
      addTransfer(j, from, to, sys.ages, rates, 'systemic');
    }
    // Urinary bladder: ICRP 67's emptying rates by age, unless the element's
    // model has its own (iron's, 12 d-1 at every age: FE_I72).
    const ownBladder = sys.transfers.some(([from, to]) => from === 'UB_Cont' && to === 'Urine');
    if (!ownBladder) for (const [from, to, rates] of bladder.transfers) addTransfer(j, from, to, bladder.ages, rates, 'bladder');
  });

  /* Ingrowth, and the compartments a daughter is born in. */
  const decays = [];
  for (const br of chain.branches) {
    for (const [k, i] of [...compIndex[br.from]]) {
      const keep = gasRule[br.to] ? gasRule[br.to](comps[i].region) : 1;
      if (!(keep > 0)) continue;
      let t = compIndex[br.to].get(k);
      if (t === undefined && (gasRule[br.to] || stays[br.to])) t = comp(br.to, comps[i].name); // decays where it is born
      if (t === undefined) {
        // DCAL's category 1 problem: the daughter's model says nothing about
        // this compartment. Its own files are complete for the cases they
        // were written for; otherwise prompt transfer to blood (option b).
        t = comp(br.to, comps[i].name);
        addTransfer(br.to, comps[i].name, 'Blood', null, [1000], 'patch');
        notes.push(`${chain.members[br.to].name}: no removal from ${comps[i].name}; prompt transfer to blood assumed`);
      }
      decays.push({ from: i, to: t, b: br.b * keep });
    }
  }

  /* Intake. */
  const init = [];
  // Ingested tritiated water is absorbed at once and completely (ICRP 56):
  // the ICRP 72 doses give the stomach wall no dose from its contents for HTO,
  // while organically bound tritium passes through the tract like food.
  if (route === 'ingestion' && parentBio === 'H_H2O') init.push([comp(0, 'Blood'), 1]);
  else if (route === 'ingestion') init.push([comp(0, 'St_Cont'), 1]);
  else if (route === 'injection') init.push([comp(0, 'Blood'), 1]);
  else {
    const dep = Object.keys(lung.deposition).length ? lung.deposition
      : depositionFor(models, spec.intakeAge, spec.amad ?? 1, spec.icrp72 !== false && !spec.dcal);
    for (const [name, frac] of Object.entries(dep)) if (frac > 0) init.push([comp(0, name), frac]);
  }

  /* Explicit systemic source regions of each member's own model: what
     "Other" is the complement of. */
  const explicit = memberModels.map((mm) => explicitRegions(models.systemic[mm.bio]));

  /* With radon in a chain of independent kinetics, the tissues radon's own
     model lists -- those it leaves for blood at 100 d-1, the testes and the
     ovaries among them -- are source regions of the chain in ICRP 72's
     coefficients, although no member is carried into them: a share of each
     member's Other is counted in them by mass (dose60.js). It shows where
     the share and the SEE run differently with age: after 226Ra the testes
     get twice the muscle's dose between 10 and 15 years of age in the ICRP's
     database, 1.04 times it at 3 months, and the same in an adult. Lead's
     chains, which have no radon, have the gonads in the rest of the body
     (210Pb: the muscle's dose at every age), as by DCAL's rule. */
  const gasRegions = new Set();
  if (kinetics === 'I' && spec.icrp72 !== false) {
    chain.members.forEach((m, j) => {
      if (j > 0 && memberModels[j].own && NOBLE_GASES.has(elementOf(m.name))) for (const r of listedRegions(models.systemic[memberModels[j].bio])) gasRegions.add(r);
    });
  }

  return {
    system: 'icrp60', spec: { ...spec, kinetics }, chain, notes, gasRegions: [...gasRegions],
    members: chain.members.map((m, j) => ({ ...m, bio: memberModels[j].bio, f1: memberModels[j].f1, f1cap: memberModels[j].f1cap || null, ownModel: memberModels[j].own, explicit: [...explicit[j]] })),
    comps, transfers, decays, init,
    lungModel: lungName, f1Parent: parentF1,
  };
}

/* What members of the public deposit of an aerosol of 1 um AMAD in the
   bronchi, the bronchioles and the alveolar region, in percent of the
   intake, at 3 months, 1, 5, 10 and 15 years and for the adult: the
   two-decimal figures of Publication 71's table of regional deposition,
   which Publication 72's coefficients were calculated with. DCAL's file
   (and the help of the ICRP's database) gives each compartment to four
   figures, which add up to 1.2860, 1.9510 and 11.4800 % for the adult; the
   database's doses are those of 1.29, 1.95 and 11.48 %, and so at every age
   -- to 1e-5 in the alveolar region and the bronchioles, the bronchi within
   3e-4 -- and only at 1 um: at its nine other particle sizes the database
   has the four-figure fractions, and the page's doses are its own to five
   figures (tests' README). Sixteen of the eighteen are the file's totals
   rounded; the bronchi at 5 years, 1.0350 % in the file, are 1.03, and the
   bronchioles at 3 months 2.05, where the file's three compartments add up
   to 2.044 % and its sequestered fraction (0.7 % of the region) says 2.046.
   The extrathoracic regions' four figures are two decimals already. */
export const DEPOSITION_71 = {
  100: { BBi: 1.04, bbe: 2.05, AI: 8.56 },
  365: { BBi: 1.04, bbe: 1.71, AI: 9.64 },
  1825: { BBi: 1.03, bbe: 1.85, AI: 9.85 },
  3650: { BBi: 1.17, bbe: 1.70, AI: 9.51 },
  5475: { BBi: 1.69, bbe: 2.00, AI: 10.65 },
  7300: { BBi: 1.29, bbe: 1.95, AI: 11.48 },
};

/* The deposition fractions of ICRP66.DEP for a reference age and AMAD. Ages
   between reference individuals are not interpolated: the ICRP gives
   coefficients only at the reference ages, and DCAL deposits per reference
   individual. AMADs between the 13 tabulated values are interpolated
   linearly in log AMAD. With `printed` the thoracic regions of an aerosol of
   1 um take Publication 71's totals (DEPOSITION_71), each region's
   compartments keeping their shares of it. */
export function depositionFor(models, intakeAge, amad, printed = false) {
  const dep = models.deposition;
  const groups = dep.groups.filter((g) => typeof g.age === 'number');
  let g = groups[0];
  for (const x of groups) if (x.age <= intakeAge) g = x;
  const a = dep.amad;
  const out = {};
  const la = Math.log(amad);
  let k = a.findIndex((x) => x >= amad);
  if (k < 0) k = a.length - 1;
  for (const [name, fr] of Object.entries(g.fractions)) {
    if (a[k] === amad || k === 0) { out[name] = fr[k]; continue; }
    const w = (la - Math.log(a[k - 1])) / (Math.log(a[k]) - Math.log(a[k - 1]));
    out[name] = fr[k - 1] + w * (fr[k] - fr[k - 1]);
  }
  const table = printed && amad === 1 ? DEPOSITION_71[g.age] : null;
  if (table) {
    for (const [region, percent] of Object.entries(table)) {
      const names = Object.keys(out).filter((n) => n.startsWith(region));
      const total = names.reduce((sum, n) => sum + out[n], 0);
      if (total > 0) for (const n of names) out[n] *= percent / 100 / total;
    }
  }
  return out;
}

const NOBLE = new Set(['He', 'Ne', 'Ar', 'Kr', 'Xe', 'Rn']);
const BONE = new Set(['C_Bone-S', 'C_Bone-V', 'T_Bone-S', 'T_Bone-V']);

/**
 * ICRP 30's rule for a noble-gas daughter under shared kinetics (and for one
 * with no model of its own under independent kinetics), as the fraction of it
 * that the body keeps, by source region; null when the member is no noble gas.
 * The fraction decays where it is formed, but where the body keeps only part
 * of the gas (`moves`), that part moves as the parent does, as a member
 * with the parent's model.
 *   222Rn from 226Ra: escapes from soft tissues; 30 % of it decays in bone
 *   220Rn: decays at the site of production
 *   83mKr from 83Rb: 20 % decays at the site, 80 % escapes
 *   any other noble gas: escapes before it decays, unless the body keeps it
 *     (`kept`: a radioactive member that is no noble gas follows it), when it
 *     has the parent's model like any member (null)
 * Publication 30's words are "decays at the site of production" for 83mKr
 * too, and DCAL's reading keeps it there; in the doses of the ICRP's
 * database of dose coefficients the fifth of it moves as its parent does,
 * as 125Xe does. It shows where the parent moves faster than the krypton
 * decays: after 83Br (2.4 h) swallowed, the krypton formed in the stomach's
 * contents passes on with them and is absorbed, and with it staying there
 * the stomach wall got 1.017 times the database's dose and every other
 * tissue 0.995 (after Type F 1.015 and 0.998); moving, every tissue is
 * within 0.15 %, and after 83Rb, whose krypton forms in the tissues, within
 * 0.5 % (0.7 % with it staying). After 83Se, whose chain runs through 83Br,
 * the lower large intestine got 0.98 of the database's dose with the
 * krypton staying; moving, every tissue is within 0.2 % (the 5-year-old's
 * small intestine aside).
 */
export function nobleGasRule(member, parent, halfLifeDays, kept = false) {
  const el = elementOf(member);
  if (!NOBLE.has(el)) return null;
  const moving = (f) => Object.assign(f, { moves: true });
  // 220Rn (56 s) decays where it is born; so, a fortiori, do 219Rn (4 s) and 218Rn (35 ms).
  if (member === 'Rn-220' || halfLifeDays < 60 / 86400) return () => 1;
  if (member === 'Rn-222' && parent === 'Ra-226') return moving((region) => (BONE.has(region) ? 0.3 : 0));
  if (member === 'Kr-83m') return moving(() => 0.2);
  return kept ? null : () => 0;
}

/* The source regions a systemic model names: those it carries the
   radionuclide into by one of its transfers -- "a region is considered a
   source region for a given radionuclide provided it receives that
   radionuclide from one or more sources other than by ingrowth"
   (ORNL/TM-2001/190, 9.3.1 step 1). DCAL's files for chain members also give
   compartments that a member only leaves: in RAU, radium formed from thorium
   in the testes, ovaries, kidneys and red marrow returns to blood. Those are
   not its source regions but part of its Other, which matters for how its
   Other activity is shared out (dose60.js): counted as its own, they left the
   testes at a twentieth of ICRP 72's doses for 210Pb and at a third for 232U. */
export function explicitRegions(sys) {
  const out = new Set();
  for (const [from, to, rates] of sys.transfers) {
    if (rates.every((r) => r === 0)) continue;
    const r = regionOf(to);
    if (!r || r === regionOf(from) || ['Blood', 'Other', 'Body_Tis', 'BT-Soft', 'Urine', 'Feces', 'Excreta'].includes(r)) continue;
    if (CONTENTS.has(r) || LUNG_REGIONS.has(r)) continue;
    out.add(r);
  }
  return out;
}

/* The tissues a systemic model lists at all, those it only leaves too (see
   gasRegions in assemble60). */
export function listedRegions(sys) {
  const out = new Set();
  for (const [from, to] of sys.transfers) {
    for (const name of [from, to]) {
      const r = regionOf(name);
      if (!r || ['Blood', 'Other', 'Body_Tis', 'BT-Soft', 'Urine', 'Feces', 'Excreta'].includes(r)) continue;
      if (CONTENTS.has(r) || LUNG_REGIONS.has(r)) continue;
      out.add(r);
    }
  }
  return out;
}
