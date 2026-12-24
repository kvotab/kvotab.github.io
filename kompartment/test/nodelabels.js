/**
 * A block's two lines on the diagram and a tile's name on the Matrix, fitted to
 * the room they have (../src/ui/nodelabels.js and the outlines' widths in
 * ../src/ui/shapes.js).
 *
 *   node test/run.js "^labels"      the part the suite runs
 *
 * There is no canvas here, so a width is a number of characters times the
 * face's own: seven units for a name, 6.33 for the second line. What a browser
 * measures instead is held to the outlines, on every bundled example, by
 * resources/tests/site/test-chrome-kompartment-labels.py.
 */

import { readFileSync } from 'node:fs';
import {
	FACES, blockLines, fitLists, fitText, fitValue, sizeFor, widthOf, wordPieces,
} from '../src/ui/nodelabels.js';
import { SHAPES, shapeMiddle, shapeRoom } from '../src/ui/shapes.js';

/** [name, fn] for the suite. */
export const TESTS = [];
const test = (name, fn) => TESTS.push([`labels: ${name}`, fn]);

function assert(cond, msg) {
	if (!cond) throw new Error(msg ?? 'assertion failed');
}

const json = (v) => JSON.stringify(v);
const near = (a, b, what) => assert(Math.abs(a - b) < 1e-9, `${what}: ${a}, not ${b}`);
const src = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');

test('an outline is as wide at a height as it is drawn there', () => {
	// By hand: a hexagon's bevel is 21.6 of 120 across, and a line between 30
	// and 32 of 44 has come 10 of its 22 down it at the lower end.
	near(shapeRoom('hexagon', 120, 44, 30, 32), 120 - 2 * 21.6 * (10 / 22), 'hexagon');
	near(shapeRoom('diamond', 140, 56, 34, 36), 100, 'diamond');
	near(shapeRoom('diamond', 140, 56, 20, 22), 100, 'diamond, over its middle');
	near(shapeRoom('ellipse', 100, 50, 38, 40), 80, 'ellipse');
	for (const shape of ['rounded', 'rect', 'cylinder']) near(shapeRoom(shape, 136, 54, 30, 40), 136, shape);
	// Whole across the middle, nothing at a point, and never less than nothing.
	for (const shape of Object.keys(SHAPES)) near(shapeRoom(shape, 100, 50, 25, 25), 100, `${shape} across the middle`);
	near(shapeRoom('diamond', 100, 50, 0, 10), 0, 'a diamond’s point');
	near(shapeRoom('ellipse', 100, 50, 45, 80), 0, 'below an ellipse');
	// Under a cylinder's lid, not across it.
	near(shapeMiddle('cylinder', 54), 27 + 4.5, 'a cylinder');
	near(shapeMiddle('rounded', 54), 27, 'a box');
});

test('a text is said whole where it fits, and cut with a mark where it does not', () => {
	assert(fitText('Conc', 28, 'name') === 'Conc', 'four letters in room for four');
	assert(fitText('Concentration', 28, 'name') === 'Con…', fitText('Concentration', 28, 'name'));
	assert(widthOf(fitText('Concentration', 60, 'name'), 'name') <= 60);
	// No space left hanging before the mark, and never nothing at all.
	assert(fitText('if (x > 1)', 4 * 6.33, 'sub') === 'if…', json(fitText('if (x > 1)', 4 * 6.33, 'sub')));
	assert(fitText('Concentration', 1, 'name') === 'C…');
	assert(fitText('C', 1, 'name') === 'C' && fitText('', 1, 'name') === '' && fitText(null, 9, 'name') === '');
	// A character outside the first plane is one letter, not half of one.
	assert(fitText('𝛼𝛽𝛾𝛿𝜀', 28, 'name') === '𝛼𝛽𝛾…', fitText('𝛼𝛽𝛾𝛿𝜀', 28, 'name'));
});

