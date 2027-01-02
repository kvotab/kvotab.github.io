#!/usr/bin/env node
/* proj.html's conversions in Node: no page and no browser.

   The page's own scripts are loaded as the page and its bulk worker load
   them - gausskruger.js, lat_lon_conv.js, sweref99-zones.js and
   proj-grids.js - into a context of their own, and checked for:

   - the grids: six RT 90 zones and thirteen SWEREF 99 ones, the national
     ones marked, the SWEREF 99 parameters;
   - Lantmäteriet's own control points for RT 90 and SWEREF 99 TM, and its
     example of a step from one RT 90 zone to another, to the millimetre;
   - SWEREF 99 TM at Stockholm against EPSG:3006, within 2 cm;
   - every grid at four places, to the millimetre (GRID), and back;
   - every grid there and back over Sweden, within 2e-8 degrees, and pairs
     typed to the millimetre in every grid back as they were typed;
   - no pair where a grid does not reach, and no place for numbers that are
     none (grid_at, place_at);
   - the zones a place is in (ZONES): a national grid's is Swedish territory
     out to the median lines at sea, a local RT 90 zone's its longitude band
     within that territory, a local SWEREF 99 zone's its part of that
     territory - and those twelve parts fill it, one zone to a point; and
     the local zones the page names for a place (zones_at);
   - latitudes and longitudes read and written in the three formats (PARSE,
     FORMAT), rounded at the half of the last place shown;
   - a bulk row's result: valid, outside and of what, or an error and its
     message;
   - the bulk worker, as proj-grids.js runs in one: progress after every
     1000 rows, then the same results as convert_rows() on the page.

   GRID, ZONES, PARSE and FORMAT hold what the page computed before its
   scripts were reorganised on 2026-12-09, but for this:

   - in GRID, the five local RT 90 zones. The page took them straight from
     SWEREF 99, up to 18 cm off Lantmäteriet's way there, which goes by the
     national zone. Their values are worked out that way by a separate
     implementation (Krüger's series to the sixth order, after Karney, J.
     Geodesy 85, 2011), which has every grid here within 0.7 mm of the page;
   - in PARSE, decimals right after the degrees, or after the minutes, in a
     field for minutes or seconds: 59.5 was read there as 59° 0.5', and is
     59.5 degrees;
   - in FORMAT, south and west: those were written one unit of the last
     place too small, and are now rounded as north and east are;
   - in ZONES, the places at the coast, on an island or on a lake, which the
     page put in no local SWEREF 99 zone then, going by the zones' outlines
     alone; and the exclave, the two places at sea and the four by the
     border, which were not among them.

   What the page reads and writes as text is test-read.js's.

       node proj/tests/test-core.js

   Exit status is 0 when every check passes. */
'use strict';
const { load, check, near, same, done } = require('./node.js');

const P = load(['proj/js/gausskruger.js', 'proj/js/lat_lon_conv.js', 'proj/js/sweref99-zones.js', 'proj/js/proj-grids.js']);

/* Northing and easting of each grid at four places. */
const GRID = {
	"rt90_7.5_gon_v": { Stockholm: [6598279.09, 1884546.906], Goteborg: [6398425.648, 1539864.363], Malmo: [6165260.079, 1607014.091], Kiruna: [7556227.426, 1874268.428] },
	"rt90_5.0_gon_v": { Stockholm: [6587428.404, 1756784.647], Goteborg: [6399328.311, 1405760.596], Malmo: [6164089.476, 1465225.39], Kiruna: [7544301.688, 1780236.23] },
	"rt90_2.5_gon_v": { Stockholm: [6580911.174, 1628831.358], Goteborg: [6404684.588, 1271719.236], Malmo: [6167514.336, 1323456.077], Kiruna: [7535815.659, 1685892.816] },
	"rt90_0.0_gon_v": { Stockholm: [6578721.771, 1500782.661], Goteborg: [6414500.371, 1137829.688], Malmo: [6175539.51, 1181785.515], Kiruna: [7530771.372, 1591343.639] },
	"rt90_2.5_gon_o": { Stockholm: [6580858.295, 1372733.385], Goteborg: [6428786.366, 1004182.865], Malmo: [6188176.313, 1040294.313], Kiruna: [7529169.997, 1496693.554] },
	"rt90_5.0_gon_o": { Stockholm: [6587322.6, 1244778.355], Goteborg: [6447557.939, 870872.074], Malmo: [6205442.403, 899065.328], Kiruna: [7531011.898, 1402047.118] },
	"sweref_99_tm": { Stockholm: [6580745.518, 674570.668], Goteborg: [6400322.805, 319755.489], Malmo: [6163924.4, 374245.083], Kiruna: [7536069.97, 719583.123] },
	"sweref_99_1200": { Stockholm: [6595098.92, 495146.706], Goteborg: [6398858.33, 148483.47], Malmo: [6165039.638, 213267.386], Kiruna: [7552806.06, 495281.737] },
	"sweref_99_1330": { Stockholm: [6588275.773, 409936.576], Goteborg: [6399881.394, 59070.043], Malmo: [6164694.032, 118727.201], Kiruna: [7545181.318, 432546.087] },
	"sweref_99_1500": { Stockholm: [6583378.869, 324640.524], Goteborg: [6402883.958, -30316.638], Malmo: [6166390.956, 24194.761], Kiruna: [7539085.604, 369670.991] },
	"sweref_99_1630": { Stockholm: [6580406.33, 239286.942], Goteborg: [6407867.494, -119650.151], Malmo: [6170131.48, -70306.474], Kiruna: [7534519.57, 306687.738] },
	"sweref_99_1800": { Stockholm: [6579357.009, 153904.009], Goteborg: [6414834.432, -208903.843], Malmo: [6175917.956, -164752.869], Kiruna: [7531483.691, 243627.474] },
	"sweref_99_1415": { Stockholm: [6585586.675, 367297.51], Goteborg: [6401135.169, 14371.712], Malmo: [6165287.141, 71458.55], Kiruna: [7541942.288, 401124.011] },
	"sweref_99_1545": { Stockholm: [6581652.143, 281969.16], Goteborg: [6405127.975, -74991.699], Malmo: [6168005.651, -23061.228], Kiruna: [7536611.343, 338190.935] },
	"sweref_99_1715": { Stockholm: [6579641.311, 196597.389], Goteborg: [6411102.849, -164288.653], Malmo: [6172768.777, -117538.014], Kiruna: [7532810.338, 275165.29] },
	"sweref_99_1845": { Stockholm: [6579553.4, 111210.308], Goteborg: [6419062.696, -253492.332], Malmo: [6179579.509, -211948.035], Kiruna: [7530539.663, 212078.168] },
	"sweref_99_2015": { Stockholm: [6581388.377, 25835.971], Goteborg: [6429011.356, -342575.512], Malmo: [6188442.104, -306267.146], Kiruna: [7529799.55, 148960.583] },
	"sweref_99_2145": { Stockholm: [6585146.952, -59497.521], Goteborg: [6440953.579, -431510.439], Malmo: [6199362.06, -400470.695], Kiruna: [7530590.072, 85843.508] },
	"sweref_99_2315": { Stockholm: [6590830.571, -144761.914], Goteborg: [6454894.994, -520268.718], Malmo: [6212346.097, -494533.394], Kiruna: [7532911.15, 22757.917] },
};

