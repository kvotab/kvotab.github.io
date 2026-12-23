/*
  Loading the reference data of the two systems, in the page's worker (fetch)
  or in Node (the tests): `io` reads a path under dose_coefficients/data/ as JSON
  or as an ArrayBuffer.

    ICRP 60   icrp60/decay/  ICRP 38 decay data, as distributed with DCAL:
                             the unabridged file, each L X-ray marked with
                             its series and each Auger electron with its
                             group (the dose engine calculates from
                             Publication 38's printed tables, which
                             decay38.js makes from these lines)
              icrp60/saf.json, models.json, cases.json
    ICRP 103  icrp103/decay/ ICRP 107 decay data
              icrp103/saf/   ICRP 133/155 specific absorbed fractions
              icrp103/elements.json, progeny.json, hrtm.json, radon.json

  Decay data are per element; a calculation first loads the elements of the
  parent's whole chain, since the engines read emissions synchronously.

  Other decay data can stand in for the system's own (`decayIO`, an io for a
  folder as dose_coefficients/scripts/gen-dose-ensdf.mjs writes one from a release of ENSDF:
  decay/index.json and decay/<El>.json). Their states take the system's
  names by half-life (decay-names.js), so that the catalogue, the models and
  the cases find them under the names they know.
*/
import { SafPhantom } from './see103.js';
import { buildChain, elementOf } from './chain.js';
import { pairNames } from './decay-names.js';

/**
 * @param {string} system   '60' or '103'
 * @param {object} io       reads paths under dose_coefficients/data/
 * @param {object} [decayIO]  reads decay/index.json and decay/<El>.json of other decay data
 */
export async function loadSystem(system, io, decayIO = null) {
  const base = system === '60' ? 'icrp60' : 'icrp103';
  const decayIndex = await io.json(`${base}/decay/index.json`);
  let index = decayIndex.nuclides;
  let readElement = (el) => io.json(`${base}/decay/${el}.json`);
  let decaySource = { label: system === '60' ? 'ICRP 38' : 'ICRP 107', own: true };
  if (decayIO) {
    const other = await decayIO.json('decay/index.json');
    const names = pairNames(index, other.nuclides);
    index = names.nuclides;
    readElement = async (el) => {
      const raw = await decayIO.json(`decay/${el}.json`);
      const out = {};
      for (const [n, v] of Object.entries(raw)) out[names.pageOf(n)] = v;
      return out;
    };
    // What the making of the decay data had to decide for each state (notes.json beside decay/).
    const notes = await decayIO.json('notes.json').catch(() => ({}));
    decaySource = {
      label: other.label || other.source || 'other decay data', source: other.source || null, own: false, renamed: names.renamed, otherOf: names.otherOf,
      notesOf: (name) => notes[names.otherOf(name) ?? name] || [],
    };
  }
  const decay = {};
  const data = {
    system, index, decaySource,
    emissions(name) {
      const el = decay[elementOf(name)];
      if (!el) throw new Error(`decay data of ${elementOf(name)} not loaded`);
      return el[name];
    },
    /** Load the decay data of every element in the chain of `nuclide`. */
    async prepare(nuclide) {
      const chain = buildChain(index, nuclide, { cutoff: 0 });
      const els = [...new Set(chain.members.map((m) => elementOf(m.name)))];
      await Promise.all(els.filter((el) => !decay[el]).map(async (el) => { decay[el] = await readElement(el); }));
      if (system === '103') await loadNeutrons(chain.members.map((m) => m.name));
      return chain;
    },
  };
  if (system === '60') {
    const [models, saf, cases] = await Promise.all([io.json('icrp60/models.json'), io.json('icrp60/saf.json'), io.json('icrp60/cases.json')]);
    Object.assign(data, { models, saf, cases });
    return data;
  }
  const [elements, hrtm, safIndex, progeny, radon] = await Promise.all([io.json('icrp103/elements.json'), io.json('icrp103/hrtm.json'),
    io.json('icrp103/saf/index.json'), io.json('icrp103/progeny.json'), io.json('icrp103/radon.json')]);
  // A dash is what the ICRP's tables have where they name no material: "Type S: —" is Type S.
  for (const E of Object.values(elements)) for (const f of E.inhalation?.particulate || []) f.label = f.label.replace(/: —$/, '');
  const phantoms = {};
  await Promise.all(safIndex.phantoms.map(async (p) => { phantoms[p.id] = new SafPhantom(safIndex, p.id, await io.bin(`icrp103/saf/${p.file}`)); }));
  // Neutron SAFs only when a chain has a spontaneously fissioning nuclide.
  async function loadNeutrons(names) {
    if (!names.some((n) => safIndex.neutron.nuclides.includes(n))) return;
    await Promise.all(safIndex.phantoms.map(async (p) => {
      if (!phantoms[p.id].neutron) phantoms[p.id].neutron = new Float32Array(await io.bin(`icrp103/saf/${p.neutronFile}`));
    }));
  }
  Object.assign(data, { elements, progeny, radon, deposition: hrtm.deposition, hrtm, saf: { index: safIndex, phantoms } });
  return data;
}

/** An io for fetch, relative to the data folder's URL. */
export function fetchIO(baseUrl) {
  const url = (p) => new URL(p, baseUrl).href;
  return {
    async json(p) { const r = await fetch(url(p)); if (!r.ok) throw new Error(`${p}: ${r.status}`); return r.json(); },
    async bin(p) { const r = await fetch(url(p)); if (!r.ok) throw new Error(`${p}: ${r.status}`); return r.arrayBuffer(); },
  };
}
