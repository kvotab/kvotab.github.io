#!/usr/bin/env node
/* What proj.html reads and writes as text, in Node: no page and no browser.

   The page's own scripts - proj-read.js and proj-files.js, and what they
   stand on - are loaded into a context of their own, and checked for:

   - one number and one angle, as people and programs write them (NUMBERS,
     ANGLES);
   - a position in the box at the top (POSITIONS): pairs of angles in any
     notation and either order, pairs in a grid with and without its name,
     links to maps, points as GIS programs write them; numbers that are a
     place in several local zones, which are to be chosen among; and what is
     no position, which is an error in words or a name to look for;
   - what is looked for by name (WORDS): whether the words are an address, and
     its house number; and Nominatim's answers, made up here, as the lines of
     a list: one for a street in many pieces or a house with shops in it, and
     what tells it from others of its name;
   - a list (LISTS): what splits it, whether it has a header, which columns
     are read, the line each row is on, and the grid its numbers are surely in;
     numbers with commas or spaces of their own (SPLIT_NUMBERS); and three
     places in every way of writing them, separator, shape and header, each
     list read as those three places;
   - files read into the list: text in the encodings Windows and Excel write,
     workbooks, GeoJSON, and what is refused and in what words;
   - the converted list as CSV, GeoJSON, KML, GPX and a workbook, which is
     read back with the library that wrote it (vendors/js/xlsx...).

   GPX and KML are read with the browser's DOMParser: test-ui.py opens those.
   The conversions are test-core.js's.

       node proj/tests/test-read.js

   Exit status is 0 when every check passes. */
'use strict';
const path = require('path');
const { ROOT, load, check, near, same, done } = require('./node.js');

const XLSX = require(path.join(ROOT, 'vendors/js/xlsx-0.20.3.full.min.js'));
const P = load(['resources/js/kvot-safe.js', 'proj/js/gausskruger.js', 'proj/js/lat_lon_conv.js', 'proj/js/sweref99-zones.js',
	'proj/js/proj-grids.js', 'proj/js/proj-read.js', 'proj/js/proj-places.js', 'proj/js/proj-files.js'], { Blob, TextDecoder, XLSX, location: { origin: 'https://kvotab.se' } });

/* ── One number, one angle ───────────────────────────────────────────── */

const NUMBERS = [
	['59.3', 59.3], ['59,3', 59.3], [' 12 ', 12], ['-7', -7], ['\u22127,5', -7.5], ['+7', 7], ['1e3', 1000],
	['6 580 911', 6580911], ['6\u00a0580\u00a0911,174', 6580911.174], ['674\u202f570', 674570],
	['6 580 91', NaN], ['65 80 911', NaN], ['59.3 18', NaN], ['1.234,5', NaN], ['', NaN], ['  ', NaN], [null, NaN], [undefined, NaN], ['x', NaN], ['59.3°', NaN],
];
for (const [text, want] of NUMBERS) {
	const got = P.read_number(text);
	check('the number in ' + JSON.stringify(text), Object.is(got, want), got + ', expected ' + want);
}

/* Any of the three notations, with any program's marks; figures that could be
   parted in more ways than one are none. */
const ANGLES = [
	['lat', '59.329323', 59.329323], ['lat', '59.329323°', 59.329323], ['lat', '59,329323° N', 59.329323], ['lat', '−33,9', -33.9],
	['lat', 'N 59° 19.7594\'', 59.32932333], ['lat', '59° 19\' 45.56" N', 59.32932222], ['lat', '59°19′45.56″N', 59.32932222],
	['lat', '59° 19’ 45.56” N', 59.32932222], ['lat', "59º19'45.56''N", 59.32932222], ['lat', '59 deg 19\' 45.56" N', 59.32932222],
	['lat', '59:19:45.56', 59.32932222], ['lat', '59 19 45', 59.32916667], ['lat', 's 33 52,5', -33.875],
	['long', 'E 18° 4\' 6.89"', 18.06858056], ['long', '18°4\'6.89"Ö', 18.06858056], ['long', '18 4 O', 18.06666667], ['long', 'V 70 30', -70.5],
	['long', '181', null], ['lat', '91', null], ['lat', '5919', null], ['lat', '59 1945', null], ['lat', '59 60', null], ['lat', 'Uppsala', null], ['lat', '', null],
	['lat', '59.3 E', null], ['lat', '59 59 59', 59.99972222], ['lat', '59 19 60', null], ['lat', '59 199', null], ['long', '1234 5', null], ['long', '180', 180],
];
for (const [axis, text, want] of ANGLES) {
	const got = P.read_angle(text, axis);
	check('the ' + axis + ' in ' + JSON.stringify(text), want === null ? got === null : Math.abs(got - want) < 1e-8, got + ', expected ' + want);
}

/* ── A position ──────────────────────────────────────────────────────── */

const NATIONAL = { rt90: 'rt90_2.5_gon_v', sweref99: 'sweref_99_tm' };
const S = [59.329323, 18.068581];	/* Stockholm */

/* A reading in short: what was read, and how. A place is said to be S when it
   is Stockholm's within what whole metres leave open. */
function reading(text, chosen) {
	const r = P.read_position(text, chosen || NATIONAL);
	if (r === null) return null;
	if (r.error) return 'error: ' + r.error;
	if (r.choose) return 'choose: ' + r.choose.map(z => P.grid_name(z.projection).slice(-5)).join(', ');
	const there = Math.abs(r.lat - S[0]) < 2e-5 && Math.abs(r.lon - S[1]) < 2e-5;
	return (there ? 'S' : r.lat.toFixed(4) + ' ' + r.lon.toFixed(4)) + ' ' + r.source + (r.swapped ? ' swapped' : '') +
		(r.link ? ' in a link' : '') + (r.name ? ' ' + r.name : '');
}
const ONE = 'error: That is one coordinate. A position takes two.';
const NONE = 'error: These numbers are no position: not a latitude and longitude, nor a pair in a Swedish grid.';
const NO_LINK = 'error: There is no position in this link.';
const TM = 'S grid SWEREF 99 TM', RT = 'S grid RT 90 2.5 gon V';

