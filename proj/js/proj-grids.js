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
   SWEDISH GRIDS  (proj.html, and its bulk-conversion worker)

   The parameters of every grid the page converts to and from, where each of
   them is valid, and the conversion of one row of a bulk list. No DOM and no
   Leaflet: the bulk worker imports this file as it is, after gausskruger.js
   (the projection itself) and sweref99-zones.js (the territory and the zone
   areas the zone checks read), and the page loads the same three files in
   the same order.

   Grid keys are the values of the page's projection lists ('rt90_2.5_gon_v',
   'sweref_99_tm', ...); 'wgs84_dd', 'wgs84_dm' and 'wgs84_dms' stand for
   latitude and longitude, SWEREF 99 or WGS 84, which no projection changes.
   They differ only in how they are written: in degrees, in degrees and
   minutes, and in degrees, minutes and seconds.

   The zone parameters were swedish_params() in Arnold Andreasson's
   gausskruger.js, hence the notice above.
   ========================================================================== */

/* GRS 80, the ellipsoid of SWEREF 99, and Bessel 1841, that of RT 90. */
var GRS80_AXIS = 6378137.0;
var GRS80_FLATTENING = 1.0 / 298.257222101;
var BESSEL_AXIS = 6377397.155;
var BESSEL_FLATTENING = 1.0 / 299.1528128;

/*
  RT 90 is one system on Bessel's ellipsoid, drawn about six meridians (the
  zone's own, bessel). From one zone to another is a matter of drawing, and
  exact; the step to SWEREF 99 is not, as the two rest on different
  measurements. For that Lantmäteriet has the direct projection: SWEREF 99's
  latitude and longitude, projected with a meridian, a scale and a false
  origin fitted so that what comes out is RT 90 2.5 gon V, 0.07 m off on
  average and 0.2 m at most. It holds for that zone, and the others go by way
  of it:
  lantmateriet.se/sv/geodata/gps-geodesi-och-swepos/Transformationer/RT-90---SWEREF-99/

  central_meridian is where a zone's meridian lies in SWEREF 99, to within
  125 m: near enough for the zone's edges and for the line on the map.
*/
function rt90_zone(name, epsg, bessel_meridian, central_meridian, extra) {
	var zone = { name: name, epsg: epsg, central_meridian: central_meridian,
		bessel: { axis: BESSEL_AXIS, flattening: BESSEL_FLATTENING, central_meridian: bessel_meridian,
			scale: 1.0, false_northing: 0.0, false_easting: 1500000.0 } };
	for (var k in extra) zone[k] = extra[k];
	return zone;
}

/* A national zone covers Sweden; a local RT 90 zone is a strip 2.5 gon wide
   (2.25°) about its meridian, except that 5 gon O runs on to the border. The
   number after a zone's name is its EPSG code, by which map programs know it. */
var RT90_NATIONAL = 'rt90_2.5_gon_v';
var rt90_zones = {
	'rt90_7.5_gon_v': rt90_zone('RT 90 7.5 gon V', 3019, 11.0 + 18.0/60.0 + 29.8/3600.0, 11.0 + 18.375/60.0),
	'rt90_5.0_gon_v': rt90_zone('RT 90 5 gon V', 3020, 13.0 + 33.0/60.0 + 29.8/3600.0, 13.0 + 33.376/60.0),
	'rt90_2.5_gon_v': rt90_zone('RT 90 2.5 gon V', 3021, 15.0 + 48.0/60.0 + 29.8/3600.0, 15.0 + 48.0/60.0 + 22.624306/3600.0,
		{ national: true, axis: GRS80_AXIS, flattening: GRS80_FLATTENING, scale: 1.00000561024,
			false_northing: -667.711, false_easting: 1500064.274 }),
	'rt90_0.0_gon_v': rt90_zone('RT 90 0 gon', 3022, 18.0 + 3.0/60.0 + 29.8/3600.0, 18.0 + 3.378/60.0),
	'rt90_2.5_gon_o': rt90_zone('RT 90 2.5 gon O', 3023, 20.0 + 18.0/60.0 + 29.8/3600.0, 20.0 + 18.379/60.0),
	'rt90_5.0_gon_o': rt90_zone('RT 90 5 gon O', 3024, 22.0 + 33.0/60.0 + 29.8/3600.0, 22.0 + 33.380/60.0, { east_edge: 24.35 })
};
/* Half a strip, and a hair more: in SWEREF 99 the meridians are up to 0.00002°
   further apart than 2.25°, and between two strips of just that there was a
   metre that no zone had. */
