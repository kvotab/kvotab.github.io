/**
 * A map under a scene's plan, and a shape drawn as its outline over it: the
 * map as a file holds one and an edit changes it (../src/domain/scenes.js),
 * what is made of its picture to be drawn (../src/ui/scenemap.js), the part
 * of it a picture draws, and the band and the halo of a hollow shape
 * (../src/ui/scenepaint.js), the map in an SVG (../src/ui/svgcanvas.js), the
 * view that draws it under a plan alone (../src/ui/sceneview.js), the (i)
 * and the Guide.
 *
 * What is drawn on a page -- a picture chosen in the editor and made small
 * enough to keep, its edges typed, the map in a part, in a picture saved and
 * in a moving one -- is checked in a browser:
 * resources/tests/site/test-chrome-kompartment-scene-map.py.
 *
 *   node test/run.js "scene map:"      the part the suite runs
 */

import { readFileSync } from 'node:fs';
import { resolveObjectURL } from 'node:buffer';
import * as sg from '../src/domain/scenegeom.js';
import * as sc from '../src/domain/scenes.js';
import * as sv from '../src/domain/scenevalues.js';
import * as apps from '../src/domain/apps.js';
import * as ai from '../src/domain/appinputs.js';
import * as H from '../src/ui/holdings.js';
import {
	viewport, paintScene, mapPart, HOLLOW_BAND, PANEL_HEAD,
} from '../src/ui/scenepaint.js';
import {
	maker, mapPicture, mapFromFile, groundOf, paleInPlace, typeOf, sizeText, sideWithin, mapBoxIn, MAP_SIDE,
} from '../src/ui/scenemap.js';
import { SceneView, pictureLabel } from '../src/ui/sceneview.js';
import { fittedFrame } from '../src/ui/sceneeditor.js';
import { SvgCanvas } from '../src/ui/svgcanvas.js';
import { appTopic, APP_TOPICS } from '../src/ui/appinfo.js';

/** [name, fn] for the suite. */
export const TESTS = [];
const test = (name, fn) => TESTS.push([`scene map: ${name}`, fn]);

function assert(cond, msg) {
	if (!cond) throw new Error(msg ?? 'assertion failed');
}

const json = (v) => JSON.stringify(v);
const src = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const count = (text, part) => text.split(part).length - 1;

/** That `fn` is refused in these words. */
function throws(fn, words) {
	try {
		fn();
	} catch (err) {
		assert(err.message === words, err.message);
		return;
	}
	throw new Error(`not refused: ${words}`);
}

/** One of a function's body in a source file, up to the brace that closes it at its own depth. */
function bodyOf(text, head) {
	const at = text.indexOf(head);
	assert(at >= 0, `no ${head}`);
	const open = text.indexOf('{', at + head.length - 1);
	let depth = 0;
	for (let i = open; i < text.length; i++) {
		if (text[i] === '{') depth++;
		else if (text[i] === '}' && --depth === 0) return text.slice(at, i + 1);
	}
	throw new Error(`${head} never closes`);
}

function colours() {
	return {
		surface: '#ffffff', sunken: '#eeeeee', text: '#000000', muted: '#555555', faint: '#888888', line: '#999999', grid: '#e5e5e5',
		select: '#2a78d6', danger: '#b3261e', shapes: Object.fromEntries(sc.SCENE_COLOURS.map((c) => [c, '#336699'])),
		ramp: H.rampOf(H.RAMP_STOPS), when: H.rampOf(H.WHEN_STOPS), diff: H.rampOf(H.DIFF_STOPS), font: 'sans-serif',
	};
}

/**
 * Pictures read, canvases made and files read as a page does them, as far as
 * a map is concerned: a picture is as large as `SIZES` says of its URL -- 600
 * by 300 otherwise -- and one whose URL holds `QkFE` cannot be read; every
 * pixel of one is the same orange. A file chosen is a picture as large as its
 * text says (`chosen`), or none. A canvas writes what `WRITES` says of its
 * size, or a short data URL of the type asked; the canvases made of a size in
 * `MADE` are kept there; the files read whole are in `READ`. Installed once
 * for the file and never taken away: the tests here run at the same time, each
 * with sizes of its own, and nothing else makes a map.
 */
const SIZES = new Map();
const WRITES = new Map();
const MADE = new Map();
const READ = new Set();
const ORANGE = [200, 100, 50, 255];
Object.assign(maker, {
	async picture(url) {
		await null;
		if (url.startsWith('blob:')) {
			const size = /^PICTURE (\d+)x(\d+)/.exec(await resolveObjectURL(url).text());
			if (!size) throw new Error('EncodingError');
			return { naturalWidth: Number(size[1]), naturalHeight: Number(size[2]) };
		}
		if (url.includes('QkFE')) throw new Error('EncodingError');
		const [w, h] = SIZES.get(url) ?? [600, 300];
		return { naturalWidth: w, naturalHeight: h };
	},
	canvas(width, height) {
		const canvas = { width, height, dataset: {}, drawn: [], put: null };
		// A canvas's own fill is black until it is told another.
		const ctx = {
			fillStyle: '#000000',
			drawImage: (...a) => canvas.drawn.push(a.slice(1)),
			fillRect: (...a) => canvas.drawn.push(['fill', ctx.fillStyle, ...a]),
			getImageData: (x, y, w, h) => {
				const data = new Uint8ClampedArray(w * h * 4);
				for (let i = 0; i < data.length; i += 4) data.set(ORANGE, i);
				return { data };
			},
			putImageData: (image) => { canvas.put = image.data; },
		};
		canvas.getContext = () => ctx;
		const writes = WRITES.get(`${width}x${height}`);
		canvas.toDataURL = (type, quality) => writes?.(type, quality) ?? `data:${type};base64,TUFQ${quality === 0.9 ? '' : 'X'}`;
		MADE.get(`${width}x${height}`)?.push(canvas);
		return canvas;
	},
	async read(file) {
		READ.add(file);
		return `data:${file.type};base64,${Buffer.from(await file.arrayBuffer()).toString('base64')}`;
	},
});

/**
 * The view of a scene, as a page has it once shown a run -- without the page:
 * a run of four output times on three shapes in a row and a road that shows
 * nothing, over a map; the lake is drawn as its outline.
 */
