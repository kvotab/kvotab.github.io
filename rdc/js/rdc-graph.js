/* ==========================================================================
   RADIONUCLIDE DECAY CHAINS (rdc.html): THE CHAIN DRAWN

   The decay chain as a graph (cytoscape): a circle for each member, filled
   to its share of what the chart shows, and arrows that keep clear of the
   circles; zooming, by the buttons at its foot too; going from member to
   member by the arrow keys; and a nuclide's menu, by a right-click or a tap,
   with its initial inventory and its line in the chart. The map of the
   page's scripts is in rdc.js.
   ========================================================================== */

// ── The circles ──────────────────────────────────────────────────────────────
var SVG_DATA = 'data:image/svg+xml;charset=utf-8,';
var EMPTY_IMAGE = SVG_DATA + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg"></svg>');
var FISSION_SIZE = 10;
/* A circle's border, as drawn and as given back when the pointer leaves it. */
var NUCLIDE_BORDER = 2;

/*
  A nuclide's circle is drawn from two pictures: the fill (index 0) and the
  label (index 1). They used to be one picture holding the level, so every new
  level was a new image, and cytoscape draws a circle whose image has not
  decoded yet without it — no fill and no text for a frame. Moving the pointer
  along the chart changes every level many times a second, which made the whole
  chain blink. Now neither picture depends on the level: the fill is one
  picture per theme that the level slides up and down, the label one per
  nuclide and theme, so each is decoded once.

  The fill picture is as wide as the circle and a tenth taller, a box whose
  top edge carries the hairline; its top sits at the level and the circle
  clips the rest. The viewBox starts one unit above the box so that the upper
  half of the hairline is not cut off.
*/
var LEVEL_IMAGES = {};
function levelImage() {
    var key = themeColour('levelFill') + ' ' + themeColour('levelStroke');
    if (!LEVEL_IMAGES[key]) {
        LEVEL_IMAGES[key] = SVG_DATA + encodeURIComponent(
            '<svg xmlns="http://www.w3.org/2000/svg" width="100" height="110" viewBox="0 -1 100 110">' +
            '<rect x="-1" y="0" width="102" height="111" fill="' + themeColour('levelFill') + '" stroke="' +
            themeColour('levelStroke') + '" stroke-width=".5"/></svg>');
    }
    return LEVEL_IMAGES[key];
}

/* Where the fill picture's top goes, from the circle's top: one unit of the
   picture (a hundredth of the circle) above the level line. */
function levelImageTop(element) {
    var level = Math.min(1, Math.max(0, Number(element.data('level')) || 0));
    return NUCLIDE_SIZE * (1 - level) - NUCLIDE_SIZE / 100;
}

var LABEL_IMAGES = {};
function labelImage(element) {
    var txtCol = themeColour('nodeText');
    var key = [element.data('A'), element.data('state'), element.data('Element'),
               element.data('Z'), element.data('Halflife'), txtCol].join('|');
    if (!LABEL_IMAGES[key]) {
        LABEL_IMAGES[key] = SVG_DATA + encodeURIComponent(
            '<svg xmlns="http://www.w3.org/2000/svg" width="10em" height="10em">' +
            '<foreignObject x="0" y="1em" width="10em" height="10em">' +
            '<body xmlns="http://www.w3.org/1999/xhtml">' +
            '<table style="border-spacing:0px;padding:0px;font-family:helvetica neue,helvetica,liberation sans,arial,sans-serif;margin-left:auto; margin-right: auto;color:' + txtCol + ';">' +
            '<tr><td valign="bottom" align="right" style="font-size:1.4em;">' + element.data('A') + '' + element.data('state') + '</td>' +
            '<td rowspan="2" style="font-size:4em;text-align:left;"><b>' + element.data('Element') + '</b></td></tr>' +
            '<tr><td valign="top" align="right" style="font-size:1.4em;">' + element.data('Z') + '</td></tr>' +
            '<tr><td colspan="2" style="font-size:1.5em;text-align:center;">' + element.data('Halflife') + '</td></tr></table>' +
            '</body>' +
            '</foreignObject></svg>');
    }
    return LABEL_IMAGES[key];
}

/* A fission's circle (Z 0) is drawn as nothing: the colour behind the text. */
function isFission(element) {
    return element.data('Z') === 0;
}

