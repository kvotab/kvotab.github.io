/**
 * Pictures one after another as an animated GIF.
 *
 * The one moving picture that plays everywhere a still one shows -- a page, a
 * slide, a mail -- and that nothing of the browser is needed to write: no
 * encoder it may or may not have, only bytes.
 *
 * A GIF has 256 colours and no more, so two things are worked out before the
 * pictures are written. **One list of colours for all of them** (`Colours`):
 * a list a picture would make a flat area flicker from one picture to the
 * next, as each chose a slightly other colour for it. The colours of the
 * pictures are counted, each as it is, and shared out among 255 by cutting
 * the box of them in two at its median, again and again, always the box
 * whose colours lie furthest from their mean: pictures of no more than 255
 * colours keep every one, and of a drawing with more the flat areas come
 * through as they are, since it is what lies between them along an edge that
 * is rounded off.
 * **And only what changes is written** (`GifWriter`): a picture after the
 * first is the box round the pixels that differ from the one before, with
 * those that do not left see-through, which for a scene whose ground, key and
 * names stand still is most of them.
 *
 * Pure: bytes in, bytes out. Nothing here knows what the pictures are of.
 */

/** How many colours the pictures share: one of the 256 is kept for *no change*. */
const COLOURS_MOST = 255;
const CLEAR_AT = 256;

/**
 * How many colours are counted each as it is. A drawing has a few thousand,
 * its flat areas and what lies between them along their edges; past this the
 * pictures are of the kind a camera makes, and their colours are counted in
 * bins of eight levels a side instead.
 */
const EXACT_MOST = 32768;

/**
 * The colours of some pictures, counted, and a list of at most 255 made of
 * them.
 */
export class Colours {
	constructor() {
		/** How many pixels of each colour, by `r << 16 | g << 8 | b`; null once there are too many to count so. */
		this.exact = new Map();
		// Then a bin for every colour to five bits a side: how many pixels, and the sum of each side of them.
		this.count = null;
		this.sums = null;
	}

	/** So many pixels of one colour. */
	put(rgb, n) {
		if (this.exact) {
			this.exact.set(rgb, (this.exact.get(rgb) ?? 0) + n);
			if (this.exact.size > EXACT_MOST) this.coarsen();
			return;
		}
		const r = rgb >> 16;
		const g = (rgb >> 8) & 255;
		const b = rgb & 255;
		const bin = ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3);
		this.count[bin] += n;
		this.sums[bin * 3] += r * n;
		this.sums[bin * 3 + 1] += g * n;
		this.sums[bin * 3 + 2] += b * n;
	}

	/** From each colour as it is to bins of them. */
	coarsen() {
		const { exact } = this;
		this.exact = null;
		this.count = new Float64Array(32768);
		this.sums = new Float64Array(32768 * 3);
		for (const [rgb, n] of exact) this.put(rgb, n);
	}

	/**
	 * Counts a picture's colours.
	 *
	 * @param {Uint8ClampedArray|Uint8Array} rgba  four bytes a pixel
	 * @param {number} [every]  one pixel in so many is counted
	 */
	add(rgba, every = 1) {
		// A drawing is stretches of one colour: each is counted once, with its length.
		let last = -1;
		let run = 0;
		for (let i = 0; i + 3 < rgba.length; i += 4 * every) {
			const rgb = (rgba[i] << 16) | (rgba[i + 1] << 8) | rgba[i + 2];
			if (rgb === last) { run++; continue; }
			if (run) this.put(last, run);
			last = rgb;
			run = 1;
		}
		if (run) this.put(last, run);
	}

	/**
	 * The list: three bytes a colour, at most `most` of them. Pictures of no
	 * more colours than that keep each as it is.
	 *
	 * @returns {Uint8Array}
	 */
	list(most = COLOURS_MOST) {
		// What is shared out: every colour counted, or every bin's own mean, with how many pixels it stands for.
		const side = [[], [], []];
		const weight = [];
		if (this.exact) {
			for (const [rgb, n] of this.exact) {
				side[0].push(rgb >> 16);
				side[1].push((rgb >> 8) & 255);
				side[2].push(rgb & 255);
				weight.push(n);
			}
		} else {
			for (let bin = 0; bin < 32768; bin++) {
				const n = this.count[bin];
				if (!n) continue;
				for (let k = 0; k < 3; k++) side[k].push(this.sums[bin * 3 + k] / n);
				weight.push(n);
			}
		}
		if (!weight.length) return new Uint8Array([0, 0, 0]);
		// A box of them, with its mean and how far its colours lie from it along the side they are most spread on:
		// what cutting it there has to gain.
		const boxOf = (ids) => {
			let n = 0;
			const mean = [0, 0, 0];
			for (const i of ids) {
				n += weight[i];
				for (let k = 0; k < 3; k++) mean[k] += side[k][i] * weight[i];
			}
			for (let k = 0; k < 3; k++) mean[k] /= n;
			let spread = 0;
			let along = 0;
			for (let k = 0; k < 3; k++) {
				let s = 0;
				for (const i of ids) s += weight[i] * (side[k][i] - mean[k]) ** 2;
				if (s > spread) { spread = s; along = k; }
			}
			return { ids, n, mean, spread, along };
		};
		const boxes = [boxOf(weight.map((_, i) => i))];
		while (boxes.length < most) {
			let at = -1;
			let best = 0;
			boxes.forEach((box, i) => { if (box.ids.length > 1 && box.spread > best) { best = box.spread; at = i; } });
			if (at < 0) break;
			// Cut where half of its pixels lie to either side.
			const { ids, n, along } = boxes[at];
			const v = side[along];
			ids.sort((p, q) => v[p] - v[q]);
			let cut = 0;
			let run = 0;
			while (cut < ids.length - 1 && run + weight[ids[cut]] <= n / 2) run += weight[ids[cut++]];
			cut = Math.max(1, cut);
			boxes.splice(at, 1, boxOf(ids.slice(0, cut)), boxOf(ids.slice(cut)));
		}
		const out = new Uint8Array(boxes.length * 3);
		boxes.forEach((box, i) => { for (let k = 0; k < 3; k++) out[i * 3 + k] = Math.round(box.mean[k]); });
		return out;
	}
}

