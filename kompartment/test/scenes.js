/**
 * Scenes: a model drawn as what it stands for. The shapes as data and their
 * edits (../src/domain/scenes.js), what a view shows of each
 * (../src/domain/scenegeom.js), what a shape shows of a run
 * (../src/domain/scenevalues.js), the picture painted of it
 * (../src/ui/scenepaint.js), the Scene part of an app, and every rename in the
 * editor following into a scene.
 *
 * python/tests/test_app_parity.py holds the Python package's reading and its
 * edits against these, file for file and refusal for refusal.
 *
 *   node test/run.js "scenes"      the part the suite runs
 */

import { readFileSync } from 'node:fs';
import * as sc from '../src/domain/scenes.js';
import * as sg from '../src/domain/scenegeom.js';
import * as sv from '../src/domain/scenevalues.js';
import * as apps from '../src/domain/apps.js';
import * as ai from '../src/domain/appinputs.js';
import * as ed from '../src/domain/edit.js';
import { modelChanges } from '../src/domain/changes.js';
import { Project } from '../src/domain/project.js';
import { run, outputsOf } from '../src/sim/runner.js';
import { buildSystem } from '../src/sim/builder.js';
import * as H from '../src/ui/holdings.js';
import {
	washOf, lengthText, niceBelow, viewport, shapeAt, placeLabels, footOf, paintScene,
} from '../src/ui/scenepaint.js';
import { pictureLabel, viewCaption } from '../src/ui/sceneview.js';
import { SvgCanvas } from '../src/ui/svgcanvas.js';

/** [name, fn] for the suite. */
export const TESTS = [];
const test = (name, fn) => TESTS.push([`scenes: ${name}`, fn]);

function assert(cond, msg) {
	if (!cond) throw new Error(msg ?? 'assertion failed');
}

const json = (v) => JSON.stringify(v);
const src = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');

function close(a, b, tol, msg) {
	assert(Math.abs(a - b) <= tol, `${msg ?? 'not close'}: ${a} against ${b}`);
}

/** An edit refused, and in these words. */
function refuses(fn, sentence) {
	let said = null;
	try { fn(); } catch (e) { said = e.message; }
	assert(said === sentence, `expected the refusal ${json(sentence)}, and got ${json(said)}`);
}

/** A bundled example, as the editor holds it once opened. */
function example(file) {
	let raw = JSON.parse(src(`../examples/${file}`));
	raw = ed.migrateKeys(raw);
	ed.materialiseShorthand(raw);
	return raw;
}

/** What a model reports, from its layout. */
function outputsOfModel(raw) {
	const project = new Project(structuredClone(raw));
	return outputsOf(buildSystem(project), project);
}

/** A small model: four packages of waste, the rock each leaks into, and a soil and a total that are of no package. */
function small() {
	return {
		name: 'Small',
		simulation: { start_time: 0, end_time: 100, output_points: 20, spacing: 'linear', solver: 'ndf', rtol: 1e-8, abstol: 1e-12 },
		index_lists: [
			{ name: 'P', indices: [{ name: 'p1' }, { name: 'p2' }, { name: 'p3' }, { name: 'p4' }] },
		],
		parameters: [{ name: 'k', value: 0.05, unit: '1/year' }],
		compartments: [
			{ name: 'Waste', initial: '100', index_lists: ['P'] },
			{ name: 'Rock', initial: '0', index_lists: ['P'] },
			{ name: 'Soil', initial: '5' },
		],
		transfers: [{ name: 'Out', from: 'Waste', to: 'Rock', rate: 'k', index_lists: ['P'] }],
		expressions: [{ name: 'Total', equation: 'Soil * 2', unit: 'Bq' }],
	};
}

/** A model with one scene called `S`, and the shapes given put in it. */
function withScene(...shapes) {
	const raw = small();
	sc.addScene(raw, 'S');
	for (const [form, props] of shapes) sc.addSceneShape(raw, 'S', form, props);
	return raw;
}

const shapesOf = (raw, name = 'S') => sc.findScene(sc.readScenes(raw), name).shapes;
const shapeOf = (raw, id, name = 'S') => shapesOf(raw, name).find((s) => s.id === id);

// --- reading ------------------------------------------------------------------------

test('a scene is read for what this file defines, and nothing else', () => {
	const raw = {
		scenes: [
			{
				name: '  Vault ', extra: 1, onload: 'x',
				shapes: [
					{
						id: 'a', form: 'box', at: [1, '2', NaN], size: [2, -1, 0], turn: 0, colour: 'pink',
						series: [{ block: 'A' }, { nope: 1 }, 'x'], onload: 'x', radius: 9,
					},
					{ id: 'a', form: 'cylinder', radius: 0, height: '3', axis: 'q', turn: 400, size: [9, 9, 9] },
					{ form: 'ring', radius: 2, inner: 5 },
					{ form: 'outline', points: [[0, 0], [1, 0]] },
					{ form: 'outline', points: [[0, 0], [1, 0], [1, 'x'], [0, 1], 'p'], height: -1 },
					{ form: 'sphere' }, 'str', null, ['box'],
					{ id: 's7', form: 'box' },
				],
			},
			'not a scene', null, { name: 'Vault' }, { name: '' }, { shapes: 'x' },
		],
	};
	const before = json(raw);
	const scenes = sc.readScenes(raw);
	assert(json(raw) === before, 'reading changed the file');
	assert(json(scenes.map((s) => s.name)) === '["Vault","Vault 2","Scene 1","Scene 2"]', json(scenes.map((s) => s.name)));
	// Every number a number within reach or the form's default, a form that
	// is none read as nothing, a second 'a' and a shape without an id given
	// the next free numbers, and nothing kept that is not a key of the form.
	assert(json(scenes[0].shapes) === json([
		{ id: 'a', form: 'box', at: [1, 0, 0], size: [2, 1, 1], series: [{ block: 'A' }] },
		{ id: 's8', form: 'cylinder', at: [0, 0, 0], radius: 0.5, height: 1 },
		{ id: 's9', form: 'ring', at: [0, 0, 0], radius: 2, inner: 1, height: 1 },
		{ id: 's10', form: 'outline', at: [0, 0, 0], points: [[0, 0], [1, 0], [0, 1]], height: 1 },
		{ id: 's7', form: 'box', at: [0, 0, 0], size: [1, 1, 1] },
	]), json(scenes[0].shapes));
	assert(scenes.slice(1).every((s) => json(s.shapes) === '[]'));
	// Read again it is the same: what is read is what is stored.
	assert(json(sc.readScenes({ scenes })) === json(scenes), 'a scene read twice is not itself');
	// What is no list of scenes is none.
	for (const none of [null, undefined, {}, { scenes: 'x' }, { scenes: { name: 'S' } }, { scenes: null }]) {
		assert(json(sc.readScenes(none)) === '[]', json(none));
	}
	// The count an export writes is of what is written, read or not.
	assert(json(sc.countScenes(raw)) === '{"scenes":4,"shapes":7}', json(sc.countScenes(raw)));
	assert(json(sc.countScenes({})) === '{"scenes":0,"shapes":0}' && json(sc.countScenes({ scenes: 'x' })) === '{"scenes":0,"shapes":0}');
	assert(sc.hasScenes(raw) && !sc.hasScenes({ scenes: [{ name: 'Empty' }] }) && !sc.hasScenes({}));
	assert(sc.findScene(scenes, 'Vault 2') === scenes[1] && sc.findScene(scenes, 'nope') === null && sc.findScene(null, 'x') === null);
});

test('what a file gives out of range is held to it: turns, reach, names, and how many of each there may be', () => {
	const read = (shape) => sc.readScenes({ scenes: [{ name: 'S', shapes: [shape] }] })[0].shapes[0];
	// A turn of nothing is not written; one past a whole turn is none.
	assert(read({ form: 'box', turn: 360 }).turn === 360 && read({ form: 'box', turn: -360 }).turn === -360);
	assert(!('turn' in read({ form: 'box', turn: 0 })) && !('turn' in read({ form: 'box', turn: 361 })) && !('turn' in read({ form: 'box', turn: '90' })));
	// Nothing is further off than a scene reaches, or larger.
	assert(json(read({ form: 'box', at: [2e9, -2e9, 1e9], size: [2e9, 1e9, Infinity] })) === json({ id: 's1', form: 'box', at: [0, 0, 1e9], size: [1, 1e9, 1] }));
	// A lying cylinder says which way; a standing one says nothing.
	assert(read({ form: 'cylinder', axis: 'x' }).axis === 'x' && read({ form: 'ring', axis: 'y' }).axis === 'y' && !('axis' in read({ form: 'cylinder', axis: 'z' })));
	// A bore as wide as its ring, or wider, is half of it.
	assert(read({ form: 'ring', radius: 3, inner: 3 }).inner === 1.5 && read({ form: 'ring', radius: 3, inner: 2.5 }).inner === 2.5);
	// A colour is one of the ten.
	assert(read({ form: 'box', colour: 'teal' }).colour === 'teal' && !('colour' in read({ form: 'box', colour: 'Teal' })));
	// A name is text of sixty characters at most, counted as a person counts them.
	assert(read({ form: 'box', name: 'x'.repeat(70) }).name === 'x'.repeat(60) && !('name' in read({ form: 'box', name: 7 })));
	assert(Array.from(read({ form: 'box', name: '😀'.repeat(70) }).name).length === 60);
	const long = sc.readScenes({ scenes: [{ name: `  ${'n'.repeat(70)}  ` }] })[0].name;
	assert(long === 'n'.repeat(60), long);
	// As many scenes, shapes, points and series as there may be, and no more.
	const many = sc.readScenes({ scenes: Array.from({ length: 30 }, (_, i) => ({ name: `S${i}` })) });
	assert(many.length === sc.MAX_SCENES && many[23].name === 'S23');
	const full = sc.readScenes({ scenes: [{ name: 'S', shapes: Array.from({ length: sc.MAX_SHAPES + 5 }, () => ({ form: 'box' })) }] });
	assert(full[0].shapes.length === sc.MAX_SHAPES && full[0].shapes[4999].id === 's5000');
	const round = Array.from({ length: 500 }, (_, i) => [Math.cos(i), Math.sin(i)]);
	assert(read({ form: 'outline', points: round }).points.length === sc.MAX_POINTS);
	const shows = Array.from({ length: 40 }, (_, i) => ({ block: `B${i}` }));
	assert(read({ form: 'box', series: shows }).series.length === 32);
	// What a shape shows is named as a result of an app names it.
	assert(json(read({ form: 'box', series: [{ block: 'W', index: { P: 'p1' }, extra: 1 }, { block: 'V', index: {} }, { block: '' }, { index: { P: 'p1' } }] }).series)
		=== '[{"block":"W","index":{"P":"p1"}},{"block":"V"}]');
});

test('every shape has an id of its own in its scene, and a new one the number after the largest', () => {
	const raw = {
		scenes: [{
			name: 'S',
			shapes: [{ id: 's3', form: 'box' }, { id: 's3', form: 'box' }, { id: 'bad id!', form: 'box' }, { form: 'box' }, { id: 'mine', form: 'box' }],
		}],
	};
	assert(json(shapesOf(raw).map((s) => s.id)) === '["s3","s4","s5","s6","mine"]', json(shapesOf(raw).map((s) => s.id)));
	assert(sc.addSceneShape(raw, 'S', 'box') === 's7');
	// An id is never used twice in a scene's life as long as the largest stands.
	assert(sc.removeSceneShapes(raw, 'S', ['s5']) === 1 && sc.addSceneShape(raw, 'S', 'cylinder') === 's8');
	assert(json(shapesOf(raw).map((s) => s.id)) === '["s3","s4","s6","mine","s7","s8"]');
	// Two scenes number their shapes apart.
	sc.addScene(raw, 'T');
	assert(sc.addSceneShape(raw, 'T', 'box') === 's1');
});

// --- scenes, edited ---------------------------------------------------------------------

test('scenes are added, renamed, copied and removed, and a rename follows into the parts that show one', () => {
	const raw = small();
	assert(sc.addScene(raw) === 'Scene 1' && sc.addScene(raw) === 'Scene 2' && sc.addScene(raw, '  Vault ') === 'Vault');
	refuses(() => sc.addScene(raw, 'Vault'), "There is already a scene called 'Vault'.");
	refuses(() => sc.addScene(raw, ' Vault  '), "There is already a scene called 'Vault'.");
	// What is no name is none, and the scene is numbered.
	assert(sc.addScene(raw, 42) === 'Scene 3' && sc.addScene(raw, '   ') === 'Scene 4');

	// Two parts show it, one of them inside a panel.
	const part = apps.addComponent(raw, 0, 'scene', { props: { scene: 'Vault' } });
	const panel = apps.addComponent(raw, 0, 'panel', { props: { title: 'Pictures' } });
	const inside = apps.addComponent(raw, { page: 0, parent: panel, slot: 0 }, 'scene', { props: { scene: 'Vault', view: 'front' } });
	const other = apps.addComponent(raw, 0, 'scene', { props: { scene: 'Scene 1' } });
	const sceneOf = (id) => apps.findComponent(apps.readApp(raw), id).component.scene;
	assert(sc.renameScene(raw, 'Vault', ' The rock ') === 'The rock');
	assert(sceneOf(part) === 'The rock' && sceneOf(inside) === 'The rock' && sceneOf(other) === 'Scene 1',
		json([sceneOf(part), sceneOf(inside), sceneOf(other)]));
	assert(sc.renameScene(raw, 'The rock', 'The rock') === 'The rock');
	refuses(() => sc.renameScene(raw, 'The rock', '  '), 'A scene needs a name.');
	refuses(() => sc.renameScene(raw, 'The rock', 'Scene 1'), "There is already a scene called 'Scene 1'.");
	refuses(() => sc.renameScene(raw, 'Vault', 'x'), "There is no scene called 'Vault'.");

	// A copy has the shapes, stands after what it copies, and is its own.
	sc.addSceneShape(raw, 'The rock', 'box', { name: 'b', series: [{ block: 'Rock' }] });
	assert(sc.duplicateScene(raw, 'The rock') === 'The rock copy' && sc.duplicateScene(raw, 'The rock') === 'The rock copy 2');
	assert(json(sc.readScenes(raw).map((s) => s.name)) === json(['Scene 1', 'Scene 2', 'The rock', 'The rock copy 2', 'The rock copy', 'Scene 3', 'Scene 4']),
		json(sc.readScenes(raw).map((s) => s.name)));
	assert(json(shapesOf(raw, 'The rock copy')) === json(shapesOf(raw, 'The rock')));
	sc.updateSceneShape(raw, 'The rock copy', 's1', { name: 'changed', series: [] });
	assert(shapeOf(raw, 's1', 'The rock').name === 'b' && shapeOf(raw, 's1', 'The rock').series.length === 1, 'a copy shares its shapes');
	refuses(() => sc.duplicateScene(raw, 'nope'), "There is no scene called 'nope'.");
	// A long name is cut to leave room for the word.
	sc.addScene(raw, 'n'.repeat(60));
	assert(sc.duplicateScene(raw, 'n'.repeat(60)) === `${'n'.repeat(54)} copy`);

	// A scene taken off leaves the part that showed it saying so, and the
	// last one taken off takes the key off the file.
	assert(sc.removeScene(raw, 'The rock') === true);
	assert(ai.componentProblem(raw, apps.findComponent(apps.readApp(raw), part).component, null) === "There is no scene called 'The rock'.");
	refuses(() => sc.removeScene(raw, 'The rock'), "There is no scene called 'The rock'.");
	for (const s of sc.readScenes(raw)) sc.removeScene(raw, s.name);
	assert(!('scenes' in raw), 'a model with no scene keeps the key');
});

