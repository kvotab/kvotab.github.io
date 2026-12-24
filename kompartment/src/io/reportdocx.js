/**
 * A report (../domain/report.js) as a Word document that can be worked on.
 *
 * Everything in it is Word's own rather than a picture or a copy of it, since
 * a report leaves here to become part of another one: the equations are
 * Word's mathematics, which can be edited and which Word breaks over lines;
 * the headings are its headings, numbered by its list; captions and equation
 * numbers are its fields, and every "Table 3" in the text a reference to one,
 * so that they follow when something is put in or taken out (select all, F9).
 * What each field comes to is written in it already, so that nothing has to be
 * brought up to date before it can be read, and Word asks nothing on opening.
 *
 * An equation stands in a table without lines, with its number in the column
 * beside it. Word has no numbered equation of its own that breaks over lines.
 */

import { relation } from '../domain/formula.js';
import { escaped, omml, unitPieces } from '../domain/mathtext.js';
import { NUMBERED } from '../domain/report.js';
import { columnsOf, plainly } from './reportparts.js';
import { zip } from './zip.js';

const NS = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:m="http://schemas.openxmlformats.org/officeDocument/2006/math" '
	+ 'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';
const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const TYPE = 'application/vnd.openxmlformats-officedocument.wordprocessingml';

/** The paper, an A4, and what is left of it between the margins; in twentieths of a point. */
const PAPER = { wide: 11906, high: 16838, side: 1247, top: 1304 };
const ACROSS = PAPER.wide - 2 * PAPER.side;
/** Pictures are measured in 635ths of that, and a pixel is 9,525 of them. */
const EMU = 635;
const PIXEL = 9525;
/** The room the number of an equation has, and how far in the equation itself stands. */
const BESIDE = 760;
const INDENT = 340;

/** What XML has no way to say, taken out of what a person has typed. */
const said = (text) => {
	const clean = String(text).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '');
	return escaped(clean.toWellFormed?.() ?? clean);
};

const run = (text, props = '') => (text === '' ? '' : `<w:r>${props ? `<w:rPr>${props}</w:rPr>` : ''}<w:t xml:space="preserve">${said(text)}</w:t></w:r>`);

/**
 * A field, with what it comes to written in it. In its long form: there are
 * readers that show nothing of the short one, `w:fldSimple`.
 */
const mark = (type) => `<w:r><w:fldChar w:fldCharType="${type}"/></w:r>`;
const field = (what, inside) => `${mark('begin')}<w:r><w:instrText xml:space="preserve"> ${escaped(what)} </w:instrText></w:r>${mark('separate')}${inside}${mark('end')}`;

/** What a run has on, written in the order the format wants. */
function props({ bold, slanted, code, small, up, down }) {
	return `${code ? '<w:rStyle w:val="Code"/>' : ''}${bold ? '<w:b/>' : ''}${slanted ? '<w:i/>' : ''}${small ? '<w:color w:val="59616C"/><w:sz w:val="16"/>' : ''}${
		up || down ? `<w:vertAlign w:val="${up ? 'superscript' : 'subscript'}"/>` : ''}`;
}

/**
 * A symbol in the text, as text: slanted, with its subscript lowered. It has
 * the size and the face of the line it stands in then, and is there in a
 * reader that shows nothing of Word's mathematics, as macOS's own preview.
 * Null for one that is more than that.
 */
function symbol(n, on) {
	if (n.k === 'letter') return run(n.text, props({ ...on, slanted: true }));
	if (n.k !== 'name' || n.pre || (n.sup && n.sub.length) || !n.sub.every((s) => s.k === 'word' || s.k === 'letter')) return null;
	const below = n.sub.map((s, i) => (i ? run(',', props({ ...on, down: true })) : '') + run(s.text, props({ ...on, down: true, slanted: s.k === 'letter' }))).join('');
	return run(n.base, props({ ...on, slanted: !n.upright, bold: on.bold || n.bold })) + below + (n.sup ? run(n.sup, props({ ...on, up: true })) : '');
}