function site(more = {}) {
	const t = Float64Array.from([0, 10, 100, 1000]);
	const outputs = [];
	const columns = [];
	for (const [block, values] of [['Vault', [1000, 500, 100, 1]], ['Rock', [0, 40, 400, 20]], ['Lake', [0, 0, 5, 50]]]) {
		outputs.push({ block, nuclide: 'A', dims: ['N'], index: ['A'], unit: 'Bq', label: `${block} [A]` });
		columns.push(Float64Array.from(values));
	}
	const shapes = [
		{ id: 'vault', name: 'Vault', form: 'box', at: [0, 0, 0], size: [30, 20, 5], series: [{ block: 'Vault' }] },
		{ id: 'rock', name: 'Rock', form: 'box', at: [40, 0, 0], size: [30, 20, 5], series: [{ block: 'Rock' }] },
		{ id: 'lake', name: 'Lake', form: 'box', at: [80, 0, 0], size: [30, 20, 5], hollow: true, series: [{ block: 'Lake' }] },
		{ id: 'road', name: 'Road', form: 'box', at: [40, 30, 0], size: [110, 6, 1], hollow: true },
	];
	const cfg = {
		shapes, view: 'plan', cut: null, per: 'amount', scale: 'log6', nuclide: null, at: 100, labels: true, key: true, arrows: 'none',
		shows: 'time', times: [],
		results: { t, outputs, column: (i) => columns[i] }, timeUnit: 'year', name: 'Site', clock: null,
		map: { src: 'data:image/png;base64,U0lURQ==', box: [-40, -30, 140, 50], pale: 0.5 }, ...more,
	};
	const view = Object.create(SceneView.prototype);
	Object.assign(view, {
		state: {}, cfg, items: sg.pictureOf(shapes, cfg.view, cfg.cut), frame: sg.frameOf(shapes, cfg.view),
		values: null, times: 0, playing: false, timer: 0, hover: null, frameK: null, saving: '', told: '',
		flows: null, shown: null, routes: [], arrowScale: H.scaleFor(0), arrowPlaces: null, arrowsFor: '', drawnArrows: [], hidden: 0, hoverArrow: null,
		mode: 'time', peaks: null, whenScale: H.timeScaleFor(null), steps: [], panels: [], hoverK: null,
		places: null, placedFor: '', colours: colours(), readout: { textContent: '' },
		wordsOf: (shape) => ({ name: pictureLabel(shape), valued: !!shape.series?.length }),
	});
	view.read();
	return view;
}

/** Every drawing of a map in an SVG: where it goes, the part of the picture it shows, and what it is moved by. */
const windows = (out) => [...out.matchAll(/(?:<g transform="matrix\(1 0 0 1 (-?[\d.]+) (-?[\d.]+)\)">)?<svg x="(-?[\d.]+)" y="(-?[\d.]+)" width="([\d.]+)" height="([\d.]+)" viewBox="([^"]*)" preserveAspectRatio="none" overflow="hidden"><use xlink:href="#(picture\d+)"\/><\/svg>/g)]
	.map((m) => ({
		x: Number(m[3]) + Number(m[1] ?? 0), y: Number(m[4]) + Number(m[2] ?? 0), w: Number(m[5]), h: Number(m[6]), box: m[7].split(' ').map(Number), id: m[8],
	}));
const texts = (out) => [...out.matchAll(/<text ([^>]*)>([^<]*)<\/text>/g)].map((m) => ({ attrs: m[1], text: m[2] }));

// --- the map in the file -------------------------------------------------------------------

test('a map is read from a file as its picture and its edges, and put, changed, copied and taken away by an edit', () => {
	const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUg==';
	const ok = [0, 0, 10, 5];
	// What a file holds: a picture of a type a map can be, and edges round something; or no map.
	assert(json(sc.readMap({ src: png, box: ok })) === json({ src: png, box: ok }));
	assert(json(sc.readMap({ grey: true, pale: 2, box: ok, src: png, more: 1 })) === json({ src: png, box: ok, pale: 0.9, grey: true }));
	assert(json(sc.readMap({ src: png, box: ok, pale: -1, grey: 'yes' })) === json({ src: png, box: ok }));
	const longest = `data:image/png;base64,${'A'.repeat(sc.MAP_MOST - 22)}`;
	assert(longest.length === sc.MAP_MOST && sc.readMap({ src: longest, box: ok })?.src === longest);
	for (const v of [null, 'map', [png, ok], { src: png }, { box: ok }, { src: 'data:image/svg+xml;base64,PHN2Zz4=', box: ok },
		{ src: 'data:image/gif;base64,R0lGODlh', box: ok }, { src: `${png}\n`, box: ok }, { src: `${png}=`, box: ok },
		{ src: `${longest}A`, box: ok }, { src: png, box: [10, 0, 0, 5] }, { src: png, box: [0, 5, 10, 5] }, { src: png, box: [0, 0, 10] },
		{ src: png, box: ['0', 0, 10, 5] }, { src: png, box: [0, 0, 2e9, 5] }]) {
		assert(sc.readMap(v) === null, json(v).slice(0, 80));
	}
	assert(json(sc.MAP_TYPES) === json(['image/png', 'image/jpeg', 'image/webp']) && sc.MAP_MOST === 2 * 1048576 && sc.MAP_PALEST === 0.9);
	assert(json(sc.MAP_KEYS) === json(['src', 'box', 'pale', 'grey']));

	const raw = JSON.parse(src('../examples/landscape.json'));
	delete raw.scenes[0].map;
	const name = raw.scenes[0].name;
	const shapes = json(raw.scenes[0].shapes);
	// No map yet: its picture and its edges, or nothing.
	throws(() => sc.setSceneMap(raw, name, { pale: 0.5 }), `'${name}' has no map yet: give its picture and its edges.`);
	throws(() => sc.setSceneMap(raw, name, { src: png }), `'${name}' has no map yet: give its picture and its edges.`);
	assert(sc.setSceneMap(raw, name, { src: png, box: [-500, -300, 1000, 450], pale: 0.5 }) === true);
	assert(json(raw.scenes[0].map) === json({ src: png, box: [-500, -300, 1000, 450], pale: 0.5 }), json(raw.scenes[0].map));
	// After that, each alone; drawn as it is and in its own colours, neither is written.
	sc.setSceneMap(raw, name, { grey: true });
	sc.setSceneMap(raw, name, { box: [0, 0, 100, 50] });
	assert(json(raw.scenes[0].map) === json({ src: png, box: [0, 0, 100, 50], pale: 0.5, grey: true }), json(raw.scenes[0].map));
	sc.setSceneMap(raw, name, { pale: 0, grey: false });
	assert(json(raw.scenes[0].map) === json({ src: png, box: [0, 0, 100, 50] }), json(raw.scenes[0].map));
	assert(json(raw.scenes[0].shapes) === shapes, 'the shapes changed with the map');
	// Read with its scene, and a copy of the scene has one of its own.
	sc.setSceneMap(raw, name, { pale: 0.25 });
	assert(json(sc.readScenes(raw)[0].map) === json({ src: png, box: [0, 0, 100, 50], pale: 0.25 }));
	const copyName = sc.duplicateScene(raw, name);
	const orig = raw.scenes.find((s) => s.name === name);
	const copy = raw.scenes.find((s) => s.name === copyName);
	assert(json(copy.map) === json(orig.map) && copy.map !== orig.map && copy.map.box !== orig.map.box, json(copy.map));
	// Taken away -- and again, which changes nothing; the other keeps its own.
	assert(sc.setSceneMap(raw, copyName, null) === false && !('map' in raw.scenes.find((s) => s.name === copyName)));
	assert(sc.setSceneMap(raw, copyName, null) === false && json(raw.scenes.find((s) => s.name === name).map) === json(orig.map));
	// Refused in words, before anything is changed.
	const before = json(raw.scenes);
	for (const [patch, words] of [
		['map', 'A map is its picture, its edges, and how pale and how grey it is drawn.'],
		[[png, ok], 'A map is its picture, its edges, and how pale and how grey it is drawn.'],
		[{ opacity: 1 }, "A map has no 'opacity'."],
		[{ src: 'data:image/gif;base64,R0lGODlh' }, 'A map is a picture held in the file: a PNG, a JPEG or a WebP, as a data URL of at most 2 MB.'],
		[{ src: `${longest}A` }, 'A map is a picture held in the file: a PNG, a JPEG or a WebP, as a data URL of at most 2 MB.'],
		[{ box: [10, 0, 0, 10] }, "A map's edges are four numbers in metres, west, south, east and north, the east beyond the west and the north beyond the south."],
		[{ pale: 0.95 }, 'How pale a map is drawn is a number from 0, as it is, to 0.9.'],
		[{ pale: '0.5' }, 'How pale a map is drawn is a number from 0, as it is, to 0.9.'],
		[{ grey: 'yes' }, 'Whether a map is drawn in greys is true or false.'],
	]) {
		throws(() => sc.setSceneMap(raw, name, patch), words);
	}
	throws(() => sc.setSceneMap(raw, 'Nowhere', null), "There is no scene called 'Nowhere'.");
	assert(json(raw.scenes) === before, 'a refusal changed the scenes');
	// A file's map that is none is no map, and the scene is read without it.
	raw.scenes[0].map = { src: png, box: [5, 0, 5, 1] };
	assert(!('map' in sc.readScenes(raw)[0]));
});