test('a model holds so many scenes and a scene so many shapes, and an edit past that is refused', () => {
	const raw = {};
	for (let i = 0; i < sc.MAX_SCENES; i++) sc.addScene(raw);
	refuses(() => sc.addScene(raw), 'A model holds at most 24 scenes.');
	refuses(() => sc.duplicateScene(raw, 'Scene 1'), 'A model holds at most 24 scenes.');
	const full = { scenes: [{ name: 'S', shapes: Array.from({ length: sc.MAX_SHAPES - 1 }, () => ({ form: 'box' })) }] };
	assert(sc.addSceneShape(full, 'S', 'box') === 's5000');
	refuses(() => sc.addSceneShape(full, 'S', 'box'), 'A scene holds at most 5000 shapes.');
	refuses(() => sc.duplicateSceneShapes(full, 'S', ['s1']), 'A scene holds at most 5000 shapes.');
	refuses(() => sc.repeatSceneShape(full, 'S', 's1', { count: 2, step: [1, 0, 0] }), 'A scene holds at most 5000 shapes.');
	assert(shapesOf(full).length === sc.MAX_SHAPES);
});

// --- shapes, edited ---------------------------------------------------------------------

test('a shape is added as its form’s default at the origin, with what is given of it', () => {
	const raw = withScene();
	assert(sc.addSceneShape(raw, 'S', 'box') === 's1' && sc.addSceneShape(raw, 'S', 'cylinder') === 's2'
		&& sc.addSceneShape(raw, 'S', 'ring') === 's3');
	assert(json(shapesOf(raw)) === json([
		{ id: 's1', form: 'box', at: [0, 0, 0], size: [1, 1, 1] },
		{ id: 's2', form: 'cylinder', at: [0, 0, 0], radius: 0.5, height: 1 },
		{ id: 's3', form: 'ring', at: [0, 0, 0], radius: 0.5, inner: 0.25, height: 1 },
	]), json(shapesOf(raw)));
	// A ring given its radius alone has a bore of half of it.
	sc.addSceneShape(raw, 'S', 'ring', { radius: 3 });
	assert(shapeOf(raw, 's4').inner === 1.5);
	// Everything a form has, in the order a file holds it.
	sc.addSceneShape(raw, 'S', 'cylinder', {
		series: [{ block: 'Waste', index: { P: 'p2' } }, { block: 'Rock' }], colour: 'amber', turn: 30, axis: 'y',
		height: 12, radius: 2, at: [1.5, -2, -55], name: 'Tunnel',
	});
	assert(json(shapeOf(raw, 's5')) === json({
		id: 's5', name: 'Tunnel', form: 'cylinder', at: [1.5, -2, -55], radius: 2, height: 12, axis: 'y', turn: 30, colour: 'amber',
		series: [{ block: 'Waste', index: { P: 'p2' } }, { block: 'Rock' }],
	}), json(shapeOf(raw, 's5')));
	sc.addSceneShape(raw, 'S', 'outline', { points: [[0, 0], [4, 0], [4, 3]], height: 2 });
	assert(json(shapeOf(raw, 's6')) === json({ id: 's6', form: 'outline', at: [0, 0, 0], points: [[0, 0], [4, 0], [4, 3]], height: 2 }));
	// An outline has no default: it is its points.
	refuses(() => sc.addSceneShape(raw, 'S', 'outline'), 'An outline needs its points: three or more, each an east and a north in metres.');
	refuses(() => sc.addSceneShape(raw, 'S', 'sphere'), "There is no form called 'sphere'.");
	refuses(() => sc.addSceneShape(raw, 'S', 'constructor'), "There is no form called 'constructor'.");
	refuses(() => sc.addSceneShape(raw, 'nope', 'box'), "There is no scene called 'nope'.");
	assert(shapesOf(raw).length === 6, 'a refused shape was added');
});

test('an edit is refused what a reading would put right, in a sentence that says what a shape takes', () => {
	const raw = withScene(['box'], ['cylinder'], ['ring', { radius: 3 }], ['outline', { points: [[0, 0], [1, 0], [0, 1]] }]);
	const before = json(raw.scenes);
	const add = (form, props) => () => sc.addSceneShape(raw, 'S', form, props);
	const set = (id, patch) => () => sc.updateSceneShape(raw, 'S', id, patch);
	const colours = 'slate, blue, teal, green, olive, amber, orange, red, purple, brown';
	const cases = [
		[add('box', { radius: 1 }), "A box has no 'radius'."],
		[add('cylinder', { size: [1, 1, 1] }), "A cylinder has no 'size'."],
		[add('cylinder', { inner: 0.1 }), "A cylinder has no 'inner'."],
		[add('outline', { axis: 'x', points: [[0, 0], [1, 0], [0, 1]] }), "An outline has no 'axis'."],
		[set('s1', { form: 'ring' }), "A box has no 'form'."],
		[set('s1', { id: 'other' }), "A box has no 'id'."],
		[set('s3', { nope: 1 }), "A ring has no 'nope'."],
		[add('box', { name: 3 }), "A shape's name is text."],
		[add('box', { at: [1, 2] }), "A shape's place is three numbers: east, north and up, in metres."],
		[add('box', { at: [1, 2, '3'] }), "A shape's place is three numbers: east, north and up, in metres."],
		[add('box', { at: [1, 2, 2e9] }), "A shape's place is three numbers: east, north and up, in metres."],
		[add('box', { at: 'here' }), "A shape's place is three numbers: east, north and up, in metres."],
		[add('box', { size: [1, 0, 1] }), "A box's size is three numbers above zero: east, north and up, in metres."],
		[set('s1', { size: [1, 1] }), "A box's size is three numbers above zero: east, north and up, in metres."],
		[add('cylinder', { radius: 0 }), 'A radius has to be above zero.'],
		[set('s2', { radius: -1 }), 'A radius has to be above zero.'],
		[set('s2', { radius: NaN }), 'A radius has to be above zero.'],
		[add('ring', { inner: 1 }), "A ring's bore has to be above zero and narrower than the ring."],
		[add('ring', { radius: 2, inner: 2 }), "A ring's bore has to be above zero and narrower than the ring."],
		[set('s3', { inner: 0 }), "A ring's bore has to be above zero and narrower than the ring."],
		[set('s3', { inner: 3 }), "A ring's bore has to be above zero and narrower than the ring."],
		// A ring made narrower than its bore is refused too: the bore is not moved for it.
		[set('s3', { radius: 1 }), "A ring's bore has to be above zero and narrower than the ring."],
		[add('cylinder', { height: 0 }), 'A height has to be above zero.'],
		[set('s4', { height: -2 }), 'A height has to be above zero.'],
		[set('s2', { axis: 'w' }), 'A shape lies along x or y, or stands on z.'],
		[add('outline', { points: [[0, 0], [1, 1]] }), 'An outline is three points or more, and 400 at most, each an east and a north in metres.'],
		[set('s4', { points: [[0, 0], [1, 1], [2, 'x']] }), 'An outline is three points or more, and 400 at most, each an east and a north in metres.'],
		[set('s4', { points: [[0, 0], [1, 1], [2, 0, 0]] }), 'An outline is three points or more, and 400 at most, each an east and a north in metres.'],
		[set('s4', { points: Array.from({ length: 401 }, (_, i) => [i, i * i]) }), 'An outline is three points or more, and 400 at most, each an east and a north in metres.'],
		[set('s1', { turn: 361 }), 'A turn is in degrees, from -360 to 360.'],
		[set('s1', { turn: '90' }), 'A turn is in degrees, from -360 to 360.'],
		[set('s1', { colour: 'pink' }), `'pink' is not a colour a shape can be (${colours}).`],
		[set('s1', { series: [{ nope: 1 }] }), 'What a shape shows is a list of at most 32 series, each {block} or {block, index}.'],
		[set('s1', { series: 'Rock' }), 'What a shape shows is a list of at most 32 series, each {block} or {block, index}.'],
		[set('s1', { series: Array.from({ length: 33 }, () => ({ block: 'Rock' })) }), 'What a shape shows is a list of at most 32 series, each {block} or {block, index}.'],
		[set('nope', { name: 'x' }), "'S' has no shape 'nope'."],
		[() => sc.updateSceneShape(raw, 'T', 's1', {}), "There is no scene called 'T'."],
	];
	for (const [fn, sentence] of cases) refuses(fn, sentence);
	assert(json(raw.scenes) === before, 'a refused edit changed the scene');
});

test('a shape’s settings are changed one or several at a time, and one put back to its default leaves the file', () => {
	const raw = withScene(
		['cylinder', { name: 'Pipe', axis: 'x', turn: 45, colour: 'red', series: [{ block: 'Rock' }] }],
		['ring', { radius: 3 }],
	);
	assert(sc.updateSceneShape(raw, 'S', 's1', { at: [1, 2, 3], radius: 2 }) === true);
	assert(json(shapeOf(raw, 's1')) === json({
		id: 's1', name: 'Pipe', form: 'cylinder', at: [1, 2, 3], radius: 2, height: 1, axis: 'x', turn: 45, colour: 'red', series: [{ block: 'Rock' }],
	}), json(shapeOf(raw, 's1')));
	sc.updateSceneShape(raw, 'S', 's1', { name: '', axis: 'z', turn: 0, colour: '', series: [] });
	assert(json(shapeOf(raw, 's1')) === json({ id: 's1', form: 'cylinder', at: [1, 2, 3], radius: 2, height: 1 }), json(shapeOf(raw, 's1')));
	sc.updateSceneShape(raw, 'S', 's1', { colour: 'blue' });
	sc.updateSceneShape(raw, 'S', 's1', { colour: null });
	assert(!('colour' in shapeOf(raw, 's1')));
	// A ring's radius and its bore are set together, or the bore first.
	sc.updateSceneShape(raw, 'S', 's2', { radius: 1, inner: 0.4 });
	assert(shapeOf(raw, 's2').radius === 1 && shapeOf(raw, 's2').inner === 0.4);
	sc.updateSceneShape(raw, 'S', 's2', { radius: 5 });
	assert(shapeOf(raw, 's2').radius === 5 && shapeOf(raw, 's2').inner === 0.4);
	// Nothing given is nothing changed.
	const before = json(raw.scenes);
	sc.updateSceneShape(raw, 'S', 's2', {});
	sc.updateSceneShape(raw, 'S', 's2', null);
	assert(json(raw.scenes) === before);
});

test('a box, a cylinder and a ring are made of one another as near their size as the form has; an outline stays one', () => {
	const raw = withScene(
		['box', { name: 'B', at: [1, 2, 3], size: [4, 2, 3], turn: 10, colour: 'teal', series: [{ block: 'Rock' }] }],
		['cylinder', { radius: 1, height: 10, axis: 'x' }],
		['cylinder', { radius: 1, height: 10, axis: 'y' }],
		['cylinder', { radius: 1.5, height: 3 }],
		['outline', { points: [[0, 0], [1, 0], [0, 1]] }],
	);
	// A cylinder as wide as the box's narrower side and as high, with its
	// place, its name, its turn, its colour and what it shows.
	assert(sc.reformSceneShape(raw, 'S', 's1', 'cylinder') === true);
	assert(json(shapeOf(raw, 's1')) === json({
		id: 's1', name: 'B', form: 'cylinder', at: [1, 2, 3], radius: 1, height: 3, turn: 10, colour: 'teal', series: [{ block: 'Rock' }],
	}), json(shapeOf(raw, 's1')));
	// A ring of it, with a bore of half.
	sc.reformSceneShape(raw, 'S', 's1', 'ring');
	assert(shapeOf(raw, 's1').form === 'ring' && shapeOf(raw, 's1').inner === 0.5 && shapeOf(raw, 's1').radius === 1);
	// And the box round it again.
	sc.reformSceneShape(raw, 'S', 's1', 'box');
	assert(json(shapeOf(raw, 's1').size) === '[2,2,3]' && !('radius' in shapeOf(raw, 's1')) && !('inner' in shapeOf(raw, 's1')));
	// A lying cylinder is a box as long as it, the way it lies.
	sc.reformSceneShape(raw, 'S', 's2', 'box');
	sc.reformSceneShape(raw, 'S', 's3', 'box');
	assert(json(shapeOf(raw, 's2').size) === '[10,2,2]' && json(shapeOf(raw, 's3').size) === '[2,10,2]');
	// A ring of a lying cylinder lies as it did.
	sc.reformSceneShape(raw, 'S', 's4', 'ring');
	sc.updateSceneShape(raw, 'S', 's4', { axis: 'x' });
	sc.reformSceneShape(raw, 'S', 's4', 'cylinder');
	assert(shapeOf(raw, 's4').axis === 'x' && shapeOf(raw, 's4').radius === 1.5 && !('inner' in shapeOf(raw, 's4')));
	// What it is already, it stays, and that is no change.
	assert(sc.reformSceneShape(raw, 'S', 's4', 'cylinder') === false);
	refuses(() => sc.reformSceneShape(raw, 'S', 's5', 'box'), 'An outline is drawn, not sized: it stays an outline.');
	refuses(() => sc.reformSceneShape(raw, 'S', 's1', 'outline'), 'A shape can be made a box, a cylinder or a ring.');
	refuses(() => sc.reformSceneShape(raw, 'S', 's1', 'sphere'), 'A shape can be made a box, a cylinder or a ring.');
	refuses(() => sc.reformSceneShape(raw, 'S', 's9', 'box'), "'S' has no shape 's9'.");
});

test('shapes are moved, copied and taken off, on a whole micrometre and within reach', () => {
	const raw = withScene(['box', { name: 'a' }], ['cylinder', { name: 'b', at: [10, 0, 0] }], ['box', { name: 'c', at: [6e8, 0, 0] }]);
	// A tenth and two tenths are three tenths.
	assert(sc.moveSceneShapes(raw, 'S', ['s1', 'nope'], [0.1, 0.2, -0.3]) === 1);
	assert(sc.moveSceneShapes(raw, 'S', ['s1'], [0.2, 0.1, 0.3]) === 1);
	assert(json(shapeOf(raw, 's1').at) === '[0.3,0.3,0]', json(shapeOf(raw, 's1').at));
	// Less than a micrometre is no move, and nothing is left at minus zero.
	sc.moveSceneShapes(raw, 'S', ['s2'], [-4e-7, 1e-7, -1e-7]);
	assert(json(shapeOf(raw, 's2').at) === '[10,0,0]' && Object.is(shapeOf(raw, 's2').at[2], 0), json(shapeOf(raw, 's2').at));
	sc.moveSceneShapes(raw, 'S', ['s1', 's2'], [1, 1, 1]);
	assert(json(shapeOf(raw, 's1').at) === '[1.3,1.3,1]' && json(shapeOf(raw, 's2').at) === '[11,1,1]');
	// No further than a scene reaches, and nothing is moved where one of them would be.
	const before = json(raw.scenes);
	refuses(() => sc.moveSceneShapes(raw, 'S', ['s1', 's3'], [6e8, 0, 0]), 'That is further than a scene reaches.');
	refuses(() => sc.duplicateSceneShapes(raw, 'S', ['s3'], [6e8, 0, 0]), 'That is further than a scene reaches.');
	refuses(() => sc.moveSceneShapes(raw, 'S', ['s1'], [1, 2]), 'A move is three numbers: east, north and up, in metres.');
	refuses(() => sc.moveSceneShapes(raw, 'S', ['s1'], [1, 2, '3']), 'A move is three numbers: east, north and up, in metres.');
	refuses(() => sc.duplicateSceneShapes(raw, 'S', ['s1'], 'east'), 'A move is three numbers: east, north and up, in metres.');
	assert(json(raw.scenes) === before, 'a refused move moved something');

	// Copies go after everything, in the order of what they copy, each so far off.
	assert(json(sc.duplicateSceneShapes(raw, 'S', ['s2', 's1'], [5, 0, 0.125])) === '["s4","s5"]');
	assert(json(shapesOf(raw).map((s) => `${s.id}:${s.name}@${s.at}`)) === json([
		's1:a@1.3,1.3,1', 's2:b@11,1,1', 's3:c@600000000,0,0', 's4:a@6.3,1.3,1.125', 's5:b@16,1,1.125',
	]), json(shapesOf(raw).map((s) => `${s.id}:${s.name}@${s.at}`)));
	assert(json(sc.duplicateSceneShapes(raw, 'S', ['s1'])) === '["s6"]' && json(shapeOf(raw, 's6').at) === json(shapeOf(raw, 's1').at));
	// A copy is its own: what it shows is not what the first holds.
	sc.updateSceneShape(raw, 'S', 's1', { series: [{ block: 'Waste', index: { P: 'p1' } }] });
	const [copy] = sc.duplicateSceneShapes(raw, 'S', ['s1']);
	sc.updateSceneShape(raw, 'S', copy, { series: [{ block: 'Waste', index: { P: 'p2' } }] });
	assert(shapeOf(raw, 's1').series[0].index.P === 'p1');

	assert(sc.removeSceneShapes(raw, 'S', ['s4', 's5', 'nope']) === 2 && sc.removeSceneShapes(raw, 'S', []) === 0);
	assert(json(shapesOf(raw).map((s) => s.id)) === json(['s1', 's2', 's3', 's6', copy]));
	refuses(() => sc.removeSceneShapes(raw, 'nope', ['s1']), "There is no scene called 'nope'.");
});

