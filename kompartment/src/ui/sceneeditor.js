/**
 * Drawing a scene: its shapes on the left, the drawing in the middle, and
 * the settings of whatever is selected on the right.
 *
 * A scene is the model drawn as what it stands for (../domain/scenes.js),
 * and it is drawn in the App designer tab, on a tab of its own beside the
 * app's pages (./appdesigner.js, which hands this the rows its settings form
 * is made of -- `kit`). What a scene looks like with a run on it is the
 * Scene part's business (./sceneview.js); here the shapes are placed.
 *
 * **Drawn in plan, sized in numbers.** A form chosen on the left is dragged
 * out on the plan -- a box from corner to corner, a cylinder from its centre,
 * an outline corner by corner -- and lands with the height of the last one.
 * In every flat view a shape is moved by dragging it and sized by the handles
 * on its sides, on a grid that follows the zoom; and its place and its size
 * are boxes on the right, for the numbers a drawing was made from.
 *
 * **Drawn over a map.** A scene may have a map under its plan -- a site map,
 * a drawing -- placed by its edges in metres (./scenemap.js): drawn under
 * the plan here, to draw the shapes over, and under every plan of the scene
 * an app shows. A shape drawn hollow is its outline alone, so the map is
 * seen through it.
 *
 * **Looked at in three dimensions.** The fourth view is the scene as solids
 * (./scenespace.js), turned by dragging it: for seeing that what was drawn
 * stands where it should, and for choosing a shape on it. Nothing is drawn or
 * moved there -- a drag across a picture seen aslant says no one place.
 *
 * **Every change is an edit of the model**, made once, when a gesture ends:
 * the undo stack records it and the tab is drawn again from the model. While
 * a shape is being dragged what is drawn is a preview, and Esc drops it.
 *
 * **Where the drawing is looked at from, how close, what is selected and
 * which form is in hand are this tab's**, kept here and saved nowhere.
 */

import { asTyped, el, svg } from './parts.js';
import { enterTakes } from './keyboard.js';
import { openModal } from './modal.js';
import { freshCanvas } from './canvasparts.js';
import { wheelPixels } from './wheel.js';
import { pinchOf } from './touch.js';
import { readNumber } from './readnum.js';
import { dialogInfo } from './dialoginfo.js';
import * as sc from '../domain/scenes.js';
import {
	VIEWS, pictureOf, frameOf, outlineOf, boxOf, reachOf,
} from '../domain/scenegeom.js';
import { CUT_AXES, cutPlane } from '../domain/scenecamera.js';
import { shapeProblems } from '../domain/scenevalues.js';
import {
	sceneColours, washOf, viewport, shapeAt, placeLabels, paintScene, paintOver, paintNote, niceBelow,
} from './scenepaint.js';
import { pictureLabel, SPACE } from './sceneview.js';
import {
	SpacePicture, lookAt, lookText, pressOf, draggedLook, wheeledLook, keyedLook, spaceTrouble, NO_SPACE, pinchedLook,
} from './scenespace.js';
import { renderer } from './scene3d.js';
import { mapPicture, mapFromFile, mapBoxIn, sizeText } from './scenemap.js';

/** What an empty scene is drawn on: twenty metres by fifteen about the origin. */
const EMPTY_FRAME = [-10, -7.5, 10, 7.5];

/** How far the pointer moves before a press is a drag, in pixels. */
const SLOP = 4;

/** How long a picture being zoomed or turned by keys stands still before its names are placed again. */
const SETTLE_MS = 160;

/** A handle's side, in pixels, and how near it a press takes it. */
const HANDLE = 7;
const GRAB = 8;
/** And how near a finger has to be, which hides what it is put on. */
const FINGER_GRAB = 20;

/** How many shapes the list on the left names: the rest are chosen on the drawing. */
const LIST_MAX = 300;

/** Which of a place's three numbers each axis is. */
const AXIS = { x: 0, y: 1, z: 2 };
const AXIS_WORD = { x: 'east', y: 'north', z: 'up' };

/** What a cut of each view is a cut at. */
const CUT_LABEL = { plan: 'Cut at level', front: 'Cut north at', side: 'Cut east at' };

/** The tab's own: where it looks from, what is in hand, what is selected. */
const st = {
	scene: null,
	selected: new Set(),
	tool: null,
	view: 'plan',
	cut: null,
	zoom: 1,
	pan: [0, 0],
	frame: null,
	frameFor: '',
	/** The height a shape drawn next is given: the last one drawn or typed. */
	height: null,
	/** A row being set up: `{count, step, along}`, and the shape it is of. */
	row: null,
	rowOf: null,
	/** In three dimensions: where the scene is looked at from, and the axis it is cut across. */
	look: null,
	cutAxis: 'z',
};

/** What is on screen now: the scene as read, the canvas, and a gesture in hand. */
let live = null;

/** The scene in three dimensions, kept from one drawing of the tab to the next: its surfaces are on the card. */
let space = null;

/** The card has given its surface back: the picture is drawn again. */
const again = () => paintSoon();

/** Forgets everything of the tab's: a different model has arrived. */
export function resetSceneEditor() {
	live?.observer?.disconnect();
	clearTimeout(live?.settling);
	live = null;
	space?.destroy();
	space = null;
	Object.assign(st, {
		scene: null, selected: new Set(), tool: null, view: 'plan', cut: null,
		zoom: 1, pan: [0, 0], frame: null, frameFor: '', height: null, row: null, rowOf: null,
		look: null, cutAxis: 'z',
	});
}

/** Sets what the editor has selected, for whoever opens it on something. */
export function sceneEditorKeeps({ selected = [] } = {}) {
	st.selected = new Set(selected);
}

const tidy = (v) => Math.round(v * 1e6) / 1e6 + 0;

/**
 * Draws the editor for a scene.
 *
 * @param {object} scene  the scene, as ../domain/scenes.js reads it
 * @param {object} kit  what the designer provides: see `sceneKit` there
 * @returns {HTMLElement}
 */
export function renderSceneEditor(scene, kit) {
	live?.observer?.disconnect();
	if (live?.raf) cancelAnimationFrame(live.raf);
	clearTimeout(live?.settling);
	if (st.scene !== scene.name) {
		Object.assign(st, {
			scene: scene.name, selected: new Set(), tool: null, cut: null, frame: null, row: null, rowOf: null, look: null,
		});
	}
	const ids = new Set(scene.shapes.map((s) => s.id));
	for (const id of [...st.selected]) if (!ids.has(id)) st.selected.delete(id);
	if (st.view !== 'plan') st.tool = null;
	const problems = shapeProblems(kit.raw(), scene.shapes, kit.outputs());
	live = {
		scene, kit, problems, gesture: null, preview: null, draft: null, colours: null, raf: 0, settling: 0, places: null, placedFor: '',
	};
	const body = el('div', { className: 'appd-body scene-editor' });
	body.append(shapesColumn(), drawingColumn(), settingsColumn());
	return body;
}

// --- editing ---------------------------------------------------------------------------

/** One edit of the scene on screen, recorded. */
function change(label, fn, opts = {}) {
	const { kit } = live;
	const name = st.scene;
	return kit.edit(label, (raw) => fn(raw, name), opts);
}

/**
 * Fits the view again where an edit has made something that runs out of it:
 * a row made of a shape, or a table put in the scene's place, is to be seen.
 * An edit whose shapes are all in view leaves the view where it was put.
 *
 * @param {object} raw  the model, as the edit has left it
 */
function fitIfOutside(raw) {
	if (st.view === SPACE) {
		// In three dimensions a picture is fitted to the scene whole: seen from as far off again, it shows what was made.
		if (st.look) st.look = { ...st.look, zoom: 1, pan: [0, 0] };
		return;
	}
	const { port, canvas } = live ?? {};
	const f = frameOf(sc.findScene(sc.readScenes(raw), st.scene)?.shapes ?? [], st.view);
	if (!f) return;
	if (!port || !canvas) { st.frame = null; return; }
	const [left, right] = [port.X(0), port.X(canvas.clientWidth)];
	const [bottom, top] = [port.Y(canvas.clientHeight), port.Y(0)];
	if (f[0] < left || f[2] > right || f[1] < bottom || f[3] > top) st.frame = null;
}

function selectOnly(ids) {
	live.kit.leaveField();
	st.selected = new Set(ids);
	if (st.rowOf && !st.selected.has(st.rowOf)) { st.row = null; st.rowOf = null; }
	refreshSelection();
}

/** The list and the settings, brought up to what is selected; the drawing with them. */
function refreshSelection() {
	const body = live.body;
	if (!body) return;
	for (const b of body.querySelectorAll('.scene-shape-row')) {
		b.classList.toggle('is-on', st.selected.has(b.dataset.shape));
	}
	body.querySelector('.appd-props')?.replaceWith(settingsColumn());
	paintSoon();
}

function picked() {
	return live.scene.shapes.filter((s) => st.selected.has(s.id));
}

function removeSelected() {
	const ids = [...st.selected];
	if (!ids.length) return;
	change(ids.length === 1 ? 'delete a shape' : 'delete shapes', (raw, name) => {
		sc.removeSceneShapes(raw, name, ids);
		st.selected = new Set();
	});
}

