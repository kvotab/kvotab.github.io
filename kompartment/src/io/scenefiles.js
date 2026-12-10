/**
 * A scene with a run on it, as files for programs that draw solids
 * themselves: ParaView and Tecplot.
 *
 * A picture of a scene is one view, one nuclide, one time (../ui/sceneview.js).
 * These files are the scene itself -- every shape as the cells that fill it
 * (../domain/scenecells.js) -- with what each shape holds of every nuclide at
 * every time written on its cells, for a program whose whole business is to
 * cut, colour, measure and animate such a thing.
 *
 *   - **ParaView** takes VTK's XML: one unstructured grid a time (`vtuOf`, a
 *     `.vtu`) and a list of them with their times (`pvdOf`, a `.pvd`), which
 *     is the file to open. Each grid carries the cells again; the format has
 *     no way to say them once. `paraviewFiles` is the set of them, with a
 *     table of the shapes and a page saying what is what.
 *   - **Tecplot** takes one text file (`tecplotOf`, a `.dat`): a zone a time,
 *     each after the first sharing the first one's corners and cells, so they
 *     are written once.
 *
 * What a shape holds is one number, written on every cell of the shape. A
 * shape that holds nothing of a nuclide -- or shows nothing at all, as the
 * rock round a vault -- is *not a number* in a `.vtu`, which ParaView draws
 * in a colour of its own; a Tecplot file has no such number, so there it is
 * nought, and the shapes that show nothing at all are a zone of their own, to
 * be drawn as its reader likes.
 *
 * Pure: numbers in, text out. Nothing is saved here.
 */

import { BRICK } from '../domain/scenecells.js';

/** What VTK calls a brick and a wedge. */
const VTK_HEXAHEDRON = 12;
const VTK_WEDGE = 13;

const ABC = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

/** Bytes as base64 text. */
export function base64(bytes) {
	const out = [];
	let part = '';
	const n = bytes.length;
	for (let i = 0; i < n; i += 3) {
		const a = bytes[i];
		const b = i + 1 < n ? bytes[i + 1] : 0;
		const c = i + 2 < n ? bytes[i + 2] : 0;
		part += ABC[a >> 2] + ABC[((a & 3) << 4) | (b >> 4)]
			+ (i + 1 < n ? ABC[((b & 15) << 2) | (c >> 6)] : '=') + (i + 2 < n ? ABC[c & 63] : '=');
		// A string grown a character at a time is slow past a few thousand: in pieces.
		if (part.length >= 8192) { out.push(part); part = ''; }
	}
	out.push(part);
	return out.join('');
}

/** Whether this machine writes a number's low byte first, as nearly all do: a file says which. */
const LITTLE = new Uint8Array(new Uint16Array([1]).buffer)[0] === 1;

const xml = (text) => String(text).replace(/[&<>"']/g, (ch) => ({
	'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;',
}[ch]));

/**
 * An array of a VTK file: its numbers as bytes, with how many bytes they are
 * before them, in base64.
 *
 * @param {string} more  what else its tag says: how many numbers make one
 *   entry, or how many entries there are
 */
function dataArray(type, name, values, more = '') {
	const bytes = new Uint8Array(values.buffer, values.byteOffset, values.byteLength);
	const all = new Uint8Array(4 + bytes.length);
	all.set(new Uint8Array(new Uint32Array([bytes.length]).buffer), 0);
	all.set(bytes, 4);
	return `<DataArray type="${type}" Name="${xml(name)}"${more} format="binary">${base64(all)}</DataArray>`;
}

/**
 * The cells of a scene as VTK names them: every cell's corners, where each
 * cell ends, and what kind it is. The same for every time of a run, so made
 * once.
 *
 * The corners are in VTK's order as they stand, a wedge's as a brick's: the
 * lower face anticlockwise seen from the upper. VTK's own account of a wedge
 * says the other way round, and VTK's own filters say this one -- a wedge
 * written as the account has it is measured as a volume below nought, and
 * reported as having its faces the wrong way out (the check is in the tests'
 * notes, INTERNALS.md).
 */
