#!/usr/bin/env node
/*
  Build the ICRP 60 system's data for dose_coefficients.html from DCAL.

      node dose_coefficients/scripts/gen-dose-icrp60.mjs <DCAL app folder> <ICRP-07 data folder>

  DCAL (Eckerman and Leggett, ORNL/TM-2001/190) is the software the ICRP's
  age-dependent dose coefficients for members of the public were computed with
  (Publications 56, 67, 69, 71, 72; compiled in Publication 119). ORNL
  distributes it at https://www.ornl.gov/crpk/software as DCAL01_setup.zip,
  an Inno Setup installer: unpack it with `innoextract DCAL01_setup.exe` and
  pass the resulting app/ folder. The second argument is only for the energy
  grid of the beta spectra, which the ICRP 38 file leaves implicit and the
  ICRP 107 file (ICRP-07.BET, in ORNL's Radiological Toolbox) writes out.

  Writes dose_coefficients/data/icrp60/:

      decay/index.json   every ICRP 38 nuclide: half-life, decay mode,
                         daughters and branching, emitted energy by kind
      decay/<El>.json    the radiations of each element's nuclides: lines and
                         beta spectra, read only when a chain needs them;
                         a line is [energy, yield], an L X-ray also its
                         series and atom ("a52"), an Auger electron its
                         group and atom ("KLL52": lib/dose-decay.mjs)
      saf.json           specific absorbed fractions for photons in the
                         Cristy-Eckerman phantoms (newborn, 1, 5, 10, 15 y,
                         adult male, adult female), region masses, the
                         absorbed fractions for electrons and alphas, and
                         the ICRP 66 respiratory-tract absorbed fractions
      models.json        the biokinetic models: every systemic model and f1
                         file of DCAL's FGR-13 library (the ICRP 72 models),
                         the assignment rules, the ICRP 66 respiratory tract
                         models for Types F, M and S and for gases and
                         vapours, the deposition fractions, the ICRP 30
                         gastrointestinal tract, the bladder voiding rates
      cases.json         the inhalation and ingestion cases DCAL's batch
                         files ran: chain length, kinetics of the progeny,
                         special model and f1 files, adult age; and the four
                         strong fissioners they leave out (addLeftOut)

  The numbers are the files' own; nothing is fitted or rounded beyond the six
  significant figures the files carry. The series of the L X-rays and the
  groups of the Auger electrons are the one thing added, from the binding
  energies of dose_coefficients/data/atomic/.
*/
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { icrp38Nuclides, icrp107Nuclides, labelLSeries, labelAugerGroups, compactRad, compactSpectrum, sig } from './lib/dose-decay.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const OUT = path.join(ROOT, 'dose_coefficients/data/icrp60');

const [appDir, icrp07Dir] = process.argv.slice(2);
if (!appDir || !icrp07Dir) {
  console.error('usage: node dose_coefficients/scripts/gen-dose-icrp60.mjs <DCAL app folder> <ICRP-07 data folder>');
  process.exit(2);
}
const DAT = path.join(appDir, 'DAT');
const read = (...p) => fs.readFileSync(path.join(...p), 'latin1').replace(/\r/g, '').replace(/\x1a/g, '');
const write = (rel, obj) => {
  const file = path.join(OUT, rel);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(obj));
  return fs.statSync(file).size;
};

/* ==========================================================================
   Decay data
   ========================================================================== */

/* ICRP 38's data file tells isomer pairs apart by a and b, in order of
   half-life, where ICRP 107, and ICRP 119 after it (its Table 2.3), write
   the ground state plainly and the excited state with m (or n): Eu-150a is
   the 12.62 h isomer, Eu-150m; Eu-150b the 34.2 y ground state, Eu-150. Two
   pairs are the other way round in ICRP 38 itself: its Rh-102 (2.9 y) and
   Ta-180 (1.0E13 y) are the excited states that ICRP 119 lists as Rh-102m
   and Ta-180m. The page uses ICRP 119's names throughout; the half-lives
   are ICRP 38's. ICRP 72 printed ICRP 38's names, a pair under one name
   with its two half-lives: dose_coefficients/js/names72.js has what it prints
   where that is not the page's name. */
export const RENAME_38 = {
  'Eu-150a': 'Eu-150m', 'Eu-150b': 'Eu-150', 'In-110a': 'In-110m', 'In-110b': 'In-110',
  'Ir-186a': 'Ir-186', 'Ir-186b': 'Ir-186m', 'Ir-192m': 'Ir-192n', 'Nb-89a': 'Nb-89m', 'Nb-89b': 'Nb-89',
  'Nb-98': 'Nb-98m', 'Np-236a': 'Np-236', 'Np-236b': 'Np-236m', 'Re-182a': 'Re-182m', 'Re-182b': 'Re-182',
  'Sb-120a': 'Sb-120', 'Sb-120b': 'Sb-120m', 'Sb-128a': 'Sb-128m', 'Sb-128b': 'Sb-128',
  'Ta-178a': 'Ta-178', 'Ta-178b': 'Ta-178m', 'Rh-102': 'Rh-102m', 'Rh-102m': 'Rh-102',
  'Ta-180': 'Ta-180m', 'Ta-180m': 'Ta-180', 'Es-250': 'Es-250m',
};
const rename38 = (n) => RENAME_38[n] || n;

/* Ir-193m. Publication 72 gives coefficients for it, with a half-life of
   11.9 d, and Publication 38 has no such nuclide (not in ICRP38.NDX, nor in
   ORNL's other copies of the file; FGR 13 leaves it out). What the ICRP's
   coefficients were calculated with is not published. The page takes its
   radiations from Publication 107, the ICRP's later decay data, and keeps
   Publication 72's half-life. With Publication 107's 10.53 d the tissues
   that get their dose from iridium in the body come out 5 % below the
   ICRP's database of dose coefficients and the walls of the gut 7 % above;
   with 11.9 d the first are 6 % above and the walls 8 %, one cause for
   both: the half-life is right and the energy per decay higher than in
   whatever the ICRP had. (Publication 107's conversion electrons alone,
   0.0713 of its 0.0776 MeV of electrons, give the effective dose after
   swallowing within 1 %; but the airways' doses say that the ICRP's
   radiations differed in more than the Auger electrons.) The effective
   dose is 8 % above Publication 72's swallowed, 4 % breathed in as Type M
   or S and 2-5 % as Type F (6 % below at 3 months). The engine takes these
   radiations as the file has them, not as a table of Publication 38 would
   print them (index.from). The daughter, Ir-193, is stable. */
const FROM_107 = { 'Ir-193m': { t: '11.9d', T: 11.9, after: 'Ir-192m' } };
function addFrom107(nucs) {
  const all = icrp107Nuclides(icrp07Dir);
  for (const [name, { t, T, after }] of Object.entries(FROM_107)) {
    if (nucs.some((n) => n.name === name)) throw new Error(`${name} is in ICRP38.NDX`);
    const n = all.find((x) => x.name === name);
    const at = nucs.findIndex((x) => x.name === after);
    if (!n || at < 0) throw new Error(`${name}: not in ICRP-07.NDX, or no ${after} in ICRP38.NDX`);
    if (n.d.some(([d]) => all.some((x) => x.name === d && x.T > 0))) throw new Error(`${name}: a radioactive daughter`);
    nucs.splice(at + 1, 0, { ...n, t, T, d: [], from: `ICRP 107 (half-life ${n.t})` });
  }
}

