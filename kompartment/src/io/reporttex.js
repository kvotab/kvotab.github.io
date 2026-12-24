/**
 * A report (../domain/report.js) as LaTeX: one file and the pictures beside
 * it, that any LaTeX there is sets as it stands.
 *
 * It asks for nothing that is not in every distribution, and is written so
 * that a paper can take a piece of it: an equation is an `equation` with a
 * label of its own, a table a `table` with `booktabs` rules or, where it may
 * have to go over to another page, a `longtable`, and every number in the text
 * a `\ref`. A long equation is in lines already, since LaTeX breaks none by
 * itself.
 *
 * What a person has typed may hold any character there is, and pdfLaTeX knows
 * letters and little else. Those that turn up in a model -- a Greek letter, a
 * minus, an arrow, a raised figure -- are written as the commands they are;
 * the others go in as they are, for XeLaTeX and LuaLaTeX.
 */

import { widthOf } from '../domain/formula.js';
import { latex, linesOf, texText, unitPieces } from '../domain/mathtext.js';
import { NUMBERED } from '../domain/report.js';
import { columnsOf } from './reportparts.js';

/** The width there is for text, in points, and the widest a line of an equation is let be, in characters. */
const ACROSS = 455;
const LINE = 74;
/** How long a left side the lines of an equation are set under one another to the right of; and how far in they are beside a longer one, in characters. */
const BESIDE = 14;
const HANG = 4;
/** How many rows a table has that is kept on one page. */
const SHORT = 14;

const LABEL = { eq: 'eq', table: 'tab', figure: 'fig' };

const GREEK = {
	α: 'alpha', β: 'beta', γ: 'gamma', δ: 'delta', ε: 'varepsilon', ζ: 'zeta', η: 'eta', θ: 'theta', ι: 'iota', κ: 'kappa', λ: 'lambda', μ: 'mu', ν: 'nu', ξ: 'xi',
	π: 'pi', ρ: 'rho', σ: 'sigma', ς: 'varsigma', τ: 'tau', υ: 'upsilon', φ: 'varphi', χ: 'chi', ψ: 'psi', ω: 'omega',
	Γ: 'Gamma', Δ: 'Delta', Θ: 'Theta', Λ: 'Lambda', Ξ: 'Xi', Π: 'Pi', Σ: 'Sigma', Υ: 'Upsilon', Φ: 'Phi', Ψ: 'Psi', Ω: 'Omega',
	'µ': 'mu', '−': '-', '×': 'times', '·': 'cdot', '⋅': 'cdot', '÷': 'div', '±': 'pm', '∓': 'mp', '→': 'rightarrow', '←': 'leftarrow', '↔': 'leftrightarrow', '⇒': 'Rightarrow',
	'↑': 'uparrow', '↓': 'downarrow', '≤': 'leq', '≥': 'geq', '≠': 'neq', '≈': 'approx', '≡': 'equiv', '∼': 'sim', '∝': 'propto', '∞': 'infty', '∂': 'partial', '∇': 'nabla',
	'∑': 'sum', '∏': 'prod', '∫': 'int', '∈': 'in', '√': 'surd', '°': '^{\\circ}', '′': "'", '″': "''", '•': 'bullet',
};
const RAISED = Object.fromEntries([...'⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻'].map((c, i) => [c, '0123456789+-'[i]]));
const LOWERED = Object.fromEntries([...'₀₁₂₃₄₅₆₇₈₉₊₋'].map((c, i) => [c, '0123456789+-'[i]]));
const SIGNS = {
	'\u00a0': '~', '\u2009': '\\,', '\u202f': '\\,', '\u200a': '\\,', '\u2002': '\\enspace{}', '\u2003': '\\quad{}', '\u200b': '', '\u00ad': '\\-', '\u2011': '-', '\u2010': '-',
	'–': '--', '—': '---', '…': '\\ldots{}', '‘': '`', '’': "'", '‚': ',', '“': '``', '”': "''", '„': ',,', '"': '\\textquotedbl{}', '‰': '\\textperthousand{}', '€': '\\texteuro{}',
	'§': '\\S{}', '©': '\\copyright{}', '®': '\\textregistered{}', '™': '\\texttrademark{}', '¼': '1/4', '½': '1/2', '¾': '3/4',
};

