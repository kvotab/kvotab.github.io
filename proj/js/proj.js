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
   fields, the RT 90 and SWEREF 99 panels with what they say about the zones,
   and the marker on the map. Also the positions there were before it, the
   link that opens the page where it is and the ones that open other maps
   there, My position, the settings the page remembers, the menus, and the
   page's start, at the end of this file.

   Grown from latlong.js of Arnold Andreasson's coordinate converter, hence
   the notice above. The box at the top is in proj-find.js, the list in
   proj-bulk.js, the map in proj-map.js, the grids and their zones in
   proj-grids.js, and what reads text as numbers in proj-read.js.
   ========================================================================== */

/* The position, in decimal degrees (SWEREF 99, or WGS 84 alike); null while
   the field being typed in holds none. */
var latitude = null;
var longitude = null;

/* The positions before this one, the latest last, for Previous. They are the
   page's while it is open, and kept nowhere. */
var earlier = [];
var EARLIER_KEPT = 100;

/* The field being typed in, from its first change until it is left. */
var typing_in = null;

/* How many times somebody has chosen a position, or begun to write one. An
   answer that was on its way meanwhile, of the device or of a search, is to a
   question that no longer holds, and would take away what came after it. */
var positions_chosen = 0;

/* The position before the last click on the map, for a double-click to give
   back. */
var picked = null;

/* The two grid panels; a panel's id is its grid's name. */
var GRIDS = {
	rt90: { select: 'proj_rt90', toggle: 'rt90_show_zone', fields: ['x_rt90', 'y_rt90'] },
	sweref99: { select: 'proj_sweref99', toggle: 'sweref99_show_zone', fields: ['n_sweref99', 'e_sweref99'] }
};

/* Where the page opens without a link: Stockholm. */
var DEFAULT_PLACE = { lat: 59.329323, lon: 18.068581, zoom: 12 };

var PREFERENCES_KEY = 'kvot-proj-preferences-v2';

var GEOLOCATION_ERRORS = {
	1: 'The browser may not tell this page where you are. Allow it for this site, and try again.',
	2: 'Your device cannot tell where it is right now.',
	3: 'Your device did not tell where it is in time. Try again.'
};

function byId(id) {
	return document.getElementById(id);
}

function show_toast(message, is_error) {
	var toast = document.createElement('div');
	toast.className = 'toast' + (is_error ? ' error' : '');
	toast.textContent = message;
	byId('toast_region').appendChild(toast);
	/* Long enough to be read: a line of words longer than a few of them. */
	setTimeout(function () { toast.remove(); }, Math.max(3200, 70 * message.length));
}

/* Text on the clipboard, and what was said about it: said, or that the
   browser would not. */
function copy_text(text, said) {
	return navigator.clipboard.writeText(text).then(function () {
		show_toast(said);
		return true;
	}, function () {
		show_toast('The browser did not let the page copy.', true);
		return false;
	});
}

/* ── The position ──────────────────────────────────────────────────────── */

function position_valid() {
	return latitude != null && longitude != null && on_earth(latitude, longitude);
}

/* A new position from outside the fields: the map, the box at the top, the
   list, the device. What was said under the box was about the one before.
   follow is show_map_marker's. */
function set_lat_long(lat, lon, follow) {
	no_more_answers();
	if (lat !== latitude || lon !== longitude) keep_position();
	show_position(lat, lon, follow);
	find_say('');
}

function no_more_answers() {
	positions_chosen++;
	stop_asking();
}

/* The position in the fields and on the map. follow is show_map_marker's. */
function show_position(lat, lon, follow) {
	latitude = lat;
	longitude = lon;
	show_angles('lat');
	show_angles('long');
	show_grid('rt90');
	show_grid('sweref99');
	show_map_marker(lat, lon, follow);
}

/* An axis ('lat' or 'long') in its three fields, lat_dd, lat_dm, lat_dms
   and the like, all but the one being typed in. */
