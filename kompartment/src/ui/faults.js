/**
 * When the tool itself goes wrong.
 *
 * What is wrong with a model is listed above the tabs, in words about the model
 * and with the way to its blocks. This is the other kind: a mistake in the
 * program, met while something was being done. The browser writes it to a
 * console nobody has open, what was pressed does not happen, and nothing on the
 * page says why. So it is said on the page: that it was the tool and not the
 * model, that the model is still there, and what there is to send to whoever
 * mends it.
 *
 * What is here has no page in it: which reports are faults and which are noise,
 * which is the same one over again, what the common ones mean, and the text of
 * a report. The strip and the window are in ./app.js.
 */

import { SINGULAR } from '../domain/blocks.js';

/** How many different faults are kept, the latest. */
export const MOST = 20;

/** How many presses before a fault are kept. */
export const MOST_PRESSES = 12;

/** How much of a fault's own message and stack is kept: a message can quote a whole equation. */
const LONGEST_MESSAGE = 600;
const LONGEST_STACK = 4000;

/**
 * The names a browser gives a mistake in a program. Every error this tool
 * raises about a model has a name of its own (`BuildError`, `ParseError`,
 * `SolverError`), so one of these that reaches the reader is the program's.
 * Not plain `Error`, which is what a sentence meant to be read is thrown as.
 */
const PROGRAM = new Set(['TypeError', 'RangeError', 'ReferenceError', 'SyntaxError', 'InternalError', 'EvalError', 'URIError']);

/** What a browser says of an allocation it would not make, in any of its words for it. */
const NO_MEMORY = /allocation failed|out of memory|invalid (typed )?array length|invalid string length|could not allocate|cannot allocate/i;

/** What it says of a file of the page's that did not come. */
const NOT_FETCHED = /failed to fetch|networkerror|load failed|dynamically imported module|importing a module script failed|error loading/i;

/** What it says of a function that called itself too deep. */
const TOO_DEEP = /maximum call stack|too much recursion/i;

/** Said by a browser about itself, or by something put into the page by an extension of the reader's. */
const NOISE = /^(uncaught )?resizeobserver loop|^script error\.?$/i;
const EXTENSION = /\b(chrome|moz|safari|safari-web|ms-browser)-extension:\/\//i;

/** Whether an error by this name is a mistake in the program rather than something said about a model. */
export function isProgramFault({ name, message } = {}) {
	// Raised by the transport operation about the numbers it was given.
	if (/^transport operation:/.test(message ?? '')) return false;
	return PROGRAM.has(name);
}

/** Whether what went wrong is that there was no more memory. */
export const isMemory = (message) => NO_MEMORY.test(message ?? '');

const cut = (text, most) => (text.length > most ? `${text.slice(0, most)}…` : text);

/**
 * What a browser reports, as a fault: `{ name, message, stack, at }`; null for
 * what is not the tool's.
 *
 * @param {object} ev  an `error` or an `unhandledrejection` event, or what of
 *   one there is: a worker's has a message and a place and no error
 */
export function faultOf(ev, at = Date.now()) {
	const e = ev?.reason ?? ev?.error ?? null;
	const thrown = e && typeof e === 'object' ? e : null;
	const message = String((thrown ? thrown.message : e ?? ev?.message) ?? '').replace(/^Uncaught (\(in promise\) )?/, '');
	const name = String(thrown?.name ?? /^(\w*Error)\b/.exec(message)?.[1] ?? 'Error');
	const place = ev?.filename ? `at ${ev.filename}:${ev.lineno ?? 0}:${ev.colno ?? 0}` : '';
	const stack = String(thrown?.stack ?? place);
	// Closing one of the browser's dialogs is answered with a rejection by this
	// name, and so is a request given up on purpose.
	if (name === 'AbortError') return null;
	if (NOISE.test(message) || EXTENSION.test(stack) || EXTENSION.test(ev?.filename ?? '')) return null;
	return {
		name,
		message: cut(message.replace(new RegExp(`^${name}: `), ''), LONGEST_MESSAGE) || 'no message',
		stack: cut(stack, LONGEST_STACK),
		at,
	};
}

