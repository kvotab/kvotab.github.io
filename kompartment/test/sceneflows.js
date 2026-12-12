/**
 * What moves between the shapes of a scene: the run read for it where it is
 * held (../src/sim/sceneflows.js), the arrows made of it and where each goes
 * on a picture (../src/ui/scenearrows.js), and the arrows and their key as a
 * picture paints them (../src/ui/scenepaint.js).
 *
 * What is drawn on a page -- the arrows over a Scene part in the designer and
 * in a running app, in three dimensions too, the strip's words for the one
 * pointed at, the picture saved -- is checked in a browser:
 * resources/tests/site/test-chrome-kompartment-scene-arrows.py.
 *
 *   node test/run.js "scene arrows:"      the part the suite runs
 */

import { readFileSync } from 'node:fs';
import { run } from '../src/sim/runner.js';
import * as ed from '../src/domain/edit.js';
import * as apps from '../src/domain/apps.js';
import { ALL_NUCLIDES } from '../src/domain/scenevalues.js';
import { OUTSIDE } from '../src/sim/flows.js';
import { sceneFlows, FLOWS_MOST } from '../src/sim/sceneflows.js';
import {
	ARROW_THIN, ARROW_THICK, shortLength, headOf, arrowRoutes, topOf, widthOf, seenSpot, placeRoutes,
	arrowLine, arrowOutline, boxNearLine, distanceToLine, arrowAt, arrowsAt, hiddenOf, keptClear, fluxUnit, arrowText,
	paintArrows, arrowKeyOf,
} from '../src/ui/scenearrows.js';
import { footOf, paintScene, paintOver, placeLabels, viewport } from '../src/ui/scenepaint.js';
import * as sg from '../src/domain/scenegeom.js';
import * as sc from '../src/domain/scenes.js';
import * as H from '../src/ui/holdings.js';
import { SvgCanvas } from '../src/ui/svgcanvas.js';

/** [name, fn] for the suite. */
export const TESTS = [];
const test = (name, fn) => TESTS.push([`scene arrows: ${name}`, fn]);

function assert(cond, msg) {
	if (!cond) throw new Error(msg ?? 'assertion failed');
}

const json = (v) => JSON.stringify(v);
const src = (file) => readFileSync(new URL(file, import.meta.url), 'utf8');

function close(a, b, rel, msg) {
	assert(Math.abs(a - b) <= rel * Math.max(Math.abs(a), Math.abs(b), 1e-300), `${msg ?? 'not close'}: ${a} against ${b}`);
}

function near(a, b, tol, msg) {
	assert(Math.abs(a - b) <= tol, `${msg ?? 'not near'}: ${a} against ${b}`);
}

/** A bundled example, as the page reads it. */
function example(file) {
	let raw = JSON.parse(src(`../examples/${file}`));
	raw = ed.migrateKeys(raw);
	ed.materialiseShorthand(raw);
	return raw;
}

/** What a run's output of a block holds, at each output time: `index` its indices by list. */
function held(r, block, index = null) {
	const o = r.outputs().find((x) => x.block === block
		&& (!index || Object.entries(index).every(([l, v]) => x.dims?.includes(l) && x.index?.[x.dims.indexOf(l)] === v)));
	assert(o, `no output of ${block} ${json(index)}`);
	return r.series(o);
}

/** Each arrow of a reading in a word: `from>to by lines, others`. */
const said = (f) => f.arrows.map((a) => `${a.from ?? ''}>${a.to ?? ''} by ${a.lines.join('+')}${a.others.length ? ` from/to ${a.others.join('+')}` : ''}`);

// --- the run read for the arrows -------------------------------------------------------

/**
 * Three boxes and what moves between them: A hands on to B at 0.5 of what it
 * holds a year and B back at 0.1, B on to C at 0.2, C out of the model at 0.3,
 * a source feeds A 2 mol a year, and C hands nothing to A.
 */
function boxes() {
	return {
		name: 'three boxes',
		simulation: {
			start_time: 0, end_time: 10, output_points: 21, spacing: 'linear',
			solver: 'ndf', rtol: 1e-10, abstol: 1e-14, time_unit: 'year',
		},
		parameters: [],
		compartments: [
			{ name: 'A', initial: '100', unit: 'mol', index_lists: [] },
			{ name: 'B', initial: '0', unit: 'mol', index_lists: [] },
			{ name: 'C', initial: '0', unit: 'mol', index_lists: [] },
		],
		inflows: [{ name: 'Feed', to: 'A', rate: '2', index_lists: [] }],
		transfers: [
			{ name: 'There', from: 'A', to: 'B', rate: '0.5', index_lists: [] },
			{ name: 'Back', from: 'B', to: 'A', rate: '0.1', index_lists: [] },
			{ name: 'On', from: 'B', to: 'C', rate: '0.2', index_lists: [] },
			{ name: 'Away', from: 'C', to: null, rate: '0.3', index_lists: [] },
			{ name: 'Still', from: 'C', to: 'A', rate: '0', index_lists: [] },
		],
	};
}

const one = (block, index) => ({ block, ...(index ? { index } : {}) });

/**
 * Two boxes and two nuclides that do not decay, A handing on to B, written as
 * a file in the `nuclides` shorthand and read as the page reads one; `unit`
 * what both state they hold, or none.
 */
function twoNuclides(unit) {
	const raw = ed.migrateKeys({
		name: 'two nuclides',
		nuclides: ['N1', 'N2'],
		half_lives: { N1: 'stable', N2: 'stable' },
		simulation: {
			start_time: 0, end_time: 10, output_points: 21, spacing: 'linear',
			solver: 'ndf', rtol: 1e-10, abstol: 1e-14, time_unit: 'year',
		},
		parameters: [],
		compartments: [
			{ name: 'A', initial: { N1: '100', N2: '50' }, ...(unit != null ? { unit } : {}) },
			{ name: 'B', initial: '0', ...(unit != null ? { unit } : {}) },
		],
		transfers: [{ name: 'There', from: 'A', to: 'B', rate: '0.5' }],
	});
	ed.materialiseShorthand(raw);
	return raw;
}

test('each move is booked to the shapes at its two ends: between two, out of the scene, into it, and each at its rate at every time', () => {
	const r = run(boxes());
	const shapes = [{ id: 'a', series: [one('A')] }, { id: 'b', series: [one('B')] }, { id: 'c', series: [one('C')] }];
	const f = sceneFlows(r, { shapes });
	// What carries nothing at any time is no arrow; the rest in the order the model lists them, its sources last.
	assert(json(said(f)) === json(['a>b by There', 'b>a by Back', 'b>c by On', `c> by Away from/to ${OUTSIDE}`, '>a by Feed from/to Feed']), json(said(f)));
	assert(f.nuclide === null && f.unit === 'mol', json([f.nuclide, f.unit]));
	const A = held(r, 'A');
	const B = held(r, 'B');
	const C = held(r, 'C');
	const by = new Map(f.arrows.map((a) => [`${a.from ?? ''}>${a.to ?? ''}`, a.series]));
	for (let k = 0; k < r.t.length; k++) {
		// A transfer carries its rate times what its donor holds; a source its rate.
		close(by.get('a>b')[k], 0.5 * A[k], 1e-12, `A to B at ${r.t[k]}`);
		close(by.get('b>a')[k], 0.1 * B[k], 1e-12, `B to A at ${r.t[k]}`);
		close(by.get('b>c')[k], 0.2 * B[k], 1e-12, `B to C at ${r.t[k]}`);
		close(by.get('c>')[k], 0.3 * C[k], 1e-12, `out of C at ${r.t[k]}`);
		assert(by.get('>a')[k] === 2, `the source at ${r.t[k]}: ${by.get('>a')[k]}`);
	}
	assert(f.arrows.every((a) => a.series instanceof Float64Array && a.series.length === r.t.length));
	// A time the model gives no number at is no number on every arrow there, not nothing, and the other times
	// are as they were; a transfer that carries nothing at any other time is named, since what it carries there
	// is not known.
	const k1 = 4;
	const blind = Object.create(r.system);
	blind.evaluateAlgebraic = (t, row) => {
		const X = Float64Array.from(r.system.evaluateAlgebraic(t, row));
		return t === r.t[k1] ? X.fill(Infinity) : X;
	};
	const gap = sceneFlows({ project: r.project, system: blind, t: r.t, y: r.y }, { shapes });
	assert(json(said(gap)) === json([...said(f).slice(0, 4), 'c>a by Still', said(f)[4]]), json(said(gap)));
	for (const a of gap.arrows) {
		const was = by.get(`${a.from ?? ''}>${a.to ?? ''}`);
		for (let k = 0; k < r.t.length; k++) {
			if (k === k1) assert(Number.isNaN(a.series[k]), `${a.from}>${a.to} at the time of no number: ${a.series[k]}`);
			else assert(a.series[k] === (was ? was[k] : 0), `${a.from}>${a.to} at ${r.t[k]}: ${a.series[k]}`);
		}
	}
	// A shape no move reaches has no arrows, and a scene with no shapes none at all.
	assert(sceneFlows(r, { shapes: [{ id: 'x', series: [one('Nowhere')] }] }).arrows.length === 0);
	assert(sceneFlows(r, { shapes: [] }).arrows.length === 0 && sceneFlows(r).arrows.length === 0);
	// What the shapes are given as is read as far as it says: a shape with no series, or none, shows nothing.
	const odd = sceneFlows(r, { shapes: [null, { id: 'q' }, { id: 'a', series: [null, { index: {} }, one('A')] }] });
	assert(json(said(odd)) === json(['a> by There from/to B', '>a by Back+Feed from/to B+Feed']), json(said(odd)));
});