const POSITIONS = [
	/* Degrees, whatever stands between them. */
	['59.329323, 18.068581', 'S angles'], ['59.329323 18.068581', 'S angles'], ['59.329323,18.068581', 'S angles'], ['59.329323\t18.068581', 'S angles'],
	['59,329323 18,068581', 'S angles'], ['59,329323, 18,068581', 'S angles'], ['59,329323;18,068581', 'S angles'], ['59,329323,18,068581', 'S angles'],
	['59.329323°, 18.068581°', 'S angles'], ['59.329323° N, 18.068581° E', 'S angles'], ['N59.329323E18.068581', 'S angles'], ['59.329323N18.068581E', 'S angles'],
	['(59.329323, 18.068581)', 'S angles'], ['Lat: 59.329323 Lon: 18.068581', 'S angles'], ['lat=59.329323&lon=18.068581', 'S angles'],
	['Latitud 59,329323 Longitud 18,068581', 'S angles'], ['Lat 59.329323\nLong 18.068581', 'S angles'], ['WGS84 59.329323, 18.068581', 'S angles'],
	['SWEREF 99 59.329323 18.068581', 'S angles'],
	/* ... in quotes, the two together or each, and with a comma after them. */
	['"59.329323, 18.068581"', 'S angles'], ['"59.329323","18.068581"', 'S angles'], ["'59.329323' '18.068581'", 'S angles'], ['"59,329323";"18,068581"', 'S angles'],
	['("59.329323", "18.068581")', 'S angles'], ['"59.329323 18.068581', 'S angles'], ['59.329323, 18.068581,', 'S angles'], ['59,329323 18,068581,', 'S angles'],
	/* ... decimal commas and nothing but a space between, however few decimals. */
	['59,33 18,07', '59.3300 18.0700 angles'], ['59,3 18,1', '59.3000 18.1000 angles'], ['59,33   18,07', '59.3300 18.0700 angles'], ['63 13,7 12 53,6', '63.2283 12.8933 angles'],
	['59,33, 18,07', '59.3300 18.0700 angles'], ['59,33,18,07', '59.3300 18.0700 angles'], ['lat 59,33 lon 18,07', '59.3300 18.0700 angles'],
	/* Longitude first: said by a letter or a word, or by where it is. */
	['E18.068581, N59.329323', 'S angles'], ['lon 18.068581 lat 59.329323', 'S angles'], ['18.068581, 59.329323', 'S angles swapped'],
	['[18.068581, 59.329323]', 'S angles swapped'], ['-33.8688, 151.2093', '-33.8688 151.2093 angles'], ['12, 55', '12.0000 55.0000 angles'],
	['13, 55.6', '55.6000 13.0000 angles swapped'],
	['91, 18', '18.0000 91.0000 angles swapped'], ['40.7128 N 74.0060 W', '40.7128 -74.0060 angles'],
	['longitude 20, latitude 10', '10.0000 20.0000 angles'], ['latitude 10, longitude 20', '10.0000 20.0000 angles'], ['längdgrad 20 breddgrad 10', '10.0000 20.0000 angles'],
	['lng 20 lat 10', '10.0000 20.0000 angles'], ['E 20, N 10', '10.0000 20.0000 angles'], ['20 E, 10 N', '10.0000 20.0000 angles'], ['öst 20 nord 10', '10.0000 20.0000 angles'],
	['10 S, 20 W', '-10.0000 -20.0000 angles'], ['20 V 10 S', '-10.0000 -20.0000 angles'], ['N 10, N 20', NONE], ['E 10, E 20', NONE], ['lat 10, lat 20', null],
	['latitude 18, longitude 59', '18.0000 59.0000 angles'], ['N 18, E 59', '18.0000 59.0000 angles'],
	['lat 10, 20', '10.0000 20.0000 angles'], ['20, lat 10', '10.0000 20.0000 angles'], ['lon 20, 10', '10.0000 20.0000 angles'], ['10, lon 20', '10.0000 20.0000 angles'],
	/* Minutes and seconds. */
	['59°19\'45.56"N 18°4\'6.89"E', 'S angles'], ['59°19\'45.56"N18°4\'6.89"E', 'S angles'], ['59° 19\' 45.56" N, 18° 4\' 6.89" E', 'S angles'],
	['N 59° 19\' 45.56" E 18° 4\' 6.89"', 'S angles'], ['59°19′45.56″N 18°4′6.89″E', 'S angles'], ['59° 19’ 45.56” N 18° 4’ 6.89” O', 'S angles'],
	['59 deg 19\' 45.56" N, 18 deg 4\' 6.89" E', 'S angles'], ['59:19:45.56, 18:04:06.89', 'S angles'], ['59 19 45.56 18 4 6.89', 'S angles'],
	['59 19.7594 18 4.1149', 'S angles'], ['N 59 19 45.56 E 18 4 6.89', 'S angles'], ["N 59° 19.7594', E 18° 4.1149'", 'S angles'],
	['"59°19\'45.56"N 18°4\'6.89"E"', 'S angles'], ['"59°19\'45.56""N","18°4\'6.89""E"', 'S angles'], ['59°19\'45.56" 18°4\'6.89"', 'S angles'],
	['59 19, 18 4 30', '59.3167 18.0750 angles'], ['N 59 19 30 E 18 4', '59.3250 18.0667 angles'], ['59 19 30 18 4', NONE],
	['SWEREF 99 59 20, 18 4', '59.3333 18.0667 angles'], ['SWEREF 99 59 20 18 4', '59.3333 18.0667 angles'], ['59 19 30 N 18 4 E', '59.3250 18.0667 angles'],
	['18 4 E 59 19 30 N', '59.3250 18.0667 angles'],
	/* A pair in a grid, in either order, with spaces between the thousands or
	   letters beside it. */
	['6580745, 674571', TM], ['6580745,674571', TM], ['6580745 674571', TM], ['674571 6580745', TM], ['6580745.518, 674570.668', TM], ['6580745,518 674570,668', TM],
	['6 580 745 674 571', TM], ['6 580 745,5 674 570,7', TM], ['SWEREF 99 TM 6 580 745,5 674 570,7', TM], ['"6580745","674571"', TM], ['N 6580745 E 674571', TM], ['N: 6 580 745 E: 674 571', TM], ['E 674571 N 6580745', TM], ['6580745N 674571E', TM],
	['X: 674571 Y: 6580745', TM], ['6580745 m, 674571 m', TM], ['6580745/674571', TM], ['6580745\t674571', TM],
	['Northing 6580745 Easting 674571', TM], ['Nord=6580745; Öst=674571', TM], ['Ö 674571, N 6580745', TM], ['6580745 EPSG:3006 674571', TM],
	['6580745 5000000', NONE], ['6580745 -200000', NONE], ['6580911 2300000', NONE],
	/* ... of a place abroad, and one that only a local zone can hold. */
	['6649444 262560', '59.9139 10.7522 grid SWEREF 99 TM'], ['6721227 1855238', '60.4518 22.2666 grid RT 90 2.5 gon V'],
	['6164696 118726', '55.6050 13.0038 grid SWEREF 99 13 30'], ['7596739 241479', '68.4411 22.4803 grid SWEREF 99 20 15'],
	['6164092 1465224', '55.6050 13.0038 grid RT 90 5 gon V'],
	['6580911 1628831', RT], ['X 6580911 Y 1628831', RT], ['x=6580911, y=1628831', RT], ['Y:1628831 X:6580911', RT],
	/* ... and the grid's name. */
	['SWEREF 99 TM N 6580745 E 674571', TM], ['SWEREF99 TM: 6580745, 674571', TM], ['6580745, 674571 (SWEREF 99 TM)', TM], ['6580745 674571 EPSG:3006', TM],
	['SWEREF 99 18 00 6579357, 153904', 'S grid SWEREF 99 18 00'], ['SWEREF99 1800: N 6579357 E 153904', 'S grid SWEREF 99 18 00'],
	['EPSG:3011 6579357 153904', 'S grid SWEREF 99 18 00'], ['RT90 2.5 gon V 6580911 1628831', RT], ['RT 90 2,5 gon V 0:-15 X 6580911 Y 1628831', RT],
	['RT90 5 gon O: 6587323, 1244778', 'S grid RT 90 5 gon O'], ['RT90 6580911 1628831', RT],
	['RT 90 7,5 gon V 6598279 1884547', 'S grid RT 90 7.5 gon V'], ['RT90 5.0 gon W 6587428 1756785', 'S grid RT 90 5 gon V'],
	['RT 90 0 gon 6578722 1500783', 'S grid RT 90 0 gon'], ['RT 90 0.0 gon V 6578722 1500783', 'S grid RT 90 0 gon'],
	['RT 90 2.5 gon öst 6580858 1372733', 'S grid RT 90 2.5 gon O'], ['EPSG:3022 6578722 1500783', 'S grid RT 90 0 gon'],
	['RT 90 7.5 gon O 6580911 1628831', RT], ['SWEREF 99 TM 59.329323, 18.068581', 'S angles'],
	['33V 674571 6580745', 'S grid UTM zone 33'], ['UTM 33V 674571 6580745', 'S grid UTM zone 33'], ['UTM 33N 674571 6580745', 'S grid UTM zone 33'],
	['34V 0335000 6580000', '59.3265 18.1000 grid UTM zone 34'], ['UTM zon 34 V E 335000 N 6580000', '59.3265 18.1000 grid UTM zone 34'],
	/* Numbers that are a place in more than one of the local zones. */
	['6579357, 153904', 'choose: 12 00, 13 30, 15 00, 16 30, 18 00'],
	/* Links: the place marked before the middle of the view. */
	['https://www.google.com/maps/place/Slottet/@59.3,18.0,17z/data=!3m1!4b1!4m6!3m5!1s0x465f:0x1!8m2!3d59.329323!4d18.068581!16zL20', 'S link'],
	['https://www.google.com/maps/@59.329323,18.068581,15z', 'S link'], ['https://www.google.com/maps?q=59.329323,18.068581', 'S link'],
	['https://maps.google.com/?q=loc:59.329323,18.068581', 'S link'], ['https://www.google.com/maps/search/?api=1&query=59.329323%2C18.068581', 'S link'],
	['https://www.google.com/maps/place/59%C2%B019\'45.6%22N+18%C2%B004\'06.9%22E/@59.3,18.0,17z', 'S link'],
	['https://www.google.com/maps/search/59.329323,+18.068581?entry=tts', 'S link'],
	['https://www.openstreetmap.org/?mlat=59.329323&mlon=18.068581#map=15/59.0/18.0', 'S link'], ['https://www.openstreetmap.org/#map=15/59.32932/18.06858', 'S link'],
	['https://maps.apple.com/?ll=59.329323,18.068581&q=Slottet', 'S link'], ['https://www.bing.com/maps?cp=59.329323~18.068581&lvl=11', 'S link'],
	['https://kartor.eniro.se/?c=59.329323,18.068581&z=14', 'S link'], ['kartor.eniro.se/?c=59.329323,18.068581&z=14', 'S link'],
	['https://www.hitta.se/kartan!~59.32932,18.06858,15z/tileLayer!l=0', 'S link'], ['geo:59.329323,18.068581;u=35', 'S link'],
	['geo:0,0?q=59.329323,18.068581(Slottet)', 'S link'], ['Se https://www.google.com/maps?q=59.329323,18.068581 här', 'S link'],
	['https://minkarta.lantmateriet.se/plats/3006/v2.0/?e=674571&n=6580746&z=11&mapprofile=karta', 'S grid in a link SWEREF 99 TM'],
	['https://kvotab.se/proj.html?lat=59.329323&lon=18.068581&rt90=rt90_2.5_gon_v&sweref=sweref_99_tm&zoom=12', 'S link'],
	['https://kvotab.se/proj.html?rt90=6580911,1628831', 'S grid in a link RT 90 2.5 gon V'], ['https://kvotab.se/proj.html?sweref99tm=6580745,674571', 'S grid in a link SWEREF 99 TM'],
	['https://kvotab.se/proj.html?latlong=59.3,18.1', '59.3000 18.1000 link'],
	['https://www.google.com/maps/dir/?api=1&destination=59.3,18.1', '59.3000 18.1000 link'], ['https://maps.google.com/maps?daddr=59.3,18.1', '59.3000 18.1000 link'],
	['https://www.google.com/maps?q=59.3+18.1', '59.3000 18.1000 link'], ['https://www.google.com/maps/@59.3,18.1,12z?t=50%', '59.3000 18.1000 link'],
	['https://maps.google.com/maps?sll=59.3,18.1', '59.3000 18.1000 link'], ['https://maps.apple.com/place?coordinate=59.3,18.1&name=X', '59.3000 18.1000 link'],
	['https://maps.googleapis.com/maps/api/staticmap?center=59.3,18.1&zoom=14', '59.3000 18.1000 link'], ['https://maps.apple.com/?ll=59.3,18.1', '59.3000 18.1000 link'],
	['https://www.bing.com/maps?cp=59.3~18.1&lvl=11', '59.3000 18.1000 link'], ['https://kartor.eniro.se/?c=59.3,18.1', '59.3000 18.1000 link'],
	['https://www.google.com/maps/search/?api=1&query=59.3%2C18.1', '59.3000 18.1000 link'],
	['https://x.org/?latitude=59.3&longitude=18.1', '59.3000 18.1000 link'], ['https://x.org/?lat=59.3&lng=18.1', '59.3000 18.1000 link'],
	['https://x.org/?LAT=59.3&LONG=18.1', '59.3000 18.1000 link'], ['https://x.org/?lat=59.3&lon=18.1&lat=1&lon=2', '59.3000 18.1000 link'],
	['https://www.google.com/maps?q=59.3,18.1&t=50%', '59.3000 18.1000 link'], ['https://www.google.com/maps/@59.3,18.1,12z', '59.3000 18.1000 link'],
	['https://www.openstreetmap.org/#map=5/59.3/18.1', '59.3000 18.1000 link'], ['geo:59.3,18.1', '59.3000 18.1000 link'],
	['https://minkarta.lantmateriet.se/plats/3006/v2.0/?e=262560&n=6649444&z=8', '59.9139 10.7522 grid in a link SWEREF 99 TM'],
	['https://x.org/?lat=99&lon=18.1', NO_LINK], ['https://x.org/?lat=abc&lon=18.1', NO_LINK], ['https://kvotab.se/proj.html?sweref99tm=1,2', NO_LINK],
	['https://kvotab.se/proj.html?sweref99tm=6580745', NO_LINK],
	['https://x.org/?bbox=17.912,59.312,18.123,59.412', NO_LINK], ['https://kvotab.se/', NO_LINK],
	['https://maps.app.goo.gl/AbCdEf', 'error: A short link holds no position. Open it, and copy the address it leads to.'],
	/* Points of GIS programs, x first. */
	['POINT(18.068581 59.329323)', 'S angles'], ['SRID=3006;POINT (674571 6580745)', TM], ['{"type":"Point","coordinates":[18.068581,59.329323]}', 'S angles'],
	/* No position. */
	['59.3', ONE], ['59,3', ONE], ['59,18', ONE], ['6580745', ONE], ['6580745,518', ONE], ['674570,668', ONE], ['1 2 3', ONE], ['200, 18', NONE], ['59 60 18 4', NONE], ['2026-12-22', NONE],
	['SWEREF 99 TM', null], ['SWEREF 99', null], ['RT 90', null], ['RT90 2.5 gon V', null], ['WGS 84', null], ['EPSG:3006', null],
	['59.329323, 18.068581' + ' '.repeat(6000), 'S angles'], ['59.329323, 18.068581 ' + '1'.repeat(300), null], ['https://www.google.com/maps?q=59.3,18.1&x=' + '1'.repeat(5000), null],
	['Uppsala', null], ['Kungsgatan 12', null], ['Forsmark 3', null], ['väg 50', null], ['S:t Olof', null], ['N', null], ['', null], ['   ', null], [null, null],
	/* An address, whose figures are no coordinates. */
	['753 34', null], ['75334', null], ['SE-753 34', null], ['s 753\u00a034', null], ['100 20', null], ['753 34 Uppsala', null], ['Storgatan 5, 753 34 Uppsala', null],
	['Storgatan 5 B 75334 Uppsala', null], ['Storgatan 5\nUppsala', null], ['Storgatan 5\n753 34 Uppsala\nSverige', null], ['Norra vägen 12, 180 10 Enebyberg', null],
	['053 34', '53.0000 34.0000 angles'], ['7533', ONE], ['753345', ONE], ['60 15', '60.0000 15.0000 angles'],
];
for (const [text, want] of POSITIONS) same('the position in ' + JSON.stringify(text).slice(0, 200), reading(text), want);
same('UTM zone 33 is SWEREF 99 TM\'s projection', [0, 1].every(i => {
	const [r, tm] = ['33V 674570.668 6580745.518', '6580745.518 674570.668'].map(t => P.read_position(t, NATIONAL));
	return Math.abs((i ? r.lon : r.lat) - (i ? tm.lon : tm.lat)) < 1e-11;
}), true);
same('the numbers a northing has', [5999999, 6.0e6, 7.8e6, 7800001].map(P.is_northing), [false, true, true, false]);
check('two numbers with a space for the comma are two whole numbers', reading('59, 18') === '59.0000 18.0000 angles', reading('59, 18'));

