/**
 * A chain by place with a run on it: the curve of what each place along a
 * chain holds, or the map of a far-field path, at one of the run's output
 * times, and under it the strip the time is moved from.
 *
 * A chain is a transport, a far-field path, or blocks listed in the order
 * they lie in. What its places hold is read where the run is held
 * (../sim/profiles.js) or off the run's own series (`listedProfile`), put in
 * its places by ../domain/profiles.js, and painted by ./profilepaint.js. This
 * is the part between: which reading is on show, at which time, of which
 * nuclide and on which scale, and what the pointer is over.
 *
 * **As a Scene part is** (./sceneview.js), since the two are pictures of one
 * run and stand on one page: the same strip, the same colours, one scale over
 * the whole run so that the picture can be watched changing, the slider over
 * the output times by their order, and the page's own time where the page has
 * a Time slider. What is chosen on the strip is the viewer's, kept by the
 * page for as long as it is open and written nowhere.
 *
 * **A reading on its way leaves the last one up.** A control moved on a
 * running app is a new run and so a new reading; a picture that went blank
 * between the two would blink at every step of a slider.
 */

import { asRead, el } from './parts.js';
import { openMenu } from './menu.js';
import { freshCanvas, pointerIn } from './canvasparts.js';
import { pointed } from './touch.js';
import { savePainted } from './chart.js';
import { COPY, PICTURE_KINDS, copyItem, fileName, pictureSpec, saveBlob } from './picture.js';
import { SCALES, scaleFor, scaleKind, amountText } from './holdings.js';
import { fmtTime as fmtNumber } from './summary.js';
import { lengthText } from './scenepaint.js';
import { ALL_NUCLIDES, playedSteps } from '../domain/scenevalues.js';
import {
	alongOf, overDepth, topOf, placesAlong, depthRows, nearestTime, listedProfile, cellName, placeName,
} from '../domain/profiles.js';
import { profileColours, paintCurve, paintMap } from './profilepaint.js';
import { PLAY_MS, PLAY_STEPS } from './appclock.js';

/** What the choice of every nuclide is called. */
const ALL_LABEL = 'All together';

/** What a curve along a far-field path is of, as its caption says it. */
const WHAT_WORDS = { all: '', fracture: 'in the fracture', matrix: 'in the rock' };

/** A cell's value for a file: as many figures as tell it from its neighbour. */
const csvNumber = (v) => (Number.isFinite(v) ? String(Number(v.toPrecision(9))) : '');