test('within a shape nothing moves; two shapes showing one block both have its arrows; and the far end of an arrow out of the scene is named', () => {
	const r = run(boxes());
	// A and B in one shape: what passes between them stays in it.
	const merged = sceneFlows(r, { shapes: [{ id: 'ab', series: [one('A'), one('B')] }, { id: 'c', series: [one('C')] }] });
	assert(json(said(merged)) === json(['ab>c by On', `c> by Away from/to ${OUTSIDE}`, '>ab by Feed from/to Feed']), json(said(merged)));
	// A shown twice, and C by no shape: B's way on to C leaves the scene, and C's way out is no arrow at all.
	const twice = sceneFlows(r, { shapes: [{ id: 'a1', series: [one('A')] }, { id: 'a2', series: [one('A')] }, { id: 'b', series: [one('B')] }] });
	assert(json(said(twice)) === json(['a1>b by There', 'a2>b by There', 'b>a1 by Back', 'b>a2 by Back', 'b> by On from/to C',
		'>a1 by Feed from/to Feed', '>a2 by Feed from/to Feed']), json(said(twice)));
	// A shape listed twice over the same block is one shape.
	const doubled = sceneFlows(r, { shapes: [{ id: 'a', series: [one('A'), one('A')] }, { id: 'b', series: [one('B')] }] });
	assert(json(said(doubled).slice(0, 2)) === json(['a>b by There', 'b>a by Back']), json(said(doubled)));
	const A = held(r, 'A');
	for (let k = 0; k < r.t.length; k++) assert(doubled.arrows[0].series[k] === 0.5 * A[k], 'a block shown twice in a shape is counted twice');
	// Only what carries something is named on an arrow: C's transfer to A, at a rate of nothing, is not.
	const intoA = sceneFlows(r, { shapes: [{ id: 'a', series: [one('A')] }] });
	assert(json(said(intoA)) === json(['a> by There from/to B', '>a by Back+Feed from/to B+Feed']), json(said(intoA)));
});

test('a shape shows a block at some of its indices: only the moves of those reach it, and the nuclide chosen picks among them', () => {
	const model = {
		name: 'two zones',
		nuclides: ['I-129', 'Cl-36'],
		index_lists: [
			{ name: 'Radionuclides', for_contaminants: true, indices: [{ name: 'I-129', enabled: true }, { name: 'Cl-36', enabled: true }] },
			{ name: 'Zone', indices: ['z1', 'z2'] },
		],
		simulation: {
			start_time: 0, end_time: 10, output_points: 11, spacing: 'linear',
			solver: 'ndf', rtol: 1e-10, abstol: 1e-14, time_unit: 'year',
		},
		parameters: [{ name: 'k', value: '0.4', index_lists: ['Zone'] }],
		compartments: [
			{ name: 'A', initial: '1000', index_lists: ['Radionuclides', 'Zone'] },
			{ name: 'B', initial: '0', index_lists: ['Radionuclides', 'Zone'] },
		],
		transfers: [{ name: 'T', from: 'A', to: 'B', rate: 'k', index_lists: ['Radionuclides', 'Zone'] }],
	};
	const r = run(model);
	const shapes = [
		{ id: 'a1', series: [one('A', { Zone: 'z1' })] }, { id: 'a2', series: [one('A', { Zone: 'z2' })] },
		{ id: 'b1', series: [one('B', { Zone: 'z1' })] }, { id: 'b2', series: [one('B', { Zone: 'z2' })] },
		{ id: 'aCl', series: [one('A', { Radionuclides: 'Cl-36', Zone: 'z1' })] },
	];
	const iodine = sceneFlows(r, { shapes, nuclide: 'I-129' });
	// Zone by zone, never across; the shape of chlorine alone has none of iodine's.
	assert(json(said(iodine)) === json(['a1>b1 by T', 'a2>b2 by T']), json(said(iodine)));
	assert(iodine.nuclide === 'I-129' && iodine.unit === 'Bq', json([iodine.nuclide, iodine.unit]));
	const A = held(r, 'A', { Radionuclides: 'I-129', Zone: 'z1' });
	for (let k = 0; k < r.t.length; k++) close(iodine.arrows[0].series[k], 0.4 * A[k], 1e-12, `zone 1 at ${r.t[k]}`);
	// Chlorine's in the order its moves are booked: zone 1 to both shapes that show it, then zone 2.
	const chlorine = sceneFlows(r, { shapes, nuclide: 'Cl-36' });
	assert(json(said(chlorine)) === json(['a1>b1 by T', 'aCl>b1 by T', 'a2>b2 by T']), json(said(chlorine)));
	// All together is the sum of the two, iodine's arrows first.
	const all = sceneFlows(r, { shapes, nuclide: ALL_NUCLIDES });
	assert(all.nuclide === ALL_NUCLIDES && json(said(all)) === json(['a1>b1 by T', 'a2>b2 by T', 'aCl>b1 by T']), json(said(all)));
	for (let k = 0; k < r.t.length; k++) close(all.arrows[0].series[k], iodine.arrows[0].series[k] + chlorine.arrows[0].series[k], 1e-12);
	for (let k = 0; k < r.t.length; k++) close(all.arrows[2].series[k], chlorine.arrows[1].series[k], 1e-12);
	// A shape of the whole block is reached from every zone: what the two carry, added.
	const whole = sceneFlows(r, { shapes: [shapes[0], shapes[1], { id: 'b', series: [one('B')] }], nuclide: 'I-129' });
	assert(json(said(whole)) === json(['a1>b by T', 'a2>b by T']), json(said(whole)));
	// What is of no nuclide is what a scene of nuclides has none of.
	assert(sceneFlows(r, { shapes, nuclide: null }).arrows.length === 0);
	// A source by nuclide and zone reaches each zone's shape, for each nuclide, at its own rate.
	const fr = run({ ...model, inflows: [{ name: 'S', to: 'B', rate: '3', index_lists: ['Radionuclides', 'Zone'] }] });
	for (const n of ['I-129', 'Cl-36']) {
		const fed = sceneFlows(fr, { shapes: shapes.slice(0, 4), nuclide: n });
		assert(json(said(fed)) === json(['a1>b1 by T', 'a2>b2 by T', '>b1 by S from/to S', '>b2 by S from/to S']), `${n}: ${json(said(fed))}`);
		assert(fed.arrows.slice(2).every((a) => a.series.every((v) => v === 3)), `${n}: the source is not 3 a year in each zone`);
	}
});