test('a row of a shape: so many, each a step on, and along an index list each showing the next index', () => {
	const raw = withScene(
		['box', { name: 'a', at: [0, 0, -50], size: [2, 2, 2] }],
		['cylinder', { at: [100, 0, 0], series: [{ block: 'Waste', index: { P: 'p2' } }, { block: 'Rock' }] }],
	);
	// Four in all: three made, after the first, each 6.1 m north of the one before.
	assert(json(sc.repeatSceneShape(raw, 'S', 's1', { count: 4, step: [0, 6.1, 0] })) === '["s3","s4","s5"]');
	assert(json(shapesOf(raw).map((s) => `${s.id}@${s.at}`)) === json(['s1@0,0,-50', 's3@0,6.1,-50', 's4@0,12.2,-50', 's5@0,18.3,-50', 's2@100,0,0']),
		json(shapesOf(raw).map((s) => `${s.id}@${s.at}`)));
	assert(shapesOf(raw).slice(1, 4).every((s) => s.name === 'a' && json(s.size) === '[2,2,2]'));
	// Along the packages: from p2 there are two more, however many were asked
	// for, and what is not of the list is shown by every one of them.
	assert(json(sc.repeatSceneShape(raw, 'S', 's2', { count: 10, step: [3, 0, 0], along: 'P' })) === '["s6","s7"]');
	const row = shapesOf(raw).slice(4);
	assert(json(row.map((s) => [s.id, s.at[0], s.series[0].index.P, s.series[1].block])) === json([
		['s2', 100, 'p2', 'Rock'], ['s6', 103, 'p3', 'Rock'], ['s7', 106, 'p4', 'Rock'],
	]), json(row));
	// At the end of the list there is nothing to step on to, and that is a row of one.
	assert(json(sc.repeatSceneShape(raw, 'S', 's7', { count: 3, step: [3, 0, 0], along: 'P' })) === '[]');
	const before = json(raw.scenes);
	refuses(() => sc.repeatSceneShape(raw, 'S', 's1', { count: 1, step: [1, 0, 0] }), 'A row is of two shapes or more, and 5000 at most.');
	refuses(() => sc.repeatSceneShape(raw, 'S', 's1', { count: 2.5, step: [1, 0, 0] }), 'A row is of two shapes or more, and 5000 at most.');
	refuses(() => sc.repeatSceneShape(raw, 'S', 's1', { count: 5001, step: [1, 0, 0] }), 'A row is of two shapes or more, and 5000 at most.');
	refuses(() => sc.repeatSceneShape(raw, 'S', 's1', null), 'A row is of two shapes or more, and 5000 at most.');
	refuses(() => sc.repeatSceneShape(raw, 'S', 's1', { count: 3, step: [1, 0] }), 'A move is three numbers: east, north and up, in metres.');
	refuses(() => sc.repeatSceneShape(raw, 'S', 's1', { count: 3, step: [1, 0, 0], along: 'Nope' }), "The model has no index list called 'Nope'.");
	// A shape that names no index of the list has nowhere to step on from.
	refuses(() => sc.repeatSceneShape(raw, 'S', 's1', { count: 3, step: [1, 0, 0], along: 'P' }),
		"Choose which of 'P' the shape shows first: the row steps on from it.");
	refuses(() => sc.repeatSceneShape(raw, 'S', 's9', { count: 3, step: [1, 0, 0] }), "'S' has no shape 's9'.");
	refuses(() => sc.repeatSceneShape(raw, 'S', 's1', { count: 3, step: [6e8, 0, 0] }), 'That is further than a scene reaches.');
	assert(json(raw.scenes) === before, 'a refused row made something');
});

// --- a scene as a table -----------------------------------------------------------------

test('a scene is written as a table a spreadsheet takes, and read back as the scene it was', () => {
	const raw = withScene(
		['box', { name: 'Rock', at: [0, 0, -60], size: [20, 160.5, 12], turn: 30, colour: 'slate' }],
		['cylinder', { at: [1.5, -2, -55], radius: 0.525, height: 4.8, series: [{ block: 'Waste', index: { P: 'p1' } }, { block: 'Rock' }] }],
		['cylinder', { name: 'Tunnel', radius: 2, height: 30, axis: 'y' }],
		['ring', { radius: 0.9, inner: 0.525, height: 5, colour: 'amber', series: [{ block: 'Total' }] }],
		['outline', { at: [100, 50, 0], height: 2.5, points: [[-10, -5], [12.25, -4], [9, 8], [-7, 6.5]], hollow: true, series: [{ block: 'A;B', index: { 'L=1': 'x, y' } }] }],
	);
	const scene = sc.findScene(sc.readScenes(raw), 'S');
	const table = sc.sceneTable(scene);
	const rows = table.split('\n');
	assert(rows[0] === 'name\tform\tx\ty\tz\tdx\tdy\tdz\tradius\tinner\theight\taxis\tturn\tpoints\tcolour\thollow\tshows' && rows[0] === sc.TABLE_COLUMNS.join('\t'));
	assert(rows.length === 7 && rows[6] === '' && rows.slice(0, 6).every((r) => r.split('\t').length === 17), 'one row a shape, each of every column');
	assert(rows[1] === 'Rock\tbox\t0\t0\t-60\t20\t160.5\t12\t\t\t\t\t30\t\tslate\t\t', json(rows[1]));
	assert(rows[2] === '\tcylinder\t1.5\t-2\t-55\t\t\t\t0.525\t\t4.8\t\t\t\t\t\tWaste [P=p1]; Rock', json(rows[2]));
	assert(rows[3] === 'Tunnel\tcylinder\t0\t0\t0\t\t\t\t2\t\t30\ty\t\t\t\t\t', json(rows[3]));
	assert(rows[4] === '\tring\t0\t0\t0\t\t\t\t0.9\t0.525\t5\t\t\t\tamber\t\tTotal', json(rows[4]));
	// A name with the cell's own punctuation in it is written as the file writes it; a hollow shape is yes.
	assert(rows[5] === '\toutline\t100\t50\t0\t\t\t\t\t\t2.5\t\t\t-10 -5; 12.25 -4; 9 8; -7 6.5\t\tyes\t[{"block":"A;B","index":{"L=1":"x, y"}}]', json(rows[5]));
	const back = sc.readSceneTable(table);
	assert(json(back.problems) === '[]' && json(back.shapes) === json(scene.shapes), json(back));
	// And an empty scene is a table of its column names.
	assert(sc.sceneTable({ name: 'E', shapes: [] }) === `${sc.TABLE_COLUMNS.join('\t')}\n` && sc.sceneTable(null) === `${sc.TABLE_COLUMNS.join('\t')}\n`);
	assert(json(sc.readSceneTable(sc.sceneTable(null))) === '{"shapes":[],"problems":[]}');
});

test('a table is read as people fill one in: columns in any order, a decimal comma, a quoted cell, a blank row', () => {
	const table = [
		'',
		'Shows\tFORM\tz\tx\ty\tdx\tradius\theight\tname\tinner\tpoints\tturn\taxis\tcolour',
		'Waste [P=p1]\tBox\t−60\t1,5\t1 000,5\t2,5\t\t\t"Rock ""A"""\t\t\t\t\t',
		'\t\t\t\t\t\t\t\t\t\t\t\t\t',
		'  Waste [ P = p2 ] ;Rock\tCYLINDER\t\t\t\t\t0,5\t4\t\t\t\t90\tX\tAmber',
		'{"block":"Total"}\tring\t0\t0\t0\t\t2\t1e1\t\t.5\t\t\t\t',
		'\toutline\t0\t0\t0\t\t\t2\tLake\t\t0 0; 4,5 0 ;4,5 3;\t\t\t',
		'',
	].join('\r\n');
	const { shapes, problems } = sc.readSceneTable(table);
	assert(json(problems) === '[]', json(problems));
	assert(json(shapes) === json([
		{ id: 's1', name: 'Rock "A"', form: 'box', at: [1.5, 1000.5, -60], size: [2.5, 1, 1], series: [{ block: 'Waste', index: { P: 'p1' } }] },
		{ id: 's2', form: 'cylinder', at: [0, 0, 0], radius: 0.5, height: 4, axis: 'x', turn: 90, colour: 'amber', series: [{ block: 'Waste', index: { P: 'p2' } }, { block: 'Rock' }] },
		{ id: 's3', form: 'ring', at: [0, 0, 0], radius: 2, inner: 0.5, height: 10, series: [{ block: 'Total' }] },
		{ id: 's4', name: 'Lake', form: 'outline', at: [0, 0, 0], points: [[0, 0], [4.5, 0], [4.5, 3]], height: 2 },
	]), json(shapes));
	// The form alone is a shape: its default, at the origin.
	assert(json(sc.readSceneTable('form\nbox\ncylinder\n').shapes) === json([
		{ id: 's1', form: 'box', at: [0, 0, 0], size: [1, 1, 1] }, { id: 's2', form: 'cylinder', at: [0, 0, 0], radius: 0.5, height: 1 },
	]));
	assert(json(sc.readSceneTable('')) === '{"shapes":[],"problems":[]}' && json(sc.readSceneTable(' \n\t\n')) === '{"shapes":[],"problems":[]}');
});

test('what is wrong with a table is said row by row, and a table with anything wrong changes nothing', () => {
	const table = [
		'name\tform\tx\tradius\tinner\tpoints\tshows\tcolor',
		'a\tsphere\t0\t\t\t\t\t',
		'b\tbox\tabc\t\t\t\t\t',
		'c\tcylinder\t0\t-1\t\t\t\t',
		'd\tring\t0\t1\t2\t\t\t',
		'e\toutline\t0\t\t\t0 0; 1 1\t\t',
		'f\toutline\t0\t\t\t0 0; 1; 2 2\t\t',
		'g\tbox\t0\t\t\t\tWaste [P]\t',
		'h\tbox\t0\t\t\t\t[not json\t',
		'i\tbox\t1\t\t\t\tRock\t',
		'j\t\t1\t\t\t\t\t',
	].join('\n');
	const { shapes, problems } = sc.readSceneTable(table);
	assert(json(problems) === json([
		"There is no column called 'color'.",
		"Row 2: 'sphere' is not a form (box, cylinder, ring, outline).",
		"Row 3: 'abc' in 'x' is not a number.",
		'Row 4: A radius has to be above zero.',
		"Row 5: A ring's bore has to be above zero and narrower than the ring.",
		'Row 6: An outline is three points or more, and 400 at most, each an east and a north in metres.',
		"Row 7: '1' in 'points' is not an east and a north.",
		"Row 8: 'P' is not a list and an index, as 'List=index'.",
		"Row 9: '[not json' is not what a shape shows.",
		'Row 11: No form is given (box, cylinder, ring, outline).',
	]), json(problems));
	// The one row that reads is read, for whoever asks; but nothing is set.
	assert(json(shapes) === json([{ id: 's1', name: 'i', form: 'box', at: [1, 0, 0], size: [1, 1, 1], series: [{ block: 'Rock' }] }]));
	const raw = withScene(['box', { name: 'kept' }]);
	const before = json(raw.scenes);
	const said = sc.setSceneTable(raw, 'S', table);
	assert(!said.ok && said.count === 0 && json(said.problems) === json(problems) && json(raw.scenes) === before);
	// Without the column that says what a row is, there is nothing to read.
	const lost = sc.readSceneTable('name\tx\ny\t1\n');
	assert(lost.shapes.length === 0 && lost.problems.length === 1
		&& lost.problems[0] === `The first row names the columns, and one of them is 'form': ${sc.TABLE_COLUMNS.join(', ')}.`, json(lost));
	// A table that reads becomes the scene: every shape of it, numbered from one.
	const good = sc.setSceneTable(raw, 'S', 'form\tname\tx\nbox\tone\t1\ncylinder\ttwo\t2\n');
	assert(good.ok && good.count === 2 && json(good.problems) === '[]', json(good));
	assert(json(shapesOf(raw).map((s) => [s.id, s.name, s.form, s.at[0]])) === '[["s1","one","box",1],["s2","two","cylinder",2]]');
	// An empty table empties the scene, which stays.
	assert(sc.setSceneTable(raw, 'S', sc.TABLE_COLUMNS.join('\t')).ok && json(shapesOf(raw)) === '[]');
	refuses(() => sc.setSceneTable(raw, 'nope', 'form\nbox\n'), "There is no scene called 'nope'.");
	// More rows than a scene holds are said, once.
	const rows = ['form', ...Array.from({ length: sc.MAX_SHAPES + 2 }, () => 'box')].join('\n');
	const over = sc.readSceneTable(rows);
	assert(over.shapes.length === sc.MAX_SHAPES && json(over.problems) === json([`Row ${sc.MAX_SHAPES + 2}: a scene holds at most 5000 shapes.`]), json(over.problems));
});

// --- the geometry -----------------------------------------------------------------------

/** Whether two rings are the same points, to a tolerance. */
function ringNear(ring, want, tol = 1e-9) {
	return ring.length === want.length && ring.every((p, i) => Math.abs(p[0] - want[i][0]) <= tol && Math.abs(p[1] - want[i][1]) <= tol);
}

const rect = (h0, v0, h1, v1) => [[h0, v0], [h1, v0], [h1, v1], [h0, v1]];

/** The area of a circle as it is written: a polygon of so many sides. */
const polygonCircle = (r) => (sg.CIRCLE_SIDES / 2) * Math.sin((2 * Math.PI) / sg.CIRCLE_SIDES) * r * r;

test('a shape as a solid: its volume by its form’s own numbers, and nothing for what is no solid', () => {
	close(sg.volumeOf({ form: 'box', at: [0, 0, 0], size: [2, 3, 4] }), 24, 1e-12);
	close(sg.volumeOf({ form: 'box', at: [5, 5, 5], size: [2, 3, 4], turn: 37 }), 24, 1e-9, 'a turned box');
	close(sg.volumeOf({ form: 'cylinder', at: [0, 0, 0], radius: 1, height: 2 }), 2 * Math.PI, 1e-12);
	close(sg.volumeOf({ form: 'ring', at: [0, 0, 0], radius: 2, inner: 1, height: 3 }), 9 * Math.PI, 1e-12);
	// Lying, it is as long as it was high.
	close(sg.volumeOf({ form: 'cylinder', at: [0, 0, 0], radius: 1, height: 10, axis: 'x' }), 10 * Math.PI, 1e-12);
	close(sg.volumeOf({ form: 'ring', at: [0, 0, 0], radius: 2, inner: 1, height: 10, axis: 'y', turn: 20 }), 30 * Math.PI, 1e-12);
	// An outline: an L of six square metres, two high, whichever way round it is drawn.
	const ell = [[0, 0], [4, 0], [4, 1], [1, 1], [1, 3], [0, 3]];
	close(sg.volumeOf({ form: 'outline', at: [7, 7, 7], points: ell, height: 2 }), 12, 1e-12);
	close(sg.volumeOf({ form: 'outline', at: [0, 0, 0], points: [...ell].reverse(), height: 2, turn: 45 }), 12, 1e-9);
	for (const none of [
		{ form: 'box', at: [0, 0, 0] }, { form: 'box', at: [0, 0, 0], size: [1, 0, 1] }, { form: 'cylinder', at: [0, 0, 0], radius: 1 },
		{ form: 'ring', at: [0, 0, 0], radius: 1, inner: 1, height: 1 }, { form: 'outline', at: [0, 0, 0], points: [[0, 0], [1, 1]], height: 1 },
		{ form: 'sphere', at: [0, 0, 0] },
	]) {
		assert(sg.solidOf(none) === null && Number.isNaN(sg.volumeOf(none)) && sg.outlineOf(none, 'plan') === null, json(none));
	}
	// A place is the centre in plan and the level of the underside: a lying
	// cylinder rests on its level, with its axis a radius above it.
	const pipe = sg.solidOf({ form: 'cylinder', at: [3, 4, -10], radius: 2, height: 8, axis: 'x' });
	assert(!pipe.upright && pipe.zc === -8 && pipe.half === 4 && json(pipe.c) === '[3,4]' && json(pipe.u) === '[1,0]' && pipe.ri === 0, json(pipe));
	const stood = sg.solidOf({ form: 'cylinder', at: [3, 4, -10], radius: 2, height: 8 });
	assert(stood.upright && stood.z0 === -10 && stood.z1 === -2 && stood.rings.length === 1 && stood.rings[0].length === sg.CIRCLE_SIDES);
	assert(sg.solidOf({ form: 'ring', at: [0, 0, 0], radius: 2, inner: 1, height: 1 }).rings.length === 2);
});

