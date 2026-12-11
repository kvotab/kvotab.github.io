/**
 * Where a scene is looked at from, for a picture in three dimensions, and
 * what that makes of a point of it.
 *
 * A flat picture is one of three views (./scenegeom.js): the plan, and the
 * scene from the south and from the east. Here the place it is seen from is
 * free -- **a bearing**, the way round from the south towards the east, and
 * **an elevation**, the way up from level -- and the three views are three of
 * its places: the plan is from straight above, the other two from level at
 * the south and at the east.
 *
 * **Seen from far away, not from a point**: lines that are parallel in the
 * scene are parallel on the picture, as on a drawing. So one length is one
 * size wherever it stands, a scale bar means what it says for anything that
 * lies across the picture, and a picture from one of the three places is the
 * flat view itself.
 *
 * Pure: numbers in, numbers out. No page is needed and nothing is drawn.
 */

/** Where a picture is seen from where nothing says: a little east of south, and above. */
export const HOME = [30, 30];

/** How close and how far a viewer can go, as times the fitted size. */
export const ZOOM_LEAST = 0.05;
export const ZOOM_MOST = 400;

/** What a face square to the light is drawn at, and one turned away from it. */
export const LIGHT_FULL = 1;
export const LIGHT_LEAST = 0.7;

const rad = (deg) => (deg * Math.PI) / 180;

/**
 * The three directions of a picture, in the scene's east, north and up:
 * across it to the right, up it, and out of it towards the viewer.
 *
 * @param {number} bearing  degrees round from the south towards the east:
 *   0 seen from the south, 90 from the east, 180 from the north
 * @param {number} elevation  degrees up from level: 90 from straight above
 */
export function basisOf(bearing, elevation) {
	const b = rad(bearing);
	const e = rad(elevation);
	const cb = Math.cos(b);
	const sb = Math.sin(b);
	const ce = Math.cos(e);
	const se = Math.sin(e);
	return {
		right: [cb, sb, 0],
		up: [-sb * se, cb * se, ce],
		toward: [sb * ce, -cb * ce, se],
	};
}

/** A bearing brought within a turn, and an elevation between straight below and straight above. */
export function lookFrom(bearing, elevation) {
	let b = Number.isFinite(bearing) ? bearing % 360 : HOME[0];
	if (b < 0) b += 360;
	const e = Number.isFinite(elevation) ? Math.min(90, Math.max(-90, elevation)) : HOME[1];
	return [b === 0 ? 0 : b, e === 0 ? 0 : e];
}

/**
 * The direction the light comes from, in the scene's axes: over the viewer's
 * left shoulder, and so fixed on the picture however the scene is turned.
 */
export function lightOf(basis) {
	const w = [-0.35, 0.55, 0.76];
	const len = Math.hypot(w[0], w[1], w[2]);
	return [0, 1, 2].map((k) => (w[0] * basis.right[k] + w[1] * basis.up[k] + w[2] * basis.toward[k]) / len);
}

/** How brightly a face is drawn that looks in the direction `normal`, lit from `light`: 1 for full. */
export function shadeOf(normal, light) {
	const d = normal[0] * light[0] + normal[1] * light[1] + normal[2] * light[2];
	return LIGHT_LEAST + (LIGHT_FULL - LIGHT_LEAST) * Math.max(0, d);
}

/**
 * How much of the picture a box about the scene's middle fills, seen from a
 * place: half its width across and half its height up, in metres.
 *
 * @param {number[]} half  half the box's size east, north and up
 */
export function extentOf(half, basis) {
	const along = (d) => Math.abs(d[0]) * half[0] + Math.abs(d[1]) * half[1] + Math.abs(d[2]) * half[2];
	return [along(basis.right), along(basis.up)];
}

/**
 * A picture's camera: the scale, the matrix a graphics card is given, and
 * where a point of the scene falls on the picture.
 *
 * The scene is fitted whole as it is seen from `fitted` -- the place the
 * picture was opened at, or was last fitted from -- and that scale is kept
 * as it is turned, so that turning it does not make it swell and shrink.
 * `zoom` and `pan` are the viewer's own: so many times closer, and so many
 * metres across and up the picture off the scene's middle.
 *
 * @param {object} look  `{bearing, elevation, zoom, pan, fitted}`
 * @param {object} mesh  `sceneMesh` in ./scenemesh.js: its `half` and `radius`
 * @param {number} w  the picture's width, in pixels
 * @param {number} h
 * @param {{head?: number, foot?: number, pad?: number}} [room]  what is kept
 *   clear above and below the scene, and round it
 * @returns {object} `{s, basis, light, matrix, project, ox, oy, w, h}`:
 *   `project(p)` gives `[x, y, depth]` for a point in metres from the mesh's
 *   origin -- pixels from the picture's top left, and metres towards the
 *   viewer; `matrix` does the same on a graphics card, sixteen numbers by
 *   columns
 */
