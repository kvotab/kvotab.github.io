/**
 * Scenes: a model drawn as what it stands for.
 *
 * A compartment model is boxes and arrows, and what it models is a vault in
 * rock, a lake in a valley, a canister in clay. A **scene** places forms in
 * space -- a box, a cylinder, a ring, an outline drawn in plan and raised --
 * each with a position and a size in metres, and says which of the model's
 * series each one shows. After a run a picture of the scene is coloured by
 * what the shapes hold, and a slider moves it through the run's times.
 *
 * **Kept in the model file**, under `scenes`, beside the app and the shapes
 * drawn on the diagram, so a model and its pictures travel as one file and a
 * rename in the model follows into them (`eachReference` in ./apps.js walks a
 * scene's series with an app's). A scene changes no number the model
 * computes, and no engine reads one.
 *
 * **Always in three dimensions.** A shape has a place east, north and up and
 * a size along each, whatever picture is drawn of it: a plan and a section
 * are two views of one scene (./scenegeom.js), and so is anything drawn of it
 * later.
 *
 * **Read, never trusted**, as an app is. `readScenes` keeps only the keys
 * this file defines, holds every number to its range, and reads a form it
 * does not know as nothing at all. Every edit is made on that reading and
 * written back whole. Unlike a reading, an *edit* refuses what it is given
 * wrong -- a radius of nothing, a key a form does not have -- because an edit
 * is made by somebody who should be told.
 *
 * **Small in the file.** A scene of a repository is thousands of shapes, so a
 * shape carries only what is not the default: no `turn` of nothing, no `axis`
 * of a standing cylinder, no empty `series`.
 *
 * This file is pure: scenes as data, and their edits. The geometry is in
 * ./scenegeom.js and what a shape shows of a run in ./scenevalues.js;
 * python/kompartment/scenes.py is the same reading and the same edits.
 */

import { readSeriesRef, renameAppScene, MAX_SERIES } from './apps.js';
import { deriveElements, deriveBlockLists } from './indexlists.js';

/** How many scenes a model may have. */
export const MAX_SCENES = 24;

/** How many shapes one scene may have. */
export const MAX_SHAPES = 5000;

/** How many points an outline may have. */
export const MAX_POINTS = 400;

/** How far from the origin anything may be, and how large, in metres. */
export const REACH = 1e9;

const NAME_MAX = 60;

/** The forms a shape can be, in the order they are offered. */
export const FORMS = {
	box: { name: 'Box' },
	cylinder: { name: 'Cylinder' },
	ring: { name: 'Ring' },
	outline: { name: 'Outline' },
};

/**
 * The colours a shape that shows nothing can be drawn in: the names the
 * shapes on the diagram use (`SHAPE_COLORS` in ./edit.js), each a token the
 * stylesheet resolves per theme.
 */
export const SCENE_COLOURS = [
	'slate', 'blue', 'teal', 'green', 'olive',
	'amber', 'orange', 'red', 'purple', 'brown',
];

/**
 * The keys each form carries besides its id, in the order they are written.
 * The one list of them: `readShape` writes through it and an edit checks
 * against it.
 *
 *   name     what the shape is called on the picture; without one it is
 *            called by what it shows
 *   at       its centre in plan and the level of its underside: east, north
 *            and up
 *   size     a box's lengths east, north and up, before it is turned
 *   radius   a cylinder's or a ring's, and `inner` a ring's bore
 *   height   how far it runs along its axis: its height standing, its length
 *            lying
 *   axis     `x` or `y` for a cylinder or a ring that lies along one
 *   points   an outline in plan, as easts and norths from `at`
 *   turn     degrees about the vertical through `at`, anticlockwise from above
 *   colour   what it is drawn in while it shows nothing
 *   hollow   true where a flat picture draws its outline and not its face,
 *            so that what is under it -- a map, another shape -- is seen
 *   series   what it shows: the model's series it adds up, each
 *            `{block}` or `{block, index}`, as an app's results name them
 */
export const SHAPE_KEYS = {
	box: ['name', 'at', 'size', 'turn', 'colour', 'hollow', 'series'],
	cylinder: ['name', 'at', 'radius', 'height', 'axis', 'turn', 'colour', 'hollow', 'series'],
	ring: ['name', 'at', 'radius', 'inner', 'height', 'axis', 'turn', 'colour', 'hollow', 'series'],
	outline: ['name', 'at', 'points', 'height', 'turn', 'colour', 'hollow', 'series'],
};

/**
 * A map under a scene's plan: a picture held in the file itself, as a data
 * URL of one of `MAP_TYPES`, and no longer than `MAP_MOST` characters -- a
 * model with a map is still a file to send, and a draft the browser keeps
 * (../ui/autosave.js keeps one of three megabytes at most).
 *
 *   src    the picture, `data:image/png;base64,…`
 *   box    where its edges are in the scene: west, south, east and north, in
 *          metres
 *   pale   how far it is drawn towards the ground the picture is on, from
 *          nothing to 0.9, so that the colours of the shapes over it read
 *   grey   true where its colours are drawn as greys
 */
