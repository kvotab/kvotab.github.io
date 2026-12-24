/**
 * A report (../domain/report.js) as a web page: one file, with everything in
 * it, that any browser opens and prints.
 *
 * Nothing in it is fetched and nothing in it runs. The equations are MathML,
 * which the browser sets itself, and break over lines between the pieces they
 * are written in, as they do in the tool (../ui/mathview.js); a piece too wide
 * for the page by itself is set smaller, by how many characters wide it is,
 * since there is no program here to measure it. The pictures are in it as
 * data, each as an image, so that the names and the styles inside one drawing
 * cannot reach another.
 *
 * It is a paper on a screen: light whatever the reader's theme, because it is
 * read beside the printed one, and the rules for the printer are the page's
 * own -- a table that goes over to the next page has its headings there too,
 * and no equation and no figure is cut in two.
 */

import { equationPieces, widthOf } from '../domain/formula.js';
import { escaped, mathmlText, unitPieces } from '../domain/mathtext.js';
import { NUMBERED } from '../domain/report.js';
import { plainly } from './reportparts.js';

const STYLE = `
:root { color-scheme: light; --ink: #16191d; --soft: #59616c; --line: #d6dade; --faint: #eceef0; --link: #1c5a97; }
* { box-sizing: border-box; }
html { background: #fff; color: var(--ink); -webkit-text-size-adjust: 100%; text-size-adjust: 100%; }
body { margin: 0; font: 17px/1.5 "STIX Two Text", Cambria, "Times New Roman", serif; }
main { max-width: 54rem; margin: 0 auto; padding: 3rem 1.5rem 5rem; }
h1, h2, h3, h4, .contents, .lead, caption, figcaption, .eq-n { font-family: system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif; }
h1 { font-size: 1.8rem; line-height: 1.2; margin: 0 0 .6rem; overflow-wrap: anywhere; }
h2, h3, h4 { line-height: 1.3; overflow-wrap: anywhere; scroll-margin-top: 1rem; }
h2 { font-size: 1.35rem; margin: 3rem 0 1rem; padding-top: .7rem; border-top: 1px solid var(--line); }
h3 { font-size: 1.1rem; margin: 2.2rem 0 .7rem; }
h4 { font-size: 1rem; margin: 1.8rem 0 .5rem; }
h2 > span, h3 > span, h4 > span { color: var(--soft); font-weight: 400; margin-right: .5em; }
p { margin: 0 0 .8rem; overflow-wrap: break-word; }
a { color: var(--link); text-decoration: none; }
a:hover { text-decoration: underline; }
code { font: .82em/1.4 ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; overflow-wrap: break-word; }
sup { line-height: 0; }
.k { white-space: nowrap; }
small { display: block; font-size: .85em; color: var(--soft); white-space: normal; }
.lead { display: grid; grid-template-columns: max-content 1fr; gap: .15rem 1rem; margin: 0; font-size: .875rem; color: var(--soft); }
.lead dt { grid-column: 1; }
.lead dd { margin: 0; }
.contents { margin: 2.2rem 0 0; font-size: .875rem; }
.contents ol { list-style: none; margin: 0; padding: 0; columns: 18rem; column-gap: 2.5rem; }
.contents li { break-inside: avoid; padding: .1rem 0 .1rem 3.2em; text-indent: -3.2em; overflow-wrap: anywhere; }
.contents li > a > span { display: inline-block; width: 3.2em; text-indent: 0; color: var(--soft); }
.contents .is-first { font-weight: 600; }
.contents .is-first:not(:first-child) { margin-top: .3rem; }
.contents .is-first span { font-weight: 400; }
.block { margin: 1.6rem 0 .5rem; }
.where { color: var(--soft); font-size: .92rem; padding-left: 1.5rem; }
.note { color: var(--soft); font-size: .875rem; }
math { font-family: "STIX Two Math", "Cambria Math", "Latin Modern Math", math; }
.math-word { font-family: "STIX Two Text", Cambria, "Times New Roman", serif; font-style: italic; }
.math-bold { font-weight: 700; }
.math-cases mtd { text-align: left; padding-block: .35em; }
.math-cases mtr:first-child > mtd { padding-top: 0; }
.math-cases mtr:last-child > mtd { padding-bottom: 0; }
.eq { display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: center; gap: 1rem; margin: .35rem 0 .45rem; padding-left: 1.5rem; scroll-margin-top: 1rem; }
.eq-body { overflow-x: auto; overflow-y: hidden; padding-left: 1.4em; text-indent: -1.4em; }
.eq-body math { margin-block: .22em; text-indent: 0; }
.eq-body.is-small { font-size: .85em; }
.eq-body.is-smaller { font-size: .68em; }
.eq-n { font-size: .875rem; color: var(--soft); }
.table { overflow-x: auto; margin: 1.4rem 0 1.6rem; scroll-margin-top: 1rem; }
table { border-collapse: collapse; font-size: .9rem; line-height: 1.4; min-width: 50%; border-bottom: 1.5px solid var(--ink); }
caption { caption-side: top; text-align: left; font-size: .875rem; padding: 0 0 .45rem; }
th, td { padding: .28rem .9rem .28rem 0; text-align: left; vertical-align: top; }
th:last-child, td:last-child { padding-right: 0; }
th { font-weight: 600; border-top: 1.5px solid var(--ink); border-bottom: 1px solid var(--ink); vertical-align: bottom; }
.is-plain tr:first-child > td { border-top: 1.5px solid var(--ink); }
.is-plain td:first-child { white-space: nowrap; color: var(--soft); }
tbody tr + tr > td { border-top: 1px solid var(--faint); }
.r { text-align: right; font-variant-numeric: tabular-nums; }
td.r { white-space: nowrap; }
figure { margin: 1.6rem 0; scroll-margin-top: 1rem; }
figure img { display: block; max-width: 100%; height: auto; margin: 0 auto; }
figcaption { font-size: .875rem; margin-top: .6rem; }
:target { background: #fff6d6; }
@media (max-width: 40rem) {
	main { padding: 1.5rem 1rem 3rem; }
	.eq, .where { padding-left: 0; }
}
@page { margin: 20mm 18mm; }
@media print {
	body { font-size: 10.5pt; }
	main { max-width: none; padding: 0; }
	a { color: inherit; }
	.eq-body, .table { overflow: visible; }
	:target { background: none; }
	h2, h3, h4, .block, caption { break-after: avoid; }
	h2 { margin-top: 2rem; }
	.eq, figure, tr, .is-short { break-inside: avoid; }
	thead { display: table-header-group; }
	p { orphans: 2; widows: 2; }
}
`;