test('the lists a block is over keep their count, and the longest name gives way', () => {
	const say = (names, total, letters) => fitLists(names, total, letters * 6.33 + 0.01);
	assert(say(['Radionuclides'], 4, 17) === 'Radionuclides (4)');
	assert(say(['Radionuclides'], 4, 15) === 'Radionucli… (4)', say(['Radionuclides'], 4, 15));
	// Object is six letters and stays whole while the other has letters to give.
	assert(say(['Radionuclides', 'Object'], 12, 20) === 'Radio… x Object (12)', say(['Radionuclides', 'Object'], 12, 20));
	assert(say(['Radionuclides', 'Object'], 12, 18) === 'Rad… x Object (12)');
	assert(say(['Radionuclides', 'Object'], 12, 17) === 'Rad… x Obje… (12)', say(['Radionuclides', 'Object'], 12, 17));
	// Two long ones give way together.
	assert(say(['Radionuclides', 'Compartments'], 48, 22) === 'Radion… x Compar… (48)', say(['Radionuclides', 'Compartments'], 48, 22));
	// Too narrow for any of them: how many lists, and then the count alone.
	assert(say(['Radionuclides', 'Object'], 12, 15) === '2 lists (12)', say(['Radionuclides', 'Object'], 12, 15));
	assert(say(['Radionuclides', 'Object'], 12, 6) === '(12)');
	assert(say(['Radionuclides'], 1234, 9) === '(1234)', say(['Radionuclides'], 1234, 9));
	// The count is in every one of them that has the room of the count.
	for (let letters = 6; letters < 40; letters++) {
		for (const names of [['Radionuclides'], ['Object'], ['Radionuclides', 'Object'], ['A', 'BC', 'Compartments']]) {
			const text = say(names, 120, letters);
			assert(text.endsWith('(120)'), `${letters} letters: ${text}`);
			assert([...text].length <= letters, `${letters} letters: ${text}`);
		}
	}
});

test('a value is rounded to fit, and never cut', () => {
	const say = (value, unit, letters) => fitValue(value, unit, letters * 6.33 + 0.01);
	assert(say('0.0002', '1/year', 13) === '0.0002 1/year');
	assert(say('0.0002', '1/year', 12) === '0.0002');
	assert(say('2.6666666666666665', '', 8) === '2.666667', say('2.6666666666666665', '', 8));
	assert(say('123456789012345', 'Bq', 9) === '1.2346e14', say('123456789012345', 'Bq', 9));
	assert(say('0.000012345678', '', 9) === '1.2346e-5', say('0.000012345678', '', 9));
	assert(say(5, '', 9) === '5' && say(0, '1/year', 9) === '0 1/year' && say('', '', 9) === '');
	// What comes of rounding is the number, near enough.
	for (const v of [Math.PI, 1e6 / 7, -2e-9 / 3, 6.02214076e23]) {
		for (let letters = 8; letters < 20; letters++) {
			const text = say(v, '', letters);
			assert(Math.abs(Number(text) / v - 1) < 0.06, `${v} in ${letters}: ${text}`);
		}
	}
	// Text is no number, and is cut as text is.
	assert(say('12 entries of it', '', 8) === '12 entr…', say('12 entries of it', '', 8));
});

test('the two lines are centred on the block, and stay inside its outline', () => {
	const plain = blockLines({ shape: 'rounded', w: 136, h: 54, name: 'Water', sub: () => 'init 0' });
	assert(plain.name.y === 20 && plain.sub.y === 35 && plain.name.squeeze === null, json(plain));
	// A block with nothing to add has its name in the middle.
	const alone = blockLines({ shape: 'rounded', w: 136, h: 54, name: 'Water', sub: () => '' });
	assert(alone.name.y === 28 && alone.sub === null, json(alone));
	assert(blockLines({ shape: 'rounded', w: 136, h: 35, name: 'Water' }).sub === null);
	// Where the block has something else in its middle, the name is put.
	assert(blockLines({ shape: 'rect', w: 200, h: 78, name: 'Release', at: 17 }).name.y === 17);
	// Whatever the shape, the size and the words: no wider than the outline is
	// where the line is, and no lower than its foot.
	const words = ['Q', 'Water', 'Well_concentration', 'Mean_dose_after_the_ice_has_gone'];
	for (const shape of Object.keys(SHAPES)) {
		for (const w of [80, 112, 136, 240]) {
			for (const h of [44, 54, 90]) {
				for (const name of words) {
					for (const corner of [null, { right: 33, bottom: 24.5 }]) {
						const lines = blockLines({ shape, w, h, name, corner, sub: (room) => fitText('Radionuclides (4)', room, 'sub') });
						const what = `${shape} ${w} x ${h}, ${name}${corner ? ', a mark in the corner' : ''}: ${json(lines)}`;
						const width = lines.name.squeeze ?? widthOf(lines.name.text, 'name');
						const at = (y) => shapeRoom(shape, w, h, y, y);
						if (width > 20) assert(width <= at(lines.name.y), what);
						assert(widthOf(lines.sub.text, 'sub') <= Math.max(20, at(lines.sub.y)), what);
						assert(lines.name.y >= 5 && lines.sub.y <= h - 5 && lines.sub.y - lines.name.y >= 14, what);
						// Clear of the mark: beside it, or under it.
						if (corner && lines.name.y - 5 < corner.bottom && width > 20) {
							assert(w / 2 - width / 2 >= corner.right, `on the mark: ${what}`);
						}
					}
				}
			}
		}
	}
});