export const MAP_KEYS = ['src', 'box', 'pale', 'grey'];
export const MAP_TYPES = ['image/png', 'image/jpeg', 'image/webp'];
export const MAP_MOST = 2 * 1024 * 1024;
export const MAP_PALEST = 0.9;
const MAP_SRC_RE = /^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/;

const ID_RE = /^[A-Za-z0-9_-]{1,40}$/;
const NUMBERED_RE = /^s(\d{1,9})$/;

const isObject = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

// --- reading ----------------------------------------------------------------------

/** A number within reach, or null. Only a number is one: nothing here is typed text. */
function num(v) {
	return typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= REACH ? v : null;
}

/** A number above zero within reach, or null. */
function positive(v) {
	const n = num(v);
	return n != null && n > 0 ? n : null;
}

/** Text no longer than `max` characters, or nothing for what is not text. */
function text(v, max) {
	if (typeof v !== 'string') return '';
	return v.length > max ? Array.from(v).slice(0, max).join('') : v;
}

/** Three numbers, each `fallback` where the file gives none. */
function triple(v, read, fallback) {
	const list = Array.isArray(v) ? v : [];
	return [read(list[0]) ?? fallback, read(list[1]) ?? fallback, read(list[2]) ?? fallback];
}

/** An outline's points: every pair of numbers there is, as far as an outline goes. */
function readPoints(v) {
	const out = [];
	for (const p of Array.isArray(v) ? v : []) {
		if (out.length >= MAX_POINTS) break;
		if (!Array.isArray(p)) continue;
		const x = num(p[0]);
		const y = num(p[1]);
		if (x != null && y != null) out.push([x, y]);
	}
	return out;
}

function readSeries(v) {
	const out = [];
	for (const s of Array.isArray(v) ? v : []) {
		if (out.length >= MAX_SERIES) break;
		const ref = readSeriesRef(s);
		if (ref) out.push(ref);
	}
	return out;
}

/**
 * One shape, as this file understands it, or null for a form it does not
 * know and for an outline of fewer than three points, which is no shape.
 *
 * Its id is kept where it is one and is empty otherwise: `readScenes` gives
 * every shape of a scene an id of its own once it has read them all.
 */
export function readShape(v) {
	if (!isObject(v)) return null;
	const form = typeof v.form === 'string' && own(FORMS, v.form) ? v.form : null;
	if (!form) return null;
	const out = { id: typeof v.id === 'string' && ID_RE.test(v.id) ? v.id : '' };
	const name = text(v.name, NAME_MAX);
	if (name) out.name = name;
	out.form = form;
	out.at = triple(v.at, num, 0);
	if (form === 'box') {
		out.size = triple(v.size, positive, 1);
	} else if (form === 'outline') {
		out.points = readPoints(v.points);
		if (out.points.length < 3) return null;
		out.height = positive(v.height) ?? 1;
	} else {
		out.radius = positive(v.radius) ?? 0.5;
		if (form === 'ring') {
			const inner = positive(v.inner);
			out.inner = inner != null && inner < out.radius ? inner : out.radius / 2;
		}
		out.height = positive(v.height) ?? 1;
		if (v.axis === 'x' || v.axis === 'y') out.axis = v.axis;
	}
	const turn = num(v.turn);
	if (turn != null && turn !== 0 && Math.abs(turn) <= 360) out.turn = turn;
	if (typeof v.colour === 'string' && SCENE_COLOURS.includes(v.colour)) out.colour = v.colour;
	if (v.hollow === true) out.hollow = true;
	const series = readSeries(v.series);
	if (series.length) out.series = series;
	// More than a shape shows, in a file written by hand or by another tool:
	// the first so many are shown, and the designer says how many were listed
	// (`shapeProblems`). Not a field of the shape, so it is never written back.
	const listed = Array.isArray(v.series) ? v.series.length : 0;
	if (listed > MAX_SERIES) Object.defineProperty(out, 'listed', { value: listed, enumerable: false });
	return out;
}

/** A map's picture as the file holds one, or null for anything else. */
function readMapSrc(v) {
	return typeof v === 'string' && v.length <= MAP_MOST && MAP_SRC_RE.test(v) ? v : null;
}

/** A map's edges: four numbers within reach, the east beyond the west and the north beyond the south; or null. */
function readMapBox(v) {
	if (!Array.isArray(v) || v.length !== 4) return null;
	const box = v.map(num);
	return box.every((n) => n != null) && box[0] < box[2] && box[1] < box[3] ? box : null;
}

/**
 * A map under a scene, as this file understands one, or null: a picture it
 * cannot read, or edges that are not, are no map. How pale it is is held to
 * its range, and nothing is written of a map drawn as it is.
 */
export function readMap(v) {
	if (!isObject(v)) return null;
	const src = readMapSrc(v.src);
	const box = readMapBox(v.box);
	if (!src || !box) return null;
	const out = { src, box };
	const pale = num(v.pale);
	if (pale != null && pale > 0) out.pale = Math.min(pale, MAP_PALEST);
	if (v.grey === true) out.grey = true;
	return out;
}