function buildDecay() {
  const nucs = icrp38Nuclides(path.join(DAT, 'nuc'), path.join(icrp07Dir, 'icrp-07.bet'));
  addFrom107(nucs);
  // The series of the L X-rays, from the binding energies of the page's atomic tables.
  const ATOMIC = path.join(ROOT, 'dose_coefficients/data/atomic');
  const symbols = JSON.parse(fs.readFileSync(path.join(ATOMIC, 'index.json'), 'utf8')).elements;
  const atomTable = (Z) => (symbols[Z - 1] ? JSON.parse(fs.readFileSync(path.join(ATOMIC, `${symbols[Z - 1]}.json`), 'utf8')) : null);
  const zOf = (el) => symbols.indexOf(el) + 1;
  const marked = labelLSeries(nucs, atomTable, zOf);
  console.log(`decay: ${marked.lines} L X-rays of ${marked.nuclides} nuclides marked with their series`);
  const grouped = labelAugerGroups(nucs, atomTable, zOf);
  console.log(`decay: ${grouped.lines} Auger electron lines of ${grouped.nuclides} nuclides marked with their groups, ${grouped.single} single`);
  const index = {};
  const byEl = {};
  for (const n of nucs) {
    const name = rename38(n.name);
    index[name] = { t: n.t, T: sig(n.T, 8), m: n.mode, d: n.d.map(([d, b]) => [rename38(d), sig(b)]), E: n.E };
    if (name !== n.name) index[name].icrp38 = n.name;
    if (n.from) index[name].from = n.from;
    (byEl[n.el] ||= {})[name] = { r: compactRad(n.rad), bs: compactSpectrum(n.bs) };
  }
  let bytes = write('decay/index.json', { source: 'ICRP Publication 38, from DCAL (ICRP38.NDX, .RAD, .BET); Ir-193m, which it has not, from ICRP Publication 107 (ICRP-07.NDX, .RAD) with the half-life of ICRP Publication 72', nuclides: index });
  for (const [el, obj] of Object.entries(byEl)) bytes += write(`decay/${el}.json`, obj);
  console.log(`decay: ${nucs.length} nuclides of ${Object.keys(byEl).length} elements, ${(bytes / 1e6).toFixed(2)} MB`);
}

/* ==========================================================================
   Specific absorbed fractions, masses, absorbed fractions
   ========================================================================== */
const PHANTOMS = [['A00', 'Newborn', 0], ['A01', 'Age 1', 365], ['A05', 'Age 5', 1825], ['A10', 'Age 10', 3650],
  ['A15', 'Age 15', 5475], ['AM', 'Adult male', 7300], ['AF', 'Adult female', 7300]];
const PHOTON_E = [0.01, 0.015, 0.02, 0.03, 0.05, 0.1, 0.2, 0.5, 1.0, 1.5, 2.0, 4.0];

function readSafFile(ext) {
  const rx = /^(.{8})<-(.{8})((?:\s+[-+0-9.Ee]+){12})\s*$/;
  const out = { targets: [], sources: [], saf: {} };
  for (const l of read(DAT, 'saf', `PSAFTX66.${ext}`).split('\n')) {
    const m = rx.exec(l);
    if (!m) continue;
    const t = m[1].trim(), s = m[2].trim();
    const v = m[3].trim().split(/\s+/).map(Number);
    if (!out.targets.includes(t)) out.targets.push(t);
    if (!out.sources.includes(s)) out.sources.push(s);
    out.saf[`${t}<-${s}`] = v.every((x) => x === 0) ? 0 : v;
  }
  return out;
}

function readMasses(ext) {
  const out = { targets: {}, sources: {} };
  let block = null;
  for (const l of read(DAT, 'saf', `REGMASS.${ext}`).split('\n')) {
    if (/^MASS TARGET/.test(l)) { block = 'targets'; continue; }
    if (/^MASS SOURCE/.test(l)) { block = 'sources'; continue; }
    if (/^END/.test(l)) { block = null; continue; }
    if (!block) continue;
    const m = /^(\S+)\s+([-+0-9.Ee]+)/.exec(l);
    if (m) out[block][m[1]] = Number(m[2]);
  }
  return out;
}

function readElAlpha(ext) {
  const out = { electron: {}, alpha: {} };
  let block = null;
  for (const l of read(DAT, 'saf', `ELALPHAF.${ext}`).split('\n')) {
    if (/^ELECTRON AFs/.test(l)) { block = 'electron'; continue; }
    if (/^ALPHA AFs/.test(l)) { block = 'alpha'; continue; }
    if (/^END/.test(l)) { block = null; continue; }
    if (!block) continue;
    const m = /^(\S+)\s*<-(\S+)\s+([-+0-9.Ee]+)/.exec(l);
    if (m) out[block][`${m[1]}<-${m[2]}`] = Number(m[3]);
  }
  return out;
}

/* AF_ELEC.LNG / AF_ALPHA.LNG: ICRP 66 Annex H, a column per source-target
   pair and a row per energy; "Cutoff energy" row below. */
function readLungAF(file) {
  const lines = read(DAT, 'saf', file).split('\n');
  const sources = lines[1].trim().split(/\s+/).slice(1);
  const targets = lines[2].trim().split(/\s+/).slice(1);
  const energies = [], values = sources.map(() => []);
  for (const l of lines.slice(3)) {
    if (/^-{5}/.test(l)) break;
    const t = l.trim().split(/\s+/);
    if (t.length !== sources.length + 1) continue;
    energies.push(Number(t[0]));
    t.slice(1).forEach((v, k) => values[k].push(Number(v)));
  }
  const cut = lines.find((l) => /^Cut ?off/.test(l) || /^Cutoff/.test(l));
  return { energies, pairs: sources.map((s, k) => ({ source: s, target: targets[k], af: values[k] })), note: lines.slice(lines.findIndex((l) => /^-{5}/.test(l)) + 1).join('\n').trim(), cutoffRow: cut || null };
}

function buildSaf() {
  const phantoms = {};
  for (const [ext, label, ageDays] of PHANTOMS) {
    const s = readSafFile(ext);
    phantoms[ext] = { label, ageDays, ...s, masses: readMasses(ext), af: readElAlpha(ext) };
  }
  const bytes = write('saf.json', {
    source: 'Cristy and Eckerman (1987, 1993), ORNL/TM-8381 and ORNL/TM-12351, as distributed with DCAL (PSAFTX66, REGMASS, ELALPHAF, AF_ELEC.LNG, AF_ALPHA.LNG)',
    photonEnergies: PHOTON_E,
    phantoms,
    lungAF: { electron: readLungAF('AF_ELEC.LNG'), alpha: readLungAF('AF_ALPHA.LNG') },
  });
  console.log(`saf: ${Object.keys(phantoms).length} phantoms, ${phantoms.AM.targets.length} targets x ${phantoms.AM.sources.length} sources, ${(bytes / 1e6).toFixed(2)} MB`);
}

/* ==========================================================================
   Biokinetic models
   ========================================================================== */

/* A DEF file: title, "  n : Number of age groups", three lines of text, n
   ages, then "From      ->To        r1 r2 ..." (A10, '->', A10, rates). */
