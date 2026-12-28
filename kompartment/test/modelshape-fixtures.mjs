// Writes test/fixtures/modelshape.json: files that have not the form of a model and what the application says of each
// (`checkShape` in ../src/domain/modelshape.js), for the Python, Julia and C++ engines to say the same, word for word.
//
//     node test/modelshape-fixtures.mjs
//
// Each file is the text of one, since it is no model and the order its keys stand in is part of it. Beside those written
// by hand there is one for every place the format has, with a value there that does not belong. test/faults.js checks
// that the file is what this writes.

import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { checkShape, MODEL_SHAPE } from '../src/domain/modelshape.js';
import { LEGACY_COLLECTIONS, LEGACY_KEYS } from '../src/domain/keys.js';

/** What the application says of a file, called x.json: `{ said, problems }`, or null where it has the form of a model. */
function answer(text) {
	try { checkShape(JSON.parse(text), 'x.json'); return null; } catch (e) {
		if (!e.problems) throw e;
		return { said: e.message, problems: e.problems };
	}
}

/** Files that are not a list, a block or a plain value where one belongs. */
const WRONG = [null, true, 5, '', 'x', [], {}, [null], [5], [[]], { a: 5 }, { a: [] }];

/**
 * Every place the format has, as what puts a value there in a file with nothing else in it: the file itself, and each
 * item and key below, a key's `older` spellings once each.
 */
function* places(shape, put = (v) => v, older = new Map(Object.entries({ ...LEGACY_KEYS, ...LEGACY_COLLECTIONS }))) {
	yield put;
	for (const s of shape.either ?? []) yield* [...places(s, put, older)].slice(1);
	if (shape.list) yield* places(shape.list, (v) => put([v]), older);
	if (shape.map) yield* places(shape.map, (v) => put({ k: v }), older);
	for (const [k, s] of Object.entries(shape.keys ?? {})) {
		// Half of what can have a name has one, and half is told by its number.
		const name = shape.keys.name && k !== 'name' && k.length % 2 ? { name: 'B' } : {};
		yield* places(s, (v) => put({ ...name, [k]: v }), older);
	}
	for (const [old, now] of older) {
		if (!shape.keys?.[now] || shape.keys[old]) continue;
		older.delete(old);
		yield (v) => put({ [old]: v });
	}
}

/** One wrong value for each place that can be given one, a different one from place to place. */
function* everyPlace() {
	let turn = 0;
	for (const put of places(MODEL_SHAPE)) {
		const wrong = WRONG.map((v) => JSON.stringify(put(v))).filter(answer);
		if (wrong.length) yield wrong[turn++ % wrong.length];
	}
}

const many = (n, of = () => 5) => JSON.stringify({ compartments: Array.from({ length: n }, (_, i) => of(i)) });

