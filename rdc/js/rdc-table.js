/* ==========================================================================
   RADIONUCLIDE DECAY CHAINS (rdc.html): THE TABLE

   The chart window's other tab: a row for each line of the chart, with
   what the nuclide starts with, a field to type in, and its value at each of
   the times asked for, in the quantity chosen; the sum of them last. The map of
   the page's scripts is in rdc.js.
   ========================================================================== */

var TABLE_TIMES = document.getElementById('tabletimes');
/* Whether the times were typed: until then they follow the time horizon. */
var tableTimesTyped = false;
/* The table on show: what it holds, for its files too, and the cells to
   write new values into while its rows and columns stay the same. */
var tableShown = null;
var tableCells = null;

/* The times of a chain just drawn: those of the place gone back to, or by
   the time horizon; and the circles at the start of it. */
function chainTimes(keep) {
    tableTimesTyped = !!(keep && keep.times);
    if (tableTimesTyped) TABLE_TIMES.value = keep.times; else followHorizon();
    stopPlaying();
    shownTime = keep && keep.at > 0 ? keep.at : 0;
}
function followHorizon() {
    var horizon = readNumber(document.getElementById('timeinput').value);
    if (horizon > 0) TABLE_TIMES.value = defaultTimes(horizon).map(shortNumber).join(' ');
}

/* The times asked for, in the unit chosen, or null: said where they are none. */
function tableTimes() {
    if (!tableTimesTyped) followHorizon();
    var times = readTimes(TABLE_TIMES.value);
    TABLE_TIMES.setCustomValidity(times ? '' : 'Enter times with a space between them, such as 1 10 100 or 2,5 25.');
    if (times) TABLE_TIMES.removeAttribute('aria-invalid');
    else {
        TABLE_TIMES.setAttribute('aria-invalid', 'true');
        TABLE_TIMES.reportValidity();
        showUserError('The times of the table are numbers with a space between them, ' + MOST_TIMES + ' at most.');
    }
    return times;
}

/** The chain at the times asked for, in the quantity chosen; null where the times are none. */
function runTable() {
    var times = tableTimes();
    if (!times) return null;
    var select = document.getElementById('chartunit'), unit = select.value;
    var timeunit = document.getElementById('timeunit').value, scale = yearsIn(timeunit);
    /* What a member starts with is typed in becquerels, or in the amount shown;
       in another quantity the start has a column of values too. */
    var startUnit = isAmount(unit) ? unit : 'Bq';
    if (unit !== startUnit && times[0] > 0) times.unshift(0);
    var system = systemShown();
    var run = decayOver(system, startActivities(system), times.map(function (t) { return t * scale; }));
    var values = valuesOver(system, run, unit, chainMembers());
    var rows = values.rows.map(function (row) {
        var rec = getRn(row.name), bq = CY.getElementById(row.name).data('IC') || 0;
        return { name: row.name, life: plainLife(rec.Halflife), decays: decays(rec), start: decays(rec) ? bq * quantityFactor(rec, startUnit) : 0, values: row.values };
    });
    return {
        source: DB.label, settings: chainMade ? chainMade.settings : null,
        quantity: select.options[select.selectedIndex].text, unit: unit, startUnit: QUANTITY_UNITS[startUnit], startQuantity: startUnit,
        timeunit: timeunit, times: times, rows: rows, total: values.total,
        totalStart: rows.reduce(function (sum, row) { return sum + row.start; }, 0),
    };
}

/* A value of the table: nothing under 1e-99 is worth its exponent. */
function cellText(v) {
    return Math.abs(v) < 1e-99 ? '0' : numberText(v, 4);
}
/* What a start field shows: six digits of it, as one would type them; empty for none. */
function startText(v) {
    return v > 0 ? shortNumber(Number(v.toPrecision(6))) : '';
}

/* A start typed: taken when the field is left or Enter is pressed in it. */
function takeStart(input) {
    var v = icValue(input), bad = Number.isNaN(v);
    icMark(input, bad);
    if (bad) { input.reportValidity(); return; }
    var node = CY.getElementById(input.dataset.name);
    if (node.empty() || input.value.trim() === input.dataset.shown) return;   // left as it was: not what its six digits are
    node.data('IC', v / quantityFactor(getRn(input.dataset.name), tableShown.startQuantity));
    chartChoice = true;
    inventoryChanged();
}

/** The mark before a member's name is its line in the chart, whose colour and
    dash its menu can change. */
function renderLineMark(name) {
    var mark = tableCells && tableCells.marks.get(name), data = CY.getElementById(name).data();
    if (!mark || !data) return;
    mark.style.borderTop = '3px ' + (data.dash === 'dot' ? 'dotted' : data.dash === 'solid' ? 'solid' : 'dashed') + ' ' + (data.type === TYPE_STABLE ? 'currentColor' : rgbText(data.color));
}