var CY = cytoscape({
    container: document.getElementById('cy'),
    elements: [],
    style: [{
        selector: 'node',
        style: {
            'background-image': function (element) {
                return isFission(element) ? EMPTY_IMAGE : [levelImage(), labelImage(element)];
            },
            'background-image-opacity': function (element) {
                return [element.data('level') > 0 ? 1 : 0, 1];
            },
            'background-position-y': function (element) {
                return [levelImageTop(element) + 'px', '50%'];
            },
            'background-width': '100% auto',
            'background-height': '110% auto',
            'overlay-opacity': 0,
            'background-fit': 'none cover',
            'background-color': function (element) { return themeColour(isFission(element) ? 'textBg' : 'nodeBg'); },
            'border-color': function (element) { return themeColour(isFission(element) ? 'textBg' : 'edge'); },
            'border-width': function (element) { return isFission(element) ? 0 : NUCLIDE_BORDER; },
            height: function (element) { return isFission(element) ? FISSION_SIZE : NUCLIDE_SIZE; },
            width: function (element) { return isFission(element) ? FISSION_SIZE : NUCLIDE_SIZE; },
        }
    }, {
        /* The member the card or the keyboard is on (markMember()). */
        selector: 'node.current',
        style: {
            'underlay-color': function () { return themeColour('current'); },
            'underlay-opacity': 0.45,
            'underlay-padding': 7,
            'underlay-shape': 'ellipse',
        }
    }, {
        selector: 'edge',
        style: {
            width: 1,
            'overlay-opacity': 0,
            'line-color': function () { return themeColour('edge'); },
            'target-arrow-color': function () { return themeColour('edge'); },
            'target-arrow-shape': 'triangle',
            'curve-style': 'straight',
            'font-family': 'helvetica neue, helvetica, liberation sans, arial, sans-serif',
            'color': function () { return themeColour('text'); },
            'font-size': '12px',
            'text-background-color': function () { return themeColour('textBg'); },
            'text-background-shape': 'rectangle',
            'text-background-opacity': '1',
            'text-wrap': 'wrap',
            'label': function (element) { return modeText(element.data('mode')) + '\n' + element.data('br'); },
            'line-style': function (element) {
                return element.data('mode') === 'SF' ? 'dashed' : 'solid';
            },
        }
    }, {
        /* An arrow bent past a circle in its way (routeArrows()). */
        selector: 'edge[bend]',
        style: {
            'curve-style': 'unbundled-bezier',
            'edge-distances': 'node-position',
            'control-point-distances': function (element) { return element.data('bend').distance; },
            'control-point-weights': function (element) { return element.data('bend').weight; },
        }
    }],
    minZoom: 0.5,
    maxZoom: 2,
    wheelSensitivity: 0.2,
});

/** The ids of the members that decay, in the order they were drawn: the chart's traces. */
function decayingMembers() {
    return CY.nodes().filter(function (node) {
        /* Not a stable one, one held for want of a half-life, or fission. */
        return node.data('type') === TYPE_NUCLIDE;
    }).map(function (node) { return node.id(); });
}

/** The ids of all the members, stable ones too, in the order they were drawn. */
function chainMembers() {
    return CY.nodes().filter(function (node) { return !isFission(node); }).map(function (node) { return node.id(); });
}

// ── The arrows ───────────────────────────────────────────────────────────────
/* The circles and the arrows as rdc-route.js and the picture take them. */
function chainCircles() {
    return CY.nodes().map(function (node) {
        return { id: node.id(), x: node.position('x'), y: node.position('y'), r: (isFission(node) ? FISSION_SIZE : NUCLIDE_SIZE) / 2 };
    });
}

/* The straight way from one member to another may lie behind a third, and
   the arrow then looks as if it ended there: it is bent past it. Worked out
   from where the circles are, so again when one has been moved. */
function routeArrows() {
    var bends = RdcRoute.bends(chainCircles(), CY.edges().map(function (edge) {
        return { id: edge.id(), source: edge.data('source'), target: edge.data('target') };
    }));
    CY.batch(function () {
        CY.edges().forEach(function (edge) {
            var bend = bends.get(edge.id());
            if (bend) edge.data('bend', bend); else edge.removeData('bend');
        });
    });
}
CY.on('dragfree', 'node', routeArrows);

// ── Zoom ─────────────────────────────────────────────────────────────────────
/* The padding left around the chain when it is fitted to its box: at the
   foot, room for the buttons and the time laid over it. */
var GRAPH_FIT_PADDING = 20;
var GRAPH_FIT_FOOT = 54;
var GRAPH_ZOOM_FLOOR = 0.5;
var GRAPH_ZOOM_STEP = 1.25;

/*
  How far out you may zoom has to follow what is on screen. The floor was a
  fixed 0.5, and the U-238 chain — 933 by 1279 — needs 0.375 to fit a phone:
  fit() was clamped to 0.5 and quietly did nothing, so the bottom of the chain
  sat off the screen with no way to reach it. A desktop needs 0.614, which is
  why the floor looked fine for years.

  Recomputed rather than simply lowered: a floor loose enough for the longest
  chain on the smallest screen would let every other one be zoomed away to a
  speck.
*/
function relaxZoomFloor() {
    var floor = GRAPH_ZOOM_FLOOR;
    var box = CY.elements().boundingBox();
    var width = CY.width(), height = CY.height();
    if (box && box.w > 0 && box.h > 0 && width > 0 && height > 0) {
        var toFit = Math.min((width - 2 * GRAPH_FIT_PADDING) / box.w,
                             (height - GRAPH_FIT_PADDING - GRAPH_FIT_FOOT) / box.h);
        /* A little past a perfect fit, so the chain can sit inside the screen
           rather than exactly filling it. */
        floor = Math.max(0.05, Math.min(GRAPH_ZOOM_FLOOR, toFit * 0.8));
    }
    CY.minZoom(floor);
}