/** A list of runs as what stands in a paragraph. */
function runs(list, on = {}) {
	return list.map((r) => {
		if (typeof r === 'string') return run(r, props(on));
		if (r.b) return runs(r.b, { ...on, bold: true });
		if (r.i) return runs(r.i, { ...on, slanted: true });
		if (r.code !== undefined) return run(r.code, props({ ...on, code: true }));
		if (r.math) return symbol(r.math, on) ?? `<m:oMath>${omml(r.math)}</m:oMath>`;
		if (r.unit !== undefined) return unitPieces(r.unit).map(({ text, up }) => run(text, props(on)) + (up ? run(up, props({ ...on, up: true })) : '')).join('');
		if (r.up !== undefined) return run(r.up, props({ ...on, up: true }));
		if (r.under) return `<w:r><w:br/></w:r>${runs(r.under, { ...on, small: true })}`;
		if (r.to) return reference(r, props(on));
		return '';
	}).join('');
}

/** "Table 3", which is what is marked at the table; of an equation only the number is, for the brackets round it there. */
function reference({ to, k, n }, on) {
	const whole = k !== 'eq';
	return `${whole ? '' : run(`${NUMBERED[k]}\u00a0`, on)}${field(`REF _Ref_${to} \\h`, run(whole ? `${NUMBERED[k]}\u00a0${n}` : String(n), on))}`;
}

const paragraph = (style, inside, more = '') => `<w:p><w:pPr><w:pStyle w:val="${style}"/>${more}</w:pPr>${inside}</w:p>`;

/**
 * @param {object} report  from `reportOf`
 * @param {Map<string, {png: Uint8Array, width: number, height: number}>} [pictures]
 *   by the keys the report was told of: a picture as PNG, and how large it is
 *   at its own size, in pixels
 * @returns {Promise<Uint8Array>} the file
 */