/** One more than the largest `s<n>` among `ids`. */
function nextNumber(ids) {
	let max = 0;
	for (const id of ids) {
		const m = NUMBERED_RE.exec(id);
		if (m) max = Math.max(max, Number(m[1]));
	}
	return max + 1;
}

function readShapes(v) {
	const out = [];
	for (const s of Array.isArray(v) ? v : []) {
		if (out.length >= MAX_SHAPES) break;
		const shape = readShape(s);
		if (shape) out.push(shape);
	}
	// Ids after the whole scene is read, so a missing or repeated one is
	// given the next free number rather than one a later shape already has.
	const seen = new Set();
	for (const shape of out) {
		if (shape.id && !seen.has(shape.id)) seen.add(shape.id);
		else shape.id = '';
	}
	let next = nextNumber(seen);
	for (const shape of out) if (!shape.id) shape.id = `s${next++}`;
	return out;
}

/** A scene's name as it is kept: trimmed, and no longer than a name is. */
function cleanName(v) {
	return text(typeof v === 'string' ? v.trim() : '', NAME_MAX).trim();
}

/** `wanted` where it is free, and otherwise the first of `wanted 2`, `wanted 3`... that is. */
function freeName(taken, wanted) {
	if (wanted && !taken.has(wanted)) return wanted;
	const base = wanted || 'Scene';
	for (let k = wanted ? 2 : 1; ; k++) {
		const name = `${base} ${k}`;
		if (!taken.has(name)) return name;
	}
}

/**
 * The scenes a model carries, read: every key this file defines and nothing
 * else, every scene with a name of its own and every shape with an id of its
 * own in its scene.
 *
 * @returns {Array<{name: string, shapes: object[], map?: object}>} empty for a
 *   model with none
 */
export function readScenes(raw) {
	const out = [];
	const list = raw?.scenes;
	if (!Array.isArray(list)) return out;
	const taken = new Set();
	for (const s of list) {
		if (out.length >= MAX_SCENES) break;
		if (!isObject(s)) continue;
		const name = freeName(taken, cleanName(s.name));
		taken.add(name);
		const scene = { name, shapes: readShapes(s.shapes) };
		const map = readMap(s.map);
		if (map) scene.map = map;
		out.push(scene);
	}
	return out;
}

/** Whether a model carries a scene with anything in it. */
export function hasScenes(raw) {
	return readScenes(raw).some((s) => s.shapes.length > 0);
}

/** The scene called `name` among scenes read, or null. */
export function findScene(scenes, name) {
	return (scenes ?? []).find((s) => s.name === name) ?? null;
}

/**
 * How many scenes a model has and how many shapes are in them, however they
 * are written. For the line an export writes about what it left out;
 * python/kompartment/io/ecoexport.py counts the same.
 */
export function countScenes(raw) {
	let scenes = 0;
	let shapes = 0;
	for (const s of Array.isArray(raw?.scenes) ? raw.scenes : []) {
		if (!isObject(s)) continue;
		scenes++;
		for (const shape of Array.isArray(s.shapes) ? s.shapes : []) if (isObject(shape)) shapes++;
	}
	return { scenes, shapes };
}

/** What a shape is called where it has no name: what it shows, or nothing. */
export function shapeLabel(shape) {
	if (shape?.name) return shape.name;
	const first = shape?.series?.[0];
	if (!first) return '';
	const index = Object.values(first.index ?? {});
	const label = `${first.block}${index.length ? ` [${index.join(', ')}]` : ''}`;
	return shape.series.length > 1 ? `${label} + ${shape.series.length - 1} more` : label;
}

/**
 * A scene's shapes in groups by what they are called, for choosing many at
 * once: a row of shapes made together -- `Gravel E 01` to `Gravel E 13`,
 * `Layer1` to `Layer5` -- is one group, named by what they are called less
 * the number each ends in. In the order of the scene, each group where its
 * first shape is; a shape called nothing goes by its id.
 *
 * @param {object[]} shapes
 * @param {(shape: object) => string} [labelOf]  what a shape is called
 * @returns {Array<{name: string, shapes: object[]}>}
 */
export function shapeGroups(shapes, labelOf = shapeLabel) {
	const groups = new Map();
	for (const shape of shapes ?? []) {
		const label = String(labelOf(shape) ?? '').trim() || String(shape?.id ?? '');
		const name = label.replace(/[\s_.-]*\d+$/, '').trim() || label;
		let group = groups.get(name);
		if (!group) {
			group = { name, shapes: [] };
			groups.set(name, group);
		}
		group.shapes.push(shape);
	}
	return [...groups.values()];
}

// --- editing ----------------------------------------------------------------------

/**
 * Runs `fn` on the model's scenes, read, and writes them back whole -- or
 * takes the key off a model left with none.
 *
 * Whole for an app's reason: a partial write into whatever the file held
 * would be the one path by which a key the reader dropped could survive.
 *
 * @template T
 * @param {object} raw  the model
 * @param {(scenes: object[]) => T} fn
 * @returns {T}
 */
