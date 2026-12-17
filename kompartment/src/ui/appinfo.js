/**
 * What the App designer's parts are, for the information panel
 * (./infopanel.js): the tab itself, each kind of component, what an input can
 * be pointed at, what a result can show, the app's own settings, and the
 * scenes drawn beside it.
 *
 * Plain data, like the other topic files. Every topic ends on the heading of
 * the Guide section that says the rest, and a test holds each of those to a
 * heading that exists.
 */

import { COMPONENTS, STATISTICS, CURVES, THEMES } from '../domain/apps.js';

const KICKER = 'App designer';

/** What each kind of component is for, and what it is set by. */
const PARTS = {
	slider: {
		lead: 'Sets a number by dragging along a range: a parameter’s value, a compartment’s value at '
			+ 'the start, a factor on every index of one, or the end of the run.',
		list: [
			'**Min** and **Max** — the ends of the range. A new slider takes them from the parameter’s '
			+ 'distribution where it has one, and a decade either side of its value where not.',
			'**Scale** — **log** spreads the range evenly in the logarithm, which is how a rate spanning '
			+ 'decades is best dragged; it needs a range above zero.',
			'**Step** — for a linear slider, the steps it moves in: whole years, say. Empty is smooth.',
			'The box beside the name takes a number typed in, inside the range or outside it.',
		],
	},
	number: {
		lead: 'Sets a number typed into a box: the same things a slider sets, for a value that is better typed '
			+ 'than dragged.',
		list: ['**Min** and **Max** are optional; a number outside them is brought to the nearer end.'],
	},
	dropdown: {
		lead: 'Chooses one of a list: the model’s scenario, or a parameter’s value from choices you name.',
		list: [
			'Pointed at **Scenario**, it offers the model’s scenarios and needs nothing more.',
			'Pointed at a value, it offers the **choices** listed under it: each a label and the number it sets.',
		],
	},
	radio: {
		lead: 'The same choice as a drop-down, with every choice on show as a button of its own — for two to '
			+ 'five of them.',
		list: ['Set up exactly as a drop-down is.'],
	},
	switch: {
		lead: 'On or off: whether a block takes part in the run, or a parameter at one of two values.',
		list: [
			'Pointed at a **block**, off leaves it out of the run, as **Disable** does in the editor.',
			'Pointed at a value, **On** and **Off** are the two numbers it sets — 1 and 0 unless you say.',
		],
	},
	button: {
		lead: 'Runs the model at the values the controls hold, samples the spread of the results there, or puts '
			+ 'every control back to the value the model holds.',
		list: [
			'An app set to run only when asked needs a **Run** button, and the app’s title bar has one.',
			'**Run the spread** runs the model many times at the controls, drawing every input that carries a '
				+ 'distribution; the results that read the spread show it.',
		],
	},
	time: {
		lead: 'Moves the time its page shows: one of the run’s output times, at which every part of the page '
			+ 'that follows it is read. It sets nothing in the model, and moving it runs nothing.',
		list: [
			'**What follows it** — a chart draws a line at the time, and a click on the chart moves the time '
				+ 'there; a table has a row at it; a scene is drawn at it, and puts its own slider away; and a '
				+ 'value, a gauge and a bar chart show their number at it where **Reads** is **At the time on show**.',
			'**Opens at** — where the time stands when the app opens. Empty is the end of the run.',
			'The play button steps through the run, from the time on show to the last, as a scene’s does.',
			'Once somebody using the app has moved the time it is theirs: it stays through a new run, and '
				+ 'another page with a Time slider is at it too. It is not saved.',
		],
	},
	chart: {
		lead: 'The series you name, over time, as the Chart tab draws them: drag to zoom, double-click for '
			+ 'everything.',
		list: [
			'**Series** — a block, and at which indices; an index left at *every one* draws a line for each.',
			'**X axis** and **Y axis** — logarithmic or linear. A chart of up to 32 lines.',
			'**Spread** — the percentile bands of a sampled run behind each line, 5–95 and 25–75; and **the mean** '
				+ 'of the realisations as a line of its own.',
			'On a page with a **Time slider**, a line down the chart marks the time on show, and a click on the '
				+ 'chart moves the time there.',
		],
	},
	value: {
		lead: 'One number read off one series — its peak, its value at the end or at a time you give — large, '
			+ 'with its unit.',
		list: [
			'**Limit** — optional. The number turns red above it and green below it, and says which.',
			'**Digits** — the significant figures it is shown to.',
			'**Of** — the run at the controls, or the mean, the median or a percentile of a sampled run: the '
				+ 'peak of the 95th percentile, say.',
		],
	},
	gauge: {
		lead: 'One number read off one series, as a needle on a dial between two ends.',
		list: [
			'**Min** and **Max** — the ends. Left empty, the dial runs from nought to a round number above the '
			+ 'value and the limit.',
			'**Limit** — optional: a mark on the dial, and the arc turns red past it.',
		],
	},
	bars: {
		lead: 'One number from each of several series, side by side as bars: the peak dose of every '
			+ 'radionuclide, say.',
		list: [
			'**Series** — as a chart’s: an index left at *every one* is a bar for each.',
			'**Scale** — logarithmic by default, over the six decades below the largest bar.',
			'**Largest first** — sorts the bars by their value.',
		],
	},
	table: {
		lead: 'The series you name, at a column each, over a list of times.',
		list: [
			'**Times** — the times the rows are at, separated by commas; a time between two output times is '
			+ 'read off the straight line between them.',
			'**Rows** — with no times given, this many of the run’s own output times, evenly along its list.',
			'On a page with a **Time slider**, the row at the time on show is marked; where the table has no row '
				+ 'at that time, one is put in for it.',
		],
	},
	panel: {
		lead: 'A titled box with a grid of its own: the inputs of one kind together, a result and its notes. '
			+ 'Twelve columns across the panel, and it grows to hold what is put in it.',
		list: [
			'Drag parts into it, or select it and click one in the list: it goes into the panel.',
			'**Take it out** puts a part back onto the page; a part is moved from one panel to another by dragging.',
			'Panels and tabs go three deep: a panel in a tab of a set of tabs in a panel.',
		],
	},
	tabs: {
		lead: 'Several grids in the space of one, a tab each, one showing at a time: the inputs on one tab and '
			+ 'the detail on another, beside a chart that stays.',
		list: [
			'Choose a tab on the page to put parts on it; **+** adds one, and right-clicking a tab renames, moves or '
				+ 'deletes it.',
			'Somebody using the app chooses the tab; which one is showing is theirs, and is not saved.',
		],
	},
	image: {
		lead: 'A picture on the page: a sketch of the system, a map of the site, a logo.',
		list: [
			'**Choose a picture…**, or drop a picture file onto the page. PNG, JPEG, GIF, WebP or SVG.',
			'The picture is kept in the model file, so it goes wherever the file goes; a large one is made smaller '
				+ 'first, to at most 1600 pixels on its longer side.',
			'**Describes** is what a screen reader says for it; **Fits** shows it whole or fills the box with it.',
		],
	},
	scene: {
		lead: 'A scene of the model — its shapes where they are, in plan, from a side or as solids — each '
			+ 'filled by what it holds in the run, with a slider along the run’s output times.',
		list: [
			'**Scene** — which of the model’s scenes it shows. **Draw the scene** opens the scene on a tab of '
			+ 'its own, where its shapes are drawn.',
			'**View** — the plan, the scene from the south or from the east, or **3D**: the scene as solids, '
			+ 'which whoever looks at the app turns. The box under it — **Cut at level**, **Cut north at** or '
			+ '**Cut east at** — shows a cut through the scene at the number typed, in place of the whole of '
			+ 'it from outside.',
			'**Colours** — what each shape holds, or that per cubic metre of the shape. **Scale** — linear, or '
			+ 'logarithmic over so many decades below the most in the run.',
			'**Arrows** — what the model’s transfers carry between the shapes, drawn over them as arrows as wide '
			+ 'as what each carries: the net flux between each pair, or one arrow each way.',
			'**Opens on** and **Opens at** — the nuclide and the time it starts at. Whoever uses the app moves '
			+ 'the time or plays it, chooses the nuclide and the scale, and points at a shape for its number.',
			'On a page with a **Time slider**, the picture is at the page’s time: its own play button and slider '
			+ 'are put away, and **Opens at** is the Time slider’s to say.',
			'**Save**, under the picture, writes what is on show as SVG, PNG or JPEG — and the whole run, as '
			+ 'a picture that moves (GIF) or as files that ParaView or Tecplot open.',
		],
	},
	profile: {
		lead: 'A chain of the model by place: a curve of what each slice of a transport, each cell of a '
			+ 'far-field path or each of the blocks listed holds, or a map of a path, along it and into the '
			+ 'rock, with a slider along the run’s output times.',
		list: [
			'**Along** — the chain: a far-field path worked out on cells, a transport, or **the blocks listed '
			+ 'below**, a place each in the order they are listed.',
			'**Picture**, for a path — a curve along it, or a map: a cell a rectangle, as wide as its place '
			+ 'along the path and as tall as its layer is deep.',
			'**Scale** — linear, or logarithmic over so many decades below the most in the run. One scale for '
			+ 'the whole run, so the picture can be watched changing.',
			'**Length** — what the chain measures to the point its release is taken at, so that the places are '
			+ 'lettered by distance. Left empty they are lettered by number, or by name where the names fit.',
			'**Also at** — times a curve is drawn at besides the time on show, each a line of its own.',
			'**Opens on** and **Opens at** — the nuclide and the time it starts at. Whoever uses the app moves '
			+ 'the time or plays it, chooses the nuclide and the scale, and points at a place for its number.',
			'On a page with a **Time slider**, the picture is at the page’s time: its own play button and slider '
			+ 'are put away.',
			'**Save**, under the picture, writes what is on show as SVG, PNG or JPEG, and its numbers as a table.',
		],
	},
	text: {
		lead: 'Words on the page: a title, a heading, a note, or a paragraph that says what the app is for.',
		list: [
			'Written as Markdown — `**bold**`, `*italic*`, lists starting `- `, and web addresses as links.',
			'**Style** — body, title, heading or note; **Align** — left, centre or right.',
		],
	},
};

