/**
 * A picture of a scene with a run on it: the shapes of a scene, each
 * coloured by what it holds at one of the run's output times, and under them
 * the strip the time is moved from.
 *
 * A scene (../domain/scenes.js) places forms in space and says which of the
 * model's series each one shows. This is one view of it -- a plan, the scene
 * from a side, or the scene in three dimensions, to be turned by hand
 * (./scenespace.js); whole or cut -- with the run read onto it
 * (../domain/scenevalues.js): a slider over the output times and a button
 * that plays them, the nuclide the picture is of, and the scale its colours
 * are placed on. The colours are the ones a run is shown in on the diagram
 * (./holdings.js), one hue from the least to the most, and the key at the
 * foot of the picture says them in numbers.
 *
 * **One scale over the whole run**, up to the most any shape of the picture
 * holds at any time, so a colour means the same amount from the first time
 * to the last and the picture can be watched changing.
 *
 * **The slider goes over the output times by their order**, not by the
 * clock, for the reason the diagram's does: a run reported at a hundred
 * times in its first century and a hundred more to a hundred thousand years
 * would spend all but a hair of a clock's slider on the second half.
 *
 * What is chosen here -- the time, the nuclide, the scale, and where a
 * picture in three dimensions is looked at from -- is the viewer's, kept by
 * the page for as long as it is open (`state`) and written nowhere: the
 * part's settings say where a picture starts.
 *
 * **What moves between the shapes** is drawn over them as arrows, where the
 * part asks for it: worked out where the run is held (../sim/sceneflows.js),
 * asked for once a nuclide, and placed on the picture with its words
 * (./scenearrows.js). An arrow is as wide as what it carries at the time on
 * show, on a scale of its own over the whole run, of the kind the colours are
 * on.
 *
 * **Saved two ways**, from one menu. The picture as it stands is a picture:
 * SVG, PNG or JPEG. The run is all of its times: a moving picture of what is
 * on show, or the scene itself with every nuclide on it, for ParaView or
 * Tecplot (./scenesave.js).
 */

import { el } from './parts.js';
import { openMenu } from './menu.js';
import { freshCanvas } from './canvasparts.js';
import { savePainted } from './chart.js';
import { PICTURE_KINDS, fileName, saveBlob } from './picture.js';
import { RUN_KINDS, animationOf, runFile } from './scenesave.js';
import { timesSaid } from '../io/scenefiles.js';
import {
	SCALES, scaleFor, scaleKind, positionOn, tintAt, amountText,
} from './holdings.js';
import { fmtTime as fmtNumber } from './summary.js';
import { VIEWS, pictureOf, frameOf } from '../domain/scenegeom.js';
import { cutPlane } from '../domain/scenecamera.js';
import {
	ALL_NUCLIDES, sceneNuclides, scenePicks, sceneUnit, sceneValues, playedSteps,
} from '../domain/scenevalues.js';
import {
	sceneColours, washOf, viewport, shapeAt, placeLabels, seenOnPicture, footOf, paintScene, paintOver, paintNote, lengthText,
} from './scenepaint.js';
import {
	arrowRoutes, topOf, placeRoutes, arrowAt, arrowsAt, hiddenOf, keptClear, fluxUnit, arrowText,
} from './scenearrows.js';
import {
	SpacePicture, lookAt, lookText, pressOf, draggedLook, wheeledLook, keyedLook, pinchedLook, spaceTrouble,
} from './scenespace.js';
import { renderer } from './scene3d.js';
// A run is played at one pace wherever it is played.
import { PLAY_MS, PLAY_STEPS } from './appclock.js';

/**
 * A run saved as a moving picture has two dots a pixel, as a picture saved of
 * one of its times has -- up to so many dots a picture: one of a large part
 * on a large screen is written at the part's own size, or every picture of
 * the run would be several million dots to read back and pack.
 */
const MOVING_DOTS = 3e6;

/** What the choice of every nuclide is called. */
const ALL_LABEL = 'All together';

/** The view that is no flat one: the scene in three dimensions. */
export const SPACE = '3d';

/** What a cut across each axis is called after its place: `12 m north`. */
const CUT_WORD = { x: 'east', y: 'north', z: 'up' };

/** How far the pointer moves before a press is a drag, in pixels. */
const SLOP = 4;

/** How long a picture being zoomed or turned by keys stands still before its words are placed again. */
const SETTLE_MS = 160;


/**
 * What a shape is called on a picture: its name, or what it shows without
 * the sub-systems its block is in -- `Waste [p3]` for `Vault.Waste`.
 */
export function pictureLabel(shape) {
	if (shape?.name) return shape.name;
	const first = shape?.series?.[0];
	if (!first) return '';
	const base = first.block.slice(first.block.lastIndexOf('.') + 1);
	const index = Object.values(first.index ?? {});
	const more = shape.series.length > 1 ? ` +${shape.series.length - 1}` : '';
	return `${base}${index.length ? ` [${index.join(', ')}]` : ''}${more}`;
}

/**
 * What a view is called over a picture: `Plan`, `Section 12 m north`, `3D
 * from the south-east, 30° up, cut 12 m north`.
 *
 * @param {{axis?: string, look?: object}} [space]  of a picture in three
 *   dimensions: the axis it is cut across, and where it is looked at from
 */
export function viewCaption(view, cut = null, { axis = 'z', look = null } = {}) {
	const cutting = cut != null && Number.isFinite(cut);
	const at = cutting ? `${cut < 0 ? '−' : ''}${lengthText(Math.abs(cut))}` : '';
	if (view === SPACE) {
		return `3D ${lookText(look)}${cutting ? `, cut ${at} ${CUT_WORD[axis] ?? CUT_WORD.z}` : ''}`;
	}
	const v = VIEWS[view] ?? VIEWS.plan;
	if (!cutting) return v.name;
	if (view === 'plan' || !VIEWS[view]) return `Plan ${at} up`;
	return `Section ${at} ${view === 'front' ? 'north' : 'east'}`;
}

