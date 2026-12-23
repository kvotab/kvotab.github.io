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
// Javascript-implementation of "Gauss Conformal Projection
// (Transverse Mercator), Krügers Formulas".
// - Parameters for SWEREF99 lat-long to/from RT90 and SWEREF99
//   coordinates (RT90 and SWEREF99 are used in Swedish maps).
// Source: http://www.lantmateriet.se/geodesi/
//
// Changed for kvotab.se: each function is handed the projection's
// parameters, where it used to read globals that swedish_params() had set
// before, so no call depends on another made earlier. The parameters of
// the Swedish projections are in proj-grids.js. The arithmetic is the
// original's, step for step, so every result is the same to the last bit;
// geodetic_to_grid() can give its own before it is rounded to the mm.
//
// A projection's parameters, as read here:
//   axis              semi-major axis of the ellipsoid (m)
//   flattening        flattening of the ellipsoid
//   central_meridian  central meridian (degrees)
//   scale             scale on the central meridian
//   false_northing    offset for origo (m)
//   false_easting     offset for origo (m)

// Conversion from geodetic coordinates to grid coordinates, rounded to the
// mm unless unrounded is true.
function geodetic_to_grid(projection, latitude, longitude, unrounded) {
	var axis = projection.axis;
	var flattening = projection.flattening;
	var central_meridian = projection.central_meridian;
	var scale = projection.scale;
	var false_northing = projection.false_northing;
	var false_easting = projection.false_easting;
	var x_y = new Array(2);
	// Prepare ellipsoid-based stuff.
	var e2 = flattening * (2.0 - flattening);
	var n = flattening / (2.0 - flattening);
	var a_roof = axis / (1.0 + n) * (1.0 + n*n/4.0 + n*n*n*n/64.0);
	var A = e2;
	var B = (5.0*e2*e2 - e2*e2*e2) / 6.0;
	var C = (104.0*e2*e2*e2 - 45.0*e2*e2*e2*e2) / 120.0;
	var D = (1237.0*e2*e2*e2*e2) / 1260.0;
	var beta1 = n/2.0 - 2.0*n*n/3.0 + 5.0*n*n*n/16.0 + 41.0*n*n*n*n/180.0;
	var beta2 = 13.0*n*n/48.0 - 3.0*n*n*n/5.0 + 557.0*n*n*n*n/1440.0;
	var beta3 = 61.0*n*n*n/240.0 - 103.0*n*n*n*n/140.0;
	var beta4 = 49561.0*n*n*n*n/161280.0;

	// Convert.
	var deg_to_rad = Math.PI / 180.0;
	var phi = latitude * deg_to_rad;
	var lambda = longitude * deg_to_rad;
	var lambda_zero = central_meridian * deg_to_rad;

	var phi_star = phi - Math.sin(phi) * Math.cos(phi) * (A +
					B*Math.pow(Math.sin(phi), 2) +
					C*Math.pow(Math.sin(phi), 4) +
					D*Math.pow(Math.sin(phi), 6));
	var delta_lambda = lambda - lambda_zero;
	var xi_prim = Math.atan(Math.tan(phi_star) / Math.cos(delta_lambda));
	var eta_prim = math_atanh(Math.cos(phi_star) * Math.sin(delta_lambda));
	var x = scale * a_roof * (xi_prim +
					beta1 * Math.sin(2.0*xi_prim) * math_cosh(2.0*eta_prim) +
					beta2 * Math.sin(4.0*xi_prim) * math_cosh(4.0*eta_prim) +
					beta3 * Math.sin(6.0*xi_prim) * math_cosh(6.0*eta_prim) +
					beta4 * Math.sin(8.0*xi_prim) * math_cosh(8.0*eta_prim)) +
					false_northing;
	var y = scale * a_roof * (eta_prim +
					beta1 * Math.cos(2.0*xi_prim) * math_sinh(2.0*eta_prim) +
					beta2 * Math.cos(4.0*xi_prim) * math_sinh(4.0*eta_prim) +
					beta3 * Math.cos(6.0*xi_prim) * math_sinh(6.0*eta_prim) +
					beta4 * Math.cos(8.0*xi_prim) * math_sinh(8.0*eta_prim)) +
					false_easting;
	x_y[0] = unrounded ? x : Math.round(x * 1000.0) / 1000.0;
	x_y[1] = unrounded ? y : Math.round(y * 1000.0) / 1000.0;
	return x_y;
}