function show_angles(axis, except) {
	var value = axis === 'lat' ? latitude : longitude;
	['dd', 'dm', 'dms'].forEach(function (format) {
		var field = byId(axis + '_' + format);
		if (field === except) return;
		field.value = format_angle(value, axis, format);
		field.removeAttribute('aria-invalid');
	});
}

/* A grid panel: its pair, its flag when the position is outside the selected
   zone and the zone is shown, and what it says about the zones. The pair is
   empty where the grid does not reach. as_typed leaves it as it was typed. */
function show_grid(grid, as_typed) {
	var g = GRIDS[grid], projection = byId(g.select).value, valid = position_valid();
	if (!as_typed) {
		var pair = valid && grid_at(projection, latitude, longitude);
		g.fields.map(byId).forEach(function (field, i) {
			field.value = pair ? pair[i].toFixed(3) : '';
			field.removeAttribute('aria-invalid');
		});
	}
	var outside = valid && byId(g.toggle).checked &&
		!point_in_zone_bounds(get_zone_bounds(projection), latitude, longitude);
	byId(grid).classList.toggle('out-of-zone', outside);
	show_note(grid);
}

/* The line under a grid's pair: which zone is the local one where the
   position is, with a button that chooses it; or why the numbers typed there
   are no position, once they are left. */
function show_note(grid) {
	var projection = byId(GRIDS[grid].select).value, national = grid_params(projection).national;
	var words = '', zone = null;
	if (position_valid()) {
		var zones = zones_at(latitude, longitude);
		zone = zones && zones[grid];
		if (!grid_at(projection, latitude, longitude)) words = 'Too far from Sweden for this grid.';
		else if (!zones) words = 'Outside Sweden.';
		else if (zone === projection) words = national ? 'The national grid, and the local zone here.' : 'The local zone here.';
		else if (zone) words = (national ? '' : 'Outside this zone. ') + 'The local zone here is ' + grid_name(zone) + '.';
		else words = national ? 'The national grid.' : 'Outside this zone.';
	} else if (byId(grid).querySelector('[aria-invalid]')) {
		words = pair_error(grid) + '.';
	}
	var note = byId(grid + '_note'), button = note.querySelector('button');
	note.querySelector('.note-words').textContent = words;
	note.querySelector('.note-epsg').textContent = 'EPSG:' + grid_params(projection).epsg;
	button.hidden = !zone || zone === projection;
	button.dataset.projection = zone || '';
}

/* ── Typed and pasted ──────────────────────────────────────────────────── */

/* A field's first change since it was entered: the position there was is one
   to go back to, and what was said of it under the box no longer holds. */
function typing(field) {
	no_more_answers();
	if (typing_in === field) return;
	close_find_list();
	typing_in = field;
	keep_position();
	find_say('');
}

function was_pasted(event) {
	return event.inputType === 'insertFromPaste' || event.inputType === 'insertFromDrop';
}

/* A whole position in a field, in any notation, is the page's: pasted, at
   once; typed, when the field is left. Whether it was one. */
function whole_position(field) {
	var found = read_position(field.value, chosen_grids());
	if (!found || found.lat === undefined) return false;
	take_reading(found);
	return true;
}

/* Typing, pasting or dropping text into an angle field. What is pasted may
   be in another of the notations than the field's, or be both coordinates. */
function angle_typed(event, field) {
	var axis = field.id.split('_')[0];
	var value = parse_angle(field.value, axis, field.id.split('_')[1]);
	if (value === null && was_pasted(event)) {
		value = read_angle(field.value, axis);
		if (value === null && whole_position(field)) return;
	}
	typing(field);
	take_angle(axis, value, field);
	if (value === null && was_pasted(event)) angle_left(event, field);
}

/* An axis's new value, from one of its fields. */
function take_angle(axis, value, field) {
	if (axis === 'lat') latitude = value;
	else longitude = value;
	field.removeAttribute('aria-invalid');
	show_angles(axis, field);
	show_grid('rt90');
	show_grid('sweref99');
	show_map_marker(latitude, longitude, 'typing');
}

