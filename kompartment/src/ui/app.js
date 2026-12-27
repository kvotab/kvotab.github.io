/**
 * Application shell.
 *
 * The tabs, each a view over one model:
 *
 *   Build            graphical editor -- drag compartments, draw transfers
 *   Matrix           the from/to transfer grid
 *   Index lists      the model's dimensions, and what the radionuclides decay into
 *   Inputs           every number the model is given, in one table
 *   Chart            results over time
 *   Table            the same numbers, for reading and copying
 *   App designer     a page of controls and results laid out on the model
 *   JSON             the project file itself
 *   Generated code   the derivative function generated from the equations
 *
 * and Help, which is no view of the model and sits apart from them.
 *
 * The graph, the matrix, the inspector and the JSON tab all edit the same plain
 * object; `state.raw` is the single source of truth and every view re-reads it.
 * Simulations run in a Worker so editing stays responsive.
 */

import { Project, DEFAULT_SIMULATION } from '../domain/project.js';
import * as ed from '../domain/edit.js';
import {
	MOST_LINES,
	DEFAULT_SERIES,
	fmtValue,
	filterOutputs,
	filterGroups,
	SERIES_DASHES,
	lineLook,
	paintSwatch,
	pointSwatch,
} from './chart.js';
import { ChartStack } from './chartstack.js';
import {
	planChart, indexOrder, largestLines, peakOf, describeBlock, panelRefs,
} from './chartplan.js';
import { readNumber, readNumberList, readNamesOrNumbers } from './readnum.js';
import { undeclaredCorners, switchTimesText, setSwitchTimes } from '../domain/corners.js';
import { followBeside } from '../domain/mentions.js';
import { sameUnit } from '../domain/unitcheck.js';
import { outputsFirst } from '../domain/outputs.js';
import { peaksOf, peakRoots } from '../domain/peaks.js';
import { readReferences, referencesOf, seriesOf } from '../domain/references.js';
import { declaredSwitchTimes } from '../domain/switchtimes.js';
import {
	AXIS_PREFIXES, prefixExponent, shiftDecimal, unitWithPrefix, unitsWithPrefix,
} from './prefix.js';
import {
	valuesAt, peakRow, cellValue, pivotChoices, pivotCells, toTSV, rowsAsCSV, sortedRows, nextSort,
} from './tableviews.js';
import { COPY, PICTURE_KINDS, copyItem, fileName } from './picture.js';
// The one rule CSV has, from the module both writers share. Statically, and
// four lines: the runner it used to live in is loaded on demand -- only the
// SciPy solvers need it here -- so reaching for it at export time found
// nothing, and every CSV export threw at the header line.
import { csvCell } from '../io/csv.js';
import { setupFrom, sweepInputs } from '../domain/sweep.js';
import { GraphEditor } from './graph.js';
import {
	renderInspector,
} from './inspector.js';
import { setDataFileAccess } from './pdfeditor.js';
import { section as part, asRead, choiceList, el, plural, svg, frameOf, framed, frontWindow, tieLabels, toolsRoom, visibleBox, sizeText } from './parts.js';
import { blockIcon, sampleMark, popIcon } from './icons.js';
import { openMenu, closeMenu, menuIsOpen, menuButton } from './menu.js';
import { openModal, refreshModal, closeAllModals, makeWay, modalIsOpen, pageIsHeld } from './modal.js';
import { askFor, askName, askYes } from './ask.js';
import { openProbabilisticDialog, openReplayDialog, openBandsDialog, bandPairs } from './probdialog.js';
import { openSensitivityDialog } from './sensdialog.js';
import { openDistributionDialog } from './distdialog.js';
import { openCategoriesDialog } from './catdialog.js';
import { openTornadoSetup, openTornadoResult, tornadoEnds } from './tornadodialog.js';
import { openGsaSetup, openGsaResult } from './gsadialog.js';
import { openSweepSetup, openSweepResult } from './sweepdialog.js';
import { categoriesOf, sayTimes } from '../domain/categories.js';
import { implicitInputs } from '../domain/uncertainty.js';
import { undrawable } from '../domain/sample.js';
import { runLogLines, probabilisticLogLines, runLogText, scenarioLogLines, inSeconds } from '../domain/runlog.js';
import { compareModels, reportLines, summary as versionSummary } from '../domain/versions.js';
import { describeAudit } from '../domain/massbalance.js';
import { fixFor, applyNameFix, equationAt } from '../domain/suggest.js';
import { openLocalSensitivityPicker, openLocalSensitivityResult } from './localsensdialog.js';
import { openShapeSettings } from './shapedialog.js';
import { renderJacobianView, showCheckProgress } from './jacobianview.js';
import { openHandoff, handoffName } from './handoff.js';
import * as autosave from './autosave.js';
import * as aside from './aside.js';
import * as shared from './clipboard.js';
import {
	writesBack, stampOf, stampNow, movedOn, NOT_KNOWN, mayRead, mayWrite, turnAt, chooseFile, oneFileDialog, droppedFolders,
	droppedHandles,
} from './filehandles.js';
import { aboutOf, faultOf, isProgramFault, saidOfRun, sizeOf } from './faults.js';
import { checkShape, ModelShapeError, namelessBlocks } from '../domain/modelshape.js';
import { faultStrip } from './faultstrip.js';
import { workersFor } from '../worker/prob-pool.js';
import { SPLIT_MODES } from '../sim/split.js';
import {
	splitTimes, keepSplitTimes, divisions, keepDivision,
} from './splittimes.js';
import { chosenCores, chooseCores, poolNote, machineCores, coresText } from './cores.js';
import {
	scenariosToRun, otherScenarios, scenarioModel, scenarioLabel, runsAtOnce, withScenarios,
} from './scenarios.js';
import { openQueryDialog } from './querydialog.js';
import * as dt from '../domain/datatable.js';
import { openDataImport } from './dataimport.js';
import { openSaveDialog } from './savedialog.js';
import { exportReportNodes } from './ecoreport.js';
import { openImportChooser } from './importchooser.js';
import { openOptimiseDialog } from './optdialog.js';
import { openCheckRunDialog } from './checkdialog.js';
import { thisMachine } from './thismachine.js';
import { openFlowsDialog } from './flowsdialog.js';
import { flowAccount, heldAndCarried } from '../sim/flows.js';
import { meanOf, quantiles } from '../sim/spread.js';
import { chainProfile } from '../sim/profiles.js';
import { sceneFlows } from '../sim/sceneflows.js';
import { HoldingsBar } from './holdingsbar.js';
import { readHoldings, rampOf, scaleKind } from './holdings.js';
import { tokensOf } from './canvasparts.js';
import { tightenTolerances } from '../sim/checkrun.js';
import { checkOnEngine } from '../sim/enginecheck.js';
import { engineFetch, tokenNow } from '../sim/engineserver.js';
import {
	describeDataset, describeSampleMeta, sampleBytes, datasetBuffers, failedText, MOST_SAMPLE_BYTES, readDataset,
	readHere, META as DATASET_META,
} from '../io/dataset.js';
import { blocksOf, indicesFor } from './endpoints.js';
import {
	writeDataWorkbook, readDataWorkbook, writeDataHDF5, readDataHDF5,
} from '../io/datafile.js';
// What a histogram may be asked for, so the box that asks and the function
// that answers cannot disagree about it.
import { HIST_BINS } from '../domain/distribution.js';
import * as qa from '../domain/qa.js';
import * as Q from '../domain/queries.js';
import { availabilityProblems } from '../domain/availability.js';
import { parameterSlots, slotLabel } from '../sim/localsens.js';
import { buildSystem } from '../sim/builder.js';
// What a run *would* report, from the layout alone -- so the endpoint picker
// can offer its list before the model has been run.
import { outputsOf } from '../sim/runner.js';
import { unpackPayload } from '../sim/byblock.js';
import {
	samplingPlan, slotName, groupOf, engineLimits, MOST_BYTES, MOST_BYTES_ASKED,
} from '../sim/probabilistic.js';
import { renderMatrix, markSelection, paintHoldings } from './matrix.js';
import { UndoStack, broughtBack, apply as applyDiff, diff as diffText, merge as mergeText } from './undo.js';
import { renderBlockTree, markTreeSelection, markTreeSystem, treeTools, resetFolds, draggedNames, peakKey } from './tree.js';
// An app on the model: the page of controls and results the App designer
// lays out, and the same page running on its own. See ../domain/apps.js.
import * as apps from '../domain/apps.js';
import * as appIn from '../domain/appinputs.js';
import {
	renderAppDesigner, refreshAppDesigner, resetDesigner, designerPage, carriesPictures,
} from './appdesigner.js';
import {
	renderAppRun, refreshAppRun, paintAppRunStatus, redrawAppRun, resetAppRun, closeAppRun,
} from './apprun.js';
import {
	encodeModel, decodeModel, linkFor, linkAdvice, modelInHash,
} from '../io/applink.js';
import { infoButton, refreshInfo, setInfoLinks, closeInfo, showInfo } from './infopanel.js';
import { analysesNow, analysesMenu } from './analyses.js';
import { named, fromMenu, inOrder, usedNow, onMac, keysAs, TABS, SETTING_WORDS, BLOCK_WORDS } from './commands.js';
import { openCommandBox, glass } from './commandbox.js';
import { openStart } from './startdialog.js';
import { recentFiles } from './recent.js';
import { renderSteps, stepNow } from './firststeps.js';
import {
	enterTakes, focusKey, handsAreBusy, isShown, keepInSight, keepKeyboard, keyboardBack, lastAct, lendKeyboard, nobodyHasIt, partOf,
	refocus, takeTyped, toItsPlace, watchHands,
} from './keyboard.js';
import { lifeOf, stillUnread } from './notices.js';
import { landAnswers, landDrags, landPresses, landTabs } from './presses.js';
import { watchCompact, isCompact, drawerCovers, keepScale, aboveKeyboard, slide, slideTo } from './compact.js';
import { longPresses, menuPress, menuPressed } from './touch.js';
import { simTopic, fmtSetting } from './siminfo.js';
import { panelTopic } from './panelinfo.js';
import { wireJsonEditor, jsonErrorAt, lineColumn } from './jsoneditor.js';
import { parsePointsText } from './lookup-editor.js';
import { storedText, storeText, storedChoice, storeChoice } from './browserstore.js';
import { nestBlocks, unnestBlocks, isArranged, duplicateBlockKeys } from '../domain/nested.js';
import { blockTopic } from './blockinfo.js';
import { headingId } from './markdown.js';
import { renderInfo } from './info.js';
import { renderHelp, goToHelp, helpSections, searchHelp, setBuildStamp } from './help.js';
import { renderHistograms, MOST_PANELS } from './histview.js';
import { renderScatter } from './scatterview.js';
// A block's title carries its symbol, which is elements rather than text.
import { symbolNodes } from './symbol.js';
import { attachCompletion, searchLook, completionIsOpen } from './complete.js';
import { renderIndexLists, selectIndexList } from './indexlists.js';
import { forgetInputs, renderInputs } from './inputstable.js';
import { fmtTime, describeValuesGone } from './summary.js';
import { modelChanges } from '../domain/changes.js';
import { fillStartValues } from './startvalue.js';
import { baseName, parentOf, isWithin } from '../domain/systems.js';
import {
	linksOf, listsOf, isLink, listSources, dataFileName, dataFileOf,
} from '../domain/datalinks.js';
import {
	SOLVER_IDS,
	DEFAULT_SOLVER,
	solverLabel,
	SOLVER_OPTION_INFO,
	solverOptions,
	solverIgnores,
	solverIsRemote,
	solverDefault,
	describeMethodSteps,
} from '../ode/solvers.js';
import { dialogInfo } from './dialoginfo.js';
import * as sitechrome from './sitechrome.js';

/**
 * Bumped whenever the app changes. Shown at the foot of the Help tab so that a
 * stale cached copy can be spotted -- browsers hold on to JavaScript modules,
 * and a Worker keeps its own module cache on top of the page's, which has
 * caused more than one "the code says otherwise" puzzle. Serve with serve.py,
 * which disables caching.
 */
const BUILD = '2026-12-27';

const EXAMPLES = [
	{ file: 'four-compartment.json', title: 'Four-compartment test model' },
	{ file: 'decay-chain.json', title: 'Neptunium series ingrowth' },
	{ file: 'biosphere.json', title: 'Repository to well' },
	{ file: 'landscape.json', title: 'Landscape objects (2-D)' },
	{ file: 'lookup-driver.json', title: 'A time-dependent driver' },
	{ file: 'post-processing.json', title: 'Dose from a released inventory' },
	{ file: 'recorders.json', title: 'Peak dose and when it happened' },
	{ file: 'scenarios.json', title: 'Three climate scenarios' },
	{ file: 'farfield.json', title: 'Fractured rock: a far-field path' },
	{ file: 'waste-packages.json', title: 'Canisters failing: a source term with barriers' },
	// The problems solvers are tested on, from the numerical literature: the
	// linear test equation, oscillators stiff and not, populations, enzyme and
	// stiff chemical kinetics, chaos, and two right-hand sides that jump. Each
	// says in its description what it tests and what to try.
	...[
		['exponential-decay.json', 'Exponential decay'],
		['harmonic-oscillator.json', 'A mass on a spring'],
		['van-der-pol.json', 'Van der Pol oscillator'],
		['van-der-pol-stiff.json', 'Van der Pol oscillator, stiff (μ = 1000)'],
		['lotka-volterra.json', 'Lotka–Volterra predator and prey'],
		['sir-epidemic.json', 'SIR epidemic'],
		['michaelis-menten.json', 'Michaelis–Menten enzyme kinetics'],
		['brusselator.json', 'Brusselator chemical oscillator'],
		['oregonator.json', 'Oregonator: a stiff chemical oscillator'],
		['robertson.json', 'Robertson’s stiff chemical kinetics'],
		['lorenz.json', 'Lorenz attractor'],
		['bouncing-ball.json', 'Bouncing ball'],
		['thermostat.json', 'A thermostat switching a heater'],
	].map(([file, title]) => ({ file, title, group: 'ODE test problems' })),
];

/**
 * What **New** starts from: the simulation settings and nothing else.
 *
 * Empty rather than a worked example. It used to open on two compartments, a
 * transfer and a rate, which is a model somebody else wrote: whatever you meant
 * to build, the first thing to do with it was delete it, and renaming `A` and
 * `B` into what you actually wanted is slower than adding two boxes. The
 * examples in the picker beside the button are where a worked model belongs.
 *
 * The settings stay, because they are not a model -- a run has to start
 * somewhere and end somewhere, and 0 to 1000 years on a log grid is the shape
 * of nearly every assessment this tool is for. Everything else is a canvas.
 */
const BLANK = {
	name: 'New model',
	description: '',
	// The model defaults, with the one thing a blank model wants different:
	// a thousand years rather than a hundred thousand. The tolerances, the
	// solver and the grid are not repeated here -- they were, and changing
	// them in `DEFAULT_SIMULATION` then changed them for every model *except*
	// a new one, which is the one place somebody would look.
	simulation: { ...DEFAULT_SIMULATION, end_time: 1000 },
	parameters: [],
	compartments: [],
	transfers: [],
	expressions: [],
	inflows: [],
};

/** A new model, dated now: the one time its making is known for certain. */
function blankModel() {
	return ed.stampCreated(structuredClone(BLANK));
}

/**
 * The two side panels: the left one that edits values, and the right-hand
 * rail. Each has a width, a floor, and a chevron that folds it away.
 *
 * `def` is what it opens at and what double-clicking the grip restores --
 * which is the width each panel had when it was fixed. `fold` and `unfold` are
 * the two directions the chevron points: towards the wall it folds against,
 * and back towards the middle it comes out into.
 */
const PANES = {
	// One, now. The right panel held the tree of the model and the reading
	// view of what was selected; both are in this one, below the simulation
	// settings, so a model's blocks are in one place rather than two. Wider by
	// default than it was, because it now carries what that panel carried.
	left: {
		panel: '#sidebar', width: '--left-w', name: 'left panel',
		def: 330, min: 220, fold: '\u2039', unfold: '\u203a',
	},
};

/**
 * What each simulation setting is called.
 *
 * One place, because two things name them: the field's own label, and the
 * problems strip when one of them is wrong. The strip used to print the key --
 * `output_points` beside a sentence of prose -- which is the model's spelling
 * rather than the reader's.
 */
const SIM_LABELS = {
	scenario: 'Scenario',
	// `Start` and `End` rather than `Start time`: the unit sits beside them as
	// a suffix, and in a 90px column the word `time` twice is the section's
	// own title repeated.
	start_time: 'Start',
	end_time: 'End',
	output_points: 'Output points',
	spacing: 'Time spacing',
	time_unit: 'Time unit',
	solver: 'Solver',
	rtol: 'Rel. tolerance',
	abstol: 'Abs. tolerance',
	// `... enabled`, where a compartment's own switch is just `cannot go
	// negative`: this is the one above them, and the row is a wide one with
	// the space to say which it is.
	non_negative: 'Cannot go negative enabled',
	mass_balance: 'Mass balance',
	split: 'Split into parts',
	switch_times: 'Switch times',
	min_change_time: 'Rates every',
};

// ...and the solver's own settings, from the one table that says what they
// are. Written in here rather than repeated: `numField` and its two siblings
// look a label up by key, and a second copy of these would be a second place
// for them to go stale. See SOLVER_OPTION_INFO in ../ode/solvers.js.
for (const [key, info] of Object.entries(SOLVER_OPTION_INFO)) SIM_LABELS[key] = info.short ?? info.label;

/**
 * The settings that change how the model is *solved* and nothing about it.
 *
 * An edit to one of these cannot move a block, a name, a value, a unit or a
 * dimension, so the diagram, the matrix and the tree of every block in the
 * model are already showing the right thing and do not need building again.
 * On a model of 1,350 blocks that is most of what such an edit cost.
 *
 * Deliberately short. `time_unit` is a simulation setting that re-derives
 * every flux unit in the model; `scenario` changes which value each indexed
 * block reads; the span moves the saved-times warnings. Those are edits to
 * what is shown, whatever panel they are typed into, and they take the full
 * path like any other.
 */
const SOLVE_ONLY_SETTINGS = new Set(['solver', 'rtol', 'abstol', 'non_negative', 'split', 'min_change_time']);

/**
 * Where a problem that is not about a block sends you.
 *
 * A block's name is its own way in: click it and the diagram selects it. The
 * model has settings that are not blocks and can still be wrong -- the output
 * grid is the one that has warnings today -- and a row about one of those has
 * an editor to open rather than a name to select. `modelWarnings` names the
 * key; this says what it opens.
 */
const GOTO = {
	'saved-times': () => openSavedTimes(),
	peaks: (name) => openPeaks(name),
	references: (name) => openReferences(name),
	'half-lives': () => openIndexLists(ed.nuclideList(state.raw)?.name ?? null),
	setting: (key) => goToSetting(key),
	'switch-times': () => {
		revealPane('left');
		openSection('simulation');
		const box = $('#sb-top [data-sim="switch_times"]');
		box?.scrollIntoView({ block: 'nearest' });
		box?.focus();
	},
};

/**
 * What the middle keeps, whatever the panels are doing.
 *
 * Both panels can be dragged and both can be folded away, so between them they
 * could otherwise squeeze the diagram to nothing -- and a panel is dragged by
 * a grip that would then be sitting on top of the other one.
 */
const MIDDLE_MIN = 360;

const state = {
	raw: null,
	// The data file the model keeps its lists of values in, where it keeps them
	// in one and the page holds it: `{name, named, sha256, file, bytes, io}`
	// (see `heldDataFile`), or null. See ../domain/datalinks.js.
	dataFile: null,
	// The one it held before the model was given another (`chooseModelDataFile`),
	// for undo and redo to find again: see `timeTravel`. Let go with the model.
	dataFileAside: null,
	project: null,
	results: null,
	// The first model, step by step, while somebody is being shown: whether the
	// chart of a run has been looked at, and whether it was done to the end. See
	// `renderFirstSteps`.
	steps: null,
	// The runs beside this one -- an assessment's, kept from the screen, or
	// opened from a file -- and which of them is shown: `{ runs, shown, drawn }`,
	// or null, `drawn` saying whether the views hold it on its own. See
	// `shownBeside` and `storedView`.
	stored: null,
	selection: null,
	// Everything selected on the diagram. `selection` is the one of them the
	// inspector shows; several can be moved or deleted together.
	picked: [],
	selected: [],
	running: false,
	runId: 0,
	// The selected scenario's own run is in flight. `running` covers the
	// whole of what Run started, which with scenarios beside it lasts until
	// the slowest of them is in; this is the one part of it the worker in
	// `ensureWorker` is doing.
	primaryBusy: false,
	// The scenarios chosen to run beside the selected one, by name, and their
	// runs -- name -> entry, see `startScenario`. Page state rather than the
	// model's: which futures are compared changes no number of any of them,
	// so it is not written into the file. `hiddenScenarios` are the ones whose
	// lines the chart's legend has switched off.
	scenarioChoice: [],
	scenarioRuns: new Map(),
	hiddenScenarios: new Set(),
	// How far the selected scenario's run has got, and its clock, as
	// `setProgress` last read them; `paintProgress` combines it with the
	// scenarios beside it.
	primaryFraction: 0,
	primaryAt: null,
	// How many cores the sampled run going now is on, from the worker's
	// `pool` message: `{workers, asked, why}`, or null. See ./cores.js.
	pool: null,
	dirty: false,
	// Off until it is asked for. It is the switch that makes a keystroke start
	// a solve, and on an imported assessment of fifty thousand states that is
	// a page that goes away for half a minute every time a digit is typed --
	// paid by everyone who opens one, to save a click for the people editing a
	// small model. The checkbox is beside Run and says what it does; the
	// chart, with no results, says the switch is off and offers the button.
	// `index.html` must agree: the state and the box are read independently.
	autoRun: false,
	// The last tornado, under its own run id like the probabilistic result.
	tornado: null,
	tornadoRev: null,
	// What it was drawn by: see `drawnBy`.
	tornadoDrawn: null,
	// And the last global sensitivity design, the same way.
	gsa: null,
	gsaRev: null,
	// And the last parameter sweep, the same way: what was asked for in its
	// window, for the next time it opens; and the parameters' values as the
	// model had them then, which a factor is a factor of.
	sweep: null,
	sweepRev: null,
	// The last sensitivities, dy/dp, and the revision they were worked out for.
	dydp: null,
	dydpRev: null,
	sweepSetup: null,
	sweepVariables: null,
	distFor: null,
	// The output times of the run in progress, and how many of them it has
	// reached: what the progress bar counts. See `setProgress`.
	grid: null,
	gridAt: 0,
	// The model's warnings, worked out once per scan and read twice -- by the
	// marks and by the strip. `modelWarnings` walks every equation in the
	// model and checks its units, which on a landscape model is most of a
	// second, and it was being done twice on every keystroke.
	warnings: [],
	// Whether the strip is showing everything it has rather than the first
	// few. Session state, not the model's: it is about what is being read
	// right now, and a model saved mid-read should not carry it.
	problemsExpanded: false,
	// How long the last solve took, and which solver took that long. The
	// timing decides whether re-running on every edit would get in the way,
	// and it is a fact about one solver on one model: SciPy's are two to
	// twenty times slower than the ones here, so a measurement taken under
	// one of them says nothing about dp45 and must not be inherited by it.
	lastSolveMs: 0,
	lastSolveSolver: null,
	tab: 'build',
	// Which left-panel sections are open. Defaults in SECTION_OPEN.
	sbSections: {},
	// The block-list filter. Not part of the project: it is a way of looking
	// at a model, not a fact about it, and it should not turn up in a diff.
	//
	// `only` is the answer to a structured question -- what reads this, what
	// nothing reads -- pinned over the list. It narrows rather than replaces,
	// so the name box and the kind chips still work on top of it. `onlyLabel`
	// is what to call it on screen, since a set of names is not self-describing.
	// `sample` is the Probabilistic chip: only what the sample on screen holds,
	// on top of the rest, and nothing at all while there is no sample.
	// `names` is what the blocks of the answer are called by now, where they
	// have been renamed since: see `followPicks`.
	search: { query: '', kinds: new Set(), only: null, onlyLabel: '', names: new Map(), sample: false },
	// Where the Information view has been, so following a reference can be
	// undone. Every selection is recorded, wherever it came from, which is
	// what a navigation history does.
	trail: { seen: [], at: -1, moving: false },
	// The block whose full settings dialog is open, if any. Tracked because
	// renaming a block inside the dialog changes the name the dialog is about.
	settingsFor: null,
	// The block tree: which sub-systems are open, and whether the blocks of
	// each are filed under a heading per kind. The top level starts open, so
	// a model that has just been opened shows its sub-systems and not a wall
	// of blocks. `endpoints` is the star beside Collapse: beside the Chart
	// and the Table, only the endpoints and the sub-systems they are in.
	tree: { open: new Set(['']), group: false, endpoints: false },
	// Which sub-systems and groups are open on the transfer grid, by path and
	// by group id. Closed by default: the point of folding one is the
	// overview, and a model with two hundred sub-systems opened flat is the
	// thing this replaces. The view's, never the model's, so it is not saved
	// and changing it marks nothing stale.
	matrixOpen: new Set(),
	// The same idea for the chart's series picker: a name pattern, the kinds
	// of output, one set of allowed indices per index list, and the same
	// Probabilistic chip the tree has.
	pick: { query: '', kinds: new Set(), indices: new Map(), sample: false },
	// How the Chart tab draws what is picked (see ./chartplan.js): a panel
	// per block, or the blocks in one chart; for a block with more than one
	// index list, which one the lines run over and what is done with the
	// others; the total of each block; what the legend says; how many lines
	// at most; and the window the axes were set to, if they were. Page state,
	// like the rest of how a run is being read. A saved view keeps it with
	// the model when that is wanted.
	chartOpts: {
		layout: 'panels',
		split: new Map(),
		total: true,
		peaks: false,
		inView: true,
		largest: 0,
		// Whether the model's limits and measured data are drawn over the
		// lines (../domain/references.js).
		refs: true,
		fixed: null,
		// The old picker -- every series as a chip -- folded away under
		// *Find lines…*, for the search across blocks it is still the
		// quickest way to make.
		find: false,
		// The saved view and the axis preset last put on the chart, while
		// nothing has moved it since.
		view: null,
		lastView: null,
		preset: null,
	},
	// The Table's shape: a run over time, a row of numbers per series, or one
	// index list down the side and another across. And the times the first
	// two read the curves at, as typed: a box that is redrawn from the number
	// it parsed loses the comma somebody is in the middle of typing.
	tableLayout: 'time',
	tableTimes: '',
	pivot: { rows: null, cols: null, value: 'peak', at: '' },
	// The column the peaks table and the pivot are in the order of, and which
	// way round: `{ col, dir }`, or null for the order the series were picked
	// in. The reader's, for as long as the page is open: no part of the model.
	tableSort: { peaks: null, pivot: null },
	// How each output on the chart is drawn, for the swatches beside it -- in
	// the tree and on the chips -- that have to show the same line.
	looks: new Map(),
	// The file this model was opened from or last written to, which writing of
	// it that was, and the model's text as it is in it. Together they are what
	// makes Save mean *save* rather than *save a copy somewhere*: with a file
	// in hand the button writes to it and says nothing, and the reader can see
	// whether there is anything to write.
	//
	// Kept with the draft, so a model restored goes on being saved where it
	// was. Not silently, over a file that has moved on since -- in another
	// window, another program, another week: `saveToFile` asks first, and the
	// browser asks for leave to write to a file it was not given this visit.
	fileHandle: null,
	fileStamp: null,
	savedText: null,
	// Which probabilistic run the picture below was chosen for, so it is chosen
	// once per run and not on every redraw.
	probModeFor: null,
	// Whether the Table lists a run over time or the realisations at one
	// instant, and which instant. The chart's own time is reused where the
	// reader has set one: asking the same question twice in two tabs is a way
	// of getting two answers.
	tableMode: 'time',
	// Which run the Table's rows are, over time, once there is a sample. A
	// column of numbers cannot say what it is by looking, and after a thousand
	// realisations there are several honest answers: the middle of them, their
	// average, one of them, the model at its own values, or all of them at
	// once. `raw` is the whole matrix -- time down, realisation across -- and
	// is offered for one series at a time, since a second would need a second
	// table beside it.
	tableSeries: 'median',
	// Which realisation, zero-based, when that is what is being shown.
	tableReal: 0,
	// What has been read back out of the sample for the Table: one realisation
	// of each selected series (`tableCols`), or the whole matrix of one series
	// (`tableRaw`). The page holds bands; the realisations are in the worker,
	// so both are fetched and both are keyed on what they are an answer to.
	tableCols: null,
	tableRaw: null,
	// How many realisations of the matrix are on screen. Null is the first
	// page of them; the button below it asks for more.
	tableRawCols: null,
	// What the line through a probabilistic band is, and what is drawn behind
	// it. The median with its percentile bands is the assessment's own picture
	// and the default; the mean answers a different question and the two are
	// far apart for a skewed output, which is why both are offered rather than
	// one being chosen for the reader.
	//
	// `single` is the model at its own values -- the deterministic run, drawn
	// as a line with no spread, which is what somebody who has just pressed
	// Run once is looking for.
	//
	// Any combination of the three, because comparing them is the point: how
	// far a skewed output's mean sits above its median, and where the one run
	// the model's own values give falls among the thousand, are questions
	// about two pictures at once. `chartLines` is never empty -- the last one
	// on cannot be turned off, since a chart with no line is not a picture of
	// anything.
	chartLines: { median: true, mean: false, single: false },
	// `bands` the percentile pairs, `sem` how well the line itself is known,
	// `sd` where the realisations are, `none` a bare line. The last two are
	// about whichever lines are up: ± 1.96 standard errors and ± one
	// standard deviation of the mean, and for the median the two intervals
	// read off the sorted realisations instead.
	chartSpread: 'bands',
	// The values a preview run was made at, or null for an ordinary run. The
	// model is not edited for one, so this is the only thing that knows the
	// numbers on screen are not the numbers in the file.
	preview: null,
	// How the last optimisation was set up. Kept on the page rather than in
	// the model: it is a question somebody is asking *of* the model, and a
	// half-written question is not a change to the file.
	optSetup: null,
	// What its endpoints and parameters are called by now, where they have been
	// renamed since: see `optSetupNow`.
	optNames: new Map(),
	// The dialog while it is open, so the worker's progress can reach it.
	optOpen: null,
	// What the Save dialog was last set to, so a reader saving the same thing
	// twice does not have to say it twice. Not kept across a reload: a choice
	// made last week is not one anybody remembers making.
	saveChoice: { kind: 'model', format: 'json' },
	// How a distribution is binned. `null` bins is the rule -- Sturges' for a
	// single panel, a finer fixed count for the shared axis -- and a number is
	// the reader's own; `histScale` is what the bin *edges* are spaced by,
	// which decides what shape a sample appears to have and is a different
	// question from how the counts are drawn. `auto` puts a sample that spans
	// decades on a logarithmic spacing and everything else on an even one.
	histBins: null,
	histScale: 'auto',
	// Which series a scatter puts across the bottom, by label so it survives a
	// re-run that renumbers the outputs. Null is "the first one selected", so
	// a scatter draws something the moment it is asked for.
	scatterX: null,
	// The answer, with what it was an answer to. See `askPoints`.
	points: null,
	// The same for the Table's realisations at one time. See `askSampleColumns`.
	tablePoints: null,
	// How the two pictures of a sample are drawn, as the row over each says:
	// every series over one pair of axes or a panel each -- all in one by
	// default, since the series a reader ticks together are usually the same
	// quantity, and comparing them is the reason they were -- a distribution
	// as bars or as the share of it below or over each value, and a scatter's
	// scales and whether it has its line. See ./histview.js and ./scatterview.js.
	sampleHow: {
		arrange: 'one', as: 'bars', height: 'count', tall: 'linear', xScale: 'auto', yScale: 'auto', fit: true,
	},
	// Which of the Chart tab's two pictures is up: the series over time, or
	// their distribution at one instant. `dist` needs realisations to take a
	// distribution *of*, so it is only reachable once a probabilistic run
	// stands -- and is chosen automatically when everything selected is a
	// quantity that does not vary over time, where a band is a flat line and
	// the shape is the whole of what there is to see.
	chartMode: 'time',
	// Whether the run that is going was asked for with one of the sample's
	// pictures up, whose place its curves take: see `runSimulation`.
	curvesOwed: false,
	// The same for the Table: its rows of that one run, over time.
	rowsOwed: false,
	// Which time the distribution is of. Null is the last, which is where a
	// band ends and the number an assessment usually quotes.
	chartAt: null,
	// The answer, with what it was an answer to. See `askHistograms`.
	hist: null,
	// What Copy took, waiting for a Paste. Not cleared by loading a model:
	// carrying a block from one model to another is the one thing this makes
	// possible that nothing else does.
	clipboard: null,
	// A block's look, for Paste format: see `copyFormat`.
	formatClip: null,
	// When it was taken. Compared against the copy another tab shared, so the
	// last thing copied *anywhere* is the thing that pastes -- see
	// ./clipboard.js and `clipboardNow` below.
	clipboardAt: 0,
	// What a Cut has marked to be moved: the names, and the sub-system they
	// were in. Nothing has happened to them; a Paste moves them, and any edit
	// takes the mark off. See `cutSelection`.
	pendingCut: null,
	// How the rail divides between the tree and Information, as the tree's
	// share of the two. A fraction rather than a height, so the division
	// survives the window being resized -- which is what someone who set it
	// meant by it.
	split: 0.56,
	// The two side panels: how wide each is, and whether it is showing.
	// Pixels rather than a fraction, unlike the rail's own divider: a panel
	// sized to fit the names in it should stay that wide when the window
	// changes and let the middle take the difference, which is what every
	// editor with side panels does. Built from PANES so the defaults are
	// written down once.
	panes: Object.fromEntries(Object.entries(PANES)
		.map(([side, spec]) => [side, { width: spec.def, shown: true }])),
	// The same panel in a small window, where it lies over the work: whether it
	// is open. Kept apart from `shown`, so that a window turned on its side, or
	// made small for a moment, comes back to the panel as it was left -- and
	// closed at first, because what it covers there is the whole of the work.
	drawer: false,
	// Which version of the model the results on screen belong to. Bumped by
	// every edit that could change a number, and stamped onto the results when
	// a run starts -- so "are these results this model's?" is one comparison
	// rather than a guess. Results that are not the model's own are not shown
	// at all; see `resultsAreStale`.
	rev: 0,
	// What is wrong with the model, as a list, for as long as it is wrong.
	// Equation problems are re-scanned on every edit; a failed run's error
	// stays until the next run is attempted.
	problems: [],
	// The blocks the run leaves out -- switched off, off with a sub-system,
	// or a connection gone with a compartment that is off -- from the same
	// scan. Nothing is said about one of them: not in the strip, not as a
	// mark, not in its settings. See `ed.leftOutOfRun`.
	leftOut: new Set(),
	// The unit mismatches, from the same scan. Kept because two things read
	// them -- the warnings and the rail's information card -- and walking
	// every equation in the model twice for one answer was most of an edit.
	unitProblems: [],
	// What is wrong and where, as the diagram, the tree and the Information
	// view mark it: by block name and by every sub-system above one.
	marks: new Map(),
	runProblem: null,
	// What the last run warned about, block by block: a far-field path worked
	// out semi-analytically whose unit response missed its mass balance (the
	// run's `stats.farfield`), or one on cells whose matched layers grow
	// coarse at depth (`stats.layers`). Warnings, not faults -- the run went
	// on -- and replaced by the next run's.
	runWarnings: [],
	// And the names their blocks have now, where one has been renamed since:
	// see `followPicks`.
	warnNames: new Map(),
	// The same about the matched layers, before a run: what the build behind
	// the values at the start lays out (see `layers` in ../sim/atstart.js).
	// Replaced by every such build, as `buildProblem` is.
	startWarnings: [],
	// What the build behind the values at the start found, when it would not
	// build: the same fault a run would stop on, found without one. See
	// `noteBuildProblem`.
	buildProblem: null,

	/**
	 * A copy of every locked block, as it stood when the lock was last honoured:
	 * `lockedCopies` in ../domain/qa.js. Taken anew whenever the model is
	 * another: opened, edited, stepped back in, or written in the JSON tab.
	 *
	 * A lock has to bite on *editing*, and editing happens in about fifty
	 * functions. Guarding each of them is a lock that one unusual path walks
	 * round, which is no lock at all — so it is enforced at `modelChanged`
	 * instead, which every edit goes through without exception, by comparing
	 * what the blocks are against what they were and putting back anything a
	 * lock was holding.
	 *
	 * Only the locked ones, so this is a handful of blocks rather than a second
	 * copy of the model: the undo stack goes to some trouble to avoid holding
	 * one of those and this should not undo that.
	 */
	locked: new Map(),

	// --- the run, and what it produced -------------------------------------
	// Everything below used to be created by assignment where it was first
	// needed, which is how `prob` came to outlive the model it was of: the
	// list `setModel` resets was written against this literal, and a field
	// that was not in it was never in that list either. Declared here, so
	// that what the views read is one list that can be read through.

	/**
	 * The last probabilistic run: its bands, its outputs, the id the worker
	 * still holds its matrix under, and **the revision of the model it was a
	 * run of**.
	 *
	 * The revision is what makes it droppable. A band is a statement about
	 * one model; drawn under a line from a different one -- an edit later, or
	 * a different file altogether -- it is a picture of two models at once,
	 * and nothing about it looks wrong. Read through `currentProb()`, never
	 * directly, so there is one place that decides whether it still applies.
	 */
	prob: null,
	// The model as it was opened -- `{text, label}` -- for the version report.
	opened: null,
	probRunning: false,
	// The revision the probabilistic run was launched from, stamped onto
	// `prob` when it lands -- the same trick `runRev` plays for `results` --
	// and what it was drawn by and is summed up by: see `drawnBy` and `summedBy`.
	probRev: 0,
	probDrawn: null,
	probSummed: null,
	// Which output *What drove it* was asked about, for naming the answer.
	sensFor: null,

	// The fingerprint of the model the results on screen were solved from,
	// and the one the run in flight was launched with. See
	// `integrationKeyNow` and `ed.integrationFingerprint`.
	integrationKey: null,
	runKey: null,
	// The revision and the solver a run was launched with, stamped onto the
	// results when they arrive rather than read at that point: an edit made
	// while the solver worked must not pass itself off as included.
	runRev: 0,
	runSolver: null,
	// The model itself, as text, for the same two: what the run in flight was
	// launched from, and what the results on screen were computed from. The
	// results stay on screen after an edit, and `resultChanges` says what has
	// changed since by comparing the model with this.
	runModel: null,
	resultsModel: null,
	// And the unit it counts time in, stamped onto whatever a run brings back:
	// the times of an answer are in the unit they were asked for in, whatever
	// the model's is when they are read. See `shownTimeUnit`.
	runUnit: null,
	// Whether the run in flight asked the worker to re-evaluate rather than
	// solve. Only for what the footer says about it.
	reusing: false,
	// The labels the last run produced, so a selection can be carried across
	// a re-run by name rather than by position.
	prevLabels: null,
	// What each of those is called now, where its block or its index has been
	// renamed since the run. See `followPicks`.
	pickNames: new Map(),

	// The chart's series picker: which chip's index menu is open, and how
	// many chips are drawn. Set by `setModel` from MAX_PICK_CHIPS, which is
	// declared beside the code that reads it.
	pickOpen: null,
	// What has been typed into that open chip's own filter.
	pickPopQuery: '',
	pickChips: 0,
	// How many rows the table draws, from TABLE_ROWS, likewise.
	tableRows: 0,

	// --- the app ---------------------------------------------------------------
	/**
	 * The app built on the model, as it is being used on this page.
	 *
	 * `values` is where each of its inputs stands, by `targetKey` -- the
	 * session's, never the model's: moving a slider changes no number in the
	 * file, and a run of the app is made on a copy with these written in (see
	 * ../domain/appinputs.js). `views` is what the viewer has chosen on a part
	 * that has something to choose -- the time, the nuclide and the scale of a
	 * Scene -- by the part's id. `time` is the time on show on a page with a
	 * Time slider, once the viewer has moved it: `{k, time}`, the app's on
	 * every such page (./appclock.js). `mode` is `'run'` while the app is
	 * showing on its own, and `fromDesigner` says it was opened from the App
	 * designer's button, which is what makes Esc the way back.
	 */
	appSession: { values: new Map(), views: new Map(), time: {}, mode: null, fromDesigner: false },
	/**
	 * What the run in flight was asked to be: `state.preview` as it stood when
	 * the run started, stamped onto its results when they land -- the same
	 * trick `runRev` plays -- so "are these the app's numbers?" is asked of
	 * the results on screen and not of whatever was asked for since.
	 */
	runPreview: null,
	/**
	 * The same for a sample: what the sampled run in flight was asked to be
	 * at -- an app's controls, or nothing for the model's own values -- stamped
	 * onto `prob` as `preview` when it lands. See `runAppSample`.
	 */
	probPreview: null,
	/**
	 * Whether the sample in flight is an app's: stamped onto `prob` as `app`.
	 * Not the same as being at its controls -- an app's sample at the model's
	 * own values is still sampled the app's way, over the series its parts
	 * read and at the percentiles they take.
	 */
	probApp: false,
};

/** What either pane of the rail may be squeezed to, in pixels. */
const RAIL_MIN = { tree: 118, info: 96 };

let worker = null;
let chart = null;
/** Whether the tree was last drawn as the chart's picker: see `selectTab`. */
let treePicking = false;
/** The run it was drawn as the picker of: its boxes hold that run's series. */
let treeRun = null;
let graph = null;
let autoRunTimer = null;
/**
 * Every state the model has been in since it was opened.
 *
 * Outside `state` on purpose: `state` is what the views read, and this is
 * where the views have been. Loading a model starts it over -- undo does not
 * reach back across a file, because the thing it would put back is not on
 * screen any more and could not be looked at before accepting it.
 */
const undoStack = new UndoStack();
/**
 * The drafts of the open windows, this one's among them, so a refresh or a
 * window closed too soon is not the end of an hour's work.
 *
 * Written after the typing stops rather than on every edit -- see
 * ./autosave.js, which has the reasoning. Everything it can fail at, it fails
 * at quietly except one: a model that cannot be kept is said once, because a
 * draft nobody knows is not being written is worse than no draft.
 */
const drafts = autosave.draftStore();
const draftKeeper = autosave.autosaver({
	drafts,
	take: draftNow,
	onRefused: (r) => flash(
		`This model is not being kept for next time: ${r.why}`
		+ (r.bytes ? ` (${sizeText(r.bytes)}).` : '.')
		+ ' Save it to a file to be sure of it.', 'warn'),
});
/**
 * The drafts of windows that are gone, newest first, as `look` in ./autosave.js
 * gives them: in the list at the top under *Put aside*, until each is brought
 * back or let go.
 */
let draftsLeft = [];

/**
 * The models put aside when another took their place -- New, an example, a
 * file, a draft restored -- the last five kept between visits. See ./aside.js.
 */
const asideStore = aside.asideStore({ onRefused: asideOnlyHere });
/**
 * What became of a model of this page, by the `state.opened` it had: the entry of it it
 * is, and what it was opened as when it was brought back, `{ id, again }`; and the same
 * by the entry, for as long as it is one.
 */
const asideIds = new WeakMap();
const asideNow = new Map();
/**
 * The line above the tabs that names the model just put aside and brings it
 * back: `{ id, title, by }` while it stands, null once it is answered or the
 * new model is edited.
 */
let asideOffer = null;

/**
 * One of them that the browser will not keep, which goes with this window: said
 * in the line that names it, or in a notice where that line has gone.
 */
function asideOnlyHere(entry, why) {
	if (asideOffer?.id === entry.id) { asideOffer.only = why; renderAsideOffer(); return; }
	flash(`${entry.title} was put aside in this window only: ${why}. To keep it, bring it back from the list at the top and save it to a file.`, 'warn');
}
/** The draft that the line under it offers, by its id, while the draft is in the list. */
let draftOffered = null;

/**
 * Whether the model is not as it was last written to a file, or opened.
 *
 * The whole text of it, as the undo history has it: an edit that moves a block
 * is as unsaved as one that moves a number, and an undo back to what was saved
 * is saved again.
 */
function isUnsaved() {
	return state.savedText !== undoStack.cur;
}

/** What this window's draft is of, written down when it is: null for a model that needs none. */
function draftNow() {
	if (!state.raw) return null;
	const typed = typedNow();
	const edited = undoStack.canUndo || !!typed;
	// New, and an example, as they come are one choice away, and an unedited
	// model from a link is in the address: a refresh opens it again.
	if (!edited && modelSource?.link) return null;
	if (!edited && !isUnsaved() && !aside.worthPuttingAside({ edited, source: modelSource })) return null;
	// A model that cannot be written out is a mistake in the tool, and is said as one. The draft from before it stays: null would take it away.
	const text = JSON.stringify(state.raw);
	const meta = draftMeta();
	return { text, meta: typed ? { ...meta, edited, typed } : meta, handle: state.fileHandle, of: state.opened };
}

/** What the draft is filed under, so the offer can name it. */
function draftMeta() {
	return {
		title: modelTitle(state.raw, modelSource),
		label: modelSource?.label ?? state.raw?.name ?? UNTITLED,
		edited: undoStack.canUndo,
		unsaved: isUnsaved(),
		example: modelSource?.example ?? null,
		blank: !!modelSource?.blank,
		file: state.fileHandle?.name ?? null,
		fileId: fileIdOf(state.fileHandle),
		stamp: state.fileStamp,
	};
}

/**
 * A number for each file this page has had a model in, or null for none. Two
 * files may have one name, and what a draft in `localStorage` can say of its
 * file is only this: see `moveIn` in ./autosave.js.
 */
const fileIds = new WeakMap();
let filesSeen = 0;
function fileIdOf(handle) {
	if (!handle) return null;
	if (!fileIds.has(handle)) fileIds.set(handle, (filesSeen += 1));
	return fileIds.get(handle);
}
/**
 * A run that was wanted while one was already going.
 *
 * With auto-run on, the chart follows the model; a run refused because one is
 * in flight has to happen when that one lands, or the edit that asked for it
 * is silently dropped. The first SciPy run is where this bit: it spends
 * seconds downloading a Python runtime, and anything edited in that window --
 * including changing the solver again -- left the model dirty with nothing
 * coming, and only the Run button to get out of it.
 *
 * What is held is how the last of them was asked for, as `runSimulation` takes
 * it: at which other values, and whether one of them was asked for by hand (Run,
 * ⌘Enter), which is honoured when it comes round even with auto-run switched off.
 */
let runWanted = null;
// Run pressed before there was a model to run: the example an address names is
// fetched while the page is already up, and a quick hand found the button in
// that time -- `new Project(null)` threw, and so did the error it reported.
// Owed, and paid by `setModel` when the model lands.
let runOnArrival = false;
/** What is said of the rest that needs the model, until it lands. */
const STILL_COMING = 'The model is still on its way. Press again when it is here.';

/** Whether there is no model yet to do anything with, which is said. */
function notHereYet() {
	if (state.raw) return false;
	flash(STILL_COMING, 'info');
	return true;
}

/**
 * The same for the app: a control moved while a run was going, so a run at
 * the controls' values is owed when that one ends. See `runApp`.
 */
let appRunWanted = false;
/** A run of the app waiting for a slider being dragged to pause. */
let appRunTimer = null;
/** A sample of the app's spread asked for while something else was running. */
let appSampleWanted = false;
/** Set during boot; reflects the project's view flags onto the checkboxes. */

const $ = (sel) => document.querySelector(sel);

/**
 * A drag's cursor over the whole window for as long as the drag lasts: one
 * element on top of everything, put in at the press and taken out at the
 * release, for the two splitters -- `rows` for the divider between the tree
 * and the Information view, `cols` for a side panel's edge.
 *
 * Not a class on the body. The cursor is inherited, and a rule for every
 * element to override their own cursors restyled the whole page as the drag
 * began and again as it ended: with an unfolded transfer grid open, 358,000
 * elements each way. The splitter holds the pointer meanwhile, so nothing is
 * taken from it.
 */
function dragShield(kind) {
	const shield = document.createElement('div');
	shield.className = `drag-shield is-${kind}`;
	document.body.append(shield);
	return shield;
}

const put = (node, ...kids) => {
	for (const k of kids.flat()) {
		if (k == null || k === false) continue;
		node.append(k.nodeType ? k : document.createTextNode(String(k)));
	}
	return node;
};

// `el` comes from ./parts.js, which is where the one copy lives: this file
// had a second, and the two drifted the moment one of them learned that a
// hyphenated property is an attribute. Every `aria-label` in the left panel
// was a plain field on the element, which no screen reader ever sees.

// --- running --------------------------------------------------------------

function workerAvailable() {
	if (new URLSearchParams(location.search).has('mainthread')) return false;
	if (typeof Worker === 'undefined') return false;
	if (location.protocol === 'file:') return false;
	return true;
}

/**
 * Whether a message from the worker is still wanted.
 *
 * Everything a run reports -- its progress, its results, its error -- belongs
 * to the run in flight, and a reply from one that has been abandoned is noise.
 *
 * A `columns` reply is the exception, and the reason this is a function rather
 * than one comparison. Those columns belong to the *results on screen*, and
 * are asked for under the id of the run that produced them -- which stops
 * being the current id the moment a probabilistic or a sensitivity run takes
 * the next one. Matched against the current id instead, the reply was thrown
 * away on arrival; the indices stayed marked as asked, so nothing ever asked
 * again; and an export sat waiting for columns the page had already been
 * handed. It printed "Working out 59 series..." and never printed anything
 * else. `acceptColumns` does the matching that is actually right, against the
 * results the columns are for.
 */
/**
 * What an export leaves out, when there is something it leaves out.
 *
 * A probabilistic result is drawn over the deterministic one -- the chart
 * swaps the line for the median of the realisations and puts the spread behind
 * it -- but an export writes `state.results`, which is the deterministic run.
 * So the file and the picture disagree, and nothing on screen said so: the
 * numbers look like the ones that were being looked at and are not.
 *
 * Saying it in the same notice that reports the export is the smallest honest
 * version of this. Writing the realisations themselves is a larger job and not
 * done yet -- see README, *A probabilistic run*.
 */
function exportCaveat() {
	const since = resultsAreStale() ? ` ${CHANGED_SINCE}` : '';
	if (currentProb()) return ` These are the deterministic values, not the realisations.${since}`;
	const at = state.results?.preview;
	if (at == null) return since;
	return ` They are of a run at ${at.from === 'app' ? 'the app’s controls' : valuesSaid(at)}, not at the model’s own value${at.length === 1 ? '' : 's'}.${since}`;
}

/** Of a run on show that the model has gone on from: the numbers are the model's as it was then. */
const CHANGED_SINCE = 'The model has been changed since this run was made.';

/**
 * The probabilistic run, if it is still a run of the model on screen.
 *
 * `state.prob` outlives the run that made it on purpose -- the matrix stays in
 * the worker and is fetched when an export asks for it -- but it must not
 * outlive the *model*. It used to: nothing cleared it, not even opening a
 * different file, so the bands of one model were drawn under the lines of the
 * next wherever two series happened to share a label, the export wrote one
 * model's realisations beside another's columns, and *What drove it* offered
 * an answer about a model that was no longer there. None of that looks wrong
 * on the screen, which is what made it worth a single gate rather than a
 * check at each of the seven places that read it.
 *
 * The test is the revision, not the run id: a run id moves whenever anything
 * is run, including a re-solve of the very same model, and bands that still
 * describe the model in front of you should survive that.
 */
/**
 * The three lines the time chart can draw through a sample, in the order they
 * are offered and drawn.
 *
 * `set` is the dash pattern each wears when more than one is up -- solid for
 * the median, long dashes for the mean, dots for the model's own run -- while
 * the colour stays the output's. Colour is which series this is; the pattern
 * is which line of it.
 */
const CHART_LINES = [
	{ key: 'median', name: 'median', set: 0 },
	{ key: 'mean', name: 'mean', set: 1 },
	{ key: 'single', name: 'own run', set: 2 },
];

/**
 * What the one run on show is called among a sample's lines: the model's own,
 * or which of the sample's realisations, or of a tornado's runs, it is.
 */
function runName(own = 'own run') {
	const again = state.results?.replayed;
	if (again == null) return own;
	const n = (Number(again.index ?? again) + 1).toLocaleString();
	return again.tornado ? `run ${n} of the tornado` : `realisation ${n}`;
}

const lineName = (line) => (line.key === 'single' ? runName() : line.name);

/** Which of them are on, in that order. Never empty. */
function linesOn() {
	const on = CHART_LINES.filter((l) => state.chartLines[l.key]);
	return on.length ? on : [CHART_LINES[0]];
}

/**
 * The lines a sample is drawn as: `linesOn`, less the model's own run where
 * the sample has none to offer -- a probabilistic run Ecolego stored is its
 * realisations and nothing else (`own: false`).
 */
function sampleLines(prob) {
	if (prob?.own !== false) return linesOn();
	const on = linesOn().filter((l) => l.key !== 'single');
	return on.length ? on : [CHART_LINES[0]];
}

/** The outermost band of a list of percentiles, as people say it -- `5–95%` -- or null. */
function bandText(quantiles) {
	const outer = bandPairs(quantiles ?? [])[0];
	if (!outer) return null;
	const pc = (p) => `${Math.round(p * 1000) / 10}`;
	return `${pc(outer[0])}–${pc(outer[1])}%`;
}

/**
 * Which line a probabilistic run beside is drawn as: the median, as this
 * run's sample is drawn by default -- or the mean, where the chart's lines are
 * means and not medians, so that the two runs are compared like for like.
 */
function besideStatistic() {
	return !state.chartLines.median && state.chartLines.mean ? 'mean' : 'median';
}

/** The unit the model counts time in, as it stands. */
const modelTimeUnit = () => String(state.raw?.simulation?.time_unit ?? 'year');

/**
 * The unit the times on the Chart and in the Table are in, and in every window
 * and file made of them: that of the run on show. The model's may have been
 * changed since, which moves no number of a run already made. Before a run, the
 * model's.
 */
function shownTimeUnit() {
	return state.results?.timeUnit ?? currentProb()?.timeUnit ?? modelTimeUnit();
}

function currentProb() {
	if (!probIsCurrent(state.prob, state.results, state.rev, state.probRunning)) return null;
	// And under a run at the same values: a sample of the model drawn under a
	// run at an app's controls -- or the other way round -- is two models on
	// one chart, with nothing about it looking wrong.
	if (state.results && previewKey(state.prob.preview) !== previewKey(state.results.preview)) return null;
	return state.prob;
}

/** Names one after another, the last with an "and": `a, b and c`. */
const listed = (names) => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`);

/** How things stand, as far as the analyses ask: see `Standing` in ./analyses.js. */
function analysesStand() {
	const r = state.results;
	return {
		going: state.running,
		builds: !state.problems.length,
		run: !!r,
		stale: resultsAreStale(),
		of: r?.replayed ? 'replay' : r?.preview != null ? 'preview' : 'own',
		held: !!r && (!!r.local || (!!worker && !r.detached)),
		parameters: !!state.raw?.parameters?.length,
		spread: ed.hasDistributions(state.raw),
		sample: !!currentProb(),
		kept: !!currentProb() && !currentProb().detached,
		oldSample: probStale(),
		designed: !!state.gsa,
		swept: !!state.sweep,
		swung: !!state.tornado,
		derived: !!state.dydp,
	};
}

/** What each analysis opens, by its name in ./analyses.js. */
const ANALYSIS_OPENS = {
	check: () => openCheckRun(),
	flows: () => openFlows(),
	peaks: () => openPeaks(),
	log: () => openRunLog(),
	sweep: () => openSweep(),
	'sweep-result': () => showSweep(),
	dydp: () => openLocalSensitivity(),
	'dydp-result': () => showLocalSensitivity(),
	optimise: () => openOptimise(),
	sample: () => openProbabilistic(),
	tornado: () => openTornado(),
	'tornado-result': () => showTornado(),
	gsa: () => openGsa(),
	'gsa-result': () => showGsa(),
	drove: () => openSensitivity(),
	summary: () => openDistribution(),
	replay: () => openReplay(),
	categories: () => openCategories(),
	bands: () => openBands(),
};

/** The Analyse menu, of the button beside Run and of the one in the Simulation section. */
function analysesMenuNow() {
	return {
		tall: true,
		items: [
			...analysesMenu(analysesNow(analysesStand()), (id) => ANALYSIS_OPENS[id]()),
			{ separator: true },
			{ label: 'What each of these answers', onPick: () => showInfo('panel:analyses', () => panelTopic('analyses')) },
		],
	};
}

// --- everything by name -------------------------------------------------------

/** What of the command box was used last, by the commands' names: this browser's. */
const USED_KEY = 'kompartment.commands.used';

function usedCommands() {
	try {
		const kept = JSON.parse(storedText(USED_KEY) ?? '[]');
		return Array.isArray(kept) ? kept.filter((id) => typeof id === 'string') : [];
	} catch {
		return []; // not ours, or not whole: nothing was used
	}
}

/** The command box that was opened last: what can be done from it changes as a run begins or is over (`setRunning`). */
let commandBox = null;

/** The command box, over whatever is on the page: see ./commandbox.js. */
function openCommands() {
	if (notHereYet()) return;
	closeMenu();
	commandBox = openCommandBox({
		commands: commandsNow,
		used: usedCommands(),
		later: helpSections().then((all) => all.map(({ doc, title, id, text, under }) => ({
			id: `help:${doc}:${id}`, label: text, group: title, what: under ? `under ${under}` : '', found: true,
			run: () => { selectTab('help'); goToHelp($('#panel-help'), doc, id); },
		}))),
		last: (query) => ({
			id: 'help-search', label: `Search the Help for \u201c${query}\u201d`, group: 'Help',
			run: () => { selectTab('help'); searchHelp($('#panel-help'), query); },
		}),
		onRun: ({ id }) => {
			if (id !== 'help-search') storeText(USED_KEY, JSON.stringify(usedNow(usedCommands(), id)));
		},
	});
}

/** What can be done and gone to by name, as things stand: see ./commands.js. */
function commandsNow() {
	const root = document.documentElement;
	const framed = sitechrome.framed();
	const theme = root.getAttribute('data-theme');
	const there = (run) => () => { if (state.tab !== 'build') selectTab('build'); run(); };
	const onDiagram = (menu, as) => fromMenu(menu, as).map((c) => ({ ...c, run: there(c.run) }));
	const picked = [...(state.picked ?? [])];
	const nothingPicked = picked.length ? '' : 'Nothing is selected on the diagram.';
	const noCopy = nothingPicked || (ed.canTravel(state.raw, picked) ? '' : 'A connection goes only with the blocks at its ends: select them too.');
	return inOrder([
		...named({
			start: () => openStartWindow(),
			new: () => $('#new').click(),
			open: () => openFile(),
			import: () => $('#import').click(),
			save: () => saveNow(saveToFile),
			'save-as': () => saveNow(() => saveFile('json')),
			export: () => saveNow(openSave),
			share: () => openShareDialog(),
			changes: () => compareWithOpened(),
			compare: () => compareWithFile(),
			undo: () => timeTravel(true),
			redo: () => timeTravel(false),
			cut: there(() => cutSelection(picked)),
			copy: there(() => copySelection(picked)),
			paste: there(() => pasteClipboard({ system: graph.currentSystem ?? '', at: graph.viewSpot() })),
			delete: there(() => graph.deleteSelected()),
			name: () => $('#title').click(),
			references: () => openReferences(),
			times: () => openSavedTimes(),
			endpoints: () => openEndpoints(),
			run: () => runNow(),
			stop: () => cancelSimulation(),
			auto: () => $('#autorun').click(),
			app: () => enterAppRun({ fromDesigner: true }),
			panel: () => showPane('left', !paneShown('left')),
			ask: () => openQuery(),
			light: () => setTheme('light'),
			dark: () => setTheme('dark'),
			...(framed ? { full: () => sitechrome.otherWindow() } : { system: () => setTheme(null) }),
			guide: () => { selectTab('help'); goToHelp($('#panel-help'), 'guide'); },
			steps: () => startFirstSteps(),
			keys: () => { selectTab('help'); goToHelp($('#panel-help'), 'guide', headingId('The keys')); },
			internals: () => { selectTab('help'); goToHelp($('#panel-help'), 'internals'); },
			verify: () => openVerify(),
			about: () => openAbout(),
		}, {
			undo: undoStack.canUndo ? '' : 'Nothing to undo.',
			redo: undoStack.canRedo ? '' : 'Nothing to redo.',
			cut: noCopy, copy: noCopy, delete: nothingPicked,
			paste: state.pendingCut || clipboardInfo() ? '' : 'Nothing has been cut or copied yet.',
			run: state.running ? 'A run is under way.' : '',
			stop: state.running ? '' : 'No run is under way.',
			app: apps.hasApp(state.raw) ? '' : 'The model has no app yet.',
			changes: state.opened?.text ? '' : 'Nothing has been opened yet.',
		}, {
			auto: !!state.autoRun, panel: paneShown('left'),
			light: theme === 'light', dark: theme === 'dark', system: !theme, full: framed && sitechrome.isFull(),
		}),
		...[...document.querySelectorAll('.tabs .tab')].filter((t) => !t.hidden).map((t) => ({
			id: `tab:${t.dataset.tab}`, label: t.textContent.trim(), group: 'Go to', what: TABS[t.dataset.tab]?.what ?? '',
			words: `tab ${TABS[t.dataset.tab]?.words ?? ''}`,
			// With the keyboard on it, as when it is gone to with the arrows.
			run: () => { selectTab(t.dataset.tab); t.focus({ preventScroll: true }); },
		})),
		...analysesNow(analysesStand()).flatMap(({ items }) => items.map(({ id, label, what, words, why }) => ({
			id: `analyse:${id}`, label, what, words, why, group: 'Analyse', run: () => ANALYSIS_OPENS[id](),
		}))),
		// The diagram's own menus: what can be put on it, what it draws, and how.
		...[['compartment', 'Compartment'], ['expression', 'Expression'], ['parameter', 'Parameter'], ['system', 'Sub-system']].map(([kind, name]) => ({
			id: `add:${kind}`, label: `Add: ${name}`, group: 'Add', kind, words: BLOCK_WORDS[kind],
			run: () => { if (state.tab !== 'build') selectTab('build'); graph.addFromBar(kind); },
		})),
		...onDiagram(() => graph._otherBlockItems(graph.viewSpot()), { id: 'add', group: 'Add', name: (path) => `Add: ${path}`, found: true }),
		...onDiagram(() => graph._inflowItems(), { id: 'inflow', group: 'Add', name: (path) => `Add: Inflow ${path}`, words: 'source input', found: true }),
		...onDiagram(() => graph._showItems(), { id: 'show', group: 'Show', name: (path) => `On the diagram: ${path}`, words: 'show hide', found: true }),
		...onDiagram(() => graph._canvasItems(), { id: 'canvas', group: 'Show', words: 'canvas diagram', found: true }),
		...onDiagram(() => graph._pictureItems(), { id: 'picture', group: 'File', name: (path) => `Save the diagram as a picture: ${path}`, words: 'image export', found: true }),
		...settingsNow(),
		...ed.systems(state.raw).map((name) => ({
			id: `block:${name}`, label: name, group: 'Blocks', kind: 'system', what: 'a sub-system', found: true, run: () => goToSystem(name),
		})),
		...ed.KINDS.flatMap((many) => (state.raw[many] ?? []).map((b) => {
			const name = ed.qualifiedName(b);
			return {
				id: `block:${name}`, label: name, group: 'Blocks', kind: ed.SINGULAR[many], found: true,
				what: ed.kindName(ed.SINGULAR[many]), run: () => goToBlock(name),
			};
		})),
		...recent.list().map(({ id, name, title, at }) => ({
			id: `file:${id}`, label: name, group: 'Opened lately', what: `${title && title !== name ? `${title}, ` : ''}${autosave.howLongAgo(at)}`,
			words: title.toLowerCase(), found: true, run: () => openRecent(id),
		})),
		...EXAMPLES.map(({ file, title }) => ({
			id: `example:${file}`, label: title, group: 'Examples', what: 'a bundled example', found: true, run: () => openExample(file),
		})),
		...keptModels().map(({ value, title, at }) => ({
			id: `kept:${value}`, label: title, group: 'Kept in this browser', what: `put aside ${autosave.howLongAgo(at)}`, found: true,
			run: () => bringBackKept(value),
		})),
	]);
}

// --- the start ------------------------------------------------------------------

/** The files opened and saved lately, where the browser gives the page a way back to one. */
const recent = recentFiles();

/** A file the model on screen is in, put at the head of that list. */
function noteRecent(handle, name = handle.name) {
	recent.note({ handle, name, title: modelTitle(state.raw, modelSource) });
}

/**
 * One of them opened again: the file as it is now. The browser asks first
 * whether the page may read one kept from another visit, which it does only
 * from a press, so nothing else is waited for before it.
 */
async function openRecent(id) {
	const handle = recent.handle(id);
	if (!handle) { flash('That file is no longer on the list.', 'warn'); return; }
	if (!await mayRead(handle)) {
		flash(`${handle.name} was not opened: the browser has not been given leave to read it.`, 'warn');
		return;
	}
	// Asked for now, however long its drive takes to answer.
	const opening = beginOpening();
	let file;
	try {
		file = await handle.getFile();
	} catch (e) {
		if (e?.name !== 'NotFoundError') { flash(e, 'warn'); return; }
		await recent.drop(id);
		graph?.offersChanged();
		flash(`${handle.name} is not where it was: it has been moved, renamed or deleted, and is off the list. `
			+ 'Open… finds it in its new place.', 'warn');
		return;
	}
	openModelFile(file, { handle, opening });
}

/** One of the models under *Put aside*, let go for good once that has been asked about. */
async function dropKept(value) {
	const e = keptModels().find((k) => k.value === value);
	if (!e) return;
	const go = await askYes({
		title: `Delete ${e.title}?`,
		says: `It was put aside ${autosave.howLongAgo(e.at)}. This browser has the only copy of it as it was then, unless you saved it to a file.`,
		ok: 'Delete it',
	});
	if (!go) return;
	const id = value.slice(value.indexOf(':') + 1);
	if (value.startsWith('aside:')) {
		asideStore.remove(id);
	} else {
		const d = draftsLeft.find((x) => x.id === id);
		draftsLeft = draftsLeft.filter((x) => x.id !== id);
		// Not from under a window that is still working on it.
		if (d && !d.open) drafts.remove(id);
	}
	renderAsidePicker();
}

/** The start window: see ./startdialog.js. */
function openStartWindow() {
	closeMenu();
	const { dialog } = openStart({
		examples: EXAMPLES,
		load: readExample,
		recent: () => recent.list().map((f) => ({ ...f, when: autosave.howLongAgo(f.at) })),
		kept: () => keptModels().map((k) => ({ value: k.value, title: k.title, when: autosave.howLongAgo(k.at) })),
		does: {
			new: () => $('#new').click(),
			open: () => openFile(),
			steps: () => startFirstSteps(),
			example: (file) => openExample(file),
			file: (id) => openRecent(id),
			keep: (value) => bringBackKept(value),
			dropFile: (id) => recent.drop(id).then(() => graph?.offersChanged()),
			clearFiles: () => recent.clear().then(() => graph?.offersChanged()),
			dropKept,
		},
	});
	// Other windows add to the list too.
	const was = JSON.stringify(recent.list());
	recent.load().then(() => { if (dialog.isConnected && JSON.stringify(recent.list()) !== was) refreshModal(); });
}

/**
 * The first model, step by step: from where the model on screen has got to,
 * where it was begun with New, and with a new one otherwise.
 */
function startFirstSteps() {
	if (!modelSource?.blank && modelSource?.label !== 'New model') setModel(blankModel(), { label: 'New model', blank: true });
	state.steps = { looked: false, done: false };
	if (state.tab !== 'build') selectTab('build');
	renderFirstSteps();
}

/** The line that says what to do next, brought in line with the model and its run. */
function renderFirstSteps() {
	const bar = $('#first-steps');
	if (!bar) return;
	const stop = () => { state.steps = null; renderFirstSteps(); };
	let step;
	if (state.steps) {
		const run = !!state.results && !state.running && !resultsAreStale();
		if (run && state.tab === 'chart') state.steps.looked = true;
		const finger = globalThis.matchMedia?.('(pointer: coarse)').matches;
		step = state.steps.done ? null : stepNow({
			compartments: (state.raw.compartments ?? []).map((c) => ({ ...c, name: ed.qualifiedName(c) })),
			transfers: state.raw.transfers ?? [],
			unit: state.raw.simulation?.time_unit ?? 'year',
			run,
			looked: state.steps.looked,
			press: menuPress(),
			twice: finger ? 'Tap twice on' : 'Double-click',
		});
		// Done is done: what is made of the model from here on is not the steps'.
		state.steps.done ||= step === null;
	}
	renderSteps(bar, step, {
		stop,
		guide: () => { stop(); selectTab('help'); goToHelp($('#panel-help'), 'guide', headingId('Your first model')); },
		more: () => { stop(); openStartWindow(); },
	});
}

/**
 * The settings of a run by name, as the Simulation section has them now --
 * which of the solver's own there are depends on the solver -- each with what
 * it is set to.
 */
function settingsNow() {
	const now = (field) => (field.type === 'checkbox' ? (field.checked ? 'on' : 'off')
		: field.tagName === 'SELECT' ? field.selectedOptions[0]?.textContent.trim() ?? ''
			: field.value.trim() || (field.placeholder ? `${field.placeholder}, as nothing is written` : 'nothing written'));
	return [...document.querySelectorAll('#sb-top [data-sim]')].map((field) => ({
		id: `set:${field.dataset.sim}`, label: SIM_LABELS[field.dataset.sim] ?? field.dataset.sim, group: 'Settings',
		what: `set to ${now(field)}`, words: `simulation setting ${field.dataset.sim} ${field.dataset.sim.replace(/_/g, ' ')} ${SETTING_WORDS[field.dataset.sim] ?? ''}`,
		found: true, run: () => goToSetting(field.dataset.sim),
	}));
}

/** The left panel at one setting of the run, with the keyboard in it. */
function goToSetting(key) {
	revealPane('left');
	state.sbSections.simulation = true;
	const find = () => [...document.querySelectorAll('#sb-top [data-sim]')].find((field) => field.dataset.sim === key);
	if (find()?.closest('.sim-opts')) state.sbSections['solver-opts'] = true;
	renderSidebar();
	const field = find();
	if (!field) return;
	field.scrollIntoView({ block: 'center' });
	field.focus({ preventScroll: true });
	if (field.type === 'text') field.select();
}

/** The diagram at one block, which is selected, or at what stands for it there. */
function goToBlock(name) {
	if (state.tab !== 'build') selectTab('build');
	revealBlock(name);
	graph?.sayIfNotDrawn(name);
	// A frame after the tab is in front: see `_centreItem` in ./graph.js. The
	// keyboard goes there too, so that Enter opens the block's settings.
	requestAnimationFrame(() => { graph?.centreOn([name]); graph?.takeKeyboard(name); });
}

/** The diagram of one sub-system. */
function goToSystem(name) {
	if (state.tab !== 'build') selectTab('build');
	requestAnimationFrame(() => { graph?.setSystem(name); graph?.takeKeyboard(null); });
}

/** What a run or a sample was at, as one string: '' for the model's own values. */
function previewKey(p) {
	if (p == null) return '';
	return p.from === 'app' ? `app:${p.signature}` : JSON.stringify(p);
}

/**
 * Series `k`'s band, over the sample's times.
 *
 * A varied parameter's arrives as one number per statistic -- `flat`, see
 * `bandsOf` in ../worker/sim-worker.js -- and is spread across the times the
 * first time something draws it, then kept with the band: a chart of three
 * parameters has no use for the other thousand spread out.
 */
export function bandOf(prob, k) {
	const band = prob?.bands?.[k] ?? null;
	if (!band?.flat) return band;
	if (!band.spread) {
		const times = prob.t?.length ?? 1;
		const along = (v) => {
			if (!v || v.length === times) return v;
			const out = new v.constructor(times);
			out.fill(v[0]);
			return out;
		};
		band.spread = {
			flat: true,
			q: band.q.map(along),
			mean: along(band.mean),
			sd: band.sd ? { sd: along(band.sd.sd), n: along(band.sd.n) } : band.sd,
			med: band.med ? {
				errLo: along(band.med.errLo), errHi: along(band.med.errHi),
				bodyLo: along(band.med.bodyLo), bodyHi: along(band.med.bodyHi),
			} : band.med,
		};
	}
	return band.spread;
}

/**
 * What a sample holds, by block and by series.
 *
 * `blocks` maps a block's qualified name to `kept` -- an endpoint the run kept
 * the realisations of -- or `varied` -- a parameter it varied, held as the
 * values drawn; `labels` does the same by series label. A far-field path's
 * results are named by the run (`Rock held`, `Rock.gravel1`) rather than after
 * a block, and count for the block at the front of the name: the rule
 * `ed.endpoints` reads a list by.
 *
 * @param {{outputs: Array<{block?: string, label: string, varied?: boolean}>}} prob
 * @param {Iterable<string>} names  the model's blocks, by qualified name
 */
export function sampleContents(prob, names) {
	const known = new Set(names);
	const blockOf = (name) => {
		if (known.has(name)) return name;
		for (const cut of [name.lastIndexOf(' '), name.lastIndexOf('.')]) {
			if (cut > 0 && known.has(name.slice(0, cut))) return name.slice(0, cut);
		}
		return null;
	};
	const blocks = new Map();
	const labels = new Map();
	for (const o of prob?.outputs ?? []) {
		const which = o.varied ? 'varied' : 'kept';
		labels.set(o.label, which);
		const b = blockOf(o.block ?? o.label ?? '');
		if (b && !blocks.has(b)) blocks.set(b, which);
	}
	return { blocks, labels };
}

/** `sampleContents` of the sample on screen, worked out once per sample; null with none. */
let sampleHeld = null;
function sampleHolds() {
	const prob = currentProb();
	if (!prob) return null;
	if (sampleHeld?.prob !== prob) {
		sampleHeld = { prob, ...sampleContents(prob, ed.allBlocks(state.raw).map((b) => ed.qualifiedName(b))) };
	}
	return sampleHeld;
}

/**
 * The tree's filter as it stands: the search, and -- with the Probabilistic
 * chip on and a sample to be about -- only the blocks the sample holds, on top
 * of a pinned answer where there is one. With no sample the chip is not
 * there and asks for nothing.
 */
function treeFilter() {
	const held = state.search.sample ? sampleHolds() : null;
	const f = { ...state.search };
	if (f.only) {
		const known = ed.knownNames(state.raw);
		const now = (n) => { const name = f.names.get(n) ?? n; return known(name) ? name : n; };
		f.only = f.only.map(now);
	}
	if (!held) return f;
	return { ...f, only: f.only ? f.only.filter((n) => held.blocks.has(n)) : [...held.blocks.keys()] };
}

/**
 * The rule `currentProb` applies, on its own so it can be tested.
 *
 * Against the results on screen, where there are any: those are what the
 * bands are drawn beside, and a band belongs under its own line or under none.
 * Of the same model as they are, it is drawn -- and where an edit has left
 * both behind, they stay on screen together, under the notice that says they
 * are out of date and what has changed (`staleNotice`). A sample of a
 * thousand runs is the last thing to lose over a tolerance tightened, and the
 * notice, the line in the corner and *What drove it…* all say whose it is.
 * What would mix it with the model as it now stands -- a realisation run
 * again, which draws from the distributions as they are now -- asks for it to
 * be current (`probStale`).
 *
 * With no results to stand under, it is the model's, or it is nothing.
 *
 * @param {object|null} prob     the probabilistic result, with its `rev`
 * @param {object|null} results  the deterministic results on screen
 * @param {number} rev           the model's revision now
 * @param {boolean} running      whether a probabilistic run is in flight
 */
export function probIsCurrent(prob, results, rev, running = false) {
	if (!prob || running) return false;
	if (results) return prob.rev === results.rev;
	return prob.rev === rev;
}

/** Whether the sample on screen is of a model that has changed since it was drawn. */
function probStale(prob = currentProb()) {
	return !!prob && prob.rev !== state.rev;
}

/**
 * Which series *What drove it* is about.
 *
 * Three cases, and the third is the one worth writing down.
 *
 * An explicit `index` wins: that is the dialog's own *Of* picker asking again,
 * and it can only offer what the run kept. With none, the series is the first
 * line on the chart -- the one in front of the reader, which is what they mean
 * by "it".
 *
 * And when that line is not one the run kept -- *Keep only the N endpoints* was
 * ticked and this is not one of them -- it falls back to the first series that
 * *was* kept, saying so. It used to refuse: a warning, and no dialog. That was
 * the right answer when there was no way to choose a different series, and the
 * wrong one now that the dialog opens with a picker: the answer the reader
 * wanted is one control away rather than three steps back.
 *
 * A varied parameter is not one of the series asked about unless `inputs`
 * says so: *What drove it* of an input is that input, and its list would be
 * every input over again. A distribution of one is worth seeing, so that
 * dialog does ask. They come after the kept series (`withInputs` in
 * ../worker/sim-worker.js), so leaving them out leaves every index as it was.
 *
 * @param {object} prob        the probabilistic result
 * @param {object|null} results  the deterministic results, for the labels
 * @param {number[]} selected  which of those are charted
 * @param {number|null} index  an explicit choice, from the picker
 * @param {boolean} [inputs]   whether a varied parameter can be the answer
 * @returns {{index: number, fellBack: boolean}|null} null when there is
 *   nothing to ask about at all
 */
export function sensitivityTarget(prob, results, selected = [], index = null, inputs = false) {
	const kept = (prob?.outputs ?? []).filter((o) => inputs || !o.varied);
	if (!kept.length) return null;
	if (index != null) {
		// Clamped rather than trusted: the picker is built from this same list,
		// but a stale index is a wrong answer under a right-looking title.
		const k = Math.min(kept.length - 1, Math.max(0, Math.round(index)));
		return { index: k, fellBack: false };
	}
	const label = selected.length
		? results?.outputs?.[selected[0]]?.label
		: kept[0].label;
	const found = kept.findIndex((o) => o.label === label);
	return found < 0 ? { index: 0, fellBack: true } : { index: found, fellBack: false };
}

export function messageIsCurrent(m, runId) {
	// `sensitivity` joins `columns` and `prob-matrix` for the same reason: it
	// is an answer about the *probabilistic* run, which keeps its own id, and
	// any run since has moved `state.runId` past it. Dropped here, the reply
	// to a question the reader had just asked went nowhere at all.
	// `holdings` is about the run on show, as `columns` is: asked under that
	// run's id and checked against it where it is taken (`acceptHoldings`).
	// And `profile`, a chain of that run by place, and `scene-flows`, what
	// moves between a scene's shapes in it (`acceptReading`).
	// And `materialized`, the run on show brought over from the engine that
	// held it, which can take long enough for another run to start meanwhile:
	// dropped, the page went on taking the run for one the engine still held.
	// Checked against the run on show where it is taken.
	// And `keep-on-engine`, the run on show kept on its engine, which the page
	// waits for whatever runs meanwhile.
	// And `flows`, where that run's inventory went: a sample made of the model
	// has moved the id on, and the window waited for ever. By `seq`, which
	// question it answers, where it is taken.
	return PROB_REPLIES.has(m.type) || OWN_ID_REPLIES.has(m.type)
		|| m.type === 'columns' || m.type === 'columns-failed' || m.type === 'dataset' || m.type === 'keep-on-engine'
		|| m.type === 'sums' || m.type === 'sums-failed'
		|| m.type === 'holdings'
		|| m.type === 'flows'
		|| m.type === 'profile'
		|| m.type === 'scene-flows'
		|| m.type === 'materialized'
		|| m.id === runId;
}

/**
 * Every reply that is about the *probabilistic* run rather than the current
 * one, and so carries the sample's id and not `state.runId`.
 *
 * A set rather than a chain of comparisons because this list is the trap: a new
 * question about the sample is answered under the sample's id, `state.runId`
 * has moved past it by then -- a deterministic run, an auto-run, anything --
 * and a reply that is not named here is dropped by the line above with nothing
 * said. The symptom is a panel that waits for ever, which is how `prob-hist`
 * was found.
 */
/**
 * Replies that carry an id of their *own* counter rather than a run's.
 *
 * The same trap as `PROB_REPLIES` and a different counter: a question about the
 * model numbers itself, so `m.id` is never `state.runId` and the line above
 * would drop every answer with nothing said -- a view that waits for ever. And
 * `question-failed`, which is of whichever question it names and carries that
 * one's id: see `questionFailed`.
 */
const OWN_ID_REPLIES = new Set(['variables', 'jacobian-pattern', 'jacobian-check', 'jacobian-progress', 'question-failed']);

const PROB_REPLIES = new Set([
	'prob-matrix', 'prob-bands', 'prob-categories', 'prob-summary', 'prob-hist',
	'prob-points', 'sensitivity', 'tornado', 'tornado-table', 'gsa', 'gsa-table',
	'sweep', 'sweep-table',
	'sample-entries', 'scene-spread',
]);

function ensureWorker() {
	if (worker) return worker;
	const started = new Worker(
		new URL('../worker/sim-worker.js', import.meta.url), { type: 'module' },
	);
	worker = started;
	worker.onmessage = (ev) => {
		const m = ev.data;
		if (!messageIsCurrent(m, state.runId)) { overtakenRunEnded(m); return; }
		if (m.type === 'loading') { setLoadingStage(m.stage, m.detail); return; }
		// The run on show brought over from the engine that held it, which has
		// let it go: nothing more is asked of the engine about it.
		if (m.type === 'materialized') {
			if (state.results?.runId === m.id) state.results.engineRun = null;
			return;
		}
		if (m.type === 'pool') { acceptPool(m); return; }
		if (m.type === 'progress') {
			// A sampled run says how many of how many realisations are in,
			// and how far it is along with the ones it is solving -- which is
			// what the time it has left is worked out from.
			if (m.of) noteRealisations(m.realisation, m.of, m.fraction);
			setProgress(m.fraction, m.at);
			return;
		}
		// Its outputs come a block at a time, and are listed again here (../sim/byblock.js).
		if (m.type === 'done') {
			const payload = unpackPayload(m.payload);
			keepTimed(payload);
			acceptResults(payload, m.replayed ?? null, m.log ?? null);
			return;
		}
		if (m.type === 'prob-bands') { acceptProbBands(m); return; }
		if (m.type === 'prob-categories') { acceptCategories(m); return; }
		if (m.type === 'prob-summary') { acceptSummary(m); return; }
		if (m.type === 'tornado') { acceptTornado(m); return; }
		if (m.type === 'tornado-table') { acceptTornadoTable(m); return; }
		if (m.type === 'gsa') { acceptGsa(m); return; }
		if (m.type === 'gsa-table') { acceptGsaTable(m); return; }
		if (m.type === 'sweep') { acceptSweep(m); return; }
		if (m.type === 'sweep-table') { acceptSweepTable(m); return; }
		if (m.type === 'probabilistic-done') { acceptProbabilistic(m.payload, m.id, { opened: !!m.opened }); return; }
		if (m.type === 'sample-refused') {
			flash(`The probabilistic run saved with this file could not be read back: ${m.message} `
				+ 'The run beside it opened.', 'warn');
			return;
		}
		if (m.type === 'prob-matrix') { acceptProbMatrix(m); return; }
		if (m.type === 'variables') { acceptVariables(m); return; }
		if (m.type === 'flows') {
			if (m.seq === flowsSeq) {
				flowsAsked = false;
				if (m.ok) flowsOpen?.show(m.account);
				else flowsOpen?.failed(m.message ?? 'The account could not be worked out.');
			}
			return;
		}
		if (m.type === 'holdings') { acceptHoldings(m); return; }
		if (m.type === 'profile' || m.type === 'scene-flows') { acceptReading(m); return; }
		if (m.type === 'scene-spread') { acceptReading(m, state.prob); return; }
		if (m.type === 'prob-hist') { acceptHistograms(m); return; }
		if (m.type === 'prob-points') { acceptPoints(m); return; }
		if (m.type === 'reused') { acceptReuseRefused(m); return; }
		if (m.type === 'sensitivity') { acceptSensitivity(m); return; }
		if (m.type === 'jacobian-pattern') { acceptJacobianPattern(m); return; }
		if (m.type === 'jacobian-check') { acceptJacobianCheck(m); return; }
		if (m.type === 'jacobian-progress') { acceptJacobianProgress(m); return; }
		if (m.type === 'question-failed') { questionFailed(m); return; }
		if (m.type === 'local-sensitivity') { acceptLocalSensitivity(m); return; }
		if (m.type === 'columns') { acceptColumns(m); return; }
		if (m.type === 'columns-failed') { if (columnsFailed(state.results, m)) showError(m); return; }
		if (m.type === 'sums') { if (takeSums(state.results, m)) renderAppResults(); return; }
		if (m.type === 'sums-failed') { if (sumsFailed(state.results, m)) showError(m); return; }
		if (m.type === 'dataset') { datasetWaiting?.(m); return; }
		if (m.type === 'keep-on-engine') { keepWaiting?.(m); return; }
		if (m.type === 'sample-entries') { sampleWaiting?.(m); return; }
		// The selected scenario failing is the model failing: the scenarios
		// beside it are the same model, and are stopped rather than left to
		// fail one by one.
		if (m.type === 'error') {
			stopScenarios();
			letGoAsItFailed(state.results, m);
			setRunning(false);
			showError(m);
		}
	};
	worker.onerror = (e) => {
		stopScenarios();
		// A worker that has failed is not one to post the next run to: left
		// installed, every Run after a module that would not link went into
		// the void and the interface sat lit with nothing coming. Replaced on
		// the next `ensureWorker`, as after a Stop -- and gone before the
		// interface is let out of the run, which may start the one owed.
		if (worker === started) dropWorker(STOPPED); else started.terminate();
		setRunning(false);
		// No message is what a worker that could not load says: one of its
		// files did not arrive. The next Run starts a new one (see below).
		// One with a message is a mistake in the program, met where nothing
		// was there to catch it: `Uncaught TypeError: …`.
		showError(faultOf(e) ?? {
			name: 'WorkerError',
			message: 'The simulation worker could not start: a file it needs did not '
				+ 'load. Press Run to try again.',
		});
	};
	return worker;
}

/**
 * Whoever is waiting for the worker to hand over the run as bytes.
 *
 * One at a time: Save is a dialog and a write, and a second Save started while
 * the first is still marshalling eighty megabytes is a thing to refuse rather
 * than to queue.
 */
let datasetWaiting = null;

/**
 * The current run as the parts of a results archive.
 *
 * The states are in the worker, so this is a round trip -- and the buffers come
 * back transferred rather than copied, which on a large model is the difference
 * between one eighty-megabyte allocation and two.
 *
 * @returns {Promise<Array<{name: string, bytes: Uint8Array}>>}
 */
/** What the page's worker says to the run on show kept on its engine, waited for; null while nothing is asked. */
let keepWaiting = null;

/**
 * Has the page's worker ask the engine that holds the run on show to keep it
 * beside the next ones: `{ok, handle, data}` -- the engine's id for the run
 * kept and all its archive held but the states -- or `{ok: false, here}` where
 * no engine keeps it, and the run is to be written out instead.
 */
function requestKeepOnEngine(runId) {
	if (!worker || state.results?.detached) return Promise.reject(new Error(`${whyGone(state.results)} Run it again.`));
	if (keepWaiting) return Promise.reject(new Error('A run is being kept already.'));
	return new Promise((resolve, reject) => {
		const timer = setTimeout(() => {
			keepWaiting = null;
			reject(new Error('The worker did not answer in time.'));
		}, DATASET_WAIT);
		keepWaiting = (m) => {
			clearTimeout(timer);
			keepWaiting = null;
			resolve(m);
		};
		worker.postMessage({ type: 'keep-on-engine', id: runId });
	});
}

function requestDataset(inner, { raw, results: r, log } = { raw: state.raw, results: state.results, log: runLogFor() }) {
	if (r?.local) {
		// No worker in this run: the results are right here, so the file can be
		// written without asking anybody. `?mainthread`, or a browser with no
		// Worker.
		return import('../io/dataset.js').then(({ datasetEntries }) => datasetEntries({
			project: raw,
			results: r.local.results,
			inner,
			stamp: new Date().toISOString(),
			log: log.split('\n'),
		}));
	}
	if (!worker || r?.detached) {
		return Promise.reject(new Error(`${whyGone(r)} Run it again and save from that.`));
	}
	if (datasetWaiting) {
		return Promise.reject(new Error('A save is already in progress.'));
	}
	return new Promise((resolve, reject) => {
		const timer = setTimeout(() => {
			datasetWaiting = null;
			reject(new Error('The worker did not answer in time.'));
		}, DATASET_WAIT);
		datasetWaiting = (m) => {
			clearTimeout(timer);
			datasetWaiting = null;
			if (m.ok) resolve(m.parts);
			else if (m.gone) reject(new Error(`${whyGone({ detached: REPLACED })} Run it again and save from that.`));
			else reject(new Error(m.why ?? 'The run could not be written out.'));
		};
		worker.postMessage({
			type: 'dataset',
			id: r.runId,
			project: raw,
			inner,
			stamp: new Date().toISOString(),
			// The run's own account, so an archive says what it is without
			// this page: which solver, which tolerances, what was held.
			log: log.split('\n'),
		});
	});
}

/** Long enough for a landscape model's eighty megabytes, short enough to end. */
const DATASET_WAIT = 120000;

/** Whoever is waiting for the worker to hand over the sample as bytes, one at a time. */
let sampleWaiting = null;

/**
 * The probabilistic run on screen as the entries of an archive's
 * `results/sample/` -- see ../io/dataset.js. The realisations are in the
 * worker that ran them, and come back copied out of the arrays it holds them
 * in, so the sample stays there to be asked about. `series: false` asks for
 * them without the series where an engine holds the sample, for serve.py to
 * take from there (`saveOnEngine`); `engine` is then the id it is held under,
 * and null where the sample is here and its series came with the rest.
 *
 * @param {{series?: boolean}} [opts]
 * @returns {Promise<{parts: Array<{name: string, bytes: Uint8Array|null, size?: number}>, engine: string|null}>}
 */
function requestSampleEntries(prob, { series = true } = {}) {
	if (!worker || !prob || prob.detached) {
		return Promise.reject(new Error(`${whyGone(prob, 'probabilistic run')} Run it again and save from that.`));
	}
	if (sampleWaiting) return Promise.reject(new Error('A save is already in progress.'));
	return new Promise((resolve, reject) => {
		const timer = setTimeout(() => {
			sampleWaiting = null;
			reject(new Error('The worker did not answer in time.'));
		}, DATASET_WAIT);
		sampleWaiting = (m) => {
			// An answer about some other sample is not this one's; one that names
			// none is about whichever was waited for (`workerGone`).
			if (m.id != null && m.id !== prob.runId) return;
			clearTimeout(timer);
			sampleWaiting = null;
			if (m.ok) resolve({ parts: m.parts, engine: m.engine ?? null });
			else reject(new Error(m.why ?? 'The probabilistic run could not be written out.'));
		};
		worker.postMessage({ type: 'sample-entries', id: prob.runId, stamp: new Date().toISOString(), series, drawn: prob.drawn });
	});
}

/**
 * Whether the sample on screen can go into an archive with the run, and what
 * it would come to: null with no sample, `{ ok: false, why }` where it cannot.
 *
 * Only a sample of the model at its own values: one of an app's controls is
 * of a model the file does not hold. And only one that fits -- see
 * `MOST_SAMPLE_BYTES`.
 */
function sampleSaveFacts(prob = currentProb()) {
	if (!prob) return null;
	const kept = (prob.outputs ?? []).filter((o) => !o.varied).length;
	const bytes = sampleBytes({
		kept,
		times: prob.t?.length ?? 0,
		iterations: prob.iterations ?? 0,
		inputs: prob.inputs ?? prob.plan?.length ?? 0,
		precision: prob.precision,
	});
	const facts = { ok: true, why: null, bytes, iterations: prob.iterations ?? 0, kept };
	if (prob.detached) return { ...facts, ok: false, why: whyGone(prob, 'probabilistic run') };
	if (prob.app || prob.preview != null) {
		return { ...facts, ok: false, why: 'It is a run at an app’s controls, not at the model’s own values.' };
	}
	if (bytes > MOST_SAMPLE_BYTES) {
		return {
			...facts, ok: false,
			why: `At ${sizeText(bytes)} it is more than an archive written here can hold `
				+ `(${sizeText(MOST_SAMPLE_BYTES)}). Save → Realisations writes it as HDF5.`,
		};
	}
	return facts;
}

/**
 * Why results are held no more, as `detached` says it of a run -- the one on
 * show, a scenario's, one beside it -- and of the sample: the worker that had
 * them was ended, by a Stop or by a fault of its own; the page let go of them as
 * it was left (`letRunsGo`); the engine that held them has let them go; a later
 * run took their place, or made the worker let go of them and then failed; or the
 * model they are of is not the one here any more.
 * What is drawn of them stays, which is right, but a series not fetched before has
 * nowhere to come from.
 */
const STOPPED = 'stopped';
const LEFT = 'left';
const ENGINE_GONE = 'engine';
const REPLACED = 'replaced';
const FAILED = 'failed';
const CLOSED = 'closed';

/** The same in a sentence, of `what`: the run, or the probabilistic run. */
function whyGone(r, what = 'run') {
	if (r?.detached === LEFT) return `The ${what} was let go when the page was left.`;
	if (r?.detached === ENGINE_GONE) return `${ENGINE_NAMES[r.engine] ?? 'The engine'} no longer holds the ${what}.`;
	if (r?.detached === REPLACED) return `The ${what} has been replaced by a later one.`;
	if (r?.detached === FAILED) return `The ${what} made way for a later one, which failed.`;
	if (r?.detached === CLOSED) return `The ${what} is of a model that is no longer open.`;
	return `The worker that held the ${what} has ended.`;
}

/**
 * Results nothing can be asked of from now on: marked with why -- the first
 * reason stands -- and whatever waited on a series of them, a sum or a reading
 * told, since nobody will answer it. Results in this thread (`local`) have no
 * worker to lose.
 */
function letGoOf(r, why) {
	if (!r || r.local) return;
	r.detached ??= why;
	r.worker = null;
	r.asked?.clear();
	r.sumsAsked?.clear();
	r.sumsOnce?.clear();
	const gone = new Error(whyGone(r));
	const waiting = [...(r.onColumns ?? []), ...[...(r.onSums?.values() ?? [])].flat()];
	r.onColumns = [];
	r.onSums?.clear();
	for (const done of waiting) done(gone);
	endReadings(r);
}

/**
 * A run failed, as `m` says. Its worker lets go of the run before where it needs
 * the room, so that `r`, still on show, may have nobody to answer for it: what is
 * drawn stays, and what waited for more of it hears why none comes.
 */
function letGoAsItFailed(r, m) {
	if (!r || r.local || r.detached || m.holds === r.runId) return;
	letGoOf(r, FAILED);
	drawAgain();
}

/**
 * A run ended that another was begun over -- one behind a window, as an analysis
 * was started from it. Nobody waits for its answer, but the worker holds it in
 * place of the run on show, or holds neither where it failed.
 */
function overtakenRunEnded(m) {
	if (m.type === 'error') { letGoAsItFailed(state.results, m); return; }
	const r = state.results;
	if (m.type !== 'done' || !r || r.local || r.detached || r.runId === m.id) return;
	letGoOf(r, REPLACED);
	drawAgain();
}

/**
 * The sample held no more, in the same way. What its realisations have given
 * already stays: its bands, and the pictures and tables made of them. One still
 * waited for says why there is none (`noSample`).
 */
function letSampleGo(why) {
	const { prob } = state;
	if (!prob) return;
	prob.detached ??= why;
	endReadings(prob);
	if (state.hist?.asking) state.hist = null;
	for (const slot of POINTS) if (state[slot]?.asking) state[slot] = null;
	for (const wait of probMatrixWaits.values()) wait.resolve(null);
	probMatrixWaits.clear();
}

/**
 * The page's worker is gone, and what it held and was asked with it: the run on
 * show and the sample are marked, and whoever waits for an answer is told, since
 * nothing else will answer.
 */
function workerGone(why) {
	letGoOf(state.results, why);
	letSampleGo(why);
	const run = whyGone({ detached: why });
	const sample = `${whyGone({ detached: why }, 'probabilistic run')} Run it again for that.`;
	datasetWaiting?.({ ok: false, why: `${run} Run it again and save from that.` });
	sampleWaiting?.({ ok: false, why: sample });
	keepWaiting?.({ ok: false, message: `${run} Run it again.` });
	if (variablesWaiting) acceptVariables({ id: variablesWaiting.id, ok: false, message: 'The worker was stopped before it had answered.' });
	if (flowsAsked) { flowsAsked = false; flowsOpen?.failed(`${run} Run it again, then look.`); }
	if (holdings.pending) { askHoldings(); renderHoldings(); }
	if (generated.busy) jacobianFailed(why === LEFT ? 'It was stopped when the page was left.' : 'It was stopped.');
	distModal?.failed(sample);
	sensModal?.failed(sample);
	torModal?.failed(RUNS_GONE);
	gsaModal?.failed(RUNS_GONE);
	sweepModal?.letGo();
	// The pictures and the tables may have waited on it too. On a page being left
	// they are drawn again when it is back.
	if (why !== LEFT) drawAgain();
}

/** The chart, the table and the app's results once more, where something they waited for is not coming. */
function drawAgain() {
	if (!state.results) return;
	renderChart();
	renderTable();
	renderAppResults();
}

/** Ends the page's worker, if there is one, and all that was asked of it. */
function dropWorker(why) {
	const going = worker;
	if (!going) return;
	worker = null;
	going.terminate();
	workerGone(why);
}

/**
 * Said once of results whose worker is gone, when a series not yet worked
 * out is asked of them: why, and what brings them back.
 */
function sayDetached(r) {
	if (r.saidDetached) return;
	r.saidDetached = true;
	let said = 'Some series were not worked out before the run was stopped. Run again to see them.';
	if (r.detached === ENGINE_GONE) {
		said = `Some series were not fetched before, and ${whyGone(r).replace(/^The/, 'the')} Run again to see them.`;
	} else if (r.detached === FAILED) {
		said = 'Some series were not worked out before this run made way for the next one, which failed. Run again to see them.';
	} else if (r.detached === LEFT) {
		said = 'Some series were not worked out before the page was left, which let its runs go: '
			+ 'run the model again to see them.';
		// A run beside comes back by being kept or opened again, not by a run.
		// Said after the run on show's, which a series picked asks first, so the
		// one that stands says both.
		if (r.stored) said += ' A run beside it comes back when it is kept or opened again.';
	}
	flash(said, 'warn');
}

/**
 * What is typed and not in the model yet, put into it before the model is run or
 * saved: the box with the caret, which is read when it is left, and the text of
 * the JSON tab, which is the model once it is applied. A press on a button has
 * the box read by itself; a key does not.
 *
 * @param {string} otherwise  what is not done where the text cannot be applied
 * @param {boolean} [run]     whether a run follows of itself, as after any edit
 * @returns {boolean} whether it could be taken as it was typed
 */
function takeIn(otherwise, run = state.autoRun) {
	const on = document.activeElement;
	const taken = takeTyped(partOf(on));
	if (state.tab !== 'model' || !jsonEd?.dirty()) return taken;
	// Not over what has been changed in the same place since: that is taken
	// back by a press on Apply, where the line over the text says so.
	if (modelEditor.moved) {
		if (on !== $('#json')) return taken;
		flash(`The same place in the model has been changed since this text was edited. ${otherwise} `
			+ 'Apply takes that change back; Drop the edit keeps it.', 'warn');
		return false;
	}
	return applyModelEditor({ run, otherwise }) && taken;
}

/** Runs the model with what is typed in it, as pressing Run does: from a key, and from the JSON tab. */
function runNow() {
	if (takeIn('Nothing was run.', false)) runSimulation({ manual: true });
}

/** Saves it with what is typed in it. A box that has another number of its own is saved as it says. */
function saveNow(save) {
	if (notHereYet()) return;
	const text = document.activeElement === $('#json');
	if (takeIn('Nothing was saved.') || !(state.tab === 'model' && jsonEd?.dirty()) || (modelEditor.moved && !text)) save();
}

/**
 * @param {{manual?: boolean, substitute?: Array<{key: string, value: number}>, app?: Array, preview?: object}} [opts]
 *   `manual` for a press of Run or ⌘Enter, as against the auto-run timer -- the
 *   difference being whether a refusal is worth saying out loud; `substitute`
 *   for other values than the model's, and `app` for those of the app's controls
 * @returns {'begun'|'waits'|'refused'} whether it is going, is to be when the
 *   run that is going is over, or cannot be made, which has been said
 */
function runSimulation(opts = {}) {
	// Remembered, and whether it was asked for by hand: ⌘Enter during a
	// long run with auto-run off used to be forgotten the moment the run
	// ended, since only the timer's wish was honoured.
	if (state.running) {
		runWanted = { ...opts, manual: !!opts.manual || !!runWanted?.manual };
		return 'waits';
	}
	// No model yet: the one the address names is still on its way. A run asked
	// for by hand is owed; the auto-run timer's has nothing to wait for.
	if (!state.raw) {
		if (opts.manual) runOnArrival = true;
		return 'waits';
	}
	// A model the scan has already objected to is not handed to the solver.
	// It would fail in the same way and say so a second time in slightly
	// different words -- `Project` says "greater than zero (got 0)" where the
	// scan says "greater than zero" -- and two lines for one mistake makes the
	// reader look for a second mistake.
	if (state.problems.length) {
		clearTimeout(autoRunTimer);
		autoRunTimer = null;
		renderStaleness();
		if (opts.manual) {
			flash(state.problems.length === 1
				? 'The model has a problem that has to be fixed before it can run.'
				: `The model has ${state.problems.length} problems that have to be `
					+ 'fixed before it can run.', 'warn');
		}
		return 'refused';
	}
	// A preview runs against a *copy* with other values in it, which is how
	// "show me what these give" can be answered without editing anything. Any
	// ordinary run clears it: the next thing the reader asks for is about the
	// model, not about the preview. An app's run is the same thing with its
	// controls' values in the copy (`opts.app`, see `runApp`).
	if (!opts.substitute && !opts.app) state.preview = null;
	let project;
	try {
		// With its lists of values read in, where it keeps them in a data file.
		const raw = opts.substitute || opts.app
			? (() => {
				const copy = structuredClone(engineRaw());
				if (opts.substitute) ed.writeValues(copy, opts.substitute);
				if (opts.app) appIn.applyInputs(copy, opts.app);
				return copy;
			})()
			: engineRaw();
		project = new Project(structuredClone(raw));
		state.project = project;
		// What the run will produce, for the progress bar to count against.
		// Worked out once here rather than per report: on a series grid it is
		// a few hundred numbers, and the bar is told a clock forty times a
		// second. A two-point grid -- the solver's own steps -- says nothing
		// about how far along a run is, so `setProgress` keeps the fraction.
		state.grid = project.timeGrid();
		state.gridAt = 0;
	} catch (e) {
		clearTimeout(autoRunTimer);
		autoRunTimer = null;
		showError(errorParts(e));
		return 'refused';
	}
	clearError();
	// What the run is at, set only now that it is going: a run refused above --
	// a model with a problem, a copy that would not load -- must not leave the
	// results on screen described as a run at other values than they are of.
	if (opts.app) state.preview = opts.preview ?? null;
	else if (opts.substitute) state.preview = opts.substitute;
	setRunning(true);
	// Asked for by hand, with a sample up: the reader has pressed *Run once*
	// and is waiting to see what one run gives, so when it is here the Chart
	// goes back to the curves and draws that run beside those of the thousand
	// behind it, and the Table has its rows (`acceptResults`). Not before: one
	// that is stopped or fails leaves both as they were. The sample is kept --
	// it is still a sample of this model, and throwing away a thousand
	// integrations because somebody wanted to see one is not a trade anybody
	// would choose -- and one turn of the control brings it back.
	oweThisRun(!!opts.manual && !opts.under);
	state.primaryBusy = true;
	state.runId += 1;
	// Which model this run is of. Stamped onto the results when they arrive.
	state.runRev = state.rev;
	state.runModel = JSON.stringify(state.raw);
	state.runPreview = state.preview;
	state.runSolver = project.simulation?.solver ?? DEFAULT_SOLVER;
	state.runKey = integrationKeyNow(project);
	clearTimeout(autoRunTimer);
	autoRunTimer = null;

	if (workerAvailable()) {
		// Solved again, or only worked out again. Every expression is computed
		// from `(t, y)` when it is asked for, so a model whose integrating part
		// has not changed still has its states: what is out of date is the
		// algebra over them, and that is a rebuild without a single step. The
		// worker checks the state layout before it trusts this and says so if
		// it will not.
		const key = state.integrationKey;
		// Not across a change of engine: Run with another one chosen is a
		// request for that engine's solve, not for the last one's states.
		const reuse = !!key && !!state.results && !state.results.detached
			&& key === state.runKey && (state.results.engine ?? null) === (engineFor()?.name ?? null);
		state.reusing = reuse;
		hiddenInRun = false;
		ensureWorker().postMessage({
			type: reuse ? 're-evaluate' : 'run',
			id: state.runId,
			// Over whose states.
			of: reuse ? state.results.runId : null,
			project: project.toJSON(),
			// The cores this run may split its model over, if it does: see
			// `splitShare`. And what its solves have been timed to take.
			cores: splitShare(),
			workers: workerLimit(),
			...splitKnowledge(),
			// Solved on an engine on this machine, where one is chosen. Not a
			// re-evaluation: that is algebra over states already here.
			engine: reuse ? null : engineFor(),
		});
		// And the scenarios chosen to run beside this one, each in a worker of
		// its own. Not for a preview: that is this scenario at values the model
		// does not hold, and a line of another scenario at the values it does
		// would be drawn beside it as if the two were comparable.
		if (opts.substitute || opts.app) stopScenarios({ all: true });
		else startScenarios();
	} else {
		state.reusing = false;
		// One thread, so one run: the scenarios beside it need workers.
		if (otherScenarios(state.raw, state.scenarioChoice).length && !runSimulation.saidMainThread) {
			runSimulation.saidMainThread = true;
			flash('Only the selected scenario runs here: running several at once needs '
				+ 'the browser\u2019s workers, which this page is not using.', 'warn');
		}
		runOnMainThread(project, state.runId);
	}
	return 'begun';
}

// --- scenarios run together ------------------------------------------------------

/**
 * The runs of the scenarios beside the selected one that belong with the
 * results on screen: finished, of the model revision those results are of, and
 * -- unless `hidden` is false -- not switched off in the legend. In the
 * model's scenario order. None beside a replayed realisation or a preview,
 * which are not the model at its own values, while every scenario's run is.
 */
function shownScenarioRuns({ hidden = true } = {}) {
	const r = state.results;
	if (!r || r.replayed != null || r.preview) return [];
	const out = [];
	for (const name of otherScenarios(state.raw, state.scenarioChoice)) {
		const e = state.scenarioRuns.get(name);
		if (!e?.r || e.r.rev !== r.rev) continue;
		if (hidden && state.hiddenScenarios.has(name)) continue;
		out.push(e);
	}
	return out;
}

/**
 * The scenario runs the chart draws: those of `shownScenarioRuns`, while the
 * chart's line is the model's own run. Through a sample the line is a median
 * or a mean of realisations, and a scenario's deterministic run beside it
 * would be a different kind of number drawn as if it were the same one; the
 * table and the exports, which are of the runs, still carry them.
 */
function chartScenarioRuns(opts = {}) {
	if (currentProb()) {
		const keys = linesOn().map((l) => l.key);
		if (!(keys.length === 1 && keys[0] === 'single')) return [];
	}
	return shownScenarioRuns(opts);
}

/** The runs of the scenarios chosen beside the selected one, in the model's order. */
function scenarioRunsNow() {
	return otherScenarios(state.raw, state.scenarioChoice)
		.map((name) => state.scenarioRuns.get(name) ?? { name, r: null });
}

/** Whether a scenario beside the selected one is running, or waiting to. */
function scenariosBusy() {
	for (const e of state.scenarioRuns.values()) if (e.running || e.queued) return true;
	return false;
}

/**
 * A worker of its own for one scenario, answering to that scenario's entry.
 *
 * The same simulation worker the selected scenario runs in, asked the same
 * things -- `run`, `re-evaluate`, `columns` -- so a scenario's results are
 * held and read exactly as the selected one's are, in the worker that made
 * them.
 */
function scenarioWorker(entry) {
	const w = new Worker(new URL('../worker/sim-worker.js', import.meta.url), { type: 'module' });
	w.onmessage = (ev) => acceptScenarioMessage(entry, ev.data);
	w.onerror = (e) => {
		if (entry.worker === w) entry.worker = null;
		letGoOf(entry.r, STOPPED);
		try { w.terminate(); } catch { /* it has failed; this is tidying */ }
		failScenario(entry, whyOf(faultOf(e) ?? e, 'its worker failed'));
	};
	return w;
}

function acceptScenarioMessage(entry, m) {
	// A scenario that has been dropped since its worker was asked.
	if (state.scenarioRuns.get(entry.name) !== entry) return;
	if (m.type === 'columns') { acceptScenarioColumns(entry, m); return; }
	if (m.type === 'sums') { if (takeSums(entry.r, m)) renderAppResults(); return; }
	if (m.type === 'columns-failed' || m.type === 'sums-failed') {
		if ((m.type === 'sums-failed' ? sumsFailed : columnsFailed)(entry.r, m)) {
			flash(`The scenario \u2018${entry.name}\u2019 is not all here: ${whyOf(m, 'a series of it could not be had')}`, 'warn');
		}
		return;
	}
	if (m.id !== entry.runId) return;
	if (m.type === 'loading') { entry.stage = m.stage; paintProgress(); return; }
	if (m.type === 'progress') {
		entry.fraction = gridFraction(entry, m.fraction, m.at);
		paintProgress();
		return;
	}
	if (m.type === 'done') {
		const payload = unpackPayload(m.payload);
		keepTimed(payload);
		acceptScenario(entry, payload);
		return;
	}
	if (m.type === 'reused') {
		// Refused, as `acceptReuseRefused` is for the selected scenario: the
		// states moved after all, so it is solved.
		if (m.ok) return;
		entry.key = null;
		entry.nextKey = null;
		entry.worker?.postMessage({
			type: 'run', id: entry.runId, project: entry.project,
			cores: splitShare(), workers: workerLimit(), engine: scenarioEngine(entry.name),
			...splitKnowledge(),
		});
		return;
	}
	if (m.type === 'error') {
		letGoAsItFailed(entry.r, m);
		failScenario(entry, whyOf(m, 'it failed'));
	}
}

/**
 * Queues every chosen scenario for the run that has just started, and lets go
 * of the ones no longer chosen.
 */
function startScenarios() {
	const want = otherScenarios(state.raw, state.scenarioChoice);
	for (const name of [...state.scenarioRuns.keys()]) if (!want.includes(name)) dropScenario(name);
	for (const name of want) queueScenario(name);
	pumpScenarios();
}

/**
 * Makes scenario `name` ready to run as part of the run now in progress.
 *
 * Worked out again or solved again, like the selected scenario: a scenario
 * whose integrating part has not changed since its last run keeps its states
 * and has only the algebra over them worked out afresh (`re-evaluate`), which
 * its worker checks before it trusts.
 */
function queueScenario(name) {
	let entry = state.scenarioRuns.get(name);
	if (!entry) {
		entry = { name, worker: null, r: null, key: null };
		state.scenarioRuns.set(name, entry);
	}
	// A run of it still going is of a model that has since changed, and a
	// solve is not interrupted by a message: the worker goes with it.
	if (entry.running && entry.worker) {
		try { entry.worker.terminate(); } catch { /* gone already */ }
		entry.worker = null;
		letGoOf(entry.r, STOPPED);
	}
	let project;
	try {
		project = new Project(scenarioModel(engineRaw(), name));
	} catch (e) {
		entry.queued = false;
		entry.running = false;
		entry.error = e.message ?? String(e);
		return;
	}
	const key = integrationKeyNow(project);
	entry.project = project.toJSON();
	entry.nextKey = key;
	// And of the same engine: another engine's states are another solve.
	entry.reuse = !!key && key === entry.key && !!entry.r && !entry.r.detached && !!entry.worker
		&& (entry.r.engine ?? null) === (engineFor()?.name ?? null);
	entry.runId = state.runId;
	entry.rev = state.runRev;
	entry.queued = true;
	entry.running = false;
	entry.fraction = 0;
	entry.gridAt = 0;
	entry.stage = null;
	entry.error = null;
}

/**
 * Starts as many of the waiting scenarios as there are cores for. The
 * selected scenario counts while it is running; the rest start as others
 * finish. See `runsAtOnce`.
 */
function pumpScenarios() {
	const most = runsAtOnce(chosenCores(), machineCores());
	let going = (state.primaryBusy ? 1 : 0)
		+ [...state.scenarioRuns.values()].filter((e) => e.running).length;
	for (const name of otherScenarios(state.raw, state.scenarioChoice)) {
		if (going >= most) break;
		const entry = state.scenarioRuns.get(name);
		if (!entry?.queued) continue;
		entry.queued = false;
		entry.running = true;
		going++;
		try {
			entry.worker ??= scenarioWorker(entry);
		} catch (e) {
			failScenario(entry, whyOf(e, String(e)));
			continue;
		}
		// On the engine chosen beside Run, where there is one: it takes the
		// scenarios one after another.
		entry.worker.postMessage({
			type: entry.reuse ? 're-evaluate' : 'run', id: entry.runId, of: entry.reuse ? entry.r.runId : null, project: entry.project,
			cores: splitShare(), workers: workerLimit(), engine: scenarioEngine(entry.name),
			...splitKnowledge(),
		});
	}
}

/**
 * How many cores one run may split its model over: the cores a run of the
 * page may have, shared between the runs going at once -- the selected
 * scenario and those beside it -- so that several scenarios each divided into
 * parts do not ask for more threads than the machine has. See `splitWorkers`
 * in ../worker/sim-worker.js, which reads it.
 */
function splitShare() {
	const most = runsAtOnce(chosenCores(), machineCores());
	const runs = Math.min(most, 1 + otherScenarios(state.raw, state.scenarioChoice).length);
	return Math.max(1, Math.floor(most / Math.max(1, runs)));
}

/**
 * What goes with a run for its worker to plan a split by: what this browser
 * has timed the solves of its models to take, whole and in parts, and how it
 * last divided each into parts (./splittimes.js), and whether the page is out
 * of sight as the run starts. A browser holds a tab in the background back,
 * and neither way of solving is then itself: nothing is compared in such a
 * run, and nothing a run times while the page was hidden at any point is kept
 * (`keepTimed`). Its division is kept all the same: it is no timing.
 */
function splitKnowledge() {
	const hidden = document.visibilityState !== 'visible';
	if (hidden) hiddenInRun = true;
	return { splitTimes: splitTimes(), divisions: divisions(), hidden };
}

/** Whether the page has been out of sight since the run now going began. */
let hiddenInRun = false;

/**
 * Keeps what a finished run timed, unless the page was out of sight during
 * it, and how its split divided the model, or lets go of the division kept
 * where it was not split or its split did not work.
 */
function keepTimed(payload) {
	const division = payload?.division;
	if (division) {
		delete payload.division;
		keepDivision(division.name, division.kept ?? null);
	}
	const timed = payload?.splitTimes;
	if (!timed) return;
	delete payload.splitTimes;
	if (!hiddenInRun) keepSplitTimes(timed.key, timed.record);
}

/** A scenario's run is in. */
function acceptScenario(entry, payload) {
	entry.running = false;
	entry.key = entry.nextKey ?? null;
	entry.error = null;
	entry.r = {
		...payload, columns: [], rev: entry.rev, runId: entry.runId,
		scenario: entry.name, worker: entry.worker,
	};
	pumpScenarios();
	finishIfDone();
	renderPicker();
	renderChart();
	renderTable();
	refreshStatus();
}

/** A scenario's run failed. Said, and the rest carry on without it. */
function failScenario(entry, why) {
	entry.running = false;
	entry.queued = false;
	entry.error = why;
	flash(`The scenario \u2018${entry.name}\u2019 did not run: ${why}`, 'warn');
	pumpScenarios();
	finishIfDone();
	refreshStatus();
}

/** Lets go of one scenario's run: its worker, and the results it held. */
function dropScenario(name) {
	const e = state.scenarioRuns.get(name);
	if (!e) return;
	state.scenarioRuns.delete(name);
	const w = e.worker;
	if (w && e.running) {
		// A run on an engine is a job there, which its worker stops when
		// asked -- it waits on the engine rather than solving, so it hears
		// -- before it is ended.
		try { w.postMessage({ type: 'cancel' }); } catch { /* gone already */ }
		setTimeout(() => { try { w.terminate(); } catch { /* gone already */ } }, 200);
	} else {
		try { w?.terminate(); } catch { /* gone already */ }
	}
	forgetEngineRun(e.r);
	letGoOf(e.r, STOPPED);
}

/**
 * Stops the scenarios still running or waiting -- Stop, or the selected
 * scenario failing, which says the model does not run. The ones already in
 * are kept, unless `all`.
 */
function stopScenarios({ all = false } = {}) {
	for (const [name, e] of [...state.scenarioRuns]) {
		if (all || e.running || e.queued) dropScenario(name);
	}
}

/** Ends the run once the selected scenario and every one beside it are in. */
function finishIfDone() {
	if (state.running && !state.primaryBusy && !scenariosBusy()) {
		setRunning(false);
		renderStaleness();
		return;
	}
	paintProgress();
}

/**
 * The scenarios chosen that the results on screen are without, run beside them
 * -- where those are of the model as it stands: at once, or as an analysis or a
 * sample that is going ends (`setRunning`).
 *
 * @returns {boolean} whether there was one to run
 */
function runLackingScenarios() {
	const r = state.results;
	if (!r || r.rev !== state.rev || r.detached || r.replayed != null || state.preview || !workerAvailable()) return false;
	const lacking = otherScenarios(state.raw, state.scenarioChoice).filter((name) => !state.scenarioRuns.has(name));
	if (!lacking.length) return false;
	if (state.running) { scenariosWanted = true; return false; }
	// Runs of their own, beside the results already on screen and under their
	// id, so that they are drawn with them -- which leaves the status line
	// about them standing.
	setRunning(true, { keepStatus: true });
	for (const name of lacking) {
		queueScenario(name);
		const entry = state.scenarioRuns.get(name);
		if (entry) { entry.runId = r.runId; entry.rev = r.rev; }
	}
	pumpScenarios();
	finishIfDone();
	return true;
}

/** A scenario was ticked while an analysis or a sample was going. */
let scenariosWanted = false;

/**
 * The reader has ticked or unticked a scenario to run beside the selected one.
 *
 * Unticked, its run goes. Ticked, it is run now if the results on screen are
 * of the model as it stands, so the comparison is there without running the
 * others again; otherwise it waits for the next run, which is due anyway.
 */
function chooseScenario(name, on) {
	const was = new Set(state.scenarioChoice);
	if (on) was.add(name); else was.delete(name);
	state.scenarioChoice = scenariosToRun(state.raw, was);
	if (!on) {
		dropScenario(name);
		state.hiddenScenarios.delete(name);
		finishIfDone();
	} else if (workerAvailable() && !state.preview) {
		const batch = state.running && (state.primaryBusy || scenariosBusy());
		if (batch && state.runRev === state.rev) {
			// Into the run that is going: the model has not moved since it
			// started, so this scenario is of the same model as the rest.
			queueScenario(name);
			pumpScenarios();
		} else {
			runLackingScenarios();
		}
		// Otherwise the run that is owed -- the model has changed since the
		// results on screen -- takes it with the rest.
	}
	renderSidebar();
	// Back to the chip, which the rebuild replaced: the keyboard would
	// otherwise be dropped on the page after every press.
	[...document.querySelectorAll('#sidebar [data-scenario-run]')]
		.find((b) => b.dataset.scenarioRun === name)?.focus();
	renderChart();
	renderTable();
	refreshStatus();
}

/**
 * The share of a scenario's run that is done, read off the output grid the
 * way the selected scenario's is: points reached, not model time. See
 * `setProgress`.
 */
function gridFraction(entry, fraction, at) {
	const grid = state.grid;
	if (grid && grid.length > 2 && at != null && Number.isFinite(at)) {
		while (entry.gridAt < grid.length && grid[entry.gridAt] <= at) entry.gridAt++;
		return entry.gridAt / grid.length;
	}
	return Math.max(0, Math.min(1, fraction));
}

/**
 * The fingerprint of what this model's states are a function of.
 *
 * Computed from the `Project` rather than the raw model, so that the two sides
 * of a comparison have been through the same normalisation -- an entry folded
 * out of `values_by_nuclide` has to look the same as one written by hand, or
 * every import would appear to be a different model from itself.
 *
 * Wrapped because it can throw: a model mid-edit may not normalise at all, and
 * an unanswerable question here is answered "it changed", which costs a solve
 * and is never wrong.
 */
function integrationKeyNow(project) {
	try {
		return ed.integrationFingerprint(project);
	} catch {
		return null;
	}
}

async function runOnMainThread(project, id) {
	await new Promise((r) => setTimeout(r, 0));
	try {
		const { run, donePayload } = await import('../sim/runner.js');
		// Same wait the worker does, for the same reason. Without it the
		// fallback path -- ?mainthread, or a browser with no Worker -- would be
		// the one place a SciPy solver failed with "the runtime has not been
		// loaded" and no way to load it.
		const { isScipySolver, loadScipy, scipyReady } = await import('../ode/scipy.js');
		if (isScipySolver(project.simulation?.solver) && !scipyReady()) {
			await loadScipy({ onProgress: setLoadingStage });
			if (id !== state.runId) return;
		}
		const results = run(project.toJSON());
		if (id !== state.runId) return;
		const outputs = results.outputs();
		// What the worker would have sent, and the results themselves: with
		// them in this thread, `column` works a series out from them the
		// moment it is asked for.
		acceptResults({ ...donePayload(results, outputs), local: { results, outputs } });
	} catch (e) {
		showError(errorParts(e));
		setRunning(false);
	}
}

function acceptResults(payload, replayed = null, storedLog = null) {
	// The revision these belong to, taken when the run was launched rather
	// than now: an edit made while the solver was working must not be able to
	// pass itself off as included in the answer.
	// And the run they came from, for the columns asked of the worker later:
	// asked under the *current* run's id, a column requested while the next
	// run was in flight was answered from that run's results, or -- after a
	// Stop, which terminates the worker -- not at all, and never asked again.
	// `replayed` says these are one realisation of a probabilistic run, run
	// again in full -- which the status line says, since a curve that is the
	// 734th draw and not the model's values is a different thing to read.
	// The worker answers for these now, and for the ones before them no more: a
	// file being written of those is told.
	letGoOf(state.results, REPLACED);
	state.resultsModel = state.runModel;
	state.results = {
		...payload, rev: state.runRev ?? state.rev, runId: state.runId, replayed, storedLog,
		// Its unit of time and its hour, for what is said of it later.
		timeUnit: state.runUnit ?? modelTimeUnit(), madeAt: new Date(),
		// What these are a run *at*: the model's own values, a preview of
		// other values, or an app's controls. A replayed realisation is at the
		// values it drew, and the rest at what its sample was taken at.
		preview: state.runPreview ?? null,
	};
	// What this run warns about, in place of the last run's: see `runWarnings`.
	const hadWarnings = state.runWarnings.length > 0;
	state.warnNames.clear();
	state.runWarnings = [
		...(Array.isArray(payload.stats?.farfield) ? payload.stats.farfield : []),
		...(Array.isArray(payload.stats?.layers) ? payload.stats.layers : []),
	];
	if (hadWarnings || state.runWarnings.length) remark();
	// What the next edit will be compared against. Taken from the model this
	// run was of, not the one on screen, for the same reason `rev` is.
	state.integrationKey = state.runKey ?? null;
	state.lastSolveMs = payload.timing.solveMs;
	state.lastSolveSolver = state.runSolver ?? null;
	state.dirty = state.results.rev !== state.rev;
	reconcileSelection();
	if (state.curvesOwed) {
		state.chartMode = 'time';
		// Turned on, not switched to: the three lines can be up together, and
		// silently clearing the reader's other two to show this one would be
		// answering a question they did not ask.
		state.chartLines = { ...state.chartLines, single: true };
	}
	if (state.rowsOwed) {
		state.tableMode = 'time';
		state.tableSeries = 'run';
	}
	renderResults();
	renderAppResults();
	if (!state.results.preview || replayed != null) markNews(true);
	followAppRun();
	setStatus(payload);
	clearError();
	// In, but the run is not over while a scenario beside it is still going:
	// that one's slot passes to a scenario waiting for a core, and the
	// interface stays in its running state until the last is in.
	state.primaryBusy = false;
	pumpScenarios();
	finishIfDone();
	updateDirtyBadge();
	// The run on the model is this one from now on: asked for again, the last
	// one's left in view until the answer is in.
	if (holdings.on) askHoldings();
	renderStaleness();
}

/** The status line again, for a scenario that has come in beside the results. */
function refreshStatus() {
	if (state.results) setStatus(state.results);
}

/**
 * Asks what a probabilistic run should do, then does it.
 *
 * The plan is worked out on the page rather than in the worker because the
 * dialog needs it before anything is started -- how many values would be
 * drawn, and from what. On a large model that is a build, which is why the
 * dialog is opened from a button and not from a hover.
 */
/**
 * How many series the model's endpoint list comes to, or null.
 *
 * Needs a run to answer: an endpoint is a block, and how many series a block is
 * depends on the index lists it carries, which is a fact about the built
 * system rather than the file. With no results yet the dialog falls back to
 * counting the endpoints, which is right for a model with no index lists and
 * an under-estimate otherwise -- it said 305 MB for a run the worker then
 * refused at 1.2 GB, because `Dose` is four series and not one.
 */
/**
 * Every series this model would report, whether or not it has been run.
 *
 * A run's own outputs where there is one; otherwise the same list worked out
 * from the layout, which exists as soon as the model builds. That is what lets
 * the endpoint picker and the cost line in the probabilistic dialog say
 * anything at all before a run -- and saying it before is the point, since
 * choosing endpoints is how a run is stopped from keeping 831,314 series.
 *
 * Cached against the model's revision: building is the expensive half (a
 * couple of seconds on a landscape model), and both callers ask on every
 * redraw of their dialog. A model that will not build answers null, which is
 * the same answer as "not run yet" and is handled the same way.
 */
let builtOutputs = { rev: -1, outputs: null };
function outputsNow() {
	if (state.results?.outputs?.length) return state.results.outputs;
	if (builtOutputs.rev === state.rev) return builtOutputs.outputs;
	let outputs = null;
	try {
		const project = new Project(structuredClone(engineRaw()));
		outputs = outputsOf(buildSystem(project), project);
	} catch {
		// Not reported here: this is called to fill in a number, and the two
		// dialogs that call it say their own piece about a model that will not
		// build.
		outputs = null;
	}
	builtOutputs = { rev: state.rev, outputs };
	return outputs;
}

function endpointSeriesCount() {
	const outs = outputsNow();
	if (!outs?.length) return null;
	const want = new Set(ed.endpoints(state.raw));
	if (!want.size) return null;
	let n = 0;
	for (const o of outs) if (want.has(o.block ?? o.label ?? '')) n++;
	return n;
}

/**
 * What a run that samples would vary, from the model as the engine has it:
 * the plan, or null where there is no asking for one -- a run is going, or
 * the model does not build. Either is said in a line of its own: `showError`
 * puts a fault in the strip, and where the strip already carries the same one
 * it puts it nowhere, so without the line the button would seem to do nothing.
 * `what` opens that line: "A tornado".
 */
function planFor(what) {
	if (state.running) { flash('A run is already going. Stop it first.', 'warn'); return null; }
	try {
		return samplingPlan(new Project(structuredClone(engineRaw())));
	} catch (e) {
		showError(errorParts(e));
		flash(`${what} needs a model that builds. ${whyOf(e, String(e))}`, 'warn');
		return null;
	}
}

function openProbabilistic() {
	const plan = planFor('A probabilistic run');
	if (!plan) return;
	// A model whose only dice are disruptive events still has realisations
	// to run: `hasDistributions` counts those, as the button above does.
	if (!plan.length && !ed.hasDistributions(state.raw)) {
		flash('No parameter in this model has a distribution to sample.', 'warn');
		return;
	}
	const leftOut = ed.leftOutOfRun(state.raw);
	openProbabilisticDialog({
		// What can be drawn; and beside it what has a distribution and keeps
		// the model's value all the same.
		plan: plan.filter((e) => !undrawable(e.spec)),
		undrawn: ed.distributionFaults(state.raw).filter((f) => f.held && !leftOut.has(f.name)),
		// Only where there is one to throw away.
		onDiscard: currentProb() ? () => discardProb() : null,
		simulation: state.raw.simulation ?? {},
		// What one run produces, from the run that has already happened where
		// there is one: this is a question about the model, not about the
		// distributions, so a deterministic result answers it exactly. Less
		// the parameters, which a sample never holds as curves: the ones it
		// varies are kept as their draws, and the rest do not vary.
		series: (outputsNow() ?? []).filter((o) => ed.canBeEndpoint(o.kind)).length,
		// The times, though, are the grid's and not that run's: every
		// realisation is reported on the grid (runProbabilistic), and a run
		// that also keeps the solver's own points has many more. Counting
		// those put a large sample at ten times what the run would hold, and
		// refused a run that fits.
		times: timesOfModel().length,
		lastSolveMs: state.lastSolveMs || null,
		endpoints: ed.endpoints(state.raw),
		// What those endpoints come to in series, which is what decides the
		// size: they are block names, and a block indexed by four nuclides is
		// four of them.
		endpointSeries: endpointSeriesCount(),
		// What the worker will do with it, worked out the same way it works it
		// out, so the estimate on screen is the estimate that will be met.
		// Without a measured build the page cannot know whether the worker will
		// decline to fan out, so this is what it will use where it does.
		workers: workersFor({
			iterations: Math.max(1, Math.round(state.raw.simulation?.iterations ?? 1000)),
			cores: navigator.hardwareConcurrency || 1,
		}),
		// And the reader's own number, where they have given one. Per
		// browser: see ./cores.js.
		cores: chosenCores(),
		// Where the list itself is decided. The tick box says how many there
		// are and this is where they come from -- the picker opens from here
		// and from nowhere else, and a reader who has just been offered "keep
		// only the 12 endpoints" is entitled to ask which twelve.
		onChooseEndpoints: (done) => openEndpoints(
			() => done(ed.endpoints(state.raw), endpointSeriesCount())),
		// What varies besides the parameters and table points, for the list of
		// what will be sampled: the events that draw their occurrences, the
		// tables read whole per realisation (counted from the model as it runs,
		// its curves read from the data file), and the waste packages' ways of
		// failing, which do not.
		implicit: implicitInputs(engineRaw()),
		// What the sample may come to: a tab's, or this machine's where the
		// engine chosen beside Run holds it.
		limits: sampleLimits(),
		onRun: (choice) => startProbabilistic(choice),
	});
}

/**
 * What a sample may come to: what a tab may hold, or -- where the engine chosen
 * beside Run will hold the realisations -- what this machine may give it, from
 * the memory serve.py says it has (`engineLimits`). With the engine's name and
 * the memory, for the dialog to say whose they are.
 */
function sampleLimits() {
	const engine = engineFor();
	if (!engine) return { most: MOST_BYTES, asked: MOST_BYTES_ASKED, engine: null, memory: null };
	const memory = engines.info?.memory ?? null;
	return { ...engineLimits(memory), engine: ENGINE_NAMES[engine.name] ?? engine.name, memory };
}

/**
 * An explicit worker count from the address, or none.
 *
 * `?workers=1` is the serial path, which is what this was before the pool and
 * is the thing to compare against. Anything else is a ceiling the worker
 * applies on top of its own arithmetic -- it will still decline to fan out a
 * model whose build dwarfs its solve.
 */
function workerLimit() {
	const asked = new URLSearchParams(location.search).get('workers');
	if (asked == null) return null;
	const n = Math.round(Number(asked));
	return Number.isFinite(n) && n >= 1 ? n : null;
}

/** Posts the run to the worker and puts the interface into its running state. */
function startProbabilistic(choice) {
	const w = ensureWorker();
	state.runId = (state.runId ?? 0) + 1;
	// Which model this is a run of, taken now rather than when it lands: an
	// edit made while a thousand realisations are integrating must not be
	// able to pass itself off as the model they were drawn from. The same
	// reason `runSimulation` takes `runRev` at the start.
	state.probRev = state.rev;
	// Of the model at its own values, not at any app's controls.
	state.probPreview = null;
	state.probApp = false;
	// Remembered with the model, so a comparison can be repeated tomorrow:
	// which inputs were varied is as much a part of what was run as the seed.
	// Not an edit that invalidates anything -- it changes no number in the
	// model itself -- so it goes in as a layout-only change.
	const sim = state.raw.simulation ?? (state.raw.simulation = {});
	const partial = choice.varied ?? null;
	let moved = false;
	if (JSON.stringify(sim.partial ?? null) !== JSON.stringify(partial)) {
		if (partial) sim.partial = partial; else delete sim.partial;
		moved = true;
	}
	// The correlations too: which inputs move together is as much a part of
	// what was run as which of them varied.
	const corr = choice.correlations ?? [];
	if (JSON.stringify(sim.correlations ?? []) !== JSON.stringify(corr)) {
		if (corr.length) sim.correlations = corr; else delete sim.correlations;
		moved = true;
	}
	// And how many, how they are drawn and from which seed: the same run again
	// with one input held is of the same draws only where the next one starts
	// from the same.
	const how = { iterations: choice.iterations, seed: choice.seed, sampling: choice.latin ? 'latin' : 'random' };
	for (const [key, value] of Object.entries(how)) {
		if ((sim[key] ?? DEFAULT_SIMULATION[key]) === value) continue;
		sim[key] = value;
		moved = true;
	}
	if (moved) modelChanged({ layoutOnly: true });
	state.probDrawn = drawnBy();
	state.probSummed = summedBy(state.raw);
	chooseCores(choice.cores ?? null);
	state.probRunning = true;
	setRunning(true);
	setLoadingStage('building');
	clearError();
	// The tree's marks are about the sample being replaced, and go while the
	// new one is drawn.
	renderRail();
	w.postMessage({
		type: 'probabilistic',
		id: state.runId,
		project: structuredClone(engineRaw()),
		iterations: choice.iterations,
		seed: choice.seed,
		latin: choice.latin,
		blocks: choice.blocks,
		// Which of the sampled inputs vary. Null is all of them.
		varied: choice.varied,
		// `?workers=1` runs it the old way, on one thread. For measuring what
		// the pool is worth, for a machine that is busy with something else,
		// and for the case where a browser will nest workers but should not.
		// Left to the worker otherwise, which knows what the last build cost.
		workers: workerLimit(),
		// The reader's number from the dialog, which the worker uses as it
		// stands; null leaves it to the worker.
		cores: chosenCores(),
		// Said in the dialog: hold a sample past what every machine can give
		// a tab. See MOST_BYTES_ASKED in ../sim/probabilistic.js.
		large: choice.large === true,
		engine: engineFor(),
		// And what an engine holding it may hold: this machine's limits.
		limits: engineFor() ? sampleLimits() : null,
		// What this browser has timed the model's solves to take, whole and
		// in parts: a model the memory holds to a few workers may be solved
		// a realisation at a time in its parts instead (see `splitDesignFor`
		// in ../worker/sim-worker.js).
		splitTimes: splitTimes(),
	});
}

/**
 * The worker would not reuse the states after all, so they are solved again.
 *
 * Its test is structural -- the state layout of what the model actually built
 * into -- where the page's is over the model text, and the two can disagree:
 * an edit that changes no equation the integration reads can still change how
 * many states there are, through an index list a sub-system turns on. The
 * worker's answer is the one that decides, and this is what it costs when it
 * says no: one build, thrown away, and then the run that was going to happen
 * anyway.
 */
function acceptReuseRefused(m) {
	if (m.ok || m.id !== state.runId) return;
	state.reusing = false;
	// The key is wrong, whatever it was: it claimed these two models integrate
	// alike and the builder disagreed. Dropped rather than kept, so the next
	// edit does not ask the same question and get the same wrong answer.
	state.integrationKey = null;
	ensureWorker().postMessage({
		type: 'run', id: state.runId, rev: state.rev, project: state.project.toJSON(),
		cores: splitShare(), workers: workerLimit(), engine: engineFor(),
		...splitKnowledge(),
	});
}

/** What became of the correlations that were asked for, where the sample has others; or ''. */
function correlationNote(stats) {
	const left = stats?.correlationProblems ?? [];
	if (left.length) {
		return ` A correlation was left out: ${left[0]}${left.length > 1 ? ` The run log has them all, ${left.length}.` : ''}`;
	}
	if (!(stats?.correlationAdjusted > 0.005)) return '';
	return ' The correlations asked for cannot all hold at once: the nearest that can were used, '
		+ `the largest change ${stats.correlationAdjusted.toFixed(2)}.`;
}

/** The bands are in -- of a run just made, or of one a file brought (`opened`). */
function acceptProbabilistic(payload, runId, { opened = false } = {}) {
	state.probRunning = false;
	// Under its own run id, the way results carry theirs: the matrix stays in
	// the worker and is fetched later, by which time another run may well have
	// taken the current id. And under the revision it was a run of, which is
	// what `currentProb` asks before letting any of this on screen.
	state.prob = {
		...payload, runId, rev: state.probRev ?? state.rev, preview: state.probPreview ?? null, app: !!state.probApp,
		timeUnit: state.runUnit ?? modelTimeUnit(),
		// One from a file says it itself, or is the one of the model in the file.
		drawn: (opened ? payload.drawn : state.probDrawn) ?? drawnBy(),
	};
	// The one realisation the Table was at is one of these.
	state.tableReal = Math.max(0, Math.min(state.tableReal, payload.iterations - 1));
	// The answer is about other realisations now, so the last one's histograms
	// are not an answer to anything.
	state.hist = null;
	state.points = null;
	state.tablePoints = null;
	state.tableCols = null;
	state.tableRaw = null;
	state.tableRawCols = null;
	// Which picture this run opens on is decided in `renderResults`, once there
	// is a selection to decide it about -- pressing Probabilistic… on a model
	// that has never been run gets its selection from the ordinary run that
	// follows this one, and there is nothing to look at yet.
	state.probModeFor = null;
	setRunning(false);
	const { stats } = payload;
	if (opened) {
		// What was said when it ran -- the correlations, the time it took -- was
		// said then. What is worth saying now is that it came with the file.
		const kept = payload.outputs.filter((o) => !o.varied).length;
		flash(`With its probabilistic run: ${describeSampleMeta({
			iterations: payload.iterations, kept, stats,
		})}, as it was saved.`, 'info');
	} else {
		// In one notice: of two, one after the other, only the second is ever read.
		const moved = correlationNote(stats);
		flash(`${payload.iterations.toLocaleString()} realisations in `
			+ `${(stats.ms / 1000).toFixed(1)} s`
			+ coresText(stats)
			+ `${failedText(stats)}.${moved}`, stats.failed || moved ? 'warn' : 'info');
	}
	if (!state.prob.app) markNews(true);
	renderResults();
	if (!opened && state.probSummed) sumUpAgain(state.probSummed);
	// The panel too: *What drove it* appears only once there is a sample to
	// read, and the panel is not otherwise rebuilt by a run. And the tree,
	// which marks what the sample holds and has a filter for it.
	renderSidebar();
	renderRail();
	renderStaleness();
	// A band is drawn *over* the series the chart knows about, and the chart
	// knows about them from an ordinary run: the labels, the units, the index
	// tuples and the time grid all come from there. Pressing Probabilistic… on
	// a model that has never been run therefore left a thousand realisations
	// in the worker and an empty chart saying nothing had run.
	//
	// So it is run now, once. Against the thousand just integrated it costs
	// nothing, and everything downstream -- the picker, the table, the CSV,
	// *What drove it* -- works exactly as it does when the two are done in the
	// other order.
	//
	// And when the run on screen is of an *older* model, for the same reason:
	// a sample belongs under its own line or under none, so a band drawn over
	// a stale run is not drawn at all. That is right, but it leaves a reader
	// who has just imported a file with a finished sample and nothing to show
	// for it.
	// Not where the model has been changed since the sample was begun: a run
	// of it as it is now has no more to do with the sample than the one on
	// screen, which may well be the run the sample belongs under.
	// A sample of an app's controls is drawn over the app's own run, and that
	// is the run owed where there is none: at the controls, not the model.
	if (state.prob.app) {
		if (!appResultsFit()) runApp();
		renderAppResults();
		return;
	}
	const older = !!state.results && state.results.rev !== state.prob.rev && state.prob.rev === state.rev;
	if (!state.running && (!state.results || older)) {
		runSimulation({ manual: true, under: true });
		// Said only where it takes a while: a notice still up when that run is
		// long done lies over the foot of the picture for nothing.
		const once = state.runId;
		setTimeout(() => {
			if (!state.running || state.runId !== once) return;
			flash('Integrating the model once so the realisations have something to be drawn over…', 'info');
		}, 700);
	}
	renderAppResults();
}

/**
 * Throw the sample away, at the reader's word.
 *
 * A sample is the one expensive thing this tool holds: a thousand realisations
 * of every kept series, in the page and again in the worker that integrated
 * them. It falls out of date on its own with the next edit, but until then
 * there is no way to say "I am done with that" -- and a reader who has seen
 * what they came for and wants the memory back, or wants the chart to stop
 * being about a sample, should not have to touch the model to get it.
 *
 * Everything derived from it goes with it, including the pictures that have no
 * meaning without one: a histogram of nothing is not a picture of anything.
 */
function discardProb() {
	if (!state.prob) return;
	state.prob = null;
	state.hist = null;
	state.points = null;
	state.tablePoints = null;
	state.tableCols = null;
	state.tableRaw = null;
	state.tableRawCols = null;
	state.probModeFor = null;
	state.sensFor = null;
	state.distFor = null;
	// The chart has two pictures that exist only for a sample.
	if (state.chartMode !== 'time') state.chartMode = 'time';
	// And the lines, back to this model's own default. Only the deterministic
	// run is drawable now in any case; what this decides is what the *next*
	// sample opens as, and that should be the default rather than whatever
	// was up when the reader finished with the last one.
	state.chartLines = { median: true, mean: !!state.raw?.simulation?.show_mean, single: false };
	// The realisations themselves, which are held in the worker and are the
	// megabyte this is really about.
	worker?.postMessage({ type: 'prob-forget' });
	flash('The realisations were discarded.', 'info');
	renderResults();
	renderSidebar();
	// The tree's marks and its Probabilistic chip were about the sample.
	renderRail();
	renderStaleness();
}

/** The way on from a sample held no more. */
const DRAW_AGAIN = 'Run it again to read its realisations.';

/**
 * The sample a window of its answers is about to ask something of, or null where
 * there is none to ask, once that is said: in the window, or in a notice where it
 * is not open yet. It is not opened while a run goes: a worker in the middle of a
 * solve hears nothing until that is over, and a run of the model as it has been
 * changed puts the sample away.
 */
function sampleToAsk(window_) {
	const prob = currentProb();
	const why = state.running && !window_ ? 'A run is under way: stop it first, or wait for it.'
		: prob ? '' : state.prob ? `The model has been changed and run since it was run probabilistically. ${DRAW_AGAIN}`
			: 'Run the model probabilistically first.';
	if (!why) return prob;
	// After the press that asked, whose list the window draws again.
	queueMicrotask(() => tellWindow(window_, why));
	return null;
}

/**
 * Asks the worker something about the sample on screen.
 *
 * @returns {string|null} why it was not asked: the sample is held no more
 */
function askSample(message) {
	const prob = currentProb();
	if (prob.detached) return `${whyGone(prob, 'probabilistic run')} ${DRAW_AGAIN}`;
	ensureWorker().postMessage({ ...message, id: prob.runId });
	return null;
}

/**
 * The worker answers that it holds the sample no more: the engine that did has
 * let it go, or been started again since. From then on it is asked nothing, and
 * a window that waited for the answer goes back to what it shows, saying why
 * there is no other.
 */
function sampleGone(prob, window_ = null) {
	const why = prob.engine ? ENGINE_GONE : STOPPED;
	// Asked of one that another has taken the place of since: that other stands.
	if (prob === state.prob) letSampleGo(why);
	else prob.detached ??= why;
	tellWindow(window_, `${whyGone(prob, 'probabilistic run')} ${DRAW_AGAIN}`);
}

/** Says why a question has no answer: in the window that asked it, or where there is none in the notice. */
function tellWindow(window_, why) {
	if (window_) window_.failed(why);
	else flash(why, 'warn');
}

/**
 * A question -- about the realisations, about the runs of a tornado, a design or
 * a sweep, or about the model -- that the worker could not answer (`question`,
 * the type of the message it came in): said where its answer would have stood,
 * with a way to ask again there. It is no fault of a run's, and a run that is
 * going goes on.
 */
function questionFailed(m) {
	const why = [whyOf(m, 'It could not be worked out.'), m.hint].filter(Boolean).join(' ');
	if (m.question === 'jacobian-pattern' || m.question === 'jacobian-check') {
		if (m.id === generated.asked) jacobianFailed(why);
		return;
	}
	if (m.question === 'prob-matrix') {
		const wait = probMatrixWaits.get(m.key);
		probMatrixWaits.delete(m.key);
		wait?.reject(new Error(why));
		return;
	}
	const of = { 'tornado-table': state.tornado, 'gsa-table': state.gsa, 'sweep-table': state.sweep }[m.question] ?? state.prob;
	if (!of || m.id !== of.runId) return;
	if (m.question === 'prob-hist' || m.question === 'prob-points') {
		const at = (m.question === 'prob-hist' ? ['hist'] : POINTS).find((slot) => state[slot]?.key === m.key);
		if (!at) return;
		state[at] = { ...state[at], asking: false, failed: why };
		renderChart();
		if (state.tab === 'table') drawTable();
		return;
	}
	if (m.question === 'prob-bands' || m.question === 'prob-categories') {
		flash(`The bands are as they were: ${why}`, 'warn');
		return;
	}
	tellWindow({
		'tornado-table': torModal, 'gsa-table': gsaModal, 'sweep-table': sweepModal, 'prob-summary': distModal, sensitivity: sensModal,
	}[m.question], why);
}

/**
 * What a sample is summed up by, as the model has it: the percentiles of its bands, whether its
 * mean is a line of its own, and the categories its realisations are sorted into.
 */
function summedBy(raw) {
	const sim = raw?.simulation ?? {};
	return {
		bands: JSON.stringify(sim.percentiles ?? null),
		mean: !!sim.show_mean,
		categories: JSON.stringify(sim.categories ?? null),
	};
}

/**
 * Has the sample on show summed up as the model says now, where that has changed under it by
 * another way than the settings' own windows: a step back or forward, or a change made while it
 * was being drawn. `was` is what it is summed up by, as `summedBy` has it.
 */
async function sumUpAgain(was) {
	const now = summedBy(state.raw);
	const sim = state.raw.simulation ?? {};
	const bands = now.bands !== was.bands;
	const categories = now.categories !== was.categories;
	if (now.mean !== was.mean) state.chartLines = { ...state.chartLines, mean: now.mean };
	else if (!bands && !categories) return;
	// An assessment's stored sample is summed up in the page: see `openBands`.
	const beside = shownBeside();
	if (bands && beside?.probabilistic) {
		const still = whileOpen();
		await prepareStored(beside);
		if (!still()) return;
	}
	let why = null;
	if (currentProb()) {
		if (bands) why = askSample({ type: 'prob-bands', percentiles: sim.percentiles ?? null });
		if (categories) why = askSample({ type: 'prob-categories', categories: sim.categories ?? [] }) ?? why;
	}
	if (why) flash(why, 'warn');
	// The chart's lines are drawn at once; new bands and categories as they come.
	renderResults();
}

/** New bands for the run on screen: other percentiles, or other categories. */
function acceptProbBands(m) {
	const prob = currentProb();
	if (!prob || m.id !== prob.runId) return;
	if (m.gone) { sampleGone(prob); return; }
	prob.quantiles = m.quantiles;
	prob.bands = m.bands;
	if (m.screen !== undefined) prob.screen = m.screen;
	renderResults();
}

/** The realisations sorted, and everything redrawn over the ones kept. */
function acceptCategories(m) {
	const prob = currentProb();
	if (!prob || m.id !== prob.runId) return;
	if (m.gone) { sampleGone(prob); return; }
	prob.screen = m.screen;
	prob.quantiles = m.quantiles;
	prob.bands = m.bands;
	// What a scene, the distribution, the scatter and the Table read of the
	// sample is of the realisations kept before: let go, so that each is asked
	// again over these, and what is still on its way for those is not taken for
	// an answer (`readingOf`, `keptNow`).
	prob.readings = null;
	prob.keptAnew = (prob.keptAnew ?? 0) + 1;
	state.hist = null;
	state.points = null;
	state.tablePoints = null;
	catModal?.update({ screen: m.screen, iterations: prob.iterations });
	renderResults();
	// What drove it, if it is up, is now about a different set of realisations:
	// the same question again, as the dialog has it -- asked from here with no
	// time, it came back for the last time whatever its *At* said.
	if (sensModal && state.sensFor) sensModal.reask();
}

let catModal = null;

/**
 * The categories editor. The categories are the model's -- saved with it, as
 * the seed is -- and applied to whichever run stands, so the counts are live.
 */
function openCategories() {
	const prob = currentProb();
	const outputs = prob
		? prob.outputs.map((o) => o.label)
		: (state.results?.outputs ?? []).map((o) => o.label);
	if (catModal) { catModal.close(); catModal = null; }
	catModal = openCategoriesDialog({
		categories: categoriesOf(state.raw),
		outputs,
		t: prob?.t ?? state.results?.t ?? [],
		timeUnit: shownTimeUnit(),
		screen: prob?.screen ?? null,
		iterations: prob?.iterations ?? 0,
		onChange: (cats) => {
			const sim = state.raw.simulation ?? (state.raw.simulation = {});
			// Saved as written, `include` included; NaN values cannot survive
			// JSON, so an unfinished row is stored without one and read back
			// as a category with a problem, which is what it is.
			sim.categories = cats.map((c) => {
				const out = { label: c.label, output: c.output, stat: c.stat, op: c.op, include: c.include !== false };
				if (c.stat === 'at') Object.assign(out, c.time == null ? { at: c.at } : { time: c.time });
				if (Number.isFinite(c.value)) out.value = c.value;
				if (c.op === 'between' && Number.isFinite(c.value2)) out.value2 = c.value2;
				return out;
			});
			modelChanged({ layoutOnly: true });
			const why = currentProb() ? askSample({ type: 'prob-categories', categories: sim.categories }) : null;
			if (why) flash(why, 'warn');
		},
		onClose: () => { catModal = null; },
	});
}

/** The percentiles the bands are drawn at. */
function openBands() {
	const prob = currentProb();
	openBandsDialog({
		percentiles: prob?.quantiles ?? state.raw.simulation?.percentiles ?? [0.05, 0.25, 0.5, 0.75, 0.95],
		showMean: !!state.raw.simulation?.show_mean,
		onApply: async ({ percentiles, showMean }) => {
			const still = whileOpen();
			const sim = state.raw.simulation ?? (state.raw.simulation = {});
			sim.percentiles = percentiles;
			if (showMean) sim.show_mean = true; else delete sim.show_mean;
			// The setting is the model's default for one of the chart's three
			// lines, so saying it here turns that line on rather than leaving
			// the reader to find the box.
			state.chartLines = { ...state.chartLines, mean: showMean };
			// A probabilistic run an assessment stored is summarised again at
			// these, from its file read again -- off the page's thread, before
			// anything draws it (see `prepareStored`).
			const beside = shownBeside();
			if (beside?.probabilistic) await prepareStored(beside);
			if (!still()) return;
			modelChanged({ layoutOnly: true });
			if (!currentProb()) { renderResults(); return; }
			const why = askSample({ type: 'prob-bands', percentiles });
			if (why) flash(why, 'warn');
		},
	});
}

let distModal = null;

/**
 * What a sample, or a tornado, is drawn by besides the model: which of its inputs
 * vary, and which go together. Both are settings the model remembers and the next
 * sample sets anew without its being another model (`state.rev`), so what was
 * drawn keeps its own.
 */
const drawnBy = () => structuredClone({
	varied: state.raw.simulation?.partial ?? null, correlations: state.raw.simulation?.correlations ?? null,
});

/** The model as a run that is made again was drawn of it. */
function asDrawn(raw, { varied, correlations }) {
	const project = structuredClone(raw);
	const sim = project.simulation ?? (project.simulation = {});
	if (Array.isArray(varied)) sim.partial = varied; else delete sim.partial;
	if (Array.isArray(correlations) && correlations.length) sim.correlations = correlations; else delete sim.correlations;
	return project;
}

/**
 * One output as a distribution: at a time, where it peaks on average (`at:
 * 'peak'`), or at each realisation's own peak (`at: 'max'`).
 */
function openDistribution(at = null, index = null) {
	const prob = sampleToAsk(distModal);
	if (!prob) return;
	const target = sensitivityTarget(prob, state.results, state.selected, index, true);
	if (!target) { flash('The probabilistic run kept no series to summarise.', 'warn'); return; }
	state.distFor = { prob, index: target.index, from: frontWindow() };
	const why = askSample({ type: 'prob-summary', index: target.index, at: at ?? undefined });
	// After the press that asked, whose list the window draws again.
	if (why) queueMicrotask(() => tellWindow(distModal, why));
}

function acceptSummary(m) {
	// Asked for by a window that has been closed since, and by nobody after it.
	if (!state.distFor) return;
	// Of the sample it was asked of: a run of the model as it has been changed
	// may have taken that one's place since.
	const { prob } = state.distFor;
	if (m.id !== prob.runId) return;
	if (m.gone) { sampleGone(prob, distModal); return; }
	const answer = {
		output: prob.outputs[m.index]?.label ?? '',
		unit: prob.outputs[m.index]?.unit ?? '',
		index: m.index, t: m.t, at: m.at, peaks: m.peaks ?? null,
		summary: m.summary, column: m.column, of: m.of,
		spec: m.spec ?? null, screened: !!m.screened,
	};
	if (distModal) { distModal.update(answer); return; }
	whenHandsAreFree('The distribution summary is worked out.', state.distFor.from, () => {
		distModal = openDistributionDialog({
			...answer,
			outputs: prob.outputs.map((o) => o.label),
			timeUnit: prob.timeUnit,
			onAsk: ({ index, at }) => openDistribution(at, index),
			onClose: () => { distModal = null; state.distFor = null; },
		});
	});
}

/** Why a realisation of a sample of an older model is not run again. */
const REPLAY_STALE = 'The model has changed since this sample was drawn, so a realisation run again '
	+ 'would not come out as it did. Run it probabilistically again first.';

/** And one of a tornado. */
const TORNADO_STALE = 'The model has changed since this tornado was made, so a run of it made again would not come out '
	+ 'as it did. Make the tornado again first.';

/**
 * One realisation again, in full. The settings are the run's own -- seed,
 * count, sampling, what varied -- so the draws come out the same.
 */
function openReplay(suggested = 1) {
	const prob = currentProb();
	if (!prob) { flash('Run the model probabilistically first.', 'warn'); return; }
	// The draws are made again from the model as it is now, so a sample of
	// the model before an edit would not come back as it was drawn.
	if (probStale(prob)) { flash(REPLAY_STALE, 'warn'); return; }
	if (state.running) { flash('A run is already going. Stop it first.', 'warn'); return; }
	openReplayDialog({
		iterations: prob.iterations, seed: prob.stats.seed, suggested,
		onRun: (index) => replayRealisation({
			seed: prob.stats.seed, iterations: prob.iterations, latin: prob.stats.latin !== false,
			drawn: prob.drawn, preview: prob.preview ?? null, app: prob.app,
		}, index),
	});
}

/** Whether the Chart and the Table are to show the run now beginning, beside the sample that is up. */
function oweThisRun(asked) {
	state.curvesOwed = asked && !!currentProb();
	state.rowsOwed = state.curvesOwed;
}

/**
 * @param {object} what  what the runs were drawn by (`drawnBy`), and with it `preview`:
 *   the values the sample was taken at where they are not the model's own, an app's
 */
function replayRealisation({ drawn, preview = null, app = false, ...settings }, index, of = null) {
	// The window it is asked for in may have been opened over a run that is going,
	// which it would take the place of without a word.
	if (state.running) { flash('A run is already going. Stop it first.', 'warn'); return false; }
	const w = ensureWorker();
	const raw = engineRaw();
	// The model as it was drawn of: with what varied then, and at an app's
	// controls where they are what it was drawn at.
	const project = asDrawn(app ? appIn.sampleModel(raw, preview?.changes ?? []) : raw, drawn);
	state.runId += 1;
	state.runRev = state.rev;
	state.runModel = JSON.stringify(state.raw);
	state.runSolver = state.raw.simulation?.solver ?? DEFAULT_SOLVER;
	state.runPreview = preview;
	// A replay is not the model at its values, so nothing later may reuse
	// its states as if it were.
	state.runKey = null;
	state.reusing = false;
	// The model's output times, which its clock is counted against: see `countAgainst`.
	countAgainst(raw);
	setRunning(true);
	oweThisRun(true);
	setLoadingStage('building');
	clearError();
	w.postMessage({
		type: 'replay', id: state.runId, project,
		index, ...settings, varied: drawn.varied, of,
		// On the engine chosen beside Run, where there is one.
		engine: engineFor(),
		// What this browser has timed the model's solves to take, whole and in
		// parts: a replay is split as a run of the model is.
		splitTimes: splitTimes(),
	});
	return true;
}

/** What a run made again is one of, for a sentence. */
const oneOfMany = (replayed) => (replayed.tornado ? 'one run of the tornado' : 'one realisation of the probabilistic run');

/**
 * An answer that has been waited for: said, and its window opened.
 *
 * A window takes the keyboard as it opens. Opened over somebody typing, the rest of
 * the word went into its first list and had it show something else; and over a window
 * that is being filled in, or a menu, or in the middle of something being dragged, it
 * comes between. There the notice has a button that opens it instead -- and Analyse ▾
 * has it from then on.
 */
function showAnswer(said, tone, open) {
	if (handsAreBusy() || frontWindow() || menuIsOpen()) flash(said, tone, { label: 'Show it', run: open });
	else { flash(said, tone); open(); }
}

/**
 * The same of an answer that is here in a moment most often, and is said only where
 * its window has to wait. `from` is the window it was asked for in, over which it may open.
 */
function whenHandsAreFree(said, from, open) {
	if (handsAreBusy() || menuIsOpen() || cameInFront(from)) flash(said, 'info', { label: 'Show it', run: open });
	else open();
}

/** Whether a window is in front that was not when something was asked for, `from` being what was then: a window or none. */
function cameInFront(from) {
	const front = frontWindow();
	return !!front && front !== from;
}

let torModal = null;

/** What a window over the runs of a tornado or a design says of a question they are not there to answer. */
const RUNS_GONE = 'The runs are no longer held, so what is here is what there is: make them again to ask more.';

/**
 * The chart's first line, which the answer of a tornado, a sensitivity design
 * or a sweep opens on: an analysis is asked for about what is being looked at.
 * Null where nothing is, and the worker then takes what a chart of this model
 * would open on (`outputsFirst`).
 */
const chartedFirst = () => (state.selected.length ? state.results?.outputs[state.selected[0]]?.label : null) ?? null;

/** A tornado: price it, then run it through the pool. */
function openTornado() {
	const all = planFor('A tornado');
	if (!all) return;
	if (!all.length) { flash('No parameter in this model has a distribution to swing.', 'warn'); return; }
	// Less the ones the probabilistic run holds, by *Vary only some*: they are
	// held here as well.
	const partial = state.raw.simulation?.partial;
	const plan = Array.isArray(partial) ? all.filter((e) => partial.includes(slotName(e))) : all;
	if (!plan.length) {
		flash('Every input with a distribution is held, by Vary only some in the window of the probabilistic run: tick one there first.', 'warn');
		return;
	}
	openTornadoSetup({
		plan, held: all.length - plan.length,
		lastSolveMs: state.lastSolveMs || null,
		workers: workersFor({ iterations: 2 * plan.length + 1, cores: navigator.hardwareConcurrency || 1 }),
		cores: chosenCores(),
		endpoints: ed.endpoints(state.raw),
		simulation: state.raw.simulation ?? {},
		onRun: (choice) => {
			chooseCores(choice.cores ?? null);
			const sim = state.raw.simulation ?? (state.raw.simulation = {});
			// Kept with the model where it is another choice than the model's, and else nothing is written.
			const ends = tornadoEnds(sim);
			if (ends.low !== choice.low || ends.high !== choice.high) {
				sim.tornado_low = choice.low;
				sim.tornado_high = choice.high;
				modelChanged({ layoutOnly: true });
			}
			const w = ensureWorker();
			state.runId += 1;
			state.tornadoRev = state.rev;
			state.tornadoDrawn = drawnBy();
			setRunning(true);
			setLoadingStage('building');
			clearError();
			w.postMessage({
				type: 'tornado', id: state.runId, project: structuredClone(engineRaw()),
				tornado: { low: choice.low, high: choice.high },
				splitTimes: splitTimes(),
				// This machine's memory, for an engine's runs at once.
				limits: engineFor() ? sampleLimits() : null,
				// On the engine chosen beside Run, where there is one.
				engine: engineFor(),
				blocks: choice.blocks,
				varied: state.raw.simulation?.partial ?? null,
				stat: 'max', at: 0, wantLabel: chartedFirst(),
				workers: workerLimit(),
				cores: chosenCores(),
			});
		},
	});
}

function acceptTornado(m) {
	// Of a run stopped since, or made again: not this one's to end.
	if (m.id !== state.runId) return;
	setRunning(false);
	state.tornado = {
		...m, runId: m.id, rev: state.tornadoRev ?? state.rev, drawn: state.tornadoDrawn ?? drawnBy(),
		timeUnit: state.runUnit ?? modelTimeUnit(),
	};
	showAnswer(`Tornado: ${m.points.toLocaleString()} runs in ${(m.stats.ms / 1000).toFixed(1)} s`
		+ coresText(m.stats) + '.', 'info', showTornado);
}

/** The last tornado, in its window: when the runs come in, and from Analyse ▾ → Tornado result… after that has been closed. */
function showTornado() {
	const m = state.tornado;
	if (!m) return;
	const swing = { low: m.stats.tornado?.low ?? 0.05, high: m.stats.tornado?.high ?? 0.95 };
	torModal?.close();
	torModal = openTornadoResult({
		outputs: m.outputs.map((o) => o.label), t: m.t, table: m.table, points: m.points,
		timeUnit: m.timeUnit, swing,
		stale: m.rev !== state.rev,
		onAsk: ({ index, stat, at }) => ensureWorker().postMessage({
			type: 'tornado-table', id: m.runId, index, stat, at,
		}),
		onReplay: (point, of) => {
			// Made again from the model as it is now, it would be another point.
			if (m.rev !== state.rev) { flash(TORNADO_STALE, 'warn'); return false; }
			return replayRealisation({
				tornado: swing, drawn: m.drawn,
				seed: 0, iterations: m.points,
			}, point, of);
		},
		onClose: () => { torModal = null; },
	});
}

function acceptTornadoTable(m) {
	if (!state.tornado || m.id !== state.tornado.runId) return;
	if (m.gone) { torModal?.failed(RUNS_GONE); return; }
	state.tornado.table = m.table;
	torModal?.update({ table: m.table });
}

let gsaModal = null;

/**
 * A global sensitivity design: choose the method, price it, run it through
 * the pool. See ../domain/gsa.js for the methods and ./gsadialog.js for the
 * two dialogs.
 */
function openGsa() {
	const plan = planFor('A global sensitivity analysis');
	if (!plan) return;
	if (!plan.length) { flash('No parameter in this model has a distribution to vary.', 'warn'); return; }
	// What the design will vary, counted the way the worker will count it: a
	// correlation group is one input, and a partial run's held inputs are not
	// inputs at all. See `gsaDesignFor` in ../sim/probabilistic.js.
	const partial = state.raw.simulation?.partial;
	const varied = Array.isArray(partial) ? new Set(partial) : null;
	const keys = new Map();
	const factorOf = new Map();
	plan.forEach((e) => {
		const name = slotName(e);
		if (varied && !varied.has(name)) return;
		const group = groupOf(e);
		const key = group ?? name;
		keys.set(key, group != null);
		factorOf.set(name, key);
	});
	const inputs = keys.size;
	const grouped = [...keys.values()].filter(Boolean).length;
	const correlated = (state.raw.simulation?.correlations ?? []).filter((c) => {
		const a = factorOf.get(String(c?.a));
		const b = factorOf.get(String(c?.b));
		return c?.group != null || (a != null && b != null && a !== b);
	}).length;
	openGsaSetup({
		inputs, grouped, correlated,
		lastSolveMs: state.lastSolveMs || null,
		workers: workersFor({ iterations: 1000, cores: navigator.hardwareConcurrency || 1 }),
		cores: chosenCores(),
		endpoints: ed.endpoints(state.raw),
		simulation: state.raw.simulation ?? {},
		onRun: (choice) => {
			chooseCores(choice.cores ?? null);
			// Remembered with the model, as the tornado's percentiles are: which
			// method, with what, and from which seed is what makes the answer
			// one that can be had again. It changes no number in the model.
			const sim = state.raw.simulation ?? (state.raw.simulation = {});
			const record = { method: choice.method, options: choice.options, seed: choice.seed };
			if (JSON.stringify(sim.gsa ?? null) !== JSON.stringify(record)) {
				sim.gsa = record;
				modelChanged({ layoutOnly: true });
			}
			const w = ensureWorker();
			state.runId += 1;
			state.gsaRev = state.rev;
			setRunning(true);
			setLoadingStage('building');
			clearError();
			w.postMessage({
				type: 'gsa', id: state.runId, project: structuredClone(engineRaw()),
				gsa: { method: choice.method, options: choice.options },
				splitTimes: splitTimes(),
				// This machine's memory, for an engine's runs at once.
				limits: engineFor() ? sampleLimits() : null,
				// On the engine chosen beside Run, where there is one.
				engine: engineFor(),
				seed: choice.seed,
				blocks: choice.blocks,
				varied: state.raw.simulation?.partial ?? null,
				stat: 'max', at: 0, wantLabel: chartedFirst(),
				workers: workerLimit(),
				cores: chosenCores(),
			});
		},
	});
}

function acceptGsa(m) {
	// Of a run stopped since, or made again: not this one's to end.
	if (m.id !== state.runId) return;
	setRunning(false);
	state.gsa = { ...m, runId: m.id, rev: state.gsaRev ?? state.rev, timeUnit: state.runUnit ?? modelTimeUnit() };
	const failed = failedText(m.stats);
	showAnswer(`Sensitivity: ${m.points.toLocaleString()} runs in ${(m.stats.ms / 1000).toFixed(1)} s`
		+ coresText(m.stats) + `${failed}.`, m.stats.failed ? 'warn' : 'info', showGsa);
}

/**
 * The last design's result, in its window.
 *
 * Opened when the runs come in, and again from Analyse ▾ → Global sensitivity
 * result… after the window has been closed: the worker holds the runs until
 * the next design or another model, so the table for any output and reading
 * is still one question away rather than another thousand runs. On whatever
 * output and reading it was last left at.
 */
function showGsa() {
	const g = state.gsa;
	if (!g) return;
	if (gsaModal) gsaModal.close();
	gsaModal = openGsaResult({
		outputs: g.outputs.map((o) => o.label), t: g.t, answer: g.answer, points: g.points, stats: g.stats,
		timeUnit: g.timeUnit,
		logTime: ed.chartScales(state.raw).xLog,
		// Said rather than refused: the runs are still an answer about the
		// model they were made of, and the reader may want exactly that.
		stale: g.rev !== state.rev,
		onAsk: ({ index, stat, at }) => ensureWorker().postMessage({
			type: 'gsa-table', id: g.runId, index, stat, at,
		}),
		onClose: () => { gsaModal = null; },
	});
}

function acceptGsaTable(m) {
	if (!state.gsa || m.id !== state.gsa.runId) return;
	if (m.gone) { gsaModal?.failed(RUNS_GONE); return; }
	state.gsa.answer = m.answer;
	gsaModal?.update({ answer: m.answer });
}

let sweepModal = null;

/**
 * A parameter sweep: which inputs, over which values, and what the outputs make
 * of them. See ../domain/sweep.js for the runs and ./sweepdialog.js for the two
 * windows.
 *
 * What there is to sweep is the parameters as a run reads them, which only a
 * model that has been built can say, so the worker is asked first.
 */
async function openSweep() {
	if (state.running) { flash('A run is already going. Stop it first.', 'warn'); return; }
	const { rev } = state;
	const still = whileOpen();
	const from = frontWindow();
	const slow = setTimeout(() => flash('Reading the model’s parameters…', 'info'), 400);
	let variables = null;
	let refused = null;
	try {
		variables = await askVariables();
	} catch (e) {
		refused = e;
	} finally {
		clearTimeout(slow);
	}
	// Another model, a run or another window, by the time they are here.
	if (!still() || state.running || cameInFront(from)) return;
	// Edited while they were on their way: asked of the model as it is.
	if (state.rev !== rev) { openSweep(); return; }
	if (refused) { flash(`A parameter sweep needs a model that builds. ${whyOf(refused, String(refused))}`, 'warn'); return; }
	const inputs = sweepInputs(variables);
	if (!inputs.length) { flash('This model has no parameters to vary.', 'warn'); return; }
	const chosen = state.selection?.kind === 'parameter' ? state.selection.name : null;
	state.sweepSetup = setupFrom(inputs, {
		last: state.sweepSetup, record: state.raw.simulation?.sweep ?? null, prefer: chosen,
	});
	openSweepSetup({
		inputs, setup: state.sweepSetup,
		lastSolveMs: state.lastSolveMs || null,
		workers: (runs) => workersFor({ iterations: runs, cores: navigator.hardwareConcurrency || 1 }),
		cores: chosenCores(),
		endpoints: ed.endpoints(state.raw),
		onRun: (choice) => {
			chooseCores(choice.cores ?? null);
			// Kept with the model, as a tornado's percentiles are, so that it can
			// be had again. It changes no number in the model.
			const sim = state.raw.simulation ?? (state.raw.simulation = {});
			if (JSON.stringify(sim.sweep ?? null) !== JSON.stringify(choice.record)) {
				sim.sweep = choice.record;
				modelChanged({ layoutOnly: true, label: 'Change what is swept' });
			}
			const w = ensureWorker();
			state.runId += 1;
			state.sweepRev = state.rev;
			state.sweepVariables = variables;
			setRunning(true);
			setLoadingStage('building');
			clearError();
			w.postMessage({
				type: 'sweep', id: state.runId, project: structuredClone(engineRaw()),
				sweep: { axes: choice.axes },
				splitTimes: splitTimes(),
				// No engine runs a sweep, whichever is chosen beside Run.
				limits: null, engine: null,
				blocks: choice.blocks,
				stat: 'max', at: 0, wantLabel: chartedFirst(),
				workers: workerLimit(),
				cores: chosenCores(),
			});
		},
	});
}

function acceptSweep(m) {
	// Of a run stopped since, or made again: not this one's to end.
	if (m.id !== state.runId) return;
	setRunning(false);
	state.sweep = {
		...m, runId: m.id, rev: state.sweepRev ?? state.rev, variables: state.sweepVariables ?? [], look: {},
		timeUnit: state.runUnit ?? modelTimeUnit(),
	};
	const { failed } = m.stats;
	showAnswer(`Sweep: ${m.points.toLocaleString()} runs in ${(m.stats.ms / 1000).toFixed(1)} s${coresText(m.stats)}${
		failed ? `, and ${failed.toLocaleString()} did not finish` : ''}.`, failed ? 'warn' : 'info', showSweep);
}

/**
 * The last sweep's answer, in its window: when the runs come in, and from
 * Analyse ▾ → Parameter sweep result… after it has been closed, as it was left.
 */
function showSweep() {
	const s = state.sweep;
	if (!s) return;
	sweepModal?.close();
	sweepModal = openSweepResult({
		outputs: s.outputs, variables: s.variables, t: s.t, points: s.points, stats: s.stats, answer: s.answer, look: s.look,
		timeUnit: s.timeUnit, logs: ed.chartScales(state.raw), name: ed.modelName(state.raw),
		stale: s.rev !== state.rev,
		onAsk: (ask) => ensureWorker().postMessage({ type: 'sweep-table', id: s.runId, ...ask }),
		onTry: (values) => runAtValues(values, { keep: false }),
		onTake: (values, label) => runAtValues(values, { keep: true, label }),
		onPicture: (of, kind, name) => savePictureOf(of, kind, { name }),
		onSave: async (name, text) => {
			const where = await saveExport(fileName([name], 'csv'), text, 'csv');
			if (where != null) flash(`Saved ${text.split('\n').length - 1} rows${where}.`, 'info');
		},
		onCopy: copyText,
		onClose: () => { sweepModal = null; },
	});
}

function acceptSweepTable(m) {
	if (!state.sweep || m.id !== state.sweep.runId) return;
	if (m.gone) { sweepModal?.letGo(); return; }
	state.sweep.answer = m.answer;
	sweepModal?.update(m.answer);
}

/**
 * Asks the worker which inputs drove the series being looked at.
 *
 * The series is the chart's first selected line: a sensitivity is about one
 * output, and the one in front of you is the one you mean. Asked of the worker
 * rather than worked out here because the sample lives there -- a thousand
 * realisations of every kept series, which is the thing that was deliberately
 * not sent to the page.
 */
function openSensitivity(at = null, index = null, translate = 'none', family = 'regression', inputs = null) {
	const prob = sampleToAsk(sensModal);
	if (!prob) return;
	const target = sensitivityTarget(prob, state.results, state.selected, index);
	if (!target) {
		flash('The probabilistic run kept no series to ask about.', 'warn');
		return;
	}
	const { index: which, fellBack } = target;
	if (fellBack) {
		flash(`That line was not part of the probabilistic run — showing `
			+ `${prob.outputs[which].label} instead. Pick another under “Of”.`, 'warn');
	}
	state.sensFor = { prob, index: which, from: frontWindow() };
	// Under the *probabilistic* run's id (`askSample`), not the current one: the
	// worker keeps one sample, under the id of the run that drew it, and answers
	// only questions that name it.
	const why = askSample({
		type: 'sensitivity',
		index: which,
		// A number, the string `peak` -- "wherever this output is largest on
		// average" -- or `max`, each realisation's own peak. Only the worker
		// can work out the second and third, because only the worker has the
		// matrix.
		at: at ?? undefined,
		most: 20,
		translate,
		// Which measures beside the correlations: the regression family, or
		// the ones that read the whole distribution (EASI, δ, mutual
		// information, RSA). The second is a bootstrap per input and is
		// worked out only when asked for.
		family,
		// Which sampled inputs the analysis is over, as sample columns; all of
		// them when absent.
		inputs: Array.isArray(inputs) ? inputs : undefined,
	});
	if (why) queueMicrotask(() => tellWindow(sensModal, why));
}

/**
 * The coefficients are in.
 *
 * Into the dialog that is already up where there is one. Both of its pickers --
 * which series, and at which time -- ask the worker again, and this used to
 * answer by opening another dialog on top: change the time three times and
 * there were four of them stacked, each holding an older table than the one
 * over it.
 */
let sensModal = null;

function acceptSensitivity(m) {
	// Asked for by a window that has been closed since, and by nobody after it.
	if (!state.sensFor) return;
	// Of the sample it was asked of, as in `acceptSummary`.
	const { prob } = state.sensFor;
	if (m.id !== prob.runId) return;
	// Held no more. Said rather than dropped: the reader pressed a button and is
	// owed an answer, even when the answer is no.
	if (m.gone) { sampleGone(prob, sensModal); return; }
	const answer = {
		output: prob.outputs[m.index]?.label ?? '',
		index: m.index,
		t: m.t,
		at: m.at,
		peaks: m.peaks ?? null,
		rows: m.rows,
		curves: m.curves,
		measures: m.measures ?? null,
		distribution: m.distribution ?? null,
		kept: m.kept ?? null,
		sampled: m.sampled ?? [],
		using: m.using ?? null,
		iterations: prob.iterations,
		// The sample is of the model before an edit: the answer is about that
		// model, and the dialog says so, as the global analysis's does.
		stale: probStale(prob),
	};
	if (sensModal) { sensModal.update(answer); return; }
	whenHandsAreFree('What drove it is worked out.', state.sensFor.from, () => {
		sensModal = openSensitivityDialog({
			...answer,
			// Only what the run kept: those are the series it can answer for, and
			// the picker should not offer one it would refuse. Not the varied
			// parameters, which are what it answers *with*.
			outputs: prob.outputs.filter((o) => !o.varied).map((o) => o.label),
			timeUnit: prob.timeUnit,
			logTime: ed.chartScales(state.raw).xLog,
			onAsk: ({ index, at, translate, family, inputs }) => openSensitivity(at, index, translate, family, inputs),
			onClose: () => { sensModal = null; state.sensFor = null; },
		});
	});
}

/**
 * dy/dp: pick the parameters, then integrate the model and its sensitivities.
 *
 * Needs no distributions -- it is a derivative at the values the model holds --
 * so it is offered whatever the model carries, unlike the probabilistic run.
 */
function openLocalSensitivity() {
	if (state.running) { flash('A run is already going. Stop it first.', 'warn'); return; }
	let slots;
	let states;
	let exact = true;
	try {
		const sys = buildSystem(new Project(structuredClone(engineRaw())));
		slots = parameterSlots(sys).map((s) => ({ label: slotLabel(s), value: s.value }));
		states = sys.layout.nstate;
		// Whether `df/dp` will be generated or differenced, which is what the
		// cost sentence in the dialog turns on. Read off the layout rather than
		// by asking for the tangent: generating it is the expensive half, and
		// the three block types that refuse it are a structural fact.
		exact = !(sys.layout.farfields ?? []).some((p) => p.farf?.laplace)
			&& !(sys.layout.wastes ?? []).length
			&& !(sys.layout.events ?? []).length;
	} catch (e) {
		showError(errorParts(e));
		flash(`Sensitivity needs a model that builds. ${whyOf(e, String(e))}`, 'warn');
		return;
	}
	if (!slots.length) { flash('This model has no parameters to differentiate against.', 'warn'); return; }
	openLocalSensitivityPicker({
		slots,
		states,
		exact,
		onRun: (parameters) => {
			const w = ensureWorker();
			const raw = engineRaw();
			state.runId = (state.runId ?? 0) + 1;
			state.dydpRev = state.rev;
			// Its clock counted against the model's output times, as a run's is.
			countAgainst(raw);
			setRunning(true);
			setLoadingStage('building');
			clearError();
			w.postMessage({
				type: 'local-sensitivity',
				id: state.runId,
				project: structuredClone(raw),
				parameters,
				// On the engine chosen beside Run, where there is one.
				engine: engineFor(),
			});
		},
	});
}

/** The sensitivities are in. */
function acceptLocalSensitivity(m) {
	// Of a run stopped since, or made again: not this one's to end.
	if (m.id !== state.runId) return;
	setRunning(false);
	state.dydp = { ...m, rev: state.dydpRev ?? state.rev, timeUnit: state.runUnit ?? modelTimeUnit() };
	showAnswer(`dy/dp: ${plural(m.chosen.length, 'parameter')} in ${(m.stats.ms / 1000).toFixed(1)} s.`, 'info', showLocalSensitivity);
}

let dydpModal = null;

/** The last of them, in their window: when they come in, and from Analyse ▾ → Sensitivity, dy/dp result… after that has been closed. */
function showLocalSensitivity() {
	const m = state.dydp;
	if (!m) return;
	dydpModal?.close();
	dydpModal = openLocalSensitivityResult({
		t: m.t,
		chosen: m.chosen,
		states: m.states,
		timeUnit: m.timeUnit,
		logTime: ed.chartScales(state.raw).xLog,
		stats: m.stats,
		stale: m.rev !== state.rev,
		// Opened again as it was left.
		which: m.which,
		onWhich: (which) => { m.which = which; },
		onClose: () => { dydpModal = null; },
	});
}

/**
 * The realisation matrices for a few series, from the worker that holds them.
 *
 * Several can be on their way at once -- a table of one realisation, another
 * number typed over it, an export -- and each question has a key of its own
 * that its answer brings back, so none is given another's. Asked under the
 * probabilistic run's own id: `state.runId` has moved on if anything has been
 * run since.
 */
const probMatrixWaits = new Map();
let probMatrixKeys = 0;

function acceptProbMatrix(m) {
	const wait = probMatrixWaits.get(m.key);
	probMatrixWaits.delete(m.key);
	wait?.resolve(m.gone ? null : m);
	if (m.gone && m.id === state.prob?.runId) letSampleGo(state.prob.engine ? ENGINE_GONE : STOPPED);
}

/** Resolves with them, or with null where the sample is held no more; rejects, saying why, where they could not be had. */
function askProbMatrices(indices, want = 'all', { compact = false } = {}) {
	const prob = currentProb();
	if (!prob || prob.detached) return Promise.resolve(null);
	return new Promise((resolve, reject) => {
		const key = ++probMatrixKeys;
		probMatrixWaits.set(key, { resolve, reject });
		// `compact`: a series that cannot change over the run comes back as one
		// row, the value in each realisation, rather than that row at every
		// time -- which is what a file wants of it (../io/resultfile.js).
		ensureWorker().postMessage({ type: 'prob-matrix', id: prob.runId, key, indices, want, compact });
	});
}

/**
 * How long Stop waits for the worker to say that it has heard, and then for what
 * was going to come to its end.
 *
 * The first is long enough for a message to cross twice on a busy machine and
 * short enough that nobody sees it: a solve, one long synchronous call, hears
 * nothing, and its worker is ended when this has passed. The second is for one
 * that did hear, and has only to leave what it was waiting for.
 */
const STOP_GRACE = 250;
const STOP_SETTLE = 2000;

/** Whether a Stop is waiting for the worker to come to rest: until it has, the run is still going. */
let stopping = false;

/**
 * Nothing is to run once the run that is going is over.
 *
 * Stop means stop: an edit made while this run was going does not get to start
 * another one the moment this one dies. Both halves of that -- the run already queued
 * behind this one, and the timer of an edit whose 350 milliseconds have not elapsed
 * yet, which would otherwise queue one an instant after the Stop. Nor does a control
 * of the app that moved during it, nor its spread.
 */
function oweNothing() {
	runWanted = null;
	clearTimeout(autoRunTimer);
	autoRunTimer = null;
	appRunWanted = false;
	appSampleWanted = false;
	clearTimeout(appRunTimer);
	appRunTimer = null;
}

/**
 * Ends the run that is going -- of any kind: a sample, a sweep, a saved run being read
 * -- as another model takes the place of the one it is of.
 *
 * Left to go on, it ended over the other model: its curves on that one's chart, on its
 * clock and in its unit of time, under a line that they were out of date by every
 * difference there is between the two; or its window, over a model without the blocks it
 * names. And the other model waited for it before it could be run.
 *
 * Its worker is not waited for, as Stop waits: nothing it holds is on show any more, and
 * the next run has one of its own. But it is told, and has a moment before it is ended,
 * for the workers that it shares a sample over, which it alone can end, and for a job
 * that an engine does for it.
 */
function endRunOfLeftModel(title, results) {
	oweNothing();
	if (!state.running) return;
	state.runId += 1;
	const left = worker;
	if (left) {
		worker = null;
		left.onmessage = null;
		endWorker(left, { shared: true, wait: STOP_GRACE });
		workerGone(REPLACED);
		forgetEngineRun(results);
	}
	setRunning(false);
	flash(`The run of “${title}” was stopped: another model has been opened.`, 'info');
}

/**
 * Stop.
 *
 * `leaving` for the page left while the run goes, its runs let go of
 * (`letRunsGo`): the worker is ended at once rather than given a moment --
 * once the page is hidden it does nothing more, its timers included, until it
 * is shown again -- auto-run is left as it was, and nothing is said on a page
 * nobody sees.
 *
 * @param {{keepAutoRun?: boolean, leaving?: boolean}} [opts]
 */
function cancelSimulation({ keepAutoRun = false, leaving = false } = {}) {
	if (!state.running || (stopping && !leaving)) return;
	oweNothing();
	// And what the run itself has still to say, done as Stop was pressed, is
	// nobody's: the results on screen are the ones that were there.
	state.runId += 1;
	// The scenarios beside it are ended at once: each is one long synchronous
	// solve in a worker of its own, which nothing but that reaches.
	stopScenarios();

	// Stop is a statement about auto-run as much as about this run. Left on, the
	// next edit -- or the one already typed, 350 ms ago -- starts the very run
	// that was just stopped, and the only way out is to keep pressing Stop
	// faster than the model is edited. So the switch goes off, and visibly:
	// this is a control the person set, and changing it behind their back is
	// worse than the run they were trying to escape.
	//
	// Not `autoRunHeld`, which is the other thing: a slow solve holds auto-run
	// back without touching the switch, because nobody asked for that one.
	// Not by the running app's own Stop, which is about the run and has no
	// view of the switch it would be turning off.
	const wasAuto = state.autoRun && !keepAutoRun && !leaving;
	if (wasAuto) {
		state.autoRun = false;
		const box = $('#autorun');
		if (box) box.checked = false;
	}

	if (leaving) {
		worker?.postMessage({ type: 'cancel' });
		dropWorker(LEFT);
		setRunning(false);
		return;
	}
	stopping = true;
	setLoadingStage('stopping');
	endWork().then(() => {
		// Ended otherwise in the meantime: the page left, or the worker failed.
		if (!stopping) return;
		flash(wasAuto ? 'Stopped, and auto-run switched off.' : 'Stopped.', 'info');
		// The run will never report, so nothing else takes the interface out of
		// its running state -- and what is drawn is brought back from it, which
		// has a word of its own where a line of it can be had no more.
		setRunning(false);
	});
}

/**
 * Has the page's worker stop what it is at, and resolves when it is at rest.
 *
 * Asked first, since a message can reach it and can not. It is delivered only
 * between turns of the worker's event loop, and a solve is one long synchronous
 * call: with no answer in `STOP_GRACE` the worker is ended, and what it held goes
 * with it. But a worker that is waiting hears it -- for the Python runtime to
 * come down, for an engine, or for the workers it shares a probabilistic run
 * over, which it alone can end: its own end would leave each of them a core and
 * a matrix with nothing able to talk to them. Such a worker says that it has
 * heard (`cancelled`), and when what was going has ended says what it holds still
 * (`settled`): the run on show and its sample, for which it goes on answering.
 * So stopping a probabilistic run takes nothing away that was there before it.
 */
function endWork() {
	const going = worker;
	if (!going) return Promise.resolve();
	return new Promise((resolve) => {
		let timer = 0;
		const rest = () => {
			clearTimeout(timer);
			going.removeEventListener('message', hear);
			resolve();
		};
		const end = () => {
			if (worker === going) dropWorker(STOPPED);
			rest();
		};
		const hear = ({ data: m }) => {
			if (m?.type === 'cancelled') {
				clearTimeout(timer);
				timer = setTimeout(end, STOP_SETTLE);
			} else if (m?.type === 'settled') {
				if (worker === going && state.results && m.run !== state.results.runId) letGoOf(state.results, STOPPED);
				if (worker === going && state.prob && m.sample !== state.prob.runId) letSampleGo(STOPPED);
				rest();
			}
		};
		going.addEventListener('message', hear);
		timer = setTimeout(end, STOP_GRACE);
		going.postMessage({ type: 'cancel' });
	});
}

/**
 * Lets go of the runs the page's workers hold, as the page is left for
 * another in its tab while the browser keeps it to come back to with Back
 * (its back/forward cache: `pagehide` with `persisted`). A page kept so keeps
 * its workers, frozen with all they hold, and the pages of a site in a tab
 * share one process there, so a reader who went to another page and opened
 * the tool again a few times, an assessment's run in each, ran the tab out of
 * memory. So every worker holding a run is ended as Stop ends one, a run
 * still going with it: the run on show and its sample, the scenarios beside
 * it, the runs kept or opened beside, and the careful run of a check. Their
 * results stay on screen, marked as let go (`LEFT`); whatever waited on their
 * series, a save and a search are told so; the engines are told to let go of
 * the page's runs; and Back says what went (`pageshow`). The worker that
 * works out the values at the start is left: it holds the model built, and
 * no run, and the lines it fills under a large model's boxes would go blank.
 *
 * @returns {{beside: number}|null} how many runs beside went, or null where nothing did
 */
function letRunsGo() {
	// The page's worker, which holds the run on show and its sample; a run
	// going on the page itself (`?mainthread`) is stopped and holds nothing.
	const held = !!worker;
	const going = state.running;
	if (going) cancelSimulation({ leaving: true });
	dropWorker(LEFT);
	let beside = 0;
	let scenarios = 0;
	for (const e of state.scenarioRuns.values()) {
		if (!e.worker) continue;
		try { e.worker.terminate(); } catch { /* gone already */ }
		e.worker = null;
		letGoOf(e.r, LEFT);
		scenarios += 1;
	}
	for (const run of state.stored?.runs ?? []) {
		if (!run.worker) continue;
		try { run.worker.terminate(); } catch { /* gone already */ }
		run.worker = null;
		letGoOf(run.r, LEFT);
		beside += 1;
	}
	// The careful run of *Check the run*, which holds a copy of the run's states.
	const checking = !!checkWorker;
	if (checking) stopCheck?.();
	// And what holds no run, and says in its own window that it stopped: a
	// verification, and a search.
	const asking = !!verifyWorker || !!searchWorker;
	if (verifyWorker) stopVerify('Stopped when the page was left.', { now: true });
	if (searchWorker) {
		endSearch({ now: true });
		state.optOpen?.failed('The search stopped when the page was left: run it again.');
	}
	const any = held || going || scenarios || beside || checking;
	if (any || asking) forgetEngineClient();
	return any ? { beside } : null;
}

/** Whether the run was begun, or stopped, with the keyboard on its button. */
let runHadIt = false;

/**
 * @param {boolean} on
 * @param {{keepStatus?: boolean}} [opts]  `keepStatus` for a run that adds to
 *   the results on screen rather than replacing them -- a scenario ticked
 *   beside results that are current -- whose status line is still true
 */
function setRunning(on, { keepStatus = false } = {}) {
	state.running = on;
	// When all that comes of it here is in its place.
	queueMicrotask(() => commandBox?.again());
	if (on) state.runUnit = modelTimeUnit();
	// A probabilistic run over with no sample of its own -- stopped, or failed --
	// leaves the one before it, which was put away while it went.
	const sampleBack = !on && state.probRunning;
	if (!on) {
		state.primaryBusy = false;
		state.probRunning = false;
		state.curvesOwed = false;
		state.rowsOwed = false;
		stopping = false;
	}
	// A pool is one run's: the next says what it is on for itself.
	state.pool = null;
	const stop = $('#cancel');
	const go = $('#run');
	// The button pressed waits for the run, or goes away with it, and has the
	// keyboard again when the run is over -- Run, for both: a second press of
	// the one key would stop what the first started. A button that waits is
	// left, or some browsers give it the keys all the same.
	runHadIt = on ? runHadIt || document.activeElement === go : runHadIt || document.activeElement === stop;
	if (on && document.activeElement === go) go.blur();
	go.disabled = on;
	stop.hidden = !on;
	if (!on) {
		if (runHadIt && nobodyHasIt()) go.focus({ preventScroll: true });
		runHadIt = false;
	}
	// The progress slot in the footer keeps its space and only appears, so the
	// status line beside it never shifts when a run starts.
	$('#run-progress').classList.toggle('is-on', on);
	if (on) {
		// The last run's numbers go the moment another starts: left up, the
		// steps and the solve time beside a bar that is moving read as this
		// run's. What replaces them is the clock -- when this one started and
		// how long it has been going.
		if (!keepStatus) {
			clearStatus();
			statusOwed = true;
		}
		startRunClock();
		// From the first output time: where the last run got to is not this one's.
		state.gridAt = 0;
		setProgress(0);
		paintAppStatus();
		return;
	}
	stopRunClock();
	// A run that brought no results of its own -- a sample, a tornado, a Stop
	// -- leaves the line blank; the results on screen are still the ones it
	// described, whether a worker holds them or not, so it is put back. Not when
	// the model has moved since: those results are stale, and the line would
	// describe a model no longer here.
	if (statusOwed) {
		statusOwed = false;
		if (state.results && state.results.rev === state.rev) setStatus(state.results);
		// An edit made while it went: nothing was said of it then.
		else renderStaleness();
	}
	paintAppStatus();
	if (sampleBack) showSampleAgain();
	// The matrix, where its view was opened while the run went.
	if (jacobianUp() && !generated.pattern) renderJacobian();
	// A control of the app that moved while this run was going: its run is
	// the one owed now, at wherever the controls stand -- which is also every
	// move made in between, since a run is made at the controls' values and
	// not at the value one of them had when it asked.
	if (appRunWanted) {
		appRunWanted = false;
		runApp();
		return;
	}
	// And a spread asked for during it, which is owed after the run it is
	// to be drawn under.
	if (appSampleWanted) {
		appSampleWanted = false;
		runAppSample();
		return;
	}
	// A scenario ticked while an analysis or a sample went, which a run that is
	// owed takes with it.
	const lacking = scenariosWanted;
	scenariosWanted = false;
	if (lacking && !runWanted) { runLackingScenarios(); return; }
	// Here rather than in `acceptResults`, so that a run which failed or was
	// stopped still lets the edits made during it have their turn. Only if
	// they left the model dirty: what the run that just finished computed may
	// already be this model's.
	if (!runWanted) return;
	const wanted = runWanted;
	runWanted = null;
	// One at other values than the model's is owed whatever the model is.
	if (wanted.substitute) { runSimulation(wanted); return; }
	if (!state.dirty) return;
	if (state.autoRun) scheduleAutoRun();
	else if (wanted.manual) runSimulation({ manual: true });
}

/** The sample there was before a probabilistic run that came to nothing, drawn again wherever a sample is. */
function showSampleAgain() {
	if (!state.prob) return;
	renderResults();
	renderSidebar();
	renderRail();
	renderStaleness();
	renderAppResults();
}

/**
 * The output times a run of the model in `raw` reports its clock against, for
 * the bar to count (`setProgress`), from the first. A replay and dy/dp report
 * a clock as a run does; counted against the times the last run got through,
 * the bar stood at 99% from their first report. None where the model will not
 * build -- the run says why -- and the bar keeps the fraction.
 */
function countAgainst(raw) {
	try {
		state.grid = new Project(structuredClone(raw)).timeGrid();
	} catch {
		state.grid = null;
	}
	state.gridAt = 0;
}

/**
 * @param {number} fraction 0..1, of the span in model time
 * @param {number} [at] the model clock, when the run has one to report
 *
 * **Not** that fraction, where there is anything better. A fraction of the
 * span is a poor account of how far a stiff run has got: the first per cent
 * of the time can be a tenth of the work, and a silo model of 8,427 states
 * sits at 0% for the first ten seconds by that measure. What the run is
 * actually producing is output points, and on a grid that is dense where the
 * model is interesting -- which is every log-spaced grid, and every series a
 * real file carries -- the first few tick over early and the rest follow
 * steadily. So the bar counts points reached, and the clock goes beside it,
 * since a number that moves is the difference between waiting and reloading.
 */
function setProgress(fraction, at = null) {
	const bar = $('#progress');
	if (bar.hasAttribute('data-loading')) bar.removeAttribute('data-loading');
	const grid = state.grid;
	// Monotone, and walked rather than searched: the reports arrive in order.
	if (grid && grid.length > 2 && at != null && Number.isFinite(at)) {
		while (state.gridAt < grid.length && grid[state.gridAt] <= at) state.gridAt++;
	}
	state.primaryFraction = grid && grid.length > 2 && at != null && Number.isFinite(at)
		? state.gridAt / grid.length
		: Math.max(0, Math.min(1, fraction));
	state.primaryAt = at;
	paintProgress();
}

/**
 * The bar, and the words beside it.
 *
 * One run: how far it has got, and its clock. With scenarios running beside
 * it, the share of the whole that is done -- a run that is in counts in full --
 * and how many are in, since one clock would be one scenario's.
 */
function paintProgress() {
	paintAppStatus();
	const bar = $('#progress');
	const text = $('#progress-pct');
	if (!bar || !text) return;
	const batch = [...state.scenarioRuns.values()].filter((e) => e.runId === state.runId
		|| e.running || e.queued);
	let f = state.primaryFraction ?? 0;
	let at = state.primaryAt ?? null;
	let also = '';
	if (batch.length) {
		// The selected scenario's building phase keeps the bar indeterminate
		// while it lasts, as it does alone; once it is in, the bar is the
		// batch's.
		if (!state.primaryBusy && bar.hasAttribute('data-loading')) bar.removeAttribute('data-loading');
		if (bar.hasAttribute('data-loading')) return;
		const shares = [state.primaryBusy ? f : 1,
			...batch.map((e) => (e.running || e.queued ? (e.fraction ?? 0) : 1))];
		f = shares.reduce((a, b) => a + b, 0) / shares.length;
		const done = (state.primaryBusy ? 0 : 1) + batch.filter((e) => !e.running && !e.queued).length;
		also = ` \u00b7 ${done} of ${shares.length} scenarios`;
		at = null;
	} else if (bar.hasAttribute('data-loading')) {
		bar.removeAttribute('data-loading');
	}
	bar.value = f;
	const unit = state.runUnit ?? modelTimeUnit();
	const pool = poolNote(state.pool);
	// A sampled run's count as well: of eight thousand realisations one per
	// cent is eighty, and the count is what the time left is worked out from.
	const e = runClock.eta?.run === state.runId ? runClock.eta : null;
	const count = e && !batch.length
		? ` · ${e.done.toLocaleString('en-US').replace(/,/g, '\u2009')} of ${e.of.toLocaleString('en-US').replace(/,/g, '\u2009')}`
		: '';
	// Padded, and in tabular figures, so the digits do not jog the bar.
	text.textContent = `${String(Math.round(f * 100)).padStart(3, ' ')}%`
		+ (at == null || !Number.isFinite(at) ? '' : ` · ${fmtClock(at)}${unit ? ` ${unit}` : ''}`)
		+ count
		+ also
		+ (pool.text ? ` · ${pool.text}` : '');
	text.title = pool.title;
}

/**
 * How many cores a sampled run is on, from the worker, before it builds.
 *
 * Shown for the length of the run, beside the bar, so a reader who chose a
 * number sees it met -- or, in the tooltip, why it was not.
 */
function acceptPool(m) {
	state.pool = {
		workers: m.workers, asked: m.asked ?? null, why: m.why ?? null, each: m.each ?? null, pool: m.pool ?? null,
	};
	const bar = $('#progress');
	const stage = bar.getAttribute('data-loading');
	if (stage) setLoadingStage(stage);
	else setProgress(bar.value ?? 0);
}

/**
 * The model clock, short enough for the footer.
 *
 * Thousands separated, because the run this exists for spans a hundred
 * thousand years and `102000` is not a number anyone reads at a glance; and
 * without decimals, since a bar that jitters through fractions of a year says
 * less than one that counts them.
 */
function fmtClock(t) {
	const a = Math.abs(t);
	if (a >= 1000) return Math.round(t).toLocaleString('en-US').replace(/,/g, ' ');
	if (a >= 1) return t.toFixed(a >= 100 ? 0 : 1);
	return t.toPrecision(2);
}

/**
 * What a SciPy run is waiting for before it can start.
 *
 * The first one downloads a Python runtime, which takes seconds rather than
 * milliseconds. A progress bar sitting at 0% for that long reads as a hang, so
 * it is replaced by a word about what is actually happening, and the bar goes
 * indeterminate.
 */
/* ---------------------------------------------------------------------------
 * Engines on this machine
 *
 * Served by serve.py, the page can solve a run -- Run, and a probabilistic
 * run -- on the Python engine, the Julia one or the C++ one instead of in the
 * browser. The
 * server says so by writing a token into the page (`kompartment-engines`),
 * which every request to it carries. The choice sits beside Run, and is
 * remembered in this browser as a convenience (`kompartment.engine`): it is a
 * property of the machine, not of a model, so it is never saved with one.
 * What comes back is held as a run made here (see `runOnEngine` in the
 * worker), so everything after the solve -- the chart, the table, the bands,
 * the analyses, the exports -- is the browser's, whichever engine solved it.
 */
const ENGINE_KEY = 'kompartment.engine';

/** What each engine is called in a sentence: `Solving on Julia…`. */
const ENGINE_NAMES = { browser: 'the browser', python: 'Python', julia: 'Julia', cpp: 'C++' };

/** What each is called in the choice beside Run, which reads on from the button: Run on Julia. */
const ENGINE_CHOICES = { browser: 'in the browser', python: 'on Python', julia: 'on Julia', cpp: 'on C++' };

const engines = {
	token: null,
	info: null,
	chosen: 'browser',
	// This tab, to the server: a new run of a kind replaces this tab's last
	// one, as a new run in the browser does.
	client: Math.random().toString(36).slice(2),
};

/** Asks the server which engines it has, when it is the one that served this page. */
async function findEngines() {
	const token = document.querySelector('meta[name="kompartment-engines"]')?.content;
	if (!token) return;
	engines.token = token;
	let info = null;
	try {
		const res = await engineFetch('/engine/info', token);
		if (res.ok) info = await res.json();
	} catch { /* no server, no engines */ }
	if (!info?.engines) return;
	engines.info = info;
	setInterval(sayAlive, ALIVE_EVERY);
	const stored = storedText(ENGINE_KEY);
	const usable = (name) => name === 'browser' || !!info.engines[name]?.available;
	// The server's --engine, where it was given, is how this session was meant
	// to start; otherwise the last choice made here.
	const wanted = info.explicit ? info.default : stored;
	engines.chosen = usable(wanted) ? wanted : usable(info.default) ? info.default : 'browser';
	renderEngineChoice();
}

function renderEngineChoice() {
	const sel = $('#engine');
	if (!sel || !engines.info) return;
	sel.hidden = false;
	for (const opt of sel.options) {
		const e = engines.info.engines[opt.value];
		opt.disabled = opt.value !== 'browser' && !e?.available;
		// Why it cannot be chosen, in the list itself: a greyed entry that
		// does not say why is a question.
		opt.textContent = ENGINE_CHOICES[opt.value] + (opt.disabled ? ` — ${e?.why ?? 'not here'}` : '');
	}
	sel.value = engines.chosen;
}

/** The engine a run goes to, as the worker takes it; null for the browser. */
function engineFor() {
	if (!engines.token || engines.chosen === 'browser') return null;
	if (!engines.info?.engines[engines.chosen]?.available) return null;
	return { name: engines.chosen, token: tokenNow(engines.token), client: engines.client };
}

/**
 * The engine for a scenario run beside the selected one: the same, asked as a
 * page of its own, so that the engine holds that scenario's run beside the
 * selected one's rather than in its place (see serve.py).
 */
function scenarioEngine(name) {
	const e = engineFor();
	return e ? { ...e, client: `${e.client}#${name}` } : null;
}

/**
 * Tells the server this page is going: every run and sample the engines hold for
 * it, and for the scenarios it ran beside them, let go of now rather than after
 * the two hours the server keeps one nobody asks about. Kept alive: the page is
 * going.
 */
function forgetEngineClient() {
	if (!engines.token) return;
	engineFetch(`/engine/clients/${encodeURIComponent(engines.client)}/forget`, engines.token, { method: 'POST', keepalive: true }).catch(() => {});
}

/**
 * How often a page waiting on an engine tells serve.py it is still there. Its
 * worker asks after the job a few times a second, but not while it works on
 * something else -- bringing an assessment's run over from the engine is a
 * minute of that -- and a job nothing is heard of for two minutes is taken for
 * a closed page's, and stopped (`UNWATCHED` in serve.py).
 */
const ALIVE_EVERY = 10_000;

/** Whether something this page asked of an engine may be going: a run of any kind, a scenario beside it, a calibration, a verification. */
function waitingOnEngine() {
	return state.running || scenariosBusy() || !!searchWorker || !!verifyWorker;
}

/**
 * How often a page with runs kept beside it on an engine tells serve.py it is
 * still there when it waits on nothing: well inside the two hours a run kept
 * beside lives after its page was last heard from.
 */
const KEPT_ALIVE_EVERY = 600_000;
let keptAliveAt = 0;

/** Tells serve.py this page is still there, while it waits on an engine or has runs kept on one. */
function sayAlive() {
	if (!engines.token) return;
	const keeping = (state.stored?.runs ?? []).some((run) => run.engineRun);
	if (!waitingOnEngine() && !(keeping && Date.now() - keptAliveAt >= KEPT_ALIVE_EVERY)) return;
	if (keeping) keptAliveAt = Date.now();
	engineFetch(`/engine/clients/${encodeURIComponent(engines.client)}/alive`, engines.token, { method: 'POST' }).catch(() => {});
}

/** Tells the engine holding a run that the page has let go of it. Kept alive: the page may be going. */
function forgetEngineRun(r) {
	if (!r?.engineRun || !engines.token) return;
	engineFetch(`/engine/runs/${r.engineRun}/forget`, engines.token, { method: 'POST', keepalive: true }).catch(() => {});
}

const LOADING_STAGE = {
	runtime: 'Downloading Python (first SciPy run only)…',
	packages: 'Downloading NumPy and SciPy…',
	starting: 'Starting the Python interpreter…',
	// Not a download: generating the derivative, the tangent function and the
	// sparsity pattern, which on a model of ten thousand states is seconds
	// before the first step is taken. See the worker.
	building: 'Building the model…',
	// Built, and stepping -- but not yet far enough to have reached the first
	// output point. Its own word, because "building" through the first minute
	// of a solve is the label that made a slow model look like a stuck one.
	solving: 'Solving…',
	// A whole solve of a model so far only solved in parts, to find out which
	// is the quicker here: see `splitKnowledge`.
	comparing: 'Solving whole this once, to compare with solving in parts…',
	// Asked to stop, and not yet at rest: see `endWork`.
	stopping: 'Stopping…',
	// On an engine on this machine (see `engineFor`): `{engine}` is its name.
	'engine-sending': 'Sending the model to {engine}…',
	'engine-starting': 'Starting {engine}…',
	'engine-waiting': 'Waiting for {engine} to finish the run before this one…',
	'engine-building': 'Building the model on {engine}…',
	'engine-solving': 'Solving on {engine}…',
	'engine-elsewhere': '{engine} does not do this: doing it in the browser…',
	'engine-writing': '{engine} is writing the results…',
	'engine-receiving': 'Fetching the results from {engine}…',
	'engine-reading': 'Reading the results from {engine}…',
	// A results file opened on an engine (see `engineDirectory`).
	'engine-handing': 'Handing the file to {engine}…',
	'engine-opening': 'Opening the run on {engine}…',
};

/** A stage in words, `detail` being the engine it is about where it is about one. */
const stageSaid = (stage, detail) => (LOADING_STAGE[stage] ?? String(stage)).replace('{engine}', ENGINE_NAMES[detail] ?? 'the engine');

function setLoadingStage(stage, detail) {
	const bar = $('#progress');
	const text = $('#progress-pct');
	if (stage === 'ready' || !stage) {
		bar.removeAttribute('data-loading');
		bar.max = 1;
		setProgress(0);
		return;
	}
	// A <progress> with no value is the indeterminate one.
	bar.removeAttribute('value');
	bar.setAttribute('data-loading', stage);
	const pool = poolNote(state.pool);
	const engine = String(stage).startsWith('engine-');
	text.textContent = stageSaid(stage, detail) + (pool.text ? ` · ${pool.text}` : '');
	text.title = engine ? pool.title : (detail || pool.title);
}

/**
 * Called after any edit. Re-renders the views and re-runs, unless the last
 * solve was slow enough that doing so on every keystroke would be annoying.
 *
 * @returns {boolean} false where it was taken back, as it would have changed a
 *   locked block (`heldBack`): the model is then the one from before it
 */
function modelChanged(opts = {}) {
	modelEdits += 1;
	// Working on in the model that replaced one puts the offer to bring that
	// one back away; it stays in the list at the top.
	if (asideOffer) { asideOffer = null; renderAsideOffer(); }
	// One the grid draws differently, though no number moved: see `gridEdits`.
	if (opts.grid) gridEdits += 1;
	// Any edit calls off a pending cut: a move whose source has been changed
	// under it is a move nobody asked for. The paste clears it before it moves
	// anything, so this does not cancel the move it is performing.
	clearPendingCut();
	// A lock is honoured here, before anything else looks at the edit: every
	// edit arrives through this one function, so this is the one place a lock
	// cannot be walked round. What it does is put the block back, not refuse
	// the whole edit -- an edit that touched one locked block and four others
	// should keep the four. The edits that cannot be taken apart so, a new name
	// or a deletion, are refused before they are made: `refuseLocked` in
	// ../domain/edit.js.
	const held = qa.restoreLocked(state.raw, state.locked);
	ed.pruneLayout(state.raw);
	// A block made away from the diagram gets its place on it here, as the
	// diagram would give it when it next draws: that was after the step was
	// recorded, and doing the edit again laid it out anew.
	ed.autoLayout(state.raw);
	// A flux unit follows from its donor, that donor's unit and the model's
	// time unit -- any of which this edit may have been. Re-deriving once here
	// covers every path, including the matrix editor and the JSON tab.
	ed.syncDerivedUnits(state.raw);
	const reached = heldBack(state.raw);
	if (reached) {
		backToLastStep();
		// Every view, whatever the edit would have asked for: the model is another object.
		republish({ soft: true });
		flash(reached, 'warn');
		return false;
	}
	state.dirty = true;
	// After both of those, so that a step back lands on a model that is
	// already settled rather than on one the next edit would have tidied.
	undoStack.record(state.raw, viewNow(), {
		coalesce: opts.coalesce ?? null,
		layoutOnly: !!opts.layoutOnly,
		// What to call the step, where the edit knows better than a diff of
		// the blocks can: an edit of the app changes none of them.
		label: opts.label ?? null,
		// What the editor was pointed at, which is what names an edit that
		// changed a value rather than the shape of anything.
		hint: state.settingsFor ?? state.selection?.name ?? null,
	});
	faultLine?.settled({ asStep: true });
	if (!opts.layoutOnly) {
		state.rev += 1;
		// The last run's failure was about the model as it was. Editing it --
		// including deleting the block the message names, which is the obvious
		// way to answer one -- makes the message about a model that no longer
		// exists, and the strip went on saying "from the last run" over a fault
		// the reader had already fixed, with no way to dismiss it. What *is*
		// still wrong is re-derived by `rescanProblems` on every edit; this one
		// is found again by the next run if it is still there.
		state.runProblem = null;
		// And the build's, which is looked for again straight away.
		recheckBuild();
	}
	// Before the model is shown: a view asks this which blocks can be typed in.
	state.locked = qa.lockedCopies(state.raw);
	republish(opts);
	sayHeld(held);
	sayValuesGone();
	return true;
}

/**
 * Why an edit cannot stand, where what follows from it reaches a locked block:
 * a flux has its unit and its lists from its donor, and the first compartment
 * of a transport its lists from what the last one gives to, so an arrow drawn
 * or a list changed elsewhere can come to one. That is no part of the edit that
 * can be left out, as a value typed in the block itself is (`restoreLocked`).
 * Null where nothing locked is reached -- nor where the model as its last step
 * left it would have come to the same, which is no doing of this edit.
 *
 * @param {object} raw  the model with the edit in it, settled
 * @param {(name: string) => boolean} [counts]  which of the locked ones it is asked of
 * @returns {EditError|null}
 */
function heldBack(raw, counts = () => true) {
	const reached = qa.touchedLocks(raw, state.locked).filter(counts);
	if (!reached.length || typeof undoStack.cur !== 'string') return null;
	const was = JSON.parse(undoStack.cur);
	ed.syncDerivedUnits(was);
	const anyway = new Set(qa.touchedLocks(was, state.locked));
	const names = reached.filter((name) => !anyway.has(name));
	return names.length ? ed.heldByLock(names) : null;
}

/** The model as its last step left it, in place of the one an edit was begun on. */
function backToLastStep() {
	graph?.cancelGesture();
	clearPendingCut();
	state.raw = ed.keepStamps(JSON.parse(undoStack.cur), state.raw);
	state.locked = qa.lockedCopies(state.raw);
	followPicks();
	const there = (name) => !!ed.findBlock(state.raw, name) || ed.systems(state.raw).includes(name);
	if (state.selection && !there(state.selection.name)) state.selection = null;
	state.picked = (state.picked ?? []).filter(there);
	const system = graph?.currentSystem ?? '';
	graph?.setSystem(system && ed.systems(state.raw).includes(system) ? system : '');
}

/**
 * That values set per index have gone with the lists they were for, where the
 * edit just made has taken some: see `takeValuesGone` in ../domain/edit.js.
 *
 * Once whoever made the edit has said what it did, since this is the part that
 * was not asked for.
 */
function sayValuesGone(after) {
	const said = describeValuesGone(ed.takeValuesGone(state.raw), after);
	if (said) queueMicrotask(() => flash(said, 'warn'));
}

/** What a lock has just refused, in words. */
function sayHeld(held) {
	if (!held.length) return;
	flash(`${held.join(', ')} ${held.length === 1 ? 'is' : 'are'} locked — `
		+ `${held.length === 1 ? 'that change was' : 'those changes were'} put back. `
		+ `Unlock ${held.length === 1 ? 'it in its' : 'them in their'} settings to edit ${held.length === 1 ? 'it' : 'them'}.`, 'warn');
}

/**
 * Shows the model as it now stands, everywhere it is shown.
 *
 * The tail of `modelChanged`, shared with undo: putting an older model back is
 * not an edit -- nothing needs pruning, nothing needs re-deriving, and nothing
 * goes into the history -- but everything that looks at a model afterwards has
 * to look again, in the same order and for the same reasons.
 */
function republish(opts = {}) {
	// The settings dialog is an editor over the same model: an edit made
	// anywhere may change what it should be showing. Except an edit the dialog
	// is in the middle of making with a control that must survive it: a colour
	// picker reports every colour it passes over, and rebuilding the dialog
	// under it destroyed the input the picker belonged to, which closed the
	// picker at the first click. Those say `keepModal`, and ask for the
	// refresh themselves once the picker is done.
	if (!opts.keepModal) refreshModal();
	// Re-scanned on every edit rather than only when something is typed into a
	// field: a name change three blocks away can break an equation nobody is
	// looking at, and a broken model has to say so wherever it is broken from.
	// Without the rail: `renderEditorViews` two lines down renders it, and
	// building the tree of every block in the model twice is most of what an
	// edit used to cost.
	if (!opts.appOnly) rescanProblems({ rail: false });
	updateDirtyBadge();
	// Whether there is anything to write, which every edit changes.
	renderSaveButton();
	// Kept for next time, after the typing stops. Here rather than in
	// `modelChanged` so that undo and redo are kept too: what the draft is
	// for is the model on screen, however it got there.
	draftKeeper.note();
	leaveLinkAddress();
	renderEditorViews(opts);
	// The JSON tab is rewritten when it is looked at (`selectTab`), not on
	// every edit: serialising the whole model into a textarea nobody can see
	// -- twelve megabytes of it, pretty-printed, for the largest model here --
	// was the single most expensive thing a keystroke did.
	if (state.tab === 'model') renderModelEditor();
	renderUndoButtons();
	if (opts.layoutOnly) {
		// Moving a node changes nothing about the numbers -- but an edit that
		// did may still be waiting for a run, and that is what the badge is
		// about, so it is asked rather than assumed. A model with no results
		// at all is owed one, as `setModel` has it.
		state.dirty = !state.results || resultsAreStale();
		updateDirtyBadge();
		return;
	}
	// Before a run here, Ecolego's stored run is shown only while the model
	// counts time in the unit it was made in, which an edit can change.
	restateStoredRun();
	// A model with a broken equation is not handed to the solver, and there is
	// no run coming -- so whatever is on the chart is now out of date and has
	// to stop being shown. `renderResults` reads the same test.
	if (!state.autoRun || opts.soft) { renderStaleness(); return; }
	if (autoRunHeld()) { renderStaleness(); return; }
	scheduleAutoRun();
	renderStaleness();
}

/**
 * Where the editor is looking, to be put back with the model it belongs to.
 *
 * Undoing a deletion that does not select what it brought back leaves the
 * block found again but lost, somewhere in a diagram that may not even be the
 * one on screen -- so the selection and the sub-system being shown travel with
 * each step. They are copied out: `picked` is edited in place elsewhere.
 */
function viewNow() {
	return {
		selection: state.selection ? { ...state.selection } : null,
		picked: [...state.picked],
		system: graph?.currentSystem ?? '',
	};
}

/**
 * Steps the model back or forward through the edits made to it.
 *
 * The whole model is replaced, which is the point: an undo that walked back
 * over one edit could only be as correct as that edit's inverse, and there are
 * a hundred edits. See undo.js.
 */
function timeTravel(back) {
	// An edit that a fault of the tool's cut short is no step of its own, and
	// is what there is to take back first.
	if (back && faultLine?.takeBack()) return;
	const step = back ? undoStack.undo() : undoStack.redo();
	if (!step) {
		flash(back ? 'Nothing left to undo.' : 'Nothing to redo.', 'info');
		return;
	}
	modelEdits += 1;
	// A gesture still in the pointer's hands writes to the model as it moves,
	// and would go on writing to the one that has just been replaced.
	graph?.cancelGesture();
	// And a cut marked against the model being stepped away from means
	// nothing against the one arriving.
	clearPendingCut();
	// What has the keyboard may be drawn again by the step, or go with it.
	const giveBack = lendKeyboard();
	const was = state.raw;
	// The chart's scales and prefixes are the model's, and so are its axes and
	// views saved by name and the limits and the measurements on it, so a step
	// can be a change to them -- one that changes no number and so redraws
	// nothing unless asked. So is what a sample is summed up by.
	const drawnFrom = () => JSON.stringify([ed.chartScales(state.raw), ed.chartPrefixes(state.raw),
		ed.chartPresets(state.raw), ed.chartViews(state.raw), referencesOf(state.raw)]);
	const drawnWere = drawnFrom();
	const summedWere = summedBy(state.raw);
	// When the file was made and last saved are facts about the file, not
	// edits: stepping back through the model leaves them as they are.
	state.raw = ed.keepStamps(step.raw, state.raw);
	// The locks are the ones of the model stepped to. Held against those of the
	// model stepped away from, the next edit, of anything, put back a value that
	// had just been taken back, with the lock that came after it.
	state.locked = qa.lockedCopies(state.raw);
	followPicks();
	// A step back over the model being given another data file names the one
	// it had: the page holds that one aside, and takes it up again.
	if (!dataFileFits(state.dataFile, state.raw) && dataFileFits(state.dataFileAside, state.raw)) {
		[state.dataFile, state.dataFileAside] = [state.dataFileAside, state.dataFile];
	}
	// Whatever the step brought back is what the step was about, so that is
	// what ends up selected -- the stored selection only says where the editor
	// was pointed before. The two differ exactly where it matters: deleting
	// clears the selection before the deletion is recorded, so the step
	// remembers nothing selected, and an undo that honoured that would put
	// three blocks back and leave them lost in the diagram.
	const brought = broughtBack(was, state.raw);
	if (brought.length) {
		state.picked = brought.map((b) => b.name);
		state.selection = brought[0];
	} else {
		state.selection = step.view?.selection ?? null;
		state.picked = step.view?.picked ?? [];
	}
	// Back to the diagram the edit was made on -- or to the one holding what
	// the step brought back, which is the same thing except when the edit was
	// made somewhere else and reached in, or was made inside a sub-system it
	// renamed. Either way, not to a sub-system the step itself removed: the
	// top level is where its blocks now are.
	// Before `republish`, not after: switching canvases clears the diagram's
	// own selection, and the re-render inside republish is what puts the
	// selection back -- in the other order the blocks would come back on the
	// right canvas with nothing highlighted.
	const made = step.view?.system ?? '';
	const where = brought.length && !brought.some((b) => b.kind === 'system' && isWithin(made, b.name))
		? parentOf(brought[0].name)
		: made;
	graph?.setSystem(where && ed.systems(state.raw).includes(where) ? where : '');
	state.dirty = true;
	if (!step.layoutOnly) {
		state.rev += 1;
		// As after an edit: what the last run and the last build found was said
		// of the model this step has just replaced. It is the same model but for
		// that step, so what building it costs is known already.
		state.runProblem = null;
		if (startCost.model === was) startCost = { ...startCost, model: state.raw };
		recheckBuild();
	}
	republish({ layoutOnly: step.layoutOnly });
	if (drawnFrom() !== drawnWere) {
		// A name the step took away is not what the chart is at any more.
		const opts = state.chartOpts;
		if (opts.preset && !ed.chartPresets(state.raw).some((p) => p.name === opts.preset)) opts.preset = null;
		for (const k of ['view', 'lastView']) {
			if (opts[k] && !ed.chartViews(state.raw).some((v) => v.name === opts[k])) opts[k] = null;
		}
		renderPickBars();
		if (shownRun()) renderChart();
		refsWindow?.refresh();
	}
	sumUpAgain(summedWere);
	keyboardBack();
	if (nobodyHasIt()) giveBack({ preventScroll: true });
	flash(`${back ? 'Undid' : 'Redid'}: ${step.label}`);
}

/**
 * Whether the keyboard belongs to something being typed into.
 *
 * A checkbox and a button are `<input>` and `<button>` too, and Cmd+Z with one
 * of them focused means undo -- so this asks what the field does with text
 * rather than what tag it is.
 */
function isTyping(node) {
	if (!node) return false;
	if (node.isContentEditable) return true;
	if (node.tagName === 'TEXTAREA') return true;
	if (node.tagName !== 'INPUT') return false;
	return !['checkbox', 'radio', 'button', 'submit', 'color', 'range', 'file']
		.includes(node.type);
}

/** The two buttons, saying what they would take back or put back. */
function renderUndoButtons() {
	// Drawn again wherever the history has the model anew: see ./faultstrip.js.
	faultLine?.settled();
	const undo = $('#undo');
	const redo = $('#redo');
	if (!undo || !redo) return;
	// The last step back pressed with a key leaves the keyboard with the way
	// forward again, which there is now; and the other way about.
	const on = [undo, redo].find((b) => b === document.activeElement && b.matches(':focus-visible'));
	undo.disabled = !undoStack.canUndo;
	redo.disabled = !undoStack.canRedo;
	if (on?.disabled) (on === undo ? redo : undo).focus();
	undo.title = undoStack.canUndo
		? `Undo ${undoStack.undoLabel} (Cmd/Ctrl+Z)`
		: 'Nothing to undo (Cmd/Ctrl+Z)';
	redo.title = undoStack.canRedo
		? `Redo ${undoStack.redoLabel} (Cmd/Ctrl+Shift+Z)`
		: 'Nothing to redo (Cmd/Ctrl+Shift+Z)';
}

/**
 * Whether a slow solve has switched auto-run off for now.
 *
 * Re-running on every keystroke's commit is only pleasant while a solve is
 * quick, so a slow one turns it off until the next run is asked for by hand.
 * Scoped to the solver it was measured under: the whole point of the SciPy
 * solvers is that they are an independent implementation rather than a fast
 * one, and a single slow run under one of them used to turn auto-run off for
 * the rest of the session -- including after switching back to a solver that
 * takes milliseconds.
 */
function autoRunHeld() {
	if (state.lastSolveMs <= 1500) return false;
	return (state.raw?.simulation?.solver ?? DEFAULT_SOLVER) === state.lastSolveSolver;
}

/** The one place an auto-run is armed, so everything that waits on one agrees. */
function scheduleAutoRun() {
	clearTimeout(autoRunTimer);
	autoRunTimer = setTimeout(() => { autoRunTimer = null; runSimulation(); }, 350);
}

// --- what the equations work out to at the start ----------------------------

/**
 * How long working the values out may take before it stops doing it by itself.
 *
 * The whole model has to be built to evaluate any of it, and building is the
 * expensive half: a millisecond or two on the bundled examples, about 100 ms
 * on an imported model of 1,141 blocks, 330 ms on ERICA's 30 blocks over a
 * thousand nuclides each, 2.4 s on a landscape model of 4,278, and 2.2 s on
 * the largest imported assessment (798 compartments over 54 nuclides). Size is
 * no guide -- those ERICA models are the smallest in the corpus by block count
 * and among the slowest to build -- so the cost is measured once per model and
 * the answer remembered, which is what `importblocks.js` does with its own
 * build check and for the same reason.
 *
 * It is done in a worker of its own (`previewWorker`), so the page does not
 * stop while it happens; what the budget saves is a core kept busy after every
 * edit. On the page -- where a worker cannot be had -- it stops the page, and
 * the budget is the old one.
 */
const START_BUDGET = 3000;
const START_BUDGET_ON_PAGE = 400;

/**
 * The values, and what they were worked out from: which worker build, and the
 * blocks read out of it so far -- `null` for one that has no values.
 */
let startValues = { model: null, rev: -1, id: 0, answers: null, at: null };
/** What the last attempt cost, where, and which model that was. */
let startCost = { model: null, ms: 0, budget: START_BUDGET };
let startTimer = null;

/**
 * The worker the values are worked out in: one of its own, beside the run's,
 * so that neither waits for the other. Started when first asked, and put down
 * if it fails, for the page to do the work itself.
 */
let preview = null;

function previewWorker() {
	if (preview) return preview.worker ? preview : null;
	try {
		const w = new Worker(new URL('../worker/sim-worker.js', import.meta.url), { type: 'module' });
		preview = { worker: w, seq: 0, waiting: new Map() };
		w.onmessage = (ev) => {
			const m = ev.data;
			const key = `${m?.type}:${m?.id}`;
			const answer = preview?.waiting.get(key);
			if (!answer) return;
			preview.waiting.delete(key);
			answer(m);
		};
		w.onerror = () => {
			// Answered with nothing, and not asked again: the page does it.
			const waiting = preview?.waiting ?? new Map();
			preview = { worker: null, seq: 0, waiting: new Map() };
			for (const answer of waiting.values()) answer(null);
			try { w.terminate(); } catch { /* gone either way */ }
		};
	} catch {
		preview = { worker: null, seq: 0, waiting: new Map() };
	}
	return preview.worker ? preview : null;
}

/** One question to the worker, answered by the reply of the same type and id -- or null. */
function askPreview(p, message) {
	return new Promise((resolve) => {
		p.waiting.set(`${message.type}:${message.id}`, resolve);
		p.worker.postMessage(message);
	});
}

/**
 * The values as they stand, or null while they are being worked out.
 *
 * Deliberately not computed here: this is called from the panel renderers,
 * which run on every edit and on every keystroke in the block search box. A
 * stale answer schedules the work and says nothing until it is done.
 */
function startValuesNow() {
	if (!state.raw) return null;
	if (startValues.model === state.raw && startValues.rev === state.rev) {
		return startValues;
	}
	scheduleStartValues();
	return null;
}

function scheduleStartValues() {
	clearTimeout(startTimer);
	// Measured once per model and then left alone: a model that takes two
	// seconds to build is a model where this would cost two seconds on every
	// edit, which is not worth one line under a box. Kept against the model it
	// was measured on, because a landscape model's cost says nothing about the
	// two-compartment one pasted into the JSON tab after it -- and a model
	// arrives by more routes than `setModel`.
	if (startCost.model === state.raw && startCost.ms > startCost.budget) return;
	startTimer = setTimeout(async () => {
		startTimer = null;
		if (!await computeStartValues()) return;
		// Written into the lines that are already on screen rather than by
		// rendering the panels again: re-rendering the settings dialog would
		// take the focus out of whatever box was being typed into.
		fillStartValues(document, startValueFor);
		// The exception is the Information view, where the answer decides what
		// rows there are to write into -- a block carries a value per index,
		// and the list of them cannot be filled in if it was never built. That
		// card holds nothing that can be typed into, so it is built again.
		renderInfoCard();
	}, 400);
}

/** @returns {Promise<boolean>} whether there is anything new to write out */
async function computeStartValues() {
	const model = state.raw;
	const rev = state.rev;
	const p = previewWorker();
	if (!p) return computeStartValuesHere(model, rev);
	// The model as the worker is to read it: the undo stack's text, which is
	// the model as it stands and has been written out already -- stringifying
	// it again was 70 ms of a large model's opening.
	const text = typeof undoStack.cur === 'string' ? undoStack.cur : JSON.stringify(model);
	const id = ++p.seq;
	const reply = await askPreview(p, { type: 'start-values', id, text });
	if (!reply) return computeStartValuesHere(model, rev);
	// A model opened, pasted or undone while the worker built this one: the
	// answer is about a model nobody is looking at, and its cost says nothing
	// about the one that replaced it.
	if (state.raw !== model || state.rev !== rev) return false;
	startCost = { model, ms: reply.ms, budget: START_BUDGET };
	startValues = { model, rev, id, answers: reply.fault ? null : new Map(), at: null };
	noteBuildProblem(reply.fault ? Object.assign(new Error(reply.fault.message), reply.fault) : null);
	noteStartWarnings(reply.fault ? [] : reply.warnings ?? reply.layers);
	sayStartBudget();
	return true;
}

/** The same, on the page, where no worker can be had: it stops the page while it builds. */
async function computeStartValuesHere(model, rev) {
	let at = null;
	// Loaded when something first asks, like the main-thread solver above and
	// for the same reason: this pulls in the whole builder, and an editor that
	// nobody has asked a value of should not be waiting for it to parse.
	let valuesAtStart;
	try {
		({ valuesAtStart } = await import('../sim/atstart.js'));
	} catch {
		// It will not appear on a second attempt either, and the panels ask
		// again on every render: without latching, a failed fetch is a request
		// every 400 ms for the rest of the session.
		startCost = { model, ms: Infinity, budget: START_BUDGET_ON_PAGE };
		return false;
	}
	// The first of those imports is a real fetch, and a model can be opened,
	// pasted or undone while it is in flight.
	if (state.raw !== model || state.rev !== rev) return false;
	// Timed from here, so what is measured is the work rather than the fetch.
	const started = Date.now();
	let fault = null;
	try {
		at = valuesAtStart(new Project(structuredClone(model)));
	} catch (e) {
		// A model that will not build has no values; a fault the builder
		// names is one the run would stop on -- see `noteBuildProblem`.
		at = null;
		fault = e;
	}
	startCost = { model, ms: Date.now() - started, budget: START_BUDGET_ON_PAGE };
	startValues = { model, rev, id: 0, answers: null, at };
	noteBuildProblem(fault);
	noteStartWarnings(at?.warnings ?? at?.layers);
	sayStartBudget();
	return true;
}

/**
 * Said once, when it gives up, because a line that quietly stops appearing
 * reads as a fault rather than as a decision.
 */
function sayStartBudget() {
	if (startCost.ms <= startCost.budget) return;
	flash(`Working out what the equations come to at the start takes `
		+ `${fmtTime(startCost.ms / 1000)} s on this model, which is too `
		+ `long to repeat after every edit — so those lines will not be `
		+ `brought up to date again. A run shows the same numbers, in the `
		+ `table's first row.`, 'info');
}

/** Blocks asked about since the last question went to the worker. */
let startAsking = null;

/**
 * Asks the worker for one block's values, with every other asked for in the
 * same moment: a settings dialog asks for each of its boxes, the Information
 * view for its block, and one message carries them all.
 */
function askStartOf(name) {
	const sv = startValues;
	if (!sv.answers || !preview?.worker) return;
	if (startAsking) { startAsking.names.add(name); return; }
	startAsking = { names: new Set([name]) };
	queueMicrotask(async () => {
		const names = [...startAsking.names];
		startAsking = null;
		const reply = await askPreview(preview, { type: 'start-of', id: sv.id, names });
		// For the build that was asked, and no other.
		if (startValues !== sv || !reply?.answers) return;
		for (const [n, found] of reply.answers) sv.answers.set(n, found ?? null);
		fillStartValues(document, startValueFor);
		renderInfoCard();
	});
}

/**
 * One equation's values at the start, for the line under its box.
 *
 * `key` is the property the equation was written in -- `initial`, `equation`,
 * `rate`, `target`, `delay`, `first`, `second` -- which is what the settings
 * dialog already calls the field. Without a key it is the block's own value,
 * which is what the chart would draw for it. Null while it is being worked
 * out, and the line is written when it is.
 */
function startValueFor(name, key = null) {
	const sv = startValuesNow();
	if (!sv) return null;
	let found;
	if (sv.at) {
		found = sv.at.of(name);
	} else if (sv.answers) {
		if (!sv.answers.has(name)) {
			askStartOf(name);
			return null;
		}
		found = sv.answers.get(name);
	}
	if (!found) return null;
	if (!key) return found.own;
	return found.fields.get(key) ?? null;
}

/**
 * What a problem says, as it is read, where its block is named beside it: a
 * refusal of the loader's begins with the block's name, for a place that names
 * none.
 */
function faultWords({ where, message }) {
	const said = String(message ?? '');
	return asRead(where && said.startsWith(`${where}: `) ? said.slice(where.length + 2) : said);
}

/**
 * The problems that belong to a named block, one message each.
 *
 * The diagram marks a block rather than listing its faults, so a block with
 * three broken fields gets one badge and the first message -- with the count,
 * since "and 2 more" on the badge is the difference between fixing one field
 * and thinking you are done.
 */
function marksByName() {
	const entries = state.problems
		.filter((p) => p.where)
		.map((p) => ({ where: p.where, level: 'error', message: `${p.what}: ${faultWords(p)}` }));
	// The warnings too, in amber: a unit that disagrees with its equation, a
	// far-field release delivered where it is counted twice. The model runs
	// with them, which is why they are a different colour, and not why they
	// should be harder to find.
	//
	// Always, whatever `show_warning_list` says. Putting the summary away is
	// a decision about a panel across the top of the window; a glyph beside a
	// name costs nothing and is how a warning is found once the list is gone.
	for (const w of state.warnings) {
		entries.push({ where: w.name, level: 'warning', message: asRead(w.message) });
	}
	for (const w of runWarningsShown()) {
		entries.push({ where: w.block, level: 'warning', message: `After the last run: ${asRead(w.message)}` });
	}
	// Not the values only results read, though: a landscape model has a
	// concentration per object not there yet, thirty of them, and a mark on
	// each would hide the ones that stop a run. Their own settings say it.
	for (const w of startWarningsShown()) {
		if (w.stops === false) continue;
		entries.push({ where: w.block, level: 'warning', message: `At the start of a run: ${asRead(w.message)}` });
	}
	// And a fault found by building the model -- by the last run, or by the
	// build behind the values at the start -- when it names a block. Those
	// used to reach the strip and nothing else: a waste package whose rate
	// would not compile looked like every other block on the diagram, in the
	// tree and in its own settings, however long the strip said otherwise.
	for (const p of [state.runProblem, state.buildProblem]) {
		if (p?.where && !state.leftOut.has(p.where)) entries.push({ where: p.where, level: 'error', message: `${p.what}: ${faultWords(p)}` });
	}
	// Carried up to every sub-system on the way down to the block, so a
	// fault in `foo.bar.Expr` is a mark on `foo` at the top level, on
	// `foo.bar` inside `foo`, and on `Expr` inside `foo.bar`. See
	// `edit.propagateMarks`.
	return ed.propagateMarks(entries);
}

/**
 * What is wrong with the model, and where.
 *
 * Two sources, kept apart because they answer at different times: the
 * equations, which can be scanned from the model as it stands, and the last
 * run, whose failure is a fact about an attempt rather than about the text.
 * Building a `Project` is included in the first because a great deal of what
 * makes a model unrunnable -- a missing half-life, a bad time span, an entry
 * keyed by a dimension its block does not have -- is only found there, and it
 * names the block it is about.
 */
/**
 * Everything wrong with the model, found and shown.
 *
 * `rail` is false where the caller is about to render it anyway. That is the
 * edit path: `republish` scans and then calls `renderEditorViews`, which
 * renders the rail -- so the rail, and the tree of every block in the model
 * inside it, was being built twice for one edit. On a model of 1,350 blocks
 * that was 104 ms and then 29 ms of the 206 an edit took. The other two
 * callers -- the JSON tab's Apply, and opening a file -- scan *after* they
 * render, because a model can arrive with something already wrong in it, and
 * those still want the rail brought up to date.
 */
/**
 * What the model says about itself as a whole (`ed.modelFacts`), kept while
 * the model it was worked out of is unchanged: `state.raw` is the same object
 * -- a step of undo, a file and the JSON tab each put a new one in its place
 * -- and `state.rev` has not moved, which every edit moves but one that only
 * moves something, changes how it looks or changes what a view shows
 * (`layoutOnly`). None of the facts depends on those, so the Information view
 * on every click, and the problem scan after every move, read them again
 * rather than walking every equation of the model again.
 */
let factsHeld = null;
function modelFacts() {
	if (factsHeld?.raw !== state.raw || factsHeld.rev !== state.rev) {
		factsHeld = { raw: state.raw, rev: state.rev, facts: ed.modelFacts(state.raw), build: undefined };
	}
	return factsHeld.facts;
}

/**
 * Why the model will not build, or null: the loader's own word on what the
 * scans before it have not caught. Kept with the facts, since it is as much a
 * fact about the model as they are, and it builds a copy of the whole model.
 */
function buildFailure() {
	modelFacts();
	if (factsHeld.build === undefined) {
		factsHeld.build = null;
		try {
			new Project(structuredClone(engineRaw()));
		} catch (e) {
			// A nuclide without a half-life has a table to give it one in.
			const halfLife = /^No half-life for /.test(e.message);
			const own = saidOfRun(e, 'Reading the model');
			if (own) noteQuietly(e);
			factsHeld.build = {
				kind: 'model',
				where: e.blockName ?? null,
				what: own?.what ?? (halfLife ? 'half-lives' : aboutOf(e, 'the model')),
				message: own?.message ?? e.message,
				goto: halfLife ? 'half-lives' : null,
				own: !!own,
			};
		}
	}
	return factsHeld.build;
}

function rescanProblems({ rail = true } = {}) {
	const facts = modelFacts();
	state.leftOut = facts.leftOut();
	const found = facts.equationProblems().map((p) => ({
		kind: 'equation',
		where: p.name,
		what: `${p.field}${p.index ? ` at ${Object.values(p.index).join(' · ')}` : ''}`,
		message: p.message,
		// Where the equation is, for a fix the strip may offer: the field
		// and the entry, and what kind of block holds them.
		field: p.field,
		index: p.index ?? null,
		blockKind: p.kind,
	}));
	// The simulation settings, keyed by setting so the panel can mark the
	// field rather than only saying that the model will not run.
	for (const p of ed.simulationProblems(state.raw)) {
		found.push({
			kind: 'simulation',
			where: null,
			// Named as the panel names it, and the key kept for the field that
			// has to be marked.
			what: SIM_LABELS[p.key] ?? p.key,
			key: p.key,
			goto: 'setting',
			message: p.message,
		});
	}
	// An availability that cannot be worked out is a flux that cannot be
	// worked out. Errors rather than warnings, for that reason.
	for (const p of availabilityProblems(state.raw)) {
		if (state.leftOut.has(p.name)) continue;
		found.push({ kind: 'availability', where: p.name, what: p.field, message: p.message });
	}
	// A switch time that cannot be resolved costs accuracy at one corner and
	// nothing else, so those are warnings rather than errors -- they go in
	// with the rest of the warnings below.

	// A transport whose chain cannot be built: no End, an N the run cannot
	// know before it starts. Named by the block where there is one, and by
	// the sub-system otherwise.
	for (const p of ed.transportProblems(state.raw)) {
		// Nor about a chain the run leaves out, by its block or by its path.
		if (p.name ? state.leftOut.has(p.name) : !ed.isSystemEnabled(state.raw, p.path)) continue;
		found.push({
			kind: 'transport',
			where: p.name ?? p.path,
			what: `transport ${ed.baseName(p.path)}`,
			message: p.message,
		});
	}
	for (const message of namelessBlocks(state.raw)) found.push({ kind: 'model', where: null, what: 'a block', message });
	// Only worth asking once the rest is sound: a model with `0q` in it, or a
	// zero tolerance, fails to build for that reason too, and saying so twice
	// is noise.
	if (!found.length) {
		const failure = buildFailure();
		if (failure) found.push({ ...failure });
	}
	state.problems = found;
	// Once per scan: the marks read this, and so does the strip.
	// Once for the whole edit: the warnings are built from it, and so is the
	// rail's info card, which used to walk every block in the model a second
	// time for the same list.
	state.unitProblems = facts.unitProblems();
	state.warnings = ed.modelWarnings(state.raw, { unitProblems: state.unitProblems });
	state.marks = marksByName();
	renderProblems();
	// An open block's settings were drawn before this scan, with the last one's.
	fillSettingsProblems();
	renderWarningButton();
	updateDirtyBadge();
	// The marks go out from here, whatever order the callers render in: a
	// model that arrives from a file or the JSON tab is drawn before it is
	// scanned, and a diagram that only took its marks with the render kept
	// the empty set the scan had not yet replaced.
	graph?.setProblems(state.marks);
	if (rail) {
		renderRail();
		// Nor had the settings of a run their marks, or they were those of the
		// model that was open before.
		if (settingMarks() !== marksShown) renderSidebar();
	}
	return found;
}

/** What the scan objects to among the settings of a run, by setting, as text. */
const settingMarks = () => JSON.stringify(state.problems.filter((p) => p.kind === 'simulation').map((p) => [p.key, p.message]));
/** Those the panel was last drawn with. */
let marksShown = '[]';

function updateDirtyBadge() {
	// The dot keeps its space whether or not it is shown, so the button never
	// changes width. `hidden` would remove it from the layout, and the button
	// shrank by the width of the dot every time a run started.
	const blocked = state.problems.length > 0;
	$('#dirty').classList.toggle('is-on', state.dirty || blocked);
	// The dot is decorative (aria-hidden), so the state has to be said
	// somewhere a screen reader will reach: the button's own label. And there
	// are three states, not two -- unrun, and unrunnable.
	// Which run this is. There are two now, and the button that says only
	// `Run` is the deterministic one -- which is not obvious to anybody who has
	// just done a probabilistic one and wants it again, and was worth a
	// sentence rather than a guess.
	const what = 'Integrate the model once, at the values it holds '
		+ '(Cmd/Ctrl+Enter). A probabilistic run is under Analyse, beside it.';
	$('#run').title = blocked
		? `${what} — ${state.problems.length === 1
			? 'the model has a problem' : `the model has ${state.problems.length} problems`}`
			+ ' that must be fixed first; see the strip under the tabs'
		: state.dirty
			? `${what} — the model has changed since the last run`
			: what;
	// And said on the button itself once a probabilistic run stands, where the
	// two are genuinely easy to confuse.
	$('#run').firstChild.textContent = currentProb() ? 'Run once' : 'Run';
}

// --- errors and status ------------------------------------------------------

/**
 * One banner, above the panels, so it is visible whichever tab is open.
 *
 * There used to be a copy inside the Build panel and another inside the Chart
 * panel, and every other tab was sent to Chart to read it -- which left the
 * Matrix tab, excepted from that redirect, showing nothing at all. With one
 * banner there is nowhere for an error to hide, and no need to move you off
 * the tab you are working on.
 */
function showError({ name, message, blockName, hint, stack = '', doing, about }) {
	// The program's own mistake, or the browser's memory, met by a run: said as
	// that, with what there is to send, and not in the words of the program as
	// though they were about the model.
	const own = saidOfRun({ name, message }, doing);
	if (own) {
		noteQuietly({ name, message, stack });
		({ message } = own);
	}
	// Not if the scan already has it. A model that will not build fails the
	// same way in both places -- `rescanProblems` builds a `Project` too --
	// and "2 problems" for one mistake is worse than one, because it makes the
	// reader look for a second one.
	const already = state.problems.some((p) => p.message === message);
	const before = state.runProblem?.where ?? null;
	state.runProblem = already ? null : {
		// Of a run, or of something else that was asked for and could not be
		// done: a file that is no model, a save with nowhere to go. That one
		// says nothing of the model, and can be put away.
		kind: !about && /Error$/.test(name ?? 'Error') ? 'run' : 'asked',
		where: blockName ?? null,
		what: own?.what ?? aboutOf({ name, blockName }, about),
		message: hint ? `${message} — ${hint}` : message,
		own: !!own,
	};
	// The marks only when a block is involved, coming or going: `remark`
	// rebuilds the tree, and this runs on every failed run.
	if (before || state.runProblem?.where) remark();
	else renderProblems();
	renderStaleness();
	// Somebody using the app has no strip above the tabs to read it in.
	paintAppStatus();
}

/** An error as `showError` takes it, `about` being what was done, or with what: see `aboutOf` in ./faults.js. */
const errorParts = (e, about = null) => ({
	name: e?.name ?? 'Error', message: e?.message ?? String(e), blockName: e?.blockName ?? null, hint: e?.hint ?? null, stack: e?.stack ?? '', about,
});

/** A fault that is said where it was met: kept for the report, without the line above the tabs. */
function noteQuietly({ name, message, stack }) {
	faultLine?.note({ name: name ?? 'Error', message: message ?? '', stack: stack ?? '', at: Date.now() }, { quiet: true });
}

/** Why something beside the page's own run failed, in words: `otherwise` where it does not say. */
function whyOf(e, otherwise, doing = 'It') {
	const own = saidOfRun(e, doing);
	if (!own) return e?.message ?? otherwise;
	noteQuietly(e);
	return own.message;
}

/** What stopped the last run, or null: not what else could not be done. */
const runFailure = () => (state.runProblem?.kind === 'run' ? state.runProblem : null);

function clearError() {
	// Called as every run starts, so the tree is rebuilt only when there was
	// a block marked to take the mark off.
	const before = state.runProblem?.where ?? null;
	state.runProblem = null;
	if (before) remark();
	else renderProblems();
}

/**
 * The marks drawn again, after a fault that is not the scan's arrived or
 * went: a run's, or the one the build behind the values at the start found.
 * The scan puts them out on every edit; these come between edits.
 */
function remark() {
	state.marks = marksByName();
	graph?.setProblems(state.marks);
	renderRail();
	renderProblems();
	fillSettingsProblems();
}

/** Whether the build's fault is one the strip has not already got. */
function buildProblemShown() {
	const b = state.buildProblem;
	if (!b || state.leftOut.has(b.where)) return false;
	return !state.problems.some((p) => p.message === b.message) && state.runProblem?.message !== b.message;
}

/**
 * What building the model for the values at the start found, filed as a
 * problem.
 *
 * That build is the one a run makes -- the same builder, without df/dy -- so
 * what stops it stops a run: an indexed setting on a slot with no such
 * dimension, an index a block cannot reach. It used to be swallowed here on
 * the grounds that the strip had it, which it did not: the strip builds a
 * `Project`, not the system, and such a fault surfaced only as the run
 * failing, long after the edit that caused it. Not a reason to refuse the
 * Run button -- the run says the same thing if it is pressed -- but said at
 * once, in the strip, on the block and in its settings.
 */
function noteBuildProblem(e) {
	// Not while the scan has something. A model with a broken equation will not
	// build for that very reason, and the builder says so in words of its own:
	// one mistake was two problems in the strip, and the second stood there for
	// a while after the equation had been put right.
	const next = e && !state.problems.length && (e.name === 'BuildError' || e.blockName) ? {
		kind: 'build',
		where: e.blockName ?? null,
		what: 'will not build',
		message: e.message,
	} : null;
	const was = state.buildProblem;
	if ((was?.message ?? null) === (next?.message ?? null) && (was?.where ?? null) === (next?.where ?? null)) return;
	state.buildProblem = next;
	remark();
}

/**
 * What the same build found a run would be warned about at its start -- the
 * far-field paths' matched layers, and a value that is not a number there --
 * kept as the build's fault is: replaced by every build, and forgotten with
 * it where the model costs too much to build again after an edit.
 */
function noteStartWarnings(list) {
	const next = Array.isArray(list) ? list : [];
	const was = state.startWarnings;
	if (was.length === next.length
		&& was.every((w, i) => w.block === next[i].block && w.message === next[i].message)) return;
	state.startWarnings = next;
	remark();
}

/**
 * The start's warnings that the last run has not already said in the same
 * words -- nor in its failure: a run that stopped on a value that is not a
 * number names the block it starts in, at greater length.
 */
function startWarningsShown() {
	const ran = runWarningsShown();
	return state.startWarnings.filter(
		(w) => !state.leftOut.has(w.block)
			&& !ran.some((r) => r.block === w.block && r.message === w.message)
			&& !(w.stops && state.runProblem?.where === w.block),
	);
}

/**
 * The start's warnings as rows of the strip. A value that is not a number and
 * stops a run has a row of its own; the ones only results read are gathered
 * into one, naming them, since a landscape model has thirty -- a concentration
 * per object not there yet -- and a row each would bury the ones that matter.
 * Each still says its own piece in its block's settings.
 */
function startWarningRows() {
	const shown = startWarningsShown();
	const quiet = shown.filter((w) => w.stops === false);
	const rows = shown.filter((w) => w.stops !== false).map((w) => ({
		where: w.block, what: 'at the start of a run', message: w.message, warning: true,
	}));
	if (quiet.length === 1) {
		rows.push({ where: quiet[0].block, what: 'at the start of a run', message: quiet[0].message, warning: true });
	} else if (quiet.length > 1) {
		const named = quiet.slice(0, 3).map((w) => w.block);
		const more = quiet.length - named.length;
		rows.push({
			where: quiet[0].block,
			what: 'at the start of a run',
			message: `${quiet.length} blocks come to NaN or Infinity at the start: ${more
				? `${named.join(', ')} and ${more} more` : `${named.slice(0, -1).join(', ')} and ${named[named.length - 1]}`}. `
				+ 'Only results read them, so a run goes on, with those values at its first point; '
				+ 'each block’s settings say what makes it.',
			warning: true,
		});
	}
	return rows;
}

/**
 * The last run's warnings, each by the name its block has now, but none about
 * a block the run would now leave out, or that the model has not got: one
 * switched off since, or deleted, is not owed a word about how it ran.
 */
function runWarningsShown() {
	return state.runWarnings.map((w) => ({ ...w, block: state.warnNames.get(w.block) ?? w.block }))
		.filter((w) => !state.leftOut.has(w.block) && ed.findBlock(state.raw, w.block));
}

/**
 * Looked for again after an edit, once the typing stops -- or forgotten now,
 * for a model whose build costs too much to repeat on every edit, since what
 * it says is about the model before the edit and the run will say it again.
 */
function recheckBuild() {
	if (startCost.model === state.raw && startCost.ms > startCost.budget) {
		noteBuildProblem(null);
		noteStartWarnings([]);
		return;
	}
	scheduleStartValues();
}

/**
 * What the last run and the last build found, forgotten: it was said of a
 * model that another has taken the place of, whose blocks it would name in the
 * strip until this one had been built, or run.
 */
function forgetFindings() {
	state.runProblem = null;
	state.runWarnings = [];
	state.warnNames.clear();
	state.buildProblem = null;
	state.startWarnings = [];
}

/**
 * A block's own faults, at the top of its settings: the ones in the strip
 * that name it, the scan's and the last build's alike. Filled in place, like
 * the values at the start, so that a fault found after the dialog was drawn
 * does not rebuild it under the box being typed into.
 */
function fillSettingsProblems() {
	for (const box of document.querySelectorAll('.settings-problems')) {
		const name = box.dataset.block;
		const mine = [
			...state.problems,
			...(state.runProblem ? [state.runProblem] : []),
			...(buildProblemShown() ? [state.buildProblem] : []),
			...runWarningsShown().map((w) => ({ where: w.block, what: 'After the last run', message: w.message })),
			...startWarningsShown().map((w) => ({ where: w.block, what: 'At the start of a run', message: w.message })),
		].filter((p) => p.where === name && !state.leftOut.has(name));
		box.replaceChildren(...mine.map((p) => el('p', { className: 'settings-problem' },
			el('b', {}, p.kind === 'run' ? 'The last run failed here. ' : p.kind === 'build' ? 'This will not build. ' : `${p.what}: `),
			// The block's name is the dialog's title already.
			faultWords(p))));
		box.hidden = !mine.length;
	}
}

/**
 * The strip above the panels: what is wrong with the model, until it is not.
 *
 * This replaced a notice at the bottom of the window that faded after seven
 * seconds and vanished if you clicked it. A model with `0q` typed into a
 * compartment would then sit there unrunnable with two things on screen saying
 * so -- a dot on the Run button, and a red border on one field in one panel of
 * one tab -- while the Chart tab went on showing the results of the last model
 * that worked. Whatever else this strip does, it does not go away on its own.
 *
 * Each problem names the block it is in and is a button to it: the strip is
 * above every tab, so the way to a broken equation should not depend on which
 * tab you were on when it broke.
 */
function renderProblems() {
	const box = $('#error');
	if (!box) return;
	const all = [...state.problems,
		...(state.runProblem && !state.leftOut.has(state.runProblem.where) ? [state.runProblem] : []),
		...(buildProblemShown() ? [state.buildProblem] : [])];
	// The warnings are marked on the diagram and in the tree -- amber, with a
	// count carried up to every sub-system above them -- and until now that
	// was the only place they were said at all: a badge on `NearField`, a
	// tooltip if you found it, and nothing to read. A model can carry ten unit
	// warnings and look, from the outside, as though something is wrong with
	// it and the program will not say what.
	//
	// So they are listed here too, under the problems when there are any and
	// on their own when there are not, in their own colour and with their own
	// sentence: the model runs, and these are worth a look.
	//
	// Under the problems *when there are any* is the whole of it, and for a
	// while this said the opposite: warnings were dropped whenever the model
	// had an error. That left the ⚠ button doing nothing -- a model with both
	// showed the button, because warnings existed and were put away, and
	// clicking it set the switch, listed no warnings, and then hid the button
	// as well, since the warnings were no longer put away. Two of the three
	// things on screen changed and the one that was asked for did not.
	//
	// Switchable: a model whose warnings have been read and decided about
	// should not say them again on every edit. The ⚠ button in the header is
	// the way back -- it is only there while this is off -- and the marks
	// stay on the diagram and in the tree either way.
	const warnings = ed.view(state.raw).show_warning_list === false
		? []
		: [...state.warnings.map((w) => ({
			where: w.name,
			// An equation written for one index says which: two entries of a
			// block warned in the same words were two rows that read as one
			// warning said twice. A setting is called what the panel calls it.
			what: SIM_LABELS[w.key]
				?? (w.field ? `${w.field}${w.index ? ` [${Object.values(w.index).join(', ')}]` : ''}` : 'units'),
			message: w.message,
			// Not every warning is about a block. One about the output grid
			// has no name to link to and an editor instead; `goto` says which.
			goto: w.goto ?? null,
			key: w.key ?? null,
			warning: true,
		})), ...runWarningsShown().map((w) => ({
			where: w.block, what: 'last run', message: w.message, warning: true,
		})), ...startWarningRows()];
	const rows = [...all, ...warnings];
	keepKeyboard(box);
	box.replaceChildren();
	box.hidden = !rows.length;
	box.classList.toggle('is-warning', !all.length && warnings.length > 0);
	document.body.classList.toggle('has-problems', all.length > 0);
	if (!rows.length) return;

	const head = all.length
		? el('div', { className: 'problems-head' },
			el('b', {}, all.length === 1 ? '1 problem' : `${all.length} problems`),
			el('span', { className: 'problems-what' },
				state.problems.length
					? 'the model will not run until this is fixed'
					: runFailure() ? 'from the last run'
						: buildProblemShown() ? 'the model will not build as it stands' : ''),
			// What else is in the list, when there is something else. The
			// count above is of problems and says so, and a reader looking at
			// nine rows under a heading that says three is owed the other six.
			warnings.length
				? el('span', { className: 'problems-also' },
					`· ${warnings.length} warning${warnings.length === 1 ? '' : 's'}`)
				: null)
		: el('div', { className: 'problems-head' },
			el('b', {}, warnings.length === 1 ? '1 warning' : `${warnings.length} warnings`),
			el('span', { className: 'problems-what' },
				// Not while one of them says a run will stop at its first step.
				startWarningsShown().some((w) => w.stops)
					? 'a run will stop at its first step: see those at the start of a run'
					: 'the model runs; these are worth a look'));
	// The same open-and-close control the foot of the list carries, on the
	// header as well -- which is sticky, so it is reachable whether the list
	// is six rows or thirty. The one at the foot is at the end of a scrolling
	// box, which is the wrong end of a list you are trying to close.
	const MOST = 6;
	if (rows.length > MOST) head.append(expander(rows.length, MOST, box, 'problems-head-more'));
	// Only the warnings can be switched off, so the button is there whenever
	// warnings are being shown -- including under a problem, which is the case
	// it used to miss: the list could show them and offer no way to put them
	// away again until the error was fixed. A model that will not run still
	// has to say so, and nothing here hides that: `Hide` has only ever hidden
	// the warnings.
	if (warnings.length) {
		const hide = el('button', {
			className: 'problems-hide', type: 'button',
			title: 'Put this list away — the ⚠ button in the header brings it '
				+ 'back, and the marks stay on the diagram and in the tree',
		}, 'Hide');
		hide.addEventListener('click', () => {
			ed.setView(state.raw, { show_warning_list: false });
			// Saved with the model and undoable, but not a reason to re-run:
			// nothing about the numbers has changed.
			modelChanged({ layoutOnly: true });
			flash(`${warnings.length} warning${warnings.length === 1 ? '' : 's'} put away. `
				+ 'The ⚠ button in the header brings the list back.', 'info');
		});
		head.append(hide);
	}
	box.append(head);

	// Long lists are capped: a model whose nuclide list has just been renamed
	// can have a hundred broken equations, and a strip a hundred rows tall is
	// a strip nobody reads. Capped, not truncated -- the rest are a click
	// away, and the strip scrolls within its own height rather than pushing
	// the panels down the window.
	const shown = state.problemsExpanded ? rows : rows.slice(0, MOST);
	for (const p of shown) {
		const row = el('div', { className: `problem${p.warning ? ' is-warning' : ''}` });
		if (p.where) {
			const go = el('button', {
				className: 'problem-where', type: 'button',
				title: `Show ${p.where}`,
			}, p.where);
			go.addEventListener('click', () => {
				// What has a name and is no block -- a peak -- has an editor
				// that shows the one of that name.
				if (p.goto && GOTO[p.goto]) { GOTO[p.goto](p.where); return; }
				const found = ed.findBlock(state.raw, p.where);
				// A problem may be about a sub-system rather than a block --
				// a transport with no End -- and that is a place to go too.
				if (!found && !ed.systems(state.raw).includes(p.where)) return;
				setSelection(found ? { kind: found.kind, name: p.where } : { kind: 'system', name: p.where });
				// The diagram is where a block is, so a problem about one goes
				// there. The tree and the reading view are in the left panel
				// and are beside every tab, but selecting a block and leaving
				// the reader on the JSON says nothing about where it is.
				if (state.tab !== 'build' && state.tab !== 'matrix') selectTab('build');
			});
			row.append(go);
		} else if (p.goto && GOTO[p.goto]) {
			// A warning about the model rather than about a block: the run's
			// output grid has no name on the diagram, so the row links to the
			// editor that answers it instead, and that link is the first
			// column -- the one a block's name would have been in.
			const go = el('button', {
				className: 'problem-where', type: 'button',
				title: `${p.key ? 'Show' : 'Open'} ${p.what}`,
			}, p.what);
			go.addEventListener('click', () => GOTO[p.goto](p.key));
			row.append(go);
		}
		// The middle column is what the fault is about -- a field name, or
		// `units`. A row whose link is already that word leaves it empty
		// rather than saying it twice, and keeps the column so the messages
		// down the strip start in the same place.
		const linked = !p.where && p.goto && GOTO[p.goto];
		// A name the check found nobody's, with the names it was probably
		// meant to be: each a button that writes it in, as an edit like any
		// other. Worked out for the rows on show, not for every problem the
		// scan found -- a renamed list can break a hundred equations.
		const fix = p.kind === 'equation' ? problemFix(p) : null;
		row.append(
			el('span', { className: 'problem-what' }, linked ? '' : p.what),
			el('span', { className: 'problem-msg' }, faultWords(p), fix ? fixButtons(p, fix) : null,
				p.own ? faultButton() : null, p.kind === 'asked' ? awayButton() : null),
		);
		box.append(row);
	}
	if (rows.length > MOST) box.append(expander(rows.length, MOST, box, 'problem-more'));
}

/**
 * The names a refused one was probably meant to be, for a row of the strip.
 *
 * A compartment's dy/dt may read its own block, and a function's body reads
 * its parameters before anything else -- the same two allowances the check
 * itself makes, so what is offered is what the check would accept.
 */
function problemFix(p) {
	if (!p.where || !p.field) return null;
	const fn = p.blockKind === 'function' ? ed.findBlock(state.raw, p.where)?.block : null;
	return fixFor(state.raw, p.message, p.where, {
		self: p.blockKind === 'compartment' && p.field === 'dydt',
		locals: fn ? (fn.parameters ?? []).map(String) : null,
		equation: equationAt(state.raw, p.where, p.field, p.index),
	});
}

/** `Change to Leach_rate`, and the next nearest beside it. */
function fixButtons(p, fix) {
	return el('span', { className: 'problem-fix' }, ...fix.to.map((to, i) => {
		const b = el('button', {
			type: 'button',
			className: 'problem-fix-btn',
			title: `Write ${to} in place of ${fix.written} in ${p.where}\u2019s ${p.what}`,
		}, i === 0 ? `Change to ${to}` : to);
		b.addEventListener('click', () => fixMistypedName(p, fix, to));
		return b;
	}));
}

/**
 * Writes the name in, where the check refused the other: one field, one
 * entry, every place the equation writes the name. An edit like any other,
 * so the strip is scanned again and one undo takes it back.
 */
function fixMistypedName(p, fix, to) {
	if (!applyNameFix(state.raw, p.where, p.field, p.index, fix, to)) {
		flash(`${p.where} no longer has ${fix.written} in its ${p.what}.`, 'info');
		return;
	}
	if (!modelChanged({ label: `${fix.written} \u2192 ${to} in ${p.where}` })) return;
	flash(`${fix.written} changed to ${to} in ${p.where}. One undo takes it back.`, 'info');
}

/**
 * The control that opens the strip out and closes it again.
 *
 * Two of them, on the header and at the foot of the list, because a list long
 * enough to need one is long enough that the far end of it is a scroll away --
 * and closing a list you cannot see the end of should not require finding the
 * end of it.
 */
function expander(total, most, box, className) {
	const more = el('button', { className, type: 'button' },
		state.problemsExpanded
			? `Show the first ${most}`
			: `and ${total - most} more — show all ${total}`);
	more.addEventListener('click', () => {
		state.problemsExpanded = !state.problemsExpanded;
		renderProblems();
		// Back to the top when closing: the strip scrolls, and what was under
		// the pointer is no longer there.
		if (!state.problemsExpanded) box.scrollTop = 0;
	});
	return more;
}

/**
 * The ⚠ in the header: there only while the model has warnings and their list
 * has been put away.
 *
 * A count rather than a bare glyph, because the question it answers is whether
 * anything has changed since they were put away -- and it is the way back to
 * the list, which is otherwise a menu item on a canvas you may not be looking
 * at.
 */
function renderWarningButton() {
	const button = $('#warnings');
	if (!button) return;
	const n = state.warnings.length;
	const away = ed.view(state.raw).show_warning_list === false;
	button.hidden = !(n && away);
	if (button.hidden) return;
	button.textContent = `⚠ ${n}`;
	button.title = `${n} warning${n === 1 ? '' : 's'} in this model, `
		+ 'not listed — click to show them again';
}

let statusTimer = null;
const NOTICE_FADE = 180;
/** What is said at the moment, the newest last: its words, its tone, what it offers, when it came, until when it stays, and its line. */
let notices = [];

/**
 * Says what just happened, over the bottom of the window.
 *
 * A notice is out of the layout (see `#flash` in the stylesheet): it arrives
 * because of something that was just clicked, and a message that pushes the
 * panels down a line as it appears makes the interface jump under the hand
 * that caused it. One that nobody can have read yet stays over the next: see
 * ./notices.js.
 */
function flash(message, tone = 'info', act = null) {
	// An edit refused is the error it was refused with, and its words are for
	// the reader. Stopped by a mistake of the tool's own it has none, and may
	// have changed the model already: that is said above the tabs.
	if (message instanceof Error) {
		if (isProgramFault(message)) { faultLine?.note(faultOf({ error: message })); return; }
		({ message } = message);
	}
	const now = performance.now();
	const next = { text: asRead(message), tone, act, at: now, until: now + lifeOf(tone, act) };
	next.line = noticeLine(next);
	const held = ({ line }) => line.matches(':hover, :focus-within');
	showNotices([...stillUnread(notices, next, { now, done: lastAct(), held }), next]);
}

/** One of them as it is drawn: its words, and a button for what it offers. Dismissed by clicking it: a notice you have read is in the way. */
function noticeLine(one) {
	const line = el('span', { className: 'flash-line', title: 'Click to dismiss' }, one.text);
	line.dataset.tone = one.tone;
	const away = () => showNotices(notices.filter((n) => n !== one));
	line.addEventListener('click', away);
	if (one.act) {
		const go = el('button', { type: 'button', className: 'flash-act' }, one.act.label);
		// The keyboard stays where it is, and is there again when what opens is closed.
		go.addEventListener('mousedown', (ev) => ev.preventDefault());
		go.addEventListener('click', (ev) => {
			// Not a press on the notice, which only puts it away.
			ev.stopPropagation();
			away();
			one.act.run();
		});
		line.append(' ', go);
	}
	return line;
}

/** These and no others are said, until the last of them has had its time. */
function showNotices(list) {
	const n = notice();
	clearTimeout(statusTimer);
	notices = list;
	if (!list.length) { hideNotices(); return; }
	for (const line of [...n.children]) {
		if (list.some((one) => one.line === line)) continue;
		keyboardOutOf(line);
		line.remove();
	}
	// A line that stays is left where it is: put in again it would come in anew, and let go of the keyboard.
	n.append(...list.map((one) => one.line).filter((line) => line.parentNode !== n));
	n.classList.remove('is-going');
	n.hidden = false;
	const go = () => {
		// Something to press does not go from under the pointer, or the keyboard.
		if (notices.some((one) => one.act) && n.matches(':hover, :focus-within')) { statusTimer = setTimeout(go, lifeOf('info')); return; }
		n.classList.add('is-going');
		statusTimer = setTimeout(hideNotices, NOTICE_FADE);
	};
	statusTimer = setTimeout(go, Math.max(...list.map((one) => one.until)) - performance.now());
}

/** All of them gone, at once. */
function hideNotices() {
	const n = notice();
	notices = [];
	keyboardOutOf(n);
	n.hidden = true;
	n.classList.remove('is-going');
}

/** The keyboard, where Tab brought it to a notice that goes, back to where it came from. */
function keyboardOutOf(node) {
	if (node.contains(document.activeElement)) noticeFrom?.focus({ preventScroll: true });
}

/**
 * The notice element, put wherever it can be read.
 *
 * Its home is the footer, but a modal dialog paints its backdrop over
 * everything behind it -- and a message raised *from* the dialog, which is
 * most often a name or a unit being refused, is exactly the one that has to be
 * legible. So while a dialog is open the notice moves into it, where it is
 * above the backdrop rather than under it.
 *
 * Held in a variable rather than looked up, because the dialog is removed from
 * the document when it closes: the notice is brought home first, and the
 * `isConnected` check is the belt to that braces.
 */
let noticeEl = null;
let noticeFrom = null;
function notice() {
	noticeEl ??= $('#flash');
	const footer = $('#app > footer');
	if (!noticeEl.isConnected) footer.append(noticeEl);
	// A modal one: a floating window has no backdrop over the footer.
	const home = frontWindow() ?? footer;
	if (noticeEl.parentNode !== home) {
		home.append(noticeEl);
		// Registered after the dialog's own close handler, which is what
		// removes it, so this runs with the element already detached -- and
		// appending it moves it back out.
		if (home !== footer) {
			home.addEventListener('close', () => footer.append(noticeEl), { once: true });
		}
	}
	return noticeEl;
}

function wireFlash() {
	const n = notice();
	n.addEventListener('focusin', ({ relatedTarget }) => { if (relatedTarget && !n.contains(relatedTarget)) noticeFrom = relatedTarget; });
}

/**
 * How the Jacobian was obtained. Worth a line of its own: it is the difference
 * between n evaluations of the model per step and one, and between a dense
 * factorisation and a sparse one -- which on a large model is the difference
 * between minutes and seconds.
 */
function describeJacobian(p) {
	const j = p.jacobian;
	if (j?.asked) return `differenced, ${p.stats.sparse ? 'sparse' : 'dense'}`;
	if (!j?.available) return 'differenced';
	return `analytic, ${p.stats.sparse ? 'sparse' : 'dense'}`;
}

function jacobianDetail(p) {
	const j = p.jacobian;
	if (j?.asked) {
		return 'df/dy is differenced through the pattern of the generated one, as the '
			+ 'Jacobian setting under Advanced settings asks: '
			+ `${j.colours} evaluation${j.colours === 1 ? '' : 's'} of the model per Jacobian, `
			+ `not ${p.stateCount}. `
			+ (p.stats.sparse ? `Factorised sparsely, fill ${p.stats.fill}.` : 'Factorised densely.');
	}
	if (!j?.available) {
		return 'df/dy is approximated by finite differences'
			+ (j?.reason ? `, because ${j.reason}` : '')
			+ '. Every column costs one evaluation of the model.';
	}
	const apart = j.rowsApart;
	const bits = [
		`${j.nnz} non-zero entries (${(j.density * 100).toFixed(1)}% of the matrix)`,
		apart
			? `${apart.rest + apart.passes} seeds per evaluation, not ${p.stateCount}: ${apart.rest} for the matrix less `
				+ `its ${apart.rows} busiest row${apart.rows === 1 ? '' : 's'}, and ${apart.passes} for `
				+ `${apart.rows === 1 ? 'that row alone, by a function that works out only it' : 'those rows alone, by a function that works out only them'}`
			: `${j.colours} seed${j.colours === 1 ? '' : 's'} per evaluation, not ${p.stateCount}`,
		j.constant
			? 'constant, so it is built once for the whole run'
			: 're-evaluated when the Newton iteration stalls',
	];
	if (j.budgetRows === 'diagonal') bits.push('the mass-balance budgets\u2019 rows at their diagonal, which is all a Newton iteration needs');
	if (j.budgetRows === 'exact') bits.push('the mass-balance budgets\u2019 rows generated whole, which this solver needs');
	if (p.stats.sparse) bits.push(`factorised sparsely, fill ${p.stats.fill}`);
	else bits.push('factorised densely: at this size that is the faster of the two');
	return `Generated from the equations. ${bits.join('. ')}.`;
}

/** The footer's word on what the constraint held: the worst few, by share of steps. */
/** What a split run was, for the status line's tooltip. */
function splitDetail(split) {
	if (!split) return '';
	if (!split.used) return `Not split: ${split.why}.`;
	// One line per job: a worker's share of the parts, solved together at its
	// own steps, or a part solved apart at its own.
	const parts = split.parts ?? split.jobs.length;
	const lines = [`Solved in ${parts} independent parts on ${split.workers} cores, `
		+ (split.apart
			? `each part at its own steps, the cores taking them one after another: ${split.why}.`
			: `each core\u2019s share at its own steps: ${split.why}.`)];
	// Against a whole solve timed in this browser, where there has been one;
	// an engine's own run says what the engine estimated.
	if (split.gain && split.wholeMs) {
		const whole = inSeconds(split.wholeMs);
		lines.push(split.projected
			? `About ${split.gain.toFixed(1)}\u00d7 as fast as solving it whole, going by a whole solve given up part of the way.`
			: `${split.gain.toFixed(1)}\u00d7 as fast as solving it whole, which was timed here at ${whole}.`);
	} else if (split.gain) {
		lines.push(`About ${split.gain.toFixed(1)}\u00d7 the speed of a whole solve, by this machine\u2019s estimate.`);
	}
	lines.push('');
	for (const j of split.jobs.slice(0, 12)) {
		lines.push(`${j.materials.slice(0, 6).join(', ')}${j.materials.length > 6 ? `, and ${j.materials.length - 6} more` : ''}`
			+ ` \u2014 ${j.states.toLocaleString()} states, ${j.nsteps ?? '?'} steps, ${Math.round(j.solveMs ?? 0)} ms`);
	}
	if (split.jobs.length > 12) lines.push(`and ${split.jobs.length - 12} more ${split.apart ? 'parts' : 'cores'}`);
	lines.push('', 'The parts agree with a whole solve to within the tolerance, not to the last digit.');
	return lines.join('\n');
}

function heldSummary(held) {
	if (!held?.length) return null;
	const pct = (h) => `${Math.max(1, Math.round(h.fraction * 100))}%`;
	const shown = held.slice(0, 2).map((h) => `${h.label} ${pct(h)}`);
	const more = held.length - shown.length;
	return shown.join(', ') + (more ? ` and ${more} more` : '');
}

/** The audit as a tooltip: the verdict, then a line per family. */
function balanceDetail(a) {
	const lines = describeAudit(a, { timeUnit: shownTimeUnit() }).map(asRead);
	return 'The mass-balance audit: at every output time, what each family of compartments '
		+ 'holds against what came in, went out, decayed, grew in, or was moved by an explicit '
		+ 'term. Relative to the largest amount the family held or moved. The solver integrates '
		+ 'the budgets with the inventories, so this closes to within its tolerance — round-off '
		+ 'with an explicit solver, about the relative tolerance with an implicit one — unless a '
		+ 'compartment was held at zero or something moved that nothing accounts for.\n\n'
		+ lines.join('\n');
}

function heldDetail(held) {
	const lines = held.map((h) => `${h.label}: ${h.steps} of the solver's steps`);
	return '"Cannot go negative" held these compartments at zero while their equations '
		+ 'pushed them below it by more than the tolerance. What is charted for them is the '
		+ 'constrained system, not what the model computes — usually a rate with the wrong '
		+ 'sign, or a transfer draining what was never filled. Turn the setting off on the '
		+ `compartment to see what the model really does.\n${lines.join('\n')}`;
}

/**
 * The run log as text: the deterministic run on screen, the probabilistic
 * run behind it when one stands, and -- for a run opened from a results
 * archive -- the log that was saved with it, first, since that is the run's
 * own account and this page never saw it made.
 */
function runLogFor() {
	const r = state.results;
	if (!r) return '';
	// By the model as it was run: what has been edited since is no part of it.
	const project = ranModel() ?? state.raw;
	const parts = [];
	if (r.storedLog?.length) {
		parts.push(r.engine
			? `--- as ${ENGINE_NAMES[r.engine] ?? r.engine} made the run ---`
			: '--- as saved with the results ---', ...r.storedLog, '', r.engine ? '--- as this page reads it ---' : '--- on opening ---');
	}
	parts.push(...runLogLines({
		project, payload: r, replayed: r.replayed ?? null, build: BUILD, at: r.madeAt,
		values: r.preview?.from === 'app'
			? r.preview.changes.map(({ target, value }) => ({ key: appIn.describeTarget(target), value })) : r.preview ?? null,
	}));
	// The scenarios beside it, which a run at other values has none of.
	const beside = r.replayed != null || r.preview ? [] : otherScenarios(project, state.scenarioChoice).map((name) => {
		const e = state.scenarioRuns.get(name);
		return e && (e.rev === r.rev || e.r?.rev === r.rev) ? e : { name, r: null };
	});
	parts.push(...scenarioLogLines(ed.activeScenario(project), beside));
	const prob = currentProb();
	if (prob?.engine) parts.push(`The probabilistic run below was made on ${ENGINE_NAMES[prob.engine] ?? prob.engine}.`);
	parts.push(...probabilisticLogLines(prob));
	for (const design of [state.tornado, state.sweep]) {
		if (design?.rev !== r.rev) continue;
		parts.push(...probabilisticLogLines({ iterations: design.points, stats: design.stats, plan: null, screen: null }));
	}
	return runLogText(parts);
}

/** This model against the file it came from. */
function compareWithOpened() {
	if (!state.opened?.text) { flash('Nothing has been opened yet.', 'warn'); return; }
	const before = JSON.parse(state.opened.text);
	const diff = compareModels(before, state.raw);
	openVersionReport(diff, { before: `${state.opened.label} as opened`, after: 'this model' });
}

/** This model against another file, read the way Open reads one. */
function compareWithFile() {
	pickFile(async (file) => {
		let other;
		try {
			({ project: other } = await readModelFile(file));
		} catch (e) {
			flash(`Could not read ${file.name}: ${e?.message ?? e}`, 'error');
			return;
		}
		// The same tidying the model in front of you had on the way in, so
		// that key spellings and layout are not reported as differences.
		other = ed.migrateKeys(other);
		ed.materialiseShorthand(other);
		ed.syncDerivedUnits(other);
		qa.renewStamps(other);
		const diff = compareModels(other, state.raw);
		openVersionReport(diff, { before: file.name, after: 'this model' });
	});
}

/**
 * The operating system's save dialog, even after a slow export.
 *
 * A page may open the dialog only out of a click, and Chrome lets a click count
 * for five seconds; after that the dialog is refused with a SecurityError.
 * Making a file can take longer -- a thousand realisations fetched from the
 * worker, a whole run beside its model -- and the refusal used to send the file
 * into the downloads folder after all. So when the click is spent, a small
 * window says the file is ready, and its **Save…** is a click of its own for the
 * dialog to open out of. Closing the window is a cancel, as cancelling the
 * dialog is.
 *
 * Asked for again while the dialog is up -- ⌘S pressed twice, or held -- it is a
 * cancel too: the browser refuses a second one, and the file was then written to
 * the downloads folder behind the first.
 *
 * Takes and returns what `window.showSaveFilePicker` does.
 */
function showSavePicker(options) {
	return oneFileDialog(() => savePicker(options));
}

function savePicker(options) {
	if (navigator.userActivation?.isActive !== false) return window.showSaveFilePicker(options);
	return new Promise((resolve, reject) => {
		let asked = false;
		const go = el('button', { type: 'button', className: 'primary' }, 'Save…');
		const cancel = el('button', { type: 'button', className: 'ghost' }, 'Cancel');
		const win = openModal({
			info: dialogInfo('save-ready'),
			title: 'Ready to save',
			subtitle: options.suggestedName,
			build: (body) => {
				body.append(
					el('p', { className: 'hint' }, 'Making the file took longer than the few seconds '
						+ 'a browser allows between a click and its save dialog, so the dialog needs '
						+ 'a click of its own.'),
					el('div', { className: 'pdf-foot' }, el('span', { className: 'pdf-note' }), cancel, go),
				);
			},
			onClose: () => {
				if (!asked) reject(new DOMException('The file was not saved.', 'AbortError'));
			},
		});
		go.addEventListener('click', () => {
			asked = true;
			win.close();
			window.showSaveFilePicker(options).then(resolve, reject);
		});
		cancel.addEventListener('click', () => win.close());
		go.focus();
	});
}

/**
 * A text file, asking where it should go: the operating system's own save
 * dialog, as Save… asks for a model, and the browser's download only where
 * there is no such dialog -- which is then said, since the file has gone
 * somewhere the reader did not choose. The ellipsis on *Save as text…* is a
 * promise that it will ask; a link-and-click download dropped the file into
 * the downloads folder without a word, which read as the button doing nothing.
 *
 * Called from the click itself: the dialog may only be opened out of one.
 */
async function saveText(name, text, what = 'Text') {
	if (typeof window.showSaveFilePicker === 'function') {
		let handle = null;
		try {
			handle = await showSavePicker({
				suggestedName: name,
				types: [{ description: what, accept: { 'text/plain': ['.txt'] } }],
			});
		} catch (e) {
			// Cancelling is an answer: nothing is saved and nothing is said.
			if (e?.name === 'AbortError') return false;
			handle = null;
		}
		if (handle) {
			try {
				const to = await handle.createWritable();
				await to.write(text);
				await to.close();
				flash(`Saved ${handle.name}.`, 'info');
				return true;
			} catch (e) {
				showError({
					name: 'Save', message: `Could not write the file: ${e.message}`,
					hint: 'The folder may be read-only. Try again and pick another place.',
				});
				return false;
			}
		}
	}
	download(name, text, 'text/plain');
	flash(`Saved ${name} to wherever this browser puts downloads — it has no "save as" `
		+ 'dialog for a page to open.', 'info');
	return true;
}

/**
 * All of `text` onto the clipboard, and how much that was.
 *
 * Through the Clipboard API where the browser allows it, and where it refuses
 * -- a frame without the permission, an older browser -- through a selection
 * of a hidden text box, the older route. The box goes inside the open dialog:
 * a modal dialog makes everything outside it inert, and an inert box can be
 * neither selected nor copied from. Said either way, with the number of
 * lines, so that "was that all of it" is answered; a failure used to be
 * swallowed, and the reader then copied what was in view by hand.
 */
async function copyText(text, what) {
	const many = text.split('\n').length;
	const lines = many === 1 ? '.' : ` — all ${many.toLocaleString()} lines.`;
	try {
		await navigator.clipboard.writeText(text);
		flash(`Copied ${what}${lines}`, 'info');
		return true;
	} catch { /* refused; the older route below */ }
	const area = el('textarea', { value: text, readOnly: true, 'aria-hidden': 'true' });
	Object.assign(area.style, { position: 'fixed', left: '-9999px', top: '0', opacity: '0' });
	(frontWindow() ?? document.body).append(area);
	area.select();
	let ok = false;
	try { ok = document.execCommand('copy'); } catch { ok = false; }
	area.remove();
	if (ok) flash(`Copied ${what}${lines}`, 'info');
	else flash('This browser would not copy it. Click in the text, press ⌘A (Ctrl+A) to select '
		+ 'all of it, and copy that.', 'warn');
	return ok;
}

/**
 * A block of text to read in a dialog: all of it selectable at once. ⌘A (or
 * Ctrl+A) inside it selects the text and not the page around it, which is
 * what anybody copying a log by hand reaches for.
 */
function logPre(text) {
	const pre = el('pre', { className: 'runlog', tabIndex: 0 }, text);
	pre.addEventListener('keydown', (ev) => {
		if ((ev.metaKey || ev.ctrlKey) && ev.key.toLowerCase() === 'a') {
			ev.preventDefault();
			const range = document.createRange();
			range.selectNodeContents(pre);
			const sel = window.getSelection();
			sel.removeAllRanges();
			sel.addRange(range);
		}
	});
	return pre;
}

/**
 * Fills the window with a dialog, and puts it back: for a log or a report
 * that is longer than the box it opened in. The text grows with the dialog.
 *
 * The dialog is found from the button when it is pressed: the button is made
 * while the dialog is being built, before there is a dialog to hand it.
 */
function expandButton() {
	const b = el('button', { type: 'button', className: 'ghost', title: 'Fill the window with this, and back' }, 'Expand');
	let was = null;
	b.addEventListener('click', () => {
		const d = b.closest('dialog');
		if (!d) return;
		const body = d.querySelector('.modal-body');
		if (!was) {
			was = {
				left: d.style.left, top: d.style.top, width: d.style.width, maxHeight: d.style.maxHeight,
				bodyHeight: body.style.height, bodyMax: body.style.maxHeight,
			};
			const head = Math.ceil(d.querySelector('.modal-head')?.getBoundingClientRect().height ?? 60);
			// The window that can be seen: in the site's page its header and
			// footer are over the top and the bottom, and Shrink is up there.
			const seen = visibleBox();
			const insets = seen.top + window.innerHeight - seen.bottom;
			Object.assign(d.style, {
				left: '16px', top: `${seen.top + 16}px`, width: 'calc(100vw - 32px)', maxHeight: `calc(100vh - ${insets + 32}px)`,
			});
			body.style.height = body.style.maxHeight = `calc(100vh - ${insets + 34}px - ${head}px)`;
			d.classList.add('is-expanded');
			b.textContent = 'Shrink';
		} else {
			Object.assign(d.style, { left: was.left, top: was.top, width: was.width, maxHeight: was.maxHeight });
			body.style.height = was.bodyHeight;
			body.style.maxHeight = was.bodyMax;
			d.classList.remove('is-expanded');
			b.textContent = 'Expand';
			was = null;
		}
	});
	return b;
}

/**
 * The line above the tabs that says the tool itself went wrong, and the window
 * with what there is to send: see ./faultstrip.js. Made in `boot`.
 */
let faultLine = null;

function wireFaults() {
	faultLine = faultStrip({
		box: $('#fault-line'),
		about: aboutPage,
		during: () => (state.running ? 'a run was going' : null),
		cutShort: editUnfinished,
		putBack: putBackUnfinished,
		save: () => openSave(),
		say: flash,
		covered: () => state.appSession.mode === 'run',
		textBox: logPre,
		copy: copyText,
		saveText,
	});
}

/** The button beside a failure of the tool's own in the list of problems. */
function faultButton() {
	const b = el('button', { type: 'button', className: 'problem-details' }, 'Details…');
	b.addEventListener('click', () => faultLine?.open());
	return b;
}

/**
 * The button beside what was asked for and could not be done. It is read and
 * done with: nothing in the model has to be put right for it to go.
 */
function awayButton() {
	const b = el('button', { type: 'button', className: 'problem-away' }, 'Dismiss');
	b.addEventListener('click', () => {
		clearError();
		// The keyboard goes to what stands next to the strip, and is always there.
		document.querySelector(`.tab[data-tab="${state.tab}"]`)?.focus({ preventScroll: true });
	});
	return b;
}

/** What the page runs on and is doing, for a report of a fault: nothing of what the model says. */
function aboutPage() {
	const { memory } = performance;
	const engine = engineFor()?.name ?? null;
	return {
		Build: BUILD,
		// Without what follows `#`, where a link holds a whole model.
		Address: `${location.origin}${location.pathname}${location.search}`,
		'Open for': fmtElapsed(performance.now() / 1000),
		Browser: navigator.userAgent,
		Window: `${window.innerWidth} × ${window.innerHeight} at ${window.devicePixelRatio}×`,
		Machine: `${machineCores()} cores${navigator.deviceMemory ? `, ${navigator.deviceMemory} GB or more` : ''}`
			+ `${memory ? `; the page holds ${sizeText(memory.usedJSHeapSize)}` : ''}`,
		Tab: state.appSession.mode === 'run' ? 'the app, running' : state.tab,
		Solved: `${engine ? `on the ${engine} engine` : 'in the browser'} with ${state.raw?.simulation?.solver ?? 'the usual solver'}`
			+ `${state.running ? '; a run is going' : ''}`,
		Model: sizeOf(state.raw, ed.KINDS, undoStack.cur?.length ?? null),
	};
}

/**
 * The model as text where an edit has changed it and was never finished, and
 * null where it was: the undo history has every one that was, as text.
 */
function editUnfinished() {
	const { cur } = undoStack;
	if (!state.raw || typeof cur !== 'string' || JSON.stringify(state.raw) === cur) return null;
	const text = ed.editedText(state.raw);
	return text === ed.editedText(JSON.parse(cur)) ? null : text;
}

/**
 * The model as the undo history last had it, in place of one an edit was
 * changing when a fault stopped it: half an edit is no step to take back.
 */
function putBackUnfinished() {
	if (typeof undoStack.cur !== 'string') return;
	modelEdits += 1;
	backToLastStep();
	state.selection = null;
	state.picked = [];
	state.dirty = true;
	state.rev += 1;
	state.runProblem = null;
	recheckBuild();
	republish();
	flash('The edit that was not finished is taken back.');
}

/** The version report, as a dialog with the text in it. */
function openVersionReport(diff, labels) {
	const text = reportLines(diff, labels).join('\n');
	const modal = openModal({
		info: dialogInfo('version-report'),
		title: 'Version report',
		wide: true,
		subtitle: diff.same ? 'No differences.' : `${versionSummary(diff)} — layout left out, comments counted`,
		build: (body) => {
			body.append(logPre(text));
			const copy = el('button', { type: 'button', className: 'ghost' }, 'Copy');
			copy.addEventListener('click', () => copyText(text, 'the report'));
			const save = el('button', { type: 'button', className: 'ghost' }, 'Save as text\u2026');
			save.addEventListener('click', () => saveText(`${slug(state.raw.name)}-versions.txt`, text, 'Version report'));
			const done = el('button', { type: 'button', className: 'primary' }, 'Close');
			done.addEventListener('click', () => modal.close());
			body.append(el('div', { className: 'pdf-foot' },
				el('span', { className: 'pdf-note' },
					'A block is matched by name; one gone under one name and back under another, otherwise unchanged, is a rename.'),
				expandButton(), copy, save, done));
		},
	});
}

function openRunLog() {
	const text = runLogFor();
	if (!text) { flash('Run the model first.', 'warn'); return; }
	const modal = openModal({
		info: dialogInfo('run-log'),
		title: 'Run log',
		wide: true,
		subtitle: resultsAreStale() ? 'What this run was. The model has been changed since it was made.'
			: 'What this run was, in words that survive it — kept with a saved result',
		build: (body) => {
			body.append(logPre(text));
			const copy = el('button', { type: 'button', className: 'ghost' }, 'Copy');
			copy.addEventListener('click', () => copyText(text, 'the run log'));
			const save = el('button', { type: 'button', className: 'ghost' }, 'Save as text…');
			save.addEventListener('click', () => saveText(`${slug(state.raw.name)}-run-log.txt`, text, 'Run log'));
			const done = el('button', { type: 'button', className: 'primary' }, 'Close');
			done.addEventListener('click', () => modal.close());
			body.append(el('div', { className: 'pdf-foot' },
				el('span', { className: 'pdf-note' }, 'Save… → Model with results writes this into the archive as well.'),
				expandButton(), copy, save, done));
		},
	});
}

/**
 * The footer's line, emptied. (The build stamp that used to stand on it is at
 * the foot of the Help tab: see `setBuildStamp` in ./help.js.)
 *
 * `#status` is a run's account of itself, so it belongs to the results and
 * goes when they do. Only `setStatus` ever wrote it, so New -- and Open, and
 * Apply on the JSON tab -- left the closed model's solver, step count and
 * timings standing under the new one's name, describing a run that no longer
 * exists and cannot be repeated from what is on screen. The log button beside
 * them still opened that run's log, which is worse than the numbers.
 */
function clearStatus() {
	const host = $('#status');
	if (!host) return;
	logHadIt ||= host.contains(document.activeElement);
	host.replaceChildren();
}

/** The log button went with the line while it had the keyboard, which the next one gets where nothing has it. */
let logHadIt = false;

/**
 * The status line was cleared for a run and nothing has written it since.
 * See `setRunning`.
 */
let statusOwed = false;

/**
 * When the run going now started, and the timer that keeps its clock moving.
 *
 * Wall-clock time, beside the bar: the bar says how far the run has got in the
 * model's time, and this how long it has taken so far -- which on a model of
 * minutes is the number somebody waiting for it wants.
 */
const runClock = { started: 0, timer: 0, eta: null };

function startRunClock() {
	runClock.started = Date.now();
	clearInterval(runClock.timer);
	runClock.timer = setInterval(paintRunClock, 1000);
	paintRunClock();
}

function stopRunClock() {
	clearInterval(runClock.timer);
	runClock.timer = 0;
	runClock.started = 0;
	runClock.eta = null;
	paintRunClock();
}

function paintRunClock() {
	const node = $('#run-clock');
	if (!node) return;
	if (!runClock.started) {
		node.textContent = '';
		node.title = '';
		return;
	}
	const now = Date.now();
	const left = etaLeft(now);
	const e = runClock.eta;
	// Every realisation in, and the run not yet over: it is putting them
	// together, which on a large sample is seconds in its own right, and "a
	// few seconds left" through all of it would be a clock that had stopped.
	const finishing = left === 0 && e && e.done >= e.of;
	node.replaceChildren(
		// The first to go where a small window has not the room for all of it.
		el('span', { className: 'run-began' }, `started ${clockOf(new Date(runClock.started))} \u00b7 `),
		fmtElapsed((now - runClock.started) / 1000)
			+ (left == null ? '' : finishing ? ' \u00b7 all in, finishing' : ` \u00b7 ${fmtLeft(left)} left`),
	);
	node.title = left == null ? ''
		: finishing ? `All ${e.of.toLocaleString('en-US')} are in, and are being put together.`
			: `Expected to finish at about ${clockOf(new Date(now + left))}: ${e.done.toLocaleString('en-US')} `
				+ `of ${e.of.toLocaleString('en-US')} are in, at the pace the run has kept since its first report, `
				+ `${fmtElapsed((e.tLast - e.t0) / 1000)} ago. An estimate, and a better one the longer the run `
				+ 'has gone on; putting them together at the end is not in it.';
}

/**
 * How much of the time a sampled run has had, at the least, before it says how
 * long it has left: an estimate from a second of evidence swings by a factor
 * of two with every report.
 */
const ETA_MIN_MS = 2000;

/**
 * A sampled run's count of realisations in, and how far along it is, as the
 * worker reports them, for the time it has left.
 *
 * How far along (`fraction`) is the realisations in and the share done of
 * the ones being solved, which the workers report as they go: so the pace is
 * there while realisations of minutes solve, and a burst of them landing
 * together -- every core finishing its first at once -- is no pace of its
 * own. It is measured from the first report, not from the press of Run:
 * building the model and starting the cores come before any, are paid once,
 * and counted as the pace of the rest made the first minutes of an estimate
 * far too long. A tornado and a sensitivity design report the same way, and
 * are estimated the same way.
 */
function noteRealisations(done, of, fraction = null) {
	if (!Number.isFinite(done) || !Number.isFinite(of) || of <= 0) return;
	const now = Date.now();
	const p = Number.isFinite(fraction) ? Math.max(done / of, Math.min(1, fraction)) : done / of;
	const e = runClock.eta;
	if (!e || e.run !== state.runId) {
		runClock.eta = { run: state.runId, t0: now, p0: p, tLast: now, p, done, of };
	} else {
		e.tLast = now;
		e.p = Math.max(e.p, p);
		e.done = done;
		e.of = of;
	}
	paintRunClock();
}

/**
 * Milliseconds the sampled run has left, or null while there is too little to
 * go on. Counted down between the worker's reports -- the clock is repainted
 * every second, and a realisation can take longer than that -- and never below
 * nothing.
 */
function etaLeft(now = Date.now()) {
	const e = runClock.eta;
	if (!e || e.run !== state.runId) return null;
	return timeLeft(e, now);
}

/**
 * How far along a sampled run must have gone since its first report before
 * it says how long it has left: one part in a hundred.
 */
const ETA_MIN_SHARE = 0.01;

/**
 * The arithmetic of it, on its own: `e` is `{t0, p0, tLast, p, done, of}` --
 * when the first report came and how far along the run was then, when the
 * latest came and how far along it was, and how many realisations are in of
 * how many.
 */
export function timeLeft(e, now) {
	const spent = e.tLast - e.t0;
	const moved = e.p - e.p0;
	if (spent < ETA_MIN_MS || !(moved >= ETA_MIN_SHARE)) return null;
	if (e.done >= e.of) return 0;
	return Math.max(0, ((1 - e.p) * spent) / moved - (now - e.tLast));
}

/**
 * Time left, rounded as far as an estimate deserves: `a few seconds`,
 * `about 35 s`, `about 3 min 20 s`, `about 14 min`, `about 2 h 05 min`.
 * Seconds to the nearest five; minutes and hours rounded up, so that it does
 * not say a minute when there are ninety seconds.
 */
export function fmtLeft(ms) {
	const s = ms / 1000;
	if (s < 5) return 'a few seconds';
	// Each step decided after rounding, so that 59.9 s reads as a minute
	// rather than as `60 s`, and 59.9 min as an hour.
	const fives = Math.max(5, Math.round(s / 5) * 5);
	if (fives < 60) return `about ${fives} s`;
	const tens = Math.ceil(s / 10) * 10;
	if (tens < 600) {
		const m = Math.floor(tens / 60);
		const r = tens % 60;
		return `about ${m} min${r ? ` ${String(r).padStart(2, '0')} s` : ''}`;
	}
	const mins = Math.ceil(s / 60);
	if (mins < 60) return `about ${mins} min`;
	const five = Math.ceil(s / 300) * 5;
	return `about ${Math.floor(five / 60)} h ${String(five % 60).padStart(2, '0')} min`;
}

/** A time of day as the footer shows it: 14:05:09, whatever the locale. */
export function clockOf(when) {
	const two = (n) => String(n).padStart(2, '0');
	return `${two(when.getHours())}:${two(when.getMinutes())}:${two(when.getSeconds())}`;
}

/**
 * How long something has been going, to the second: `42 s`, `3 min 05 s`,
 * `1 h 02 min` -- the seconds dropped once there are hours, since a clock that
 * says 1 h 02 min 17 s is asking to be watched.
 */
export function fmtElapsed(seconds) {
	const s = Math.max(0, Math.floor(seconds));
	if (s < 60) return `${s} s`;
	const two = (n) => String(n).padStart(2, '0');
	if (s < 3600) return `${Math.floor(s / 60)} min ${two(s % 60)} s`;
	return `${Math.floor(s / 3600)} h ${two(Math.floor((s % 3600) / 60))} min`;
}

function setStatus(p) {
	statusOwed = false;
	const s = p.stats;
	// A model with no compartments was not integrated at all: its blocks were
	// evaluated over the output grid. Reporting a solver, a step count and a
	// Jacobian for that would all be fiction, so none of them is shown.
	const evaluated = s.integrated === false;
	// Three shapes wear the same `integrated: false`: a post-processing model
	// with expressions but no compartments, a model that is nothing but
	// constants, and a model with nothing in it at all. One sentence for all
	// three was true of the first and a small lie about the other two.
	const computed = (p.outputs ?? []).filter((o) => o.kind !== 'parameter').length;
	const nothing = !(p.outputs ?? []).length;
	// Not every solver reports every statistic; show what was measured rather
	// than printing "null".
	const parts = [
		evaluated
			? ['evaluated', nothing
				? 'nothing to work out — the output grid only'
				: computed
					? 'no compartments — algebraic blocks only'
					: 'no compartments — constants only']
			: ['solver', solverLabel(s.solver)],
		// Where it was solved, when that was not here.
		['engine', p.engine ? ENGINE_NAMES[p.engine] ?? p.engine : null],
		['states', evaluated ? null : p.stateCount], ['steps', s.nsteps],
		['rejected', s.nfailed], ['f evals', s.nfevals],
		// The switching solver: which of its methods took the steps, and how
		// often it changed between them. Absent for every other solver.
		['methods', describeMethodSteps(s)],
		// Steps the solver took without meeting the error test, because the
		// step size had already collapsed onto its smallest. Shown only when
		// there were any: a result carrying them is not wrong so much as
		// unvouched-for, and the reader should know which kind they have.
		['below tolerance', s.nbelowtol || null],
		// How many times were saved, and -- when the solver's own steps were
		// the output and there were too many to keep -- how many it took and
		// how far they were thinned. A result that is one point in three is
		// still the solver's distribution, but it is not every step, and the
		// footer is where that belongs.
		['points', s.thinnedBy
			? `${s.points} of ${s.solverPoints} steps, every ${s.thinnedBy}`
			: s.solverPoints ? `${s.points}, the solver's own` : s.points],
		['df/dy', evaluated ? null : describeJacobian(p)],
		// Compartments "cannot go negative" held at zero while the model pushed
		// them below. Shown only when there were any: the run is then the
		// projected system rather than what the equations say, and a flat
		// line at zero with nothing beside it reads as a result.
		['held at zero', heldSummary(p.heldAtZero)],
		// "compile", not "build": "build" is the program's own stamp, at the
		// foot of the Help tab and in the run log, and two different things
		// labelled the same way is worse than a longer word.
		['compile', `${p.timing.buildMs.toFixed(1)} ms`],
		// Said differently when the solve did not happen. The number is real --
		// it is how long these states took when they were solved for -- but
		// reporting it as this run's would claim time that was not spent, and
		// the reader is entitled to know why an edit to a large model came back
		// at once.
		[p.timing.reused ? 'solve' : (evaluated ? 'evaluate' : 'solve'),
			p.timing.reused
				? `not repeated — the states were already right`
				: `${p.timing.solveMs.toFixed(0)} ms`],
	].filter(([, v]) => v != null);
	// Solved in parts, or asked to be and not: the one it matters to see. An
	// automatic choice not to split is not news, and the log has it.
	const split = s.split;
	if (split?.used) {
		parts.push(['split', `${split.parts ?? split.jobs.length} parts on ${split.workers} core${split.workers === 1 ? '' : 's'}`]);
	} else if (split && split.mode === 'on') {
		parts.push(['split', 'not possible']);
	}
	// The audit, when the run carried it: whether the books close, and by how
	// much they do not.
	if (p.massBalance) {
		parts.push(['mass balance', p.massBalance.closed
			? `closes (${p.massBalance.worst.toExponential(0)})`
			: `open by ${p.massBalance.worst.toExponential(1)}`]);
	}
	const host = $('#status');
	clearStatus();
	const replay = state.results?.replayed;
	if (replay) {
		// First, because it changes what every other number is about.
		const span = el('span', { className: 'stat stat-replay' }, replay.tornado ? 'tornado ' : 'realisation ',
			el('b', {}, replay.tornado
				? replay.of ?? `run ${replay.index + 1} of ${replay.iterations}`
				: `${(replay.index + 1).toLocaleString()} of ${replay.iterations.toLocaleString()}, seed ${replay.seed}`));
		span.title = `This is ${oneOfMany(replay)}, integrated again in `
			+ 'full — not the model at its own values. The inputs it used:\n'
			+ (replay.values ?? []).map((v) => `${v.name} = ${Number.isFinite(v.value) ? v.value : '—'}${v.held ? ' (held)' : ''}`).join('\n');
		host.append(span);
	}
	for (const [k, v] of parts) {
		const span = el('span', { className: 'stat' }, `${k} `, el('b', {}, String(v)));
		if (k === 'df/dy') span.title = jacobianDetail(p);
		if (k === 'solve' && p.timing.reused) {
			span.classList.add('stat-reused');
			span.title = 'This edit changed nothing the compartments depend on, so the '
				+ 'model was not integrated again: the states are the ones already '
				+ `solved for (${p.timing.solveMs.toFixed(0)} ms, when they were), and `
				+ 'everything worked out from them was worked out again.';
		}
		if (k === 'held at zero') {
			span.classList.add('stat-held');
			span.title = heldDetail(p.heldAtZero);
		}
		if (k === 'split') {
			span.classList.add('stat-split');
			span.title = splitDetail(split);
		}
		if (k === 'mass balance') {
			span.classList.add('stat-balance');
			if (!p.massBalance.closed) span.classList.add('is-open');
			span.title = balanceDetail(p.massBalance);
		}
		host.append(span);
	}
	// The scenarios run beside the selected one, whose numbers the rest of
	// this line is: how many are in, and what each came to on pointing.
	const runs = scenarioRunsNow();
	if (runs.length) {
		const current = runs.filter((e) => e.r && e.r.rev === state.results?.rev && !e.running && !e.queued);
		const span = el('span', { className: 'stat stat-scenarios' }, 'scenarios ',
			el('b', {}, `${current.length + 1} of ${runs.length + 1}`));
		span.title = scenarioLogLines(ed.activeScenario(state.raw), runs).slice(2)
			.map((l) => l.trim()).join('\n');
		host.append(span);
	}
	// The log: everything this line says and more, as text that can be kept.
	const log = el('button', { type: 'button', className: 'ghost stat-log', title:
		'The run log — the settings, the solver’s account of the run, what was held at '
		+ 'zero, and the probabilistic run if one stands — as text to copy or save. It is '
		+ 'written into a results archive too.' }, 'log');
	log.addEventListener('click', openRunLog);
	host.append(log);
	if (logHadIt && nobodyHasIt()) log.focus({ preventScroll: true });
	logHadIt = false;
}

// --- selection ---------------------------------------------------------------

/**
 * @param {{kind: string, name: string}|null} sel the block the inspector shows
 * @param {string[]|null} [picked] everything selected on the diagram, when the
 *   diagram is what changed it. Handed straight back so that echoing the
 *   selection does not collapse a group to the one block being inspected.
 */
function setSelection(sel, picked = null) {
	state.selection = sel;
	state.picked = picked ?? (sel?.name ? [sel.name] : []);
	recordVisit(sel?.name ?? null);
	// Not a step of its own -- an undo that only moved the highlight would be
	// maddening -- but it is what the next step should put back. Deleting a
	// block selects nothing on the way out, so without this, undoing the
	// deletion brought the block back and left it unselected.
	undoStack.note(viewNow());
	// Only when one thing is selected: a selection of several reaches across
	// sub-systems, and jumping the canvas to whichever was added last would
	// take it away from the rest of them.
	selecting = true;
	try {
		graph?.setSelection(sel, state.picked, { reveal: state.picked.length <= 1 });
	} finally {
		selecting = false;
	}
	renderRail({ selection: true });
	renderMatrixView();
}

/**
 * Set while `setSelection` hands the diagram a selection, which takes it into
 * the sub-system the selection is in: the rail, and the Information view in
 * it, are drawn once, after, rather than for the walk and again for the
 * selection (`onSystem`).
 */
let selecting = false;

/**
 * Remembers where the selection has been, for the Information view's back and
 * forward.
 *
 * Recorded wherever the selection came from -- a click on the diagram, a row
 * in the tree, a reference followed in the Information view -- because "the
 * block I was looking at a moment ago" does not care how you got there.
 * Stepping through the trail must not itself be recorded, or back would only
 * ever return to where it started.
 */
function recordVisit(name) {
	const t = state.trail;
	if (t.moving || !name || t.seen[t.at] === name) return;
	t.seen = [...t.seen.slice(0, t.at + 1), name].slice(-50);
	t.at = t.seen.length - 1;
}

function stepTrail(by) {
	const t = state.trail;
	const to = t.at + by;
	if (to < 0 || to >= t.seen.length) return;
	const name = t.seen[to];
	const found = ed.isGroupId(name)
		? (ed.groupIndex(state.raw).has(name) ? { kind: 'group' } : null)
		: ed.findBlock(state.raw, name);
	if (!found) {
		// The block has gone since. Drop it and try the next one along.
		t.seen.splice(to, 1);
		if (to <= t.at) t.at -= 1;
		stepTrail(by);
		return;
	}
	t.at = to;
	t.moving = true;
	try {
		setSelection({ kind: found.kind, name: t.seen[to] });
	} finally {
		t.moving = false;
	}
}

/**
 * After an edit, something selected may have been renamed or removed.
 *
 * Sub-systems as well as blocks: a selection can hold both, and dropping the
 * sub-systems here emptied a mixed selection on the next edit -- the block
 * survived and the sub-system beside it quietly did not.
 */
function reconcileSelection() {
	const groups = ed.groupIndex(state.raw);
	const alive = (n) => !!ed.findBlock(state.raw, n) || ed.systems(state.raw).includes(n)
		|| (ed.isGroupId(n) && groups.has(n));
	if (state.selection && !alive(state.selection.name)) state.selection = null;
	state.picked = state.picked.filter(alive);
}

// --- editor views -------------------------------------------------------------

/**
 * The model's name and description, wherever they are shown.
 *
 * Called from renderEditorViews rather than only from setModel, because the
 * name can change from three directions -- the sidebar fields, the JSON tab's
 * Apply, and loading a file -- and a header still showing the previous name
 * looks exactly like an edit that did not take.
 */
function renderModelIdentity() {
	const name = ed.modelName(state.raw);
	const description = ed.modelDescription(state.raw);
	$('#title').textContent = name;
	$('#title').title = `${name}\n\nClick to rename`;
	// Only the first line fits a header; the rest is the tooltip.
	$('#subtitle').textContent = description.split('\n')[0];
	$('#subtitle').title = description
		? `${description}\n\nClick to edit`
		: 'Click to add a description';
	document.title = `${name} — Kompartment`;
}

/**
 * The diagram's help line, which is a view flag like the rest.
 *
 * Under the canvas rather than over it, so turning it off gives the diagram
 * six lines of height back -- which is what it is for. The flag lives in the
 * project beside `show_parameters` and the others, so it survives a save the
 * way the node positions do.
 */
function applyHelpLine() {
	const line = document.querySelector('.graph-help');
	if (line) line.hidden = !ed.view(state.raw).show_help;
}

function renderEditorViews(opts = {}) {
	// An edit of the app draws the app and nothing else: no block, list or
	// setting of the model has changed, and the diagram, the tree and the
	// matrix are the model's.
	if (opts.appOnly) {
		if (state.tab === 'app') renderAppDesignerView();
		return;
	}
	applyHelpLine();
	renderModelIdentity();
	reconcileSelection();
	// A solver setting moves nothing that is drawn from the model, so the
	// views built out of its blocks are left as they are. See
	// `SOLVE_ONLY_SETTINGS`; everything else takes the whole path.
	const blocksMoved = !opts.solveOnly;
	if (blocksMoved) {
		graph?.setProject(state.raw);
		graph?.setSelection(state.selection, state.picked);
		// After the project, because setting it re-renders and the marks are
		// put on what is already drawn.
		graph?.setProblems(state.marks ?? marksByName());
	}
	renderBreadcrumb();
	// The info card shows the span and the solver, so the rail is rendered
	// either way -- but the tree of every block in it is not. Nor where the
	// edit only moved something on the diagram (`geometry`): the tree shows
	// no positions, and drawing every row of it again was most of what
	// putting down a dragged block cost.
	renderRail({ tree: blocksMoved && !opts.geometry, still: !!opts.geometry });
	if (blocksMoved) renderMatrixView();
	// Like the matrix: a panel that is not on screen is drawn when it comes
	// on screen (`selectTab` does that), not on every edit. The index-lists
	// panel rebuilt its half-life table and decay drawing per keystroke, and
	// left a ResizeObserver behind each time.
	if (state.tab === 'indexlists') renderIndexListsView();
	if (state.tab === 'inputs') renderInputsView();
	// And the app, which names blocks: a rename or a deletion shows on it.
	if (state.tab === 'app') renderAppDesignerView();
	renderSidebar();
}

/**
 * Where in the hierarchy the diagram is looking, and the way back out.
 *
 * Hidden entirely for a model with no sub-systems, which is most of them: a
 * trail with one immovable step on it is furniture.
 */
function renderBreadcrumb() {
	const host = $('#breadcrumb');
	if (!host) return;
	const here = graph?.currentSystem ?? '';
	const paths = ed.systems(state.raw ?? {});
	if (!paths.length) {
		host.hidden = true;
		host.replaceChildren();
		return;
	}
	host.hidden = false;
	keepKeyboard(host);
	host.replaceChildren();

	const steps = [['', state.raw?.name || ed.UNTITLED]];
	let at = '';
	for (const part of here ? here.split('.') : []) {
		at = at ? `${at}.${part}` : part;
		steps.push([at, part]);
	}
	steps.forEach(([path, label], i) => {
		if (i) host.append(el('span', { className: 'crumb-sep' }, '›'));
		const last = i === steps.length - 1;
		const b = el('button', {
			type: 'button',
			title: path ? `Show ${path}` : 'Show the whole model',
		}, label);
		if (last) b.setAttribute('aria-current', 'true');
		else b.addEventListener('click', () => graph?.setSystem(path));
		host.append(b);
	});

	const inside = ed.blocksIn(state.raw, here, { deep: true }).length;
	const own = ed.blocksIn(state.raw, here).length;
	host.append(el('span', { className: 'crumb-count' },
		here
			? `${own} block${own === 1 ? '' : 's'} here, ${inside} in all`
			: `${own} block${own === 1 ? '' : 's'} at the top level, ${inside} in all`));

}

/**
 * The divider between the tree and Information.
 *
 * Both panes have a definite height and scroll inside it, rather than the rail
 * scrolling as a whole: with a model of any size the tree is hundreds of rows
 * long, and a rail that scrolled meant reading a block's equation and then
 * losing it to find the next block in the tree.
 *
 * One handle, not two. The two panes divide all the space between them, so
 * dragging the line between them is both controls at once -- there is no third
 * state where one is shorter without the other being taller.
 */
function applySplit() {
	// Set on the element the two sections are children of, since that is what
	// their `flex-grow` reads them from. That was `#rail`; it is the left
	// panel now, and the two sections moved into it unchanged.
	const rail = $('#sidebar');
	if (!rail) return;
	// The panes are flex items with a basis of zero, so these two numbers are
	// simply the ratio they divide the free space in. Each on the section that
	// reads it, since neither is inherited (`@property` in app.css): on the
	// panel, a move of the divider restyled everything in it.
	$('#blocklist')?.style.setProperty('--tree-share', String(Math.round(state.split * 1000)));
	$('#info')?.style.setProperty('--info-share', String(Math.round((1 - state.split) * 1000)));
	$('#rail-split')?.setAttribute('aria-valuenow', String(Math.round(state.split * 100)));
}

function setSplit(fraction, box) {
	// Clamped in pixels, not in fractions: a 15 per cent share is a usable
	// pane on a tall window and half a row on a short one.
	const room = box ?? $('#sidebar')?.getBoundingClientRect().height ?? 600;
	const min = Math.min(RAIL_MIN.tree / room, 0.45);
	const max = Math.max(1 - RAIL_MIN.info / room, 0.55);
	state.split = Math.max(min, Math.min(max, fraction));
	applySplit();
}

function wireRailSplit() {
	const bar = $('#rail-split');
	if (!bar || !$('#sidebar')) return;
	bar.setAttribute('aria-valuemin', '0');
	bar.setAttribute('aria-valuemax', '100');
	applySplit();

	/**
	 * What the two panes actually divide: their own heights, not the space
	 * between them. The handle and the gaps either side of it belong to
	 * neither, and counting them in made the pixel floor for each pane
	 * approximate.
	 */
	const measure = () => {
		const tree = $('#blocklist').getBoundingClientRect();
		const info = $('#info').getBoundingClientRect();
		return { tree: tree.height, room: tree.height + info.height };
	};

	// Taken as a delta from where the press landed, the way a node is dragged
	// on the diagram: the line then moves exactly as far as the pointer does,
	// which absolute positions do not manage -- a pane's padding and border
	// sit outside what flex divides, so the handle trailed the cursor by a few
	// pixels and the drag felt loose.
	let from = null;
	const move = (ev) => {
		if (!from) return;
		if (from.room > 0) {
			setSplit((from.tree + (ev.clientY - from.y)) / from.room, from.room);
		}
	};
	let shield = null;
	const stop = (ev) => {
		from = null;
		bar.classList.remove('is-dragging');
		shield?.remove();
		shield = null;
		if (bar.hasPointerCapture?.(ev.pointerId)) bar.releasePointerCapture(ev.pointerId);
	};
	bar.addEventListener('pointerdown', (ev) => {
		if (ev.button !== 0) return;
		from = { y: ev.clientY, ...measure() };
		bar.setPointerCapture(ev.pointerId);
		bar.classList.add('is-dragging');
		// The cursor has to stay a resize cursor over whatever it passes over,
		// or a drag that leaves the handle looks like it has been dropped.
		shield?.remove();
		shield = dragShield('rows');
		ev.preventDefault();
	});
	bar.addEventListener('pointermove', move);
	bar.addEventListener('pointerup', stop);
	bar.addEventListener('pointercancel', stop);
	// Even shares again, which is the one arrangement nobody has to aim for.
	bar.addEventListener('dblclick', () => setSplit(0.56));
	bar.addEventListener('keydown', (ev) => {
		const { room } = measure();
		const step = (px) => { setSplit(state.split + px / room, room); ev.preventDefault(); };
		if (ev.key === 'ArrowUp') step(-16);
		else if (ev.key === 'ArrowDown') step(16);
		else if (ev.key === 'PageUp') step(-72);
		else if (ev.key === 'PageDown') step(72);
		else if (ev.key === 'Home') { setSplit(0); ev.preventDefault(); }
		else if (ev.key === 'End') { setSplit(1); ev.preventDefault(); }
	});
	// A window that has just become short must not leave one pane at nothing.
	// Skipped while the rail is folded away: there is then no height to
	// divide, and clamping a fraction against nothing would quietly move the
	// divider to the middle by the time the panel comes back.
	window.addEventListener('resize', () => {
		const { room } = measure();
		if (room > 0) setSplit(state.split, room);
	});
}

/**
 * The two side panels: how wide each is, and whether it is showing.
 *
 * Both are sized the same way and folded the same way, so both are driven from
 * one table (PANES) rather than from two near-copies. The width is a grid
 * track on `main` and `.work-body`; the panel itself has no width of its own,
 * which is what lets a folded panel take no room at all instead of leaving a
 * column behind.
 *
 * Widths are clamped here rather than in CSS, because the limit is not a
 * property of either panel on its own: what a panel may take is what is left
 * after the other panel and the middle have what they need. Re-applied on
 * every resize, so a window that has just become narrow squeezes the panels
 * instead of pushing the diagram off the edge -- which is what the `30vw` in
 * the CSS fallback does for the same reason.
 */
function paneLimits(side) {
	const room = $('main')?.getBoundingClientRect().width ?? 1200;
	// What the panels other than this one are holding. There are none now, and
	// this is written as a sum rather than as nothing so that a second panel
	// arriving does not need this read again.
	const taken = Object.keys(PANES)
		.filter((k) => k !== side && state.panes[k].shown)
		.reduce((n, k) => n + state.panes[k].width, 0);
	const min = PANES[side].min;
	// Each grip is six pixels and belongs to neither panel.
	return { min, max: Math.max(min, room - MIDDLE_MIN - taken - 6 * Object.keys(PANES).length) };
}

/**
 * The width a panel actually gets: what was asked for, within what there is
 * room for.
 *
 * The two are kept apart on purpose. `state.panes[side].width` is the width
 * someone chose and it is never written back to from here -- so a window that
 * has become too narrow squeezes the panel and a window that has become wide
 * again gives it the width it had, rather than leaving it at whatever the
 * narrow window forced. Squeezing it and calling that the new choice was the
 * first way this was written, and it quietly lost the setting.
 */
function paneWidth(side) {
	const pane = state.panes[side];
	if (!paneShown(side)) return 0;
	// In a small window it is as wide as the stylesheet makes it, and what is
	// asked for here is only what the room for its labels is worked out from.
	if (isCompact()) return Math.round($(PANES[side].panel)?.getBoundingClientRect().width ?? 0);
	const { min, max } = paneLimits(side);
	return Math.round(Math.max(min, Math.min(max, pane.width)));
}

/** Where the tree is, in a sentence: beside the work, or behind the panel's button in a small window. */
const treePlace = () => (isCompact() ? 'under Model' : 'in the tree on the left');

/** Whether a panel is showing: its own choice, or the drawer's in a small window. */
const paneShown = (side) => (isCompact() ? state.drawer : state.panes[side].shown);

/** The glyph of the panel's button in a small window: a window with its left part ruled off. */
function panelGlyph() {
	const g = svg('svg', {
		viewBox: '0 0 16 16', width: 14, height: 14, fill: 'none', stroke: 'currentColor', 'stroke-width': 1.4,
		'stroke-linejoin': 'round', 'aria-hidden': 'true', focusable: 'false',
	});
	g.append(svg('rect', { x: 1.7, y: 2.7, width: 12.6, height: 10.6, rx: 1.6 }));
	g.append(svg('path', { d: 'M6 2.7v10.6M3.4 5.4h1M3.4 7.6h1M3.4 9.8h1' }));
	return g;
}

function applyPanes() {
	const app = $('#app') ?? document.body;
	const small = isCompact();
	const main = $('main');
	main?.classList.toggle('has-drawer', small && state.drawer);
	// Over what the tab shows, or beside it: a phone on its side has the width.
	main?.classList.toggle('is-covered', small && state.drawer && drawerCovers());
	for (const [side, spec] of Object.entries(PANES)) {
		const shown = paneShown(side);
		// Before its width is asked for: put away, it has none.
		if ($(spec.panel)) $(spec.panel).hidden = !shown;
		const { min, max } = paneLimits(side);
		const width = paneWidth(side);
		const applies = true;
		// Folded away it is nought wide *and* `hidden`: the width alone would
		// leave its contents laid out in a column of no width, which is a
		// column of overflow rather than a panel that is gone. Set on the two
		// elements whose own rules read it -- `main`, whose columns it is, and
		// the panel -- since it is not inherited (see `@property --left-w` in
		// app.css): on a parent, every element under it was restyled at every
		// move of the splitter, an unfolded transfer grid's every cell.
		for (const reader of [$('main'), $(spec.panel)]) reader?.style.setProperty(spec.width, `${width}px`);
		const split = document.querySelector(`.pane-split[data-pane="${side}"]`);
		if (!split) continue;
		// On a tab the panel has nothing to say about, the grip goes too --
		// with its own column, or the middle would stop six pixels short of
		// the window for a divider with nothing on the other side of it.
		split.hidden = !applies;
		if (spec.gap) app.style.setProperty(spec.gap, applies ? '6px' : '0px');
		split.classList.toggle('is-collapsed', !shown);
		const grip = split.querySelector('.pane-grip');
		if (grip) {
			grip.setAttribute('aria-valuemin', String(min));
			grip.setAttribute('aria-valuemax', String(max));
			grip.setAttribute('aria-valuenow', String(width));
		}
		const toggle = split.querySelector('.pane-toggle');
		if (toggle) {
			toggle.setAttribute('aria-expanded', String(shown));
			const what = `${shown ? 'Hide' : 'Show'} the ${spec.name}`;
			// In a small window it is the first of the tabs, with its name on it;
			// a name of its own for a reader of the page would hide that one.
			toggle.replaceChildren(...(small ? [panelGlyph(), 'Model'] : [shown ? spec.fold : spec.unfold]));
			toggle.title = small ? '' : what;
			if (small) toggle.removeAttribute('aria-label');
			else toggle.setAttribute('aria-label', what);
		}
	}
	// The tabs begin where that button ends, whatever the letters are drawn in.
	const own = document.querySelector('.pane-split')?.getBoundingClientRect().width;
	if (small && own && !state.drawer) main?.style.setProperty('--panel-tab', `${Math.floor(own)}px`);
}

/**
 * A width someone chose, which is a new wish rather than a passing squeeze --
 * so it is clamped as it is stored. Without that, dragging past the far edge
 * would bank a width off the screen and the panel would sit still for the
 * first hundred pixels of the drag back.
 */
/**
 * Brings a panel back if it has been folded away.
 *
 * Called before anything puts the caret in a field inside one: focus on a
 * hidden element does nothing at all, so without this, clicking the model's
 * name in the header while the left panel was folded would look like a dead
 * control -- which is exactly the fault the model card's `Edit...` had.
 */
function revealPane(side) {
	if (paneShown(side)) return;
	showPane(side, true);
}

function setPaneWidth(side, px) {
	const { min, max } = paneLimits(side);
	state.panes[side].width = Math.round(Math.max(min, Math.min(max, px)));
	applyPanes();
}

/**
 * Folds a panel away, or brings it back.
 *
 * Nothing has to be redrawn here. The diagram and the chart both watch their
 * own container with a ResizeObserver, and what folding a side panel changes
 * is exactly that container's width -- measured: the chart's canvas went from
 * 314 pixels to 624 on its own when the rail was folded.
 */
function showPane(side, on) {
	if (isCompact()) state.drawer = on;
	else state.panes[side].shown = on;
	applyPanes();
}

/** Puts the panel away where it lies over the work, so that what was asked for can be seen. */
function uncover() {
	if (state.drawer && isCompact() && drawerCovers()) showPane('left', false);
}

function wirePaneSplits() {
	for (const [side, spec] of Object.entries(PANES)) {
		const split = document.querySelector(`.pane-split[data-pane="${side}"]`);
		const grip = split?.querySelector('.pane-grip');
		const toggle = split?.querySelector('.pane-toggle');
		if (!grip) continue;

		// Which way widens it: dragging right gives the left panel more and
		// the right panel less.
		const sign = side === 'left' ? 1 : -1;
		// A delta from where the press landed, as on the rail's divider and on
		// the diagram: the line then moves exactly as far as the pointer does,
		// whatever padding and borders sit between them.
		let from = null;
		let shield = null;
		const move = (ev) => {
			if (from) setPaneWidth(side, from.width + sign * (ev.clientX - from.x));
		};
		const stop = (ev) => {
			from = null;
			grip.classList.remove('is-dragging');
			shield?.remove();
			shield = null;
			if (grip.hasPointerCapture?.(ev.pointerId)) grip.releasePointerCapture(ev.pointerId);
		};
		grip.addEventListener('pointerdown', (ev) => {
			// A folded panel has no width to drag. The chevron is the way back.
			if (ev.button !== 0 || !state.panes[side].shown) return;
			from = { x: ev.clientX, width: state.panes[side].width };
			grip.setPointerCapture(ev.pointerId);
			grip.classList.add('is-dragging');
			shield?.remove();
			shield = dragShield('cols');
			ev.preventDefault();
		});
		grip.addEventListener('pointermove', move);
		grip.addEventListener('pointerup', stop);
		grip.addEventListener('pointercancel', stop);
		// Its usual width again -- and back on screen if it was folded away,
		// since a double-click on the grip of a panel that is not there can
		// only mean one thing.
		grip.addEventListener('dblclick', () => {
			state.panes[side].shown = true;
			setPaneWidth(side, spec.def);
		});
		grip.addEventListener('keydown', (ev) => {
			const step = (px) => { setPaneWidth(side, state.panes[side].width + px); ev.preventDefault(); };
			const { min, max } = paneLimits(side);
			if (ev.key === 'ArrowLeft') step(sign * -16);
			else if (ev.key === 'ArrowRight') step(sign * 16);
			else if (ev.key === 'PageUp') step(sign * -72);
			else if (ev.key === 'PageDown') step(sign * 72);
			else if (ev.key === 'Home') { setPaneWidth(side, min); ev.preventDefault(); }
			else if (ev.key === 'End') { setPaneWidth(side, max); ev.preventDefault(); }
		});
		toggle?.addEventListener('click', () => showPane(side, !paneShown(side)));
	}
	// A small window, now or later -- a phone turned on its side -- and the rows
	// that slide there, the row of tabs with the one that is in front in sight.
	for (const n of document.querySelectorAll('#head-strip, .tabs, #status, #breadcrumb, .panel-bars, '
		+ '.panel-bars > .toolbar, .pick-bar, .chart-settings, #panel-table > .toolbar')) {
		slide(n, () => n.querySelector(':scope > [aria-selected="true"]'));
	}
	keepScale();
	aboveKeyboard();
	watchCompact((small, first) => {
		applyPanes();
		// What says where the tree is, says it again.
		if (!first) renderPickBars();
	});
	// A window that has just become narrow squeezes the panels rather than the
	// middle, and one that has become wide lets them have what they asked for
	// back again.
	window.addEventListener('resize', applyPanes);
}

/**
 * The right-hand rail: the tree of the model, and what the selected block is.
 *
 * There used to be a third thing above both -- a property form for the
 * selection, holding the name and the one or two fields that say what the
 * block *is*. It is gone. In a 310-pixel column it was a third editor of the
 * same block (the left panel and the settings dialog being the other two), and
 * the two halves anyone actually navigates by, the tree and the Information
 * view, were left sharing whatever was underneath it. Editing now happens in
 * the dialog, which is where everything a block can carry already lived.
 */
/**
 * The Information view, on its own.
 *
 * Separate from the rest of the rail because it is the one card that can
 * change without an edit: what the equations come to at the start is worked
 * out a moment after the edit that changed them, and the rows behind a block
 * -- one per index -- have to be built from that answer rather than written
 * into a line that is already on screen. Nothing in this card takes typing,
 * so building it again is free of the hazard that keeps the settings dialog
 * from being rebuilt when the values arrive.
 */
function renderInfoCard() {
	// Out in its window again if it was when this browser last had the page:
	// once, with the first model on screen, since the window shows one.
	if (!infoRestored && state.raw) {
		infoRestored = true;
		if (readInfoWindow()?.out && !infoWin) { popInfo(); return; }
	}
	// With nothing selected while the diagram is inside a sub-system, the
	// view reads that sub-system: it is what is in front of you, and the
	// whole model is one click up. `implied` lets the view say so, and offer
	// the way up rather than a way in.
	const here = graph?.currentSystem ?? '';
	const shown = state.selection
		?? (here && ed.systems(state.raw).includes(here)
			? { kind: 'system', name: here, implied: true }
			: null);
	// In its window, when it is out (`popInfo`): the window's body, and its
	// buttons in the window's title bar. An edit rebuilds the view, so the
	// place it was scrolled to is kept while it goes on showing the same
	// thing -- a window read halfway down a block's equations should not jump
	// to the top at every keystroke.
	const win = infoWin?.body ? infoWin : null;
	const host = win ? win.body : $('#info');
	const key = shown ? `${shown.kind}:${shown.name}` : '';
	const top = win && win.shown === key ? win.body.scrollTop : 0;
	// What has the keyboard in it has it still, unless what it showed is
	// another thing now, as it is when a name in it is pressed: then the view
	// has it, to be scrolled and gone on from with Tab.
	const page = () => host.querySelector(':scope > .info-body');
	const left = infoShows !== key && page()?.contains(document.activeElement);
	if (!left) keepKeyboard(win?.handle?.dialog ?? host);
	infoShows = key;
	renderInfo(host, state.raw, shown, {
		atStart: startValueFor,
		marks: state.marks,
		// What reads what, what the run leaves out and the rest, kept while the
		// model is unchanged: a click changes nothing about the model.
		facts: modelFacts(),
		// Scanned once per edit by `rescanProblems`; the card reads that
		// rather than walking the model again for the same answer.
		unitProblems: state.unitProblems,
		onSelect: setSelection,
		onOpenSystem: (path) => { graph?.setSystem(path); selectTab('build'); },
		onShowGroup: showGroup,
		onOpenSettings: openBlockSettings,
		onOpenIndexList: openIndexLists,
		// Double-clicking the model's name puts the caret in the field that
		// spells it, which is what clicking the name in the window header
		// already does. There is no dialog to open: the model's own settings
		// are the left panel, and it is never hidden.
		onEditName: () => {
			revealPane('left');
			openSection('model');
			$('#sidebar [data-section="model"]')?.scrollIntoView({ block: 'nearest' });
			$('#model-name')?.focus();
		},
		onContextMenu: blockMenu,
		onBack: () => stepTrail(-1),
		onForward: () => stepTrail(1),
		onNotice: flash,
		info: win ? null : () => infoButton('panel:information', () => panelTopic('information')),
		bar: win ? win.bar : null,
		onPopOut: win ? null : () => popInfo(),
		canBack: state.trail.at > 0,
		canForward: state.trail.at >= 0 && state.trail.at < state.trail.seen.length - 1,
	});
	if (win) {
		win.body.scrollTop = top;
		win.shown = key;
	}
	if (left && nobodyHasIt() && page()) {
		page().tabIndex = -1;
		page().focus({ preventScroll: true });
	}
}

/** What the view showed when it was drawn last. */
let infoShows = '';

/**
 * The Information view in a window of its own, for as long as it is out.
 *
 * A floating window like a block's settings (see `openModal`): moved by its
 * title bar, sized by its corner, in front when pressed, and the page usable
 * around it -- so it can sit over the canvas, or beside it on a second screen's
 * worth of window, while the tree has the whole of the rail. Kept open when
 * another model is opened, because it shows whatever model is in front of it.
 * Its × or Escape puts the view back in the rail.
 *
 * Where it was, how big, and whether it was out are remembered in this
 * browser (`kompartment.infoWindow`), as a convenience and nothing more:
 * without storage it opens beside the rail every time.
 */
const INFO_WINDOW_KEY = 'kompartment.infoWindow';
let infoWin = null;
let infoRestored = false;

function readInfoWindow() {
	try {
		const v = JSON.parse(storedText(INFO_WINDOW_KEY) ?? 'null');
		return v && typeof v === 'object' ? v : null;
	} catch { return null; }
}

function writeInfoWindow(v) {
	storeText(INFO_WINDOW_KEY, JSON.stringify(v));
}

function popInfo() {
	if (infoWin) { infoWin.handle?.focus(); return; }
	const bar = el('div', { className: 'info-window-bar' });
	const win = { bar, body: null, handle: null, shown: null };
	infoWin = win;
	$('#sidebar')?.classList.add('is-info-out');
	$('#info')?.replaceChildren();
	const handle = openModal({
		// The view's own topic, as its (i) in the rail has it.
		info: { key: 'panel:information', topic: () => panelTopic('information') },
		title: 'Information',
		floating: true,
		keep: true,
		className: 'is-info-window',
		build: (body) => { win.body = body; renderInfoCard(); },
		onClose: () => {
			writeInfoWindow({ ...boxOf(handle), out: false });
			if (infoWin === win) infoWin = null;
			$('#sidebar')?.classList.remove('is-info-out');
			renderInfoCard();
			// Back in the rail, and the keyboard with it, on the button that
			// opens the window again.
			if (nobodyHasIt()) $('#info .info-pop')?.focus({ preventScroll: true });
		},
	});
	win.handle = handle;
	// The view's own buttons in the window's title bar, before its (i): where
	// they are in the rail.
	handle.head.insertBefore(bar, handle.head.querySelector('.info-btn') ?? handle.head.lastChild);
	// Its close button puts the view back rather than closing anything, so
	// it shows that: the pop-out button's box, with the arrow coming home.
	const back = handle.dialog.querySelector('.modal-close');
	back.classList.add('is-pop-back');
	back.replaceChildren(popIcon('back'));
	back.title = 'Put Information back in the panel (Esc)';
	back.setAttribute('aria-label', 'Put Information back in the panel');

	// Where it was last, kept on the screen; the first time, beside the rail.
	const saved = readInfoWindow();
	const rail = $('#sidebar')?.getBoundingClientRect();
	// On what can be seen of the window: in the site's page, its header and
	// footer are over the top and the bottom of it.
	const seen = visibleBox();
	const tall = seen.bottom - seen.top;
	const w = Math.round(Math.min(window.innerWidth - 16, Math.max(320, saved?.width ?? 400)));
	const h = Math.round(Math.min(tall - 120, Math.max(120, saved?.height ?? tall * 0.6)));
	handle.dialog.style.width = `${w}px`;
	handle.dialog.style.maxHeight = 'none';
	handle.body.style.height = `${h}px`;
	handle.body.style.maxHeight = `${h}px`;
	const x = saved?.left ?? (rail ? rail.right + 16 : 40);
	const y = saved?.top ?? (rail ? rail.top + 8 : 80);
	handle.dialog.style.left = `${Math.round(Math.min(window.innerWidth - 80, Math.max(0, x)))}px`;
	handle.dialog.style.top = `${Math.round(Math.min(seen.bottom - 60, Math.max(seen.top, y)))}px`;
	// Kept as it is left after every move and resize, so a reload finds it
	// where it was even if it was never closed.
	handle.dialog.addEventListener('pointerup', () => writeInfoWindow({ ...boxOf(handle), out: true }));
	writeInfoWindow({ ...boxOf(handle), out: true });
}

/** A window's place and size, as `popInfo` puts them back. */
function boxOf(handle) {
	const r = handle.dialog.getBoundingClientRect();
	const b = handle.body.getBoundingClientRect();
	return r.width > 0
		? { left: Math.round(r.left), top: Math.round(r.top), width: Math.round(r.width), height: Math.round(b.height) }
		: { ...(readInfoWindow() ?? {}) };
}

/**
 * @param {{tree?: boolean, selection?: boolean, still?: boolean}} [opts]
 *   `tree: false` where the edit cannot have changed a block; `still: true`
 *   with it where nothing the tree shows has changed at all, so the tree as
 *   drawn is still the model's; `selection: true` where nothing but the
 *   selection, or the sub-system on the diagram, has changed, so the tree as
 *   drawn is marked with them rather than drawn again, whenever it can be
 *   (see `markTreeSelection` and `markTreeSystem` in ./tree.js).
 */
/**
 * What the tree was last drawn from, besides the selection: a new selection is
 * marked on it as drawn only while all of this is as it was, and the tree is
 * drawn again otherwise.
 */
let treeDrawnFrom = null;
const treeInputs = () => ({
	edits: modelEdits, marks: state.marks, system: graph?.currentSystem ?? '', tab: state.tab, picking: pickingInTree(),
});
const sameTreeInputs = (a, b) => !!a && !!b && Object.keys(a).every((k) => a[k] === b[k]);

function renderRail({ tree = true, selection = false, still = false } = {}) {
	// A selection of several is otherwise visible only as highlighting on the
	// diagram, and the number is what you want to know before pressing Del.
	// It says which of them Information is describing, because that panel
	// reads one block while the selection is many.
	const picked = $('#picked');
	picked.replaceChildren();
	picked.hidden = state.picked.length <= 1;
	if (!picked.hidden) {
		const paths = ed.systems(state.raw);
		const subs = state.picked.filter((n) => paths.includes(n)).length;
		const groups = state.picked.filter((n) => ed.isGroupId(n)).length;
		const blocks = state.picked.length - subs - groups;
		const bits = [];
		if (blocks) bits.push(blocks === 1 ? '1 block' : `${blocks} blocks`);
		if (subs) bits.push(subs === 1 ? '1 sub-system' : `${subs} sub-systems`);
		if (groups) bits.push(groups === 1 ? '1 group' : `${groups} groups`);
		const line = el('div', { className: 'picked-line' },
			el('b', {}, `${bits.join(' and ')} selected`));
		// A selection made in the tree reaches across sub-systems, and the
		// canvas shows one of them at a time. Without this the ones that are
		// somewhere else are selected and invisible, which reads as a
		// selection that did not take.
		const here = graph?.currentSystem ?? '';
		const away = state.picked.filter((n) => (ed.isGroupId(n) ? ed.groupSystem(n) : parentOf(n)) !== here).length;
		if (away) {
			line.append(el('span', {
				title: 'The diagram shows one sub-system at a time. They are still '
					+ 'selected, and Cut, Copy and Delete act on all of them.',
			}, `${away} elsewhere`));
		}
		if (state.selection?.name) {
			line.append(el('span', {}, `showing ${state.selection.name}`));
		}
		const clear = el('button', {
			className: 'ghost', type: 'button', title: 'Escape does this too',
		}, 'Clear');
		clear.addEventListener('click', () => setSelection(null, []));
		line.append(clear);
		picked.append(line);
	}
	renderInfoCard();
	renderSearch();
	// Skipped where the edit cannot have changed a block: the tree is a row
	// per block and rebuilding it is the largest thing an edit does.
	if (!tree) {
		// Still the model's tree after an edit that changed nothing it shows,
		// so a selection can go on being marked on it: what it was drawn
		// from is what it would be drawn from now, but for the edit itself.
		const now = treeInputs();
		if (still && treeDrawnFrom && treeDrawnFrom.system === now.system && treeDrawnFrom.tab === now.tab
			&& treeDrawnFrom.picking === now.picking) treeDrawnFrom = now;
		applySearchToGraph();
		return;
	}
	// And only marked, where all that has changed is what is selected: a
	// click on the diagram drew every row of every open sub-system again. The
	// sub-system on the diagram is one row's mark, moved on the rows as drawn
	// where it has changed as well: a click on the grid that selects a block
	// in another sub-system takes the diagram there, and drew the tree again.
	const now = treeInputs();
	if (selection && sameTreeInputs(treeDrawnFrom, { ...now, system: treeDrawnFrom?.system })
		&& (treeDrawnFrom.system === now.system || markTreeSystem($('#blocklist'), state.raw, now.system))
		&& markTreeSelection($('#blocklist'), state.raw, state.selection, state.picked)) {
		treeDrawnFrom = now;
		applySearchToGraph();
		return;
	}
	treePicking = pickingInTree();
	treeRun = treePicking ? shownRun() : null;
	renderBlockTree($('#blocklist'), state.raw, state.selection, {
		onSelect: setSelection,
		marks: state.marks,
		// What the sample on screen holds, so the tree can say which blocks a
		// chart of them will draw as a spread: the endpoints the run kept and
		// the parameters it varied.
		sample: sampleHolds()?.blocks ?? null,
		onOpenSystem: (path) => { graph?.setSystem(path); selectTab('build'); },
		currentSystem: graph?.currentSystem ?? '',
		picked: state.picked,
		onOpenSettings: openBlockSettings,
		onContextMenu: blockMenu,
		// The empty space below the rows: a place, not a thing. The top level,
		// since that is what the tree as a whole is a view of.
		onPlaceMenu: (system, ev) => graph?.openPasteMenu(system, ev.clientX, ev.clientY),
		onMoveTo: (names, system) => graph?.moveInto(names, system),
		// A drop on a group's row files what was dropped under it; one on a
		// sub-system's row moves it there, which is the other thing.
		onGroupTo: (names, group) => graph?.regroup(names, group),
		onShowGroup: showGroup,
		onDelete: () => graph?.deleteSelected(),
		// Beside the Chart and the Table, the tree is where their series are
		// picked: a box on every block, its indices under it, the endpoints
		// first. See `pickHooks`.
		pick: pickHooks(),
	}, treeFilter(), state.tree);
	treeDrawnFrom = treeInputs();
	applySearchToGraph();
}

/**
 * The blocks the buttons beside the search make.
 *
 * Three, not thirteen: a compartment, an expression and a parameter are what a
 * model is mostly made of, and the rest are a right-click away on the canvas
 * where they can be put somewhere on purpose.
 */
const QUICK_ADD = [
	{ kind: 'compartment', what: 'Add a compartment',
		make: (raw, system) => ed.addCompartment(raw, { system }) },
	{ kind: 'expression', what: 'Add an expression',
		make: (raw, system) => ed.addExpression(raw, { system }) },
	{ kind: 'parameter', what: 'Add a parameter',
		make: (raw, system) => ed.addParameter(raw, { system }) },
];

/**
 * The three Add buttons, as tabs on the top edge of the tree.
 *
 * On the row with the kind chips they were three more controls in a line that
 * already had four, and they read as filters because everything beside them
 * was one. Here they are against the thing they add to, and they are the only
 * controls in the row -- so the row itself says what they do.
 *
 * The block's own icon rather than a letter: a compartment is the rounded box
 * the diagram draws, an expression that box with an equals sign in it, a
 * parameter a hexagon, and those are the shapes already on the canvas and in
 * the tree below. `C+` had to be learned; this is the thing itself.
 *
 * The icon alone, with no `+` on it: `Add` at the head of the row says what the
 * three do, and saying it again on each of them is the same word three times
 * across 90 pixels.
 */
function addTabs() {
	const row = el('div', { className: 'tree-tabs' });
	// Expand all and Collapse at the left, where the row has room: between
	// this row and the tree they parted the tabs from the edge they stand on.
	// Beside the Chart and the Table, the star that shows only the endpoints.
	const tools = treeTools(state.raw, state.tree, () => renderRail(), treeFilter(), pickingInTree());
	if (tools) row.append(tools);
	row.append(el('span', { className: 'tree-tabs-what' }, 'Add'));
	for (const spec of QUICK_ADD) {
		const add = el('button', {
			className: 'tree-tab', type: 'button',
			'aria-label': spec.what,
			title: `${spec.what} — added to whichever sub-system the diagram is `
				+ 'showing, and selected so the settings are one click away',
		}, blockIcon(spec.kind));
		add.dataset.chip = `add:${spec.kind}`;
		add.addEventListener('click', () => quickAdd(spec));
		row.append(add);
	}
	return row;
}

/**
 * Makes one, in the sub-system the diagram is showing.
 *
 * Read now rather than when the panel was drawn: going into a sub-system does
 * not redraw this panel, so a system captured at render time would be the one
 * you had left. The same trap the old per-section `+` buttons had.
 */
function quickAdd(spec) {
	try {
		const system = graph?.currentSystem ?? '';
		const made = spec.make(state.raw, system);
		const qname = ed.qualifiedName(made);
		state.selection = { kind: spec.kind, name: qname };
		state.picked = [qname];
		if (!modelChanged()) return;
		// Where it went is worth saying when it is not the top level: the panel
		// lists every sub-system's blocks together, and a new one in a
		// sub-system you are not looking at is otherwise added silently.
		flash(system ? `Added ${qname} in ${system}.` : `Added ${qname}.`, 'info');
		// ...and, with the diagram in view, whether it is drawn there. A
		// parameter added while `Show ▸ parameters` is off lands on a canvas
		// that does not change, which reads as a click that did not take. Not
		// said from any other tab: it is about a diagram nobody is looking at.
		if (state.tab === 'build') graph?.sayIfNotDrawn(qname);
	} catch (e) {
		flash(e, 'warn');
	}
}

/** Whether the thirteen kind chips are showing. Remembered for the session. */
let kindsOpen = false;

/**
 * The block search: a name box, and the kind filter behind a disclosure.
 *
 * The filter is thirteen chips, which in a 310-pixel column is four wrapped
 * rows -- so above a tree that is now the main thing in the panel, the search
 * took more room than the first screenful of what it searches. Closed it is
 * one line that says what is filtered; opened it is the same cloud of chips it
 * always was. The count of matches shares that line rather than having one of
 * its own.
 *
 * Rebuilt on every rail render like everything else, so the query lives in
 * `state`; the input is only re-created when it does not hold the caret, since
 * typing here re-renders the list under it on every keystroke.
 */
/**
 * Remembering which control in a rebuilt widget had the keyboard.
 *
 * The group and the value are two attributes rather than one joined key,
 * because `CSS.escape` turns a NUL into U+FFFD -- so a selector built from a
 * NUL-joined key matches nothing, silently, and the focus is lost exactly as
 * it was before. Two attributes need no separator at all.
 */
const chipKey = (el) => (el?.dataset?.chip
	? { chip: el.dataset.chip, value: el.dataset.chipvalue ?? '' }
	: null);

const focusChip = (host, key) => {
	if (!key) return;
	for (const el of host.querySelectorAll('[data-chip]')) {
		if (el.dataset.chip === key.chip && (el.dataset.chipvalue ?? '') === key.value) {
			el.focus();
			return;
		}
	}
};

/**
 * Opens the question dialog, and pins what it answers.
 *
 * The model handed over is the one the editor holds, which has been through
 * `materialiseShorthand` -- so a parameter written as `values_by_nuclide`
 * carries the radionuclide dimension the same way one written out longhand
 * does, and *Indexed over* finds both.
 */
function openQuery() {
	openQueryDialog({
		project: state.raw,
		blocks: ed.blockNames(state.raw).sort((a, b) => a.localeCompare(b)),
		lists: (state.raw.index_lists ?? []).map((l) => l.name ?? String(l)).filter(Boolean),
		systems: ed.systems(state.raw),
		selected: state.selection?.name ?? '',
		onPin: (found, label) => {
			state.search.only = found;
			state.search.onlyLabel = label;
			state.search.names.clear();
			// A pinned answer with the old name filter still in the box shows
			// nothing and looks broken, so the box is cleared: the question is
			// the filter now.
			state.search.query = '';
			// Asked by name, the panel that shows it may be folded away.
			revealPane('left');
			renderRail();
			renderSearch();
			flash(`${found.length.toLocaleString()} block${found.length === 1 ? '' : 's'}: `
				+ `${label}.`, 'info');
		},
	});
}

/** The answer pinned over the tree let go of, with what its blocks have been called since. */
function forgetQuery() {
	state.search.only = null;
	state.search.onlyLabel = '';
	state.search.names.clear();
}

function clearQuery() {
	forgetQuery();
	renderRail();
	renderSearch();
}

/** All that narrows the tree, taken off: by Clear, and by Escape in the box above it. */
function clearSearch() {
	state.search.query = '';
	state.search.kinds.clear();
	state.search.sample = false;
	clearQuery();
}

function renderSearch() {
	const host = $('#search');
	const active = document.activeElement;
	const keepInput = active && active.id === 'search-name' && host.contains(active);
	const caret = keepInput ? [active.selectionStart, active.selectionEnd] : null;
	// Which control had the keyboard, if it was not the box. Everything in
	// here is destroyed and rebuilt on each render, so clicking a kind chip
	// moved the focus to the body and the next Tab started again from the top
	// of the page -- in the middle of narrowing a list of a thousand blocks
	// down to the four you were looking for.
	const focused = !keepInput && active && host.contains(active) ? chipKey(active) : null;

	keepKeyboard(host);
	host.replaceChildren();

	const input = el('input', {
		type: 'search', id: 'search-name', className: 'search-input',
		value: state.search.query, spellcheck: false,
		placeholder: 'Find a block — try C*_out',
		'aria-label': 'Find a block',
		title: 'Matches anywhere in the name. With * or ? it is a pattern over '
			+ 'the whole name: * any run of characters, ? exactly one.',
	});
	// Filtering as you type is the point of it, so this is one of the few
	// places that listens to `input` rather than `change`.
	input.addEventListener('input', () => {
		state.search.query = input.value;
		renderRail();
	});
	input.addEventListener('keydown', (e) => {
		// Taken where there is something to take off, as in the tree itself.
		if (e.key !== 'Escape' || !filtering) return;
		e.preventDefault();
		clearSearch();
	});
	// The tree's (i), to the right of the search box as every other (i) is to
	// the right of its field: what the search, the filters, the Add tabs and
	// the rows below can do. See ./panelinfo.js.
	host.append(el('div', { className: 'search-row' }, input,
		infoButton('panel:tree', () => panelTopic('tree', {
			systems: ed.systems(state.raw).length > 0,
			sample: !!sampleHolds(),
			picking: pickingInTree(),
		}))));

	// One line: what the filter is set to, and how much it leaves -- of the
	// endpoints alone while the star beside Collapse has the tree show only
	// those, so the count is of the rows below.
	// Counted, not copied: this is drawn on every click, and a copy of every
	// block in a model of ten thousand of them was most of what it cost.
	const total = ed.KINDS.reduce((n, kind) => n + (state.raw[kind]?.length ?? 0), 0);
	const filter = treeFilter();
	const starred = pickingInTree() && state.tree.endpoints ? new Set(ed.endpoints(state.raw)) : null;
	const chosen = state.search.kinds.size;
	const filtering = !!state.search.query.trim() || chosen > 0 || !!filter.only;
	// With nothing to narrow it, the search finds every block.
	const shown = filtering || starred
		? ed.searchBlocks(state.raw, filter).filter((b) => !starred || starred.has(b.name)).length
		: total;
	const held = sampleHolds();

	const line = el('div', { className: 'search-line' });

	// How the list below is arranged, beside what is in it. This was a button
	// in the tree's own bar; the two say the same kind of thing -- one narrows
	// the list, the other arranges it -- and they read as a pair.
	const group = el('button', {
		className: `search-chip${state.tree.group ? ' is-on' : ''}`,
		type: 'button',
		'aria-pressed': state.tree.group ? 'true' : 'false',
		title: 'Put the blocks of each sub-system under a heading per kind. '
			+ 'Worth having when one sub-system holds hundreds of them.',
	}, 'Group by type');
	group.dataset.chip = 'group';
	group.addEventListener('click', () => { state.tree.group = !state.tree.group; renderRail(); });
	line.append(group);

	// The questions a name cannot answer. Beside the kind chips because it is
	// the same kind of control -- both narrow what the tree shows -- and one
	// character wide because the panel is 306 pixels and the other five
	// controls were there first.
	const ask = el('button', {
		className: `search-chip${state.search.only ? ' is-on' : ''}`,
		type: 'button',
		title: 'Ask the model a question: what reads this block, what it needs, '
			+ 'what nothing reads, which blocks are only data. The answer is '
			+ 'shown in this panel.',
		'aria-label': 'Ask the model a question',
	}, '?');
	ask.dataset.chip = 'ask';
	ask.addEventListener('click', () => openQuery());
	line.append(ask);

	// Only what the sample holds: the endpoints the probabilistic run kept and
	// the parameters it varied, which the tree marks. There while a sample is
	// on screen and gone with it, when it would be a filter for nothing.
	if (held) {
		const on = !!state.search.sample;
		const only = el('button', {
			className: `search-chip search-chip-sample${on ? ' is-on' : ''}`,
			type: 'button',
			'aria-pressed': on ? 'true' : 'false',
			title: `Show only the ${held.blocks.size.toLocaleString()} blocks the probabilistic `
				+ 'run has realisations of: the endpoints it kept and the parameters it varied.',
		}, sampleMark('kept'), 'Probabilistic');
		only.dataset.chip = 'sample';
		only.addEventListener('click', () => {
			state.search.sample = !on;
			renderRail();
		});
		line.append(only);
	}

	const toggle = el('button', {
		className: `search-toggle${kindsOpen ? ' is-open' : ''}`,
		type: 'button',
		'aria-expanded': kindsOpen ? 'true' : 'false',
		title: 'Limit the search to particular kinds of block',
	},
	el('span', { className: 'search-caret', 'aria-hidden': 'true' }, kindsOpen ? '▾' : '▸'),
	el('span', {}, chosen === 0
		? 'All kinds'
		: chosen === 1
			? ed.KIND_LABEL[[...state.search.kinds][0]]
			: `${chosen} kinds`));
	toggle.dataset.chip = 'toggle';
	toggle.addEventListener('click', () => { kindsOpen = !kindsOpen; renderSearch(); });
	line.append(toggle);

	if (filtering) {
		line.append(el('span', { className: 'search-status' }, shown === 0
			? 'no match'
			: `${shown} of ${total}`));
		const clear = el('button', {
			className: 'ghost search-clear', type: 'button',
			title: 'Escape in the box above does this too',
		}, 'Clear');
		clear.addEventListener('click', clearSearch);
		line.append(clear);
	}

	// What the pinned answer *was*, because a set of names is not
	// self-describing: "13 of 4,500" says nothing about which thirteen.
	if (state.search.only) {
		host.append(el('div', { className: 'search-pin' },
			el('span', { className: 'search-pin-what' }, state.search.onlyLabel),
			(() => {
				const off = el('button', {
					className: 'ghost search-pin-off', type: 'button',
					title: 'Stop showing only these', 'aria-label': 'Stop showing only these',
				}, '×');
				off.addEventListener('click', clearQuery);
				return off;
			})()));
	}
	host.append(line);

	if (!kindsOpen) {
		host.append(addTabs());
		if (keepInput) {
			input.focus();
			if (caret) input.setSelectionRange(caret[0], caret[1]);
		} else {
			focusChip(host, focused);
		}
		return;
	}

	const chips = el('div', { className: 'search-kinds' });
	for (const kind of ed.SEARCH_KINDS) {
		const on = state.search.kinds.has(kind);
		// By the collection each kind lives in, not by adding an `s`: the
		// plural of `min_max` is `min_maxes`, and a chip for a kind the model
		// does have would otherwise be greyed out.
		const count = (state.raw[ed.PLURAL[kind]] ?? []).length;
		const chip = el('button', {
			className: `search-chip${on ? ' is-on' : ''}`,
			type: 'button',
			disabled: count === 0,
			title: count
				? `${ed.KIND_LABEL[kind]} (${count})`
				: `No ${ed.KIND_LABEL[kind].toLowerCase()} in this model`,
		}, ed.KIND_LABEL[kind]);
		chip.dataset.chip = 'kind';
		chip.dataset.chipvalue = kind;
		chip.addEventListener('click', () => {
			// No kind ticked means every kind, so ticking the last one off
			// returns to showing everything rather than nothing.
			if (on) state.search.kinds.delete(kind);
			else state.search.kinds.add(kind);
			renderRail();
		});
		chips.append(chip);
	}
	host.append(chips);
	host.append(addTabs());

	if (keepInput) {
		input.focus();
		if (caret) input.setSelectionRange(caret[0], caret[1]);
	} else {
		focusChip(host, focused);
	}
}

/**
 * The block clipboard.
 *
 * Its own thing rather than the system clipboard: what is copied here is a set
 * of blocks with their equations, their per-index values and the connections
 * between them, and there is no text form of that worth pasting into a text
 * editor. It survives loading another model, so a block can be carried from
 * one to the other -- the one thing a single-tab editor cannot do any other
 * way -- and `pasteBlocks` drops any index list the receiving model has never
 * heard of rather than leaving it unbuildable.
 */
/**
 * Takes a copy of what is selected -- blocks, sub-systems or both.
 *
 * The clipboard is the application's, not the diagram's: the block tree opens
 * the same menus, and two clipboards that disagreed about what had been copied
 * would be worse than one that is sometimes empty.
 */
function copySelection(names) {
	try {
		const payload = ed.copySelection(state.raw, names);
		// The two answer the same Paste, so asking for one calls the other off.
		clearPendingCut();
		state.clipboard = payload;
		state.clipboardAt = Date.now();
		// And to the other tabs of this origin, so a copy here is a paste in
		// the window beside it. The in-page copy above is the real one: this
		// can decline -- storage switched off, or a copy larger than a share
		// of the quota -- and a copy that is not shared still pastes here.
		const out = shared.put(payload, { model: ed.modelName(state.raw) });
		if (out.ok) state.clipboardAt = out.at;
		const info = clipboardInfo();
		const inside = payload.blocks.filter((b) => b.part >= 0).length;
		// What came along without being asked for: the arrows between the
		// blocks in the copy.
		const asked = new Set(names);
		const extra = payload.blocks.filter((b) => b.part < 0 && !asked.has(b.name)).length;
		const left = payload.stranded?.length ?? 0;
		flash(
			`Copied ${info.what}`
			+ (inside ? `, with the ${inside} block${inside === 1 ? '' : 's'} inside` : '')
			+ (extra > 0
				? `, including the ${extra} connection${extra === 1 ? '' : 's'} between them`
				: '')
			+ (left
				? `. ${left} connection${left === 1 ? '' : 's'} will stay behind: `
					+ (info.whole
						? `${left === 1 ? 'it leaves' : 'they leave'} ${info.what}`
						: `only one end is in the copy`)
				: '')
			+ `. ${menuPress()} the canvas to paste`
			+ (out.ok ? ', here or in another tab' : '')
			+ '.'
			// Only when it was worth sharing and could not be: a browser that
			// holds nothing at all is not a thing to report on every copy.
			+ (!out.ok && shared.available()
				? ` It is ${out.why}, so another tab of this model will not see it.`
				: ''),
			'info',
		);
	} catch (e) {
		flash(e, 'warn');
	}
}
/**
 * Marks what is selected to be moved, and changes nothing yet.
 *
 * Not copy-and-delete. A cut here is a *pending move*: the blocks stay exactly
 * where they are, marked on the diagram, until a Paste says where they should
 * go -- and then they move, rather than a copy appearing and the original
 * being destroyed. Nothing is deleted at any point, so a cut that is never
 * pasted has cost nothing and there is nothing to undo.
 *
 * It lasts until the next edit. Anything that changes the model -- including
 * an undo, and including loading another model -- takes the mark off and
 * leaves the blocks alone, because a move whose source has been edited under
 * it is a move nobody asked for. Navigating is not editing: going into a
 * sub-system to paste there is the whole point.
 */
function cutSelection(names) {
	if (!names?.length) return;
	// A cut and a copy answer the same Paste, so the second one to be asked
	// for is the one that is pending.
	state.clipboard = null;
	state.pendingCut = { names: [...names], system: graph?.currentSystem ?? '' };
	graph?.setPendingCut(state.pendingCut.names);
	const what = names.length === 1 ? names[0] : `${names.length} blocks`;
	flash(`${what} ready to move. ${menuPress()} the place ${names.length === 1 ? 'it' : 'they'} `
		+ 'should go and choose Paste — nothing has changed yet, and any other edit '
		+ 'calls it off.', 'info');
}

/**
 * Takes the mark off, wherever the cut was called off from.
 *
 * Called by every edit. The paste clears it itself before it moves anything,
 * so the move it performs does not cancel the move it is performing.
 */
function clearPendingCut() {
	if (!state.pendingCut) return;
	state.pendingCut = null;
	graph?.setPendingCut(null);
}

function pasteClipboard({ system = null, at = null } = {}) {
	// A cut is pending: this is a move, not a copy, and the blocks that move
	// are the ones that were marked -- not a duplicate of them.
	if (state.pendingCut) {
		const { names } = state.pendingCut;
		// Cleared before the move and not after: the move is an edit, every
		// edit calls a pending cut off, and a paste that cancelled itself
		// halfway would be a paste that half happened.
		clearPendingCut();
		graph?.movePendingCut(names, system ?? '', at);
		return;
	}
	const what = clipboardNow();
	if (!what) { flash('Nothing has been cut or copied yet.', 'warn'); return; }
	try {
		const r = ed.pasteBlocks(state.raw, what.payload, { system, at });
		// Pasted inside a group's area on the diagram, it is in that group.
		if (at && graph) {
			const { systems, own } = landed(r);
			graph.fileAt([...systems, ...own], at, system ?? '');
		}
		arrived('Pasted', r);
		// Where it came from, when it came from somewhere else. A paste that
		// silently produced another tab's blocks would be the wrong kind of
		// surprise, and the model it was taken from is the one fact that makes
		// it obvious what happened.
		if (what.from) {
			flash(`Pasted from ${what.from}, copied in another tab.`, 'info');
		}
	} catch (e) {
		flash(e, 'warn');
	}
}

/**
 * The clipboard as it stands, this tab's and every other tab's together.
 *
 * The last thing copied anywhere is the thing that pastes, which is what a
 * clipboard means -- so the two are compared by when they were taken. This
 * tab's own is preferred on a tie, since that is the copy that is certainly
 * intact: the shared one is a round-trip through JSON and could have been
 * written by a version of this application that is not the one running.
 *
 * @returns {{payload: object, from: string|null}|null} `from` names the model
 *   the copy came out of when it came from another tab, and is null when it is
 *   this tab's own.
 */
function clipboardNow() {
	const mine = state.clipboard
		? { payload: state.clipboard, at: state.clipboardAt, from: null }
		: null;
	const rec = shared.get();
	if (!rec) return mine;
	if (mine && mine.at >= rec.at) return mine;
	return { payload: rec.payload, from: rec.meta?.model || 'another model' };
}

/** The new sub-systems a paste made, and the blocks that are not inside one. */
function landed(r) {
	const systems = r.systems ?? (r.system ? [r.system] : []);
	return { systems, own: r.added.filter((n) => !systems.some((p) => isWithin(n, p))) };
}

function arrived(verb, r) {
	if (!modelChanged()) return;
	// A sub-system is selected as itself rather than by its contents: it is
	// not a block, so nothing in it is the thing that arrived. That brings up
	// the canvas it landed *on*, with the new node on it, which is what you
	// want to see -- a clone beside its original, or a paste in the sub-system
	// you aimed it at. Double-click to go in.
	const { systems, own } = landed(r);
	const picked = [...systems, ...own];
	const head = picked[0] ?? null;
	if (head) {
		setSelection({
			kind: systems.includes(head) ? 'system' : ed.findBlock(state.raw, head)?.kind,
			name: head,
		}, picked);
	}
	flash(pasteReport(verb, r), 'info');
}
function pasteReport(verb, r) {
	const { systems, own } = landed(r);
	const deep = r.added.length - own.length;
	const home = own.length ? (ed.findBlock(state.raw, own[0])?.block.system ?? '') : '';
	const bits = [];
	if (own.length) bits.push(own.length === 1 ? own[0] : `${own.length} blocks`);
	if (systems.length) {
		bits.push(systems.length === 1 ? systems[0] : `${systems.length} sub-systems`);
	}
	const whole = systems.length && !own.length;
	return `${verb} ${bits.join(' and ') || 'nothing'}`
		+ (deep ? `, with the ${deep} block${deep === 1 ? '' : 's'} in `
			+ `${systems.length === 1 ? 'it' : 'them'}` : '')
		+ (own.length && home ? ` into ${home}` : '')
		+ (r.renamed.length === 1
			? `. ${baseName(r.renamed[0][0])} became ${baseName(r.renamed[0][1])}, `
				+ 'that name being taken'
			: r.renamed.length
				? `. ${r.renamed.length} were renamed, those names being taken`
				: '')
		+ (r.stranded?.length
			? `. ${r.stranded.length} connection${r.stranded.length === 1 ? '' : 's'} `
				+ 'stayed behind: '
				+ (whole
					? `${r.stranded.length === 1 ? 'it leaves' : 'they leave'} the sub-system`
					: 'only one end was selected')
			: '')
		+ (r.dropped?.length
			? `. Dropped the index list${r.dropped.length === 1 ? '' : 's'} `
				+ `${r.dropped.join(', ')}, which this model does not have`
			: '')
		+ (r.narrowed ?? []).map((n) => `. ${n.list} came with ${n.kept} of its ${n.was} indices`).join('')
		+ (r.shadowed?.length
			? `. ${r.shadowed[0].block} reads '${r.shadowed[0].reference}', which in `
				+ `${r.shadowed[0].where} means a different block`
				+ (r.shadowed.length > 1 ? ` (${r.shadowed.length - 1} more)` : '')
				+ ' — check it'
			: '')
		+ (r.lostEntries
			? `${r.dropped?.length ? ', and' : '. Dropped'} ${r.lostEntries} `
				+ `per-index value${r.lostEntries === 1 ? '' : 's'} keyed on `
				+ 'an index it does not have'
			: '')
		+ '.';
}

/**
 * What the clipboard holds, for the menu items that offer to paste it.
 *
 * `whole` is the one case worth wording differently: a single sub-system, on
 * its own, whose copy is everything inside it.
 */
function clipboardInfo() {
	// The clipboard as it stands, not this tab's alone: the Paste item asks
	// this whether there is anything to paste, and a copy taken in the window
	// beside this one is something to paste.
	const now = clipboardNow();
	const c = now?.payload;
	if (!c || (!c.blocks?.length && !c.parts?.length)) return null;
	const parts = c.parts ?? [];
	const loose = (c.blocks ?? []).filter((b) => b.part < 0);
	const bits = [];
	if (loose.length) {
		bits.push(loose.length === 1 ? loose[0].block.name : `${loose.length} blocks`);
	}
	if (parts.length) {
		bits.push(parts.length === 1 ? parts[0].name : `${parts.length} sub-systems`);
	}
	return {
		count: c.blocks?.length ?? 0,
		what: bits.join(' and '),
		system: c.system,
		whole: parts.length === 1 && !loose.length,
		// Which tab it came from, for a menu that can say so.
		from: now.from,
	};
}

/**
 * The diagram's context menu, opened from the tree or the Information view.
 *
 * There is one menu for a block, and it lives with the diagram because that is
 * where most of what it offers acts -- connecting two compartments, moving an
 * end, opening a sub-system. The other views ask for it rather than growing a
 * smaller one of their own, so that what a right-click does to a block does
 * not depend on which panel the block was found in.
 */
/**
 * Shows a group on the diagram: the canvas it is on, centred on it. From the
 * tree and the Information view, which are beside tabs that may not be the
 * diagram; a frame after the tab is in front, as `Centre on the canvas` does.
 */
function showGroup(id) {
	if (!graph || !ed.groupIndex(state.raw).has(id)) return;
	selectTab('build');
	requestAnimationFrame(() => {
		graph.setSystem(ed.groupSystem(id));
		graph.centreOn([id]);
	});
}

function blockMenu(name, ev) {
	if (!graph) return;
	if (!graph.openMenuFor(name, ev.clientX, ev.clientY)) {
		flash(`${name} no longer exists.`, 'warn');
	}
}

/**
 * Puts the blocks a menu is about onto the chart.
 *
 * A block is not a series: an indexed one is a series per index combination,
 * and `Dose` on a four-nuclide model is four lines. So this is by block rather
 * than by line -- which is the point of it, since the line picker above the
 * chart lists every series in the model and is a poor way to reach the one
 * block you happen to be looking at in the tree.
 *
 * A sub-system stands for everything inside it, at any depth, which is what
 * right-clicking one and asking for the chart has to mean.
 *
 * @param {string[]} names  blocks or sub-systems, qualified
 * @param {'add'|'only'} mode  beside what is there, or instead of it
 */
function chartBlocks(names, mode) {
	const r = shownRun();
	if (!r) { flash('Run the model first.', 'warn'); return; }
	// The empty path is the model itself, and `isWithin(anything, '')` is true
	// -- so an empty name here would quietly mean "every series in the model".
	// The menu does not offer these on the tree's root row for that reason;
	// this is the other half of it, since one silent `''` would be a chart of
	// the whole model where a block was asked for.
	const paths = names.filter(Boolean);
	const want = new Set(paths);
	const hits = [];
	r.outputs.forEach((o, i) => {
		const block = o.block ?? '';
		if (want.has(block) || paths.some((p) => isWithin(block, p))) hits.push(i);
	});
	if (!hits.length) {
		// Ecolego's stored run holds what was chosen to be saved, which is
		// seldom every block.
		const stored = r !== state.results;
		flash(names.length === 1
			? (stored ? `${names[0]} is not among the series saved with the stored run.`
				: `${names[0]} has no series — a disabled block produces none.`)
			: (stored ? 'None of these is among the series saved with the stored run.'
				: 'None of these produced a series.'), 'warn');
		return;
	}
	const before = mode === 'add' ? state.selected : [];
	// Order kept: what was already there stays where it was, and the new ones
	// follow, so adding to a chart does not restyle the lines already on it.
	const merged = [...before];
	for (const i of hits) if (!merged.includes(i)) merged.push(i);
	const room = merged.slice(0, MOST_CHARTED);
	state.selected = room;
	pickChanged();
	const added = room.filter((i) => !before.includes(i)).length;
	const over = merged.length - room.length;
	const where = state.tab === 'table' ? 'table' : 'chart';
	flash(`${mode === 'add' ? 'Added' : 'Showing'} ${added} series`
		+ (mode === 'add' && before.length ? `, ${room.length} in the ${where}` : '')
		+ '.'
		+ (over
			? ` ${over} more would not fit: at most ${MOST_CHARTED.toLocaleString()} can be picked.`
			: ''), over ? 'warn' : 'info');
}

/**
 * Everything a block can be given, in a dialog.
 *
 * The rail shows what a block *is* -- its name and the equation or value that
 * defines it. Its unit, its dimensions, a value per index, its colour and
 * shape and comment are all real and all editable, and all of them at once in
 * a narrow column is why this exists.
 *
 * `unread` is what was typed in an earlier window about the block and is no table
 * yet, to be there again: see `sayUnread`.
 */
function openBlockSettings(name, unread = null) {
	if (!name || !ed.findBlock(state.raw, name)) return;
	// One window per block: asked again for a block whose window is open, it
	// comes to the front instead of opening a second copy of itself.
	const open = settingsWindows.get(name);
	if (open) {
		if (unread) { for (const [key, typed] of unread) open.unread.set(key, typed); open.handle.refresh(); }
		open.handle.focus();
		state.settingsFor = name;
		return;
	}
	// Which block this window is about. Its own, since several can be open.
	const win = { name, handle: null, id: ++settingsWindowCount, unread: new Map(unread ?? []) };
	const still = whileOpen();
	settingsWindows.set(name, win);
	state.settingsFor = name;
	// And the block itself, by which it is found again under another name:
	// what gives it one may be the Name box in here, a move or a new name for
	// its sub-system on the page beside, or a step back over any of them.
	const about = () => {
		const now = win.block ? ed.nameNow(win.model, state.raw, win.block) : null;
		if (now && now !== win.name) {
			if (settingsWindows.get(win.name) === win) settingsWindows.delete(win.name);
			if (state.settingsFor === win.name) state.settingsFor = now;
			win.name = now;
			settingsWindows.set(now, win);
		}
		const found = ed.findBlock(state.raw, win.name);
		Object.assign(win, { model: state.raw, block: found?.block, kind: found?.kind ?? win.kind });
		return found;
	};
	win.handle = openModal({
		// What this kind of block is and what its window holds: see
		// ./blockinfo.js. Read when the (i) is pressed, from whichever block
		// the window is about by then. Keyed by the window, since two windows
		// can be about two kinds of block.
		info: {
			key: `dialog:block:${win.id}`,
			topic: () => blockTopic(about()?.kind ?? win.kind),
		},
		// A window, not a dialog: the page stays usable behind it, so a
		// second block's settings can be opened beside the first -- which is
		// how a value is read off one block and typed into another.
		floating: true,
		// The name it answers to in an equation, and -- when it has one --
		// what it is shown as, in brackets after it. The two are different
		// strings on purpose: `Water` is what the model is written in and
		// `H₂O` is what the diagram says, and a dialog titled only with the
		// second would be a dialog you could not find the block from.
		title: () => {
			const found = about();
			if (!found || !ed.hasSymbol(found.block)) return win.name;
			return [win.name, ' (', ...symbolNodes(found.block.symbol), ')'];
		},
		subtitle: () => {
			const found = about();
			if (!found) return '';
			const dims = ed.effectiveDims(state.raw, found.block);
			return ed.kindName(found.kind)
				+ (dims.length ? ` \u00b7 indexed by ${dims.join(' \u00d7 ')}` : '');
		},
		build: (body) => {
			const found = about();
			if (!found) {
				body.append(el('p', { className: 'hint' }, 'That block no longer exists.'));
				return;
			}
			renderInspector(body, state.raw, { kind: found.kind, name: win.name }, {
				atStart: startValueFor,
				onChange: (opts) => { state.settingsFor = win.name; modelChanged(opts); },
				onSelect: (sel) => {
					// Deleting it from inside the window closes that.
					if (!sel?.name) { win.handle?.close(); setSelection(null); return; }
					state.settingsFor = sel.name;
					setSelection(sel);
				},
				onStatus: flash,
				// Which lists a block is indexed by is a property of the block;
				// what the lists are is not, so that edit happens on its own
				// tab, and the window gets out of the way.
				onOpenIndexList: (list) => { win.handle?.close(); openIndexLists(list); },
			}, { unread: win.unread });
			// What is wrong with it, first: see fillSettingsProblems. Put in
			// after the inspector, which clears the body it is given.
			const faults = el('div', { className: 'settings-problems', role: 'alert' });
			faults.dataset.block = win.name;
			body.prepend(faults);
			fillSettingsProblems();
		},
		onClose: () => {
			if (settingsWindows.get(win.name) === win) settingsWindows.delete(win.name);
			if (state.settingsFor === win.name) state.settingsFor = [...settingsWindows.keys()].pop() ?? null;
			if (still()) sayUnread(win);
		},
	});
	// The window with the keyboard in it is the one an edit is named after in
	// the undo history: see `modelChanged`.
	win.handle.dialog.addEventListener('focusin', () => { state.settingsFor = win.name; });
}

/**
 * Points typed so that they are no table are in the window's box and nowhere else, and go
 * with it: that is said as it closes, after what is wrong with them, with a way back to
 * them. Not of a box that has gone before the window, nor of a block that has.
 */
function sayUnread(win) {
	const name = () => (win.block ? ed.nameNow(win.model, state.raw, win.block) : null);
	const boxes = [...win.handle.dialog.querySelectorAll('textarea.lk-text')];
	const [key, left] = [...win.unread].find(([, { text }]) => boxes.some((box) => box.value === text)) ?? [];
	if (!left || !name()) return;
	const at = key.startsWith('{') ? ` at ${Object.values(JSON.parse(key)).join(' \u00b7 ')}` : '';
	flash(`${parsePointsText(left.text).error} What was typed for the points of '${name()}'${at} is not in the model.`, 'warn',
		{ label: 'Back to it', run: () => {
			openBlockSettings(name(), win.unread);
			const { dialog } = settingsWindows.get(name())?.handle ?? {};
			[...(dialog?.querySelectorAll('textarea.lk-text') ?? [])].find((box) => box.value === left.text)?.focus();
		} });
}

/**
 * The block settings windows that are open, by the block each is about. See
 * `openBlockSettings`.
 */
const settingsWindows = new Map();
let settingsWindowCount = 0;

/**
 * Copy format: how a block looks, kept for Paste format -- its colour and
 * shape, or a connection's colour, weight and line style. The look only: the
 * block clipboard is left alone, so a copy waiting to be pasted survives it.
 * Kept across models, since a look belongs to no model in particular.
 */
function copyFormat(name) {
	const format = ed.formatOf(state.raw, name);
	if (!format) { flash(`${ed.baseName(name)} has no look of its own to copy.`, 'warn'); return; }
	state.formatClip = format;
	// A sub-system's look is its colour alone: see `formatOf`.
	const what = format.kind !== 'node' ? 'colour, weight and line style'
		: format.shape ? 'colour and shape' : 'colour';
	flash(`${ed.baseName(name)}\u2019s ${what} `
		+ 'copied. Paste format — on a block\u2019s menu, or \u2325\u2318V — puts it on the blocks selected.', 'info');
}

/** Paste format: the copied look onto blocks, one step to undo. */
function pasteFormat(names) {
	const format = state.formatClip;
	if (!format) { flash('Nothing copied yet: Copy format on a block first.', 'warn'); return; }
	let changed;
	try {
		changed = ed.applyFormat(state.raw, names, format);
	} catch (e) {
		flash(e, 'warn');
		return;
	}
	if (!changed.length) { flash(`They already look like ${ed.baseName(format.from)}.`, 'info'); return; }
	// How a block is drawn changes no number. It does change the transfer
	// grid, which paints a block's tile, a sub-system's and a line's cell in
	// their colours.
	modelChanged({ layoutOnly: true, grid: true });
	flash(`${changed.length === 1 ? ed.baseName(changed[0]) : `${changed.length} blocks`} now `
		+ `${changed.length === 1 ? 'looks' : 'look'} like ${ed.baseName(format.from)}.`, 'info');
}

/** Matches are marked on the diagram too, and the rest recede. */
function applySearchToGraph() {
	if (!graph) return;
	const filter = treeFilter();
	const filtering = !!filter.query.trim() || filter.kinds.size > 0 || !!filter.only;
	graph.setSearch(filtering
		? new Set(ed.searchBlocks(state.raw, filter).map((b) => b.name))
		: null);
}

/** Shows the Index lists tab, on a particular list when one is named. */
function openIndexLists(name = null) {
	if (name) selectIndexList(name);
	selectTab('indexlists');
}

function renderIndexListsView() {
	renderIndexLists($('#panel-indexlists'), state.raw, {
		onChange: modelChanged,
		onStatus: flash,
		// What the pane is for, behind an (i) at the end of its heading.
		info: () => infoButton('panel:indexlists', () => panelTopic('indexlists')),
		// Imported on the click, not at boot: the ICRP 107 table is 117 KB of
		// nuclide data, and a session that never opens this dialog should not
		// pay for it.
		onBrowseNuclides: async () => {
			try {
				const { openNuclidePicker } = await import('./nuclidepicker.js');
				openNuclidePicker(state.raw, { onChange: modelChanged, onStatus: flash });
			} catch (e) {
				flash(`Could not load the nuclide database: ${whyOf(e, String(e))}`, 'warn');
			}
		},
	});
}

/** The table of every number in the model: see ./inputstable.js. */
function renderInputsView() {
	renderInputs($('#panel-inputs'), state.raw, {
		onChange: (label) => modelChanged({ label }),
		onStatus: flash,
		onOpenSettings: openBlockSettings,
		onCopy: copyText,
		// A locked block is put back after an edit (`restoreLocked`). A box that
		// takes what is typed and then says something else is worse than one
		// that does not take it.
		held: (name) => (state.locked.has(name) ? 'The block is locked. Unlock it in its settings to edit it' : null),
		info: () => infoButton('panel:inputs', () => panelTopic('inputs')),
	});
}

/**
 * The from/to grid, built when it is going to be looked at.
 *
 * It is (compartments + paths + 1) squared: two hundred compartments is forty
 * thousand cells. It was rebuilt on every edit and on every change of
 * selection -- `setSelection` calls this, so every click anywhere in the
 * application did it -- whether or not its tab was the one in front. What is
 * remembered is which model revision the grid on screen was built from; a
 * selection that moves within the same revision moves the highlight instead.
 */
let matrixStale = true;
let matrixBuilt = { model: null, rev: -1, grid: -1 };
/** What run the grid was last drawn for, if any: see `paintMatrixHoldings`. */
let matrixPainted = { on: false, holdings: null };
/**
 * Edits that change what the grid draws and no number: a block put in a group
 * or taken out of one, a group made, renamed or taken away. They leave the
 * revision where it was, so they say so (`grid` in `modelChanged`'s options)
 * and are counted here -- rather than every layout edit, which would draw a
 * grid of forty thousand cells again for each letter typed in the model's
 * description.
 */
let gridEdits = 0;

function renderMatrixView() {
	if (state.tab !== 'matrix') { matrixStale = true; return; }
	if (!matrixStale && matrixBuilt.model === state.raw && matrixBuilt.rev === state.rev
		&& matrixBuilt.grid === gridEdits) {
		markSelection($('#panel-matrix'), state.selection);
		return;
	}
	drawMatrix();
}

function drawMatrix() {
	// Before any model has been loaded there is nothing to draw and nothing to
	// record: `selectTab` runs during boot -- `?tab=matrix` opens straight on
	// this one -- and the model arrives a fetch later. Leaving `matrixStale`
	// set is the point of returning rather than rendering an empty grid: the
	// render that follows the load is the one that builds it.
	if (!state.raw) return;
	matrixStale = false;
	matrixBuilt = { model: state.raw, rev: state.rev, grid: gridEdits };
	keepKeyboard($('#panel-matrix'));
	renderMatrix($('#panel-matrix'), state.raw, state.selection, {
		onChange: modelChanged,
		onSelect: setSelection,
		onStatus: flash,
		onOpenSettings: openBlockSettings,
		// Folding a sub-system or a group changes nothing about the model, so
		// it does not go through `modelChanged`: the grid is redrawn and that
		// is all. Folding one folds what is inside it too -- reopening it to
		// find its insides still spread out is not what closing and opening
		// something means -- and opening one opens the way to it, so that one
		// reached from a fold several deep does not vanish behind a closed
		// container. See `toggleOnMatrix`.
		onToggleSystem: (path) => {
			ed.toggleOnMatrix(state.raw, state.matrixOpen, path);
			drawMatrix();
		},
		// The menu's two that fold the lot, or open it, at once.
		onFoldAll: (open) => {
			state.matrixOpen.clear();
			if (open) {
				for (const p of [...ed.systems(state.raw), ...ed.groups(state.raw)]) state.matrixOpen.add(p);
			}
			drawMatrix();
		},
		// A block made inside a sub-system from the menu: unfolded to where it
		// went, without a redraw of its own -- the edit that follows is one.
		onUnfoldTo: (path) => ed.openOnMatrix(state.raw, state.matrixOpen, path),
		// A block or a sub-system moved along the diagonal, or the model's own
		// order put back. Where things sit on the grid is the model's layout,
		// as where they sit on the diagram is: saved with it and a step to
		// undo, and moving no number, so nothing runs again. An edit of the
		// layout leaves the grid as it was drawn, so it is drawn here.
		onArrange: (label) => {
			modelChanged({ layoutOnly: true, label });
			drawMatrix();
		},
		// A block on the grid is the block on the diagram, and its right-click
		// is the diagram's menu -- see `blockMenu`, which the tree and the
		// Information view open. As items, so the grid can add its own.
		blockMenu: (name, adds) => graph?.menuAbout(name, { elsewhere: true, adds }) ?? null,
		pasteItem: (system) => graph?.pasteItem(system) ?? null,
		// The run on the grid: the page's switch, the diagram's too.
		onShowRun: () => showHoldings(),
	}, { open: state.matrixOpen, strip: matrixStrip?.el ?? null, runShown: holdings.on });
	// Painted by the run on show as it is drawn, where one is.
	const shown = holdingsShown();
	matrixPainted = { on: !!shown, holdings: shown?.holdings ?? null };
	matrixStrip?.sync(shown ? { ...shown, legend: paintHoldings($('#panel-matrix'), shown) } : null);
}

// --- sidebar ------------------------------------------------------------------

/**
 * Which sections of the left panel start open.
 *
 * Open by default are the ones you come back to while iterating on a model.
 * Closed are the ones set up once and visible elsewhere anyway: the name and
 * description are in the header, and a block's dimensions show on the block.
 */
const SECTION_OPEN = {
	model: false,
	// Closed: the settings are read once and changed rarely, and the panel
	// they share is the tree's as well -- open by default they took the top
	// two fifths of it before the model had been looked at.
	simulation: false,
};

/**
 * One collapsible section of the top of the left panel.
 *
 * Two of them -- the model's name and the simulation settings -- which share
 * the panel with the tree and the reading view below. Folding one gives its
 * height to the tree, which is the point of their being foldable now that the
 * three are in one column.
 *
 * Open state lives in `state`, not in the DOM: every edit re-renders this part
 * of the panel, so anything held only in the markup would be lost on the next
 * keystroke.
 */
function section(id, title, badge, badgeTitle = '', defaultOpen = null, info = null) {
	return part({
		id,
		title,
		badge,
		badgeTitle,
		info,
		open: sectionOpen(id, defaultOpen),
		// Re-rendered on opening, because a section that is closed does not
		// build its rows at all -- a model with a thousand transfers would pay
		// for them on every keystroke whether or not anyone could see them.
		// Opening one therefore has to go and get them.
		onToggle: (open) => {
			state.sbSections[id] = open;
			if (open) renderSidebar();
		},
	});
}

/** What the user last chose for a section, or what it should start as. */
function sectionOpen(id, defaultOpen = null) {
	return state.sbSections[id] ?? defaultOpen ?? SECTION_OPEN[id] ?? true;
}

/** Opens a section and re-renders, so a field inside it can be reached. */
function openSection(id) {
	if (state.sbSections[id] === true) return;
	state.sbSections[id] = true;
	renderSidebar();
}

/**
 * When the model was made and last saved, as the file records it: a line
 * under the author, read-only, since both are stamped by Save itself.
 */
function modelDatesLine(raw) {
	const created = ed.readStamp(raw.created);
	const saved = ed.readStamp(raw.saved);
	const day = (d) => d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
	const time = (d) => d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
	const parts = [];
	if (created) parts.push(`Created ${day(created)}`);
	if (saved) {
		// The day once when both are the same day: "saved 14:03" reads better
		// than the date twice.
		const sameDay = created && day(created) === day(saved);
		parts.push(`${parts.length ? 'saved' : 'Saved'} ${sameDay ? '' : `${day(saved)}, `}${time(saved)}`);
	}
	const text = parts.length ? parts.join(' · ') : 'Not saved yet — Save records when it was made and saved.';
	return el('p', {
		className: 'hint model-dates',
		title: [
			created ? `Created ${created.toLocaleString()}` : 'No date of making recorded',
			saved ? `Last saved ${saved.toLocaleString()}` : 'Not saved yet',
			'Both are in the file as created and saved, and Save writes them.',
		].join('\n'),
	}, text);
}

/**
 * The model's own name and description.
 *
 * They were previously editable only by hand in the JSON tab, which is an odd
 * place for the two most visible fields in the application. Both are committed
 * on `change` -- blur or Enter -- rather than on every keystroke, so a re-render
 * cannot pull the caret out from under the typist.
 */
function renderModelGroup(raw) {
	// Folded, the heading names the data file the model keeps its lists of
	// values in, where it keeps them in one: a model that needs a file is not
	// to look like one that does not.
	// The lists counted once: the panel is drawn again on every edit, and a
	// model of thousands of blocks would walk them for each line.
	const links = linksOf(raw).length;
	const held = links > 0 && namesFile(raw, state.dataFile);
	const badge = dataFileBadge(raw, links, held);
	const group = section('model', 'Model', badge?.text, badge?.title ?? '', null,
		infoButton('panel:model', () => panelTopic('model')));
	if (badge?.missing) group.querySelector('.panel-section-badge')?.classList.add('is-missing');

	const name = el('input', {
		type: 'text', id: 'model-name', className: 'stack-input',
		value: raw.name ?? '', placeholder: ed.UNTITLED, spellcheck: false,
	});
	name.addEventListener('change', () => {
		ed.setModelName(raw, name.value);
		// The name changes nothing about the numbers, so this must not mark
		// the model as needing a re-run.
		modelChanged({ layoutOnly: true });
	});
	name.addEventListener('keydown', (ev) => enterTakes(ev, name));

	const desc = el('textarea', {
		id: 'model-description', className: 'stack-input model-desc',
		value: raw.description ?? '', rows: 3, spellcheck: false,
		placeholder: 'What this model is, and where it came from',
	});
	desc.addEventListener('change', () => {
		ed.setModelDescription(raw, desc.value);
		modelChanged({ layoutOnly: true });
	});

	const author = el('input', {
		type: 'text', id: 'model-author', className: 'stack-input',
		value: ed.modelAuthor(raw), spellcheck: false,
		placeholder: 'Who wrote it — a name, a team, an organisation',
	});
	author.addEventListener('change', () => {
		ed.setModelAuthor(raw, author.value);
		modelChanged({ layoutOnly: true });
	});
	author.addEventListener('keydown', (ev) => enterTakes(ev, author));

	group.append(
		el('div', { className: 'field-stack' },
			el('label', { htmlFor: 'model-name' }, 'Name'), name),
		el('div', { className: 'field-stack' },
			el('label', { htmlFor: 'model-description' }, 'Description'), desc),
		el('div', { className: 'field-stack' },
			el('label', { htmlFor: 'model-author' }, 'Author'), author),
		modelDatesLine(raw),
	);
	const dataRow = dataFileRow(raw, links, held);
	if (dataRow) group.append(dataRow);

	// --- review -----------------------------------------------------------
	// A switch and a tally. Off by default and off in every model that has not
	// asked for it: a review is a process somebody decides to run.
	{
		const on = qa.enabled(raw);
		const box = el('input', { type: 'checkbox', id: 'qa-on', checked: on });
		box.addEventListener('change', () => {
			qa.setEnabled(raw, box.checked);
			// Records are kept either way, as AMBER's are: switching this off
			// is hiding the feature, not discarding somebody's review.
			modelChanged({ layoutOnly: true });
		});
		group.append(el('div', { className: 'field' },
			el('label', { htmlFor: 'qa-on', title: 'Record which definitions have been '
				+ 'reviewed and approved, and notice when an approval lapses because '
				+ 'the block — or something it is worked out from — has changed since.' },
			'Track review'), box));

		if (on) {
			const n = qa.summary(raw);
			const behind = n.stale + n.review;
			const line = el('button', {
				type: 'button',
				className: `qa-tally${behind ? ' is-behind' : ''}`,
				title: 'Show the blocks a review has not signed off',
			},
			`${n.approved.toLocaleString()} approved`,
			behind ? `, ${behind.toLocaleString()} to review` : '',
			n.none ? `, ${n.none.toLocaleString()} not looked at` : '',
			n.locked ? ` · ${n.locked} locked` : '');
			line.addEventListener('click', () => {
				const found = Q.runQuery(raw, 'notApproved', { qa: qa.statuses(raw) });
				state.search.only = found;
				state.search.onlyLabel = 'That are not approved';
				state.search.names.clear();
				state.search.query = '';
				renderRail();
				renderSearch();
			});
			group.append(el('div', { className: 'field' }, el('label', {}, ''), line));
		}
	}

	// --- versions ---------------------------------------------------------
	// What changed: against the file as it was opened, or against another
	// file. GoldSim keeps versions inside the file and prints the difference
	// between any two; the report is the useful half of that, and the two
	// files a reviewer actually has are these.
	{
		const cmp = el('button', {
			type: 'button', className: 'ghost sb-action sb-compare', 'aria-haspopup': 'menu',
		}, 'Compare with \u25be');
		cmp.title = 'A version report: every block, list, nuclide and setting that differs '
			+ 'between this model and another version of it.';
		cmp.addEventListener('click', (ev) => {
			const at = ev.currentTarget.getBoundingClientRect();
			const opened = state.opened?.text;
			openMenu({
				x: at.left, y: at.bottom, title: 'compare',
				items: [
					{ label: 'The model as it was opened', disabled: !opened,
						title: opened ? `What has changed since ${state.opened.label} was opened.`
							: 'Nothing has been opened yet.',
						onPick: () => compareWithOpened() },
					{ label: 'Another file\u2026',
						title: 'Pick a model file — .json, .zip, .eco or .eas — and see how this '
							+ 'model differs from it.',
						onPick: () => compareWithFile() },
				],
			});
		});
		group.append(el('div', { className: 'field' }, el('label', {}, ''), cmp));
	}
	return group;
}

/**
 * What an empty box of a solver setting shows, greyed: `auto: 1e6`, `auto:
 * none`, `auto: estimated`. The number where there is one; a word where the
 * solver works it out during the run.
 */
function autoPlaceholder(d) {
	if (d.value === Infinity) return 'auto: no limit';
	if (typeof d.value === 'number') return `auto: ${fmtSetting(d.value)}`;
	if (d.value == null) return d.short ? `auto: ${d.short}` : 'auto';
	return `auto: ${d.value}`;
}

function renderSidebar() {
	const raw = state.raw;
	// `#sb-top`, not `#sidebar`: the tree and the Information card are the
	// sidebar's other children, and an edit does not rebuild them.
	const sb = $('#sb-top');
	// Every control in it is made anew by an edit, and one of them has just made
	// it: it has the keyboard again when they are, and the caret where it was.
	const had = focusKey(sb, document.activeElement);
	sb.replaceChildren();

	sb.append(frameOf(renderModelGroup(raw)));

	const sim = raw.simulation ?? {};
	// The two facts worth seeing without opening it: how long the run is, and
	// what solves it.
	const group = section('simulation', 'Simulation',
		`${fmtTime(sim.start_time)}–${fmtTime(sim.end_time)} ${sim.time_unit ?? 'year'}`
		+ ` \u00b7 ${solverLabel(sim.solver ?? DEFAULT_SOLVER)}`,
		'', null, infoButton('panel:simulation', () => panelTopic('simulation')));

	// Which settings the scan is currently objecting to, so the field that is
	// wrong is the field that is marked -- the same signal a broken equation
	// gets in the panel below.
	marksShown = settingMarks();
	const simProblem = new Map(JSON.parse(marksShown));

	// The (i) beside each row, and what it opens: see ./infopanel.js and
	// ./siminfo.js. Instead of the tooltips these rows had -- the panel says
	// what a tooltip could, and the defaults it could not. Worked out when the
	// panel is drawn, so what it says is the model as it stands then.
	const simCtx = () => ({
		sim: state.raw?.simulation ?? {},
		solver: state.raw?.simulation?.solver ?? DEFAULT_SOLVER,
		solverLabel,
		scenarios: ed.scenarioNames(state.raw),
		scenario: ed.activeScenario(state.raw),
		series: ed.outputSeries(state.raw).map((spec) => ed.describeSeries(
			spec, Number(state.raw.simulation?.start_time ?? 0), Number(state.raw.simulation?.end_time ?? 0),
		)),
	});
	const info = (key) => infoButton(`sim:${key}`, () => simTopic(key, simCtx()));
	// A row: its name, its control, and its (i) after the control, in a column
	// of its own down the right-hand edge of the panel -- the same column the
	// section headings keep theirs in, so every (i) is in one line.
	const infoRow = (cls, label, control, key) => el('div', { className: `${cls} has-info` },
		label, control, info(key));

	// `none` is a number that says what an empty box does, which a file may
	// hold and the box shows as empty.
	const numField = (key, unit, { placeholder = '', none = null } = {}) => {
		const label = SIM_LABELS[key] ?? key;
		const wrong = simProblem.get(key);
		const input = el('input', {
			type: 'text', value: sim[key] === none ? '' : String(sim[key] ?? ''), spellcheck: false,
			// What an empty box comes to, greyed in it: the question an
			// empty box asks.
			placeholder,
			...(wrong ? { title: wrong } : {}),
		});
		if (wrong) input.classList.add('is-invalid');
		// Which setting it is, to the search box and to who marks a setting that is wrong.
		input.dataset.sim = key;
		input.addEventListener('change', () => {
			// A decimal comma is a decimal point here too, and an emptied box
			// is nought, which for the solver's own settings is its default.
			const v = input.value.trim() ? readNumber(input.value) : 0;
			// A number is written even when it is not a usable one -- a zero
			// tolerance, an end time before the start -- because the field
			// then shows what was typed, marked, with the reason in the strip
			// above. Reverting it silently is how a mistake becomes a mystery.
			// Something that is not a number at all is not an edit at all.
			if (v == null || (none != null && v < none)) {
				flash(`'${input.value}' — ${label.toLowerCase()} has to be a number`
					+ `${v == null ? '' : `, ${none} or more`}`, 'warn');
				input.value = String(raw.simulation?.[key] ?? '');
				return;
			}
			const { [key]: _, ...rest } = raw.simulation ?? {};
			raw.simulation = v === none ? rest : { ...raw.simulation, [key]: v };
			modelChanged({ solveOnly: SOLVE_ONLY_SETTINGS.has(key) });
		});
		return infoRow('field', el('label', {}, label, unit ? el('span', { className: 'unit' }, ` ${unit}`) : ''),
			input, key);
	};

	/**
	 * A switch, for a setting that is on or off.
	 *
	 * The only one so far is the floor over every compartment, and it earns a
	 * row here rather than a per-block edit because it is a question about the
	 * run -- *is this model allowed to go negative at all* -- which is usually
	 * asked while looking at a result that has gone flat.
	 */
	// `on` is what an absent key means. `non_negative` is a master switch that
	// is on unless a model turns it off, so absent is on; the opt-in ones are
	// off unless a model asks, and `sim[key] !== false` read those as ticked
	// while the run had them off -- a switch that lied about the setting it
	// controls, for as long as the mass-balance audit has existed.
	const boolField = (key, { on = true, disabled = '' } = {}) => {
		const label = SIM_LABELS[key] ?? key;
		const checked = on ? sim[key] !== false : sim[key] === true;
		const box = el('input', {
			type: 'checkbox', checked, disabled: !!disabled,
			...(disabled ? { title: disabled } : {}),
		});
		box.dataset.sim = key;
		box.addEventListener('change', () => {
			raw.simulation = { ...raw.simulation, [key]: box.checked };
			modelChanged({ solveOnly: SOLVE_ONLY_SETTINGS.has(key) });
		});
		// `is-wide` gives the label its natural width instead of the 90px name
		// column: a switch needs 13px of value column, and `Cannot go negative`
		// does not fit in what is left. It reads as a phrase with a box after
		// it, which is what it is.
		return infoRow('field is-wide', el('label', {}, label), box, key);
	};

	// The list itself: what the model says, whatever that is, and marked where
	// a run would refuse it. What the file leaves out is the first of the
	// list, which in each of them is what a run takes for it.
	const simSelect = (key, options) => {
		const sel = el('select', {}, choiceList(options, sim[key] === undefined ? options[0][0] : sim[key]));
		const wrong = simProblem.get(key);
		if (wrong) { sel.classList.add('is-invalid'); sel.title = wrong; }
		// As for a box (`numField`).
		sel.dataset.sim = key;
		return sel;
	};

	const selField = (key, options) => {
		const sel = simSelect(key, options);
		sel.addEventListener('change', () => {
			raw.simulation = { ...raw.simulation, [key]: sel.value };
			modelChanged({ solveOnly: SOLVE_ONLY_SETTINGS.has(key) });
		});
		return infoRow('field', el('label', {}, SIM_LABELS[key] ?? key), sel, key);
	};

	/**
	 * How the output times are chosen.
	 *
	 * Its own function rather than a `selField` because two of the four
	 * choices are not spacings at all: one hands the question to the solver,
	 * and one opens an editor. Changing it goes through the domain, which
	 * seeds a series list from whatever shorthand was in force so that moving
	 * to `series` starts from the grid the model already had.
	 */
	const spacingField = () => {
		// What each of them is for is behind the (i): see ./siminfo.js.
		const sel = simSelect('spacing', [
			['log', 'Logarithmic'], ['linear', 'Linear'], ['series', 'Several series…'],
			['solver', 'The solver’s own points'], ['both', 'Series and the solver’s points'],
		]);
		sel.addEventListener('change', () => {
			try {
				ed.setSpacing(raw, sel.value);
				modelChanged();
				// Straight into the editor: choosing a list of series is
				// asking to edit them, and the seeded one is not the answer.
				if (sel.value === 'series' || sel.value === 'both') openSavedTimes();
			} catch (e) { flash(e, 'warn'); }
		});
		return infoRow('field', el('label', {}, SIM_LABELS.spacing), sel, 'spacing');
	};

	/**
	 * What the series come to, and the way in to editing them.
	 *
	 * The value *is* the button: a label narrow enough for this column cannot
	 * also carry a link, and what anyone wants from this row is either the
	 * count or the editor.
	 */
	const savedTimesField = () => {
		const times = ed.outputTimes(raw);
		const series = ed.outputSeries(raw);
		// A series with every time outside the run saves nothing. Not refused
		// -- the solver never reaches those times -- but said, here and in
		// the editor, so it is not mistaken for one that is working.
		const outside = new Set(ed.outsideSeries(raw));
		const button = el('button', {
			type: 'button',
			className: `sb-summary${outside.size ? ' is-warned' : ''}`,
		}, `${times.length} time${times.length === 1 ? '' : 's'}, ${series.length} series`
			+ (sim.spacing === 'both' ? ' + steps' : '')
			+ (outside.size ? ` \u2014 ${outside.size} outside the run` : ''));
		button.addEventListener('click', openSavedTimes);
		return infoRow('field', el('label', {}, 'Saved times'), button, 'saved_times');
	};

	/** The numbers read off the finished curves: how many, and the way in to them. */
	const peaksField = () => {
		const n = peaksOf(raw).length;
		const wrong = state.warnings?.some((w) => w.goto === 'peaks');
		const button = el('button', {
			type: 'button', className: `sb-summary${wrong ? ' is-warned' : ''}`,
		}, n ? `${n.toLocaleString()} asked for` : 'none');
		button.addEventListener('click', () => openPeaks());
		return infoRow('field', el('label', {}, 'Peaks and totals'), button, 'peaks');
	};

	/**
	 * The times the solver restarts at, by number or by name -- and, under the
	 * box, the ones the equations switch at that it has not been told of. An
	 * undeclared corner can be stepped over whole, and the box alone would ask
	 * whoever is looking at it to know that and to go and find them. See
	 * ../domain/corners.js.
	 */
	const switchTimesField = () => {
		const input = el('input', {
			type: 'text', value: switchTimesText(raw), spellcheck: false, placeholder: 'none',
		});
		input.dataset.sim = 'switch_times';
		input.addEventListener('change', () => {
			setSwitchTimes(raw, readNamesOrNumbers(input.value));
			modelChanged();
		});
		const row = infoRow('field', el('label', {}, SIM_LABELS.switch_times), input, 'switch_times');
		const missing = undeclaredCorners(raw, { leftOut: state.leftOut });
		if (!missing.length) return [row];
		const said = missing.slice(0, 3).map((c) => (typeof c.entry === 'string' ? c.entry : fmtTime(c.at)));
		const rest = missing.length - said.length;
		const add = el('button', { type: 'button', className: 'link-btn' }, missing.length === 1 ? 'Add it' : 'Add them');
		add.addEventListener('click', () => {
			setSwitchTimes(raw, [...declaredSwitchTimes(raw), ...missing.map((c) => c.entry)]);
			if (!modelChanged()) return;
			flash(`${missing.length === 1 ? 'One switch time' : `${missing.length} switch times`} added: the solver `
				+ `restarts at ${missing.length === 1 ? 'it' : 'each of them'}.`, 'info');
		});
		return [row, el('p', { className: 'sim-corners' },
			`Equations also switch at ${[...said.slice(0, rest ? undefined : -1), rest ? `${rest} more` : said.at(-1)]
				.join(', ').replace(/, ([^,]*)$/, ' and $1')}. `, add)];
	};

	// Which scenario is live. The usual arrangement is one simulation per
	// scenario; this
	// tool runs the one selected here, and every block indexed by the scenario
	// list is read at that index. Only shown when the model has any -- most do
	// not, and a control for a choice of one is noise.
	const scenarios = ed.scenarioNames(raw);
	if (scenarios.length) {
		const active = ed.activeScenario(raw);
		// A model may name one it has not got, or has switched off: it stands
		// there as the file has it, and a run takes the first.
		const sel = el('select', {}, choiceList(scenarios.map((name) => [name, name]),
			ed.isBlank(raw.scenario) ? active : raw.scenario));
		sel.dataset.sim = 'scenario';
		sel.addEventListener('change', () => {
			ed.setScenario(raw, sel.value);
			modelChanged();
		});
		// Which scenario runs is a simulation setting; what the scenarios *are*
		// is an index list, and this is the only place the two meet.
		//
		// `1 of 3` left the label for the select's own tooltip: on one line the
		// label is a column the names have to be read past, and the count is
		// the least of the three things in it -- the select lists them all when
		// it is opened, and the `edit` link is the only route from here to
		// where they are defined.
		const edit = el('button', { type: 'button', className: 'link-btn' }, 'edit');
		edit.addEventListener('click', () => openIndexLists(ed.scenarioList(raw)?.name));
		// `field`, not `field is-wide`: the wide variant sizes its label column
		// to the label, which put this select at a different left edge and a
		// different width from every other control in the group. `Scenario`
		// fits the shared name column, so it shares it -- one edge down the
		// panel, the way the buttons below do.
		group.append(infoRow('field', el('label', {}, 'Scenario',
			el('span', { className: 'unit' }, ' \u00b7 '), edit), sel, 'scenario'));
		// Which run beside it: every scenario as a chip, ticked to run with
		// the selected one, each in a worker of its own, and be drawn with it.
		// The selected one is always on -- it is the run -- and is changed
		// above rather than here.
		if (scenarios.length > 1) {
			const running = scenariosToRun(raw, state.scenarioChoice);
			const box = el('div', { className: 'search-kinds sb-scenarios' });
			for (const name of scenarios) {
				const isActive = name === active;
				const on = running.includes(name);
				const entry = state.scenarioRuns.get(name);
				const status = isActive
					? 'the selected scenario, which always runs; choose another under Scenario'
					: !on ? 'not run \u2014 click to run it beside the selected one'
						: entry?.error ? `did not run: ${asRead(entry.error)}`
							: entry?.running ? 'running'
								: entry?.queued ? 'waiting for a core'
									: entry?.r ? 'run \u2014 click to stop running it'
										: 'runs with the next run';
				const chip = el('button', {
					type: 'button',
					className: `search-chip${on ? ' is-on' : ''}${isActive ? ' is-fixed' : ''}`
						+ `${entry?.error && on && !isActive ? ' is-failed' : ''}`,
					title: `${name}: ${status}`,
				}, name);
				chip.setAttribute('aria-pressed', String(on));
				chip.dataset.scenarioRun = name;
				if (!isActive) chip.addEventListener('click', () => chooseScenario(name, !on));
				box.append(chip);
			}
			group.append(infoRow('field field-chips', el('label', {}, 'Run'), box, 'run_together'));
		}
	}

	group.append(
		// `Start`, not `Start time`: the unit suffix beside it already says
		// what kind of quantity it is, and in a column this narrow the word
		// `time` costs 23px on two rows to repeat the section's own title.
		// What each of these is -- what the row used to say on hover, and
		// what an empty box comes to -- is in ./siminfo.js, behind the (i).
		numField('start_time', sim.time_unit ?? 'year'),
		numField('end_time', sim.time_unit ?? 'year'),
		// Only where it means something: a list of series carries its own
		// counts, and the solver's own steps are however many it takes.
		...(['series', 'solver', 'both'].includes(sim.spacing)
			? [] : [numField('output_points', '')]),
		spacingField(),
		...(sim.spacing === 'series' || sim.spacing === 'both'
			? [savedTimesField()] : []),
		selField('time_unit', [
			['year', 'Years'], ['day', 'Days'], ['hour', 'Hours'],
			['minute', 'Minutes'], ['second', 'Seconds'],
		]),
		peaksField(),
		...switchTimesField(),
		// Labelled by what the solver is for, not by which method it
		// is; the id stays in the information panel and in the project file.
		// In the same column as everything above it: a control that starts
		// further left than the eight fields around it reads as a different
		// kind of thing, and the longest name -- "stiff, var. order" -- fits
		// the value column at the panel's default width.
		// A solver that needs a download is marked in the list rather than only
		// in its description: it is the one choice here with a consequence
		// outside the model -- it will not run on a machine with no network.
		selField('solver',
			// The arrow leads rather than trails. In the column the other eight
			// fields use there is room for the three local solvers and none for
			// the longest SciPy name, and a select clips its tail -- so an arrow
			// at the end is the first thing lost, which is the one part of the
			// label that must not be. The open list is not clipped at all.
			SOLVER_IDS.map((id) => [id, (solverIsRemote(id) ? '\u2193 ' : '') + solverLabel(id)])),
		numField('rtol', ''),
		numField('abstol', ''),
		// Cannot go negative, Mass balance and Split into parts are under
		// Advanced settings, below: switches on how any solve behaves, set
		// once and left.
	);
	// Whether these tolerances were tight enough: the run on show solved again
	// a hundred times more carefully and set against itself. Under the two
	// boxes it is about.
	{
		const check = el('button', { type: 'button', className: 'ghost sb-action sb-check' },
			'Check the run\u2026');
		check.addEventListener('click', openCheckRun);
		group.append(infoRow('field', el('label', {}, 'Tolerances'), check, 'check_run'));
	}
	// Where the inventory went over the run on show: what each compartment
	// held and what each route carried, one nuclide at a time.
	{
		const flows = el('button', { type: 'button', className: 'ghost sb-action sb-flows' },
			'Where it goes\u2026');
		flows.addEventListener('click', openFlows);
		group.append(infoRow('field', el('label', {}, 'Inventory'), flows, 'flows'));
	}
	// dy/dp needs no distributions -- it is a derivative at the values the
	// model holds -- so it is offered whatever the model carries.
	{
		const dydp = el('button', { type: 'button', className: 'ghost sb-action sb-dydp' },
			'Sensitivity\u2026');
		dydp.addEventListener('click', openLocalSensitivity);
		// `field`, not `field is-wide`: the wide variant sizes its label column
		// to the label, which put each of these buttons at a different x and a
		// different width from the settings above them. The plain one shares
		// the column the inputs use, so the three buttons and every input in
		// this group are one edge down the panel.
		group.append(infoRow('field', el('label', {}, 'dy/dp'), dydp, 'dydp'));
	}
	// The other direction: not what this model gives, but what the inputs
	// would have to be for it to give something. Offered whenever there is a
	// parameter to vary, which is every model worth calibrating.
	{
		const fit = el('button', { type: 'button', className: 'ghost sb-action sb-opt' },
			'Optimise\u2026');
		fit.addEventListener('click', () => openOptimise());
		group.append(infoRow('field', el('label', {}, 'Calibration'), fit, 'calibration'));
	}
	// Only where there is something to sample. A model with no distribution
	// would run a thousand identical realisations, and offering that is worse
	// than not offering it.
	if (ed.hasDistributions(raw)) {
		const go = el('button', { type: 'button', className: 'ghost sb-action sb-prob' },
			'Probabilistic\u2026');
		go.addEventListener('click', openProbabilistic);
		const row = infoRow('field', el('label', {}, 'Uncertainty'), go, 'uncertainty');
		group.append(row);
		// Only once there is a sample to read: sensitivity here is computed
		// from the realisations already drawn, not from further runs.
		if (currentProb()) {
			const why = el('button', { type: 'button', className: 'ghost sb-action sb-why' },
				'What drove it\u2026');
			why.addEventListener('click', () => openSensitivity());
			group.append(infoRow('field', el('label', {}, ''), why, 'what_drove'));
		}
		// The rest of what a sample can be asked, and the runs that need no
		// sample: the menu beside Run, here as well. A menu rather than five
		// more buttons: the panel is 306 pixels, and Probabilistic… and What
		// drove it… are the two that are pressed.
		const more = el('button', { type: 'button', className: 'ghost sb-action sb-more' }, 'Analyse \u25be');
		menuButton(more, analysesMenuNow);
		group.append(infoRow('field', el('label', {}, ''), more, 'analyse'));
	}
	// --- the solver's own settings ------------------------------------------
	//
	// Only the ones the chosen solver reads, and the rest *named* underneath
	// rather than simply gone: a knob that silently does nothing is worse than
	// a missing one, because nothing on screen says which it is. Which solver
	// reads what is in SOLVER_OPTIONS (../ode/solvers.js), beside the code
	// that passes them on, because that is the only place the answer stays
	// honest.
	{
		const id = sim.solver ?? DEFAULT_SOLVER;
		// ...and one it does not read where the model says what no run takes,
		// which has to be put right whoever reads it.
		const keys = Object.keys(SOLVER_OPTION_INFO).filter((k) => solverOptions(id).includes(k) || simProblem.has(k));
		const dropped = SOLVER_IDS.includes(id) ? solverIgnores(id) : [];
		{
			// First the three every solver honours: how the solve is allowed to
			// behave rather than what the model says, each set once and left --
			// which is why they are folded away with the rest. Cannot go
			// negative is the file's `saturation-enabled`, in the one form this
			// tool carries; Split into parts solves a model that falls apart
			// into independent parts -- a decay chain each, on an assessment --
			// a part per core, each at its own steps.
			const box = el('div', { className: 'sim-solver-opts' },
				boolField('non_negative'),
				boolField('mass_balance', { on: false }),
				selField('split', SPLIT_MODES.map(([v, label]) => [v, label])),
				numField('min_change_time', sim.time_unit ?? 'year', { placeholder: 'every step', none: 0 }));
			// Then the chosen solver's own, under a line that says so.
			if (keys.length) box.append(el('p', { className: 'sim-opts-head' }, 'The solver\u2019s own settings'));
			// What an empty box comes to for this solver and this run, so that
			// an empty box answers its own question: greyed in a number box,
			// and named in the `auto` of a choice. See solverDefault in
			// ../ode/solvers.js.
			const span = Number(sim.end_time ?? 0) - Number(sim.start_time ?? 0);
			for (const key of keys) {
				const info = SOLVER_OPTION_INFO[key];
				const d = solverDefault(key, id, { span });
				if (info.kind === 'switch') {
					box.append(boolField(key, { on: info.on }));
				} else if (info.kind === 'choice') {
					const name = (v) => {
						const c = info.choices.find((x) => String(Array.isArray(x) ? x[0] : x) === String(v));
						return c == null ? String(v) : Array.isArray(c) ? c[1] : String(c);
					};
					box.append(selField(key, [
						// Unset is the solver's own, named: `auto (max)` says
						// both that nothing was chosen and what that means.
						['', `auto${d.value != null && d.value !== 'auto' ? ` (${name(d.value)})` : ''}`],
						// A choice is a value, or a value and what to call it:
						// `numeric` is shown as `finite differences`.
						...info.choices.map((c) => (Array.isArray(c) ? [String(c[0]), c[1]] : [String(c), String(c)])),
					]));
				} else {
					const unit = info.unit === true ? (sim.time_unit ?? 'year') : (info.unit || '');
					box.append(numField(key, unit, { placeholder: autoPlaceholder(d) }));
				}
			}
			// Inside the fold, under the settings it is about, as facsimile.html
			// and rtm.html have it. A solver that reads none of them (SciPy's)
			// has this under the three switches, and no heading over nothing.
			if (dropped.length) {
				const last = dropped.length > 1 ? ` and ${dropped[dropped.length - 1]}` : '';
				const list = dropped.length > 1
					? dropped.slice(0, -1).join(', ') + last : dropped[0];
				box.append(el('p', { className: 'sim-dropped' },
					`${solverLabel(id)} does not read ${list}, so `
					+ `${dropped.length === 1 ? 'it is' : 'they are'} not shown.`));
			}
			// The fold is remembered the way every other section here is: the
			// panel rebuilds on each edit, so a fold that did not would close
			// itself the moment one of its own fields was typed in.
			// `Advanced settings`, as facsimile.html and rtm.html call theirs: the
			// same settings go by the same names in all three.
			const fold = el('details', { className: 'sim-opts', open: sectionOpen('solver-opts', false) },
				el('summary', {}, el('span', {}, 'Advanced settings'), toolsRoom()),
				box);
			fold.addEventListener('toggle', () => { state.sbSections['solver-opts'] = fold.open; });
			// Its (i) beside the summary, drawn over the room kept for it there,
			// rather than in it: see `framed` in ./parts.js.
			group.append(framed(fold, info('advanced')));
		}
	}

	sb.append(frameOf(group));

	// No list of blocks below this. The panel used to carry every compartment,
	// transfer, parameter and expression in the model with an editable value
	// beside each, while the tree of the model was a second panel on the right:
	// a model of any size had its blocks in two places at once, in two orders,
	// in two panels competing for the width of the window. The tree is below
	// this now -- see `#sb-top` in index.html -- and a value is edited where the
	// block is opened, which is the settings dialog.

	tieLabels(sb);
	if (had && nobodyHasIt()) refocus(sb, had);
	// The information panel, if it is open on one of these rows, says what
	// the row says now.
	refreshInfo();
}

// --- results ------------------------------------------------------------------

/**
 * What the Chart and the Table say about a model that computes nothing.
 *
 * A model with no compartments, no expressions and no parameters is not a
 * fault -- it is what a model looks like before anything has been added to it,
 * and it has to be possible to look at one without being told off. So the run
 * succeeds, produces the time grid and nothing else, and this says why the
 * chart is empty and where to go to change that.
 */
function nothingToShow(where) {
	const box = el('div', { className: 'empty-model' },
		el('b', {}, 'Nothing to show yet.'),
		el('span', {},
			`This model has no blocks that produce a value, so there is nothing to `
			+ `${where}. Add a compartment, an expression or a parameter and it `
			+ `appears here — a parameter is charted as the constant it is.`));
	const go = el('button', { className: 'primary', type: 'button' }, 'Go to Build');
	go.addEventListener('click', () => selectTab('build'));
	box.append(go);
	return box;
}

/**
 * The column behind one output.
 *
 * A run keeps only its states, and every other series is worked out from them
 * when something asks -- so a column is one of three things here. Cached: it
 * has been asked for before, and is kept, because scrolling a table must not
 * work a series out afresh per row. Constant: a parameter is its one value,
 * and travels as that rather than as a column of copies. Or not here yet: the
 * results live in the worker, and the series is asked of it -- batched with
 * whatever else this render wants, answered in one pass over the rows -- and
 * drawn when it arrives. Until then the column is `NaN` throughout, which a
 * chart draws as nothing and a table as a blank cell, rather than as a value
 * that was never true.
 *
 * With the results in this thread (no Worker, or `?mainthread`) there is no
 * waiting: the series is worked out on the spot.
 */
function column(r, i) {
	if (r.columns[i]) return r.columns[i];
	const o = r.outputs[i];
	if (o.constant != null) {
		r.columns[i] = new Float64Array(r.t.length).fill(o.constant);
		return r.columns[i];
	}
	if (r.local) {
		r.columns[i] = r.local.results.series(r.local.outputs[i]);
		return r.columns[i];
	}
	requestColumn(r, i);
	notHere?.push({ r, i });
	return pendingColumn(r);
}

/** What a drawing read and did not have, noted for as long as somebody asks (`tableHere`). */
let notHere = null;

/** One NaN column per result set, shared by everything still on its way. */
function pendingColumn(r) {
	if (!r.pending || r.pending.length !== r.t.length) {
		r.pending = new Float64Array(r.t.length).fill(NaN);
	}
	return r.pending;
}

/**
 * Asks the worker for a column, batching the asks of one render into one
 * message. The worker walks the rows once for the whole batch.
 */
let columnAsk = null;
function requestColumn(r, i) {
	// The worker that held these results is gone -- Stop terminates it, a
	// worker that failed is replaced, and a page left lets go of it
	// (`letRunsGo`) -- so nothing can answer. Said once, and not remembered as
	// asked, so a run that brings the results back can be asked afresh.
	if (r.detached) {
		sayDetached(r);
		return;
	}
	r.asked ??= new Set();
	if (r.asked.has(i)) return;
	r.asked.add(i);
	// A batch belongs to one result set. Two of them inside one microtask is
	// not something that happens today -- every caller renders from
	// `state.results` -- but the batch carries bare column *indices*, and an
	// index means a different series in a different run, so merging two would
	// file one set's columns onto the other's under the first one's run id.
	// The second one starts its own batch instead of joining this one.
	if (columnAsk && columnAsk.r !== r) sendColumnAsk();
	(columnAsk ??= { r, indices: [] }).indices.push(i);
	if (columnAsk.indices.length > 1) return;
	queueMicrotask(sendColumnAsk);
}

/** Posts whatever this render asked for, as one message. */
function sendColumnAsk() {
	{
		const ask = columnAsk;
		columnAsk = null;
		if (!ask) return;
		if (!resultsLive(ask.r) || ask.r.detached) {
			// Not asked after all. Unmarked rather than left marked: `asked` is
			// what stops the same column being requested twice, and a batch
			// that was dropped before it was sent would otherwise be asked for
			// never -- which is indistinguishable, from the outside, from a
			// column that is simply taking a long time.
			for (const i of ask.indices) ask.r.asked?.delete(i);
			return;
		}
		// Under the id of the run these results came from: see acceptResults.
		// To the worker that holds them, which for a scenario beside the
		// selected one is that scenario's own.
		(ask.r.worker ?? ensureWorker()).postMessage({ type: 'columns', id: ask.r.runId, indices: ask.indices });
	}
}

/** Whether these are results the page still shows: the selected scenario's, or one beside it. */
function resultsLive(r) {
	if (r === state.results) return true;
	for (const e of state.scenarioRuns.values()) if (e.r === r) return true;
	// A run kept or opened beside, which answers from a worker of its own.
	if (state.stored?.runs.some((run) => run.r === r)) return true;
	return false;
}

/** A scenario's worker answering for its columns: filed on its results, and drawn. */
function acceptScenarioColumns(entry, m) {
	const r = entry.r;
	if (!r || m.id !== r.runId) return;
	m.indices.forEach((i, k) => { r.columns[i] = m.columns[k]; });
	renderChart();
	renderTable();
	columnsCame(r);
}

/** Whoever waits for series of `r` looks again: those of its own may all be here now. */
function columnsCame(r) {
	const waiting = r.onColumns ?? [];
	r.onColumns = [];
	for (const done of waiting) done();
}

/** The worker's answer: filed, and whatever was waiting on it drawn again. */
function acceptColumns(m) {
	const r = state.results;
	if (!r || m.id !== r.runId) return;
	m.indices.forEach((i, k) => { r.columns[i] = m.columns[k]; });
	renderChart();
	renderTable();
	renderAppResults();
	columnsCame(r);
}

/**
 * Series of `r` that could not be had: whatever waited on them is told why, the
 * results are kept, and the caller says it. They are asked for again the next
 * time they are drawn -- where there is anybody to ask: an engine that has let
 * the run go (`gone`), stopped or started again since, is asked no more.
 *
 * @returns {boolean} whether they were of `r`
 */
function columnsFailed(r, m) {
	if (!r || m.id !== r.runId) return false;
	for (const i of m.indices ?? []) r.asked?.delete(i);
	const failed = new Error(m.message ?? 'the series could not be had');
	const waiting = r.onColumns ?? [];
	r.onColumns = [];
	for (const done of waiting) done(failed);
	if (m.gone) engineLetGo(r);
	return true;
}

/** The engine that held `r` has let it go, which whoever calls has said or says. */
function engineLetGo(r) {
	r.saidDetached = true;
	letGoOf(r, ENGINE_GONE);
}

/**
 * Resolves once every one of these columns is here to be read.
 *
 * For an export, which needs the whole of what it writes: immediately when
 * they are cached or local, otherwise after the worker has answered.
 *
 * Asked for together when they are local, which is not a nicety. Everything
 * algebraic is worked out from `(t, y)` on request, and one evaluation covers
 * the whole algebraic vector however many values are read out of it -- so
 * `seriesMany` over forty thousand outputs is one pass over the rows and
 * `series` forty thousand times is forty thousand of them. On a landscape
 * model, where that vector is 200,000 values, the difference between those is
 * a few seconds and half an hour. The worker has always batched (see
 * `requestColumn`); a run on the main thread -- which is what the SciPy
 * solvers are -- did not.
 */
function ensureColumns(r, indices) {
	const missing = indices.filter((i) => !r.columns[i]);
	if (r.local && missing.length > 1) {
		const cols = r.local.results.seriesMany(missing.map((i) => r.local.outputs[i]));
		missing.forEach((i, k) => { r.columns[i] = cols[k]; });
		return Promise.resolve();
	}
	for (const i of missing) column(r, i);
	if (!missing.some((i) => !r.columns[i])) return Promise.resolve();
	// Nobody answers for it any more, which `letGoOf` has told those who waited then.
	if (r.detached) return Promise.reject(new Error(`${whyGone(r)} Run it again.`));
	return new Promise((resolve, reject) => {
		// They come as they were asked for, some of them by something else: at
		// each answer it looks whether the last of its own is here.
		const wait = () => (r.onColumns ??= []).push((failed) => {
			if (failed) reject(failed);
			else if (indices.every((i) => r.columns[i])) resolve();
			else wait();
		});
		wait();
	});
}

/**
 * Groups of a run's series, each added up in its own order: what a scene
 * draws, a group a shape (`sceneValues` in ../domain/scenevalues.js). Added up
 * where the run is -- its worker, or the engine through it (`groupSums` in
 * ../worker/sim-worker.js) -- and kept here by the groups asked for, so that
 * the series themselves never come to the page: a column is kept once read
 * (`column`), and on an assessment a scene's shapes read 72,800 of them, a
 * quarter of a gigabyte for every run the page held, where their sums are a
 * hundred kilobytes. Null values while they are on their way, and the parts
 * drawn again when they come, as columns are.
 *
 * @param {object} r  a run on the page
 * @param {number[][]} groups  each a list of the run's outputs, by number
 * @returns {{values: Float64Array[]|null, waiting: boolean, gone?: string}}  `gone` why they are not to come
 */
function groupSums(r, groups) {
	const key = sumsKey(groups);
	const got = r.sums?.get(key);
	if (got) return { values: got, waiting: false };
	if (r.local) {
		const values = sumsHere(r, groups);
		(r.sums ??= new Map()).set(key, values);
		return { values, waiting: false };
	}
	// Drawn, so kept when they come, though a file asked for them first.
	r.sumsOnce?.delete(key);
	requestSums(r, key, groups);
	return r.detached ? { values: null, waiting: false, gone: RUN_NOT_HELD } : { values: null, waiting: true };
}

/** What a set of groups is known by: every number of every group, in order. */
function sumsKey(groups) {
	return groups.map((g) => g.join(',')).join(';');
}

/** The sums of a run in this thread, added up as the worker adds them up: one pass over the rows for all of them. */
function sumsHere(r, groups) {
	const times = r.t.length;
	const wanted = [...new Set(groups.flat())];
	const read = r.local.results.seriesMany(wanted.map((i) => r.local.outputs[i]));
	const col = new Map(wanted.map((i, j) => [i, read[j]]));
	return groups.map((g) => {
		const o = new Float64Array(times);
		for (const i of g) {
			const c = col.get(i);
			for (let k = 0; k < times; k++) o[k] += c[k];
		}
		return o;
	});
}

/** Asks the worker holding the run for these sums, once for as long as they are on their way. */
function requestSums(r, key, groups) {
	if (r.detached) {
		sayDetached(r);
		return;
	}
	if (!resultsLive(r)) return;
	r.sumsAsked ??= new Set();
	if (r.sumsAsked.has(key)) return;
	r.sumsAsked.add(key);
	(r.worker ?? ensureWorker()).postMessage({ type: 'sums', id: r.runId, key, groups });
}

/**
 * Resolves with the sums once they are here: for a part that writes a file of
 * them, which reads them once. Handed over and not kept (`sumsOnce`), unless a
 * picture asks for the same: a file of every variable on every shape at every
 * time is many times what a picture of one reads -- on an assessment's far
 * field a hundred megabytes, kept for as long as the run was.
 */
function groupSumsReady(r, groups) {
	const key = sumsKey(groups);
	const got = r.sums?.get(key);
	if (got) return Promise.resolve(got);
	if (r.local) return Promise.resolve(sumsHere(r, groups));
	if (!r.sumsAsked?.has(key)) (r.sumsOnce ??= new Set()).add(key);
	requestSums(r, key, groups);
	return new Promise((resolve, reject) => {
		r.onSums ??= new Map();
		if (!r.onSums.has(key)) r.onSums.set(key, []);
		r.onSums.get(key).push((failed, values) => (failed ? reject(failed) : resolve(values)));
	});
}

/** A worker's sums, filed on the run they were asked of; whatever waited on them told. Whether they were its. */
function takeSums(r, m) {
	if (!r || m.id !== r.runId) return false;
	if (!r.sumsOnce?.delete(m.key)) (r.sums ??= new Map()).set(m.key, m.values);
	r.sumsAsked?.delete(m.key);
	const waiting = r.onSums?.get(m.key) ?? [];
	r.onSums?.delete(m.key);
	for (const done of waiting) done(null, m.values);
	return true;
}

/** Sums the worker could not have: asked again the next time they are drawn, and what waited on them told why. */
function sumsFailed(r, m) {
	if (!r || m.id !== r.runId) return false;
	r.sumsAsked?.delete(m.key);
	r.sumsOnce?.delete(m.key);
	const failed = new Error(m.message ?? 'the series could not be had');
	const waiting = r.onSums?.get(m.key) ?? [];
	r.onSums?.delete(m.key);
	for (const done of waiting) done(failed);
	if (m.gone) engineLetGo(r);
	return true;
}

/**
 * The runs beside this one: one list, and one of them shown at a time.
 *
 * Three kinds, told apart by `source`. The runs an Ecolego assessment stored
 * (`ecolego`, see ../io/ecoruns.js), read whole when one is shown. A run of
 * this tool kept from the screen (`kept`, see `keepRun`). And one saved with
 * its model and opened beside this one (`file`, see `openRunBeside`). The last
 * two are live runs in a worker of their own, as a scenario beside the
 * selected one is, and work their series out when they are asked for them.
 *
 * Beside a run here each is a second line, and a second column, for each
 * output both have; before there is one, it is what the two views show,
 * through the same picker -- so a model opened from an assessment has a chart
 * before it has been run here.
 */
function shownBeside() {
	const s = state.stored;
	return s && s.shown >= 0 ? s.runs[s.shown] ?? null : null;
}

/**
 * The run beside, in the shape the Chart and the Table read a run in.
 *
 * An assessment's has every column in hand, so `column` never has to ask a
 * worker for one. A run of this tool is the results its worker sent, until it
 * has sent them, and its columns are asked of that worker as the columns of
 * the run on screen are asked of the page's.
 */
let storedViewCache = null;
function storedView() {
	const run = shownBeside();
	if (!run) return null;
	if (run.source !== 'ecolego') return run.r ?? null;
	// A probabilistic run is summarised at the model's percentiles, and again
	// when they change (Analyse → Bands…).
	const percentiles = state.raw.simulation?.percentiles ?? null;
	const key = run.probabilistic ? JSON.stringify(percentiles) : '';
	if (storedViewCache?.run === run && storedViewCache.key === key) return storedViewCache.view;
	let data;
	try {
		data = run.load({ percentiles });
	} catch (e) {
		flash(`${besideName(run, { start: true })} in ${run.file} could not be read: ${whyOf(e, String(e))}`, 'warn');
		state.stored.shown = -1;
		return null;
	}
	const outputs = [];
	const columns = [];
	// A transfer's unit as this model gives it, which says the same quantity
	// its own way -- `1/year` where Ecolego writes `year^-1` -- so the two
	// lines of one transfer are not called mixed units.
	const blocks = ed.blockIndex(state.raw);
	// A probabilistic run's columns are its medians, and its bands are kept
	// as a sample here keeps its own: by series, on the run's times.
	const bands = [];
	const banded = [];
	for (const [label, e] of data.series) {
		const own = e.kind === 'transfer' ? blocks.get(e.block)?.block : null;
		outputs.push({
			kind: e.kind, block: e.block, nuclide: null, dims: e.dims, index: e.index,
			label, unit: own?.unit || e.unit, constant: e.values ? null : e.constant,
		});
		columns.push(e.values ?? new Float64Array(data.t.length).fill(e.constant));
		if (e.band) {
			bands.push(e.band);
			banded.push({ label });
		}
	}
	const prob = data.realisations ? {
		t: data.t,
		quantiles: data.percentiles,
		outputs: banded,
		bands,
		iterations: data.realisations,
		stats: {},
		// Ecolego stores the realisations and nothing else: no single run of
		// the model's own values to draw through them.
		own: false,
	} : null;
	const view = { t: data.t, outputs, columns, stored: data, rev: state.rev, prob };
	storedViewCache = { run, key, view };
	return view;
}

/**
 * The run beside, by name, for the lines that say what is on screen -- at the
 * start of a sentence with `start`.
 */
function besideName(run = shownBeside(), { start = false } = {}) {
	if (!run) return '';
	const said = run.source === 'ecolego'
		? (run.name ? `Ecolego’s stored run “${run.name}”` : 'Ecolego’s stored run')
		: run.source === 'kept' ? `the run ${run.name}` : `the run in ${run.file}`;
	return start ? said[0].toUpperCase() + said.slice(1) : said;
}

/** What a line, or a column, of the run beside is marked with: `Soil (kept at 15:42)`. */
function besideTag(run = shownBeside()) {
	if (!run) return '';
	return run.source === 'ecolego' ? 'Ecolego' : run.source === 'kept' ? run.name : run.file;
}

/** What the Chart and the Table show: the run here, or, before one, the run beside. */
function shownRun() {
	if (state.results) return state.results;
	const view = storedView();
	return view && view.outputs.length && storedTimeFits(view) ? view : null;
}

/**
 * Whether the run beside counts time in the unit of what it would be put
 * beside, or, where there is no run here, in the model's. The Chart's axis and
 * the Table's first column have one unit, so a run made in another -- the unit
 * changed since -- is neither shown on its own nor put beside.
 */
function storedTimeFits(view) {
	const then = view.stored.timeUnit;
	return !then || then === shownTimeUnit();
}

/** Why the run beside is not shown, where `storedTimeFits` says it cannot be. */
function storedTimeNote(view, what) {
	const word = (u) => (['second', 'minute', 'hour', 'day', 'year'].includes(u) ? `${u}s` : `‘${u}’`);
	const unit = shownTimeUnit();
	return `${besideName(shownBeside(), { start: true })} is in ${word(view.stored.timeUnit)} and `
		+ `${unit === modelTimeUnit() ? 'this model runs' : 'the run on show is'} in ${word(unit)}, so it is not ${what}.`;
}

/**
 * Lets go of the runs an assessment brought with the model being replaced:
 * they belong to that file. The runs kept or opened beside stay, and so does
 * the choice of one of them.
 */
function dropModelsBesideRuns() {
	storedViewCache = null;
	const s = state.stored;
	if (!s) return;
	const shown = shownBeside();
	s.runs = s.runs.filter((run) => !run.withModel);
	s.shown = shown ? s.runs.indexOf(shown) : -1;
	s.drawn = false;
	if (!s.runs.length) state.stored = null;
}

/**
 * Before a run here, after an edit: draws the run beside, or puts it away,
 * where the edit changed whether it can be shown -- a change of the model's
 * time unit does -- and says which in the line above the views.
 */
function restateStoredRun() {
	if (state.results || !state.stored) return;
	if (!!shownRun() !== !!state.stored.drawn) {
		clearResultsViews();
		renderResults();
	}
	renderRunKind();
}

/**
 * The run beside the run `r` here, for the Chart and the Table: where each of
 * `r`'s outputs is in it, by label, and how to read a column of it onto `r`'s
 * times -- the same times, often, and a straight line between its own points
 * otherwise. Null with no run beside, or before a run here, when the run
 * beside is what is shown rather than what is beside it; `{ note }` when the
 * two cannot be put side by side.
 */
function storedBeside(r) {
	const view = state.results && r === state.results ? storedView() : null;
	if (!view) return null;
	if (!storedTimeFits(view)) return { note: storedTimeNote(view, 'put beside') };
	const at = labelIndex(view.outputs);
	// A probabilistic run beside: its bands, by label, and how to read them
	// onto this run's times -- they are on the sample's own grid.
	const prob = view.prob ?? null;
	return {
		view,
		at,
		onto: ontoAxis(view.t, r.t),
		sameTimes: sameTimes(view.t, r.t),
		tag: besideTag(),
		// Whether it has anything to stand beside: a run of another model may
		// share no series with this one.
		common: r.outputs.some((o) => at.has(o.label)),
		prob,
		probAt: prob ? new Map(prob.outputs.map((o, k) => [o.label, k])) : null,
		ontoProb: prob ? ontoAxis(prob.t, r.t) : null,
	};
}

/**
 * What the run beside draws, and tabulates, for one series: its own values --
 * or, for a probabilistic run, the median through its realisations (the mean
 * where the chart's lines are means; see `besideStatistic`), with the two
 * edges of its outermost band. `stat` names which, null for its own values.
 */
function besideLine(stored, label, own) {
	const k = stored?.probAt?.get(label);
	if (k === undefined) return { values: stored ? stored.onto(own) : own, bands: null, stat: null };
	const band = bandOf(stored.prob, k);
	const q = stored.prob.quantiles;
	const stat = besideStatistic();
	const middle = q.indexOf(0.5);
	const line = stat === 'mean' ? band.mean : middle >= 0 ? band.q[middle] : band.mean;
	const outer = bandPairs(q)[0];
	const bands = outer ? [{
		lo: stored.ontoProb(band.q[q.indexOf(outer[0])]),
		hi: stored.ontoProb(band.q[q.indexOf(outer[1])]),
		edge: true,
	}] : null;
	return { values: stored.ontoProb(line), bands, stat };
}

/**
 * A run beside's probabilistic run, from what its worker said of it: the
 * bands by series, on the sample's grid, as the page holds its own sample's
 * -- so the one function draws either.
 */
function besideSample(payload) {
	return {
		t: payload.t,
		quantiles: payload.quantiles,
		outputs: payload.outputs.filter((o) => !o.varied),
		bands: payload.bands.filter((b, k) => !payload.outputs[k].varied),
		iterations: payload.iterations,
		stats: payload.stats ?? {},
		own: true,
	};
}

/**
 * How many series can be picked at once: the chart draws each block's as one
 * thing (see ./chartplan.js) and a panel holds a few hundred lines, so this is
 * a bound on what a pick costs to fetch rather than on what can be told apart.
 */
const MOST_CHARTED = 2000;

/** What the chart opens on: see `outputsFirst` in ../domain/outputs.js. */
function pickDefaultSeries() {
	const outs = shownRun()?.outputs ?? [];
	if (outs.length) state.selected = outputsFirst(outs, ed.endpoints(state.raw), { few: DEFAULT_SERIES, most: MOST_LINES });
}

/**
 * Whether what is on the chart belongs to the model that is on screen.
 *
 * Results carry the model revision they were computed from, so this is one
 * comparison. It matters because the alternative -- which is what this used to
 * do -- is a Chart tab showing curves from the last model that worked while
 * the current one has a broken equation in it, and nothing on the chart saying
 * so.
 */
function resultsAreStale() {
	return !!state.results && state.results.rev !== state.rev;
}

/**
 * Whether there is a run to show.
 *
 * Results of a model that has changed since they were computed are shown as
 * well, under a notice saying so and what has changed (`staleNotice`). A
 * solver swapped or a tolerance tightened is no reason to lose the curves
 * somebody was reading, and the notice is what keeps them from passing for
 * the model's as it now stands.
 */
function resultsShowable() {
	// Before a run here, Ecolego's stored run, where the file brought one: it
	// is not this tool's answer and cannot go out of date with an edit.
	return !!shownRun();
}

/**
 * Puts the chart and the table into the state the results are actually in.
 *
 * Called from every path that can change the answer: an edit, a run starting,
 * a run finishing, a run failing.
 */
function renderStaleness() {
	restateHoldings();
	renderFirstSteps();
	const show = resultsShowable();
	const shown = shownRun();
	// A model that computes nothing has results that are perfectly current and
	// have nothing in them. The chart stays hidden either way, and the note
	// `renderChart` left in the shell is the one that explains it.
	const nothing = !!shown && !shown.outputs.length;
	// The distribution mode puts a different picture in the same space, so the
	// chart goes with it -- decided here, where every other reason to hide it
	// is decided, rather than by `renderChart` reaching past this.
	$('#chart').hidden = !show || nothing || showingSample();
	$('#legend').hidden = !show || nothing || showingSample();
	const table = $('#panel-table table');
	if (table) table.hidden = !show;

	// The notice, over each of the two views. Not while a run is on its way:
	// with auto-run on, every edit's commit would put it up for the third of a
	// second the run takes and take it down again, and a notice that flickers
	// on every edit is worse than results a moment behind.
	for (const n of document.querySelectorAll('#panel-chart .stale, #panel-table .stale')) n.remove();
	// Current results need no list of changes, and the copy of the model it
	// was read from is let go: on the largest models it is megabytes.
	if (!resultsAreStale()) changesFor = { model: null, rev: -1, list: null };
	if (!resultsAreStale() || state.running || autoRunTimer !== null) return;
	// Above the chart rather than in its frame, which is a grid of the chart
	// and its legend; and above the table rather than after it, where a long
	// one would put it out of sight.
	$('#unitwarn')?.after(staleNotice());
	$('#table-body')?.before(staleNotice());
}

/**
 * The run on the model, brought in line with the results as `renderStaleness`
 * brings the chart and the table: put away with a run that is gone, and said
 * to be out of date where it is.
 */
function restateHoldings() {
	if (!holdings.on) return;
	if (!state.results && (holdings.data || holdings.pending)) {
		holdings.data = null;
		holdings.pending = false;
		holdings.error = null;
		holdings.seq += 1;
		playHoldings(false);
		return;
	}
	renderHoldings();
}

/** How many changes the notice names before it says how many more. */
const STALE_MOST = 6;

/** The run whose notice lists every change, rather than the first few. */
let staleOpen = null;

/**
 * The model the results on screen are of, as it was when they were asked for:
 * the copy of it their run kept (`resultsModel`), read once per run. Null where
 * there is none. What is said of a run -- its log, a file of it, what has
 * changed since -- is said by this one, for the model on the page goes on being
 * edited under the results.
 */
let ranFor = { text: null, model: null };
function ranModel() {
	const text = state.results ? state.resultsModel : null;
	if (!text) return null;
	if (ranFor.text !== text) {
		let model = null;
		try { model = JSON.parse(text); } catch { /* no copy to go by */ }
		ranFor = { text, model };
	}
	return ranFor.model;
}

/**
 * What has changed in the model since the results on screen were computed;
 * null where there is no copy of theirs to compare with.
 *
 * Compared once per revision: a few milliseconds on a model of thousands of
 * blocks. See ../domain/changes.js.
 */
let changesFor = { model: null, rev: -1, list: null };
function resultChanges() {
	const model = ranModel();
	if (!model) return null;
	if (changesFor.model !== model || changesFor.rev !== state.rev) {
		changesFor = { model, rev: state.rev, list: modelChanges(model, state.raw) };
	}
	return changesFor.list;
}

/** The fields of a block that have a name of their own in its settings. */
const FIELD_WORDS = {
	initial: 'initial inventory', equation: 'equation', rate: 'rate', value: 'value',
	unit: 'unit', index_lists: 'index lists', entries: 'values per index',
	from: 'from', to: 'to', dydt: 'dy/dt term', comment: 'comment', color: 'colour',
	colour: 'colour', pdf: 'distribution', symbol: 'symbol', handle_decay: 'decay',
	multiply_by_donor: 'times the donor', non_negative: 'cannot go negative',
	abstol: 'abs. tolerance', sum_extra_indices: 'summed over its extra indices',
	points: 'table', argument: 'read at', target: 'target', targets: 'targets',
	operation: 'operation', availability: 'availability',
};

/** What the model holds besides its blocks and its settings, in words. */
const MODEL_WORDS = {
	name: 'The model’s name', description: 'The description', author: 'The author',
	nuclides: 'The radionuclides', half_lives: 'The half-lives', decay_unit: 'Decay unit',
	chains: 'The decay chains', scenario: 'Scenario', systems: 'The sub-systems',
	transports: 'The transports', disabled_systems: 'The sub-systems switched off',
	derived: 'The peaks and totals', app: 'The app', scenes: 'The scenes',
	references: 'The limits and measured data',
};

const capital = (s) => s.charAt(0).toUpperCase() + s.slice(1);

/**
 * Two values as they would be said, or nulls when either is too long or too
 * involved to read in a line: a table, a list, an equation of a page. A
 * setting's words are the panel's own -- `stiff, low order, Rosenbrock 2-3`
 * -- and are given more room than an equation.
 */
function sayPair(a, b, most = 30) {
	const say = (v) => {
		if (v === undefined || v === null) return 'none';
		if (typeof v === 'boolean') return v ? 'on' : 'off';
		if (typeof v === 'number') return fmtTime(v);
		if (typeof v === 'string') return v.length <= most ? (v || '""') : null;
		return null;
	};
	let x = say(a);
	let y = say(b);
	if (x == null || y == null) return [null, null];
	// Rounded alike, the change would read as no change.
	if (x === y && typeof a === 'number' && typeof b === 'number') [x, y] = [String(a), String(b)];
	return [x, y];
}

/** A setting's value as the panel shows it. */
function settingValue(key, v) {
	const value = v ?? DEFAULT_SIMULATION[key];
	if (key === 'solver' && typeof value === 'string') return solverLabel(value);
	return value;
}

/** One of `resultChanges`, in words. */
export function changeText(c) {
	if (c.where === 'setting') {
		const label = SIM_LABELS[c.key] ?? capital(c.key.replace(/_/g, ' '));
		const [a, b] = sayPair(settingValue(c.key, c.from), settingValue(c.key, c.to), 60);
		return a != null ? `${label}: ${a} → ${b}` : `${label} changed`;
	}
	if (c.where === 'list') {
		return `Index list ${c.key} ${{ added: 'added', removed: 'deleted' }[c.change] ?? 'changed'}`;
	}
	if (c.where === 'model') {
		const label = MODEL_WORDS[c.key] ?? capital(c.key.replace(/_/g, ' '));
		const [a, b] = sayPair(c.from, c.to);
		return a != null ? `${label}: ${a} → ${b}` : `${label} changed`;
	}
	const what = ed.kindName(c.kind);
	if (c.change === 'added') return `Added ${what} ${c.block}`;
	if (c.change === 'removed') return `Deleted ${what} ${c.block}`;
	if (c.change === 'renamed') return `Renamed ${c.block} to ${c.to}`;
	if (c.change === 'moved') return `Moved ${c.block} to ${ed.parentOf(c.to) || 'the top level'}`;
	return `${c.block}: ${c.fields.map((f) => {
		if (f.key === 'enabled') return f.to === false ? 'switched off' : 'switched on';
		const label = FIELD_WORDS[f.key] ?? f.key.replace(/_/g, ' ');
		const [a, b] = sayPair(f.from, f.to);
		return a != null ? `${label} ${a} → ${b}` : label;
	}).join(', ')}`;
}

/**
 * What is on screen is of the model as it was: said over it, with what has
 * changed since, and the way to bring it up to date.
 */
function staleNotice() {
	const blocked = state.problems.length > 0;
	// Auto-run is on, and being held off by how long the last solve took.
	// Said out loud, because a chart that stops following the model with the
	// box still ticked reads as a program that has stopped working -- which
	// is what a first SciPy run, at two to twenty times the wall-clock of
	// the ones here, used to make it look like.
	const held = !blocked && !runFailure() && state.autoRun && autoRunHeld();
	const changes = resultChanges();
	const moving = changes?.filter((c) => c.numeric) ?? [];
	// Edited, and nothing that can move a number: a comment, a colour, a
	// distribution, the settings of a probabilistic run. The curves are still
	// the model's, and the notice says so rather than warning.
	const still = !!changes && !moving.length;
	const box = el('div', { className: `stale${still ? ' is-still' : ''}`, role: 'status' });
	box.append(el('b', {}, still
		? changes.length
			? 'Edited since these results were computed, in ways that change no number.'
			: 'Edited since these results were computed, and put back as it was.'
		: blocked
			? 'These results are out of date, and the model will not run.'
			: 'These results are out of date.'));
	if (!changes) {
		box.append(el('span', {}, 'The model has changed since they were computed.'));
	} else if (!still) {
		box.append(el('span', {}, changes.length === 1
			? 'They were computed before this change:'
			: `They were computed before these ${changes.length} changes:`));
	}
	if (changes?.length) {
		// What can move a number first: that is what the reader has to weigh.
		const all = [...moving, ...changes.filter((c) => !c.numeric)];
		const runId = state.results.runId;
		const open = staleOpen === runId;
		const shown = open ? all : all.slice(0, STALE_MOST);
		box.append(el('ul', { className: 'stale-changes' }, ...shown.map((c) => el('li',
			{ className: c.numeric ? '' : 'is-still' },
			changeText(c),
			c.numeric || still ? null : el('span', { className: 'stale-quiet' }, ' — changes no number')))));
		if (all.length > STALE_MOST) {
			const more = el('button', { className: 'info-more', type: 'button' },
				open ? 'show fewer' : `show all ${all.length}`);
			more.addEventListener('click', () => {
				staleOpen = open ? null : runId;
				renderStaleness();
			});
			box.append(el('div', { className: 'stale-more' },
				open ? '' : `and ${all.length - STALE_MOST} more · `, more));
		}
	}
	// Why the run is not simply going again, where it is not.
	const why = blocked
		? 'Something in the model has to be fixed before it can run again — see the strip at the top.'
		: runFailure()
			? 'The last run failed — see the strip at the top.'
			: held
				? `Auto-run is waiting: the last solve took ${(state.lastSolveMs / 1000).toFixed(1)} s `
					+ `under ${solverLabel(state.lastSolveSolver)}, long enough that running again `
					+ 'on every edit would get in the way.'
				: '';
	if (why) box.append(el('span', {}, why));
	// The sample, where there is one: drawn with them, of that model too; or
	// of a model older still, and not drawn under them (see `probIsCurrent`).
	if (state.prob && !state.probRunning) {
		if (currentProb()) {
			box.append(el('span', {}, 'The probabilistic run drawn with them is of that model too.'));
		} else if (state.prob.rev !== state.results.rev) {
			box.append(el('span', {}, 'The probabilistic run is of a model older still, and is not drawn.'));
		}
	}
	if (!blocked) {
		const go = el('button', { className: 'primary', type: 'button' }, still ? 'Run again' : 'Run');
		go.addEventListener('click', () => runSimulation({ manual: true }));
		const actions = el('div', { className: 'stale-actions' }, go);
		// Run brings back the one run, and a sample drawn of the model as it
		// was is not drawn under it: the way to the spread again is beside it.
		if (currentProb()) {
			const again = el('button', {
				className: 'ghost', type: 'button',
				title: 'A new sample, of the model as it now is, with the settings of the last one',
			}, 'Probabilistic\u2026');
			again.addEventListener('click', () => openProbabilistic());
			actions.append(again);
		}
		box.append(actions);
	}
	return box;
}

/**
 * Empties the chart pane and the table of everything that belonged to the
 * results just discarded: the filter, the picker, the legend, the unit note,
 * the table and whatever notice sat in the chart's place. What is left is one
 * line saying the results are on their way, which `renderChart` replaces when
 * they arrive.
 */
/**
 * The line that stands where a result is not yet, and the way to one.
 *
 * The chart and the table show the same thing, from here, because they used to
 * show different things: the chart said why nothing was happening and offered
 * the button, and the table showed an empty panel. Two places that mean the
 * same thing are two places to keep in step.
 */
/**
 * What is drawn behind the lines of a sample, named for the line it is about:
 * the two centres do not share a spread, and the median's is not symmetric.
 */
function spreadBehind(keys) {
	if (state.chartSpread === 'bands') return ' with the percentile bands';
	if (state.chartSpread !== 'sem' && state.chartSpread !== 'sd') return ' on their own';
	const of = keys.filter((k) => k !== 'single');
	if (of.length > 1) return ' each with its own spread';
	if (of[0] === 'median') {
		return state.chartSpread === 'sem' ? ' with its own 95% interval'
			: ' with the middle 68% of them';
	}
	return state.chartSpread === 'sem' ? ' with ± 1.96 standard errors'
		: ' with ± one standard deviation';
}

/** And which lines are through them. A list rather than a name, since any combination can be up. */
function describeLines(sample = null) {
	const on = sample ? sampleLines(sample) : linesOn();
	const keys = on.map((l) => l.key);
	if (keys.length === 1 && keys[0] === 'single') {
		return `held — the line is ${runName('this model’s own single run')}`;
	}
	const names = on.map((l) => (l.key === 'single' ? runName('this model’s own run') : `the ${l.name}`));
	const list = names.length === 1 ? names[0]
		: `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
	return `as ${list}${spreadBehind(keys)}`;
}

/**
 * What the chart shows, for the caption of a picture of it, where that is more
 * than the model's one run: a sample, the scenarios, the run beside.
 */
function chartSays() {
	const says = [];
	const prob = currentProb();
	const scenarios = shownScenarioRuns({ hidden: false });
	if (prob) {
		const on = showingSample();
		says.push(`${prob.iterations.toLocaleString('en-US')} realisations ${!on ? describeLines()
			: `${showingScatter() ? 'one against another' : 'as a distribution'}, at one time`}`);
		if (!on && state.chartSpread === 'bands') {
			const all = bandPairs(prob.quantiles ?? []).map((pair) => pair.map((p) => `${Math.round(p * 1000) / 10}`).join('–'));
			if (all.length) says[0] += `, ${all.join('% and ')}%`;
		}
		if (prob.screen) says.push('over the categories kept');
	} else if (scenarios.length) {
		says.push(`the scenarios ${[ed.activeScenario(state.raw), ...scenarios.map((e) => e.name)]
			.filter((name) => !state.hiddenScenarios.has(name)).join(', ')}`);
	}
	if (storedBeside(state.results)?.common) says.push(`with ${besideName()} beside it, dash-dotted`);
	return says.join(', ');
}

/** What the Chart and the Table each show of the realisations, which they have a choice of their own for. */
const sampleShown = () => ({
	'#chart-what': state.chartMode === 'dist' ? 'as a distribution at one time'
		: state.chartMode === 'scatter' ? 'one against another, a point per realisation'
			: describeLines(),
	'#table-what': state.tableMode === 'at' ? 'a row for each, at one time' : {
		median: 'as their median over time',
		mean: 'as their mean over time',
		realisation: `number ${(state.tableReal + 1).toLocaleString()} of them over time`,
		run: 'but this table is of the model’s own run',
		raw: 'a column for each, over time',
	}[tableSeriesNow()],
});

/**
 * What produced what is on screen, on the Chart and the Table.
 *
 * A chart of five curves and a chart of five medians with their spread behind
 * them look alike from across a desk, and which of them it is changes what
 * every line on it means. The tabs were built when a run was one thing; there
 * are four kinds now -- nothing yet, a deterministic run, a probabilistic one,
 * and one realisation of a probabilistic one replayed -- and the reader has to
 * be able to see which without remembering what they last pressed.
 *
 * Said in the corner of each view rather than in a notice: it is a standing
 * fact about what is there, not news.
 */
function renderRunKind() {
	const r = state.results;
	const prob = currentProb();
	const words = [];
	// What is shown of the realisations, which the chart and the table each have
	// a choice of their own for.
	let shown = null;
	/*
	  No result yet: this line says nothing at all. pendingResults() fills the
	  body of both views with that fact, and says why it is so and offers the
	  button. A line above it repeating the bare fact is the fact twice, the
	  first time without the one control that could act on it.
	*/
	if (!r) {
		// Unless there is a run beside -- an assessment's, or one kept or
		// opened here -- which is then what the body holds, and a chart that
		// is not this model's answer has to say whose it is.
		const run = shownBeside();
		const view = storedView();
		const name = besideName(run, { start: true });
		if (view && !view.outputs.length) {
			words.push(`${name} saved nothing this model has`);
		} else if (view && storedTimeFits(view)) {
			words.push(run.source === 'ecolego' ? `${name}, from ${run.file}` : name,
				`${view.outputs.length.toLocaleString()} series over ${view.t.length.toLocaleString()} times`);
			// A probabilistic one is drawn as a sample is: its lines through
			// its bands.
			if (view.prob) {
				words.push(`${view.prob.iterations.toLocaleString()} realisations, drawn ${describeLines(view.prob)}`);
			}
			words.push('run the model to see the two together');
		} else if (view) {
			words.push(storedTimeNote(view, 'shown'));
		}
	} else if (r.replayed != null) {
		words.push(...(r.replayed.tornado
			? [r.replayed.of ?? `Run ${r.replayed.index + 1} of the tornado`,
				'one run of the tornado, integrated again with the rest at the model’s own values']
			: [runName().replace(/^r/, 'R'), 'of the probabilistic run, integrated again on its own values']));
		// The sample is there still, and what is drawn through it or listed may
		// be of that and not of this one.
		if (prob) {
			const all = `${prob.iterations.toLocaleString()} realisations`;
			shown = sampleShown();
			shown['#chart-what'] = `with the ${all} ${shown['#chart-what']}`;
			shown['#table-what'] = state.tableMode === 'time' && tableSeriesNow() === 'run' ? ''
				: `but this table is of the ${all}, ${shown['#table-what']}`;
			words.push(shown);
		}
	} else if (prob) {
		shown = sampleShown();
		words.push(`${prob.iterations.toLocaleString()} realisations`, shown);
		if (prob.screen) words.push('over the categories kept');
		// An app's own: of the series its parts show, at the percentiles they read.
		if (prob.app) words.push('sampled by the app, over the series it shows');
		// The one case where a sample is not reported where a single run is.
		if (!sameTimes(prob.t, r.t)) {
			words.push(`on the model’s grid of ${prob.t.length.toLocaleString()} times, `
				+ 'since the solver’s own points differ in every realisation');
		}
	} else {
		const beside = shownScenarioRuns({ hidden: false });
		words.push(beside.length
			? `${beside.length + 1} scenarios, a deterministic run of each`
			: 'One deterministic run');
		if (r.outputs?.length) {
			words.push(`${r.outputs.length.toLocaleString()} series over `
				+ `${r.t.length.toLocaleString()} times`);
		}
	}
	// And Ecolego's beside it, where the file brought one.
	if (r && storedBeside(r)?.common) {
		const beside = storedBeside(r);
		// A probabilistic one is a line through a spread, and says which line.
		const band = beside.prob ? bandText(beside.prob.quantiles) : null;
		words.push(beside.prob
			? `with ${besideName()} beside it — the ${besideStatistic()} of its `
				+ `${beside.prob.iterations.toLocaleString()} realisations dash-dotted`
				+ (band ? `, between the thin lines of its ${band} band` : '')
			: `with ${besideName()} beside it, dash-dotted`);
	}
	// A preview is not an ordinary run and must not read as one: the model on
	// screen is not the model these numbers came from.
	// What the results on screen were run at, from the results themselves:
	// `state.preview` is what the run in flight was asked for.
	const at = r?.preview ?? null;
	if (at?.from === 'app') {
		const n = at.changes?.length ?? 0;
		words.push(`at the app’s controls, ${n} away from the model’s value`
			+ `${n === 1 ? '' : 's'} — the model still holds its own`);
	} else if (at) {
		words.push(`at ${valuesSaid(at)} — the model still holds its own`);
	}
	// A sample held and not drawn: of a model before the run on screen, so
	// its bands would be under a line they do not belong to. Said rather than
	// left to vanish -- it was a thousand runs, and it is still in memory
	// until it is discarded or drawn again.
	const notDrawn = r && !prob && state.prob && !state.probRunning && state.prob.rev !== r.rev;
	if (notDrawn) {
		words.push('the probabilistic run is of an earlier model and is not drawn — '
			+ 'Analyse ▾ → Probabilistic… runs it again');
	} else if (r && !prob && ed.hasDistributions(state.raw)) {
		// What else could be here, where something could. A probabilistic run
		// is the thing a reader does not know is possible until it is offered.
		words.push('this model has distributions — Analyse ▾ → Probabilistic… draws the spread');
	}
	for (const id of ['#chart-what', '#table-what']) {
		const node = $(id);
		if (node) node.textContent = words.map((w) => (w === shown ? shown[id] : w)).filter(Boolean).join(' · ');
	}
	// And the way to be rid of it, which belongs beside the line that says it
	// is there.
	for (const id of ['#chart-discard', '#table-discard']) {
		const b = $(id);
		if (!b) continue;
		b.hidden = !prob && !notDrawn;
		b.title = 'Throw the realisations away: the bands, the histograms and the '
			+ 'sensitivities go with them, and the memory they are held in is returned. '
			+ 'The model is not touched.';
	}
}

function pendingResults() {
	const p = el('p', { className: 'hint results-pending' },
		state.autoRun
			? 'No results for this model yet. They appear here when it has run.'
			: 'No results for this model yet. Auto-run is off, so nothing will '
				+ 'happen until you ask for it.');
	// With the switch off, nothing is coming on its own: the way to a result
	// belongs in the place that says there is none.
	if (!state.autoRun) {
		const go = el('button', { className: 'primary', type: 'button' }, 'Run');
		go.addEventListener('click', () => runSimulation({ manual: true }));
		p.append(' ', go);
	}
	return p;
}

function clearResultsViews() {
	markNews(false);
	$('#pick-filter')?.replaceChildren();
	$('#picker')?.replaceChildren();
	// And the bars over the two views: what is picked, and how it is drawn,
	// are about results that are no longer there.
	for (const id of ['#pick-bar', '#table-pick-bar', '#chart-settings', '#table-settings']) {
		const bar = $(id);
		if (bar) { bar.replaceChildren(); bar.hidden = true; }
	}
	legendEntries = [];
	legendHeld = null;
	legendOver = null;
	const info = $('#pickinfo');
	if (info) info.textContent = '';
	const legend = $('#legend');
	if (legend) { legend.hidden = true; legend.replaceChildren(); }
	const warn = $('#unitwarn');
	if (warn) warn.hidden = true;
	const shell = $('.chart-shell');
	if (shell) {
		shell.querySelector('.empty-model')?.remove();
		shell.querySelector('.results-pending')?.remove();
		shell.append(pendingResults());
	}
	// The table says the same thing as the chart. It used to be emptied and
	// left blank, which reads as a program that has stopped rather than as a
	// model that has not been run -- and the way to a result was on the other
	// tab.
	const table = $('#table-body');
	if (table) table.replaceChildren(pendingResults());
	tableDirty = true;
	// And the footer's line, which is a view of the results like the rest of
	// these -- the one that was left behind when a model was replaced.
	clearStatus();
	renderRunKind();
	renderStaleness();
}

function renderResults() {
	// Nothing integrated yet. A probabilistic run lands here too, and it can
	// be the *first* thing a model is asked for -- press Probabilistic… on a
	// model that has never been run and this used to read `state.results.
	// outputs` of null and throw, which took the rest of the handler with it:
	// no bands, no statistics in the footer, and a chart still saying nothing
	// had run. The deterministic run that fills this in is started by
	// `acceptProbabilistic`; until it lands there is nothing to pick from --
	// unless the file brought Ecolego's, which is picked from in its place.
	const shown = shownRun();
	// Whether the views hold Ecolego's run on its own: see `restateStoredRun`.
	if (state.stored) state.stored.drawn = !state.results && !!shown;
	if (!shown) {
		renderChart();
		renderTable();
		renderStaleness();
		return;
	}
	// Keep the user's picks across runs where the labels still exist -- and
	// from Ecolego's stored run to the first run here, which reports the same
	// outputs under the same names.
	//
	// In the order they were picked: that is the order of the panels and of
	// the colours of lines picked one by one, and a re-run -- or a run set
	// beside -- that put them in the order the run reports them moved every
	// panel about.
	if (state.prevLabels) {
		const at = labelIndex(shown.outputs);
		const remapped = [];
		for (const old of state.selected) {
			const label = state.prevLabels[old];
			// By its new name where it was renamed since, and by its old one
			// where that rename was taken back.
			const i = at.get(state.pickNames.get(label)) ?? at.get(label);
			if (i !== undefined && remapped.length < MOST_CHARTED) remapped.push(i);
		}
		state.selected = [...new Set(remapped)];
		// A name is kept until a run has it: this may be the same run drawn
		// again, or one that was on its way when the block was renamed.
		for (const [was, now] of state.pickNames) if (at.has(now) || !at.has(was)) state.pickNames.delete(was);
	}
	followPicks();
	if (!state.selected.length) pickDefaultSeries();
	state.prevLabels = shown.outputs.map((o) => o.label);
	// A band over a quantity that does not vary with time is a flat line saying
	// only that it is flat. Where *everything* selected is one of those -- three
	// sampled parameters and an expression over them, which is what somebody
	// exploring distributions writes first -- the distribution is the picture,
	// and it is the one the tab opens on.
	//
	// Once per probabilistic run, so a reader who then chooses `over time`
	// keeps it for the rest of that run.
	const prob = currentProb();
	if (prob && state.probModeFor !== prob.runId) {
		state.probModeFor = prob.runId;
		if (allConstant()) state.chartMode = 'dist';
	}

	renderPicker();
	renderChart();
	renderTable();
	// Results arriving on the Chart or the Table turn the tree into their
	// picker, and results going leave it a tree. And a picker drawn for one
	// run is wrong for the next: its boxes hold that run's series, and a run
	// here after Ecolego's stored one reports them in another order.
	if (pickingInTree() !== treePicking || (treePicking && treeRun !== shownRun())) renderRail();
	// Last, because the table's panel is rebuilt wholesale and the notice
	// lives inside it.
	renderStaleness();
	if (state.tab === 'code') renderCode();
	peaksWindow?.refresh();
	refsWindow?.refresh();
}

/**
 * Has a rename carried into the names of the last run's lines, which is what a
 * pick is kept by: a block renamed while its line was on the chart is on it
 * still after the next run. All of the lines, because one may be picked off an
 * out-of-date chart after the rename. Asked for anew wherever the model is
 * another object.
 */
function followPicks() {
	followBeside(state.raw, { labels: () => state.prevLabels ?? [], now: state.pickNames },
		{ labels: () => state.search.only ?? [], now: state.search.names },
		{ labels: () => optNamesOf(state.optSetup), now: state.optNames },
		{ labels: () => state.runWarnings.map((w) => w.block), now: state.warnNames });
}

/**
 * Which outputs pass the chart's filter.
 *
 * A 2-D model runs to dozens of lines -- four nuclides across three landscape
 * objects in five compartments is sixty -- and picking eight of them out of a
 * wall of chips is the part that does not scale. The name pattern is the same
 * one the block search uses, wildcards and all, so there is one thing to learn
 * rather than two.
 */
function pickedOutputs() {
	const outs = shownRun().outputs;
	// The rule itself is in ./chart.js, where it can be tested without a
	// browser -- see `filterOutputs` there for what it is and what it used to
	// get wrong. *Probabilistic* is a constraint only while there is a sample
	// for it to be about.
	const held = state.pick.sample ? sampleHolds() : null;
	return filterOutputs(outs, { ...state.pick, among: held?.labels ?? null },
		ed.nameMatcher(state.pick.query))
		.map((i) => ({ o: outs[i], i }));
}

function pickFiltering() {
	const f = state.pick;
	return !!f.query.trim() || f.kinds.size > 0
		|| [...f.indices.values()].some((s) => s.size > 0)
		|| (!!f.sample && !!sampleHolds());
}

/** The search box, the kind chips and one row of chips per index list. */
function renderPickFilter() {
	const host = $('#pick-filter');
	const active = document.activeElement;
	const keep = active && (active.id === 'pick-search' || active.id === 'pick-pop-search')
		&& host.contains(active);
	const keepId = keep ? active.id : null;
	const caret = keep ? [active.selectionStart, active.selectionEnd] : null;
	// Which chip had the focus, if one did. Every chip in here is destroyed
	// and rebuilt on each render, so clicking one moved the focus to the body
	// -- and the next Tab started again from the top of the page, in the
	// middle of narrowing a list of two thousand lines down to four.
	const focused = !keep && active && host.contains(active) ? chipKey(active) : null;
	// The search box is the one control here that outlives a render: it has
	// a completion list hanging off it, and a list anchored to a field that is
	// destroyed on every keystroke is a list that is never open. Everything
	// else is rebuilt around it.
	const input = pickSearchBox();
	for (const child of [...host.children]) if (child !== input) child.remove();
	if (input.parentNode !== host) host.prepend(input);

	const outs = shownRun().outputs;
	const f = state.pick;
	if (input.value !== f.query) input.value = f.query;

	const chipRow = (label, chips) => el('div', { className: 'pick-filter-row' },
		el('span', { className: 'pick-filter-label' }, label),
		el('div', { className: 'search-kinds' }, chips));

	// Only what the sample holds -- the series the probabilistic run kept and
	// the parameters it varied, whose chips carry its mark -- the same chip
	// the block tree has. First, because after a sample it is the question
	// the rest are asked within.
	const held = sampleHolds();
	if (held) {
		const on = !!f.sample;
		const n = outs.filter((o) => held.labels.has(o.label)).length;
		const chip = el('button', {
			className: `search-chip search-chip-sample${on ? ' is-on' : ''}`, type: 'button',
			'aria-pressed': on ? 'true' : 'false',
			title: `Only the ${n.toLocaleString()} lines the probabilistic run has realisations `
				+ 'of: the series it kept and the parameters it varied.',
		}, sampleMark('kept'), `Probabilistic (${n.toLocaleString()})`);
		chip.dataset.chip = 'sample';
		chip.addEventListener('click', () => {
			f.sample = !on;
			state.pickChips = MAX_PICK_CHIPS;
			renderPicker();
		});
		host.append(chipRow('sample', [chip]));
	}

	// Kinds, in the order the outputs come in.
	const kinds = [...new Set(outs.map((o) => o.kind))];
	if (kinds.length > 1) {
		host.append(chipRow('kind', kinds.map((k) => {
			const on = f.kinds.has(k);
			const chip = el('button', {
				className: `search-chip${on ? ' is-on' : ''}`, type: 'button',
			// The same names the block list uses; `${k}s` turned
			// `index_operation` into `index_operations`, underscore and all.
			}, ed.KIND_LABEL[k] ?? `${k}s`);
			chip.dataset.chip = 'kind';
			chip.dataset.chipvalue = k;
			chip.addEventListener('click', () => {
				if (on) f.kinds.delete(k); else f.kinds.add(k);
				renderPicker();
			});
			return chip;
		})));
	}

	// One selector per index list any output carries -- per *group* of lists,
	// since a sub-set and the list it is cut from ask the same question -- and
	// the chips behind it, in a popover, for the indices that actually appear
	// in the results. They used to be drawn in the open, one row per list:
	// one assessment model in the corpus carries sixteen lists, one of them
	// 353 flow paths long, and the rows filled the panel below the fold before the
	// picker or the chart was reached. A selector says what is filtered and
	// by how much in three words; the chips are there when one is opened.
	const perList = new Map();
	for (const o of outs) {
		(o.dims ?? []).forEach((d, at) => {
			if (!perList.has(d)) perList.set(d, new Set());
			perList.get(d).add(o.index?.[at]);
		});
	}
	const groups = filterGroups(state.raw?.index_lists ?? [], perList.keys());
	f.groups = groups;
	const selectors = [];
	for (const [group, lists] of groups) {
		// The indices, in the order the outputs carry them, once each.
		const values = [];
		const seen = new Set();
		for (const list of lists) {
			for (const v of perList.get(list) ?? []) {
				if (!seen.has(v)) { seen.add(v); values.push(v); }
			}
		}
		// A list with one index is no choice to offer.
		if (values.length < 2) continue;
		if (!f.indices.has(group)) f.indices.set(group, new Set());
		const allowed = f.indices.get(group);
		const isOpen = state.pickOpen === group;
		const wrap = el('div', { className: `pick-group${isOpen ? ' is-open' : ''}` });
		const label = allowed.size === 0 ? group
			: allowed.size === 1 ? `${group} · ${[...allowed][0]}`
				: `${group} · ${allowed.size} of ${values.length}`;
		const button = el('button', {
			className: `pick-group-btn${allowed.size ? ' is-on' : ''}`, type: 'button',
			title: `${lists.length > 1
				? `${lists.join(', ')} share their indices, so they are filtered together. `
				: ''}${values.length} ${values.length === 1 ? 'index' : 'indices'} in the results`
				+ `${allowed.size ? `; ${allowed.size} chosen` : ''}.`,
			'aria-expanded': String(isOpen),
			'aria-haspopup': 'true',
		}, el('span', { className: 'pick-group-name' }, label),
		el('span', { className: 'pick-group-caret' }, '▾'));
		button.dataset.chip = 'group';
		button.dataset.chipvalue = group;
		button.addEventListener('click', () => {
			state.pickOpen = isOpen ? null : group;
			state.pickPopQuery = '';
			renderPickFilter();
		});
		wrap.append(button);
		if (isOpen) wrap.append(pickPopover(group, lists, values, allowed));
		selectors.push(wrap);
	}
	if (selectors.length) {
		host.append(el('div', { className: 'pick-filter-row' },
			el('span', { className: 'pick-filter-label' }, 'index'),
			el('div', { className: 'pick-groups' }, selectors)));
	}
	// A popover hangs from the left edge of its selector unless that would
	// run it off the right of the panel, in which case it hangs from the
	// right edge instead. Measured, since the selector's place is the
	// wrapping's to decide.
	const pop = host.querySelector('.pick-pop');
	if (pop) {
		const room = host.getBoundingClientRect().right;
		if (pop.getBoundingClientRect().right > room - 4) pop.classList.add('is-right');
	}
	installPickPopoverClosers();

	// Acting on what the filter found: the fastest way to chart "these four".
	const shown = pickedOutputs();
	const actions = el('div', { className: 'pick-filter-actions' });
	const showAll = el('button', {
		className: 'ghost', type: 'button',
		disabled: !shown.length,
		title: `Chart the first ${MOST_LINES} of them`,
	}, `Show these (${Math.min(shown.length, MOST_LINES)})`);
	showAll.addEventListener('click', () => {
		state.selected = shown.slice(0, MOST_LINES).map(({ i }) => i);
		pickChanged();
	});
	const none = el('button', { className: 'ghost', type: 'button' }, 'Show none');
	none.addEventListener('click', () => {
		state.selected = [];
		pickChanged();
	});
	actions.append(showAll, none);
	if (pickFiltering()) {
		const clear = el('button', { className: 'ghost', type: 'button' }, 'Clear filter');
		clear.addEventListener('click', clearPickFilter);
		actions.append(clear);
	}
	host.append(actions);

	if (keep) {
		const back = keepId === 'pick-search' ? input : host.querySelector('#pick-pop-search');
		back?.focus();
		if (caret && back) back.setSelectionRange(caret[0], caret[1]);
	} else {
		focusChip(host, focused);
	}
}

function clearPickFilter() {
	state.pick.query = '';
	state.pick.kinds.clear();
	for (const s of state.pick.indices.values()) s.clear();
	state.pick.sample = false;
	renderPicker();
}

/**
 * The chart's search box, made once. It completes over the names in the run's
 * outputs -- the blocks and the indices the labels are made of -- so what
 * there is to find can be seen rather than remembered.
 */
let pickSearch = null;
function pickSearchBox() {
	if (pickSearch) return pickSearch;
	const input = el('input', {
		type: 'search', id: 'pick-search', className: 'search-input',
		value: '', spellcheck: false,
		placeholder: 'Find a line — try Soil, or *I-129*',
		'aria-label': 'Find a line',
		title: 'Matches anywhere in the label. With * or ? it is a pattern over '
			+ 'the whole label: * any run of characters, ? exactly one. As you type '
			+ 'it lists the blocks and indices there are to find; Ctrl-Space or ↓ '
			+ 'lists them all.',
	});
	input.addEventListener('input', () => {
		state.pick.query = input.value;
		// A new filter is a new list, so it starts at the first page of chips.
		state.pickChips = MAX_PICK_CHIPS;
		renderPicker();
	});
	input.addEventListener('keydown', (e) => {
		// With the list open, Escape is the list's to close; and here it is
		// taken where there is something to take off.
		if (e.key !== 'Escape' || completionIsOpen(input) || !pickFiltering()) return;
		e.preventDefault();
		clearPickFilter();
	});
	attachCompletion(input, searchLook(() => shownRun()?.outputs ?? []));
	pickSearch = input;
	return input;
}

/** Past this many indices the popover gets a box to find one by. */
const PICK_POP_SEARCH_FROM = 12;

/**
 * The chips of one index group, under its selector.
 *
 * All the indices the results carry for these lists, each a chip that is on
 * or off; a search box when there are more than fit a glance, since 353 flow
 * paths is a list nobody scans; and All, None and a way out.
 */
function pickPopover(group, lists, values, allowed) {
	const pop = el('div', { className: 'pick-pop', role: 'dialog', 'aria-label': `${group} filter` });
	const head = el('div', { className: 'pick-pop-head' },
		el('b', {}, group),
		lists.length > 1
			? el('span', { className: 'pick-pop-also' },
				`also ${lists.filter((l) => l !== group).join(', ')}`)
			: null);
	const all = el('button', { className: 'ghost', type: 'button', title: 'Choose every index listed here' }, 'All');
	all.addEventListener('click', () => {
		for (const v of values) allowed.add(v);
		renderPicker();
	});
	const none = el('button', { className: 'ghost', type: 'button', title: 'Choose none: no constraint on this list' }, 'None');
	none.addEventListener('click', () => { allowed.clear(); renderPicker(); });
	const close = el('button', { className: 'ghost pick-pop-close', type: 'button', title: 'Close (Esc)', 'aria-label': 'Close' }, '×');
	close.addEventListener('click', () => { state.pickOpen = null; renderPickFilter(); });
	head.append(el('span', { className: 'spacer' }), all, none, close);
	pop.append(head);

	let shown = values;
	if (values.length > PICK_POP_SEARCH_FROM) {
		const q = state.pickPopQuery ?? '';
		const search = el('input', {
			type: 'search', className: 'search-input pick-pop-search', value: q,
			placeholder: `Find among ${values.length}`, spellcheck: false, id: 'pick-pop-search',
			'aria-label': `Find in ${group}`,
		});
		search.addEventListener('input', () => {
			state.pickPopQuery = search.value;
			renderPickFilter();
		});
		pop.append(search);
		const needle = q.trim().toLowerCase();
		if (needle) shown = values.filter((v) => String(v).toLowerCase().includes(needle));
	}
	const chips = el('div', { className: 'search-kinds pick-pop-chips' });
	for (const v of shown) {
		const on = allowed.has(v);
		const chip = el('button', { className: `search-chip${on ? ' is-on' : ''}`, type: 'button' }, v);
		chip.dataset.chip = group;
		chip.dataset.chipvalue = v;
		chip.addEventListener('click', () => {
			if (on) allowed.delete(v); else allowed.add(v);
			renderPicker();
		});
		chips.append(chip);
	}
	if (!shown.length) chips.append(el('span', { className: 'hint' }, 'Nothing matches.'));
	pop.append(chips);
	return pop;
}

/**
 * A popover closes on Escape and on a click anywhere outside it -- installed
 * once, on the document, since the popover itself is rebuilt on every render.
 */
let pickClosersInstalled = false;
function installPickPopoverClosers() {
	if (pickClosersInstalled) return;
	pickClosersInstalled = true;
	document.addEventListener('pointerdown', (ev) => {
		if (!state.pickOpen) return;
		if (ev.target.closest?.('.pick-group')) return;
		state.pickOpen = null;
		renderPickFilter();
	}, true);
	document.addEventListener('keydown', (ev) => {
		if (ev.key !== 'Escape' || !state.pickOpen) return;
		// Taken, as a menu's is (see ./menu.js).
		ev.preventDefault();
		const was = state.pickOpen;
		state.pickOpen = null;
		renderPickFilter();
		// Back to the selector, so the keyboard is not dropped on the body.
		focusChip($('#pick-filter'), { chip: 'group', value: was });
	});
}

/**
 * How many chips the picker draws at once.
 *
 * A landscape model reports thousands of outputs -- one per block per nuclide
 * per landscape object -- and the picker drew a button for every one of them,
 * on every keystroke in the filter box above it. Nobody reads the two
 * thousandth chip: the filter is how a line is found in a list that long, and
 * the filter is what the typing is for.
 */
const MAX_PICK_CHIPS = 300;

function renderPicker() {
	// A scenario run beside the selected one may be in first: there is
	// nothing to pick from until that is.
	if (!shownRun()) return;
	const box = $('#picker');
	keepKeyboard(box);
	const outs = shownRun().outputs;
	// Folded away, the chips are not drawn: they are a filter over every series
	// in the run, a third of a million on an assessment, and every tick in the
	// tree comes through here.
	if (!state.chartOpts.find) {
		box.replaceChildren();
		$('#pickinfo').textContent = state.selected.length >= MOST_CHARTED
			? `${MOST_CHARTED.toLocaleString()} series picked (the most there can be)`
			: `${state.selected.length.toLocaleString()} of ${outs.length.toLocaleString()} series picked`;
		renderPickBars();
		return;
	}
	renderPickFilter();
	box.replaceChildren();
	const all = pickedOutputs();
	if (!outs.length) {
		box.append(el('p', { className: 'hint' },
			'This model has no blocks that produce a value yet.'));
	} else if (!all.length) {
		box.append(el('p', { className: 'hint' }, 'No output matches the filter.'));
	}
	// A chart line always has its chip, wherever it falls in the list: it is
	// one way to switch it off again.
	const picked = new Set(state.selected);
	const room = state.pickChips ?? MAX_PICK_CHIPS;
	const shown = all.length <= room
		? all
		: [
			...all.slice(0, room),
			...all.slice(room).filter(({ i }) => picked.has(i)),
		];
	// Which lines the sample holds, so a chip says before it is clicked whether
	// it will draw a spread or a single curve.
	const held = sampleHolds()?.labels ?? null;
	shown.forEach(({ o, i }) => {
		const on = state.selected.includes(i);
		const full = !on && state.selected.length >= MOST_CHARTED;
		const which = held?.get(o.label) ?? null;
		const b = el('button', {
			className: `pick${which ? ` has-sample is-${which}` : ''}`, type: 'button', disabled: full,
			title: full
				? `At most ${MOST_CHARTED.toLocaleString()} series can be picked; clear some first.`
				: `${o.label}${o.unit ? ` (${o.unit})` : ''}`
					+ (which === 'varied' ? ' — varied by the probabilistic run'
						: which ? ' — kept by the probabilistic run' : ''),
		}, el('span', { className: 'series-swatch dot' }), o.label, which ? sampleMark(which) : null);
		b.setAttribute('aria-pressed', String(on));
		b.dataset.out = String(i);
		// The line it is drawn with, as the chart drew it: a block's lines
		// wear their indices' colours, so a chip cannot work its colour out
		// from where it is in the list.
		const look = on ? state.looks.get(i) : null;
		if (look) {
			b.style.setProperty('--swatch', look.stroke);
			paintSwatch(b.querySelector('.dot'), look);
		}
		b.addEventListener('click', () => {
			const at = state.selected.indexOf(i);
			if (at >= 0) state.selected.splice(at, 1);
			else if (state.selected.length < MOST_CHARTED) state.selected.push(i);
			pickChanged();
		});
		box.append(b);
	});
	if (all.length > shown.length || room > MAX_PICK_CHIPS) {
		const left = all.length - Math.min(room, all.length);
		const more = el('button', { className: 'ghost pick-more', type: 'button' },
			left ? `${left.toLocaleString()} more — show them` : 'Show fewer');
		more.addEventListener('click', () => {
			state.pickChips = left ? all.length : MAX_PICK_CHIPS;
			renderPicker();
		});
		box.append(more);
	}
	const filtered = state.chartOpts.find && pickFiltering() ? `, ${all.length} of ${outs.length} listed` : '';
	$('#pickinfo').textContent = state.selected.length >= MOST_CHARTED
		? `${MOST_CHARTED.toLocaleString()} series picked (the most there can be)${filtered}`
		: `${state.selected.length.toLocaleString()} of ${outs.length.toLocaleString()} series picked${filtered}`;
	renderPickBars();
}

// --- what is picked, and how it is drawn ----------------------------------------

/**
 * Where each index stands in its list, for a run: the colour a line with no
 * named one takes. Worked out once per run (see `indexOrder`).
 */
const orderCache = new WeakMap();
function orderOf(r) {
	// By the run's list, which runs of the same model share (`listOutputs` in ../sim/byblock.js).
	const key = r.outputs ?? r;
	let o = orderCache.get(key);
	if (!o) orderCache.set(key, (o = indexOrder(r.outputs)));
	return o;
}

/**
 * Where each label is in a run's list: label to number, the last where two
 * share one. Made once a list, and shared by the runs that share it: the Chart
 * and the Table made one at every drawing while a run was beside the one shown,
 * on an assessment's 688,922 outputs a third of a second the first time and a
 * tenth each time after. Read, never written.
 */
const labelCache = new WeakMap();
function labelIndex(list) {
	let m = labelCache.get(list);
	if (!m) labelCache.set(list, (m = new Map(list.map((o, k) => [o.label, k]))));
	return m;
}

/**
 * Every block's series in a run: block -> `{ dims, items: [{ i, index }] }`,
 * in the run's order. What the tree's boxes tick and its index rows list --
 * once per run, since an assessment's run is a third of a million series and
 * the tree asks about one block at a time.
 */
const blockSeriesCache = new WeakMap();
function seriesByBlock(r) {
	const key = r.outputs ?? r;
	let m = blockSeriesCache.get(key);
	if (m) return m;
	m = new Map();
	r.outputs.forEach((o, i) => {
		const block = o.block ?? o.label;
		let e = m.get(block);
		if (!e) m.set(block, (e = { dims: o.dims ?? [], items: [] }));
		e.items.push({ i, index: o.index ?? [] });
	});
	blockSeriesCache.set(key, m);
	return m;
}

/** Whether the tree is where the chart's lines are picked: beside the Chart and the Table. */
function pickingInTree() {
	return (state.tab === 'chart' || state.tab === 'table') && !!shownRun();
}

/**
 * After what is picked has changed, from anywhere: the chart, the table, the
 * bars above them and the tree's boxes. What is on screen is no longer the
 * saved view it may have been.
 */
function pickChanged() {
	state.chartOpts.view = null;
	renderPicker();
	renderChart();
	renderTable();
	if (pickingInTree()) renderRail();
}

/**
 * Puts these series on, or takes them off: off when every one of them is
 * already on, on otherwise -- and with Alt, these and nothing else, the way a
 * plain click in the Data Browser shows one dataset.
 */
function toggleSeries(indices, ev = null) {
	if (!shownRun() || !indices.length) return;
	const on = new Set(state.selected);
	let next;
	if (ev?.altKey) next = [...new Set(indices)];
	else if (indices.every((i) => on.has(i))) {
		const off = new Set(indices);
		next = state.selected.filter((i) => !off.has(i));
	} else {
		next = [...state.selected];
		for (const i of indices) if (!on.has(i)) { on.add(i); next.push(i); }
	}
	if (next.length > MOST_CHARTED) {
		flash(`At most ${MOST_CHARTED.toLocaleString()} series can be picked at once; `
			+ `${(next.length - MOST_CHARTED).toLocaleString()} were left off.`, 'warn');
		next = next.slice(0, MOST_CHARTED);
	}
	state.selected = next;
	pickChanged();
}

/**
 * Makes a block one of the model's endpoints, or takes it off the list -- the
 * list the *Which endpoints to keep* dialog edits, so both say the same.
 *
 * Only this block's name is added or taken out: anything else the list holds
 * -- an imported file's own entries, which may name parameters -- is left as
 * the file had it. Saved with the model and undoable, and not a reason to run
 * again, since which series a run keeps changes no number.
 */
function toggleEndpoint(name) {
	const stored = Array.isArray(state.raw.simulation?.endpoints)
		? state.raw.simulation.endpoints.map(String) : [];
	const on = ed.endpoints(state.raw).includes(name);
	const next = on ? stored.filter((n) => n !== name) : [...stored, name];
	if (ed.setEndpoints(state.raw, next)) {
		modelChanged({
			layoutOnly: true,
			label: on ? `Take ${name} off the endpoints` : `Make ${name} an endpoint`,
		});
	}
}

/**
 * What the tree needs to be the chart's picker, or null where it is not: see
 * `renderBlockTree` in ./tree.js.
 */
function pickHooks() {
	if (!pickingInTree()) return null;
	const r = shownRun();
	const byBlock = seriesByBlock(r);
	// The series a box stands for are numbered in this run. Should another be
	// on screen by the time one is ticked, the box is about a run that is not
	// there, so the tree is drawn again for the one that is and the tick is
	// not taken.
	const live = () => {
		if (shownRun() === r) return true;
		renderRail();
		return false;
	};
	const on = new Set(state.selected);
	const endpoints = ed.endpoints(state.raw).filter((n) => byBlock.has(n));
	const starred = new Set(ed.endpoints(state.raw));
	return {
		chartedBlocks: new Set(state.selected.map((i) => r.outputs[i]?.block).filter(Boolean)),
		seriesOf: (name) => byBlock.get(name) ?? null,
		tickOf: (indices, single) => {
			let n = 0;
			for (const i of indices) if (on.has(i)) n += 1;
			return {
				state: n === 0 ? 'none' : n === indices.length ? 'all' : 'some',
				single: single != null,
				look: single != null && on.has(single) ? state.looks.get(single) ?? null : null,
			};
		},
		toggle: (indices, ev) => { if (live()) toggleSeries(indices, ev); },
		toggleBlocks: (names, ev) => {
			if (live()) toggleSeries(names.flatMap((n) => (byBlock.get(n)?.items ?? []).map((it) => it.i)), ev);
		},
		endpoints,
		// Every block whose star is filled, run or no run: what the star
		// beside Collapse narrows the tree to.
		starred,
		isEndpoint: (name) => starred.has(name),
		canStar: (b) => ed.canBeEndpoint(b.kind),
		star: (name) => toggleEndpoint(name),
		// The peaks and totals the model asks for: which series of this run
		// each is, or null for one the run has not got.
		peaks: peaksOf(state.raw).filter((d) => d?.name).map((d) => {
			const i = labelIndex(r.outputs).get(String(d.name));
			return { name: String(d.name), i: r.outputs[i]?.kind === 'derived' ? i : null };
		}),
		editPeaks: () => openPeaks(),
	};
}

/**
 * The tree's boxes, after the chart has drawn: a series that is on shows the
 * line it was drawn with, and that is only known once it has been. Only the
 * rows that show one are touched, rather than the tree drawn again.
 */
function refreshPickTicks() {
	const paint = (box, holder) => {
		const i = Number(holder?.dataset.out);
		const look = Number.isInteger(i) ? state.looks.get(i) : null;
		if (look) paintSwatch(box, look);
	};
	for (const box of document.querySelectorAll('#blocklist .ttick-swatch')) paint(box, box.closest('[data-out]'));
	// The chips of series picked on their own, above the chart and the table,
	// and the drawer's chips that are on.
	for (const box of document.querySelectorAll('.pick-chip-name[data-out] .series-swatch')) {
		paint(box, box.closest('[data-out]'));
	}
	for (const chip of document.querySelectorAll('#picker .pick[data-out][aria-pressed="true"]')) {
		const look = state.looks.get(Number(chip.dataset.out));
		if (!look) continue;
		chip.style.setProperty('--swatch', look.stroke);
		paintSwatch(chip.querySelector('.dot'), look);
	}
}

/**
 * Selects a block, which reveals it in the tree and shows it in the
 * Information view: what clicking a block's chip above the chart does.
 */
function revealBlock(name) {
	const found = ed.findBlock(state.raw, name);
	if (!found) {
		// A peak or a total, which is a row of the tree's own section.
		if (!peaksOf(state.raw).some((d) => d?.name === name)) return;
		revealPane('left');
		state.tree.peaksClosed = false;
		renderRail();
		const row = [...$('#blocklist').querySelectorAll('[data-key]')].find((n) => n.dataset.key === peakKey(name));
		row?.scrollIntoView({ block: 'nearest' });
		return;
	}
	setSelection({ kind: found.kind, name }, [name]);
}

/** How many blocks the bar above the chart names before it counts the rest. */
const BAR_CHIPS = 14;

/** The bars above the Chart and the Table, and the chart's settings. */
/** Whether the rows above the chart were last drawn for a picture of the sample. */
let barsForSample = false;

function renderPickBars() {
	barsForSample = showingSample();
	renderPickBar($('#pick-bar'), 'chart');
	renderPickBar($('#table-pick-bar'), 'table');
	renderChartSettings();
	renderTableSettings();
}

/**
 * What is picked, said above the chart or the table: a chip per block, with
 * how many of its series and a way to take it off, and for a block with more
 * than one index list on the chart, how it is drawn. Then the ways to change
 * it that are not the tree: *Find lines…* across blocks, the layout, the saved
 * views, and clearing it.
 */
function renderPickBar(host, where) {
	if (!host) return;
	keepKeyboard(host);
	host.replaceChildren();
	const r = shownRun();
	host.hidden = !r;
	if (!r) return;
	const outs = r.outputs;
	const groups = new Map();
	for (const i of state.selected) {
		const o = outs[i];
		if (!o) continue;
		const block = o.block ?? o.label;
		if (!groups.has(block)) groups.set(block, []);
		groups.get(block).push(i);
	}
	const all = seriesByBlock(r);
	const chips = el('div', { className: 'pick-chips' });
	if (!groups.size) {
		chips.append(el('span', { className: 'hint' },
			`Nothing is picked. Tick blocks ${treePlace()} to ${where === 'chart' ? 'chart' : 'tabulate'} `
			+ 'them, or use Find lines… to search the series.'));
	}
	let n = 0;
	for (const [block, items] of groups) {
		if (n++ >= BAR_CHIPS) {
			chips.append(el('span', { className: 'hint' },
				`and ${(groups.size - BAR_CHIPS).toLocaleString()} more blocks`));
			break;
		}
		const total = all.get(block)?.items.length ?? items.length;
		const one = items.length === 1;
		const name = one ? outs[items[0]].label : block;
		const go = el('button', {
			type: 'button', className: 'pick-chip-name',
			title: `${name} — click to find it in the tree`,
		});
		// A series picked on its own shows the line it is drawn with -- known
		// once the chart has drawn it, which repaints this (`refreshPickTicks`).
		if (one) {
			go.dataset.out = String(items[0]);
			const look = state.looks.get(items[0]);
			const sw = el('span', { className: 'series-swatch' });
			go.append(look ? paintSwatch(sw, look) : sw);
		}
		go.append(el('span', { className: 'pick-chip-label' }, name));
		if (!one) {
			go.append(el('span', { className: 'pick-chip-count' },
				items.length === total ? total.toLocaleString() : `${items.length.toLocaleString()} of ${total.toLocaleString()}`));
		}
		go.addEventListener('click', () => revealBlock(block));
		const x = el('button', {
			type: 'button', className: 'pick-chip-x', 'aria-label': `Take ${name} off`, title: 'Take it off',
		}, '×');
		x.addEventListener('click', () => {
			const drop = new Set(items);
			state.selected = state.selected.filter((i) => !drop.has(i));
			pickChanged();
		});
		chips.append(el('span', { className: 'pick-chip' }, go, x));
		if (where === 'chart' && !one) {
			const how = blockChoices(r, block, items);
			if (how) chips.append(how);
		}
	}
	host.append(chips);

	const tools = el('div', { className: 'pick-tools' });
	if (where === 'chart' && !showingSample()) tools.append(layoutToggle());
	const find = el('button', {
		type: 'button', className: `ghost pick-find${state.chartOpts.find ? ' is-on' : ''}`,
		'aria-pressed': String(state.chartOpts.find),
		title: 'Every series as a chip, with a search across blocks and a filter by index: '
			+ 'the way to put “I-129 everywhere” on in one go.',
	}, 'Find lines…');
	find.addEventListener('click', () => {
		state.chartOpts.find = !state.chartOpts.find;
		placeDrawer();
		// Drawn on the way open, since nothing draws it while it is folded.
		renderPicker();
		if (state.chartOpts.find) $('#pick-search')?.focus();
	});
	tools.append(find);
	const peaks = el('button', { type: 'button', className: 'ghost', 'aria-haspopup': 'dialog' }, 'Peaks and totals…');
	peaks.addEventListener('click', () => openPeaks());
	tools.append(peaks);
	if (where === 'chart') {
		const refs = el('button', { type: 'button', className: 'ghost', 'aria-haspopup': 'dialog' }, 'Limits and data…');
		refs.addEventListener('click', () => openReferences());
		tools.append(refs, viewsButton());
	}
	if (state.selected.length) {
		const clear = el('button', { type: 'button', className: 'ghost', title: 'Take everything off' }, 'Clear');
		clear.addEventListener('click', () => { state.selected = []; pickChanged(); });
		tools.append(clear);
	}
	tools.append(infoButton(`panel:${where}-pick`, () => panelTopic(where === 'chart' ? 'chart' : 'table')));
	host.append(tools);
}

/**
 * For a block with more than one index list, on the chart: which list its
 * lines are, and for each of the others with more than one index picked, a
 * panel per index, the sum over them, or one of them. See `describeBlock`.
 */
function blockChoices(r, block, items) {
	const choice = state.chartOpts.split.get(block) ?? {};
	const info = describeBlock(r.outputs, block, items, choice);
	if (info.scalar || info.dims.length < 2) return null;
	const box = el('span', { className: 'pick-how' });
	const keep = (next) => {
		state.chartOpts.split.set(block, next);
		state.chartOpts.view = null;
		renderChart();
		renderPickBars();
	};
	const linesBy = el('select', { 'aria-label': `What the lines of ${block} are` },
		...info.dims.map((d) => el('option', { value: d, selected: d === info.lines }, d)));
	linesBy.addEventListener('change', () => keep({ ...choice, lines: linesBy.value }));
	box.append(el('span', { className: 'pick-how-word' }, 'lines'), linesBy);
	for (const x of info.others) {
		if (x.values.length <= 1) continue;
		// The indices' own names are values here too, so they go in with a mark
		// that a list's name cannot have: an index called `sum` is an index.
		const sel = el('select', { 'aria-label': `${x.list} of ${block}` },
			el('option', { value: 'panel', selected: x.how === 'panel' }, 'a panel each'),
			el('option', { value: 'sum', selected: x.how === 'sum' }, 'added up'),
			...x.values.map((v) => el('option', { value: `=${v}`, selected: x.how === v }, String(v))));
		sel.addEventListener('change', () => {
			const how = sel.value.startsWith('=') ? sel.value.slice(1) : sel.value;
			keep({ ...choice, others: { ...(choice.others ?? {}), [x.list]: how } });
		});
		box.append(el('span', { className: 'pick-how-word' }, x.list), sel);
	}
	return box;
}

/** Panels, or one chart: a panel per block, or every block in one chart per unit. */
function layoutToggle() {
	const box = el('span', { className: 'seg', role: 'group', 'aria-label': 'How the blocks are laid out' });
	for (const [value, label, title] of [
		['panels', 'Panels', 'A panel for each block, stacked over one time axis'],
		['same', 'Same chart', 'Every block in one chart, on one value axis whatever the units'],
	]) {
		const on = state.chartOpts.layout === value;
		const b = el('button', { type: 'button', className: `seg-btn${on ? ' is-on' : ''}`, title }, label);
		b.setAttribute('aria-pressed', String(on));
		b.addEventListener('click', () => {
			if (state.chartOpts.layout === value) return;
			state.chartOpts.layout = value;
			state.chartOpts.view = null;
			renderChart();
			renderPickBars();
		});
		box.append(b);
	}
	return box;
}

/**
 * The drawer the old picker lives in, under whichever of the Chart and the
 * Table is in front: one picker, moved, rather than two that could disagree.
 */
function placeDrawer() {
	const drawer = $('#pick-drawer');
	if (!drawer) return;
	const slot = state.tab === 'table' ? $('#table-drawer-slot') : $('#chart-drawer-slot');
	if (slot && drawer.parentNode !== slot) slot.append(drawer);
	drawer.hidden = !state.chartOpts.find;
}

// --- the axes ---------------------------------------------------------------------

/**
 * Sets the axes to a window -- or, with null, gives them back to the data --
 * on every panel. `preset` names the preset that did it, if one did.
 */
function setFixedAxes(win, preset = null) {
	const clean = {};
	for (const k of ['xMin', 'xMax', 'yMin', 'yMax']) {
		const v = win?.[k];
		if (typeof v === 'number' && Number.isFinite(v)) clean[k] = v;
	}
	state.chartOpts.fixed = Object.keys(clean).length ? clean : null;
	state.chartOpts.preset = preset;
	chart?.setFixed(state.chartOpts.fixed);
	renderChartSettings();
	filterLegend();
}

/** A scale for the chart, saved with the model as the chart's menu saves it. */
function setChartScale(axis, log) {
	const key = axis === 'x' ? 'chart_time_scale' : 'chart_value_scale';
	const now = ed.chartScales(state.raw)[axis === 'x' ? 'xLog' : 'yLog'];
	if (now === log) return;
	ed.setView(state.raw, { [key]: log ? 'log' : 'linear' });
	modelChanged({ layoutOnly: true, label: 'Change the chart’s scales' });
	state.chartOpts.preset = null;
	if (shownRun()) renderChart();
	renderChartSettings();
}

/** The prefixes the axes are lettered in, as powers of ten: `{ x: 3, y: 0 }` for kyear. */
function axisExponents() {
	const p = ed.chartPrefixes(state.raw);
	return { x: prefixExponent(p.x), y: prefixExponent(p.y) };
}

/**
 * The prefix beside an axis's lin and log: P down to f, and none. k shows the
 * values' Bq as kBq and their numbers divided by a thousand.
 */
function prefixPicker(axis, word) {
	const now = ed.chartPrefixes(state.raw)[axis];
	const sel = el('select', {
		className: 'prefix-select',
		'aria-label': `Prefix for the ${word.toLowerCase()} axis’s unit`,
		title: axis === 'x'
			? 'A prefix for the time axis’s unit: k shows years as kyear, the numbers divided by 1000'
			: 'A prefix for the values’ unit: k shows Bq as kBq, the numbers divided by 1000; µ shows Sv as µSv',
	});
	const order = Object.keys(AXIS_PREFIXES);
	const at = order.indexOf('k') + 1;
	for (const p of [...order.slice(0, at), '', ...order.slice(at)]) {
		sel.append(el('option', { value: p, selected: p === now }, p || '–'));
	}
	sel.addEventListener('change', () => setChartPrefix(axis, sel.value));
	return sel;
}

/**
 * A prefix for one axis, saved with the model as its scales are. The preset
 * on screen stays on screen -- it is the same window over the same data --
 * unless it says a prefix of its own for this axis, which this is not.
 */
function setChartPrefix(axis, prefix) {
	if (!ed.setChartPrefixes(state.raw, { [axis]: prefix })) return;
	modelChanged({ layoutOnly: true, label: 'Change the chart’s prefixes' });
	const preset = ed.chartPresets(state.raw).find((p) => p.name === state.chartOpts.preset);
	const own = preset?.[`${axis}_prefix`];
	if (own != null && own !== ed.chartPrefixes(state.raw)[axis]) state.chartOpts.preset = null;
	if (shownRun()) renderChart();
	renderChartSettings();
}

/**
 * A number short enough for an axis box: three figures, and an exponent
 * written the way the axis writes one -- `1e5`, `2.05e12` -- from ten thousand
 * up and below a hundredth.
 */
function axisNumber(v) {
	if (!Number.isFinite(v)) return '';
	if (v === 0) return '0';
	const a = Math.abs(v);
	if (a >= 1e4 || a < 1e-2) {
		const [m, e] = v.toExponential(2).split('e');
		return `${Number(m)}e${Number(e)}`;
	}
	return String(Number(v.toPrecision(3)));
}

/**
 * The four boxes of the axes: what the reader set, and -- greyed, where they
 * set nothing -- where the axes are now. A box being typed in is left alone:
 * writing a number back into the box it is being typed into is how `6,2` loses
 * its comma.
 */
function renderAxesBoxes() {
	const host = $('#chart-settings');
	if (!host || host.hidden) return;
	const win = chart?.window();
	const fixed = state.chartOpts.fixed ?? {};
	// In the unit the axis is lettered in: with k on the values, a box says 2
	// where the model's number is 2,000.
	const exps = axisExponents();
	for (const box of host.querySelectorAll('input.axis-box')) {
		const k = box.dataset.bound;
		const e = k[0] === 'x' ? exps.x : exps.y;
		box.placeholder = win && Number.isFinite(win[k]) ? axisNumber(shiftDecimal(win[k], -e)) : 'auto';
		if (document.activeElement === box) continue;
		// A number set by hand is shown as it was set where it fits, so that
		// leaving the box does not round what was typed into it.
		const v = Number.isFinite(fixed[k]) ? shiftDecimal(fixed[k], -e) : null;
		box.value = v != null ? (String(v).length <= 8 ? String(v) : axisNumber(v)) : '';
		box.removeAttribute('aria-invalid');
	}
	// And the presets' box, which names the preset on screen, or says the
	// axes were set by hand.
	const preset = host.querySelector('.axes-preset');
	if (preset && document.activeElement !== preset) preset.replaceWith(presetPicker());
	const lock = host.querySelector('.axes-lock');
	if (lock) {
		const on = !!state.chartOpts.fixed;
		lock.classList.toggle('is-on', on);
		lock.setAttribute('aria-pressed', String(on));
		lock.title = on ? 'The axes are set: click to give them back to the data'
			: 'Keep the axes where they are now, whatever is charted next';
	}
}

/**
 * The chart's settings, on a line of their own under what is picked: the two
 * scales, the axes' window as four boxes, presets of it, the lock, and what
 * the legend and the lines are. Not with the distribution or the scatter up:
 * those have their own.
 */
function renderChartSettings() {
	const host = $('#chart-settings');
	if (!host) return;
	const r = shownRun();
	host.hidden = !r || showingSample();
	if (host.hidden) return;
	// A box being typed in survives: everything else is drawn again.
	if (host.contains(document.activeElement) && document.activeElement.matches('input.axis-box')) {
		renderAxesBoxes();
		return;
	}
	keepKeyboard(host);
	host.replaceChildren();
	const scales = ed.chartScales(state.raw);
	const scale = (axis, word, log) => {
		const box = el('span', { className: 'seg', role: 'group', 'aria-label': `${word} axis` });
		for (const [value, label] of [[false, 'lin'], [true, 'log']]) {
			const on = log === value;
			const b = el('button', {
				type: 'button', className: `seg-btn${on ? ' is-on' : ''}`,
				title: `${value ? 'Logarithmic' : 'Linear'} ${word.toLowerCase()} axis, saved with the model`,
			}, label);
			b.setAttribute('aria-pressed', String(on));
			b.addEventListener('click', () => setChartScale(axis, value));
			box.append(b);
		}
		return el('span', { className: 'cs-group' }, el('span', { className: 'cs-word' }, word), box,
			prefixPicker(axis, word));
	};
	host.append(scale('x', 'Time', scales.xLog), scale('y', 'Values', scales.yLog));

	// The window, as four boxes: empty is the data's.
	const boxes = el('span', { className: 'cs-group cs-axes' }, el('span', { className: 'cs-word' }, 'Axes'));
	const box = (k, label) => {
		const input = el('input', {
			type: 'text', className: 'axis-box', spellcheck: false, autocomplete: 'off',
			'aria-label': label, title: `${label}. Empty is where the data put it; a comma is a decimal point.`,
		});
		input.dataset.bound = k;
		input.addEventListener('change', () => {
			const text = input.value.trim();
			const v = text ? readNumber(text) : null;
			if (text && v == null) {
				input.setAttribute('aria-invalid', 'true');
				flash(`“${text}” is not a number.`, 'warn');
				return;
			}
			input.removeAttribute('aria-invalid');
			const next = { ...(state.chartOpts.fixed ?? {}) };
			// Typed in the unit the axis is lettered in, kept in the model's.
			const e = k[0] === 'x' ? axisExponents().x : axisExponents().y;
			if (v == null) delete next[k];
			else next[k] = shiftDecimal(v, e);
			setFixedAxes(next);
		});
		input.addEventListener('keydown', (ev) => enterTakes(ev, input));
		// Once it is left, the box shows the number as it was read.
		input.addEventListener('blur', () => requestAnimationFrame(renderAxesBoxes));
		return input;
	};
	boxes.append(
		el('span', { className: 'cs-axis' }, 'x'), box('xMin', 'Time axis from'), '–', box('xMax', 'Time axis to'),
		el('span', { className: 'cs-axis' }, 'y'), box('yMin', 'Value axis from'), '–', box('yMax', 'Value axis to'),
	);
	const lock = el('button', { type: 'button', className: 'ghost axes-lock', 'aria-label': 'Lock the axes' },
		lockIcon());
	lock.addEventListener('click', () => {
		if (state.chartOpts.fixed) setFixedAxes(null);
		else setFixedAxes(chart?.window() ?? null);
	});
	boxes.append(lock, presetPicker());
	host.append(boxes);

	// What the lines and the legend are.
	const tick = (key, label, title) => {
		const input = el('input', { type: 'checkbox', checked: !!state.chartOpts[key] });
		input.addEventListener('change', () => {
			state.chartOpts[key] = input.checked;
			state.chartOpts.view = null;
			renderChart();
		});
		return el('label', { className: 'cs-tick', ...(title ? { title } : {}) }, input, label);
	};
	const largest = el('select', { 'aria-label': 'How many lines a panel draws at most' },
		...[0, 3, 5, 10, 20, 50].map((n) => el('option', { value: String(n), selected: state.chartOpts.largest === n },
			n ? `the ${n} largest` : 'all')));
	largest.addEventListener('change', () => {
		state.chartOpts.largest = Number(largest.value) || 0;
		state.chartOpts.view = null;
		renderChart();
	});
	host.append(el('span', { className: 'cs-group' },
		tick('total', 'Total', 'A black line for each block: every line of it added'),
		tick('peaks', 'Peaks', 'Each line’s highest value, beside its name in the legend'),
		tick('inView', 'In view', 'The legend names only the lines inside the window'),
		referencesOf(state.raw).length ? tick('refs', 'Limits and data') : null,
		el('label', { className: 'cs-tick' }, 'Lines', largest)));
	renderAxesBoxes();
}

/** The lock on the axes: a padlock, drawn, so it follows the theme. */
function lockIcon() {
	const pic = svg('svg', {
		viewBox: '0 0 24 24', width: 13, height: 13, 'aria-hidden': 'true', fill: 'none',
		stroke: 'currentColor', 'stroke-width': 2.4, 'stroke-linecap': 'round', 'stroke-linejoin': 'round',
	});
	pic.append(
		svg('rect', { x: 4, y: 11, width: 16, height: 10, rx: 2 }),
		svg('path', { d: 'M8 11V7a4 4 0 0 1 8 0v4', class: 'lock-shackle' }),
	);
	return pic;
}

/**
 * The presets: the axes saved by name with the model, and the way to save the
 * ones on screen or let one go.
 */
function presetPicker() {
	const presets = ed.chartPresets(state.raw);
	const now = state.chartOpts.preset;
	const sel = el('select', { className: 'axes-preset', 'aria-label': 'Axes saved by name' });
	sel.append(el('option', { value: '', selected: !state.chartOpts.fixed && !now }, 'Auto range'));
	if (state.chartOpts.fixed && !presets.some((p) => p.name === now)) {
		sel.append(el('option', { value: '', selected: true, disabled: true }, 'Set by hand'));
	}
	for (const p of presets) {
		sel.append(el('option', { value: `p:${p.name}`, selected: p.name === now }, p.name));
	}
	sel.append(el('option', { value: '', disabled: true }, '──────'));
	sel.append(el('option', { value: 'save' }, 'Save these axes…'));
	if (now && presets.some((p) => p.name === now)) {
		sel.append(el('option', { value: 'delete' }, `Delete “${now}”`));
	}
	sel.addEventListener('change', () => {
		const v = sel.value;
		if (v === 'save') {
			// The list is back on what it said before the question is up: it is
			// what it says still if nothing comes of it.
			renderChartSettings();
			askName({
				title: 'Save these axes',
				says: 'The ends of both axes, their scales and their prefixes, by a name, with the model.',
				value: now ?? '',
				ok: 'Save',
				hint: (name) => (presets.some((p) => p.name === name) ? 'Saved over the ones of that name.' : ''),
			}, savePreset);
			return;
		}
		if (v === 'delete') {
			const list = presets.filter((p) => p.name !== now);
			if (ed.setChartPresets(state.raw, list)) modelChanged({ layoutOnly: true, label: `Delete the axes “${now}”` });
			state.chartOpts.preset = null;
			renderChartSettings();
			return;
		}
		if (!v) { setFixedAxes(null); return; }
		const p = presets.find((q) => `p:${q.name}` === v);
		if (p) applyPreset(p);
	});
	return sel;
}

/**
 * Puts a saved set of axes on the chart -- a preset's, a view's: the scales
 * and prefixes it says, saved with the model, one step to undo. Says whether
 * the chart has to be drawn again for them.
 */
function applyAxesOf(p) {
	const scales = ed.chartScales(state.raw);
	const patch = {};
	if (p.x_scale && (p.x_scale === 'log') !== scales.xLog) patch.chart_time_scale = p.x_scale;
	if (p.y_scale && (p.y_scale === 'log') !== scales.yLog) patch.chart_value_scale = p.y_scale;
	if (Object.keys(patch).length) ed.setView(state.raw, patch);
	const prefixed = ed.setChartPrefixes(state.raw, {
		x: p.x_prefix ?? undefined, y: p.y_prefix ?? undefined,
	});
	const changed = Object.keys(patch).length > 0 || prefixed;
	if (changed) modelChanged({ layoutOnly: true, label: 'Change the chart’s axes' });
	return changed;
}

/** Puts a preset on the chart: its scales and prefixes, saved with the model, and its window. */
function applyPreset(p) {
	const changed = applyAxesOf(p);
	setFixedAxes({ xMin: p.x_min, xMax: p.x_max, yMin: p.y_min, yMax: p.y_max }, p.name);
	if (changed && shownRun()) renderChart();
}

/**
 * Saves the axes by name: the ends that were set, leaving the rest to the
 * data as they are now -- "from a thousand years" keeps following the values --
 * or, zoomed or with nothing set, the window on screen.
 */
function savePreset(name) {
	const scales = ed.chartScales(state.raw);
	const win = !chart?.isZoomed() && state.chartOpts.fixed
		? state.chartOpts.fixed : (chart?.window() ?? {});
	const prefixes = ed.chartPrefixes(state.raw);
	const preset = {
		name,
		x_scale: scales.xLog ? 'log' : 'linear',
		y_scale: scales.yLog ? 'log' : 'linear',
		x_prefix: prefixes.x,
		y_prefix: prefixes.y,
		x_min: win.xMin ?? null, x_max: win.xMax ?? null,
		y_min: win.yMin ?? null, y_max: win.yMax ?? null,
	};
	const list = [...ed.chartPresets(state.raw).filter((p) => p.name !== name), preset];
	if (ed.setChartPresets(state.raw, list)) modelChanged({ layoutOnly: true, label: `Save the axes as “${name}”` });
	setFixedAxes({ xMin: preset.x_min, xMax: preset.x_max, yMin: preset.y_min, yMax: preset.y_max }, name);
}

// --- saved views --------------------------------------------------------------------

/**
 * The views menu: each saved view, the way to save what is on screen as one,
 * and -- for the view last put on the chart -- to save over it or let it go.
 */
function viewsButton() {
	const views = ed.chartViews(state.raw);
	const b = el('button', {
		type: 'button', className: 'ghost pick-views', 'aria-haspopup': 'true',
		title: 'What is charted and how, saved with the model by name',
	}, state.chartOpts.view ? `View: ${state.chartOpts.view}` : 'Views', ' ▾');
	b.addEventListener('click', () => {
		const box = b.getBoundingClientRect();
		const last = state.chartOpts.lastView;
		const known = last && views.some((v) => v.name === last);
		openMenu({
			x: box.left,
			y: box.bottom + 2,
			title: 'saved views',
			items: [
				...views.map((v) => ({
					label: v.name,
					checked: () => state.chartOpts.view === v.name,
					onPick: () => applyChartView(v),
				})),
				...(views.length ? [{ separator: true }] : []),
				{
					label: 'Save as a view…',
					disabled: !state.selected.length,
					title: 'What is picked, the layout, the axes and the legend, by a name, with the model',
					onPick: () => askName({
						title: 'Save as a view',
						says: 'What is picked, the layout, the axes and the legend, by a name, with the model.',
						ok: 'Save',
						hint: (name) => (views.some((v) => v.name === name) ? 'Saved over the one of that name.' : ''),
					}, saveChartView),
				},
				...(known ? [
					{
						label: `Save over “${last}”`,
						disabled: !state.selected.length,
						onPick: () => saveChartView(last),
					},
					{
						label: `Delete “${last}”`,
						onPick: () => {
							if (ed.setChartViews(state.raw, views.filter((v) => v.name !== last))) {
								modelChanged({ layoutOnly: true, label: `Delete the chart view “${last}”` });
							}
							state.chartOpts.lastView = null;
							if (state.chartOpts.view === last) state.chartOpts.view = null;
							renderPickBars();
						},
					},
				] : []),
			],
		});
	});
	return b;
}

/** What is on the chart, as a saved view called `name`. */
function captureChartView(name) {
	const r = shownRun();
	const outs = r?.outputs ?? [];
	const all = r ? seriesByBlock(r) : new Map();
	const groups = new Map();
	for (const i of state.selected) {
		const o = outs[i];
		if (!o) continue;
		const block = o.block ?? o.label;
		if (!groups.has(block)) groups.set(block, []);
		groups.get(block).push(o.label);
	}
	const picks = [];
	for (const [block, labels] of groups) {
		// The whole block is the block, whatever it holds next time.
		picks.push(labels.length === (all.get(block)?.items.length ?? -1) ? { block } : { block, labels });
	}
	const split = {};
	for (const [block, c] of state.chartOpts.split) if (groups.has(block)) split[block] = c;
	const scales = ed.chartScales(state.raw);
	const prefixes = ed.chartPrefixes(state.raw);
	const f = state.chartOpts.fixed ?? {};
	return {
		name,
		layout: state.chartOpts.layout,
		picks,
		split,
		total: state.chartOpts.total,
		peaks: state.chartOpts.peaks,
		in_view: state.chartOpts.inView,
		references: state.chartOpts.refs,
		largest: state.chartOpts.largest,
		x_scale: scales.xLog ? 'log' : 'linear',
		y_scale: scales.yLog ? 'log' : 'linear',
		x_prefix: prefixes.x,
		y_prefix: prefixes.y,
		x_min: f.xMin ?? null, x_max: f.xMax ?? null, y_min: f.yMin ?? null, y_max: f.yMax ?? null,
	};
}

/** Saves what is on the chart by name, over a view of that name if there is one. */
function saveChartView(name) {
	const views = ed.chartViews(state.raw);
	const next = [...views.filter((v) => v.name !== name), captureChartView(name)];
	if (ed.setChartViews(state.raw, next)) {
		modelChanged({ layoutOnly: true, label: `Save the chart view “${name}”` });
	}
	state.chartOpts.view = name;
	state.chartOpts.lastView = name;
	renderPickBars();
	flash(`Saved as the view “${name}”, with the model.`, 'info');
}

/**
 * Puts a saved view on the chart. A whole block is every series it has in the
 * run on screen; a series named that the run does not have is said, not
 * silently missing.
 */
function applyChartView(v) {
	const r = shownRun();
	if (!r) { flash('Run the model first.', 'warn'); return; }
	const all = seriesByBlock(r);
	const byLabel = labelIndex(r.outputs);
	const next = [];
	let missing = 0;
	for (const p of v.picks) {
		if (!p.labels) {
			const items = all.get(p.block)?.items ?? [];
			if (!items.length) missing += 1;
			for (const it of items) next.push(it.i);
			continue;
		}
		for (const label of p.labels) {
			const i = byLabel.get(label);
			if (i === undefined) missing += 1;
			else next.push(i);
		}
	}
	state.selected = [...new Set(next)].slice(0, MOST_CHARTED);
	state.chartOpts.layout = v.layout;
	state.chartOpts.split = new Map(Object.entries(v.split ?? {}));
	state.chartOpts.total = v.total;
	state.chartOpts.peaks = v.peaks;
	state.chartOpts.inView = v.in_view;
	state.chartOpts.refs = v.references;
	state.chartOpts.largest = v.largest;
	applyAxesOf(v);
	state.chartOpts.fixed = null;
	const win = { xMin: v.x_min, xMax: v.x_max, yMin: v.y_min, yMax: v.y_max };
	pickChanged();
	setFixedAxes(win);
	state.chartOpts.view = v.name;
	state.chartOpts.lastView = v.name;
	renderPickBars();
	if (missing) {
		flash(`${missing} of what the view “${v.name}” names ${missing === 1 ? 'is' : 'are'} not in this run.`, 'warn');
	}
}

/**
 * Whether every selected series is one that does not vary over time.
 *
 * Two ways to be one. A sampled *parameter* says so outright: `constant` comes
 * back with the run, because the worker knows -- a parameter's value is its
 * slot. And a quantity worked out from parameters alone -- `E = a + b*c`, which
 * is what somebody exploring three distributions writes first -- is flat
 * without being marked, so its own curve is asked. One pass over a column that
 * is already in hand.
 */
function allConstant() {
	const r = state.results;
	const outs = r?.outputs ?? [];
	const prob = currentProb();
	if (!state.selected.length || !r || !prob) return false;
	const at = new Map(prob.outputs.map((o, k) => [o.label, k]));
	const mid = prob.quantiles?.indexOf(0.5) ?? -1;
	const flat = (v) => {
		if (!v || v.length < 2) return false;
		for (let j = 1; j < v.length; j++) {
			// Not `===`: a value worked out afresh at every time can differ in
			// the last bit or two without varying in any sense a reader means.
			if (Math.abs(v[j] - v[0]) > Math.abs(v[0]) * 1e-12) return false;
		}
		return true;
	};
	return state.selected.every((i) => {
		if (outs[i]?.constant != null) return true;
		// The run's own median over time, which is in hand: the deterministic
		// column is fetched from the worker when something asks for it, and at
		// the moment this is decided it is still a placeholder.
		const k = at.get(outs[i]?.label);
		if (k === undefined || mid < 0) return false;
		// A varied parameter is one value per realisation, so it is flat by
		// what it is rather than by looking.
		if (prob.bands?.[k]?.flat) return true;
		return flat(prob.bands?.[k]?.q?.[mid]);
	});
}

/** Whether the Chart tab is showing distributions rather than curves. */
function showingDistribution() {
	return state.chartMode === 'dist' && !!currentProb();
}

/** Whether it is showing one output against another. */
function showingScatter() {
	return state.chartMode === 'scatter' && !!currentProb();
}

/** Either of the two pictures that replace the curves. */
function showingSample() {
	return showingDistribution() || showingScatter();
}

/**
 * Which series a scatter puts across the bottom.
 *
 * Held by label rather than by index, because a re-run renumbers the outputs
 * and an index would quietly become a different series. Falls back to the
 * first one selected, so the picture is never empty for want of a choice.
 */
function scatterXIndex() {
	const outs = state.results?.outputs ?? [];
	if (state.scatterX) {
		const at = outs.findIndex((o) => o.label === state.scatterX);
		if (at >= 0) return at;
	}
	return state.selected[0] ?? -1;
}

/**
 * Asks the worker for the realisations behind a scatter.
 *
 * Keyed like the histograms, and for the same reason: switching back to a
 * picture already drawn costs nothing, and a stale answer is never shown
 * beside a new selection.
 */
function askPoints() {
	const prob = currentProb();
	const r = state.results;
	if (!prob || !r) return;
	const labels = new Map(prob.outputs.map((o, k) => [o.label, k]));
	const xi = scatterXIndex();
	const xk = labels.get(r.outputs[xi]?.label);
	const ys = state.selected
		.filter((i) => i !== xi)
		.map((i) => labels.get(r.outputs[i]?.label))
		.filter((k) => k !== undefined)
		.slice(0, MOST_PANELS);
	const at = chartAtIndex();
	const key = `${keptNow(prob)}|${at}|${xk}|${ys.join(',')}`;
	if (state.points?.key === key) return;
	if (xk === undefined || !ys.length) {
		state.points = { key, x: null, ys: [], at, asking: false };
		return;
	}
	if (prob.detached) { state.points = { key, at, gone: true }; return; }
	state.points = { key, x: null, ys: null, at, asking: true };
	ensureWorker().postMessage({ type: 'prob-points', id: prob.runId, key, x: xk, ys, at });
}

/** What a picture or a table of the sample asked for is not coming: nothing has asked for anything else meanwhile, or it has. */
const answers = (held, m) => {
	const prob = currentProb();
	return !!prob && m.id === prob.runId && !!held?.asking && held.key === m.key;
};

/** The sample is gone, where a picture or a table of it was asked for: they say so in its place. */
function pictureGone() {
	letSampleGo(state.prob.engine ? ENGINE_GONE : STOPPED);
	renderChart();
	if (state.tab === 'table') drawTable();
}

/**
 * Who asks for the realisations of some series at one time: the Chart's scatter,
 * and the Table. Each has an answer of its own, found by the key it was asked
 * under. In one between them each would throw away what the other had just been
 * given, and ask again.
 */
const POINTS = ['points', 'tablePoints'];

function acceptPoints(m) {
	const slot = POINTS.find((it) => answers(state[it], m));
	if (!slot) return;
	if (m.gone) { pictureGone(); return; }
	const prob = currentProb();
	const named = (k, values) => ({
		label: prob.outputs[k]?.label ?? '',
		unit: prob.outputs[k]?.unit ?? '',
		values,
	});
	state[slot] = {
		...state[slot],
		asking: false,
		of: m.of,
		realisations: m.realisations,
		x: named(m.x.index, m.x.values),
		ys: m.ys.map((y) => named(y.index, y.values)),
	};
	if (slot === 'points') renderChart();
	else if (state.tab === 'table') drawTable();
}

/** Which time the distribution is of, as an index into the output grid. */
/**
 * The times a *sample* is reported at, which are not always the run's.
 *
 * Every realisation has to be reported at the times every other realisation is
 * reported at, or there is no column to take a percentile down -- so a
 * probabilistic run is always on the model's grid. A run of a model that asks
 * for **the solver's own points** is not: it is reported at the steps that one
 * integration took. The two axes then differ in length and in value, and an
 * index into one means nothing in the other.
 *
 * Every picture *of the sample* -- the distribution, the scatter, the table at
 * one time -- is indexed against this one.
 */
function sampleTimes() {
	return currentProb()?.t ?? state.results?.t ?? null;
}

function chartAtIndex() {
	const n = sampleTimes()?.length ?? 0;
	if (!n) return 0;
	const at = state.chartAt;
	return at == null ? n - 1 : Math.min(n - 1, Math.max(0, at));
}

/**
 * The sample's times as the options of a select, with the one read at chosen:
 * the Chart's and the Table's *at a time*. The index of an option is sent to
 * the worker, which reads it against the realisations' own axis. The list is
 * made again only when the grid under it has changed, not at every redraw.
 */
function listSampleTimes(at) {
	const t = sampleTimes();
	const unit = shownTimeUnit();
	const has = timesListed.get(at);
	if (!has || has.unit !== unit || !sameTimes(has.t, t)) {
		at.replaceChildren(...Array.from(t, (v, j) => el('option', { value: String(j) }, `${fmtTime(v)} ${unit}`)));
		timesListed.set(at, { t, unit });
	}
	at.value = String(chartAtIndex());
}

/** Which times each of the lists has, and in which unit. */
const timesListed = new WeakMap();

/** Whether two time axes are the same times, so nothing has to be moved. */
function sameTimes(a, b) {
	if (a === b) return true;
	if (!a || !b || a.length !== b.length) return false;
	for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
	return true;
}

/**
 * A curve on the sample's time axis, read onto the run's.
 *
 * Usually they are the same times and this is the identity. They are not when
 * the model asks for the solver's own points, or for those *and* a grid: the
 * run is reported at the steps it took and the sample at the grid, and the
 * chart plots `values[j]` at `t[j]` without anything checking that the two
 * came from the same axis. A band would be drawn against the wrong times, and
 * silently.
 *
 * Linear between the sample's own points -- which is what the chart draws
 * through them anyway, so this aligns the arrays and changes no picture.
 * Outside the sample's span there is nothing to say, and NaN is how the chart
 * is told so.
 */
function ontoAxis(from, to) {
	if (sameTimes(from, to)) return (v) => v;
	const idx = new Int32Array(to.length);
	const w = new Float64Array(to.length);
	let k = 0;
	for (let j = 0; j < to.length; j++) {
		const x = to[j];
		while (k + 1 < from.length && from[k + 1] < x) k++;
		idx[j] = k;
		const a = from[k];
		const b = from[Math.min(k + 1, from.length - 1)];
		w[j] = x < from[0] || x > from[from.length - 1] ? NaN : (b > a ? (x - a) / (b - a) : 0);
	}
	return (v) => {
		if (!v) return v;
		const out = new Float64Array(to.length);
		for (let j = 0; j < to.length; j++) {
			const i = idx[j];
			const a = v[i];
			const b = v[Math.min(i + 1, v.length - 1)];
			out[j] = a + (b - a) * w[j];
		}
		return out;
	};
}

/** Which realisations a question is asked over: the sample, and which of its categories are kept by now. */
const keptNow = (prob) => `${prob.runId}.${prob.keptAnew ?? 0}`;

/**
 * Asks the worker for the histograms the distribution mode draws.
 *
 * Keyed on what it is an answer to -- the run, the time, and which series --
 * so switching back to a mode already drawn costs nothing, and a stale answer
 * is never shown beside a new selection.
 */
function askHistograms() {
	const prob = currentProb();
	const r = state.results;
	if (!prob || !r) return;
	const labels = new Map(prob.outputs.map((o, k) => [o.label, k]));
	const wanted = state.selected
		.map((i) => ({ i, k: labels.get(r.outputs[i]?.label) }))
		.filter((x) => x.k !== undefined)
		.slice(0, MOST_PANELS);
	const at = chartAtIndex();
	// How many realisations are over a limit is counted where they are.
	const limits = {};
	for (const { i, k } of wanted) {
		const on = limitsOn(r.outputs[i]);
		if (on.length) limits[k] = on.map((l) => l.value);
	}
	// The bins are part of what this is an answer to: changing either of them
	// is a different histogram of the same column, and a key that left them
	// out would hand back the last one.
	const key = `${keptNow(prob)}|${at}|${state.histBins ?? 'auto'}|${state.histScale}`
		+ `|${wanted.map((x) => x.k).join(',')}|${JSON.stringify(limits)}`;
	if (state.hist?.key === key) return;
	if (!wanted.length) { state.hist = { key, items: [], at, asking: false }; return; }
	if (prob.detached) { state.hist = { key, at, gone: true }; return; }
	state.hist = { key, items: null, at, asking: true };
	ensureWorker().postMessage({
		type: 'prob-hist', id: prob.runId, key, indices: wanted.map((x) => x.k), at, limits,
		bins: state.histBins, scale: state.histScale,
	});
}

/** The limits on one series, while the chart shows what its lines are set against. */
function limitsOn(output) {
	if (!output || !state.chartOpts.refs) return [];
	return readReferences(state.raw).filter((ref) => ref.kind === 'limit' && seriesOf([output], ref).length);
}

function acceptHistograms(m) {
	if (!answers(state.hist, m)) return;
	if (m.gone) { pictureGone(); return; }
	const prob = currentProb();
	state.hist = {
		...state.hist,
		asking: false,
		of: m.of,
		together: m.together,
		items: m.items.map((it) => ({
			label: prob.outputs[it.index]?.label ?? '',
			unit: prob.outputs[it.index]?.unit ?? '',
			hist: it.histogram,
			summary: it.summary,
			curve: it.curve,
			over: it.over,
		})),
	};
	renderChart();
}

/**
 * What the Table can show over time, and which of those this model allows.
 *
 * `run` is there only where a deterministic run is, and `raw` only for a
 * single series: the matrix is time down and realisation across, so a second
 * series would want a second table rather than more columns.
 */
const TABLE_SERIES = [
	['median', 'the median of the realisations'],
	['mean', 'their mean'],
	['realisation', 'one realisation'],
	['run', 'this model’s own run'],
	['raw', 'every realisation'],
];

function tableSeriesOn() {
	const one = state.selected.length === 1;
	return TABLE_SERIES.filter(([k]) => (k === 'raw' ? one : true))
		.map(([k, says]) => [k, k === 'run' ? runName(says) : says]);
}

/** Which of them is in force, given what this model and this selection allow. */
function tableSeriesNow() {
	const can = new Set(tableSeriesOn().map(([k]) => k));
	return can.has(state.tableSeries) ? state.tableSeries : 'median';
}

/**
 * The control that chooses between the Chart tab's two pictures.
 *
 * Only there when there is something to choose: a distribution needs
 * realisations to be a distribution *of*, and with one deterministic run the
 * question does not arise.
 */
function renderChartMode() {
	const row = $('#chart-mode-row');
	const mode = $('#chart-mode');
	const at = $('#chart-at');
	if (!row || !mode || !at) return;
	const prob = currentProb();
	row.hidden = !prob || !state.results;
	if (row.hidden) return;
	mode.value = state.chartMode;
	mode.title = state.chartMode === 'dist'
		? 'The spread of each selected series at one time, as a histogram.'
		: state.chartMode === 'scatter'
			? 'The selected series against one of them, one point per realisation.'
			: 'Each selected series over time: the median of the realisations with '
				+ 'the spread drawn behind it.';
	// Which series goes across the bottom. Only a scatter has one, and it is
	// offered out of what is selected -- the picture is of the selection, and
	// an axis from outside it would be a series the reader cannot see.
	const xs = $('#chart-x');
	if (xs) {
		xs.hidden = state.chartMode !== 'scatter';
		if (!xs.hidden) {
			const outs = state.results.outputs;
			const want = scatterXIndex();
			xs.replaceChildren();
			for (const i of state.selected) {
				xs.append(el('option', { value: outs[i]?.label ?? '', selected: i === want },
					`x: ${outs[i]?.label ?? ''}`));
			}
			xs.title = 'Which series runs across the bottom. The rest of the selection '
				+ 'is plotted up the side against it.';
		}
	}
	// Which lines are drawn and what is behind them. Only in the time picture,
	// where there are lines to be about.
	const lines = $('#chart-lines');
	const spread = $('#chart-spread');
	const on = linesOn().map((l) => l.key);
	if (lines) {
		lines.hidden = state.chartMode !== 'time';
		for (const box of lines.querySelectorAll('input[data-line]')) {
			box.checked = on.includes(box.dataset.line);
			if (box.dataset.line === 'single') box.nextSibling.data = ` ${runName()}`;
			// The last one on cannot be turned off. A box that says so by
			// being fixed is better than a click that silently comes back.
			box.disabled = box.checked && on.length === 1;
		}
		lines.title = 'Which lines go through each band: the middle of the realisations, '
			+ 'their average, and the model integrated once at its own values. Any '
			+ 'combination — for a skewed output the median and the mean are far apart, '
			+ 'and how far is worth seeing.';
	}
	if (spread) {
		// Nothing to be behind: the model's own run is not of the sample, so
		// with it alone there is no spread to draw.
		spread.hidden = state.chartMode !== 'time' || !on.some((k) => k !== 'single');
		spread.value = state.chartSpread;
		// The two spreads are named for the line they are about, because they
		// *are* different numbers: the median's are order statistics off the
		// sorted realisations and are not symmetric about it, so a `±` on them
		// would be a small lie. See the band builder in `renderChart`.
		const of = on.filter((k) => k !== 'single');
		const BOTH = {
			sem: ['standard error of each line',
				'Each line with its own: the mean ± 1.96 standard errors, and the median’s '
				+ '95% interval read off the sorted realisations.'],
			sd: ['spread of each line',
				'Each line with its own: the mean ± one standard deviation, and the middle '
				+ '68% of the realisations about the median.'],
		};
		const MEDIAN = {
			sem: ['standard error of the median',
				'The median’s own 95% interval, read off the sorted realisations: how well '
				+ 'the middle itself is known, which narrows as the sample grows. Lopsided '
				+ 'for a skewed output, because the realisations are.'],
			sd: ['middle 68% of realisations',
				'Where the realisations are, the median’s version of ± one standard '
				+ 'deviation: the middle 68% of them, which does not narrow however many '
				+ 'are run.'],
		};
		const MEAN = {
			sem: ['± standard error',
				'The mean ± 1.96 standard errors: how well the average itself is known, '
				+ 'which narrows as the sample grows.'],
			sd: ['± standard deviation',
				'The mean ± one standard deviation: where the realisations are, which does '
				+ 'not narrow however many are run.'],
		};
		const spreads = of.length > 1 ? BOTH : of[0] === 'median' ? MEDIAN : MEAN;
		for (const [value, [text]] of Object.entries(spreads)) {
			const opt = spread.querySelector(`option[value="${value}"]`);
			if (opt && opt.textContent !== text) opt.textContent = text;
		}
		spread.title = spreads[state.chartSpread]?.[1]
			?? 'The percentile pairs the run was asked for, outermost faintest.';
	}
	// How the distribution is binned. Only that picture has bins.
	const binRow = $('#chart-bins-row');
	if (binRow) {
		binRow.hidden = state.chartMode !== 'dist';
		if (!binRow.hidden) {
			const count = $('#chart-bins');
			const how = $('#chart-binscale');
			// A curve has no bins, and an axis all the same.
			const bars = state.sampleHow.as === 'bars';
			count.hidden = !bars;
			$('#chart-bins-word').textContent = bars ? 'Bins' : 'Axis';
			$('#chart-bins-word').htmlFor = bars ? 'chart-bins' : 'chart-binscale';
			if (count && document.activeElement !== count) {
				count.value = state.histBins == null ? '' : String(state.histBins);
			}
			if (count) {
				count.title = 'How many bins each distribution is counted into. Empty is '
					+ 'the rule: Sturges’ for a panel of its own, and a finer count for '
					+ 'the shared axis, where outlines over one another read as curves.';
			}
			if (how) {
				how.value = state.histScale;
				how.title = state.histScale === 'log'
					? 'The bin edges are spaced by the logarithm of the value — the honest '
						+ 'picture of a sample that spans decades, which on even spacing is '
						+ 'one tall bin and a tail nobody can see. A sample reaching zero '
						+ 'cannot be binned this way and is left evenly spaced.'
					: state.histScale === 'linear'
						? 'The bin edges are evenly spaced, whatever the sample spans.'
						: 'Evenly spaced, unless the sample spans more than two decades and '
							+ 'is positive throughout, which is binned by the logarithm.';
			}
		}
	}
	at.hidden = state.chartMode === 'time';
	if (at.hidden) return;
	listSampleTimes(at);
}

/**
 * In the place of a picture or a table that is read off the realisations, where
 * there is none: why, and the way on -- another probabilistic run where the
 * sample is held no more (`gone`), and the question once more (`again`) where it
 * is and could not be read (`failed`, in words). Null where there is one, or one
 * is on its way.
 */
function noSample(held, again) {
	if (!held?.gone && !held?.failed) return null;
	const go = el('button', { type: 'button', className: held.gone ? 'primary' : 'ghost' }, held.gone ? 'Probabilistic…' : 'Try again');
	go.addEventListener('click', () => (held.gone ? openProbabilistic() : again()));
	return el('div', { className: 'empty-model no-sample' },
		el('b', {}, held.gone ? 'The realisations are no longer held.' : 'The realisations could not be read.'),
		el('span', {}, held.gone
			? `${whyGone(currentProb(), 'probabilistic run')} What it came to over time is still here. ${DRAW_AGAIN}` : held.failed),
		go);
}

/** The picture of the sample in the chart's place, as it was last drawn: a `PlotView`, or null. */
let sampleView = null;

/** Draws that picture once more, in another box; null where there is none, or its numbers are on their way. */
let sampleAgain = null;

/** Whether a line on the chart has its numbers on their way still, and is drawn as nothing. */
let chartWaits = false;

/** Resolves once what is on the Chart tab has all its numbers, or when it has been waited for long enough. */
async function chartDrawn(most = 20000) {
	const end = performance.now() + most;
	const waits = () => (showingSample() ? !$('.chart-shell > .hist-view:not(.is-waiting)[data-kind], .chart-shell > .no-sample') : chartWaits);
	while (waits() && performance.now() < end) {
		await new Promise((resolve) => { setTimeout(resolve, 40); });
	}
}

/**
 * The look each of the picked series has in a picture that holds them all:
 * the one it has in one chart of them, where a nuclide has its own colour. Two
 * that would look alike there -- one nuclide in three blocks -- have them all
 * go by their place instead, as lines picked one by one do.
 */
function looksTogether(r) {
	const plan = planChart(r.outputs, state.selected, { layout: 'same', order: orderOf(r), total: false });
	const styles = new Map();
	for (const p of plan.panels) for (const l of p.lines) if (l.outputs.length === 1) styles.set(l.outputs[0], l.style);
	const alike = new Set([...styles.values()].map((s) => [s.kind, s.color, s.set, s.dash].join('|'))).size < state.selected.length;
	return new Map(state.selected.map((i, si) => [i, { si, style: alike ? undefined : styles.get(i) }]));
}

/**
 * One of the two pictures of the sample, in the chart's place: the selection
 * at one instant, or one of it against another. `was` is the one before it,
 * which stays, dimmed, until the worker has answered for this one -- a picture
 * that goes and comes back a moment later is a flicker -- and whose place and
 * control with the keyboard this one takes over.
 */
function drawSample(shell, r, was) {
	$('#legend').hidden = true;
	$('#unitwarn').hidden = true;
	const scatter = showingScatter();
	const kind = scatter ? 'scatter' : 'dist';
	if (scatter) askPoints(); else askHistograms();
	const held = scatter ? state.points : state.hist;
	sampleAgain = null;
	const none = noSample(held, () => { state[scatter ? 'points' : 'hist'] = null; renderChart(); });
	if (none) {
		sampleView?.destroy();
		sampleView = null;
		was?.remove();
		shell.append(none);
		return;
	}
	if (!held || held.asking || !(scatter ? held.ys : held.items)) {
		if (was?.dataset.kind === kind && sampleView) {
			was.classList.add('is-waiting');
			return;
		}
		sampleView?.destroy();
		sampleView = null;
		was?.remove();
		shell.append(el('div', { className: 'hist-view' },
			el('p', { className: 'hint' }, scatter ? 'Working out the points…' : 'Working out the distributions…')));
		return;
	}
	const at = { top: was?.scrollTop ?? 0, key: was?.contains(document.activeElement) ? document.activeElement.dataset.k : null };
	sampleView?.destroy();
	was?.remove();
	const box = el('div');
	shell.append(box);
	const where = labelIndex(r.outputs);
	const looks = looksTogether(r);
	const drawn = (it) => {
		const i = where.get(it.label);
		return { ...it, ...(looks.get(i) ?? { si: 0 }), limits: limitsOn(r.outputs[i]).map((l, j) => ({ name: l.name, value: l.value, over: it.over?.[j] })) };
	};
	const shared = {
		when: `${fmtTime(sampleTimes()?.[held.at])} ${shownTimeUnit()}`,
		of: held.of ?? currentProb().iterations,
		kept: currentProb().screen?.kept,
		how: state.sampleHow,
		onHow: (patch) => {
			state.sampleHow = { ...state.sampleHow, ...patch };
			renderChart();
		},
	};
	const all = scatter
		? {
			...shared, x: held.x && drawn(held.x), ys: held.ys.map(drawn), realisations: held.realisations,
			more: Math.max(0, state.selected.length - 1 - held.ys.length),
		}
		: {
			...shared, items: held.items.map(drawn), together: held.together, scale: state.histScale,
			more: Math.max(0, state.selected.length - held.items.length),
		};
	const drawIn = (into, more = {}) => {
		into.classList.add('hist-view');
		into.dataset.kind = kind;
		return scatter ? renderScatter(into, { ...all, ...more }) : renderHistograms(into, { ...all, ...more });
	};
	sampleView = drawIn(box);
	// On paper without what is set on the screen.
	sampleAgain = sampleView && ((into) => drawIn(into, { onHow: null }));
	box.scrollTop = at.top;
	if (at.key) box.querySelector(`[data-k="${at.key}"]`)?.focus();
	// The swatches beside the chart show the colours of this picture.
	const colours = sampleView?.colours();
	if (colours) state.looks = new Map([...looks].map(([i, look]) => [i, lineLook(look, look.si, colours)]));
	refreshPickTicks();
}

function renderChart() {
	const r = shownRun();
	const shell = $('.chart-shell');
	keepKeyboard(shell);
	shell.querySelector('.empty-model')?.remove();
	shell.querySelector('.results-pending')?.remove();
	// Whether the chart element is on screen is `renderStaleness`'s decision
	// and nobody else's -- it is the one place that knows whether what is in
	// it belongs to the model on screen. What belongs here is what goes in the
	// space instead, and not asking the chart to autoscale over no data at
	// all, which would draw a pair of axes from NaN to NaN.
	const was = shell.querySelector('.hist-view');
	if (!r?.outputs.length || !showingSample()) {
		sampleView?.destroy();
		sampleView = null;
		was?.remove();
	}
	// The row of the time chart's axes, and how its panels are laid out, are
	// put away with it.
	if (barsForSample !== showingSample()) renderPickBars();
	// Nothing integrated -- or Ecolego's stored run put away before there is
	// one: the "no results yet" line `clearResultsViews` puts in the shell
	// goes back, since the lines above took it out with everything else.
	// There is nothing here to draw over it, and reading `outputs` of null is
	// what made a probabilistic run on a model that had never been run take
	// the whole handler down with it.
	if (!r) {
		shell.append(pendingResults());
		renderChartMode();
		renderRunKind();
		return;
	}
	if (!r.outputs.length) {
		$('#legend').hidden = true;
		$('#unitwarn').hidden = true;
		shell.append(nothingToShow('chart'));
		renderChartMode();
		return;
	}
	// The other two pictures of the selection: what the realisations came to at
	// one instant, or one output against another, realisation by realisation.
	if (showingSample()) {
		drawSample(shell, r, was);
		renderChartMode();
		renderRunKind();
		renderStaleness();
		return;
	}
	// A probabilistic result replaces the line with its median and the spread
	// it came from: the 5-95 band behind a 25-75 one, so the chart says both
	// "where most of them were" and "where nearly all of them were". Matched to
	// the deterministic outputs by label, because the probabilistic run kept
	// only the series it was asked for and the chart's selection is over all of
	// them.
	// Before a run here, the run beside is what is drawn, and a probabilistic
	// one is drawn as a sample is: its lines through its bands.
	const prob = currentProb() ?? (r !== state.results ? r.prob ?? null : null);
	const probAt = prob
		? new Map(prob.outputs.map((o, k) => [o.label, k]))
		: null;
	// Which lines go through each band. Any combination of the three, so the
	// two that are far apart for a skewed output can be compared where they
	// are rather than one after the other.
	//
	// They wear the *output's* colour and are told apart by their pattern:
	// colour is which series this is, the pattern is which line of it. On its
	// own a line takes the style its position gives it, because there is then
	// nothing for a pattern to distinguish.
	const lines = prob ? sampleLines(prob) : [CHART_LINES[2]];
	const many = lines.length > 1;
	// The sample is on the model's grid; the run under it may be on the steps
	// its solver took. See `ontoAxis`.
	const onRun = prob ? ontoAxis(prob.t, r.t) : ((v) => v);
	/**
	 * What one output draws: its line, or under a sample the lines chosen
	 * through it with the spread behind them -- in `style`, the look the plan
	 * gave the line it is (see ./chartplan.js).
	 */
	const outputSeries = (i, style, label) => {
		const own = { label, values: column(r, i), unit: r.outputs[i].unit, style, output: i };
		const k = probAt?.get(r.outputs[i].label);
		if (k === undefined) return [own];
		const band = bandOf(prob, k);
		const q = prob.quantiles;
		const at = (p2) => onRun(band.q[q.indexOf(p2)]);
		const mean = onRun(band.mean);
		const med = band.med && {
			errLo: onRun(band.med.errLo), errHi: onRun(band.med.errHi),
			bodyLo: onRun(band.med.bodyLo), bodyHi: onRun(band.med.bodyHi),
		};
		// What goes behind one line. The model's own run never carries a
		// spread: a band over the realisations with a line from a different
		// run through it is two pictures overlaid.
		//
		// `first` is whether this is the first line of the sample on this
		// series. The percentile bands are a property of the sample and not of
		// any line through it, so they are painted once -- twice would be the
		// same fill at twice the opacity.
		const spreadFor = (kind, first) => {
			if (kind === 'single') return null;
			if (state.chartSpread === 'bands') {
				if (!first) return null;
				// Whatever pairs the run was asked for, outermost faintest: the
				// default is 5–95 behind 25–75, and a model may say otherwise.
				const pairList = bandPairs(q);
				return pairList.map(([lo, hi], j) => ({
					lo: at(lo), hi: at(hi), alpha: 0.11 + (0.1 * (j + 1)) / Math.max(1, pairList.length),
				}));
			}
			if (state.chartSpread !== 'sem' && state.chartSpread !== 'sd') return null;
			// Each line's own. *How well is it known* and *where are the
			// realisations* are the same two questions of either centre, but
			// the answers are different numbers, and a shaded region drawn
			// about the mean with the median running through it is an interval
			// around something the line is not.
			//
			// For the mean they are the textbook two. The median has neither
			// in closed form, so its pair is read off the sorted realisations
			// instead -- `medianSpread` in the worker -- and comes out
			// lopsided for a skewed output, which is right.
			if (kind === 'median') {
				const m = med;
				if (!m) return null;
				return state.chartSpread === 'sem'
					? [{ lo: m.errLo, hi: m.errHi, alpha: 0.2 }]
					: [{ lo: m.bodyLo, hi: m.bodyHi, alpha: 0.2 }];
			}
			const sd = onRun(band.sd?.sd);
			const n = onRun(band.sd?.n);
			if (!sd || !mean) return null;
			const lo = new Float64Array(sd.length);
			const hi = new Float64Array(sd.length);
			for (let j = 0; j < sd.length; j++) {
				// 1.96 standard errors is the 95% interval for a mean; one
				// standard deviation is drawn as it is, since it is not an
				// interval and saying 1.96 of it would imply one.
				const half = state.chartSpread === 'sem'
					? (1.959964 * sd[j]) / Math.sqrt(Math.max(1, n?.[j] ?? 1))
					: sd[j];
				lo[j] = mean[j] - half;
				hi[j] = mean[j] + half;
			}
			return [{ lo, hi, alpha: 0.2 }];
		};
		let drawn = 0;
		return lines.map((line) => {
			const first = line.key !== 'single' && drawn++ === 0;
			return {
				...own,
				label: many ? `${label} (${lineName(line)})` : label,
				set: many ? line.set : undefined,
				values: line.key === 'single' ? own.values
					: line.key === 'mean' ? mean
						: (q.includes(0.5) ? at(0.5) : own.values),
				bands: spreadFor(line.key, first),
			};
		});
	};
	// A line that adds several outputs up -- a block's total, or a block added
	// over one of its lists -- draws each kind of line asked for, added. Under
	// a sample that is honest for the mean, which adds up to the mean of the
	// sum, and is only the medians added for the median, which is not the
	// median of anything; so neither carries a spread.
	const valuesOfKind = (i, kind) => {
		const k = probAt?.get(r.outputs[i].label);
		if (k === undefined || kind === 'single') return column(r, i);
		const band = bandOf(prob, k);
		if (kind === 'mean') return onRun(band.mean);
		const j = prob.quantiles.indexOf(0.5);
		return j < 0 ? column(r, i) : onRun(band.q[j]);
	};
	const addedUp = (idx, kind) => {
		const n = r.t.length;
		const sum = new Float64Array(n);
		for (const i of idx) {
			const v = valuesOfKind(i, kind);
			// One of them still on its way from the worker: so is the sum, and
			// it is the placeholder everything else knows as waiting.
			if (!v || v === r.pending || v.length < n) return pendingColumn(r);
			for (let j = 0; j < n; j++) sum[j] += v[j];
		}
		return sum;
	};
	const sumSeries = (idx, style, label) => lines.map((line) => ({
		label: many ? `${label} (${lineName(line)})` : label,
		values: addedUp(idx, line.key),
		unit: r.outputs[idx[0]]?.unit,
		style,
		set: many ? line.set : undefined,
	}));
	// What is drawn, block by block: see ./chartplan.js.
	const plan = planChart(r.outputs, state.selected, {
		layout: state.chartOpts.layout,
		split: state.chartOpts.split,
		order: orderOf(r),
		total: state.chartOpts.total,
		over: peakRoots(state.raw),
	});
	const scales = ed.chartScales(state.raw);
	const refs = state.chartOpts.refs ? readReferences(state.raw) : [];
	const notes = [...plan.notes];
	// One chart is one axis, and a reader comparing two lines on it should
	// be told when they are not the same quantity.
	for (const p of plan.panels) {
		const units = p.units.filter(Boolean);
		if (units.length > 1) {
			notes.push(`Mixed units on one axis (${units.join(', ')}) — values are not comparable.`);
		}
	}
	// The scenarios run beside the selected one: every line of one output
	// again, once per scenario, matched by label -- a scenario is the same
	// model and reports the same outputs -- and read onto this run's times,
	// which they share unless the model reports the solver's own steps. See
	// withScenarios in ./scenarios.js for how the lines share the colours.
	const beside = chartScenarioRuns();
	const runOrder = scenariosToRun(state.raw, state.scenarioChoice);
	const activeName = ed.activeScenario(state.raw);
	const withBeside = beside.length > 0 || (chartScenarioRuns({ hidden: false }).length > 0
		&& state.hiddenScenarios.has(activeName));
	const scenarioCols = beside.map((e) => ({
		name: e.name,
		at: Math.max(1, runOrder.indexOf(e.name)),
		byLabel: labelIndex(e.r.outputs),
		onto: ontoAxis(e.r.t, r.t),
		r: e.r,
	}));
	// The run beside, where there is one: each line of one output again, as
	// that run worked it out, in the line's colour and the last of the
	// patterns, read onto this run's times. Only beside a run here: before
	// one, the run beside is what `r` is.
	const stored = storedBeside(r);
	const besidePending = new Set();
	const otherUnits = new Map();
	if (stored?.note) notes.push(stored.note);
	let dropped = 0;
	let leftBeside = 0;
	let leftSmall = 0;
	const panels = [];
	for (const panel of plan.panels) {
		const built = panel.lines.map((line) => ({
			line,
			total: !!line.total,
			series: line.sum
				? sumSeries(line.outputs, line.style, line.label)
				: outputSeries(line.outputs[0], line.style, line.label),
		}));
		// Only the largest, where that is what is asked: ranked by how high
		// the line it draws goes, every total kept.
		let kept = built;
		if (state.chartOpts.largest > 0) {
			const cut = largestLines(built, (b) => peakOf(b.series[0].values, scales.yLog),
				state.chartOpts.largest);
			kept = cut.kept;
			leftSmall += cut.left;
		}
		let series = kept.flatMap((b) => b.series);
		const singles = kept.filter((b) => !b.line.sum);
		if (withBeside) {
			const others = scenarioCols.map((e) => ({
				name: e.name,
				at: e.at,
				lines: singles.map((b, pos) => {
					const i = b.line.outputs[0];
					const j = e.byLabel.get(r.outputs[i].label);
					if (j === undefined) return null;
					const col = column(e.r, j);
					return {
						pos, label: b.line.label, unit: e.r.outputs[j].unit, style: b.line.style,
						// Still on its way: left as the NaN it is rather than
						// read onto another axis, which would make it a new
						// array nothing recognises as waiting.
						values: col === e.r.pending ? col : e.onto(col),
					};
				}).filter(Boolean),
			}));
			let lost = 0;
			({ series, dropped: lost } = withScenarios(
				state.hiddenScenarios.has(activeName) ? [] : series, {
					active: activeName, others, outputs: singles.length,
					perOutput: lines.length, max: MOST_LINES,
				}));
			dropped += lost;
		}
		if (stored?.view) {
			const extra = [];
			singles.forEach((b, pos) => {
				const i = b.line.outputs[0];
				const k = stored.at.get(r.outputs[i]?.label);
				if (k === undefined) return;
				if (series.length + extra.length >= MOST_LINES) { leftBeside++; return; }
				// A kept run's series is asked of its worker like any other, and is
				// on its way until it answers.
				const own = column(stored.view, k);
				const line = besideLine(stored, r.outputs[i].label, own);
				if (own === stored.view.pending && !line.stat) besidePending.add(line.values);
				const units = [stored.view.outputs[k].unit, r.outputs[i].unit].map((u) => String(u ?? '').trim());
				if (units[0] !== units[1] && !sameUnit(...units)) otherUnits.set(units.join('\n'), [r.outputs[i].label, ...units]);
				extra.push({
					label: `${b.line.label} (${stored.tag}${line.stat ? `, ${line.stat}` : ''})`,
					values: line.values,
					unit: stored.view.outputs[k].unit,
					style: b.line.style,
					slot: pos,
					set: SERIES_DASHES.length - 1,
					bands: line.bands,
				});
			});
			series = [...series, ...extra];
		}
		panels.push({
			key: panel.key, title: panel.title, units: panel.units, series, refs: panelRefs(refs, panel, series, r.outputs),
		});
	}
	for (const [label, then, now] of otherUnits.values()) {
		notes.push(`${label} is in ${then || 'no unit'} in ${besideName()} and in ${now || 'no unit'} here, `
			+ 'on one axis — the two lines are not comparable.');
	}
	const pendingCols = new Set([r.pending, ...beside.map((e) => e.r.pending), ...besidePending]);
	chartWaits = panels.some((p) => p.series.some((s) => pendingCols.has(s.values)));
	if (dropped) {
		notes.push(`${dropped} scenario line${dropped === 1 ? '' : 's'} left out: a panel draws at most `
			+ `${MOST_LINES}. Pick fewer, or hide a scenario in the legend.`);
	}
	if (leftBeside) {
		notes.push(`${leftBeside} line${leftBeside === 1 ? '' : 's'} of ${besideName()} left out: a panel `
			+ `draws at most ${MOST_LINES}. Pick fewer.`);
	}
	// A log axis cannot place a value that is not positive, so the chart drops
	// it -- and a series with nothing positive in it draws nothing at all,
	// which with a lit chip beside it reads as a fault in the program. Worth
	// saying now that a constant can be charted: a rate of zero is an ordinary
	// thing for a model to carry, and its line is not missing, just unplottable
	// on this axis.
	if (scales.yLog) {
		const anyPositive = (v) => {
			for (let i = 0; i < v.length; i++) if (v[i] > 0) return true;
			return false;
		};
		// A series still on its way from the worker is NaN throughout, which
		// is not the same as zero throughout; it gets its note, if it earns
		// one, when it arrives.
		const nothing = panels.flatMap((p) => p.series)
			.filter((s) => !pendingCols.has(s.values) && !anyPositive(s.values));
		if (nothing.length) {
			notes.push(nothing.length === 1
				? `${nothing[0].label} is zero or negative throughout, which a `
					+ 'log axis cannot draw — set Values to lin to see it.'
				: `${nothing.length} of these are zero or negative throughout, `
					+ 'which a log axis cannot draw — set Values to lin to see them.');
		}
	}
	renderChartMode();
	renderRunKind();
	$('#unitwarn').hidden = !notes.length;
	$('#unitwarn').textContent = notes.join(' ');
	chart.setScales(scales);
	// The prefixes the axes are lettered in: the numbers on them and in the
	// readout, and the units in their titles. The chart works in the model's
	// own numbers whatever they are.
	const { x: ex, y: ey } = axisExponents();
	chart.setPrefixes({ x: ex, y: ey });
	for (const p of panels) p.yLabel = unitsWithPrefix(p.units, ey);
	chart.setPanels(r.t, panels, {
		xLabel: `Time (${unitWithPrefix(shownTimeUnit(), ex)})`,
	});
	// Coming back from one of the other two pictures, the chart's container
	// was `display: none` and had no size at all -- so the canvas was last
	// painted against a box of nothing and comes back as a handful of enormous
	// pixels. The observer answers a *change* of size and the element is
	// already the size it was before it was hidden, so nothing tells it to
	// paint again. One frame later the layout has settled and it can.
	requestAnimationFrame(() => { if (!$('#chart').hidden) chart?.draw(); });

	// How each output is drawn, for the swatches beside the chart -- the
	// tree's boxes and the chips -- which have to show the line it is.
	const colours = chart.colours();
	state.looks = new Map();
	if (colours) {
		for (const p of panels) {
			p.series.forEach((s, si) => {
				if (s.output != null && !state.looks.has(s.output)) state.looks.set(s.output, lineLook(s, si, colours));
			});
		}
	}
	renderLegend(panels, { prob, left: leftSmall, pending: pendingCols });
	renderAxesBoxes();
	refreshPickTicks();
}

/**
 * The legend under the chart, as it was last drawn: one entry per line, with
 * where the line is -- which panel, which series of it -- so that *In view*
 * can put away the entries whose lines are outside the window without
 * drawing the legend again.
 */
let legendEntries = [];

/** What the lines are set against, as the legend and a picture of the chart name it. */
let legendRefs = [];

/**
 * The legend entry whose lines are picked out on the chart, by its key: the
 * one held by a press, which stays until it is pressed again, and the one the
 * pointer is over, which goes before it for as long as the pointer is there.
 */
let legendHeld = null;
let legendOver = null;

/**
 * Tells the chart which lines to pick out, and the legend which entry is held.
 * An entry that *In view* has put away picks nothing out: its lines are not in
 * the window to be seen.
 */
function pickOutLines() {
	const key = legendOver ?? legendHeld;
	const e = key == null ? null : legendEntries.find((x) => x.key === key && x.shown !== false);
	chart?.setEmphasis(e ? e.where : null);
	for (const x of legendEntries) {
		if (x.node?.tagName === 'BUTTON') x.node.setAttribute('aria-pressed', String(x.key === legendHeld));
	}
}

/**
 * The legend: a line drawn in several panels is one entry -- `I-129` in the
 * lake and in the mire is the same line, cut twice -- with the totals first
 * and the rest in order of how high they go, which is the order a reader of a
 * chart of fifty nuclides asks about them in. *Peaks* puts each line's highest
 * value beside it.
 *
 * The numbers of a run come a moment after it is done (`pending`: what stands
 * for them until then). Nothing is known of how high those lines go, or of
 * whether they are in the window, so the names stay, all of them in the order
 * they had.
 */
function renderLegend(panels, { prob = null, left = 0, pending = new Set() } = {}) {
	const lg = $('#legend');
	lg.replaceChildren();
	const colours = chart.colours();
	const yLog = ed.chartScales(state.raw).yLog;
	const byKey = new Map();
	for (const p of panels) {
		p.series.forEach((s, si) => {
			const look = colours ? lineLook(s, si, colours) : null;
			const key = [s.label, look?.stroke, look?.dash.join(','), look?.width].join('\u0001');
			let e = byKey.get(key);
			if (!e) {
				e = {
					key, label: s.label, series: s, si, look, peak: -Infinity, where: [],
					total: s.style?.kind === 'total', waits: false,
				};
				byKey.set(key, e);
			}
			e.waits ||= pending.has(s.values);
			e.peak = Math.max(e.peak, peakOf(s.values, yLog));
			e.where.push([p.key, si]);
		});
	}
	const had = new Map(legendEntries.map((e, k) => [e.key, k]));
	const place = (e) => had.get(e.key) ?? had.size;
	const waiting = [...byKey.values()].some((e) => e.waits);
	const entries = [...byKey.values()].sort((a, b) => (Number(b.total) - Number(a.total))
		|| (waiting ? place(a) - place(b) : b.peak - a.peak));
	legendEntries = entries;
	// The entries are new ones: nothing is under the pointer until it moves,
	// and an entry held stays held only while its line is still drawn.
	legendOver = null;
	if (!entries.some((e) => e.key === legendHeld)) legendHeld = null;
	// One line has nothing to be picked out from.
	const pickable = entries.length > 1;
	const toggles = scenarioToggles();
	legendRefs = chart.refEntries(panels);
	lg.hidden = entries.length < 2 && !prob?.screen && !toggles && !legendRefs.length;
	if (toggles) lg.append(toggles);
	// What the bands are over, when it is not every realisation: a band drawn
	// over the categories somebody chose to keep has to say so where the band
	// is, or it reads as the run.
	if (prob?.screen) {
		lg.append(el('span', { className: 'legend-item legend-screen' },
			`${prob.screen.kept.toLocaleString()} of ${prob.iterations.toLocaleString()} realisations `
			+ 'shown (categories)'));
	}
	for (const e of entries) {
		const swatch = el('span', { className: 'series-swatch legend-swatch' });
		// Both channels, because past the eighth line the hue alone is
		// ambiguous: the pattern is what tells the sets apart.
		if (e.look) paintSwatch(swatch, e.look);
		const item = pickable
			? el('button', { type: 'button', name: e.label, className: `legend-item legend-line${e.total ? ' is-total' : ''}` }, swatch, e.label)
			: el('span', { className: `legend-item${e.total ? ' is-total' : ''}` }, swatch, e.label);
		if (pickable) {
			// A finger has no "over": what it leaves behind is the press.
			item.addEventListener('pointerenter', (ev) => {
				if (ev.pointerType === 'touch') return;
				legendOver = e.key;
				pickOutLines();
			});
			item.addEventListener('pointerleave', () => {
				if (legendOver !== e.key) return;
				legendOver = null;
				pickOutLines();
			});
			item.addEventListener('click', () => {
				legendHeld = legendHeld === e.key ? null : e.key;
				pickOutLines();
			});
		}
		if (state.chartOpts.peaks && Number.isFinite(e.peak)) {
			item.append(el('span', { className: 'legend-peak', title: 'The highest value it reaches' },
				fmtValue(shiftDecimal(e.peak, -axisExponents().y))));
		}
		e.node = item;
		lg.append(item);
	}
	// The limits and the measured points after them, each by its own mark.
	for (const e of legendRefs) {
		const mark = e.limit
			? paintSwatch(el('span', { className: 'series-swatch legend-swatch' }), { stroke: 'var(--text-primary)', set: 1 })
			: pointSwatch(e.mark, colours ? lineLook(e.series, e.si, colours).stroke : 'currentColor');
		lg.append(el('span', { className: 'legend-item legend-ref' }, mark, e.label));
	}
	if (left) {
		lg.append(el('span', { className: 'legend-note' },
			`${left.toLocaleString()} smaller line${left === 1 ? '' : 's'} not drawn — `
			+ `Largest is ${state.chartOpts.largest}`));
	}
	lg.append(el('span', { className: 'legend-note legend-out', hidden: true }));
	filterLegend();
	legendRepeats();
}

/**
 * Tells a panel how much of it can be seen across, in `--seen`, for what stays
 * put while the panel is moved sideways: the bars over the table, the strip
 * over the transfer grid. The panel's rows are as wide as the table or the grid
 * in it, and a bar that wide has its far end out of reach. In pixels: a
 * container's own unit counts the scroll bar in.
 *
 * A frame later, not in the observer's own turn: a bar that wraps changes what
 * the panel scrolls, and a size changed while sizes are being reported is an
 * error the browser raises on the window.
 */
function tellSeen(panel) {
	if (typeof ResizeObserver === 'undefined') return;
	let owed = 0;
	new ResizeObserver(() => {
		if (owed) return;
		owed = requestAnimationFrame(() => {
			owed = 0;
			const style = getComputedStyle(panel);
			const room = panel.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
			const seen = room > 0 ? `${Math.floor(room)}px` : '';
			if (panel.style.getPropertyValue('--seen') !== seen) panel.style.setProperty('--seen', seen);
		});
	}).observe(panel);
}

/**
 * Whether the legend says nothing about the lines that is not written at their
 * ends: on a window with no height to spare it is then left out, which
 * ../../css/app.css sees to.
 */
function legendRepeats() {
	$('#legend').classList.toggle('is-said', !!chart?.namesLines() && !state.chartOpts.peaks);
}

/**
 * With *In view* on, the entries whose lines have nothing inside the window
 * are put away and counted: zoomed in on one decade, the legend of a chart of
 * fifty nuclides names the dozen that are there.
 */
function filterLegend() {
	const seen = state.chartOpts.inView ? chart?.visibleSeries() : null;
	let away = 0;
	for (const e of legendEntries) {
		const shown = !seen || e.waits || e.where.some(([k, si]) => seen.get(k)?.has(si));
		e.shown = shown;
		if (e.node) e.node.hidden = !shown;
		if (!shown) away += 1;
	}
	const out = $('#legend .legend-out');
	if (out) {
		out.hidden = !away;
		out.textContent = `${away.toLocaleString()} more outside the window`;
	}
	pickOutLines();
}

/**
 * The legend's switches for the scenarios, when more than one is on the
 * chart: one per scenario run, pressed while its lines are drawn. The table
 * follows them, so the two say the same thing.
 */
function scenarioToggles() {
	if (!state.results) return null;
	const all = chartScenarioRuns({ hidden: false });
	if (!all.length) return null;
	const names = [ed.activeScenario(state.raw), ...all.map((e) => e.name)];
	const box = el('span', { className: 'legend-scenarios' },
		el('span', { className: 'legend-scenarios-label' }, 'Scenarios'));
	for (const name of names) {
		const on = !state.hiddenScenarios.has(name);
		const b = el('button', {
			type: 'button', className: `search-chip legend-scenario${on ? ' is-on' : ''}`,
			title: on ? `Hide the lines of ${name}` : `Show the lines of ${name}`,
		}, name);
		b.setAttribute('aria-pressed', String(on));
		b.addEventListener('click', () => {
			if (on) state.hiddenScenarios.add(name); else state.hiddenScenarios.delete(name);
			renderChart();
			renderTable();
		});
		box.append(b);
	}
	return box;
}

/**
 * The columns of a table or an export over the scenarios: each output's
 * column in the selected scenario, then in each scenario beside it, read onto
 * the selected one's times. With no scenario beside it, the columns as they
 * were, under their own names.
 *
 * @param {number[]} idx  outputs of the selected scenario's run
 * @param {{hidden?: boolean}} [opts]  leave out the scenarios switched off in
 *   the legend, as the table does; an export writes every one
 * @returns {Array<{label: string, unit: string, output: object, values: () => ArrayLike<number>,
 *   r: object, i: number}>}
 */
function scenarioColumns(idx, { hidden = true } = {}) {
	const r = state.results;
	const beside = shownScenarioRuns({ hidden });
	const active = ed.activeScenario(state.raw);
	const showActive = !(hidden && beside.length && state.hiddenScenarios.has(active));
	const named = beside.length > 0;
	const lookups = beside.map((e) => ({
		e, byLabel: labelIndex(e.r.outputs), onto: ontoAxis(e.r.t, r.t),
	}));
	const out = [];
	for (const i of idx) {
		const o = r.outputs[i];
		if (showActive || !named) {
			out.push({
				label: named ? scenarioLabel(o.label, active) : o.label, unit: o.unit ?? '',
				output: o, r, i, scenario: named ? active : null, values: () => column(r, i),
			});
		}
		for (const { e, byLabel, onto } of lookups) {
			const j = byLabel.get(o.label);
			if (j === undefined) continue;
			out.push({
				label: scenarioLabel(o.label, e.name), unit: e.r.outputs[j].unit ?? '',
				output: e.r.outputs[j], r: e.r, i: j, scenario: e.name,
				values: () => {
					const col = column(e.r, j);
					return col === e.r.pending ? col : onto(col);
				},
			});
		}
	}
	return out;
}

/**
 * How many rows of the table are built at once.
 *
 * A run may hold a hundred thousand output times, and a table of them is a
 * hundred thousand `<tr>` with a cell per column: several hundred thousand
 * elements, which takes seconds to build and a few hundred megabytes to hold.
 * Nobody reads the eighty-thousandth row -- what the table is for is looking
 * at the numbers, and what the whole run is for is the CSV export, which
 * streams and is not bounded by this.
 */
const TABLE_ROWS = 2000;

/**
 * Whether the table on screen matches the results.
 *
 * The table used to be rebuilt on every run and on every change of the picked
 * series, whether or not its tab was the one in front -- so the cost above was
 * paid by people who never opened it. Now a change marks it out of date and
 * `selectTab` builds it when it is actually going to be looked at.
 */
let tableDirty = true;

/**
 * The realisations at one time, one row each.
 *
 * The chart's distribution says what the spread *looks* like; this is the same
 * numbers, which is what somebody pasting them into a report needs. A summary
 * line first, because with a thousand rows underneath it the answer to "what
 * is the 95th percentile" should not be arrived at by counting.
 */
/** How many realisations the raw matrix puts on screen before asking. */
const TABLE_COLS = 25;

/**
 * One realisation of each selected series, over time, out of the sample.
 *
 * Fetched rather than held: the page keeps the bands and the worker keeps the
 * realisations. Keyed on what it is an answer to -- the run, the realisation
 * and the series -- so going back to one already read costs nothing, and a
 * stale answer is never drawn under a new selection.
 *
 * Returns null while there is nothing yet, which is the caller's cue to say
 * so rather than to draw an empty table.
 */
function sampleRows() {
	const prob = currentProb();
	const r = state.results;
	if (!prob || !r) return null;
	const labels = new Map(prob.outputs.map((o, k) => [o.label, k]));
	const want = state.selected
		.map((i) => labels.get(r.outputs[i]?.label))
		.filter((k) => k !== undefined);
	const key = `${prob.runId}|${state.tableReal}|${want.join(',')}`;
	if (state.tableCols?.key === key) return state.tableCols.asking ? null : state.tableCols;
	state.tableCols = { key, cols: new Map(), asking: true };
	askProbMatrices(want, String(state.tableReal)).then(
		(m) => (m ? { cols: new Map(m.indices.map((k, j) => [k, m.matrices[j]])) } : { gone: true }),
		(e) => ({ failed: e.message }),
	).then((got) => {
		// Another question has been asked since; this answer is about a
		// selection nobody is looking at.
		if (state.tableCols?.key !== key) return;
		state.tableCols = { key, asking: false, ...got };
		tableDirty = true;
		drawTable();
	});
	return null;
}

/**
 * The whole matrix for one series: time down, realisation across.
 *
 * One series at a time, because a second would want a second table rather
 * than more columns -- every column here is already a realisation.
 *
 * Both directions are capped on screen and both say what they are hiding: a
 * thousand realisations over four hundred times is four hundred thousand
 * cells, which is not a table anybody reads and is enough DOM to stop the
 * page. The whole of it goes out through the results archive, which writes
 * every realisation of every kept series.
 */
function drawRawTable(wrap, out) {
	const prob = currentProb();
	const k = prob?.outputs.findIndex((o) => o.label === out?.label) ?? -1;
	if (!prob || k < 0) {
		wrap.append(el('p', { className: 'hint' },
			'The probabilistic run did not keep realisations of this series — see '
			+ 'Choose blocks… in the Probabilistic dialog.'));
		return;
	}
	const key = `${prob.runId}|raw|${k}`;
	if (state.tableRaw?.key !== key) {
		state.tableRaw = { key, asking: true };
		askProbMatrices([k], 'all').then(
			(m) => (m ? { values: m.matrices[0], iterations: m.iterations } : { gone: true }),
			(e) => ({ failed: e.message }),
		).then((got) => {
			if (state.tableRaw?.key !== key) return;
			state.tableRaw = { key, asking: false, ...got };
			tableDirty = true;
			drawTable();
		});
	}
	const held = state.tableRaw;
	if (held.asking) {
		wrap.append(el('p', { className: 'hint' }, 'Reading every realisation…'));
		return;
	}
	const none = noSample(held, () => { state.tableRaw = null; drawTable(); });
	if (none) { wrap.append(none); return; }
	const times = prob.t;
	const iterations = held.iterations;
	const rows = Math.min(times.length, state.tableRows ?? TABLE_ROWS);
	const cols = Math.min(iterations, state.tableRawCols ?? TABLE_COLS);
	const table = el('table');
	table.append(el('thead', {}, el('tr', {},
		el('th', {}, `Time (${shownTimeUnit()})`),
		...Array.from({ length: cols }, (_, i) => el('th', {}, `#${(i + 1).toLocaleString()}`)))));
	const body = el('tbody');
	for (let j = 0; j < rows; j++) {
		const at = j * iterations;
		body.append(el('tr', {},
			el('td', {}, fmtValue(times[j])),
			...Array.from({ length: cols }, (_, i) => el('td', {}, fmtValue(held.values[at + i])))));
	}
	table.append(body);
	wrap.append(table);
	tableSheet = {
		cells: (times.length + 1) * (iterations + 1),
		rows: () => [
			[`Time (${shownTimeUnit()})`, ...Array.from({ length: iterations }, (_, i) => `#${i + 1}`)],
			...Array.from(times, (t, j) => [t, ...held.values.subarray(j * iterations, (j + 1) * iterations)]),
		],
	};
	const note = el('p', { className: 'hint table-hint' },
		`${out.label}${out.unit ? ` (${out.unit})` : ''}: `
		+ `${iterations.toLocaleString()} realisations over ${times.length.toLocaleString()} times. `
		+ `Showing ${cols.toLocaleString()} of them over `
		+ `${rows.toLocaleString()} times. `);
	if (cols < iterations) {
		const more = el('button', { className: 'ghost', type: 'button' },
			`Show ${Math.min(iterations - cols, TABLE_COLS).toLocaleString()} more realisations`);
		more.addEventListener('click', () => {
			state.tableRawCols = cols + TABLE_COLS;
			tableDirty = true;
			drawTable();
		});
		note.append(more, ' ');
	}
	if (rows < times.length) {
		const more = el('button', { className: 'ghost', type: 'button' },
			`Show ${Math.min(times.length - rows, TABLE_ROWS).toLocaleString()} more times`);
		more.addEventListener('click', () => {
			state.tableRows = rows + TABLE_ROWS;
			tableDirty = true;
			drawTable();
		});
		note.append(more, ' ');
	}
	note.append('The whole of it, for every kept series, goes out through '
		+ 'Save → Model with results.');
	wrap.append(note);
}

function drawSampleTable(wrap, outs) {
	// The question the scatter asks fetches exactly this: the columns unsorted
	// and paired by realisation. What there was stays until the answer is here.
	const before = state.tablePoints;
	askSampleColumns();
	const now = state.tablePoints;
	const held = now?.asking && before?.ys ? before : now;
	const none = noSample(now, () => { state.tablePoints = null; drawTable(); });
	if (none) { wrap.append(none); return; }
	if (!held || held.asking || !held.ys) {
		wrap.append(el('p', { className: 'hint' }, 'Working out the realisations…'));
		return;
	}
	const cols = [held.x, ...held.ys].filter(Boolean);
	if (!cols.length) {
		wrap.append(el('p', { className: 'hint' },
			'None of the selected series was kept by the probabilistic run.'));
		return;
	}
	const when = `${fmtTime(sampleTimes()?.[held.at])} ${shownTimeUnit()}`;
	wrap.append(el('p', { className: 'hint' },
		`One row per realisation, at ${when}. `
		+ `${(held.of ?? cols[0].values.length).toLocaleString()} were run`
		+ (cols[0].values.length !== held.of
			? `; ${cols[0].values.length.toLocaleString()} are listed — the rest were `
				+ 'screened out by the categories.' : '.')));

	const table = el('table');
	table.append(el('thead', {}, el('tr', {},
		el('th', {}, 'Realisation'),
		...cols.map((c) => el('th', {}, c.unit ? `${c.label} (${c.unit})` : c.label)))));
	// The summary above the rows: a thousand numbers are not read, they are
	// looked up. Of the realisations that gave one, by the statistics the
	// chart's bands and the table over time are drawn with.
	const shares = [['median', 0.5], ['5%', 0.05], ['95%', 0.95]];
	const summaries = cols.map(({ values }) => {
		const v = Float64Array.from(values);
		return [meanOf(v, 1, v.length)[0], ...quantiles(v, 1, v.length, shares.map(([, q]) => q)).map(({ y }) => y[0])];
	});
	const stats = ['mean', ...shares.map(([name]) => name)].map((name, k) => [name, ...summaries.map((s) => s[k])]);
	const without = cols.map(({ label, values }) => ({ label, n: values.reduce((n, v) => n + (Number.isFinite(v) ? 0 : 1), 0) }))
		.filter(({ n }) => n);
	if (without.length) {
		const alike = without.length === cols.length && without.every(({ n }) => n === without[0].n);
		const many = alike ? without[0].n.toLocaleString() + (cols.length > 1 ? ' of each' : '')
			: listed([...without.slice(0, 3).map(({ label, n }) => `${n.toLocaleString()} of ${label}`),
				...(without.length > 3 ? [`some of ${(without.length - 3).toLocaleString()} more`] : [])]);
		wrap.append(el('p', { className: 'hint' },
			`${many} gave no number, and the mean, the median and the percentiles are of the rest.`));
	}
	const body = el('tbody');
	for (const [name, ...values] of stats) {
		body.append(el('tr', { className: 'table-stat' },
			el('td', {}, name), ...values.map((v) => el('td', {}, fmtValue(v)))));
	}
	const all = cols[0].values.length;
	const rows = Math.min(all, state.tableRows ?? TABLE_ROWS);
	// Its own number, which a category that leaves some out does not change.
	const number = (i) => (held.realisations?.[i] ?? i) + 1;
	for (let i = 0; i < rows; i++) {
		body.append(el('tr', {},
			el('td', {}, String(number(i))),
			...cols.map((c) => el('td', {}, fmtValue(c.values[i])))));
	}
	table.append(body);
	wrap.append(table);
	tableSheet = {
		cells: (all + stats.length + 1) * (cols.length + 1),
		rows: () => [
			['Realisation', ...cols.map((c) => (c.unit ? `${c.label} (${c.unit})` : c.label))],
			...stats,
			...Array.from({ length: all }, (_, i) => [number(i), ...cols.map((c) => c.values[i])]),
		],
	};
	// Which of the series picked have no column here, and why.
	const kept = new Set(currentProb().outputs.map((o) => o.label));
	const notKept = outs.filter((o) => !kept.has(o.label)).map((o) => o.label);
	const more = outs.length - notKept.length - cols.length;
	if (more > 0) {
		wrap.append(el('p', { className: 'hint table-hint' },
			`The first ${cols.length.toLocaleString()} columns of ${(cols.length + more).toLocaleString()}: pick fewer to see the rest here.`));
	}
	if (notKept.length) {
		const said = notKept.length > 4 ? [...notKept.slice(0, 3), `${(notKept.length - 3).toLocaleString()} more`] : notKept;
		wrap.append(el('p', { className: 'hint table-hint' },
			`No realisations were kept of ${listed(said)}, so `
			+ `${said.length > 1 ? 'they have' : 'it has'} no column — see Choose blocks… in the Probabilistic dialog.`));
	}
	if (rows < all) {
		const further = el('button', { className: 'ghost', type: 'button' },
			`Show ${Math.min(all - rows, TABLE_ROWS).toLocaleString()} more`);
		further.addEventListener('click', () => { state.tableRows = rows + TABLE_ROWS; drawTable(); });
		wrap.append(further);
	}
}

/**
 * The same question the scatter asks, asked for the table's own sake.
 *
 * Every selected series against itself, so the table lists all of them rather
 * than all but the one the scatter is using as its x axis -- and as many as a
 * table has columns for, where the scatter stops at a dozen panels.
 */
function askSampleColumns() {
	const prob = currentProb();
	const r = state.results;
	if (!prob || !r) return;
	const labels = new Map(prob.outputs.map((o, k) => [o.label, k]));
	const ks = state.selected
		.map((i) => labels.get(r.outputs[i]?.label))
		.filter((k) => k !== undefined)
		.slice(0, TABLE_COLUMNS);
	const at = chartAtIndex();
	const key = `table|${keptNow(prob)}|${at}|${ks.join(',')}`;
	if (state.tablePoints?.key === key) return;
	if (!ks.length) { state.tablePoints = { key, x: null, ys: [], at, asking: false }; return; }
	if (prob.detached) { state.tablePoints = { key, at, gone: true }; return; }
	state.tablePoints = { key, x: null, ys: null, at, asking: true };
	ensureWorker().postMessage({
		type: 'prob-points', id: prob.runId, key, x: ks[0], ys: ks.slice(1), at,
	});
}

/** The Table's own mode control, which only a sample gives it a choice about. */
function renderTableMode() {
	const row = $('#table-mode-row');
	const mode = $('#table-mode');
	const at = $('#table-at');
	if (!row || !mode || !at) return;
	row.hidden = !currentProb() || !state.results;
	if (row.hidden) return;
	mode.value = state.tableMode;
	// Which run the rows are, over time.
	const which = $('#table-series');
	const real = $('#table-real');
	const now = tableSeriesNow();
	if (which) {
		which.hidden = state.tableMode !== 'time';
		if (!which.hidden) {
			const offer = tableSeriesOn();
			const key = offer.map(([k, says]) => (k === 'run' ? says : k)).join(',');
			if (which.dataset.keys !== key) {
				which.replaceChildren();
				for (const [value, label] of offer) which.append(el('option', { value }, label));
				which.dataset.keys = key;
			}
			which.value = now;
			which.title = 'What the rows are. A table of numbers cannot say which run it '
				+ 'is by looking, and after a sample there are several honest answers. '
				+ '*Every realisation* is the whole matrix — time down, realisation '
				+ 'across — and is offered one series at a time.';
		}
	}
	if (real) {
		real.hidden = state.tableMode !== 'time' || now !== 'realisation';
		if (!real.hidden) {
			real.max = String(currentProb().iterations);
			if (document.activeElement !== real) real.value = String(state.tableReal + 1);
			real.title = `Which of the ${currentProb().iterations.toLocaleString()} `
				+ 'realisations, as it was integrated during the run. Replaying one under '
				+ 'Analyse ▾ integrates it again and gives every series of it; this reads '
				+ 'the one already held.';
		}
	}
	at.hidden = state.tableMode !== 'at';
	if (at.hidden) return;
	listSampleTimes(at);
}

function renderTable() {
	tableDirty = true;
	// New results, or a different set of columns: back to the first page.
	state.tableRows = TABLE_ROWS;
	if (state.tab === 'table') drawTable();
}

function drawTable() {
	tableDirty = false;
	tableSheet = null;
	renderTableMode();
	renderTableSettings();
	renderRunKind();
	const r = shownRun();
	// The panel's own body, not the panel: the line above it says what kind of
	// run this is a table of, and that is written once rather than rebuilt with
	// every cell.
	const wrap = $('#table-body');
	keepKeyboard(wrap);
	wrap.replaceChildren();
	// Switching to the tab before anything has run: the same line the chart
	// shows, rather than a stack trace from reading `outputs` of nothing.
	if (!r) {
		wrap.append(pendingResults());
		return;
	}
	if (!r.outputs.length) {
		wrap.append(nothingToShow('tabulate'));
		return;
	}
	if (!state.selected.length) {
		wrap.append(el('div', { className: 'empty' },
			`Nothing is picked to tabulate. Tick blocks ${treePlace()} — or open one `
			+ 'and tick its indices — and their series are the columns here.'));
		return;
	}
	const outs = state.selected.map((i) => r.outputs[i]);
	// The realisations at one time rather than one run over every time: the
	// same question the chart's distribution answers as a picture, answered
	// here as numbers a reader can copy.
	if (state.tableMode === 'at' && currentProb()) {
		drawSampleTable(wrap, outs);
		return;
	}
	// Which run these rows are. With no sample there is only one answer and
	// the control is not shown; with one, the reader has said.
	const prob = currentProb();
	const which = prob ? tableSeriesNow() : 'run';
	// The whole matrix is a table of its own -- time down, realisation across.
	if (which === 'raw') { drawRawTable(wrap, outs[0]); return; }
	// Read from the sample where that is what is asked for, and from the
	// deterministic run otherwise. A sample is on the model's grid and a run
	// may not be, so the times come from whichever this is.
	const fetched = which === 'realisation' ? sampleRows() : null;
	if (which === 'realisation' && !fetched) {
		wrap.append(el('p', { className: 'hint' }, 'Reading that realisation…'));
		return;
	}
	const none = noSample(fetched, () => { state.tableCols = null; drawTable(); });
	if (none) { wrap.append(none); return; }
	const probAt = prob ? new Map(prob.outputs.map((o, k) => [o.label, k])) : null;
	const fromSample = (i, k) => {
		if (k === undefined) return null;
		if (which === 'mean') return bandOf(prob, k).mean;
		if (which === 'median') {
			const j = prob.quantiles.indexOf(0.5);
			return j < 0 ? null : bandOf(prob, k).q[j];
		}
		return fetched?.cols?.get(k) ?? null;
	};
	const cols = state.selected.map((i, pos) => {
		if (which === 'run') return column(r, i);
		const got = fromSample(i, probAt?.get(outs[pos].label));
		// A series the run did not keep has no realisations to report, and a
		// blank column says that better than the deterministic curve would,
		// which would silently be a different thing from its neighbours.
		return got ?? new Float64Array(0);
	});
	const times = which === 'run' ? r.t : (prob?.t ?? r.t);
	// Which columns the sample holds, marked as the chart's chips and the
	// tree mark them: whichever run the rows are of, these are the ones the
	// other readings of the sample can show.
	const held = sampleHolds()?.labels ?? null;
	// The deterministic runs, with a column per output per scenario where
	// scenarios are run beside the selected one -- grouped by output, so the
	// numbers to compare are side by side.
	const byScenario = which === 'run' && shownScenarioRuns({ hidden: false }).length
		? scenarioColumns(state.selected) : null;
	// What each column is, as its head says it and as text for a copy: the
	// output, or the output in one scenario, and its unit.
	const meta = byScenario
		? byScenario.map((c) => ({ label: c.label, unit: c.unit ?? '', text: c.unit ? `${c.label} (${c.unit})` : c.label }))
		: outs.map((o) => ({
			label: o.label, unit: o.unit ?? '', mark: held?.get(o.label) ?? null,
			text: o.unit ? `${o.label} (${o.unit})` : o.label,
		}));
	let shown = byScenario ? byScenario.map((c) => c.values()) : cols;
	// The run beside, a column after each output it has, as the chart draws a
	// line beside each. Beside this run's own numbers only, not a sample's: the
	// run beside is one run, and so is this.
	const stored = !byScenario && which === 'run' ? storedBeside(r) : null;
	let besideStored = 0;
	if (stored?.view) {
		const withMeta = [];
		const withCols = [];
		outs.forEach((o, pos) => {
			withMeta.push(meta[pos]);
			withCols.push(shown[pos]);
			const k = stored.at.get(o.label);
			if (k === undefined) return;
			const unit = stored.view.outputs[k].unit;
			// A probabilistic run beside is its median here, as on the chart.
			const line = besideLine(stored, o.label, column(stored.view, k));
			const tag = `${stored.tag}${line.stat ? `, ${line.stat}` : ''}`;
			withMeta.push({
				label: `${o.label} (${tag})`, unit: unit ?? '', stored: true,
				text: `${o.label} (${tag}${unit ? `, ${unit}` : ''})`,
			});
			withCols.push(line.values);
			besideStored++;
		});
		meta.splice(0, meta.length, ...withMeta);
		shown = withCols;
	}
	// A table a column per series is a table of a few hundred columns at most
	// before it is a wall: the rest are said, and the copy and the exports
	// carry them all.
	const allMeta = meta.slice();
	const allShown = shown;
	const wide = meta.length > TABLE_COLUMNS;
	if (wide) {
		meta.length = TABLE_COLUMNS;
		shown = shown.slice(0, TABLE_COLUMNS);
	}
	const timeUnit = shownTimeUnit();
	const layout = state.tableMode === 'time' || !prob ? state.tableLayout : 'time';
	const chosen = readNumberList(state.tableTimes).values;
	if (layout === 'peaks') {
		drawPeaksTable(wrap, allMeta, allShown, times, chosen, timeUnit);
		return;
	}
	if (layout === 'pivot') {
		drawPivotTable(wrap, r, cols, times, timeUnit);
		return;
	}
	const table = el('table');
	const heads = meta.map((m) => {
		if (m.stored) {
			return el('th', { className: 'is-stored', title: `${besideName(shownBeside(), { start: true })}, for comparison` }, m.text);
		}
		const mark = m.mark;
		return el('th', mark ? {
			className: `has-sample is-${mark}`,
			title: mark === 'varied' ? 'Varied by the probabilistic run' : 'Kept by the probabilistic run',
		} : {}, m.text, mark ? sampleMark(mark) : null);
	});
	table.append(el('thead', {}, el('tr', {},
		el('th', {}, `Time (${timeUnit})`), ...heads)));
	// At the times asked for, where some were: each curve read there, as a
	// derived value at a time reads one -- between its points, and held flat
	// beyond the run.
	const at = chosen.length ? chosen : null;
	const atCols = at ? shown.map((c) => (c.length ? valuesAt(times, c, at) : [])) : null;
	const body = el('tbody');
	const rows = at ? at.length : Math.min(times.length, state.tableRows ?? TABLE_ROWS);
	for (let i = 0; i < rows; i++) {
		const cells = at ? atCols : shown;
		body.append(el('tr', {},
			el('td', {}, fmtValue(at ? at[i] : times[i])),
			...cells.map((c) => el('td', {}, i < c.length ? fmtValue(c[i]) : '—'))));
	}
	table.append(body);
	wrap.append(table);
	// Every column, not only the ones drawn, and every row.
	const when = at ?? times;
	tableSheet = {
		cells: (when.length + 1) * (allShown.length + 1),
		rows: () => {
			const cells = at ? allShown.map((c) => (c.length ? valuesAt(times, c, at) : [])) : allShown;
			const out = [[`Time (${timeUnit})`, ...allMeta.map((m) => m.text)]];
			for (let i = 0; i < when.length; i++) out.push([when[i], ...cells.map((c) => (i < c.length ? c[i] : ''))]);
			return out;
		},
	};
	if (wide) {
		wrap.append(el('p', { className: 'hint table-hint' },
			`The first ${TABLE_COLUMNS} columns of ${(outs.length + besideStored).toLocaleString()}: pick fewer to `
			+ `see the rest here, or ${menuPressed()} the table to export them all.`));
	}
	if (byScenario && byScenario.some((c) => c.r !== r) && shownScenarioRuns({ hidden: false })
		.some((e) => !sameTimes(e.r.t, r.t))) {
		wrap.append(el('p', { className: 'hint table-hint' },
			'The scenarios took their own solver steps, so theirs are read onto these times '
			+ 'along a straight line between their own points.'));
	}
	if (stored?.note) wrap.append(el('p', { className: 'hint table-hint' }, stored.note));
	if (besideStored && !stored.sameTimes) {
		wrap.append(el('p', { className: 'hint table-hint' },
			`${besideName(shownBeside(), { start: true })} has times of its own, so its columns are read onto these along `
			+ 'a straight line between its points, with a dash outside them.'));
	}
	if (cols.some((c) => !c.length)) {
		wrap.append(el('p', { className: 'hint table-hint' },
			'A column of dashes is a series the run did not keep realisations of — see '
			+ 'Choose blocks… in the Probabilistic dialog.'));
	}
	if (at) {
		wrap.append(el('p', { className: 'hint table-hint' },
			`At ${at.length === 1 ? 'the time' : `the ${at.length} times`} asked for, read off each curve `
			+ 'between its points. Empty the box for every output time.'));
	} else if (rows < times.length) {
		const left = times.length - rows;
		const more = el('button', { className: 'ghost', type: 'button' },
			`Show ${Math.min(left, TABLE_ROWS).toLocaleString()} more`);
		more.addEventListener('click', () => {
			state.tableRows = rows + TABLE_ROWS;
			drawTable();
		});
		wrap.append(el('p', { className: 'hint table-hint' },
			`Showing the first ${rows.toLocaleString()} of `
			+ `${times.length.toLocaleString()} times. Copy, or ${menuPressed()} the table to `
			+ `export, takes all of them. `, more));
	} else {
		wrap.append(el('p', { className: 'hint table-hint' },
			`Copy puts it on the clipboard for a spreadsheet; ${menuPressed()} it to export it as CSV.`));
	}
}

/** How many columns the table draws before it says how many more there are. */
const TABLE_COLUMNS = 400;

/**
 * What Copy and the export as CSV write, for the table on screen: rows of
 * cells, the head first, every row of it -- not only the ones drawn -- and how
 * many cells that is, for what is too large to be one text. Set by whichever
 * layout drew the table last; null where there is no table.
 *
 * @type {{cells: number, rows: () => Array<Array<string|number>>}|null}
 */
let tableSheet = null;

const sheetOf = (rows) => ({ cells: rows.length * (rows[0]?.length ?? 0), rows: () => rows });

/** The most cells written as one text: a hundred megabytes, about. */
const MOST_CELLS = 5e6;

/**
 * The peaks: a row per series, with its highest value, when it got there,
 * what it adds up to over the run, and its value at each time asked for.
 */
function drawPeaksTable(wrap, meta, shown, times, chosen, timeUnit) {
	const atHeads = chosen.map((t) => `At ${fmtValue(t)} ${timeUnit}`);
	const headText = ['Series', 'Unit', 'Peak', `Time of peak (${timeUnit})`, `Integral (unit × ${timeUnit})`, ...atHeads];
	const table = el('table', { className: 'table-peaks' });
	// A row is a series, not a time, so the rows can be in the order of any
	// column: each head is pressed for that -- which peaks highest, which last.
	table.append(el('thead', {}, el('tr', {},
		...headText.map((h, col) => sortHead('peaks', h, col, col < 2 ? 'text' : 'number')))));
	const body = el('tbody');
	const sheet = [headText];
	// A curve still going up when the run ends has its highest at the last
	// output time because that is where the run stopped: its peak, and the
	// time of it, are the run's last value and may come later. Said in the
	// row, beside the time, and counted under the table.
	const rising = [];
	// Every series' numbers first, then the rows in the order asked for.
	const lines = meta.map((m, k) => {
		const c = shown[k];
		const row = c?.length ? peakRow(times, c, chosen) : null;
		const cells = row ? [row.peak, row.at, row.total, ...row.values] : [NaN, NaN, NaN, ...chosen.map(() => NaN)];
		if (row?.rising) rising.push(k);
		return { m, row, cells };
	});
	const sort = sortOf('peaks', headText.length);
	const order = sort
		? sortedRows(lines.map(({ m, cells }) => (sort.col === 0 ? m.label : sort.col === 1 ? m.unit : cells[sort.col - 2])), sort.dir)
		: lines.map((_, k) => k);
	for (const k of order) {
		const { m, row, cells } = lines[k];
		body.append(el('tr', row?.rising ? { className: 'is-rising' } : {},
			el('td', {}, m.label),
			el('td', { className: 'unit' }, m.unit),
			...cells.map((v, i) => (i === 1 && row?.rising
				? el('td', { className: 'peak-at-end' }, fmtValue(v),
					el('span', { className: 'peak-rising' }, ' still rising'))
				: el('td', {}, fmtValue(v))))));
		sheet.push([m.label, m.unit, ...cells]);
	}
	// The copy says it too, in a column of its own, where any row is.
	if (rising.length) {
		sheet[0] = [...sheet[0], 'Still rising at the end'];
		const at = new Set(rising);
		order.forEach((k, j) => sheet[j + 1].push(at.has(k) ? 'yes' : ''));
	}
	table.append(body);
	wrap.append(table);
	tableSheet = sheetOf(sheet);
	if (sort) wrap.append(sortNote('peaks', headText[sort.col], sort, sort.col < 2 ? 'text' : 'number'));
	if (rising.length) {
		const one = rising.length === 1;
		wrap.append(el('p', { className: 'hint table-hint peak-rising-note' },
			`${one ? 'One series is' : `${rising.length.toLocaleString()} series are`} still rising `
			+ `when the run ends: ${one ? 'its' : 'their'} highest is at the last output time, `
			+ `${times.length ? fmtValue(times[times.length - 1]) : ''} ${timeUnit}, because that is where `
			+ `the run stops, and the curve${one ? '’s' : 's’'} own peak may come after it. A run that `
			+ 'ends later finds it.'));
	}
	wrap.append(el('p', { className: 'hint table-hint' },
		'The integral is the curve added up over the run, by the trapezium rule between its points. '
		+ (chosen.length ? '' : 'Type times in At times for a column of each curve’s value there. ')
		+ (sort ? '' : 'A column’s heading puts the rows in its order.')));
}

/** How a table is sorted, where the column it was sorted by is still there. */
function sortOf(layout, columns) {
	const sort = state.tableSort[layout];
	return sort && sort.col < columns ? sort : null;
}

/** Which end of a column comes first, in words. */
const sortFirst = (kind, dir) => (kind === 'text' ? (dir > 0 ? 'A' : 'Z') : `the ${dir > 0 ? 'smallest' : 'largest'}`);

/**
 * A column's head that puts the table's rows in the column's order: a button,
 * so that it is reached and pressed from the keyboard as well, with which way
 * the rows are sorted said to a screen reader and shown as an arrow.
 *
 * @param {'peaks'|'pivot'} layout whose order it sets
 * @param {string} text the head's words
 * @param {number} col its column
 * @param {'number'|'text'} kind what the column holds
 */
function sortHead(layout, text, col, kind) {
	const sort = state.tableSort[layout];
	const dir = sort?.col === col ? sort.dir : 0;
	// No tooltip: the line under the table says what a heading does, and the
	// Table's (i) the rest.
	const press = el('button', { type: 'button', className: 'th-sort' }, text, el('span', { className: 'th-sort-mark', 'aria-hidden': 'true' }, dir > 0 ? '\u25b2' : dir < 0 ? '\u25bc' : ''));
	press.addEventListener('click', () => {
		state.tableSort[layout] = nextSort(state.tableSort[layout], col, kind);
		drawTable();
		// The table is drawn anew, heads and all: the one pressed keeps the
		// keyboard, so that a second press needs no finding it again.
		$('#table-body')?.querySelectorAll('.th-sort')[col]?.focus();
	});
	return el('th', {
		className: `is-sortable${dir ? ' is-sorted' : ''}`,
		'aria-sort': dir > 0 ? 'ascending' : dir < 0 ? 'descending' : 'none',
	}, press);
}

/** The line under a sorted table: by what, which way, and the way back. */
function sortNote(layout, head, sort, kind) {
	const back = el('button', { type: 'button' }, 'As picked');
	back.addEventListener('click', () => { state.tableSort[layout] = null; drawTable(); });
	// What the heading does next is not the same thing twice.
	const again = nextSort(sort, sort.col, kind) ? 'turns them round' : 'gives them back as picked';
	return el('p', { className: 'hint table-hint table-sorted' },
		`In the order of ${head}, ${sortFirst(kind, sort.dir)} first, and Copy takes the rows as they stand. `
		+ `The heading again ${again}. `, back);
}

/** The two sides of a pivot: what was asked for, where the picked series have it. */
function pivotAxes(lists, blocks) {
	const rows = lists.includes(state.pivot.rows) ? state.pivot.rows : (lists[0] ?? null);
	let cols = state.pivot.cols === 'block'
		|| (lists.includes(state.pivot.cols) && state.pivot.cols !== rows) ? state.pivot.cols : null;
	if (!cols) cols = blocks.length > 1 ? 'block' : (lists.find((l) => l !== rows) ?? 'block');
	return { rows, cols };
}

/** What a pivot's cells can be, as the box offers them. */
const PIVOT_VALUES = [
	['peak', 'the peak'],
	['time_of_peak', 'the time of the peak'],
	['integral', 'the integral'],
	['at', 'the value at a time'],
];

/**
 * The pivot: one index list down the side and another -- or the blocks --
 * across the top, each cell one number of the series there. Series that
 * differ in neither are added before the number is taken -- but not a
 * becquerel to a becquerel a year: a cell with series of two units is empty.
 */
function drawPivotTable(wrap, r, cols, times, timeUnit) {
	const { lists, blocks } = pivotChoices(r.outputs, state.selected);
	const { rows, cols: across } = pivotAxes(lists, blocks);
	if (!rows) {
		wrap.append(el('div', { className: 'empty' },
			'A pivot puts an index list down the side, and none of the series picked is indexed by one. '
			+ 'Pick a block over the nuclides, say.'));
		return;
	}
	const valuesOf = new Map(state.selected.map((i, k) => [i, cols[k]]));
	const { rowKeys, colKeys, cells, summed, together, mixed, left, units } = pivotCells(r.outputs, state.selected, { rows, cols: across });
	const kind = state.pivot.value;
	const at = kind === 'at' ? (readNumber(state.pivot.at) ?? times[times.length - 1]) : NaN;
	const n = times.length;
	const valueOfCell = (key) => {
		const idx = cells.get(key);
		if (!idx?.length || mixed.has(key)) return NaN;
		const sum = new Float64Array(n);
		for (const i of idx) {
			const v = valuesOf.get(i);
			if (!v || v.length < n) return NaN;
			for (let j = 0; j < n; j++) sum[j] += v[j];
		}
		return cellValue(kind, times, sum, at);
	};
	const word = PIVOT_VALUES.find(([k]) => k === kind)?.[1] ?? 'the peak';
	const colText = (c) => {
		const unit = kind === 'time_of_peak' ? timeUnit : units.get(c);
		return unit ? `${c} (${unit}${kind === 'integral' ? ` × ${timeUnit}` : ''})` : String(c);
	};
	const headText = [rows, ...colKeys.map(colText)];
	const table = el('table', { className: 'table-pivot' });
	// The rows in the order of a column, as the peaks table's are: the list
	// down the side by name, or by the numbers under one head.
	table.append(el('thead', {}, el('tr', {},
		...headText.map((h, col) => sortHead('pivot', h, col, col ? 'number' : 'text')))));
	const body = el('tbody');
	const sheet = [headText];
	const lines = rowKeys.map((rk) => ({ rk, values: colKeys.map((ck) => valueOfCell(`${rk}\u0001${ck}`)) }));
	const sort = sortOf('pivot', headText.length);
	const order = sort
		? sortedRows(lines.map(({ rk, values }) => (sort.col ? values[sort.col - 1] : rk)), sort.dir)
		: lines.map((_, k) => k);
	for (const k of order) {
		const { rk, values } = lines[k];
		body.append(el('tr', {}, el('td', {}, rk), ...values.map((v) => el('td', {}, fmtValue(v)))));
		sheet.push([rk, ...values]);
	}
	table.append(body);
	wrap.append(table);
	tableSheet = sheetOf(sheet);
	if (sort) wrap.append(sortNote('pivot', headText[sort.col], sort, sort.col ? 'number' : 'text'));
	const notes = [`Each cell is ${word}${kind === 'at' ? ` at ${fmtValue(at)} ${timeUnit}` : ''} of the series there.`];
	if (summed.length) notes.push(`Series that differ only in ${summed.join(' and ')} are added up first.`);
	if (together.length) {
		const few = together.length > 6 ? `${together.length.toLocaleString()} blocks` : listed(together);
		notes.push(`${few} are added up${summed.length ? ' too' : ' first'}, where a cell has more than one of them: `
			+ 'the blocks across the top keep them apart.');
	}
	if (mixed.size) {
		notes.push(`Not where their units differ: ${mixed.size === 1 ? 'a cell' : `${mixed.size.toLocaleString()} cells`} with `
			+ `${listed([...new Set([...mixed.values()].flat())])} in ${mixed.size === 1 ? 'it is' : 'them are'} left empty.`);
	}
	if (left) {
		notes.push(`${left === 1 ? 'One series picked is' : `${left.toLocaleString()} series picked are`} not indexed by `
			+ `${rows}${across === 'block' ? '' : ` and ${across}`}, and ${left === 1 ? 'is' : 'are'} left out.`);
	}
	wrap.append(el('p', { className: 'hint table-hint' }, notes.join(' ')));
}

/**
 * The Table's own settings, beside what produced it: how it is laid out, the
 * times it is read at, and for a pivot its two sides and what a cell is --
 * then Copy. A box being typed in is left as it is.
 *
 * The realisations themselves, at one time or all of them, are laid out in one
 * way, so Copy is all there is for those.
 */
function renderTableSettings() {
	const host = $('#table-settings');
	if (!host) return;
	const r = shownRun();
	host.hidden = !r;
	if (host.hidden) return;
	const copy = el('button', {
		type: 'button', className: 'ghost',
		title: 'The whole table, every row of it, as text a spreadsheet takes from the clipboard',
	}, 'Copy');
	copy.addEventListener('click', copyTable);
	const realisations = !!currentProb() && (state.tableMode === 'at' || tableSeriesNow() === 'raw');
	if (!realisations && host.contains(document.activeElement) && document.activeElement.matches('input')) return;
	keepKeyboard(host);
	host.replaceChildren();
	if (realisations) { host.append(copy); return; }
	const redraw = () => { renderTable(); renderTableSettings(); };
	const layout = el('select', { 'aria-label': 'How the table is laid out' },
		...[['time', 'over time'], ['peaks', 'peaks'], ['pivot', 'pivot']]
			.map(([v, label]) => el('option', { value: v, selected: state.tableLayout === v }, label)));
	layout.addEventListener('change', () => { state.tableLayout = layout.value; redraw(); });
	host.append(el('label', { className: 'cs-tick' }, 'Layout', layout));
	if (state.tableLayout !== 'pivot') {
		const times = el('input', {
			type: 'text', className: 'table-times', value: state.tableTimes, spellcheck: false, autocomplete: 'off',
			placeholder: state.tableLayout === 'time' ? 'every output time' : 'e.g. 1e3; 1e4; 1e5',
			'aria-label': 'At these times',
			title: 'Times to read each curve at, separated by semicolons or spaces: 1e3; 1e4; 1e5. '
				+ 'A comma between digits is a decimal point.',
		});
		times.addEventListener('change', () => {
			const { bad } = readNumberList(times.value);
			state.tableTimes = times.value;
			if (bad.length) {
				times.setAttribute('aria-invalid', 'true');
				flash(`Not a time: ${bad.map((b) => `“${b}”`).join(', ')}.`, 'warn');
			} else times.removeAttribute('aria-invalid');
			renderTable();
		});
		times.addEventListener('keydown', (ev) => enterTakes(ev, times));
		host.append(el('label', { className: 'cs-tick' }, 'At times', times));
	} else {
		const { lists, blocks } = pivotChoices(r.outputs, state.selected);
		const { rows, cols } = pivotAxes(lists, blocks);
		const side = (label, value, options, key) => {
			const sel = el('select', { 'aria-label': label },
				...options.map(([v, text]) => el('option', { value: v, selected: v === value }, text)));
			sel.addEventListener('change', () => {
				state.pivot[key] = sel.value;
				// Another list across the top, or other numbers in the cells:
				// the column the rows were in the order of is not that column now.
				state.tableSort.pivot = null;
				redraw();
			});
			return el('label', { className: 'cs-tick' }, label, sel);
		};
		if (rows) {
			host.append(side('Rows', rows, lists.map((l) => [l, l]), 'rows'));
			host.append(side('Columns', cols, [...lists.filter((l) => l !== rows).map((l) => [l, l]), ['block', 'blocks']], 'cols'));
		}
		host.append(side('Cells', state.pivot.value, PIVOT_VALUES, 'value'));
		if (state.pivot.value === 'at') {
			const atBox = el('input', {
				type: 'text', className: 'table-times', value: state.pivot.at, spellcheck: false,
				placeholder: 'the end', 'aria-label': 'At which time',
			});
			atBox.addEventListener('change', () => {
				const v = atBox.value.trim();
				if (v && readNumber(v) == null) {
					atBox.setAttribute('aria-invalid', 'true');
					flash(`“${v}” is not a time.`, 'warn');
					return;
				}
				state.pivot.at = v;
				renderTable();
			});
			atBox.addEventListener('keydown', (ev) => enterTakes(ev, atBox));
			host.append(el('label', { className: 'cs-tick' }, 'at', atBox));
		}
	}
	host.append(copy);
}

/**
 * The table drawn with every series in it here: of this run, of the scenarios and of the
 * run beside it, each of which comes when its own worker has worked it out. What it
 * shows may be changed while they come, so it is drawn until there is nothing to wait for.
 */
async function tableHere(r) {
	while (r === shownRun()) {
		const lacks = new Map();
		notHere = [];
		try {
			drawTable();
			for (const { r: of, i } of notHere) lacks.set(of, [...(lacks.get(of) ?? []), i]);
		} finally {
			notHere = null;
		}
		if (!lacks.size) return;
		await Promise.all([...lacks].map(([of, indices]) => ensureColumns(of, indices)));
	}
}

/**
 * The table on screen as rows of cells, the whole of it: what Copy and the
 * export as CSV write. Null where there is none, or more than one text can be,
 * each said as it is found; `done` is the word for what was asked.
 */
async function wholeTable(done) {
	const r = shownRun();
	if (!r) return null;
	try {
		await tableHere(r);
	} catch (e) {
		flash(`Not ${done}: ${whyOf(e, String(e))}`, 'warn');
		return null;
	}
	if (r !== shownRun()) { flash(`Not ${done}: another run has taken the place of the one in the table.`, 'warn'); return null; }
	if (!tableSheet) { flash(`Not ${done}: there is no table yet.`, 'warn'); return null; }
	if (tableSheet.cells > MOST_CELLS) {
		flash(`Not ${done}: the whole table is ${tableSheet.cells.toLocaleString()} cells, and at most `
			+ `${MOST_CELLS.toLocaleString()} can be. Pick fewer series, or have it as HDF5 from Save….`, 'warn');
		return null;
	}
	return tableSheet.rows();
}

/**
 * What the table on screen is, where it is something else than this model's own
 * run with a row per output time: for what is said of a file of it. Empty
 * where it is that.
 */
function tableIs() {
	const prob = currentProb();
	if (prob && state.tableMode === 'at') {
		return `the realisations at ${fmtTime(sampleTimes()?.[chartAtIndex()])} ${shownTimeUnit()}`;
	}
	const which = prob ? tableSeriesNow() : 'run';
	if (which === 'raw') return 'every realisation';
	const beside = shownBeside() && storedView() ? besideName() : '';
	const of = {
		median: 'the median of the realisations',
		mean: 'the mean of the realisations',
		realisation: `realisation ${(state.tableReal + 1).toLocaleString()}`,
		run: state.results?.replayed != null ? runName() : null,
	}[which] ?? (state.results ? '' : beside);
	const how = { peaks: 'the peaks', pivot: 'the pivot' }[state.tableLayout];
	if (how) return of ? `${how} of ${of}` : how;
	if (readNumberList(state.tableTimes).values.length) return of ? `${of}, at the times asked for` : 'the values at the times asked for';
	return of || (beside && which === 'run' ? `this run and ${beside}` : '');
}

/** That table as CSV, as it stands: the rows and columns Copy takes. */
async function downloadTableCSV(what) {
	const rows = await wholeTable('exported');
	if (!rows) return;
	const kind = currentProb() && state.tableMode === 'at' ? 'realisations' : state.tableLayout === 'time' ? 'table' : state.tableLayout;
	const where = await saveExport(`${slug(state.raw.name)}-${kind}.csv`, rowsAsCSV(rows), 'csv');
	if (where == null) return;
	flash(`Exported ${what}, ${(rows.length - 1).toLocaleString()} row${rows.length === 2 ? '' : 's'}${where}.`, 'info');
}

/**
 * Puts the table on the clipboard, tab-separated, which is what a spreadsheet
 * pastes into cells: every row of it, after asking the run for any column it
 * has not worked out yet.
 */
async function copyTable() {
	const rows = await wholeTable('copied');
	if (!rows) return;
	const text = toTSV(rows);
	let done = false;
	try {
		await navigator.clipboard.writeText(text);
		done = true;
	} catch {
		// No clipboard for a page without focus or permission: the old way,
		// through a selection.
		const box = el('textarea', { value: text, readOnly: true });
		box.style.position = 'fixed';
		box.style.opacity = '0';
		document.body.append(box);
		box.select();
		try { done = document.execCommand('copy'); } catch { done = false; }
		box.remove();
	}
	flash(done
		? `Copied ${(rows.length - 1).toLocaleString()} rows — paste them into a spreadsheet.`
		: 'The browser would not let the table be copied.', done ? 'info' : 'warn');
}

/**
 * Which half of the Generated tab is showing, and the last check's report.
 *
 * The report is kept on the module rather than in `state` because it is about
 * the *built system* rather than about the model or a run: it survives a run,
 * and it is thrown away by an edit, which `state.rev` already tracks.
 */
const generated = {
	view: 'code',
	// The picture and the check are asked for separately: the pattern is
	// structural and costs the build, the check costs an evaluation of the
	// whole model per colour group and per sampled column.
	pattern: null,
	check: null,
	rev: -1,
	model: null,
	busy: null,        // 'pattern' | 'check' | null
	progress: 0,
	// Which of its questions is the latest, counted here: a run made
	// meanwhile moves `state.runId` on, and the answer was dropped for it.
	asked: 0,
	// Why the last one had no answer, in words, until the model is another or
	// the reader tries again.
	failed: null,
};

/** Whether the matrix is what is on the page. */
const jacobianUp = () => state.tab === 'code' && generated.view === 'jacobian';

/** The Derivative code / Jacobian switch. */
function showGeneratedView(which) {
	generated.view = which === 'jacobian' ? 'jacobian' : 'code';
	for (const b of document.querySelectorAll('[data-codeview]')) {
		const on = b.dataset.codeview === generated.view;
		b.classList.toggle('is-on', on);
		b.setAttribute('aria-pressed', String(on));
	}
	$('#codeview').hidden = generated.view !== 'code';
	$('#jacview').hidden = generated.view !== 'jacobian';
	syncCodeCopy();
	$('#codehint').textContent = generated.view === 'jacobian'
		? 'The matrix df/dy the stiff solvers are handed, and whether it is the '
			+ 'derivative of the code beside it.'
		: 'The derivative function generated from this model\u2019s equations, '
			+ 'compiled by the JavaScript engine before the solve.';
	if (generated.view === 'jacobian') renderJacobian();
}

/** Asks the worker for one of the two; the reply names which it is. */
function askJacobian(what) {
	if (generated.busy) return;
	if (state.running) { flash('A run is already going. Stop it first.', 'warn'); return; }
	generated.busy = what;
	generated.progress = 0;
	generated.failed = null;
	generated.asked += 1;
	renderJacobian();
	try {
		ensureWorker().postMessage({
			type: what === 'check' ? 'jacobian-check' : 'jacobian-pattern',
			id: generated.asked,
			rev: state.rev,
			project: structuredClone(engineRaw()),
		});
	} catch (e) {
		// The model as a run takes it can be refused: a data file the page does not hold.
		jacobianFailed(whyOf(e, String(e)));
	}
}

/** There is no matrix, or no check of it, and why: said in the view, with a way to try again. */
function jacobianFailed(why) {
	generated.busy = null;
	generated.failed = why;
	if (jacobianUp()) renderJacobian();
}

function acceptJacobianProgress(m) {
	if (m.id !== generated.asked || generated.busy !== 'check') return;
	generated.progress = m.fraction;
	if (jacobianUp()) showCheckProgress($('#jacview'), m.fraction);
}

/** Whether an answer is to the question that is out, of the model as it is: `generated.busy` ends with it. */
function answersJacobian(m) {
	if (m.id !== generated.asked || !generated.busy) return false;
	generated.busy = null;
	if (generated.rev === state.rev && generated.model === state.raw) return true;
	// Of the model before an edit: the view asks again, of this one.
	if (jacobianUp()) renderJacobian();
	return false;
}

function acceptJacobianPattern(m) {
	if (!answersJacobian(m)) return;
	generated.pattern = m.report;
	generated.check = null;
	if (jacobianUp()) renderJacobian();
	if (!m.report.available) flash('This model has no analytic Jacobian.', 'warn');
}

function acceptJacobianCheck(m) {
	if (!answersJacobian(m)) return;
	generated.check = m.report;
	if (m.report.available) generated.pattern = m.report;
	if (jacobianUp()) renderJacobian();
	const r = m.report;
	if (!r.available) { flash('This model has no analytic Jacobian.', 'warn'); return; }
	const said = {
		agrees: 'Jacobian check: every resolvable entry agrees with finite differences.',
		differs: `Jacobian check: ${r.disagreements} entr`
			+ `${r.disagreements === 1 ? 'y differs' : 'ies differ'} from finite differences.`,
		missing: `Jacobian check: the pattern is missing ${r.missing} entr`
			+ `${r.missing === 1 ? 'y' : 'ies'} the model has.`,
		colouring: 'Jacobian check: the colouring is not a colouring.',
	}[r.verdict];
	flash(said, r.verdict === 'agrees' ? 'ok' : 'warn');
}

/**
 * Light or dark, or as the system has it for null. Framed in the site's page
 * the switch is the page's, which has two ways and sends the choice back in.
 */
function setTheme(theme) {
	const root = document.documentElement;
	if (sitechrome.framed()) {
		if (theme !== root.getAttribute('data-theme')) sitechrome.otherTheme();
		return;
	}
	if (theme) root.setAttribute('data-theme', theme);
	else root.removeAttribute('data-theme');
	themeChanged();
}

/**
 * Every canvas repainted, because a canvas is pixels and not styles.
 *
 * Everything else on the page follows the theme for free: the stylesheet
 * redefines its custom properties and the browser repaints. A canvas does not
 * -- it keeps whatever was painted into it, in whatever colours were read at
 * the time -- so each one has to be told. Two things change the theme, the
 * button and the system's own setting, and both come through here so that
 * neither can be the one somebody forgets.
 */
function themeChanged() {
	// Drawn again rather than repainted: a named line's colour is moved to
	// stand off the ground it is drawn on, and the swatches beside the chart
	// -- the legend, the tree's boxes, the chips -- carry that colour too.
	if (shownRun() && state.selected.length) renderChart();
	else chart?.draw();
	// A chart on the app is a canvas too, and reads the palette when drawn.
	if (state.appSession.mode === 'run') redrawAppRun();
	else if (state.tab === 'app') renderAppDesignerView();
	if (jacobianUp()) renderJacobian();
	// The run on the model is tinted in the theme's own steps of its hue.
	holdings.ramp = null;
	if (holdings.on) renderHoldings();
}

function renderJacobian() {
	// An edit invalidates both, and so does a different model: the matrix is
	// generated from the equations. The model itself is compared as well as
	// the counter, the way `matrixBuilt` does -- two ways of asking the same
	// question, and the cheaper one catches a file that arrives without
	// touching the counter.
	if (generated.rev !== state.rev || generated.model !== state.raw) {
		Object.assign(generated, {
			pattern: null, check: null, busy: null, failed: null, rev: state.rev, model: state.raw,
		});
	}
	// Opening the view draws the picture without being asked. It is the cheap
	// half -- structural, no differencing -- and a view that showed a button
	// where a drawing could be is a view that makes you ask for what you came
	// to look at. Not while a run is going, which it waits for (`setRunning`),
	// nor again after one that failed: the same model would fail again.
	if (!generated.pattern && !generated.busy && !generated.failed && !state.running) {
		askJacobian('pattern');
		return;
	}
	renderJacobianView($('#jacview'), {
		pattern: generated.pattern,
		check: generated.check,
		stats: state.results?.stats ?? null,
		busy: generated.busy,
		failed: generated.failed,
		progress: generated.progress,
		onCheck: () => askJacobian('check'),
		onDraw: () => askJacobian('pattern'),
	});
}

/**
 * What the Derivative code view says: the generated code, or why there is
 * none to show. `code` tells the two apart, since both are text in the same
 * box and only one of them is worth copying.
 *
 * @returns {{ text: string, code: boolean }}
 */
function generatedCode() {
	if (!state.results) {
		return {
			code: false,
			text: 'Run the model to see the derivative function generated '
				+ 'from its equations.',
		};
	}
	const src = state.results.generatedSource;
	if (!src) {
		// A run an engine on this machine holds: the page did not build the
		// model to hold it.
		return {
			code: false,
			text: `This run was solved on ${ENGINE_NAMES[state.results.engine] ?? 'an engine on this machine'}, `
				+ 'whose code is its own. Run the model in the browser to see the derivative function generated here.',
		};
	}
	// Three passes, in the order they run. The derivative is only the last of
	// them: what reads neither the clock nor the state is worked out once when
	// the model is built, what reads only the clock once per instant, and the
	// rest on every call. Showing only `dydt` would hide most of the model --
	// on a large assessment, all but a couple of hundred slots of it.
	const parts = [];
	if (src.invariant && /X\[/.test(src.invariant)) {
		parts.push(
			'// ===== worked out once, when the model is built ==================',
			'// Neither the clock nor the state reaches these, so they are left in',
			'// place for the whole run.',
			src.invariant,
			'',
		);
	}
	if (src.atInstant && /X\[/.test(src.atInstant)) {
		parts.push(
			'// ===== worked out once per instant ===============================',
			'// These move with the clock and nothing else, and a stiff solver asks',
			'// for the derivative several times at one instant -- every Newton',
			'// iteration of a step, every colour of a differenced Jacobian.',
			src.atInstant,
			'',
		);
	}
	parts.push(
		'// ===== dy/dt, on every call ======================================',
		src.dydt,
	);
	if (src.forResults && /X\[/.test(src.forResults)) {
		parts.push(
			'',
			'// ===== worked out for results, recorders and events =============',
			'// These follow the state, but nothing in dy/dt reads them, so the',
			'// derivative and its Jacobian leave them out. They are worked out',
			'// where a result, a recorder or an event asks for them.',
			src.forResults,
		);
	}
	if (src.jacobian) {
		const rows = state.results.jacobian?.budgetRows;
		parts.push(
			'',
			'// ===== J * v, the Jacobian by forward-mode differentiation =======',
			'// Seeded once per colour group, which is how the whole of df/dy is',
			'// recovered in a handful of passes instead of one per state.',
			...(rows === 'diagonal' ? [
				'// The mass-balance audit\'s budget rows are left at their diagonal:',
				'// nothing reads a budget, and a Newton iteration needs no more.',
			] : rows === 'exact' ? [
				'// The mass-balance audit\'s budget rows are generated whole: this',
				'// solver puts the matrix into its formula, or colours it itself.',
			] : []),
			src.jacobian,
		);
		if (src.jacobianRows) {
			parts.push(
				'',
				'// ===== J * v over the busiest rows alone ===========================',
				'// A few rows gather from many states, and would need as many passes',
				'// as they have entries. This function works out only the terms that',
				'// write them, in passes coloured by those rows alone, and the passes',
				'// of the function above are coloured without them. Every entry is',
				'// the same, to the last bit, as one pass per colour of the whole.',
				src.jacobianRows,
			);
		}
	} else if (state.results.jacobian?.reason) {
		parts.push('', `// No analytic Jacobian: ${state.results.jacobian.reason}.`,
			'// df/dy is differenced instead.');
	}
	return { code: true, text: parts.join('\n') };
}

function renderCode() {
	$('#codeview').textContent = generatedCode().text;
	syncCodeCopy();
}

/**
 * Copy, on the Generated code tab: there for the code and not for the
 * Jacobian's picture, and grey while the box holds a sentence about why there
 * is no code instead of code. Asked without putting the code together, which
 * on a model of an assessment's size is megabytes of text.
 */
function syncCodeCopy() {
	const copy = $('#codecopy');
	copy.hidden = generated.view !== 'code';
	copy.disabled = !state.results?.generatedSource;
}

/**
 * All of the generated code onto the clipboard: the box shows a few dozen
 * lines of what is thousands on a model of any size, and selecting it by hand
 * means dragging to the end of it. Asked of the run again rather than read
 * back from the box, so that it is the code whatever the box was last told.
 */
function copyGeneratedCode() {
	const made = generatedCode();
	if (!made.code) {
		flash('There is no generated code to copy yet: run the model in the browser first.', 'warn');
		return;
	}
	copyText(made.text, 'the generated code');
}

// --- files ---------------------------------------------------------------------

/**
 * Which blocks a run keeps: the model's endpoints.
 *
 * The usual answer to "which of these three thousand blocks did I want?"
 * is its endpoint list, which this tool reads out of the file. The dialog
 * opens on that list when the model came with one, and what is chosen is saved
 * back to the model -- so the next run keeps the same, and the list travels
 * with the project file. Choosing only: writing any of it to a file is Save….
 */
async function openEndpoints(onSaved = null) {
	const still = whileOpen();
	const r = state.results;
	// Without a run there is still a list: what a run *would* report is a
	// function of the layout, and the layout exists as soon as the model
	// builds. Which is the case this dialog is most for -- the point of
	// choosing endpoints is to say what a run should keep *before* it keeps
	// everything, and a model whose full result is 2.8 GB is exactly the model
	// nobody wants to run twice to find that out.
	const outputs = outputsNow();
	if (!outputs) {
		flash('The blocks to choose from come from the model, and this one will not '
			+ 'build — the strip above says what is wrong.', 'warn');
		return;
	}
	if (!outputs.some((o) => ed.canBeEndpoint(o.kind))) {
		flash('There is nothing to choose from yet: the endpoints are blocks a run gives results of, '
			+ 'and this model has none.', 'warn');
		return;
	}
	try {
		const { openEndpointPicker } = await import('./endpoints.js');
		if (!still()) return;
		openEndpointPicker({
			// Never a parameter: a probabilistic run keeps the ones it varies
			// whatever this says, and the rest are one number in every
			// realisation. See `canBeEndpoint`.
			outputs: outputs.filter((o) => ed.canBeEndpoint(o.kind)),
			// No run, no output grid: the picker says the rate rather than
			// pricing a file nobody is writing yet.
			times: r ? r.t.length : 0,
			endpoints: ed.endpoints(state.raw),
			// What the table is showing, as the fallback for a model that came
			// with no list of its own.
			shown: r ? [...new Set(state.selected.map((i) => r.outputs[i]?.block).filter(Boolean))] : [],
			onRemember: (names) => {
				// The same blocks are not an edit, in whatever order. Compared
				// with what the model's list comes to rather than with the
				// file's, which may still name parameters -- and writing it
				// back only to drop those would put a dot on Save for a Done
				// that changed nothing.
				const was = new Set(ed.endpoints(state.raw));
				const same = names.length === was.size && names.every((n) => was.has(n));
				if (!same && ed.setEndpoints(state.raw, names)) {
					// Saved with the model and undoable, but not a reason to
					// re-run: which series are written changes no number.
					modelChanged({ layoutOnly: true, label: 'Choose the endpoints' });
				}
				// Told to whatever opened this, so a dialog underneath can
				// show the new count rather than the one it opened with.
				onSaved?.();
			},
		});
	} catch (e) {
		flash(`Could not open the endpoint picker: ${whyOf(e, String(e))}`, 'warn');
	}
}

/**
 * Asks first when an export is larger than a tab can hold.
 *
 * Every export is built in memory before the browser is handed it, so the
 * question is not patience but capacity. A run of model G has
 * 831,314 series over 356 times: 2.8 GB of numbers, reached after half an hour
 * of solving, and found out about only at the end. The count of numbers is the
 * floor -- CSV is several times that, being text.
 *
 * @returns {Promise<boolean>} whether to go ahead
 */
async function confirmHugeExport(series, times) {
	const bytes = series * times * 8;
	if (bytes <= HUGE_EXPORT) return true;
	const go = await askYes({
		title: 'Export it anyway?',
		says: [
			`${series.toLocaleString()} series over ${times.toLocaleString()} times is about `
				+ `${(bytes / 1073741824).toFixed(1)} GB of numbers. That is more than this tab can `
				+ 'usually hold, and it has to be built in memory before it can be saved.',
			'Showing fewer lines and exporting the table is the way to a file that will open.',
		],
		ok: 'Export it',
	});
	if (!go) flash('Did not export.', 'info');
	return go;
}

/**
 * Hands the browser a file. `body` is text or bytes; a Blob takes either.
 *
 * The URL is revoked on a timer rather than on the line after `click()`.
 * Chrome starts the download synchronously out of the click and does not mind
 * either way; not every browser does, and a URL revoked before the download
 * has picked it up gives a file that fails with nothing to say. `picture.js`
 * has always waited; this is the same wait, in one place, so the two cannot
 * drift again.
 */
const REVOKE_AFTER = 10000;

function download(name, body, type) {
	const blob = new Blob([body], { type });
	const url = URL.createObjectURL(blob);
	const a = el('a', { href: url, download: name });
	document.body.append(a);
	a.click();
	a.remove();
	setTimeout(() => URL.revokeObjectURL(url), REVOKE_AFTER);
}

/** What each export is, in the save dialog's list of types. */
const EXPORT_TYPES = {
	xlsx: {
		description: 'Excel workbook',
		type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
		ext: '.xlsx',
	},
	h5: { description: 'HDF5 file', type: 'application/x-hdf5', ext: '.h5' },
	csv: { description: 'CSV table', type: 'text/csv', ext: '.csv' },
	docx: {
		description: 'Word document',
		type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
		ext: '.docx',
	},
	html: { description: 'Web page', type: 'text/html', ext: '.html' },
	zip: { description: 'ZIP archive', type: 'application/zip', ext: '.zip' },
};

/**
 * A finished export, written where the person saving it says.
 *
 * Save… says *Asks where to put it.* under every kind of file, and this is
 * what keeps that true for the data, the results and the realisations -- from
 * Save… and from the table's and the chart's menus alike: the operating
 * system's own dialog, as `saveFile` opens for the model. The browser's
 * download stands in only where there is no such dialog, and the notice then
 * says where the file went.
 *
 * Called with the file already made, as `saveFile` is called with the run
 * already fetched: what can be refused -- no run, nothing chosen, a sample the
 * worker no longer holds -- is refused before a folder is chosen, not after.
 * A file slow enough to outlast the click is `showSavePicker`'s to deal with.
 *
 * @param {string} name  the name the dialog offers
 * @param {string|Uint8Array} body
 * @param {string} kind  a key of `EXPORT_TYPES`
 * @returns {Promise<string|null>} where the file went, as the end of a notice;
 *   null when nothing was saved -- a cancel, which is an answer and is not
 *   remarked on, or a write that failed, which is reported here
 */
async function saveExport(name, body, kind) {
	const { description, type, ext } = EXPORT_TYPES[kind];
	let why = 'it has no "save as" dialog for a page to open';
	if (typeof window.showSaveFilePicker === 'function') {
		let handle = null;
		try {
			handle = await showSavePicker({
				suggestedName: name,
				types: [{ description, accept: { [type]: [ext] } }],
			});
		} catch (e) {
			if (e?.name === 'AbortError') return null;
			// Refused rather than cancelled -- a frame from another site may not
			// open it -- and the point of pressing Save is to end up with a file.
			why = 'it would not open its "save as" dialog here';
		}
		if (handle) {
			try {
				const to = await handle.createWritable();
				await to.write(body);
				await to.close();
				return ` — saved as ${handle.name}`;
			} catch (e) {
				showError({
					name: 'Save', message: `Could not write the file: ${e.message}`,
					hint: 'The folder may be read-only. Try again and pick another place.',
				});
				return null;
			}
		}
	}
	download(name, body, type);
	return ` — saved as ${name} wherever this browser puts downloads; ${why}`;
}

/**
 * The model's data out, as a spreadsheet or as an HDF5 tree.
 *
 * Every parameter and every lookup table, with whatever distribution each
 * carries -- not only the distributed half, so the file that comes out is one
 * this can read back as a complete picture rather than as a patch.
 *
 * With `handoff` the HDF5 tree goes to the Data Browser rather than the disk,
 * as the results do; see `deliver`.
 */
async function exportData(as, keys = null, handoff = null) {
	const want = keys ? new Set(keys) : null;
	const nameOf = (row) => (row.block
		? (row.block.system ? `${row.block.system}.${row.block.name}` : row.block.name)
		: row.id);
	// The lists of values as numbers, read from the model's data file where it
	// keeps them in one: a data file of links would say nothing to anybody.
	let rows;
	try {
		rows = dt.collect(engineRaw()).filter((row) => !want || want.has(nameOf(row)));
	} catch (e) {
		handoff?.cancel();
		showError(errorParts(e, 'Save data'));
		return;
	}
	if (!rows.length) {
		handoff?.cancel();
		flash('This model has no parameters or lookup tables to write out.', 'warn');
		return;
	}
	const base = slug(state.raw.name);
	let where = null;
	try {
		if (as === 'xlsx') {
			const bytes = await writeDataWorkbook(rows, { name: base.slice(0, 31) || 'data' });
			where = await saveExport(`${base}-data.xlsx`, bytes, 'xlsx');
		} else {
			const bytes = writeDataHDF5(rows, { root: state.raw.name || 'model' });
			where = (await deliver(bytes, `${base}-data.h5`, handoff))?.where ?? null;
		}
	} catch (e) {
		handoff?.cancel();
		showError(errorParts(e, 'Save data'));
		flash(`The data could not be written: ${whyOf(e, String(e))}`, 'warn');
		return;
	}
	// Not saved: the dialog was cancelled, or the write failed and has said so.
	if (where == null) return;
	const tables = new Set(rows.filter((r) => r.time != null).map((r) => r.id)).size;
	flash(`${rows.length.toLocaleString()} rows written`
		+ (tables ? `, including ${tables.toLocaleString()} lookup tables` : '') + `${where}.`, 'info');
}

/**
 * The other direction: what would the inputs have to be.
 *
 * The endpoints are offered from what a run *would* report -- `outputsNow()`,
 * from the layout alone -- so this needs no run to be set up. The variables
 * come from the worker, which is the only thing that can enumerate the
 * parameter slots of a built system.
 */
const optNamesOf = (setup) => [...(setup?.targets ?? []).map((t) => t.output), ...(setup?.variables ?? []).map((v) => v.key)];

/**
 * The set-up of the last search as it is of the model now: its endpoints and
 * parameters by the names they have, and those the model has no longer left
 * out, which is said.
 */
function optSetupNow(outputs, vars) {
	const setup = state.optSetup;
	if (!setup) return null;
	const gone = [];
	const within = (list) => {
		const has = new Set(list.map((x) => x.key));
		return (name) => [state.optNames.get(name), name].find((n) => has.has(n)) ?? (gone.push(name), null);
	};
	const [output, input] = [within(outputs), within(vars)];
	const now = {
		...setup,
		targets: setup.targets.map((t) => ({ ...t, output: output(t.output) })).filter((t) => t.output !== null),
		variables: setup.variables.map((v) => ({ ...v, key: input(v.key) })).filter((v) => v.key !== null),
	};
	state.optNames.clear();
	state.optSetup = now;
	if (gone.length) {
		const names = [...new Set(gone)];
		flash(`${names.slice(0, 5).join(', ')}${names.length > 5 ? ` and ${names.length - 5} more` : ''} of the last set-up `
			+ `${names.length === 1 ? 'is' : 'are'} no longer in the model, and ${names.length === 1 ? 'is' : 'are'} left out of it.`, 'info');
	}
	return now;
}

async function openOptimise({ fit = null } = {}) {
	if (state.problems.length) {
		showError({
			name: 'Optimise',
			message: 'This model does not build, so it cannot be run — and every '
				+ 'evaluation of an optimisation is a run.',
		});
		flash('Fix the problems above first.', 'warn');
		return;
	}
	const outs = outputsNow() ?? [];
	if (!outs.length) { flash('This model reports nothing to aim at.', 'warn'); return; }
	const { rev } = state;
	const still = whileOpen();
	// It may have been asked for in one: the measured data have a button for it.
	const from = frontWindow();
	let variables = null;
	let refused = null;
	try {
		variables = await askVariables();
	} catch (e) {
		refused = e;
	}
	// Another model or another window, by the time they are here.
	if (!still() || cameInFront(from)) return;
	// Edited while they were on their way: `outs` are not of the model as it is.
	if (state.rev !== rev) { openOptimise({ fit }); return; }
	if (refused) {
		showError({
			...errorParts(refused, 'Optimise'),
			hint: 'An optimisation needs a model that builds, since every evaluation of '
				+ 'one is a run of it.',
		});
		return;
	}
	if (!variables.length) {
		flash('This model has no parameters to vary.', 'warn');
		return;
	}
	// A block, not a series, would be wrong here: a target is one number, so
	// the endpoints are offered one series at a time.
	const outputs = outs.map((o) => ({
		key: o.label, name: o.label, kind: o.kind ?? '', unit: o.unit ?? '',
		count: 1, system: o.block?.includes('.') ? o.block.slice(0, o.block.lastIndexOf('.')) : '',
	}));
	const vars = variables.map((v) => ({
		key: v.key, name: v.key, kind: 'parameter', unit: v.unit ?? '',
		count: 1, value: v.value,
		system: v.name.includes('.') ? v.name.slice(0, v.name.lastIndexOf('.')) : '',
	}));
	const units = new Map(outputs.map((o) => [o.key, o.unit]));
	const measured = readReferences(state.raw).filter((r) => r.kind === 'data' && units.has(r.of));
	const sim = state.raw.simulation ?? {};
	const dialog = openOptimiseDialog({
		outputs,
		variables: vars,
		span: [Number(sim.start_time ?? 0), Number(sim.end_time)],
		timeUnit: String(sim.time_unit ?? 'year'),
		measured: measured.map((r) => ({ name: r.name, of: r.of, points: r.points, unit: units.get(r.of) })),
		fit: fit === null ? null : measured.findIndex((r) => r.i === fit),
		setup: optSetupNow(outputs, vars),
		onChange: (setup) => { state.optSetup = setup; },
		onRun: (setup) => {
			state.optSetup = setup;
			askSearch(dialog, {
				type: 'optimise',
				// On the engine chosen beside Run, where there is one.
				engine: engineFor(),
				targets: setup.targets,
				variables: setup.variables,
				method: setup.method,
				maxEvals: setup.maxEvals,
				seed: 1,
			}, (m) => (m.ok ? dialog.finished(m.result) : dialog.failed(m.message ?? 'It could not be solved.')));
		},
		onStop: () => { endSearch(); dialog.stopped(); },
		onTry: (values) => runAtValues(values, { keep: false }),
		onApply: (values) => runAtValues(values, { keep: true }),
		// An answer an engine found comes without how well it is known: that
		// is worked out here, at the values it found.
		onPrecision: (setup, result) => askSearch(dialog, {
			type: 'calibration-precision',
			targets: setup.targets,
			variables: setup.variables,
			values: result.values,
		}, (m) => dialog.precision(m)),
		// What it searched for has nobody left to tell.
		onClose: () => { endSearch(); state.optOpen = null; },
	});
	state.optOpen = dialog;
}

/**
 * The worker an optimisation is made in, while it goes: one of its own, as a
 * check of the run has. A search is one long call that hears nothing until it is
 * done, so Stop is the end of its worker -- which must not be the one that holds
 * the run on show and the realisations, nor keep that one from answering for
 * them meanwhile. And the engine it is made on, or null for here.
 */
let searchWorker = null;
let searchOn = null;

/**
 * Has a search made, or how well its answer is known worked out, for the window
 * that asks, which is told how it goes and, by `done`, what came of it.
 */
function askSearch(dialog, message, done) {
	endSearch();
	// The model as a run takes it, which can be refused: a data file the page
	// does not hold. Said in the window, which is what stands before the reader.
	let project;
	try { project = projectNow(); } catch (e) { done({ ok: false, message: whyOf(e, String(e)) }); return; }
	const w = new Worker(new URL('../worker/sim-worker.js', import.meta.url), { type: 'module' });
	searchWorker = w;
	searchOn = message.engine ?? null;
	const over = (m) => {
		if (searchWorker !== w) return;
		searchWorker = null;
		endWorker(w);
		done(m);
	};
	w.onmessage = ({ data: m }) => {
		if (searchWorker !== w) return;
		if (m.type === 'loading') dialog.stage(stageSaid(m.stage, m.detail));
		else if (m.type === 'optimise-progress') dialog.progress(m);
		else if (m.type === message.type) over(m);
	};
	w.onerror = (e) => over({ ok: false, message: whyOf(faultOf(e) ?? e, 'The worker for it did not start: press the button again.') });
	w.postMessage({ ...message, id: 0, project });
}

/** Ends the search, if one is going. `now` where the page is being left. */
function endSearch({ now = false } = {}) {
	const w = searchWorker;
	if (!w) return;
	searchWorker = null;
	endWorker(w, { engine: searchOn, now });
}

/** How long a worker that is to end is given to have the server stop what an engine does for it. */
const LAST_WORD = 1500;

/**
 * Ends a worker of its own: a search's, a verification's; or the page's, whose model
 * is left. Where an engine does the work, the worker is told first, and tells the
 * server, which stops the engine's job; or, where it may have others share it
 * (`shared`), ends those. And it is ended when it says that it has, or has had the
 * time. Not where the page is being left (`now`), whose timers stop with it: the
 * server is told by the page itself then (`forgetEngineClient`).
 */
function endWorker(w, { engine = null, shared = false, now = false, wait = LAST_WORD } = {}) {
	// Chrome sends the errors of one that is ended too.
	w.onerror = (e) => e.preventDefault?.();
	if (!(engine || shared) || now) { w.terminate(); return; }
	const timer = setTimeout(() => w.terminate(), wait);
	w.onmessage = ({ data }) => {
		if (data.type !== 'cancelled') return;
		clearTimeout(timer);
		w.terminate();
	};
	w.postMessage({ type: 'cancel' });
}

/**
 * The worker the careful run of *Check the run* is solved in, while it goes:
 * one of its own, so that Stop terminates it and leaves the worker that holds
 * the run on show -- and every series still to be asked of it -- alone.
 */
let checkWorker = null;
let checkId = 0;
/** Stops the check under way and says why, for the page left while it goes (`letRunsGo`). */
let stopCheck = null;

/**
 * Check the run: the run on show solved again a hundred times more carefully
 * and set against itself. A run an engine holds is checked there, where it is
 * (../sim/enginecheck.js); any other -- and one the engine no longer holds --
 * is written out as a save writes it and handed to a worker of its own. See
 * ../sim/checkrun.js and ./checkdialog.js.
 */
async function openCheckRun() {
	const r = state.results;
	if (!r) { flash('There is no run to check yet: run the model, then check it.', 'warn'); return; }
	if (r.replayed) {
		flash(`What is on screen is ${oneOfMany(r.replayed)}, not the model at its own values, which is what the check `
			+ 'would solve again. Run the model, then check that.', 'warn');
		return;
	}
	// A run at other values -- an optimised answer tried, or an app's controls
	// -- is not of the model as it is written, which is what the check solves.
	if (r.preview != null) {
		flash('This run is at other values than the model\u2019s own, so it is not the model the check '
			+ 'would solve again. Run the model, then check that.', 'warn');
		return;
	}
	if (resultsAreStale()) {
		flash('The model has changed since this run, so the run is not of the model in front of you. '
			+ 'Run it, then check it.', 'warn');
		return;
	}
	checkWorker?.terminate();
	checkWorker = null;
	const id = ++checkId;
	const runId = r.runId;
	// The model the run was made of -- current, as just checked -- taken now:
	// the editor may move on while the run is being written out.
	const project = structuredClone(engineRaw());
	const dialog = openCheckRunDialog({
		timeUnit: shownTimeUnit(),
		onStop: () => {
			// Also before the worker exists: the run is still being written
			// out, and the answer to that must not start one after the Stop.
			checkId += 1;
			checkWorker?.terminate();
			checkWorker = null;
			dialog.failed('Stopped. The run on show is as it was.');
		},
		onCareful: () => runCareful(),
		isAboutShownRun: () => state.results?.runId === runId,
	});
	stopCheck = () => {
		checkId += 1;
		checkWorker?.terminate();
		checkWorker = null;
		dialog.failed('Stopped when the page was left, which let the run on show go too.');
	};
	const where = ENGINE_NAMES[r.engine] ?? 'the engine';
	if (r.engineRun && engines.token) {
		// Made where the run is held: nothing fetched, and the careful run solved
		// by the engine that made the run.
		dialog.progress({ stage: 'sending', engine: where });
		let got;
		try {
			got = await checkOnEngine({
				engine: r.engine,
				token: engines.token,
				client: engines.client,
				run: r.engineRun,
				onProgress: (p) => { if (id === checkId) dialog.progress({ ...p, engine: where }); },
				isWanted: () => id === checkId,
			});
		} catch (e) {
			if (id === checkId) dialog.failed(`${where} could not check the run: ${whyOf(e, String(e))}`);
			return;
		}
		if (id !== checkId || got.stopped) return;
		if (got.report) {
			dialog.finished(got.report);
			return;
		}
		// Not held there any more, or not a job that engine knows: checked here.
	}
	if (state.results !== r) {
		dialog.failed('Another run has taken the place of the one that was to be checked. Check that one instead.');
		return;
	}
	// A run still on the engine comes over first, every state of it.
	if (r.engineRun) dialog.progress({ stage: 'fetching', engine: where });
	let entries;
	try {
		entries = await requestDataset('model.json');
	} catch (e) {
		dialog.failed(whyOf(e, String(e)));
		return;
	}
	if (id !== checkId) return;
	let data;
	try {
		data = readDataset(new Map(entries.map((e) => [e.name, e.bytes])));
	} catch (e) {
		dialog.failed(whyOf(e, String(e)));
		return;
	}
	if (!data?.flat) {
		dialog.failed('The run came back without its states, so there is nothing to set against.');
		return;
	}
	if (id !== checkId) return;
	const w = new Worker(new URL('../worker/sim-worker.js', import.meta.url), { type: 'module' });
	checkWorker = w;
	const done = () => { w.terminate(); if (checkWorker === w) checkWorker = null; };
	w.onmessage = (ev) => {
		const m = ev.data;
		if (m?.id !== id) return;
		if (m.type === 'check-run-progress') { dialog.progress(m); return; }
		if (m.type === 'check-run') {
			if (m.ok) dialog.finished(m.report);
			else dialog.failed(m.message ?? 'The careful run could not be made.');
			done();
		}
	};
	w.onerror = () => {
		dialog.failed('The worker for the careful run could not start.');
		done();
	};
	w.postMessage({ type: 'check-run', id, project, data }, [data.flat.buffer]);
}

/** Where the last verification by each thing that solves is kept, from one visit to the next: `kompartment.verified.browser`, `….cpp`. */
const VERIFIED_KEY = 'kompartment.verified';

/** The worker the installation is verified in, one of its own as a check's is, and what stops it. */
let verifyWorker = null;
let verifyId = 0;
let stopVerify = null;

/**
 * What solves a model, in words, with the version an engine tells once it has
 * started: `the Julia engine 0.1.0 (Julia 1.12.3)`.
 */
async function solversInWords(all) {
	let known = {};
	if (engines.token) {
		try {
			const res = await engineFetch('/engine/info', engines.token);
			if (res.ok) known = (await res.json()).engines ?? {};
		} catch { /* the server has gone since: the engines are still what they were */ }
	}
	return all.map((by) => {
		if (by === 'browser') return 'the browser';
		const name = ENGINE_NAMES[by] ?? by;
		const detail = known[by]?.detail;
		return `the ${name} engine${detail?.version ? ` ${detail.version}` : ''}${detail?.[by] ? ` (${name} ${detail[by]})` : ''}`;
	});
}

/**
 * Verify the installation: problems whose answers are known without the tool,
 * solved in this browser or by an engine on this machine, and set against the
 * exact values. See ./verifydialog.js for the window, ../domain/verification.js
 * for the problems and ../domain/verificationreport.js for the record of it.
 */
async function openVerify() {
	let window_;
	let record;
	try {
		[window_, record] = await Promise.all([import('./verifydialog.js'), import('../domain/verificationreport.js')]);
	} catch (e) {
		flash(`Could not open the verification: ${whyOf(e, String(e))}`, 'warn');
		return;
	}
	const { browser } = thisMachine();
	const solvers = ['browser', ...enginesHere()].map((by) => ({ value: by, label: by === 'browser' ? 'this browser' : `the ${ENGINE_NAMES[by]} engine` }));
	let dialog = null;
	const verify = (by) => {
		const id = ++verifyId;
		const engine = by === 'browser' ? null : { name: by, token: tokenNow(engines.token), client: engines.client };
		const began = performance.now();
		const problems = [];
		const w = new Worker(new URL('../worker/sim-worker.js', import.meta.url), { type: 'module' });
		verifyWorker = w;
		const gone = () => { w.terminate(); if (verifyWorker === w) verifyWorker = null; };
		stopVerify = (why, { now = false } = {}) => {
			if (id !== verifyId || verifyWorker !== w) return;
			verifyId += 1;
			verifyWorker = null;
			endWorker(w, { engine, now });
			dialog.failed(why);
		};
		w.onmessage = async ({ data: m }) => {
			if (m.id !== id || id !== verifyId) return;
			if (m.type === 'loading') {
				// What an engine is doing before it solves: starting, first of all.
				if (m.stage === 'engine-starting' || m.stage === 'engine-waiting') dialog.stage(stageSaid(m.stage, by));
			} else if (m.type === 'verify-progress') {
				if (m.begun) dialog.begun(m.k, m.n, m.begun);
				else { problems.push(m.done); dialog.problem(m.done); }
			} else if (m.type === 'verify') {
				const ms = performance.now() - began;
				gone();
				if (!m.ok) { dialog.failed(`The problems could not be solved ${ENGINE_CHOICES[by]}: ${m.message}${m.hint ? ` ${m.hint}` : ''}`); return; }
				const outcome = { when: Date.now(), build: BUILD, by, with: (await solversInWords([by]))[0], machine: thisMachine(), ms, problems };
				storeText(`${VERIFIED_KEY}.${by}`, record.packOutcome(outcome));
				if (id === verifyId) dialog.finished(outcome);
			}
		};
		w.onerror = (ev) => {
			gone();
			if (id === verifyId) dialog.failed(`The problems could not be solved: ${ev.message || 'the worker for them did not start'}.`);
		};
		w.postMessage({ type: 'verify', id, engine, cores: chosenCores() });
	};
	dialog = window_.openVerifyDialog({
		solvers,
		chosen: engineFor()?.name ?? 'browser',
		keptOf: (by) => record.unpackOutcome(storedText(`${VERIFIED_KEY}.${by}`)),
		oldFor: (outcome) => record.outOfDate(outcome, { build: BUILD, browser }),
		onVerify: (by) => verify(by),
		onStop: () => stopVerify?.('Stopped.'),
		onOpen: (problem) => openProblem(problem),
		onSave: (outcome, format) => saveVerification(record.verificationReport(outcome), format),
	});
}

/** The engines this page can solve on beside the browser. */
const enginesHere = () => Object.keys(ENGINE_NAMES).filter((by) => by !== 'browser' && engines.info?.engines[by]?.available);

/** About Kompartment: which copy this is, what it runs on, what it is built on and how it is cited (./aboutdialog.js). */
async function openAbout() {
	let about;
	let record;
	try {
		[about, record] = await Promise.all([import('./aboutdialog.js'), import('../domain/verificationreport.js')]);
	} catch (e) {
		flash(`Could not open it: ${whyOf(e, String(e))}`, 'warn');
		return;
	}
	const machine = thisMachine();
	const outcomes = Object.keys(ENGINE_NAMES).map((by) => record.unpackOutcome(storedText(`${VERIFIED_KEY}.${by}`))).filter(Boolean).sort((a, b) => b.when - a.when);
	const counted = (n, one, many) => (n ? [`${n} ${n === 1 ? one : many}`] : []);
	about.openAboutDialog({
		build: BUILD, machine, outcomes,
		engines: await solversInWords(enginesHere()),
		solving: engineFor() ? `${ENGINE_CHOICES[engineFor().name].replace(/^./, (c) => c.toUpperCase())}, as chosen beside Run` : 'In this browser',
		keeps: [
			...counted(keptModels().length, 'model put aside', 'models put aside'), ...counted(recent.list().length, 'file opened lately, by name', 'files opened lately, by name'),
			...(outcomes.length ? ['the last verification'] : []),
		],
		oldFor: (outcome) => record.outOfDate(outcome, { build: BUILD, browser: machine.browser }),
		details: aboutPage,
		onVerify: () => openVerify(),
		copy: copyText,
	});
}

/** One of the problems opened as a model, with the exact values as points for the chart. */
async function openProblem(problem) {
	const opening = beginOpening();
	try {
		const { modelToOpen } = await import('../domain/verification.js');
		if (opening.overtaken()) return;
		const raw = modelToOpen(problem, new Project(problem.model()).timeGrid());
		setModel(raw, { label: problem.title, problem: problem.id });
		flash(`${problem.title} is open as a model.${raw.references ? ' Run it: the points on the chart are the exact values.' : ''}`, 'info');
	} catch (e) {
		flash(`The model could not be opened: ${whyOf(e, String(e))}`, 'warn');
	}
}

/** The record of a verification as a file, in one of the forms a model's report has. */
async function saveVerification(report, format) {
	try {
		const { writeReport } = await import('./reportfile.js');
		const made = await writeReport(report, { format, name: 'kompartment-verification' });
		const where = await saveExport(made.name, made.body, made.kind);
		if (where != null) flash(`The record is written${where}.`, 'info');
	} catch (e) {
		flash(`The record could not be written: ${whyOf(e, String(e))}`, 'warn');
	}
}

/** The window of *Where it goes*, and which of its questions is the latest. */
let flowsOpen = null;
let flowsSeq = 0;
/** Whether the page's worker has a question of it to answer still. */
let flowsAsked = false;

/**
 * Where it goes: one nuclide's account over the run on show, worked out by the
 * worker that holds the run. See ../sim/flows.js and ./flowsdialog.js.
 */
function openFlows() {
	const r = state.results;
	if (!r) { flash('There is no run to account for yet: run the model, then look.', 'warn'); return; }
	if (!r.local && (!worker || r.detached)) {
		flash('The run on show is no longer held: run the model again, then look.', 'warn');
		return;
	}
	const runId = r.runId;
	flowsOpen = openFlowsDialog({
		timeUnit: shownTimeUnit(),
		stale: resultsAreStale(),
		onFamily: (family) => askFlows(runId, family),
		// The engine that holds the run works the account out there, over its states.
		workedOn: () => (state.results?.runId === runId && state.results.engineRun
			? ENGINE_NAMES[state.results.engine] ?? 'the engine' : null),
	});
	askFlows(runId, null);
}

function askFlows(runId, family) {
	const seq = ++flowsSeq;
	// No worker in this run: the results are right here.
	if (state.results?.local) {
		try {
			flowsOpen?.show(flowAccount(state.results.local.results, { family }));
		} catch (e) {
			flowsOpen?.failed(whyOf(e, String(e)));
		}
		return;
	}
	flowsAsked = true;
	ensureWorker().postMessage({ type: 'flows', id: runId, seq, family });
}

// --- the run on the model -----------------------------------------------------

/** Where this browser keeps the scale a run is shown on. */
const HOLDINGS_SCALE_KEY = 'kompartment.holdingsScale';

/** How long a step of a run being played stays up, and the most steps one is played in. */
const PLAY_MS = 90;
const PLAY_STEPS = 240;

/**
 * The run on the diagram and the transfer grid: each block tinted by what it
 * holds of one nuclide and each line weighed by what it carries, at one of the
 * run's output times. See ../sim/flows.js for the numbers and ./holdings.js
 * for how they are read.
 *
 * `on` is this session's: a page opens with it off, since it asks the worker
 * for a pass over the run after every run. `family` is the nuclide asked for,
 * null for the one with the most to begin with; `k` the output time on show,
 * by its number, null for the last, which is where a run that is run again
 * stays. `data` is what came back for the run on show -- or for the one
 * before it, while the answer for a new one is on its way -- with that run's
 * times beside it.
 */
const holdings = {
	on: false,
	family: null,
	k: null,
	scale: scaleKind(storedText(HOLDINGS_SCALE_KEY)).id,
	data: null,
	seq: 0,
	pending: false,
	error: null,
	playing: false,
	timer: 0,
	ramp: null,
};

/** The transfer grid's strip; the diagram keeps its own. */
let matrixStrip = null;

/** What the strips' controls do, the same for both views. */
const holdingsHooks = {
	onToggle: () => showHoldings(),
	onClose: () => showHoldings(false),
	onTime: (k) => {
		const h = holdings.data;
		if (!h) return;
		// A hand on the slider is where the time is from then on.
		if (holdings.playing) playHoldings(false);
		holdings.k = k >= h.times - 1 ? null : Math.max(0, k);
		renderHoldings();
	},
	onFamily: (family) => {
		if (family === holdings.family) return;
		holdings.family = family;
		askHoldings();
		renderHoldings();
	},
	onScale: (id) => {
		holdings.scale = scaleKind(id).id;
		storeText(HOLDINGS_SCALE_KEY, holdings.scale);
		renderHoldings();
	},
	onPlay: () => playHoldings(),
};

/** The colours a run is tinted in, read off the stylesheet for the theme on show. */
function holdingsRamp() {
	if (!holdings.ramp) {
		const token = tokensOf(document.documentElement);
		holdings.ramp = rampOf([1, 2, 3, 4, 5].map((i) => token(`--held-${i}`, '')));
	}
	return holdings.ramp;
}

/**
 * What the two views are told to show: null with the switch off, and
 * otherwise what there is of the run -- nothing yet, while it is asked for.
 */
function holdingsShown() {
	if (!holdings.on) return null;
	const h = state.results ? holdings.data : null;
	const last = h ? h.times - 1 : 0;
	return {
		holdings: h,
		k: h ? Math.min(last, Math.max(0, holdings.k ?? last)) : 0,
		t: h?.t ?? [],
		timeUnit: shownTimeUnit(),
		scale: holdings.scale,
		ramp: holdingsRamp(),
		playing: holdings.playing,
		note: holdingsNote(h),
	};
}

/** What the strip says beside its controls: why there is nothing, or what to know of what there is. */
function holdingsNote(h) {
	const r = state.results;
	if (!r) {
		return {
			tone: 'info',
			text: state.running ? 'The run is on its way.' : 'There is no run to show yet: run the model.',
		};
	}
	if (holdings.pending) {
		// The engine that holds the run works them out there, over its states.
		const engine = r.engineRun ? ENGINE_NAMES[r.engine] ?? 'the engine' : null;
		return {
			tone: 'info',
			text: engine ? `Working out what each block holds on ${engine}…` : 'Working out what each block holds…',
		};
	}
	if (holdings.error) return { tone: 'warn', text: asRead(holdings.error) };
	if (h && !h.held.size) return { tone: 'info', text: 'This run has no compartment to show.' };
	if (!resultsAreStale()) return null;
	// Out of date, as the chart says over its curves: with what has changed,
	// or with nothing said where no change can move a number.
	const changes = resultChanges();
	const moving = changes?.filter((c) => c.numeric) ?? [];
	if (changes && !moving.length) return null;
	return {
		tone: 'warn',
		text: !moving.length ? 'Out of date: the model has changed since this run.'
			: `Out of date, from before ${moving.length === 1 ? 'this change' : `these ${moving.length} changes`}: `
				+ `${changeText(moving[0])}${moving.length > 1 ? `, and ${moving.length - 1} more` : ''}.`,
	};
}

/**
 * Turns the run on the model on or off, for both views. Put away, what was
 * worked out goes with it: the next run would leave it another run's, and on
 * a model of a thousand compartments it is tens of megabytes. An answer still
 * on its way is then nobody's.
 */
function showHoldings(on = !holdings.on) {
	holdings.on = !!on;
	if (!holdings.on) {
		holdings.seq += 1;
		holdings.pending = false;
		holdings.error = null;
		holdings.data = null;
		playHoldings(false);
		return;
	}
	if (state.results) askHoldings();
	renderHoldings();
}

/**
 * Asks for what the run on show holds, of the nuclide chosen: of the worker
 * that holds the run, or of the results themselves where they are in this
 * thread. The answer comes to `acceptHoldings`.
 */
function askHoldings() {
	const r = state.results;
	holdings.error = null;
	holdings.pending = false;
	const seq = ++holdings.seq;
	if (!r) return;
	if (!r.local && (!worker || r.detached)) {
		holdings.data = null;
		holdings.error = 'The run on show is no longer held: run the model again to see it here.';
		return;
	}
	holdings.pending = true;
	const { runId } = r;
	const { family } = holdings;
	if (r.local) {
		// No worker in this run: the results are right here. After the strip
		// has said that it is being worked out.
		setTimeout(() => {
			if (seq !== holdings.seq) return;
			try {
				acceptHoldings({ id: runId, seq, ok: true, holdings: heldAndCarried(r.local.results, { family }) });
			} catch (e) {
				acceptHoldings({ id: runId, seq, ok: false, message: e.message ?? String(e) });
			}
		}, 0);
		return;
	}
	ensureWorker().postMessage({ type: 'holdings', id: runId, seq, family });
}

/** The worker's answer, for the latest question about the run on show and for no other. */
function acceptHoldings(m) {
	const r = state.results;
	if (m.seq !== holdings.seq || !r || m.id !== r.runId) return;
	holdings.pending = false;
	if (m.ok) {
		// With the times it is of: the run's, while it is the run on show.
		holdings.data = Object.assign(readHoldings(m.holdings), { t: r.t });
		holdings.error = null;
		// The nuclide it turned out to be of is the one asked for from now on,
		// so that the next run is shown for the same.
		holdings.family = holdings.data.family;
	} else {
		holdings.data = null;
		holdings.error = m.message ?? 'What the blocks hold could not be worked out.';
	}
	renderHoldings();
}

/** Tells both views what to show: the diagram whichever tab is up, the grid when it is. */
function renderHoldings() {
	const shown = holdingsShown();
	graph?.setHoldings(shown);
	if (state.tab === 'matrix') paintMatrixHoldings(shown);
}

/**
 * The grid painted for a step of the time, where that is all that has
 * changed; drawn again where the run shown is another, or none, since a tile
 * that holds none of the nuclide goes back to its own colour.
 */
function paintMatrixHoldings(shown) {
	if (matrixPainted.on !== !!shown || matrixPainted.holdings !== (shown?.holdings ?? null)) {
		drawMatrix();
		return;
	}
	matrixStrip?.sync(shown ? { ...shown, legend: paintHoldings($('#panel-matrix'), shown) } : null);
}

/**
 * Plays the run from the time on show to its last -- from its first, where it
 * is at the last -- or stops playing it.
 */
function playHoldings(on = !holdings.playing) {
	clearInterval(holdings.timer);
	holdings.timer = 0;
	holdings.playing = false;
	const h = state.results ? holdings.data : null;
	if (on && holdings.on && h && h.times > 1) {
		const last = h.times - 1;
		if ((holdings.k ?? last) >= last) holdings.k = 0;
		// A run of thousands of output times is played in steps of several.
		const stride = Math.max(1, Math.ceil(h.times / PLAY_STEPS));
		holdings.playing = true;
		holdings.timer = setInterval(() => {
			const now = state.results ? holdings.data : null;
			const end = now ? now.times - 1 : 0;
			const next = Math.min(end, (holdings.k ?? end) + stride);
			if (!now || !holdings.on || next >= end) {
				holdings.k = null;
				playHoldings(false);
				return;
			}
			holdings.k = next;
			renderHoldings();
		}, PLAY_MS);
	}
	renderHoldings();
}

/**
 * *Run with the careful setting*: the tolerances the check was made at,
 * written into the model as one edit, and run.
 */
function runCareful() {
	tightenTolerances(state.raw);
	modelChanged({ label: 'Tolerances a hundred times tighter' });
	runSimulation({ manual: true });
}

/**
 * The model as a message, built now rather than when it last ran.
 *
 * `state.project` is set by `runSimulation` and is null until something has
 * run -- so reading it here asked a question of a model that may never have
 * existed, and an optimisation is exactly the thing somebody reaches for
 * *before* running anything. Built from `state.raw` each time, which is also
 * the only way an edit made since the last run is the one that gets optimised.
 */
function projectNow() {
	return new Project(structuredClone(engineRaw())).toJSON();
}

/** The parameter slots a built system has, which only the worker knows. */
function askVariables() {
	return new Promise((resolve, reject) => {
		const id = ++variablesAsked;
		variablesWaiting = { id, resolve, reject };
		ensureWorker().postMessage({ type: 'variables', id, project: projectNow() });
		setTimeout(() => {
			if (variablesWaiting?.id === id) {
				variablesWaiting = null;
				reject(new Error('The worker did not answer.'));
			}
		}, 30000);
	});
}

let variablesWaiting = null;
let variablesAsked = 0;

function acceptVariables(m) {
	const wait = variablesWaiting;
	if (!wait || m.id !== wait.id) return;
	variablesWaiting = null;
	if (m.ok) wait.resolve(m.variables);
	else wait.reject(new Error(m.message ?? 'The variables could not be worked out.'));
}

/** Values as they are said: the one, or how many there are. */
function valuesSaid(values) {
	return values.length === 1 ? `${values[0].key} = ${Number(values[0].value.toPrecision(6))}`
		: `${values.length} other values`;
}

/**
 * The model at values it does not hold: those an optimisation came to, or one
 * of a sweep's.
 *
 * The two buttons are genuinely different things, which is why there are two.
 *
 * **Run at these values** changes nothing: the run is made against a *copy* of
 * the model with the values put in, so what is drawn is the answer and the
 * model on screen is still the model on screen. The corner of the Chart says
 * so, because a preview that looked like an ordinary run would be the worst of
 * both.
 *
 * **Update the parameters** is the edit, written as one step so one undo takes
 * the whole answer back rather than a parameter at a time -- and made whole or
 * not at all, where one of the parameters is locked.
 *
 * @param {Array<{key: string, value: number}>} values
 * @param {{keep: boolean, label?: string}} how  `label` is what the edit is
 *   called in the history
 * @returns {boolean} whether it was done
 */
function runAtValues(values, { keep, label = 'Take the optimised values' }) {
	const named = (values ?? []).filter((v) => Number.isFinite(v.value));
	if (!named.length) return false;
	if (!keep) {
		const how = runSimulation({ manual: true, substitute: named.map((v) => ({ key: v.key, value: v.value })) });
		if (how === 'refused') return false;
		flash(how === 'waits' ? `Run at ${valuesSaid(named)} when the run that is going is over. The model itself is untouched.`
			: `Run at ${valuesSaid(named)}. The model itself is untouched — press Run to go back to it.`, 'info');
		return true;
	}
	let n;
	try { n = ed.takeValues(state.raw, named); } catch (e) { flash(e, 'warn'); return false; }
	if (!n) { flash('The model has no such parameter any more.', 'warn'); return false; }
	state.preview = null;
	if (!modelChanged({ label })) return false;
	runSimulation({ manual: true });
	flash(`${n === 1 && named.length === 1 ? `${valuesSaid(named)} is in the model.`
		: `${n} parameter${n === 1 ? '' : 's'} updated.`} One undo takes it back.`, 'info');
	return true;
}

/** The times a run would report, for a model that has not run yet. */
function timesOfModel() {
	try { return Array.from(new Project(structuredClone(engineRaw())).timeGrid()); } catch { return []; }
}

/**
 * Everything this tool can write, in one dialog.
 *
 * What is pickable is worked out here, where the state is, and handed over as
 * plain lists -- the dialog knows nothing about runs or models, only about
 * named things with a kind and a count.
 */
function openSave() {
	const r = state.results;
	const prob = currentProb();
	const outs = r?.outputs ?? [];
	// A block, not a series: choose `Dose` and every nuclide of it goes.
	const on = new Set(state.selected.map((i) => outs[i]?.block ?? outs[i]?.label));
	const series = blocksOf(outs).map((b) => ({
		key: b.name, name: b.name, kind: b.kind, unit: b.unit, count: b.count,
		system: b.name.includes('.') ? b.name.slice(0, b.name.lastIndexOf('.')) : '',
		on: on.has(b.name),
	}));
	// The same shape for the data side: one row per parameter or lookup table,
	// counted in the values it brings.
	const byBlock = new Map();
	for (const row of dt.collect(state.raw)) {
		const name = row.block ? (row.block.system ? `${row.block.system}.${row.block.name}` : row.block.name) : row.id;
		const found = byBlock.get(name);
		if (found) { found.count += 1; continue; }
		byBlock.set(name, {
			key: name, name, kind: row.kind, unit: row.unit, count: 1,
			system: row.block?.system ?? '',
		});
	}
	const data = [...byBlock.values()];
	const log = r && !r.detached ? runLogFor() : '';
	openSaveDialog({
		can: {
			results: !!r && !r.detached,
			// Of a run that is held no more, why, and what the files of one are
			// of where the model has gone on from it.
			gone: r?.detached ? `${whyGone(r)} Run it again.` : null,
			changed: resultsAreStale() ? CHANGED_SINCE : null,
			sample: !!prob,
			iterations: prob?.iterations ?? 0,
			// Whether Model with results can carry the sample too, and what it
			// would come to.
			sampleSave: sampleSaveFacts(prob),
			data: data.length > 0,
			fileName: state.fileHandle?.name ?? null,
			noResults: whyNoResults(),
		},
		series,
		data,
		endpoints: ed.endpoints(state.raw),
		// What Run log would write, shown as the log window shows it -- and
		// what it then does write, rather than a log made again a moment later
		// with a later time on it.
		log,
		chosen: state.saveChoice,
		// The Ecolego export: what it would hold and leave out, shown before
		// anything is written, and then the file itself.
		eco: {
			preview: async () => {
				// A frame first, so the dialog says it is working before the
				// page is busy working it out.
				await new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));
				const { exportEco } = await import('../io/ecoexport.js');
				// An Ecolego project has no data file: its lists are written in.
				return exportEco(engineRaw());
			},
			reveal: revealByName,
		},
		onSave: (choice) => {
			state.saveChoice = {
				kind: choice.kind, format: choice.format, holds: choice.holds, which: choice.which,
				sample: choice.withSample, parts: choice.parts,
			};
			runSave({ ...choice, log });
		},
	});
}

/**
 * Why the results on screen cannot go into a report of the model, or null
 * where they can. A report says nothing of having been made while the model
 * was ahead of its run, or of a run at other values than the model's.
 */
function whyNoResults() {
	const r = state.results;
	if (!r?.t?.length) return 'nothing has run yet';
	const why = r.detached ? whyGone(r).replace(/^The/, 'the').replace(/\.$/, '') : notItsOwnRun();
	return why && `${why}: press Run first`;
}

/**
 * Why the run on screen is not the model's as the model stands, or null: numbers
 * put beside it in a file would be taken for its own.
 */
function notItsOwnRun() {
	const r = state.results;
	if (state.dirty) return 'the model has changed since this run';
	if (r?.replayed != null) return `what is on screen is ${oneOfMany(r.replayed)}, and not the model’s own run`;
	if (r?.preview != null) return 'what is on screen was run at other values than the model’s';
	return null;
}

/**
 * The model written out (./reportfile.js), saved where the person saving it
 * says, or shown in a tab of its own, which is opened before anything is
 * waited for, as the Data Browser's is.
 */
async function saveReport({ format, parts, open }) {
	const tab = open ? window.open('', '_blank') : null;
	if (open && !tab) {
		flash('A new tab could not be opened — allow pop-ups for this page and try again.', 'warn');
		return;
	}
	const still = whileOpen();
	const title = modelTitle(state.raw, modelSource);
	try {
		if (tab) tab.document.title = 'Writing the report…';
		flash('Writing the report…', 'info');
		// The model, its name and its run as they are now: writing it takes a while.
		const project = structuredClone(engineRaw());
		const name = `${slug(state.raw.name)}-report`;
		const r = parts.includes('results') && !whyNoResults() ? state.results : null;
		// Its curves and its picture are taken off the page as they are needed.
		const standing = () => {
			if (r && state.results !== r) throw new Error('Another run has taken the place of the one it was to tell of. Write it again.');
		};
		const { reportFile } = await import('./reportfile.js');
		const run = r ? await reportResults(project, r, standing) : {};
		const made = await reportFile({
			project, format, parts, ...run, name,
			made: `Kompartment, build ${BUILD}`, tell: (says) => flash(says, 'info'),
		});
		standing();
		const holds = [[made.equations, 'equation'], [made.figures, 'figure']].filter(([n]) => n)
			.map(([n, one]) => `${n.toLocaleString()} ${one}${n === 1 ? '' : 's'}`).join(' and ');
		if (tab) {
			// The address is kept for as long as this page is open: the tab may
			// be read, or loaded again, at any time until then.
			tab.location.replace(URL.createObjectURL(new Blob([made.body], { type: EXPORT_TYPES.html.type })));
			flash(`The report is in the new tab${holds ? `, with ${holds}` : ''}.`, 'info');
			return;
		}
		const where = await saveExport(made.name, made.body, made.kind);
		if (where != null) flash(`The report${holds ? `, with ${holds},` : ''} is written${where}.`, 'info');
	} catch (e) {
		tab?.close();
		// Not a problem of the model that has been opened since.
		if (still()) showError(errorParts(e, 'Report'));
		flash(still() ? `The report could not be written: ${whyOf(e, String(e))}`
			: `The report on “${title}” was not written: another model has been opened.`, 'warn');
	}
}

/**
 * The run as a report takes it, with every series it reads fetched, and the
 * chart as it is drawn: again, in the box it is given.
 */
async function reportResults(project, r, standing) {
	const { seriesRead } = await import('../domain/report.js');
	standing();
	const { t, outputs } = r;
	const shown = state.selected.map((i) => outputs[i]?.label).filter(Boolean);
	await ensureColumns(r, seriesRead(project, { t, outputs, shown }));
	await chartDrawn();
	standing();
	const at = labelIndex(outputs);
	const valuesOf = (label) => (at.has(label) ? r.columns[at.get(label)] ?? null : null);
	const prob = currentProb();
	const kept = prob && new Map(prob.outputs.map((o, k) => [o.label, k]));
	const sampled = showingSample();
	return {
		results: {
			t, outputs, valuesOf, shown, says: chartSays(),
			sample: prob && {
				t: prob.t, iterations: prob.iterations, quantiles: prob.quantiles,
				kept: prob.screen?.kept ?? prob.iterations, seed: prob.stats?.seed, latin: prob.stats?.latin !== false,
				drawn: prob.drawn ?? null,
				of: (label) => (kept.has(label) ? bandOf(prob, kept.get(label)) : null),
			},
		},
		chart: sampled ? sampleAgain && { panels: 0, draw: sampleAgain }
			: state.selected.length && chart ? { panels: chart.panels.length, draw: (host) => chart.copyTo(host), legend: legendOnPicture() } : null,
	};
}

/**
 * What the dialog asked for, done.
 *
 * `open` sends the file to the Data Browser instead of the disk. The tab is
 * opened before anything here awaits: this runs inside the click, and a
 * pop-up is allowed out of a user gesture and not out of a promise that
 * settles after one.
 */
async function runSave({
	kind, format, keys, open = false, holds = 'all', which = 1, log = null, prepared = null, sample = false, parts = [],
}) {
	if (kind === 'report') { await saveReport({ format, parts, open }); return; }
	const handoff = open ? openResultBrowser() : null;
	if (open && !handoff) return;
	const r = state.results;
	const outs = r?.outputs ?? [];
	// Back from blocks to the series they stand for, which is what every
	// export below is indexed by.
	const idx = keys ? indicesFor(outs, keys) : null;
	const everything = idx && idx.length === outs.length;
	const suffix = everything ? '-all' : '';
	if (kind === 'model') {
		// *Save to site.json*, which is what the button says with a file in hand.
		if (format === 'json' && state.fileHandle) await saveToFile();
		else await saveFile(format, { prepared });
		return;
	}
	if (kind === 'archive') {
		// Choosing here *is* choosing the endpoints: the list is a property of
		// the model, so it is written back before the file is, and a re-run
		// keeps those. Every block there was to choose is no list at all
		// (`endpointsChosen`), which keeps everything. Only when it has
		// actually changed -- an edit nobody made should not put a dot on Save.
		const was = ed.endpoints(state.raw).join('\u0000');
		const next = keys
			? ed.endpointsChosen(keys, blocksOf(outs).filter((b) => ed.canBeEndpoint(b.kind)).map((b) => b.name))
			: null;
		if (next && next.join('\u0000') !== was) {
			ed.setEndpoints(state.raw, next);
			modelChanged({ layoutOnly: true, label: 'Choose the endpoints' });
		}
		await saveFile('data', { sample });
		return;
	}
	if (kind === 'results') {
		// The browser reads HDF5, whichever format the dialog was left on.
		if (format === 'csv' && !handoff) await downloadCSV(idx, suffix);
		else await downloadHDF5(idx, suffix, handoff);
		return;
	}
	if (kind === 'realisations') {
		// The file is named after what it holds: `-realisations`, `-mean`,
		// `-realisation-7`.
		await downloadRealisations(idx, null, holds === 'one' ? which : holds, handoff);
		return;
	}
	if (kind === 'data') { await exportData(handoff ? 'h5' : format, keys, handoff); return; }
	if (kind === 'log') {
		// Asks where, as every other Save does; it used to download without a
		// word and say only that the log had been written out.
		await saveText(`${slug(state.raw.name)}-run-log.txt`, log || runLogFor(), 'Run log');
	}
}

/**
 * What a file holds, and what can be done with each of those.
 *
 * Read first, asked second. Which is the only order that works: the extension
 * does not say whether a `.h5` is a thousand realisations of a release rate or
 * a table of parameter values, and a `.zip` from this tool is a model *and* a
 * run.
 */
async function chooseImport(file) {
	const name = file.name;
	const lower = name.toLowerCase();
	const holds = [];
	try {
		if (DATA_FILE.test(lower)) {
			const bytes = new Uint8Array(await file.arrayBuffer());
			const { rows, problems } = /\.xlsx$/i.test(lower)
				? await readDataWorkbook(bytes)
				: await readDataHDF5(bytes);
			const ids = new Set(rows.map((r) => r.id));
			const tables = new Set(rows.filter((r) => r.time != null).map((r) => r.id));
			const samples = rows.filter((r) => r.pdf?.kind === 'pg').length;
			// The open model's own data file, where it keeps its lists of values
			// in one the page does not hold: used as that, which writes nothing
			// into the model. See ../domain/datalinks.js.
			const links = linksOf(state.raw).length;
			if (HDF5_FILE.test(lower) && links && !dataFileFits(state.dataFile, state.raw)) {
				let want = 'its data file';
				try { want = dataFileName(dataFileOf(state.raw)?.path ?? '') || want; } catch { /* as above */ }
				holds.push({
					key: 'datafile',
					label: 'The model\u2019s data file',
					detail: `${links.toLocaleString('en-US')} list${links === 1 ? '' : 's'} of values of the open `
						+ `model ${links === 1 ? 'is' : 'are'} kept in ${want}`,
					why: null,
					actions: [{
						label: 'Use it', primary: true,
						title: 'The model\u2019s lists of values are read from it, checked against what the model '
							+ 'names. Nothing is written into the model.',
						run: async () => {
							try {
								await attachDataFile(bytes, name);
							} catch (e) {
								showError(errorParts(e, 'Data file'));
							}
						},
					}],
				});
			}
			holds.push({
				key: 'data',
				label: 'Data — parameters and lookup tables',
				detail: rows.length
					? `${rows.length.toLocaleString()} rows, ${ids.size.toLocaleString()} ids`
						+ (tables.size ? `, ${tables.size.toLocaleString()} lookup tables` : '')
						+ (samples ? `, ${samples.toLocaleString()} raw samples` : '')
					: '',
				why: rows.length ? null : 'Nothing in it reads as data.',
				actions: [{
					label: 'Choose what to import…', primary: true,
					title: 'Says what it would do before it does it.',
					run: () => openDataImport({
						name, rows, problems, project: state.raw,
						onApply: ({ create, keys }) => {
							const want = keys ? new Set(keys) : null;
							const take = want ? rows.filter((r) => want.has(r.id)) : rows;
							const rep = dt.apply(state.raw, take, { create });
							if (!modelChanged({ label: `Import ${name}` })) return;
							flash(dt.describe(rep),
								rep.unmatched.length || rep.problems.length ? 'warn' : 'info');
						},
					}),
				}],
			});
		} else {
			// A model file, in whichever of its forms -- and an archive may
			// carry a run beside it, read here only as far as the engine
			// chosen beside Run leaves it to be (`engineDirectory`).
			let read;
			try {
				await showOpening('read', file.name);
				read = await readModelFile(file, {
					onStage: (stage) => showOpening(stage, file.name),
					directory: await engineDirectory(file).catch(() => null),
				});
			} finally {
				endOpening();
			}
			const { project, report, dataset, datasetProblem } = read;
			const source = ed.migrateKeys(structuredClone(project));
			ed.materialiseShorthand(source);
			const blocks = ed.blockCount ? ed.blockCount(source) : countBlocks(source);
			holds.push({
				key: 'model',
				label: 'Model',
				detail: `${blocks.toLocaleString()} blocks`,
				actions: [
					{
						label: 'Import blocks…', primary: true,
						title: 'Bring some of them into the model that is open, with a survey '
							+ 'of what each one drags along.',
						run: () => importFromFile(file),
					},
					{
						label: 'Open it',
						title: 'Replaces the model that is open.',
						// What was read just now, rather than reading it again.
						run: () => openModelFile(file, { read }),
					},
				],
			});
			holds.push({
				key: 'results',
				label: 'A saved run',
				detail: dataset
					? describeDataset(dataset.meta)
						+ (dataset.sample ? `; and its probabilistic run, ${describeSampleMeta(dataset.sample.meta)}` : '')
					: '',
				why: dataset ? null
					: (datasetProblem
						? `The run in it could not be read — ${datasetProblem}`
						: 'This file has no run in it.'),
				actions: [{
					label: 'Open the model and its run', primary: true,
					title: 'The run comes back without the solve.',
					run: () => openModelFile(file, { read }),
				}],
			});
			void report;
		}
	} catch (e) {
		showError({ ...errorParts(e, name), blockName: null });
		flash(`${name} could not be read: ${whyOf(e, String(e))}`, 'warn');
		return;
	}
	openImportChooser({ name, holds, onPickAnother: () => pickFile(chooseImport, IMPORT_ACCEPT) });
}

/** How many blocks a model has, for the line that says what a file holds. */
function countBlocks(project) {
	let n = 0;
	for (const key of Object.keys(project ?? {})) {
		if (Array.isArray(project[key]) && project[key][0]?.name) n += project[key].length;
	}
	return n;
}

/** Times in a badge: 1e6 rather than 1000000, and no trailing noise. */
const slug = (s) => (String(s ?? '').replace(/\W+/g, '-').toLowerCase()
	.replace(/^-+|-+$/g, '') || 'model');

/**
 * What an export of the results is made from: the outputs asked for, the
 * scenario runs beside the selected one, and every series of both worked out.
 * Null where there is nothing to export, the reader said no to a huge one, or
 * the run was replaced on the way -- each said as it happens.
 *
 * @param idx    which outputs, by index; the tabulated selection by default
 * @param count  what `n` of them are called while they are worked out
 * @param opts   `hidden` for the table's own export, which leaves out the
 *   scenarios switched off in the legend, as the table does
 * @returns {Promise<{r, cols: number[], beside: object[], spec: object[]|null}|null>}
 *   `spec` is a column per output per scenario, or null with one run alone
 */
async function exportColumns(idx, count, { hidden = false } = {}) {
	const r = state.results;
	if (!r) { flash('Run the model first.', 'warn'); return null; }
	const cols = idx ?? (state.selected.length
		? state.selected
		: r.outputs.map((_, i) => i));
	if (!cols.length) { flash('Nothing to export.', 'warn'); return null; }
	// Every scenario run beside the selected one goes too, a column per
	// output per scenario -- whether or not the legend is showing it: a file
	// is not a view, but for one of the table as it stands.
	const beside = shownScenarioRuns({ hidden });
	if (!await confirmHugeExport(cols.length * (beside.length + 1), r.t.length)) return null;
	// The series live in the worker until asked for; an export of every
	// output asks for all of them at once, which is one pass over the rows
	// there and one message back.
	if (cols.some((i) => !r.columns[i] && r.outputs[i].constant == null && !r.local)) {
		flash(`Working out ${count(cols.length)}…`, 'info');
	}
	const spec = beside.length ? scenarioColumns(cols, { hidden }) : null;
	try {
		await Promise.all([ensureColumns(r, cols), ...beside.map((e) => ensureColumns(e.r,
			spec.filter((c) => c.r === e.r).map((c) => c.i)))]);
	} catch (e) {
		flash(`Not exported: ${whyOf(e, String(e))}`, 'warn');
		return null;
	}
	if (state.results !== r) { flash(`Not exported: ${RUN_REPLACED}`, 'warn'); return null; }
	return { r, cols, beside, spec };
}

/** Why a file of a run did not come, where another run was made or opened while its series were worked out. */
const RUN_REPLACED = 'another run has taken the place of the one it was to hold.';

/**
 * The results as CSV.
 *
 * @param idx    which outputs, by index; the tabulated selection by default
 * @param suffix appended to the file name, so a full export and a table
 *               export do not overwrite each other in a downloads folder
 */
async function downloadCSV(idx = null, suffix = '', { hidden = false } = {}) {
	const made = await exportColumns(idx, (n) => `${n} column${n === 1 ? '' : 's'}`, { hidden });
	if (!made) return;
	const { r, cols, spec } = made;
	const scenarios = new Set(spec?.map((c) => c.scenario)).size;
	const heads = spec ? spec.map((c) => csvCell(c.label)) : cols.map((i) => csvCell(r.outputs[i].label));
	const vals = spec ? spec.map((c) => c.values()) : cols.map((j) => column(r, j));
	const lines = [['time', ...heads].join(',')];
	for (let i = 0; i < r.t.length; i++) {
		lines.push([r.t[i], ...vals.map((v) => v[i])].join(','));
	}
	const where = await saveExport(`${slug(state.raw.name)}${suffix}.csv`, lines.join('\n'), 'csv');
	if (where == null) return;
	flash(`Exported ${vals.length} column${vals.length === 1 ? '' : 's'}`
		+ (spec ? ` (${scenarios} scenario${scenarios === 1 ? '' : 's'})` : '')
		+ ` and ${r.t.length} row${r.t.length === 1 ? '' : 's'}${where}.${exportCaveat()}`, 'info');
}

/** The numbers of the picture of the sample on screen: its bins, the steps of its curves, or its points. */
async function downloadSampleCSV(what) {
	const rows = sampleView.table();
	const where = await saveExport(`${slug(state.raw.name)}-${what}.csv`, rowsAsCSV(rows), 'csv');
	if (where == null) return;
	flash(`Exported ${(rows.length - 1).toLocaleString()} rows${where}.`, 'info');
}

/**
 * Where a finished file goes: to disk, or to the tab already waiting for it.
 *
 * The two differ only here. Everything above this -- which series, which
 * realisations, building the tree -- is the same work either way, which is the
 * reason this is one function rather than a second export path.
 *
 * Null when nothing was saved: the save dialog was cancelled, or the write
 * failed and `saveExport` has said so.
 */
async function deliver(bytes, name, handoff) {
	const size = bytes.length >= 1048576
		? `${(bytes.length / 1048576).toFixed(1)} MB`
		: `${Math.max(1, Math.round(bytes.length / 1024))} kB`;
	if (!handoff) {
		const where = await saveExport(name, bytes, 'h5');
		return where == null ? null : { size, where };
	}
	await handoff.send(name, bytes);
	return { size, where: ' — open in the Data Browser' };
}

/**
 * Opens the result browser now, so an export can send to it later.
 *
 * Called from the click itself and never from anything it awaits: a pop-up is
 * allowed out of a user gesture and not out of a promise that settles after
 * one. Returns null when the browser blocked it, having said so.
 */
function openResultBrowser() {
	const handoff = openHandoff();
	if (!handoff) {
		flash('The Data Browser could not be opened — allow pop-ups for this page '
			+ 'and try again.', 'warn');
	}
	return handoff;
}

/**
 * The results as HDF5, in the shape Ecolego writes and its tools read.
 *
 * CSV is a table and a result is a tree: a column called `Soil [Cs-137,
 * North]` is a name that has to be taken apart again by whoever reads it, and
 * nothing in the file says what the units are, which index list those nuclides
 * came from, or what the time column is measured in. HDF5 holds all of that,
 * and the result browser at kvotab.se opens one and draws every nuclide of a
 * block as one chart -- which is how these results are read.
 *
 * The writer is ./io/hdf5.js and the shape is ./io/resultfile.js; both are
 * loaded on demand, because a page that has not exported anything has no use
 * for either.
 *
 * @param idx    which outputs, by index; the tabulated selection by default
 * @param suffix appended to the file name, as for CSV
 */
async function downloadHDF5(idx = null, suffix = '', handoff = null) {
	const { raw } = state;
	const made = await exportColumns(idx, (n) => `${n} series`);
	if (!made) { handoff?.cancel(); return; }
	const { r, cols, beside, spec } = made;
	// Scenarios beside the selected one: each series once per scenario, with
	// the scenario list as one more index of it, so the file holds a group per
	// scenario under each block the way it holds one per nuclide -- which is
	// the shape a result with a scenario dimension has in Ecolego's files.
	let outputs = r.outputs;
	let which = cols;
	let columnOf = (i) => column(r, i);
	// Its settings and its lists are those of the run, not of the model since.
	const project = ranModel() ?? raw;
	if (spec) {
		const list = ed.scenarioList(project)?.name ?? 'Scenarios';
		outputs = spec.map((c) => ({
			...c.output,
			dims: [...(c.output.dims ?? []), list],
			index: [...(c.output.index ?? []), c.scenario],
			label: c.label,
		}));
		const vals = spec.map((c) => c.values());
		which = spec.map((_, k) => k);
		columnOf = (k) => vals[k];
	}
	try {
		const [{ writeHDF5 }, { resultTree }] = await Promise.all([
			import('../io/hdf5.js'), import('../io/resultfile.js'),
		]);
		const bytes = writeHDF5(resultTree({
			t: r.t,
			outputs,
			column: columnOf,
			which,
			project,
			indexLists: ed.indexLists(project),
		}));
		const sent = await deliver(bytes, handoffName(slug(raw.name), suffix), handoff);
		if (!sent) return;
		const { size, where } = sent;
		flash(`Exported ${which.length} series`
			+ (spec ? ` (${beside.length + 1} scenarios)` : '')
			+ ` and ${r.t.length} times, ${size}${where}.${exportCaveat()}`, 'info');
	} catch (e) {
		handoff?.cancel();
		flash(`Could not write the HDF5 file: ${whyOf(e, String(e))}`, 'warn');
	}
}

/**
 * Every realisation, as HDF5.
 *
 * The other export writes the curve; this writes the sample it came from --
 * one row per output time, one column per realisation, which is the shape
 * the desktop tools' probabilistic files are in, and the one the result browser
 * reads. It draws the mean from it and can put a confidence band round it,
 * neither of which is stored: what is stored is the runs, and everything else
 * is derived from them by whoever is asking.
 *
 * The matrix never reached the page from the probabilistic run -- a thousand
 * realisations of a hundred series is 280 MB and the chart wanted five curves
 * of it -- so it is fetched now, for the series being written and no others.
 *
 * @param idx    which outputs, by index into the deterministic list
 * @param suffix appended to the file name
 * @param want   `'all'` for the matrix, `'mean'` for the average of the runs,
 *               or a realisation number (from 1) for a single one of them
 */
async function downloadRealisations(idx = null, suffix = null, want = 'all', handoff = null) {
	const { raw, results: r } = state;
	const prob = currentProb();
	if (!r) { handoff?.cancel(); flash('Run the model first.', 'warn'); return; }
	if (!prob) {
		handoff?.cancel();
		flash('Run the model probabilistically first.', 'warn');
		return;
	}
	const cols = idx ?? (state.selected.length
		? state.selected
		: r.outputs.map((_, i) => i));

	// Matched by label, because a probabilistic run keeps the series it was
	// asked for and the table's selection is over all of them.
	const at = new Map(prob.outputs.map((o, k) => [o.label, k]));
	const pairs = cols
		.map((i) => ({ i, k: at.get(r.outputs[i]?.label) }))
		.filter((p) => p.k !== undefined);
	if (!pairs.length) {
		handoff?.cancel();
		flash('None of these series were part of the probabilistic run.', 'warn');
		return;
	}
	const left = cols.length - pairs.length;

	// What was asked for, in the three forms it can take: every run, their
	// mean, or one of them by number. The number is 1-based on the screen and
	// 0-based on the wire, which is the only place the two meet.
	const all = want === 'all';
	const mean = want === 'mean';
	const one = all || mean
		? -1
		: Math.min(prob.iterations, Math.max(1, Math.round(Number(want)) || 1)) - 1;
	const named = all ? 'realisations' : mean ? 'mean' : `realisation ${one + 1}`;
	const fileSuffix = suffix ?? (all ? '-realisations' : mean ? '-mean' : `-realisation-${one + 1}`);

	// Four bytes a value, and for the matrix there are `iterations` times as
	// many values as a deterministic export has. Asked about before anything is
	// allocated -- and only for the matrix, since a mean or a single run is the
	// size of an ordinary export.
	// The sample's own times. Every realisation is reported on the model's
	// grid, which is not the run's own when that reports the solver's steps
	// (the far field does): the file used to take the run's times, and the
	// matrices did not fit them.
	const times = prob.t;
	const bytes = all
		? pairs.reduce((sum, p) => sum
			+ (r.outputs[p.i]?.timeDependent === false ? 1 : times.length) * prob.iterations * 4, 0)
		: 0;
	if (bytes > HUGE_EXPORT) {
		const go = await askYes({
			title: 'Export it anyway?',
			says: [
				`${pairs.length.toLocaleString()} series × ${prob.iterations.toLocaleString()} `
					+ `realisations × ${times.length.toLocaleString()} times is about `
					+ `${(bytes / 1073741824).toFixed(1)} GB. It has to be built in memory before it can be saved.`,
				'Fewer series, or a run with fewer realisations, is the way to a file that will open.',
			],
			ok: 'Export it',
		});
		if (!go) { handoff?.cancel(); flash('Did not export.', 'info'); return; }
	}

	flash(all
		? `Collecting ${pairs.length.toLocaleString()} × `
			+ `${prob.iterations.toLocaleString()} realisations…`
		: `Working out the ${named}…`, 'info');
	let reply;
	try {
		reply = await askProbMatrices(pairs.map((p) => p.k), all ? 'all' : mean ? 'mean' : one, { compact: true });
	} catch (e) {
		handoff?.cancel();
		flash(`Could not read the realisations: ${whyOf(e, String(e))}`, 'warn');
		return;
	}
	if (!reply) {
		handoff?.cancel();
		flash(`${whyGone(prob, 'probabilistic run')} ${DRAW_AGAIN}`, 'warn');
		return;
	}
	if (currentProb() !== prob || state.results !== r) {
		handoff?.cancel();
		flash(`Not exported: ${RUN_REPLACED}`, 'warn');
		return;
	}

	const got = new Map();
	reply.indices.forEach((k, n) => got.set(k, reply.matrices[n]));
	const forOutput = (i) => got.get(at.get(r.outputs[i]?.label)) ?? null;
	try {
		const [{ writeHDF5 }, { resultTree }] = await Promise.all([
			import('../io/hdf5.js'), import('../io/resultfile.js'),
		]);
		const bytesOut = writeHDF5(resultTree({
			t: times,
			outputs: r.outputs,
			// A mean or a single run is one curve like any other, so it arrives
			// the way every other curve does. Only the matrix needs the shape.
			// Every series written is one the sample kept (`pairs`), so each has
			// its curve on the sample's times; the run's own column is on the
			// run's times and is never the one to fall back on.
			column: (i) => forOutput(i) ?? new Float64Array(times.length).fill(NaN),
			which: pairs.map((p) => p.i),
			project: ranModel() ?? raw,
			indexLists: ed.indexLists(ranModel() ?? raw),
			...(all
				? { realisations: { iterations: reply.iterations, matrixFor: forOutput } }
				: { sample: { iterations: reply.iterations, of: mean ? 'mean' : one + 1 } }),
		}));
		const sent = await deliver(bytesOut, handoffName(slug(raw.name), fileSuffix), handoff);
		if (!sent) return;
		const { size, where } = sent;
		flash(`Exported ${pairs.length} series over ${times.length} times — `
			+ (all
				? `${reply.iterations.toLocaleString()} realisations each`
				: mean
					? `the mean of ${reply.iterations.toLocaleString()} realisations`
					: `realisation ${one + 1} of ${reply.iterations.toLocaleString()}`)
			+ `, ${size}${where}.`
			+ (left ? ` ${left} not in the run were left out.` : '')
			+ (resultsAreStale() ? ` ${CHANGED_SINCE}` : ''), 'info');
	} catch (e) {
		handoff?.cancel();
		flash(`Could not write the HDF5 file: ${whyOf(e, String(e))}`, 'warn');
	}
}

/**
 * What can be done to the chart.
 *
 * The scales live here rather than above the chart because they are read far
 * less often than they are looked at: log-log is what an activity-versus-time
 * result is read in, and the toggles were two permanent controls for a choice
 * almost nobody changes. Saving a picture has nowhere else to be: the chart is
 * a canvas, and a canvas has no menu of its own.
 */
/** The formats a picture of the chart, or of the sample in its place, is saved in. */
const pictureItems = () => Object.entries(PICTURE_KINDS).map(([kind, spec]) => ({
	label: spec.label,
	title: kind === 'svg'
		? 'Lines and text rather than pixels: it scales to any size, '
			+ 'and the lettering can be changed in a drawing program.'
		: kind === 'jpeg'
			? 'Photographic compression, so thin lines soften a little; '
				+ 'PNG is the better choice for a chart.'
			: 'Pixels, at twice the size on screen so it stays sharp '
				+ 'in print.',
	onPick: () => saveChartPicture(kind),
}));

/** One realisation in the Table, over time: the one a point of a scatter is. */
function showRealisation(n) {
	state.tableMode = 'time';
	state.tableSeries = 'realisation';
	state.tableReal = n - 1;
	tableDirty = true;
	selectTab('table');
}

/**
 * The right-click menu of a picture of the sample: the picture and its numbers
 * to keep, and on a point of a scatter the realisation it is.
 */
function sampleMenu(ev) {
	ev.preventDefault();
	const has = !!sampleView?.plots.length;
	const n = sampleView?.hit?.realisation;
	const what = state.chartMode === 'dist' ? 'distribution' : 'scatter';
	openMenu({
		x: ev.clientX,
		y: ev.clientY,
		title: what,
		items: [
			...(n ? [
				{ heading: `Realisation ${n.toLocaleString()}` },
				{ label: 'Show it in the Table', onPick: () => showRealisation(n) },
				{ label: 'Run it again, in full…', onPick: () => openReplay(n) },
				{ separator: true },
			] : []),
			{ label: 'Save as picture', disabled: !has, items: pictureItems() },
			copyItem(saveChartPicture, { disabled: !has }),
			{ separator: true },
			{
				label: 'Copy the numbers',
				disabled: !has,
				onPick: () => copyText(sampleView.table().map((row) => row.join('\t')).join('\n'), `the ${what}`),
			},
			{ label: 'Export the numbers to CSV…', disabled: !has, onPick: () => downloadSampleCSV(what) },
		],
	});
}

function chartMenu(ev) {
	if (showingSample()) { sampleMenu(ev); return; }
	ev.preventDefault();
	const has = !!shownRun() && state.selected.length > 0;
	// Saved with the model, like what the diagram shows: an oscillation is
	// read on straight axes every time it is opened, not only until the page
	// is reloaded. See `chart_time_scale` in ../domain/edit.js.
	const scale = (key, axis, label, hint) => ({
		label,
		hint,
		checked: () => ed.chartScales(state.raw)[axis],
		keepOpen: true,
		title: `Logarithmic ${label.replace('log ', '')} axis. Off draws it `
			+ `linearly, which suits a result that spans one decade rather `
			+ `than five, and one that goes negative. Saved with the model.`,
		onPick: () => {
			ed.setView(state.raw, { [key]: ed.chartScales(state.raw)[axis] ? 'linear' : 'log' });
			modelChanged({ layoutOnly: true, label: 'Change the chart’s scales' });
			if (shownRun()) renderChart();
		},
	});
	openMenu({
		x: ev.clientX,
		y: ev.clientY,
		title: 'chart',
		items: [
			scale('chart_time_scale', 'xLog', 'log time', 'x'),
			scale('chart_value_scale', 'yLog', 'log value', 'y'),
			{ separator: true },
			{
				label: 'Save as picture',
				disabled: !has,
				title: has
					? 'The chart as it is on screen, with a legend when it has more '
						+ 'lines than it labels directly — and without the crosshair.'
					: 'There is nothing on the chart yet',
				items: pictureItems(),
			},
			copyItem(saveChartPicture, { disabled: !has }),
			{ separator: true },
			{
				label: 'Zoom in',
				hint: 'scroll',
				disabled: !has,
				onPick: () => chart?.zoomBy(1.6),
			},
			{
				label: 'Zoom out',
				hint: 'scroll',
				disabled: !has,
				onPick: () => chart?.zoomBy(1 / 1.6),
			},
			{
				label: 'Drag to pan',
				checked: () => !!chart?.dragPans,
				keepOpen: true,
				title: 'What a plain drag does: move the chart under the pointer, '
					+ 'or draw a rectangle to zoom into. Holding shift does the '
					+ 'other one either way, and the middle button always pans.',
				onPick: () => chart?.setDragPans(!chart.dragPans),
			},
			{
				label: 'Show everything',
				hint: 'double-click',
				disabled: !chart?.isZoomed(),
				title: chart?.isZoomed()
					? 'Back to the whole of the results, at the scale they need'
					: 'The chart is already showing everything',
				onPick: () => chart?.resetZoom(),
			},
			{ separator: true },
			besideItem(),
			{ separator: true },
			{
				label: 'Export the numbers to CSV…',
				hint: `${state.selected.length} column${state.selected.length === 1 ? '' : 's'}`,
				disabled: !has || !state.results,
				title: has && !state.results
					? 'Run the model first: the export is of this tool’s results' : '',
				onPick: () => downloadCSV(state.selected.slice(), ''),
			},
		],
	});
}

/**
 * The run beside this one -- which, or none -- and the ways to bring one.
 *
 * One at a time, which keeps the chart to two lines per output. The list holds
 * the runs an assessment stored, the runs kept from the screen and the runs
 * opened from files, in the order they came.
 */
function besideItem() {
	const runs = state.stored?.runs ?? [];
	const fromEcolego = runs.filter((run) => run.source === 'ecolego').length;
	const shown = shownBeside();
	const why = keepRefusal();
	return {
		label: 'Run beside',
		hint: runs.length && !shown ? 'none' : '',
		title: 'Another run, drawn dash-dotted beside this one’s lines and set beside its '
			+ 'numbers in the Table: one kept from the screen, one saved with its model, or '
			+ 'one an assessment stored.',
		items: [
			...runs.map((run) => ({
				label: besideLabel(run, fromEcolego),
				// An archived run's name is the one Ecolego gave it, which does not
				// say whose it is.
				hint: run.source === 'ecolego'
					? [run.probabilistic ? 'probabilistic' : '',
						Number.isFinite(run.date) ? new Date(run.date).toLocaleDateString() : run.name ? 'Ecolego' : '']
						.filter(Boolean).join(', ')
					: (run.r ? (run.r.prob ? 'probabilistic' : '') : 'opening…'),
				title: besideTitle(run),
				checked: () => shownBeside() === run,
				keepOpen: true,
				onPick: () => pickBeside(run),
			})),
			...(runs.length ? [
				{ separator: true },
				{ label: 'None', checked: () => !shownBeside(), keepOpen: true, onPick: () => pickBeside(null) },
			] : []),
			{ separator: true },
			{
				label: 'Keep this run',
				disabled: !!why,
				title: why || 'Keeps the run on screen to compare with: change the model, run it '
					+ 'again, and the two are drawn together. Held in this tab until it is '
					+ 'forgotten or the tab is closed.',
				onPick: () => keepRun(),
			},
			{
				label: 'Open a run…',
				title: 'A model saved with its run — Save → Model with results — or an assessment, '
					+ 'shown beside this one rather than opened in its place.',
				onPick: () => pickFile(openRunBeside),
			},
			{
				label: 'Forget this one',
				disabled: !shown,
				title: shown ? `Lets go of ${besideName(shown)}, and of the memory it holds.`
					: 'No run is beside this one.',
				onPick: () => forgetBeside(shown),
			},
		],
	};
}

/** A run beside, as the menu lists it. */
function besideLabel(run, fromEcolego) {
	if (run.source === 'kept') return run.name[0].toUpperCase() + run.name.slice(1);
	if (run.source === 'file') return run.file;
	// Ecolego names the runs it archives, and leaves the current one unnamed.
	if (run.name) return run.name;
	return fromEcolego === 1 ? 'Ecolego’s stored run'
		: run.archived ? 'An archived Ecolego run' : 'Ecolego’s current run';
}

/** What the menu says of a run beside when the pointer rests on it. */
function besideTitle(run) {
	if (run.source === 'kept') {
		return `Kept from this page at ${new Date(run.date).toLocaleTimeString()}, of the model as it was then.`;
	}
	if (run.source === 'file') return `Saved with its model in ${run.file}.`;
	return `${run.archived ? 'Archived in Ecolego' : 'Ecolego’s current run'}, in ${run.file}`
		+ (run.probabilistic ? ' — a probabilistic run, drawn as its median and its band' : '')
		+ (run.matched ? '.' : ' — it saved nothing this model has.');
}

/**
 * Reads a run an assessment stored, ahead of showing it: its result file is
 * inflated off the page's thread where the browser can, and decoded as it
 * arrives, so a large one neither holds the page for seconds nor sits in
 * memory whole beside what it becomes (../io/ecoruns.js). A run read already
 * goes straight on, and so does one that will not read: `storedView` reads
 * it again, and says why not.
 */
async function prepareStored(run) {
	if (run?.source !== 'ecolego' || !run.prepare) return;
	try {
		await run.prepare({ percentiles: state.raw?.simulation?.percentiles ?? null });
	} catch {
		// Said where it is shown.
	}
}

/**
 * Shows a run picked from the list, or none, once it has been read -- unless
 * another was picked while it was being read, which is then the one shown.
 */
let besidePicked = 0;
async function pickBeside(run) {
	const picked = ++besidePicked;
	if (run) {
		const slow = setTimeout(() => flash(`Reading ${besideName(run)}…`, 'info'), 400);
		await prepareStored(run);
		clearTimeout(slow);
		if (picked !== besidePicked) return;
	}
	showBeside(run ? state.stored?.runs.indexOf(run) ?? -1 : -1);
}

/** Shows run `k` of the list beside this one, or none. */
function showBeside(k) {
	const s = state.stored;
	if (!s || s.shown === k) return;
	s.shown = k;
	storedViewCache = null;
	// Before a run here, the run beside *is* what is shown, so another one, or
	// none, is a different set of outputs to pick from.
	if (!state.results) clearResultsViews();
	renderResults();
	renderRunKind();
}

/**
 * Puts a run on the list beside this one, and shows it unless told not to.
 * Each has a key of its own, which a part set against it knows it by: two
 * runs opened from files may have one name.
 */
let besideKeys = 0;
function addBeside(run, { show = true } = {}) {
	state.stored ??= { runs: [], shown: -1, drawn: false };
	run.key ??= `run${++besideKeys}`;
	state.stored.runs.push(run);
	if (show) showBeside(state.stored.runs.length - 1);
}

/**
 * Lets go of a run beside: its worker, and the states the worker held. The
 * runs an assessment stored are only forgotten until the file is opened again.
 */
function forgetBeside(run) {
	const s = state.stored;
	const k = s ? s.runs.indexOf(run) : -1;
	if (k < 0) return;
	const wasShown = s.shown === k;
	s.runs.splice(k, 1);
	if (s.shown > k) s.shown -= 1;
	else if (wasShown) s.shown = -1;
	try { run.worker?.terminate(); } catch { /* gone already */ }
	run.worker = null;
	// A run its engine keeps beside this one: let go of there too.
	if (run.engineRun) forgetEngineRun({ engineRun: run.engineRun });
	run.engineRun = null;
	if (storedViewCache?.run === run) storedViewCache = null;
	if (!s.runs.length) state.stored = null;
	// A part of the app set against it is set against another, or none.
	renderAppResults();
	if (!wasShown) return;
	if (!state.results) clearResultsViews();
	renderResults();
	renderRunKind();
}

/**
 * How many runs can be held beside at once. Each kept or opened run is a
 * worker holding its model and its states, and the tab's memory is shared by
 * all of them.
 */
const MOST_HELD = 6;

/** How many runs beside hold a worker, and the states in it. */
function heldBeside() {
	return (state.stored?.runs ?? []).filter((run) => run.source !== 'ecolego').length;
}

/**
 * Why the run on screen cannot be kept, or '' when it can. From the app
 * (`app`) a run at its controls can be, and one it kept before makes room for
 * it: the app has no list of runs beside to forget one from.
 */
function keepRefusal({ app = false } = {}) {
	const r = state.results;
	if (!r) return 'Run the model first: what is kept is the run on screen.';
	if (state.running) return 'Wait for the run to finish.';
	if (resultsAreStale()) return 'The model has changed since this run: run it again, and keep that.';
	if (r.replayed != null) return `This is ${oneOfMany(r.replayed)}, not the model at its own values.`;
	if (r.preview && !(app && r.preview.from === 'app')) return 'This is a run at other values than the model holds.';
	if (!r.local && r.detached) return `${whyGone(r)} Run it again.`;
	if (heldBeside() >= MOST_HELD && !(app && oldestAppKept())) {
		return `${MOST_HELD} runs are held beside this one already, each with its states in memory: `
			+ 'forget one first.';
	}
	return '';
}

/** The run the app kept longest ago, which makes room for the next it keeps; null for none. */
function oldestAppKept() {
	return (state.stored?.runs ?? []).find((run) => run.source === 'kept' && run.app) ?? null;
}

/** A kept run's name: when it was kept, which is what tells two apart. */
function keptName(when) {
	const at = new Date(when).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
	const taken = new Set((state.stored?.runs ?? []).map((run) => run.name));
	let name = `kept at ${at}`;
	for (let k = 2; taken.has(name); k++) name = `kept at ${at} (${k})`;
	return name;
}

/**
 * Keeps the run on screen to compare the next ones with.
 *
 * Written out of the page's worker as Save → Model with results writes it, and
 * opened in a worker of its own as opening that file would open it -- so the
 * page's worker keeps its states, and the next edit that does not move them
 * is still only worked out again rather than solved. A run with no worker
 * behind it is kept as it is: a later run makes new results rather than
 * writing over these.
 */
async function keepRun({ app = false } = {}) {
	const why = keepRefusal({ app });
	if (why) { flash(why, 'warn'); return; }
	if (app && heldBeside() >= MOST_HELD) forgetBeside(oldestAppKept());
	const r = state.results;
	const when = Date.now();
	// Its probabilistic run too, where one stands of the model at its own
	// values: as the bands this page already holds of it, which is all a run
	// beside draws -- the realisations stay where they are.
	const prob = currentProb();
	const run = {
		source: 'kept', name: keptName(when), date: when, app,
		timeUnit: shownTimeUnit(), r: null, worker: null, runId: 0,
		sample: prob && !prob.app && prob.preview == null ? besideSample(prob) : null,
	};
	if (r.local) {
		run.r = {
			...r, columns: [...r.columns], onColumns: [], stored: { timeUnit: run.timeUnit }, prob: run.sample,
		};
		addBeside(run);
		besideReady(run);
		return;
	}
	// The run's model, which is the model on screen while the run is current
	// -- copied, since this one goes on being edited, and with its lists of
	// values in it, since the worker that opens it builds it.
	const project = structuredClone(engineRaw());
	// A run of the app's is of the model at its controls, and so is the model it is kept with.
	if (r.preview?.from === 'app') appIn.applyInputs(project, r.preview.changes);
	addBeside(run);
	// Where an engine holds the run, it keeps it beside the next ones, and a
	// worker beside the page's holds it as the page's own worker does -- its
	// series asked of the engine -- so nothing of the run comes over. A server
	// or an engine from before this keeps nothing, and the run is written out.
	if (r.engineRun) {
		let got;
		try {
			got = await requestKeepOnEngine(r.runId);
		} catch (e) {
			failBeside(run, whyOf(e, String(e)));
			return;
		}
		if (!state.stored?.runs.includes(run)) {
			// Forgotten while the engine was asked.
			if (got.ok) forgetEngineRun({ engineRun: got.handle.job });
			return;
		}
		if (got.ok) {
			startBesideOnEngine(run, project, got);
			return;
		}
		if (!got.here) {
			failBeside(run, whyOf(got, 'its engine did not keep it'));
			return;
		}
		if (state.results !== r) {
			failBeside(run, 'another run took its place before it had been kept');
			return;
		}
	}
	let data;
	try {
		const parts = await requestDataset('model.json');
		const { readDataset } = await import('../io/dataset.js');
		data = readDataset(new Map(parts.map((part) => [part.name, part.bytes])));
	} catch (e) {
		failBeside(run, whyOf(e, String(e)));
		return;
	}
	// Forgotten while it was being written out.
	if (!state.stored?.runs.includes(run)) return;
	startBeside(run, project, data);
}

/**
 * Opens a run saved with its model beside this one, without opening the model
 * in place of this one. An assessment brings the runs Ecolego stored of it.
 *
 * With an engine chosen beside Run that opens a file's run beside the page's
 * own (`engineDirectory`), only the model is read here and the file is handed
 * to serve.py as it is read: the engine opens the run where the file lies and
 * holds it beside this one (`startBesideFromFile`). Read here, an assessment's
 * run is a gigabyte, and every state is held in a worker of the tab's.
 */
async function openRunBeside(file) {
	const directory = await engineDirectory(file, { beside: true }).catch(() => null);
	let handing = directory ? handOver(file) : null;
	try {
		handing = await openRunBesideRead(file, directory, handing);
	} finally {
		// Handed over, and not passed on to be opened: let go of.
		letGoOfHanded(handing);
	}
}

/** `openRunBeside` past the choice of where its run is opened: what is still handed over and not passed on. */
async function openRunBesideRead(file, directory, handing) {
	let read;
	try {
		read = await readModelFile(file, { directory });
	} catch (e) {
		flash(`${file.name} could not be read: ${whyOf(e, String(e))}`, 'warn');
		return handing;
	}
	if (read.stored?.runs.length) {
		const from = state.stored?.runs.length ?? 0;
		for (const run of read.stored.runs) addBeside({ ...run, source: 'ecolego', file: file.name }, { show: false });
		await pickBeside(state.stored.runs[from + Math.max(0, read.stored.shown)]);
		const n = read.stored.runs.length;
		const sampled = read.stored.probabilistic;
		flash(`${n === 1 ? 'The run' : `${n} runs`} Ecolego stored in ${file.name} `
			+ `${n === 1 ? 'is' : 'are'} beside this one`
			+ (sampled ? ` — ${sampled === n ? (n === 1 ? 'a probabilistic run' : 'all probabilistic')
				: `${sampled} of them probabilistic`}, drawn as ${sampled === 1 ? 'its' : 'their'} median and band` : '')
			+ '.', 'info');
		return handing;
	}
	if (!read.dataset) {
		flash(read.datasetProblem
			? `The run in ${file.name} could not be read: ${read.datasetProblem}`
			: `${file.name} holds a model and no run. Save one with Save → Model with results `
				+ 'and open that, or keep the run on screen with Keep this run.', 'warn');
		return handing;
	}
	if (!workerAvailable()) {
		flash('A run opened beside this one needs the simulation worker, which this browser '
			+ 'is not using.', 'warn');
		return handing;
	}
	if (heldBeside() >= MOST_HELD) {
		flash(`${MOST_HELD} runs are held beside this one already, each with its states in `
			+ 'memory: forget one first.', 'warn');
		return handing;
	}
	// Settled as opening the file would settle it (see `setModel`), which is
	// what the run in it was checked against when it was saved.
	const project = ed.migrateKeys(read.project);
	ed.materialiseShorthand(project);
	ed.syncDerivedUnits(project);
	const run = {
		source: 'file', name: file.name, file: file.name, date: null,
		timeUnit: project.simulation?.time_unit ?? 'year', r: null, worker: null, runId: 0,
	};
	addBeside(run);
	// Its run left in the file, for the engine to open: what was read here is the model and its account.
	if (read.dataset.file) {
		startBesideFromFile(run, project, read.dataset, handing);
		return null;
	}
	startBeside(run, project, read.dataset);
	return handing;
}

/**
 * A run beside, put back in a worker of its own: built from its model and
 * restored from its states, as opening a saved run restores it, so it answers
 * for any of its series later as the run on screen does.
 */
let besideIds = 0;
function startBeside(run, project, data) {
	let w;
	try {
		w = new Worker(new URL('../worker/sim-worker.js', import.meta.url), { type: 'module' });
	} catch (e) {
		failBeside(run, whyOf(e, String(e)));
		return;
	}
	run.worker = w;
	run.runId = ++besideIds;
	w.onmessage = (ev) => acceptBesideMessage(run, ev.data);
	w.onerror = (e) => failBeside(run, whyOf(faultOf(e) ?? e, 'its worker failed'));
	// A probabilistic run in the file comes as its bands and nothing more
	// (`keep: false`): a run beside is drawn, not asked about. Its states
	// are handed over, not copied: an assessment's are a gigabyte, more than
	// a browser will copy into one message. And a message it will not send
	// all the same is said, and the run let go of, rather than left in the
	// list with nothing in it.
	try {
		w.postMessage({ type: 'open-dataset', id: run.runId, project, data, keep: false },
			datasetBuffers(data));
	} catch (e) {
		failBeside(run, whyOf(e, String(e)));
	}
}

/**
 * A run an engine keeps beside this one, held by a worker of its own as the
 * page's worker holds one: without its states, its series asked of the engine.
 */
function startBesideOnEngine(run, project, { handle, data }) {
	run.engineRun = handle.job;
	let w;
	try {
		w = new Worker(new URL('../worker/sim-worker.js', import.meta.url), { type: 'module' });
	} catch (e) {
		failBeside(run, whyOf(e, String(e)));
		return;
	}
	run.worker = w;
	run.runId = ++besideIds;
	w.onmessage = (ev) => acceptBesideMessage(run, ev.data);
	w.onerror = (e) => failBeside(run, whyOf(faultOf(e) ?? e, 'its worker failed'));
	w.postMessage({ type: 'open-engine-run', id: run.runId, project, data, handle });
}

/**
 * A run in a results file opened beside this one on the engine chosen beside
 * Run (`openRunBeside`): a worker of its own has the engine open it where the
 * file lies, and holds it as a run kept on an engine is held -- without its
 * states, its series asked of the engine -- beside the run on show, which it
 * does not replace (`beside`). Where serve.py or the engine cannot, the worker
 * reads the file itself, as one opened in this one's place is read.
 */
async function startBesideFromFile(run, project, data, handing) {
	const handed = await handing;
	const engine = engineFor();
	// Forgotten, or the engine put down, while the file was handed over.
	if (!state.stored?.runs.includes(run) || !engine) letGoOfHanded(Promise.resolve(handed));
	if (!state.stored?.runs.includes(run)) return;
	let w;
	try {
		w = new Worker(new URL('../worker/sim-worker.js', import.meta.url), { type: 'module' });
	} catch (e) {
		if (engine) letGoOfHanded(Promise.resolve(handed));
		failBeside(run, whyOf(e, String(e)));
		return;
	}
	run.worker = w;
	run.runId = ++besideIds;
	w.onmessage = (ev) => acceptBesideMessage(run, ev.data);
	w.onerror = (e) => failBeside(run, whyOf(faultOf(e) ?? e, 'its worker failed'));
	// The probabilistic run in the file comes as its bands and nothing more
	// (`keep: false`), as one read here does: a run beside is drawn, not asked about.
	w.postMessage({
		type: 'open-file', id: run.runId, project, file: data.file, engine, sample: !!data.sample,
		handed: engine ? handed : null, beside: true, keep: false,
	});
}

function acceptBesideMessage(run, m) {
	// Forgotten since its worker was asked.
	if (!state.stored?.runs.includes(run)) return;
	if (m.type === 'columns') {
		const r = run.r;
		if (!r || m.id !== r.runId) return;
		m.indices.forEach((i, k) => { r.columns[i] = m.columns[k]; });
		if (shownBeside() === run) { renderChart(); renderTable(); }
		// A part of the app set against it, and whatever waits for them to save one.
		renderAppResults();
		columnsCame(r);
		return;
	}
	if (m.type === 'sums') {
		if (takeSums(run.r, m)) renderAppResults();
		return;
	}
	if (m.type === 'sums-failed') {
		if (!sumsFailed(run.r, m)) return;
		forgetBeside(run);
		flash(`“${run.name}” is no longer kept: ${m.message ?? 'its engine no longer holds it'}`, 'warn');
		return;
	}
	// A run its engine no longer keeps -- restarted, or let go of with its page
	// unheard from for two hours: said, and let go of here too.
	if (m.type === 'columns-failed') {
		if (!columnsFailed(run.r, m)) return;
		forgetBeside(run);
		flash(`“${run.name}” is no longer kept: ${m.message ?? 'its engine no longer holds it'}`, 'warn');
		return;
	}
	if (m.id !== run.runId) return;
	if (m.type === 'done') {
		const payload = unpackPayload(m.payload);
		// Held by an engine, as a file's run opened beside this one on it is: let go of there when it is.
		if (payload.engineRun) run.engineRun = payload.engineRun;
		run.r = {
			...payload, columns: [], runId: run.runId, worker: run.worker,
			stored: { timeUnit: run.timeUnit },
			// A kept run's sample, as the bands it had when it was kept.
			prob: run.sample ?? null,
		};
		besideReady(run);
		return;
	}
	// Its probabilistic run, as the bands drawn beside this one's lines. After
	// `done`, which it follows on the same worker.
	if (m.type === 'probabilistic-done') {
		if (!run.r) return;
		run.r.prob = besideSample(m.payload);
		if (shownBeside() === run) { storedViewCache = null; renderChart(); renderTable(); renderRunKind(); }
		return;
	}
	if (m.type === 'sample-refused') {
		flash(`The probabilistic run in ${run.file} could not be read back: ${m.message}`, 'warn');
		return;
	}
	if (m.type === 'error') failBeside(run, whyOf(m, 'it could not be opened'));
}

/** A run beside is in: said, and drawn if it is the one shown. */
function besideReady(run) {
	const sample = run.sample ? `, with the bands of its ${run.sample.iterations.toLocaleString()} realisations` : '';
	flash(run.source === 'kept'
		? (run.app ? `Kept as “${run.name}”: change the controls to set the next runs against it.`
			: `Kept as “${run.name}”${sample}: change the model and run it again to see the two together.`)
		: `The run in ${run.file} is beside this one.`, 'info');
	// A part of the app set against the runs kept has one more to be set against.
	renderAppResults();
	if (shownBeside() !== run) return;
	storedViewCache = null;
	if (!state.results) clearResultsViews();
	renderResults();
	renderRunKind();
}

/** A run beside that could not be kept or opened: said, and let go of. */
function failBeside(run, why) {
	forgetBeside(run);
	flash(run.source === 'kept' ? `This run could not be kept: ${why}`
		: `The run in ${run.file} could not be opened: ${why}`, 'warn');
}

/** The legend for a picture of the chart, as the page shows it: what is in view, in its order. */
const legendOnPicture = () => [...legendEntries.filter((e) => e.shown !== false)
	.map((e) => ({ label: e.label, series: e.series, si: e.si })), ...legendRefs];

async function saveChartPicture(kind) {
	const of = showingSample() ? sampleView : chart;
	if (!of) return;
	await savePictureOf(of, kind, {
		name: ed.modelName(state.raw),
		// What the file of a picture of the sample is called after.
		what: state.chartMode === 'dist' ? 'distribution' : 'scatter',
		legend: legendOnPicture(),
	});
}

/** A chart's own picture of itself, saved or copied, and said to be. */
async function savePictureOf(of, kind, how) {
	try {
		const { file, width, height } = await of.savePicture(kind, how);
		flash(`${kind === COPY ? 'Copied the chart,' : `Saved ${file} —`} ${Math.round(width)}×${Math.round(height)}`
			+ (kind === 'svg' ? '.' : ' at 2× for print.'), 'info');
	} catch (e) {
		flash(`The picture could not be ${kind === COPY ? 'copied' : 'saved'}: ${whyOf(e, String(e))}`, 'warn');
	}
}

async function openSavedTimes() {
	// Caught here: the callers are event handlers whose own try/catch cannot
	// see a rejected promise, so a failed fetch of the module was an
	// unhandled rejection in the console and nothing on screen.
	try {
		const { openOutputTimes } = await import('./outputtimes.js');
		openOutputTimes(state.raw, { onChange: modelChanged, onStatus: flash });
	} catch (e) {
		flash(`Could not open the saved-times editor: ${whyOf(e, String(e))}`, 'warn');
	}
}

/**
 * The peaks and totals the model asks for (./peaksdialog.js), with what each
 * comes to on the run on screen. Drawn again when that run changes, and when a
 * series it reads has come.
 *
 * @param {string|null} [show]  the name of the one to open it at
 */
let peaksWindow = null;
async function openPeaks(show = null) {
	let mod;
	try {
		mod = await import('./peaksdialog.js');
	} catch (e) {
		flash(`Could not open the peaks and totals: ${whyOf(e, String(e))}`, 'warn');
		return;
	}
	// What the model has, looked up once a drawing rather than once a name.
	let known = { rev: -1 };
	const model = () => {
		if (known.rev !== state.rev) known = { rev: state.rev, index: ed.blockIndex(state.raw), off: ed.leftOutOfRun(state.raw) };
		return known;
	};
	peaksWindow = mod.openPeaksDialog({
		show,
		project: () => state.raw,
		outputs: outputsNow,
		runLabels: () => (state.results?.outputs ?? []).filter((o) => o.kind === 'derived').map((o) => o.label),
		charted: () => state.selected.map((i) => shownRun()?.outputs[i])
			.filter((o) => o && o.kind !== 'derived' && o.timeDependent !== false)
			.map((o) => state.pickNames.get(o.label) ?? o.label),
		run: () => {
			const r = state.results;
			if (!r?.t?.length) return null;
			const at = labelIndex(r.outputs);
			const wanted = [];
			return {
				t: r.t,
				column: (label) => {
					const i = at.get(label);
					if (i === undefined) return undefined;
					if (r.columns[i] || r.local || r.outputs[i].constant != null) return column(r, i);
					// All that one drawing wants, in one question.
					if (!wanted.length) {
						queueMicrotask(() => ensureColumns(r, wanted).then(() => peaksWindow?.refresh(), () => {}));
					}
					wanted.push(i);
					return null;
				},
			};
		},
		problemWith: (label) => ed.seriesProblem(state.raw, label, model()),
		taken: (name) => model().index.has(name),
		// Older than the model in anything but this list, which says nothing
		// against what is read off its curves.
		stale: () => resultsAreStale()
			&& (resultChanges() ?? [{ numeric: true }]).some((c) => c.numeric && c.key !== 'derived'),
		onChange: (label) => modelChanged({ label }),
		onRun: () => runSimulation({ manual: true }),
		onStatus: flash,
		onClose: () => { peaksWindow = null; },
	});
}

/**
 * The limits and the measured data the results are set against
 * (./refsdialog.js), each compared with the run on screen. None of it is part
 * of a run, so an edit here leaves the results as current as they were and the
 * chart is drawn again.
 *
 * @param {string|null} [show]  the name of the one to open it at
 */
let refsWindow = null;
async function openReferences(show = null) {
	let mod;
	try {
		mod = await import('./refsdialog.js');
	} catch (e) {
		flash(`Could not open the limits and data: ${whyOf(e, String(e))}`, 'warn');
		return;
	}
	let known = { edits: -1 };
	const model = () => {
		if (known.edits !== modelEdits) known = { edits: modelEdits, index: ed.blockIndex(state.raw), off: ed.leftOutOfRun(state.raw) };
		return known;
	};
	refsWindow = mod.openReferencesDialog({
		show,
		project: () => state.raw,
		outputs: outputsNow,
		charted: () => state.selected.map((i) => shownRun()?.outputs[i]).filter((o) => o && o.timeDependent !== false)
			.map((o) => state.pickNames.get(o.label) ?? o.label),
		run: () => {
			const r = state.results;
			if (!r?.t?.length) return null;
			const wanted = [];
			return {
				t: r.t,
				outputs: r.outputs,
				column: (i) => {
					if (r.columns[i] || r.local || r.outputs[i].constant != null) return column(r, i);
					if (!wanted.length) queueMicrotask(() => ensureColumns(r, wanted).then(() => refsWindow?.refresh(), () => {}));
					wanted.push(i);
					return null;
				},
			};
		},
		// How many of the sample's realisations are over a limit at some time,
		// asked of whoever holds them and here when it answers.
		sample: (i, ref) => {
			const p = currentProb();
			if (!p) return null;
			const ks = seriesOf(p.outputs, ref);
			// A sample keeps the series it was asked to: some of a block's are
			// not the block.
			if (!ks.length || ks.length < seriesOf(state.results?.outputs, ref).length) return null;
			const entry = readingOf(p, 'scene-spread', {
				shapes: [{ id: 'limit', ks, volume: null }], which: 'ever', limit: Number(ref.value),
			}, `limit ${i}`);
			if (entry.pending) { entry.done.then(() => refsWindow?.refresh()); return null; }
			const got = entry.data?.values?.[0]?.[1];
			return got ? { over: got[0], of: got[1] } : null;
		},
		problemWith: (label) => ed.seriesProblem(state.raw, label, model()),
		limitable: (name) => ed.limitable(state.raw, name, model()),
		fit: (i) => openOptimise({ fit: i }),
		stale: () => resultsAreStale() && (resultChanges() ?? [{ numeric: true }]).some((c) => c.numeric),
		saveTimes: (times) => {
			ed.saveAtTimesToo(state.raw, times);
			if (!modelChanged({ label: 'Save results at the measured times' })) return;
			flash(`${times.length === 1 ? 'One more time is' : `${times.length.toLocaleString()} more times are`} saved by the next run.`, 'info');
		},
		onChange: (label) => {
			modelChanged({ layoutOnly: true, label });
			renderChartSettings();
			if (shownRun()) renderChart();
		},
		onStatus: flash,
		onClose: () => { refsWindow = null; },
	});
}

/**
 * Right-clicking the table.
 *
 * The export used to be a button in the tab bar, which is an odd place for it:
 * it acts on the table, so it belongs to the table. What it holds, as CSV, as
 * HDF5, or into the Data Browser; every other file is in Save….
 */
function tableMenu(ev) {
	ev.preventDefault();
	if (!shownRun()) return;
	const shown = state.selected.length;
	// As CSV it is the table as it stands, whichever that is; the other two hold
	// series over time, which are this model's own run's.
	const is = tableIs();
	const series = `${shown} series${is ? ' over time' : ''}`;
	// What the table holds, three ways, and nothing else: every other file --
	// every output, the realisations, the endpoints -- is in Save…, which says
	// what each one is.
	openMenu({
		x: ev.clientX,
		y: ev.clientY,
		title: 'table',
		items: [
			{
				label: 'Export table to CSV…',
				hint: is || `${shown} column${shown === 1 ? '' : 's'}`,
				disabled: !shown,
				onPick: () => (is ? downloadTableCSV(is) : downloadCSV(state.selected.slice(), '', { hidden: true })),
			},
			{
				label: 'Export table to HDF5…',
				hint: series,
				disabled: !shown || !state.results,
				title: 'A .h5 file: the times in /time, '
					+ 'the index lists in /IndexLists, and one dataset per series '
					+ 'under its block. The Data Browser at kvotab.se reads it.',
				onPick: () => downloadHDF5(state.selected.slice(), ''),
			},
			{
				label: 'Open in the Data Browser',
				hint: series,
				disabled: !shown || !state.results,
				title: 'Opens the Data Browser at kvotab.se and hands it these series '
					+ 'directly, without saving a file first.',
				onPick: () => {
					const handoff = openResultBrowser();
					if (handoff) downloadHDF5(state.selected.slice(), '', handoff);
				},
			},
			// The same choice the chart's menu has: the two draw the same runs.
			{ separator: true },
			besideItem(),
		],
	});
}

/**
 * Writes the model out, asking where it should go.
 *
 * The ellipsis on the button is a promise: **Save…** opens a chooser rather
 * than dropping a file into whatever folder the browser downloads into. A
 * model is somebody's work and belongs beside the rest of their project, and a
 * downloads folder with four `landscape.json` files in it, numbered, is not a
 * place anything can be found again.
 *
 * `showSaveFilePicker` is the real thing: the operating system's own save
 * dialog, a folder of the user's choosing, and a file overwritten in place
 * rather than duplicated. Firefox and Safari do not have it, and nothing in a
 * page can conjure one -- there the browser's own "ask where to save each
 * file" setting is the only lever, so the link-and-click download stands in
 * and the notice says where the file went, which is the one thing the user
 * cannot see for themselves.
 */
/**
 * The model as bytes, in whichever form the name asks for.
 *
 * A model is repetitive text and compresses well -- `biosphere.json` to a fifth
 * of itself, a large assessment from 36 MB to 16 -- and the file is often on its
 * way somewhere: into a repository, attached to a mail, onto a memory stick. So
 * the format follows the extension the file ends up with, which is a thing the
 * person saving already has to choose and does not have to be asked about
 * twice.
 *
 * `.zip` is the default of the two compressed forms because it is what
 * double-clicks open on every desktop. `.json.gz` is there because it is what a
 * command line makes, and a project kept under version control is more likely
 * to be that.
 *
 * Falls back to plain text rather than failing: a browser too old to compress
 * still saves the model, which is what matters.
 *
 * @returns {Promise<{name: string, body: string|Uint8Array, type: string}>}
 */
/**
 * What a ZIP of the model holds before anything else: the model, first and at
 * the root -- where a reader that knows nothing about results looks for it,
 * which is what keeps a results file an ordinary model file as well -- and the
 * data file it keeps its lists of values in, where it carries one, named as the
 * model names it, so that the archive opens as it is wherever it goes (see
 * ../domain/datalinks.js). Save -> Model with results writes the run after these.
 */
function modelEntries(model, dataFile = state.dataFile) {
	const carried = linksOf(model).length && dataFileFits(dataFile, model) ? dataFile : null;
	const zipped = JSON.stringify(carried ? { ...model, data_file: { ...model.data_file, path: carried.name } } : model, null, 2);
	return [
		{ name: `${slug(model?.name)}.json`, bytes: new TextEncoder().encode(zipped) },
		...(carried ? [{ name: carried.name, bytes: carried.bytes }] : []),
	];
}

export async function modelFileFor(name, model = state.raw, { extra = null, prepared = null, dataFile = state.dataFile } = {}) {
	const text = JSON.stringify(model, null, 2);
	const lower = name.toLowerCase();

	// An Ecolego project: the model written in another tool's terms, with a
	// report of what those terms have no place for. See ../io/ecoexport.js.
	if (lower.endsWith('.eco')) {
		if (extra?.length) {
			throw new Error(`A run cannot be saved inside an .eco project, and '${name}' is one.`);
		}
		// The export the Save dialog showed the report of, where there is one:
		// the same model, so the same file, and not worked out twice.
		const { exportEco } = await import('../io/ecoexport.js');
		const { bytes, report } = await (prepared ?? exportEco(engineRaw(model, dataFile)));
		return { name, body: bytes, type: 'application/zip', report };
	}

	if (lower.endsWith('.zip')) {
		const { zip } = await import('../io/zip.js');
		const bytes = await zip([...modelEntries(model, dataFile), ...(extra ?? [])]);
		return { name, body: bytes, type: 'application/zip' };
	}
	// Only a ZIP can hold two things. Asked for a run inside a `.json` or a
	// `.json.gz`, this writes the model and says nothing -- which would be a
	// file quietly missing what it was saved for, so the caller is stopped
	// before it gets here rather than surprised afterwards.
	if (extra?.length) {
		throw new Error(`A run can only be saved inside a .zip, and '${name}' is not one.`);
	}
	if (lower.endsWith('.gz')) {
		const { gzip } = await import('../io/gzip.js');
		const bytes = await gzip(new TextEncoder().encode(text));
		if (bytes) return { name, body: bytes, type: 'application/gzip' };
		// No compression to be had here. Saved as what it is rather than under
		// a name that promises something the bytes are not.
		return { name: name.replace(/\.gz$/i, ''), body: text, type: 'application/json' };
	}
	return { name, body: text, type: 'application/json' };
}

/**
 * How much smaller it came out, for the notice.
 *
 * A file with a run in it is not smaller than the model and saying so would be
 * nonsense, so that one is measured against itself: what it holds, and how big
 * it is.
 */
function savedSize(body, text, extra = null, sample = null) {
	if (typeof body === 'string') return '';
	const kB = Math.round(body.length / 1024).toLocaleString();
	if (extra?.length) {
		const raw = extra.reduce((n, e) => n + e.bytes.length, 0);
		const also = sample ? `, and ${sample.iterations.toLocaleString()} realisations` : '';
		return ` — ${kB} kB, model and results${also}, from `
			+ `${Math.round(raw / 1024).toLocaleString()} kB of numbers`;
	}
	const from = new TextEncoder().encode(text).length;
	const smaller = 100 - (100 * body.length) / from;
	// A ZIP that carries the model's data file holds more than the JSON does,
	// and "smaller" would be a negative number.
	if (!(smaller > 0)) return ` — ${kB} kB`;
	return ` — ${kB} kB, ${smaller.toFixed(0)}% smaller than the JSON`;
}

/**
 * What a save writes: the model as it is when the save is asked for, with its data
 * file and its run.
 *
 * Fetching the run, asking where the file is to go and writing it take a while, and by
 * then the model may have been edited or run again, or another have been opened in its
 * place: a file that took long to read, that is, or one dropped on the page. What goes
 * into the file is what was asked to be saved, and the model on screen is said to be in
 * that file only where it is still that one (`still`). Taken as it was at the end, the
 * file of one model had another written over it, and was the other's file from then on.
 */
function takeForSaving() {
	return {
		still: whileOpen(),
		raw: structuredClone(state.raw),
		// Its text as of the last edit, which is what *unsaved* is told by: an edit
		// made while the file is written is still to be saved.
		text: undoStack.cur,
		dataFile: state.dataFile,
		results: state.results,
		log: state.results ? runLogFor() : '',
		title: modelTitle(state.raw, modelSource),
		unapplied: typedNote(),
		opened: state.opened,
	};
}

async function saveFile(as = 'json', { prepared = null, sample = false, what = takeForSaving() } = {}) {
	const base = slug(what.raw.name);
	const name = as === 'zip' ? `${base}.zip`
		: as === 'gz' ? `${base}.json.gz`
			: as === 'data' ? `${base}-results.zip`
				: as === 'eco' ? `${base}.eco`
					: `${base}.json`;
	const text = JSON.stringify(what.raw, null, 2);

	// The run itself, fetched before the dialog opens: it is a round trip to
	// the worker and it can be refused -- no run, a stopped worker -- and
	// finding that out *after* somebody has chosen a folder would be a save
	// that asked and then failed.
	let extra = null;
	let withSample = null;
	// The file serve.py put together where an engine holds the run, waiting to be written: see `saveOnEngine`.
	let onEngine = null;
	if (as === 'data') {
		// The model in the archive has to be the model the run was made from,
		// or the file is a pair of things that do not go together -- a chart of
		// one model's numbers under another's labels, which is the failure
		// ../io/dataset.js exists to prevent and which the layout signature
		// cannot catch when only a rate has changed. That goes for a run at
		// another value, and for one realisation, as for a model edited since.
		const why = notItsOwnRun();
		if (why) {
			showError({
				name: 'Save with results',
				message: `${why[0].toUpperCase()}${why.slice(1)}, so the results in the `
					+ 'file would not be the results of the model in it.',
				hint: 'Press Run and save again, or use Save… for the model on its own.',
			});
			return;
		}
		try {
			// And the probabilistic run beside it, where it was asked for --
			// and is still the run of this model, which an edit since the
			// dialog was open would have ended.
			let sampleParts = [];
			// The engine holding the sample, where serve.py takes its series from there.
			let sampleHeld = null;
			const prob = sample ? currentProb() : null;
			// A run an engine holds is put together where it is held, and a sample an
			// engine holds with it by a server that says it takes one (`saves`): one
			// from before would take a save naming a sample for one without it.
			const there = !!(what.results?.engineRun && engines.token);
			if (sample) {
				const facts = sampleSaveFacts(prob);
				if (!facts?.ok) {
					throw new Error(facts?.why ?? 'The probabilistic run is no longer the run of this model.');
				}
				({ parts: sampleParts, engine: sampleHeld } = await requestSampleEntries(prob,
					{ series: !(there && engines.info?.saves?.includes('sample')) }));
				withSample = facts;
			}
			// A server from before this, and a run here, are written here -- the
			// sample's series with it, fetched now where serve.py was to take them.
			onEngine = there ? await saveOnEngine(base, name, what, sampleParts, sampleHeld) : null;
			if (!onEngine) {
				if (sampleHeld) ({ parts: sampleParts } = await requestSampleEntries(prob));
				extra = [...await requestDataset(`${base}.json`, what), ...sampleParts];
			}
		} catch (e) {
			showError({
				...errorParts(e, 'Save with results'),
				hint: what.still() ? 'Save… still writes the model on its own.'
					: `It was to hold “${what.title}”, which was open when it was saved: that is under Put aside in the list at the top.`,
			});
			return;
		}
	}
	if (typeof window.showSaveFilePicker === 'function') {
		let handle = null;
		try {
			handle = await showSavePicker({
				suggestedName: name,
				// All three, with the one that was asked for first: the dialog
				// picks the format from the type that is selected, so the
				// order is the default and the rest are one menu away without
				// coming back here.
				types: saveTypes(as),
			});
		} catch (e) {
			// Cancelling is an answer, not a failure: nothing is saved and
			// nothing is said. Anything else -- the API refused, the page is
			// somewhere it may not ask -- falls through to the download, since
			// the point of pressing Save is to end up with a file.
			if (e?.name === 'AbortError') {
				if (onEngine) dropSavedOnEngine(onEngine);
				return;
			}
			handle = null;
		}
		if (handle) {
			try {
				if (onEngine) {
					await writeSavedOnEngine(onEngine, handle);
					wasSaved(what, onEngine.written);
					flash(`Saved ${handle.name}${savedOnEngineSize(onEngine, withSample)}.${savedNote(handle.name, what)}`, 'info');
					return;
				}
				// By the name it ended up with, not the one that was offered:
				// the dialog lets the format be changed, and typing `.zip`
				// should produce a ZIP whichever entry was highlighted.
				const written = modelToWrite(handle.name, what.raw);
				const file = await modelFileFor(handle.name, written, { extra, prepared, dataFile: what.dataFile });
				const to = await handle.createWritable();
				await to.write(file.body);
				await to.close();
				// An export is somebody else's file about this model, and what
				// it could not hold is the first thing worth reading about it.
				if (file.report) {
					exportedFile(file, handle.name);
					return;
				}
				// The file this model is now in. Saving with the results is a
				// different file about the same model -- an archive, not the
				// model -- so it is not the one Save writes to next time.
				wasSaved(what, written, as === 'data' ? null : { handle, name: handle.name });
				flash(`Saved ${handle.name}${savedSize(file.body, text, extra, withSample)}.${savedNote(handle.name, what)}`, 'info');
			} catch (e) {
				showError({
					name: 'Save', message: `Could not write ${handle.name}: ${e.message}`,
					hint: what.still() || becameOf(what.opened)?.open ? 'The folder may be read-only, or permission may have been '
						+ 'withdrawn. Try Save… again and pick another place.'
						: `It was to hold “${what.title}”, which was open when it was saved: that is under Put aside in the list at the top.`,
				});
			}
			return;
		}
	}
	if (onEngine) {
		downloadSavedOnEngine(onEngine, name);
		wasSaved(what, onEngine.written);
		flash(`Saved ${name}${savedOnEngineSize(onEngine, withSample)} to wherever this browser puts downloads — it has `
			+ `no "save as" dialog for a page to open.${savedNote(name, what)}`, 'info');
		return;
	}
	const written = modelToWrite(name, what.raw);
	const file = await modelFileFor(name, written, { extra, prepared, dataFile: what.dataFile });
	download(file.name, file.body, file.type);
	if (file.report) {
		exportedFile(file, file.name);
		return;
	}
	// Downloaded rather than written: there is no file to write to again, but
	// the model *has* been written out, and saying otherwise would leave the
	// button claiming unsaved work on a browser that simply has no picker.
	wasSaved(what, written, as === 'data' ? null : { handle: null, name: file.name });
	flash(`Saved ${file.name}${savedSize(file.body, text, extra, withSample)} to wherever this `
		+ `browser puts downloads — it has no "save as" dialog for a page to open.${savedNote(file.name, what)}`,
	'info');
}

/**
 * A save has been written: the time it was saved is the model's now, and -- unless the
 * file is only about the model, as one with its results is -- `file` is the one it is in
 * (`noteSaved`). Neither where another model has been opened since: that one is in
 * another file, or in none, and what was saved is a file to come back to.
 */
function wasSaved(what, written, file = null) {
	if (what.still()) {
		adoptStamps(written);
		if (file) noteSaved(file.handle, what.text, file.name);
		return;
	}
	if (file?.handle) recent.note({ handle: file.handle, name: file.name, title: what.title });
	savedPutAside(what, written, file);
}

/**
 * What has become of a model of this page that was opened as `opened` and has been
 * replaced since: the entry under *Put aside* it is, `{ id, open: false }`, or, `open`,
 * the model on screen again. Null where it was not worth putting aside.
 */
function becameOf(opened) {
	let became = asideIds.get(opened);
	while (became?.again && became.again !== state.opened) became = asideIds.get(became.again);
	return became ? { id: became.id, open: !!became.again } : null;
}

/**
 * The same of a model that was put aside while its file was being written: it
 * comes back as what it is, a model that is in that file -- unless something was
 * changed between the save and its being put aside. Or it is back already, as the
 * one on screen.
 */
async function savedPutAside(what, written, file) {
	// The times it was saved are no change of it: of two saves the first one's are in it.
	const was = ed.editedText(what.raw);
	const saidOnScreen = () => {
		if (!becameOf(what.opened)?.open) return false;
		const same = ed.editedText(state.raw) === was;
		adoptStamps(written);
		if (file) noteSaved(file.handle, same ? undoStack.cur : what.text, file.name);
		return true;
	};
	if (saidOnScreen()) return;
	const stamp = file?.handle ? await stampNow(file.handle) ?? NOT_KNOWN : null;
	if (saidOnScreen()) return;
	asideStore.change(becameOf(what.opened)?.id, (entry) => {
		const same = ed.editedText(JSON.parse(entry.text)) === was;
		return {
			text: JSON.stringify(ed.keepStamps(JSON.parse(entry.text), written)),
			...(file ? { unsaved: !same, label: file.name ?? entry.label, handle: file.handle, stamp } : {}),
		};
	});
}

/**
 * Save -> Model with results of a run an engine holds, put together by serve.py
 * where the run is held: the model and the data file it carries from here, the
 * page's account of the run -- when it was saved, how long the run took as this
 * page tells it, the run log -- and a sample's entries where it is saved too,
 * with the run's own entries copied from the engine's archive as they lie in
 * it, and a sample's series from the engine's archive of the sample where an
 * engine holds that too (`sample`, its id; its entry here has no bytes). The
 * file then waits there for the page to write as it comes
 * (`writeSavedOnEngine`), none of it held in this tab: on an assessment, a
 * gigabyte not brought over and written out again. `name` is the file's, as
 * the dialog and a download suggest it: a download takes the server's name for
 * it over its own. `{ticket, bytes, raw, written}`, or null from a server from
 * before this, and the run is brought over and written here.
 */
async function saveOnEngine(base, name, what, after = [], sample = null) {
	const r = what.results;
	const written = modelToWrite(name, what.raw);
	const meta = {
		model: `${base}.json`, name: what.raw.name ?? '', stamp: new Date().toISOString(),
		timing: r.timing ?? null, log: what.log.split('\n'),
	};
	const res = await engineFetch(`/engine/runs/${r.engineRun}/save`, engines.token, {
		method: 'POST',
		headers: { 'Content-Type': 'application/octet-stream' },
		large: true,
		body: frameSave({ file: name, meta, sample }, modelEntries(written, what.dataFile), after),
	});
	const said = await res.json().catch(() => ({}));
	if (!res.ok) {
		// A server from before this has no way to ask for it.
		if (res.status === 404 && said.error === 'there is no such job') return null;
		throw new Error(said.error ?? `The server answered ${res.status}.`);
	}
	return { ...said, written };
}

/**
 * A save asked of serve.py (`save_request`): the header's length (four bytes,
 * little-endian), the header as JSON -- the file's name, what the page writes of
 * the run, and each entry's name and size -- and each entry's bytes after it:
 * the page's own before the run's (the model, the data file it carries) and
 * after them (a sample's). An entry with no bytes is the sample's series, which
 * serve.py takes from the engine holding the sample (`sample`, its id): the
 * header says what they come to (`fromSample`), and none of them is here. A
 * Blob of the parts, so that nothing is copied to make it.
 */
export function frameSave({ file, meta, sample = null }, before, after = []) {
	const entries = [...before.map((e) => ({ ...e, after: false })), ...after.map((e) => ({ ...e, after: true }))];
	const header = new TextEncoder().encode(JSON.stringify({
		file, meta, ...(sample ? { sample } : {}),
		entries: entries.map((e) => (e.bytes ? { name: e.name, size: e.bytes.byteLength, after: e.after }
			: { name: e.name, size: 0, after: e.after, fromSample: e.size })),
	}));
	const length = new Uint8Array(4);
	new DataView(length.buffer).setUint32(0, header.length, true);
	return new Blob([length, header, ...entries.filter((e) => e.bytes).map((e) => e.bytes)]);
}

/** The file serve.py put together, written into the one chosen as it comes, and let go of there. */
async function writeSavedOnEngine({ ticket }, handle) {
	if (!/\.zip$/i.test(handle.name)) {
		dropSavedOnEngine({ ticket });
		throw new Error(`A run can only be saved inside a .zip, and '${handle.name}' is not one.`);
	}
	const res = await engineFetch(`/engine/saves/${ticket}`, engines.token);
	if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error ?? `The server answered ${res.status}.`);
	await res.body.pipeTo(await handle.createWritable());
}

/** The file serve.py put together, downloaded as it comes by a browser with no "save as" dialog for a page. */
function downloadSavedOnEngine({ ticket }, name) {
	const a = el('a', { href: `/engine/saves/${ticket}`, download: name });
	document.body.append(a);
	a.click();
	a.remove();
}

/** The file serve.py put together and nobody wants after all: let go of there. */
function dropSavedOnEngine({ ticket }) {
	engineFetch(`/engine/saves/${ticket}/forget`, engines.token, { method: 'POST', keepalive: true }).catch(() => {});
}

/** How large the file serve.py put together is, and what of, as `savedSize` says it of one written here. */
function savedOnEngineSize({ bytes, raw }, sample = null) {
	const also = sample ? `, and ${sample.iterations.toLocaleString()} realisations` : '';
	return ` — ${Math.round(bytes / 1024).toLocaleString()} kB, model and results${also}, from `
		+ `${Math.round(raw / 1024).toLocaleString()} kB of numbers`;
}

/**
 * What Save does once the model has a file: writes to it, and says so quietly.
 *
 * The ellipsis on the button is a promise that it will ask. Once it has been
 * asked and answered there is nothing left to ask, and asking again -- every
 * time, for the rest of the session -- is the thing that made saving feel like
 * exporting. So the label loses its ellipsis with the first answer, and this
 * writes straight through.
 *
 * A handle can stop working between one save and the next: the folder goes
 * away, permission is withdrawn, the file is deleted underneath. That is not
 * an error to report, it is a reason to ask again -- so it falls back to the
 * chooser, which is what the reader would have done next anyway.
 */
/**
 * What a save says of a model that keeps its lists of values in a data file:
 * where the lists went, since only a ZIP can carry the file. Empty for a model
 * that keeps none.
 */
function dataFileNote(name, { raw, dataFile }) {
	if (!linksOf(raw).length) return '';
	let named = 'its data file';
	try { named = dataFileName(dataFileOf(raw)?.path ?? '') || named; } catch { /* as above */ }
	if (/\.eco$/i.test(name)) return '';
	if (/\.zip$/i.test(name)) {
		return dataFileFits(dataFile, raw)
			? ` Its data file, ${dataFile.name}, is in the archive.`
			: ` Its lists of values are in ${named}, which is not open here, so the archive is without it.`;
	}
	return ` Its lists of values stay in ${named}: keep that file beside it.`;
}

/** What a save says beside the file's name: what of the model is not in it, and which model it was where that is not to be seen. */
const savedNote = (name, what) => (what.still() ? '' : ` It holds “${what.title}”, which was open when it was saved.`)
	+ dataFileNote(name, what) + what.unapplied;

/** Whether it is being asked if a file is to be replaced, and how many times it has been. ⌘S again is no answer to that, and no second question. */
let askingToReplace = false;
let askedToReplace = 0;

async function saveToFile() {
	if (askingToReplace) return;
	const asked = askedToReplace;
	const handle = state.fileHandle;
	const what = takeForSaving();
	if (!handle) { await saveFile('json', { what }); return; }
	const read = state.fileStamp;
	const turn = turnAt(handle);
	try {
		await mayWrite(handle);
		// Not over what another window or program has written there meanwhile,
		// unasked: nothing here could bring that back. What this window wrote last
		// may have been written since this save was asked for.
		const there = await stampNow(handle);
		if (movedOn(what.still() ? state.fileStamp : read, there)) {
			// Asked meanwhile, for a save before this one: what was answered then is about this one too.
			if (askingToReplace || asked !== askedToReplace) return;
			askingToReplace = true;
			askedToReplace += 1;
			const known = Number.isFinite((what.still() ? state.fileStamp : read)?.size);
			const go = await askYes({
				title: known ? `${handle.name} has changed since this model was last read from it or saved there`
					: `What is in ${handle.name} may not be this model`,
				says: [known ? 'Something else has been written there: by another window or program, or as another model '
					+ 'from this one. Saving now puts the model on screen in its place, and what was written there is gone.'
					: 'It is not known whether another window or program has written to it since the model was last '
					+ 'saved there. Saving now puts the model on screen in its place, whatever it holds.',
				'To keep both, cancel this and save under another name: \u21e7\u2318S.'],
				ok: 'Replace it',
			}).finally(() => { askingToReplace = false; });
			if (!go) { flash(`${handle.name} was left as it is.`, 'info'); return; }
		}
		const written = modelToWrite(handle.name, what.raw);
		const file = await modelFileFor(handle.name, written, { dataFile: what.dataFile });
		// *Save as* waits for nobody: it is the way out where a disk does not answer.
		await turn.before();
		const to = await handle.createWritable();
		await to.write(file.body);
		await to.close();
		wasSaved(what, written, { handle, name: handle.name });
		flash(`Saved ${handle.name}.${savedNote(handle.name, what)}`, 'info');
	} catch (e) {
		// Where to put it instead is a question that the next save need not wait for.
		turn.over();
		if (e?.name === 'AbortError') return;
		if (what.still()) {
			state.fileHandle = null;
			state.fileStamp = null;
			renderSaveButton();
		}
		flash(`${handle.name} could not be written to (${e.name ?? 'error'}) — `
			+ 'choose where to put it.', 'warn');
		await saveFile('json', { what });
	} finally {
		turn.over();
	}
}

/**
 * The model as a file of it is written: a copy stamped with the time it was
 * saved (see `stampSaved`), or, for an export, the model as it is -- an
 * Ecolego project is another tool's file about this model, not a save of it.
 */
function modelToWrite(name, raw) {
	return /\.eco$/i.test(name) ? raw : ed.stampSaved({ ...raw }, new Date());
}

/**
 * The stamps a file was written with, now the model's own -- once it has
 * actually been written, so a save that failed half-way does not claim one.
 */
function adoptStamps(written) {
	ed.keepStamps(state.raw, written);
	$('.model-dates')?.replaceWith(modelDatesLine(state.raw));
	// The JSON tab's text has them too, and at once where it is in front: an
	// edit applied to a text without them would take them from the model again.
	modelEdits += 1;
	if (state.tab === 'model') renderModelEditor();
}

/**
 * Records that the model is in a file, and redraws the button.
 *
 * `was` is the model's text as it went into the file, which an edit made while
 * the file was being written is not in. `name` is the file's where there is no
 * handle to it: a download.
 */
function noteSaved(handle, was, name = handle?.name) {
	state.fileHandle = handle;
	state.fileStamp = null;
	state.savedText = was;
	// The model is that file's from here on, whatever it was opened as. One
	// from a link is in the address too, until it is edited (`leaveLinkAddress`).
	if (name) noteModelSource({ label: name, ...(modelSource?.link ? { link: true } : {}) });
	renderSaveButton();
	draftKeeper.note();
	if (!handle) return;
	noteRecent(handle);
	stampNow(handle).then((stamp) => {
		if (state.fileHandle !== handle) return;
		state.fileStamp = stamp;
		draftKeeper.note();
	});
}

/**
 * The Save button says two things: whether it will ask, and whether there is
 * anything to write.
 *
 * Both were missing. Every press opened the chooser however many times it had
 * been answered, and nothing anywhere said whether the model in front of you
 * had been written out since the last edit -- which is the one question a Save
 * button exists to answer.
 */
function renderSaveButton() {
	const b = $('#save');
	if (!b) return;
	const named = !!state.fileHandle;
	const unsaved = isUnsaved();
	b.textContent = named ? 'Save' : 'Save\u2026';
	b.classList.toggle('is-unsaved', unsaved);
	b.title = named
		? (unsaved
			? `Write this model back to ${state.fileHandle.name} (\u2318S). `
				+ 'It has changed since it was last written.'
			: `Nothing has changed here since ${state.fileHandle.name} was last read or written.`)
		: 'Save this model as JSON — asks where to put it (\u2318S)';
}

/** The formats the save dialog offers, the one that was asked for first. */
function saveTypes(as) {
	const all = {
		json: { description: 'Kompartment model (JSON)', accept: { 'application/json': ['.json'] } },
		zip: { description: 'Kompartment model, compressed (ZIP)', accept: { 'application/zip': ['.zip'] } },
		gz: { description: 'Kompartment model, compressed (gzip)', accept: { 'application/gzip': ['.json.gz'] } },
	};
	// A run only fits in a ZIP, so that is the only thing offered for one: a
	// dialog that let somebody pick `.json` there would write a model and
	// silently drop what they pressed the button for.
	if (as === 'data') {
		return [{
			description: 'Kompartment model and results (ZIP)',
			accept: { 'application/zip': ['.zip'] },
		}];
	}
	// An export is offered on its own for the same reason: picking `.json` in
	// a dialog opened to export would write a model file, not an export.
	if (as === 'eco') {
		return [{ description: 'Ecolego project (.eco)', accept: { 'application/zip': ['.eco'] } }];
	}
	const order = as === 'zip' ? ['zip', 'json', 'gz']
		: as === 'gz' ? ['gz', 'json', 'zip']
			: ['json', 'zip', 'gz'];
	return order.map((k) => all[k]);
}

// `.eas` alongside `.eco`: an assessment file is the same archive with the
// results of a run in it -- model.xml, views.xml and simulation.xml at the
// root, plus a `simulation/` folder of `.dta` result files this tool has no
// use for. The model in it reads exactly the same way.
const OPEN_ENDS = ['.json', '.zip', '.gz', '.eco', '.eas', '.xml'];
const OPEN_ACCEPT = `${OPEN_ENDS.join()},application/json,application/zip`;

/** A data file: the parameters and lookup tables Save → Data writes, as Excel or HDF5. */
const DATA_FILE = /\.(xlsx|h5|hdf5|he5)$/i;
/** The kind of data file a model keeps its lists of values in. */
const HDF5_FILE = /\.(h5|hdf5|he5)$/i;

/**
 * What Import… takes: a model file, as Open… does, and a data file as well,
 * whose rows `chooseImport` offers to write into the model that is open.
 * Open… has no use for one -- a data file has no model in it -- so the two
 * lists differ by exactly that.
 */
const IMPORT_ACCEPT = `${OPEN_ACCEPT},.xlsx,.h5,.hdf5,.he5`;

async function openFile() {
	let opening;
	const chosen = await chooseFile({ what: 'Models', ends: OPEN_ENDS, onChosen: () => { opening = beginOpening(); } });
	if (chosen) openModelFile(chosen.file, { handle: chosen.handle, opening });
	else if (chosen === undefined) pickFile((f) => openModelFile(f));
}

/**
 * The file picker, shared by Open… and Import…: `accept` is Open…'s list
 * unless Import… asks for its own, which adds the data files.
 *
 * In the document rather than loose: a detached `<input type=file>` opens the
 * chooser in every browser this runs in, but it is not a node anything else
 * can see -- which makes the one gesture in the application that reaches
 * outside it the one gesture that cannot be driven from a test. Hidden, and
 * taken out again once the file is in hand.
 */
function pickFile(then, accept = OPEN_ACCEPT) {
	const input = el('input', {
		type: 'file', accept, id: 'file-picker', hidden: true,
	});
	input.addEventListener('change', () => {
		const f = input.files?.[0];
		input.remove();
		if (f) then(f);
	});
	document.body.append(input);
	input.click();
}

/**
 * Reads a model file without opening it.
 *
 * The half of `openModelFile` that turns bytes into a model, so that importing
 * blocks out of a file accepts exactly what opening one does -- including the
 * .eco and .eas archives, which are the files this is actually for. With
 * `directory` (`engineDirectory`), a results file whose run goes to an engine:
 * read but for the run, and its dataset what the file says of it
 * (`readDatasetAccount`), with the file.
 *
 * @returns {Promise<{project: object, report: object|null}>}
 */
/** Where a saved run lives inside a model archive. See ../io/dataset.js. */
const DATASET_DIR = 'results/';

/**
 * A model out of a file's text. One that is not JSON, or is not a model, is
 * refused with where in it the trouble is, before anything is made of it: see
 * ../domain/modelshape.js.
 */
function modelFromText(text, name) {
	let parsed;
	try {
		parsed = JSON.parse(text);
	} catch (e) {
		const where = jsonErrorAt(text);
		throw new ModelShapeError(`${name} is not JSON a browser can read: `
			+ `${where ? `line ${lineColumn(text, where.at).line}, ${where.reason}` : e.message}.`);
	}
	return checkShape(parsed, name);
}

/**
 * The data file an archive carries for the model in it: the entry of the name
 * the model gives its data file, or the one HDF5 file outside `results/`.
 * Null for a model that keeps no lists in one, or an archive without it.
 */
function dataEntryOf(project, entries) {
	if (!linksOf(project).length) return null;
	let want = null;
	try { want = dataFileName(dataFileOf(project)?.path ?? ''); } catch { want = null; }
	const names = [...entries.keys()].filter((n) => !n.startsWith(DATASET_DIR) && HDF5_FILE.test(n));
	const name = names.find((n) => n === want || dataFileName(n) === want) ?? (names.length === 1 ? names[0] : null);
	return name ? { name, bytes: entries.get(name) } : null;
}

/**
 * The directory of a results file whose run goes to the engine chosen beside
 * Run rather than into this tab -- that engine opens it where the file lies,
 * where serve.py says it does (`opens` in /engine/info) -- read from the end of
 * the file, so that only the model and what says what the run is are read
 * here. On an assessment the run is a gigabyte, all of which was read here.
 * Null for any other file, or with no such engine -- and, for a run opened
 * beside this one (`beside`), where serve.py does not say it holds one so.
 */
async function engineDirectory(file, { beside = false } = {}) {
	if (!engineFor() || !engines.info?.opens?.includes(beside ? 'beside' : 'run')) return null;
	const head = new Uint8Array(await file.slice(0, 4).arrayBuffer());
	if (!(head[0] === 0x50 && head[1] === 0x4b && head[2] === 0x03 && head[3] === 0x04)) return null;
	const { zipDirectory } = await import('../io/zip.js');
	const directory = await zipDirectory(file);
	return directory?.has(DATASET_META) ? directory : null;
}

/**
 * A results file handed to serve.py for the engine chosen beside Run to open
 * (`engineDirectory`), begun as soon as the file is known to be one, so that
 * it travels while the model in it is read and set up -- on an assessment a
 * gigabyte, two seconds of the open: the id serve.py keeps it under, or null
 * where it took none, and the worker hands it over itself.
 */
function handOver(file) {
	const engine = engineFor();
	if (!engine) return Promise.resolve(null);
	return engineFetch(`/engine/files?client=${encodeURIComponent(engine.client)}`, engine.token, {
		method: 'POST', headers: { 'Content-Type': 'application/zip' }, large: true, body: file,
	}).then(async (res) => (res.ok ? (await res.json()).file ?? null : null)).catch(() => null);
}

/** A file handed over and then not opened on an engine, let go of there. */
function letGoOfHanded(handing) {
	handing?.then((id) => {
		if (!id || !engines.token) return;
		engineFetch(`/engine/files/${id}/forget`, engines.token, { method: 'POST' }).catch(() => {});
	});
}

export async function readModelFile(file, { onStage = null, directory = null } = {}) {
	const lower = file.name.toLowerCase();
	// The name goes in because the file knows things the model does not: every
	// Ecolego project in the corpus calls itself `model`, and the file's own
	// name is the one anybody uses for it. See `describeModel`.
	if (lower.endsWith('.eco') || lower.endsWith('.eas')) {
		const { importEcoFile } = await import('../io/eco.js');
		return importEcoFile(await file.arrayBuffer(), { fileName: file.name, onStage });
	}

	// What it *is*, from its first four bytes, rather than what it is called.
	//
	// A compressed model can arrive under any of several names -- `.zip`,
	// `.json.zip`, `.json.gz`, or a `.json` that somebody compressed and did
	// not rename -- and the extension is the least reliable thing about a file
	// somebody has been keeping in a repository or mailing about. Four bytes
	// settle it, and reading four bytes of a 35 MB file costs nothing.
	const head = new Uint8Array(await file.slice(0, 4).arrayBuffer());
	const isZip = head[0] === 0x50 && head[1] === 0x4b && head[2] === 0x03 && head[3] === 0x04;
	const isGz = head[0] === 0x1f && head[1] === 0x8b;

	if (isZip) {
		const { unzip, unzipFile, entryText } = await import('../io/zip.js');
		// A data file in the archive is numbers, as a run's results are, and
		// may be large: outside the allowance a model's text is held to.
		const large = (n) => HDF5_FILE.test(n);
		// A results file whose run goes to an engine (`directory`, from
		// `engineDirectory`): the model and what says what the run is, read
		// from where they lie in the file -- not the run, which the engine
		// reads there.
		const entries = directory
			? await unzipFile(file, directory, { want: readHere, large })
			: await unzip(await file.arrayBuffer(), { large });
		// An Ecolego project is a ZIP too, and it is the one with a model.xml
		// in it -- so an archive is asked what it holds rather than what it is
		// called. `.eco` above is the fast path, not the only one.
		if ([...entries.keys()].some((n) => /(^|\/)model\.xml$/i.test(n))) {
			const { importEcoFile } = await import('../io/eco.js');
			return importEcoFile(await file.arrayBuffer(), { fileName: file.name, onStage });
		}
		// The model is at the root; a run, if the archive carries one, is under
		// `results/`. Both are looked for, and a `results/` entry that will not
		// read costs the model nothing -- see ../io/dataset.js.
		const jsonName = [...entries.keys()]
			.filter((n) => !n.startsWith(DATASET_DIR))
			.find((n) => /\.json$/i.test(n));
		if (!jsonName) {
			throw new Error(`'${file.name}' is a ZIP archive with no model in it — `
				+ `no .json file and no model.xml. It holds ${[...entries.keys()]
					.slice(0, 4).join(', ')}.`);
		}
		if (onStage) await onStage('json');
		const project = modelFromText(entryText(entries.get(jsonName)), jsonName);
		// The model's data file, where it keeps its lists in one and the archive
		// carries it, as Save writes one.
		const dataEntry = dataEntryOf(project, entries);
		const { isDataset, readDataset, readDatasetAccount } = await import('../io/dataset.js');
		if (!isDataset(entries)) return { project, report: null, dataEntry };
		try {
			return {
				project, report: null, dataEntry,
				dataset: directory ? readDatasetAccount(entries, file) : readDataset(entries),
			};
		} catch (e) {
			// The model is the thing somebody opened. A run that will not read
			// is reported and dropped, not allowed to take the file with it.
			return { project, report: null, datasetProblem: e.message, dataEntry };
		}
	}

	if (isGz) {
		const { gunzip } = await import('../io/gzip.js');
		const text = new TextDecoder('utf-8')
			.decode(await gunzip(new Uint8Array(await file.arrayBuffer())));
		// Whatever was compressed: a project, or a bare model.xml somebody
		// gzipped.
		if (text.trimStart().startsWith('<')) {
			const { importModelXMLStepwise } = await import('../io/eco.js');
			return importModelXMLStepwise(text, { fileName: file.name }, onStage);
		}
		if (onStage) await onStage('json');
		return { project: modelFromText(text, file.name), report: null, bare: true };
	}

	if (lower.endsWith('.xml')) {
		const { importModelXMLStepwise } = await import('../io/eco.js');
		return importModelXMLStepwise(await file.text(), { fileName: file.name }, onStage);
	}
	if (lower.endsWith('.json') || file.type === 'application/json') {
		const text = await file.text();
		if (onStage) await onStage('json');
		return { project: modelFromText(text, file.name), report: null, bare: true };
	}
	// Named rather than guessed: reading an unknown file as JSON gives a parse
	// error that says nothing about what went wrong.
	throw new Error(`'${file.name}' is not a model file. Choose a .json project `
		+ '(compressed as .zip or .json.gz if you like), an Ecolego .eco project '
		+ 'or .eas assessment, or a bare model.xml.');
}

/**
 * Brings blocks out of another model file into this one.
 *
 * The file is read but never opened: what is on screen stays on screen, and
 * the dialog decides what crosses over. See ../domain/import.js for what has
 * to be decided and why.
 */
async function importFromFile(file) {
	try {
		const { project, report, dataEntry } = await readModelFile(file);
		// Blocks brought in from a model that keeps its lists in a data file
		// bring them as numbers: this model's data file is another file. From
		// the archive the model is in, where it carries it; refused otherwise.
		if (linksOf(project).length) {
			if (!dataEntry) {
				throw new Error(`${file.name} keeps its lists of values in a data file, which blocks brought from it `
					+ 'cannot take along. Save it as a .zip with its data file, and bring the blocks from that.');
			}
			const io = await import('../io/datalinks.js');
			const held = await io.readDataFile(dataEntry.bytes, {
				name: dataFileName(dataEntry.name), sha256: dataFileOf(project)?.sha256 ?? null,
			});
			io.resolveFrom(project, held);
			delete project.data_file;
		}
		const source = ed.migrateKeys(project);
		ed.materialiseShorthand(source);
		// An approval and its lock come along where they hold, as they do when the file is opened.
		qa.renewStamps(source);
		clearError();
		const { openImportDialog } = await import('./importblocks.js');
		openImportDialog({
			// The model there is, which a step of undo puts another in place of.
			target: () => state.raw,
			source,
			fileName: file.name,
			onStatus: flash,
			onPickAnother: () => pickFile(importFromFile),
			onImport: (done) => {
				// One edit, through the one funnel: the model is re-rendered,
				// re-run and -- because every edit goes into the undo stack --
				// the whole import is a single Cmd+Z.
				if (!modelChanged()) return;
				if (done.added.length) {
					setSelection(
						{ kind: ed.findBlock(state.raw, done.added[0])?.kind, name: done.added[0] },
						done.added,
					);
				}
				showBlockImportReport(done, file.name, report);
			},
		});
	} catch (e) {
		showError(errorParts(e, file.name));
	}
}

/**
 * What an import of blocks actually did.
 *
 * In the strip the .eco import report uses, for the same reason it exists: an
 * import that quietly dropped a dimension would look like a model that works
 * and answers differently.
 */
function showBlockImportReport(done, fileName, fileReport) {
	const box = $('#import-report');
	box.replaceChildren();
	const heading = el('div', { className: 'ir-head' },
		el('b', {}, `Imported ${done.added.length} block${done.added.length === 1 ? '' : 's'} `
			+ `from ${fileName}`));
	const close = el('button', { className: 'ghost ir-close', type: 'button' }, 'Dismiss');
	close.addEventListener('click', () => { box.hidden = true; });
	heading.append(close);
	box.append(heading);

	const said = [];
	if (done.listsAdded.length) {
		said.push(`${done.listsAdded.map((l) => `${l.name} (${l.indices})`).join(', ')} added`);
	}
	for (const a of done.indicesAdded) {
		said.push(`${a.indices.join(', ')} added to ${a.list}`);
	}
	for (const [from, to] of done.renamedLists) said.push(`${from} became ${to}`);
	if (said.length) box.append(el('p', { className: 'ir-counts' }, said.join(' · ')));

	if (done.renamed.length) {
		box.append(el('details', { className: 'ir-details' },
			el('summary', {}, `${done.renamed.length} name${done.renamed.length === 1 ? '' : 's'} `
				+ 'already used here'),
			el('p', { className: 'ir-hint' },
				done.renamed.map(([from, to]) => `${from} → ${to}`).join(', '))));
	}
	if (done.dimensionsDropped.length) {
		box.append(el('p', { className: 'ir-warn' },
			`Imported without ${done.dimensionsDropped.join(', ')}: `
			+ 'those blocks now hold one value where they held a grid.'));
	}
	if (done.lostEntries) {
		const one = done.lostEntries === 1;
		box.append(el('p', { className: 'ir-warn' },
			`${done.lostEntries} value${one ? '' : 's'} per index `
			+ (done.dimensionsDropped.length
				? `went with the dimensions ${one ? 'it was' : 'they were'} given for. `
				: `${one ? 'is' : 'are'} given for an index this model does not have, and could not be kept. `)
			+ `The block’s own value is what is read there now.`));
	}
	if (done.shadowed.length) {
		box.append(el('p', { className: 'ir-warn' },
			`${done.shadowed.length} reference${done.shadowed.length === 1 ? ' now means' : 's now mean'} `
			+ `a different block, because the name is taken where ${done.shadowed.length === 1 ? 'it' : 'they'} landed: `
			+ `${done.shadowed.slice(0, 4).map((s) => `${s.block} reads ${s.reference}`).join(', ')}.`));
	}
	// A file that could not be read in full is worth saying twice: what was
	// left out of the file is left out of what was imported from it.
	for (const w of fileReport?.warnings ?? []) box.append(el('p', { className: 'ir-warn' }, asRead(w)));
	if (fileReport?.skipped?.length) {
		box.append(el('p', { className: 'ir-warn' },
			`${fileReport.skipped.length} block${fileReport.skipped.length === 1 ? '' : 's'} in that file `
			+ `${fileReport.skipped.length === 1 ? 'has' : 'have'} no equivalent in this tool and ${fileReport.skipped.length === 1 ? 'was' : 'were'} not offered.`));
	}

	box.hidden = false;
	selectTab('build');
}

/**
 * Opens one model file, whichever of the three forms it is in.
 *
 * Shared by the Open… button and by dropping a file on the window, so both
 * routes accept exactly the same things and fail the same way.
 */
/**
 * Past this many bytes a file is asked about before it is read.
 *
 * The whole file is read into memory and the import runs on this thread, so
 * a multi-gigabyte `.eas` dropped by mistake -- results folders travel with
 * a model in that format -- froze the page with no way out. The largest
 * real project here is 11 MB; a question at twenty times that costs a click
 * on the day it is genuinely wanted.
 */
const LARGE_FILE = 200 * 1024 * 1024;

/**
 * Past this, an export is asked about first.
 *
 * A whole-model export is built in memory before the browser is handed it, so
 * the question is not how patient you are but whether the tab can hold it.
 * Half a gigabyte of numbers is the point where that stops being certain.
 */
const HUGE_EXPORT = 512 * 1024 * 1024;

/**
 * @param {File} file
 * @param {{read?: object}} [opts]  `read` is what `readModelFile` already made of
 *   the file -- the Import… chooser reads it to say what it holds -- so that
 *   opening it does not read it all again; `handle` the browser's to the file,
 *   where it gave one, for Save to write back through (./filehandles.js);
 *   `opening` the one begun where the file had to be waited for (`beginOpening`)
 */
async function openModelFile(file, { read = null, dataGiven = null, handle = null, opening = beginOpening() } = {}) {
	/** Whether another model has been asked for while this one was read, which is said: a file may take long. */
	const overtaken = () => {
		if (!opening.overtaken()) return false;
		flash(`${file.name} was not opened: another model was asked for after it.`, 'info');
		return true;
	};
	const show = (stage) => opening.show(stage, file.name);
	// A results file whose run goes to the engine chosen beside Run: what is
	// read here is its model, and only that may be too large for the tab.
	const directory = read ? null : await engineDirectory(file).catch(() => null);
	if (overtaken()) return;
	const here = read?.dataset?.file ? 0 : directory
		? [...directory].reduce((n, [name, e]) => n + (readHere(name) ? e.uncompressedSize : 0), 0)
		: file.size;
	if (here > LARGE_FILE) {
		const mb = Math.round(here / 1048576);
		const go = await askYes({
			title: `Open ${file.name}?`,
			says: `${directory ? 'The model in it' : 'It'} is ${mb.toLocaleString()} MB. Reading it will take a while `
				+ 'and may run this tab out of memory.',
			ok: 'Open it',
		});
		if (overtaken()) return;
		if (!go) { flash(`Did not open ${file.name}.`, 'info'); return; }
	}
	// Its run handed to that engine now, to travel while the model is read.
	let handing = directory || read?.dataset?.file ? handOver(file) : null;
	let setting = false;
	const openBefore = state.raw;
	try {
		if (!read) await show('read');
		const { project, report, dataset, datasetProblem, stored, dataEntry, bare = false } = read
			?? await readModelFile(file, { onStage: show, directory });
		if (overtaken()) return;
		// Its lists of values, where it keeps them in a data file: given beside
		// it, in the same archive, already held, or asked for.
		const dataFile = await dataFileForOpen(project, file.name, { given: dataGiven, entry: dataEntry });
		if (overtaken()) return;
		if (dataFile === undefined) { flash(`Did not open ${file.name}.`, 'info'); return; }
		await show('setup');
		if (overtaken()) return;
		// What goes wrong from here on is of the model asked for last, which
		// `setModel` counts as one more.
		setting = true;
		setModel(project, {
			label: file.name, dataFile, withRun: !!dataset && workerAvailable(),
			file: handle && writesBack(file.name, bare) ? { handle, stamp: stampOf(file) } : null,
		});
		opening.landed();
		// What comes after is of this model, which may have given way to another by then.
		const still = whileOpen();
		if (handle) noteRecent(handle, file.name);
		if (linksOf(project).length && !state.dataFile) flash(missingDataFile(project), 'warn');
		openAsAppIfAsked();
		if (report) showImportReport(report, file.name);
		if (stored) await acceptStoredRuns(stored, file.name);
		if (datasetProblem) {
			if (still()) {
				flash(`${file.name} carries a saved run that could not be read: `
					+ `${datasetProblem} The model opened without it.`, 'warn');
			}
		} else if (dataset) {
			const handed = handing && dataset.file ? await handing : null;
			if (!still()) return;
			if (handed) handing = null;
			openDataset(dataset, file.name, handed);
		}
	} catch (e) {
		// Of a file that nobody waits for any more.
		if (!setting && opening.overtaken()) return;
		// Moved or written over between being chosen and being read: the
		// browser's words for it are about permissions.
		const gone = /^(NotReadable|NotFound)Error$/.test(e.name);
		showError(gone ? {
			name: 'Open', message: `${file.name} could not be read: it has been moved or changed since it was chosen. Choose it again.`,
		} : {
			// A block it names is one of the file's, and not of the open model.
			...errorParts(e, file.name), doing: 'Opening the file', blockName: null,
			// True only of one refused before it took the place of the other.
			hint: state.raw !== openBefore || isProgramFault(e) ? null : 'It was not opened, and the model that was open is as it was.',
		});
	} finally {
		// Handed over, and not passed on to be opened: let go of.
		letGoOfHanded(handing);
		opening.end();
	}
}

/**
 * Where opening a file has got to, in the footer's bar.
 *
 * Opening a large model takes seconds -- the largest imported assessment is a
 * 37 MB model.xml, 0.2 s of it parsing the XML, 0.15 s reading its blocks,
 * 0.75 s setting it up, and a slower machine takes two or three times that --
 * and each of those holds the page while it runs. A page that has gone quiet
 * for that long looks stuck. So the open is taken a step at a time, and
 * between steps the bar says which and how far along the whole it is, and is
 * given a frame to be painted in before the next step holds the page again.
 */
const OPENING_STAGE = {
	read: [0.03, 'Reading the file'],
	unzip: [0.08, 'Opening the archive'],
	xml: [0.15, 'Reading model.xml'],
	json: [0.3, 'Reading the model'],
	blocks: [0.45, 'Reading the blocks'],
	settings: [0.65, 'Connecting the blocks'],
	setup: [0.8, 'Setting the model up'],
	stored: [0.9, 'Reading the run Ecolego stored'],
};

async function showOpening(stage, fileName = '') {
	// A run's bar is the run's: an open that starts one hands it over.
	if (state.running) return;
	const [fraction, words] = OPENING_STAGE[stage] ?? [null, String(stage)];
	const bar = $('#progress');
	const text = $('#progress-pct');
	if (!bar || !text) return;
	$('#run-progress').classList.add('is-on');
	bar.removeAttribute('data-loading');
	bar.setAttribute('data-opening', stage);
	bar.max = 1;
	if (fraction == null) bar.removeAttribute('value');
	else bar.value = fraction;
	text.textContent = `${words}…`;
	text.title = fileName ? `Opening ${fileName}` : '';
	// Painted before the next step holds the page. A frame alone is not
	// enough -- it only schedules the paint -- and a tab in the background
	// never gets one, so a timer is the backstop.
	await new Promise((resolve) => {
		const t = setTimeout(resolve, 60);
		requestAnimationFrame(() => setTimeout(() => { clearTimeout(t); resolve(); }, 0));
	});
}

/** The open is over: the bar goes, unless a run has taken it. */
function endOpening() {
	const bar = $('#progress');
	if (!bar?.hasAttribute('data-opening')) return;
	bar.removeAttribute('data-opening');
	if (state.running) return;
	$('#run-progress').classList.remove('is-on');
	bar.value = 0;
	$('#progress-pct').textContent = '';
	$('#progress-pct').title = '';
}

/**
 * Puts a saved run back on screen.
 *
 * Through the worker, and through the same `done` the solver's own answer
 * arrives on -- so what lands is a live run, not a picture of one: the chart
 * asks for its columns the usual way, the table exports, the reader opens, and
 * a series nobody has looked at yet is worked out when they do.
 *
 * `setModel` has just cleared the results and moved the revision, so the run id
 * is taken here, after it. `handed` is the id serve.py keeps a run still in its
 * file under, where the page handed the file over already (`handOver`).
 */
function openDataset(data, fileName, handed = null) {
	if (!workerAvailable()) {
		letGoOfHanded(Promise.resolve(handed));
		flash(`${fileName} carries a saved run, which needs the simulation worker `
			+ 'this browser is not using. The model opened without it.', 'warn');
		return;
	}
	setRunning(true);
	state.runId += 1;
	state.runRev = state.rev;
	state.runModel = JSON.stringify(state.raw);
	// A saved run is of the model's own values: at no app's controls.
	state.runPreview = null;
	state.runSolver = data.meta?.stats?.solver ?? null;
	// Nothing was integrated, so there is no fingerprint to compare a later
	// edit against: the next edit re-solves rather than re-evaluating somebody
	// else's states under this model's name.
	state.runKey = null;
	state.reusing = false;
	// The probabilistic run the file carries, under the same id and of the
	// same model: taken now, as `startProbabilistic` takes it, so that an edit
	// made before it lands cannot pass itself off as what it was drawn from.
	if (data.sample) {
		state.probRev = state.rev;
		state.probPreview = null;
		state.probApp = false;
	}
	if (data.sampleProblem) {
		flash(`${fileName} carries a probabilistic run that could not be read: `
			+ `${data.sampleProblem}. The run beside it opens without it.`, 'warn');
	}
	// Handed over rather than copied, the states and the sample: they were
	// read into arrays of their own for this, and an assessment's states are
	// more than a browser will copy into one message. One it will not send
	// all the same is said, and the model stays open without its run.
	// A run still in its file (`engineDirectory`) goes as the file, which a
	// message carries without its bytes: the engine chosen opens the run and the
	// sample beside it, handed the file by the page already or by the worker --
	// or the worker reads them itself, where that engine cannot.
	const engine = data.file ? engineFor() : null;
	if (!engine) letGoOfHanded(Promise.resolve(handed));
	try {
		ensureWorker().postMessage(data.file ? {
			type: 'open-file', id: state.runId, project: engineRaw(), file: data.file, engine,
			sample: !!data.sample, handed: engine ? handed : null,
		} : {
			type: 'open-dataset', id: state.runId, project: engineRaw(), data,
		}, data.file ? [] : datasetBuffers(data));
	} catch (e) {
		setRunning(false);
		flash(`${fileName} carries a saved run that could not be opened: ${whyOf(e, String(e))} `
			+ 'The model opened without it.', 'warn');
	}
}

/**
 * Dropping a model file anywhere on the page opens it.
 *
 * The counter is not decoration: dragging across the page fires dragenter and
 * dragleave for every element passed over, so tracking depth is what stops the
 * hint from flickering on and off as the cursor crosses the diagram.
 */
function setUpFileDrop() {
	const zone = $('#drop-zone');
	let depth = 0;

	// A drag carrying no files is someone selecting text, or the browser's own
	// image drag. It is not an offer to open a model.
	//
	// Nor, on the App designer tab, is one carrying pictures: those go on the
	// app, where they are dropped (see `wireDrop` in ./appdesigner.js). A drop
	// that misses the canvas is still kept from the browser, which would
	// otherwise navigate to the picture and take the page with it.
	const hasFiles = (ev) => [...(ev.dataTransfer?.types ?? [])].includes('Files')
		&& !(state.tab === 'app' && state.appSession.mode !== 'run' && carriesPictures(ev));
	const keepFromBrowser = (ev) => {
		if (state.tab === 'app' && [...(ev.dataTransfer?.types ?? [])].includes('Files')) ev.preventDefault();
	};
	window.addEventListener('dragover', keepFromBrowser);
	window.addEventListener('drop', keepFromBrowser);

	const show = (on) => {
		depth = on ? depth : 0;
		zone.hidden = !on;
	};

	window.addEventListener('dragenter', (ev) => {
		if (!hasFiles(ev)) return;
		ev.preventDefault();
		depth++;
		zone.hidden = false;
	});

	window.addEventListener('dragover', (ev) => {
		if (!hasFiles(ev)) return;
		// Without this the browser handles the drop itself -- it navigates to
		// the file, and the page is gone.
		ev.preventDefault();
		ev.dataTransfer.dropEffect = 'copy';
	});

	window.addEventListener('dragleave', (ev) => {
		if (!hasFiles(ev)) return;
		depth = Math.max(0, depth - 1);
		if (depth === 0) show(false);
	});

	window.addEventListener('drop', (ev) => {
		if (!hasFiles(ev)) return;
		ev.preventDefault();
		show(false);
		const all = [...(ev.dataTransfer?.files ?? [])];
		const folders = droppedFolders(ev.dataTransfer);
		const files = all.filter((f, i) => !folders[i]);
		if (!files.length) {
			if (all.length) flash(`${all[0].name} is a folder. Drop the model’s own file.`, 'warn');
			return;
		}
		// A file dropped is one to save back to, as one opened is: asked for now,
		// since the drop answers no more once this is over.
		const handles = droppedHandles(ev.dataTransfer);
		const open = async (f, more = {}) => {
			const opening = beginOpening();
			openModelFile(f, { ...more, handle: (await handles)[all.indexOf(f)] ?? null, opening });
		};
		// A model and its data file dropped together: the model, opened with
		// its lists of values (../domain/datalinks.js).
		if (files.length === 2) {
			const h5 = files.filter((f) => HDF5_FILE.test(f.name));
			const models = files.filter((f) => !DATA_FILE.test(f.name));
			if (h5.length === 1 && models.length === 1) {
				open(models[0], { dataGiven: h5[0] });
				return;
			}
		}
		// A data file has no model in it to open: it goes where Import… takes
		// one, to be written into the model that is open.
		const data = DATA_FILE.test(files[0].name);
		if (data) chooseImport(files[0]);
		else open(files[0]);
		if (files.length > 1) {
			flash(`${data ? 'Read' : 'Opened'} ${files[0].name}; a drop takes one file at a time.`, 'warn');
		}
	});
}

/**
 * The report matters more than the model: an import that quietly dropped ten
 * block types would look like a working model that gives the wrong answer.
 */
function showImportReport(report, fileName) {
	const box = $('#import-report');
	box.replaceChildren();

	const heading = el('div', { className: 'ir-head' },
		el('b', {}, `Imported ${fileName}`));
	const close = el('button', { className: 'ghost ir-close', type: 'button' }, 'Dismiss');
	close.addEventListener('click', () => { box.hidden = true; });
	heading.append(close);
	box.append(heading);

	box.append(el('p', { className: 'ir-counts' }, asRead(report.summary().split('\n')[0])));

	if (report.skipped.length) {
		const byType = new Map();
		for (const sk of report.skipped) {
			if (!byType.has(sk.type)) byType.set(sk.type, []);
			byType.get(sk.type).push(sk.name);
		}
		const list = el('ul', { className: 'ir-list' });
		for (const [type, names] of byType) {
			list.append(el('li', {},
				el('b', {}, `${names.length} ${type}`),
				`: ${names.slice(0, 6).join(', ')}${names.length > 6 ? '…' : ''}`));
		}
		box.append(
			el('p', { className: 'ir-warn' },
				'These blocks have no equivalent in this tool and were left out. '
				+ 'The model will run, but it is not the model you had:'),
			list,
		);
	}

	if (report.renamed.length) {
		box.append(el('details', { className: 'ir-details' },
			el('summary', {}, `${plural(report.renamed.length, 'block')} renamed`),
			el('p', { className: 'ir-hint' },
				report.renamed.map((r) => `${r.from} → ${r.to}`).join(', '))));
	}

	// Not a loss: these came across whole and are switched off, which is what
	// the file says about them. Listed because a block that is drawn faded
	// and takes no part in the run is worth knowing about before the numbers
	// are read.
	if (report.disabled.length) {
		box.append(el('details', { className: 'ir-details' },
			el('summary', {},
				`${plural(report.disabled.length, 'block')} disabled, as in Ecolego`),
			el('p', { className: 'ir-hint' },
				`Kept in the model and left out of the run. ${menuPress()} one to `
				+ 'enable it'
				+ (report.disabledSystems?.size
					? `; ${[...report.disabledSystems].map(([path, n]) => `${n} of them are `
						+ `inside the sub-system '${path}', which the file switches off as a `
						+ 'whole').join(', ')}`
					: '')
				+ ': ' + report.disabled.join(', '))));
	}

	for (const w of report.warnings) {
		box.append(el('p', { className: 'ir-warn' }, asRead(w)));
	}

	box.hidden = false;
	selectTab('build');
}

/**
 * The runs an Ecolego assessment brought with its model (see ../io/ecoruns.js).
 *
 * Kept beside the model rather than in it: they are the answer Ecolego got,
 * for the Chart and the Table to show beside this tool's, and they go when
 * another model is opened (see `dropModelsBesideRuns`). Said in the import
 * report, with what was left out.
 */
async function acceptStoredRuns(stored, fileName) {
	state.stored ??= { runs: [], shown: -1, drawn: false };
	const s = state.stored;
	const from = s.runs.length;
	for (const run of stored.runs) s.runs.push({ ...run, source: 'ecolego', file: fileName, withModel: true });
	if (stored.shown >= 0) s.shown = from + stored.shown;
	if (!s.runs.length) state.stored = null;
	storedViewCache = null;
	// Read now rather than when the chart first asks, so the report can say
	// what is in it -- and so a file that will not read says so here.
	if (stored.shown >= 0) {
		const still = whileOpen();
		await showOpening('stored', fileName);
		await prepareStored(s.runs[from + stored.shown]);
		if (!still()) return;
	}
	const view = stored.shown >= 0 ? storedView() : null;
	const n = stored.runs.length;
	const said = [];
	if (view && !view.outputs.length && stored.runs.every((run) => !run.matched)) {
		said.push(`It carries ${n === 1 ? 'the run' : `${n} runs`} Ecolego made of it, but `
			+ `${n === 1 ? 'it saved' : 'none of them saved'} anything this model has: only blocks `
			+ 'this tool did not import, sub-systems, or the outputs of another model.');
	} else if (view) {
		const left = view.stored.left;
		const out = left.notInModel + left.unreadable + left.noDonor;
		// A probabilistic one is its realisations, drawn as a sample here is.
		const prob = view.prob;
		said.push(`It carries ${n === 1 ? 'the run' : `${n} runs`} Ecolego made of it: `
			+ `${besideName()}, ${prob ? `${prob.iterations.toLocaleString()} realisations of ` : ''}`
			+ `${view.outputs.length.toLocaleString()} series over `
			+ `${view.t.length.toLocaleString()} times, is drawn beside this tool’s run on the `
			+ `Chart, dash-dotted${prob ? ' — its median, between the thin lines of its band —' : ','} `
			+ `and set beside its numbers in the Table${prob ? ' as its median' : ''}`
			+ `${n > 1 ? ` — ${menuPressed()} the chart to show another` : ''}.`
			+ (out ? ` ${out.toLocaleString()} of the outputs it saved ${out === 1 ? 'has' : 'have'} `
				+ 'nothing here to stand beside: a block this tool did not import, a sub-system, or '
				+ 'a transfer whose donor was not saved.' : ''));
	}
	const sampled = stored.runs.filter((run, k) => run.probabilistic && k !== stored.shown).length;
	if (sampled && view) {
		said.push(`${sampled === 1 ? 'Another is a probabilistic run' : `${sampled} others are probabilistic runs`}, `
			+ `drawn as ${sampled === 1 ? 'its' : 'their'} median and band when shown.`);
	}
	const box = $('#import-report');
	if (box && said.length) {
		box.append(el('p', { className: 'ir-counts' }, said.join(' ')));
		box.hidden = false;
	}
	// Nothing run here yet: the stored run is what the two views show.
	if (!state.results) renderResults();
	renderRunKind();
}

/**
 * An export written: said, and its report shown.
 *
 * Not `noteSaved`: the model is not in that file -- it is in its own, and the
 * export is a translation of it that leaves things out -- so the Save button
 * keeps pointing where it pointed, and says there is unsaved work if there is.
 */
function exportedFile(file, fileName) {
	const kB = Math.round(file.body.length / 1024).toLocaleString();
	const lost = file.report.skipped.length;
	flash(`Exported ${fileName} — ${kB} kB`
		+ (lost ? `; ${lost} thing${lost === 1 ? '' : 's'} it has no place for, listed on the Build tab.` : '.'),
	lost ? 'warn' : 'info');
	showExportReport(file.report, fileName);
}

/**
 * What an export could not carry, shown where an import's report is and in
 * the same form: what went out, what was left out and why, what was written
 * in another form, and anything else worth knowing before the file is used.
 */
function showExportReport(report, fileName) {
	const box = $('#import-report');
	box.replaceChildren();

	const heading = el('div', { className: 'ir-head' }, el('b', {}, `Exported ${fileName}`));
	const close = el('button', { className: 'ghost ir-close', type: 'button' }, 'Dismiss');
	close.addEventListener('click', () => { box.hidden = true; });
	heading.append(close);
	box.append(heading);
	box.append(...exportReportNodes(report, { when: 'after', limit: 6, reveal: revealByName }));

	box.hidden = false;
	selectTab('build');
}

/**
 * What a name in a report does when clicked: the block it names, selected on
 * its diagram -- for the names that are blocks of the model as it is now.
 */
const revealByName = {
	has: (name) => !!ed.findBlock(state.raw, name),
	go: (name) => {
		const found = ed.findBlock(state.raw, name);
		if (!found) return;
		closeAllModals();
		selectTab('build');
		setSelection({ kind: found.kind, name });
	},
};

// --- JSON tab -------------------------------------------------------------------

/**
 * Past this many characters the document is offered rather than laid out.
 *
 * Measured in this browser on model F: 48.5 MB of indented JSON, 890
 * thousand lines, **five seconds** of layout before the tab can be used -- and
 * the serialising itself is a fifth of a second of that, so there is nothing
 * to optimise in the writing. A textarea is a single laid-out text node; the
 * cost is the browser's, and the only way not to pay it is not to ask.
 *
 * Four megabytes is about seventy thousand lines, which lays out in half a
 * second. Above it the tab says what the document is and offers to show it.
 */
const HUGE_JSON = 4e6;

/**
 * What the textarea holds, so coming back to the tab does not lay it out again:
 * `text`, the model's as it was written there last. And of a text that somebody
 * has edited there and not applied: whether the model has changed since in the
 * place that was edited (`moved`, see `typedOver`), and one brought back with
 * its model, to be put there when the tab is looked at (`carried`).
 */
const modelEditor = { rev: -1, edits: -1, text: null, opened: false, moved: false, carried: null };
/**
 * Every change to the model, counted -- the ones that move no number too.
 *
 * `state.rev` is about the numbers, and an edit that cannot change one --
 * a block dragged on the diagram, anything done on the App designer tab --
 * leaves it where it was. The JSON tab keyed its text on it alone, so after
 * such an edit it went on showing the model as it had been, and Apply on
 * that text put the old layout, or the old app, back.
 */
let modelEdits = 0;

/** The box's colouring, its check and Apply's state: see ./jsoneditor.js. Wired at boot. */
let jsonEd = null;

/**
 * Whether the tab shows the blocks filed by sub-system and name, rather than
 * in the lists a file keeps them in: this browser's choice, off unless it
 * said on. An arrangement of the text and of nothing else -- the model, a
 * saved file and every engine keep the lists. See ../domain/nested.js.
 */
const JSON_FILED_KEY = 'kompartment.jsonFiled';
let jsonFiled = storedChoice(JSON_FILED_KEY, false);

/** A model as the tab's text: the file's own, or with the blocks filed. */
function modelText(raw, filed = jsonFiled) {
	return JSON.stringify(filed ? nestBlocks(raw) : raw, null, 2);
}

/**
 * A key written twice where a key is a block, in a text that has blocks
 * filed: the one thing wrong with such a text that reading it hides.
 */
function jsonTextScan(text, parsed) {
	return isArranged(parsed) ? duplicateBlockKeys(text) : null;
}

/**
 * The other arrangement of the text, at the reader's word.
 *
 * An edit not applied yet is carried over rather than dropped: it is read as
 * Apply would read it and written out the other way. Where it cannot be read
 * -- it is not JSON, or has a block twice -- the arrangement stays as it is,
 * since the only other thing to do with the text would be to lose it.
 */
function setJsonFiled(on) {
	const ta = $('#json');
	let carried = null;
	if (jsonEd?.dirty()) {
		try {
			const parsed = JSON.parse(ta.value);
			if (jsonTextScan(ta.value, parsed)) throw new Error('a block twice');
			const lists = unnestBlocks(parsed, state.raw);
			carried = JSON.stringify(on ? nestBlocks(lists) : lists, null, 2);
		} catch {
			$('#json-filed').checked = jsonFiled;
			flash('The edited text cannot be read as it stands, so it cannot be arranged another way. '
				+ 'Put right what is said under the toolbar first, or take the edit back.', 'warn');
			return;
		}
	}
	jsonFiled = on;
	storeChoice(JSON_FILED_KEY, on);
	modelEditor.text = null;
	modelEditor.carried = carried;
	renderModelEditor();
}

/** The most of an edit to the text that is kept with its model, in characters. */
const MOST_TYPED = 1e6;

/**
 * What is typed on the JSON tab and not applied, over the model's text as it is
 * now: with what has changed in the model since, where that is another place in
 * the text. Where it is the same one the text is left as it was typed, and has
 * `moved`: to apply it takes that change back. Null where nothing is typed, or
 * the two have come to the same.
 *
 * @param {string} own  the model's text as it is now
 * @returns {{text: string, moved: boolean}|null}
 */
function typedOver(own) {
	const typed = modelEditor.carried ?? (jsonEd?.dirty() ? $('#json').value : null);
	if (typed === null || typed === own) return null;
	const was = modelEditor.text;
	if (was === null || was === own) return { text: typed, moved: modelEditor.moved };
	const both = mergeText(was, typed, own);
	return both === own ? null : { text: both ?? typed, moved: modelEditor.moved || both === null };
}

/**
 * The same, kept with the model it was typed for -- in the draft, and with a
 * model put aside -- as what it has instead of the model's own text: a few
 * characters, for most edits, of what may be megabytes.
 */
function typedNow() {
	if (modelEditor.carried === null && !jsonEd?.dirty()) return null;
	const own = modelText(state.raw);
	const typed = typedOver(own);
	const d = typed && diffText(own, typed.text);
	return !d || d.mid.length > MOST_TYPED ? null : { filed: jsonFiled, moved: typed.moved, of: own.length, ...d };
}

/** The text again, for the model it was typed for; null where that is not the one it was. */
function typedText(raw, typed) {
	if (!typed || typeof typed.mid !== 'string') return null;
	const own = modelText(raw, !!typed.filed);
	return own.length === typed.of ? applyDiff(own, typed) : null;
}

/** Whether the JSON tab has a text that is not the model yet, said on the tab while another is in front. */
function markTyped() {
	const tab = document.querySelector('.tab[data-tab="model"]');
	const waits = state.tab !== 'model' && (modelEditor.carried !== null || !!jsonEd?.dirty());
	tab?.classList.toggle('has-news', waits);
	if (waits) tab?.setAttribute('aria-label', 'JSON, with an edit that is not applied');
	else tab?.removeAttribute('aria-label');
}

/** The same, of a file that has been saved without it. */
const typedNote = () => (modelEditor.carried !== null || jsonEd?.dirty()
	? ' The edit on the JSON tab is not applied, so it is not in the file.' : '');

/** The model's own text again, in the place of what was typed over it. */
function dropTyped() {
	const ta = $('#json');
	modelEditor.carried = null;
	writeInPlace(ta, modelEditor.text);
	modelEditor.moved = false;
	jsonEd.reset();
	draftKeeper.note();
	ta.focus({ preventScroll: true });
}

/**
 * Writes the text, with the caret and the view where they were in it: most of
 * it is what was there, and what is not is where the edit was.
 */
function writeInPlace(ta, text) {
	const was = ta.value;
	if (was === text) return;
	const d = diffText(was, text);
	const to = (at) => (at <= d.p ? at : at >= was.length - d.s ? at + text.length - was.length : Math.min(at, text.length - d.s));
	const caret = [to(ta.selectionStart), to(ta.selectionEnd)];
	const { scrollTop, scrollLeft } = ta;
	ta.value = text;
	// Not where it has no keyboard: on an iPhone a caret set there brings it up.
	if (document.activeElement === ta) ta.setSelectionRange(...caret);
	ta.scrollTop = scrollTop;
	ta.scrollLeft = scrollLeft;
}

/**
 * The box of the JSON tab, brought up to the model.
 *
 * @param {object} [o]
 * @param {boolean} [o.force]    written though it shows this revision, or is too large to be without being asked for
 * @param {boolean} [o.applied]  what is in the box has just been made the model
 */
function renderModelEditor({ force = false, applied = false } = {}) {
	const ta = $('#json');
	const notice = $('#json-huge');
	// Already showing this revision. Every visit to the tab used to re-serialise
	// and re-lay-out the same text, which on a large model is seconds for a
	// document that has not changed.
	if (!force && modelEditor.rev === state.rev && modelEditor.edits === modelEdits && modelEditor.text !== null) return;

	const text = modelText(state.raw);
	const was = modelEditor.text;
	// What somebody has edited there and not applied stays, whatever becomes of
	// the model meanwhile. Applied, the text is written again: what the model
	// does with an edit is not always what was typed, as units that are worked
	// out and shorthands show.
	const typed = applied ? null : typedOver(text);
	modelEditor.rev = state.rev;
	modelEditor.edits = modelEdits;
	modelEditor.text = text;
	modelEditor.carried = null;
	modelEditor.moved = !!typed?.moved;
	if (force || typed) modelEditor.opened = true;

	if (text.length <= HUGE_JSON || modelEditor.opened) {
		if (notice) notice.hidden = true;
		ta.hidden = false;
		$('#json-box').hidden = false;
		writeInPlace(ta, typed?.text ?? text);
		// Another document, or the other arrangement of it, is read from its top.
		if (was === null) { ta.scrollTop = 0; ta.scrollLeft = 0; }
		if (typed) jsonEd.edited();
		// The text is the model again: nothing edited, nothing to apply.
		else jsonEd?.reset();
		return;
	}

	// Too large to lay out. Say what it is, and offer the two things somebody
	// on this tab actually wants: to look at it, or to have the file.
	ta.hidden = true;
	$('#json-box').hidden = true;
	ta.value = '';
	jsonEd?.reset();
	if (!notice) { ta.hidden = false; $('#json-box').hidden = false; ta.value = text; jsonEd?.reset(); return; }
	notice.hidden = false;
	// A number rather than "several seconds": measured at about a quarter of a
	// second per megabyte in this browser, which is the only figure anybody can
	// act on. Rounded hard, because it is an estimate and reads as one.
	const seconds = Math.max(2, Math.round((text.length / 1e6) * 0.27));
	notice.replaceChildren(
		el('b', {}, `${(text.length / 1e6).toFixed(1)} MB of JSON`),
		`, about ${Math.round(text.length / 55).toLocaleString()} lines. Laying that `
		+ `out in an editable box takes this browser roughly ${seconds} seconds, and `
		+ 'the tab cannot be used while it does — so it is not done unless you ask. '
		+ 'Everything else about the model works normally meanwhile. ',
	);
	const show = el('button', { className: 'primary', type: 'button' }, 'Show it anyway');
	show.addEventListener('click', () => {
		modelEditor.opened = true;
		renderModelEditor({ force: true });
	});
	const save = el('button', { type: 'button' }, 'Save it to a file');
	save.addEventListener('click', () => saveFile('json'));
	notice.append(show, ' ', save);
}

/**
 * Refuses a text that is no model, in the words of a build of it.
 *
 * Where the model that is open does not build either -- a file opens with what
 * is wrong in it listed, and a block switched off may be one another needs --
 * the error says so of itself (`asBefore`) and stands in nobody's way: the text
 * is one of the places to put it right in, a part at a time.
 */
function refuseUnbuilt(parsed) {
	try {
		new Project(checkableRaw(structuredClone(parsed)));
	} catch (e) {
		if (!modelBuilds()) e.asBefore = true;
		throw e;
	}
}

/** Whether the model that is open builds: worked out once for each state of it. */
function modelBuilds() {
	if (builtAs.raw !== state.raw || builtAs.edits !== modelEdits) {
		let builds = true;
		try { new Project(checkableRaw(structuredClone(state.raw))); } catch { builds = false; }
		builtAs = { raw: state.raw, edits: modelEdits, builds };
	}
	return builtAs.builds;
}
let builtAs = { raw: null, edits: -1, builds: true };

/**
 * Why a text cannot be applied, where what follows from it reaches a block that
 * is locked in the model and in the text: as of an edit (`heldBack`), and found
 * on a copy, the block itself put back there as Apply puts it back.
 */
function heldByText(parsed) {
	if (!state.locked.size) return null;
	const copy = structuredClone(parsed);
	ed.materialiseShorthand(copy);
	qa.restoreLocked(copy, state.locked, { asWritten: true });
	ed.syncDerivedUnits(copy);
	return heldBack(copy, (name) => !!ed.findBlock(copy, name)?.block.qa?.locked);
}

/**
 * The text of the JSON tab, made the model.
 *
 * @param {object} [o]
 * @param {boolean} [o.run]       whether it is run when it is
 * @param {string} [o.otherwise]  what is not done where it cannot be, for the
 *   run or the save that asked for it
 * @returns {boolean} whether it is
 */
function applyModelEditor({ run = state.autoRun, otherwise = '' } = {}) {
	// The box is empty because the document was too large to lay out and has
	// not been asked for. Parsing it would report a JSON error about text the
	// user never saw.
	if ($('#json').hidden) {
		flash('The project file is not shown, so there is nothing here to apply. '
			+ 'Press “Show it anyway” first.', 'warn');
		return false;
	}
	const refused = (parts) => {
		showError(otherwise ? { ...parts, hint: [parts.hint, otherwise].filter(Boolean).join(' ') } : parts);
		return false;
	};
	const text = $('#json').value;
	let parsed;
	try {
		parsed = JSON.parse(text);
		// With its blocks filed by sub-system the text goes back into the
		// file's lists first, each block at the place the model has it. A key
		// written twice there is a block the reading has already dropped, so
		// the text is asked: Apply can be pressed before the check has run.
		const twice = jsonTextScan(text, parsed);
		if (twice) throw new Error(`line ${lineColumn(text, twice.at).line}: ${twice.reason}`);
		parsed = ed.migrateKeys(checkShape(unnestBlocks(parsed, state.raw)));
	} catch (e) {
		// Not in the browser's words for it, which name no line in every browser.
		const at = e instanceof SyntaxError ? jsonErrorAt(text) : null;
		return refused(at ? { name: 'JSON', message: `line ${lineColumn(text, at.at).line}: ${at.reason}` } : errorParts(e, 'JSON'));
	}
	try {
		refuseUnbuilt(parsed);
	} catch (e) {
		if (!e.asBefore) return refused(errorParts(e, 'JSON'));
	}
	const reached = heldByText(parsed);
	if (reached) return refused(errorParts(reached, 'JSON'));
	clearError();
	state.raw = parsed;
	followPicks();
	state.selection = null;
	state.picked = [];
	// A new model, so results from the old one are not this model's. Without
	// this the chart went on showing the previous model's curves, with nothing
	// on it saying so, because staleness is decided by this counter.
	state.rev += 1;
	// Nor is the picker's list of lines, or the filter over it: what was
	// pasted may be a different model altogether, and its old picker stood
	// there until the new run finished, with the old curves shown again the
	// moment the new run started. The lines that were charted are remembered
	// by name (`prevLabels`) and come back where the names still exist.
	letGoOf(state.results, CLOSED);
	state.results = null;
	state.resultsModel = null;
	state.pickOpen = null;
	clearResultsViews();
	ed.materialiseShorthand(state.raw);
	// A lock holds here too, for a block the text has and says is locked. One
	// that it unlocks or does not have is what the text makes it: it may be
	// another model altogether.
	const held = qa.restoreLocked(state.raw, state.locked, { asWritten: true });
	// A pasted model can carry blocks with no position and view flags of its
	// own; without these, new blocks pile up at the origin and the diagram
	// toggles describe the model that was replaced.
	ed.syncDerivedUnits(state.raw);
	qa.renewStamps(state.raw);
	ed.autoLayout(state.raw);
	state.locked = qa.lockedCopies(state.raw);
	// One step, whatever was typed into it: the text is not the model until
	// Apply, and this is that moment. Named rather than described, because a
	// hand-edited model can differ from the one before it in every way at
	// once and "Add 4 blocks" would be a third of the truth.
	undoStack.record(state.raw, viewNow(), { label: 'Apply the edited JSON' });
	// An edit like any other, here as in `modelChanged`: it is counted, it is
	// owed a run, it is something to save and to keep a draft of, a model from a
	// link is no longer the one in the address, and the offer to bring back the
	// model this one replaced is put away, and the list keeps it.
	modelEdits += 1;
	state.dirty = true;
	if (asideOffer) { asideOffer = null; renderAsideOffer(); }
	renderSaveButton();
	draftKeeper.note();
	leaveLinkAddress();
	renderEditorViews();
	renderModelEditor({ force: true, applied: true });
	markTyped();
	renderUndoButtons();
	// Built once, as a model that is opened is: it may be another altogether.
	forgetFindings();
	recheckBuild();
	sayHeld(held);
	sayValuesGone();
	// Scanned before it is run: a file may arrive with a broken equation in
	// it, and the strip has to say so rather than the run failing twice.
	rescanProblems();
	// Run as any other edit is: when auto-run is on, and only once all of the
	// above has made the text the model. The button used to be "Apply & run"
	// and ran whatever the switch said, which made the one way to edit the
	// whole model at once the one edit that could not be made without paying
	// for a solve.
	if (run) runSimulation();
	else renderStaleness();
	return true;
}

// --- loading ---------------------------------------------------------------

/** A bundled example, as its file has it. */
async function readExample(file) {
	const res = await fetch(new URL(`../../examples/${file}`, import.meta.url));
	if (!res.ok) throw new Error(`Could not load ${file} (${res.status})`);
	return res.json();
}

async function loadExample(file) {
	const opening = beginOpening();
	let raw;
	try {
		raw = await readExample(file);
	} catch (e) {
		if (opening.overtaken()) return;
		throw e;
	}
	if (opening.overtaken()) return;
	setModel(raw, { example: file });
	openAsAppIfAsked();
}

/** A bundled example asked for by whoever is at the page. */
function openExample(file) {
	loadExample(file).catch((e) => {
		// Nothing was replaced, so the picker goes back to naming what is
		// still loaded instead of the example that never arrived.
		noteModelSource(modelSource);
		showError(errorParts(e, 'Load'));
	});
}

/**
 * Where the model in front of you came from, for the picker in the header.
 *
 * `{ example: file }` for one of the bundled ones, `{ label }` for anything
 * else. Kept because a load that fails replaces nothing: the picker has to go
 * back to naming what is still there, and the `change` event has already
 * moved it on by the time we find out.
 */
const UNTITLED = 'Untitled model';
let modelSource = { label: UNTITLED };

/**
 * Points the picker at the model that is actually loaded.
 *
 * The picker lists the examples, and it used to be written to only when one
 * was chosen from it -- so New, Open... and a dropped file each left it naming
 * the example before them. It read as a label on the model, which is exactly
 * how it was being used: over a blank model or an imported .eco it claimed the
 * four-compartment test model, and the one way back to that example -- picking
 * the entry already showing -- fires no `change` at all.
 *
 * Anything that is not an example gets an entry of its own at the top of the
 * list, disabled because it is a statement about what is loaded and not
 * somewhere to load from.
 */
function noteModelSource(source = { label: UNTITLED }) {
	modelSource = source;
	const sel = $('#example');
	if (!sel) return;
	const own = $('#model-source');
	if (source.example) {
		// Back on an example: the list holds it already, and the extra entry
		// would go on offering a model that has been replaced.
		own?.remove();
		sel.value = source.example;
		return;
	}
	const label = source.label ?? UNTITLED;
	const opt = own ?? el('option', { id: 'model-source', value: '', disabled: true });
	opt.textContent = shortName(label);
	// The whole of it, for the name that had to be cut to fit.
	opt.title = label;
	if (!own) sel.prepend(opt);
	sel.value = '';
}

/**
 * A file name cut down to the width the picker already has.
 *
 * A `<select>` is as wide as its widest option and clips without an ellipsis
 * (see the note above `.field select` in app.css), so a long file name would
 * either push the rest of the toolbar around or be cut mid-word. The extension
 * is the part worth keeping: it says which of the three forms was opened.
 */
function shortName(name, max = 30) {
	const s = String(name);
	if (s.length <= max) return s;
	const dot = s.lastIndexOf('.');
	const ext = dot > 0 && s.length - dot <= 5 ? s.slice(dot) : '';
	return `${s.slice(0, Math.max(1, max - ext.length - 1))}…${ext}`;
}

/**
 * Replaces the model in the editor.
 *
 * Every route in comes through here -- an example, a file, a drop, New, the
 * `?model=` parameter -- which is why `source` is asked for here rather than
 * at each of them: see noteModelSource.
 */
/* ==========================================================================
 * THE MODEL'S DATA FILE
 *
 * A model may keep its lists of values in an HDF5 file beside it rather than
 * in its JSON (../domain/datalinks.js): the project then holds a link where
 * each list would be. The page keeps the links -- so undo, the drafts, the
 * JSON tab and Save stay the size of the model and not of its samples -- and
 * holds the file once, in `state.dataFile`. Everything that computes is handed
 * the model with the lists read in (`engineRaw`); a model whose file the page
 * does not hold opens, and every run says which file to choose.
 * ======================================================================= */

/**
 * Whether the model names `held` as its data file: by its SHA-256 where the
 * model gives one, and otherwise by its name -- the file's own, or the one the
 * model gives the file it was chosen for (`named`). A model that gives no
 * SHA-256 knows its file by name alone, and a file somebody chose for it is
 * that file, whatever it is called.
 */
export function namesFile(raw, held) {
	if (!held) return false;
	let df;
	try { df = dataFileOf(raw); } catch { return false; }
	if (!df) return false;
	if (df.sha256) return df.sha256 === held.sha256;
	const name = dataFileName(df.path);
	return name === held.name || name === held.named;
}

/** Whether a data file the page holds is the one `raw` keeps its lists of values in. */
function dataFileFits(held, raw) {
	return !!held && linksOf(raw).length > 0 && namesFile(raw, held);
}

/** The name the model gives its data file, or null where it names none. */
function namedDataFile(raw) {
	try {
		const path = dataFileOf(raw)?.path;
		return path ? dataFileName(path) : null;
	} catch {
		return null;
	}
}

/** What a model that names a data file the page does not hold is told. */
function missingDataFile(raw, n = linksOf(raw).length) {
	let named = null;
	try { named = dataFileOf(raw)?.path ?? null; } catch { named = null; }
	const file = named ? dataFileName(named) : 'its data file';
	return `This model keeps ${n.toLocaleString('en-US')} list${n === 1 ? '' : 's'} of values in ${file}, `
		+ 'which is not open here. Drop it onto the page, or choose it with Import…, and run again.';
}

/**
 * The model as a run takes it.
 *
 * `raw` itself, or -- where the model keeps lists of values in a data file --
 * a copy with them read from the file the page holds. For `state.raw` the copy
 * is kept until the next edit or the next file: a run, a plan and a check may
 * all ask between two edits, and the copy holds every list. Callers copy it
 * again before changing it, as they copied `state.raw`. Throws, saying which
 * file to choose, where the page holds none that fits.
 */
let engineHeld = { raw: null, rev: -1, file: null, model: null };
function engineRaw(raw = state.raw, held = state.dataFile) {
	if (!linksOf(raw).length) return raw;
	const own = raw === state.raw;
	if (own && engineHeld.raw === raw && engineHeld.rev === state.rev && engineHeld.file === held) {
		return engineHeld.model;
	}
	if (!dataFileFits(held, raw)) {
		// Named for the strip, which heads a problem with it.
		const e = new Error(missingDataFile(raw));
		e.name = 'Data file';
		throw e;
	}
	const copy = structuredClone(raw);
	held.io.resolveFrom(copy, held.file);
	if (own) engineHeld = { raw, rev: state.rev, file: held, model: copy };
	return copy;
}

/**
 * A model as Apply checks it: with its lists read in where the page holds the
 * file it names, and otherwise with each link stood in for by a list of one
 * value -- what is checked is that the model loads, not its numbers, and a
 * model whose file is not here may still be edited. Never run.
 */
function checkableRaw(raw) {
	if (!linksOf(raw).length) return raw;
	if (dataFileFits(state.dataFile, raw)) return engineRaw(raw);
	const copy = structuredClone(raw);
	// A table's curves stood in for by the one its points give: a curve of
	// another length is no table's.
	for (const { spec, table, holder } of linksOf(copy)) {
		spec.values = table
			? [(Array.isArray(holder?.points) ? holder.points : []).map((p) => Number(Array.isArray(p) ? p[1] : p?.y))]
			: [0];
	}
	return copy;
}

/**
 * A data file read for `project`: its SHA-256 checked against the one the
 * model names, and every list the model links checked against it, so that a
 * file short of one is said now rather than at the first run.
 */
async function readModelDataFile(project, bytes, name) {
	const io = await import('../io/datalinks.js');
	const df = dataFileOf(project);
	const file = await io.readDataFile(bytes, { name, sha256: df?.sha256 ?? null });
	return heldDataFile(project, file, bytes, io);
}

/**
 * A data file that has been read, as the page holds it for `project`: every
 * list the model keeps in it checked against it, and the name the model gives
 * it kept beside its own (`named`: see `namesFile`).
 */
function heldDataFile(project, file, bytes, io) {
	io.checkFrom(project, file);
	return { name: file.name, named: namedDataFile(project) ?? file.name, sha256: file.sha256, file, bytes, io };
}

/**
 * Asks for the data file of a model being opened: resolves with the file
 * chosen, `'without'` to open the model without it, or null for not opening
 * it at all.
 */
function askForDataFile(project, fileName) {
	const n = linksOf(project).length;
	let named = 'its data file';
	try { named = dataFileName(dataFileOf(project)?.path ?? '') || named; } catch { /* named as above */ }
	return new Promise((resolve) => {
		let answered = false;
		const answer = (v) => { if (!answered) { answered = true; resolve(v); } };
		const modal = openModal({
			info: dialogInfo('data-file'),
			title: 'The model’s data file',
			subtitle: fileName,
			onClose: () => answer(null),
			build: (body) => {
				body.append(el('p', { className: 'datafile-say' },
					`This model keeps ${n.toLocaleString('en-US')} list${n === 1 ? '' : 's'} of values in `,
					el('code', {}, named), ', beside the model file. Choose that file to open the model '
					+ 'with them; without it the model opens, and runs wait for it.'));
				const choose = el('button', { type: 'button', className: 'primary' }, `Choose ${named}…`);
				choose.addEventListener('click', () => {
					pickFile((f) => { answer(f); modal.close(); }, '.h5,.hdf5,.he5');
				});
				const without = el('button', { type: 'button', className: 'ghost' }, 'Open without it');
				without.addEventListener('click', () => { answer('without'); modal.close(); });
				body.append(el('div', { className: 'pdf-foot' },
					el('span', { className: 'pdf-note' }, 'Dropping the model and its data file together opens both.'),
					without, choose));
			},
		});
	});
}

/**
 * The data file to open a linked model with: one given beside it (dropped
 * together, or in the same archive), the one the page holds where it fits, or
 * one asked for. Null when the model opens without one; `undefined` when the
 * open was abandoned.
 */
async function dataFileForOpen(project, fileName, { given = null, entry = null } = {}) {
	if (!linksOf(project).length) return null;
	if (entry) return readModelDataFile(project, entry.bytes, dataFileName(entry.name));
	if (given) return readModelDataFile(project, new Uint8Array(await given.arrayBuffer()), given.name);
	if (dataFileFits(state.dataFile, project)) return state.dataFile;
	endOpening();
	const picked = await askForDataFile(project, fileName);
	if (picked == null) return undefined;
	if (picked === 'without') return null;
	await showOpening('read', picked.name);
	return readModelDataFile(project, new Uint8Array(await picked.arrayBuffer()), picked.name);
}

/** A data file given for the model that is open, which names it. */
async function attachDataFile(bytes, name) {
	const still = whileOpen();
	const held = await readModelDataFile(state.raw, bytes, name);
	if (still()) holdModelDataFile(held);
}

/** The data file of the open model, read and checked, held from now on. */
function holdModelDataFile(held) {
	state.dataFile = held;
	// Everything worked out from the model without its lists -- the scan's
	// "not open here", which held Run back, the plan of a sample -- is worked
	// out again.
	state.rev += 1;
	clearError();
	rescanProblems({ rail: false });
	renderEditorViews();
	if (state.tab === 'model') renderModelEditor();
	const n = linksOf(state.raw).length;
	flash(`${held.name}: the model's ${listsOfValues(n)} ${n === 1 ? 'is' : 'are'} read from it.`, 'info');
}

/** A data file asked for with the page's own picker: never settles if the chooser is closed without one. */
function pickDataFile() {
	return new Promise((resolve) => { pickFile(resolve, '.h5,.hdf5,.he5'); });
}

/** How many lists of values, in words. */
function listsOfValues(n) {
	return `${n.toLocaleString('en-US')} list${n === 1 ? '' : 's'} of values`;
}

/**
 * The Model section's line for the data file the model keeps its lists of
 * values in: which file, how many lists, and whether it is open here -- with
 * **Choose…** to give the model its file, or another that holds every one of
 * its lists, and **Write them into the model** to keep them in the model
 * itself. Null for a model that keeps none.
 */
function dataFileRow(raw, n = linksOf(raw).length, held = n > 0 && namesFile(raw, state.dataFile)) {
	if (!n) return null;
	const name = namedDataFile(raw);
	const choose = el('button', {
		type: 'button', className: `sb-action sb-datafile-choose ${held ? 'ghost' : 'primary'}`,
		title: held
			? 'Take the lists from another file, which has to hold every one of them where the model says.'
			: `Choose ${name ?? 'the file'}: the lists are read from it, and runs go.`,
	}, held ? 'Choose another…' : `Choose ${name ?? 'it'}…`);
	choose.addEventListener('click', () => { chooseModelDataFile(); });
	const write = el('button', {
		type: 'button', className: 'ghost sb-action sb-datafile-write', disabled: !held,
		title: held
			? 'Read every list into the model itself, which then names no data file.'
			: 'The lists are in the file, which has to be open first.',
	}, 'Write them into the model');
	write.addEventListener('click', () => { writeListsIntoModel(); });
	return el('div', { className: 'field-stack model-datafile' },
		el('label', {}, 'Data file'),
		el('p', { className: `model-datafile-name${held ? '' : ' is-missing'}` },
			el('code', {}, name ?? 'none named'), held ? '' : ' — not open here'),
		el('p', { className: 'hint model-datafile-what' },
			`${listsOfValues(n)} kept in it${held ? ', and read from it here.' : '. Runs wait for it.'}`),
		el('div', { className: 'model-datafile-actions' }, choose, write));
}

/**
 * What the Model section's heading says of the data file while the section is
 * folded: its name, and that it is not open here where it is not. Null for a
 * model that keeps no lists in one.
 */
function dataFileBadge(raw, n = linksOf(raw).length, held = n > 0 && namesFile(raw, state.dataFile)) {
	if (!n) return null;
	const name = namedDataFile(raw) ?? 'its data file';
	return {
		text: held ? name : `${name} · not open`,
		title: `${listsOfValues(n)} kept in ${name}, which is ${held ? 'open here' : 'not open here: runs wait for it'}.`,
		missing: !held,
	};
}

/**
 * **Choose…** on the Model section's data file line: the file the model names
 * -- by its SHA-256, or, where the model gives none, whatever it is called --
 * held as *Use it* holds it; or another file that holds every list the model
 * keeps, where the model says they are, which the model takes its lists from
 * instead once it is asked.
 */
async function chooseModelDataFile() {
	const still = whileOpen();
	const picked = await pickDataFile();
	if (!still()) return;
	flash(`Reading ${picked.name}…`, 'info');
	try {
		const bytes = new Uint8Array(await picked.arrayBuffer());
		const io = await import('../io/datalinks.js');
		const file = await io.readDataFile(bytes, { name: picked.name });
		if (!still()) return;
		let df = null;
		try { df = dataFileOf(state.raw); } catch { df = null; }
		if (df && (!df.sha256 || df.sha256 === file.sha256)) {
			holdModelDataFile(heldDataFile(state.raw, file, bytes, io));
			return;
		}
		const next = { path: picked.name, sha256: file.sha256 };
		io.checkFrom({ ...state.raw, data_file: next }, file);
		const raw = state.raw;
		const n = linksOf(raw).length;
		if (!await askToTakeListsFrom(picked.name, df ? dataFileName(df.path) : null, n)) return;
		if (state.raw !== raw) return;
		raw.data_file = next;
		state.dataFileAside = state.dataFile;
		state.dataFile = { name: picked.name, named: picked.name, sha256: file.sha256, file, bytes, io };
		if (!modelChanged({ label: `Take the lists from ${picked.name}` })) return;
		flash(`${picked.name} is the model's data file now: its ${listsOfValues(n)} ${n === 1 ? 'is' : 'are'} read from it.`, 'info');
	} catch (e) {
		showError(errorParts(e, 'Data file'));
	}
}

/**
 * Asks whether the model takes its lists from `name`, a file other than the
 * one it names (`was`, or null where it names none): resolves with the answer.
 */
function askToTakeListsFrom(name, was, n) {
	return new Promise((resolve) => {
		let answered = false;
		const answer = (v) => { if (!answered) { answered = true; resolve(v); } };
		const modal = openModal({
			info: dialogInfo('data-file'),
			title: `Take the lists from ${name}?`,
			onClose: () => answer(false),
			build: (body) => {
				body.append(el('p', { className: 'datafile-say' }, was
					? `${name} is not the data file this model was saved with, ${was}, but it holds every one of the `
						+ `model’s ${listsOfValues(n)} where the model says they are. Taken from it, the model names `
						+ `${name} as its data file, and every run reads the lists from it.`
					: `The model keeps ${listsOfValues(n)} in a data file and names none. ${name} holds every one `
						+ 'of them where the model says they are: taken from it, the model names it as its data file.'));
				const no = el('button', { type: 'button', className: 'ghost' }, 'Cancel');
				no.addEventListener('click', () => { answer(false); modal.close(); });
				const yes = el('button', { type: 'button', className: 'primary' }, `Take them from ${name}`);
				yes.addEventListener('click', () => { answer(true); modal.close(); });
				body.append(el('div', { className: 'pdf-foot' },
					el('span', { className: 'pdf-note' }, 'Undo puts the model back on the file it named.'), no, yes));
			},
		});
	});
}

/**
 * **Write them into the model**, on the Model section's data file line: every
 * list the model keeps in its data file read into the model itself, which then
 * names no file. The same numbers, so nothing runs again and the results stay
 * the model's; asked first, saying what it costs, since a value written out
 * takes twenty to thirty-four bytes of the project file.
 */
async function writeListsIntoModel() {
	const raw = state.raw;
	const held = state.dataFile;
	if (!dataFileFits(held, raw)) return;
	const next = structuredClone(raw);
	try {
		held.io.resolveFrom(next, held.file);
	} catch (e) {
		showError(errorParts(e, 'Data file'));
		return;
	}
	delete next.data_file;
	// The walk is the same on both, so a list of one is the list of the other
	// at the same place.
	const read = [...listsOf(next)];
	const lists = [];
	let numbers = 0;
	[...listsOf(raw)].forEach((l, i) => {
		if (!isLink(l.spec.values)) return;
		const v = read[i].spec.values;
		numbers += l.table ? v.reduce((s, row) => s + row.length, 0) : v.length;
		lists.push([l.spec, v]);
	});
	const before = JSON.stringify(raw, null, 2).length;
	const after = JSON.stringify(next, null, 2).length;
	if (!await askToWriteListsIn(held.name, lists.length, numbers, before, after)) return;
	if (state.raw !== raw || !dataFileFits(held, raw)) return;
	for (const [spec, v] of lists) spec.values = v;
	delete raw.data_file;
	modelChanged({ layoutOnly: true, label: 'Write the lists into the model' });
	flash(`The model holds its ${listsOfValues(lists.length)} itself now, ${numbers.toLocaleString('en-US')} `
		+ `numbers: it no longer needs ${held.name}.`, 'info');
}

/** Asks whether to write the lists into the model, saying what it comes to: resolves with the answer. */
async function askToWriteListsIn(name, n, numbers, before, after) {
	const { MAX_INFLATED } = await import('../io/inflate.js');
	const size = (b) => (b >= 1048576 ? `${(b / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} kB`);
	return new Promise((resolve) => {
		let answered = false;
		const answer = (v) => { if (!answered) { answered = true; resolve(v); } };
		const modal = openModal({
			info: dialogInfo('data-file'),
			title: 'Write the lists into the model?',
			onClose: () => answer(false),
			build: (body) => {
				body.append(el('p', { className: 'datafile-say' },
					`Every one of the model’s ${listsOfValues(n)}, ${numbers.toLocaleString('en-US')} numbers, is `
					+ `read from ${name} into the model, which then names no data file. Its project file grows from `
					+ `${size(before)} to ${size(after)}, and undo, the draft kept in this browser and every save `
					+ 'grow with it.'));
				if (after > MAX_INFLATED) {
					body.append(el('p', { className: 'datafile-say pdf-warn' },
						`That is more than this page unpacks from a .zip or a .json.gz (${size(MAX_INFLATED)}): saved `
						+ 'so, the model would not open here again. Saved as .json it opens, slowly.'));
				}
				const no = el('button', { type: 'button', className: 'ghost' }, 'Cancel');
				no.addEventListener('click', () => { answer(false); modal.close(); });
				const yes = el('button', { type: 'button', className: 'primary' }, 'Write them in');
				yes.addEventListener('click', () => { answer(true); modal.close(); });
				body.append(el('div', { className: 'pdf-foot' },
					el('span', { className: 'pdf-note' }, 'The same numbers: nothing has to run again.'), no, yes));
			},
		});
	});
}

/**
 * The data file the distribution editor takes a list from (./pdfeditor.js,
 * `setDataFileAccess`): for a model that keeps lists in one, that file and
 * no other -- or, where the page does not hold it, its name to ask for it by;
 * for a model that keeps none, the one the page holds, if it holds one.
 */
function linkableDataFile() {
	const raw = state.raw;
	const held = state.dataFile;
	if (linksOf(raw).length) {
		if (dataFileFits(held, raw)) return { file: listFile(held, true), wants: null, only: true };
		return { file: null, wants: namedDataFile(raw) ?? 'its data file', only: true };
	}
	return { file: held ? listFile(held, namesFile(raw, held)) : null, wants: null, only: false };
}

/** A data file the page holds, as the distribution editor takes a list from it. */
function listFile(held, theModels) {
	held.sources ??= listSources(held.file.datasets);
	return {
		name: held.name,
		sources: held.sources,
		theModels,
		read: (link, where) => held.io.valuesFromFile(held.file, link, where),
		held,
	};
}

/**
 * A data file chosen in the distribution editor: for a model that keeps lists
 * in one, its own, read and held as *Use it* holds it; for a model that keeps
 * none, any HDF5 file, held by the editor alone until a list is taken from it
 * (`adoptLinkFile`).
 */
async function chooseLinkFile() {
	const picked = await pickDataFile();
	flash(`Reading ${picked.name}…`, 'info');
	const bytes = new Uint8Array(await picked.arrayBuffer());
	if (linksOf(state.raw).length) {
		await attachDataFile(bytes, picked.name);
		return linkableDataFile().file;
	}
	const io = await import('../io/datalinks.js');
	const file = await io.readDataFile(bytes, { name: picked.name });
	const held = { name: picked.name, named: picked.name, sha256: file.sha256, file, bytes, io };
	return listFile(held, namesFile(state.raw, held));
}

/**
 * A list taken in the distribution editor from a file the model does not name
 * yet: the file becomes the model's data file, in the same edit as the list --
 * named by its name, which is all a page knows of where it is, and by its
 * SHA-256.
 */
function adoptLinkFile(file) {
	const held = file?.held;
	if (!held) return;
	if (!namesFile(state.raw, held)) state.raw.data_file = { path: held.name, sha256: held.sha256 };
	state.dataFile = held;
}

/**
 * Whether the model that is open as this is called is open still: for what takes a
 * while -- a file read or written, a question asked, a library fetched -- and then does
 * something to the model, or ties something to it. Edits, undo and Apply on the JSON tab
 * leave it the model it was; opening another does not.
 *
 * @returns {() => boolean}
 */
function whileOpen() {
	const { opened } = state;
	return () => state.opened === opened;
}

/**
 * How many times a model has been asked for, by any of the ways there are.
 *
 * Reading a file, fetching an example or a draft, and asking for a data file take a
 * while, and another model may be asked for meanwhile. The last one asked for is the one
 * that is opened, whichever is there first: one that took longer does not take the place
 * of what was asked for after it.
 */
let openings = 0;

/** One more: the one that was on its way is overtaken, and the bar that said how far it had come goes. */
function nextOpening() {
	endOpening();
	return ++openings;
}

/**
 * Begins an opening that waits for something.
 *
 * @returns {{overtaken: () => boolean, landed: () => void, show: (stage: string, name?: string) => Promise<void>|null, end: () => void}}
 *   whether another has been asked for since; what says that this one is on screen, which
 *   `setModel` counts as one more; and its bar, which it has for as long as it is the last
 */
function beginOpening() {
	let mine = nextOpening();
	const overtaken = () => openings !== mine;
	return {
		overtaken,
		landed: () => { mine = openings; },
		show: (stage, name) => (overtaken() ? null : showOpening(stage, name)),
		end: () => { if (!overtaken()) endOpening(); },
	};
}

function setModel(raw, source) {
	nextOpening();
	// Made ready before anything of the model that is open is let go of: one
	// that cannot be got this far leaves it as it was.
	//
	// An older file spells its keys in camelCase. Rename them here, on the way
	// in, so the editor -- and the JSON tab -- only ever show one spelling.
	raw = ed.migrateKeys(raw);
	ed.materialiseShorthand(raw);
	sayTimes(raw, () => new Project(structuredClone(raw)).timeGrid());
	ed.syncDerivedUnits(raw);
	qa.renewStamps(raw);
	ed.autoLayout(raw);
	// The model about to be replaced, put aside first where it is worth
	// keeping -- edited since it was opened, or from anywhere but the example
	// list or New as they come. Worked out before anything below forgets it:
	// the undo history is what says whether it was edited. With what is being
	// typed in it: a file dropped on the page leaves the keyboard in its box.
	takeTyped(document.body);
	const leaving = leavingModel();
	const leftTitle = state.raw ? modelTitle(state.raw, modelSource) : '';
	const leftResults = state.results;
	// The data file a model keeps its lists of values in: the one it was
	// opened with, or the one the page already holds where it is the file this
	// model names -- and none for a model that keeps none, so that a file of
	// a thousand realisations is not held for a model that has no use for it.
	// Without one, the model opens and every run says which file to choose.
	// See ../domain/datalinks.js.
	const givenData = source?.dataFile ?? null;
	// The file it came from, where Save can write back to it, and whether it
	// holds changes that file does not: a draft restored, a model brought back.
	const { file: from = null, unsaved = false, typed = null, withRun = false } = source ?? {};
	if (source) {
		source = { ...source };
		delete source.dataFile;
		delete source.file;
		delete source.unsaved;
		delete source.typed;
		delete source.withRun;
	}
	state.dataFile = givenData ?? (dataFileFits(state.dataFile, raw) ? state.dataFile : null);
	state.dataFileAside = null;
	const box = $('#import-report');
	if (box) box.hidden = true;
	// What a notice offers to open is the last model's, and this one is no
	// longer on its way.
	const over = (one) => one.act || one.text === STILL_COMING;
	if (notices.some(over)) showNotices(notices.filter((one) => !over(one)));
	noteModelSource(source);
	if (!modelSource.link) clearLinkAddress();
	// A new model opens at its top level, whatever the last one was showing.
	graph?.setSystem('');
	state.raw = raw;
	followPicks();
	// The model it replaces, kept: before anything of the new one is drawn, for
	// one that a view of the page cannot draw took the other with it otherwise,
	// unsaved and without a word.
	let offer = null;
	if (leaving) {
		const entry = asideStore.put(leaving);
		const became = { id: entry.id, again: null };
		asideIds.set(leaving.opened, became);
		asideNow.set(entry.id, became);
		offer = { id: entry.id, title: entry.title, by: sourceWords(source) };
	}
	// What this one is, before it is drawn as well: its file, its history and what
	// it was opened as. Said after the views, one that could not be drawn stood
	// over the steps of the other, which Undo offered and could not take back.
	//
	// A different model is not the file the last one was in: it is the file it
	// came with, or none, and then the first Save asks where.
	state.fileHandle = from?.handle ?? null;
	state.fileStamp = from?.stamp ?? (from?.handle ? NOT_KNOWN : null);
	state.selection = null;
	// The multiple selection too. It is reconciled against the new model by
	// name, so blocks that happened to share a name with the last model's
	// arrived already selected -- and Del acted on them. Nor are they what was
	// cut out of the last one, which a Paste would move.
	state.picked = [];
	clearPendingCut();
	// The model as it is actually shown, its units worked out and its blocks
	// laid out: undoing the first edit made to a file must not also take back
	// the tidying that opening it did.
	undoStack.reset(state.raw, viewNow());
	// Nothing to write yet: a model that has just been opened is the model in
	// the file it came from, and a "you have unsaved changes" dot over work
	// nobody has touched is a dot that means nothing. The first edit moves the
	// text past this and the mark appears.
	state.savedText = unsaved ? null : undoStack.cur;
	// The model as opened, for the version report: one string, kept until
	// the next file replaces it. The undo stack holds the same information
	// as a chain of diffs, but walking two hundred of them back over a
	// megabyte of model to answer "what have I changed since I opened this"
	// is the wrong price for a question a reviewer asks once a session.
	//
	// The undo stack's own text: it was written a line above from the same
	// model, and a second stringify was 60 ms and another copy of the model
	// in memory on the largest imported assessment.
	state.opened = {
		text: typeof undoStack.cur === 'string' ? undoStack.cur : JSON.stringify(state.raw),
		label: modelSource?.example ? `the example ${modelSource.example}` : (modelSource?.label ?? UNTITLED),
	};
	state.locked = qa.lockedCopies(state.raw);
	renderUndoButtons();
	asideOffer = offer;
	renderAsideOffer();
	renderAsidePicker();
	// A new document is a new revision. Everything that caches anything about
	// the model is keyed on this counter -- the generated Jacobian and its
	// check on the page, the built system the worker keeps for them -- and
	// opening a file used to leave it alone, so those caches went on answering
	// for the model that had just been closed. The rest of this function
	// clears what it knows about by hand; the counter is what covers the rest.
	state.rev += 1;
	// A model with no results is not up to date, whatever the last one was.
	// `dirty` means "there is a run owing", and nothing owes a run more than a
	// model that has never had one -- it is what puts the dot on Run, and what
	// switching auto-run on asks before deciding whether to start.
	state.dirty = true;
	// Which lines the chart draws through a sample, back to this model's own
	// default: the median always, and the mean where the file asks for it.
	state.chartLines = { median: true, mean: !!state.raw?.simulation?.show_mean, single: false };
	// A different model is a different document: having asked to lay out one
	// large one is not asking for the next.
	modelEditor.opened = false;
	modelEditor.text = null;
	modelEditor.moved = false;
	// A text edited and not applied when this model was left, in the
	// arrangement it was typed in.
	modelEditor.carried = typedText(raw, typed);
	if (modelEditor.carried !== null) {
		modelEditor.moved = !!typed.moved;
		jsonFiled = !!typed.filed;
		$('#json-filed').checked = jsonFiled;
	}
	// An export or a report waiting for a series of its run, or for its
	// realisations, hears that none will come: the page takes no more of them.
	letGoOf(state.results, CLOSED);
	letSampleGo(CLOSED);
	state.results = null;
	state.resultsModel = null;
	// The runs an assessment stored belong to the file they came in with, and
	// the file that brought them sets them again after this. The ones kept or
	// opened beside stay: they are what this model is to be compared with.
	dropModelsBesideRuns();
	// The app's controls stood where this session had put them on the model
	// just closed; the one arriving starts at its own values, on its first
	// page, with nothing selected in the designer.
	state.appSession.values.clear();
	state.appSession.views.clear();
	state.appSession.time = {};
	state.preview = null;
	state.runPreview = null;
	state.probPreview = null;
	state.probApp = false;
	resetDesigner();
	forgetInputs();
	// The steps to a first model go on with a new one, and not with any other.
	state.steps = state.steps && source?.blank ? { looked: false, done: false } : null;
	state.selected = [];
	state.prevLabels = null;
	state.pickNames.clear();
	// Nor is the answer of a question about the last one, over the tree of this.
	forgetQuery();
	// How the last model's blocks were drawn, and the window its axes were
	// set to, are about blocks and numbers this one may not have. How the
	// chart is laid out and what the legend says are the reader's, and stay.
	state.chartOpts.split = new Map();
	state.chartOpts.fixed = null;
	state.chartOpts.view = null;
	state.chartOpts.lastView = null;
	state.chartOpts.preset = null;
	chart?.setFixed(null);
	state.pivot.rows = null;
	state.pivot.cols = null;
	// Another model's rows, in the order they are picked.
	state.tableSort = { peaks: null, pivot: null };
	// The scenarios run beside the last model's, and their workers: a
	// different model has its own scenarios, if any, and runs none of them
	// until asked.
	stopScenarios({ all: true });
	state.scenarioChoice = [];
	state.hiddenScenarios.clear();
	// The bands, and the sample they were drawn from. `currentProb` would
	// refuse them anyway once the revision moves, but a model that is *gone*
	// should not leave a megabyte of another model's realisations behind it,
	// nor a worker holding the matrix they came from -- and the belt-and-
	// braces matters here, because every way this is read has at some point
	// been a way it was read wrongly.
	state.prob = null;
	state.probRunning = false;
	state.sensFor = null;
	state.distFor = null;
	state.tornado = null;
	state.gsa = null;
	state.sweep = null;
	state.sweepSetup = null;
	state.sweepVariables = null;
	state.optSetup = null;
	state.optNames.clear();
	state.dydp = null;
	// The fingerprint of the last run's model: a different file is never a
	// re-evaluation of this one, whatever the two happen to hash to.
	state.integrationKey = null;
	state.runKey = null;
	state.lastSolveMs = 0;
	// Once nothing of it is on show any more, which its end would draw again.
	endRunOfLeftModel(leftTitle, leftResults);
	// The chart's filter is about the model that has just been closed. Its
	// kind and index chips are ticked by *name*, and a name that means
	// something in one model usually means nothing in the next -- so a filter
	// carried across showed an empty picker for a model with plenty in it,
	// with the chip that emptied it scrolled out of sight above.
	state.pick.query = '';
	state.pick.kinds.clear();
	state.pick.indices.clear();
	state.pick.sample = false;
	state.pickOpen = null;
	state.pickChips = MAX_PICK_CHIPS;
	state.tableRows = TABLE_ROWS;
	// And what the chart pane shows is about that model too. It was left as
	// it stood until the new model's run finished, which on a model that
	// takes a minute to solve was a minute of the old model's picker, filter
	// and legend under the new model's name.
	clearResultsViews();
	// Which sub-systems and groups were open is a fact about the model just
	// closed.
	state.matrixOpen.clear();
	// All of them: a form over the model just closed has nothing to say about
	// the one arriving, however deep it was stacked.
	closeAllModals();
	state.settingsFor = null;
	state.trail = { seen: [], at: -1, moving: false };
	// The tree opens at the top level again: which sub-systems were open is a
	// fact about the model that has just been closed.
	resetFolds(state.tree);
	// This is what the tab is working on now. Written without waiting for an
	// edit: a file opened and then refreshed away is offered back too.
	draftKeeper.note();
	renderEditorViews();
	// The JSON tab's text only for the JSON tab: laid out indented it is twice
	// the model, and selecting the tab writes it. Opening a large model wrote
	// it for nobody -- 90 ms and 46 MB on that assessment.
	if (state.tab === 'model') renderModelEditor();
	markTyped();
	renderSaveButton();
	// The pane may not have its final size yet on first paint.
	requestAnimationFrame(() => graph?.fit());
	// Built once, for the values at the start, which is also what finds the
	// faults a scan cannot see: see `noteBuildProblem`. Scheduled, so the
	// order against the scan below does not matter.
	forgetFindings();
	recheckBuild();
	// Same reason as `setModel`: a file, or an example, can arrive with
	// something wrong in it, and the strip is where that is said.
	rescanProblems();
	// Only if the switch says so. Opening a file used to start a solve
	// whatever `auto-run` was set to, which on a model of ten thousand states
	// is half a minute of a page that cannot be stopped doing something
	// nobody asked it for. With the switch off the chart says there are no
	// results yet and offers the button -- unless it was pressed while this
	// model was on its way, which is a run asked for.
	// Nor where the file brings a run of it, which is what is to be shown.
	const asked = runOnArrival;
	runOnArrival = false;
	if ((state.autoRun && !withRun) || asked) runSimulation(asked ? { manual: true } : {});
	else renderStaleness();
	// A model opened while an app was running on its own -- a file dropped on
	// it -- is the app to show now, if it has one; if not, the editor is back,
	// since there is nothing else to show.
	if (state.appSession.mode === 'run') {
		if (apps.hasApp(state.raw)) {
			resetAppRun(0);
			drawAppRun();
			if (!appResultsFit() && apps.readApp(state.raw)?.run !== 'button') runApp();
		} else {
			leaveAppRun();
			flash('The model just opened has no app, so here is the editor.', 'info');
		}
	}
	// The line that offers the model it replaced: last, so that nothing above
	// has taken it down as it rendered.
	if (offer && asideOffer !== offer) { asideOffer = offer; renderAsideOffer(); }
	renderAsidePicker();
	// An arrow in a file may be over a list neither of its ends has, and is
	// given the ones they share; there is no undo of an opening.
	sayValuesGone('What it was opened from still has them.');
}

/**
 * The model in the tab as an entry to put aside, or null when it is not
 * worth keeping: see `worthPuttingAside` in ./aside.js.
 */
function leavingModel() {
	if (!state.raw) return null;
	const typed = typedNow();
	if (!aside.worthPuttingAside({ edited: undoStack.canUndo || !!typed, source: modelSource })) return null;
	let text;
	try { text = JSON.stringify(state.raw); } catch { return null; }
	return {
		text, title: modelTitle(state.raw, modelSource), label: modelSource?.label ?? '',
		unsaved: isUnsaved(), handle: state.fileHandle, stamp: state.fileStamp, typed, opened: state.opened,
	};
}

/** What a model is called in the list and on the line: its name, or where it came from. */
function modelTitle(raw, source) {
	const name = String(raw?.name ?? '').trim();
	if (name) return name;
	if (source?.example) return exampleTitle(source.example);
	return source?.label ?? UNTITLED;
}

function exampleTitle(file) {
	return EXAMPLES.find((e) => e.file === file)?.title ?? file;
}

/** What took a model's place, as the line says it. */
function sourceWords(source) {
	if (source?.example) return `the example ${exampleTitle(source.example)}`;
	if (source?.blank || source?.label === 'New model') return 'a new model';
	if (source?.link) return 'the model from the link';
	return shortName(source?.label ?? UNTITLED);
}

/**
 * The line above the tabs: the model just put aside, and the way back to it.
 * One line, beside the draft's offer and in its form, and gone as soon as
 * it is answered or the model that replaced it is edited -- the model stays
 * in the list at the top either way.
 */
function renderAsideOffer() {
	const bar = $('#aside-offer');
	if (!bar) return;
	const o = asideOffer;
	if (!o) { bar.replaceChildren(); bar.hidden = true; return; }
	const back = el('button', { type: 'button', className: 'primary' }, 'Bring it back');
	back.addEventListener('click', () => bringBack(o.id));
	const away = el('button', { type: 'button', className: 'ghost' }, 'Dismiss');
	away.addEventListener('click', () => { asideOffer = null; renderAsideOffer(); });
	bar.replaceChildren(
		el('span', { className: 'draft-what' },
			el('b', {}, shortName(o.title)),
			o.only ? ` was put aside when ${o.by} took its place, but in this window only: ${o.only}. To keep it, bring it back and save it to a file.`
				: ` was put aside when ${o.by} took its place \u2014 it is under Put aside in the list at the top.`),
		back, away);
	bar.hidden = false;
}

/**
 * The list at the top, under its own heading: the models put aside, and those
 * windows that are gone were working on, newest first, each with how long ago.
 * Choosing one brings it back.
 */
function renderAsidePicker() {
	// What has gone from the list, brought back or deleted, is offered no more.
	if (asideOffer && !asideStore.list().some((e) => e.id === asideOffer.id)) { asideOffer = null; renderAsideOffer(); }
	if (draftOffered && !draftsLeft.some((d) => d.id === draftOffered)) endDraftOffer();
	const sel = $('#example');
	if (!sel) return;
	$('#aside-group')?.remove();
	const kept = keptModels();
	if (!kept.length) return;
	const group = el('optgroup', { id: 'aside-group', label: 'Put aside' });
	for (const e of kept) {
		group.append(el('option', { value: e.value, title: e.title },
			`${shortName(e.title, 26)} \u00b7 ${autosave.howLongAgo(e.at)}`));
	}
	sel.append(group);
	// Rebuilt, the list goes on naming the model that is loaded.
	noteModelSource(modelSource);
}

/** What is under *Put aside*, newest first: `{ value, title, at }`, the value as the list has it. */
function keptModels() {
	return [
		...asideStore.list().map((e) => ({ value: `aside:${e.id}`, title: e.title, at: e.at })),
		...draftsLeft.map((d) => ({ value: `draft:${d.id}`, title: draftTitle(d), at: d.at })),
	].sort((a, b) => b.at - a.at);
}

/** What a draft is called; one from before drafts had titles has the name of where it came from. */
const draftTitle = (d) => String(d.meta.title || d.meta.label || UNTITLED);

/** One of the list's under *Put aside*, brought back, by its value there. */
function bringBackKept(value) {
	const [kind, id] = [value.slice(0, value.indexOf(':')), value.slice(value.indexOf(':') + 1)];
	if (kind === 'aside') { bringBack(id); return; }
	const d = draftsLeft.find((x) => x.id === id);
	if (d) bringBackDraft(d);
}

/**
 * A model put aside, brought back: taken out of the list and opened as it
 * was, which puts the model it replaces aside in its turn. The browser goes on
 * keeping it there until it is kept as this page's draft, which of a large one
 * takes some seconds: a page loaded again meanwhile finds it in the list.
 */
function bringBack(id) {
	const entry = asideStore.take(id);
	if (!entry) {
		flash('That model is no longer kept.', 'warn');
		renderAsidePicker();
		return;
	}
	let raw;
	try {
		raw = JSON.parse(entry.text);
	} catch {
		flash(`${entry.title} could not be read back.`, 'warn');
		renderAsidePicker();
		return;
	}
	setModel(raw, {
		label: entry.label || entry.title, broughtBack: true, unsaved: entry.unsaved, typed: entry.typed,
		file: entry.handle ? { handle: entry.handle, stamp: entry.stamp } : null,
	});
	const became = asideNow.get(id);
	if (became) became.again = state.opened;
	asideNow.delete(id);
	draftKeeper.keep().then((kept) => { if (kept) asideStore.remove(id); });
	flash((asideOffer
		? `${entry.title} is back, and ${asideOffer.title} was put aside in its place.`
		: `${entry.title} is back.`) + typedBack(), 'info');
	lookAtItsFile();
}

/**
 * A draft brought back into this window, whose own it is from then on.
 *
 * @returns {Promise<boolean>} whether it could be
 */
async function bringBackDraft(d) {
	const opening = beginOpening();
	const title = draftTitle(d);
	let raw = null;
	try {
		await opening.show('read', title);
		const text = await drafts.read(d.id);
		raw = text ? JSON.parse(text) : null;
		await opening.show('setup', title);
	} catch {
		raw = null;
	}
	// It stays in the list, where another model was asked for after it.
	if (opening.overtaken()) return true;
	draftsLeft = draftsLeft.filter((x) => x.id !== d.id);
	if (!raw) {
		endOpening();
		flash(`${title} is no longer kept.`, 'warn');
		renderAsidePicker();
		return false;
	}
	// The window it came from may still be open, where this one is a copy of it.
	if (!d.open) drafts.takeOver(d.id);
	const unsaved = d.meta.unsaved !== false;
	try {
		setModel(raw, {
			label: d.meta.label || title, restored: true, unsaved, typed: d.meta.typed ?? null,
			file: d.handle ? { handle: d.handle, stamp: d.meta.stamp ?? null } : null,
		});
	} finally {
		endOpening();
	}
	flash((!unsaved ? `${title} is open again.`
		: d.handle ? `Restored ${title}. Its last changes are not in ${d.handle.name} yet: Save writes them there.`
			: `Restored ${title}. It has changes that are in no file — use Save… for that.`) + typedBack(), 'info');
	lookAtItsFile();
	return true;
}

/**
 * Whether the file the model is in has been written to by somebody else -- a
 * script, a colleague on the same drive, another window of the tool -- since this
 * page last read or wrote it. Looked at as a model is brought back, which may have
 * been away for a day, and as the window comes to the front: what is on screen is
 * then in no file, and is said to be so, once for each writing, with the way to what
 * the file has now. Saving asks first in any case (`saveToFile`).
 *
 * Nothing is said where the browser has not been given leave to look, which it is
 * not asked for here.
 */
async function lookAtItsFile() {
	const { fileHandle: handle, fileStamp: was } = state;
	if (!handle || !was || was === fileToldOf) return;
	const still = whileOpen();
	const now = await stampNow(handle);
	// Read or written meanwhile by this page.
	if (!still() || state.fileHandle !== handle || state.fileStamp !== was || was === fileToldOf || !movedOn(was, now)) return;
	fileToldOf = was;
	const changed = isUnsaved();
	state.savedText = null;
	renderSaveButton();
	draftKeeper.note();
	flash(Number.isFinite(was.size)
		? `${handle.name} has been written to since, and no longer holds the model on screen${
			changed ? ', nor what it was before it was changed here' : ''}.`
		: `${handle.name} may hold something else than the model on screen: it is not known whether another window or `
			+ 'program has written to it.', 'warn', {
		label: `Open ${handle.name}`,
		run: async () => {
			const opening = beginOpening();
			try {
				openModelFile(await handle.getFile(), { handle, opening });
			} catch (e) {
				flash(e, 'warn');
			}
		},
	});
}

/** The stamp whose passing has been told of. */
let fileToldOf = null;

/** Said of a model that is back with a text on the JSON tab that was not applied. */
const typedBack = () => (modelEditor.carried !== null || jsonEd?.dirty() ? ' The edit on the JSON tab is there too, not applied yet.' : '');


// --- the app ------------------------------------------------------------------------

/*
  An app on the model: the App designer tab lays it out, and *Run app* shows it
  and nothing else. Its data and its rules are ../domain/apps.js and
  ../domain/appinputs.js, its drawing ./appdesigner.js, ./apprun.js and
  ./appwidgets.js. What is here is where it meets the rest of the page.

  **A run of the app is a preview.** Its controls' values are written into a
  copy of the model and that copy is run, exactly as *Run at these values*
  runs an optimiser's answer -- so the results are the page's ordinary
  results, the Chart and the Table show them with a line saying what they are
  at, the model keeps its own values, and a run whose integration those values
  do not reach is a re-evaluation rather than a solve. `state.preview` says
  what the run was at, and the results carry it (`preview` in
  `acceptResults`), which is how the app knows whether the numbers on screen
  are its own: `appResultsFit`.
*/

/** Where an input of the app stands: its value this session, or the model's. */
function appValueOf(target) {
	const key = appIn.targetKey(target);
	if (key && state.appSession.values.has(key)) return state.appSession.values.get(key);
	return appIn.modelValue(state.raw, target);
}

/** The results the app draws from: this model's, whatever they were run at. */
function appResults() {
	const r = state.results;
	if (!r || r.rev !== state.rev || r.replayed != null || !r.outputs?.length) return null;
	return {
		t: r.t,
		outputs: r.outputs,
		column: (i) => column(r, i),
		// For a part that writes a file of the run, which needs the whole of
		// what it writes: `column` hands back what has not arrived as NaN.
		ready: (indices) => ((!r.local && r.detached)
			? Promise.reject(new Error('The run on show is no longer held: run the model again, then save.'))
			: ensureColumns(r, indices)),
		// For a part that draws sums of the run's series -- a scene, a shape at a
		// time -- added up where the run is, and none of them brought here: see `groupSums`.
		sums: (groups) => groupSums(r, groups),
		sumsReady: (groups) => ((!r.local && r.detached)
			? Promise.reject(new Error('The run on show is no longer held: run the model again, then save.'))
			: groupSumsReady(r, groups)),
		// For a part that draws a chain by place, which no series of the run
		// holds, and one that draws what moves between a scene's shapes: see
		// `readingOf`.
		profile: (chain, nuclide, user) => readingOf(r, 'profile', { chain, nuclide: nuclide ?? null }, user),
		flows: (shapes, nuclide, user) => readingOf(r, 'scene-flows', { shapes, nuclide: nuclide ?? null }, user),
	};
}

/** What a part of the app says where the run it draws of has been let go of. */
const RUN_NOT_HELD = 'The run on show is no longer held: run the model again to see it here.';

/**
 * What a part of the app reads out of a run that no series of it holds, by
 * its kind: how it is worked out where the run is held, what the worker's
 * answer carries it in, and what is said where it cannot be.
 *
 *   profile      a chain by place, for a Profile part (./profileview.js): what
 *                each compartment of a transport, or each cell of a far-field
 *                path, holds of one nuclide (`chainProfile`)
 *   scene-flows  what moves between the shapes of a scene, for a Scene part
 *                that draws it as arrows (./sceneview.js; `sceneFlows`)
 *   scene-spread what each shape of a scene holds as a statistic of a sample,
 *                for a Scene part drawn by the spread: read of the sample, not
 *                of the run, and only by the worker that holds it (see
 *                `scene-spread` in ../worker/sim-worker.js)
 */
const READINGS = {
	profile: {
		work: chainProfile,
		field: 'profile',
		// Filed under the nuclide it turned out to be of as well as under the
		// one asked for, which may have been none: the part asks for that one
		// from now on, and should find what it has.
		also: (question, data) => ({ chain: question.chain, nuclide: data.nuclide ?? null }),
		failed: 'The chain could not be read.',
		gone: RUN_NOT_HELD,
	},
	'scene-flows': {
		work: sceneFlows,
		field: 'flows',
		also: null,
		failed: 'What moves between the shapes could not be worked out.',
		gone: RUN_NOT_HELD,
	},
	'scene-spread': {
		work: null,
		field: 'spread',
		also: null,
		failed: 'The spread on the shapes could not be worked out.',
		gone: 'The realisations are no longer held: sample the spread again.',
	},
};

/**
 * A reading of a run, for a part of the app: asked of whoever holds the run
 * -- the worker, or the results themselves where they are in this thread --
 * once for a question, and drawn when it arrives: until then it is `pending`,
 * and `done` is a promise kept when it is not. Kept with the run for as long
 * as a part reads it and no longer: a reading is megabytes, and a viewer who
 * steps through twenty nuclides should hold one of them, not twenty. `user`
 * is the part that asks, which reads one thing at a time; what it read before
 * is let go of when nobody else reads it.
 *
 * @param {string} kind  one of `READINGS`
 * @param {object} question  what is asked, written as the worker is asked it
 * @returns {{data: object|null, error: string|null, pending: boolean, done: Promise<void>}}
 */
function readingOf(r, kind, question, user) {
	const store = (r.readings ??= { byKey: new Map(), ofUser: new Map() });
	const key = `${kind}\u0000${JSON.stringify(question)}`;
	let entry = store.byKey.get(key);
	const was = store.ofUser.get(user);
	if (was && was !== entry) {
		was.users.delete(user);
		if (!was.users.size) for (const k of was.keys) store.byKey.delete(k);
	}
	if (!entry) {
		let settle;
		entry = {
			kind, data: null, error: null, pending: true, users: new Set(), keys: [key], question,
			done: new Promise((kept) => { settle = kept; }),
		};
		entry.settle = settle;
		store.byKey.set(key, entry);
		askReading(r, entry, key, kind, question);
	}
	entry.users.add(user);
	store.ofUser.set(user, entry);
	return entry;
}

/** The readings of `r` still on their way when it was let go of: each says so, as one asked for after that does. */
function endReadings(r) {
	for (const entry of new Set(r.readings?.byKey.values() ?? [])) {
		if (!entry.pending) continue;
		entry.pending = false;
		entry.error = READINGS[entry.kind].gone;
		entry.settle();
	}
}

/** Asks for one reading: of the worker that holds the run, or of the results where they are here. */
function askReading(r, entry, key, kind, question) {
	const failed = (message) => {
		entry.pending = false;
		entry.error = message;
		entry.settle();
	};
	if (r.local && READINGS[kind].work) {
		// After the part has said that it is being worked out.
		setTimeout(() => {
			const { work, field } = READINGS[kind];
			try {
				acceptReading({ type: kind, id: r.runId, key, ok: true, [field]: work(r.local.results, question) }, r);
			} catch (e) {
				acceptReading({ type: kind, id: r.runId, key, ok: false, message: e.message ?? String(e) }, r);
			}
		}, 0);
		return;
	}
	if (!worker || r.detached) {
		failed(READINGS[kind].gone);
		return;
	}
	ensureWorker().postMessage({ type: kind, id: r.runId, key, ...question });
}

/**
 * A reading arrives, for the run it was asked of and for no other, and is
 * filed under whatever else its kind says it answers.
 */
function acceptReading(m, of = state.results) {
	const r = of;
	if (!r || m.id !== r.runId) return;
	const store = r.readings;
	const entry = store?.byKey.get(m.key);
	const kind = READINGS[m.type];
	if (!entry || !entry.pending || !kind) return;
	entry.pending = false;
	if (m.ok) {
		entry.data = m[kind.field];
		const also = kind.also?.(entry.question, entry.data);
		const named = also ? `${m.type}\u0000${JSON.stringify(also)}` : null;
		if (named && !store.byKey.has(named)) {
			store.byKey.set(named, entry);
			entry.keys.push(named);
		}
	} else {
		entry.error = m.message ?? kind.failed;
	}
	entry.settle();
	if (r === state.results || r === state.prob) renderAppResults();
}

/**
 * What the model reports, for checking what an app's results name: the run's
 * list while the run is of this model, and the model's own otherwise -- a
 * block renamed since the run is not among what the run reported, and is
 * among what the model does.
 */
function appOutputs() {
	const r = state.results;
	return r?.outputs?.length && r.rev === state.rev ? r.outputs : outputsNow();
}

/** What a part of the app is drawn against: see ./appwidgets.js. */
function appContext(live) {
	const outputs = appOutputs();
	return {
		raw: state.raw,
		live,
		valueOf: appValueOf,
		set: setAppValue,
		act: (action) => {
			if (action === 'reset') resetAppValues();
			else if (action === 'sample') runAppSample();
			else if (action === 'keep') keepRun({ app: true });
			else runApp();
		},
		sample: appSampleView(live),
		results: appResults(),
		beside: appBeside(),
		timeUnit: shownTimeUnit(),
		scenarios: ed.scenarioNames(state.raw),
		problemOf: (c) => appIn.componentProblem(state.raw, c, outputs),
		viewOf: appViewOf,
	};
}

/**
 * The runs beside this one a Scene part of the app can be set against
 * (`SCENE_AGAINST` in ../domain/apps.js), the latest last: this tool's own,
 * kept or opened from a file, once each is in. An assessment's stored runs
 * are not among them: they are read only while one is shown on Results, and
 * name their series as the assessment does.
 *
 * @returns {Array<{key: string, name: string, said: string, timeUnit: string, t: Float64Array, outputs: object[], column: Function, ready: Function}>}
 */
function appBeside() {
	return (state.stored?.runs ?? []).filter((run) => run.source !== 'ecolego' && run.r?.t && run.r.outputs?.length)
		.map((run) => {
			const r = run.r;
			return {
				key: run.key,
				name: run.name,
				// In a sentence: `the run kept at 15:42`, `the run in base.json`.
				said: besideName(run),
				timeUnit: run.timeUnit,
				t: r.t,
				outputs: r.outputs,
				column: (i) => column(r, i),
				ready: (indices) => ensureColumns(r, indices),
				sums: (groups) => groupSums(r, groups),
				sumsReady: (groups) => groupSumsReady(r, groups),
			};
		});
}

/**
 * What the viewer has chosen on a part of the app that has something to
 * choose -- a Scene's time, nuclide and scale: the session's, as where an
 * input stands is, and gone with the model.
 */
function appViewOf(id) {
	const views = state.appSession.views;
	if (!views.has(id)) views.set(id, {});
	return views.get(id);
}

/**
 * What a sample made of each series, for the parts that read the spread (see
 * `sample` in ./appwidgets.js): the sample on screen -- `currentProb`, which
 * holds it to the run it is drawn under -- with its curves read by label and
 * brought onto the run's times.
 *
 * Running, `ready` only for a sample at the controls as they stand: moved
 * since, its bands and percentiles are of other values, and a part says so
 * rather than drawing them. In the designer any sample on screen will do, to
 * see what the parts look like with one.
 */
function appSampleView(live) {
	const r = state.results;
	if (!r?.t) return null;
	const p = currentProb();
	if (!p) {
		// The app's own sample of this model, at controls that have moved
		// since: not drawn under a run at others -- see `currentProb` -- but
		// there, and said to be, so its bands going is not a mystery.
		const held = appSampleHeld();
		return live && held ? {
			ready: false, iterations: held.iterations, failed: held.stats?.failed ?? 0, trouble: held.stats?.trouble ?? [],
		} : null;
	}
	// Running, only the app's own: the editor's samples every input with a
	// distribution, a moved slider's included, and keeps other series. To
	// the app it is no sample at all, rather than one of other controls.
	if (live && !p.app) return null;
	const ready = !live || previewKey(p.preview) === previewKey(appPreviewNow());
	// Worked out once per sample and run, not once per part.
	const memo = appSampleView.memo;
	if (memo?.p !== p || memo?.r !== r) {
		appSampleView.memo = {
			p, r, byLabel: new Map((p.outputs ?? []).map((o, k) => [o.label, k])), onto: ontoAxis(p.t, r.t),
		};
	}
	const { byLabel, onto } = appSampleView.memo;
	const q = p.quantiles ?? [];
	const curve = (label, which) => {
		const k = byLabel.get(label);
		if (k === undefined) return null;
		const band = bandOf(p, k);
		if (!band) return null;
		if (which === 'mean') return band.mean ?? null;
		const j = q.findIndex((x) => Math.abs(x - apps.CURVE_QUANTILE[which]) < 1e-9);
		return j >= 0 ? band.q[j] : null;
	};
	return {
		ready,
		iterations: p.iterations,
		// How many of them failed, and what they said: a picture of the
		// spread is of the ones that ran, and says so.
		failed: p.stats?.failed ?? 0,
		trouble: p.stats?.trouble ?? [],
		t: p.t,
		curve,
		onto,
		// For a Scene part drawn by the spread: where a series of the run is
		// in the sample, if it is -- a sample keeps only the series it was
		// asked to -- and a statistic of what each shape holds, which no band
		// is: read of the sample by the worker that holds it (`readingOf`).
		kOf: (label) => byLabel.get(label),
		// And what it keeps, for a shape standing for a sub-system, which a
		// sample keeps as sums of what is inside (`sampleKs`).
		outputs: p.outputs ?? [],
		scene: (question, user) => readingOf(p, 'scene-spread', question, user),
		bands: (label) => {
			const k = byLabel.get(label);
			const band = k === undefined ? null : bandOf(p, k);
			if (!band) return undefined;
			const pairs = bandPairs(q);
			return pairs.map(([lo, hi], j) => ({
				lo: onto(band.q[q.indexOf(lo)]), hi: onto(band.q[q.indexOf(hi)]),
				alpha: 0.11 + (0.1 * (j + 1)) / Math.max(1, pairs.length),
			}));
		},
	};
}

/** What a run of the app at the controls as they stand is at: null for the model's own values. */
function appPreviewNow() {
	const changes = appChanges();
	return changes.length ? { from: 'app', signature: appIn.signature(changes), changes } : null;
}

/**
 * Samples the spread at the app's controls: the model run `realisations`
 * times on a copy with the controls' values in, what they set held and their
 * factors scaling the distributions they reach (`sampleModel`), keeping only
 * the series the app's results name.
 *
 * It is the page's sample, as an app's run is the page's run: the Chart
 * draws it too, saying what it is at. So one the editor made is replaced by
 * it -- asked about first where that one is the larger, since a sample is
 * the one expensive thing the page holds.
 */
function runAppSample() { sampleApp(false); }

function sampleApp(agreed) {
	const app = apps.readApp(state.raw);
	if (!app) return;
	if (state.running) { appSampleWanted = true; paintAppStatus(); return; }
	appSampleWanted = false;
	if (state.problems.length) { paintAppStatus(); return; }
	const held = state.prob;
	if (!agreed && held && !held.app && held.iterations > app.realisations && held.rev === state.rev) {
		// Looked at again from the top once it is answered: a run may have
		// started or landed meanwhile.
		askYes({
			title: 'Sample the spread?',
			says: `It replaces the ${held.iterations.toLocaleString()} realisations the editor holds with `
				+ `${app.realisations.toLocaleString()} at the app’s controls.`,
			ok: 'Sample it',
		}).then((yes) => { if (yes) sampleApp(true); });
		return;
	}
	const changes = appChanges();
	let project;
	try {
		// With the lists its data file keeps, as a run of the app has them.
		project = appIn.sampleModel(engineRaw(), changes);
	} catch (e) {
		showError(errorParts(e, 'the app'));
		return;
	}
	const w = ensureWorker();
	state.runId += 1;
	state.probRev = state.rev;
	state.probPreview = changes.length ? { from: 'app', signature: appIn.signature(changes), changes } : null;
	state.probApp = true;
	state.probDrawn = { ...drawnBy(), varied: null };
	state.probSummed = summedBy(state.raw);
	state.probRunning = true;
	setRunning(true);
	setLoadingStage('building');
	clearError();
	w.postMessage({
		type: 'probabilistic',
		id: state.runId,
		project,
		iterations: app.realisations,
		seed: Math.round(state.raw.simulation?.seed ?? 1),
		latin: state.raw.simulation?.sampling !== 'random',
		blocks: appIn.appOutputBlocks(state.raw),
		varied: null,
		workers: workerLimit(),
		cores: chosenCores(),
		large: false,
		engine: engineFor(),
		limits: engineFor() ? sampleLimits() : null,
		splitTimes: splitTimes(),
	});
	paintAppStatus();
}

/** The app's own sample of the model as it is, at whatever controls it was taken at; or null. */
function appSampleHeld() {
	const held = state.prob;
	return held?.app && !state.probRunning && held.rev === state.rev ? held : null;
}

/** Whether the sample on screen is the app's, of the controls as they stand. */
function appSampleFits() {
	const p = currentProb();
	return !!p && p.app && previewKey(p.preview) === previewKey(appPreviewNow());
}

/** The app's inputs that stand away from the model's values: what its run changes. */
function appChanges() {
	return appIn.inputChanges(state.raw, state.appSession.values);
}

/**
 * Whether the results on screen are a run at the values the app's controls
 * hold now: of this model, at exactly these changes -- none being a run at
 * the model's own values, which an ordinary run is too.
 */
function appResultsFit() {
	const r = state.results;
	if (!r || r.rev !== state.rev || r.replayed != null) return false;
	const had = r.preview == null ? '' : (r.preview.from === 'app' ? r.preview.signature : null);
	return had === appIn.signature(appChanges());
}

/**
 * Runs the model at the values the app's controls hold.
 *
 * With nothing moved that is an ordinary run; otherwise a preview, on a copy.
 * One at a time: a control moved while a run is going leaves a run owed,
 * which `setRunning` starts when this one ends -- at the controls' values
 * then, so a slider dragged through twenty values during a slow solve costs
 * one more run, not twenty.
 */
function runApp() {
	clearTimeout(appRunTimer);
	appRunTimer = null;
	if (state.running) {
		appRunWanted = true;
		paintAppStatus();
		return;
	}
	appRunWanted = false;
	const changes = appChanges();
	if (changes.length) {
		runSimulation({ app: changes, preview: { from: 'app', signature: appIn.signature(changes), changes } });
	} else {
		runSimulation();
	}
	paintAppStatus();
}

/**
 * An input of the app moved.
 *
 * Kept as the session's value, shown on every other control over the same
 * thing, and run -- at once when it has come to rest, and while a slider is
 * still being dragged too when the last solve was quick enough to keep up.
 * An app that runs when asked only notes that a run is owed.
 */
function setAppValue(target, value, final, from = null) {
	const key = appIn.targetKey(target);
	if (!key) return;
	appMoving = !final;
	state.appSession.values.set(key, value);
	// Every other control over the same thing follows; the one that moved
	// already shows where it is.
	if (state.appSession.mode === 'run') refreshAppRun({ inputs: true, outputs: false, except: from });
	if (apps.readApp(state.raw)?.run === 'button') { paintAppStatus(); return; }
	if (final) { runApp(); return; }
	if (state.lastSolveMs > APP_LIVE_MS) return;
	if (state.running) { appRunWanted = true; return; }
	clearTimeout(appRunTimer);
	appRunTimer = setTimeout(runApp, 60);
}

/** A control of the app is being moved, and has not come to rest: its run is made then. */
let appMoving = false;

/** How quick a solve has to be for a slider to run the model while it is dragged. */
const APP_LIVE_MS = 400;

/** Every control back where the model has it, and a run there. */
function resetAppValues() {
	state.appSession.values.clear();
	if (state.appSession.mode === 'run') refreshAppRun({ inputs: true, outputs: false });
	// In an app that runs when asked, the reset is a change like any other:
	// owed, and said so, until Run.
	if (!appResultsFit() && apps.readApp(state.raw)?.run !== 'button') runApp();
	else paintAppStatus();
}

/** What the app's title bar says: see `paintAppRunStatus` in ./apprun.js. */
function appStatus() {
	const problem = state.problems.length
		? `The model has ${state.problems.length === 1 ? 'a problem' : `${state.problems.length} problems`} `
			+ `that ${state.problems.length === 1 ? 'has' : 'have'} to be fixed before it can run: ${asRead(state.problems[0].message)}`
		: state.runProblem ? `${runFailure() ? 'The run stopped: ' : ''}${asRead(state.runProblem.message)}` : null;
	const app = apps.readApp(state.raw);
	return {
		running: state.running,
		sampling: state.running && state.probRunning,
		fraction: state.primaryFraction,
		// The numbers are not of the controls as they stand. An app that runs
		// at every change comes to that where its run was stopped or refused:
		// not while a control is moved, nor with its run about to begin.
		owed: !state.running && !!app && !appResultsFit() && (app.run === 'button'
			|| (!appMoving && !appRunWanted && appRunTimer == null && !state.problems.length)),
		// A spread that is there but of other controls: said, where the app
		// reads one, until it is sampled again.
		spreadOwed: !state.running && !!app && appIn.usesSpread(app) && !!appSampleHeld() && !appSampleFits(),
		problem,
	};
}

function paintAppStatus() {
	if (state.appSession.mode === 'run') paintAppRunStatus();
}

/** A run came in, or a column of one: the app draws it where it is showing. */
function renderAppResults() {
	if (state.appSession.mode === 'run') refreshAppRun({ inputs: false });
	else if (state.tab === 'app') refreshAppDesigner();
}

/**
 * *Share…*: the model and its app as a link, which opens as the app.
 *
 * The link is the model: the whole file, compressed, after the `#` (see
 * ../io/applink.js), so it needs nothing kept anywhere and goes wherever a link
 * goes -- a message, a document, a bookmark. Its length is the one thing to
 * know about it, and the dialog says it. Made as the dialog opens, and again
 * when the choice of how it opens changes, from the model as it is then.
 */
async function openShareDialog() {
	// The whole model goes into the address, and a data file cannot: a link
	// to a model whose lists are in one would open with none of them.
	if (linksOf(state.raw).length) {
		flash('This model keeps its lists of values in a data file, which a link cannot carry. '
			+ 'Save it as a .zip, which holds both, and send that.', 'warn');
		return;
	}
	let asApp = apps.hasApp(state.raw);
	let link = '';
	let failed = null;
	let busy = true;
	let payload = null;
	const make = async () => {
		busy = true;
		refreshModal(modal);
		try {
			payload ??= await encodeModel(state.raw);
			link = linkFor(shareBase(), payload, { app: asApp });
			failed = null;
		} catch (e) {
			failed = e?.message ?? String(e);
		}
		busy = false;
		refreshModal(modal);
	};
	const modal = openModal({
		info: dialogInfo('app-link'),
		title: 'Share as a link',
		subtitle: 'The model and its app in one address, nothing kept anywhere else',
		build: (body) => {
			if (busy) { body.append(el('p', { className: 'hint' }, 'Making the link…')); return; }
			if (failed) { body.append(el('p', { className: 'share-problem' }, failed)); return; }
			const advice = linkAdvice(link.length);
			const field = el('textarea', {
				className: 'mono share-link', readOnly: true, rows: 4, spellcheck: false, value: link,
				'aria-label': 'The link',
			});
			field.addEventListener('focus', () => field.select());
			const copy = el('button', { type: 'button', className: 'primary', disabled: !advice.ok }, 'Copy the link');
			copy.addEventListener('click', () => copyText(link, 'The link'));
			const open = el('input', { type: 'checkbox', checked: asApp, disabled: !apps.hasApp(state.raw) });
			open.addEventListener('change', () => { asApp = open.checked; make(); });
			// One column across the dialog's two: the link is the whole of it.
			body.append(el('div', { className: 'share-body' },
				el('label', { className: 'share-as-app' }, open,
					apps.hasApp(state.raw) ? ' Opens as the app, on its own' : ' Opens as the app — this model has no app, so it opens in the editor'),
				field,
				el('p', { className: `share-length is-${advice.tone}` },
					`${link.length.toLocaleString()} characters. ${advice.text}`),
				el('p', { className: 'hint' },
					'Anybody with the link has the whole model, so send it where the model could go. '
					+ 'What changes after this is not in it: make a new one then.'),
				el('div', { className: 'share-actions' }, copy),
			));
		},
	});
	make();
}

/**
 * A model from a link, once edited, is no longer the model in the address:
 * the address loses it, and the draft the edit wrote holds the model from
 * then on. Until then the address is what a refresh opens it from, since the
 * draft is not written for it (see the end of `setModel`).
 */
function leaveLinkAddress() {
	if (!modelSource?.link || modelInHash(location.hash) == null) return;
	modelSource = { ...modelSource, link: false };
	clearLinkAddress();
}

/** Takes the model of a link out of the address, once the one on the screen is another. */
function clearLinkAddress() {
	// Framed in the site's page, the address a reader has in front of them, and
	// loads again, is that page's.
	for (const page of new Set([window, window.parent])) {
		try {
			if (page.location.origin !== location.origin || modelInHash(page.location.hash) == null) continue;
			page.history.replaceState(page.history.state, '', `${page.location.pathname}${page.location.search}`);
		} catch {
			// An address that will not change says what it did, and another origin's
			// is not ours: the draft is the model all the same.
		}
	}
}

/**
 * The page a link opens: this one, or -- framed in the site's page -- the
 * site's page, which is the address a reader has in front of them.
 */
function shareBase() {
	try {
		if (window.parent !== window && window.parent.location.origin === location.origin) {
			const outer = new URL(window.parent.location.href);
			outer.hash = '';
			return outer.href;
		}
	} catch {
		// Another origin's frame: its address is not ours to read.
	}
	const here = new URL(location.href);
	// The frame's own settings are not the model's: `chrome` and `theme` are
	// the site page's to set.
	here.hash = '';
	return here.href;
}

/**
 * After the app's own run has landed: its spread, where the app samples it
 * after every change and the sample on screen is of other controls.
 */
function followAppRun() {
	if (state.appSession.mode !== 'run') return;
	const app = apps.readApp(state.raw);
	if (!app || app.spread_when !== 'change' || !appIn.usesSpread(app)) return;
	if (!appResultsFit() || appSampleFits()) return;
	if (state.running) appSampleWanted = true;
	else runAppSample();
}

/** The App designer tab, drawn from the model as it stands. */
function renderAppDesignerView() {
	const panel = $('#panel-app');
	if (!panel) return;
	renderAppDesigner(panel, {
		raw: () => state.raw,
		// Laying out an app moves no number: recorded for Undo, and nothing
		// is run or marked out of date.
		// A scene is drawn on this tab too, and an edit of one says so.
		commit: (label, opts = {}) => modelChanged({
			layoutOnly: true, appOnly: true, label: `${opts.of ?? 'the app'}: ${label}`, coalesce: opts.coalesce ?? null,
		}),
		context: () => appContext(false),
		outputs: () => outputsNow(),
		runApp: () => enterAppRun({ fromDesigner: true }),
		share: () => openShareDialog(),
		treeNames: () => draggedNames(),
		flash,
		whileOpen,
	});
}

/**
 * The app on its own: the editor goes, and the app's title, pages and parts
 * take the whole window.
 *
 * `fromDesigner` for the designer's own button, whose Edit and Esc come back;
 * otherwise the app was asked for by the address or by the file, and offers
 * the way back only if it says to.
 */
function enterAppRun({ fromDesigner = false } = {}) {
	if (!apps.hasApp(state.raw)) {
		flash('This model has no app yet. The App designer tab is where one is laid out.', 'warn');
		return false;
	}
	closeAllModals();
	closeMenu();
	closeInfo();
	state.appSession.mode = 'run';
	state.appSession.fromDesigner = fromDesigner;
	resetAppRun(fromDesigner ? designerPage() : 0);
	$('#app')?.classList.add('is-app-run');
	const host = $('#app-run');
	host.hidden = false;
	drawAppRun();
	host.querySelector('.app-run-body')?.focus({ preventScroll: true });
	// While another run is going too: `runApp` leaves one owed, at the
	// controls' values, rather than the app showing that run's numbers under
	// controls that stand somewhere else.
	if (!appResultsFit() && apps.readApp(state.raw)?.run !== 'button') runApp();
	else followAppRun();
	return true;
}

function drawAppRun() {
	renderAppRun($('#app-run'), {
		raw: () => state.raw,
		context: () => appContext(true),
		time: () => state.appSession.time,
		status: appStatus,
		run: runApp,
		stop: () => cancelSimulation({ keepAutoRun: true }),
		canEdit: () => state.appSession.fromDesigner || apps.readApp(state.raw)?.edit_button !== false,
		leave: leaveAppRun,
		sample: runAppSample,
	});
}

/** Back to the editor, on the tab the app was opened from. */
function leaveAppRun() {
	if (state.appSession.mode !== 'run') return;
	state.appSession.mode = null;
	// A run the app still owed is the app's, not the editor's: left owed, it
	// would start the moment the run in flight ended, ahead of any edit's.
	appRunWanted = false;
	appSampleWanted = false;
	clearTimeout(appRunTimer);
	appRunTimer = null;
	closeAppRun();
	$('#app-run').hidden = true;
	$('#app')?.classList.remove('is-app-run');
	const { fromDesigner } = state.appSession;
	selectTab(fromDesigner ? 'app' : state.tab);
	state.appSession.fromDesigner = false;
	// What had the keyboard went with the app: the button that ran it has it,
	// or else the tab in front.
	const ran = fromDesigner ? $('#panel-app .appd-run:not(:disabled)') : null;
	if (nobodyHasIt()) {
		if (ran) ran.focus({ preventScroll: true });
		else toItsPlace(document.body);
	}
	// The results are what the app last ran, and the Chart says so: see
	// `renderRunKind`.
	renderRunKind();
}

/**
 * After a model has been opened from a file or an example: into its app, when
 * the app says that is how it opens.
 */
function openAsAppIfAsked() {
	if (appOpenRefused) return;
	if (apps.readApp(state.raw)?.open === 'app' && apps.hasApp(state.raw)) enterAppRun({ fromDesigner: false });
}

/**
 * `?app=off`: whatever a file says, it opens in the editor -- the address for
 * its author, when the app it opens as offers no way out of itself.
 */
let appOpenRefused = false;

// --- tabs ---------------------------------------------------------------------------

/**
 * A dot on the Chart tab while a run has come in that nobody has looked at.
 * Run pressed on the Build tab changes nothing else but the numbers in the
 * footer. It goes when the Chart or the Table is in front, and with the
 * results; an app's own runs, at its controls' values, are not told of.
 */
function markNews(on) {
	const tab = document.querySelector('.tab[data-tab="chart"]');
	const news = on && state.tab !== 'chart' && state.tab !== 'table';
	tab?.classList.toggle('has-news', news);
	if (news) tab?.setAttribute('aria-label', 'Chart, with results not looked at yet');
	else tab?.removeAttribute('aria-label');
}

function selectTab(name) {
	const had = document.activeElement;
	state.tab = name;
	for (const t of document.querySelectorAll('.tab')) {
		t.setAttribute('aria-selected', String(t.dataset.tab === name));
	}
	for (const p of document.querySelectorAll('.panel')) {
		p.dataset.active = String(p.id === `panel-${name}`);
	}
	if (name === 'indexlists') renderIndexListsView();
	if (name === 'inputs') renderInputsView();
	// Whether the rail is there is `applyPanes`'s to decide -- it depends on
	// this tab *and* on whether the reader has folded it away, and something
	// that set `hidden` here would be undone by the next window resize. And a
	// tab asked for is a tab to be seen: the panel over it goes.
	uncover();
	applyPanes();
	slideTo(document.querySelector(`.tab[data-tab="${name}"]`));
	document.body.dataset.tab = name;
	if (name === 'matrix') drawMatrix();
	if (name === 'table' && shownRun() && tableDirty) {
		drawTable();
		// The staleness notice lives inside the panel the line above rebuilt.
		renderStaleness();
	}
	if (name === 'chart' || name === 'table') markNews(false);
	markTyped();
	if (name === 'chart' && shownRun()) chart?.draw();
	renderFirstSteps();
	// The tree is the chart's picker beside the Chart and the Table, and a
	// tree elsewhere: drawn again whenever that changes. The drawer of chips
	// goes with whichever of the two is in front.
	const picking = pickingInTree();
	if (picking !== treePicking) {
		treePicking = picking;
		renderRail();
	}
	placeDrawer();
	if (name === 'chart' || name === 'table') renderPickBars();
	// Drawn when it is in front, and not while it is not: see `setShown`.
	graph?.setShown(name === 'build');
	if (name === 'code') { renderCode(); if (generated.view === 'jacobian') renderJacobian(); }
	if (name === 'model') renderModelEditor();
	if (name === 'help') renderHelp($('#panel-help'));
	if (name === 'app') renderAppDesignerView();
	// What had the keyboard on the tab that was left is out of sight, and would
	// leave it to nothing.
	if (had && had !== document.body && had === document.activeElement && !isShown(had)) toItsPlace(document.body);
}

// --- boot -----------------------------------------------------------------------------

export function boot() {
	// Before anything that can go wrong.
	wireFaults();
	clearStatus();
	// A press that leaves a field somebody typed in lands on what was pressed,
	// though the field's change has had it drawn again meanwhile; and a Tab
	// out of one goes on to the next.
	landPresses();
	landTabs();
	landAnswers();
	landDrags();
	// What the keyboard comes to is seen; and where that is behind the panel of
	// a small window, the panel goes; a block's settings step aside.
	watchHands();
	keepInSight(document, (on) => { if (on.closest('#workspace') && !on.closest('.tabs')) uncover(); }, makeWay);
	// And a finger held still is a right-click, which is where most things are.
	longPresses();
	// Which build this is, at the foot of the Help tab.
	setBuildStamp(BUILD, [['About Kompartment…', () => openAbout()], ['Verify the installation…', () => openVerify()]]);
	// A topic's "Read more in Help" goes to its section of the Guide: any
	// dialog over the page first, since the Help tab is under it.
	setInfoLinks((heading) => {
		closeAllModals();
		selectTab('help');
		goToHelp($('#panel-help'), 'guide', headingId(heading));
	});
	wireFlash();
	wireRailSplit();
	wirePaneSplits();
	chart = new ChartStack($('#chart'));
	// A gesture moved the window: the axes' boxes say where it is now, and a
	// legend of what is in view follows it.
	chart.onWindow = () => {
		renderAxesBoxes();
		filterLegend();
	};
	chart.onNamed = legendRepeats;
	// A table moved sideways has a line along the column that stays.
	const tablePanel = $('#panel-table');
	tablePanel.addEventListener('scroll', () => {
		tablePanel.classList.toggle('is-aside', tablePanel.scrollLeft > 12);
	}, { passive: true });
	tellSeen(tablePanel);
	// The transfer grid's strip for a run shown on it: its own, kept from one
	// drawing of the grid to the next.
	matrixStrip = new HoldingsBar(holdingsHooks, { lines: 'tint' });
	tellSeen($('#panel-matrix'));
	graph = new GraphEditor($('#graph'), {
		onChange: modelChanged,
		// What the note on an empty model offers.
		onStart: () => openStartWindow(),
		onFirstSteps: () => startFirstSteps(),
		recentFiles: () => recent.list().slice(0, 3),
		onRecent: (id) => openRecent(id),
		// The diagram may select several blocks at once, so it says which as
		// well as which one to inspect. `setSelection` is not used here: it
		// would echo the selection straight back to the diagram that just
		// made it.
		onSelect: (sel, picked) => {
			const next = picked ?? (sel?.name ? [sel.name] : []);
			// Nothing selected before and nothing now -- a press on the empty
			// canvas, which is how every pan starts -- changes nothing the
			// panels show, and drawing them again held the pan back: on a model
			// of ten thousand blocks the model's own page in the Information
			// view was most of a second.
			if (!sel && !state.selection && !next.length && !state.picked.length) return;
			state.selection = sel;
			state.picked = next;
			// The trail is about what was being looked at, not about how it
			// was reached, and a click on the diagram is the commonest way of
			// all -- so it belongs in the trail, and was the one route that
			// did not record. `setSelection` is still not called here, for the
			// reason above it: it would echo the selection straight back to
			// the diagram that just made it.
			recordVisit(sel?.name ?? null);
			renderBreadcrumb();
			renderRail({ selection: true });
			renderMatrixView();
		},
		onStatus: flash,
		// Walking into a sub-system is not an edit either, and for the same
		// reason it is where the next step back should return to.
		onSystem: () => {
			undoStack.note(viewNow());
			renderBreadcrumb();
			if (selecting) return;
			// Nothing in the tree changes but the row marked as on the canvas.
			renderRail({ selection: true });
			// Information follows the diagram in when nothing is selected.
			if (!state.selection) renderInfoCard();
		},
		// A name from the user: for a sub-system, or for a group. What the
		// diagram then finds wrong with it is said where it was typed.
		onAskName: askName,
		// And whether to go on, where a delete takes what is not on the screen.
		onAskYes: askYes,
		/**
		 * A shape's settings, from a double-click or from its menu.
		 *
		 * The dialog is given a way to read the shape and a way to change it
		 * rather than the shape itself: it stays open while the canvas behind
		 * it changes, so what it shows has to come from the model each time.
		 */
		// The run on the diagram: the strip's controls and the bar's switch.
		holdings: holdingsHooks,
		onShapeSettings: ({ ids, read, apply }) => {
			openShapeSettings({ read, count: ids.length, onChange: apply });
		},
		// A sticky note is written in lines.
		onAskLabel: (initial, take) => askFor({
			title: 'Label',
			says: 'Lines are kept as you type them; the words between them wrap to the shape.',
			fields: [{ key: 'text', label: 'Label', value: initial, lines: 5, optional: true }],
			ok: 'Set',
		}, ({ text }) => take(text)),
		onOpenSettings: openBlockSettings,
		// Putting the canvas in front, for the menu items that act on it.
		// These menus open from the tree and the Information view as well, and
		// both of those are beside every tab -- so `Centre on the canvas`,
		// picked from the tree with the chart in view, has to bring the canvas
		// with it or it centres something nobody can see. The graph does the
		// centring and knows nothing about tabs.
		onShowDiagram: () => { if (state.tab !== 'build') selectTab('build'); },
		// The clipboard is the application's, not the diagram's: the block
		// tree offers the same three items, and two clipboards that disagree
		// about what was copied would be worse than none.
		onCut: cutSelection,
		onCopy: copySelection,
		onPaste: pasteClipboard,
		// And a block's look, with a clipboard of its own.
		formatClipboard: () => state.formatClip,
		onCopyFormat: copyFormat,
		onPasteFormat: pasteFormat,
		// The chart or the table, whichever is the tab in view -- they draw the
		// same choice of series, so one action serves both and only the word
		// changes. The diagram is on a different tab from either, so in
		// practice these items are the tree's and the Information view's.
		seriesView: () => (shownRun()
			&& (state.tab === 'chart' || state.tab === 'table') ? state.tab : null),
		onChart: (names, mode) => chartBlocks(names, mode),
		onImport: () => pickFile(importFromFile),
		clipboard: clipboardInfo,
	}, {
		// The wheel is taken across the whole tab, not only over the canvas:
		// the canvas has a frame around it -- the panel's padding, the
		// breadcrumb above, the help line below -- and a wheel there did
		// nothing, which reads as a zoom that only works over blocks. Nothing
		// in this panel scrolls (`#panel-build` is `overflow: hidden`), so
		// there is nothing else for a wheel here to mean.
		wheelHost: $('#panel-build'),
	});

	const sel = $('#example');
	// The examples in groups of their own, so the entry that names a model
	// from somewhere else reads as apart from them rather than as one more
	// example of ours. See noteModelSource.
	const groups = new Map();
	for (const ex of EXAMPLES) {
		const label = ex.group ?? 'Examples';
		if (!groups.has(label)) {
			groups.set(label, el('optgroup', { label }));
			// The first of them is all of them, where they can be seen.
			if (groups.size === 1) groups.get(label).append(el('option', { value: 'start' }, 'All of them, with pictures…'));
		}
		groups.get(label).append(el('option', { value: ex.file }, ex.title));
	}
	sel.append(...groups.values());
	sel.addEventListener('change', () => {
		// A model put aside, from its own group at the foot of the list.
		if (/^(aside|draft):/.test(sel.value)) {
			const { value } = sel;
			noteModelSource(modelSource);
			bringBackKept(value);
			return;
		}
		if (sel.value === 'start') {
			noteModelSource(modelSource);
			openStartWindow();
			return;
		}
		openExample(sel.value);
	});
	// How long ago each was put aside, as of when the list is opened: the
	// words alone, in place, so the list being opened is not rebuilt under it.
	sel.addEventListener('focus', () => {
		const at = new Map(keptModels().map((e) => [e.value, e]));
		for (const opt of $('#aside-group')?.children ?? []) {
			const e = at.get(opt.value);
			if (e) opt.textContent = `${shortName(e.title, 26)} \u00b7 ${autosave.howLongAgo(e.at)}`;
		}
	});
	// What earlier visits put aside, once the database has answered.
	asideStore.load().then(() => renderAsidePicker()).catch(() => {});
	recent.load().then(() => graph?.offersChanged());

	$('#run').addEventListener('click', runNow);
	$('#cancel').addEventListener('click', cancelSimulation);
	menuButton($('#analyse'), analysesMenuNow);
	// Everything by name. The keys that open it are on the button, where they
	// can be learned; a phone, which has none, gets the picture alone.
	const find = $('#find');
	find.replaceChildren(glass(), el('span', { className: 'find-keys', 'aria-hidden': 'true' }, keysAs('⌘K', onMac())));
	find.addEventListener('click', openCommands);
	$('#open').addEventListener('click', openFile);
	// One door in: the file is read, then what it holds is offered — a model
	// to open or to take blocks from, a run saved beside it, or data. Which of
	// those somebody wants is not a thing the extension can answer.
	$('#import').addEventListener('click', () => pickFile(chooseImport, IMPORT_ACCEPT));
	setUpFileDrop();
	// A plain click saves as JSON, which is what most saves are.
	// The button opens the room where what and how are chosen. ⌘S still writes
	// straight to the file this model came from -- pressing a key called Save
	// should save, and a dialog between the key and the file would be one more
	// thing between a reader and the thing they asked for.
	$('#save').addEventListener('click', () => saveNow(openSave));

	// Right-clicking it does the same: that is where a hand goes looking for
	// "the other way to do this", and now there is only the one way.
	$('#save').addEventListener('contextmenu', (ev) => { ev.preventDefault(); saveNow(openSave); });
	$('#new').addEventListener('click', () => setModel(blankModel(), { label: 'New model', blank: true }));
	// The table's own menu carries the export; there is no toolbar button.
	$('#panel-table').addEventListener('contextmenu', tableMenu);
	$('#table-mode').addEventListener('change', (ev) => {
		state.tableMode = ev.currentTarget.value === 'at' ? 'at' : 'time';
		// The later wish, as for the Chart's below.
		state.rowsOwed = false;
		state.tableRows = TABLE_ROWS;
		tableDirty = true;
		drawTable();
		renderTableMode();
	});
	$('#table-series').addEventListener('change', (ev) => {
		state.tableSeries = ev.currentTarget.value;
		state.rowsOwed = false;
		tableDirty = true;
		drawTable();
	});
	$('#table-real').addEventListener('input', (ev) => {
		const n = Math.round(Number(ev.currentTarget.value));
		const most = currentProb()?.iterations ?? 1;
		// One-based on screen, because "realisation 734" is what the rest of
		// the tool calls it; zero-based underneath, where the matrix is.
		if (!Number.isFinite(n)) return;
		state.tableReal = Math.min(most - 1, Math.max(0, n - 1));
		tableDirty = true;
		drawTable();
	});
	$('#table-at').addEventListener('change', (ev) => {
		state.chartAt = Number(ev.currentTarget.value);
		tableDirty = true;
		drawTable();
		renderChart();
	});
	$('#chart-mode').addEventListener('change', (ev) => {
		const want = ev.currentTarget.value;
		state.chartMode = want === 'dist' || want === 'scatter' ? want : 'time';
		// The later wish, where a run that is going would have shown its curves.
		state.curvesOwed = false;
		renderChart();
		renderRunKind();
		renderStaleness();
	});
	$('#chart-at').addEventListener('change', (ev) => {
		state.chartAt = Number(ev.currentTarget.value);
		renderChart();
	});
	$('#chart-bins').addEventListener('input', (ev) => {
		const raw = ev.currentTarget.value.trim();
		const n = Math.round(Number(raw));
		// Empty is "use the rule", and a number outside what a histogram can
		// be asked for is nothing at all rather than a silently clamped
		// something: the box says its own limits.
		state.histBins = raw === '' || !Number.isFinite(n) || n < HIST_BINS.min
			? null
			: Math.min(HIST_BINS.max, n);
		renderChart();
	});
	$('#chart-binscale').addEventListener('change', (ev) => {
		state.histScale = ev.currentTarget.value;
		renderChart();
		renderChartMode();
	});
	$('#chart-x').addEventListener('change', (ev) => {
		state.scatterX = ev.currentTarget.value || null;
		renderChart();
	});
	for (const id of ['#chart-discard', '#table-discard']) {
		$(id)?.addEventListener('click', () => discardProb());
	}
	$('#chart-lines').addEventListener('change', (ev) => {
		const box = ev.target.closest('input[data-line]');
		if (!box) return;
		state.chartLines = { ...state.chartLines, [box.dataset.line]: box.checked };
		renderChart();
		renderRunKind();
		// Which box is now the last one on, and so cannot be turned off.
		renderChartMode();
	});
	$('#chart-spread').addEventListener('change', (ev) => {
		state.chartSpread = ev.currentTarget.value;
		renderChart();
		renderRunKind();
	});
	$('#apply').addEventListener('click', () => applyModelEditor());
	// The model's data file as the distribution editor takes a list from it,
	// and a file given to it there: see ./pdfeditor.js.
	setDataFileAccess({ current: linkableDataFile, choose: chooseLinkFile, adopt: adoptLinkFile });
	jsonEd = wireJsonEditor({
		ta: $('#json'),
		box: $('#json-box'),
		hl: $('#json-hl'),
		toggle: $('#json-syntax'),
		status: $('#json-check'),
		apply: $('#apply'),
		baseline: () => modelEditor.text,
		// What Apply would refuse, and nothing more: a model with a broken
		// equation in it is still a model, and the strip says what is wrong
		// with it once it is applied. See applyModelEditor.
		validate: (parsed) => refuseUnbuilt(ed.migrateKeys(checkShape(unnestBlocks(parsed)))),
		scan: jsonTextScan,
		moved: () => modelEditor.moved,
		drop: dropTyped,
	});
	// Typed, it is in the draft as an edit to the model is.
	$('#json').addEventListener('input', () => draftKeeper.note());
	$('#json-filed').checked = jsonFiled;
	$('#json-filed').addEventListener('change', (ev) => setJsonFiled(ev.currentTarget.checked));
	$('#json-tools').append(infoButton('panel:json', () => panelTopic('json')));
	for (const b of document.querySelectorAll('[data-codeview]')) {
		b.addEventListener('click', () => showGeneratedView(b.dataset.codeview));
	}
	$('#codecopy').addEventListener('click', copyGeneratedCode);

	// The name and description are shown in the header; clicking either goes
	// to the field that edits it, which is where people look first.
	for (const [sel, target] of [['#title', '#model-name'],
		['#subtitle', '#model-description']]) {
		const n = $(sel);
		n.addEventListener('click', () => {
			if (notHereYet()) return;
			// The field has to be there to take the caret: the panel may be
			// folded away, and the Model section starts closed -- a field
			// inside a closed <details> cannot take focus either.
			revealPane('left');
			openSection('model');
			const field = $(target);
			if (!field) return;
			field.scrollIntoView({ block: 'nearest' });
			field.focus();
			// A name is usually replaced wholesale; a description is added to.
			if (field.tagName === 'INPUT') field.select();
			else field.setSelectionRange(field.value.length, field.value.length);
		});
	}

	// A tab list answers to the arrow keys, which is what `role="tablist"`
	// promises a screen reader: Left and Right move between the tabs, Home
	// and End go to the ends, and each tab names the panel it controls.
	const tablist = document.querySelector('.tabs[role="tablist"]');
	if (tablist) {
		const tabs = [...tablist.querySelectorAll('.tab')];
		for (const t of tabs) t.setAttribute('aria-controls', `panel-${t.dataset.tab}`);
		tablist.addEventListener('keydown', (ev) => {
			const at = tabs.indexOf(document.activeElement);
			if (at < 0) return;
			const step = { ArrowRight: 1, ArrowLeft: -1, Home: -at, End: tabs.length - 1 - at }[ev.key];
			if (step === undefined) return;
			ev.preventDefault();
			const next = tabs[(at + step + tabs.length) % tabs.length];
			next.focus();
			selectTab(next.dataset.tab);
		});
	}

	// Where runs are solved, where the server that served the page has engines.
	$('#engine').addEventListener('change', (e) => {
		engines.chosen = e.target.value;
		storeText(ENGINE_KEY, engines.chosen);
		flash(`Runs are solved ${ENGINE_CHOICES[engines.chosen]} from now on.`, 'info');
	});
	findEngines();

	$('#autorun').addEventListener('change', (e) => {
		state.autoRun = e.target.checked;
		// Switching it on is asking for the model to be kept up to date, and
		// the first thing that means is *now* -- otherwise the switch appears
		// to do nothing until something else is edited, which on a model that
		// has never run is the whole time somebody is waiting.
		// Not `manual`: that is the Run button, and the Run button means "show
		// me this one run", which takes the tab off a sample's picture. Ticking
		// auto-run is not asking for that.
		if (state.autoRun && (state.dirty || !state.results)) runSimulation();
	});

	// The Build panel's controls -- adding blocks, what the diagram shows,
	// auto-layout, fit, zoom -- live in the diagram's own right-click menu:
	// see GraphEditor._canvasMenu.

	// What is done *to* the chart -- a picture of it, the CSV, the zoom, the
	// run beside -- is on its own menu, the way the diagram's is. How it is
	// drawn is on the line above it (`renderChartSettings`), where it can be
	// seen: the scales are on both.
	$('#chart-shell').addEventListener('contextmenu', chartMenu);

	for (const t of document.querySelectorAll('.tab')) {
		t.addEventListener('click', () => selectTab(t.dataset.tab));
	}

	// The way back to a list that has been put away. It takes the model with
	// it -- the switch is saved under `view` -- and re-renders through the
	// same path the Hide button does.
	$('#warnings').addEventListener('click', () => {
		ed.setView(state.raw, { show_warning_list: true });
		state.problemsExpanded = false;
		modelChanged({ layoutOnly: true });
	});

	// Framed in the site's page: the full-window button at the end of the bar,
	// and in the full window the site's mark and light/dark switch -- see
	// ./sitechrome.js. (The running app's bar gets the same, in ./apprun.js.)
	if (sitechrome.framed()) {
		const bar = $('#app > header');
		bar.prepend(sitechrome.homeLink());
		bar.append(...sitechrome.endButtons());
		sitechrome.listen();
	}

	$('#theme').addEventListener('click', () => {
		const cur = document.documentElement.getAttribute('data-theme');
		setTheme(cur === 'dark' ? 'light' : cur === 'light' ? null : 'dark');
	});

	// The third state of that button is *system*, which is not a snapshot: the
	// operating system can change scheme while the page is open. Nothing was
	// listening, so a canvas painted in the dark stayed dark until something
	// else happened to redraw it.
	globalThis.matchMedia?.('(prefers-color-scheme: dark)')
		?.addEventListener?.('change', () => {
			if (!document.documentElement.hasAttribute('data-theme')) themeChanged();
		});

	// Framed in a page that has a light/dark switch of its own -- see
	// `?chrome=` in ./start.js, which also hides the button above -- the
	// switch is over there and has to reach in. A message rather than a
	// reload of this frame: what is in here is somebody's unsaved model.
	//
	// Only from the window that framed this one, only same-origin, and only
	// the two words: a theme is the whole of what an embedder may say.
	window.addEventListener('message', (ev) => {
		if (ev.origin !== location.origin || ev.source !== window.parent) return;
		if (ev.data?.type !== 'kvot:theme') return;
		const theme = ev.data.theme;
		if (theme !== 'light' && theme !== 'dark') return;
		if (document.documentElement.getAttribute('data-theme') === theme) return;
		document.documentElement.setAttribute('data-theme', theme);
		themeChanged();
	});

	$('#undo').addEventListener('click', () => timeTravel(true));
	$('#redo').addEventListener('click', () => timeTravel(false));

	window.addEventListener('keydown', (e) => {
		// The app running on its own has two keys of its own, and none of the
		// editor's: Undo and Save are about a model its user is not editing.
		if (state.appSession.mode === 'run') {
			const mod = e.metaKey || e.ctrlKey;
			if (mod && e.key === 'Enter') {
				e.preventDefault();
				if (pageIsHeld()) return;
				// A box that is read has it run by itself, unless one was going.
				const going = state.running;
				if (takeTyped(document.body) && (going || !state.running)) runApp();
				return;
			}
			if (e.key === 'Escape' && state.appSession.fromDesigner && !menuIsOpen() && !modalIsOpen()) {
				e.preventDefault();
				leaveAppRun();
				return;
			}
			// The author's way out of an app that offers none: one saved to open
			// as the app, with Edit off, would otherwise shut its own author out.
			if (mod && e.shiftKey && !e.altKey && e.key.toLowerCase() === 'e') {
				e.preventDefault();
				leaveAppRun();
				return;
			}
			if (mod && !e.altKey && ['s', 'z', 'y'].includes(e.key.toLowerCase()) && !isTyping(e.target)) e.preventDefault();
			return;
		}
		if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
			e.preventDefault();
			// Behind a window that is to be answered first nothing is run: the
			// key is that window's (see ./modal.js).
			if (!pageIsHeld()) runNow();
			return;
		}
		// Save, as everywhere: ⌘S writes it, ⇧⌘S asks where. Taken before the
		// modifier check below, which lets shift through to the other
		// shortcuts but not past this one.
		if ((e.metaKey || e.ctrlKey) && !e.altKey && (e.key === 's' || e.key === 'S')) {
			e.preventDefault();
			saveNow(e.shiftKey ? () => saveFile('json') : saveToFile);
			return;
		}
		// The command box, from a field being typed in as well. Not over a
		// window that is to be answered or closed first; and a Mac's Ctrl+K is
		// the text field's own, which cuts to the end of the line.
		if ((onMac() ? e.metaKey : e.ctrlKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'k') {
			e.preventDefault();
			if (!pageIsHeld()) openCommands();
			return;
		}
		if (!(e.metaKey || e.ctrlKey) || e.altKey) return;
		const key = e.key.toLowerCase();
		if (key !== 'z' && key !== 'y') return;
		// A field has an undo stack of its own, and it is the one meant by
		// Cmd+Z while typing in it. Ours takes back whole edits; the model has
		// not heard about the half-typed one yet.
		if (isTyping(e.target)) return;
		e.preventDefault();
		// Nor behind a window that is to be answered first: it is about the
		// model as it stands, and writes into the blocks it was opened on.
		if (pageIsHeld()) return;
		timeTravel(key === 'z' && !e.shiftKey);
	});

	// The draft is written a couple of seconds after the typing stops, so a tab
	// closed inside that window would lose the last edit -- which is the edit
	// somebody is most likely to want back. `pagehide` rather than
	// `beforeunload`: it is the one that fires when a tab is discarded or the
	// page goes into the back/forward cache, which are the cases this is for,
	// and it does not ask the browser for permission to run.
	// With what is in the box that is being typed in, which is no edit before the
	// box is left. Its lock goes with the page, and a page kept to come back to
	// lets go of it itself: what it was working on is there to offer meanwhile.
	// And a model put aside a moment ago, which may be on its way to the
	// browser's database still: it goes first, since it may be in no file, and
	// where there is no room for it the draft it had stays as it is.
	window.addEventListener('pagehide', () => {
		takeTyped(document.body);
		draftKeeper.flush({ apart: !asideStore.hurry() });
		drafts.release();
	});
	window.addEventListener('pageshow', (ev) => {
		if (!ev.persisted) return;
		drafts.hold();
		draftKeeper.note();
	});
	// And what the engines hold for it, which can be every realisation of a
	// sample: let go of when the page goes. Kept by the browser to come back
	// to (its back/forward cache), the page lets go of the runs its workers
	// hold, and the engines' with them, and says so when it is back: see
	// `letRunsGo`.
	let letGoOnLeaving = null;
	window.addEventListener('pagehide', (ev) => {
		if (!ev.persisted) forgetEngineClient();
		else letGoOnLeaving = letRunsGo();
	});
	window.addEventListener('pageshow', (ev) => {
		if (!ev.persisted || !letGoOnLeaving) return;
		const { beside } = letGoOnLeaving;
		letGoOnLeaving = null;
		// Drawn first: what the drawing finds missing has a notice of its own,
		// and there is room for one.
		drawAgain();
		flash('The page let its runs go when it was left, to free the memory they held: what is drawn stays, '
			+ 'and running the model again brings back the rest.'
			+ (beside ? ' The runs beside it come back when they are kept or opened again.' : ''), 'info');
	});
	// A run that was going while the page was out of sight was held back by
	// the browser, and what it timed is not kept: see `keepTimed`.
	document.addEventListener('visibilitychange', () => {
		if (document.visibilityState === 'visible') { lookAtItsFile(); return; }
		hiddenInRun = true;
		// Put behind another, a page may be stopped without being told, on a
		// phone most of all.
		draftKeeper.now();
	});

	// Another tab copied something. Nothing here has to be re-read -- the
	// menus ask `clipboardInfo` when they open, and that reads the shared
	// record every time -- but a Paste that has quietly become possible is
	// worth one line, because the reader is looking at this window and the
	// copy happened in the other one.
	shared.watch((rec) => {
		if (!rec) return;
		const from = rec.meta?.model;
		flash(`A copy was taken${from ? ` in ${from}` : ' in another tab'}. `
			+ 'Paste puts it here.', 'info');
	});

	// What this window was working on, and what windows that are gone were: asked
	// for now, and answered while the first model opens. This page's own draft is
	// another, so nothing it opens writes over them.
	drafts.hold();
	const held = drafts.look();

	const params = new URLSearchParams(location.search);
	const theme = params.get('theme');
	if (theme === 'light' || theme === 'dark') {
		document.documentElement.setAttribute('data-theme', theme);
	}
	// `decay` was this panel's name before half-lives joined the index lists
	// they belong to. A link written against the old name still works.
	if (params.has('tab')) {
		const want = params.get('tab');
		// One of the tabs there are, or the default: an unknown name left no
		// panel active and the window blank.
		const tab = want === 'decay' ? 'indexlists' : want;
		if ([...document.querySelectorAll('.tab')].some((t) => t.dataset.tab === tab)) selectTab(tab);
	}
	else selectTab('build');

	const wanted = params.get('model');
	// `?app` opens on the model's app, on its own, once the model is in: the
	// address to send somebody who is to use a model rather than edit it.
	appOpenRefused = ['0', 'off', 'no', 'false'].includes(params.get('app'));
	const appWanted = params.has('app') && !appOpenRefused;
	const openApp = () => { if (appWanted && state.appSession.mode !== 'run') enterAppRun({ fromDesigner: false }); };

	/*
	  `?model=draft` is how a model gets from one page of this window into the
	  tool on its own: what it names is the draft this window has already written
	  -- the pages are one origin, and one is written down as it is left. So the
	  model that was open comes with, unsaved edits and all. (The site page's own
	  full window does not go through it: that puts the page's header and footer
	  away around this frame, in place -- see ./sitechrome.js.)

	  Restored rather than offered, which is the one place that is right: the
	  reader has just said which model they mean by stepping out of the page
	  with it open, and a bar asking them to confirm it would be the editor
	  pretending not to know.

	  Nothing held means the draft was refused -- storage switched off, or a
	  model past the ceiling in ./autosave.js. Then this is the usual start and
	  says so, because the model silently not arriving is the one failure here
	  the reader would otherwise read as their work being gone.
	*/
	/*
	  `#m=…`: a model in the address itself, which is what *Share…* makes --
	  see ../io/applink.js. Opened as the app where the link asks, like any
	  other address with `?app`; a link that will not read says why and leaves
	  a new model, as a missing example does.
	*/
	const openLinked = (linked) => {
		const model = checkShape(decodeModel(linked), 'The link’s model');
		setModel(model, { label: model.name ? String(model.name) : 'Model from a link', link: true });
		openApp();
	};
	const linked = modelInHash(location.hash);
	// `?tab=help#the-keys`: a section of the Help, which is what the links in
	// it are.
	const toSection = () => goToHelp($('#panel-help'), params.get('doc'), location.hash.slice(1)).then((there) => {
		if (there) return;
		flash('The Help has no section with the name in the address: it may be called something else now. '
			+ 'The box at the top of the Help finds words in it.', 'warn');
	});
	if (state.tab === 'help' && linked == null) toSection();
	// Either of them put into the address of a page that is open: a browser
	// loads nothing where only what follows the `#` is another. The model that
	// is open is put aside, as by any other that takes its place.
	window.addEventListener('hashchange', () => {
		const pasted = modelInHash(location.hash);
		if (pasted == null) {
			if (state.tab === 'help' && location.hash.length > 1) toSection();
			return;
		}
		const opening = beginOpening();
		try {
			openLinked(pasted);
		} catch (e) {
			clearLinkAddress();
			flash(`${e.message} The model that was open is still here.`, 'warn');
		} finally {
			opening.end();
		}
	});
	if (linked != null) {
		try {
			openLinked(linked);
		} catch (e) {
			setModel(blankModel(), { label: 'New model' });
			flash(`${e.message} This is a new model instead.`, 'warn');
		}
		offerDraft(held);
		return;
	}

	if (wanted === 'draft') {
		const opening = beginOpening();
		held.then(async ({ own, left }) => {
			if (opening.overtaken()) { draftsLeft = own ? [own, ...left] : left; renderAsidePicker(); return; }
			const d = own ?? left[0] ?? null;
			draftsLeft = left.filter((x) => x !== d);
			if (!d || !await bringBackDraft(d)) {
				setModel(blankModel(), { label: 'New model', blank: true });
				flash('The model could not be carried over from the other page — it was not '
					+ 'being kept, so this is a new model. Nothing is lost: the '
					+ 'other page still has it.', 'warn');
			}
			renderAsidePicker();
			openApp();
		});
		return;
	}

	// A new, empty model -- what New gives -- unless the address names one of
	// the examples. The page is where a model is built, and opening it on one
	// of ours meant clearing that away before starting; the examples are one
	// choice away in the picker at the top. `?model=blank` still says the same
	// thing, for the links that were written when it had to be asked for.
	const start = EXAMPLES.some((e) => e.file === wanted) ? wanted : null;
	if (!start) {
		setModel(blankModel(), { label: 'New model', blank: true });
		if (wanted && wanted !== 'blank') {
			flash(`There is no example called “${wanted}”, so this is a new model. `
				+ 'The examples are in the list at the top.', 'warn');
		}
		offerDraft(held);
		openApp();
		return;
	}
	// Named before it arrives, so the picker does not show another example on
	// the way to this one. setModel says it again when it lands.
	noteModelSource({ example: start });
	loadExample(start)
		.catch((e) => {
			// Never leave an empty editor: fall back to a blank model so the
			// toolbar still works, and say why the example did not load.
			setModel(blankModel(), { label: 'New model' });
			flash(
				`Could not load the example (${e.message}). Started a blank model instead.`,
				'warn',
			);
		})
		// After the model is on screen either way: the offer sits above the
		// tabs and is about replacing what is there.
		.finally(() => {
			offerDraft(held);
			openApp();
		});
}

/** The line that offers a draft is answered, or has nothing to offer. */
function endDraftOffer() {
	draftOffered = null;
	const bar = $('#draft-offer');
	bar?.replaceChildren();
	if (bar) bar.hidden = true;
}

/**
 * What this tab was working on when it was last open, offered back; or, in a
 * tab that was working on nothing, what one that is gone left unsaved.
 *
 * Offered rather than restored. The tab may have been opened deliberately on
 * an example, or on a `?model=` link somebody sent; putting a draft over that
 * without asking would be the editor deciding what the reader meant. So it is
 * one line above the tabs, with the name and how long ago, and it goes as soon
 * as it is answered -- either way, because an offer that survives being
 * declined is a thing to keep declining. Another tab's is offered once, to
 * whichever opens next. Unanswered, each stays in the list at the top, under
 * *Put aside*.
 *
 * Nothing at all when there is no draft, which is the common case: a first
 * visit, a browser that keeps nothing, or a tab that was closed on a model as
 * its file has it.
 */
async function offerDraft(held) {
	const bar = $('#draft-offer');
	const { own, left } = await held;
	if (!bar) return;
	draftsLeft = own && !own.open ? [own, ...left] : [...left];
	const fresh = left.filter((d) => !d.offered);
	const d = own ?? fresh[0] ?? null;
	renderAsidePicker();
	if (!d || !await worthOffering(d)) { bar.hidden = true; return; }
	if (!own) drafts.offered(...fresh.map((x) => x.id));
	const done = endDraftOffer;
	const unsaved = d.meta.unsaved !== false;
	const typed = !!d.meta.typed;
	const restore = el('button', { type: 'button', className: 'primary' }, unsaved || typed ? 'Restore' : 'Open it again');
	restore.addEventListener('click', () => { done(); bringBackDraft(d); });
	const no = el('button', { type: 'button', className: 'ghost' }, unsaved || typed ? 'Discard' : 'Dismiss');
	no.addEventListener('click', () => {
		done();
		draftsLeft = draftsLeft.filter((x) => x !== d);
		renderAsidePicker();
		// Not from under a window that is still working on it.
		if (!d.open) drafts.remove(d.id);
	});
	const name = el('b', { title: draftTitle(d) }, shortName(draftTitle(d)));
	const when = el('span', { className: 'draft-when' }, autosave.howLongAgo(d.at));
	const others = own ? 0 : fresh.length - 1;
	const lost = !unsaved ? '. An edit on its JSON tab was not applied.'
		: `. Its last changes were not saved to a file${typed ? ', and an edit on its JSON tab was not applied' : ''}.`;
	bar.replaceChildren(
		el('span', { className: 'draft-what' }, ...(!own
			? ['Another tab was working on ', name, ' ', when, lost,
				others ? ` ${others} more like it ${others === 1 ? 'is' : 'are'} under Put aside in the list at the top.` : '']
			: unsaved || typed
				? ['This tab was working on ', name, ' ', when, lost]
				: ['This tab had ', name, ' open ', when, '. Everything in it is saved.'])),
		restore, no);
	bar.hidden = false;
	draftOffered = draftsLeft.includes(d) ? d.id : null;
}

/**
 * Whether there is anything to offer in a draft: not the model that is already
 * on screen, and not New or an example as they come, which are one choice away
 * and which drafts from before kept.
 */
async function worthOffering(d) {
	const m = d.meta;
	if (m.typed) return true;
	if (m.unsaved === undefined && 'edited' in m && !aside.worthPuttingAside({
		edited: !!m.edited,
		source: m.example ? { example: m.example } : { label: m.label, blank: !!m.blank },
	})) return false;
	const here = JSON.stringify(state.raw);
	return here.length !== d.bytes || await drafts.read(d.id) !== here;
}