test('a shape is drawn as its outline where it says so: kept through a change of form, a copy and a row, written in the table and read from it, and only by true', () => {
	const raw = JSON.parse(src('../examples/landscape.json'));
	sc.addScene(raw, 'Site');
	const ring = sc.addSceneShape(raw, 'Site', 'box', { hollow: true, series: [{ block: 'Water', index: { Object: 'Lake' } }] });
	const filled = sc.addSceneShape(raw, 'Site', 'box', { hollow: false });
	const shapeOf = (id) => raw.scenes.find((s) => s.name === 'Site').shapes.find((s) => s.id === id);
	assert(shapeOf(ring).hollow === true && !('hollow' in shapeOf(filled)), json(shapeOf(filled)));
	// Its place among a shape's keys: after its size, before what it shows.
	const keys = Object.keys(shapeOf(ring));
	assert(keys.indexOf('size') < keys.indexOf('hollow') && keys.indexOf('hollow') < keys.indexOf('series'), json(keys));
	sc.reformSceneShape(raw, 'Site', ring, 'cylinder');
	assert(shapeOf(ring).form === 'cylinder' && shapeOf(ring).hollow === true);
	const [copied] = sc.duplicateSceneShapes(raw, 'Site', [ring], [10, 0, 0]);
	const row = sc.repeatSceneShape(raw, 'Site', ring, { count: 3, step: [0, 10, 0] });
	assert([copied, ...row].every((id) => shapeOf(id).hollow === true), json([copied, row]));
	sc.updateSceneShape(raw, 'Site', ring, { hollow: false });
	assert(!('hollow' in shapeOf(ring)));
	for (const v of ['yes', 1, null, 0]) {
		throws(() => sc.updateSceneShape(raw, 'Site', ring, { hollow: v }), 'Whether a shape is drawn as its outline alone is true or false.');
	}
	// A file's `hollow` is true or nothing.
	const file = { scenes: [{ name: 'F', shapes: [true, 1, 'yes', false, null].map((hollow) => ({ form: 'box', hollow })) }] };
	assert(json(sc.readScenes(file)[0].shapes.map((s) => s.hollow ?? null)) === json([true, null, null, null, null]));

	// In the table: yes, or nothing; read back as true from any of the ways of saying it.
	const scene = raw.scenes.find((s) => s.name === 'Site');
	const hollows = scene.shapes.map((s) => !!s.hollow);
	assert(hollows.filter(Boolean).length === 3 && hollows.length === 5, json(hollows));
	const table = sc.sceneTable(scene);
	const lines = table.split('\n').filter(Boolean);
	const at = lines[0].split('\t').indexOf('hollow');
	assert(at === lines[0].split('\t').indexOf('colour') + 1 && at === lines[0].split('\t').indexOf('shows') - 1, lines[0]);
	assert(json(lines.slice(1).map((l) => l.split('\t')[at])) === json(hollows.map((h) => (h ? 'yes' : ''))), json(lines.slice(1).map((l) => l.split('\t')[at])));
	const back = sc.readSceneTable(table);
	assert(back.problems.length === 0 && json(back.shapes.map((s) => !!s.hollow)) === json(hollows));
	const said = ['form\thollow', 'box\tyes', 'box\tTRUE', 'box\t1', 'box\tx', 'box\tno', 'box\tfalse', 'box\t0', 'box\t', 'box\t maybe '].join('\n');
	const read = sc.readSceneTable(said);
	assert(json(read.shapes.map((s) => !!s.hollow)) === json([true, true, true, true, false, false, false, false]), json(read.shapes.map((s) => s.hollow)));
	assert(json(read.problems) === json(["Row 10: 'maybe' in 'hollow' is not yes or no."]), json(read.problems));
	assert(sc.TABLE_COLUMNS.includes('hollow'));
});

// --- the map's picture ---------------------------------------------------------------------

