// Author: Arnold Andreasson, info@mellifica.se
// Copyright (c) 2007-2016 Arnold Andreasson
// License: MIT License as follows:
//
// Permission is hereby granted, free of charge, to any person obtaining a copy
// of this software and associated documentation files (the "Software"), to deal
// in the Software without restriction, including without limitation the rights
// to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
// copies of the Software, and to permit persons to whom the Software is
// furnished to do so, subject to the following conditions:
//
// The above copyright notice and this permission notice shall be included in
// all copies or substantial portions of the Software.
//
// THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
// IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
// FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
// AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
// LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
// OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN
// THE SOFTWARE.

/* ==========================================================================
   SWEDISH COORDINATE CONVERSIONS  (proj.html)

   The page's one position and what shows it: the six latitude and longitude
   fields, the RT 90 and SWEREF 99 panels with their out-of-zone flags, and
   the marker on the map. Also the link that opens the page where it is, My
   Position, the help text, the settings the page remembers, and the page's
   start, at the end of this file.

   Grown from latlong.js of Arnold Andreasson's coordinate converter, hence
   the notice above. The bulk list is in proj-bulk.js, the map in
   proj-map.js, and the grids and their zones in proj-grids.js.
   ========================================================================== */

/* The position, in decimal degrees (SWEREF 99, or WGS 84 alike); null while
   the field being typed in holds none. */
var latitude = null;
var longitude = null;

/* The two grid panels; a panel's id is its grid's name. */
var GRIDS = {
	rt90: { select: 'proj_rt90', toggle: 'rt90_show_zone', fields: ['x_rt90', 'y_rt90'] },
	sweref99: { select: 'proj_sweref99', toggle: 'sweref99_show_zone', fields: ['n_sweref99', 'e_sweref99'] }
};

/* Where the page opens without a link: Stockholm. */
var DEFAULT_PLACE = { lat: 59.329323, lon: 18.068581, zoom: 12 };

var PREFERENCES_KEY = 'kvot-proj-preferences-v2';

var GEOLOCATION_ERRORS = {
	1: 'Location permission was denied. Allow location access for this site and try again.',
	2: 'Your position is currently unavailable.',
	3: 'The location request timed out.'
};

function byId(id) {
	return document.getElementById(id);
}

function show_toast(message, is_error) {
	var toast = document.createElement('div');
	toast.className = 'toast' + (is_error ? ' error' : '');
	toast.textContent = message;
	byId('toast_region').appendChild(toast);
	setTimeout(function () { toast.remove(); }, 3200);
}

/* ── The position ──────────────────────────────────────────────────────── */

function position_valid() {
	return latitude != null && longitude != null &&
		latitude >= -90 && latitude <= 90 && longitude >= -180 && longitude < 180;
}

function finite_or_null(value) {
	return typeof value === 'number' && isFinite(value) ? value : null;
}

/* A new position from outside the fields: the map, a link, My Position. */
function set_lat_long(lat, lon) {
	latitude = lat;
	longitude = lon;
	show_angles('lat');
	show_angles('long');
	show_map_marker(lat, lon);
	show_grid('rt90');
	show_grid('sweref99');
}

/* An axis ('lat' or 'long') in its three fields, lat_dd, lat_dm, lat_dms
   and the like, all but the one being typed in. */
function show_angles(axis, except) {
	var value = axis === 'lat' ? latitude : longitude;
	['dd', 'dm', 'dms'].forEach(function (format) {
		var field = byId(axis + '_' + format);
		if (field !== except) field.value = format_angle(value, axis, format);
	});
}

/* A grid panel: its pair, and its flag when the position is outside the
   selected zone and the zone is shown. flag_only leaves the pair as it is
   being typed. */
function show_grid(grid, flag_only) {
	var g = GRIDS[grid], projection = byId(g.select).value, valid = position_valid();
	if (!flag_only) {
		var pair = valid ? to_grid(projection, latitude, longitude) : ['', ''];
		byId(g.fields[0]).value = pair[0];
		byId(g.fields[1]).value = pair[1];
	}
	var outside = valid && byId(g.toggle).checked &&
		!point_in_zone_bounds(get_zone_bounds(projection), latitude, longitude);
	byId(grid).classList.toggle('out-of-zone', outside);
}

/* A number as typed, pasted or read from a list: a decimal comma reads as a
   point, and a space between groups of three digits, as in 6 580 822, is
   left out. NaN for text that is not a number - a space anywhere else makes
   it none - and for an empty or missing cell (not 0). */