/* The whole chain in its box, over what is laid along the foot of it. Always
   with the floor worked out afresh: fitting against one that has not been is
   what the bug was. */
function fitDecayGraph() {
    relaxZoomFloor();
    var box = CY.elements().boundingBox();
    var width = CY.width(), height = CY.height();
    if (!(box.w > 0 && box.h > 0 && width > 0 && height > 0)) return;
    var roomW = width - 2 * GRAPH_FIT_PADDING, roomH = height - GRAPH_FIT_PADDING - GRAPH_FIT_FOOT;
    var zoom = Math.min(CY.maxZoom(), Math.max(CY.minZoom(), Math.min(roomW / box.w, roomH / box.h)));
    CY.viewport({
        zoom: zoom,
        pan: {
            x: GRAPH_FIT_PADDING + roomW / 2 - zoom * (box.x1 + box.x2) / 2,
            y: GRAPH_FIT_PADDING + roomH / 2 - zoom * (box.y1 + box.y2) / 2,
        },
    });
    graphFitted = Object.assign({ zoom: CY.zoom() }, CY.pan());
}
/* The view it was fitted to last: still on show until it is moved or zoomed. */
var graphFitted = null;
function isGraphFitted() {
    var pan = CY.pan();
    return !!graphFitted && CY.zoom() === graphFitted.zoom && pan.x === graphFitted.x && pan.y === graphFitted.y;
}

/* Closer or further, about the middle of the box. */
function zoomGraph(factor) {
    CY.zoom({ level: CY.zoom() * factor, renderedPosition: { x: CY.width() / 2, y: CY.height() / 2 } });
}

/* The chain as it was drawn: every circle that was moved back in its place,
   and all of it in view. */
function resetGraph() {
    CY.batch(function () {
        CY.nodes().forEach(function (node) { if (node.data('home')) node.position(Object.assign({}, node.data('home'))); });
    });
    routeArrows();
    fitDecayGraph();
}
document.getElementById('zoomIn').addEventListener('click', function () { zoomGraph(GRAPH_ZOOM_STEP); });
document.getElementById('zoomOut').addEventListener('click', function () { zoomGraph(1 / GRAPH_ZOOM_STEP); });
document.getElementById('zoomFit').addEventListener('click', resetGraph);

/* The graph's box changed without the window changing, and cytoscape only
   listens to the window: the full window, the element list put away or
   brought back, the bar above it wrapping. */
function graphBoxChanged() {
    CY.resize();
    relaxZoomFloor();
}

/* A rotation changes what will fit; the chain has not moved, so it is not
   refitted, only allowed to be pulled back far enough again. */
window.addEventListener('resize', relaxZoomFloor);

// ── A circle lit ─────────────────────────────────────────────────────────────
/* A member under the pointer, on the graph or on the chart: its circle takes
   the colour and dash of its line in the chart. */
function styleBorder(rn, onoff) {
    var node = CY.getElementById(rn);
    // SF nodes stay invisible — never restyle them; an id left from a chain since
    // replaced has no node at all
    if (node.empty() || isFission(node)) return;
    // One call, so the node is restyled once rather than once per property
    if (onoff) {
        var linesCY = ['solid', 'dashed', 'dotted', 'double'];
        var color = rgbText(node.data().color);
        node.style({
            'border-color': color,
            'border-style': linesCY[LINES.indexOf(node.data().dash)],
            'border-width': NUCLIDE_BORDER,
            'background-color': color,
            'background-opacity': 0.2
        });
    } else {
        node.style({
            'border-color': themeColour('edge'),
            'border-style': 'solid',
            'border-width': NUCLIDE_BORDER,
            'background-color': themeColour('nodeBg'),
            'background-opacity': 1
        });
    }
}

/* The theme changed: every circle in the new colours. */
onThemeChange(function () {
    CY.style().update();
    CY.nodes().forEach(function (node) {
        node.style(isFission(node)
            ? { 'background-color': themeColour('textBg'), 'border-color': themeColour('textBg') }
            : { 'border-color': themeColour('edge'), 'background-color': themeColour('nodeBg') });
    });
});

var pointedAt = null;
CY.on('mouseover', 'node', function (e) { pointedAt = e.target.id(); styleBorder(pointedAt, true); });
CY.on('mouseout', 'node', function (e) { pointedAt = null; styleBorder(e.target.id(), false); });

// ── Going from member to member ──────────────────────────────────────────────
/*
  The graph is one stop of the Tab key, and in it the arrow keys go from
  member to member, each to the nearest one on that side: Home to the start,
  End to the last. Enter opens the card of the member they are on, Shift+F10
  or the menu key its menu, + and - zoom and 0 fits the chain. The member is
  marked on the graph, said in the line a screen reader reads out, and kept
  in view.
*/
var GRAPH = document.getElementById('cy');
/* Cytoscape hears the pointer inside the graph alone: one that goes from a
   circle straight on to the chart's window, or to the bar, is not said to
   have left the circle, which stayed lit. Its own note of the circle is
   cleared too, or coming back to the same one would not light it. */