export function vtkCells(cells) {
	const connectivity = Int32Array.from(cells.corners);
	const offsets = new Int32Array(cells.cells);
	const types = new Uint8Array(cells.cells);
	for (let i = 0; i < cells.cells; i++) {
		offsets[i] = cells.starts[i + 1];
		types[i] = cells.starts[i + 1] - cells.starts[i] === BRICK ? VTK_HEXAHEDRON : VTK_WEDGE;
	}
	return { connectivity, offsets, types };
}

/**
 * One time of a run on a scene's cells, as a VTK unstructured grid (`.vtu`).
 *
 * @param {object} cells  `sceneCells` in ../domain/scenecells.js
 * @param {object} opts
 * @param {number} opts.time  the time, written with the grid for a reader
 *   that is handed this file alone
 * @param {Array<{name: string, values: ArrayLike<number>}>} opts.arrays  what
 *   is written on the cells: a number a *shape*, not a number where a shape
 *   holds none
 * @param {object} [opts.vtk]  `vtkCells(cells)`, where it is already made
 */
export function vtuOf(cells, { time, arrays, vtk = vtkCells(cells) }) {
	const shape = new Int32Array(cells.cells);
	for (let i = 0; i < cells.cells; i++) shape[i] = cells.of[i] + 1;
	const out = [
		'<?xml version="1.0"?>\n',
		`<VTKFile type="UnstructuredGrid" version="1.0" byte_order="${LITTLE ? 'LittleEndian' : 'BigEndian'}" header_type="UInt32">\n`,
		'<UnstructuredGrid>\n',
		'<FieldData>\n',
		dataArray('Float64', 'TimeValue', new Float64Array([time]), ' NumberOfTuples="1"'), '\n',
		'</FieldData>\n',
		`<Piece NumberOfPoints="${cells.points.length / 3}" NumberOfCells="${cells.cells}">\n`,
		'<Points>\n', dataArray('Float64', 'Points', cells.points, ' NumberOfComponents="3"'), '\n</Points>\n',
		'<Cells>\n',
		dataArray('Int32', 'connectivity', vtk.connectivity), '\n',
		dataArray('Int32', 'offsets', vtk.offsets), '\n',
		dataArray('UInt8', 'types', vtk.types), '\n',
		'</Cells>\n',
		`<CellData${arrays.length ? ` Scalars="${xml(arrays[0].name)}"` : ''}>\n`,
		dataArray('Int32', 'Shape', shape), '\n',
	];
	for (const a of arrays) {
		const v = new Float64Array(cells.cells);
		for (let i = 0; i < cells.cells; i++) v[i] = a.values[cells.of[i]];
		out.push(dataArray('Float64', a.name, v), '\n');
	}
	out.push('</CellData>\n', '</Piece>\n', '</UnstructuredGrid>\n', '</VTKFile>\n');
	return out.join('');
}

/**
 * What one time of a run takes as a `.vtu` with these variables on its
 * cells, in bytes and to the byte: for whoever keeps a run's files under a
 * size, without writing one to weigh it.
 *
 * It is the grid of no cells at all with the same variables, written and
 * weighed -- which is every tag and every name, as the file has them -- and
 * what the scene's own numbers add to each array of it.
 *
 * @param {object} cells  `sceneCells`
 * @param {string[]} names  the variables' names
 */
export function vtuSize(cells, names) {
	const none = { points: new Float64Array(0), corners: new Uint32Array(0), starts: new Uint32Array(1), of: new Uint32Array(0), cells: 0 };
	const frame = new TextEncoder().encode(vtuOf(none, { time: 0, arrays: names.map((name) => ({ name, values: [] })) })).length;
	// An array's numbers in base64, after the four bytes that say how many they are.
	const packed = (bytes) => 4 * Math.ceil((bytes + 4) / 3);
	const more = (bytes) => packed(bytes) - packed(0);
	return frame + String(cells.points.length / 3).length - 1 + String(cells.cells).length - 1
		+ more(8 * cells.points.length) + more(4 * cells.corners.length) + more(4 * cells.cells) + more(cells.cells) + more(4 * cells.cells)
		+ names.length * more(8 * cells.cells);
}