/* Whether it is the window that was left, for the numbers in another one,
   and not the field: what is half typed in it is not to be written out. */
function window_left(event, field) {
	return document.activeElement === field && (event.type === 'blur' || !document.hasFocus());
}

/* Leaving an angle field, or Enter in it, writes what it was read as. What is
   nothing in the field's own notation may be written in another of them; and
   what is nothing in any stays as it was typed, to be put right, with a red
   edge, and the line under the box says what is wrong. */
function angle_left(event, field) {
	if (window_left(event, field)) return;
	var axis = field.id.split('_')[0], lat = axis === 'lat';
	typing_in = null;
	if ((lat ? latitude : longitude) === null) {
		if (!field.value.trim()) return;
		var value = read_angle(field.value, axis), number = read_number(field.value);
		if (value === null) {
			if (whole_position(field)) return;
			field.setAttribute('aria-invalid', 'true');
			find_say((Math.abs(number) > ANGLE_AXES[axis].max ? no_place('wgs84_dd', lat ? number : 0, number)
				: coordinate_error(field.value, lat ? 'Latitude' : 'Longitude')) + '.', true);
			return;
		}
		take_angle(axis, value, field);
	}
	show_angles(axis);
}

function grid_typed(event, field) {
	if (was_pasted(event) && whole_position(field)) return;
	typing(field);
	take_pair(field.closest('.proj-card').id);
	if (!position_valid() && was_pasted(event)) grid_left(event, field);
}

/* The numbers in a grid's panel, NaN for what is none. */
function typed_pair(grid) {
	return GRIDS[grid].fields.map(function (id) { return read_number(byId(id).value); });
}

/* The position that they are, or none. */
function take_pair(grid) {
	var pair = typed_pair(grid);
	var ll = pair.every(Number.isFinite) ? place_at(byId(GRIDS[grid].select).value, pair[0], pair[1]) : null;
	latitude = ll ? ll[0] : null;
	longitude = ll ? ll[1] : null;
	GRIDS[grid].fields.forEach(function (id) { byId(id).removeAttribute('aria-invalid'); });
	show_angles('lat');
	show_angles('long');
	show_grid(grid === 'rt90' ? 'sweref99' : 'rt90');
	show_grid(grid, true);
	show_map_marker(latitude, longitude, 'typing');
}

/* The same for a grid's field, whose panel has a line of its own to say it
   on. A number with none beside it yet is not wrong. */
function grid_left(event, field) {
	if (window_left(event, field)) return;
	var grid = field.closest('.proj-card').id, valid = position_valid(), read = typed_pair(grid).map(Number.isFinite);
	typing_in = null;
	if (!valid) {
		var wrong = GRIDS[grid].fields.map(byId).filter(function (f, i) {
			return f.value.trim() && (!read[i] || read[1 - i]);
		});
		if (wrong.includes(field) && whole_position(field)) return;
		wrong.forEach(function (f) { f.setAttribute('aria-invalid', 'true'); });
	}
	show_grid(grid, !valid);
}

/* Why the numbers in a grid's panel are no position. */
function pair_error(grid) {
	var projection = byId(GRIDS[grid].select).value, pair = typed_pair(grid);
	var fields = GRIDS[grid].fields.map(byId);
	var bad = fields.findIndex(function (field, i) { return field.value.trim() && !Number.isFinite(pair[i]); });
	return bad < 0 ? no_place(projection, pair[0], pair[1]) : coordinate_error(fields[bad].value, axis_names(projection)[bad]);
}

/* ── The grids' zones ──────────────────────────────────────────────────── */

function chosen_grids() {
	return { rt90: byId('proj_rt90').value, sweref99: byId('proj_sweref99').value };
}

/* A grid's zone outline on the map, while its Show zone box is ticked. */
function show_zone(grid) {
	var g = GRIDS[grid];
	show_zone_outline(grid, byId(g.toggle).checked ? byId(g.select).value : null);
}

/* Another projection chosen, or Show zone ticked or cleared. What was typed in
   the panel and is no position stays there; and numbers that are none in one
   grid may be one in another. */
