/* ==========================================================================
   RADIONUCLIDE DECAY CHAINS (rdc.html): THE CHART WINDOW

   How the chain decays over time from the members' initial inventories, in
   the quantity chosen (Plotly), in a window of its own (jQuery UI): up when
   asked for or when an inventory is first given, a screen of its own on a
   phone. The window has two tabs, the chart and the table (rdc-table.js),
   which share its first line: the quantity and the unit of time. The map of
   the page's scripts is in rdc.js.
   ========================================================================== */

var CHARTDIALOG = $('#chartdialog');

/* How the chart is drawn, kept for the next visit: the two axes, linear or
   log, and whether the members' sum is a line of its own. */
var CHART_STORE = 'kvot.rdc.chart';
var XAXISTYPE = 'log';
var YAXISTYPE = 'linear';
var SHOW_TOTAL = false;
(function () {
    var kept = keptSetting(CHART_STORE);
    if (!kept) return;
    if (kept.x === 'linear') XAXISTYPE = 'linear';
    if (kept.y === 'log') YAXISTYPE = 'log';
    SHOW_TOTAL = kept.total === true;
})();
function storeChartSettings() {
    storeSetting(CHART_STORE, JSON.stringify({ x: XAXISTYPE, y: YAXISTYPE, total: SHOW_TOTAL }));
}

/* The unit of each quantity, by its value in the menu. */
var QUANTITY_UNITS = {
    Bq: 'Bq', Mole: 'mol', Mass: 'g', DCC_ing: 'Sv', DCC_ext: 'Sv\u00b7m\u00b3/s',
    Alpha_energy: 'MeV/s', Electron_energy: 'MeV/s', Photon_energy: 'MeV/s', Total_energy: 'MeV/s', Heat: 'W',
};

// ── The window ───────────────────────────────────────────────────────────────
/* The size the chart dialog wants, and the most the window can give it. A
   phone is narrower than 510, and jQuery UI writes the width onto the element,
   so asking for more than there is puts the right-hand side out of reach. */
const CHART_DIALOG_SIZE = { width: 510, height: 470 };

/* The narrowest it may be dragged, which is not the same number as the width
   it opens at — they were both 510, so the window could not be narrowed at
   all. Below this the settings have nowhere left to go. */
const CHART_DIALOG_MIN_WIDTH = 320;

function chartDialogSize() {
    return {
        width: Math.min(CHART_DIALOG_SIZE.width, window.innerWidth - 16),
        height: Math.min(CHART_DIALOG_SIZE.height, window.innerHeight - 100)
    };
}

/* On a phone's screen, held upright or sideways, the window is not a window: it
   fills the screen, and the size and position jQuery UI writes onto it are
   overridden in rdc.css, whose breakpoint this is. */
function chartFillsScreen() {
    return window.matchMedia('(max-width: 600px), (max-width: 960px) and (max-height: 480px)').matches;
}

/* Dragging and resizing a window that covers the screen can only move it off
   the screen, so there neither is offered. */
function fitChartDialogToScreen() {
    const full = chartFillsScreen();
    CHARTDIALOG.dialog('option', 'draggable', !full);
    CHARTDIALOG.dialog('option', 'resizable', !full);
    if (full) return;
    /* A press on a tab is not the start of a drag. */
    CHARTDIALOG.dialog('widget').draggable('option', 'cancel', '.ui-dialog-content, .ui-dialog-titlebar-close, .chart-tabs');
    const fitted = chartDialogSize();
    const current = CHARTDIALOG.dialog('option', 'width');
    CHARTDIALOG.dialog('option', 'minWidth', Math.min(CHART_DIALOG_MIN_WIDTH, fitted.width));
    /* Only ever shrinks it: a window the user has dragged larger on a desktop
       is left alone. */
    if (typeof current === 'number' && current > fitted.width) {
        CHARTDIALOG.dialog('option', 'width', fitted.width);
    }
}

