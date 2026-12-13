/**
 * A run on a scene, saved whole: as a moving picture, and as the files
 * ParaView and Tecplot open.
 *
 * A picture of a scene is one time of the run (./sceneview.js saves that).
 * These are all of its times:
 *
 *   - **a moving picture** (`animationOf`): the picture as it stands -- its
 *     view, its nuclide, its scale -- painted at each time the play button
 *     would show and written as an animated GIF (../io/gif.js), which a page,
 *     a slide and a mail all play;
 *   - **the scene itself, for a program that draws solids** (`runFile`):
 *     every shape as the cells that fill it (../domain/scenecells.js), with
 *     what it holds of every nuclide at every time written on them
 *     (../io/scenefiles.js). There the picture is the program's to make --
 *     cut anywhere, coloured by any nuclide, measured -- so what is written
 *     is not what is on show but everything the shapes show.
 *
 * **A file has a size it is kept under** (`BYTES_MOST`). ParaView's format
 * says the cells again at every time, and a text file says every number in a
 * dozen characters: a scene of thousands of shapes with a run of a thousand
 * times would be gigabytes, made in a browser's memory. Past the limit the
 * run's times are thinned, the first and the last kept; and where that would
 * leave too few to follow (`TIMES_LEAST`), the file is of the nuclide on show
 * alone. Nor does a file hold more times than `TIMES_MOST`, which is past
 * what the programs step through with any ease and short of what an archive
 * holds as files. What was written is said, in the file and to whoever saved
 * it.
 */

import { sceneCells } from '../domain/scenecells.js';
import { volumeOf } from '../domain/scenegeom.js';
import { sceneVariables, variableValues, variableGroups, stepsWithin } from '../domain/scenevalues.js';
import { paraviewFiles, tecplotOf, timesSaid, vtuSize } from '../io/scenefiles.js';
import { Colours, GifWriter } from '../io/gif.js';
import { zip } from '../io/zip.js';

/** What a run on a scene is saved as, besides a picture of one of its times. */
export const RUN_KINDS = {
	gif: { label: 'Animation (GIF)', extension: 'gif', mime: 'image/gif', words: 'animation' },
	paraview: { label: 'For ParaView', extension: 'zip', mime: 'application/zip', words: 'ParaView' },
	tecplot: { label: 'For Tecplot', extension: 'dat', mime: 'text/plain', words: 'Tecplot' },
};

/** What a file of a run may come to before it is packed, in bytes, and the fewest times one is thinned to before it is of one nuclide instead. */
export const BYTES_MOST = 128e6;
export const TIMES_LEAST = 24;

/** The most times a file holds, however small each is: a time is a file of an archive, which holds 65,535, or a zone of a text file. */
export const TIMES_MOST = 10000;

/** How many of a moving picture's times its colours are chosen from. */
const COLOUR_TIMES = 40;

/** How long the last picture of a moving one stays before it starts again, in milliseconds. */
const LAST_MS = 1500;

/**
 * Lets the page draw, and hear whoever is at it, between two pieces of long
 * work. By a message and not a timer: a page that is not looked at is let
 * run its timers once a second, and a run of 240 times would take four
 * minutes to save.
 */
export function breathe() {
	return new Promise((done) => {
		const channel = new MessageChannel();
		channel.port1.onmessage = () => { channel.port1.close(); done(); };
		channel.port2.postMessage(0);
	});
}

/**
 * A run as a moving picture.
 *
 * @param {object} opts
 * @param {number} opts.width  of the picture, in pixels of the page
 * @param {number} opts.height
 * @param {number} opts.scale  dots a pixel
 * @param {string} opts.background  the ground's colour
 * @param {number[]} opts.steps  the output times shown, in order
 * @param {(ctx: CanvasRenderingContext2D, k: number) => boolean|void} opts.paint
 *   paints the picture at output time `k`; false where it cannot
 * @param {number} opts.ms  how long each stays
 * @param {(done: number, of: number) => void} [opts.onStep]
 * @param {HTMLCanvasElement} [opts.canvas]  what the pictures are painted
 *   on: one of the page's own, made for it, unless a test hands one in
 * @returns {Promise<Blob>}
 */
