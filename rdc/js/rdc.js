/* ==========================================================================
   RADIONUCLIDE DECAY CHAINS (rdc.html): THE MODEL

   What the page works out, with no page in it: the records of a chain and
   where its members are drawn, how a chain decays and what the chart and the
   table show of it, and the text on the arrows and in an export. Beside it,
   without a page too, each a global of its own:

     rdc-ensdf.js    chains from ENSDF, or cut short, as the ICRP 107 file's
     rdc-route.js    arrows that keep clear of the circles (RdcRoute)
     rdc-find.js     nuclides for what has been typed so far (RdcFind)
     rdc-link.js     the page's addresses (RdcLink)
     rdc-picture.js  the chain as an SVG document (RdcPicture)

   The page is drawn and wired by the scripts after this one:

     rdc-page.js     the page around the chain: the full window, the help, the
                     menus that open from a button, the theme's colours, the
                     status line
     rdc-graph.js    the chain drawn (cytoscape): the circles and their levels,
                     zooming, going from member to member by the keyboard, a
                     nuclide's menu and its initial inventory
     rdc-card.js     a nuclide's card: its half-life, branches, parents,
                     energies and dose coefficients
     rdc-chart.js    the chart window and the decay over time (Plotly)
     rdc-table.js    the same decay as a table, and the start of every member
     rdc-time.js     the time the circles show: the slider under the chain
     rdc-save.js     pictures, files, the workbook and the link
     rdc-db.js       where the chains come from: ICRP 107 or a release of ENSDF
     rdc-address.js  a chain's address, and Back and Forward between chains
     rdc-topics.js   what the (i) beside a setting says
     rdc-tree.js     the element list, the search and the element box; last,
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

/*
  The times typed for the table, or null: numbers with a space, a semicolon
  or a comma and a space between them, so that a comma between two digits is
  a decimal mark here too. In order, each once.
*/
var MOST_TIMES = 60;
function readTimes(text) {
    var times = String(text).replace(/,(?=\s|$)/g, ' ').split(/[\s;]+/).filter(Boolean).map(readNumber);
    if (!times.length || times.length > MOST_TIMES || times.some(Number.isNaN)) return null;
    return Array.from(new Set(times)).sort(function (a, b) { return a - b; });
}

/** A number as one would type it: 1000, 0.25, and 2500000 as 2.5e6. */
function shortNumber(v) {
    var plain = String(v), power = v.toExponential().replace('e+', 'e');
    return plain.length > 6 && power.length < plain.length ? power : plain;
}

/* A whole number raised in the characters: 10 and raised(-4) are 10⁻⁴. */
var RAISED = '\u2070\u00B9\u00B2\u00B3\u2074\u2075\u2076\u2077\u2078\u2079';
function raised(n) {
    return String(n).replace('-', '\u207B').replace(/\d/g, function (d) { return RAISED[+d]; });
}

/** A value to some digits, to be read: 0.0123, 1600, 3.66×10¹⁰. */
function numberText(v, digits) {
    if (!Number.isFinite(v)) return '\u2013';
    if (v === 0) return '0';
    var parts = v.toExponential((digits || 3) - 1).split('e');
    var power = Number(parts[1]);
    if (power >= -3 && power < 4) return String(Number(v.toPrecision(digits || 3)));
    return parts[0] + '\u00D710' + raised(power);
}