export function editScenes(raw, fn) {
	const scenes = readScenes(raw);
	const out = fn(scenes);
	if (scenes.length) raw.scenes = scenes;
	else delete raw.scenes;
	return out;
}

function sceneNamed(scenes, name) {
	const scene = findScene(scenes, name);
	if (!scene) throw new Error(`There is no scene called '${name}'.`);
	return scene;
}

function shapeIn(scene, id) {
	const at = scene.shapes.findIndex((s) => s.id === id);
	if (at < 0) throw new Error(`'${scene.name}' has no shape '${id}'.`);
	return at;
}

/** Adds a scene and returns its name: the one asked for, or `Scene 1`, `Scene 2`... */
export function addScene(raw, name = '') {
	return editScenes(raw, (scenes) => {
		if (scenes.length >= MAX_SCENES) throw new Error(`A model holds at most ${MAX_SCENES} scenes.`);
		const wanted = cleanName(name);
		if (wanted && findScene(scenes, wanted)) throw new Error(`There is already a scene called '${wanted}'.`);
		const made = freeName(new Set(scenes.map((s) => s.name)), wanted);
		scenes.push({ name: made, shapes: [] });
		return made;
	});
}

/** Renames a scene, and follows the rename into the parts of the app that show it. */
export function renameScene(raw, from, to) {
	const made = editScenes(raw, (scenes) => {
		const scene = sceneNamed(scenes, from);
		const wanted = cleanName(to);
		if (!wanted) throw new Error('A scene needs a name.');
		if (wanted !== scene.name && findScene(scenes, wanted)) {
			throw new Error(`There is already a scene called '${wanted}'.`);
		}
		scene.name = wanted;
		return wanted;
	});
	if (made !== from) renameAppScene(raw, from, made);
	return made;
}

/** Takes a scene off the model. A part of the app that showed it is left saying so. */
export function removeScene(raw, name) {
	return editScenes(raw, (scenes) => {
		sceneNamed(scenes, name);
		scenes.splice(scenes.findIndex((s) => s.name === name), 1);
		return true;
	});
}

/** Copies a scene, shapes, map and all, and returns the copy's name. */
export function duplicateScene(raw, name) {
	return editScenes(raw, (scenes) => {
		const scene = sceneNamed(scenes, name);
		if (scenes.length >= MAX_SCENES) throw new Error(`A model holds at most ${MAX_SCENES} scenes.`);
		const made = freeName(new Set(scenes.map((s) => s.name)), cleanName(`${text(scene.name, NAME_MAX - 6)} copy`));
		const copy = { name: made, shapes: readShapes(scene.shapes) };
		if (scene.map) copy.map = readMap(scene.map);
		scenes.splice(scenes.indexOf(scene) + 1, 0, copy);
		return made;
	});
}

/**
 * Puts a map under a scene's plan, or changes the one there: what is given
 * of `MAP_KEYS` replaces what was, and a scene with no map yet needs its
 * picture and its edges. `null` takes the map away. Returns whether the scene
 * has one after.
 *
 * @param {object|null} patch  `{src, box, pale, grey}`, or some of them
 */
export function setSceneMap(raw, scene, patch) {
	if (patch !== null && !isObject(patch)) throw new Error('A map is its picture, its edges, and how pale and how grey it is drawn.');
	const given = patch ?? {};
	for (const key of Object.keys(given)) {
		if (!MAP_KEYS.includes(key)) throw new Error(`A map has no '${key}'.`);
	}
	const has = (key) => own(given, key);
	if (has('src') && !readMapSrc(given.src)) {
		throw new Error(`A map is a picture held in the file: a PNG, a JPEG or a WebP, as a data URL of at most ${MAP_MOST / 1048576} MB.`);
	}
	if (has('box') && !readMapBox(given.box)) {
		throw new Error("A map's edges are four numbers in metres, west, south, east and north, the east beyond the west and the north beyond the south.");
	}
	if (has('pale') && !(isNumber(given.pale) && given.pale >= 0 && given.pale <= MAP_PALEST)) {
		throw new Error(`How pale a map is drawn is a number from 0, as it is, to ${MAP_PALEST}.`);
	}
	if (has('grey') && typeof given.grey !== 'boolean') throw new Error('Whether a map is drawn in greys is true or false.');
	return editScenes(raw, (scenes) => {
		const target = sceneNamed(scenes, scene);
		if (patch === null) {
			delete target.map;
			return false;
		}
		if (!target.map && !(has('src') && has('box'))) throw new Error(`'${target.name}' has no map yet: give its picture and its edges.`);
		target.map = readMap({ ...target.map, ...given });
		return true;
	});
}

const isNumber = (v) => num(v) != null;
const isTriple = (v, ok) => Array.isArray(v) && v.length === 3 && v.every(ok);

