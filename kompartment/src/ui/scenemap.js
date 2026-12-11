/**
 * A map under a scene's plan, as a picture is drawn of it.
 *
 * A scene may carry a map: a picture held in the model file and placed by its
 * edges, in metres (`map` in ../domain/scenes.js). This is what is made of it
 * to be drawn -- once for every picture that draws it, and not again on every
 * picture of a moving one -- and what a picture chosen for a map is made into
 * before it goes into the file.
 *
 * **Paled before it is drawn.** A map under shapes coloured by what they hold
 * is there to say where they are, and should not be read as one of them: so
 * it is drawn towards the ground of the picture it is under (`pale`), and in
 * greys where it is asked to be (`grey`). That is done to the picture's own
 * pixels (`paleInPlace`), not by drawing it see-through: a canvas would, but
 * the same picture saved as SVG would then have to ask for opacity, which not
 * every reader of an SVG honours. A see-through pixel of the picture is drawn
 * on that ground too, so a drawing with no ground of its own lies on the
 * picture's.
 *
 * **Made small enough to keep** (`mapFromFile`). A map is kept in the model
 * file, and a model is sent, and kept as a draft by the browser: a picture
 * chosen for one is kept at `MAP_SIDE` pixels across at most, as the type it
 * was -- or, where that is still more than a map may be, as a JPEG -- and is
 * refused where even that is.
 */

import { MAP_MOST, MAP_TYPES } from '../domain/scenes.js';

/** The most pixels a map is kept at along its longer side, and drawn from. */
export const MAP_SIDE = 2048;

/** How many maps are held made, ready to draw: each is a picture of up to `MAP_SIDE` square. */
const HELD = 4;

/** How a JPEG is written when a map is made one: good, and then smaller. */
const JPEG_QUALITIES = [0.9, 0.8, 0.65];

/**
 * A colour as its three channels, from the way a stylesheet writes it:
 * `#rgb`, `#rrggbb`, or `rgb(r, g, b)`. White for anything else.
 *
 * @returns {number[]} `[r, g, b]`, each 0 to 255
 */
export function groundOf(colour) {
	const text = String(colour ?? '').trim();
	const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(text);
	if (hex) {
		const h = hex[1].length === 3 ? hex[1].split('').map((c) => c + c).join('') : hex[1];
		return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
	}
	const rgb = /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)/i.exec(text);
	if (rgb) return [1, 2, 3].map((i) => Math.max(0, Math.min(255, Math.round(Number(rgb[i])))));
	return [255, 255, 255];
}

/**
 * A map's pixels made as they are drawn, in place: each laid on the ground
 * where it is see-through, made a grey of its own lightness where the map is
 * drawn in greys, and then moved `pale` of the way to the ground. Every pixel
 * comes out opaque.
 *
 * @param {Uint8ClampedArray|Uint8Array} data  four bytes a pixel, as `getImageData` gives them
 * @param {number[]} ground  `[r, g, b]` of the picture's ground (`groundOf`)
 * @param {number} pale  from 0, as it is, to 0.9
 * @param {boolean} grey
 */
export function paleInPlace(data, ground, pale = 0, grey = false) {
	const keep = 1 - pale;
	const [gr, gg, gb] = ground;
	for (let i = 0; i < data.length; i += 4) {
		const a = data[i + 3] / 255;
		let r = data[i] * a + gr * (1 - a);
		let g = data[i + 1] * a + gg * (1 - a);
		let b = data[i + 2] * a + gb * (1 - a);
		if (grey) {
			// Its lightness as the eye has it, of the colour as it is written.
			const y = 0.2126 * r + 0.7152 * g + 0.0722 * b;
			r = y;
			g = y;
			b = y;
		}
		data[i] = Math.round(r * keep + gr * pale);
		data[i + 1] = Math.round(g * keep + gg * pale);
		data[i + 2] = Math.round(b * keep + gb * pale);
		data[i + 3] = 255;
	}
	return data;
}

