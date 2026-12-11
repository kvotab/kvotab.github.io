/**
 * The geometry of a scene: what each shape of one is as a solid, and what a
 * picture of it shows -- its outline seen from outside, or where a plane cuts
 * it.
 *
 * A scene (./scenes.js) places forms in space, in metres: `x` east, `y` north,
 * `z` up. A picture is flat, so a picture is a **view** of the scene: from
 * above (the plan), or from the side along one of the two horizontal axes.
 * Either the shapes are drawn as they are seen from outside, the nearer over
 * the farther, or the view is **cut** at a level or a distance, and only what
 * the plane passes through is drawn, as the section it makes. A cut is how
 * barriers inside each other are read: the waste, in the concrete, in the
 * clay, in the rock.
 *
 * Everything here is exact for the forms there are, not a rendering of a
 * mesh: a section of a cylinder beside its axis is the rectangle of its chord,
 * a section across it is its circle, and one at an angle the part of the
 * ellipse that lies within its length. A circle is written as a polygon of
 * `CIRCLE_SIDES` sides, which is the one approximation.
 *
 * Pure: numbers in, numbers out. No page is needed and nothing is drawn.
 */

/** How many sides a circle is written with. */
export const CIRCLE_SIDES = 72;

/**
 * The views: which of the scene's axes run across and up the picture, and
 * which runs into it. `near` is the sign of the depth axis towards the
 * viewer: seen from above the higher is the nearer, and the two side views
 * look north and west, so that east and north are to the right.
 */
export const VIEWS = {
	plan: {
		name: 'Plan', across: 'x', up: 'y', into: 'z', near: 1,
		eh: [1, 0], ed: null,
	},
	front: {
		name: 'From the south', across: 'x', up: 'z', into: 'y', near: -1,
		eh: [1, 0], ed: [0, 1],
	},
	side: {
		name: 'From the east', across: 'y', up: 'z', into: 'x', near: 1,
		eh: [0, 1], ed: [1, 0],
	},
};

const rad = (deg) => (deg * Math.PI) / 180;

/** A circle of radius `r` about the origin of a plane, as a polygon. */
export function circle(r, sides = CIRCLE_SIDES) {
	const out = [];
	for (let i = 0; i < sides; i++) {
		const a = (2 * Math.PI * i) / sides;
		out.push([r * Math.cos(a), r * Math.sin(a)]);
	}
	return out;
}

/** A polygon's area, signed: positive when its points go anticlockwise. */
export function signedArea(ring) {
	let a = 0;
	for (let i = 0, n = ring.length; i < n; i++) {
		const p = ring[i];
		const q = ring[(i + 1) % n];
		a += p[0] * q[1] - q[0] * p[1];
	}
	return a / 2;
}

/** The area a set of rings encloses, filled by the even-odd rule where one is inside another. */
export function areaOf(rings) {
	// Every ring here is either apart from the others or wholly inside one
	// (a ring's bore, the two strips of a cut pipe): a ring inside an odd
	// number of others is a hole. Inside is asked of a ring's middle, not of
	// one of its corners: the strip a level cuts of a lying pipe's bore is as
	// long as the pipe's own, and its corners are on the pipe's ends. And of
	// the larger rings only, a bore's middle being its ring's middle too.
	const areas = rings.map((ring) => Math.abs(signedArea(ring)));
	let total = 0;
	rings.forEach((ring, i) => {
		const mid = middleOf(ring);
		const inside = rings.filter((other, j) => j !== i && mid && areas[j] > areas[i] && pointInRing(mid, other)).length;
		total += inside % 2 ? -areas[i] : areas[i];
	});
	return total;
}

/** The mean of a ring's points: inside it, for the convex rings a bore or a strip is. */
function middleOf(ring) {
	if (!ring.length) return null;
	let x = 0;
	let y = 0;
	for (const p of ring) { x += p[0]; y += p[1]; }
	return [x / ring.length, y / ring.length];
}

/** Whether a point is inside one ring. */
function pointInRing(p, ring) {
	let inside = false;
	for (let i = 0, n = ring.length, j = n - 1; i < n; j = i++) {
		const a = ring[i];
		const b = ring[j];
		if ((a[1] > p[1]) !== (b[1] > p[1])
			&& p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0]) inside = !inside;
	}
	return inside;
}