function duplicateSelected() {
	const ids = [...st.selected];
	if (!ids.length) return;
	const step = gridStep();
	const by = [0, 0, 0];
	// A step across the view and down it; in three dimensions, as on the plan.
	const v = VIEWS[st.view] ?? VIEWS.plan;
	by[AXIS[v.across]] = step;
	by[AXIS[v.up]] = -step;
	change(ids.length === 1 ? 'duplicate a shape' : 'duplicate shapes', (raw, name) => {
		st.selected = new Set(sc.duplicateSceneShapes(raw, name, ids, by));
	});
}

// --- the shapes, on the left --------------------------------------------------------------

const FORM_ICONS = {
	box: 'M3 4h10v8H3z',
	cylinder: 'M3 5a5 2 0 1 0 10 0a5 2 0 1 0-10 0M3 5v6a5 2 0 0 0 10 0V5',
	ring: 'M8 2.5a5.5 5.5 0 1 0 .01 0M8 5.5a2.5 2.5 0 1 0 .01 0',
	outline: 'M3 12l1-7 5-2 4 4-2 6z',
};

function formIcon(form) {
	const pic = svg('svg', { viewBox: '0 0 16 16', width: 16, height: 16, 'aria-hidden': 'true', class: 'appd-icon' });
	pic.append(svg('path', { d: FORM_ICONS[form] ?? FORM_ICONS.box }));
	return pic;
}

function shapesColumn() {
	const { scene } = live;
	const box = el('nav', { className: 'appd-palette scene-forms', 'aria-label': 'Shapes of the scene' });
	box.append(el('div', { className: 'appd-pal-head' }, 'Draw'));
	for (const [form, spec] of Object.entries(sc.FORMS)) {
		const b = el('button', { type: 'button', className: 'appd-pal-item scene-tool' }, formIcon(form), el('span', {}, spec.name));
		b.dataset.form = form;
		b.addEventListener('click', () => setTool(st.tool === form ? null : form));
		box.append(b);
	}
	box.append(el('div', { className: 'appd-pal-head' }, `Shapes${scene.shapes.length ? ` (${scene.shapes.length.toLocaleString()})` : ''}`));
	const list = el('div', { className: 'scene-shape-list', role: 'listbox', 'aria-label': 'Shapes', 'aria-multiselectable': 'true' });
	scene.shapes.slice(0, LIST_MAX).forEach((s) => {
		const label = pictureLabel(s) || sc.FORMS[s.form].name;
		const wrong = live.problems.get(s.id);
		const b = el('button', {
			type: 'button', role: 'option',
			className: `scene-shape-row${st.selected.has(s.id) ? ' is-on' : ''}${wrong ? ' has-problem' : ''}${s.series?.length ? '' : ' is-plain'}`,
		}, formIcon(s.form), el('span', { className: 'scene-shape-name' }, label));
		b.dataset.shape = s.id;
		b.addEventListener('click', (ev) => {
			if (ev.shiftKey || ev.metaKey || ev.ctrlKey) {
				const next = new Set(st.selected);
				if (next.has(s.id)) next.delete(s.id); else next.add(s.id);
				selectOnly([...next]);
			} else selectOnly([s.id]);
		});
		list.append(b);
	});
	if (scene.shapes.length) box.append(list);
	if (scene.shapes.length > LIST_MAX) {
		box.append(el('p', { className: 'hint appd-pal-hint' },
			`And ${(scene.shapes.length - LIST_MAX).toLocaleString()} more: choose them on the drawing.`));
	}
	if (!scene.shapes.length) {
		box.append(el('p', { className: 'hint appd-pal-hint scene-none' }, 'None yet. Choose a form and drag it out on the plan.'));
	}
	live.forms = box;
	queueMicrotask(syncTool);
	return box;
}

/** Takes a form in hand to draw, or puts it down. */
function setTool(form) {
	st.tool = form && st.view === 'plan' ? form : null;
	live.draft = null;
	syncTool();
	paintSoon();
	live.canvas?.focus({ preventScroll: true });
}

/** The buttons, the pointer and the line under the drawing, for the form in hand. */
function syncTool() {
	const L = live;
	if (!L?.forms) return;
	for (const b of L.forms.querySelectorAll('.scene-tool')) {
		const on = st.tool === b.dataset.form;
		b.classList.toggle('is-on', on);
		b.setAttribute('aria-pressed', String(on));
		b.disabled = st.view !== 'plan';
	}
	if (L.canvas) L.canvas.style.cursor = st.tool ? 'crosshair' : st.view === SPACE ? 'grab' : '';
	if (L.hint) L.hint.textContent = hintNow();
}

function hintNow() {
	if (st.view === SPACE) {
		return SpacePicture.can()
			? 'Drag to turn the scene, shift-drag to move it; the wheel zooms. Click a shape to select it. Shapes are drawn, moved and sized in the other views.'
			: NO_SPACE;
	}
	if (st.tool === 'box') return 'Drag from one corner to the other. Esc puts the form down.';
	if (st.tool === 'cylinder' || st.tool === 'ring') return 'Drag from the centre outwards. Esc puts the form down.';
	if (st.tool === 'outline') return 'Click each corner, and double-click the last. Backspace takes one back; Esc drops it.';
	if (st.view !== 'plan') return 'Drag a shape to move it and a handle to size it. Shapes are drawn on the plan.';
	return 'Drag a shape to move it, the ground to move the view; the wheel zooms. Shift-drag draws a box round shapes.';
}

// --- the drawing, in the middle -------------------------------------------------------------

function drawingColumn() {
	const L = live;
	const views = el('div', { className: 'appd-pages scene-views', role: 'tablist', 'aria-label': 'View' });
	for (const [id, name] of [...Object.entries(VIEWS).map(([key, v]) => [key, v.name]), [SPACE, '3D']]) {
		const on = st.view === id;
		const b = el('button', {
			type: 'button', className: `appd-page${on ? ' is-on' : ''}`, role: 'tab', 'aria-selected': String(on),
		}, name);
		b.dataset.view = id;
		b.addEventListener('click', () => {
			if (st.view === id) return;
			L.kit.leaveField();
			st.view = id;
			st.cut = null;
			st.frame = null;
			L.kit.redraw();
		});
		views.append(b);
	}
	// In three dimensions the scene is cut as one of the flat views is, and which is chosen here.
	const spatial = st.view === SPACE;
	const cutAs = spatial ? CUT_AXES[st.cutAxis] : st.view;
	const reach = reachOf(L.scene.shapes, cutAs);
	const cut = el('input', {
		type: 'text', className: 'scene-cut', spellcheck: false,
		placeholder: reach ? `whole (${span(reach)} m)` : 'whole',
		'aria-label': CUT_LABEL[cutAs],
	});
	cut.dataset.prop = 'scene-cut';
	cut.value = st.cut == null ? '' : String(st.cut);
	cut.addEventListener('change', () => {
		const t = cut.value.trim();
		const n = t ? readNumber(t) : null;
		if (t && n == null) {
			L.kit.flash(`'${t}' is not a number.`, 'warn');
			cut.value = st.cut == null ? '' : String(st.cut);
			return;
		}
		st.cut = n;
		paintSoon();
	});
	cut.addEventListener('keydown', (ev) => enterTakes(ev, cut));
	let cutName = CUT_LABEL[cutAs];
	if (spatial) {
		cutName = el('select', { className: 'scene-cut-axis', 'aria-label': 'Which way the scene is cut' });
		cutName.dataset.prop = 'scene-cut-axis';
		for (const [axis, flat] of Object.entries(CUT_AXES)) cutName.append(el('option', { value: axis, selected: axis === st.cutAxis }, CUT_LABEL[flat]));
		cutName.addEventListener('change', () => {
			L.kit.leaveField();
			st.cutAxis = cutName.value;
			st.cut = null;
			L.kit.redraw();
		});
	}
	const fit = el('button', { type: 'button', className: 'ghost appd-small' }, 'Fit');
	fit.dataset.prop = 'scene-fit';
	fit.addEventListener('click', () => {
		st.frame = null;
		// In three dimensions: whole and in the middle, seen from where it is seen from now.
		if (st.look) st.look = { ...st.look, zoom: 1, pan: [0, 0], fitted: [st.look.bearing, st.look.elevation] };
		paintSoon();
	});
	const table = el('button', { type: 'button', className: 'ghost appd-small' }, 'Table…');
	table.dataset.prop = 'scene-table';
	table.addEventListener('click', () => openTable());
	const bar = el('div', { className: 'scene-edit-bar' },
		views,
		el(spatial ? 'span' : 'label', { className: 'scene-cut-label' }, cutName, cut),
		el('span', { className: 'spacer' }),
		fit, table, L.kit.info('scene-editor'));

	const canvas = el('canvas', {
		className: 'scene-edit-canvas', tabIndex: 0, role: 'application', 'data-no-menu': true,
		'aria-label': `The scene ${L.scene.name}, ${spatial ? 'in three dimensions' : VIEWS[st.view].name.toLowerCase()}`,
	});
	canvas.dataset.prop = 'scene-canvas';
	const wrap = el('div', { className: 'scene-edit-wrap' }, canvas);
	const where = el('span', { className: 'scene-edit-where' });
	const hint = el('span', { className: 'scene-edit-hint' }, hintNow());
	L.canvas = canvas;
	L.where = where;
	L.hint = hint;
	wire(canvas);
	L.observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => paintSoon());
	L.observer?.observe(wrap);
	const column = el('div', { className: 'scene-edit' }, bar, wrap, el('div', { className: 'scene-edit-status' }, hint, where));
	queueMicrotask(() => {
		L.body = column.parentElement;
		paintSoon();
	});
	return column;
}

