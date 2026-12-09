/* ==========================================================================
   BULK CONVERSION  (proj.html)

   A list of points converted in one go. The input is pasted, typed, loaded
   or dropped; how it is read - the delimiter, a header row, which columns
   hold the coordinates and a name - shows in a preview; the conversion runs
   in a worker, or on the page's own thread where no worker starts; and the
   results come out as text, as a table to filter and search, as pins on the
   map and as a CSV file.

   One row's conversion is convert_row() in proj-grids.js, the same in the
   worker and here. byId(), show_toast() and read_number() are in proj.js.
   ========================================================================== */

/* The input as read, one record per data row (see convert_row), the
   header the columns were given, and the delimiter that split them. */
var bulkRows = [];
var bulkHeaders = null;
var bulkDelimiter = '\t';

/* The last conversion: its results, one per row, and the header of the
   input they came from. */
var bulkResults = [];
var bulkResultHeaders = null;

/* The conversion running: its number, raised for each conversion started
   or dropped, so an answer for another number is ignored; and its worker. */
var bulkJob = 0;
var bulkWorker = null;
var bulkWorkerUrl = null;

/* The columns the page chose last, as the lists' values [coordinate 1,
   coordinate 2, name]: while the lists still hold them, another source grid
   chooses again. */
var bulkAutoColumns = null;

var bulkPreviewTimer = 0;

/* ' ' stands for spaces: any run of spaces and tabs between two fields. */
var DELIMITERS = { tab: '\t', semicolon: ';', comma: ',', space: ' ' };
var DELIMITER_NAMES = { '\t': 'tab', ';': 'semicolon', ',': 'comma', ' ': 'spaces' };
var BULK_FILE_LIMIT = 5 * 1024 * 1024;
var RESULTS_SHOWN = 2000;
var MAIN_THREAD_CHUNK = 200;

var BULK_EXAMPLES = {
	wgs84_dd: '59.329323\t18.068581\n57.708870\t11.974560',
	'rt90_2.5_gon_v': '6580994\t1628294\n6404663\t1271233',
	sweref_99_tm: '6580822\t674032\n6403688\t319798'
};

/* ── Reading the input ─────────────────────────────────────────────────── */

/* One line's fields. A field in double quotes may hold the delimiter, and
   "" inside it is one quote. Split by spaces, a run of spaces and tabs ends
   a field, and those at the ends of the line are none. */
function csvParseLine(line, delimiter) {
	var spaces = delimiter === ' ';
	if (spaces) line = line.trim();
	var out = [], field = '', quoted = false;
	for (var i = 0; i < line.length; i++) {
		var ch = line[i];
		if (ch === '"') {
			if (quoted && line[i + 1] === '"') { field += '"'; i++; }
			else quoted = !quoted;
		} else if (!quoted && (spaces ? ch === ' ' || ch === '\t' : ch === delimiter)) {
			out.push(field);
			field = '';
			while (spaces && (line[i + 1] === ' ' || line[i + 1] === '\t')) i++;
		} else {
			field += ch;
		}
	}
	out.push(field);
	return out;
}

function isDataLine(line) {
	var trimmed = line.trim();
	return trimmed !== '' && !trimmed.startsWith('#');
}

/* The delimiter that splits the most of the first eight data lines into as
   many fields as the first, if more than one: a tab, a semicolon, a comma or
   spaces, the first of those on a tie. But commas that all stand between two
   digits are decimal commas, as in 59,3 18,0, where spaces split as well. */
function detectDelimiter(text) {
	var lines = text.split(/\r?\n/).filter(isDataLine).slice(0, 8);
	var best = '\t', score = -1, scores = {};
	['\t', ';', ',', ' '].forEach(function (d) {
		var counts = lines.map(function (l) { return csvParseLine(l, d).length; });
		scores[d] = counts.filter(function (n) { return n > 1 && n === counts[0]; }).length;
		if (scores[d] > score) { score = scores[d]; best = d; }
	});
	var decimalCommas = lines.every(function (l) { return !/(^|\D),|,(?!\d)/.test(l); });
	return best === ',' && decimalCommas && scores[' '] === score ? ' ' : best;
}

