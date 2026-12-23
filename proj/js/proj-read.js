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
	t = named.rest.replace(/^[\s({["']+|[\s)}\]]+$/g, '');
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

/*
  The ways to cut a text into a first and a second coordinate, the likeliest
  first: at a mark that stands between two things, at a comma with a space
  after it, at a comma, at a letter for north or east between figures
  (N59.3E18.1), and at a space. at is the kind of cut.
*/
function ways_to_split(t) {
	var ways = [];
	function cut(at, pattern) {
		var m;
		while ((m = pattern.exec(t))) {
			var keep = m[1] ? m[1].length : 0;
			ways.push({ at: at, a: t.slice(0, m.index + keep), b: t.slice(m.index + m[0].length) });
		}
	}
	cut('mark', /\s*[;|&\t\n\/]\s*/g);
	cut('comma ', /,\s+/g);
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

/* ' ' stands for spaces: any run of spaces and tabs between two fields. */
var DELIMITERS = { tab: '\t', semicolon: ';', comma: ',', space: ' ' };
var DELIMITER_NAMES = { '\t': 'tabs', ';': 'semicolons', ',': 'commas', ' ': 'spaces' };

/* One line's fields. A field that starts with a double quote runs to the
   quote that ends it, and may hold the delimiter; "" inside it is one quote.
   A quote further into a field is a character like any other: 45.56" is an
   angle's seconds. Split by spaces, a run of spaces and tabs ends a field,
   and those at the ends of the line are none. */
function csvParseLine(line, delimiter) {
	var spaces = delimiter === ' ';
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

/* An angle written with spaces between its parts, N 59° 19' 45.6", put
   together, so that the spaces of a list split it from the next and not
   within. */
var SPACED_ANGLE = /(?:[NSEWÖVO]\s*)[-+]?\d{1,3}(?:[.,]\d+)?\s*°(?:\s*\d{1,2}(?:[.,]\d+)?\s*')?(?:\s*\d{1,2}(?:[.,]\d+)?\s*")?|[-+]?\d{1,3}(?:[.,]\d+)?\s*°(?:\s*\d{1,2}(?:[.,]\d+)?\s*')?(?:\s*\d{1,2}(?:[.,]\d+)?\s*")?(?:\s*[NSEWÖVO](?![a-zåäö]))?/gi;

function compact_angles(line) {
	return plain_marks(line).replace(SPACED_ANGLE, function (angle) { return angle.replace(/\s+/g, ''); });
}

/*
  A list's text as rows: { delimiter, hasHeader, headers, rows }, a row being
  { line, fields }, line its number in the text. There is a header for every
  column that has something in it, on whichever row. delimiter is one of
  DELIMITERS' values, or null to have it found; header is 'yes', 'no' or
  'auto'. null for a text without rows.
*/
function split_list(text, delimiter, header) {
	var lines = text.split(/\r?\n/);
	var spaced = /[°º˚]/.test(text);
	if (!delimiter) delimiter = detectDelimiter(spaced ? lines.slice(0, 200).map(compact_angles).join('\n') : text);
	if (spaced && delimiter === ' ') lines = lines.map(compact_angles);
	var rows = [];
	lines.forEach(function (line, i) {
		if (isDataLine(line)) rows.push({ line: i + 1, fields: csvParseLine(line, delimiter) });
	});
	if (!rows.length) return null;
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
   are coordinates, how many are other text, and the coordinates' mean. */
function look_at_column(rows, column) {
	var numbers = 0, words = 0, sum = 0;
	rows.slice(0, 1000).forEach(function (row) {
		var text = row.fields[column], value = read_number(text);
		if (!Number.isFinite(value) && text != null && text.trim() !== '') {
			value = read_angle(text, 'lat');
			if (value === null) value = read_angle(text, 'long');
			if (value === null) { words++; return; }
		}
		if (Number.isFinite(value)) { numbers++; sum += value; }
	});
	return { numbers: numbers, words: words, mean: numbers ? sum / numbers : NaN };
}

/* Whether two means are what a pair's are in Sweden, north before east. */
function looks_swedish(north, east) {
	return (north > 54.9 && north < 69.2 && east > 9.9 && east < 24.3) ||
		(is_northing(north) && east > -1.0e5 && east < 2.2e6);
}

/*
  The columns of a new list, as the lists' values [coordinate 1, coordinate 2,
  name]. The coordinates are the columns a header names - latitude and
  longitude, or north and east, the pair the source grid reads first. X and Y
  are the grid's north and east by their size, the northing being the larger;
  of degrees X is the longitude, as in most programs, unless the numbers are
  a place in Sweden the other way round. Without such names they are the first
  two columns whose numbers are a place in Sweden, in the order that makes
  them one; or else the first two that hold numbers; or else the first two but
  the name's. The name is the column a header calls one, or else the first
  that holds words, or the first of all if it stands before the coordinates;
  or none.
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
		for (var i = 0; i < numeric.length && !pair; i++) {
			for (var j = i + 1; j < numeric.length && !pair; j++) {
				var a = numeric[i], b = numeric[j];
				if (looks_swedish(looks[a].mean, looks[b].mean)) pair = [a, b];
				else if (looks_swedish(looks[b].mean, looks[a].mean)) pair = [b, a];
			}
		}
		if (!pair) {
			if (numeric.length > 1) others = numeric;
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