/** The type a map's picture is held as, from its data URL: `image/png`, `image/jpeg` or `image/webp`. */
export function typeOf(src) {
	const m = /^data:(image\/[a-z]+);/.exec(String(src ?? ''));
	return m && MAP_TYPES.includes(m[1]) ? m[1] : 'image/png';
}

/** How large a map is in the file, in words: `1.4 MB`, `240 kB`. */
export function sizeText(src) {
	const n = String(src ?? '').length;
	return n >= 1e6 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} kB`;
}

/** A picture's size within `MAP_SIDE` along its longer side, as whole pixels. */
export function sideWithin(width, height, most = MAP_SIDE) {
	const k = Math.min(1, most / Math.max(width, height, 1));
	return [Math.max(1, Math.round(width * k)), Math.max(1, Math.round(height * k))];
}

/**
 * How a picture is read, a canvas made and a file read: the page's way,
 * which a test of this file without a page puts its own in place of -- here,
 * and not on the page's globals, which every other test shares.
 */
export const maker = {
	/** A picture from a URL, decoded. */
	async picture(url) {
		const img = new Image();
		img.decoding = 'async';
		img.src = url;
		await img.decode();
		return img;
	},
	/** A canvas of a size. */
	canvas(width, height) {
		const canvas = document.createElement('canvas');
		canvas.width = width;
		canvas.height = height;
		return canvas;
	},
	/** A file's bytes as a data URL. */
	read(file) {
		return new Promise((resolve, reject) => {
			const reader = new FileReader();
			reader.onload = () => resolve(String(reader.result));
			reader.onerror = () => reject(new Error('The picture could not be read.'));
			reader.readAsDataURL(file);
		});
	},
};

/**
 * Maps made ready to draw, `{src, look, out}`, the latest drawn last: the
 * last `HELD` of them, so that two parts of an app that show one scene, and
 * the editor drawing it, make it once. Found by the picture itself and how it
 * is drawn, not by a key made of the two, which would copy a picture of up to
 * `MAP_MOST` at every frame.
 */
const made = [];

/**
 * A map made ready to draw on a ground: `{image, width, height, ready, error}`,
 * where `image` is a canvas of it paled and greyed as the map says, null
 * until it is made -- `ready` is kept when it is -- and `error` says why
 * where it cannot be. `width` and `height` are the picture's own, before it
 * is held within `MAP_SIDE`.
 *
 * @param {{src: string, pale?: number, grey?: boolean}} map  as ../domain/scenes.js reads one
 * @param {string} ground  the colour of the picture's ground (`surface` of `sceneColours`)
 */
export function mapPicture(map, ground) {
	if (!map?.src) return null;
	const look = `${map.pale ?? 0}|${map.grey ? 1 : 0}|${ground}`;
	const at = made.findIndex((m) => m.look === look && m.src === map.src);
	if (at >= 0) {
		// The latest drawn is the last let go of.
		const [held] = made.splice(at, 1);
		made.push(held);
		return held.out;
	}
	const out = { image: null, width: 0, height: 0, error: '', ready: null };
	out.ready = (async () => {
		try {
			const img = await maker.picture(map.src);
			out.width = img.naturalWidth;
			out.height = img.naturalHeight;
			const [w, h] = sideWithin(out.width, out.height);
			const canvas = maker.canvas(w, h);
			const ctx = canvas.getContext('2d');
			ctx.drawImage(img, 0, 0, w, h);
			const pixels = ctx.getImageData(0, 0, w, h);
			paleInPlace(pixels.data, groundOf(ground), map.pale ?? 0, !!map.grey);
			ctx.putImageData(pixels, 0, 0);
			// What a picture saved as SVG holds of it, in the type it was given in.
			canvas.dataset.type = typeOf(map.src);
			out.image = canvas;
		} catch {
			out.error = 'The map’s picture could not be read.';
		}
	})();
	made.push({ src: map.src, look, out });
	if (made.length > HELD) made.shift();
	return out;
}

/** A canvas's picture as a data URL of `type`, or null where it is more than a map may be. */
function written(canvas, type, quality) {
	const src = canvas.toDataURL(type, quality);
	// A browser that cannot write the type asked for writes a PNG.
	return src.startsWith(`data:${type};`) && src.length <= MAP_MOST ? src : null;
}

/**
 * A picture chosen for a map, made into what the file keeps: within
 * `MAP_SIDE` pixels across, as the type it was or else as a JPEG, and no more
 * than `MAP_MOST` as a data URL. Throws, in words for the person who chose
 * it, where it is not a picture of a type a map can be, cannot be read, or is
 * too large even so.
 *
 * @param {File|Blob} file
 * @returns {Promise<{src: string, width: number, height: number, note: string}>}
 *   `width` and `height` of the picture kept; `note` what was done to it
 */
export async function mapFromFile(file) {
	const type = String(file?.type ?? '');
	if (!MAP_TYPES.includes(type)) throw new Error('A map is a PNG, a JPEG or a WebP picture.');
	const url = URL.createObjectURL(file);
	let img;
	try {
		img = await maker.picture(url);
	} catch {
		throw new Error('The picture could not be read.');
	} finally {
		URL.revokeObjectURL(url);
	}
	const iw = img.naturalWidth;
	const ih = img.naturalHeight;
	const [w, h] = sideWithin(iw, ih);
	const smaller = w !== iw || h !== ih;
	// As it is, where it is small enough already: nothing is lost.
	if (!smaller && file.size * 4 / 3 + 40 <= MAP_MOST) {
		const src = await maker.read(file);
		if (src.length <= MAP_MOST && src.startsWith(`data:${type};base64,`)) {
			return { src, width: iw, height: ih, note: '' };
		}
	}
	const canvas = maker.canvas(w, h);
	const ctx = canvas.getContext('2d');
	ctx.drawImage(img, 0, 0, w, h);
	const from = smaller ? `made ${w.toLocaleString('en-US')} × ${h.toLocaleString('en-US')} from ${iw.toLocaleString('en-US')} × ${ih.toLocaleString('en-US')}` : '';
	const same = written(canvas, type, JPEG_QUALITIES[0]);
	if (same) return { src: same, width: w, height: h, note: from };
	// A JPEG has no see-through pixels: they are made white, as a page under the map would be.
	const flat = maker.canvas(w, h);
	const fctx = flat.getContext('2d');
	fctx.fillStyle = '#ffffff';
	fctx.fillRect(0, 0, w, h);
	fctx.drawImage(canvas, 0, 0);
	for (const q of JPEG_QUALITIES) {
		const src = written(flat, 'image/jpeg', q);
		if (src) return { src, width: w, height: h, note: [from, 'kept as a JPEG'].filter(Boolean).join(', ') };
	}
	throw new Error(`The picture is more than a map may be, ${MAP_MOST / 1048576} MB in the file, even at ${MAP_SIDE.toLocaleString('en-US')} pixels across as a JPEG: make it smaller first.`);
}

/**
 * Where a map goes when it is put under a scene: across the frame the plan
 * is drawn in, as large as fits it, its proportions kept, about its middle.
 *
 * @param {number[]} frame  `[west, south, east, north]` in metres
 * @param {number} width  the picture's, in pixels
 * @param {number} height
 * @returns {number[]} its edges: west, south, east, north
 */
export function mapBoxIn(frame, width, height) {
	const [l, b, r, t] = frame;
	const fw = r - l;
	const fh = t - b;
	const k = Math.min(fw / Math.max(width, 1), fh / Math.max(height, 1));
	const mw = width * k;
	const mh = height * k;
	const cx = (l + r) / 2;
	const cy = (b + t) / 2;
	// To the millimetre: a map placed in a national grid is millions of metres from its origin.
	const tidy = (v) => Math.round(v * 1000) / 1000 + 0;
	return [tidy(cx - mw / 2), tidy(cy - mh / 2), tidy(cx + mw / 2), tidy(cy + mh / 2)];
}