function read_number(text) {
	var t = String(text == null ? '' : text).trim();
	if (/\s/.test(t)) {
		if (!/^[+-]?\d{1,3}(\s\d{3})+([.,]\d*)?$/.test(t)) return NaN;
		t = t.replace(/\s/g, '');
	}
	t = t.replace(',', '.');
	return t === '' ? NaN : Number(t);
}

/* Typing, pasting or dropping text into an angle field. */
function angle_typed(event, field) {
	var axis = field.id.split('_')[0];
	var value = parse_angle(field.value, axis, field.id.split('_')[1]);
	if (axis === 'lat') latitude = value;
	else longitude = value;
	show_angles(axis, field);
	show_grid('rt90');
	show_grid('sweref99');
	show_map_marker(latitude, longitude);
}

/* Leaving an angle field writes what it was read as. */
function angle_left(event, field) {
	show_angles(field.id.split('_')[0]);
}

function grid_typed(event, field) {
	var grid = field.closest('.proj-card').id, g = GRIDS[grid];
	var a = read_number(byId(g.fields[0]).value), b = read_number(byId(g.fields[1]).value);
	var ll = Number.isFinite(a) && Number.isFinite(b) ? to_latlon(byId(g.select).value, a, b) : [null, null];
	latitude = finite_or_null(ll[0]);
	longitude = finite_or_null(ll[1]);
	show_angles('lat');
	show_angles('long');
	show_grid(grid === 'rt90' ? 'sweref99' : 'rt90');
	show_grid(grid, true);
	show_map_marker(latitude, longitude);
}

/* A grid's zone outline on the map, while its Show zone box is ticked. */
function show_zone(grid) {
	var g = GRIDS[grid];
	show_zone_outline(grid, byId(g.toggle).checked ? byId(g.select).value : null);
}

/* Another projection chosen, or Show zone ticked or cleared. */
function grid_changed(event, control) {
	var grid = control.closest('.proj-card').id;
	show_zone(grid);
	show_grid(grid);
}

/* ── Links ─────────────────────────────────────────────────────────────── */

function has_option(select, value) {
	return Array.from(select.options).some(function (o) { return o.value === value; });
}

/* The links of the converter this page grew out of: ?latlong=LAT,LON,
   ?rt90=X,Y (in RT 90 2.5 gon V, the national grid; the link names no
   zone) and ?sweref99tm=N,E. */
function legacy_position(q) {
	function pair(name) {
		var parts = (q.get(name) || '').split(',');
		if (parts.length !== 2) return null;
		var a = parseFloat(parts[0]), b = parseFloat(parts[1]);
		return isFinite(a) && isFinite(b) ? [a, b] : null;
	}
	var p = pair('latlong');
	if (!p && (p = pair('rt90'))) p = to_latlon('rt90_2.5_gon_v', p[0], p[1]);
	else if (!p && (p = pair('sweref99tm'))) p = to_latlon('sweref_99_tm', p[0], p[1]);
	return p && Math.abs(p[0]) <= 90 && Math.abs(p[1]) <= 180 ? p : null;
}

/*
  Where a link opens the page: ?lat=&lon=&zoom=&rt90=&sweref=, as Copy link
  writes it, or an older link. What is missing or not valid is the default.
*/
function read_link(search) {
	var q = new URLSearchParams(search);
	var place = { lat: DEFAULT_PLACE.lat, lon: DEFAULT_PLACE.lon, rt90: null, sweref: null };
	var legacy = q.has('lat') || q.has('lon') ? null : legacy_position(q);
	if (legacy) {
		place.lat = legacy[0];
		place.lon = legacy[1];
	} else {
		var lat = Number(q.get('lat')), lon = Number(q.get('lon'));
		if (q.has('lat') && Number.isFinite(lat) && Math.abs(lat) <= 90) place.lat = lat;
		if (q.has('lon') && Number.isFinite(lon) && Math.abs(lon) <= 180) place.lon = lon;
	}
	var zoom = q.has('zoom') ? Number(q.get('zoom')) : DEFAULT_PLACE.zoom;
	place.zoom = Math.min(18, Math.max(3, Number.isFinite(zoom) ? zoom : DEFAULT_PLACE.zoom));
	if (has_option(byId('proj_rt90'), q.get('rt90'))) place.rt90 = q.get('rt90');
	if (has_option(byId('proj_sweref99'), q.get('sweref'))) place.sweref = q.get('sweref');
	return place;
}

/* A link to the page as it is: the position (if there is one), both
   projections and the zoom. Other parameters stay. */
function link_here() {
	var u = new URL(location.href), q = u.searchParams;
	q.delete('latlong');
	q.delete('sweref99tm');
	if (Number.isFinite(latitude) && Number.isFinite(longitude)) {
		q.set('lat', latitude.toFixed(6));
		q.set('lon', longitude.toFixed(6));
	} else {
		q.delete('lat');
		q.delete('lon');
	}
	q.set('rt90', byId('proj_rt90').value);
	q.set('sweref', byId('proj_sweref99').value);
	q.set('zoom', map_zoom());
	return u;
}