test('a unit: the one what moves is counted in, none for a model of none, and no one unit where it is counted in more than one', () => {
	const mixed = boxes();
	mixed.compartments[2].unit = 'kg';
	const shapes = [{ id: 'a', series: [one('A')] }, { id: 'b', series: [one('B')] }, { id: 'c', series: [one('C')] }];
	assert(sceneFlows(run(mixed), { shapes }).unit === null);
	// A unit only what carries nothing is in does not count.
	const idle = boxes();
	idle.compartments.push({ name: 'D', initial: '0', unit: 'kg', index_lists: [] });
	idle.transfers.push({ name: 'Never', from: 'D', to: 'A', rate: '1', index_lists: [] });
	assert(sceneFlows(run(idle), { shapes: [...shapes, { id: 'd', series: [one('D')] }] }).unit === 'mol');
	// A compartment that names no unit is counted in the model's own.
	const bare = boxes();
	for (const c of bare.compartments) delete c.unit;
	assert(sceneFlows(run(bare), { shapes }).unit === 'Bq');
	// A nuclide is counted as the run's outputs count it, and so as the shapes say it: in what its block
	// states -- mol, while the model's decay unit is Bq -- and where it states none in the nuclide's own.
	const two = [{ id: 'a', series: [one('A')] }, { id: 'b', series: [one('B')] }];
	for (const [unit, want] of [['mol', 'mol'], [null, 'Bq']]) {
		const r = run(twoNuclides(unit));
		const f = sceneFlows(r, { shapes: two, nuclide: 'N2' });
		const out = r.outputs().find((o) => o.block === 'A' && o.nuclide === 'N2');
		assert(f.arrows.length === 1 && f.unit === want && out.unit === want && r.project.decayUnit === 'Bq', `${unit}: ${f.unit} against ${out.unit}`);
	}
	// A block on a catalogue that states no unit, holding stable carbon beside C-14: each material in its own,
	// as its outputs are -- kgC, and Bq.
	const catalogue = {
		name: 'two kinds',
		simulation: {
			start_time: 0, end_time: 10, output_points: 3, spacing: 'linear',
			solver: 'ndf', rtol: 1e-10, abstol: 1e-16, time_unit: 'year',
		},
		index_lists: [
			{ name: 'Contaminants', for_contaminants: true, indices: [{ name: 'C-14' }, { name: 'Carbon_12', unit: 'kgC' }] },
			{ name: 'Radionuclides', for_nuclides: true, sub_set_of: 'Contaminants', indices: [{ name: 'C-14' }] },
		],
		compartments: [
			{ name: 'Pool', initial: '1', index_lists: ['Contaminants'] },
			{ name: 'Sink', initial: '0', index_lists: ['Contaminants'] },
		],
		transfers: [{ name: 'Drain', from: 'Pool', to: 'Sink', rate: '0.1', index_lists: ['Contaminants'] }],
	};
	const kr = run(catalogue);
	const pool = [{ id: 'p', series: [one('Pool')] }, { id: 's', series: [one('Sink')] }];
	for (const [material, want] of [['Carbon_12', 'kgC'], ['C-14', 'Bq']]) {
		const f = sceneFlows(kr, { shapes: pool, nuclide: material });
		const out = kr.outputs().find((o) => o.block === 'Pool' && o.nuclide === material);
		assert(f.arrows.length === 1 && f.unit === want && out.unit === want, `${material}: ${f.unit} against ${out?.unit}`);
	}
});

test('a far-field path and a set of waste packages: what goes into one and comes out of it, and a release that nothing carries on leaves the model', () => {
	// The bundled far field: the vault leaches into the path, whose release the well takes in and loses by its water.
	const raw = example('farfield.json');
	const r = run(raw);
	const shapes = [{ id: 'v', series: [one('Vault')] }, { id: 'r', series: [one('Rock')] }, { id: 'w', series: [one('Well')] }];
	const f = sceneFlows(r, { shapes, nuclide: 'U-238' });
	assert(json(said(f)) === json(['v>r by Leach', 'r>w by Release', `w> by Drawn_off from/to ${OUTSIDE}`]), json(said(f)));
	// Each as the run says: the leach rate times what the vault holds, the release as the path gives it.
	const U = { Radionuclides: 'U-238' };
	const vault = held(r, 'Vault', U);
	const leach = held(r, 'Leach', U);
	const release = held(r, 'Release', U);
	const well = held(r, 'Well', U);
	const drawn = held(r, 'Drawn_off', U);
	for (let k = 0; k < r.t.length; k++) {
		close(f.arrows[0].series[k], leach[k] * vault[k], 1e-12, `the leach at ${r.t[k]}`);
		close(f.arrows[1].series[k], release[k], 1e-12, `the release at ${r.t[k]}`);
		close(f.arrows[2].series[k], drawn[k] * well[k], 1e-12, `the well's loss at ${r.t[k]}`);
	}
	// With no shape of the well, the release leaves the scene for it.
	const noWell = sceneFlows(r, { shapes: shapes.slice(0, 2), nuclide: 'U-238' });
	assert(json(said(noWell)) === json(['v>r by Leach', 'r> by Release from/to Well']), json(said(noWell)));
	// And with no transfer to read it out, the path's release leaves the model: the arrow is the path's own.
	const loose = example('farfield.json');
	loose.transfers = loose.transfers.filter((t) => t.name !== 'Release');
	const lr = run(loose);
	const out = sceneFlows(lr, { shapes, nuclide: 'U-238' });
	assert(json(said(out).slice(0, 2)) === json(['v>r by Leach', `r> by Rock from/to ${OUTSIDE}`]), json(said(out)));

	// The bundled waste packages: released into the near field, and on to the biosphere, which loses it.
	const wp = example('waste-packages.json');
	const wr = run(wp);
	const wshapes = [{ id: 'w', series: [one('Canisters')] }, ...wp.compartments.map((c) => ({ id: c.name, series: [one(c.name)] }))];
	const all = sceneFlows(wr, { shapes: wshapes, nuclide: ALL_NUCLIDES });
	assert(json(said(all)) === json(['w>NearField by Release', 'NearField>Geosphere by Flush', 'Geosphere>Biosphere by Transit',
		`Biosphere> by Loss from/to ${OUTSIDE}`]), json(said(all)));
	assert(all.unit === 'Bq');
	const cs = { Radionuclides: 'Cs-137' };
	const one137 = sceneFlows(wr, { shapes: wshapes, nuclide: 'Cs-137' });
	const rel = held(wr, 'Release', cs);
	for (let k = 0; k < wr.t.length; k++) close(one137.arrows[0].series[k], rel[k], 1e-12, `the canisters' release at ${wr.t[k]}`);
	// A release no transfer carries on: out of the model, from the packages' exposed inventory.
	const bare = example('waste-packages.json');
	bare.transfers = bare.transfers.filter((t) => t.name !== 'Release');
	const br = run(bare);
	const gone = sceneFlows(br, { shapes: wshapes, nuclide: 'Cs-137' });
	assert(said(gone)[0] === `w> by Canisters from/to ${OUTSIDE}`, json(said(gone)));
	const canisters = held(br, 'Canisters', cs);
	for (let k = 0; k < br.t.length; k++) close(gone.arrows[0].series[k], canisters[k], 1e-12, `the release that leaves at ${br.t[k]}`);
	// Of a scene that shows the packages alone, that is all that moves, counted in what they hold: a year of it
	// is what the run says their release is in.
	const alone = sceneFlows(br, { shapes: wshapes.slice(0, 1), nuclide: 'Cs-137' });
	const released = br.outputs().find((o) => o.block === 'Canisters' && o.nuclide === 'Cs-137').unit;
	assert(alone.arrows.length === 1 && alone.unit === 'Bq' && fluxUnit(alone.unit, 'year') === released, `${alone.unit} against ${released}`);
	// And of a nuclide past the first, its own.
	const se = { Radionuclides: 'Se-79' };
	const goneSe = sceneFlows(br, { shapes: wshapes, nuclide: 'Se-79' });
	const canSe = held(br, 'Canisters', se);
	assert(canSe.some((v) => v > 0) && said(goneSe)[0] === `w> by Canisters from/to ${OUTSIDE}`, json(said(goneSe)));
	for (let k = 0; k < br.t.length; k++) close(goneSe.arrows[0].series[k], canSe[k], 1e-12, `Se-79's release that leaves at ${br.t[k]}`);
	// Two sets of packages: each set's release leaves its own shape.
	const two = example('waste-packages.json');
	two.waste_packages.push({ ...two.waste_packages[0], name: 'Drums', packages: 100, inventory: '1e12', entries: [] });
	two.transfers.push({ ...two.transfers[0], name: 'Spill', from: 'Drums', rate: 'Drums' });
	const tr2 = run(two);
	const both = sceneFlows(tr2, { shapes: [...wshapes, { id: 'd', series: [one('Drums')] }], nuclide: 'Se-79' });
	assert(json(said(both).filter((a) => a.includes('>NearField'))) === json(['w>NearField by Release', 'd>NearField by Spill']), json(said(both)));
	const spill = held(tr2, 'Spill', se);
	const drums = both.arrows.find((a) => a.from === 'd');
	assert(spill.some((v) => v > 0));
	for (let k = 0; k < tr2.t.length; k++) close(drums.series[k], spill[k], 1e-12, `the drums' release at ${tr2.t[k]}`);
});

