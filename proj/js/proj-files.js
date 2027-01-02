/* ==========================================================================
   A LIST AS A FILE  (proj.html)

   Files read into the list, and the converted list written as files. What is
   read becomes text for the list's box, so that it can be seen and changed
   before and after it is converted: the lines of a text file as they are, and
   the rows of a workbook or the points of a GPX, KML or GeoJSON file as rows
   with tabs between their fields.

     read_list_file(file)              { text, from, note }, or an error whose
                                       message says what is wrong
     format_coordinate(value, ...)     a converted coordinate as it is written
     list_file(kind, results, about)   the converted list as { blob, name }

   Excel's files are read and written by SheetJS, which is fetched the first
   time one is needed. Nothing here touches the page but for that.
   ========================================================================== */

var LIST_FILE_LIMIT = 5 * 1024 * 1024;
var SHEETJS_SOURCE = './vendors/js/xlsx-0.20.3.full.min.js?v=20261009';
var OPENS = 'It opens text such as CSV, Excel, GPX, KML and GeoJSON.';

/* ── Reading ───────────────────────────────────────────────────────────── */

/* A text file's text: UTF-8, or UTF-16 where the file starts with its mark;
   and what is not UTF-8 is Windows-1252, which Excel writes its CSV in. */
function decode_text(bytes) {
	if (bytes[0] === 0xFF && bytes[1] === 0xFE) return new TextDecoder('utf-16le').decode(bytes);
	if (bytes[0] === 0xFE && bytes[1] === 0xFF) return new TextDecoder('utf-16be').decode(bytes);
	try {
		return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
	} catch (err) {
		return new TextDecoder('windows-1252').decode(bytes);
	}
}

/* Rows of values as the list's text. A line break inside a value is a space
   there, and one that starts with a quote or with the # of a comment is put
   in quotes. */