/* The zone chosen in a panel is asked first, if the place is in it. */
const LOCAL = { rt90: 'rt90_0.0_gon_v', sweref99: 'sweref_99_1800' };
same('a local zone chosen in the panel', reading('6579357, 153904', LOCAL), 'S grid SWEREF 99 18 00');
same('... and RT 90\'s national grid for a pair in that', reading('6580911 1628831', LOCAL), RT);
same('... and of RT 90', reading('6578722 1500783', LOCAL), 'S grid RT 90 0 gon');
same('... but the national grid for a pair in that', reading('6580745, 674571', LOCAL), TM);
for (const [text, want] of [
	['https://minkarta.lantmateriet.se/plats/3006/v2.0/?e=153904&n=6579357&z=8', '59.2114 8.9333 grid in a link SWEREF 99 TM'],
	['https://kvotab.se/proj.html?sweref99tm=6579357,153904', '59.2114 8.9333 grid in a link SWEREF 99 TM'],
	['https://kvotab.se/proj.html?rt90=6578722,1500783', '59.3293 15.8189 grid in a link RT 90 2.5 gon V'],
]) same('... not for a link that is in a national one: ' + text, reading(text, LOCAL), want);
same('the zones to choose among have their places', P.read_position('6579357, 153904', NATIONAL).choose.slice(-1).map(z => [z.projection, Math.abs(z.lat - S[0]) < 2e-5, Math.abs(z.lon - S[1]) < 2e-5]),
	[['sweref_99_1800', true, true]]);
same('a named grid wins over the chosen', reading('SWEREF 99 16 30 6580406 239287', LOCAL), 'S grid SWEREF 99 16 30');

/* ── What is looked for by name ──────────────────────────────────────── */

/* Words, the house number in them, and whether they are sooner an address
   than the name of a place. */
const WORDS = [
	['Storgatan 5', '5', true], ['Storgatan 5, Umeå', '5', true], ['Storgatan 5 Umeå', '5', true], ['Storgatan 5b', '5b', true], ['Storgatan 5 B, Umeå', '5 B', true],
	['STORGATAN 5', '5', true], ['Storgatan 12-14', '12', true], ['Storgatan, Umeå', '', true], ['Storgatan 1234', '1234', true],
	['S:t Eriksgatan 22', '22', true], ['Karl Johans gate 22, Oslo', '22', true], ["Drottning Kristinas esplanad' 3", '3', true], ['Forsmark 3', '3', true],
	['Sveavägen 44, 111 34 Stockholm', '44', true], ['Sveavägen 44 11134 Stockholm', '44', true], ['Sveavägen, 111 34 Stockholm', '', true],
	['111 34', '', true], ['11134 Stockholm', '', true], ['SE-111 34 Stockholm', '', true], ['S-11134', '', true], ['Rosendals slott, 115 21', '', true],
	['Riksväg 40', '', true], ['väg 288', '', true], ['Länsväg 288 Uppsala', '', true], ['Europaväg 4', '', true],
	['Hamntorget', '', true], ['Karl XII:s torg', '', true], ['Norra Vägen', '', true], ['Ringvägen, Visby', '', true], ['Björkallén', '', true], ['Kungsportsavenyn', '', true],
	['Bastugränd', '', true], ['Skogsstigen', '', true], ['Långa gatan', '', true], ['Norr Mälarstrands allé', '', true],
	['Uppsala', '', false], ['Gränna', '', false], ['Vägga', '', false], ['Torgny', '', false], ['Gatanby', '', false], ['Stigen', '', false], ['Kungsträdgården', '', false],
	['E4', '', false], ['Drottningholms slott', '', false], ['S:t Olof', '', false], ['Åre', '', false], ['Höga kusten', '', false], ['123', '', false], ['', '', false],
];
for (const [words, number, address] of WORDS) same('the words ' + JSON.stringify(words), [P.house_number_in(words), P.looks_like_address(words)], [number, address]);

/* Nominatim's answers, with an address and places that are made up. */
function house(number, extra, address) {
	return Object.assign({ category: 'place', type: 'house', place_rank: 30, lat: '60.00005', lon: '15.00005', name: '',
		display_name: number + ', Storgatan, Provköping, Provs län, 123 45, Sverige', boundingbox: ['60.0000', '60.0001', '15.0000', '15.0001'],
		address: Object.assign({ house_number: number, road: 'Storgatan', town: 'Provköping', municipality: 'Provköpings kommun', county: 'Provs län', postcode: '123 45',
			country: 'Sverige', country_code: 'se' }, address) }, extra);
}
function street(south, extra, address) {
	return house(undefined, Object.assign({ category: 'highway', type: 'residential', place_rank: 26, name: 'Storgatan', lat: String(south + 0.001), lon: '15.001',
		boundingbox: [String(south), (south + 0.002).toFixed(3), '15.000', '15.002'] }, extra), address);
}
const finds = (answers, words) => P.address_finds(answers, words);
const row = find => (find.street ? 'the street, ' : '') + find.name + ' | ' + find.what + ' | ' + find.text;
const rows = (answers, words) => finds(answers, words).map(row);

same('a house', rows([house('5')], 'Storgatan 5'), ['Storgatan 5 | 123 45 Provköping, Provs län | Storgatan 5, Provköping']);
same('... where it is, and close', finds([house('5')], 'Storgatan 5').map(f => [f.lat, f.lon, f.zoom]), [[60.00005, 15.00005, 17]]);
const SHOP = { name: 'Salongen', lat: '60.0001', category: 'shop', type: 'hairdresser', boundingbox: ['60.0000', '60.0002', '15.0000', '15.0001'] };
same('... with a shop in it, before it or after: one line', [rows([house('5', SHOP), house('5')], 'Storgatan 5'), rows([house('5'), house('5', SHOP)], 'Storgatan 5')],
	[['Storgatan 5 | 123 45 Provköping, Provs län | Storgatan 5, Provköping'], ['Storgatan 5 | 123 45 Provköping, Provs län | Storgatan 5, Provköping']]);
same('... that is the house', [[house('5', SHOP), house('5')], [house('5'), house('5', SHOP)]].map(a => finds(a, 'Storgatan 5').map(f => f.lat)), [[60.00005], [60.00005]]);
same('... with two shops and no more: the first', finds([house('5', SHOP), house('5', Object.assign({}, SHOP, { name: 'Baren', lat: '60.0003' }))], 'Storgatan 5').map(f => [f.name, f.lat]), [['Storgatan 5', 60.0001]]);
same('a shop by its name: that, and where', rows([house('5', SHOP)], 'Salongen'), ['Salongen | Storgatan 5, 123 45 Provköping, Provs län | Salongen, Provköping']);
same('the same number in two towns, and two numbers in one', rows([house('5'), house('5', {}, { town: 'Exempelstad' }), house('5b')], 'Storgatan 5'),
	['Storgatan 5 | 123 45 Provköping, Provs län | Storgatan 5, Provköping', 'Storgatan 5 | 123 45 Exempelstad, Provköpings kommun | Storgatan 5, Exempelstad',
		'Storgatan 5b | 123 45 Provköping, Provs län | Storgatan 5b, Provköping']);
for (const kind of ['hamlet', 'village', 'isolated_dwelling', 'farm']) {
	const its_own = kind === 'hamlet' || kind === 'village';	/* the name of its town too, for want of another */
	same('a house by no road, but in a ' + kind, rows([house('12', {}, { road: undefined, town: its_own ? undefined : 'Provköping', [kind]: 'Lillbyn' })], 'Lillbyn 12'),
		[its_own ? 'Lillbyn 12 | 123 45 Lillbyn, Provköpings kommun | Lillbyn 12, Lillbyn' : 'Lillbyn 12 | 123 45 Provköping, Provs län | Lillbyn 12, Provköping']);
}
same('a stretch of houses, and a bus stop at one', [rows([house('5', { place_rank: 28 })], 'Storgatan 5'), rows([house('5', { category: 'highway', type: 'bus_stop', name: 'Torget' })], 'Storgatan 5')],
	[['Storgatan 5 | 123 45 Provköping, Provs län | Storgatan 5, Provköping'], ['Storgatan 5 | 123 45 Provköping, Provs län | Storgatan 5, Provköping']]);

const PIECES = [60, 60.004, 60.008, 60.002].map(south => street(south));
same('a street in pieces: one line', rows(PIECES, 'Storgatan'), ['Storgatan | Provköping, Provs län | Storgatan, Provköping']);
same('... at the first of them, and all of it in view', finds(PIECES, 'Storgatan').map(f => [f.lat, f.box, f.zoom]), [[60.001, [60, 60.01, 15, 15.002], 14]]);
same('... however they lie', finds([street(60), street(59.99, { boundingbox: ['59.990', '59.992', '14.990', '15.000'] }), street(60, { boundingbox: ['60.000', '60.001', '15.000', '15.010'] })], 'Storgatan')
	.map(f => [f.box, f.zoom]), [[[59.99, 60.002, 14.99, 15.01], 14]]);
same('... with the number it does not have', rows(PIECES, 'Storgatan 500'), ['the street, Storgatan | Provköping, Provs län | Storgatan, Provköping']);
same('... beside houses that are near it', rows([house('5b'), street(60)], 'Storgatan 5'),
	['Storgatan 5b | 123 45 Provköping, Provs län | Storgatan 5b, Provköping', 'the street, Storgatan | Provköping, Provs län | Storgatan, Provköping']);
same('... a road that has the number in its name is what was asked for', ['Slinga 3', '3 slingan'].map(name => rows([street(60, { name }, { road: name })], 'Slinga 3')),
	[['Slinga 3 | Provköping, Provs län | Slinga 3, Provköping'], ['3 slingan | Provköping, Provs län | 3 slingan, Provköping']]);

const CODE = { category: 'place', type: 'postcode', place_rank: 21, name: '123 45', boundingbox: ['59.95', '60.05', '14.9', '15.1'] };
same('a postcode: closer than all of its box', [rows([house(undefined, CODE, { road: undefined })], '123 45'), finds([house(undefined, CODE, { road: undefined })], '123 45')[0].zoom],
	[['123 45 | Provköping, Provs län | 123 45, Provköping'], 13]);
