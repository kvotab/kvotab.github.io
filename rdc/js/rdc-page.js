/* ==========================================================================
   RADIONUCLIDE DECAY CHAINS (rdc.html): THE PAGE AROUND THE CHAIN

   The full window, the status line for what went wrong, the help, the
   colours of the theme on show, and the small things the other scripts
   share. The site's header, menu and footer are drawn by rdc.html itself, as
   on every page. The map of the page's scripts is in rdc.js.
   ========================================================================== */

/** A setting kept for the next visit; for this visit only where the browser keeps nothing. */
function storeSetting(key, value) {
    try { localStorage.setItem(key, value); } catch (error) { /* storage unavailable */ }
}

/* Below this width the element list is laid over the graph instead of
   beside it, and the chart window fills the screen: the breakpoint of
   rdc.css's NARROW SCREENS. */
function isNarrowScreen() {
    return window.matchMedia('(max-width: 600px)').matches;
}

/** A click on a dialog's backdrop, outside its box, closes it. */
function closeOnBackdrop(dialog, close) {
    dialog.addEventListener('click', function (event) { if (event.target === dialog) close(); });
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
(function () {
    var help = document.getElementById('myModal');
    document.getElementById('myBtn').addEventListener('click', function () { help.showModal(); });
    help.querySelector('.close').addEventListener('click', function () { help.close(); });
    closeOnBackdrop(help, function () { help.close(); });
})();

// ── The theme's colours ──────────────────────────────────────────────────────
function isDarkMode() {
    return document.documentElement.getAttribute('data-theme') === 'dark';
}

/* What the graph and the chart draw with, in the light theme and the dark:
   the site's colours are CSS, and cytoscape and Plotly are told them. */
var THEME = {
    edge:        ['#000', '#b0b9c3'],               // an arrow, and a circle's edge
    nodeBg:      ['white', '#151a20'],              // inside a circle
    text:        ['gray', '#b0b9c3'],               // the text on an arrow
    textBg:      ['white', '#0d1015'],              // under it, and behind a PNG
    nodeText:    ['black', '#f3b87b'],              // a nuclide's name in its circle
    levelFill:   ['#FFF4A3', '#5a4520'],            // a circle's level
    levelStroke: ['black', '#4a5562'],              // the level's top edge
    paper:       ['rgb(253,254,255)', '#1b2128'],   // the chart's paper
    plot:        ['rgb(255,255,255)', '#151a20'],   // its plot area
    font:        ['#333', '#e4e8ec'],
    grid:        ['#eee', '#2c343d'],
    line:        ['#bbb', '#4a5562'],               // the axes
};
function themeColour(name) {
    return THEME[name][isDarkMode() ? 1 : 0];
}

/* Whatever draws with these is told when the theme changes. */
function onThemeChange(redraw) {
    new MutationObserver(redraw).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
}
