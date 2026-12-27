/**
 * Limits and measured data: what the results are set against.
 *
 * A row each: what it is called, what it is of, its value or its points, where
 * it is from, and under them how the run on screen compares -- how much of a
 * limit is used, and when it is passed; how far the model is from what was
 * measured. The chart draws them over the lines they are of (./chart.js), and
 * what they are is in ../domain/references.js.
 *
 * Nothing here is part of a run: a limit typed in is on the chart at once and
 * no result is out of date for it.
 */

import { openModal } from './modal.js';
import { asRead, asTyped, el, rowNames } from './parts.js';
import { dialogInfo } from './dialoginfo.js';
import { readNumber, readPoints } from './readnum.js';
import { chooseSeries } from './peaksdialog.js';
import { fmtValue } from './chart.js';
import { fmtTime } from '../domain/timeseries.js';
import {
	addReference, added, againstLimit, asPoints, compared, fitOf, indexOf, pointsOf, referenceName,
	referenceProblems, referencesOf, removeReference, seriesOf, unsavedTimes, updateReference,
} from '../domain/references.js';

/** How many points are compared one by one before the rest are only counted. */
const POINT_ROWS = 200;

const rounded = (v, digits) => {
	const n = Number(v.toPrecision(digits));
	return n >= 1e6 ? fmtValue(n) : n.toLocaleString('en');
};

/** How a result stands to a limit: `32 % of the limit`, `1.6 times the limit`; null where a share says nothing. */
export function shareSays(share) {
	if (!Number.isFinite(share) || share <= 0) return null;
	if (share === 1) return 'the limit itself';
	if (share > 1) return share < 1.005 ? 'just over the limit' : `${rounded(share, 3)} times the limit`;
	if (share > 0.995) return 'just under the limit';
	return share >= 0.01 ? `${rounded(share * 100, 2)} % of the limit` : `${rounded(1 / share, 2)} times below the limit`;
}

const overSays = (a, unit) => (!a?.over ? '' : a.from === a.to ? ` Over it at ${fmtTime(a.from)} ${unit}.`
	: ` Over it from ${fmtTime(a.from)} to ${fmtTime(a.to)} ${unit}.`);

/**
 * How the results of a run stand to a limit, in a sentence or three.
 *
 * @param {number} limit
 * @param {ArrayLike<number>} t
 * @param {Array<{label: string, values: ArrayLike<number>, unit: string}>} series  what it is on
 * @param {{timeUnit: string, sample?: {over: number, of: number}|null}} how
 * @returns {{text: string, over: boolean}|null}
 */
export function limitSays(limit, t, series, { timeUnit, sample = null }) {
	const read = series.map((s) => ({ s, a: againstLimit(t, s.values, limit) })).filter((x) => x.a);
	if (!read.length) return null;
	const { s, a } = read.reduce((best, x) => (x.a.most > best.a.most ? x : best));
	const unit = s.unit ? ` ${s.unit}` : '';
	const share = shareSays(a.share);
	const many = series.length > 1;
	let text = `${many ? `Highest of ${series.length.toLocaleString('en')} is ${indexOf(s.label)}, ` : 'At most '}`
		+ `${fmtValue(a.most)}${unit} at ${fmtTime(a.when)} ${timeUnit}${share ? `: ${share}` : ''}.${overSays(a, timeUnit)}`;
	let over = a.over > 0;
	// What a dose limit is on is every nuclide's dose together.
	if (many && read.length === series.length && series.every((x) => x.unit === s.unit)) {
		const all = againstLimit(t, added(series.map((x) => x.values)), limit);
		if (all) {
			const part = shareSays(all.share);
			text += ` ${series.length === 2 ? 'Both' : `All ${series.length.toLocaleString('en')}`} together come to ${part ?? `${fmtValue(all.most)}${unit}`}.${overSays(all, timeUnit)}`;
			over ||= all.over > 0;
		}
	}
	if (sample?.of) {
		text += !sample.over ? ` None of ${sample.of.toLocaleString('en')} realisations go over it.`
			: ` ${sample.over.toLocaleString('en')} of ${sample.of.toLocaleString('en')} realisations go over it `
				+ `(${rounded((100 * sample.over) / sample.of, 2)} %).`;
		over ||= sample.over > 0;
	}
	return { text, over };
}

const some = (n, of) => (n === of ? (of === 1 ? 'its one' : `all ${of.toLocaleString('en')}`) : `${n.toLocaleString('en')} of ${of.toLocaleString('en')}`);