function show_choice(grid) {
	show_zone(grid);
	if (!position_valid() && byId(grid).querySelector('[aria-invalid]')) {
		take_pair(grid);
		grid_left({}, byId(GRIDS[grid].fields[0]));
	} else {
		show_grid(grid, !position_valid());
	}
}

function grid_changed(event, control) {
	show_choice(control.closest('.proj-card').id);
}

/* A zone chosen for the user, in the panel it belongs to. */
function choose_zone(projection) {
	var grid = rt90_zones[projection] ? 'rt90' : 'sweref99', select = byId(GRIDS[grid].select);
	if (select.value === projection) return;
	select.value = projection;
	show_choice(grid);
	save_preferences();
}

function use_zone(event, button) {
	choose_zone(button.dataset.projection);
	button.closest('.proj-card').querySelector('select').focus();
}

/* Whole zone: its outline shown, and all of it in view. */
function see_zone(event, button) {
	var grid = button.closest('.proj-card').id;
	byId(GRIDS[grid].toggle).checked = true;
	show_choice(grid);
	map_show_zone(grid);
}

/* A pair, copied as its fields show it: it can be pasted back into any of
   them, and into most maps. */
function copy_pair(event, button) {
	var values = Array.from(button.parentNode.querySelectorAll('input[type="text"]'), function (field) { return field.value.trim(); });
	if (!position_valid() || !values.every(Boolean)) {
		show_toast('There is no position to copy.', true);
		return;
	}
	copy_text(values.join(', '), 'Copied ' + values.join(', '));
}

/* ── On the map ────────────────────────────────────────────────────────── */

/* What the map tells the page (map_init). */
var MAP_EVENTS = {
	/* A place clicked on is in view, and stays where it is in it. */
	pick: function (lat, lon) {
		picked = { lat: latitude, lon: longitude, earlier: earlier.length };
		set_lat_long(lat, lon, 'stay');
	},
	/* The click was the first of a double-click, which zooms: as before it,
	   and the view left to the zoom. */
	unpick: function () {
		earlier.length = Math.min(earlier.length, picked.earlier);
		show_back();
		show_position(picked.lat, picked.lon, 'stay');
	},
	drag: function (lat, lon) {
		typing('marker');
		latitude = lat;
		longitude = lon;
		show_angles('lat');
		show_angles('long');
		show_grid('rt90');
		show_grid('sweref99');
	},
	drop: function (lat, lon) {
		MAP_EVENTS.drag(lat, lon);
		typing_in = null;
	},
	pin: function (index) { bulkPinPressed(index); },
	pointer: function (lat, lon) {
		var pair = grid_at(byId('proj_sweref99').value, lat, lon);
		return lat.toFixed(5) + ', ' + lon.toFixed(5) +
			(pair ? ' \u00b7 N ' + pair[0].toFixed(0) + ', E ' + pair[1].toFixed(0) : '');
	}
};

/* ── Positions before this one ─────────────────────────────────────────── */

/* The position there is, kept before another takes its place. */
function keep_position() {
	if (!position_valid()) return;
	var last = earlier[earlier.length - 1];
	if (last && last[0] === latitude && last[1] === longitude) return;
	earlier.push([latitude, longitude]);
	if (earlier.length > EARLIER_KEPT) earlier.shift();
	show_back();
}

function show_back() {
	byId('position_back').disabled = !earlier.length;
}

/* Previous: the position before this one, and so on back. */
function position_back() {
	var before;
	do {
		before = earlier.pop();
	} while (before && before[0] === latitude && before[1] === longitude);
	/* The button has the keyboard: a disabled one would drop it. */
	if (!earlier.length) byId('position_back').blur();
	show_back();
	if (!before) return;
	no_more_answers();
	show_position(before[0], before[1]);
	find_say('');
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
	if (!p && (p = pair('rt90'))) p = place_at('rt90_2.5_gon_v', p[0], p[1]);
	else if (!p && (p = pair('sweref99tm'))) p = place_at('sweref_99_tm', p[0], p[1]);
	return p && on_earth(p[0], p[1]) ? p : null;
}

