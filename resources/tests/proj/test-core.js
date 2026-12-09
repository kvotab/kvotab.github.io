#!/usr/bin/env node
/* proj.html's conversions in Node: no page and no browser.

   The page's own scripts are loaded as the page and its bulk worker load
   them - gausskruger.js, lat_lon_conv.js, sweref99-zones.js and
   proj-grids.js - into a context of their own, and checked for:

   - the grids: six RT 90 zones and thirteen SWEREF 99 ones, the national
     ones marked, the SWEREF 99 parameters;
   - SWEREF 99 TM at Stockholm against EPSG:3006, within 2 cm;
   - every grid at four places, to the millimetre (GRID), and back;
   - every grid there and back over Sweden, within 2e-8 degrees;
   - the zones a place is in (ZONES): a national grid's is Swedish territory
     out to the median lines at sea, a local RT 90 zone's its longitude band
     within that territory, a local SWEREF 99 zone's its part of that
     territory - and those twelve parts fill it, one zone to a point;
   - latitudes and longitudes read and written in the three formats (PARSE,
     FORMAT), rounded at the half of the last place shown;
   - a bulk row's result: valid, outside, or an error and its message;
   - the bulk worker, as proj-grids.js runs in one: progress after every
     1000 rows, then the same results as convert_rows() on the page.

   GRID, ZONES, PARSE and FORMAT hold what the page computed before its
   scripts were reorganised on 2026-12-09, and the scripts since give the
   same bit for bit, but for south and west in FORMAT: those were written
   one unit of the last place too small, and are now rounded as north and
   east are. And but for the places in ZONES at the coast, on an island or
   on a lake, which the page put in no local SWEREF 99 zone then, going by
   the zones' outlines alone; and the exclave, the two places at sea and the
   four by the border, which were not among them.

       node resources/tests/proj/test-core.js

   Exit status is 0 when every check passes. */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const JS = path.resolve(__dirname, '../../js');

/* The scripts in a context of their own. One given importScripts is a
   worker's: there the global object is self. */
function load(files, extra) {
	const ctx = Object.assign({ console }, extra || {});
	vm.createContext(ctx);
	if (ctx.importScripts) ctx.self = ctx;
	for (const f of files) vm.runInContext(fs.readFileSync(path.join(JS, f), 'utf8'), ctx, { filename: f });
	return ctx;
}

const P = load(['gausskruger.js', 'lat_lon_conv.js', 'sweref99-zones.js', 'proj-grids.js']);

let checks = 0;
const failures = [];
function check(label, ok, detail) {
	checks++;
	if (!ok) {
		failures.push(label);
		detail = detail === undefined ? '' : String(detail);
		if (detail.length > 400) detail = detail.slice(0, 400) + ' ...';
		console.log('FAIL  ' + label + (detail ? ': ' + detail : ''));
	}
}
function near(label, got, want, tolerance) {
	check(label, Math.abs(got - want) <= tolerance, got + ', expected ' + want + ' within ' + tolerance);
}
function same(label, got, want) {
	check(label, JSON.stringify(got) === JSON.stringify(want),
		JSON.stringify(got) + ', expected ' + JSON.stringify(want));
}

