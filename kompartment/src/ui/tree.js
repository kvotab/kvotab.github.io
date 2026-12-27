/**
 * The block tree: the whole model in the shape it is actually organised in.
 *
 * This panel used to be a flat list grouped by kind. That works for a model
 * with twenty blocks and not at all for the ones this tool was built to read:
 * One assessment model holds 1,298 blocks across 55 sub-systems, another
 * 3,789 across 46. In those a bare name means nothing -- there are several
 * blocks called `Kd`, and the one you want is the one in `NearField` -- and
 * the thing you navigate by is the sub-system, which the old list mentioned
 * only in a tooltip.
 *
 * So the sub-systems are the spine, as they are in any tree of such a
 * model, and the kind of a
 * block rides along as an icon instead of as a heading it has to be filed
 * under. Two of that factory's rules are kept because they are right: a
 * sub-system's own sub-systems come before its blocks, and names are ordered
 * ignoring case (`TreeNodeComparator`). The headings are still there for the
 * asking -- `Group by type` -- because one sub-system can hold hundreds, and
 * with them on the blocks go in kind order so that each run of a kind is a
 * heading. With them off the order is the name alone: there is nothing to file
 * a block under, so an order by kind is one only somebody who knows the
 * collection list can see.
 */

import * as ed from '../domain/edit.js';
import { parentOf, scopeChain, isWithin, systemOf } from '../domain/systems.js';
import { blockIcon, sampleMark } from './icons.js';
import { symbolNodes, symbolText } from './symbol.js';
import { hasSymbol } from '../domain/symbol.js';
import { summarise } from './summary.js';
import { el, svg, treeRow, openInAnswer, isRunKey } from './parts.js';
import { paintSwatch } from './chart.js';
import { standsFor, toItsPlace } from './keyboard.js';

/** The last block the tree scrolled to, so it only chases a *new* selection. */
let lastRevealed = null;

/**
 * The tree last drawn into each host, for `markTreeSelection` and
 * `markTreeSystem`: the model and the folds it was drawn with, its rows, the
 * selection its rows read, the sub-system on the diagram they say is, and the
 * way to open a fold in place (`reveal`).
 */
const drawnTrees = new WeakMap();

/** What each of the sample's marks says, on hover. */
const SAMPLE_TITLE = {
	kept: 'An endpoint the probabilistic run kept: every realisation of it is held, '
		+ 'so a chart of it is a band.',
	varied: 'A parameter the probabilistic run varied: the value each realisation drew '
		+ 'is held, so a chart of it is its spread.',
	inside: 'Holds blocks the probabilistic run has realisations of.',
};

/** A kind heading is a node too, and needs a key of its own to be opened by. */
const groupKey = (path, collection) => `${path} :: ${collection}`;

/**
 * How many rows a search will draw before it stops and says so.
 *
 * A search opens everything holding a match, and on a large model a single letter
 * matches 2,875 blocks. Nobody reads 2,875 results, and drawing them on every
 * keystroke makes the box that produced them unusable. The count of what was
 * left out is shown, so this narrows the view without hiding anything
 * silently.
 */
const SEARCH_ROWS = 600;

/**
 * How many index rows one opened block or index lists before it says how many
 * more there are. A list of flow paths can be several hundred long, and a row
 * is an element.
 */
const INDEX_ROWS = 1000;

/** The key the Endpoints section is opened and closed by. */
const ENDPOINTS_KEY = 'ep:';

/** The same for the peaks and totals under it, and the key of the row of one. */
const PEAKS_KEY = 'peaks:';
export const peakKey = (name) => `peak:${name}`;

/** A curve with its top marked: what the peaks and totals are drawn with. */
function peakGlyph() {
	const g = svg('svg', {
		class: 'tpeak-glyph', viewBox: '0 0 12 12', width: 12, height: 12, 'aria-hidden': 'true', focusable: 'false',
	});
	g.append(svg('path', { d: 'M1 10.5C3.8 10.5 4 3 6 3s2.2 5 5 6' }), svg('circle', { cx: 6, cy: 3, r: 1.7 }));
	return g;
}

/**
 * How many endpoints the list at the top of a chart's tree draws before it
 * says how many more there are, and the most the star beside Collapse opens
 * the tree onto. The list was written for the forty an assessment's chart is
 * about; an imported assessment can name twelve thousand, a row is ten
 * elements, and drawn whole that list was most of the page -- 119,000
 * elements and 310 MB of it, drawn again at every tick in the tree.
 */
const ENDPOINT_ROWS = 200;

/**
 * @param {HTMLElement} host
 * @param {object} project
 * @param {{kind: string, name: string}|null} selection
 * @param {{onSelect?: Function, onOpenSystem?: Function, onOpenSettings?: Function,
 *          onContextMenu?: (name: string, ev: MouseEvent) => void,
 *          onPlaceMenu?: (system: string, ev: MouseEvent) => void,
 *          onMoveTo?: (names: string[], system: string) => void,
 *          onDelete?: () => void,
 *          currentSystem?: string, picked?: string[]}} hooks
 * @param {{query?: string, kinds?: Set<string>, only?: string[]}|null} filter
 * @param {{open: Set<string>, group: boolean, endpoints?: boolean,
 *          searchShut?: Map<string, Set<string>>|null}} view
 *   Which nodes are expanded, whether kinds are grouped, and whether the star
 *   beside Collapse is on -- and, while a search is on, the folds shut in its
 *   answer (`searchShut`). This lives in the caller's state and not in the
 *   project: it is a way of looking at a model, not a fact about one, and it
 *   has no business turning up in a diff.
 *
 * `hooks.pick`, on the Chart and the Table, makes the tree the place the
 * series on them are picked from: a tick box on every block, a row per index
 * under a block that is opened, a star for the endpoints and the endpoints
 * themselves at the top. See `pickHooks` in ./app.js for what it carries.
 */