/**
 * The list of a run's grids with their times: the file ParaView is given.
 *
 * @param {Array<{time: number, file: string}>} steps  each grid's file, by
 *   its name beside this one
 */
export function pvdOf(steps) {
	const out = [
		'<?xml version="1.0"?>\n',
		`<VTKFile type="Collection" version="0.1" byte_order="${LITTLE ? 'LittleEndian' : 'BigEndian'}">\n`,
		'<Collection>\n',
	];
	for (const s of steps) out.push(`<DataSet timestep="${String(s.time)}" group="" part="0" file="${xml(s.file)}"/>\n`);
	out.push('</Collection>\n', '</VTKFile>\n');
	return out.join('');
}

/** A cell of a table in text, quoted where it has to be. */
const cell = (v) => {
	const text = v == null ? '' : String(v);
	return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
};

/** A number as a page of text says it: to six digits. */
const said = (v) => (Number.isFinite(v) ? String(Number(v.toPrecision(6))) : String(v));

/** `1 time`, `61 times`. */
const many = (n, one, more = `${one}s`) => `${n.toLocaleString('en')} ${n === 1 ? one : more}`;

/** `2nd`, `3rd`, `11th`, `21st`. */
const nth = (n) => {
	const end = n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th';
	return `${n}${end}`;
};

/**
 * Which of a run's times a file holds, in a sentence: `61 times, from 0 to
 * 1e6 year`, and where they are not all of them, how they were chosen.
 *
 * @param {number[]} times  the times written
 * @param {number} of  how many output times the run has
 * @param {number} [stride]  every so many of them were written (`stepsWithin`
 *   in ../domain/scenevalues.js)
 * @param {(v: number) => string} [fmt]  how a time is written
 */
export function timesSaid(times, of, timeUnit, stride = 1, fmt = said) {
	const span = times.length > 1
		? `${many(times.length, 'time')}, from ${fmt(times[0])} to ${fmt(times[times.length - 1])} ${timeUnit}`
		: `one time, ${fmt(times[0])} ${timeUnit}`;
	if (times.length >= of || stride < 2) return span;
	return `${span}: every ${nth(stride)} of the run's ${of.toLocaleString('en')} output times, and the last`;
}

/**
 * A run on a scene as the files ParaView opens, to be put in one archive.
 *
 * @param {object} opts
 * @param {string} opts.title  what the scene is called
 * @param {object} opts.cells  `sceneCells`
 * @param {Array<{id: string, name: string, form: string, volume: number, shows: string}>} opts.rows
 *   the shapes, in the scene's order, as the table of them has each
 * @param {number[]} opts.times  the times written
 * @param {number} opts.of  how many output times the run has
 * @param {number} [opts.stride]  every so many of them are written
 * @param {string} opts.timeUnit
 * @param {Array<{name: string, what?: string, values: ArrayLike<number>[]}>} opts.variables
 *   each with a number a shape for every time of `times`, and what it is in
 *   words
 * @param {(v: number) => string} [opts.fmt]  how a time is written in words
 * @param {(done: number, of: number) => Promise<void>|void} [opts.onStep]
 *   told as each time is written, and waited for
 * @returns {Promise<Array<{name: string, text: string}>>}
 */