/** A half-life's text without markup: 2.01×10¹⁹ y. */
function plainLife(text) {
    return String(text).replace(/<sup>(.*?)<\/sup>/g, function (_, n) { return raised(n); });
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
/* A share as the arrows give it, to three digits: 37%, 94.4%, 0.16%, or
   3.0×10⁻⁴%. Four over 99, where what is missing from the whole is what it
   says: 99.85% beside the 0.15%, and never 100% of less than 99.995. */
function formatBR(br) {
    var percent = br * 100;
    if (percent >= 0.01) {
        var digits = percent > 99 && percent < 99.995 ? 4 : 3;
        return Number(percent.toPrecision(digits)) + '%';
    }
    return percent.toExponential(1).replace(/e(-\d+)/, function (_, n) { return '\u00D710' + raised(n); }) + '%';
}

/* A decay mode as text: the records have it as the ICRP 107 file does, &beta;-. */
function modeText(mode) {
    return String(mode).replace(/&beta;/g, '\u03B2').replace(/&alpha;/g, '\u03B1').replace(/&amp;/g, '&');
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

/* The same, as it is drawn. A few of the ICRP 107 file's chains hold members
   one mass number apart, whose circles would fall on one another where
   chainPosition() puts them: such a chain is laid out as one from ENSDF is. */
var NUCLIDE_SIZE = 80;   // a circle, px across
function chainDrawing(start, getRecord) {
    var elements = chainElements(start, getRecord);
    if (start.pos) return elements;
    var members = elements.filter(function (element) { return element.position && element.data.type !== TYPE_SF; });
    if (!RdcRoute.overlapping(members.map(function (m) { return { x: m.position.x, y: m.position.y, r: NUCLIDE_SIZE / 2 }; }))) return elements;
    var copies = new Map(members.map(function (m) {
        var rec = getRecord(m.data.id);
        return [rec.name, Object.assign({}, rec, { k: Math.max(0, RE.ICRP_TAGS.indexOf(rec.state)), Progenies: rec.Progenies || [] })];
    }));
    RE.layOut(copies);
    return chainElements(copies.get(start.name), function (name) { return copies.get(name); });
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

/* A span of years in words, to three digits: 0, 2.19 min, 30.1 y, 75.4 ky. */
var TIME_WORDS = [[1e9, 'By'], [1e6, 'My'], [1e4, 'ky', 1e3], [1, 'y'], [yearsIn('day'), 'd'], [yearsIn('hour'), 'h'],
                  [yearsIn('minute'), 'min'], [yearsIn('second'), 's'], [yearsIn('second') / 1e3, 'ms'], [yearsIn('second') / 1e6, '\u00B5s'],
                  [0, 'ns', yearsIn('second') / 1e9]];
function timeText(years) {
    if (!(years > 0)) return '0';
    for (var i = 0; ; i++) {
        var from = TIME_WORDS[i][0], unit = TIME_WORDS[i][2] || from;
        /* A hair under a unit is one of it: 59.99 s would read 60 s. */
        if (years >= from * 0.9995) return numberText(years / unit, 3) + ' ' + TIME_WORDS[i][1];
    }
}

/* The times the table starts with: the horizon of the chart, and the four
   powers of ten before it. */
function defaultTimes(horizon) {
    return [1e-4, 1e-3, 1e-2, 1e-1, 1].map(function (part) { return Number((horizon * part).toPrecision(12)); });
}

/*
  A chain set up for its decay: its members ordered so that a parent always
  comes before what it decays to, each one's decay constant per year (0 for
  one that does not decay, which collects what reaches it), and who feeds
  whom: rows[i] lists [j, the share of j's decays that reach i]. at finds a
  member's place by its name. Shares of one parent that add up to a little
  over one (rounding in the file, up to one in a thousand) are scaled back
  to one. ENSDF_CORE.decayAt() takes it as it is.
*/
function decaySystem(names, getRecord) {
    var member = new Set(names);
    var order = [], seen = new Set();
    (function visit(list) {
        list.forEach(function (name) {
            if (seen.has(name) || !member.has(name)) return;
            seen.add(name);
            visit((getRecord(name).Progenies || []).map(function (progeny) { return progeny.name; }));
            order.push(name);
        });
    })(names);
    order.reverse();
    var at = new Map(order.map(function (name, i) { return [name, i]; }));
    var records = order.map(getRecord);
    var lambda = Float64Array.from(records, function (rec) { return decays(rec) ? Math.LN2 / rec.Halflife_y : 0; });
    var rows = order.map(function () { return []; });
    records.forEach(function (rec, j) {
        if (!(lambda[j] > 0)) return;
        var shares = (rec.Progenies || []).map(function (progeny) {
            var share = Number(progeny.counts === undefined ? progeny.br : progeny.counts);
            return Number.isFinite(share) && share >= 0 ? share : 0;
        });
        var total = shares.reduce(function (sum, share) { return sum + share; }, 0);
        var scale = total > 1 && total <= 1.001 ? total : 1;
        shares.forEach(function (share, k) {
            var i = at.get(rec.Progenies[k].name);
            if (i > j && share > 0) rows[i].push([j, share / scale]);
        });
    });
    return { names: order, at: at, records: records, lambda: lambda, rows: rows };
}

/* The times a chart is drawn at, from none to tEnd: 600 of them in equal
   steps of the logarithm over the last six decades, and the start. */
var CHART_POINTS = 600;
var CHART_DECADES = 6;
function timeGrid(tEnd, points) {
    var lo = tEnd * Math.pow(10, -CHART_DECADES);
    var grid = [0];
    for (var p = 0; p < points; p++) grid.push(lo * Math.pow(tEnd / lo, p / (points - 1)));
    grid[points] = tEnd;
    return grid;
}

/*
  How fast the last of each member goes: at its own decay constant, or at
  that of a slower member above it that still feeds it. The paces of all
  there is, each once and the fastest first; none of what stays for good.
*/
function tailPaces(system, start) {
    var there = system.rows.map(function (_, i) { return start[i] > 0; });
    var pace = Array.from(system.lambda);
    system.rows.forEach(function (row, i) {
        row.forEach(function (feeder) {
            if (!there[feeder[0]]) return;
            there[i] = true;
            pace[i] = Math.min(pace[i], pace[feeder[0]]);
        });
    });
    return Array.from(new Set(pace.filter(function (l, i) { return there[i] && l > 0; }))).sort(function (p, q) { return q - p; });
}

/*
  A chain's activities and atoms at each of some times, in order and in
  years, from the activity each member that decays starts with (start, in
  Bq, in the system's order). A[t][i] is in becquerels and mol[t][i] in
  moles, of a member that does not decay as of one that does.

  Exact to about ten digits, whatever the half-lives. ENSDF_CORE.decayAt()
  is, in the digits of what there was at the start of its step: so no step is
  longer than leaves a fiftieth of whatever is dying away, until that is less
  than the smallest number there is, and what is left of a member after two
  hundred half-lives is right in its own digits too.
*/
var MOLES_PER_BQ_YEAR = 86400 * YEAR_DAYS / AVOGADRO;
var STEP_LIVES = 4;     // the longest step, in mean lives of the fastest tail
var GONE_LIVES = 800;   // when a tail is nothing: e to the -800
function decayOver(system, start, times) {
    var lambda = system.lambda;
    var atoms = Float64Array.from(lambda, function (l, i) { return l > 0 ? start[i] / l : 0; });
    var paces = tailPaces(system, start);
    var A = [], mol = [], now = 0;
    times.forEach(function (time) {
        while (now < time) {
            while (paces.length && paces[0] * now > GONE_LIVES) paces.shift();
            var next = paces.length ? Math.min(time, now + STEP_LIVES / paces[0]) : time;
            atoms = ENSDF_CORE.decayAt(system, atoms, [next - now]).N[0];
            now = next;
        }
        A.push(Float64Array.from(atoms, function (n, i) { return n * lambda[i]; }));
        mol.push(Float64Array.from(atoms, function (n) { return n * MOLES_PER_BQ_YEAR; }));
    });
    return { times: times, A: A, mol: mol };
}

/* The same at one time. */
function decayTo(system, start, time) {
    var run = decayOver(system, start, [time]);
    return { A: run.A[0], mol: run.mol[0] };
}

/*
  What a becquerel of the start has with it once its daughters have grown in:
  for each member, its activity in equilibrium with the start, λ/(λ - λ of
  the start) times what feeds it. A member that lives as long as the start,
  or longer, never comes into equilibrium with it and has none, and gives
  none to what it decays to.
*/
function equilibrium(system, name) {
    var from = system.at.get(name);
    var ratio = new Float64Array(system.lambda.length);
    if (from === undefined || !(system.lambda[from] > 0)) return ratio;
    ratio[from] = 1;
    for (var i = from + 1; i < ratio.length; i++) {
        var l = system.lambda[i];
        if (!(l > system.lambda[from])) continue;
        var fed = 0;
        system.rows[i].forEach(function (row) { fed += row[1] * ratio[row[0]]; });
        ratio[i] = fed * l / (l - system.lambda[from]);
    }
    return ratio;
}

/* The share of the start's decays that lead to each member, by any way. */
function sharesReaching(system, name) {
    var from = system.at.get(name);
    var share = new Float64Array(system.lambda.length);
    if (from === undefined) return share;
    share[from] = 1;
    for (var i = from + 1; i < share.length; i++) {
        system.rows[i].forEach(function (row) { share[i] += row[1] * share[row[0]]; });
    }
    return share;
}

/* Whether a branch's share is not known, or may be more than is known: what it
   counts for in the decay then says less than all of it. */
function shareOpen(progeny) {
    return !!progeny.more || (progeny.known === false && !(progeny.counts > 0));
}

/* The members some way from the start leads to through such a branch: what
   sharesReaching() says of them is the least it can be. */
function sharesOpen(system, name) {
    var open = system.names.map(function () { return false; }), reached = system.names.map(function (member) { return member === name; });
    system.records.forEach(function (rec, j) {
        if (!reached[j] || !(system.lambda[j] > 0)) return;
        (rec.Progenies || []).forEach(function (progeny) {
            var i = system.at.get(progeny.name), unsure = shareOpen(progeny);
            if (!(i > j) || !(unsure || progeny.br > 0)) return;
            reached[i] = true;
            if (unsure || open[j]) open[i] = true;
        });
    });
    return open;
}

// ── What is shown ────────────────────────────────────────────────────────────
var JOULES_PER_MEV = 1.602176634e-13;

/* Whether a quantity counts the nuclide rather than its decays: a stable
   member has one of these too. */
function isAmount(unit) {
    return unit === 'Mole' || unit === 'Mass';
}

/* Grams in a mole of a nuclide: its atomic mass in rndecaydata.js, which an
   isomer shares with its ground state to a few millionths, or its mass
   number, right to a tenth of a per cent, for one the file does not have. */
function molarMass(rec) {
    if (rec.Mass > 0) return rec.Mass;
    var known = icrpRn(rec.Element + '-' + rec.A);
    return known && known.Mass > 0 ? known.Mass : rec.A;
}

/* What the fragments and the neutrons of its fissions carry, in MeV per decay:
   a record of ICRP 107's file has it from its fission branch (rdc-ensdf.js). */
function fissionEnergy(rec) {
    if (rec.Fission_energy === undefined && (rec.Progenies || []).some(function (progeny) { return progeny.name === 'SF'; })) rec.Fission_energy = RE.fissionPerDecay(rec);
    return rec.Fission_energy || 0;
}

/* All that a decay gives off and that can be taken up: not its neutrinos. */
function energyPerDecay(rec) {
    return rec.Alpha_energy + rec.Electron_energy + rec.Photon_energy + fissionEnergy(rec);
}

/*
  What one becquerel of a member is in the quantity the chart shows: moles,
  grams, sieverts, MeV/s, watts, or a becquerel. The chart, the table and
  the levels all multiply by it.
*/
function quantityFactor(rec, unit) {
    if (unit === 'Bq') return 1;
    if (unit === 'Mole') return molesPerBq(rec);
    if (unit === 'Mass') return molesPerBq(rec) * molarMass(rec);
    if (unit === 'Total_energy' || unit === 'Heat') {
        return energyPerDecay(rec) * (unit === 'Heat' ? JOULES_PER_MEV : 1);
    }
    return rec[unit];
}

/* A member's value in the quantity shown, from its activity and its moles. */
function quantityOf(rec, unit, activity, moles) {
    if (unit === 'Mole') return moles;
    if (unit === 'Mass') return moles * molarMass(rec);
    return decays(rec) ? activity * quantityFactor(rec, unit) : 0;
}

/*
  The members' values at each of the times of a run (decayOver()), in the
  quantity shown: {rows: [{name, values}], total}. A member that does not
  decay has a row only where the nuclides are counted, not their decays.
*/
function valuesOver(system, run, unit, names) {
    var rows = names.filter(function (name) { return isAmount(unit) || system.lambda[system.at.get(name)] > 0; }).map(function (name) {
        var i = system.at.get(name), rec = system.records[i];
        return { name: name, values: run.times.map(function (_, t) { return quantityOf(rec, unit, run.A[t][i], run.mol[t][i]); }) };
    });
    var total = run.times.map(function (_, t) { return rows.reduce(function (sum, row) { return sum + row.values[t]; }, 0); });
    return { rows: rows, total: total };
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

/** "1 year", "2.5e6 years": a time of the table's, at the head of its column. */
function timeHeading(t, unit) {
    return shortNumber(t) + ' ' + unit + (t === 1 ? '' : 's');
}

/*
  The table's rows for a file, numbers as numbers: its headings, a row for
  each member -- its half-life, what it starts with, its value at each time --
  and their sum.
*/
function tableRows(table) {
    var rows = [['Nuclide', 'Half-life', 'At the start (' + table.startUnit + ')'].concat(table.times.map(function (t) { return timeHeading(t, table.timeunit); }))];
    table.rows.forEach(function (row) { rows.push([row.name, row.life, row.start].concat(row.values)); });
    rows.push(['Total', '', table.totalStart].concat(table.total));
    return rows;
}

/* The table as a CSV file: where the data come from, then its rows. */
function tableCsv(table) {
    var rows = [['RDC export'], ['Data source', table.source]];
    if (table.settings) rows.push(['Chain settings', table.settings.branch.text, table.settings.life.text]);
    rows.push(['Quantity', table.quantity], ['Time unit', table.timeunit], []);
    tableRows(table).forEach(function (row) {
        rows.push(row.map(function (value) { return typeof value === 'number' ? formatCsvNumber(value) : value; }));
    });
    return '\ufeff' + rows.map(function (row) { return row.map(csvEscape).join(','); }).join('\r\n');
}

/*
  The workbook's sheets on the chain itself. The members, from the start
  down, with what the data say of each and the activity it starts with
  (activities, in the system's order); and the branches between them. A field
  the data leave empty is empty, not nought.
*/
var MEMBER_HEADINGS = ['Nuclide', 'Z', 'A', 'Half-life', 'Half-life (s)', 'Decay constant (1/s)', 'Specific activity (Bq/g)', 'Atomic mass (g/mol)',
    'Alpha energy (MeV per decay)', 'Electron energy, beta too (MeV per decay)', 'Photon energy (MeV per decay)',
    'Fission fragments and neutrons (MeV per decay)', 'Energies known as',
    'Ingestion, adult (Sv/Bq)', 'External, soil ((Sv/s)/(Bq/m\u00B3))', 'Share of the start\u2019s decays that reach it', 'At the start (Bq)'];
function memberRows(system, start, activities) {
    var shares = sharesReaching(system, start), open = sharesOpen(system, start);
    return [MEMBER_HEADINGS].concat(system.names.map(function (name, i) {
        var rec = system.records[i], life = decays(rec) ? rec.Halflife_y * perYear('second') : null;
        var whole = rec.energyKnown !== false && rec.fissionKnown !== false, given = whole || energyPerDecay(rec) > 0;
        var energy = function (v) { return life && given ? v : null; };
        var known = !life ? null : !given ? 'not known' : !whole ? 'at least these' : rec.energyEstimated ? 'estimated in part' : null;
        var dose = function (v) { return life && v > 0 ? v : null; };
        return [name, rec.Z, rec.A, plainLife(rec.Halflife), life, life && Math.LN2 / life, life && 1 / quantityFactor(rec, 'Mass'), molarMass(rec),
            energy(rec.Alpha_energy), energy(rec.Electron_energy), energy(rec.Photon_energy), energy(fissionEnergy(rec)), known, dose(rec.DCC_ing), dose(rec.DCC_ext),
            shares[i] > 0 || !open[i] ? Math.min(1, shares[i]) : null, life ? activities[i] : null];
    }));
}

function branchRows(system) {
    var rows = [['Parent', 'Decay', 'Daughter', 'Branching fraction', 'Known as', 'Through the left-out']];
    system.records.forEach(function (rec) {
        if (!decays(rec)) return;
        (rec.Progenies || []).forEach(function (progeny) {
            var known = progeny.known === false ? 'not known' : progeny.limit ? (LIMIT_SIGN[progeny.limit] || progeny.limit) + ' this' : progeny.more ? 'at least this' : '';
            if (progeny.inferred) known = [known, 'not in ENSDF; the Q-values leave it open'].filter(Boolean).join('; ');
            rows.push([rec.name, modeText(progeny.mode), progeny.name === 'SF' ? 'fission' : progeny.name,
                progeny.known === false ? null : Number(progeny.br), known, (progeny.via || []).join(', ')]);
        });
    });
    return rows;
}

/* The chart's rows for the workbook: a column for each line, a row for each time. */
function chartRows(run) {
    var rows = [['Time (' + run.timeunit + 's)'].concat(run.rows.map(function (row) { return row.name; }), 'Total')];
    run.times.forEach(function (time, t) { rows.push([time].concat(run.rows.map(function (row) { return row.values[t]; }), run.total[t])); });
    return rows;
}

// ── The element box ──────────────────────────────────────────────────────────
/* An element's discovery as a sentence: when, and by whom, or where the
   data name a place. */
var PLACES = { 'Middle East': 'in the Middle East', 'Asia Minor': 'in Asia Minor', 'Levant': 'in the Levant', 'Africa': 'in Africa' };
function discoveryText(element) {
    var year = String(element.year).replace(/^Before/, 'before');
    return 'Discovered ' + (/^\d/.test(year) ? 'in ' : '') + year + ' ' + (PLACES[element.discoverer] || 'by ' + element.discoverer) + '.';
}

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