/** A field of a CSV file: quoted where it holds what would end it. */
const csvField = (s) => (/[",\n]/.test(String(s)) ? `"${String(s).replace(/"/g, '""')}"` : String(s));

export class ProfileView {
	/**
	 * @param {object} [opts]
	 * @param {object} [opts.state]  what the viewer has chosen, kept by the
	 *   page: `{k, nuclide, scale}`
	 */
	constructor({ state = {} } = {}) {
		this.state = state;
		this.cfg = null;
		/** The reading on show, the chain it is of, and what is made of it for the picture. */
		this.reading = null;
		this.readingOf = null;
		this.made = null;
		this.times = 0;
		this.waiting = false;
		this.error = '';
		this.playing = false;
		this.timer = 0;
		this.raf = 0;
		this.hover = null;
		this.painted = null;
		this.told = '';
		this.build();
	}

	/**
	 * The place of the output time on show: the page's, where the page has
	 * one time for all its parts (`cfg.clock`), and otherwise the picture's
	 * own, which its strip moves.
	 */
	get k() {
		const clock = this.cfg?.clock;
		const most = Math.max(0, (this.reading?.times ?? this.times) - 1);
		if (clock && clock.k >= 0) return Math.min(most, clock.k);
		return Math.min(most, Math.max(0, this.state.k ?? 0));
	}

	build() {
		this.canvas = el('canvas', { className: 'profile-canvas', role: 'img', 'data-no-menu': true });
		this.wrap = el('div', { className: 'profile-wrap' }, this.canvas);
		pointed(this.canvas, { point: (ev) => this.pointAt(ev), away: () => this.point(null) });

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
			this.made = null;
			this.sync();
			this.draw();
		});
		this.save = el('button', { type: 'button', className: 'ghost scene-save' }, 'Save');
		this.save.addEventListener('click', () => {
			const box = this.save.getBoundingClientRect();
			// A picture of nothing is a blank one: there is as little to save as of the numbers.
			const shown = !!this.reading;
			const why = shown ? '' : !this.cfg?.results ? 'after a run' : this.waiting ? 'still being read' : 'nothing to show';
			openMenu({
				x: box.left,
				y: box.bottom + 2,
				items: [
					{ heading: 'The picture' },
					...Object.entries(PICTURE_KINDS).map(([kind, spec]) => ({
						label: spec.label,
						disabled: !shown,
						hint: why,
						onPick: () => { this.savePicture(kind).catch(() => {}); },
					})),
					copyItem(() => { this.copyPicture(); }, { disabled: !shown }),
					{ separator: true },
					{ heading: 'The numbers' },
					{
						label: 'Table (CSV)',
						disabled: !shown,
						hint: why,
						onPick: () => { this.saveNumbers(); },
					},
				],
			});
		});
		this.readout = el('span', { className: 'scene-readout', role: 'status' });
		this.bar = el('div', { className: 'scene-bar', role: 'group', 'aria-label': 'The run on the chain' },
			el('span', { className: 'holdings-row holdings-controls' }, this.play, this.range, this.when),
			el('span', { className: 'holdings-row' }, this.nuclideBox, this.scaleBox, this.save),
			this.readout);
		this.el = el('div', { className: 'profile-view' }, this.wrap, this.bar);

		this.observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => this.draw());
		this.observer?.observe(this.wrap);
		this.setPlaying(false);
	}

	/**
	 * Shows a chain and a run.
	 *
	 * @param {object} cfg
	 * @param {string|null} cfg.chain  the block the chain is named by: a
	 *   far-field path, or a transport's Begin; null for the blocks listed
	 * @param {object[]} cfg.series  the blocks listed, a place each, where no chain is named
	 * @param {'curve'|'map'} cfg.view
	 * @param {'all'|'fracture'|'matrix'} cfg.what  what a curve along a path is of
	 * @param {'depth'|'amount'} cfg.per  what a map's colours are of
	 * @param {string} cfg.scale  the scale the picture starts on
	 * @param {'log'|'linear'} cfg.depthScale  how a map's depths are laid out
	 * @param {number|null} cfg.length  the chain's length to its release point, or null for places by number
	 * @param {string} cfg.lengthUnit
	 * @param {number[]} cfg.times  the times a curve is drawn at besides the time on show
	 * @param {string} cfg.nuclide  the nuclide it starts on, where it is one of them
	 * @param {number|null} cfg.at  the time it starts at
	 * @param {object|null} cfg.results  `{t, outputs, column, profile}`
	 * @param {string} cfg.timeUnit
	 * @param {string} cfg.name  what the picture is called, for a file of it
	 * @param {string} cfg.user  who asks for the reading: the part's id
	 * @param {object|null} [cfg.clock]  the time on show on the page the
	 *   picture is on (./appclock.js), where the page has one
	 */
	show(cfg) {
		// Its colours read again where its colour scale is another.
		if ((this.cfg?.colourScale ?? 'blue') !== (cfg.colourScale ?? 'blue')) this.colours = null;
		this.cfg = cfg;
		this.read();
		this.sync();
		this.draw();
	}

	/** Reads the run onto the chain: the reading, or that it is on its way, or why there is none. */
	read() {
		const { cfg, state } = this;
		const r = cfg?.results;
		const times = r?.t?.length ?? 0;
		if (times !== this.times) this.run(false, { quiet: true });
		this.times = times;
		this.waiting = false;
		this.error = '';
		this.made = null;
		const of = cfg?.chain ?? `listed:${JSON.stringify(cfg?.series ?? [])}`;
		if (!times) {
			this.reading = null;
			this.readingOf = null;
			return;
		}
		// One the part names; else all of them together, where there are several.
		const asked = state.nuclide ?? (cfg.nuclide || ALL_NUCLIDES);
		let next = null;
		if (cfg.chain) {
			const got = r.profile?.(cfg.chain, asked, cfg.user) ?? { error: 'This run cannot be read by place.' };
			if (got.pending) this.waiting = true;
			else if (got.error) this.error = got.error;
			else next = got.data;
		} else if (cfg.series?.length) {
			next = listedProfile(r.outputs, cfg.series, asked, r.column, times);
			this.waiting = next.waiting;
		}
		// One on its way leaves the last one of this chain up; one that
		// cannot be had takes it down.
		if (next) this.reading = next;
		else if (!this.waiting || this.readingOf !== of) this.reading = null;
		this.readingOf = this.reading ? of : null;
		if (!this.reading) return;
		// At the time the part names, or the end of the run, as a page's Time slider opens.
		if (!Number.isInteger(state.k) || state.k < 0 || state.k >= times) {
			state.k = cfg.at == null || !Number.isFinite(cfg.at) ? times - 1 : nearestTime(r.t, cfg.at);
		}
	}

	/** Which picture is drawn: a map of a reading that has layers where a map is asked for, and otherwise a curve. */
	kind() {
		return this.cfg?.view === 'map' && this.reading?.layers > 0 ? 'map' : 'curve';
	}

	/** What the picture is made of, worked out when the reading or what is asked of it changes. */
	make() {
		const { cfg, state, reading } = this;
		const kind = this.kind();
		const key = [kind, cfg.what, cfg.per, cfg.depthScale, cfg.length, state.scale ?? cfg.scale].join('|');
		if (this.made?.reading === reading && this.made.key === key) return this.made;
		const places = placesAlong(reading, cfg.length);
		let values;
		let unit = reading.unit;
		let rows = null;
		if (kind === 'map') {
			const over = cfg.per === 'depth' ? overDepth(reading) : null;
			values = over ?? reading.values;
			if (over && unit != null) unit = `${unit || '1'}/m`;
			rows = depthRows(reading, cfg.depthScale);
		} else {
			values = alongOf(reading, cfg.what);
		}
		this.made = {
			reading, key, kind, places, values, unit, rows,
			scale: scaleFor(topOf(values), state.scale ?? cfg.scale),
		};
		return this.made;
	}

	/** The strip, brought up to what is shown. */
	sync() {
		const { cfg, state, reading } = this;
		const ready = this.times > 0 && !!reading;
		// The page's time is moved by the page's slider: the strip keeps the time in words.
		const timed = !!cfg?.clock;
		for (const part of [this.play, this.range]) {
			part.disabled = !ready || this.times < 2;
			part.hidden = timed;
		}
		this.nuclideBox.disabled = !ready;
		this.scaleBox.disabled = !ready;
		this.when.hidden = !ready;
		const nuclides = ready ? reading.nuclides : [];
		const choices = nuclides.length > 1 ? [...nuclides, ALL_NUCLIDES] : nuclides;
		const filled = choices.join('\u0000');
		if (this.filledNuclides !== filled) {
			this.filledNuclides = filled;
			this.nuclideBox.replaceChildren(...choices.map((n) => el('option', { value: n }, n === ALL_NUCLIDES ? ALL_LABEL : n)));
		}
		this.nuclideBox.hidden = !choices.length;
		if (choices.length) {
			// While another nuclide's reading is on its way the box says the one asked for.
			const asked = state.nuclide ?? reading.nuclide;
			this.nuclideBox.value = choices.includes(asked) ? asked : (reading.nuclide ?? '');
		}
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

	/** The unit a value of the picture is said in. */
	unitText() {
		return this.made?.unit ?? '';
	}

	/** What the strip says beside its controls: the place under the pointer, or how things stand. */
	say() {
		let text = '';
		const { cfg, reading } = this;
		if (reading && this.hover) {
			const m = this.make();
			const k = this.k;
			if (m.kind === 'map') {
				const { place, row } = this.hover;
				const v = m.values[(k * reading.along + place) * (reading.layers + 1) + row];
				// The amount before where it is: a strip too narrow for both keeps the number.
				text = `${cellName(reading, place, row)}: ${amountText(v, this.unitText())}${this.depthWords(row)}`;
			} else {
				const { place } = this.hover;
				const v = m.values[k * reading.along + place];
				const past = place >= reading.release ? ', past the release point' : '';
				text = `${placeName(reading, place)}: ${amountText(v, this.unitText())}${this.whatWords()}${past}`;
			}
		} else if (!cfg?.results) text = 'Results appear here once the model has run.';
		else if (this.error) text = asRead(this.error);
		else if (this.waiting) text = 'Reading the chain…';
		else if (!reading) text = '';
		else if (this.told) text = this.told;
		else if (this.make().scale.empty) text = 'Nothing above zero to show.';
		if (this.readout.textContent !== text) this.readout.textContent = text;
	}

	/** What a place of a curve along a far-field path is, after its fracture cell's name: the cell, the rock beside it, or both. */
	whatWords() {
		if (!this.reading.layers) return '';
		return { fracture: ', in the fracture', matrix: ', in the rock beside it' }[this.cfg.what] ?? ', with the rock beside it';
	}

	/** Where a row of a map is, in words: the fracture, or a layer from so deep to so deep. */
	depthWords(row) {
		const { depth } = this.reading;
		if (!row) return ', in the fracture';
		if (!depth) return `, layer ${row}`;
		let from = 0;
		for (let j = 1; j < row; j++) from += depth[j];
		return `, ${from ? lengthText(from) : '0'} to ${lengthText(from + depth[row])} deep`;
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
		if (on && this.times > 1 && this.reading) {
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
		if (!this.painted || !this.reading) return;
		// In the picture's own pixels, which it was painted in: see `cssZoom`.
		const { x, y } = pointerIn(this.canvas, ev);
		if (this.painted.cellAt) this.point(this.painted.cellAt(x, y));
		else {
			const place = this.painted.placeAt(x, y);
			this.point(place == null ? null : { place, row: 0 });
		}
	}

	point(at) {
		const same = (a, b) => (a == null || b == null ? a === b : a.place === b.place && a.row === b.row);
		if (same(this.hover, at)) return;
		this.hover = at;
		// What was said of a file saved has been read by whoever now points at the picture.
		if (at) this.told = '';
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
		this.draw();
	}

	paint() {
		if (!this.cfg || !this.el.isConnected) return;
		const made = freshCanvas(this.canvas, 320, 220);
		if (!made) return;
		const { ctx, w, h } = made;
		this.painted = this.reading ? this.paintOn(ctx, w, h) : null;
		this.canvas.setAttribute('aria-label', this.caption());
	}

	/** What the axis along the chain is of. */
	alongTitle() {
		const { cfg, reading } = this;
		if (cfg.length != null && cfg.length > 0) return `Distance along it (${cfg.lengthUnit || 'm'})`;
		if (reading.kind === 'farfield') return 'Fracture cell';
		if (reading.kind === 'transport') return 'Slice';
		return 'Place';
	}

	/**
	 * Paints the picture as it stands, for the screen or to keep.
	 *
	 * @param {{print?: boolean}} [opts]  `print` for a picture to keep: its
	 *   caption written on it, and nothing of the pointer
	 */
	paintOn(ctx, w, h, { print = false } = {}) {
		const { cfg, reading } = this;
		const m = this.make();
		const c = (this.colours ??= profileColours(this.el, this.cfg?.colourScale));
		const k = this.k;
		const { along } = reading;
		const shared = {
			colours: c, places: m.places, xTitle: this.alongTitle(), scale: m.scale,
			caption: print ? this.caption() : '',
		};
		if (m.kind === 'map') {
			const per = (reading.layers + 1) * along;
			return paintMap(ctx, w, h, {
				...shared,
				rows: m.rows,
				layers: reading.layers,
				cells: m.values.subarray(k * per, (k + 1) * per),
				keyTitle: this.keyTitle(),
				hover: print ? null : this.hover,
			});
		}
		const t = cfg.results.t;
		const at = (j) => m.values.subarray(j * along, (j + 1) * along);
		// The time on show says that it is, where it has others beside it to be told from.
		const others = cfg.times ?? [];
		const curves = [{ label: `${fmtNumber(t[k])} ${cfg.timeUnit}${others.length ? ' (on show)' : ''}`, values: at(k), now: true }];
		// The times the part names besides, each at the output time nearest it.
		for (const time of others) {
			const j = Math.min(reading.times - 1, nearestTime(t, time));
			curves.push({ label: `${fmtNumber(t[j])} ${cfg.timeUnit}`, values: at(j) });
		}
		return paintCurve(ctx, w, h, {
			...shared,
			names: reading.names ?? null,
			yTitle: this.keyTitle(),
			curves,
			hover: print ? null : (this.hover?.place ?? null),
		});
	}

	/** What the values are of, for an axis or a key: the nuclide and the unit, as far as there is one of each. */
	keyTitle() {
		const { reading } = this;
		const of = reading.nuclide === ALL_NUCLIDES ? 'all nuclides' : (reading.nuclide ?? '');
		const unit = this.made?.unit;
		return [of, unit == null ? 'mixed units' : unit].filter(Boolean).join(' · ');
	}

	/** What the picture is of, in a line: its name, the view, the time and the nuclide. */
	caption() {
		const { cfg, reading } = this;
		if (!reading) return cfg?.name ?? '';
		const kind = this.kind();
		const view = kind === 'map' ? 'along it and into the rock' : ['by place', WHAT_WORDS[reading.layers ? cfg.what : 'all']].filter(Boolean).join(', ');
		const when = `${fmtNumber(cfg.results.t[this.k])} ${cfg.timeUnit}`;
		const of = reading.nuclide === ALL_NUCLIDES ? 'all nuclides' : (reading.nuclide ?? '');
		return [cfg.name, view, when, of].filter(Boolean).join(' · ');
	}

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
		const c = profileColours(this.el, this.cfg?.colourScale);
		return savePainted({
			kind,
			file: fileName([this.cfg.name, 'profile'], spec.extension),
			width: w,
			height: h,
			scale: 2,
			background: c.surface,
			title: this.caption(),
			paint: (ctx) => { if (this.reading) this.paintOn(ctx, w, h, { print: true }); },
		});
	}

	/**
	 * The numbers of the picture as it stands, as a table: a row a place, with
	 * a column for each curve; of a map a column for the fracture and one for
	 * each layer.
	 *
	 * @returns {string|null} the text of the file, or null where nothing is shown
	 */
	numbers() {
		const { cfg, reading } = this;
		if (!reading) return null;
		const m = this.make();
		const k = this.k;
		const t = cfg.results.t;
		const { along } = reading;
		const where = m.places.measured ? `distance (${cfg.lengthUnit || 'm'})` : 'number';
		const unit = this.unitText();
		const head = ['place', where];
		const cols = [];
		if (m.kind === 'map') {
			const rows = reading.layers + 1;
			for (let j = 0; j < rows; j++) {
				head.push(j ? `layer ${j}${unit ? ` (${unit})` : ''}` : `fracture${unit ? ` (${unit})` : ''}`);
				cols.push((i) => m.values[(k * along + i) * rows + j]);
			}
		} else {
			const times = [k, ...(cfg.times ?? []).map((time) => Math.min(reading.times - 1, nearestTime(t, time)))];
			for (const j of times) {
				head.push(`${fmtNumber(t[j])} ${cfg.timeUnit}${unit ? ` (${unit})` : ''}`);
				cols.push((i) => m.values[j * along + i]);
			}
		}
		const lines = [`# ${this.caption()}`, head.map(csvField).join(',')];
		for (let i = 0; i < along; i++) {
			lines.push([csvField(placeName(reading, i)), csvNumber(m.places.x[i]), ...cols.map((col) => csvNumber(col(i)))].join(','));
		}
		return `${lines.join('\n')}\n`;
	}

	/** Copies the picture as it stands, and says so on the strip: there is no file to show for it. */
	async copyPicture() {
		this.told = await this.savePicture(COPY).then(() => 'Copied the picture.', (e) => `The picture could not be copied: ${e.message}`);
		this.say();
	}

	/** Saves the numbers of the picture as it stands, and says so on the strip. */
	saveNumbers() {
		const text = this.numbers();
		if (text == null) return null;
		const file = fileName([this.cfg.name, 'profile'], 'csv');
		saveBlob(file, new Blob([text], { type: 'text/csv' }));
		this.told = `Saved the numbers at ${fmtNumber(this.cfg.results.t[this.k])} ${this.cfg.timeUnit}.`;
		this.say();
		return file;
	}

	destroy() {
		clearInterval(this.timer);
		this.timer = 0;
		if (this.raf) cancelAnimationFrame(this.raf);
		this.raf = 0;
		this.observer?.disconnect();
	}
}