test('the part of a map in a picture’s room: the pixels it is drawn from and where they go, cut at the room’s edges', () => {
	// 100 by 50 metres, 4 pixels to the metre: x = 212 + 4 (X - 50), y = 132 - 4 (Y - 25).
	const port = viewport([0, 0, 100, 50], 424, 274, { head: 20, foot: 30 });
	assert(port.s === 4 && port.x(0) === 12 && port.y(50) === 32, json([port.s, port.x(0), port.y(50)]));
	const room = [0, 20, 424, 244];
	// A map inside the room: the whole of it, where its edges are.
	const inside = mapPart({ box: [10, 5, 60, 30], width: 500, height: 250 }, port, room);
	assert(json(inside) === json({ sx: 0, sy: 0, sw: 500, sh: 250, dx: 52, dy: 112, dw: 200, dh: 100 }), json(inside));
	// A map larger than the room: the part of it the room shows, and no more -- here the room exactly.
	const big = mapPart({ box: [-100, -50, 200, 100], width: 3000, height: 1500 }, port, room);
	assert(json(big) === json({ sx: 970, sy: 470, sw: 1060, sh: 560, dx: 0, dy: 20, dw: 424, dh: 224 }), json(big));
	// Every pixel of a part is where its metres are: a corner each way, on a map not square to the pixel.
	const odd = { box: [-30, -20, 80, 45], width: 701, height: 333 };
	const part = mapPart(odd, port, room);
	const metresX = (sx) => odd.box[0] + sx * (odd.box[2] - odd.box[0]) / odd.width;
	const metresY = (sy) => odd.box[3] - sy * (odd.box[3] - odd.box[1]) / odd.height;
	for (const [sx, sy, dx, dy] of [[part.sx, part.sy, part.dx, part.dy], [part.sx + part.sw, part.sy + part.sh, part.dx + part.dw, part.dy + part.dh]]) {
		assert(Math.abs(port.x(metresX(sx)) - dx) < 1e-9 && Math.abs(port.y(metresY(sy)) - dy) < 1e-9, json([sx, sy, dx, dy]));
	}
	assert(part.dx >= room[0] && part.dy >= room[1] && part.dx + part.dw <= room[2] + 1e-9 && part.dy + part.dh <= room[3] + 1e-9, json(part));
	// None of it in the room, or a picture of nothing: nothing to draw.
	assert(mapPart({ box: [500, 500, 600, 600], width: 10, height: 10 }, port, room) === null);
	assert(mapPart({ box: [0, 0, 10, 10], width: 0, height: 10 }, port, room) === null);
	// The room cuts it, not the picture: a map under the head of the picture is not drawn there.
	const under = mapPart({ box: [0, 45, 100, 60], width: 100, height: 15 }, port, room);
	assert(under.dy === 20 && Math.abs(under.dh - 4 * (53 - 45)) < 1e-9 && Math.abs(under.sh - 8) < 1e-9, json(under));
});

test('a map’s pixels are drawn towards the picture’s ground, in greys where asked, every one of them opaque; and the sizes and places a picture is given', () => {
	// The ground, as a stylesheet writes it; white for what is not read.
	assert(json(groundOf('#fff')) === json([255, 255, 255]) && json(groundOf('#1B2A3D')) === json([27, 42, 61]));
	assert(json(groundOf('rgb(10, 20, 30)')) === json([10, 20, 30]) && json(groundOf('rgba(10 20 30 / 50%)')) === json([10, 20, 30]));
	assert(json(groundOf('oklch(0.2 0.1 250)')) === json([255, 255, 255]) && json(groundOf(null)) === json([255, 255, 255]));
	// As it is; half way to white; half way to a dark ground; in greys by the eye's lightness.
	const px = (pale, grey, ground = [255, 255, 255], p = [200, 100, 50, 255]) => [...paleInPlace(Uint8ClampedArray.from(p), ground, pale, grey)];
	assert(json(px(0, false)) === json([200, 100, 50, 255]));
	assert(json(px(0.5, false)) === json([228, 178, 153, 255]), json(px(0.5, false)));
	assert(json(px(0.5, false, [27, 42, 61])) === json([114, 71, 56, 255]), json(px(0.5, false, [27, 42, 61])));
	assert(json(px(0, true)) === json([118, 118, 118, 255]) && json(px(0.5, true)) === json([186, 186, 186, 255]), json([px(0, true), px(0.5, true)]));
	// A see-through pixel is the ground; half see-through, half of it.
	assert(json(px(0, false, [27, 42, 61], [255, 0, 0, 0])) === json([27, 42, 61, 255]));
	assert(json(px(0, false, [255, 255, 255], [0, 0, 0, 128])) === json([127, 127, 127, 255]), json(px(0, false, [255, 255, 255], [0, 0, 0, 128])));
	// Every pixel, not the first alone.
	const many = paleInPlace(Uint8ClampedArray.from([0, 0, 0, 255, 255, 255, 255, 0, 10, 20, 30, 255]), [255, 255, 255], 0.9, false);
	assert(json([...many]) === json([230, 230, 230, 255, 255, 255, 255, 255, 231, 232, 233, 255]), json([...many]));

	// The type a picture is held as, and its size in words.
	assert(typeOf('data:image/jpeg;base64,AAAA') === 'image/jpeg' && typeOf('data:image/webp;base64,AAAA') === 'image/webp' && typeOf('data:image/gif;base64,AA') === 'image/png');
	assert(sizeText('x'.repeat(1500)) === '1 kB' && sizeText('x'.repeat(250000)) === '244 kB' && sizeText('x'.repeat(1500000)) === '1.4 MB' && sizeText('') === '1 kB');
	// At most MAP_SIDE along the longer side, its proportions kept; a small one as it is.
	assert(MAP_SIDE === 2048);
	assert(json(sideWithin(4096, 1024)) === json([2048, 512]) && json(sideWithin(1000, 4000)) === json([512, 2048]) && json(sideWithin(600, 300)) === json([600, 300]));
	assert(json(sideWithin(5000, 3)) === json([2048, 1]) && json(sideWithin(0, 0)) === json([1, 1]) && json(sideWithin(400, 200, 100)) === json([100, 50]));
	// Put under a scene: as large as the frame takes, about its middle, to the millimetre.
	assert(json(mapBoxIn([0, 0, 200, 100], 1000, 1000)) === json([50, 0, 150, 100]));
	assert(json(mapBoxIn([0, 0, 200, 100], 4000, 1000)) === json([0, 25, 200, 75]));
	assert(json(mapBoxIn([6400000, 1500000, 6402000, 1501000], 3000, 2000)) === json([6400250, 1500000, 6401750, 1501000]));
	assert(json(mapBoxIn([0.1, 0.2, 0.7, 1.4], 3, 2)) === json([0.1, 0.6, 0.7, 1]), json(mapBoxIn([0.1, 0.2, 0.7, 1.4], 3, 2)));
	assert(json(mapBoxIn([-1, -1, 1, 1], 1, 1)) === json([-1, -1, 1, 1]) && !Object.is(mapBoxIn([-1e-4, -1, 1e-4, 1], 1, 1000)[0], -0));
});