/** Where in the program it was: the first line of its stack that names a file. */
export function placeOf(stack) {
	const line = String(stack ?? '').split('\n').find((l) => /:\d+:\d+\)?\s*$/.test(l)) ?? '';
	return line.trim();
}

/**
 * The faults met, the latest last. The same one again is counted and not
 * listed again: a fault in what draws the page comes with every movement of the
 * pointer.
 */
export function faultLog({ most = MOST } = {}) {
	const list = [];
	const same = (a, b) => a.name === b.name && a.message === b.message && placeOf(a.stack) === placeOf(b.stack);
	return {
		/** @returns {{fault: object, again: boolean}}  the fault as it is kept, and whether it had been met before */
		add(fault) {
			const had = list.find((f) => same(f, fault));
			if (had) {
				had.times += 1;
				had.last = fault.at;
				return { fault: had, again: true };
			}
			const kept = { ...fault, times: 1, last: fault.at };
			list.push(kept);
			if (list.length > most) list.shift();
			return { fault: kept, again: false };
		},
		get list() { return [...list]; },
		clear() { list.length = 0; },
	};
}

/**
 * What a fault means, where it is one of the few that mean something to the
 * reader: a sentence on what happened and one on what to do. Null for the rest,
 * whose words are about the program.
 */
export function meaningOf({ message = '' } = {}) {
	if (isMemory(message)) {
		return {
			what: 'The browser had no more memory to give.',
			help: 'Closing other tabs, keeping fewer runs beside this one, and asking for fewer output times '
				+ 'or fewer realisations all need less.',
		};
	}
	if (NOT_FETCHED.test(message)) {
		return {
			what: 'A file the tool needs did not arrive.',
			help: 'The network was away, or a new version was put out while this page was open. Load the page again.',
		};
	}
	if (TOO_DEEP.test(message)) {
		return {
			what: 'The browser stopped a calculation that went too deep.',
			help: 'Undo the last edit if it keeps coming back: something in the model may refer to itself.',
		};
	}
	return null;
}

/**
 * How a failure of a run is said in the list of problems, where it was the
 * program and not the model that failed. Null for a message about a model,
 * which stands as it is.
 *
 * @param {{name?: string, message?: string}} error
 * @param {string} [doing]  what stopped, to begin a sentence with
 * @returns {{what: string, message: string}|null}
 */
export function saidOfRun({ name, message } = {}, doing = 'The calculation') {
	const memory = isMemory(message);
	if (!memory && !isProgramFault({ name, message })) return null;
	const means = meaningOf({ message });
	return {
		what: memory ? 'memory' : 'the tool',
		message: means
			? `${means.what} ${means.help}`
			: `${doing} stopped on a mistake in the tool, not in the model: ${message}`,
	};
}

/** What an error is about, by the name of its class. */
const ABOUT = {
	BuildError: 'the model', EditError: 'the model', ArrangementError: 'the model', ModelShapeError: 'the model',
	ParseError: 'an equation', IndexError: 'index lists', FunctionError: 'a function', LookupError: 'a lookup table',
	TransportError: 'a transport', FarfError: 'a far-field path', LaplacePathError: 'a far-field path', ProfileError: 'a profile',
	OptimiseError: 'the optimisation', DataTableError: 'the data file',
	ZipError: 'the file', GzipError: 'the file', InflateError: 'the file', XMLError: 'the file', XLSXError: 'the file',
	HDF5Error: 'the file', HDF5ReadError: 'the file', ImportError: 'the file', ExportError: 'the file',
};

/**
 * What an error is about, in words, for the column beside what it says: the
 * name of its class is the program's word for it. An error that has been given
 * words for a name keeps them.
 *
 * @param {{name?: string, blockName?: string|null}} error
 * @param {string|null} [about]  what was being done, or with what: said of an
 *   error that names no block, and of one whose class says nothing
 */
