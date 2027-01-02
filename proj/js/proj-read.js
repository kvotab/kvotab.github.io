/* ==========================================================================
   READING COORDINATES  (proj.html)

   Text to numbers: one coordinate, a whole position, or a list of them, as
   people type them and other programs write them. The page's fields, the box
   at the top and the list all read with what is here. No DOM, so that
   test-read.js runs it in Node; the angles' patterns are in lat_lon_conv.js,
   the grids in proj-grids.js.

     read_number(text)            a number as typed, NaN for none
     read_angle(text, axis)       degrees from any of the three notations, or null
     read_position(text, chosen)  a position from a pair, a link or a shape
     looks_like_a_list(text)      whether several lines are likely one
     split_list(text, ...)        a list's rows of fields, and its headers
     choose_columns(...)          which of them hold the coordinates and a name
   ========================================================================== */

/* ── One number, one angle ─────────────────────────────────────────────── */

/* A number as typed, pasted or read from a list: a decimal comma reads as a
   point, and a space between groups of three digits, as in 6 580 822, is
   left out. NaN for text that is not a number - a space anywhere else makes
   it none - and for an empty or missing cell (not 0). */
function read_number(text) {
	var t = String(text == null ? '' : text).trim().replace(/^\u2212/, '-');
	if (/\s/.test(t)) {
		if (!/^[+-]?\d{1,3}(\s\d{3})+([.,]\d*)?$/.test(t)) return NaN;
		t = t.replace(/\s/g, '');
	}
	t = t.replace(',', '.');
	return t === '' ? NaN : Number(t);
}

/* An angle in degrees, in degrees and minutes or with seconds too, whichever
   it is, or null. Figures that run together, 5919 or 59 1945, could be parted
   in more ways than one and are none; nor are 60 minutes six and none. */
function read_angle(text, axis) {
	var t = plain_marks(text), parts = t.replace(/[.,]\d*/g, '').match(/\d+/g) || [];
	if (parts.some(function (part, i) { return i ? part.length > 2 || Number(part) > 59 : part.length > 3; })) return null;
	var formats = ['dd', 'dm', 'dms'];
	for (var i = 0; i < formats.length; i++) {
		var angle = parse_angle(t, axis, formats[i]);
		if (angle !== null) return angle;
	}
	return null;
}

/* A coordinate of a list: which is 0 for the first of the grid's pair
   (latitude, X or N) and 1 for the second. NaN for text that is none. */
function read_coordinate(text, projection, which) {
	var number = read_number(text);
	if (Number.isFinite(number) || !is_geographic(projection)) return number;
	var angle = read_angle(text, which ? 'long' : 'lat');
	return angle === null ? NaN : angle;
}

function reads_as_coordinate(text) {
	return Number.isFinite(read_number(text)) ||
		read_angle(text, 'lat') !== null || read_angle(text, 'long') !== null;
}

/* ── A position ────────────────────────────────────────────────────────── */

/* The numbers a northing has in Sweden, in every grid; no easting is near. */
function is_northing(value) {
	return value >= 6.0e6 && value <= 7.8e6;
}

function in_sweden(lat, lon) {
	return point_in_zone_bounds({ territory: true }, lat, lon);
}

/* A Swedish postcode, 753 34 or 75334: no coordinates that anyone would write. */
var POSTCODE = /^(?:SE?[-\s])?[1-9]\d{2}\s?\d{2}$/i;

/*
  A position in a text, for the box at the top and for a field a pair is
  pasted into: two angles, a grid's pair, a link to a map, or a point as GIS
  programs write one. chosen is { rt90, sweref99 }, the grids chosen in the
  panels, which decide where a pair could be read in more than one.

  What comes back is one of

    { lat, lon, source: 'angles', swapped }
    { lat, lon, source: 'grid', name, projection, pair: [north, east] }
    { lat, lon, source: 'link' }, or the grid's, with link: true
    { choose: [{ projection, lat, lon }, ...], pair }   several local zones
                                          have a place with these numbers
    { error }                             a link or numbers that hold no
                                          position, and why
    null                                  no position: a name, an address, a
                                          postcode, or nothing
*/
function read_position(text, chosen) {
	var t = String(text == null ? '' : text).trim();
	if (t.length > 5000) return null;
	var link = find_link(t);
	if (link) return read_map_link(link, chosen);
	if (!/\d/.test(t) || POSTCODE.test(t)) return null;
	var shape = read_shape(t, chosen);
	if (shape) return shape;
	if (t.length > 300) return null;
	var named = take_grid_name(plain_marks(t));
	t = bare_text(named.rest);
	var ways = ways_to_split(t);
	for (var i = 0; i < ways.length; i++) {
		var found = read_pair(ways[i], named, chosen);
		if (found) return found;
	}
	/* Words, or nothing beside a grid's name. */
	if (/[a-zåäöéü]{2}/i.test(t) || !/\d/.test(t)) return null;
	return { error: Number.isFinite(read_number(t)) || read_angle(t, 'lat') !== null || read_angle(t, 'long') !== null
		? 'That is one coordinate. A position takes two.'
		: 'These numbers are no position: not a latitude and longitude, nor a pair in a Swedish grid.' };
}

/* A text without the brackets and the quotes around it, those of each half
   too, or a comma after it all. A quote at the end with none at the start is a minute's or a second's
   mark, and stays. */