/** A list of bytes that grows. */
class Bytes {
	constructor() {
		this.a = new Uint8Array(1 << 16);
		this.n = 0;
	}

	room(more) {
		if (this.n + more <= this.a.length) return;
		let size = this.a.length * 2;
		while (size < this.n + more) size *= 2;
		const next = new Uint8Array(size);
		next.set(this.a.subarray(0, this.n));
		this.a = next;
	}

	byte(v) {
		this.room(1);
		this.a[this.n++] = v;
	}

	word(v) {
		this.room(2);
		this.a[this.n++] = v & 255;
		this.a[this.n++] = (v >> 8) & 255;
	}

	text(s) {
		for (let i = 0; i < s.length; i++) this.byte(s.charCodeAt(i));
	}

	set(bytes) {
		this.room(bytes.length);
		this.a.set(bytes, this.n);
		this.n += bytes.length;
	}
}

/**
 * A picture's pixels, each the number of its colour, packed as a GIF packs
 * them (LZW, in runs of at most 255 bytes), onto `out`.
 *
 * @param {Uint8Array} pixels
 * @param {Bytes} out
 */
function pack(pixels, out) {
	const first = 8;
	const end = CLEAR_AT + 1;
	out.byte(first);
	// The runs seen so far, by the run before and the pixel after it: a table of 5,003 places, found by trying on.
	const SIZE = 5003;
	const keys = new Int32Array(SIZE).fill(-1);
	const codes = new Int32Array(SIZE);
	let next = end + 1;
	let width = first + 1;
	let hold = 0;
	let bits = 0;
	const block = new Uint8Array(255);
	let filled = 0;
	const put = (code) => {
		hold |= code << bits;
		bits += width;
		while (bits >= 8) {
			block[filled++] = hold & 255;
			if (filled === 255) { out.byte(255); out.set(block); filled = 0; }
			hold >>>= 8;
			bits -= 8;
		}
	};
	put(CLEAR_AT);
	let run = pixels.length ? pixels[0] : -1;
	for (let i = 1; i < pixels.length; i++) {
		const pixel = pixels[i];
		const key = (run << 8) | pixel;
		let at = ((pixel << 4) ^ run) % SIZE;
		let found = -1;
		while (keys[at] !== -1) {
			if (keys[at] === key) { found = codes[at]; break; }
			at = at + 1 === SIZE ? 0 : at + 1;
		}
		if (found >= 0) { run = found; continue; }
		put(run);
		if (next < 4096) {
			keys[at] = key;
			codes[at] = next;
			// A code of one bit more from the moment the next to be given needs it.
			if (next === 1 << width) width++;
			next++;
		} else {
			put(CLEAR_AT);
			keys.fill(-1);
			next = end + 1;
			width = first + 1;
		}
		run = pixel;
	}
	if (run >= 0) {
		put(run);
		// Whoever reads makes a run of the last one too, as of every other: where that fills the width, the end is said a bit wider.
		if (next === 1 << width && width < 12) width++;
	}
	put(end);
	if (bits > 0) { block[filled++] = hold & 255; }
	if (filled) { out.byte(filled); out.set(block.subarray(0, filled)); }
	out.byte(0);
}

/**
 * Writes pictures of one size as an animated GIF, one after another.
 */
