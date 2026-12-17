/**
 * A scene's picture in three dimensions, as a view holds one: the shapes as
 * solids, where they are looked at from, what is seen where, and the
 * gestures that turn it.
 *
 * The flat pictures of a scene are worked out and painted in the page
 * (../domain/scenegeom.js, ./scenepaint.js). This one is drawn by the
 * graphics card (./scene3d.js) from the scene's surfaces
 * (../domain/scenemesh.js) and copied onto the view's own canvas, and the
 * words and the foot are then painted over it by the flat pictures' routines.
 * Two views hold one each: a Scene part of an app (./sceneview.js), which
 * colours it by a run, and the scene's tab of the App designer
 * (./sceneeditor.js), where a shape is chosen on it.
 *
 * **What is seen where** is asked of the card: the scene drawn once more
 * with every shape in a colour that is its number, read back, and kept for as
 * long as the picture stands as it is. The shape under the pointer and the
 * places of the names are look-ups in that.
 *
 * **Where it is looked at from** is a *look*: `{bearing, elevation, zoom,
 * pan, fitted}` (../domain/scenecamera.js). The view owns it; the routines
 * here say what a drag, the wheel and a key make of one.
 */

import { sceneMesh } from '../domain/scenemesh.js';
import {
	HOME, cameraOf, axesOf, lookFrom, turned, panned, zoomedAbout,
} from '../domain/scenecamera.js';
import { renderer, rgbaOf, MARKED } from './scene3d.js';
import { placeWords } from './scenepaint.js';
import { wheelPixels } from './wheel.js';

/** What a view says in a picture's place where the browser cannot draw one at all. */
export const NO_SPACE = 'This browser cannot draw in three dimensions here: it offers no WebGL 2. The plan and the side views show the same scene.';

/**
 * And while the graphics card has taken its drawing surface back, as it does
 * when it is reset or short of memory: the browser says when it is returned,
 * and the picture is drawn again then.
 */
export const SPACE_AWAY = 'The graphics card has stopped drawing for a moment. The picture comes back when it starts again.';

/** Why a picture cannot be painted just now, in a sentence. */
export function spaceTrouble() {
	return renderer() ? SPACE_AWAY : NO_SPACE;
}

/** How far an arrow key turns a picture, in degrees, and how much a key zooms it. */
const KEY_TURN = 15;
const KEY_ZOOM = 1.25;

/** The look a picture opens with: seen from `from`, fitted, in the middle. */
export function lookAt(from) {
	const [bearing, elevation] = lookFrom(from?.[0] ?? HOME[0], from?.[1] ?? HOME[1]);
	return { bearing, elevation, zoom: 1, pan: [0, 0], fitted: [bearing, elevation] };
}

/** What a press on the picture begins: moving it across, or turning it. */
export function pressOf(ev) {
	return ev.button === 1 || ev.button === 2 || ev.shiftKey ? 'move' : 'turn';
}

/** The look a drag has made of the one it began with: so many pixels right and down. */
export function draggedLook(kind, look, camera, dx, dy) {
	return kind === 'move' ? panned(look, camera, dx, dy) : turned(look, dx, dy);
}

/**
 * The look a turn of the wheel makes, with what is under the pointer kept there.
 *
 * @param {DOMRect} box  the picture's, in the window's pixels
 * @param {number} [z]  the window's pixels to one of the picture's: more than
 *   one on a page drawn larger (`cssZoom` in ./canvasparts.js)
 */
export function wheeledLook(look, camera, ev, box, z = 1) {
	const x = Math.min(Math.max(ev.clientX - box.left, 0), box.width) / z;
	const y = Math.min(Math.max(ev.clientY - box.top, 0), box.height) / z;
	return zoomedAbout(look, camera, x, y, Math.exp(-wheelPixels(ev.deltaY, ev.deltaMode, box.height / z) * 0.0015));
}

/**
 * The look a key makes, or null for a key that is not the picture's: the
 * arrows turn it, plus and minus bring it closer and take it away, and Home
 * puts it back as it opened.
 *
 * @param {object} home  the look it opened with (`lookAt`)
 */