/**
 * What an edit asks of a shape, checked: every key one the form has, and
 * every value one the reader would keep as it is. Throws for the first that
 * is not, in the order of `SHAPE_KEYS`.
 *
 * @param {string} form
 * @param {object} patch  what the edit gives
 * @param {object|null} now  the shape as it is, for an edit of one
 */
function checked(form, patch, now) {
	const given = isObject(patch) ? patch : {};
	for (const key of Object.keys(given)) {
		if (!SHAPE_KEYS[form].includes(key)) {
			throw new Error(`${form === 'outline' ? 'An' : 'A'} ${FORMS[form].name.toLowerCase()} has no '${key}'.`);
		}
	}
	const has = (key) => own(given, key);
	if (has('name') && typeof given.name !== 'string') throw new Error("A shape's name is text.");
	if (has('at') && !isTriple(given.at, isNumber)) {
		throw new Error("A shape's place is three numbers: east, north and up, in metres.");
	}
	if (has('size') && !isTriple(given.size, (x) => positive(x) != null)) {
		throw new Error("A box's size is three numbers above zero: east, north and up, in metres.");
	}
	if (has('radius') && positive(given.radius) == null) throw new Error('A radius has to be above zero.');
	if (form === 'ring' && (has('inner') || (has('radius') && now))) {
		const radius = has('radius') ? given.radius : now?.radius;
		const inner = has('inner') ? given.inner : now?.inner;
		if (positive(inner) == null || !(inner < (radius ?? 0.5))) {
			throw new Error("A ring's bore has to be above zero and narrower than the ring.");
		}
	}
	if (has('height') && positive(given.height) == null) throw new Error('A height has to be above zero.');
	if (has('axis') && !['x', 'y', 'z'].includes(given.axis)) {
		throw new Error('A shape lies along x or y, or stands on z.');
	}
	if (has('points')) {
		const pts = given.points;
		const ok = Array.isArray(pts) && pts.length >= 3 && pts.length <= MAX_POINTS
			&& pts.every((p) => Array.isArray(p) && p.length === 2 && p.every(isNumber));
		if (!ok) {
			throw new Error(`An outline is three points or more, and ${MAX_POINTS} at most, each an east and a north in metres.`);
		}
	}
	if (has('turn') && !(isNumber(given.turn) && Math.abs(given.turn) <= 360)) {
		throw new Error('A turn is in degrees, from -360 to 360.');
	}
	if (has('colour') && given.colour !== '' && given.colour != null && !SCENE_COLOURS.includes(given.colour)) {
		throw new Error(`'${given.colour}' is not a colour a shape can be (${SCENE_COLOURS.join(', ')}).`);
	}
	if (has('hollow') && typeof given.hollow !== 'boolean') throw new Error('Whether a shape is drawn as its outline alone is true or false.');
	if (has('series')) {
		const list = given.series;
		const ok = Array.isArray(list) && list.length <= MAX_SERIES && list.every((s) => readSeriesRef(s));
		if (!ok) {
			throw new Error(`What a shape shows is a list of at most ${MAX_SERIES} series, each {block} or {block, index}.`);
		}
	}
	return given;
}

/**
 * Adds a shape to a scene and returns its id.
 *
 * `props` are the form's own keys (`SHAPE_KEYS`); what is not given is the
 * form's default -- a box of a metre each way, a cylinder a metre across and
 * a metre high -- at the origin. An outline has no default: it needs its
 * points.
 */
export function addSceneShape(raw, scene, form, props = {}) {
	if (typeof form !== 'string' || !own(FORMS, form)) throw new Error(`There is no form called '${form}'.`);
	return editScenes(raw, (scenes) => {
		const target = sceneNamed(scenes, scene);
		if (target.shapes.length >= MAX_SHAPES) throw new Error(`A scene holds at most ${MAX_SHAPES} shapes.`);
		const shape = readShape({ ...checked(form, props, null), form });
		if (!shape) throw new Error('An outline needs its points: three or more, each an east and a north in metres.');
		shape.id = `s${nextNumber(target.shapes.map((s) => s.id))}`;
		target.shapes.push(shape);
		return shape.id;
	});
}

/**
 * Changes some of a shape's settings. Its form and its id are not settings:
 * see `reformSceneShape` for the first.
 */
export function updateSceneShape(raw, scene, id, patch) {
	return editScenes(raw, (scenes) => {
		const target = sceneNamed(scenes, scene);
		const at = shapeIn(target, id);
		const now = target.shapes[at];
		target.shapes[at] = readShape({ ...now, ...checked(now.form, patch, now), form: now.form, id: now.id });
		return true;
	});
}

/**
 * Makes a box, a cylinder or a ring one of the other two, keeping its place,
 * its name and what it shows, and as near its size as the new form has: a
 * cylinder as wide as the box's narrower side, a box round the cylinder. An
 * outline is drawn, not sized, and is neither made of one nor into one.
 */