test('a reading of more numbers than can be handed over is refused before any is made', () => {
	const r = run(boxes());
	const shapes = [{ id: 'a', series: [one('A')] }, { id: 'b', series: [one('B')] }, { id: 'c', series: [one('C')] }];
	// Six arrows are booked, the one of nothing among them: at a few more output times than a sixth of the most,
	// it is too many, and no series is made -- the times are no array a series could be read off.
	const many = Math.floor(FLOWS_MOST / 6) + 1;
	let message = null;
	try {
		sceneFlows({ project: r.project, system: r.system, t: { length: many }, y: [] }, { shapes });
	} catch (e) {
		message = e.message;
	}
	assert(message === `What moves between the shapes is 6 arrows at ${many.toLocaleString('en-US')} output times, which is more than can be drawn: report the run at fewer times.`,
		message);
	assert(FLOWS_MOST === 32e6);
});

// --- the arrows made of a reading ---------------------------------------------------------

const F = (list) => Float64Array.from(list);

test('arrows one each way, or one a pair for the net flux, reckoned from the shape first in the scene, and out of the scene for an edge', () => {
	const reading = {
		arrows: [
			{ from: 'a', to: 'b', series: F([1, 2, 3]) },
			{ from: 'b', to: 'a', series: F([0.5, 3, 3]) },
			{ from: 'c', to: null, series: F([1, 1, 1]) },
			{ from: null, to: 'c', series: F([2, 0, 1]) },
			{ from: 'b', to: 'c', series: F([0, 1, 0]) },
		],
	};
	const each = arrowRoutes(reading, 'each', ['a', 'b', 'c']);
	assert(json(each.map((r) => [r.key, r.a, r.b])) === json([['a>b', 'a', 'b'], ['b>a', 'b', 'a'], ['c>', 'c', null], ['>c', null, 'c'], ['b>c', 'b', 'c']]),
		json(each.map((r) => r.key)));
	assert(each.every((r, i) => r.series === reading.arrows[i].series && r.there === reading.arrows[i] && r.back === null));
	const net = arrowRoutes(reading, 'net', ['a', 'b', 'c']);
	assert(json(net.map((r) => [r.key, r.a, r.b, [...r.series]])) === json([['a>b', 'a', 'b', [0.5, -1, 0]], ['c>', 'c', null, [-1, 1, 0]], ['b>c', 'b', 'c', [0, 1, 0]]]),
		json(net.map((r) => [r.key, [...r.series]])));
	assert(net[0].there === reading.arrows[0] && net[0].back === reading.arrows[1] && net[1].there === reading.arrows[2] && net[1].back === reading.arrows[3]);
	// Reckoned from the one first in the scene.
	const turned = arrowRoutes(reading, 'net', ['b', 'a', 'c']);
	assert(turned[0].key === 'b>a' && json([...turned[0].series]) === '[-0.5,1,0]' && turned[0].there === reading.arrows[1], json(turned[0]));
	// What only enters is reckoned outwards too, as less than nothing.
	const inOnly = arrowRoutes({ arrows: [reading.arrows[3]] }, 'net', ['c']);
	assert(inOnly[0].key === 'c>' && json([...inOnly[0].series]) === '[-2,0,-1]' && inOnly[0].there === null, json([...inOnly[0].series]));
	// Two shapes the scene does not list are still one arrow, reckoned from the first by name.
	const strays = arrowRoutes({ arrows: [reading.arrows[1], reading.arrows[0]] }, 'net', []);
	assert(strays.length === 1 && strays[0].key === 'a>b' && json([...strays[0].series]) === '[0.5,-1,0]', json(strays.map((r) => r.key)));
	assert(arrowRoutes(null, 'net').length === 0 && arrowRoutes({ arrows: [] }, 'each').length === 0);
});

test('an arrow is as wide as what it carries on the scale of the most any carries: from the thinnest at its foot to the thickest at its top', () => {
	const routes = [{ series: F([1, -40, 3]) }, { series: F([NaN, Infinity, 7]) }];
	assert(topOf(routes) === 40 && topOf([]) === 0);
	const lin = H.scaleFor(100, 'linear');
	assert(widthOf(lin, 100) === ARROW_THICK && widthOf(lin, 50) === 5.75 && widthOf(lin, -50) === 5.75 && widthOf(lin, 250) === ARROW_THICK, json([widthOf(lin, 50), widthOf(lin, -50)]));
	// Nothing carried, or no number, is no arrow.
	for (const v of [0, -0, NaN, null, undefined, Infinity]) assert(widthOf(lin, v) === null, String(v));
	assert(widthOf(H.scaleFor(0, 'linear'), 5) === null);
	// On a log scale, the foot is six decades under the top, and anything under it is the thinnest.
	const log = H.scaleFor(1e6, 'log6');
	assert(widthOf(log, 1e6) === ARROW_THICK && widthOf(log, 1) === ARROW_THIN && widthOf(log, 1e-3) === ARROW_THIN && widthOf(log, 1e3) === 5.75);
	// A short arrow is long enough for its head and some shaft at any width.
	for (const w of [ARROW_THIN, 5, ARROW_THICK]) assert(shortLength(w) * 0.7 >= headOf(w).long, String(w));
});

// --- where each goes -------------------------------------------------------------------

/**
 * A picture of boxes and rings, each over those before it, as a picture says
 * what it shows: `[id, left, top, right, bottom]` for a box, `[id, 'ring', x,
 * y, inner, outer]` for a ring.
 */
function picture(list) {
	const inside = (e, x, y) => (e[1] === 'ring'
		? Math.hypot(x - e[2], y - e[3]) >= e[4] && Math.hypot(x - e[2], y - e[3]) <= e[5]
		: x >= e[1] && x < e[3] && y >= e[2] && y < e[4]);
	const top = (x, y) => {
		for (let i = list.length - 1; i >= 0; i--) if (inside(list[i], x, y)) return list[i][0];
		return null;
	};
	return new Map(list.map((e) => {
		const box = e[1] === 'ring' ? [e[2] - e[5], e[3] - e[5], e[2] + e[5], e[3] + e[5]] : e.slice(1);
		return [e[0], { box, spot: [(box[0] + box[2]) / 2, (box[1] + box[3]) / 2], seen: (x, y) => top(x, y) === e[0] }];
	}));
}

const BOUNDS = [0, 0, 400, 300];
const placed = (parts, keys, mode = 'net', centre = [200, 150]) => placeRoutes(keys.map((key) => {
	const [a, b] = key.split('>');
	return { key, a: a || null, b: b || null };
}), parts, { centre, bounds: BOUNDS, mode });

test('where a shape is seen: the middle of it where that shows, the nearest place of it that does where not, and nowhere for a shape hidden', () => {
	const parts = picture([['big', 0, 0, 200, 200], ['over', 50, 50, 150, 150], ['ring', 'ring', 300, 100, 30, 40]]);
	assert(json(seenSpot(parts.get('over'))) === '[100,100]');
	// The big box's middle is under the other: the spot is the nearest of a grid over it that is the big one's.
	const s = seenSpot(parts.get('big'));
	assert(s && parts.get('big').seen(s[0], s[1]) && Math.hypot(s[0] - 100, s[1] - 100) < 70, json(s));
	// A ring's middle is its bore: the spot is on its wall.
	const r = seenSpot(parts.get('ring'));
	assert(r && parts.get('ring').seen(r[0], r[1]), json(r));
	assert(seenSpot(undefined) === null && seenSpot({ box: [0, 0, 10, 10], spot: [5, 5], seen: () => false }) === null);
	// A sliver the grid falls either side of is found by looking closer.
	const sliver = { box: [0, 0, 100, 100], spot: [50, 50], seen: (x) => x >= 61 && x < 62 };
	const v = seenSpot(sliver);
	// The nearest of it to the middle, not the first found.
	assert(v && v[0] >= 61 && v[0] < 62 && Math.abs(v[1] - 50) <= 1, json(v));
});

