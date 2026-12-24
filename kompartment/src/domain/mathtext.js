/**
 * A layout of ./formula.js written down: as MathML, as LaTeX, and as the
 * mathematics a Word document holds (OMML).
 *
 * MathML is made as a small tree of elements rather than as text, because two
 * things are made of it: the text that goes into a file or onto the clipboard
 * (`mathmlText`), and the elements on the page, whose names are links
 * (../ui/mathview.js). The other two are text and nothing else.
 *
 * The three say the same thing in the same way: a block's name slanted, a
 * function, a nuclide and a word upright, a point between factors, and
 * brackets that grow only where what they hold is higher than a line.
 */

import { isTall, piecesOf, widthOf } from './formula.js';

/**
 * A unit in pieces, with what is raised apart: `m^3/kg` is m, 3, /kg.
 *
 * And so is `m3/kg`, and `kg-1`: a length with its power written against it,
 * and a power with the caret left out, which ./unitcheck.js reads the same
 * way. Only a length, and only one figure after a minus: `Bq3` is nothing, and
 * the 238 of `U-238` is no power.
 */
export function unitPieces(unit) {
	const out = [];
	const said = String(unit ?? '').replace(/(^|[^\p{L}\d^])([dckmnµμ]?m)([23])(?![\p{L}\d.])/gu, '$1$2^$3')
		.replace(/(\p{L})(-[1-9])(?![\p{L}\d.])/gu, '$1^$2').replace(/\s*\*\s*/g, '·');
	for (const [, text, bracketed, plain] of said.matchAll(/([^^]+)(?:\^(?:\(([+-]?[\d./]+)\)|([+-]?[\d.]+)))?/g)) {
		const up = bracketed ?? plain;
		out.push({ text, up: up ? up.replace('-', '−') : null });
	}
	return out;
}

// --- MathML ----------------------------------------------------------------

const el = (tag, kids, attrs = {}) => ({ tag, attrs, kids });
const tok = (tag, text, attrs = {}) => ({ tag, attrs, text });
const mrow = (...kids) => el('mrow', kids.flat().filter(Boolean));
const mo = (text, attrs = {}) => tok('mo', text, attrs);
const gap = (width) => el('mspace', [], { width });

/** Upright: one letter says so, and more than one are upright by themselves. */
const upright = (text) => {
	if (/^\d+$/.test(text)) return tok('mn', text);
	return /^[\p{L}\p{N}]+$/u.test(text)
		? tok('mi', text, [...text].length === 1 ? { mathvariant: 'normal' } : {})
		: tok('mtext', text);
};

/** Slanted: the other way round, and a word also by its class for a browser that has no variant. */
const slanted = (text, bold = false) => {
	const one = [...text].length === 1;
	if (one && !bold) return tok('mi', text);
	return tok('mi', text, { mathvariant: bold ? 'bold-italic' : 'italic', class: bold ? 'math-word math-bold' : 'math-word' });
};

const minus = (n) => String(n).replace('-', '−');

/** ∑ and ∏ are signs, drawn large; `max` over an index is a word with the index below it. */
const isSign = (text) => text === '∑' || text === '∏';

/** Things in a row with a comma between them. */
const commaed = (items) => items.flatMap((x, i) => (i ? [mo(',', { separator: 'true' }), x] : [x]));

/**
 * A layout as MathML, a tree of `{tag, attrs, kids}` and `{tag, attrs, text}`.
 * What stands for a block carries its full name as `to`, and what stands for
 * none, though it is written as if it did, `gone`.
 */