/** How many characters wide a line of an equation may be, at full size and in the first of the two smaller prints. */
const WIDE = 88;
const WIDER = 104;

/** How many rows a table has that is kept on one page. */
const SHORT = 14;

/** A name as it is typed, which may go over to the next line after a point or an underscore. */
const typed = (name) => `<code>${escaped(name).replace(/[._](?=.)/g, '$&<wbr>')}</code>`;

const unitHtml = (unit) => unitPieces(unit).map(({ text, up }) => escaped(text) + (up ? `<sup>${escaped(up)}</sup>` : '')).join('');

/** Mathematics in a line, with the comma or the bracket after it: a browser may break a line between the two. */
function inLine(layout, next) {
	const math = mathmlText(layout, { block: false, small: true });
	const [close] = /^[,.:;)]+/.exec(typeof next === 'string' ? next : '') ?? [''];
	return close ? `<span class="k">${math}${close}</span>` : math;
}

/** A list of runs as HTML. */
function runs(list) {
	return list.map((r, i) => {
		if (typeof r === 'string') return escaped(list[i - 1]?.math ? r.replace(/^[,.:;)]+/, '') : r);
		if (r.b) return `<b>${runs(r.b)}</b>`;
		if (r.i) return `<i>${runs(r.i)}</i>`;
		if (r.code !== undefined) return typed(r.code);
		if (r.math) return inLine(r.math, list[i + 1]);
		if (r.unit !== undefined) return unitHtml(r.unit);
		if (r.up !== undefined) return `<sup>${escaped(r.up)}</sup>`;
		if (r.under) return `<small>${runs(r.under)}</small>`;
		if (r.to) return `<a href="#${r.to}">${NUMBERED[r.k]}\u00a0${r.n}</a>`;
		return '';
	}).join('');
}