$(function () {
    const size = chartDialogSize();
    CHARTDIALOG.dialog({
        /* Below the bar of decay data, which is below the header. */
        position: {
            my: 'left top',
            at: 'right bottom',
            of: $('#databar')
        },
        autoOpen: false,
        title: 'Decay over time',
        /* rdc.css draws the window by this class. */
        classes: { 'ui-dialog': 'ui-corner-all rdc-chart-window' },
        width: size.width,
        height: size.height,
        minHeight: 240,
        minWidth: Math.min(CHART_DIALOG_MIN_WIDTH, size.width),
    });
    /* The two tabs stand in the window's own bar, after its title. */
    CHARTDIALOG.dialog('widget').find('.ui-dialog-title').after(document.getElementById('chartTabs'));

    fitChartDialogToScreen();
    /*
      A rotation is a resize, and the window has to come back within the screen
      it now has — or stop being a window, if the screen it now has is a phone
      held upright.

      Listened for natively rather than through $(window).on('resize'):
      jQuery's .trigger() walks a simulated bubble path that ends at window, so
      the "resize" jQuery UI fires on the dialog for every frame of a drag
      arrived here as though the screen had changed. Setting minWidth from it
      sent jQuery UI back through _size(), which re-applies options.width — and
      options.width is still the old one until the drag stops. The window was
      put back to 510px on every frame, so it could not be resized at all.
    */
    window.addEventListener('resize', fitChartDialogToScreen);
});

var chartResizeFrame = null;
function resizeDecayChart() {
    if (chartResizeFrame !== null) return;
    chartResizeFrame = window.requestAnimationFrame(function () {
        chartResizeFrame = null;
        if (CHARTDIALOG[0].data) {
            getChartTopInset();
            Plotly.Plots.resize(CHARTDIALOG[0]);
        }
    });
}

window.addEventListener('resize', resizeDecayChart);

// Keep the Plotly canvas synchronized with the jQuery UI dialog while the
// resize handle is being dragged, not only after another chart input changes.
CHARTDIALOG.on('dialogresize dialogresizestop dialogopen', resizeDecayChart);

// Also observe layout-driven size changes that do not emit jQuery UI events.
if (typeof ResizeObserver === 'function') {
    new ResizeObserver(resizeDecayChart).observe(CHARTDIALOG[0]);
}

/*
  Whether the chart window is up used to follow the inventory in and out, with
  no way to say otherwise: it appeared as soon as any nuclide had an initial
  inventory and vanished when the last one was cleared.

  It still does that until anybody says anything about it, so adding a first
  becquerel shows what it does. From the moment the toggle or the window's own
  × is used, that choice holds: closed stays closed through an inventory
  change, and open stays open through one — including down to nothing, which
  is what the placeholder is for. Work in the window, a tab pressed or an
  amount given in the table, says that it is wanted too.

    null   nobody has said; follow the inventory
    true   asked for; stays up
    false  dismissed; stays down
*/
var chartChoice = null;
var chartClosingItself = false;

function chartIsOpen() {
    try { return !!CHARTDIALOG.dialog('isOpen'); } catch (error) { return false; }
}

/* Only while it is actually covering the screen: on a desktop the chart is a
   window beside the page, and the page keeps its own controls. */
function renderChartFullscreen() {
    document.body.classList.toggle('chart-fullscreen', chartIsOpen() && chartFillsScreen());
}
window.addEventListener('resize', renderChartFullscreen);

function renderChartToggle() {
    renderChartFullscreen();
    var button = document.getElementById('chartToggle');
    var open = chartIsOpen();
    button.setAttribute('aria-pressed', open ? 'true' : 'false');
    button.setAttribute('aria-expanded', open ? 'true' : 'false');
    var label = open ? 'Hide the decay chart and table' : 'Show the decay chart and table';
    button.setAttribute('aria-label', label);
    button.title = label;
}

/* What has the keyboard, if it is outside the window; where a text is being
   typed there, only if that is asked for. */
