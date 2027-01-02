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
   COORDINATE MAP  (proj.html)

   The Leaflet map beside the converter: the street and satellite layers,
   the marker at the position, the outline of each selected zone, and the
   pins of a bulk conversion. It only draws. What a click on the map, a
   marker dragged or a pin pressed means is the page's business: proj.js
   hands map_init() a function for each.

   Leaflet is loaded here, once the page has started, so nothing on the page
   waits for it. Until it has come, and for good if it never does, the map's
   box says so, and the functions below note what the map is to show
   (map_wants); the map opens on that when it is made.

   Grown from map.js of Arnold Andreasson's coordinate converter, hence the
   notice above; the zone tables it drew from are in proj-grids.js.
   ========================================================================== */

var map = null;

/* The base layers, and which of them is on the map. */
var map_layers = null;

var map_marker = null;
var map_circle = null;
var zone_layers = { rt90: null, sweref99: null };
var bulk_pins = null;

/* What the map is to show, kept also while there is no map: the view last
   asked for (a centre and zoom, or corners to fit), the marker's position
   (null for none), how sure it is in metres (null where that is not known),
   each grid's zone, and the bulk pins. */
var map_wants = { view: null, marker: null, accuracy: null, zones: { rt90: null, sweref99: null }, pins: [] };

/* What the page does about the map, by event (map_init). */
var map_on = {};

/* The least zoom a place is shown at when the map goes to it. */
var PLACE_ZOOM = 12;

/* How long the map waits before it follows a position being typed. */
var FOLLOW_TYPING = 700;
var follow_timer = 0;

/* What the map is to do as soon as it can: go to the view last asked for, a
   function that takes it there, or else to the zoom that the buttons have
   asked for. Null when there is nothing to do. */
var view_wanted = null;
var zoom_wanted = null;

/* Whether the map is on its way to another zoom, by whatever means, and
   whether map_next is to be called in the next frame. */
var map_zooming = false;
var map_waking = false;

/* Pins for more rows than this stop the page for seconds while Leaflet makes
   a marker for each, and no one could read the map they make. */
var BULK_PIN_LIMIT = 2000;

/* Leaflet from the first of these that serves it. Both serve the npm
   package's own files, so one hash pins either copy. */
var LEAFLET_SOURCES = ['https://unpkg.com/leaflet@1.9.2/dist/', 'https://cdn.jsdelivr.net/npm/leaflet@1.9.2/dist/'];
var LEAFLET_INTEGRITY = {
	'leaflet.js': 'sha384-zrFQ4BIvCMUhUb6NKv9N6+lGhC7+M9l7lyLfVaa/dqQtK4PLTS6LZNvAyPJvls7U',
	'leaflet.css': 'sha384-kxXhFDZB0L84bBV/apPOb8zGC+fsQ1dBPpKXPUXc1zRymi4BaueVyC27iDDPdssp'
};