export function renderBlockTree(host, project, selection, hooks = {}, filter = null, view = null) {
	const state = view ?? { open: new Set(['']), group: false };
	const pick = hooks.pick ?? null;
	// Beside a chart, with the star beside Collapse on, the tree is the
	// endpoints and nothing else: the blocks whose own star is filled, under
	// the sub-systems they are in. Not a search -- the sub-systems fold as
	// they always do, and Collapse beside the star still works -- so it has
	// folds of its own (`foldsFor`).
	const narrowed = pick && state.endpoints ? pick.starred : null;
	foldsFor(state, narrowed, project);
	const filtering = searching(filter);
	// The answer's folds are its own, kept apart from the tree's (`open`): a
	// search opens everything that holds a match, the folds shut in its answer
	// aside (`expanded`), and folding the answer leaves the tree as it was,
	// which is what clearing the search brings back. Each search after a
	// clear starts with every fold open.
	if (!filtering) state.searchShut = null;
	else state.searchShut ??= new Map();
	// The sub-system on the diagram, which one row says it is: kept where
	// `markTreeSystem` can move it, so rows drawn after that -- a fold opened
	// in place, see `reveal` -- say it of the right one.
	const shown = { system: hooks.currentSystem ?? '' };

	// What is selected, kept in one place that every row's handlers read when
	// they run, rather than copied into each of them as it is drawn: a new
	// selection is then marked on the rows as they stand (`markTreeSelection`),
	// which on a sub-system of a thousand rows is what a click on the diagram
	// costs instead of drawing the whole tree again.
	const sel = { names: hooks.picked ?? (selection?.name ? [selection.name] : []), selection };
	sel.set = new Set(sel.names);

	// What the sample on screen holds -- `kept` or `varied` by block -- and the
	// sub-systems that hold any of it, so a folded one says so: on a model of
	// fifty sub-systems the marked blocks are otherwise found by opening them
	// one at a time. The top level is left out, since it holds everything.
	const sampled = hooks.sample ?? null;
	const holding = new Set();
	if (sampled) {
		for (const name of sampled.keys()) {
			for (const s of scopeChain(parentOf(name))) if (s) holding.add(s);
		}
	}
	// And beside a chart, the sub-systems that hold something on it, so a
	// folded one says where the lines on the chart came from.
	const charting = new Set();
	for (const name of pick?.chartedBlocks ?? []) {
		for (const s of scopeChain(parentOf(name))) if (s) charting.add(s);
	}

	// A block selected elsewhere -- clicked on the diagram, or landed on by
	// the search -- is revealed wherever it lives. The tree follows the canvas
	// rather than making you find the thing you are already looking at. Not
	// for a selection of several: scrolling to whichever one happens to be
	// primary would drag the panel away from what is being done to the group.
	const chasing = !!selection?.name && selection.name !== lastRevealed
		&& sel.names.length <= 1;
	const revealing = chasing ? revealKeys(project, selection.name) : [];
	for (const key of revealing) state.open.add(key);
	// In a search's answer as well, where the answer holds it -- once, at the
	// first drawing: a fold shut after that, by hand, is meant.
	let chaseInAnswer = filtering && revealing.length > 0;

	const draw = () => {
		// Expanding a node redraws the tree under the keyboard, so the row
		// that had focus has to get it back.
		const focused = host.contains(document.activeElement)
			? document.activeElement.dataset?.key
			: null;
		const before = focused ? drawnTrees.get(host)?.rows ?? [] : [];
		// Where the list was scrolled to. The whole tree is rebuilt on every
		// selection, and a new element starts at the top -- so clicking a row
		// far down the list threw the list back to its head, and the row just
		// clicked, along with the double-click on its way, went out of view.
		const scrolled = host.querySelector('.tree')?.scrollTop ?? 0;
		host.replaceChildren();
		drawnTrees.delete(host);

		// Narrowed, as a pinned answer narrows: on top of whatever the search
		// leaves, and pruning the sub-systems that hold none of it.
		const root = ed.blockTree(project, narrowed
			? { ...filter, only: (filter?.only ?? [...narrowed]).filter((n) => narrowed.has(n)) }
			: filter ?? {}, { group: state.group, groups: true });
		if (chaseInAnswer) {
			chaseInAnswer = false;
			if (state.searchShut.size && treeHolds(root, selection.name)) {
				for (const key of revealing) state.searchShut.delete(key);
			}
		}
		// The peaks and totals a search by name answers with, or all of them.
		// They are of no kind and no pinned answer, and with the star beside
		// Collapse on the tree is the endpoints and nothing else.
		const peaks = narrowed || filter?.only || filter?.kinds?.size ? []
			: (pick?.peaks ?? []).filter((p) => ed.nameMatcher(filter?.query)(p.name));
		// Expand all and Collapse are not drawn here: they sit in the row of
		// Add tabs above the tree (`treeTools`), because anything put between
		// that row and this box parts the tabs from the edge they stand on.
		if (!root.deep && !peaks.length) {
			// Inside the tree's own frame, not loose under the toolbar. The
			// panel is a bordered area with a background, and a model with
			// nothing in it used to lose that area entirely -- leaving the
			// three Add buttons floating over the rail with no surface under
			// them, which reads as a broken panel rather than an empty one.
			// An empty container is still the container.
			const empty = el('div', {
				className: 'tree is-empty', role: 'tree',
				'aria-label': 'The blocks of the model, by sub-system',
			}, el('p', { className: 'hint' }, narrowed
				// Narrowed to nothing, the stars to fill are on the rows the
				// star above is hiding, so it says where they are.
				? (filtering
					? 'No endpoint matches the search above.'
					: 'No block is an endpoint. Turn off the ★ above to see every block, and star '
						+ 'the ones to keep.')
				: filtering
					? 'No block matches the search above.'
					: 'The model is empty. Add a compartment to start.'));
			// And it is still a place: right-clicking it offers what can be put
			// here, which is exactly what somebody looking at an empty model
			// wants.
			empty.addEventListener('contextmenu', (ev) => {
				ev.preventDefault();
				hooks.onPlaceMenu?.('', ev);
			});
			host.append(empty);
			return;
		}

		const rows = [];
		let hidden = 0;
		const room = () => !filtering || rows.length < SEARCH_ROWS;
		// Where a row goes: after the last, as a drawing puts them, or -- for
		// a fold opened in place (`reveal`) -- before `at.el`, at `at.row` in
		// the rows and `at.order` in the order.
		const at = { el: null, row: -1, order: -1 };
		const put = (node) => {
			if (at.el) tree.insertBefore(node, at.el);
			else tree.append(node);
		};
		// The sub-systems and groups drawn, by their rows' keys: what `reveal`
		// draws again, open.
		const nodes = new Map();
		const tree = el('div', {
			className: 'tree', role: 'tree',
			'aria-label': 'The blocks of the model, by sub-system',
		});
		// Rows that have a menu of their own stop this from being reached; the
		// rest -- a kind heading, the empty space below the last row -- would
		// otherwise get the browser's menu, which offers nothing about a model
		// and covers the tree with Reload and View Source.
		//
		// What is left is a place rather than a thing: pointing at no row is
		// pointing at the model and not at anything in it, so what can be done
		// here is what can be put here.
		tree.addEventListener('contextmenu', (ev) => {
			ev.preventDefault();
			hooks.onPlaceMenu?.('', ev);
		});
		// And a plain click on it selects the model itself -- the same thing
		// the root row stands for. Clicking below the last row is pointing at
		// no block, and pointing at no block is pointing at the model; without
		// this it left whatever was selected before selected, so the
		// Information view went on describing a block the pointer had just
		// been moved away from.
		//
		// Guarded on the target rather than by `stopPropagation` in each row:
		// a row's own click has already done its work by the time this sees
		// it, and rows are built in four places.
		tree.addEventListener('click', (ev) => {
			if (ev.target.closest('[data-key]')) return;
			hooks.onSelect?.({ kind: 'system', name: '' }, []);
		});

		/**
		 * Whether a fold is open: the tree's own folds, or while a search is
		 * on, the answer's (`openInAnswer`, and `fold` for how one is shut).
		 * `inside` gives the names of the matches the fold holds now; without
		 * it a fold kept shut reads as shut.
		 */
		const expanded = (key, inside = null) => (filtering
			? openInAnswer(state.searchShut, key, inside ?? (() => []))
			: state.open.has(key));
		/**
		 * Opens or shuts a fold in the folds on screen: the tree's, or while a
		 * search is on, its answer's, which leaves the tree's as they were.
		 * `redraw` false is for a caller opening several at once.
		 */
		const fold = (key, want, inside, redraw = true) => {
			if (!filtering) toggle(state, key, want);
			else if (want) state.searchShut.delete(key);
			else state.searchShut.set(key, new Set(inside()));
			if (redraw) draw();
		};

		const row = (depth, spec) => {
			const { node, twisty } = treeRow(depth, spec, (open) => spec.onOpen(open));
			node.dataset.key = spec.key;
			// The series a row stands for, where it is one: the chart says how
			// it drew it after the tree is drawn, and the box follows.
			if (spec.out != null) node.dataset.out = String(spec.out);

			const label = el('span', { className: 'tname' });
			// The name first -- it is what the equations, the search and the
			// problem strip use, and the thing you look a row up by -- and
			// what the block is shown as after it, in brackets, where it has
			// one. The diagram shows the symbol alone, since a box is read at
			// a glance; a list is read by name.
			label.textContent = spec.name;
			if (spec.symbol) {
				label.append(' (', el('span', { className: 'tname-symbol' }, ...symbolNodes(spec.symbol)), ')');
			}
			// Beside a chart, the box that puts the row on it: empty, half
			// filled for some of a block, filled for all of it -- and for one
			// series that is charted, the line it is drawn with.
			if (spec.tick) node.append(twisty, tickBox(spec.tick));
			else node.append(twisty);
			if (spec.kind) node.append(blockIcon(spec.kind));
			else if (spec.glyph) node.append(spec.glyph);
			node.append(label);
			// What the sample holds of it: the same glyph the chart's chips and
			// the table's heads wear. A sub-system gets a dot for what is
			// inside it.
			if (spec.sample) {
				node.append(el('span', {
					className: `tsample is-${spec.sample}`,
					title: SAMPLE_TITLE[spec.sample],
					'aria-label': spec.sample === 'inside'
						? 'holds blocks with realisations' : `${spec.sample} by the probabilistic run`,
				}, spec.sample === 'inside' ? '' : sampleMark(spec.sample)));
			}
			// What is wrong here, or inside here: the same mark the diagram
			// wears, so a fault can be found by walking the tree as well as by
			// opening sub-systems one by one.
			const mark = spec.key && hooks.marks?.get(spec.markName ?? spec.key);
			if (mark) {
				node.append(el('span', {
					className: `tmark is-${mark.level}`, title: mark.message,
					'aria-label': mark.level === 'error' ? 'has a problem' : 'has a warning',
				}, '!'));
			}
			if (spec.charted) {
				node.append(el('span', {
					className: 'tcharted', title: 'Holds blocks that are on the chart',
					'aria-label': 'holds blocks on the chart',
				}));
			}
			if (spec.sub) node.append(el('span', { className: 'tsub' }, spec.sub));
			if (spec.count != null) node.append(el('span', { className: 'tcount' }, String(spec.count)));
			if (spec.star) node.append(starButton(spec.star));
			// The event is handed on: which block a click selects is one
			// question, and whether it replaces, extends or toggles the
			// selection is another, and only the modifiers answer the second.
			node.addEventListener('click', (ev) => spec.onPick(ev));

			// The same menu the diagram offers. Whatever it is about has to be
			// selected first, so the panels agree with the menu's own title.
			if (spec.onMenu) {
				node.addEventListener('contextmenu', (ev) => {
					ev.preventDefault();
					ev.stopPropagation();
					spec.onMenu(ev);
				});
			}
			if (spec.onDragStart) wireDrag(node, spec);
			if (spec.onDrop) wireDrop(node, spec);
			if (spec.onOpen2) {
				// Double-click opens the thing: a block's full settings, a
				// sub-system's own diagram. The same gesture the canvas uses.
				node.addEventListener('dblclick', (ev) => {
					ev.preventDefault();
					spec.onOpen2();
				});
			}

			put(node);
			const entry = {
				el: node,
				key: spec.key,
				// The name selecting this row selects, if any, and whether it
				// can be the one the panels describe: see `markTreeSelection`.
				pick: spec.pick ?? null,
				primary: !!spec.primary,
				selectable: !!spec.selectable,
				depth,
				expandable: !!spec.expandable,
				open: !!spec.open,
				onOpen: spec.onOpen,
				onPick: spec.onPick,
				tick: spec.tick ?? null,
			};
			if (at.row < 0) rows.push(entry);
			else rows.splice(at.row++, 0, entry);
			return node;
		};

		/**
		 * The rows under a block that is opened beside a chart: one per index of
		 * its first list, each opening onto the next list, down to one row per
		 * series. Every row has its box, and a row that is not the last list
		 * ticks every series under it.
		 *
		 * @param {object} b       the block's tree entry
		 * @param {number} depth
		 * @param {string} base    the key the rows are made under
		 * @param {{dims: string[], items: Array<{i: number, index: string[]}>}} all
		 * @param {number} level   which of the block's lists this row is of
		 * @param {string[]} above the indices of the rows this is under
		 * @param {Array} items    the series under those
		 */
		const addIndexRows = (b, depth, base, all, level, above, items) => {
			const groups = new Map();
			for (const it of items) {
				const v = it.index?.[level];
				if (!groups.has(v)) groups.set(v, []);
				groups.get(v).push(it);
			}
			const last = level >= all.dims.length - 1;
			let drawn = 0;
			for (const [v, list] of groups) {
				if (drawn >= INDEX_ROWS) {
					put(el('div', { className: 'trow trow-more', style: `padding-left: ${4 + (depth - 1) * 13}px` },
						el('span', { className: 'hint' }, `${(groups.size - drawn).toLocaleString()} more ${all.dims[level]}`)));
					break;
				}
				drawn += 1;
				const key = `${base}\u0001${[...above, v].join('\u0001')}`;
				const open = state.open.has(key);
				const indices = list.map((it) => it.i);
				const tick = pick.tickOf(indices, last ? indices[0] : null);
				row(depth, {
					key,
					name: String(v),
					expandable: !last,
					open,
					cls: 'trow-index',
					count: last ? null : list.length,
					tick: { ...tick, onTick: (ev) => pick.toggle(indices, ev) },
					out: last ? indices[0] : null,
					onOpen: (want, redraw = true) => { toggle(state, key, want); if (redraw) draw(); },
					// A row with nothing under it is a series and nothing else, so
					// clicking it is ticking it; one with rows under it opens.
					onPick: (ev) => {
						if (last) pick.toggle(indices, ev);
						else { toggle(state, key, !open); draw(); }
					},
				}).title = `${b.name} [${[...above, v].join(', ')}${last ? '' : ', …'}] — `
					+ `${all.dims[level]} ${v}`;
				if (!last && open) addIndexRows(b, depth + 1, base, all, level + 1, [...above, v], list);
			}
		};

		// Several blocks can be selected on the diagram at once; the tree marks
		// all of them, and the inspector shows the one named by `selection`.
		// The blocks on screen in the order they are drawn, which is the order
		// a shift-click means by "everything between".
		const order = [];
		const ordered = (x) => {
			if (at.order < 0) order.push(x);
			else order.splice(at.order++, 0, x);
		};
		/**
		 * Ticking a block's box: its series on or off the chart -- or, where the
		 * block is one of several selected, every selected block's, together.
		 * Selecting a few blocks and ticking one of them is how a handful go on
		 * at once.
		 */
		const tickBlocks = (b, ev) => {
			const names = sel.set.has(b.name) && sel.names.length > 1 ? sel.names : [b.name];
			pick.toggleBlocks(names, ev);
		};

		const addBlock = (b, depth, { prefix = '', full = false } = {}) => {
			if (!room()) { hidden += 1; return; }
			const selected = sel.set.has(b.name);
			const held = sampled?.get(b.name) ?? null;
			// The rows of the Endpoints section are the same blocks again, and
			// "everything between" two rows means the tree below it.
			if (!prefix) ordered(b);
			const key = `${prefix}b:${b.name}`;
			// Beside a chart: the block's series, whether they are on it, and
			// a row per index under the block when it is opened.
			const all = pick?.seriesOf(b.name) ?? null;
			const many = !!all && all.items.length > 1;
			const open = many && state.open.has(key);
			const r = row(depth, {
				key,
				markName: b.name,
				pick: b.name,
				primary: true,
				kind: b.kind,
				name: b.block.name,
				symbol: hasSymbol(b.block) ? b.block.symbol : null,
				...(full ? { name: b.name } : {}),
				sub: summarise(b.collection, b.block),
				sample: held,
				cls: `trow-block${selected ? ' is-selected' : ''}`
					+ `${ed.isEffectivelyEnabled(project, b.block) ? '' : ' is-disabled'}`
					+ `${held ? ` has-sample is-${held}` : ''}`,
				selectable: true,
				...(all ? {
					tick: {
						...pick.tickOf(all.items.map((it) => it.i), all.items.length === 1 ? all.items[0].i : null),
						onTick: (ev) => tickBlocks(b, ev),
					},
				} : {}),
				...(pick?.canStar(b) ? {
					star: { on: pick.isEndpoint(b.name), onStar: () => pick.star(b.name) },
				} : {}),
				out: all && all.items.length === 1 ? all.items[0].i : null,
				expandable: many,
				open,
				...(many ? { onOpen: (want, redraw = true) => { toggle(state, key, want); if (redraw) draw(); } } : {}),
				onPick: (ev) => {
					// Beside a chart, the key that adds a row to the selection
					// adds the block to the chart as well, or takes it off: the
					// gesture the Data Browser compares datasets with.
					if (pick && all && (ev?.metaKey || ev?.ctrlKey) && !ev?.shiftKey) {
						pick.toggle(all.items.map((it) => it.i), ev);
					}
					choose(b, ev, order, sel.names, hooks);
				},
				onOpen2: () => hooks.onOpenSettings?.(b.name),
				onMenu: (ev) => {
					// Not part of the group: the menu is about this one, so
					// this one becomes the selection first, exactly as on the
					// diagram.
					if (!sel.set.has(b.name)) {
						hooks.onSelect?.({ kind: b.kind, name: b.name }, [b.name]);
					}
					hooks.onContextMenu?.(b.name, ev);
				},
				// A member of the selection drags the whole selection; anything
				// else drags alone. The selection is deliberately *not*
				// changed here: `onSelect` redraws the tree, and removing the
				// element a `dragstart` is being dispatched on cancels the
				// drag. Nothing is lost -- what lands somewhere new becomes
				// the selection when the move completes.
				// Returning nothing cancels the drag, which is what a connection
				// on its own gets: it goes where its compartments go, so there
				// is nowhere to drop it that would mean anything. Dragged as
				// part of a selection that holds them, it travels with them.
				onDragStart: () => {
					const names = sel.set.has(b.name) && sel.names.length > 1
						? [...sel.names]
						: [b.name];
					return ed.canTravel(project, names) ? names : [];
				},
			});
			if (selected) r.setAttribute('aria-selected', 'true');
			if (b.name === sel.selection?.name) r.classList.add('is-primary');
			r.title = `${b.name} — ${(ed.roleLabel(project, b.block) ?? ed.kindName(b.kind)).toLowerCase()}`
				+ (hasSymbol(b.block) ? `, shown as ${symbolText(b.block.symbol)}` : '')
				+ (held ? `\n${SAMPLE_TITLE[held]}` : '');
			if (open) addIndexRows(b, depth + 1, key, all, 0, [], all.items);
		};

		const addChildren = (node, depth) => {
			// Sub-systems first, then the model's groups, then blocks: the
			// containers are the map, and the blocks are what is on it.
			for (const s of node.systems) addSystem(s, depth);
			for (const g of node.groups ?? []) addGroup(g, depth);
			addBlocks(node.blocks, node.path, depth);
		};

		const addBlocks = (blocks, path, depth) => {
			if (!state.group) {
				for (const b of blocks) addBlock(b, depth);
				return;
			}
			// Grouped: the blocks arrive sorted by kind, so one run of a kind
			// is one heading.
			for (let i = 0; i < blocks.length;) {
				const { collection, kind } = blocks[i];
				let j = i;
				while (j < blocks.length && blocks[j].collection === collection) j++;
				const key = groupKey(path, collection);
				const run = blocks.slice(i, j);
				const inside = () => run.map((b) => b.name);
				const open = expanded(key, inside);
				row(depth, {
					key,
					kind,
					name: ed.KIND_LABEL[kind] ?? collection,
					count: run.length,
					expandable: true,
					open,
					cls: 'trow-group',
					onOpen: (want, redraw = true) => fold(key, want, inside, redraw),
					onPick: () => fold(key, !open, inside),
				});
				if (open) for (const b of run) addBlock(b, depth + 1);
				i = j;
			}
		};

		/**
		 * One of the model's groups: a folder of the blocks of a sub-system,
		 * which keep their names. Selected, dragged and dropped on as a
		 * sub-system's row is; a drop on it files what was dropped under it.
		 */
		function addGroup(g, depth) {
			if (!room()) { hidden += g.deep; return; }
			const inside = () => namesIn(g);
			const open = expanded(g.id, inside);
			const selected = sel.set.has(g.id);
			ordered({ name: g.id, kind: 'group' });
			nodes.set(g.id, { node: g, add: addGroup });
			const r = row(depth, {
				key: g.id,
				pick: g.id,
				primary: true,
				kind: 'group',
				name: g.name,
				count: g.deep,
				expandable: g.deep > 0 || g.groups.length > 0 || g.systems.length > 0,
				open,
				selectable: true,
				cls: `trow-mgroup${selected ? ' is-selected' : ''}`,
				onOpen: (want, redraw = true) => fold(g.id, want, inside, redraw),
				onPick: (ev) => choose({ name: g.id, kind: 'group' }, ev, order, sel.names, hooks),
				// Shown on the diagram, as a sub-system's row opens it there.
				onOpen2: () => hooks.onShowGroup?.(g.id),
				onMenu: (ev) => {
					if (!sel.set.has(g.id)) hooks.onSelect?.({ kind: 'group', name: g.id }, [g.id]);
					hooks.onContextMenu?.(g.id, ev);
				},
				onDragStart: () => (sel.set.has(g.id) && sel.names.length > 1
					? [...sel.names]
					: [g.id]),
				onDrop: (names) => hooks.onGroupTo?.(names, g.id),
				// What is on the group's own canvas and not already in it; a
				// group not into itself.
				canDrop: (names) => names.every((n) => n !== g.id && canvasOf(n) === g.system)
					&& names.some((n) => ed.groupOf(project, n) !== g.id),
			});
			if (selected) r.setAttribute('aria-selected', 'true');
			if (g.id === sel.selection?.name) r.classList.add('is-primary');
			r.title = `Group ${g.name}${g.system ? ` in ${g.system}` : ''} — ${g.deep} block`
				+ `${g.deep === 1 ? ', which keeps its name' : 's, which keep their names'}. Double-click to show it on the diagram.`;
			if (!open) return;
			for (const s of g.systems) addSystem(s, depth + 1);
			for (const inner of g.groups) addGroup(inner, depth + 1);
			addBlocks(g.blocks, g.id, depth + 1);
		}

		/** The canvas a block, a sub-system or a group is drawn on. */
		function canvasOf(name) {
			if (ed.isGroupId(name)) return ed.groupSystem(name);
			const found = ed.findBlock(project, name);
			return found ? systemOf(found.block) : parentOf(name);
		}

		function addSystem(node, depth) {
			if (!room()) { hidden += node.deep; return; }
			const inside = () => namesIn(node);
			const open = expanded(node.path, inside);
			const here = node.count === 1 ? '1 block here' : `${node.count} blocks here`;
			// A sub-system takes part in a selection like anything else in the
			// tree, so it is one of the rows a range runs over.
			const selected = !!node.path && sel.set.has(node.path);
			if (node.path) ordered({ name: node.path, kind: 'system' });
			nodes.set(node.path, { node, add: addSystem });
			const r = row(depth, {
				key: node.path,
				markName: node.path,
				pick: node.path || null,
				// A transport is its own kind of thing -- a sub-system that is
				// also a block -- and wears its own icon here, as on the diagram.
				kind: node.path && ed.isTransport(project, node.path) ? 'transport' : 'system',
				name: node.path ? node.name : `${node.name} — top level`,
				count: node.deep,
				expandable: node.deep > 0 || node.systems.length > 0,
				open,
				selectable: !!node.path,
				sample: node.path && holding.has(node.path) ? 'inside' : null,
				charted: !!node.path && charting.has(node.path),
				cls: `trow-system${node.path === shown.system ? ' is-current' : ''}`
					+ `${selected ? ' is-selected' : ''}`
					+ `${node.path && !ed.isSystemEnabled(project, node.path) ? ' is-disabled' : ''}`,
				onOpen: (want, redraw = true) => fold(node.path, want, inside, redraw),
				// Clicking a sub-system shows it on the diagram, which is what
				// the old list did, and opens it, which is what a tree does.
				// It never closes one: that would take away the thing you have
				// just asked to see.
				//
				// With a modifier it is being picked out instead: a sub-system
				// is a thing you can select, and several of them can be copied
				// or deleted in one go. Navigating then would be wrong twice
				// over -- it would take the canvas away from the rest of the
				// selection, and there would be no way to add one to a group.
				onPick: (ev) => {
					if (node.path && (ev?.shiftKey || ev?.metaKey || ev?.ctrlKey)) {
						choose({ name: node.path, kind: 'system' }, ev, order, sel.names, hooks);
						return;
					}
					// Beside a chart the tree is where its lines are picked
					// from, and a sub-system is a folder in it: a click opens
					// or closes it there instead of taking the page away to
					// the diagram.
					if (pick) { fold(node.path, !open, inside); return; }
					// Open in the tree, and in a search's answer as well. A
					// shut one is drawn open here, before the diagram goes
					// there: that walk only moves the row's mark
					// (`markTreeSystem`), and on another tab it draws the tree
					// anew, which a drawing made here after it would replace
					// with this older one.
					state.open.add(node.path);
					if (filtering) state.searchShut.delete(node.path);
					if (!open) draw();
					hooks.onOpenSystem?.(node.path);
				},
				onOpen2: () => fold(node.path, !expanded(node.path), inside),
				onMenu: (ev) => {
					// About this one, unless it is part of the group -- the
					// same rule a block row follows, so the panels agree with
					// the menu's own title.
					if (node.path && !sel.set.has(node.path)) {
						hooks.onSelect?.({ kind: 'system', name: node.path }, [node.path]);
					}
					hooks.onContextMenu?.(node.path, ev);
				},
				// A sub-system can be dragged like anything else here:
				// moving one is renaming the path its blocks wear. A member of
				// the selection takes the whole selection with it.
				// The top level is not a thing that can be moved, so its row
				// is not made draggable at all rather than starting a drag
				// and cancelling it.
				onDragStart: node.path
					? () => (sel.set.has(node.path) && sel.names.length > 1
						? [...sel.names]
						: [node.path])
					: undefined,
				// Where things are dropped. The root row is the way *out* of a
				// sub-system, which is the half a diagram cannot offer: on the
				// canvas you can drop a block onto a container, but there is
				// nothing to drop it on to take it back out.
				//
				// Something already here that is in a group comes out of it: the
				// row of its own sub-system is the way out of a group, as the
				// root row is the way out of a sub-system. A group goes nowhere
				// else -- moving one would rename everything in it.
				onDrop: (names) => {
					const here = names.filter((n) => canvasOf(n) === node.path);
					const away = names.filter((n) => canvasOf(n) !== node.path && !ed.isGroupId(n));
					if (here.length) hooks.onGroupTo?.(here, null);
					if (away.length) hooks.onMoveTo?.(away, node.path);
				},
				// Something already here has nowhere to go, unless it is in a
				// group; and a sub-system cannot be dropped into itself or into
				// anything inside it.
				canDrop: (names) => !names.some((n) => isWithin(node.path, n))
					&& names.some((n) => (canvasOf(n) === node.path
						? !!ed.groupOf(project, n)
						: !ed.isGroupId(n))),
			});
			if (selected) r.setAttribute('aria-selected', 'true');
			r.title = node.path
				? `${node.path} — ${here}, ${node.deep} in all. `
					+ 'Click to show it on the diagram, ⌘-click to select it.'
				: `The top level — ${here}, ${node.deep} in the model.`;
			if (open) addChildren(node, depth + 1);
		}

		// Beside a chart, the model's endpoints come first: the blocks it was
		// set up to keep as its results, which is what an assessment's chart
		// is about -- and in a tree of four thousand blocks, the forty that
		// matter are otherwise wherever their sub-systems put them. Not while
		// a search is on: the tree below is the answer to that. Nor with the
		// star beside Collapse on, when the tree below is the endpoints
		// themselves, and this would be every row of it twice.
		if (pick && !filtering && !narrowed) {
			const eps = [];
			// Each found through one index of the model's blocks, made here, not
			// by a search of every block: twelve thousand of those searches were
			// a second of every tick in the tree.
			const index = (pick.endpoints?.length ?? 0) > 1 ? ed.blockIndex(project) : null;
			for (const name of pick.endpoints ?? []) {
				const found = ed.findBlock(project, name, index);
				if (found) {
					eps.push({
						kind: found.kind, collection: found.collection, name, label: found.block.name, block: found.block,
					});
				}
			}
			if (eps.length) {
				const open = !state.endpointsClosed;
				row(1, {
					key: ENDPOINTS_KEY,
					glyph: el('span', { className: 'tstar-glyph', 'aria-hidden': 'true' }, '★'),
					name: 'Endpoints',
					count: eps.length,
					expandable: true,
					open,
					cls: 'trow-system trow-endpoints',
					onOpen: (want, redraw = true) => { state.endpointsClosed = !want; if (redraw) draw(); },
					onPick: () => { state.endpointsClosed = open; draw(); },
				}).title = 'The blocks this model keeps as its results, by their full names. '
					+ 'The star on any block adds it to them or takes it off.';
				if (open) {
					for (const b of eps.slice(0, ENDPOINT_ROWS)) addBlock(b, 2, { prefix: 'e:', full: true });
					if (eps.length > ENDPOINT_ROWS) {
						put(el('div', { className: 'trow trow-more', style: `padding-left: ${4 + 13}px` },
							el('span', { className: 'hint' }, `${(eps.length - ENDPOINT_ROWS).toLocaleString()} more: the star beside `
								+ 'Collapse shows every endpoint, by sub-system')));
					}
				}
			}
		}

		// Then the peaks and totals the model reads off its curves, which are
		// lines like any other and in no block, so nothing below holds them.
		// In a search's answer too, by name: it is the one place they are.
		if (peaks.length) {
			const open = filtering || !state.peaksClosed;
			const flip = (want, redraw = true) => { state.peaksClosed = !want; if (redraw) draw(); };
			row(1, {
				key: PEAKS_KEY,
				glyph: peakGlyph(),
				name: 'Peaks and totals',
				count: peaks.length,
				expandable: true,
				open,
				cls: 'trow-system trow-endpoints',
				onOpen: flip,
				onPick: () => flip(!open),
			});
			if (open) {
				for (const p of peaks) {
					row(2, {
						key: peakKey(p.name),
						name: p.name,
						cls: `trow-index${p.i === null ? ' is-away' : ''}`,
						...(p.i === null ? { sub: 'after a run' } : {
							tick: { ...pick.tickOf([p.i], p.i), onTick: (ev) => pick.toggle([p.i], ev) },
							out: p.i,
						}),
						onPick: (ev) => { if (p.i !== null) pick.toggle([p.i], ev); },
					});
				}
				if (!filtering) {
					const change = el('button', { type: 'button', className: 'link-btn' }, 'Change these…');
					change.addEventListener('click', () => pick.editPeaks());
					put(el('div', { className: 'trow trow-more', style: `padding-left: ${4 + 2 * 13}px` }, change));
				}
			}
		}

		// A model with no sub-systems has nothing to nest, so it gets neither
		// an indent nor a root row that would say what the title bar says.
		if (!root.deep) { /* nothing but the peaks answered the search */ } else if (root.systems.length) addSystem(root, 1);
		else addChildren(root, 1);

		host.append(tree);
		// Put back once the element is in the document and has a height to
		// scroll within. A selection made elsewhere is still brought into
		// view below, where `chasing` says so; one made here is already in it.
		if (scrolled) tree.scrollTop = scrolled;
		if (hidden) {
			host.append(el('p', { className: 'hint tree-more' },
				`${hidden.toLocaleString()} more ${hidden === 1 ? 'match is' : 'matches are'} `
				+ 'not shown. Narrow the search to see them.'));
		}
		wireKeys(tree, rows, draw, hooks, sel);

		// Exactly one row is in the tab order, and it is the one the eye is
		// already on: the selected block, or failing that the first row.
		const home = rows.find((r) => r.el.classList.contains('is-selected')) ?? rows[0];
		if (home) home.el.tabIndex = 0;
		if (focused) {
			// A row that has gone, as one deleted with a key has, leaves the
			// keyboard to the one that stands in its place.
			const back = rows.find((r) => r.el.dataset.key === focused)
				?? standsFor(before, before.findIndex((r) => r.key === focused), rows) ?? home;
			if (back) {
				for (const r of rows) r.el.tabIndex = -1;
				back.el.tabIndex = 0;
				back.el.focus({ preventScroll: true });
			} else toItsPlace(host);
		} else if (chasing && home?.el.classList.contains('is-selected')) {
			home.el.scrollIntoView({ block: 'nearest' });
		}

		/**
		 * Opens, in place, what a selection made elsewhere is inside of. Of the
		 * folds in `keys` -- the shut ones `revealKeys` gives -- one is drawn,
		 * and the rest are inside it: that one is drawn again where it was,
		 * open, and what it holds after it, by the same hands as a drawing, and
		 * `rows` and `order` take what is drawn where it goes. Drawing every row
		 * of a tree walked open all over a large model, to open one fold, was
		 * most of what a click on the transfer grid cost.
		 *
		 * Not where a drawing has to do it (`foldToOpen` is null): a search's
		 * answer counts its rows, beside a chart the endpoints and the rows of
		 * indices are drawn as well, by kind the blocks are under headings,
		 * and the top level's fold is the whole tree.
		 */
		const foldToOpen = (keys) => {
			if (filtering || pick || state.group || narrowed) return null;
			const drawn = rows.filter((r) => keys.includes(r.key) && nodes.has(r.key));
			if (drawn.length !== 1 || !drawn[0].key) return null;
			return order.some((x) => x.name === drawn[0].key) ? drawn[0] : null;
		};
		const reveal = (keys) => {
			const old = foldToOpen(keys);
			if (!old) return false;
			const index = rows.indexOf(old);
			const place = order.findIndex((x) => x.name === old.key);
			const { node, add } = nodes.get(old.key);
			const focusedHere = old.el === document.activeElement;
			for (const key of keys) state.open.add(key);
			at.el = old.el.nextSibling;
			at.row = index;
			at.order = place;
			old.el.remove();
			rows.splice(index, 1);
			order.splice(place, 1);
			try {
				add(node, old.depth);
			} finally {
				at.el = null;
				at.row = -1;
				at.order = -1;
			}
			if (focusedHere) rows[index]?.el.focus({ preventScroll: true });
			return true;
		};
		drawnTrees.set(host, {
			project, sel, state, rows, tree, shown, reveal, canReveal: (keys) => !!foldToOpen(keys),
		});
	};

	draw();
	// Cleared as well as set: with nothing selected, the next selection is a
	// new one wherever it lands, including on the block just deselected.
	lastRevealed = selection?.name ?? null;
	// An anchor naming a block that has been deleted, renamed or filtered out
	// would make the next shift-click take a range from nowhere.
	if (anchorName && !ed.findBlock(project, anchorName)
		&& !ed.systems(project).includes(anchorName)) anchorName = null;
}

