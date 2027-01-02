/* ==========================================================================
   THE LIST  (proj.html)

   A list of points converted in one go. It is typed, pasted, opened from a
   file or dropped on the page; how it is read - what splits its columns, a
   header row, which columns hold the coordinates and a name - is found from
   what is in it, and shown under it to be changed; and what it becomes comes
   out as text beside it, as a table to filter and search, as pins on the map,
   and as a file.

   A list of up to AUTO_ROWS rows is converted as it changes, on the page's
   own thread. Convert converts one of any length: in a worker, or on the
   page's thread where no worker starts.

   One row's conversion is convert_row() in proj-grids.js, the same in the
   worker and here. A list is read by proj-read.js, and files are read and
   written by proj-files.js. byId(), show_toast(), copy_text(), the position
   and what is remembered are in proj.js.
   ========================================================================== */

/* The list as read: its text, one record for each row (see convert_row), what
   its columns are called, and the delimiter that split them. */
var bulkText = '';
var bulkRows = [];
var bulkHeaders = null;
var bulkDelimiter = '\t';

/* The columns the page chose last, as the lists' values [coordinate 1,
   coordinate 2, name]: while the lists still hold them, a change to the list
   chooses again. */
var bulkAutoColumns = null;

/* The grid the numbers are surely in when that is not the one chosen for
   them, or null. */
var bulkOtherSource = null;

/* The last conversion: its results, one for each row, and what it was of:
   { from, to, headers, columns }. */
var bulkResults = [];
var bulkResultsOf = null;

/* The conversion running: its number, raised for each conversion started
   or dropped, so an answer for another number is ignored; and its worker. */
var bulkJob = 0;
var bulkWorker = null;
var bulkWorkerUrl = null;

/* The file the list came from: its name, and what there is to say of it; and
   how many have been asked for, of which the last one is the list, whichever
   is read first. */
var bulkFile = { name: '', note: '' };
var bulkFilesAsked = 0;

/* The list that another one took the place of: { text, from, file }. */
var bulkBefore = null;

/* The line being typed on. What is wrong with it is not said before it is
   left: it is not finished. 0 for none. */
var bulkTypingLine = 0;

var bulkTimer = 0;
var bulkLinesShown = 0;

var AUTO_ROWS = 2000;
var TYPING_PAUSE = 300;
var RESULTS_SHOWN = 2000;
var MAIN_THREAD_CHUNK = 200;

/* The example's places, written in whichever grid the list is read in. */
var BULK_EXAMPLE = [['Stockholm', 59.329323, 18.068581], ['G\u00f6teborg', 57.70887, 11.97456], ['Kiruna', 67.8558, 20.22528]];

/* ── Reading the list ──────────────────────────────────────────────────── */

/* A column list filled with the list's headers. The choice made in it is
   kept only for the same headers: another list has its columns chosen afresh
   (choose_columns), rather than read from wherever the last one had them. */
function fillColumnChoice(id, headers, keep, withNone) {
	var select = byId(id), old = select.value;
	select.textContent = '';
	if (withNone) select.add(new Option('None', ''));
	headers.forEach(function (h, i) { select.add(new Option(h, String(i))); });
	if (keep && has_option(select, old)) select.value = old;
}

/* Read the list as the choices under it say, into bulkRows, and show how it
   was read. */
function buildImportModel() {
	clearTimeout(bulkTimer);
	bulkTimer = 0;
	showLineNumbers();
	if (isAnotherList(false)) anotherList();
	bulkText = byId('bulk_input').value;
	var from = byId('bulk_from').value, mode = byId('import_delimiter').value;
	var list = split_list(bulkText, mode === 'auto' ? null : DELIMITERS[mode], byId('import_header').value);
	bulkRows = [];
	bulkOtherSource = null;
	if (list) readRows(list, from);
	else bulkHeaders = null;
	if (!bulkRows.length) sayOfList('');
	byId('import_panel').hidden = !bulkRows.length;
	showSourceHint(from);
}