function readDef(file) {
  const lines = read(file).split('\n');
  const nAge = Number(lines[1].split(':')[0].trim().split(/\s+/)[0]);
  const ages = [], ageNames = [];
  for (let i = 0; i < nAge; i++) {
    const m = /^\s*(\d+)\s*(.*)$/.exec(lines[5 + i]);
    ages.push(Number(m[1]));
    ageNames.push(m[2].trim());
  }
  const transfers = [];
  let i = 5 + nAge;
  for (; i < lines.length; i++) {
    const l = lines[i];
    if (/^EOF/.test(l)) break;
    if (!l.includes('->')) continue;
    const from = l.slice(0, 10).trim(), to = l.slice(12, 22).trim();
    const rates = l.slice(22).trim().split(/\s+/).filter(Boolean).map(Number);
    if (rates.length !== nAge) throw new Error(`${file}: ${rates.length} rates for ${nAge} ages in "${l}"`);
    transfers.push([from, to, rates]);
  }
  return { title: lines[0].trim(), text: lines.slice(2, 5).map((s) => s.trim()).filter((s) => s && !/^\*+$/.test(s)), ages, ageNames, transfers, notes: lines.slice(i + 1).join('\n').trim() };
}

/* A GF1 file: title, "n : Number of age groups", three lines, then n lines
   of "f1 age" in free form. */
function readGf1(file) {
  const lines = read(file).split('\n');
  const n = Number(lines[1].split(':')[0].trim().split(/\s+/)[0]);
  const ages = [], f1 = [];
  for (let i = 0; i < n; i++) {
    const t = lines[5 + i].trim().split(/[\s,]+/);
    f1.push(Number(t[0]));
    ages.push(Number(t[1]));
  }
  return { title: lines[0].trim(), text: lines.slice(2, 5).map((s) => s.trim()).filter((s) => s && !/^\*+$/.test(s)), ages, f1 };
}

/* An LNG file (respiratory tract model): title, "n [m] : Number of
   compartments [and compartments with deposition]", two lines, n compartment
   names (a deposition fraction beside the first m for gases and vapours),
   then transfers as in a DEF file but with one rate. */
function readLng(file) {
  const lines = read(file).split('\n');
  const head = lines[1].split(':')[0].trim().split(/\s+/).map(Number);
  const n = head[0];
  const comps = [], deposition = {};
  let i = 4;
  for (let k = 0; k < n; k++, i++) {
    const t = lines[i].trim().split(/\s+/);
    comps.push(t[0]);
    if (t.length > 1) deposition[t[0]] = Number(t[1]);
  }
  const transfers = [];
  for (; i < lines.length; i++) {
    const l = lines[i];
    if (/^EOF/.test(l)) break;
    if (!l.includes('->')) continue;
    transfers.push([l.slice(0, 10).trim(), l.slice(12, 22).trim(), Number(l.slice(22).trim().split(/\s+/)[0])]);
  }
  return { title: lines[0].trim(), text: [lines[2].trim(), lines[3].trim()].filter(Boolean), compartments: comps, deposition, transfers, notes: lines.slice(i + 1).join('\n').trim() };
}