const TOWN = { category: 'place', type: 'town', place_rank: 18, name: 'Provköping', boundingbox: ['59.8', '60.2', '14.8', '15.2'] };
same('a town, which does not say its own name again', [rows([house(undefined, TOWN, { road: undefined })], 'Provköping'), finds([house(undefined, TOWN, { road: undefined })], 'Provköping')[0].zoom],
	[['Provköping | Provs län | Provköping'], 13]);
same('... but the kommun it is in, by another name', rows([house(undefined, TOWN, { road: undefined, municipality: 'Provs kommun' })], 'Provköping'), ['Provköping | Provs kommun | Provköping']);
same('a city, whose box is its own: all of it', finds([house(undefined, Object.assign({}, TOWN, { type: 'city', place_rank: 16 }), { road: undefined })], 'Provköping')[0].zoom, 9);
const LAKE = { category: 'water', type: 'lake', place_rank: 20, name: 'Storsjön', display_name: 'Storsjön, Sverige', boundingbox: ['59', '60', '14', '15'], address: { lake: 'Storsjön', country: 'Sverige', country_code: 'se' } };
same('a lake in no town: the country, for want of more', [rows([house(undefined, LAKE)], 'Storsjön'), finds([house(undefined, LAKE)], 'Storsjön')[0].zoom], [['Storsjön | Sverige | Storsjön'], 8]);
same('... or the village it is by, once', rows([house(undefined, Object.assign({}, LAKE, { address: { lake: 'Storsjön', hamlet: 'Lillbyn', municipality: 'Provs kommun', country_code: 'se' } }))], 'Storsjön'),
	['Storsjön | Lillbyn, Provs kommun | Storsjön, Lillbyn']);
same('... or its county', rows([house(undefined, Object.assign({}, LAKE, { address: { lake: 'Storsjön', county: 'Provs län', country_code: 'se' } }))], 'Storsjön'), ['Storsjön | Provs län | Storsjön']);
same('abroad: the country too', rows([house('5', {}, { county: undefined, state: 'Provfylke', country: 'Norge', country_code: 'no' })], 'Storgatan 5'), ['Storgatan 5 | 123 45 Provköping, Provfylke, Norge | Storgatan 5, Provköping']);
const LITTLE = { lat: '60', lon: '15', display_name: 'Något, Någonstans, Sverige' };
same('an answer with little in it', [rows([LITTLE], 'Något'), finds([LITTLE], 'Något')[0].zoom], [['Något | Någonstans, Sverige | Något'], 15]);
same('... or no place on earth: left out', finds([{}, { lat: '99', lon: '15' }, { lat: 'x', lon: '15' }, { lat: '60', lon: '181' }], 'Något'), []);

same('how close the map goes for a box: a house, a street, a town, a county, Sweden, none', [[60, 60.0001, 15, 15.0001], [60, 60.01, 15, 15.002], [60, 60.002, 15, 15.05], [59.5, 60.5, 14, 16], [55, 69, 11, 24], [60, 60, 15, 15], [-90, 90, -180, 180], []].map(P.zoom_to_see),
	[17, 14, 13, 8, 4, 17, 4, 15]);

/* What is said of them. */
const many = n => Array.from({ length: n }, (_, i) => ({ name: 'Storgatan 5', town: 'Ort ' + i, street: false }));
for (const [label, got, want] of [
	['one house, with its town', P.finds_words('Storgatan 5, provköping', 'address', false, finds([house('5')], 'Storgatan 5')), 'One match in Sweden, from OpenStreetMap.'],
	['... the town first', P.finds_words('Provköping, Storgatan 5', 'address', false, finds([house('5')], 'Storgatan 5')), 'One match in Sweden, from OpenStreetMap.'],
	['... or its postcode', P.finds_words('Storgatan 5, 123 45', 'address', false, finds([house('5')], 'Storgatan 5')), 'One match in Sweden, from OpenStreetMap.'],
	['... or the kommun, without that word', P.finds_words('Storgatan 5, Prov', 'address', false, [{ town: 'Prov kommun' }]), 'One match in Sweden, from OpenStreetMap.'],
	['... or neither', P.finds_words('Storgatan 5', 'address', false, finds([house('5')], 'Storgatan 5')), 'One match in Sweden, from OpenStreetMap. For another town, write its name as well.'],
	['a few', P.finds_words('Storgatan 5', 'address', false, many(10)), '10 matches in Sweden, from OpenStreetMap. For another town, write its name as well.'],
	['many', P.finds_words('Storgatan 5', 'address', false, many(11)), 'The first 10 matches in Sweden, from OpenStreetMap. Write the town as well to find the right one.'],
	['anywhere', P.finds_words('Storgatan 5, Ort 1', 'address', true, many(2)), '2 matches, from OpenStreetMap.'],
	['a name, not an address', P.finds_words('Lillstugan', 'address', false, many(1)), 'One match in Sweden, from OpenStreetMap.'],
	['an address in Wikidata', P.finds_words('Storgatan 5', 'place', false, many(1)), 'One place in Sweden, from Wikidata.'],
	['a street without the number', P.finds_words('Storgatan 500, Ort 1', 'address', false, [{ town: 'Ort 1', street: true }]), 'One match in Sweden, from OpenStreetMap: the street, but not number 500.'],
	['streets without the number', P.finds_words('Storgatan 500, Ort 1', 'address', false, [{ town: 'Ort 1', street: true }, { town: 'Ort 2', street: true }]), '2 matches in Sweden, from OpenStreetMap: streets with this name, but not number 500.'],
	['... one of which has it', P.finds_words('Storgatan 5, Ort 1', 'address', false, [{ town: 'Ort 1', street: true }, { town: 'Ort 1', street: false }]), '2 matches in Sweden, from OpenStreetMap.'],
	['nothing', P.nothing_words('X', ['place'], false), 'No place in Sweden was found for \u201cX\u201d'],
	['... of an address, anywhere', P.nothing_words('X 1', ['address'], true), 'No address was found for \u201cX 1\u201d'],
	['... of either', P.nothing_words('X', ['place', 'address'], false), 'Neither a place nor an address in Sweden was found for \u201cX\u201d'],
	['no answer', P.no_answer_words('X', ['place'], false), 'The search for places does not answer right now. Try again in a while; coordinates and links need no search.'],
	['... from the second that is asked', P.no_answer_words('X', ['place', 'address'], false),
		'No place in Sweden was found for \u201cX\u201d, and the search for addresses does not answer right now. Try again in a while; coordinates and links need no search.'],
	['... the other way about, anywhere', P.no_answer_words('X 1', ['address', 'place'], true),
		'No address was found for \u201cX 1\u201d, and the search for places does not answer right now. Try again in a while; coordinates and links need no search.'],
]) same('what is said of ' + label, got, want);

/* ── A list ──────────────────────────────────────────────────────────── */

/* Several lines pasted into the box at the top: a list, or a name to look
   for. */
for (const [text, want] of [
	['A\t59.33\t18.07\nB\t57.71\t11.97', true],
	['Namn;N;E\nA;6580746;674571', true],
	['6580911 1628831\r\n6404685 1271719', true],
	['6 580 911 1 628 831\n6 404 685 1 271 719', true],
	['59,33 18\n57,71 11', true],
	['N 59° E 18°\nN 57° E 11°', true],
	['59.33 18.07', false],
	['59.33 18.07\n\n# Slottet\n', false],
	['Drottningholms slott\n178 93 Drottningholm', false],
	['Anders Andersson\nStorgatan 5\n11122 Stockholm', false],
	['Tel 08-123 456 78\n0701-23 45 67', false],
	['Mora\nSiljan 59.3', false],
	['Mora\nSiljan', false],
	['', false],
]) same('several lines that are a list: ' + JSON.stringify(text), P.looks_like_a_list(text), want);

/* A list in short: what splits it, a header or not, the columns read, the
   first row's coordinates and name, and how many rows. */