test('shapes that meet are joined by a short arrow across the middle of the edge they share, square to it; one each way set either side', () => {
	const parts = picture([['a', 100, 100, 200, 200], ['b', 200, 100, 300, 200]]);
	const lay = placed(parts, ['a>b']);
	const p = lay.get('a>b');
	assert(p && p.gap === 0 && p.points === null, json(p));
	near(p.c[0], 200, 0.5, 'across x'); near(p.c[1], 150, 3, 'across y');
	near(p.u[0], 1, 1e-9, 'the way across'); near(p.u[1], 0, 1e-9, 'the way across');
	// One each way: the same edge, each to its own right -- the way along it the other is not.
	const both = placed(parts, ['a>b', 'b>a'], 'each');
	const [there, back] = [both.get('a>b'), both.get('b>a')];
	near(there.c[1] - back.c[1], 14, 3, 'the two apart'); near(there.u[0], 1, 1e-9); near(back.u[0], -1, 1e-9);
	// A shape set in another: across its own edge, nearest the other's middle, in the middle of that edge.
	const inner = picture([['big', 0, 0, 400, 300], ['small', 150, 200, 250, 250]]);
	const out = placed(inner, ['small>big']).get('small>big');
	assert(out.gap === 0, json(out));
	near(out.c[0], 200, 3, 'on the top edge'); near(out.c[1], 200, 0.5, 'on the top edge');
	near(out.u[0], 0, 1e-9); near(out.u[1], -1, 1e-9);
	const into = placed(inner, ['big>small']).get('big>small');
	near(into.u[1], 1, 1e-9, 'into the small one');
	// A box in the corner of another meets it along the box's own straight side, not slanting across the corner.
	const corner = picture([['soil', 0, 0, 300, 40], ['well', 200, 0, 230, 80]]);
	const leak = placed(corner, ['soil>well'], 'net', [150, 40]).get('soil>well');
	assert(leak.gap === 0, json(leak));
	near(leak.u[0], 1, 1e-9, 'square to the well'); near(leak.c[0], 200, 0.5); near(leak.c[1], 20, 3, 'in the middle of the edge they share');
});

test('shapes apart are joined by a bow to the right over what lies between them, from where it leaves the one to where it reaches the other', () => {
	const parts = picture([['a', 50, 100, 150, 200], ['b', 250, 100, 350, 200]]);
	const p = placed(parts, ['a>b']).get('a>b');
	// From (100, 150) to (300, 150), bowed down -- the right of a way east on a picture whose y runs down --
	// by 0.24 of the 200 between them at its pull: a curve through (150, 168), (200, 174) and (250, 168).
	assert(p.points && p.points.length > 10, json(p));
	near(p.points[0][0], 150, 0.1); near(p.points[0][1], 168, 0.1);
	near(p.points.at(-1)[0], 250, 0.1); near(p.points.at(-1)[1], 168, 0.1);
	near(p.c[0], 200, 0.1); near(p.c[1], 174, 0.1);
	near(p.u[0], 1, 1e-4); near(p.u[1], 0, 1e-4);
	assert(p.gap > 100 && p.gap < 102, String(p.gap));
	// The two ways bow apart, one each side of the line between the two.
	const both = placed(parts, ['a>b', 'b>a'], 'each');
	const mid = (q) => q.points[Math.floor(q.points.length / 2)];
	assert(mid(both.get('a>b'))[1] > 160 && mid(both.get('b>a'))[1] < 140, json([mid(both.get('a>b')), mid(both.get('b>a'))]));
	// Each the net arrow's bow set to its right by half the widest arrow and two pixels, the whole of it and its middle.
	const aside = ARROW_THICK / 2 + 2;
	const ab = both.get('a>b');
	assert(ab.points.length === p.points.length && ab.points.every((q, i) => Math.abs(q[0] - p.points[i][0]) < 1e-9
		&& Math.abs(q[1] - p.points[i][1] - aside) < 1e-9), json([ab.points[0], p.points[0]]));
	near(ab.c[0], p.c[0], 1e-9); near(ab.c[1], p.c[1] + aside, 1e-9);
	// A shape not on the picture has no arrow, and nor does one seen nowhere.
	assert(placed(parts, ['a>gone']).get('a>gone') === null);
	const hidden = picture([['a', 50, 100, 150, 200], ['b', 50, 100, 150, 200]]);
	assert(placed(hidden, ['a>b']).get('a>b') === null && placed(hidden, ['a>']).get('a>') === null);
});

test('what leaves the scene leaves a shape square through an edge facing away from the middle, with nothing beyond it, and stays on the picture', () => {
	// One box: up, through the middle of its top.
	const lone = picture([['a', 150, 100, 250, 200]]);
	const up = placed(lone, ['a>'], 'net', [200, 150]).get('a>');
	assert(up.gap === 0 && up.points === null, json(up));
	near(up.c[0], 200, 3); near(up.c[1], 100, 0.5); near(up.u[0], 0, 1e-9); near(up.u[1], -1, 1e-9);
	// In, the other way.
	const down = placed(lone, ['>a'], 'net', [200, 150]).get('>a');
	near(down.u[1], 1, 1e-9); near(down.c[1], 100, 0.5);
	// Away from the middle of the picture: a box right of it leaves through its right side.
	const right = placed(lone, ['a>'], 'net', [50, 150]).get('a>');
	near(right.u[0], 1, 1e-9); near(right.c[0], 250, 0.5); near(right.c[1], 150, 3);
	// Where another shape lies that way, through a side with nothing beyond, square to it and in its middle.
	const row = picture([['far', 0, 100, 50, 200], ['a', 300, 100, 350, 200], ['b', 350, 100, 400, 200]]);
	const side = placed(row, ['a>'], 'net', [200, 150]).get('a>');
	near(side.u[0], 0, 1e-9, 'not into b'); near(Math.abs(side.u[1]), 1, 1e-9); near(side.c[0], 325, 3, 'in the middle of the side');
	// Where the way away from the middle is across another shape, however thin, a free edge is taken instead.
	const walled = picture([['a', 150, 100, 250, 200], ['wall', 250, 100, 254, 200]]);
	const free = placed(walled, ['a>'], 'net', [50, 150]).get('a>');
	assert(free.points === null && Math.abs(free.u[1]) > 1 - 1e-9, json(free));
	near(free.c[0], 200, 3, 'in the middle of a free edge');
	// A box at the top of the picture: its arrow up is moved down until its tip, at the longest, is on the picture.
	const top = picture([['a', 150, 0, 250, 100]]);
	const kept = placed(top, ['a>'], 'net', [200, 50]).get('a>');
	near(kept.u[1], -1, 1e-9); near(kept.c[1], shortLength(ARROW_THICK) / 2 + 2, 0.5, 'kept on the picture');
	// One each way out of one edge: set either side along it.
	const two = placed(lone, ['a>', '>a'], 'each', [200, 150]);
	near(Math.abs(two.get('a>').c[0] - two.get('>a').c[0]), 14, 1, 'out and in apart');
});

test('what leaves a shape with others all round it crosses the fewest of them, out to where nothing is', () => {
	const ring = picture([['around', 100, 50, 300, 250], ['a', 175, 125, 225, 175]]);
	const p = placed(ring, ['a>'], 'net', [200, 150]).get('a>');
	// From the top of the inner box straight up, past the top of the one round it, into the open.
	assert(p.points && p.points.length === 2, json(p));
	near(p.points[0][0], 200, 0.5); near(p.points[0][1], 125, 0.5);
	near(p.points[1][0], 200, 0.5); near(p.points[1][1], 50 - 16, 0.5);
	near(p.u[1], -1, 1e-9); near(p.gap, 91, 0.5);
	// Into it, the other way along the same line.
	const q = placed(ring, ['>a'], 'net', [200, 150]).get('>a');
	near(q.points[0][1], 34, 0.5); near(q.points[1][1], 125, 0.5); near(q.u[1], 1, 1e-9);
	// Through the thinner side of what is round it.
	const thin = picture([['around', 100, 0, 300, 290], ['a', 175, 30, 225, 260]]);
	const t = placed(thin, ['a>'], 'net', [200, 145]).get('a>');
	assert(t.points && Math.abs(t.u[1]) > 0.99, json(t.u));
});