/* A first row with a field that is not a number, as the rows' numbers are
   read, is a header. */
function likelyHeader(fields) {
	return fields.some(function (v) {
		return v.trim() !== '' && !Number.isFinite(read_number(v));
	});
}

/* A column list filled with the input's headers. The choice made in it is
   kept only for the same headers: another input has its columns chosen
   afresh (chooseColumns), rather than read from wherever the last one had
   them. */
function fillColumnChoice(id, headers, keep, withNone) {
	var select = byId(id), old = select.value;
	select.textContent = '';
	if (withNone) select.add(new Option('None', ''));
	headers.forEach(function (h, i) { select.add(new Option(h, String(i))); });
	if (keep && Array.from(select.options).some(function (o) { return o.value === old; })) select.value = old;
}

/* What a header says its column holds, by a word in it, in English or
   Swedish and in any case: "Lat (°)", "Northing [m]", "X_RT90", "Punkt nr". */
var COLUMN_WORDS = {
	lat: ['lat', 'latitude', 'latitud', 'breddgrad'],
	lon: ['lon', 'long', 'lng', 'longitude', 'longitud', 'längdgrad'],
	north: ['n', 'north', 'northing', 'nord', 'norr'],
	east: ['e', 'east', 'easting', 'ö', 'öst', 'ost', 'öster'],
	x: ['x'],
	y: ['y'],
	id: ['id', 'name', 'namn', 'label', 'nr', 'no', 'nummer', 'number', 'punkt', 'point', 'pkt',
		'station', 'plats', 'place', 'site', 'objekt', 'object', 'beteckning', 'benämning', 'kod', 'code']
};

function columnRole(header) {
	var words = header.toLowerCase().split(/[^a-z0-9åäöéü]+/);
	for (var role in COLUMN_WORDS) {
		if (words.some(function (w) { return COLUMN_WORDS[role].indexOf(w) >= 0; })) return role;
	}
	return '';
}

/* The mean of a column's numbers, over the first thousand rows. */
function columnMean(rows, column) {
	var sum = 0, n = 0;
	rows.slice(0, 1000).forEach(function (r) {
		var v = read_number(r.fields[column]);
		if (Number.isFinite(v)) { sum += v; n++; }
	});
	return n ? sum / n : NaN;
}

/* The columns of a new input, as the lists' values [coordinate 1,
   coordinate 2, name]. A name from a column called one, or none; the
   coordinates from the columns a header row names - latitude and longitude,
   or north and east, the pair the source grid reads first - and else from
   the first two but the name's. X and Y are north and east, as Swedish
   grids have them, unless the numbers say otherwise: in Sweden north is the
   larger, in every grid and in degrees. */
function chooseColumns(headers, rows, hasHeader, from) {
	var roles = hasHeader ? headers.map(columnRole) : [];
	var at = function (role) { return roles.indexOf(role); };
	var id = at('id');
	var geo = [at('lat'), at('lon')], grid = [at('north'), at('east')];
	var x = at('x'), y = at('y');
	if ((grid[0] < 0 || grid[1] < 0) && x >= 0 && y >= 0) {
		grid = columnMean(rows, x) < columnMean(rows, y) ? [y, x] : [x, y];
	}
	var pairs = from === 'wgs84_dd' ? [geo, grid] : [grid, geo];
	var pair = pairs.filter(function (p) { return p[0] >= 0 && p[1] >= 0; })[0];
	if (!pair) {
		var others = headers.map(function (_, i) { return i; }).filter(function (i) { return i !== id; });
		pair = [others[0] || 0, others.length > 1 ? others[1] : others[0] || 0];
	}
	return [String(pair[0]), String(pair[1]), id >= 0 ? String(id) : ''];
}

/* A table emptied for new rows, keeping its caption. */
function clearTable(table) {
	if (table.tHead) table.deleteTHead();
	while (table.tBodies.length) table.removeChild(table.tBodies[0]);
}