function keyboardElsewhere(typing) {
    var at = document.activeElement;
    if (!at || at === document.body || CHARTDIALOG.dialog('widget')[0].contains(at)) return null;
    return !typing || isTyping({ target: at }) ? at : null;
}

/* Closing because there is nothing to show is not the user saying anything,
   so it must not be recorded as their choice. Nor does it move the keyboard:
   jQuery UI gives it back to what had it when the window opened, which takes
   the rest of a name being typed in the search to somewhere else. */
function closeChartItself() {
    if (!chartIsOpen()) return;
    var at = keyboardElsewhere(false);
    if (at) CHARTDIALOG.dialog('instance').opener = $(at);
    chartClosingItself = true;
    CHARTDIALOG.dialog('close');
}

/* Opening because there is something to show leaves the keyboard in a field
   where a text is being typed: a field left commits what it holds. */
var chartOpensAside = false;
function openChartItself() {
    chartOpensAside = !!keyboardElsewhere(true);
    var itself = CHARTDIALOG.dialog('instance');
    if (chartOpensAside) itself._focusTabbable = function () {};
    CHARTDIALOG.dialog('open');
    delete itself._focusTabbable;
    chartOpensAside = false;
}

function toggleChart() {
    chartChoice = !chartIsOpen();
    if (chartChoice) {
        CHARTDIALOG.dialog('open');
        runAndUpdateChart();
    } else {
        CHARTDIALOG.dialog('close');
    }
}

CHARTDIALOG.on('dialogclose', function () {
    if (chartClosingItself) chartClosingItself = false;
    else chartChoice = false;
    renderChartToggle();
});

CHARTDIALOG.on('dialogopen', function () {
    renderChartToggle();
    /*
      jQuery UI hands focus to the first tabbable thing inside the window,
      which here is the quantity menu — and a menu that takes focus the moment
      the window appears is a menu nobody asked to open. The window itself
      takes it instead; it carries tabIndex -1 for exactly this, and Escape and
      Tab both still work from there.
    */
    if (chartOpensAside) return;
    var frame = CHARTDIALOG.closest('.ui-dialog');
    if (frame.length) frame[0].focus({ preventScroll: true });
});

// ── The tabs ─────────────────────────────────────────────────────────────────
/* 'chart' or 'table'. */
var chartTab = 'chart';

function setChartTab(tab) {
    chartTab = tab;
    CHARTDIALOG[0].classList.toggle('show-table', tab === 'table');
    [['chartTabChart', 'chart'], ['chartTabTable', 'table']].forEach(function (pair) {
        var button = document.getElementById(pair[0]), on = pair[1] === tab;
        button.setAttribute('aria-selected', on ? 'true' : 'false');
        button.tabIndex = on ? 0 : -1;
    });
    document.getElementById('timelabel').textContent = tab === 'table' ? 'Times' : 'Time horizon';
    document.getElementById('timelabel').htmlFor = tab === 'table' ? 'tabletimes' : 'timeinput';
}

/* The quantity shown changes the levels as well as the chart. */
function updateLevelICrunAndUpdateChart() {
    placeChanged();
    updateLevel('IC');
    runAndUpdateChart();
}