/**
 * What the colours of a picture are of, for its key: the nuclide and the
 * unit, as far as there is one of each.
 */
function keyTitle(nuclide, unit, per) {
	const of = nuclide === ALL_NUCLIDES ? 'all nuclides' : (nuclide ?? '');
	let u = unit == null ? 'mixed units' : unit;
	if (per === 'volume' && unit != null) u = `${unit || '1'}/m³`;
	return [of, u].filter(Boolean).join(' · ');
}

export class SceneView {
	/**
	 * @param {object} [opts]
	 * @param {object} [opts.state]  what the viewer has chosen, kept by the
	 *   page: `{k, nuclide, scale}`
	 */
	constructor({ state = {} } = {}) {
		this.state = state;
		this.cfg = null;
		this.items = [];
		this.values = null;
		this.times = 0;
		this.playing = false;
		this.timer = 0;
		this.raf = 0;
		this.hover = null;
		/** The picture in three dimensions, where that is the view; a drag of it in hand; and its fingers. */
		this.space = null;
		this.gesture = null;
		this.fingers = new Map();
		this.moving = false;
		this.settling = 0;
		/** What the strip says while a run is being saved, and what it said of the last one that was. */
		this.saving = '';
		this.told = '';
		/** The output time a picture to keep is being painted at, while it is. */
		this.frameK = null;
		/**
		 * What moves between the shapes: the page's reading of it (`flows`, with
		 * `data`, `error` and `pending`), the reading the arrows on show are of
		 * (`shown`: this one's, or the last while this one is on its way), the
		 * arrows it makes, where each goes on the picture as it stands, what was
		 * last painted of them, how many cannot be drawn from here, and the one
		 * under the pointer.
		 */
		this.flows = null;
		this.shown = null;
		this.routes = [];
		this.arrowScale = scaleFor(0);
		this.arrowPlaces = null;
		this.arrowsFor = '';
		this.drawnArrows = [];
		this.hidden = 0;
		this.hoverArrow = null;
		this.again = () => this.draw();
		this.build();
	}

	/**
	 * The place of the output time on show: the page's, where the page has
	 * one time for all its parts (`cfg.clock`), and otherwise the picture's
	 * own, which its strip moves.
	 */
	get k() {
		if (this.frameK != null) return this.frameK;
		const clock = this.cfg?.clock;
		if (clock && clock.k >= 0 && clock.k < this.times) return clock.k;
		return this.state.k ?? 0;
	}