test('areas, and what is inside what: rings filled by the even-odd rule', () => {
	const outer = rect(0, 0, 10, 10);
	const hole = rect(4, 4, 6, 6);
	assert(sg.signedArea(outer) === 100 && sg.signedArea([...outer].reverse()) === -100);
	assert(sg.areaOf([outer]) === 100 && sg.areaOf([outer, hole]) === 96 && sg.areaOf([outer, rect(20, 0, 22, 2)]) === 104 && sg.areaOf([]) === 0);
	assert(sg.pointInRings([1, 1], [outer, hole]) && !sg.pointInRings([5, 5], [outer, hole]) && !sg.pointInRings([11, 5], [outer, hole]));
	assert(json(sg.boxOf([outer, rect(20, -3, 22, 2)])) === '[0,-3,22,10]' && sg.boxOf([]) === null && sg.boxOf([[]]) === null);
	// A label goes in the middle of what it names, and for a ring on its wall.
	assert(json(sg.labelSpot([outer])) === '{"x":5,"y":5,"w":10,"h":10}' && sg.labelSpot([]) === null);
	assert(json(sg.labelSpot([outer, hole])) === '{"x":2,"y":5,"w":4,"h":10}', json(sg.labelSpot([outer, hole])));
});

test('a plan is the footprint, turned as the shape is, and a cut of it is a level the shape reaches', () => {
	const box = { id: 'b', form: 'box', at: [10, 20, 5], size: [4, 2, 3] };
	const plan = sg.outlineOf(box, 'plan');
	assert(plan.rings.length === 1 && ringNear(plan.rings[0], rect(8, 19, 12, 21)) && plan.depth === 8, json(plan));
	// Turned a quarter anticlockwise about its place, its long side runs north.
	const turned = sg.outlineOf({ ...box, turn: 90 }, 'plan');
	assert(json(sg.boxOf(turned.rings).map((v) => Math.round(v * 1e9) / 1e9)) === '[9,18,11,22]', json(sg.boxOf(turned.rings)));
	// Turned an eighth it fills a wider box, and holds its area.
	const eighth = sg.outlineOf({ ...box, turn: 45 }, 'plan');
	close(sg.areaOf(eighth.rings), 8, 1e-9);
	close(sg.boxOf(eighth.rings)[2] - sg.boxOf(eighth.rings)[0], 6 * Math.SQRT1_2, 1e-9);
	// Cut at a level: there from its underside to its top, both counted.
	for (const [level, there] of [[4.999, false], [5, true], [6.5, true], [8, true], [8.001, false]]) {
		assert((sg.outlineOf(box, 'plan', level) !== null) === there, `a cut at ${level}`);
	}
	assert(ringNear(sg.outlineOf(box, 'plan', 6).rings[0], rect(8, 19, 12, 21)));
	// What is no number is no cut.
	assert(json(sg.outlineOf(box, 'plan', NaN)) === json(plan) && json(sg.outlineOf(box, 'plan', null)) === json(plan));
	assert(sg.outlineOf(box, 'above') === null);
	// A ring's footprint is its circle and its bore; an outline's is its points from its place.
	const ring = sg.outlineOf({ form: 'ring', at: [0, 0, 0], radius: 2, inner: 1, height: 1 }, 'plan');
	assert(ring.rings.length === 2);
	close(sg.areaOf(ring.rings), polygonCircle(2) - polygonCircle(1), 1e-9);
	const lake = sg.outlineOf({ form: 'outline', at: [100, 50, 0], points: [[0, 0], [4, 0], [4, 3]], height: 2 }, 'plan');
	assert(ringNear(lake.rings[0], [[100, 50], [104, 50], [104, 53]]) && lake.depth === 2);
});

test('from a side a standing shape is as wide as it is seen and as high as it is; cut, it is its chords', () => {
	const box = { id: 'b', form: 'box', at: [10, 20, 5], size: [4, 2, 3] };
	// From the south east is to the right; from the east north is.
	const front = sg.outlineOf(box, 'front');
	const side = sg.outlineOf(box, 'side');
	assert(ringNear(front.rings[0], rect(8, 5, 12, 8)) && ringNear(side.rings[0], rect(19, 5, 21, 8)), json([front, side]));
	// What is nearer the viewer is drawn later: the south face from the south, the east face from the east.
	assert(front.depth === -19 && side.depth === 12, json([front.depth, side.depth]));
	// A cut where it is, is as wide as it is there; one that misses it is nothing.
	assert(ringNear(sg.outlineOf(box, 'front', 20).rings[0], rect(8, 5, 12, 8)) && sg.outlineOf(box, 'front', 22) === null);
	assert(ringNear(sg.outlineOf(box, 'side', 11).rings[0], rect(19, 5, 21, 8)) && sg.outlineOf(box, 'side', 7) === null);
	// A box turned an eighth, cut through its middle, is as wide as its diagonal chord.
	const cutTurned = sg.outlineOf({ ...box, size: [2, 2, 3], turn: 45 }, 'front', 20);
	close(cutTurned.rings[0][1][0] - cutTurned.rings[0][0][0], 2 * Math.SQRT2, 1e-9);

	// A cylinder cut off its axis is the rectangle of its chord.
	const drum = { form: 'cylinder', at: [0, 0, 0], radius: 5, height: 10 };
	const whole = sg.outlineOf(drum, 'front');
	assert(ringNear(whole.rings[0], rect(-5, 0, 5, 10), 1e-9));
	const off = sg.outlineOf(drum, 'front', 3);
	assert(off.rings.length === 1);
	close(off.rings[0][0][0], -4, 0.01, 'the chord three from the axis');
	close(off.rings[0][1][0], 4, 0.01);
	assert(off.rings[0][0][1] === 0 && off.rings[0][2][1] === 10);
	assert(sg.outlineOf(drum, 'front', 5.5) === null && sg.outlineOf(drum, 'side', -5.5) === null);

	// A ring cut through its bore is its two walls; cut beside the bore, one piece.
	const ring = { form: 'ring', at: [0, 0, 0], radius: 5, inner: 2, height: 10 };
	const walls = sg.outlineOf(ring, 'front', 0).rings;
	assert(walls.length === 2, json(walls));
	close(walls[0][0][0], -5, 1e-9); close(walls[0][1][0], -2, 1e-9); close(walls[1][0][0], 2, 1e-9); close(walls[1][1][0], 5, 1e-9);
	assert(sg.outlineOf(ring, 'front', 1).rings.length === 2 && sg.outlineOf(ring, 'front', 3).rings.length === 1);
	// Seen whole it hides its bore.
	assert(sg.outlineOf(ring, 'front').rings.length === 1);

	// A hook-shaped outline is cut in two where the cut crosses it twice.
	const hook = { form: 'outline', at: [0, 0, 0], points: [[0, 0], [6, 0], [6, 4], [4, 4], [4, 2], [2, 2], [2, 4], [0, 4]], height: 1 };
	const twice = sg.outlineOf(hook, 'front', 3).rings;
	assert(twice.length === 2 && ringNear(twice[0], rect(0, 0, 2, 1)) && ringNear(twice[1], rect(4, 0, 6, 1)), json(twice));
	assert(sg.outlineOf(hook, 'front', 1).rings.length === 1 && ringNear(sg.outlineOf(hook, 'front', 1).rings[0], rect(0, 0, 6, 1)));
});

test('a lying cylinder: a strip from above, its circle along it, its chord beside it, and an ellipse at an angle', () => {
	const pipe = { form: 'cylinder', at: [0, 0, 0], radius: 1, height: 10, axis: 'x' };
	// From above it is as long as it is and as wide; cut at a level, as wide as its chord there.
	const plan = sg.outlineOf(pipe, 'plan');
	assert(ringNear(plan.rings[0], [[-5, -1], [5, -1], [5, 1], [-5, 1]]) && plan.depth === 2, json(plan));
	const half = Math.sqrt(0.75);
	assert(ringNear(sg.outlineOf(pipe, 'plan', 1.5).rings[0], [[-5, -half], [5, -half], [5, half], [-5, half]]));
	assert(sg.outlineOf(pipe, 'plan', 2) === null && sg.outlineOf(pipe, 'plan', -0.5) === null && sg.outlineOf(pipe, 'plan', 1) !== null);
	// From the side it runs along, it is its length by its width.
	const along = sg.outlineOf(pipe, 'front');
	close(sg.areaOf(along.rings), 20, 1e-9);
	assert(json(sg.boxOf(along.rings).map((v) => Math.round(v * 1e9) / 1e9)) === '[-5,0,5,2]', json(sg.boxOf(along.rings)));
	// From the end it is its circle, on the level it rests on.
	const end = sg.outlineOf(pipe, 'side');
	close(sg.areaOf(end.rings), polygonCircle(1), 1e-9);
	assert(json(sg.boxOf(end.rings).map((v) => Math.round(v * 1e9) / 1e9)) === '[-1,0,1,2]', json(sg.boxOf(end.rings)));
	// Cut beside its axis, along it: the rectangle of its chord.
	assert(ringNear(sg.outlineOf(pipe, 'front', 0.5).rings[0], rect(-5, 1 - half, 5, 1 + half)));
	assert(sg.outlineOf(pipe, 'front', 1) === null && sg.outlineOf(pipe, 'front', -1.2) === null);
	// Cut across it, within its length: its circle. Past its end: nothing.
	const across = sg.outlineOf(pipe, 'side', 2);
	close(sg.areaOf(across.rings), polygonCircle(1), 1e-9);
	assert(sg.outlineOf(pipe, 'side', 5) !== null && sg.outlineOf(pipe, 'side', 5.01) === null && sg.outlineOf(pipe, 'side', -6) === null);

	// A ring lying: its bore shows from the end, and in a cut across or along it.
	const sleeve = { form: 'ring', at: [0, 0, 0], radius: 1, inner: 0.5, height: 10, axis: 'x' };
	assert(sg.outlineOf(sleeve, 'side').rings.length === 2 && sg.outlineOf(sleeve, 'front').rings.length === 1);
	close(sg.areaOf(sg.outlineOf(sleeve, 'side', 0).rings), 0.75 * polygonCircle(1), 1e-9);
	const cutAlong = sg.outlineOf(sleeve, 'front', 0).rings;
	assert(cutAlong.length === 2 && ringNear(cutAlong[0], rect(-5, 0, 5, 2)) && ringNear(cutAlong[1], rect(-5, 0.5, 5, 1.5)), json(cutAlong));
	assert(sg.outlineOf(sleeve, 'front', 0.75).rings.length === 1);
	assert(sg.outlineOf(sleeve, 'plan', 1).rings.length === 2 && sg.outlineOf(sleeve, 'plan', 1.75).rings.length === 1);

	// Along y it is the same a quarter turn on; and turned, it is seen as long as it is across the view.
	const north = { ...pipe, axis: 'y' };
	assert(json(sg.boxOf(sg.outlineOf(north, 'plan').rings).map((v) => Math.round(v * 1e9) / 1e9)) === '[-1,-5,1,5]');
	close(sg.areaOf(sg.outlineOf(north, 'front').rings), polygonCircle(1), 1e-9);
	const slant = { ...pipe, turn: 45 };
	const seen = sg.boxOf(sg.outlineOf(slant, 'front').rings);
	close(seen[2] - seen[0], 2 * (5 + 1) * Math.SQRT1_2, 1e-9, 'a slanting pipe from the south');
	// Cut at an angle it is an ellipse: its circle drawn out by one over the sine.
	const ellipse = sg.outlineOf(slant, 'front', 0);
	close(sg.areaOf(ellipse.rings), polygonCircle(1) * Math.SQRT2, 1e-9);
	const eb = sg.boxOf(ellipse.rings);
	close(eb[2] - eb[0], 2 * Math.SQRT2, 1e-9); close(eb[3] - eb[1], 2, 1e-9);
	// Near its end the cut leaves through the end face, and the ellipse is cut short.
	const short = sg.outlineOf(slant, 'front', 5 * Math.SQRT1_2);
	assert(short && sg.areaOf(short.rings) < 0.75 * polygonCircle(1) * Math.SQRT2 && sg.areaOf(short.rings) > 0.25 * polygonCircle(1) * Math.SQRT2,
		String(short && sg.areaOf(short.rings)));
	assert(sg.outlineOf(slant, 'front', 5) === null);
});

test('a picture is every shape in the order to draw it: the farther first seen whole, the larger first when cut', () => {
	const shapes = [
		{ id: 'lid', form: 'box', at: [0, 0, 10], size: [4, 4, 1] },
		{ id: 'rock', form: 'box', at: [0, 0, 0], size: [100, 40, 60] },
		{ id: 'vault', form: 'box', at: [0, 0, 20], size: [40, 20, 20] },
		{ id: 'waste', form: 'cylinder', at: [0, 0, 25], radius: 5, height: 10 },
		{ id: 'far', form: 'box', at: [200, 100, 0], size: [10, 10, 5] },
		{ id: 'none', form: 'box', at: [0, 0, 0] },
	];
	const ids = (view, cut) => sg.pictureOf(shapes, view, cut).map((it) => it.shape.id).join();
	// From above the higher is the nearer: the rock's top is over everything in it.
	assert(ids('plan') === 'far,lid,waste,vault,rock', ids('plan'));
	// From the south the more southerly is the nearer.
	assert(ids('front') === 'far,lid,waste,vault,rock', ids('front'));
	// Cut through the middle the outer is drawn first and what is in it over it; what the cut misses is not there.
	assert(ids('front', 0) === 'rock,vault,waste,lid', ids('front', 0));
	assert(ids('plan', 30) === 'rock,vault,waste', ids('plan', 30));
	assert(ids('side', 0) === 'rock,vault,waste,lid' && ids('side', 300) === '' && ids('plan', 1000) === '');
	const item = sg.pictureOf(shapes, 'front', 0)[1];
	assert(item.shape === shapes[2] && json(item.box) === '[-20,20,20,40]' && item.area === 800 && item.rings.length === 1, json(item));
	// Shapes as large as each other are drawn in the order they are kept in.
	const twins = [{ id: 'a', form: 'box', at: [0, 0, 0], size: [1, 1, 1] }, { id: 'b', form: 'box', at: [0.5, 0, 0], size: [1, 1, 1] }];
	assert(sg.pictureOf(twins, 'plan').map((it) => it.shape.id).join() === 'a,b' && sg.pictureOf(twins, 'front', 0).map((it) => it.shape.id).join() === 'a,b');
	assert(json(sg.pictureOf(null, 'plan')) === '[]' && json(sg.pictureOf(shapes, 'nope')) === '[]');

	// The frame of a view is every shape seen whole, so a picture stays put as a cut moves through it.
	assert(json(sg.frameOf(shapes, 'plan')) === '[-50,-20,205,105]' && json(sg.frameOf(shapes, 'front')) === '[-50,0,205,60]'
		&& json(sg.frameOf(shapes, 'side')) === '[-20,0,105,60]', json([sg.frameOf(shapes, 'plan'), sg.frameOf(shapes, 'front'), sg.frameOf(shapes, 'side')]));
	assert(sg.frameOf([], 'plan') === null && sg.frameOf([shapes[5]], 'plan') === null);
	// How far a scene reaches into each view: where a cut meets something.
	assert(json(sg.reachOf(shapes, 'plan')) === '[0,60]' && json(sg.reachOf(shapes, 'front')) === '[-20,105]' && json(sg.reachOf(shapes, 'side')) === '[-50,205]',
		json([sg.reachOf(shapes, 'plan'), sg.reachOf(shapes, 'front'), sg.reachOf(shapes, 'side')]));
	assert(sg.reachOf([], 'plan') === null && sg.reachOf(shapes, 'nope') === null);
	// The views are the three there are, and each says which axes it shows.
	assert(Object.keys(sg.VIEWS).join() === 'plan,front,side' && json(Object.values(sg.VIEWS).map((v) => v.across + v.up + v.into)) === '["xyz","xzy","yzx"]');
});