/** A reach as two numbers, each as short as it can be said. */
function span([from, to]) {
	const short = (v) => String(Number(v.toPrecision(4))).replace('-', '−');
	return `${short(from)} to ${short(to)}`;
}

/**
 * The frame a view of a scene is fitted to, `[left, bottom, right, top]` in
 * metres: its shapes with room round them to draw in -- on the plan, the map
 * under them as well, which is what the shapes are drawn over -- or null
 * where there is nothing to fit.
 *
 * @param {object[]} shapes
 * @param {string} view  'plan', 'front' or 'side'
 * @param {{box: number[]}|null|undefined} map  the scene's map, if it has one
 */
export function fittedFrame(shapes, view, map) {
	let f = frameOf(shapes, view);
	const box = view === 'plan' ? map?.box : null;
	if (box) f = f ? [Math.min(f[0], box[0]), Math.min(f[1], box[1]), Math.max(f[2], box[2]), Math.max(f[3], box[3])] : [...box];
	if (!f) return null;
	const w = (f[2] - f[0]) || 1;
	const h = (f[3] - f[1]) || 1;
	const cx = (f[0] + f[2]) / 2;
	const cy = (f[1] + f[3]) / 2;
	// Less room round a map, which is the drawing's ground and goes to its edges.
	const half = box ? 0.53 : 0.65;
	return [cx - w * half, cy - h * half, cx + w * half, cy + h * half];
}

/** The view fitted to the scene (`fittedFrame`), unzoomed and unmoved. */
function fitFrame() {
	st.frame = fittedFrame(live.scene.shapes, st.view, live.scene.map) ?? [...EMPTY_FRAME];
	st.zoom = 1;
	st.pan = [0, 0];
	st.frameFor = `${st.scene}|${st.view}`;
}

/** How far apart the lines of the grid are, in metres, and the step a drag moves in. */
function gridStep() {
	const s = live?.port?.s ?? 20;
	return niceBelow(10 / s);
}

function paintSoon() {
	const L = live;
	if (!L || L.raf) return;
	L.raf = requestAnimationFrame(() => {
		L.raf = 0;
		if (L === live) paint();
	});
}

function paint() {
	const L = live;
	if (!L?.canvas?.isConnected) return;
	const made = freshCanvas(L.canvas, 600, 400);
	if (!made) return;
	const { ctx, w, h } = made;
	const c = (L.colours ??= sceneColours(L.canvas));
	if (st.view === SPACE) {
		paintSpace(ctx, w, h, c);
		return;
	}
	if (!st.frame || st.frameFor !== `${st.scene}|${st.view}`) fitFrame();
	const port = viewport(st.frame, w, h, { zoom: st.zoom, pan: st.pan, foot: 26 });
	L.port = port;
	const shapes = L.preview ?? L.scene.shapes;
	const items = pictureOf(shapes, st.view, st.cut);
	L.items = items;
	const look = (shape) => {
		const name = pictureLabel(shape);
		// One drawn hollow is a band round its outline: the map under it is seen.
		const hollow = !!shape.hollow;
		const as = hollow ? { hollow } : {};
		if (L.problems.has(shape.id)) return { fill: c.surface, dashed: true, edge: c.danger, ...as, ink: c.danger, dim: c.faint, name, value: '' };
		if (!shape.series?.length) {
			const colour = c.shapes[shape.colour];
			if (hollow) return { fill: colour ?? c.muted, hollow, ink: c.muted, dim: c.faint, name, value: '' };
			return { fill: washOf(colour ?? c.faint, c.surface, colour ? 0.34 : 0.16), ink: c.muted, dim: c.faint, name, value: '' };
		}
		return { fill: washOf(c.select, c.surface, hollow ? 0.5 : 0.24), ...as, ink: c.text, dim: c.muted, name, value: '' };
	};
	// The words are left off a large scene while it is being dragged: placing
	// them is most of what a frame of one costs.
	const quick = !!L.gesture && shapes.length > 300;
	// A shape too small for its name has it beside it, in the room over the foot.
	const places = quick ? null : placeLabels(ctx, items, port, (s) => ({ name: pictureLabel(s), valued: false }), c.font, null, [0, 0, w, h - 26]);
	const map = st.view === 'plan' ? mapNow(c) : null;
	paintScene(ctx, w, h, {
		items, port, colours: c, look, places, selected: st.selected, bar: true, view: st.view, key: null,
		grid: niceBelow(60 / port.s),
		map: map ? { image: map.image, box: L.scene.map.box, room: [0, 0, w, h - 26] } : null,
	});
	paintOverlay(ctx, port, c);
}

/**
 * The scene's map, made to be drawn on the drawing's ground, or null: none,
 * or not made yet -- the drawing is painted again when it is.
 */
function mapNow(c) {
	const L = live;
	const pic = mapPicture(L.scene.map, c.surface);
	if (!pic || pic.image) return pic?.image ? pic : null;
	if (!pic.error && L.mapWaits !== pic) {
		L.mapWaits = pic;
		pic.ready.then(() => {
			if (L !== live || L.mapWaits !== pic) return;
			L.mapWaits = null;
			paintSoon();
		});
	}
	return null;
}

/**
 * The scene in three dimensions: its shapes as solids, the selected ones
 * marked, and their names where they are seen. It is looked at and chosen
 * from; what is drawn on is the flat views.
 */
function paintSpace(ctx, w, h, c) {
	const L = live;
	L.port = null;
	L.items = [];
	space ??= new SpacePicture();
	renderer()?.waiting.add(again);
	space.of(L.scene.shapes);
	st.look ??= lookAt(null);
	const look = (shape) => {
		const name = pictureLabel(shape);
		// No dashes on a solid: a shape that shows what the model has not got is tinted as a fault is.
		if (L.problems.has(shape.id)) return { fill: washOf(c.danger, c.surface, 0.3), ink: c.danger, dim: c.faint, name, value: '' };
		if (!shape.series?.length) {
			const colour = c.shapes[shape.colour];
			return { fill: washOf(colour ?? c.faint, c.surface, colour ? 0.34 : 0.16), ink: c.muted, dim: c.faint, name, value: '' };
		}
		return { fill: washOf(c.select, c.surface, 0.24), ink: c.text, dim: c.muted, name, value: '' };
	};
	const camera = space.paint(ctx, w, h, {
		look: st.look,
		plane: st.cut == null ? null : cutPlane(st.cutAxis, st.cut),
		colours: c,
		fill: (shape) => look(shape).fill,
		marked: st.selected,
		ratio: window.devicePixelRatio || 1,
		foot: 26,
	});
	if (!camera) {
		paintNote(ctx, w, h, spaceTrouble(), c);
		return;
	}
	// The names are placed for a picture that stands still, and kept while it does.
	let places = null;
	if (!L.gesture?.moved && !L.settling) {
		const standing = `${w}x${h}|${space.standing()}`;
		if (!L.places || L.placedFor !== standing) {
			L.places = space.places(ctx, (shape) => ({ name: pictureLabel(shape), valued: false }), c.font, null, [0, 0, w, h - 26]);
			L.placedFor = standing;
		}
		places = L.places;
	}
	paintOver(ctx, w, h, {
		items: L.scene.shapes.map((shape) => ({ shape })), port: camera, colours: c, look, places, bar: true, axes: space.axes(), key: null,
	});
}

/** The look is changing by the wheel or a key: the names are left off until it has stood still a moment. */
function settle() {
	const L = live;
	clearTimeout(L.settling);
	L.settling = setTimeout(() => {
		L.settling = 0;
		L.places = null;
		if (L === live) paintSoon();
	}, SETTLE_MS);
	paintSoon();
}