export async function reportDocx({ title, lead, body, at = new Date() }, pictures = new Map()) {
	const media = [];
	let marks = 0;
	/** Something a reference or the contents can go to. */
	const marked = (name, inside) => `<w:bookmarkStart w:id="${++marks}" w:name="${name}"/>${inside}<w:bookmarkEnd w:id="${marks}"/>`;
	const caption = (node, above) => paragraph('Caption', marked(`_Ref_${node.id}`, run(`${NUMBERED[node.k]}\u00a0`) + field(`SEQ ${NUMBERED[node.k]} \\* ARABIC`, run(String(node.n))))
		+ run('. ') + runs(node.say, { plain: true }), above ? '<w:keepNext/>' : '');

	const equations = (nodes, holds) => `<w:tbl><w:tblPr><w:tblW w:w="${ACROSS}" w:type="dxa"/><w:tblLayout w:type="fixed"/><w:tblCellMar><w:left w:w="0" w:type="dxa"/><w:right w:w="0" w:type="dxa"/></w:tblCellMar></w:tblPr>`
		+ `<w:tblGrid><w:gridCol w:w="${ACROSS - BESIDE}"/><w:gridCol w:w="${BESIDE}"/></w:tblGrid>${nodes.map(({ left, right, id, n }) => '<w:tr><w:trPr><w:cantSplit/></w:trPr>'
			+ `<w:tc><w:tcPr><w:tcW w:w="${ACROSS - BESIDE}" w:type="dxa"/><w:tcMar><w:left w:w="${INDENT}" w:type="dxa"/></w:tcMar><w:vAlign w:val="center"/></w:tcPr>${paragraph('Equation', `<m:oMathPara><m:oMathParaPr><m:jc m:val="left"/></m:oMathParaPr><m:oMath>${
				omml(relation('=', left, right))}</m:oMath></m:oMathPara>`, holds ? '<w:keepNext/>' : '')}</w:tc>`
			+ `<w:tc><w:tcPr><w:tcW w:w="${BESIDE}" w:type="dxa"/><w:vAlign w:val="center"/></w:tcPr>${paragraph('Equation', run('(') + marked(`_Ref_${id}`, field('SEQ Equation \\* ARABIC', run(String(n)))) + run(')'),
				`${holds ? '<w:keepNext/>' : ''}<w:jc w:val="right"/>`)}</w:tc></w:tr>`).join('')}</w:tbl>`;

	const table = (node) => {
		const { head, rows, align = [] } = node;
		const { widths } = columnsOf(node, { across: ACROSS, char: 98, gap: 200 });
		const wide = widths.reduce((a, b) => a + b, 0);
		const row = (cells, isHead, last) => `<w:tr><w:trPr><w:cantSplit/>${isHead ? '<w:tblHeader/>' : ''}</w:trPr>${cells.map((c, i) => `<w:tc><w:tcPr><w:tcW w:w="${widths[i]}" w:type="dxa"/>${isHead ? `<w:tcBorders>${line('bottom', 6)}</w:tcBorders><w:vAlign w:val="bottom"/>` : ''}</w:tcPr>${
			paragraph('TableText', runs(c, { bold: isHead }), `${last ? '' : '<w:keepNext/>'}${align[i] === 'r' ? '<w:jc w:val="right"/>' : ''}`)}</w:tc>`).join('')}</w:tr>`;
		// A short one is kept on one page, by every row holding on to the next.
		const short = rows.length <= 12;
		return `${caption(node, true)}<w:tbl><w:tblPr><w:tblStyle w:val="ReportTable"/><w:tblW w:w="${wide}" w:type="dxa"/><w:tblLook w:val="${head ? '0020' : '0000'}" w:firstRow="${head ? 1 : 0}" w:lastRow="0" w:firstColumn="0" w:lastColumn="0" w:noHBand="1" w:noVBand="1"/></w:tblPr>`
			+ `<w:tblGrid>${widths.map((w) => `<w:gridCol w:w="${w}"/>`).join('')}</w:tblGrid>${head ? row(head, true, false) : ''}${rows.map((r, i) => row(r, false, !short || i === rows.length - 1)).join('')}</w:tbl>`;
	};

	const figure = (node) => {
		const picture = pictures.get(node.key);
		if (!picture) return '';
		media.push(picture.png);
		const no = media.length;
		const scale = Math.min(1, ACROSS * EMU / (picture.width * PIXEL), 10800 * EMU / (picture.height * PIXEL));
		const [cx, cy] = [picture.width, picture.height].map((px) => Math.round(px * PIXEL * scale));
		const says = said(plainly(node.say));
		return paragraph('Figure', `<w:r><w:drawing><wp:inline xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/>`
			+ `<wp:docPr id="${no}" name="Figure ${node.n}" descr="${says}"/><a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture">`
			+ `<pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:nvPicPr><pic:cNvPr id="${no}" name="figure${no}.png"/><pic:cNvPicPr/></pic:nvPicPr>`
			+ `<pic:blipFill><a:blip r:embed="rIdP${no}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic>`
			+ '</a:graphicData></a:graphic></wp:inline></w:drawing></w:r>', '<w:keepNext/>') + caption(node, false);
	};

	const out = [];
	for (let i = 0; i < body.length; i++) {
		const node = body[i];
		// Room after a table is the next paragraph's to have: a table has none of its own.
		const after = body[i - 1]?.k === 'table' ? '<w:spacing w:before="180"/>' : '';
		if (node.k === 'head') out.push(paragraph(`Heading${node.level}`, marked(`_Toc_${node.id}`, runs(node.say))));
		else if (node.k === 'para') out.push(paragraph({ block: 'Block', where: 'Where', note: 'Note' }[node.as] ?? 'BodyText', runs(node.say), after));
		else if (node.k === 'items') out.push(...node.items.map((item) => paragraph('ListBullet', runs(item))));
		else if (node.k === 'table') out.push(table(node));
		else if (node.k === 'figure') out.push(figure(node));
		else if (node.k === 'eq') {
			// Those that follow one another are rows of one table: two tables with nothing between them become one in Word.
			let to = i;
			while (body[to + 1]?.k === 'eq') to++;
			out.push(equations(body.slice(i, to + 1), body[to + 1]?.as === 'where'));
			i = to;
		}
	}

	const contents = body.filter((node) => node.k === 'head' && node.level < 3);
	const entry = (h, i) => paragraph(`TOC${h.level}`, `${i ? '' : `${mark('begin')}<w:r><w:instrText xml:space="preserve"> TOC \\o "1-2" \\h \\z \\u </w:instrText></w:r>${mark('separate')}`}`
		+ `<w:hyperlink w:anchor="_Toc_${h.id}" w:history="1">${run(h.n)}<w:r><w:tab/></w:r>${runs(h.say)}</w:hyperlink>${i === contents.length - 1 ? mark('end') : ''}`);

	const document = `${HEAD}<w:document ${NS}><w:body>${paragraph('Title', run(title))}${
		lead.map(([what, say]) => paragraph('Lead', run(`${what}: `) + runs(say))).join('')}${paragraph('ContentsHead', run('Contents'))}${contents.map(entry).join('')}${out.join('')}`
		// The last thing in a document has to be a paragraph, and a table is none.
		+ `${['table', 'eq'].includes(body.at(-1)?.k) ? '<w:p/>' : ''}<w:sectPr><w:footerReference w:type="default" r:id="rIdFoot"/><w:pgSz w:w="${PAPER.wide}" w:h="${PAPER.high}"/>`
		+ `<w:pgMar w:top="${PAPER.top}" w:right="${PAPER.side}" w:bottom="${PAPER.top}" w:left="${PAPER.side}" w:header="680" w:footer="680" w:gutter="0"/></w:sectPr></w:body></w:document>`;

	const author = lead.find(([what]) => what === 'Author');
	const relation_ = (id, type, target) => `<Relationship Id="${id}" Type="${type}" Target="${target}"/>`;
	const RELS = 'xmlns="http://schemas.openxmlformats.org/package/2006/relationships"';
	const parts = {
		'[Content_Types].xml': `${HEAD}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>`
			+ `<Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/>${
				[['word/document', 'document.main'], ['word/styles', 'styles'], ['word/settings', 'settings'], ['word/numbering', 'numbering'], ['word/footer1', 'footer']]
					.map(([name, type]) => `<Override PartName="/${name}.xml" ContentType="${TYPE}.${type}+xml"/>`).join('')}`
			+ '<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>'
			+ '<Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/></Types>',
		'_rels/.rels': `${HEAD}<Relationships ${RELS}>${relation_('rId1', `${REL}/officeDocument`, 'word/document.xml')}${
			relation_('rId2', 'http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties', 'docProps/core.xml')}${relation_('rId3', `${REL}/extended-properties`, 'docProps/app.xml')}</Relationships>`,
		'docProps/core.xml': `${HEAD}<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" `
			+ `xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>${said(title)}</dc:title><dc:creator>${author ? said(plainly(author[1])) : ''}</dc:creator>${
				['created', 'modified'].map((what) => `<dcterms:${what} xsi:type="dcterms:W3CDTF">${at.toISOString().replace(/\.\d+/, '')}</dcterms:${what}>`).join('')}</cp:coreProperties>`,
		'docProps/app.xml': `${HEAD}<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties"><Application>Kompartment</Application></Properties>`,
		'word/document.xml': document,
		'word/styles.xml': STYLES,
		'word/settings.xml': SETTINGS,
		'word/numbering.xml': NUMBERING,
		'word/footer1.xml': `${HEAD}<w:ftr ${NS}>${paragraph('Footer', `${run(title)}<w:r><w:tab/></w:r>${field('PAGE', run('1'))}`)}</w:ftr>`,
		'word/_rels/document.xml.rels': `${HEAD}<Relationships ${RELS}>${['styles', 'settings', 'numbering'].map((name) => relation_(`rId_${name}`, `${REL}/${name}`, `${name}.xml`)).join('')}${
			relation_('rIdFoot', `${REL}/footer`, 'footer1.xml')}${media.map((_, i) => relation_(`rIdP${i + 1}`, `${REL}/image`, `media/figure${i + 1}.png`)).join('')}</Relationships>`,
	};
	const encoder = new TextEncoder();
	return zip([
		...Object.entries(parts).map(([name, xml]) => ({ name, bytes: encoder.encode(xml) })),
		...media.map((bytes, i) => ({ name: `word/media/figure${i + 1}.png`, bytes })),
	], { modified: at });
}