/* A number in the link, NaN for one that is not there or is empty. */
function link_number(q, name) {
	var text = (q.get(name) || '').trim();
	return text === '' ? NaN : Number(text);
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
		var lat = link_number(q, 'lat'), lon = link_number(q, 'lon');
		if (Math.abs(lat) <= 90) place.lat = lat;
		if (Math.abs(lon) <= 180) place.lon = lon;
	}
	var zoom = link_number(q, 'zoom');
	place.zoom = Math.min(KVOT.TILE_MAX_ZOOM, Math.max(3, Number.isFinite(zoom) ? zoom : DEFAULT_PLACE.zoom));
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

/* The position on other maps: Google's address for one is its documented
   one, OpenStreetMap's and Lantmäteriet's are those their own pages use.
   Lantmäteriet's map covers Sweden and takes SWEREF 99 TM. */
var OTHER_MAPS = {
	google: function (lat, lon) {
		return 'https://www.google.com/maps/search/?api=1&query=' + lat.toFixed(6) + '%2C' + lon.toFixed(6);
	},
	osm: function (lat, lon) {
		var at = lat.toFixed(6), on = lon.toFixed(6), zoom = Math.round(Math.min(19, Math.max(map_zoom() || 0, PLACE_ZOOM)));
		return 'https://www.openstreetmap.org/?mlat=' + at + '&mlon=' + on + '#map=' + zoom + '/' + at + '/' + on;
	},
	lantmateriet: function (lat, lon) {
		if (!in_sweden(lat, lon)) return null;
		var pair = to_grid('sweref_99_tm', lat, lon);
		return 'https://minkarta.lantmateriet.se/plats/3006/v2.0/?e=' + pair[1].toFixed(0) + '&n=' + pair[0].toFixed(0) +
			'&z=11&mapprofile=karta';
	}
};

/* The menu of other maps as it opens: each to the position there is. */
function show_other_maps() {
	document.querySelectorAll('#open_menu [data-map]').forEach(function (link) {
		var address = position_valid() ? OTHER_MAPS[link.dataset.map](latitude, longitude) : null;
		link.hidden = !address;
		if (address) link.href = address;
	});
	byId('open_none').hidden = position_valid();
}

/* ── My position ───────────────────────────────────────────────────────── */

function use_my_position() {
	var button = byId('my_position_btn'), asking = 'Asking your device where it is\u2026';
	if (!window.isSecureContext) { find_say('A page may ask for your position over HTTPS only.', true); return; }
	if (!navigator.geolocation) { find_say('This browser cannot tell where you are.', true); return; }
	button.disabled = true;
	button.setAttribute('aria-busy', 'true');
	no_more_answers();
	close_find_list();
	var asked = positions_chosen;
	find_say(asking);
	/* Whether the answer is still wanted: it can take many seconds. */
	function done() {
		button.disabled = false;
		button.removeAttribute('aria-busy');
		if (asked === positions_chosen) return true;
		if (byId('find_status').textContent === asking) find_say('');
		return false;
	}
	navigator.geolocation.getCurrentPosition(function (position) {
		if (!done()) return;
		var c = position.coords;
		go_to(c.latitude, c.longitude, 15);
		draw_accuracy(c.accuracy);
		find_say(Number.isFinite(c.accuracy)
			? 'Your position, to within about ' + Math.max(1, Math.round(c.accuracy)).toLocaleString('en') + ' m.' : 'Your position.');
	}, function (error) {
		if (done()) find_say(GEOLOCATION_ERRORS[error.code] || 'Your position could not be found.', true);
	}, { enableHighAccuracy: true, timeout: 12000, maximumAge: 30000 });
}

/* ── Menus ─────────────────────────────────────────────────────────────── */

