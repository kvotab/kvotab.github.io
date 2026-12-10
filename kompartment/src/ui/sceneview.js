/**
 * A picture of a scene with a run on it: the shapes of a scene, each
 * coloured by what it holds at one of the run's output times, and under them
 * the strip the time is moved from.
 *
 * A scene (../domain/scenes.js) places forms in space and says which of the
 * model's series each one shows. This is one view of it -- a plan, or the
 * scene from a side, whole or cut -- with the run read onto it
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
 * What is chosen here -- the time, the nuclide, the scale -- is the
 * viewer's, kept by the page for as long as it is open (`state`) and written
 * nowhere: the part's settings say where a picture starts.
 */

import { el } from './parts.js';
import { openMenu } from './menu.js';
import { freshCanvas } from './canvasparts.js';
import { savePainted } from './chart.js';
import { PICTURE_KINDS, fileName } from './picture.js';
import {
	SCALES, scaleFor, scaleKind, positionOn, tintAt, amountText,
} from './holdings.js';
import { fmtTime as fmtNumber } from './summary.js';
import { VIEWS, pictureOf, frameOf } from '../domain/scenegeom.js';
import {
	ALL_NUCLIDES, sceneNuclides, scenePicks, sceneUnit, sceneValues,
} from '../domain/scenevalues.js';
import {
	sceneColours, washOf, viewport, shapeAt, placeLabels, footOf, paintScene, lengthText,
} from './scenepaint.js';

/** How long a step of a run being played stays up, and the most steps one is played in. */
const PLAY_MS = 90;
const PLAY_STEPS = 240;

/** What the choice of every nuclide is called. */
const ALL_LABEL = 'All together';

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

