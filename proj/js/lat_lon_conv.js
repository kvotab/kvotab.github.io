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

// =============================================================================
// Converts latitude and longitude between:
// - DD, Decimal degree.
// - DM, Degree/minute.
// - DMS, Degree/minute/second.
// Accepts most input formats. Parser implemented in regexp.
//
// Changed for kvotab.se: one parser and one formatter serve both axes and
// all three formats, where there was a function for each of the twelve, and
// the parser no longer writes the page's position as a side effect. What is
// accepted is unchanged. What comes out is rounded at the half of its last
// place, and south and west as north and east are: the half was added to the
// signed angle, which wrote them one unit of the last place too small.
//
//   parse_angle(text, axis, format)    the angle in degrees, or null
//   format_angle(value, axis, format)  the text for a field, '' for null
//
// axis is 'lat' or 'long'; format is 'dd', 'dm' or 'dms'.

/* The axes differ in their hemisphere letters, in the letters a Swedish user
   may type for them (ö for öst, v for väst) and in how large they can be. */
var ANGLE_AXES = {
	lat:  { positive: 'N', negative: 'S', max: 90,
	        letters: [[/[N]/gi, 'N'], [/[S]/gi, 'S']] },
	long: { positive: 'E', negative: 'W', max: 180,
	        letters: [[/[EÖ]/gi, 'E'], [/[WV]/gi, 'W']] }
};

/* What follows the whole degrees in each format, and what each of those
   parts is divided by as it is added: the minutes, the seconds, and the
   decimals of the last of them. */
var ANGLE_FORMATS = {
	dd:  { middle: '([\\.\\,]\\d*)?',
	       divisors: [1] },
	dm:  { middle: '°?\\s*([0-5]?[0-9])?([\\.\\,]\\d*)?\'?',
	       divisors: [60, 60] },
	dms: { middle: '°?\\s*([0-5]?[0-9])?\'?\\s*([0-5]?[0-9])?([\\.\\,]\\d*)?"?',
	       divisors: [60, 3600, 3600] }
};

var _angle_patterns = {};

function angle_pattern(axis, format) {
	var key = axis + ' ' + format;
	if (!_angle_patterns[key]) {
		var a = ANGLE_AXES[axis];
		var hemisphere = a.positive + a.negative;
		_angle_patterns[key] = new RegExp('^\\s*([' + hemisphere + '\\-\\+]?)\\s*(\\d{1,3})'
			+ ANGLE_FORMATS[format].middle + '\\s*([' + hemisphere + ']?)\\s*$');
	}
	return _angle_patterns[key];
}

// Converts from input format.
function parse_angle(text, axis, format) {
	var a = ANGLE_AXES[axis];
	var value = String(text);
	for (var i = 0; i < a.letters.length; i++) {
		value = value.replace(a.letters[i][0], a.letters[i][1]);
	}
	var result = value.match(angle_pattern(axis, format));
	if (result == null) {
		return null;
	}
	var divisors = ANGLE_FORMATS[format].divisors;
	var angle = parseFloat(result[2]);
	for (var k = 0; k < divisors.length; k++) {
		var part = result[3 + k];
		if ((part != '') && (part != null) && (part.replace(",", ".") != ".")) {
			angle += parseFloat(part.replace(",", ".")) / divisors[k];
		}
	}
	if (angle > a.max) {
		return null;
	}
	var prefix = result[1];
	var suffix = result[3 + divisors.length];
	if ((prefix == a.negative) || (prefix == "-") || (suffix == a.negative)) {
		angle *= -1;
	}
	return angle;
}

// Converts to display format, rounded to the last place shown: 0.000001° in
// DD, 0.0001' in DM and 0.01" in DMS. The size of the angle is rounded, and
// its sign written as the hemisphere's letter.
function format_angle(value, axis, format) {
	if (value == null) {
		return '';
	}
	if (format == 'dd') {
		return value.toFixed(6);
	}
	var a = ANGLE_AXES[axis];
	var hemisphere = value >= 0 ? a.positive : a.negative;
	var size = Math.abs(value);
	var degrees, minutes, seconds;
	if (format == 'dm') {
		size += 0.00005 / 60; // Half of the last place.
		degrees = Math.floor(size);
		minutes = (size - degrees) * 60;
		return hemisphere + " " + degrees + "° " +
				(Math.floor(minutes*10000)/10000).toFixed(4) + "'";
	}
	size += 0.005 / 3600; // Half of the last place.
	degrees = Math.floor(size);
	minutes = Math.floor((size - degrees) * 60);
	seconds = (size - degrees - minutes / 60) * 3600;
	return hemisphere + " " + degrees + "° " + minutes + "' " +
			(Math.floor(seconds*100)/100).toFixed(2) + '"';
}