function list_text(rows) {
	return rows.map(function (row) {
		return row.map(function (value) {
			var text = value == null ? '' : String(value).replace(/[\t\r\n]+/g, ' ');
			return /^["#]/.test(text) ? '"' + text.replace(/"/g, '""') + '"' : text;
		}).join('\t');
	}).join('\n') + '\n';
}

/* The four bytes that a ZIP archive starts with, which a workbook is, an empty
   archive, and a workbook from before 2007. All four: a text may well start
   with PK, as one with the heading PKT does. */
var WORKBOOK_STARTS = [[0x50, 0x4B, 0x03, 0x04], [0x50, 0x4B, 0x05, 0x06], [0xD0, 0xCF, 0x11, 0xE0]];

/* What a file is shows in its first bytes and characters rather than in its
   name. from is the grid its coordinates are in, for a file that says so. */
async function read_list_file(file) {
	var bytes = new Uint8Array(await file.arrayBuffer());
	if (/\.kmz$/i.test(file.name)) throw new Error('A KMZ file is a packed KML file. Unpack it, and open the KML in it.');
	if (WORKBOOK_STARTS.some(function (start) { return start.every(function (byte, i) { return bytes[i] === byte; }); })) {
		return workbook_list(await load_sheetjs(), bytes);
	}
	var text = decode_text(bytes);
	if (text.slice(0, 1000).indexOf('\0') >= 0) throw new Error('This page cannot read it. ' + OPENS);
	if (/^\s*</.test(text)) return xml_list(text);
	if (/^\s*\{/.test(text)) return geojson_list(text);
	return { text: text, from: null, note: '' };
}

function load_sheetjs() {
	if (typeof XLSX !== 'undefined') return Promise.resolve(XLSX);
	return new Promise(function (resolve, reject) {
		var script = document.createElement('script');
		script.src = SHEETJS_SOURCE;
		function failed() {
			script.remove();
			reject(new Error('The part of the page that reads and writes Excel files could not be loaded.'));
		}
		/* A file that comes empty or cut off is loaded too, and gives nothing. */
		script.onload = function () {
			if (typeof XLSX === 'undefined') failed();
			else resolve(XLSX);
		};
		script.onerror = failed;
		document.head.appendChild(script);
	});
}

/* A cell as text, a number with all its digits and a date as it is shown. */
function cell_text(cell) {
	if (!cell || cell.v == null) return '';
	if (cell.t === 'd') return cell.w || cell.v.toISOString().slice(0, 10);
	if (cell.t === 'e') return cell.w || '';
	return String(cell.v);
}

/* The first sheet with two columns or more. A row keeps its number, blank
   ones too, so that a line of the list is the row of the sheet; a row above
   the table with one filled cell is its title, a comment to the list. */
function workbook_list(xlsx, bytes) {
	var book;
	try {
		/* A date in the workbook's own short form, which Excel shows as the
		   country has it, is written year first. */
		book = xlsx.read(bytes, { type: 'array', dense: true, cellDates: true, dateNF: 'yyyy-mm-dd' });
	} catch (err) {
		throw new Error('This page cannot read it. ' + OPENS);
	}
	for (var s = 0; s < book.SheetNames.length; s++) {
		var rows = ((book.Sheets[book.SheetNames[s]] || {})['!data'] || []);
		rows = Array.from(rows, function (row) { return Array.from(row || [], cell_text); });
		var filled = rows.map(function (row) { return row.filter(function (text) { return text.trim() !== ''; }).length; });
		var top = filled.findIndex(function (n) { return n > 1; });
		if (top < 0) continue;
		var left = rows.slice(top).reduce(function (least, row) {
			var first = row.findIndex(function (text) { return text.trim() !== ''; });
			return first < 0 ? least : Math.min(least, first);
		}, Infinity);
		var lines = rows.map(function (row, i) {
			if (!filled[i]) return [''];
			return i < top ? ['# ' + row.join(' ').trim()] : row.slice(left);
		});
		/* The comments as they are: list_text() would quote their #. */
		return { from: null, text: lines.map(function (row, i) {
			return i < top ? row[0] + '\n' : list_text([row]);
		}).join(''), note: book.SheetNames.length > 1 ? 'Its sheet \u201c' + book.SheetNames[s] + '\u201d is in the list.' : '' };
	}
	throw new Error('No sheet in it has two columns.');
}

/* GPX: its waypoints, or else its routes' or tracks' points. KML: its
   placemarks' points, or else the corners of their lines and areas. */
function xml_list(text) {
	var doc = new DOMParser().parseFromString(text, 'application/xml');
	if (doc.getElementsByTagName('parsererror').length) throw new Error('Its XML is broken.');
	function all(parent, name) { return Array.from(parent.getElementsByTagNameNS('*', name)); }
	function name_of(element) {
		var name = Array.from(element.children).filter(function (child) { return child.localName === 'name'; })[0];
		return name ? name.textContent.trim() : '';
	}
	var root = doc.documentElement.localName.toLowerCase(), rows = [];
	if (root === 'gpx') {
		['wpt', 'rtept', 'trkpt'].forEach(function (tag) {
			if (rows.length) return;
			rows = all(doc, tag).map(function (point, i) {
				return [name_of(point) || String(i + 1), point.getAttribute('lat'), point.getAttribute('lon')];
			});
		});
	} else if (root === 'kml') {
		var corners = [];
		all(doc, 'Placemark').forEach(function (mark, i) {
			var name = name_of(mark) || String(i + 1);
			all(mark, 'coordinates').forEach(function (coordinates) {
				/* A place has no spaces in it, but some write them. One of no
				   coordinates, as of a placemark never placed, is none. */
				var places = coordinates.textContent.trim().replace(/\s*,\s*/g, ',').split(/\s+/).filter(Boolean).map(function (place) { return place.split(','); });
				if (!places.length) return;
				if (coordinates.parentNode.localName === 'Point') rows.push([name, places[0][1], places[0][0]]);
				else places.forEach(function (place, n) { corners.push([name + ' ' + (n + 1), place[1], place[0]]); });
			});
		});
		if (!rows.length) rows = corners;
	} else {
		throw new Error('It is XML, but neither GPX nor KML. ' + OPENS);
	}
	if (!rows.length) throw new Error('There are no points in it.');
	return { from: 'wgs84_dd', note: '', text: list_text([['name', 'latitude', 'longitude']].concat(rows)) };
}

/* GeoJSON: its points, or else the corners of its lines and areas, each with
   its feature's properties. Longitude and latitude, unless the file names one
   of the grids here, as QGIS and others write it. */
function geojson_list(text) {
	var data;
	try {
		data = JSON.parse(text);
	} catch (err) {
		throw new Error('Its JSON is broken.');
	}
	var features = Array.isArray(data.features) ? data.features : data.type === 'Feature' ? [data] : data.type ? [{ geometry: data }] : [];
	var named = data.crs && data.crs.properties && String(data.crs.properties.name || '');
	var code = named && /EPSG:(?:[\d.]*:)?(\d+)$/i.exec(named), from = 'wgs84_dd';
	if (code && ['4326', '4258', '4619'].indexOf(code[1]) < 0) {
		from = grid_of_epsg(Number(code[1]));
		if (!from) throw new Error('Its coordinates are in EPSG:' + code[1] + ', which is not one of the grids here.');
	}
	function places(geometry) {
		if (!geometry) return [];
		if (geometry.geometries) return geometry.geometries.reduce(function (all, g) { return all.concat(places(g)); }, []);
		var found = [], is_point = /Point$/.test(geometry.type);
		(function walk(c) {
			if (!Array.isArray(c)) return;
			if (typeof c[0] === 'number') found.push({ x: c[0], y: c[1], is_point: is_point });
			else c.forEach(walk);
		})(geometry.coordinates);
		return found;
	}
	var points = [], keys = [];
	features.forEach(function (feature) {
		var properties = (feature && feature.properties) || {};
		places(feature && feature.geometry).forEach(function (place) {
			points.push({ place: place, properties: properties });
		});
		Object.keys(properties).forEach(function (key) {
			if (keys.length < 50 && keys.indexOf(key) < 0) keys.push(key);
		});
	});
	if (points.some(function (p) { return p.place.is_point; })) points = points.filter(function (p) { return p.place.is_point; });
	if (!points.length) throw new Error('There are no points in it.');
	/* The coordinates first, so that they are found before a property that is
	   called lat or N. */
	return { from: from, note: '', text: list_text([axis_names(from).concat(keys)].concat(points.map(function (p) {
		return [p.place.y, p.place.x].concat(keys.map(function (key) {
			var value = p.properties[key];
			return value !== null && typeof value === 'object' ? JSON.stringify(value) : value;
		}));
	}))) };
}

/* ── Writing ───────────────────────────────────────────────────────────── */

/* A converted coordinate as the options have it: metres to opt.grid decimals,
   degrees to opt.geo, and minutes and seconds to as fine a place as that
   many; with a decimal comma if opt.comma. which is 0 for the first of the
   pair and 1 for the second. */
function format_coordinate(value, to, which, opt) {
	var format = GEOGRAPHIC_FORMATS[to], text;
	if (format) text = format_angle(value, which ? 'long' : 'lat', format, Math.max(0, opt.geo - { dd: 0, dm: 2, dms: 4 }[format]));
	else text = value.toFixed(opt.grid);
	return opt.comma ? text.replace('.', ',') : text;
}

/* What the converted columns are called: N (SWEREF 99 TM), Latitude. */
function output_names(to) {
	return axis_names(to).map(function (name) { return is_geographic(to) ? name : name + ' (' + grid_name(to) + ')'; });
}

/* Quoted only when it has to be. Text that a spreadsheet would take for a
   formula gets the apostrophe that keeps it text (as kvotCsvCell in
   kvot-safe.js has it); a number with a sign is a number. */
function csv_cell(value, separator) {
	var text = String(value == null ? '' : value);
	if (/^[=+@\t\r\n-]/.test(text) && !Number.isFinite(read_number(text))) text = "'" + text;
	return /["\r\n]/.test(text) || text.indexOf(separator) >= 0 ? '"' + text.replace(/"/g, '""') + '"' : text;
}

/* The results that have a place on the map. */
function placed(results) {
	return results.filter(function (r) { return r.status !== 'error'; });
}

function point_name(r) {
	return String(r.id || '').trim() || String(r.sourceLine);
}

/* A place's coordinates to 0.0000001 degrees, a centimetre. */
function round_degrees(value) {
	return Number(value.toFixed(7));
}

/* Text for XML: its five marks written out, and the control characters XML
   has no place for left out. */
function xml_text(value) {
	return kvotEscapeHtml(String(value).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, ''));
}

/* The converted pair as it is written, and as what tells numbers from text
   has it: numbers, but for degrees with minutes. */
function converted_texts(r, about) {
	return [r.output1, r.output2].map(function (value, i) { return format_coordinate(value, about.to, i, about.opt); });
}

function converted_values(r, about) {
	var format = GEOGRAPHIC_FORMATS[about.to];
	if (format && format !== 'dd') return converted_texts(r, about);
	return [r.output1, r.output2].map(function (value) { return Number(value.toFixed(format ? about.opt.geo : about.opt.grid)); });
}

/* A field of the list as a value: a number where it is one, but text such as
   007 and a number of more digits than a cell of a workbook holds stay
   text. */
function field_value(text) {
	text = String(text == null ? '' : text);
	var plain = /^-?(?:0|[1-9]\d*)(?:[.,]\d+)?$/.test(text.trim()) && text.replace(/\D/g, '').length <= 15;
	return plain ? read_number(text) : text;
}

/* Names told apart, for what has one value to a name: N, E, N (2), E (2). */
function names_apart(names) {
	var taken = new Set();
	return names.map(function (name) {
		var own = name;
		for (var n = 2; taken.has(own); n++) own = name + ' (' + n + ')';
		taken.add(own);
		return own;
	});
}

/*
  The converted list as text, one function for each kind. about says what it
  is: { to, from, headers, opt }, headers being the names of the list's own
  columns. CSV and Excel have the list's columns, the converted pair, what
  became of the row and a note on it; the three map formats have a point for
  each row that has a place, in latitude and longitude as those formats want,
  with the rest as what is known about it.
*/
var STATUS_HEADERS = ['Status', 'Note'];

function result_note(r) {
	return r.error || (r.outside ? 'Outside ' + r.outsideOf : '');
}

/* A tab chosen for what is pasted into a spreadsheet is a semicolon in the
   file: Excel splits a .csv at the country's own list separator, in Sweden a
   semicolon, and leaves one with tabs in a single column. */
function list_as_csv(results, about) {
	var sep = about.opt.separator === '\t' ? ';' : about.opt.separator;
	var lines = [about.headers.concat(output_names(about.to), STATUS_HEADERS)];
	results.forEach(function (r) {
		var own = about.headers.map(function (_, i) { return r.fields[i]; });
		lines.push(own.concat(r.status === 'error' ? ['', ''] : converted_texts(r, about), [r.status, result_note(r)]));
	});
	return '\uFEFF' + lines.map(function (line) {
		return line.map(function (value) { return csv_cell(value, sep); }).join(sep);
	}).join('\r\n') + '\r\n';
}

function list_as_geojson(results, about) {
	var names = names_apart(about.headers.concat(output_names(about.to)));
	return JSON.stringify({ type: 'FeatureCollection', features: placed(results).map(function (r) {
		var values = about.headers.map(function (_, i) { return field_value(r.fields[i]); }).concat(converted_values(r, about));
		var properties = Object.fromEntries([['name', point_name(r)]].concat(names.map(function (name, i) { return [name, values[i]]; })));
		return { type: 'Feature', properties: properties,
			geometry: { type: 'Point', coordinates: [round_degrees(r.lon), round_degrees(r.lat)] } };
	}) }, null, '\t') + '\n';
}

function list_as_kml(results, about) {
	var names = about.headers.concat(output_names(about.to));
	return '<?xml version="1.0" encoding="UTF-8"?>\n<kml xmlns="http://www.opengis.net/kml/2.2">\n<Document>\n' +
		placed(results).map(function (r) {
			var values = about.headers.map(function (_, i) { return r.fields[i] == null ? '' : r.fields[i]; }).concat(converted_texts(r, about));
			return '<Placemark>\n\t<name>' + xml_text(point_name(r)) + '</name>\n\t<ExtendedData>\n' +
				names.map(function (name, i) {
					return '\t\t<Data name="' + xml_text(name) + '"><value>' + xml_text(values[i]) + '</value></Data>\n';
				}).join('') +
				'\t</ExtendedData>\n\t<Point><coordinates>' + round_degrees(r.lon) + ',' + round_degrees(r.lat) +
				'</coordinates></Point>\n</Placemark>\n';
		}).join('') + '</Document>\n</kml>\n';
}

function list_as_gpx(results, about) {
	return '<?xml version="1.0" encoding="UTF-8"?>\n' +
		'<gpx version="1.1" creator="https://kvotab.se/proj.html" xmlns="http://www.topografix.com/GPX/1/1">\n' +
		placed(results).map(function (r) {
			var pair = converted_texts(r, about).map(function (text, i) { return axis_names(about.to)[i] + ' ' + text; }).join(' ');
			return '<wpt lat="' + round_degrees(r.lat) + '" lon="' + round_degrees(r.lon) + '">\n\t<name>' + xml_text(point_name(r)) +
				'</name>\n\t<desc>' + xml_text(grid_name(about.to) + ': ' + pair) + '</desc>\n</wpt>\n';
		}).join('') + '</gpx>\n';
}

/* A workbook with the list in one sheet, its converted numbers shown with the
   decimals asked for, and in another what it is and where it is from. */
function list_as_xlsx(xlsx, results, about) {
	var to = about.to, decimals = is_geographic(to) ? about.opt.geo : about.opt.grid;
	function converted_cell(value) {
		return typeof value === 'number' ? { t: 'n', v: value, z: decimals ? '0.' + '0'.repeat(decimals) : '0' } : value;
	}
	var rows = [about.headers.concat(output_names(to), STATUS_HEADERS)];
	results.forEach(function (r) {
		rows.push(about.headers.map(function (_, i) { return field_value(r.fields[i]); })
			.concat(r.status === 'error' ? ['', ''] : converted_values(r, about).map(converted_cell), [r.status, result_note(r)]));
	});
	var sheet = xlsx.utils.aoa_to_sheet(rows);
	sheet['!cols'] = rows[0].map(function (_, i) {
		return { wch: rows.slice(0, 200).reduce(function (width, row) {
			var value = row[i] && row[i].z !== undefined ? row[i].v.toFixed(decimals) : row[i];
			return Math.min(40, Math.max(width, String(value == null ? '' : value).length + 2));
		}, 8) };
	});
	sheet['!autofilter'] = { ref: xlsx.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: rows.length - 1, c: rows[0].length - 1 } }) };
	function grid(projection) {
		return is_geographic(projection) ? 'latitude and longitude, WGS 84 / SWEREF 99'
			: grid_name(projection) + ' (EPSG:' + grid_params(projection).epsg + ')';
	}
	var note = xlsx.utils.aoa_to_sheet([
		['Converted by', 'https://kvotab.se/proj.html'],
		['Date', new Date().toISOString().slice(0, 10)],
		['From', grid(about.from)], ['To', grid(to)],
		['Rows', results.length], ['Converted', placed(results).length]
	]);
	note['!cols'] = [{ wch: 14 }, { wch: 48 }];
	var book = xlsx.utils.book_new();
	xlsx.utils.book_append_sheet(book, sheet, 'Points');
	xlsx.utils.book_append_sheet(book, note, 'About');
	return xlsx.write(book, { type: 'array', bookType: 'xlsx', compression: true });
}

var LIST_KINDS = {
	csv: { type: 'text/csv;charset=utf-8', write: list_as_csv },
	xlsx: { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' },
	geojson: { type: 'application/geo+json', write: list_as_geojson },
	kml: { type: 'application/vnd.google-earth.kml+xml', write: list_as_kml },
	gpx: { type: 'application/gpx+xml', write: list_as_gpx }
};

/* The converted list as a file, named after the one it came from, if it came
   from one (about.name), and the grid it is converted to. */
async function list_file(kind, results, about) {
	var content = kind === 'xlsx' ? list_as_xlsx(await load_sheetjs(), results, about) : LIST_KINDS[kind].write(results, about);
	var grid = is_geographic(about.to) ? 'latitude longitude' : grid_name(about.to);
	return { blob: new Blob([content], { type: LIST_KINDS[kind].type }),
		name: (about.name || 'points') + ' ' + grid + '.' + kind };
}