GRAPH.addEventListener('mouseleave', function () {
    if (!pointedAt) return;
    styleBorder(pointedAt, false);
    pointedAt = null;
    var hover = CY.renderer().hoverData;
    if (hover) hover.last = null;
});
var currentMember = null;

function markMember(name) {
    currentMember = name;
    CY.nodes('.current').removeClass('current');
    if (name) CY.getElementById(name).addClass('current');
}

/* What is read out of a member: its half-life and what it decays to. */
function memberText(name) {
    var rec = getRn(name);
    var text = name + ', ' + (rec.Halflife === 'Stable' ? 'stable' : rec.Halflife === '?' ? 'no half-life given' : 'half-life ' + plainLife(rec.Halflife));
    var ways = decays(rec) ? (rec.Progenies || []).map(function (p) {
        return modeText(p.mode) + (p.name === 'SF' ? '' : ' to ' + p.name) + ' ' + branchText(p).split('\n')[0];
    }) : [];
    return text + (ways.length ? '. ' + ways.join('; ') : '') + '.';
}

/* The part of the graph's box that nothing lies over: not its foot, nor what
   the nuclide's card covers, at the left or, on a phone, from below. */
function graphRoom() {
    var room = { left: 0, top: 0, right: CY.width(), bottom: CY.height() - GRAPH_FIT_FOOT };
    if (!cardIsOpen()) return room;
    var box = GRAPH.getBoundingClientRect(), card = CARD.getBoundingClientRect();
    if (isNarrowScreen()) room.bottom = Math.min(room.bottom, card.top - box.top);
    else room.left = Math.min(card.right - box.left, room.right / 2);
    return room;
}

/* Brought into view, with room for its circle, if it is not. */
function showMember(name) {
    var node = CY.getElementById(name);
    if (node.empty()) return;
    var room = graphRoom(), at = node.renderedPosition(), r = node.renderedWidth() / 2 + 10;
    var dx = Math.max(0, room.left + r - at.x) - Math.max(0, at.x + r - room.right);
    var dy = Math.max(0, room.top + r - at.y) - Math.max(0, at.y + r - room.bottom);
    if (dx || dy) CY.panBy({ x: dx, y: dy });
}

/* The nearest member on one side of another: along the way asked for first,
   a step aside counting twice. */
function memberBeside(name, dx, dy) {
    var from = CY.getElementById(name).position();
    var best = null;
    CY.nodes().forEach(function (node) {
        if (isFission(node) || node.id() === name) return;
        var x = node.position('x') - from.x, y = node.position('y') - from.y;
        var along = x * dx + y * dy, aside = Math.abs(x * dy) + Math.abs(y * dx);
        if (along <= 1 || aside > along * 2.5) return;
        var far = along + 2 * aside;
        if (!best || far < best.far) best = { far: far, id: node.id() };
    });
    return best && best.id;
}

function goToMember(name) {
    if (!name) return;
    markMember(name);
    showMember(name);
    document.getElementById('graphSay').textContent = memberText(name);
    if (cardIsOpen()) showCard(name);
}

var GRAPH_STEPS = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
GRAPH.addEventListener('keydown', function (event) {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    var members = chainMembers();
    var step = GRAPH_STEPS[event.key];
    var on = members.includes(currentMember) ? currentMember : null;
    if (step) goToMember(on ? memberBeside(on, step[0], step[1]) : members[0]);
    else if (event.key === 'Home') goToMember(members[0]);
    else if (event.key === 'End') goToMember(members[members.length - 1]);
    else if ((event.key === 'Enter' || event.key === ' ') && on) showCard(on);
    else if ((event.key === 'ContextMenu' || (event.key === 'F10' && event.shiftKey)) && on) openMenuOf(on);
    else if (event.key === '+' || event.key === '=') zoomGraph(GRAPH_ZOOM_STEP);
    else if (event.key === '-') zoomGraph(1 / GRAPH_ZOOM_STEP);
    else if (event.key === '0') resetGraph();
    else return;
    event.preventDefault();
});
/* Whether the last thing done was done by a key: come to by the keyboard, the
   graph has a frame and shows where the arrow keys start from. */
var byKeys = false;
document.addEventListener('keydown', function (event) {
    byKeys = true;
    if (event.target === GRAPH) GRAPH.classList.add('by-keys');
}, true);
document.addEventListener('pointerdown', function () {
    byKeys = false;
    GRAPH.classList.remove('by-keys');
}, true);
GRAPH.addEventListener('focus', function () {
    GRAPH.classList.toggle('by-keys', byKeys);
    if (byKeys) goToMember(chainMembers().includes(currentMember) ? currentMember : chainMembers()[0]);
});

// ── A nuclide's menu ─────────────────────────────────────────────────────────
/*
  Opened by a right-click on a nuclide, by a finger, or from the keyboard,
  closed by Escape, by a click elsewhere, or by moving the graph underneath it.
*/
var NODE_MENU = document.getElementById('node-menu');
var nodeMenuTarget = null;

/** Every control in the menu, in the order the arrow keys should walk them. */
function nodeMenuItems() {
    return [].slice.call(NODE_MENU.querySelectorAll('.node-menu-item:not([hidden]), .node-menu-swatch, .node-menu-style'));
}