// --- a scene against a run ----------------------------------------------------------------

/** A run's series, as the scene reads them: packages of two nuclides, a volume, and a series of one nuclide only. */
function fakeRun() {
	const outputs = [];
	const columns = [];
	const add = (o, values) => { outputs.push(o); columns.push(Float64Array.from(values)); };
	for (const [n, scale] of [['A', 1], ['B', 10]]) {
		for (const [p, k] of [['p1', 1], ['p2', 2]]) {
			add({ block: 'Waste', nuclide: n, dims: ['N', 'P'], index: [n, p], unit: 'Bq', label: `Waste [${n}, ${p}]` }, [100 * scale * k, 50 * scale * k, 0]);
		}
	}
	add({ block: 'Water', nuclide: null, dims: [], index: [], unit: 'm3', label: 'Water' }, [5, 5, 5]);
	add({ block: 'Rock', nuclide: 'B', dims: ['N'], index: ['B'], unit: 'Bq', label: 'Rock [B]' }, [0, 400, -900]);
	return { outputs, column: (i) => columns[i], times: 3 };
}

test('what a shape shows of a run: its series added up, of one nuclide or of all, and over its volume', () => {
	const { outputs, column, times } = fakeRun();
	const shapes = [
		{ id: 's1', form: 'box', at: [0, 0, 0], size: [2, 2, 2.5], series: [{ block: 'Waste', index: { P: 'p1' } }] },
		{ id: 's2', form: 'box', at: [0, 0, 0], size: [1, 1, 1], series: [{ block: 'Rock' }, { block: 'Water' }] },
		{ id: 's3', form: 'box', at: [0, 0, 0], size: [1, 1, 1] },
		{ id: 's4', form: 'box', at: [0, 0, 0], size: [1, 1, 1], series: [{ block: 'Waste' }, { block: 'Waste', index: { N: 'A' } }, { block: 'Gone' }] },
	];
	// The nuclides the shapes are of, in the run's order; none where nothing is per nuclide.
	assert(json(sv.sceneNuclides(outputs, shapes)) === '["A","B"]');
	assert(json(sv.sceneNuclides(outputs, [shapes[1]])) === '["B"]' && json(sv.sceneNuclides(outputs, [{ id: 'w', series: [{ block: 'Water' }] }])) === '[]');
	assert(json(sv.sceneNuclides(outputs, [shapes[2]])) === '[]' && json(sv.sceneNuclides(outputs, null)) === '[]' && json(sv.sceneNuclides(null, shapes)) === '[]');

	// Of one nuclide: its series, and those that are of no nuclide; a shape
	// that shows nothing is not there, and one of other nuclides has none.
	const a = sv.scenePicks(outputs, shapes, 'A');
	assert(json([...a]) === '[["s1",[0]],["s2",[4]],["s4",[0,1]]]', json([...a]));
	const b = sv.scenePicks(outputs, shapes, 'B');
	assert(json([...b]) === '[["s1",[2]],["s2",[4,5]],["s4",[2,3]]]', json([...b]));
	// Of all of them, or where there is no choice: everything, each series once however often it is named.
	const all = sv.scenePicks(outputs, shapes, sv.ALL_NUCLIDES);
	assert(json([...all]) === '[["s1",[0,2]],["s2",[4,5]],["s4",[0,1,2,3]]]' && json([...sv.scenePicks(outputs, shapes, null)]) === json([...all]), json([...all]));
	assert(json([...sv.scenePicks(outputs, [{ id: 'r', series: [{ block: 'Rock' }] }], 'A')]) === '[["r",[]]]');

	// The unit of what is picked, for the key: one, none, or more than one.
	assert(sv.sceneUnit(outputs, new Map([['s1', [0, 2]]])) === 'Bq' && sv.sceneUnit(outputs, b) === null && sv.sceneUnit(outputs, new Map()) === ''
		&& sv.sceneUnit(outputs, new Map([['w', [4]]])) === 'm3');

	// A shape's numbers over the run.
	assert(json([...sv.shapeValues(column, [0, 2], times)]) === '[1100,550,0]');
	assert(json([...sv.shapeValues(column, [0], times, 10)]) === '[10,5,0]');
	assert(sv.shapeValues(column, [], times) === null && sv.shapeValues(column, null, times) === null);
	// A series that has not arrived is not a number, which is not nothing.
	assert(json([...sv.shapeValues((i) => (i === 0 ? column(0) : null), [0, 2], times)].map(Number.isNaN)) === '[true,true,true]');

	// A scene's numbers, and the most any shape comes to at any time, whatever its sign.
	const amounts = sv.sceneValues(shapes, b, column, times);
	assert(json([...amounts.values].map(([id, v]) => [id, [...v]])) === '[["s1",[1000,500,0]],["s2",[5,405,-895]],["s4",[3000,1500,0]]]',
		json([...amounts.values].map(([id, v]) => [id, [...v]])));
	assert(amounts.top === 3000 && amounts.waiting === false);
	// Over the shape's volume: ten cubic metres, and one.
	const per = sv.sceneValues(shapes, b, column, times, 'volume');
	assert(json([...per.values.get('s1')]) === '[100,50,0]' && json([...per.values.get('s4')]) === '[3000,1500,0]' && per.top === 3000);
	// Waiting is a first value that is not a number; infinity is no top.
	const late = sv.sceneValues(shapes, a, (i) => (i === 4 ? null : column(i)), times);
	assert(late.waiting === true && late.top === 300, json([late.waiting, late.top]));
	const inf = sv.sceneValues([shapes[0]], new Map([['s1', [0]]]), () => Float64Array.from([1, Infinity, 2]), times);
	assert(inf.top === 2 && !inf.waiting);
	assert(json(sv.sceneValues(null, a, column, times)) === json({ values: {}, top: 0, waiting: false }));
});

test('what is wrong with what a shape shows is said as a result of an app says it', () => {
	const raw = small();
	const outputs = outputsOfModel(raw);
	const shape = (series) => ({ id: 's1', form: 'box', series });
	assert(sv.shapeProblem(raw, shape([{ block: 'Waste', index: { P: 'p2' } }, { block: 'Total' }]), outputs) === null);
	assert(sv.shapeProblem(raw, shape([{ block: 'Waste' }, { block: 'Gone' }]), outputs) === "'Gone' is not among what the model reports.");
	assert(sv.shapeProblem(raw, shape([{ block: 'Waste', index: { P: 'p9' } }]), outputs) === "'Waste [p9]' is not among what the model reports.");
	// Where the model does not build, against its blocks.
	assert(sv.shapeProblem(raw, shape([{ block: 'Waste', index: { P: 'p9' } }]), null) === null);
	assert(sv.shapeProblem(raw, shape([{ block: 'Gone' }]), null) === "'Gone' is not in the model.");
	assert(sv.shapeProblem(raw, shape([]), outputs) === null && sv.shapeProblem(raw, { id: 's1', form: 'box' }, outputs) === null
		&& sv.shapeProblem(raw, null, outputs) === null);
});

/** The series a reference names, found by reading through every series of the run: what `matchSeries` answers, the long way. */
function searched(outputs, ref) {
	const index = Object.entries(ref?.index ?? {});
	const out = [];
	(outputs ?? []).forEach((o, i) => {
		if (!ref?.block || (o.block ?? o.label) !== ref.block) return;
		const fits = index.every(([l, v]) => {
			const d = (o.dims ?? []).indexOf(l);
			return d >= 0 && o.index?.[d] === v;
		});
		if (fits) out.push(i);
	});
	return out;
}

/**
 * A run of a waste form held per nuclide, package and state, with the odd
 * series a run can hold beside it. `reads()` is how often a series has been
 * asked where it is along its index lists, which is the work a lookup does.
 */
function bigRun(packages = 600) {
	let reads = 0;
	const outputs = [];
	const add = (block, dims, index, more = {}) => outputs.push({
		block, dims, unit: 'Bq', ...more, get index() { reads++; return index; },
	});
	for (const n of ['A', 'B', 'C', 'D']) {
		for (let p = 1; p <= packages; p++) for (const s of ['s1', 's2', 's3']) add('Waste', ['N', 'P', 'S'], [n, `p${p}`, s], { nuclide: n });
		add('Rock', ['N'], [n], { nuclide: n });
	}
	add('Water', [], [], { unit: 'm3' });
	// A series with no block is known by its label; a list named twice counts
	// where it is named first; a series may say nothing of where it is, and an
	// index may be a number.
	add(undefined, [], [], { label: 'Loose' });
	add('Pair', ['P', 'P'], ['p1', 'p2']);
	add('Pair', ['P', 'P'], ['p2', 'p1']);
	add('Bare', ['P'], undefined);
	add('Count', ['K'], [3]);
	return { outputs, reads: () => reads, forget: () => { reads = 0; } };
}

test('the series a reference names are looked up, not searched for: the same ones, at the work of the few it could be', () => {
	const { outputs, reads, forget } = bigRun();
	const refs = [
		{ block: 'Waste' }, { block: 'Waste', index: {} }, { block: 'Waste', index: { P: 'p17' } }, { block: 'Waste', index: { N: 'B' } },
		{ block: 'Waste', index: { S: 's3' } }, { block: 'Waste', index: { N: 'B', P: 'p17' } }, { block: 'Waste', index: { P: 'p17', N: 'B' } },
		{ block: 'Waste', index: { N: 'D', P: 'p600', S: 's2' } }, { block: 'Waste', index: { N: 'B', P: 'p601' } },
		{ block: 'Waste', index: { N: 'E', P: 'p17' } }, { block: 'Waste', index: { Q: 'p17' } }, { block: 'Waste', index: { P: 17 } },
		{ block: 'Waste', index: { P: null } }, { block: 'Waste', index: { P: undefined } },
		{ block: 'Rock' }, { block: 'Rock', index: { N: 'A' } }, { block: 'Rock', index: { P: 'p1' } },
		{ block: 'Water' }, { block: 'Water', index: {} }, { block: 'Water', index: { N: 'A' } },
		{ block: 'Loose' }, { block: 'Loose', index: { N: 'A' } },
		{ block: 'Pair' }, { block: 'Pair', index: { P: 'p1' } }, { block: 'Pair', index: { P: 'p2' } }, { block: 'Pair', index: { P: 'p3' } },
		{ block: 'Bare' }, { block: 'Bare', index: { P: 'p1' } }, { block: 'Bare', index: { P: undefined } },
		{ block: 'Count', index: { K: 3 } }, { block: 'Count', index: { K: '3' } }, { block: 'Count', index: { K: NaN } },
		{ block: 'Gone' }, { block: 'Gone', index: { P: 'p1' } }, { block: '' }, { index: { P: 'p1' } }, {}, null,
	];
	const sizes = [];
	for (const ref of refs) {
		const found = ai.matchSeries(outputs, ref);
		const long = searched(outputs, ref);
		assert(json(found) === json(long), `${json(ref)}: ${found.length} looked up against ${long.length} searched for`);
		// Asked again, the same again: nothing a lookup hands out is the worse for it.
		assert(json(ai.matchSeries(outputs, ref)) === json(long), `${json(ref)}, asked twice`);
		sizes.push(found.length);
	}
	assert(json(sizes) === json([7200, 7200, 12, 1800, 2400, 3, 3, 1, 0, 0, 0, 0, 0, 0, 4, 1, 0, 1, 1, 0, 1, 0, 2, 1, 1, 0, 1, 0, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0]), json(sizes));
	assert(json(ai.matchSeries(null, refs[0])) === '[]' && json(ai.matchSeries([], refs[0])) === '[]');
	// The series come in the run's order, and one of the two a list is named twice in is the one it is first at.
	assert(json(ai.matchSeries(outputs, { block: 'Waste', index: { N: 'A', P: 'p2' } })) === '[3,4,5]');
	const pair = outputs.findIndex((o) => o.block === 'Pair');
	assert(json(ai.matchSeries(outputs, { block: 'Pair', index: { P: 'p2' } })) === json([pair + 1]));

	// The work, counted on a run nothing has been asked of yet: every package
	// of the waste form asked for in turn reads each series a few times in
	// all, where searching read every series for every package.
	const fresh = bigRun();
	const packages = 600;
	const series = fresh.outputs.length;
	for (let p = 1; p <= packages; p++) assert(ai.matchSeries(fresh.outputs, { block: 'Waste', index: { P: `p${p}` } }).length === 12);
	assert(fresh.reads() <= 3 * series, `${fresh.reads()} readings of ${series} series for ${packages} packages`);
	assert(packages * 7200 > 100 * fresh.reads(), 'and searching would have made a hundred times as many');
	// Where a reference fixes two indices, only the series the rarer leaves are looked at: twelve of a package, not 1,800 of a nuclide.
	fresh.forget();
	assert(ai.matchSeries(fresh.outputs, { block: 'Waste', index: { N: 'B', P: 'p17' } }).length === 3 && fresh.reads() <= 24, String(fresh.reads()));
	fresh.forget();
	assert(ai.matchSeries(fresh.outputs, { block: 'Waste', index: { N: 'B', P: 'p601' } }).length === 0 && fresh.reads() === 0, String(fresh.reads()));

	// A scene of a shape a package, against a run not asked of before: its
	// nuclides and what each shape adds up, at a few readings a series.
	const run = bigRun();
	const shapes = [];
	for (let p = 1; p <= packages; p++) shapes.push({ id: `s${p}`, form: 'box', series: [{ block: 'Waste', index: { P: `p${p}` } }] });
	shapes.push({ id: 'rock', form: 'box', series: [{ block: 'Rock' }, { block: 'Water' }] });
	assert(json(sv.sceneNuclides(run.outputs, shapes)) === '["A","B","C","D"]');
	const picks = sv.scenePicks(run.outputs, shapes, 'B');
	const every = sv.scenePicks(run.outputs, shapes, sv.ALL_NUCLIDES);
	assert(run.reads() <= 5 * series, `${run.reads()} readings of ${series} series for a scene of ${shapes.length} shapes`);
	const b17 = searched(run.outputs, { block: 'Waste', index: { N: 'B', P: 'p17' } });
	assert(json(picks.get('s17')) === json(b17) && b17.length === 3 && picks.size === shapes.length);
	assert(json(every.get('s17')) === json(searched(run.outputs, { block: 'Waste', index: { P: 'p17' } })) && every.get('s17').length === 12);
	const water = run.outputs.findIndex((o) => o.block === 'Water');
	const rockB = run.outputs.findIndex((o) => o.block === 'Rock' && o.nuclide === 'B');
	assert(json(picks.get('rock')) === json([rockB, water]) && every.get('rock').length === 5);
});