test('a name cut beside a corner’s mark goes under it, where that says more', () => {
	const corner = { right: 33, bottom: 24.5 };
	const sub = (room) => fitLists(['Radionuclides'], 4, room);
	const box = { shape: 'rounded', w: 136, h: 54, corner, sub };
	// Short enough beside it: left in the middle.
	assert(blockLines({ ...box, name: 'Conc' }).name.y === 20);
	const lower = blockLines({ ...box, name: 'Mean_dose_after' });
	assert(lower.name.text === 'Mean_dose_after' && lower.name.y === 31 && lower.sub.y === 45, json(lower));
	assert(lower.sub.text === 'Radionuclides (4)', json(lower));
	// Too low a block for two lines under the mark keeps them where they were.
	assert(blockLines({ ...box, h: 46, name: 'Mean_dose_after' }).name.y === 16);
	// A few units too wide is set tighter; more than a twelfth is cut.
	const seventeen = blockLines({ ...box, corner: null, name: 'Dose_a_century_ag' });
	assert(seventeen.name.squeeze === null, json(seventeen));
	const tight = blockLines({ ...box, w: 130, corner: null, name: 'Dose_a_century_ago' });
	assert(tight.name.text === 'Dose_a_century_ago' && tight.name.squeeze === 124, json(tight));
	const cut = blockLines({ ...box, w: 112, corner: null, name: 'Dose_a_century_ago' });
	assert(cut.name.text === 'Dose_a_century…' && cut.name.squeeze === null, json(cut));
});

test('a name ends a line where a reader would end it', () => {
	const cut = (t) => wordPieces(t).join('|');
	assert(cut('leachRate') === 'leach|Rate' && cut('Well_concentration') === 'Well_|concentration');
	assert(cut('NearField.k_out') === 'Near|Field.|k_|out', cut('NearField.k_out'));
	assert(cut('RNRelease') === 'RN|Release' && cut('Cs137Kd') === 'Cs137|Kd', cut('Cs137Kd'));
	// Not after one letter, and not inside a number.
	assert(cut('pHValue') === 'pH|Value' && cut('a') === 'a' && cut('') === '');
	assert(cut('1.5e-4*Q/2.5') === '1.5e-4*|Q/|2.5', cut('1.5e-4*Q/2.5'));
	assert(cut('soilLeach / (1 + Kd*rho/porosity)') === 'soil|Leach / (|1 + Kd*|rho/|porosity)');
	assert(cut('exp(-lambda*t)') === 'exp(|-lambda*|t)');
	for (const t of ['x', 'Éloignement_Été', '1e-4', 'if(On_since >= Off_since, 1, 0)', '[F.18:00_51_FORSMARK]']) {
		assert(wordPieces(t).join('') === t, t);
	}
});

test('a word a little too long for a tile is set smaller, not broken', () => {
	// Nine letters at 6.63 are 59.7 of 59: a size down keeps the ninth.
	assert(sizeFor('leach', 59, 'rate') === null && sizeFor('', 59, 'rate') === null && sizeFor(undefined, 59, 'rate') === null);
	assert(sizeFor('discharge', 59, 'rate') === 10.75, String(sizeFor('discharge', 59, 'rate')));
	assert(sizeFor('discharges', 59, 'rate') === 9.75, String(sizeFor('discharges', 59, 'rate')));
	// Too long for any size in reach: broken at the size it has.
	assert(sizeFor('undischarged', 59, 'rate') === null, String(sizeFor('undischarged', 59, 'rate')));
	// It is the longest piece that counts, wherever a line may end.
	assert(sizeFor('soilLeach / (1 + Kd*rho/Kd)', 59, 'rate') === null);
	assert(sizeFor('soilLeach / (1 + Kd*rho/porosity)', 59, 'rate') === 10.75);
});

test('the faces measured are the faces the stylesheet draws with', () => {
	const css = src('../css/app.css');
	const rule = (name) => new RegExp(`(?:^|\\n)\\.${name} \\{([^}]*)\\}`).exec(css)?.[1] ?? '';
	for (const [face, name] of [['name', 'gnode-name'], ['sub', 'gnode-sub'], ['group', 'ggroup-name']]) {
		assert(rule(name).includes(`font: ${FACES[face].font} var(${FACES[face].family});`), `${name}: ${rule(name)}`);
	}
	assert(/font-family: var\(--mono\);\s+font-size: 11px;/.test(rule('matrix-rate')) && FACES.rate.font === '11px', rule('matrix-rate'));
	assert(/font-size: 11\.5px;/.test(rule('matrix')) && /font-weight: 650;/.test(rule('matrix-self'))
		&& FACES.tile.font === '650 11.5px', rule('matrix'));
	// The Matrix marks the places its names, its rates and its folded
	// sub-systems may end a line.
	const matrix = src('../src/ui/matrix.js');
	for (const call of ["'matrix-label' }, ...breakable(", "'matrix-rate' }, ...breakable(", "'matrix-system-name' }, ...breakable("]) {
		assert(matrix.includes(call), call);
	}
});