/* Lantmäteriet's control points for the direct projection (its
   kontrollpunkter.pdf, 2006-05-03): RT 90 2.5 gon V, latitude and longitude
   on Bessel's ellipsoid, latitude and longitude in SWEREF 99, and SWEREF 99
   TM. Angles are degrees, minutes and seconds. */
const CONTROL_POINTS = {
	A: { rt90: [7453389.762, 1727060.905], bessel: [[67, 5, 31.562861], [21, 2, 21.178495]],
		sweref: [[67, 5, 26.452769], [21, 2, 5.101575]], tm: [7454204.638, 761811.242] },
	B: { rt90: [7047738.415, 1522128.637], bessel: [[63, 32, 18.479016], [16, 15, 11.688015]],
		sweref: [[63, 32, 14.761735], [16, 14, 59.594626]], tm: [7046077.605, 562140.337] },
	C: { rt90: [6671665.273, 1441843.186], bessel: [[60, 9, 36.127426], [14, 45, 38.951409]],
		sweref: [[60, 9, 33.882413], [14, 45, 28.167152]], tm: [6669189.376, 486557.055] },
	D: { rt90: [6249111.351, 1380573.079], bessel: [[56, 21, 17.776903], [13, 52, 33.749724]],
		sweref: [[56, 21, 17.199245], [13, 52, 23.754022]], tm: [6246136.458, 430374.835] },
};

/* The grids each place is in. From Malmo on, places at the coast, on an
   island or on a lake, which are in the zone of the municipality they belong
   to; then an exclave, in its municipality's zone and not the zone around
   it; and the sea beyond the territorial limit, in the zone nearest it. Each
   local SWEREF 99 zone here is the one Lantmaeteriet's municipal borders
   give the place, or the nearest beyond them. Then four places that
   Lantmaeteriet's border and Marine Regions' line for it put on different
   sides, each at least 300 m from both as the page and Marine Regions draw
   them: Swedish sea off Kullen, a Swedish island in the Torne river that
   Finnish water parts from the rest, and Norway in the Idefjord and Finland
   on the Muonio. Last, places abroad. */