/** Files where what is said, or that nothing is, takes more than the table. */
const BY_HAND = [
	// Not an object at all.
	'null', 'true', 'false', '0', '""', '"x"', '[]', '[{"name":"x"}]',
	// Where in the file: the innermost thing with a name, and what is under it.
	'{"waste_packages":[{"name":"Cans","entries":[{"index":5},{"index":{"N":{}}}]}]}',
	'{"parameters":[{"value":1},{"value":{"a":1}}]}',
	'{"app":{"pages":[{"name":"First","components":[{},{"series":5}]},{"components":5}]}}',
	'{"app":{"pages":[{"name":"First","components":[{"name":"Plot","series":5}]}]},"parameters":[{"name":"k","entries":[{"name":"one","index":[{}]}]}]}',
	'{"index_lists":[{"name":"N","indices":["a",[],{"name":"b"}],"mapping":{"to":[],"pairs":[{},5]}}]}',
	'{"lookups":[{"name":"L","points":[[0,1],[5,[2]],null,[null],7,[1,{},{}]]}]}',
	'{"simulation":{"output_times":[{"times":[[]]},5],"sweep":{"axes":[{"of":"k","values":[{}]},null]}}}',
	// An object where a name belongs is told of by its number: it is no block, whatever name it has.
	'{"systems":["Geo",{"name":"Bio.Lake"}],"transports":[{"name":"Pipe"}],"nuclides":[{"name":"I-129"}],"parameters":[{"name":"k","index_lists":["Site",{"name":"Layer"}]}]}',
	'{"functions":[{"name":"f","parameters":[{"name":"x"}]}],"chains":[["A",{"name":"B"}]],"simulation":{"endpoints":[{"name":"E"}]}}',
	// A name as JavaScript trims one, and names that are none.
	'{"transfers":[{"name":"\\u00a0 T\\u2003\\ufeff","entries":5},{"name":"\\u0085","entries":5},{"name":" \\t","entries":5},{"name":7,"entries":5},{"name":"å 😀","entries":5}]}',
	// Keys that are whole numbers come first and rising, as an object of JavaScript's keeps them.
	'{"layout":{"b":5,"10":5,"9":5,"0":5,"a":5}}',
	'{"half_lives":{"x":[],"4294967295":[],"4294967294":[],"01":[],"1":[],"-1":[]}}',
	// Under both spellings of a key, and under a name every object of JavaScript's has.
	'{"indexLists":5,"index_lists":{}}', '{"sources":5,"disruptions":{},"aggregates":""}',
	'{"toString":5,"constructor":[],"__proto__":5,"hasOwnProperty":{},"transfers":[]}',
	// Left empty: as good as left out for a key, but not for a block in its list.
	'{"transfers":null,"layout":{"A":null},"simulation":null,"nuclides":[null,"I-129"],"chains":[["A",null],null]}',
	'{"transfers":[null,null],"groups":[null],"index_lists":[null,{"name":"N","indices":["a",null]}],"scenes":[{"shapes":[null]}]}',
	'{"app":{"pages":[{"components":[{"series":[null,1,"x"],"tabs":[null]}]}]}}',
	'{"compartments":[{"name":"A","initial":[1]},{"name":"B","initial":{"I-129":[1]}},{"name":"C","initial":{"I-129":null}}]}',
	// `default` is an older name of the value, whatever the kind.
	'{"compartments":[{"name":"A","default":[1]},{"name":"B","default":{"I-129":[1]}}],"lookups":[{"name":"Q","default":{"a":5}}],"parameters":[{"name":"k","default":[[0,1]]}]}',
	// Several, and more than are named or looked for.
	'{"transfers":5,"compartments":5,"parameters":5,"expressions":5}',
	'{"transfers":5,"compartments":5,"parameters":5,"expressions":5,"systems":5}',
	'{"systems":5,"compartments":5,"parameters":5,"expressions":5,"transfers":5,"nuclides":5}',
	many(99), many(100), many(101, (i) => (i === 3 ? { name: 'A', index_lists: 5 } : null)),
	// With the form of a model: empty, a key left empty, a number written as a text, keys of somebody's own whatever they
	// hold, a list of one name written as the name.
	'{}', '{"transfers":null,"layout":null,"simulation":null}', '{"compartments":[{"name":"A","initial":"5","abstol":null,"entries":null}]}',
	'{"parameters":[{"name":"k","value":"0.5","entries":[{"index":"a","value":true},{"index":["a","b"]},{"index":{"N":"a"}}]}]}',
	'{"mine":{"a":[1,{"b":2}]},"compartments":[{"name":"A","initial":{"I-129":"5"},"reviewer":{"who":"x"}}]}',
	'{"compartments":[{"name":"A","default":{"I-129":"5"}},{"name":"B","default":"3"}],"lookups":[{"name":"Q","default":[[0,1],[10,2]]}],"parameters":[{"name":"k","default":0.01}]}',
	'{"index_lists":[{"name":"N","indices":["a",{"name":"b"}]}],"lookups":[{"name":"L","points":[[0,1],[5,2,{"type":"normal"}],[],{}]}]}',
	'{"simulation":{"switch_times":"5; 10","endpoints":["A",null]},"block_reductions":[{"name":"S","targets":"A + B"}]}',
	'{"transfers":[{"name":"T","from":null,"to":"A","alias":{"transfer":"x"},"values_by_nuclide":{"I-129":[1]}}]}',
];

/** Every case: the text of the file, what the application says of it (null for nothing) and, where it is more than one thing, each of them. */
export function modelShapeCases() {
	return [...BY_HAND, ...everyPlace()].map((text) => {
		const { said = null, problems = [] } = answer(text) ?? {};
		return problems.length > 1 ? { text, said, problems } : { text, said };
	});
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
	const cases = modelShapeCases();
	const path = new URL('./fixtures/modelshape.json', import.meta.url);
	writeFileSync(path, `{"cases":[\n${cases.map((c) => JSON.stringify(c)).join(',\n')}\n]}\n`);
	console.log(`wrote ${fileURLToPath(path)}: ${cases.length} files, ${cases.filter((c) => c.said).length} of them refused`);
}
