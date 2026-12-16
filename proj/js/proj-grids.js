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
   'sweref_99_tm', ...); 'wgs84_dd' stands for latitude and longitude in
   decimal degrees, SWEREF 99 or WGS 84, which no projection changes.

   The zone parameters were swedish_params() in Arnold Andreasson's
   gausskruger.js, hence the notice above.
   ========================================================================== */

/* GRS 80: the ellipsoid of SWEREF 99, and of Lantmäteriet's approximation of
   RT 90, which absorbs the step from Bessel 1841 into each zone's adjusted
   central meridian, scale and false origin. */
var GRS80_AXIS = 6378137.0;
var GRS80_FLATTENING = 1.0 / 298.257222101;

function rt90_zone(name, central_meridian, scale, false_northing, false_easting,
		bessel_meridian, extra) {
	var zone = {
		name: name, axis: GRS80_AXIS, flattening: GRS80_FLATTENING,
		central_meridian: central_meridian, scale: scale,
		false_northing: false_northing, false_easting: false_easting,
		/* The zone's own meridian on Bessel 1841, for the map's popup. */
		bessel_meridian: bessel_meridian
	};
	for (var k in extra) zone[k] = extra[k];
	return zone;
}

/* A national zone covers Sweden; a local RT 90 zone is a strip 2.5 gon wide
   (2.25°) about its meridian, except that 5 gon O runs on to the border. */
var rt90_zones = {
	'rt90_7.5_gon_v': rt90_zone('RT90 7.5 gon V', 11.0 + 18.375/60.0, 1.000006000000,
		-667.282, 1500025.141, 11.0 + 18.0/60.0 + 29.8/3600.0),
	'rt90_5.0_gon_v': rt90_zone('RT90 5 gon V', 13.0 + 33.376/60.0, 1.000005800000,
		-667.130, 1500044.695, 13.0 + 33.0/60.0 + 29.8/3600.0),
	'rt90_2.5_gon_v': rt90_zone('RT90 2.5 gon V', 15.0 + 48.0/60.0 + 22.624306/3600.0, 1.00000561024,
		-667.711, 1500064.274, 15.0 + 48.0/60.0 + 29.8/3600.0, { national: true }),
	'rt90_0.0_gon_v': rt90_zone('RT90 0 gon', 18.0 + 3.378/60.0, 1.000005400000,
		-668.844, 1500083.521, 18.0 + 3.0/60.0 + 29.8/3600.0),
	'rt90_2.5_gon_o': rt90_zone('RT90 2.5 gon O', 20.0 + 18.379/60.0, 1.000005200000,
		-670.706, 1500102.765, 20.0 + 18.0/60.0 + 29.8/3600.0),
	'rt90_5.0_gon_o': rt90_zone('RT90 5 gon O', 22.0 + 33.380/60.0, 1.000004900000,
		-672.557, 1500121.846, 22.0 + 33.0/60.0 + 29.8/3600.0, { east_edge: 24.35 })
};
var RT90_HALF_WIDTH = 1.125;

/* SWEREF 99 TM, and the twelve local zones: scale 1 and a false easting of
   150 000 m, each named by its central meridian. */
function sweref99_zone(name, central_meridian) {
	return { name: name, axis: GRS80_AXIS, flattening: GRS80_FLATTENING,
		central_meridian: central_meridian, scale: 1.0,
		false_northing: 0.0, false_easting: 150000.0 };
}

var sweref99_zones = {
	sweref_99_tm: { name: 'SWEREF 99 TM', axis: GRS80_AXIS, flattening: GRS80_FLATTENING,
		central_meridian: 15.00, scale: 0.9996,
		false_northing: 0.0, false_easting: 500000.0, national: true },
	sweref_99_1200: sweref99_zone('SWEREF 99 12 00', 12.00),
	sweref_99_1330: sweref99_zone('SWEREF 99 13 30', 13.50),
	sweref_99_1500: sweref99_zone('SWEREF 99 15 00', 15.00),
	sweref_99_1630: sweref99_zone('SWEREF 99 16 30', 16.50),
	sweref_99_1800: sweref99_zone('SWEREF 99 18 00', 18.00),
	sweref_99_1415: sweref99_zone('SWEREF 99 14 15', 14.25),
	sweref_99_1545: sweref99_zone('SWEREF 99 15 45', 15.75),
	sweref_99_1715: sweref99_zone('SWEREF 99 17 15', 17.25),
	sweref_99_1845: sweref99_zone('SWEREF 99 18 45', 18.75),
	sweref_99_2015: sweref99_zone('SWEREF 99 20 15', 20.25),
	sweref_99_2145: sweref99_zone('SWEREF 99 21 45', 21.75),
	sweref_99_2315: sweref99_zone('SWEREF 99 23 15', 23.25)
};

function grid_params(projection) {
	var zone = rt90_zones[projection] || sweref99_zones[projection];
	if (!zone) throw new Error('Unknown projection ' + projection);
	return zone;
}

/* Latitude and longitude to a grid's pair (X, Y or N, E), rounded to the mm. */
function to_grid(projection, lat, lon) {
	if (projection === 'wgs84_dd') return [lat, lon];
	return geodetic_to_grid(grid_params(projection), lat, lon);
}

/* A grid's pair to latitude and longitude. */
function to_latlon(projection, x, y) {
	if (projection === 'wgs84_dd') return [x, y];
	return grid_to_geodetic(grid_params(projection), x, y);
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

  null for 'wgs84_dd', which is valid everywhere.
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

/*
  One row of a bulk conversion. The row, as proj-bulk.js reads it from the
  input: { sourceLine, id, fields, input1, input2, parseError }. The result
  keeps those and adds what became of the row: status 'valid', 'outside'
  (converted, but outside the source or target zone) or 'error' with its
  error text; and for a row that was converted its position (lat, lon) and
  the converted pair (output1, output2).
*/
function convert_row(row, index, from, to, from_bounds, to_bounds) {
	var result = { index: index, sourceLine: row.sourceLine, id: row.id, fields: row.fields,
		input1: row.input1, input2: row.input2, status: 'valid', error: null, outside: false };
	try {
		if (row.parseError) throw new Error(row.parseError);
		var ll = to_latlon(from, row.input1, row.input2);
		if (!isFinite(ll[0]) || !isFinite(ll[1]) || ll[0] < -90 || ll[0] > 90 || ll[1] < -180 || ll[1] > 180)
			throw new Error('Invalid geographic result');
		result.lat = ll[0];
		result.lon = ll[1];
		result.outside = !!((from_bounds && !point_in_zone_bounds(from_bounds, ll[0], ll[1])) ||
			(to_bounds && !point_in_zone_bounds(to_bounds, ll[0], ll[1])));
		var out = to_grid(to, ll[0], ll[1]);
		if (!isFinite(out[0]) || !isFinite(out[1])) throw new Error('Conversion failed');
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