function readRows(list, from) {
	var keep = JSON.stringify(list.headers) === JSON.stringify(bulkHeaders);
	var choices = [byId('import_col1'), byId('import_col2'), byId('import_id')];
	var untouched = keep && bulkAutoColumns && choices.every(function (choice, i) { return choice.value === bulkAutoColumns[i]; });
	bulkHeaders = list.headers;
	bulkDelimiter = list.delimiter;
	choices.forEach(function (choice, i) { fillColumnChoice(choice.id, list.headers, keep, i === 2); });
	/* Lists filled afresh, or holding what the page chose, are chosen for;
	   the same column chosen for both coordinates is the user's, and an
	   error. */
	if (!keep || untouched) {
		bulkAutoColumns = choose_columns(list.headers, list.rows, list.hasHeader, from);
		choices.forEach(function (choice, i) { choice.value = bulkAutoColumns[i]; });
	}

	var names = axis_names(from), columns = choices.map(function (choice) { return choice.value; });
	var c1 = Number(columns[0]), c2 = Number(columns[1]);
	var columnError = list.headers.length < 2 ? 'Each row needs two coordinates, with a tab, semicolon, comma or space between them'
		: c1 === c2 ? names.join(' and ') + ' must be different columns' : null;
	bulkRows = list.rows.map(function (row) {
		var pair = [read_coordinate(row.fields[c1], from, 0), read_coordinate(row.fields[c2], from, 1)];
		var bad = pair.findIndex(function (value) { return !Number.isFinite(value); });
		return { sourceLine: row.line, fields: row.fields, input1: pair[0], input2: pair[1],
			id: columns[2] === '' ? '' : (row.fields[Number(columns[2])] || '').trim(),
			parseError: columnError || (bad < 0 ? null : coordinate_error(row.fields[bad ? c2 : c1], names[bad])) };
	}).filter(function (row) { return !row.parseError || row.sourceLine !== bulkTypingLine; });
	if (!bulkRows.length) return;

	if (!columnError) {
		bulkOtherSource = other_source(look_at_column(list.rows, c1).mean, look_at_column(list.rows, c2).mean, from);
	}
	byId('import_col1_name').textContent = names[0];
	byId('import_col2_name').textContent = names[1];
	renderImportPreview(list, names, columns);
	var n = bulkRows.length;
	sayOfList(columnError ? columnError + '.' : n.toLocaleString('en') + (n === 1 ? ' row' : ' rows') + ', split by ' +
		DELIMITER_NAMES[list.delimiter] + (list.hasHeader ? ', under a header' : '') + '.' +
		(bulkFile.note ? ' ' + bulkFile.note : ''), !!columnError);
}

/* The line under the list, after the name of its file. */
function sayOfList(text, is_error) {
	var line = byId('import_status');
	line.textContent = (bulkFile.name && text ? bulkFile.name + ': ' : '') + text;
	line.classList.toggle('error', !!is_error);
}

/* The first rows as they were split, the columns that are read marked with
   what they are read as. */
function renderImportPreview(list, names, columns) {
	var table = byId('import_preview');
	function role(i) {
		var at = columns.indexOf(String(i));
		return at < 0 ? '' : [names[0], names[1], 'Name'][at];
	}
	clearTable(table);
	var head = table.createTHead().insertRow(), body = table.createTBody();
	list.headers.forEach(function (header, i) {
		var cell = document.createElement('th');
		cell.textContent = header;
		if (role(i)) cell.dataset.role = role(i);
		head.appendChild(cell);
	});
	list.rows.slice(0, 20).forEach(function (r) {
		var row = body.insertRow();
		list.headers.forEach(function (_, i) {
			var cell = row.insertCell();
			cell.textContent = r.fields[i] || '';
			if (role(i)) cell.className = 'read';
		});
	});
}

/* A table emptied for new rows, keeping its caption. */
function clearTable(table) {
	if (table.tHead) table.deleteTHead();
	while (table.tBodies.length) table.removeChild(table.tBodies[0]);
}

