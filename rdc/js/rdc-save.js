/* ==========================================================================
   RADIONUCLIDE DECAY CHAINS (rdc.html): PICTURES, FILES AND THE LINK

   The two save menus: the one in the bar, for the chain -- a picture of it,
   an Excel workbook of everything there is on it, a link to it -- and the
   chart window's, for what its open tab shows. Pictures are drawn in the
   light theme's colours whatever the page is in, for paper and for slides.
   The rows of the files are rdc.js's, the chain's picture is
   rdc-picture.js's. The map of the page's scripts is in rdc.js.
   ========================================================================== */

/* The writer of Excel files, loaded when the first one is asked for. */
var WORKBOOK_SCRIPTS = [
    { src: 'https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js', integrity: 'sha384-+mbV2IY1Zk/X1p/nWllGySJSUN8uMs+gUAN10Or95UBH0fpj6GfKgPmgC5EXieXG', there: function () { return window.JSZip; } },
    { src: './resources/js/xlsxwrite.js?v=20261004', there: function () { return window.XlsxWriter; } },
];

/* What is copied, said once it is; and said, with what to do instead, where
   the browser does not let the page copy. note: what else there is to know. */
function copied(what, promise, instead, note) {
    var more = note ? ' ' + note : '';
    return promise.then(function () { notifyUser(what + ' copied.' + more, { tone: 'success' }); }, function (error) {
        ignoreFailure('rdc:copy', error);
        notifyUser('The browser did not let the page copy. ' + instead + more);
    });
}
function copyPicture(what, blob) {
    var written;
    /* The picture as a promise: Safari takes a copy only while the press lasts. */
    try { written = navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]); } catch (error) { written = Promise.reject(error); }
    blob.catch(function () { /* said by the copy that fails with it */ });
    return copied(what, written, 'Save it as a PNG file instead.');
}

// ── The chain's picture ──────────────────────────────────────────────────────
var textMeasure = null;
function measureText(text, size, bold) {
    if (!textMeasure) textMeasure = document.createElement('canvas').getContext('2d');
    textMeasure.font = (bold ? 'bold ' : '') + size + 'px "Helvetica Neue", Helvetica, "Liberation Sans", Arial, sans-serif';
    return textMeasure.measureText(text).width;
}

/** The chain as it is drawn, circles moved by hand and levels too: {svg, width, height}. */
function chainPicture() {
    var start = CY.nodes().first().id();
    var point = function (p) { return { x: p.x, y: p.y }; };
    var about = DB.label + (chainMade ? '; ' + chainMade.settings.branch.text + ', ' + chainMade.settings.life.text : '') + '. Drawn by https://kvotab.se/rdc.html';
    return RdcPicture.draw({
        title: 'Decay chain of ' + start,
        about: about,
        measure: measureText,
        circles: CY.nodes().filter(function (node) { return !isFission(node); }).map(function (node) {
            var data = node.data();
            return { x: node.position('x'), y: node.position('y'), r: NUCLIDE_SIZE / 2, mass: data.A + data.state, symbol: data.Element, z: data.Z, life: data.Halflife, level: data.level };
        }),
        arrows: CY.edges().map(function (edge) {
            var bend = edge.data('bend') && edge.controlPoints();
            return {
                from: point(edge.sourceEndpoint()), to: point(edge.targetEndpoint()), bend: bend && bend.length ? point(bend[0]) : null,
                label: point(edge.midpoint()), lines: (modeText(edge.data('mode')) + '\n' + edge.data('br')).split('\n'), dashed: edge.data('mode') === 'SF',
            };
        }),
        colours: {
            paper: themeColour('textBg', false), line: themeColour('edge', false), circle: themeColour('nodeBg', false), name: themeColour('nodeText', false),
            text: themeColour('text', false), level: themeColour('levelFill', false), levelEdge: themeColour('levelStroke', false),
        },
    });
}

/* An SVG document as a PNG file: three dots to a pixel of it, fewer where that
   is more than the browser can draw on. */
var PICTURE_SCALES = [3, 2, 1.5, 1, 0.5];
var MOST_DOTS = 64e6;
function pngOf(picture) {
    var image = new Image();
    var url = URL.createObjectURL(new Blob([picture.svg], { type: 'image/svg+xml' }));
    var at = function (scale) {
        if (picture.width * picture.height * scale * scale > MOST_DOTS || Math.max(picture.width, picture.height) * scale > 16000) return Promise.resolve(null);
        var canvas = document.createElement('canvas');
        canvas.width = Math.round(picture.width * scale);
        canvas.height = Math.round(picture.height * scale);
        canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
        return new Promise(function (resolve) { canvas.toBlob(resolve, 'image/png'); });
    };
    return new Promise(function (resolve, reject) {
        image.onload = resolve;
        image.onerror = function () { reject(new Error('the picture could not be drawn')); };
        image.src = url;
    }).then(async function () {
        for (var i = 0; i < PICTURE_SCALES.length; i++) {
            var blob = await at(PICTURE_SCALES[i]);
            if (blob) return blob;
        }
        throw new Error('the chain is too large for a picture');
    }).finally(function () { URL.revokeObjectURL(url); });
}