/** What a view is called over a picture: `Plan`, `Section 12 m north`. */
export function viewCaption(view, cut = null) {
	const v = VIEWS[view] ?? VIEWS.plan;
	if (cut == null || !Number.isFinite(cut)) return v.name;
	const at = `${cut < 0 ? '−' : ''}${lengthText(Math.abs(cut))}`;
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
		this.build();
	}

	build() {
		this.canvas = el('canvas', { className: 'scene-canvas', role: 'img' });
		this.wrap = el('div', { className: 'scene-wrap' }, this.canvas);
		this.canvas.addEventListener('pointermove', (ev) => this.pointAt(ev));
		this.canvas.addEventListener('pointerleave', () => this.point(null));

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
		this.save = el('button', { type: 'button', className: 'ghost scene-save' }, 'Save picture');
		this.save.addEventListener('click', () => {
			const box = this.save.getBoundingClientRect();
			openMenu({
				x: box.left,
				y: box.bottom + 2,
				items: Object.entries(PICTURE_KINDS).map(([kind, spec]) => ({
					label: spec.label,
					onPick: () => { this.savePicture(kind).catch(() => {}); },
				})),
			});
		});
		this.readout = el('span', { className: 'scene-readout', role: 'status' });
		this.bar = el('div', { className: 'scene-bar', role: 'group', 'aria-label': 'The run on the scene' },
			el('span', { className: 'holdings-row holdings-controls' }, this.play, this.range, this.when),
			el('span', { className: 'holdings-row' }, this.nuclideBox, this.scaleBox, this.save),
			this.readout);
		this.el = el('div', { className: 'scene-view' }, this.wrap, this.bar);

		this.observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => {
			this.places = null;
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
	 */
	show(cfg) {
		const moved = !this.cfg || this.cfg.shapes !== cfg.shapes || this.cfg.view !== cfg.view
			|| this.cfg.cut !== cfg.cut || this.cfg.labels !== cfg.labels;
		this.cfg = cfg;
		if (moved) {
			this.items = pictureOf(cfg.shapes, cfg.view, cfg.cut);
			this.frame = frameOf(cfg.shapes, cfg.view);
			this.places = null;
		}
		this.read();
		this.sync();
		this.draw();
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
		if (!times) return;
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
		for (const part of [this.play, this.range]) part.disabled = !ready || this.times < 2;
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
			if (this.range.value !== String(state.k)) this.range.value = String(state.k);
			const when = `${fmtNumber(cfg.results.t[state.k])} ${cfg.timeUnit}`;
			if (this.when.textContent !== when) this.when.textContent = when;
		}
		this.say();
	}

	/** What the strip says beside its controls: the shape under the pointer, or how things stand. */
	say() {
		let text = '';
		const shape = this.hover ? this.cfg?.shapes.find((s) => s.id === this.hover) : null;
		if (shape) {
			const name = pictureLabel(shape) || 'A shape';
			const v = this.values?.get(shape.id)?.[this.state.k];
			if (!shape.series?.length) text = `${name}: shows nothing`;
			else if (v === undefined) text = `${name}: nothing of ${this.nuclide === ALL_NUCLIDES ? 'these nuclides' : (this.nuclide ?? 'this')}`;
			else text = `${name}: ${amountText(v, this.unitText())}`;
		} else if (!this.cfg?.results) text = 'Results appear here once the model has run.';
		else if (!this.values?.size) text = '';
		else if (this.waiting) text = 'Working out what the shapes hold…';
		else if (this.scale.empty) text = 'Nothing above zero to show.';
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
			const stride = Math.max(1, Math.ceil(this.times / PLAY_STEPS));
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

	pointAt(ev) {
		if (!this.port) return;
		const box = this.canvas.getBoundingClientRect();
		const it = shapeAt(this.items, this.port.X(ev.clientX - box.left), this.port.Y(ev.clientY - box.top));
		this.point(it?.shape.id ?? null);
	}

	point(id) {
		if (this.hover === id) return;
		this.hover = id;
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
		this.places = null;
		this.draw();
	}

	paint() {
		if (!this.cfg || !this.el.isConnected) return;
		const made = freshCanvas(this.canvas, 320, 220);
		if (!made) return;
		const { ctx, w, h } = made;
		const m = this.model(ctx, w, h);
		this.port = m.port;
		paintScene(ctx, w, h, m);
		this.canvas.setAttribute('aria-label', this.caption());
	}

	/** What the picture is of, in a line: the scene, the view, the time and the nuclide. */
	caption() {
		const { cfg, state } = this;
		const when = this.values?.size && this.times ? `${fmtNumber(cfg.results.t[state.k])} ${cfg.timeUnit}` : '';
		const of = this.nuclide === ALL_NUCLIDES ? 'all nuclides' : (this.nuclide ?? '');
		return [cfg.name, viewCaption(cfg.view, cfg.cut), when, of].filter(Boolean).join(' · ');
	}

	/**
	 * What is painted: `paintScene`'s model, for a picture `w` by `h`.
	 *
	 * @param {object} ctx  what it will be painted on, to measure its words with
	 * @param {{print?: boolean}} [opts]  `print` for a picture to keep: its
	 *   caption written on it, and nothing of the pointer
	 */
	model(ctx, w, h, { print = false } = {}) {
		const { cfg, state } = this;
		const c = (this.colours ??= sceneColours(this.el));
		const k = state.k ?? 0;
		const look = (shape) => {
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
		const key = cfg.key && this.values?.size
			? { scale: this.scale, title: keyTitle(this.nuclide, this.unit, cfg.per) } : null;
		const head = print ? 20 : 0;
		// The foot's scale bar is as long as the picture's scale makes it, and
		// the picture's scale is what the foot leaves room for: fitted without
		// a foot first, which settles how many rows the foot takes.
		const draft = { colours: c, bar: true, key, port: viewport(this.frame, w, h, { head }) };
		const port = viewport(this.frame, w, h, { head, foot: footOf(ctx, w, draft).height });
		const foot = footOf(ctx, w, { ...draft, port });
		const placed = `${w}x${h}|${head}|${foot.height}`;
		let places = null;
		if (cfg.labels) {
			if (print) {
				places = placeLabels(ctx, this.items, port, this.wordsOf, c.font);
			} else {
				if (!this.places || this.placedFor !== placed) {
					this.places = placeLabels(ctx, this.items, port, this.wordsOf, c.font);
					this.placedFor = placed;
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
			bar: true,
			view: cfg.view,
			key,
			foot,
			caption: print ? this.caption() : '',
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
		return savePainted({
			kind,
			file: fileName([this.cfg.name, 'scene'], spec.extension),
			width: w,
			height: h,
			scale: 2,
			background: c.surface,
			title: this.caption(),
			paint: (ctx) => paintScene(ctx, w, h, this.model(ctx, w, h, { print: true })),
		});
	}

	destroy() {
		clearInterval(this.timer);
		this.timer = 0;
		if (this.raf) cancelAnimationFrame(this.raf);
		this.raf = 0;
		this.observer?.disconnect();
	}
}