/*
  The systemic models ICRP 72 used for actinium and protactinium. ICRP 72
  took them from ICRP 30 Part 3 (its table of models says so), while DCAL's
  FGR-13 library -- like its ICRP 68 one -- carries updated models based on
  americium (Ac) and thorium (Pa), and FGR 13 says so (ORNL/TM-2001/190,
  3.3.1). These are ICRP 30 Part 3's metabolic data written the way DCAL
  writes its other ICRP 30 models (Ho, Bk, ...): blood clears with a half-time
  of 0.25 d; bone deposits go half to cortical, half to trabecular surfaces
  (every isotope of both elements is a bone-surface seeker there); what is
  excreted goes to urine and faeces equally (ICRP 68).

    Ac  0.45 to bone, 100 y; 0.45 to liver, 40 y; testes 3.5E-4 and ovaries
        1.1E-4 of what leaves blood, retained indefinitely; the rest excreted
    Pa  0.40 to bone, 100 y; 0.15 to liver, 0.7 of it with 10 d and 0.3 with
        60 d; 0.02 to kidneys, 0.2 with 10 d and 0.8 with 60 d; the rest
        excreted

  And gold, whose model is ICRP 30 Part 2's in both: all of it through the
  body with 3 d, excreted in urine. DCAL's Au.DEF has that, and beside it a
  way from blood straight to the bladder contents (28.6 of 1028.6 d-1) that
  the ICRP's coefficients do not have: with it every tissue of the body gets
  2.2-2.5 % less than in the ICRP's database of dose coefficients after gold
  breathed in as Type F and the bladder wall 1.8 % more, without it the
  adult's are the database's within 0.2 % (README of the page's tests).
  Au_I30 is Au.DEF without that way.

  And three more of ICRP 30's models, in how they leave blood. DCAL's files
  write "goes to its tissues at once" as 1000 d-1 out of blood, a minute and
  a half there on average. For potassium the ICRP's coefficients have the
  transfer compartment of ICRP 30 instead, cleared with a half-time of 0.25
  d: with it 40K's doses follow the database in time (muscle 0.9967 of it at
  1 d and 0.9934 from a month on without, the bladder wall 1.07 at 1 d). For
  fluorine, thallium and gold they have no time in blood at all: 18F decays
  there by 0.9 % at 1000 d-1, which took 0.7 % from the bone surface and
  gave 0.7 % to the muscle and 1.5 % to the bladder wall; with INSTANT d-1
  every soft tissue is the database's to 1e-5. K_I30, F_I30, TL_I30 and
  AU_I30 are the files with these rates out of blood.

  And nickel, by ICRP 67: of what leaves blood 0.02 to the kidneys (0.2 d),
  0.30 "to all organs (including kidneys)" (1200 d), the rest excreted. DCAL's
  Ni.DEF has the 0.30 in Body_Tis, the whole body as one source. The ICRP's
  coefficients have it in two places: the kidneys' share of it, their mass
  over the body's, in a second kidney compartment, and the rest in the other
  tissues -- the rest of the body, which is without the heart's contents and
  whose doses stay those of its own mass as a child grows, while the kidneys
  keep what they got. With Ni.DEF 63Ni's dose to the tissues is 0.9927 of the
  database's from a month on (0.9932-0.9938 for intakes in childhood) and to
  the kidneys of a child 0.92-0.96; this way both follow it in time to 1e-4
  at every age, with the shares KIDNEYS_OF_BODY, the kidneys' mass over the
  mass of the body's tissues in REGMASS (the newborn's for the 3-month-old;
  the adult's doses have 0.00451 where 310 g over 68.831 kg is 0.00450).
  NI_I72.

  And iron, by ICRP 69, whose "other soft tissues" DCAL's Fe.DEF puts in
  BT-Soft, the body's tissues without the mineral bone, which irradiate
  every target alike, the liver, spleen and red marrow that the model names
  too. In the ICRP's coefficients they are the rest of the body, which gives
  nothing to a named organ: with BT-Soft 55Fe's spleen got 1.23 of the
  database's dose on the first day, the liver 1.03 and the red marrow 1.02
  in the long run and the bone surface 0.98; this way all are within 0.15 %
  for the adult. FE_I72 is Fe.DEF with BT-Soft read as Other, and with three
  things about what leaves the body as the database's doses have them:

  - The iron that the soft tissues' store loses ("BT-Soft_2 -> Excreta" in
    Fe.DEF, a way out of the body past every tissue) leaves half in the
    urine and half in the faeces, the database's rule for a loss whose route
    a model does not give ("a default urinary : faecal excretion ratio of 1
    is applied"): half to the urinary bladder's contents and half to the
    contents of the lower large intestine. With Excreta 55Fe's bladder wall
    fell behind the muscle by 0.16 % in the long run and the lower large
    intestine by 0.4 % (60Fe's by 0.6 %); this way the adult's bladder wall
    is the muscle's ratio to 1e-5 at every time and the intestine's stays
    within 2e-4 of its first day's. (By way of the upper large intestine,
    where the database's help has systemic activity enter, its wall would be
    0.2 % above the database's.)
  - The bladder empties at 12 d-1 at every age, the adult's rate, where the
    other elements have Publication 67's 40 d-1 at 3 months and 32 at 1 year:
    on the first day after iron is swallowed the bladder wall got 0.79 of
    the database's dose at 3 months and 0.86 at 1 year, and gets 1.0007 and
    1.0003 this way. Iron alone: after thirty other nuclides swallowed at
    3 months the bladder wall keeps to the muscle's ratio on the first day
    (within 0.1 %; thorium and radium, off as a whole that day, 0.3-0.6 %).
  - That store's loss at 3 months is 5.63e-4 d-1, the adult's, where Fe.DEF
    has 4.29e-3 (and 2.59e-3 at 1 year, 9.23e-4 at 5 and 10, 6.25e-4 at 15).
    With Fe.DEF's, every tissue's dose after an intake at 3 months fell
    behind the database's from the second week on, 1.2-1.9 % low from a year
    on, and by no more than that: a rate too high at 3 months that meets the
    database's at 1 year. Between 5.6e-4 and 6.3e-4 the doses follow the
    database's as the adult's do (55Fe's muscle 0.99997, 1.00000, 1.00000,
    1.00006 and 1.00029 at a day, a month, 1 year, 5 years and in the end;
    the adult's 0.99996, 0.99999, 1.00005, 1.00024, 1.00041).

  And germanium, by ICRP 30: of what leaves blood half to the kidneys (0.02
  d) and half "uniformly distributed throughout all other organs and tissues
  of the body" (1 d). DCAL's Ge.DEF has that half in Body_Tis, the whole body
  as one source, which irradiates the kidneys too; in the ICRP's
  coefficients it is the rest of the body, which gives nothing to the
  kidneys. With Body_Tis the kidneys got 1.18-1.26 times the database's dose
  after every isotope (66Ge, 68Ge, 69Ge, 71Ge, 77Ge) at every age, building
  up after the first day as that half decays, and every other tissue 0.99;
  this way all are within 0.1 %. GE_I30 is Ge.DEF with Body_Tis read as
  Other.

  And 131Sb's chain, which DCAL runs with independent kinetics, with files
  of its own for antimony (SB_I.DEF: Sb.DEF with small kidney and thyroid
  compartments where its daughters go), for tellurium as antimony's
  daughter (TESB.DEF, tellurium's model) and for iodine as antimony's
  (I-SB.DEF). In the ICRP's coefficients the antimony and its tellurium
  move as antimony (Sb.DEF) and the iodine as iodine, as Publication 30
  treats iodine formed from tellurium. With TESB.DEF the bone surface got
  0.84-0.90 of the database's dose after 131Sb swallowed or breathed in as
  Type F, the red marrow 0.86-0.98, the liver 0.96-0.99, the kidneys up to
  1.085 times it; this way every tissue is within 1 % after Types F, M and
  S, and after an ingestion within 0.4 % but the bone surface, 0.97-0.99 of
  the database's dose (a gap that builds up between the first week and the
  first month after the intake, not found: test README). The tellurium is
  absorbed from the gut with its own f1 (with antimony's the bone surface
  would get 0.68 of the database's dose at 3 months and 0.77 in the adult).
  SB_I_I72 and TESB_I72 are Sb.DEF.

  And caesium (Publication 56), whose whole-body retention has two
  components from 5 years on (45 % at 9.1 d and 55 % at 30 d at 5 years, 10
  and 90 % at 2 and 110 d in the adult) and one before: 100 % at 16 d at 3
  months, at 13 d at 1 year. The database's own table gives the first
  component "-" at those ages. Cs.DEF has the one component as two equal
  halves with the same loss, the same at those ages, but between 1 and 5
  years the rates are interpolated, and there the database's doses are
  those of the first component with no share and no loss at 1 year: its
  share and its loss rate both grow from nothing. With Cs.DEF the body's
  tissues got 0.937 of the database's dose after 135Cs breathed in as Type
  M at 1 year of age and 0.935 after Type S (0.74-0.84 of it in the years
  from age 1 to 6, and exactly its dose after them), 0.976 after 137Cs Type
  M; swallowed at 1 year 0.998. This way 135Cs is the database's dose in
  every interval by every route at every age, every tissue within 0.1 %.
  CS_I72 is Cs.DEF with Body_Tis_1's share and losses zero at 3 months and
  1 year.
*/
const INSTANT = 1e7; // d-1 out of blood where a model has no time there
// The kidneys' share of the body's tissues at 3 months (the newborn's), 1, 5, 10 and 15 years and in the adult.
const KIDNEYS_OF_BODY = [22.9 / 3535.7, 62.9 / 9543.1, 116 / 19458, 173 / 32620, 248 / 55825, 0.00451];
/* Ni.DEF with what it gives the whole body divided between a second kidney
   compartment and the other tissues, by age. */
function nickel67(ni) {
  if (ni.ages.length !== 1) throw new Error('Ni.DEF: one set of rates expected');
  const all = (v) => KIDNEYS_OF_BODY.map(() => v);
  const transfers = [];
  for (const [from, to, [rate]] of ni.transfers) {
    if (from === 'Blood' && to === 'Body_Tis') transfers.push(['Blood', 'Kidneys_b', KIDNEYS_OF_BODY.map((k) => rate * k)], ['Blood', 'Other', KIDNEYS_OF_BODY.map((k) => rate * (1 - k))]);
    else if (from === 'Body_Tis') transfers.push(['Kidneys_b', to, all(rate)], ['Other', to, all(rate)]);
    else transfers.push([from === 'Kidneys' ? 'Kidneys_a' : from, to === 'Kidneys' ? 'Kidneys_a' : to, all(rate)]);
  }
  if (transfers.length !== ni.transfers.length + 3) throw new Error('Ni.DEF: not the whole body with a way in and two out');
  return { title: 'Nickel, ICRP 67', text: ['ICRP Publication 67, as used in ICRP Publication 72'], ages: [100, 365, 1825, 3650, 5475, 7300],
    ageNames: ['3 mo-old', '1 y-old', '5 y-old', '10 y-old', '15 y-old', 'Adult'], transfers, notes: '' };
}

/* Fe.DEF with its soft-tissue compartments in Other, the store's loss half
   to the urinary bladder's contents and half to the lower large intestine's,
   at 3 months at the adult's rate, and the bladder emptying at 12 d-1 at
   every age (a model's own UB_Cont -> Urine replaces ICRP67.BLD's:
   model60.js). */