var RT90_HALF_WIDTH = 1.12501;

/* SWEREF 99 TM, and the twelve local zones: scale 1 and a false easting of
   150 000 m, each named by its central meridian. */
function sweref99_zone(name, epsg, central_meridian) {
	return { name: name, epsg: epsg, axis: GRS80_AXIS, flattening: GRS80_FLATTENING,
		central_meridian: central_meridian, scale: 1.0,
		false_northing: 0.0, false_easting: 150000.0 };
}

var sweref99_zones = {
	sweref_99_tm: { name: 'SWEREF 99 TM', epsg: 3006, axis: GRS80_AXIS, flattening: GRS80_FLATTENING,
		central_meridian: 15.00, scale: 0.9996,
		false_northing: 0.0, false_easting: 500000.0, national: true },
	sweref_99_1200: sweref99_zone('SWEREF 99 12 00', 3007, 12.00),
	sweref_99_1330: sweref99_zone('SWEREF 99 13 30', 3008, 13.50),
	sweref_99_1500: sweref99_zone('SWEREF 99 15 00', 3009, 15.00),
	sweref_99_1630: sweref99_zone('SWEREF 99 16 30', 3010, 16.50),
	sweref_99_1800: sweref99_zone('SWEREF 99 18 00', 3011, 18.00),
	sweref_99_1415: sweref99_zone('SWEREF 99 14 15', 3012, 14.25),
	sweref_99_1545: sweref99_zone('SWEREF 99 15 45', 3013, 15.75),
	sweref_99_1715: sweref99_zone('SWEREF 99 17 15', 3014, 17.25),
	sweref_99_1845: sweref99_zone('SWEREF 99 18 45', 3015, 18.75),
	sweref_99_2015: sweref99_zone('SWEREF 99 20 15', 3016, 20.25),
	sweref_99_2145: sweref99_zone('SWEREF 99 21 45', 3017, 21.75),
	sweref_99_2315: sweref99_zone('SWEREF 99 23 15', 3018, 23.25)
};

function grid_params(projection) {
	var zone = rt90_zones[projection] || sweref99_zones[projection];
	if (!zone) throw new Error('Unknown projection ' + projection);
	return zone;
}

/* How latitude and longitude are written for the keys that stand for them,
   as the formats of lat_lon_conv.js. */
var GEOGRAPHIC_FORMATS = { wgs84_dd: 'dd', wgs84_dm: 'dm', wgs84_dms: 'dms' };

function is_geographic(projection) {
	return GEOGRAPHIC_FORMATS.hasOwnProperty(projection);
}

/* What a grid and its pair are called. RT 90 counts X northwards and Y
   eastwards. */
function grid_name(projection) {
	return is_geographic(projection) ? 'WGS 84 / SWEREF 99' : grid_params(projection).name;
}

function axis_names(projection) {
	if (is_geographic(projection)) return ['Latitude', 'Longitude'];
	return rt90_zones[projection] ? ['X', 'Y'] : ['N', 'E'];
}

/* Whether a grid is one of RT 90's local zones, which go by way of the
   national one. */
function is_local_rt90(projection) {
	return !!rt90_zones[projection] && projection !== RT90_NATIONAL;
}

/* Latitude and longitude to a grid's pair (X, Y or N, E), rounded to the mm. */
function to_grid(projection, lat, lon) {
	if (is_geographic(projection)) return [lat, lon];
	if (!is_local_rt90(projection)) return geodetic_to_grid(grid_params(projection), lat, lon);
	var national = rt90_zones[RT90_NATIONAL], pair = geodetic_to_grid(national, lat, lon, true);
	var bessel = grid_to_geodetic(national.bessel, pair[0], pair[1]);
	return geodetic_to_grid(rt90_zones[projection].bessel, bessel[0], bessel[1]);
}

/* A grid's pair to latitude and longitude. */
function to_latlon(projection, x, y) {
	if (is_geographic(projection)) return [x, y];
	if (!is_local_rt90(projection)) return grid_to_geodetic(grid_params(projection), x, y);
	var national = rt90_zones[RT90_NATIONAL], bessel = grid_to_geodetic(rt90_zones[projection].bessel, x, y);
	var pair = geodetic_to_grid(national.bessel, bessel[0], bessel[1], true);
	return grid_to_geodetic(national, pair[0], pair[1]);
}

