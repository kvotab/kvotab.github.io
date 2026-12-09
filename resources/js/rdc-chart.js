/* ==========================================================================
   RADIONUCLIDE DECAY CHAINS (rdc.html): THE CHART WINDOW

   How the chain decays over time from the members' initial inventories, in
   the quantity chosen (Plotly), in a window of its own (jQuery UI): up when
   asked for or when an inventory is first given, a screen of its own on a
   phone. The map of the page's scripts is in rdc.js.
   ========================================================================== */

var CHARTDIALOG = $('#chartdialog');
var YAXISTYPE = 'linear';
var XAXISTYPE = 'log';

// ── The window ───────────────────────────────────────────────────────────────
/* The size the chart dialog wants, and the most the window can give it. A
   phone is narrower than 510, and jQuery UI writes the width onto the element,
   so asking for more than there is puts the right-hand side out of reach. */
const CHART_DIALOG_SIZE = { width: 510, height: 450 };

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

/* Below the narrow screens' width the window is not a window: it fills the
   screen, and the size and position jQuery UI writes onto it are overridden
   in rdc.css. Dragging and resizing a window that covers the screen can only
   move it off the screen, so on a phone neither is offered. */
function fitChartDialogToScreen() {
    const full = isNarrowScreen();
    CHARTDIALOG.dialog('option', 'draggable', !full);
    CHARTDIALOG.dialog('option', 'resizable', !full);
    if (full) return;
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
        title: 'Radionuclide decay evolution',
        /* rdc.css draws the window by this class. */
        classes: { 'ui-dialog': 'ui-corner-all rdc-chart-window' },
        width: size.width,
        height: size.height,
        minHeight: 200,
        minWidth: Math.min(CHART_DIALOG_MIN_WIDTH, size.width),
    });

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
  is what the placeholder is for.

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
    document.body.classList.toggle('chart-fullscreen', chartIsOpen() && isNarrowScreen());
}
window.addEventListener('resize', renderChartFullscreen);

function renderChartToggle() {
    renderChartFullscreen();
    var button = document.getElementById('chartToggle');
    var open = chartIsOpen();
    button.setAttribute('aria-pressed', open ? 'true' : 'false');
    button.setAttribute('aria-expanded', open ? 'true' : 'false');
    var label = open ? 'Hide the decay chart' : 'Show the decay chart';
    button.setAttribute('aria-label', label);
    button.title = label;
}

/* Closing because there is nothing to show is not the user saying anything,
   so it must not be recorded as their choice. */
function closeChartItself() {
    if (!chartIsOpen()) return;
    chartClosingItself = true;
    CHARTDIALOG.dialog('close');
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
    var frame = CHARTDIALOG.closest('.ui-dialog');
    if (frame.length) frame[0].focus({ preventScroll: true });
});

/* The quantity shown changes the levels as well as the chart. */
function updateLevelICrunAndUpdateChart() {
    updateLevel('IC');
    runAndUpdateChart();
}

document.addEventListener('DOMContentLoaded', function () {
    document.getElementById('chartToggle').addEventListener('click', toggleChart);
    document.getElementById('chartunit').addEventListener('change', updateLevelICrunAndUpdateChart);
    document.getElementById('timeinput').addEventListener('change', runAndUpdateChart);
    document.getElementById('timeunit').addEventListener('change', runAndUpdateChart);
    renderChartToggle();
});

// ── The chart ────────────────────────────────────────────────────────────────
/* The plot starts under the settings bar laid over its top, and the
   toolbar sits just above that (rdc.css reads --chart-toolbar-top). */
function getChartTopInset() {
    var settings = document.getElementById('settings');
    var height = Math.ceil(settings.getBoundingClientRect().height);
    var inset = height + 28;
    CHARTDIALOG[0].style.setProperty('--chart-toolbar-top', inset + 'px');
    return inset;
}

/* An axis of the chart, in the theme's colours. */
function chartAxis(title, type) {
    return {
        title: title,
        type: type,
        mirror: true, ticks: 'outside', showline: true,
        linecolor: themeColour('line'),
        gridcolor: themeColour('grid'),
        tickfont: { color: themeColour('font') },
        titlefont: { color: themeColour('font') },
    };
}