// Conversion from grid coordinates to geodetic coordinates.
function grid_to_geodetic(projection, x, y) {
	var axis = projection.axis;
	var flattening = projection.flattening;
	var central_meridian = projection.central_meridian;
	var scale = projection.scale;
	var false_northing = projection.false_northing;
	var false_easting = projection.false_easting;
	var lat_lon = new Array(2);
	// Prepare ellipsoid-based stuff.
	var e2 = flattening * (2.0 - flattening);
	var n = flattening / (2.0 - flattening);
	var a_roof = axis / (1.0 + n) * (1.0 + n*n/4.0 + n*n*n*n/64.0);
	var delta1 = n/2.0 - 2.0*n*n/3.0 + 37.0*n*n*n/96.0 - n*n*n*n/360.0;
	var delta2 = n*n/48.0 + n*n*n/15.0 - 437.0*n*n*n*n/1440.0;
	var delta3 = 17.0*n*n*n/480.0 - 37*n*n*n*n/840.0;
	var delta4 = 4397.0*n*n*n*n/161280.0;

	var Astar = e2 + e2*e2 + e2*e2*e2 + e2*e2*e2*e2;
	var Bstar = -(7.0*e2*e2 + 17.0*e2*e2*e2 + 30.0*e2*e2*e2*e2) / 6.0;
	var Cstar = (224.0*e2*e2*e2 + 889.0*e2*e2*e2*e2) / 120.0;
	var Dstar = -(4279.0*e2*e2*e2*e2) / 1260.0;

	// Convert.
	var deg_to_rad = Math.PI / 180;
	var lambda_zero = central_meridian * deg_to_rad;
	var xi = (x - false_northing) / (scale * a_roof);
	var eta = (y - false_easting) / (scale * a_roof);
	var xi_prim = xi -
					delta1*Math.sin(2.0*xi) * math_cosh(2.0*eta) -
					delta2*Math.sin(4.0*xi) * math_cosh(4.0*eta) -
					delta3*Math.sin(6.0*xi) * math_cosh(6.0*eta) -
					delta4*Math.sin(8.0*xi) * math_cosh(8.0*eta);
	var eta_prim = eta -
					delta1*Math.cos(2.0*xi) * math_sinh(2.0*eta) -
					delta2*Math.cos(4.0*xi) * math_sinh(4.0*eta) -
					delta3*Math.cos(6.0*xi) * math_sinh(6.0*eta) -
					delta4*Math.cos(8.0*xi) * math_sinh(8.0*eta);
	var phi_star = Math.asin(Math.sin(xi_prim) / math_cosh(eta_prim));
	var delta_lambda = Math.atan(math_sinh(eta_prim) / Math.cos(xi_prim));
	var lon_radian = lambda_zero + delta_lambda;
	var lat_radian = phi_star + Math.sin(phi_star) * Math.cos(phi_star) *
					(Astar +
					 Bstar*Math.pow(Math.sin(phi_star), 2) +
					 Cstar*Math.pow(Math.sin(phi_star), 4) +
					 Dstar*Math.pow(Math.sin(phi_star), 6));
	lat_lon[0] = lat_radian * 180.0 / Math.PI;
	lat_lon[1] = lon_radian * 180.0 / Math.PI;
	return lat_lon;
}

// The hyperbolic functions written out, as when the Math library had none.
// Math.sinh and the others round differently in the last bit, so these stay
// and every converted coordinate stays what it has always been.
function math_sinh(value) {
	return 0.5 * (Math.exp(value) - Math.exp(-value));
}
function math_cosh(value) {
	return 0.5 * (Math.exp(value) + Math.exp(-value));
}
function math_atanh(value) {
	return 0.5 * Math.log((1.0 + value) / (1.0 - value));
}