/** What is drawn over the scene: the handles of the shape selected, and a gesture in hand. */
function paintOverlay(ctx, port, c) {
	const L = live;
	ctx.save();
	ctx.lineWidth = 1;
	for (const hd of handlesNow()) {
		ctx.fillStyle = c.surface;
		ctx.strokeStyle = c.select;
		ctx.beginPath();
		ctx.rect(Math.round(hd.x - HANDLE / 2) + 0.5, Math.round(hd.y - HANDLE / 2) + 0.5, HANDLE, HANDLE);
		ctx.fill();
		ctx.stroke();
	}
	const g = L.gesture;
	if (g?.kind === 'marquee' && g.moved) {
		ctx.strokeStyle = c.select;
		ctx.setLineDash([4, 3]);
		ctx.strokeRect(Math.min(g.x0, g.x1) + 0.5, Math.min(g.y0, g.y1) + 0.5, Math.abs(g.x1 - g.x0), Math.abs(g.y1 - g.y0));
		ctx.setLineDash([]);
	}
	const d = L.draft;
	if (d) {
		ctx.strokeStyle = c.select;
		ctx.fillStyle = washOf(c.select, c.surface, 0.2);
		ctx.lineWidth = 1.5;
		ctx.beginPath();
		if (d.form === 'box') {
			ctx.rect(port.x(Math.min(d.a[0], d.b[0])), port.y(Math.max(d.a[1], d.b[1])),
				Math.abs(d.b[0] - d.a[0]) * port.s, Math.abs(d.b[1] - d.a[1]) * port.s);
		} else if (d.form === 'outline') {
			d.points.forEach((p, i) => (i ? ctx.lineTo(port.x(p[0]), port.y(p[1])) : ctx.moveTo(port.x(p[0]), port.y(p[1]))));
			if (d.at) ctx.lineTo(port.x(d.at[0]), port.y(d.at[1]));
		} else {
			const r = Math.hypot(d.b[0] - d.a[0], d.b[1] - d.a[1]);
			ctx.arc(port.x(d.a[0]), port.y(d.a[1]), r * port.s, 0, Math.PI * 2);
		}
		if (d.form !== 'outline') ctx.fill();
		ctx.stroke();
		if (d.form === 'outline') {
			ctx.fillStyle = c.select;
			for (const p of d.points) {
				ctx.beginPath();
				ctx.arc(port.x(p[0]), port.y(p[1]), 3, 0, Math.PI * 2);
				ctx.fill();
			}
		}
	}
	ctx.restore();
}

// --- sizing by the handles -----------------------------------------------------------------

/**
 * A shape as the box it fills, for one that stands square to the axes: its
 * centre in plan, the level of its underside, and how far it reaches east,
 * north and up. Null for an outline and for a shape that is turned, which
 * are sized by their numbers.
 */
function extentsOf(s) {
	if (s.turn || s.form === 'outline') return null;
	let ext;
	if (s.form === 'box') ext = [...s.size];
	else if (s.axis === 'x') ext = [s.height, 2 * s.radius, 2 * s.radius];
	else if (s.axis === 'y') ext = [2 * s.radius, s.height, 2 * s.radius];
	else ext = [2 * s.radius, 2 * s.radius, s.height];
	return { c: [s.at[0], s.at[1]], z0: s.at[2], ext };
}

/** The settings a shape takes to fill a box, where the box was changed along one axis. */
function fromExtents(s, { c, z0, ext }, axis) {
	const at = [tidy(c[0]), tidy(c[1]), tidy(z0)];
	if (s.form === 'box') return { at, size: ext.map(tidy) };
	const along = AXIS[s.axis ?? 'z'];
	if (axis === along) return { at, height: tidy(ext[axis]) };
	return { at, radius: tidy(ext[axis] / 2) };
}

/** The handles of the one shape selected, in pixels: one on each side of it as the view shows it. */
function handlesNow() {
	const L = live;
	if (!L?.port || st.selected.size !== 1 || st.tool) return [];
	const shapes = L.preview ?? L.scene.shapes;
	const s = shapes.find((x) => st.selected.has(x.id));
	if (!s) return [];
	if (s.form === 'outline') {
		// An outline's corners, on the plan, where it is not turned.
		if (st.view !== 'plan' || s.turn) return [];
		return s.points.map((p, i) => ({ x: L.port.x(s.at[0] + p[0]), y: L.port.y(s.at[1] + p[1]), point: i, id: s.id }));
	}
	if (!extentsOf(s)) return [];
	const o = outlineOf(s, st.view, null);
	const box = o ? boxOf(o.rings) : null;
	if (!box) return [];
	const mx = (box[0] + box[2]) / 2;
	const my = (box[1] + box[3]) / 2;
	return [
		{ side: 'e', X: box[2], Y: my }, { side: 'w', X: box[0], Y: my },
		{ side: 'n', X: mx, Y: box[3] }, { side: 's', X: mx, Y: box[1] },
	].map((hd) => ({ ...hd, x: L.port.x(hd.X), y: L.port.y(hd.Y), id: s.id }));
}

/** A shape with one of its sides dragged to a new place along the view. */
function resized(s, side, to) {
	const base = extentsOf(s);
	const v = VIEWS[st.view];
	const axis = AXIS[side === 'e' || side === 'w' ? v.across : v.up];
	const plus = side === 'e' || side === 'n';
	const ext = [...base.ext];
	const c = [...base.c];
	let { z0 } = base;
	// Where the side is now, and where the one opposite stays.
	const low = axis === 2 ? z0 : c[axis] - ext[axis] / 2;
	const high = low + ext[axis];
	const least = Math.max(gridStep() / 10, s.form === 'ring' && axis !== AXIS[s.axis ?? 'z'] ? 2 * s.inner * 1.02 : 0);
	let size = plus ? to - low : high - to;
	if (!(size >= least)) size = least || gridStep();
	ext[axis] = size;
	if (axis === 2) {
		if (!plus) z0 = high - size;
	} else {
		c[axis] = plus ? low + size / 2 : high - size / 2;
	}
	return { ...s, ...fromExtents(s, { c, z0, ext }, axis) };
}

// --- the pointer ---------------------------------------------------------------------------

/** The fingers on the drawing, by pointer: where each is, in pixels of the canvas. */
const fingers = new Map();
/** What was selected when the first of them was put down, on a shape perhaps. */
let selectedBefore = [];

function wire(canvas) {
	fingers.clear();
	canvas.addEventListener('pointerdown', onDown);
	canvas.addEventListener('pointermove', onMove);
	canvas.addEventListener('pointerup', onUp);
	canvas.addEventListener('pointercancel', (ev) => { fingers.delete(ev.pointerId); dropGesture(); });
	canvas.addEventListener('dblclick', onDouble);
	canvas.addEventListener('wheel', onWheel, { passive: false });
	canvas.addEventListener('keydown', onKey);
	canvas.addEventListener('pointerleave', () => { if (live?.where) live.where.textContent = ''; });
	canvas.addEventListener('contextmenu', (ev) => ev.preventDefault());
}

/** Where the pointer is: in pixels of the canvas, and in metres of the view. */
function at(ev) {
	const box = live.canvas.getBoundingClientRect();
	const x = ev.clientX - box.left;
	const y = ev.clientY - box.top;
	return { x, y, X: live.port.X(x), Y: live.port.Y(y) };
}

const snap = (v, step) => tidy(Math.round(v / step) * step);

/** A change across and up the view, as a change east, north and up. */
function along(dA, dU) {
	const v = VIEWS[st.view];
	const by = [0, 0, 0];
	by[AXIS[v.across]] = dA;
	by[AXIS[v.up]] = dU;
	return by;
}

/**
 * A second finger: the two of them move the drawing and bring it closer, and
 * what the first had begun is given up -- a corner of an outline too, which
 * its press had put down.
 */
function secondFinger() {
	const L = live;
	const corners = st.tool === 'outline' && L.draft ? L.draft.points.slice(0, -1) : [];
	dropGesture();
	if (selectedBefore.length !== st.selected.size || selectedBefore.some((id) => !st.selected.has(id))) selectOnly(selectedBefore);
	if (corners.length) L.draft = { form: 'outline', points: corners, at: null };
	L.gesture = {
		kind: 'pinch', moved: true, from: [...fingers.values()], view: st.view,
		zoom0: st.zoom, pan0: [...st.pan], port: L.port, look0: st.look, camera: space?.camera ?? null,
	};
}

/** The two of them have moved. */
function pinched(g) {
	const to = [...fingers.values()];
	if (to.length !== 2 || g.view !== st.view) return;
	if (g.view === SPACE) {
		if (!g.camera) return;
		st.look = pinchedLook(g.look0, g.camera, g.from, to);
	} else {
		const p = pinchOf(g.from, to);
		zoomTo(g, p.from, p.to, p.by);
	}
	paintSoon();
}