/* Read the input as the import options say, into bulkRows, and show it. */
function buildImportModel() {
	clearTimeout(bulkPreviewTimer);
	var text = byId('bulk_input').value;
	var mode = byId('import_delimiter').value;
	var delimiter = mode === 'auto' ? detectDelimiter(text) : DELIMITERS[mode];
	bulkDelimiter = delimiter;
	var raw = [];
	text.split(/\r?\n/).forEach(function (line, i) {
		if (isDataLine(line)) raw.push({ line: i + 1, fields: csvParseLine(line, delimiter) });
	});
	bulkRows = [];
	byId('import_panel').hidden = !raw.length;
	if (!raw.length) return;

	var headerMode = byId('import_header').value;
	var hasHeader = headerMode === 'yes' || (headerMode === 'auto' && likelyHeader(raw[0].fields));
	var headers = hasHeader
		? raw.shift().fields.map(function (v, i) { return v.trim() || ('Column ' + (i + 1)); })
		: raw[0].fields.map(function (_, i) { return 'Column ' + (i + 1); });
	var keep = JSON.stringify(headers) === JSON.stringify(bulkHeaders);
	bulkHeaders = headers;
	var lists = [byId('import_col1'), byId('import_col2'), byId('import_id')];
	var untouched = keep && bulkAutoColumns &&
		lists.every(function (list, i) { return list.value === bulkAutoColumns[i]; });
	fillColumnChoice('import_col1', headers, keep, false);
	fillColumnChoice('import_col2', headers, keep, false);
	fillColumnChoice('import_id', headers, keep, true);
	/* Lists filled afresh, or holding what the page chose, are chosen for;
	   the same column chosen for both coordinates is the user's, and an
	   error. */
	if (!keep || untouched) {
		bulkAutoColumns = chooseColumns(headers, raw, hasHeader, byId('bulk_from').value);
		lists.forEach(function (list, i) { list.value = bulkAutoColumns[i]; });
	}

	var c1 = Number(lists[0].value), c2 = Number(lists[1].value), idColumn = lists[2].value;
	var columnError = headers.length < 2
		? 'Each row needs two coordinates, separated by a tab, semicolon, comma or spaces'
		: c1 === c2 ? 'Coordinates 1 and 2 must be different columns' : null;
	bulkRows = raw.map(function (r) {
		var n1 = read_number(r.fields[c1]), n2 = read_number(r.fields[c2]);
		return {
			sourceLine: r.line, fields: r.fields, input1: n1, input2: n2,
			id: idColumn === '' ? '' : (r.fields[Number(idColumn)] || ''),
			parseError: columnError ||
				((!Number.isFinite(n1) || !Number.isFinite(n2)) ? 'Coordinates must be numeric' : null)
		};
	});
	renderImportPreview(headers, raw.slice(0, 20));
	var n = bulkRows.length;
	byId('import_status').textContent = n + ' data row' + (n === 1 ? '' : 's') + ' detected using ' +
		DELIMITER_NAMES[delimiter] + (hasHeader ? ' with header.' : '.') + (columnError ? ' ' + columnError + '.' : '');
}

function renderImportPreview(headers, rows) {
	var table = byId('import_preview');
	clearTable(table);
	var head = table.createTHead().insertRow();
	headers.forEach(function (h) {
		var th = document.createElement('th');
		th.textContent = h;
		head.appendChild(th);
	});
	var body = table.createTBody();
	rows.forEach(function (r) {
		var row = body.insertRow();
		r.fields.forEach(function (v) { row.insertCell().textContent = v; });
	});
}

/* A new input, from the Example button or a file: what was chosen for the
   last one's columns does not carry over. */
function bulkSetInput(text) {
	byId('bulk_input').value = text;
	bulkHeaders = null;
	bulkClearResults();
	buildImportModel();
}

/* Another source grid: the results no longer belong to it, and columns the
   page chose are chosen again for it. */
function bulkFromChanged() {
	bulkClearResults();
	if (!byId('import_panel').hidden) buildImportModel();
}

/* Typing in the input: the results no longer belong to it, and the preview
   follows once the typing pauses. */
function bulkInputChanged() {
	bulkClearResults();
	clearTimeout(bulkPreviewTimer);
	bulkPreviewTimer = setTimeout(buildImportModel, 180);
}

function bulkInputKey(event) {
	if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
		event.preventDefault();
		bulkConvert();
	}
}

function bulkOpenFilePicker() {
	byId('bulk_file').click();
}