// --- how it looks ----------------------------------------------------------

const TEXT = '<w:rFonts w:ascii="Cambria" w:hAnsi="Cambria" w:eastAsia="Cambria" w:cs="Times New Roman"/>';
const SANS = '<w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:eastAsia="Calibri" w:cs="Calibri"/>';
const size = (points) => `<w:sz w:val="${points * 2}"/><w:szCs w:val="${points * 2}"/>`;
const room = (before, after, line = '') => `<w:spacing w:before="${before}" w:after="${after}"${line ? ` w:line="${line}" w:lineRule="auto"` : ''}/>`;
const SOFT = '<w:color w:val="59616C"/>';

const style = (id, name, { on = 'Normal', next = '', para = '', chars = '', shown = true, own = false } = {}) => `<w:style w:type="paragraph"${own ? ' w:customStyle="1"' : ''} w:styleId="${id}"><w:name w:val="${name}"/>${
	on ? `<w:basedOn w:val="${on}"/>` : ''}${next ? `<w:next w:val="${next}"/>` : ''}<w:uiPriority w:val="${shown ? 9 : 39}"/>${shown ? '<w:qFormat/>' : ''}${para ? `<w:pPr>${para}</w:pPr>` : ''}${chars ? `<w:rPr>${chars}</w:rPr>` : ''}</w:style>`;