export function cameraOf(look, mesh, w, h, { head = 0, foot = 0, pad = 12, stretch = 1 } = {}) {
	const [bearing, elevation] = lookFrom(look?.bearing, look?.elevation);
	const basis = basisOf(bearing, elevation);
	const fitted = basisOf(...lookFrom(look?.fitted?.[0] ?? bearing, look?.fitted?.[1] ?? elevation));
	const zoom = Math.min(ZOOM_MOST, Math.max(ZOOM_LEAST, look?.zoom > 0 ? look.zoom : 1));
	const pan = look?.pan ?? [0, 0];
	const roomW = Math.max(10, w - 2 * pad);
	const roomH = Math.max(10, h - head - foot - 2 * pad);
	// Heights drawn `stretch` times as long as lengths across, by the
	// picture rather than the solids: their places, their cuts and the light
	// on them are of the scene as it is (see `stretchedPicture` in ./scenegeom.js).
	const k = stretch > 0 ? stretch : 1;
	const half = k === 1 ? mesh.half : [mesh.half[0], mesh.half[1], mesh.half[2] * k];
	const [across, up] = extentOf(half, fitted);
	const s = Math.min(roomW / Math.max(2 * across, 1e-9), roomH / Math.max(2 * up, 1e-9)) * zoom;
	const ox = w / 2;
	const oy = head + pad + roomH / 2;
	const stretched = (v) => (k === 1 ? v : [v[0], v[1], v[2] * k]);
	const right = stretched(basis.right);
	const upward = stretched(basis.up);
	const toward = stretched(basis.toward);
	const deep = Math.max(k === 1 ? mesh.radius : Math.hypot(half[0], half[1], half[2]), 1e-9) * 1.05;
	const project = (p) => [
		ox + (p[0] * right[0] + p[1] * right[1] + p[2] * right[2] - pan[0]) * s,
		oy - (p[0] * upward[0] + p[1] * upward[1] + p[2] * upward[2] - pan[1]) * s,
		p[0] * toward[0] + p[1] * toward[1] + p[2] * toward[2],
	];
	// The same, for a card: across and up to between -1 and 1 of the picture,
	// and the depth to between -1, the nearest, and 1.
	const kx = (2 * s) / w;
	const ky = (2 * s) / h;
	const matrix = new Float32Array([
		kx * right[0], ky * upward[0], -toward[0] / deep, 0,
		kx * right[1], ky * upward[1], -toward[1] / deep, 0,
		kx * right[2], ky * upward[2], -toward[2] / deep, 0,
		-kx * pan[0], 1 - (2 * oy) / h - ky * pan[1], 0, 1,
	]);
	return {
		s, basis, light: lightOf(basis), matrix, project, ox, oy, w, h, bearing, elevation, zoom, pan: [pan[0], pan[1]],
	};
}

/**
 * A look turned by a drag: so many pixels to the right and down. Dragging
 * the scene to the right turns its near side to the right, and dragging it
 * down tips its top towards the viewer.
 */
export function turned(look, dx, dy, rate = 0.4) {
	const [bearing, elevation] = lookFrom((look.bearing ?? HOME[0]) - dx * rate, (look.elevation ?? HOME[1]) + dy * rate);
	return { ...look, bearing, elevation };
}

/**
 * A look brought closer or taken further by a factor, with the point of the
 * picture under the pointer kept under it.
 *
 * @param {object} cam  the camera the look made (`cameraOf`)
 * @param {number} x  the pointer, in pixels of the picture
 * @param {number} y
 */
export function zoomedAbout(look, cam, x, y, factor) {
	const zoom = Math.min(ZOOM_MOST, Math.max(ZOOM_LEAST, cam.zoom * factor));
	const k = cam.zoom / zoom;
	// Where the pointer is on the picture's own plane, in metres.
	const X = (x - cam.ox) / cam.s + cam.pan[0];
	const Y = (cam.oy - y) / cam.s + cam.pan[1];
	return { ...look, zoom, pan: [X - (X - cam.pan[0]) * k, Y - (Y - cam.pan[1]) * k] };
}

/** A look moved across the picture by a drag of so many pixels. */
export function panned(look, cam, dx, dy) {
	return { ...look, pan: [cam.pan[0] - dx / cam.s, cam.pan[1] + dy / cam.s] };
}

/**
 * The axes a picture in three dimensions can be cut across, each with the
 * flat view (./scenegeom.js) that cuts the same way: at a level as the plan
 * does, at a distance north as the view from the south, at a distance east as
 * the one from the east.
 */
export const CUT_AXES = { z: 'plan', y: 'front', x: 'side' };

/**
 * The plane a picture in three dimensions is cut by, and the side of it that
 * is taken away: the side the picture is seen from to begin with, so that a
 * cut opens towards whoever looks at it.
 *
 * Where the picture is seen from along the plane -- from the south, of a cut
 * at a level -- the side is the flat views' own: what is above a level, south
 * of a distance north, east of a distance east.
 *
 * @param {'x'|'y'|'z'} across  the axis the plane is across
 * @param {number} at  where along it, in the scene's metres
 * @param {number[]} from  the bearing and the elevation the picture opens at
 * @returns {{axis: number, at: number, away: number}} `away` is 1 where what
 *   lies beyond `at` along the axis is taken away, and -1 where what lies
 *   short of it is
 */
export function cutPlane(across, at, from = HOME) {
	const axis = { x: 0, y: 1, z: 2 }[across] ?? 2;
	const { toward } = basisOf(...lookFrom(from?.[0], from?.[1]));
	const side = toward[axis];
	const away = Math.abs(side) > 1e-6 ? Math.sign(side) : [1, -1, 1][axis];
	return { axis, at, away };
}

/**
 * Which way the scene's three axes point on a picture, for the mark that
 * says so: each as `[across, up, towards]` of a unit along it.
 */
export function axesOf(basis) {
	return [0, 1, 2].map((k) => [basis.right[k], basis.up[k], basis.toward[k]]);
}
