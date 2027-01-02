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
// the parser no longer writes the page's position as a side effect. It takes
// what it took, and besides that the marks other programs write for the
// degree, the minute, the second and the minus (plain_marks), a degree sign
// after decimal degrees, and O for ost. What comes out is rounded at the half
// of its last place, and south and west as north and east are: the half was
// added to the signed angle, which wrote them one unit of the last place too
// small. And decimals belong to the figure they stand right after: 18.068581 in
// a field for minutes or seconds was 18 degrees and .068581 of a minute or a
// second, and is 18.068581 degrees.
//
//   parse_angle(text, axis, format)    the angle in degrees, or null
//   format_angle(value, axis, format, decimals)
//                                      the text for a field, '' for null
//
// axis is 'lat' or 'long'; format is 'dd', 'dm' or 'dms'.

/* The axes differ in their hemisphere letters, in the letters a Swedish user
   may type for them (ö or o for öst, v for väst) and in how large they can be. */
var ANGLE_AXES = {
	lat:  { positive: 'N', negative: 'S', max: 90,
	        letters: [[/[N]/gi, 'N'], [/[S]/gi, 'S']] },
	long: { positive: 'E', negative: 'W', max: 180,
	        letters: [[/[EÖO]/gi, 'E'], [/[WV]/gi, 'W']] }
};

/* What follows the whole degrees in each format, and what each of those
   parts is divided by as it is added: the minutes, the seconds, and the
   decimals of the last of them. */
var ANGLE_FORMATS = {
	dd:  { middle: '([\\.\\,]\\d*)?\\s*°?',
	       divisors: [1] },
	dm:  { middle: '°?\\s*([0-5]?[0-9])?([\\.\\,]\\d*)?\'?',
	       divisors: [60, 60] },
	dms: { middle: '°?\\s*([0-5]?[0-9])?\'?\\s*([0-5]?[0-9])?([\\.\\,]\\d*)?"?',
	       divisors: [60, 3600, 3600] }
};

/* The decimals each format is written with unless told otherwise, of the
   degrees, the minutes and the seconds: 0.1 m, 0.2 m and 0.3 m on the ground. */
var ANGLE_DECIMALS = { dd: 6, dm: 4, dms: 2 };
var TENS = [1, 10, 100, 1000, 10000, 100000, 1000000, 10000000, 100000000];

/* The same angle comes with other marks from a web page, a phone or a word
   processor. They are made the ones the patterns know: every dash a minus,
   primes and curly quotes ' and ", two ' a ", º and ˚ and the word "deg" a °,
   a colon between figures and every odd space a space; what only steers the
   direction of the text is dropped. */
var ANGLE_MARKS = [
	[/[\u200B-\u200F\u202A-\u202E\u2060-\u2069\uFEFF]/g, ''],
	[/[\u00A0\u1680\u2000-\u200A\u202F\u205F\u3000]/g, ' '],
	[/[\u2010-\u2015\u2212\uFE63\uFF0D]/g, '-'],
	[/[º˚]/g, '°'],
	[/(\d)\s*(?:degrees?|deg|grader)\b\.?/gi, '$1°'],
	[/(\d)\s*:\s*(?=\d)/g, '$1 '],
	[/[′‘’‛´`ʹʼ]/g, "'"],
	[/[″“”„‟ʺ]|''/g, '"']
];

function plain_marks(text) {
	return ANGLE_MARKS.reduce(function (t, mark) { return t.replace(mark[0], mark[1]); }, String(text));
}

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

/* The notation that the decimals of an angle make it, in a field of format:
   right after the degrees, 18.068581, decimal degrees; right after the
   minutes, 18 4.1149, degrees and decimal minutes. */
function decimals_notation(text, format) {
	if (format !== 'dd' && /^[^\d.,]*\d{1,3}[.,]/.test(text)) return 'dd';
	return format === 'dms' && /^[^\d.,]*\d{1,3}(?:\s*°\s*|\s+)\d{1,2}[.,]/.test(text) ? 'dm' : format;
}

// Converts from input format.
function parse_angle(text, axis, format) {
	var a = ANGLE_AXES[axis];
	var value = plain_marks(text);
	format = decimals_notation(value, format);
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
// DD, 0.0001' in DM and 0.01" in DMS, or to the decimals asked for. The size
// of the angle is rounded, and its sign written as the hemisphere's letter.
function format_angle(value, axis, format, decimals) {
	if (value == null) {
		return '';
	}
	if (decimals === undefined) {
		decimals = ANGLE_DECIMALS[format];
	}
	if (format == 'dd') {
		return value.toFixed(decimals);
	}
	var unit = TENS[decimals]; // The last place is 1/unit.
	var a = ANGLE_AXES[axis];
	var hemisphere = value >= 0 ? a.positive : a.negative;
	var size = Math.abs(value);
	var degrees, minutes, seconds;
	if (format == 'dm') {
		size += 0.5 / unit / 60; // Half of the last place.
		degrees = Math.floor(size);
		minutes = (size - degrees) * 60;
		return hemisphere + " " + degrees + "° " +
				(Math.floor(minutes*unit)/unit).toFixed(decimals) + "'";
	}
	size += 0.5 / unit / 3600; // Half of the last place.
	degrees = Math.floor(size);
	minutes = Math.floor((size - degrees) * 60);
	/* A last bit too little, of a whole minute, is no second less than none. */
	seconds = Math.max(0, (size - degrees - minutes / 60) * 3600);
	return hemisphere + " " + degrees + "° " + minutes + "' " +
			(Math.floor(seconds*unit)/unit).toFixed(decimals) + '"';
}
