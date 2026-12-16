/* ==========================================================================
   RADIONUCLIDE DECAY CHAINS (rdc.html): THE ELEMENT LIST AND THE SEARCH

   The list of elements and their radionuclides (jstree), which the chain on
   show is chosen from; the search field over it, with its list of
   suggestions (jQuery UI's autocomplete); and an element's box. Loaded last:
   building the list is what starts the page, by choosing U-238 and then
   reading the database kept from the last visit. The map of the page's
   scripts is in rdc.js.
   ========================================================================== */

/** The element list. */
function elementTree() {
    return $('#tree').jstree(true);
}

/* The kinds of element, as rndatatree.js names them, and the colour of
   each: its icon in the list and the edge of its box. */
var ELEMENT_COLOURS = {
    Alkali_metal: 'rgb(0,128,0)',
    Alkaline_earth_metal: 'rgb(86,0,36)',
    Transition_metal: 'rgb(98,50,236)',
    Post__transition_metal: 'rgb(34,119,84)',
    Metalloid: 'rgb(148,87,0)',
    Reactive_nonmetal: 'rgb(0,96,240)',
    Noble_gas: 'rgb(255,231,235)',
    Lanthanide: 'rgb(0,51,85)',
    Actinide: 'rgb(199,50,0)',
    Unknown_properties: 'rgb(111,103,79)',
};

/* An element's icon in the list: a coloured SVG as a data URI. */
function makeElementIcon(color) {
    return 'data:image/svg+xml,' + encodeURIComponent(
        "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 512 512'>" +
        "<path fill='" + color + "' d='M338.3 214.9l49.7-58.4c-12.8-6.6-23.9-16-32.4-27.6l-49.7 58.4c-15.2-8.4-32.8-13.3-51.4-13.3-23.9 0-45.9 7.9-63.7 21.2l-21.4-18.6c-6.1 13.1-15.8 24.3-27.9 32.1l21 18.2c-9.2 15.7-14.5 34-14.5 53.5 0 19.8 5.4 38.3 14.9 54.2l-14.3 13c11.6 8.3 21.4 19.1 28.6 31.5l14.3-13c17.7 13 39.5 20.7 63 20.7 21.2 0 41-6.3 57.6-17l10.3 10.5c7.1-12.5 17.7-22.9 30.4-29.7l-10.2-10.5c11.6-17 18.4-37.6 18.4-59.7 0-24.7-8.5-47.5-22.7-65.6z'/>" +
        "<path fill='" + color + "' d='M172.2 410.5c-10-44.8-54.6-73.2-99.5-63.2-44.8 10-73.2 54.6-63.2 99.5C17.9 484.6 52.1 512 90.8 512c6.1 0 12.2-.7 18.1-2C153.8 500 182.2 455.4 172.2 410.5z'/>" +
        "<path fill='" + color + "' d='M442.8 390.6c-7.4-14.3-19.9-24.9-35.3-29.8-15.4-4.9-31.7-3.6-46.1 3.8-14.3 7.4-24.9 19.9-29.9 35.3-4.9 15.4-3.6 31.7 3.8 46.1 7.4 14.3 19.9 24.9 35.3 29.8 6 1.9 12.2 2.8 18.5 2.8 9.5 0 19-2.3 27.6-6.7C446.4 456.7 458.1 420.2 442.8 390.6z'/>" +
        "<path fill='" + color + "' d='M429.4 0c-41.4 0-75.1 33.7-75.1 75.1s33.7 75.1 75.1 75.1 75.1-33.7 75.1-75.1S470.8 0 429.4 0z'/>" +
        "<path fill='" + color + "' d='M99.7 84c-33.3 0-60.4 27.1-60.4 60.4s27.1 60.4 60.4 60.4 60.4-27.1 60.4-60.4S133 84 99.7 84z'/>" +
        "</svg>"
    );
}

// ── Sorting ──────────────────────────────────────────────────────────────────
var Asort = false;
/* The label reports the order the list is in, not the one the button would
   switch to — a control that names its own effect reads as a statement about
   the current state to half the people who see it. */
function renderSortState() {
    const toggle = document.getElementById('sortToggle');
    toggle.setAttribute('aria-pressed', Asort ? 'true' : 'false');
    document.getElementById('sortLabel').textContent = Asort ? 'A\u2013Z' : 'By number';
    toggle.title = Asort
        ? 'Sorted alphabetically \u2014 switch to atomic number'
        : 'Sorted by atomic number \u2014 switch to alphabetical';
}

