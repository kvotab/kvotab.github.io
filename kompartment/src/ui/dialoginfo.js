/**
 * What each dialog is for, for the (i) in its title bar (./infopanel.js).
 *
 * A dialog passes `info: dialogInfo('probabilistic')` to `openModal`; this is
 * where what it says is kept, one topic per dialog, each a summary of the
 * Guide section it links to at its foot. The block settings windows have
 * theirs in ./blockinfo.js, one per kind of block.
 */

const KICKER = 'Dialog';

/** The topics, by dialog. */
const TOPICS = {
	probabilistic: {
		title: 'Probabilistic run',
		lead: 'Integrate the model once per realisation, drawing every distributed input from its '
			+ 'distribution each time, and draw where the outcomes were: a band rather than a curve.',
		sections: [{
			list: [
				'**Realisations**, **Seed** and **Sampling** — how many runs, the number that makes '
				+ 'them repeatable, and Latin hypercube or independent draws. An imported model arrives '
				+ 'with its own.',
				'**Varying** — every distribution in the model, or only some of them, to see what one '
				+ 'input is worth. **Correlate inputs** draws some of them together.',
				'**Keep only the endpoints** — hold the realisations of the model’s endpoints and '
				+ 'nothing else, which is what makes a large run fit. **Choose blocks…** sets the list.',
				'**Cores** — how many workers share the runs; auto is every core but one. The numbers '
				+ 'are the same on one core as on sixteen.',
			],
		}, {
			text: 'It says what the run will cost before it starts — values drawn, series kept, memory, '
				+ 'and a time measured from the run already made — and refuses one that will not fit.',
		}, {
			text: [
				'**What will be sampled** lists the inputs, and any lookup table read whole per '
				+ 'realisation: each realisation takes a curve of its own from it, the first again after the last.',
				'An input whose distribution is not filled in, or that nothing can be drawn from, keeps the '
				+ 'model’s value in every realisation. The window says how many do.',
			],
		}],
		more: 'A probabilistic run',
	},
	'command-box': {
		title: 'Commands',
		lead: 'Everything the tool does, and everywhere it goes, by name. Type part of it: what a button or a '
			+ 'menu calls it, or another word for the same thing.',
		sections: [{
			heading: 'What it finds',
			list: [
				'**What the buttons and menus do** — New, Open, Save, Run, every analysis, blocks to add, what the '
				+ 'diagram shows. One that cannot be done now is grey, and says why.',
				'**The settings of a run** — the end, the solver, its tolerances: each with what it is set to. '
				+ 'Enter puts the keyboard in its box.',
				'**The blocks of the model** — Enter selects the block and brings it to the middle of the diagram.',
				'**The bundled examples**, the files opened lately, and the models this browser has kept.',
				'**The sections of the Guide and of How it works.** The last row looks for what you typed in all of '
				+ 'their text.',
			],
		}, {
			heading: 'How it is matched',
			text: 'Every word typed has to fit. A name that begins with it comes first, then one with a word that '
				+ 'does — `conc` finds WellConc — then one that has it anywhere. The first letters of a name’s '
				+ 'words find it as well: `gs` is Global sensitivity. What does something comes before the sections '
				+ 'of the Help that are about it.',
		}, {
			heading: 'A sentence, or a slip of the finger',
			text: 'Small words rule nothing out: `how do I run the model` is Run. With a letter wrong, or where nothing '
				+ 'has every word, what comes nearest is listed, and the foot of the box says so. Where the first of it '
				+ 'would change the model or turn something on or off, no row is marked and Enter does nothing until ↓ '
				+ 'has gone to one.',
		}],
		more: 'The command box',
	},
	start: {
		title: 'Start',
		lead: 'Where a piece of work begins: a new model, a file, something you had before, or one of the examples.',
		sections: [{
			heading: 'Files opened lately',
			text: 'The last eight files opened or saved here, in a browser that lets a page go back to a file: Chrome '
				+ 'and Edge. The list has their names and the way to them, not what is in them: a file opened from it is '
				+ 'the file as it is now, and on another visit the browser asks first whether the page may read it. The × takes '
				+ 'one off the list and leaves the file alone.',
		}, {
			heading: 'Put aside in this browser',
			text: 'Models that another took the place of here, and what a window that is gone was working on. They are '
				+ 'also under **Put aside** in the list at the top. Here the × deletes one, which is asked about first: this '
				+ 'browser may have the only copy.',
		}, {
			heading: 'Examples',
			text: 'Each picture is the example’s own diagram, and the words are the beginning of its description, which '
				+ 'the Information view has the whole of once it is open. A word over the pictures narrows them to those that '
				+ 'have that in them; pressed again, all are back.',
		}, {
			text: 'Both lists are kept by this browser and sent nowhere. Opening anything puts the model on screen '
				+ 'aside first, if it is worth keeping.',
		}],
		more: 'The start window',
	},
	'one-of': {
		title: 'Which one',
		lead: 'One out of a list that is too long to read down. Type part of the name to narrow it.',
		sections: [{
			list: [
				'**Every word typed has to be in the row**, in its name, its kind or its unit: `i-129 lake` finds '
				+ 'whatever has both. The count under the rows says how many do.',
				'**A press on a row** takes it. The one that is chosen already is marked, and Escape keeps it.',
				'**↓** goes from the box into the rows, and **Enter** takes the row the keyboard is on, or the only '
				+ 'one the words have left.',
			],
		}],
		more: 'Choosing in a long list',
	},
	replay: {
		title: 'Replay a realisation',
		lead: 'Run one realisation of the probabilistic run again as an ordinary run, every series of it, '
			+ 'in place of the deterministic run on the chart and in the table.',
		sections: [{
			text: 'Give its number, from a table or a category. It is rebuilt from the seed, not read back, '
				+ 'so it is the same to the last digit whether or not the sample is still held. The status '
				+ 'line says which realisation is on screen, and lists what every input was.',
		}],
		more: 'Replaying one realisation',
	},
	bands: {
		title: 'Bands',
		lead: 'Which percentiles the chart’s probabilistic bands are drawn at, and whether the mean is '
			+ 'drawn as well as the median.',
		sections: [{
			text: 'Pairs, outermost faintest: the default is 5–95 behind 25–75. Saved with the model, '
				+ 'as the desktop tools keep their percentile pairs.',
		}],
		more: 'What the lines are, and what is behind them',
	},
	sweep: {
		title: 'Parameter sweep',
		lead: 'Run the model at each of a row of values of one parameter, with the rest of it as it is, and see what '
			+ 'the outputs make of it: whether they rise in proportion, level off, are at their highest somewhere in '
			+ 'the middle, or fall over an edge.',
		sections: [{
			list: [
				'**Input** — a parameter at one of its indices, or every index of it at once, which multiplies all of '
				+ 'its values by the same factor. A number written in the settings of another block has to be made a '
				+ 'parameter before it can be swept.',
				'**Values** — **by equal factors**, for a number that could as well be ten times more or less; '
				+ '**evenly**, for one that moves by so much at a time; or **typed one by one**. They begin a factor of '
				+ 'ten either side of the value the model has, or at the 1st and the 99th percentile of its '
				+ 'distribution, and what they come to is written under the boxes.',
				'**Vary a second input with it** — every value of the first is run at each value of the second, of '
				+ 'which there can be eight, and the chart has a line for each.',
			],
		}, {
			text: 'One run more is of the model as it is, which the others are compared with. The window says how many '
				+ 'runs it comes to and about how long they take; they are shared over the cores as a sample’s are.',
		}, {
			text: 'What was swept is saved with the model, so that it can be had again.',
		}],
		more: 'Sweeping a parameter',
	},
	'sweep-result': {
		title: 'What a sweep gives',
		lead: 'An output at each value of the input, drawn and in numbers, with the value the model has marked. '
			+ 'Another output or another reading is read off the runs already made.',
		sections: [{
			list: [
				'**Of** and **Reading** — which output, and what is read off its curve: its peak, when that came, its '
				+ 'value at the end or at one time. It opens on the first line of the Chart, or, where the input '
				+ 'hardly moves that one, on an output that it does move.',
				'**Against the input** — the reading at each value. **every index of…** draws the output’s other '
				+ 'indices beside it, each in the colour it has on the Chart.',
				'**Over time** — the whole curve at each value, in one colour from faint to strong as the value rises, '
				+ 'with the model’s own dashed over them. A press on the chart takes that time as the reading.',
			],
		}, {
			heading: 'One of the values',
			text: 'Press a row of the table, or a place on the chart. **Run at this value** runs the model there and '
				+ 'leaves the model as it is; the Chart says that the run is at another value. **Use this value** '
				+ 'writes it into the model, which one undo takes back.',
		}, {
			text: '**Save ▾** has the chart as a picture, and the table or the curves as CSV or copied for a '
				+ 'spreadsheet. The window can be closed and opened again from **Analyse ▾**.',
		}],
		more: 'What a sweep gives',
	},
	tornado: {
		title: 'Tornado',
		lead: 'Hold every input at the model’s own value, swing one to a low and then a high percentile, '
			+ 'and see what the output does; then the next. Two runs per input and one shared.',
		sections: [{
			list: [
				'**Low percentile** and **High percentile** — where each input is swung to; saved with '
				+ 'the model.',
				'**Cores** — how many workers share the runs, as for a probabilistic run.',
			],
		}, {
			text: 'It needs no sample and finds no interactions: the chart to draw before the distributions '
				+ 'are trusted, or to decide which inputs deserve one.',
		}],
		more: 'Tornado',
	},
	'tornado-result': {
		title: 'Tornado result',
		lead: 'A bar per input, from what the output was with the input low to what it was with it high, '
			+ 'ranked by the swing, with the central value marked.',
		sections: [{
			text: 'A red bar is an input whose high end lowers the output. **Of**, the reading — peak, '
				+ 'end, lowest, at a time — and the time change the answer without running anything '
				+ 'again.',
		}, {
			text: 'Press an input, and the line under the bars says what it did in numbers. **Run at its low '
				+ 'value** and **Run at its high value** run the model there again in full, for the chart and '
				+ 'the table, with the rest at the model’s own values; a double-click on a row is the high one. '
				+ '**Run** goes back to the model as it is.',
		}, {
			text: 'The window can be closed and opened again from **Analyse ▾**.',
		}],
		more: 'Tornado',
	},
	gsa: {
		title: 'Global sensitivity',
		lead: 'A designed experiment over the model’s distributions: Morris, Sobol, eFAST, RBD-FAST, a '
			+ 'fractional factorial, DGSM, the radial design or Shapley effects.',
		sections: [{
			text: [
				'Each method answers a different question at a very different price, and the dialog says '
				+ 'what a design will cost before it runs. Screen with Morris or the factorial, then spend '
				+ 'Sobol’s runs on the inputs that survive.',
				'The runs are shared over the cores like a probabilistic run’s.',
			],
		}],
		more: 'Global sensitivity',
	},
	'gsa-result': {
		title: 'Global sensitivity result',
		lead: 'The method’s indices for every input, for the output and the reading chosen.',
		sections: [{
			text: '**Of** and the reading change the answer from the runs already made. Intervals are '
				+ 'shown where the method gives them.',
		}, {
			text: 'The window can be closed and opened again from **Analyse ▾**.',
		}],
		more: 'Global sensitivity',
	},
	dydp: {
		title: 'Sensitivity to one parameter',
		lead: 'At the values the model holds, how much each block moves when one parameter moves: a '
			+ 'derivative integrated with the model, exact, and needing no distributions.',
		sections: [{
			text: 'Tick a few parameters: each adds a copy of the state vector to the solve, and the dialog '
				+ 'says what the total will be. The answer is an elasticity — 1% more of the parameter '
				+ 'gives so many % more of the block — against time, with dy/dp itself in the table.',
		}],
		more: 'Sensitivity to one parameter',
	},
	'dydp-result': {
		title: 'Sensitivity result',
		lead: 'Each chosen parameter’s elasticity on one block across the run, with zero always in view.',
		sections: [{
			text: 'An elasticity of 0.4 means 1% more of the parameter gives 0.4% more of the block, which '
				+ 'compares across a whole model where dy/dp, carrying both units, does not.',
		}, {
			text: 'The window can be closed and opened again from **Analyse ▾**.',
		}],
		more: 'Sensitivity to one parameter',
	},
	'what-drove': {
		title: 'What drove it',
		lead: 'Which sampled inputs one output depends on, from the realisations already run — no '
			+ 'further runs.',
		sections: [{
			list: [
				'**Of** — the output; **At** — a time, where it peaks on average, or each '
				+ 'realisation’s own peak.',
				'**Measures** — the correlations and regression coefficients, or the distribution-based '
				+ 'measures beside the rank correlation; **Translate** reads them on logs or ranks.',
				'**Inputs** — narrow the analysis to some of them.',
			],
		}, {
			text: 'After an edit the realisations are still those of the model before it, and the line '
				+ 'under the title says so: **Probabilistic…** draws a sample of the model as it now is.',
		}],
		more: 'What drove the spread',
	},
	'analysis-inputs': {
		title: 'Inputs in the analysis',
		lead: 'Which of the sampled inputs What drove it is about: the table ranks these, the regression is '
			+ 'fitted to these, and the distribution measures are of these.',
		sections: [{
			list: [
				'Two trees, as in Save…: **Left out** and **In the analysis**. Each '
				+ 'has its own search — a name, or a pattern such as `C*_out` — and a kind filter. What a '
				+ 'search opens folds away again, and clearing it brings back the tree as it was.',
				'Select rows and move them across with **›** and **‹**, or everything a side shows with '
				+ '**»** and **«**. Double-clicking a row, Enter, dragging and the right-click menu move '
				+ 'them too.',
				'**Apply** asks again over the new set, from the realisations already run. At least one '
				+ 'input has to stay in.',
			],
		}, {
			text: 'An indexed parameter is one input per index value, named with it in brackets. The choice '
				+ 'is kept while you change the output and the time: it is about the sample, not about one '
				+ 'series.',
		}],
		more: 'What drove the spread',
	},
	distribution: {
		title: 'Distribution summary',
		lead: 'One output at one time as a distribution: its histogram and cumulative curve, the '
			+ 'statistics, the percentiles, and a calculator between values and probabilities.',
		sections: [{
			list: [
				'**Of**, **At** and **Scale** — which output, when, and on what axis.',
				'A varied parameter is drawn with the distribution it was sampled from.',
				'**Fit** — each shape a parameter can have, fitted by maximum likelihood or by moments '
				+ 'and ranked by a test, any of them drawn over the histogram.',
			],
		}, {
			text: 'The band on the cumulative curve is the DKW 95% band, which holds for any shape.',
		}],
		more: 'The distribution of one output',
	},
	categories: {
		title: 'Categories of realisation',
		lead: 'Sort the realisations by a condition on one series — its peak, its lowest, its end, its '
			+ 'value at a time, against a number — each into the first category it meets.',
		sections: [{
			text: 'Untick **Include** and a category is screened out of everything: the bands, the mean, '
				+ 'What drove it, the distribution summary. The legend says so. The categories are saved '
				+ 'with the model.',
		}],
		more: 'Categories of realisation',
	},
	save: {
		title: 'Save',
		lead: 'Everything this model and its run can be written out as, in one place.',
		sections: [{
			list: [
				'**Model** — the model itself, as a project file, stamped with when it was saved; or '
				+ 'exported as an `.eco` project, with what that project would hold and leave out listed '
				+ 'below the format before anything is written. A name in the list goes to that block.',
				'**Model with results** — the model and its run in one archive that opens again as it '
				+ 'was, with its probabilistic run where one stands and the box is ticked; the chosen '
				+ 'blocks become the model’s endpoints, and every block chosen leaves it no list, which '
				+ 'keeps everything.',
				'**Results** — any of the series, as CSV or HDF5.',
				'**Realisations** — a probabilistic run’s sample, its mean, or one realisation of it.',
				'**Data** — the parameters and lookup tables, as a spreadsheet or HDF5.',
				'**Run log** — what the run was, as text.',
				'**Report** — the model written out to be read: its diagrams, every equation with '
				+ 'what its symbols stand for, its data and settings, and the results on the chart. As '
				+ 'a Word document, a web page or LaTeX; tick what it is to hold. **Open in a new tab** '
				+ 'shows it without saving. **Results** can be ticked only while the run on screen is of '
				+ 'the model as it stands.',
			],
		}, {
			text: 'Each asks where to put the file, in the system’s own save dialog. Firefox and Safari '
				+ 'have no such dialog for a page, so there the file goes wherever downloads go and the '
				+ 'notice says so.',
		}],
		more: 'Saving the results',
	},
	'save-ready': {
		title: 'Ready to save',
		lead: 'The file is made, and the system’s save dialog is one click away.',
		sections: [{
			text: 'A page may open the save dialog only straight out of a click, and a click counts for '
				+ 'a few seconds. This file took longer than that to make, so **Save…** here is the click '
				+ 'the dialog opens out of. **Cancel**, or Escape, saves nothing.',
		}],
		more: 'Saving the results',
	},
	'saved-times': {
		title: 'Saved times',
		lead: 'The series the output times are made of, combined into one set: a geometric one for the '
			+ 'run and an even one for its first year, say, and any times written out by hand.',
		sections: [{
			text: 'A single series cannot describe a hundred thousand years and the first one at once; '
				+ 'several can. A series entirely outside the run saves nothing, and is marked so.',
		}, {
			heading: 'Without a list',
			text: 'A model may say how many times and no more, or save at the steps its solver takes. The window '
				+ 'then says what that comes to. Add a series, and what the run saved stays as well.',
		}],
		more: 'When results are saved',
	},
	peaks: {
		title: 'Peaks and totals',
		lead: 'Numbers worked out from the finished curves: the largest dose and the year of it, what had '
			+ 'arrived altogether, the mean of each year. The run carries each as one more output.',
		sections: [{
			heading: 'Adding some',
			text: 'The row at the bottom reads one thing off one series or many: the lines on the chart, or '
				+ 'the series you choose. What it comes to stands beside it at once, read off the run on '
				+ 'screen; the chart, the tables and the files have it after the next run, which keeps the '
				+ 'curves it has and solves nothing again.',
		}, {
			heading: 'What there is',
			list: [
				'**Largest value**, **When it is largest**, **Smallest value** and **Value at a time** are '
				+ 'one number each, drawn as a level line. A time between two saved times is interpolated.',
				'**Running total** adds the curve up over time, so its unit is the series’ times the time unit.',
				'The four **over each period** read the curve one period at a time: with a period of 1 and '
				+ 'years, the mean of each is the annual mean, whatever the saved times are.',
			],
		}, {
			heading: 'One of another',
			text: 'A series to read off may be another of the list. The **Largest value** of a yearly mean is '
				+ 'the peak annual mean, which limits are often written against.',
		}, {
			text: 'Each keeps the name it is given here unless you type another, and whatever names it follows: '
				+ 'a saved view, a category of realisation, a part of an app. In a probabilistic run every '
				+ 'realisation has its own, so a peak has a distribution.',
		}],
		more: 'Numbers read off a finished curve',
	},
	'peaks-series': {
		title: 'Choosing series',
		lead: 'The series a run of this model has, and the curves among its peaks and totals. What does not '
			+ 'change with time is left out: its largest value is its value.',
		sections: [{
			list: [
				'The search box narrows the list as you type, and matches any part of a name, its index or '
				+ 'its unit: `I-129`, say. **any kind** filters by the kind of block.',
				'**All shown** and **None** tick and untick everything the search leaves, where several can '
				+ 'be chosen. At most 300 rows are listed at once.',
			],
		}],
		more: 'Numbers read off a finished curve',
	},
	references: {
		title: 'Limits and measured data',
		lead: 'What the results are set against. A **limit** is one value of a block, drawn on the chart as a '
			+ 'dashed level line; **measured data** are points of one series, drawn over its line.',
		sections: [{
			heading: 'A limit',
			text: 'It is on every chart its block is on. The row says how high the results come, how much of the '
				+ 'limit that is and when they are over it. For a block with an index, the highest of its lines '
				+ 'is read and then all of them added up, which is what a limit on a dose from every nuclide is '
				+ 'about. With a probabilistic run on screen it also says how many realisations go over.',
		}, {
			heading: 'Measured data',
			list: [
				'One point a line: a time and a value. A third number is how far off the value may be, give or '
				+ 'take; a third and a fourth are its lowest and its highest. Either is drawn as a bar.',
				'Columns copied out of a spreadsheet can be pasted as they are, with a heading over them or '
				+ 'without. A comma between digits is a decimal mark.',
				'The model is read at each measured time, between two saved times where the run did not save that '
				+ 'one. **Save results at these times too** has the next run save them.',
			],
		}, {
			text: 'Times are in the time unit of the model and values in the unit of what they are of. No run reads '
				+ 'any of it, so nothing goes out of date. **Optimise** can take the measured points for its targets.',
		}],
		more: 'Limits and measured data',
	},
	'references-of': {
		title: 'What it is of',
		lead: 'A limit is on a block, with every index it has, or on one of its series; measured data are of one '
			+ 'series, since a point is set against one line.',
		sections: [{
			text: 'The search box narrows the list as you type, and matches any part of a name, its index or its '
				+ 'unit. What does not change with time is left out.',
		}],
		more: 'Limits and measured data',
	},
	endpoints: {
		title: 'Endpoints',
		lead: 'The blocks whose results a probabilistic run keeps, and a results file carries. Two trees: '
			+ 'the blocks the run produces that are **not kept**, and the **endpoints**, which are.',
		sections: [{
			text: 'A block brings every index of it. **Done** saves the list with the model, so the next run '
				+ 'starts where the last one left off; an imported model arrives with its own.',
		}, {
			text: 'Each tree has its own search and kind filter. What a search opens folds away again, and '
				+ 'clearing it brings back the tree as it was.',
		}],
		more: 'Choosing endpoints',
	},
	flows: {
		title: 'Where it goes',
		lead: 'One nuclide\u2019s account over the run on show, at the time the slider names.',
		sections: [{
			list: [
				'**The flow diagram** \u2014 the compartments in columns by the order the inventory reaches '
				+ 'them, what came in and grew in on the left, what left the model and decayed on the right, and '
				+ 'a band per route as wide as the amount it carried. A route back to a column already passed is '
				+ 'dashed.',
				'**Where it is** \u2014 what each compartment holds over the run, stacked, with what has left '
				+ 'and decayed on top.',
				'**Every route** \u2014 how much it carried, and its share of what there was.',
				'**Show** \u2014 a box per compartment, or per sub-system at a depth: an assessment read vault by vault.',
			],
		}, {
			text: 'Each route\u2019s rate is worked out at every output time by the run\u2019s own arithmetic and '
				+ 'added up between them by the trapezium rule. What no route accounts for is said, not spread '
				+ 'over the routes.',
		}],
		more: 'Where the inventory goes',
	},
	about: {
		title: 'This copy of Kompartment',
		lead: 'Which copy of the tool this is, what it runs on, whose work is in it, and how it is cited.',
		sections: [{
			list: [
				'**Build** — the date this copy was made, which is its version. It is written into the run log and into '
				+ 'every report.',
				'**Verified** — the last verification in this browser and by each engine, and whether it is of this '
				+ 'build. **Verify the installation** makes another.',
				'**Kept here** — what the tool keeps in this browser, on this computer.',
				'**Copy the details** — all of it as text, for whoever is asked about a fault. Nothing of the model '
				+ 'is in it but how large it is.',
			],
		}],
		more: 'Which copy this is',
	},

	verify: {
		title: 'Verify the installation',
		lead: 'Models whose answers are known without the tool, from a closed form or from the literature, solved here '
			+ 'and set against the exact values.',
		sections: [{
			list: [
				'**Solved by** — this browser, or an engine on this machine. Each is verified by itself, since each has '
				+ 'its own arithmetic and its own solvers.',
				'**Largest difference** — the line of the problem that has used up most of what it is let differ, and '
				+ 'by how much, as a share of the exact value.',
				'**Let differ** — how much it may be. It belongs to the problem and is the same everywhere.',
				'**Left out** — what an engine does not do, and leaves to the browser when it is chosen beside Run.',
			],
		}, {
			heading: 'A problem',
			text: 'Press one to see what happens in it, its closed form, where that is from and every value that was '
				+ 'compared. **Open as a model** opens it in the editor, with the exact values as points for the chart.',
		}, {
			heading: 'The record',
			text: '**Save the record** writes all of it as a Word document, a web page or LaTeX: what solved the '
				+ 'problems, on what, when, and what came of each. The last outcome is kept in this browser. It is out '
				+ 'of date once the tool or the browser is another version.',
		}],
		more: 'Verifying the installation',
	},

	'check-run': {
		title: 'Check the run',
		lead: 'The run on show solved again with both tolerances a hundred times tighter, and set against '
			+ 'itself state by state at its own output times.',
		sections: [{
			list: [
				'**Holds** — no state moved by 0.1 % of its size.',
				'**Nearly holds** — none moved by 1 %.',
				'**Does not hold** — what is read off its curves is out by about as much as the state '
				+ 'that moved most.',
			],
		}, {
			text: 'A state’s size is the most it reaches in either run, or the absolute tolerance over the '
				+ 'relative where that is more. **Run with the careful setting** writes the tighter tolerances '
				+ 'into the model, as one edit, and runs it.',
		}],
		more: 'Is the run resolved?',
	},
	optimise: {
		title: 'Optimise',
		lead: 'Solve for the parameter values that put chosen endpoints at chosen values, between bounds '
			+ 'you set.',
		sections: [{
			list: [
				'**What these should come to** — endpoints, where each is read, the value it should '
				+ 'have, how the miss is measured, and a weight. A time can be any time of the run: the '
				+ 'model is solved at it, whether results are saved then or not.',
				'**Add measured points…** — there where the model has measured data: every point the run '
				+ 'covers becomes an endpoint at its own time, compared as a factor where all of them are '
				+ 'above zero, and weighed by how far its bar reaches.',
				'**What may vary** — the parameters, each between two bounds.',
				'**Method** — how the search goes.',
			],
		}, {
			text: 'Under the answer, **how well each value is known**: its standard error and a range of about '
				+ '95 %, from the misfit left and how the endpoints move with each value there, and the '
				+ 'correlations between the values found. It needs more endpoints than values.',
		}, {
			text: 'Nothing in the model changes until you ask: the answer can be previewed on the chart first.',
		}],
		more: 'Solving for the inputs',
	},
	'optimise-add': {
		title: 'Add to the list',
		lead: 'Tick the rows to add to the calibration: the endpoints it should match, or the parameters it '
			+ 'may vary. What is on the list already is not offered.',
		sections: [{
			list: [
				'The search box narrows the list as you type. **any kind** and **anywhere** filter it by kind '
				+ 'of block and by sub-system, where there is more than one of either.',
				'**All shown** and **None** tick and untick everything the search and the filters leave — '
				+ 'every far-field path in one go, say.',
				'At most 300 rows are listed at once. The line under the list says how many are ticked, and '
				+ 'when there are more matches than it shows.',
			],
		}, {
			text: '**Add** puts the ticked rows on the list, where their settings are then yours to change: a '
				+ 'parameter starts between a tenth and ten times the value it holds, or a span either side '
				+ 'of it where it is not positive.',
		}],
		more: 'Solving for the inputs',
	},
	query: {
		title: 'Ask the model',
		lead: 'The questions that come up on a model somebody else built: what uses a block, what it needs, '
			+ 'what nothing reads, which blocks are only data, which carry a distribution.',
		sections: [{
			text: 'The answer is pinned over the tree of blocks until its × is pressed, and can be '
				+ 'searched and filtered like the tree itself.',
		}],
		more: 'Asking the model about itself',
	},
	'distribution-editor': {
		title: 'Distribution',
		lead: 'What a probabilistic run draws this parameter from. A deterministic run uses the value; this '
			+ 'is what a probabilistic one samples.',
		sections: [{
			list: [
				'**Shape** — uniform, triangular, normal, their log forms, a log-normal given three ways, or '
				+ 'a list of **Values** taken one per realisation.',
				'**Kept** — where a list of values is: in the model, written out, or in the model’s data file, '
				+ 'as a dataset of an HDF5 file — a row of a matrix, or part of one — which the model names '
				+ 'instead of holding the numbers. The first list taken from a file makes it the model’s data '
				+ 'file.',
				'**Truncation** — cut the curve at values, or at percentiles of itself. The two ends name a '
				+ 'range whichever is the larger.',
			],
		}, {
			text: [
				'The curve is drawn as you type, and a distribution that cannot be sampled says why.',
				'The dashed line is the value a deterministic run uses, where it falls inside the curve; '
				+ 'outside it, a note under the chart says so. A log axis has a labelled tick per decade '
				+ 'and unlabelled ones between.',
			],
		}],
		more: 'A distribution on a parameter',
	},
	nuclides: {
		title: 'Choose nuclides from ICRP 107',
		lead: 'Add radionuclides to the model from the 1,252 of ICRP Publication 107, with their '
			+ 'half-lives and the decay chains that join them.',
		sections: [{
			text: [
				'Elements down the left and their isotopes beside them; the search takes a name, a symbol, or '
				+ 'an element in words.',
				'Tick a nuclide and the band underneath says what the model would contain, and which '
				+ 'short-lived members of its chain it passes through rather than modelling.',
			],
		}],
		more: 'Choosing nuclides from ICRP 107',
	},
	shape: {
		title: 'Shape',
		lead: 'A shape drawn on the canvas behind the model, and how it looks: its figure, fill, line, '
			+ 'text, size and alignment.',
		sections: [{
			text: 'Every change applies at once \u2014 the shape is behind the dialog, and the point of '
				+ 'changing its colour is to see it. Shapes are drawing, not model: they change no number.',
		}],
		more: 'Shapes on the canvas',
	},
	'shape-picker': {
		title: 'Add a shape',
		lead: 'A figure to draw on the canvas behind the blocks — ground, water, a tree, a building, an '
			+ 'arrow, a note — so that the diagram reads as the place it models.',
		sections: [{
			list: [
				'Every figure is shown as the canvas will draw it, in six groups: basic, arrows, landscape, '
				+ 'living, built and notes. The search box takes a name or a group.',
				'Click one to add it where the menu was opened. Double-click it on the canvas afterwards for '
				+ 'its settings: fill, line, text, size.',
			],
		}, {
			text: 'Shapes are drawing, not model: they are saved with the model, and nothing in it reads them.',
		}],
		more: 'Shapes on the canvas',
	},
	'data-import': {
		title: 'Import data',
		lead: 'Values from a spreadsheet or an HDF5 file, read onto this model’s parameters and lookup '
			+ 'tables by their IDs.',
		sections: [{
			text: 'It says what it would change before it changes anything, and what it could not place.',
		}, {
			list: [
				'**The list** holds only the ids that would change something, each with what the model has '
					+ 'now and what the file would put there — a list of values by how many of them change.',
				'**Left out** are the ids the model already holds as the file does: counted, not listed.',
				'**Match nothing** — ids no block in the model answers to, listed at the end and left '
					+ 'alone unless **Create what is missing** is ticked.',
			],
		}],
		more: 'Handing the data over',
	},
	'import-blocks': {
		title: 'Import blocks',
		lead: 'Blocks from another model file, brought into this one: what the file holds on the left, and '
			+ 'on the right what taking it would mean — worked out before anything is taken.',
		sections: [{
			heading: 'On the left',
			text: 'Tick blocks, or a whole sub-system at once; shift-click ticks a run of them. The search takes '
				+ 'a name or a pattern such as `*_out`; while it or a chip narrows the tree, everything holding a '
				+ 'match is open, an arrow folds a sub-system away until the search finds something new in it, '
				+ 'and clearing the search brings back the tree as it was. A row marked as coming anyway is one '
				+ 'that what you ticked reads, or one that joins two blocks that are coming.',
		}, {
			heading: 'On the right',
			list: [
				'**Coming across** — how many blocks, and with **Bring what they need** on, the parameters, '
					+ 'expressions and compartments their equations refer to, and the two blocks a transfer that '
					+ 'is ticked joins. One between two blocks that are coming comes with them.',
				'**Index lists** — each dimension the blocks have that this model lacks or holds differently: '
					+ 'add it, use one of this model’s instead, or drop it. Choices, not warnings.',
				'**Radionuclides** — the nuclides that would be added. Where the two models disagree on a '
					+ 'half-life, this model keeps its own.',
				'**Names already used** — a name taken where a block lands gets a number, as a paste does.',
				'**Afterwards** — whether the model will still build, found by making the import on a copy.',
			],
		}, {
			text: '**Into** says where the blocks land: wherever they were in the file, the top level, or a '
				+ 'sub-system. Nothing is written to this model until **Import** is pressed; **Another file…** '
				+ 'reads a different one.',
		}],
		more: 'Importing blocks from another model',
	},
	'import-chooser': {
		title: 'What to do with this file',
		lead: 'What the file holds, read first, and what can be done with each part of it.',
		sections: [{
			text: 'The extension does not say whether a file is a model, a run or a table of values, so it '
				+ 'is read before anything is asked.',
		}],
		more: 'Importing blocks from another model',
	},
	'data-file': {
		title: 'The model’s data file',
		lead: 'This model keeps its lists of values in an HDF5 file beside it, and names it. The page needs '
			+ 'that file to run the model, to show a list and to save the model with its lists inside it.',
		sections: [{
			text: 'The file is checked before it is used: its SHA-256 against the one the model names, where it '
				+ 'names one, and every list the model links against what the file holds.',
		}, {
			text: 'Opened without it, the model is all there apart from its lists, and every run says which file '
				+ 'to give it: drop it onto the page, or choose it with **Import…**.',
		}, {
			text: 'The **Model** section names the file and offers two things: **Choose…** gives the model its '
				+ 'file, or another that holds every one of its lists where the model says they are, which the '
				+ 'model then names instead; **Write them into the model** reads every list into the model, '
				+ 'which then needs no file. Both are an edit, which undo takes back.',
		}],
		more: 'A sample kept in a data file beside the model',
	},
	'version-report': {
		title: 'Version report',
		lead: 'Every block, list, nuclide and setting that differs between this model and another version '
			+ 'of it.',
		sections: [{
			text: 'A value per index is known by its index, a point of a table by its x and a number of a '
				+ 'distribution by its name: `entries[Cs-137].value: 100 → 200`. A comment and a review are '
				+ 'counted. Where a block is drawn, and when the file was saved, is left out.',
		}],
		more: 'Version report',
	},
	'run-log': {
		title: 'Run log',
		lead: 'What the run was, in words that survive it: the settings, the solver’s account of the '
			+ 'run, what was held at zero, and the probabilistic run if one stands.',
		sections: [{ text: 'Kept with a saved result, so an archive says what it is without this page.' }],
		more: 'The run log',
	},
	'fault-report': {
		title: 'A fault in the tool',
		lead: 'What the tool can say about a mistake of its own: what the browser reported and where in '
			+ 'the program, which version this is, what browser and machine it runs on, and the last few '
			+ 'things pressed.',
		sections: [{
			text: 'The model is not in it, only how many blocks it has and how large its file is. A message '
				+ 'from the browser can name a block, so read it through before it goes to somebody else.',
		}, {
			text: 'Nothing is sent from here. **Copy** puts it on the clipboard and **Save as text…** in a '
				+ 'file; what was being done just before is the one thing worth adding to it.',
		}],
		more: 'When the tool itself goes wrong',
	},
	'app-link': {
		title: 'Share as a link',
		lead: 'The model and its app in one address. Opening the link opens the model, and it can open '
			+ 'straight into the app.',
		sections: [{
			text: 'The whole model is in the link, compressed, after the #. A browser never sends that part '
				+ 'to a server, so the link needs nothing stored anywhere. It also means anybody who has '
				+ 'the link has the model.',
		}, {
			text: 'The link is the model as it is now. Anything changed later is not in it, so make a new '
				+ 'link then. A long link works when pasted whole, but some mail and chat programs break '
				+ 'one of more than a few thousand characters. For a model too large for a link, send the '
				+ 'file.',
		}],
		more: 'Handing an app to someone',
	},
	'scene-table': {
		title: 'A scene as a table',
		lead: 'The shapes of the scene as rows of text, a column a setting, with a tab between two: what a '
			+ 'spreadsheet takes pasted and gives back copied.',
		sections: [{
			list: [
				'**Copy** it into a spreadsheet, change it there — or make the rows there from a drawing’s '
				+ 'coordinates — and paste it back. **Use these shapes** makes the scene’s shapes the rows.',
				'`form` is `box`, `cylinder`, `ring` or `outline`. `x`, `y` and `z` are its place: east, north '
				+ 'and up, in metres.',
				'A box takes `dx`, `dy` and `dz`. A cylinder and a ring take `radius` and `height`, a ring its '
				+ '`inner` radius too, and `axis` at `x` or `y` lays either down. An outline takes `height` and '
				+ '`points`: its corners from its place, as `0 0; 10 0; 10 5`.',
				'`shows` names what it shows: `Waste [Package=p1]; Backfill`.',
				'The columns can come in any order, and one left out is as a new shape has it. A decimal comma is read.',
			],
		}, {
			text: 'A row that cannot be read is named with what is wrong with it, and nothing is changed until '
				+ 'every row can.',
		}],
		more: 'A scene as a table',
	},
};

/**
 * The `info` option for `openModal`: `{key, topic}`.
 *
 * @param {string} id  a key of the table above
 * @returns {{key: string, topic: () => object}|null}
 */
export function dialogInfo(id) {
	const t = TOPICS[id];
	if (!t) return null;
	return { key: `dialog:${id}`, topic: () => ({ kicker: KICKER, ...t }) };
}

/** Every dialog with a topic, for the tests. */
export const DIALOG_TOPICS = Object.keys(TOPICS);