const ZONES = [
	["Stockholm", 59.329323, 18.068581, ["rt90_2.5_gon_v", "rt90_0.0_gon_v", "sweref_99_tm", "sweref_99_1800"]],
	["Goteborg", 57.70887, 11.97456, ["rt90_7.5_gon_v", "rt90_2.5_gon_v", "sweref_99_tm", "sweref_99_1200"]],
	["Kiruna", 67.8558, 20.2253, ["rt90_2.5_gon_v", "rt90_2.5_gon_o", "sweref_99_tm", "sweref_99_2015"]],
	["Gallivare", 67.1333, 20.6667, ["rt90_2.5_gon_v", "rt90_2.5_gon_o", "sweref_99_tm", "sweref_99_2015"]],
	["Lulea", 65.5848, 22.1547, ["rt90_2.5_gon_v", "rt90_5.0_gon_o", "sweref_99_tm", "sweref_99_2145"]],
	["Visby", 57.6348, 18.2948, ["rt90_2.5_gon_v", "rt90_0.0_gon_v", "sweref_99_tm", "sweref_99_1845"]],
	["Umea", 63.8258, 20.263, ["rt90_2.5_gon_v", "rt90_2.5_gon_o", "sweref_99_tm", "sweref_99_2015"]],
	["Ostersund", 63.1792, 14.6357, ["rt90_5.0_gon_v", "rt90_2.5_gon_v", "sweref_99_tm", "sweref_99_1415"]],
	["Karlstad", 59.3793, 13.5036, ["rt90_5.0_gon_v", "rt90_2.5_gon_v", "sweref_99_tm", "sweref_99_1330"]],
	["Sundsvall", 62.3908, 17.3069, ["rt90_2.5_gon_v", "rt90_0.0_gon_v", "sweref_99_tm", "sweref_99_1715"]],
	["Malmo", 55.605, 13.0038, ["rt90_5.0_gon_v", "rt90_2.5_gon_v", "sweref_99_tm", "sweref_99_1330"]],
	["Smygehuk", 55.338, 13.36, ["rt90_5.0_gon_v", "rt90_2.5_gon_v", "sweref_99_tm", "sweref_99_1330"]],
	["Ven", 55.91, 12.695, ["rt90_5.0_gon_v", "rt90_2.5_gon_v", "sweref_99_tm", "sweref_99_1330"]],
	["Marstrand", 57.886, 11.585, ["rt90_7.5_gon_v", "rt90_2.5_gon_v", "sweref_99_tm", "sweref_99_1200"]],
	["Karlskrona", 56.1612, 15.5869, ["rt90_2.5_gon_v", "sweref_99_tm", "sweref_99_1500"]],
	["Kalmar", 56.6634, 16.3567, ["rt90_2.5_gon_v", "sweref_99_tm", "sweref_99_1630"]],
	["Sandhamn", 59.288, 18.915, ["rt90_2.5_gon_v", "rt90_0.0_gon_v", "sweref_99_tm", "sweref_99_1800"]],
	["Uto", 58.93, 18.32, ["rt90_2.5_gon_v", "rt90_0.0_gon_v", "sweref_99_tm", "sweref_99_1800"]],
	["Gotska Sandon", 58.37, 19.23, ["rt90_2.5_gon_v", "rt90_2.5_gon_o", "sweref_99_tm", "sweref_99_1845"]],
	["Holmon", 63.8, 20.87, ["rt90_2.5_gon_v", "rt90_2.5_gon_o", "sweref_99_tm", "sweref_99_2015"]],
	["Haparanda", 65.8355, 24.1368, ["rt90_2.5_gon_v", "rt90_5.0_gon_o", "sweref_99_tm", "sweref_99_2315"]],
	["Vanern off Amal", 59.05, 12.75, ["rt90_5.0_gon_v", "rt90_2.5_gon_v", "sweref_99_tm", "sweref_99_1200"]],
	["Vanern off Karlstad", 59.33, 13.5, ["rt90_5.0_gon_v", "rt90_2.5_gon_v", "sweref_99_tm", "sweref_99_1330"]],
	["Vattern off Jonkoping", 57.81, 14.17, ["rt90_5.0_gon_v", "rt90_2.5_gon_v", "sweref_99_tm", "sweref_99_1330"]],
	["Stromsund's exclave in Krokom", 64.2519, 14.4615, ["rt90_5.0_gon_v", "rt90_2.5_gon_v", "sweref_99_tm", "sweref_99_1545"]],
	["Baltic off Trelleborg", 55.05, 13.2, ["rt90_5.0_gon_v", "rt90_2.5_gon_v", "sweref_99_tm", "sweref_99_1330"]],
	["Bothnian Sea", 61.5, 18.6, ["rt90_2.5_gon_v", "rt90_0.0_gon_v", "sweref_99_tm", "sweref_99_1630"]],
	["Kattegat off Kullen", 56.18763, 12.42706, ["rt90_7.5_gon_v", "rt90_2.5_gon_v", "sweref_99_tm", "sweref_99_1330"]],
	["Torne river island", 66.2307, 23.70418, ["rt90_2.5_gon_v", "rt90_5.0_gon_o", "sweref_99_tm", "sweref_99_2315"]],
	["Idefjord NO", 59.08706, 11.17287, []],
	["Muonio river FI", 68.01266, 23.52306, []],
	["Halden NO", 59.12, 11.387, []],
	["Tornio FI", 65.848, 24.1466, []],
	["Helsingor DK", 56.0361, 12.6136, []],
	["Skibotn NO", 69.39, 20.27, []],
	["Kilpisjarvi FI", 69.047, 20.79, []],
];

/* What a field reads: degrees, or null for nothing. */
const PARSE = [
	["lat", "dd", "59.5", 59.5],
	["lat", "dd", "59,25", 59.25],
	["lat", "dd", "N 57.7", 57.7],
	["lat", "dd", "57.7 S", -57.7],
	["lat", "dd", "-33.9", -33.9],
	["lat", "dd", "+12.5", 12.5],
	["lat", "dd", "91", null],
	["lat", "dd", "abc", null],
	["lat", "dd", "59.", 59],
	["lat", "dd", "", null],
	["long", "dd", "18,5 Ö", 18.5],
	["long", "dd", "18.5 ö", 18.5],
	["long", "dd", "V 18.5", -18.5],
	["long", "dd", "W18", -18],
	["long", "dd", "181", null],
	["long", "dd", "179.99", 179.99],
	["long", "dd", "-0.5", -0.5],
	["lat", "dm", "N 59° 19.7594'", 59.329323333333335],
	["lat", "dm", "59 19.5", 59.325],
	["lat", "dm", "59°30'", 59.5],
	["lat", "dm", "59 60", null],
	["lat", "dm", "s 33 52,5", -33.875],
	["lat", "dm", "59.5", 59.5],
	["lat", "dm", "59,329323", 59.329323],
	["lat", "dm", "59.5'", null],
	["lat", "dm", "59", 59],
	["long", "dm", "E 18° 4.1149'", 18.068581666666667],
	["long", "dm", "18 04", 18.066666666666666],
	["long", "dm", "ö 18 4,25", 18.070833333333333],
	["long", "dm", "w 70 30", -70.5],
	["long", "dm", "v 18.25", -18.25],
	["lat", "dms", "N 59° 19' 45.56\"", 59.32932222222223],
	["lat", "dms", "59 19 45", 59.32916666666667],
	["lat", "dms", "59 19 45,5", 59.329305555555564],
	["lat", "dms", "59°19'45\"S", -59.32916666666667],
	["lat", "dms", "59 19", 59.31666666666667],
	["lat", "dms", "90 0 1", null],
	["lat", "dms", "59.329323", 59.329323],
	["lat", "dms", "59.5 S", -59.5],
	["lat", "dms", "59 19.5", 59.325],
	["lat", "dms", "59 19,5", 59.325],
	["lat", "dms", "59.5\"", null],
	["lat", "dms", "59 19.5\"", null],
	["long", "dms", "E 18° 4' 6.89\"", 18.068580555555553],
	["long", "dms", "v 18 4 6.5", -18.06847222222222],
	["long", "dms", "180 0 0", 180],
	["long", "dms", "18 4 6.89", 18.068580555555553],
	["long", "dms", "18 4.1149", 18.068581666666667],
];