export function reformSceneShape(raw, scene, id, form) {
	if (!['box', 'cylinder', 'ring'].includes(form)) {
		throw new Error('A shape can be made a box, a cylinder or a ring.');
	}
	return editScenes(raw, (scenes) => {
		const target = sceneNamed(scenes, scene);
		const at = shapeIn(target, id);
		const now = target.shapes[at];
		if (now.form === 'outline') throw new Error('An outline is drawn, not sized: it stays an outline.');
		if (now.form === form) return false;
		const next = {
			id: now.id, name: now.name, form, at: now.at, turn: now.turn, colour: now.colour, hollow: now.hollow, series: now.series,
		};
		if (form === 'box') {
			const across = 2 * now.radius;
			if (now.axis === 'x') next.size = [now.height, across, across];
			else if (now.axis === 'y') next.size = [across, now.height, across];
			else next.size = [across, across, now.height];
		} else {
			if (now.form === 'box') {
				next.radius = Math.min(now.size[0], now.size[1]) / 2;
				next.height = now.size[2];
			} else {
				next.radius = now.radius;
				next.height = now.height;
				next.axis = now.axis;
			}
			if (form === 'ring') next.inner = next.radius / 2;
		}
		target.shapes[at] = readShape(next);
		return true;
	});
}

/** Takes shapes off a scene, and returns how many there were. */
export function removeSceneShapes(raw, scene, ids) {
	return editScenes(raw, (scenes) => {
		const target = sceneNamed(scenes, scene);
		const gone = new Set(ids);
		const before = target.shapes.length;
		target.shapes = target.shapes.filter((s) => !gone.has(s.id));
		return before - target.shapes.length;
	});
}

/**
 * A coordinate after arithmetic, on a whole micrometre: a tenth of a metre
 * and two tenths make three tenths, not 0.30000000000000004.
 */
function tidy(v) {
	return Math.round(v * 1e6) / 1e6 + 0;
}

/** A place moved by `by`, held within reach. */
function moved(at, by, times = 1) {
	return at.map((c, i) => {
		const to = tidy(c + times * by[i]);
		if (!(Math.abs(to) <= REACH)) throw new Error('That is further than a scene reaches.');
		return to;
	});
}

function checkedStep(by) {
	if (!isTriple(by, isNumber)) throw new Error('A move is three numbers: east, north and up, in metres.');
	return by;
}

/** Moves shapes by so much east, north and up. */
export function moveSceneShapes(raw, scene, ids, by) {
	checkedStep(by);
	return editScenes(raw, (scenes) => {
		const target = sceneNamed(scenes, scene);
		const which = new Set(ids);
		let n = 0;
		for (const shape of target.shapes) {
			if (!which.has(shape.id)) continue;
			shape.at = moved(shape.at, by);
			n++;
		}
		return n;
	});
}

/**
 * Copies shapes within their scene, each copy so much east, north and up of
 * what it copies, and returns the copies' ids.
 */
export function duplicateSceneShapes(raw, scene, ids, by = [0, 0, 0]) {
	checkedStep(by);
	return editScenes(raw, (scenes) => {
		const target = sceneNamed(scenes, scene);
		const which = new Set(ids);
		const copies = [];
		let next = nextNumber(target.shapes.map((s) => s.id));
		for (const shape of target.shapes) {
			if (!which.has(shape.id)) continue;
			if (target.shapes.length + copies.length >= MAX_SHAPES) {
				throw new Error(`A scene holds at most ${MAX_SHAPES} shapes.`);
			}
			copies.push({ ...readShape(shape), id: `s${next++}`, at: moved(shape.at, by) });
		}
		target.shapes.push(...copies);
		return copies.map((s) => s.id);
	});
}

/** The names of an index list's indices, in its order; null for a list the model has not got. */
function indicesOf(raw, name) {
	const lists = deriveBlockLists(deriveElements(Array.isArray(raw?.index_lists) ? raw.index_lists : []), raw);
	const list = lists.find((l) => l?.name === name);
	if (!list) return null;
	return (Array.isArray(list.indices) ? list.indices : [])
		.map((i) => (typeof i === 'string' ? i : i?.name))
		.filter((n) => typeof n === 'string');
}

/**
 * Makes a row of a shape: `count` of it in all, each `step` east, north and
 * up of the one before, and returns the ids of the ones made.
 *
 * `along` names an index list, for the row that a list is: ten packages down
 * a tunnel, each shape showing the next package. Every series of the shape
 * that names an index of that list is moved one index on for each step, and
 * the row ends where the list does.
 *
 * @param {{count: number, step: number[], along?: string}} how
 */