test('a map is made once for the pictures that draw it, at most 2,048 pixels across, from its own pixels paled; and one that cannot be read says so', async () => {
	const src1 = 'data:image/png;base64,T05DRQ==';
	SIZES.set(src1, [4096, 1024]);
	const map = { src: src1, box: [0, 0, 10, 10], pale: 0.5 };
	// None without a picture.
	assert(mapPicture(null, '#ffffff') === null && mapPicture({ box: [0, 0, 1, 1] }, '#ffffff') === null);
	const a = mapPicture(map, '#ffffff');
	assert(a.image === null && a.error === '' && typeof a.ready?.then === 'function', 'ready before it is made');
	// Asked again -- by an equal picture, not the same string -- the same, still being made.
	assert(mapPicture({ ...map, src: [...src1].join('') }, '#ffffff') === a);
	// Another ground, another paleness, in greys: each made of its own.
	const dark = mapPicture(map, '#1b2a3d');
	const grey = mapPicture({ ...map, grey: true }, '#ffffff');
	const plain = mapPicture({ ...map, pale: 0 }, '#ffffff');
	assert(new Set([a, dark, grey, plain]).size === 4);
	// Four are held: a fifth lets go of the one drawn longest ago, and the one drawn last stays.
	assert(mapPicture(map, '#ffffff') === a);
	const fifth = mapPicture({ ...map, pale: 0.75 }, '#ffffff');
	assert(mapPicture(map, '#ffffff') === a && mapPicture({ ...map, pale: 0.75 }, '#ffffff') === fifth && mapPicture(map, '#1b2a3d') !== dark,
		'the one let go of');

	await Promise.all([a.ready, dark.ready, grey.ready, plain.ready]);
	// Its own size, and a canvas of it within 2,048 pixels, in the type it was given in.
	assert(a.width === 4096 && a.height === 1024 && a.image.width === 2048 && a.image.height === 512, json([a.width, a.height, a.image.width, a.image.height]));
	assert(a.image.dataset.type === 'image/png' && json(a.image.drawn) === json([[0, 0, 2048, 512]]), json(a.image.drawn));
	// Its pixels paled towards the ground, every one of them.
	const first = (pic) => json([...pic.image.put.slice(0, 4)]);
	assert(first(a) === json([228, 178, 153, 255]) && first(dark) === json([114, 71, 56, 255]) && first(grey) === json([186, 186, 186, 255])
		&& first(plain) === json(ORANGE), json([first(a), first(dark), first(grey), first(plain)]));
	assert(a.image.put.length === 2048 * 512 * 4 && json([...a.image.put.slice(-4)]) === json([228, 178, 153, 255]));
	// A JPEG is held as one.
	const jpeg = mapPicture({ src: 'data:image/jpeg;base64,/9j/SlBH', box: [0, 0, 1, 1] }, '#ffffff');
	await jpeg.ready;
	assert(jpeg.image.dataset.type === 'image/jpeg' && jpeg.width === 600 && jpeg.image.width === 600);
	// One that cannot be read: no picture, and why.
	const broken = mapPicture({ src: 'data:image/png;base64,QkFE', box: [0, 0, 1, 1] }, '#ffffff');
	await broken.ready;
	assert(broken.image === null && broken.error === 'The map’s picture could not be read.', broken.error);
});

test('a picture chosen for a map is kept as it is where it is small enough; made smaller in its own type, or as a JPEG on white at the first quality that fits; and refused in words where it cannot be', async () => {
	/** A file chosen, of a type and a length in bytes: a picture `w` by `h`, or with no size one that cannot be read. */
	const chosen = (type, w, h, length = 64) => new File([(w ? `PICTURE ${w}x${h}` : 'BROKEN').padEnd(length, '.')], 'map', { type });
	const long = (type) => `data:${type};base64,${'A'.repeat(sc.MAP_MOST)}`;
	const made = (w, h) => {
		const list = [];
		MADE.set(`${w}x${h}`, list);
		return list;
	};
	// Small enough as it is: its own bytes, nothing drawn again, nothing said.
	const small = chosen('image/png', 300, 200);
	const kept = await mapFromFile(small);
	assert(kept.src === `data:image/png;base64,${Buffer.from(await small.arrayBuffer()).toString('base64')}`
		&& kept.width === 300 && kept.height === 200 && kept.note === '', json(kept));
	// Within 2,048 pixels, but too long a file to keep as it is: drawn again in its own type, and not read whole first.
	const heavy = chosen('image/jpeg', 1000, 700, 1_600_000);
	const redrawn = await mapFromFile(heavy);
	assert(redrawn.src === 'data:image/jpeg;base64,TUFQ' && redrawn.width === 1000 && redrawn.height === 700 && redrawn.note === ''
		&& !READ.has(heavy), json(redrawn));
	// Larger: made 2,048 pixels along its longer side, in its own type, and said to be.
	const drawn = made(2048, 768);
	const large = await mapFromFile(chosen('image/png', 4096, 1536));
	assert(large.src === 'data:image/png;base64,TUFQ' && large.width === 2048 && large.height === 768
		&& large.note === 'made 2,048 × 768 from 4,096 × 1,536', json(large));
	assert(drawn.length === 1 && json(drawn[0].drawn) === json([[0, 0, 2048, 768]]), json(drawn.map((c) => c.drawn)));
	// Too long as a PNG, and as a JPEG at the first quality: a JPEG at the next, its see-through pixels made white first.
	WRITES.set('2048x640', (type, q) => (type === 'image/jpeg' && q === 0.8 ? 'data:image/jpeg;base64,RUlHSFQ=' : long(type)));
	const flat = made(2048, 640);
	const jpeg = await mapFromFile(chosen('image/png', 4096, 1280));
	assert(jpeg.src === 'data:image/jpeg;base64,RUlHSFQ=' && jpeg.width === 2048 && jpeg.height === 640
		&& jpeg.note === 'made 2,048 × 640 from 4,096 × 1,280, kept as a JPEG', json(jpeg));
	assert(flat.length === 2 && json(flat[1].drawn) === json([['fill', '#ffffff', 0, 0, 2048, 640], [0, 0]]), json(flat.map((c) => c.drawn)));
	// A browser that cannot write the type asked for writes a PNG, as Safari does for a WebP: kept as a JPEG, not as a PNG said to be a WebP.
	WRITES.set('2048x333', (type) => (type === 'image/webp' ? 'data:image/png;base64,UE5H' : `data:${type};base64,SlBFRw==`));
	const webp = await mapFromFile(chosen('image/webp', 6144, 1000));
	assert(webp.src === 'data:image/jpeg;base64,SlBFRw==' && webp.note === 'made 2,048 × 333 from 6,144 × 1,000, kept as a JPEG', json(webp));
	// Refused, in words for the person who chose it.
	WRITES.set('2048x2048', (type) => long(type));
	for (const [file, words] of [
		[chosen('image/gif', 10, 10), 'A map is a PNG, a JPEG or a WebP picture.'],
		[chosen('text/plain', 10, 10), 'A map is a PNG, a JPEG or a WebP picture.'],
		[chosen('image/png'), 'The picture could not be read.'],
		[chosen('image/png', 7000, 7000), 'The picture is more than a map may be, 2 MB in the file, even at 2,048 pixels across as a JPEG: make it smaller first.'],
	]) {
		let said = '';
		try {
			await mapFromFile(file);
		} catch (err) {
			said = err.message;
		}
		assert(said === words, `${file.type}: ${said}`);
	}
});