/** How far a model is from what was measured, in words. */
export function fitSays(fit, { unit }) {
	const out = [];
	if (!fit.used) return 'None of its points are at a time the run covers.';
	if (fit.factors === fit.used) {
		out.push(fit.used === 1 ? `The model is ${rounded(fit.factor, 3)} times what was measured.`
			: `On average the model is ${rounded(fit.factor, 3)} times what was measured, give or take a factor of `
				+ `${rounded(fit.spread, 3)}: within a factor of two at ${some(fit.within, fit.used)} points.`);
	}
	if (fit.bars) out.push(`It is inside ${some(fit.inside, fit.bars)} ${fit.bars === 1 ? 'bar' : 'bars'}.`);
	if (fit.used > 1 || fit.factors < fit.used) out.push(`Root mean square of the differences: ${fmtValue(fit.rms)}${unit ? ` ${unit}` : ''}.`);
	if (fit.points > fit.used) {
		const n = fit.points - fit.used;
		out.push(`${n.toLocaleString('en')} of its points ${n === 1 ? 'is' : 'are'} outside the run.`);
	}
	return out.join(' ');
}

/** Points as they are typed: one a line, in columns. */
export const pointsText = (ref) => asPoints(pointsOf(ref)).map((p) => p.join('\t')).join('\n');

/** What was made of the lines typed: how many points, over which times, and what was not read. */
export function pointsRead({ points, bad, heading }, timeUnit) {
	const bits = [];
	if (points.length) {
		const times = points.map((p) => p.t);
		const [from, to] = [Math.min(...times), Math.max(...times)];
		bits.push(`${points.length.toLocaleString('en')} point${points.length === 1 ? '' : 's'}, `
			+ `${from === to ? `at ${fmtTime(from)}` : `${fmtTime(from)} to ${fmtTime(to)}`} ${timeUnit}.`);
	}
	if (heading) bits.push(`‘${heading.slice(0, 60)}’ is taken for a heading.`);
	if (bad.length) {
		bits.push(`${bad.length === 1 ? 'One line is' : `${bad.length.toLocaleString('en')} lines are`} not a time and a value: `
			+ `${bad.slice(0, 3).map((b) => `‘${b.slice(0, 40)}’`).join(', ')}${bad.length > 3 ? ', …' : ''}.`);
	}
	return bits.join(' ');
}

/**
 * @param {object} hooks
 * @param {string|null} [hooks.show]   the one to open at, by its name
 * @param {() => object} hooks.project  the raw model
 * @param {() => Array<{label, block, kind, unit, timeDependent?}>|null} hooks.outputs  the
 *   series a run of the model has, or null where the model does not build
 * @param {() => string[]} hooks.charted  the lines on the chart, by label
 * @param {() => {t, outputs, column: (i: number) => ArrayLike<number>|null}|null} hooks.run
 *   the run on screen; `column` answers null for a series still on its way,
 *   and the page has the window drawn again when it comes
 * @param {(i: number, ref: object) => {over: number, of: number}|null} [hooks.sample]
 *   in how many realisations of the sample on screen a limit is passed; null
 *   where there is none, or it is still being worked out
 * @param {(series: string) => string|null} hooks.problemWith  why a run has no such series
 * @param {(name: string) => boolean} hooks.limitable  whether a limit may be of a block
 * @param {() => boolean} hooks.stale  whether the model has changed since that run
 * @param {(times: number[]) => void} hooks.saveTimes  has a run save results at these times as well
 * @param {(i: number) => void} [hooks.fit]  opens the search for the values that fit measured data
 * @param {(label: string) => void} hooks.onChange  after every edit, with what it did
 * @param {(message: string, kind?: string) => void} hooks.onStatus
 * @param {() => void} [hooks.onClose]
 */