/**
 * What revealing a selected name opens: the sub-systems it is in, and the
 * groups it is filed under at every level on the way -- in the order the
 * drawing opens them.
 */
function revealKeys(project, selected) {
	const keys = [...scopeChain(parentOf(selected))];
	const index = ed.groupIndex(project);
	if (!index.size) return keys;
	const found = ed.findBlock(project, selected);
	const name = ed.isGroupId(selected) ? null : selected;
	if (name) {
		for (const c of ed.containersOf(project, name, index, { block: found?.block ?? null })) {
			if (ed.isGroupId(c)) keys.push(c);
		}
	} else {
		for (const g of ed.groupChain(index, index.get(selected)?.parent ?? null)) keys.push(g);
		const system = ed.groupSystem(selected);
		for (const s of scopeChain(system)) keys.push(s);
		for (const c of system ? ed.containersOf(project, system, index) : []) {
			if (ed.isGroupId(c)) keys.push(c);
		}
	}
	return keys;
}

/**
 * Marks a new selection on the tree as it is drawn, as drawing it again with
 * that selection would: the rows selected, the one the panels describe, the
 * row Tab lands on, and a block selected elsewhere scrolled into view. The
 * rows' handlers read the selection from where this puts it, so a shift-click
 * or a drag after it acts on it.
 *
 * A click changes nothing else the tree shows, and on a sub-system of a
 * thousand rows drawing them all again was most of what a click cost. A new
 * selection in a sub-system or a group that is shut opens it where it is
 * drawn, as revealing it in a drawing would (`reveal`). False, having changed
 * nothing, when this cannot stand in for a drawing: the tree in `host` is not
 * one of this model, or the fold to open is one `reveal` leaves to a drawing
 * -- then the caller draws the tree.
 */