function buildNodeMenuChoices() {
    var colours = document.getElementById('node-menu-colours');
    COLORS.forEach(function (colour, i) {
        var swatch = document.createElement('button');
        swatch.type = 'button';
        swatch.className = 'node-menu-swatch';
        swatch.setAttribute('role', 'menuitemradio');
        swatch.dataset.colourIndex = String(i);
        swatch.style.background = rgbText(colour);
        swatch.title = 'Line colour ' + (i + 1);
        swatch.setAttribute('aria-label', 'Line colour ' + (i + 1));
        colours.appendChild(swatch);
    });
    var styles = document.getElementById('node-menu-styles');
    LINES.forEach(function (line) {
        var style = document.createElement('button');
        style.type = 'button';
        style.className = 'node-menu-style';
        style.setAttribute('role', 'menuitemradio');
        style.dataset.lineStyle = line;
        style.textContent = line;
        styles.appendChild(style);
    });
}

/** Show which colour and style the node currently uses. */
function markNodeMenuState(node) {
    var colour = node.data().color;
    var dash = node.data().dash || LINES[0];
    NODE_MENU.querySelectorAll('.node-menu-swatch').forEach(function (swatch) {
        var rgb = COLORS[Number(swatch.dataset.colourIndex)];
        var current = !!colour && colour[0] === rgb[0] && colour[1] === rgb[1] && colour[2] === rgb[2];
        swatch.setAttribute('aria-checked', current ? 'true' : 'false');
        swatch.classList.toggle('is-current', current);
    });
    NODE_MENU.querySelectorAll('.node-menu-style').forEach(function (style) {
        var current = style.dataset.lineStyle === dash;
        style.setAttribute('aria-checked', current ? 'true' : 'false');
        style.classList.toggle('is-current', current);
    });
}

/*
  Place the menu at the pointer, and keep it on the screen: near the right or
  bottom edge it opens back towards the middle rather than off the page.
*/
function positionNodeMenu(x, y) {
    NODE_MENU.hidden = false;
    NODE_MENU.style.maxHeight = '';
    var margin = 8;
    /* The header and footer are fixed and sit above this, so the menu has to
       stay in the band between them rather than merely inside the window. */
    var header = document.querySelector('header');
    var footer = document.querySelector('footer');
    var bar = document.getElementById('databar');
    var topLimit = Math.max(header ? header.getBoundingClientRect().bottom : 0, bar ? bar.getBoundingClientRect().bottom : 0) + margin;
    /* In the full window the footer is hidden, and a hidden one measures 0. */
    var bottomLimit = (footer && footer.getClientRects().length ? footer.getBoundingClientRect().top : window.innerHeight) - margin;

    NODE_MENU.style.maxHeight = Math.max(120, bottomLimit - topLimit) + 'px';
    var menu = NODE_MENU.getBoundingClientRect();
    var left = Math.min(x, window.innerWidth - menu.width - margin);
    var top = Math.min(y, bottomLimit - menu.height);
    NODE_MENU.style.left = Math.max(margin, left) + 'px';
    NODE_MENU.style.top = Math.max(topLimit, top) + 'px';
}

function openNodeMenu(event) {
    var node = event.target;
    if (!NODE_MENU.hidden && nodeMenuTarget === node) return;
    nodeMenuTarget = node;
    currentMember = node.id();   // the arrow keys go on from it
    document.getElementById('node-menu-title').textContent = node.id();
    /* The chain starts from this one already. */
    NODE_MENU.querySelector('[data-node-action="start-here"]').hidden = node.same(CY.nodes().first());
    markNodeMenuState(node);
    var point = event.renderedPosition || event.position;
    var box = GRAPH.getBoundingClientRect();
    positionNodeMenu(box.left + point.x, box.top + point.y);
    var first = nodeMenuItems()[0];
    if (first) first.focus();
}

/* The menu of a member by its name, from the keyboard: beside its circle. A
   member that does not decay has no menu; its card says what it is. */
function openMenuOf(name) {
    var node = CY.getElementById(name);
    if (node.data('type') !== TYPE_NUCLIDE) { showCard(name); return; }
    var at = node.renderedPosition();
    openNodeMenu({ target: node, renderedPosition: { x: at.x + node.renderedWidth() / 2, y: at.y } });
}

/** Closed, the graph has the keyboard, whichever way the menu was opened. */
function closeNodeMenu() {
    if (NODE_MENU.hidden) return;
    NODE_MENU.hidden = true;
    nodeMenuTarget = null;
    GRAPH.focus({ preventScroll: true });
}

/** Arrow keys walk the menu, Escape leaves it — as a menu is expected to. */
NODE_MENU.addEventListener('keydown', function (event) {
    if (event.key === 'Escape') { event.preventDefault(); closeNodeMenu(); return; }
    var items = nodeMenuItems();
    var index = items.indexOf(document.activeElement);
    var step = event.key === 'ArrowDown' || event.key === 'ArrowRight' ? 1
             : event.key === 'ArrowUp' || event.key === 'ArrowLeft' ? -1 : 0;
    if (step && index !== -1) {
        event.preventDefault();
        items[(index + step + items.length) % items.length].focus();
    } else if (event.key === 'Home' && items.length) {
        event.preventDefault(); items[0].focus();
    } else if (event.key === 'End' && items.length) {
        event.preventDefault(); items[items.length - 1].focus();
    }
});