function onDown(ev) {
	const L = live;
	if (!L || (st.view !== SPACE && !L.port)) return;
	if (ev.pointerType === 'touch') {
		const box = L.canvas.getBoundingClientRect();
		// The first of a new touch: whatever was still held to be down is not.
		if (ev.isPrimary) fingers.clear();
		fingers.set(ev.pointerId, [ev.clientX - box.left, ev.clientY - box.top]);
		if (fingers.size === 2) { secondFinger(); return; }
		if (fingers.size > 2) return;
		selectedBefore = [...st.selected];
	}
	// What a field holds is saved before anything is made of the press, and
	// the scene read again where that changed it.
	const typing = document.activeElement?.closest?.('.appd-props, .scene-edit-bar');
	if (typing) {
		L.kit.leaveField();
		if (document.activeElement?.blur && document.activeElement !== L.canvas) document.activeElement.blur();
		const again = sc.findScene(sc.readScenes(L.kit.raw()), st.scene);
		if (again) L.scene = again;
	}
	L.canvas.focus({ preventScroll: true });
	if (st.view === SPACE) {
		// In three dimensions a press turns the scene or moves it across; one that goes nowhere chooses.
		if (!space?.camera || ev.button > 2) return;
		if (ev.button === 1) ev.preventDefault();
		const box = L.canvas.getBoundingClientRect();
		begin(ev, {
			kind: 'look', how: pressOf(ev), look0: st.look, camera: space.camera, x: ev.clientX - box.left, y: ev.clientY - box.top,
			additive: ev.shiftKey || ev.metaKey || ev.ctrlKey, button: ev.button,
		});
		return;
	}
	const p = at(ev);
	if (ev.button === 1) {
		ev.preventDefault();
		begin(ev, { kind: 'pan', pan0: [...st.pan], ...p });
		return;
	}
	if (ev.button !== 0) return;
	const free = ev.altKey;
	const step = gridStep();
	const reach = ev.pointerType === 'touch' ? FINGER_GRAB : GRAB;
	const place = (v) => (free ? tidy(v) : snap(v, step));

	if (st.tool === 'outline') {
		const d = L.draft ?? { form: 'outline', points: [], at: null };
		const first = d.points[0];
		// A click on the first corner closes it.
		if (first && d.points.length >= 3 && Math.hypot(L.port.x(first[0]) - p.x, L.port.y(first[1]) - p.y) <= reach) {
			finishOutline();
			return;
		}
		d.points.push([place(p.X), place(p.Y)]);
		L.draft = d;
		paintSoon();
		return;
	}
	if (st.tool) {
		const a = [place(p.X), place(p.Y)];
		L.draft = { form: st.tool, a, b: [...a] };
		begin(ev, { kind: 'draw', free, ...p });
		return;
	}

	const handle = handlesNow()
		.filter((hd) => Math.abs(hd.x - p.x) <= reach && Math.abs(hd.y - p.y) <= reach)
		.sort((a, b) => Math.hypot(a.x - p.x, a.y - p.y) - Math.hypot(b.x - p.x, b.y - p.y))[0];
	if (handle) {
		const shape = L.scene.shapes.find((s) => s.id === handle.id);
		begin(ev, { kind: handle.point != null ? 'corner' : 'size', handle, shape, free, ...p });
		return;
	}
	const additive = ev.shiftKey || ev.metaKey || ev.ctrlKey;
	const hit = shapeAt(L.items ?? [], p.X, p.Y);
	if (hit) {
		const id = hit.shape.id;
		if (additive) {
			const next = new Set(st.selected);
			if (next.has(id)) next.delete(id); else next.add(id);
			selectOnly([...next]);
			return;
		}
		if (!st.selected.has(id)) selectOnly([id]);
		begin(ev, { kind: 'move', free, ...p });
		return;
	}
	if (additive) begin(ev, { kind: 'marquee', x0: p.x, y0: p.y, x1: p.x, y1: p.y, base: new Set(st.selected), ...p });
	else begin(ev, { kind: 'pan', pan0: [...st.pan], clears: true, ...p });
}

function begin(ev, gesture) {
	live.gesture = { ...gesture, moved: false, pointer: ev.pointerId };
	try { live.canvas.setPointerCapture(ev.pointerId); } catch { /* a pointer already gone */ }
}

/** The pointer over the scene in three dimensions: a drag turns it or moves it, and what is under the pointer is said. */
function moveSpace(ev) {
	const L = live;
	const box = L.canvas.getBoundingClientRect();
	const x = ev.clientX - box.left;
	const y = ev.clientY - box.top;
	const g = L.gesture;
	if (!g) {
		const over = space?.camera && !L.settling ? space.shapeAt(x, y) : null;
		L.where.textContent = over ? pictureLabel(over) || sc.FORMS[over.form].name : `seen ${lookText(st.look)}`;
		L.canvas.style.cursor = over ? 'pointer' : 'grab';
		return;
	}
	if (g.kind !== 'look') return;
	if (!g.moved && Math.hypot(x - g.x, y - g.y) < SLOP) return;
	g.moved = true;
	L.canvas.style.cursor = 'grabbing';
	st.look = draggedLook(g.how, g.look0, g.camera, x - g.x, y - g.y);
	L.where.textContent = `seen ${lookText(st.look)}`;
	paintSoon();
}

function onMove(ev) {
	const L = live;
	if (L && fingers.has(ev.pointerId)) {
		const box = L.canvas.getBoundingClientRect();
		fingers.set(ev.pointerId, [ev.clientX - box.left, ev.clientY - box.top]);
		if (L.gesture?.kind === 'pinch') { pinched(L.gesture); return; }
	}
	if (L && st.view === SPACE) {
		moveSpace(ev);
		return;
	}
	if (!L?.port) return;
	const p = at(ev);
	const v = VIEWS[st.view];
	L.where.textContent = `${AXIS_WORD[v.across]} ${number(p.X)} m · ${AXIS_WORD[v.up]} ${number(p.Y)} m`;
	const g = L.gesture;
	if (st.tool === 'outline' && L.draft) {
		const step = gridStep();
		L.draft.at = ev.altKey ? [tidy(p.X), tidy(p.Y)] : [snap(p.X, step), snap(p.Y, step)];
		paintSoon();
		return;
	}
	if (!g) {
		if (!st.tool) {
			const over = handlesNow().some((hd) => Math.abs(hd.x - p.x) <= GRAB && Math.abs(hd.y - p.y) <= GRAB);
			L.canvas.style.cursor = over ? 'crosshair' : (shapeAt(L.items ?? [], p.X, p.Y) ? 'move' : '');
		}
		return;
	}
	if (!g.moved && Math.hypot(p.x - g.x, p.y - g.y) < SLOP) return;
	g.moved = true;
	const step = gridStep();
	const free = g.free || ev.altKey;
	const place = (value) => (free ? tidy(value) : snap(value, step));
	if (g.kind === 'pan') {
		st.pan = [g.pan0[0] - (p.x - g.x) / L.port.s, g.pan0[1] + (p.y - g.y) / L.port.s];
	} else if (g.kind === 'marquee') {
		g.x1 = p.x;
		g.y1 = p.y;
	} else if (g.kind === 'draw') {
		L.draft.b = [place(p.X), place(p.Y)];
	} else if (g.kind === 'move') {
		let dA = place(p.X - g.X);
		let dU = place(p.Y - g.Y);
		// Shift keeps a move to the one direction it has gone furthest in.
		if (ev.shiftKey) { if (Math.abs(dA) >= Math.abs(dU)) dU = 0; else dA = 0; }
		g.by = along(dA, dU);
		L.preview = L.scene.shapes.map((s) => (st.selected.has(s.id) ? { ...s, at: s.at.map((a, i) => tidy(a + g.by[i])) } : s));
	} else if (g.kind === 'size') {
		const side = g.handle.side;
		const to = place(side === 'e' || side === 'w' ? p.X : p.Y);
		g.next = resized(g.shape, side, to);
		L.preview = L.scene.shapes.map((s) => (s.id === g.shape.id ? g.next : s));
	} else if (g.kind === 'corner') {
		const points = g.shape.points.map((q) => [...q]);
		points[g.handle.point] = [tidy(place(p.X) - g.shape.at[0]), tidy(place(p.Y) - g.shape.at[1])];
		g.next = { ...g.shape, points };
		L.preview = L.scene.shapes.map((s) => (s.id === g.shape.id ? g.next : s));
	}
	paintSoon();
}

function onUp(ev) {
	fingers.delete(ev.pointerId);
	const L = live;
	const g = L?.gesture;
	if (!g) return;
	if (g.kind === 'pinch') {
		// Over once either is lifted: the one left is not a drag begun.
		if (fingers.size < 2) { L.gesture = null; L.places = null; paintSoon(); }
		return;
	}
	L.gesture = null;
	try { L.canvas.releasePointerCapture(g.pointer); } catch { /* already released */ }
	const preview = L.preview;
	L.preview = null;
	if (g.kind === 'look') {
		L.canvas.style.cursor = 'grab';
		if (g.moved) {
			L.places = null;
			paintSoon();
			return;
		}
		// A press that went nowhere is a click: on a shape it chooses it, on nothing it lets go of what was chosen.
		if (g.button !== 0) return;
		const hit = space?.shapeAt(g.x, g.y) ?? null;
		if (hit && g.additive) {
			const next = new Set(st.selected);
			if (next.has(hit.id)) next.delete(hit.id); else next.add(hit.id);
			selectOnly([...next]);
		} else if (hit) selectOnly([hit.id]);
		else if (!g.additive && st.selected.size) selectOnly([]);
		return;
	}
	if (g.kind === 'pan') {
		// A press on the ground that went nowhere is a click on nothing.
		if (!g.moved && g.clears && st.selected.size) selectOnly([]);
		return;
	}
	if (g.kind === 'marquee') {
		if (g.moved) {
			const l = L.port.X(Math.min(g.x0, g.x1));
			const r = L.port.X(Math.max(g.x0, g.x1));
			const b = L.port.Y(Math.max(g.y0, g.y1));
			const t = L.port.Y(Math.min(g.y0, g.y1));
			const inside = (L.items ?? [])
				.filter((it) => it.box[0] <= r && it.box[2] >= l && it.box[1] <= t && it.box[3] >= b)
				.map((it) => it.shape.id);
			selectOnly([...new Set([...g.base, ...inside])]);
		} else paintSoon();
		return;
	}
	if (g.kind === 'draw') {
		finishDrawn(g.moved);
		return;
	}
	if (!g.moved || !preview) { paintSoon(); return; }
	if (g.kind === 'move') {
		if (g.by.every((d) => d === 0)) { paintSoon(); return; }
		const ids = [...st.selected];
		change(ids.length === 1 ? 'move a shape' : 'move shapes', (raw, name) => sc.moveSceneShapes(raw, name, ids, g.by));
		return;
	}
	const patch = {};
	for (const key of ['at', 'size', 'radius', 'height', 'points']) {
		if (g.next[key] !== undefined && JSON.stringify(g.next[key]) !== JSON.stringify(g.shape[key])) patch[key] = g.next[key];
	}
	if (!Object.keys(patch).length) { paintSoon(); return; }
	if (patch.height != null && !(g.shape.axis === 'x' || g.shape.axis === 'y')) st.height = patch.height;
	if (patch.size) st.height = patch.size[2];
	change(g.kind === 'corner' ? 'move a corner' : 'size a shape', (raw, name) => sc.updateSceneShape(raw, name, g.shape.id, patch));
}