const heading = (level, points, before, after) => style(`Heading${level}`, `heading ${level}`, {
	next: 'BodyText', para: `<w:keepNext/><w:keepLines/><w:numPr><w:ilvl w:val="${level - 1}"/><w:numId w:val="1"/></w:numPr>${room(before, after)}<w:outlineLvl w:val="${level - 1}"/>`, chars: `${SANS}<w:b/><w:bCs/>${size(points)}`,
});

const line = (where, thick, colour = '16191D') => `<w:${where} w:val="single" w:sz="${thick}" w:space="0" w:color="${colour}"/>`;

const STYLES = `${HEAD}<w:styles ${NS}><w:docDefaults><w:rPrDefault><w:rPr>${TEXT}${size(10.5)}<w:lang w:val="en-GB" w:eastAsia="en-GB" w:bidi="ar-SA"/></w:rPr></w:rPrDefault><w:pPrDefault/></w:docDefaults>`
	+ '<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>'
	+ '<w:style w:type="character" w:default="1" w:styleId="DefaultParagraphFont"><w:name w:val="Default Paragraph Font"/><w:uiPriority w:val="1"/><w:semiHidden/></w:style>'
	+ '<w:style w:type="table" w:default="1" w:styleId="TableNormal"><w:name w:val="Normal Table"/><w:uiPriority w:val="99"/><w:semiHidden/><w:tblPr><w:tblInd w:w="0" w:type="dxa"/><w:tblCellMar><w:top w:w="0" w:type="dxa"/><w:left w:w="108" w:type="dxa"/>'
	+ '<w:bottom w:w="0" w:type="dxa"/><w:right w:w="108" w:type="dxa"/></w:tblCellMar></w:tblPr></w:style>'
	+ '<w:style w:type="numbering" w:default="1" w:styleId="NoList"><w:name w:val="No List"/><w:uiPriority w:val="99"/><w:semiHidden/></w:style>'
	+ style('Title', 'Title', { next: 'BodyText', para: room(0, 120), chars: `${SANS}<w:b/><w:bCs/>${size(22)}` })
	+ style('BodyText', 'Body Text', { para: room(0, 140, 276) })
	+ heading(1, 15, 480, 140) + heading(2, 12.5, 320, 100) + heading(3, 11, 260, 80)
	+ style('Block', 'Block', { on: 'BodyText', own: true, para: `<w:keepNext/>${room(260, 60)}` })
	+ style('Equation', 'Equation', { own: true, para: room(60, 60) })
	+ style('Where', 'Where', { on: 'BodyText', own: true, para: `${room(40, 140)}<w:ind w:left="${INDENT}"/>`, chars: SOFT + size(9.5) })
	+ style('Note', 'Note', { on: 'BodyText', own: true, para: room(80, 140), chars: SOFT + size(9) })
	+ style('Caption', 'caption', { para: `<w:keepLines/>${room(260, 80)}`, chars: `${SANS}${size(9.5)}` })
	+ style('Figure', 'Figure', { own: true, para: `${room(200, 0)}<w:jc w:val="center"/>` })
	+ style('TableText', 'Table Text', { own: true, para: room(30, 30), chars: size(9) })
	+ style('ListBullet', 'List Bullet', { on: 'BodyText', para: '<w:numPr><w:numId w:val="2"/></w:numPr><w:contextualSpacing/>' })
	+ style('Lead', 'Lead', { own: true, para: room(0, 20), chars: SANS + SOFT + size(10) })
	+ style('ContentsHead', 'Contents Heading', { own: true, para: `<w:keepNext/>${room(320, 80)}`, chars: `${SANS}<w:b/><w:bCs/>${size(12.5)}` })
	+ style('TOC1', 'toc 1', { shown: false, para: `<w:tabs><w:tab w:val="left" w:pos="560"/><w:tab w:val="right" w:pos="${ACROSS}"/></w:tabs>${room(60, 20)}`, chars: `${SANS}<w:b/><w:bCs/>${size(10)}` })
	+ style('TOC2', 'toc 2', { shown: false, para: `<w:tabs><w:tab w:val="left" w:pos="560"/><w:tab w:val="right" w:pos="${ACROSS}"/></w:tabs>${room(0, 20)}`, chars: SANS + size(10) })
	+ style('Footer', 'footer', { shown: false, para: `<w:tabs><w:tab w:val="right" w:pos="${ACROSS}"/></w:tabs>`, chars: SANS + SOFT + size(8.5) })
	+ `<w:style w:type="character" w:customStyle="1" w:styleId="Code"><w:name w:val="Code"/><w:uiPriority w:val="9"/><w:qFormat/><w:rPr><w:rFonts w:ascii="Consolas" w:hAnsi="Consolas" w:cs="Consolas"/><w:noProof/><w:sz w:val="18"/></w:rPr></w:style>`
	+ '<w:style w:type="table" w:customStyle="1" w:styleId="ReportTable"><w:name w:val="Report Table"/><w:basedOn w:val="TableNormal"/><w:uiPriority w:val="9"/><w:tblPr><w:tblBorders>'
	+ `${line('top', 10)}${line('bottom', 10)}${line('insideH', 4, 'E3E6E9')}</w:tblBorders><w:tblCellMar><w:left w:w="0" w:type="dxa"/><w:right w:w="160" w:type="dxa"/></w:tblCellMar></w:tblPr>`
	+ '</w:style></w:styles>';