document.addEventListener('DOMContentLoaded', function () {
    document.getElementById('chartToggle').addEventListener('click', toggleChart);
    document.getElementById('chartunit').addEventListener('change', updateLevelICrunAndUpdateChart);
    document.getElementById('timeinput').addEventListener('change', timeSettingChanged);
    document.getElementById('timeunit').addEventListener('change', timeSettingChanged);
    var tabs = document.getElementById('chartTabs');
    tabs.addEventListener('click', function (event) {
        var tab = event.target.closest('[role=tab]');
        if (!tab) return;
        chartChoice = true;
        setChartTab(tab.dataset.tab);
        runAndUpdateChart();
    });
    tabs.addEventListener('keydown', function (event) {
        if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
        event.preventDefault();
        var other = tabs.querySelector('[role=tab][aria-selected=false]');
        other.click();
        other.focus();
    });
    document.getElementById('chartLogX').addEventListener('click', function () {
        XAXISTYPE = XAXISTYPE === 'log' ? 'linear' : 'log';
        chartSwitched();
    });
    document.getElementById('chartLogY').addEventListener('click', function () {
        YAXISTYPE = YAXISTYPE === 'log' ? 'linear' : 'log';
        chartSwitched();
    });
    document.getElementById('chartTotal').addEventListener('click', function () {
        SHOW_TOTAL = !SHOW_TOTAL;
        chartSwitched();
    });
    document.getElementById('chartFill').addEventListener('click', function () { giveStart(false); });
    document.getElementById('chartFillAll').addEventListener('click', function () { giveStart(true); });
    setChartTab('chart');
    renderChartSwitches();
    renderChartToggle();
});

/* A time horizon typed, or another unit: the slider under the chain runs to it too. */
function timeSettingChanged() {
    placeChanged();
    updateLevel('IC');
    runAndUpdateChart();
}

function renderChartSwitches() {
    [['chartLogX', XAXISTYPE === 'log'], ['chartLogY', YAXISTYPE === 'log'], ['chartTotal', SHOW_TOTAL]].forEach(function (pair) {
        document.getElementById(pair[0]).setAttribute('aria-pressed', pair[1] ? 'true' : 'false');
    });
}
function chartSwitched() {
    placeChanged();
    storeChartSettings();
    renderChartSwitches();
    runAndUpdateChart();
}

// ── The decay of the chain on show ───────────────────────────────────────────
/* The chain made ready for its decay (decaySystem()), when it is first asked
   for after a chain is drawn; drawChain() lets it go. */
var chainDecay = null;
function systemShown() {
    if (!chainDecay) chainDecay = decaySystem(chainMembers(), getRn);
    return chainDecay;
}

/* The activity each member starts with, in the system's order. */
function startActivities(system) {
    return Float64Array.from(system.names, function (name) { return Number(CY.getElementById(name).data('IC')) || 0; });
}

function inventoryGiven() {
    return decayingMembers().some(function (name) { return CY.getElementById(name).data('IC') > 0; });
}

/* The members in the order of the chart's lines: those that decay by their
   numbers, then the stable ones. */
function chartMembers() {
    var decaying = decayingMembers();
    return decaying.concat(chainMembers().filter(function (name) { return !decaying.includes(name); }));
}

/** The start with a becquerel, and nothing else; or its daughters in
    equilibrium with it too, at what it has now if it has something. */
function giveStart(withDaughters) {
    var start = CY.nodes().first();
    if (start.empty()) return;
    var bq = withDaughters && start.data('IC') > 0 ? start.data('IC') : 1;
    var system = systemShown(), ratios = equilibrium(system, start.id());
    CY.batch(function () {
        decayingMembers().forEach(function (name) {
            CY.getElementById(name).data('IC', name === start.id() ? bq : withDaughters ? bq * ratios[system.at.get(name)] : 0);
        });
    });
    if (withDaughters && ratios.filter(function (ratio) { return ratio > 0; }).length < 2) {
        notifyUser('No daughter comes into equilibrium with ' + start.id() + ': each lives as long as it does, or longer.', { tone: 'info' });
    }
    inventoryChanged();
}

// ── The chart ────────────────────────────────────────────────────────────────
/* The plot starts under the settings laid over its top, and Plotly's own
   buttons stand at the right end of their second line, or under it where the
   window is too narrow for both (rdc.css). */
function getChartTopInset() {
    var head = document.getElementById('chartHead').getBoundingClientRect();
    var view = document.getElementById('chartView').getBoundingClientRect();
    CHARTDIALOG[0].style.setProperty('--chart-toolbar-top', Math.round(view.bottom - head.top - 32) + 'px');
    CHARTDIALOG[0].style.setProperty('--chart-head', Math.ceil(head.height) + 'px');
    return Math.ceil(head.height);
}