export async function animationOf({ width, height, scale, background, steps, paint, ms, onStep = null, canvas = document.createElement('canvas') }) {
	canvas.width = Math.round(width * scale);
	canvas.height = Math.round(height * scale);
	const ctx = canvas.getContext('2d', { willReadFrequently: true });
	const pictureAt = (k) => {
		ctx.setTransform(scale, 0, 0, scale, 0, 0);
		ctx.fillStyle = background;
		ctx.fillRect(0, 0, width, height);
		if (paint(ctx, k) === false) throw new Error('The picture could not be drawn.');
		return ctx.getImageData(0, 0, canvas.width, canvas.height).data;
	};
	// One list of colours for every picture, chosen from some of them spread
	// over the run: a colour of a time between two of those is near one of
	// theirs, and 255 are too few for each time to have its own anyway.
	const colours = new Colours();
	for (const j of stepsWithin(steps.length, 1, COLOUR_TIMES).steps) {
		colours.add(pictureAt(steps[j]));
		await breathe();
	}
	const writer = new GifWriter({ width: canvas.width, height: canvas.height, colours: colours.list() });
	for (let j = 0; j < steps.length; j++) {
		writer.add(pictureAt(steps[j]), j === steps.length - 1 && steps.length > 1 ? LAST_MS : ms);
		onStep?.(j + 1, steps.length);
		await breathe();
	}
	return new Blob([writer.end()], { type: RUN_KINDS.gif.mime });
}

/** A series a shape shows, as a table says it: `Vault.Waste [p3]`. */
function seriesText(ref) {
	const index = Object.values(ref.index ?? {});
	return `${ref.block}${index.length ? ` [${index.join(', ')}]` : ''}`;
}

/**
 * Which of the variables and which of the times a file holds, kept under
 * `BYTES_MOST`: every variable at every time where that fits; else every
 * variable at fewer times; and where that would be fewer than `TIMES_LEAST`,
 * the variable on show alone.
 *
 * @param {object[]} variables  `sceneVariables`
 * @param {number} times  how many output times the run has
 * @param {(variables: object[]) => {once: number, each: number}} sizeOf
 *   what a file of these variables takes once, and for each time
 * @param {string|null} shown  the nuclide on show
 * @param {number} [most]  the size it is kept under, in bytes
 * @returns {{variables: object[], steps: number[], stride: number, alone: boolean}}
 */
export function fitRun(variables, times, sizeOf, shown, most = BYTES_MOST) {
	const within = (list) => {
		const { once, each } = sizeOf(list);
		const fit = stepsWithin(times, each, Math.max(each, most - once));
		return fit.steps.length > TIMES_MOST ? stepsWithin(times, 1, TIMES_MOST) : fit;
	};
	const all = within(variables);
	if (all.steps.length >= Math.min(times, TIMES_LEAST) || variables.length < 2) return { variables, ...all, alone: false };
	const one = [variables.find((v) => v.nuclide === shown) ?? variables[0]];
	return { variables: one, ...within(one), alone: true };
}

/**
 * A run on a scene as a file for ParaView or for Tecplot.
 *
 * @param {'paraview'|'tecplot'} kind
 * @param {object} opts
 * @param {string} opts.name  what the scene is called
 * @param {object[]} opts.shapes
 * @param {(shape: object) => string} opts.labelOf  what a shape is called
 * @param {{t: ArrayLike<number>, outputs: object[], column: Function, ready?: Function, sumsReady?: Function}} opts.results
 * @param {string} opts.timeUnit
 * @param {'amount'|'volume'} opts.per
 * @param {string|null} opts.shown  the nuclide on show
 * @param {(v: number) => string} [opts.fmt]  how a time is written in words
 * @param {(done: number, of: number) => void} [opts.onStep]
 * @param {number} [opts.most]  the size the file is kept under before it is
 *   packed, in bytes: `BYTES_MOST` unless a test says otherwise
 * @returns {Promise<{blob: Blob, said: string}>} the file, and what it holds
 *   in a sentence
 */
