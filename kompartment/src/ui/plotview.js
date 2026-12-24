/**
 * Pictures on canvases of their own, to be read and to be kept: the two the
 * Chart tab has of a sample (./histview.js and ./scatterview.js).
 *
 * Each is painted at the size it has on screen, and again when that changes.
 * What is under the pointer is said in a readout beside it and marked on a
 * canvas laid over the picture, so that a cloud of ten thousand points is not
 * painted again at every move. And all of them go into one picture to be saved
 * or copied, laid out as they are on screen and painted by the same routines.
 */

import { el } from './parts.js';
import { freshCanvas, pointerIn, tokensOf } from './canvasparts.js';
import { pointed } from './touch.js';
import {
	axisFont, chartColours, labelFont, legendBand, paintLegendBand, paintSwatch, pointSwatch, savePainted, truncate,
} from './chart.js';
import { SvgCanvas } from './svgcanvas.js';
import { fileName, pictureSpec } from './picture.js';

/** Between the panels of a picture, and round it. */
const GAP = 16;
const MARGIN = 12;
/** A panel's name over it, and a line of words under it. */
const NAME_H = 19;
const LINE_H = 16;

/**
 * @typedef {object} Plot
 * @property {string} [title]  what it is of: over it in a picture of them all
 * @property {string} words    what is in it, for somebody who cannot see it
 * @property {string[]} [lines]  what is said under it
 * @property {(ctx: object, c: object, w: number, h: number) => object|null} paint
 *   draws it, and says where things are
 * @property {(laid: object, x: number, y: number) => {key: string}|null} [find]  what is at a place
 * @property {(ctx: object, c: object, laid: object, hit: object) => void} [mark]
 *   marks what was found, in this picture or in another of the view's
 * @property {(hit: object, c: object) => {head: string, rows: object[]}} [say]
 */

export class PlotView {
	/** @param {HTMLElement} host  what the pictures are in, and the readout with them */
	constructor(host) {
		this.host = host;
		/** @type {Array<Plot & {canvas: HTMLCanvasElement, over: HTMLCanvasElement, box: HTMLElement, laid: object|null}>} */
		this.plots = [];
		this.hit = null;
		/** What a picture of them all has below them: the key, and what they are of. */
		this.key = [];
		this.words = '';
		/** The numbers of the pictures, as rows of a table. */
		this.table = () => [];
		this.tip = el('div', { className: 'chart-tooltip', hidden: true });
		host.append(this.tip);
		this.observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver((entries) => {
			for (const e of entries) this.draw(this.plots.find((p) => p.box === e.target));
		});
	}

	/**
	 * A picture, in the box it is to have.
	 *
	 * @param {Plot} plot
	 * @param {string} [size]  the class that says how high it is
	 */
	plot(plot, size = '') {
		const canvas = el('canvas', { className: 'hist-canvas', 'aria-label': plot.words });
		canvas.setAttribute('role', 'img');
		const over = el('canvas', { className: 'hist-over', 'aria-hidden': 'true' });
		const box = el('div', { className: `hist-plot${size ? ` ${size}` : ''}` }, canvas, over);
		const held = { ...plot, canvas, over, box, laid: null, marked: false };
		this.plots.push(held);
		pointed(box, { point: (ev) => this.point(held, ev), away: () => this.point(null) });
		this.observer?.observe(box);
		return box;
	}

	/** The colours a picture is drawn in, on the ground its panel has. */
	colours(node = this.host) {
		return { ...chartColours(node), surface: tokensOf(node)('--surface-2', '#fff') };
	}

	/** Paints one of them at the size it has. */
	draw(plot) {
		const made = plot && freshCanvas(plot.canvas, 260, 150);
		if (!made) return;
		plot.laid = plot.paint(made.ctx, this.colours(plot.canvas), made.w, made.h);
		this.markOn(plot);
	}

	// --- under the pointer -----------------------------------------------------------

	/** The pointer is over one of them, or over none. */
	point(plot, ev = null) {
		const at = plot?.laid && ev ? pointerIn(plot.canvas, ev) : null;
		const hit = (at && plot.find?.(plot.laid, at.x, at.y)) || null;
		if (hit?.key !== this.hit?.key) {
			this.hit = hit;
			for (const p of this.plots) this.markOn(p);
			if (hit) this.tip.replaceChildren(...this.said(plot.say(hit, this.colours(plot.canvas))));
		}
		this.tip.hidden = !hit;
		if (hit) this.place(ev);
	}

	/** What is marked on one of them, or no longer. */
	markOn(plot) {
		if (!plot.laid || (!this.hit && !plot.marked)) return;
		const made = freshCanvas(plot.over, 260, 150);
		if (!made) return;
		plot.marked = !!this.hit;
		if (this.hit) plot.mark?.(made.ctx, this.colours(plot.canvas), plot.laid, this.hit);
	}