function togglesort() {
    Asort = !Asort;
    renderSortState();
    elementTree().refresh();
}

// ── Putting the list away ────────────────────────────────────────────────────
/*
  Below the narrow screens' width the list is laid over the graph instead of
  beside it, so having it open means the graph cannot be seen at all. The
  graph's container changes size without the window changing, and cytoscape
  only listens to the window, so it is told once the panel has finished
  moving.
*/
function setTreeCollapsed(collapsed, moveFocus) {
    if (document.body.classList.contains('tree-collapsed') === collapsed) return;
    document.body.classList.toggle('tree-collapsed', collapsed);
    /* One button hides it from inside, the other brings it back from outside;
       only one of the two is ever on screen. */
    const show = document.getElementById('treeShow');
    [document.getElementById('treeToggle'), show].forEach(function (button) {
        button.setAttribute('aria-expanded', collapsed ? 'false' : 'true');
    });
    /* Only when the person asked for it: moving focus after they picked a
       nuclide would take it off what they were reading. */
    if (moveFocus && collapsed) show.focus({ preventScroll: true });
    window.setTimeout(graphBoxChanged, 220);
}

function toggleTree() {
    setTreeCollapsed(!document.body.classList.contains('tree-collapsed'), true);
}

/*
  Where the list is laid over the graph, it starts out of the way. The page
  chooses U-238 for itself, and the chain it draws is the thing worth seeing;
  opening on a list of every element with the answer hidden behind it made
  choosing U-238 for you pointless. Set before jstree renders, so the list
  never appears and then leaves.
*/
if (isNarrowScreen()) setTreeCollapsed(true, false);

// ── Choosing from the list ───────────────────────────────────────────────────
/*
  Only a selection a person made is a request to see the chain. Two are not:
  the page choosing U-238 once the tree has loaded, and the selection jstree
  restores after re-sorting the list; both reach the same handler as a tap.

  jstree passes on the event that caused a tap or a key press, and nothing
  for a selection made without one, which tells them apart. The search field
  selects on the person's behalf, with no event of its own to hand over, so
  it says so.
*/
var treeSelectionIsUsers = false;
function userChoseFromTree(data) {
    if (treeSelectionIsUsers) { treeSelectionIsUsers = false; return true; }
    return !!(data && data.event);
}

/* The node of the list a text names: its id, its text in any case, or a
   nuclide written another way (nuclideName). */
function findExactTreeNode(tree, value) {
    var query = String(value || '').trim();
    if (!query) return null;
    var node = tree.get_node(query);
    if (node && node.id !== '#') return node;
    var flatNodes = tree.get_json('#', { flat: true });
    var byText = function (text) {
        var normalized = String(text).toLocaleLowerCase();
        var exactMatch = flatNodes.find(function (candidate) {
            return candidate.id !== '#' && String(candidate.text || '').trim().toLocaleLowerCase() === normalized;
        });
        return exactMatch ? tree.get_node(exactMatch.id) : null;
    };
    return byText(query) || byText(nuclideName(query) || '') || null;
}

/*
  The element list's name for a nuclide written another way: 238U, U238,
  Co 60, 99mTc. With ENSDF a bare m means the longest-lived isomer, as on the
  Chart of Nuclides: Am-242m is Am-242m1, the 141-year one. null where the
  text names no nuclide.
*/
function nuclideName(text) {
    var q = ENSDF_CORE && ENSDF_CORE.parseQuery(text);
    if (!q || !q.a || !(q.z > 0)) return null;
    if (DB.ensdf) {
        var nuc = DB.ensdf.idx.get(q.z, q.a);
        if (!nuc) return null;
        var k = ENSDF_CORE.stateForLabel(nuc, q.iso);
        return k < 0 ? null : RE.nameOf(q.z, q.a, k, nuc);
    }
    return ENSDF_CORE.ELEMENTS[q.z][0] + '-' + q.a + q.iso;
}

/*
  Choose what a text names in the list, the way a tap on it would: its
  element opened, the other elements closed (unless told otherwise), and the
  search field emptied (unless told to keep it). false where it names
  nothing.
*/
function selectExactTreeNode(value, options) {
    var tree = elementTree();
    if (!tree) return false;
    var target = findExactTreeNode(tree, value);
    if (!target) return false;
    options = options || {};
    tree.search(''); tree.show_all(); tree.deselect_all(true);
    if (options.closeOtherBranches !== false) tree.close_all();
    target.parents.slice().reverse().forEach(function (parentId) {
        if (parentId !== '#') tree.open_node(parentId);
    });
    treeSelectionIsUsers = options.userInitiated === true;
    tree.select_node(target.id);
    if (options.preserveInput !== true) {
        SEARCH_FIELD.value = '';
        searchFieldSet();
    }
    return true;
}