function bulkLoadFile(event, input) {
	var file = input.files[0];
	input.value = '';   // so the same file can be chosen again
	bulkReadFile(file);
}

function bulkReadFile(file) {
	if (!file) return;
	var size = kvotFileTooLarge(file, BULK_FILE_LIMIT);
	if (size.tooLarge) {
		show_toast(size.reason, true);
		return;
	}
	var reader = new FileReader();
	reader.onload = function () {
		bulkSetInput(reader.result);
		show_toast(file.name + ' loaded.');
	};
	reader.onerror = function () { show_toast('Could not read ' + file.name + '.', true); };
	reader.readAsText(file, 'UTF-8');
}

/* A file dropped anywhere on the input and result boxes. */
function initBulkDrop() {
	var zone = byId('bulk_drop_zone');
	['dragenter', 'dragover'].forEach(function (type) {
		zone.addEventListener(type, function (e) { e.preventDefault(); zone.classList.add('bulk-drop-active'); });
	});
	['dragleave', 'drop'].forEach(function (type) {
		zone.addEventListener(type, function (e) { e.preventDefault(); zone.classList.remove('bulk-drop-active'); });
	});
	zone.addEventListener('drop', function (e) { bulkReadFile(e.dataTransfer.files[0]); });
}

/* ── Converting ────────────────────────────────────────────────────────── */

function outputOptions() {
	return {
		separator: DELIMITERS[byId('bulk_separator').value] || '\t',
		geo: Number(byId('bulk_geo_precision').value),
		grid: Number(byId('bulk_grid_precision').value)
	};
}

/* A converted value as shown: degrees to the geographic decimals, metres to
   the grid decimals. */
function formatOutput(value, to, opt) {
	return value.toFixed(to === 'wgs84_dd' ? opt.geo : opt.grid);
}

/* The worker loads the page's own copies of the three files, ?v= and all,
   so it never runs another version of them than the page. */
function bulkWorkerSource() {
	var urls = ['gausskruger.js', 'sweref99-zones.js', 'proj-grids.js'].map(function (name) {
		var tag = document.querySelector('script[src*="resources/js/' + name + '"]');
		if (!tag) throw new Error(name + ' is not on the page');
		return JSON.stringify(new URL(tag.getAttribute('src'), location.href).href);
	});
	return 'importScripts(' + urls.join(', ') + ');\n';
}

function bulkConvert() {
	buildImportModel();
	if (!bulkRows.length) {
		show_toast('Enter at least one coordinate row.', true);
		return;
	}
	cancelBulkJob(false);
	var job = bulkJob, rows = bulkRows, headers = bulkHeaders;
	var from = byId('bulk_from').value, to = byId('bulk_to').value;
	byId('bulk_progress_row').hidden = false;
	byId('bulk_progress').value = 0;
	byId('bulk_progress_text').textContent = 'Preparing ' + rows.length + ' rows…';
	function done(results) { finishConversion(results, headers); }
	try {
		bulkWorkerUrl = URL.createObjectURL(new Blob([bulkWorkerSource()], { type: 'text/javascript' }));
		bulkWorker = new Worker(bulkWorkerUrl);
		bulkWorker.onmessage = function (e) {
			if (e.data.job !== job) return;
			if (e.data.type === 'progress') {
				showProgress(e.data.done, e.data.total);
			} else if (e.data.type === 'complete') {
				stopBulkWorker();
				done(e.data.results);
			}
		};
		bulkWorker.onerror = function (error) {
			if (job !== bulkJob) return;
			reportFailure('bulkConvert.worker', error && error.message ? error : new Error('worker failed to start'));
			stopBulkWorker();
			convertMainThread(job, rows, from, to, done);
		};
		bulkWorker.postMessage({ job: job, rows: rows, from: from, to: to });
	} catch (error) {
		reportFailure('bulkConvert.workerSource', error);
		stopBulkWorker();
		convertMainThread(job, rows, from, to, done);
	}
}

/* Where no worker starts: the same conversion on the page's thread, in
   chunks of MAIN_THREAD_CHUNK rows, smaller than the worker's, so the page
   keeps answering between them. */
