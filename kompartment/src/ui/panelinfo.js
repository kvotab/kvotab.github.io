/**
 * What each part of the left panel holds, for the information panel
 * (./infopanel.js): the Model and Simulation sections, the tree with its
 * search and filters, and the Information view -- and the two tabs that are
 * a pane of their own rather than a view of the diagram, Index lists and
 * JSON, what the Chart and the Table draw, the bar over the diagram, the
 * strip a run is shown on the diagram and the grid from, and the Help tab's
 * search.
 *
 * The rows of the Simulation section have topics of their own (./siminfo.js);
 * these are one level up -- what a section is for and what is in it, for
 * somebody who has not opened it yet.
 */

import { canTouch, menuPress } from './touch.js';
import { ANALYSES } from './analyses.js';

const KICKER = 'Left panel';
const TAB = 'Tab';

/** What a finger does there, said only where there is a screen to touch. */
const withFinger = (...list) => (canTouch() ? [{ heading: 'With a finger', list }] : []);

/**
 * @param {'model'|'simulation'|'tree'|'information'|'indexlists'|'inputs'|'json'|'chart'|'distribution'|'scatter'|'table'|'canvasbar'|'holdings'|'help'|'analyses'} key
 * @param {object} [ctx]
 * @param {boolean} [ctx.systems]  the model has sub-systems
 * @param {boolean} [ctx.sample]   a probabilistic run stands
 * @returns {object|null}
 */
