/* ==========================================================================
   RADIONUCLIDE DECAY CHAINS (rdc.html): THE CHAIN DRAWN

   The decay chain as a graph (cytoscape): a circle for each member, filled
   to its share of what the chart shows; a nuclide's menu, by a right-click
   or a tap, with its initial inventory and its line in the chart; and the
   chain as a PNG. The map of the page's scripts is in rdc.js.
   ========================================================================== */

// ── The circles ──────────────────────────────────────────────────────────────
var SVG_DATA = 'data:image/svg+xml;charset=utf-8,';
var EMPTY_IMAGE = SVG_DATA + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg"></svg>');
var NUCLIDE_SIZE = 80;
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
            height: function (element) { return isFission(element) ? 10 : NUCLIDE_SIZE; },
            width: function (element) { return isFission(element) ? 10 : NUCLIDE_SIZE; },
        }
    }, {
        selector: 'edge',
        style: {
            width: 1,
            'overlay-opacity': 0,
            'line-color': function () { return themeColour('edge'); },
            'target-arrow-color': function () { return themeColour('edge'); },
            'target-arrow-shape': 'triangle',
            'curve-style': 'bezier',
            'font-family': 'sans-serif',
            'color': function () { return themeColour('text'); },
            'font-size': '10px',
            'text-background-color': function () { return themeColour('textBg'); },
            'text-background-shape': 'rectangle',
            'text-background-opacity': '1',
            'text-wrap': 'wrap',
            'label': function (element) {
                return element.data('mode').replace('&beta;', '\u03B2').replace('&alpha;', '\u03B1') + '\n' + element.data('br');
            },
            'line-style': function (element) {
                return element.data('mode') === 'SF' ? 'dashed' : 'solid';
            },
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

// ── Zoom ─────────────────────────────────────────────────────────────────────
/* The padding fit() leaves around the chain, on each side. */
var GRAPH_FIT_PADDING = 20;
var GRAPH_ZOOM_FLOOR = 0.5;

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
                             (height - 2 * GRAPH_FIT_PADDING) / box.h);
        /* A little past a perfect fit, so the chain can sit inside the screen
           rather than exactly filling it. */
        floor = Math.max(0.05, Math.min(GRAPH_ZOOM_FLOOR, toFit * 0.8));
    }
    CY.minZoom(floor);
}

/* Always together: fitting against a floor that has not been recomputed is
   what the bug was. */
function fitDecayGraph() {
    relaxZoomFloor();
    CY.fit([], GRAPH_FIT_PADDING);
}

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

CY.on('mouseover', 'node', function (e) { styleBorder(e.target.id(), true); });
CY.on('mouseout', 'node', function (e) { styleBorder(e.target.id(), false); });

// ── A nuclide's menu ─────────────────────────────────────────────────────────
/*
  Opened by a right-click or a long press on a nuclide, closed by Escape, by
  a click elsewhere, or by moving the graph underneath it.
*/
var NODE_MENU = document.getElementById('node-menu');
var nodeMenuTarget = null;
var nodeMenuOpener = null;

/** Every control in the menu, in the order the arrow keys should walk them. */
function nodeMenuItems() {
    return [].slice.call(NODE_MENU.querySelectorAll('.node-menu-item, .node-menu-swatch, .node-menu-style'));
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
    document.getElementById('node-menu-title').textContent = node.id();
    markNodeMenuState(node);
    var point = event.renderedPosition || event.position;
    var box = document.getElementById('cy').getBoundingClientRect();
    positionNodeMenu(box.left + point.x, box.top + point.y);
    var first = nodeMenuItems()[0];
    if (first) first.focus();
}

function closeNodeMenu() {
    if (NODE_MENU.hidden) return;
    NODE_MENU.hidden = true;
    nodeMenuTarget = null;
    if (nodeMenuOpener && document.contains(nodeMenuOpener)) nodeMenuOpener.focus();
    nodeMenuOpener = null;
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
        var index = Number(control.dataset.colourIndex);
        Plotly.restyle(CHARTDIALOG[0], { 'line.color': rgbText(COLORS[index]) }, node.data().index);
        node.data().color = COLORS[index];
        markNodeMenuState(node);
        return;
    }
    if (control.dataset.lineStyle !== undefined) {
        Plotly.restyle(CHARTDIALOG[0], { 'line.dash': control.dataset.lineStyle }, node.data().index);
        node.data().dash = control.dataset.lineStyle;
        markNodeMenuState(node);
        return;
    }

    switch (control.dataset.nodeAction) {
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
            elementTree().show_all();
            elementTree().search(node.id());
            return;
        default:
            return;
    }
    /* A one-shot command closes its menu; the swatches above return before
       reaching here, because choosing a colour is something you do repeatedly
       while watching the chart. */
    closeNodeMenu();
    updateLevel('IC');
    runAndUpdateChart();
});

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