test('an SVG holds a map’s picture once, and each drawing of it as a window onto the part drawn; text’s outline goes under the text', () => {
	const svg = new SvgCanvas(800, 300);
	const image = { width: 2048, height: 512, dataset: { type: 'image/jpeg' }, toDataURL: (type, quality) => `data:${type};base64,${quality === 0.9 ? 'TUFQ' : 'WA=='}` };
	throws(() => svg.drawImage(image, 0, 0), 'An SVG is drawn a part of a picture: drawImage(image, sx, sy, sw, sh, dx, dy, dw, dh).');
	svg.drawImage(image, 10, 20, 300, 200, 0, 20, 400, 260);
	svg.save();
	svg.translate(400, 0);
	svg.drawImage(image, 0, 0, 2048, 512, 5, 6, 100, 50);
	svg.restore();
	const other = { width: 10, height: 10, src: 'data:image/png;base64,T1RIRVI=' };
	svg.drawImage(other, 0, 0, 10, 10, 0, 0, 10, 10);
	const out = svg.toSVG();
	assert(/<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" xmlns:xlink="http:\/\/www\.w3\.org\/1999\/xlink" /.test(out), out.slice(0, 200));
	// Each picture once, under defs, before anything drawn: in the type it names, or as it was given.
	const images = [...out.matchAll(/<image ([^>]*)\/>/g)].map((m) => m[1]);
	assert(json(images) === json([
		'id="picture1" width="2048" height="512" preserveAspectRatio="none" xlink:href="data:image/jpeg;base64,TUFQ"',
		'id="picture2" width="10" height="10" preserveAspectRatio="none" xlink:href="data:image/png;base64,T1RIRVI="',
	]), json(images));
	assert(out.indexOf('<defs>') < out.indexOf('<image') && out.indexOf('</defs>') < out.indexOf('<svg x='));
	// A window each time it is drawn, moved where the drawing was.
	const seen = windows(out);
	assert(json(seen) === json([
		{ x: 0, y: 20, w: 400, h: 260, box: [10, 20, 300, 200], id: 'picture1' },
		{ x: 405, y: 6, w: 100, h: 50, box: [0, 0, 2048, 512], id: 'picture1' },
		{ x: 0, y: 0, w: 10, h: 10, box: [0, 0, 10, 10], id: 'picture2' },
	]), json(seen));
	assert(count(out, '<g transform="matrix(1 0 0 1 400 0)"><svg ') === 1 && count(out, '<use ') === 3);
	assert(!/clip-path|opacity|Gradient/.test(out));
	// No picture, no defs and no second namespace.
	const bare = new SvgCanvas(10, 10).toSVG();
	assert(!/xlink|<defs>/.test(bare));

	// Text's outline: no fill, the ground's colour and a round join, where the text itself then goes.
	const t = new SvgCanvas(100, 100);
	t.font = '600 11px sans-serif';
	t.textAlign = 'center';
	t.textBaseline = 'middle';
	t.strokeStyle = '#ffffff';
	t.lineWidth = 3;
	t.lineJoin = 'round';
	t.strokeText('Lake', 50, 40);
	t.fillStyle = '#000000';
	t.fillText('Lake', 50, 40);
	const [halo, word] = texts(t.toSVG());
	assert(halo.text === 'Lake' && word.text === 'Lake' && /fill="none"/.test(halo.attrs) && /stroke="#ffffff"/.test(halo.attrs)
		&& /stroke-width="3"/.test(halo.attrs) && /stroke-linejoin="round"/.test(halo.attrs) && /text-anchor="middle"/.test(halo.attrs), halo.attrs);
	assert(/fill="#000000"/.test(word.attrs) && !/stroke/.test(word.attrs), word.attrs);
	const where = (attrs) => /x="([^"]*)" y="([^"]*)"/.exec(attrs).slice(1).join(',');
	assert(where(halo.attrs) === where(word.attrs) && /font-weight="600"/.test(halo.attrs), json([halo.attrs, word.attrs]));
});

// --- the picture ---------------------------------------------------------------------------

test('a plan is painted over its map: the map first, under the grid and the shapes; a shape drawn as its outline is a band of its colour, and its words are on a halo', async () => {
	const view = site();
	const c = view.colours;
	await view.mapMade();
	const svg = new SvgCanvas(800, 600);
	const m = view.model(svg, 800, 600, { print: true });
	paintScene(svg, 800, 600, { ...m, grid: 10 });
	const out = svg.toSVG({ background: c.surface });
	// The map, then the grid, then the shapes.
	const map = out.indexOf('<svg x=');
	const grid = out.indexOf(`stroke="${c.grid}"`);
	const shape = out.search(/<path [^>]*fill-rule="evenodd"/);
	assert(map > 0 && map < grid && grid < shape, json([map, grid, shape]));
	// The vault and the rock filled; the lake, which shows something, and the road, which shows nothing, as bands.
	const paths = [...out.matchAll(/<path ([^>]*)\/>/g)].map((x) => x[1]);
	const filled = paths.filter((p) => /fill-rule="evenodd"/.test(p));
	assert(filled.length === 2, `${filled.length} filled`);
	const bands = paths.filter((p) => /fill="none"/.test(p) && new RegExp(`stroke-width="(${HOLLOW_BAND}|${HOLLOW_BAND + 2})"`).test(p));
	assert(bands.length === 4, json(bands));
	const look = view.lookOf();
	const lake = look(view.cfg.shapes[2]);
	const road = look(view.cfg.shapes[3]);
	// Edge first and wider, then its colour over it: the colour the lake would have been filled with.
	assert(lake.hollow === true && lake.fill === H.tintAt(c.ramp, H.positionOn(view.scale, 5)).fill && lake.ink === c.text && lake.dim === c.muted, json(lake));
	assert(road.hollow === true && road.fill === c.muted && !road.value, json(road));
	const strokes = bands.map((p) => [/stroke="([^"]*)"/.exec(p)[1], Number(/stroke-width="([^"]*)"/.exec(p)[1])]);
	assert(json(strokes) === json([[c.line, HOLLOW_BAND + 2], [lake.fill, HOLLOW_BAND], [c.line, HOLLOW_BAND + 2], [road.fill, HOLLOW_BAND]])
		|| json(strokes) === json([[c.line, HOLLOW_BAND + 2], [road.fill, HOLLOW_BAND], [c.line, HOLLOW_BAND + 2], [lake.fill, HOLLOW_BAND]]), json(strokes));
	// Its words on a halo of the ground; a filled shape's on its fill alone.
	const words = texts(out);
	const halos = words.filter((w) => /fill="none"/.test(w.attrs));
	assert(halos.length > 0 && halos.every((w) => /stroke="#ffffff"/.test(w.attrs) && /stroke-width="3"/.test(w.attrs) && /stroke-linejoin="round"/.test(w.attrs)), json(halos));
	assert(json(halos.map((w) => w.text).sort()) === json(['Lake', 'Road', lake.value].sort()), json(halos.map((w) => w.text)));
	for (const halo of halos) {
		const next = words[words.indexOf(halo) + 1];
		assert(next.text === halo.text && !/fill="none"/.test(next.attrs), json([halo, next]));
	}
	assert(!words.some((w) => w.text === 'Vault' && /fill="none"/.test(w.attrs)));

	// In three dimensions a hollow shape is a solid, as any other, and there is no map.
	const space = site();
	space.cfg.view = '3d';
	assert(!space.lookOf()(space.cfg.shapes[2]).hollow && !space.lookOf()(space.cfg.shapes[3]).hollow && space.mapOf() === null);
});