export function markTreeSelection(host, project, selection, picked = null) {
	const t = drawnTrees.get(host);
	if (!t || t.project !== project || !t.tree.isConnected || !host.contains(t.tree)) return false;
	const names = picked ?? (selection?.name ? [selection.name] : []);
	const chasing = !!selection?.name && selection.name !== lastRevealed && names.length <= 1;
	// Inside a fold that is shut, which is opened where it is (`reveal`) or
	// else drawn -- its rows made with the selection they are to show. Shut
	// in the tree, or in a search's answer, whose folds a drawing opens.
	const shut = chasing
		? revealKeys(project, selection.name).filter((key) => !t.state.open.has(key) || !!t.state.searchShut?.has(key))
		: [];
	if (shut.length && !t.canReveal(shut)) return false;
	t.sel.names = names;
	t.sel.set = new Set(names);
	t.sel.selection = selection;
	if (shut.length) t.reveal(shut);
	for (const r of t.rows) {
		if (r.pick == null) continue;
		const on = t.sel.set.has(r.pick);
		r.el.classList.toggle('is-selected', on);
		if (on) r.el.setAttribute('aria-selected', 'true');
		else r.el.removeAttribute('aria-selected');
		if (r.primary) r.el.classList.toggle('is-primary', r.pick === selection?.name);
	}
	// The row Tab lands on, and the scroll, as the drawing leaves them.
	const focused = host.contains(document.activeElement) ? document.activeElement.dataset?.key : null;
	const home = t.rows.find((r) => r.el.classList.contains('is-selected')) ?? t.rows[0];
	for (const r of t.rows) r.el.tabIndex = -1;
	if (home) home.el.tabIndex = 0;
	if (focused) {
		const back = t.rows.find((r) => r.el.dataset.key === focused);
		if (back) {
			for (const r of t.rows) r.el.tabIndex = -1;
			back.el.tabIndex = 0;
		}
	} else if (chasing && home?.el.classList.contains('is-selected')) {
		home.el.scrollIntoView({ block: 'nearest' });
	}
	lastRevealed = selection?.name ?? null;
	return true;
}