function convertMainThread(job, rows, from, to, done) {
	var results = [];
	(function step() {
		if (job !== bulkJob) return;
		var end = Math.min(results.length + MAIN_THREAD_CHUNK, rows.length);
		convert_rows(rows, from, to, results.length, end, results);
		showProgress(end, rows.length);
		if (end < rows.length) setTimeout(step, 0);
		else done(results);
	})();
}

function showProgress(done, total) {
	byId('bulk_progress').value = total ? Math.round(done / total * 100) : 0;
	byId('bulk_progress_text').textContent = done + ' / ' + total;
}

function stopBulkWorker() {
	if (bulkWorker) bulkWorker.terminate();
	if (bulkWorkerUrl) URL.revokeObjectURL(bulkWorkerUrl);
	bulkWorker = null;
	bulkWorkerUrl = null;
}

/* Drop the conversion running, if one is. */
function cancelBulkJob(notify) {
	bulkJob++;
	stopBulkWorker();
	byId('bulk_progress_row').hidden = true;
	if (notify) show_toast('Conversion cancelled.');
}

function bulkCancel() {
	cancelBulkJob(true);
}

function finishConversion(results, headers) {
	byId('bulk_progress_row').hidden = true;
	bulkResults = results;
	bulkResultHeaders = headers;
	var opt = outputOptions(), to = byId('bulk_to').value;
	var lines = [], pins = [], converted = 0;
	results.forEach(function (r) {
		if (r.status === 'error') {
			lines.push('ERROR line ' + r.sourceLine + ': ' + r.error);
			return;
		}
		var a = formatOutput(r.output1, to, opt), b = formatOutput(r.output2, to, opt);
		lines.push(a + opt.separator + b);
		converted++;
		if (pins.length < BULK_PIN_LIMIT) {
			pins.push({ number: converted, lat: r.lat, lon: r.lon, outside: r.outside,
				input: r.input1 + ', ' + r.input2, output: a + ', ' + b });
		}
	});
	byId('bulk_output').textContent = lines.join('\n');
	byId('bulk_gutter').textContent = lines.map(function (_, i) { return i + 1; }).join('\n');
	renderResultsTable();
	show_bulk_pins(pins);
	var errors = results.length - converted;
	byId('bulk_status').textContent = converted + ' of ' + results.length + ' rows converted' +
		(errors ? ', ' + errors + ' error' + (errors === 1 ? '' : 's') : '') +
		(converted > pins.length ? '; the map shows the first ' + pins.length.toLocaleString('en') : '');
	show_toast('Bulk conversion complete.');
}

/* ── Results ───────────────────────────────────────────────────────────── */

function filteredResults() {
	var filter = byId('result_filter').value, q = byId('result_search').value.toLowerCase();
	return bulkResults.filter(function (r) {
		return (filter === 'all' || r.status === filter) &&
			(!q || String(r.id).toLowerCase().includes(q) || String(r.fields).toLowerCase().includes(q));
	});
}

function renderResultsTable() {
	byId('results_panel').hidden = false;
	var rows = filteredResults(), table = byId('results_table');
	clearTable(table);
	var head = table.createTHead().insertRow();
	['Row', 'ID/name', 'Input 1', 'Input 2', 'Output 1', 'Output 2', 'Status', 'Map'].forEach(function (h) {
		var th = document.createElement('th');
		th.textContent = h;
		head.appendChild(th);
	});
	var body = table.createTBody(), opt = outputOptions(), to = byId('bulk_to').value;
	rows.slice(0, RESULTS_SHOWN).forEach(function (r) {
		var row = body.insertRow();
		row.dataset.status = r.status;
		var failed = r.status === 'error';
		[r.sourceLine, r.id, r.input1, r.input2,
			failed ? '' : formatOutput(r.output1, to, opt),
			failed ? '' : formatOutput(r.output2, to, opt),
			failed ? r.error : (r.outside ? 'Outside zone' : 'Valid')
		].forEach(function (v) { row.insertCell().textContent = v; });
		var cell = row.insertCell();
		if (!failed) {
			var button = document.createElement('button');
			button.type = 'button';
			button.className = 'table-action';
			button.textContent = 'Show';
			button.dataset.onClick = 'bulkShowResult';
			button.dataset.index = r.index;
			cell.appendChild(button);
		}
	});
	if (rows.length > RESULTS_SHOWN) {
		var note = body.insertRow().insertCell();
		note.colSpan = head.cells.length;
		note.textContent = 'Showing first ' + RESULTS_SHOWN.toLocaleString('en') + ' of ' +
			rows.length.toLocaleString('en') + ' matching rows.';
	}
}