NODE_MENU.addEventListener('click', function (event) {
    var control = event.target.closest('[data-node-action], .node-menu-swatch, .node-menu-style');
    if (!control || !nodeMenuTarget) return;
    var node = nodeMenuTarget;

    if (control.dataset.colourIndex !== undefined) {
        setMemberLine(node, 'color', COLORS[Number(control.dataset.colourIndex)]);
        return;
    }
    if (control.dataset.lineStyle !== undefined) {
        setMemberLine(node, 'dash', control.dataset.lineStyle);
        return;
    }

    switch (control.dataset.nodeAction) {
        case 'nuclide-data':
            closeNodeMenu();
            showCard(node.id());
            return;
        case 'start-here':
            closeNodeMenu();
            selectExactTreeNode(node.id(), { userInitiated: true });
            return;
        case 'inventory-set':
            closeNodeMenu();
            updateIC(node);
            return;
        case 'inventory-add-bq':
            node.data().IC = node.data().IC + 1;
            break;
        case 'inventory-add-mol':
            node.data().IC = node.data().IC + 1 / molesPerBq(getRn(node.id()));
            break;
        case 'inventory-clear':
            node.data().IC = 0;
            break;
        case 'select-initial':
            closeNodeMenu();
            findInList(node.id());
            return;
        default:
            return;
    }
    /* A one-shot command closes its menu; the swatches above return before
       reaching here, because choosing a colour is something you do repeatedly
       while watching the chart. */
    closeNodeMenu();
    inventoryChanged();
});

/* The colour or the dash of a member's line, kept with the member, and shown
   at once by the table and by a chart that has the line: one that has not been
   drawn yet, or is empty, draws with it when it is. */
function setMemberLine(node, part, value) {
    node.data(part, value);
    node.data('restyled', true);
    markNodeMenuState(node);
    renderLineMark(node.id());
    var trace = (CHARTDIALOG[0].data || []).findIndex(function (line) { return line.name === node.id(); });
    if (trace < 0) return;
    Plotly.restyle(CHARTDIALOG[0], part === 'color' ? { 'line.color': rgbText(value) } : { 'line.dash': value }, trace);
}

buildNodeMenuChoices();

/** Did this come from a finger rather than a mouse? */
function isTouchGesture(event) {
    var original = event.originalEvent;
    if (!original) return false;
    if (typeof original.pointerType === 'string') {
        return original.pointerType === 'touch' || original.pointerType === 'pen';
    }
    return typeof TouchEvent !== 'undefined' && original instanceof TouchEvent;
}

CY.on('cxttap', 'node[type=' + TYPE_NUCLIDE + ']', openNodeMenu);

/*
  A tap opens it on a touch screen, where there is no right button and a long
  press is a gesture nothing on screen advertises. A mouse click opens the
  nuclide's card instead, as a tap does of one that does not decay and so has
  no menu; on a desktop the menu belongs to the right button. The arrow keys
  go on from the one clicked.
*/
CY.on('tap', 'node', function (event) {
    if (isFission(event.target)) return;
    if (isTouchGesture(event) && event.target.data('type') === TYPE_NUCLIDE) {
        openNodeMenu(event);
        return;
    }
    showCard(event.target.id());
    if (!isTouchGesture(event)) GRAPH.focus({ preventScroll: true });
});
CY.on('cxttap', 'node[type=' + TYPE_STABLE + ']', function (event) { showCard(event.target.id()); });

/* A finger's long press opens it too, before the finger is let go; the tap
   that follows then finds it open (openNodeMenu()). A mouse held as long is a
   slow click, or about to drag the circle. */
CY.on('taphold', 'node[type=' + TYPE_NUCLIDE + ']', function (event) {
    if (isTouchGesture(event)) openNodeMenu(event);
});
/* The menu is anchored to a point on the graph, so moving the graph, or the
   circle, leaves it pointing at nothing. */
CY.on('pan zoom drag', closeNodeMenu);
CY.on('tap', function (event) { if (event.target === CY) closeNodeMenu(); });

document.addEventListener('pointerdown', function (event) {
    if (!NODE_MENU.hidden && !NODE_MENU.contains(event.target)) closeNodeMenu();
    /* The press that selects an element in the tree lands before the box is
       shown, so this cannot close the box it is about to open. */
    var info = document.getElementById('info');
    if (info.classList.contains('show') && !info.contains(event.target)) {
        hideElementInformation();
    }
});
/* One thing at a time: the menu first, then what lies under it. A press that
   closed something is not the browser's too: Safari's full screen would end.
   A dialog lies over them all, and the browser closes it. */
