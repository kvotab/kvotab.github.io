/**
 * The map in the corner of the diagram.
 *
 * A sub-system of a real model is laid out over far more room than a window
 * holds, and once the view is somewhere with nothing in it there is nothing to
 * say which way the blocks are. The map is the whole of what is drawn on this
 * canvas, small, with the part in view marked on it: a press on it brings that
 * place into view, a drag moves the view about, and the wheel zooms.
 *
 * It is there while some of the drawing is out of view -- the one time there
 * is anywhere to go -- and not over a diagram that is all in sight, which a
 * fit always leaves. It can be put away (its ×, or Canvas ▸ Show map), which
 * this browser remembers, as it does the bar: not the model's business.
 *
 * Drawn on a canvas from what the diagram has already worked out -- where each
 * block is, each group's area, each line's path -- rather than by copying the
 * drawing: a picture of four hundred blocks a few pixels across is boxes and
 * lines, and a canvas draws those faster than the browser lays out a second
 * copy of the SVG.
 */

import { el } from './parts.js';
import { wheelPixels } from './wheel.js';

const KEY = 'kompartment.canvasMap';

/** Whether the map is wanted: this browser's choice, wanted unless it said otherwise. */
export function mapWanted() {
	try { return localStorage.getItem(KEY) !== 'off'; } catch { return true; }
}

function keepWanted(on) {
	try { localStorage.setItem(KEY, on ? 'on' : 'off'); } catch { /* a convenience */ }
}

/**
 * How big the map is: the shape of what it shows -- a sub-system laid out
 * down the page gets a tall map, not a thin strip in a wide one -- in about
 * as much room as a box of 220 by 160, never more than a quarter of the
 * canvas's width or nearly half its height, and never less than 60 a side.
 * Null on a canvas too small to spare the corner.
 *
 * @param {{w: number, h: number}} canvas the canvas's size, in pixels
 * @param {number} [aspect] the width of what is drawn over its height
 */
export function mapSize(canvas, aspect = 1.4) {
	if (!canvas?.w || !canvas?.h || canvas.w < 420 || canvas.h < 300) return null;
	const a = Number.isFinite(aspect) && aspect > 0 ? aspect : 1.4;
	const room = 220 * 160;
	const most = { w: Math.min(260, canvas.w * 0.25), h: Math.min(240, canvas.h * 0.45) };
	let w = Math.sqrt(room * a);
	let h = Math.sqrt(room / a);
	if (w > most.w) { w = most.w; h = w / a; }
	if (h > most.h) { h = most.h; w = h * a; }
	return { w: Math.round(Math.max(60, w)), h: Math.round(Math.max(60, h)) };
}

/**
 * How the model's plane is drawn into a map of `size`: the content and the
 * view together, with a margin, scaled to fit and centred. `{scale, ox, oy}`
 * takes a model point to the map's pixels: `ox + x * scale`.
 */
export function mapFrame(content, view, size, margin = 0.06) {
	const x0 = Math.min(content.x0, view.x0);
	const y0 = Math.min(content.y0, view.y0);
	const x1 = Math.max(content.x1, view.x1);
	const y1 = Math.max(content.y1, view.y1);
	const w = Math.max(1, x1 - x0);
	const h = Math.max(1, y1 - y0);
	const scale = Math.min(size.w / (w * (1 + 2 * margin)), size.h / (h * (1 + 2 * margin)));
	return {
		scale,
		ox: (size.w - w * scale) / 2 - x0 * scale,
		oy: (size.h - h * scale) / 2 - y0 * scale,
	};
}

/** Whether all of `inner` lies inside `outer`. */
export function within(inner, outer) {
	return inner.x0 >= outer.x0 && inner.y0 >= outer.y0 && inner.x1 <= outer.x1 && inner.y1 <= outer.y1;
}

