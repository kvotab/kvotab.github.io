/**
 * The house rules, checked.
 *
 * This project has no build step and no dependencies, so it has no ESLint
 * either. What it has instead is a handful of rules that are specific to it,
 * that have each been broken at least once, and that are cheap to check by
 * reading the source as text:
 *
 *   1. No markup from strings.      Every element is built with `el()`.
 *   2. No swallowed errors.         A `catch` with nothing in it says nothing.
 *   3. No stray `console`.          Except behind a debug flag.
 *   4. No undeclared editor state.  Every `state.x = ...` in app.js names a
 *                                   field the `state` literal declares.
 *   5. No unused imports.           An import list that describes the module.
 *   6. No bare browser storage.     `localStorage` is reached through
 *                                   ui/browserstore.js, which never throws.
 *   7. No raw control characters.   Written as escapes, so the file is text.
 *   8. No boxes of the browser's.   The page asks with ui/ask.js.
 *   9. No file that cannot be read. app.js and the workers are started and
 *                                   not imported, so the suite never reads one.
 *  10. No button known by a sign.   One that shows `×` says in `aria-label`
 *                                   what it does.
 *  11. Nothing called that is not   A function of another file's that is called
 *      imported.                    and not imported.
 *  12. No words as a program       `3 block(s)`, and two hyphens for a dash: the
 *      writes them.                 page counts with `plural()`, and shows what
 *                                   an engine says by `asRead()`.
 *
 * Rule 4 is the one with a scar. `state.prob` was created by assignment and
 * never appeared in the literal, so the reset list in `setModel` -- which was
 * written by reading that literal -- never learned about it, and a
 * probabilistic run outlived the model it was a run of: its bands were drawn
 * under the next model's lines, and its realisations were written into the
 * next model's export. A rule that a field must be declared before it is
 * assigned is the cheapest thing that would have caught it.
 *
 *     node test/lint.js          # on its own
 *     npm run lint
 *
 * and `test/run.js` runs the text rules too, so they cannot rot.
 */

import { execFileSync, spawnSync } from 'node:child_process';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join, relative } from 'node:path';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

/** Every `.js` under a directory, depth first. */
export function sources(dir = join(ROOT, 'src')) {
	const out = [];
	for (const name of readdirSync(dir).sort()) {
		const full = join(dir, name);
		if (statSync(full).isDirectory()) out.push(...sources(full));
		else if (name.endsWith('.js')) out.push(full);
	}
	return out;
}

/** The line a character offset falls on, counting from 1. */
function lineAt(text, at) {
	let line = 1;
	for (let i = 0; i < at && i < text.length; i++) if (text[i] === '\n') line++;
	return line;
}