function list(text, from, delimiter, header) {
	const l = P.split_list(text, delimiter || null, header || 'auto');
	if (!l) return null;
	const c = P.choose_columns(l.headers, l.rows, l.hasHeader, from), first = l.rows[0];
	return [P.DELIMITER_NAMES[l.delimiter], l.hasHeader ? 'header' : 'none', c.join(','), l.rows.length].concat(first
		? [Number(P.read_coordinate(first.fields[c[0]], from, 0).toFixed(6)), Number(P.read_coordinate(first.fields[c[1]], from, 1).toFixed(6)), c[2] === '' ? '' : first.fields[c[2]]] : []);
}
const D = 'wgs84_dd', R = 'rt90_2.5_gon_v', T = 'sweref_99_tm';
const LISTS = [
	['59.3\t18.0', D, ['tabs', 'none', '0,1,', 1, 59.3, 18, '']],
	['59.3 18.0\n  59.4   18.1', D, ['spaces', 'none', '0,1,', 2, 59.3, 18, '']],
	['59,3 18,0\n59,4 18,1', D, ['spaces', 'none', '0,1,', 2, 59.3, 18, '']],
	['59,3;18,0', D, ['semicolons', 'none', '0,1,', 1, 59.3, 18, '']],
	['59.3,18.0\n59.4,18.1', D, ['commas', 'none', '0,1,', 2, 59.3, 18, '']],
	['6 580 911\t1 628 831', R, ['tabs', 'none', '0,1,', 1, 6580911, 1628831, '']],
	/* A name, with a header and without. */
	['A;59.3;18.0', D, ['semicolons', 'none', '1,2,0', 1, 59.3, 18, 'A']],
	['A;59.3;18.0\nB;59.4;18.1', D, ['semicolons', 'none', '1,2,0', 2, 59.3, 18, 'A']],
	['1;59.3;18.0;12.5\n2;59.4;18.1;13', D, ['semicolons', 'none', '1,2,0', 2, 59.3, 18, '1']],
	['id;lat;lon\nA;59.3;18.0', D, ['semicolons', 'header', '1,2,0', 1, 59.3, 18, 'A']],
	['Ort;lat;lon\nA;59.3;18.0', D, ['semicolons', 'header', '1,2,0', 1, 59.3, 18, 'A']],
	['"Upplands Väsby" 59,5 17,9', D, ['spaces', 'none', '1,2,0', 1, 59.5, 17.9, 'Upplands Väsby']],
	['name;lat;lon', D, ['semicolons', 'header', '1,2,0', 0]],
	['Nr;Benämning;X;Y;Z\n1;Rör;6580911;1628831;12\n2;Dubb;6580912;1628832;13', R, ['semicolons', 'header', '2,3,0', 2, 6580911, 1628831, '1']],
	/* The columns by their names, or by where their numbers are. */
	['Punkt;E;N\nA;674032;6580822', T, ['semicolons', 'header', '2,1,0', 1, 6580822, 674032, 'A']],
	['id,X,Y\nA,6580911,1628831', R, ['commas', 'header', '1,2,0', 1, 6580911, 1628831, 'A']],
	['id,x,y\nA,1628831,6580911', R, ['commas', 'header', '2,1,0', 1, 6580911, 1628831, 'A']],
	['name;lat;lon;N;E\nA;59.3;18.0;6580822;674032', D, ['semicolons', 'header', '1,2,0', 1, 59.3, 18, 'A']],
	['name;lat;lon;N;E\nA;59.3;18.0;6580822;674032', T, ['semicolons', 'header', '3,4,0', 1, 6580822, 674032, 'A']],
	['x;y\n5;7', T, ['semicolons', 'header', '1,0,', 1, 7, 5, '']], ['y;x\n5;7', T, ['semicolons', 'header', '1,0,', 1, 7, 5, '']],
	['x;y;N;E\n1;2;3;4', T, ['semicolons', 'header', '2,3,0', 1, 3, 4, '1']], ['N;x;y\n3;5;7', T, ['semicolons', 'header', '2,1,0', 1, 7, 5, '3']],
	['lat;djup;lon\n5;6;7', D, ['semicolons', 'header', '0,2,', 1, 5, 7, '']], ['lat;a;b\n5;6;7', D, ['semicolons', 'header', '0,1,', 1, 5, 6, '']],
	['abc;def', D, ['semicolons', 'header', '0,1,', 0]],
	['Id;N;E;2023;2024\nA;6580822;674032;1.2;3.4\nB;6580823;674033;1.2;', T, ['semicolons', 'header', '1,2,0', 2, 6580822, 674032, 'A']],
	['674032;6580822\n674033;6580823', T, ['semicolons', 'none', '1,0,', 2, 6580822, 674032, '']],
	['18.0;59.3\n18.1;59.4', D, ['semicolons', 'none', '1,0,', 2, 59.3, 18, '']],
	['-33.9;151.2\n-34;151', D, ['semicolons', 'none', '0,1,', 2, -33.9, 151.2, '']],
	/* Minutes and seconds, with the spaces and the quotes they come with. */
	["59°19'45.56\"N, 18°4'6.89\"E\n59°20'45.56\"N, 18°5'6.89\"E", D, ['commas', 'none', '0,1,', 2, 59.329322, 18.068581, '']],
	["N 59° 19' 45.56\" E 18° 4' 6.89\"\nN 59° 20' 45.56\" E 18° 5' 6.89\"", D, ['spaces', 'none', '0,1,', 2, 59.329322, 18.068581, '']],
	["59° 19' 45.56\" N\t18° 4' 6.89\" E", D, ['tabs', 'none', '0,1,', 1, 59.329322, 18.068581, '']],
	["59° 19,76' N 18° 4,11' E\n59° 19' 45,5\" N 18° 4' 6,8\" E", D, ['spaces', 'none', '0,1,', 2, 59.329333, 18.0685, '']],
	["Stockholm N59°19.76' E18°4.11'", D, ['spaces', 'none', '1,2,0', 1, 59.329333, 18.0685, 'Stockholm']],
	['"N 59° 19\' 45.56""";"E 18° 4\' 6.89"""', D, ['semicolons', 'none', '0,1,', 1, 59.329322, 18.068581, '']],
	/* Outside Sweden the order of the columns says which is which, or their names do. */
	['A;5;7', T, ['semicolons', 'none', '1,2,0', 1, 5, 7, 'A']], ['A;B;5;7', T, ['semicolons', 'none', '2,3,0', 1, 5, 7, 'A']],
	['id;x;y\nA;5;7', T, ['semicolons', 'header', '2,1,0', 1, 7, 5, 'A']], ['id;y;x\nA;5;7', T, ['semicolons', 'header', '1,2,0'].map((v, i) => i === 2 ? '2,1,0' : v).concat(1, 7, 5, 'A')],
	['id;x;y\nA;151.2;-33.9', D, ['semicolons', 'header', '2,1,0', 1, -33.9, 151.2, 'A']], ['id;x;y\nA;59.3;18.1', D, ['semicolons', 'header', '1,2,0', 1, 59.3, 18.1, 'A']],
	/* The corners of Sweden, east before north. */
	['20.55;69.06', D, ['semicolons', 'none', '1,0,', 1, 69.06, 20.55, '']], ['13.36;55.34', D, ['semicolons', 'none', '1,0,', 1, 55.34, 13.36, '']],
	['11.0;58.9', D, ['semicolons', 'none', '1,0,', 1, 58.9, 11, '']], ['24.17;65.8', D, ['semicolons', 'none', '1,0,', 1, 65.8, 24.17, '']],
	/* The name: the column of words, before or after the numbers, or the first. */
	['59.3;18;Rör', D, ['semicolons', 'none', '0,1,2', 1, 59.3, 18, 'Rör']], ['7;59.3;18;Rör\n8;59.4;18;Dubb', D, ['semicolons', 'none', '1,2,3', 2, 59.3, 18, 'Rör']],
	['A;59.3;18\nB;abc;18.1\nC;59.4;18.2', D, ['semicolons', 'none', '1,2,0', 3, 59.3, 18, 'A']],
	['59.3\n59.4', D, ['tabs', 'none', '0,0,', 2, 59.3, 59.3, '']],
	/* A column that only counts the rows is no easting, wherever it starts. */
	['1;6580746;674571\n2;6164696;374571\n3;7535820;745892', T, ['semicolons', 'none', '1,2,0', 3, 6580746, 674571, '1']],
	['1;6580746;674571', T, ['semicolons', 'none', '1,2,0', 1, 6580746, 674571, '1']],
	['101;6580746;674571\n102;6164696;374571', T, ['semicolons', 'none', '1,2,0', 2, 6580746, 674571, '101']],
	['1 6580911 1628831 12.5\n2 6167518 1323456 3.1', R, ['spaces', 'none', '1,2,0', 2, 6580911, 1628831, '1']],
	['1;674571;6580746\n2;374571;6164696', T, ['semicolons', 'none', '2,1,0', 2, 6580746, 674571, '1']],
	['6580746;674571;1\n6164696;374571;2', T, ['semicolons', 'none', '0,1,', 2, 6580746, 674571, '']],
	['12;59.33;18.07\n13;55.61;13.00\n14;67.86;20.23', D, ['semicolons', 'none', '1,2,0', 3, 59.33, 18.07, '12']],
	['60;59.33;18.07\n61;55.61;13.00\n62;67.86;20.23', D, ['semicolons', 'none', '1,2,0', 3, 59.33, 18.07, '60']],
	['1;5;7\n2;9;6', T, ['semicolons', 'none', '1,2,0', 2, 5, 7, '1']], ['1;2\n2;3', T, ['semicolons', 'none', '0,1,', 2, 1, 2, '']],
	/* ... and of two pairs, the one in the grid the list is read in. */
	['A;153904;6579357;674571\nB;118726;6164696;374571', T, ['semicolons', 'none', '2,3,0', 2, 6579357, 674571, 'A']],
	['A;153904;6579357;674571\nB;118726;6164696;374571', 'sweref_99_1800', ['semicolons', 'none', '2,1,0', 2, 6579357, 153904, 'A']],
	/* The letter that ends a name is not the angle's. */
	["Malmö 55° 36.301' 13° 0.228'\nUmeå 63° 49.5' 20° 15.8'", D, ['spaces', 'none', '1,2,0', 2, 55.605017, 13.0038, 'Malmö']],
	["Mo N 59° 19.76' E 18° 4.11'", D, ['spaces', 'none', '1,2,0', 1, 59.329333, 18.0685, 'Mo']],
	/* A bad first row is a row, not a header. */
	['abc\t18\n59.3\t18.0', D, ['tabs', 'header', '0,1,', 1, 59.3, 18, '']],
	['# only a comment\n\n', D, null], ['', D, null],
];
for (const [text, from, want] of LISTS) same('the list ' + JSON.stringify(text), list(text, from), want);

/* Numbers with the delimiter in them too: each row's fields, and the columns
   read. */
const SPLIT_NUMBERS = [
	/* Decimal commas with commas between the columns, a space after those or none. */
	['59,3293, 18,0686\n55,6050, 13,0038', [['59,3293', ' 18,0686'], ['55,6050', ' 13,0038']], '0,1,'],
	['59,3293,18,0686\n55,6050,13,0038', [['59,3293', '18,0686'], ['55,6050', '13,0038']], '0,1,'],
	['lat,lon\n59,3293,18,0686', [['59,3293', '18,0686']], '0,1,'],
	['Namn, Lat, Lon\nA, 59,3293, 18,0686', [['A', ' 59,3293', ' 18,0686']], '1,2,0'],
	['Nr,lat,lon\n1,51,5074,-0,1278\n2,48,8566,2,3522', [['1', '51,5074', '-0,1278'], ['2', '48,8566', '2,3522']], '1,2,0'],
	['51,5074,-0,1278\n48,8566,2,3522', [['51,5074', '-0,1278'], ['48,8566', '2,3522']], '0,1,'],
	['1,6580745,5,674570,7\n2,6164696,1,374571,2', [['1', '6580745,5', '674570,7'], ['2', '6164696,1', '374571,2']], '1,2,0'],
	['59° 19,76\',18° 4,11\'\n55° 36,30\',13° 0,23\'', [["59° 19,76'", "18° 4,11'"], ["55° 36,30'", "13° 0,23'"]], '0,1,'],
	/* ... a row with points among them, one that lacks a field, which is an
	   error and no other place, and one with a slip, which is the only one. */
	['59,3293,18,0686\n59.33,18.07\n59,13,18\n55,6050,13,0038', [['59,3293', '18,0686'], ['59.33', '18.07'], ['59,13,18'], ['55,6050', '13,0038']], '0,1,'],
	['59,3293,18,0686\n59,32x3,18,0686\n55,6050,13,0038', [['59,3293', '18,0686'], ['59,32x3', '18,0686'], ['55,6050', '13,0038']], '0,1,'],
	['59,3293, 18,0686\n59,3293,\n55,6050, 13,0038\n55,6050, 13,0038', [['59,3293', ' 18,0686'], ['59,3293', ''], ['55,6050', ' 13,0038'], ['55,6050', ' 13,0038']], '0,1,'],
	/* ... and what is right as it stands. */
	['59.33,18.07,12,5\n55.60,13.00,13,4', [['59.33', '18.07', '12', '5'], ['55.60', '13.00', '13', '4']], '0,1,'],
	['6580746,674571,12,5\n6164696,374571,14,7', [['6580746', '674571', '12', '5'], ['6164696', '374571', '14', '7']], '0,1,'],
	['lat,lon,a,b\n59,18,12,5\n55,13,14,7', [['59', '18', '12', '5'], ['55', '13', '14', '7']], '0,1,'],
	['59,18\n55,13', [['59', '18'], ['55', '13']], '0,1,'],
	['"59,3293","18,0686"\n"55,6050","13,0038"', [['59,3293', '18,0686'], ['55,6050', '13,0038']], '0,1,'],
	/* Minutes, seconds and thousands with only spaces. */
	['59 19 46 18 4 7\n55 36 18 13 0 14', [['59 19 46', '18 4 7'], ['55 36 18', '13 0 14']], '0,1,'],
	['A 59 19.76 18 4.11\nB 55 36.30 13 0.23', [['A', '59 19.76', '18 4.11'], ['B', '55 36.30', '13 0.23']], '1,2,0'],
	['59 19 18 4 12\n55 36 13 0 7', [['59 19', '18 4', '12'], ['55 36', '13 0', '7']], '0,1,'],
	['namn lat lon\nA 59 19 46 18 4 7', [['A', '59 19 46', '18 4 7']], '1,2,0'],
	['51 30 27 -0 7 40\n48 51 24 2 21 8', [['51 30 27', '-0 7 40'], ['48 51 24', '2 21 8']], '0,1,'],
	['6 580 911 1 628 831\n6 167 518 1 323 456', [['6 580 911', '1 628 831'], ['6 167 518', '1 323 456']], '0,1,'],
	['1 6 580 745 674 571 12.5\n2 6 164 696 374 571 3.1', [['1', '6 580 745', '674 571', '12.5'], ['2', '6 164 696', '374 571', '3.1']], '1,2,0'],
	['674 571 6 580 745\n374 571 6 164 696', [['674 571', '6 580 745'], ['374 571', '6 164 696']], '1,0,'],
	/* ... with commas between the columns, or a comma that could be either. */
	['59 19 46,18 4 7\n55 36 18,13 0 14', [['59 19 46', '18 4 7'], ['55 36 18', '13 0 14']], '0,1,'],
	['6 580 911,1 628 831\n6 167 518,1 323 456', [['6 580 911', '1 628 831'], ['6 167 518', '1 323 456']], '0,1,'],
	['6 580 911,2 1 628 831,4\n6 167 518,1 1 323 456,3', [['6 580 911,2', '1 628 831,4'], ['6 167 518,1', '1 323 456,3']], '0,1,'],
	/* ... rows with fewer parts, as many in each, and one that could be parted
	   in several ways, which is an error. */
	['59 19 46 18 4 7\n59 19 18 4\n59 19 46 18 4\n55 36 18 13 0 14', [['59 19 46', '18 4 7'], ['59 19', '18 4'], ['59 19 46 18 4'], ['55 36 18', '13 0 14']], '0,1,'],
	['59.33 18.07 12.5 3\n55.60 13.00 7.1 4', [['59.33', '18.07', '12.5', '3'], ['55.60', '13.00', '7.1', '4']], '0,1,'],
];
for (const [text, rows, columns] of SPLIT_NUMBERS) {
	const l = P.split_list(text, null, 'auto');
	same('the numbers kept whole in ' + JSON.stringify(text), [l.rows.map(r => r.fields), P.choose_columns(l.headers, l.rows, l.hasHeader, D).join()], [rows, columns]);
}
same('... but taken apart at every comma, or space, when told so', [P.split_list('59,3293, 18,0686', ',', 'auto').rows[0].fields, P.split_list('59 19 18 4', ' ', 'auto').rows[0].fields],
	[['59', '3293', ' 18', '0686'], ['59', '19', '18', '4']]);