export class CanvasMap {
	/** @param {import('./graph.js').GraphEditor} graph */
	constructor(graph) {
		this.graph = graph;
		this.shown = mapWanted();
		/** What is drawn on the map, gathered again after each drawing of the diagram. */
		this.content = null;
		this.stale = true;
		/** The frame waiting to draw the map, if one is. */
		this.frame = 0;
		/** How the map is drawn: see `mapFrame`. Held still while the view is dragged on it. */
		this.at = null;
		/** The view being dragged on the map: where it was taken hold of. */
		this.grab = null;
		this.size = null;

		this.canvas = el('canvas', { className: 'canvas-map-plane', 'aria-hidden': 'true' });
		const close = el('button', {
			type: 'button',
			className: 'ghost canvas-map-close',
			title: 'Put the map away. Canvas ▸ Show map, on the canvas menu, brings it back',
			'aria-label': 'Put the map away',
		}, '×');
		close.addEventListener('click', () => this.setShown(false, { say: true }));
		// No tooltip: the pointer rests on the map whenever it is used, and
		// what it does is in the bar's (i) and in Help.
		this.el = el('div', {
			className: 'canvas-map',
			role: 'group',
			'aria-label': 'Map of the whole diagram: press or drag on it to move the view there',
		}, this.canvas, close);
		this.el.hidden = true;
		this.wire();
	}

	destroy() {
		if (this.frame) cancelAnimationFrame(this.frame);
		this.frame = 0;
	}

	/** The diagram was drawn again: what the map shows has to be gathered again. */
	changed() {
		this.stale = true;
		this.schedule();
	}

	/** The view moved: only where it is on the map has changed. */
	moved() {
		this.schedule();
	}

	/** One drawing per frame, however many changes asked for it. */
	schedule() {
		if (this.frame || typeof requestAnimationFrame === 'undefined') return;
		this.frame = requestAnimationFrame(() => {
			this.frame = 0;
			this.draw();
		});
	}

	/** Wanted or put away, and kept so. */
	setShown(on, { say = false } = {}) {
		this.shown = !!on;
		keepWanted(this.shown);
		this.stale = true;
		this.draw();
		if (say && !this.shown) {
			this.graph.hooks.onStatus?.('The map is put away. Canvas ▸ Show map, on the canvas’s '
				+ 'right-click menu, brings it back.', 'info');
		}
	}

	/** The part of the model's plane in view, in its own coordinates. */
	view() {
		const s = this.graph._size;
		const { x, y, k } = this.graph.camera;
		return { x0: -x / k, y0: -y / k, x1: (s.w - x) / k, y1: (s.h - y) / k };
	}

	draw() {
		const g = this.graph;
		const box = g.project ? g._extentNow() : null;
		// No size until the canvas has been laid out once, which can be after
		// the first drawing of the diagram has asked for the map.
		const size = box ? mapSize(g._size, (box.x1 - box.x0) / Math.max(1, box.y1 - box.y0)) : null;
		const view = size ? this.view() : null;
		// Only while there is somewhere to go: some of the drawing out of
		// view. A drag on the map goes on being drawn whatever it brings into
		// view, or the map would vanish under the pointer.
		const want = this.shown && !!size && (!!this.grab || !within(box, view));
		if (this.el.hidden === want) this.el.hidden = !want;
		if (!want) return;
		if (this.stale) {
			this.content = this.gather();
			this.stale = false;
		}
		const dpr = (typeof devicePixelRatio === 'number' && devicePixelRatio) || 1;
		if (this.size?.w !== size.w || this.size?.h !== size.h || this.size?.dpr !== dpr) {
			this.size = { ...size, dpr };
			this.canvas.width = Math.round(size.w * dpr);
			this.canvas.height = Math.round(size.h * dpr);
			this.canvas.style.width = `${size.w}px`;
			this.canvas.style.height = `${size.h}px`;
		}
		if (!this.grab) this.at = mapFrame(box, view, size);
		const { scale, ox, oy } = this.at;
		const ctx = this.canvas.getContext('2d');
		if (!ctx) return;
		ctx.setTransform(1, 0, 0, 1, 0, 0);
		ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
		// The model's own coordinates from here on: one pixel of the map is
		// 1 / scale of them.
		ctx.setTransform(scale * dpr, 0, 0, scale * dpr, ox * dpr, oy * dpr);
		const px = 1 / scale;
		const c = this.content;

		ctx.setLineDash([]);
		for (const sh of c.shapes) {
			ctx.strokeStyle = c.ink.shape;
			ctx.lineWidth = px;
			ctx.strokeRect(sh.x0, sh.y0, sh.x1 - sh.x0, sh.y1 - sh.y0);
		}
		for (const f of c.frames) {
			const ink = f.color ?? c.ink.group;
			ctx.globalAlpha = 0.1;
			ctx.fillStyle = ink;
			ctx.fillRect(f.x, f.y, f.w, f.h);
			ctx.globalAlpha = 1;
			ctx.strokeStyle = ink;
			ctx.lineWidth = px;
			ctx.setLineDash([3 * px, 2 * px]);
			ctx.strokeRect(f.x, f.y, f.w, f.h);
		}
		ctx.setLineDash([]);
		ctx.strokeStyle = c.ink.line;
		ctx.lineWidth = px;
		for (const p of c.lines) ctx.stroke(p);
		for (const n of c.nodes) {
			ctx.fillStyle = n.color ?? c.ink.fill.get(n.kind) ?? c.ink.node;
			ctx.fillRect(n.x, n.y, n.w, n.h);
			ctx.strokeStyle = n.kind === 'system' || n.kind === 'group' ? c.ink.system : c.ink.stroke;
			ctx.lineWidth = px;
			ctx.strokeRect(n.x, n.y, n.w, n.h);
		}

		// Where the view is: never smaller than a few pixels, so that it can
		// be found and taken hold of when it is zoomed far in.
		const min = 6 * px;
		const vw = Math.max(min, view.x1 - view.x0);
		const vh = Math.max(min, view.y1 - view.y0);
		const vx = (view.x0 + view.x1) / 2 - vw / 2;
		const vy = (view.y0 + view.y1) / 2 - vh / 2;
		ctx.globalAlpha = 0.14;
		ctx.fillStyle = c.ink.view;
		ctx.fillRect(vx, vy, vw, vh);
		ctx.globalAlpha = 1;
		ctx.strokeStyle = c.ink.view;
		ctx.lineWidth = 1.5 * px;
		ctx.strokeRect(vx, vy, vw, vh);
	}

