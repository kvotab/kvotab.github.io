#!/usr/bin/env node
/*
  dose_coefficients.html: the forms of the two systems beside each other
  (forms.js), in Node, over both systems' catalogues.

      node dose_coefficients/tests/test-forms.mjs [--verbose]

    - pairs written out here by hand: tritium, iodine, plutonium, uranium,
      mercury, each way between the systems
    - for every form of every radionuclide that both systems have: the form
      found is of the other's list; inhaled, of the same type where that has
      it, a gas for a gas, and the same gas where it has that; ingested, of
      the same kind where both say so, and none of them is nearer in the
      fraction absorbed
    - the names shortened tell the forms of a list apart, and are the
      beginnings of the names

  Exit status is 0 when every check passes.
*/
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const JS = path.resolve(HERE, '../js'), DATA = path.resolve(HERE, '../data');
const VERBOSE = process.argv.includes('--verbose');
const { nearestForm, shortNames, typeOf, isGas, kindOf } = await import(path.join(JS, 'forms.js'));
const { loadSystem } = await import(path.join(JS, 'data.js'));
const { catalog60, catalog103 } = await import(path.join(JS, 'catalog.js'));

let checks = 0;
const failures = [];
function check(label, ok, detail = '') {
  checks++;
  console.log(`${ok ? 'ok  ' : 'FAIL'}  ${label}${ok && !VERBOSE || !detail ? '' : `: ${detail}`}`);
  if (!ok) failures.push(label);
}
const io = {
  json: async (p) => JSON.parse(fs.readFileSync(path.join(DATA, p), 'utf8')),
  bin: async (p) => { const b = fs.readFileSync(path.join(DATA, p)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); },
};
const byName = (cat) => new Map(cat.nuclides.map((n) => [n.name, n]));
const C = { 60: byName(catalog60(await loadSystem('60', io))), 103: byName(catalog103(await loadSystem('103', io))) };
const OTHER = { 60: '103', 103: '60' };
const formsOf = (system, nuclide, route) => C[system].get(nuclide)?.[route] || [];

/* ---- pairs written out ---------------------------------------------------------------- */
{
  // [system, nuclide, route, how the form's name begins, how the other system's nearest does]
  const PAIRS = [
    ['60', 'H-3', 'ingestion', 'f1 = 1 (H_H2O)', 'Tritiated water and other soluble'], ['60', 'H-3', 'ingestion', 'f1 = 1 (H_ORG)', 'Biogenic organic'], ['103', 'H-3', 'ingestion', 'Biogenic organic', 'f1 = 1 (H_ORG)'],
    ['60', 'H-3', 'inhalation', 'Tritiated water vapour', 'Tritiated water (HTO)'], ['60', 'H-3', 'inhalation', 'Tritium gas', 'Tritium gas'], ['103', 'H-3', 'inhalation', 'Tritiated methane', 'Tritiated methane'], ['103', 'H-3', 'inhalation', 'Type S', 'Type S'],
    ['60', 'I-131', 'inhalation', 'Elemental iodine', 'Elemental iodine'], ['103', 'I-131', 'inhalation', 'Methyl iodide', 'Methyl iodide'], ['60', 'I-131', 'inhalation', 'Type F', 'Type F'],
    ['103', 'Pu-239', 'inhalation', 'Plutonium nitrate', 'Type M'], ['103', 'Pu-239', 'inhalation', '239Pu dioxide', 'Type S'], ['60', 'Pu-239', 'inhalation', 'Type M', 'Type M: plutonium citrate'], ['60', 'Pu-239', 'ingestion', 'f1 = 5E-4', 'Soluble forms'],
    ['103', 'U-238', 'inhalation', 'Intermediate Type F/M', 'Type M'], ['103', 'U-238', 'inhalation', 'Intermediate Type M/S', 'Type S'], ['103', 'U-238', 'inhalation', 'Uranium aluminide', 'Type M'],
    ['60', 'Hg-203', 'ingestion', 'f1 = 0.02 (HG)', 'All inorganic'], ['60', 'Hg-203', 'ingestion', 'f1 = 0.4 (HG_ORG)', 'Other organic'], ['60', 'Hg-203', 'ingestion', 'f1 = 1 (HG_ORG)', 'Methyl mercury'], ['103', 'Hg-203', 'inhalation', 'Mercury vapour', 'Mercury vapour'],
  ];
  const bad = PAIRS.map(([system, n, route, from, to]) => {
    const f = formsOf(system, n, route).find((x) => x.label.startsWith(from)), g = f && nearestForm(f, formsOf(OTHER[system], n, route), route);
    return f && g?.form.label.startsWith(to) ? null : `${n} ${route}, “${from}” of ICRP ${system}: ${f ? `“${g?.form.label.slice(0, 40)}”, not “${to}”` : 'there is no such form'}`;
  }).filter(Boolean);
  check(`${PAIRS.length} pairs written out by hand, tritium to plutonium, each way`, !bad.length, bad.join('; '));
}

