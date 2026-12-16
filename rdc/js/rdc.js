/* ==========================================================================
   RADIONUCLIDE DECAY CHAINS (rdc.html): THE MODEL

   What the page works out, with no page in it: the records of a chain and
   where its members are drawn, how a chain decays and what the chart shows
   of it, and the text on the arrows and in an export. The page is drawn and
   wired by the scripts after this one:

     rdc.js        this file: data and arithmetic, no DOM
     rdc-page.js   the page around the chain: the full window, the help,
                   the theme's colours, the status line
     rdc-graph.js  the chain drawn (cytoscape): the circles and their levels,
                   a nuclide's menu and its initial inventory
     rdc-chart.js  the chart window: the decay over time (Plotly)
     rdc-db.js     where the chains come from: ICRP 107 or a release of ENSDF
     rdc-tree.js   the element list, the search and the element box; last,
                   since building the list is what starts the page

   Classic scripts that share their globals: the page's tests drive them by
   name. resources/tests/site/test-rdc-data.js runs this file in Node, with
   the ICRP 107 file built into the page.
   ========================================================================== */

/* A chart line for each member that decays, in the order the chain is
   drawn: the ten colours, then the ten again in the next dash, and so on. */
var COLORS = [[31, 119, 180], [255, 127, 14], [44, 160, 44], [214, 39, 40], [148, 103, 189],
              [140, 86, 75], [227, 119, 194], [127, 127, 127], [188, 189, 34], [23, 190, 207]];
var LINES = ['solid', 'dash', 'dot', 'dashdot'];

/* What a circle of the chain stands for. */
var TYPE_STABLE = 0;    // what collects: a stable nuclide, or one with no half-life given
var TYPE_NUCLIDE = 1;   // a member that decays
var TYPE_SF = 2;        // where spontaneous fission goes, drawn as nothing

/* The year of the half-lives in rndecaydata.js (Halflife_y): the tropical
   year of 365.242196 days -- I-131's 8.0207 d is 0.02195995 y there. Every
   conversion between years and another unit uses it, the chart's time axis
   and the amount in an activity alike, and rdc-ensdf.js puts ENSDF's
   half-lives into the same years. */
var YEAR_DAYS = 365.242196;
var AVOGADRO = 6.02214076e23;

/** Moles of a nuclide in one becquerel of it: T½ / ln 2 atoms. */
function molesPerBq(rn) {
    return 86400 * YEAR_DAYS * rn.Halflife_y / Math.log(2) / AVOGADRO;
}

/* A number typed into a field, or NaN: 6.21E12, 6,21e12 and 6 210 000 all
   read, a comma being the decimal mark, whatever language the browser is
   in. Not a sign in front, nor hex, Infinity or 1e999. */