/* An axis of the chart, in the theme's colours. The numbers on it are plain or
   powers of ten: Plotly would write 1M and 10B. */
function chartAxis(title, type, dark) {
    return {
        title: { text: title, font: { color: themeColour('font', dark) } },
        type: type,
        exponentformat: 'power',
        hoverformat: '.4g',
        mirror: true, ticks: 'outside', showline: true,
        linecolor: themeColour('line', dark),
        gridcolor: themeColour('grid', dark),
        tickfont: { color: themeColour('font', dark) },
    };
}

/* The theme changed: the chart on show in its colours. Behind the table it is
   drawn when its tab is pressed. */
onThemeChange(function () {
    if (!CHARTDIALOG[0].data || !chartIsOpen() || chartTab !== 'chart') return;
    if (chartRun && inventoryGiven()) drawChart(); else drawEmptyChart();
});

/*
  A window kept open through the inventory being cleared has nothing to plot,
  and a bare pair of axes does not say why: the panel over it does (rdc.html's
  #chartEmpty), with a button that gives the start something.
*/
function drawEmptyChart() {
    chartRun = null;
    var start = CY.nodes().first();
    document.getElementById('chartEmptyText').textContent = start.empty()
        ? 'Choose a radionuclide in the element list, or search for one, to see how it decays.'
        : 'Nothing to decay yet. Give a nuclide of the chain an initial amount: from its menu, in the table, or here.';
    document.getElementById('chartEmptyButtons').hidden = start.empty();
    if (!start.empty()) document.getElementById('chartFill').textContent = '1 Bq of ' + start.id();
    getChartTopInset();
    Plotly.react(CHARTDIALOG[0], [], {
        autosize: true,
        paper_bgcolor: themeColour('paper'),
        plot_bgcolor: themeColour('paper'),
        margin: { t: 0, r: 0, b: 0, l: 0 },
        xaxis: { visible: false },
        yaxis: { visible: false },
    }, {
        /* Zoom and pan over an empty panel are controls for nothing. react()
           applies a config, so the real one comes back with the data. */
        displayModeBar: false,
        responsive: true
    });
    placeTimeMark();
    resizeDecayChart();
}

/* The horizon in the time unit chosen, or null: said where it is no time. */
function chartHorizon() {
    var field = document.getElementById('timeinput'), horizon = readNumber(field.value);
    if (!Number.isFinite(horizon) || horizon <= 0) {
        field.setCustomValidity('Enter a time greater than zero, such as 100 or 2,5e3.');
        field.setAttribute('aria-invalid', 'true');
        if (chartTab === 'chart') field.reportValidity();
        showUserError('The chart time must be a positive finite number.');
        return null;
    }
    field.setCustomValidity('');
    field.removeAttribute('aria-invalid');
    return horizon;
}

/* What the chart shows, for its files too: the members in the order of its
   lines, the times in the unit chosen, and each member's values. */
var chartRun = null;

/** How the chain decays to the horizon, in the quantity chosen. */
function runChart(horizon) {
    var select = document.getElementById('chartunit'), unit = select.value;
    var timeunit = document.getElementById('timeunit').value;
    var scale = yearsIn(timeunit);   // the half-lives' years in one of the unit
    var system = systemShown();
    var times = timeGrid(horizon, CHART_POINTS);
    var run = decayOver(system, startActivities(system), times.map(function (t) { return t * scale; }));
    var values = valuesOver(system, run, unit, chartMembers());
    return {
        start: CY.nodes().first().id(), source: DB.label, settings: chainMade ? chainMade.settings : null,
        quantity: select.options[select.selectedIndex].text, unit: unit, timeunit: timeunit, times: times,
        rows: values.rows, total: values.total,
    };
}

/* The chart as Plotly takes it, in the theme on show or, for a picture to
   keep, in the light one. */