/**
 * @param {string} key  `designer`, `part:<type>`, `target`, `series`,
 *   `statistic`, `app`, `page`, or one of the scenes' (`scene`, `scene-...`)
 * @returns {object|null}
 */
export function appTopic(key) {
	if (key.startsWith('part:')) {
		const type = key.slice(5);
		const part = PARTS[type];
		const spec = COMPONENTS[type];
		if (!part || !spec) return null;
		const kind = { input: 'input', output: 'result', layout: 'layout' }[spec.group] ?? 'text and pictures';
		return {
			kicker: `${KICKER} · ${kind}`,
			title: spec.name,
			lead: part.lead,
			sections: [{ heading: 'Its settings', list: part.list }, {
				text: '**Where it is** — drag it by its body to move it, and by its bottom-right corner to resize '
					+ 'it; the arrow keys move it a cell at a time and shift with an arrow resizes it. What it '
					+ 'lands on moves down out of the way.',
			}],
			more: {
				panel: 'Panels and tabs', tabs: 'Panels and tabs', image: 'Pictures', scene: 'A scene on an app',
				time: 'One time for a page',
			}[type] ?? 'The parts of an app',
		};
	}
	switch (key) {
		case 'designer': return {
			kicker: 'Tab',
			title: 'App designer',
			lead: 'An app is a page of controls and results over this model, for somebody who does not need '
				+ 'the editor: a few sliders, a chart, a number or two. **Run app** shows it and nothing else, and '
				+ 'each change to a control runs the model at the values the controls hold.',
			sections: [{
				heading: 'Building one',
				list: [
					'**Drag** a part from the list on the left onto the page, or click it to add it where there is room.',
					'**Drag a parameter from the tree** onto the page for a slider over it, and a compartment or an '
					+ 'expression for a chart of it.',
					'**Select** a part to set it up on the right: what it sets or shows, its range, its title.',
					'**Start from the model** makes a first app: sliders for the parameters that carry a '
					+ 'distribution, a chart of the endpoints, and their peak.',
					'**Panels** and **tabs** hold parts of their own; a **picture** is dropped on the page as a file.',
					'**Scenes**, after the pages, are the model drawn as what it stands for: **+** adds one, its '
					+ 'tab opens it to be drawn, and a **Scene** part shows it on a page with the run on it.',
					'**Share…** makes a link that opens the model as its app, in anybody’s browser.',
				],
			}, {
				heading: 'What it changes',
				text: 'Nothing the model computes. The app is saved in the model file, and follows a rename of '
					+ 'anything it points at; moving a control runs a copy of the model at the control’s value, '
					+ 'and the model keeps its own. Laying out the page is an edit like any other, so Undo takes it back.',
			}],
			more: 'Apps on a model',
		};
		case 'target': return {
			kicker: KICKER,
			title: 'What an input sets',
			lead: 'An input is pointed at one thing in the model, and a run of the app is made on a copy of '
				+ 'the model with that thing at the input’s value.',
			sections: [{
				choices: [
					['A parameter', 'its value; for a parameter with an index list, the value at one index.'],
					['A compartment', 'its value at the start, the same way.'],
					['Every index', 'a factor on what the model holds at each index left at *every one* — '
						+ '`Kd ×` doubles every nuclide’s Kd at 2.'],
					['Scenario', 'which scenario is live, for a drop-down or option buttons.'],
					['End of the run', 'the end time, for a slider or a number field.'],
					['A block on or off', 'whether the block takes part, for a switch.'],
				],
			}, {
				text: 'Two inputs pointed at the same thing share one value, so a slider and a number field over '
					+ 'one parameter move together.',
			}],
			more: 'What an input sets',
		};
		case 'series': return {
			kicker: KICKER,
			title: 'What a result shows',
			lead: 'A result names blocks of the model, and at which of their indices: the series a run '
				+ 'reports for them are what it draws.',
			sections: [{
				list: [
					'An index left at **every one** takes each index of that list: `Dose` over the radionuclides '
					+ 'is a line, or a bar, per radionuclide.',
					'A value and a gauge show one number, so they take one index of each list.',
					'Anything a run reports can be shown — a compartment, an expression, a flux, a parameter, a '
					+ 'recorder — by the name it has in the tree.',
				],
			}],
			more: 'What a result shows',
		};
		case 'statistic': return {
			kicker: KICKER,
			title: 'The number read off a series',
			lead: 'A value, a gauge and a bar chart each show one number per series, read off the whole run — or, '
				+ 'for one of them, at the time the page is showing.',
			sections: [{
				choices: Object.entries(STATISTICS).map(([k, name]) => [name, {
					final: 'the value at the last output time.',
					max: 'the largest value the series reaches, and when.',
					max_time: 'the time at which the series is largest, in the model’s time unit.',
					min: 'the smallest value it reaches.',
					initial: 'the value at the first output time.',
					at: 'the value at a time you give, read off the straight line between the output times either side.',
					now: 'the value at the time the page’s **Time slider** stands at, which whoever uses the app '
						+ 'moves. It needs a Time slider on the same page.',
					mean: 'the average over the span of the run, weighting each stretch by how long it lasts.',
				}[k]]),
			}],
			more: 'What a result shows',
		};
		case 'app': return {
			kicker: KICKER,
			title: 'The app',
			lead: 'Its title and description head the running app; the rest is how it runs and how it opens.',
			sections: [{
				choices: [
					['Looks', 'one of the styles an app can wear when it runs — Swiss, Newsprint, Terminal and the rest; '
						+ 'the page shows it as it is designed. See **How an app looks**.'],
					['Runs the model', '**whenever a control changes** — a slider runs as it is let go, and while '
						+ 'it is dragged too when the model solves quickly — or **when Run is pressed**, for a model '
						+ 'that takes long enough that one run at a time is enough.'],
					['Opening the file shows', '**the app** opens a file that carries it straight into the app, '
						+ 'which is what somebody the file is sent to wants; **the editor** opens it as usual.'],
					['Size', 'what the running app is drawn at when it opens. **As its user chose** is the size they '
						+ 'last chose with the buttons at the end of its bar, in that browser: 100% until they choose '
						+ 'another. **Fit to the window** opens it with the whole page in the window, as large as it '
						+ 'will go, every time, for a page meant to fill a screen; the buttons still change it while '
						+ 'it is open.'],
					['Offer Edit while it runs', 'the way back to the editor, at the right of the title bar. '
						+ 'Leaving it off hides it from somebody who opened the app straight from a file; the '
						+ 'designer’s own Run app always has it, and Esc. Its author still has ⌘⇧E, and '
						+ '`?app=off` in the address.'],
				],
			}],
			more: 'Running an app',
		};
		case 'spread': return {
			kicker: KICKER,
			title: 'The spread of the results',
			lead: 'A sampled run of the app: the model run many times at the controls, each time with every input '
				+ 'that carries a distribution drawn afresh — except what a control has been moved to.',
			sections: [{
				list: [
					'A control moved away from the model’s value **holds** its input there: whoever moved the slider '
						+ 'has said what it is. One still at the model’s value leaves the input to its distribution.',
					'A control that sets a **factor** on every index scales the input’s distribution: `Kd ×` at 2 '
						+ 'samples twice each nuclide’s Kd.',
					'**Realisations** — how many runs, 200 unless you say. **Sampled** — when **Run the spread** is '
						+ 'pressed, or after every change of a control.',
					'A chart draws its **bands** from it, and a value, a gauge, a bar chart or a table reads its '
						+ '**mean**, its **median** or a percentile:',
				],
				choices: Object.entries(CURVES).filter(([k]) => k !== 'run'),
			}, {
				text: 'A sample is of the controls as they stood when it ran: move one and its bands go, until it is '
					+ 'run again.',
			}],
			more: 'The spread of the results',
		};
		case 'theme': return {
			kicker: KICKER,
			title: 'How an app looks',
			lead: 'The style the app wears — its colours, its type, its lines and shadows — named after the design '
				+ 'style it follows. The page in the designer wears it too, so it is seen as it is laid out.',
			sections: [{
				list: THEMES.map((t) => `**${t.name}**${t.mode === 'dark' ? ', dark' : t.mode === 'light' ? ', light' : ' — this tool’s own, light or dark with the page'}`),
			}, {
				text: 'Each has eight chart colours of its own, chosen for its background and checked against it: '
					+ 'lines next to each other in a chart are told apart with colour-blindness as well as without. '
					+ 'The fonts are the ones the computer has; nothing is fetched for a style.',
			}],
			more: 'How an app looks',
		};
		case 'page': return {
			kicker: KICKER,
			title: 'Pages',
			lead: 'An app can be several pages, shown as tabs across the top of the running app: the inputs and '
				+ 'the main result on one, the detail on another.',
			sections: [{
				list: [
					'**+** adds a page; right-click a page’s tab to rename, move or delete it.',
					'A part is moved to another page from its settings.',
					'Every page reads the same run: moving a slider on one updates the results on all of them.',
				],
			}],
			more: 'Designing an app',
		};
		case 'scene': return {
			kicker: KICKER,
			title: 'Scenes',
			lead: 'A scene is the model drawn as what it stands for: boxes, cylinders, rings and outlines, each '
				+ 'with a place and a size in metres, and each showing blocks of the model. A **Scene** part on an '
				+ 'app fills them by the run.',
			sections: [{
				list: [
					'A scene is drawn on a tab of its own here: **+** after **Scenes** adds one, and '
					+ 'right-clicking a scene’s tab renames it, copies it or deletes it.',
					'It is kept in the model file beside the app, and any number of parts can show it: the same '
					+ 'vault in plan on one page and cut through on another.',
					'A scene changes no number the model computes, and a rename in the model follows into it.',
				],
			}],
			more: 'Scenes',
		};
		case 'scene-editor': return {
			kicker: KICKER,
			title: 'Drawing a scene',
			lead: 'The shapes on the left, the drawing in the middle, and the settings of what is selected on '
				+ 'the right. A shape is drawn on the plan, seen from a side in two more views, and seen as a '
				+ 'solid in the fourth.',
			sections: [{
				heading: 'Drawing',
				list: [
					'Choose a form on the left and drag it out on the plan: a **box** from corner to corner, a '
					+ '**cylinder** or a **ring** from its centre outwards.',
					'An **outline** is clicked corner by corner, and ended by a double click or a click on its '
					+ 'first corner.',
					'A new shape is as tall as the last one, and stands on level 0 — or on the level the plan is cut at.',
					'**Table…** is the scene as rows, to copy into a spreadsheet and paste back.',
				],
			}, {
				heading: 'Changing',
				list: [
					'**Click** a shape to select it. Shift-click adds one to the selection, and shift-drag on the '
					+ 'ground draws a box round several.',
					'**Drag** a shape to move it, with whatever else is selected. Drag a handle on its side to size '
					+ 'it, and a corner of an outline to move the corner.',
					'What is dragged lands on the grid, which follows the zoom; hold **Alt** for anywhere.',
					'The arrow keys move the selection a step of the grid, **Delete** removes it, ⌘D duplicates it '
					+ 'and ⌘A selects every shape. **Esc** drops what is in hand.',
				],
			}, {
				heading: 'Looking',
				list: [
					'The wheel zooms about the pointer, and dragging the ground moves the view. **Fit** shows the '
					+ 'whole scene.',
					'**Plan** looks down, **From the south** looks north and **From the east** looks west. The box '
					+ 'beside them — **Cut at level**, **Cut north at** or **Cut east at** — shows a cut through '
					+ 'the scene there, in place of the whole of it.',
					'**3D** shows the shapes as solids, to check that they stand where they should. Drag it to '
					+ 'turn it and shift-drag to move it; the wheel brings it closer, the arrow keys turn it a '
					+ 'step, and a double click puts it back. A click selects a shape, for its settings on the '
					+ 'right, and the cut beside the views can be across any of the three directions. Shapes are '
					+ 'drawn, moved and sized in the flat views.',
				],
			}],
			more: 'Drawing a scene',
		};
		case 'scene-shape': return {
			kicker: KICKER,
			title: 'A shape',
			lead: 'One piece of the scene: a form, where it is, how large it is, and what of the model it shows.',
			sections: [{
				choices: [
					['Box', 'so far east, north and up.'],
					['Cylinder', 'a radius and a height, upright or lying down — a canister, a borehole, a tunnel.'],
					['Ring', 'a cylinder with a bore through it: the buffer round a canister, the lining of a shaft.'],
					['Outline', 'any outline drawn on the plan, raised to a height: a lake, a field, a rock domain.'],
				],
			}, {
				list: [
					'**Name** is what it is called on the picture. Without one it is called by what it shows.',
					'**Form** makes a box a cylinder or a ring as near its size as that form goes, and the other way. '
					+ 'An outline stays an outline.',
					'**Turned** turns it about the upright through its middle, in degrees anticlockwise from above.',
					'A shape that shows nothing is drawn pale, in a **colour** of its own: the rock, a wall, the ground.',
				],
			}],
			more: 'Drawing a scene',
		};
		case 'scene-place': return {
			kicker: KICKER,
			title: 'Where a shape is',
			lead: 'In metres from a point of your choosing: so far **east**, so far **north**, and the level of '
				+ 'its underside **up**.',
			sections: [{
				list: [
					'East and north are the middle of the shape as the plan shows it; up is the level it stands on. '
					+ 'A cylinder lying down is placed the same way, by its middle and its lowest level.',
					'A depth is a level below zero: a vault with its floor 60 m down stands at −60.',
					'A number is typed as it is said here: `2,5` is two and a half.',
				],
			}],
			more: 'Drawing a scene',
		};
		case 'scene-shows': return {
			kicker: KICKER,
			title: 'What a shape shows',
			lead: 'The blocks of the model the shape stands for, named as a result of an app names them. The '
				+ 'shape is filled by what they hold, added up.',
			sections: [{
				list: [
					'A block, and at which of its indices. An index left at **every one** is added up — but the '
					+ 'nuclides, which a picture shows one at a time or all together.',
					'Several series make one shape of several blocks: the waste and the backfill of a vault as one box.',
					'Anything a run reports can be shown — a compartment, an expression, a flux — by the name it has '
					+ 'in the tree. What is added up should be in one unit.',
					'A shape that shows something the model has not got is drawn dashed in red here, and says what it lacks.',
				],
			}, {
				heading: 'A sub-system as one shape',
				list: [
					'A sub-system, chosen by its path among **Sub-systems**: everything in it that holds an amount — its '
					+ 'compartments, its waste packages, its far-field paths, and those of the sub-systems inside it — added '
					+ 'up. A vault of hundreds of compartments is one shape.',
					'What moves between it and another shape is an arrow; what moves inside it is none.',
					'A shape shows at most 32 series. A file that lists more has the first shown, and the shape says '
					+ 'so here: the sub-system they are in shows them all.',
				],
			}],
			more: 'What a shape shows',
		};
		case 'scene-row': return {
			kicker: KICKER,
			title: 'A row of shapes',
			lead: 'Copies of the shape, each a step on from the one before: the canisters along a tunnel, the '
				+ 'vaults side by side, the layers of a soil.',
			sections: [{
				list: [
					'**How many** counts the shape itself: 5 makes four more.',
					'**Step** is how far each is from the one before — east, north and up, in metres.',
					'**Each shows** — *the same in each*, or *the next of* an index list the shape shows one index of: '
					+ 'the first shape shows package 1, the next package 2, and the row ends where the list does.',
				],
			}],
			more: 'A row of shapes',
		};
		case 'scene-map': return {
			kicker: KICKER,
			title: 'A map under the plan',
			lead: 'A site map, an air photo or a drawing laid under the plan of a scene, placed by its edges in '
				+ 'the scene’s own metres: the shapes are drawn over what they stand for.',
			sections: [{
				list: [
					'**Put a map under the plan…**, in the scene’s settings, takes a PNG, a JPEG or a WebP picture '
					+ 'and lays it across what the plan shows, its proportions kept.',
					'**Its edges** are where the picture’s sides lie, in metres east and north as the shapes are '
					+ 'placed. Typed, they put a map whose corners are known where it belongs; the picture is '
					+ 'stretched to them.',
					'**Drawn** washes it towards the ground of the picture, so the colours of the shapes stand out '
					+ 'over it, and **Colours** draws it in greys.',
					'A shape **Drawn as its outline** is a band round its outline, its inside open to the map under '
					+ 'it: a lake, a field, a landscape object. It is a solid in three dimensions.',
					'A picture is kept in the model file, at most 2,048 pixels across and 2 MB: a larger one is '
					+ 'made smaller when it is put in.',
					'Only the plan has it, in the editor and in an app’s pictures of the plan, saved and moving '
					+ 'ones too; not the views from the south and the east, nor **3D**.',
				],
			}],
			more: 'A map under the plan',
		};
		case 'scene-view': return {
			kicker: KICKER,
			title: 'The view of a scene',
			lead: 'Which picture of its scene the part draws: one of three flat ones, or the scene in three '
				+ 'dimensions, which whoever looks at it turns by hand.',
			sections: [{
				choices: [
					['Plan', 'looking down, with north up the picture.'],
					['From the south', 'looking north: east to the right, and up upwards.'],
					['From the east', 'looking west: north to the right.'],
					['3D', 'the shapes as solids, lit from the upper left, seen from any side.'],
				],
			}, {
				heading: 'A picture in three dimensions',
				list: [
					'**Drag** it to turn it. Shift-drag, or a drag with the right button, moves it across.',
					'The **wheel** brings it closer once the picture has been clicked — until then it scrolls the '
					+ 'page — and with Ctrl or ⌘ held it does so at once.',
					'**Reset view** or a double click puts it back as it opened. With the keys: the arrows turn '
					+ 'it, + and − bring it closer and take it away, Home puts it back.',
					'On a touch screen one finger turns it, and two bring it closer and move it.',
					'It is drawn as from far away: what is parallel in the scene is parallel on the picture, and '
					+ 'the scale bar holds for whatever lies across it.',
					'It is saved as PNG or JPEG, a flat view as SVG too.',
					'It needs WebGL 2 of the browser. Where that is missing the part says so, and the flat views '
					+ 'show the same scene.',
				],
			}],
			more: 'A scene on an app',
		};
		case 'scene-from': return {
			kicker: KICKER,
			title: 'Where a 3D picture is seen from',
			lead: 'Two angles, in degrees: how far round the scene the viewer stands, and how far above it.',
			sections: [{
				choices: [
					['Round from the south', '0 is from the south, as the view **From the south**; 90 from the '
						+ 'east, as **From the east**; 180 from the north; 270 from the west.'],
					['Up from level', '0 is level with the scene and 90 straight above it, as the **Plan**. Below '
						+ 'zero the scene is seen from underneath.'],
				],
			}, {
				list: [
					'Left empty they are 30 and 30: a little east of south, and above.',
					'This is where the picture opens, and where **Reset view** puts it back. Turning it on the '
					+ 'app changes nothing here.',
					'A cut opens towards the place the picture opens from.',
				],
			}],
			more: 'A scene on an app',
		};
		case 'scene-cut': return {
			kicker: KICKER,
			title: 'A cut through the scene',
			lead: 'Left empty, a view shows the scene whole from outside, the nearer shapes over the ones behind '
				+ 'them. Given a number, it shows the cut through the scene there: every shape the cut passes '
				+ 'through, as the cut meets it.',
			sections: [{
				choices: [
					['Plan', 'a level, in metres up: the plan at −60 is the floor of a vault 60 m down.'],
					['From the south', 'so many metres north.'],
					['From the east', 'so many metres east.'],
					['3D', 'any of the three, chosen at **Cut across**. What lies on the side the picture opens '
						+ 'from is taken away, and the rest stands with its cut faces showing.'],
				],
			}, {
				text: 'A cut is where what is inside shows: the canister in its buffer in the rock, each a band '
					+ 'round the next.',
			}, {
				list: [
					'This is where the picture opens cut. Whoever looks at the app moves the cut too: **Cut** under '
					+ 'the picture chooses whole or a cut — in **3D** across a level, north or east — and its slider '
					+ 'moves it through the scene, from one end of it to the other.',
					'**Reset view** brings back the cut said here. Moving it on the app changes nothing here.',
				],
			}],
			more: 'A scene on an app',
		};
		case 'scene-colours': return {
			kicker: KICKER,
			title: 'The colours of a scene',
			lead: 'Each shape is filled by what it shows at the time on the slider, faint for little and strong '
				+ 'for much, on one scale for the whole run: a shape that empties is seen to fade.',
			sections: [{
				choices: [
					['What each shape holds', 'the run’s numbers for what the shape shows, added up.'],
					['That per m³ of the shape', 'the same over the volume of the shape as it is drawn — a '
						+ 'concentration, where the shapes are drawn to size.'],
				],
			}, {
				list: [
					'**Scale** — linear from nought to the most any shape holds at any time, or logarithmic over '
					+ 'three, six, nine or twelve decades below that. What is under a logarithmic scale’s foot is '
					+ 'drawn as its foot is.',
					'The key at the foot of the picture gives the two ends in numbers. A shape with nothing of the '
					+ 'nuclide on show is dashed, and one that shows nothing is pale.',
				],
			}],
			more: 'A scene on an app',
		};
		case 'scene-arrows': return {
			kicker: KICKER,
			title: 'Arrows between the shapes',
			lead: 'What the model’s transfers carry from what one shape shows to what another shows, at the time on '
				+ 'the slider, drawn over the picture as arrows — each as wide as what it carries.',
			sections: [{
				choices: [
					['None', 'the shapes alone.'],
					['The net flux between shapes', 'one arrow between two shapes, pointing the way more goes: what goes '
						+ 'one way less what comes back. Pointed at, it says both.'],
					['One each way', 'an arrow for each way something goes, side by side.'],
				],
			}, {
				list: [
					'What leaves a shape for something no shape shows — another block, or out of the model — is a short '
					+ 'arrow out through its edge, and what comes in from there one in.',
					'Shapes that meet are joined by a short arrow across where they meet; shapes apart, by an arrow '
					+ 'from the one to the other.',
					'Widths are on a scale of their own, up to the most any arrow carries at any time, of the kind '
					+ 'the colours are on. The key gives its two ends, per unit of the model’s time.',
					'An arrow to a shape hidden from the view is not drawn: the strip says how many. A cut, or the '
					+ 'scene seen from another side, shows them.',
					'Arrows are as large as the shapes on the picture make room for, every one alike, so that a width '
					+ 'still says how much. An arrow whose shapes are too small to carry one is left out, arrow by arrow, '
					+ 'and the strip says how many: a cut, or heights drawn longer, brings them back.',
				],
			}, {
				heading: 'Drawn',
				choices: [
					['Every one', 'all the arrows there are.'],
					['The largest so many', 'only those that carry most, of those the picture has room for, by the most each '
						+ 'carries over the run — the same ones at every time. The strip says how many of how many are drawn.'],
				],
			}],
			more: 'Arrows between the shapes',
		};
		case 'scene-stretch': return {
			kicker: KICKER,
			title: 'Heights drawn longer',
			lead: 'How many times as long as lengths across the picture draws heights. A section through something '
				+ 'thin — a vault eight metres high and two hundred long, soil centimetres thick over hundreds of '
				+ 'metres — is a line where both are drawn alike.',
			sections: [{
				list: [
					'On a picture from a side, and in three dimensions; a plan has no heights to draw longer.',
					'The scale bar is of lengths across, and says how much longer heights are drawn: **20 m · heights ×10**.',
					'What the picture says in metres — a cut, a level — is of the scene as it is; so is a file for '
					+ 'ParaView or Tecplot.',
				],
			}],
			more: 'Heights drawn longer',
		};
		case 'scene-shapes': return {
			kicker: KICKER,
			title: 'How the shapes are drawn',
			lead: 'Each shape of a picture in three dimensions drawn solid, seen through, or left out: to see what is '
				+ 'inside a shape, or to look at a few of many.',
			sections: [{
				choices: [
					['Solid', 'as a shape is drawn where nothing else is said.'],
					['See-through 25 %, 50 %, 75 %', 'so much of what lies behind it shows through it. What is inside it, '
						+ 'or behind, is drawn, its edges too.'],
					['Hidden', 'not drawn, not found by the pointer and given no name; an arrow to it is not drawn, and '
						+ 'the strip counts it.'],
				],
			}, {
				list: [
					'Chosen from a menu of the scene’s shapes. A scene of many is listed by group — a row of shapes made '
					+ 'together, **Gravel E 01** to **Gravel E 13**, is one — each group with the same choices for all of it.',
					'Whoever looks at the app changes them too: the part’s **Shapes** button opens the same menu, and a '
					+ 'right-click on a shape hides it or sees through it, or its group, or hides all but it. '
					+ '**Reset view** brings back how the part opens.',
					'The pointer finds a solid shape seen through another, and the one seen through where nothing solid '
					+ 'is behind it.',
					'A picture saved is as it is drawn. A file for ParaView or Tecplot holds every shape.',
				],
			}],
			more: 'A picture in three dimensions',
		};
		case 'colour-scale': return {
			kicker: KICKER,
			title: 'Colour scale',
			lead: 'The hue a picture draws what is held in: from next to the page for the least to far from it for '
				+ 'the most.',
			sections: [{
				choices: [
					['Blue', 'the hue a picture starts in.'],
					['Green, Orange', 'the same steps in another hue: for two pictures side by side that are of '
						+ 'different things.'],
					['Grey', 'no hue at all: for a picture printed in black and white.'],
				],
			}, {
				list: [
					'Each is one hue at the same five lightnesses, with as much colour at each, so a step means as much '
					+ 'in every one; the lightness says how much, not the hue.',
					'A picture of when the peak falls keeps its violet, and one set against a run kept its red and blue.',
					'The key under the picture, a picture saved and a moving picture are in it too.',
				],
			}],
			more: 'A scene on an app',
		};
		case 'scene-when': return {
			kicker: KICKER,
			title: 'When a scene is drawn at',
			lead: 'A picture that moves is read on a screen. One for a report stands still, and says in one picture '
				+ 'what the run does.',
			sections: [{
				choices: [
					['At the time on show', 'what each shape holds at the time on the slider, which is played or moved '
						+ 'by hand.'],
					['At several times, side by side', 'a picture for each of the **Times** named, nearest the run’s '
						+ 'own output times, on the one scale and under one key.'],
					['At the peak over the run', 'the most each shape holds at any time, each at its own: where the '
						+ 'inventory gets highest, whenever that is. Arrows are drawn each at its own peak.'],
					['The time of the peak', 'when each shape first holds its most, on a scale of times in a colour '
						+ 'of its own, from the run’s first time to its last.'],
				],
			}, {
				list: [
					'The last three stand still: the slider leaves the strip, and the page’s Time slider does not '
					+ 'move them. Pointing at a shape says its number, and when.',
					'A logarithmic **Scale** lays the times of the peaks out by their logarithm too, from the first '
					+ 'output time after nought.',
					'**Save** keeps what is on show, as SVG, PNG or JPEG. A picture that moves is of the time on show '
					+ 'only.',
				],
			}],
			more: 'At several times, and at the peak',
		};
		case 'scene-spread': return {
			kicker: KICKER,
			title: 'A scene of the spread',
			lead: 'Where the app samples its spread, a scene can be coloured by what each shape holds across the '
				+ 'realisations rather than in the one run at the controls.',
			sections: [{
				choices: [
					['The run at the controls', 'what each shape holds in the run, as without a sample.'],
					['Mean, median or a percentile', 'of what a shape holds in each realisation: its series added '
						+ 'up in each, then the statistic over them. The median of a shape is not its blocks’ '
						+ 'medians added up.'],
					['The chance of being over a limit', 'the share of the realisations in which the shape holds '
						+ 'more than the **Limit**, in the unit of the colours, from 0% to 100%.'],
				],
			}, {
				list: [
					'It is drawn once the spread has been run at the controls as they stand: **Run the spread**, '
					+ 'or the app samples it after every change, as its settings say.',
					'With **When** at the peak, each shape is at the peak of its statistic: the most its median '
					+ 'comes to, not the median of its peaks.',
					'No arrows: what moves is of the run, not of the realisations.',
					'**Save** keeps the picture and a moving picture of it. Files for ParaView and Tecplot are '
					+ 'of the run.',
				],
			}],
			more: 'Coloured by the spread',
		};
		case 'scene-against': return {
			kicker: KICKER,
			title: 'A scene set against a run kept',
			lead: 'A scene can be coloured by how the run on show differs from a run kept beside it: what each '
				+ 'shape holds in this run less what it holds in that one.',
			sections: [{
				choices: [
					['Nothing', 'the run as it is.'],
					['A run kept', 'red where this run holds more, blue where it holds less, grey where the two '
						+ 'are the same, on a scale either side of nought. With **When** at the peak, the difference '
						+ 'of the two peaks; at the time of the peak, how much later or sooner it comes.'],
				],
			}, {
				list: [
					'A run is kept by a button of the app whose action is **Keep this run**, or in the editor with '
					+ '**Run beside → Keep this run**. Then change the controls: each run after is set against it.',
					'With more than one kept, the strip under the picture chooses which. Until one is kept the '
					+ 'picture is of the run, and says so.',
					'A shape is set against the same series in the run kept, in the same unit: one the run kept has '
					+ 'not got shows nothing, and is counted.',
					'On a scale of decades, grey is everything nearer nought than its last decade, either way.',
					'No arrows: what moves is of one run. **Save** keeps the picture and a moving picture of it; '
					+ 'files for ParaView and Tecplot are of the run.',
				],
			}],
			more: 'Set against a run kept',
		};
		case 'profile': return {
			kicker: KICKER,
			title: 'The chain a profile is along',
			lead: 'A run lists a chain by its ends: what a transport’s Begin and End hold, and what a far-field '
				+ 'path holds in all. A **Profile** part reads every place between out of the run, and draws what '
				+ 'each holds against where it is.',
			sections: [{
				choices: [
					['A far-field path', 'its fracture cells from the inlet to the release point, and the matrix '
						+ 'layers behind each. A path worked out semi-analytically has no cells, and no profile.'],
					['A transport', 'its slices from Begin to End, the ones between included, which the run reports '
						+ 'nowhere else. It is named by its Begin, so a rename follows.'],
					['The blocks listed below', 'a place each, in the order they are listed: compartments '
						+ 'drawn one by one along a route, or an expression worked out for each of them.'],
				],
			}, {
				list: [
					'A place holds what it holds of the nuclide on show, added up over anything else the chain '
					+ 'is indexed by.',
					'Where a path’s rock goes on past the release point, the cells beyond it are drawn too, past '
					+ 'a dashed rule: what is in them has been released.',
					'Nothing is run again: the places are read out of the run the page already has.',
				],
			}],
			more: 'A profile on an app',
		};
		case 'profile-view': return {
			kicker: KICKER,
			title: 'A curve or a map',
			lead: 'A far-field path is cells along a fracture with layers of rock behind each. A curve adds the '
				+ 'layers up and shows the path by place; a map shows every cell.',
			sections: [{
				choices: [
					['A curve along the path', 'what each place holds: everything there, what is in the fracture, '
						+ 'or what is in the rock beside it, as **Of** says.'],
					['A map, along it and into the rock', 'the fracture as a band over the rock, and each layer '
						+ 'under it at its depth. **Depth** lays the layers out by the logarithm, which gives the '
						+ 'thin ones next to the fracture room, or evenly.'],
				],
			}, {
				list: [
					'**Colours** of a map — what each cell holds per metre of depth, which is a concentration '
					+ 'and falls from the fracture inwards while the rock fills; or what each cell holds, which '
					+ 'grows with the layers’ thickness.',
					'The water in the fracture is taken over its own depth, half the aperture, so the band and '
					+ 'the rock are on one scale.',
					'Pointing at a cell gives its name, its depth and its number.',
				],
			}],
			more: 'A profile on an app',
		};
		default: return null;
	}
}

/** Every key a topic answers to, for the test that checks them. */
export const APP_TOPICS = ['designer', 'target', 'series', 'statistic', 'app', 'page', 'spread', 'theme',
	'scene', 'scene-editor', 'scene-shape', 'scene-place', 'scene-shows', 'scene-row', 'scene-map', 'scene-view', 'scene-from', 'scene-cut',
	'scene-colours', 'colour-scale', 'scene-arrows', 'scene-stretch', 'scene-shapes', 'scene-when', 'scene-spread', 'scene-against', 'profile', 'profile-view',
	...Object.keys(COMPONENTS).map((t) => `part:${t}`)];
