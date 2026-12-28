#!/usr/bin/env node
/*
  Writes the data the engines read, from the application's own modules, so
  that they cannot drift apart. Python's in kompartment/data and Julia's in
  ../julia/data are the same files; the C++ engine has them compiled in, by
  ../cpp/tools/embed_data.py from Julia's:

      node kompartment/python/tools/gen_data.mjs          # write
      node kompartment/python/tools/gen_data.mjs --check  # exit 1 if stale

  kompartment/data/icrp107.json   the ICRP 107 decay database: every nuclide's
                                  half-life in years (null for stable) and
                                  its daughters with their branching ratios.
                                  What `half_life_of` and the default decay
                                  chains are worked out from.
  kompartment/data/reserved.json  the names no block may take -- the
                                  functions an equation can call, and the
                                  words the language keeps -- exactly
                                  Kompartment's RESERVED set.
  kompartment/data/functions.json the functions an equation can call, with
                                  how many arguments each takes, and the
                                  other spellings the parser accepts: what
                                  the .eco export's equation translator
                                  (io/ecoequation.py) parses with, where the
                                  engine's own table would need numpy.
  kompartment/data/modelshape.json  the form of a model file: which keys hold a
                                  list, an object or a plain value, what each
                                  is called in a sentence, and the older
                                  spellings of the keys. What a file is held
                                  to before anything is made of it.

  The Python test suite runs this with --check, so a change to a table in the
  application fails there until the data is written again.
*/
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const SRC = join(HERE, '..', '..', 'src');
const OUT = [join(HERE, '..', 'kompartment', 'data'), join(HERE, '..', '..', 'julia', 'data')];
const CHECK = process.argv.includes('--check');

const { ICRP107 } = await import(join(SRC, 'domain', 'icrp107.js'));
const { RESERVED } = await import(join(SRC, 'domain', 'names.js'));
const { FUNCTIONS, FUNCTION_ALIASES } = await import(join(SRC, 'parser', 'functions.js'));
const { MODEL_SHAPE } = await import(join(SRC, 'domain', 'modelshape.js'));
const { LEGACY_KEYS, LEGACY_COLLECTIONS } = await import(join(SRC, 'domain', 'keys.js'));

/**
 * A shape as the engines read one: `plain`, `text` and `any` by those words,
 * `{ list, item, gaps }`, `{ map }`, `{ keys }` or `{ either }`, with `what` it
 * is called where it has a name.
 */
const shape = (s) => (s.plain ? 'plain' : s.text ? 'text'
	: s.either ? { either: s.either.map(shape) }
		: s.list ? { list: shape(s.list), item: s.item ?? undefined, gaps: s.gaps }
			: s.map ? { map: shape(s.map) }
				: s.keys ? { what: s.what, keys: Object.fromEntries(Object.entries(s.keys).map(([k, v]) => [k, shape(v)])) }
					: 'any');
/** An object as JSON with a line for each of its keys, for a table where each is a thing of its own. */
const lines = (o) => `{\n${Object.entries(o).map(([k, v]) => `${JSON.stringify(k)}: ${JSON.stringify(v)}`).join(',\n')}\n}`;

const files = {
	'icrp107.json': JSON.stringify({
		source: 'ICRP Publication 107, Nuclear Decay Data for Dosimetric Calculations '
			+ '(Annals of the ICRP 38(3), 2008), as Kompartment carries it in '
			+ 'src/domain/icrp107.js. Half-lives in years; null is stable.',
		// One row per nuclide, in the database's own order (by Z, then A):
		// [name, half-life, [[daughter, branching], ...]].
		nuclides: ICRP107.map(([name, , , halfLife, , progeny]) => [
			name,
			Number.isFinite(halfLife) ? halfLife : null,
			progeny.map(([daughter, branching]) => [daughter, branching]),
		]),
	}) + '\n',
	'reserved.json': JSON.stringify({
		source: "Kompartment's RESERVED set, src/domain/names.js.",
		names: [...RESERVED].sort(),
	}, null, 1) + '\n',
	'functions.json': JSON.stringify({
		source: "Kompartment's FUNCTIONS and FUNCTION_ALIASES, src/parser/functions.js: "
			+ 'the fewest arguments each takes and the most, null for no limit.',
		functions: Object.fromEntries(Object.keys(FUNCTIONS).sort().map((key) => {
			const fn = FUNCTIONS[key];
			const most = fn.maxArity ?? (fn.varargs ? null : fn.arity);
			return [key, [fn.arity, most]];
		})),
		aliases: FUNCTION_ALIASES,
	}, null, 1) + '\n',
	'modelshape.json': `{\n"source": ${JSON.stringify("Kompartment's MODEL_SHAPE, src/domain/modelshape.js, and the older "
		+ 'spellings of its keys, src/domain/keys.js.')},\n`
		+ `"renamed": ${JSON.stringify({ ...LEGACY_KEYS, ...LEGACY_COLLECTIONS })},\n`
		+ `"what": ${JSON.stringify(MODEL_SHAPE.what)},\n"keys": ${lines(shape(MODEL_SHAPE).keys)}\n}\n`,
};

let stale = 0;
for (const out of OUT) {
	mkdirSync(out, { recursive: true });
	for (const [name, text] of Object.entries(files)) {
		const path = join(out, name);
		const shown = relative(join(HERE, '..', '..'), path);
		let had = null;
		try { had = readFileSync(path, 'utf8'); } catch { /* not written yet */ }
		if (had === text) { console.log(`up to date: ${shown}`); continue; }
		if (CHECK) { console.log(`STALE: ${shown}`); stale++; continue; }
		writeFileSync(path, text);
		console.log(`wrote ${shown} (${text.length.toLocaleString()} bytes)`);
	}
}
process.exit(stale ? 1 : 0);