/**
 * Marks the sub-system on the diagram on the tree as drawn: the one thing the
 * tree draws from it is which sub-system's row says so (`is-current`). A
 * selection made on the grid in another sub-system takes the diagram there,
 * and the tree was drawn again for that one mark.
 *
 * @returns {boolean} false where there is no drawing of this model to mark,
 *   and the tree is to be drawn
 */
export function markTreeSystem(host, project, system) {
	const t = drawnTrees.get(host);
	if (!t || t.project !== project || !t.tree.isConnected || !host.contains(t.tree)) return false;
	t.shown.system = system;
	for (const r of t.rows) {
		if (r.el.classList.contains('trow-system')) r.el.classList.toggle('is-current', r.key === system);
	}
	return true;
}

function toggle(state, key, want) {
	if (want) state.open.add(key);
	else state.open.delete(key);
}

/**
 * The whole tree and the tree narrowed to the endpoints keep their folds
 * apart. `state.open` is always the folds of the one on screen, so nothing
 * that opens or closes a row needs to know which that is, and `state.away`
 * holds the other's until it is back.
 *
 * Narrowed afresh, it opens onto every endpoint: the star is pressed to see
 * them, not a column of folded sub-systems -- where they are at most
 * `ENDPOINT_ROWS`; past that the column of sub-systems is the way to them,
 * since every one of twelve thousand drawn at once is a page of nothing else.
 * Turned off, or left for a tab
 * where the tree is not the chart's picker, the whole tree comes back folded
 * as it was -- the endpoints' sub-systems are not left open all over it.
 *
 * @param {object} state  the tree's view
 * @param {Set<string>|null} narrowed  the endpoints, while it is narrowed
 * @param {object} project
 */