/* What a field shows for a value. */
const FORMAT = [
	["lat", "dd", 59.329323, "59.329323"],
	["lat", "dd", 18.068581, "18.068581"],
	["lat", "dd", -33.875, "-33.875000"],
	["lat", "dd", -70.5, "-70.500000"],
	["lat", "dd", 0, "0.000000"],
	["lat", "dd", 59.99999999, "60.000000"],
	["lat", "dd", 59.9999995, "60.000000"],
	["lat", "dd", 89.9999999, "90.000000"],
	["lat", "dd", 12.3456789, "12.345679"],
	["lat", "dm", 59.329323, "N 59° 19.7594'"],
	["lat", "dm", 18.068581, "N 18° 4.1149'"],
	["lat", "dm", -33.875, "S 33° 52.5000'"],
	["lat", "dm", -70.5, "S 70° 30.0000'"],
	["lat", "dm", 0, "N 0° 0.0000'"],
	["lat", "dm", 59.99999999, "N 60° 0.0000'"],
	["lat", "dm", 59.9999995, "N 60° 0.0000'"],
	["lat", "dm", 89.9999999, "N 90° 0.0000'"],
	["lat", "dm", 12.3456789, "N 12° 20.7407'"],
	["lat", "dms", 59.329323, "N 59° 19' 45.56\""],
	["lat", "dms", 18.068581, "N 18° 4' 6.89\""],
	["lat", "dms", -33.875, "S 33° 52' 30.00\""],
	["lat", "dms", -70.5, "S 70° 30' 0.00\""],
	["lat", "dms", 0, "N 0° 0' 0.00\""],
	["lat", "dms", 59.99999999, "N 60° 0' 0.00\""],
	["lat", "dms", 59.9999995, "N 60° 0' 0.00\""],
	["lat", "dms", 89.9999999, "N 90° 0' 0.00\""],
	["lat", "dms", 12.3456789, "N 12° 20' 44.44\""],
	["long", "dd", 59.329323, "59.329323"],
	["long", "dd", 18.068581, "18.068581"],
	["long", "dd", -33.875, "-33.875000"],
	["long", "dd", -70.5, "-70.500000"],
	["long", "dd", 0, "0.000000"],
	["long", "dd", 59.99999999, "60.000000"],
	["long", "dd", 59.9999995, "60.000000"],
	["long", "dd", 89.9999999, "90.000000"],
	["long", "dd", 12.3456789, "12.345679"],
	["long", "dm", 59.329323, "E 59° 19.7594'"],
	["long", "dm", 18.068581, "E 18° 4.1149'"],
	["long", "dm", -33.875, "W 33° 52.5000'"],
	["long", "dm", -70.5, "W 70° 30.0000'"],
	["long", "dm", 0, "E 0° 0.0000'"],
	["long", "dm", 59.99999999, "E 60° 0.0000'"],
	["long", "dm", 59.9999995, "E 60° 0.0000'"],
	["long", "dm", 89.9999999, "E 90° 0.0000'"],
	["long", "dm", 12.3456789, "E 12° 20.7407'"],
	["long", "dms", 59.329323, "E 59° 19' 45.56\""],
	["long", "dms", 18.068581, "E 18° 4' 6.89\""],
	["long", "dms", -33.875, "W 33° 52' 30.00\""],
	["long", "dms", -70.5, "W 70° 30' 0.00\""],
	["long", "dms", 0, "E 0° 0' 0.00\""],
	["long", "dms", 59.99999999, "E 60° 0' 0.00\""],
	["long", "dms", 59.9999995, "E 60° 0' 0.00\""],
	["long", "dms", 89.9999999, "E 90° 0' 0.00\""],
	["long", "dms", 12.3456789, "E 12° 20' 44.44\""],
];

const PLACES = {
	Stockholm: [59.329323, 18.068581], Goteborg: [57.70887, 11.97456],
	Malmo: [55.604981, 13.003822], Kiruna: [67.8558, 20.2253]
};

/* ── The grids ───────────────────────────────────────────────────────── */

const RT90 = Object.keys(P.rt90_zones), SWEREF = Object.keys(P.sweref99_zones);
const ALL = RT90.concat(SWEREF);
same('six RT 90 zones', RT90, ['rt90_7.5_gon_v', 'rt90_5.0_gon_v', 'rt90_2.5_gon_v', 'rt90_0.0_gon_v',
	'rt90_2.5_gon_o', 'rt90_5.0_gon_o']);