function iron69(fe) {
  const other = (name) => name.replace(/^BT-Soft/, 'Other');
  const transfers = [];
  let lost = 0;
  for (const [from, to, rates] of fe.transfers) {
    if (to !== 'Excreta') { transfers.push([other(from), other(to), rates]); continue; }
    if (fe.ages[0] !== 100 || fe.ages[fe.ages.length - 1] !== 7300 || rates[0] !== 4.29e-3) throw new Error('Fe.DEF: the loss from BT-Soft_2 is not as expected');
    const own = [rates[rates.length - 1], ...rates.slice(1)]; // at 3 months the adult's
    transfers.push([other(from), 'UB_Cont', own.map((r) => r / 2)], [other(from), 'LLI_Cont', own.map((r) => r / 2)]);
    lost++;
  }
  if (lost !== 1) throw new Error('Fe.DEF: one loss to Excreta expected');
  transfers.push(['UB_Cont', 'Urine', fe.ages.map(() => 12)]);
  if (transfers.filter(([from, to]) => /^Other/.test(from) || /^Other/.test(to)).length !== 6) throw new Error('Fe.DEF: five ways into and out of BT-Soft expected');
  return { title: 'Iron, ICRP 69', text: ['ICRP Publication 69, as used in ICRP Publication 72'], ages: fe.ages, ageNames: fe.ageNames, transfers, notes: '' };
}

/* Ge.DEF with its Body_Tis, "all other organs and tissues" beside the
   kidneys, read as Other. */
function germanium30(ge) {
  const other = (name) => (name === 'Body_Tis' ? 'Other' : name);
  const transfers = ge.transfers.map(([from, to, rates]) => [other(from), other(to), rates]);
  if (transfers.filter(([from, to]) => from === 'Other' || to === 'Other').length !== 3
    || !transfers.some(([from, to]) => from === 'Blood' && to === 'Kidneys')) throw new Error('Ge.DEF: the kidneys and Body_Tis, with one way into it and two out, expected');
  return { title: 'Germanium, ICRP 30', text: ['ICRP Publication 30, as used in ICRP Publication 72'], ages: ge.ages, ageNames: ge.ageNames, transfers, notes: '' };
}

/* Cs.DEF with caesium's first component (Body_Tis_1) absent at 3 months
   and 1 year: no share and no loss there, from which both grow to their
   5-year values. */
function caesium56(cs) {
  const row = (a, b) => cs.transfers.find(([x, y]) => x === a && y === b);
  const in1 = row('Blood', 'Body_Tis_1'), in2 = row('Blood', 'Body_Tis_2');
  const out = (c) => cs.transfers.filter(([x]) => x === c).map(([, , r]) => r);
  const lost = (c, i) => out(c).reduce((s, r) => s + r[i], 0);
  if (cs.ages[0] !== 100 || cs.ages[1] !== 365 || !in1 || !in2) throw new Error('Cs.DEF: 3 months and 1 year first, and two body compartments, expected');
  for (const i of [0, 1]) {
    if (Math.abs(in1[2][i] - in2[2][i]) > 1e-9 * in2[2][i] || Math.abs(lost('Body_Tis_1', i) - lost('Body_Tis_2', i)) > 1e-9 * lost('Body_Tis_2', i)) {
      throw new Error('Cs.DEF: one component in two equal halves expected at 3 months and 1 year');
    }
  }
  const transfers = cs.transfers.map(([f, t, r]) => {
    const v = r.slice();
    for (const i of [0, 1]) {
      if (f === 'Blood' && t === 'Body_Tis_2') v[i] = in1[2][i] + in2[2][i];
      else if ((f === 'Blood' && t === 'Body_Tis_1') || f === 'Body_Tis_1') v[i] = 0;
    }
    return [f, t, v];
  });
  return { title: 'Caesium, ICRP 56', text: ['ICRP Publication 56, as used in ICRP Publication 72: the first component absent at 3 months and 1 year'], ages: cs.ages, ageNames: cs.ageNames, transfers, notes: '' };
}

/* Sb.DEF as it stands, for 131Sb and the tellurium of its chain. */
function antimonyChain(sb) {
  if (!sb.transfers.some(([from, to]) => from === 'Blood' && /^C_Bone-S/.test(to))) throw new Error('Sb.DEF: antimony to the bone surfaces expected');
  return { title: 'Antimony, ICRP 69, for 131Sb and the tellurium of its chain', text: ['Antimony and its tellurium move as antimony, as in ICRP Publication 72'], ages: sb.ages, ageNames: sb.ageNames, transfers: sb.transfers.map(([f, t, r]) => [f, t, r.slice()]), notes: '' };
}

function icrp30Models(systemic) {
  const L = Math.LN2 / 0.25;
  const r = (half) => Math.LN2 / half;
  const Y = 365.25;
  const out = (from, rate) => [[from, 'UB_Cont', [rate / 2]], [from, 'ULI_Cont', [rate / 2]]];
  const ac = [
    ['Blood', 'C_Bone-S', [0.225 * L]], ['Blood', 'T_Bone-S', [0.225 * L]], ['Blood', 'Liver', [0.45 * L]],
    ['Blood', 'Testes', [3.5e-4 * L]], ['Blood', 'Ovaries', [1.1e-4 * L]],
    ...out('Blood', (1 - 0.9 - 4.6e-4) * L),
    ...out('C_Bone-S', r(100 * Y)), ...out('T_Bone-S', r(100 * Y)), ...out('Liver', r(40 * Y)),
    ['Testes', 'Excreta', [0]], ['Ovaries', 'Excreta', [0]],
  ];
  const pa = [
    ['Blood', 'C_Bone-S', [0.2 * L]], ['Blood', 'T_Bone-S', [0.2 * L]],
    ['Blood', 'Liver_a', [0.15 * 0.7 * L]], ['Blood', 'Liver_b', [0.15 * 0.3 * L]],
    ['Blood', 'Kidneys_a', [0.02 * 0.2 * L]], ['Blood', 'Kidneys_b', [0.02 * 0.8 * L]],
    ...out('Blood', (1 - 0.4 - 0.15 - 0.02) * L),
    ...out('C_Bone-S', r(100 * Y)), ...out('T_Bone-S', r(100 * Y)),
    ...out('Liver_a', r(10)), ...out('Liver_b', r(60)), ...out('Kidneys_a', r(10)), ...out('Kidneys_b', r(60)),
  ];
  const model = (title, transfers) => ({ title, text: ['ICRP Publication 30 Part 3, as used in ICRP Publication 72'], ages: [100], ageNames: ['All ages'], transfers, notes: '' });
  const au = systemic.AU.transfers.filter(([from, to]) => !(from === 'Blood' && to === 'UB_Cont'));
  if (au.length !== systemic.AU.transfers.length - 1) throw new Error('Au.DEF: no single way from blood to the bladder contents');
  // A file's transfers with the rates out of blood adding up to `total`, in their proportions.
  const fromBlood = (transfers, total) => {
    const sum = transfers.reduce((a, [from, , r]) => (from === 'Blood' ? a + r[0] : a), 0);
    if (Math.abs(sum - 1000) > 1e-9) throw new Error(`blood is not cleared at 1000 d-1 (${sum})`);
    return transfers.map(([from, to, r]) => (from === 'Blood' ? [from, to, r.map((x) => x * total / sum)] : [from, to, r]));
  };
  const part = (title, transfers, n) => ({ ...model(title, transfers), text: [`ICRP Publication 30 Part ${n}, as used in ICRP Publication 72`] });
  return {
    AC_I30: model('Actinium, ICRP 30 Part 3', ac), PA_I30: model('Protactinium, ICRP 30 Part 3', pa),
    AU_I30: part('Gold, ICRP 30 Part 2', fromBlood(au, INSTANT), 2),
    K_I30: part('Potassium, ICRP 30 Part 2', fromBlood(systemic.K.transfers, L), 2),
    F_I30: part('Fluorine, ICRP 30 Part 2', fromBlood(systemic.F.transfers, INSTANT), 2),
    TL_I30: part('Thallium, ICRP 30 Part 3', fromBlood(systemic.TL.transfers, INSTANT), 3),
    GE_I30: germanium30(systemic.GE),
    SB_I_I72: antimonyChain(systemic.SB), TESB_I72: antimonyChain(systemic.SB),
    CS_I72: caesium56(systemic.CS),
    NI_I72: nickel67(systemic.NI),
    FE_I72: iron69(systemic.FE),
  };
}