export class GifWriter {
	/**
	 * @param {object} opts
	 * @param {number} opts.width  in pixels, at most 65,535
	 * @param {number} opts.height
	 * @param {Uint8Array} opts.colours  `Colours.list()`: three bytes a
	 *   colour, at most 255
	 * @param {number} [opts.loops]  how often it is played again: 0 for ever
	 */
	constructor({ width, height, colours, loops = 0 }) {
		if (!(width >= 1 && height >= 1 && width <= 65535 && height <= 65535)) throw new Error(`A GIF cannot be ${width} by ${height} pixels.`);
		this.width = width;
		this.height = height;
		this.colours = colours.subarray(0, COLOURS_MOST * 3);
		this.count = this.colours.length / 3;
		// The number that says *as the picture before*: the last of the 256.
		this.same = 255;
		// The colour of the list nearest each colour met, kept by the colour: 65,536 places, the last to come kept.
		this.met = new Int32Array(1 << 16).fill(-1);
		this.found = new Uint8Array(1 << 16);
		this.before = null;
		this.frames = 0;
		const out = (this.out = new Bytes());
		out.text('GIF89a');
		out.word(width);
		out.word(height);
		out.byte(0xf7);   // a list of 256 colours for every picture, eight bits a side
		out.byte(0);
		out.byte(0);
		const table = new Uint8Array(768);
		table.set(this.colours);
		out.set(table);
		// Played again and again: said in the way every reader knows.
		out.byte(0x21); out.byte(0xff); out.byte(11);
		out.text('NETSCAPE2.0');
		out.byte(3); out.byte(1); out.word(loops); out.byte(0);
	}

	/** The number of the list's colour nearest a colour, `r << 16 | g << 8 | b`: a colour of the list is itself. */
	near(rgb) {
		const place = Math.imul(rgb, 0x9e3779b1) >>> 16;
		if (this.met[place] === rgb) return this.found[place];
		const { colours, count } = this;
		const r = rgb >> 16;
		const g = (rgb >> 8) & 255;
		const b = rgb & 255;
		let best = Infinity;
		let at = 0;
		for (let i = 0; i < count; i++) {
			const dr = colours[i * 3] - r;
			const dg = colours[i * 3 + 1] - g;
			const db = colours[i * 3 + 2] - b;
			const d = dr * dr + dg * dg + db * db;
			if (d < best) { best = d; at = i; }
		}
		this.met[place] = rgb;
		this.found[place] = at;
		return at;
	}

	/**
	 * A picture as the numbers of its colours.
	 *
	 * @param {Uint8ClampedArray|Uint8Array} rgba  four bytes a pixel, every pixel of the picture
	 * @returns {Uint8Array}
	 */
	indexed(rgba) {
		const n = this.width * this.height;
		if (rgba.length < n * 4) throw new Error('A picture of the GIF is smaller than the GIF.');
		const out = new Uint8Array(n);
		let last = -1;
		let at = 0;
		for (let i = 0, p = 0; i < n; i++, p += 4) {
			const rgb = (rgba[p] << 16) | (rgba[p + 1] << 8) | rgba[p + 2];
			if (rgb !== last) { at = this.near(rgb); last = rgb; }
			out[i] = at;
		}
		return out;
	}

	/**
	 * Adds a picture.
	 *
	 * @param {Uint8ClampedArray|Uint8Array} rgba  four bytes a pixel
	 * @param {number} ms  how long it is shown, in milliseconds; a GIF counts in hundredths of a second
	 */
	add(rgba, ms) {
		const { width, height, out, same } = this;
		const now = this.indexed(rgba);
		const before = this.before;
		let [x0, y0, x1, y1] = [0, 0, width - 1, height - 1];
		let pixels = now;
		if (before) {
			// The box round what has changed, and within it only what has.
			[x0, y0, x1, y1] = [width, height, -1, -1];
			for (let y = 0, i = 0; y < height; y++) {
				for (let x = 0; x < width; x++, i++) {
					if (now[i] === before[i]) continue;
					if (x < x0) x0 = x;
					if (x > x1) x1 = x;
					if (y < y0) y0 = y;
					if (y > y1) y1 = y;
				}
			}
			if (x1 < 0) [x0, y0, x1, y1] = [0, 0, 0, 0];
			const w = x1 - x0 + 1;
			const h = y1 - y0 + 1;
			pixels = new Uint8Array(w * h);
			for (let y = 0; y < h; y++) {
				const from = (y0 + y) * width + x0;
				for (let x = 0; x < w; x++) pixels[y * w + x] = now[from + x] === before[from + x] ? same : now[from + x];
			}
		}
		// How it is shown: left standing for the next to be drawn over, for so long, with or without the see-through colour.
		out.byte(0x21); out.byte(0xf9); out.byte(4);
		out.byte((1 << 2) | (before ? 1 : 0));
		out.word(Math.max(2, Math.min(65535, Math.round(ms / 10))));
		out.byte(same);
		out.byte(0);
		out.byte(0x2c);
		out.word(x0); out.word(y0); out.word(x1 - x0 + 1); out.word(y1 - y0 + 1);
		out.byte(0);
		pack(pixels, out);
		this.before = now;
		this.frames++;
	}

	/** The file. Nothing can be added after it. */
	end() {
		this.out.byte(0x3b);
		const { a, n } = this.out;
		this.before = null;
		return a.slice(0, n);
	}
}