/* What to do about numbers that are surely in another grid than the one they
   are read in, with a button that does it. */
function showSourceHint(from) {
	var hint = byId('bulk_hint'), other = bulkOtherSource;
	hint.hidden = !other;
	if (!other) return;
	var name = is_geographic(other) ? 'latitude and longitude' : grid_name(other);
	hint.querySelector('span').textContent = 'These numbers look like ' + name + ', not ' +
		(is_geographic(from) ? 'latitude and longitude' : grid_name(from)) + '.';
	hint.querySelector('button').textContent = 'Read them as ' + name;
}

function bulkUseSource() {
	byId('bulk_from').value = bulkOtherSource;
	save_preferences();
	bulkRefresh(true);
}

/* The numbers of the list's lines, which is what a row is called everywhere
   on the page. They scroll with it. */
function showLineNumbers() {
	var text = byId('bulk_input').value, lines = 1, numbers = '';
	for (var at = text.indexOf('\n'); at >= 0; at = text.indexOf('\n', at + 1)) lines++;
	if (lines === bulkLinesShown) return;
	bulkLinesShown = lines;
	for (var i = 1; i <= lines; i++) numbers += i + '\n';
	byId('bulk_lines').textContent = numbers;
}

/* ── The list changed ──────────────────────────────────────────────────── */

/* After any change to the list or to how it is read: what it had become no
   longer belongs to it, and a list that is short enough is converted at once.
   fit says whether the map goes to its points. */
function bulkRefresh(fit) {
	cancelBulkJob(false);
	buildImportModel();
	if (!bulkRows.length || bulkRows.length > AUTO_ROWS) {
		bulkClearResults();
		if (bulkRows.length) byId('bulk_status').textContent = 'Press Convert for a list of over ' + AUTO_ROWS.toLocaleString('en') + ' rows.';
		return;
	}
	var of = conversion();
	finishConversion(convert_rows(bulkRows, of.from, of.to, 0, bulkRows.length, []), of, fit);
}

/* What is typed is read when the typing pauses, and what is pasted at once. */
function bulkInputChanged(event, input) {
	var pasted = was_pasted(event);
	bulkTypingLine = pasted ? 0 : input.value.slice(0, input.selectionStart).split('\n').length;
	showLineNumbers();
	clearTimeout(bulkTimer);
	if (pasted) {
		if (isAnotherList(true)) anotherList();
		bulkRefresh(true);
		return;
	}
	bulkTimer = setTimeout(bulkRefresh, TYPING_PAUSE);
	/* Results too many to come again by themselves go at once. */
	if (bulkResults.length > AUTO_ROWS) bulkClearResults();
}

/* The list left: the line typed on last is finished. */
function bulkInputLeft() {
	if (!bulkTypingLine) return;
	bulkTypingLine = 0;
	bulkRefresh(false);
}

function bulkInputKey(event) {
	if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
		event.preventDefault();
		bulkConvert();
	}
}

/* What was typed a moment ago is read before the results are used. */
function bulkCatchUp() {
	if (bulkTimer) bulkRefresh(false);
}

/* Another grid to read the list in, or another way to read it, may move its
   points; another grid to convert it to does not. */
function bulkFromChanged() { bulkRefresh(true); }
function bulkReadingChanged() { bulkRefresh(true); }
function bulkToChanged() {
	showWritingChoices();
	bulkRefresh(false);
}

/* From and To change places. Degrees and minutes are only a way to write, so
   they come back as latitude and longitude. */
function bulkSwapProjections() {
	var from = byId('bulk_from'), to = byId('bulk_to'), value = from.value;
	from.value = is_geographic(to.value) ? 'wgs84_dd' : to.value;
	to.value = value;
	save_preferences();
	showWritingChoices();
	bulkRefresh(true);
}

/* ── A new list ────────────────────────────────────────────────────────── */

/* Whether the box holds another list than the one last read, and not that one
   changed: none of its lines is left. A list of one line may be typed on, and
   is another only when it is pasted over. */