/*
  A menu is a popover: the browser opens it by its button and shuts it at a
  press elsewhere or Escape. Here it is put under its button, right edges
  together, or above it where the window has no room below; its first choice
  takes the keyboard and the arrow keys go through the rest; and a choice
  shuts it, but for one that is ticked, and so does its button scrolling away
  from it.
*/
function init_menus() {
	var menus = Array.from(document.querySelectorAll('.menu[popover]')), opened_at = 0;
	function button_of(menu) {
		return document.querySelector('[popovertarget="' + menu.id + '"]');
	}
	function choices(menu) {
		return Array.from(menu.querySelectorAll('[role^="menuitem"]')).filter(function (item) { return !item.hidden; });
	}
	menus.forEach(function (menu) {
		var button = button_of(menu);
		menu.addEventListener('beforetoggle', function (event) {
			if (event.newState !== 'open') return;
			if (menu.dataset.opening) window[menu.dataset.opening]();
			var at = button.getBoundingClientRect();
			menu.style.top = Math.round(at.bottom + 4) + 'px';
			menu.style.right = Math.max(4, Math.round(document.documentElement.clientWidth - at.right)) + 'px';
			opened_at = at.top;
		});
		menu.addEventListener('toggle', function (event) {
			button.setAttribute('aria-expanded', String(event.newState === 'open'));
			if (event.newState !== 'open') return;
			var box = menu.getBoundingClientRect(), width = document.documentElement.clientWidth;
			if (box.bottom > window.innerHeight - 4) {
				menu.style.top = Math.max(4, Math.round(button.getBoundingClientRect().top - 4 - box.height)) + 'px';
			}
			if (box.left < 4) menu.style.right = Math.max(4, Math.round(width - 4 - box.width)) + 'px';
			if (choices(menu)[0]) choices(menu)[0].focus({ preventScroll: true });
		});
		menu.addEventListener('click', function (event) {
			var item = event.target.closest('[role^="menuitem"]');
			if (item && item.getAttribute('role') !== 'menuitemcheckbox') menu.hidePopover();
		});
		menu.addEventListener('keydown', function (event) {
			var items = choices(menu), at = items.indexOf(document.activeElement);
			var to = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: items.length - 1 }[event.key];
			if (to === undefined || !items.length) return;
			event.preventDefault();
			items[(to + items.length) % items.length].focus();
		});
	});
	document.addEventListener('scroll', function () {
		menus.forEach(function (menu) {
			if (menu.matches(':popover-open') && Math.abs(button_of(menu).getBoundingClientRect().top - opened_at) > 8) menu.hidePopover();
		});
	}, true);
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
	/* The box at the top */
	'find_typed', 'find_key', 'find_go', 'find_list_key', 'use_my_position',
	/* The position */
	'angle_typed', 'angle_left', 'grid_typed', 'grid_left', 'grid_changed', 'use_zone', 'see_zone', 'copy_pair',
	/* The map and what stands under it */
	'map_zoom_in', 'map_zoom_out', 'map_centre', 'map_toggle_layer', 'position_back', 'copy_share_link',
	'addPositionToBulk',
	/* The list */
	'bulkFromChanged', 'bulkToChanged', 'bulkSwapProjections', 'bulkReadingChanged', 'bulkUseSource',
	'bulkInputChanged', 'bulkInputLeft', 'bulkInputKey', 'bulkWritingChanged',
	'bulkConvert', 'bulkInsertExample', 'bulkOpenFilePicker', 'bulkLoadFile', 'bulkClear', 'bulkPutBack',
	'bulkCopyResult', 'bulkSaveAs', 'bulkLeaveOutErrors', 'bulkCancel', 'renderResultsTable',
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
	map_init(place.lat, place.lon, place.zoom, MAP_EVENTS);
	show_zone('rt90');
	show_zone('sweref99');
	show_position(place.lat, place.lon);
	KvotInfo.setup({ topics: INFO_TOPICS });
	init_menus();
	init_find();
	initBulk();
	document.addEventListener('change', function (event) {
		if (event.target.closest && event.target.closest('[data-remember]')) save_preferences();
	});
}