/** Drops a gesture in hand without making anything of it. */
function dropGesture() {
	const L = live;
	if (!L) return;
	if (L.gesture?.kind === 'pan') st.pan = L.gesture.pan0;
	if (L.gesture?.kind === 'look') st.look = L.gesture.look0;
	L.gesture = null;
	L.preview = null;
	L.draft = null;
	paintSoon();
}

/** The height a shape drawn now is given: the last one's, or as tall as it is wide. */
function heightFor(across) {
	return st.height ?? (tidy(across) || 1);
}

/** A box or a cylinder dragged out on the plan, made a shape of the scene. */
function finishDrawn(dragged) {
	const L = live;
	const d = L.draft;
	L.draft = null;
	if (!d) return;
	const step = gridStep();
	const level = st.cut ?? 0;
	let props;
	if (d.form === 'box') {
		let w = Math.abs(d.b[0] - d.a[0]);
		let dp = Math.abs(d.b[1] - d.a[1]);
		let cx = (d.a[0] + d.b[0]) / 2;
		let cy = (d.a[1] + d.b[1]) / 2;
		// A click, or a drag too slight to be a box: one of a size worth seeing, about where it was pressed.
		if (!dragged || !(w > 0) || !(dp > 0)) { w = step * 4; dp = step * 4; [cx, cy] = d.a; }
		const height = heightFor(Math.min(w, dp));
		props = { at: [tidy(cx), tidy(cy), level], size: [tidy(w), tidy(dp), height] };
	} else {
		let r = Math.hypot(d.b[0] - d.a[0], d.b[1] - d.a[1]);
		r = dragged && r > 0 ? snap(r, step) || tidy(r) : step * 2;
		props = { at: [d.a[0], d.a[1], level], radius: r, height: heightFor(2 * r) };
	}
	const form = d.form;
	st.tool = null;
	change(`draw a ${sc.FORMS[form].name.toLowerCase()}`, (raw, name) => {
		st.selected = new Set([sc.addSceneShape(raw, name, form, props)]);
		st.height = props.size ? props.size[2] : props.height;
	});
	// Nothing was made of it -- the scene is full, say: the form is put down all the same.
	syncTool();
	paintSoon();
}

/** The corners clicked so far, made an outline of the scene. */
function finishOutline() {
	const L = live;
	const d = L.draft;
	L.draft = null;
	if (!d || d.points.length < 3) { paintSoon(); return; }
	const box = boxOf([d.points]);
	const cx = tidy((box[0] + box[2]) / 2);
	const cy = tidy((box[1] + box[3]) / 2);
	const points = d.points.map((p) => [tidy(p[0] - cx), tidy(p[1] - cy)]);
	const height = heightFor(Math.min(box[2] - box[0], box[3] - box[1]));
	st.tool = null;
	change('draw an outline', (raw, name) => {
		st.selected = new Set([sc.addSceneShape(raw, name, 'outline', { at: [cx, cy, st.cut ?? 0], points, height })]);
		st.height = height;
	});
	syncTool();
	paintSoon();
}

function onDouble(ev) {
	const L = live;
	if (L && st.view === SPACE) {
		// Back to where a picture opens: seen from the usual place, whole, in the middle.
		st.look = lookAt(null);
		L.places = null;
		paintSoon();
		return;
	}
	if (st.tool !== 'outline' || !L?.draft) return;
	ev.preventDefault();
	// The second press of a double click put a corner down on the first's.
	const pts = L.draft.points;
	if (pts.length >= 2) {
		const [a, b] = [pts[pts.length - 1], pts[pts.length - 2]];
		if (a[0] === b[0] && a[1] === b[1]) pts.pop();
	}
	finishOutline();
}

function onWheel(ev) {
	const L = live;
	if (L && st.view === SPACE) {
		if (!space?.camera) return;
		ev.preventDefault();
		st.look = wheeledLook(st.look, space.camera, ev, L.canvas.getBoundingClientRect());
		settle();
		return;
	}
	if (!L?.port) return;
	ev.preventDefault();
	const box = L.canvas.getBoundingClientRect();
	const x = Math.min(Math.max(ev.clientX - box.left, 0), box.width);
	const y = Math.min(Math.max(ev.clientY - box.top, 0), box.height);
	const factor = Math.exp(-wheelPixels(ev.deltaY, ev.deltaMode, box.height) * 0.0015);
	// What is under the pointer stays under it.
	const seen = { port: L.port, zoom0: st.zoom, pan0: st.pan };
	if (zoomTo(seen, { x, y }, { x, y }, factor)) paintSoon();
}

/**
 * The drawing `by` as close as it was in `seen`, with what was at `from` on
 * the canvas then at `to` now. Says whether that changed anything.
 */
function zoomTo({ port, zoom0, pan0 }, from, to, by) {
	const X = port.X(from.x);
	const Y = port.Y(from.y);
	const zoom = Math.min(400, Math.max(0.05, zoom0 * by));
	if (zoom === st.zoom && from.x === to.x && from.y === to.y) return false;
	const s = port.s * (zoom / zoom0);
	const middle = [(st.frame[0] + st.frame[2]) / 2, (st.frame[1] + st.frame[3]) / 2];
	const ox = port.x(middle[0] + pan0[0]);
	const oy = port.y(middle[1] + pan0[1]);
	st.pan = [X - (to.x - ox) / s - middle[0], Y + (to.y - oy) / s - middle[1]];
	st.zoom = zoom;
	return true;
}

function onKey(ev) {
	const L = live;
	if (!L) return;
	const mod = ev.metaKey || ev.ctrlKey;
	if (ev.key === 'Escape') {
		// Taken whatever it does: a key the page leaves is the browser's too.
		ev.preventDefault();
		ev.stopPropagation();
		if (L.gesture || L.draft) dropGesture();
		else if (st.tool) setTool(null);
		else if (st.selected.size) selectOnly([]);
		return;
	}
	if (st.tool === 'outline' && L.draft) {
		if (ev.key === 'Enter') { ev.preventDefault(); finishOutline(); return; }
		if (ev.key === 'Backspace' || ev.key === 'Delete') {
			ev.preventDefault();
			L.draft.points.pop();
			if (!L.draft.points.length) L.draft = null;
			paintSoon();
			return;
		}
	}
	if (ev.key === 'Delete' || ev.key === 'Backspace') {
		if (!st.selected.size) return;
		ev.preventDefault();
		removeSelected();
		return;
	}
	if (mod && (ev.key === 'd' || ev.key === 'D')) {
		ev.preventDefault();
		duplicateSelected();
		return;
	}
	if (mod && (ev.key === 'a' || ev.key === 'A')) {
		ev.preventDefault();
		selectOnly(L.scene.shapes.map((s) => s.id));
		return;
	}
	if (st.view === SPACE) {
		// In three dimensions the arrows turn the scene: a step across a picture seen aslant is no one way to move a shape.
		const next = space?.camera ? keyedLook(st.look, space.camera, ev, lookAt(null)) : null;
		if (next) {
			ev.preventDefault();
			st.look = next;
			settle();
		}
		return;
	}
	const arrow = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[ev.key];
	if (arrow && st.selected.size && !mod) {
		ev.preventDefault();
		const step = gridStep() * (ev.shiftKey ? 10 : 1);
		const by = along(arrow[0] * step, arrow[1] * step);
		const ids = [...st.selected];
		// A run of presses is one step back.
		change(ids.length === 1 ? 'move a shape' : 'move shapes',
			(raw, name) => sc.moveSceneShapes(raw, name, ids, by), { coalesce: `scene-nudge:${ids.join(',')}` });
	}
}

/** A coordinate, as short as it is exact to the grid. */
function number(v) {
	const n = Number(v.toPrecision(5));
	return String(Math.abs(n) < 1e-9 ? 0 : n).replace('-', '−');
}

// --- the settings, on the right --------------------------------------------------------------

function settingsColumn() {
	const box = el('aside', { className: 'appd-props', 'aria-label': 'Settings' });
	const chosen = picked();
	if (chosen.length === 1) box.append(...shapeSettings(chosen[0]));
	else if (chosen.length > 1) box.append(...manySettings(chosen));
	else box.append(...sceneSettings());
	return box;
}