test('what is wrong with the shapes of a scene is asked of them all at once: the sentences asked one by one, and the model read once', () => {
	const raw = small();
	const outputs = outputsOfModel(raw);
	const shapes = [
		{ id: 's1', form: 'box', series: [{ block: 'Waste', index: { P: 'p2' } }, { block: 'Total' }] },
		{ id: 's2', form: 'box', series: [{ block: 'Waste' }, { block: 'Gone' }] },
		{ id: 's3', form: 'box' },
		{ id: 's4', form: 'box', series: [{ block: 'Waste', index: { P: 'p9' } }] },
		{ id: 's5', form: 'box', series: [] },
		{ id: 's6', form: 'box', series: [{ block: 'Soil kept' }] },
		{ id: 's7', form: 'box', series: [{ block: 'Lost kept' }] },
	];
	for (const known of [outputs, null]) {
		const one = new Map();
		for (const s of shapes) {
			const wrong = sv.shapeProblem(raw, s, known);
			if (wrong) one.set(s.id, wrong);
		}
		assert(json([...sv.shapeProblems(raw, shapes, known)]) === json([...one]), json([...sv.shapeProblems(raw, shapes, known)]));
	}
	assert(json([...sv.shapeProblems(raw, shapes, outputs)]) === json([
		['s2', "'Gone' is not among what the model reports."], ['s4', "'Waste [p9]' is not among what the model reports."],
		['s6', "'Soil kept' is not among what the model reports."], ['s7', "'Lost kept' is not among what the model reports."],
	]));
	// Against the model's blocks a series a run names after a block counts for the block.
	assert(json([...sv.shapeProblems(raw, shapes, null)]) === json([['s2', "'Gone' is not in the model."], ['s7', "'Lost kept' is not in the model."]]));
	assert(sv.shapeProblems(raw, null, null).size === 0 && sv.shapeProblems(raw, [], outputs).size === 0);
	// The blocks by name are what is asked where no series are known, and nothing where they are.
	assert(ai.blocksByName(raw, outputs) === null && ai.blocksByName(raw, null).get('Waste').block === raw.compartments[0]);
	assert(ai.seriesRefProblem(raw, { block: 'Gone' }, null, ai.blocksByName(raw, null)) === "'Gone' is not in the model."
		&& ai.seriesRefProblem(raw, { block: 'Soil kept' }, null, ai.blocksByName(raw, null)) === null
		&& ai.seriesRefProblem(raw, {}, null, ai.blocksByName(raw, null)) === 'Choose what it shows.');

	// Counted: two hundred shapes, half of them of blocks that are gone, and
	// the model's compartments read through once -- not once a shape.
	let reads = 0;
	const counted = new Proxy(raw, { get: (o, k) => { if (k === 'compartments') reads++; return o[k]; } });
	const many = [];
	for (let i = 0; i < 200; i++) many.push({ id: `s${i + 1}`, form: 'box', series: [{ block: i % 2 ? 'Waste' : `Gone${i}` }] });
	assert(sv.shapeProblems(counted, many, null).size === 100 && reads === 1, `${reads} readings of the model’s compartments`);
	// And so a Scene part of it: every shape of its scene asked, where none of them shows anything there is.
	const gone = { ...raw, scenes: [{ name: 'S', shapes: many.filter((s, i) => i % 2 === 0).map((s) => ({ ...s, at: [0, 0, 0], size: [1, 1, 1] })) }] };
	const part = apps.readApp({ app: { pages: [{ components: [{ type: 'scene', scene: 'S' }] }] } }).pages[0].components[0];
	reads = 0;
	const watched = new Proxy(gone, { get: (o, k) => { if (k === 'compartments') reads++; return o[k]; } });
	assert(ai.componentProblem(watched, part, null) === "Nothing the shapes of 'S' show is in the model." && reads === 1, `${reads} readings for a part`);
	assert(ai.componentProblem(gone, part, outputs) === "Nothing the shapes of 'S' show is in the model.");
	// One shape that shows something there is, and the part has nothing to say.
	gone.scenes[0].shapes.push({ id: 's900', form: 'box', at: [0, 0, 0], size: [1, 1, 1], series: [{ block: 'Soil' }] });
	assert(ai.componentProblem(gone, part, null) === null && ai.componentProblem(gone, part, outputs) === null);
});

// --- the part of an app that shows a scene -------------------------------------------------

test('a Scene part is read for what it defines, and says what keeps it from showing its scene', () => {
	const read = (c) => apps.readApp({ app: { pages: [{ components: [{ type: 'scene', ...c }] }] } }).pages[0].components[0];
	// Its defaults: a plan seen whole, of what each shape holds, on six decades, with its names and its key.
	assert(json(read({})) === json({
		id: 'c1', type: 'scene', x: 0, y: 0, w: 8, h: 8, title: '', scene: '', view: 'plan', from: null, hidden: [], see_through: null, cut: null, cut_axis: 'z',
		per: 'amount', scale: 'log6', colour_scale: 'blue', nuclide: '', at: null, labels: true, key: true, arrows: 'none', arrows_most: 0, stretch: 1,
		shows: 'time', times: [], curve: 'run', limit: null, against: 'none',
	}), json(read({})));
	const odd = read({
		scene: 'S', view: 'above', from: 'south', cut: 'x', cut_axis: 'w', per: 'mass', scale: 'log2', nuclide: 5, at: {}, labels: false, key: 0,
		arrows: 'both', series: [{ block: 'A' }], onload: 'x', shows: 'later', times: '100', curve: 'p99', limit: 'low', against: 'other',
		arrows_most: 7, stretch: '10', hidden: 's1', see_through: ['s1'], colour_scale: 'purple',
	});
	assert(json(odd) === json({ ...read({}), scene: 'S', labels: false }), json(odd));
	// The shapes it hides in three dimensions: by their ids, each once, in the order given, and nothing that is not an id.
	assert(json(read({ hidden: ['s2', 's1', 's2', 'not an id', 7, null, 'x'.repeat(41), 'Wall-3_b'] }).hidden) === json(['s2', 's1', 'Wall-3_b']));
	// And those it sees through, each by a quarter, half or three quarters; nothing else, and nothing where none is.
	assert(json(read({ see_through: { s1: 50, s2: 30, 'bad id': 25, s3: '75', s4: 75 } }).see_through) === json({ s1: 50, s4: 75 })
		&& read({ see_through: { s1: 10 } }).see_through === null && json(apps.SCENE_SEE_THROUGH) === '[25,50,75]');
	// In three dimensions: where it opens from is two angles, brought within a turn and between straight
	// below and straight above, or nothing where they are not two numbers; and it is cut across one of three axes.
	const space = read({ view: '3d', from: [400, 120], cut: 3, cut_axis: 'y' });
	assert(space.view === '3d' && json(space.from) === '[40,90]' && space.cut === 3 && space.cut_axis === 'y', json(space));
	assert(json(read({ from: [-90, '-15'] }).from) === '[270,-15]' && read({ from: [30] }).from === null && read({ from: [30, 'up'] }).from === null
		&& read({ from: { bearing: 30 } }).from === null, 'a place to look from that is no two numbers was read');
	assert(apps.SCENE_SPACE === '3d' && json(Object.keys(apps.SCENE_CUTS)) === '["z","y","x"]'
		&& Object.values(apps.SCENE_CUTS).every((flat) => sg.VIEWS[flat]), 'a cut of the 3D picture that no flat view makes');
	const set = read({ scene: 'S', view: 'side', cut: -12.5, per: 'volume', scale: 'linear', nuclide: 'Tc-99', at: 1000, key: false, title: 'T', arrows: 'each' });
	assert(set.view === 'side' && set.cut === -12.5 && set.per === 'volume' && set.scale === 'linear' && set.nuclide === 'Tc-99' && set.at === 1000
		&& set.key === false && set.title === 'T' && set.arrows === 'each');
	assert(json(apps.SCENE_ARROWS) === '["none","net","each"]' && read({ arrows: 'net' }).arrows === 'net');
	// When it is drawn at: the time on show, several times, the peak or its time; the times as numbers, so many of them.
	assert(json(apps.SCENE_SHOWS) === '["time","times","peak","peak_time"]' && apps.MAX_SCENE_TIMES === 12);
	const timed = read({ shows: 'times', times: [100, '1e4', 'soon', null, 2.5] });
	assert(timed.shows === 'times' && json(timed.times) === '[100,10000,2.5]', json(timed));
	assert(read({ times: Array.from({ length: 20 }, (_, i) => i) }).times.length === 12 && read({ shows: 'peak_time' }).shows === 'peak_time');
	// Of what: the run, or the app's sample of the spread, by the curves a result reads and the chance of being over a limit.
	assert(json(apps.SCENE_CURVES) === json([...Object.keys(apps.CURVES), 'over']) && json(apps.SCENE_AGAINST) === '["none","kept"]');
	const over = read({ curve: 'over', limit: '1e-3', against: 'kept' });
	assert(over.curve === 'over' && over.limit === 1e-3 && over.against === 'kept' && read({ curve: 'p95' }).curve === 'p95', json(over));
	// What it offers is what the view and the scales have.
	assert(json(apps.SCENE_VIEWS) === json([...Object.keys(sg.VIEWS), '3d']) && json(apps.SCENE_SCALES) === json(H.SCALES.map((s) => s.id))
		&& H.DEFAULT_SCALE === read({}).scale && json(apps.SCENE_PER) === '["amount","volume"]');
	assert(apps.COMPONENTS.scene.group === 'output' && apps.OUTPUT_TYPES.has('scene') && !apps.SINGLE_SERIES.has('scene'));

	const raw = small();
	const outputs = outputsOfModel(raw);
	const id = apps.addComponent(raw, 0, 'scene');
	const problem = (o = outputs) => ai.componentProblem(raw, apps.findComponent(apps.readApp(raw), id).component, o);
	assert(problem() === 'Choose the scene it shows.');
	apps.updateComponent(raw, id, { scene: 'S' });
	assert(problem() === "There is no scene called 'S'.");
	sc.addScene(raw, 'S');
	assert(problem() === "'S' has no shapes yet.");
	sc.addSceneShape(raw, 'S', 'box', { name: 'only drawn' });
	assert(problem() === "No shape of 'S' shows anything yet.");
	sc.addSceneShape(raw, 'S', 'box', { series: [{ block: 'Gone' }] });
	assert(problem() === "Nothing the shapes of 'S' show is in the model." && problem(null) === "Nothing the shapes of 'S' show is in the model.");
	// One shape that shows something there is, is a picture.
	sc.addSceneShape(raw, 'S', 'cylinder', { series: [{ block: 'Waste', index: { P: 'p1' } }] });
	assert(problem() === null && problem(null) === null);
	// Several times side by side are of the times it names.
	apps.updateComponent(raw, id, { shows: 'times' });
	assert(problem() === 'Name the times it draws a picture at.', problem());
	apps.updateComponent(raw, id, { times: [10, 100] });
	assert(problem() === null);
	apps.updateComponent(raw, id, { shows: 'time', times: [] });
	// A run for the app reports what the shapes of its scene show.
	assert(json(ai.appOutputBlocks(raw).sort()) === '["Gone","Waste"]', json(ai.appOutputBlocks(raw)));
});

test('a rename in the model follows into what the shapes of a scene show', () => {
	const raw = withScene(
		['box', { series: [{ block: 'Waste', index: { P: 'p2' } }, { block: 'Rock' }] }],
		['cylinder', { series: [{ block: 'Total' }] }],
	);
	sc.addScene(raw, 'T');
	sc.addSceneShape(raw, 'T', 'box', { series: [{ block: 'Waste', index: { P: 'p2' } }] });
	ed.renameBlock(raw, 'Waste', 'Packages');
	ed.renameBlock(raw, 'Total', 'Sum');
	ed.renameIndex(raw, 'P', 'p2', 'second');
	ed.renameIndexList(raw, 'P', 'Package');
	assert(json(shapesOf(raw).map((s) => s.series)) === json([
		[{ block: 'Packages', index: { Package: 'second' } }, { block: 'Rock' }], [{ block: 'Sum' }],
	]), json(shapesOf(raw).map((s) => s.series)));
	assert(json(shapesOf(raw, 'T')[0].series) === json([{ block: 'Packages', index: { Package: 'second' } }]));
	// And what follows is still there to show.
	const outputs = outputsOfModel(raw);
	for (const s of [...shapesOf(raw), ...shapesOf(raw, 'T')]) assert(sv.shapeProblem(raw, s, outputs) === null, sv.shapeProblem(raw, s, outputs));
});

test('a scene is no number of the model: not in what a run depends on, a look in a comparison, and a line in the export report', async () => {
	const raw = small();
	const before = ed.integrationFingerprint(new Project(structuredClone(raw)));
	const plain = structuredClone(raw);
	sc.addScene(raw, 'S');
	sc.addSceneShape(raw, 'S', 'box', { series: [{ block: 'Rock' }] });
	sc.addSceneShape(raw, 'S', 'cylinder');
	assert(ed.integrationFingerprint(new Project(structuredClone(raw))) === before, 'drawing a scene changed the fingerprint');
	// What changed between two versions is the scenes, and no number.
	const changes = modelChanges(plain, raw);
	assert(changes.length === 1 && changes[0].where === 'model' && changes[0].key === 'scenes' && changes[0].numeric === false, json(changes));
	const V = await import('../src/domain/versions.js');
	const diff = V.compareModels(plain, raw);
	assert(!diff.same && diff.other.some((o) => o.field === 'scenes'), json(diff.other));
	assert(/scenes: 'The scenes'/.test(src('../src/ui/app.js')), 'a change of the scenes has no name in the report');
	// An Ecolego project has nothing to hold a scene, and the export says how much it left.
	const { exportEco } = await import('../src/io/ecoexport.js');
	const line = (model) => exportEco(model).then(({ report }) => report.warnings.filter((w) => /^The scenes drawn of the model/.test(w)));
	assert(json(await line(raw)) === json(['The scenes drawn of the model are this tool’s own and are not written (1 scene, 2 shapes): an Ecolego project has nothing to hold them.']),
		json(await line(raw)));
	sc.addScene(raw, 'T');
	sc.removeSceneShapes(raw, 'S', ['s2']);
	assert(/\(2 scenes, 1 shape\)/.test((await line(raw))[0]), json(await line(raw)));
	assert(json(await line(plain)) === '[]');
	// The scene edits are reached through the editor's module, as every edit of the file is.
	for (const name of ['addScene', 'renameScene', 'removeScene', 'duplicateScene', 'addSceneShape', 'updateSceneShape', 'reformSceneShape',
		'removeSceneShapes', 'moveSceneShapes', 'duplicateSceneShapes', 'repeatSceneShape']) {
		assert(ed[name] === sc[name], `${name} is not the editor’s`);
	}
});

// --- the picture ----------------------------------------------------------------------

/** The colours a picture is painted in, as a page would give them. */
function colours() {
	return {
		surface: '#ffffff', sunken: '#eeeeee', text: '#000000', muted: '#555555', faint: '#888888', line: '#999999', grid: '#e5e5e5',
		select: '#2a78d6', danger: '#b3261e', shapes: Object.fromEntries(sc.SCENE_COLOURS.map((n) => [n, '#336699'])),
		ramp: H.rampOf(H.RAMP_STOPS), font: 'sans-serif',
	};
}