/*
  Leaflet's script and style sheet, each from the first source that serves
  it; settles when both are in, or when no source had one of them. They are
  read by fetch() and put in the page as text, because a <script> or <link>
  that fails to load is reported as a fault of the page (kvot-errors.js),
  where here it is only a reason to try the next source.
*/
function load_leaflet() {
	function read(url) {
		var name = url.slice(url.lastIndexOf('/') + 1);
		return fetch(url, { integrity: LEAFLET_INTEGRITY[name], mode: 'cors', credentials: 'omit' })
			.then(function (response) {
				if (!response.ok) throw new Error(url + ': HTTP ' + response.status);
				return response.text();
			});
	}
	var have_css = false;
	function from(i) {
		if (i === LEAFLET_SOURCES.length) return Promise.reject(new Error('Leaflet could not be loaded'));
		var base = LEAFLET_SOURCES[i];
		return Promise.allSettled([
			have_css ? null : read(base + 'leaflet.css').then(function (text) {
				var style = document.createElement('style');
				/* Its images are beside it, at the source. */
				style.textContent = text.replace(/url\(images\//g, 'url(' + base + 'images/');
				document.head.appendChild(style);
				have_css = true;
			}),
			typeof L !== 'undefined' ? null : read(base + 'leaflet.js').then(function (text) {
				var script = document.createElement('script');
				script.textContent = text + '\n//# sourceURL=' + base + 'leaflet.js\n';
				document.head.appendChild(script);
			})
		]).then(function (results) {
			results.forEach(function (r) { if (r.status === 'rejected') ignoreFailure('proj:leaflet', r.reason); });
			return have_css && typeof L !== 'undefined' ? undefined : from(i + 1);
		});
	}
	return from(0);
}

/* The map's own buttons, which do nothing without a map. */
function map_buttons_enabled(on) {
	document.querySelectorAll('.map-box button').forEach(function (button) { button.disabled = !on; });
}

/*
  Start the map at a position and zoom. A load that takes over a second is
  said in the map's box; one that fails is said there for good. on has the
  page's part:

    pick(lat, lon)     a click on the map
    unpick()           that click was the first of a double-click, which zooms
    drag(lat, lon)     the marker is being dragged
    drop(lat, lon)     ... and is let go there
    pin(index)         a pin of the list is pressed
    pointer(lat, lon)  the words for where the pointer is
*/
function map_init(lat, lon, zoom, on) {
	map_on = on;
	var container = document.getElementById('coord-map');
	map_wants.view = { center: [lat, lon], zoom: zoom };
	map_buttons_enabled(false);
	var note = null;
	function say(text) {
		if (!note) {
			note = document.createElement('p');
			note.className = 'map-note';
			note.setAttribute('role', 'status');
			container.appendChild(note);
		}
		note.textContent = text;
	}
	var slow = setTimeout(function () { say('Loading the map\u2026'); }, 1000);
	load_leaflet().then(function () {
		clearTimeout(slow);
		if (note) note.remove();
		map_make(container);
		map_buttons_enabled(true);
	}, function (err) {
		clearTimeout(slow);
		say('The map could not be loaded. Everything else on the page works without it.');
		ignoreFailure('proj:leaflet', err);
	});
}

/* The map, made when Leaflet has come, on what it is to show by then. */
function map_make(container) {
	map = L.map(container, { zoomControl: false, worldCopyJump: true });
	/* No link to Leaflet in the corner: it is a courtesy, which Leaflet's
	   licence does not ask of a page. The tiles' credits stay: Jawg's terms
	   and OpenStreetMap's want them in a corner of the map, always visible. */
	map.attributionControl.setPrefix(false);
	map_show_view(map_wants.view);
	/* The street layer is the site's (site.js), and follows its light/dark
	   switch, also while it is off the map. */
	map_layers = {
		street: KVOT.themedTileLayer({ attribution: KVOT.TILE_ATTRIBUTION, maxZoom: KVOT.TILE_MAX_ZOOM }),
		satellite: L.tileLayer(
			'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
			/* The sources the service itself names (its copyrightText). */
			{ maxZoom: 19, attribution: '&copy; Esri &mdash; Source: Esri, Vantor, Earthstar Geographics, and the GIS User Community' }),
		active: 'street'
	};
	map_layers.street.addTo(map);
	L.control.scale({ imperial: false }).addTo(map);
	map_marker = L.marker(map_wants.marker || map_wants.view.center || [0, 0],
		{ draggable: true, autoPan: true, alt: 'The position. Drag it to move the position.' });
	map_marker.on('dragstart', draw_accuracy.bind(null, null));
	map_marker.on('drag', function () { dragged(map_on.drag); });
	map_marker.on('dragend', function () { dragged(map_on.drop); });
	if (map_wants.marker) map_marker.addTo(map);
	draw_accuracy(map_wants.accuracy);
	/* The second click of a double-click is not a place: the first was taken
	   for one, and is given back when the double-click zooms the map. The
	   second comes within a second of the first by the clicks' own times (a
	   page with much to do hears of them later): or else its first was on
	   something that lies on the map. */
	var first = -Infinity, second = false;
	map.on('click', function (e) {
		var click = e.originalEvent, ll = e.latlng.wrap();
		second = click.detail > 1 && click.timeStamp - first < 1000;
		if (click.detail > 1) return;
		first = click.timeStamp;
		map_on.pick(ll.lat, ll.lng);
	});
	map.on('dblclick', function () {
		if (second) map_on.unpick();
		second = false;
	});
	map.on('zoomstart', function () { map_zooming = true; });
	map.on('zoomend', function () {
		map_zooming = false;
		map_wake();
	});
	map.on('mousemove', function (e) { show_pointer(e.latlng.wrap()); });
	map.on('mouseout', function () { show_pointer(null); });
	/* The map's box changes with the page around it - the fonts arriving, the
	   help text, the full window - and Leaflet notices only a change of the
	   window's size. Only a real change is passed on: invalidateSize() also
	   drops the exact centre the view was set to, and the observer's first
	   call, at observe(), comes with the size the map already has. */
	new ResizeObserver(function () {
		var size = map.getSize();
		if (container.clientWidth !== size.x || container.clientHeight !== size.y) map.invalidateSize();
	}).observe(container);
	draw_zone('rt90');
	draw_zone('sweref99');
	draw_bulk_pins();
}

/* Leaflet starts a zoom in the frame after the one it is asked for in, and
   drops any other view asked for while it zooms. So what is wanted waits for
   the next frame, in which a zoom that was about to start has started, and
   then for that zoom's end (zoomend). */
function map_go(there) {
	view_wanted = there;
	map_wake();
}

function map_wake() {
	if (!map_waking) requestAnimationFrame(map_next);
	map_waking = true;
}

function map_next() {
	map_waking = false;
	if (map_zooming) return;
	var there = view_wanted;
	view_wanted = null;
	if (there || zoom_wanted === map.getZoom()) zoom_wanted = null;
	if (there) there();
	else if (zoom_wanted !== null) zoom_about(zoom_wanted);
}

/* Corners are fitted clear of what lies on the map: its buttons at the top
   and the right, the scale and the credits at the bottom. */
function map_show_view(view) {
	if (view.corners) map.fitBounds(view.corners, { paddingTopLeft: [30, 66], paddingBottomRight: [66, 40], maxZoom: 15 });
	else map.setView(view.center, view.zoom);
}

/* Show a position at a zoom: on the map, or when the map comes. */
function map_set_view(lat, lon, zoom) {
	var view = map_wants.view = { center: [lat, lon], zoom: zoom };
	if (map) map_go(function () { map_show_view(view); });
}

/* The map's zoom, or the one it is to open at. */
function map_zoom() {
	if (map) return map.getZoom();
	return map_wants.view ? map_wants.view.zoom : null;
}

/* The zoom buttons zoom about the marker, which stays where it is on the
   screen, or about the middle when the marker is out of view. One pressed
   again on the way adds to where the map is going. */
function map_zoom_in() { zoom_by(1); }
function map_zoom_out() { zoom_by(-1); }

function zoom_by(step) {
	if (!map) return;
	var on_the_way = zoom_wanted !== null;
	var zoom = (on_the_way ? zoom_wanted : map.getZoom()) + step;
	zoom = Math.max(map.getMinZoom(), Math.min(map.getMaxZoom(), zoom));
	if (zoom === map.getZoom() && !on_the_way) return;
	zoom_wanted = zoom;
	map_wake();
}

function zoom_about(zoom) {
	var centre = map.getCenter(), marker = map_wants.marker && L.latLng(map_wants.marker);
	if (!marker || !map.getBounds().contains(marker)) marker = centre;
	/* As many pixels from the middle as it is now. Leaflet's setZoomAround
	   rounds them before it scales them up. */
	var off = map.project(centre).subtract(map.project(marker));
	map.setView(map.unproject(map.project(marker, zoom).add(off), zoom), zoom);
}

/* The map centred on the position, close enough to see where it is. */
function map_centre() {
	var marker = map_wants.marker;
	if (map && marker) map_go(function () { map.setView(marker, Math.max(map.getZoom(), PLACE_ZOOM)); });
}

/* The whole of a grid's zone in view. */
function map_show_zone(grid) {
	if (!map) return;
	/* Not with its central meridian, which is drawn through all of Sweden. */
	var zone = zone_layers[grid], bounds = L.latLngBounds([]);
	zone.eachLayer(function (layer) { if (layer !== zone.meridian) bounds.extend(layer.getBounds()); });
	if (!bounds.isValid()) bounds = zone.getBounds();
	map_go(function () { map.fitBounds(bounds, { padding: [12, 12] }); });
}

/* The button names the layer it switches to; its other label waits hidden. */
function map_toggle_layer() {
	if (!map) return;
	var showing = map_layers.active === 'street' ? 'satellite' : 'street';
	map.removeLayer(map_layers[map_layers.active]);
	map_layers[showing].addTo(map);
	map_layers.active = showing;
	/* It may not go as close as the other did. */
	zoom_by(0);
	var labels = document.querySelectorAll('#map_layer_btn [data-shows]');
	for (var i = 0; i < labels.length; i++) labels[i].hidden = labels[i].dataset.shows === showing;
}

/* The marker at a position; none for no position. The view stays where it is
   while the position is well inside it, and goes to one that is not: at once;
   when the typing rests, for follow 'typing'; or never, for 'stay'. */
function show_map_marker(lat, lon, follow) {
	var none = lat == null || lon == null || isNaN(lat) || isNaN(lon);
	map_wants.marker = none ? null : [lat, lon];
	draw_accuracy(null);
	clearTimeout(follow_timer);
	if (!map) {
		if (!none) map_wants.view = { center: [lat, lon], zoom: map_zoom() };
		return;
	}
	if (none) {
		map_marker.remove();
		return;
	}
	map_marker.setLatLng([lat, lon]);
	if (!map.hasLayer(map_marker)) map_marker.addTo(map);
	if (follow === 'typing') follow_timer = setTimeout(map_follow, FOLLOW_TYPING);
	else if (follow !== 'stay') map_follow();
}

function map_follow() {
	map_go(function () {
		if (map_wants.marker && !map.getBounds().pad(-0.05).contains(map_wants.marker)) map.panTo(map_wants.marker);
	});
}

/* The marker dragged, or let go: where it is, on the map's own copy of the
   world. The marker moves itself. */
function dragged(tell) {
	var ll = map_marker.getLatLng().wrap();
	map_wants.marker = [ll.lat, ll.lng];
	tell(ll.lat, ll.lng);
}

/* A circle about the marker as wide as the position is unsure, for one that
   the device gave; none for null. */
function draw_accuracy(metres) {
	map_wants.accuracy = Number.isFinite(metres) ? metres : null;
	if (map_circle) {
		map_circle.remove();
		map_circle = null;
	}
	if (map && map_wants.accuracy !== null && map_wants.marker) {
		map_circle = L.circle(map_wants.marker, { radius: metres, className: 'map-accuracy', interactive: false }).addTo(map);
	}
}

/* Where the pointer is, in the map's corner while it is over the map. */
function show_pointer(ll) {
	var box = document.getElementById('map_pointer');
	box.hidden = !ll;
	if (ll) box.textContent = map_on.pointer(ll.lat, ll.lng);
}

/* Decimal degrees as D°MM′SS.S″. */
function fmt_dms(deg) {
	var d = Math.floor(deg);
	var m = Math.floor((deg - d) * 60);
	var s = ((deg - d) * 60 - m) * 60;
	return d + '\u00b0' + (m < 10 ? '0' : '') + m + '\u2032' + s.toFixed(1) + '\u2033';
}

/* What a click on a zone's outline tells: the zone as it is defined and, for
   RT 90, how it is got from SWEREF 99 (proj-grids.js). */
function rt90_popup(zone) {
	return '<b>' + zone.name + '</b>' + (zone.national ? ' (national)' : '') +
		'<br>EPSG:' + zone.epsg +
		'<br>Central meridian: ' + fmt_dms(zone.bessel.central_meridian) + 'E' +
		'<br>Ellipsoid: Bessel 1841' +
		'<br>a = 6\u2009377\u2009397.155 m' +
		'<br>1/f = 299.1528128' +
		'<br>Scale factor: 1' +
		'<br>False northing: 0 m' +
		'<br>False easting: 1\u2009500\u2009000 m' +
		'<hr><small>' + (zone.national ? 'From SWEREF 99 by the direct projection' +
			'<br>Central meridian: 15\u00b048\u203222.624306\u2033E' +
			'<br>Ellipsoid: GRS 80' +
			'<br>Scale factor: ' + zone.scale +
			'<br>False northing: \u2212667.711 m' +
			'<br>False easting: 1\u2009500\u2009064.274 m'
			: 'From SWEREF 99 by way of 2.5 gon V') + '</small>';
}

function sweref99_popup(zone) {
	return '<b>' + zone.name + '</b>' + (zone.national ? ' (national)' : '') +
		'<br>EPSG:' + zone.epsg +
		'<br>Central meridian: ' + fmt_dms(zone.central_meridian) + 'E' +
		'<br>Ellipsoid: GRS 80' +
		'<br>a = 6\u2009378\u2009137 m' +
		'<br>1/f = 298.257222101' +
		'<br>Scale factor: ' + zone.scale +
		'<br>False northing: 0 m' +
		'<br>False easting: ' + zone.false_easting.toLocaleString('en') + ' m';
}

/* The part of a ring between two meridians, or null if under three points
   of it are. */
function clip_ring_to_strip(ring, west, east) {
	function clip_edge(poly, x, keep) {
		var out = [];
		var n = poly.length;
		for (var i = 0; i < n; i++) {
			var cur = poly[i];
			var nxt = poly[(i + 1) % n];
			var cur_in = keep === 'right' ? cur[1] >= x : cur[1] <= x;
			var nxt_in = keep === 'right' ? nxt[1] >= x : nxt[1] <= x;
			if (cur_in) out.push(cur);
			if (cur_in !== nxt_in) {
				var t = (x - cur[1]) / (nxt[1] - cur[1]);
				out.push([cur[0] + t * (nxt[0] - cur[0]), x]);
			}
		}
		return out;
	}
	var poly = clip_edge(ring.slice(), west, 'right');
	poly = clip_edge(poly, east, 'left');
	return poly.length >= 3 ? poly : null;
}

/*
  The outline of a grid's selected zone, or none for a null projection. grid
  is 'rt90' or 'sweref99'. The lines carry a class (zone-rt90, zone-rt90-cm,
  ...) and take their colour from proj.css, so they follow the light/dark
  switch with no redraw.

  The outline is what decides whether a point is in the zone. A national
  zone is Sweden's territory, solid: the land border, and at sea the
  maritime boundary (sweden_territory); a local RT 90 zone is the territory
  cut to its strip, dashed. A local SWEREF 99 zone is its municipalities,
  dashed, with their lakes and their sea out to the territorial limit, and
  dotted the economic zone beyond them that is nearest them
  (sweref99_zone_areas). The coast is the base map's: no line is drawn
  along it. The straight dashed line is the central meridian.
*/
function show_zone_outline(grid, projection) {
	map_wants.zones[grid] = projection;
	if (map) draw_zone(grid);
}

function draw_zone(grid) {
	if (zone_layers[grid]) {
		map.removeLayer(zone_layers[grid]);
		zone_layers[grid] = null;
	}
	var projection = map_wants.zones[grid];
	var zone = projection ? (grid === 'rt90' ? rt90_zones : sweref99_zones)[projection] : null;
	if (!zone) return;
	var cls = 'zone-' + grid;
	var popup = grid === 'rt90' ? rt90_popup(zone) : sweref99_popup(zone);
	var bounds = get_zone_bounds(projection);
	var group = L.featureGroup();
	function outline(ring, options) {
		options.className = cls;
		L.polyline(ring.concat([ring[0]]), options).bindPopup(popup).addTo(group);
	}
	var territory = typeof sweden_territory !== 'undefined' ? sweden_territory : [];
	var r;
	if (zone.national) {
		for (r = 0; r < territory.length; r++) outline(territory[r], { weight: 3 });
	} else if (bounds.area) {
		var area = typeof sweref99_zone_areas !== 'undefined' && sweref99_zone_areas[projection];
		for (r = 0; area && r < area.municipalities.length; r++) {
			outline(area.municipalities[r], { weight: 3, dashArray: '6,4' });
		}
		for (r = 0; area && r < area.beyond.length; r++) {
			outline(area.beyond[r], { weight: 1.5, dashArray: '2,6', opacity: 0.75 });
		}
	} else {
		for (r = 0; r < territory.length; r++) {
			var strip = clip_ring_to_strip(territory[r], bounds.west, bounds.east);
			if (strip) outline(strip, { weight: 3, dashArray: '6,4' });
		}
	}
	group.meridian = L.polyline([[55.0, zone.central_meridian], [69.1, zone.central_meridian]],
		{ className: cls + '-cm', weight: 1.5, dashArray: '4,6', opacity: 0.7 }).addTo(group);
	zone_layers[grid] = group.addTo(map);
}

/*
  The rows of a bulk conversion, as numbered pins, red outside the zones:
  pins = [{ number, name, lat, lon, outside, input, output, index }], at most
  BULK_PIN_LIMIT of them. The map is fitted to them if fit is true, and stays
  where it is otherwise.
*/
function show_bulk_pins(pins, fit) {
	clear_bulk_pins();
	if (!pins.length) return;
	map_wants.pins = pins;
	if (fit) {
		var corners = pins.map(function (pin) { return [pin.lat, pin.lon]; });
		map_wants.view = corners.length > 1
			? { corners: corners, zoom: map_zoom() }
			: { center: corners[0], zoom: PLACE_ZOOM };
	}
	if (!map) return;
	draw_bulk_pins();
	if (fit) map_go(map_show_view.bind(null, map_wants.view));
}

function draw_bulk_pins() {
	var pins = map_wants.pins;
	if (!pins.length) return;
	bulk_pins = L.featureGroup();
	pins.forEach(function (pin) {
		var num = pin.number;
		var sz = num < 100 ? 20 : (num < 1000 ? 24 : 28);
		var icon = L.divIcon({
			className: pin.outside ? 'bulk-pin bulk-pin-bad' : 'bulk-pin',
			html: '<span>' + num + '</span>',
			iconSize: [sz, sz],
			iconAnchor: [sz / 2, sz / 2]
		});
		var tip = '<b>' + num + (pin.name ? ' ' + kvotEscapeHtml(pin.name) : '') + '</b>' +
			'<br>' + kvotEscapeHtml(pin.input) + '<br>' + kvotEscapeHtml(pin.output);
		/* No stop for the Tab key: there can be a thousand of them, and the
		   table's Show buttons do the same. */
		L.marker([pin.lat, pin.lon], { icon: icon, alt: 'Line ' + num, keyboard: false })
			.bindTooltip(tip, { direction: 'top', offset: [0, -sz / 2] })
			.on('click', function () { map_on.pin(pin.index); })
			.addTo(bulk_pins);
	});
	bulk_pins.addTo(map);
}

function clear_bulk_pins() {
	map_wants.pins = [];
	if (bulk_pins) {
		map.removeLayer(bulk_pins);
		bulk_pins = null;
	}
}