export function mathml(n) {
	switch (n.k) {
		case 'word': return upright(n.text);
		case 'letter': return slanted(n.text);
		case 'num': return numberMl(n);
		case 'name': return nameMl(n);
		case 'row': return mrow(n.items.map(mathml));
		case 'sum': return mrow(n.terms.flatMap(({ sign, body }, i) => {
			const first = !i && !n.goesOn;
			if (first) return sign === '−' ? [mo('−', { form: 'prefix' }), mathml(body)] : [mathml(body)];
			return [mo(sign, { form: 'infix' }), mathml(body)];
		}));
		case 'product': return mrow(n.factors.flatMap((f, i) => (i || n.goesOn ? [mo('⋅', { form: 'infix' }), mathml(f)] : [mathml(f)])));
		case 'frac': return el('mfrac', [mathml(n.over), mathml(n.under)]);
		case 'slash': return mrow(mathml(n.over), mo('/', { lspace: '0', rspace: '0', stretchy: 'false' }), mathml(n.under));
		case 'sup': {
			// The power of a name goes above its subscript, not after it.
			const base = mathml(n.base);
			if (base.tag === 'msub') return { ...base, tag: 'msubsup', kids: [...base.kids, mathml(n.up)] };
			return el('msup', [base, mathml(n.up)]);
		}
		case 'root': return el('msqrt', [mathml(n.body)]);
		case 'fence': return fenceMl(n.open, [mathml(n.body)], n.close, isTall(n.body));
		case 'call': return mrow(mathml(n.name), mo('\u2061'), fenceMl('(', commaed(n.args.map(mathml)), ')', n.args.some(isTall)));
		case 'list': return mrow(commaed(n.items.map(mathml)));
		case 'cases': return mrow(
			mo('{', { form: 'prefix', stretchy: 'true' }),
			el('mtable', n.rows.map(({ value, when }) => el('mtr', [
				el('mtd', [mathml(value)]),
				el('mtd', when ? [tok('mtext', 'if'), gap('0.4em'), mathml(when)] : [tok('mtext', 'otherwise')]),
			])), { class: 'math-cases', columnalign: 'left left', displaystyle: 'true' }),
		);
		case 'relation': return mrow(mathml(n.left), mo(n.sign, { form: 'infix' }), n.right && mathml(n.right));
		case 'logic': return mrow(n.items.flatMap((x, i) => (i
			? [gap('0.4em'), tok('mtext', n.word), gap('0.4em'), mathml(x)] : [mathml(x)])));
		case 'not': return mrow(tok('mtext', 'not'), gap('0.3em'), mathml(n.body));
		case 'given': return mrow(mathml(n.body), gap('0.5em'), fenceMl('(', [mathml(n.on)], ')', false));
		case 'big': return mrow(
			el('munder', [isSign(n.sign) ? mo(n.sign, { largeop: 'true', movablelimits: 'false' }) : upright(n.sign), mathml(n.below)]),
			mathml(n.body),
		);
		case 'binom': return fenceMl('(', [el('mfrac', [mathml(n.over), mathml(n.under)], { linethickness: '0' })], ')', true);
		case 'after': return mrow(mathml(n.body), mo(n.mark, { form: 'postfix' }));
		default: return tok('mtext', '?');
	}
}

function fenceMl(open, kids, close, tall) {
	const mark = (text, form) => mo(text, { form, fence: 'true', stretchy: tall ? 'true' : 'false' });
	return mrow(mark(open, 'prefix'), kids, mark(close, 'postfix'));
}

function numberMl(n) {
	const parts = [];
	if (n.digits != null) parts.push(tok('mn', n.digits));
	if (n.exp != null) {
		if (parts.length) parts.push(mo('×', { form: 'infix' }));
		parts.push(el('msup', [tok('mn', '10'), tok('mn', minus(n.exp))]));
	}
	if (n.unit) parts.push(gap('0.2em'), ...unitMl(n.unit));
	return parts.length === 1 ? parts[0] : mrow(parts);
}

/** A unit: upright, with its powers raised. */
export function unitMl(unit) {
	return unitPieces(unit).map(({ text, up }) => {
		const base = upright(text);
		return up ? el('msup', [base, tok('mn', up)]) : base;
	});
}

function nameMl(n) {
	const base = n.upright ? upright(n.base || ' ') : slanted(n.base, n.bold);
	const below = n.sub.length ? mrow(commaed(n.sub.map(mathml))) : null;
	const above = n.sup ? upright(n.sup) : null;
	let out = base;
	if (below && above) out = el('msubsup', [base, below, above]);
	else if (below) out = el('msub', [base, below]);
	else if (above) out = el('msup', [base, above]);
	if (n.pre) {
		out = el('mmultiscripts', [out, el('mprescripts', []),
			n.pre.sub ? upright(n.pre.sub) : el('mrow', []), n.pre.sup ? upright(n.pre.sup) : el('mrow', [])]);
	}
	return n.to || n.gone ? { ...out, ...(n.to ? { to: n.to } : {}), ...(n.gone ? { gone: true } : {}) } : out;
}