CY.on('cxttap', 'node[type=' + TYPE_NUCLIDE + ']', function (event) {
    nodeMenuOpener = document.activeElement;
    openNodeMenu(event);
});

/*
  A tap opens it on a touch screen, where there is no right button and a long
  press is a gesture nothing on screen advertises. A mouse click is left alone:
  on a desktop the menu belongs to the right button.
*/
CY.on('tap', 'node[type=' + TYPE_NUCLIDE + ']', function (event) {
    if (!isTouchGesture(event)) return;
    nodeMenuOpener = null;
    openNodeMenu(event);
});

/* Long press still works, and some browsers send a tap on release as well —
   reopening for the node already showing would only move the menu. */
CY.on('taphold', 'node[type=' + TYPE_NUCLIDE + ']', function (event) {
    if (!NODE_MENU.hidden && nodeMenuTarget === event.target) return;
    nodeMenuOpener = null;
    openNodeMenu(event);
});
/* The menu is anchored to a point on the graph, so moving the graph leaves it
   pointing at nothing. */
CY.on('pan zoom', closeNodeMenu);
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
document.addEventListener('keydown', function (event) {
    if (event.key !== 'Escape') return;
    closeNodeMenu();
    hideElementInformation();
});
/* Without this the browser's own menu opens on top of this one. */
document.getElementById('cy').addEventListener('contextmenu', function (event) {
    event.preventDefault();
});
window.addEventListener('resize', closeNodeMenu);

// ── A nuclide's initial inventory ────────────────────────────────────────────
const icDialog = document.getElementById('icdialog');
const icDialogTitle = document.getElementById('icdialog-title');
const icBqInput = document.getElementById('ic-bq');
const icMolInput = document.getElementById('ic-mole');
let activeInventoryNode = null;
let activeInventoryFactor = 0;

/* What a field of the dialog holds: a number, 0 when it is empty, or NaN
   for text that is no number (yet: 6.21E on its way to 6.21E12). */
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
    activeInventoryNode = node;
    activeInventoryFactor = molesPerBq(getRn(node.id()));
    icDialogTitle.textContent = 'Initial inventory: ' + node.id();
    icShow(icBqInput, node.data('IC'));
    icShow(icMolInput, node.data('IC') * activeInventoryFactor);
    icDialog.showModal();
}
/* Each field follows a number typed into the other; text that is no number (yet) leaves it as it was. */
icBqInput.addEventListener('input', function () {
    const v = icValue(icBqInput);
    if (Number.isNaN(v)) return;
    icMark(icBqInput, false);
    icShow(icMolInput, v * activeInventoryFactor);
});
icMolInput.addEventListener('input', function () {
    const v = icValue(icMolInput);
    if (Number.isNaN(v)) return;
    icMark(icMolInput, false);
    icShow(icBqInput, activeInventoryFactor > 0 ? v / activeInventoryFactor : 0);
});
/* Left as no number, a field is marked, and OK keeps the dialog open over it. */
[icBqInput, icMolInput].forEach(function (input) {
    input.addEventListener('change', function () { if (Number.isNaN(icValue(input))) icMark(input, true); });
});
document.getElementById('ic-ok').addEventListener('click', function () {
    if (!activeInventoryNode) return;
    for (const input of [icBqInput, icMolInput]) {
        if (Number.isNaN(icValue(input))) { icMark(input, true); input.reportValidity(); return; }
    }
    activeInventoryNode.data('IC', icValue(icBqInput));
    updateLevel('IC');
    runAndUpdateChart();
    icDialog.close();
});
document.getElementById('ic-cancel').addEventListener('click', function () { icDialog.close(); });
closeOnBackdrop(icDialog, function () { icDialog.close(); });
icDialog.addEventListener('close', function () {
    activeInventoryNode = null;
    activeInventoryFactor = 0;
    icMark(icBqInput, false);
    icMark(icMolInput, false);
});

