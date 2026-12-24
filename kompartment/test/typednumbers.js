/**
 * Numbers typed and pasted with a decimal comma: every box that takes one reads
 * it, a list tells a comma that parts two numbers from one inside a number, and
 * an equation, where a comma parts arguments, offers the point.
 */

import { readFileSync, readdirSync } from 'node:fs';
import {
	commaNote, readNamesOrNumbers, readNumberList, readPair, readRanges, typedNumber, typedText,
} from '../src/ui/readnum.js';
import { parsePointsText } from '../src/ui/lookup-editor.js';
import { bandsText, describeBands, parseBands } from '../src/ui/probdialog.js';
import { ordinal, percentOf } from '../src/domain/distribution.js';
import { probabilisticLogLines } from '../src/domain/runlog.js';
import * as S from '../src/domain/suggest.js';
import * as ed from '../src/domain/edit.js';

const json = JSON.stringify;
const assert = (ok, message) => { if (!ok) throw new Error(message ?? 'assertion failed'); };
const same = (got, want, about) => assert(json(got) === json(want), `${about}: ${json(got)}, not ${json(want)}`);

export const TESTS = [
	['typed numbers: a list tells a decimal comma from one that parts two numbers', () => {
		const cases = [
			// A column out of a Swedish spreadsheet, and one out of an English.
			['0,5\n1,5', [0.5, 1.5]], ['0.5\n1.5', [0.5, 1.5]],
			['1,5; 2,5', [1.5, 2.5]], ['1,5, 2,5, 3', [1.5, 2.5, 3]], ['1, 2, 3', [1, 2, 3]],
			// No number until its commas part it: then commas part them all.
			['0.1,0.2,0.3', [0.1, 0.2, 0.3]], ['1,2,3', [1, 2, 3]], ['1,2,3\n4,5', [1, 2, 3, 4, 5]], ['1e-3,2e-3', [1e-3, 2e-3]],
			// What the page wrote with points, and one added with a comma.
			['0.5 2.5 1,5', [0.5, 2.5, 1.5]],
			// A comma by itself, and thousands as a spreadsheet writes them.
			['1 ,2 ,3', [1, 2, 3]], ['5,', [5]], ['1\u00a0234,5\n2\u202f000', [1234.5, 2000]],
			['', []], ['−1,5 2', [-1.5, 2]],
		];
		for (const [text, want] of cases) {
			const { values, bad } = readNumberList(text);
			same(values, want, json(text));
			assert(!bad.length, `${json(text)} left ${json(bad)}`);
		}
		same(readNumberList('x,y; 1,5 soon'), { values: [1.5], bad: ['x,y', 'soon'] }, 'what is no number');
		same(readNumberList('1,2,x 3'), { values: [3], bad: ['1,2,x'] }, 'a word its commas do not part into numbers');
		same(readNamesOrNumbers('t_on, 1000; 2,5 Cap.t_off'), ['t_on', 1000, 2.5, 'Cap.t_off'], 'names and numbers');
	}],

	['typed numbers: a box is given what was typed, or told that it is no number', () => {
		assert(typedNumber('0,5') === 0.5 && typedNumber(' 1 000 ') === 1000 && typedNumber('6,21E12') === 6.21e12);
		assert(typedNumber('') === 0 && typedNumber('', null) === null, 'an empty box');
		for (const bad of ['x', '1,2,3', 'Infinity', '0x10', '1e999']) assert(Number.isNaN(typedNumber(bad, null)), bad);
		assert(typedText('0,5') === '0.5' && typedText('  soon ') === 'soon' && typedText('') === '', 'text for a reader of its own');
		// The one shape two readers read a thousand times apart is said.
		assert(/^1,500 is read as 1\.5: .* Write 1500 /.test(commaNote('1,500')), String(commaNote('1,500')));
		for (const plain of ['0,500', '1,5', '2,50', '1234,567', '1.500', '1500', '']) assert(commaNote(plain) === null, plain);
	}],

	['typed numbers: a table’s points, with a decimal comma where something else parts the two', () => {
		const pairs = [
			['0,5\t1,2', [0.5, 1.2]], ['0,5;1,2', [0.5, 1.2]], ['0,5 1,2', [0.5, 1.2]], ['0,5, 1,2', [0.5, 1.2]],
			['0;0,5', [0, 0.5]], ['1 000\t0,5', [1000, 0.5]], ['1e5\t1,5e-3', [1e5, 1.5e-3]],
			// As before: a comma alone parts them.
			['0,1', [0, 1]], ['0 ,1', [0, 1]], ['0.5,1.2', [0.5, 1.2]], ['0, 1', [0, 1]], ['20 9', [20, 9]],
			// Two readings, or none.
			['0,5,1,2', null], ['10 5\t3', null], ['x, 2', null], ['7', null], ['1 2 3', null],
		];
		for (const [line, want] of pairs) same(readPair(line), want, json(line));
		const { points, error } = parsePointsText('# år\n0,5\t1,2\n10\t4,25\n\n');
		assert(error === null, String(error));
		same(points, [[0.5, 1.2], [10, 4.25]], 'pasted');
		assert(/^Line 2 has 4 values/.test(parsePointsText('0, 1\n0,5,1,2').error) && /^Line 1 has 1 value;/.test(parsePointsText('7').error));
	}],

	['typed numbers: percentile bands with decimals, and what will be drawn of them', () => {
		same(parseBands('2,5–97,5'), [0.025, 0.5, 0.975], 'a decimal comma');
		same(parseBands('2,5–97,5, 25–75'), [0.025, 0.25, 0.5, 0.75, 0.975], 'two bands and three commas');
		same(parseBands('0.5-99.5;5 % – 95 % 25–75'), [0.005, 0.05, 0.25, 0.5, 0.75, 0.95, 0.995], 'points, signs and spaces');
		same(readRanges('abc, 5–95').bad, ['abc'], 'what is no range');
		// The box shows what is kept: 0.25 was written 0.3, and applied again it was 0.3.
		for (const text of ['0.25–99.75, 5–95', '2.5–97.5', '1–99']) same(bandsText(parseBands(text)), text, 'there and back');
		assert(describeBands('5–95, 25–75') === 'Drawn: 5–95, 25–75 and the median.', describeBands('5–95, 25–75'));
		assert(/^Drawn: 5–95 and the median\. 10–80 is no band: /.test(describeBands('5–95, 10–80')), describeBands('5–95, 10–80'));
		assert(/^No band to draw\./.test(describeBands('')) && /'x' is not a pair\.$/.test(describeBands('5–95, x')));
	}],

	['typed numbers: a percentile is called by its name, in the dialogs and in the run’s log', () => {
		const names = { 1: '1st', 2: '2nd', 3: '3rd', 5: '5th', 11: '11th', 12: '12th', 13: '13th', 21: '21st', 2.5: '2.5th', 97.5: '97.5th', 99: '99th' };
		for (const [n, name] of Object.entries(names)) assert(ordinal(Number(n)) === name, `${n}: ${ordinal(Number(n))}`);
		assert(percentOf(0.07) === 7 && percentOf(0.025) === 2.5 && percentOf(0.0025) === 0.25);
		const log = probabilisticLogLines({ iterations: 5, plan: [1, 2], stats: { tornado: { low: 0.025, high: 0.975 } } }).join('\n');
		assert(log.includes('swung to the 2.5th and 97.5th percentiles'), log);
	}],

	['typed numbers: an equation refused for a decimal comma offers the point', () => {
		const m = {
			parameters: [{ name: 'k', value: 2 }],
			expressions: [
				{ name: 'Half', equation: '0,5 * k + 1,25' },
				{ name: 'Inside', equation: '(0,5 + k) * 2' },
				{ name: 'Decay', equation: 'exp(-0,5*time)' },
				{ name: 'Lesser', equation: '0,5 * min(1,2)' },
				{ name: 'Table', equation: 'k,2' },
			],
			simulation: { start_time: 0, end_time: 1 },
		};
		const fixOf = (name) => {
			const p = ed.allEquationProblems(m).find((x) => x.name === name);
			assert(p, `${name} is not refused`);
			return S.fixFor(m, p.message, p.name, { equation: S.equationAt(m, p.name, p.field, p.index) });
		};
		const half = fixOf('Half');
		same([half?.written, half?.to], ['0,5 and 1,25', ['0.5 and 1.25']], 'both numbers of one equation');
		assert(S.applyNameFix(m, 'Half', 'equation', null, half, half.to[0]) && m.expressions[0].equation === '0.5 * k + 1.25', m.expressions[0].equation);
		same(fixOf('Inside')?.to, ['0.5'], 'in brackets');
		const decay = fixOf('Decay');
		same(decay?.to, ['0.5'], 'an argument too many');
		assert(S.fixedEquation('exp(-0,5*time)', decay, '0.5') === 'exp(-0.5*time)');
		// The comma that parts two arguments is left where it is.
		const lesser = fixOf('Lesser');
		same(lesser?.to, ['0.5'], 'outside the call');
		assert(S.fixedEquation('0,5 * min(1,2)', lesser, '0.5') === '0.5 * min(1,2)', S.fixedEquation('0,5 * min(1,2)', lesser, '0.5'));
		assert(fixOf('Table') === null, 'a comma between a name and a number is no decimal mark');
		// Put in, none of them is a problem any more.
		for (const name of ['Inside', 'Decay', 'Lesser']) {
			const fix = fixOf(name);
			assert(S.applyNameFix(m, name, 'equation', null, fix, fix.to[0]), name);
		}
		same(ed.allEquationProblems(m).map((p) => p.name), ['Table'], 'what is left');
	}],

	['typed numbers: no box of the page reads what was typed with Number()', () => {
		const dir = new URL('../src/ui/', import.meta.url);
		// Whole numbers in a browser's own number box, a drop-down's value, and the like.
		const own = { 'shapedialog.js': 1, 'savedialog.js': 1 };
		for (const file of readdirSync(dir).filter((f) => f.endsWith('.js'))) {
			const src = readFileSync(new URL(file, dir), 'utf8');
			const found = src.match(/\bNumber\((?:input|box|area|r|v1|v2|vIn|pIn|qIn|seedBox|lamBox)\.value(?:\.trim\(\))?\)/g) ?? [];
			assert(found.length === (own[file] ?? 0), `${file}: ${found.join(', ')} -- use typedNumber of readnum.js`);
			// Nor hands it to an edit that does.
			const handed = src.match(/\bed\.(?:setHalfLife|setDecayRatio|addDecayPair)\([^;]*?(?<!typedNumber\()\b\w+\.value\)/g) ?? [];
			assert(!handed.length, `${file}: ${handed.join(', ')} -- use typedNumber of readnum.js`);
		}
	}],
];