export function aboutOf({ name, blockName } = {}, about = null) {
	if (name && !/Error$/.test(name)) return name;
	if (about && !blockName) return about;
	if (name === 'ValidationError') return blockName ? 'settings' : 'the model';
	return (Object.hasOwn(ABOUT, name ?? '') ? ABOUT[name] : about) ?? 'the run';
}

/**
 * One press, in words that name the control and nothing the reader wrote: its
 * kind, its id or its class, and the tab or the part it is on.
 *
 * @param {Element|null} target
 * @param {string} how  `click`, or the keys
 */
export function pressName(target, how) {
	const control = target?.closest?.('button, a, input, select, textarea, summary, [role="menuitem"], [role="tab"], [data-tab], [id]') ?? target;
	if (!control?.tagName) return how;
	const classes = [...(control.classList ?? [])].filter((c) => !/^is-/.test(c)).slice(0, 2);
	const tab = control.dataset?.tab;
	const name = control.tagName.toLowerCase()
		+ (control.id ? `#${control.id}` : classes.map((c) => `.${c}`).join(''))
		+ (tab ? `[${tab}]` : '');
	const home = control.closest?.('dialog, .menu, header, footer, #sidebar, .panel');
	const within = home && home !== control
		? home.id ? ` in #${home.id}` : ` in ${home.tagName.toLowerCase()}${home.classList?.[1] ? `.${home.classList[1]}` : home.classList?.[0] ? `.${home.classList[0]}` : ''}`
		: '';
	return `${how} ${name}${within}`;
}

/** The presses before a fault, the latest last. */
export function pressTrail({ most = MOST_PRESSES } = {}) {
	const list = [];
	return {
		note(text, at = Date.now()) {
			list.push({ text, at });
			if (list.length > most) list.shift();
		},
		get list() { return [...list]; },
	};
}

/** How large a model is, and none of what is in it. */
export function sizeOf(raw, kinds, chars = null) {
	if (!raw) return 'none open';
	const parts = [...kinds, 'index_lists'].filter((k) => raw[k]?.length).map((k) => {
		const n = raw[k].length;
		return `${n.toLocaleString('en-US')} ${(n === 1 ? SINGULAR[k] ?? k.replace(/s$/, '') : k).replace(/_/g, ' ')}`;
	});
	return `${parts.join(', ') || 'no blocks'}${chars ? `; ${Math.max(1, Math.round(chars / 1024)).toLocaleString('en-US')} kB` : ''}`;
}

/**
 * A report of the faults met, for whoever is to mend them.
 *
 * What the program was doing and what it runs on, and of the model how large it
 * is. Not the model, and not the part of the address after `#`, where a link
 * holds one.
 *
 * @param {object} o
 * @param {Array<object>} o.faults
 * @param {Array<{text: string, at: number}>} [o.presses]
 * @param {Record<string, string>} o.about  lines of `name: what`
 */
export function faultReport({ faults, presses = [], about = {} }) {
	const time = (ms) => new Date(ms).toISOString().replace('T', ' ').slice(0, 19);
	const width = Math.max(...Object.keys(about).map((k) => k.length), 0);
	const lines = [
		'Kompartment: a fault in the tool',
		'',
		...Object.entries(about).map(([k, v]) => `${`${k}:`.padEnd(width + 2)}${v}`),
	];
	for (const f of [...faults].reverse()) {
		lines.push('', `${time(f.at)} UTC   ${f.name}: ${f.message}`);
		if (f.times > 1) lines.push(`${f.times.toLocaleString('en-US')} times, the last at ${time(f.last)} UTC`);
		if (f.during) lines.push(`while ${f.during}`);
		// A stack opens with the error itself in Chrome and not in the others.
		const stack = String(f.stack ?? '').split('\n').map((l) => l.trim()).filter((l) => l && !l.endsWith(`${f.name}: ${f.message}`));
		lines.push(...stack.map((l) => `    ${l}`));
	}
	if (presses.length) {
		lines.push('', 'Pressed before it, the last one last');
		for (const p of presses) lines.push(`    ${time(p.at).slice(11)}   ${p.text}`);
	}
	return lines.join('\n');
}