document.addEventListener('keydown', function (event) {
    if (event.key !== 'Escape' || event.defaultPrevented || document.querySelector('dialog[open]')) return;
    if (!NODE_MENU.hidden) closeNodeMenu();
    else if (cardIsOpen() && !isTyping(event)) hideCard();
    else if (document.getElementById('info').classList.contains('show')) hideElementInformation();
    else return;
    event.preventDefault();
});
/* Without this the browser's own menu opens on top of this one. */
GRAPH.addEventListener('contextmenu', function (event) {
    event.preventDefault();
});
window.addEventListener('resize', closeNodeMenu);

// ── A nuclide's initial inventory ────────────────────────────────────────────
/* What a member starts with, in becquerels, moles or grams, each field
   following a number typed into another. */
const icDialog = document.getElementById('icdialog');
const icDialogTitle = document.getElementById('icdialog-title');
const icBqInput = document.getElementById('ic-bq');
const icMolInput = document.getElementById('ic-mole');
const icGramInput = document.getElementById('ic-gram');
let activeInventoryNode = null;
/* How much of each field's unit is a becquerel of the nuclide. */
let activeInventoryFactors = new Map();

/* What a field for an amount holds, here and in the table: a number, 0 when
   it is empty, or NaN for text that is no number (yet: 6.21E on its way to
   6.21E12). */
function icValue(input) {
    const text = input.value.trim();
    return text === '' ? 0 : readNumber(text);
}
/* A field marked as holding no number, or the mark taken off. */
function icMark(input, bad) {
    input.setCustomValidity(bad ? 'Enter a number of zero or more, such as 6.21E12 or 6,21e12.' : '');
    if (bad) input.setAttribute('aria-invalid', 'true');
    else input.removeAttribute('aria-invalid');
}
/* A number put into a field, unmarked; nothing for one that is not finite. */
function icShow(input, v) {
    icMark(input, false);
    input.value = Number.isFinite(v) ? v : '';
}
function updateIC(node) {
    const rec = getRn(node.id());
    activeInventoryNode = node;
    activeInventoryFactors = new Map([[icBqInput, 1], [icMolInput, molesPerBq(rec)], [icGramInput, quantityFactor(rec, 'Mass')]]);
    icDialogTitle.textContent = 'Initial inventory: ' + node.id();
    activeInventoryFactors.forEach(function (factor, input) { icShow(input, node.data('IC') * factor); });
    icDialog.showModal();
    /* What is typed takes the place of the number there. */
    icBqInput.focus();
    icBqInput.select();
}
[icBqInput, icMolInput, icGramInput].forEach(function (input) {
    /* The others follow a number typed into one; text that is no number (yet) leaves them as they were. */
    input.addEventListener('input', function () {
        const v = icValue(input), factor = activeInventoryFactors.get(input);
        if (Number.isNaN(v)) return;
        icMark(input, false);
        activeInventoryFactors.forEach(function (other, field) {
            if (field !== input) icShow(field, factor > 0 ? v / factor * other : 0);
        });
    });
    /* Left as no number, a field is marked, and OK keeps the dialog open over it. */
    input.addEventListener('change', function () { if (Number.isNaN(icValue(input))) icMark(input, true); });
    selectOnFocus(input);
    input.addEventListener('keydown', function (event) {
        if (event.key !== 'Enter') return;
        event.preventDefault();
        takeInventory();
    });
});
function takeInventory() {
    if (!activeInventoryNode) return;
    for (const input of activeInventoryFactors.keys()) {
        if (Number.isNaN(icValue(input))) { icMark(input, true); input.reportValidity(); return; }
    }
    activeInventoryNode.data('IC', icValue(icBqInput));
    icDialog.close();
    inventoryChanged();
}
/* A promise of the amount given, or not, while the dialog asks for it: what
   would take the chain away waits for it. */
function amountSettled() {
    return icDialog.open ? new Promise(function (resolve) { icDialog.addEventListener('close', resolve, { once: true }); }) : Promise.resolve();
}
document.getElementById('ic-ok').addEventListener('click', takeInventory);
document.getElementById('ic-cancel').addEventListener('click', function () { icDialog.close(); });
closeOnBackdrop(icDialog, function () { icDialog.close(); });
icDialog.addEventListener('close', function () {
    activeInventoryNode = null;
    activeInventoryFactors.forEach(function (factor, input) { icMark(input, false); });
});

/** What the members start with has changed: the levels and the chart window follow. */
function inventoryChanged() {
    placeChanged();
    updateLevel('IC');
    runAndUpdateChart();
}

// ── The levels ───────────────────────────────────────────────────────────────
/*
  Each circle filled to its member's share of the quantity the chart shows:
  at the time the circles are held at ('IC': the start, until the slider under
  the chain is moved), from the initial inventories, or at the time under the
  chart's pointer, from the values there (rns and y).
*/
function updateLevel(state, rns, y) {
    var totact = 0;
    var i;
    if (state === 'IC') {
        chartTime = null;   // not the time under the chart's pointer any more
        var now = valuesNow();
        rns = now.names;
        y = now.values;
    }
    for (i = 0; i < rns.length; i++) totact = totact + y[i];
    var targets = {};
    for (i = 0; i < rns.length; i++) {
        var share = totact > 0 ? y[i] / totact : 0;
        // Round-off below zero, or a point Plotly gave no value, is an empty circle
        targets[rns[i]] = share > 0 ? Math.min(share, 1) : 0;
    }
    showLevels(targets);
}