test('where a picture sits in its box: fitted whole at one scale both ways, and metres and pixels each way', () => {
	const port = viewport([0, 0, 100, 50], 400, 300);
	// 376 across for 100 m, 276 up for 50: the width decides, and the frame's middle is the box's.
	close(port.s, 3.76, 1e-12);
	close(port.x(50), 200, 1e-9); close(port.y(25), 150, 1e-9);
	close(port.x(0), 12, 1e-9); close(port.x(100), 388, 1e-9);
	// Up the picture is up: a larger metre is a smaller pixel.
	assert(port.y(50) < port.y(0));
	for (const v of [-3, 0, 12.5, 100]) { close(port.X(port.x(v)), v, 1e-9); close(port.Y(port.y(v)), v, 1e-9); }
	// A head and a foot are taken off the room, and the picture is in what is left.
	const framed = viewport([0, 0, 100, 100], 400, 300, { head: 20, foot: 48 });
	close(framed.s, 2.08, 1e-12); close(framed.y(50), 20 + 12 + 104, 1e-9);
	// Twice as close, and ten metres east of the middle.
	const near = viewport([0, 0, 100, 50], 400, 300, { zoom: 2, pan: [10, -5] });
	close(near.s, 7.52, 1e-12); close(near.x(60), 200, 1e-9); close(near.y(20), 150, 1e-9);
	// Nothing to frame is two metres about the origin, and a frame of no size does not divide by nothing.
	close(viewport(null, 400, 300).x(0), 200, 1e-9);
	assert(Number.isFinite(viewport([5, 5, 5, 5], 400, 300).s) && Number.isFinite(viewport([0, 0, 1, 1], 4, 4).s));
});

test('the words and the colours of a picture: lengths, round steps, a wash, what a shape and a view are called', () => {
	assert(json([7, 0.3, 2500, 1, 5, 0.05].map(niceBelow)) === '[5,0.2,2000,1,5,0.05]' && niceBelow(0) === 1 && niceBelow(-2) === 1 && niceBelow(Infinity) === 1);
	assert(json([5, 2000, 1500, 0.5, 0.002, 1].map(lengthText)) === '["5 m","2 km","1.5 km","50 cm","2 mm","1 m"]', json([5, 2000, 1500, 0.5, 0.002, 1].map(lengthText)));
	// A colour laid over the ground at a strength, as one flat colour.
	assert(washOf('#2a78d6', '#ffffff', 0.3) === '#bfd7f3' && washOf('#fff', '#000', 0.5) === '#808080' && washOf('#123456', '#abcdef', 1) === '#123456'
		&& washOf('#123456', '#abcdef', 0) === '#abcdef');
	assert(washOf('rgb(1, 2, 3)', '#ffffff') === 'rgb(1, 2, 3)' && washOf('#123456', 'white') === '#123456');
	// A shape is called by its name, or by what it shows without the sub-systems it is in.
	assert(pictureLabel({ name: 'Rock', series: [{ block: 'A' }] }) === 'Rock' && pictureLabel({}) === '' && pictureLabel(null) === '');
	assert(pictureLabel({ series: [{ block: 'Vault.Waste', index: { P: 'p3' } }] }) === 'Waste [p3]');
	assert(pictureLabel({ series: [{ block: 'Vault.Waste', index: { P: 'p3', N: 'A' } }, { block: 'B' }, { block: 'C' }] }) === 'Waste [p3, A] +2');
	assert(sc.shapeLabel({ series: [{ block: 'Vault.Waste', index: { P: 'p3' } }, { block: 'B' }] }) === 'Vault.Waste [p3] + 1 more'
		&& sc.shapeLabel({ name: 'Rock' }) === 'Rock' && sc.shapeLabel({}) === '' && sc.shapeLabel({ series: [{ block: 'B' }] }) === 'B');
	// A view is called what it is, and a cut where it is.
	assert(viewCaption('plan') === 'Plan' && viewCaption('front') === 'From the south' && viewCaption('side') === 'From the east');
	assert(viewCaption('front', 12) === 'Section 12 m north' && viewCaption('side', -1500) === 'Section −1.5 km east' && viewCaption('plan', 2.5) === 'Plan 2.5 m up'
		&& viewCaption('plan', NaN) === 'Plan' && viewCaption('nope') === 'Plan', json([viewCaption('front', 12), viewCaption('side', -1500), viewCaption('plan', 2.5)]));
});

/** Barriers inside each other, cut through the middle: the rock, the vault in it, the waste in that, and a ring beside them. */
function section() {
	const shapes = [
		{ id: 'rock', name: 'Rock', form: 'box', at: [0, 0, 0], size: [100, 10, 60] },
		{ id: 'vault', name: 'Vault', form: 'box', at: [0, 0, 20], size: [40, 10, 20], series: [{ block: 'Rock' }] },
		{ id: 'tiny', name: 'A name too long for it', form: 'box', at: [-40, 0, 50], size: [2, 10, 2], series: [{ block: 'Rock' }] },
		{ id: 'pipe', form: 'ring', at: [35, 0, 10], radius: 8, inner: 5, height: 20, axis: 'y', series: [{ block: 'Waste' }] },
	];
	const items = sg.pictureOf(shapes, 'front', 0);
	const frame = sg.frameOf(shapes, 'front');
	return { shapes, items, frame };
}

test('the shape under a point is the one seen there, and a name goes where its shape shows and only where it fits', () => {
	const { items, frame } = section();
	assert(items.map((it) => it.shape.id).join() === 'rock,vault,pipe,tiny', items.map((it) => it.shape.id).join());
	const at = (X, Y) => shapeAt(items, X, Y)?.shape.id ?? null;
	// The vault over the rock, the rock round it, the ring's wall but not its bore, and nothing outside.
	assert(at(0, 30) === 'vault' && at(0, 10) === 'rock' && at(-45, 5) === 'rock' && at(35, 12) === 'pipe' && at(35, 18) === 'rock'
		&& at(60, 30) === null && at(0, -1) === null, json([at(0, 30), at(0, 10), at(35, 12), at(35, 18), at(60, 30)]));
	assert(shapeAt([], 0, 0) === null);

	const svg = new SvgCanvas(800, 600);
	const port = viewport(frame, 800, 600);
	const words = (shape) => ({ name: pictureLabel(shape), valued: !!shape.series?.length });
	const places = placeLabels(svg, items, port, words, 'sans-serif');
	// The vault's words are at its middle, with room for a number under its name.
	const vault = places.get('vault');
	close(vault.x, port.x(0), 1e-9); close(vault.y, port.y(30), 1e-9);
	assert(vault.lines === 2);
	// The rock's middle is under the vault: its name is in the band of it that shows, and on nothing else.
	const rock = places.get('rock');
	assert(rock && at(port.X(rock.x), port.Y(rock.y)) === 'rock' && rock.lines === 1, json(rock));
	assert(Math.abs(port.Y(rock.y) - 30) >= 10, 'the rock is named across the vault');
	// What is too small for its words has none.
	assert(!places.has('tiny'), json([...places.keys()]));
	// A wall with no room for a number under the name takes the name alone, on the wall and not in the bore.
	const wall = places.get('pipe');
	assert(wall && wall.lines === 1 && at(port.X(wall.x), port.Y(wall.y)) === 'pipe', json(wall));
	// From further off the wall is narrower than the name, and has none.
	const further = viewport(frame, 800, 600, { zoom: 0.5 });
	assert(!placeLabels(svg, items, further, words, 'sans-serif').has('pipe'), 'a name is written across a wall narrower than it');
	// Closer, the wall takes the name and the number.
	const closer = viewport(frame, 800, 600, { zoom: 6, pan: [35, -12] });
	const zoomed = placeLabels(svg, items, closer, words, 'sans-serif');
	const pipe = zoomed.get('pipe');
	assert(pipe && pipe.lines === 2 && at(closer.X(pipe.x), closer.Y(pipe.y)) === 'pipe', json(pipe));
	// A shape with nothing to say has no place kept for it.
	assert(placeLabels(svg, items, port, () => ({ name: '', valued: false }), 'sans-serif').size === 0);
});

test('a picture is painted the same on a canvas and as SVG: a path a shape, its bore left open, its words, and a foot', () => {
	const { items, frame } = section();
	const c = colours();
	const scale = H.scaleFor(1000, 'log6');
	const key = { scale, title: 'Tc-99 · Bq' };
	const svg = new SvgCanvas(800, 600);
	const draft = { colours: c, bar: true, key, port: viewport(frame, 800, 600, { head: 20 }) };
	const port = viewport(frame, 800, 600, { head: 20, foot: footOf(svg, 800, draft).height });
	const foot = footOf(svg, 800, { ...draft, port });
	// A scale bar and a key side by side where there is room for both.
	assert(foot.rows === 1 && foot.height === 26 && foot.bar.text === lengthText(foot.bar.metres) && foot.bar.metres === niceBelow(90 / port.s), json(foot));
	assert(foot.key.low === '≤ 0.001' && foot.key.top === '1000' && foot.key.title === 'Tc-99 · Bq' && foot.key.ramp === 110, json(foot.key));
	const look = (shape) => {
		if (shape.id === 'rock') return { fill: washOf(c.shapes.slate, c.surface), ink: c.muted, dim: c.faint, name: 'Rock', value: '' };
		if (shape.id === 'tiny') return { fill: c.surface, dashed: true, ink: c.muted, dim: c.faint, name: '', value: '' };
		const tint = H.tintAt(c.ramp, shape.id === 'vault' ? 1 : 0.5);
		return { fill: tint.fill, ink: tint.strong, dim: tint.dim, name: pictureLabel(shape), value: '12.5' };
	};
	const places = placeLabels(svg, items, port, (shape) => ({ name: pictureLabel(shape), valued: !!shape.series?.length }), c.font);
	paintScene(svg, 800, 600, {
		items, port, colours: c, look, places, selected: new Set(['vault']), bar: true, view: 'front', key, foot, caption: 'Section · 0 m north',
	});
	const out = svg.toSVG({ background: c.surface, title: 'A scene' });
	assert(!/NaN|undefined|Infinity/.test(out), 'the picture has a number that is none');
	const paths = [...out.matchAll(/<path ([^>]*)\/>/g)].map((m) => m[1]);
	// Each shape is one filled path, by the even-odd rule, in the order of the picture...
	const filled = paths.filter((p) => /fill-rule="evenodd"/.test(p));
	assert(filled.length === items.length, `${filled.length} filled shapes for ${items.length}`);
	assert(json(filled.map((p) => /fill="(#[0-9a-f]{6})"/.exec(p)[1])) === json(items.map((it) => look(it.shape).fill)));
	// ...and a ring is its circle and its bore in that one path, so the bore is left open.
	const closes = filled.map((p) => (p.match(/ Z/g) ?? []).length);
	assert(json(closes) === '[1,1,2,1]', json(closes));
	// Each is outlined, the one that shows nothing of the nuclide dashed, and the chosen one again, heavier.
	const outlines = paths.filter((p) => /fill="none"/.test(p) && new RegExp(`stroke="${c.line}"`).test(p) && / Z/.test(p));
	assert(outlines.length === items.length + 1 && outlines.filter((p) => /stroke-dasharray="4 3"/.test(p)).length === 1, String(outlines.length));
	const chosen = paths.filter((p) => new RegExp(`stroke="${c.select}"`).test(p));
	assert(chosen.length === 1 && /stroke-width="2"/.test(chosen[0]) && !/stroke-dasharray/.test(chosen[0]), json(chosen));
	// The key is forty flat steps from the least of the ramp to the most, not a gradient.
	const steps = paths.filter((p) => /stroke="none"/.test(p) && !/fill-rule/.test(p));
	assert(steps.length === 40 && new RegExp(`fill="${c.ramp[0].fill}"`).test(steps[0]) && new RegExp(`fill="${c.ramp[c.ramp.length - 1].fill}"`).test(steps[39]),
		`${steps.length} steps in the key`);
	assert(!/Gradient|clip-path|opacity/.test(out), 'the picture uses what a report’s reader may not draw');
	// The words: names, a value under the vault's and none under the ring's, whose wall has room for the
	// name alone; the caption, the directions of the view, the bar and the key.
	const texts = [...out.matchAll(/<text[^>]*>([^<]*)<\/text>/g)].map((m) => m[1]);
	assert(json(texts) === json(['Rock', 'Vault', '12.5', 'Waste', 'Section · 0 m north', 'U', 'E', foot.bar.text, 'Tc-99 · Bq', '≤ 0.001', '1000']), json(texts));
	assert(/<title>A scene<\/title>/.test(out) && /<rect x="0" y="0" width="800" height="600" fill="#ffffff"\/>/.test(out));

	// From the east, north is across; from above, north is up.
	const dirs = (view) => {
		const s = new SvgCanvas(800, 600);
		paintScene(s, 800, 600, { items: [], port, colours: c, look, bar: true, view, key: null });
		return [...s.toSVG().matchAll(/<text[^>]*>([^<]*)<\/text>/g)].map((m) => m[1]).slice(0, 2).join();
	};
	assert(dirs('side') === 'U,N' && dirs('plan') === 'N,E' && dirs('nope') === 'N,E', json([dirs('side'), dirs('plan')]));
	// Nothing at the foot takes no room, and a key over nothing is not drawn.
	assert(footOf(svg, 800, { colours: c, bar: false, key: null, port }).height === 0);
	const emptyKey = footOf(svg, 800, { colours: c, bar: true, key: { scale: H.scaleFor(0, 'log6'), title: 'x' }, port });
	assert(emptyKey.key === null && emptyKey.bar !== null && emptyKey.rows === 1);
	// A narrow picture puts the bar over the key.
	const narrow = footOf(svg, 300, { colours: c, bar: true, key, port });
	assert(narrow.rows === 2 && narrow.height === 48, json(narrow));
	// A grid is drawn where its lines are far enough apart to be one, and not where they would be a tint.
	const grid = (step) => {
		const s = new SvgCanvas(800, 600);
		paintScene(s, 800, 600, { items: [], port, colours: c, look, grid: step });
		return (s.toSVG().match(new RegExp(`stroke="${c.grid}"`, 'g')) ?? []).length;
	};
	assert(grid(10) === 1 && grid(0.01) === 0 && grid(0) === 0, json([grid(10), grid(0.01), grid(0)]));
});

// --- one list of each thing ----------------------------------------------------------------