/* ---- every form of every radionuclide -------------------------------------------------- */
{
  let n = 0;
  const wrong = { list: [], type: [], gas: [], same: [], kind: [], near: [], values: [] };
  const far = (a, b) => Math.max(a / b, b / a);
  const fraction = (f) => f.fA ?? f.f1;
  for (const system of ['60', '103']) for (const [name] of C[system]) for (const route of ['ingestion', 'inhalation']) {
    const list = formsOf(OTHER[system], name, route);
    if (!list.length) continue;
    for (const f of formsOf(system, name, route)) {
      n++;
      const got = nearestForm(f, list, route), g = got?.form, says = `${name} ${route} ICRP ${system} “${f.label.slice(0, 30)}” → “${g?.label.slice(0, 30)}”`;
      if (!list.includes(g)) { wrong.list.push(says); continue; }
      if (route === 'inhalation') {
        const t = typeOf(f.label);
        if (t && list.some((x) => typeOf(x.label) === t) && typeOf(g.label) !== t) wrong.type.push(says);
        if (!t && isGas(f) && list.some(isGas) && !isGas(g)) wrong.gas.push(says);
        if (!t && isGas(f) && kindOf(f.label) && list.some((x) => isGas(x) && kindOf(x.label) === kindOf(f.label)) && kindOf(g.label) !== kindOf(f.label)) wrong.same.push(says);
        // Dust with values of its own: never beside a gas, nor beside Type F where M or S is there.
        if (!t && !isGas(f) && list.some((x) => /^Type [MS]\b/.test(x.label)) && !/^Type [MS]\b/.test(g.label)) wrong.values.push(says);
      } else {
        const kind = kindOf(f.label), alike = kind ? list.filter((x) => kindOf(x.label) === kind) : [];
        if (alike.length && !alike.includes(g)) wrong.kind.push(says);
        const among = alike.length ? alike : list;
        if (fraction(f) > 0 && fraction(g) > 0 && among.some((x) => fraction(x) > 0 && far(fraction(x), fraction(f)) < far(fraction(g), fraction(f)) * (1 - 1e-9))) wrong.near.push(says);
      }
    }
  }
  const say = (l) => `${l.length}: ${l.slice(0, 3).join('; ')}`;
  check(`${n} forms that the other system has the radionuclide and route for: what is set beside each is of its list`, n > 5000 && !wrong.list.length, say(wrong.list));
  check('inhaled: of the same type where the list has it', !wrong.type.length, say(wrong.type));
  check('a gas or vapour beside a gas or vapour, and beside the same one where there is that', !wrong.gas.length && !wrong.same.length, `${say(wrong.gas)} / ${say(wrong.same)}`);
  check('dust with absorption values of its own beside Type M or S', !wrong.values.length, say(wrong.values));
  check('ingested: of the same kind of matter where both say what it is', !wrong.kind.length, say(wrong.kind));
  check('and none of those is nearer in the fraction an adult absorbs', !wrong.near.length, say(wrong.near));
}
check('a list with nothing in it has none; one with nothing of the kind has its default', nearestForm({ label: 'Type F' }, [], 'inhalation') === null
  && nearestForm({ label: 'Radon gas (gas or vapour)' }, [{ label: 'Type M' }, { label: 'Type S', default: true }], 'inhalation').form.label === 'Type S'
  && nearestForm({ label: 'Something' }, [{ label: 'One', fA: 0.1 }, { label: 'All forms', fA: 0.2 }], 'ingestion').form.label === 'All forms');

/* ---- names cut short -------------------------------------------------------------------------- */
{
  const bad = [];
  let lists = 0;
  for (const system of ['60', '103']) for (const [name, e] of C[system]) for (const route of ['ingestion', 'inhalation', 'injection']) {
    const labels = (e[route] || []).map((f) => f.label);
    if (labels.length < 2) continue;
    lists++;
    const short = shortNames(labels), cut = [...new Set(labels)].map((l) => short.get(l));
    if (new Set(cut).size !== cut.length) bad.push(`${name} ${route} ICRP ${system}: two alike`);
    for (const [l, s] of short) if (!s || !l.startsWith(s) || s.length > l.length) bad.push(`${name}: “${s}” for “${l.slice(0, 30)}”`);
  }
  check(`cut short, the names of a list still tell its forms apart, each the beginning of its own (${lists} lists)`, lists > 1000 && !bad.length, `${bad.length}: ${bad.slice(0, 3).join('; ')}`);
  check('a type is F, M or S by itself, not one between two', typeOf('Type F, f1 = 1') === 'F' && typeOf('Type M') === 'M' && typeOf('Type F/M: uranyl nitrate') === null && typeOf('Intermediate Type F/M') === null && typeOf('Elemental iodine vapour (Type V)') === null);
  const short = shortNames(['Type M: plutonium citrate; plutonium tri-butyl-phosphate', 'Type S: —', 'Plutonium nitrate, Pu(NO3)4', '238Pu dioxide, 238PuO2 ceramic', '238Pu dioxide, 238PuO2 non-ceramic']);
  check('Type M is Type M, and two that would be cut to the same stay as they are', short.get('Type M: plutonium citrate; plutonium tri-butyl-phosphate') === 'Type M' && short.get('Plutonium nitrate, Pu(NO3)4') === 'Plutonium nitrate' && short.get('238Pu dioxide, 238PuO2 ceramic') === '238Pu dioxide, 238PuO2 ceramic', JSON.stringify([...short.values()]));
}

console.log(`\n${checks - failures.length} of ${checks} checks passed`);
if (failures.length) { console.log(`failed: ${failures.join('; ')}`); process.exitCode = 1; }