/* Northing and easting of each grid at four places. */
const GRID = {
	"rt90_7.5_gon_v": { Stockholm: [6598279.093, 1884546.825], Goteborg: [6398425.573, 1539864.304], Malmo: [6165259.997, 1607014.124], Kiruna: [7556227.458, 1874268.473] },
	"rt90_5.0_gon_v": { Stockholm: [6587428.407, 1756784.583], Goteborg: [6399328.273, 1405760.55], Malmo: [6164089.436, 1465225.392], Kiruna: [7544301.685, 1780236.214] },
	"rt90_2.5_gon_v": { Stockholm: [6580911.174, 1628831.358], Goteborg: [6404684.588, 1271719.236], Malmo: [6167514.336, 1323456.077], Kiruna: [7535815.659, 1685892.816] },
	"rt90_0.0_gon_v": { Stockholm: [6578721.749, 1500782.627], Goteborg: [6414500.383, 1137829.644], Malmo: [6175539.53, 1181785.428], Kiruna: [7530771.369, 1591343.537] },
	"rt90_2.5_gon_o": { Stockholm: [6580858.247, 1372733.361], Goteborg: [6428786.396, 1004182.808], Malmo: [6188176.354, 1040294.164], Kiruna: [7529170.024, 1496693.432] },
	"rt90_5.0_gon_o": { Stockholm: [6587322.542, 1244778.328], Goteborg: [6447558.021, 870872.023], Malmo: [6205442.523, 899065.132], Kiruna: [7531011.9, 1402046.976] },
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
	["lat", "dm", "59.5", 59.00833333333333],
	["lat", "dm", "59", 59],
	["long", "dm", "E 18° 4.1149'", 18.068581666666667],
	["long", "dm", "18 04", 18.066666666666666],
	["long", "dm", "ö 18 4,25", 18.070833333333333],
	["long", "dm", "w 70 30", -70.5],
	["lat", "dms", "N 59° 19' 45.56\"", 59.32932222222223],
	["lat", "dms", "59 19 45", 59.32916666666667],
	["lat", "dms", "59 19 45,5", 59.329305555555564],
	["lat", "dms", "59°19'45\"S", -59.32916666666667],
	["lat", "dms", "59 19", 59.31666666666667],
	["lat", "dms", "90 0 1", null],
	["long", "dms", "E 18° 4' 6.89\"", 18.068580555555553],
	["long", "dms", "v 18 4 6.5", -18.06847222222222],
	["long", "dms", "180 0 0", 180],
	["long", "dms", "18 4 6.89", 18.068580555555553],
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

/* ── Zones ───────────────────────────────────────────────────────────── */

for (const [name, lat, lon, want] of ZONES) {
	same(name + ': in ' + (want.join(', ') || 'no zone'),
		ALL.filter(p => P.point_in_zone_bounds(P.get_zone_bounds(p), lat, lon)), want);
}
same('latitude and longitude have no zone', P.get_zone_bounds('wgs84_dd'), null);
same('a national grid: Swedish territory', P.get_zone_bounds('sweref_99_tm'), { territory: true });
const band = P.get_zone_bounds('rt90_0.0_gon_v');
check('a local RT 90 zone: 2.25 degrees of longitude, within Swedish territory',
	Math.abs(band.east - band.west - 2.25) < 1e-9 && band.territory === true, JSON.stringify(band));
same('RT 90 5 gon O ends at 24.35 E', P.get_zone_bounds('rt90_5.0_gon_o').east, 24.35);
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
	'status', 'error', 'outside', 'lat', 'lon', 'output1', 'output2']);
r = convert('wgs84_dd', 'sweref_99_tm', row(59.12, 11.387));
same('a row in Norway: outside, and converted', [r.status, r.outside, Number.isFinite(r.output1)], ['outside', true, true]);
r = convert('rt90_2.5_gon_o', 'wgs84_dd', row(GRID['rt90_2.5_gon_o'].Stockholm[0], GRID['rt90_2.5_gon_o'].Stockholm[1]));
same('a row outside the zone it is read in: outside', [r.status, r.outside], ['outside', true]);
near('... and converted all the same', r.output1, 59.329323, 2e-8);
r = convert('wgs84_dd', 'sweref_99_tm', row(NaN, 18, 'Coordinates must be numeric'));
same('a row that could not be read: its error, no result', [r.status, r.error, 'output1' in r],
	['error', 'Coordinates must be numeric', false]);
r = convert('wgs84_dd', 'sweref_99_tm', row(95, 18));
same('a latitude over 90: an error', [r.status, r.error], ['error', 'Invalid geographic result']);
r = convert('wgs84_dd', 'sweref_99_tm', row(59, 200));
same('a longitude over 180: an error', [r.status, r.error], ['error', 'Invalid geographic result']);
r = convert('sweref_99_tm', 'wgs84_dd', row(1e300, 1e300));
same('a grid position off the earth: an error', [r.status, r.error], ['error', 'Invalid geographic result']);
r = convert('wgs84_dd', 'wgs84_dd', row(-33.9, 151.2));
same('latitude and longitude to themselves, anywhere', [r.status, r.output1, r.output2], ['valid', -33.9, 151.2]);

/* ── The bulk worker ─────────────────────────────────────────────────── */

check('on the page, proj-grids.js answers no messages', P.onmessage === undefined);
const posts = [];
const W = load(['gausskruger.js', 'sweref99-zones.js', 'proj-grids.js'],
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

console.log(checks + ' checks, ' + failures.length + ' failed');
/* Not process.exit(): on macOS a pipe is written asynchronously, and exiting
   at once can lose the end of a long report. */
process.exitCode = failures.length ? 1 : 0;