same('thirteen SWEREF 99 grids', SWEREF.length, 13);
same('the national grids', ALL.filter(p => (P.rt90_zones[p] || P.sweref99_zones[p]).national),
	['rt90_2.5_gon_v', 'sweref_99_tm']);
const tm = P.sweref99_zones.sweref_99_tm;
same('SWEREF 99 TM: meridian, scale, false easting', [tm.central_meridian, tm.scale, tm.false_easting],
	[15, 0.9996, 500000]);
for (const p of SWEREF.filter(p => p !== 'sweref_99_tm')) {
	const z = P.sweref99_zones[p];
	const named = Number(p.slice(10, 12)) + Number(p.slice(12, 14)) / 60;	/* sweref_99_1330: 13.5 */
	same(p + ': the meridian it is named for, scale 1, false easting 150 000',
		[z.central_meridian, z.scale, z.false_easting], [named, 1, 150000]);
}
check('an unknown grid is refused', (() => {
	try { P.to_grid('nonsense', 59, 18); return false; } catch (e) { return /Unknown projection/.test(e.message); }
})());
same('latitude and longitude pass through', P.to_grid('wgs84_dd', 59.329323, 18.068581), [59.329323, 18.068581]);

/* Each grid's EPSG code, by which map programs know it, and its name. */
same('the grids\' EPSG codes', ALL.map(p => P.grid_params(p).epsg),
	[3019, 3020, 3021, 3022, 3023, 3024, 3006, 3007, 3008, 3009, 3010, 3011, 3012, 3013, 3014, 3015, 3016, 3017, 3018]);
same('... and names', ALL.map(P.grid_name), ['RT 90 7.5 gon V', 'RT 90 5 gon V', 'RT 90 2.5 gon V', 'RT 90 0 gon', 'RT 90 2.5 gon O',
	'RT 90 5 gon O', 'SWEREF 99 TM', 'SWEREF 99 12 00', 'SWEREF 99 13 30', 'SWEREF 99 15 00', 'SWEREF 99 16 30', 'SWEREF 99 18 00',
	'SWEREF 99 14 15', 'SWEREF 99 15 45', 'SWEREF 99 17 15', 'SWEREF 99 18 45', 'SWEREF 99 20 15', 'SWEREF 99 21 45', 'SWEREF 99 23 15']);
same('what a pair is called: X and Y in RT 90, N and E in SWEREF 99',
	[P.axis_names('rt90_0.0_gon_v'), P.axis_names('sweref_99_tm'), P.axis_names('wgs84_dms')], [['X', 'Y'], ['N', 'E'], ['Latitude', 'Longitude']]);

/* ── Lantmäteriet's control points ───────────────────────────────────── */

const angle = ([d, m, s]) => d + m / 60 + s / 3600;
for (const [name, point] of Object.entries(CONTROL_POINTS)) {
	const [lat, lon] = point.sweref.map(angle), bessel = point.bessel.map(angle);
	const place = P.to_latlon('rt90_2.5_gon_v', ...point.rt90), national = P.rt90_zones['rt90_2.5_gon_v'];
	near('control point ' + name + ': from RT 90 to the latitude', place[0], lat, 1e-9);
	near('control point ' + name + ': ... and the longitude', place[1], lon, 1e-9);
	near('control point ' + name + ': to RT 90, X', P.to_grid('rt90_2.5_gon_v', lat, lon)[0], point.rt90[0], 0.0011);
	near('control point ' + name + ': ... and Y', P.to_grid('rt90_2.5_gon_v', lat, lon)[1], point.rt90[1], 0.0011);
	near('control point ' + name + ': to SWEREF 99 TM, N', P.to_grid('sweref_99_tm', lat, lon)[0], point.tm[0], 0.0011);
	near('control point ' + name + ': ... and E', P.to_grid('sweref_99_tm', lat, lon)[1], point.tm[1], 0.0011);
	const on_bessel = P.grid_to_geodetic(national.bessel, ...point.rt90);
	near('control point ' + name + ': the latitude on Bessel\'s ellipsoid', on_bessel[0], bessel[0], 1e-9);
	near('control point ' + name + ': ... and the longitude', on_bessel[1], bessel[1], 1e-9);
}
/* Its page on RT 90 has a pair in 2.5 gon V and the same place in 5 gon V. */
const example = P.to_grid('rt90_5.0_gon_v', ...P.to_latlon('rt90_2.5_gon_v', 6200000, 1300000));
near('from RT 90 2.5 gon V to 5 gon V: X', example[0], 6195783.588, 0.0011);
near('... and Y', example[1], 1440736.999, 0.0011);
const example_back = P.to_grid('rt90_2.5_gon_v', ...P.to_latlon('rt90_5.0_gon_v', 6195783.588, 1440736.999));
near('... and back: X', example_back[0], 6200000, 0.0011);
near('... and Y', example_back[1], 1300000, 0.0011);

/* ── SWEREF 99 TM against EPSG:3006 ──────────────────────────────────── */

const stockholm = P.to_grid('sweref_99_tm', 59.329323, 18.068581);
near('SWEREF 99 TM at Stockholm: N as EPSG:3006 has it', stockholm[0], 6580745.518, 0.02);
near('SWEREF 99 TM at Stockholm: E as EPSG:3006 has it', stockholm[1], 674570.668, 0.02);

/* ── Every grid at four places, and back ─────────────────────────────── */