export async function runFile(kind, { name, shapes, labelOf, results, timeUnit, per, shown, fmt, onStep = null, most = BYTES_MOST }) {
	const times = results.t.length;
	const made = sceneVariables(results.outputs, shapes, per);
	// The whole of what is written, here before any of it is: added up where the run is, below, where it can
	// (`sumsReady`); else every series it is made of, of which one that has not arrived reads as not a number.
	if (!results.sumsReady) await results.ready?.(made.needs);
	const cells = sceneCells(shapes);
	const shows = shapes.map((s) => !!s.series?.length);
	let showing = 0;
	for (let i = 0; i < cells.cells; i++) if (shows[cells.of[i]]) showing++;
	const sizeOf = kind === 'paraview'
		? (list) => ({ once: 0, each: vtuSize(cells, list.map((v) => v.name)) })
		// A number of a text file is at most thirteen characters and what parts it from the next; a time has a head
		// besides, which names every variable's kind, and the scene is said once, three numbers a point and nine a cell.
		: (list) => ({ once: 60 * cells.points.length / 3 + 70 * cells.cells + 2000, each: 14 * list.length * showing + 260 + 7 * list.length });
	const fit = fitRun(made.variables, times, sizeOf, shown, most);
	const at = fit.steps.map((k) => results.t[k]);
	// A group a shape and a variable written, those alone: no series of the run comes here.
	const summed = results.sumsReady ? await results.sumsReady(fit.variables.flatMap((v) => variableGroups(shapes, v))) : null;
	const variables = fit.variables.map((v, i) => ({
		name: v.name, what: v.what,
		values: variableValues(shapes, v, results.column, times, per, fit.steps,
			summed ? summed.slice(i * shapes.length, (i + 1) * shapes.length) : null),
	}));
	const of = fit.alone
		? `with ${variables[0].name} alone: all ${made.variables.length} variables would make the file too large`
		: `with ${variables.length === 1 ? variables[0].name : `${variables.length} variables`}`;
	const said = `${timesSaid(at, times, timeUnit, fit.stride, fmt)}, ${of}`;
	const step = async (done, total) => { onStep?.(done, total); await breathe(); };
	if (kind === 'paraview') {
		const rows = shapes.map((s) => ({
			id: s.id, name: labelOf(s), form: s.form, volume: volumeOf(s), shows: (s.series ?? []).map(seriesText).join('; '),
		}));
		const files = await paraviewFiles({
			title: name, cells, rows, times: at, of: times, stride: fit.stride, timeUnit, variables, fmt, onStep: step,
		});
		const encoder = new TextEncoder();
		const entries = [];
		// Each as bytes as soon as it is made, and its text let go: a run's worth of both is twice the memory.
		while (files.length) {
			const f = files.shift();
			entries.push({ name: f.name, bytes: encoder.encode(f.text) });
		}
		// Every entry packed: the allowance `zip` keeps to is this page's own reader's, which these are not for.
		const bytes = await zip(entries, { modified: new Date(), inflateLimit: Infinity });
		return { blob: new Blob([bytes], { type: RUN_KINDS.paraview.mime }), said };
	}
	const pieces = tecplotOf({
		title: name,
		cells,
		shows,
		times: at,
		timeUnit,
		variables,
		fmt,
		notes: [
			`${name}: a scene of a compartment model with a run on it, written by Kompartment for Tecplot.`,
			`${timesSaid(at, times, timeUnit, fit.stride, fmt)}.`,
			'Lengths are in metres: x east, y north, z up. Shape is the number of the shape a cell is a piece of, in the order of the scene.',
			'A shape that holds nothing of a variable is 0 in it.',
		],
	});
	await step(1, 1);
	return { blob: new Blob(pieces, { type: RUN_KINDS.tecplot.mime }), said };
}