export function repeatSceneShape(raw, scene, id, how) {
	const count = how?.count;
	if (!Number.isInteger(count) || count < 2 || count > MAX_SHAPES) {
		throw new Error(`A row is of two shapes or more, and ${MAX_SHAPES} at most.`);
	}
	const step = checkedStep(how.step);
	const along = how.along ?? '';
	let indices = null;
	if (along) {
		indices = indicesOf(raw, along);
		if (!indices) throw new Error(`The model has no index list called '${along}'.`);
	}
	return editScenes(raw, (scenes) => {
		const target = sceneNamed(scenes, scene);
		const at = shapeIn(target, id);
		const first = target.shapes[at];
		let room = count - 1;
		if (indices) {
			const from = (first.series ?? [])
				.filter((s) => s.index && own(s.index, along))
				.map((s) => indices.indexOf(s.index[along]));
			if (!from.length || from.some((k) => k < 0)) {
				throw new Error(`Choose which of '${along}' the shape shows first: the row steps on from it.`);
			}
			room = Math.min(room, indices.length - 1 - Math.max(...from));
		}
		if (target.shapes.length + room > MAX_SHAPES) throw new Error(`A scene holds at most ${MAX_SHAPES} shapes.`);
		let next = nextNumber(target.shapes.map((s) => s.id));
		const made = [];
		for (let k = 1; k <= room; k++) {
			const copy = { ...readShape(first), id: `s${next++}`, at: moved(first.at, step, k) };
			if (indices && copy.series) {
				for (const s of copy.series) {
					if (s.index && own(s.index, along)) s.index[along] = indices[indices.indexOf(s.index[along]) + k];
				}
			}
			made.push(copy);
		}
		target.shapes.splice(at + 1, 0, ...made);
		return made.map((s) => s.id);
	});
}

// --- a scene as a table --------------------------------------------------------------

/**
 * The columns of a scene written as a table, in order: one row a shape. What
 * a spreadsheet holds of a scene, and what one can be typed in as.
 */
export const TABLE_COLUMNS = [
	'name', 'form', 'x', 'y', 'z', 'dx', 'dy', 'dz', 'radius', 'inner', 'height',
	'axis', 'turn', 'points', 'colour', 'hollow', 'shows',
];