async function copy_share_link() {
	try {
		var u = link_here();
		history.replaceState(null, '', u);
		await navigator.clipboard.writeText(u.href);
		show_toast('Shareable link copied.');
	} catch (err) {
		show_toast('Could not copy the link.', true);
	}
}

/* ── My Position ───────────────────────────────────────────────────────── */

function use_my_position() {
	var button = byId('my_position_btn');
	if (!window.isSecureContext) { show_toast('Location requires HTTPS or localhost.', true); return; }
	if (!navigator.geolocation) { show_toast('Geolocation is not supported by this browser.', true); return; }
	button.disabled = true;
	button.setAttribute('aria-busy', 'true');
	show_toast('Requesting your position…');
	function done() {
		button.disabled = false;
		button.removeAttribute('aria-busy');
	}
	navigator.geolocation.getCurrentPosition(function (position) {
		var c = position.coords;
		set_lat_long(c.latitude, c.longitude);
		map_set_view(c.latitude, c.longitude, 15);
		show_toast('Position updated' + (Number.isFinite(c.accuracy)
			? ' (accuracy about ' + Math.round(c.accuracy) + ' m).' : '.'));
		done();
	}, function (error) {
		show_toast(GEOLOCATION_ERRORS[error.code] || 'Could not determine your position.', true);
		done();
	}, { enableHighAccuracy: true, timeout: 12000, maximumAge: 30000 });
}

/* ── Help text ─────────────────────────────────────────────────────────── */

function toggle_info() {
	var button = byId('info_button');
	var show = !button.classList.contains('active');
	button.classList.toggle('active', show);
	button.setAttribute('aria-expanded', String(show));
	document.querySelector('.proj-container').classList.toggle('help-open', show);
}

/* ── Remembered settings: the controls marked data-remember ───────────── */

function save_preferences() {
	try {
		var data = {};
		document.querySelectorAll('[data-remember]').forEach(function (el) { data[el.id] = el.value; });
		localStorage.setItem(PREFERENCES_KEY, JSON.stringify(data));
	} catch (err) {
		ignoreFailure('proj:writeStoredState', err);
	}
}

function load_preferences() {
	try {
		var data = JSON.parse(localStorage.getItem(PREFERENCES_KEY) || '{}');
		Object.keys(data).forEach(function (id) {
			var el = byId(id);
			if (el && el.hasAttribute('data-remember') && has_option(el, data[id])) el.value = data[id];
		});
	} catch (err) {
		ignoreFailure('proj:readStoredState', err);
	}
}

/* ── Start ─────────────────────────────────────────────────────────────── */

/*
  The names the page's controls declare in their data-on-* attributes. Each
  is looked up when it fires rather than now, as in rb-actions.js, so a name
  stands for whatever global has it at the time (test-actions.py puts a spy
  in its place).
*/
registerActions(Object.fromEntries([
	/* The position */
	'angle_typed', 'angle_left', 'grid_typed', 'grid_changed',
	/* The map's toolbar */
	'map_zoom_in', 'map_zoom_out', 'map_toggle_layer', 'use_my_position', 'copy_share_link',
	'addPositionToBulk', 'toggle_info',
	/* Bulk conversion */
	'bulkClearResults', 'bulkFromChanged', 'bulkSwapProjections', 'buildImportModel',
	'bulkInputChanged', 'bulkInputKey',
	'bulkConvert', 'bulkInsertExample', 'bulkOpenFilePicker', 'bulkLoadFile', 'bulkCopyResult',
	'bulkDownload', 'bulkClear', 'bulkCancel', 'renderResultsTable', 'bulkDownloadValid',
	'bulkShowResult', 'runSelfTests'
].map(function (name) {
	return [name, function (event, element) { return window[name](event, element); }];
})));

/* The remembered settings first, then a link's projections over them, so a
   link shows what it was copied with; the outlines are drawn for both. */
function proj_init() {
	load_preferences();
	var place = read_link(location.search);
	if (place.rt90) byId('proj_rt90').value = place.rt90;
	if (place.sweref) byId('proj_sweref99').value = place.sweref;
	map_init(place.lat, place.lon, place.zoom, set_lat_long);
	show_zone('rt90');
	show_zone('sweref99');
	set_lat_long(place.lat, place.lon);
	initBulkDrop();
	document.addEventListener('change', function (event) {
		if (event.target.closest && event.target.closest('[data-remember]')) save_preferences();
	});
}