/* The theme changed: the chart on show in its colours. */
onThemeChange(function () {
    if (!CHARTDIALOG[0].data) return;
    var colours = { paper_bgcolor: themeColour('paper'), plot_bgcolor: themeColour('plot'), 'font.color': themeColour('font') };
    ['xaxis', 'yaxis'].forEach(function (axis) {
        colours[axis + '.gridcolor'] = themeColour('grid');
        colours[axis + '.linecolor'] = themeColour('line');
        colours[axis + '.tickfont.color'] = themeColour('font');
        colours[axis + '.titlefont.color'] = themeColour('font');
    });
    Plotly.relayout(CHARTDIALOG[0], colours);
});

/*
  A window kept open through the inventory being cleared has nothing to plot,
  and a bare pair of axes does not say why.
*/
function drawEmptyChart() {
    Plotly.react(CHARTDIALOG[0], [], {
        autosize: true,
        paper_bgcolor: themeColour('paper'),
        plot_bgcolor: themeColour('paper'),
        margin: { t: getChartTopInset() + 12, r: 20, b: 20, l: 20 },
        font: { color: themeColour('font') },
        xaxis: { visible: false },
        yaxis: { visible: false },
        annotations: [{
            text: 'No initial inventory.<br>Give a nuclide one to see how it decays.',
            xref: 'paper', yref: 'paper', x: 0.5, y: 0.5,
            showarrow: false, align: 'center',
            font: { color: themeColour('font'), size: 14 }
        }]
    }, {
        /* Zoom, pan and download over an empty panel are seven controls for
           nothing. react() applies a config, so the real one comes back with
           the data. */
        displayModeBar: false,
        responsive: true
    });
    resizeDecayChart();
}