function bare_text(t) {
	t = t.replace(/(["'])(\s*[,;|\s]\s*)\1/g, '$2').replace(/""/g, '"');
	for (var before = null; before !== t;) {
		before = t;
		t = t.replace(/^[\s({[]+|[\s)}\],;]+$/g, '');
		if (/^["']/.test(t)) t = t.slice(1, t.length > 1 && t[t.length - 1] === t[0] ? -1 : t.length);
	}
	return t;
}

/*
  The ways to cut a text into a first and a second coordinate, the likeliest
  first: at a mark that stands between two things, at a comma with a space
  after it, at a space with a decimal comma on either side of it (59,33 18,07),
  at a comma, at a letter for north or east between figures (N59.3E18.1), and
  at a space. at is the kind of cut.
*/
var ONE_DECIMAL_COMMA = /^[^,]*\d,\d[^,]*$/;

function ways_to_split(t) {
	var ways = [];
	function cut(at, pattern, each_half) {
		var m;
		while ((m = pattern.exec(t))) {
			var keep = m[1] ? m[1].length : 0, a = t.slice(0, m.index + keep), b = t.slice(m.index + m[0].length);
			if (!each_half || (each_half.test(a) && each_half.test(b))) ways.push({ at: at, a: a, b: b });
		}
	}
	cut('mark', /\s*[;|&\t\n\/]\s*/g);
	cut('comma ', /,\s+/g);
	cut('space', /\s+/g, ONE_DECIMAL_COMMA);
	cut('comma', /,(?=\S)/g);
	cut('letter', /([\d°'"]\s*[NS])\s*,?\s*(?=\d)/gi);
	cut('letter', /([\d°'"])\s*,?\s*(?=[EWÖVO]\s*\d)/gi);
	cut('space', /\s+/g);
	return ways.filter(function (way) { return /\d/.test(way.a) && /\d/.test(way.b); });
}

/* The words before a coordinate that say which it is. X and Y say nothing: X
   is north in Swedish grids and east in most programs. */
var NORTH_LABEL = /^(?:latitude|latitud|lat|breddgrad|northing|north|nord|norr|n)(?![a-zåäö])\s*[.:=]*\s*(?=[^\s])/i;
var EAST_LABEL = /^(?:longitude|longitud|long|lng|lon|längdgrad|easting|east|öster|öst|ost|ö|o|e)(?![a-zåäö])\s*[.:=]*\s*(?=[^\s])/i;
var NO_LABEL = /^[xy](?![a-zåäö])\s*[.:=]*\s*/i;

/* Half of a pair: its role ('north', 'east' or null), its text for
   read_angle(), and what it is as a number. */
function read_half(text) {
	var t = text.replace(/^[\s,;:=]+|[\s,;:=]+$/g, ''), role = null, bare;
	if ((bare = t.replace(NORTH_LABEL, '')) !== t) role = 'north';
	else if ((bare = t.replace(EAST_LABEL, '')) !== t) role = 'east';
	else bare = t.replace(NO_LABEL, '');
	if (!role && /^[NS]|[NS]$/i.test(bare)) role = 'north';
	if (!role && /^[EWÖVO]|[EWÖVO]$/i.test(bare)) role = 'east';
	return { role: role, text: bare, number: read_number(bare.replace(/\s*(?:m|n|e|ö|o)\.?$/i, '')) };
}

function count_words(text) {
	return text.trim().split(/\s+/).length;
}

function read_pair(way, named, chosen) {
	var a = read_half(way.a), b = read_half(way.b);
	/* 59,18 and 6580745,518 are as likely one number each, with a decimal
	   comma. */
	if (way.at === 'comma' && /^\d+$/.test(a.text) && /^\d{1,4}$/.test(b.text)) return null;
	var grid = read_grid_pair(a.number, b.number, named, chosen);
	if (grid) return grid;
	/* Degrees, minutes and seconds between spaces: 59 19 45 18 4 7 is halved
	   where both halves have as many parts, or say what they are. */
	if (way.at === 'space' && !(a.role && b.role) && count_words(way.a) !== count_words(way.b)) return null;
	var given = a.role !== 'east' && b.role !== 'north' ? read_angles(a.text, b.text) : null;
	var turned = a.role !== 'north' && b.role !== 'east' ? read_angles(b.text, a.text) : null;
	/* Latitude comes first, unless it is in Sweden the other way round: GeoJSON
	   and many programs put longitude first. */
	var found = given && !(turned && in_sweden(turned[0], turned[1])) ? given : turned;
	return found && { lat: found[0], lon: found[1], source: 'angles',
		swapped: found === turned && !a.role && !b.role };
}

function read_angles(lat, lon) {
	var angles = [read_angle(lat, 'lat'), read_angle(lon, 'long')];
	return angles[0] === null || angles[1] === null ? null : angles;
}

/* ── A pair in a grid ──────────────────────────────────────────────────── */

/* A grid named beside the numbers, by its name or its EPSG code:
   { projection, zone, rest }, rest being the text without it; zone is the
   name and the parameters of a UTM zone, which GPS receivers show and the
   page has no panel for. A name with no zone to it, "SWEREF 99", is only
   taken away. */
function take_grid_name(t) {
	var found = { projection: null, zone: null, rest: t };
	function take(m, projection) {
		found.projection = projection || null;
		found.rest = (t.slice(0, m.index) + ' ' + t.slice(m.index + m[0].length)).replace(/^[\s:,;=]+/, '').trim();
		return found;
	}
	var m = /\(?\bEPSG\s*:*\s*(\d{4})\b\)?/i.exec(t);
	if (m) return take(m, grid_of_epsg(Number(m[1])));
	m = /\(?\bsweref\s*-?99\s+(tm|\d\d[ :.]?\d\d)(?![\d.,])\)?/i.exec(t) || /\(?\bsweref\s*-?99(tm)?\b\)?/i.exec(t);
	if (m) {
		var key = m[1] && 'sweref_99_' + m[1].toLowerCase().replace(/[ :.]/g, '');
		if (!key || sweref99_zones[key]) return take(m, key);
		return take(/\bsweref\s*-?99\b/i.exec(t), null);
	}
	m = /\(?\brt\s*-?90\s+(7[.,]5|5(?:[.,]0)?|2[.,]5|0(?:[.,]0)?)\s*gon\s*(v|w|o|ö|e)?[a-zäö]*(?:\s*0\s*:\s*-\s*15)?\)?/i.exec(t);
	if (m) {
		var gon = { '7': '7.5', '5': '5.0', '2': '2.5', '0': '0.0' }[m[1][0]];
		var zone = 'rt90_' + gon + '_gon_' + (/^[oöe]/i.test(m[2] || '') ? 'o' : 'v');
		return take(m, rt90_zones[zone] ? zone : null);
	}
	if ((m = /\(?\brt\s*-?90\b\)?/i.exec(t) || /\(?\bwgs\s*-?84\b\)?/i.exec(t))) return take(m, null);
	m = /^utm\s*(?:zone?\s*)?(3[2-5])\s*[uvwn]?\s+(?=(?:[nex]\s*[:=]?\s*)?\d{6})/i.exec(t) ||
		/^(3[2-5])\s?[uvw]\s+(?=(?:[nex]\s*[:=]?\s*)?\d{6})/i.exec(t);
	if (m) {
		take(m, null);
		found.zone = { name: 'UTM zone ' + m[1], axis: GRS80_AXIS, flattening: GRS80_FLATTENING, central_meridian: 6 * Number(m[1]) - 183,
			scale: 0.9996, false_northing: 0, false_easting: 500000 };
	}
	return found;
}

function grid_of_epsg(code) {
	return [rt90_zones, sweref99_zones].reduce(function (found, zones) {
		return found || Object.keys(zones).filter(function (key) { return zones[key].epsg === code; })[0] || null;
	}, null);
}

/*
  Two numbers in a grid, in either order: the northing is the one with a
  northing's size. RT 90 counts its eastings from 1 500 000, SWEREF 99 from
  under 500 000, so the easting says which of the two it is; which zone, it
  says only by where the place then is. So the zone is, in this order: the one
  named in the text; the one chosen in the panel, if the place is in it; the
  national grid, if the place is in Sweden; the local zone the place is in,
  or a choice between them if there are several; and the national grid, for a
  place abroad.
*/
function read_grid_pair(p, q, named, chosen) {
	if (!Number.isFinite(p) || !Number.isFinite(q) || is_northing(p) === is_northing(q)) return null;
	var n = is_northing(p) ? p : q, e = is_northing(p) ? q : p;
	function reading(projection, ll) {
		return ll && { lat: ll[0], lon: ll[1], source: 'grid', name: projection ? grid_name(projection) : named.zone.name,
			projection: projection, pair: [n, e] };
	}
	if (named && named.zone) return reading(null, grid_to_geodetic(named.zone, n, e));
	if (named && named.projection) return reading(named.projection, place_at(named.projection, n, e));
	var family = e >= 1.0e6 && e < 2.2e6 ? 'rt90' : e > -1.0e5 && e < 1.0e6 ? 'sweref99' : null;
	if (!family) return null;
	var zones = family === 'rt90' ? rt90_zones : sweref99_zones;
	var national = family === 'rt90' ? 'rt90_2.5_gon_v' : 'sweref_99_tm';
	function in_its_zone(projection) {
		var ll = place_at(projection, n, e);
		return ll && point_in_zone_bounds(get_zone_bounds(projection), ll[0], ll[1]) ? ll : null;
	}
	var first = [chosen && chosen[family], national].filter(function (projection) {
		return zones[projection] && in_its_zone(projection);
	})[0];
	if (first) return reading(first, place_at(first, n, e));
	var local = Object.keys(zones).filter(in_its_zone);
	if (local.length === 1) return reading(local[0], place_at(local[0], n, e));
	if (local.length) {
		return { pair: [n, e], choose: local.map(function (projection) {
			var ll = place_at(projection, n, e);
			return { projection: projection, lat: ll[0], lon: ll[1] };
		}) };
	}
	return reading(national, place_at(national, n, e));
}

/* ── Links and shapes ──────────────────────────────────────────────────── */

/* The link in a text, or null: an address with its http, one without that
   names a site and a path (kartor.eniro.se/?c=...), or a geo: address. */
function find_link(text) {
	var m = /\b(?:https?:\/\/|geo:)\S+/i.exec(text) || /\b(?:[a-z0-9-]+\.)+[a-z]{2,}\/\S+/i.exec(text);
	return m && m[0];
}

function decode_link(text) {
	try {
		return decodeURIComponent(text.replace(/\+/g, ' '));
	} catch (err) {
		return text;	/* a % that codes nothing: as it stands */
	}
}

/* What a link's name=value pairs hold, by lower-case name, the first of each. */
function link_values(link) {
	var values = {};
	link.replace(/[?&#]([^=&#?\/]+)=([^&#]*)/g, function (_, name, value) {
		name = name.toLowerCase();
		if (!values.hasOwnProperty(name)) values[name] = decode_link(value);
	});
	return values;
}

/* Names under which links have a position: latitude and longitude apart, and
   both in one. */
var LINK_LATITUDES = ['mlat', 'lat', 'latitude'];
var LINK_LONGITUDES = ['mlon', 'lon', 'lng', 'long', 'longitude'];
var LINK_PAIRS = ['q', 'query', 'll', 'destination', 'daddr', 'coordinate', 'center', 'cp', 'c', 'latlong', 'sll'];

/*
  The position in a link to a map. The place it marks comes before the middle
  of the view it opens: Google's !3d..!4d.. before its @, OpenStreetMap's mlat
  and mlon before its #map=. A link that only leads on to another holds none,
  and the page does not follow it.
*/
function read_map_link(link, chosen) {
	var plain = decode_link(link), values = link_values(link);
	function angles(lat, lon) {
		lat = Number(lat);
		lon = Number(lon);
		return Number.isFinite(lat) && Number.isFinite(lon) && on_earth(lat, lon) ? { lat: lat, lon: lon, source: 'link' } : null;
	}
	function match(pattern, text) {
		var m = pattern.exec(text);
		return m && angles(m[1], m[2]);
	}
	function first(names) {
		return names.filter(function (name) { return values[name]; }).map(function (name) { return values[name]; })[0];
	}
	function grid(p, q, projection) {
		var found = read_grid_pair(read_number(p), read_number(q), { projection: projection }, chosen);
		if (found) found.link = true;
		return found;
	}
	var pairs = LINK_PAIRS.filter(function (name) { return values[name]; }).map(function (name) { return values[name]; });
	var found = match(/!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/, plain) ||
		(first(LINK_LATITUDES) && first(LINK_LONGITUDES) && angles(first(LINK_LATITUDES), first(LINK_LONGITUDES)));
	pairs.forEach(function (value) {
		found = found || match(/^\s*(?:loc:)?\s*([-+]?\d{1,3}(?:\.\d+)?)\s*[,~\s]\s*([-+]?\d{1,3}(?:\.\d+)?)/, value);
	});
	if (found) return found;
	/* Lantmäteriet's map has its place as e and n; the converter this page grew
	   from had whole pairs, in the national grids. */
	if (values.n && values.e) found = grid(values.n, values.e, /\/3006\/|lantmateriet/i.test(link) ? 'sweref_99_tm' : null);
	[['sweref99tm', 'sweref_99_tm'], ['rt90', 'rt90_2.5_gon_v']].forEach(function (old) {
		var parts = (values[old[0]] || '').split(',');
		if (!found && parts.length === 2) found = grid(parts[0], parts[1], old[1]);
	});
	if (found) return found;
	var written = /(\d{1,3}°[^NS]*[NS])[\s,]*(\d{1,3}°[^EW]*[EW])/.exec(plain_marks(plain));
	var pair = written && read_angles(written[1], written[2]);
	if (pair) return { lat: pair[0], lon: pair[1], source: 'link' };
	return match(/^geo:([-+]?\d+(?:\.\d+)?),([-+]?\d+(?:\.\d+)?)/i, plain) ||
		match(/@(-?\d{1,2}(?:\.\d+)?),(-?\d{1,3}(?:\.\d+)?)/, plain) ||
		match(/#(?:map=)?\d+(?:\.\d+)?\/(-?\d{1,2}(?:\.\d+)?)\/(-?\d{1,3}(?:\.\d+)?)/, plain) ||
		match(/(-?\d{1,2}\.\d{3,})\s*[,~\/]\s*(-?\d{1,3}\.\d{3,})/, plain.replace(/bbox=[^&#]*/i, '')) ||
		{ error: /\bgoo\.gl\/|\bosm\.org\/go\/|\bbit\.ly\/|\btinyurl\./i.test(link)
			? 'A short link holds no position. Open it, and copy the address it leads to.'
			: 'There is no position in this link.' };
}

/* A point as GIS programs write it, x before y: WKT's POINT(18.07 59.33), and
   GeoJSON's "coordinates": [18.07, 59.33]. */
function read_shape(text, chosen) {
	var m = /\bPOINT\s*Z?M?\s*\(\s*([-+\d.eE]+)\s+([-+\d.eE]+)/i.exec(text) ||
		/"coordinates"\s*:\s*\[\s*([-+\d.eE]+)\s*,\s*([-+\d.eE]+)/.exec(text);
	if (!m) return null;
	var x = Number(m[1]), y = Number(m[2]);
	if (on_earth(y, x)) return { lat: y, lon: x, source: 'angles', swapped: false };
	return read_grid_pair(y, x, take_grid_name(text), chosen);
}

/* ── A list ────────────────────────────────────────────────────────────── */

/* ' ' stands for spaces: any run of spaces and tabs between two fields. ', ' is
   a comma with a space after it, where the other commas are decimal ones. */
var DELIMITERS = { tab: '\t', semicolon: ';', comma: ',', space: ' ' };
var DELIMITER_NAMES = { '\t': 'tabs', ';': 'semicolons', ',': 'commas', ', ': 'commas', ' ': 'spaces' };

/* One line's fields. A field that starts with a double quote runs to the
   quote that ends it, and may hold the delimiter; "" inside it is one quote.
   A quote further into a field is a character like any other: 45.56" is an
   angle's seconds. Split by spaces, a run of spaces and tabs ends a field,
   and those at the ends of the line are none. */
function csvParseLine(line, delimiter) {
	var spaces = delimiter === ' ';
	function ends_field(i) {
		if (spaces) return line[i] === ' ' || line[i] === '\t';
		if (delimiter === ', ') return line[i] === ',' && (i + 1 === line.length || line[i + 1] === ' ' || line[i + 1] === '\t');
		return line[i] === delimiter;
	}
	if (spaces) line = line.trim();
	var out = [], field = '', quoted = false;
	for (var i = 0; i < line.length; i++) {
		var ch = line[i];
		if (quoted && ch === '"') {
			if (line[i + 1] === '"') { field += '"'; i++; }
			else quoted = false;
		} else if (!quoted && ch === '"' && field.trim() === '') {
			field = '';
			quoted = true;
		} else if (!quoted && ends_field(i)) {
			out.push(field);
			field = '';
			while (spaces && ends_field(i + 1)) i++;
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

/* Whether a field's quotes end in the line: 'open' for one that does not,
   'odd' for one with more of the field after the quote that ends it. */
function quotes_of(line, delimiter) {
	var at_start = true, state = '';
	for (var i = 0; i < line.length; i++) {
		var ch = line[i];
		if (ch === '"' && at_start) {
			for (i++; i < line.length && !(line[i] === '"' && line[i + 1] !== '"'); i++) if (line[i] === '"') i++;
			if (i >= line.length) return 'open';
			var after = line.slice(i + 1).trimStart();
			if (after !== '' && after[0] !== delimiter && !(delimiter === ' ' && /\s/.test(line[i + 1]))) state = 'odd';
			at_start = false;
		} else if (ch === delimiter) at_start = true;
		else if (ch.trim() !== '') at_start = false;
	}
	return state;
}

/* A text's lines as { line, text }, line being a line's number. A line break
   inside a field in quotes, as a cell of two lines has in a spreadsheet, is a
   space there, and the row goes by the line that it starts on. A quote that
   none ends within CELL_LINES lines is a character, and no such field. */
var CELL_LINES = 20;

function whole_lines(text, delimiter) {
	var lines = text.split(/\r?\n/), out = [], quotes = text.indexOf('"') >= 0;
	for (var i = 0; i < lines.length; i++) {
		var whole = lines[i], first = i;
		if (quotes && isDataLine(whole) && quotes_of(whole, delimiter) === 'open') {
			for (var j = i + 1, more = whole; j < lines.length && j <= i + CELL_LINES; j++) {
				more += ' ' + lines[j];
				if (quotes_of(more, delimiter) === 'open') continue;
				if (quotes_of(more, delimiter) === '') { whole = more; i = j; }
				break;
			}
		}
		out.push({ line: first + 1, text: whole });
	}
	return out;
}

/* A northing's seven digits, a number with decimals, or degrees. */
var LIKE_A_COORDINATE = /(?:^|\D)[67]\s?\d{3}\s?\d{3}(?!\d)|\d[.,]\d|\d\s*[°º˚]/;

/* Whether several lines are likely a list of points: one of them has two
   numbers, the like of a coordinate among them. A postal address over two
   lines has none. */
function looks_like_a_list(text) {
	var lines = text.split(/\r?\n/).filter(isDataLine);
	return lines.length > 1 && lines.some(function (line) {
		return LIKE_A_COORDINATE.test(line) && line.match(/\d+(?:[.,]\d+)?/g).length > 1;
	});
}

/* The delimiter that splits the most of the first eight data lines into as
   many fields as the first, if more than one: a tab, a semicolon, a comma or
   spaces, the first of those on a tie. But commas that all stand between two
   digits are decimal commas, as in 59,3 18,0, where spaces split as well. */
function detectDelimiter(text) {
	var head = text.split(/\r?\n/, 200).join('\n'), lines = head.split('\n').filter(isDataLine).slice(0, 8);
	var best = '\t', score = -1, scores = {};
	['\t', ';', ',', ' '].forEach(function (d) {
		var whole = whole_lines(head, d).map(function (row) { return row.text; }).filter(isDataLine).slice(0, 8);
		var counts = whole.map(function (l) { return csvParseLine(l, d).length; });
		scores[d] = counts.filter(function (n) { return n > 1 && n === counts[0]; }).length;
		if (scores[d] > score) { score = scores[d]; best = d; }
	});
	var decimalCommas = lines.every(function (l) { return !/(^|\D),|,(?!\d)/.test(l); });
	return best === ',' && decimalCommas && scores[' '] === score ? ' ' : best;
}

/* An angle written with spaces between its parts, N 59° 19' 45.6", put
   together, so that the spaces of a list split it from the next and not
   within. */
var SPACED_ANGLE = /(?:[NSEWÖVO]\s*)[-+]?\d{1,3}(?:[.,]\d+)?\s*°(?:\s*\d{1,2}(?:[.,]\d+)?\s*')?(?:\s*\d{1,2}(?:[.,]\d+)?\s*")?|[-+]?\d{1,3}(?:[.,]\d+)?\s*°(?:\s*\d{1,2}(?:[.,]\d+)?\s*')?(?:\s*\d{1,2}(?:[.,]\d+)?\s*")?(?:\s*[NSEWÖVO](?![a-zåäö]))?/gi;

function compact_angles(line) {
	return plain_marks(line).replace(SPACED_ANGLE, function (angle, at, whole) {
		/* The last letter of a name before it, Malmö 55°, is not the angle's. */
		var name_end = /^[a-zåäö]/i.test(angle) && at > 0 && /[a-zåäöéü]/i.test(whole[at - 1]) ? /^.\s*/.exec(angle)[0] : '';
		return name_end + angle.slice(name_end.length).replace(/\s+/g, '');
	});
}

/* ── Numbers that the delimiter cuts ───────────────────────────────────── */

/* A list may have its numbers' own commas or spaces between its columns'.
   Split at each of them, a coordinate comes in two or three fields, whose
   first looks like a coordinate by itself: 59 of 59,3293, or 59 of 59 19 46.
   So the fields that belong together are joined, where that makes the rows
   places in Sweden, or, in a list with a header, as many columns as it
   names. */

/* The rows that are not a header: all, or all but the first. */
function rows_under(rows) {
	return rows.length > 1 && !rows[0].fields.some(reads_as_coordinate) ? rows.slice(1) : rows;
}

/* The numbers of fields that the first thousand rows have, the largest
   first. */
function widths_of(rows) {
	return Array.from(new Set(rows.slice(0, 1000).map(function (row) { return row.fields.length; }))).sort(function (a, b) { return b - a; }).slice(0, 8);
}

/* A field's value, a number or an angle on either axis; NaN for neither. */
function coordinate_value(text) {
	var number = read_number(text);
	if (Number.isFinite(number)) return number;
	var angle = read_angle(text, 'lat');
	if (angle === null) angle = read_angle(text, 'long');
	return angle === null ? NaN : angle;
}

/* Whether two columns of a list, each given as what reads it in a row's
   fields, are places in Sweden, in either order. Half of the rows or more
   have to read: one with a slip in it is still a row of the list. */
function columns_fit(rows, one, other) {
	var read = rows.map(function (row) { return [one(row.fields), other(row.fields)]; })
		.filter(function (pair) { return Number.isFinite(pair[0]) && Number.isFinite(pair[1]); });
	if (!read.length || read.length * 2 < rows.length) return false;
	var means = [0, 1].map(function (i) { return read.reduce(function (sum, pair) { return sum + pair[i]; }, 0) / read.length; });
	return in_sweden_by_size(means[0], means[1]) > 1 || in_sweden_by_size(means[1], means[0]) > 1;
}

/* The first of two fields side by side that are places in Sweden as they
   stand, or -1. */
function plain_pair(rows) {
	var width = rows[0].fields.length;
	rows = rows.filter(function (row) { return row.fields.length === width; });
	function field(at) {
		return function (fields) { return coordinate_value(fields[at]); };
	}
	for (var i = 0; i + 1 < width; i++) if (columns_fit(rows, field(i), field(i + 1))) return i;
	return -1;
}

/* Whether most of some rows pass. */
function most_of(rows, test) {
	return rows.filter(test).length * 2 > rows.length;
}

/* Rows split by commas, some of them decimal ones: { delimiter, rows }. */
function join_decimal_commas(rows) {
	var under = rows_under(rows), sample = under.slice(0, 1000), plain = plain_pair(sample) >= 0;
	var header = under.length < rows.length ? rows[0].fields : [], names = header.length;
	/* 59,3293, 18,0686: a comma with a space after it stands between columns. */
	var split = sample.map(function (row) { return csvParseLine(row.text, ', '); }), width = split[0].length, decimal = 0;
	if (width > 1 && split.every(function (fields) {
		return fields.length === width && fields.every(function (field) {
			if (field.indexOf(',') < 0) return true;
			decimal++;
			return reads_as_coordinate(field);
		});
	}) && decimal && (!plain || plain_pair(split.map(function (fields) { return { fields: fields }; })) >= 0)) {
		return { delimiter: ', ', rows: rows.map(function (row) {
			var fields = csvParseLine(row.text, ', ');
			return { line: row.line, text: row.text, fields: fields.length !== width && row.fields.length === width ? row.fields : fields };
		}) };
	}
	/* 59,3293,18,0686: twice as many fields as numbers. Which of them belong
	   together is told by the header, by where that makes places in Sweden, or
	   by there being nothing else in the row. */
	for (var w = widths_of(sample), k = 0; k < w.length && w[k] !== names; k++) {
		var n = w[k], pairs = names ? n - names : 2, full = sample.filter(function (row) { return row.fields.length === n; }), may = [];
		if (pairs < 2) continue;
		for (var i = 0; i + 2 * pairs <= n; i++) {
			if (most_of(full, function (row) { return halves_of_numbers(row.fields, i, pairs); })) may.push(i);
		}
		var named = header.findIndex(function (name) { return ['', 'id'].indexOf(columnRole(name) || '') < 0; });
		var at = may.indexOf(named) >= 0 ? named : may.filter(function (i) { return columns_fit(full, joined_number(i), joined_number(i + 2)); })[0];
		if (at === undefined && may.length === 1 && (names || (n === 4 && !plain))) at = may[0];
		if (at !== undefined) return { delimiter: ',', rows: rows.map(function (row) { return join_halves(row, n, at, pairs); }) };
	}
	return { delimiter: ',', rows: rows };
}

/* Whether the fields from at on are numbers, or angles, each cut in two at
   its decimal comma. */
function halves_of_numbers(fields, at, pairs) {
	for (var p = 0; p < pairs; p++) {
		if (!/\d$/.test(fields[at + 2 * p]) || !/^\d/.test(fields[at + 2 * p + 1]) || !Number.isFinite(joined_number(at + 2 * p)(fields))) return false;
	}
	return true;
}

function joined_number(at) {
	return function (fields) { return coordinate_value(fields[at] + ',' + fields[at + 1]); };
}

/* One row of such a list. A row with as many fields as the joined ones is
   whole already, as one with decimal points is. In one that lacks a field,
   as 59,13,18 does, nothing tells which of them belong together: they are one
   field, which does not read, where two of them would as another place. */
function join_halves(row, width, at, pairs) {
	var n = row.fields.length, fields = row.fields.slice(0, at), halves = row.fields.slice(at, at + 2 * pairs);
	if (n <= width - pairs || halves.some(function (field) { return field.indexOf('.') >= 0; })) return row;
	if (n < width) fields.push(row.fields.slice(at).join(','));
	else if (n > width && !halves_of_numbers(row.fields, at, pairs)) return row;
	else for (var p = 0; p < pairs; p++) fields.push(halves[2 * p] + ',' + halves[2 * p + 1]);
	return { line: row.line, text: row.text, fields: fields.concat(row.fields.slice(at + 2 * pairs)) };
}

/* Rows with as many spaces as anything else: { delimiter, rows }. They may be
   inside the numbers of a list with commas between its columns, 59 19 46,18 4 7
   or Namn, Lat, Lon over Visby, 57,64, 18,29. In 6 580 911,1 628 831 the comma
   could be either: it is no decimal one, as the other number would have one
   too. */
function join_or_commas(rows) {
	var joined = join_spaced_numbers(rows), as_spaces = { delimiter: ' ', rows: joined };
	if (!rows.every(function (row) { return row.text.indexOf(',') >= 0; })) return as_spaces;
	var under = rows_under(joined).slice(0, 1000), at = plain_pair(under);
	if (joined !== rows && !(at >= 0 && coordinate_value(under[0].fields[at]) > 180)) return as_spaces;
	if (at >= 0 && under.some(function (row) { return /,/.test(row.fields[at]) && /,/.test(row.fields[at + 1]); })) return as_spaces;
	var commas = join_decimal_commas(rows.map(function (row) {
		return { line: row.line, text: row.text, fields: csvParseLine(row.text, ',') };
	}));
	return commas.delimiter === ', ' || plain_pair(rows_under(commas.rows).slice(0, 1000)) >= 0 ? commas : as_spaces;
}

/* Rows split by spaces, with spaces in the coordinates too: minutes and seconds
   without their marks, 59 19 46 18 4 7, or the thousands of a grid, 6 580 911
   1 628 831. A shape is how many fields the first coordinate is in, and the
   second; an angle has as many parts as the other. */
var SPACED_SHAPES = [[3, 3], [3, 2], [2, 3], [2, 2]];

function spaced_value(at, n, angles) {
	return function (fields) {
		var text = fields.slice(at, at + n).join(' ');
		return angles ? coordinate_value(text) : read_number(text);
	};
}

function join_spaced_numbers(rows) {
	var under = rows_under(rows), sample = under.slice(0, 1000), names = under.length < rows.length ? rows[0].fields.length : 0;
	for (var w = widths_of(sample), k = 0; k < w.length && w[k] !== names; k++) {
		var n = w[k], full = sample.filter(function (row) { return row.fields.length === n; });
		var found = first_shape(n, names, function (i, a, b) {
			return columns_fit(full, spaced_value(i, a, a === b), spaced_value(i + a, b, a === b));
		});
		/* Or else, where nothing in the row is a place in Sweden, two angles
		   that are all its numbers. */
		if (!found && plain_pair(full) < 0) found = first_shape(n, names, function (i, a, b) {
			return a === b && most_of(full, function (row) {
				var numbers = row.fields.map(function (field) { return Number.isFinite(read_number(field)); });
				return numbers.indexOf(true) === i && numbers.lastIndexOf(true) === i + a + b - 1 &&
					Math.abs(spaced_value(i, a, true)(row.fields)) <= 180 && Math.abs(spaced_value(i + a, b, true)(row.fields)) <= 180;
			});
		});
		if (found) return rows.map(function (row, i) { return i || under.length === rows.length ? join_row(row, n, found) : row; });
	}
	return rows;
}

/* The first shape, and where in a row of n fields it starts, that fits; with a
   header, only one that leaves as many columns as it names. */
function first_shape(n, names, fits) {
	for (var s = 0; s < SPACED_SHAPES.length; s++) {
		var a = SPACED_SHAPES[s][0], b = SPACED_SHAPES[s][1];
		if (names && n - (a + b - 2) !== names) continue;
		for (var i = 0; i + a + b <= n; i++) if (fits(i, a, b)) return { at: i, a: a, b: b };
	}
	return null;
}

/* One row of such a list. A row of another width has its numbers joined already,
   or has its angles with fewer parts, as many in each; and of one that is
   neither, what is left is one field, which does not read: a part of it
   would, as another place. */
function join_row(row, width, shape) {
	var fields = row.fields, at = shape.at, a = shape.a, b = shape.b, rest = fields.length - at;
	if (fields.length !== width) {
		if (fields.length === width - (a + b - 2)) return row;
		if (a !== b || at + a + b !== width || (rest !== 4 && rest !== 6) ||
			![at, at + rest / 2].every(function (i) { return Number.isFinite(spaced_value(i, rest / 2, true)(fields)); })) {
			return { line: row.line, text: row.text, fields: fields.slice(0, at).concat(fields.slice(at).join(' ')) };
		}
		a = b = rest / 2;
	}
	return { line: row.line, text: row.text, fields: fields.slice(0, at).concat(fields.slice(at, at + a).join(' '),
		fields.slice(at + a, at + a + b).join(' '), fields.slice(at + a + b)) };
}

/*
  A list's text as rows: { delimiter, hasHeader, headers, rows }, a row being
  { line, fields }, line its number in the text. There is a header for every
  column that has something in it, on whichever row. delimiter is one of
  DELIMITERS' values, which splits at every one of them, or null to have it
  found, and then the numbers it cuts are joined; header is 'yes', 'no' or
  'auto'. null for a text without rows.
*/
function split_list(text, delimiter, header) {
	var found = !delimiter, spaced = /[°º˚]/.test(text);
	if (found) delimiter = detectDelimiter(spaced ? text.split(/\r?\n/, 200).map(compact_angles).join('\n') : text);
	var rows = [];
	whole_lines(text, delimiter).forEach(function (row) {
		if (!isDataLine(row.text)) return;
		rows.push({ line: row.line, text: row.text, fields: csvParseLine(spaced && delimiter === ' ' ? compact_angles(row.text) : row.text, delimiter) });
	});
	if (!rows.length) return null;
	if (found && (delimiter === ' ' || delimiter === ',')) {
		var joined = delimiter === ' ' ? join_or_commas(rows) : join_decimal_commas(rows);
		delimiter = joined.delimiter;
		rows = joined.rows;
	}
	rows = rows.map(function (row) { return { line: row.line, fields: row.fields }; });
	var width = rows.reduce(function (most, row) {
		var n = row.fields.length;
		while (n > most && row.fields[n - 1].trim() === '') n--;
		return Math.max(most, n);
	}, 1);
	var hasHeader = header === 'yes' || (header !== 'no' && likelyHeader(rows));
	var names = hasHeader ? rows.shift().fields : [], headers = [];
	for (var i = 0; i < width; i++) headers.push((names[i] || '').trim() || 'Column ' + (i + 1));
	return { delimiter: delimiter, hasHeader: hasHeader, headers: headers, rows: rows };
}

/* The first row is a header when none of its fields is a coordinate, or when
   it has a word where the rows after it have numbers. A first row with a
   name in it, A;59.3;18.1, is a row like the rest. */
function likelyHeader(rows) {
	var first = rows[0].fields, next = rows.slice(1, 9);
	if (!first.some(reads_as_coordinate)) return true;
	return first.some(function (field, i) {
		return field.trim() !== '' && !reads_as_coordinate(field) && next.length > 0 &&
			next.every(function (row) { return reads_as_coordinate(row.fields[i]); });
	});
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

/* What a column holds, over the first thousand rows: how many of its fields
   are coordinates, how many are other text, the coordinates' mean, and whether
   they only count the rows: 1, or each one more than the one before it, but
   for a few where a row was left out. */
function look_at_column(rows, column) {
	var numbers = 0, words = 0, sum = 0, steps = 0, before = NaN;
	rows.slice(0, 1000).forEach(function (row) {
		var text = row.fields[column], value = read_number(text);
		if (!Number.isFinite(value) && text != null && text.trim() !== '') {
			value = read_angle(text, 'lat');
			if (value === null) value = read_angle(text, 'long');
			if (value === null) { words++; return; }
		}
		if (Number.isFinite(value)) {
			if (Number.isInteger(value) && (numbers ? value === before + 1 : value === 1)) steps++;
			if (!numbers && value !== 1) steps = 0;
			before = value;
			numbers++;
			sum += value;
		}
	});
	return { numbers: numbers, words: words, mean: numbers ? sum / numbers : NaN,
		counts: numbers > 0 && !words && steps >= Math.max(1, 0.9 * (numbers - 1)) };
}

/*
  How well two means are those of a pair in Sweden, north before east: 3 in the
  grid from, if it is given, 2 in degrees or in any of the grids, 1 for an
  easting that is none in Sweden but may be one of a zone used far outside
  its own band, and 0 for no such pair. No easting in Sweden is under 30 000:
  the westernmost in a local SWEREF 99 zone is over 60 000.
*/
function in_sweden_by_size(north, east, from) {
	if (north > 54.9 && north < 69.2 && east > 9.9 && east < 24.3) return from && is_geographic(from) ? 3 : 2;
	if (!is_northing(north) || !(east > -1.0e5 && east < 2.2e6)) return 0;
	if (east < 3.0e4) return 1;
	if (!from || is_geographic(from)) return 2;
	var own = rt90_zones[from] ? [1.1e6, 1.95e6] : sweref99_zones[from].national ? [2.5e5, 9.5e5] : [3.0e4, 3.2e5];
	return east > own[0] && east < own[1] ? 3 : 2;
}

/* Whether two means are what a pair's are in Sweden, north before east. */
function looks_swedish(north, east) {
	return in_sweden_by_size(north, east) > 0;
}

/* The two of some columns that are most surely a pair in Sweden, in the order
   that makes them one, or null. A column that counts the rows is the last to
   be taken for a coordinate; then it is how well the numbers fit that
   decides, whether the two stand side by side, whether north is first, and
   which come first. */
function swedish_columns(columns, looks, from) {
	var best = null, most = -1;
	columns.forEach(function (a, i) {
		columns.slice(i + 1).forEach(function (b) {
			[[a, b], [b, a]].forEach(function (pair, turned) {
				var fit = in_sweden_by_size(looks[pair[0]].mean, looks[pair[1]].mean, from);
				var counts = looks[a].counts || looks[b].counts;
				if (!fit || (counts && fit < 2)) return;
				var score = (counts ? 0 : 100) + 10 * fit + (b === a + 1 ? 2 : 0) + (turned ? 0 : 1);
				if (score > most) { most = score; best = pair; }
			});
		});
	});
	return best;
}

/*
  The columns of a new list, as the lists' values [coordinate 1, coordinate 2,
  name]. The coordinates are the columns a header names - latitude and
  longitude, or north and east, the pair the source grid reads first. X and Y
  are the grid's north and east by their size, the northing being the larger;
  of degrees X is the longitude, as in most programs, unless the numbers are
  a place in Sweden the other way round. Without such names they are the two
  columns whose numbers are most surely a place in Sweden (swedish_columns);
  or else the first two that hold numbers and do not only count the rows; or
  else the first two but the name's. The name is the column a header calls
  one, or else the first that holds words, or the first of all if it stands
  before the coordinates; or none.
*/
function choose_columns(headers, rows, hasHeader, from) {
	var roles = hasHeader ? headers.map(columnRole) : [];
	var at = function (role) { return roles.indexOf(role); };
	var looks = headers.map(function (_, i) { return look_at_column(rows, i); });
	var id = at('id');
	var geo = [at('lat'), at('lon')], grid = [at('north'), at('east')], x = at('x'), y = at('y');
	if ((grid[0] < 0 || grid[1] < 0) && x >= 0 && y >= 0) {
		var x_first = is_geographic(from) ? looks_swedish(looks[x].mean, looks[y].mean) : !(looks[x].mean < looks[y].mean);
		grid = x_first ? [x, y] : [y, x];
	}
	var pair = (is_geographic(from) ? [geo, grid] : [grid, geo]).filter(function (p) { return p[0] >= 0 && p[1] >= 0; })[0];
	if (!pair) {
		var others = headers.map(function (_, i) { return i; }).filter(function (i) { return i !== id; });
		var numeric = others.filter(function (i) { return looks[i].numbers > looks[i].words; }).slice(0, 20);
		pair = swedish_columns(numeric, looks, from);
		if (!pair) {
			var measured = numeric.filter(function (i) { return !looks[i].counts; });
			if (numeric.length > 1) others = measured.length > 1 ? measured : numeric;
			pair = [others[0] || 0, others.length > 1 ? others[1] : others[0] || 0];
		}
	}
	if (id < 0) {
		id = looks.findIndex(function (look, i) { return pair.indexOf(i) < 0 && look.words > look.numbers; });
		if (id < 0 && Math.min(pair[0], pair[1]) > 0) id = 0;
	}
	return [String(pair[0]), String(pair[1]), id >= 0 ? String(id) : ''];
}

/* The grid a list's numbers are surely in when it is not the one they are
   read in: degrees, or a national grid. null when they fit what they are
   read in, or nothing here. */
function other_source(north, east, from) {
	var looks = null;
	if (Math.abs(north) <= 180 && Math.abs(east) <= 180) looks = 'wgs84_dd';
	else if (is_northing(north) && east > 1.1e6 && east < 1.95e6) looks = 'rt90_2.5_gon_v';
	else if (is_northing(north) && east > 3.1e5 && east < 9.3e5) looks = 'sweref_99_tm';
	if (!looks || looks === from) return null;
	/* Any RT 90 zone has eastings about 1 500 000. No local SWEREF 99 zone has
	   any over 310 000. */
	return looks === 'rt90_2.5_gon_v' && rt90_zones[from] ? null : looks;
}

/* Why a field is no coordinate. */
function coordinate_error(text, name) {
	text = String(text == null ? '' : text).trim();
	if (text === '') return name + ' is missing';
	return name + ' "' + (text.length > 30 ? text.slice(0, 30) + '…' : text) + '" cannot be read';
}