// ── The search ───────────────────────────────────────────────────────────────
/*
  A name typed in full is chosen at once and stays in the field; anything
  else is looked for in the element list after a pause. Enter, or leaving
  the field, chooses what it holds and empties it, or looks for it where it
  names nothing; Escape empties it.

  The list of suggestions under the field sets the field itself, as the
  arrow keys walk it, as an entry is chosen and as Escape gives back what
  was typed, and so does choosing from the list (which empties it); neither
  raises an input event. They say so (searchFieldSet), and the field is read
  as though typed once the event that set it is over -- by then the
  suggestions have had their say about a key the page heard first.
*/
var SEARCH_FIELD = document.getElementById('search-input');
var SEARCH_PAUSE = 200;
var searchTimer = 0;
var searchRead = '';     // what the field held when it was last read
var searchChosen = '';   // what was last chosen from it

function searchLater(query) {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(function () { elementTree().search(query); }, SEARCH_PAUSE);
}

/* The name the field holds, chosen: false where it names nothing, or was
   just chosen. */
function chooseFromField(keepField) {
    var value = SEARCH_FIELD.value;
    if (!value || value === searchChosen) return false;
    if (!selectExactTreeNode(value, { preserveInput: keepField, userInitiated: true })) return false;
    searchChosen = value;
    searchRead = value;
    clearTimeout(searchTimer);
    return true;
}

/* What the field holds, taken as typed. */
function takeSearchField() {
    searchRead = SEARCH_FIELD.value;
    searchChosen = '';
    clearTimeout(searchTimer);
    if (!chooseFromField(true)) searchLater(searchRead);
}

/* What the field holds, if it is not what was last read. */
function readSearchField() {
    if (SEARCH_FIELD.value !== searchRead) takeSearchField();
}

function searchFieldSet() {
    if (document.activeElement === SEARCH_FIELD) setTimeout(readSearchField, 0);
}

function commitSearchField() {
    clearTimeout(searchTimer);
    searchChosen = '';
    if (!chooseFromField(false)) elementTree().search(SEARCH_FIELD.value);
}

function wireSearchField() {
    searchRead = SEARCH_FIELD.value;
    SEARCH_FIELD.addEventListener('focus', function () { searchRead = SEARCH_FIELD.value; });
    SEARCH_FIELD.addEventListener('input', takeSearchField);
    SEARCH_FIELD.addEventListener('change', commitSearchField);
    SEARCH_FIELD.addEventListener('blur', readSearchField);
    /* Before the suggestions' own keys: they are set up once the page is. */
    SEARCH_FIELD.addEventListener('keydown', function (event) {
        if (event.key === 'Enter') {
            event.preventDefault();
            commitSearchField();
        } else if (event.key === 'Escape') {
            clearTimeout(searchTimer);
            searchChosen = '';
            searchRead = '';
            SEARCH_FIELD.value = '';
            elementTree().search('');
        }
    });
}

/* The suggestions: every nuclide of the element list under its element, and
   then the elements (searchSource). */
$(function () {
    $.widget('custom.catcomplete', $.ui.autocomplete, {
        _create: function () {
            this._super();
            this.widget().menu('option', 'items', '> :not(.ui-autocomplete-category)');
        },
        _renderMenu: function (ul, items) {
            var that = this;
            var currentCategory = '';
            $.each(items, function (index, item) {
                if (item.category != currentCategory) {
                    /* Built as a node with .text() rather than concatenated into
                       an HTML string: the category comes from the nuclide data
                       file, and string concatenation into .append() is the
                       pattern the jQuery XSS advisories are about. */
                    ul.append($('<li>').addClass('ui-autocomplete-category').text(item.category));
                    currentCategory = item.category;
                }
                var li = that._renderItemData(ul, item);
                if (item.category) li.attr('aria-label', item.category + ' : ' + item.label);
            });
        },
        /* The field set by the widget, which raises no input event for it. */
        _value: function () {
            var value = this._superApply(arguments);
            if (arguments.length) this._trigger('valueset');
            return value;
        },
    });
    $(SEARCH_FIELD).catcomplete({
        delay: 0,
        source: searchSource(activeTree()),
        select: function (event, ui) {
            elementTree().show_all();
            elementTree().search(ui.item.value);
        },
        valueset: searchFieldSet,
    });
});