function foldsFor(state, narrowed, project) {
	if (!!state.narrowed === !!narrowed) return;
	const back = state.away ?? null;
	state.away = state.open;
	// Opened onto them where they are a list to read; more than that, and the
	// sub-systems they are in are the list, each opened where it is.
	state.open = back ?? (narrowed && narrowed.size <= ENDPOINT_ROWS ? openOnto(project, narrowed) : new Set(['']));
	state.narrowed = !!narrowed;
}

/**
 * Every fold back to the top level, for a model just opened: which
 * sub-systems were open is a fact about the one just closed. Narrowed to the
 * endpoints, the tree opens onto the new model's the next time it is shown.
 */
export function resetFolds(state) {
	state.open = new Set(['']);
	state.away = null;
	state.narrowed = false;
	state.searchShut = null;
}

/**
 * Whether the tree's filter asks for anything: a name, kinds, or a pinned
 * answer. `only` is the answer to a structured question, pinned over the list
 * -- see ../domain/queries.js. It filters like the rest, and it counts as
 * filtering, so the tree opens onto what was found rather than leaving it
 * folded away inside closed sub-systems.
 */
function searching(filter) {
	return !!String(filter?.query ?? '').trim()
		|| !!(filter?.kinds && [...filter.kinds].length)
		|| !!filter?.only;
}