for (const p of ALL) {
	for (const [name, [lat, lon]] of Object.entries(PLACES)) {
		const g = P.to_grid(p, lat, lon), want = GRID[p][name];
		near(p + ' at ' + name + ': northing', g[0], want[0], 0.0015);
		near(p + ' at ' + name + ': easting', g[1], want[1], 0.0015);
		const back = P.to_latlon(p, want[0], want[1]);
		near(p + ' at ' + name + ': back to the latitude', back[0], lat, 2e-8);
		near(p + ' at ' + name + ': back to the longitude', back[1], lon, 2e-8);
	}
}
for (const p of ALL) {
	let worst = 0;
	for (let lat = 55; lat <= 69.5; lat += 0.5) {
		for (let lon = 10.5; lon <= 24.5; lon += 0.5) {
			const g = P.to_grid(p, lat, lon), back = P.to_latlon(p, g[0], g[1]);
			worst = Math.max(worst, Math.abs(back[0] - lat), Math.abs(back[1] - lon));
		}
	}
	check(p + ': there and back over Sweden within 2e-8 degrees', worst <= 2e-8, worst);
}

/* A pair typed to the millimetre is that pair again: 1,000 in each grid, over
   Sweden's length and the width it has in the grid. */
let seed = 1;
const random = () => (seed = seed * 48271 % 2147483647) / 2147483647;
for (const p of ALL) {
	const moved = [];
	for (let i = 0; i < 1000; i++) {
		const place = P.to_grid(p, 55.2 + 13.8 * random(), 11 + 13 * random());
		const pair = place.map(v => Number((v + random()).toFixed(3)));
		const back = P.to_grid(p, ...P.to_latlon(p, ...pair));
		if (back.some((v, k) => v.toFixed(3) !== pair[k].toFixed(3))) moved.push([pair, back]);
	}
	check(p + ': pairs typed to the millimetre come back as typed', moved.length === 0, moved.length + ': ' + JSON.stringify(moved[0]));
}

/* ── Where a grid does not reach ─────────────────────────────────────── */

same('a pair in Oslo and in London', [[59.91, 10.75], [51.5, -0.12]].map(ll => !!P.grid_at('sweref_99_tm', ...ll)), [true, true]);
same('none in Sydney, on the other side of the earth, or off it',
	[[-33.9, 151.2], [0, 105], [59, -165], [95, 18], [59, 200], [NaN, 18]].map(ll => P.grid_at('sweref_99_tm', ...ll)), [null, null, null, null, null, null]);
for (const p of ALL) {
	const bad = [];
	for (let lat = -90; lat <= 90; lat += 10) {
		for (let lon = -180; lon <= 180; lon += 10) {
			const pair = P.grid_at(p, lat, lon), back = pair && P.to_latlon(p, ...pair);
			if (pair && !(Math.abs(back[0] - lat) < 1e-5 && Math.abs(back[1] - lon) < 1e-5)) bad.push([lat, lon, pair]);
		}
	}
	check(p + ': over the whole earth, a pair that leads back or none', bad.length === 0, JSON.stringify(bad.slice(0, 3)));
}
same('no place for numbers that are none', [[59, 18], [1e300, 1e300], [5e7, 9e7], [6580745, 99999999], [NaN, 1]].map(xy => P.place_at('sweref_99_tm', ...xy) !== null),
	[true, false, false, false, false]);
near('a place for a pair in Sweden', P.place_at('sweref_99_tm', 6580745.518, 674570.668)[0], 59.329323, 1e-8);

/* ── Zones ───────────────────────────────────────────────────────────── */

for (const [name, lat, lon, want] of ZONES) {
	same(name + ': in ' + (want.join(', ') || 'no zone'),
		ALL.filter(p => P.point_in_zone_bounds(P.get_zone_bounds(p), lat, lon)), want);
}
same('latitude and longitude have no zone', P.get_zone_bounds('wgs84_dd'), null);
same('a national grid: Swedish territory', P.get_zone_bounds('sweref_99_tm'), { territory: true });
const band = P.get_zone_bounds('rt90_0.0_gon_v');
check('a local RT 90 zone: 2.25 degrees of longitude and a hair, within Swedish territory',
	band.east - band.west > 2.25 && band.east - band.west < 2.2501 && band.territory === true, JSON.stringify(band));
/* A place where two strips meet was once in neither: there was a metre
   between them. */
const MERIDIANS = RT90.map(p => P.rt90_zones[p].central_meridian).sort((a, b) => a - b), nowhere = [];
for (let i = 1; i < MERIDIANS.length; i++) {
	const lon = (MERIDIANS[i - 1] + MERIDIANS[i]) / 2;
	for (const lat of [57, 60, 63, 66]) {
		const zones = P.zones_at(lat, lon);
		if (zones && !zones.rt90) nowhere.push([lat, lon]);
	}
}
same('where two RT 90 strips meet, a place is in one of them', nowhere, []);
same('RT 90 5 gon O ends at 24.35 E', P.get_zone_bounds('rt90_5.0_gon_o').east, 24.35);
/* Each local zone 1.25 gon to both sides of where its meridian lies in SWEREF 99. */
for (const [zone, west, east] of [['rt90_7.5_gon_v', 10.18125, 12.43125], ['rt90_5.0_gon_v', 12.43127, 14.68127], ['rt90_0.0_gon_v', 16.9313, 19.1813],
	['rt90_2.5_gon_o', 19.18132, 21.43132], ['rt90_5.0_gon_o', 21.43133, 24.35]]) {
	const edges = P.get_zone_bounds(zone);
	near('the western edge of ' + zone, edges.west, west, 2e-5);
	near('... and its eastern', edges.east, east, 2e-5);
}
same('latitude and longitude have a name too', P.grid_name('wgs84_dd'), 'WGS 84 / SWEREF 99');
same('a local SWEREF 99 zone: its area', P.get_zone_bounds('sweref_99_1200'), { area: 'sweref_99_1200' });
same('no zone, no flag', P.point_in_zone_bounds(null, 0, 0), true);

