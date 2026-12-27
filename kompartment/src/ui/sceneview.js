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
 * **Of the spread**, where the part asks for it: each shape coloured by a
 * statistic of what it holds in each realisation of the app's sample -- the
 * mean, a percentile, or the chance of being over a limit -- worked out where
 * the sample is held, as what moves is, and drawn as the run is. A shape is
 * its own sum in each realisation first and a statistic after.
 *
 * **Set against a run kept**, where the part asks for it: each shape coloured
 * by what it holds in the run on show less what it holds in a run kept
 * beside it, on a scale either side of nought -- red where it holds more,
 * blue where less, grey where the two are the same. Of peaks, the difference
 * of the two peaks, and of when they fall, of the two times.
 *
 * **Saved two ways**, from one menu. The picture as it stands is a picture:
 * SVG, PNG or JPEG. The run is all of its times: a moving picture of what is
 * on show, or the scene itself with every nuclide on it, for ParaView or
 * Tecplot (./scenesave.js).
 */

import { asRead, el } from './parts.js';
import { openMenu } from './menu.js';
import { shapesMenu, shapeMenu, partLooks, looksText } from './sceneshapes.js';
import { freshCanvas, cssZoom, pointerIn } from './canvasparts.js';
import { savePainted } from './chart.js';
import { COPY, PICTURE_KINDS, copyItem, fileName, pictureSpec, saveBlob } from './picture.js';
import { RUN_KINDS, animationOf, runFile } from './scenesave.js';
import { timesSaid } from '../io/scenefiles.js';
import { whyFailed } from '../io/dataset.js';
import {
	SCALES, scaleFor, scaleKind, positionOn, tintAt, amountText, shareText, timeScaleFor, positionInTime,
	positionAcross, signedText,
} from './holdings.js';
import { fmtTime as fmtNumber } from './summary.js';
import {
	VIEWS, pictureOf, frameOf, volumeOf, stretchedPicture, stretchedFrame, reachOf,
} from '../domain/scenegeom.js';
import { CURVE_QUANTILE } from '../domain/apps.js';
import { cutPlane, CUT_AXES } from '../domain/scenecamera.js';
import {
	ALL_NUCLIDES, sceneNuclides, scenePicks, sampleKs, sceneUnit, sceneValues, playedSteps, scenePeaks, nearestSteps,
	shapeValues, summedValues, peakOf, keptPicks, ontoTimes,
} from '../domain/scenevalues.js';
import {
	sceneColours, washOf, viewport, shapeAt, placeLabels, seenOnPicture, footOf, paintScene, paintOver, paintNote, lengthText,
	paintFrame, panelsOf, PANEL_HEAD,
} from './scenepaint.js';
import {
	arrowRoutes, topOf, placeRoutes, arrowAt, arrowsAt, arrowTally, keptClear, fluxUnit, arrowText, peakStep, chooseRoutes,
} from './scenearrows.js';
import {
	SpacePicture, lookAt, lookText, pressOf, draggedLook, wheeledLook, keyedLook, pinchedLook, spaceTrouble,
} from './scenespace.js';
import { renderer } from './scene3d.js';
import { mapPicture } from './scenemap.js';
// A run is played at one pace wherever it is played.
import { PLAY_MS, PLAY_STEPS } from './appclock.js';
import { pointed } from './touch.js';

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

/** What the viewer chooses a cut across each axis by, under the picture; and seeing it whole. */
const CUT_CHOICE = { z: 'Cut at a level', y: 'Cut north', x: 'Cut east' };
const WHOLE_CHOICE = 'Seen whole';

/** The axis each flat view is cut across: the plan at a level, the view from the south north, from the east east. */
const AXIS_OF = Object.fromEntries(Object.entries(CUT_AXES).map(([axis, view]) => [view, axis]));

/** How many places the slider of a cut has, from one end of the scene to the other. */
const CUT_STEPS = 1000;

/** How far the pointer moves before a press is a drag, in pixels. */
const SLOP = 4;

/** How long a picture being zoomed or turned by keys stands still before its words are placed again. */
const SETTLE_MS = 160;

/**
 * What a picture that stands still is of, where the strip says the time on
 * show of one that moves: the most each shape holds, or when it first holds it.
 */
const STILL_WORDS = { peak: 'Peak over the run', peak_time: 'Time of the peak' };

/** The proportions a picture in three dimensions is given in a strip of several, as near as can be said before one is drawn. */
const SPACE_ASPECT = 4 / 3;

/**
 * What a picture of the spread is of, in words: the statistic of what each
 * shape holds in each realisation (`SCENE_CURVES` in ../domain/apps.js). The
 * chance of being over a limit is said with its limit.
 */
const SPREAD_WORDS = {
	mean: 'mean', p50: 'median', p5: '5th percentile', p25: '25th percentile', p75: '75th percentile', p95: '95th percentile',
};

/** A chance, as a picture of the spread says it: `12.5%`. */
export function chanceText(v) {
	if (v == null || Number.isNaN(v)) return '—';
	return `${fmtNumber(100 * v)}%`;
}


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