/** The names of the blocks under a node of `blockTree`'s answer, at any depth. */
function namesIn(node, into = []) {
	for (const b of node.blocks) into.push(b.name);
	for (const s of node.systems) namesIn(s, into);
	for (const g of node.groups ?? []) namesIn(g, into);
	return into;
}

/** Whether a block, a sub-system or a group is in `blockTree`'s answer. */
function treeHolds(node, name) {
	return node.path === name || node.id === name
		|| node.blocks.some((b) => b.name === name)
		|| node.systems.some((s) => treeHolds(s, name))
		|| (node.groups ?? []).some((g) => treeHolds(g, name));
}

/**
 * Every fold of a search's answer shut, each with the matches it holds, as
 * `expanded` keeps one shut by hand: what Collapse makes of the answer. The
 * top level's fold is one of them, as Collapse shuts it in the tree; the kind
 * headings are, where the blocks are grouped by type.
 */
function answerShut(root, group) {
	const shut = new Map();
	const add = (node, key) => {
		shut.set(key, new Set(namesIn(node)));
		if (group) {
			for (const b of node.blocks) {
				const heading = groupKey(key, b.collection);
				if (!shut.has(heading)) shut.set(heading, new Set());
				shut.get(heading).add(b.name);
			}
		}
		for (const s of node.systems) add(s, s.path);
		for (const g of node.groups ?? []) add(g, g.id);
	};
	add(root, root.path);
	return shut;
}

/**
 * Folds that show every one of these blocks: the sub-systems down to each,
 * and the heading of its kind for when the blocks are grouped by type.
 */
function openOnto(project, names) {
	const open = new Set(['']);
	for (const name of names) {
		const found = ed.findBlock(project, name);
		if (!found) continue;
		const system = parentOf(name);
		for (const s of scopeChain(system)) open.add(s);
		open.add(groupKey(system, found.collection));
	}
	return open;
}

/**
 * The box that puts a row on the chart. `tick` is `{ state, look, onTick }`:
 * `all`, `some` or `none` of the row's series charted, and for a row that is
 * one series on the chart, the look of its line, which the box then shows.
 *
 * Out of the tab order, like everything else inside a row: the row is what
 * the keyboard is on, and Space on it ticks this.
 */
function tickBox(tick) {
	const b = el('button', {
		type: 'button',
		className: `ttick is-${tick.state}`,
		tabIndex: -1,
		'aria-pressed': tick.state === 'some' ? 'mixed' : String(tick.state === 'all'),
		'aria-label': tick.state === 'all' ? 'On the chart: take it off' : 'Put it on the chart',
	});
	// One series on the chart: its line, painted now if the chart has drawn it
	// and once it has otherwise.
	if (tick.single && tick.state === 'all') {
		const sw = el('span', { className: 'series-swatch ttick-swatch' });
		b.append(tick.look ? paintSwatch(sw, tick.look) : sw);
	}
	b.addEventListener('click', (ev) => {
		ev.stopPropagation();
		tick.onTick(ev);
	});
	// A double-click on the box is two ticks, not a request for the block's
	// settings, which is what a double-click on its row is.
	b.addEventListener('dblclick', (ev) => ev.stopPropagation());
	return b;
}

/** The star on a block that is, or could be, one of the model's endpoints. */
function starButton(star) {
	const b = el('button', {
		type: 'button',
		className: `tstar${star.on ? ' is-on' : ''}`,
		tabIndex: -1,
		'aria-pressed': String(!!star.on),
		'aria-label': star.on ? 'An endpoint: take it off the list' : 'Make it an endpoint',
		title: star.on ? 'One of the model’s endpoints — click to take it off the list'
			: 'Make it one of the model’s endpoints',
	}, star.on ? '★' : '☆');
	b.addEventListener('click', (ev) => {
		ev.stopPropagation();
		star.onStar();
	});
	b.addEventListener('dblclick', (ev) => ev.stopPropagation());
	return b;
}

/**
 * Which row a shift-click counts from. Remembered across redraws, since every
 * click redraws the tree, and cleared when it names a row that has gone.
 */
let anchorName = null;

/**
 * What a click on a block row does to the selection.
 *
 * The list conventions, which are richer than the diagram's: plain replaces,
 * the platform modifier adds and removes one, and shift takes everything
 * between the last row clicked and this one -- in the order the tree draws
 * them, which is the only order "between" can mean here.
 */
function choose(b, ev, order, pickedNames, hooks) {
	const names = order.map((x) => x.name);
	const at = names.indexOf(b.name);
	const one = { kind: b.kind, name: b.name };

	// Reached from the keyboard as well, where the modifiers come off a
	// KeyboardEvent, and from Enter with none at all.
	if (ev?.shiftKey && anchorName && anchorName !== b.name) {
		const from = names.indexOf(anchorName);
		if (from >= 0 && at >= 0) {
			const [a, z] = from < at ? [from, at] : [at, from];
			// The anchor stays where it was, so shift-clicking again from the
			// same starting point grows and shrinks one range rather than
			// walking off across the tree.
			hooks.onSelect?.(one, names.slice(a, z + 1));
			return;
		}
	}

	if (ev?.metaKey || ev?.ctrlKey) {
		const next = new Set(pickedNames);
		if (next.has(b.name)) next.delete(b.name);
		else next.add(b.name);
		anchorName = b.name;
		// Taking the last one out leaves nothing selected, which is what
		// Escape does and what clicking it off should do too.
		if (!next.size) { hooks.onSelect?.(null, []); return; }
		// The one just clicked leads, unless it was the one removed.
		const lead = next.has(b.name)
			? one
			: (() => {
				const first = order.find((x) => next.has(x.name));
				return first ? { kind: first.kind, name: first.name } : null;
			})();
		hooks.onSelect?.(lead, [...next]);
		return;
	}

	anchorName = b.name;
	hooks.onSelect?.(one, [b.name]);
}

/**
 * Dragging rows out of the tree and into a sub-system.
 *
 * The browser's own drag rather than pointer events, as the diagram uses:
 * a list is what HTML drag-and-drop is for, and it brings the drag image, the
 * cursor and -- the one that matters in a tree of nine hundred rows -- the
 * automatic scrolling of the box the pointer is near the edge of.
 *
 * What is being dragged is kept here rather than read back out of the
 * DataTransfer, because the payload is deliberately unreadable during
 * `dragover`: a drop target is told the *kinds* of data on offer and not their
 * values, so whether a drop is allowed cannot be decided from it.
 */
let dragging = null;

/**
 * The blocks being dragged out of the tree right now, by qualified name; none
 * when nothing is. For a drop target elsewhere on the page -- the App
 * designer's page takes a parameter as a slider over it -- which cannot read
 * the payload until the drop, for the reason above.
 */
export function draggedNames() {
	return dragging ? [...dragging] : [];
}

function wireDrag(node, spec) {
	node.draggable = true;
	node.addEventListener('dragstart', (ev) => {
		dragging = spec.onDragStart() ?? [];
		if (!dragging.length) { ev.preventDefault(); return; }
		node.classList.add('is-dragging');
		ev.dataTransfer.effectAllowed = 'move';
		// Text, so that dragging out of the window at least yields the names
		// rather than nothing.
		ev.dataTransfer.setData('text/plain', dragging.join('\n'));
	});
	node.addEventListener('dragend', () => {
		dragging = null;
		node.classList.remove('is-dragging');
		for (const el2 of node.closest('.tree')?.querySelectorAll('.is-drop') ?? []) {
			el2.classList.remove('is-drop');
		}
	});
}