	build() {
		this.canvas = el('canvas', { className: 'scene-canvas', role: 'img' });
		this.wrap = el('div', { className: 'scene-wrap' }, this.canvas);
		this.canvas.addEventListener('pointermove', (ev) => this.moved(ev));
		this.canvas.addEventListener('pointerleave', () => { if (!this.gesture) this.point(null, null); });
		this.canvas.addEventListener('pointerdown', (ev) => this.pressed(ev));
		this.canvas.addEventListener('pointerup', (ev) => this.released(ev));
		this.canvas.addEventListener('pointercancel', (ev) => this.released(ev));
		this.canvas.addEventListener('wheel', (ev) => this.wheeled(ev), { passive: false });
		this.canvas.addEventListener('dblclick', () => { if (this.spatial()) this.home(); });
		this.canvas.addEventListener('keydown', (ev) => this.keyed(ev));
		this.canvas.addEventListener('contextmenu', (ev) => { if (this.spatial()) ev.preventDefault(); });

		this.play = el('button', { type: 'button', className: 'ghost holdings-play' });
		this.play.addEventListener('click', () => this.run());
		this.range = el('input', {
			type: 'range', className: 'holdings-time', min: '0', max: '0', step: '1', value: '0',
			'aria-label': 'Output time',
		});
		this.range.addEventListener('input', () => {
			// Read before anything is brought up to date: stopping a run being
			// played puts the slider where the time on show is.
			this.state.k = Number(this.range.value);
			this.run(false);
		});
		this.when = el('span', { className: 'holdings-when' });
		this.nuclideBox = el('select', { className: 'holdings-family', 'aria-label': 'Nuclide' });
		this.nuclideBox.addEventListener('change', () => {
			this.state.nuclide = this.nuclideBox.value;
			this.read();
			this.sync();
			this.draw();
		});
		this.scaleBox = el('select', { className: 'holdings-scale', 'aria-label': 'Scale' });
		for (const s of SCALES) this.scaleBox.append(el('option', { value: s.id }, s.label));
		this.scaleBox.addEventListener('change', () => {
			this.state.scale = this.scaleBox.value;
			this.read();
			this.sync();
			this.draw();
		});
		this.save = el('button', { type: 'button', className: 'ghost scene-save' }, 'Save');
		this.save.addEventListener('click', () => {
			const box = this.save.getBoundingClientRect();
			// The run is saved once there is one on the picture.
			const run = this.times > 0 && !!this.values?.size;
			const why = this.cfg?.results ? 'nothing to show' : 'after a run';
			openMenu({
				x: box.left,
				y: box.bottom + 2,
				items: [
					{ heading: 'The picture' },
					// What the graphics card draws is saved as it is drawn: in dots, not in lines.
					...Object.entries(PICTURE_KINDS).filter(([kind]) => kind !== 'svg' || !this.spatial()).map(([kind, spec]) => ({
						label: spec.label,
						onPick: () => { this.savePicture(kind).catch(() => {}); },
					})),
					{ separator: true },
					{ heading: 'The run' },
					...Object.entries(RUN_KINDS).map(([kind, spec]) => ({
						label: spec.label,
						disabled: !run,
						hint: run ? '' : why,
						onPick: () => { this.saveRun(kind); },
					})),
				],
			});
		});
		this.back = el('button', { type: 'button', className: 'ghost scene-home', hidden: true }, 'Reset view');
		this.back.addEventListener('click', () => this.home());
		this.readout = el('span', { className: 'scene-readout', role: 'status' });
		this.bar = el('div', { className: 'scene-bar', role: 'group', 'aria-label': 'The run on the scene' },
			el('span', { className: 'holdings-row holdings-controls' }, this.play, this.range, this.when),
			el('span', { className: 'holdings-row' }, this.nuclideBox, this.scaleBox, this.back, this.save),
			this.readout);
		this.el = el('div', { className: 'scene-view' }, this.wrap, this.bar);

		this.observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => {
			this.unplace();
			this.draw();
		});
		this.observer?.observe(this.wrap);
		this.setPlaying(false);
	}

	/**
	 * Shows a scene and a run.
	 *
	 * @param {object} cfg
	 * @param {object[]} cfg.shapes  the scene's shapes
	 * @param {string} cfg.view  one of `VIEWS`
	 * @param {number|null} cfg.cut  where the view is cut, or null for whole
	 * @param {'amount'|'volume'} cfg.per
	 * @param {string} cfg.scale  the scale the picture starts on
	 * @param {string} cfg.nuclide  the nuclide it starts on, where it is one of them
	 * @param {number|null} cfg.at  the time it starts at
	 * @param {boolean} cfg.labels
	 * @param {boolean} cfg.key
	 * @param {object|null} cfg.results  `{t, outputs, column}`
	 * @param {string} cfg.timeUnit
	 * @param {string} cfg.name  what the picture is called, for a file of it
	 * @param {object|null} [cfg.clock]  the time on show on the page the
	 *   picture is on (./appclock.js), where the page has one: the picture is
	 *   at that time, `tick()` brings it there when the time moves, and its own
	 *   play button and slider are put away
	 */
	show(cfg) {
		const moved = !this.cfg || this.cfg.shapes !== cfg.shapes || this.cfg.view !== cfg.view
			|| this.cfg.cut !== cfg.cut || this.cfg.labels !== cfg.labels || this.cfg.cutAxis !== cfg.cutAxis;
		this.cfg = cfg;
		const spatial = cfg.view === SPACE;
		if (spatial) {
			this.space ??= new SpacePicture();
			this.space.of(cfg.shapes);
			renderer()?.waiting.add(this.again);
			// Where it is looked at from is the viewer's, until the part says another place to start from.
			const from = JSON.stringify(cfg.from ?? null);
			if (!this.state.look || this.state.lookOf !== from) {
				this.state.look = lookAt(cfg.from);
				this.state.lookOf = from;
			}
			this.items = [];
			this.frame = null;
			if (moved) this.unplace();
		} else if (moved) {
			this.items = pictureOf(cfg.shapes, cfg.view, cfg.cut);
			this.frame = frameOf(cfg.shapes, cfg.view);
			this.unplace();
		}
		this.canvas.classList.toggle('is-space', spatial);
		// One that is turned takes the keys, and is reached by them; a flat one is a picture and no more.
		if (spatial) this.canvas.tabIndex = 0;
		else this.canvas.removeAttribute('tabindex');
		this.canvas.setAttribute('role', spatial ? 'application' : 'img');
		this.back.hidden = !spatial;
		this.read();
		this.sync();
		this.draw();
	}

	/** Whether the picture is the one in three dimensions. */
	spatial() {
		return this.cfg?.view === SPACE;
	}

	/** The plane the picture in three dimensions is cut by, or null for whole. */
	plane() {
		const { cut, cutAxis, from } = this.cfg;
		if (cut == null || !Number.isFinite(cut)) return null;
		return cutPlane(cutAxis ?? 'z', cut, from);
	}

	/** Puts the picture back as it opened: seen from where its part says, fitted, in the middle. */
	home() {
		if (!this.spatial()) return;
		this.state.look = lookAt(this.cfg.from);
		this.unplace();
		this.draw();
	}

	/** Where the words and the arrows go is worked out again: the picture is not the one they were placed on. */
	unplace() {
		this.places = null;
		this.arrowPlaces = null;
	}

	/** The look is changing: the words are left off until it has stood still a moment. */
	settle() {
		this.moving = true;
		clearTimeout(this.settling);
		this.settling = setTimeout(() => {
			this.moving = false;
			this.unplace();
			this.draw();
		}, SETTLE_MS);
		this.draw();
	}

	pressed(ev) {
		if (!this.spatial() || !this.space?.camera) return;
		this.canvas.focus({ preventScroll: true });
		const box = this.canvas.getBoundingClientRect();
		if (ev.pointerType === 'touch') {
			this.fingers.set(ev.pointerId, [ev.clientX - box.left, ev.clientY - box.top]);
			if (this.fingers.size === 2) {
				// A second finger: the two of them bring the picture closer and move it.
				this.gesture = {
					kind: 'pinch', from: [...this.fingers.values()].map((p) => [...p]), look: this.state.look, camera: this.space.camera, moved: true,
				};
				return;
			}
			if (this.fingers.size > 2) return;
		} else if (ev.button > 2) return;
		if (ev.button === 1) ev.preventDefault();
		this.gesture = {
			kind: pressOf(ev), x: ev.clientX, y: ev.clientY, look: this.state.look, camera: this.space.camera, moved: false, pointer: ev.pointerId,
		};
		try { this.canvas.setPointerCapture(ev.pointerId); } catch { /* a pointer already gone */ }
	}

	moved(ev) {
		const g = this.gesture;
		if (!g) { this.pointAt(ev); return; }
		if (g.kind === 'pinch') {
			if (!this.fingers.has(ev.pointerId)) return;
			const box = this.canvas.getBoundingClientRect();
			this.fingers.set(ev.pointerId, [ev.clientX - box.left, ev.clientY - box.top]);
			if (this.fingers.size === 2) this.state.look = pinchedLook(g.look, g.camera, g.from, [...this.fingers.values()]);
			this.draw();
			return;
		}
		const dx = ev.clientX - g.x;
		const dy = ev.clientY - g.y;
		if (!g.moved && Math.hypot(dx, dy) < SLOP) return;
		g.moved = true;
		this.hover = null;
		this.hoverArrow = null;
		this.state.look = draggedLook(g.kind, g.look, g.camera, dx, dy);
		this.draw();
	}

	released(ev) {
		this.fingers.delete(ev.pointerId);
		const g = this.gesture;
		if (!g) return;
		if (g.kind === 'pinch' && this.fingers.size >= 2) return;
		this.gesture = null;
		if (g.pointer != null) {
			try { this.canvas.releasePointerCapture(g.pointer); } catch { /* already released */ }
		}
		if (g.moved) {
			this.unplace();
			this.say();
			this.draw();
		}
	}

	wheeled(ev) {
		if (!this.spatial() || !this.space?.camera) return;
		// The wheel is the page's until the picture has been taken hold of: a
		// page of an app scrolls under it. With Ctrl it is the picture's
		// anywhere, which is also what a pinch on a trackpad arrives as.
		if (document.activeElement !== this.canvas && !ev.ctrlKey && !ev.metaKey) return;
		ev.preventDefault();
		this.state.look = wheeledLook(this.state.look, this.space.camera, ev, this.canvas.getBoundingClientRect());
		this.settle();
	}

	keyed(ev) {
		if (!this.spatial() || !this.space?.camera) return;
		const next = keyedLook(this.state.look, this.space.camera, ev, lookAt(this.cfg.from));
		if (!next) return;
		// Taken: a key the page acts on and leaves is the browser's too.
		ev.preventDefault();
		this.state.look = next;
		this.settle();
	}

	/** Reads the run onto the shapes: the nuclides, what each shape adds up, the scale. */
	read() {
		const { cfg, state } = this;
		const r = cfg?.results;
		const times = r?.t?.length ?? 0;
		if (times !== this.times) this.run(false, { quiet: true });
		this.times = times;
		this.values = null;
		this.nuclides = [];
		this.nuclide = null;
		this.unit = '';
		this.waiting = false;
		this.scale = scaleFor(0, state.scale ?? cfg?.scale);
		if (!times) {
			// No run: no arrows left over from the last one.
			this.readFlows();
			return;
		}
		this.nuclides = sceneNuclides(r.outputs, cfg.shapes);
		const choices = this.nuclides.length > 1 ? [...this.nuclides, ALL_NUCLIDES] : this.nuclides;
		this.choices = choices;
		let nuclide = state.nuclide;
		if (!choices.includes(nuclide)) nuclide = choices.includes(cfg.nuclide) ? cfg.nuclide : (choices[0] ?? null);
		this.nuclide = nuclide;
		const picks = scenePicks(r.outputs, cfg.shapes, nuclide);
		this.unit = sceneUnit(r.outputs, picks);
		const { values, top, waiting } = sceneValues(cfg.shapes, picks, r.column, times, cfg.per);
		this.values = values;
		this.waiting = waiting;
		this.scale = scaleFor(top, state.scale ?? cfg.scale);
		if (!Number.isInteger(state.k) || state.k < 0 || state.k >= times) state.k = this.startAt();
		this.readFlows();
	}

	/**
	 * What moves between the shapes, for the nuclide on show: asked of the
	 * page, which has it worked out where the run is held and draws the part
	 * again when it comes. Nothing where the part draws no arrows.
	 */
	readFlows() {
		const { cfg, state } = this;
		const r = cfg?.results;
		const before = this.shown;
		this.flows = null;
		this.shown = null;
		this.routes = [];
		const mode = cfg?.arrows;
		if ((mode === 'net' || mode === 'each') && r?.flows && this.times) {
			const shapes = cfg.shapes.map((s) => ({ id: s.id, series: s.series ?? [] }));
			this.flows = r.flows(shapes, this.nuclide, cfg.user ?? null);
			// A reading on its way leaves the arrows of the last one up, as a
			// profile's does: a control moved on a running app is a new run and so
			// a new reading, and arrows that went between the two would blink.
			const data = this.flows?.data ?? (this.flows?.pending ? before : null);
			if (data) {
				this.shown = data;
				this.routes = arrowRoutes(data, mode, cfg.shapes.map((s) => s.id));
			}
		}
		this.arrowScale = scaleFor(topOf(this.routes), state.scale ?? cfg?.scale);
	}

	/**
	 * Which arrows there are, in a word, for knowing when they are others:
	 * other arrows are placed again, and the same ones stay where they are.
	 */
	routesSaid() {
		return `${this.cfg?.arrows ?? ''}|${this.routes.map((r) => r.key).join('\u0000')}`;
	}

	/** What moves is counted in, per unit of the model's time: `Bq/year`. */
	flowUnit() {
		return fluxUnit(this.shown?.unit, this.cfg.timeUnit);
	}

	/** The key to the arrows' widths, where the part has keys: none where nothing moves (`arrowKeyOf`). */
	arrowKey() {
		if (!this.cfg.key) return null;
		return { scale: this.arrowScale, title: `Flux · ${this.flowUnit()}` };
	}

	/**
	 * Where each arrow goes on a picture, from what it shows of each shape:
	 * placed again only where the picture or the arrows are not the ones they
	 * were placed for, except for a picture to keep, which is placed on its own.
	 *
	 * @param {string} placed  what the picture is, in a word
	 * @param {() => object[]} partsOf  what it shows of each shape (`seenOnPicture`)
	 * @param {number[]} bounds  where on it the scene is drawn, `[left, top, right, bottom]`
	 */
	arrowsPlaced(placed, partsOf, bounds, print) {
		if (!this.routes.length) return null;
		const said = `${placed}|${this.routesSaid()}`;
		if (!print && this.arrowPlaces && this.arrowsFor === said) return this.arrowPlaces;
		const parts = partsOf();
		let box = null;
		for (const p of parts) {
			box = box ? [Math.min(box[0], p.box[0]), Math.min(box[1], p.box[1]), Math.max(box[2], p.box[2]), Math.max(box[3], p.box[3])] : [...p.box];
		}
		const centre = box ? [(box[0] + box[2]) / 2, (box[1] + box[3]) / 2] : [(bounds[0] + bounds[2]) / 2, (bounds[1] + bounds[3]) / 2];
		const lay = placeRoutes(this.routes, new Map(parts.map((p) => [p.shape.id, p])), { centre, bounds, mode: this.cfg.arrows });
		if (!print) {
			this.arrowPlaces = lay;
			this.arrowsFor = said;
		}
		return lay;
	}

	/** The arrows as they are at the time on show (`arrowsAt`), the one pointed at marked on the screen's. */
	arrowsNow(lay, print) {
		return arrowsAt(this.routes, lay, this.k, this.arrowScale, print ? null : this.hoverArrow);
	}

	/** The output time a picture opens at: the one nearest the time its part names, or the first. */
	startAt() {
		const { at } = this.cfg;
		const t = this.cfg.results.t;
		if (at == null || !Number.isFinite(at)) return 0;
		let best = 0;
		for (let k = 1; k < t.length; k++) if (Math.abs(t[k] - at) < Math.abs(t[best] - at)) best = k;
		return best;
	}

	/** The strip, brought up to what is shown. */
	sync() {
		const { cfg, state } = this;
		const ready = this.times > 0 && !!this.values?.size;
		// The page's time is moved by the page's slider: two sliders for one
		// time would be one too many, so the strip keeps the time in words.
		const timed = !!cfg?.clock;
		for (const part of [this.play, this.range]) {
			part.disabled = !ready || this.times < 2;
			part.hidden = timed;
		}
		this.nuclideBox.disabled = !ready;
		this.scaleBox.disabled = !ready;
		this.when.hidden = !ready;
		const choices = ready ? (this.choices ?? []) : [];
		const filled = choices.join('\u0000');
		if (this.filledNuclides !== filled) {
			this.filledNuclides = filled;
			this.nuclideBox.replaceChildren(...choices.map((n) => el('option', { value: n }, n === ALL_NUCLIDES ? ALL_LABEL : n)));
		}
		this.nuclideBox.hidden = !choices.length;
		if (choices.length) this.nuclideBox.value = this.nuclide ?? '';
		this.scaleBox.value = scaleKind(state.scale ?? cfg?.scale).id;
		this.setPlaying(ready && this.playing);
		if (ready) {
			this.range.max = String(this.times - 1);
			if (this.range.value !== String(this.k)) this.range.value = String(this.k);
			const when = `${fmtNumber(cfg.results.t[this.k])} ${cfg.timeUnit}`;
			if (this.when.textContent !== when) this.when.textContent = when;
		}
		this.say();
	}

	/** What the strip says beside its controls: the shape under the pointer, or how things stand. */
	say() {
		let text = '';
		const shape = this.hover ? this.cfg?.shapes.find((s) => s.id === this.hover) : null;
		// Said at the time on show, which may have moved since the arrow was drawn.
		const route = this.hoverArrow ? this.routes.find((r) => r.key === this.hoverArrow) : null;
		if (this.saving) text = this.saving;
		else if (route) {
			text = arrowText(route, this.k, {
				named: (id) => pictureLabel(this.cfg.shapes.find((s) => s.id === id)) || 'a shape',
				unit: this.flowUnit(),
				net: this.cfg.arrows === 'net',
			});
		}
		else if (shape) {
			const name = pictureLabel(shape) || 'A shape';
			const v = this.values?.get(shape.id)?.[this.k];
			if (!shape.series?.length) text = `${name}: shows nothing`;
			else if (v === undefined) text = `${name}: nothing of ${this.nuclide === ALL_NUCLIDES ? 'these nuclides' : (this.nuclide ?? 'this')}`;
			else text = `${name}: ${amountText(v, this.unitText())}`;
		} else if (!this.cfg?.results) text = 'Results appear here once the model has run.';
		else if (!this.values?.size) text = '';
		else if (this.waiting) text = 'Working out what the shapes hold…';
		else if (this.flows?.pending) text = 'Working out what moves between the shapes…';
		else if (this.told) text = this.told;
		else if (this.flows?.error) text = this.flows.error;
		else if (this.scale.empty) text = 'Nothing above zero to show.';
		else if (this.hidden) {
			text = `${this.hidden} ${this.hidden === 1 ? 'arrow is' : 'arrows are'} not drawn: a shape at one end is hidden from this view.`;
		}
		if (this.readout.textContent !== text) this.readout.textContent = text;
	}

	/** The unit a value of the picture is said in. */
	unitText() {
		if (this.unit == null) return '';
		return this.cfg.per === 'volume' ? `${this.unit || '1'}/m³` : this.unit;
	}

	setPlaying(on) {
		this.play.textContent = on ? '❚❚' : '▶';
		this.play.title = on ? 'Pause' : 'Play the run, from the first output time to the last';
		this.play.setAttribute('aria-label', on ? 'Pause' : 'Play');
	}

	/**
	 * Plays the run from the time on show to its last -- from its first,
	 * where it is at the last -- or stops playing it.
	 */
	run(on = !this.playing, { quiet = false } = {}) {
		clearInterval(this.timer);
		this.timer = 0;
		this.playing = false;
		if (on && this.times > 1 && this.values?.size) {
			const last = this.times - 1;
			if (this.state.k >= last) this.state.k = 0;
			// A run of thousands of output times is played in steps of several.
			const { stride } = playedSteps(this.times, PLAY_STEPS);
			this.playing = true;
			this.timer = setInterval(() => {
				const end = this.times - 1;
				this.state.k = Math.min(end, this.state.k + stride);
				if (this.state.k >= end || !this.el.isConnected) {
					this.run(false);
					return;
				}
				this.sync();
				this.draw();
			}, PLAY_MS);
		}
		if (quiet) return;
		this.sync();
		this.draw();
	}

	/** The page's time has moved: the strip and the picture are brought to it. */
	tick() {
		if (!this.cfg) return;
		this.sync();
		this.draw();
	}

	pointAt(ev) {
		const box = this.canvas.getBoundingClientRect();
		const x = ev.clientX - box.left;
		const y = ev.clientY - box.top;
		// An arrow is over the shapes, and is what is pointed at where there is one.
		const arrow = arrowAt(this.drawnArrows, x, y);
		if (arrow) {
			this.point(null, arrow.key);
			return;
		}
		if (this.spatial()) {
			// Asked of the picture as it stands: not of one that is still being turned.
			if (this.moving || !this.space?.camera) return;
			this.point(this.space.shapeAt(x, y)?.id ?? null);
			return;
		}
		if (!this.port) return;
		const it = shapeAt(this.items, this.port.X(x), this.port.Y(y));
		this.point(it?.shape.id ?? null);
	}

	/** The shape under the pointer, or the arrow: by the shape's id, or by the arrow's key. */
	point(id, arrow = null) {
		if (this.hover === id && this.hoverArrow === arrow) return;
		this.hover = id;
		this.hoverArrow = arrow;
		// What was said of a run saved has been read by whoever now points at a shape.
		if (id || arrow) this.told = '';
		this.say();
		this.draw();
	}

	/** Draws the picture at the next frame: once, however often it is asked. */
	draw() {
		if (this.raf) return;
		this.raf = requestAnimationFrame(() => {
			this.raf = 0;
			this.paint();
		});
	}

	/** The colours are read again: the theme has changed. */
	redraw() {
		this.colours = null;
		this.unplace();
		this.space?.fresh();
		this.draw();
	}

	paint() {
		if (!this.cfg || !this.el.isConnected) return;
		const made = freshCanvas(this.canvas, 320, 220);
		if (!made) return;
		const { ctx, w, h } = made;
		const hidden = this.hidden;
		if (this.spatial()) {
			this.port = null;
			this.paintSpace(ctx, w, h, { ratio: window.devicePixelRatio || 1 });
		} else {
			const m = this.model(ctx, w, h);
			this.port = m.port;
			this.drawnArrows = m.arrows;
			this.hidden = m.hidden;
			paintScene(ctx, w, h, m);
		}
		this.canvas.setAttribute('aria-label', this.caption());
		// An arrow pointed at that is no longer drawn is no longer pointed at.
		if (this.hoverArrow && !this.drawnArrows.some((d) => d.key === this.hoverArrow)) {
			this.hoverArrow = null;
			this.say();
		} else if (hidden !== this.hidden) this.say();
	}

	/**
	 * Paints the picture in three dimensions: the solids by the graphics
	 * card, and over them the words and the foot the flat pictures have.
	 *
	 * @param {{print?: boolean, ratio?: number}} [opts]  `print` for a
	 *   picture to keep; `ratio` the device pixels a pixel of it
	 * @returns {boolean} whether it could be drawn
	 */
	paintSpace(ctx, w, h, { print = false, ratio = 1 } = {}) {
		const { cfg, state, space } = this;
		const c = (this.colours ??= sceneColours(this.el));
		const look = this.lookOf();
		const key = cfg.key && this.values?.size
			? { scale: this.scale, title: keyTitle(this.nuclide, this.unit, cfg.per) } : null;
		const room = { head: print ? 20 : 0, foot: 0 };
		// As on a flat picture: the foot's scale bar is as long as the scale
		// makes it, and the scale is what the foot leaves room for.
		const draft = {
			colours: c, bar: true, axes: true, key, arrowKey: this.arrowKey(), port: space.cameraFor(state.look, w, h, room),
		};
		room.foot = footOf(ctx, w, draft).height;
		const camera = space.paint(ctx, w, h, {
			look: state.look, plane: this.plane(), colours: c, fill: (shape) => look(shape).fill,
			marked: !print && this.hover ? new Set([this.hover]) : null, ratio, ...room,
		});
		if (!camera) {
			// Why not is said where the picture would be.
			paintNote(ctx, w, h, spaceTrouble(), c);
			return false;
		}
		const foot = footOf(ctx, w, { ...draft, port: camera });
		// The words and the arrows are placed for a picture that stands still, and kept while it does.
		let places = null;
		let lay = null;
		const still = !(this.gesture?.moved || this.moving);
		if (still) {
			const placed = `${w}x${h}|${space.standing()}`;
			lay = this.arrowsPlaced(placed, () => space.parts(), [0, room.head, w, h - room.foot], print);
			if (cfg.labels) {
				const words = `${placed}|${lay ? this.routesSaid() : ''}`;
				if (print) {
					places = space.places(ctx, this.wordsOf, c.font, keptClear(lay));
				} else {
					if (!this.places || this.placedFor !== words) {
						this.places = space.places(ctx, this.wordsOf, c.font, keptClear(lay));
						this.placedFor = words;
					}
					places = this.places;
				}
			}
		}
		const arrows = this.arrowsNow(lay, print);
		if (!print) {
			this.drawnArrows = arrows;
			// While it is turned the arrows are left off, and nothing is said of the ones that cannot be drawn.
			this.hidden = still ? hiddenOf(lay) : this.hidden;
		}
		paintOver(ctx, w, h, {
			items: cfg.shapes.map((shape) => ({ shape })), port: camera, colours: c, look, places, arrows,
			bar: true, axes: space.axes(), key, arrowKey: draft.arrowKey, foot, caption: print ? this.caption() : '',
		});
		return true;
	}

	/** What the picture is of, in a line: the scene, the view, the time and the nuclide. */
	caption() {
		const { cfg, state } = this;
		const when = this.values?.size && this.times ? `${fmtNumber(cfg.results.t[this.k])} ${cfg.timeUnit}` : '';
		const of = this.nuclide === ALL_NUCLIDES ? 'all nuclides' : (this.nuclide ?? '');
		return [cfg.name, viewCaption(cfg.view, cfg.cut, { axis: cfg.cutAxis, look: state.look }), when, of].filter(Boolean).join(' · ');
	}

	/**
	 * What is painted: `paintScene`'s model, for a picture `w` by `h`.
	 *
	 * @param {object} ctx  what it will be painted on, to measure its words with
	 * @param {{print?: boolean}} [opts]  `print` for a picture to keep: its
	 *   caption written on it, and nothing of the pointer
	 */
	model(ctx, w, h, { print = false } = {}) {
		const { cfg } = this;
		const c = (this.colours ??= sceneColours(this.el));
		const look = this.lookOf();
		const key = cfg.key && this.values?.size
			? { scale: this.scale, title: keyTitle(this.nuclide, this.unit, cfg.per) } : null;
		const head = print ? 20 : 0;
		// The foot's scale bar is as long as the picture's scale makes it, and
		// the picture's scale is what the foot leaves room for: fitted without
		// a foot first, which settles how many rows the foot takes.
		const draft = {
			colours: c, bar: true, key, arrowKey: this.arrowKey(), port: viewport(this.frame, w, h, { head }),
		};
		const port = viewport(this.frame, w, h, { head, foot: footOf(ctx, w, draft).height });
		const foot = footOf(ctx, w, { ...draft, port });
		const placed = `${w}x${h}|${head}|${foot.height}`;
		const lay = this.arrowsPlaced(placed, () => seenOnPicture(this.items, port), [0, head, w, h - foot.height], print);
		let places = null;
		if (cfg.labels) {
			const words = `${placed}|${lay ? this.routesSaid() : ''}`;
			if (print) {
				places = placeLabels(ctx, this.items, port, this.wordsOf, c.font, keptClear(lay));
			} else {
				if (!this.places || this.placedFor !== words) {
					this.places = placeLabels(ctx, this.items, port, this.wordsOf, c.font, keptClear(lay));
					this.placedFor = words;
				}
				places = this.places;
			}
		}
		return {
			items: this.items,
			port,
			colours: c,
			look,
			places,
			selected: !print && this.hover ? new Set([this.hover]) : null,
			arrows: this.arrowsNow(lay, print),
			hidden: hiddenOf(lay),
			bar: true,
			view: cfg.view,
			key,
			arrowKey: draft.arrowKey,
			foot,
			caption: print ? this.caption() : '',
		};
	}

	/**
	 * How each shape is drawn now, at the time and for the nuclide on show:
	 * `{fill, ink, dim, name, value, dashed}`, for either kind of picture.
	 */
	lookOf() {
		const { cfg } = this;
		const c = (this.colours ??= sceneColours(this.el));
		const k = this.k;
		return (shape) => {
			const name = cfg.labels ? pictureLabel(shape) : '';
			if (!shape.series?.length) {
				const colour = c.shapes[shape.colour];
				return {
					fill: washOf(colour ?? c.faint, c.surface, colour ? 0.34 : 0.16), ink: c.muted, dim: c.faint, name, value: '',
				};
			}
			const v = this.values?.get(shape.id)?.[k];
			const p = v === undefined ? null : positionOn(this.scale, v);
			if (p == null) return { fill: c.surface, dashed: true, ink: c.muted, dim: c.faint, name, value: '' };
			const tint = tintAt(c.ramp, p);
			return {
				fill: tint.fill, ink: tint.strong, dim: tint.dim, name, value: cfg.labels ? amountText(v) : '',
			};
		};
	}

	/** What a shape's label is made of, for placing it: its name, and whether a number goes under it. */
	wordsOf = (shape) => ({ name: pictureLabel(shape), valued: !!shape.series?.length });

	/**
	 * Saves the picture as it stands -- its time, its nuclide, its scale --
	 * with a line over it saying what it is of.
	 *
	 * @param {'svg'|'png'|'jpeg'} kind
	 * @returns {Promise<{file: string, width: number, height: number}>}
	 */
	async savePicture(kind) {
		const spec = PICTURE_KINDS[kind];
		if (!spec) throw new Error(`'${kind}' is not a picture format`);
		const w = Math.max(1, this.wrap.clientWidth);
		const h = Math.max(1, this.wrap.clientHeight) + 20;
		const c = sceneColours(this.el);
		const pic = {
			kind,
			file: fileName([this.cfg.name, 'scene'], spec.extension),
			width: w,
			height: h,
			scale: 2,
			background: c.surface,
			title: this.caption(),
		};
		if (this.spatial()) {
			if (kind === 'svg') throw new Error('A picture in three dimensions is saved as PNG or JPEG.');
			// Where none can be drawn the view says so, and no file is made of the saying.
			if (!SpacePicture.drawing()) throw new Error(spaceTrouble());
			const saved = await savePainted({ ...pic, paint: (ctx) => { this.paintSpace(ctx, w, h, { print: true, ratio: pic.scale }); } });
			// The same surface drew the saved picture: the one on screen is drawn again.
			this.draw();
			return saved;
		}
		return savePainted({ ...pic, paint: (ctx) => paintScene(ctx, w, h, this.model(ctx, w, h, { print: true })) });
	}

	/**
	 * Paints the picture as it is at one of the run's output times, to keep:
	 * with its caption, and nothing of the pointer.
	 *
	 * @returns {boolean} whether it could be drawn
	 */
	paintAt(ctx, w, h, k, ratio) {
		// Not by moving the time on show: that may be the page's, and a page
		// whose every part jumped through the run while one of them was saved
		// would be saving more than was asked.
		this.frameK = k;
		try {
			if (this.spatial()) return this.paintSpace(ctx, w, h, { print: true, ratio });
			paintScene(ctx, w, h, this.model(ctx, w, h, { print: true }));
			return true;
		} finally {
			this.frameK = null;
		}
	}

	/** While a run is being saved the picture is not changed under it: nothing of it is reached. */
	busy(on) {
		for (const part of [this.wrap, ...this.bar.querySelectorAll('.holdings-row')]) part.inert = on;
		this.el.classList.toggle('is-saving', on);
	}

	/**
	 * Saves the run on the picture, all of its times: as a moving picture of
	 * what is on show, or as the scene itself for ParaView or for Tecplot
	 * (./scenesave.js). The strip says how far it has got, and then what was
	 * written -- or why nothing was.
	 *
	 * @param {'gif'|'paraview'|'tecplot'} kind
	 * @returns {Promise<string|null>} the file's name, or null where none was made
	 */
	async saveRun(kind) {
		const spec = RUN_KINDS[kind];
		const { cfg } = this;
		if (!spec || this.saving || !cfg?.results || !this.times || !this.values?.size) return null;
		this.run(false, { quiet: true });
		// A page playing its run stops too: every step of it would draw this
		// picture again between two of the pictures being kept.
		if (cfg.clock?.playing) cfg.clock.play(false);
		const tell = (text) => { this.saving = text; this.say(); };
		// Given up where the picture becomes another while it is saved: a new run, or other settings of its part.
		const of = (c) => [c?.shapes.length, c?.view, c?.cut, c?.cutAxis, JSON.stringify(c?.from ?? null), c?.per, c?.labels, c?.key, c?.arrows].join('|');
		const was = of(cfg);
		const still = () => {
			if (!this.el.isConnected || this.cfg?.results?.t !== cfg.results.t || of(this.cfg) !== was) {
				throw new Error('The picture changed while its run was being saved: save it again.');
			}
		};
		this.told = '';
		this.busy(true);
		tell('Saving the run…');
		let file = null;
		try {
			let blob;
			let said;
			if (kind === 'gif') {
				// Where none can be drawn the view says so, and no file is made of the saying.
				if (this.spatial() && !SpacePicture.drawing()) throw new Error(spaceTrouble());
				// The arrows are in every picture of it, or in none: they are waited for.
				if (this.flows?.pending) {
					tell('Working out what moves between the shapes…');
					await this.flows.done;
					still();
					this.readFlows();
					tell('Saving the run…');
				}
				const w = Math.max(1, this.wrap.clientWidth);
				const h = Math.max(1, this.wrap.clientHeight) + 20;
				const scale = 4 * w * h <= MOVING_DOTS ? 2 : 1;
				// The times the play button shows from the first, each for as long as it shows it.
				const { steps, stride } = playedSteps(this.times, PLAY_STEPS);
				blob = await animationOf({
					width: w,
					height: h,
					scale,
					background: sceneColours(this.el).surface,
					steps,
					ms: PLAY_MS,
					paint: (ctx, k) => { still(); return this.paintAt(ctx, w, h, k, scale); },
					onStep: (done, all) => tell(`Saving the run: picture ${done} of ${all}…`),
				});
				said = timesSaid(steps.map((k) => cfg.results.t[k]), this.times, cfg.timeUnit, stride, fmtNumber);
			} else {
				({ blob, said } = await runFile(kind, {
					name: cfg.name,
					shapes: cfg.shapes,
					labelOf: pictureLabel,
					results: cfg.results,
					timeUnit: cfg.timeUnit,
					per: cfg.per,
					shown: this.nuclide,
					fmt: fmtNumber,
					onStep: (done, all) => { still(); tell(all > 1 ? `Saving the run: time ${done} of ${all}…` : 'Saving the run…'); },
				}));
			}
			still();
			file = fileName([cfg.name, kind === 'gif' ? 'scene' : spec.words], spec.extension);
			saveBlob(file, blob);
			this.told = `Saved ${kind === 'gif' ? 'as a moving picture' : `for ${spec.words}`}: ${said}.`;
		} catch (err) {
			this.told = err?.message || 'The run could not be saved.';
		}
		this.saving = '';
		this.busy(false);
		this.say();
		// The same surface drew the moving picture: the one on screen is drawn again.
		this.draw();
		return file;
	}

	destroy() {
		clearInterval(this.timer);
		this.timer = 0;
		clearTimeout(this.settling);
		if (this.raf) cancelAnimationFrame(this.raf);
		this.raf = 0;
		this.observer?.disconnect();
		if (this.space) {
			renderer()?.waiting.delete(this.again);
			this.space.destroy();
			this.space = null;
		}
	}
}