	/** A readout, in elements: the names come out of the model file. */
	said({ head, rows }) {
		return [el('div', { className: 'tt-head' }, head), ...rows.map(({ look, mark, name, value }) => el('div', { className: 'tt-row' },
			mark ? pointSwatch(mark, look.stroke) : look ? paintSwatch(el('span', { className: 'series-swatch tt-swatch' }), look) : el('span', {}),
			el('span', { className: 'tt-name' }, name),
			el('span', { className: 'tt-val' }, value)))];
	}

	/** The readout beside the pointer, in what can be seen of the view. */
	place(ev) {
		const { host, tip } = this;
		const p = pointerIn(host, ev);
		const [w, h] = [tip.offsetWidth, tip.offsetHeight];
		const x = p.x + 14 + w > host.clientWidth - 4 ? p.x - w - 14 : p.x + 14;
		// Over a finger rather than under it, where there is room.
		const above = ev.pointerType === 'touch' && p.y - h - 30 > 4 ? p.y - h - 30 : null;
		const y = above ?? (p.y + 14 + h > host.clientHeight - 4 ? p.y - h - 14 : p.y + 14);
		tip.style.left = `${Math.max(4, x) + host.scrollLeft}px`;
		tip.style.top = `${Math.max(4, y) + host.scrollTop}px`;
	}

	// --- to keep ---------------------------------------------------------------------

	/** Where everything goes in one picture of them all, `w` wide. */
	page(w) {
		const text = new SvgCanvas(1, 1);
		const inner = w - 2 * MARGIN;
		const cols = new Set(this.plots.map((p) => Math.round(p.box.getBoundingClientRect().left))).size || 1;
		const wide = Math.floor((inner - GAP * (cols - 1)) / cols);
		let y = MARGIN;
		const boxes = [];
		for (let i = 0; i < this.plots.length; i += cols) {
			let high = 0;
			this.plots.slice(i, i + cols).forEach((plot, k) => {
				const h = plot.canvas.clientHeight || 200;
				boxes.push({ plot, x: MARGIN + k * (wide + GAP), y, w: wide, h });
				high = Math.max(high, (plot.title ? NAME_H : 0) + h + (plot.lines?.length ?? 0) * LINE_H);
			});
			y += high + GAP;
		}
		const band = legendBand(this.key.length, w);
		const key = y - GAP / 2;
		// What they are of, broken where the picture is full.
		text.font = axisFont(this.colours());
		const lines = [''];
		for (const word of this.words.split(' ')) {
			const line = lines[lines.length - 1];
			if (line && text.measureText(`${line} ${word}`).width > inner) lines.push(word);
			else lines[lines.length - 1] = line ? `${line} ${word}` : word;
		}
		const foot = key + band.height + 6;
		return { boxes, key, band, lines, foot, height: Math.ceil(foot + lines.length * LINE_H + MARGIN / 2) };
	}

	/** Paints that picture. */
	paintPage(ctx, c, w, page) {
		const say = (text, x, y, room, font, colour) => {
			ctx.font = font;
			ctx.fillStyle = colour;
			ctx.textAlign = 'left';
			ctx.textBaseline = 'middle';
			ctx.fillText(truncate(ctx, text, room), x, y);
		};
		for (const { plot, x, y, w: wide, h } of page.boxes) {
			const top = plot.title ? NAME_H : 0;
			if (top) say(plot.title, x, y + top / 2 - 1, wide, labelFont(c), c.text);
			ctx.save();
			ctx.translate(x, y + top);
			plot.paint(ctx, c, wide, h);
			ctx.restore();
			(plot.lines ?? []).forEach((line, k) => { say(line, x, y + top + h + (k + 0.5) * LINE_H, wide, axisFont(c), c.muted); });
		}
		paintLegendBand(ctx, this.key, w, page.key, c, page.band);
		page.lines.forEach((line, k) => { say(line, MARGIN, page.foot + (k + 0.5) * LINE_H, w - 2 * MARGIN, axisFont(c), c.muted); });
	}

	/**
	 * All of them as one picture, laid out as they are on screen, with the key
	 * and what they are of below: saved, or copied.
	 *
	 * @param {'svg'|'png'|'jpeg'|'copy'} kind
	 * @param {{name?: string, what?: string, scale?: number, give?: Function}} [opts]  what
	 *   the file is called after; `give`: see `savePainted` in ./chart.js
	 * @returns {Promise<{file: string, width: number, height: number}>}
	 */
	async savePicture(kind, { name = '', what = 'chart', scale = 2, give } = {}) {
		if (!this.plots.length) throw new Error('There is nothing here to make a picture of.');
		const c = this.colours();
		const width = Math.max(320, this.host.clientWidth);
		const page = this.page(width);
		return savePainted({
			kind, file: fileName([name, what], pictureSpec(kind).extension), width, height: page.height, scale, give,
			background: c.surface, title: [name, what].filter(Boolean).join(' — '),
			paint: (ctx) => { this.paintPage(ctx, c, width, page); },
		});
	}

	/** Lets go of the page. */
	destroy() {
		this.observer?.disconnect();
		this.plots = [];
	}
}