function isAnotherList(pasted) {
	var before = bulkText.split('\n').filter(isDataLine), now = new Set(byId('bulk_input').value.split('\n'));
	return before.length > (pasted ? 0 : 1) && !before.some(function (line) { return now.has(line); });
}

/* Another list takes the place of the one last read, which can be had back.
   The choices made for reading that one do not carry over. */
function anotherList(file) {
	if (bulkText.trim()) bulkBefore = { text: bulkText, from: byId('bulk_from').value, file: bulkFile };
	byId('bulk_put_back').hidden = !bulkBefore;
	bulkFile = file || { name: '', note: '' };
	bulkText = '';
	bulkTypingLine = 0;
	bulkHeaders = null;
	byId('import_delimiter').value = 'auto';
	byId('import_header').value = 'auto';
}

/* A list put in the box, or none. */
function bulkSetInput(text, file) {
	var input = byId('bulk_input');
	bulkText = input.value === text ? '' : input.value;
	anotherList(file);
	input.value = text;
	input.scrollTop = 0;
}

function bulkClear() {
	bulkSetInput('');
	bulkRefresh(false);
}

/* The list before this one, which is then the one before it. */
function bulkPutBack() {
	var before = bulkBefore;
	bulkBefore = null;
	bulkSetInput(before.text, before.file);
	byId('bulk_from').value = before.from;
	save_preferences();
	bulkRefresh(true);
}

function bulkInsertExample() {
	var from = byId('bulk_from').value;
	bulkSetInput([['Place'].concat(axis_names(from))].concat(BULK_EXAMPLE.map(function (place) {
		var pair = to_grid(from, place[1], place[2]);
		return [place[0]].concat(pair.map(function (value) { return value.toFixed(is_geographic(from) ? 6 : 0); }));
	})).map(function (row) { return row.join('\t'); }).join('\n'));
	bulkRefresh(true);
}

/* Lines pasted into the box at the top, where no grid was chosen for them:
   they are read in the one their numbers are in. */
function bulkTakeText(text) {
	bulkSetInput(text);
	buildImportModel();
	if (bulkOtherSource) bulkUseSource();
	else bulkRefresh(true);
	byId('list_title').focus({ preventScroll: true });
	byId('list_panel').scrollIntoView({ block: 'start' });
}

function bulkOpenFilePicker() {
	byId('bulk_file').click();
}

function bulkLoadFile(event, input) {
	var file = input.files[0];
	input.value = '';   // so the same file can be chosen again
	bulkReadFile(file);
}

async function bulkReadFile(file) {
	if (!file) return;
	var list, size = kvotFileTooLarge(file, LIST_FILE_LIMIT), asked = ++bulkFilesAsked;
	try {
		if (size.tooLarge) throw new Error(size.reason);
		list = await read_list_file(file);
	} catch (err) {
		ignoreFailure('proj:readFile', err);
		show_toast(file.name + ' could not be opened. ' + err.message, true);
		return;
	}
	if (asked !== bulkFilesAsked) return;
	bulkSetInput(list.text, { name: file.name, note: list.note });
	if (list.from) {
		byId('bulk_from').value = list.from;
		save_preferences();
	}
	bulkRefresh(true);
}

/* A file dropped anywhere on the page. Text dragged is left to the browser,
   which puts it in the field it is let go over. */
function initBulkDrop() {
	var panel = byId('list_panel');
	function has_file(event) {
		return event.dataTransfer && Array.from(event.dataTransfer.types).indexOf('Files') >= 0;
	}
	['dragenter', 'dragover'].forEach(function (type) {
		document.addEventListener(type, function (event) {
			if (!has_file(event)) return;
			event.preventDefault();
			panel.classList.add('dropping');
		});
	});
	document.addEventListener('dragleave', function (event) {
		if (!event.relatedTarget) panel.classList.remove('dropping');
	});
	document.addEventListener('drop', function (event) {
		panel.classList.remove('dropping');
		if (!has_file(event)) return;
		event.preventDefault();
		var files = event.dataTransfer.files;
		if (files.length > 1) show_toast('The list takes one file at a time. Of these ' + files.length + ', only ' + files[0].name + ' is opened.');
		bulkReadFile(files[0]);
	});
}