test('a part draws its map under the plan alone, in the room between its head and its foot and in every picture of a strip, once it is made; a picture saved waits for it', async () => {
	const view = site({ map: { src: 'data:image/png;base64,UExBTg==', box: [-40, -30, 140, 50], pale: 0.5 } });
	let drew = 0;
	view.draw = () => { drew++; };
	// Not drawn before it is made; drawn again once it is, and once.
	assert(view.mapOf() === null && view.mapOf() === null && drew === 0);
	const svg0 = new SvgCanvas(800, 600);
	assert(view.model(svg0, 800, 600, { print: true }).map === null);
	await view.mapMade();
	assert(drew === 1, `drawn ${drew} times`);
	const pic = view.mapOf();
	assert(pic?.image && drew === 1);
	// In the room between the line over the picture and its foot.
	const svg = new SvgCanvas(800, 600);
	const m = view.model(svg, 800, 600, { print: true });
	assert(m.map.image === pic.image && json(m.map.box) === json([-40, -30, 140, 50]), json(m.map.box));
	assert(json(m.map.room) === json([0, 20, 800, 600 - m.foot.height]) && m.foot.height > 0, json(m.map.room));
	const screen = view.model(new SvgCanvas(800, 600), 800, 600);
	assert(json(screen.map.room) === json([0, 0, 800, 600 - screen.foot.height]), json(screen.map.room));
	paintScene(svg, 800, 600, m);
	const out = svg.toSVG();
	const [win] = windows(out);
	assert(win && win.y >= 20 && win.y + win.h <= 600 - m.foot.height + 1e-9 && win.x >= 0 && win.x + win.w <= 800 + 1e-9, json(win));
	// Where the scene's metres fall: the map's edges where the port puts them, cut to the room.
	assert(Math.abs(win.x - Math.max(0, m.port.x(-40))) < 0.01 && Math.abs(win.w - (Math.min(800, m.port.x(140)) - Math.max(0, m.port.x(-40)))) < 0.02, json([win, m.port.x(-40), m.port.x(140)]));
	// Not under the views from a side, nor in three dimensions.
	for (const v of ['front', 'side']) {
		const other = site({ view: v, map: view.cfg.map });
		assert(other.mapOf() === null && other.model(new SvgCanvas(800, 600), 800, 600, { print: true }).map === null, v);
	}
	const space = site({ map: view.cfg.map });
	space.cfg.view = '3d';
	assert(space.mapOf() === null);

	// A strip of times: the map once in the file, under each picture, in that picture's room.
	const strip = site({ shows: 'times', times: [10, 1000], map: view.cfg.map });
	await strip.mapMade();
	const printed = new SvgCanvas(800, 600);
	strip.paintStrip(printed, 800, 600, { print: true });
	const all = printed.toSVG();
	assert(count(all, '<image ') === 1 && count(all, '<use ') === 2 && !/clip-path|opacity|Gradient/.test(all), json([count(all, '<image '), count(all, '<use ')]));
	strip.panels = [];
	const shown = new SvgCanvas(800, 400);
	strip.paintStrip(shown, 800, 400);
	const wins = windows(shown.toSVG());
	assert(wins.length === 2 && strip.panels.length === 2, json(wins));
	strip.panels.forEach((p, i) => {
		const w = wins[i];
		assert(w.x >= p.x - 1e-9 && w.y >= p.y + PANEL_HEAD - 1e-9 && w.x + w.w <= p.x + p.w + 1e-9 && w.y + w.h <= p.y + p.h + 1e-9, json([w, p]));
	});

	// A picture that cannot be read is drawn without, and asked for once.
	const broken = site({ map: { src: 'data:image/png;base64,QkFEMg==', box: [0, 0, 1, 1] } });
	let tries = 0;
	broken.draw = () => { tries++; };
	assert(broken.mapOf() === null);
	await broken.mapMade();
	await null;
	assert(tries === 1 && broken.mapOf() === null && broken.mapOf() === null);
	await null;
	await null;
	assert(tries === 1, `drawn ${tries} times`);
	// A part taken off the page while its map is made draws nothing when it is.
	const gone = site({ map: { src: 'data:image/png;base64,R09ORQ==', box: [0, 0, 1, 1] } });
	let after = 0;
	gone.draw = () => { after++; };
	assert(gone.mapOf() === null);
	gone.destroy();
	await gone.mapMade();
	await null;
	assert(after === 0, 'a part taken away drew its map');
	// Made for the ground the part is drawn on -- the dark theme's, not white.
	const dark = site({ map: { src: 'data:image/png;base64,REFSSw==', box: [0, 0, 1, 1], pale: 0.5 } });
	dark.colours = { ...dark.colours, surface: '#1b2a3d' };
	dark.draw = () => {};
	await dark.mapMade();
	const want = Uint8ClampedArray.from(ORANGE);
	paleInPlace(want, groundOf('#1b2a3d'), 0.5, false);
	const darkPixel = [...(dark.mapOf()?.image?.put?.slice(0, 4) ?? [])];
	assert(json(darkPixel) === json([...want]) && want[0] < 150, json([darkPixel, [...want]]));

	// What saves a picture waits for the map where it is still being made, the still and the moving one alike.
	const view$ = src('../src/ui/sceneview.js');
	const save = bodyOf(view$, 'async savePicture(');
	// The still one without a wait where there is none to make: a copy is asked of the clipboard within the press.
	const waits = save.indexOf('if (map) await map;');
	assert(save.includes('const map = this.mapMade();') && waits >= 0 && waits < save.indexOf('savePainted('), 'a picture saved before its map is made');
	const run = bodyOf(view$, 'async saveRun(');
	assert(count(run, 'await this.mapMade()') === 1, 'a moving picture saved before its map is made');
});

// --- the example ----------------------------------------------------------------------------

