/*
  dose_coefficients.html: the forms of the two systems beside each other.

  The systems list the same intakes in their own words -- "Type M, f1 = 5E-4"
  here, "Type M: plutonium citrate; ..." there -- so what is compared across
  them has to be the nearest form, not each system's first. And the names of
  the forms, shortened where they head a column.

  Pure (no page): dose_coefficients/tests/test-forms.mjs runs it in Node over
  the catalogues of both systems.
*/

/** The absorption type an inhaled form is of, F, M or S, or null: a gas or vapour, material with values of its own, a type between two. */
export const typeOf = (label) => /^Type ([FMS])\b(?!\/)/.exec(label)?.[1] ?? null;
/** An inhaled form that is a gas or a vapour (the ICRP 103 system's catalogue says so, the ICRP 60 system's names do). */
export const isGas = (f) => f.aerosol === false || /\((?:Type V|gas or vapour)\)/.test(f.label);
/* The type that dust with absorption values of its own is set beside: of two
   types it lies between, the slower one, as Publications 71 and 78 had most
   of these uranium compounds; an oxide beside Type S, other material beside
   Type M, as they had plutonium's. */
const typeBeside = (label) => (/^Intermediate Type F\/M/.test(label) ? 'M' : /^Intermediate Type M\/S/.test(label) || /oxide/i.test(label) ? 'S' : 'M');

/* What a form is, where its name says so in both systems: the gases and
   vapours of Publications 66 and 71 and of the OIR series, and organic or
   inorganic matter (in the ICRP 60 system the name of the systemic model
   says which: H_ORG, S_INORG, HG for mercury's inorganic one). */
const KINDS = [
  ['tritiated water', /tritiated water|H_H2O/i], ['tritium gas', /^tritium gas/i], ['tritiated methane', /^tritiated methane/i],
  ['carbon monoxide', /^carbon monoxide/i], ['carbon dioxide', /^carbon dioxide/i], ['methane', /^methane/i],
  ['sulphur dioxide', /^sulphur dioxide/i], ['carbon disulphide', /^carbon disulphide/i], ['nickel carbonyl', /^nickel carbonyl/i],
  ['ruthenium tetroxide', /^ruthenium tetroxide/i], ['elemental iodine', /^elemental iodine/i], ['methyl iodide', /^methyl iodide/i], ['mercury vapour', /^mercury vapour/i],
  ['inorganic', /inorganic|_INORG\b|\(HG\)/i], ['organic', /organic|_ORG\b|methyl mercury/i],
];
/** The kind of matter a form's name says it is, or null. */
export const kindOf = (label) => KINDS.find(([, re]) => re.test(label))?.[0] ?? null;

/** The fraction of an ingested form that an adult absorbs, f1 or fA, or null. */
const fractionOf = (f) => f.fA ?? f.f1 ?? null;

/**
 * Of another system's forms by the same route, the one nearest to a form:
 *
 *   inhaled    of the same absorption type; a gas or vapour, the same one or
 *              else another; dust with absorption values of its own, the type
 *              it is set beside (typeBeside)
 *   ingested   of the same kind (organic, inorganic, water) where both lists
 *              say so, and of those, or else of all, the one of which the
 *              adult absorbs the most nearly equal fraction
 *
 * where several are as near, the system's default, or the one for all forms
 * not named, or the first of them; and where the list has nothing of its
 * kind, the system's default form.
 * @returns {{form: object, by: 'type'|'gas'|'values'|'kind'|'fraction'|'default'}|null}  null where the list is empty
 */
export function nearestForm(form, forms, route) {
  if (!forms.length) return null;
  const pick = (list) => list.find((f) => f.default) || list.find((f) => /^all\b|unspecified/i.test(f.label)) || list[0];
  const kind = kindOf(form.label), alike = kind ? forms.filter((f) => kindOf(f.label) === kind) : [];
  if (route === 'inhalation') {
    const type = typeOf(form.label), ofType = (t) => forms.filter((f) => typeOf(f.label) === t), gases = forms.filter(isGas);
    if (type && ofType(type).length) return { form: pick(ofType(type)), by: 'type' };
    if (isGas(form) && gases.length) return { form: pick(alike.some(isGas) ? alike.filter(isGas) : gases), by: 'gas' };
    if (!isGas(form) && ofType(typeBeside(form.label)).length) return { form: pick(ofType(typeBeside(form.label))), by: 'values' };
    return { form: pick(forms), by: 'default' };
  }
  const of = fractionOf(form), among = (alike.length ? alike : forms);
  if (of > 0) {
    const far = (f) => (fractionOf(f) > 0 ? Math.abs(Math.log(fractionOf(f) / of)) : Infinity);
    const least = Math.min(...among.map(far));
    if (Number.isFinite(least)) return { form: pick(among.filter((f) => far(f) <= least + 1e-9)), by: 'fraction' };
  }
  return { form: pick(among), by: alike.length ? 'kind' : 'default' };
}

/**
 * The forms' names shortened, each still told from the others: "Type M" for
 * "Type M: plutonium citrate; plutonium tri-butyl-phosphate (Pu-TBP); ...",
 * and a name in full where another would be cut to the same.
 * @param {string[]} labels  the names that stand beside one another
 * @returns {Map<string, string>}
 */
export function shortNames(labels) {
  const all = [...new Set(labels)];
  const cut = (l) => (typeOf(l) ? `Type ${typeOf(l)}` : l.replace(/\s*[:;(,].*$/, '') || l);
  return new Map(all.map((l) => [l, all.some((x) => x !== l && cut(x) === cut(l)) ? l : cut(l)]));
}
