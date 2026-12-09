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
   pins of a bulk conversion. It only draws. What a click on the map means
   is the page's business: proj.js hands map_init() a function for it.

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
var zone_layers = { rt90: null, sweref99: null };
var bulk_pins = null;

/* What the map is to show, kept also while there is no map: the view last
   asked for (a centre and zoom, or corners to fit), the marker's position
   (null for none), each grid's zone, and the bulk pins. */
var map_wants = { view: null, marker: null, zones: { rt90: null, sweref99: null }, pins: [] };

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
	document.querySelectorAll('[data-on-click="map_zoom_in"], [data-on-click="map_zoom_out"], #map_layer_btn')
		.forEach(function (button) { button.disabled = !on; });
}

/*
  Start the map at a position and zoom. A load that takes over a second is
  said in the map's box; one that fails is said there for good.
*/
function map_init(lat, lon, zoom, on_click) {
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
		map_make(container, on_click);
		map_buttons_enabled(true);
	}, function (err) {
		clearTimeout(slow);
		say('The map could not be loaded. Everything else on the page works without it.');
		ignoreFailure('proj:leaflet', err);
	});
}

/* The map, made when Leaflet has come, on what it is to show by then. */
function map_make(container, on_click) {
	map = L.map(container, { zoomControl: false });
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
	map_marker = L.marker(map_wants.marker || map_wants.view.center || [0, 0]);
	if (map_wants.marker) map_marker.addTo(map);
	map.on('click', function (e) { on_click(e.latlng.lat, e.latlng.lng); });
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

function map_show_view(view) {
	if (view.corners) map.fitBounds(view.corners, { padding: [30, 30], maxZoom: 15 });
	else map.setView(view.center, view.zoom);
}

/* Show a position at a zoom: on the map, or when the map comes. Whether
   there was a map to show it on. */
function map_set_view(lat, lon, zoom, options) {
	map_wants.view = { center: [lat, lon], zoom: zoom };
	if (!map) return false;
	map.setView([lat, lon], zoom, options);
	return true;
}

/* The map's zoom, or the one it is to open at. */
function map_zoom() {
	if (map) return map.getZoom();
	return map_wants.view ? map_wants.view.zoom : null;
}

function map_zoom_in() { if (map) map.zoomIn(); }
function map_zoom_out() { if (map) map.zoomOut(); }

/* The button names the layer it switches to; its other label waits hidden. */
function map_toggle_layer() {
	if (!map) return;
	var showing = map_layers.active === 'street' ? 'satellite' : 'street';
	map.removeLayer(map_layers[map_layers.active]);
	map_layers[showing].addTo(map);
	map_layers.active = showing;
	var max = map_layers[showing].options.maxZoom;
	if (map.getZoom() > max) map.setZoom(max);
	var labels = document.querySelectorAll('#map_layer_btn [data-shows]');
	for (var i = 0; i < labels.length; i++) labels[i].hidden = labels[i].dataset.shows === showing;
}

/* The marker at a position, and the view moved to it; none for no position. */
function show_map_marker(lat, lon) {
	var none = lat == null || lon == null || isNaN(lat) || isNaN(lon);
	map_wants.marker = none ? null : [lat, lon];
	if (!map) {
		if (!none) map_wants.view = { center: [lat, lon], zoom: map_zoom() };
		return;
	}
	if (none) {
		map_marker.remove();
		return;
	}
	var ll = L.latLng(lat, lon);
	map.panTo(ll);
	map_marker.setLatLng(ll);
	if (!map.hasLayer(map_marker)) map_marker.addTo(map);
}

/* Decimal degrees as D°MM′SS.S″. */
function fmt_dms(deg) {
	var d = Math.floor(deg);
	var m = Math.floor((deg - d) * 60);
	var s = ((deg - d) * 60 - m) * 60;
	return d + '\u00b0' + (m < 10 ? '0' : '') + m + '\u2032' + s.toFixed(1) + '\u2033';
}

/* What a click on a zone's outline tells. RT 90 is defined on Bessel 1841;
   the page converts by Lantmäteriet's GRS 80 approximation, whose figures
   come second. */
function rt90_popup(zone) {
	return '<b>' + zone.name + '</b>' + (zone.national ? ' (national)' : '') +
		'<br>Central meridian (Bessel): ' + fmt_dms(zone.bessel_meridian) + 'E' +
		'<br>Ellipsoid: Bessel 1841' +
		'<br>a = 6\u2009377\u2009397.155 m' +
		'<br>1/f = 299.1528128' +
		'<br>Scale: 1.0' +
		'<br>False easting: 1\u2009500\u2009000 m' +
		'<hr style="margin:4px 0"><i style="font-size:0.85em">GRS 80 approximation<br>' +
		'Central meridian: ' + fmt_dms(zone.central_meridian) + 'E' +
		'<br>Scale: ' + zone.scale + '</i>';
}

function sweref99_popup(zone) {
	return '<b>' + zone.name + '</b>' + (zone.national ? ' (national)' : '') +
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
	L.polyline([[55.0, zone.central_meridian], [69.1, zone.central_meridian]],
		{ className: cls + '-cm', weight: 1.5, dashArray: '4,6', opacity: 0.7 }).addTo(group);
	zone_layers[grid] = group.addTo(map);
}

/*
  The rows of a bulk conversion, as numbered pins, red outside the zones:
  pins = [{ number, lat, lon, outside, input, output }], at most
  BULK_PIN_LIMIT of them. The map is fitted to them.
*/
function show_bulk_pins(pins) {
	clear_bulk_pins();
	if (!pins.length) return;
	map_wants.pins = pins;
	var corners = pins.map(function (pin) { return [pin.lat, pin.lon]; });
	map_wants.view = corners.length > 1
		? { corners: corners, zoom: map_zoom() }
		: { center: corners[0], zoom: 12 };
	if (!map) return;
	draw_bulk_pins();
	map_show_view(map_wants.view);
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
		var tip = '<b>#' + num + '</b>' +
			'<br>Lat: ' + pin.lat.toFixed(6) + '&deg;  Lon: ' + pin.lon.toFixed(6) + '&deg;' +
			'<br>In: ' + pin.input + '<br>Out: ' + pin.output;
		L.marker([pin.lat, pin.lon], { icon: icon })
			.bindTooltip(tip, { direction: 'top', offset: [0, -sz / 2] })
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