export async function paraviewFiles({ title, cells, rows, times, of, stride = 1, timeUnit, variables, fmt = said, onStep = null }) {
	const vtk = vtkCells(cells);
	const digits = Math.max(4, String(Math.max(0, times.length - 1)).length);
	const files = [];
	const steps = [];
	for (let k = 0; k < times.length; k++) {
		const file = `scene_${String(k).padStart(digits, '0')}.vtu`;
		steps.push({ time: times[k], file });
		files.push({ name: file, text: vtuOf(cells, { time: times[k], arrays: variables.map((v) => ({ name: v.name, values: v.values[k] })), vtk }) });
		if (onStep) await onStep(k + 1, times.length);
	}
	const table = [['shape', 'id', 'name', 'form', 'volume_m3', 'shows'].join(',')];
	rows.forEach((r, i) => table.push([i + 1, r.id, r.name, r.form, said(r.volume), r.shows].map(cell).join(',')));
	// A list of names and what each is: what each is starts two spaces past the longest name.
	const grids = `${steps[0]?.file ?? 'scene_0000.vtu'} ...`;
	const wide = 2 + Math.max(grids.length, ...variables.map((v) => v.name.length));
	const line = (name, what) => `  ${name.padEnd(wide)}${what}`;
	const readme = [
		title,
		'',
		'A scene of a compartment model with a run on it, written by Kompartment for',
		'ParaView.',
		'',
		'Open scene.pvd in ParaView and press Apply. The scene is drawn as solids.',
		'Choose what colours them in the list on the toolbar, and step through the',
		'times with the buttons beside it.',
		'',
		'The files',
		line('scene.pvd', `the list of the times: ${timesSaid(times, of, timeUnit, stride, fmt)}`),
		line(grids, 'the scene at each of them'),
		line('shapes.csv', 'the shapes: their numbers, names, forms, volumes, and what each shows'),
		'',
		'On every cell',
		line('Shape', 'the number of the shape the cell is a piece of, as shapes.csv has it'),
		...variables.map((v) => line(v.name, v.what ?? 'what the shape holds of it')),
		'',
		'A shape that holds nothing of a variable is not a number (NaN) in it, which',
		'ParaView draws in a colour of its own.',
		'',
		`Lengths are in metres: x east, y north, z up. Times are in ${timeUnit}, the unit`,
		'of the model. Every shape is made of cells that fill it -- a box of one, a',
		`round shape of ${cells.sides} about its axis -- and the cells of a shape add up to the`,
		'volume of the shape: a circle is written as the polygon as large as it, a',
		'little wider at its corners.',
		'',
	];
	return [
		{ name: 'scene.pvd', text: pvdOf(steps) },
		...files,
		{ name: 'shapes.csv', text: `${table.join('\r\n')}\r\n` },
		{ name: 'README.txt', text: readme.join('\r\n') },
	];
}

