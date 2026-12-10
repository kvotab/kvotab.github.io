/**
 * The strip a run is shown on the model from.
 *
 * With a run on the diagram or on the transfer grid, each block is tinted by
 * what it holds of one nuclide and each line weighed by what it carries, at
 * one of the run's output times (./holdings.js). This is where that time is
 * moved -- a slider over the output times, and a button that plays them --
 * where the nuclide and the scale are chosen, and where the colours and the
 * weights are said in numbers: a key for what is held and one for what is
 * carried, each from the least to the most the view shows.
 *
 * One for each of the two views, drawn alike and saying the same time and the
 * same nuclide; the keys are each view's own, since each reads to the most it
 * draws. The page keeps what is chosen and tells both (`sync`); nothing here
 * decides anything.
 *
 * The slider goes over the output times by their order, not by the clock: a
 * run reported at a hundred times in its first century and a hundred more to
 * a hundred thousand years would spend all but a hair of a clock's slider on
 * the second half.
 */

import { el, svg } from './parts.js';
import { infoButton } from './infopanel.js';
import { panelTopic } from './panelinfo.js';
import { SCALES, amountText, rampGradient, rateUnit } from './holdings.js';
import { fmtTime as fmtNumber } from './summary.js';

/** The name the family that is not a nuclide goes by in the list. */
const familyLabel = (name) => String(name);

export class HoldingsBar {
	/**
	 * @param {object} hooks  `onTime(k)`, `onFamily(name)`, `onScale(id)`,
	 *   `onPlay()` and `onClose()`
	 * @param {{lines?: 'weight'|'tint'}} [opts]  how the view shows what a line
	 *   carries: by its width, as the diagram does, or by its square's colour,
	 *   as the grid does
	 */
	constructor(hooks = {}, { lines = 'weight' } = {}) {
		this.hooks = hooks;
		this.lines = lines;
		this.el = el('div', { className: 'holdings-bar', role: 'group', 'aria-label': 'The run on the model' });
		this.el.hidden = true;
		/** What the lists were last filled from, so that a step of the time fills nothing. */
		this.filled = { families: null, family: null, scale: null, times: null };
		this.build();
	}

	build() {
		const sep = () => el('span', { className: 'tb-sep', 'aria-hidden': 'true' });
		this.play = el('button', { type: 'button', className: 'ghost holdings-play' });
		this.play.addEventListener('click', () => this.hooks.onPlay?.());
		this.playing(false);
		this.range = el('input', {
			type: 'range', className: 'holdings-time', min: '0', max: '0', step: '1', value: '0',
			'aria-label': 'Output time',
		});
		this.range.addEventListener('input', () => this.hooks.onTime?.(Number(this.range.value)));
		this.when = el('span', { className: 'holdings-when' });

		this.family = el('select', { className: 'holdings-family', 'aria-label': 'Nuclide' });
		this.family.addEventListener('change', () => this.hooks.onFamily?.(this.family.value));
		this.scale = el('select', { className: 'holdings-scale', 'aria-label': 'Scale' });
		for (const s of SCALES) this.scale.append(el('option', { value: s.id }, s.label));
		this.scale.addEventListener('change', () => this.hooks.onScale?.(this.scale.value));

		// The keys: what a colour is, and what a weight is.
		this.heldLow = el('span', { className: 'holdings-number' });
		this.heldTop = el('span', { className: 'holdings-number' });
		this.swatch = el('span', { className: 'holdings-ramp', 'aria-hidden': 'true' });
		this.heldKey = el('span', { className: 'holdings-key', role: 'group', 'aria-label': 'What a block holds, by its colour' },
			el('span', { className: 'holdings-what' }, 'held'), this.heldLow, this.swatch, this.heldTop);
		this.carriedLow = el('span', { className: 'holdings-number' });
		this.carriedTop = el('span', { className: 'holdings-number' });
		this.carriedMark = this.lines === 'weight' ? wedge() : el('span', { className: 'holdings-ramp', 'aria-hidden': 'true' });
		this.carriedKey = el('span', {
			className: 'holdings-key',
			role: 'group',
			'aria-label': this.lines === 'weight' ? 'What a line carries, by its width' : 'What a transfer carries, by its square’s colour',
		}, el('span', { className: 'holdings-what' }, 'carried'), this.carriedLow, this.carriedMark, this.carriedTop);

		this.note = el('span', { className: 'holdings-note' });
		const about = infoButton('panel:holdings', () => panelTopic('holdings'));
		const close = el('button', {
			type: 'button', className: 'ghost holdings-close', 'aria-label': 'Stop showing the run',
			title: 'Stop showing the run on the model',
		}, '×');
		close.addEventListener('click', () => this.hooks.onClose?.());

		this.controls = el('span', { className: 'holdings-row holdings-controls' },
			this.play, this.range, this.when, sep(), this.family, this.scale);
		this.keys = el('span', { className: 'holdings-row' }, this.heldKey, this.carriedKey);
		this.el.append(this.controls, this.keys, this.note, el('span', { className: 'holdings-row holdings-end' }, about, close));
	}

