/* ==========================================================================
   RADIONUCLIDE DECAY CHAINS (rdc.html): THE PAGE AROUND THE CHAIN

   The full window, the status line for what went wrong, the help, the menus
   that open from a button, the colours of the theme on show, and the small
   things the other scripts share. The site's header, menu and footer are
   drawn by rdc.html itself, as on every page. The map of the page's scripts
   is in rdc.js.
   ========================================================================== */

/** A setting kept for the next visit; for this visit only where the browser keeps nothing. */
function storeSetting(key, value) {
    try { localStorage.setItem(key, value); } catch (error) { /* storage unavailable */ }
}

/** A setting kept as JSON, or null: none kept, no storage, or not ours. */
function keptSetting(key) {
    try { return JSON.parse(localStorage.getItem(key) || 'null'); } catch (error) { return null; }
}

/* Below this width the element list is laid over the graph instead of
   beside it, and the chart window fills the screen: the breakpoint of
   rdc.css's NARROW SCREENS. */
function isNarrowScreen() {
    return window.matchMedia('(max-width: 600px)').matches;
}

/*
  A field whose number is to be typed over: all of it selected as the field
  gets the keyboard. Where a press gave it that, Safari puts the caret where
  the press was once the button is let go and the click is over, and what is
  typed next would go into the number that is there: unless it is told not to
  as the button is let go. The next press puts the caret where it is.
*/
function selectOnFocus(input) {
    var pressed = false;
    input.addEventListener('pointerdown', function () { pressed = document.activeElement !== input; });
    input.addEventListener('focus', function () { input.select(); });
    input.addEventListener('mouseup', function (event) {
        if (!pressed) return;
        pressed = false;
        event.preventDefault();
        if (input.selectionStart === input.selectionEnd) input.select();
    });
}

/** A click on a dialog's backdrop, outside its box, closes it. */
function closeOnBackdrop(dialog, close) {
    dialog.addEventListener('click', function (event) { if (event.target === dialog) close(); });
}

/* An element with its class, its text and what it holds: text goes in as
   text, never as markup. */
function make(tag, className, content) {
    var element = document.createElement(tag);
    if (className) element.className = className;
    [].concat(content === undefined || content === null ? [] : content).forEach(function (part) { element.append(part); });
    return element;
}

/* Where the keys are typed as text: a key the page listens for is not taken there. */
function isTyping(event) {
    var at = event.target;
    return !!(at && at.closest && at.closest('input:not([type=range]), textarea, select, [contenteditable=true]'));
}

// ── The full window ──────────────────────────────────────────────────────────
/* The page without the site's header and footer (rdc.css :root.rdc-full), by
   the four corners at the right end of the bar; kept for the next visit, which
   the page's head puts in it before the first paint. The graph is told its box
   has changed, and the window's resize event tells the rest: the chart, its
   window, the zoom floor, the menu. */
var FULL_KEY = 'kvot.rdc.full';
function setFullWindow(on) {
    document.documentElement.classList.toggle('rdc-full', !!on);
    storeSetting(FULL_KEY, on ? '1' : '0');
    fullWindowState();
    graphBoxChanged();
    window.dispatchEvent(new Event('resize'));
}
function fullWindowState() {
    var on = document.documentElement.classList.contains('rdc-full');
    var button = document.getElementById('rdcFull');
    button.setAttribute('aria-pressed', String(on));
    button.setAttribute('aria-label', on ? 'Leave the full window' : 'Full window');
    button.title = on ? "Show the site's header and footer again" : "Full window: the page without the site's header and footer";
}
document.getElementById('rdcFull').addEventListener('click', function () {
    setFullWindow(!document.documentElement.classList.contains('rdc-full'));
});
fullWindowState();

// ── What went wrong ──────────────────────────────────────────────────────────
/* The line across the top of the page for a chart that could not be drawn. */
function showUserError(message, error) {
    var line = document.getElementById('rdc-status');
    line.textContent = message;
    line.hidden = false;
    if (error) console.error(message, error);
}
function clearUserError() {
    var line = document.getElementById('rdc-status');
    line.textContent = '';
    line.hidden = true;
}

// ── Help ─────────────────────────────────────────────────────────────────────
var HELP = document.getElementById('myModal');

/** Open the help, at a section of it where one is named by its heading's id. */
function openHelp(id) {
    if (!HELP.open) HELP.showModal();
    var heading = id && document.getElementById(id);
    var content = HELP.querySelector('.modal-content');
    content.scrollTop = heading ? heading.offsetTop - 12 : 0;
    /* The keyboard is at the section too. Left on the ×, which a dialog gives
       it to, Safari would bring that into view a moment later. */
    if (heading) {
        heading.tabIndex = -1;
        heading.focus({ preventScroll: true });
    }
}
document.getElementById('myBtn').addEventListener('click', function () { openHelp(); });
HELP.querySelector('.close').addEventListener('click', function () { HELP.close(); });
closeOnBackdrop(HELP, function () { HELP.close(); });
/* Its contents: the page's own address is a chain's, so a section is gone to
   without one. */