/* Every point of Swedish territory is in one local SWEREF 99 zone, and no
   point outside it in any: a grid of points over Sweden, off the round
   numbers some of the territory's corners are on. */
const LOCAL = SWEREF.filter(p => !P.sweref99_zones[p].national);
let inSweden = 0, outside = 0;
const astray = [];
for (let lat = 55.00123; lat < 69.1; lat += 0.05) {
	for (let lon = 10.50321; lon < 24.2; lon += 0.1) {
		const zones = LOCAL.filter(p => P.point_in_zone_bounds(P.get_zone_bounds(p), lat, lon));
		const sweden = P.point_in_zone_bounds({ territory: true }, lat, lon);
		if (sweden) inSweden++; else outside++;
		if (zones.length !== (sweden ? 1 : 0)) astray.push([+lat.toFixed(5), +lon.toFixed(5), zones]);
	}
}
check('the local SWEREF 99 zones fill Swedish territory, one to a point (' + inSweden +
	' points in Sweden, ' + outside + ' outside)', astray.length === 0 && inSweden > 10000,
	astray.length + ' astray: ' + JSON.stringify(astray.slice(0, 5)));

/* The local zones the page names for a place. */
for (const [name, lat, lon, rt90, sweref99] of [
	['Stockholm', 59.329323, 18.068581, 'rt90_0.0_gon_v', 'sweref_99_1800'],
	['Malmo', 55.605, 13.0038, 'rt90_5.0_gon_v', 'sweref_99_1330'],
	['Norrkoping, in the national zone\'s own band', 58.594, 16.18, 'rt90_2.5_gon_v', 'sweref_99_1630'],
	['Haparanda', 65.8355, 24.1368, 'rt90_5.0_gon_o', 'sweref_99_2315'],
]) same('the local zones of ' + name, P.zones_at(lat, lon), { rt90, sweref99 });
same('... and of Halden, in Norway', P.zones_at(59.12, 11.387), null);
{
	const without = [];
	for (const [name, lat, lon, want] of ZONES) {
		const zones = P.zones_at(lat, lon);
		if (!want.length !== (zones === null)) without.push(name);
		else if (zones && (want.indexOf(zones.rt90) < 0 && zones.rt90 !== 'rt90_2.5_gon_v' || want.indexOf(zones.sweref99) < 0)) without.push(name);
	}
	same('zones_at agrees with the zones each place is in', without, []);
}

/* ── Latitude and longitude, read and written ────────────────────────── */

for (const [axis, format, text, want] of PARSE) {
	const got = P.parse_angle(text, axis, format);
	check('read ' + axis + ' ' + format + ' ' + JSON.stringify(text),
		want === null ? got === null : Math.abs(got - want) < 1e-12, got + ', expected ' + want);
}
for (const [axis, format, value, want] of FORMAT) {
	same('write ' + axis + ' ' + format + ' ' + value, P.format_angle(value, axis, format), want);
}
same('nothing to write', P.format_angle(null, 'lat', 'dd'), '');
{
	const below = [];
	for (let minutes = 0; minutes < 90 * 60; minutes++) {
		const text = P.format_angle(minutes / 60 - 0.005 / 3600, 'lat', 'dms');
		if (text.includes('-')) below.push(text);
	}
	same('no seconds below none, half of the last place under any whole minute', below, []);
}

/* Rounded at the half of the last place shown, with the carry into the
   minutes and degrees, south and west as north and east. */
const D = (degrees, minutes, seconds) => degrees + minutes / 60 + (seconds || 0) / 3600;
for (const [value, axis, format, want] of [
	[D(18, 4, 6.894999), 'long', 'dms', "E 18° 4' 6.89\""],
	[D(18, 4, 6.895001), 'long', 'dms', "E 18° 4' 6.90\""],
	[-D(18, 4, 6.894999), 'long', 'dms', "W 18° 4' 6.89\""],
	[-D(18, 4, 6.895001), 'long', 'dms', "W 18° 4' 6.90\""],
	[D(59, 59, 59.996), 'lat', 'dms', "N 60° 0' 0.00\""],
	[-D(59, 59, 59.996), 'lat', 'dms', "S 60° 0' 0.00\""],
	[-D(70, 30), 'lat', 'dms', "S 70° 30' 0.00\""],
	[D(17, 1.234449), 'long', 'dm', "E 17° 1.2344'"],
	[D(17, 1.234451), 'long', 'dm', "E 17° 1.2345'"],
	[-D(17, 1.234449), 'long', 'dm', "W 17° 1.2344'"],
	[-D(17, 1.234451), 'long', 'dm', "W 17° 1.2345'"],
	[D(17, 59.99996), 'long', 'dm', "E 18° 0.0000'"],
	[-D(70, 30), 'lat', 'dm', "S 70° 30.0000'"],
	[D(18, 4, 6.8949999), 'long', 'dd', '18.068582'],
	[-D(18, 4, 6.8949999), 'long', 'dd', '-18.068582'],
]) same('write ' + axis + ' ' + format + ' ' + value, P.format_angle(value, axis, format), want);