export function keyedLook(look, camera, ev, home) {
	if (ev.metaKey || ev.ctrlKey || ev.altKey) return null;
	const turn = { ArrowLeft: [KEY_TURN, 0], ArrowRight: [-KEY_TURN, 0], ArrowUp: [0, KEY_TURN], ArrowDown: [0, -KEY_TURN] }[ev.key];
	if (turn) {
		const [bearing, elevation] = lookFrom(look.bearing + turn[0], look.elevation + turn[1]);
		return { ...look, bearing, elevation };
	}
	if (ev.key === '+' || ev.key === '=') return zoomedAbout(look, camera, camera.ox, camera.oy, KEY_ZOOM);
	if (ev.key === '-' || ev.key === '_') return zoomedAbout(look, camera, camera.ox, camera.oy, 1 / KEY_ZOOM);
	if (ev.key === 'Home' || ev.key === '0') return { ...home, pan: [...home.pan], fitted: [...home.fitted] };
	return null;
}

/**
 * The look two fingers make: closer by as much as they have moved apart,
 * about the point they began round, and moved as far as their middle has.
 *
 * @param {number[][]} from  the two fingers as they were put down, in pixels of the picture
 * @param {number[][]} to  where they are now
 */
export function pinchedLook(look, camera, from, to) {
	const mid = (p) => [(p[0][0] + p[1][0]) / 2, (p[0][1] + p[1][1]) / 2];
	const apart = (p) => Math.hypot(p[1][0] - p[0][0], p[1][1] - p[0][1]);
	const [m0, m1] = [mid(from), mid(to)];
	const next = zoomedAbout(look, camera, m0[0], m0[1], apart(to) / Math.max(apart(from), 1));
	const s = camera.s * (next.zoom / camera.zoom);
	return { ...next, pan: [next.pan[0] - (m1[0] - m0[0]) / s, next.pan[1] + (m1[1] - m0[1]) / s] };
}

/** Where a look is from, in words: `from the south-east, 30° up`. */
export function lookText(look) {
	const points = ['south', 'south-east', 'east', 'north-east', 'north', 'north-west', 'west', 'south-west'];
	const [bearing, elevation] = lookFrom(look?.bearing, look?.elevation);
	if (elevation >= 89.5) return 'from above';
	if (elevation <= -89.5) return 'from below';
	const from = points[Math.round(bearing / 45) % 8];
	const up = Math.round(elevation);
	return `from the ${from}${up ? `, ${Math.abs(up)}° ${up > 0 ? 'up' : 'down'}` : ''}`;
}

/**
 * What of a picture each shape is seen in, for placing its words (`placeWords`
 * in ./scenepaint.js): the part of it that is in front, not cut away and
 * within the picture. Its words go there, about the middle of that where
 * they fit; a shape that is hidden has no part, and no words.
 *
 * @param {object} seen  `seenIn` in ./scene3d.js
 * @param {object[]} shapes  the scene's shapes, in the order they were drawn by
 */
export function seenParts(seen, shapes) {
	const regions = seen.regions(shapes.length);
	const list = [];
	for (let i = 0; i < shapes.length; i++) {
		const n = regions[i * 7 + 6];
		if (!n) continue;
		list.push({
			shape: shapes[i],
			box: [regions[i * 7], regions[i * 7 + 1], regions[i * 7 + 2] + 1, regions[i * 7 + 3] + 1],
			// The middle of what is seen of it: of the pixels themselves, each counted at its own middle.
			spot: [regions[i * 7 + 4] / n + 0.5, regions[i * 7 + 5] / n + 0.5],
			seen: (x, y) => seen.at(x, y) === i,
		});
	}
	// And which shape is seen at a point, asked once rather than of each.
	list.seenAt = (x, y) => {
		const i = seen.at(x, y);
		return i >= 0 && i < shapes.length && regions[i * 7 + 6] ? shapes[i].id : null;
	};
	return list;
}