test('the landscape example draws its objects as outlines over a map of a site of its own, on a page of their own', () => {
	const raw = JSON.parse(src('../examples/landscape.json'));
	const scenes = sc.readScenes(raw);
	assert(json(scenes) === json(raw.scenes), 'the example’s scenes are not stored as they are read');
	const scene = sc.findScene(scenes, 'On the map');
	assert(scene?.map && json(scene.map.box) === json([-560, -260, 980, 420]) && scene.map.pale === 0.25 && !scene.map.grey, json(scene?.map?.box));
	// A PNG within the most a map is kept at, in the proportions of its edges.
	const png = Buffer.from(scene.map.src.slice('data:image/png;base64,'.length), 'base64');
	assert(png.subarray(1, 4).toString('latin1') === 'PNG' && png.subarray(12, 16).toString('latin1') === 'IHDR');
	const [width, height] = [png.readUInt32BE(16), png.readUInt32BE(20)];
	assert(width <= MAP_SIDE && height <= MAP_SIDE && scene.map.src.length < 100000, json([width, height, scene.map.src.length]));
	const [w0, s0, e0, n0] = scene.map.box;
	assert(Math.abs((width / height) / ((e0 - w0) / (n0 - s0)) - 1) < 0.002, json([width, height]));
	// Every object an outline over it, showing what there is; the whole of the scene on the map.
	assert(json(scene.shapes.map((x) => x.name)) === json(['Forest', 'Mire', 'Lake', 'Downstream']) && scene.shapes.every((x) => x.hollow === true));
	for (const shape of scene.shapes) assert(sv.shapeProblem(raw, shape, null) === null, `${shape.name}: ${sv.shapeProblem(raw, shape, null)}`);
	const frame = sg.frameOf(scene.shapes, 'plan');
	assert(frame[0] > w0 && frame[1] > s0 && frame[2] < e0 && frame[3] < n0, json(frame));
	// Its own page, whose part draws it in plan, with arrows; the other pages' scene is as it was, with no map.
	const app = apps.readApp(raw);
	const page = app.pages.find((pg) => pg.name === 'On the map');
	const part = page?.components.find((c) => c.type === 'scene');
	assert(part?.scene === 'On the map' && part.view === 'plan' && part.arrows === 'net' && ai.componentProblem(raw, part, null) === null, json(part));
	assert(app.pages.indexOf(page) === app.pages.length - 1 && !sc.findScene(scenes, 'Landscape').map);
});

// --- what is said of it --------------------------------------------------------------------

test('the editor offers the map and the outline, and the (i) and the Guide say what they are, with the limits the code keeps', () => {
	const editor = src('../src/ui/sceneeditor.js');
	const guide = src('../GUIDE.md');
	// The (i): one topic, offered where a shape is drawn hollow, for several at once, and by the map's settings.
	const topic = appTopic('scene-map');
	assert(topic?.title === 'A map under the plan' && APP_TOPICS.includes('scene-map'));
	assert(count(editor, "kit.info('scene-map')") === 3, `${count(editor, "kit.info('scene-map')")} offers`);
	assert(guide.includes(`\n### ${topic.more}\n`), topic.more);
	const said = json(topic);
	assert(!/(^|[^*])\*[^*\s][^*]*[^*\s]\*(?!\*)/.test(said), 'the (i) has italics');
	for (const words of ['PNG', 'JPEG', 'WebP', '2,048 pixels', '2 MB', '**Put a map under the plan…**', '**Its edges**', '**Drawn**', '**Colours**', '**Drawn as its outline**', '**3D**']) {
		assert(said.includes(words), words);
	}
	// The Guide's section: the editor's own words, and the limits the code keeps.
	const section = guide.slice(guide.indexOf('\n### A map under the plan\n'), guide.indexOf('\n### A scene on an app\n'));
	assert(section.length > 1000, 'no section');
	assert(MAP_SIDE === 2048 && sc.MAP_MOST === 2 * 1048576 && section.includes('2,048') && section.includes('2 MB'));
	for (const [code, words] of [
		["'Put a map under the plan…'", '**Put a map under the plan…**'], ["'Replace…'", '**Replace…**'], ["'Take the map away'", '**Take the map away**'],
		["'as it is'", '*As it is*'], ["'a little pale'", '*a little pale*'], ["[0.5, 'pale']", '*pale*'], ["'very pale'", '*very pale*'],
		["'its own'", '*Its own*'], ["'greys'", '*greys*'], ["'West'", '**West**'], ["'North'", '**North**'], ["'Map under the plan'", '**Map\nunder the plan**'],
	]) {
		assert(editor.includes(code), code);
		assert(guide.includes(words), words);
	}
	assert(editor.includes("['hollow', 'as its outline']") && guide.includes('*as its outline*') && guide.includes('**as its outline**'));
	assert(!/src\//.test(section) && !/Ecolego/.test(section));
	// The table's column, the file's keys and Python's method.
	assert(guide.includes('| `hollow` |') && guide.includes("A scene's `map` is its picture, `src`") && guide.includes('`set_scene_map`'));
	assert(/def set_scene_map\(self, scene: str, map: Optional\[Dict\[str, Any\]\]\) -> bool:/.test(src('../python/kompartment/model.py')));
	// The editor's note says where the map is drawn as the views are called.
	assert(editor.includes('not in the views from the south and the east, nor in three dimensions'));

	// The drawing is fitted round the map on the plan, with less room round it than round shapes alone, and round
	// the shapes alone from the south.
	const row = [{ id: 'a', form: 'box', at: [0, 0, 0], size: [10, 10, 2] }];
	const map = { src: 'data:image/png;base64,TUFQ', box: [-50, -20, 50, 30] };
	const near = (a, b) => !!a && !!b && a.length === 4 && a.every((x, i) => Math.abs(x - b[i]) < 1e-9);
	const around = (f, half) => {
		const [cx, cy, w, h] = [(f[0] + f[2]) / 2, (f[1] + f[3]) / 2, f[2] - f[0], f[3] - f[1]];
		return [cx - w * half, cy - h * half, cx + w * half, cy + h * half];
	};
	assert(near(fittedFrame(row, 'plan', map), [-53, -21.5, 53, 31.5]) && near(fittedFrame([], 'plan', map), [-53, -21.5, 53, 31.5]),
		json(fittedFrame(row, 'plan', map)));
	assert(near(fittedFrame(row, 'plan', null), around(sg.frameOf(row, 'plan'), 0.65)) && near(fittedFrame(row, 'plan', null), [-6.5, -6.5, 6.5, 6.5]),
		json(fittedFrame(row, 'plan', null)));
	assert(near(fittedFrame(row, 'front', map), around(sg.frameOf(row, 'front'), 0.65)) && fittedFrame([], 'plan', null) === null,
		json(fittedFrame(row, 'front', map)));
	// The editor draws the map under the plan alone, in the room over the foot of its drawing, and draws again once
	// the map is made.
	const painter = bodyOf(editor, 'function paint(');
	const foot = /viewport\(st\.frame, w, h, \{ zoom: st\.zoom, pan: st\.pan, foot: (\d+) \}\)/.exec(painter)?.[1];
	assert(foot && /const map = st\.view === 'plan' \? mapNow\(c\) : null;/.test(painter) && painter.includes(`room: [0, 0, w, h - ${foot}]`),
		'the editor’s map under a section, or over its foot');
	assert(/L\.mapWaits = null;\n\t+paintSoon\(\);/.test(bodyOf(editor, 'function mapNow(')), 'the editor not drawn again when its map is made');
	assert(/st\.frame = fittedFrame\(live\.scene\.shapes, st\.view, live\.scene\.map\)/.test(bodyOf(editor, 'function fitFrame(')),
		'the editor not fitted as fittedFrame says');
});