function equation({ left, right, id, n }) {
	const pieces = equationPieces({ left, right });
	const wide = Math.max(...pieces.map(widthOf));
	const size = wide > WIDER ? ' is-smaller' : wide > WIDE ? ' is-small' : '';
	return `<div class="eq" id="${id}"><div class="eq-body${size}">${pieces.map((p) => mathmlText(p, { block: false })).join('<wbr>')}</div>`
		+ `<span class="eq-n">(${n})</span></div>`;
}

function table({ say, head, rows, align = [], id, n }) {
	const cell = (tag, c, i) => `<${tag}${align[i] === 'r' ? ' class="r"' : ''}${tag === 'th' ? ' scope="col"' : ''}>${runs(c)}</${tag}>`;
	return `<div class="table${rows.length <= SHORT ? ' is-short' : ''}" id="${id}"><table${head ? '' : ' class="is-plain"'}><caption><b>Table ${n}.</b> ${runs(say)}</caption>${
		head ? `<thead><tr>${head.map((c, i) => cell('th', c, i)).join('')}</tr></thead>` : ''}<tbody>${
		rows.map((row) => `<tr>${row.map((c, i) => cell('td', c, i)).join('')}</tr>`).join('\n')}</tbody></table></div>`;
}

/**
 * @param {object} report  from `reportOf`
 * @param {Map<string, {url: string, width: number}>} [pictures]  by the keys
 *   the report was told of: `url` the picture itself, as a `data:` address,
 *   and `width` how wide it is at its own size, in pixels
 * @returns {string}
 */
export function reportHtml({ title, lead, body }, pictures = new Map()) {
	const contents = body.filter((node) => node.k === 'head' && node.level < 3);
	const write = (node) => {
		switch (node.k) {
			case 'head': return `<h${node.level + 1} id="${node.id}"><span>${node.n}</span>${runs(node.say)}</h${node.level + 1}>`;
			case 'para': return `<p${node.as ? ` class="${node.as}"` : ''}>${runs(node.say)}</p>`;
			case 'eq': return equation(node);
			case 'table': return table(node);
			case 'items': return `<ul>${node.items.map((item) => `<li>${runs(item)}</li>`).join('')}</ul>`;
			case 'figure': {
				const picture = pictures.get(node.key);
				return picture ? `<figure id="${node.id}"><img src="${escaped(picture.url)}" width="${Math.round(picture.width)}" alt="${escaped(plainly(node.say))}">`
					+ `<figcaption><b>Figure ${node.n}.</b> ${runs(node.say)}</figcaption></figure>` : '';
			}
			default: return '';
		}
	};
	return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escaped(title)}</title>
<style>${STYLE}</style>
</head>
<body>
<main>
<h1>${escaped(title)}</h1>
<dl class="lead">${lead.map(([what, say]) => `<dt>${escaped(what)}</dt><dd>${runs(say)}</dd>`).join('')}</dl>
<nav class="contents" aria-label="Contents"><ol>${contents.map((h) => `<li${h.level === 1 ? ' class="is-first"' : ''}><a href="#${h.id}"><span>${h.n}</span>${runs(h.say)}</a></li>`).join('')}</ol></nav>
${body.map(write).join('\n')}
</main>
</body>
</html>
`;
}