/**
 * How much of a shape a picture draws, as the renderer is told it (`setShown`
 * in ./scene3d.js): nought for a shape left out (`look` 0), 255 for one solid
 * (null), and for one seen through by so many per cent, that much less --
 * never nought or 255, which say the other two.
 */
export function seenByte(look) {
	if (look === 0) return 0;
	if (!(look > 0)) return 255;
	return Math.min(254, Math.max(1, Math.round(255 * (1 - look / 100))));
}

export class SpacePicture {
	constructor() {
		this.shapes = null;
		this.said = '';
		this.mesh = null;
		this.looks = null;
		this.camera = null;
		this.drawn = null;
		this.seen = null;
		this.seenFor = '';
		this.tints = new Map();
		// How much of each shape is drawn, a byte a shape (`setShown` in ./scene3d.js), and which are not solid, in a word.
		this.shown = null;
		this.seenSaid = '';
	}

	/** Whether this browser can draw one at all. */
	static can() {
		return !!renderer();
	}

	/** Whether one can be drawn now: the browser can, and the card has not taken its surface back. */
	static drawing() {
		const r = renderer();
		return !!r && !r.lost && !r.gl.isContextLost();
	}

	/**
	 * The shapes the picture is of. They are made surfaces again only where
	 * they are other shapes: a scene read again from the same file is the
	 * same scene.
	 */
	of(shapes, { stretch = 1 } = {}) {
		// Its heights drawn so many times as long as its lengths across: by the camera, not the solids.
		this.stretch = stretch > 0 ? stretch : 1;
		if (shapes === this.shapes) return;
		const said = JSON.stringify(shapes ?? []);
		this.shapes = shapes ?? [];
		if (said === this.said && this.mesh) return;
		this.said = said;
		renderer()?.forget(this.mesh);
		this.mesh = sceneMesh(this.shapes);
		this.looks = new Uint8Array(Math.max(1, this.shapes.length) * 4);
		this.shown = new Uint8Array(Math.max(1, this.shapes.length));
		this.seen = null;
		this.seenFor = '';
	}

	/** The colours are read again: the theme has changed. */
	fresh() {
		this.tints = new Map();
	}

	/** The camera a look makes of a picture `w` by `h`, without drawing it. */
	cameraFor(look, w, h, room) {
		return this.mesh ? cameraOf(look, this.mesh, w, h, { ...room, stretch: this.stretch ?? 1 }) : null;
	}