function wireDrop(node, spec) {
	const allowed = () => !!dragging?.length && (spec.canDrop?.(dragging) ?? true);
	node.addEventListener('dragover', (ev) => {
		if (!allowed()) return;
		// Only a target that has called preventDefault will take a drop, so
		// this is both "yes" and "show the move cursor".
		ev.preventDefault();
		ev.dataTransfer.dropEffect = 'move';
		node.classList.add('is-drop');
	});
	node.addEventListener('dragenter', (ev) => { if (allowed()) ev.preventDefault(); });
	node.addEventListener('dragleave', () => node.classList.remove('is-drop'));
	node.addEventListener('drop', (ev) => {
		ev.preventDefault();
		node.classList.remove('is-drop');
		const names = dragging;
		dragging = null;
		if (names?.length) spec.onDrop(names);
	});
}

/**
 * The two buttons that save a great deal of clicking.
 *
 * `Group by type` used to be here too. It sits beside `All kinds` now, in the
 * search above -- the two are the same kind of control, each saying how the
 * list below is to be arranged, and they read as a pair rather than as one
 * setting in the search and another in the tree.
 *
 * Built for the row of Add tabs on the tree's top edge (see `addTabs` in
 * ./app.js), at its left, where that row has room. They were a row of their
 * own between the tabs and the tree, which lifted the tabs off the edge they
 * are drawn to stand on as soon as a model had a sub-system.
 *
 * Beside a chart a star follows them, which shows only the endpoints
 * (`endpointsToggle`) -- in a model with no sub-systems as well, where it is
 * the only one of the three.
 *
 * While a search is on they fold its answer, whose folds are its own (see
 * `expanded` in `renderBlockTree`), and leave the tree's as they were.
 *
 * @param {object} project
 * @param {{open: Set<string>, group: boolean, endpoints?: boolean}} state
 *   the tree's view, as `renderBlockTree` is handed it
 * @param {() => void} redraw  draws the tree again
 * @param {object|null} [filter]  the tree's filter, for the group headings
 *   Expand all opens when the tree is grouped by kind
 * @param {boolean} [picking]  whether the tree is the chart's picker, which
 *   is where its rows have stars
 * @returns {HTMLElement|null} null when there is nothing to expand or narrow
 */
export function treeTools(project, state, redraw, filter = null, picking = false) {
	const paths = ed.systems(project);
	// Nothing to expand and nothing to narrow: no buttons.
	if (!paths.length && !picking) return null;
	const bar = el('span', { className: 'tree-tools' });
	if (picking && !paths.length) {
		bar.append(endpointsToggle(state, redraw));
		return bar;
	}
	const answer = searching(filter);
	const all = el('button', {
		className: 'ghost tree-btn', type: 'button',
		title: answer ? 'Open every sub-system holding a match' : 'Open every sub-system',
	}, 'Expand all');
	all.addEventListener('click', () => {
		if (answer) {
			state.searchShut = new Map();
			redraw();
			return;
		}
		state.open = new Set(['', ...paths]);
		if (state.group) {
			const root = ed.blockTree(project, filter ?? {}, { group: true });
			const add = (n) => {
				for (const b of n.blocks) state.open.add(groupKey(n.path, b.collection));
				n.systems.forEach(add);
			};
			add(root);
		}
		redraw();
	});
	const none = el('button', {
		className: 'ghost tree-btn', type: 'button',
		title: answer ? 'Close every sub-system holding a match' : 'Close every sub-system',
	}, 'Collapse');
	none.addEventListener('click', () => {
		// The answer as the search gives it, before the star beside this
		// narrows it to the endpoints: shut with more than it shows, a fold
		// stays shut when the star is turned off.
		if (answer) state.searchShut = answerShut(ed.blockTree(project, filter, { group: state.group, groups: true }), state.group);
		else state.open = new Set();
		redraw();
	});
	bar.append(all, none);
	if (picking) bar.append(endpointsToggle(state, redraw));
	return bar;
}

/**
 * The star beside Collapse: filled, the tree shows only the endpoints -- the
 * blocks whose own star is filled -- and the sub-systems they are in; empty,
 * every block. The same two glyphs a block's star is drawn with, so the one
 * over the tree reads as "the filled ones".
 *
 * A way of looking, like Group by type, so it stays as it was left across
 * tabs and models, and changes nothing in the model.
 */
function endpointsToggle(state, redraw) {
	const on = !!state.endpoints;
	const b = el('button', {
		className: `ghost tree-btn tree-star${on ? ' is-on' : ''}`, type: 'button',
		'aria-pressed': String(on),
		'aria-label': 'Only the endpoints',
		title: on
			? 'Showing only the endpoints and the sub-systems they are in — click to show every block'
			: 'Show only the endpoints and the sub-systems they are in',
	}, on ? '★' : '☆');
	// The search rebuilds this row on every redraw, and gives the keyboard
	// back to whatever carries one of these.
	b.dataset.chip = 'endpoints';
	b.addEventListener('click', () => {
		state.endpoints = !on;
		// Every time it is turned on it opens onto every endpoint, rather
		// than onto however its own folds were last left.
		if (!on) state.away = null;
		redraw();
	});
	return b;
}

/**
 * Arrow-key navigation, as a tree is expected to have.
 *
 * Down and up walk the rows actually on screen; right opens a node or steps
 * into it, left closes it or steps back out to whatever holds it. That is the
 * ARIA tree pattern, and with a few hundred rows in front of you it beats the
 * mouse comfortably.
 */
function wireKeys(tree, rows, draw, hooks, sel) {
	const move = (from, to, extend = false) => {
		if (!rows[to]) return;
		rows[from].el.tabIndex = -1;
		rows[to].el.tabIndex = 0;
		// Focused before the selection is touched, so that the redraw the
		// selection causes knows which row to give focus back to.
		rows[to].el.focus();
		// Shift with an arrow grows the selection as it goes, which is what a
		// list does. A group heading is not a thing that can be selected;
		// a sub-system is, and comes along like any other row.
		if (extend && rows[to].selectable) rows[to].onPick({ shiftKey: true });
	};
	tree.addEventListener('keydown', (e) => {
		const i = rows.findIndex((r) => r.el === document.activeElement);
		if (i < 0 || isRunKey(e)) return;
		const r = rows[i];
		switch (e.key) {
			case 'ArrowDown': move(i, i + 1, e.shiftKey); break;
			case 'ArrowUp': move(i, i - 1, e.shiftKey); break;
			case 'Home': move(i, 0); break;
			case 'End': move(i, rows.length - 1); break;
			case 'ArrowRight':
				if (r.expandable && !r.open) r.onOpen(true);
				else move(i, i + 1);
				break;
			case 'ArrowLeft':
				if (r.expandable && r.open) {
					r.onOpen(false);
				} else {
					for (let k = i - 1; k >= 0; k--) {
						if (rows[k].depth < r.depth) { move(i, k); break; }
					}
				}
				break;
			case 'Enter':
				r.onPick(e);
				break;
			case ' ':
				// Beside a chart, Space ticks the row's box, as it does a
				// checkbox; Enter still selects.
				if (r.tick) r.tick.onTick(e);
				else r.onPick(e);
				break;
			case 'Delete':
			case 'Backspace':
				// The same key the diagram uses, on the same selection. The
				// menu offers it too, but with several rows picked in the tree
				// the key is what a hand reaches for.
				hooks.onDelete?.();
				break;
			case 'Escape':
				// Taken where it does something, as on the diagram: with nothing
				// selected it is for what is open beside the tree.
				if (!sel.set.size && !sel.selection) return;
				hooks.onSelect?.(null, []);
				break;
			case '*': {
				// The tree-pattern shortcut: open every sibling at this level,
				// as one redraw rather than one per row -- each by its own
				// row's hand, so in a search's answer it is the answer's folds.
				for (const s of rows) if (s.depth === r.depth && s.expandable) s.onOpen(true, false);
				draw();
				break;
			}
			default:
				return;
		}
		e.preventDefault();
	});
}