/* ICRP66.DEP: per reference individual, a fraction deposited in each
   compartment of the ICRP 66 model for 13 AMADs. */
function readDeposition() {
  const lines = read(DAT, 'mis', 'ICRP66.DEP').split('\n');
  // Records are 137 characters, some closed by a "|" in the last column.
  const amad = lines[2].replace(/\|.*$/, '').trim().split(/\s+/).map(Number);
  const groups = [];
  let cur = null;
  for (const l of lines.slice(4)) {
    if (/member of public|worker deposition/i.test(l)) {
      cur = { label: l.replace(/\|.*$/, '').trim(), fractions: {} };
      groups.push(cur);
      continue;
    }
    if (!cur || /^C\/AMAD/.test(l)) continue;
    const t = l.replace(/\|.*$/, '').trim().split(/\s+/);
    if (t.length === amad.length + 1 && /^[A-Za-z]/.test(t[0])) cur.fractions[t[0]] = t.slice(1).map(Number);
  }
  const ageOf = (label) => (/worker/i.test(label) ? 'worker' : Number(/^(\d+)/.exec(label)[1]));
  return { amad, groups: groups.map((g) => ({ age: ageOf(g.label), label: g.label, fractions: g.fractions })) };
}

/* ICRP30.GIT and ICRP67.BLD have the DEF layout. */
function readBlock(file) {
  const d = readDef(file);
  return { title: d.title, ages: d.ages, transfers: d.transfers };
}

/* LUNGAS.DAT: the apportionment of the regional doses into ET and Lung. */
function readLungas() {
  const lines = read(DAT, 'mis', 'LUNGAS.DAT').split('\n');
  const [ageTo, ageCut, period] = lines[1].trim().split(/\s+/).map(Number);
  const weights = [];
  for (const l of lines.slice(2)) {
    if (/^-{3}/.test(l)) break;
    const t = l.trim().split(/\s+/);
    if (t.length >= 2) weights.push([t[0], Number(t[1])]);
  }
  return { ageTo, ageCut, period, weights };
}

/* $BIODEF.DAT / $F1DEF.DAT / $LNGDEF.DAT: assignment blocks. */
function readAssignments(file) {
  const lines = read(file).split('\n');
  const blocks = {};
  let name = null;
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    const open = /^([A-Z][A-Z ]+?)\s+:<- Delimiter/.exec(l);
    if (open && !/^END/.test(open[1])) { name = open[1].trim(); blocks[name] = []; continue; }
    if (/^END /.test(l)) { name = null; continue; }
    if (name) blocks[name].push(l);
  }
  return blocks;
}

function parseElementBlock(lines, parseLine) {
  const out = {};
  for (let i = 0; i < lines.length; i++) {
    const m = /^([A-Z][a-z]?)\s*(\d+)/.exec(lines[i]);
    if (!m) continue;
    const n = Number(m[2]);
    out[m[1]] = lines.slice(i + 1, i + 1 + n).map(parseLine);
    i += n;
  }
  return out;
}

/* Three gases and vapours that the ICRP's coefficients have and DCAL's
   library has no file for, by the models of Publication 71 as the help of
   the ICRP's database of dose coefficients states them. Like DCAL's files
   for tritiated water, tritium gas and carbon dioxide each is "in effect an
   injection to blood" of what is absorbed:

   - Tritiated methane (Publication 72, Table A.3): "1% of inhaled tritiated
     methane is rapidly absorbed and converted to tritiated water". Tritium
     gas is the same with 0.01 % (Hgas.LNG), and the database's doses after
     tritiated methane are 100 times those after tritium gas to its seven
     figures, at every age and time.
   - Carbon vapour (Table A.3: carbon-11 vapour, carbon-14 vapour): "all
     organic compounds ... are classed as SR-2 vapours, ie. they are taken
     to be completely absorbed by the lung. Organic compounds are taken to
     follow the model for organic carbon ... treated as if they were
     directly injected into the blood".
   - Methane labelled with carbon (in the database, not in Table A.3): "1%
     of inhaled carbon labelled methane is rapidly absorbed and ... one half
     of this is converted to carbon dioxide and one half to forms of organic
     carbon"; C_CH4 below is its systemic model. */
function gases72(lung) {
  const injected = (like, fraction, title, text) => {
    const { compartments, transfers } = lung[like];
    if (JSON.stringify(Object.keys(lung[like].deposition)) !== '["Blood"]') throw new Error(`${like}.LNG is not an injection to blood`);
    return { title, text: [text, `Not a file of DCAL: made by gen-dose-icrp60.mjs after ${like}.LNG`], compartments, deposition: { Blood: fraction }, transfers, notes: '' };
  };
  return {
    HCH4GAS: injected('HGAS', 0.01, 'Inhalation of tritiated methane', 'In effect 1% of the inhaled activity is injected in blood, as tritiated water (ICRP 71)'),
    CVAPOR: injected('CO2GAS', 1, 'Inhalation of carbon vapour (organic compounds)', 'In effect an injection to blood, as organic carbon (ICRP 71)'),
    CH4GAS: injected('CO2GAS', 0.01, 'Inhalation of methane labelled with carbon', 'In effect 1% of the inhaled activity is injected in blood, half as carbon dioxide and half as organic carbon (ICRP 71)'),
  };
}

/* The systemic model of carbon absorbed from methane: the database's help
   gives it as three compartments of the body's tissues with 9, 40.5 and
   50.5 % and the half-times of carbon dioxide's (3.5E-03 d, 0.04 d, and by
   age 8, 15, 19, 26, 32 and 40 d) -- half carbon dioxide (18, 81 and 1 %)
   and half organic carbon, whose half-time is that of carbon dioxide's
   third compartment. Blood is left as in C_CO2.def, at 1000 d-1, also by
   the half that is organic carbon: the database's doses after methane are
   0.005 of those after carbon dioxide plus 0.005 of those after carbon
   vapour less what the vapour's half-time of 0.25 d in the transfer
   compartment adds (3 % at 3 months, 0.6 % for the adult). */