same('a comma with a space after it, or last in the line, when that is what splits', P.csvParseLine('59,33, 18,07,\t"a, b",', ', '), ['59,33', ' 18,07', 'a, b', '']);

/* A cell of two lines in a spreadsheet is one field, in quotes. */
same('a line break inside quotes is a space, and the row is on its first line', P.split_list('lat;lon;not\n59.3;18.1;"vid\r\nbron"\n55.6;13.0;x', null, 'auto').rows.map(r => [r.line, ...r.fields]),
	[[2, '59.3', '18.1', 'vid bron'], [4, '55.6', '13.0', 'x']]);
same('... first in the row too, with a quote of its own, and over several lines', P.split_list('"A\nB ""C""\n\nD"\t59.3\t18.1\nE\t55.6\t13.0', null, 'auto').rows.map(r => [r.line, ...r.fields]),
	[[1, 'A B "C"  D', '59.3', '18.1'], [5, 'E', '55.6', '13.0']]);
same('... but a quote that none ends is a character', P.split_list('"A;59.3;18.1\nB;55.6;13.0\nC;57.7;11.9', null, 'no').rows.map(r => r.line), [1, 2, 3]);
same('... and seconds are no quotes', P.split_list('59°19\'45";18°4\'6"\n55°36\'18";13°0\'14"', null, 'auto').rows.map(r => r.fields.length), [2, 2]);

/* Stockholm, Malmö and Kiruna in every notation, with points and commas,
   every separator, alone and with a name, a number or a height, with a header
   and without: each list has to be those three places, or what the page says
   of it is wrong without a word. */
{
	const PLACES = [['Stockholm', 59.329323, 18.068581], ['Malmö', 55.605012, 13.003812], ['Kiruna', 67.855841, 20.225283]];
	const dms = v => P.format_angle(v, 'lat', 'dms', 0).slice(2), thousands = text => text.replace(/\B(?=(\d{3})+(?!\d))(?<!\.\d*)/g, ' ');
	const WRITTEN = {
		[D]: [v => v.toFixed(6), v => v.toFixed(4), v => v.toFixed(2), v => v.toFixed(1), v => Math.floor(v) + '° ' + (v % 1 * 60).toFixed(3) + "'", v => Math.floor(v) + ' ' + (v % 1 * 60).toFixed(3),
			v => P.format_angle(v, 'lat', 'dms').slice(2), v => dms(v).replace(/[°'"]/g, ''), v => dms(v).replace(/["\s]/g, '').replace(/[°']/g, ':')],
		[T]: [v => v.toFixed(0), v => v.toFixed(1), v => v.toFixed(3), v => thousands(v.toFixed(0)), v => thousands(v.toFixed(1))]
	};
	WRITTEN[R] = WRITTEN[T];
	const SHAPES = [(n, a, b) => [a, b], (n, a, b) => [n, a, b], (n, a, b) => [a, b, n], (n, a, b, i) => [i + 1, a, b], (n, a, b, i, h) => [a, b, h], (n, a, b) => [b, a]];
	const astray = [];
	let lists = 0;
	for (const from of [D, T, R]) for (const write of WRITTEN[from]) for (const mark of ['.', ',']) for (const between of ['\t', ';', '; ', ',', ', ', ' ', '    ']) for (const shape of SHAPES) for (const header of [false, true]) {
		const names = P.axis_names(from), rows = PLACES.map(([name, lat, lon], i) => {
			const pair = P.to_grid(from, lat, lon).map(v => write(v).replace('.', mark));
			return shape(name, pair[0], pair[1], i, ['12.5', '3.1', '450.2'][i].replace('.', mark)).join(between);
		});
		if (header) rows.unshift(shape('Namn', names[0], names[1], 'Nr', 'H').map((name, i) => shape === SHAPES[3] && !i ? 'Nr' : name).join(between));
		const l = P.split_list(rows.join('\n'), null, 'auto'), c = P.choose_columns(l.headers, l.rows, l.hasHeader, from);
		const right = l.rows.length === 3 && l.rows.every((row, i) => {
			const a = P.read_coordinate(row.fields[c[0]], from, 0), b = P.read_coordinate(row.fields[c[1]], from, 1), at = P.place_at(from, a, b);
			return at && Math.abs(at[0] - PLACES[i][1]) < 0.051 && Math.abs(at[1] - PLACES[i][2]) < 0.051;
		});
		lists++;
		if (!right) astray.push(rows[header ? 1 : 0]);
	}
	check('three places written in ' + lists + ' ways are those three places in every one', lists === 3192 && !astray.length, astray.length + ' astray: ' + JSON.stringify(astray.slice(0, 5)));
}

same('spaces when told so: a tab is one too', list('59.3\t18.0', D, ' '), ['spaces', 'none', '0,1,', 1, 59.3, 18, '']);
same('a first row of names read as a point when told so', list('a;b\n59.3;18', D, null, 'no').slice(0, 4), ['semicolons', 'none', '0,1,', 2]);
same('... and a row of numbers as a header', list('59.3;18\n59.4;18.1', D, null, 'yes').slice(0, 4), ['semicolons', 'header', '0,1,', 1]);
same('a row knows its line: comments and blank lines are lines too',
	P.split_list('# a comment\n\nname;x;y\nA;1;2\n\nB;3;4', null, 'auto').rows.map(r => r.line), [4, 6]);
same('Windows\' line ends', P.split_list('59.3;18\r\n59.4;18.1\r\n', null, 'auto').rows.map(r => r.fields), [['59.3', '18'], ['59.4', '18.1']]);
same('a column without a name has a number, and one that is empty throughout is none',
	P.split_list('a;;c;\n1;2;3;\n1;2;3;', null, 'auto').headers, ['a', 'Column 2', 'c']);
same('a quote inside a field is a character, and "" in a quoted one is one quote',
	[P.csvParseLine('45.56";"a;b";"c""d"', ';'), P.csvParseLine('"" 59.3  18 ', ' ')], [['45.56"', 'a;b', 'c"d'], ['', '59.3', '18']]);

same('spaces and tabs in a row are one between two fields, and a quoted field may stand after a space',
	[P.csvParseLine('1  2 \t 3', ' '), P.csvParseLine('1; "a;b"', ';')], [['1', '2', '3'], ['1', 'a;b']]);

/* What a header may call its columns: each pair of names over columns whose
   numbers say nothing, east first; and each name for a name, beside another
   column of words. */
for (const [from, pairs] of [
	[D, 'Lat,Lon Latitude,Longitude Latitud,Longitud Breddgrad,Längdgrad lat,long lat,lng'],
	[T, 'N,E North,East Northing,Easting Nord,Öst Norr,Öster N,Ö nord,ost'],
]) for (const pair of pairs.split(' ')) {
	const [north, east] = pair.split(',');
	same('the columns under ' + east + ' and ' + north, list(east + ';' + north + '\n7;5', from).slice(1, 6), ['header', '1,0,', 1, 5, 7]);
}
for (const name of ('Id Name Namn Label Nr No Nummer Number Punkt Point Pkt Station Plats Place Site Objekt Object Beteckning Benämning Kod Code').split(' ')) {
	same('the name under ' + name, list('typ;lat;lon;' + name + '\nrör;59.3;18;A', D).slice(2), ['1,2,3', 1, 59.3, 18, 'A']);
}
same('names among other words', list('Punkt nr;Lon (°);Lat (°)\nA;7;5', D).slice(1), ['header', '2,1,0', 1, 5, 7, 'A']);
same('... and with the grid beside them', list('E_SWEREF99;N_SWEREF99;djup [m]\n7;5;3', T).slice(1, 6), ['header', '1,0,', 1, 5, 7]);

/* The grid the numbers are surely in, where it is not the one chosen. */
for (const [label, north, east, from, want] of [
	['degrees read in RT 90', 59.3, 18, R, D], ['RT 90 read in SWEREF 99 TM', 6580911, 1628831, T, R],
	['SWEREF 99 TM read in a local zone', 6580822, 674032, 'sweref_99_1800', T], ['SWEREF 99 TM read as degrees', 6580822, 674032, D, T],
	['a local zone\'s numbers', 6580822, 153904, T, null], ['one RT 90 zone\'s in another', 6580911, 1500000, 'rt90_0.0_gon_v', null],
	['degrees read as such', 59, 18, D, null], ['nothing', NaN, NaN, D, null], ['RT 90 read in RT 90', 6580911, 1628831, R, null],
	['numbers over 180', 100, 200, T, null], ['a northing and nothing else', 6580911, 5000000, T, null], ['a national grid\'s western edge', 6500000, 320000, D, T],
	['... and its eastern', 7300000, 920000, D, T], ['RT 90\'s edges', 6500000, 1200000, D, R], ['... and beyond', 6500000, 1050000, D, null],
	['SWEREF 99 TM read in RT 90', 6580822, 674032, R, T], ['SWEREF 99 TM read in it', 6580822, 674032, T, null],
]) same('the grid of ' + label, P.other_source(north, east, from), want);