const SETTINGS = `${HEAD}<w:settings ${NS}><w:zoom w:percent="100"/><w:defaultTabStop w:val="720"/><w:characterSpacingControl w:val="doNotCompress"/>`
	+ '<w:compat><w:compatSetting w:name="compatibilityMode" w:uri="http://schemas.microsoft.com/office/word" w:val="15"/></w:compat>'
	+ '<m:mathPr><m:mathFont m:val="Cambria Math"/><m:brkBin m:val="before"/><m:brkBinSub m:val="--"/><m:smallFrac m:val="0"/><m:dispDef/><m:lMargin m:val="0"/><m:rMargin m:val="0"/><m:defJc m:val="left"/>'
	+ '<m:wrapIndent m:val="560"/><m:intLim m:val="subSup"/><m:naryLim m:val="undOvr"/></m:mathPr><w:themeFontLang w:val="en-GB"/><w:decimalSymbol w:val="."/><w:listSeparator w:val=","/></w:settings>';

/** The numbers of the headings, tied to their styles, and the bullets of a list. */
const NUMBERING = `${HEAD}<w:numbering ${NS}><w:abstractNum w:abstractNumId="0"><w:multiLevelType w:val="multilevel"/>${[1, 2, 3].map((level) => `<w:lvl w:ilvl="${level - 1}"><w:start w:val="1"/><w:numFmt w:val="decimal"/><w:pStyle w:val="Heading${level}"/>`
	+ `<w:lvlText w:val="${Array.from({ length: level }, (_, i) => `%${i + 1}`).join('.')}"/><w:lvlJc w:val="left"/><w:pPr><w:tabs><w:tab w:val="num" w:pos="${[480, 640, 760][level - 1]}"/></w:tabs><w:ind w:left="${[480, 640, 760][level - 1]}" w:hanging="${[480, 640, 760][level - 1]}"/></w:pPr><w:rPr><w:b w:val="0"/>${SOFT}</w:rPr></w:lvl>`).join('')}</w:abstractNum>`
	+ '<w:abstractNum w:abstractNumId="1"><w:multiLevelType w:val="hybridMultilevel"/><w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="bullet"/><w:pStyle w:val="ListBullet"/><w:lvlText w:val="•"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="400" w:hanging="260"/></w:pPr></w:lvl></w:abstractNum>'
	+ '<w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num><w:num w:numId="2"><w:abstractNumId w:val="1"/></w:num></w:numbering>';