function methane71(co2, organic) {
  const out = (m, from) => JSON.stringify(m.transfers.find(([f, to]) => f === from && to === 'Excreta')[2]);
  if (JSON.stringify(co2.ages) !== JSON.stringify(organic.ages) || out(co2, 'Body_Tis_3') !== out(organic, 'Body_Tis')) throw new Error('C_CO2.def and C_Org.def: the long-term half-times differ');
  const blood = co2.transfers.filter(([from]) => from === 'Blood');
  if (blood.length !== 3 || blood.some(([, , r]) => r.some((x) => x !== r[0])) || blood.reduce((a, [, , r]) => a + r[0], 0) !== 1000) throw new Error('C_CO2.def: blood is not cleared at 1000 d-1 to three compartments');
  return {
    title: 'Carbon absorbed from methane', text: ['Half as carbon dioxide (C_CO2.def) and half as organic carbon, in the third compartment (ICRP 71)', 'Not a file of DCAL: made by gen-dose-icrp60.mjs from C_CO2.def and C_Org.def'],
    ages: co2.ages, ageNames: co2.ageNames,
    transfers: co2.transfers.map(([from, to, r]) => (from === 'Blood' ? [from, to, r.map((x) => x / 2 + (to === 'Body_Tis_3' ? 500 : 0))] : [from, to, r])),
    notes: '',
  };
}

function buildModels() {
  const bioDir = path.join(DAT, 'bio', 'f13');
  const systemic = {}, f1 = {};
  for (const f of fs.readdirSync(bioDir).sort()) {
    const m = /^(.+)\.(def|gf1)$/i.exec(f);
    if (!m) continue;
    const key = m[1].toUpperCase();
    if (m[2].toLowerCase() === 'def') systemic[key] = readDef(path.join(bioDir, f));
    else f1[key] = readGf1(path.join(bioDir, f));
  }

  const bio = readAssignments(path.join(bioDir, '$BIODEF.DAT'));
  const biodef = {
    nuclide: parseElementBlock(bio['NUCLIDE ASSIGNMENT'] || [], (l) => { const t = l.trim().split(/\s+/); return { nuclide: t[0], route: t[1], file: t[2].toUpperCase() }; }),
    intake: parseElementBlock(bio['INTAKE ASSIGNMENT'] || [], (l) => { const t = l.trim().split(/\s+/); return { file: t[0].toUpperCase(), route: t[1] }; }),
    prompts: parseElementBlock(bio['USER PROMPTS'] || [], (l) => ({ file: l.slice(3, 11).trim().toUpperCase(), route: l.slice(12, 13), text: l.slice(14).trim() })),
  };
  const f1b = readAssignments(path.join(bioDir, '$F1DEF.DAT'));
  const f1def = {
    biokinetic: (f1b['BIOKINETIC ASSIGNMENT'] || []).filter((l) => l.trim()).map((l) => { const t = l.trim().split(/\s+/); return { file: t[0].toUpperCase(), route: t[1], f1: t[2].toUpperCase() }; }),
    prompts: parseElementBlock(f1b['USER PROMPTS'] || [], (l) => ({ f1: l.slice(3, 11).trim().toUpperCase(), route: l.slice(12, 13), text: l.slice(14).trim() })),
  };
  const lngb = readAssignments(path.join(DAT, 'mis', '$LNGDEF.DAT'));
  const lungdef = parseElementBlock(lngb['ELEMENT ASSIGNMENT'] || [], (l) => ({ file: l.slice(3, 11).trim().toUpperCase(), text: l.slice(12).trim() }));

  Object.assign(systemic, icrp30Models(systemic));
  /* Radon formed in the gut from radium that was taken in. DCAL's Rn.gf1 has
     an f1 of 0: the radon that radium forms in the contents of the tract is
     carried along with them to the end. In the ICRP's coefficients for
     radium it is absorbed from the small intestine completely, an f1 of 1
     (which the engine takes as 0.99, as every f1 of 1: model60.js F1_MAX),
     whatever the type of the material breathed in. After 226Ra swallowed by
     an adult the walls of the small and the large intestine otherwise get
     1.09-1.12 of the dose of the ICRP's database of dose coefficients on
     the first day and the colon 1.04 in the long run, the kidneys 1.21 and
     at 3 months 1.80 on that day (from the lead and bismuth formed in the
     gut and absorbed); after 224Ra every soft tissue gets 0.89 of the
     database's committed dose and 0.75 on the first day, for the 220Rn that
     the blood then never sees. With it all are within 1 %, 226Ra's within
     0.3 %. 220Rn lives 56 s, so the rate shows: 224Ra's muscle is the
     database's at 565 d-1 and the small intestine's wall at 650; an f1 of
     0.99 is 594. Not so the radon of thorium's chains: after 227Th
     swallowed the soft tissues are within 0.4 % of the database with
     Rn.gf1, and 7 % above it on the first day with this. The database
     absorbs the radon of uranium's chains as well, which shows only after
     230U, whose 218Rn it has living 35 s (Help, "Progeny"); with
     Publication 38's 35 ms, which the page keeps, 230U's radon decays
     before it can be absorbed, and 232U's 220Rn is hardly formed in the gut
     (228Th lives 1.9 years), so RnU.def's member keeps Rn.gf1. RNRA_I72,
     the f1 of the member whose model is RnRa.def. */
  f1.RNRA_I72 = { title: 'Radon formed from radium taken in, absorbed from the small intestine completely (ICRP 72)', text: ['Radon as a member of radium\'s chains, as the coefficients of ICRP Publication 72 have it: f1 = 1'], ages: [100], f1: [1] };

  const lung = {};
  for (const f of fs.readdirSync(path.join(DAT, 'mis')).sort()) {
    if (!/\.lng$/i.test(f)) continue;
    lung[f.replace(/\.lng$/i, '').toUpperCase()] = readLng(path.join(DAT, 'mis', f));
  }
  Object.assign(lung, gases72(lung));
  systemic.C_CH4 = methane71(systemic.C_CO2, systemic.C_ORG);

  const bytes = write('models.json', {
    source: 'DCAL biokinetic library for Federal Guidance Report 13 (folder DAT/BIO/F13), which with the exceptions noted in ORNL/TM-2001/190 section 3.3.1 holds the models of ICRP Publications 56, 67, 69, 71 and 72; DCAL DAT/MIS for the respiratory, gastrointestinal and bladder models',
    systemic, f1, biodef, f1def, lungdef, lung,
    deposition: readDeposition(),
    git: readBlock(path.join(DAT, 'mis', 'ICRP30.GIT')),
    bladder: readBlock(path.join(DAT, 'mis', 'ICRP67.BLD')),
    lungDose: readLungas(),
    intakeAges: read(DAT, 'mis', 'IntakExp.AGE').split('\n').slice(2).map((s) => Number(s.trim())).filter((x) => x > 0),
  });
  console.log(`models: ${Object.keys(systemic).length} systemic models, ${Object.keys(f1).length} f1 files, ${Object.keys(lung).length} respiratory models, ${(bytes / 1e3).toFixed(0)} kB`);
  return { systemic, f1, lung };
}

/* ==========================================================================
   The cases of DCAL's FGR-13 batch files
   "******* nn S ffffffff ffffffff aaaa  t 1.0E-02  ffffffff"
   nuclide, last chain member, (S)hared or (I)ndependent kinetics, special
   biokinetic file, special f1 file, adult age, absorption type, AMAD, lung
   file.
   ========================================================================== */