same('why a field is no coordinate', [P.coordinate_error('trettio', 'X'), P.coordinate_error(' ', 'Longitude'), P.coordinate_error(undefined, 'Y'),
	P.coordinate_error('x'.repeat(40), 'N'), P.coordinate_error('x'.repeat(30), 'E')],
	['X "trettio" cannot be read', 'Longitude is missing', 'Y is missing', 'N "' + 'x'.repeat(30) + '…" cannot be read', 'E "' + 'x'.repeat(30) + '" cannot be read']);
same('an angle is no coordinate of a grid', [P.read_coordinate("59° 19'", T, 0), P.read_coordinate("59° 30'", D, 0)], [NaN, 59.5]);

/* ── A converted coordinate, written ─────────────────────────────────── */

const writing = (over) => Object.assign({ separator: '\t', comma: false, geo: 6, grid: 0 }, over);
for (const [to, over, want] of [
	['sweref_99_tm', {}, ['59', '18']], ['sweref_99_tm', { grid: 3, comma: true }, ['59,329', '18,069']],
	['wgs84_dd', {}, ['59.329323', '18.068581']], ['wgs84_dd', { geo: 4, comma: true }, ['59,3293', '18,0686']],
	['wgs84_dm', {}, ["N 59° 19.7594'", "E 18° 4.1149'"]], ['wgs84_dm', { geo: 5, comma: true }, ["N 59° 19,759'", "E 18° 4,115'"]],
	['wgs84_dms', {}, ['N 59° 19\' 45.56"', 'E 18° 4\' 6.89"']], ['wgs84_dms', { geo: 4 }, ['N 59° 19\' 46"', 'E 18° 4\' 7"']],
]) same('Stockholm in ' + to + ' ' + JSON.stringify(over), S.map((v, i) => P.format_coordinate(v, to, i, writing(over))), want);

/* ── Files read ──────────────────────────────────────────────────────── */

function file(name, content) {
	const bytes = Buffer.from(content);
	return { name, arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length) };
}
async function opened(name, content) {
	try {
		const list = await P.read_list_file(file(name, content));
		return { text: list.text, from: list.from, note: list.note };
	} catch (e) {
		return e.message;
	}
}
const text_of = async (name, content) => (await opened(name, content)).text;
const json = o => JSON.stringify(o);
const point = (x, y, properties) => ({ type: 'Feature', properties: properties || {}, geometry: { type: 'Point', coordinates: [x, y] } });
const collection = (features, crs) => json(Object.assign({ type: 'FeatureCollection', features }, crs && { crs: { type: 'name', properties: { name: crs } } }));
const OPENS = ' It opens text such as CSV, Excel, GPX, KML and GeoJSON.';

async function files_read() {
	same('a text file in UTF-8', await opened('a.csv', 'Ängelholm;1;2\r\n'), { text: 'Ängelholm;1;2\r\n', from: null, note: '' });
	same('... with its mark', await text_of('a.csv', '\uFEFFÄ;1;2'), 'Ä;1;2');
	same('... in Windows-1252, as Excel writes CSV', await text_of('a.csv', Buffer.from('Ängelholm;1;2', 'latin1')), 'Ängelholm;1;2');
	same('... in UTF-16, as Excel writes Unicode text', await text_of('a.txt', Buffer.from('\uFEFFÄ\t1\t2', 'utf16le')), 'Ä\t1\t2');
	same('... in UTF-16 the other way round', await text_of('a.txt', Buffer.from('\uFEFFÄ\t1\t2', 'utf16le').swap16()), 'Ä\t1\t2');
	same('... in UTF-8, with the first two of UTF-16\'s marks apart', [await text_of('a.txt', Buffer.from([0xFF, 0x41])), await text_of('a.txt', Buffer.from([0xFE, 0x41]))], ['ÿA', 'þA']);
	same('a file that is no text', await opened('a.pdf', [0x25, 0x50, 0, 1]), 'This page cannot read it.' + OPENS);
	same('a text that starts as a workbook does, and a file that is a workbook\'s first bytes', [await text_of('a.csv', 'PKT;N;E\nPK1;6580745;674571'), await text_of('a.csv', 'PK'), await opened('a.txt', [0x50, 0x4B, 5, 6, ...Array(18).fill(0)])],
		['PKT;N;E\nPK1;6580745;674571', 'PK', 'This page cannot read it.' + OPENS]);
	same('a KMZ file', await opened('a.KMZ', [0x50, 0x4B, 3, 4]), 'A KMZ file is a packed KML file. Unpack it, and open the KML in it.');

	const book = XLSX.utils.book_new();
	XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet([['one column']]), 'Om');
	XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet([['Mätning 2024'], [], [null, 'Namn', 'N', 'E', 'Datum'],
		[null, 'A "1"', 6580745.5184, 674570.6679, new Date(Date.UTC(2024, 4, 3))], [null, '#2', 6400323, 319755, null]], { cellDates: true }), 'Punkter');
	const sheet = { text: '# Mätning 2024\n\nNamn\tN\tE\tDatum\nA "1"\t6580745.5184\t674570.6679\t2024-05-03\n"#2"\t6400323\t319755\n',
		from: null, note: 'Its sheet “Punkter” is in the list.' };
	for (const kind of ['xlsx', 'xls']) {
		const got = await opened('a.' + kind, XLSX.write(book, { type: 'buffer', bookType: kind }));
		same('a workbook (' + kind + '): its first sheet with a table, the title above it a comment, no column before it', got, sheet);
	}
	const rows = P.split_list(sheet.text, null, 'auto').rows;
	same('... which the list reads: rows by their number in the sheet, a name with a # in it', rows.map(r => [r.line, r.fields[0]]), [[4, 'A "1"'], [5, '#2']]);
	const odd = XLSX.utils.book_new(), cells = XLSX.utils.aoa_to_sheet([['A', 1, 2], ['B', 3, 4]]);
	cells.C2 = { t: 'e', v: 7, w: '#DIV/0!' };
	XLSX.utils.book_append_sheet(odd, cells, 'Blad1');
	same('... an error in a cell is what the cell shows', await text_of('a.xlsx', XLSX.write(odd, { type: 'buffer', bookType: 'xlsx' })), 'A\t1\t2\nB\t3\t"#DIV/0!"\n');
	const single = XLSX.utils.book_new();
	XLSX.utils.book_append_sheet(single, XLSX.utils.aoa_to_sheet([[6580745, 674571]]), 'Blad1');
	same('a workbook of one sheet says nothing of it', await opened('a.xlsx', XLSX.write(single, { type: 'buffer', bookType: 'xlsx' })),
		{ text: '6580745\t674571\n', from: null, note: '' });
	const none = XLSX.utils.book_new();
	XLSX.utils.book_append_sheet(none, XLSX.utils.aoa_to_sheet([['x'], ['y']]), 'Blad1');
	same('... and one without a table is refused', await opened('a.xlsx', XLSX.write(none, { type: 'buffer', bookType: 'xlsx' })), 'No sheet in it has two columns.');
	same('a ZIP archive that is no workbook', /^This page cannot read it\.|^No sheet in it/.test(await opened('a.zip', [0x50, 0x4B, 3, 4, 0, 0])), true);

	same('GeoJSON: its points, the coordinates first and then their properties', await opened('a.geojson',
		collection([point(18.07, 59.33, { namn: 'A', n: 3, o: { a: 1 } }), { type: 'Feature', properties: { namn: 'L' }, geometry: { type: 'LineString', coordinates: [[1, 2], [3, 4]] } },
			{ type: 'Feature', properties: null, geometry: null }])),
		{ text: 'Latitude\tLongitude\tnamn\tn\to\n59.33\t18.07\tA\t3\t{"a":1}\n', from: 'wgs84_dd', note: '' });
	same('... or, without points, its lines\' corners', await text_of('a.json', json({ type: 'LineString', coordinates: [[1, 2], [3, 4]] })), 'Latitude\tLongitude\n2\t1\n4\t3\n');
	for (const crs of ['EPSG:3006', 'urn:ogc:def:crs:EPSG::3006', 'urn:ogc:def:crs:EPSG:9.8:3006']) {
		same('... in the grid it names, ' + crs, await opened('a.json', collection([point(674571, 6580746)], crs)), { text: 'N\tE\n6580746\t674571\n', from: 'sweref_99_tm', note: '' });
	}
	for (const crs of ['urn:ogc:def:crs:OGC:1.3:CRS84', 'EPSG:4326', 'urn:ogc:def:crs:EPSG::4258', 'EPSG:4619']) {
		same('... longitude and latitude where it names those, ' + crs, await opened('a.json', collection([point(18, 59)], crs)), { text: 'Latitude\tLongitude\n59\t18\n', from: 'wgs84_dd', note: '' });
	}
	same('... one feature, a shape alone and shapes in one another', [await text_of('a.json', json(point(18, 59, { a: 1 }))), await text_of('a.json', json({ type: 'Point', coordinates: [18, 59, 7] })),
		await text_of('a.json', json({ type: 'GeometryCollection', geometries: [{ type: 'MultiPoint', coordinates: [[18, 59], [19, 60]] }, { type: 'Point', coordinates: [20, 61] }] }))],
		['Latitude\tLongitude\ta\n59\t18\t1\n', 'Latitude\tLongitude\n59\t18\n', 'Latitude\tLongitude\n59\t18\n60\t19\n61\t20\n']);
	same('... a property of several lines, and one that starts with a quote', await text_of('a.json', json(point(18, 59, { a: 'x\r\ny\tz', b: '"q" r', c: null }))),
		'Latitude\tLongitude\ta\tb\tc\n59\t18\tx y z\t"""q"" r"\t\n');
	same('... a point without coordinates is none', await opened('a.json', json({ type: 'Point' })), 'There are no points in it.');
	same('... not in a grid that is not here', await opened('a.json', collection([point(1, 2)], 'EPSG:25832')), 'Its coordinates are in EPSG:25832, which is not one of the grids here.');
	same('... properties with the names that objects have of their own', await text_of('a.json', '{"type":"Feature","properties":{"hasOwnProperty":1,"__proto__":2,"constructor":3},"geometry":{"type":"Point","coordinates":[18,59]}}'),
		'Latitude\tLongitude\thasOwnProperty\t__proto__\tconstructor\n59\t18\t1\t2\t3\n');
	same('features that are no list', await opened('a.json', '{"features":{}}'), 'There are no points in it.');
	same('broken JSON', await opened('a.json', '{"a":'), 'Its JSON is broken.');
	same('JSON of something else', await opened('a.json', '{"a": 1}'), 'There are no points in it.');
}

/* ── The converted list written ──────────────────────────────────────── */

/* Four rows: a name with quotes, one a spreadsheet would take for a formula,
   one that cannot be read, and one outside Sweden with no name. */