function buildTable(table) {
    var cells = { marks: new Map(), inputs: new Map(), values: new Map(), total: [] };
    var headings = ['Nuclide', 'Half-life', 'At the start, ' + table.startUnit].concat(table.times.map(function (t) { return timeHeading(t, table.timeunit); }));
    var body = make('tbody');
    table.rows.forEach(function (row) {
        var mark = make('i', 'table-line');
        cells.marks.set(row.name, mark);
        var name = make('button', 'table-name', [mark, row.name]);
        name.type = 'button';
        name.addEventListener('click', function () { goToMember(row.name); });
        var start = make('td', 'table-start');
        if (row.decays) {
            var input = make('input');
            Object.assign(input, { type: 'text', spellcheck: false, autocomplete: 'off', placeholder: '0' });
            input.setAttribute('autocapitalize', 'off');
            input.setAttribute('aria-label', row.name + ' at the start, ' + table.startUnit);
            input.dataset.name = row.name;
            input.addEventListener('focus', function () { input.select(); });
            input.addEventListener('change', function () { takeStart(input); });
            start.append(input);
            cells.inputs.set(row.name, input);
        } else start.append('\u2013');
        var values = row.values.map(function () { return make('td'); });
        cells.values.set(row.name, values);
        var tr = make('tr', '', [make('th', '', name), make('td', 'table-life', row.life), start].concat(values));
        tr.firstChild.scope = 'row';
        /* The row pointed at lights its circle, as its line does. */
        tr.addEventListener('mouseenter', function () { styleBorder(row.name, true); });
        tr.addEventListener('mouseleave', function () { styleBorder(row.name, false); });
        body.append(tr);
    });
    cells.total = [make('td')].concat(table.times.map(function () { return make('td'); }));
    var totalName = make('th', '', 'Total');
    totalName.scope = 'row';
    var head = make('tr', '', headings.map(function (text) { var th = make('th', '', text); th.scope = 'col'; return th; }));
    var grid = make('table', 'decay-table', [make('thead', '', head), body, make('tfoot', '', make('tr', '', [totalName, make('td')].concat(cells.total)))]);
    document.getElementById('chartTable').replaceChildren(grid);
    return cells;
}

/** The table of the chain on show. */
function drawTable() {
    var panel = document.getElementById('chartTable');
    getChartTopInset();
    if (CY.nodes().empty()) {
        tableShown = tableCells = null;
        panel.replaceChildren(make('p', 'table-none', 'Choose a radionuclide in the element list, or search for one, to see how it decays.'));
        return;
    }
    document.getElementById('tableOne').textContent = '1 Bq of ' + CY.nodes().first().id();
    var table = runTable();
    if (!table) return;
    var shape = [table.startUnit, table.timeunit].concat(table.times, table.rows.map(function (row) { return row.name; })).join(' ');
    if (!tableCells || tableCells.shape !== shape || !panel.firstElementChild) {
        tableCells = buildTable(table);
        tableCells.shape = shape;
    }
    tableShown = table;
    table.rows.forEach(function (row) {
        renderLineMark(row.name);
        var input = tableCells.inputs.get(row.name);
        if (input) {
            input.value = input.dataset.shown = startText(row.start);
            icMark(input, false);
        }
        tableCells.values.get(row.name).forEach(function (cell, i) { cell.textContent = cellText(row.values[i]); });
    });
    [table.totalStart].concat(table.total).forEach(function (v, i) { tableCells.total[i].textContent = cellText(v); });
}

TABLE_TIMES.addEventListener('change', function () {
    tableTimesTyped = TABLE_TIMES.value.trim() !== '';
    runAndUpdateChart();
});
document.getElementById('chartTable').addEventListener('keydown', function (event) {
    if (!event.target.matches('.table-start input')) return;
    var fields = Array.from(tableCells.inputs.values()), at = fields.indexOf(event.target);
    /* Enter goes down the column, as in a spreadsheet; so do the arrow keys. */
    var to = event.key === 'Enter' || event.key === 'ArrowDown' ? at + 1 : event.key === 'ArrowUp' ? at - 1 : null;
    if (to === null) return;
    event.preventDefault();
    var name = (fields[to] || event.target).dataset.name;
    takeStart(event.target);
    if (event.target.hasAttribute('aria-invalid')) return;
    var next = tableCells.inputs.get(name);
    next.focus();
    next.select();
});
document.getElementById('tableOne').addEventListener('click', function () { chartChoice = true; giveStart(false); });
document.getElementById('tableEquilibrium').addEventListener('click', function () { chartChoice = true; giveStart(true); });
document.getElementById('tableClear').addEventListener('click', function () {
    chartChoice = true;
    CY.batch(function () { CY.nodes().forEach(function (node) { node.data('IC', 0); }); });
    inventoryChanged();
});