/** A row of boxes under their names, as a part's place is set. */
function cells(...list) {
	const row = el('div', { className: `appd-cells${list.length === 3 ? ' is-three' : list.length === 2 ? ' is-two' : ''}` });
	for (const [label, box] of list) {
		box.setAttribute('aria-label', label);
		row.append(el('label', { className: 'appd-cell' }, el('span', {}, label), box));
	}
	return row;
}

/** The shape as the model holds it now: a field's save no longer redraws the form at once. */
function shapeNow(id) {
	return sc.findScene(sc.readScenes(live.kit.raw()), st.scene)?.shapes.find((s) => s.id === id) ?? null;
}

function shapeSettings(shape) {
	const { kit } = live;
	const id = shape.id;
	const set = (patch, label = 'change a shape') => change(label, (raw, name) => sc.updateSceneShape(raw, name, id, patch));
	const out = [kit.heading(sc.FORMS[shape.form].name, 'scene-shape')];
	const wrong = live.problems.get(id);
	if (wrong) out.push(el('p', { className: 'appd-problem', role: 'status' }, wrong));
	out.push(kit.row('Name', kit.textBox('shape-name', shape.name ?? '', (v) => set({ name: v.trim() }, 'name a shape'),
		{ placeholder: pictureLabel({ ...shape, name: '' }) || 'none' })));
	if (shape.form !== 'outline') {
		out.push(kit.row('Form', kit.choice('shape-form', [['box', 'Box'], ['cylinder', 'Cylinder'], ['ring', 'Ring']], shape.form,
			(v) => change('change a shape’s form', (raw, name) => sc.reformSceneShape(raw, name, id, v)))));
	}

	// Where it is: one number changed, the other two as the model holds them.
	const placed = (i) => kit.numberBox(`shape-at-${i}`, shape.at[i], (v) => {
		if (v == null) { kit.redraw(); return; }
		const at = [...(shapeNow(id)?.at ?? shape.at)];
		at[i] = v;
		set({ at }, 'move a shape');
	});
	out.push(el('div', { className: 'appd-sub' }, 'Place, in metres', kit.info('scene-place')));
	out.push(cells(['East', placed(0)], ['North', placed(1)], ['Up', placed(2)]));

	const sized = (key, value, label = 'size a shape') => kit.numberBox(`shape-${key}`, value, (v) => {
		if (v == null) { kit.redraw(); return; }
		if (key === 'height' && !(shape.axis === 'x' || shape.axis === 'y')) st.height = v;
		set({ [key]: v }, label);
	});
	out.push(el('div', { className: 'appd-sub' }, 'Size, in metres'));
	if (shape.form === 'box') {
		const side = (i) => kit.numberBox(`shape-size-${i}`, shape.size[i], (v) => {
			if (v == null) { kit.redraw(); return; }
			const size = [...(shapeNow(id)?.size ?? shape.size)];
			size[i] = v;
			if (i === 2) st.height = v;
			set({ size }, 'size a shape');
		});
		out.push(cells(['East', side(0)], ['North', side(1)], ['Up', side(2)]));
	} else if (shape.form === 'outline') {
		out.push(cells(['Height', sized('height', shape.height)]));
		out.push(el('p', { className: 'hint appd-note' },
			`${shape.points.length} corners, drawn on the plan: drag one to move it.`));
	} else {
		const lying = shape.axis === 'x' || shape.axis === 'y';
		const dims = [['Radius', sized('radius', shape.radius)]];
		if (shape.form === 'ring') dims.push(['Bore radius', sized('inner', shape.inner)]);
		dims.push([lying ? 'Length' : 'Height', sized('height', shape.height)]);
		out.push(cells(...dims));
		out.push(kit.row('Stands', kit.choice('shape-axis',
			[['z', 'upright'], ['x', 'lying east to west'], ['y', 'lying north to south']], shape.axis ?? 'z',
			(v) => set({ axis: v }, 'turn a shape'))));
	}
	out.push(kit.row('Turned', kit.numberBox('shape-turn', shape.turn ?? null, (v) => set({ turn: v ?? 0 }, 'turn a shape'),
		{ placeholder: '0° anticlockwise' })));

	// What it shows.
	out.push(...kit.seriesPicker(shape.series ?? [], {
		key: 'scene-shows',
		// A shape may stand for a sub-system, showing all it holds.
		systems: true,
		current: () => shapeNow(id)?.series ?? [],
		set: (changeOf, label) => change(label, (raw, name) => {
			const have = sc.findScene(sc.readScenes(raw), name)?.shapes.find((s) => s.id === id)?.series ?? [];
			return sc.updateSceneShape(raw, name, id, { series: changeOf(have) });
		}),
	}));
	if (!shape.series?.length) {
		out.push(el('p', { className: 'hint appd-note' }, 'Showing nothing, it is drawn as what is there: rock, a wall, the ground.'));
		out.push(kit.row('Colour', kit.choice('shape-colour', [['', 'plain'], ...sc.SCENE_COLOURS.map((c) => [c, c])],
			shape.colour ?? '', (v) => set({ colour: v }, 'colour a shape'))));
	}
	out.push(kit.row('Drawn', kit.choice('shape-hollow', DRAWN, shape.hollow ? 'hollow' : '',
		(v) => set({ hollow: v === 'hollow' }, 'draw a shape hollow')), kit.info('scene-map')));

	out.push(...rowSetup(shape));
	out.push(el('div', { className: 'appd-actions' },
		kit.formButton('Duplicate', 'shape-duplicate', () => duplicateSelected()),
		kit.formButton('Delete', 'shape-delete', () => removeSelected(), { danger: true })));
	return out;
}

/**
 * A row of the shape: how many, how far apart, and the index list the row
 * steps through where the shape shows one index of it.
 */
function rowSetup(shape) {
	const { kit } = live;
	if (st.rowOf !== shape.id || !st.row) {
		const ext = extentsOf(shape);
		const wide = ext ? ext.ext[0] : (boxOf([shape.points ?? []])?.[2] ?? 1) * 2;
		st.row = { count: 5, step: [tidy(wide * 1.5) || 1, 0, 0], along: '' };
		st.rowOf = shape.id;
	}
	const row = st.row;
	// The lists it can step through: those it shows one index of.
	const lists = [...new Set((shape.series ?? []).flatMap((s) => Object.keys(s.index ?? {})))];
	if (row.along && !lists.includes(row.along)) row.along = '';
	const number = (prop, value, put) => {
		const box = el('input', { type: 'text', spellcheck: false });
		box.dataset.prop = prop;
		box.value = String(value);
		box.addEventListener('change', () => {
			const n = readNumber(box.value);
			if (n == null) { kit.flash(`'${box.value.trim()}' is not a number.`, 'warn'); box.value = String(value); return; }
			put(n);
		});
		box.addEventListener('keydown', (ev) => enterTakes(ev, box));
		return box;
	};
	const count = number('row-count', row.count, (n) => { row.count = Math.round(n); });
	const stepBox = (i) => number(`row-step-${i}`, row.step[i], (n) => { row.step[i] = n; });
	const alongBox = el('select', {});
	alongBox.dataset.prop = 'row-along';
	alongBox.append(el('option', { value: '', selected: !row.along }, 'the same in each'));
	for (const l of lists) alongBox.append(el('option', { value: l, selected: row.along === l }, `the next of ${l}`));
	alongBox.addEventListener('change', () => { row.along = alongBox.value; });
	const go = kit.formButton('Make the row', 'row-make', () => {
		kit.leaveField();
		const how = { count: row.count, step: [...row.step], ...(row.along ? { along: row.along } : {}) };
		change('make a row of shapes', (raw, name) => {
			const made = sc.repeatSceneShape(raw, name, shape.id, how);
			st.selected = new Set([shape.id, ...made]);
			if (made.length < how.count - 1) {
				kit.flash(`The row is ${made.length + 1} long: '${how.along}' has no more after that.`, 'info');
			}
			fitIfOutside(raw);
		});
	});
	go.classList.replace('ghost', 'primary');
	return [
		el('div', { className: 'appd-sub' }, 'A row of it', kit.info('scene-row')),
		el('div', { className: 'scene-row-box' },
			kit.row('How many', count),
			cells(['Step east', stepBox(0)], ['north', stepBox(1)], ['up', stepBox(2)]),
			kit.row('Each shows', alongBox),
			el('div', { className: 'appd-actions' }, go)),
	];
}

function manySettings(chosen) {
	const { kit } = live;
	const showing = chosen.filter((s) => s.series?.length).length;
	const hollow = chosen.filter((s) => s.hollow).length;
	const drawn = hollow === chosen.length ? 'hollow' : (hollow ? 'some' : '');
	return [
		kit.heading(`${chosen.length} shapes`, 'scene-shape'),
		el('p', { className: 'hint appd-note' },
			`${showing} of them show${showing === 1 ? 's' : ''} something. Drag one to move them all; the arrow keys move them a step.`),
		kit.row('Drawn', kit.choice('shape-hollow', drawn === 'some' ? [...DRAWN, ['some', 'some of each']] : DRAWN, drawn, (v) => {
			if (v === 'some') return;
			const ids = chosen.map((s) => s.id);
			change(v === 'hollow' ? 'draw shapes hollow' : 'fill shapes', (raw, name) => {
				for (const id of ids) sc.updateSceneShape(raw, name, id, { hollow: v === 'hollow' });
			});
		}), kit.info('scene-map')),
		el('div', { className: 'appd-actions' },
			kit.formButton('Duplicate', 'shape-duplicate', () => duplicateSelected()),
			kit.formButton('Delete', 'shape-delete', () => removeSelected(), { danger: true })),
	];
}

