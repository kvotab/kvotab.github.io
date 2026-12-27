// The application's own code, for the Python package's tests to compare with.
//
//   node app.mjs <kompartment src directory> < request.json
//
// A request is { task, ... } and the answer one JSON object on stdout:
//
//   normalise  { model }           -> the model as the application holds it on opening
//   edit       { model, ops }      -> each [fn, ...args] of edit.js applied in turn, the
//                                     after-edit tidy (pruneLayout, syncDerivedUnits)
//                                     after each; { model } or { error, at }
//   trail      { model, ops }      -> the same, going on past an edit that is refused:
//                                     { opened, steps }, a step { model, followed, returned }
//                                     or { error, detail, model }; `addNamed` is a parameter by
//                                     the name somebody typed, refused as the page refuses it
//   trails     { cases }           -> the trail of each { model, ops }, in one go
//   chains     { nuclides, ceiling } -> defaultChains
//   stamps     { model }           -> { name: stamp } for every block
//   numbers    { values }          -> String(x) for each
//   count      { model }           -> stateCount
//   catalogue  { describe, add }   -> the solver catalogue (src/ode/solvers.js): its ids in
//                                     order, labels, the settings each reads, the ported ids,
//                                     describeMethodSteps of each of `describe`, and
//                                     addMethodSteps of each list of `add` folded from {}

import { readFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const src = process.argv[2];
const load = (file) => import(pathToFileURL(path.join(src, file)).href);
const ed = await load('domain/edit.js');
const qa = await load('domain/qa.js');
const nuclides = await load('domain/nuclides.js');
const { Project } = await load('domain/project.js');
const { sayTimes } = await load('domain/categories.js');
const { qualifiedName } = await load('domain/systems.js');
const solvers = await load('ode/solvers.js');

const req = JSON.parse(readFileSync(0, 'utf8'));
const open = (raw) => {
	const m = ed.migrateKeys(raw);
	ed.materialiseShorthand(m);
	sayTimes(m, () => new Project(structuredClone(m)).timeGrid());
	ed.syncDerivedUnits(m);
	return qa.renewStamps(m);
};
const plain = (x) => JSON.parse(JSON.stringify(x));
/** What the page makes of more than one call. */
const ofThePage = {
	addNamed(m, name, system) {
		const problem = ed.validateName(m, name, { system });
		if (problem) throw new ed.EditError(problem);
		ed.addParameter(m, { name, system });
	},
};
/** What a call gave back where that is a name or names, and nothing where it is a part of the model. */
const named = (v) => (v instanceof Map ? [...v] : typeof v === 'string'
	|| (Array.isArray(v) && v.every((x) => typeof x === 'string')) ? v : null);
function trail(model, ops) {
	const m = open(model);
	const steps = [];
	const opened = plain(m);
	for (const [fn, ...args] of ops) {
		try {
			const followed = [];
			const returned = named((ofThePage[fn] ?? ed[fn])(m, ...args, ...(fn === 'setBlockDimensions' ? [{ followed }] : [])));
			ed.pruneLayout(m);
			ed.syncDerivedUnits(m);
			steps.push({ model: plain(m), followed, returned });
		} catch (e) {
			if (e.name !== 'EditError') throw e;
			steps.push({ error: e.message, detail: e.detail, model: plain(m) });
		}
	}
	return { opened, steps };
}
let out;
switch (req.task) {
	case 'normalise':
		out = { model: open(req.model) };
		break;
	case 'edit': {
		const m = req.opened ? req.model : open(req.model);
		out = { model: null };
		let at = 0;
		try {
			for (const [fn, ...args] of req.ops) {
				if (typeof ed[fn] !== 'function') throw new Error(`edit.js has no ${fn}`);
				ed[fn](m, ...args);
				ed.pruneLayout(m);
				ed.syncDerivedUnits(m);
				at++;
			}
			out.model = m;
		} catch (e) {
			out = { error: e.message, at, model: m };
		}
		break;
	}
	case 'trail':
		out = trail(req.model, req.ops);
		break;
	case 'trails':
		out = { cases: req.cases.map((c) => trail(c.model, c.ops)) };
		break;
	case 'chains':
		out = { chains: nuclides.defaultChains(req.nuclides, req.ceiling ?? Infinity) };
		break;
	case 'stamps': {
		const m = open(req.model);
		const stamps = {};
		for (const kind of ed.KINDS) for (const b of m[kind] ?? []) stamps[qualifiedName(b)] = qa.stamp(b);
		out = { stamps };
		break;
	}
	case 'numbers':
		out = { strings: req.values.map((v) => String(v)) };
		break;
	case 'count':
		out = { count: ed.stateCount(open(req.model)) };
		break;
	case 'catalogue':
		out = {
			ids: solvers.SOLVER_IDS,
			labels: Object.fromEntries(solvers.SOLVER_IDS.map((id) => [id, solvers.solverLabel(id)])),
			options: Object.fromEntries(solvers.SOLVER_IDS.map((id) => [id, solvers.SOLVER_OPTIONS[id] ?? []])),
			ported: solvers.PORTED_IDS,
			described: (req.describe ?? []).map((s) => solvers.describeMethodSteps(s)),
			added: (req.add ?? []).map((list) => list.reduce((into, from) => solvers.addMethodSteps(into, from), {})),
		};
		break;
	default:
		throw new Error(`No task '${req.task}'`);
}
process.stdout.write(JSON.stringify(plain(out)));