function bulkShowResult(event, button) {
	var r = bulkResults[Number(button.dataset.index)];
	document.querySelectorAll('#results_table tr.selected').forEach(function (x) { x.classList.remove('selected'); });
	button.closest('tr').classList.add('selected');
	if (map_set_view(r.lat, r.lon, Math.max(map_zoom(), 14), { animate: true })) {
		show_toast('Map centred on row ' + r.sourceLine + '.');
	} else {
		show_toast('There is no map to show row ' + r.sourceLine + ' on.', true);
	}
}

/* A CSV cell, quoted only when it has to be. */
function quoteCsv(v) {
	v = String(v == null ? '' : v);
	return /["\r\n,;\t]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v;
}

function downloadText(text, name) {
	var link = document.createElement('a');
	link.href = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }));
	link.download = name;
	link.click();
	setTimeout(function () { URL.revokeObjectURL(link.href); }, 1000);
}

/* The input's own columns, with the converted pair, the status and the
   error after them. */
function exportStructured(validOnly) {
	var rows = validOnly ? bulkResults.filter(function (r) { return r.status !== 'error'; }) : bulkResults;
	var opt = outputOptions(), to = byId('bulk_to').value, sep = opt.separator;
	var headers = (bulkResultHeaders || []).concat(['converted_1', 'converted_2', 'conversion_status', 'conversion_error']);
	var lines = [headers.map(quoteCsv).join(sep)];
	rows.forEach(function (r) {
		var failed = r.status === 'error';
		var a = failed ? '' : formatOutput(r.output1, to, opt), b = failed ? '' : formatOutput(r.output2, to, opt);
		lines.push(r.fields.concat([a, b, r.status, r.error || '']).map(quoteCsv).join(sep));
	});
	downloadText('\uFEFF' + lines.join('\n') + '\n', validOnly ? 'converted_valid_rows.csv' : 'converted_coordinates.csv');
}

function bulkDownload() {
	if (!bulkResults.length) {
		show_toast('There is no result to download.', true);
		return;
	}
	exportStructured(false);
}

function bulkDownloadValid() {
	exportStructured(true);
}

async function bulkCopyResult() {
	var output = byId('bulk_output').textContent;
	if (!output.trim()) {
		show_toast('There is no result to copy.', true);
		return;
	}
	try {
		await navigator.clipboard.writeText(output);
		show_toast('Result copied to the clipboard.');
	} catch (err) {
		var range = document.createRange();
		range.selectNodeContents(byId('bulk_output'));
		var selection = window.getSelection();
		selection.removeAllRanges();
		selection.addRange(range);
		show_toast('Result selected. Press Ctrl+C or Command+C to copy.');
	}
}

/* ── The panel's other buttons ─────────────────────────────────────────── */

function bulkSwapProjections() {
	var from = byId('bulk_from'), to = byId('bulk_to'), value = from.value;
	from.value = to.value;
	to.value = value;
	bulkFromChanged();
	save_preferences();
	show_toast('Source and target projections swapped.');
}

/* Example rows in the source grid, or in degrees for a grid with none. */
function bulkInsertExample() {
	var from = byId('bulk_from');
	if (!BULK_EXAMPLES[from.value]) from.value = 'wgs84_dd';
	bulkSetInput(BULK_EXAMPLES[from.value]);
	bulkConvert();
	show_toast('Example coordinates loaded.');
}

/* The page's position in the source grid as a row of the list, then the list
   converted. The row is written as the list's rows are read: with their
   delimiter, as many fields, and the coordinates in the columns chosen for
   them, an empty field between spaces as ""; into an empty list, or one
   with no two columns to put them in, as two fields. */