function chartFigure(run, dark) {
    var traces = run.rows.map(function (row) {
        var data = CY.getElementById(row.name).data();
        return {
            x: run.times, y: row.values, name: row.name, mode: 'lines',
            line: { color: data.type === TYPE_STABLE ? themeColour('edge', dark) : rgbText(data.color), dash: data.dash },
        };
    });
    if (SHOW_TOTAL && traces.length > 1) {
        traces.push({ x: run.times, y: run.total, name: 'Total', mode: 'lines', line: { color: themeColour('total', dark), width: 3, dash: '1px,3px' } });
    }
    traces = prepareDataForXAxis(traces, XAXISTYPE);
    var xaxis = chartAxis('Time (' + run.timeunit + 's)', XAXISTYPE, dark);
    var yaxis = chartAxis(run.quantity, YAXISTYPE, dark);
    /* A member grows in from nothing, through powers of ten nobody looks for:
       twelve of them under the greatest value are shown, more by zooming out. */
    if (YAXISTYPE === 'log') {
        var most = 0, least = Infinity;
        traces.forEach(function (trace) { trace.y.forEach(function (v) { if (v > most) most = v; if (v > 0 && v < least) least = v; }); });
        if (most > 0) yaxis.range = [Math.log10(Math.max(least, most * 1e-12)) - 0.2, Math.log10(most) + 0.3];
    }
    return {
        data: traces,
        layout: {
            autosize: true,
            paper_bgcolor: themeColour('paper', dark),
            plot_bgcolor: themeColour('plot', dark),
            margin: { t: 12, r: 16, b: 48, l: 64 },
            font: { family: 'IBM Plex Sans, Helvetica Neue, Helvetica, Arial, sans-serif', size: 12, color: themeColour('font', dark) },
            showlegend: true,
            legend: { itemsizing: 'constant', tracegroupgap: 0 },
            xaxis: xaxis,
            yaxis: yaxis,
        },
    };
}

/* The run on show drawn. A zoom, the lines put away in the legend and the
   buttons at the top stay as they were set, until the chart is of another
   chain, quantity or time. */
function drawChart() {
    var figure = chartFigure(chartRun);
    figure.layout.margin.t += getChartTopInset();
    figure.layout.uirevision = [DB.key, chartRun.start, chartRun.unit, chartRun.timeunit, chartRun.times[chartRun.times.length - 1], XAXISTYPE, YAXISTYPE].join(' ');
    figure.layout.modebar = { uirevision: 'kept' };
    Plotly.react(CHARTDIALOG[0], figure.data, figure.layout, {
        /* Always on show, not only under the pointer (Plotly's default). */
        displayModeBar: true,
        displaylogo: false,
        responsive: true,
        modeBarButtons: [['zoom2d', 'pan2d', 'resetScale2d'], ['toggleSpikelines', 'hoverClosestCartesian', 'hoverCompareCartesian']],
    });
    resizeDecayChart();

    /* A line the pointer is on lights its circle. react() keeps the listeners
       of the plot it updates, so they are put on afresh rather than added again. */
    var chart = CHARTDIALOG[0];
    ['plotly_hover', 'plotly_unhover', 'plotly_doubleclick', 'plotly_afterplot'].forEach(function (name) { chart.removeAllListeners(name); });
    chart.on('plotly_hover', function (event) {
        lightMembers(event.points.map(function (point) { return point.data.name; }).filter(function (name) { return !CY.getElementById(name).empty(); }));
    });
    chart.on('plotly_unhover', function () { lightMembers([]); });
    chart.on('plotly_doubleclick', function () { doublePress = true; });
    chart.on('plotly_afterplot', placeTimeMark);
    placeTimeMark();
}