// ── The workbook ─────────────────────────────────────────────────────────────
/* Once, though the workbook is asked for again while they are on their way. */
var workbookWriter = null;
function loadWorkbookWriter() {
    if (!workbookWriter) workbookWriter = loadWorkbookScripts().catch(function (error) { workbookWriter = null; throw error; });
    return workbookWriter;
}
async function loadWorkbookScripts() {
    for (var i = 0; i < WORKBOOK_SCRIPTS.length; i++) {
        var one = WORKBOOK_SCRIPTS[i];
        if (one.there()) continue;
        await new Promise(function (resolve, reject) {
            var script = document.createElement('script');
            script.src = one.src;
            if (one.integrity) { script.integrity = one.integrity; script.crossOrigin = 'anonymous'; }
            script.onload = resolve;
            script.onerror = function () { script.remove(); reject(new Error(one.src.split('/').pop() + ' did not load')); };
            document.head.append(script);
        });
    }
}

/* What the workbook says of itself. */
function aboutTheWorkbook(start, table) {
    var rows = [['Decay chain of', start], ['Data source', DB.label]];
    if (chainMade) rows.push(['Branches drawn', chainMade.settings.branch.text], ['Members drawn', chainMade.settings.life.text]);
    if (table) rows.push(['Quantity of the sheets Table and Over time', table.quantity]);
    rows.push(['Dose coefficients', 'Ingestion by adults: ICRP Publication 72. External exposure from soil contaminated to an infinite depth: EPA, Federal Guidance Report 15, revised July 2025 (EPA 402-R-25-001).'],
        ['Energies', (DB.ensdf ? 'ENSDF\u2019s decay data sets; what a spontaneous fission gives off' : 'ICRP Publication 107; what the fragments and the neutrons of a spontaneous fission carry') + ', by the formulas of JAERI 1347, which ICRP Publication 107 used.'],
        ['Decay', 'The Bateman equations, by the matrix exponential (CRAM, order 16). A year is ' + YEAR_DAYS + ' days.'],
        ['Made', new Date().toISOString().slice(0, 16).replace('T', ' ') + ' UTC, by https://kvotab.se/rdc.html']);
    return rows;
}

/** Everything there is on the chain, as an Excel file (a promise of its Blob). */
async function chainWorkbook() {
    await loadWorkbookWriter();
    var system = systemShown(), start = CY.nodes().first().id(), activities = startActivities(system);
    var given = inventoryGiven(), horizon = given ? chartHorizon() : null;
    var table = given ? runTable() : null;
    var book = new window.XlsxWriter(start + '.xlsx');
    var bold = book.addFormat({ bold: true });
    var many = book.addFormat({ numFormat: '0.0000E+00' });
    var share = book.addFormat({ numFormat: '0.0000####' });
    /* A text that begins with = would be read as a formula. */
    var text = function (v) { return typeof v === 'string' && /^[=+\-@]/.test(v) ? ' ' + v : v; };
    /* A whole number as it is, a share with its decimals, the rest with an exponent. */
    var put = function (sheet, rows, widths, heads) {
        rows.forEach(function (row, r) {
            row.forEach(function (v, c) {
                if (v === null || v === undefined || v === '') return;
                var format = r < heads ? bold : typeof v !== 'number' || Number.isInteger(v) && Math.abs(v) < 1e6 ? undefined : sheet === 'Branches' ? share : many;
                book.write(r, c, text(v), format, sheet);
            });
        });
        widths.forEach(function (width, c) { book.setColumn(c, c === widths.length - 1 ? Math.max(c, rows[0].length - 1) : c, width, undefined, {}, sheet); });
        if (heads) book.freezePanes(sheet, heads, 1);
    };
    put('Nuclides', memberRows(system, start, activities), [12, 6, 6, 16, 14, 18], 1);
    put('Branches', branchRows(system), [12, 14, 12, 18, 40, 40], 1);
    if (table) put('Table', tableRows(table), [12, 16, 18, 14], 1);
    if (horizon !== null) put('Over time', chartRows(runChart(horizon)), [16, 13], 1);
    var about = aboutTheWorkbook(start, table);
    put('About', about, [42, 110], 0);
    return book.save();
}

function saveWorkbook() {
    var name = CY.nodes().first().id();
    return chainWorkbook().then(function (blob) { saveAs(blob, name + '.xlsx'); }, function (error) {
        reportFailure('rdc:workbook', error, { userMessage: 'The Excel workbook could not be made.' });
    });
}