/** Whether a point of the picture is on a drawn outline: inside an odd number of its rings. */
export function pointInRings(p, rings) {
	let n = 0;
	for (const ring of rings) if (pointInRing(p, ring)) n++;
	return n % 2 === 1;
}

/** Twice the area of the triangle `o`, `a`, `b`: positive where it goes anticlockwise. */
export function cross2(o, a, b) {
	return (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
}

/**
 * Where a ring crosses itself: the level of each crossing of two of its
 * edges that are not neighbours, or none for a ring that does not.
 */
export function crossingsOf(ring) {
	const n = ring.length;
	const out = [];
	for (let i = 0; i < n; i++) {
		const a = ring[i];
		const b = ring[(i + 1) % n];
		for (let j = i + 2; j < n; j++) {
			if (i === 0 && j === n - 1) continue;
			const c = ring[j];
			const d = ring[(j + 1) % n];
			const d1 = cross2(c, d, a);
			const d2 = cross2(c, d, b);
			const d3 = cross2(a, b, c);
			const d4 = cross2(a, b, d);
			if (!((d1 > 0) !== (d2 > 0) && (d3 > 0) !== (d4 > 0)) || d1 === d2) continue;
			const t = d1 / (d1 - d2);
			out.push(a[1] + t * (b[1] - a[1]));
		}
	}
	return out;
}

/**
 * The inside of a set of rings as triangles, by the even-odd rule: `[[a, b,
 * c], …]`, each a triangle of three points.
 *
 * In bands between the levels of the rings' points: within a band the edges
 * that cross it, from left to right, and what lies between the first and the
 * second, the third and the fourth. Rings that touch along an edge, a ring
 * inside another and several apart are all the same to it, which an
 * ear-cutter is not; it makes points of its own along the edges, which is why
 * the ends of a solid are not made this way (./scenemesh.js).
 *
 * @param {number[][][]} rings
 * @param {number[]} [more]  levels to cut the bands at besides: those where
 *   a ring crosses itself (`crossingsOf`), so that no two edges cross within
 *   a band
 */
export function fillOf(rings, more = []) {
	const levels = [];
	for (const y of more) levels.push(y);
	const edges = [];
	for (const ring of rings) {
		for (let i = 0, n = ring.length; i < n; i++) {
			const p = ring[i];
			const q = ring[(i + 1) % n];
			levels.push(p[1]);
			if (p[1] !== q[1]) edges.push(p[1] < q[1] ? [p, q] : [q, p]);
		}
	}
	levels.sort((a, b) => a - b);
	const out = [];
	const across = (e, y) => (y === e[0][1] ? e[0][0] : y === e[1][1] ? e[1][0]
		: e[0][0] + ((y - e[0][1]) / (e[1][1] - e[0][1])) * (e[1][0] - e[0][0]));
	for (let k = 0; k + 1 < levels.length; k++) {
		const y0 = levels[k];
		const y1 = levels[k + 1];
		if (!(y1 > y0)) continue;
		const row = [];
		for (const e of edges) {
			if (e[0][1] <= y0 && e[1][1] >= y1) row.push([across(e, y0), across(e, y1)]);
		}
		row.sort((a, b) => (a[0] + a[1]) - (b[0] + b[1]));
		for (let i = 0; i + 1 < row.length; i += 2) {
			const [l0, l1] = row[i];
			const [r0, r1] = row[i + 1];
			if (r0 > l0) out.push([[l0, y0], [r0, y0], [r1, y1]]);
			if (r1 > l1) out.push([[l0, y0], [r1, y1], [l1, y1]]);
		}
	}
	return out;
}

/**
 * The area of a figure drawn as one line, as a picture fills it: by the
 * even-odd rule, which for a line that crosses itself is not what its signed
 * area comes to -- a bow of two equal halves has none.
 */
export function drawnArea(ring) {
	const levels = crossingsOf(ring);
	if (!levels.length) return Math.abs(signedArea(ring));
	let area = 0;
	for (const [a, b, c] of fillOf([ring], levels)) area += Math.abs(cross2(a, b, c)) / 2;
	return area;
}

/** The box round a set of rings: `[left, bottom, right, top]`, or null for none. */
export function boxOf(rings) {
	let x0 = Infinity;
	let y0 = Infinity;
	let x1 = -Infinity;
	let y1 = -Infinity;
	for (const ring of rings) {
		for (const p of ring) {
			if (p[0] < x0) x0 = p[0];
			if (p[0] > x1) x1 = p[0];
			if (p[1] < y0) y0 = p[1];
			if (p[1] > y1) y1 = p[1];
		}
	}
	return x0 <= x1 ? [x0, y0, x1, y1] : null;
}

const rect = (h0, v0, h1, v1) => [[h0, v0], [h1, v0], [h1, v1], [h0, v1]];

/**
 * A shape as a solid.
 *
 * Two families. An **upright** one stands on its footprint: a box, a cylinder
 * or a ring on end, an outline drawn in plan and raised. A **lying** one is a
 * cylinder or a ring along a horizontal axis -- a tunnel, a pipe. `turn` turns
 * either about the vertical through its position, anticlockwise seen from
 * above.
 *
 * A shape's position is its centre in plan and the level of its underside, so
 * that every height is upward from `z`.
 *
 * @param {object} s  a shape, as ./scenes.js reads one
 * @param {number} [sides]  how many sides a circle of it is written with:
 *   fewer than `CIRCLE_SIDES` for a scene of thousands of them meshed
 *   (./scenemesh.js)
 * @returns {object|null} `{upright: true, rings, z0, z1}` with the footprint's
 *   rings in plan (the second a bore), or `{upright: false, c, u, w, half, r,
 *   ri, zc}` -- the middle of the axis, its direction and the horizontal
 *   across it, half its length, its radii and the level of the axis; null for
 *   a shape that is no solid
 */
export function solidOf(s, sides = CIRCLE_SIDES) {
	const [x, y, z] = s.at ?? [0, 0, 0];
	const turn = rad(s.turn ?? 0);
	const cos = Math.cos(turn);
	const sin = Math.sin(turn);
	const place = (ring) => ring.map(([a, b]) => [x + a * cos - b * sin, y + a * sin + b * cos]);
	if (s.form === 'box') {
		const [dx, dy, dz] = s.size ?? [];
		if (!(dx > 0 && dy > 0 && dz > 0)) return null;
		return { upright: true, rings: [place(rect(-dx / 2, -dy / 2, dx / 2, dy / 2))], z0: z, z1: z + dz };
	}
	if (s.form === 'outline') {
		const pts = s.points ?? [];
		if (pts.length < 3 || !(s.height > 0)) return null;
		return { upright: true, rings: [place(pts)], z0: z, z1: z + s.height };
	}
	if (s.form === 'cylinder' || s.form === 'ring') {
		const r = s.radius;
		const ri = s.form === 'ring' ? s.inner : 0;
		if (!(r > 0) || !(s.height > 0) || !(ri >= 0) || !(ri < r)) return null;
		if ((s.axis ?? 'z') === 'z') {
			const rings = [place(circle(r, sides))];
			if (ri > 0) rings.push(place(circle(ri, sides)));
			return { upright: true, rings, z0: z, z1: z + s.height };
		}
		const a = turn + (s.axis === 'y' ? Math.PI / 2 : 0);
		return {
			upright: false,
			c: [x, y],
			u: [Math.cos(a), Math.sin(a)],
			w: [-Math.sin(a), Math.cos(a)],
			half: s.height / 2,
			r,
			ri,
			zc: z + r,
		};
	}
	return null;
}

/** The volume of a shape, in cubic metres; NaN for one that is no solid. */
export function volumeOf(s) {
	const solid = solidOf(s);
	if (!solid) return NaN;
	if (!solid.upright) return Math.PI * (solid.r ** 2 - solid.ri ** 2) * 2 * solid.half;
	// By the forms' own numbers, not the polygon a circle is written as.
	if (s.form === 'cylinder') return Math.PI * s.radius ** 2 * s.height;
	if (s.form === 'ring') return Math.PI * (s.radius ** 2 - s.inner ** 2) * s.height;
	// An outline is a line drawn by hand, and is what a picture fills of it.
	if (s.form === 'outline') return drawnArea(solid.rings[0]) * (solid.z1 - solid.z0);
	return areaOf(solid.rings) * (solid.z1 - solid.z0);
}

const dot = (p, e) => p[0] * e[0] + p[1] * e[1];

/**
 * Where the line `p . ed = c` of the plan crosses a footprint: the stretches
 * of it inside, as pairs of positions along `eh`. By the even-odd rule over
 * every ring, so a bore is left out and a hook-shaped outline is cut in two.
 */
function chords(rings, eh, ed, c) {
	const at = [];
	for (const ring of rings) {
		for (let i = 0, n = ring.length; i < n; i++) {
			const p = ring[i];
			const q = ring[(i + 1) % n];
			const dp = dot(p, ed) - c;
			const dq = dot(q, ed) - c;
			// Half open, so a corner on the line is counted once.
			if ((dp <= 0) === (dq <= 0)) continue;
			const t = dp / (dp - dq);
			at.push(dot(p, eh) + t * (dot(q, eh) - dot(p, eh)));
		}
	}
	at.sort((a, b) => a - b);
	const out = [];
	for (let i = 0; i + 1 < at.length; i += 2) if (at[i + 1] > at[i]) out.push([at[i], at[i + 1]]);
	return out;
}

/** A convex polygon kept between two values of its first coordinate. */
function clipBetween(ring, lo, hi) {
	const side = (pts, keep, cross) => {
		const out = [];
		for (let i = 0, n = pts.length; i < n; i++) {
			const p = pts[i];
			const q = pts[(i + 1) % n];
			const pin = keep(p);
			const qin = keep(q);
			if (pin) out.push(p);
			if (pin !== qin) out.push(cross(p, q));
		}
		return out;
	};
	const cut = (b) => (p, q) => {
		const t = (b - p[0]) / (q[0] - p[0]);
		return [b, p[1] + t * (q[1] - p[1])];
	};
	let out = ring;
	if (Number.isFinite(lo)) out = side(out, (p) => p[0] >= lo, cut(lo));
	if (Number.isFinite(hi)) out = side(out, (p) => p[0] <= hi, cut(hi));
	return out;
}

/**
 * What a picture shows of one shape.
 *
 * @param {object} s  a shape
 * @param {'plan'|'front'|'side'} view
 * @param {number|null} [cut]  where along the axis into the picture the view
 *   is cut -- a level for the plan, a distance north or east for the others --
 *   or null for the shape seen from outside
 * @returns {{rings: number[][][], depth: number}|null} the outline as rings
 *   of `[across, up]` in metres, filled by the even-odd rule; `depth` how near
 *   the shape is, larger for nearer. Null where the shape is no solid, or the
 *   cut misses it
 */
export function outlineOf(s, view, cut = null) {
	const solid = solidOf(s);
	const v = VIEWS[view];
	if (!solid || !v) return null;
	const cutting = cut != null && Number.isFinite(cut);
	if (solid.upright) return uprightOutline(solid, v, cutting ? cut : null);
	return lyingOutline(solid, v, cutting ? cut : null);
}

function uprightOutline(solid, v, cut) {
	const { rings, z0, z1 } = solid;
	if (!v.ed) {
		// From above: the footprint, bore and all.
		if (cut != null && !(cut >= z0 && cut <= z1)) return null;
		return { rings, depth: z1 };
	}
	const { eh, ed } = v;
	if (cut != null) {
		const pieces = chords(rings, eh, ed, cut).map(([a, b]) => rect(a, z0, b, z1));
		return pieces.length ? { rings: pieces, depth: 0 } : null;
	}
	let lo = Infinity;
	let hi = -Infinity;
	let near = -Infinity;
	for (const p of rings[0]) {
		const h = dot(p, eh);
		if (h < lo) lo = h;
		if (h > hi) hi = h;
		near = Math.max(near, v.near * dot(p, ed));
	}
	return { rings: [rect(lo, z0, hi, z1)], depth: near };
}

function lyingOutline(solid, v, cut) {
	const {
		c, u, w, half, r, ri, zc,
	} = solid;
	const corner = (a, b) => [c[0] + a * u[0] + b * w[0], c[1] + a * u[1] + b * w[1]];
	if (!v.ed) {
		// From above: as long as it is and as wide as its chord at the level.
		const strip = (b) => [corner(-half, -b), corner(half, -b), corner(half, b), corner(-half, b)];
		if (cut == null) return { rings: [strip(r)], depth: zc + r };
		const dz = cut - zc;
		if (!(Math.abs(dz) < r)) return null;
		const out = [strip(Math.sqrt(r * r - dz * dz))];
		if (ri > 0 && Math.abs(dz) < ri) out.push(strip(Math.sqrt(ri * ri - dz * dz)));
		return { rings: out, depth: 0 };
	}
	const { eh, ed } = v;
	const uh = dot(u, eh);
	const ud = dot(u, ed);
	const wh = dot(w, eh);
	const wd = dot(w, ed);
	const ch = dot(c, eh);
	const cd = dot(c, ed);
	const tiny = 1e-9;
	if (cut == null) {
		// Seen from the side: the two ends, each a circle seen at the angle
		// the axis makes with the view, and what joins them.
		const across = Math.abs(wh) * r;
		const h0 = ch - Math.abs(uh) * half;
		const h1 = ch + Math.abs(uh) * half;
		const outer = [];
		const sides = CIRCLE_SIDES;
		for (let i = 0; i <= sides / 2; i++) {
			const a = -Math.PI / 2 + (Math.PI * i) / (sides / 2);
			outer.push([h1 + across * Math.cos(a), zc + r * Math.sin(a)]);
		}
		for (let i = 0; i <= sides / 2; i++) {
			const a = Math.PI / 2 + (Math.PI * i) / (sides / 2);
			outer.push([h0 + across * Math.cos(a), zc + r * Math.sin(a)]);
		}
		const rings = [outer];
		// Its bore shows only looking straight along it.
		if (ri > 0 && Math.abs(uh) < tiny) rings.push(circle(ri).map(([a, b]) => [ch + a, zc + b]));
		const near = v.near * cd + Math.abs(ud) * half + Math.abs(wd) * r;
		return { rings, depth: near };
	}
	const off = cut - cd;
	if (Math.abs(ud) < tiny) {
		// Cut along its length: the rectangle of its chord, and of its bore's.
		const b = off / wd;
		if (!(Math.abs(b) < r)) return null;
		const tall = Math.sqrt(r * r - b * b);
		const out = [rect(ch - half, zc - tall, ch + half, zc + tall)];
		if (ri > 0 && Math.abs(b) < ri) {
			const bore = Math.sqrt(ri * ri - b * b);
			out.push(rect(ch - half, zc - bore, ch + half, zc + bore));
		}
		return { rings: out, depth: 0 };
	}
	// Cut across it, squarely or at an angle: its circle drawn out along the
	// cut, as far as the cut stays within its length.
	const stretch = wh - (wd * uh) / ud;
	const base = ch + (off * uh) / ud;
	let lo = -Infinity;
	let hi = Infinity;
	if (Math.abs(wd) < tiny) {
		if (!(Math.abs(off / ud) <= half)) return null;
	} else {
		const b1 = (off + half * ud) / wd;
		const b2 = (off - half * ud) / wd;
		lo = Math.min(b1, b2);
		hi = Math.max(b1, b2);
	}
	const part = (radius) => clipBetween(circle(radius), lo, hi).map(([b, dz]) => [base + b * stretch, zc + dz]);
	const outer = part(r);
	if (outer.length < 3) return null;
	const rings = [outer];
	if (ri > 0) {
		const bore = part(ri);
		if (bore.length >= 3) rings.push(bore);
	}
	return { rings, depth: 0 };
}

/**
 * What a picture shows of a scene: every shape's outline in the order to
 * draw them in.
 *
 * Seen from outside, the farther first and the nearer over it. Cut, the
 * larger first: a section of barriers inside each other is the outer drawn
 * with the inner over it, which is what is there.
 *
 * @param {object[]} shapes
 * @returns {Array<{shape: object, rings: number[][][], box: number[], area: number}>}
 */
export function pictureOf(shapes, view, cut = null) {
	const cutting = cut != null && Number.isFinite(cut);
	const out = [];
	(shapes ?? []).forEach((shape, order) => {
		const o = outlineOf(shape, view, cutting ? cut : null);
		const box = o ? boxOf(o.rings) : null;
		if (!box) return;
		out.push({
			shape, rings: o.rings, box, area: areaOf(o.rings), depth: o.depth, order,
		});
	});
	out.sort((a, b) => (cutting ? 0 : a.depth - b.depth) || b.area - a.area || a.order - b.order);
	return out;
}

/**
 * A picture from a side with its heights drawn `stretch` times as long as
 * its lengths across: a section through something thin -- a vault eight
 * metres high and two hundred long, layers of soil centimetres thick -- is a
 * line at one scale both ways. The second coordinate of a view whose up is
 * the height (`VIEWS[view].up`) is stretched; a plan has no height in it
 * and is left as it is. What a picture says in metres is said of the scene,
 * not of the stretched picture.
 *
 * @param {object[]} items  `pictureOf`
 * @returns {object[]} the same, or new ones stretched
 */
export function stretchedPicture(items, view, stretch = 1) {
	if (!(stretch > 0) || stretch === 1 || VIEWS[view]?.up !== 'z') return items;
	return items.map((it) => ({
		...it,
		rings: it.rings.map((ring) => ring.map(([x, y]) => [x, y * stretch])),
		box: [it.box[0], it.box[1] * stretch, it.box[2], it.box[3] * stretch],
		area: it.area * stretch,
	}));
}

/** A view's frame (`frameOf`) with its heights stretched as `stretchedPicture` stretches them. */
export function stretchedFrame(frame, view, stretch = 1) {
	if (!frame || !(stretch > 0) || stretch === 1 || VIEWS[view]?.up !== 'z') return frame;
	return [frame[0], frame[1] * stretch, frame[2], frame[3] * stretch];
}

/**
 * The box a view of a scene fills, whatever it is cut at: every shape's
 * outline seen from outside. A picture framed by this stays where it is as a
 * cut is moved through it.
 *
 * @returns {number[]|null} `[left, bottom, right, top]` in metres
 */
export function frameOf(shapes, view) {
	const rings = [];
	for (const s of shapes ?? []) {
		const o = outlineOf(s, view, null);
		if (o) for (const ring of o.rings) rings.push(ring);
	}
	return boxOf(rings);
}

/**
 * How far a scene reaches along the axis into a view, as `[from, to]`: where
 * a cut meets something. Null for a scene of no solid.
 */
export function reachOf(shapes, view) {
	const v = VIEWS[view];
	if (!v) return null;
	// The axis into one view runs across or up another.
	const other = v.into === 'z' ? ['front', 1] : (v.into === 'y' ? ['plan', 1] : ['plan', 0]);
	const box = frameOf(shapes, other[0]);
	if (!box) return null;
	return other[1] === 1 ? [box[1], box[3]] : [box[0], box[2]];
}

/** The middle of the largest ring of an outline, where its label goes. */
export function labelSpot(rings) {
	let best = null;
	let most = -1;
	for (const ring of rings) {
		const a = Math.abs(signedArea(ring));
		if (a > most) { most = a; best = ring; }
	}
	if (!best) return null;
	const box = boxOf([best]);
	// A ring with a bore is labelled on its wall, not in the bore.
	const inner = rings.find((ring) => ring !== best && pointInRing(ring[0], best));
	if (inner) {
		const hole = boxOf([inner]);
		return {
			x: (box[0] + hole[0]) / 2, y: (box[1] + box[3]) / 2, w: hole[0] - box[0], h: box[3] - box[1],
		};
	}
	return {
		x: (box[0] + box[2]) / 2, y: (box[1] + box[3]) / 2, w: box[2] - box[0], h: box[3] - box[1],
	};
}