const GIVEN = 'Namn;N;E;N;Kod\nA "1";6580911;1628831;1,5;007\n=SUM(1);6404685;1271719;2;7\nC3;trettio;1500000;3;9\n;6100000;1100000;4;1<2&3\n';

function converted(from, to) {
	const l = P.split_list(GIVEN, null, 'auto');
	const rows = l.rows.map(r => {
		const pair = [1, 2].map((c, i) => P.read_coordinate(r.fields[c], from, i)), bad = pair.findIndex(v => !Number.isFinite(v));
		return { sourceLine: r.line, fields: r.fields, id: r.fields[0], input1: pair[0], input2: pair[1], parseError: bad < 0 ? null : P.coordinate_error(r.fields[bad + 1], P.axis_names(from)[bad]) };
	});
	return { headers: l.headers, results: P.convert_rows(rows, from, to, 0, rows.length, []) };
}
async function written(kind, to, over, name) {
	const c = converted(R, to);
	return P.list_file(kind, c.results, { from: R, to, headers: c.headers, opt: writing(over), name: name || '' });
}

async function files_written() {
	same('a field as a value: a number where it is one', ['12', '-1,5', ' 7 ', '0.5', '007', '1 000', '123456789012345', '1234567890123456', '', undefined].map(P.field_value),
		[12, -1.5, 7, 0.5, '007', '1 000', 123456789012345, '1234567890123456', '', '']);
	same('three columns of one name are told apart', P.names_apart(['N', 'N', 'N (2)', 'N']), ['N', 'N (2)', 'N (2) (2)', 'N (3)']);
	same('... and names that objects have of their own are names as others', P.names_apart(['hasOwnProperty', '__proto__', 'constructor', '__proto__']), ['hasOwnProperty', '__proto__', 'constructor', '__proto__ (2)']);
	same('a field in CSV: quoted where it has the separator, first in it too, a quote or a line break; text that would be a formula kept text', [';x', 'a"b', 'a\nb', 'a,b', '-x', '-1,5', '@x', null].map(v => P.csv_cell(v, ';')),
		['";x"', '"a""b"', '"a\nb"', 'a,b', "'-x", '-1,5', "'@x", '']);
	const short = { sourceLine: 1, id: '', status: 'valid', fields: ['A', '1'], output1: 1, output2: 2, lat: 59, lon: 18 };
	const as = { from: R, to: T, headers: ['Namn', 'N', 'Djup'], opt: writing({ separator: ';' }) };
	check('a row shorter than the header: nothing where it has nothing', P.list_as_kml([short], as).includes('<Data name="Djup"><value></value></Data>') &&
		P.list_as_csv([short], as).endsWith('A;1;;1;2;valid;\r\n') && JSON.parse(P.list_as_geojson([short], as)).features[0].properties.Djup === '');
	const csv = await written('csv', T, { separator: ';', comma: true, grid: 2 }, 'mina punkter');
	same('CSV: named after the list\'s file and the grid', [csv.name, csv.blob.type], ['mina punkter SWEREF 99 TM.csv', 'text/csv;charset=utf-8']);
	same('... its text: the list\'s columns, the pair, the status and a note', Buffer.from(await csv.blob.arrayBuffer()).toString('utf8'), '\uFEFF' + [
		'Namn;N;E;N;Kod;N (SWEREF 99 TM);E (SWEREF 99 TM);Status;Note',
		'"A ""1""";6580911;1628831;1,5;007;6580745,34;674570,31;valid;',
		"'=SUM(1);6404685;1271719;2;7;6400323,21;319755,25;valid;",
		'C3;trettio;1500000;3;9;;;error;"X ""trettio"" cannot be read"',
		';6100000;1100000;4;1<2&3;6093878,00;151749,78;outside;Outside Sweden'].join('\r\n') + '\r\n');
	const seconds = Buffer.from(await (await written('csv', 'wgs84_dms', { separator: ',' })).blob.arrayBuffer()).toString('utf8').split('\r\n');
	same('... in degrees, minutes and seconds, quoted where it has to be', [seconds[0], seconds[1]],
		['\uFEFFNamn,N,E,N,Kod,Latitude,Longitude,Status,Note', '"A ""1""",6580911,1628831,"1,5",007,"N 59° 19\' 45.56""","E 18° 4\' 6.87""",valid,']);
	same('... with semicolons where a tab is chosen, which Excel would leave in one column', Buffer.from(await (await written('csv', T, { separator: '\t' })).blob.arrayBuffer()).toString('utf8').split('\r\n')[1],
		'"A ""1""";6580911;1628831;1,5;007;6580745;674570;valid;');
	same('... named for that, and for no file', (await written('csv', 'wgs84_dms', {})).name, 'points latitude longitude.csv');

	const geojson = JSON.parse(await (await written('geojson', T, { grid: 1, comma: true })).blob.text());
	same('GeoJSON: a point for each row that has a place', [geojson.type, geojson.features.map(f => f.type)], ['FeatureCollection', ['Feature', 'Feature', 'Feature']]);
	same('... degrees as numbers with the decimals asked for', JSON.parse(await (await written('geojson', 'wgs84_dd', { geo: 4 })).blob.text()).features[0].properties.Latitude, 59.3293);
	same('... longitude first', geojson.features[0].geometry, { type: 'Point', coordinates: [18.0685746, 59.3293216] });
	same('... the rest as properties, numbers as numbers, two columns of one name apart', geojson.features[0].properties,
		{ name: 'A "1"', Namn: 'A "1"', N: 6580911, E: 1628831, 'N (2)': 1.5, Kod: '007', 'N (SWEREF 99 TM)': 6580745.3, 'E (SWEREF 99 TM)': 674570.3 });
	same('... a row without a name goes by its line', geojson.features[2].properties.name, '5');
	same('... minutes and seconds as text', JSON.parse(await (await written('geojson', 'wgs84_dms', {})).blob.text()).features[0].properties.Latitude, 'N 59° 19\' 45.56"');

	const kml = await (await written('kml', T, {})).blob.text();
	same('KML: a placemark for each', (kml.match(/<Placemark>/g) || []).length, 3);
	check('... in a document', /^<\?xml version="1\.0" encoding="UTF-8"\?>\n<kml xmlns="http:\/\/www\.opengis\.net\/kml\/2\.2">\n<Document>\n<Placemark>[\s\S]*<\/Placemark>\n<\/Document>\n<\/kml>\n$/.test(kml), kml.slice(0, 200));
	check('... its name and place', kml.includes('<name>A &quot;1&quot;</name>') && kml.includes('<Point><coordinates>18.0685746,59.3293216</coordinates></Point>'), kml.slice(0, 500));
	check('... and its data, the marks of XML written out', kml.includes('<Data name="Kod"><value>1&lt;2&amp;3</value></Data>') &&
		kml.includes('<Data name="N (SWEREF 99 TM)"><value>6093878</value></Data>'), kml.slice(-600));

	const gpx = await (await written('gpx', T, {})).blob.text();
	check('GPX: a waypoint for each', (gpx.match(/<wpt /g) || []).length === 3 && /^<\?xml version="1\.0" encoding="UTF-8"\?>\n<gpx version="1\.1" [^>]*>\n<wpt [\s\S]*<\/wpt>\n<\/gpx>\n$/.test(gpx), gpx.slice(0, 300));
	same('the kinds of file', await Promise.all(['xlsx', 'geojson', 'kml', 'gpx'].map(async kind => (await written(kind, T, {})).blob.type)),
		['application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'application/geo+json', 'application/vnd.google-earth.kml+xml', 'application/gpx+xml']);
	check('... its place, name and the converted pair', gpx.includes('<wpt lat="59.3293216" lon="18.0685746">\n\t<name>A &quot;1&quot;</name>\n\t<desc>SWEREF 99 TM: N 6580745 E 674570</desc>\n</wpt>'), gpx.slice(0, 500));

	const xlsx = await written('xlsx', T, { grid: 2, comma: true }, 'p');
	const book = XLSX.read(Buffer.from(await xlsx.blob.arrayBuffer()), { cellNF: true, cellStyles: true }), points = book.Sheets.Points;
	same('Excel: a sheet of points and one about them', [xlsx.name, book.SheetNames], ['p SWEREF 99 TM.xlsx', ['Points', 'About']]);
	same('... numbers as numbers, 007 as text', XLSX.utils.sheet_to_json(points, { header: 1 }).slice(0, 2),
		[['Namn', 'N', 'E', 'N', 'Kod', 'N (SWEREF 99 TM)', 'E (SWEREF 99 TM)', 'Status', 'Note'], ['A "1"', 6580911, 1628831, 1.5, '007', 6580745.34, 674570.31, 'valid', '']]);
	same('... no formula made of text', [points.A3.v, points.A3.f], ['=SUM(1)', undefined]);
	same('... with the decimals asked for, and a filter', [points.F2.z, points.F2.w, points['!autofilter'].ref], ['0.00', '6580745.34', 'A1:I5']);
	same('... columns as wide as what is in them', points['!cols'].slice(0, 6).map(c => Math.round(c.wch)), [9, 9, 9, 8, 8, 18]);
	const about = XLSX.utils.sheet_to_json(book.Sheets.About, { header: 1 });
	check('... where it is from and when', about[0].join() === 'Converted by,https://kvotab.se/proj.html' && about[1][0] === 'Date' && /^\d{4}-\d\d-\d\d$/.test(about[1][1]), JSON.stringify(about));
	const degrees = XLSX.read(Buffer.from(await (await written('xlsx', 'wgs84_dd', { geo: 5 })).blob.arrayBuffer()), { cellNF: true });
	same('... degrees with theirs', [degrees.Sheets.Points.F2.z, degrees.Sheets.Points.F2.w, degrees.Sheets.About.B4.v], ['0.00000', '59.32932', 'latitude and longitude, WGS 84 / SWEREF 99']);
	same('... minutes and seconds as text', XLSX.read(Buffer.from(await (await written('xlsx', 'wgs84_dms', {})).blob.arrayBuffer())).Sheets.Points.F2.v, 'N 59° 19\' 45.56"');
	same('... the grids it is from and to', XLSX.utils.sheet_to_json(book.Sheets.About, { header: 1 }).slice(2),
		[['From', 'RT 90 2.5 gon V (EPSG:3021)'], ['To', 'SWEREF 99 TM (EPSG:3006)'], ['Rows', 4], ['Converted', 3]]);

	/* What was written can be opened again. */
	const again = await opened('b.csv', Buffer.from(await csv.blob.arrayBuffer()));
	const l = P.split_list(again.text, null, 'auto');
	same('the CSV opened again: its header and its rows', [l.hasHeader, l.headers.length, l.rows.length, l.rows[0].fields[0]], [true, 9, 4, 'A "1"']);
	const workbook = P.split_list((await opened('b.xlsx', Buffer.from(await xlsx.blob.arrayBuffer()))).text, null, 'auto');
	same('... and the workbook', [workbook.hasHeader, workbook.headers.length, workbook.rows.length], [true, 9, 4]);
	same('... and the GeoJSON', P.split_list((await opened('b.geojson', json(geojson))).text, null, 'auto').rows.length, 3);
}

files_read().then(files_written).catch(e => check('ran to its end', false, e.stack)).then(done);