function readCases(file) {
  const lines = read(appDir, 'wrk', 'fgr13', file).split('\n');
  const start = lines.findIndex((l) => /^CASE INPUT DATA/.test(l));
  // FGR13ING.INP has a stray END CASE DATA after the cobalt cases, left from
  // running a subset; every case up to the last one is wanted.
  let end = lines.length;
  while (end > start && !/^END CASE/.test(lines[end - 1])) end--;
  const out = [];
  for (const l of lines.slice(start + 1, end - 1)) {
    if (/^END CASE/.test(l) || !l.trim()) continue;
    const f = (a, b) => l.slice(a, b).trim();
    out.push({
      nuclide: RENAME_38[f(0, 7).replace(/([0-9])([A-Z]+)$/, (m, d, x) => d + x.toLowerCase())]
        || f(0, 7).replace(/([0-9])([A-Z]+)$/, (m, d, x) => d + x.toLowerCase()),
      last: Number(f(8, 10)) || null,
      kinetics: f(11, 12) || 'S',
      bio: f(13, 21).toUpperCase() || null,
      f1: f(22, 30).toUpperCase() || null,
      adultAge: Number(f(31, 35)) || null,
      type: f(37, 38) || null,
      amad: Number(f(39, 46)) || null,
      lung: f(48, 56).toUpperCase() || null,
      note: f(56, 100).replace(/^''$/, '') || null,
    });
  }
  return out;
}

/* Two Pu-238 lines at the head of FGR13ING.INP, after Be-10, are no cases of
   FGR 13. One names Pu_2.GF1, the ICRP 68 f1 of 1E-4 for workers' intakes of
   plutonium nitrates, which is in DCAL's library for workers (DAT/BIO/I68)
   and not in the FGR-13 library the batch ran with (ini/DCALMENU.INI); the
   other repeats the Pu-238 case among the actinides. FGR 13 (Table 2.2a) and
   ICRP 72 give ingested Pu-238 once, with f1 5E-4. So a case naming a file
   the library does not have is left out, and so is a case run again later. */
function keepCases(file, cases, library) {
  const same = (c) => [c.nuclide, c.last, c.kinetics, c.bio, c.f1, c.adultAge, c.type, c.amad, c.lung].join('|');
  const last = new Map(cases.map((c, i) => [same(c), i]));
  return cases.filter((c, i) => {
    const missing = [[c.bio, library.systemic, 'DEF'], [c.f1, library.f1, 'GF1'], [c.lung, library.lung, 'LNG']]
      .filter(([name, files]) => name && !files[name]).map(([name, , ext]) => `${name}.${ext}`);
    const why = missing.length ? `no ${missing.join(', ')} in the library` : last.get(same(c)) !== i ? 'run again later' : null;
    if (why) console.log(`${file}: ${c.nuclide} left out, ${why}`);
    return !why;
  });
}

/* FGR 13 leaves 244Pu, 248Cm, 250Cm, 252Cf and 254Cf out, spontaneous fission
   not being part of its dosimetry, and the batch files run 244Pu but not the
   other four. Publication 72 gives them with the forms of the other isotopes
   of their elements, which the batch files run all alike; each takes those,
   after the isotopes of its element of lower mass. So does Ir-193m, which
   Publication 38 has not (FROM_107 above). */
const LEFT_OUT = ['Cm-248', 'Cm-250', 'Cf-252', 'Cf-254', 'Ir-193m'];
function addLeftOut(file, cases) {
  const elementOf = (n) => n.split('-')[0], massOf = (n) => parseInt(n.split('-')[1], 10);
  for (const nuclide of LEFT_OUT) {
    if (cases.some((c) => c.nuclide === nuclide)) throw new Error(`${file}: ${nuclide} is in the batch files`);
    const el = elementOf(nuclide);
    const own = cases.filter((c) => elementOf(c.nuclide) === el);
    const isotopes = new Set(own.map((c) => c.nuclide));
    const forms = new Map();
    for (const c of own) {
      const k = JSON.stringify({ ...c, nuclide: null });
      if (!forms.has(k)) forms.set(k, new Set());
      forms.get(k).add(c.nuclide);
    }
    if (!isotopes.size || [...forms.values()].some((s) => s.size !== isotopes.size)) throw new Error(`${file}: the isotopes of ${el} differ in their forms`);
    let at = -1;
    cases.forEach((c, i) => { if (elementOf(c.nuclide) === el && massOf(c.nuclide) < massOf(nuclide)) at = i; });
    const add = [...forms.keys()].map((k) => ({ ...JSON.parse(k), nuclide }));
    cases = [...cases.slice(0, at + 1), ...add, ...cases.slice(at + 1)];
  }
  return cases;
}

/* Forms that Publication 72 gives and the batch files of FGR 13 do not run.
   Trivalent chromium swallowed: Table A.1 has chromium with two f1 values,
   0.1 and 0.01 (0.2 and 0.02 for the infant), and DCAL's library the file
   of the second (CrT.gf1, "ingestion trivalent Cr", which $F1DEF.DAT offers
   beside the hexavalent compounds'). And the three gases of gases72 above.
   Each case goes after the case named, with what it changes. */
const FORMS_72 = {
  'FGR13ING.INP': [
    ...['Cr-48', 'Cr-49', 'Cr-51'].map((nuclide) => ({ after: { nuclide, f1: 'CR' }, set: { f1: 'CRT', note: 'trivalent' } })),
  ],
  'FGR13INH.INP': [
    { after: { nuclide: 'H-3', lung: 'HGAS' }, set: { lung: 'HCH4GAS', note: 'tritiated methane' } },
    ...['C-11', 'C-14'].flatMap((nuclide) => [
      { after: { nuclide, lung: 'CO2GAS' }, set: { bio: 'C_ORG', type: 'V', lung: 'CVAPOR', note: 'carbon vapour' } },
      { after: { nuclide, lung: 'CVAPOR' }, set: { bio: 'C_CH4', type: 'G', lung: 'CH4GAS', note: 'methane' } },
    ]),
  ],
};
function addForms72(file, cases, library) {
  for (const { after, set } of FORMS_72[file]) {
    const at = cases.findIndex((c) => Object.entries(after).every(([k, v]) => c[k] === v));
    if (at < 0) throw new Error(`${file}: no case ${JSON.stringify(after)}`);
    const add = { ...cases[at], ...set };
    for (const [name, files, ext] of [[add.bio, library.systemic, 'DEF'], [add.f1, library.f1, 'GF1'], [add.lung, library.lung, 'LNG']]) if (name && !files[name]) throw new Error(`${file}: no ${name}.${ext} for ${add.nuclide}`);
    cases = [...cases.slice(0, at + 1), add, ...cases.slice(at + 1)];
  }
  return cases;
}

function buildCases(library) {
  const ingestion = addForms72('FGR13ING.INP', addLeftOut('FGR13ING.INP', keepCases('FGR13ING.INP', readCases('FGR13ING.INP'), library)), library);
  const inhalation = addForms72('FGR13INH.INP', addLeftOut('FGR13INH.INP', keepCases('FGR13INH.INP', readCases('FGR13INH.INP'), library)), library);
  const bytes = write('cases.json', {
    source: 'DCAL batch input files of Federal Guidance Report 13 (wrk/fgr13/FGR13ING.INP, FGR13INH.INP); 248Cm, 250Cm, 252Cf and 254Cf, which they leave out, with the forms of their elements\' other isotopes (Publication 72); trivalent chromium swallowed, tritiated methane, carbon vapour and methane, which they do not run (Publication 72 and the ICRP\'s database of dose coefficients)',
    ingestion, inhalation,
  });
  console.log(`cases: ${ingestion.length} ingestion, ${inhalation.length} inhalation, ${(bytes / 1e3).toFixed(0)} kB`);
}

buildDecay();
buildSaf();
buildCases(buildModels());