/* The page's position as a row of the list, in the grid the list is read in.
   It is written as the list's rows are: with their delimiter, as many fields,
   and the coordinates in the columns chosen for them, an empty field between
   spaces as ""; into an empty list, or one with no two columns to put them
   in, as two fields. */
function addPositionToBulk() {
	var from = byId('bulk_from').value;
	var pair = position_valid() ? grid_at(from, latitude, longitude) : null;
	if (!pair) {
		show_toast(position_valid() ? 'The position is too far from Sweden for ' + grid_name(from) + '.' : 'Set a position first.', true);
		return;
	}
	var values = pair.map(function (value) { return String(Number(value.toFixed(is_geographic(from) ? 7 : 3))); });
	var input = byId('bulk_input'), current = input.value.replace(/\s+$/, ''), fields = values, delimiter = '\t';
	if (current) {
		buildImportModel();
		var c1 = Number(byId('import_col1').value), c2 = Number(byId('import_col2').value);
		if (bulkHeaders) delimiter = bulkDelimiter;
		if (bulkHeaders && c1 !== c2) {
			fields = bulkHeaders.map(function () { return delimiter === ' ' ? '""' : ''; });
			fields[c1] = values[0];
			fields[c2] = values[1];
		}
	}
	input.value = (current ? current + '\n' : '') + fields.join(delimiter);
	bulkTypingLine = 0;
	bulkRefresh(false);
	input.scrollTop = input.scrollHeight;
	show_toast('Added to the list, on line ' + bulkLinesShown.toLocaleString('en') + '.');
}

/* ── Converting ────────────────────────────────────────────────────────── */

/* What is converted, as it is chosen now. */
function conversion() {
	return { from: byId('bulk_from').value, to: byId('bulk_to').value, headers: bulkHeaders,
		columns: ['import_col1', 'import_col2', 'import_id'].map(function (id) { return byId(id).value; }) };
}

/* The worker loads the page's own copies of the three files, ?v= and all,
   so it never runs another version of them than the page. */
function bulkWorkerSource() {
	var urls = ['gausskruger.js', 'sweref99-zones.js', 'proj-grids.js'].map(function (name) {
		var tag = document.querySelector('script[src*="proj/js/' + name + '"]');
		if (!tag) throw new Error(name + ' is not on the page');
		return JSON.stringify(new URL(tag.getAttribute('src'), location.href).href);
	});
	return 'importScripts(' + urls.join(', ') + ');\n';
}