const UNSAFE_IN_SHOWS = /[;,=[\]\t\r\n"]/;

/** What a shape shows, as a cell: `Waste [Package=p1]; Backfill`. */
function showsText(series) {
	const plain = (s) => !UNSAFE_IN_SHOWS.test(s) && s === s.trim() && s !== '';
	const safe = series.every((ref) => plain(ref.block)
		&& Object.entries(ref.index ?? {}).every(([l, i]) => plain(l) && plain(i)));
	// A name with the cell's own punctuation in it is written as the file writes it.
	if (!safe) return JSON.stringify(series);
	return series.map((ref) => {
		const index = Object.entries(ref.index ?? {});
		return index.length ? `${ref.block} [${index.map(([l, i]) => `${l}=${i}`).join(', ')}]` : ref.block;
	}).join('; ');
}

const cell = (v) => String(v ?? '').replace(/[\t\r\n]+/g, ' ');

/**
 * A scene as a table: tab-separated text under a row of column names, which
 * is what a spreadsheet takes pasted and gives back copied.
 */
export function sceneTable(scene) {
	const rows = [TABLE_COLUMNS.join('\t')];
	for (const s of scene?.shapes ?? []) {
		const row = {
			name: s.name ?? '',
			form: s.form,
			x: s.at[0],
			y: s.at[1],
			z: s.at[2],
			axis: s.axis ?? '',
			turn: s.turn ?? '',
			colour: s.colour ?? '',
			hollow: s.hollow ? 'yes' : '',
			shows: s.series?.length ? showsText(s.series) : '',
		};
		if (s.form === 'box') [row.dx, row.dy, row.dz] = s.size;
		else {
			row.height = s.height;
			if (s.form === 'outline') row.points = s.points.map((p) => `${p[0]} ${p[1]}`).join('; ');
			else row.radius = s.radius;
			if (s.form === 'ring') row.inner = s.inner;
		}
		rows.push(TABLE_COLUMNS.map((c) => cell(row[c])).join('\t'));
	}
	return `${rows.join('\n')}\n`;
}

const NUMBER_RE = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/;

/**
 * A number as a spreadsheet writes one, here or where a comma is the decimal
 * sign: `1.5`, `1,5`, `1 000,5`, with either minus. Undefined for an empty
 * cell and NaN for what is no number.
 */
function cellNumber(v) {
	let s = String(v ?? '').replace(/[\s\u00a0\u202f]/g, '').replace(/\u2212/g, '-');
	if (!s) return undefined;
	if (s.includes(',') && !s.includes('.')) s = s.replace(',', '.');
	return NUMBER_RE.test(s) ? Number(s) : NaN;
}

/** What a cell says a shape shows, as series; throws for what cannot be read. */
function showsOf(v) {
	const s = String(v ?? '').trim();
	if (!s) return [];
	if (s.startsWith('[') || s.startsWith('{')) {
		let parsed;
		try { parsed = JSON.parse(s); } catch { throw new Error(`'${s}' is not what a shape shows.`); }
		return Array.isArray(parsed) ? parsed : [parsed];
	}
	return s.split(';').map((part) => part.trim()).filter(Boolean).map((part) => {
		const m = /^([^[\]]*?)\s*(?:\[([^[\]]*)\])?$/.exec(part);
		if (!m || !m[1]) throw new Error(`'${part}' is not a block, or a block and its indices as 'Block [List=index]'.`);
		if (m[2] == null) return { block: m[1] };
		const index = {};
		for (const pair of m[2].split(',')) {
			const eq = pair.indexOf('=');
			const list = eq > 0 ? pair.slice(0, eq).trim() : '';
			const name = eq > 0 ? pair.slice(eq + 1).trim() : '';
			if (!list || !name) throw new Error(`'${pair.trim()}' is not a list and an index, as 'List=index'.`);
			index[list] = name;
		}
		return { block: m[1], index };
	});
}

/** A cell as a spreadsheet quotes one that holds a quote: unwrapped. */
function unquoted(v) {
	const s = String(v ?? '');
	return s.length >= 2 && s.startsWith('"') && s.endsWith('"') ? s.slice(1, -1).replace(/""/g, '"') : s;
}

/**
 * Reads a table of shapes: tab-separated rows under a row of column names,
 * in any order and with any left out but `form`.
 *
 * @returns {{shapes: object[], problems: string[]}} the shapes it could read,
 *   each with its id, and what is wrong with the rows it could not, by row
 */
export function readSceneTable(tableText) {
	const lines = String(tableText ?? '').split(/\r\n|\n|\r/)
		.map((line) => line.split('\t').map(unquoted));
	const filled = (cells) => cells.some((c) => c.trim() !== '');
	const head = lines.findIndex(filled);
	const shapes = [];
	const problems = [];
	if (head < 0) return { shapes, problems };
	const columns = lines[head].map((c) => c.trim().toLowerCase());
	if (!columns.includes('form')) {
		problems.push(`The first row names the columns, and one of them is 'form': ${TABLE_COLUMNS.join(', ')}.`);
		return { shapes, problems };
	}
	for (const c of columns) {
		if (c && !TABLE_COLUMNS.includes(c)) problems.push(`There is no column called '${c}'.`);
	}
	for (let r = head + 1; r < lines.length; r++) {
		if (!filled(lines[r])) continue;
		const where = `Row ${r + 1}`;
		if (shapes.length >= MAX_SHAPES) {
			problems.push(`${where}: a scene holds at most ${MAX_SHAPES} shapes.`);
			break;
		}
		const get = (name) => {
			const at = columns.indexOf(name);
			return at < 0 ? '' : (lines[r][at] ?? '').trim();
		};
		try {
			const form = get('form').toLowerCase();
			if (!own(FORMS, form)) {
				const forms = Object.keys(FORMS).join(', ');
				throw new Error(form ? `'${get('form')}' is not a form (${forms}).` : `No form is given (${forms}).`);
			}
			const number = (name) => {
				const n = cellNumber(get(name));
				if (Number.isNaN(n)) throw new Error(`'${get(name)}' in '${name}' is not a number.`);
				return n;
			};
			const props = { at: [number('x') ?? 0, number('y') ?? 0, number('z') ?? 0] };
			const put = (key, value) => { if (value !== undefined && value !== '') props[key] = value; };
			put('name', get('name'));
			if (form === 'box') {
				props.size = [number('dx') ?? 1, number('dy') ?? 1, number('dz') ?? 1];
			} else {
				put('height', number('height'));
				if (form === 'outline') {
					props.points = get('points').split(';').map((p) => p.trim()).filter(Boolean).map((p) => {
						const pair = p.split(/\s+/).map(cellNumber);
						if (pair.length !== 2 || pair.some((n) => n === undefined || Number.isNaN(n))) {
							throw new Error(`'${p}' in 'points' is not an east and a north.`);
						}
						return pair;
					});
				} else {
					put('radius', number('radius'));
					put('axis', get('axis').toLowerCase());
				}
				if (form === 'ring') put('inner', number('inner'));
			}
			put('turn', number('turn'));
			put('colour', get('colour').toLowerCase());
			const hollow = get('hollow').toLowerCase();
			if (['yes', 'true', '1', 'x'].includes(hollow)) props.hollow = true;
			else if (hollow && !['no', 'false', '0'].includes(hollow)) throw new Error(`'${get('hollow')}' in 'hollow' is not yes or no.`);
			const series = showsOf(get('shows'));
			if (series.length) props.series = series;
			const shape = readShape({ ...checked(form, props, null), form });
			if (!shape) throw new Error('An outline needs its points: three or more, each an east and a north in metres.');
			shape.id = `s${shapes.length + 1}`;
			shapes.push(shape);
		} catch (err) {
			problems.push(`${where}: ${err.message}`);
		}
	}
	return { shapes, problems };
}

/**
 * Makes a scene's shapes the ones a table holds. Nothing is changed where
 * any row could not be read: the problems come back instead.
 *
 * @returns {{ok: boolean, count: number, problems: string[]}}
 */
export function setSceneTable(raw, scene, tableText) {
	const { shapes, problems } = readSceneTable(tableText);
	if (problems.length) return { ok: false, count: 0, problems };
	return editScenes(raw, (scenes) => {
		sceneNamed(scenes, scene).shapes = shapes;
		return { ok: true, count: shapes.length, problems: [] };
	});
}