export function panelTopic(key, ctx = {}) {
	switch (key) {
		case 'model': return {
			kicker: KICKER,
			title: 'Model',
			lead: 'What the model is called, what it is and who wrote it: the name and description are what '
				+ 'the window’s header shows, and the file is saved under the name.',
			sections: [{
				heading: 'What is here',
				list: [
					'**Name** — shown in the header and used for the file name when the model is saved. '
					+ 'Changing it changes no number, so nothing is run again.',
					'**Description** — what the model is and where it came from, in plain text. The '
					+ 'Information view shows it when nothing is selected, and a results file carries it.',
					'**Author** — who wrote the model, saved in the file as `author`. The line under it says when '
					+ 'the model was made and last saved: Save writes both into the file (`created`, `saved`), and '
					+ 'neither counts as an edit.',
					'**Data file** — for a model that keeps its lists of values in an HDF5 file beside it: the '
					+ 'file, how many lists are in it, and whether it is open here. **Choose…** gives the model its '
					+ 'file, or another that holds every one of the lists; **Write them into the model** puts the '
					+ 'numbers into the model, which then needs no file. Folded, the heading names the file.',
					'**Track review** — record which definitions have been reviewed and approved, and '
					+ 'notice when an approval lapses because the block, or something it is worked out from, '
					+ 'has changed since. The tally under it lists the blocks a review has not signed off.',
					'**Compare with** — a version report: every block, list, nuclide and setting that '
					+ 'differs between this model and the one it was opened as, or another file.',
				],
			}, {
				text: 'The section starts folded: it is read once and changed rarely, and the room goes '
					+ 'to the tree below.',
			}],
			more: 'Recording that a definition has been reviewed',
		};
		case 'analyses': return {
			kicker: 'Beside Run',
			title: 'Analyse',
			lead: 'What can be asked of the model beyond running it. Every analysis is listed whatever the '
				+ 'model holds: one that has to wait is grey, and says what it is waiting for.',
			sections: ANALYSES.map(({ heading, items }) => ({
				heading,
				list: items.map(({ label, what }) => `**${label.replace('…', '')}** — ${what}.`),
			})),
			more: 'The analyses',
		};
		case 'simulation': return {
			kicker: KICKER,
			title: 'Simulation',
			lead: 'How the model is run: over what span, reported at which times, by which solver and to '
				+ 'what tolerance — and the analyses that run it many times.',
			sections: [{
				heading: 'What is here',
				list: [
					'**Scenario** and **Run**, when the model has a scenario list: which future it is built '
					+ 'at, and which others run beside it.',
					'**Start**, **End**, **Output points**, **Time spacing** and **Time unit** — the span '
					+ 'and the times the results are reported at.',
					'**Solver**, **Rel. tolerance** and **Abs. tolerance** — what integrates the model '
					+ 'and how accurately.',
					'**dy/dp**, **Calibration** and **Uncertainty** — a sensitivity integrated with the '
					+ 'model, solving for inputs, and the probabilistic run with what can be asked of it.',
					'**Advanced settings**, folded — first **Cannot go negative enabled**, **Mass balance** '
					+ 'and **Split into parts**, three switches on how any solver behaves; then what the '
					+ 'chosen solver reads beyond the tolerances, where an empty box shows, greyed, what the '
					+ 'solver will use.',
				],
			}, {
				text: 'Every row has its own (i), on the right, saying what it does and what an empty box '
					+ 'comes to. The badge beside the heading says the span and the solver while the section '
					+ 'is folded.',
			}],
			more: 'The solver’s own settings',
		};
		case 'tree': return {
			kicker: KICKER,
			title: 'The tree of the model',
			lead: 'Every block in the model, under the sub-systems it lives in, with the search and the '
				+ 'filters above it and the buttons that add blocks on its top edge.',
			sections: [{
				heading: 'Finding a block',
				list: [
					'**The search box** matches anywhere in a block’s name. With `*` or `?` it is a '
					+ 'pattern over the whole name: `*` any run of characters, `?` exactly one — `C*_out`. '
					+ 'Escape clears it, and the filters with it.',
					'**Group by type** files the blocks of each sub-system under a heading per kind, which is '
					+ 'worth having when one sub-system holds hundreds of them.',
					'**?** asks the model a question — what reads this block, what it needs, what nothing '
					+ 'reads, which blocks are only data — and pins the answer over the tree until its × '
					+ 'is pressed.',
					...(ctx.sample ? ['**Probabilistic** shows only the blocks the probabilistic run has '
						+ 'realisations of: the endpoints it kept and the parameters it varied.'] : []),
					'**All kinds** opens the kind filter: a chip per kind of block, as many as you like. None '
					+ 'ticked means every kind. While anything filters, the line says how many of the blocks '
					+ 'are shown, and **Clear** puts it all back.',
					'While anything filters, everything holding a match is open, and the arrows fold the answer '
					+ `as they fold the tree${ctx.systems ? ', as do **Expand all** and **Collapse**' : ''}. A fold `
					+ 'closed in it stays closed while the search is narrowed, and opens again once the search '
					+ 'finds something in it that was not there when it was closed. **Clear** brings back the tree '
					+ 'folded as it was.',
				],
			}, {
				heading: 'Adding and arranging',
				list: [
					'**Add** — a compartment, an expression or a parameter, made in the sub-system the '
					+ 'diagram is showing and selected, so its settings are a double-click away.',
					...(ctx.systems ? ['**Expand all** and **Collapse** open or close every sub-system at '
						+ 'once.'] : []),
					...(ctx.picking ? ['**☆**, beside the Chart and the Table, shows only the endpoints and '
						+ 'the sub-systems they are in, and is filled while it does. Pressed again, it shows '
						+ 'every block.'] : []),
					'Drag rows onto a sub-system to move them into it.',
				],
			}, {
				heading: 'The rows',
				list: [
					'Click a block to select it, here and on the diagram; double-click to open its settings. '
					+ 'Click a sub-system to show it on the diagram; its arrow opens it without going there.',
					'Beside the Chart and the Table the tree is where their series are picked: a box on every '
					+ 'block, its indices under it when it is opened, the model’s endpoints at the top and a '
					+ 'star for making one. A sub-system then opens where it is rather than on the diagram.',
					'Right-click a row for the block\u2019s menu: its settings, cut, copy and paste, moving '
					+ 'it to another sub-system, and delete.',
					'The keyboard walks it as a tree is walked: up and down, right to open or step in, left to '
					+ 'close or step out, Enter to select, Delete to delete, `*` to open every sibling.',
					'A block carries the icon of the shape the diagram draws it with; beside it, the value, '
					+ 'the equation or the dimensions it has. A sub-system says how many blocks it holds, and a '
					+ 'mark says when something in it needs looking at.',
				],
			}, {
				text: 'The line between the tree and the Information view divides the height between them: '
					+ 'drag it, or double-click it to even them up.',
			}, ...withFinger('Held still on a row it opens the row’s menu, as a right-click does. This holds for '
				+ 'everything here that has one.', 'Two taps are a double-click: on a block, its settings.')],
			more: 'Asking the model about itself',
		};
		case 'information': return {
			kicker: KICKER,
			title: 'Information',
			lead: 'What the selected block is, and what it is joined to — for reading, not editing. With '
				+ 'nothing selected, the model; inside a sub-system, that sub-system.',
			sections: [{
				heading: 'What it shows',
				list: [
					'The block’s kind, unit, dimensions and the equation or value that defines it, with '
					+ 'its values per index when it has several and what it comes to at the start.',
					'What flows into a compartment and what flows out of it, each with the block at its '
					+ 'other end — for a far-field pathway and a set of waste packages too.',
					'The blocks its equation reads, and the blocks that read it. Each is a link: click it to '
					+ 'go there.',
					'A list longer than twelve names its first twelve: **show all** names every one, and '
					+ '**show fewer** puts it back.',
					'Anything wrong with it that the model’s scan has found, such as a unit that does not '
					+ 'work out.',
				],
			}, {
				heading: 'Its equations',
				list: [
					'They are set as mathematics: a division has a bar, a power is raised, and an `if` is a '
					+ 'brace with a row for each case. A block in one is its symbol, or its name — `Kd_soil` is '
					+ 'K with d and soil below it — and after that the index it is read at. What the letters '
					+ 'stand for is said under the last one.',
					'A compartment has its **Rate of change**, the equation the solver integrates: what its '
					+ 'transfers and inflows bring and take, its dy/dt term, and decay with what grows in. A '
					+ 'transfer has its **Flux**.',
					'**as typed** shows them as they are typed, and **as mathematics** puts them back. It is '
					+ 'remembered in this browser, and holds for the line under an equation’s box in a '
					+ 'block’s settings too.',
					'**copy** gives one as LaTeX, as MathML for a web page or Word, or as it is typed.',
				],
			}, {
				heading: 'Its title bar',
				list: [
					'The box with an arrow leaving it, beside the name, takes the view out into a window '
					+ 'of its own, which can be moved by its title bar and sized by its corner. The tree has '
					+ 'the whole panel while it is out. The same box with the arrow coming back, where a '
					+ 'window has its ×, puts the view back. The window is remembered in this browser.',
					'**Edit…** opens the block’s settings — as double-clicking it does, on the diagram, '
					+ 'in the tree, or on its name here.',
					'**Open** shows a sub-system on the diagram, and **Up** the one around it.',
					'**←** and **→** go back and forward through the blocks you have followed links to, '
					+ 'as a browser does through pages.',
				],
			}, {
				text: 'Right-click the name for the block’s menu. Folded, the view gives its share of the '
					+ 'height back to the tree.',
			}],
			more: 'What it does',
		};
		case 'indexlists': return {
			kicker: TAB,
			title: 'Index lists',
			lead: 'The dimensions blocks are indexed by — radionuclides, pathways, landscape '
				+ 'objects, scenarios — and what each index carries.',
			sections: [{
				heading: 'On the left',
				list: [
					'Every list in the model, with how many of its indices are enabled and what kind '
					+ 'of list it is. Click one to open it.',
					'**+ Index list** adds a list of your own; **+ Scenarios** adds the list of '
					+ 'alternative futures, one of which is live at a time.',
				],
			}, {
				heading: 'A list',
				list: [
					'Its name, what it is defined as — a list of its own, a sub-set of another, or a '
					+ 'mapping that groups another list’s indices — and the blocks indexed by it.',
					'Its indices as chips. Click one to leave it out of the simulation and again to take '
					+ 'it back; double-click to rename it everywhere it is used; × removes it.',
					'Drag a chip to another place to change the list’s order, or press Alt with an arrow '
					+ 'key to move the one that has the focus a place at a time. The order is the one the '
					+ 'indices are listed in everywhere, and the order of a block’s values along the list.',
					`**${menuPress()}** a chip for all of this by name — and to **leave out all the others**, `
					+ 'which runs the model for that index alone, or to **take all back**.',
					'The materials carry what each is measured in, and the radionuclides their '
					+ 'half-lives, the unit decay is counted in and the chains they decay along.',
				],
			}, {
				text: 'The materials and the radionuclides are built in: they keep their names and '
					+ 'cannot be deleted, and a list worked out from the model says what it follows '
					+ 'instead of offering anything to edit.',
			}],
			more: 'Index lists',
		};
		case 'inputs': return {
			kicker: TAB,
			title: 'Inputs',
			lead: 'Every number the model is given, a row for each: to look them over, to type in, and to '
				+ 'fill from a spreadsheet.',
			sections: [{
				heading: 'What has a row',
				list: [
					'The parameters, what each compartment holds at the start, the settings of waste packages '
					+ 'and far-field pathways, and the rates, expressions and event times that are written as '
					+ 'a number. A lookup table is a row that opens its points.',
					'A block with index lists has a row for the value **every index** takes and one for each '
					+ 'index with a value of its own. The triangle opens a row for every index; **A row for '
					+ 'every index** opens them all.',
					'A setting that is an equation shows it. A press on it, or on the name of a block, opens '
					+ 'the block’s settings.',
				],
			}, {
				heading: 'Typing',
				list: [
					'Enter and the down arrow go to the next row, Shift+Enter and the up arrow to the one '
					+ 'above, and Tab along the row. Esc puts back what was there.',
					'A box left empty at an index shows, greyed, the value that applies there. Emptying one '
					+ 'gives the index that value again.',
					'A unit and a comment belong to the whole block and are written in its first row. A press '
					+ 'on a distribution opens it.',
				],
			}, {
				heading: 'To and from a spreadsheet',
				list: [
					'Paste a column of numbers, or several columns, with the caret where the first of them '
					+ 'goes: they fill the rows from there down. An empty cell takes an index’s own value away '
					+ 'and leaves everything else alone. A line above the table says what was filled '
					+ 'in and which cells were left as they were, and why.',
					'**Copy** takes the rows shown, headings and all. Changed in a spreadsheet and pasted '
					+ 'back with its headings, every row finds its place by its names, whatever order the rows '
					+ 'have by then.',
					'One Undo takes a whole paste back.',
				],
			}, {
				heading: 'Finding rows',
				text: 'The filter goes by the name of a block, an index, a unit or words in a comment: '
					+ '`Cs-137` gives everything the model says of Cs-137. **Show** narrows it to what is set, '
					+ 'to what has a distribution, or to the blocks that lack a unit or a comment.',
			}],
			more: 'The inputs in one table',
		};
		case 'json': return {
			kicker: TAB,
			title: 'JSON',
			lead: 'The whole model as the text of its project file — to read, to search, or to change '
				+ 'many things at once.',
			sections: [{
				heading: 'Applying an edit',
				list: [
					'**Apply** is offered once the text differs from the model, and replaces the model '
					+ 'with it in one step, which Undo takes back.',
					'With auto-run on, the run follows the Apply; with it off, nothing runs until you ask.',
					'The text is written out again afterwards: units that are worked out are worked out, '
					+ 'and shorthands are spelt in full, so what you see is what the model now holds.',
				],
			}, {
				heading: 'Checked as you type',
				text: 'A pause in typing checks the text. Where it is not JSON the line under the toolbar '
					+ 'says where and what is wrong — a comma after the last item, a name without its '
					+ 'quotes — and **Show me** puts the caret there. Where it is JSON but not a model '
					+ 'this tool can read, it says why. Apply waits until either is put right.',
			}, {
				heading: 'An edit that is not applied',
				list: [
					'With this tab in front, **Run** and **Save** apply the text first, and so do ⌘Enter '
					+ 'and ⌘S. Where it cannot be read, neither is done.',
					'From another tab they go without it. The edit stays in the text, and the tab has a dot '
					+ 'that says so.',
					'What is changed in the model meanwhile is worked into the text around the edit. Where '
					+ 'it is the same place, the text stays as it was typed and the line under the toolbar '
					+ 'says so: **Apply** takes the other change back, **Drop the edit** lets go of what was typed.',
					'It is kept with the draft of the model, and with a model that is put aside.',
				],
			}, {
				heading: 'Blocks by sub-system',
				list: [
					'A file keeps its blocks in lists, one for each kind, and a block says its `name` and '
					+ 'its `system` itself. Ticked, each list is shown filed instead: under the path of each '
					+ 'sub-system, the blocks in it under their names, so that the parameters of one '
					+ 'sub-system are together. The model’s own level, which has no path, is `""`.',
					'A block is then renamed by changing the key it is under, moved by putting it under '
					+ 'another sub-system, and added by writing it under a new name.',
					'It is an arrangement of this text and of nothing else. **Apply** reads it back into '
					+ 'the lists, with a block the edit left alone where it was in its list, and a saved '
					+ 'file is in lists however the text is shown.',
					'A name written twice under one sub-system would be a block lost, so the line under '
					+ 'the toolbar says where it is, and Apply waits.',
					'The choice is remembered in this browser.',
				],
			}, {
				heading: 'Colour the syntax',
				text: 'Names, strings, numbers and true, false and null each in a colour of their own. '
					+ 'Only the lines in view are coloured, so it costs the same whatever the size of the '
					+ 'model. While a line of more than 20,000 characters is in view, as a model saved on '
					+ 'one line is, the box shows its text uncoloured. The choice is remembered in this browser.',
			}, {
				text: 'A file of more than 4 MB is offered rather than shown, since laying out that much '
					+ 'text in an editable box takes the browser seconds.',
			}],
			more: 'Editing it in the JSON tab',
		};
		case 'chart': return {
			kicker: TAB,
			title: 'What is charted',
			lead: 'The series on the chart are picked in the tree of the model’s blocks, a block at a time, '
				+ 'and each block is drawn as one thing: a line per index, in that index’s own colour.',
			sections: [{
				heading: 'Picking',
				list: [
					'**The box** on a block in the tree puts all of its series on the chart, or takes them '
					+ 'off; half filled, some of them are on. **Opening** a block lists its indices, each '
					+ 'with a box of its own — a nuclide, or a nuclide in one landscape object.',
					'**⌘-click** (Ctrl-click) a block in the tree to add it to the chart, or take it off. '
					+ '**Alt-click** a box for that and nothing else. Selected blocks are ticked together.',
					'**Endpoints**, at the top of the tree, are the blocks the model keeps as its results, '
					+ 'and the chart opens on the first three of them. The **star** on any block adds it to '
					+ 'them or takes it off, and the **☆** over the tree shows only them, in the sub-systems '
					+ 'they are in.',
					'**Find lines…** opens every series as a chip, with a search across blocks and a filter '
					+ 'by index — the way to put one nuclide on from every block at once.',
					'**The chips** above the chart say what is on it; click one to find its block in the '
					+ 'tree, × to take it off.',
				],
			}, {
				heading: 'How it is drawn',
				list: [
					'**Panels** draws a panel per block, over one time axis; **Same chart** draws the blocks '
					+ 'in one chart, the second block’s lines thinner, and says so when their units differ.',
					'A block over two lists — nuclides and landscape objects — says beside its chip which '
					+ 'list its **lines** are, and for the other: **a panel each**, **added up**, or one '
					+ 'index of it.',
					'**Total** draws each block’s lines added up, in the text colour. Under a sample it adds '
					+ 'the lines drawn, without a spread: the means add up to the mean of the sum, the '
					+ 'medians to no median of anything.',
				],
			}, {
				heading: 'The axes and the legend',
				list: [
					'**Time** and **Values** switch each axis between linear and logarithmic, saved with '
					+ 'the model. The **prefix** beside each letters its unit: **k** shows Bq as kBq and the '
					+ 'numbers divided by a thousand, **µ** shows Sv/year as µSv/year.',
					'**Axes** sets where they run: empty is where the data put them. A comma is a decimal '
					+ 'point. The **lock** keeps the axes where they are now, whatever is charted next; '
					+ 'the box beside it saves them by name with the model.',
					'**Peaks** puts each line’s highest value in the legend, **In view** names only the lines '
					+ 'inside the window, and **Lines** draws only the largest few of a panel. The legend '
					+ 'is in order of how high each line goes.',
					'**A name in the legend** picks its line out: with the pointer over it the other lines '
					+ 'are drawn faint, in every panel the line is in. A press holds it there until the '
					+ 'name is pressed again. A picture saved of the chart has every line at full strength.',
					'**Views** saves all of this by name with the model, and puts a saved one back.',
				],
			}, {
				heading: 'More on it than the lines',
				list: [
					'**Peaks and totals…** reads a number off a curve — its largest value, its value at a time, '
					+ 'the mean of each year — and draws it as one more line.',
					'**Limits and data…** sets the lines against a limit or against what was measured: a dashed '
					+ 'level line with its name on it, and points over the line they are of. They are drawn on '
					+ 'whichever chart that block or series is on; the tick **Limits and data** puts them away.',
				],
			}, {
				heading: 'On the chart',
				list: [
					'**Drag** a rectangle to zoom in on it — along one axis, that axis alone. **Scroll** to '
					+ 'zoom about the pointer, and **double-click** to show everything again.',
					'**Shift-drag**, or drag with the middle button, to pan. **Drag to pan** on the chart’s '
					+ 'right-click menu swaps the two drags; the menu also has the zoom, the picture and the '
					+ 'numbers as CSV.',
				],
			}, ...withFinger('One finger on the chart reads the lines at the time it is on.',
				'Two fingers apart or together zoom — along one axis, that axis alone — and moved together they '
				+ 'move what is shown. Two taps show everything again.',
				'Held still, a finger opens the chart’s menu.')],
			more: 'Picking from the tree',
		};
		case 'distribution': return {
			kicker: TAB,
			title: 'A distribution',
			lead: 'What the realisations of a probabilistic run came to at one time, for each series that is '
				+ 'picked. The time is chosen above the picture.',
			sections: [{
				heading: 'How it is drawn',
				list: [
					'**Draw** — every series over one axis, or a panel for each on its own. One axis is for series '
					+ 'of the same quantity.',
					'**As** — a **histogram** shows what shape the sample has. **Share at or below** is its '
					+ 'cumulative curve, and **share over** what is left of it: where that curve crosses a limit is '
					+ 'how likely the limit is to be exceeded.',
					'**Heights** — the bars of a histogram as a number of realisations, or as a share of them, '
					+ 'which is what compares two samples of different sizes. For a curve, whether its shares are on '
					+ 'a **linear** or a **logarithmic** axis: the latter shows the small ones.',
					'**Bins** above the picture is how many there are and how they are spaced; for a curve, which '
					+ 'axis the values are on.',
				],
			}, {
				heading: 'What else is on it',
				list: [
					'**The strips** on top, one for each series: from the 5th to the 95th percentile, thick over the '
					+ 'middle half, with a tick at the median.',
					'**Limits** on a series, as dashed lines with their names. How many of the realisations are over '
					+ 'one is said under the picture.',
				],
			}, {
				text: 'Rest the pointer on a bar or a curve to read it. **Right-click** to save or copy the '
					+ 'picture, or its numbers.',
			}],
			more: 'A distribution at one time',
		};
		case 'scatter': return {
			kicker: TAB,
			title: 'A scatter',
			lead: 'One series against others, a point for each realisation at one time: whether two of them go '
				+ 'together, and in what way. The series across the bottom and the time are chosen above the picture.',
			sections: [{
				heading: 'How it is drawn',
				list: [
					'**Draw** — every series on the same axes, or a panel for each on its own.',
					'**Across** and **Up** — a linear or a logarithmic axis. **Auto** is logarithmic where the values '
					+ 'are all positive and span more than a factor of a hundred.',
					'**Regression** — the straight line that fits the points best on the axes they are drawn on, with '
					+ 'its equation under the picture. With both axes logarithmic that is a power law, with the upright '
					+ 'one an exponential, with the other so much for each tenfold.',
				],
			}, {
				heading: 'The numbers under it',
				list: [
					'**R²** — how much of the spread the line accounts for, as drawn. A curve with a straight line '
					+ 'through it gets the poor number it deserves: try another axis.',
					'**Rank correlation** — how steadily the one rises with the other, whatever the shape: 1 for '
					+ 'always, −1 for always falling, 0 for neither. It is the same on any axes.',
				],
			}, {
				text: 'Rest the pointer on a point to see which realisation it is, and the same realisation in every '
					+ 'panel. **Right-click** it to see that realisation in the Table or to run it again; right-click '
					+ 'anywhere to save or copy the picture, or its numbers.',
			}],
			more: 'Scatter',
		};
		case 'table': return {
			kicker: TAB,
			title: 'What is tabulated',
			lead: 'The series in the table are the ones on the chart, picked the same way: in the tree of '
				+ 'the model’s blocks, beside either tab.',
			sections: [{
				heading: 'Layouts',
				choices: [
					['over time', 'A row per output time and a column per series — or, with times typed '
						+ 'in **At times**, a row for each of those, each curve read there.'],
					['peaks', 'A row per series: its highest value, when it got there, the curve added up '
						+ 'over the run, and its value at each time in **At times**.'],
					['pivot', 'One index list down the side and another, or the blocks, across the top; '
						+ 'each cell the peak, its time, the integral or the value at a time of the series '
						+ 'there. Series that differ in neither are added up first.'],
				],
			}, {
				heading: 'The order of the rows',
				text: 'In **peaks** and **pivot** a column’s heading puts the rows in that column’s order: '
					+ 'pressed once, the largest first (names from A to Z); again, the other way round; a '
					+ 'third time, as they were picked. A row with nothing in the column comes last either '
					+ 'way. The line under the table says what the order is, and **As picked** there gives '
					+ 'it up.',
			}, {
				heading: 'After a probabilistic run',
				text: '**Show**, above the table, chooses between rows over time and **the realisations at one '
					+ 'time**, a row for each. Over time, the list beside it says which run the rows are: the '
					+ 'median of the realisations, their mean, one of them, this model’s own run, or — with '
					+ 'one series picked — every realisation.',
			}, {
				heading: 'Numbers of its own',
				text: '**Peaks and totals…**, above the table, reads one off a curve and keeps it with the '
					+ 'model: its largest value, its value at a time, the mean of each year. After the next run '
					+ 'it is a series like the others, to be picked here, charted and saved.',
			}, {
				heading: 'Taking it elsewhere',
				list: [
					'**Copy** puts every row of the table on the clipboard, tab-separated, which a '
					+ 'spreadsheet pastes straight into cells — in the order the rows stand in.',
					'Right-click the table to export it as CSV, as it stands, or its series over time as HDF5, '
					+ 'or to open those in the Data Browser.',
				],
			}],
			more: 'The table’s layouts',
		};
		case 'help': return {
			kicker: TAB,
			title: 'Finding your way in the Help',
			lead: 'What is typed in the box is looked for in the text of both documents, the Guide and '
				+ 'How it works, and every place it stands is listed where the contents were, under '
				+ 'the section it is in.',
			sections: [{
				heading: 'What to type',
				list: [
					'**A word, or part of one**: `sorp` finds sorption. Capitals and accents make no '
					+ 'difference.',
					'**Several words** are each looked for, and a place has to have them all: a '
					+ 'paragraph, an item of a list, a row of a table, a block of code or a heading.',
					'**"Words in quotes"** are looked for as they stand, one after the other.',
				],
			}, {
				heading: 'Going to a place',
				list: [
					'**Click** a place in the list to go to it, in whichever document it is. The words '
					+ 'are marked where they stand.',
					'**Enter** goes to the next place and **Shift+Enter** to the one before.',
					'**Esc** empties the box and gives the contents back.',
					'**/** puts the keyboard in the box from anywhere on the tab.',
				],
			}, {
				heading: 'From section to section',
				list: [
					'**A section named in the text** is a link to it, in either document.',
					'**←** goes back to where you were reading, and **→** forward again: after a link, '
					+ 'a line of the contents, a place found, or an (i) that was read on from.',
					'Each has **an address**, which the browser’s right-click copies: whoever is sent it '
					+ 'comes to that section.',
					'**Contents** lists the sections where they have no column beside the text: in a narrow '
					+ 'window, and at **Full**.',
				],
			}, {
				text: 'Sections whose name has the words come first, then the rest in the order they are '
					+ 'read. The first hundred places of each document are listed and the rest counted: '
					+ 'another word narrows them.',
			}],
			more: 'Reading it in the Help tab',
		};
		case 'canvasbar': return {
			kicker: TAB,
			title: 'The bar over the diagram',
			lead: 'What the canvas’s right-click menu is reached for most for, a click away: blocks to '
				+ 'add, the selection arranged, what the diagram shows, and the zoom. It floats over the top of the diagram rather '
				+ 'than taking a row of its own, and it can be put away.',
			sections: [{
				heading: 'Adding',
				list: [
					'**Compartment**, **Expression**, **Parameter** and **Sub-system** — a click adds one in '
					+ 'the middle of the view, on the nearest place nothing is drawn at, and selects it. Drag '
					+ 'the button onto the diagram instead and it lands where it is dropped; Escape during the '
					+ 'drag adds nothing.',
					'**Inflow ▾** — a source term into one of the compartments drawn here. **More ▾** — the '
					+ 'rest of the blocks, as Other blocks on the canvas menu has them, in the middle of the view. '
					+ '**Shape** — the shape picker, and the shape in the middle of the view.',
				],
			}, {
				heading: 'Arranging',
				list: [
					'**Align ▾** — two or more blocks, or two or more shapes, put on one edge or one centre, or '
					+ 'three or more spaced out evenly.',
					'**Order ▾** — the shapes selected brought to the front of the shapes, a step forward, a step '
					+ 'backward or to the back. Every block is drawn over every shape.',
					'**Group ▾** — the selection put in a new group or in another one, or a group selected taken '
					+ 'away. **Flip ▾** — the shapes selected turned over, left to right or top to bottom.',
					'Each is the right-click menu’s own for what is selected, and grey until the selection gives '
					+ 'it something to do.',
				],
			}, {
				heading: 'Looking',
				list: [
					'**Show ▾** — which blocks are drawn, what is written along the transfers and the influence '
					+ 'arrows, as Show on the canvas menu has them.',
					'**− 100% +** and **Fit** — the zoom: out, back to the diagram’s own size, in, and all of '
					+ 'it in view, below the bar — as far out as that takes. Below 25% the blocks are drawn '
					+ 'without their names.',
					'The **lattice** and the **magnet** — the grid behind the diagram, and whether a drag lands '
					+ 'on it. **Canvas ▾** has the rest of Canvas on the canvas menu, and **Picture ▾** saves '
					+ 'the diagram as SVG, PNG or JPEG.',
				],
			}, {
				text: 'Everything on it is on the right-click menu as well, where a block lands at the point '
					+ 'clicked. Tab reaches the bar once, and the arrow keys move along it.',
			}, {
				text: 'Over a diagram narrower than the bar, its sets of buttons go to a second row, each '
					+ 'whole, and the **(i)** and the **×** stay at the end of the first.',
			}, {
				text: '**×** puts it away, and **Canvas ▸ Show toolbar** on the right-click menu brings it '
					+ 'back. This browser remembers which, whatever model is open: it is not saved with the '
					+ 'model.',
			}, ...withFinger('One finger moves the view, two zoom it. A tap selects a block, and a block that is '
				+ 'selected is dragged.',
				'Held still on a block or on the background, a finger opens its menu; two taps on a block open its '
				+ 'settings.',
				'**Select several**, a button of the bar, makes each tap add a block to the selection or take it '
				+ 'out, as Shift-click does.'), {
				heading: 'The map',
				list: [
					'While some of the diagram is out of view, a map of all of it sits in the bottom-right '
					+ 'corner, with the part in view marked on it.',
					'**Press** on it to bring that place into view, **drag** to move the view about, '
					+ '**scroll** to zoom. **×** in its corner puts it away, and **Canvas ▸ Show map** brings '
					+ 'it back.',
				],
			}],
			more: 'The bar over the diagram',
		};
		case 'holdings': return {
			kicker: TAB,
			title: 'A run on the diagram and the grid',
			lead: 'The last run, shown where the model is drawn: each block coloured by what it holds of '
				+ 'one nuclide, and each transfer weighed by what it carries of it, at one of the run’s '
				+ 'output times. **Results**, on the bar over the diagram and beside the grid’s zoom, turns '
				+ 'it on and off for both.',
			sections: [{
				heading: 'What is drawn',
				list: [
					'**A block** that holds some of the nuclide is filled by how much it holds, from pale for '
					+ 'the least to deep for the most, with the amount under its name. A compartment is counted '
					+ 'over its other indices; a set of waste packages by what is inside the intact ones and '
					+ 'what the failed ones have exposed; a far-field path by what its cells hold.',
					'**A sub-system and a folded group** are filled by what everything inside them holds, added up.',
					'**A transfer or an inflow** is drawn as wide as what it carries: its rate times what its '
					+ 'donor holds, or its value where that is the flux itself. On the grid its square is '
					+ 'coloured instead, with the number in it; several across a folded edge are added up.',
					'Blocks that hold none of the nuclide, and the dotted arrows of what reads what, stay as '
					+ 'the model has them. A block drawn too small for a second line shows its colour alone.',
				],
			}, {
				heading: 'The strip',
				list: [
					'**▶** plays the run from the time on show to its last; the **slider** goes over the output '
					+ 'times one by one, and the arrow keys step it. The time is written beside it.',
					'**The nuclide** — the ones the model’s compartments are indexed by, the one with the most '
					+ 'to begin with first. Choosing another asks for its numbers, which on a large model takes '
					+ 'a moment.',
					'**The scale** — **Log** places an amount by its order of magnitude, over three to twelve '
					+ 'decades below the most; **Linear** places it by its share of the most. A release is often a '
					+ 'millionth of what the waste holds, which a linear scale draws as nothing.',
					'**held** and **carried** — the keys: the least and the most the colours and the widths '
					+ 'stand for. Each view’s own, up to the most anything drawn in it comes to over the whole '
					+ 'run, so a colour means the same amount at every time, and a sub-system’s canvas is read '
					+ 'against what is in it.',
				],
			}, {
				text: 'After an edit the run stays in view, with a line saying that it is out of date and '
					+ 'what has changed. Nothing here changes the model or the run, and neither the switch nor '
					+ 'the time is saved with the model.',
			}],
			more: 'A run on the diagram and the grid',
		};
		default:
			return null;
	}
}