/*
  The chain's decay from the members' initial inventories, to the time
  horizon, in the quantity chosen; or no chart at all, or the placeholder,
  while no member has an inventory.
*/
function runAndUpdateChart() {
    clearUserError();
    var order = decayingMembers();
    var n = order.length;
    var y0 = order.map(function (id) { return CY.getElementById(id).data().IC; });
    var totact = 0;
    for (var i = 0; i < n; i++) totact = totact + y0[i];
    if (totact === 0) {
        if (chartChoice === true) drawEmptyChart();
        else closeChartItself();
        return;
    }
    if (chartChoice !== false && !chartIsOpen()) CHARTDIALOG.dialog('open');
    /* Nothing to draw into: a window that is down has no size, and Plotly
       cannot lay a chart out against one. It is redrawn when it comes back. */
    if (!chartIsOpen()) return;

    var timeInputElement = document.getElementById('timeinput'), endtime = readNumber(timeInputElement.value);
    if (!Number.isFinite(endtime) || endtime <= 0) {
        timeInputElement.setCustomValidity('Enter a time greater than zero, such as 100 or 2,5e3.');
        timeInputElement.reportValidity();
        showUserError('The chart time must be a positive finite number.');
        return;
    }
    timeInputElement.setCustomValidity('');
    var timeunit = document.getElementById('timeunit').value;
    var timescale = yearsIn(timeunit);   // the half-lives' years in one of the unit
    var records = order.map(getRn);
    var result;
    // The chain is linear with a constant matrix, so the matrix is the whole
    // right-hand side: dy/dt = A * y.
    try {
        result = solveDecayChain(decayMatrix(order, records), y0, endtime * timescale, { rtol: 1e-6, atol: 1e-20 });
    } catch (error) {
        showUserError('The decay calculation could not be completed. Try a shorter time range or review the inventory values.', error);
        return;
    }
    if (!result || !Array.isArray(result.tout) || !Array.isArray(result.yout)) {
        showUserError('The decay solver returned an invalid result.');
        return;
    }
    var tout = result.tout.map(function (x) { return x / timescale; });

    var sel = document.getElementById('chartunit');
    var unit = sel.value;
    var yaxistitle = sel.options[sel.selectedIndex].text;
    var data = order.map(function (id, i) {
        var node = CY.getElementById(id);
        var multfac = quantityFactor(records[i], unit);
        return {
            x: tout,
            y: result.yout[i].map(function (x) { return x * multfac; }),
            name: id,
            line: { color: rgbText(node.data().color), dash: node.data().dash }
        };
    });
    Plotly.react(CHARTDIALOG[0], prepareDataForXAxis(data, XAXISTYPE), {
        autosize: true,
        paper_bgcolor: themeColour('paper'),
        plot_bgcolor: themeColour('plot'),
        margin: { t: getChartTopInset() + 12, r: 28, b: 70, l: 72 },
        font: { color: themeColour('font') },
        yaxis: chartAxis(yaxistitle, YAXISTYPE),
        xaxis: chartAxis('Time (' + timeunit + 's)', XAXISTYPE),
    }, {
        /* Always on show, not only under the pointer (Plotly's default). */
        displayModeBar: true,
        displaylogo: false,
        responsive: true,
        toImageButtonOptions: {
            format: 'svg',
            filename: yaxistitle,
            height: 500, width: 700, scale: 1
        },
        modeBarButtonsToRemove: ['resetScale2d', 'zoomIn2d', 'zoomOut2d', 'autoScale2d'],
        modeBarButtonsToAdd: [{
            name: 'downloadCsv',
            title: 'Download data as csv',
            icon: Plotly.Icons.disk,
            click: function () {
                var csv = chartCsv({
                    source: DB.label,
                    settings: DB.ensdf && chainMade ? chainMade.settings : null,
                    quantity: yaxistitle,
                    timeunit: timeunit,
                    names: order,
                    inventory: order.map(function (id) { return CY.getElementById(id).data('IC'); }),
                    traces: data,
                });
                var blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
                saveAs(blob, String(yaxistitle).replace(/[^a-z0-9._-]+/gi, '_') + '.csv');
            },
        }, {
            name: 'linLogY',
            title: 'Toggle linear/logarithmic ' + yaxistitle + '-scale',
            icon: {
                width: 448, height: 512,
                path: 'M246.6 41.4c-12.5-12.5-32.8-12.5-45.3 0l-160 160c-12.5 12.5-12.5 32.8 0 45.3s32.8 12.5 45.3 0L224 109.3 361.4 246.6c12.5 12.5 32.8 12.5 45.3 0s12.5-32.8 0-45.3l-160-160zm160 352l-160-160c-12.5-12.5-32.8-12.5-45.3 0l-160 160c-12.5 12.5-12.5 32.8 0 45.3s32.8 12.5 45.3 0L224 301.3 361.4 438.6c12.5 12.5 32.8 12.5 45.3 0s12.5-32.8 0-45.3z'
            },
            click: function (gd) {
                YAXISTYPE = gd.layout.yaxis.type === 'linear' ? 'log' : 'linear';
                Plotly.relayout(CHARTDIALOG[0], { 'yaxis.type': YAXISTYPE });
            },
        }, {
            name: 'linLogX',
            title: 'Toggle linear/logarithmic time-scale',
            icon: {
                width: 512, height: 512,
                path: 'M470.6 278.6c12.5-12.5 12.5-32.8 0-45.3l-160-160c-12.5-12.5-32.8-12.5-45.3 0s-12.5 32.8 0 45.3L402.7 256 265.4 393.4c-12.5 12.5-12.5 32.8 0 45.3s32.8 12.5 45.3 0l160-160zm-352 160l160-160c12.5-12.5 12.5-32.8 0-45.3l-160-160c-12.5-12.5-32.8-12.5-45.3 0s-12.5 32.8 0 45.3L210.7 256 73.4 393.4c-12.5 12.5-12.5 32.8 0 45.3s32.8 12.5 45.3 0z'
            },
            click: function (gd) {
                XAXISTYPE = gd.layout.xaxis.type === 'linear' ? 'log' : 'linear';
                runAndUpdateChart();
            },
        }, 'togglespikelines', 'hoverclosest', 'hovercompare'],
        showEditInChartStudio: true,
        plotlyServerURL: 'https://chart-studio.plotly.com',
    });
    resizeDecayChart();

    /* The circles follow the chart's pointer. react() keeps the listeners of
       the plot it updates, so they are put on afresh rather than added again. */
    CHARTDIALOG[0].removeAllListeners('plotly_hover');
    CHARTDIALOG[0].removeAllListeners('plotly_unhover');
    CHARTDIALOG[0].on('plotly_hover', function (event) {
        var rn = event.points.map(function (d) { return d.data.name; });
        var y = event.points.map(function (d) { return d.y; });
        pointChart(rn, rn.length > 1 ? y : null);
    }).on('plotly_unhover', function () {
        pointChart([], null);
    });
}