test('the line an arrow is drawn along: the bow where it is long enough for the width, a short arrow about the middle where not, turned for a flux the other way', () => {
	const bow = { c: [50, 0], u: [1, 0], gap: 100, points: [[0, 0], [50, 0], [100, 0]] };
	assert(arrowLine(bow, 5) === bow.points && json(arrowLine(bow, 5, true)) === '[[100,0],[50,0],[0,0]]' && json(bow.points) === '[[0,0],[50,0],[100,0]]');
	const short = { c: [10, 20], u: [0, -1], gap: 0, points: null };
	const len = shortLength(4);
	assert(json(arrowLine(short, 4)) === json([[10, 20 + len / 2], [10, 20 - len / 2]]), json(arrowLine(short, 4)));
	// A short arrow has a shaft at least as long as its head, at every width: it is an arrow, not a wedge.
	for (const w of [ARROW_THIN, 4, ARROW_THICK]) assert(shortLength(w) - headOf(w).long >= headOf(w).long - 1e-9, `at ${w}`);
	// A gap too short for the width is drawn short too.
	const tight = { ...bow, gap: shortLength(10) - 1 };
	assert(arrowLine(tight, 10).length === 2 && arrowLine(tight, 1).length === 3);
	assert(arrowLine(null, 3) === null);
});

test('an arrow drawn as one outline, its shaft as wide as it carries and its head wider, and what is near it', () => {
	const ring = arrowOutline([[0, 0], [100, 0]], 4);
	const h = headOf(4);
	assert(json(ring.map((p) => p.map((v) => Math.round(v * 100) / 100))) === json([[0, -2], [100 - h.long, -2], [100 - h.long, -h.half], [100, 0],
		[100 - h.long, h.half], [100 - h.long, 2], [0, 2]]), json(ring));
	// A bow keeps its width round the bend; a line of one point is no arrow.
	const bent = arrowOutline([[0, 0], [30, 10], [60, 0], [90, -10], [120, 0]], 6);
	// Four points of it before the head, and where the head begins, each side; and the head's three.
	assert(bent.length === 5 * 2 + 3 && bent.every((p) => p.every(Number.isFinite)), json(bent.length));
	assert(arrowOutline([[0, 0]], 3) === null && arrowOutline(null, 3) === null && arrowOutline([[1, 1], [1, 1]], 3) === null);
	// On an arrow shorter than its head would be, the head is seven tenths of it, and as much narrower.
	const stub = arrowOutline([[0, 0], [20, 0]], 10);
	const half = Math.round(headOf(10).half * (14 / headOf(10).long) * 100) / 100;
	assert(json(stub.map((q) => q.map((v) => Math.round(v * 100) / 100 + 0))) === json([[0, -5], [6, -5], [6, -half], [20, 0], [6, half], [6, 5], [0, 5]]),
		json(stub));
	// What is near a line.
	assert(distanceToLine([[0, 0], [10, 0]], 5, 3) === 3 && distanceToLine([[0, 0], [10, 0]], -4, 3) === 5
		&& distanceToLine([[0, 0], [10, 0]], 14, 3) === 5);
	assert(!boxNearLine([0, 0, 10, 10], [[20, 5], [40, 5]], 5) && boxNearLine([0, 0, 10, 10], [[20, 5], [40, 5]], 10.5)
		&& boxNearLine([0, 0, 10, 10], [[-5, -5], [15, 15]], 0) && !boxNearLine([0, 0, 10, 10], [[-5, 30], [15, 30]], 3)
		&& boxNearLine([0, 0, 10, 10], [[-20, 5], [-8, 5]], 9) && !boxNearLine([0, 0, 10, 10], [[-20, 5], [-8, 5]], 7)
		&& boxNearLine([0, 0, 10, 10], [[5, -20], [5, -8]], 9) && !boxNearLine([0, 0, 10, 10], [[5, 18], [5, 30]], 7));
	// The arrow at a point is the last drawn there, which is the one seen; none far off.
	const drawn = [{ line: [[0, 0], [100, 0]], width: 4, id: 1 }, { line: [[50, -50], [50, 50]], width: 2, id: 2 }];
	assert(arrowAt(drawn, 50, 1)?.id === 2 && arrowAt(drawn, 20, 3)?.id === 1 && arrowAt(drawn, 20, 30) === null && arrowAt(null, 0, 0) === null);
});

test('the arrows at a time: each as wide as it carries then, turned while it carries the other way, none for nothing or no number, the thinnest first and the one pointed at last; and what is said of each', () => {
	const s = (...v) => Float64Array.from(v);
	const there = { from: 'a', to: 'b', series: s(4, 1, 0, NaN), lines: ['There'], others: [] };
	const back = { from: 'b', to: 'a', series: s(1, 3, 0, 0), lines: ['Back', 'Return'], others: [] };
	const out = { from: 'b', to: null, series: s(10, 0, 2, 1), lines: ['Away', 'Lost', 'Gone'], others: [OUTSIDE, 'Rock', 'Sea', 'Rock'] };
	const into = { from: null, to: 'a', series: s(2, 2, 2, 2), lines: ['Feed'], others: ['Feed'] };
	const reading = { arrows: [there, back, out, into] };
	const net = arrowRoutes(reading, 'net', ['a', 'b']);
	assert(json(net.map((r) => r.key)) === json(['a>b', 'b>', 'a>']), json(net.map((r) => r.key)));
	const lay = new Map([
		['a>b', { c: [100, 100], u: [1, 0], gap: 0, points: null }],
		['b>', { c: [200, 50], u: [0, -1], gap: 0, points: null }],
		['a>', null],
	]);
	const scale = H.scaleFor(10, 'linear');
	// At the first time a to b carries 3 net, and 10 leave b; the one into a cannot be drawn.
	const first = arrowsAt(net, lay, 0, scale);
	assert(json(first.map((d) => [d.key, d.value, d.width])) === json([['a>b', 3, widthOf(scale, 3)], ['b>', 10, widthOf(scale, 10)]]),
		json(first.map((d) => [d.key, d.value, d.width])));
	assert(first[0].line[1][0] > first[0].line[0][0] && first.every((d) => !d.marked) && first[0].outline.length === 7, json(first[0].line));
	// Pointed at, the thinner is drawn last, over the other.
	const marked = arrowsAt(net, lay, 0, scale, 'a>b');
	assert(json(marked.map((d) => [d.key, d.marked])) === json([['b>', false], ['a>b', true]]), json(marked.map((d) => [d.key, d.marked])));
	// At the second a to b carries the other way, and is turned; nothing leaves b, and that is not drawn.
	const second = arrowsAt(net, lay, 1, scale);
	assert(json(second.map((d) => d.key)) === '["a>b"]' && second[0].value === -2 && second[0].line[1][0] < second[0].line[0][0], json(second.map((d) => d.line)));
	// At the fourth a to b has no number, and is not drawn either.
	assert(json(arrowsAt(net, lay, 3, scale).map((d) => d.key)) === '["b>"]' && arrowsAt(net, null, 0, scale).length === 0);
	assert(hiddenOf(lay) === 1 && hiddenOf(null) === 0 && hiddenOf(new Map([['a>b', lay.get('a>b')]])) === 0);
	// Words keep clear of every arrow placed, at its widest and its longest: half its width and three pixels off.
	const clear = keptClear(lay);
	assert(clear([95, 95, 105, 105]) && clear([100, 85, 110, 93]) && !clear([100, 85, 110, 91]) && !clear([100, 120, 110, 130])
		&& clear([195, 20, 205, 22]) && !clear([215, 40, 225, 60]));
	assert(keptClear(null) === null && keptClear(new Map([['a>', null]])) === null);
	// What is said of each: the way it goes now, what it carries, by what; of a net arrow, both ways.
	const named = (id) => ({ a: 'the vault', b: 'rock' })[id];
	const how = { named, unit: 'mol/year', net: true };
	const words = (route, k, h = how) => arrowText(route, k, h);
	assert(words(net[0], 0) === 'The vault → rock: 3 mol/year net (4 this way, 1 back)', words(net[0], 0));
	assert(words(net[0], 1) === 'Rock → the vault: 2 mol/year net (3 this way, 1 back)', words(net[0], 1));
	assert(words(net[1], 0) === 'Rock → outside the model and 2 more: 10 mol/year, by 3 transfers', words(net[1], 0));
	assert(words(net[2], 0) === 'Feed → the vault: 2 mol/year, by Feed', words(net[2], 0));
	const lone = arrowRoutes({ arrows: [back] }, 'net', ['a', 'b'])[0];
	assert(words(lone, 1) === 'Rock → the vault: 3 mol/year, by Back and Return', words(lone, 1));
	const each = arrowRoutes(reading, 'each', ['a', 'b']);
	const one = { ...how, net: false };
	assert(words(each[0], 0, one) === 'The vault → rock: 4 mol/year, by There', words(each[0], 0, one));
	assert(words(each[1], 1, one) === 'Rock → the vault: 3 mol/year, by Back and Return', words(each[1], 1, one));
	assert(words(each[3], 0, one) === 'Feed → the vault: 2 mol/year, by Feed', words(each[3], 0, one));
	const nowhere = { key: 'a>', a: 'a', b: null, series: s(5), there: { lines: [], others: [] }, back: null };
	assert(words(nowhere, 0) === 'The vault → outside the scene: 5 mol/year', words(nowhere, 0));
	assert(fluxUnit('Bq', 'year') === 'Bq/year' && fluxUnit('', 'year') === '1/year' && fluxUnit(null, 'year') === 'mixed units');
});