/*
  The same two, but null where the numbers mean nothing. The projection's
  series hold to the mm out to 50 degrees from the central meridian and come
  apart beyond about 70: there they still give numbers, but not numbers that
  lead back to where they came from. So a pair that does not lead back to its
  place within a metre is none, and a place that does not lead back to its
  pair, as no place on the earth does for a pair of any two numbers, is none.
*/
var LEADS_BACK_DEGREES = 1e-5;
var LEADS_BACK_METRES = 1;

function on_earth(lat, lon) {
	return lat >= -90 && lat <= 90 && lon >= -180 && lon <= 180;
}

function grid_at(projection, lat, lon) {
	if (!on_earth(lat, lon)) return null;
	var pair = to_grid(projection, lat, lon), back = to_latlon(projection, pair[0], pair[1]);
	return Math.abs(back[0] - lat) < LEADS_BACK_DEGREES && Math.abs(back[1] - lon) < LEADS_BACK_DEGREES ? pair : null;
}

function place_at(projection, x, y) {
	var ll = to_latlon(projection, x, y);
	if (!on_earth(ll[0], ll[1])) return null;
	var back = to_grid(projection, ll[0], ll[1]);
	return Math.abs(back[0] - x) < LEADS_BACK_METRES && Math.abs(back[1] - y) < LEADS_BACK_METRES ? ll : null;
}

/*
  Where a grid is valid, as what point_in_zone_bounds() tests:

    territory: true      inside Sweden: its land and its sea, out to the
                         median lines with the neighbours at sea
                         (sweden_territory in sweref99-zones.js). On its own
                         that is a national zone.
    west, east           inside a longitude strip. Every local RT 90 zone,
                         and with territory: true, because a strip through
                         Sweden runs through Norway and Finland too.
    area: key            inside a local SWEREF 99 zone's part of Sweden's
                         territory (sweref99_zone_areas): the municipalities
                         Lantmäteriet assigns to the zone, with their lakes
                         and their sea out to the territorial limit, and the
                         economic zone beyond them that is nearest them. The
                         twelve zones fill the territory, each point in one.

  null for latitude and longitude, which are valid everywhere.
*/
function get_zone_bounds(projection) {
	var zone = rt90_zones[projection];
	if (zone) {
		if (zone.national) return { territory: true };
		return { west: zone.central_meridian - RT90_HALF_WIDTH,
			east: zone.east_edge || zone.central_meridian + RT90_HALF_WIDTH,
			territory: true };
	}
	zone = sweref99_zones[projection];
	if (zone) return zone.national ? { territory: true } : { area: projection };
	return null;
}

/* The local zones of a place in Sweden, as the grids' keys: the SWEREF 99 zone
   it is in, and the RT 90 zone whose band it is in (null west of them all, at
   sea). null for a place outside Sweden. */
function zones_at(lat, lon) {
	if (!point_in_zone_bounds({ territory: true }, lat, lon)) return null;
	function in_zone(projection) {
		return point_in_zone_bounds(get_zone_bounds(projection), lat, lon);
	}
	/* 2.5 gon V is the national grid, valid everywhere, and the local zone of
	   its own band. */
	function in_band(projection) {
		return Math.abs(lon - rt90_zones[projection].central_meridian) <= RT90_HALF_WIDTH ||
			(!rt90_zones[projection].national && in_zone(projection));
	}
	return {
		rt90: Object.keys(rt90_zones).filter(in_band)[0] || null,
		sweref99: Object.keys(sweref99_zones).filter(function (projection) {
			return !sweref99_zones[projection].national && in_zone(projection);
		})[0] || null
	};
}

/* Missing zone data flags nothing, rather than everything. */
function point_in_zone_bounds(bounds, lat, lon) {
	if (!bounds) return true;
	if (bounds.area) {
		var area = typeof sweref99_zone_areas !== 'undefined' && sweref99_zone_areas[bounds.area];
		return !area || point_in_rings(area.municipalities, lat, lon) || point_in_rings(area.beyond, lat, lon);
	}
	if (bounds.territory && typeof sweden_territory !== 'undefined') {
		if (!point_in_rings(sweden_territory, lat, lon)) return false;
	}
	if (typeof bounds.west === 'number') return lon >= bounds.west && lon <= bounds.east;
	return true;
}