function bulkConvert() {
	bulkTypingLine = 0;
	buildImportModel();
	if (!bulkRows.length) {
		show_toast('There are no rows in the list yet.', true);
		return;
	}
	cancelBulkJob(false);
	var job = bulkJob, rows = bulkRows, of = conversion();
	byId('bulk_progress_row').hidden = false;
	byId('bulk_progress').value = 0;
	byId('bulk_progress_text').textContent = 'Preparing ' + rows.length.toLocaleString('en') + ' rows\u2026';
	function done(results) { finishConversion(results, of, true); }
	try {
		bulkWorkerUrl = URL.createObjectURL(new Blob([bulkWorkerSource()], { type: 'text/javascript' }));
		bulkWorker = new Worker(bulkWorkerUrl);
		bulkWorker.onmessage = function (e) {
			if (e.data.job !== bulkJob) return;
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
			convertMainThread(job, rows, of.from, of.to, done);
		};
		bulkWorker.postMessage({ job: job, rows: rows, from: of.from, to: of.to });
	} catch (error) {
		reportFailure('bulkConvert.workerSource', error);
		stopBulkWorker();
		convertMainThread(job, rows, of.from, of.to, done);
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
	byId('bulk_progress_text').textContent = done.toLocaleString('en') + ' of ' + total.toLocaleString('en');
}

/* A worker stopped as it starts can still send an error, which is none: it is
   neither told nor taken for the next worker's. */
function stopBulkWorker() {
	if (bulkWorker) {
		bulkWorker.onmessage = null;
		bulkWorker.onerror = function (error) { error.preventDefault(); };
		bulkWorker.terminate();
	}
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

function finishConversion(results, of, fit) {
	byId('bulk_progress_row').hidden = true;
	bulkResults = results;
	bulkResultsOf = of;
	showResults(fit);
}

/* ── What the list became ──────────────────────────────────────────────── */

/* What the results are written in, and how, as proj-files.js takes it. */
function writingChoices() {
	return { to: bulkResultsOf.to, opt: {
		separator: DELIMITERS[byId('bulk_separator').value],
		comma: byId('bulk_decimal').value === 'comma',
		geo: Number(byId('bulk_geo_precision').value),
		grid: Number(byId('bulk_grid_precision').value)
	} };
}

/* The decimals' list that goes with what is converted to. */
function showWritingChoices() {
	var geographic = is_geographic(byId('bulk_to').value);
	byId('bulk_geo_option').hidden = !geographic;
	byId('bulk_grid_option').hidden = geographic;
}

/* A decimal comma between commas could not be read again: the choice just
   made stands, and the other gives way. */
function bulkWritingChanged(event, control) {
	var separator = byId('bulk_separator'), decimal = byId('bulk_decimal');
	if (separator.value === 'comma' && decimal.value === 'comma') {
		if (control === separator) decimal.value = 'point';
		else separator.value = 'semicolon';
	}
	if (bulkResults.length) showResults(false);
}

/* A row's own pair, as it was given. */
function givenPair(r) {
	return bulkResultsOf.columns.slice(0, 2).map(function (column) { return (r.fields[Number(column)] || '').trim(); });
}

/* The conversion's results, written as the choices for that say: the text,
   the table and the pins, a row called by its line in the list in all of
   them. */
function showResults(fit) {
	var writing = writingChoices(), lines = [], pins = [], converted = 0;
	bulkResults.forEach(function (r) {
		if (r.status === 'error') {
			lines.push('ERROR line ' + r.sourceLine + ': ' + r.error);
			return;
		}
		var pair = converted_texts(r, writing);
		lines.push(pair.join(writing.opt.separator));
		converted++;
		if (pins.length < BULK_PIN_LIMIT) {
			pins.push({ index: r.index, number: r.sourceLine, name: r.id, lat: r.lat, lon: r.lon, outside: r.outside,
				input: givenPair(r).join(', '), output: pair.join(', ') });
		}
	});
	byId('bulk_output').textContent = lines.join('\n');
	byId('bulk_gutter').textContent = bulkResults.map(function (r) { return r.sourceLine; }).join('\n');
	renderResultsTable();
	show_bulk_pins(pins, fit);
	var n = bulkResults.length, errors = n - converted;
	byId('bulk_status').textContent = converted.toLocaleString('en') + ' of ' + n.toLocaleString('en') + (n === 1 ? ' row' : ' rows') + ' converted' +
		(errors ? ', ' + errors.toLocaleString('en') + (errors === 1 ? ' error' : ' errors') : '') +
		(converted > pins.length ? '; the map shows the first ' + pins.length.toLocaleString('en') : '') + '.';
}

function bulkClearResults() {
	cancelBulkJob(false);
	bulkResults = [];
	bulkResultsOf = null;
	byId('results_panel').hidden = true;
	byId('bulk_output').textContent = '';
	byId('bulk_gutter').textContent = '';
	byId('bulk_status').textContent = '';
	clear_bulk_pins();
}

function filteredResults() {
	var filter = byId('result_filter').value, q = byId('result_search').value.trim().toLowerCase();
	return bulkResults.filter(function (r) {
		return (filter === 'all' || r.status === filter) && (!q || r.fields.join('\t').toLowerCase().includes(q));
	});
}

/* The rows as a table: the line and the name, the pair as given and as
   converted under the names of their grids, what became of the row, and a
   button that goes to it on the map. */
function renderResultsTable() {
	var rows = filteredResults(), table = byId('results_table'), of = bulkResultsOf, writing = writingChoices();
	var named = of.columns[2] !== '';
	byId('results_panel').hidden = false;
	clearTable(table);
	var top = table.createTHead().insertRow(), under = table.tHead.insertRow();
	function heading(row, text, columns, height) {
		var cell = document.createElement('th');
		cell.textContent = text;
		cell.colSpan = columns;
		cell.rowSpan = height;
		cell.scope = columns > 1 ? 'colgroup' : 'col';
		row.appendChild(cell);
	}
	heading(top, 'Line', 1, 2);
	if (named) heading(top, 'Name', 1, 2);
	[of.from, of.to].forEach(function (projection) {
		heading(top, grid_name(projection), 2, 1);
		axis_names(projection).forEach(function (name) { heading(under, name, 1, 1); });
	});
	heading(top, 'Status', 1, 2);
	heading(top, 'Map', 1, 2);
	var body = table.createTBody();
	rows.slice(0, RESULTS_SHOWN).forEach(function (r) {
		var row = body.insertRow(), failed = r.status === 'error';
		row.dataset.status = r.status;
		row.dataset.index = r.index;
		[r.sourceLine].concat(named ? r.id : [], givenPair(r), failed ? ['', ''] : converted_texts(r, writing),
			r.status === 'valid' ? 'Valid' : result_note(r)
		).forEach(function (value) { row.insertCell().textContent = value; });
		var cell = row.insertCell();
		if (failed) return;
		var button = document.createElement('button');
		button.type = 'button';
		button.className = 'table-action';
		button.textContent = 'Show';
		button.setAttribute('aria-label', 'Show line ' + r.sourceLine + ' on the map');
		button.dataset.onClick = 'bulkShowResult';
		cell.appendChild(button);
	});
	if (rows.length > RESULTS_SHOWN || !rows.length) {
		var note = body.insertRow().insertCell();
		note.colSpan = named ? 8 : 7;
		note.textContent = rows.length ? 'The first ' + RESULTS_SHOWN.toLocaleString('en') + ' of ' + rows.length.toLocaleString('en') + ' rows. A file has them all.'
			: 'No row is like that.';
	}
}

/* A row of the results taken for the page's position, and marked in the
   table. */
function markResult(index) {
	var table = byId('results_table'), row = table.querySelector('tr[data-index="' + index + '"]');
	table.querySelectorAll('tr.selected').forEach(function (other) { other.classList.remove('selected'); });
	if (row) row.classList.add('selected');
	return row;
}

/* A pin pressed: its row is brought into view in the table, which scrolls by
   itself, and the page stays where it is. */
function bulkPinPressed(index) {
	var r = bulkResults[index], row = markResult(index), box = byId('results_scroll');
	set_lat_long(r.lat, r.lon);
	if (row) box.scrollTop = row.offsetTop - (box.clientHeight - row.offsetHeight) / 2;
}

/* Show, in the table: the map goes to the row, and the page to the map. */
function bulkShowResult(event, button) {
	var row = button.closest('tr'), r = bulkResults[Number(row.dataset.index)];
	markResult(r.index);
	go_to(r.lat, r.lon, Math.max(map_zoom() || 0, 14));
	byId('coord-map').scrollIntoView({ block: 'nearest' });
	if (!map) show_toast('There is no map to show line ' + r.sourceLine + ' on.', true);
}

/* ── Copied, and saved as a file ───────────────────────────────────────── */

async function bulkCopyResult() {
	bulkCatchUp();
	var output = byId('bulk_output').textContent, n = bulkResults.length;
	if (!output.trim()) {
		show_toast('There is nothing converted to copy.', true);
		return;
	}
	try {
		await navigator.clipboard.writeText(output);
		show_toast('Copied ' + n.toLocaleString('en') + (n === 1 ? ' row.' : ' rows.'));
	} catch (err) {
		var range = document.createRange();
		range.selectNodeContents(byId('bulk_output'));
		var selection = window.getSelection();
		selection.removeAllRanges();
		selection.addRange(range);
		show_toast('The browser did not let the page copy. The result is selected: press Ctrl+C or Command+C.', true);
	}
}

function bulkLeaveOutErrors(event, item) {
	item.setAttribute('aria-checked', String(item.getAttribute('aria-checked') !== 'true'));
}

function download_file(blob, name) {
	var link = document.createElement('a');
	link.href = URL.createObjectURL(blob);
	link.download = name;
	link.click();
	setTimeout(function () { URL.revokeObjectURL(link.href); }, 10000);
}

/* Save as: the results as one of LIST_KINDS, with or without the rows that
   have errors. The kinds for maps have no place for those. */
async function bulkSaveAs(event, item) {
	bulkCatchUp();
	var kind = item.dataset.kind, on_map = ['geojson', 'kml', 'gpx'].indexOf(kind) >= 0;
	var rows = on_map || byId('bulk_leave_out').getAttribute('aria-checked') === 'true' ? placed(bulkResults) : bulkResults;
	if (!rows.length) {
		show_toast(bulkResults.length ? 'No row could be converted, so there is nothing to save.' : 'There is nothing converted to save.', true);
		return;
	}
	try {
		var file = await list_file(kind, rows, Object.assign(writingChoices(), { from: bulkResultsOf.from,
			headers: bulkResultsOf.headers, name: bulkFile.name.replace(/\.[^.]*$/, '') }));
		download_file(file.blob, file.name);
	} catch (err) {
		reportFailure('proj:saveAs', err);
		show_toast('The file could not be made. ' + err.message, true);
	}
}

/* ── Start ─────────────────────────────────────────────────────────────── */

function initBulk() {
	var input = byId('bulk_input'), numbers = byId('bulk_lines');
	input.addEventListener('scroll', function () { numbers.scrollTop = input.scrollTop; });
	initBulkDrop();
	showWritingChoices();
	/* A list the browser kept over a reload is read like any other. */
	bulkRefresh(false);
}

/* ── Self-tests ────────────────────────────────────────────────────────── */

function runSelfTests() {
	var tests = [];
	function test(name, fn) {
		try { fn(); tests.push([name, true]); } catch (e) { tests.push([name, false, e.message]); }
	}
	function near(a, b, t) { if (!(Math.abs(a - b) <= t)) throw Error(a + ' differs from ' + b); }
	function same(a, b) { if (a !== b) throw Error('got ' + a + ', not ' + b); }
	test('A field in quotes', function () { same(csvParseLine('"A,1";2;3', ';').join('|'), 'A,1|2|3'); });
	test('Columns between spaces', function () {
		same(csvParseLine('  "A B"  59.3\t18 ', ' ').join('|'), 'A B|59.3|18');
		same(detectDelimiter('59,3 18,0\n59,4 18,1'), ' ');
	});
	test('A pair in degrees, minutes and seconds', function () {
		var r = read_position('N 59\u00b0 19\' 45.56" E 18\u00b0 4\' 6.89"', null);
		near(r.lat, 59.329323, 1e-6);
		near(r.lon, 18.068581, 1e-6);
	});
	test('Latitude and longitude left as they are', function () {
		var r = to_latlon('wgs84_dd', 59.329323, 18.068581);
		near(r[0], 59.329323, 1e-12);
		near(r[1], 18.068581, 1e-12);
	});
	test('Stockholm in SWEREF 99 TM (EPSG:3006)', function () {
		var r = to_grid('sweref_99_tm', 59.329323, 18.068581);
		near(r[0], 6580745.518, 0.02);
		near(r[1], 674570.668, 0.02);
	});
	test('To SWEREF 99 TM and back', function () {
		var g = to_grid('sweref_99_tm', 59.329323, 18.068581), ll = to_latlon('sweref_99_tm', g[0], g[1]);
		near(ll[0], 59.329323, 1e-7);
		near(ll[1], 18.068581, 1e-7);
	});
	test('To RT 90 and back', function () {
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