/*
  The levels glide to where they are sent rather than jump. Plotly reports the
  pointer at most every 50 ms, so levels set as they arrive move in visible
  steps. Here each frame closes part of the gap, as an exponential with time
  constant LEVEL_EASE_MS: a step is 95 % done after 150 ms. With reduced
  motion asked for they jump.
*/
var LEVEL_EASE_MS = 50;
var LEVEL_CLOSE = 1e-3;   // a thousandth of the circle: well under a pixel
var REDUCED_MOTION = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
var levelTargets = {};
var levelFrame = 0;
var levelFrameTime = 0;

function showLevels(targets) {
    for (var id in targets) levelTargets[id] = targets[id];
    if (!levelFrame) levelFrame = requestAnimationFrame(stepLevels);
}

function stepLevels(now) {
    levelFrame = 0;
    var dt = levelFrameTime ? Math.max(0, now - levelFrameTime) : 1000 / 60;
    var gain = REDUCED_MOTION && REDUCED_MOTION.matches ? 1 : 1 - Math.exp(-dt / LEVEL_EASE_MS);
    var moving = false;
    // One restyle and one redraw for the whole chain
    CY.batch(function () {
        CY.nodes().forEach(function (node) {
            var target = levelTargets[node.id()];
            if (target === undefined) return;
            var shown = Number(node.data('level')) || 0;
            if (shown === target) return;
            var next = shown + (target - shown) * gain;
            if (Math.abs(target - next) < LEVEL_CLOSE) next = target; else moving = true;
            node.data('level', next);
        });
    });
    levelFrameTime = moving ? now : 0;
    if (moving) levelFrame = requestAnimationFrame(stepLevels);
}

/* A chain drawn afresh starts from its own levels, not from where the last
   chain's were heading. */
CY.on('add', 'node', function (event) { delete levelTargets[event.target.id()]; });

/*
  The members whose lines the chart's pointer is on, lit. Plotly answers each
  step of the pointer with an unhover for the points it leaves and a hover for
  the ones it reaches, back to back, and acting on both relit every circle
  twice a step. They only record what they want here; a microtask, run before
  any other event, applies the difference once.
*/
var chartPointer = null;   // the ids waiting to be lit
var chartLit = [];         // those the chart's pointer has lit

function lightMembers(ids) {
    var queued = chartPointer !== null;
    chartPointer = ids;
    if (!queued) Promise.resolve().then(applyChartPointer);
}

function applyChartPointer() {
    var ids = chartPointer;
    chartPointer = null;
    chartLit.forEach(function (id) { if (!ids.includes(id)) styleBorder(id, false); });
    ids.forEach(function (id) { if (!chartLit.includes(id)) styleBorder(id, true); });
    chartLit = ids;
}

// ── The chain ────────────────────────────────────────────────────────────────
/* The chain on show is gone: its card, the menu of a circle, the amount being
   asked for, what was worked out of it and what the chart had of it go with it. */
function clearChain() {
    hideCard();
    if (NODE_MENU.contains(document.activeElement)) closeNodeMenu();
    NODE_MENU.hidden = true;
    if (icDialog.open) icDialog.close();
    markMember(null);
    CY.elements().remove();
    chainDecay = null;
    chartRun = null;
}

/*
  Draw the chain that starts from a nuclide of the element list. Where its
  records are to be made -- from ENSDF, or from ICRP 107 with members left
  out -- they are made first, by the chain settings (makeChain()); getRn()
  then hands them out. Given what was on show (chainKeep()), the members
  keep their inventories and lines and the chart its time horizon: the same
  chain drawn again from other data or settings, or gone back to. Otherwise
  the time horizon is a power of ten past ten half-lives of the start.
*/
function drawChain(name, keep) {
    clearChain();
    if (!makeChain(name)) return;
    var start = getRn(name);
    if (!start) return;
    CY.batch(function () {
        CY.add(chainDrawing(start, getRn));
        CY.nodes().forEach(function (node) { node.data('home', Object.assign({}, node.position())); });
    });
    routeArrows();
    GRAPH.setAttribute('aria-label', 'Decay chain of ' + name + '. The arrow keys go from member to member, Enter opens a nuclide\u2019s data.');

    if (keep && keep.time) {
        document.getElementById('timeinput').value = keep.time[0];
        document.getElementById('timeunit').value = keep.time[1];
    } else {
        var scale = chooseDefaultTimeScale(start.Halflife_y);
        document.getElementById('timeinput').value = '1e' + (1 + Math.ceil(Math.log10(scale.value)));
        document.getElementById('timeunit').value = scale.unit;
    }
    chainTimes(keep);
    if (keep) {
        CY.nodes().forEach(function (n) {
            if (n.data('type') !== TYPE_NUCLIDE) return;
            var v = (keep.ic || {})[n.id()], line = (keep.lines || {})[n.id()];
            if (v > 0) n.data('IC', v);
            if (line) n.data({ color: line.color, dash: line.dash, restyled: true });
        });
        updateLevel('IC');
    }
    CY.ready(fitDecayGraph);
}