function readNumber(text) {
    var s = String(text).replace(/\s+/g, '').replace(',', '.').replace('−', '-');
    var v = /^(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?$/.test(s) ? Number(s) : NaN;
    return Number.isFinite(v) ? v : NaN;
}

/** "rgb(31,119,180)": a colour of COLORS as CSS, cytoscape and Plotly take it. */
function rgbText(colour) {
    return 'rgb(' + colour[0] + ',' + colour[1] + ',' + colour[2] + ')';
}

// ── Records ──────────────────────────────────────────────────────────────────
/* The records of the chain on show, name -> record, when they come from an
   ENSDF database (rdc-ensdf.js); null while the data are ICRP 107's. */
var CHAIN_RECORDS = null;

/* ICRP 107's records by name: rndecaydata.js, built into the page. */
var ICRP_RECORDS = new Map(decaydata.map(function (r) { return [r.name, r]; }));

/** The ICRP 107 record of a nuclide, whatever database is in use. */
function icrpRn(name) {
    return ICRP_RECORDS.get(name);
}

/** The record of a member of the chain on show. */
function getRn(name) {
    return CHAIN_RECORDS ? CHAIN_RECORDS.get(name) : icrpRn(name);
}

/** Whether a record decays: neither stable nor without a half-life. */
function decays(rec) {
    return !(rec.Halflife == 'Stable' || !(rec.Halflife_y > 0));
}

/* An element list is rndatatree.js's shape: the elements, each with its
   radionuclides as children of the type 'radioisotope' (rdc-ensdf.js makes
   ENSDF's the same way). */
function isNuclideNode(node) {
    return node.type === 'radioisotope';
}

/** The names of the radionuclides in an element list. */
function collectRadionuclideNames(nodes, names) {
    names = names || [];
    (nodes || []).forEach(function (node) {
        if (node && isNuclideNode(node)) names.push(node.text);
        if (node && Array.isArray(node.children)) collectRadionuclideNames(node.children, names);
    });
    return names;
}

/* What the search field offers: every nuclide of the element list, under
   its element, and then the elements. Built again when the list is. */
function searchSource(tree) {
    var rns = [];
    for (var i = 0; i < tree.length; i++) {
        for (var j = 0; j < tree[i].children.length; j++) {
            rns.push({ label: tree[i].children[j].text, category: tree[i].text });
        }
    }
    for (var k = 0; k < tree.length; k++) {
        rns.push({ label: tree[k].text, category: 'Element' });
    }
    return rns;
}

// ── The chain drawn ──────────────────────────────────────────────────────────
/* A share as the arrows give it: 37%, 1.2%, or 3.0×10⁻⁴%. */
function formatBR(br) {
    var SUP = ['\u2070', '\u00B9', '\u00B2', '\u00B3', '\u2074', '\u2075', '\u2076', '\u2077', '\u2078', '\u2079'];
    if (br >= 0.1) {
        return Math.round(br * 100) + '%';
    } else if (br >= 0.005) {
        return (Math.round(br * 1000) / 10) + '%';
    }
    var exp = (br * 100).toExponential(1);
    return exp.replace(/e-(\d+)/, function (_, n) {
        return '\u00D710\u207B' + n.split('').map(function (d) { return SUP[+d]; }).join('');
    }) + '%';
}

/*
  The share on an arrow. ICRP 107's as it is. One from ENSDF says what is
  known of it: ≤ (or <) a share the evaluators give as a limit, ≥ one that
  may be more because part of the way has no percentage, ? none at all, * a
  branch ENSDF does not give but the Q-values leave open, and on a line of
  its own the members a jump over left-out ones passed through.
*/
var LIMIT_SIGN = { '<': '<', '>': '>', '<=': '≤', '>=': '≥', LT: '<', GT: '>', LE: '≤', GE: '≥' };
function branchText(progeny) {
    if (progeny.known === undefined) return formatBR(progeny.br);
    var share = progeny.br > 0 ? formatBR(progeny.br) : '0%';
    var text = !progeny.known ? '?' : (progeny.limit ? LIMIT_SIGN[progeny.limit] || '' : progeny.more ? '≥' : '') + share;
    if (progeny.inferred) text += '*';
    var via = progeny.via || [];
    if (via.length) text += '\nvia ' + (via.length > 3 ? via[0] + ' … ' + via[via.length - 1] : via.join(', '));
    return text;
}

/*
  Where a member of an ICRP 107 chain is drawn, from the start's neutron and
  proton numbers (origin): a hundred for each neutron and each proton it is
  short of the start, an isomer two hundred further on each (Pa-234m back
  the other way), all turned through 45 degrees and the height halved, and
  two placed by hand. A record of a chain from ENSDF says where it goes
  (rdc-ensdf.js lays its chains out).
*/
function chainPosition(node, origin) {
    if (node.pos) return { x: node.pos.x, y: node.pos.y };
    var x = (origin.x - (node.A - node.Z) * 100);
    var y = (origin.y - node.Z * 100);
    if (node.state == 'm') {
        x -= 200;
        y -= 200;
        if (node.name == 'Pa-234m') {
            x += 200 + 200;
            y += 200 + 200;
        }
    } else if (node.state == 'n') {
        x += 200;
        y += 200;
    }
    var degree = Math.PI / 4;
    var turnedX = Math.cos(degree) * x - Math.sin(degree) * y;
    var turnedY = Math.sin(degree) * x + Math.cos(degree) * y;
    x = turnedX;
    y = turnedY / 2;
    if (node.name == 'U-235m') x += 150;
    if (node.name == 'Am-246m') y += 141.5;
    return { x: x, y: y };
}

/* A member's circle: its record's name and numbers, no inventory, an empty
   level, and the chart line it is drawn with. */
function memberData(rec, type, index, color, dash) {
    return {
        id: rec.name, Halflife: rec.Halflife, Element: rec.Element,
        A: rec.A, Z: rec.Z, state: rec.state, IC: 0,
        level: 0, type: type, color: color, dash: dash, index: index,
    };
}

/*
  The circles and arrows of the chain that starts from a record, in the
  order they are drawn: each member once, depth first through its record's
  daughters, and each arrow once the members below it are in. getRecord
  finds a member's record by its name. The members that decay are numbered
  in turn from the start's 0, and each takes the chart line its number gives;
  one that does not decay is black, and carries the number of the last one
  that does. A fission is a circle of its own each time, drawn as nothing,
  up and to the right of what it comes from or where the record says.
*/
function chainElements(start, getRecord) {
    var origin = { x: (start.A - start.Z) * 100, y: start.Z * 100 };
    var x = 0, y = 0;
    if (start.pos) {
        x = start.pos.x;
        y = start.pos.y;
    } else if (start.state == 'm') {
        y = -141.5;
    } else if (start.state == 'n') {
        y = 141.5;
    }
    var count = 0;
    var out = [{ data: memberData(start, TYPE_NUCLIDE, count, COLORS[count % COLORS.length], LINES[Math.floor(count / COLORS.length)]), position: { x: x, y: y } }];
    /* The members drawn, and the arrows as parent and daughter's names together. */
    var seen = new Set([start.name]);
    (function below(rec) {
        if (!rec.hasOwnProperty('Progenies')) return;
        var fissions = 0;
        rec.Progenies.forEach(function (progeny) {
            var name = progeny.name;
            if (!seen.has(name)) {
                if (name == 'SF') {
                    name = name + Math.random();
                    var from = chainPosition(rec, origin);
                    var end = rec.fission && rec.fission[fissions] ? rec.fission[fissions] : { x: from.x + 100, y: from.y - 100 };
                    fissions++;
                    out.push({
                        data: { id: name, Halflife: '', Element: '', A: 0, Z: 0, state: 0, IC: 0, level: 0, type: TYPE_SF, color: [255, 255, 255], dash: 'dot' },
                        position: { x: end.x, y: end.y },
                    });
                } else {
                    var member = getRecord(name);
                    var at = chainPosition(member, origin);
                    var data;
                    if (decays(member)) {
                        count++;
                        data = memberData(member, TYPE_NUCLIDE, count, COLORS[count % COLORS.length], LINES[Math.floor(count / COLORS.length)]);
                    } else {
                        data = memberData(member, TYPE_STABLE, count, [0, 0, 0], 'solid');
                    }
                    out.push({ data: data, position: { x: at.x, y: at.y } });
                    seen.add(name);
                    below(getRecord(name));
                }
            }
            if (!seen.has(rec.name.concat(name))) {
                seen.add(rec.name.concat(name));
                out.push({ data: { mode: progeny.mode, br: branchText(progeny), source: rec.name, target: name } });
            }
        });
    })(start);
    return out;
}

// ── The decay over time ──────────────────────────────────────────────────────
/*
  The units of time the chart offers, from the smallest, each with how many
  of it make the next: a year is YEAR_DAYS days. Worked out step by step as
  the page always has, so that a time and its axis come out to the last bit
  as they did.
*/
var TIME_STEPS = [['second', 60], ['minute', 60], ['hour', 24], ['day', YEAR_DAYS], ['year', 1]];

function timeStep(unit) {
    for (var i = 0; i < TIME_STEPS.length; i++) if (TIME_STEPS[i][0] === unit) return i;
    return TIME_STEPS.length - 1;   // a unit the chart does not know counts as years
}

/** The years in one of a unit: 1/60/60/24/YEAR_DAYS for a second. */
function yearsIn(unit) {
    var scale = 1;
    for (var i = timeStep(unit); i < TIME_STEPS.length - 1; i++) scale /= TIME_STEPS[i][1];
    return scale;
}

/** How many of a unit make a year: YEAR_DAYS*24*60*60 seconds. */
function perYear(unit) {
    var count = 1;
    for (var i = TIME_STEPS.length - 2; i >= timeStep(unit); i--) count *= TIME_STEPS[i][1];
    return count;
}

/** The largest unit in which a span of years is more than one: {unit, value}. */
function chooseDefaultTimeScale(years) {
    for (var i = TIME_STEPS.length - 1; i >= 0; i--) {
        var unit = TIME_STEPS[i][0];
        var value = years * perYear(unit);
        if (value > 1 || i === 0) return { unit: unit, value: value };
    }
}

/*
  The chain's decay as dy/dt = A·y in becquerels: the members' names in the
  order of y, and their records. A member loses its own activity at its
  decay constant and gains a share of each parent's at its own constant;
  shares of one parent that add up to a little over one (rounding in the
  file, up to one in a thousand) are scaled back to one.
*/
function decayMatrix(names, records) {
    var n = records.length;
    var lambda = new Array(n);
    var parents = new Array(n);
    for (var i = 0; i < n; i++) {
        lambda[i] = Math.log(2) / records[i].Halflife_y;
        parents[i] = [];
    }
    for (var p = 0; p < n; p++) {
        var progenies = records[p].Progenies || [];
        var branchTotal = progenies.reduce(function (sum, progeny) {
            var branch = Number(progeny.br);
            return Number.isFinite(branch) && branch >= 0 ? sum + branch : sum;
        }, 0);
        var normalizeBranches = branchTotal > 1 && branchTotal <= 1.001;
        for (var j = 0; j < progenies.length; j++) {
            var pos = names.indexOf(progenies[j].name);
            if (pos > -1) {
                var branch = Number(progenies[j].br);
                if (normalizeBranches) branch /= branchTotal;
                parents[pos].push({ br: branch, index: p });
            }
        }
    }
    var A = new Array(n);
    for (var r = 0; r < n; r++) {
        A[r] = new Array(n).fill(0);
        A[r][r] = -lambda[r];
    }
    for (var d = 0; d < n; d++) {
        for (var k = 0; k < parents[d].length; k++) {
            A[d][parents[d][k].index] += parents[d][k].br * lambda[d];
        }
    }
    return A;
}

/**
 * Integrates the linear decay chain dy/dt = A*y from 0 to tEnd with the
 * variable-order stiff solver of facsimile-solver.js, and hands back the
 * solution on a geometric grid of times (plus the start) in the shape the
 * chart code reads: tout as an array, yout as one array per nuclide.
 */
function solveDecayChain(A, y0, tEnd, opts) {
    var n = y0.length;
    var colPtr = new Int32Array(n + 1), rowIdx = new Int32Array(n * n), values = new Float64Array(n * n);
    for (var j = 0; j < n; j++) {
        colPtr[j] = j * n;
        for (var i = 0; i < n; i++) { rowIdx[j * n + i] = i; values[j * n + i] = A[i][j]; }
    }
    colPtr[n] = n * n;
    var pattern = { n: n, nnz: n * n, colPtr: colPtr, rowIdx: rowIdx };
    var f = function (t, y, out) {
        for (var i = 0; i < n; i++) {
            var s = 0, row = A[i];
            for (var k = 0; k < n; k++) s += row[k] * y[k];
            out[i] = s;
        }
        return out;
    };
    var points = 600, grid = new Float64Array(points + 1);
    var lo = tEnd * 1e-6;
    grid[0] = 0;
    for (var p = 0; p < points; p++) grid[p + 1] = lo * Math.pow(tEnd / lo, p / (points - 1));
    grid[points] = tEnd;
    var res = FacsimileODE.ndf(f, 0, tEnd, Float64Array.from(y0), {
        rtol: opts.rtol, atol: opts.atol, matrix: 'dense', saveAt: grid,
        jacobian: { pattern: pattern, evaluate: function () { return values; } }
    });
    var yout = [];
    for (var q = 0; q < n; q++) yout.push(res.series.y.map(function (row) { return row[q]; }));
    return { tout: Array.from(res.series.t), yout: yout };
}

/*
  What one becquerel of a member is in the quantity the chart shows: moles,
  sieverts, MeV/s, or a becquerel. The chart and the levels both multiply
  by it.
*/
function quantityFactor(rec, unit) {
    if (unit === 'Bq') return 1;
    if (unit === 'Total_energy') return rec['Alpha_energy'] + rec['Electron_energy'] + rec['Photon_energy'];
    if (unit === 'Mole') return molesPerBq(rec);
    return rec[unit];
}

/* A log axis has no zero: the points at no time or before it go, with their values. */
function prepareDataForXAxis(traces, axisType) {
    if (axisType !== 'log') return traces;
    return traces.map(function (trace) {
        var x = [], y = [];
        for (var i = 0; i < trace.x.length; i++) {
            if (Number.isFinite(trace.x[i]) && trace.x[i] > 0) { x.push(trace.x[i]); y.push(trace.y[i]); }
        }
        return Object.assign({}, trace, { x: x, y: y });
    });
}

// ── The export ───────────────────────────────────────────────────────────────
function csvEscape(value) {
    var text = value === null || value === undefined ? '' : String(value);
    return /[",\r\n]/.test(text) ? '"' + text.replace(/"/g, '""') + '"' : text;
}

function formatCsvNumber(value) {
    return Number.isFinite(Number(value)) ? Number(value).toPrecision(12) : '';
}

/*
  The chart as a CSV file: where the data come from (with ENSDF's chain
  settings), the quantity and the time unit, each member's initial
  inventory, then a row for each time. With a byte-order mark, for Excel.
*/
function chartCsv(run) {
    var rows = [];
    rows.push(['RDC export']);
    rows.push(['Data source', run.source]);
    if (run.settings) rows.push(['Chain settings', run.settings.branch.text, run.settings.life.text]);
    rows.push(['Quantity', run.quantity]);
    rows.push(['Time unit', run.timeunit]);
    rows.push(['Initial inventories (Bq)'].concat(run.inventory.map(formatCsvNumber)));
    rows.push([]);
    rows.push(['Time (' + run.timeunit + ')'].concat(run.names.map(function (name) { return name + ' - ' + run.quantity; })));
    var traces = run.traces;
    var count = traces.length ? traces[0].x.length : 0;
    for (var i = 0; i < count; i++) {
        var row = [formatCsvNumber(traces[0].x[i])];
        for (var j = 0; j < traces.length; j++) row.push(formatCsvNumber(traces[j].y[i]));
        rows.push(row);
    }
    return '\ufeff' + rows.map(function (row) { return row.map(csvEscape).join(','); }).join('\r\n');
}

// ── The element box ──────────────────────────────────────────────────────────
/*
  The cells of the small periodic table in an element's box, each as
  [column, row, Z]: the main table, then the lanthanides (57-71) and the
  actinides (89-103) in rows of their own under it, where lanthanum and
  actinium stand rather than in the main table.
*/
var PERIODIC_CELLS = (function () {
    var cells = [[1, 1, 1], [18, 1, 2], [1, 2, 3], [2, 2, 4]];
    var i;
    for (i = 13; i < 19; i++) cells.push([i, 2, i - 8]);
    cells.push([1, 3, 11], [2, 3, 12]);
    for (i = 13; i < 19; i++) cells.push([i, 3, i]);
    for (i = 1; i < 19; i++) cells.push([i, 4, i + 18]);
    for (i = 1; i < 19; i++) cells.push([i, 5, i + 36]);
    cells.push([1, 6, 55], [2, 6, 56]);
    for (i = 4; i < 19; i++) cells.push([i, 8.3, i + 53]);
    for (i = 4; i < 19; i++) cells.push([i, 6, i + 68]);
    cells.push([1, 7, 87], [2, 7, 88]);
    for (i = 4; i < 19; i++) cells.push([i, 9.3, i + 85]);
    for (i = 4; i < 19; i++) cells.push([i, 7, i + 100]);
    return cells;
})();