// ── The bar's menu ───────────────────────────────────────────────────────────
function saveChain(command) {
    var start = CY.nodes().first();
    if (command === 'link') { copyLink(); return; }
    if (start.empty()) { notifyUser('Choose a radionuclide first: there is no chain to save.'); return; }
    var name = start.id();
    if (command === 'xlsx') { saveWorkbook(); return; }
    var picture = chainPicture();
    if (command === 'svg') { saveAs(new Blob([picture.svg], { type: 'image/svg+xml' }), name + '.svg'); return; }
    var png = pngOf(picture);
    if (command === 'copy') { copyPicture('Picture', png); return; }
    png.then(function (blob) { saveAs(blob, name + '.png'); }, function (error) {
        reportFailure('rdc:picture', error, { userMessage: 'The picture could not be made. Save it as SVG instead.' });
    });
}
menuButton(document.getElementById('chainSave'), document.getElementById('chainSaveMenu'), saveChain);

/** Copy an address that says all that is needed to see the same chain again. */
function copyLink() {
    var link = placeLink();
    if (!link) return;
    var written;
    try { written = navigator.clipboard.writeText(link.url); } catch (error) { written = Promise.reject(error); }
    copied('Link', written, 'The link is in the address bar now: copy it from there.', link.note);
    written.catch(function () { history.replaceState(history.state, '', link.url); });
}

// ── The chart window's menu ──────────────────────────────────────────────────
var CHART_PICTURE = { width: 900, height: 560 };
/* The name of the chart's and the table's files: U-238 Activity (Bq). */
function chartFileName() {
    var select = document.getElementById('chartunit');
    return (CY.nodes().first().id() + ' ' + select.options[select.selectedIndex].text).replace(/[^a-z0-9._-]+/gi, '_').replace(/_+$/, '');
}

/** The chart on show as a picture: its data URL, in the light theme and with a title. */
function chartPicture(format) {
    var figure = chartFigure(chartRun, false), shown = CHARTDIALOG[0]._fullLayout;
    var layout = Object.assign({}, figure.layout, CHART_PICTURE, { title: { text: 'Decay of ' + chartRun.start, font: { size: 16 } } });
    layout.margin = { t: 48, r: 24, b: 56, l: 76 };
    /* As far in as the chart is zoomed, and without the lines put away. */
    ['xaxis', 'yaxis'].forEach(function (axis) { layout[axis] = Object.assign({}, layout[axis], { range: shown[axis].range.slice(), autorange: false }); });
    var away = (CHARTDIALOG[0]._fullData || []).filter(function (trace) { return trace.visible === 'legendonly'; }).map(function (trace) { return trace.name; });
    var data = figure.data.filter(function (trace) { return !away.includes(trace.name); });
    return Plotly.toImage({ data: data, layout: layout }, Object.assign({ format: format, scale: format === 'png' ? 2.5 : 1 }, CHART_PICTURE));
}
function blobOf(url) {
    return url.then(function (data) { return fetch(data); }).then(function (answer) { return answer.blob(); });
}

function saveChart(command) {
    var name = chartFileName();
    if (command === 'xlsx') { saveWorkbook(); return; }
    if (command === 'table-csv') { saveAs(new Blob([tableCsv(tableShown)], { type: 'text/csv;charset=utf-8' }), name + '_table.csv'); return; }
    if (command === 'table-copy') {
        var lines = tableRows(tableShown).map(function (row) { return row.join('\t'); }).join('\n');
        var written;
        try { written = navigator.clipboard.writeText(lines); } catch (error) { written = Promise.reject(error); }
        copied('Table', written, 'Save it as a CSV file instead.');
        return;
    }
    if (command === 'chart-csv') {
        var csv = chartCsv(Object.assign({}, chartRun, {
            names: chartRun.rows.map(function (row) { return row.name; }),
            inventory: chartRun.rows.map(function (row) { return CY.getElementById(row.name).data('IC'); }),
            traces: chartRun.rows.map(function (row) { return { x: chartRun.times, y: row.values }; }),
        }));
        saveAs(new Blob([csv], { type: 'text/csv;charset=utf-8' }), name + '.csv');
        return;
    }
    var picture = blobOf(chartPicture(command === 'chart-svg' ? 'svg' : 'png'));
    if (command === 'chart-copy') { copyPicture('Chart', picture); return; }
    picture.then(function (blob) { saveAs(blob, name + (command === 'chart-svg' ? '.svg' : '.png')); }, function (error) {
        reportFailure('rdc:chart', error, { userMessage: 'The picture of the chart could not be made.' });
    });
}
/* The menu holds what the open tab can give; with nothing drawn, nothing of the chart's. */
menuButton(document.getElementById('chartSave'), document.getElementById('chartSaveMenu'), saveChart, function (menu) {
    menu.querySelectorAll('[data-for]').forEach(function (item) {
        item.hidden = item.dataset.for !== chartTab || (chartTab === 'chart' ? !chartRun : !tableShown);
    });
});