// ── An element's box ─────────────────────────────────────────────────────────
/** Put the element information away. */
function hideElementInformation() {
    document.getElementById('info').classList.remove('show');
}

/* The small periodic table in an element's box, the element in red. */
function periodicTable(Z) {
    var NS = 'http://www.w3.org/2000/svg';
    var svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', '.9 .9 18.1 9.5');
    svg.setAttribute('fill', '#999999');
    PERIODIC_CELLS.forEach(function (cell) {
        var rect = document.createElementNS(NS, 'rect');
        rect.setAttribute('x', cell[0]);
        rect.setAttribute('y', cell[1]);
        rect.setAttribute('width', '.90');
        rect.setAttribute('height', '.90');
        if (cell[2] === Number(Z)) rect.setAttribute('fill', 'red');
        svg.appendChild(rect);
    });
    /* From the table to the rows of lanthanides and actinides under it. */
    [['2.9', '6', '4', '8.3'], ['2.9', '7.9', '4', '10.1']].forEach(function (ends) {
        var line = document.createElementNS(NS, 'line');
        line.setAttribute('x1', ends[0]);
        line.setAttribute('y1', ends[1]);
        line.setAttribute('x2', ends[2]);
        line.setAttribute('y2', ends[3]);
        line.setAttribute('stroke', '#999999');
        line.setAttribute('stroke-width', '.2%');
        svg.appendChild(line);
    });
    return svg;
}

function renderElementInformation(container, node, a) {
    container.replaceChildren();
    /* The box covers the list it was opened from, so it has to carry its own
       way out rather than relying on selecting something else. */
    var close = document.createElement('button');
    close.type = 'button';
    close.className = 'info-close';
    close.title = 'Close';
    close.setAttribute('aria-label', 'Close element information');
    close.textContent = '\u00d7';
    close.addEventListener('click', hideElementInformation);
    container.appendChild(close);
    var table = document.createElement('table');
    table.className = 'element-info-table';
    function row(cells) {
        var tr = document.createElement('tr');
        cells.forEach(function (c) { tr.appendChild(c); });
        table.appendChild(tr);
        return tr;
    }
    function cell(tag, text, className, colspan) {
        var e = document.createElement(tag);
        if (className) e.className = className;
        if (colspan) e.colSpan = colspan;
        if (text !== undefined) e.textContent = text;
        return e;
    }
    /* The prose and the electron configuration carry <sub> and <sup>; through
       textContent those read as literal tags in the middle of a sentence. */
    function markupCell(className, colspan, markup) {
        var e = cell('td', undefined, className, colspan);
        e.appendChild(kvotSanitizeHtml(markup));
        return e;
    }
    function labelled(label, value) { row([cell('th', label, null, 2), cell('td', value)]); }

    var z = cell('td');
    var zb = document.createElement('b');
    zb.className = 'elem-Z';
    zb.textContent = a.Z;
    z.appendChild(zb);
    var weight = cell('td', String(a.weight || '').replace('–', ''), 'elem-weight');
    var periodic = cell('td', undefined, 'elem-pt');
    periodic.rowSpan = 4;
    periodic.appendChild(periodicTable(a.Z));
    row([z, weight, periodic]);
    var symbol = cell('td', undefined, null, 2), sb = document.createElement('b');
    sb.className = 'elem-symbol';
    sb.textContent = a.symbol;
    symbol.appendChild(sb);
    row([symbol]);
    row([cell('td', node.text, 'elem-name', 2)]);
    row([cell('td', a.type, 'elem-type', 2)]);
    row([markupCell('elem-info', 3, a.info)]);
    row([markupCell('elem-discovery', 3, 'Discovered ' + a.year + ' by ' + a.discoverer + '. ' + a.note)]);
    labelled('Origin of name', a.origin_name);
    labelled('Atomic mass', a.weight + ' g/mol');
    var phase = cell('td', a.phase);
    phase.className = String(a.phase || '').replace(' (expected)', '');
    row([cell('th', 'Standard state', null, 2), phase]);
    row([cell('th', 'Electron configuration', null, 2), markupCell(null, 0, a.electron)]);
    labelled('Oxidation states', a.oxi);
    labelled('Electronegativity (Pauling)', a.electro);
    labelled('Atomic radius (van der Waals)', a.radius + ' pm');
    labelled('Ionization energy', a.ion + ' eV');
    labelled('Electron affinity', a.affin + ' eV');
    labelled('Melting point', a.melting + '°C');
    labelled('Boiling point', a.boiling + '°C');
    labelled('Specific heat capacity', a.heat + ' J/g·K');
    labelled('Density', a.density + ' g/cm³');
    labelled("Abundance (Earth's crust)", a.abundance + ' mg/kg');
    labelled('Block', a.block);
    labelled('Origin', a.origin);
    container.appendChild(table);
}