/** A name between a Tecplot file's double quotes: none of its own, and no line end. */
const quoted = (text) => String(text).replace(/["\\]/g, "'").replace(/\s+/g, ' ').trim();

/**
 * A number of a run as a Tecplot file has it: seven digits, which is what a
 * picture can show, and never not a number. In whichever way of writing it
 * is the shorter: 1.5e15 becquerel written out is sixteen digits, and a file
 * is a million such numbers.
 */
function amount(v) {
	if (!Number.isFinite(v)) return '0';
	const rounded = Number(v.toPrecision(7));
	const plain = String(rounded);
	if (plain.length <= 8) return plain;
	const powered = rounded.toExponential();
	return powered.length < plain.length ? powered : plain;
}

/** A coordinate as a Tecplot file has it: to a hundredth of a millimetre on a national grid, without the last digits' noise. */
const metres = (v) => String(Number(v.toPrecision(12)));

/** Numbers as lines of text, so many to a line: Tecplot reads no line past 32,000 characters. */
function lines(out, n, text, each = 8) {
	let line = '';
	for (let i = 0; i < n; i++) {
		line += (i % each ? ' ' : '') + text(i);
		if (i % each === each - 1 || i === n - 1) { out.push(line, '\n'); line = ''; }
	}
}

/**
 * Some of a scene's cells as a zone's own: their points numbered from one,
 * and each cell as the eight numbers of a brick -- a wedge with its third and
 * its sixth corner said twice, which is how Tecplot is told of one.
 */
function zoneCells(cells, keep) {
	const number = new Int32Array(cells.points.length / 3);
	const points = [];
	const bricks = [];
	const of = [];
	for (let i = 0; i < cells.cells; i++) {
		if (!keep(cells.of[i])) continue;
		const ids = cells.corners.subarray(cells.starts[i], cells.starts[i + 1]);
		for (const id of ids) {
			if (!number[id]) { points.push(id); number[id] = points.length; }
		}
		const n = Array.from(ids, (id) => number[id]);
		bricks.push(n.length === BRICK ? n : [n[0], n[1], n[2], n[2], n[3], n[4], n[5], n[5]]);
		of.push(cells.of[i]);
	}
	return { points, bricks, of };
}

/**
 * A scene and a run on it as one Tecplot data file (`.dat`), in text.
 *
 * The shapes that show something are a zone a time, all of one strand, so
 * that Tecplot steps through them as through a solution; every zone after
 * the first shares the first one's corners and cells. The shapes that show
 * nothing are one zone more, before them, of no time: there at every step.
 *
 * @param {object} opts
 * @param {string} opts.title
 * @param {object} opts.cells  `sceneCells`
 * @param {boolean[]} opts.shows  for each shape, whether it shows anything
 * @param {number[]} opts.times  the times written
 * @param {string} opts.timeUnit
 * @param {Array<{name: string, values: ArrayLike<number>[]}>} opts.variables
 *   each with a number a shape for every time of `times`
 * @param {string[]} [opts.notes]  lines said at the head of the file
 * @param {(v: number) => string} [opts.fmt]  how a time is written in a
 *   zone's name
 * @returns {string[]} the file in pieces, to be joined or written one by one
 */
export function tecplotOf({ title, cells, shows, times, timeUnit, variables, notes = [], fmt = amount }) {
	const out = [];
	for (const note of notes) out.push(`# ${String(note).replace(/\s+/g, ' ')}\n`);
	const names = ['X [m]', 'Y [m]', 'Z [m]', 'Shape', ...variables.map((v) => v.name)];
	const count = names.length;
	out.push(`TITLE = "${quoted(title)}"\n`);
	out.push(`VARIABLES = ${names.map((n) => `"${quoted(n)}"`).join(' ')}\n`);
	// In double: or a national grid's metres lose their decimals, and the least of the amounts are nought.
	const types = `DT=(${names.map(() => 'DOUBLE').join(' ')})`;
	const centred = `VARLOCATION=([4${count > 4 ? `-${count}` : ''}]=CELLCENTERED)`;
	const head = (name, z) => [
		`ZONE T="${quoted(name)}"\n`,
		` ZONETYPE=FEBRICK, NODES=${z.points.length}, ELEMENTS=${z.bricks.length}, DATAPACKING=BLOCK\n`,
		` ${centred}\n`,
		` ${types}\n`,
	];
	const geometry = (z) => {
		for (let axis = 0; axis < 3; axis++) lines(out, z.points.length, (i) => metres(cells.points[3 * z.points[i] + axis]), 5);
		lines(out, z.of.length, (i) => String(z.of[i] + 1), 16);
	};
	const connected = (z) => { for (const b of z.bricks) out.push(b.join(' '), '\n'); };

	let zones = 0;
	const still = zoneCells(cells, (s) => !shows[s]);
	if (still.bricks.length) {
		out.push(...head('Shapes that show nothing', still));
		if (count > 4) out.push(` PASSIVEVARLIST=[5${count > 5 ? `-${count}` : ''}]\n`);
		geometry(still);
		connected(still);
		zones++;
	}
	const moving = zoneCells(cells, (s) => !!shows[s]);
	if (moving.bricks.length) {
		const first = zones + 1;
		times.forEach((time, k) => {
			out.push(...head(`${fmt(time)} ${timeUnit}`, moving));
			out.push(` STRANDID=1, SOLUTIONTIME=${String(time)}\n`);
			if (k > 0) out.push(` VARSHARELIST=([1-4]=${first}), CONNECTIVITYSHAREZONE=${first}\n`);
			else geometry(moving);
			for (const v of variables) lines(out, moving.of.length, (i) => amount(v.values[k][moving.of[i]]));
			if (k === 0) connected(moving);
			zones++;
		});
	}
	return out;
}