	/**
	 * Draws the strip for what is shown now, or puts it away.
	 *
	 * @param {object|null} s  null for no run shown; otherwise `{holdings, k, t,
	 *   timeUnit, scale, ramp, playing, note, legend}` -- `holdings` null while
	 *   they are being worked out, `note` `{tone, text}` or null, and `legend`
	 *   the view's two scales, `{held, carried}`
	 */
	sync(s) {
		this.el.hidden = !s;
		if (!s) return;
		const h = s.holdings;
		const ready = !!h && h.times > 0;
		for (const part of [this.play, this.range, this.family, this.scale]) part.disabled = !ready;
		this.keys.hidden = !ready;
		this.when.hidden = !ready;

		this.note.hidden = !s.note;
		this.note.className = `holdings-note${s.note?.tone ? ` is-${s.note.tone}` : ''}`;
		if (this.note.textContent !== (s.note?.text ?? '')) this.note.textContent = s.note?.text ?? '';
		// The scale is the page's, whatever there is to show on it.
		if (this.filled.scale !== s.scale) {
			this.filled.scale = s.scale;
			this.scale.value = s.scale;
		}
		this.playing(ready && !!s.playing);
		if (!ready) return;

		// The lists, filled when what they are filled from has changed.
		if (this.filled.families !== h.families) {
			this.filled.families = h.families;
			this.family.replaceChildren(...h.families.map((f) => el('option', { value: f.name }, familyLabel(f.name))));
			this.filled.family = null;
		}
		if (this.filled.family !== h.family) {
			this.filled.family = h.family;
			this.family.value = h.family ?? '';
		}
		if (this.filled.times !== h.times) {
			this.filled.times = h.times;
			this.range.max = String(h.times - 1);
		}
		if (this.range.value !== String(s.k)) this.range.value = String(s.k);
		const when = `${fmtNumber(s.t[s.k])} ${s.timeUnit}`;
		if (this.when.textContent !== when) this.when.textContent = when;

		this.key(s);
	}

	/** The button that plays the run, as one that plays or one that pauses. */
	playing(on) {
		if (this.play.dataset.playing === String(on)) return;
		this.play.dataset.playing = String(on);
		this.play.textContent = on ? '❚❚' : '▶';
		this.play.title = on ? 'Pause' : 'Play the run, from the first output time to the last';
		this.play.setAttribute('aria-label', on ? 'Pause' : 'Play');
	}

	/** The room the strip takes at the foot of what it is over, which a fit leaves clear. */
	inset() {
		const within = this.el.offsetParent;
		return this.el.hidden || !within ? 0 : within.clientHeight - this.el.offsetTop + 6;
	}

	/** The two keys, written when the view's scales or the colours have changed. */
	key(s) {
		const { held, carried } = s.legend ?? {};
		const unit = s.holdings.unit;
		const said = [held?.top, held?.floor, held?.log, carried?.top, carried?.floor, JSON.stringify(unit), s.timeUnit].join('|');
		if (this.said === said && this.saidRamp === s.ramp) return;
		this.said = said;
		this.saidRamp = s.ramp;
		const gradient = rampGradient(s.ramp);
		const write = (key, low, top, scale, u) => {
			key.hidden = !scale || scale.empty;
			if (key.hidden) return;
			low.textContent = scale.log ? `≤ ${amountText(scale.floor)}` : '0';
			top.textContent = amountText(scale.top, u);
		};
		// Blocks counted in more than one unit say their numbers bare, and the
		// keys say why.
		write(this.heldKey, this.heldLow, this.heldTop, held, unit ?? 'mixed units');
		this.swatch.style.setProperty('background-image', gradient);
		write(this.carriedKey, this.carriedLow, this.carriedTop, carried, unit == null ? 'mixed units' : rateUnit(unit, s.timeUnit));
		if (this.lines !== 'weight') this.carriedMark.style.setProperty('background-image', gradient);
	}
}

/** The key's mark for a line's weight: a wedge from the thinnest to the heaviest. */
function wedge() {
	const g = svg('svg', {
		viewBox: '0 0 44 10', width: 44, height: 10, class: 'holdings-wedge', 'aria-hidden': 'true', focusable: 'false',
	});
	g.append(svg('path', { d: 'M0 4.6 L44 2.5 L44 7.5 L0 5.4 Z' }));
	return g;
}