/** A flat view's width over its height: what a strip of several of it is laid out by. */
function frameAspect(frame) {
	if (!frame) return 1;
	return (frame[2] - frame[0]) / Math.max(frame[3] - frame[1], 1e-9);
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
		/** A frame asked for by the slider of the cut, and the cut the flat picture's shapes were cut at. */
		this.cutFrame = 0;
		this.itemsCut = null;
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
		// What the screen's picture made of its arrows (`arrowTally`): how many it
		// draws, and why it draws no more -- too small, hidden, not the largest.
		this.arrowTally = null;
		this.hoverArrow = null;
		/**
		 * What the colours are of in time (`SCENE_SHOWS` in ../domain/apps.js):
		 * the time on show, several times side by side, the peak, or when it
		 * falls. The peak of each shape where the picture is of peaks; the output
		 * times of a strip of several, where they are drawn, the picture of each
		 * time on the screen, and which of them the pointer is on.
		 */
		this.mode = 'time';
		this.peaks = null;
		this.whenScale = timeScaleFor(null);
		this.steps = [];
		this.panels = [];
		this.hoverK = null;
		/**
		 * Where the picture is of the spread: the page's reading of it (`data`,
		 * `error`, `pending`), what the strip says in place of a picture where
		 * there is none to draw, and how many shapes show nothing because the
		 * sample does not keep what they show.
		 */
		this.spread = null;
		this.spreadNote = '';
		this.missing = 0;
		/**
		 * Where the picture is set against a run kept beside it: that run, what
		 * each shape holds in it and in the run on show, and the peaks it has
		 * (`kept`); what the strip says where no difference is drawn; and how
		 * many shapes show nothing because the run kept has not got what they show.
		 */
		this.kept = null;
		this.keptNote = '';
		this.unkept = 0;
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
		this.canvas = el('canvas', { className: 'scene-canvas', role: 'img', 'data-no-menu': true });
		this.wrap = el('div', { className: 'scene-wrap' }, this.canvas);
		this.canvas.addEventListener('pointermove', (ev) => this.moved(ev));
		this.canvas.addEventListener('pointerdown', (ev) => this.pressed(ev));
		this.canvas.addEventListener('pointerup', (ev) => this.released(ev));
		this.canvas.addEventListener('pointercancel', (ev) => this.released(ev));
		// After those above, which know whether the picture is being turned.
		pointed(this.canvas, {
			point: (ev) => { if (!this.gesture) this.pointAt(ev); },
			away: () => { if (!this.gesture) this.point(null, null); },
		});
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
		// Which run kept the picture is set against, where its part sets it against one.
		this.againstBox = el('select', { className: 'holdings-against', 'aria-label': 'Set against', hidden: true });
		this.againstBox.addEventListener('change', () => {
			this.state.against = this.againstBox.value;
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
					copyItem(() => { this.copyPicture(); }),
					{ separator: true },
					{ heading: 'The run' },
					...Object.entries(RUN_KINDS).map(([kind, spec]) => {
						// A picture that moves is of the time on show: one that stands still has none to move.
						const moves = kind !== 'gif' || !this.still();
						// A file of the scene holds the run, every nuclide of it: not a statistic of the sample,
						// nor a difference from another run.
						const ran = kind === 'gif' || (!this.spreadOf() && !this.kept);
						let hint = '';
						if (!run) hint = why;
						else if (!moves) hint = 'of a picture at the time on show';
						else if (!ran) hint = this.kept ? 'of the run, not of a difference' : 'of the run, not of its spread';
						return {
							label: spec.label,
							disabled: !run || !moves || !ran,
							hint,
							onPick: () => { this.saveRun(kind); },
						};
					}),
				],
			});
		});
		// Which shapes a picture in three dimensions draws: the viewer's, from a menu of them.
		this.shapesButton = el('button', { type: 'button', className: 'ghost scene-shapes', hidden: true, 'aria-haspopup': 'menu' }, 'Shapes');
		this.shapesButton.addEventListener('click', () => {
			const box = this.shapesButton.getBoundingClientRect();
			openMenu({ x: box.left, y: box.bottom + 2, items: shapesMenu(this.shapesHooks()) });
		});
		this.back = el('button', { type: 'button', className: 'ghost scene-home', hidden: true }, 'Reset view');
		this.back.addEventListener('click', () => this.home());
		// Where the picture is cut: the viewer's, from where its part cuts it -- whole, or across a level, north or
		// east, and moved through the scene by the slider.
		this.cutBox = el('select', { className: 'holdings-cut', 'aria-label': 'Cut' });
		this.cutBox.addEventListener('change', () => {
			const axis = this.cutBox.value;
			if (!axis) {
				this.setCut(null);
				return;
			}
			const reach = this.cutReach(axis);
			if (!reach) return;
			// Where it is cut already, across the same axis; else through the middle of the scene.
			const now = this.cutNow();
			const same = now != null && Number.isFinite(now) && axis === this.cutAxisNow();
			this.setCut(same ? now : (reach[0] + reach[1]) / 2, axis);
		});
		this.cutRange = el('input', {
			type: 'range', className: 'scene-cut-at', min: '0', max: String(CUT_STEPS), step: '1', value: '0',
			'aria-label': 'Where it is cut', hidden: true,
		});
		this.cutRange.addEventListener('input', () => {
			const reach = this.cutReach();
			if (!reach) return;
			this.state.cut = reach[0] + ((reach[1] - reach[0]) * Number(this.cutRange.value)) / CUT_STEPS;
			if (this.spatial()) this.state.cutAxis = this.cutAxisNow();
			// Drawn once a frame, however fast the slider moves.
			if (!this.cutFrame) {
				this.cutFrame = requestAnimationFrame(() => {
					this.cutFrame = 0;
					this.recut();
				});
			}
		});
		this.cutText = el('span', { className: 'scene-cut-text', hidden: true });
		this.cutGroup = el('span', { className: 'scene-cut-group' }, this.cutBox, this.cutRange, this.cutText);
		this.readout = el('span', { className: 'scene-readout', role: 'status' });
		this.bar = el('div', { className: 'scene-bar', role: 'group', 'aria-label': 'The run on the scene' },
			el('span', { className: 'holdings-row holdings-controls' }, this.play, this.range, this.when),
			el('span', { className: 'holdings-row' }, this.nuclideBox, this.againstBox, this.scaleBox, this.cutGroup, this.shapesButton, this.back,
				this.save),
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
	 * @param {object|null} [cfg.map]  the map under its plan (`readMap` in
	 *   ../domain/scenes.js), drawn under a plan of it
	 * @param {string} cfg.view  one of `VIEWS`
	 * @param {string[]} [cfg.hidden]  the ids of the shapes a picture in three
	 *   dimensions opens without, which whoever looks at it can change
	 * @param {object|null} [cfg.through]  and of those it opens seen through,
	 *   each with how much in per cent (`see_through` in ../domain/apps.js)
	 * @param {number|null} cfg.cut  where the view is cut, or null for whole: where it
	 *   opens cut, which whoever looks at it can move (`state.cut`)
	 * @param {'amount'|'volume'} cfg.per
	 * @param {string} cfg.scale  the scale the picture starts on
	 * @param {string} cfg.nuclide  the nuclide it starts on, where it is one of them
	 * @param {number|null} cfg.at  the time it starts at
	 * @param {boolean} cfg.labels
	 * @param {boolean} cfg.key
	 * @param {string} [cfg.shows]  what the colours are of in time, one of
	 *   `SCENE_SHOWS` in ../domain/apps.js: the time on show, by default
	 * @param {number[]} [cfg.times]  the times a strip of several is drawn at
	 * @param {string} [cfg.curve]  what of the run the colours are
	 *   (`SCENE_CURVES` in ../domain/apps.js): the run, by default, or a
	 *   statistic of the app's sample
	 * @param {number|null} [cfg.limit]  the limit a picture of the chance of
	 *   being over one is of, in the unit of the colours
	 * @param {object|null} [cfg.sample]  the app's sample, where there is one
	 *   (`appSampleView` in ./app.js)
	 * @param {string} [cfg.against]  what the run is set against
	 *   (`SCENE_AGAINST` in ../domain/apps.js): nothing, by default, or a run
	 *   kept beside it
	 * @param {object[]} [cfg.beside]  the runs kept that it can be, the latest
	 *   last (`appBeside` in ./app.js)
	 * @param {object|null} cfg.results  `{t, outputs, column}`, and `sums`
	 *   where the run adds a shape's series up where it is (`appResults` in
	 *   ./app.js): then the shapes are read through that, and no series of
	 *   the run comes to the page
	 * @param {string} cfg.timeUnit
	 * @param {string} cfg.name  what the picture is called, for a file of it
	 * @param {object|null} [cfg.clock]  the time on show on the page the
	 *   picture is on (./appclock.js), where the page has one: the picture is
	 *   at that time, `tick()` brings it there when the time moves, and its own
	 *   play button and slider are put away
	 */
	show(cfg) {
		// Its colours read again where its colour scale is another.
		if ((this.cfg?.colourScale ?? 'blue') !== (cfg.colourScale ?? 'blue')) this.colours = null;
		const moved = !this.cfg || this.cfg.shapes !== cfg.shapes || this.cfg.view !== cfg.view
			|| this.cfg.cut !== cfg.cut || this.cfg.labels !== cfg.labels || this.cfg.cutAxis !== cfg.cutAxis
			|| (this.cfg.stretch ?? 1) !== (cfg.stretch ?? 1);
		this.cfg = cfg;
		// Where it is cut is the viewer's, until the part says another view, or another place or way to cut it.
		const cutOf = JSON.stringify([cfg.view, cfg.cut ?? null, cfg.cutAxis ?? null]);
		if (this.state.cutOf !== cutOf) {
			delete this.state.cut;
			delete this.state.cutAxis;
			delete this.state.cutShown;
			this.state.cutOf = cutOf;
		}
		const spatial = cfg.view === SPACE;
		if (spatial) {
			this.space ??= new SpacePicture();
			this.space.of(cfg.shapes, { stretch: this.stretchOf() });
			renderer()?.waiting.add(this.again);
			// Where it is looked at from is the viewer's, until the part says another place to start from.
			const from = JSON.stringify(cfg.from ?? null);
			if (!this.state.look || this.state.lookOf !== from) {
				this.state.look = lookAt(cfg.from);
				this.state.lookOf = from;
			}
			// And how it draws its shapes, likewise -- which it leaves out, and which it sees through: the
			// part's, until the viewer changes them.
			const looks = JSON.stringify([cfg.hidden ?? [], cfg.through ?? null]);
			if (this.state.looksOf !== looks) {
				this.state.looks = null;
				this.state.looksOf = looks;
			}
			this.items = [];
			this.frame = null;
			if (moved) this.unplace();
		} else if (moved || this.itemsCut !== this.cutNow()) {
			this.items = stretchedPicture(pictureOf(cfg.shapes, cfg.view, this.cutNow()), cfg.view, this.stretchOf());
			this.itemsCut = this.cutNow();
			this.frame = stretchedFrame(frameOf(cfg.shapes, cfg.view), cfg.view, this.stretchOf());
			this.unplace();
		}
		this.canvas.classList.toggle('is-space', spatial);
		// One that is turned takes the keys, and is reached by them; a flat one is a picture and no more.
		if (spatial) this.canvas.tabIndex = 0;
		else this.canvas.removeAttribute('tabindex');
		this.canvas.setAttribute('role', spatial ? 'application' : 'img');
		this.shapesButton.hidden = !spatial;
		this.syncShapes();
		this.syncCut();
		this.read();
		this.sync();
		this.draw();
	}

	/**
	 * How the picture in three dimensions draws each shape, by id -- 0 left
	 * out, 25, 50 or 75 seen through by so much, solid where none is said
	 * (./sceneshapes.js): the viewer's where they have chosen, else the part's.
	 */
	looksNow() {
		return this.state.looks ?? partLooks(this.cfg?.hidden, this.cfg?.through);
	}

	/** The shapes left out, by id. */
	hiddenNow() {
		const out = new Set();
		for (const [id, look] of this.looksNow()) if (look === 0) out.add(id);
		return out;
	}

	/** The shapes seen through, by id: how much of what lies behind each shows through it, in per cent. */
	throughNow() {
		const out = new Map();
		for (const [id, look] of this.looksNow()) if (look > 0) out.set(id, look);
		return out;
	}

	/** Draws the shapes so: the viewer's, until the page is closed or the view reset. */
	setLooks(looks) {
		this.state.looks = looks;
		this.syncShapes();
		this.say();
		this.draw();
	}

	/** What the menus of the shapes are told: the scene's shapes, what each is called, and how each is drawn (./sceneshapes.js). */
	shapesHooks() {
		return {
			shapes: this.cfg?.shapes ?? [], labelOf: pictureLabel, looks: () => this.looksNow(), set: (looks) => this.setLooks(looks),
		};
	}

	/** The Shapes button says how many the picture leaves out, and how many it sees through. */
	syncShapes() {
		const said = looksText(this.cfg?.shapes ?? [], this.looksNow());
		const text = said ? `Shapes · ${said}` : 'Shapes';
		if (this.shapesButton.textContent !== text) this.shapesButton.textContent = text;
	}

	/** Whether the picture is the one in three dimensions. */
	spatial() {
		return this.cfg?.view === SPACE;
	}

	/**
	 * How many times as long as lengths across its heights are drawn: as its
	 * part says, on a picture with heights in it -- from a side, or in three
	 * dimensions; a plan has none.
	 */
	stretchOf() {
		const k = this.cfg?.stretch ?? 1;
		if (!(k > 1)) return 1;
		return this.spatial() || VIEWS[this.cfg.view]?.up === 'z' ? k : 1;
	}

	/**
	 * Where the picture is cut, null for whole: the viewer's, where they have
	 * moved the cut (`state.cut`), the part's until then.
	 */
	cutNow() {
		return this.state.cut !== undefined ? this.state.cut : (this.cfg?.cut ?? null);
	}

	/** The axis it is cut across: a flat view's own, and in three dimensions the viewer's or the part's. */
	cutAxisNow() {
		if (!this.spatial()) return AXIS_OF[this.cfg?.view] ?? 'z';
		return this.state.cutAxis ?? this.cfg?.cutAxis ?? 'z';
	}

	/** How far the scene reaches across an axis, as `[from, to]`: where a cut meets something. Null for no solid. */
	cutReach(axis = this.cutAxisNow()) {
		return reachOf(this.cfg?.shapes ?? [], CUT_AXES[axis] ?? 'plan');
	}

	/** Cuts the picture at `at` (null for whole), across `axis` in three dimensions: the viewer's, until the view is reset. */
	setCut(at, axis = this.cutAxisNow()) {
		this.state.cut = at;
		if (this.spatial()) this.state.cutAxis = axis;
		this.recut();
	}

	/** The picture again, cut where it is cut now: a flat one's shapes cut again, and the strip said again. */
	recut() {
		const { cfg } = this;
		if (!cfg) return;
		if (!this.spatial()) {
			this.items = stretchedPicture(pictureOf(cfg.shapes, cfg.view, this.cutNow()), cfg.view, this.stretchOf());
			this.itemsCut = this.cutNow();
		}
		this.unplace();
		this.syncCut();
		this.say();
		this.draw();
	}

	/**
	 * The strip's cut as the picture is cut now: whole or across an axis --
	 * three to choose from in three dimensions, a flat view's own -- and the
	 * slider and the place, where it is cut. Once the picture has been cut
	 * they stay on the strip, the slider idle and the place blank while it is
	 * seen whole, so that going from a cut to whole and back moves nothing on
	 * the strip. Reset view shows under a flat picture too, once its cut has
	 * been moved.
	 */
	syncCut() {
		if (!this.cfg) return;
		const spatial = this.spatial();
		const axes = spatial ? Object.keys(CUT_AXES) : [this.cutAxisNow()];
		const choices = ['', ...axes].join('|');
		if (this.cutBox.dataset.choices !== choices) {
			this.cutBox.replaceChildren(el('option', { value: '' }, WHOLE_CHOICE), ...axes.map((a) => el('option', { value: a }, CUT_CHOICE[a])));
			this.cutBox.dataset.choices = choices;
		}
		const cut = this.cutNow();
		const cutting = cut != null && Number.isFinite(cut);
		const axis = this.cutAxisNow();
		const reach = this.cutReach(axis);
		if (cutting) this.state.cutShown = true;
		const shown = !!reach && this.state.cutShown === true;
		this.cutBox.value = cutting ? axis : '';
		this.cutBox.disabled = !reach;
		this.cutRange.hidden = !shown;
		this.cutRange.disabled = !cutting;
		this.cutText.hidden = !shown;
		if (cutting && reach) {
			const span = reach[1] - reach[0];
			const at = span > 0 ? Math.min(CUT_STEPS, Math.max(0, Math.round(((cut - reach[0]) / span) * CUT_STEPS))) : 0;
			if (Number(this.cutRange.value) !== at) this.cutRange.value = String(at);
		}
		// The place on its own: the list beside it says across what. The slider says both to whoever hears it.
		const place = cutting ? `${cut < 0 ? '−' : ''}${lengthText(Math.abs(cut))}` : '';
		this.cutText.textContent = place;
		if (cutting) this.cutRange.setAttribute('aria-valuetext', `${place} ${CUT_WORD[axis] ?? CUT_WORD.z}`);
		else this.cutRange.removeAttribute('aria-valuetext');
		// Pressed with a key it goes with the keyboard on it, which the cut beside it has then.
		const had = this.back.ownerDocument?.activeElement === this.back;
		this.back.hidden = !spatial && this.state.cut === undefined;
		if (had && this.back.hidden) this.cutBox.focus({ preventScroll: true });
	}

	/** The plane the picture in three dimensions is cut by, or null for whole. */
	plane() {
		const cut = this.cutNow();
		if (cut == null || !Number.isFinite(cut)) return null;
		return cutPlane(this.cutAxisNow(), cut, this.cfg.from);
	}

	/** Puts the picture back as it opened: seen from where its part says, fitted, in the middle, and cut where it cuts it. */
	home() {
		const recut = this.state.cut !== undefined || this.state.cutAxis !== undefined;
		delete this.state.cut;
		delete this.state.cutAxis;
		if (!this.spatial()) {
			if (recut) this.recut();
			return;
		}
		this.state.look = lookAt(this.cfg.from);
		// As it opened: its shapes drawn as its part draws them.
		this.state.looks = null;
		this.syncShapes();
		this.syncCut();
		if (recut) this.say();
		this.unplace();
		this.draw();
	}

	/** Where the words and the arrows go is worked out again: the picture is not the one they were placed on. */
	unplace() {
		this.places = null;
		this.arrowPlaces = null;
		this.printPlaces = null;
		this.printWords = null;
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
		const at = pointerIn(this.canvas, ev);
		if (ev.pointerType === 'touch') {
			this.fingers.set(ev.pointerId, [at.x, at.y]);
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
			// On a page drawn larger the pointer goes so many more of the window's pixels for one of the picture's.
			button: ev.button, z: at.z,
		};
		try { this.canvas.setPointerCapture(ev.pointerId); } catch { /* a pointer already gone */ }
	}

	moved(ev) {
		const g = this.gesture;
		if (!g) return;
		if (g.kind === 'pinch') {
			if (!this.fingers.has(ev.pointerId)) return;
			const at = pointerIn(this.canvas, ev);
			this.fingers.set(ev.pointerId, [at.x, at.y]);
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
		// The slop is the hand's, in the window's pixels; the drag the picture's, in its own.
		this.state.look = draggedLook(g.kind, g.look, g.camera, dx / g.z, dy / g.z);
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
		} else if (g.button === 2) this.shapeMenuAt(ev);
	}

	/**
	 * A right-click on the picture in three dimensions, not dragged: the menu of
	 * the shape there -- leave it out, or its group, or all but it -- or of no
	 * shape, which draws every shape again.
	 */
	shapeMenuAt(ev) {
		if (!this.spatial() || !this.space?.camera) return;
		const at = pointerIn(this.canvas, ev);
		const shape = this.panels.length ? null : this.space.shapeAt(at.x, at.y);
		// A little off the pointer: where the browser says its own right-click after the button is let go, as some
		// do, it is then on the picture, which keeps it, and not on the menu.
		openMenu({ x: ev.clientX + 2, y: ev.clientY + 2, items: shapeMenu({ shape, ...this.shapesHooks() }) });
	}

	wheeled(ev) {
		if (!this.spatial() || !this.space?.camera) return;
		// The wheel is the page's until the picture has been taken hold of: a
		// page of an app scrolls under it. With Ctrl it is the picture's
		// anywhere, which is also what a pinch on a trackpad arrives as.
		if (document.activeElement !== this.canvas && !ev.ctrlKey && !ev.metaKey) return;
		ev.preventDefault();
		this.state.look = wheeledLook(this.state.look, this.space.camera, ev, this.canvas.getBoundingClientRect(), cssZoom(this.canvas));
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
		this.spread = null;
		this.spreadNote = '';
		this.missing = 0;
		this.kept = null;
		this.keptNote = '';
		this.unkept = 0;
		this.nuclides = [];
		this.nuclide = null;
		this.unit = '';
		this.waiting = false;
		// Why what the shapes hold is not to come, where it is not.
		this.gone = '';
		this.scale = scaleFor(0, state.scale ?? cfg?.scale);
		this.peaks = null;
		this.whenScale = timeScaleFor(r?.t, state.scale ?? cfg?.scale);
		// A strip of several times is drawn at the output times nearest those its
		// part names; one that names none that can be drawn is the time on show.
		this.steps = cfg?.shows === 'times' ? nearestSteps(r?.t, cfg.times) : [];
		this.mode = cfg?.shows === 'times' && !this.steps.length ? 'time' : (cfg?.shows ?? 'time');
		if (!times) {
			// No run: no arrows left over from the last one.
			this.readFlows();
			return;
		}
		this.nuclides = sceneNuclides(r.outputs, cfg.shapes);
		const choices = this.nuclides.length > 1 ? [...this.nuclides, ALL_NUCLIDES] : this.nuclides;
		this.choices = choices;
		let nuclide = state.nuclide;
		// One the part names; else all of them together, where there are several.
		if (!choices.includes(nuclide)) {
			nuclide = choices.includes(cfg.nuclide) ? cfg.nuclide : (choices.includes(ALL_NUCLIDES) ? ALL_NUCLIDES : (choices[0] ?? null));
		}
		this.nuclide = nuclide;
		const picks = scenePicks(r.outputs, cfg.shapes, nuclide);
		this.unit = sceneUnit(r.outputs, picks);
		const { values, top, waiting, gone = '' } = this.spreadOf()
			? this.readSpread(picks)
			: sceneValues(cfg.shapes, picks, r.column, times, cfg.per, r.sums ?? null);
		this.values = values;
		this.waiting = waiting;
		this.gone = gone;
		if (this.mode === 'peak' || this.mode === 'peak_time') this.peaks = scenePeaks(values);
		if (cfg.against === 'kept' && !this.spreadOf()) {
			const run = this.againstOf();
			if (run) this.readAgainst(run, picks, values);
			else this.keptNote = 'No run is kept to set this one against: keep this run, then change the controls.';
		}
		if (this.kept) {
			// Up to the most it comes to either way, each way from nought (`positionAcross`).
			this.scale = scaleFor(this.kept.top, state.scale ?? cfg.scale);
		} else {
			// The peaks are on the scale the times are: up to the most any shape holds at any time.
			// A chance is on one from nothing to certain, whatever the most it comes to.
			this.scale = scaleFor(this.spreadOf() === 'over' ? 1 : top, state.scale ?? cfg.scale);
		}
		if (!Number.isInteger(state.k) || state.k < 0 || state.k >= times) state.k = this.startAt();
		this.readFlows();
	}

	/** Whether the picture stands still: of the peaks, or of several times side by side. */
	still() {
		return this.mode !== 'time';
	}

	/**
	 * The run kept that the picture is set against: the one chosen on its
	 * strip, or the one kept last. None where no run is kept.
	 */
	againstOf() {
		const runs = this.cfg?.beside ?? [];
		return runs.find((b) => b.key === this.state.against) ?? runs[runs.length - 1] ?? null;
	}

	/**
	 * The picture set against a run kept: what each shape holds in it, read at
	 * the run's own output times where it was reported at others
	 * (`ontoTimes`), and what the shape holds in the run on show less that --
	 * which is then what the picture draws (`values`). The peak of each in its
	 * own run, for a picture of peaks. A shape whose series the run kept has
	 * not got, in the same unit, shows nothing and is counted; one whose series
	 * are on their way stands empty until they come.
	 *
	 * @param {object} run  one of `cfg.beside`
	 * @param {Map<string, number[]>} picks  the shapes' series in the run
	 * @param {Map<string, Float64Array>} values  what each shape holds in the run
	 */
	readAgainst(run, picks, values) {
		const { cfg } = this;
		const r = cfg.results;
		if (run.timeUnit !== cfg.timeUnit) {
			this.keptNote = `${run.said[0].toUpperCase()}${run.said.slice(1)} counts time in ${run.timeUnit}, this one in ${cfg.timeUnit}: `
				+ 'no difference is drawn.';
			return;
		}
		const found = keptPicks(r.outputs, picks, run.outputs);
		const diffs = new Map();
		const onto = new Map();
		const peaks = new Map();
		const indices = [];
		const n = run.t.length;
		let top = 0;
		let waiting = false;
		// The shapes it has a series of, and theirs added up where it is, a group a shape, where it can.
		const shown = [];
		for (const shape of cfg.shapes) {
			if (!values.get(shape.id)) continue;
			const at = found.get(shape.id);
			if (!at) {
				this.unkept += 1;
				continue;
			}
			for (const i of at) indices.push(i);
			shown.push({ shape, at });
		}
		const groups = shown.map((s) => s.at);
		const got = run.sums ? run.sums(groups) : null;
		if (got?.gone) {
			this.unkept = 0;
			this.keptNote = `${run.said[0].toUpperCase()}${run.said.slice(1)} is no longer held: no difference is drawn.`;
			return;
		}
		for (const [j, { shape, at }] of shown.entries()) {
			const own = values.get(shape.id);
			const volume = cfg.per === 'volume' ? volumeOf(shape) : null;
			const theirs = got ? summedValues(got.values?.[j], n, volume) : shapeValues(run.column, at, n, volume);
			if (n && Number.isNaN(theirs[0])) waiting = true;
			const there = ontoTimes(theirs, run.t, r.t);
			const d = new Float64Array(own.length);
			for (let k = 0; k < d.length; k++) {
				d[k] = own[k] - there[k];
				const a = Math.abs(d[k]);
				if (a > top && a !== Infinity) top = a;
			}
			diffs.set(shape.id, d);
			onto.set(shape.id, there);
			const p = peakOf(theirs);
			peaks.set(shape.id, { ...p, time: p.k < 0 ? NaN : run.t[p.k] });
		}
		this.values = diffs;
		this.waiting ||= waiting;
		this.kept = {
			key: run.key, name: run.name, said: run.said, run, own: values, onto, peaks, indices, groups, top: 0,
		};
		// Of peaks, up to the most the difference of two peaks comes to as well -- of
		// when they fall, that and nothing else, in the model's time.
		if (this.mode === 'peak' || this.mode === 'peak_time') {
			if (this.mode === 'peak_time') top = 0;
			for (const id of diffs.keys()) {
				const a = Math.abs(this.numberOf(id));
				if (a > top && a !== Infinity) top = a;
			}
		}
		this.kept.top = top;
	}

	/** What statistic of the app's sample the picture is of, or null where it is of the run. */
	spreadOf() {
		const c = this.cfg?.curve;
		return c && c !== 'run' ? c : null;
	}

	/**
	 * What each shape shows of the app's sample, where the picture is of the
	 * spread: asked of the page, which has it worked out where the sample is
	 * held and draws the part again when it comes -- until then every shape
	 * stands empty. Read onto the run's output times, which the strip and the
	 * peaks go by. A shape whose series the sample does not keep shows nothing,
	 * rather than a sum of some of them, and is counted; one that stands for a
	 * sub-system is read of the sums the sample kept of it (`sampleKs`).
	 *
	 * @param {Map<string, number[]>} picks  the shapes' series in the run
	 * @returns {{values: Map<string, Float64Array>, top: number, waiting: boolean}}
	 *   as `sceneValues`
	 */
	readSpread(picks) {
		const { cfg } = this;
		const which = this.spreadOf();
		const s = cfg.sample;
		const out = { values: new Map(), top: 0, waiting: false };
		if (which === 'over' && cfg.limit == null) {
			this.spreadNote = 'No limit to give the chance of being over: name one in the part’s settings.';
			return out;
		}
		if (!s?.ready) {
			this.spreadNote = s
				? 'The spread is of the controls as they were: run it again for these.'
				: 'The spread appears once it has been run: Run the spread.';
			return out;
		}
		const r = cfg.results;
		const shapes = [];
		for (const shape of cfg.shapes) {
			const picked = picks.get(shape.id);
			if (!picked?.length) continue;
			const ks = sampleKs(r.outputs, s.outputs ?? [], s.kOf, shape, this.nuclide);
			if (!ks) {
				this.missing += 1;
				continue;
			}
			if (!ks.length) continue;
			shapes.push({ id: shape.id, ks, volume: cfg.per === 'volume' ? volumeOf(shape) : null });
		}
		if (!shapes.length) return out;
		const question = { shapes, which: which === 'mean' || which === 'over' ? which : 'q' };
		if (which === 'over') question.limit = cfg.limit;
		else if (which !== 'mean') question.q = CURVE_QUANTILE[which];
		this.spread = s.scene(question, cfg.user ?? null);
		const data = this.spread.data;
		if (!data) {
			// On its way, or refused: the shapes stand empty, and the strip says which.
			if (this.spread.error) this.spreadNote = asRead(this.spread.error);
			else out.waiting = true;
			for (const shape of shapes) out.values.set(shape.id, new Float64Array(this.times).fill(NaN));
			return out;
		}
		for (const [id, v] of data.values) {
			const on = s.onto(v);
			out.values.set(id, on);
			for (let k = 0; k < on.length; k++) {
				const a = Math.abs(on[k]);
				if (a > out.top && a !== Infinity) out.top = a;
			}
		}
		return out;
	}

	/**
	 * The statistic the picture is of, in words for its caption: `median of
	 * 200 realisations`, `chance over 10 Bq of 200 realisations`; nothing for
	 * a picture of the run.
	 */
	spreadText() {
		const which = this.spreadOf();
		const n = this.cfg?.sample?.iterations;
		if (!which || !n) return '';
		// Of the ones that ran, where some failed: their series are no numbers.
		const failed = Math.min(n, this.cfg.sample.failed ?? 0);
		const of = failed
			? `of ${(n - failed).toLocaleString('en')} of ${n.toLocaleString('en')} realisations`
			: `of ${n.toLocaleString('en')} realisations`;
		return which === 'over' ? `chance over ${this.limitText()} ${of}` : `${SPREAD_WORDS[which]} ${of}`;
	}

	/**
	 * Why a picture of the spread is of fewer realisations than were run, for
	 * the strip: `the browser had no more memory to give the other 2`, or
	 * `1 failed (realisation 34: …)`; nothing where every one ran.
	 */
	failedNote() {
		const s = this.cfg?.sample;
		const n = s?.failed ?? 0;
		if (!this.spreadOf() || !n) return '';
		const why = whyFailed(s.trouble);
		if (why.memory) return `the browser had no more memory to give the other ${n.toLocaleString('en')}`;
		return `${n.toLocaleString('en')} failed${why.text ? ` (${why.text})` : ''}`;
	}

	/** The limit a picture of a chance is of, with the unit of the colours: `10 Bq`. */
	limitText() {
		return amountText(this.cfg.limit, this.unitText());
	}

	/** A number of the picture as a shape's label says it: an amount, or a chance. */
	numberText(v) {
		return this.spreadOf() === 'over' ? chanceText(v) : amountText(v);
	}

	/**
	 * The number a shape is drawn by, and said: what it holds at output time
	 * `k`, its peak, or the time of its peak. Undefined for a shape that shows
	 * nothing of the nuclide on show; NaN where there is no number -- a time of
	 * a peak where it never holds anything above nought.
	 */
	numberOf(id, k = this.k) {
		const series = this.values?.get(id);
		if (series === undefined) return undefined;
		if (this.kept && (this.mode === 'peak' || this.mode === 'peak_time')) {
			// The difference of the two peaks, or of the times they fall at.
			const a = this.peaks?.get(id);
			const b = this.kept.peaks.get(id);
			if (!a || a.k < 0 || !b || b.k < 0) return NaN;
			if (this.mode === 'peak') return a.value - b.value;
			return a.value > 0 && b.value > 0 ? this.cfg.results.t[a.k] - b.time : NaN;
		}
		if (this.mode === 'peak' || this.mode === 'peak_time') {
			const p = this.peaks?.get(id);
			if (!p || p.k < 0) return NaN;
			if (this.mode === 'peak') return p.value;
			return p.value > 0 ? this.cfg.results.t[p.k] : NaN;
		}
		return series[k];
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
		// A picture of when each shape holds the most has no time to draw what
		// moves at; one of the spread, no run of what moves; one set against a
		// run kept, two runs of it.
		if ((mode === 'net' || mode === 'each') && r?.flows && this.times && this.mode !== 'peak_time' && !this.spreadOf()
			&& cfg.against !== 'kept') {
			const shapes = cfg.shapes.map((s) => ({ id: s.id, series: s.series ?? [] }));
			this.flows = r.flows(shapes, this.nuclide, cfg.user ?? null);
			// A reading on its way leaves the arrows of the last one up, as a
			// profile's does: a control moved on a running app is a new run and so
			// a new reading, and arrows that went between the two would blink.
			const data = this.flows?.data ?? (this.flows?.pending ? before : null);
			if (data) {
				this.shown = data;
				// Every arrow there is: which of them a picture draws is the picture's,
				// by the room its shapes have on it (`chooseRoutes`, in `arrowsPlaced`).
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
		return `${this.cfg?.arrows ?? ''}|${this.cfg?.arrowsMost ?? 0}|${this.routes.map((r) => r.key).join('\u0000')}`;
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
	 * were placed for. A picture to keep is placed on its own, so that the
	 * screen's placing stands -- but once for every frame of a moving picture
	 * and every picture of a strip, which are one picture at other times.
	 *
	 * @param {string} placed  what the picture is, in a word
	 * @param {() => object[]} partsOf  what it shows of each shape (`seenOnPicture`)
	 * @param {number[]} bounds  where on it the scene is drawn, `[left, top, right, bottom]`
	 */
	arrowsPlaced(placed, partsOf, bounds, print) {
		if (!this.routes.length) return null;
		const said = `${placed}|${this.routesSaid()}`;
		if (!print && this.arrowPlaces && this.arrowsFor === said) return this.arrowPlaces;
		const kept = this.printPlaces;
		if (print && kept && kept.said === said && kept.items === this.items) return kept.lay;
		const parts = partsOf();
		const byId = new Map(parts.map((p) => [p.shape.id, p]));
		// Arrow by arrow, those whose shapes are large enough here to carry one --
		// or the largest so many of those -- every one as large as the shapes
		// they join make room for, alike.
		const chosen = chooseRoutes(this.routes, byId, this.cfg.arrowsMost ?? 0);
		let lay;
		if (!chosen.routes.length) lay = new Map();
		else {
			let box = null;
			for (const p of parts) {
				box = box ? [Math.min(box[0], p.box[0]), Math.min(box[1], p.box[1]), Math.max(box[2], p.box[2]), Math.max(box[3], p.box[3])] : [...p.box];
			}
			const centre = box ? [(box[0] + box[2]) / 2, (box[1] + box[3]) / 2] : [(bounds[0] + bounds[2]) / 2, (bounds[1] + bounds[3]) / 2];
			lay = placeRoutes(chosen.routes, byId, {
				centre, bounds, mode: this.cfg.arrows, seenAt: parts.seenAt ?? null, fit: chosen.fit,
			});
		}
		// Which are drawn (`arrowsNow`), and what that comes to, for the strip (`arrowTally`).
		Object.assign(lay, {
			fit: chosen.fit, routes: chosen.routes, total: this.routes.length, small: chosen.small, hidden: chosen.hidden, cut: chosen.cut,
		});
		if (!print) {
			this.arrowPlaces = lay;
			this.arrowsFor = said;
		} else this.printPlaces = { said, items: this.items, lay };
		return lay;
	}

	/**
	 * The key to the arrows as a picture whose arrows are placed (`lay`) draws
	 * it: at the size they are drawn at, and none where none is drawn.
	 */
	fittedKey(foot, lay) {
		if (!foot?.arrows || !lay) return foot;
		if (lay.fit === 0) return { ...foot, arrows: null };
		return { ...foot, arrows: { ...foot.arrows, fit: lay.fit ?? 1 } };
	}

	/**
	 * What the strip says of the arrows, where the picture does not draw all of
	 * them (`arrowTally`): how many it draws -- the largest so many, where the
	 * part keeps only those -- and why not the others: their shapes too small
	 * on the picture to carry one, or one of them hidden from the view. Empty
	 * where every arrow is drawn, or none is placed yet.
	 */
	arrowsText() {
		const t = this.arrowTally;
		if (!t || t.drawn >= t.total) return '';
		const {
			total, drawn, small, hidden, cut,
		} = t;
		// The two things a picture says most, in the words it always said them in.
		if (!drawn && small && !hidden) return 'The arrows are left out: the shapes are too small on this picture to carry them.';
		if (!small && !cut) return `${hidden} ${hidden === 1 ? 'arrow is' : 'arrows are'} not drawn: a shape at one end is hidden from this view.`;
		const n = (v) => v.toLocaleString('en');
		let lead = `${n(drawn)} of ${n(total)} arrows ${drawn === 1 ? 'is' : 'are'} drawn`;
		if (!drawn) lead = 'No arrow is drawn';
		else if (cut) lead = drawn === 1 ? `The largest of ${n(total)} arrows is drawn` : `The ${n(drawn)} largest of ${n(total)} arrows are drawn`;
		// Short enough for the strip of a part half a page wide: the reasons in a word each.
		const why = [];
		if (small) why.push(`${n(small)} with ${small === 1 ? 'a shape' : 'shapes'} too small here`);
		if (hidden) why.push(`${n(hidden)} with a shape hidden from view`);
		return why.length ? `${lead} (${why.join(', ')}).` : `${lead}.`;
	}

	/**
	 * Where the shapes' words go on a picture (`make`): worked out once for it
	 * and kept while it stands, as a step of the time changes a number rather
	 * than where it is written -- the screen's and a picture to keep's apart,
	 * as the arrows' are (`arrowsPlaced`).
	 *
	 * @param {string} words  what the picture is, its arrows with it
	 */
	wordsPlaced(words, print, make) {
		if (!print) {
			if (!this.places || this.placedFor !== words) {
				this.places = make();
				this.placedFor = words;
			}
			return this.places;
		}
		const kept = this.printWords;
		if (kept && kept.words === words && kept.items === this.items) return kept.places;
		const places = make();
		this.printWords = { words, items: this.items, places };
		return places;
	}

	/**
	 * The arrows as they are at the time on show (`arrowsAt`) -- or each at its
	 * own peak, on a picture of peaks -- the one pointed at marked on the screen's.
	 */
	arrowsNow(lay, print) {
		return arrowsAt(lay?.routes ?? this.routes, lay, this.mode === 'peak' ? (route) => peakStep(route.series) : this.k,
			this.arrowScale, print ? null : this.hoverArrow);
	}

	/**
	 * The output time a picture opens at: the one nearest the time its part
	 * names, or the end of the run -- as a page's Time slider opens -- where
	 * what has moved by then is on show.
	 */
	startAt() {
		const { at } = this.cfg;
		const t = this.cfg.results.t;
		if (at == null || !Number.isFinite(at)) return Math.max(0, t.length - 1);
		let best = 0;
		for (let k = 1; k < t.length; k++) if (Math.abs(t[k] - at) < Math.abs(t[best] - at)) best = k;
		return best;
	}

	/** The strip, brought up to what is shown. */
	sync() {
		const { cfg, state } = this;
		const ready = this.times > 0 && !!this.values?.size;
		// The page's time is moved by the page's slider: two sliders for one
		// time would be one too many, so the strip keeps the time in words. A
		// picture that stands still has no time to move, and says what it is of.
		const timed = !!cfg?.clock || this.still();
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
		// The runs kept, where the picture is set against one, the one it is set against chosen.
		const runs = cfg?.against === 'kept' && !this.spreadOf() ? (cfg.beside ?? []) : [];
		const listed = runs.map((b) => `${b.key}\u0000${b.name}`).join('\u0001');
		if (this.filledRuns !== listed) {
			this.filledRuns = listed;
			this.againstBox.replaceChildren(...runs.map((b) => el('option', { value: b.key }, `Against ${b.name}`)));
		}
		this.againstBox.hidden = !runs.length;
		this.againstBox.disabled = !ready;
		if (this.kept) this.againstBox.value = this.kept.key;
		this.scaleBox.value = scaleKind(state.scale ?? cfg?.scale).id;
		this.setPlaying(ready && this.playing);
		if (ready) {
			this.range.max = String(this.times - 1);
			if (this.range.value !== String(this.k)) this.range.value = String(this.k);
			const when = this.whenText();
			if (this.when.textContent !== when) this.when.textContent = when;
		}
		this.say();
	}

	/** What the picture is at in time, in words: `1000 year`, `At 4 times`, `Peak over the run`. */
	whenText() {
		const { cfg } = this;
		if (this.mode === 'times') return `At ${this.steps.length} times`;
		if (STILL_WORDS[this.mode]) return STILL_WORDS[this.mode];
		return `${fmtNumber(cfg.results.t[this.k])} ${cfg.timeUnit}`;
	}

	/** An output time in words: `1000 year`. */
	timeText(k) {
		return `${fmtNumber(this.cfg.results.t[k])} ${this.cfg.timeUnit}`;
	}

	/** What the strip says beside its controls: the shape under the pointer, or how things stand. */
	say() {
		let text = '';
		const shape = this.hover ? this.cfg?.shapes.find((s) => s.id === this.hover) : null;
		// Said at the time on show, which may have moved since the arrow was drawn.
		const route = this.hoverArrow ? this.routes.find((r) => r.key === this.hoverArrow) : null;
		if (this.saving) text = this.saving;
		else if (route) {
			// On a picture of peaks an arrow is drawn, and said, at its own.
			const k = this.mode === 'peak' ? peakStep(route.series) : (this.hoverK ?? this.k);
			text = arrowText(route, k, {
				named: (id) => pictureLabel(this.cfg.shapes.find((s) => s.id === id)) || 'a shape',
				unit: this.flowUnit(),
				net: this.cfg.arrows === 'net',
			});
			if (this.mode === 'peak') text += `, at its most at ${this.timeText(k)}`;
			else if (this.mode === 'times') text = `At ${this.timeText(k)}: ${text}`;
		}
		else if (shape) text = this.shapeText(shape);
		else if (!this.cfg?.results) text = 'Results appear here once the model has run.';
		else if (this.spreadNote) text = this.spreadNote;
		else if (!this.values?.size) text = this.missing ? this.missingText() : (this.unkept ? this.unkeptText() : '');
		else if (this.gone) text = this.gone;
		else if (this.waiting) text = this.spreadOf() ? 'Working out the spread on the shapes…' : 'Working out what the shapes hold…';
		else if (this.flows?.pending) text = 'Working out what moves between the shapes…';
		else if (this.told) text = this.told;
		else if (this.flows?.error) text = asRead(this.flows.error);
		else if (this.missing) text = this.missingText();
		else if (this.unkept) text = this.unkeptText();
		else if (this.keptNote) text = this.keptNote;
		else if (this.scale.empty) text = this.kept ? `No difference from ${this.kept.said}.` : 'Nothing above zero to show.';
		else if (this.arrowsText()) text = this.arrowsText();
		else if (this.spreadOf()) {
			// What the colours are of, which nothing else on the screen says in full.
			const said = this.spreadText();
			const why = this.failedNote();
			text = said ? `${said[0].toUpperCase()}${said.slice(1)}${why ? `: ${why}` : ''}.` : '';
		} else if (this.kept) text = this.howRead();
		if (this.readout.textContent !== text) this.readout.textContent = text;
	}

	/** How many shapes show nothing of the run kept, in a sentence. */
	unkeptText() {
		const n = this.unkept;
		const said = this.kept?.said ?? this.againstOf()?.said ?? 'the run kept';
		return `${n} ${n === 1 ? 'shape shows' : 'shapes show'} nothing: ${said} has not got what ${n === 1 ? 'it shows' : 'they show'}, `
			+ 'in the same unit.';
	}

	/**
	 * How a picture set against a run kept is read, which its colours alone do
	 * not say: which way is red, and on a scale of decades what grey is.
	 */
	howRead() {
		const { said } = this.kept;
		const s = this.scale;
		const timed = this.mode === 'peak_time';
		let text = timed ? `Red where a peak comes later than in ${said}, blue where sooner.`
			: (this.mode === 'peak' ? `Red where a peak is higher than in ${said}, blue where lower.`
				: `Red where this run holds more than ${said}, blue where it holds less.`);
		if (s.log && !s.empty) text += ` Grey within ±${timed ? `${fmtNumber(s.floor)} ${this.cfg.timeUnit}` : amountText(s.floor, this.unitText())}.`;
		return text;
	}

	/** How many shapes show nothing of the sample, in a sentence. */
	missingText() {
		const n = this.missing;
		return `${n} ${n === 1 ? 'shape shows' : 'shapes show'} nothing: the spread does not keep what ${n === 1 ? 'it shows' : 'they show'}. Run the spread from the app.`;
	}

	/**
	 * What the strip says of a shape pointed at: what it holds at the time on
	 * show -- or at the time of the picture it is pointed at on, in a strip of
	 * several -- or, on a picture of peaks, the most it holds and when. Of the
	 * spread, the statistic is said with it: `median 5 Bq`, `12% chance over
	 * 10 Bq`.
	 */
	shapeText(shape) {
		const name = pictureLabel(shape) || 'A shape';
		if (!shape.series?.length) return `${name}: shows nothing`;
		if (!this.values?.has(shape.id)) {
			// Of the spread, a shape that shows something of the run may have nothing drawn for another reason.
			if (this.spreadOf() && this.choicesOf(shape)) return `${name}: ${this.spreadNote ? 'no spread to show' : 'not kept by the spread'}`;
			if (this.kept && this.choicesOf(shape)) return `${name}: not in ${this.kept.said}`;
			return `${name}: nothing of ${this.nuclide === ALL_NUCLIDES ? 'these nuclides' : (this.nuclide ?? 'this')}`;
		}
		if (this.kept) return this.againstText(shape, name);
		const unit = this.unitText();
		const which = this.spreadOf();
		const lead = !which ? '' : (which === 'over' ? `chance over ${this.limitText()} ` : `${SPREAD_WORDS[which]} `);
		const said = (v) => (which === 'over' ? chanceText(v) : amountText(v, unit));
		if (this.mode === 'peak' || this.mode === 'peak_time') {
			const p = this.peaks?.get(shape.id);
			if (!p || p.k < 0) return `${name}: no number at any time`;
			if (this.mode === 'peak_time' && !(p.value > 0)) return `${name}: nothing above nought at any time`;
			return `${name}: ${lead}at most ${said(p.value)}, at ${this.timeText(p.k)}`;
		}
		const k = this.hoverK ?? this.k;
		const v = this.values.get(shape.id)[k];
		const now = which === 'over' ? `${chanceText(v)} chance over ${this.limitText()}` : `${lead}${amountText(v, unit)}`;
		return this.mode === 'times' ? `${name} at ${this.timeText(k)}: ${now}` : `${name}: ${now}`;
	}

	/**
	 * What the strip says of a shape pointed at on a picture set against a
	 * run kept: how much more or less it holds than in that run, and the two
	 * numbers -- or how much higher or lower its peak is, or how much later or
	 * sooner it comes, and the two peaks.
	 */
	againstText(shape, name) {
		const { said, peaks, own, onto } = this.kept;
		const unit = this.unitText();
		const tu = this.cfg.timeUnit;
		if (this.mode === 'peak' || this.mode === 'peak_time') {
			const a = this.peaks?.get(shape.id);
			const b = peaks.get(shape.id);
			if (!a || a.k < 0 || !b || b.k < 0) return `${name}: no number at any time in ${!a || a.k < 0 ? 'this run' : said}`;
			if (this.mode === 'peak_time') {
				if (!(a.value > 0) || !(b.value > 0)) return `${name}: nothing above nought at any time in ${!(a.value > 0) ? 'this run' : said}`;
				const d = this.cfg.results.t[a.k] - b.time;
				const how = d > 0 ? `${fmtNumber(d)} ${tu} later than in ${said}`
					: (d < 0 ? `${fmtNumber(-d)} ${tu} sooner than in ${said}` : `when it does in ${said}`);
				return `${name}: its peak comes ${how} (at ${this.timeText(a.k)} against ${fmtNumber(b.time)} ${tu})`;
			}
			const d = a.value - b.value;
			const share = shareText(d, b.value);
			const by = (v) => `${amountText(v, unit)}${share ? ` (${share})` : ''}`;
			const how = d > 0 ? `${by(d)} higher than in ${said}`
				: (d < 0 ? `${by(-d)} lower than in ${said}` : `as high as in ${said}`);
			return `${name}: a peak ${how} (${amountText(a.value, unit)} at ${this.timeText(a.k)} against ${amountText(b.value, unit)} at ${fmtNumber(b.time)} ${tu})`;
		}
		const k = this.hoverK ?? this.k;
		const mine = own.get(shape.id)[k];
		const theirs = onto.get(shape.id)[k];
		const d = mine - theirs;
		let now;
		if (Number.isNaN(theirs)) now = `${amountText(mine, unit)}, and ${said} has no number at this time`;
		else if (Number.isNaN(mine)) now = 'no number at this time';
		// By how much of what the run kept holds as well: two numbers that read
		// alike can be a difference of a part in a hundred thousand.
		else if (d > 0) now = `${amountText(d, unit)}${shareText(d, theirs) ? ` (${shareText(d, theirs)})` : ''} more than in ${said} (${amountText(mine, unit)} against ${amountText(theirs, unit)})`;
		else if (d < 0) now = `${amountText(-d, unit)}${shareText(d, theirs) ? ` (${shareText(d, theirs)})` : ''} less than in ${said} (${amountText(mine, unit)} against ${amountText(theirs, unit)})`;
		else now = `as much as in ${said} (${amountText(mine, unit)})`;
		return this.mode === 'times' ? `${name} at ${this.timeText(k)}: ${now}` : `${name}: ${now}`;
	}

	/** Whether a shape shows anything of the nuclide on show in the run, which the spread may not keep. */
	choicesOf(shape) {
		const r = this.cfg?.results;
		return !!r && !!scenePicks(r.outputs, [shape], this.nuclide).get(shape.id)?.length;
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
		const { x, y } = pointerIn(this.canvas, ev);
		if (this.panels.length) {
			// A strip of several times: the picture the pointer is on, and the
			// point on it. In three dimensions what each picture shows is read
			// off the graphics card, which keeps the last one drawn only.
			const p = this.panels.find((q) => x >= q.x && x < q.x + q.w && y >= q.y && y < q.y + q.h);
			if (!p) {
				this.point(null);
				return;
			}
			const arrow = arrowAt(p.arrows, x - p.x, y - p.y);
			if (arrow) {
				this.point(null, arrow.key, p.k);
				return;
			}
			const it = p.port ? shapeAt(this.items, p.port.X(x - p.x), p.port.Y(y - p.y)) : null;
			this.point(it?.shape.id ?? null, null, it ? p.k : null);
			return;
		}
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

	/**
	 * The shape under the pointer, or the arrow: by the shape's id, or by the
	 * arrow's key; and in a strip of several times, the output time of the
	 * picture it is on.
	 */
	point(id, arrow = null, k = null) {
		if (this.hover === id && this.hoverArrow === arrow && this.hoverK === k) return;
		this.hover = id;
		this.hoverArrow = arrow;
		this.hoverK = k;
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

	/** Device pixels to one of the picture's own: on a page drawn larger, as many more as it is larger (`cssZoom`). */
	ratio() {
		return (window.devicePixelRatio || 1) * cssZoom(this.canvas);
	}

	paint() {
		if (!this.cfg || !this.el.isConnected) return;
		const made = freshCanvas(this.canvas, 320, 220);
		if (!made) return;
		const { ctx, w, h } = made;
		// What the strip says of the arrows turns on what painting finds: a
		// picture in three dimensions places them as it paints, once it stands
		// still -- and finds there whether its shapes can carry them at all.
		const said = this.arrowsState();
		this.panels = [];
		if (this.mode === 'times') {
			this.port = null;
			this.drawnArrows = [];
			this.arrowTally = this.paintStrip(ctx, w, h, { ratio: this.ratio() });
		} else if (this.spatial()) {
			this.port = null;
			this.paintSpace(ctx, w, h, { ratio: this.ratio() });
		} else {
			const m = this.model(ctx, w, h);
			this.port = m.port;
			this.drawnArrows = m.arrows;
			this.arrowTally = m.tally;
			paintScene(ctx, w, h, m);
		}
		this.canvas.setAttribute('aria-label', this.caption());
		// An arrow pointed at that is no longer drawn is no longer pointed at.
		const drawn = this.panels.length ? this.panels.flatMap((p) => p.arrows) : this.drawnArrows;
		if (this.hoverArrow && !drawn.some((d) => d.key === this.hoverArrow)) {
			this.hoverArrow = null;
			this.say();
		} else if (said !== this.arrowsState()) this.say();
	}

	/** What the strip's sentence about the arrows turns on: how many are drawn, and why no more (`arrowTally`). */
	arrowsState() {
		return JSON.stringify(this.arrowTally);
	}

	/**
	 * Paints the picture in three dimensions: the solids by the graphics
	 * card, and over them the words and the foot the flat pictures have.
	 *
	 * @param {{print?: boolean, ratio?: number, bare?: boolean, caption?: string}} [opts]
	 *   `print` for a picture to keep; `ratio` the device pixels a pixel of it;
	 *   `bare` for one of a strip of several, with no foot of its own and
	 *   `caption` over it
	 * @returns {boolean} whether it could be drawn
	 */
	paintSpace(ctx, w, h, {
		print = false, ratio = 1, bare = false, caption = '',
	} = {}) {
		const { cfg, state, space } = this;
		const c = (this.colours ??= sceneColours(this.el, this.cfg?.colourScale));
		const look = this.lookOf();
		const key = bare ? null : this.keyOf();
		const room = { head: bare ? PANEL_HEAD : (print ? 20 : 0), foot: 0 };
		// As on a flat picture: the foot's scale bar is as long as the scale
		// makes it, and the scale is what the foot leaves room for.
		const draft = {
			colours: c, bar: !bare, axes: true, key, arrowKey: bare ? null : this.arrowKey(), port: space.cameraFor(state.look, w, h, room),
			stretch: this.stretchOf(),
		};
		room.foot = footOf(ctx, w, draft).height;
		const camera = space.paint(ctx, w, h, {
			look: state.look, plane: this.plane(), colours: c, fill: (shape) => look(shape).fill,
			marked: !print && this.hover ? new Set([this.hover]) : null, hidden: this.hiddenNow(), through: this.throughNow(), ratio, ...room,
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
				places = this.wordsPlaced(words, print, () => space.places(ctx, this.wordsOf, c.font, keptClear(lay), [0, room.head, w, h - room.foot]));
			}
		}
		const arrows = this.arrowsNow(lay, print);
		if (!print) {
			this.drawnArrows = arrows;
			// While it is turned the arrows are left off, and what was said of them stands.
			if (still) this.arrowTally = arrowTally(lay);
		}
		// What a strip of several says of its arrows: one picture's, as they all are seen from one place.
		this.paintedTally = still ? arrowTally(lay) : null;
		paintOver(ctx, w, h, {
			items: cfg.shapes.map((shape) => ({ shape })), port: camera, colours: c, look, places, arrows,
			bar: !bare, axes: space.axes(), key, arrowKey: draft.arrowKey, foot: this.fittedKey(foot, lay),
			caption: bare ? caption : (print ? this.caption() : ''),
		});
		return true;
	}

	/**
	 * Paints a strip of the scene at several times (`SCENE_SHOWS`): a picture
	 * of each time named, side by side on the one scale and each with its time
	 * over it, and under them all one foot -- the scale bar, the key, the key
	 * to the arrows. Each picture is the one the time on show would be at its
	 * time, painted by the same routine. On the screen, where each picture is
	 * is kept, for what the pointer is on.
	 *
	 * @param {{print?: boolean, ratio?: number}} [opts]  as `paintSpace` takes them
	 * @returns {object|null} what the pictures made of their arrows
	 *   (`arrowTally`), placed once for them all
	 */
	paintStrip(ctx, w, h, { print = false, ratio = 1 } = {}) {
		const { cfg, space } = this;
		const c = (this.colours ??= sceneColours(this.el, this.cfg?.colourScale));
		const spatial = this.spatial();
		const head = print ? 20 : 0;
		const key = this.keyOf();
		const arrowKey = this.arrowKey();
		const aspect = spatial ? SPACE_ASPECT : frameAspect(this.frame);
		const portOf = (p) => (spatial
			? space.cameraFor(this.state.look, p.w, p.h, { head: PANEL_HEAD, foot: 0 })
			: viewport(this.frame, p.w, p.h, { head: PANEL_HEAD }));
		// The foot's scale bar is as long as a picture's scale makes it, and a
		// picture's scale is what the foot leaves room for: laid out without a
		// foot first, which settles how many rows the foot takes.
		const draft = {
			colours: c, bar: true, axes: spatial || undefined, key, arrowKey, stretch: this.stretchOf(),
			port: portOf(panelsOf(this.steps.length, aspect, w, h, { head })[0]),
		};
		const panels = panelsOf(this.steps.length, aspect, w, h, { head, foot: footOf(ctx, w, draft).height });
		const port = portOf(panels[0]);
		const foot = footOf(ctx, w, { ...draft, port });
		let tally = null;
		panels.forEach((p, i) => {
			const k = this.steps[i];
			ctx.save();
			ctx.translate(p.x, p.y);
			// At its own time, as a picture of a moving one is: the time on show stays where it is.
			this.frameK = k;
			try {
				if (spatial) {
					this.paintSpace(ctx, p.w, p.h, {
						print: true, ratio, bare: true, caption: this.timeText(k),
					});
					tally = this.paintedTally;
					if (!print) this.panels.push({ ...p, k, port: null, arrows: [] });
				} else {
					const m = this.model(ctx, p.w, p.h, { print, bare: true, caption: this.timeText(k) });
					paintScene(ctx, p.w, p.h, m);
					tally = m.tally;
					if (!print) this.panels.push({ ...p, k, port: m.port, arrows: m.arrows });
				}
			} finally {
				this.frameK = null;
				ctx.restore();
			}
		});
		// The key to the arrows at the size the pictures' arrows were drawn at:
		// placed once for them all, as a picture to keep where they are in three dimensions.
		const laid = print || spatial ? this.printPlaces?.lay : this.arrowPlaces;
		paintFrame(ctx, w, h, {
			colours: c, view: cfg.view, port, foot: this.fittedKey(foot, laid), bar: true, axes: spatial ? space.axes() : undefined, key, arrowKey,
			caption: print ? this.caption() : '',
		});
		return tally;
	}

	/**
	 * The key to the colours, where the part has one and the picture has
	 * colours: of what the shapes hold, at a time or at their peaks, or of when
	 * the peaks fall, on a ramp of its own.
	 */
	keyOf() {
		const { cfg } = this;
		if (!cfg.key || !this.values?.size) return null;
		if (this.kept) {
			// Either side of nought, on a ramp of its own; on a scale of decades, what grey is.
			const s = this.scale;
			const c = (this.colours ??= sceneColours(this.el, this.cfg?.colourScale));
			const timed = this.mode === 'peak_time';
			const of = timed ? cfg.timeUnit : keyTitle(this.nuclide, this.unit, cfg.per);
			const what = timed ? 'Time of the peak, difference' : (this.mode === 'peak' ? 'Peak, difference' : 'Difference');
			const said = (v) => (timed ? fmtNumber(v) : amountText(v));
			return {
				scale: s, title: `${what} from ${this.kept.said} · ${of}${s.log ? ` · grey within ±${said(s.floor)}` : ''}`, tints: c.diff,
				low: `\u2212${said(s.top)}`, top: `+${said(s.top)}`,
			};
		}
		if (this.mode === 'peak_time') {
			const s = this.whenScale;
			const c = (this.colours ??= sceneColours(this.el, this.cfg?.colourScale));
			return {
				scale: s, title: `Time of the peak · ${cfg.timeUnit}`, tints: c.when,
				low: `${s.before ? '≤ ' : ''}${fmtNumber(s.from)}`, top: fmtNumber(s.to),
			};
		}
		const which = this.spreadOf();
		if (which === 'over') {
			// Of a chance: from nothing to certain, on the part's scale.
			const of = this.nuclide === ALL_NUCLIDES ? 'all nuclides' : (this.nuclide ?? '');
			const title = [`${this.mode === 'peak' ? 'Peak chance' : 'Chance'} over ${this.limitText()}`, of].filter(Boolean).join(' · ');
			return {
				scale: this.scale, title, low: this.scale.log ? `≤ ${chanceText(this.scale.floor)}` : '0%', top: chanceText(this.scale.top),
			};
		}
		const title = keyTitle(this.nuclide, this.unit, cfg.per);
		const word = which ? SPREAD_WORDS[which] : '';
		if (this.mode === 'peak') return { scale: this.scale, title: `Peak${word ? ` of the ${word}` : ''} · ${title}` };
		return { scale: this.scale, title: word ? `${word[0].toUpperCase()}${word.slice(1)} · ${title}` : title };
	}

	/** What the picture is of, in a line: the scene, the view, the time and the nuclide. */
	caption() {
		const { cfg, state } = this;
		const when = this.values?.size && this.times ? (this.mode === 'time' ? this.timeText(this.k) : this.whenText().toLowerCase()) : '';
		const of = this.nuclide === ALL_NUCLIDES ? 'all nuclides' : (this.nuclide ?? '');
		const spread = this.values?.size ? this.spreadText() : '';
		const against = this.values?.size && this.kept ? `difference from ${this.kept.said}` : '';
		return [cfg.name, viewCaption(cfg.view, this.cutNow(), { axis: this.cutAxisNow(), look: state.look }), when, spread, against, of].filter(Boolean).join(' · ');
	}

	/**
	 * What is painted: `paintScene`'s model, for a picture `w` by `h`.
	 *
	 * @param {object} ctx  what it will be painted on, to measure its words with
	 * @param {{print?: boolean, bare?: boolean, caption?: string}} [opts]
	 *   `print` for a picture to keep: its caption written on it, and nothing
	 *   of the pointer; `bare` for one of a strip of several, with no foot of
	 *   its own and `caption` over it
	 */
	model(ctx, w, h, { print = false, bare = false, caption = '' } = {}) {
		const { cfg } = this;
		const c = (this.colours ??= sceneColours(this.el, this.cfg?.colourScale));
		const look = this.lookOf();
		const key = bare ? null : this.keyOf();
		const head = bare ? PANEL_HEAD : (print ? 20 : 0);
		// The foot's scale bar is as long as the picture's scale makes it, and
		// the picture's scale is what the foot leaves room for: fitted without
		// a foot first, which settles how many rows the foot takes.
		const draft = {
			colours: c, bar: !bare, key, arrowKey: bare ? null : this.arrowKey(), port: viewport(this.frame, w, h, { head }),
			stretch: this.stretchOf(),
		};
		const port = viewport(this.frame, w, h, { head, foot: footOf(ctx, w, draft).height });
		const foot = footOf(ctx, w, { ...draft, port });
		const placed = `${w}x${h}|${head}|${foot.height}`;
		const lay = this.arrowsPlaced(placed, () => seenOnPicture(this.items, port), [0, head, w, h - foot.height], print);
		let places = null;
		if (cfg.labels) {
			const words = `${placed}|${lay ? this.routesSaid() : ''}`;
			places = this.wordsPlaced(words, print, () => placeLabels(ctx, this.items, port, this.wordsOf, c.font, keptClear(lay), [0, head, w, h - foot.height]));
		}
		const map = this.mapOf();
		return {
			items: this.items,
			port,
			colours: c,
			look,
			places,
			// Under the plan, in the picture's room between its head and its foot.
			map: map ? { image: map.image, box: cfg.map.box, room: [0, head, w, h - foot.height] } : null,
			selected: !print && this.hover ? new Set([this.hover]) : null,
			arrows: this.arrowsNow(lay, print),
			tally: arrowTally(lay),
			bar: !bare,
			view: cfg.view,
			key,
			arrowKey: draft.arrowKey,
			foot: this.fittedKey(foot, lay),
			caption: bare ? caption : (print ? this.caption() : ''),
		};
	}

	/**
	 * How each shape is drawn now, at the time and for the nuclide on show --
	 * or at its peak, or by when its peak falls, on a ramp of times:
	 * `{fill, ink, dim, name, value, dashed}`, for either kind of picture.
	 */
	lookOf() {
		const { cfg } = this;
		const c = (this.colours ??= sceneColours(this.el, this.cfg?.colourScale));
		const k = this.k;
		const timed = this.mode === 'peak_time';
		// A difference either side of nought, of amounts or of times, on a ramp of its own.
		const diff = !!this.kept;
		const ramp = diff ? c.diff : (timed ? c.when : c.ramp);
		// A hollow shape is its outline alone on a flat picture -- a band of its
		// colour, its words in the ink of the page's text on a ground of their
		// own -- and in three dimensions the solid any other is.
		const flat = !this.spatial();
		return (shape) => {
			const name = cfg.labels ? pictureLabel(shape) : '';
			const hollow = flat && !!shape.hollow;
			if (!shape.series?.length) {
				const colour = c.shapes[shape.colour];
				if (hollow) return { fill: colour ?? c.muted, hollow, ink: c.muted, dim: c.faint, name, value: '' };
				return {
					fill: washOf(colour ?? c.faint, c.surface, colour ? 0.34 : 0.16), ink: c.muted, dim: c.faint, name, value: '',
				};
			}
			const v = this.numberOf(shape.id, k);
			let p = null;
			if (v !== undefined) p = diff ? positionAcross(this.scale, v) : (timed ? positionInTime(this.whenScale, v) : positionOn(this.scale, v));
			if (p == null) return { fill: c.surface, dashed: true, ...(hollow ? { hollow } : {}), ink: c.muted, dim: c.faint, name, value: '' };
			const tint = tintAt(ramp, p);
			return {
				fill: tint.fill, ink: hollow ? c.text : tint.strong, dim: hollow ? c.muted : tint.dim, ...(hollow ? { hollow } : {}), name,
				value: cfg.labels ? (diff ? signedText(v) : (timed ? amountText(v) : this.numberText(v))) : '',
			};
		};
	}

	/**
	 * The map under the plan, made to be drawn on the picture's ground
	 * (./scenemap.js), or null: of a plan only, and once it is made -- the
	 * picture is drawn again then.
	 */
	mapOf() {
		const { cfg } = this;
		if (!cfg?.map || cfg.view !== 'plan') return null;
		const c = (this.colours ??= sceneColours(this.el, this.cfg?.colourScale));
		const pic = mapPicture(cfg.map, c.surface);
		if (!pic || pic.image) return pic?.image ? pic : null;
		if (!pic.error && this.mapWaits !== pic) {
			this.mapWaits = pic;
			pic.ready.then(() => {
				if (this.mapWaits !== pic) return;
				this.mapWaits = null;
				this.draw();
			});
		}
		return null;
	}

	/** Until the map under the plan is made, where it is being: a picture saved has it. */
	mapMade() {
		const { cfg } = this;
		if (!cfg?.map || cfg.view !== 'plan') return null;
		const pic = mapPicture(cfg.map, (this.colours ??= sceneColours(this.el, this.cfg?.colourScale)).surface);
		return pic && !pic.image && !pic.error ? pic.ready : null;
	}

	/** Copies the picture as it stands, and says so on the strip: there is no file to show for it. */
	async copyPicture() {
		this.told = await this.savePicture(COPY).then(() => 'Copied the picture.', (e) => `The picture could not be copied: ${e.message}`);
		this.say();
	}

	/** What a shape's label is made of, for placing it: its name, and whether a number goes under it. */
	wordsOf = (shape) => ({ name: pictureLabel(shape), valued: !!shape.series?.length });

	/**
	 * Saves the picture as it stands -- its time, its nuclide, its scale --
	 * with a line over it saying what it is of.
	 *
	 * @param {'svg'|'png'|'jpeg'|'copy'} kind
	 * @returns {Promise<{file: string, width: number, height: number}>}
	 */
	async savePicture(kind) {
		const spec = pictureSpec(kind);
		if (!spec) throw new Error(`'${kind}' is not a picture format`);
		const w = Math.max(1, this.wrap.clientWidth);
		const h = Math.max(1, this.wrap.clientHeight) + 20;
		const c = sceneColours(this.el, this.cfg?.colourScale);
		const pic = {
			kind,
			file: fileName([this.cfg.name, 'scene'], spec.extension),
			width: w,
			height: h,
			scale: 2,
			background: c.surface,
			title: this.caption(),
		};
		// A strip of several times is saved as it stands, the pictures side by side under one line.
		const strip = this.mode === 'times';
		// The map under the plan is in the picture: waited for where it is still being made, and only
		// there, since a copy has to be on its way while the press is still going on (`handOver`).
		const map = this.mapMade();
		if (map) await map;
		if (this.spatial()) {
			if (kind === 'svg') throw new Error('A picture in three dimensions is saved as PNG or JPEG.');
			// Where none can be drawn the view says so, and no file is made of the saying.
			if (!SpacePicture.drawing()) throw new Error(spaceTrouble());
			const saved = await savePainted({
				...pic,
				paint: strip
					? (ctx) => { this.paintStrip(ctx, w, h, { print: true, ratio: pic.scale }); }
					: (ctx) => { this.paintSpace(ctx, w, h, { print: true, ratio: pic.scale }); },
			});
			// The same surface drew the saved picture: the one on screen is drawn again.
			this.draw();
			return saved;
		}
		if (strip) return savePainted({ ...pic, paint: (ctx) => { this.paintStrip(ctx, w, h, { print: true, ratio: pic.scale }); } });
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
		if (kind === 'gif' && this.still()) return null;
		if (kind !== 'gif' && (this.spreadOf() || this.kept)) return null;
		this.run(false, { quiet: true });
		// A page playing its run stops too: every step of it would draw this
		// picture again between two of the pictures being kept.
		if (cfg.clock?.playing) cfg.clock.play(false);
		const tell = (text) => { this.saving = text; this.say(); };
		// Given up where the picture becomes another while it is saved: a new run, or other settings of its part.
		const of = (c) => [c?.shapes.length, c?.view, c?.cut, c?.cutAxis, JSON.stringify(c?.from ?? null), c?.per, c?.labels, c?.key, c?.arrows, c?.shows,
			c?.curve, c?.limit, c?.against].join('|');
		const was = of(cfg);
		// And where the viewer cuts it.
		const cutWas = `${this.cutNow()}|${this.cutAxisNow()}`;
		// Set against a run kept, against that one: not another chosen, or kept, while it is saved.
		const against = this.kept?.key ?? null;
		const still = () => {
			if (!this.el.isConnected || this.cfg?.results?.t !== cfg.results.t || of(this.cfg) !== was || `${this.cutNow()}|${this.cutAxisNow()}` !== cutWas
				|| (this.spreadOf() && this.cfg?.sample?.t !== cfg.sample?.t) || (this.kept?.key ?? null) !== against) {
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
				// And so is the spread.
				if (this.spread?.pending) {
					tell('Working out the spread on the shapes…');
					await this.spread.done;
					still();
					this.read();
					tell('Saving the run…');
				}
				// And what the shapes hold in the run kept, where the picture is set against one.
				if (this.kept && this.waiting) {
					tell('Reading the run kept…');
					await (this.kept.run.sumsReady ? this.kept.run.sumsReady(this.kept.groups) : this.kept.run.ready(this.kept.indices));
					still();
					this.read();
					tell('Saving the run…');
				}
				// And the map under the plan, in every picture of it.
				await this.mapMade();
				still();
				const w = Math.max(1, this.wrap.clientWidth);
				const h = Math.max(1, this.wrap.clientHeight) + 20;
				const scale = 4 * w * h <= MOVING_DOTS ? 2 : 1;
				// The times the play button shows from the first, each for as long as it shows it.
				const { steps, stride } = playedSteps(this.times, PLAY_STEPS);
				blob = await animationOf({
					width: w,
					height: h,
					scale,
					background: sceneColours(this.el, this.cfg?.colourScale).surface,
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
		// Nor a cut the slider asked for.
		if (this.cutFrame) cancelAnimationFrame(this.cutFrame);
		this.cutFrame = 0;
		// A map still being made draws nothing once it is.
		this.mapWaits = null;
		this.observer?.disconnect();
		if (this.space) {
			renderer()?.waiting.delete(this.again);
			this.space.destroy();
			this.space = null;
		}
	}
}