function sceneSettings() {
	const { kit, scene } = live;
	const showing = scene.shapes.filter((s) => s.series?.length).length;
	const lost = live.problems.size;
	const out = [kit.heading('Scene', 'scene')];
	out.push(kit.row('Name', kit.textBox('scene-name', scene.name, (v) => change('rename a scene', (raw, name) => {
		const made = sc.renameScene(raw, name, v);
		st.scene = made;
		kit.renamed(made);
	}))));
	out.push(el('p', { className: 'hint appd-note' }, scene.shapes.length
		? `${scene.shapes.length.toLocaleString()} shape${scene.shapes.length === 1 ? '' : 's'}, ${showing.toLocaleString()} showing something`
			+ `${lost ? `; ${lost.toLocaleString()} show${lost === 1 ? 's' : ''} what is not in the model` : ''}.`
		: 'Nothing drawn yet. Choose a form and drag it out on the plan, or paste a table of shapes.'));
	const place = kit.formButton('Put it on the app', 'scene-place', () => kit.place(scene.name));
	place.disabled = !scene.shapes.length;
	out.push(el('div', { className: 'appd-actions' }, place,
		kit.formButton('Table…', 'scene-table-open', () => openTable())));
	out.push(el('div', { className: 'appd-actions' },
		kit.formButton('Make a copy', 'scene-copy', () => change('copy a scene', (raw, name) => {
			const made = sc.duplicateScene(raw, name);
			st.scene = made;
			st.selected = new Set();
			kit.renamed(made);
		})),
		kit.formButton('Delete the scene', 'scene-delete', () => change('delete a scene', (raw, name) => {
			sc.removeScene(raw, name);
			kit.closed();
		}), { danger: true })));
	out.push(...mapSettings());
	return out;
}

/** How a shape is drawn on a flat picture: its face filled, or its outline alone. */
const DRAWN = [['', 'filled'], ['hollow', 'as its outline']];

/** How pale a map is drawn, as offered: from as it is to very pale. */
const PALES = [[0, 'as it is'], [0.25, 'a little pale'], [0.5, 'pale'], [0.75, 'very pale']];

/**
 * Where a map is put when it is first put under the scene: across what the
 * plan shows, or where it is not up, the plan of the shapes.
 */
function planFrame() {
	const { port, canvas } = live;
	if (st.view === 'plan' && port && canvas?.clientWidth) {
		return [port.X(0), port.Y(canvas.clientHeight - 26), port.X(canvas.clientWidth), port.Y(0)];
	}
	return frameOf(live.scene.shapes, 'plan') ?? [...EMPTY_FRAME];
}

/**
 * The map under the plan: put there from a picture, placed by its edges,
 * paled and greyed, replaced, or taken away.
 */
function mapSettings() {
	const { kit, scene } = live;
	const map = scene.map;
	const out = [el('div', { className: 'appd-sub' }, 'Map under the plan', kit.info('scene-map'))];
	const file = el('input', {
		type: 'file', accept: sc.MAP_TYPES.join(','), className: 'scene-map-file', hidden: true,
	});
	file.addEventListener('change', async () => {
		const chosen = file.files?.[0];
		file.value = '';
		if (!chosen) return;
		// Under the scene it was chosen for, where that was drawn: by the time it has been read, another may be in front.
		const { name } = scene;
		const frame = planFrame();
		const still = kit.whileOpen();
		let made;
		try {
			made = await mapFromFile(chosen);
		} catch (err) {
			kit.flash(err.message, 'warn');
			return;
		}
		if (!still()) return;
		const had = !!sc.readScenes(kit.raw()).find((s) => s.name === name)?.map;
		const box = had ? null : mapBoxIn(frame, made.width, made.height);
		kit.edit(had ? 'replace the map' : 'put a map under a scene', (raw) => {
			sc.setSceneMap(raw, name, had ? { src: made.src } : { src: made.src, box, pale: 0.5 });
			st.frame = null;
		});
		if (made.note) kit.flash(`The map was ${made.note}.`, 'info');
	});
	if (!map) {
		out.push(el('p', { className: 'hint appd-note' }, 'A site map or a drawing under the plan, to draw the shapes over: a PNG, a JPEG or a WebP picture.'));
		out.push(el('div', { className: 'appd-actions' }, kit.formButton('Put a map under the plan…', 'scene-map-add', () => file.click()), file));
		return out;
	}
	// Each edge changed alone, the other three as the model holds them.
	const edge = (i) => kit.numberBox(`scene-map-${i}`, map.box[i], (v) => {
		if (v == null) { kit.redraw(); return; }
		const box = [...map.box];
		box[i] = v;
		change('place the map', (raw, name) => {
			sc.setSceneMap(raw, name, { box });
			st.frame = null;
		});
	});
	out.push(el('div', { className: 'appd-sub' }, 'Its edges, in metres'));
	out.push(cells(['West', edge(0)], ['East', edge(2)]));
	out.push(cells(['South', edge(1)], ['North', edge(3)]));
	const pale = map.pale ?? 0;
	const pales = PALES.some(([v]) => v === pale) ? PALES : [...PALES, [pale, String(pale)]].sort((a, b) => a[0] - b[0]);
	out.push(kit.row('Drawn', kit.choice('scene-map-pale', pales.map(([v, label]) => [String(v), label]), String(pale),
		(v) => change('pale the map', (raw, name) => sc.setSceneMap(raw, name, { pale: Number(v) })))));
	out.push(kit.row('Colours', kit.choice('scene-map-grey', [['', 'its own'], ['grey', 'greys']], map.grey ? 'grey' : '',
		(v) => change(v ? 'draw the map in greys' : 'draw the map in its colours', (raw, name) => sc.setSceneMap(raw, name, { grey: v === 'grey' })))));
	out.push(el('p', { className: 'hint appd-note' },
		`${sizeText(map.src)} in the model file. Under the plan here and in the app’s pictures of the plan; not in the views from the south and the east, nor in three dimensions.`));
	out.push(el('div', { className: 'appd-actions' },
		kit.formButton('Replace…', 'scene-map-replace', () => file.click()), file,
		kit.formButton('Take the map away', 'scene-map-remove', () => change('take the map away', (raw, name) => {
			sc.setSceneMap(raw, name, null);
			st.frame = null;
		}), { danger: true })));
	return out;
}

// --- the scene as a table ---------------------------------------------------------------------

/**
 * The scene's shapes as rows of text, to copy into a spreadsheet, change
 * there and paste back: one edit, made when the table is applied, and only
 * where every row of it could be read.
 */
function openTable() {
	const { kit } = live;
	const name = st.scene;
	let text = sc.sceneTable(live.scene);
	let problems = [];
	const modal = openModal({
		info: dialogInfo('scene-table'),
		title: `${name} as a table`,
		subtitle: 'One row a shape. Copy it into a spreadsheet, change it there, and paste it back.',
		wide: true,
		className: 'scene-table-dialog',
		build: (body) => {
			const area = asTyped(el('textarea', {
				className: 'scene-table-text', spellcheck: false, wrap: 'off', 'aria-label': 'The shapes, a row each',
			}));
			area.value = text;
			area.addEventListener('input', () => { text = area.value; });
			const said = el('div', { className: 'scene-table-problems', role: 'status' });
			const say = () => {
				said.replaceChildren(...problems.slice(0, 12).map((p) => el('p', { className: 'appd-problem' }, p)));
				if (problems.length > 12) said.append(el('p', { className: 'hint' }, `And ${problems.length - 12} more.`));
			};
			say();
			const copy = el('button', { type: 'button', className: 'ghost' }, 'Copy');
			copy.addEventListener('click', async () => {
				try {
					await navigator.clipboard.writeText(text);
					kit.flash('The table is on the clipboard.', 'info');
				} catch {
					area.focus();
					area.select();
					kit.flash('Select it and copy it by hand: the browser kept the clipboard to itself.', 'warn');
				}
			});
			const cancel = el('button', { type: 'button', className: 'ghost' }, 'Cancel');
			cancel.addEventListener('click', () => modal.close());
			const apply = el('button', { type: 'button', className: 'primary' }, 'Use these shapes');
			apply.addEventListener('click', () => {
				const read = sc.readSceneTable(text);
				if (read.problems.length) {
					problems = read.problems;
					say();
					return;
				}
				modal.close();
				st.selected = new Set();
				kit.edit('set a scene from a table', (raw) => {
					sc.setSceneTable(raw, name, text);
					fitIfOutside(raw);
				}, { of: 'a scene' });
			});
			body.append(area, said, el('div', { className: 'pdf-foot' },
				el('span', { className: 'pdf-note' },
					`Columns: ${sc.TABLE_COLUMNS.join(', ')}. x and y are the middle of a shape as the plan shows it, and z the level `
						+ 'of its underside, in metres. A box takes dx, dy and dz; the others radius and height.'),
				copy, cancel, apply));
		},
	});
}