// ── The pointer on the chart ─────────────────────────────────────────────────
/*
  The time under it, in years, or null: anywhere over the plot, where Plotly
  tells only of a line that is near. The circles, and the slider under the
  chain, follow it, and go back to the time they are held at when it leaves;
  a press without a drag holds them there.
*/
var chartTime = null;
function timeUnder(event) {
    var plot = chartRun && chartTab === 'chart' && CHARTDIALOG[0].querySelector('.nsewdrag');
    if (!plot) return null;
    var box = plot.getBoundingClientRect(), x = event.clientX - box.left, y = event.clientY - box.top;
    if (!(x >= 0 && x <= box.width && y >= 0 && y <= box.height)) return null;
    var time = CHARTDIALOG[0]._fullLayout.xaxis.p2d(x);
    return Math.max(0, Math.min(time, chartRun.times[chartRun.times.length - 1])) * yearsIn(chartRun.timeunit);
}

/* The place among the chart's times of the one nearest to a time, as its axis has them. */
function nearestPoint(time) {
    var scale = XAXISTYPE === 'log' ? Math.log : Number;
    var t = scale(time / yearsIn(chartRun.timeunit)), times = chartRun.times;
    for (var i = XAXISTYPE === 'log' ? 1 : 0; i < times.length - 1; i++) if (t < (scale(times[i]) + scale(times[i + 1])) / 2) return i;
    return times.length - 1;
}

function followChartPointer(event) {
    if (playFrame) return;   // the circles are the play's
    var time = event ? timeUnder(event) : null;
    if (time === null && chartTime === null) return;
    if (time === null) updateLevel('IC');
    else {
        chartTime = time;
        var at = nearestPoint(time);
        updateLevel('level', chartRun.rows.map(function (row) { return row.name; }), chartRun.rows.map(function (row) { return row.values[at]; }));
    }
    renderTimeStrip();
}
CHARTDIALOG[0].addEventListener('mousemove', followChartPointer);
CHARTDIALOG[0].addEventListener('mouseleave', function () { followChartPointer(null); });
CHARTDIALOG.on('dialogclose', function () { followChartPointer(null); });

/* The click of a press is Plotly's own, and that of a tap has no place in it:
   the finger's is where it went down. The second press of a double one, which
   zooms out, lets go of what the first held. */
var pressedAt = null;
var doublePress = false;
var heldBefore = 0;
CHARTDIALOG[0].addEventListener('pointerdown', function (event) { pressedAt = event; }, true);
CHARTDIALOG[0].addEventListener('click', function (event) {
    var second = doublePress;
    doublePress = false;
    var time = event.target.closest('.nsewdrag') ? timeUnder(event.clientX || event.clientY || !pressedAt ? event : pressedAt) : null;
    if (time === null) return;
    if (second) { setShownTime(heldBefore); return; }
    heldBefore = shownTime;
    placeChanged();
    setShownTime(time);
});

/*
  The chain's decay from the members' initial inventories, in the quantity
  chosen: the chart to the time horizon, or the table at its times; or no
  window at all, or what there is to do, while no member has an inventory.
  The slider under the chain and the nuclide's card follow.
*/
function runAndUpdateChart() {
    clearUserError();
    var given = inventoryGiven();
    renderTimeStrip();
    refreshCard();
    CHARTDIALOG[0].classList.toggle('is-empty', !given);
    if (!given && chartChoice !== true) { closeChartItself(); return; }
    if (chartChoice !== false && !chartIsOpen()) openChartItself();
    /* Nothing to draw into: a window that is down has no size, and Plotly
       cannot lay a chart out against one. It is redrawn when it comes back. */
    if (!chartIsOpen()) return;
    CHARTDIALOG.dialog('option', 'title', CY.nodes().empty() ? 'Decay over time' : 'Decay of ' + CY.nodes().first().id());

    try {
        if (chartTab === 'table') { drawTable(); return; }
        if (!given) { drawEmptyChart(); return; }
        var horizon = chartHorizon();
        if (horizon === null) return;
        chartRun = runChart(horizon);
    } catch (error) {
        showUserError('The decay calculation could not be completed. Try a shorter time range or review the inventory values.', error);
        return;
    }
    drawChart();
}