HELP.addEventListener('click', function (event) {
    var link = event.target.closest('a[href^="#help-"]');
    if (!link) return;
    event.preventDefault();
    openHelp(link.getAttribute('href').slice(1));
});

// ── A menu under a button ────────────────────────────────────────────────────
/*
  A button that opens a list of commands: under the button, or over it where
  there is no room under it, and always on the screen. The arrow keys, Home
  and End walk the list, Escape and a press elsewhere close it, and the button
  has the keyboard back. run() is called with the data-command of the item
  pressed, when the menu is gone; ready(), where it is given, before the menu
  is shown, to put away the items that do not apply.
*/
function menuButton(button, menu, run, ready) {
    var items = function () { return Array.from(menu.querySelectorAll('[role=menuitem]')).filter(function (item) { return !item.hidden; }); };
    function close(refocus) {
        if (menu.hidden) return;
        menu.hidden = true;
        button.setAttribute('aria-expanded', 'false');
        if (refocus) button.focus({ preventScroll: true });
    }
    function open() {
        if (ready) ready(menu);
        menu.hidden = false;
        button.setAttribute('aria-expanded', 'true');
        var b = button.getBoundingClientRect(), m = menu.getBoundingClientRect(), edge = 8;
        var under = b.bottom + 4;
        var top = under + m.height > window.innerHeight - edge && b.top - 4 - m.height >= edge ? b.top - 4 - m.height : under;
        menu.style.left = Math.max(edge, Math.min(b.right - m.width, window.innerWidth - m.width - edge)) + 'px';
        menu.style.top = Math.max(edge, Math.min(top, window.innerHeight - m.height - edge)) + 'px';
        var first = items()[0];
        if (first) first.focus({ preventScroll: true });
    }
    button.setAttribute('aria-haspopup', 'menu');
    button.setAttribute('aria-expanded', 'false');
    button.addEventListener('click', function () { if (menu.hidden) open(); else close(true); });
    menu.addEventListener('click', function (event) {
        var item = event.target.closest('[role=menuitem]');
        if (!item) return;
        close(true);
        run(item.dataset.command);
    });
    menu.addEventListener('keydown', function (event) {
        var list = items(), at = list.indexOf(document.activeElement);
        var to = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: list.length - 1 }[event.key];
        if (event.key === 'Escape') close(true);
        else if (event.key === 'Tab') { close(true); return; }
        else if (to !== undefined) list[(to + list.length) % list.length].focus();
        else return;
        event.preventDefault();
        event.stopPropagation();
    });
    document.addEventListener('pointerdown', function (event) {
        if (!menu.contains(event.target) && !button.contains(event.target)) close(false);
    });
    window.addEventListener('resize', function () { close(false); });
}

// ── The theme's colours ──────────────────────────────────────────────────────
function isDarkMode() {
    return document.documentElement.getAttribute('data-theme') === 'dark';
}

/* What the graph and the chart draw with, in the light theme and the dark:
   the site's colours are CSS, and cytoscape and Plotly are told them. */
var THEME = {
    edge:        ['#000', '#b0b9c3'],               // an arrow, and a circle's edge
    nodeBg:      ['white', '#151a20'],              // inside a circle
    text:        ['#5d6773', '#b0b9c3'],            // the text on an arrow
    textBg:      ['white', '#0d1015'],              // under it, and behind a picture
    nodeText:    ['black', '#f3b87b'],              // a nuclide's name in its circle
    levelFill:   ['#FFF4A3', '#5a4520'],            // a circle's level
    levelStroke: ['black', '#4a5562'],              // the level's top edge
    current:     ['#b0682a', '#f3b87b'],            // around the member the card or the keyboard is on
    paper:       ['rgb(253,254,255)', '#1b2128'],   // the chart's paper
    plot:        ['rgb(255,255,255)', '#151a20'],   // its plot area
    font:        ['#333', '#e4e8ec'],
    grid:        ['#eee', '#2c343d'],
    line:        ['#bbb', '#4a5562'],               // the axes
    total:       ['#454e59', '#b0b9c3'],            // the sum of the members
};
/* The colour in the theme on show, or in the one asked for: a picture to keep
   is drawn in the light one whatever the page is in. */
function themeColour(name, dark) {
    return THEME[name][(dark === undefined ? isDarkMode() : dark) ? 1 : 0];
}

/* Whatever draws with these is told when the theme changes. */
function onThemeChange(redraw) {
    new MutationObserver(redraw).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
}