	/**
	 * What the map draws, from the diagram as it was last drawn: the blocks
	 * and sub-systems, the groups' areas, the shapes' outlines and the lines'
	 * paths, in the colours the diagram has them in.
	 */
	gather() {
		const g = this.graph;
		const nodes = g._nodes().filter((n) => Number.isFinite(n.x) && Number.isFinite(n.y));
		const frames = [...(g._frames?.values() ?? [])].map((f) => ({
			x: f.x, y: f.y, w: f.w, h: f.h, color: f.decl?.color ? this.usable(f.decl.color, null) : null,
		}));
		const shapes = (g._shapes ?? []).map((sh) => ({
			x0: Math.min(sh.x, sh.x + sh.w), y0: Math.min(sh.y, sh.y + sh.h),
			x1: Math.max(sh.x, sh.x + sh.w), y1: Math.max(sh.y, sh.y + sh.h),
		}));
		const lines = [];
		if (typeof Path2D !== 'undefined') {
			for (const line of g._lines ?? []) {
				const geo = g._geo?.get(line.name);
				if (geo?.d) lines.push(new Path2D(geo.d));
			}
		}
		return {
			nodes: nodes.map((n) => ({
				kind: n.kind, x: n.x, y: n.y, w: n.w, h: n.h,
				color: n.block?.color ? this.usable(n.block.color, null) : null,
			})),
			frames,
			shapes,
			lines,
			ink: this.inks(nodes),
		};
	}

