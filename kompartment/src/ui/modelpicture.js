/**
 * A model as a small picture: the boxes and the lines of its top level, a few
 * pixels each, in the shapes and the colours the diagram has them in.
 *
 * Drawn from the model as it is and not from a file beside it, so that there is
 * no picture to go out of date and none to load. Names are left out: at a
 * quarter of their size they would be grey smears, and what a small picture is
 * for is telling one model from the next.
 */

import * as ed from '../domain/edit.js';
import { systemOf } from '../domain/systems.js';
import { shapePath } from './shapes.js';
import { svg } from './parts.js';

/** How far a line that leaves the model, or comes in from outside it, is drawn. */
const STUB = 46;

/** The least a picture shows, so that a model of one box is a box and not a wall. */
const LEAST = { w: 460, h: 230 };

const middle = (b) => ({ x: b.x + b.w / 2, y: b.y + b.h / 2 });

/** Where the line from the middle of a box towards a point leaves the box. */
function edgeOf(b, to) {
	const c = middle(b);
	const dx = to.x - c.x;
	const dy = to.y - c.y;
	const k = Math.min(dx ? b.w / 2 / Math.abs(dx) : Infinity, dy ? b.h / 2 / Math.abs(dy) : Infinity, 1);
	return { x: c.x + dx * k, y: c.y + dy * k };
}

/**
 * What the picture of a model is drawn from, in the model's own coordinates.
 *
 * The blocks of the kinds its view shows, as the diagram has them; a line for
 * what flows, once between two boxes however many transfers there are; and one
 * for what reads what, where the model has all of those shown.
 *
 * @param {object} raw  a model; it is left as it is
 * @returns {{boxes: object[], lines: Array<{link: boolean, x1: number, y1: number, x2: number, y2: number}>,
 *   frame: {x: number, y: number, w: number, h: number}}|null} null for a model
 *   with nothing on its top level
 */
export function pictureOf(raw) {
	const p = ed.migrateKeys(structuredClone(raw));
	ed.autoLayout(p);
	const v = ed.view(p);
	const boxes = [];
	const put = (name, kind, shape, color) => {
		const at = ed.getPosition(p, name);
		if (at) boxes.push({ name, kind, shape, color: color || null, x: at.x, y: at.y, ...ed.blockSize(p, name, kind) });
	};
	for (const [many, kind, flag] of ed.DRAWN_KINDS) {
		if (flag && !v[flag]) continue;
		for (const b of p[many] ?? []) if (!systemOf(b)) put(b.name, kind, b.shape ?? ed.defaultShapeFor(kind), b.color);
	}
	for (const path of ed.childSystems(p, '')) put(path, 'system', 'rounded', ed.systemColor(p, path));
	if (!boxes.length) return null;

	const byName = new Map(boxes.map((b) => [b.name, b]));
	// What is in a sub-system is drawn as the sub-system.
	const boxFor = (name) => (name == null ? null : byName.get(name) ?? byName.get(String(name).split('.')[0]) ?? null);
	const lines = [];
	const drawn = new Set();
	const line = (link, from, to, key) => {
		if (!drawn.has(key)) lines.push({ link, x1: from.x, y1: from.y, x2: to.x, y2: to.y });
		drawn.add(key);
	};
	// Where a transfer that something is read by, or that reads something, is.
	const onLine = new Map();
	for (const t of p.transfers ?? []) {
		const a = boxFor(t.from);
		const b = boxFor(t.to);
		if (a && b) {
			if (a === b) continue;
			const from = edgeOf(a, middle(b));
			const to = edgeOf(b, middle(a));
			line(false, from, to, `${a.name}>${b.name}`);
			onLine.set(t.name, { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2, w: 0, h: 0 });
		} else if (a && t.to == null && v.show_sinks) {
			line(false, { x: a.x + a.w, y: middle(a).y }, { x: a.x + a.w + STUB, y: middle(a).y }, `${a.name}>`);
		} else if (b && t.from == null && v.show_sources) {
			line(false, { x: b.x - STUB, y: middle(b).y }, { x: b.x, y: middle(b).y }, `>${b.name}`);
		}
	}
	for (const s of p.inflows ?? []) {
		const b = boxFor(s.to);
		if (b && v.show_sources) line(false, { x: b.x - STUB, y: middle(b).y }, { x: b.x, y: middle(b).y }, `>${b.name}`);
	}
	if (ed.influenceMode(p) === 'all') {
		for (const { from, to } of ed.influences(p)) {
			const a = boxFor(from) ?? onLine.get(from);
			const b = boxFor(to) ?? onLine.get(to);
			if (a && b && a !== b) line(true, edgeOf(a, middle(b)), edgeOf(b, middle(a)), `${from}~${to}`);
		}
	}

	const xs = [...boxes.flatMap((b) => [b.x, b.x + b.w]), ...lines.flatMap((l) => [l.x1, l.x2])];
	const ys = [...boxes.flatMap((b) => [b.y, b.y + b.h]), ...lines.flatMap((l) => [l.y1, l.y2])];
	const x0 = Math.min(...xs);
	const y0 = Math.min(...ys);
	const w = Math.max(LEAST.w, Math.max(...xs) - x0);
	const h = Math.max(LEAST.h, Math.max(...ys) - y0);
	return {
		boxes,
		lines,
		frame: {
			x: (x0 + Math.max(...xs) - w) / 2, y: (y0 + Math.max(...ys) - h) / 2, w, h,
		},
	};
}

/** An arrow's head at the end of a line, in the model's coordinates. */
function head({ x1, y1, x2, y2 }, size) {
	const long = Math.hypot(x2 - x1, y2 - y1) || 1;
	const ux = (x2 - x1) / long;
	const uy = (y2 - y1) / long;
	const back = { x: x2 - ux * size, y: y2 - uy * size };
	const wide = size * 0.45;
	return `M ${x2} ${y2} L ${back.x - uy * wide} ${back.y + ux * wide} L ${back.x + uy * wide} ${back.y - ux * wide} Z`;
}

/**
 * The picture, to be given its size by the stylesheet (`.model-pic`). It is
 * told to nobody who cannot see it: what the model is stands beside it.
 *
 * @param {object} raw
 * @returns {SVGElement|null}
 */
export function modelPicture(raw) {
	const pic = pictureOf(raw);
	if (!pic) return null;
	const { x, y, w, h } = pic.frame;
	const edge = Math.max(w, h * 1.8) * 0.05;
	const out = svg('svg', {
		class: 'model-pic', viewBox: `${x - edge} ${y - edge} ${w + 2 * edge} ${h + 2 * edge}`,
		preserveAspectRatio: 'xMidYMid meet', 'aria-hidden': 'true', focusable: 'false',
	});
	const arrow = Math.max(w, h * 1.8) * 0.022;
	for (const l of pic.lines) {
		out.append(svg('path', { class: `pic-line${l.link ? ' is-link' : ''}`, d: `M ${l.x1} ${l.y1} L ${l.x2} ${l.y2}` }));
		if (!l.link) out.append(svg('path', { class: 'pic-head', d: head(l, arrow) }));
	}
	for (const b of pic.boxes) {
		const body = svg('path', { class: 'gnode-body', d: shapePath(b.shape, b.w, b.h) });
		// Set as a property, which takes a colour or nothing: it is out of a file.
		if (b.color) body.style.setProperty('fill', b.color);
		const g = svg('g', { class: `gnode gnode-${b.kind}`, transform: `translate(${b.x} ${b.y})` });
		g.append(body);
		out.append(g);
	}
	return out;
}
