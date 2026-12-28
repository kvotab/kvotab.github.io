/**
 * Graphical model editor.
 *
 * SVG rather than canvas: nodes and edges are real elements, so hit-testing,
 * focus, keyboard handling and accessibility come from the DOM instead of
 * being rebuilt by hand.
 *
 * What is drawn:
 *   compartments   solid rounded boxes -- the state variables
 *   expressions    dashed boxes -- algebraic quantities
 *   transfers      curved arrows, labelled with the rate equation
 *   influences     dotted arrows into an expression from what it reads
 *   terminals      small bars for a transfer with no compartment at one end
 *
 * Geometry lives in project.layout, keyed by block name -- and, for a
 * connection's bend point, by "edge:<name>". That is the same separation
 * Ecolego keeps between its data model and its presentation model.
 *
 * Interaction notes, all learned the hard way:
 *
 *  - Dragging updates the DOM directly and re-renders only on release. A
 *    re-render mid-drag would replace the element the pointer is captured on,
 *    which looked like the node refusing to move while its edges followed.
 *  - Selection therefore toggles classes rather than re-rendering.
 *  - Every edge is a cubic Bezier leaving one node's side and entering
 *    another's, so a diagram of boxes does not read as a bundle of straight
 *    lines. A selected edge grows a handle you can drag to bend it.
 */

import * as ed from '../domain/edit.js';
import {
	qualifiedName,
	systemOf,
	baseName,
	parentOf,
	isWithin,
	reparent as reparentSystem,
} from '../domain/systems.js';
import {
	shapePath,
	shapeInset,
	shapeDecoration,
	shapeCorner,
	borderPoint,
	radiationTrefoil,
	sinkCloud,
	pipeTag,
} from './shapes.js';
import { openMenu, closeMenu } from './menu.js';
import { CanvasBar } from './canvasbar.js';
import { CanvasMap } from './canvasmap.js';
import { GRID } from '../domain/layout.js';

/**
 * What each line style is, as a dash pattern in model units.
 *
 * In model units so a dash keeps its proportions when the diagram is zoomed,
 * the way the line's own width does. The names are the canvas shapes' --
 * `SHAPE_DASHES` -- so the file format has one vocabulary for a line.
 */
const DASH_PATTERN = Object.assign(Object.create(null), {
	dashed: '7 5',
	dotted: '1.5 4',
});

/**
 * The kinds that carry a connect port on their right edge.
 *
 * A compartment takes transfers both ways; a far-field path is dragged *from*,
 * to deliver its release. Both therefore lose the `e` resize grip, which would
 * sit on this tool -- one list, so the two cannot drift apart again.
 */
const HAS_PORT = new Set(['compartment', 'farfield', 'waste_package']);

/** Which way each arrow key moves a selection, in grid steps. */
const NUDGE = Object.assign(Object.create(null), {
	ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1],
});
import { figureParts, figureSize, figureText, isDiagonal, ROLES } from './figures.js';
import { wheelPixels } from './wheel.js';
import {
	COPY,
	PICTURE_KINDS,
	copyItem,
	diagramSvgText,
	fileName,
	handOver,
	pictureSpec,
	rasterise,
	unionBox,
} from './picture.js';
import { INTERPOLATION_BLURB } from '../domain/lookup.js';
import { summariseTable, summarise } from './summary.js';
import { blockLines, fitLists, fitText, fitValue } from './nodelabels.js';
import { symbolTspans, symbolText, displayName } from './symbol.js';
import { inkFor } from './ink.js';
import { HoldingsBar } from './holdingsbar.js';
import {
	heldUnder, heldBy, peakOf, scaleFor, positionOn, tintAt, weightAt, amountText,
} from './holdings.js';
import { svg, throttled } from './parts.js';
import { isCompact } from './compact.js';
import { pinchOf, menuPress, menuPressed } from './touch.js';
import { hasSymbol } from '../domain/symbol.js';
import { sparkPath, tablePoints } from './lookup-editor.js';
import { markPath, MARK_W, MARK_H, arrangeIcon } from './icons.js';

// Fallbacks only: every node carries its own size, from ed.blockSize().
const NODE_W = 136;
const NODE_H = 54;

/**
 * The kinds that wear their tree glyph on the canvas as well.
 *
 * A far-field pathway, a waste package and the three blocks that remember are
 * all drawn as rectangles, and a transport as the same folder an ordinary
 * sub-system gets. Shape says which family a block is in and colour separates
 * the members -- but colour alone is a weak thing to ask a reader to hold, and
 * nothing at all for a reader who cannot tell two of them apart. So the glyph
 * the tree already uses is drawn in the corner of the body, once, in the same
 * geometry.
 *
 * **The rounded box is the crowded one.** Five kinds wear it -- a compartment,
 * an expression, the two reductions and a function -- and on the canvas they
 * carry a name and a dimension line and nothing else, so what tells them apart
 * is the fill colour and only that. A reader who is not holding five fills in
 * their head, or who cannot tell two of them apart at all, is looking at five
 * identical boxes. So the four that are *not* compartments say so.
 *
 * The compartment itself stays bare, and that is the rule rather than an
 * oversight: the shape's plain reading is "a compartment", a glyph means "this
 * looks like one and is not", and marking all five would leave the mark saying
 * nothing.
 *
 * Not every kind with a mark: a lookup table already draws its own curve, and
 * a parameter has a shape of its own. These are the ones whose shape is shared
 * with something else.
 *
 * **The diamond is left out on purpose.** A trigger and a disruptive event
 * share it, so by the rule above a trigger should be marked -- but a diamond
 * is 35 pixels tall by default and the guard below wants 45 before it will put
 * a glyph beside a name. Marking it would mean either a taller diamond or a
 * glyph at half scale, and both are a change to the shape language rather than
 * to this list. The two are told apart in the tree instead, where a trigger's
 * mark now exists; see `step` in ./icons.js.
 */
const GLYPH_KINDS = new Set([
	// Shares the rounded box with a compartment.
	'expression', 'index_reduction', 'block_reduction', 'function',
	// Shares a rectangle with a lookup table, and a folder with a sub-system.
	'farfield', 'waste_package', 'min_max', 'running_mean', 'snapshot', 'transport',
]);

/** How big the glyph is drawn on a node, and how far in from the corner. */
const GLYPH_SCALE = 1.5;
const GLYPH_PAD = 8;
const PORT_R = 7;
/** How far a terminal for an open-ended transfer sits from its node. */
const TERMINAL_GAP = 74;
/**
 * How far apart transfers that join the same two compartments are drawn.
 * Several are allowed -- two routes between the same places, or one per
 * process -- and on one path they would be a single line with two labels
 * written over each other.
 */
const BUNDLE_GAP = 34;
/**
 * How far apart two loose ends of the same block are stacked. Wide enough for
 * the tallest marker that sits at one: they used to be 26 apart, which was
 * room for a cloud and four short of a pipe tag, so a block with two of them
 * had the two drawn over each other.
 */
const TERMINAL_SLOT = 38;
/**
 * The pipe tag at an end that is in another sub-system: how much it holds and
 * how big that makes it. `gport` was taken -- that is the grip on a
 * compartment’s edge a connection is dragged out of -- so this wears the
 * other half of the name the request used for it.
 *
 * Sized from the character count rather than measured, like every other label
 * in this file: measuring means laying the text out first, and the tag has to
 * be drawn before it can be laid out. Mono at 10.5px advances 6.3px.
 */
const PIPE_CHARS = 12;
const PIPE_CHAR_W = 6.3;
/** The second line is smaller and proportional: sans at 9px averages 4.7px. */
const PIPE_SUB_CHARS = 15;
const PIPE_SUB_W = 4.7;
const PIPE_PAD = 8;
const PIPE_H = 30;
const pipeWidth = (name, sub) => PIPE_PAD * 2 + 13
	+ Math.max(name.length * PIPE_CHAR_W, sub.length * PIPE_SUB_W);
const PIPE_W_MAX = pipeWidth('x'.repeat(PIPE_CHARS), 'x'.repeat(PIPE_SUB_CHARS));
// How much room an open end needs beyond the node: the gap, plus the widest
// marker that sits at the end of it, plus a little air.
const TERMINAL_ROOM = TERMINAL_GAP + 40;
// A pipe tag is a good deal wider than the cloud that room was measured for,
// and reserving its width around every node in a diagram that has no pipes in
// it would zoom every flat model out by a sixth for a mark it does not have.
const PIPE_ROOM = TERMINAL_GAP + PIPE_W_MAX + 8;
/** Smallest node that still gets a resize grip rather than just handles. */
const GRIP = 7;
/**
 * A group's area: the radius of its corners, the band its name is written in
 * (inside `GROUP_HEAD`, the room above its blocks), and the size of one that
 * holds nothing yet.
 */
const GROUP_R = 12;
const GROUP_BAND = 24;
const EMPTY_GROUP = { w: 220, h: 120 };

/**
 * The Colour menu of a sub-system and of a group: how many of the colours the
 * model already uses it lists, the most used first -- a model imported from
 * Ecolego can have dozens -- and where the colour picker starts on one with no
 * colour of its own, the grey Ecolego gives a sub-system and a group.
 */
const COLOURS_OFFERED = 12;
const SYSTEM_COLOUR_START = '#c0c0c0';
const GROUP_COLOUR_START = '#e0e0e0';

/**
 * The button that folds a group up, on its band, and the one that opens it
 * out, on its folded node: where each sits from the corner, and how big. The
 * node is drawn where the area began, so the two are in one place on the
 * canvas, and a press there undoes the press before it. A second press within
 * `REFOLD_MS` of the first is the rest of a double-click, landing on the
 * button the first press drew, and is not taken for a third.
 */
const FOLD_AT = { x: 7, y: 5 };
const FOLD_SIZE = 14;
const REFOLD_MS = 500;

/**
 * How far a press on the empty canvas goes before it is a drag rather than a
 * click: the transfer grid's `PAN_SLACK`, in screen pixels. A click there
 * clears the selection; a drag only moves the view.
 */
const PAN_SLACK = 4;

/** The same for a finger, which trembles further, and how far round itself it reaches for a handle. */
const FINGER_SLACK = 8;
const FINGER_REACH = 22;

/**
 * How much further off a block's port may be than a grip and still be the one
 * meant, in pixels. On a diagram seen whole on a phone the two are closer to
 * each other than a finger can tell apart, and a block is joined to another far
 * more often than it is made larger.
 */
const PORT_FIRST = 6;

/** What Order is about, on the shape menu and on the bar. */
const ORDER_TITLE = 'Among the shapes. Every shape is drawn behind every block, which is what '
	+ 'makes a group box a group box.';

/**
 * How far the diagram zooms. In to 250%; out to 25% -- or, on a sub-system
 * too big to be seen whole at that, until it fits twice over, so that the
 * whole of it can always be brought into view. Never past 1%.
 */
const ZOOM_MAX = 2.5;
const ZOOM_MIN = 0.25;
const ZOOM_FLOOR = 0.01;

/**
 * Below this zoom the diagram is drawn without its words. A name at 12.5px is
 * three pixels high here, which is a smudge rather than a word, and laying the
 * smudges out again at every step of a zoom was most of what a zoom cost.
 */
const WORDS_ZOOM = 0.25;

/**
 * How big an arrowhead is: six of its line's widths across, which is what a
 * marker sized by its line (`markerUnits` left as `strokeWidth`) gives, so a
 * heavier line ends in a bigger point.
 *
 * Below WORDS_ZOOM the lines are not scaled but held at the width they have at
 * WORDS_ZOOM (`is-far` in app.css), and an arrowhead sized by its line was held
 * with it: the same size on the screen however small the blocks got, until it
 * was bigger than they were. Out there an arrowhead is sized in the drawing's
 * own units instead -- as big as it is at the end of a line of the theme's
 * width, six times `.gedge-line`'s 1.8 and an influence arrow's 1.2 -- and
 * gets smaller with everything else.
 */
const ARROW = 6;
const ARROW_FAR = { line: 10.8, influence: 7.2 };

/**
 * What lies outside the view is not drawn: see `_cull`. Something comes back
 * once it is within a quarter of the view's size of being seen, and goes once
 * it is more than three fifths away, so that a pan along the edge of a block
 * does not show and hide it at every step.
 */
const CULL_NEAR = 0.25;
const CULL_FAR = 0.6;

export class GraphEditor {
	/**
	 * @param {HTMLElement} container the box the canvas fills
	 * @param {object} hooks
	 * @param {{wheelHost?: HTMLElement}} [opts] where the wheel is listened
	 *   for, when that is something wider than the canvas itself -- the tab
	 *   the canvas fills, so the frame around it is not dead. See `_onWheel`.
	 */
	constructor(container, hooks = {}, { wheelHost = null } = {}) {
		this.container = container;
		this.hooks = hooks;
		this.wheelHost = wheelHost ?? null;
		this.project = null;
		this.selection = null;
		// Everything selected, as qualified names. `selection` is the one of
		// them the inspector shows; this is what an edit acts on. A connection
		// is selected on its own, so this holds at most one of those.
		this.picked = new Set();
		// The blocks a Cut has marked to be moved. Nothing has happened to
		// them; a Paste moves them and any edit takes the mark off.
		this.pendingCut = null;
		// The shapes selected, by id. Apart from the block selection rather
		// than mixed into it: a shape is annotation, so nothing that acts on a
		// selection of blocks -- copy, paste, move into a sub-system, the
		// inspector -- has anything to say about one. Picking either kind
		// clears the other, so Del and the menus never have to guess.
		this.pickedShapes = new Set();
		// Names the block search matched, or null when nothing is being
		// searched for. Emphasis only -- it hides nothing.
		this.matches = null;
		// Pan and zoom. Named camera, not view: `view` is the diagram's
		// show/hide flags, which live on the project.
		this.camera = { x: 0, y: 0, k: 1 };
		this.drag = null;
		this.connect = null;

		this.root = svg('svg', { class: 'graph-svg' });
		this.root.setAttribute('tabindex', '0');
		this.defs = svg('defs');
		this.root.append(this.defs);
		this._defineMarkers();

		this.viewport = svg('g', { class: 'graph-viewport' });
		// The shapes drawn on the canvas, behind everything: a group box round
		// four compartments has to be behind the four compartments. Called
		// `decor` in the DOM because `gshape-` already means a *block's*
		// outline -- see _renderNode.
		this.decorLayer = svg('g', { class: 'graph-decor' });
		// The areas of the groups open on this canvas: behind the lines and
		// the blocks, which are what they hold, and in front of the shapes,
		// which are drawing. See `_renderGroups`.
		this.groupLayer = svg('g', { class: 'graph-groups' });
		this.edgeLayer = svg('g', { class: 'graph-edges' });
		this.nodeLayer = svg('g', { class: 'graph-nodes' });
		this.overlay = svg('g', { class: 'graph-overlay' });
		this.viewport.append(
			this.decorLayer, this.groupLayer, this.edgeLayer, this.nodeLayer, this.overlay,
		);
		this.root.append(this.viewport);
		container.append(this.root);

		// A floating hint that follows the pointer while connecting.
		this.hint = document.createElement('div');
		this.hint.className = 'graph-hint';
		this.hint.hidden = true;
		container.append(this.hint);

		// What an empty diagram says. In the container rather than the
		// viewport, so it stays put and stays legible whatever the camera is
		// doing -- a note that zooms out with the model it is standing in for
		// is a note nobody can read.
		this.blank = document.createElement('div');
		this.blank.className = 'graph-blank';
		this.blank.hidden = true;
		container.append(this.blank);

		// The bar over the top of the canvas, with what the canvas menu is
		// reached for most for: see ./canvasbar.js. In the container for the
		// reason the note above is -- it stays put whatever the camera does.
		this.bar = new CanvasBar(this);
		container.append(this.bar.el);

		/** The fingers on the canvas, by pointer: where each is, in the window's pixels. */
		this.fingers = new Map();
		/** Whether the last press was a finger's, which reaches further and trembles more. */
		this._byFinger = false;
		/** *Select several*: see `setSeveral`. */
		this.several = false;
		this._bind();
		// How many times the diagram has been drawn; see `_changed`.
		this._renders = 0;
		// A resize moves nothing in the diagram: every node and every line is
		// placed in the model's own coordinates, and only the viewport
		// transform and the grid behind it depend on the size of the box they
		// are drawn in. Re-rendering rebuilt every node and every edge, and
		// re-tokenised every equation in the model to find the influence
		// links -- sixty times a second while the splitter is being dragged.
		//
		// The size is kept, for `_cull` to know what is in view without asking
		// the browser on every step of a pan: asked right after the camera has
		// moved, the answer would have to be laid out first.
		this._size = null;
		// The last size it was seen at: none while another tab is in front.
		this._shownSize = null;
		// Whether the canvas is out of sight -- another tab in front: see
		// `setShown`. A drawing asked for meanwhile is owed, and a fit too.
		this._hidden = false;
		this._fitOwed = false;
		this._ro = new ResizeObserver(() => {
			const r = this.root.getBoundingClientRect();
			this._size = { w: r.width, h: r.height };
			if (!this.project) return;
			// A phone turned on its side, or its panel opened beside the canvas:
			// a diagram that was seen whole is seen whole again.
			const was = this._shownSize;
			if (r.width && r.height) this._shownSize = this._size;
			const turned = !!was && r.width > 0 && (was.w !== r.width || was.h !== r.height);
			if (turned && isCompact() && this._wholeIn(was)) this.fit();
			else this._applyView();
		});
		this._ro.observe(container);

		// The map of the whole sub-system, in the corner: see ./canvasmap.js.
		// After the bar, so it is drawn over the canvas and under the menus.
		this.map = new CanvasMap(this);
		container.append(this.map.el);

		// The strip a run is shown on the diagram from, over the canvas's foot
		// as the bar is over its top: see ./holdingsbar.js and `setHoldings`.
		this.strip = new HoldingsBar(hooks.holdings ?? {});
		container.append(this.strip.el);
		// The run on show, when one is, and what it gives this canvas.
		this._held = null;
		this._heldPlan = null;
		this._heldParts = new WeakMap();
	}

	destroy() {
		this._ro.disconnect();
		this.map?.destroy();
		// The out-of-sight input a sub-system's colour is picked with.
		this._colourWell?.remove();
		if (this._onEscape) window.removeEventListener('keydown', this._onEscape, true);
	}

	/**
	 * The arrowhead for a line of a given colour, made once and reused.
	 *
	 * A marker cannot inherit its line's stroke without SVG 2's
	 * `context-stroke`, and that keyword survives to the *screen* everywhere
	 * this runs but not out of it: `diagramSvgText` inlines computed values,
	 * so an exported figure carried `fill:context-stroke` and a viewer without
	 * SVG 2 markers -- Illustrator, among others -- drew every arrowhead
	 * black. One marker per colour instead, which is a handful for any real
	 * model and needs nothing of the viewer.
	 */
	_arrowFor(color) {
		this._arrows ??= new Map();
		const had = this._arrows.get(color);
		if (had) return had;
		const id = `arrow-c${this._arrows.size}`;
		const m = svg('marker', {
			id, viewBox: '0 0 10 10', refX: 9, refY: 5,
			markerWidth: ARROW, markerHeight: ARROW, orient: 'auto-start-reverse',
		});
		const head = svg('path', { d: 'M 0 0 L 10 5 L 0 10 z' });
		head.style.setProperty('fill', color);
		m.append(head);
		this.defs.append(m);
		// Made while the diagram is zoomed out, it is made as the others are.
		this._arrowAt(m, this.root.classList.contains('is-far'));
		this._arrows.set(color, id);
		return id;
	}

	_defineMarkers() {
		for (const [id, cls] of [
			['arrow', 'mk-arrow'], ['arrow-sel', 'mk-arrow-sel'], ['arrow-dot', 'mk-arrow-dot'],
		]) {
			const m = svg('marker', {
				id, viewBox: '0 0 10 10', refX: 9, refY: 5,
				markerWidth: ARROW, markerHeight: ARROW, orient: 'auto-start-reverse',
			});
			m.append(svg('path', { d: 'M 0 0 L 10 5 L 0 10 z', class: cls }));
			this.defs.append(m);
		}
	}

	/**
	 * Sizes the arrowheads the lines end in for how far out the diagram is:
	 * by their line's width near to, and in the drawing's own units below
	 * WORDS_ZOOM (see ARROW_FAR). Only when that changes: the markers are
	 * shared by every line, and each change draws all of them again.
	 */
	_arrowsFar(far) {
		for (const m of this.defs.querySelectorAll('marker')) this._arrowAt(m, far);
	}

	_arrowAt(marker, far) {
		// The point of a connection being drawn is the preview's, which is
		// drawn to scale at any zoom.
		if (marker.id === 'arrow-sel') return;
		if (far) {
			const size = marker.id === 'arrow-dot' ? ARROW_FAR.influence : ARROW_FAR.line;
			marker.setAttribute('markerUnits', 'userSpaceOnUse');
			marker.setAttribute('markerWidth', String(size));
			marker.setAttribute('markerHeight', String(size));
		} else {
			marker.removeAttribute('markerUnits');
			marker.setAttribute('markerWidth', String(ARROW));
			marker.setAttribute('markerHeight', String(ARROW));
		}
	}

	// --- data ------------------------------------------------------------

	setProject(project) {
		// A menu is about one block, so a *different* model invalidates it.
		// Only a different one: this is called again on every edit with the
		// same object, and closing then would dismiss the menu the edit was
		// made from -- which is how a menu of toggles becomes one toggle.
		if (this.project && this.project !== project) {
			closeMenu();
			// The per-colour arrowheads belong to the model that asked for
			// them. A session that opens a dozen models would otherwise
			// accumulate a marker per colour of each.
			for (const el of this.defs.querySelectorAll('marker[id^="arrow-c"]')) el.remove();
			this._arrows = null;
		}
		// What reads what stays as it was worked out when the change the host
		// is drawing is one made here that moved something: see `_changed`.
		if (this._layoutOnly && project === this.project) this._keepReads = true;
		this.project = project;
		ed.autoLayout(project);
		this._placeLooseNodes();
		this.render();
	}

	/**
	 * @param {{kind: string, name: string}|null} sel the block the inspector shows
	 * @param {string[]|null} [picked] everything selected, when there is more
	 *   than one. Passed back by the application after its own round trip, so
	 *   that echoing a selection does not quietly collapse it to one block.
	 */
	/**
	 * @param {{kind: string, name: string}|null} sel
	 * @param {string[]|null} [picked]
	 * @param {{reveal?: boolean}} [opts] `reveal` brings the block's own
	 *   sub-system up on the canvas. Set by a selection made *elsewhere* -- a
	 *   row in the tree, a search result, a reference followed in the
	 *   Information view -- which is otherwise real and invisible: the
	 *   inspector fills in and the canvas goes on showing somewhere the block
	 *   is not. Not set when the diagram is merely being told what it already
	 *   knows, after an edit: dragging a block into a sub-system would then
	 *   dive into that sub-system, taking the canvas away from the diagram
	 *   being arranged.
	 */
	setSelection(sel, picked = null, { reveal = false } = {}) {
		// Before the selection is stored, not after: `setSystem` clears the
		// selection, on the reasoning that what was selected is no longer on
		// screen. Here it is exactly what will be.
		if (reveal && sel?.name) {
			// A sub-system is shown by opening the one that holds it, so the
			// container itself is on screen rather than its contents.
			if (sel.kind === 'system') this.setSystem(parentOf(sel.name));
			// A group is drawn on its sub-system's canvas.
			else if (ed.isGroupId(sel.name)) this.setSystem(ed.groupSystem(sel.name));
			else if (ed.findBlock(this.project, sel.name)) this.setSystem(parentOf(sel.name));
		}
		this.selection = sel;
		const names = picked ?? (sel?.name ? [sel.name] : []);
		this.picked = new Set(names.filter((n) => this._selectable(n)));
		this._applySelection();
	}

	/** The keyboard to a block on the diagram, or to the diagram where it is not drawn as a box. */
	takeKeyboard(name) {
		const node = this._els('node').find((el) => el.dataset.name === name);
		(node ?? this.root).focus({ preventScroll: true });
	}

	/**
	 * A block has just been made and is nowhere to be seen.
	 *
	 * Parameters and lookup tables are not drawn unless asked for -- they are
	 * the model's inputs rather than its flow, and on a model of any size
	 * drawing them buries it. So a kind switched off in `Show` is added to a
	 * canvas that does not change, which reads as a click that did not take;
	 * this says where it went and where the switch is. It does not throw the
	 * switch itself: `show_parameters` is saved with the project, and turning
	 * on several hundred nodes because somebody added one is not a decision to
	 * make for them.
	 *
	 * **Only on adding, and only with the diagram in view.** It used to be said
	 * on every selection, from wherever the selection came from -- so clicking
	 * a parameter in the tree while reading the chart explained the diagram
	 * nobody was looking at. What is selected is answered by the Information
	 * view, which is on screen; this answers "where did the thing I just made
	 * go", which is only a question while the canvas is the thing in front of
	 * you. Public, because the left panel's own add buttons have to ask it too.
	 */
	sayIfNotDrawn(name) {
		const found = ed.findBlock(this.project, name);
		// A connection is an edge, and an edge is drawn whenever its ends are.
		if (!found || !ed.NODE_KINDS.includes(found.kind)) return;
		if (this._nodes().some((n) => n.name === name)) return;
		const plural = (ed.KIND_LABEL[found.kind] ?? found.kind).toLowerCase();
		this.hooks.onStatus?.(
			`${found.block.name} is here, but ${plural} are not drawn on the diagram. `
			+ `${menuPress()} the canvas for Show.`, 'info',
		);
	}

	/**
	 * Sets a diagram view toggle: show_expressions, show_parameters or
	 * show_influences. Stored on the project, so it survives a save.
	 */
	setViewOption(patch) {
		ed.setView(this.project, patch);
		// Nodes may have appeared: give any newcomer a position.
		this._placeLooseNodes();
		this.render();
		this.hooks.onChange?.({ layoutOnly: true });
	}

	/** `'none'`, `'all'` or `'selected'` -- see `influenceMode` -- or, as it used to be, on and off. */
	setShowInfluences(mode) {
		this.setViewOption({ show_influences: mode === true ? 'all' : mode === false ? 'none' : mode });
	}

	/**
	 * Gives a position to any node that has none.
	 *
	 * A block added from the block list, or one a diagram toggle has just
	 * revealed, arrives without geometry. `placeLoose` puts it under the middle
	 * of whatever reads it, below what is already drawn -- so a new parameter
	 * lands beneath the transfer that uses it rather than in a row of its own
	 * at the bottom of the model.
	 */
	_placeLooseNodes() {
		ed.placeLoose(this.project);
	}

	/** The current diagram view settings. */
	get view() { return ed.view(this.project); }

	/**
	 * The nodes of the sub-system being shown: its own blocks, of the kinds the
	 * view shows (`DRAWN_KINDS` in ../domain/edit.js), plus one node
	 * per sub-system inside it. A real model has hundreds of blocks in a dozen
	 * sub-systems, and drawing them all at once is a wall of boxes; this is the
	 * drill-down the desktop application has.
	 */
	_nodes() {
		const p = this.project;
		const v = this.view;
		const here = this.system ?? '';
		const out = [];

		const push = (block, kind) => {
			if (systemOf(block) !== here) return;
			const name = qualifiedName(block);
			const pos = p.layout?.[name] ?? { x: 0, y: 0 };
			const size = ed.blockSize(p, name, kind);
			out.push({
				kind,
				name,
				label: block.name,
				block,
				x: pos.x ?? 0,
				y: pos.y ?? 0,
				w: size.w,
				h: size.h,
				shape: block.shape ?? ed.defaultShapeFor(kind),
			});
		};

		for (const [many, kind, flag] of ed.DRAWN_KINDS) {
			if (!flag || v[flag]) for (const b of p[many] ?? []) push(b, kind);
		}

		const counts = ed.blockCounts(p, here);
		for (const child of ed.childSystems(p, here)) {
			const pos = p.layout?.[child] ?? { x: 0, y: 0 };
			const size = ed.blockSize(p, child, 'system');
			out.push({
				kind: 'system',
				name: child,
				label: baseName(child),
				// Its colour, where a block keeps its own, so that the node,
				// the map and the picture paint it as they paint a block's.
				block: { name: baseName(child), system: here, color: ed.systemColor(p, child) },
				count: counts.get(child) ?? 0,
				// A transport runs as a chain of compartments; the node says so.
				transport: ed.isTransport(p, child),
				x: pos.x ?? 0,
				y: pos.y ?? 0,
				w: size.w,
				h: size.h,
				shape: 'rounded',
			});
		}
		return this._foldGroups(out, here);
	}

	/**
	 * The groups of the canvas on show, as they bear on what is drawn as a
	 * node: what is inside a group that is folded up is not drawn, and the
	 * outermost folded group stands for it as one node, drawn like a
	 * sub-system's. Records, for the rest of the drawing, which group each
	 * node is in and which folded group stands for each hidden one.
	 *
	 * A folded group whose members are all of kinds the view is not showing
	 * is not drawn either, as they are not; one with nothing in it at all is,
	 * so that there is something to drop a block on.
	 */
	_foldGroups(out, here) {
		const p = this.project;
		const index = ed.groupIndex(p);
		const mine = ed.groupsOn(index, here);
		const g = {
			project: p, index, here, mine,
			// node name -> the innermost group it is in, or null
			of: new Map(),
			// hidden node name -> the folded group drawn for it
			folded: new Map(),
			// group id -> whether anything at all is in it, however deep
			occupied: new Set(),
		};
		this._groups = g;
		if (!mine.length) return out;
		const foldOf = (gid) => {
			for (const id of ed.groupChain(index, gid)) {
				if (index.get(id).decl.collapsed === true) return id;
			}
			return null;
		};
		const fill = (gid) => { for (const id of ed.groupChain(index, gid)) g.occupied.add(id); };
		for (const kind of ed.KINDS) {
			for (const b of p[kind] ?? []) {
				if (systemOf(b) !== here) continue;
				const gid = ed.groupOfBlock(b, index);
				if (gid) fill(gid);
			}
		}
		for (const child of ed.childSystems(p, here)) {
			const gid = ed.groupOfSystem(p, child, index);
			if (gid) fill(gid);
		}
		for (const info of mine) if (info.parent) fill(info.parent);
		const shown = [];
		const hidden = new Map();
		for (const n of out) {
			const gid = n.kind === 'system'
				? ed.groupOfSystem(p, n.name, index)
				: ed.groupOfBlock(n.block, index);
			g.of.set(n.name, gid);
			const f = gid ? foldOf(gid) : null;
			if (!f) { shown.push(n); continue; }
			g.folded.set(n.name, f);
			if (!hidden.has(f)) hidden.set(f, []);
			hidden.get(f).push(n);
		}
		this._groupCounts ??= new Map();
		for (const info of mine) {
			if (info.decl.collapsed !== true) continue;
			if (info.parent && foldOf(info.parent)) continue;
			const inside = hidden.get(info.id) ?? [];
			if (!inside.length && g.occupied.has(info.id)) continue;
			const size = ed.blockSize(p, info.id, 'group');
			const at = this._foldedAt(info, inside);
			if (!this._groupCounts.has(info.id)) {
				const deep = ed.groupMembers(p, info.id, index, { deep: true });
				this._groupCounts.set(info.id, deep.blocks.length + deep.systems.reduce(
					(t, s) => t + ed.blocksIn(p, s, { deep: true }).length, 0,
				));
			}
			g.of.set(info.id, info.parent);
			shown.push({
				kind: 'group',
				name: info.id,
				label: info.name,
				block: { name: info.name, system: here, color: info.decl.color },
				count: this._groupCounts.get(info.id),
				x: at.x,
				y: at.y,
				w: size.w,
				h: size.h,
				shape: 'rounded',
			});
		}
		return shown;
	}

	/**
	 * Where a folded group's node is drawn: where it was put, else where its
	 * area would begin round what it hides, else somewhere free.
	 */
	_foldedAt(info, inside) {
		const { decl } = info;
		if (Number.isFinite(decl.x) && Number.isFinite(decl.y)) return { x: decl.x, y: decl.y };
		const placed = inside.filter((n) => n.kind === 'group' || ed.getPosition(this.project, n.name));
		if (placed.length) {
			return {
				x: Math.min(...placed.map((n) => n.x)) - ed.GROUP_PAD,
				y: Math.min(...placed.map((n) => n.y)) - ed.GROUP_HEAD,
			};
		}
		return ed.freeSpotIn(this.project, info.system);
	}

	/** How many blocks a group holds, however deep, counted once per drawing. */
	_groupCountOf(id) {
		this._groupCounts ??= new Map();
		if (!this._groupCounts.has(id)) {
			const p = this.project;
			const deep = ed.groupMembers(p, id, this._groups?.index ?? ed.groupIndex(p), { deep: true });
			this._groupCounts.set(id, deep.blocks.length + deep.systems.reduce(
				(t, s) => t + ed.blocksIn(p, s, { deep: true }).length, 0,
			));
		}
		return this._groupCounts.get(id);
	}

	/**
	 * The areas of the groups open on this canvas, by id: `{id, name, decl,
	 * depth, x, y, w, h}`.
	 *
	 * An area is drawn round what the group holds -- its blocks and sub-system
	 * nodes, the folded groups in it, the areas of the open ones -- with
	 * `GROUP_PAD` to spare and `GROUP_HEAD` along the top for its name, which
	 * is the room the layout leaves (see `layoutGrouped` in edit.js). A group
	 * that has been made bigger by hand keeps that size as well. So the area
	 * always holds what is in it, whatever was dragged where, and moving one
	 * of its blocks out is something that can be seen.
	 *
	 * Worked out from the inside out, so an area holds the areas inside it
	 * rather than lying on top of them. One with nothing in it at all keeps a
	 * place of its own; one whose blocks are all of kinds the view is not
	 * showing is not drawn, as they are not.
	 */
	_groupFrames(nodes) {
		const frames = new Map();
		const g = this._groups;
		if (!g?.mine?.length) return frames;
		const { index } = g;
		const isFolded = (gid) => ed.groupChain(index, gid).some((id) => index.get(id).decl.collapsed === true);
		const depth = (gid) => ed.groupChain(index, gid).length;
		const boxes = new Map();
		const put = (gid, r) => {
			if (!gid) return;
			if (!boxes.has(gid)) boxes.set(gid, []);
			boxes.get(gid).push(r);
		};
		for (const n of nodes.values()) {
			// Only what has been put somewhere. A block nothing has placed yet
			// -- a recorder off an import -- is drawn at the origin, and an
			// area stretched out to the origin for it would cover the diagram.
			if (n.kind !== 'group' && !ed.getPosition(this.project, n.name)) continue;
			put(g.of.get(n.name), { x0: n.x, y0: n.y, x1: n.x + n.w, y1: n.y + n.h });
		}
		const open = g.mine.filter((info) => !isFolded(info.id))
			.sort((a, b) => depth(b.id) - depth(a.id));
		for (const info of open) {
			const inside = boxes.get(info.id) ?? [];
			const { decl } = info;
			let box = null;
			if (inside.length) {
				box = {
					x0: Math.min(...inside.map((r) => r.x0)) - ed.GROUP_PAD,
					y0: Math.min(...inside.map((r) => r.y0)) - ed.GROUP_HEAD,
					x1: Math.max(...inside.map((r) => r.x1)) + ed.GROUP_PAD,
					y1: Math.max(...inside.map((r) => r.y1)) + ed.GROUP_PAD,
				};
				if ([decl.x, decl.y, decl.w, decl.h].every(Number.isFinite)) {
					box.x0 = Math.min(box.x0, decl.x);
					box.y0 = Math.min(box.y0, decl.y);
					box.x1 = Math.max(box.x1, decl.x + decl.w);
					box.y1 = Math.max(box.y1, decl.y + decl.h);
				}
			} else {
				if (g.occupied.has(info.id)) continue;
				const at = Number.isFinite(decl.x) && Number.isFinite(decl.y)
					? { x: decl.x, y: decl.y }
					: ed.freeSpotIn(this.project, g.here);
				box = {
					x0: at.x,
					y0: at.y,
					x1: at.x + (Number.isFinite(decl.w) ? decl.w : EMPTY_GROUP.w),
					y1: at.y + (Number.isFinite(decl.h) ? decl.h : EMPTY_GROUP.h),
				};
			}
			frames.set(info.id, {
				id: info.id, name: info.name, decl, parent: info.parent, depth: depth(info.id),
				x: box.x0, y: box.y0, w: box.x1 - box.x0, h: box.y1 - box.y0,
			});
			put(info.parent, box);
		}
		return frames;
	}

	/** Draws the open groups' areas, the outermost first, so each holds the next. */
	_renderGroups(nodes) {
		this._frames = this._groupFrames(nodes);
		const order = [...this._frames.values()].sort((a, b) => a.depth - b.depth);
		for (const f of order) {
			const el = this._renderGroupFrame(f);
			this.groupLayer.append(el);
			this._keep('frame', el, { x0: f.x - 4, y0: f.y - 4, x1: f.x + f.w + 4, y1: f.y + f.h + 4 });
		}
		this._applyGroupSelection();
	}

	/**
	 * One group's area: a dashed outline round what it holds, its name in a
	 * band along the top, and a button that folds it up.
	 *
	 * Only the band and the outline take the pointer. The inside is the
	 * canvas: a drag there pans and a modifier-drag sweeps a selection, as
	 * anywhere else, which a group the size of the diagram would otherwise
	 * have taken away. The band is what moves the group, with everything in
	 * it.
	 */
	_renderGroupFrame(f) {
		const g = svg('g', {
			class: 'ggroup',
			'data-group': f.id,
			transform: `translate(${f.x} ${f.y})`,
		});
		// A colour given to the group is its outline's and its band's. Set as
		// a property, as every colour out of a file is here.
		if (f.decl.color) g.style.setProperty('--group-own', String(f.decl.color));
		const r = Math.min(GROUP_R, f.w / 2, f.h / 2);
		g.append(svg('rect', {
			class: 'ggroup-body', x: 0, y: 0, width: f.w, height: f.h, rx: r,
		}));
		const band = Math.min(GROUP_BAND, f.h);
		g.append(svg('path', {
			class: 'ggroup-head',
			d: `M 0 ${r} A ${r} ${r} 0 0 1 ${r} 0 H ${f.w - r} A ${r} ${r} 0 0 1 ${f.w} ${r} `
				+ `V ${band} H 0 Z`,
		}));
		g.append(svg('rect', {
			class: 'ggroup-edge', x: 0, y: 0, width: f.w, height: f.h, rx: r,
		}));
		g.append(this._foldButton(f.id, true, `Fold up ${f.name}`, 'Fold the group up into one node'));
		const count = this._groupCountOf(f.id);
		const counted = `${count} block${count === 1 ? '' : 's'}`;
		const room = f.w - 28 - 10 - (f.w >= 160 ? counted.length * 6 + 12 : 0);
		const name = svg('text', { class: 'ggroup-name', x: 28, y: 16 });
		name.textContent = fitText(f.name, Math.max(16, room), 'group');
		g.append(name);
		if (f.w >= 160) {
			const c = svg('text', { class: 'ggroup-count', x: f.w - 10, y: 16 });
			c.textContent = counted;
			g.append(c);
		}
		this._tip(g, `Group ${f.name} — ${counted}. Its blocks keep their names; `
			+ 'drag its band to move it with everything in it, or a block in or out of it.');
		return g;
	}

	/**
	 * The button in a group's corner: on its band, `folds` it up (a chevron
	 * pointing down, the way an open disclosure points); on its folded node, it
	 * opens it out (pointing right, a closed one's). One button, drawn in one
	 * place from the corner either way, so that the press that folds a group
	 * finds the one that opens it under the pointer.
	 */
	_foldButton(id, folds, label, tip) {
		const b = svg('g', {
			class: `ggroup-fold${folds ? '' : ' is-folded'}`, 'data-groupfold': id,
			transform: `translate(${FOLD_AT.x} ${FOLD_AT.y})`, role: 'button', 'aria-label': label,
		});
		b.append(svg('rect', { class: 'ggroup-fold-box', x: 0, y: 0, width: FOLD_SIZE, height: FOLD_SIZE, rx: 3 }));
		b.append(svg('path', {
			class: 'ggroup-fold-mark',
			d: folds ? 'M 3.5 5.5 L 7 9 L 10.5 5.5' : 'M 5.5 3.5 L 9 7 L 5.5 10.5',
		}));
		// A handle's tooltip, kept whether the diagram's are on or not, as a
		// grip's is.
		const title = svg('title');
		title.textContent = tip;
		b.append(title);
		return b;
	}

	/** Marks the selected groups' areas. */
	_applyGroupSelection() {
		for (const el of this._els('frame')) {
			const selected = this.picked.has(el.dataset.group);
			el.classList.toggle('is-selected', selected);
			el.classList.toggle('is-primary', this.selection?.name === el.dataset.group);
			// A selected group is never left out of the drawing: see `_cull`.
			if (selected) this._pins?.add(el);
		}
	}

	/**
	 * The group a point is in on this canvas: the innermost open area round
	 * it, or a folded group's node under it. `barred` says which groups cannot
	 * be the answer -- one being dragged, and what is inside it. Null for the
	 * canvas itself, outside every group.
	 *
	 * The areas are the ones drawn when the gesture began: what is being
	 * dragged must not stretch the area it is being dragged out of.
	 */
	_groupAt(point, barred = null) {
		const index = this._groups?.index;
		if (!index?.size) return null;
		const no = (id) => !!barred && barred(id);
		const nodes = this._nodes();
		for (let i = nodes.length - 1; i >= 0; i--) {
			const n = nodes[i];
			if (n.kind !== 'group' || no(n.name)) continue;
			if (point.x >= n.x && point.x <= n.x + n.w && point.y >= n.y && point.y <= n.y + n.h) return n.name;
		}
		let best = null;
		for (const f of this._frames?.values() ?? []) {
			if (no(f.id)) continue;
			if (point.x < f.x || point.x > f.x + f.w || point.y < f.y || point.y > f.y + f.h) continue;
			if (!best || f.depth >= best.depth) best = f;
		}
		return best?.id ?? null;
	}

	/** Lights up the group something would land in, while it is dragged. */
	_markDropGroup(id) {
		for (const el of this._els('frame')) {
			el.classList.toggle('is-drop', !!id && el.dataset.group === id);
		}
		for (const el of this._els('node')) {
			if (!el.classList.contains('gnode-group')) continue;
			el.classList.toggle('is-drop', !!id && el.dataset.name === id);
		}
	}

	/**
	 * Which visible node an endpoint belongs to: the block itself when it is in
	 * this sub-system, the sub-system node when it is inside one of them, and
	 * null when it is somewhere else in the model entirely.
	 */
	_visibleEnd(name) {
		if (name == null) return null;
		const here = this.system ?? '';
		const system = parentOf(name);
		let end;
		if (system === here) end = name;
		else if (!isWithin(system, here)) return null;
		else {
			// Inside a child: the first path component below this sub-system.
			const rest = here ? system.slice(here.length + 1) : system;
			const child = rest.split('.')[0];
			end = here ? `${here}.${child}` : child;
		}
		// ...and a block or a sub-system inside a group that is folded up is
		// drawn as that group, the way one inside a sub-system is drawn as it.
		return this._foldedFor(end) ?? end;
	}

	/** The folded group drawn for something on this canvas, if one is. */
	_foldedFor(name) {
		// What the last list of nodes found. Every drawing makes that list
		// before it asks this, so it is about the model on screen; anything
		// else is asked again.
		if (this._groups?.here !== (this.system ?? '') || this._groups.project !== this.project) {
			this._nodes();
		}
		return this._groups.folded.get(name) ?? null;
	}

	_nodeMap() { return new Map(this._nodes().map((n) => [n.name, n])); }

	// --- rendering ---------------------------------------------------------

	render() {
		if (!this.project) return;
		// Counted so `_changed` can tell whether the host re-rendered.
		this._renders++;
		// Which block reads which is a fact about the model, and working it
		// out means tokenising every equation in it -- 33 ms on a model of ten
		// thousand blocks. `_redrawEdges` needs it on every pointer move of a
		// node drag, where the model has not changed at all; it is re-derived
		// here instead, which is to say once per edit -- and not even then
		// when the drawing is for something that changes no equation: going
		// into a sub-system, or a move made on this canvas (`_keepReads`).
		if (!this._keepReads) this._influenceCache = null;
		this._keepReads = false;
		// Out of sight, nothing is drawn: showing the canvas draws it
		// (`setShown`). What the menus and the counts ask of the model meanwhile
		// is worked out again when they ask -- the groups on this canvas and
		// what each holds -- rather than read off the last drawing, which may
		// be of another sub-system or of the model before the edit.
		if (this._hidden) {
			this._behind = true;
			this._groups = null;
			this._groupCounts = new Map();
			return;
		}
		this._behind = false;
		// What the run on show gives this canvas is worked out for each
		// drawing: another sub-system holds other blocks. See `setHoldings`.
		this._heldPlan = null;
		// Which connections a disabled compartment takes with it, once per
		// render rather than once per line.
		this._impliedOff = ed.implicitlyDisabled(this.project);
		// Whether the keyboard was on this diagram. Every node is thrown away
		// and rebuilt below, so the focused one stops existing and focus falls
		// to the document -- and the key listener is on this root, which means
		// ⌘C, ⌘X, ⌘V and Del quietly stopped working after any edit until
		// the canvas was clicked again. Cloning twice in a row is the obvious
		// way to meet it.
		const had = this.root.contains(document.activeElement);
		this._openSlots = new Map();
		// Where each connection was actually drawn. The open-end slot counter
		// advances on every call, so asking _geometry twice for the same
		// connection gives two different answers: everything that needs a
		// connection's geometry after it is drawn reads it from here.
		this._geo = new Map();
		// What each folded group holds, counted again for each drawing: an
		// edit may have moved something in or out of one.
		this._groupCounts = new Map();
		// Everything drawn, by layer and in the order drawn, with where each
		// reaches: `_cull` takes what is out of view out of the document. The
		// drawing that follows fills it again.
		this._drawn = {
			node: { parent: this.nodeLayer, items: [], at: new Map() },
			edge: { parent: this.edgeLayer, items: [], at: new Map() },
			frame: { parent: this.groupLayer, items: [], at: new Map() },
		};
		// And how far the drawing reaches, for the zoom and the map; worked
		// out when one of them first asks.
		this._extent = undefined;
		const nodes = this._nodeMap();
		this._bundles = this._bundleConnections(nodes);
		this.decorLayer.replaceChildren();
		this.groupLayer.replaceChildren();
		this.edgeLayer.replaceChildren();
		this.nodeLayer.replaceChildren();
		this.overlay.replaceChildren();
		this._applyView();

		this._renderDecor();
		this._renderGroups(nodes);
		this._renderEdges(nodes);
		for (const n of nodes.values()) {
			const el = this._renderNode(n);
			this.nodeLayer.append(el);
			this._keep('node', el, nodeBox(n));
		}
		// The run on show, on what has just been drawn -- in view or not, so
		// that what a pan brings in comes in painted.
		this._applyHoldings();
		this._applySelection();
		this._applyDecorSelection();
		this._applySearch();
		// A re-render throws the badges away with everything else, so they go
		// back on here rather than only when the problem list changes.
		this._applyProblems();
		// The same for a pending cut, which outlives a redraw -- going into a
		// sub-system to paste there *is* a redraw, and is the one navigation
		// the mark exists to allow.
		this._applyPendingCut();
		this._renderBlank(nodes.size);
		// What is out of view is left out of the drawing; see `_cull`.
		this._cull();
		// The bar's switches, which the menu or an undo may have changed.
		this.bar?.sync();
		// And the map, of what has just been drawn.
		this.map?.changed();
		// The strip's keys are this canvas's own: see `_syncStrip`.
		if (this._held) this._syncStrip();
		// Back to the diagram itself rather than to the node that had it: what
		// is selected after an edit is often something else, and the root is
		// where the keys are listened for.
		if (had && !this.root.contains(document.activeElement)) {
			this.root.focus({ preventScroll: true });
		}
	}

	/**
	 * The note on an empty diagram, and a way out of it.
	 *
	 * An empty canvas gives no clue that right-clicking it is how a model gets
	 * started -- and the line under the diagram that used to say so is off by
	 * default. So the emptiness says it itself, and only while it lasts: one
	 * block on the canvas and the note is gone.
	 *
	 * Three different things look identical from here, and saying the wrong
	 * one is worse than saying nothing: a model with nothing in it, a
	 * sub-system with nothing in it, and a view whose blocks are all switched
	 * off under Show. Only the first of them is an invitation to add a block.
	 */
	_renderBlank(count) {
		// A group's area is something drawn too, the area of an empty one
		// included: a canvas holding one is not blank.
		if (count || this._frames?.size) { this.blank.hidden = true; return; }
		const here = this.system ?? '';
		const all = ed.allBlocks(this.project);
		const mine = all.filter((b) => systemOf(b) === here);

		let title;
		let detail;
		if (!all.length) {
			title = 'This model has no blocks yet.';
			detail = `${menuPress()} the background to add one — a compartment to `
				+ 'hold an inventory, an expression to work something out, a '
				+ 'parameter for a constant. Drag the handle on a '
				+ 'compartment’s right edge onto another to connect them.';
		} else if (mine.length) {
			// Blocks here, none of them drawn: every kind they belong to is
			// switched off. Adding another would go the same way.
			title = `Nothing shown${here ? ` in ${here}` : ''}.`;
			detail = `${mine.length} block${mine.length === 1 ? '' : 's'} here, `
				+ `all of a kind the diagram is not showing. ${menuPress()} the `
				+ 'background and look under Show.';
		} else {
			title = here ? `Nothing in ${here} yet.` : 'Nothing at the top level yet.';
			detail = here
				? `${menuPress()} the background to add a block to this sub-system, `
					+ 'or go up to where the rest of the model is.'
				: `The model’s blocks are all inside sub-systems. ${menuPress()} `
					+ 'the background to add one here.';
		}

		this.blank.replaceChildren();
		this.blank.append(Object.assign(document.createElement('b'), {
			textContent: title,
		}));
		this.blank.append(Object.assign(document.createElement('span'), {
			textContent: detail,
		}));
		if (!mine.length) {
			const button = (words, className, does) => {
				const b = document.createElement('button');
				b.type = 'button';
				b.className = className;
				b.textContent = words;
				b.addEventListener('click', does);
				return b;
			};
			const acts = document.createElement('div');
			acts.className = 'graph-blank-acts';
			acts.append(button('Add a compartment', 'primary', () => {
				// The middle of what is on screen, in the model's own
				// coordinates, so the first block lands where the eye already
				// is rather than at an origin that may be off-screen.
				const r = this.root.getBoundingClientRect();
				this._addNodeAt('compartment', {
					x: (r.width / 2 - this.camera.x) / this.camera.k,
					y: (r.height / 2 - this.camera.y) / this.camera.k,
				});
			}));
			this.blank.append(acts);
			// An empty model is where work starts, and most of it starts from
			// something: an example, a file, or somebody showing how.
			if (!all.length && this.hooks.onStart) {
				acts.append(button('Examples and files…', 'ghost', () => this.hooks.onStart()),
					button('Show me how', 'ghost is-steps', () => this.hooks.onFirstSteps?.()));
				const files = this.hooks.recentFiles?.() ?? [];
				if (files.length) {
					const again = document.createElement('div');
					again.className = 'graph-blank-files';
					again.append('Opened lately:', ...files.map(({ id, name }) => button(name, '', () => this.hooks.onRecent(id))));
					this.blank.append(again);
				}
			}
		}
		this.blank.hidden = false;
	}

	/** What the note on an empty model offers has changed: the files opened lately have been read. */
	offersChanged() {
		if (!this.blank.hidden) this._renderBlank(this._nodes().length);
	}

	/** Every shape on this canvas, in the order they are drawn. */
	_renderDecor() {
		this._shapes = ed.shapesIn(this.project, this.system ?? '')
			.map((sh) => ed.readShape(sh));
		for (const sh of this._shapes) this.decorLayer.append(this._renderShape(sh));
		// A note's text is wrapped to its page, and wrapping needs to know how
		// wide the words come out -- which is only true once the element is in
		// the document and wearing its face. So it is laid out here rather
		// than built above.
		for (const sh of this._shapes) {
			if (figureText(sh.figure) !== 'note') continue;
			const t = this.decorLayer.querySelector(`[data-note="${sh.id}"]`);
			if (t) this._layoutNoteText(t, sh);
		}
	}

	/**
	 * Wraps a note's text across its page.
	 *
	 * SVG has no wrapping: a `<text>` is one line however long it is. So the
	 * words are measured against the page's inner width and broken into one
	 * `<tspan>` per line -- measured on this very element, so the answer is in
	 * the face and size it is actually drawn in rather than in an estimate of
	 * them. Lines the writer typed are kept: a note is written in lines.
	 *
	 * The block is centred down the page, which reads right whether the note
	 * holds two words or twenty. Overflowing it is allowed and deliberate --
	 * the note can be dragged larger, and silently cutting somebody's words
	 * off would be worse than showing them past the edge.
	 */
	_layoutNoteText(t, sh) {
		const pad = Math.max(10, Math.min(sh.w, sh.h) * 0.09);
		const room = Math.max(12, sh.w - pad * 2);
		const measure = (text) => { t.textContent = text; return t.getComputedTextLength(); };
		const lines = [];
		for (const written of String(sh.text ?? '').split('\n')) {
			const words = written.split(/\s+/).filter(Boolean);
			if (!words.length) { lines.push(''); continue; }
			let line = words[0];
			for (const word of words.slice(1)) {
				const wider = `${line} ${word}`;
				if (measure(wider) <= room) line = wider;
				else { lines.push(line); line = word; }
			}
			lines.push(line);
		}
		t.textContent = '';
		const step = sh.text_size * 1.25;
		const x = { left: pad, center: sh.w / 2, right: sh.w - pad }[sh.text_align] ?? sh.w / 2;
		// The first line's baseline, so that the block of them sits centred.
		const top = sh.h / 2 - ((lines.length - 1) * step) / 2 + sh.text_size * 0.34;
		for (const [i, line] of lines.entries()) {
			const span = svg('tspan', {
				x: String(Math.round(x * 100) / 100),
				y: String(Math.round((top + i * step) * 100) / 100),
			});
			span.textContent = line;
			t.append(span);
		}
	}

	/**
	 * One shape.
	 *
	 * Three groups, and each has a reason. The art is what you see. The hit
	 * layer is the same outlines with a fat transparent stroke, because a
	 * shape with no fill has no interior to click and a two-pixel line is not
	 * a target -- the same trick the connections use. And the text sits
	 * outside the flip, or a flipped arrow would carry mirrored writing.
	 */
	_renderShape(sh) {
		const g = svg('g', {
			class: 'gdecor',
			'data-decor': sh.id,
			// The line style as an attribute rather than a property, so the
			// dash pattern can be written once in the stylesheet in terms of
			// the line's own width -- a two-pixel dash and a five-pixel one
			// want different gaps.
			'data-dash': sh.dash,
			transform: `translate(${sh.x} ${sh.y})`,
		});
		// Colours as custom properties on the shape itself, so the stylesheet
		// decides what each token *is* -- once per theme -- and the export
		// picks up whatever it resolved to. A fill of `none` has to stay
		// `none` rather than become transparent: transparent is painted, and a
		// painted interior would swallow every click inside a group box.
		g.style.setProperty('--decor-line',
			sh.line === 'none' ? 'none' : `var(--shape-${sh.line})`);
		g.style.setProperty('--decor-width', String(sh.line_width));
		// No fill is a class rather than a value, and that is not a style
		// choice: the fill is mixed down from the token with `color-mix`, and
		// `color-mix(in oklab, none 22%, transparent)` is not a colour -- the
		// declaration would be thrown out and `fill` would fall back to its
		// initial value, which is black. A shape asked to be see-through would
		// come out solid.
		if (sh.fill === 'none') g.classList.add('is-unfilled');
		else g.style.setProperty('--decor-fill', `var(--shape-${sh.fill})`);

		const body = svg('g', { class: 'gdecor-flip' });
		if (sh.flip_x || sh.flip_y) {
			body.setAttribute('transform',
				`translate(${sh.flip_x ? sh.w : 0} ${sh.flip_y ? sh.h : 0}) `
				+ `scale(${sh.flip_x ? -1 : 1} ${sh.flip_y ? -1 : 1})`);
		}
		const parts = figureParts(sh.figure, sh.w, sh.h);
		const filled = sh.fill !== 'none';
		// No fill *and* no line is a shape that paints nothing. It is still
		// there, still catches the pointer along its outline, and still exports
		// as the nothing it is -- but on screen there was no way to find it
		// again: you would have to click within a few pixels of an edge you
		// cannot see, having forgotten where you drew it. So the editor draws a
		// ghost of it, and only the editor: `gdecor-ghost` is in picture.js's
		// list of chrome, so a saved picture has the shape the model has.
		const invisible = !filled && sh.line === 'none';
		const hit = svg('g', { class: 'gdecor-hit' });
		const art = svg('g', { class: 'gdecor-art' });
		const ghost = invisible ? svg('g', { class: 'gdecor-ghost' }) : null;
		for (const part of parts) {
			const role = ROLES[part.role] ?? ROLES.body;
			art.append(this._shapePart(part, {
				class: `gdecor-part gdecor-${part.role}`,
			}));
			// Only the areas that are painted can be hit inside; the rest is
			// caught by the fat stroke along their outlines.
			hit.append(this._shapePart(part, {
				class: 'gdecor-hit-part',
				fill: filled && role.fill !== 'none' ? 'transparent' : 'none',
			}));
			ghost?.append(this._shapePart(part, { class: 'gdecor-ghost-part' }));
		}
		body.append(hit, ...(ghost ? [ghost] : []), art);
		g.append(body);

		if (sh.text) g.append(this._shapeText(sh));
		return g;
	}

	/** A path or an ellipse, whichever the figure asked for. */
	_shapePart(part, attrs) {
		if (part.ellipse) {
			const [cx, cy, rx, ry] = part.ellipse;
			return svg('ellipse', { cx, cy, rx: Math.abs(rx), ry: Math.abs(ry), ...attrs });
		}
		return svg('path', { d: part.d, ...attrs });
	}

	/**
	 * A shape's own label.
	 *
	 * Where it goes is the figure's business: inside the boxes, along the top
	 * bar of a group box -- which is what that bar is for -- and underneath a
	 * picture, which is where a caption reads from.
	 */
	_shapeText(sh) {
		const where = figureText(sh.figure);
		const classes = ['gdecor-text', `gdecor-text-${where}`];
		// `sans` is the diagram's own face and needs no class; the other three
		// are named in app.css, where the stacks live.
		if (sh.text_font && sh.text_font !== 'sans') classes.push(`is-${sh.text_font}`);
		if (sh.text_bold) classes.push('is-bold');
		if (sh.text_italic) classes.push('is-italic');
		const t = svg('text', { class: classes.join(' ') });
		t.style.setProperty('--decor-text-size', `${sh.text_size}px`);
		if (where === 'note') {
			// Wrapped once it is in the document -- see `_layoutNoteText`.
			t.dataset.note = sh.id;
			t.setAttribute('text-anchor',
				{ left: 'start', right: 'end' }[sh.text_align] ?? 'middle');
			t.textContent = sh.text;
			return t;
		}
		if (where === 'top') {
			t.setAttribute('x', String(10));
			t.setAttribute('y', String(Math.min(30, Math.max(14, sh.h * 0.2)) / 2));
			t.setAttribute('text-anchor', 'start');
		} else if (where === 'below') {
			t.setAttribute('x', String(sh.w / 2));
			t.setAttribute('y', String(sh.h + sh.text_size * 0.9));
			t.setAttribute('text-anchor', 'middle');
		} else {
			t.setAttribute('x', String(sh.w / 2));
			t.setAttribute('y', String(sh.h / 2));
			t.setAttribute('text-anchor', 'middle');
		}
		t.textContent = sh.text;
		return t;
	}

	/** Marks the selected shapes, and puts the grips on a single one. */
	_applyDecorSelection() {
		for (const el of this.decorLayer.children) {
			el.classList.toggle('is-selected', this.pickedShapes.has(el.dataset.decor));
		}
		this._renderShapeHandles();
		this.bar?.syncArrange();
	}

	_renderShapeHandles() {
		for (const old of this.overlay.querySelectorAll('[data-decorbox]')) old.remove();
		// One at a time, as for a block: grips on one of several would offer
		// to resize whichever was clicked last.
		if (this.pickedShapes.size !== 1) return;
		const id = [...this.pickedShapes][0];
		const sh = (this._shapes ?? []).find((x) => x.id === id);
		if (!sh) return;
		this.overlay.append(this._renderShapeGrips(sh));
	}

	/**
	 * The ring and the grips round one shape.
	 *
	 * Eight for an area, two for a line: a line is drawn from one corner of
	 * its box to the other, so its ends *are* those corners and the six other
	 * grips would sit on nothing.
	 */
	_renderShapeGrips(sh) {
		const g = svg('g', { class: 'gdecor-handles', 'data-decorbox': sh.id });
		const x0 = Math.min(sh.x, sh.x + sh.w);
		const y0 = Math.min(sh.y, sh.y + sh.h);
		const w = Math.abs(sh.w);
		const h = Math.abs(sh.h);
		const diagonal = isDiagonal(sh.figure);
		if (!diagonal) {
			g.append(svg('rect', {
				class: 'gdecor-ring',
				x: x0 - 3, y: y0 - 3, width: w + 6, height: h + 6,
			}));
		} else {
			g.append(svg('line', {
				class: 'gdecor-ring gdecor-ring-line',
				x1: sh.x, y1: sh.y, x2: sh.x + sh.w, y2: sh.y + sh.h,
			}));
		}
		const corners = diagonal
			? [['nw', sh.x, sh.y], ['se', sh.x + sh.w, sh.y + sh.h]]
			: [
				['nw', x0, y0], ['n', x0 + w / 2, y0], ['ne', x0 + w, y0],
				['e', x0 + w, y0 + h / 2], ['se', x0 + w, y0 + h],
				['s', x0 + w / 2, y0 + h], ['sw', x0, y0 + h],
				['w', x0, y0 + h / 2],
			];
		for (const [corner, cx, cy] of corners) {
			const handle = svg('g', {
				class: `ggrip gdecor-grip ggrip-${corner}`,
				'data-decorgrip': corner,
				'data-decorid': sh.id,
			});
			handle.append(svg('rect', {
				class: 'ggrip-hit', x: cx - 9, y: cy - 9, width: 18, height: 18,
			}));
			handle.append(svg('rect', {
				class: 'ggrip-dot',
				x: cx - GRIP / 2, y: cy - GRIP / 2, width: GRIP, height: GRIP, rx: 2,
			}));
			const title = svg('title');
			title.textContent = diagonal ? 'Drag to move this end' : 'Drag to resize';
			handle.append(title);
			g.append(handle);
		}
		return g;
	}

	_renderEdges(nodes) {
		// A connection is drawn where both of its ends are visible from here:
		// as themselves, as the sub-system node containing them, or -- when an
		// end is elsewhere in the model -- as an open end that says so.
		const here = this.system ?? '';
		const place = (conn, kind) => {
			// One end outside the model -- a source term coming in, an outflow
			// going out. The other end is the only thing such a connection
			// says, so it belongs on that block's own canvas and nowhere else.
			// Drawn on the ancestors as well, it was the same arrow a second
			// time against the sub-system node standing for the block: every
			// model with a source term deep in it grew a disc at the top level
			// pointing at a sub-system, saying nothing the canvas holding the
			// block does not say better.
			if (kind === 'inflow' || conn.from == null || conn.to == null) {
				const real = (kind === 'inflow' ? null : conn.from) ?? conn.to;
				// Both ends outside is not a connection the editor will make,
				// and a file that has one should still show it -- once, at the
				// top, rather than on every canvas.
				if (real == null) { if (here) return null; }
				else if (parentOf(real) !== here) return null;
			}
			const from = kind === 'inflow' ? null : this._visibleEnd(conn.from);
			const to = this._visibleEnd(conn.to);
			const fromOff = kind !== 'inflow' && conn.from != null && from == null;
			const toOff = conn.to != null && to == null;
			if (fromOff && toOff) return null;
			// A connection wholly inside a child sub-system is that child's
			// business, not this view's.
			if (from != null && from === to) return null;
			return {
				...conn,
				from: kind === 'inflow' ? null : from,
				to,
				_elsewhere: (fromOff ? 'from' : null) ?? (toOff ? 'to' : null),
				_awayFrom: fromOff ? conn.from : (toOff ? conn.to : null),
			};
		};

		// Which of them end in a pipe here, for the edits that move a bend or
		// a pipe to know whose point they are moving: see `_wayView`.
		this._pipesHere = new Set();
		// Every line drawn, in the order it was, with what it was drawn from:
		// a drag draws again only those at what it moves (`_redrawEdges`).
		this._lines = [];
		const draw = (shown, kind) => {
			const els = this._renderConnection(shown, nodes, kind);
			if (!els.length) return;
			this.edgeLayer.append(...els);
			const name = qualifiedName(shown);
			const geo = this._geo.get(name);
			for (const el of els) this._keep('edge', el, { ...geo.box });
			this._lines.push({ shown, kind, name, slot: geo.slot, els });
		};
		for (const t of this.project.transfers ?? []) {
			const shown = place(t, 'transfer');
			if (shown?._elsewhere) this._pipesHere.add(qualifiedName(t));
			if (shown) draw(shown, 'transfer');
		}
		for (const s of this.project.inflows ?? []) {
			const shown = place({ ...s, from: null }, 'inflow');
			if (shown?._elsewhere) this._pipesHere.add(qualifiedName(s));
			if (shown) draw(shown, 'inflow');
		}
		// All of them, or only those of the blocks selected. The second draws
		// them all as well and lets the selection say which are seen: which
		// that is changes with every click, and a click marks the canvas
		// rather than drawing it again (see `_applySelection`). Drawn, but out
		// of the document until a selection chooses them (`_shut`).
		const influence = ed.influenceMode(this.project);
		this.root.classList.toggle('shows-chosen-influences', influence === 'selected');
		this._chosenOnly = influence === 'selected';
		this._readArrows = influence === 'none' ? [] : this._influences(nodes);
		const tips = !!this.view.show_tooltips;
		for (const entry of this._readArrows) {
			const g = this._influenceElement(entry, nodes, tips);
			if (!g) continue;
			const out = this._chosenOnly && !!this._drawn;
			if (!out) this.edgeLayer.append(g);
			this._keep('edge', g, entry.box, out);
		}
	}

	/**
	 * Which of a connection's points this canvas moves: its own pipe's, when
	 * it is drawn here as a pipe into another sub-system, or the bend of the
	 * whole drawing. See `waypointKey` in ../domain/edit.js.
	 */
	_wayView(name) {
		return this._pipesHere?.has(name) ? (this.system ?? '') : null;
	}

	_applyView() {
		const { x, y, k } = this.camera;
		this.viewport.setAttribute('transform', `translate(${x} ${y}) scale(${k})`);
		this._applyGrid();
		// Too far out for words to be read: see WORDS_ZOOM. Only written when
		// it changes, since it restyles every word on the canvas -- and holds
		// the lines at the width they have there, with their arrowheads sized
		// to go on shrinking with the drawing (`_arrowsFar`).
		const far = k < WORDS_ZOOM * 0.999;
		if (far !== !!this._far) {
			this._far = far;
			this.root.classList.toggle('is-far', far);
			this._arrowsFar(far);
		}
		this._cull();
		// The zoom the bar says, however it changed: its buttons, the menu,
		// the wheel, a fit.
		this.bar?.syncZoom();
		// And where the view is on the map.
		this.map?.moved();
	}

	/**
	 * Takes what is out of view out of the document, and puts back what has
	 * come into it.
	 *
	 * Every block, line and group's area is drawn, and kept in `_drawn` in
	 * the order drawn -- a selection, a search or a problem marks it whether
	 * it is in view or not, and a picture is made of all of it -- but only
	 * what is in view, or nearly, is in the document. On a sub-system of
	 * four hundred blocks and a thousand lines, panning repainted all of them
	 * at every step, and a zoom laid every one of them out again for the new
	 * scale: hidden is not enough for that, since a change of scale reaches
	 * everything under the transform, displayed or not.
	 *
	 * Put back in its place among the others, so that what is drawn over
	 * what stays as it was. Never taken out: the blocks selected (a drag
	 * moves them, in view or not), the one Tab lands on, whatever has the
	 * keyboard, and what a drag of a group is carrying. Before the canvas has
	 * a size, nothing is.
	 */
	_cull() {
		const drawn = this._drawn;
		if (!drawn) return;
		const view = this._viewBoxes();
		const pins = this._pins;
		const dragged = this.drag?.pins;
		const active = typeof document === 'undefined' ? null : document.activeElement;
		const focused = active && active !== this.root && this.root.contains(active)
			? active.closest?.('.gnode, .ggroup') : null;
		for (const layer of [drawn.frame, drawn.edge, drawn.node]) {
			const { items, parent } = layer;
			// The nearest one after this that is in the document: what one
			// coming back goes in front of. Walking backwards finds it.
			let next = null;
			for (let i = items.length - 1; i >= 0; i--) {
				const it = items[i];
				const want = !this._shut(it) && (!view || it.el === focused || !!pins?.has(it.el)
					|| !!dragged?.has(it.el) || meets(it.box, it.out ? view.near : view.far));
				if (want === it.out) {
					if (want) {
						parent.insertBefore(it.el, next?.parentNode === parent ? next : null);
						it.out = false;
					} else {
						it.el.remove();
						it.out = true;
					}
				}
				if (!it.out) next = it.el;
			}
		}
	}

	/**
	 * Notes an element just drawn into a layer, with where its drawing
	 * reaches; `out` when it was not put into the document.
	 */
	_keep(kind, el, box, out = false) {
		const layer = this._drawn?.[kind];
		if (!layer) return;
		const item = { el, box, out, arrow: kind === 'edge' && !!el.dataset?.influence, chosen: false };
		layer.items.push(item);
		layer.at.set(el, item);
	}

	/**
	 * Whether a drawn element stays out of the document wherever the view is:
	 * an influence arrow, while influences are shown for the selection only,
	 * that no block selected has chosen. On a sub-system of three thousand
	 * lines that is seven thousand arrows, two fifths of everything drawn, and
	 * hidden in the document they still cost every zoom and every restyle.
	 */
	_shut(it) {
		return !!this._chosenOnly && it.arrow && !it.chosen;
	}

	/**
	 * Every element drawn into a layer -- 'node', 'edge' or 'frame' -- in the
	 * document or not, in the order drawn.
	 */
	_els(kind) {
		const layer = this._drawn?.[kind];
		if (layer) return layer.items.map((it) => it.el);
		const parent = { node: this.nodeLayer, edge: this.edgeLayer, frame: this.groupLayer }[kind];
		return [...(parent?.children ?? [])];
	}

	/** The node drawn for a name, in the document or not. */
	_nodeEl(name) {
		const layer = this._drawn?.node;
		if (!layer) return this.nodeLayer.querySelector(`.gnode[data-name="${cssEscape(name)}"]`);
		return layer.items.find((it) => it.el.dataset.name === name)?.el ?? null;
	}

	/**
	 * Puts `fresh` where `old` were in a layer's order: into the document in
	 * their place when they were in it, and otherwise out of it, for `_cull`
	 * to bring in when it is in view.
	 */
	_replace(kind, old, fresh, box) {
		const layer = this._drawn?.[kind];
		if (!layer) {
			if (old[0]?.parentNode) old[0].replaceWith(...fresh);
			for (const el of old.slice(1)) el.remove();
			return;
		}
		const first = old.length ? layer.at.get(old[0]) : null;
		const inDoc = !!first && !first.out && old[0].parentNode === layer.parent;
		if (inDoc) for (const el of fresh) layer.parent.insertBefore(el, old[0]);
		let at = first ? layer.items.indexOf(first) : -1;
		for (const el of old) {
			const it = layer.at.get(el);
			el.remove();
			layer.at.delete(el);
			const i = it ? layer.items.indexOf(it) : -1;
			if (i < 0) continue;
			layer.items.splice(i, 1);
			if (i < at) at--;
		}
		const items = fresh.map((el) => ({
			el, box: { ...box }, out: !inDoc,
			arrow: kind === 'edge' && !!el.dataset?.influence, chosen: !!first?.chosen,
		}));
		if (at < 0) at = layer.items.length;
		layer.items.splice(at, 0, ...items);
		for (const it of items) layer.at.set(it.el, it);
		// Drawn again as the model has it; painted by the run on show.
		if (this._held) for (const el of fresh) this._paintHeld(kind, el);
	}

	/**
	 * The model's coordinates in view, grown by CULL_NEAR and by CULL_FAR of
	 * its size on every side: what comes back into the drawing, and what
	 * stays in it. Null while the canvas has no size.
	 */
	_viewBoxes() {
		const s = this._size;
		if (!s?.w || !s?.h) return null;
		const { x, y, k } = this.camera;
		const w = s.w / k;
		const h = s.h / k;
		const x0 = -x / k;
		const y0 = -y / k;
		const grow = (f) => ({ x0: x0 - w * f, y0: y0 - h * f, x1: x0 + w * (1 + f), y1: y0 + h * (1 + f) });
		return { near: grow(CULL_NEAR), far: grow(CULL_FAR) };
	}

	/**
	 * Puts everything back into the drawing, words included, for something
	 * that has to see all of it -- a picture of the diagram -- and returns
	 * what takes it out again.
	 */
	_showEverything() {
		// Drawn as at 100%, too: a picture has no zoom, and its lines and
		// arrowheads are the ones the model's own widths give.
		const far = this.root.classList.contains('is-far');
		if (far) {
			this.root.classList.remove('is-far');
			this._arrowsFar(false);
		}
		const brought = [];
		for (const layer of Object.values(this._drawn ?? {})) {
			let next = null;
			for (let i = layer.items.length - 1; i >= 0; i--) {
				const it = layer.items[i];
				// Not an arrow the selection has not chosen: the screen does
				// not show it, and a picture is of what the diagram shows.
				if (it.out && !this._shut(it)) {
					layer.parent.insertBefore(it.el, next?.parentNode === layer.parent ? next : null);
					it.out = false;
					brought.push(it);
				}
				if (!it.out) next = it.el;
			}
		}
		return () => {
			if (far) {
				this.root.classList.add('is-far');
				this._arrowsFar(true);
			}
			for (const it of brought) {
				it.el.remove();
				it.out = true;
			}
		};
	}

	/**
	 * A coordinate as the grid wants it.
	 *
	 * `Snap to grid` decides, and holding Alt during the drag does the
	 * opposite of whatever it says -- read off the move event rather than the
	 * press, so it can be taken and released in the middle of a gesture, which
	 * is what the modifier is for: one block placed between the lines without
	 * changing the setting for everything after it.
	 *
	 * Not snapping still rounds to whole units. Model coordinates are written
	 * to the project file, and sub-pixel positions in a file are noise nobody
	 * asked for.
	 */
	_snap(v, ev = null) {
		const on = !!ed.view(this.project).snap_to_grid !== (ev?.altKey === true);
		return on ? Math.round(v / GRID) * GRID : Math.round(v);
	}

	/**
	 * The lattice behind the diagram: the one a drag snaps to, at the zoom it
	 * is being looked at.
	 *
	 * A CSS background rather than drawn geometry -- it is behind everything,
	 * never hit-tested, and repeating a gradient is what a browser is fastest
	 * at. It follows the camera, which it did not before: the grid was a fixed
	 * 20px screen lattice while a drag snapped to 10 model units, so the lines
	 * a block appeared to land on were not the ones it landed on.
	 *
	 * Stepped up when the pitch would be too fine to read: at a quarter zoom
	 * 10 units is 2.5 pixels, which is moire rather than a grid. Doubling
	 * keeps every drawn line a line the drag can land on.
	 *
	 * The pitch and the offset are the background's own properties, set on
	 * the svg, and not custom properties for the stylesheet to read: those are
	 * inherited, and changing one restyles every element under the svg -- on
	 * a sub-system of three thousand elements, a third of each frame of a pan.
	 */
	_applyGrid() {
		const on = !!ed.view(this.project).show_grid;
		this.root.classList.toggle('has-grid', on);
		if (!on) return;
		let step = GRID * this.camera.k;
		while (step > 0 && step < 9) step *= 2;
		const s = this.root.style;
		s.backgroundSize = `${step}px ${step}px`;
		s.backgroundPosition = `${this.camera.x}px ${this.camera.y}px`;
	}


	/**
	 * Which blocks the search above the block list matched, or null for "not
	 * searching". Marked with a class rather than re-rendering, the same way
	 * selection is: nothing about the diagram changes, only its emphasis.
	 */
	setSearch(names) {
		this.matches = names ?? null;
		this._applySearch();
	}

	/**
	 * Which blocks the model cannot run because of, and why.
	 *
	 * A Map from block name to the message, so the badge can say what is
	 * wrong when it is hovered. Applied the way search and selection are --
	 * classes on what is already drawn, never a re-render -- because this
	 * changes on every keystroke and the diagram of a real model is expensive
	 * to rebuild.
	 *
	 * The mark itself is the halo that selection uses: a wide stroke behind
	 * the body, so only its outer half shows and the block's own outline --
	 * solid for a compartment, dashed for everything algebraic -- survives
	 * intact. In red rather than the accent, plus a badge, because a red halo
	 * alone would be ambiguous on a block whose own colour is red.
	 */
	setProblems(byName) {
		this.problems = byName ?? null;
		this._applyProblems();
	}

	_applyProblems() {
		if (this._hidden) return;
		const bad = this.problems;
		// A mark is `{ level, message }`; a bare string is an error, which is
		// what the map held before warnings joined it.
		const markOf = (name) => {
			const m = bad?.get(name) ?? null;
			if (!m) return null;
			return typeof m === 'string' ? { level: 'error', message: m } : m;
		};
		const sized = new Map(this._nodes().map((n) => [n.name, n]));
		// Putting the warning list away turns the amber *halo* off with it and
		// leaves the badge. The two marks are not the same size of statement:
		// a halo is a ring around the whole block, drawn in the colour
		// selection uses, and on a model where a third of the blocks carry a
		// unit warning it is most of the diagram. The badge is one small
		// circle in a corner with the reason on it, which is what somebody who
		// has read the warnings and decided about them still wants -- a way to
		// find one again, not a way to be told about it.
		//
		// A problem is not affected: a model that will not run says so however
		// loudly it has to.
		const quiet = ed.view(this.project).show_warning_list === false;
		for (const el of this._els('node')) {
			// A sub-system node carries the mark of what is inside it -- see
			// `edit.propagateMarks` -- so a fault three levels down is a badge
			// on the box you can open to go and find it.
			const mark = markOf(el.dataset.name);
			el.classList.toggle('has-problem', mark?.level === 'error');
			el.classList.toggle('has-warning', mark?.level === 'warning' && !quiet);
			const badge = el.querySelector('.gnode-problem');
			if (!mark) { badge?.remove(); continue; }
			const n = sized.get(el.dataset.name);
			if (!n) continue;
			// Rebuilt rather than patched: it is one small group, and the
			// message it carries changes as the equation is typed.
			badge?.remove();
			el.append(this._problemBadge(n, mark.message, mark.level));
		}
		this._markEdgeProblems();
	}

	/** The problem marks of the lines: see `_applyProblems`. */
	_markEdgeProblems() {
		const bad = this.problems;
		const markOf = (name) => {
			const m = bad?.get(name) ?? null;
			if (!m) return null;
			return typeof m === 'string' ? { level: 'error', message: m } : m;
		};
		for (const el of this._els('edge')) {
			if (!el.dataset.edge) continue;
			const mark = markOf(el.dataset.edge);
			const message = mark?.message ?? null;
			el.classList.toggle('has-problem', mark?.level === 'error');
			el.classList.toggle('has-warning', mark?.level === 'warning');
			if (message) {
				let title = el.querySelector('title.gedge-problem');
				if (!title) {
					title = svg('title', { class: 'gedge-problem' });
					el.append(title);
				}
				title.textContent = message;
			} else {
				el.querySelector('title.gedge-problem')?.remove();
			}
		}
	}

	/**
	 * A tooltip on something drawn for the model -- a block, a connection's
	 * marks, an influence arrow -- when the view shows them, which by default
	 * it does not (`show_tooltips`; see DEFAULT_VIEW in ../domain/edit.js).
	 * The handles and the problem marks make their own, which every view has.
	 */
	_tip(parent, text) {
		if (!this.view.show_tooltips) return null;
		const title = svg('title');
		title.textContent = text;
		parent.append(title);
		return title;
	}

	/** The `!` in the corner, with the reason on it. */
	_problemBadge(n, message, level = 'error') {
		const g = svg('g', {
			class: `gnode-problem${level === 'warning' ? ' is-warning' : ''}`,
			transform: `translate(${n.w - 4} 4)`,
		});
		g.append(svg('circle', { class: 'gnode-problem-dot', r: 7.5 }));
		const mark = svg('text', { class: 'gnode-problem-mark', x: 0, y: 3.6 });
		mark.textContent = '!';
		g.append(mark);
		const title = svg('title');
		title.textContent = message;
		g.append(title);
		return g;
	}

	_applySearch() {
		if (this._hidden) return;
		const names = this.matches;
		this.root.classList.toggle('is-searching', !!names);
		for (const el of this._els('node')) {
			el.classList.toggle('is-match', !!names && names.has(el.dataset.name));
		}
		for (const el of this._els('edge')) {
			if (!el.dataset.edge) continue;
			el.classList.toggle('is-match', !!names && names.has(el.dataset.edge));
		}
	}

	/** Selection is a class toggle, never a re-render -- see the header note. */
	_applySelection() {
		// Out of sight it is put on when the canvas is drawn again.
		if (this._hidden) return;
		const name = this.selection?.name ?? null;
		const nodes = this._els('node');
		const edges = this._els('edge');
		// The one node Tab reaches: the primary selection, else the first.
		const stop = nodes.find((el) => el.dataset.name === name) ?? nodes[0] ?? null;
		// What `_cull` never leaves out: what is selected, which a drag
		// moves wherever it is, and the one node Tab lands on.
		const pins = new Set();
		for (const el of nodes) {
			const selected = this.picked.has(el.dataset.name)
				|| (this.selection?.kind === 'system' && el.dataset.name === name);
			el.classList.toggle('is-selected', selected);
			// Which of several is the one the inspector and the Information
			// view are describing. The rail and the tree both say so already;
			// on the diagram every member used to look identical, so the
			// answer to "which one am I editing" was somewhere else.
			el.classList.toggle('is-primary', el.dataset.name === name);
			el.setAttribute('tabindex', el === stop ? '0' : '-1');
			if (selected || el === stop) pins.add(el);
		}
		this._pins = pins;
		for (const el of edges) {
			if (el.dataset.edge) el.classList.toggle('is-selected', el.dataset.edge === name);
		}
		// Everything the selected block is joined to: what flows in and out of
		// it, and what reads it or is read by it. On a diagram of any size that
		// is the question you have when you click a block.
		for (const el of edges) {
			if (!el.dataset.edge && !el.dataset.influence) continue;
			el.classList.toggle('is-linked', !!name && this._touches(el, name));
		}
		// With influences shown for the selection only: every arrow into or
		// out of any block selected -- all of several, not only the one the
		// panels show -- and the canvas hides the rest.
		const chosen = new Set(this.picked);
		if (name) chosen.add(name);
		const kept = this._drawn?.edge?.at;
		for (const el of edges) {
			if (!el.dataset.influence) continue;
			const on = [...chosen].some((n) => this._touches(el, n));
			el.classList.toggle('is-chosen', on);
			// ...and on its record, which is what `_cull` brings it in by.
			const it = kept?.get(el);
			if (it) it.chosen = on;
		}
		this._renderEdgeHandle();
		this._renderNodeHandles();
		this._applyGroupSelection();
		this._cull();
		// What the bar's Arrange buttons have to work on.
		this.bar?.syncArrange();
	}

	/** Whether an edge element has the named block at either end. */
	_touches(el, name) {
		const influence = el.dataset.influence;
		if (influence) {
			const [from, to] = influence.split('->');
			return from === name || to === name;
		}
		// A connection carries its own name too: the line for the selected
		// transfer is already marked as selected, not merely linked.
		if (el.dataset.edge === name) return false;
		return el.dataset.from === name || el.dataset.to === name;
	}

	/**
	 * The whole diagram of the sub-system being shown as SVG, not the part in
	 * view: see picture.js for what travels with it and what is left behind.
	 *
	 * @returns {{text: string, width: number, height: number, opaque: string}|null}
	 *   `opaque` the ground it is drawn on; null where nothing is drawn
	 */
	picture() {
		// All of it, words included, whatever is in view and at whatever zoom:
		// a picture is of the diagram, not of the screen. Put back as it was
		// once the picture's text is made.
		const hideAgain = this._showEverything();
		try {
			// The shapes count: a group box drawn *round* the blocks reaches
			// past them, and a box taken from the blocks alone cropped its
			// edges off -- so a diagram whose annotation was the point of the
			// picture came out with the annotation cut away. So do the areas of
			// the open groups, whose bands stand higher over their blocks than
			// the picture's margin is wide.
			const box = unionBox([
				this.decorLayer.getBBox(), this.groupLayer.getBBox(), this.edgeLayer.getBBox(), this.nodeLayer.getBBox(),
			]);
			if (!box) return null;
			// The ground the canvas is drawn on, so a picture of a dark
			// diagram is not black shapes on nothing.
			const background = getComputedStyle(this.root).backgroundColor;
			const opaque = background && background !== 'rgba(0, 0, 0, 0)'
				? background
				: getComputedStyle(this.container).backgroundColor;
			return {
				opaque,
				...diagramSvgText({
					root: this.root,
					viewport: this.viewport,
					drop: [this.overlay],
					box,
					background: opaque,
					title: [ed.modelName(this.project), this.system ?? ''].filter(Boolean).join(' — '),
				}),
			};
		} finally {
			hideAgain();
		}
	}

	/**
	 * Saves the diagram as a picture, or puts it on the clipboard, which
	 * `handOver` has to be asked for at once.
	 *
	 * @param {'svg'|'png'|'jpeg'|'copy'} kind
	 */
	async savePicture(kind) {
		const spec = pictureSpec(kind);
		if (!spec) return;
		const made = this.picture();
		if (!made) {
			this.hooks.onStatus?.(
				'There is nothing on this diagram to make a picture of.', 'warn',
			);
			return;
		}
		const name = ed.modelName(this.project);
		const where = this.system ?? '';
		const { text, width, height, opaque } = made;
		const file = fileName([name, where], spec.extension);
		try {
			await handOver(kind, file, kind === 'svg'
				? Promise.resolve(new Blob([text], { type: spec.mime }))
				: rasterise(text, { width, height, mime: spec.mime, background: opaque }));
			this.hooks.onStatus?.(
				`${kind === COPY ? 'Copied' : `Saved ${file} —`} the whole ${where ? `${baseName(where)} ` : ''}diagram, `
				+ `${Math.round(width)}×${Math.round(height)}`
				+ (kind === 'svg' ? '.' : ' at 2× for print.'),
				'info',
			);
		} catch (e) {
			this.hooks.onStatus?.(`The picture could not be ${kind === COPY ? 'copied' : 'saved'}: ${e.message}`, 'warn');
		}
	}

	/** Resize grips for the selected node, if the selection is one. */
	_renderNodeHandles() {
		for (const old of this.overlay.querySelectorAll('[data-resize]')) old.remove();
		// Grips on one of several selected blocks would offer to resize the
		// one you happened to click last, which is not what the selection is
		// about any more.
		if (!this.selection || this.picked.size > 1) return;
		const n = this._nodes().find((x) => x.name === this.selection.name);
		// A folded group is the size every one is: there is nothing of its
		// own to make bigger.
		if (!n || n.kind === 'group') return;
		this.overlay.append(this._renderResizeHandles(n));
	}

	_renderNode(n) {
		// A folded group stands for blocks, as a sub-system does, and is not
		// one: it has no switch and no part in a transport.
		const block = n.kind !== 'system' && n.kind !== 'group';
		const g = svg('g', {
			class: `gnode gnode-${n.kind} gshape-${n.shape}`
				// Off by its own switch, or with the sub-system around it; a
				// sub-system node fades when it is the thing switched off.
				+ `${block && !ed.isEffectivelyEnabled(this.project, n.block) ? ' is-disabled' : ''}`
				+ `${n.kind === 'system' && !ed.isSystemEnabled(this.project, n.name) ? ' is-disabled' : ''}`
				+ `${n.kind === 'system' && n.transport ? ' is-transport' : ''}`
				+ `${block && ed.transportOf(this.project, n.block) ? ' is-transport-part' : ''}`,
			transform: `translate(${n.x} ${n.y})`,
			'data-name': n.name,
			// One tab stop for the whole diagram, not one per node: Tab lands
			// on the selected block, or the first when nothing is selected,
			// which `_applySelection` keeps up to date; Enter opens it and the
			// arrow keys nudge it. A model of four hundred blocks was four
			// hundred stops between the toolbar and the panel beside it.
			tabindex: '-1',
			role: 'button',
			'aria-label': `${n.kind} ${n.name}`,
		});

		// The selection ring: two strokes of the block's own outline, drawn
		// *behind* the body so that only their outer halves show. The body's
		// fill is opaque, so a wide faint stroke becomes a soft aura and a
		// narrow solid one becomes a crisp edge -- an exact echo of whatever
		// shape this block is, at no cost in geometry, and without repainting
		// the block's own outline. That outline is part of what the block is,
		// solid for a compartment and dashed for everything algebraic, and
		// losing it to a thick accent stroke meant a selected block stopped
		// saying what kind of block it was.
		const ring = shapePath(n.shape, n.w, n.h);
		g.append(svg('path', { class: 'gnode-glow', d: ring }));
		g.append(svg('path', { class: 'gnode-halo', d: ring }));

		// One path for every shape, so colour, stroke and hit area are shared.
		const body = svg('path', {
			class: 'gnode-body', d: shapePath(n.shape, n.w, n.h),
		});
		// A block may be any colour, so the label cannot rely on a theme ink:
		// light text on a pale fill is invisible. Pick the ink from the fill.
		// A colour comes out of the file, so it is written as a *property*
		// rather than pasted into a style string. `setAttribute('style', …)`
		// takes whatever it is given, so `red;stroke:url(#x)` set a second
		// property nobody asked for -- not script, since setAttribute does not
		// parse markup, but not the model's business either. The property
		// setter takes a colour or ignores it.
		const ink = n.block.color ? inkFor(n.block.color) : null;
		if (n.block.color) body.style.setProperty('fill', String(n.block.color));
		g.append(body);

		const decor = shapeDecoration(n.shape, n.w, n.h);
		if (decor) g.append(svg('path', { class: 'gnode-decor', d: decor }));

		// The kind's own glyph, in the top-left of the body. A transport is a
		// sub-system whose `kind` is `system`, so it is asked for by the flag
		// that makes it one.
		const glyphKind = n.kind === 'system' && n.transport ? 'transport' : n.kind;
		const glyph = GLYPH_KINDS.has(glyphKind) ? markPath(glyphKind) : null;
		// What is in the corner, which the lines keep clear of: nothing unless
		// a glyph is drawn there. A centred name over a glyph in the corner is
		// a name with a mark through it: `Mean_dose_after` on a 136-wide node
		// reaches the left edge, which is exactly where the glyph is.
		//
		// Taken from *both* sides of a line beside it rather than shifting the
		// name right. The name is the thing on the node and it is centred on
		// every other block; a name that sits off-centre because the block
		// happens to be a kind with a mark reads as a mistake, and a row of
		// them reads as several. A line under the glyph has the whole width,
		// and a name that would be cut beside it goes there: see
		// ./nodelabels.js.
		let corner = null;
		if (glyph) {
			const at = shapeInset(n.shape, n.w, n.h) + GLYPH_PAD;
			const gw = MARK_W * GLYPH_SCALE;
			const gh = MARK_H * GLYPH_SCALE;
			// Only where the body has room for it beside the name: a node
			// dragged down to forty across has room for its label and nothing
			// else, and a glyph there is most of the block.
			if (n.w >= at * 2 + gw + 44 && n.h >= gh + GLYPH_PAD + 20) {
				g.append(svg('path', {
					class: 'gnode-glyph',
					d: glyph,
					transform: `translate(${at} ${GLYPH_PAD}) scale(${GLYPH_SCALE})`,
				}));
				corner = { right: at + gw + 4, bottom: GLYPH_PAD + gh };
			}
		}

		// A folded group is drawn as a sub-system is -- a folder with what it
		// holds counted on it -- with the dashed outline its area has open, so
		// that the two containers are told apart at a glance: one changes the
		// names of what is in it, and this one does not.
		if (n.kind === 'group') {
			const tab = svg('path', {
				class: 'gsystem-tab ggroup-tab',
				d: `M 8 0 L 8 -7 L ${Math.min(n.w * 0.45, 56)} -7 `
					+ `L ${Math.min(n.w * 0.45, 56) + 7} 0 Z`,
			});
			// Its colour, the tab's as the body's, as a sub-system's is.
			if (n.block.color) tab.style.setProperty('fill', String(n.block.color));
			g.append(tab);
			// The button that opens it out, where the one that folded it up was
			// on its band; its outline in the group's colour, as that one's is.
			const open = this._foldButton(n.name, false, `Open out ${n.label}`,
				'Open the group out, its blocks drawn again where they were');
			if (n.block.color) open.style.setProperty('--group-own', String(n.block.color));
			g.append(open);
			// And the name kept clear of it, from both sides so that it stays
			// centred, as it is kept clear of a kind's glyph.
			corner = { right: FOLD_AT.x + FOLD_SIZE + 4, bottom: FOLD_AT.y + FOLD_SIZE };
			this._tip(g, `Group ${n.label} — folded up, holding ${n.count} block`
				+ `${n.count === 1 ? ', which keeps its name' : 's, which keep their names'}. Its button, or a double-click, opens it out.`);
		}

		// A sub-system is drawn as a folder-ish tab so it reads as a container
		// rather than as one more box, and says how much is inside.
		if (n.kind === 'system') {
			const tab = svg('path', {
				class: 'gsystem-tab',
				d: `M 8 0 L 8 -7 L ${Math.min(n.w * 0.45, 56)} -7 `
					+ `L ${Math.min(n.w * 0.45, 56) + 7} 0 Z`,
			});
			// A folder is one colour, its tab and all. A property, as the
			// body's fill is.
			if (n.block.color) tab.style.setProperty('fill', String(n.block.color));
			g.append(tab);
			this._tip(g, (n.transport
				? `Transport ${n.name} — runs as a chain of ${this._chainLength(n.name)} `
					+ `compartments from its Begin to its End; ${n.count} block`
					+ `${n.count === 1 ? '' : 's'} inside. Double-click to open it. Drag the `
					+ 'handle to connect from its End; drop a connection on it to feed its Begin.'
				: `Sub-system ${n.name} — ${n.count} block`
					+ `${n.count === 1 ? '' : 's'} inside. Double-click to open it.`)
				+ (ed.isSystemEnabled(this.project, n.name)
					? '' : ' Disabled: nothing in it takes part in the run.'));
		}

		// A lookup table shows the shape of its own data: the name says which
		// driver it is, the curve says what it does, which is the thing you
		// actually want off a diagram of forty boxes.
		const spark = n.kind === 'lookup';
		if (spark) {
			// With the rule the table is read by: a five-point step table drawn
			// as a sloping line shows a quantity ramping where the model holds
			// it flat, which is the one thing this thumbnail is for.
			const d = sparkPath(tablePoints(n.block), 10, 24, n.w - 20, n.h - 32,
				n.block.interpolation ?? 'linear');
			if (d) g.append(svg('path', { class: 'gnode-spark', d }));
			this._tip(g, `${n.name} — ${summariseTable(n.block)}; `
				+ `${INTERPOLATION_BLURB[n.block.interpolation ?? 'linear']}`
				+ `${n.block.argument ? `, read at its argument ${n.block.argument}` : ''}`);
		}

		// A block may be shown under a symbol rather than its name -- `14C` with
		// the 14 raised. Plain text is still plain text, and still cut to what
		// the shape leaves; a symbol is laid out as tspans, which is what a
		// superscript is in SVG.
		const shown = n.block ? displayName(n.block) : (n.label ?? n.name);
		const plain = symbolText(shown);
		// The two lines are centred, and fitted to the width the shape leaves
		// free at the height each is at. Fitted on what is *seen*: the markup
		// is not on screen, so counting its characters would cut a three-letter
		// label mid-tag.
		const lines = blockLines({
			shape: n.shape, w: n.w, h: n.h, name: plain, corner,
			sub: n.h >= 44 && !spark ? (room) => this._subtitle(n, room) : null,
			at: spark ? 17 : null,
		});
		const label = svg('text', { class: 'gnode-name', x: n.w / 2, y: lines.name.y });
		if (n.block && hasSymbol(n.block) && lines.name.text === plain) {
			label.append(...symbolTspans(shown));
			this._tip(g, `${n.name} — shown as ${plain}`);
		} else {
			label.textContent = lines.name.text;
		}
		if (lines.name.squeeze) {
			label.setAttribute('textLength', String(Math.floor(lines.name.squeeze)));
			label.setAttribute('lengthAdjust', 'spacingAndGlyphs');
		}
		// A property, like every other colour written here. These two come
		// from `inkFor` and are safe either way, but one rule for the whole
		// file is easier to keep than a rule with two exceptions in it.
		if (ink) label.style.setProperty('fill', ink.strong);
		g.append(label);

		if (lines.sub) {
			const sub = svg('text', { class: 'gnode-sub', x: n.w / 2, y: lines.sub.y });
			sub.textContent = lines.sub.text;
			if (ink) sub.style.setProperty('fill', ink.dim);
			g.append(sub);
		}

		// The connect handle. Only the kinds a flux can leave get one -- see
		// HAS_PORT. It is always faintly present rather than appearing on
		// hover, because a control you cannot see is a control you will not
		// find.
		// A transport too: it is a block as well as a sub-system, and a line
		// out of it is a line out of its End. See `transportEndpoint`.
		if (this._hasPort(n)) {
			const cy = n.h / 2;
			const port = svg('g', { class: 'gport', 'data-port': n.name });
			port.append(svg('circle', { class: 'gport-hit', cx: n.w, cy, r: 13 }));
			port.append(svg('circle', { class: 'gport-dot', cx: n.w, cy, r: PORT_R }));
			port.append(svg('path', {
				class: 'gport-glyph',
				d: `M ${n.w - 3} ${cy} L ${n.w + 3} ${cy} `
					+ `M ${n.w + 0.5} ${cy - 2.5} L ${n.w + 3} ${cy} `
					+ `L ${n.w + 0.5} ${cy + 2.5}`,
			}));
			const title = svg('title');
			title.textContent = n.kind === 'farfield'
				? 'Drag onto a compartment to deliver this path\u2019s release there'
				: n.kind === 'waste_package'
					? 'Drag onto a compartment to deliver what leaves these packages there'
					: n.kind === 'system'
					? 'Drag onto a compartment to connect from the chain\u2019s End'
					: 'Drag onto another compartment to connect them';
			port.append(title);
			g.append(port);
		}
		return g;
	}

	/**
	 * Whether a node carries the connect handle: the kinds a flux can leave,
	 * and a transport, which is a block as well as a sub-system and whose
	 * handle connects from its End (see `transportEndpoint`). One answer for
	 * this tool and for the resize grip that gives way to it.
	 */
	_hasPort(n) {
		return HAS_PORT.has(n.kind) || (n.kind === 'system' && !!n.transport);
	}

	/** Resize grips, drawn only on the selected node. */
	_renderResizeHandles(n) {
		const g = svg('g', { class: 'gresize', 'data-resize': n.name });
		// A block with a connect port carries it at the middle of its right
		// edge, and this tool is a 14-pixel disc: an `e` grip there is drawn on
		// top of it and, being in the overlay, takes the click as well, so the
		// one control for drawing a flux out was unreachable at its own centre
		// whenever the block was selected. The corner grip changes the width,
		// so nothing is lost but the collision.
		//
		// Tested against HAS_PORT, not against `compartment`: a far-field path
		// has the same port for the same reason -- its release is dragged out
		// of it -- and kept the `e` grip on top of it, which is exactly the
		// gesture that was hard to make.
		// The corner grip goes on the shape's own corner rather than on the
		// corner of its box: on a diamond the two are a quarter of the block
		// apart, and the grip was left hanging in the space outside it.
		const c = shapeCorner(n.shape, n.w, n.h);
		const corners = this._hasPort(n)
			? [['se', c.x, c.y], ['s', n.w / 2, n.h]]
			: [['se', c.x, c.y], ['e', n.w, n.h / 2], ['s', n.w / 2, n.h]];
		for (const [corner, cx, cy] of corners) {
			const h = svg('g', {
				class: `ggrip ggrip-${corner}`,
				'data-grip': corner,
				'data-gripnode': n.name,
			});
			h.append(svg('rect', {
				class: 'ggrip-hit', x: cx - 9, y: cy - 9, width: 18, height: 18,
			}));
			h.append(svg('rect', {
				class: 'ggrip-dot',
				x: cx - GRIP / 2, y: cy - GRIP / 2, width: GRIP, height: GRIP, rx: 2,
			}));
			const t = svg('title');
			t.textContent = corner === 'se' ? 'Drag to resize (double-click to reset)'
				: corner === 'e' ? 'Drag to change the width' : 'Drag to change the height';
			h.append(t);
			g.append(h);
		}
		// The grips sit in the node's coordinate system.
		g.setAttribute('transform', `translate(${n.x} ${n.y})`);
		return g;
	}

	/** How many compartments a transport runs as, or `N` while that is not known. */
	_chainLength(path) {
		const { n } = ed.transportNumber(this.project, ed.transportParts(this.project, path));
		return n ?? 'N';
	}

	/**
	 * The line under a block's name, in the room there is for it: '' for a
	 * block with nothing to add to its name.
	 */
	_subtitle(n, room) {
		const dims = n.block?.index_lists ?? [];
		if (dims.length && this._saysLists(n)) {
			const total = dims.reduce((acc, d) => {
				const list = (this.project.index_lists ?? []).find((l) => l.name === d);
				return acc * (list
					? list.indices.filter((i) => i.enabled !== false).length
					: 1);
			}, 1);
			return fitLists(dims, total, room);
		}
		// A parameter is its value, with the unit where there is room for both.
		if (n.kind === 'parameter') {
			return fitValue(summarise('parameters', n.block),
				n.block.entries?.length || ed.isBlank(n.block.value) ? '' : n.block.unit, room);
		}
		return fitText(this._says(n), room, 'sub');
	}

	/**
	 * Whether a block's second line is the lists it is over. A far-field path,
	 * a set of packages, an event and the parts of a transport that are not
	 * compartments say something of their own instead.
	 */
	_saysLists(n) {
		if (['system', 'group', 'farfield', 'waste_package', 'event'].includes(n.kind)) return false;
		return !ed.transportOf(this.project, n.block)
			|| !['number', 'counter', 'operation'].includes(ed.transportRole(n.block));
	}

	/** What a block's second line says where it is not its lists or its value. */
	_says(n) {
		// What a container holds, counted.
		if (n.kind === 'system' || n.kind === 'group') {
			return n.transport
				? `chain of ${this._chainLength(n.name)}`
				: `${n.count} block${n.count === 1 ? '' : 's'}${n.kind === 'group' ? ' · group' : ''}`;
		}
		// A path first: its dimensions are in the block list and in the panel,
		// and what a reader needs from the diagram is that this box is a
		// hundred cells of rock rather than one compartment.
		if (n.kind === 'farfield') {
			// ...or, worked out exactly, no cells at all.
			if (n.block.method === 'semi-analytical') return 'semi-analytical';
			return `${n.block.n_f ?? 20} x ${n.block.n_m ?? 20} cells`;
		}
		// Waste packages say how they fail, which is the one thing about them
		// a reader cannot tell from the box.
		if (n.kind === 'waste_package') return ed.describeWaste(n.block);
		if (n.kind === 'event') return ed.describeDisruption(n.block);
		// The parts of a transport that are not compartments say what they
		// are, since an expression called `i` says nothing on its own.
		const role = ed.transportOf(this.project, n.block) ? ed.transportRole(n.block) : null;
		if (role === 'number') return 'length of the chain';
		if (role === 'counter') return 'element counter';
		if (role === 'operation') {
			return `${n.block.operation ?? 'mean'} over `
				+ `${{ all: 'the chain', point: 'a point', range: 'a stretch' }[n.block.argument ?? 'all']}`;
		}
		if (n.kind === 'compartment') {
			const entries = n.block.entries ?? [];
			if (entries.length) return `${entries.length} entr${entries.length === 1 ? 'y' : 'ies'}`;
			return `init ${n.block.initial ?? '0'}`;
		}
		if (n.kind === 'index_reduction') return `${n.block.operation ?? 'sum'} ${n.block.target ?? '—'}`;
		// The blocks that remember say what they are watching, since that is
		// the one thing you need to read one of them.
		if (n.kind === 'min_max') return `${n.block.operation ?? 'max'} of ${n.block.target ?? '—'}`;
		if (n.kind === 'running_mean') return `mean ${n.block.target ?? '—'}`;
		if (n.kind === 'snapshot') return `${n.block.target ?? '—'} at event`;
		if (n.kind === 'delay') return `${n.block.target ?? '—'} − ${n.block.delay ?? '0'}`;
		if (n.kind === 'trigger') {
			const arrow = { rising: '↗', falling: '↘', both: '↕' }[n.block.direction] ?? '↗';
			return `${n.block.first ?? '0'} ${arrow} ${n.block.second ?? '0'}`;
		}
		if (n.kind === 'block_reduction') {
			const t = n.block.targets ?? [];
			return t.length === 1
				? `${n.block.operation ?? 'sum'} ${t[0]}`
				: `${n.block.operation ?? 'sum'} of ${t.length}`;
		}
		// A function's signature, which is the one thing to know about it from
		// the outside: what it is called with. Its body is on the second line
		// of every other kind of block, and here it is the part you read in
		// the panel instead.
		if (n.kind === 'function') return `(${(n.block.parameters ?? []).join(', ')})`;
		return String(n.block.equation ?? '');
	}

	/** Geometry for one connection: endpoints, the path, and its midpoint. */
	_geometry(conn, nodes) {
		const a = conn.from ? nodes.get(conn.from) : null;
		const b = conn.to ? nodes.get(conn.to) : null;
		if (!a && !b) return null;

		// Qualified, like everything else the layout is keyed by. Read with
		// the bare name -- which is what this did -- a bend or a moved
		// terminal inside a sub-system was written under `edge:NearField.out`
		// and looked for under `edge:out`, so it was stored and then ignored:
		// the handle sprang back the moment the pointer was released.
		// And this canvas's own: a pipe into another sub-system has a place of
		// its own on each canvas it is drawn on, and the line drawn whole on
		// the canvas above keeps its bend apart from them. See `waypointKey`.
		const waypoint = ed.getWaypoint(this.project, qualifiedName(conn), conn._elsewhere ? (this.system ?? '') : null);
		let p0;
		let p1;
		let openEnd = null;
		// Which end is loose, not just where it is: an end hanging off the
		// donor is an outflow to outside, one hanging off the recipient is an
		// inflow from it, and the two are drawn differently.
		let openSide = null;
		// Which of a block's loose ends this is, counted in the order they
		// are drawn -- or, when one line is drawn again on its own during a
		// drag, the one it had (`_slot`), which the drag does not change.
		let slot = null;

		// An explicit waypoint the user dragged wins; otherwise a connection
		// that shares its pair is bowed aside.
		const bend = waypoint ?? bundlePoint(a, b, this._bundles?.get(conn.name));

		// A loose end put somewhere -- its waypoint -- is reached from the
		// side of its block that faces it, as a line to a block there would
		// be: a cloud put above a compartment rises from its top. Measured
		// from the right edge, a cloud above the box drew its line up along
		// the box's own outline. Left where it starts, the end hangs off the
		// right edge (the left for an inflow), a slot further down each.
		if (a && b) {
			[p0, p1] = anchors(a, b, bend);
		} else if (a) {
			slot = conn._slot ?? this._openSlot(a.name);
			const k = slot;
			p0 = waypoint
				? sidePoint(a, centreOf(a), waypoint)
				: { x: a.x + a.w, y: a.y + a.h / 2 };
			p1 = waypoint
				? { x: waypoint.x, y: waypoint.y }
				: { x: p0.x + TERMINAL_GAP, y: p0.y + TERMINAL_SLOT * (k + 1) };
			openEnd = p1;
			openSide = 'to';
		} else {
			slot = conn._slot ?? this._openSlot(b.name);
			const k = slot;
			p1 = waypoint
				? sidePoint(b, centreOf(b), waypoint)
				: { x: b.x, y: b.y + b.h / 2 };
			p0 = waypoint
				? { x: waypoint.x, y: waypoint.y }
				: { x: p1.x - TERMINAL_GAP, y: p1.y - TERMINAL_SLOT * (k + 1) };
			openEnd = p0;
			openSide = 'from';
		}

		const useBend = bend && a && b;
		const d = useBend
			? quadThrough(p0, p1, bend)
			: curve(p0, p1, a && b);
		const mid = useBend
			? { x: bend.x, y: bend.y }
			: midOf(p0, p1, a && b);

		return { p0, p1, d, mid, openEnd, openSide, slot, hasWaypoint: !!waypoint };
	}

	/**
	 * The marker at an end that hangs outside this view.
	 *
	 * Three different things end up here. A flow that crosses the *model's*
	 * own boundary gets a cloud, the stock-and-flow convention for what lies
	 * beyond it: the material comes from, or goes to, somewhere that is not
	 * this model's business. Both directions wear the same one -- an inflow
	 * used to get a filled disc instead, which read as a block among the
	 * blocks and could not take the colour its line was given, the fill being
	 * its meaning. The exception is a source carrying the radionuclide
	 * dimension, which keeps the standard sign: the cloud says where the
	 * material comes from and the sign says what it is, and what it is is the
	 * thing these models are about. And a flow whose far end is a real block
	 * in another sub-system gets a pipe: it has not gone anywhere, it has gone
	 * *there*, and saying "leaves the model" about it was simply wrong. See
	 * `pipeTag`.
	 *
	 * No marker is centred on its end point. The path starts at an open
	 * inflow, so a mark centred there would have the line drawn across it, and
	 * it ends at an open outflow, where the arrowhead has to point *into* the
	 * cloud rather than over it. So each is offset by half its own size,
	 * backwards at the start and forwards at the end.
	 *
	 * Every one of them is draggable, by the same waypoint the bend handle
	 * writes: for a connection with one loose end the waypoint *is* that end,
	 * so a mark that can be picked up is the whole of the feature. Before
	 * this, a cloud was scenery -- clicking it panned the canvas.
	 */
	_renderTerminal(conn, geo) {
		const at = geo.openEnd;
		// A colour given to the line reaches its end as well. The mark is a
		// sibling of the line rather than a child of it -- it has to sit
		// outside the group the line's hit area is in -- so the property it
		// reads has to be put on it too, and not only on the line.
		const own = ed.connectionLook(conn).color;
		const tint = (g) => {
			if (own) g.style.setProperty('--edge-own', own);
			return g;
		};

		// Along the axis the path leaves or arrives on -- curve() aims its
		// control points at one axis or the other, so following the straight
		// line between the ends would leave the marker slightly off it.
		const axis = (from, to) => {
			const dx = to.x - from.x;
			const dy = to.y - from.y;
			return Math.abs(dx) >= Math.abs(dy)
				? { x: Math.sign(dx || 1), y: 0 }
				: { x: 0, y: Math.sign(dy || 1) };
		};

		// Grabbable, and marked as this connection's so that a click selects
		// it and a right-click gets its menu.
		const grab = (g, box) => {
			g.setAttribute('data-terminal', qualifiedName(conn));
			g.insertBefore(svg('rect', {
				class: 'gterm-hit',
				x: box.x, y: box.y, width: box.w, height: box.h, rx: 6,
			}), g.firstChild);
			return g;
		};

		if (conn._elsewhere) return tint(grab(...this._renderPipe(conn, geo)));

		if (geo.openSide !== 'from') {
			// Out of the model: a cloud, past the arrowhead, so the arrow
			// points into it. Optional -- on a diagram where most flows leave,
			// it is the same mark over and over.
			if (!this.view.show_sinks) return null;
			const { d, w, h } = sinkCloud(34);
			const dir = axis(geo.p0, at);
			const cx = at.x + (dir.x * w) / 2;
			const cy = at.y + (dir.y * h) / 2;

			const g = svg('g', { class: 'gsink' });
			g.append(svg('path', {
				class: 'gsink-cloud', d,
				transform: `translate(${cx - w / 2} ${cy - h / 2})`,
			}));
			this._tip(g, `${conn.name}: leaves the model — drag to move it`);
			return tint(grab(g, { x: cx - w / 2 - 3, y: cy - h / 2 - 3, w: w + 6, h: h + 6 }));
		}

		// Into the model. Two icons, and which one says what the material is:
		// a source carrying the radionuclide dimension wears the standard
		// sign, the black trefoil on yellow, which is read at a glance and by
		// everyone who reads these models. Anything else gets the cloud the
		// other end of the boundary gets -- it used to get a filled disc,
		// which read as a block among the blocks and could not take the colour
		// its line was given, the fill being its meaning.
		//
		// The two do not compose. A cloud is a wide, flat shape -- 34 by 14 --
		// and a trefoil inside one is a smudge rather than a symbol at any
		// size either of them can reasonably be, which is why this is a choice
		// between them rather than one drawn on the other.
		if (!this.view.show_sources) return null;
		const material = ed.materialDimensionName(this.project);
		const nuclear = !!material
			&& ed.effectiveDims(this.project, conn).includes(material);
		const dir = axis(at, geo.p1);
		const g = svg('g', { class: `gsource${nuclear ? ' gsource-nuclear' : ''}` });
		const says = (nuclear
			? `${conn.name}: radionuclide input from outside the model`
			: `${conn.name}: input from outside the model`)
			+ ' — drag to move it';

		if (nuclear) {
			// Behind the open end, so the line starts at the disc's edge
			// rather than being drawn across it.
			const r = 12;
			const cx = at.x - dir.x * r;
			const cy = at.y - dir.y * r;
			g.append(svg('circle', { class: 'gsource-disc', cx, cy, r }));
			const { core, blades } = radiationTrefoil(r * 0.82);
			g.append(svg('path', {
				class: 'gsource-blades', d: blades,
				transform: `translate(${cx} ${cy})`,
			}));
			g.append(svg('circle', { class: 'gsource-core', cx, cy, r: core }));
			this._tip(g, says);
			// Wider than the disc: the hit area is what makes a mark feel like
			// a block rather than a decoration.
			const pad = 4;
			return tint(grab(g, {
				x: cx - r - pad, y: cy - r - pad, w: (r + pad) * 2, h: (r + pad) * 2,
			}));
		}

		const { d, w, h } = sinkCloud(34);
		const cx = at.x - (dir.x * w) / 2;
		const cy = at.y - (dir.y * h) / 2;
		g.append(svg('path', {
			class: 'gsource-cloud', d,
			transform: `translate(${cx - w / 2} ${cy - h / 2})`,
		}));
		this._tip(g, says);
		return tint(grab(g, { x: cx - w / 2 - 3, y: cy - h / 2 - 3, w: w + 6, h: h + 6 }));
	}

	/**
	 * The pipe at an end that is in another sub-system, and what it says.
	 *
	 * The name of the block at the far end, and under it where that block
	 * lives -- `in NearField`, or `at the top level` -- because inside a
	 * sub-system that is exactly the question the diagram cannot otherwise
	 * answer. Truncated to what the tag holds; the tooltip has all of it,
	 * with the block's own summary.
	 *
	 * @returns {[SVGElement, {x: number, y: number, w: number, h: number}]}
	 *   the group and the box a drag can grab it by
	 */
	_renderPipe(conn, geo) {
		const at = geo.openEnd;
		const away = conn._awayFrom;
		const found = ed.findBlock(this.project, away);
		const name = truncate(baseName(away), PIPE_CHARS);
		const home = parentOf(away);
		// Where it lives, in the fewest words that answer the question. The
		// leaf of a nested path rather than the whole of it, which would not
		// fit; the tooltip carries the path in full.
		const sub = truncate(home ? `in ${baseName(home)}` : 'top level', PIPE_SUB_CHARS);

		// Three separate questions, and one number used to answer all three.
		//
		// Which side of its end point the tag sits on: the far side from the
		// block on screen, always, or the line would be drawn across it.
		// Which way the point faces: along the flow -- away from the block for
		// an outflow, towards it for an inflow. And which edge carries the
		// wall: the one facing the block, since that is where the boundary is.
		const inward = geo.openSide === 'from';
		const anchor = inward ? geo.p1 : geo.p0;
		const side = Math.sign((at.x - anchor.x) || 1);
		const nose = inward ? -side : side;

		const w = pipeWidth(name, sub);
		const h = PIPE_H;
		const { d, bar, nose: point } = pipeTag(w, h, nose, -side);

		const left = side > 0 ? at.x : at.x - w;
		const top = at.y - h / 2;

		const g = svg('g', {
			class: `gpipe gpipe-${inward ? 'in' : 'out'}`,
			transform: `translate(${left} ${top})`,
			// Where it leads, for the double-click that follows it.
			'data-goto': found ? away : null,
		});
		g.append(svg('path', { class: 'gpipe-body', d }));
		g.append(svg('path', { class: 'gpipe-bar', d: bar }));
		// Text inside the flat part, kept clear of the point.
		const tx = nose > 0 ? (w - point) / 2 : point + (w - point) / 2;
		const label = svg('text', { class: 'gpipe-name', x: tx, y: 13 });
		label.textContent = name;
		g.append(label);
		const under = svg('text', { class: 'gpipe-sub', x: tx, y: 23.5 });
		under.textContent = sub;
		g.append(under);

		if (this.view.show_tooltips) {
			const summary = found ? summarise(found.collection, found.block) : '';
			this._tip(g, `${conn.name} ${inward ? 'comes from' : 'goes to'} ${away}`
				+ (found ? ` — ${ed.kindName(found.kind)}` : ' — not in the model')
				+ (summary ? `, ${summary}` : '')
				+ '. Double-click to go there; drag to move this pipe.');
		}
		// In its own coordinates: the group is translated, and the hit area is
		// a child of it.
		return [g, { x: -3, y: -3, w: w + 6, h: h + 6 }];
	}

	_renderConnection(conn, nodes, kind) {
		const geo = this._geometry(conn, nodes);
		if (!geo) return [];
		const text = truncate(ed.connectionLabelText(this.project, conn, kind), 20);
		// Where the line, its label and the mark at a loose end can reach,
		// for `_cull`: the curve stays inside the box round its control
		// points, the label is centred over the middle in a font that
		// advances 6.3 a letter, and the widest mark is a pipe tag.
		const box = pathBox(geo.d);
		if (text) {
			const half = text.length * 3.4 + 4;
			widen(box, geo.mid.x - half, geo.mid.y - 22, geo.mid.x + half, geo.mid.y);
		}
		if (geo.openEnd) {
			const { x, y } = geo.openEnd;
			widen(box, x - PIPE_W_MAX - 12, y - PIPE_H, x + PIPE_W_MAX + 12, y + PIPE_H);
		}
		pad(box, 12);
		// Keyed by the qualified name, like everything else the editor
		// addresses a block by. With the bare name a connection inside a
		// sub-system answered to a key nothing ever asked for -- see the
		// `data-edge` note below.
		this._geo?.set(qualifiedName(conn), { ...geo, kind, box });
		const out = [];

		if (geo.openEnd) {
			const marker = this._renderTerminal(conn, geo);
			if (marker) out.push(marker);
		}

		const g = svg('g', {
			// Off by its own switch, or with its donor: a transfer out of a
			// disabled compartment has no inventory to move, and is drawn the
			// same way. See edit.implicitlyDisabled.
			class: `gedge gedge-${kind}${ed.isEffectivelyEnabled(this.project, conn)
				&& !this._impliedOff?.has(qualifiedName(conn))
				? '' : ' is-disabled'}`,
			// Qualified. Every selection, search hit and menu in this editor
			// names a block by its path, and with the bare name here none of
			// them matched a connection inside a sub-system: clicking one
			// selected nothing, the search never lit one up, and its bend
			// handle never appeared. Invisible at the top level, where the two
			// spellings are the same thing.
			'data-edge': qualifiedName(conn),
			// Its endpoints, so selecting a block can pick out the lines that
			// touch it without looking the connection up again.
			'data-from': conn.from ?? '',
			'data-to': conn.to ?? '',
		});
		g.append(svg('path', { class: 'gedge-hit', d: geo.d }));
		const line = svg('path', {
			class: 'gedge-line', d: geo.d, 'marker-end': 'url(#arrow)',
		});
		// A connection's own colour, weight and dash, when it has been given
		// any. Written as *custom properties* rather than as `stroke` and
		// `stroke-width` directly: an inline `stroke` beats every rule in the
		// stylesheet, so a coloured line would stop showing that it is
		// selected, hovered, joined to the selection or carrying a problem.
		// The base rule reads these through `var()` and the state rules
		// override it, which is the whole point -- and the selected and linked
		// widths are written as `calc()` on the same property, so a line the
		// modeller made thick stays thick when it lights up.
		//
		// A property setter also takes a colour or ignores it, where
		// `setAttribute('style', ...)` would take whatever a file said.
		const look = ed.connectionLook(conn);
		if (look.color) {
			line.style.setProperty('--edge-own', look.color);
			// ...and an arrowhead to match, so the line is its colour all the
			// way to its point.
			line.setAttribute('marker-end', `url(#${this._arrowFor(look.color)})`);
		}
		if (look.width) line.style.setProperty('--edge-own-width', String(look.width));
		if (look.dash) {
			const dash = DASH_PATTERN[look.dash];
			line.style.setProperty('--edge-own-dash', dash);
			// ...and the same at a quarter, as the theme's dashes are below
			// 25%: held at what they are at 25% (`is-far` in app.css).
			line.style.setProperty('--edge-own-dash-far',
				dash.split(' ').map((n) => Number(n) * WORDS_ZOOM).join(' '));
		}
		g.append(line);

		if (text) {
			const halo = svg('text', {
				class: 'gedge-label-halo', x: geo.mid.x, y: geo.mid.y - 8,
			});
			halo.textContent = text;
			const label = svg('text', {
				class: 'gedge-label', x: geo.mid.x, y: geo.mid.y - 8,
			});
			label.textContent = text;
			g.append(halo, label);
		}
		out.push(g);
		return out;
	}

	/** The bend handle, drawn only for the selected connection. */
	_renderEdgeHandle() {
		for (const old of this.overlay.querySelectorAll(
			'[data-waypoint],[data-endedge]',
		)) old.remove();
		if (!this.selection) return;
		const named = (b) => qualifiedName(b) === this.selection.name;
		const conn = (this.project.transfers ?? []).find(named)
			?? (this.project.inflows ?? []).find(named);
		if (!conn) return;

		// Read where the line was drawn rather than working it out again: the
		// slot counter for open ends makes a second call disagree with the
		// first, and this used to be kept in step by replaying every earlier
		// transfer to advance the counter by the right amount.
		const geo = this._geo?.get(qualifiedName(conn));
		if (!geo) return;

		// Endpoint handles: grab either end to re-attach it elsewhere.
		const isSource = conn.from === undefined;
		for (const [end, point] of [['from', geo.p0], ['to', geo.p1]]) {
			if (isSource && end === 'from') continue; // a source is always from outside
			const attached = end === 'from' ? conn.from : conn.to;
			const h = svg('g', {
				class: `gend gend-${end}${attached ? '' : ' is-open'}`,
				'data-end': end,
				'data-endedge': qualifiedName(conn),
			});
			h.append(svg('circle', { class: 'gend-hit', cx: point.x, cy: point.y, r: 13 }));
			h.append(svg('circle', { class: 'gend-dot', cx: point.x, cy: point.y, r: 5.5 }));
			const t = svg('title');
			t.textContent = attached
				? `${end === 'from' ? 'Starts at' : 'Ends at'} ${attached} — drag to re-attach`
				: `${end === 'from' ? 'Comes from' : 'Goes'} outside — drag onto a compartment`;
			h.append(t);
			this.overlay.append(h);
		}

		const handle = svg('g', {
			class: 'gwaypoint', 'data-waypoint': qualifiedName(conn),
		});
		handle.append(svg('circle', {
			class: 'gwaypoint-hit', cx: geo.mid.x, cy: geo.mid.y, r: 12,
		}));
		handle.append(svg('circle', {
			class: `gwaypoint-dot${geo.hasWaypoint ? ' is-set' : ''}`,
			cx: geo.mid.x, cy: geo.mid.y, r: 5,
		}));
		const title = svg('title');
		title.textContent = geo.hasWaypoint
			? 'Drag to reshape; right-click for Straighten'
			: 'Drag to bend this connection';
		handle.append(title);
		this.overlay.append(handle);
	}

	_bundleConnections(nodes) {
		return bundleOffsets(this.project.transfers ?? [], (name) => nodes.has(name));
	}

	/**
	 * Shows one sub-system. '' is the model itself.
	 *
	 * The camera is refitted rather than kept: the sub-system's blocks are laid
	 * out in their own coordinates, and holding the old camera would open onto
	 * empty canvas.
	 */
	setSystem(path = '') {
		const next = path ?? '';
		if (next === (this.system ?? '')) return;
		this.system = next;
		this.selection = null;
		// Another canvas of the same model: nothing reads anything new.
		this._keepReads = true;
		this.render();
		this.fit();
		this.hooks.onSystem?.(next);
	}

	/** The sub-system currently shown. */
	get currentSystem() { return this.system ?? ''; }

	/**
	 * Whether the canvas is on screen: the application says so as its tabs
	 * change. Out of sight, nothing is drawn -- an edit made from the matrix,
	 * a block selected in the tree that lives in another sub-system -- and
	 * the drawing is made once, when the canvas is shown, with the fit that
	 * opening a sub-system asks for. On a sub-system of several hundred
	 * blocks a drawing is a quarter of a second, and a click on the matrix
	 * that changed the sub-system the selection is in paid it for a canvas
	 * nobody could see.
	 */
	setShown(on) {
		this._hidden = !on;
		if (!on) return;
		this.render();
		if (this._fitOwed) {
			this._fitOwed = false;
			this.fit();
		}
	}

	/**
	 * Shows a run on the diagram, or stops showing one.
	 *
	 * Each block that holds some of the nuclide chosen is filled by how much
	 * of it it holds at the time chosen, with the amount on its second line --
	 * a sub-system and a folded group by what everything in them holds -- and
	 * each transfer and source is drawn at the weight of what it carries (see
	 * ./holdings.js). A block that holds none of it, and the arrows that are
	 * not flows, stay as the model has them.
	 *
	 * A step of the time paints what is drawn, where it is: nothing is drawn
	 * again. Anything else -- another nuclide, another scale, the run put away
	 * -- draws the diagram again, since a block may go back to its own colour.
	 *
	 * @param {object|null} shown  `{holdings, k, t, timeUnit, scale, ramp,
	 *   playing, note}`, or null to show none: see `sync` in ./holdingsbar.js
	 */
	setHoldings(shown) {
		const was = this._held;
		this._held = shown ?? null;
		const same = !!was && !!shown && was.holdings === shown.holdings
			&& was.scale === shown.scale && was.ramp === shown.ramp;
		if (same) this._applyHoldings();
		else if (this.project && (was?.holdings || shown?.holdings)) this.render();
		this._syncStrip();
		this.bar?.sync();
	}

	/**
	 * What the run on show gives this canvas: the series of each block drawn
	 * here and of each line, and the two scales they are read on, each up to
	 * the most any of them comes to over the run. Worked out once for a
	 * drawing; null with no run to show.
	 */
	_heldPlanNow() {
		const shown = this._held;
		if (!shown?.holdings) return null;
		if (this._heldPlan) return this._heldPlan;
		const h = shown.holdings;
		const nodes = new Map();
		let most = 0;
		for (const n of this._nodes()) {
			const series = this._heldSeries(h, n);
			if (!series) continue;
			nodes.set(n.name, series);
			most = Math.max(most, peakOf(h, series));
		}
		const lines = new Map();
		let mostCarried = 0;
		for (const line of this._lines ?? []) {
			const series = h.carried.get(line.name) ?? null;
			lines.set(line.name, series);
			mostCarried = Math.max(mostCarried, peakOf(h, series));
		}
		this._heldPlan = {
			nodes,
			lines,
			held: scaleFor(most, shown.scale),
			carried: scaleFor(mostCarried, shown.scale),
		};
		return this._heldPlan;
	}

	/** The series a node is filled by: its own, or what everything it stands for holds. */
	_heldSeries(h, n) {
		if (n.kind === 'system') return heldUnder(h, n.name);
		if (n.kind === 'group') {
			const inside = ed.groupMembers(this.project, n.name,
				this._groups?.index ?? ed.groupIndex(this.project), { deep: true });
			return heldBy(h, inside.blocks, inside.systems);
		}
		return h.held.get(n.name) ?? null;
	}

	/**
	 * Paints everything drawn by the run on show -- in the document or out of
	 * it -- or only the blocks, or only the lines.
	 */
	_applyHoldings(only = null) {
		if (this._hidden || !this._heldPlanNow()) return;
		for (const kind of only ? [only] : ['node', 'edge']) {
			for (const it of this._drawn?.[kind]?.items ?? []) this._paintHeld(kind, it.el);
		}
	}

	/**
	 * One block's fill, ink and amount, or one line's weight, at the time on
	 * show. Written only where it differs from what the element has, since a
	 * run played is this for every element at every step.
	 */
	_paintHeld(kind, el) {
		const plan = this._heldPlanNow();
		if (!plan) return;
		const { holdings: h, k, ramp } = this._held;
		if (kind === 'node') {
			const series = plan.nodes.get(el.dataset?.name);
			if (!series) return;
			let parts = this._heldParts.get(el);
			if (!parts) {
				parts = {
					body: el.querySelector('.gnode-body'),
					tab: el.querySelector('.gsystem-tab'),
					name: el.querySelector('.gnode-name'),
					sub: el.querySelector('.gnode-sub'),
					marks: [...el.querySelectorAll('.gnode-glyph, .gnode-decor')],
					fill: null,
					text: null,
				};
				this._heldParts.set(el, parts);
			}
			const value = series[k];
			const tint = tintAt(ramp, positionOn(plan.held, value) ?? 0);
			if (parts.fill !== tint.fill) {
				parts.fill = tint.fill;
				parts.body?.style.setProperty('fill', tint.fill);
				parts.tab?.style.setProperty('fill', tint.fill);
				parts.name?.style.setProperty('fill', tint.strong);
				parts.sub?.style.setProperty('fill', tint.dim);
				for (const mark of parts.marks) mark.style.setProperty('stroke', tint.dim);
			}
			const text = amountText(value, h.unit);
			if (parts.sub && parts.text !== text) {
				parts.text = text;
				parts.sub.textContent = text;
			}
			return;
		}
		if (kind !== 'edge' || !el.dataset?.edge || el.dataset.influence || !el.classList?.contains('gedge')) return;
		if (!plan.lines.has(el.dataset.edge)) return;
		const series = plan.lines.get(el.dataset.edge);
		const weight = String(weightAt(positionOn(plan.carried, series ? series[k] : 0) ?? 0));
		let parts = this._heldParts.get(el);
		if (!parts) {
			parts = { line: el.querySelector('.gedge-line'), weight: null };
			this._heldParts.set(el, parts);
		}
		if (parts.weight === weight) return;
		parts.weight = weight;
		parts.line?.style.setProperty('--edge-own-width', weight);
	}

	/**
	 * The strip, for what is shown now: the page's choices, and this canvas's
	 * own two scales for its keys.
	 */
	_syncStrip() {
		const shown = this._held;
		if (!shown) { this.strip.sync(null); return; }
		const plan = this._hidden ? null : this._heldPlanNow();
		this.strip.sync({ ...shown, legend: plan ? { held: plan.held, carried: plan.carried } : null });
	}

	_openSlot(nodeName) {
		if (!this._openSlots) this._openSlots = new Map();
		const k = this._openSlots.get(nodeName) ?? 0;
		this._openSlots.set(nodeName, k + 1);
		return k;
	}

	/**
	 * Dotted arrows from what a block reads to the block that reads it.
	 *
	 * Every equation counts, not just expressions': a transfer's rate and a
	 * source's rate are equations too, and a parameter feeding a transfer is
	 * exactly the relationship most worth seeing. So is a reduction, which
	 * names the blocks it reduces instead of writing an equation about them.
	 *
	 * Either end can be a connection rather than a node. A transfer is drawn
	 * as a line, so an influence into one points at its midpoint -- and an
	 * equation may equally read a transfer *by name*, which is its flux, and
	 * then the arrow starts from that midpoint. `examples/four-compartment`
	 * does exactly that: `Outflow = TCOut*C3`.
	 *
	 * What is deliberately not drawn is the flow itself. A transfer moves
	 * material between its two compartments, so both depend on it, but the
	 * transfer arrow already says so; a dotted arrow beside every solid one
	 * would be noise.
	 */
	_influences(nodes) {
		/**
		 * Where an influence can start or end: a node, the midpoint of a
		 * connection as it was drawn, or the sub-system node standing in for
		 * something inside it.
		 *
		 * That last one is the whole reason this is not a map lookup. A
		 * sub-system is a fold in the diagram, not a wall: an expression
		 * inside `NearField` reading `Kd` out here is a dependency that
		 * crosses it, and the connections have always been drawn to the folded
		 * node -- `_visibleEnd` is the same substitution they use. The
		 * influences were not, so every one that crossed a sub-system boundary
		 * was dropped, and a diagram of a model organised into sub-systems
		 * showed influences only *within* each one.
		 *
		 * Which, and not where: the place is read when the arrow is drawn
		 * (`_influenceElement`), so that a drag can draw again the arrows at
		 * what it moves and leave the rest.
		 */
		const place = (name) => {
			const node = nodes.get(name);
			if (node) return { name, kind: node.kind, node: true };
			const through = this._visibleEnd(name);
			const stand = through && through !== name ? nodes.get(through) : null;
			if (stand) return { name: through, kind: stand.kind, node: true, folded: true };
			const geo = this._geo?.get(name);
			// Only what is actually on the canvas: an arrow from nowhere is
			// worse than no arrow.
			return geo ? { name, kind: geo.kind, node: false } : null;
		};

		// Several blocks inside one sub-system reading the same thing outside
		// it are one arrow, not five identical ones on top of each other.
		const drawn = new Map();
		const out = [];

		// Which block reads which is a fact about the model, so it is worked
		// out there; what is left here is where the two ends are drawn. Held
		// from one render to the next, because a drag redraws the edges on
		// every pointer move and the model is the same each time.
		this._influenceCache ??= ed.influences(this.project);
		for (const { from: read, to: reader, dormant } of this._influenceCache) {
			const to = place(reader);
			const from = place(read);
			if (!to || !from) continue;
			// Both ends inside the same sub-system: that is an arrow from a
			// node to itself, and what it stands for is not visible from here.
			if (from.name === to.name) continue;
			const key = `${from.name}\u0000${to.name}`;
			const already = drawn.get(key);
			if (already) {
				already.count++;
				already.pairs.push([read, reader]);
				// One dependency some run reads is enough to keep it at full strength.
				if (!dormant) already.live = true;
				continue;
			}
			const entry = { from, to, count: 1, pairs: [[read, reader]], live: !dormant, el: null };
			drawn.set(key, entry);
			out.push(entry);
		}
		return out;
	}

	/**
	 * One influence arrow, from where its two ends are drawn now; null when
	 * one of them is not drawn.
	 *
	 * @param {object} entry one of `_influences`: what the arrow joins, what
	 *   it stands for, and whether any run reads it
	 * @param {boolean} tips whether the arrow says what it stands for
	 */
	_influenceElement(entry, nodes, tips) {
		const at = (end) => (end.node
			? { node: nodes.get(end.name) ?? null }
			: { point: this._geo?.get(end.name)?.mid ?? null });
		const from = at(entry.from);
		const to = at(entry.to);
		if (!(from.node || from.point) || !(to.node || to.point)) return null;
		let p0;
		let p1;
		if (from.node && to.node) {
			[p0, p1] = anchors(from.node, to.node, null);
		} else if (from.node) {
			p1 = to.point;
			p0 = sidePoint(from.node, centreOf(from.node), p1);
		} else if (to.node) {
			p0 = from.point;
			p1 = sidePoint(to.node, centreOf(to.node), p0);
		} else {
			// One line reading another: midpoint to midpoint.
			p0 = from.point;
			p1 = to.point;
		}

		const g = svg('g', {
			class: `gedge gedge-influence gedge-influence-${entry.from.kind}`
				+ `${entry.from.folded || entry.to.folded ? ' is-folded' : ''}`,
			// The names as *drawn*, so that selecting a sub-system lights
			// up what reaches it. See _touches.
			'data-influence': `${entry.from.name}->${entry.to.name}`,
		});
		const d = curve(p0, p1, true);
		g.append(svg('path', {
			class: 'gedge-line', d,
			'marker-end': 'url(#arrow-dot)',
		}));
		// No run reads any dependency it stands for: each is in a block that
		// is switched off, or in a value held for an index that is (see
		// `ed.influences`). Faded rather than left out, because the model
		// still says it, and it is read again once those are back on.
		if (!entry.live) g.classList.add('is-dormant');
		if (tips) {
			// One arrow can be several dependencies -- three blocks inside a
			// sub-system reading the same parameter -- and `Kd is used by
			// NearField` says less than naming what actually reads it.
			const title = svg('title');
			g.append(title);
			const [[read, reader]] = entry.pairs;
			title.textContent = (entry.count === 1
				? `${read} is used by ${reader}`
				: `${entry.count} dependencies: `
					+ entry.pairs.slice(0, 4)
						.map(([a, b]) => `${a} \u2192 ${b}`).join(', ')
					+ (entry.count > 4 ? ', \u2026' : ''))
				+ (entry.live ? '' : '. No run reads it: what names it is switched off.');
		}
		entry.el = g;
		entry.box = pad(pathBox(d), 12);
		return g;
	}

	// --- interaction ---------------------------------------------------------

	/**
	 * The node under a point, tested in model space.
	 *
	 * Not `ev.target.closest('.gnode')`: while a drag holds a pointer capture,
	 * every pointer event is retargeted to the capture element, so `ev.target`
	 * is the SVG root and never the node under the cursor. Relying on it made
	 * every connection land "outside".
	 */
	_nodeAt(point) {
		const nodes = this._nodes();
		// Reverse order so the topmost drawn node wins.
		for (let i = nodes.length - 1; i >= 0; i--) {
			const n = nodes[i];
			if (point.x >= n.x && point.x <= n.x + n.w
				&& point.y >= n.y && point.y <= n.y + n.h) {
				return n;
			}
		}
		return null;
	}

	_toModel(ev) {
		const r = this.root.getBoundingClientRect();
		return {
			x: (ev.clientX - r.left - this.camera.x) / this.camera.k,
			y: (ev.clientY - r.top - this.camera.y) / this.camera.k,
		};
	}

	_bind() {
		this.root.addEventListener('pointerdown', (ev) => this._onDown(ev));
		this.root.addEventListener('pointermove', (ev) => this._onMove(ev));
		this.root.addEventListener('pointerup', (ev) => this._onUp(ev));
		this.root.addEventListener('pointercancel', (ev) => {
			this.fingers.delete(ev.pointerId);
			if (this.connect) { this._endConnect(); this.render(); return; }
			if (this.drag?.kind === 'reconnect') { this._endReconnect(); this.render(); return; }
			this._endDrag();
		});
		this.root.addEventListener('dblclick', (ev) => this._onDblClick(ev));
		// A gesture is modal: while one is running, Escape belongs to it
		// wherever the focus happens to be. The diagram's own key handler is
		// on its root, and a press on a node leaves the focus on the body --
		// so Escape could not reach the one thing it is most for, and the two
		// gestures that did handle it only cancelled when the canvas had been
		// clicked beforehand. Capturing, so nothing else claims the key first,
		// and inert unless a gesture is actually in progress.
		this._onEscape = (ev) => {
			if (ev.key !== 'Escape') return;
			if (!this.drag && !this.connect) return;
			ev.preventDefault();
			ev.stopPropagation();
			if (this.connect) { this._endConnect(); this.render(); return; }
			this._cancelDrag();
		};
		window.addEventListener('keydown', this._onEscape, true);
		this.root.addEventListener('keydown', (ev) => this._onKey(ev));
		// On the tab rather than on the canvas when the application says so:
		// the canvas has a frame around it -- the panel's padding, the
		// breadcrumb above it, the help line under it -- and a wheel there did
		// nothing, which reads as a zoom that only works over blocks.
		(this.wheelHost ?? this.root)
			.addEventListener('wheel', (ev) => this._onWheel(ev), { passive: false });
		this.root.addEventListener('contextmenu', (ev) => this._onContextMenu(ev));
	}

	_onDown(ev) {
		if (!this.project) return;
		const finger = ev.pointerType === 'touch';
		this._byFinger = finger;
		// The middle button pans from anywhere -- over a block, a line or a
		// group as well as over nothing -- and selects nothing and clears
		// nothing, as on the transfer grid. No autoscroll either, which is what
		// the browser makes of it elsewhere.
		if (ev.button === 1) {
			ev.preventDefault();
			if (!this.drag && !this.connect) this._beginPan(ev, { middle: true });
			return;
		}
		if (ev.button !== 0) return;
		if (finger && this._secondFinger(ev)) return;
		this.root.focus({ preventScroll: true });
		// A text selection made elsewhere on the page goes, as it does
		// wherever else a page is pressed. The canvas takes selection away
		// from itself (`user-select` on `.graph-host`), and with it the
		// browser's own clearing of one made elsewhere; drawing the panels
		// again on every press used to take it with them, and a press that
		// changes nothing the panels show no longer draws them.
		globalThis.getSelection?.()?.removeAllRanges();

		const on = finger ? this._underFinger(ev) : ev.target;
		const port = on.closest('[data-port]');
		const grip = on.closest('[data-grip]');
		const endHandle = on.closest('[data-endedge]');
		const waypoint = on.closest('[data-waypoint]');
		const terminal = on.closest('[data-terminal]');
		const node = on.closest('.gnode');
		const edge = on.closest('[data-edge]');
		const decorGrip = on.closest('[data-decorgrip]');
		const decor = on.closest('[data-decor]');
		const groupFold = on.closest('[data-groupfold]');
		const groupArea = on.closest('[data-group]');

		// The button on a group's band folds it up, and the one in the same
		// place on its folded node opens it out: a press rather than the start
		// of a drag. The second press of a double-click lands on the button the
		// first one drew, and is let pass (see `REFOLD_MS`).
		if (groupFold) {
			const id = groupFold.dataset.groupfold;
			const now = performance.now();
			const last = this._lastFold;
			this._lastFold = { id, at: now };
			if (last?.id === id && now - last.at < REFOLD_MS) return;
			this._setGroupFolded(id, !ed.isGroupCollapsed(this.project, id));
			return;
		}

		// By finger a thing is picked before it is moved. A diagram on a small
		// screen is blocks from edge to edge, and a finger put down to move the
		// view would else have taken one of them along: until it is picked, a
		// drag that begins on it moves the view, and a tap picks it.
		if (finger && !port && !grip && !endHandle && !waypoint && !decorGrip) {
			const tap = this._tapFor({ node, edge, terminal, decor, groupArea });
			if (tap) { this._beginPan(ev, { tap }); return; }
		}

		if (port) {
			this._beginConnect(port.dataset.port, ev);
			return;
		}

		if (grip) {
			const name = grip.dataset.gripnode;
			const n = this._nodes().find((x) => x.name === name);
			if (n) {
				const m = this._toModel(ev);
				this.drag = {
					kind: 'resize', name, corner: grip.dataset.grip,
					ox: m.x, oy: m.y, w0: n.w, h0: n.h, moved: false,
					// What Escape puts back.
					undo: () => ed.setBlockSize(this.project, name, { w: n.w, h: n.h }),
				};
				this.root.setPointerCapture(ev.pointerId);
			}
			return;
		}

		if (endHandle) {
			this._beginReconnect(endHandle.dataset.endedge, endHandle.dataset.end, ev);
			return;
		}

		if (decorGrip) {
			const id = decorGrip.dataset.decorid;
			const sh = (this._shapes ?? []).find((x) => x.id === id);
			if (sh) {
				const m = this._toModel(ev);
				const was = { x: sh.x, y: sh.y, w: sh.w, h: sh.h };
				this.drag = {
					kind: 'shape-resize', id, corner: decorGrip.dataset.decorgrip,
					ox: m.x, oy: m.y,
					box: { ...was },
					diagonal: isDiagonal(sh.figure),
					moved: false,
					undo: () => ed.updateShape(this.project, id, was),
				};
				this.root.setPointerCapture(ev.pointerId);
			}
			return;
		}

		// A shape is picked up like a block, and like a block the modifier
		// adds to the selection instead of starting a drag.
		if (decor) {
			const id = decor.dataset.decor;
			if (!finger && this._adds(ev)) { this._pickShapeToggle(id); return; }
			if (!this.pickedShapes.has(id)) this._selectShape(id);
			const m = this._toModel(ev);
			this.drag = {
				kind: 'shape', id, ox: m.x, oy: m.y,
				ids: [...this.pickedShapes],
				// Where each one was when the drag began, so that snapping is
				// against the shape's own position rather than against the
				// accumulated remainder of every move so far.
				from: (this._shapes ?? [])
					.filter((x) => this.pickedShapes.has(x.id))
					.map((x) => ({ id: x.id, x: x.x, y: x.y })),
				moved: false,
			};
			this.drag.undo = () => {
				for (const w of this.drag.from) {
					ed.updateShape(this.project, w.id, { x: w.x, y: w.y });
				}
			};
			this.root.setPointerCapture(ev.pointerId);
			return;
		}

		if (waypoint) {
			const wname = waypoint.dataset.waypoint;
			const view = this._wayView(wname);
			// The bend as it stands, so Escape can put it back -- including
			// the case of there being no bend, which `setWaypoint(null)` is.
			const wasBend = ed.getWaypoint(this.project, wname, view);
			this.drag = {
				kind: 'waypoint', name: wname, view, moved: false,
				undo: () => ed.setWaypoint(this.project, wname,
					wasBend ? { ...wasBend } : null, view),
			};
			this.root.setPointerCapture(ev.pointerId);
			return;
		}

		// A loose end -- a source's disc, an outflow's cloud, a pipe into
		// another sub-system -- is picked up and put down like a block. The
		// waypoint of a connection with one open end *is* that end, so this is
		// the same edit the bend handle makes, reached by grabbing the thing
		// itself rather than by selecting the line first and finding a handle.
		if (terminal) {
			const name = terminal.dataset.terminal;
			this._select(name);
			const geo = this._geo?.get(name);
			const m = this._toModel(ev);
			// The grab offset, so the mark stays where it was taken hold of
			// instead of jumping its end point under the cursor.
			const view = this._wayView(name);
			const wasEnd = ed.getWaypoint(this.project, name, view);
			this.drag = {
				kind: 'terminal', name, view, moved: false,
				dx: geo ? geo.openEnd.x - m.x : 0,
				dy: geo ? geo.openEnd.y - m.y : 0,
				undo: () => ed.setWaypoint(this.project, name,
					wasEnd ? { ...wasEnd } : null, view),
			};
			this.root.setPointerCapture(ev.pointerId);
			return;
		}

		if (node) {
			const name = node.dataset.name;
			// Shift (or the platform's own modifier) adds to the selection
			// rather than replacing it, and does not begin a drag: you are
			// picking things out, not moving them yet.
			if (!finger && this._adds(ev)) { this._pickToggle(name); return; }
			// Clicking something that is already part of the selection keeps
			// the selection, so the whole group can be dragged. Narrowing to
			// the one clicked happens on release, if it turns out to have
			// been a click rather than a drag.
			if (!this.picked.has(name)) this._select(name);

			const m = this._toModel(ev);
			const members = this._dragMembers(name);
			this.drag = {
				kind: 'node', name, ox: m.x, oy: m.y, members, moved: false, raised: false,
				undo: () => {
					for (const mem of members) {
						if (mem.kind === 'group') {
							ed.shiftGroup(this.project, mem.name, mem.x0 - mem.cx, mem.y0 - mem.cy);
							continue;
						}
						ed.setPosition(this.project, mem.name, { x: mem.x0, y: mem.y0 });
					}
				},
				// Anything can be dropped into a sub-system, a sub-system
				// included: moving one is renaming the path its blocks wear.
				// What it cannot be dropped into is itself, which
				// `_dropTargetAt` decides as the pointer passes over.
				canNest: members.length > 0,
				into: null,
				// The group each is in as the drag begins, which is what a
				// drop is a change from: looked up once rather than on every
				// move of the pointer.
				was: new Map(members.map((mem) => [mem.name, this._groupOfName(mem.name)])),
			};
			this.root.setPointerCapture(ev.pointerId);
			return;
		}

		if (edge) {
			this._select(edge.dataset.edge);
			return;
		}

		// A group's band or outline: picked up like a block, and like a block
		// the modifier adds it to the selection instead. What moves is the
		// group and everything in it, however deep.
		if (groupArea) {
			const id = groupArea.dataset.group;
			if (!finger && this._adds(ev)) { this._pickToggle(id); return; }
			if (!this.picked.has(id)) this._select(id);
			this._beginGroupDrag(id, ev);
			return;
		}

		// On the background: a plain drag pans, and with the modifier held it
		// draws a box round everything it touches.
		if (this._adds(ev)) {
			const m = this._toModel(ev);
			const base = new Set(this.picked);
			this.drag = {
				kind: 'marquee', x0: m.x, y0: m.y, x1: m.x, y1: m.y,
				base, moved: false,
				undo: () => this._pick([...base]),
			};
			this.root.setPointerCapture(ev.pointerId);
			return;
		}

		// The selection stays until the press turns out to be a click (see
		// `_onUp`): a drag only moves the view, and what is selected -- the
		// influence arrows shown for it among the rest -- is what one pans to
		// follow.
		this._beginPan(ev);
	}

	/**
	 * Starts moving the view with the pointer: a drag on the empty canvas, or
	 * one with the middle button anywhere. `panned` once it has gone further
	 * than `PAN_SLACK`; until then the release is a click. By finger one more
	 * thing: a press on something that is not picked yet, which `tap` picks
	 * when the finger is lifted where it was put down.
	 */
	_beginPan(ev, { middle = false, tap = null, panned = false } = {}) {
		const cam = { x: this.camera.x, y: this.camera.y };
		this.drag = {
			kind: 'pan', sx: ev.clientX, sy: ev.clientY,
			ox: cam.x, oy: cam.y, middle, panned, tap,
			undo: () => { this.camera.x = cam.x; this.camera.y = cam.y; },
		};
		this.root.setPointerCapture(ev.pointerId);
		this._shieldFor('pan');
	}

	/**
	 * Whether a press adds to the selection rather than replacing it: with the
	 * modifier held, or with *Select several* on, which is the modifier of a
	 * screen without a keyboard.
	 */
	_adds(ev) {
		return this.several || additive(ev);
	}

	/** Switches *Select several*, the bar's button for it, on or off. */
	setSeveral(on) {
		this.several = !!on;
		this.bar?.syncSeveral?.();
	}

	/**
	 * What a tap does to the thing under it, where a drag from there is to move
	 * the view: for a thing that is not picked, and for one that is while
	 * several are being picked. Null for a press that is that thing's own.
	 */
	_tapFor({ node, edge, terminal, decor, groupArea }) {
		const name = node?.dataset.name ?? terminal?.dataset.terminal ?? (decor ? null : edge?.dataset.edge) ?? null;
		if (name != null) {
			if (this.picked.has(name) && !edge) return null;
			return () => (this.several ? this._pickToggle(name) : this._select(name));
		}
		if (decor) {
			const id = decor.dataset.decor;
			if (this.pickedShapes.has(id)) return null;
			return () => (this.several ? this._pickShapeToggle(id) : this._selectShape(id));
		}
		if (groupArea) {
			const id = groupArea.dataset.group;
			if (this.picked.has(id)) return null;
			return () => (this.several ? this._pickToggle(id) : this._select(id));
		}
		return null;
	}

	/**
	 * What a finger is on. It is broader than any handle, and it hides what it
	 * is about to press: so the handle within its reach is the one it means --
	 * where that is nearer than the middle of the block it would else move --
	 * and, on nothing, the line or the block beside it. A compartment's port is
	 * drawn once the compartment is picked, and is no part of it before that.
	 */
	_underFinger({ clientX: x, clientY: y, target }) {
		const off = (el) => {
			const b = el.getBoundingClientRect();
			return Math.hypot(b.left + b.width / 2 - x, b.top + b.height / 2 - y);
		};
		const box = target.closest('.gnode, [data-decor]');
		const picked = [...this.picked].map((name) => this._nodeEl(name)?.querySelector('[data-port]')).filter(Boolean);
		const handles = [
			...this.root.querySelectorAll('[data-grip],[data-endedge],[data-waypoint],[data-decorgrip]'), ...picked,
		];
		const reach = box ? Math.min(FINGER_REACH, off(box)) : FINGER_REACH;
		let best = null;
		let least = Infinity;
		for (const h of handles) {
			const d = off(h);
			const rank = d - (h.dataset.port == null ? 0 : PORT_FIRST);
			if (d < reach && rank < least) { best = h; least = rank; }
		}
		if (best) return best;
		const port = target.closest('[data-port]');
		if (port) return port.closest('.gnode') ?? target;
		if (target.closest('.gnode, [data-edge], [data-terminal], [data-decor], [data-groupfold]')) return target;
		// Round the finger, nearest first: a line is thinner than what points at it.
		for (const r of [5, 10, 14]) {
			for (let a = 0; a < 8; a++) {
				const el = document.elementFromPoint(x + r * Math.cos(a * Math.PI / 4), y + r * Math.sin(a * Math.PI / 4));
				if (el && this.root.contains(el) && el.closest('.gnode, [data-edge], [data-terminal]')) return el;
			}
		}
		return target;
	}

	/**
	 * A finger more: with two on the canvas the view follows both, and what the
	 * first had begun is put back, having been the first of two.
	 *
	 * @returns {boolean} whether the press is that of such a finger
	 */
	_secondFinger(ev) {
		// The first of a new touch: whatever was still held to be down is not.
		if (ev.isPrimary) this.fingers.clear();
		this.fingers.set(ev.pointerId, [ev.clientX, ev.clientY]);
		if (this.fingers.size === 1) return false;
		if (this.fingers.size === 2) {
			// But for a view already on its way, which goes on from where it is.
			if (this.drag?.kind === 'pan') this._endDrag();
			else this.cancelGesture();
			const cam = { ...this.camera };
			this.drag = {
				kind: 'pinch', cam, from: [...this.fingers.values()], undo: () => Object.assign(this.camera, cam),
			};
			for (const id of this.fingers.keys()) {
				try { this.root.setPointerCapture(id); } catch { /* a finger already lifted */ }
			}
		}
		return true;
	}

	/** Two fingers moved: what was between them stays between them, as much closer as they are further apart. */
	_pinch() {
		if (this.fingers.size !== 2) return;
		const { cam, from } = this.drag;
		const r = this.root.getBoundingClientRect();
		const to = pinchOf(from, [...this.fingers.values()]);
		const k = this._zoomWithin(cam.k * to.by);
		this.camera.k = k;
		this.camera.x = to.to.x - r.left - ((to.from.x - r.left - cam.x) * k) / cam.k;
		this.camera.y = to.to.y - r.top - ((to.from.y - r.top - cam.y) * k) / cam.k;
		this._applyView();
	}

	/** One of two fingers lifted: the view goes on with the other. */
	_pinchEnds() {
		this._endDrag();
		const [left] = this.fingers;
		if (left) this._beginPan({ pointerId: left[0], clientX: left[1][0], clientY: left[1][1] }, { panned: true });
	}

	/**
	 * The nodes a drag from `name` carries: the whole selection when the block
	 * grabbed is part of it, and otherwise just that one.
	 */
	_dragMembers(name) {
		const wanted = this.picked.has(name) ? [...this.picked] : [name];
		const out = [];
		for (const n of this._nodes()) {
			if (!wanted.includes(n.name)) continue;
			const el = this._nodeEl(n.name);
			// `cx`, `cy`: where a folded group has been moved to so far, since
			// one is moved by the difference -- it carries what it hides.
			if (el) out.push({ name: n.name, kind: n.kind, el, x0: n.x, y0: n.y, cx: n.x, cy: n.y });
		}
		return out;
	}

	/**
	 * Picks up a group by its band, to move it with everything in it.
	 *
	 * The model moves as the pointer does (`shiftGroup`), and what is drawn is
	 * moved after it: the group's area and the areas inside it, and the nodes
	 * of what it holds. Everything else stays as it was drawn when the drag
	 * began, the other groups' areas included, which is what the drop is
	 * judged against.
	 */
	_beginGroupDrag(id, ev) {
		const index = this._groups?.index ?? ed.groupIndex(this.project);
		const f = this._frames?.get(id);
		const inner = (gid) => ed.groupWithin(index, gid, id);
		const m = this._toModel(ev);
		const frames = this._els('frame')
			.filter((el) => inner(el.dataset.group))
			.map((el) => {
				const at = this._frames.get(el.dataset.group);
				return { el, x: at.x, y: at.y };
			});
		const nodes = this._nodes()
			.filter((n) => {
				const gid = n.kind === 'group' ? n.name : this._groups?.of.get(n.name);
				return !!gid && inner(gid);
			})
			.map((n) => ({
				name: n.name,
				el: this._nodeEl(n.name),
				x: n.x,
				y: n.y,
			}))
			.filter((n) => n.el);
		// What lands on the lattice: the corner of what the group holds, where
		// a block of it stands, so the blocks stay on it as a dragged block
		// does; an empty group's own corner when it holds nothing drawn.
		const anchor = nodes.length
			? { x: Math.min(...nodes.map((n) => n.x)), y: Math.min(...nodes.map((n) => n.y)) }
			: { x: f?.x ?? m.x, y: f?.y ?? m.y };
		const drag = {
			kind: 'group', id, ox: m.x, oy: m.y,
			x0: anchor.x, y0: anchor.y,
			dx: 0, dy: 0, moved: false, frames, nodes,
			// Where it would land among the groups: undefined until the
			// pointer has said, then a group's id or null for none.
			into: undefined,
			// What it carries is drawn wherever it is carried, in view or
			// not: see `_cull`.
			pins: new Set([...frames.map((f) => f.el), ...nodes.map((n) => n.el)]),
		};
		drag.undo = () => {
			if (drag.dx || drag.dy) ed.shiftGroup(this.project, id, -drag.dx, -drag.dy);
		};
		this.drag = drag;
		this._cull();
		this.root.setPointerCapture(ev.pointerId);
	}

	/** One step of a group being dragged by its band. */
	_moveGroupDrag(m, ev) {
		const d = this.drag;
		if (!d.moved && Math.abs(m.x - d.ox) < DRAG_SLOP && Math.abs(m.y - d.oy) < DRAG_SLOP) return;
		// The corner of what it holds lands on the lattice: see `_beginGroupDrag`.
		const dx = this._snap(d.x0 + (m.x - d.ox), ev) - d.x0;
		const dy = this._snap(d.y0 + (m.y - d.oy), ev) - d.y0;
		d.moved = true;
		if (dx !== d.dx || dy !== d.dy) {
			ed.shiftGroup(this.project, d.id, dx - d.dx, dy - d.dy);
			d.dx = dx;
			d.dy = dy;
			for (const f of d.frames) f.el.setAttribute('transform', `translate(${f.x + dx} ${f.y + dy})`);
			for (const n of d.nodes) {
				this.nodeLayer.append(n.el);
				n.el.setAttribute('transform', `translate(${n.x + dx} ${n.y + dy})`);
			}
			this._redrawEdges(d.moving ??= new Set(d.nodes.map((n) => n.name)));
		}
		const index = this._groups?.index;
		const into = this._groupAt(m, (gid) => !!index && ed.groupWithin(index, gid, d.id));
		d.into = into;
		this._markDropGroup(into);
		const was = index?.get(d.id)?.parent ?? null;
		if (into !== was) {
			this._showHint(ev, into
				? `Release to put ${ed.groupName(d.id)} in ${ed.groupName(into)}`
				: `Release to take ${ed.groupName(d.id)} out of ${ed.groupName(was)}`);
		} else {
			this.hint.hidden = true;
		}
	}

	/** Starts a connection and marks every legal target. */
	_beginConnect(from, ev) {
		// A release out of a path goes to a compartment: one path straight
		// into another would hide where the mass is.
		const isPath = ed.RELEASING.has(ed.findBlock(this.project, from)?.kind);
		// And a path has one release, as have waste packages. Refused here rather than on release of
		// the pointer: a gesture that is going to be turned down should be
		// turned down before it is made, not after the line has been dragged
		// across the canvas onto a target that was marked as legal.
		if (isPath) {
			const taken = ed.releaseTaken(this.project, from);
			if (taken) { this.hooks.onStatus?.(taken, 'warn'); return; }
		}
		const legal = this._legalEnds('to', from);
		this.connect = { from, to: null, point: this._toModel(ev), legal };
		this.root.setPointerCapture(ev.pointerId);
		this.root.classList.add('is-connecting');
		this._shieldFor('connect');
		this._markTargets(legal, from);
		this._drawConnectPreview();
		const fromChain = ed.isTransport(this.project, from);
		this._showHint(ev, isPath
			? `Delivering ${from}’s release — drop on a compartment`
			: fromChain
				? `Connecting from the End of ${baseName(from)} — drop on a compartment, `
					+ 'a transport or a far-field path'
				: `Connecting from ${from} — drop on a compartment, a transport or a far-field path`);
	}

	/**
	 * Where one end of a line can be dropped, `other` being the block at its
	 * other end: the blocks that can be that end of it (`endChoices`), and the
	 * transports drawn on this canvas. A pair that is already joined stays
	 * legal -- several transfers may run between the same two compartments, and
	 * the diagram draws them side by side.
	 *
	 * A line dropped on a transport feeds its Begin, or starts at its End,
	 * which is what `transportEndpoint` makes of the name: so only one that has
	 * that part, since a chain that has lost it has nothing there to connect.
	 *
	 * @param {'from'|'to'} end
	 * @param {string|null} other  null for outside the model
	 * @param {string|null} moving the connection whose end it is, null for a new one
	 */
	_legalEnds(end, other, moving = null) {
		const out = new Set();
		for (const { why, blocks } of ed.endChoices(this.project, end, other, { moving })) {
			if (why) continue;
			for (const { name, near, taken } of blocks) if (!near && !taken) out.add(name);
		}
		for (const child of ed.childSystems(this.project, this.system ?? '')) {
			if (child === other || !ed.isTransport(this.project, child)) continue;
			if (ed.transportParts(this.project, child)[end === 'from' ? 'end' : 'begin']) out.add(child);
		}
		return out;
	}

	_markTargets(legal, nearEnd) {
		for (const el of this._els('node')) {
			const name = el.dataset.name;
			const ok = legal.has(name);
			el.classList.toggle('is-target', ok);
			el.classList.toggle('is-not-target', !ok && name !== nearEnd);
			el.classList.toggle('is-connect-source', name === nearEnd);
		}
	}

	_onMove(ev) {
		if (this.fingers.has(ev.pointerId)) this.fingers.set(ev.pointerId, [ev.clientX, ev.clientY]);
		if (this.drag?.kind === 'pinch') { this._pinch(); return; }
		if (this.connect) {
			const point = this._toModel(ev);
			this.connect.point = point;
			const over = this._nodeAt(point);
			const name = over?.name ?? null;
			const legal = !!name && this.connect.legal.has(name);
			this.connect.to = legal ? name : null;

			for (const el of this._els('node')) {
				el.classList.toggle('is-drop', legal && el.dataset.name === name);
			}
			this._drawConnectPreview();
			this._showHint(ev, this._dropHint(name, legal, this.connect));
			return;
		}

		if (this.drag?.kind === 'reconnect') {
			const point = this._toModel(ev);
			this.drag.point = point;
			const over = this._nodeAt(point);
			const name = over?.name ?? null;
			const legal = !!name && this.drag.legal.has(name);
			this.drag.target = legal ? name : null;
			this.drag.overName = name;
			this.drag.moved = true;

			for (const el of this._els('node')) {
				el.classList.toggle('is-drop', legal && el.dataset.name === name);
			}
			this._drawReconnectPreview();
			this._showHint(ev, this._dropHint(name, legal, this.drag));
			return;
		}

		if (!this.drag) return;

		if (this.drag.kind === 'pan') {
			let dx = ev.clientX - this.drag.sx;
			let dy = ev.clientY - this.drag.sy;
			if (this._byFinger && !this.drag.panned) {
				// A finger trembles further than a mouse: until it is clearly on
				// its way the view stands still, and it sets off from there.
				if (Math.hypot(dx, dy) < FINGER_SLACK) return;
				this.drag.sx = ev.clientX;
				this.drag.sy = ev.clientY;
				dx = 0;
				dy = 0;
				this.drag.panned = true;
			}
			if (Math.hypot(dx, dy) >= PAN_SLACK) this.drag.panned = true;
			this.camera.x = this.drag.ox + dx;
			this.camera.y = this.drag.oy + dy;
			this._applyView();
			return;
		}

		const m = this._toModel(ev);

		// Nor does it move what it has hold of before that.
		if (this._byFinger && !this.drag.moved && 'ox' in this.drag
			&& Math.hypot(m.x - this.drag.ox, m.y - this.drag.oy) * this.camera.k < FINGER_SLACK) return;

		if (this.drag.kind === 'group') {
			this._moveGroupDrag(m, ev);
			return;
		}

		if (this.drag.kind === 'resize') {
			const { corner, ox, oy, w0, h0, name } = this.drag;
			const next = {};
			if (corner === 'se' || corner === 'e') next.w = this._snap(w0 + (m.x - ox), ev);
			if (corner === 'se' || corner === 's') next.h = this._snap(h0 + (m.y - oy), ev);
			this.drag.moved = true;
			ed.setBlockSize(this.project, name, next);
			// A resize changes the outline every edge attaches to, so the whole
			// node is redrawn rather than nudged.
			this._redrawNode(name);
			this._redrawEdges(new Set([name]));
			this._renderNodeHandles();
			return;
		}

		if (this.drag.kind === 'shape') {
			this.drag.moved = true;
			const dx = m.x - this.drag.ox;
			const dy = m.y - this.drag.oy;
			for (const was of this.drag.from) {
				ed.updateShape(this.project, was.id, {
					x: this._snap(was.x + dx, ev),
					y: this._snap(was.y + dy, ev),
				});
			}
			this._redrawDecor();
			return;
		}

		if (this.drag.kind === 'shape-resize') {
			this.drag.moved = true;
			this._resizeShape(m, ev);
			this._redrawDecor();
			return;
		}

		if (this.drag.kind === 'waypoint') {
			this.drag.moved = true;
			ed.setWaypoint(this.project, this.drag.name,
				{ x: this._snap(m.x, ev), y: this._snap(m.y, ev) }, this.drag.view);
			this._redrawEdges(new Set([this.drag.name]));
			return;
		}

		if (this.drag.kind === 'terminal') {
			this.drag.moved = true;
			ed.setWaypoint(this.project, this.drag.name, {
				x: this._snap(m.x + this.drag.dx, ev),
				y: this._snap(m.y + this.drag.dy, ev),
			}, this.drag.view);
			// The whole edge layer, not one path: the mark, its line and its
			// label all follow, and the handles on the selected connection sit
			// on geometry that has just changed.
			this._redrawEdges(new Set([this.drag.name]));
			this._renderEdgeHandle();
			return;
		}

		if (this.drag.kind === 'marquee') {
			this.drag.x1 = m.x;
			this.drag.y1 = m.y;
			this.drag.moved = true;
			const box = marqueeBox(this.drag);
			const hit = this._nodes()
				.filter((n) => overlaps(n, box))
				.map((n) => n.name);
			// The classes are toggled as the box sweeps, but the application
			// is told once, on release: re-rendering the panels on every
			// pointer move would make the box crawl.
			this.picked = new Set([...this.drag.base, ...hit]);
			this._applySelection();
			this._drawMarquee(box);
			return;
		}

		// Node drag. Nothing happens until the pointer has actually travelled:
		// a press that stays put is a click, and the second half of a
		// double-click has to find the diagram exactly as it left it.
		if (!this.drag.moved
			&& Math.abs(m.x - this.drag.ox) < DRAG_SLOP
			&& Math.abs(m.y - this.drag.oy) < DRAG_SLOP) return;

		// Dragged nodes come to the top for the duration. Sub-systems are
		// drawn last and so sit above everything, and a block dragged over one
		// disappeared underneath it at the moment you were aiming. Done here
		// rather than on the press: moving an element in the document between
		// mousedown and mouseup costs that press its `click`, and with it the
		// `dblclick` that opens a sub-system.
		if (!this.drag.raised) {
			for (const mem of this.drag.members) this.nodeLayer.append(mem.el);
			this.drag.raised = true;
		}

		// The elements are moved directly. A full render here would replace
		// the very element the pointer is captured on.
		//
		// What is snapped is where the block *under the pointer* lands, and
		// everything else moves by the same delta -- so the one you are
		// dragging sits on the lattice and a group keeps its shape. Snapping
		// each member on its own would collapse the offsets between them, two
		// blocks five units apart landing on one line; snapping the delta
		// alone, which this did, moved a block in grid-sized steps without
		// ever putting it on the grid, and with the grid drawn at the same
		// pitch that is a visible untruth.
		const anchor = this.drag.members.find((mem) => mem.name === this.drag.name)
			?? this.drag.members[0];
		const rawX = m.x - this.drag.ox;
		const rawY = m.y - this.drag.oy;
		const dx = anchor
			? this._snap(anchor.x0 + rawX, ev) - anchor.x0
			: this._snap(rawX, ev);
		const dy = anchor
			? this._snap(anchor.y0 + rawY, ev) - anchor.y0
			: this._snap(rawY, ev);
		this.drag.moved = true;
		for (const mem of this.drag.members) {
			const x = mem.x0 + dx;
			const y = mem.y0 + dy;
			if (mem.kind === 'group') {
				// A folded group carries what it hides: moved by the
				// difference, as its area would be.
				ed.shiftGroup(this.project, mem.name, x - mem.cx, y - mem.cy);
				if (!Number.isFinite(ed.groupBox(this.project, mem.name).x)) {
					ed.setGroupBox(this.project, mem.name, { x, y });
				}
				mem.cx = x;
				mem.cy = y;
			} else {
				ed.setPosition(this.project, mem.name, { x, y });
			}
			mem.el.setAttribute('transform', `translate(${x} ${y})`);
			// The grips live in the overlay, in the node's own coordinates, so
			// they are carried along rather than rebuilt: re-rendering them
			// would mean recomputing the whole node list on every pointer
			// move, and leaving them alone left them behind.
			const grips = this.overlay.querySelector(
				`[data-resize="${cssEscape(mem.name)}"]`,
			);
			grips?.setAttribute('transform', `translate(${x} ${y})`);
		}
		// Only the lines at what is being moved: see `_redrawEdges`.
		this._redrawEdges(this.drag.moving ??= new Set(this.drag.members.map((mem) => mem.name)));

		// Held over a sub-system, the same gesture puts what is being dragged
		// inside it -- blocks and sub-systems alike, since a sub-system is a
		// path its blocks wear and moving one is renaming that path.
		// Aimed with the pointer rather than with the box the block is drawn
		// in: a wide block overlaps a container long before you meant it to.
		if (this.drag.canNest) {
			const into = this._dropTargetAt(m)?.name ?? null;
			this.drag.into = into;
			this._markDropSystem(into);
			// Not over a sub-system: over a group, or out of one. The group a
			// drop lands in is the one the pointer is in, and moving a block
			// out of its group's area takes it out of the group.
			const group = into ? undefined : this._groupAt(m, this._barredGroups());
			this.drag.group = group;
			this._markDropGroup(group ?? null);
			const what = this._what(this.drag.members.map((mem) => mem.name));
			const leaving = group === undefined ? []
				: this._regrouped(this.drag.members.map((mem) => mem.name), group, this.drag.was);
			if (into) {
				this._showHint(ev, `Release to move ${what} into ${baseName(into)}`);
			} else if (leaving.length) {
				this._showHint(ev, group
					? `Release to put ${what} in ${ed.groupName(group)}`
					: `Release to take ${what} out of ${ed.groupName(this.drag.was.get(leaving[0]))}`);
			} else {
				this.hint.hidden = true;
			}
		}
	}

	/** The group something on this canvas is in: a block's, a sub-system's, a group's parent. */
	_groupOfName(name) {
		return ed.groupOf(this.project, name, this._groups?.index ?? ed.groupIndex(this.project));
	}

	/** Of `names`, those a drop into `group` (null: none) would move. */
	_regrouped(names, group, was = null) {
		return names.filter((n) => (was?.has(n) ? was.get(n) : this._groupOfName(n)) !== group);
	}

	/** The groups a drag cannot be dropped into: the folded ones it carries, and what is in them. */
	_barredGroups() {
		const index = this._groups?.index;
		const carried = (this.drag?.members ?? []).filter((mem) => mem.kind === 'group').map((mem) => mem.name);
		if (!index || !carried.length) return null;
		return (gid) => carried.some((c) => ed.groupWithin(index, gid, c));
	}

	/**
	 * The sub-system drawn under a point, if any, topmost first.
	 *
	 * `barred` names the ones that cannot be the answer. It has to skip them
	 * and go on looking rather than giving up on the first hit: a sub-system
	 * being dragged is drawn on top and directly under the pointer, so with
	 * one hit test it shadowed the container it was being dropped into and
	 * every drop was quietly a no-op.
	 */
	_systemAt(point, barred = null) {
		const nodes = this._nodes();
		for (let i = nodes.length - 1; i >= 0; i--) {
			const n = nodes[i];
			if (n.kind !== 'system' || barred?.(n.name)) continue;
			if (point.x >= n.x && point.x <= n.x + n.w
				&& point.y >= n.y && point.y <= n.y + n.h) {
				return n;
			}
		}
		return null;
	}

	/**
	 * The sub-system a drag could be dropped into, if the pointer is over one.
	 *
	 * A sub-system being dragged is not a place to put itself, and neither is
	 * anything inside it: a container inside its own contents is the one
	 * nesting that cannot mean anything, and the domain refuses it. Better not
	 * to offer it than to offer it and explain afterwards.
	 */
	_dropTargetAt(point) {
		const carried = (this.drag?.members ?? [])
			.filter((mem) => mem.kind === 'system')
			.map((mem) => mem.name);
		// A folded group is not taken into a sub-system by a drop: that would
		// change the name of everything in it, which is a move to make on
		// purpose, from the menu, block by block. Over a sub-system it is a
		// move on the canvas like any other.
		if ((this.drag?.members ?? []).some((mem) => mem.kind === 'group')) return null;
		return this._systemAt(point, (name) => carried.some((p) => isWithin(name, p)));
	}

	_markDropSystem(name) {
		for (const el of this._els('node')) {
			el.classList.toggle('is-drop', !!name && el.dataset.name === name);
		}
	}

	_onUp(ev) {
		this.fingers.delete(ev.pointerId);
		if (this.drag?.kind === 'pinch') { this._pinchEnds(); return; }
		if (this.connect) {
			const point = this._toModel(ev);
			const over = this._nodeAt(point);
			const name = over?.name ?? null;
			const legal = !!name && this.connect.legal.has(name);
			const { from } = this.connect;
			this._endConnect();

			if (legal) {
				this._createTransfer(from, name);
			} else if (name && name !== from) {
				this.hooks.onStatus?.(this._rejectReason(name, 'to', from), 'warn');
				this.render();
			} else if (!name) {
				this._createTransfer(from, null, `Added an outflow from ${from}.`);
			} else {
				this.render();
			}
			return;
		}

		if (this.drag?.kind === 'shape' || this.drag?.kind === 'shape-resize') {
			const { kind, id, moved } = this.drag;
			this._endDrag();
			// A click rather than a drag narrows the selection to the one
			// under the pointer, the way clicking a block does.
			if (!moved) {
				if (kind !== 'shape') return;
				if (this._byFinger && this.several) this._pickShapeToggle(id);
				else this._selectShape(id);
				return;
			}
			// Moving a shape changes nothing about the numbers, so the model
			// is not made dirty by it -- the same bargain as moving a block.
			this.hooks.onChange?.({ layoutOnly: true, geometry: true });
			this.render();
			return;
		}

		if (this.drag?.kind === 'reconnect') {
			const { name, end, legal, from: nearEnd } = this.drag;
			const dropped = this._nodeAt(this._toModel(ev));
			const finalName = dropped?.name ?? null;
			const ok = !!finalName && legal.has(finalName);
			this._endReconnect();

			if (finalName && !ok) {
				this.hooks.onStatus?.(this._rejectReason(finalName, end, nearEnd, name), 'warn');
				this.render();
				return;
			}
			try {
				ed.setConnectionEnd(this.project, name, end, ok ? finalName : null);
				// The old bend, and every pipe, was placed against the old
				// geometry.
				ed.clearWaypoints(this.project, name);
				this._changed();
				this._select(name);
				this.hooks.onStatus?.(
					ok ? `${name} now ${end === 'from' ? 'starts at' : 'ends at'} ${finalName}.`
						: `${name} now ${end === 'from' ? 'comes from' : 'goes'} outside the model.`,
					'info',
				);
			} catch (e) {
				this.hooks.onStatus?.(e, 'warn');
				this.render();
			}
			return;
		}

		if (this.drag?.kind === 'marquee') {
			const picked = [...this.picked];
			this._endDrag();
			this._pick(picked);
			return;
		}

		if (this.drag?.kind === 'group') {
			const d = this.drag;
			const into = d.moved ? this._groupAt(this._toModel(ev), (gid) => {
				const index = this._groups?.index;
				return !!index && ed.groupWithin(index, gid, d.id);
			}) : undefined;
			this._endDrag();
			if (!d.moved) {
				// A click on the band: the group is the selection, and only it.
				if (this._byFinger && this.several) this._pickToggle(d.id);
				else if (!this._adds(ev) && this.picked.size > 1) this._select(d.id);
				return;
			}
			if (into !== undefined && into !== this._groupOfName(d.id)) {
				this._regroup([d.id], into);
				return;
			}
			this._changed({ layoutOnly: true, geometry: true });
			return;
		}

		if (this.drag?.kind === 'node') {
			// Recomputed from where the pointer actually came up, rather than
			// trusting the last move event.
			const { name, moved, members, was } = this.drag;
			// Only a drag drops: a plain click on a block that happens to sit
			// over a container is a click, not a request to move it inside.
			const at = this._toModel(ev);
			const into = this.drag.canNest && moved
				? this._dropTargetAt(at)?.name ?? null
				: null;
			const group = this.drag.canNest && moved && !into
				? this._groupAt(at, this._barredGroups())
				: undefined;
			this._endDrag();
			if (into) {
				this._moveInto(members.map((mem) => mem.name), into, { forget: true });
				return;
			}
			// Into the group the pointer came up in, or out of the one it
			// left: whichever of them it changes for. The rest only moved.
			const regroup = group === undefined ? [] : this._regrouped(members.map((mem) => mem.name), group, was);
			if (regroup.length) { this._regroup(regroup, group); return; }
			if (moved) { this._changed({ layoutOnly: true, geometry: true }); return; }
			// A click that went nowhere, on a block that was part of a group:
			// now that it is clearly a click and not the start of a drag, it
			// narrows the selection to the one under the pointer.
			if (this._byFinger && this.several) this._pickToggle(name);
			else if (!this._adds(ev) && this.picked.size > 1) this._select(name);
			return;
		}

		if (this.drag?.kind === 'pan') {
			// A press on nothing that went nowhere is a click, and clears the
			// selection. A drag moved the view and nothing else, and a press of
			// the middle button never clears anything.
			const clicked = !this.drag.panned && !this.drag.middle;
			const { tap } = this.drag;
			this._endDrag();
			if (clicked && tap) tap();
			else if (clicked) this._select(null);
			return;
		}

		if (this.drag?.moved) this._changed({ layoutOnly: true, geometry: true });
		this._endDrag();
	}

	/**
	 * Puts a set of blocks down with their top-left corner at a point.
	 *
	 * Their offsets from each other are kept, so a group that was cut arrives
	 * looking like the group that was cut rather than as a stack at one point.
	 * A block that was never placed has no offset to keep and is left unplaced,
	 * to be laid out among its new neighbours.
	 */
	_placeAt(names, at) {
		const placed = names
			.map((n) => ({ n, p: ed.getPosition(this.project, n) }))
			.filter(({ p }) => p && Number.isFinite(p.x) && Number.isFinite(p.y));
		if (!placed.length) return;
		const x0 = Math.min(...placed.map(({ p }) => p.x));
		const y0 = Math.min(...placed.map(({ p }) => p.y));
		for (const { n, p } of placed) {
			ed.setPosition(this.project, n, { x: at.x + (p.x - x0), y: at.y + (p.y - y0) });
		}
	}

	/**
	 * The blocks a Cut has marked to be moved, drawn so that they say so.
	 *
	 * The diagram holds the names rather than the editor telling it on every
	 * render: a pending cut outlives a redraw -- going into a sub-system to
	 * paste there is a redraw -- and would otherwise be forgotten by the one
	 * navigation it exists to allow.
	 */
	setPendingCut(names) {
		this.pendingCut = names?.length ? new Set(names) : null;
		this._applyPendingCut();
	}

	_applyPendingCut() {
		if (this._hidden) return;
		const cut = this.pendingCut;
		this.root?.classList.toggle('has-cut', !!cut);
		for (const el of this.nodeLayer ? this._els('node') : []) {
			el.classList.toggle('is-cut', !!cut && cut.has(el.dataset.name));
		}
	}

	/**
	 * Performs a pending cut: the marked blocks move here.
	 *
	 * A move, not a paste -- `_moveInto` is the same call the tree's drop and
	 * the menu's *Move into* make, so a compartment still takes its transfers
	 * and a sub-system still takes everything inside it. What this adds is the
	 * point: a paste lands where it was asked for, which a move chosen from a
	 * menu has no way to know.
	 */
	movePendingCut(names, system, at = null) {
		const live = names.filter((n) => ed.findBlock(this.project, n)
			|| ed.systems(this.project).includes(n));
		if (!live.length) {
			this.hooks.onStatus?.('What was cut is no longer in the model.', 'warn');
			this.setPendingCut(null);
			return;
		}
		this.setPendingCut(null);
		// Pasted back into the sub-system it was already in, which is an
		// ordinary thing to do -- cut a block, right-click where you want it,
		// paste. Nothing moves *between* systems then, so `_moveInto` would
		// report "Soil is now in the top level" about a block that never left
		// it. It is a reposition, and says so.
		const staying = live.every((n) => systemOf(ed.findBlock(this.project, n)?.block
			?? { system: parentOf(n) }) === system
			|| parentOf(n) === system);
		if (staying) {
			if (at) this._placeAt(live, at);
			this._pick(live);
			this._changed({ layoutOnly: true, geometry: true });
			this.hooks.onStatus?.(`${this._what(live)} moved.`, 'info');
			return;
		}
		this._moveInto(live, system, { at });
	}

	/**
	 * Moves a selection into a sub-system: from a menu, or from a drop.
	 *
	 * `forget` throws away where the things moved were drawn, which is what a
	 * drop wants: the coordinates something was released at belong to the
	 * diagram it just left and mean nothing on the one it lands on, so left
	 * unplaced they are laid out with their new neighbours. A move chosen from
	 * the menu is not about position at all, and keeps it.
	 */
	_moveInto(names, system, { forget = false, at = null } = {}) {
		// Every way of moving something arrives here -- the menu, a drop in the
		// tree, a drop on the canvas -- so the one rule a move has to obey is
		// checked here rather than at each of them. A connection goes where its
		// compartments go: on its own it would end up in a sub-system its own
		// two ends are not in, which is not a model. See `canTravel`.
		if (!ed.canTravel(this.project, names)) {
			this.hooks.onStatus?.('A connection goes where its compartments go — '
				+ 'move those and it follows.', 'warn');
			this.render();
			return;
		}
		try {
			const asked = this._what(names);
			const parts = ed.selectionParts(this.project, names);
			const wanted = parts.blocks.length;
			// Singular by what was *asked for*, not by what landed: one
			// compartment takes its transfers with it, and "Waste are now in
			// FarField" is what counting the result gives you.
			const one = parts.blocks.length + parts.systems.length === 1;
			const r = ed.moveSelection(this.project, names, system);
			const landed = [...r.systems.values(), ...r.moved.values()];
			if (forget) for (const to of landed) ed.clearPosition(this.project, to);
			// A place on the transfer grid's diagonal was a place among the
			// neighbours left behind, whichever way the move was asked for:
			// what arrives goes after its new ones. A sub-system moved whole
			// keeps the order inside it, which is among the same neighbours.
			for (const [was, now] of [...r.systems, ...r.moved]) {
				if (parentOf(was) !== parentOf(now)) ed.clearMatrixPlace(this.project, now);
			}
			// Where a paste was aimed. The blocks keep the shape they were in
			// -- their offsets from each other -- so a group that was cut
			// arrives looking like the group that was cut, with its top-left
			// corner at the point asked for.
			if (at) this._placeAt(landed, at);
			// The canvas may be showing something *inside* what just moved --
			// dragged from the tree, it need not be on screen at all -- and
			// its path has changed. Follow it, rather than leaving the view
			// pointing at a sub-system that no longer exists and drawing an
			// empty diagram.
			for (const [was, now] of r.systems) {
				if (was !== now && isWithin(this.system ?? '', was)) {
					this.system = reparentSystem(this.system, was, now);
					this.hooks.onSystem?.(this.system);
				}
			}
			this._pick(landed);
			this._changed();
			const where = system || 'the top level';
			// More may have gone than was asked for: a compartment takes the
			// connections that belong to it, and a sub-system takes everything
			// inside it. Saying so is better than a count that does not match
			// what was dragged.
			const extra = r.moved.size - wanted;
			this.hooks.onStatus?.(
				`${asked} ${one ? 'is' : 'are'} now in ${where}`
				+ (extra > 0
					? `, with the ${extra} connection${extra === 1 ? '' : 's'} that `
						+ `${extra === 1 ? 'belongs' : 'belong'} to `
						+ `${one ? 'it' : 'them'}.`
					: '.')
				+ (system ? ` Double-click ${baseName(system)} to go in.` : ''),
				'info',
			);
		} catch (e) {
			this.hooks.onStatus?.(e, 'warn');
			this.render();
		}
	}

	/** What will happen if the pointer is released here. */
	/**
	 * Where a shape's grip has been dragged to.
	 *
	 * The corner named is the one moving, so `nw` moves the origin and takes
	 * the width and height with it, while `se` only changes the size. A line's
	 * box keeps its sign -- dragging one end past the other turns the line
	 * round, which is what it looks like it should do -- and an area's is
	 * normalised, so it flips instead of going inside out.
	 */
	_resizeShape(m, ev) {
		const { id, corner, box, diagonal } = this.drag;
		const x = this._snap(m.x, ev);
		const y = this._snap(m.y, ev);
		let next = { ...box };
		if (diagonal) {
			if (corner === 'nw') {
				next = { x, y, w: box.x + box.w - x, h: box.y + box.h - y };
			} else {
				next = { x: box.x, y: box.y, w: x - box.x, h: y - box.y };
			}
			ed.setShapeBox(this.project, id, next, { keepSign: true });
			return;
		}
		if (corner.includes('w')) { next.w = box.x + box.w - x; next.x = x; }
		if (corner.includes('n')) { next.h = box.y + box.h - y; next.y = y; }
		if (corner.includes('e')) next.w = x - box.x;
		if (corner.includes('s')) next.h = y - box.y;
		ed.setShapeBox(this.project, id, next);
	}

	/** The shape layer alone: nothing else on the canvas has moved. */
	_redrawDecor() {
		this.decorLayer.replaceChildren();
		this._renderDecor();
		this._applyDecorSelection();
	}

	_dropHint(name, legal, ctx) {
		if (legal) {
			// Dropped on a transport, the line goes into the head of its
			// chain; said, since the node is the whole chain.
			const into = ed.isTransport(this.project, name)
				? ` — into its ${ed.transportParts(this.project, name).begin?.name ?? 'Begin'}`
				: '';
			return ctx.end
				? `Release to attach to ${name}${into}`
				: `Release to connect to ${name}${into}`;
		}
		if (name && name !== ctx.from) return `${ed.isGroupId(name) ? ed.groupName(name) : name} cannot be a target`;
		return ctx.end
			? 'Release on empty space to detach from the model'
			: 'Release on empty space for an outflow';
	}

	/**
	 * Why a line cannot be dropped on `name`: `end` is the end of it that was,
	 * `other` the block at its other end, and `moving` the connection, if it
	 * was one already.
	 */
	_rejectReason(name, end, other, moving = null) {
		const found = ed.findBlock(this.project, name);
		if (ed.HOLDS_INVENTORY.has(found?.kind)) {
			if (name === other) return 'A transfer cannot start and end at the same compartment.';
			const [from, to] = end === 'from' ? [name, other] : [other, name];
			const apart = ed.noFluxBetween(this.project, from, to);
			return apart ? `${apart}.` : ed.releaseTaken(this.project, name, { allow: moving });
		}
		if (ed.isGroupId(name)) {
			return `${ed.groupName(name)} is a group, folded up: open it out and connect to a `
				+ 'compartment in it.';
		}
		if (!found && ed.systems(this.project).includes(name)) {
			return ed.isTransport(this.project, name)
				? `${name} is a transport with no ${end === 'from' ? 'End' : 'Begin'} compartment, so there is `
					+ `nothing in it to ${end === 'from' ? 'start at' : 'feed'}.`
				: `${name} is a sub-system: open it and connect to a compartment inside, or `
					+ 'make it a transport.';
		}
		return `${name} is not a compartment, so a transfer cannot ${end === 'from' ? 'start' : 'end'} at it.`;
	}

	_createTransfer(from, to, note) {
		try {
			const t = ed.addTransfer(this.project, from, to);
			this._changed();
			this._select(qualifiedName(t));
			if (note) this.hooks.onStatus?.(note, 'info');
		} catch (e) {
			this.hooks.onStatus?.(e, 'warn');
			this.render();
		}
	}

	/** Starts dragging one end of an existing connection to somewhere else. */
	_beginReconnect(name, end, ev) {
		const found = ed.findBlock(this.project, name);
		if (!found) return;
		const conn = found.block;
		const nearEnd = end === 'from' ? conn.to : conn.from;

		const legal = this._legalEnds(end, nearEnd ?? null, name);

		this.drag = {
			kind: 'reconnect', name, end, legal,
			target: null, point: this._toModel(ev), moved: false,
			from: nearEnd,
		};
		this.root.setPointerCapture(ev.pointerId);
		this.root.classList.add('is-connecting');
		this._shieldFor('connect');
		this._markTargets(legal, nearEnd);
		this._drawReconnectPreview();
		this._showHint(ev,
			`Moving the ${end === 'from' ? 'start' : 'end'} of ${name}`);
	}

	/** The rubber band while an endpoint is being moved. */
	_drawReconnectPreview() {
		const nodes = this._nodeMap();
		const anchor = this.drag.from ? nodes.get(this.drag.from) : null;
		this.overlay.replaceChildren();

		const target = this.drag.target ? nodes.get(this.drag.target) : null;
		let p0;
		let p1;
		if (anchor && target) {
			[p0, p1] = anchors(anchor, target, null);
		} else if (anchor) {
			p0 = sidePoint(anchor, centreOf(anchor), this.drag.point);
			p1 = this.drag.point;
		} else {
			p0 = this.drag.point;
			p1 = this.drag.point;
		}
		// Drawn in the direction the connection actually flows.
		const [a, b] = this.drag.end === 'from' ? [p1, p0] : [p0, p1];
		this.overlay.append(svg('path', {
			class: 'gconnect-preview', d: curve(a, b, true),
			'marker-end': 'url(#arrow-sel)',
		}));
	}

	_endReconnect() {
		this.drag = null;
		this.root.classList.remove('is-connecting');
		this._shieldFor(null);
		for (const el of this._els('node')) {
			el.classList.remove('is-target', 'is-not-target', 'is-drop', 'is-connect-source');
		}
		this.hint.hidden = true;
	}

	_endConnect() {
		this.connect = null;
		this.overlay.replaceChildren();
		this.root.classList.remove('is-connecting');
		this._shieldFor(null);
		for (const el of this._els('node')) {
			el.classList.remove('is-target', 'is-not-target', 'is-drop', 'is-connect-source');
		}
		this.hint.hidden = true;
	}

	/** The selection box, drawn while the pointer sweeps it out. */
	_drawMarquee(box) {
		let rect = this.overlay.querySelector('.gmarquee');
		if (!rect) {
			rect = svg('rect', { class: 'gmarquee' });
			this.overlay.append(rect);
		}
		rect.setAttribute('x', box.x);
		rect.setAttribute('y', box.y);
		rect.setAttribute('width', box.w);
		rect.setAttribute('height', box.h);
	}

	_endDrag() {
		if (this.drag?.canNest) this._markDropSystem(null);
		if (this.drag?.canNest || this.drag?.kind === 'group') this._markDropGroup(null);
		this.overlay.querySelector('.gmarquee')?.remove();
		this.drag = null;
		this._shieldFor(null);
		this.hint.hidden = true;
	}

	/**
	 * The cursor of a gesture over the whole canvas while it lasts -- the
	 * closed hand of a pan, the crosshair of a connection being drawn or a line
	 * end being moved: one rect over everything, put in at the start and taken
	 * out at the end. `null` takes it out.
	 *
	 * Not a class on the canvas. The cursor is inherited, and changing it on
	 * the canvas restyled every element in the drawing, at the start of the
	 * gesture and again at its end -- 37,000 on a sub-system of seven hundred
	 * blocks and three thousand lines, a tenth of a second each, before the
	 * drawing moved and after it stopped. Over everything, the rect is what the
	 * pointer is on, so the cursor is the gesture's over the blocks, the lines
	 * and the groups too, which have cursors of their own, and nothing under it
	 * is hovered meanwhile. Nothing a gesture does asks what is under the
	 * pointer: the canvas holds the pointer, and a target is found by where
	 * the blocks are (`_nodeAt`).
	 */
	_shieldFor(kind) {
		if (!kind) {
			this._shield?.remove();
			return;
		}
		this._shield ??= svg('rect', { width: '100%', height: '100%' });
		this._shield.setAttribute('class', `gshield is-${kind}`);
		this.root.append(this._shield);
	}

	_showHint(ev, text) {
		const r = this.container.getBoundingClientRect();
		this.hint.textContent = text;
		this.hint.hidden = false;
		const x = ev.clientX - r.left;
		const y = ev.clientY - r.top;
		if (this._byFinger) {
			// Over the finger, which is on what is beside it, and inside the canvas.
			const { offsetWidth: w, offsetHeight: h } = this.hint;
			this.hint.style.left = `${Math.max(4, Math.min(r.width - w - 4, x - w / 2))}px`;
			this.hint.style.top = `${Math.max(4, y - h - 36)}px`;
			return;
		}
		this.hint.style.left = `${x + 16}px`;
		this.hint.style.top = `${y + 16}px`;
	}

	_drawConnectPreview() {
		this.overlay.replaceChildren();
		const nodes = this._nodeMap();
		const a = nodes.get(this.connect.from);
		if (!a) return;
		const p0 = { x: a.x + a.w, y: a.y + a.h / 2 };
		const target = this.connect.to ? nodes.get(this.connect.to) : null;
		const p1 = target
			? anchors(a, target, null)[1]
			: this.connect.point;
		this.overlay.append(svg('path', {
			class: 'gconnect-preview',
			d: curve(p0, p1, true),
			'marker-end': 'url(#arrow-sel)',
		}));
	}

	/** Replaces a single node's element, keeping the rest of the diagram. */
	_redrawNode(name) {
		const n = this._nodes().find((x) => x.name === name);
		const old = this._nodeEl(name);
		if (!n || !old) return null;
		const fresh = this._renderNode(n);
		if (this.selection?.name === name) fresh.classList.add('is-selected');
		// The tab stop stays where it was, whichever node is redrawn.
		fresh.setAttribute('tabindex', old.getAttribute('tabindex') ?? '-1');
		this._replace('node', [old], [fresh], nodeBox(n));
		return fresh;
	}

	/**
	 * Cheaper than a full render while something is being dragged.
	 *
	 * @param {Set<string>|null} [touched] the nodes that have moved or changed
	 *   size, and the connections whose own bend or loose end has: only the
	 *   lines at them, and the influence arrows at those, are drawn again.
	 *   Nothing else about a line changes while something is dragged -- which
	 *   lines there are, which bundle each is in, which loose end of a block
	 *   each is -- so the rest stay as they were drawn. On a sub-system of a
	 *   thousand lines, drawing all of them on every move of the pointer was
	 *   most of what a drag cost. Without it, every line is drawn again.
	 */
	_redrawEdges(touched = null) {
		const nodes = this._nodeMap();
		if (touched && this._lines) {
			this._redrawSome(touched, nodes);
		} else {
			this._openSlots = new Map();
			this.edgeLayer.replaceChildren();
			if (this._drawn) this._drawn.edge = { parent: this.edgeLayer, items: [], at: new Map() };
			this._renderEdges(nodes);
			this._applyHoldings('edge');
			// The map shows the lines; during a drag it waits for the drop,
			// which draws everything again.
			this.map?.changed();
		}
		this._applySelection();
		// What a line carries besides being selected: a search's match, a
		// problem's mark. Both were lost from every line a drag drew again
		// until it was put down.
		this._applySearch();
		this._markEdgeProblems();
		this._cull();
	}

	/**
	 * Draws again the lines at `touched`, and the influence arrows at those,
	 * each in its own place among the others.
	 */
	_redrawSome(touched, nodes) {
		const lines = this._lines.filter((line) => touched.has(line.name)
			|| touched.has(line.shown.from) || touched.has(line.shown.to));
		for (const line of lines) {
			const els = this._renderConnection({ ...line.shown, _slot: line.slot }, nodes, line.kind);
			this._replace('edge', line.els, els, this._geo.get(line.name)?.box ?? pathBox(''));
			line.els = els;
		}
		// The arrows at what moved, and at the middle of a line drawn again.
		const at = new Set([...touched, ...lines.map((line) => line.name)]);
		const tips = !!this.view.show_tooltips;
		for (const entry of this._readArrows ?? []) {
			if (!at.has(entry.from.name) && !at.has(entry.to.name)) continue;
			const old = entry.el;
			const g = this._influenceElement(entry, nodes, tips);
			this._replace('edge', old ? [old] : [], g ? [g] : [], entry.box);
			if (!g) entry.el = null;
		}
	}

	// --- context menu --------------------------------------------------------

	/**
	 * Right-clicking a block or a connection.
	 *
	 * The menu offers what the drag gestures offer -- connect, re-attach,
	 * delete -- for the cases where a gesture is awkward: connecting two boxes
	 * at opposite ends of a large diagram, or re-attaching an end onto a
	 * compartment that is currently off screen.
	 */
	_onContextMenu(ev) {
		ev.preventDefault();
		if (!this.project) return;
		// The keyboard is here afterwards, as after any other press on the
		// canvas: the menu hands it back to whoever had it when it opened, and
		// a sub-system renamed from its menu was not to be had back by a key.
		this.root.focus({ preventScroll: true });

		// The selected connection's own handles -- the two ends and the bend --
		// sit on top of its line, so a right-click on one of those is still a
		// right-click on that connection.
		const on = this._byFinger ? this._underFinger(ev) : ev.target;
		const onEdge = on.closest(
			'[data-edge],[data-endedge],[data-waypoint],[data-terminal]',
		);
		const edgeName = onEdge?.dataset.edge
			?? onEdge?.dataset.endedge ?? onEdge?.dataset.waypoint
			?? onEdge?.dataset.terminal ?? null;
		// Nodes are found in model space: a right-click over a node's label or
		// its resize grip should still be a right-click on the node.
		const node = edgeName ? null : this._nodeAt(this._toModel(ev));
		// ...and a group's band or outline is the group. Its inside is the
		// canvas, where the canvas menu adds into the group.
		const area = edgeName || node ? null : on.closest('[data-group]');
		const name = edgeName ?? node?.name ?? area?.dataset.group ?? null;

		// A shape, when nothing of the model is over it. Its own handles
		// count as it, the way a connection's do.
		const decor = name ? null : ev.target.closest('[data-decor],[data-decorgrip]');
		const decorId = decor?.dataset.decor ?? decor?.dataset.decorid ?? null;
		if (decorId) {
			// Right-clicking one that is not in the selection makes it the
			// selection: a menu about something you have not chosen is a menu
			// about the wrong thing.
			if (!this.pickedShapes.has(decorId)) this._selectShape(decorId);
			const ids = [...this.pickedShapes];
			openMenu({
				x: ev.clientX,
				y: ev.clientY,
				items: this._shapeMenu(ids),
				title: ids.length > 1 ? `${ids.length} shapes` : 'shape',
			});
			return;
		}

		// Empty canvas: what used to be the toolbar above the diagram. The
		// point at which it was opened is where a new block goes, which a
		// button on a toolbar can never know.
		if (!name) {
			openMenu({
				x: ev.clientX,
				y: ev.clientY,
				items: this._canvasMenu(this._toModel(ev)),
				title: 'diagram',
			});
			return;
		}

		this.openMenuFor(name, ev.clientX, ev.clientY);
	}

	/**
	 * Putting what is selected onto the chart, when the chart is what is on
	 * screen.
	 *
	 * Only then. These menus are opened from the diagram, the tree and the
	 * Information view, and the first of those is on a tab the chart is not --
	 * so in practice this is the tree's menu and the reading view's, which are
	 * the two that are beside the chart. A block's route onto the chart is
	 * otherwise the line picker above it, which lists every series in the model
	 * and is a poor way to reach one block you are looking at in the tree.
	 *
	 * The chart and the table draw the same choice of series, so this is one
	 * pair of items with two spellings -- `seriesView` says which of them is in
	 * front, or nothing when neither is, and `onChart` does the work.
	 */
	/**
	 * Bringing what the menu is about to the middle of the canvas.
	 *
	 * Offered wherever a block's menu is -- the diagram, the tree and the
	 * Information view -- because the two places it is most wanted are the two
	 * that are not the diagram: you find a block by name in a tree of four
	 * thousand and then have to find it again, by eye, on a canvas it may not
	 * even be the current sub-system of.
	 *
	 * The tab is the caller's business, not this view's: `onShowDiagram` is
	 * what puts the canvas in front, and the graph does the centring. Nothing
	 * here knows there are tabs.
	 */
	_centreItem(names) {
		const many = names.length > 1;
		return {
			label: many ? 'Centre these on the canvas' : 'Centre on the canvas',
			title: `Brings ${many ? 'them' : 'it'} to the middle of the diagram at `
				+ 'the zoom it is at — and into the sub-system it is in, if that is '
				+ 'not the one on screen. Fit shows everything; this shows this.',
			onPick: () => {
				this.hooks.onShowDiagram?.();
				// A frame after the tab is in front, not the same instant.
				// Centring is arithmetic on the canvas's own rectangle, and
				// the canvas has just been shown -- read in the same turn it
				// still measures as whatever it was while the chart was over
				// it, which put the block 85 pixels off centre every time this
				// was picked from the tree. One frame is what it costs to
				// measure the canvas somebody is actually looking at.
				requestAnimationFrame(() => this.centreOn(names));
			},
		};
	}

	_chartItems(names) {
		const view = this.hooks.seriesView?.();
		if (!view) return [];
		const many = names.length > 1;
		return [
			{
				label: `Add to ${view}`,
				title: `Puts ${many ? 'these' : 'it'} in the ${view} beside what is `
					+ 'already there',
				onPick: () => this.hooks.onChart?.(names, 'add'),
			},
			{
				label: `Show in ${view}`,
				title: `Shows ${many ? 'these' : 'it'} and nothing else`,
				onPick: () => this.hooks.onChart?.(names, 'only'),
			},
			{ separator: true },
		];
	}

	/**
	 * A menu for a place rather than for a thing: what can be put here.
	 *
	 * The block tree's empty space. Pointing at no row is pointing at the model
	 * rather than at anything in it, so the place is the top level -- and the
	 * one thing there is to do to a place is paste into it.
	 *
	 * @returns {boolean} whether there was anything to show
	 */
	openPasteMenu(system, x, y) {
		if (!this.project) return false;
		openMenu({
			x,
			y,
			items: [this._pasteItem(system ?? '')],
			title: system ? `sub-system ${system}` : 'the top level',
		});
		return true;
	}

	/**
	 * The menu for one block or sub-system, opened at a point on the screen.
	 *
	 * Public because the diagram is not the only view of a model. The tree and
	 * the Information view are two more, and a right-click on a block in one
	 * of them should offer what a right-click on the diagram offers rather
	 * than a smaller menu that has to be learned separately. Nothing in the
	 * menu depends on where the pointer was or on the block being drawn: every
	 * item acts on the project and on the selection, so the only thing that
	 * changes is where the panel appears.
	 *
	 * @returns {boolean} whether there was anything to show
	 */
	openMenuFor(name, x, y) {
		const menu = this.menuAbout(name);
		if (!menu) return false;
		openMenu({ x, y, ...menu });
		return true;
	}

	/**
	 * The menu `openMenuFor` opens, as items rather than as a panel on the
	 * screen: for a view that puts items of its own in it.
	 *
	 * The matrix is that view. A block or a transfer there is the same thing
	 * it is on the diagram and gets the same menu, and the grid adds what only
	 * the grid can say -- a second transfer between the pair whose cell was
	 * pointed at, the blocks to make inside a sub-system. Selects what the menu
	 * is about, as opening it does.
	 *
	 * @param {{elsewhere?: boolean, adds?: object[]}} [opts]
	 *   `elsewhere`: for a view that draws neither the diagram's lines nor its
	 *   sub-system nodes. Straightening a line has nothing there to act on and
	 *   is left out, and opening a sub-system says that it opens it on the
	 *   diagram -- on the grid, opening one is unfolding it.
	 *   `adds`: the view's own items for making something from this block,
	 *   put with the menu's `Add` group, under a heading of that name.
	 * @returns {{items: object[], title: string}|null} null when there is no
	 *   such block
	 */
	menuAbout(name, { elsewhere = false, adds = [] } = {}) {
		if (name == null || !this.project) return null;

		// Right-clicking inside a group keeps the group: the menu is about all
		// of it. A sub-system in the group is part of it, so this comes before
		// the sub-system's own menu.
		if (this.picked.size > 1 && this.picked.has(name)) {
			const many = [...this.picked];
			return {
				items: [
					...this._chartItems(many),
					this._centreItem(many),
					{ separator: true },
					...this._menuForMany(many),
				],
				title: this._what(many),
			};
		}

		// A group is neither a block nor a sub-system: a set of them.
		if (ed.isGroupId(name)) {
			const info = ed.groupIndex(this.project).get(name);
			if (!info) return null;
			this._select(name);
			return {
				items: this._groupMenu(name, { elsewhere }),
				title: `group ${info.name}${info.system ? ` in ${info.system}` : ''}`,
			};
		}

		// A sub-system is a node without being a block -- and the top level,
		// which the block tree offers as a row of its own, is one whose path
		// is the empty string. Testing it for truth is why right-clicking that
		// row used to report that the model no longer existed.
		if (name === '' || ed.systems(this.project).includes(name)) {
			// Selected first, like anything else with a menu, so the panels
			// show what the menu is about while the menu is open. The top
			// level is not a thing that can be selected: it is where you are.
			if (name) this._select(name);
			return {
				items: [
					// A sub-system stands for everything in it here too: its
					// blocks are what would go on the chart.
					...(name ? this._chartItems([name]) : []),
					// The top level is not drawn on anything, so there is
					// nowhere to centre it.
					...(name ? [this._centreItem([name]), { separator: true }] : []),
					...this._menuFor({ name: name ? baseName(name) : 'the model', path: name }, 'system',
						{ elsewhere, adds }),
				],
				title: name ? `sub-system ${name}` : 'the top level',
			};
		}

		const found = ed.findBlock(this.project, name);
		if (!found) return null;

		// Right-clicking anything outside the selection selects that one
		// first, so the panels show what the menu is about.
		this._select(name);

		return {
			items: [
				...this._chartItems([name]),
				this._centreItem([name]),
				{ separator: true },
				...this._menuFor(found.block, found.kind, { elsewhere, adds }),
			],
			title: `${ed.kindName(found.kind)} ${name}`,
		};
	}

	/**
	 * Paste into a sub-system, as an item for a menu another view builds --
	 * the matrix's, on its empty space, whose place is a sub-system rather
	 * than a point on a canvas.
	 */
	pasteItem(system) {
		return this._pasteItem(system ?? '');
	}

	/**
	 * Moves blocks into a sub-system from outside the diagram -- a drop in the
	 * tree. Where they were drawn is forgotten, as with a drop on the canvas:
	 * coordinates on the diagram they left mean nothing on the one they land
	 * on, and left unplaced they are laid out among their new neighbours.
	 */
	moveInto(names, system) {
		this._moveInto(names, system, { forget: true });
	}

	/**
	 * Puts blocks, sub-systems or groups in a group from outside the diagram
	 * -- a drop on its row in the tree -- or with `group` null takes them out.
	 */
	regroup(names, group) {
		this._regroup(names, group);
	}

	/**
	 * Files what has just arrived at `at` on `system`'s canvas -- a paste --
	 * into the group whose area that is, as a block made there is. The areas
	 * are the ones drawn before it arrived.
	 */
	fileAt(names, at, system = this.system ?? '') {
		if ((this.system ?? '') !== (system ?? '')) return;
		this._fileAt(names, at);
	}

	/**
	 * What a selection is, in words.
	 *
	 * One thing is named; several are counted, by kind, because a selection
	 * that holds a sub-system as well as blocks cannot honestly be called
	 * blocks -- and what a menu item is about is most of what tells you
	 * whether to pick it.
	 */
	_what(names) {
		const parts = ed.selectionParts(this.project, names);
		const groups = names.filter((n) => ed.isGroupId(n));
		const n = parts.blocks.length;
		const s = parts.systems.length;
		const g = groups.length;
		if (n + s + g === 1) return g ? ed.groupName(groups[0]) : baseName(parts.systems[0] ?? parts.blocks[0]);
		const bits = [];
		if (n) bits.push(n === 1 ? '1 block' : `${n} blocks`);
		if (s) bits.push(s === 1 ? '1 sub-system' : `${s} sub-systems`);
		if (g) bits.push(g === 1 ? '1 group' : `${g} groups`);
		return bits.join(' and ') || 'nothing';
	}

	/**
	 * Cut and Copy, which every menu here offers.
	 *
	 * The clipboard belongs to the application, not to the diagram: the block
	 * tree opens these same menus, and two clipboards that disagreed about
	 * what had been copied would be worse than one that is sometimes empty.
	 *
	 * There was a `Clone` here as well -- a copy put down beside the original,
	 * renaming whatever collided. It went because Copy and Paste do it: a
	 * paste lands where the menu was opened, so copying and pasting beside
	 * something is the same act in two steps that can also be done in one
	 * somewhere else, which is one idea rather than two.
	 */
	_copyItems(names) {
		const systems = ed.selectionParts(this.project, names).systems.length;
		// A transfer is the arrow between two blocks and is nothing without
		// them: copied on its own it would paste as a connection pointing at
		// blocks that are not in the copy, which is not a copy of anything.
		// `connectionsWith` already strands such a connection rather than
		// carrying it; declining here says so before the paste produces
		// nothing, and a selection holding its ends as well is fine -- then
		// the arrow travels with them.
		const can = ed.canTravel(this.project, names);
		const why = 'A connection is the arrow between two blocks and cannot '
			+ 'be taken on its own. Select the blocks at its ends as well and '
			+ 'it comes along with them.';
		return [
			{
				label: 'Cut',
				hint: '⌘X',
				disabled: !can,
				title: can
					? 'Marks this to be moved. Nothing changes until a Paste says '
						+ 'where it goes, and any other edit calls it off.'
					: why,
				onPick: () => this.hooks.onCut?.(names),
			},
			{
				label: 'Copy',
				hint: '⌘C',
				disabled: !can,
				title: !can ? why
					: 'Takes a copy, with any connection whose compartments are '
					+ 'all in the selection'
					+ (systems
						? ', and everything inside the sub-systems: their blocks '
							+ 'however deep, the sub-systems nested in them, and '
							+ 'the arrows between them'
						: '')
					+ '. Paste it with a right-click on the canvas, here or in '
					+ 'another sub-system.',
				onPick: () => this.hooks.onCopy?.(names),
			},
		];
	}

	/**
	 * Copy format and Paste format: how a block looks, taken from one and put
	 * on others -- a node's colour and shape, a connection's colour, weight
	 * and line style. See `formatOf` and `applyFormat` in ../domain/edit.js.
	 *
	 * A clipboard of its own, beside the blocks': taking a block's look is not
	 * taking the block, and it must not throw away a copy waiting to be
	 * pasted. Copy wants one block, since a look copied from three is three
	 * looks; Paste takes the whole selection, and skips the block the format
	 * came from.
	 */
	_formatItems(names) {
		const clip = this.hooks.formatClipboard?.();
		const single = names.length === 1 ? names[0] : null;
		const source = single ? ed.formatOf(this.project, single) : null;
		const targets = names.filter((n) => n !== clip?.from && ed.formatOf(this.project, n));
		const items = [];
		if (single) {
			items.push({
				label: 'Copy format',
				hint: '\u2325\u2318C',
				disabled: !source,
				title: !source ? 'It has no look of its own to copy.'
					: source.kind !== 'node'
						? 'Takes its colour, weight and line style, to paste onto other connections.'
						// A sub-system's look, and a group's, is its colour: see `formatOf`.
						: source.shape
							? 'Takes its colour and shape, to paste onto other blocks.'
							: 'Takes its colour, to paste onto blocks, sub-systems and groups.',
				onPick: () => this.hooks.onCopyFormat?.(single),
			});
		}
		const n = targets.length;
		items.push({
			label: n > 1 ? `Paste format onto ${n} blocks` : 'Paste format',
			hint: '\u2325\u2318V',
			disabled: !clip || !n,
			title: !clip ? 'Nothing copied yet: Copy format on a block first.'
				: !n ? `This is ${clip.from}, where the format came from.`
					: `Gives ${n === 1 ? 'it' : 'them'} the look of ${clip.from}: `
						+ (clip.kind !== 'node' ? 'its colour, weight and line style'
							: clip.shape ? 'its colour and shape' : 'its colour')
						+ ', as far as each can take it.',
			onPick: () => this.hooks.onPasteFormat?.(targets),
		});
		return items;
	}

	/**
	 * What the Colour menu and the colour picker act on: a sub-system, by its
	 * path, or a group, by its id. Its colour to read and to set, whether it is
	 * still there, what its kind is called, and where the picker starts on one
	 * with no colour of its own -- the grey Ecolego gives each.
	 */
	_colourTarget(name) {
		const group = ed.isGroupId(name);
		return {
			kind: group ? 'group' : 'sub-system',
			start: group ? GROUP_COLOUR_START : SYSTEM_COLOUR_START,
			exists: () => (group ? ed.groupIndex(this.project).has(name) : ed.systems(this.project).includes(name)),
			get: () => (group ? ed.groupColor(this.project, name) : ed.systemColor(this.project, name)),
			set: (color) => (group ? ed.setGroupColor(this.project, name, color)
				: ed.setSystemColor(this.project, name, color)),
		};
	}

	/**
	 * A sub-system's or a group's colour: the theme's, one the model already
	 * uses, or any other from the colour picker.
	 *
	 * On the menu because neither has a settings window -- a double-click
	 * opens a sub-system, and folds or opens a group -- and a colour is the one
	 * look either has: a sub-system is the folder every one is drawn as, and a
	 * group is its outline round what it holds. The colours already in use
	 * come first, since the usual reason to colour one is to match the blocks
	 * in it or what is beside it, and each says who wears it. They stay open,
	 * as a shape's colours do, so that three can be tried in a row; each is a
	 * step to undo.
	 */
	_colourItem(name) {
		const target = this._colourTarget(name);
		const set = (color) => {
			try {
				target.set(color);
				// `grid`: the transfer grid paints the tile in it.
				this._changed({ layoutOnly: true, grid: true });
			} catch (e) { this.hooks.onStatus?.(e, 'warn'); }
		};
		const used = ed.colorsInUse(this.project);
		const shown = used.slice(0, COLOURS_OFFERED);
		// A group is known by its id, and on a menu by its name.
		const short = (n) => (ed.isGroupId(n) ? ed.groupName(n) : baseName(n));
		const long = (n) => (ed.isGroupId(n) ? `group ${ed.groupName(n)}` : n);
		const who = (names) => (names.length <= 3 ? names.map(long).join(', ')
			: `${names.slice(0, 3).map(long).join(', ')} and ${names.length - 3} more`);
		return {
			label: 'Colour',
			items: [
				{
					label: 'Default',
					hint: 'the theme\u2019s',
					title: `No colour of its own: drawn in the theme\u2019s colour for a ${target.kind}`,
					checked: () => !target.get(),
					keepOpen: true,
					onPick: () => set(null),
				},
				...(shown.length ? [{ separator: true }, { heading: 'In this model' }] : []),
				...shown.map(({ color, names }) => ({
					label: color,
					swatch: color,
					hint: names.length === 1 ? short(names[0]) : `${short(names[0])} +${names.length - 1}`,
					title: `The colour of ${who(names)}`,
					checked: () => ed.hexColor(target.get()) === color,
					keepOpen: true,
					onPick: () => set(color),
				})),
				...(used.length > shown.length ? [{
					label: `${used.length - shown.length} more in this model`,
					disabled: true,
					title: 'Only the ones most used are listed. Copy format on a block takes any one of them.',
				}] : []),
				{ separator: true },
				{
					label: 'Other colour\u2026',
					title: 'Any colour, from the colour picker',
					onPick: (pick) => this._pickColour(name, pick?.at ?? null),
				},
			],
		};
	}

	/**
	 * Any colour for a sub-system or a group, from the browser's colour picker.
	 *
	 * The picker belongs to a colour input, and neither has a window to hold
	 * one; so the diagram keeps one input of its own, out of sight, and opens
	 * the picker from where the menu item was. It stays in the page between
	 * uses: where the picker is a panel that stays open, Safari's, each colour
	 * chosen comes as a `change` of its own, and an input taken away after the
	 * first would end the choosing there.
	 *
	 * Every colour the picker passes over is shown, a few times a second, and
	 * the whole sweep is one step to undo, as a block's colour is.
	 */
	_pickColour(name, at = null) {
		let well = this._colourWell;
		if (!well?.isConnected) {
			well = document.createElement('input');
			well.type = 'color';
			well.className = 'graph-colour-well';
			well.tabIndex = -1;
			well.setAttribute('aria-hidden', 'true');
			const apply = () => {
				const key = well.dataset.target;
				const target = this._colourTarget(key ?? '');
				// Gone since the picker opened -- deleted, renamed, undone.
				if (!key || !target.exists()) return;
				if (ed.hexColor(target.get()) === well.value) return;
				try {
					target.set(well.value);
					this._changed({ layoutOnly: true, grid: true, coalesce: `colour:${key}` });
				} catch (e) { this.hooks.onStatus?.(e, 'warn'); }
			};
			well.addEventListener('input', throttled(apply, 120));
			// And `change` the same: where the picker is a panel that stays
			// open, it may come for every colour chosen.
			well.addEventListener('change', apply);
			document.body.append(well);
			this._colourWell = well;
		}
		const target = this._colourTarget(name);
		well.dataset.target = name;
		well.value = ed.hexColor(target.get()) ?? target.start;
		const box = at ?? this.root.getBoundingClientRect();
		well.style.setProperty('left', `${Math.round(box.left)}px`);
		well.style.setProperty('top', `${Math.round(box.bottom)}px`);
		try {
			well.showPicker();
		} catch {
			// No `showPicker` for a colour input in this browser, or not now:
			// the click a colour input opens its picker on.
			well.click();
		}
	}

	/**
	 * Paste, aimed at a particular sub-system.
	 *
	 * `at` is where the group's top-left corner lands, which only the canvas
	 * menu knows -- a right-click in the tree has no point on the diagram, so
	 * the copies go a little way off where they were and can be dragged.
	 */
	_pasteItem(system, at = null) {
		const clip = this.hooks.clipboard?.();
		// Where it will land is not in the label. It is wherever the menu was
		// opened, which is where the pointer already is, and naming it made
		// the longest item in the menu out of the one fact the reader does not
		// need told -- `Paste the sub-system NearField into Geosphere` for an
		// act whose whole gesture was pointing at Geosphere. What it will
		// paste is worth saying, because that came from somewhere else; the
		// destination is said in the tooltip, where a doubt can be settled.
		const where = system ? baseName(system) : 'the top level';
		// A pending cut answers this item too, and says something different:
		// those blocks move here, where a copy arrives as a second one. The
		// title says which, since that is the whole of what the reader needs
		// to know before pressing it.
		const cut = this.pendingCut;
		if (cut?.size) {
			const what = cut.size === 1 ? [...cut][0] : `${cut.size} blocks`;
			return {
				label: `Paste ${what}`,
				hint: '⌘V',
				title: `Moves ${cut.size === 1 ? 'it' : 'them'} into ${where} — nothing `
					+ 'is copied and nothing was deleted. Any other edit calls the cut off.',
				onPick: () => this.hooks.onPaste?.({ system, at }),
			};
		}
		return {
			label: clip
				? `Paste ${clip.whole ? `the sub-system ${clip.what}` : clip.what}`
				: 'Paste',
			hint: '⌘V',
			disabled: !clip,
			title: clip
				// Where it came from, and -- when that was another tab of this
				// application -- which model, because a paste that produced
				// blocks from a window the reader is not looking at is the one
				// case worth naming before it happens.
				? `Into ${where}, from ${clip.from
					? `${clip.from}, copied in another tab`
					: clip.system === null ? 'several sub-systems'
						: clip.system || 'the top level'}`
				: 'Nothing has been cut or copied yet',
			onPick: () => this.hooks.onPaste?.({ system, at }),
		};
	}

	/** The menu for a selection of several things: where they go, or go away. */
	_menuForMany(names) {
		const parts = ed.selectionParts(this.project, names);
		const here = parts.blocks.length
			? systemOf(ed.findBlock(this.project, parts.blocks[0])?.block ?? {})
			: (parts.systems.length ? parentOf(parts.systems[0]) : (this.system ?? ''));
		const inside = parts.systems.reduce(
			(n, p) => n + ed.blocksIn(this.project, p, { deep: true }).length, 0,
		);
		// Only what this diagram draws can be lined up on it -- see
		// `_alignPicked` for what else a selection can be holding.
		const shown = this._nodeMap();
		const drawn = names.filter((n) => shown.has(n)).length;
		return [
			...this._copyItems(names),
			...this._formatItems(names),
			{ separator: true },
			this._alignItem(drawn, (how) => this._alignPicked(names, how)),
			this._moveItem(names, here),
			this._groupItem(names),
			{ separator: true },
			{
				label: 'Delete',
				hint: 'Del',
				danger: true,
				title: inside
					? `A sub-system takes everything inside it: ${inside} more `
						+ `block${inside === 1 ? '' : 's'} would go`
					: '',
				onPick: () => this.deleteSelected(),
			},
		];
	}

	/**
	 * The `Align` item: line a selection up, or spread it out.
	 *
	 * What every drawing program puts under that name, and what a diagram
	 * drawn by hand needs most -- six blocks nudged into place one at a time
	 * are six blocks that are nearly level. The submenu is built once and used
	 * for blocks and for shapes alike, so `run` says what the eight
	 * arrangements are done to.
	 *
	 * @param {number} count how many things would move
	 * @param {(how: string) => void} run
	 */
	_alignItem(count, run) {
		const few = count < 2;
		const line = (label, how, title) => ({ label, title, icon: arrangeIcon(`align-${how}`), onPick: () => run(how) });
		// Three is the first number that can be spread: with two, the ends of
		// the span are all there is, and there is nothing between them to
		// place. Offered and greyed rather than hidden, so the menu says the
		// same thing every time it is opened.
		const spread = (label, how) => ({
			label,
			icon: arrangeIcon(`distribute-${how}`),
			disabled: count < 3,
			title: count < 3
				? 'Three or more are needed: with two there is nothing between them'
				: 'Equal space between them. The outer edges of the selection '
					+ 'stay where they are, and what is between them is spaced out '
					+ 'evenly — so boxes of different sizes end up with equal '
					+ 'gaps rather than equal centres.',
			onPick: () => run(how),
		});
		return {
			label: 'Align',
			disabled: few,
			title: few ? 'Two or more, on this diagram, to line up' : '',
			items: [
				line('Align left', 'left', 'Left edges, on the leftmost'),
				line('Align centre', 'centre', 'Centred across, on the middle of the selection'),
				line('Align right', 'right', 'Right edges, on the rightmost'),
				{ separator: true },
				line('Align top', 'top', 'Top edges, on the topmost'),
				line('Align middle', 'middle', 'Centred down, on the middle of the selection'),
				line('Align bottom', 'bottom', 'Bottom edges, on the bottommost'),
				{ separator: true },
				spread('Distribute horizontally', 'across'),
				spread('Distribute vertically', 'down'),
			],
		};
	}

	/**
	 * Lines up the blocks of a selection that are drawn on this diagram.
	 *
	 * The selection can hold more than the diagram shows: a connection, which
	 * is a line rather than a box; a block in another sub-system, picked in
	 * the tree; one of a kind the view is currently hiding. None of those has
	 * a place on this canvas to be lined up on, so the arrangement is over
	 * what is actually drawn here.
	 */
	_alignPicked(names, how) {
		const here = this._nodeMap();
		const on = names.filter((n) => here.has(n));
		try {
			const moved = ed.alignBlocks(this.project, on, how);
			if (!moved) {
				this.hooks.onStatus?.('Already lined up: nothing moved.', 'info');
				return;
			}
			this._changed({ layoutOnly: true, geometry: true });
		} catch (e) { this.hooks.onStatus?.(e, 'warn'); }
	}

	/** The same, for the drawing layer. */
	_alignShapes(ids, how) {
		try {
			const moved = ed.alignShapes(this.project, ids, how);
			if (!moved) {
				this.hooks.onStatus?.('Already lined up: nothing moved.', 'info');
				return;
			}
			this._changed({ layoutOnly: true, geometry: true });
		} catch (e) { this.hooks.onStatus?.(e, 'warn'); }
	}

	/**
	 * Order, for shapes: the four of a drawing program, each with the picture
	 * of what it does. Every shape is drawn behind every block, so this is the
	 * order among the shapes of a canvas, which is what a box drawn round a
	 * group of blocks and a label on it need.
	 */
	_orderItems(ids) {
		const to = (label, where, title) => ({
			label,
			title,
			icon: arrangeIcon(where),
			onPick: () => {
				ed.orderShapes(this.project, ids, where);
				this._changed({ layoutOnly: true });
			},
		});
		return [
			to('Bring to front', 'front', 'In front of every other shape on this canvas'),
			to('Bring forward', 'forward', 'In front of the next shape over it'),
			to('Send backward', 'backward', 'Behind the next shape under it'),
			to('Send to back', 'back', 'Behind every other shape on this canvas'),
		];
	}

	/**
	 * Flip, for shapes: each a switch, read off the first of them and set on
	 * all, so a mixed selection comes out the same way round.
	 */
	_flipItems(ids) {
		const first = ed.findShape(this.project, ids[0]);
		const sh = first ? ed.readShape(first) : null;
		const set = (patch) => {
			try {
				for (const id of ids) ed.updateShape(this.project, id, patch);
				this._changed({ layoutOnly: true });
			} catch (e) { this.hooks.onStatus?.(e, 'warn'); }
		};
		return [
			{
				label: 'left to right',
				icon: arrangeIcon('flip-across'),
				checked: () => !!sh?.flip_x,
				keepOpen: true,
				onPick: () => set({ flip_x: !sh?.flip_x }),
			},
			{
				label: 'top to bottom',
				icon: arrangeIcon('flip-down'),
				checked: () => !!sh?.flip_y,
				keepOpen: true,
				onPick: () => set({ flip_y: !sh?.flip_y }),
			},
		];
	}

	/**
	 * What the bar's Arrange buttons have to work on: the blocks selected that
	 * this diagram draws (only those can be lined up on it), the shapes
	 * selected, and the groups among the blocks. The two selections never
	 * hold anything at once (see `_selectShape`).
	 */
	arrangeState() {
		// What is drawn here, from the record of it rather than by laying the
		// nodes out again: this is asked at every click.
		const layer = this._drawn?.node;
		const here = layer
			? new Set(layer.items.map((it) => it.el.dataset.name))
			: new Set(this.project ? this._nodeMap().keys() : []);
		const names = [...this.picked];
		return {
			blocks: names.filter((n) => here.has(n)).length,
			picked: names.length,
			groups: names.filter((n) => ed.isGroupId(n)).length,
			shapes: this.pickedShapes.size,
		};
	}

	/**
	 * The menus behind the bar's Arrange buttons -- Align, Order, Group and
	 * Flip, as a drawing program has them -- for what is selected. Each is
	 * the right-click menus' own (`_alignItem`, `_orderItems`, `_groupItem`,
	 * `_flipItems`), so the two cannot come to say different things.
	 */
	_arrangeItems(what) {
		const names = [...this.picked];
		const ids = [...this.pickedShapes];
		if (what === 'align') {
			if (ids.length) return this._alignItem(ids.length, (how) => this._alignShapes(ids, how)).items;
			return this._alignItem(this.arrangeState().blocks, (how) => this._alignPicked(names, how)).items;
		}
		if (what === 'order') return this._orderItems(ids);
		if (what === 'flip') return this._flipItems(ids);
		// Group: a new one of the selection, a group selected taken away, and
		// the rest of `Put in group` -- an existing group, or none.
		const into = this._groupItem(names);
		const groups = names.filter((n) => ed.isGroupId(n));
		return [
			{
				label: 'Group…',
				icon: arrangeIcon('group'),
				disabled: !!into.disabled,
				title: into.disabled ? into.title : `A new group of ${this._what(names)}, named next`,
				onPick: () => this._groupSelection(names),
			},
			{
				label: 'Ungroup',
				icon: arrangeIcon('ungroup'),
				disabled: !groups.length,
				title: groups.length
					? 'Takes the group away. What was in it stays where it is, in the group around it if there is one.'
					: 'Select a group to take it away',
				onPick: () => this._dissolveGroups(groups),
			},
			{ separator: true },
			{ ...into, label: 'Put in group' },
		];
	}

	/**
	 * The `Move into` item.
	 *
	 * Disabled as a whole when every target under it is, with the reason in
	 * its place: a submenu that opens onto nothing but greyed lines makes you
	 * work out why for yourself.
	 */
	_moveItem(names, here, label = 'Move into') {
		// A connection cannot go anywhere on its own, for the reason it cannot
		// be copied on its own: a transfer between two blocks in
		// `NearField` does not belong in `Biosphere`, whatever is done to the
		// arrow -- it belongs where its ends are, and moving those is what
		// moves it. See `canTravel`.
		const can = ed.canTravel(this.project, names);
		const items = can ? this._moveTargets(names, here) : [];
		const nowhere = !items.length || items.every((i) => i.separator || i.disabled);
		return {
			label,
			items,
			disabled: nowhere,
			title: !can
				? 'A connection goes where the block it starts from goes. Move that '
					+ 'and it follows; there is nowhere it can go without it.'
				: nowhere
					? `Already in ${here || 'the top level'}; every other sub-system is `
						+ 'in the selection or inside it'
					: '',
		};
	}

	/**
	 * Where a selection can be moved to.
	 *
	 * Every sub-system except the ones it cannot go into: the sub-systems
	 * being moved and anything inside them, since nothing can end up inside
	 * itself. The one they are already in is offered but marked, so the list
	 * says where they are rather than hiding it.
	 */
	_moveTargets(names, here) {
		const parts = ed.selectionParts(this.project, names);
		const barred = (path) => parts.systems.some((p) => isWithin(path, p));
		const targets = ed.systems(this.project).filter((p) => p !== here && !barred(p));
		return [
			{
				// The way a flat model gets organised: there is nowhere to
				// move a block to until something makes the first place.
				label: 'a new sub-system…',
				disabled: !parts.blocks.length,
				title: parts.blocks.length
					? `Makes a sub-system in ${here || 'the top level'} and puts `
						+ `${this._what(parts.blocks)} in it`
					: 'A sub-system is made around blocks; move one into an '
						+ 'existing sub-system instead',
				onPick: () => this._moveIntoNewSystem(parts.blocks),
			},
			{ separator: true },
			{
				label: 'the top level',
				disabled: !here,
				onPick: () => this._moveInto(names, ''),
			},
			...targets.map((path) => ({
				label: path,
				onPick: () => this._moveInto(names, path),
			})),
		];
	}

	/**
	 * What one end of a connection can be at, as a menu's items: the blocks
	 * that hold an inventory, each kind under its name where the model has
	 * several, and then outside the model. Which of them can be there is
	 * `endChoices`, as for a line drawn on the canvas.
	 *
	 * A kind that never can is its name and why, once, rather than a row for
	 * each of its blocks. A block that cannot is there, and says why: it is at
	 * the other end, or its one release is drawn somewhere already.
	 *
	 * @param {'from'|'to'} end
	 * @param {string|null} other  what is at the other end, null for outside
	 * @param {object} how
	 * @param {string|null} [how.current]  what the end is at now; left out for a
	 *   connection that is not made yet
	 * @param {string} [how.moving]  the connection, in a menu about it; left out
	 *   in the menu of the block at the other end, which is then not in the list
	 * @param {boolean} [how.outside]  whether the end can be outside the model
	 * @param {(name: string) => object} [how.say]  what more a block's item says
	 * @param {(name: string|null) => void} how.pick
	 */
	_endItems(end, other, { current, moving = null, outside = true, say = null, pick }) {
		const choices = ed.endChoices(this.project, end, other, { moving })
			.map((c) => ({ ...c, blocks: c.blocks.filter((b) => moving || !b.near) }))
			.filter((c) => c.blocks.length);
		const items = choices.flatMap(({ kind, why, blocks }) => [
			...(why || choices.length > 1 ? [{ heading: ed.KIND_LABEL[kind], note: why }] : []),
			...(why ? [] : blocks).map(({ name, near, taken }) => ({
				label: name,
				hint: name === current ? 'current' : near ? 'the other end' : '',
				note: taken ? `Its release goes to ${taken.to ?? 'outside the model'} already, as ${taken.name}.` : '',
				disabled: name === current || near || !!taken,
				...say?.(name),
				onPick: () => pick(name),
			})),
		]);
		if (!outside) return items;
		if (items.length) items.push({ separator: true });
		items.push({
			label: 'outside the model',
			hint: current === null ? 'current' : other == null ? 'the other end' : '',
			disabled: current === null || other == null,
			onPick: () => pick(null),
		});
		return items;
	}

	/**
	 * The menu for empty canvas: adding blocks, what the diagram shows, and
	 * the view actions. This is the Build toolbar, moved to where it is used.
	 *
	 * @param at model-space point of the right-click -- where new blocks land
	 */
	/**
	 * What can be done to the shapes that are selected.
	 *
	 * Everything a shape has is here, because a shape has nowhere else: it is
	 * not a block, so it has no row in the tree and nothing in the inspector,
	 * and a panel of its own for eight properties would be a panel in the way
	 * of the diagram the rest of the time.
	 */
	_shapeMenu(ids) {
		const first = ed.findShape(this.project, ids[0]);
		const sh = first ? ed.readShape(first) : null;
		const many = ids.length > 1;
		const set = (patch) => {
			try {
				for (const id of ids) ed.updateShape(this.project, id, patch);
				this._changed({ layoutOnly: true });
			} catch (e) { this.hooks.onStatus?.(e, 'warn'); }
		};
		// A swatch beside the name: ten colours are quicker to tell apart by
		// eye than by word, and the words are only there for the ones who
		// cannot see the difference.
		const colours = (key) => [
			{
				label: 'none',
				hint: key === 'fill' ? 'see through' : 'no outline',
				checked: () => sh?.[key] === ed.NO_COLOR,
				keepOpen: true,
				onPick: () => set({ [key]: ed.NO_COLOR }),
			},
			{ separator: true },
			...ed.SHAPE_COLORS.map((name) => ({
				label: name,
				swatch: `var(--shape-${name})`,
				checked: () => sh?.[key] === name,
				keepOpen: true,
				onPick: () => set({ [key]: name }),
			})),
		];

		return [
			{
				label: 'Fill',
				hint: many ? '' : sh?.fill ?? '',
				items: colours('fill'),
			},
			{
				label: 'Line',
				hint: many ? '' : sh?.line ?? '',
				items: colours('line'),
			},
			{
				label: 'Line style',
				items: [
					...ed.SHAPE_DASHES.map((dash) => ({
						label: dash,
						checked: () => sh?.dash === dash,
						keepOpen: true,
						onPick: () => set({ dash }),
					})),
					{ separator: true },
					...ed.SHAPE_WIDTHS.map((width) => ({
						label: `${width} px`,
						checked: () => sh?.line_width === width,
						keepOpen: true,
						onPick: () => set({ line_width: width }),
					})),
				],
			},
			{ separator: true },
			{
				label: 'Settings…',
				hint: 'dbl',
				onPick: () => this.openShapeSettings(ids[0]),
			},
			{ separator: true },
			{
				label: sh?.text ? 'Change the label…' : 'Add a label…',
				title: 'A word or two on the shape itself — what this group is, '
					+ 'what the arrow means',
				onPick: () => this._labelShape(ids, sh),
			},
			...(sh?.text || many ? [{
				label: 'Label size',
				items: ed.SHAPE_TEXT_SIZES.map((size) => ({
					label: `${size} px`,
					checked: () => sh?.text_size === size,
					keepOpen: true,
					onPick: () => set({ text_size: size }),
				})),
			}, {
				// How it is written, all in one submenu: the hand, the weight
				// and where it is ranged. A note starts out in the scribble --
				// see FIGURE_DEFAULTS in ../domain/edit.js -- and every other
				// shape in the diagram's own face, which is what a label on an
				// arrow should look like.
				label: 'Label style',
				items: [
					...ed.SHAPE_TEXT_FONTS.map((font) => ({
						label: {
							sans: 'the diagram\u2019s face',
							scribble: 'a scribble',
							serif: 'serif',
							mono: 'monospaced',
						}[font] ?? font,
						checked: () => (sh?.text_font ?? 'sans') === font,
						keepOpen: true,
						onPick: () => set({ text_font: font }),
					})),
					{ separator: true },
					{
						label: 'bold',
						checked: () => !!sh?.text_bold,
						keepOpen: true,
						onPick: () => set({ text_bold: !sh?.text_bold }),
					},
					{
						label: 'italic',
						checked: () => !!sh?.text_italic,
						keepOpen: true,
						onPick: () => set({ text_italic: !sh?.text_italic }),
					},
					{ separator: true },
					...ed.SHAPE_TEXT_ALIGNS.map((align) => ({
						label: { left: 'ranged left', center: 'centred', right: 'ranged right' }[align],
						checked: () => (sh?.text_align ?? 'center') === align,
						keepOpen: true,
						onPick: () => set({ text_align: align }),
					})),
				],
			}] : []),
			{ label: 'Flip', items: this._flipItems(ids) },
			this._alignItem(ids.length, (how) => this._alignShapes(ids, how)),
			{
				label: 'Order',
				title: ORDER_TITLE,
				items: this._orderItems(ids),
			},
			{ separator: true },
			{
				label: 'Duplicate',
				onPick: () => {
					const made = ed.duplicateShapes(this.project, ids);
					this.pickedShapes = new Set(made.map((x) => x.id));
					this._changed({ layoutOnly: true });
				},
			},
			{
				label: 'Delete',
				hint: 'Del',
				danger: true,
				onPick: () => this.deleteShapes(ids),
			},
		];
	}

	/**
	 * Asks for a shape's label.
	 *
	 * In as many lines as somebody wants to write, because a sticky note is
	 * written in lines: they are kept as they were typed, and the words
	 * between them are wrapped to the page.
	 */
	_labelShape(ids, sh) {
		this.hooks.onAskLabel?.(sh?.text ?? '', (text) => {
			for (const id of ids) ed.updateShape(this.project, id, { text });
			this._changed({ layoutOnly: true });
		});
	}

	/** Puts a shape on the canvas, in the sub-system being shown. */
	_addShapeAt(figure, at) {
		try {
			const shape = ed.addShape(this.project, figure, {
				system: this.system ?? '',
				at,
				size: figureSize(figure),
			});
			this.pickedShapes = new Set([shape.id]);
			this.picked.clear();
			this.selection = null;
			this.hooks.onSelect?.(null);
			this._changed({ layoutOnly: true });
			this.hooks.onStatus?.(
				'Added a shape. Drag it to move it, its grips to resize it, '
				+ `and ${menuPressed()} it for its colours and label.`, 'info',
			);
		} catch (e) { this.hooks.onStatus?.(e, 'warn'); }
	}

	/**
	 * A setting of the view as a menu item: ticked in place, and the menu kept
	 * open, since you rarely change only one.
	 */
	_viewToggle(key, label, title = null) {
		return {
			label,
			title,
			checked: () => !!ed.view(this.project)[key],
			keepOpen: true,
			onPick: () => this.setViewOption({ [key]: !ed.view(this.project)[key] }),
		};
	}

	/** What a source term drawn on this canvas can flow into. */
	_inflowTargets() {
		const here = this.system ?? '';
		// Only the compartments of this sub-system can take a source term
		// drawn here.
		// ...and a far-field path is somewhere a source term can be delivered
		// too: it lands in the first cell of the fracture.
		// ...but not waste packages: a source term goes into a compartment or a
		// path, and the packages already are one.
		return [
			...(this.project.compartments ?? []),
			...(this.project.farfields ?? []),
		].filter((c) => systemOf(c) === here);
	}

	/** The menus' *Inflow*: a source term into one of them. */
	_inflowItems() {
		return this._inflowTargets().map((c) => ({
			label: `into ${c.name}`,
			onPick: () => this._addSourceTo(qualifiedName(c)),
		}));
	}

	/**
	 * Everything else a model is made of, landing at `at`: the canvas menu's
	 * *Other blocks*, and the bar's *More*.
	 */
	_otherBlockItems(at) {
		const inTransport = ed.isTransport(this.project, this.system ?? '');
		// Those that a block made here can read: one of the top level cannot
		// be, from inside a sub-system with a block of the same name.
		const here = (names) => ed.readFrom(this.project, names, this.system ?? '');
		// A block with no dimension has no index to reduce over.
		const reducible = here(ed.reducibleBlocks(this.project, { indexed: true }));
		const aggregable = here(ed.reducibleBlocks(this.project));
		// Anything with a value of its own can be watched, and only a trigger
		// can drive a snapshot.
		const watchable = here(ed.watchableBlocks(this.project));
		const events = here(ed.discreteEvents(this.project));
		// A path is one path per nuclide by construction, so it cannot exist
		// in a model with no radionuclides.
		const hasNuclides = !!ed.nuclideList(this.project);
		return [
			{
				label: 'Lookup table',
				title: 'A value that follows a series of points as time passes',
				onPick: () => this._addNodeAt('lookup', at),
			},
			{
				// Created with one parameter and an empty body: a body
				// this could invent would be a guess, and the problem
				// strip asks for the real one by name.
				label: 'Function',
				title: 'Arithmetic written once and called from any equation, '
					+ 'as Func(x)',
				onPick: () => this._addNodeAt('function', at),
			},
			{
				label: '1-D transport',
				title: inTransport
					? 'A transport holds no sub-system, and a transport is one'
					: 'A chain of N identical compartments drawn as two, Begin and End: '
						+ 'transport through a soil column or a sediment, discretised without '
						+ 'drawing every slice. Comes with Begin, End, N and an element counter.',
				disabled: inTransport,
				onPick: () => this._addTransportHere(at),
			},
			{
				// A path needs no radionuclides: indexed by nothing it
				// carries one quantity that does not decay, and its
				// dimension box can make it a path per species.
				label: 'Far-field pathway',
				title: 'FARFCOMP: transport along a fracture in rock, with diffusion '
					+ 'into the rock matrix. A source term goes into it and the '
					+ 'release comes out the other side.'
					+ (hasNuclides ? '' : ' With no radionuclides in the model it carries '
						+ 'one quantity that does not decay, until it is indexed by a list.'),
				onPick: () => this._addNodeAt('farfield', at),
			},
			{
				label: 'Event',
				title: 'Something that happens to the model at an instant — at a time, at '
					+ 'random at a rate, or when a trigger fires: a share of some packages fail, a '
					+ 'share of a compartment moves elsewhere. A deterministic run takes a random '
					+ 'event’s expected-value form; a probabilistic realisation draws the occurrences.',
				onPick: () => this._addNodeAt('event', at),
			},
			{
				label: 'Waste packages',
				title: 'The source term with its barriers: an inventory inside packages '
					+ 'that fail over time, a waste form that degrades, and a release '
					+ 'drawn out of the block into the near field.',
				onPick: () => this._addNodeAt('waste_package', at),
			},
			{
				// A reduction with nothing to reduce is not a model, so
				// one is created already pointed at something and the
				// inspector changes it -- the same bargain as a new
				// compartment, which starts at zero.
				label: 'Reduce over an index',
				title: reducible.length
					? 'Sums, averages or takes the extreme of one block '
						+ `along one of its index lists — starts on ${reducible[0]}`
					: 'Needs a block with at least one index list',
				disabled: !reducible.length,
				onPick: () => this._addReductionAt('index_reduction', at, reducible),
			},
			{
				label: 'Combine blocks',
				title: aggregable.length
					? 'Combines several blocks, index by index — starts on '
						+ `${aggregable[0]}`
					: 'Needs a block to combine',
				disabled: !aggregable.length,
				onPick: () => this._addReductionAt('block_reduction', at, aggregable),
			},
			{
				// The blocks that depend on what has already happened.
				// Each is created watching something, for the same
				// reason a reduction is created pointed at something: a
				// block with nothing to watch is not yet a model.
				label: 'Recorder',
				title: watchable.length
					? `What a block has been, not only what it is — starts on ${watchable[0]}`
					: 'Needs a block to watch',
				disabled: !watchable.length,
				items: [
					{
						label: 'Min/max',
						title: 'The largest or smallest value its target has taken',
						onPick: () => this._addRecorderAt('min_max', at, watchable),
					},
					{
						label: 'Running mean',
						title: 'The mean of its target over the time it has been recording',
						onPick: () => this._addRecorderAt('running_mean', at, watchable),
					},
					{
						label: 'Snapshot',
						title: events.length
							? 'Its target as it was when a trigger last fired'
							: 'Needs a trigger to take the snapshot',
						disabled: !events.length,
						onPick: () => this._addRecorderAt('snapshot', at, watchable, events[0]),
					},
					{
						label: 'Delay',
						title: 'Its target as it was a given time ago',
						onPick: () => this._addRecorderAt('delay', at, watchable),
					},
					{ separator: true },
					{
						label: 'Trigger',
						title: 'The instant one expression crosses another. The solver '
							+ 'stops there, so whatever it drives happens when it happens — '
							+ 'a snapshot taken, a recording started or stopped. It moves no mass '
							+ 'itself; an Event does that.',
						onPick: () => this._addRecorderAt('trigger', at, watchable),
					},
				],
			},
		];
	}

	/** What the diagram draws: the menus' *Show*. */
	_showItems() {
		const v = ed.view(this.project);
		const toggle = (key, label, title) => this._viewToggle(key, label, title);
		// Three groups, in the order a reader narrows down: which
		// blocks are drawn, then what is drawn *between* them, then
		// the one thing here that is not on the diagram at all.
		return [
			toggle('show_expressions', 'expressions'),
			toggle('show_parameters', 'parameters'),
			toggle('show_lookups', 'lookup tables'),
			toggle('show_reductions', 'index operations & aggregates'),
			toggle('show_functions', 'functions'),
			toggle('show_recorders', 'recorders & events'),
			toggle('show_sources', 'inflow icons'),
			toggle('show_sinks', 'outflow icons'),
			{ separator: true },
			// What runs between the blocks. The first is not a switch
			// but it is the same question -- what a transfer shows on
			// the diagram -- so it belongs beside the other one rather
			// than in a group of its own.
			{
				label: 'Transfer labels',
				hint: v.connection_label,
				items: ed.CONNECTION_LABELS.map((mode) => ({
					label: mode,
					checked: () => ed.view(this.project).connection_label === mode,
					keepOpen: true,
					onPick: () => this.setViewOption({ connection_label: mode }),
				})),
			},
			// The arrows from what a block reads: none, all of them,
			// or those of the blocks selected, which is the set a
			// model of any size can be read in.
			{
				label: 'Influences',
				hint: ed.influenceMode(this.project),
				items: ed.INFLUENCE_MODES.map((mode) => ({
					label: mode,
					title: {
						none: 'No influence arrows',
						all: 'An arrow from every block a definition reads, to the block that reads it',
						selected: 'Only the arrows into and out of the blocks selected — select one, or several',
					}[mode],
					checked: () => ed.influenceMode(this.project) === mode,
					keepOpen: true,
					onPick: () => this.setShowInfluences(mode),
				})),
			},
			{ separator: true },
			// Not the model's but its run's: what each block holds and
			// each line carries at a time of the run on show. The page's
			// switch, the same one for the transfer grid.
			{
				label: 'the run, on the diagram',
				title: 'Each block coloured by what it holds and each line weighed by what it carries, '
					+ 'at a time of the last run',
				checked: () => !!this._held,
				onPick: () => this.hooks.holdings?.onToggle?.(),
			},
			{ separator: true },
			// Not a kind of block, and not the amber marks either --
			// those stay whatever this says. It is the list under the
			// tabs, here because this is where the other "show me /
			// do not show me" switches are. The ⚠ button in the
			// header is the other way to it.
			toggle('show_warning_list', 'the warning list'),
		];
	}

	/** The diagram as a picture: the menus' *Save as picture*. */
	_pictureItems() {
		return Object.entries(PICTURE_KINDS).map(([kind, spec]) => ({
			label: spec.label,
			title: kind === 'svg'
				? 'Lines and text rather than pixels: it scales to any size '
					+ 'and can be edited in a drawing program.'
				: kind === 'jpeg'
					? 'Photographic compression, so the lines soften a little; '
						+ 'PNG is the better choice for a diagram.'
					: 'Pixels, at twice the size on screen so it stays sharp '
						+ 'in print.',
			onPick: () => this.savePicture(kind),
		}));
	}

	/** The diagram on the clipboard, as the same picture. */
	_copyPictureItem() {
		return copyItem((kind) => this.savePicture(kind));
	}

	/** What is about the canvas rather than the model: the menus' *Canvas*. */
	_canvasItems() {
		const toggle = (key, label, title) => this._viewToggle(key, label, title);
		// The settings that decide what it looks like, what it says and how a
		// drag behaves on it, then four things it already does by wheel and
		// drag. None of them is part of the model, which is why they are not
		// under *Show* with the blocks.
		return [
			toggle('show_grid', 'Show grid',
				'The lattice behind the diagram, at whatever spacing the zoom '
				+ 'can show. It is drawn or not drawn; whether a drag lands on '
				+ 'it is the setting below.'),
			{
				label: 'Snap to the grid',
				checked: () => !!ed.view(this.project).snap_to_grid,
				keepOpen: true,
				title: 'Whether a block lands on the grid when it is moved '
					+ 'or resized — and a bend or a loose end when it is '
					+ 'dragged. Hold Alt during a drag to do the opposite '
					+ 'of whatever this says, for one placement without '
					+ 'changing the setting.',
				onPick: () => this.setViewOption({
					snap_to_grid: !ed.view(this.project).snap_to_grid,
				}),
			},
			toggle('show_help', 'Show help',
				'The line under the diagram saying what the pointer can do '
				+ 'here. It costs the diagram the room, so it is worth turning '
				+ 'off once the gestures are familiar.'),
			toggle('show_tooltips', 'Show tooltips',
				'What a block, a connection’s marks or an influence arrow '
				+ 'says about itself when the pointer rests on it. The handles '
				+ 'say what dragging them does either way, and a problem '
				+ 'always gives its reason.'),
			// Not the model's, and so not saved with it: whether the bar is
			// up is this browser's, like the theme. See ./canvasbar.js.
			{
				label: 'Show toolbar',
				checked: () => !!this.bar?.shown,
				keepOpen: true,
				title: 'The bar along the top of the diagram, with what is reached for '
					+ 'most here: blocks to add, what is drawn, the zoom. Kept in this '
					+ 'browser rather than in the model.',
				onPick: () => this.bar?.setShown(!this.bar.shown),
			},
			// The same: the map is this browser's, not the model's.
			{
				label: 'Show map',
				checked: () => !!this.map?.shown,
				keepOpen: true,
				title: 'The map in the bottom-right corner: the whole of this diagram, with the part '
					+ 'in view marked. It is there while some of the diagram is out of view; press or '
					+ 'drag on it to move the view. Kept in this browser rather than in the model.',
				onPick: () => this.map?.setShown(!this.map.shown),
			},
			{ separator: true },
			{ label: 'Auto-layout', onPick: () => this.relayout() },
			{ label: 'Fit to view', onPick: () => this.fit() },
			{ label: 'Zoom in', hint: 'scroll', onPick: () => this.zoomBy(1.25) },
			{ label: 'Zoom out', hint: 'scroll', onPick: () => this.zoomBy(0.8) },
		];
	}

	/**
	 * Inside a transport, the one block that belongs to a transport and
	 * nowhere else: an operation over the chain, landing at `at`. It is also
	 * on the transport's own menu from outside. Anywhere else, nothing.
	 */
	_transportOperationItems(at) {
		const here = this.system ?? '';
		if (!ed.isTransport(this.project, here)) return [];
		return [{
			label: 'Transport operation',
			title: 'The sum or the mean of the chain’s compartments — all of them, '
				+ 'or a stretch a caller asks for.',
			onPick: () => this._addOperationTo(here, at),
		}];
	}

	/**
	 * The shape picker, and the shape picked drawn where `spot` says: a point
	 * from the canvas menu, which knows where it was opened, or, from the bar,
	 * a place worked out from the shape's size.
	 */
	async _pickShape(spot) {
		const { openShapePicker } = await import('./shapepicker.js');
		openShapePicker({
			onPick: (figure) => this._addShapeAt(figure,
				typeof spot === 'function' ? spot(figureSize(figure)) : spot),
		});
	}

	_canvasMenu(at) {
		const here = this.system ?? '';
		const inTransport = ed.isTransport(this.project, here);
		const comps = this._inflowTargets();
		const paths = ed.systems(this.project);

		// Arranged as a list of what this menu is for, in the order somebody
		// reaches for them: make something, move something, go somewhere, then
		// the settings that are about the canvas rather than about the model.
		//
		// The first group carries a heading rather than repeating the verb.
		// Every item in it used to say it -- `Add compartment here`, `Add
		// source term`, `New sub-system here` -- which is the same word six
		// times down a menu, and `here` said on some of them and not others
		// even though it is true of all of them.
		const picked = [...this.picked];
		return [
			{ heading: 'Add here' },
			{
				label: 'Compartment',
				title: 'A box that holds an inventory over time',
				onPick: () => this._addNodeAt('compartment', at),
			},
			{
				label: 'Expression',
				title: 'A quantity worked out from the others at each step',
				onPick: () => this._addNodeAt('expression', at),
			},
			{
				label: 'Parameter',
				title: 'A constant',
				onPick: () => this._addNodeAt('parameter', at),
			},
			{
				label: 'Inflow',
				disabled: !comps.length,
				title: comps.length
					? 'An input from outside the model, into a compartment or a '
						+ 'far-field path'
					: 'A source needs a compartment to flow into',
				items: this._inflowItems(),
			},
			{
				// Everything else a model is made of. Grouped because the list
				// grew past what a context menu can show without a scrollbar,
				// and a menu you have to scroll is a menu whose last item you
				// will not find. Compartments, expressions, parameters and
				// source terms stay outside it: they are what you reach for.
				label: 'Other blocks',
				items: this._otherBlockItems(at),
			},
			// A transport holds the compartments of its chain and nothing else
			// -- the rule for what may be moved where refuses a sub-system in one -- so
			// this is not offered inside one, and the reason is said.
			{
				label: 'Sub-system',
				title: inTransport
					? 'A transport is a chain of compartments and holds no sub-system of its own'
					: 'A named place to put blocks, with its own namespace',
				disabled: inTransport,
				onPick: () => this._addSystemHere(at),
			},
			...this._transportOperationItems(at),
			{
				label: 'Group',
				title: 'A named area to sort this sub-system’s blocks into. A block in a group '
					+ 'keeps its name; drag blocks in and out of it.',
				onPick: () => this._addGroupHere(at),
			},

			{ separator: true },
			// What is on the clipboard and what goes onto it.
			//
			// Cut and Copy act on the selection, which a right-click on empty
			// canvas does not clear -- so they are about whatever is still
			// ringed on the diagram. With nothing ringed they are not there at
			// all rather than there and grey: this is the menu for a patch of
			// empty canvas, and an item about a selection that does not exist
			// has nothing to say to somebody who has not made one. A block's
			// own menu always has a subject, so it always offers the pair.
			...(picked.length ? this._copyItems(picked) : []),
			this._pasteItem(here, at),
			// Beside Paste because it is the same idea reached a different
			// way: blocks from somewhere else, landing here.
			{
				label: 'Import…',
				title: 'Bring blocks out of another model file into this one',
				disabled: !this.hooks.onImport,
				onPick: () => this.hooks.onImport?.(),
			},

			// Where to go, when there is anywhere: a model with no sub-system
			// has neither of these, and a separator with nothing between it
			// and the next one is a rule drawn under nothing.
			...(here || paths.length ? [{ separator: true }] : []),
			...(here ? [{
				label: `Leave ${baseName(here)}`,
				hint: 'up',
				onPick: () => this.setSystem(parentOf(here)),
			}] : []),
			...(paths.length ? [{
				label: 'Go to',
				items: [
					{
						label: 'the whole model',
						hint: here ? '' : 'here',
						disabled: !here,
						onPick: () => this.setSystem(''),
					},
					...paths.map((path) => ({
						label: path,
						hint: path === here ? 'here' : '',
						disabled: path === here,
						onPick: () => this.setSystem(path),
					})),
				],
			}] : []),

			{ separator: true },
			{ label: 'Show', items: this._showItems() },
			{
				// Down here with the rest of what is about the canvas rather
				// than about the model: a shape is drawn on it, a picture is
				// taken of it, and the settings below decide how it behaves.
				// It goes where it was asked for, which is what this menu
				// knows; the bar's button puts it in the middle of the view.
				label: 'Add shape…',
				title: 'A box to group things in, an arrow to point with, or a '
					+ 'picture of what the model is about — drawn behind the '
					+ 'blocks, saved with the model, and read by nothing in it',
				onPick: () => this._pickShape(at),
			},
			{
				label: 'Save as picture',
				title: 'The whole diagram of this sub-system, at 1:1 — not the part '
					+ 'in view, and without the selection rings and handles, which '
					+ 'are about the editor rather than the model.',
				items: this._pictureItems(),
			},
			this._copyPictureItem(),
			{ label: 'Canvas', items: this._canvasItems() },
		];
	}

	/** A new node, at the point the menu was opened from. */
	/**
	 * Adds a block where the menu was opened -- and in the sub-system being
	 * shown, since that is what "here" means. Everything downstream addresses
	 * it by its qualified name.
	 */
	_addNodeAt(kind, at) {
		try {
			const system = this.system ?? '';
			const make = {
				compartment: () => ed.addCompartment(this.project, { at, system }),
				expression: () => ed.addExpression(this.project, { system }),
				parameter: () => ed.addParameter(this.project, { system }),
				lookup: () => ed.addLookup(this.project, { system }),
				function: () => ed.addFunction(this.project, { system }),
				farfield: () => ed.addFarfield(this.project, { at, system }),
				waste_package: () => ed.addWastePackage(this.project, { at, system }),
				event: () => ed.addDisruption(this.project, { at, system }),
			}[kind];
			const block = make();
			const name = qualifiedName(block);
			// addCompartment takes a position; the others do not, so place
			// them here rather than letting the auto-placer guess.
			ed.setPosition(this.project, name, at);
			// Made inside a group's area, it is in the group.
			this._fileAt([name], at);
			this._select(name);
			this._changed();
			this.hooks.onSelect?.({ kind, name });
			// A kind that is switched off in `Show` has just been added and is
			// nowhere to be seen: it is in the model, in the tree and in the
			// rail, and the canvas is the one place it is not. Said, with the
			// switch named -- clicking Add and getting nothing reads as a
			// click that did not take.
			this.sayIfNotDrawn(name);
		} catch (e) {
			this.hooks.onStatus?.(e, 'warn');
		}
	}

	/**
	 * Adds a reduction already pointed at something, so the model stays valid
	 * the moment it exists. Which block that is matters less than that there
	 * is one: the inspector's "Reduce" list changes it, and re-derives the
	 * dimensions with it.
	 */
	_addReductionAt(kind, at, candidates) {
		try {
			const system = this.system ?? '';
			const first = candidates[0];
			const block = kind === 'index_reduction'
				? ed.addIndexOperation(this.project, { target: first, system })
				: ed.addAggregate(this.project, { targets: [first], system });
			const name = qualifiedName(block);
			ed.setPosition(this.project, name, at);
			this._select(name);
			this._changed();
			this.hooks.onSelect?.({ kind, name });
		} catch (e) {
			this.hooks.onStatus?.(e, 'warn');
		}
	}

	/**
	 * Adds a block that remembers, already watching something -- the same
	 * bargain as a new reduction. It takes its target's dimensions with it, so
	 * a peak of a per-nuclide dose is per nuclide without being asked.
	 */
	_addRecorderAt(kind, at, candidates, trigger = null) {
		try {
			const system = this.system ?? '';
			const first = candidates[0];
			const block = ed.addRecorder(this.project, kind, {
				system,
				...(kind === 'trigger'
					? { first, second: '0' }
					: { target: first }),
				...(trigger ? { trigger } : {}),
			});
			const name = qualifiedName(block);
			ed.setPosition(this.project, name, at);
			this._select(name);
			this._changed();
			this.hooks.onSelect?.({ kind, name });
		} catch (e) {
			this.hooks.onStatus?.(e, 'warn');
		}
	}

	_menuFor(block, kind, { elsewhere = false, adds = [] } = {}) {
		const name = kind === 'system' ? block.path : qualifiedName(block);
		const del = {
			label: 'Delete',
			hint: 'Del',
			danger: true,
			onPick: () => { this._select(name); this.deleteSelected(); },
		};
		// What the view this menu was opened from makes from the block, as a
		// group of its own -- see `menuAbout`. A compartment has the group
		// already and takes them into it.
		const added = adds.length ? [{ heading: 'Add' }, ...adds] : [];
		// Showing a sub-system on the canvas, from wherever the menu was
		// opened. These menus open from the tree, the Information view and
		// the matrix as well, beside a tab that may not be the diagram, and a
		// sub-system opened on a canvas nobody can see is a click that did
		// nothing. A frame after the tab is in front, as `Centre on the
		// canvas` does it, so the fit measures the canvas on screen.
		const show = (path) => {
			this.hooks.onShowDiagram?.();
			requestAnimationFrame(() => this.setSystem(path));
		};

		// A sub-system node stands for everything inside it. The top level is
		// one of these too, reached by right-clicking the root row of the
		// block tree -- which used to say the model no longer existed.
		if (kind === 'system') {
			const path = block.path;
			if (!path) {
				return [
					{ label: 'Show the top level', onPick: () => show('') },
					{ separator: true },
					this._pasteItem(''),
				];
			}
			const inside = ed.blocksIn(this.project, path, { deep: true }).length;
			const transport = ed.isTransport(this.project, path);
			const on = ed.isSystemEnabled(this.project, path);
			// Off because of a sub-system further out: the switch to find is
			// that one, so this one is not offered as though it would help.
			const byOuter = !on && !ed.disabledSystems(this.project).includes(path);
			return [
				elsewhere
					? { label: 'Open on the diagram', onPick: () => show(path) }
					: { label: 'Open', hint: 'dbl', onPick: () => show(path) },
				...(transport ? [{
					label: 'Add operation over the chain',
					title: 'The sum or the mean of the chain’s compartments — all of '
						+ 'them, or a stretch a caller asks for.',
					onPick: () => this._addOperationTo(path),
				}] : []),
				// A sub-system is a block too, with a block's switch: off, it
				// takes everything in it out of the run, and the blocks keep
				// their own switches for when it comes back.
				{
					label: on ? 'Disable' : 'Enable',
					title: byOuter
						? `${block.name} is off because ${ed.disablingSystem(this.project, { system: path })
							?? 'a sub-system around it'} is; enable that one.`
						: on
							? `Leaves everything in ${block.name} out of the run. The blocks keep `
								+ 'their own settings and switches, and come back with it.'
							: `Puts ${block.name} and everything in it back into the run.`,
					disabled: byOuter,
					onPick: () => this._setSystemEnabled(path, !on),
				},
				...added,
				{ separator: true },
				...this._copyItems([path]),
				this._pasteItem(path),
				// Its look, which is its colour: taken from it, or from a block
				// and put on it, as between blocks.
				...this._formatItems([path]),
				{ separator: true },
				// Moving one is renaming the path its blocks wear, which is
				// why this sits beside Rename rather than being the thing the
				// format cannot say.
				this._moveItem([path], parentOf(path)),
				this._groupItem([path]),
				{
					label: 'Rename…',
					onPick: () => this._renameSystem(path),
				},
				this._colourItem(path),
				// A transport is deleted whole or kept whole: its parts are not
				// blocks that happen to share a sub-system, so there is no
				// dissolving one. See `deleteSystem`.
				...(transport ? [] : [{
					label: 'Dissolve',
					title: 'Removes the sub-system; its blocks move out into this one',
					danger: true,
					onPick: () => this._dissolveSystem(path),
				}]),
				{
					label: 'Delete, and everything in it',
					hint: 'Del',
					title: `The ${inside} block${inside === 1 ? '' : 's'} inside `
						+ `${inside === 1 ? 'goes' : 'go'} too.`
						+ (transport
							? ' A transport is deleted whole: Begin, End, N and the counter are the chain.'
							: ' Dissolve keeps them.'),
					danger: true,
					onPick: () => { this._select(path); this.deleteSelected(); },
				},
			];
		}

		const settings = {
			label: 'Settings…',
			hint: 'dbl',
			title: `Unit, dimensions, per-index values, appearance and comment for ${block.name}`,
			onPick: () => this.hooks.onOpenSettings?.(name),
		};
		// Ecolego's own switch. Off, the block stays -- equations, values,
		// place on the diagram -- and is left out of the run, which is how a
		// model with a broken block in it still runs. A function has none, as in
		// its settings: it can be put back where a file has it off.
		const on = ed.isEnabled(block);
		const toggle = kind === 'function' && on ? [] : [{
			label: on ? 'Disable' : 'Enable',
			title: on
				? 'Leaves it out of the run. It keeps everything it has, and '
					+ 'anything still enabled that reads it will say so.'
				: 'Puts it back into the run.',
			onPick: () => this._setEnabled(name, !on),
		}];
		const here = systemOf(block);
		const moveTo = this._moveItem([name], here);

		// Cut, Copy -- and Paste, into the sub-system this block is in. A block
		// holds nothing, so pointing at one cannot mean "into it"; it means
		// where it lives, which is what somebody pointing at a block in the
		// tree is pointing at. On the diagram that is the canvas being shown,
		// so the item reads the same there as the canvas menu's own.
		//
		// Not on a connection, which is neither a container nor a place: a
		// transfer is the arrow between two blocks, and "paste into the
		// arrow" is not a thing anybody means. Its own Cut and Copy decline for
		// the matching reason -- see `_copyItems`.
		const isLink = kind === 'transfer' || kind === 'inflow';
		const copies = [
			...this._copyItems([name]),
			...(isLink ? [] : [this._pasteItem(systemOf(block))]),
			...this._formatItems([name]),
		];

		if (kind === 'compartment') {
			// Connecting twice is allowed -- two routes between the same
			// places, one per process -- so a target says how many transfers
			// run there already rather than being refused.
			const already = new Map();
			for (const t of this.project.transfers ?? []) {
				if (t.from === name && t.to != null) already.set(t.to, (already.get(t.to) ?? 0) + 1);
			}
			// Named by their paths: the list reaches across sub-systems, where
			// two blocks may be called the same thing.
			const connect = this._endItems('to', name, {
				say: (target) => (already.has(target) ? {
					hint: `${already.get(target)} already`,
					title: `Adds another transfer from ${name} to ${target}; their fluxes add`,
				} : null),
				pick: (target) => this._connectTo(name, target),
			});

			// What can be made from this compartment, under a heading of its
			// own -- the same arrangement as the canvas menu's `Add here`, and
			// for the same reason: the verb said once over the group instead
			// of on each item. Both make something new *attached to this one*,
			// which is what a compartment's menu is for that no other block's
			// is: an inflow into it, and a transfer out of it.
			return [
				settings,
				{ heading: 'Add' },
				{
					label: 'Inflow',
					title: `An inflow into ${name} from outside the model`,
					onPick: () => this._addSourceTo(name),
				},
				{
					// `Transfer to`, not `Connect to`: what it makes is a
					// transfer, which is the word the rest of the editor uses
					// for it -- the tree, the matrix and the problem strip all
					// say transfer, and the menu that creates one said connect.
					label: 'Transfer to',
					items: connect,
				},
				...adds,
				{ separator: true },
				...copies,
				{ separator: true },
				moveTo,
				this._groupItem([name]),
				...toggle,
				del,
			];
		}

		if (kind === 'transfer') {
			// Where the line goes, beside where its ends go. Shown even with
			// nothing to undo, so that a line someone has bent by accident has
			// a visible way back rather than a gesture to remember.
			const view = this._wayView(name);
			const bent = !!ed.getWaypoint(this.project, name, view);
			const straighten = {
				label: 'Straighten',
				disabled: !bent,
				title: bent
					? `Drops the bend and runs ${block.name} straight between its ends`
					: `${block.name} is already straight. Drag the handle at its `
						+ `midpoint to bend it.`,
				onPick: () => {
					ed.setWaypoint(this.project, name, null, view);
					this._changed({ layoutOnly: true, geometry: true });
					this.hooks.onStatus?.(`${name} straightened.`, 'info');
				},
			};

			return [
				settings,
				...added,
				{ separator: true },
				{
					label: 'Starts at',
					items: this._endItems('from', block.to ?? null, {
						current: block.from ?? null, moving: name, pick: (at) => this._moveEnd(name, 'from', at),
					}),
				},
				{
					label: 'Ends at',
					items: this._endItems('to', block.from ?? null, {
						current: block.to ?? null, moving: name, pick: (at) => this._moveEnd(name, 'to', at),
					}),
				},
				// A line's bend, which a view that draws no line has nothing
				// of to straighten.
				...(elsewhere ? [] : [straighten]),
				{ separator: true },
				...copies,
				{ separator: true },
				moveTo,
				this._groupItem([name]),
				...toggle,
				del,
			];
		}

		if (kind === 'inflow') {
			return [
				settings,
				...added,
				{ separator: true },
				{
					label: 'Flows into',
					items: this._endItems('to', null, {
						current: block.to ?? null, moving: name, outside: false, pick: (at) => this._moveEnd(name, 'to', at),
					}),
				},
				{ separator: true },
				...copies,
				{ separator: true },
				moveTo,
				this._groupItem([name]),
				...toggle,
				del,
			];
		}

		if (ed.RELEASING.has(kind)) {
			// It has one release, so where that goes is a choice, as in the
			// panel: with a line drawn already, a pick moves the line.
			const [line] = ed.releaseTransfers(this.project, name);
			return [
				settings,
				// A path takes a source term, as a compartment does. Nothing
				// flows into waste packages.
				...(kind === 'farfield' ? [
					{ heading: 'Add' },
					{ label: 'Inflow', onPick: () => this._addSourceTo(name) },
					...adds,
				] : added),
				{ separator: true },
				{
					label: 'Release to',
					items: this._endItems('to', name, {
						...(line ? { current: line.to ?? null } : {}),
						pick: (to) => (line ? this._moveEnd(qualifiedName(line), 'to', to) : this._connectTo(name, to)),
					}),
				},
				{ separator: true },
				...copies,
				{ separator: true },
				moveTo,
				this._groupItem([name]),
				...toggle,
				del,
			];
		}

		// An expression or a parameter is a value, with nothing to connect.
		//
		// Every one of these menus ends the same way: what to do with the block
		// as it stands -- move it, switch it out of the run, remove it -- after
		// what to make from it and what to put on the clipboard. Disable used
		// to sit second, above everything, which put the least-used item of the
		// menu where the eye lands first.
		return [
			settings,
			...added,
			{ separator: true },
			...copies,
			{ separator: true },
			moveTo,
			this._groupItem([name]),
			...toggle,
			del,
		];
	}

	/** Switches a block into or out of the run. */
	_setEnabled(name, on) {
		try {
			ed.setBlockEnabled(this.project, name, on);
			this._changed();
			this.hooks.onStatus?.(on
				? `${name} is enabled again.`
				: `${name} is disabled: it stays in the model and takes no part in the run.`,
			'info');
		} catch (e) { this.hooks.onStatus?.(e, 'warn'); }
	}

	_setSystemEnabled(path, on) {
		try {
			ed.setSystemEnabled(this.project, path, on);
			const inside = ed.blocksIn(this.project, path, { deep: true }).length;
			this._changed();
			this.hooks.onStatus?.(on
				? `${path} is enabled again, with the ${inside} block${inside === 1 ? '' : 's'} in it.`
				: `${path} is disabled: its ${inside} block${inside === 1 ? '' : 's'} stay${inside === 1 ? 's' : ''} `
					+ `in the model and take${inside === 1 ? 's' : ''} no part in the run.`,
			'info');
		} catch (e) { this.hooks.onStatus?.(e, 'warn'); }
	}

	// --- sub-system actions --------------------------------------------------

	_addSystemHere(at) {
		try {
			const path = ed.addSystem(this.project, { parent: this.system ?? '' });
			if (at) ed.setPosition(this.project, path, at);
			this._fileAt([path], at);
			this._changed();
			this.hooks.onStatus?.(
				`Added ${path}. ${menuPress()} it to open, rename or dissolve it.`, 'info',
			);
		} catch (e) { this.hooks.onStatus?.(e, 'warn'); }
	}

	_addTransportHere(at) {
		try {
			const path = ed.addTransport(this.project, { parent: this.system ?? '', at });
			this._changed();
			this.hooks.onStatus?.(
				`Added transport ${path}: Begin, End, N and the counter i are inside. Draw `
				+ 'the transfers between Begin and End, connect the outside to them, and set N.',
				'info',
			);
		} catch (e) { this.hooks.onStatus?.(e, 'warn'); }
	}

	_addOperationTo(path, at = null) {
		try {
			const block = ed.addTransportOperation(this.project, {
				system: path, at: at ?? ed.freeSpotIn(this.project, path),
			});
			this._changed();
			const name = qualifiedName(block);
			this.hooks.onStatus?.(
				`Added ${name}: the mean over the chain. Its settings choose sum or mean, `
				+ 'and whether it is read by name or called with a position.', 'info',
			);
			this.hooks.onOpenSettings?.(name);
		} catch (e) { this.hooks.onStatus?.(e, 'warn'); }
	}

	/** What is refused is said in the window the name was typed in, here as in the three below. */
	_renameSystem(path) {
		const was = baseName(path);
		this.hooks.onAskName?.({ title: `Rename ${was}`, value: was, ok: 'Rename' }, (next) => {
			if (next === was) return;
			const to = ed.renameSystem(this.project, path, next);
			this._changed();
			if (isWithin(this.system ?? '', path)) this.system = reparentSystem(this.system, path, to);
			this.hooks.onStatus?.(`Renamed to ${to}.`, 'info');
		});
	}

	_dissolveSystem(path) {
		try {
			const inside = ed.blocksIn(this.project, path, { deep: true }).length;
			ed.deleteSystem(this.project, path, { contents: 'move' });
			if (isWithin(this.system ?? '', path)) this.system = parentOf(path);
			this._changed();
			this.hooks.onStatus?.(
				`Dissolved ${baseName(path)}; its ${inside} block${inside === 1 ? '' : 's'} `
				+ `moved out.`, 'info',
			);
		} catch (e) { this.hooks.onStatus?.(e, 'warn'); }
	}

	// --- group actions ------------------------------------------------------
	// A group sorts the blocks of one sub-system and changes none of their
	// names, so nothing here changes a number: every edit is the layout's
	// kind, and leaves the results that are on screen where they are.

	/** The canvas every one of `names` is drawn on, or null when they are on more than one. */
	_canvasOfAll(names, index = ed.groupIndex(this.project)) {
		const canvases = new Set();
		for (const n of names) {
			if (ed.isGroupId(n)) { canvases.add(index.get(n)?.system ?? ed.groupSystem(n)); continue; }
			const found = ed.findBlock(this.project, n);
			if (found) { canvases.add(systemOf(found.block)); continue; }
			if (ed.systems(this.project).includes(n)) canvases.add(parentOf(n));
		}
		return canvases.size === 1 ? [...canvases][0] : null;
	}

	/** Puts things in a group, or with `target` null takes them out of theirs. */
	_regroup(names, target) {
		const what = this._what(names);
		const one = names.length === 1;
		const was = target ? null : this._groupOfName(names[0]);
		try {
			const changed = ed.setGroup(this.project, names, target);
			this._changed({ layoutOnly: true, grid: true });
			if (!changed.length) return;
			this.hooks.onStatus?.(target
				? `${what} ${one ? 'is' : 'are'} now in group ${ed.groupName(target)}.`
				: `${what} ${one ? 'is' : 'are'} out of ${was ? `group ${ed.groupName(was)}` : 'its group'}.`,
			'info');
		} catch (e) {
			this.hooks.onStatus?.(e, 'warn');
			this.render();
		}
	}

	/** Puts what has just been made at `at` into the group whose area that is. */
	_fileAt(names, at) {
		if (!at || !this._frames?.size) return;
		const target = this._groupAt(at);
		if (!target) return;
		try { ed.setGroup(this.project, names, target); } catch { /* left where it was made */ }
	}

	/**
	 * Folds a group up into one node, or opens it out. Folding keeps where its
	 * area was, so the node is drawn there and the area opens there again.
	 */
	_setGroupFolded(id, folded) {
		try {
			// The area as it is drawn, or would be: from the matrix or the
			// tree, the drawing may be owed.
			const f = (this._behind ? this._groupFrames(this._nodeMap()) : this._frames)?.get(id);
			if (folded && f) ed.setGroupBox(this.project, id, { x: f.x, y: f.y });
			ed.setGroupCollapsed(this.project, id, folded);
			this._changed({ layoutOnly: true });
			const count = this._groupCountOf(id);
			this.hooks.onStatus?.(folded
				? `${ed.groupName(id)} is folded up: its ${count} block${count === 1 ? ' is' : 's are'} `
					+ 'drawn as one node. Its button, or a double-click, opens it out.'
				: `${ed.groupName(id)} is open.`, 'info');
		} catch (e) { this.hooks.onStatus?.(e, 'warn'); }
	}

	/** Makes a group of what is selected, asking for its name first. */
	_groupSelection(names) {
		const index = ed.groupIndex(this.project);
		const canvas = this._canvasOfAll(names, index);
		if (canvas == null) {
			this.hooks.onStatus?.('A group holds what is on one canvas, and these are in different '
				+ 'sub-systems.', 'warn');
			return;
		}
		const what = this._what(names);
		this.hooks.onAskName?.({
			title: 'Make a group',
			says: `Of ${what}, ${canvas ? `in ${canvas}` : 'at the top level'}. What is in a group keeps its name.`,
			value: ed.nextGroupName(this.project, canvas),
			ok: 'Make it',
		}, (name) => {
			const id = ed.addGroup(this.project, { name, system: canvas, members: names });
			this._pick([id]);
			this._changed({ layoutOnly: true, grid: true });
			this.hooks.onStatus?.(`Made group ${ed.groupName(id)} of ${what}. `
				+ 'What is in a group keeps its name.', 'info');
		});
	}

	/** A group with nothing in it yet, where the menu was opened. */
	_addGroupHere(at) {
		try {
			const here = this.system ?? '';
			const id = ed.addGroup(this.project, {
				system: here, group: this._groupAt(at) ?? null, at,
			});
			this._pick([id]);
			this._changed({ layoutOnly: true });
			this.hooks.onStatus?.(`Added group ${ed.groupName(id)}. Drag blocks into it, `
				+ `or ${menuPressed()} a block for Put in group.`, 'info');
		} catch (e) { this.hooks.onStatus?.(e, 'warn'); }
	}

	_renameGroup(id) {
		const was = ed.groupName(id);
		this.hooks.onAskName?.({ title: `Rename group ${was}`, value: was, ok: 'Rename' }, (next) => {
			if (next === was) return;
			const to = ed.renameGroup(this.project, id, next);
			this._pick([to]);
			this._changed({ layoutOnly: true, grid: true });
			this.hooks.onStatus?.(`Renamed group ${was} to ${ed.groupName(to)}.`, 'info');
		});
	}

	/** Takes groups away, leaving what they held where they were. */
	_dissolveGroups(ids) {
		const index = ed.groupIndex(this.project);
		const live = ids.filter((id) => index.has(id));
		if (!live.length) return;
		try {
			for (const id of live) ed.dissolveGroup(this.project, id);
			this._select(null);
			this._changed({ layoutOnly: true, grid: true });
			this.hooks.onStatus?.(live.length === 1
				? `Ungrouped ${ed.groupName(live[0])}: what was in it stays where it is.`
				: `Ungrouped ${live.length} groups: what was in them stays where it is.`, 'info');
		} catch (e) { this.hooks.onStatus?.(e, 'warn'); }
	}

	/** Goes on with `then` where the user says so, and at once where there is nobody to ask. */
	_sure(question, then) {
		if (!this.hooks.onAskYes) { then(); return; }
		this.hooks.onAskYes(question).then((yes) => { if (yes) then(); });
	}

	/** Deletes a group and everything in it, asking first. */
	_deleteGroup(id) {
		const count = this._groupCountOf(id);
		if (!count) { this._deleteGroupNow(id); return; }
		this._sure({
			title: `Delete group ${ed.groupName(id)}?`,
			says: `The ${count === 1 ? 'block in it goes' : `${count} blocks in it go`} too. Undo brings all of it back.`,
			ok: 'Delete',
		}, () => this._deleteGroupNow(id));
	}

	_deleteGroupNow(id) {
		try {
			const r = ed.deleteGroup(this.project, id);
			this._select(null);
			this._changed();
			this.hooks.onStatus?.(`Deleted group ${ed.groupName(id)}`
				+ (r.removed.length ? `, with the ${r.removed.length} block${r.removed.length === 1 ? '' : 's'} in it.` : '.'),
			'info');
		} catch (e) { this.hooks.onStatus?.(e, 'warn'); }
	}

	/** Selects what a group holds, opening it out first if it is folded. */
	_selectGroupMembers(id) {
		const index = ed.groupIndex(this.project);
		const deep = ed.groupMembers(this.project, id, index, { deep: true });
		const folded = ed.groupChain(index, id).filter((g) => index.get(g).decl.collapsed === true);
		for (const g of [...folded, ...deep.groups.filter((g) => index.get(g)?.decl.collapsed === true)]) {
			ed.setGroupCollapsed(this.project, g, false);
		}
		if (folded.length || deep.groups.some((g) => index.get(g)?.decl.collapsed === true)) {
			this._changed({ layoutOnly: true });
		}
		this._pick([...deep.blocks, ...deep.systems]);
	}

	/**
	 * The `Put in group` item: a new group made of these, none, or one of the
	 * groups of the canvas they are on -- nested ones under the group they are
	 * in, so the list reads as the groups do.
	 */
	_groupItem(names, label = 'Put in group') {
		const index = ed.groupIndex(this.project);
		const canvas = this._canvasOfAll(names, index);
		if (canvas == null) {
			return {
				label,
				disabled: true,
				title: 'A group holds what is on one canvas, and these are in different sub-systems',
			};
		}
		const current = new Set(names.map((n) => ed.groupOf(this.project, n, index)));
		const only = current.size === 1 ? [...current][0] : undefined;
		const barred = (gid) => names.some((n) => ed.isGroupId(n) && ed.groupWithin(index, gid, n));
		const groups = ed.groupsOn(index, canvas);
		const order = [];
		const walk = (parent, depth) => {
			const kids = groups.filter((g) => g.parent === parent)
				.sort((a, b) => a.name.localeCompare(b.name));
			for (const g of kids) { order.push({ g, depth }); walk(g.id, depth + 1); }
		};
		walk(null, 0);
		return {
			label,
			items: [
				{
					label: 'a new group…',
					title: `Makes a group in ${canvas || 'the top level'} and puts `
						+ `${this._what(names)} in it. Their names stay as they are.`,
					onPick: () => this._groupSelection(names),
				},
				{ separator: true },
				{
					label: 'no group',
					hint: only === null ? 'current' : '',
					disabled: only === null,
					title: 'Out of the group, to the top of the sub-system',
					onPick: () => this._regroup(names, null),
				},
				...order.map(({ g, depth }) => ({
					label: `${' '.repeat(depth)}${g.name}`,
					hint: only === g.id ? 'current' : '',
					disabled: only === g.id || barred(g.id),
					title: barred(g.id) ? 'A group cannot go into itself, or into a group inside it' : '',
					onPick: () => this._regroup(names, g.id),
				})),
			],
		};
	}

	/** The menu of a group: on its band, its folded node, or its row in the tree. */
	_groupMenu(id, { elsewhere = false } = {}) {
		const index = ed.groupIndex(this.project);
		const info = index.get(id);
		const folded = info.decl.collapsed === true;
		const count = this._groupCountOf(id);
		const held = ed.groupMembers(this.project, id, index, { deep: true });
		const show = () => {
			this.hooks.onShowDiagram?.();
			requestAnimationFrame(() => {
				this.setSystem(info.system);
				this.centreOn([id]);
			});
		};
		return [
			...(elsewhere ? [{ label: 'Show on the diagram', onPick: show }] : []),
			{
				label: folded ? 'Open out' : 'Fold up',
				hint: folded ? 'dbl' : '',
				title: folded
					? 'Draws its blocks again, in the area round them'
					: 'Draws the group as one node; lines to what is in it end on that node',
				onPick: () => this._setGroupFolded(id, !folded),
			},
			{
				label: 'Select what is in it',
				disabled: !(held.blocks.length + held.systems.length),
				onPick: () => { if (elsewhere) show(); this._selectGroupMembers(id); },
			},
			// Its look, which is its colour, as a sub-system's is.
			...this._formatItems([id]),
			{ separator: true },
			this._groupItem([id]),
			{ label: 'Rename…', onPick: () => this._renameGroup(id) },
			this._colourItem(id),
			{ separator: true },
			{
				label: 'Ungroup',
				hint: 'Del',
				title: 'Takes the group away. What was in it stays where it is, in the group around it if there is one.',
				onPick: () => this._dissolveGroups([id]),
			},
			{
				label: 'Delete, and everything in it',
				danger: true,
				title: `The ${count} block${count === 1 ? '' : 's'} in it ${count === 1 ? 'goes' : 'go'} too. Ungroup keeps them.`,
				onPick: () => this._deleteGroup(id),
			},
		];
	}

	/**
	 * Makes a sub-system where the block already is, and moves it in.
	 *
	 * The name is asked for first: making the sub-system and then finding
	 * out that nobody wanted it would leave an empty one behind.
	 */
	_moveIntoNewSystem(names) {
		const wanted = Array.isArray(names) ? names : [names];
		const found = ed.findBlock(this.project, wanted[0]);
		if (!found) return;
		const here = systemOf(found.block);
		const what = wanted.length === 1 ? found.block.name : `${wanted.length} blocks`;
		this.hooks.onAskName?.({
			title: 'Move into a new sub-system',
			says: `${what} ${wanted.length === 1 ? 'goes' : 'go'} into it, and it is made ${here ? `in ${here}` : 'at the top level'}.`,
			value: ed.nextSystemName(this.project, here),
			ok: 'Move',
			hint: (name) => (name && (this.project.systems ?? []).some((s) => (s?.name ?? s) === (here ? `${here}.${name}` : name))
				? `There is a ${name} already: ${what} ${wanted.length === 1 ? 'goes' : 'go'} into that one.` : ''),
		}, (name) => {
			const { system, moved, created } = ed.moveIntoNewSystem(this.project, wanted, name);
			const to = [...moved.values()];
			this._pick(to);
			this._changed();
			const subject = to.length === 1 ? baseName(to[0]) : `${to.length} blocks`;
			this.hooks.onStatus?.(created
				? `${subject} ${to.length === 1 ? 'is' : 'are'} now in ${system}. `
					+ 'Double-click it to go in.'
				: `${system} already existed, so ${subject} went into that one.`,
			'info');
		});
	}

	_connectTo(from, to) {
		try {
			const t = ed.addTransfer(this.project, from, to);
			const added = qualifiedName(t);
			this._select(added);
			this._changed();
			this.hooks.onSelect?.({ kind: 'transfer', name: added });
			this.hooks.onStatus?.(
				to ? `Connected ${from} to ${to}.` : `${from} now flows out of the model.`,
				'info',
			);
		} catch (e) {
			this.hooks.onStatus?.(e, 'warn');
		}
	}

	_addSourceTo(name) {
		try {
			// The source lives with the compartment it feeds, not with whatever
			// view happened to be open. `addSource` knows that rule; saying it
			// twice is how the two spellings drift apart.
			const s = ed.addSource(this.project, { to: name });
			const added = qualifiedName(s);
			this._select(added);
			this._changed();
			this.hooks.onSelect?.({ kind: 'inflow', name: added });
			this.hooks.onStatus?.(`Added ${s.name}, flowing into ${name}.`, 'info');
		} catch (e) {
			this.hooks.onStatus?.(e, 'warn');
		}
	}

	_moveEnd(name, end, target) {
		try {
			// Re-attaching the donor moves the transfer into that donor's
			// sub-system, so it may not be called what it was a moment ago.
			const conn = ed.setConnectionEnd(this.project, name, end, target);
			const now = qualifiedName(conn);
			this._select(now);
			this._changed();
			this.hooks.onStatus?.(
				`${now} now ${end === 'from' ? 'starts at' : 'ends at'} `
				+ `${target ?? 'outside the model'}.`
				+ (now === name ? '' : ` It moved with its donor, from ${name}.`),
				'info',
			);
		} catch (e) {
			this.hooks.onStatus?.(e, 'warn');
		}
	}

	/**
	 * Double-click opens the thing under the pointer: a block's settings, or a
	 * sub-system. A resize grip is the exception -- it returns the node to its
	 * default size, because that is undoing the grip's own doing.
	 *
	 * `ev.target` is not to be trusted here. Each of the two clicks began with
	 * a pointerdown that captured the pointer on the SVG root, and while a
	 * capture is in force every event derived from that pointer is retargeted
	 * to the capturing element -- so the double-click arrives with the root as
	 * its target, whatever was under the cursor. That is the same trap
	 * `_nodeAt` exists to avoid, and it is why double-clicking a sub-system did
	 * nothing: the branch that opens one never matched. The point is hit-tested
	 * instead.
	 *
	 * Empty space does nothing. It used to add a compartment, which made
	 * straightening a connection hazardous -- the bend handle is a small
	 * target, and a double-click that missed it left a stray compartment
	 * behind. Adding blocks belongs to the right-click menu, where it says what
	 * it will do before doing it.
	 */
	_onDblClick(ev) {
		if (!this.project) return;

		// The handles are not model nodes, so they are found in the document
		// rather than in the layout -- from the point, again, not the event.
		const there = document.elementFromPoint?.(ev.clientX, ev.clientY) ?? null;
		const under = this._byFinger && there && this.root.contains(there)
			? this._underFinger({ clientX: ev.clientX, clientY: ev.clientY, target: there }) : there;
		const at = (selector) => under?.closest?.(selector)
			?? ev.target?.closest?.(selector)
			?? null;

		// A resize grip returns the node to its default size. Checked first:
		// it sits on the node's own edge, so hit-testing the point would find
		// the node instead.
		const grip = at('[data-grip]');
		if (grip) {
			ed.clearBlockSize(this.project, grip.dataset.gripnode);
			this._changed({ layoutOnly: true, geometry: true });
			return;
		}

		// A connection opens its settings, the same as a box does. It used to
		// straighten instead, which made the gesture mean one thing on a line
		// and another on everything else -- and this menu had claimed `dbl`
		// opened Settings all along. Straightening is on the right-click menu,
		// where it says what it will do and does not compete with the only way
		// into a transfer's rate.
		// A pipe leads somewhere, so double-clicking it goes there -- the
		// sub-system the far block lives in, with that block selected. It is
		// the one mark on the diagram that stands for something you cannot
		// otherwise reach from here.
		const terminal = at('[data-terminal]');
		const goto = terminal?.dataset.goto;
		if (goto) {
			this.setSystem(parentOf(goto));
			this._select(goto);
			this.hooks.onStatus?.(
				`${baseName(goto)}, ${parentOf(goto) ? `in ${parentOf(goto)}` : 'at the top level'}.`,
				'info',
			);
			return;
		}

		const handle = at('[data-waypoint]');
		const edge = at('[data-edge]');
		const name = handle?.dataset.waypoint ?? edge?.dataset.edge
			?? terminal?.dataset.terminal ?? null;
		if (name) {
			if (ed.findBlock(this.project, name)) this.hooks.onOpenSettings?.(name);
			return;
		}

		// A sub-system opens; anything else opens its settings, which is what
		// double-clicking a thing with properties is expected to do.
		const node = this._nodeAt(this._toModel(ev));
		if (node?.kind === 'system') { this.setSystem(node.name); return; }
		// A folded group opens out where it is; it is not a place to go into.
		// Not on its button, whose press has done what it does: a double-click
		// there is one press of it (see `REFOLD_MS`).
		if (node?.kind === 'group') {
			if (!at('[data-groupfold]')) this._setGroupFolded(node.name, false);
			return;
		}
		if (node) { this.hooks.onOpenSettings?.(node.name); return; }
		// A group's band is its name, and a group has nothing else to set.
		const area = at('[data-group]');
		if (area && !at('[data-groupfold]')) { this._renameGroup(area.dataset.group); return; }

		// A shape has properties too, and until now double-clicking one did
		// nothing at all -- its settings were six submenus deep in its
		// right-click menu, one change per opening.
		const decor = at('[data-decor]');
		if (decor?.dataset.decor) this.openShapeSettings(decor.dataset.decor);
	}

	/**
	 * The settings of a shape, or of every shape picked if it is one of them.
	 *
	 * The dialog reads the shape back from the model on every refresh rather
	 * than holding a copy: `updateShape` bounds what it is given, and a field
	 * that went on showing what was typed after the model stored something
	 * else would be describing a shape that does not exist.
	 */
	openShapeSettings(id) {
		const ids = this.pickedShapes?.has?.(id) && this.pickedShapes.size > 1
			? [...this.pickedShapes] : [id];
		this.hooks.onShapeSettings?.({
			ids,
			read: () => {
				const found = ed.findShape(this.project, ids[0]);
				return found ? ed.readShape(found) : null;
			},
			apply: (patch) => {
				try {
					for (const each of ids) ed.updateShape(this.project, each, patch);
					this._changed({ layoutOnly: true });
				} catch (e) { this.hooks.onStatus?.(e, 'warn'); }
			},
		});
	}

	_onKey(ev) {
		// The three clipboard keys, on the canvas only: this listener is on the
		// SVG root, which has to have focus, so ⌘C over a text field is still
		// the browser's own.
		const mod = ev.metaKey || ev.ctrlKey;
		const key = ev.key.toLowerCase();

		// A node carries tabindex, role="button" and an aria-label, and until
		// now nothing behind them: Tab reached it, a screen reader announced a
		// button, and pressing it did nothing at all. Either the claims go or
		// the behaviour arrives, and the behaviour is worth having -- a
		// diagram that cannot be driven without a mouse puts half of what it
		// is for out of reach.
		if (!mod && (ev.key === 'Enter' || ev.key === ' ' || ev.key === 'Spacebar')) {
			const focused = document.activeElement?.closest?.('.gnode');
			const name = focused?.dataset?.name ?? this.selection?.name ?? null;
			if (name) {
				ev.preventDefault();
				// A group has no settings: Enter folds it up or opens it out.
				if (ed.isGroupId(name)) {
					this._setGroupFolded(name, !ed.isGroupCollapsed(this.project, name));
					return;
				}
				this.hooks.onOpenSettings?.(name);
				return;
			}
		}
		// Group and Ungroup, on the keys every drawing program has them on.
		if (mod && key === 'g') {
			ev.preventDefault();
			const names = [...this.picked];
			if (ev.shiftKey) {
				const groups = names.filter((n) => ed.isGroupId(n));
				if (groups.length) this._dissolveGroups(groups);
				return;
			}
			if (names.length) this._groupSelection(names);
			return;
		}
		if (!mod && NUDGE[ev.key] && this.picked.size) {
			ev.preventDefault();
			// One grid step, or one unit with Alt held -- the same bargain a
			// drag makes, and the modifier means the same thing there.
			const step = ev.altKey ? 1 : GRID;
			const [kx, ky] = NUDGE[ev.key];
			let moved = false;
			for (const name of this.picked) {
				// A group moves with everything in it.
				if (ed.isGroupId(name)) {
					ed.shiftGroup(this.project, name, kx * step, ky * step);
					moved = true;
					continue;
				}
				const at = ed.getPosition(this.project, name);
				if (!at) continue;
				ed.setPosition(this.project, name, {
					x: at.x + kx * step, y: at.y + ky * step,
				});
				moved = true;
			}
			if (moved) this._changed({ layoutOnly: true, geometry: true });
			return;
		}
		// Copy format and Paste format, on the keys the drawing programs and
		// Google Docs use. By the key's place rather than its character:
		// Option turns C into ç on a Mac. First, because with Ctrl for the
		// Command key the plain copy below would take them.
		if (mod && ev.altKey && (ev.code === 'KeyC' || ev.code === 'KeyV')) {
			ev.preventDefault();
			const names = [...this.picked];
			if (ev.code === 'KeyC') {
				if (names.length !== 1) {
					this.hooks.onStatus?.('Copy format takes one block: select the one whose look you want.', 'warn');
					return;
				}
				this.hooks.onCopyFormat?.(names[0]);
			} else if (names.length) {
				this.hooks.onPasteFormat?.(names);
			}
			return;
		}
		if (mod && (key === 'c' || key === 'x')) {
			// Blocks and sub-systems alike: a sub-system is part of the
			// selection like anything else on the canvas.
			const names = [...this.picked];
			if (!names.length) return;
			ev.preventDefault();
			// The same rule the menu declines by, so ⌘C on a lone transfer
			// does nothing rather than copying something that cannot be
			// pasted.
			if (!ed.canTravel(this.project, names)) {
				this.hooks.onStatus?.('A connection cannot be copied on its own — '
					+ 'select the compartments at its ends as well.', 'warn');
				return;
			}
			if (key === 'c') this.hooks.onCopy?.(names);
			else this.hooks.onCut?.(names);
			return;
		}
		if (mod && key === 'v') {
			ev.preventDefault();
			// Into the middle of what is on screen: a keystroke has no point
			// on the canvas the way a right-click does.
			const r = this.root.getBoundingClientRect();
			this.hooks.onPaste?.({
				system: this.system ?? '',
				at: {
					x: (r.width / 2 - this.camera.x) / this.camera.k,
					y: (r.height / 2 - this.camera.y) / this.camera.k,
				},
			});
			return;
		}
		if ((ev.key === 'a' || ev.key === 'A') && (ev.metaKey || ev.ctrlKey)) {
			ev.preventDefault();
			this._pick(this._allNodeNames());
		} else if (ev.key === 'Delete' || ev.key === 'Backspace') {
			if (this.pickedShapes.size) {
				ev.preventDefault();
				this.deleteShapes([...this.pickedShapes]);
				return;
			}
			if (!this.picked.size) return;
			ev.preventDefault();
			this.deleteSelected();
		} else if (ev.key === 'Escape') {
			// Taken where it does something, as a menu's is (see ./menu.js):
			// a key the page leaves is the browser's as well.
			if (this.connect) { ev.preventDefault(); this._endConnect(); this.render(); return; }
			if (this._cancelDrag()) { ev.preventDefault(); return; }
			if (this.picked.size || this.pickedShapes.size || this.selection) ev.preventDefault();
			this._clearShapes();
			this._select(null);
		}
	}

	/**
	 * Abandons whatever gesture is in progress, from outside.
	 *
	 * Undo needs this: a drag writes to the model as the pointer moves, and
	 * one still in hand when the model is replaced would go on writing to the
	 * model that was replaced.
	 */
	cancelGesture() {
		if (this.connect) { this._endConnect(); this.render(); return true; }
		return this._cancelDrag();
	}

	/**
	 * Abandons whatever gesture is in progress, putting back what it moved.
	 *
	 * Escape used to cancel two of the nine: drawing a connection, and
	 * re-attaching one. Everything else -- moving blocks, moving shapes,
	 * resizing either, bending a line, dragging a loose end, sweeping a
	 * selection box, panning -- carried on to its release and committed,
	 * because each of them writes to the model as the pointer moves rather
	 * than at the end. So Escape did nothing about the thing it is for, and a
	 * drag begun by accident had to be undone by hand.
	 *
	 * Each gesture records what to put back when it begins; this runs it.
	 *
	 * @returns {boolean} whether there was a gesture to cancel.
	 */
	_cancelDrag() {
		if (this.drag?.kind === 'reconnect') { this._endReconnect(); this.render(); return true; }
		const drag = this.drag;
		if (!drag) return false;
		// Nothing to put back for a gesture that never went anywhere: a press
		// and a release in the same place is a click, and it is handled as
		// one on release. A pan has no `moved` flag and always has something
		// to put back.
		if (drag.moved !== false || drag.kind === 'pan') drag.undo?.();
		this._endDrag();
		this.render();
		return true;
	}

	/**
	 * Removes shapes.
	 *
	 * No confirmation, unlike a block: nothing in the model refers to a shape,
	 * so nothing else changes, and it is a moment's work to draw another. A
	 * block deletion asks because it can take connections with it.
	 */
	deleteShapes(ids) {
		const gone = ed.deleteShapes(this.project, ids);
		if (!gone) return;
		this.pickedShapes.clear();
		this._changed({ layoutOnly: true });
		this.hooks.onStatus?.(
			`Removed ${gone} shape${gone === 1 ? '' : 's'}.`, 'info',
		);
	}

	deleteSelected() {
		const picked = [...this.picked];
		if (!picked.length) return;
		// A group is taken away and what it held is left: a group is a way of
		// sorting blocks, and deleting a way of sorting them is not deleting
		// them. Its menu has the other one, which asks.
		const groups = picked.filter((n) => ed.isGroupId(n));
		if (groups.length) {
			this._dissolveGroups(groups);
			if (groups.length === picked.length) return;
		}
		const names = picked.filter((n) => !ed.isGroupId(n));
		const parts = ed.selectionParts(this.project, names);
		const inside = parts.systems.reduce(
			(n, p) => n + ed.blocksIn(this.project, p, { deep: true }).length, 0,
		);
		// Said now, while the names still name something: worked out after the
		// edit, "3 blocks and a sub-system" came back as "nothing".
		const naming = this._what(names);
		// A sub-system stands for everything inside it, and what goes with it
		// is not on the screen to be looked at first, so this is the one
		// delete here that asks. Blocks on their own do not: what goes is what
		// is highlighted, you can see all of it, and Cmd+Z brings it back.
		const go = () => this._deleteNow(names, parts, inside, naming);
		if (!parts.systems.length) { go(); return; }
		this._sure({
			title: `Delete ${naming}?`,
			says: inside ? `The ${inside === 1 ? 'block inside goes' : `${inside.toLocaleString()} blocks inside go`} too. Undo brings all of it back.`
				: 'There is nothing inside. Undo brings it back.',
			ok: 'Delete',
		}, go);
	}

	/** Deletes what was picked, and says what went with it. */
	_deleteNow(names, parts, inside, naming) {
		try {
			const r = ed.deleteSelection(this.project, names);
			this._select(null);
			this._changed();
			// The difference between the counts is the connections that could
			// not outlive an endpoint, which went unasked.
			const extra = r.removed.length - parts.blocks.length - inside;
			const what = !parts.systems.length && parts.blocks.length === 1
				? `Deleted ${parts.blocks[0]}`
				: `Deleted ${naming}`
					+ (inside
						? `, with the ${inside} block${inside === 1 ? '' : 's'} inside`
						: '');
			this.hooks.onStatus?.(
				`${what}${extra > 0
					? ` and ${extra} attached connection${extra === 1 ? '' : 's'}`
					: ''}.`,
				'info',
			);
		} catch (e) {
			this.hooks.onStatus?.(e, 'warn');
		}
	}

	/**
	 * The wheel zooms, about wherever the pointer is.
	 *
	 * `deltaY` has to be read together with `deltaMode`, which is the whole
	 * difference between a trackpad and a mouse. A trackpad reports pixels --
	 * a hundred or so per gesture -- while a wheel reports *lines*, three per
	 * notch. Taking the number at face value made one notch worth three
	 * pixels, a zoom of half a percent, so on a mouse the canvas looked as
	 * though it did not zoom at all.
	 */
	_onWheel(ev) {
		ev.preventDefault();
		const r = this.root.getBoundingClientRect();
		// Clamped into the canvas: with the whole tab taking the wheel the
		// pointer may be over the frame around it, and a focal point outside
		// the viewport would send the diagram sideways instead of zooming it.
		const cx = Math.min(Math.max(ev.clientX - r.left, 0), r.width);
		const cy = Math.min(Math.max(ev.clientY - r.top, 0), r.height);
		const factor = Math.exp(-wheelPixels(ev.deltaY, ev.deltaMode, r.height) * 0.0015);
		const k = this._zoomWithin(this.camera.k * factor);
		this.camera.x = cx - ((cx - this.camera.x) * k) / this.camera.k;
		this.camera.y = cy - ((cy - this.camera.y) * k) / this.camera.k;
		this.camera.k = k;
		this._applyView();
	}

	/** Selects one thing, dropping whatever else was selected. */
	/** Picks one shape, and only it. */
	_selectShape(id) {
		// The two selections are exclusive: a menu, a Del or an inspector that
		// had to cope with both at once would be guessing at which was meant.
		if (this.picked.size || this.selection) {
			this.picked.clear();
			this.selection = null;
			this.hooks.onSelect?.(null);
		}
		this.pickedShapes = new Set([id]);
		this._applySelection();
		this._applyDecorSelection();
	}

	_pickShapeToggle(id) {
		if (this.picked.size || this.selection) {
			this.picked.clear();
			this.selection = null;
			this.hooks.onSelect?.(null);
		}
		if (this.pickedShapes.has(id)) this.pickedShapes.delete(id);
		else this.pickedShapes.add(id);
		this._applySelection();
		this._applyDecorSelection();
	}

	/** Drops the shape selection, when a block is being picked instead. */
	_clearShapes() {
		if (!this.pickedShapes.size) return;
		this.pickedShapes.clear();
		this._applyDecorSelection();
	}

	_select(name) {
		if (name == null) {
			this._clearShapes();
			this.picked.clear();
			this.selection = null;
			this._applySelection();
			this.hooks.onSelect?.(null, []);
			return;
		}
		this._pick([name], name);
	}

	/** Whether a name is something this diagram can select: a block or a sub-system. */
	_selectable(name) {
		if (ed.isGroupId(name)) return ed.groupIndex(this.project).has(name);
		return !!ed.findBlock(this.project, name)
			|| (!!name && ed.systems(this.project).includes(name));
	}

	/**
	 * Selects a set of blocks and sub-systems.
	 *
	 * `primary` is the one the inspector shows -- the last one clicked, since
	 * that is the one the eye is on. Names that are neither a block nor a
	 * sub-system are dropped, so a selection that has outlived what it named
	 * settles to whatever is still there.
	 */
	_pick(names, primary = null) {
		this._clearShapes();
		const keep = [...new Set(names)].filter((n) => this._selectable(n));
		this.picked = new Set(keep);
		const head = primary && this.picked.has(primary) ? primary : keep[keep.length - 1] ?? null;
		this.selection = head
			? {
				kind: ed.findBlock(this.project, head)?.kind
					?? (ed.isGroupId(head) ? 'group' : 'system'),
				name: head,
			}
			: null;
		this._applySelection();
		this.hooks.onSelect?.(this.selection, [...this.picked]);
	}

	/** Adds something to the selection, or takes it back out. */
	_pickToggle(name) {
		if (!this._selectable(name)) return;
		const next = new Set(this.picked);
		if (next.has(name)) next.delete(name);
		else next.add(name);
		this._pick([...next], next.has(name) ? name : null);
	}

	/** Everything drawn on this diagram, the sub-systems among it. */
	_allNodeNames() {
		return this._nodes().map((n) => n.name);
	}

	/**
	 * An edit was made here: tell the host, and make sure the diagram shows it.
	 *
	 * The host normally re-renders this diagram as part of handling the
	 * change -- `renderEditorViews` calls `setProject`, which renders -- so
	 * rendering here first drew the whole thing twice on every edit, nodes,
	 * edges, influence links and all. Rendering afterwards, and only if the
	 * host did not, needs no promise from the host: the counter says whether
	 * it happened.
	 *
	 * @param {{layoutOnly?: boolean, geometry?: boolean, grid?: boolean}} [opts]
	 *   `layoutOnly` for an edit that changes no number; `geometry` for one
	 *   that changes only where things are drawn -- a move, a size, a bend --
	 *   which no list of the model shows, so the host has no tree to draw
	 *   again.
	 */
	_changed(opts = {}) {
		const before = this._renders;
		// Said while the host is drawing it, so that `setProject` knows the
		// change in hand moved something and changed no equation, and keeps
		// what reads what: on a model of ten thousand blocks that is most of
		// what putting down a dragged block cost.
		this._layoutOnly = !!opts.layoutOnly;
		try {
			this.hooks.onChange?.(opts);
		} finally {
			this._layoutOnly = false;
			if (this._renders === before) {
				this._keepReads = !!opts.layoutOnly;
				this.render();
			}
		}
	}

	// --- view helpers -------------------------------------------------------

	/**
	 * The part of the canvas that can be seen: all of it, less the room the
	 * bar takes along the top when it is up, and the strip a run is shown from
	 * along the foot. In the canvas's own pixels.
	 */
	_seen() {
		const r = this.root.getBoundingClientRect();
		const top = Math.min(this.bar?.inset() ?? 0, r.height / 2);
		const foot = Math.min(this.strip?.inset() ?? 0, (r.height - top) / 2);
		return { w: r.width, h: r.height - top - foot, top };
	}

	/** Zooms about the middle of what can be seen. */
	zoomBy(factor) {
		const s = this._seen();
		const cx = s.w / 2, cy = s.top + s.h / 2;
		const k = this._zoomWithin(this.camera.k * factor);
		this.camera.x = cx - ((cx - this.camera.x) * k) / this.camera.k;
		this.camera.y = cy - ((cy - this.camera.y) * k) / this.camera.k;
		this.camera.k = k;
		this._applyView();
	}

	/** To a zoom, rather than by one: 1 is the diagram's own size. */
	zoomTo(k) {
		this.zoomBy(k / this.camera.k);
	}

	/**
	 * Where a block of `size` goes when the bar adds it: in the middle of what
	 * can be seen, or the nearest place to it that nothing is drawn at, so
	 * that two added in a row are two blocks and not one on top of the other.
	 * On the grid when a drag would land on it.
	 */
	viewSpot(size = ed.DEFAULT_SIZE.compartment) {
		const s = this._seen();
		const r = this.root.getBoundingClientRect();
		const mid = this._toModel({ clientX: r.left + s.w / 2, clientY: r.top + s.top + s.h / 2 });
		const want = { x: mid.x - size.w / 2, y: mid.y - size.h / 2, w: size.w, h: size.h };
		const taken = this._nodes().filter((n) => Number.isFinite(n.x));
		const at = clearSpot(want, taken, GRID * 3);
		return { x: this._snap(at.x), y: this._snap(at.y) };
	}

	/**
	 * A block from the bar: where it was dropped, centred on the pointer --
	 * snapped as a drag is, Alt included -- or, from a click, where
	 * `viewSpot` says.
	 */
	addFromBar(kind, ev = null) {
		const size = ed.DEFAULT_SIZE[kind] ?? ed.DEFAULT_SIZE.compartment;
		let at;
		if (ev) {
			const p = this._toModel(ev);
			at = { x: this._snap(p.x - size.w / 2, ev), y: this._snap(p.y - size.h / 2, ev) };
		} else {
			at = this.viewSpot(size);
		}
		if (kind === 'system') this._addSystemHere(at);
		else this._addNodeAt(kind, at);
	}

	/**
	 * Brings named blocks to the middle of the canvas, at the zoom they are at.
	 *
	 * Fit answers "show me everything"; this answers "show me *this*", which on
	 * a diagram of four hundred blocks is a different question -- fitting to
	 * all of them makes each one four pixels across, and the block you were
	 * looking for is now somewhere in that. The zoom is left alone for the same
	 * reason: what is wanted is the part of the diagram this block is in, drawn
	 * at the size the rest of it is being read at.
	 *
	 * A block in a sub-system that is not the one on screen means going in
	 * first -- the canvas draws one sub-system at a time, so there is no
	 * scrolling to a block that is not on it.
	 *
	 * A connection is not a node. It is the arrow between two, so what is
	 * centred is the two ends together, which puts the arrow in the middle.
	 *
	 * @param {string|string[]} what  block or sub-system names
	 * @returns {boolean} whether there was anything to centre on
	 */
	centreOn(what) {
		const names = Array.isArray(what) ? what : [what];
		if (!names.length || !this.project) return false;

		// Whichever sub-system the first of them lives in. A selection
		// spanning two cannot be shown at once, so the first one decides and
		// the rest are centred on as far as they are on that canvas.
		const home = this._homeOf(names[0]);
		if (home !== (this.system ?? '')) this.setSystem(home);

		const nodes = this._nodeMap();
		const box = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
		const take = (n) => {
			if (!n) return;
			box.x0 = Math.min(box.x0, n.x);
			box.y0 = Math.min(box.y0, n.y);
			box.x1 = Math.max(box.x1, n.x + n.w);
			box.y1 = Math.max(box.y1, n.y + n.h);
		};
		for (const name of names) {
			if (nodes.has(name)) { take(nodes.get(name)); continue; }
			// An open group is its area.
			if (this._frames?.has(name)) { take(this._frames.get(name)); continue; }
			// A connection, or a sub-system drawn as the box its blocks are
			// in: both are stood for by the nodes they join or hold.
			for (const end of this._standsFor(name)) {
				take(nodes.get(end) ?? nodes.get(this._foldedFor(end)));
			}
		}
		if (!Number.isFinite(box.x0)) return false;

		// The middle of what can be seen, which the bar along the top is not.
		const s = this._seen();
		if (!s.w) return false;
		const { k } = this.camera;
		this.camera.x = s.w / 2 - ((box.x0 + box.x1) / 2) * k;
		this.camera.y = s.top + s.h / 2 - ((box.y0 + box.y1) / 2) * k;
		this._applyView();
		return true;
	}

	/** The sub-system whose canvas a name is drawn on. */
	_homeOf(name) {
		if (ed.isGroupId(name)) return ed.groupIndex(this.project).get(name)?.system ?? ed.groupSystem(name);
		if (ed.systems(this.project).includes(name)) return parentOf(name);
		const found = ed.findBlock(this.project, name);
		return found ? systemOf(found.block) : (this.system ?? '');
	}

	/** The nodes a name is drawn as, for something that is not itself a node. */
	_standsFor(name) {
		if (ed.systems(this.project).includes(name)) return [name];
		const found = ed.findBlock(this.project, name);
		if (!found) return [];
		if (found.kind === 'transfer' || found.kind === 'inflow') {
			return [found.block.from, found.block.to].filter(Boolean);
		}
		return [name];
	}

	fit() {
		// Out of sight the canvas has no size to fit to: done when it is shown.
		if (this._hidden) {
			this._fitOwed = true;
			return;
		}
		const r = this.root.getBoundingClientRect();
		const box = this._contentBox();
		if (!box || !r.width) return;
		const { x0, y0, x1, y1 } = box;
		// Into what can be seen: under the bar along the top, not behind it.
		const s = this._seen();
		const k = Math.min(1.4, Math.max(ZOOM_FLOOR, this._fitZoom(box, s)));
		this.camera.k = k;
		this.camera.x = (s.w - (x1 - x0) * k) / 2 - x0 * k;
		this.camera.y = s.top + (s.h - (y1 - y0) * k) / 2 - y0 * k;
		this._applyView();
	}

	/** Whether all of the diagram is within a canvas of this size, as the view stands. */
	_wholeIn({ w, h }) {
		const box = this._extentNow();
		if (!box) return false;
		const { x, y, k } = this.camera;
		return box.x0 * k + x > -1 && box.y0 * k + y > -1 && box.x1 * k + x < w + 1 && box.y1 * k + y < h + 1;
	}

	/** The zoom at which `box` just fits into `seen`, as `fit` leaves it. */
	_fitZoom(box, seen) {
		// Less of it on a canvas as small as a phone's, where 28 a side was a
		// sixth of the width, and on its side more than all of the height.
		const pad = (room) => Math.min(28, room * 0.05) * 2;
		return Math.min(
			(seen.w - pad(seen.w)) / Math.max(1, box.x1 - box.x0),
			(seen.h - pad(seen.h)) / Math.max(1, box.y1 - box.y0),
		);
	}

	/**
	 * The part of the model's plane this canvas draws on, with room for what
	 * reaches past the blocks -- `{x0, y0, x1, y1}`, or null when nothing is
	 * drawn. Worked out afresh; `_extentNow` keeps it for a drawing.
	 */
	_contentBox() {
		const nodes = [...this._nodeMap().values()];
		// A canvas can hold shapes and no blocks -- a sub-system being drawn
		// before it is built -- and fitting to nothing left it off screen.
		const drawn = ed.shapesBox(ed.shapesIn(this.project, this.system ?? ''));
		if (!nodes.length && !drawn && !this._frames?.size) return null;
		// Parallel transfers bow out to either side of the line between their
		// compartments, so a bundle needs room the nodes alone do not ask for.
		const bow = bundleOffsets(this.project.transfers ?? []).size ? BUNDLE_GAP : 0;
		// Read off what is drawn rather than worked out again: a diagram
		// inside a sub-system needs room for a pipe tag beside every node, and
		// one at the top level of a flat model needs no more than it ever did.
		const room = this._pipesHere?.size ? PIPE_ROOM : TERMINAL_ROOM;
		let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
		for (const n of nodes) {
			x0 = Math.min(x0, n.x - room);
			y0 = Math.min(y0, n.y - 20 - bow);
			x1 = Math.max(x1, n.x + n.w + room);
			y1 = Math.max(y1, n.y + n.h + 40 + bow);
		}
		if (drawn) {
			x0 = Math.min(x0, drawn.x0 - 20);
			y0 = Math.min(y0, drawn.y0 - 20);
			x1 = Math.max(x1, drawn.x1 + 20);
			y1 = Math.max(y1, drawn.y1 + 20);
		}
		// A group's area reaches past what it holds, and an empty one is all
		// area.
		for (const f of this._frames?.values() ?? []) {
			x0 = Math.min(x0, f.x - 20);
			y0 = Math.min(y0, f.y - 20);
			x1 = Math.max(x1, f.x + f.w + 20);
			y1 = Math.max(y1, f.y + f.h + 20);
		}
		return { x0, y0, x1, y1 };
	}

	/**
	 * `_contentBox` as the last drawing left it, worked out the first time it
	 * is asked for after one. A drag moves blocks without drawing the
	 * diagram again, so this is where they were when it was last drawn --
	 * which is all the zoom's limit and the map need.
	 */
	_extentNow() {
		if (this._extent === undefined) this._extent = this.project ? this._contentBox() : null;
		return this._extent;
	}

	/**
	 * How far out the diagram zooms: to 25%, or, on a sub-system too big to be
	 * seen whole at that, until it fits twice over -- so that it can always
	 * be seen whole, and a zoom does not run on into a speck.
	 */
	_minZoom() {
		const box = this._extentNow();
		// The size kept rather than the bar's room asked for: this is asked
		// at every step of a zoom, and asking the bar would lay the page out
		// again between steps.
		const s = this._size;
		if (!box || !s?.w || !s?.h) return ZOOM_MIN;
		return Math.max(ZOOM_FLOOR, Math.min(ZOOM_MIN, this._fitZoom(box, s) / 2));
	}

	/** A zoom held to what `_minZoom` and ZOOM_MAX allow. */
	_zoomWithin(k) {
		return Math.min(ZOOM_MAX, Math.max(this._minZoom(), k));
	}

	relayout() {
		// Bend points go too: they were placed against the old positions. Where
		// each block sits on the transfer grid stays, being the grid's.
		ed.clearDiagramLayout(this.project);
		ed.autoLayout(this.project);
		this._placeLooseNodes();
		this._changed({ layoutOnly: true, geometry: true });
		this.fit();
	}
}

// --- geometry --------------------------------------------------------------

/**
 * The nearest place to `want` -- a box, `{x, y, w, h}` -- that none of
 * `taken` overlaps, with a margin round each: `want` itself when it is clear,
 * otherwise the closest of the places a `step` apart on rings round it, out to
 * eight steps. Past that the canvas around the middle is full, and `want` is
 * where it goes anyway: on top of something is still somewhere to start from.
 */
export function clearSpot(want, taken, step, margin = 12) {
	const clear = (x, y) => taken.every((n) => x >= n.x + n.w + margin || n.x >= x + want.w + margin
		|| y >= n.y + n.h + margin || n.y >= y + want.h + margin);
	if (clear(want.x, want.y)) return { x: want.x, y: want.y };
	for (let ring = 1; ring <= 8; ring++) {
		const spots = [];
		for (let i = -ring; i <= ring; i++) {
			for (let j = -ring; j <= ring; j++) {
				if (Math.max(Math.abs(i), Math.abs(j)) === ring) spots.push([i * step, j * step]);
			}
		}
		// Nearest first, and across before down when two are as near: a
		// diagram reads along its rows.
		spots.sort((a, b) => Math.hypot(...a) - Math.hypot(...b) || Math.abs(a[1]) - Math.abs(b[1]));
		for (const [dx, dy] of spots) {
			if (clear(want.x + dx, want.y + dy)) return { x: want.x + dx, y: want.y + dy };
		}
	}
	return { x: want.x, y: want.y };
}

/**
 * How far the pointer must travel before a press counts as a drag.
 *
 * A press that does not move is a click, and a click has to leave the diagram
 * untouched: re-rendering it, or so much as reordering the node under the
 * pointer, loses the browser's `click` and with it the `dblclick` that opens a
 * sub-system.
 */
const DRAG_SLOP = 3;

// The wheel rule is shared with the chart, which zooms the same way and has
// no business importing a graph editor to find out how. Re-exported here
// because everything that reads a wheel on the diagram is in this file.
export { wheelPixels } from './wheel.js';

/**
 * Whether an event asks to add to the selection rather than replace it.
 *
 * Shift because that is what every list in every application uses, and the
 * platform modifier as well because a diagram is not a list and both habits
 * turn up. Neither is used for anything else on this canvas.
 */
const additive = (ev) => ev.shiftKey || ev.metaKey || ev.ctrlKey;

/** The selection box as a rectangle, whichever corner it was started from. */
const marqueeBox = (d) => ({
	x: Math.min(d.x0, d.x1),
	y: Math.min(d.y0, d.y1),
	w: Math.abs(d.x1 - d.x0),
	h: Math.abs(d.y1 - d.y0),
});

/**
 * Whether a node is caught by the box.
 *
 * Touching is enough -- a box has to be dragged right around a node to select
 * it in some editors, which turns picking six blocks out of a crowded diagram
 * into an exercise in aim.
 */
const overlaps = (n, box) => n.x < box.x + box.w && n.x + n.w > box.x
	&& n.y < box.y + box.h && n.y + n.h > box.y;

// --- what is in view ---------------------------------------------------------
// Boxes are `{x0, y0, x1, y1}` in the model's coordinates; see `_cull`.

/**
 * Where a node's drawing can reach: its body, and past it the selection's
 * glow (six either side), the connect handle on its right edge (thirteen),
 * the tab on a sub-system (seven above) and a problem's badge in its corner.
 */
export function nodeBox(n) {
	return { x0: n.x - 16, y0: n.y - 16, x1: n.x + n.w + 18, y1: n.y + n.h + 16 };
}

/**
 * The box round every point of a path's data: for the lines drawn here --
 * `M`, then `C`, `Q` or `L`, with nothing but numbers -- the box round the
 * curve's control points, which the curve never leaves.
 */
export function pathBox(d) {
	const v = String(d).match(/-?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/gi)?.map(Number) ?? [];
	const box = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
	for (let i = 0; i + 1 < v.length; i += 2) widen(box, v[i], v[i + 1], v[i], v[i + 1]);
	return box;
}

/** Grows `box` to take in another, given by its corners. */
function widen(box, x0, y0, x1, y1) {
	box.x0 = Math.min(box.x0, x0);
	box.y0 = Math.min(box.y0, y0);
	box.x1 = Math.max(box.x1, x1);
	box.y1 = Math.max(box.y1, y1);
	return box;
}

/** Grows `box` by `by` on every side. */
function pad(box, by) {
	box.x0 -= by;
	box.y0 -= by;
	box.x1 += by;
	box.y1 += by;
	return box;
}

/** Whether two boxes meet. */
export function meets(a, b) {
	return a.x0 <= b.x1 && a.x1 >= b.x0 && a.y0 <= b.y1 && a.y1 >= b.y0;
}

const centreOf = (n) => ({
	x: n.x + (n.w ?? NODE_W) / 2,
	y: n.y + (n.h ?? NODE_H) / 2,
});

/**
 * Where an edge should leave one node and enter another.
 *
 * Edges attach to the outline rather than the centre, so a diagram reads as
 * boxes joined by pipes instead of a star of straight lines. The attachment
 * point comes from the node's own shape and size, which is why every node
 * carries both.
 */
function anchors(a, b, waypoint) {
	const ca = centreOf(a);
	const cb = centreOf(b);
	return [
		sidePoint(a, ca, waypoint ?? cb),
		sidePoint(b, cb, waypoint ?? ca),
	];
}

function sidePoint(node, centre, towards) {
	const w = node.w ?? NODE_W;
	const h = node.h ?? NODE_H;
	const shape = node.shape ?? 'rounded';
	const dx = towards.x - centre.x;
	const dy = towards.y - centre.y;

	const local = borderPoint(shape, w, h, dx, dy);
	// A step outside the outline so the arrowhead is not swallowed by it.
	const px = node.x + local.x;
	const py = node.y + local.y;
	const len = Math.hypot(dx, dy) || 1;
	return { x: px + (dx / len) * 1.5, y: py + (dy / len) * 1.5 };
}

const clamp = (v, lo, hi) => Math.min(Math.max(v, lo), hi);

/**
 * The control points of the cubic between two anchors, pushed along the
 * direction each end faces -- or null for two anchors on one spot, which
 * have no curve between them. `bothEnds` is false for an open-ended
 * transfer, which gets a gentler curve so its terminal bar stays legible.
 */
function controls(p0, p1, bothEnds) {
	const dx = p1.x - p0.x;
	const dy = p1.y - p0.y;
	const dist = Math.hypot(dx, dy);
	if (dist < 1) return null;

	// Reach grows with distance but is capped, so long edges do not balloon.
	const reach = clamp(dist * (bothEnds ? 0.42 : 0.3), 26, 150);
	const horizontal = Math.abs(dx) >= Math.abs(dy);

	// An edge running right-to-left needs a wider sweep to avoid doubling back
	// through its own node.
	const back = horizontal && dx < 0 ? 1.7 : 1;

	const c0 = horizontal
		? { x: p0.x + Math.sign(dx || 1) * reach * back, y: p0.y }
		: { x: p0.x, y: p0.y + Math.sign(dy || 1) * reach };
	const c1 = horizontal
		? { x: p1.x - Math.sign(dx || 1) * reach * back, y: p1.y }
		: { x: p1.x, y: p1.y - Math.sign(dy || 1) * reach };
	return { c0, c1 };
}

/** A cubic Bezier between two anchors: the path a transfer is drawn along. */
function curve(p0, p1, bothEnds = true) {
	const c = controls(p0, p1, bothEnds);
	if (!c) return `M ${p0.x} ${p0.y} L ${p1.x} ${p1.y}`;
	return `M ${p0.x} ${p0.y} C ${c.c0.x} ${c.c0.y} ${c.c1.x} ${c.c1.y} ${p1.x} ${p1.y}`;
}

/** A quadratic that passes exactly through `w`, so the handle sits on the line. */
/**
 * Transfers sharing a pair of compartments, and how far off the straight line
 * each should be drawn.
 *
 * The pair is unordered, so a transfer and its counter-transfer separate too --
 * A to B and B to A otherwise trace the same curve with the arrows at opposite
 * ends. Offsets are measured in a canonical frame, from the lexicographically
 * smaller endpoint to the larger, so which way round a particular transfer runs
 * does not move it; `forward` records which frame it is in.
 *
 * A pair with one transfer gets no entry at all, so the ordinary single
 * connection keeps the curve it has always had.
 */
export function bundleOffsets(transfers, hasNode = () => true) {
	const groups = new Map();
	for (const t of transfers) {
		if (!t.from || !t.to || !hasNode(t.from) || !hasNode(t.to)) continue;
		const forward = t.from < t.to;
		const key = forward ? `${t.from}\u0000${t.to}` : `${t.to}\u0000${t.from}`;
		if (!groups.has(key)) groups.set(key, []);
		groups.get(key).push({ name: qualifiedName(t), forward });
	}

	const out = new Map();
	for (const list of groups.values()) {
		if (list.length < 2) continue;
		// Wide enough to read apart, but a bundle of eight should not push the
		// outermost pair halfway across the diagram.
		const spread = Math.min(BUNDLE_GAP, 120 / (list.length - 1));
		list.forEach((c, i) => out.set(c.name, {
			// Centred on the line a single transfer would have taken, so
			// adding a second moves both rather than displacing the diagram
			// around the first.
			offset: (i - (list.length - 1) / 2) * spread,
			forward: c.forward,
		}));
	}
	return out;
}

/**
 * Where a transfer's curve should pass so that it clears the others joining the
 * same two compartments: the midpoint, pushed sideways.
 */
export
function bundlePoint(a, b, bundle) {
	if (!bundle || !a || !b) return null;
	const ca = centreOf(a);
	const cb = centreOf(b);
	const dx = cb.x - ca.x;
	const dy = cb.y - ca.y;
	const len = Math.hypot(dx, dy) || 1;
	// The perpendicular is taken along this transfer's own direction, so the
	// sign is flipped for the ones running the other way to keep every member
	// of the bundle in the same frame.
	const side = bundle.forward ? 1 : -1;
	const off = bundle.offset * side;
	return {
		x: (ca.x + cb.x) / 2 - (dy / len) * off,
		y: (ca.y + cb.y) / 2 + (dx / len) * off,
	};
}

/** A quadratic that passes exactly through `w`, so the handle sits on the line. */
function quadThrough(p0, p1, w) {
	const cx = 2 * w.x - (p0.x + p1.x) / 2;
	const cy = 2 * w.y - (p0.y + p1.y) / 2;
	return `M ${p0.x} ${p0.y} Q ${cx} ${cy} ${p1.x} ${p1.y}`;
}

/** The point at t = 0.5 of the rendered path, where the label and handle go. */
function midOf(p0, p1, bothEnds = true) {
	const c = controls(p0, p1, bothEnds);
	if (!c) return { x: p0.x, y: p0.y };
	const { c0, c1 } = c;
	// Cubic at t = 0.5.
	return {
		x: (p0.x + 3 * c0.x + 3 * c1.x + p1.x) / 8,
		y: (p0.y + 3 * c0.y + 3 * c1.y + p1.y) / 8,
	};
}

function truncate(s, n) {
	const t = String(s ?? '');
	return t.length <= n ? t : `${t.slice(0, n - 1)}…`;
}

/** CSS.escape is not in every environment the tests run in. */
function cssEscape(s) {
	if (typeof CSS !== 'undefined' && CSS.escape) return CSS.escape(s);
	return String(s).replace(/["\\]/g, '\\$&');
}

export { NODE_W, NODE_H };