	/**
	 * The diagram's own colours, read off what is drawn so that the theme and
	 * each kind's fill are the diagram's: one block of each kind is asked.
	 */
	inks(nodes) {
		const g = this.graph;
		const root = getComputedStyle(g.root);
		const token = (name, fallback) => this.usable(root.getPropertyValue(name).trim(), fallback);
		const muted = token('--text-muted', '#86847c');
		const fill = new Map();
		let stroke = 'rgba(0, 0, 0, 0.3)';
		let group = muted;
		// Asked of a stand-in drawn for the purpose rather than of the
		// blocks themselves: most of those are out of the document while
		// they are out of view (see `_cull` in ./graph.js), and what is out
		// of it has no style to ask. Empty, so it draws nothing.
		const NS = 'http://www.w3.org/2000/svg';
		const probe = document.createElementNS(NS, 'g');
		const body = document.createElementNS(NS, 'path');
		probe.append(body);
		g.overlay.append(probe);
		try {
			body.setAttribute('class', 'gnode-body');
			for (const kind of new Set(nodes.map((n) => n.kind))) {
				probe.setAttribute('class', `gnode gnode-${kind}`);
				const cs = getComputedStyle(body);
				const own = this.usable(cs.fill, null);
				if (own) fill.set(kind, own);
				if (kind !== 'system' && kind !== 'group') stroke = this.usable(cs.stroke, stroke);
			}
			probe.setAttribute('class', 'ggroup');
			body.setAttribute('class', 'ggroup-body');
			group = this.usable(getComputedStyle(body).stroke, muted);
		} finally {
			probe.remove();
		}
		return {
			fill,
			node: token('--node-fill', '#ffffff'),
			stroke,
			system: token('--text-secondary', '#52514e'),
			line: token('--edge', 'rgba(0, 0, 0, 0.45)'),
			group,
			shape: token('--border', 'rgba(0, 0, 0, 0.12)'),
			view: token('--accent', '#2a78d6'),
		};
	}

	/**
	 * A colour as the canvas will take it, or `fallback`. A canvas keeps the
	 * colour it had when given one it cannot read -- a theme's newer colour
	 * functions among them -- and the next block would quietly be drawn in
	 * the last one's.
	 */
	usable(value, fallback) {
		const v = String(value ?? '').trim();
		if (!v || v === 'none' || v === 'transparent' || /^rgba\(.*,\s*0\)$/.test(v)) return fallback;
		this.probe ??= document.createElement('canvas').getContext('2d');
		if (!this.probe) return v;
		this.probe.fillStyle = '#010203';
		this.probe.fillStyle = v;
		return this.probe.fillStyle === '#010203' && v.toLowerCase() !== '#010203' ? fallback : v;
	}

	/** The model point under a pointer on the map. */
	pointAt(ev) {
		const r = this.canvas.getBoundingClientRect();
		const { scale, ox, oy } = this.at;
		return { x: (ev.clientX - r.left - ox) / scale, y: (ev.clientY - r.top - oy) / scale };
	}

	/** Puts the middle of the view at `p`, less where the view was taken hold of. */
	centreAt(p) {
		const g = this.graph;
		const s = g._size;
		const { k } = g.camera;
		g.camera.x = s.w / 2 - (p.x - this.grab.dx) * k;
		g.camera.y = s.h / 2 - (p.y - this.grab.dy) * k;
		g._applyView();
	}

	wire() {
		const c = this.canvas;
		c.addEventListener('pointerdown', (ev) => {
			if (ev.button !== 0 || !this.at || !this.graph.project) return;
			ev.preventDefault();
			const p = this.pointAt(ev);
			const v = this.view();
			// Taken hold of inside the view's mark, the view moves with the
			// pointer from where it was held; anywhere else, it goes there.
			const held = p.x >= v.x0 && p.x <= v.x1 && p.y >= v.y0 && p.y <= v.y1;
			this.grab = held
				? { dx: p.x - (v.x0 + v.x1) / 2, dy: p.y - (v.y0 + v.y1) / 2 }
				: { dx: 0, dy: 0 };
			c.setPointerCapture?.(ev.pointerId);
			this.el.classList.add('is-dragging');
			this.centreAt(p);
		});
		c.addEventListener('pointermove', (ev) => {
			if (!this.grab) return;
			this.centreAt(this.pointAt(ev));
		});
		const done = () => {
			if (!this.grab) return;
			this.grab = null;
			this.el.classList.remove('is-dragging');
			this.schedule();
		};
		c.addEventListener('pointerup', done);
		c.addEventListener('pointercancel', done);
		c.addEventListener('lostpointercapture', done);
		// The wheel zooms the diagram about the middle of the view, which is
		// the mark on the map -- and goes no further: the tab around the
		// canvas zooms about the pointer, which here is over the map.
		this.el.addEventListener('wheel', (ev) => {
			ev.preventDefault();
			ev.stopPropagation();
			if (!this.graph.project) return;
			this.graph.zoomBy(Math.exp(-wheelPixels(ev.deltaY, ev.deltaMode, this.size?.h ?? 140) * 0.0015));
		}, { passive: false });
		this.el.addEventListener('contextmenu', (ev) => ev.preventDefault());
	}
}