/* ── A bulk row ──────────────────────────────────────────────────────── */

function row(a, b, parseError) {
	return { sourceLine: 7, fields: [String(a), String(b), 'P1'], input1: a, input2: b, id: 'P1',
		parseError: parseError || null };
}
function convert(from, to, r) {
	return P.convert_row(r, 4, from, to, P.get_zone_bounds(from), P.get_zone_bounds(to));
}
let r = convert('wgs84_dd', 'sweref_99_tm', row(59.329323, 18.068581));
same('a row in Sweden: valid', [r.status, r.error, r.outside], ['valid', null, false]);
same('a row keeps where it came from', [r.index, r.sourceLine, r.id, r.fields], [4, 7, 'P1', ['59.329323', '18.068581', 'P1']]);
near('a row converted: N', r.output1, 6580745.518, 0.0015);
near('a row converted: E', r.output2, 674570.668, 0.0015);
same('a row\'s result, field by field', Object.keys(r), ['index', 'sourceLine', 'id', 'fields', 'input1', 'input2',
	'status', 'error', 'outside', 'outsideOf', 'lat', 'lon', 'output1', 'output2']);
r = convert('wgs84_dd', 'sweref_99_tm', row(59.12, 11.387));
same('a row in Norway: outside Sweden, and converted', [r.status, r.outside, r.outsideOf, Number.isFinite(r.output1)], ['outside', true, 'Sweden', true]);
r = convert('rt90_2.5_gon_o', 'wgs84_dd', row(GRID['rt90_2.5_gon_o'].Stockholm[0], GRID['rt90_2.5_gon_o'].Stockholm[1]));
same('a row outside the zone it is read in: outside that', [r.status, r.outside, r.outsideOf], ['outside', true, 'RT 90 2.5 gon O']);
near('... and converted all the same', r.output1, 59.329323, 2e-8);
r = convert('rt90_2.5_gon_o', 'sweref_99_1200', row(...GRID['rt90_2.5_gon_o'].Stockholm));
same('... and the one it is converted to: outside both', r.outsideOf, 'RT 90 2.5 gon O and SWEREF 99 12 00');
r = convert('rt90_2.5_gon_o', 'rt90_2.5_gon_o', row(...GRID['rt90_2.5_gon_o'].Stockholm));
same('... or the same one: once', r.outsideOf, 'RT 90 2.5 gon O');
r = convert('sweref_99_1200', 'sweref_99_tm', row(...P.to_grid('sweref_99_1200', 59.12, 11.387)));
same('a row in Norway from a local zone: outside Sweden, which says it', r.outsideOf, 'Sweden');
r = convert('wgs84_dd', 'sweref_99_tm', row(-33.9, 151.2));
same('a row in Sydney: too far off for the grid', [r.status, r.error, 'output1' in r], ['error', 'Too far from Sweden for SWEREF 99 TM', false]);
r = convert('wgs84_dd', 'sweref_99_tm', row(NaN, 18, 'Coordinates must be numeric'));
same('a row that could not be read: its error, no result', [r.status, r.error, 'output1' in r],
	['error', 'Coordinates must be numeric', false]);
r = convert('wgs84_dd', 'sweref_99_tm', row(95, 18));
same('a latitude over 90: an error', [r.status, r.error], ['error', 'Latitude 95 is not between -90 and 90']);
r = convert('wgs84_dd', 'sweref_99_tm', row(59, 200));
same('a longitude over 180: an error', [r.status, r.error], ['error', 'Longitude 200 is not between -180 and 180']);
r = convert('sweref_99_tm', 'wgs84_dd', row(65807450, 67457000));
same('a grid position off the earth: an error', [r.status, r.error], ['error', 'N 65807450, E 67457000 is no place in SWEREF 99 TM']);
r = convert('rt90_0.0_gon_v', 'wgs84_dd', row(1628831, 65809110));
same('... X and Y in RT 90', r.error, 'X 1628831, Y 65809110 is no place in RT 90 0 gon');
r = convert('wgs84_dd', 'wgs84_dd', row(-33.9, 151.2));
same('latitude and longitude to themselves, anywhere', [r.status, r.output1, r.output2], ['valid', -33.9, 151.2]);

/* ── The bulk worker ─────────────────────────────────────────────────── */

check('on the page, proj-grids.js answers no messages', P.onmessage === undefined);
const posts = [];
const W = load(['proj/js/gausskruger.js', 'proj/js/sweref99-zones.js', 'proj/js/proj-grids.js'],
	{ importScripts() {}, postMessage: m => posts.push(m) });
check('in a worker, proj-grids.js answers messages', typeof W.onmessage === 'function');
const rows = [];
for (let i = 0; i < 2500; i++) rows.push(row(55.5 + i * 0.005, 12 + (i % 100) * 0.1));
rows[17] = row(NaN, 1, 'Coordinates must be numeric');
W.onmessage({ data: { job: 9, rows, from: 'wgs84_dd', to: 'sweref_99_1800' } });
same('the worker: progress after each 1000 rows, then the results',
	posts.map(m => [m.type, m.job, m.done, m.total]),
	[['progress', 9, 1000, 2500], ['progress', 9, 2000, 2500], ['progress', 9, 2500, 2500], ['complete', 9, undefined, undefined]]);
same('the worker\'s results are the page\'s', posts[3] && posts[3].results,
	P.convert_rows(rows, 'wgs84_dd', 'sweref_99_1800', 0, rows.length, []));

done();