// ── The levels ───────────────────────────────────────────────────────────────
/*
  Each circle filled to its member's share of the quantity the chart shows:
  at the start, from the initial inventories ('IC'), or at the time under the
  chart's pointer, from the values there (rns and y).
*/
function updateLevel(state, rns, y) {
    var totact = 0;
    var i;
    if (state === 'IC') {
        rns = decayingMembers();
        var unit = document.getElementById('chartunit').value;
        y = new Array(rns.length);
        for (i = 0; i < rns.length; i++) {
            y[i] = CY.getElementById(rns[i]).data().IC * quantityFactor(getRn(rns[i]), unit);
            totact = totact + y[i];
        }
    } else {
        for (i = 0; i < rns.length; i++) totact = totact + y[i];
    }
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
  What the chart's pointer is on. Plotly answers each step of the pointer with
  an unhover for the points it leaves and a hover for the ones it reaches,
  back to back, and acting on both relit every circle twice a step. They only
  record what they want here; a microtask, run before any other event, applies
  the difference once.
*/
var chartPointer = null;   // { ids, y } waiting to be applied
var chartLit = [];         // the nuclides the chart's pointer has lit

function pointChart(ids, y) {
    var queued = chartPointer !== null;
    chartPointer = { ids: ids, y: y };
    if (!queued) Promise.resolve().then(applyChartPointer);
}

function applyChartPointer() {
    var p = chartPointer;
    chartPointer = null;
    var was = {}, now = {};
    chartLit.forEach(function (id) { was[id] = true; });
    p.ids.forEach(function (id) { now[id] = true; });
    chartLit.forEach(function (id) { if (!now[id]) styleBorder(id, false); });
    p.ids.forEach(function (id) { if (!was[id]) styleBorder(id, true); });
    chartLit = p.ids;
    // A single curve under the pointer says nothing about shares: show the start
    if (p.y) updateLevel('level', p.ids, p.y); else updateLevel('IC');
}

// ── The chain ────────────────────────────────────────────────────────────────
/*
  Draw the chain that starts from a nuclide of the element list. From ENSDF
  its records are made first, by the chain settings; getRn() then hands them
  out. Given what was on show (chainKeep()), the members keep their
  inventories and the chart its time horizon: the same chain drawn again
  from other data or settings. Otherwise the time horizon is a power of ten
  past ten half-lives of the start.
*/
function drawChain(name, keep) {
    CY.elements().remove();
    if (DB.ensdf) {
        chainMade = RE.chain(DB.ensdf, name, CHAIN_OPT);
        CHAIN_RECORDS = chainMade ? chainMade.records : new Map();
        renderDbStatus();
        if (!chainMade) return;
    } else {
        CHAIN_RECORDS = null;
        chainMade = null;
    }
    var start = getRn(name);
    if (!start) return;
    chainElements(start, getRn).forEach(function (element) { CY.add(element); });

    if (keep && keep.time) {
        document.getElementById('timeinput').value = keep.time[0];
        document.getElementById('timeunit').value = keep.time[1];
    } else {
        var scale = chooseDefaultTimeScale(start.Halflife_y);
        document.getElementById('timeinput').value = '1e' + (1 + Math.ceil(Math.log10(scale.value)));
        document.getElementById('timeunit').value = scale.unit;
    }
    if (keep && keep.ic) {
        CY.nodes().forEach(function (n) {
            var v = keep.ic[n.id()];
            if (v > 0 && n.data('type') === TYPE_NUCLIDE) n.data('IC', v);
        });
        updateLevel('IC');
    }
    CY.ready(fitDecayGraph);
}

/* The chain on show as a PNG, on the colour behind its text, named after the
   nuclide it starts from, which chainElements() puts first. It used to take
   the name from the element list's selection, and threw with none there. */
function printCY() {
    var start = CY.nodes().first();
    if (start.empty()) {
        notifyUser('Choose a radionuclide first: the picture is of its decay chain.');
        return;
    }
    var blob = CY.png({ 'bg': themeColour('textBg'), 'full': true, 'output': 'blob' });
    saveAs(blob, start.id() + '.png');
}
document.getElementById('print-decay-chain').addEventListener('click', printCY);