// --- the arrows painted ---------------------------------------------------------------

/** The colours a picture is painted in, as a page would give them. */
function colours() {
	return {
		surface: '#ffffff', sunken: '#eeeeee', text: '#111111', muted: '#555555', faint: '#888888', line: '#999999', grid: '#e5e5e5',
		select: '#2a78d6', danger: '#b3261e', shapes: Object.fromEntries(sc.SCENE_COLOURS.map((n) => [n, '#336699'])),
		ramp: H.rampOf(H.RAMP_STOPS), font: 'sans-serif',
	};
}

test('arrows are painted in the ink of the text and edged in the ground, the one pointed at in the colour of a choice; their key from the thinnest to the thickest', () => {
	const c = colours();
	const svg = new SvgCanvas(400, 300);
	const line = [[10, 10], [110, 10]];
	paintArrows(svg, [{ outline: arrowOutline(line, 4) }, { outline: arrowOutline([[10, 50], [110, 50]], 8), marked: true }, { outline: null }], c);
	const paths = [...svg.toSVG().matchAll(/<path ([^>]*)\/>/g)].map((m) => m[1]);
	const fills = paths.filter((p) => !/fill="none"/.test(p)).map((p) => /fill="([^"]+)"/.exec(p)[1]);
	assert(json(fills) === json([c.text, c.select]), json(paths));
	assert(paths.filter((p) => new RegExp(`stroke="${c.surface}"`).test(p) && /stroke-width="3"/.test(p)).length === 2, json(paths));
	const before = svg.toSVG();
	paintArrows(svg, [], c);
	paintArrows(svg, null, c);
	assert(svg.toSVG() === before);
	// The key: what it is of, the foot and the top of the scale.
	const log = arrowKeyOf(svg, { scale: H.scaleFor(1000, 'log6'), title: 'Flux · Bq/year' });
	assert(log.low === '≤ 0.001' && log.top === '1000' && log.title === 'Flux · Bq/year' && log.width > 64, json(log));
	const lin = arrowKeyOf(svg, { scale: H.scaleFor(50, 'linear'), title: '' });
	assert(lin.low === '0' && lin.top === '50' && lin.width < log.width, json(lin));
	assert(arrowKeyOf(svg, { scale: H.scaleFor(0, 'linear'), title: 'x' }) === null && arrowKeyOf(svg, null) === null);
});

test('the foot of a picture: the keys from the right, the colours’ first, and the scale bar on the lowest row with room, each a row up where there is none', () => {
	const c = colours();
	const svg = new SvgCanvas(800, 600);
	const port = viewport([0, 0, 100, 50], 800, 600);
	const key = { scale: H.scaleFor(1e12, 'log6'), title: 'I-129 · Bq' };
	const arrowKey = { scale: H.scaleFor(1.667e9, 'log6'), title: 'Flux · Bq/year' };
	const wide = footOf(svg, 900, { colours: c, bar: true, key, arrowKey, port });
	assert(wide.rows === 1 && wide.at.key.row === 0 && wide.at.arrows.row === 0 && wide.at.bar.row === 0, json(wide.at));
	near(wide.at.arrows.x + wide.arrows.width + 16, wide.at.key.x, 1e-9, 'the two keys apart');
	near(wide.at.key.x + wide.key.width, 900 - 12, 1e-9, 'the colours’ key at the right');
	// Narrower: the arrows' key over the colours'; narrower still, the bar over both.
	const mid = footOf(svg, 420, { colours: c, bar: true, key, arrowKey, port });
	assert(mid.at.key.row === 0 && mid.at.arrows.row === 1 && mid.rows >= 2 && mid.height === mid.rows * 22 + 4, json(mid.at));
	// Arrows alone have a foot of their own.
	const only = footOf(svg, 800, { colours: c, bar: false, key: null, arrowKey, port });
	assert(only.rows === 1 && only.arrows && !only.key && !only.bar && only.height === 26, json(only));
	assert(footOf(svg, 800, { colours: c, bar: false, key: null, arrowKey: null, port }).height === 0);
});

test('a picture painted with arrows: over the shapes and under their words, the same on a canvas and as SVG; and over a picture in three dimensions', () => {
	const shapes = [
		{ id: 'rock', name: 'Rock', form: 'box', at: [0, 0, 0], size: [100, 10, 60], series: [{ block: 'R' }] },
		{ id: 'vault', name: 'Vault', form: 'box', at: [0, 0, 20], size: [40, 10, 20], series: [{ block: 'V' }] },
	];
	const items = sg.pictureOf(shapes, 'front', 0);
	const frame = sg.frameOf(shapes, 'front');
	const c = colours();
	const svg = new SvgCanvas(800, 600);
	const arrowKey = { scale: H.scaleFor(100, 'log6'), title: 'Flux · mol/year' };
	const draft = { colours: c, bar: true, key: null, arrowKey, port: viewport(frame, 800, 600) };
	const foot = footOf(svg, 800, draft);
	const port = viewport(frame, 800, 600, { foot: foot.height });
	const look = (shape) => ({ fill: '#abcdef', ink: c.text, dim: c.faint, name: shape.name, value: '' });
	const lay = placeRoutes([{ key: 'vault>rock', a: 'vault', b: 'rock' }],
		new Map(sgParts(items, port)), { centre: [400, 300], bounds: [0, 0, 800, 600 - foot.height], mode: 'net' });
	const place = lay.get('vault>rock');
	assert(place && place.gap === 0 && Math.abs(Math.abs(place.u[1]) - 1) < 1e-9, json(place));
	const outline = arrowOutline(arrowLine(place, 6), 6);
	const places = placeLabels(svg, items, port, (shape) => ({ name: shape.name, valued: false }), c.font);
	paintScene(svg, 800, 600, {
		items, port, colours: c, look, places, bar: true, view: 'front', key: null, arrowKey, foot, arrows: [{ outline }],
	});
	const out = svg.toSVG();
	assert(!/NaN|undefined|Infinity/.test(out), 'the picture has a number that is none');
	// The arrow after the two shapes, and the words after the arrow.
	const at = (re) => out.search(re);
	const arrow = at(new RegExp(`<path [^>]*fill="${c.text}"[^>]*/>`));
	assert(arrow > out.lastIndexOf('fill-rule="evenodd"') && arrow < at(/>Rock</) && arrow < at(/>Vault</), 'the arrow is not between the shapes and their words');
	const texts = [...out.matchAll(/<text[^>]*>([^<]*)<\/text>/g)].map((m) => m[1]);
	assert(json(texts.slice(-3)) === json(['Flux · mol/year', '≤ 1e-4', '100']), json(texts));
	// Over a picture something else drew: the arrows first, then the words and the foot.
	const over = new SvgCanvas(800, 600);
	paintOver(over, 800, 600, { items, port, colours: c, look, places, bar: false, key: null, arrowKey, axes: { x: [1, 0], y: [0, -1], z: [0, 0] }, arrows: [{ outline }] });
	const o = over.toSVG();
	const inked = o.search(new RegExp(`<path [^>]*fill="${c.text}"`));
	assert(inked >= 0 && inked < o.search(/>Rock</) && /Flux · mol\/year/.test(o), o.slice(0, 400));
});