/** Where a regular expression that begins at `at` ends, past its closing slash, or -1 for what is a division. */
function pastRegex(text, at) {
	let k = at - 1;
	while (k >= 0 && /[ \t]/.test(text[k])) k--;
	const before = text.slice(Math.max(0, k - 10), k + 1);
	if (k >= 0 && !/[(,=:[!&|?{};+\n]$|=>$|\b(?:return|typeof|case|of|in)$/.test(before)) return -1;
	let inClass = false;
	for (let i = at + 1; i < text.length && text[i] !== '\n'; i++) {
		if (text[i] === '\\') i++;
		else if (text[i] === '[') inClass = true;
		else if (text[i] === ']') inClass = false;
		else if (text[i] === '/' && !inClass) return i + 1;
	}
	return -1;
}

/**
 * Comments, string literals and regular expressions, blanked out.
 *
 * Every rule here is about *code*, and this file is written by people who
 * explain themselves at length -- so `innerHTML` in a comment saying why there
 * is no `innerHTML` must not be a finding. Blanked rather than removed, so
 * offsets still point at the right line.
 */
export function code(text) {
	const out = text.split('');
	let i = 0;
	const blank = (from, to) => {
		for (let k = from; k < to && k < out.length; k++) if (out[k] !== '\n') out[k] = ' ';
	};
	while (i < text.length) {
		const c = text[i];
		const next = text[i + 1];
		if (c === '/' && next === '/') {
			const end = text.indexOf('\n', i);
			blank(i, end < 0 ? text.length : end);
			i = end < 0 ? text.length : end;
			continue;
		}
		if (c === '/' && next === '*') {
			const end = text.indexOf('*/', i + 2);
			blank(i, end < 0 ? text.length : end + 2);
			i = end < 0 ? text.length : end + 2;
			continue;
		}
		// A quote in one begins no string.
		const past = c === '/' ? pastRegex(text, i) : -1;
		if (past > 0) {
			blank(i + 1, past - 1);
			i = past;
			continue;
		}
		if (c === '"' || c === "'" || c === '`') {
			let k = i + 1;
			while (k < text.length) {
				if (text[k] === '\\') { k += 2; continue; }
				if (text[k] === c) break;
				k++;
			}
			blank(i + 1, k);
			i = k + 1;
			continue;
		}
		i++;
	}
	return out.join('');
}

/** The text of every string and template, without what is worked out inside one: `[{ text, at }]`. */
export function literals(src) {
	const out = [];
	// What each open brace is: one of the code's, or the way back into a template.
	const open = [];
	let i = 0;
	const until = (ends) => {
		const at = i;
		while (i < src.length && !ends()) i += src[i] === '\\' ? 2 : 1;
		out.push({ text: src.slice(at, i), at });
	};
	const template = () => {
		until(() => src[i] === '`' || src.startsWith('${', i));
		if (src[i] === '$') open.push('template');
		i += src[i] === '$' ? 2 : 1;
	};
	while (i < src.length) {
		const c = src[i];
		const past = c === '/' ? pastRegex(src, i) : -1;
		if (src.startsWith('//', i)) while (i < src.length && src[i] !== '\n') i += 1;
		else if (src.startsWith('/*', i)) i = (src.indexOf('*/', i + 2) + 1 || src.length) + 1;
		else if (past > 0) i = past;
		else {
			i += 1;
			if (c === '"' || c === "'") { until(() => src[i] === c); i += 1; }
			else if (c === '`') template();
			else if (c === '{') open.push('code');
			else if (c === '}' && open.pop() === 'template') template();
		}
	}
	return out;
}

const RULES = [
	{
		name: 'no-markup-from-strings',
		why: 'Every element is built with `el()`; a model file must have no way '
			+ 'to become markup.',
		find: /\.(innerHTML|outerHTML)\s*=|\.insertAdjacentHTML\(|document\.write\(/g,
	},
	{
		name: 'no-empty-catch',
		why: 'A `catch` with nothing in it swallows the reason. Say why it is '
			+ 'safe to ignore, even if the body stays empty.',
		// `catch {}` and `catch (e) {}` with nothing but space between braces.
		// Read from the *raw* text, not the blanked copy: a comment in the body
		// is exactly what this rule is asking for, and blanking it out would
		// turn every well-explained one into a finding.
		raw: true,
		find: /catch\s*(\([^)]*\))?\s*\{\s*\}/g,
	},
	{
		name: 'no-stray-console',
		why: 'Left-over logging. Put it behind a flag, or take it out.',
		find: /\bconsole\.(log|debug)\(/g,
		// The flag-guarded one in runner.js is the exception this allows: a
		// `globalThis.__SEG` a few lines above means somebody turned it on.
		allow: (file, text, at) => {
			const before = text.slice(Math.max(0, at - 400), at);
			return /globalThis\.__[A-Z_]+/.test(before);
		},
	},
	{
		name: 'no-bare-storage',
		why: 'The browser\'s storage can throw at every step: where site data is '
			+ 'blocked, in a private window, when the quota is spent. Reach it '
			+ 'through ui/browserstore.js, which never does.',
		find: /\b(localStorage|sessionStorage)\b/g,
		allow: (file) => file.endsWith('ui/browserstore.js'),
	},
	{
		name: 'no-control-characters',
		why: 'A control character written raw makes the whole file binary to '
			+ 'grep and to a diff. Write it as an escape.',
		// In the raw text: a string or a regular expression is where one hides.
		raw: true,
		find: /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/g,
		say: (c) => `\\x${c.charCodeAt(0).toString(16).padStart(2, '0')}`,
	},
	{
		name: 'no-native-boxes',
		why: 'The browser\'s own boxes stop the page, hold one line, and are gone '
			+ 'before the answer has been looked at. Ask with ui/ask.js.',
		find: /(?<![.\w$])(alert|confirm|prompt)\s*\(|\b(window|globalThis)\.(alert|confirm|prompt)\b/g,
	},
];

/**
 * Rule 4: every `state.x = ...` in app.js names a field the literal declares.
 *
 * Reads the `const state = { ... }` literal, takes the keys at its top level,
 * and compares them with every `state.<name> =` and `state.<name> +=` in the
 * file. Text, not a parser -- but the literal has one shape, it is at the top
 * of the file, and the alternative is no check at all.
 */
export function undeclaredState(text) {
	const start = text.indexOf('\nconst state = {');
	if (start < 0) return [];
	// The matching close brace: depth counting from the opening one.
	let depth = 0;
	let end = -1;
	const from = text.indexOf('{', start);
	const src = code(text);
	for (let i = from; i < src.length; i++) {
		if (src[i] === '{') depth++;
		else if (src[i] === '}') {
			depth--;
			if (depth === 0) { end = i; break; }
		}
	}
	if (end < 0) return [];
	const body = src.slice(from + 1, end);
	// Top-level keys only: anything nested belongs to a field, not to `state`.
	const declared = new Set();
	depth = 0;
	let key = '';
	for (let i = 0; i < body.length; i++) {
		const c = body[i];
		if (c === '{' || c === '[' || c === '(') { depth++; continue; }
		if (c === '}' || c === ']' || c === ')') { depth--; continue; }
		if (depth !== 0) continue;
		if (/[A-Za-z0-9_$]/.test(c)) { key += c; continue; }
		if (c === ':' && key) declared.add(key);
		if (!/\s/.test(c) || c === '\n') key = '';
		if (/\s/.test(c) && c !== ' ' && c !== '\t') key = '';
		if (c !== ' ' && c !== '\t' && c !== ':') key = '';
	}
	const out = [];
	const seen = new Set();
	for (const m of src.matchAll(/\bstate\.([A-Za-z_$][A-Za-z0-9_$]*)\s*(?:=[^=]|\+=|-=|\?\?=)/g)) {
		const name = m[1];
		if (declared.has(name) || seen.has(name)) continue;
		seen.add(name);
		out.push({ name, at: m.index });
	}
	return out;
}

/**
 * Rule 5: a named import that nothing in the file uses.
 *
 * Cheap to leave behind and easy to miss -- moving `integratingBlocks` out of
 * edit.js left `COLLECTIONS` and `REMEMBERING_KINDS` imported by a file that
 * no longer mentions either. Harmless, and exactly the kind of harmless thing
 * that accumulates until an import list stops describing what a module needs.
 *
 * **Counted in the raw text, with only the import statements taken out.**
 * The blanked copy the other rules read is not safe here, and finding that out
 * cost three deletions: it blanks the whole inside of a template literal,
 * substitutions included, so `${solverName(sim.solver)}` and
 * `${describeTuple(...)}` looked like no use at all and the imports that fed
 * them were removed. A rule whose finding is "delete this line" has to be
 * wrong in the harmless direction, so this one counts everywhere -- and misses
 * a name that appears only in a comment, which is a finding not made rather
 * than a line wrongly deleted.
 */
export function unusedImports(text) {
	// Every import statement blanked out, so a name is not its own use.
	const src = text.replace(/import\s*\{[^}]*\}\s*from\s*['"][^'"]*['"]\s*;?/g,
		(m) => m.replace(/[^\n]/g, ' '));
	const out = [];
	// Every `import { a, b as c } from '...'` -- the braced form only, since a
	// default or namespace import is nearly always used for its side effect or
	// as `ns.thing`, which this cannot count.
	for (const m of text.matchAll(/import\s*\{([^}]*)\}\s*from\s*['"][^'"]*['"]\s*;?/g)) {
		const names = m[1].split(',').map((n) => n.trim()).filter(Boolean)
			.map((n) => (n.includes(' as ') ? n.split(' as ')[1].trim() : n));
		for (const name of names) {
			if (!/^[A-Za-z_$][\w$]*$/.test(name)) continue;
			// Nowhere at all, now that the import lines themselves are gone.
			if (!new RegExp(`\\b${name}\\b`).test(src)) out.push({ name, at: m.index });
		}
	}
	return out;
}

/**
 * Rule 9: a file that is no JavaScript, such as one with two functions of one name.
 *
 * What a test imports has to be read for the suite to start at all. What only
 * the page starts is text to every other check here, and a mistake of that
 * kind in it is a page that opens blank. Each file is read as the module it
 * is, and not run: all of them in one process of its own, since that takes a
 * flag, and one that cannot be read once more by `--check`, which says where.
 */
export function unreadable(files) {
	const read = `const { SourceTextModule } = require('node:vm');
		const { readFileSync } = require('node:fs');
		const said = {};
		for (const file of process.argv.slice(1)) {
			try { new SourceTextModule(readFileSync(file, 'utf8')); } catch (e) { said[file] = String(e); }
		}
		process.stdout.write(JSON.stringify(said));`;
	const said = JSON.parse(execFileSync(process.execPath, ['--experimental-vm-modules', '--no-warnings', '-e', read, ...files], { encoding: 'utf8' }));
	return Object.entries(said).map(([file, message]) => ({
		file, message, line: Number(/:(\d+)\n/.exec(spawnSync(process.execPath, ['--check', file], { encoding: 'utf8' }).stderr)?.[1] ?? 1),
	}));
}

/** Where the bracket that opens at `at` closes, in text with its strings blanked out. */
function closes(src, at) {
	let depth = 0;
	for (let i = at; i < src.length; i++) {
		if ('([{'.includes(src[i])) depth += 1;
		else if (')]}'.includes(src[i])) {
			depth -= 1;
			if (depth === 0) return i;
		}
	}
	return src.length;
}

/**
 * Rule 10: a button made with a sign for all its words, and no `aria-label`.
 *
 * To a screen reader `×` is "times" and an arrow is "right arrow". A title
 * does not mend it: it is read after the name, as an explanation of it, and the
 * name of a button is what stands on it.
 */
export function signsUnnamed(text) {
	const src = code(text);
	const out = [];
	for (const m of text.matchAll(/\bel\('button',\s*\{/g)) {
		// Not one in a comment.
		if (!src.startsWith('el(', m.index)) continue;
		const from = m.index + m[0].length - 1;
		const to = closes(src, from);
		if (/'aria-label'/.test(text.slice(from, to))) continue;
		const words = text.slice(to + 1, closes(src, m.index + 2));
		if (!/^(\s*,\s*'(\\.|[^'\\])*')+\s*,?\s*$/.test(words)) continue;
		const says = [...words.matchAll(/'((?:\\.|[^'\\])*)'/g)].map(([, w]) => w).join('')
			.replace(/\\u([\da-f]{4})/gi, (_, h) => String.fromCharCode(parseInt(h, 16)));
		if (says && !/[\p{L}\p{N}]/u.test(says)) out.push({ says, at: m.index });
	}
	return out;
}

/** Every name the files export that can be called: a function's, or a constant's that may be one. */
export function exported(texts) {
	const names = new Set();
	for (const text of texts) {
		for (const m of code(text).matchAll(/^export\s+(?:async\s+)?(?:function\*?|const|let|class)\s+([A-Za-z_$][\w$]*)/gm)) names.add(m[1]);
	}
	return names;
}

/**
 * Rule 11: a function of another file's called by its name and not imported.
 *
 * It is a mistake only when the line is run, which in what answers to a key may
 * be on somebody else's page, long after: the file can be read, and the page
 * starts. Called, and neither imported nor named anywhere else in the file -- a
 * parameter, a constant or a part taken out of an object of that name is what
 * is called then -- and not the head of a method of that name. As in rule 5 a
 * name only a comment or a string has is not looked at, nor a call inside a
 * template's `${}`: that is a finding not made.
 */
export function notImported(text, names) {
	const src = code(text);
	const out = [];
	for (const m of src.matchAll(/(?<![\w$.#])([A-Za-z_$][\w$]*)\s*\(/g)) {
		const name = m[1];
		if (!names.has(name)) continue;
		if (new RegExp(`(?<![\\w$.])${name.replace(/\$/g, '\\$')}(?![\\w$]|\\s*\\()`).test(src)) continue;
		if (new RegExp(`\\bfunction\\*?\\s+${name.replace(/\$/g, '\\$')}\\b`).test(src)) continue;
		const open = m.index + m[0].length - 1;
		if (/^\)\s*\{/.test(src.slice(closes(src, open)))) continue;
		out.push({ name, at: m.index });
	}
	return out;
}

/**
 * Rule 12: what the page says in words of its own, written as a program writes.
 *
 * The engines and the importers say one sentence for any number and keep to the
 * letters every terminal has, `3 block(s) -- check them`, and the same in each
 * language they are written in. The page is typeset, and knows the number. A
 * comment in a shader's text is not read by anybody.
 */
export function programWords(text) {
	return literals(text).flatMap(({ text: said, at }) => (
		[...said.replace(/(^|\s)\/\/.*$/gm, (m) => ' '.repeat(m.length)).matchAll(/[a-z]\(s\)|(?<![^\s])--(?![^\s])/g)]
			.map((m) => ({ says: said.slice(Math.max(0, m.index - 24), m.index + m[0].length).trim(), at: at + m.index }))));
}

/** Runs the text rules over `src/`. @returns {Array<{file,line,rule,message}>} */
export function lint(files = sources()) {
	const found = unreadable(files).map((u) => ({
		file: relative(ROOT, u.file), line: u.line, rule: 'no-unreadable-file', message: `${u.message}.`,
	}));
	const callable = exported(files.map((file) => readFileSync(file, 'utf8')));
	for (const file of files) {
		const text = readFileSync(file, 'utf8');
		const src = code(text);
		const where = relative(ROOT, file);
		for (const rule of RULES) {
			rule.find.lastIndex = 0;
			for (const m of (rule.raw ? text : src).matchAll(rule.find)) {
				if (rule.allow?.(file, text, m.index)) continue;
				found.push({
					file: where,
					line: lineAt(text, m.index),
					rule: rule.name,
					message: `${rule.say?.(m[0]) ?? m[0].trim()} — ${rule.why}`,
				});
			}
		}
		for (const u of unusedImports(text)) {
			found.push({
				file: where,
				line: lineAt(text, u.at),
				rule: 'no-unused-import',
				message: `${u.name} is imported and never used.`,
			});
		}
		for (const b of signsUnnamed(text)) {
			found.push({
				file: where,
				line: lineAt(text, b.at),
				rule: 'no-nameless-sign',
				message: `${b.says} — A button that shows a sign says in \`aria-label\` what it does: a screen reader says the sign.`,
			});
		}
		for (const c of notImported(text, callable)) {
			found.push({
				file: where,
				line: lineAt(text, c.at),
				rule: 'no-name-not-imported',
				message: `${c.name} is another file's and is called here, and not imported.`,
			});
		}
		for (const w of /(^|\/)ui\//.test(where) ? programWords(text) : []) {
			found.push({
				file: where,
				line: lineAt(text, w.at),
				rule: 'no-program-words',
				message: `${w.says} \u2014 Say the number with \`plural()\` and write a dash; what an engine says is shown by \`asRead()\`.`,
			});
		}
		if (where.endsWith('ui/app.js')) {
			for (const u of undeclaredState(text)) {
				found.push({
					file: where,
					line: lineAt(text, u.at),
					rule: 'no-undeclared-state',
					message: `state.${u.name} is assigned but not declared in the `
						+ '`state` literal. Declare it there, so that the list `setModel` '
						+ 'resets can be read and checked — see the note beside `prob`.',
				});
			}
		}
	}
	return found;
}

// --- run it ------------------------------------------------------------------

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].split('/').pop())) {
	const found = lint();
	for (const f of found) {
		process.stdout.write(`${f.file}:${f.line}  ${f.rule}\n    ${f.message}\n`);
	}
	const files = sources().length;
	process.stdout.write(found.length
		? `\n${found.length} problem${found.length === 1 ? '' : 's'} in ${files} files\n`
		: `\nclean — ${files} files, ${RULES.length + 6} rules\n`);
	process.exitCode = found.length ? 1 : 0;
}