const XML = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };

/** Text made safe to stand in XML or HTML. */
export const escaped = (text) => String(text).replace(/[&<>"]/g, (c) => XML[c]);

/**
 * MathML as text: one element, in the namespace a file needs.
 *
 * @param {object|object[]} layouts  one, or several for one after another
 * @param {{block?: boolean, small?: boolean}} [how]  `block`: on a line of its
 *   own. `small`: with its fractions as small as a line of text has them,
 *   where they would push the lines apart
 */
export function mathmlText(layouts, { block = true, small = false } = {}) {
	const list = (Array.isArray(layouts) ? layouts : [layouts]).map(mathml);
	const write = (n) => {
		const attrs = Object.entries(n.attrs ?? {}).map(([k, v]) => ` ${k}="${escaped(v)}"`).join('');
		if (n.text !== undefined) return `<${n.tag}${attrs}>${escaped(n.text)}</${n.tag}>`;
		return n.kids.length ? `<${n.tag}${attrs}>${n.kids.map(write).join('')}</${n.tag}>` : `<${n.tag}${attrs}/>`;
	};
	return `<math xmlns="http://www.w3.org/1998/Math/MathML" display="${block ? 'block' : 'inline'}"`
		+ `${block || small ? '' : ' displaystyle="true"'}>${list.map(write).join('')}</math>`;
}

// --- LaTeX -----------------------------------------------------------------

const TEX_GREEK = {
	α: 'alpha', β: 'beta', γ: 'gamma', δ: 'delta', ε: 'varepsilon', ζ: 'zeta', η: 'eta', θ: 'theta', ι: 'iota',
	κ: 'kappa', λ: 'lambda', μ: 'mu', ν: 'nu', ξ: 'xi', π: 'pi', ρ: 'rho', σ: 'sigma', τ: 'tau', υ: 'upsilon',
	φ: 'varphi', χ: 'chi', ψ: 'psi', ω: 'omega',
	Γ: 'Gamma', Δ: 'Delta', Θ: 'Theta', Λ: 'Lambda', Ξ: 'Xi', Π: 'Pi', Σ: 'Sigma', Υ: 'Upsilon', Φ: 'Phi',
	Ψ: 'Psi', Ω: 'Omega',
};

/** The functions LaTeX has a command for; the others are named by `\operatorname`. */
const TEX_FN = new Set(['ln', 'log', 'exp', 'sin', 'cos', 'tan', 'sinh', 'cosh', 'tanh', 'arcsin', 'arccos', 'arctan', 'min', 'max']);

const TEX_SIGN = {
	'−': '-', '+': '+', '=': '=', '<': '<', '>': '>', '≤': '\\leq', '≥': '\\geq', '≠': '\\neq', '∈': '\\in', '→': '\\to',
	'∑': '\\sum', '∏': '\\prod',
};

/** Text for LaTeX, outside mathematics: every character that means something there made to mean itself. */
export function texText(text) {
	return String(text).replace(/[\\{}$&#%_^~]/g, (c) => ({
		'\\': '\\textbackslash{}', '^': '\\textasciicircum{}', '~': '\\textasciitilde{}',
	}[c] ?? `\\${c}`));
}

const texWord = (text) => {
	if (/^\d+$/.test(text)) return text;
	if (text === '∂') return '\\partial';
	return /^[A-Za-z0-9]+$/.test(text) ? `\\mathrm{${text}}` : `\\text{${texText(text)}}`;
};

/** Letters in mathematics: slanted there by itself, one at a time, so a word needs saying. */
const texLetters = (text, bold) => {
	const chars = [...text];
	const greek = chars.length === 1 && TEX_GREEK[text] ? `\\${TEX_GREEK[text]}` : null;
	if (bold) return `\\boldsymbol{${greek ?? (chars.length === 1 ? texText(text) : `\\mathit{${texText(text)}}`)}}`;
	if (greek) return greek;
	if (/^[A-Za-z]$/.test(text)) return text;
	return /^[A-Za-z0-9_]+$/.test(text) ? `\\mathit{${texText(text)}}` : `\\text{\\itshape ${texText(text)}}`;
};

/** A layout as LaTeX, to stand inside mathematics; it asks for amsmath. */
export function latex(n) {
	const all = (list, between) => list.map(latex).join(between);
	switch (n.k) {
		case 'word': return texWord(n.text);
		case 'letter': return texLetters(n.text);
		case 'num': return numberTex(n);
		case 'name': return nameTex(n);
		case 'row': return all(n.items, ' ');
		case 'sum': return n.terms.map(({ sign, body }, i) => {
			if (!i && !n.goesOn) return `${sign === '−' ? '-' : ''}${latex(body)}`;
			return `${i ? ' ' : ''}${TEX_SIGN[sign]} ${latex(body)}`;
		}).join('');
		case 'product': return `${n.goesOn ? '\\cdot ' : ''}${all(n.factors, ' \\cdot ')}`;
		case 'frac': return `\\frac{${latex(n.over)}}{${latex(n.under)}}`;
		case 'slash': return `${latex(n.over)}/${latex(n.under)}`;
		case 'sup': {
			const base = latex(n.base);
			return `${n.base.k === 'sup' ? `{${base}}` : base}^{${latex(n.up)}}`;
		}
		case 'root': return `\\sqrt{${latex(n.body)}}`;
		case 'fence': return fenceTex(n.open, latex(n.body), n.close, isTall(n.body));
		case 'call': {
			const name = n.name.k === 'word'
				? (TEX_FN.has(n.name.text) ? `\\${n.name.text}` : `\\operatorname{${texText(n.name.text)}}`)
				: n.name.k === 'name' && n.name.base === 'log' && n.name.upright ? `\\log_{${all(n.name.sub, ',')}}`
					: latex(n.name);
			return `${name}${fenceTex('(', all(n.args, ', '), ')', n.args.some(isTall))}`;
		}
		case 'list': return all(n.items, ', ');
		case 'cases': return `\\begin{cases} ${n.rows.map(({ value, when }) => `${latex(value)} & ${
			when ? `\\text{if } ${latex(when)}` : '\\text{otherwise}'}`).join(' \\\\ ')} \\end{cases}`;
		case 'relation': return `${latex(n.left)} ${TEX_SIGN[n.sign] ?? n.sign}${n.right ? ` ${latex(n.right)}` : ''}`;
		case 'logic': return all(n.items, ` \\text{ ${n.word} } `);
		case 'not': return `\\text{not } ${latex(n.body)}`;
		case 'given': return `${latex(n.body)}\\;(${latex(n.on)})`;
		case 'big': return `${isSign(n.sign) ? TEX_SIGN[n.sign] : TEX_FN.has(n.sign) ? `\\${n.sign}` : `\\operatorname*{${texText(n.sign)}}`}_{${
			latex(n.below)}} ${latex(n.body)}`;
		case 'binom': return `\\binom{${latex(n.over)}}{${latex(n.under)}}`;
		case 'after': return `${latex(n.body)}${n.mark}`;
		default: return '?';
	}
}

const TEX_FENCE = { '|': ['\\lvert ', ' \\rvert'], '⌊': ['\\lfloor ', ''], '⌋': ['', ' \\rfloor'], '⌈': ['\\lceil ', ''], '⌉': ['', ' \\rceil'] };

function fenceTex(open, body, close, tall) {
	const left = TEX_FENCE[open]?.[0] || open;
	const right = TEX_FENCE[close]?.[1] || close;
	return tall ? `\\left${left}${body}\\right${right.trim()}` : `${left}${body}${right}`;
}

function numberTex(n) {
	let out = n.digits == null ? '' : n.digits.replace(/\u2009/g, '\\,').replace('∞', '\\infty');
	if (n.exp != null) out += `${out ? ' \\times ' : ''}10^{${n.exp}}`;
	return n.unit ? `${out}\\,${unitTex(n.unit)}` : out;
}

export function unitTex(unit) {
	return unitPieces(unit).map(({ text, up }) => `${/^[A-Za-z]+$/.test(text) ? `\\mathrm{${text}}`
		: `\\text{${texText(text)}}`}${up ? `^{${up.replace('−', '-')}}` : ''}`).join('');
}

function nameTex(n) {
	const base = n.upright ? (n.base ? texWord(n.base) : '{}') : texLetters(n.base, n.bold);
	const before = n.pre ? `{}${n.pre.sup ? `^{${texWord(n.pre.sup)}}` : ''}${n.pre.sub ? `_{${texWord(n.pre.sub)}}` : ''}` : '';
	return `${before}${base}${n.sub.length ? `_{${n.sub.map(latex).join(',')}}` : ''}${n.sup ? `^{${texWord(n.sup)}}` : ''}`;
}

// --- Word ------------------------------------------------------------------

/** The face Word sets mathematics in; every run of it says so, as Word's own do. */
const FACE = '<w:rPr><w:rFonts w:ascii="Cambria Math" w:hAnsi="Cambria Math"/></w:rPr>';

const run = (text, style = '') => (text === '' ? ''
	: `<m:r>${style ? `<m:rPr>${style}</m:rPr>` : ''}${FACE}<m:t xml:space="preserve">${escaped(text)}</m:t></m:r>`);
const PLAIN = '<m:sty m:val="p"/>';
/** Text in the text's own spacing: words, and a name of more than one letter in slanted mathematics is still a word. */
const said = (text) => run(text, '<m:nor/>');
const holder = (tag, inside) => `<m:${tag}>${inside}</m:${tag}>`;

const bracketed = (open, close, inside) => `<m:d><m:dPr><m:begChr m:val="${escaped(open)}"/><m:endChr m:val="${escaped(close)}"/></m:dPr>${
	holder('e', inside)}</m:d>`;

/**
 * A layout as Word's own mathematics, to stand inside `<m:oMath>`: an equation
 * that can be edited in Word, not a picture of one.
 */
export function omml(n) {
	const all = (list, between) => list.map(omml).join(between === undefined ? '' : run(between));
	switch (n.k) {
		case 'word': return run(n.text, PLAIN);
		case 'letter': return run(n.text);
		case 'num': return numberOmml(n);
		case 'name': return nameOmml(n);
		case 'row': return all(n.items);
		case 'sum': return n.terms.map(({ sign, body }, i) => {
			const shown = !i && !n.goesOn ? (sign === '−' ? '−' : '') : sign;
			return run(shown) + omml(body);
		}).join('');
		case 'product': return `${n.goesOn ? run('⋅') : ''}${all(n.factors, '⋅')}`;
		case 'frac': return `<m:f>${holder('num', omml(n.over))}${holder('den', omml(n.under))}</m:f>`;
		case 'slash': return omml(n.over) + run('/') + omml(n.under);
		case 'sup': {
			const b = n.base;
			if (b.k === 'name' && b.sub.length && !b.sup && !b.pre) {
				return `<m:sSubSup>${holder('e', baseOmml(b))}${holder('sub', all(b.sub, ','))}${holder('sup', omml(n.up))}</m:sSubSup>`;
			}
			return `<m:sSup>${holder('e', omml(b))}${holder('sup', omml(n.up))}</m:sSup>`;
		}
		case 'root': return `<m:rad><m:radPr><m:degHide m:val="1"/></m:radPr><m:deg/>${holder('e', omml(n.body))}</m:rad>`;
		case 'fence': return bracketed(n.open, n.close, omml(n.body));
		case 'call': return `<m:func>${holder('fName', omml(n.name))}${holder('e', bracketed('(', ')', all(n.args, ', ')))}</m:func>`;
		case 'list': return all(n.items, ', ');
		case 'cases': return bracketed('{', '', '<m:m><m:mPr><m:mcs><m:mc><m:mcPr><m:count m:val="2"/><m:mcJc m:val="left"/></m:mcPr></m:mc></m:mcs></m:mPr>'
			+ `${n.rows.map(({ value, when }) => holder('mr', holder('e', omml(value))
				+ holder('e', when ? said('if ') + omml(when) : said('otherwise')))).join('')}</m:m>`);
		case 'relation': return omml(n.left) + run(n.sign) + (n.right ? omml(n.right) : '');
		case 'logic': return n.items.map((x, i) => (i ? said(` ${n.word} `) : '') + omml(x)).join('');
		case 'not': return said('not ') + omml(n.body);
		case 'given': return omml(n.body) + run('\u2003(') + omml(n.on) + run(')');
		case 'big': return !isSign(n.sign)
			? `<m:func>${holder('fName', `<m:limLow>${holder('e', run(n.sign, PLAIN))}${holder('lim', omml(n.below))}</m:limLow>`)}${holder('e', omml(n.body))}</m:func>`
			: `<m:nary><m:naryPr><m:chr m:val="${n.sign}"/><m:limLoc m:val="undOvr"/><m:supHide m:val="1"/></m:naryPr>${
			holder('sub', omml(n.below))}<m:sup/>${holder('e', omml(n.body))}</m:nary>`;
		case 'binom': return bracketed('(', ')', `<m:f><m:fPr><m:type m:val="noBar"/></m:fPr>${holder('num', omml(n.over))}${holder('den', omml(n.under))}</m:f>`);
		case 'after': return omml(n.body) + run(n.mark);
		default: return run('?');
	}
}

const baseOmml = (n) => (n.upright ? run(n.base, PLAIN) : run(n.base, n.bold ? '<m:sty m:val="bi"/>' : ''));

function nameOmml(n) {
	const below = n.sub.map(omml).join(run(','));
	const above = n.sup ? run(n.sup, PLAIN) : '';
	let out = baseOmml(n);
	if (below && above) out = `<m:sSubSup>${holder('e', out)}${holder('sub', below)}${holder('sup', above)}</m:sSubSup>`;
	else if (below) out = `<m:sSub>${holder('e', out)}${holder('sub', below)}</m:sSub>`;
	else if (above) out = `<m:sSup>${holder('e', out)}${holder('sup', above)}</m:sSup>`;
	if (!n.pre) return out;
	// An empty corner shows as a dotted box in Word: a space of no width fills it.
	const corner = (text) => (text ? run(text, PLAIN) : run('\u200b'));
	return `<m:sPre>${holder('sub', corner(n.pre.sub))}${holder('sup', corner(n.pre.sup))}${holder('e', out)}</m:sPre>`;
}

function numberOmml(n) {
	let out = n.digits == null ? '' : run(n.digits);
	if (n.exp != null) {
		out += `${out ? run('×') : ''}<m:sSup>${holder('e', run('10'))}${holder('sup', run(minus(n.exp)))}</m:sSup>`;
	}
	return n.unit ? out + run('\u2009') + unitOmml(n.unit) : out;
}

export function unitOmml(unit) {
	return unitPieces(unit).map(({ text, up }) => (up
		? `<m:sSup>${holder('e', run(text, PLAIN))}${holder('sup', run(up, PLAIN))}</m:sSup>` : run(text, PLAIN))).join('');
}

// --- long ones -------------------------------------------------------------

/**
 * A long right-hand side in lines: LaTeX breaks no equation by itself, and an
 * equation that runs off the paper is worse than one in three lines.
 *
 * @param {object} n
 * @param {number} most     about how many characters a line holds
 * @param {number} [first]  and how many the first one does, beside what is before it there
 * @returns {object[]} a layout for each line, in order; one where it fits
 */
export function linesOf(n, most = 72, first = most) {
	if (widthOf(n) <= first) return [n];
	const lines = [];
	let now = [];
	let wide = 0;
	for (const piece of piecesOf(n, most * 0.6)) {
		const w = widthOf(piece) + 3;
		if (now.length && wide + w > (lines.length ? most : first)) {
			lines.push(now);
			now = [];
			wide = 0;
		}
		now.push(piece);
		wide += w;
	}
	if (now.length) lines.push(now);
	return lines.map((items) => (items.length === 1 ? items[0] : { k: 'row', items }));
}