/** What a flat picture shows of each shape, by its id: as a Scene part has it placed. */
function sgParts(items, port) {
	return items.map((it) => {
		const box = [port.x(it.box[0]), port.y(it.box[3]), port.x(it.box[2]), port.y(it.box[1])];
		const seen = (x, y) => {
			for (let i = items.length - 1; i >= 0; i--) {
				const b = items[i].box;
				const X = port.X(x);
				const Y = port.Y(y);
				if (X >= b[0] && X <= b[2] && Y >= b[1] && Y <= b[3]) return items[i] === it;
			}
			return false;
		};
		return [it.shape.id, { box, spot: [(box[0] + box[2]) / 2, (box[1] + box[3]) / 2], seen }];
	});
}

test('a name keeps clear of where an arrow is drawn, and goes over one only where its shape has no other place for it', () => {
	const shapes = [{ id: 'rock', name: 'Rock', form: 'box', at: [0, 0, 0], size: [100, 10, 60], series: [{ block: 'R' }] }];
	const items = sg.pictureOf(shapes, 'front', 0);
	const port = viewport(sg.frameOf(shapes, 'front'), 800, 600);
	const svg = new SvgCanvas(800, 600);
	const words = (shape) => ({ name: shape.name, valued: true });
	const free = placeLabels(svg, items, port, words, 'sans-serif').get('rock');
	// An arrow across the middle: the name goes elsewhere on the rock, and clear of it.
	const line = [[free.x - 300, free.y], [free.x + 300, free.y]];
	const avoid = (box) => boxNearLine(box, line, 8);
	const moved = placeLabels(svg, items, port, words, 'sans-serif', avoid).get('rock');
	assert(moved && (moved.x !== free.x || moved.y !== free.y), json([free, moved]));
	const tall = moved.lines * 13 + 2;
	assert(Math.abs(moved.y - free.y) >= tall / 2 + 8, json(moved));
	// Nowhere on it clear: over the arrows, at its middle, rather than no name at all.
	const over = placeLabels(svg, items, port, words, 'sans-serif', () => true).get('rock');
	assert(over && over.x === free.x && over.y === free.y && over.lines === free.lines, json(over));
});

// --- the part, the page and the worker ------------------------------------------------------

test('a Scene part draws arrows none, of the net flux, or one each way; the designer offers the three and its (i) leads to the Guide', () => {
	assert(json(apps.SCENE_ARROWS) === '["none","net","each"]');
	assert(apps.readComponent({ type: 'scene' }).arrows === 'none' && apps.readComponent({ type: 'scene', arrows: 'each' }).arrows === 'each'
		&& apps.readComponent({ type: 'scene', arrows: 'both' }).arrows === 'none');
	const designer = src('../src/ui/appdesigner.js');
	assert(/row\('Arrows', choice\('arrows', \[\['none', 'none'\], \['net', 'the net flux between shapes'\], \['each', 'one each way'\]\], c\.arrows,\s+\(v\) => patch\(c, \{ arrows: v \}\)\), info\('scene-arrows'\)\)/.test(designer),
		'the designer does not offer the arrows');
	const info = src('../src/ui/appinfo.js');
	const topic = info.slice(info.indexOf("case 'scene-arrows':"), info.indexOf('case ', info.indexOf("case 'scene-arrows':") + 5));
	assert(/case 'scene-arrows':/.test(info) && /more: 'Arrows between the shapes'/.test(topic), 'the (i) has no topic, or leads nowhere');
	const guide = src('../GUIDE.md');
	assert(/^### Arrows between the shapes$/m.test(guide) && /\| \*\*Arrows\*\*(?:, \*\*Drawn\*\*)? \|/.test(guide), 'the Guide says nothing of the arrows');
	// The bundled examples draw them: the biosphere's two pictures of the run.
	// Its page of the spread draws none, as no picture of the spread can.
	const bio = JSON.parse(src('../examples/biosphere.json'));
	const parts = bio.app.pages.flatMap((p) => p.components).filter((p) => p.type === 'scene');
	const ran = parts.filter((p) => p.curve === 'run');
	assert(ran.length === 2 && ran.every((p) => p.arrows === 'net'), json(parts.map((p) => p.arrows)));
	assert(parts.length === 5 && parts.filter((p) => p.curve !== 'run').every((p) => p.arrows === 'none'), json(parts.map((p) => [p.curve, p.arrows])));
	const land = JSON.parse(src('../examples/landscape.json'));
	assert(land.app.pages[0].components.find((p) => p.type === 'scene').arrows === 'net');
});

test('what moves is read where the run is held, for the part that asks; the answer hands its numbers over, and a part with no run has no arrows', () => {
	const worker = src('../src/worker/sim-worker.js');
	// Asked of the engine that holds the run, where one does; brought over and read here where it
	// does not answer (`readHeld`).
	assert(/if \(msg\.type === 'scene-flows'\) \{\s+try \{\s+if \(!last \|\| last\.id !== msg\.id\) throw new Error\('The run on show is no longer held here: run it again\.'\);\s+(?:\/\/[^\n]*\s+)*const asked = \{ shapes: msg\.shapes \?\? \[\], nuclide: msg\.nuclide \?\? null \};\s+const flows = await readHeld\(last, 'scene-flows', asked, \(r\) => sceneFlows\(r, asked\)\);\s+(?:\/\/[^\n]*\s+)?const buffers = flows\.arrows\.map\(\(a\) => a\.series\.buffer\);\s+self\.postMessage\(\{ type: 'scene-flows', id: msg\.id, key: msg\.key, ok: true, flows \}, buffers\);/.test(worker),
		'the worker does not read what moves');
	assert(/self\.postMessage\(\{ type: 'scene-flows', id: msg\.id, key: msg\.key, ok: false, message: e\.message \?\? String\(e\) \}\);/.test(worker));
	const app = src('../src/ui/app.js');
	assert(/'scene-flows': \{\s+work: sceneFlows,\s+field: 'flows',\s+also: null,\s+failed: 'What moves between the shapes could not be worked out\.',/.test(app), 'what moves is not read as such');
	assert(/flows: \(shapes, nuclide, user\) => readingOf\(r, 'scene-flows', \{ shapes, nuclide: nuclide \?\? null \}, user\),/.test(app), 'a part cannot ask');
	assert(/\|\| m\.type === 'scene-flows'\n/.test(app), 'the answer is not the current run’s');
	const widgets = src('../src/ui/appwidgets.js');
	assert(/arrows: c\.arrows,/.test(widgets) && /user: c\.id,/.test(widgets), 'the part is not told to draw arrows, or who it is');
	const view = src('../src/ui/sceneview.js');
	assert(/if \(!times\) \{\s+\/\/ No run: no arrows left over from the last one\.\s+this\.readFlows\(\);\s+return;\s+\}/.test(view), 'the last run’s arrows stay');
	assert(/readFlows\(\) \{[\s\S]*?this\.flows = null;\s+this\.shown = null;\s+this\.routes = \[\];/.test(view));
	// None on a picture of when the peaks fall, which has no one time to draw them at.
	// Nor on a picture of the spread, which is of no run of what moves; nor on one set against a run kept, two runs of it.
	assert(/const mode = cfg\?\.arrows;\s+(?:\/\/[^\n]*\s+)*if \(\(mode === 'net' \|\| mode === 'each'\) && r\?\.flows && this\.times && this\.mode !== 'peak_time' && !this\.spreadOf\(\)\s+&& cfg\.against !== 'kept'\) \{/.test(view), 'one of the two ways of drawing arrows is never read');
	// A reading on its way leaves the last arrows up, and the strip says it is coming.
	assert(/const data = this\.flows\?\.data \?\? \(this\.flows\?\.pending \? before : null\);/.test(view), 'the arrows blink between two readings');
	assert(/else if \(this\.flows\?\.pending\) text = 'Working out what moves between the shapes…';/.test(view));
});