function addPositionToBulk() {
	if (latitude == null || longitude == null || isNaN(latitude) || isNaN(longitude)) {
		show_toast('Set a valid position first.', true);
		return;
	}
	var from = byId('bulk_from').value;
	var c = to_grid(from, latitude, longitude);
	var values = from === 'wgs84_dd'
		? [c[0].toFixed(6), c[1].toFixed(6)]
		: [String(Math.round(c[0])), String(Math.round(c[1]))];
	var input = byId('bulk_input');
	var current = input.value.replace(/\s+$/, '');
	var fields = values, delimiter = '\t';
	if (current) {
		buildImportModel();
		if (!byId('import_panel').hidden) {	/* the input has rows */
			delimiter = bulkDelimiter;
			var c1 = Number(byId('import_col1').value), c2 = Number(byId('import_col2').value);
			if (c1 !== c2) {
				fields = bulkHeaders.map(function () { return delimiter === ' ' ? '""' : ''; });
				fields[c1] = values[0];
				fields[c2] = values[1];
			}
		}
	}
	var line = fields.join(delimiter);
	input.value = current ? current + '\n' + line : line;
	bulkConvert();
}

function bulkClearResults() {
	cancelBulkJob(false);
	bulkResults = [];
	bulkResultHeaders = null;
	byId('results_panel').hidden = true;
	byId('bulk_output').textContent = '';
	byId('bulk_gutter').textContent = '';
	byId('bulk_status').textContent = '';
	clear_bulk_pins();
}

function bulkClear() {
	bulkClearResults();
	clearTimeout(bulkPreviewTimer);
	bulkRows = [];
	bulkHeaders = null;
	byId('import_panel').hidden = true;
	byId('bulk_input').value = '';
}

/* ── Self-tests ────────────────────────────────────────────────────────── */

function runSelfTests() {
	var tests = [];
	function test(name, fn) {
		try { fn(); tests.push([name, true]); } catch (e) { tests.push([name, false, e.message]); }
	}
	function near(a, b, t) { if (Math.abs(a - b) > t) throw Error(a + ' differs from ' + b); }
	test('Quoted CSV parser', function () {
		var r = csvParseLine('"A,1";2;3', ';');
		if (r.length !== 3 || r[0] !== 'A,1') throw Error('quoted field failed');
	});
	test('Columns between spaces', function () {
		var r = csvParseLine('  "A B"  59.3\t18 ', ' ');
		if (r.join('|') !== 'A B|59.3|18') throw Error('got ' + r.join('|'));
		if (detectDelimiter('59,3 18,0\n59,4 18,1') !== ' ') throw Error('decimal commas read as a delimiter');
	});
	test('WGS passthrough', function () {
		var r = to_latlon('wgs84_dd', 59.329323, 18.068581);
		near(r[0], 59.329323, 1e-12);
		near(r[1], 18.068581, 1e-12);
	});
	test('SWEREF 99 TM Stockholm EPSG:3006 reference', function () {
		var r = to_grid('sweref_99_tm', 59.329323, 18.068581);
		near(r[0], 6580745.518, 0.02);
		near(r[1], 674570.668, 0.02);
	});
	test('SWEREF round trip', function () {
		var g = to_grid('sweref_99_tm', 59.329323, 18.068581), ll = to_latlon('sweref_99_tm', g[0], g[1]);
		near(ll[0], 59.329323, 1e-7);
		near(ll[1], 18.068581, 1e-7);
	});
	test('RT90 round trip', function () {
		var g = to_grid('rt90_2.5_gon_v', 59.329323, 18.068581), ll = to_latlon('rt90_2.5_gon_v', g[0], g[1]);
		near(ll[0], 59.329323, 2e-6);
		near(ll[1], 18.068581, 2e-6);
	});
	var pass = tests.filter(function (x) { return x[1]; }).length, summary = byId('test_summary');
	summary.className = 'test-summary ' + (pass === tests.length ? 'pass' : 'fail');
	summary.textContent = pass + ' of ' + tests.length + ' tests passed' + (pass < tests.length
		? ': ' + tests.filter(function (x) { return !x[1]; }).map(function (x) { return x[0] + ' (' + x[2] + ')'; }).join('; ')
		: '.');
}