/* Inside a shape of several rings, its holes rings of their own: inside an
   odd number of them. */
function point_in_rings(rings, lat, lon) {
	var inside = false;
	for (var r = 0; r < rings.length; r++) {
		if (point_in_ring(rings[r], lat, lon)) inside = !inside;
	}
	return inside;
}

/* Ray-casting point-in-polygon for a single ring of [lat, lng] points. */
function point_in_ring(ring, lat, lon) {
	var inside = false;
	for (var i = 0, j = ring.length - 1; i < ring.length; j = i++) {
		var yi = ring[i][0], xi = ring[i][1];
		var yj = ring[j][0], xj = ring[j][1];
		if (((yi > lat) !== (yj > lat)) && (lon < (xj - xi) * (lat - yi) / (yj - yi) + xi))
			inside = !inside;
	}
	return inside;
}

/* What a place outside a grid's zone is outside of. */
function zone_name(projection) {
	return grid_params(projection).national ? 'Sweden' : grid_name(projection);
}

/* Why two numbers are no place in a grid. */
function no_place(projection, x, y) {
	if (!is_geographic(projection)) {
		var names = axis_names(projection);
		return names[0] + ' ' + x + ', ' + names[1] + ' ' + y + ' is no place in ' + grid_name(projection);
	}
	return x >= -90 && x <= 90
		? 'Longitude ' + y + ' is not between -180 and 180'
		: 'Latitude ' + x + ' is not between -90 and 90';
}

/*
  One row of a bulk conversion. The row, as proj-bulk.js reads it from the
  input: { sourceLine, id, fields, input1, input2, parseError }. The result
  keeps those and adds what became of the row: status 'valid', 'outside'
  (converted, but outside the source or target zone, outsideOf saying which)
  or 'error' with its error text; and for a row that was converted its
  position (lat, lon) and the converted pair (output1, output2).
*/
function convert_row(row, index, from, to, from_bounds, to_bounds) {
	var result = { index: index, sourceLine: row.sourceLine, id: row.id, fields: row.fields,
		input1: row.input1, input2: row.input2, status: 'valid', error: null, outside: false, outsideOf: '' };
	try {
		if (row.parseError) throw new Error(row.parseError);
		var ll = place_at(from, row.input1, row.input2);
		if (!ll) throw new Error(no_place(from, row.input1, row.input2));
		result.lat = ll[0];
		result.lon = ll[1];
		var left = [[from, from_bounds], [to, to_bounds]].filter(function (zone) {
			return !point_in_zone_bounds(zone[1], ll[0], ll[1]);
		}).map(function (zone) { return zone_name(zone[0]); });
		result.outside = left.length > 0;
		/* Outside Sweden is outside every zone in it. */
		result.outsideOf = left.indexOf('Sweden') >= 0 ? 'Sweden' : left[0] === left[1] ? left[0] || '' : left.join(' and ');
		var out = grid_at(to, ll[0], ll[1]);
		if (!out) throw new Error('Too far from Sweden for ' + grid_name(to));
		result.output1 = out[0];
		result.output2 = out[1];
		if (result.outside) result.status = 'outside';
	} catch (error) {
		result.status = 'error';
		result.error = error.message || 'Conversion failed';
	}
	return result;
}

/* Rows start to end - 1, appended to results. The worker converts BULK_CHUNK
   rows at a time and reports its progress after each chunk. */
var BULK_CHUNK = 1000;

function convert_rows(rows, from, to, start, end, results) {
	var from_bounds = get_zone_bounds(from), to_bounds = get_zone_bounds(to);
	for (var i = start; i < end; i++) {
		results.push(convert_row(rows[i], i, from, to, from_bounds, to_bounds));
	}
	return results;
}

/* In the bulk worker: one message is one conversion, { job, rows, from, to },
   answered by progress messages and then the results, each with the job's
   number so the page can tell an answer to a conversion it has dropped. */
if (typeof document === 'undefined' && typeof importScripts === 'function') {
	self.onmessage = function (event) {
		var job = event.data, total = job.rows.length, results = [];
		for (var start = 0; start < total; start += BULK_CHUNK) {
			var end = Math.min(start + BULK_CHUNK, total);
			convert_rows(job.rows, job.from, job.to, start, end, results);
			self.postMessage({ type: 'progress', job: job.job, done: end, total: total });
		}
		self.postMessage({ type: 'complete', job: job.job, results: results });
	};
}