/** What is written in the words of a text. */
export function texted(text) {
	// Marks that LaTeX would draw together, two hyphens as a dash, are kept apart.
	const apart = String(text).replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/(-(?=-)|<(?=<)|>(?=>)|`(?=`)|'(?=')|[?!](?=`)|,(?=,))/g, '$1\u2060');
	return texText(apart).replace(/[^\x20-\x7e]|"/gu, (c) => {
		if (c === '\u2060') return '{}';
		if (SIGNS[c] !== undefined) return SIGNS[c];
		if (RAISED[c]) return `$^{${RAISED[c]}}$`;
		if (LOWERED[c]) return `$_{${LOWERED[c]}}$`;
		const it = GREEK[c];
		return it ? `$${/^[A-Za-z]/.test(it) ? `\\${it}` : it}$` : c;
	});
}

/** A name as it is typed, which may go over to the next line after a point or an underscore. */
const typed = (name) => `\\texttt{${texted(name).replace(/(\\_|\.)(?=.)/g, '$1\\allowbreak{}')}}`;

const unitTex = (unit) => unitPieces(unit).map(({ text, up }) => texted(text) + (up ? `\\textsuperscript{${texted(up)}}` : '')).join('');

/** A list of runs. */
function runs(list) {
	return list.map((r) => {
		if (typeof r === 'string') return texted(r);
		if (r.b) return `\\textbf{${runs(r.b)}}`;
		if (r.i) return `\\textit{${runs(r.i)}}`;
		if (r.code !== undefined) return typed(r.code);
		if (r.math) return `$${latex(r.math)}$`;
		if (r.unit !== undefined) return unitTex(r.unit);
		if (r.up !== undefined) return `\\textsuperscript{${texted(r.up)}}`;
		// Not `\\newline`, which fills the line it ends: a number at the right of its column would go to the middle of it.
		if (r.under) return `\\linebreak{\\footnotesize ${runs(r.under)}}`;
		if (r.to) return `${NUMBERED[r.k]}~\\ref{${LABEL[r.k]}:${r.n}}`;
		return '';
	}).join('');
}

/** An equation in as many lines as it takes, and how much wider than the paper the widest of them is. */
function lined({ left, right }) {
	const before = widthOf(left) + 3;
	const beside = before <= BESIDE;
	const lines = linesOf(right, LINE - (beside ? before : HANG), LINE - before);
	const first = `${latex(left)} ={}${beside ? '&' : ''} ${latex(lines[0])}`;
	const body = lines.length === 1 ? `${latex(left)} = ${latex(right)}`
		: `\\begin{aligned}\n${beside ? '' : '&'}${[first, ...lines.slice(1).map((line) => `&${beside ? '\\quad' : '\\qquad'} ${latex(line)}`)].join(' \\\\\n')}\n\\end{aligned}`;
	return { body, over: Math.max(...lines.map((line, i) => widthOf(line) + (i && !beside ? HANG : before))) / LINE };
}

/** Equations that follow one another, each with a number of its own. */
function equations(nodes) {
	const all = nodes.map(lined);
	// What cannot be broken and is wider than the paper is set smaller.
	const over = Math.max(...all.map((e) => e.over));
	const size = over > 1.25 ? '\\scriptsize' : over > 1.12 ? '\\footnotesize' : over > 1.02 ? '\\small' : '';
	const set = all.length === 1 ? `\\begin{equation}\\label{eq:${nodes[0].n}}\n${all[0].body}\n\\end{equation}`
		: `\\begin{gather}\n${all.map(({ body }, i) => `${body} \\label{eq:${nodes[i].n}}`).join(' \\\\[\\jot]\n')}\n\\end{gather}`;
	return size ? `{${size}\n${set}\n}` : set;
}

function table({ say, head, rows, align = [], n }) {
	const { widths, fits } = columnsOf({ head, rows }, { across: ACROSS, char: 5.2, gap: 12 });
	const count = widths.length;
	const small = widths.map((_, i) => rows.some((row) => row[i]?.some((r) => r.under)));
	const columns = widths.map((w, i) => {
		const right = align[i] === 'r';
		if (fits && !small[i]) return right ? 'r' : 'l';
		return `>{\\${right ? 'raggedleft' : 'raggedright'}\\arraybackslash}p{${(w - 12).toFixed(0)}pt}`;
	}).join('');
	const top = head ? `\\toprule\n${head.map((c) => `\\textbf{${runs(c)}}`).join(' & ')} \\\\\n\\midrule` : '\\toprule';
	// Rows of more than one line are told apart by a little room between them.
	const inside = rows.map((r) => `${[...r, ...Array(Math.max(0, count - r.length)).fill([])].map(runs).join(' & ')} \\\\`).join(fits && !small.includes(true) ? '\n' : '\\addlinespace\n');
	const caption = `\\caption{${runs(say)}}\\label{tab:${n}}`;
	if (rows.length <= SHORT) {
		return `\\begin{table}[H]\n\\small\n${caption}\n\\begin{tabular}{@{}${columns}@{}}\n${top}\n${inside}\n\\bottomrule\n\\end{tabular}\n\\end{table}`;
	}
	return `{\\small\n\\begin{longtable}{@{}${columns}@{}}\n${caption}\\\\\n${top}\n\\endfirsthead\n${top}\n\\endhead\n\\bottomrule\n\\endfoot\n${inside}\n\\end{longtable}\n}`;
}

const HEADINGS = ['section', 'subsection', 'subsubsection'];

/** What goes on in the paragraph of what is before it: an equation after the line that names its block, and what its letters are after that. */
const goesOn = (before, node) => (node.k === 'eq' ? before?.as === 'block' : node.as === 'where' && before?.k === 'eq');

/**
 * @param {object} report  from `reportOf`
 * @param {Map<string, {file: string, width: number}>} [pictures]  by the keys
 *   the report was told of: the name of the file that has a picture, and how
 *   wide it is at its own size, in pixels
 * @returns {string}
 */
export function reportTex({ title, lead, body }, pictures = new Map()) {
	const told = new Map(lead);
	const write = (node, i) => {
		switch (node.k) {
			case 'head': return `\n${body[i + 1]?.rows?.length > SHORT ? '\\need{10\\baselineskip}\n' : ''}\\${HEADINGS[node.level - 1]}{${runs(node.say)}}`;
			case 'para': {
				const say = runs(node.say);
				if (node.as === 'block') return `\\medskip\\noindent ${say}\\nopagebreak`;
				if (node.as === 'where' || node.as === 'note') return `\\noindent{\\small ${say}\\par}`;
				return say;
			}
			case 'eq': {
				if (body[i - 1]?.k === 'eq') return '';
				let to = i;
				while (body[to + 1]?.k === 'eq') to++;
				return equations(body.slice(i, to + 1));
			}
			case 'table': return table(node);
			case 'items': return `\\begin{itemize}\n${node.items.map((item) => `\\item ${runs(item)}`).join('\n')}\n\\end{itemize}`;
			case 'figure': {
				const picture = pictures.get(node.key);
				if (!picture) return '';
				const points = Math.min(ACROSS, Math.round(picture.width * 0.75));
				return `\\begin{figure}[!htbp]\n\\centering\n\\includegraphics[width=${points === ACROSS ? '\\linewidth' : `${points}pt`},height=0.8\\textheight,keepaspectratio]{${picture.file}}\n`
					+ `\\caption{${runs(node.say)}}\\label{fig:${node.n}}\n\\end{figure}`;
			}
			default: return '';
		}
	};
	const others = lead.filter(([what]) => what !== 'Author' && what !== 'Date');
	return `% Made by Kompartment. It needs nothing beside it but the folder of figures, where there is one.
\\documentclass[11pt,a4paper,fleqn]{article}
\\usepackage{iftex}
\\ifPDFTeX
  \\usepackage[utf8]{inputenc}
  \\usepackage[T1]{fontenc}
  \\usepackage{lmodern}
  \\usepackage{textcomp}
\\else
  \\usepackage{fontspec}
\\fi
\\usepackage{amsmath,amssymb}
\\usepackage[a4paper,margin=25mm]{geometry}
\\usepackage{array,booktabs,longtable}
\\usepackage{graphicx}
\\usepackage{float}
\\usepackage[font=small,labelfont=bf,labelsep=period,justification=raggedright,singlelinecheck=false,tableposition=top]{caption}
\\usepackage[hidelinks]{hyperref}
\\setlength{\\parindent}{0pt}
\\setlength{\\parskip}{0.5\\baselineskip}
\\setlength{\\emergencystretch}{3em}
\\setlength{\\LTleft}{0pt}
\\setlength{\\LTcapwidth}{\\textwidth}
\\allowdisplaybreaks
% Goes to a new page where less is left of this one: LaTeX by itself may leave the heading of a long table behind.
\\newcommand{\\need}[1]{\\par\\begingroup\\dimen0=#1\\relax\\dimen2=\\pagegoal\\advance\\dimen2-\\pagetotal\\ifdim\\dimen0>\\dimen2 \\vfil\\break\\fi\\endgroup}

\\title{${texted(title)}}
\\author{${told.has('Author') ? runs(told.get('Author')) : ''}}
\\date{${told.has('Date') ? runs(told.get('Date')) : ''}}

\\begin{document}
\\maketitle
${others.map(([what, say]) => `\\noindent ${texted(what)}: ${runs(say)}\n`).join('')}{\\setlength{\\parskip}{0pt}\\tableofcontents}
${body.map((node, i) => [write(node, i), goesOn(body[i - 1], node)]).filter(([tex]) => tex).map(([tex, on], i) => (i ? (on ? '\n' : '\n\n') : '') + tex).join('')}

\\end{document}
`;
}
