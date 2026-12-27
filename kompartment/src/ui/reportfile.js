/**
 * Makes the file of a report (../domain/report.js): its pictures first, then
 * its text, then the text set by the writer of the format asked for
 * (../io/reportdocx.js, reporthtml.js and reporttex.js).
 *
 * The pictures are drawn for it, not taken off the screen: on a page that is
 * in the document and out of sight, as wide as paper has room for and in the
 * colours of paper. A dark theme, a diagram zoomed in to one corner of itself
 * and a chart as high as a phone leaves it are the screen's own business. What
 * is drawn is what the screen has: the same lines on the same axes, and the
 * diagrams with what the model's own view shows on them.
 *
 * A web page has its pictures as SVG, sharp at any size. Word reads SVG only
 * in some of its versions and LaTeX not at all, so those two have PNG.
 */

import * as ed from '../domain/edit.js';
import { reportOf } from '../domain/report.js';
import { GraphEditor } from './graph.js';
import { el } from './parts.js';
import { rasterise } from './picture.js';

/** How high a chart is on the page: of one panel, and of each of several, as far as a page reaches. */
const PANEL = { alone: 460, each: 260, feet: 40, most: 1120 };
/** A diagram as a bitmap: across at least so many pixels, for print, and never more in all than a browser will draw. */
const SHARP = 2400;
const MOST_PIXELS = 16e6;
/** How long the page is let wait for a stretch of this, in milliseconds. */
const STRETCH = 50;

/** What a report can be written as: the end of the file's name, and what `saveExport` in ./app.js calls it. */
export const REPORT_FILES = { docx: 'docx', html: 'html', tex: 'zip' };

/**
 * @param {object} of
 * @param {object} of.project  the model, with the values of its data file in
 *   it; it is not changed
 * @param {'docx'|'html'|'tex'} of.format
 * @param {string[]} of.parts  keys of `REPORT_PARTS` in ../domain/reportcontents.js
 * @param {string} of.name  what the file is called, less its ending
 * @param {object|null} [of.results]  the run, as `reportOf` takes it
 * @param {{panels: number, draw: (host: HTMLElement) => object, legend?: object[]}|null} [of.chart]
 *   what is on the Chart tab: `draw` puts it in another box and returns what
 *   can `savePicture` and `destroy`; `panels` is 0 for one of a height of its own
 * @param {string} [of.made]  what it was made with
 * @param {(says: string) => void} [of.tell]  told how far it has come
 * @returns {Promise<{name: string, body: string|Uint8Array, kind: string, figures: number, equations: number}>}
 */
export async function reportFile({ project, format, parts, name, results = null, chart = null, made = '', tell = () => {} }) {
	const web = format === 'html';
	const pictures = new Map();
	const keep = async (key, blob, width, height) => {
		pictures.set(key, web ? { url: await addressOf(blob), width, height }
			: { png: new Uint8Array(await blob.arrayBuffer()), width, height });
	};
	if (parts.includes('diagrams')) await diagrams(project, web, keep, tell);
	if (chart && results && parts.includes('results')) await chartPicture(chart, web, keep);
	tell('Writing the report…');
	await breath();
	return writeReport(reportOf(project, { parts, results, made, pictures }), { format, name, pictures });
}

/**
 * A report as a file, by the writer of its format: a model's, with its
 * pictures, or the record of a verification
 * (../domain/verificationreport.js), which has none.
 *
 * @param {{title: string, lead: Array, body: object[]}} report
 * @param {{format: 'docx'|'html'|'tex', name: string, pictures?: Map}} how
 * @returns {Promise<{name: string, body: string|Uint8Array, kind: string, figures: number, equations: number}>}
 */
export async function writeReport(report, { format, name, pictures = new Map() }) {
	const { body } = report;
	const done = {
		name: `${name}.${REPORT_FILES[format]}`, kind: REPORT_FILES[format],
		figures: body.filter((n) => n.k === 'figure').length, equations: body.filter((n) => n.k === 'eq').length,
	};
	if (format === 'html') {
		const { reportHtml } = await import('../io/reporthtml.js');
		return { ...done, body: reportHtml(report, pictures) };
	}
	if (format === 'docx') {
		const { reportDocx } = await import('../io/reportdocx.js');
		return { ...done, body: await reportDocx(report, pictures) };
	}
	const [{ reportTex }, { zip }] = await Promise.all([import('../io/reporttex.js'), import('../io/zip.js')]);
	const files = [];
	const beside = new Map(body.filter((n) => n.k === 'figure').map((n) => {
		const file = `figures/figure${n.n}.png`;
		files.push({ name: file, bytes: pictures.get(n.key).png });
		return [n.key, { ...pictures.get(n.key), file }];
	}));
	const text = new TextEncoder().encode(reportTex(report, beside));
	return { ...done, body: await zip([{ name: `${name}.tex`, bytes: text }, ...files]) };
}

/** Lets the page answer for a moment. Not a frame: a tab that is out of sight has none. */
const breath = () => new Promise((resolve) => { setTimeout(resolve); });

/** A picture as an address that holds all of it. */
function addressOf(blob) {
	return new Promise((resolve, reject) => {
		const reader = new FileReader();
		reader.onload = () => resolve(reader.result);
		reader.onerror = () => reject(reader.error);
		reader.readAsDataURL(blob);
	});
}

/** A box on the page nobody sees, as wide as paper has room for. */
function paper(className) {
	const box = el('div', { className });
	const page = el('div', { className: 'paper is-paper', inert: true, 'aria-hidden': 'true' }, box);
	document.body.append(page);
	return { box, away: () => page.remove() };
}

/** The diagram of the model and of every sub-system that has something on it. */
async function diagrams(project, web, keep, tell) {
	const { box, away } = paper('graph-host');
	const editor = new GraphEditor(box);
	try {
		// A copy, since the blocks that have no place on a diagram yet are given one.
		const own = structuredClone(project);
		const paths = ['', ...ed.systems(own)];
		editor.setProject(own);
		let since = performance.now();
		for (const [i, path] of paths.entries()) {
			if (performance.now() - since > STRETCH) {
				tell(`Drawing the diagrams, ${i + 1} of ${paths.length}…`);
				await breath();
				since = performance.now();
			}
			editor.system = path;
			editor.render();
			const made = editor.picture();
			if (!made) continue;
			const { text, width, height, opaque } = made;
			await keep(`diagram:${path}`, web ? new Blob([text], { type: 'image/svg+xml' })
				: await rasterise(text, {
					width, height, background: opaque,
					scale: Math.min(4, Math.max(2, SHARP / width), Math.sqrt(MOST_PIXELS / (width * height))),
				}), width, height);
		}
	} finally {
		editor.destroy();
		away();
	}
}

/** The chart, or the pictures of a sample in its place, at a page's width. */
async function chartPicture({ panels, draw, legend }, web, keep) {
	const { box, away } = paper('paper-chart');
	const high = panels > 1 ? Math.min(PANEL.most, PANEL.feet + panels * PANEL.each) : PANEL.alone;
	if (panels) box.style.height = `${high}px`;
	const view = draw(box);
	try {
		const scale = 3;
		let blob = null;
		const { width, height } = await view.savePicture(web ? 'svg' : 'png', {
			scale, legend, give: async (kind, file, made) => { blob = await made; },
		});
		// A bitmap is told of by its own pixels.
		const by = web ? 1 : scale;
		await keep('chart', blob, width / by, height / by);
	} finally {
		view.destroy();
		away();
	}
}