export function openReferencesDialog(hooks) {
	const { project } = hooks;
	// What the part at the bottom adds, as it stands: of the first line on the
	// chart until somebody says something else.
	const next = { kind: 'limit', of: null, value: '', name: '', text: '' };
	// The rows whose points are open, by where in the list they are, with what
	// is typed in them: a line that could not be read is still there to mend.
	const open = new Map();
	let show = hooks.show ?? null;
	let bottom = false;

	const timeUnit = () => String(project().simulation?.time_unit ?? 'year');

	const edit = (label, fn) => {
		try {
			fn();
		} catch (e) {
			hooks.onStatus?.(e, 'warn');
			modal.refresh();
			return false;
		}
		hooks.onChange(label);
		modal.refresh();
		return true;
	};

	/** What a limit or measured data may be of: series, and for a limit whole blocks before them. */
	const choices = (kind) => {
		const outputs = hooks.outputs()?.filter((o) => o.timeDependent !== false);
		if (!outputs) return null;
		if (kind === 'data') return outputs;
		const blocks = new Map();
		for (const o of outputs) {
			const block = o.block ?? o.label;
			if (!blocks.has(block)) blocks.set(block, { label: block, kind: o.kind, unit: o.unit, count: 0 });
			blocks.get(block).count += 1;
		}
		return [...blocks.values(), ...outputs.filter((o) => !blocks.has(o.label))];
	};

	const unitOf = (kind, of) => hooks.outputs()?.find((o) => o.label === of || (kind === 'limit' && o.block === of))?.unit ?? '';

	/** What a control is called: by its row, `The limit for the public: where it is from`; one of the form that adds is of none. */
	const called = (row, what) => (row ? `${row}: ${what}` : what[0].toUpperCase() + what.slice(1));

	/** The button that says what one is of, and opens the list of what there is. */
	const ofButton = (kind, of, onSet, label = '') => {
		const says = of || (kind === 'limit' ? 'Choose a block…' : 'Choose a series…');
		const b = el('button', {
			type: 'button', className: 'ghost peak-of', 'aria-haspopup': 'dialog',
			'aria-label': called(label, `${kind === 'limit' ? 'on' : 'of'} ${says}`),
		}, el('span', { className: 'peak-of-name' }, says), el('span', { 'aria-hidden': 'true' }, '▾'));
		b.addEventListener('click', () => {
			const list = choices(kind);
			if (!list) { hooks.onStatus?.('What to choose from comes from the model, and this one does not build.', 'warn'); return; }
			chooseSeries(list, {
				title: kind === 'limit' ? 'A limit on' : 'Measured data of',
				one: true, chosen: [of], topic: 'references-of', onDone: ([one]) => onSet(one),
			});
		});
		return b;
	};

	/** A limit's value, with its unit. */
	const valueBox = (value, unit, onSet, label = '') => {
		const input = el('input', {
			type: 'text', className: 'mono peak-num', value: value === '' || value == null ? '' : String(value),
			spellcheck: false, 'aria-label': called(label, 'the limit'),
		});
		input.addEventListener('change', () => onSet(readNumber(input.value) ?? input.value));
		return el('label', { className: 'peak-need' }, 'at', input, unit ? el('span', { className: 'unit' }, unit) : null);
	};

	/** Points typed or pasted, one a line, with what is made of them said as they are. */
	const pointsBox = (text, onInput, onSet, label = '') => {
		const box = asTyped(el('textarea', {
			className: 'mono ref-points', value: text, rows: 6, spellcheck: false, 'aria-label': called(label, 'the points, one a line'),
			placeholder: '10    5.2\n20    4.9    0.5\n30    4.1    3.6    4.8',
		}));
		const says = el('p', { className: 'hint', role: 'status' });
		const say = () => {
			says.textContent = box.value.trim() ? pointsRead(readPoints(box.value), timeUnit())
				: `One point a line: a time in ${timeUnit()} and a value, then, where it is known, how far off `
					+ 'the value may be, or its lowest and its highest. Two to four columns of a spreadsheet can be pasted as they are.';
		};
		box.addEventListener('input', () => { onInput(box.value); say(); });
		if (onSet) box.addEventListener('change', () => onSet(readPoints(box.value)));
		say();
		return el('div', { className: 'ref-typed' }, box, says);
	};

	/** Each point beside the model at its time. */
	const pointTable = (rows, unit, label) => {
		const table = el('table', { className: 'ref-table mono' }, el('thead', {}, el('tr', {},
			...[`Time (${timeUnit()})`, `Measured${unit ? ` (${unit})` : ''}`, 'Model', 'Model ÷ measured'].map((h) => el('th', { scope: 'col' }, h)))));
		const body = el('tbody', {});
		for (const r of rows.slice(0, POINT_ROWS)) {
			const has = Number.isFinite(r.model);
			body.append(el('tr', {},
				el('td', {}, fmtTime(r.t)),
				el('td', {}, Number.isFinite(r.low) ? `${fmtValue(r.v)} (${fmtValue(r.low)} – ${fmtValue(r.high)})` : fmtValue(r.v)),
				el('td', {}, has ? fmtValue(r.model) : 'outside the run'),
				el('td', {}, has && r.v !== 0 ? rounded(r.model / r.v, 3) : '')));
		}
		table.append(body);
		return el('div', { className: 'ref-table-wrap', tabIndex: 0, role: 'group', 'aria-label': called(label, 'point by point') }, table,
			rows.length > POINT_ROWS ? el('p', { className: 'hint' }, `The first ${POINT_ROWS} of ${rows.length.toLocaleString('en')}.`) : null);
	};

	/** How the run stands to one: `{ says, over, rows, unsaved, unit }`, or null where there is none to compare. */
	const against = (ref, i, run) => {
		if (!run) return null;
		const at = seriesOf(run.outputs, ref);
		if (!at.length) return null;
		const series = at.map((k) => ({ label: run.outputs[k].label, unit: run.outputs[k].unit ?? '', values: run.column(k) }));
		if (series.some((s) => !s.values)) return { waiting: true };
		if (ref.kind === 'limit') {
			const got = limitSays(Number(ref.value), run.t, series, { timeUnit: timeUnit(), sample: hooks.sample?.(i, ref) ?? null });
			return got && { says: got.text, over: got.over };
		}
		const [s] = series;
		const points = pointsOf(ref);
		const rows = compared(points, run.t, s.values);
		return {
			rows, unit: s.unit, says: fitSays(fitOf(rows), { unit: s.unit }),
			unsaved: unsavedTimes(points, run.t, run.t[0], run.t[run.t.length - 1]),
		};
	};

	const row = (ref, i, { label, got, why }) => {
		const limit = ref.kind === 'limit';
		const what = limit ? 'a limit' : 'measured data';
		const change = (patch) => edit(`Change ${what}`, () => updateReference(project(), i, patch));
		const name = el('input', {
			type: 'text', className: 'peak-name', value: referenceName(ref), spellcheck: false, 'aria-label': called(label, 'what it is called'),
		});
		// Emptied, it goes back to being called after what it is of.
		name.addEventListener('change', () => edit(`Rename ${what}`, () => updateReference(project(), i, { name: name.value })));
		const from = el('input', {
			type: 'text', className: 'ref-from', value: String(ref.comment ?? ''), placeholder: 'Where it is from',
			spellcheck: false, 'aria-label': called(label, 'where it is from'),
		});
		from.addEventListener('change', () => change({ comment: from.value }));
		const x = el('button', { type: 'button', className: 'ghost icon', 'aria-label': `Remove ${label}` }, '×');
		x.addEventListener('click', () => { open.clear(); edit(`Remove ${what}`, () => removeReference(project(), i)); });
		const kind = [el('span', { className: 'peak-word' }, limit ? 'Limit on' : 'Measured'),
			ofButton(ref.kind, String(ref.of ?? ''), (of) => change({ of }), label)];
		if (limit) kind.push(valueBox(ref.value, unitOf('limit', ref.of), (value) => change({ value }), label));
		else {
			const n = pointsOf(ref).length;
			const count = `${n.toLocaleString('en')} point${n === 1 ? '' : 's'}`;
			const points = el('button', { type: 'button', className: 'ghost ref-open', 'aria-expanded': String(open.has(i)), 'aria-label': called(label, count) },
				`${count} ${open.has(i) ? '▴' : '▾'}`);
			points.addEventListener('click', () => { if (open.has(i)) open.delete(i); else open.set(i, pointsText(ref)); modal.refresh(); });
			kind.push(points);
			if (hooks.fit && !why && n) {
				const fit = el('button', { type: 'button', className: 'ghost ref-fit', 'aria-label': called(label, 'Fit the model to them…') }, 'Fit the model to them…');
				fit.addEventListener('click', () => hooks.fit(i));
				kind.push(fit);
			}
		}
		const says = why ? el('p', { className: 'peak-why' }, why)
			: got?.says ? el('p', { className: `ref-says${got.over ? ' is-over' : ''}` }, got.says)
				: got?.waiting ? el('p', { className: 'ref-says' }, '…') : null;
		let times = null;
		if (!why && got?.unsaved?.length) {
			const words = 'Save results at these times too';
			const b = el('button', { type: 'button', className: 'ghost', 'aria-label': called(label, words) }, words);
			b.addEventListener('click', () => { hooks.saveTimes(got.unsaved); modal.refresh(); });
			times = el('p', { className: 'ref-says ref-times' },
				`The run saves no result at ${got.unsaved.length.toLocaleString('en')} of its times, and is read between the two saved ones beside each.`, b);
		}
		return el('div', { className: `ref-row${why ? ' is-wrong' : ''}` },
			el('div', { className: 'ref-top' }, name, from, x),
			el('div', { className: 'peak-what' }, ...kind),
			says, times,
			!limit && open.has(i) ? el('div', { className: 'ref-opened' },
				pointsBox(open.get(i), (text) => open.set(i, text), (read) => {
					if (read.points.length) change({ points: read.points });
					else hooks.onStatus?.('No line of that is a time and a value, so the points are as they were.', 'warn');
				}, label),
				got?.rows ? pointTable(got.rows, got.unit, label) : null) : null);
	};

	const modal = openModal({
		info: dialogInfo('references'),
		title: 'Limits and measured data',
		subtitle: 'What the results are set against: drawn on the chart, and compared with the run on screen',
		wide: true,
		className: 'peaks refs',
		onClose: hooks.onClose,
		build(body) {
			const raw = project();
			const list = referencesOf(raw);
			const run = hooks.run();
			const wrong = new Map();
			for (const p of referenceProblems(raw, hooks.problemWith, hooks.limitable)) if (!wrong.has(p.i)) wrong.set(p.i, asRead(p.message));

			if (list.length) {
				const box = el('div', { className: 'peak-list' });
				let at = null;
				const names = rowNames(list.map((ref) => (ref && typeof ref === 'object' ? referenceName(ref) : null)));
				list.forEach((ref, i) => {
					if (!ref || typeof ref !== 'object') return;
					const why = wrong.get(i) ?? null;
					const one = row(ref, i, { label: names[i], why, got: why ? null : against(ref, i, run) });
					if (show !== null && referenceName(ref) === show && (!at || why)) at = one;
					box.append(one);
				});
				body.append(box);
				if (at) requestAnimationFrame(() => { at.scrollIntoView({ block: 'nearest' }); at.querySelector('.peak-of').focus(); });
				show = null;
				if (bottom) requestAnimationFrame(() => { box.scrollTop = box.scrollHeight; });
				bottom = false;
			} else {
				body.append(el('p', { className: 'hint peak-none' },
					'None yet. A limit is a level line on the chart; measured data are points over the line they were measured of.'));
			}

			// --- one more of them
			const outputs = hooks.outputs() ?? [];
			const first = hooks.charted()[0] ?? null;
			const of = next.of ?? (first === null ? ''
				: next.kind === 'data' ? first : outputs.find((o) => o.label === first)?.block ?? first);
			const kinds = el('span', { className: 'seg', role: 'group', 'aria-label': 'What to add' });
			for (const [kind, label] of [['limit', 'A limit'], ['data', 'Measured data']]) {
				const on = next.kind === kind;
				const b = el('button', { type: 'button', className: `seg-btn${on ? ' is-on' : ''}`, 'aria-pressed': String(on) }, label);
				b.addEventListener('click', () => {
					if (on) return;
					// A block is no series and a series may be no block, so what
					// it is of is chosen again.
					next.kind = kind;
					next.of = null;
					modal.refresh();
				});
				kinds.append(b);
			}
			const name = el('input', {
				type: 'text', className: 'ref-name', value: next.name, spellcheck: false, 'aria-label': 'What to call it',
				placeholder: referenceName({ kind: next.kind, of }),
			});
			name.addEventListener('input', () => { next.name = name.value; });
			const add = el('button', { type: 'button', className: 'primary' }, 'Add');
			add.addEventListener('click', () => {
				const done = edit(next.kind === 'limit' ? 'Add a limit' : 'Add measured data', () => {
					if (next.kind === 'limit' && String(next.value).trim() === '') throw new Error('Type the value of the limit.');
					addReference(raw, {
						kind: next.kind, of, name: next.name,
						value: next.value, points: next.kind === 'data' ? readPoints(next.text).points : undefined,
					});
					bottom = true;
				});
				if (done) { Object.assign(next, { value: '', name: '', text: '' }); modal.refresh(); }
			});
			const form = el('div', { className: 'peak-add ref-add' }, kinds,
				el('span', { className: 'peak-word' }, next.kind === 'limit' ? 'on' : 'of'),
				ofButton(next.kind, of, (label) => { next.of = label; modal.refresh(); }),
				next.kind === 'limit' ? valueBox(next.value, unitOf('limit', of), (v) => { next.value = v; }) : null,
				el('span', { className: 'peak-word' }, 'called'), name, add,
				next.kind === 'data' ? pointsBox(next.text, (text) => { next.text = text; }, null) : null);
			body.append(form);

			const done = el('button', { type: 'button', className: 'ghost' }, 'Close');
			done.addEventListener('click', () => modal.close());
			const says = !list.length ? '' : !run ? 'They are compared with the results once the model has been run.'
				: hooks.stale() ? 'Compared with the run on screen, which is older than the model.' : 'Compared with the run on screen.';
			body.append(el('div', { className: 'pdf-foot' }, el('span', { className: 'pdf-note' }, says), done));
		},
	});
	return { refresh: () => modal.refresh(), close: () => modal.close() };
}