test('the colours a scene is painted in are the stylesheet’s, on the page and in every look of an app', () => {
	// The ten a shape can be are the ten the shapes on the diagram can be.
	assert(json(sc.SCENE_COLOURS) === json(ed.SHAPE_COLORS));
	const css = src('../css/app.css');
	const sets = [...css.matchAll(/(?:\t+--shape-[a-z]+: #[0-9a-f]{6};\n){10}/g)]
		.map((m) => [...m[0].matchAll(/--shape-([a-z]+): (#[0-9a-f]{6});/g)].map((x) => `${x[1]}=${x[2]}`));
	// Light once and dark twice for the page, and each once more for an app
	// in a look that is light or dark whatever the page is.
	assert(sets.length === 5, `${sets.length} sets of --shape colours`);
	for (const set of sets) assert(json(set.map((s) => s.split('=')[0])) === json(sc.SCENE_COLOURS), json(set));
	assert(sets[1].join() === sets[2].join() && sets[0].join() !== sets[1].join() && sets[3].join() === sets[0].join() && sets[4].join() === sets[1].join(),
		'an app’s look is painted in other colours than the page of its kind');
	// Every look that is not the page's own is in the rule of its kind, with the hue a run is shown in.
	const rules = [...css.matchAll(/\[data-app-theme\]:is\(([^)]*)\) \{\n\t--held-1: (#[0-9a-f]{6});/g)]
		.map((m) => ({ ids: [...m[1].matchAll(/\[data-app-theme="([a-z-]+)"\]/g)].map((x) => x[1]), first: m[2] }));
	assert(rules.length === 2, `${rules.length} rules for the looks of an app`);
	const of = (mode) => apps.THEMES.filter((t) => t.mode === mode).map((t) => t.id);
	assert(rules[0].first === H.RAMP_STOPS[0] && json(rules[0].ids) === json(of('light')), json(rules[0]));
	assert(rules[1].first !== H.RAMP_STOPS[0] && json(rules[1].ids) === json(of('dark')), json(rules[1]));
	assert(of('light').length + of('dark').length === apps.THEMES.length - 1 && of('page').join() === 'standard');
	// The painter reads the ten by name, and the token of each.
	const paint = src('../src/ui/scenepaint.js');
	assert(/for \(const name of SCENE_COLOURS\) shapes\[name\] = v\(`--shape-\$\{name\}`/.test(paint)
		&& /ramp: rampOf\(scaleTokens\(scale\)\.map\(\(t\) => v\(t, ''\)\), SCALE_STOPS\[scale\] \?\? RAMP_STOPS\),/.test(paint));
});

test('a Scene part and a Profile part are drawn in their own colour scale: their views read it, and read their colours again when it changes', () => {
	const view = src('../src/ui/sceneview.js');
	const profile = src('../src/ui/profileview.js');
	// Every reading of the colours is in the part's scale, and the colours kept are let go of when it is another.
	assert(!/sceneColours\(this\.el\)/.test(view) && (view.match(/sceneColours\(this\.el, this\.cfg\?\.colourScale\)/g) ?? []).length === 10);
	assert(!/profileColours\(this\.el\)/.test(profile) && (profile.match(/profileColours\(this\.el, this\.cfg\?\.colourScale\)/g) ?? []).length === 2);
	const again = /if \(\(this\.cfg\?\.colourScale \?\? 'blue'\) !== \(cfg\.colourScale \?\? 'blue'\)\) this\.colours = null;/;
	assert(again.test(view) && again.test(profile), 'the colours are not read again for another scale');
	// Each part's own setting reaches its view.
	assert((src('../src/ui/appwidgets.js').match(/colourScale: c\.colour_scale \?\? 'blue',/g) ?? []).length === 2);
	// The designer's row: on a Scene part where its picture is of what is held, on a Profile part with its map.
	const designer = src('../src/ui/appdesigner.js');
	assert(/if \(c\.shows !== 'peak_time' && c\.against !== 'kept'\) out\.push\(colourScaleRow\(c\)\);/.test(designer)
		&& /out\.push\(row\('Depth', [\s\S]{0,200}?\n\t\tout\.push\(colourScaleRow\(c\)\);\n\t\}/.test(designer)
		&& /return row\('Colour scale', choice\('colour_scale', apps\.SCENE_COLOUR_SCALES\.map\(\(k\) => \[k, k\]\), c\.colour_scale \?\? 'blue',/.test(designer)
		&& /info\('colour-scale'\)/.test(designer));
});

test('a part draws what is held in a colour scale of its own: one hue each at the blue scale’s lightnesses, light and dark, on the page and in every look', () => {
	const css = src('../css/app.css');
	assert(json(apps.SCENE_COLOUR_SCALES) === '["blue","green","orange","grey"]' && json(Object.keys(H.SCALE_STOPS)) === json(apps.SCENE_COLOUR_SCALES));
	assert(json(H.scaleTokens('blue')) === json([1, 2, 3, 4, 5].map((i) => `--held-${i}`)) && H.scaleTokens('green')[4] === '--held-green-5'
		&& H.scaleTokens('nothing')[0] === '--held-1');
	const L = (hex) => H.oklabOf(hex)[0];
	// Each scale set five times -- the page light and dark twice over, and each kind of look of an app -- in the
	// places the blue one is, the light ones the fallbacks the painter has where the stylesheet gives none.
	const sets = (scale) => [...css.matchAll(new RegExp(`(?:\\t+--held-${scale === 'blue' ? '' : `${scale}-`}[1-5]: #[0-9a-f]{6};\\n){5}`, 'g'))]
		.map((m) => [...m[0].matchAll(/: (#[0-9a-f]{6});/g)].map((x) => x[1]));
	const blue = sets('blue');
	assert(blue.length === 5, `${blue.length} sets of the blue scale`);
	for (const scale of apps.SCENE_COLOUR_SCALES) {
		const got = sets(scale);
		assert(got.length === 5 && json(got[0]) === json(H.SCALE_STOPS[scale]), `${scale}: ${json(got)}`);
		got.forEach((stops, k) => {
			const light = L(stops[0]) > 0.5;
			// From next to the page to far from it: darker step by step on a light page, lighter on a dark one --
			// and at the blue scale's own lightness, step for step, so that a step means as much in each.
			assert(stops.every((s, i) => i === 0 || (light ? L(s) < L(stops[i - 1]) : L(s) > L(stops[i - 1]))), `${scale} ${k}: ${json(stops)}`);
			assert(stops.every((s, i) => Math.abs(L(s) - L(blue[k][i])) < 0.005), `${scale} ${k} is not at the blue scale's lightnesses: ${json(stops)}`);
		});
	}
	// Grey has no hue; the others are one hue each.
	assert(sets('grey').flat().every((s) => Math.hypot(H.oklabOf(s)[1], H.oklabOf(s)[2]) < 0.002));
	const hue = (s) => Math.atan2(H.oklabOf(s)[2], H.oklabOf(s)[1]);
	for (const scale of ['green', 'orange']) {
		const hues = H.SCALE_STOPS[scale].slice(1).map(hue);
		assert(Math.max(...hues) - Math.min(...hues) < 0.08, `${scale} is of more than one hue: ${json(hues)}`);
	}
});

test('the Python package reads a scene by the same numbers and the same lists', () => {
	const py = src('../python/kompartment/scenes.py');
	const number = (name) => Number(new RegExp(`^${name} = ([0-9e]+)$`, 'm').exec(py)?.[1]);
	assert(number('MAX_SCENES') === sc.MAX_SCENES && number('MAX_SHAPES') === sc.MAX_SHAPES && number('MAX_POINTS') === sc.MAX_POINTS
		&& number('REACH') === sc.REACH && number('MAX_SERIES') === apps.MAX_SERIES && number('_NAME_MAX') === 60,
		json(['MAX_SCENES', 'MAX_SHAPES', 'MAX_POINTS', 'REACH', 'MAX_SERIES', '_NAME_MAX'].map(number)));
	const list = (text) => [...text.matchAll(/'([a-z]+)'/g)].map((m) => m[1]);
	assert(json(list(/^SCENE_COLOURS = \[(.*)\]$/m.exec(py)[1])) === json(sc.SCENE_COLOURS));
	const forms = /^FORMS: Dict\[str, str\] = \{(.*)\}$/m.exec(py)[1];
	assert(json([...forms.matchAll(/'([a-z]+)': '([A-Za-z]+)'/g)].map((m) => [m[1], m[2]])) === json(Object.entries(sc.FORMS).map(([k, v]) => [k, v.name])));
	for (const [form, keys] of Object.entries(sc.SHAPE_KEYS)) {
		const line = new RegExp(`^    '${form}': \\[(.*)\\],$`, 'm').exec(py);
		assert(line && json(list(line[1])) === json(keys), `${form}: ${line?.[1]}`);
	}
	// And it says every refusal in the application's words: each sentence an edit throws is in both.
	const js = src('../src/domain/scenes.js');
	const sentences = [...js.matchAll(/throw new Error\((['"`])((?:(?!\1).)*)\1\)/g)].map((m) => m[2]).filter((s) => !s.includes('${'));
	assert(sentences.length >= 12, `${sentences.length} plain refusals found`);
	const said = (s) => py.includes(s) || py.includes(s.replace(/'/g, "\\'"));
	// The table's own are the application's alone.
	const tableOnly = (s) => /is not what a shape shows|not a block, or a block|not a list and an index/.test(s);
	for (const s of sentences) assert(tableOnly(s) || said(s), `the Python package does not say: ${s}`);
});

// --- the bundled examples -------------------------------------------------------------------

test('the bundled examples’ scenes are stored as they are read, every shape of them shows something there is, and a run colours them', () => {
	for (const [file, name, count, view] of [['biosphere.json', 'Section', 4, 'front'], ['landscape.json', 'Landscape', 7, 'plan']]) {
		const raw = example(file);
		const scenes = sc.readScenes(raw);
		assert(json(scenes) === json(raw.scenes), `${file}: reading its scenes changes them`);
		const scene = sc.findScene(scenes, name);
		assert(scene && scene.shapes.length === count, `${file}: ${scene?.shapes.length} shapes`);
		const outputs = outputsOfModel(raw);
		for (const shape of scene.shapes) {
			assert(shape.series?.length && sv.shapeProblem(raw, shape, outputs) === null && sv.shapeProblem(raw, shape, null) === null,
				`${file}: ${shape.id}: ${sv.shapeProblem(raw, shape, outputs)}`);
			assert(sg.volumeOf(shape) > 0, `${file}: ${shape.id} is no solid`);
		}
		// The part of the app that shows it has nothing wrong with it, and is a view every shape is in.
		const part = apps.allComponents(apps.readApp(raw)).map((x) => x.component).find((c) => c.type === 'scene');
		assert(part && part.scene === name && part.view === view && ai.componentProblem(raw, part, outputs) === null
			&& ai.componentProblem(raw, part, null) === null, `${file}: ${part && ai.componentProblem(raw, part, outputs)}`);
		assert(sg.pictureOf(scene.shapes, part.view, part.cut).length === count, `${file}: the part’s view leaves shapes out`);
		assert(ai.appOutputBlocks(raw).length >= 2);
		// A run: every shape has a number at every time, of each nuclide, and something is above zero.
		const r = run(new Project(structuredClone(raw)).toJSON());
		const outs = r.outputs();
		const columns = new Map();
		const column = (i) => { if (!columns.has(i)) columns.set(i, r.series(outs[i])); return columns.get(i); };
		const nuclides = sv.sceneNuclides(outs, scene.shapes);
		assert(nuclides.length === 4 && (!part.nuclide || nuclides.includes(part.nuclide)), `${file}: ${json(nuclides)}`);
		for (const n of [...nuclides, sv.ALL_NUCLIDES]) {
			const picks = sv.scenePicks(outs, scene.shapes, n);
			const { values, top, waiting } = sv.sceneValues(scene.shapes, picks, column, r.t.length, part.per);
			assert(values.size === count && top > 0 && !waiting, `${file}, ${n}: ${values.size} shapes with values, the most ${top}`);
			assert(sv.sceneUnit(outs, picks) === 'Bq', `${file}: ${sv.sceneUnit(outs, picks)}`);
			for (const v of values.values()) assert(v.length === r.t.length && v.every((x) => Number.isFinite(x)), `${file}, ${n}: a value that is no number`);
		}
	}
});

// --- the page -----------------------------------------------------------------------------

test('the view of a scene on a run: its slider is read before the strip is brought up to date, and it is one painter', () => {
	const view = src('../src/ui/sceneview.js');
	// Moving the slider stops a run being played, which writes the time on
	// show back to the slider: the slider is read first, or it could never be moved.
	const handler = /this\.range\.addEventListener\('input', \(\) => \{([\s\S]*?)\n\t\t\}\);/.exec(view)?.[1] ?? '';
	assert(handler.indexOf('this.state.k = Number(this.range.value);') >= 0
		&& handler.indexOf('this.state.k = Number(this.range.value);') < handler.indexOf('this.run(false);'), 'the slider is read after the strip is synced');
	// One scale over the whole run, and one routine for the screen, the saved
	// picture and each picture of a moving one.
	assert(/this\.scale = scaleFor\(this\.spreadOf\(\) === 'over' \? 1 : top, state\.scale \?\? cfg\.scale\);/.test(view), 'the scale is not the run’s');
	assert((view.match(/paintScene\(ctx, w, h, /g) ?? []).length === 3 && /paint: \(ctx\) => paintScene\(ctx, w, h, this\.model\(ctx, w, h, \{ print: true \}\)\)/.test(view)
		&& /paintAt\(ctx, w, h, k, ratio\) \{[\s\S]*?\n\t\t\tpaintScene\(ctx, w, h, this\.model\(ctx, w, h, \{ print: true \}\)\);\n\t\t\treturn true;/.test(view),
		'a saved picture, still or moving, is painted by another routine than the screen');
	// What the viewer chooses is the page's, by the part, and gone with the model.
	const app = src('../src/ui/app.js');
	assert(/appSession: \{ values: new Map\(\), views: new Map\(\), time: \{\}, mode: null, fromDesigner: false \}/.test(app)
		&& /state\.appSession\.views\.clear\(\);/.test(app) && /viewOf: appViewOf,/.test(app), 'a Scene’s time and nuclide are not the session’s');
	// The painter uses no more of a canvas than the SVG writer has.
	const paint = src('../src/ui/scenepaint.js');
	const svgCanvas = src('../src/ui/svgcanvas.js');
	const used = new Set([...paint.matchAll(/\bctx\.([a-zA-Z]+)\(/g)].map((m) => m[1]));
	for (const member of used) assert(new RegExp(`^\\t${member}\\(`, 'm').test(svgCanvas), `the painter calls ctx.${member}, which an SVG picture has not got`);
	assert(used.has('closePath') && used.has('setLineDash') && used.has('measureText') && used.size >= 10, json([...used]));
});

test('the scene editor is a mode of the App designer: an edit a gesture, recorded as the scene’s, and its canvas keeps the keys', () => {
	const editor = src('../src/ui/sceneeditor.js');
	const designer = src('../src/ui/appdesigner.js');
	// The designer draws it where a page is laid out, and gives it its own rows.
	assert(/view\.scene\n\t\t\t\? renderSceneEditor\(sc\.findScene\(scenes, view\.scene\), sceneKit\(\)\)/.test(designer), 'a scene is not drawn in place of a page');
	assert(/edit: \(label, fn, opts = \{\}\) => edit\(label, fn, \{ \.\.\.opts, of: 'a scene' \}\),/.test(designer), 'an edit of a scene is recorded as the app’s');
	assert(/label: `\$\{opts\.of \?\? 'the app'\}: \$\{label\}`/.test(src('../src/ui/app.js')), 'Undo does not say what was edited');
	// A refused edit puts the field back to what the model holds.
	assert(/if \(opts\.of\) oweRedraw\(\);/.test(designer));
	// The canvas is remembered across a redraw as a field is, so the arrow keys go on working after an edit.
	assert(/dataset\.prop = 'scene-canvas'|'data-prop': 'scene-canvas'|prop: 'scene-canvas'/.test(editor), 'the canvas has no name for the designer to refocus');
	// Every edit goes through the domain: the editor writes no scene itself.
	assert(!/raw\.scenes\b/.test(editor) && !/\.shapes\.(push|splice)\(/.test(editor), 'the editor writes the scene itself');
	for (const fn of ['addSceneShape', 'updateSceneShape', 'reformSceneShape', 'removeSceneShapes', 'moveSceneShapes', 'duplicateSceneShapes', 'repeatSceneShape',
		'setSceneTable', 'renameScene', 'duplicateScene', 'removeScene']) {
		assert(new RegExp(`sc\\.${fn}\\(`).test(editor), `the editor never calls ${fn}`);
	}
	// It tells by its hint line and its (i), not by tooltips on the drawing.
	assert(!/\btitle: '/.test(editor.replace(/openModal\(\{[\s\S]*?\}\);/g, '')), 'the editor has a tooltip');
	// A row made of a shape and a table put in the scene's place are to be seen: the view is fitted again
	// where what they made runs out of it, and left alone where it does not.
	assert(/const made = sc\.repeatSceneShape\(raw, name, shape\.id, how\);[\s\S]{0,400}?fitIfOutside\(raw\);/.test(editor), 'a row made out of view is left out of view');
	assert(/sc\.setSceneTable\(raw, name, text\);\s+fitIfOutside\(raw\);/.test(editor), 'a table’s shapes out of view are left out of view');
	assert(/if \(f\[0\] < left \|\| f\[2\] > right \|\| f\[1\] < bottom \|\| f\[3\] > top\) st\.frame = null;/.test(editor), 'the view is fitted whether or not the shapes are in it');
	// A number typed for a row is read when its box is left, and Enter leaves it.
	assert((editor.match(/addEventListener\('keydown', \(ev\) => enterLeaves\(ev, (cut|box)\)\)/g) ?? []).length === 2, 'a box of the editor is not left by Enter');
	// The styles it is drawn with are there.
	const css = src('../css/app.css');
	for (const cls of ['scene-edit-canvas', 'scene-edit-bar', 'scene-shape-row', 'scene-tool', 'scene-row-box', 'scene-table-text', 'scene-view', 'scene-bar', 'appd-scenes']) {
		assert(new RegExp(`\\.${cls}\\b`).test(css), `.${cls} is not styled`);
	}
});