	/**
	 * Paints the solids on a canvas.
	 *
	 * @param {object} ctx  the canvas's 2D context
	 * @param {number} w  the picture, in the units `ctx` draws in
	 * @param {number} h
	 * @param {object} how
	 * @param {object} how.look  where it is seen from
	 * @param {object|null} how.plane  `cutPlane` in ../domain/scenecamera.js
	 * @param {object} how.colours  `sceneColours` in ./scenepaint.js
	 * @param {(shape: object) => string} how.fill  the colour a shape is drawn in
	 * @param {Set<string>|null} [how.marked]  the ids of shapes drawn as chosen
	 * @param {Set<string>|null} [how.hidden]  the ids of shapes left out of the
	 *   picture: not drawn, not found under the pointer, given no words
	 * @param {Map<string, number>|null} [how.through]  shapes seen through, by
	 *   id: how much of what lies behind each shows through it, in per cent
	 * @param {number} [how.ratio]  device pixels a unit of `ctx`
	 * @param {number} [how.head]  what is kept clear above the scene, and below it
	 * @param {number} [how.foot]
	 * @returns {object|null} the camera it was drawn with; null where it
	 *   could not be drawn, which the view says in its place
	 */
	paint(ctx, w, h, {
		look, plane = null, colours, fill, marked = null, hidden = null, through = null, ratio = 1, head = 0, foot = 0,
	}) {
		const r = renderer();
		if (!r || !this.mesh) return null;
		const camera = cameraOf(look, this.mesh, w, h, { head, foot, stretch: this.stretch ?? 1 });
		const { looks, shapes, shown } = this;
		const said = [];
		for (let i = 0; i < shapes.length; i++) {
			shown[i] = seenByte(hidden?.has(shapes[i].id) ? 0 : through?.get(shapes[i].id) ?? null);
			if (shown[i] !== 255) said.push(`${i}:${shown[i]}`);
		}
		this.seenSaid = said.join(',');
		for (let i = 0; i < shapes.length; i++) {
			const css = fill(shapes[i]);
			let rgb = this.tints.get(css);
			if (!rgb) {
				rgb = rgbaOf(css).map((v) => Math.round(v * 255));
				this.tints.set(css, rgb);
			}
			looks[i * 4] = rgb[0];
			looks[i * 4 + 1] = rgb[1];
			looks[i * 4 + 2] = rgb[2];
			// The fourth: how deep the shape lies in the others, and whether it is marked.
			looks[i * 4 + 3] = this.mesh.levels[i] + (marked?.has(shapes[i].id) ? MARKED : 0);
		}
		const pic = {
			mesh: this.mesh, camera, looks, shown, plane, ratio,
			surface: rgbaOf(colours.surface, [1, 1, 1, 1]), line: rgbaOf(colours.line, [0, 0, 0, 0.22]), select: rgbaOf(colours.select, [0.16, 0.47, 0.84, 1]),
		};
		const got = r.draw(pic);
		if (!got) return null;
		ctx.drawImage(got.canvas, got.x, got.y, got.w, got.h, 0, 0, w, h);
		// The room between the head and the foot is the picture's: one turned or
		// brought close runs past it, and is not drawn over its own key and scale
		// bar -- the head and the foot are the ground again, and so are painted
		// whole every time, as the rest of the picture is.
		ctx.fillStyle = colours.surface;
		if (head > 0) ctx.fillRect(0, 0, w, head);
		if (foot > 0) ctx.fillRect(0, h - foot, w, foot);
		this.camera = camera;
		this.drawn = pic;
		return camera;
	}

	/** What the picture last painted is of, in a word: whether what is seen where has to be read again. */
	standing() {
		const p = this.drawn;
		if (!p) return '';
		return `${p.camera.w}x${p.camera.h}|${Array.from(p.camera.matrix).join(',')}|${p.plane ? `${p.plane.axis},${p.plane.at},${p.plane.away}` : ''}|${this.said.length}`
			+ `|${this.seenSaid}`;
	}

	/** Which shape is seen at each point of the picture last painted: read off the card once, and kept. */
	seeing() {
		const now = this.standing();
		if (!now) return null;
		if (this.seen && this.seenFor === now) return this.seen;
		this.seen = renderer()?.idsOf(this.drawn) ?? null;
		this.seenFor = this.seen ? now : '';
		return this.seen;
	}

	/** The shape seen at a point of the picture last painted, or null. */
	shapeAt(x, y) {
		const i = this.seeing()?.at(x, y) ?? -1;
		return i >= 0 ? this.shapes[i] ?? null : null;
	}

	/**
	 * What the picture last painted shows of each shape, as a flat picture
	 * says it (`seenOnPicture` in ./scenepaint.js): for placing words on the
	 * shapes, and arrows between them. Empty where nothing could be read.
	 */
	parts() {
		const seen = this.seeing();
		if (!seen || !this.camera) return [];
		return seenParts(seen, this.shapes);
	}

	/**
	 * Where each shape's words go on the picture last painted: where the
	 * shape is seen, as on a flat picture (`placeWords` in ./scenepaint.js).
	 *
	 * @param {(box: number[]) => boolean} [avoid]  as `placeWords` takes it
	 * @param {number[]} [room]  the picture's room, for names put beside their shapes
	 * @returns {Map<string, {x: number, y: number, lines: number}>}
	 */
	places(ctx, wordsOf, font, avoid = null, room = null) {
		const parts = this.parts();
		if (!parts.length) return new Map();
		return placeWords(ctx, parts, wordsOf, font, avoid, room);
	}

	/** Which way east, north and up point on the picture last painted, for its foot. */
	axes() {
		return this.camera ? axesOf(this.camera.basis) : null;
	}

	destroy() {
		renderer()?.forget(this.mesh);
		this.mesh = null;
		this.seen = null;
	}
}