document.addEventListener('DOMContentLoaded', function () {
    document.getElementById('sortToggle').addEventListener('click', togglesort);
    renderSortState();
    document.getElementById('treeToggle').addEventListener('click', toggleTree);
    document.getElementById('treeShow').addEventListener('click', toggleTree);
    wireSearchField();
});

// ── The list ─────────────────────────────────────────────────────────────────
var TREE_TYPES = { radioisotope: { icon: 'radioisotope' } };
Object.keys(ELEMENT_COLOURS).forEach(function (type) {
    TREE_TYPES[type] = { icon: makeElementIcon(ELEMENT_COLOURS[type]) };
});

$('#tree').jstree({
    'core': {
        'multiple': false,
        'data': activeTree()
    },
    'types': TREE_TYPES,
    plugins: ['search', 'types', 'themes', 'sort'],
    'search': {
        'case_sensitive': false,
        'show_only_matches': false,
    },
    /* The elements by atomic number, or by name; each one's nuclides by name,
       numbers in order (H-3 before H-10). */
    'sort': function (a, b) {
        const nodeA = this.get_node(a), nodeB = this.get_node(b);
        if (!nodeA || !nodeB) return 0;
        const ai = isNuclideNode(nodeA), bi = isNuclideNode(nodeB);
        if (ai && bi) return nodeA.text.localeCompare(nodeB.text, undefined, { numeric: true });
        if (ai !== bi) return ai ? 1 : -1;
        if (Asort) return nodeA.text.localeCompare(nodeB.text);
        const za = Number(nodeA.a_attr && nodeA.a_attr.Z), zb = Number(nodeB.a_attr && nodeB.a_attr.Z);
        return (za - zb) || nodeA.text.localeCompare(nodeB.text);
    },
}).on('changed.jstree', function (e, data) {
    /* Read once per change, whatever the selection turns out to be: the flag
       is spent here even when an element rather than a nuclide was picked, so
       it cannot survive into the next change. */
    var chosenByUser = userChoseFromTree(data);
    elementTree().show_all();
    elementTree().search('');
    var node = data.instance.get_node(data.selected[0]);
    var infodiv = document.getElementById('info');
    /* Spent here too: only the selection it was meant for draws with it. */
    var keep = redrawKeep && node && redrawKeep.name === node.text ? redrawKeep : null;
    redrawKeep = null;

    if (node && isNuclideNode(node)) {
        infodiv.classList.remove('show');
        /* Choosing a nuclide is a request to see its chain, which on a phone
           is behind the list that was just used to choose it. */
        if (chosenByUser && isNarrowScreen()) setTreeCollapsed(true, false);
        drawChain(node.text, keep);
    } else {
        CY.elements().remove();
        CHAIN_RECORDS = DB.ensdf ? new Map() : null;
        if (node) {
            renderElementInformation(infodiv, node, node.a_attr);
            infodiv.style.setProperty('--element-colour', ELEMENT_COLOURS[node.type]);
            infodiv.classList.add('show');
        }
    }
    runAndUpdateChart();
}).on('search.jstree', function (event, data) {
    /* Nothing found for what was asked: an empty list says so. */
    if (!(data.nodes || []).length && String(data.str || '').trim()) elementTree().hide_all();
    else elementTree().show_all();
}).on('clear_search.jstree', function () {
    /* Nothing asked any more -- Escape, or the field emptied -- so the whole
       list again. An empty search is not a search to jstree: it clears the
       last one, and raises this rather than search.jstree. */
    elementTree().show_all();
}).on('loaded.jstree', function () {
    /* While another database is read the list is empty, and what it is to
       show is chosen once it is not. */
    if (!dbLoading && !selectExactTreeNode('U-238')) showUserError('The default radionuclide U-238 could not be found in the tree.');
    startDatabases();
}).on('refresh.jstree', afterTreeRefresh);
