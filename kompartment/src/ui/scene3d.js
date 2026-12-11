/**
 * A scene drawn in three dimensions: its shapes as lit solids with their
 * edges drawn, seen from any side, whole or cut by a plane.
 *
 * What is drawn is worked out elsewhere and handed over as numbers:
 * ../domain/scenemesh.js makes the triangles and the edge lines of a scene and
 * the faces a cut makes, ../domain/scenecamera.js says where a point falls on
 * the picture, and the view that owns the picture (./sceneview.js, or the
 * editor) says what colour each shape is *now*. This file puts those through
 * the graphics card (WebGL 2) and nothing more: it knows no model, no run and
 * no page.
 *
 * **One drawing surface for every picture of the page.** A browser allows a
 * page only so many WebGL contexts, and an app may show a scene in several
 * parts. So there is one, on a canvas that is never in the page: a picture is
 * drawn on it and then copied onto the canvas the view owns, where the names,
 * the key and the scale bar are painted over it by the routines the flat
 * pictures use. A picture saved to a file is made the same way, which is why
 * it is the picture on screen.
 *
 * **A colour is a look-up, not a redraw.** Each corner of the surface
 * carries the number of its shape, and the colours are a small texture with a
 * texel a shape. A step of the time writes that texture and draws again; the
 * triangles stay where they are on the card.
 *
 * **Which shape is where** is read off a second drawing of the scene with
 * each shape in a colour that is its number (`idsOf`): the shape under the
 * pointer is then a look-up too, and a name is put where its shape is seen.
 *
 * **Which shapes are drawn** is a look-up as well: a byte a shape in a second
 * small texture (`setShown`), nought for a shape left out of the picture,
 * whose every corner is then put off it -- in its faces, its edges, its cut
 * and the drawing shapes are read off alike, so nothing of it is seen or
 * found. Leaving one out is a texel written, not a scene built again.
 *
 * **A shape seen through** has a byte between: how much of it is seen. The
 * solid shapes are drawn first, and then those seen through, blended over
 * them one shape at a time, the farthest first and each its far side before
 * its near one (`throughs`) -- which is right for a solid of one piece seen
 * through and near enough for several, where an order for every pixel would
 * cost a drawing surface a pass. Their faces leave the depth as the solids
 * set it, so what lies behind them is drawn, its edges too; and where shapes
 * are read off, a solid shape seen through one is the one found there, and
 * one seen through only where nothing solid is seen through it.
 */

import { cutMesh, LEVEL_RUNS } from '../domain/scenemesh.js';
import { LIGHT_LEAST, LIGHT_FULL } from '../domain/scenecamera.js';

/** How many shapes' colours one row of the colours' texture holds -- and of the texture of which are drawn. */
const LOOKS_WIDE = 1024;

/** Where a corner of a shape left out of the picture is put: off it, so that nothing of the shape is drawn. */
const OFF = 'vec4(2.0, 2.0, 2.0, 1.0)';

/** The largest picture drawn, in pixels a side: beyond it a picture is drawn coarser. */
const SIZE_MOST = 4096;

/** How strongly a marked shape's edges show through what stands in front of them. */
const THROUGH = 0.3;

/**
 * What the fourth byte of a shape's colour says besides its level (`levelsOf`
 * in ../domain/scenemesh.js, at most 127): that the shape is marked.
 */
export const MARKED = 128;
const MARKED_BITS = MARKED - 1;

/**
 * How far past a cut's plane a point still counts as on it, as a part of the
 * scene's size: a face that lies in the plane is drawn whole or not at all,
 * not in specks where the card's arithmetic falls either way.
 */
const CUT_SLACK = 2e-6;

/**
 * Which of two faces in one plane is seen -- a lid flush with what it closes
 * -- is the smaller shape's, the one a level deeper (`levelsOf`). The card is
 * told so twice over, because what it makes of a depth wavers in two ways.
 * Seen square on, a face's depth wavers by a few of the smallest steps the
 * card can tell apart: so a level is brought forward by `LEVEL_STEPS` of
 * them. Seen aslant it wavers by a part of how fast the depth changes from
 * one pixel to the next, since the card moves each corner to the nearest of
 * the places it can draw at: so every face is set back by that change times
 * a number, as it has to be for an edge drawn along it to show, and a level
 * deeper by `LEVEL_SLOPE` less of it. Both are far too little to bring
 * anything in front of what stands before it.
 */
const LEVEL_STEPS = 8;
const LEVEL_SLOPE = 0.0625;

const FACE_VS = `#version 300 es
precision highp float;
uniform mat4 uMatrix;
uniform sampler2D uLooks;
uniform sampler2D uShown;
uniform float uStep;
uniform highp int uPass;
in vec3 aPosition;
in vec3 aNormal;
in float aShape;
flat out vec4 vLook;
flat out vec4 vId;
flat out float vSeen;
out vec3 vNormal;
out vec3 vPlace;
void main() {
	int i = int(aShape + 0.5);
	vLook = texelFetch(uLooks, ivec2(i % ${LOOKS_WIDE}, i / ${LOOKS_WIDE}), 0);
	int k = i + 1;
	vId = vec4(float(k & 255), float((k >> 8) & 255), 0.0, 255.0) / 255.0;
	vNormal = aNormal;
	vPlace = aPosition;
	gl_Position = uMatrix * vec4(aPosition, 1.0);
	gl_Position.z -= float(int(vLook.a * 255.0 + 0.5) & ${MARKED_BITS}) * uStep;
	// How much of the shape is seen: none, all of it, or a part, for one seen through. Off the picture where
	// it is none -- and in a pass of the solid shapes or of those seen through, where it is not of the pass.
	vSeen = texelFetch(uShown, ivec2(i % ${LOOKS_WIDE}, i / ${LOOKS_WIDE}), 0).r;
	bool solid = vSeen > 254.5 / 255.0;
	if (vSeen < 0.5 / 255.0 || (uPass == 1 && !solid) || (uPass == 2 && solid)) gl_Position = ${OFF};
}`;

const FACE_FS = `#version 300 es
precision highp float;
uniform vec4 uPlane;
uniform float uSlack;
uniform bool uCut;
uniform bool uIds;
uniform vec3 uLight;
uniform vec2 uShade;
uniform highp int uPass;
flat in vec4 vLook;
flat in vec4 vId;
flat in float vSeen;
in vec3 vNormal;
in vec3 vPlace;
out vec4 colour;
void main() {
	if (uCut && dot(vPlace, uPlane.xyz) > uPlane.w + uSlack) discard;
	if (uIds) { colour = vId; return; }
	float lit = max(dot(normalize(vNormal), uLight), 0.0);
	colour = vec4(vLook.rgb * (uShade.x + (uShade.y - uShade.x) * lit), uPass == 2 ? vSeen : 1.0);
}`;

const LINE_VS = `#version 300 es
precision highp float;
uniform mat4 uMatrix;
uniform vec2 uSize;
uniform float uWidth;
uniform float uStep;
uniform sampler2D uLooks;
uniform sampler2D uShown;
uniform bool uMarked;
in vec2 aCorner;
in vec3 aFrom;
in vec3 aTo;
in float aShape;
out vec3 vPlace;
void main() {
	vec4 a = uMatrix * vec4(aFrom, 1.0);
	vec4 b = uMatrix * vec4(aTo, 1.0);
	vec2 d = (b.xy - a.xy) * uSize;
	float len = length(d);
	vec2 along = len > 1e-6 ? d / len : vec2(1.0, 0.0);
	vec2 side = vec2(-along.y, along.x);
	vec4 p = mix(a, b, aCorner.x);
	p.xy += (side * aCorner.y + along * (aCorner.x * 2.0 - 1.0)) * uWidth / uSize;
	vPlace = mix(aFrom, aTo, aCorner.x);
	int i = int(aShape + 0.5);
	int said = int(texelFetch(uLooks, ivec2(i % ${LOOKS_WIDE}, i / ${LOOKS_WIDE}), 0).a * 255.0 + 0.5);
	p.z -= float(said & ${MARKED_BITS}) * uStep;
	if (uMarked && said < ${MARKED}) p = ${OFF};
	if (texelFetch(uShown, ivec2(i % ${LOOKS_WIDE}, i / ${LOOKS_WIDE}), 0).r < 0.5 / 255.0) p = ${OFF};
	gl_Position = p;
}`;

const LINE_FS = `#version 300 es
precision highp float;
uniform vec4 uPlane;
uniform float uSlack;
uniform bool uCut;
uniform vec4 uColour;
in vec3 vPlace;
out vec4 colour;
void main() {
	if (uCut && dot(vPlace, uPlane.xyz) > uPlane.w + uSlack) discard;
	colour = uColour;
}`;

/** A colour of the stylesheet as four numbers between 0 and 1, whatever way it is written. */
let scratch = null;
export function rgbaOf(css, fallback = [0, 0, 0, 1]) {
	if (typeof document === 'undefined') return fallback;
	scratch ??= document.createElement('canvas').getContext('2d');
	if (!scratch) return fallback;
	// The browser writes back what it understood: #rrggbb, or rgba(r, g, b, a).
	scratch.fillStyle = '#000000';
	scratch.fillStyle = String(css ?? '');
	const said = String(scratch.fillStyle);
	const hex = /^#([0-9a-f]{6})$/i.exec(said);
	if (hex) {
		const n = parseInt(hex[1], 16);
		return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255, 1];
	}
	const parts = /^rgba?\(([^)]+)\)$/i.exec(said)?.[1].split(',').map((v) => Number(v));
	if (parts && parts.length >= 3 && parts.every((v) => Number.isFinite(v))) {
		return [parts[0] / 255, parts[1] / 255, parts[2] / 255, parts[3] ?? 1];
	}
	return fallback;
}

class Renderer {
	constructor(canvas, gl) {
		this.canvas = canvas;
		this.gl = gl;
		this.lost = false;
		this.waiting = new Set();
		canvas.addEventListener('webglcontextlost', (ev) => {
			// Taken, or the browser never gives the context back.
			ev.preventDefault();
			this.lost = true;
		});
		canvas.addEventListener('webglcontextrestored', () => {
			this.lost = false;
			this.start();
			for (const again of [...this.waiting]) again();
		});
		this.start();
	}

	/** Everything the card holds for us, made: again after a context is given back. */
	start() {
		const { gl } = this;
		this.held = new WeakMap();
		this.cuts = new WeakMap();
		this.face = this.program(FACE_VS, FACE_FS, ['aPosition', 'aNormal', 'aShape'],
			['uMatrix', 'uLooks', 'uShown', 'uStep', 'uPass', 'uPlane', 'uSlack', 'uCut', 'uIds', 'uLight', 'uShade']);
		this.line = this.program(LINE_VS, LINE_FS, ['aCorner', 'aFrom', 'aTo', 'aShape'],
			['uMatrix', 'uSize', 'uWidth', 'uStep', 'uLooks', 'uShown', 'uMarked', 'uPlane', 'uSlack', 'uCut', 'uColour']);
		// A level's worth of depth, for the surface a picture is drawn on and for the one shapes are read off.
		this.step = (2 * LEVEL_STEPS) / 2 ** Math.max(16, gl.getParameter(gl.DEPTH_BITS) || 16);
		this.stepIds = (2 * LEVEL_STEPS) / 2 ** 24;
		this.corners = gl.createBuffer();
		gl.bindBuffer(gl.ARRAY_BUFFER, this.corners);
		gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, -1, 0, 1, 1, -1, 1, 1]), gl.STATIC_DRAW);
		this.looks = gl.createTexture();
		gl.bindTexture(gl.TEXTURE_2D, this.looks);
		for (const [key, value] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST],
			[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, key, value);
		this.looksRows = 0;
		this.looksData = null;
		// Which shapes are drawn, a byte a shape, on a texture unit of its own.
		this.shown = gl.createTexture();
		gl.activeTexture(gl.TEXTURE2);
		gl.bindTexture(gl.TEXTURE_2D, this.shown);
		for (const [key, value] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST],
			[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, key, value);
		gl.activeTexture(gl.TEXTURE0);
		this.shownRows = 0;
		this.shownData = null;
		this.target = null;
		gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
		gl.pixelStorei(gl.PACK_ALIGNMENT, 1);
	}

	program(vs, fs, attributes, uniforms) {
		const { gl } = this;
		const made = gl.createProgram();
		for (const [kind, text] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
			const shader = gl.createShader(kind);
			gl.shaderSource(shader, text);
			gl.compileShader(shader);
			if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS) && !gl.isContextLost()) {
				throw new Error(`a shader of the 3D picture did not compile: ${gl.getShaderInfoLog(shader)}`);
			}
			gl.attachShader(made, shader);
		}
		// Each attribute at the place of its name in the list, for every program alike.
		attributes.forEach((name, i) => gl.bindAttribLocation(made, i, name));
		gl.linkProgram(made);
		if (!gl.getProgramParameter(made, gl.LINK_STATUS) && !gl.isContextLost()) {
			throw new Error(`the 3D picture's program did not link: ${gl.getProgramInfoLog(made)}`);
		}
		const at = {};
		for (const name of uniforms) at[name] = gl.getUniformLocation(made, name);
		return { made, at };
	}

	buffer(kind, data) {
		const { gl } = this;
		const b = gl.createBuffer();
		gl.bindBuffer(kind, b);
		gl.bufferData(kind, data, gl.STATIC_DRAW);
		return b;
	}

	/** The edge lines of a mesh or of a cut, on the card: a strip of four corners a line. */
	lines(from, to, shapes) {
		const { gl } = this;
		const vao = gl.createVertexArray();
		gl.bindVertexArray(vao);
		gl.bindBuffer(gl.ARRAY_BUFFER, this.corners);
		gl.enableVertexAttribArray(0);
		gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
		const buffers = [];
		const perLine = (place, data, size, type) => {
			buffers.push(this.buffer(gl.ARRAY_BUFFER, data));
			gl.enableVertexAttribArray(place);
			gl.vertexAttribPointer(place, size, type, false, 0, 0);
			gl.vertexAttribDivisor(place, 1);
		};
		perLine(1, from, 3, gl.FLOAT);
		perLine(2, to, 3, gl.FLOAT);
		perLine(3, shapes, 1, gl.UNSIGNED_SHORT);
		gl.bindVertexArray(null);
		return { vao, buffers, count: shapes.length };
	}

	/** A mesh on the card: made once, and kept for as long as the mesh is. */
	hold(mesh) {
		let h = this.held.get(mesh);
		if (h) return h;
		const { gl } = this;
		const vao = gl.createVertexArray();
		gl.bindVertexArray(vao);
		const buffers = [this.buffer(gl.ARRAY_BUFFER, mesh.pos)];
		gl.enableVertexAttribArray(0);
		gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
		buffers.push(this.buffer(gl.ARRAY_BUFFER, mesh.nor));
		gl.enableVertexAttribArray(1);
		gl.vertexAttribPointer(1, 3, gl.BYTE, true, 4, 0);
		buffers.push(this.buffer(gl.ARRAY_BUFFER, mesh.ids));
		gl.enableVertexAttribArray(2);
		gl.vertexAttribPointer(2, 1, gl.UNSIGNED_SHORT, false, 0, 0);
		buffers.push(this.buffer(gl.ELEMENT_ARRAY_BUFFER, mesh.index));
		gl.bindVertexArray(null);
		h = { vao, buffers, count: mesh.index.length, lines: this.lines(mesh.segA, mesh.segB, mesh.segIds) };
		this.held.set(mesh, h);
		return h;
	}

	/** The faces a plane cuts of a mesh, on the card: the last plane asked for is kept. */
	holdCut(mesh, plane) {
		const { gl } = this;
		let h = this.cuts.get(mesh);
		if (h && h.axis === plane.axis && h.at === plane.at) return h;
		if (h) this.drop(h);
		const cut = cutMesh(mesh, plane.axis, plane.at);
		const vao = gl.createVertexArray();
		gl.bindVertexArray(vao);
		const buffers = [this.buffer(gl.ARRAY_BUFFER, cut.pos)];
		gl.enableVertexAttribArray(0);
		gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
		// No direction a corner: a cut face looks one way, said once for all of it.
		buffers.push(this.buffer(gl.ARRAY_BUFFER, cut.ids));
		gl.enableVertexAttribArray(2);
		gl.vertexAttribPointer(2, 1, gl.UNSIGNED_SHORT, false, 0, 0);
		gl.bindVertexArray(null);
		h = {
			axis: plane.axis, at: plane.at, vao, buffers, count: cut.ids.length,
			lines: this.lines(cut.segA, cut.segB, cut.segIds),
		};
		this.cuts.set(mesh, h);
		return h;
	}

	drop(h) {
		const { gl } = this;
		for (const b of [...h.buffers, ...(h.lines?.buffers ?? [])]) gl.deleteBuffer(b);
		gl.deleteVertexArray(h.vao);
		if (h.lines) gl.deleteVertexArray(h.lines.vao);
	}

	/** Lets go of what the card holds of a mesh that is no longer drawn. */
	forget(mesh) {
		if (this.lost || !mesh) return;
		for (const map of [this.held, this.cuts]) {
			const h = map.get(mesh);
			if (h) { this.drop(h); map.delete(mesh); }
		}
	}

	/** The colours of the shapes, written to their texture. */
	setLooks(looks, count) {
		const { gl } = this;
		const rows = Math.max(1, Math.ceil(count / LOOKS_WIDE));
		gl.activeTexture(gl.TEXTURE0);
		gl.bindTexture(gl.TEXTURE_2D, this.looks);
		if (rows !== this.looksRows) {
			this.looksRows = rows;
			this.looksData = new Uint8Array(rows * LOOKS_WIDE * 4);
			gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, LOOKS_WIDE, rows, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
		}
		this.looksData.set(looks.subarray(0, Math.min(looks.length, count * 4)));
		gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, LOOKS_WIDE, rows, gl.RGBA, gl.UNSIGNED_BYTE, this.looksData);
	}

	/**
	 * Which shapes are drawn, written to their texture: a byte a shape, nought
	 * for one left out of the picture; every one drawn where none is said.
	 */
	setShown(shown, count) {
		const { gl } = this;
		const rows = Math.max(1, Math.ceil(count / LOOKS_WIDE));
		gl.activeTexture(gl.TEXTURE2);
		gl.bindTexture(gl.TEXTURE_2D, this.shown);
		if (rows !== this.shownRows) {
			this.shownRows = rows;
			this.shownData = new Uint8Array(rows * LOOKS_WIDE);
			gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, LOOKS_WIDE, rows, 0, gl.RED, gl.UNSIGNED_BYTE, null);
		}
		this.shownData.fill(255);
		if (shown) this.shownData.set(shown.subarray(0, Math.min(shown.length, count)));
		gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, LOOKS_WIDE, rows, gl.RED, gl.UNSIGNED_BYTE, this.shownData);
		gl.activeTexture(gl.TEXTURE0);
	}

	/** The plane of a cut as the card is told it, in metres from the mesh's origin. */
	planeOf(mesh, plane) {
		if (!plane) return null;
		const n = [0, 0, 0];
		n[plane.axis] = plane.away;
		return { n, w: plane.away * (plane.at - mesh.origin[plane.axis]) };
	}

	/**
	 * The solids and the faces of a cut, drawn: in their colours, or each in
	 * the colour that is its shape's number. Every shape drawn, or the solid
	 * ones alone where some are seen through (`pass` 1), which are drawn after
	 * (`throughs`).
	 */
	solids(pic, ids, pass = 0) {
		const { gl, face } = this;
		const { mesh, camera } = pic;
		const h = this.hold(mesh);
		const plane = this.planeOf(mesh, pic.plane);
		gl.useProgram(face.made);
		gl.uniformMatrix4fv(face.at.uMatrix, false, camera.matrix);
		gl.uniform1i(face.at.uLooks, 0);
		gl.uniform1i(face.at.uShown, 2);
		gl.uniform1i(face.at.uIds, ids ? 1 : 0);
		gl.uniform3fv(face.at.uLight, camera.light);
		gl.uniform2f(face.at.uShade, LIGHT_LEAST, LIGHT_FULL);
		gl.uniform1i(face.at.uCut, plane ? 1 : 0);
		if (plane) gl.uniform4f(face.at.uPlane, plane.n[0], plane.n[1], plane.n[2], plane.w);
		gl.uniform1f(face.at.uSlack, mesh.radius * CUT_SLACK);
		gl.uniform1f(face.at.uStep, ids ? this.stepIds : this.step);
		gl.uniform1i(face.at.uPass, pass);
		gl.enable(gl.DEPTH_TEST);
		gl.depthFunc(gl.LEQUAL);
		gl.depthMask(true);
		gl.enable(gl.CULL_FACE);
		gl.cullFace(gl.BACK);
		gl.disable(gl.BLEND);
		// The faces a hair back, so that an edge drawn along one is not buried
		// in it; and those of a level deeper a little less far back.
		gl.enable(gl.POLYGON_OFFSET_FILL);
		gl.bindVertexArray(h.vao);
		for (const span of mesh.runs) {
			gl.polygonOffset(1 - LEVEL_SLOPE * span.level, 1);
			gl.drawElements(gl.TRIANGLES, span.count, gl.UNSIGNED_INT, span.first * 4);
		}
		gl.polygonOffset(1, 1);
		let cut = null;
		// A cut's faces are seen from the side that was taken away, and from
		// there nothing that is left is in front of them: drawn over
		// everything, the larger first and the smaller over it.
		const { toward } = camera.basis;
		if (plane && plane.n[0] * toward[0] + plane.n[1] * toward[1] + plane.n[2] * toward[2] > 1e-6) {
			cut = this.holdCut(mesh, pic.plane);
			if (cut.count) {
				gl.uniform1i(face.at.uCut, 0);
				gl.disable(gl.CULL_FACE);
				gl.depthFunc(gl.ALWAYS);
				gl.bindVertexArray(cut.vao);
				gl.vertexAttrib3f(1, plane.n[0], plane.n[1], plane.n[2]);
				gl.drawArrays(gl.TRIANGLES, 0, cut.count);
				gl.depthFunc(gl.LEQUAL);
			}
		}
		gl.disable(gl.POLYGON_OFFSET_FILL);
		gl.bindVertexArray(null);
		return { h, cut, plane };
	}

	/**
	 * The shapes seen through, over the solid ones: each on its own, the
	 * farthest first -- by the middle of its box along the way the picture is
	 * seen from -- its far side and then its near one, blended, leaving the
	 * depth the solids set; or, where shapes are read off, each in the colour
	 * that is its number where no solid one was drawn (the stencil `idsOf`
	 * sets), the nearest of them there. And the faces a cut makes of them,
	 * over everything, as the solids' are.
	 *
	 * @param {number[]} list  the shapes seen through, by their place in the scene
	 */
	throughs(pic, ids, plane, list) {
		const { gl, face } = this;
		const { mesh, camera } = pic;
		const h = this.hold(mesh);
		const { toward } = camera.basis;
		const b = mesh.bounds;
		const depth = (k) => ((b[k * 6] + b[k * 6 + 3]) * toward[0] + (b[k * 6 + 1] + b[k * 6 + 4]) * toward[1]
			+ (b[k * 6 + 2] + b[k * 6 + 5]) * toward[2]) / 2;
		const order = list.filter((k) => mesh.spans[k * 2 + 1] > 0).sort((p, q) => depth(p) - depth(q));
		gl.useProgram(face.made);
		gl.uniform1i(face.at.uPass, 2);
		gl.uniform1i(face.at.uCut, plane ? 1 : 0);
		gl.enable(gl.DEPTH_TEST);
		gl.depthFunc(gl.LEQUAL);
		if (ids) {
			gl.disable(gl.BLEND);
			gl.depthMask(true);
		} else {
			gl.enable(gl.BLEND);
			gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
			gl.depthMask(false);
		}
		gl.enable(gl.CULL_FACE);
		gl.enable(gl.POLYGON_OFFSET_FILL);
		gl.bindVertexArray(h.vao);
		for (const k of order) {
			gl.polygonOffset(1 - LEVEL_SLOPE * Math.min(mesh.levels[k], LEVEL_RUNS - 1), 1);
			const first = mesh.spans[k * 2] * 4;
			const count = mesh.spans[k * 2 + 1];
			// Its far side first, which its near one is then laid over; read off, the near side alone.
			if (!ids) {
				gl.cullFace(gl.FRONT);
				gl.drawElements(gl.TRIANGLES, count, gl.UNSIGNED_INT, first);
			}
			gl.cullFace(gl.BACK);
			gl.drawElements(gl.TRIANGLES, count, gl.UNSIGNED_INT, first);
		}
		gl.polygonOffset(1, 1);
		const { toward: t } = camera.basis;
		if (plane && plane.n[0] * t[0] + plane.n[1] * t[1] + plane.n[2] * t[2] > 1e-6) {
			const cut = this.holdCut(mesh, pic.plane);
			if (cut.count) {
				gl.uniform1i(face.at.uCut, 0);
				gl.disable(gl.CULL_FACE);
				gl.depthFunc(gl.ALWAYS);
				gl.bindVertexArray(cut.vao);
				gl.vertexAttrib3f(1, plane.n[0], plane.n[1], plane.n[2]);
				gl.drawArrays(gl.TRIANGLES, 0, cut.count);
				gl.depthFunc(gl.LEQUAL);
			}
		}
		gl.disable(gl.POLYGON_OFFSET_FILL);
		gl.cullFace(gl.BACK);
		gl.depthMask(true);
		gl.disable(gl.BLEND);
		gl.bindVertexArray(null);
	}

	/** One pass of edge lines. */
	edges(lines, pic, { colour, width, plane, marked, W, H }) {
		if (!lines?.count) return;
		const { gl, line } = this;
		gl.useProgram(line.made);
		gl.uniformMatrix4fv(line.at.uMatrix, false, pic.camera.matrix);
		gl.uniform2f(line.at.uSize, W, H);
		gl.uniform1f(line.at.uWidth, width);
		gl.uniform1i(line.at.uLooks, 0);
		gl.uniform1i(line.at.uShown, 2);
		gl.uniform1i(line.at.uMarked, marked ? 1 : 0);
		gl.uniform1i(line.at.uCut, plane ? 1 : 0);
		if (plane) gl.uniform4f(line.at.uPlane, plane.n[0], plane.n[1], plane.n[2], plane.w);
		gl.uniform1f(line.at.uSlack, pic.mesh.radius * CUT_SLACK);
		gl.uniform1f(line.at.uStep, this.step);
		gl.uniform4f(line.at.uColour, colour[0], colour[1], colour[2], colour[3]);
		gl.bindVertexArray(lines.vao);
		gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, lines.count);
		gl.bindVertexArray(null);
	}

	/**
	 * Draws a picture.
	 *
	 * @param {object} pic
	 * @param {object} pic.mesh  `sceneMesh` in ../domain/scenemesh.js
	 * @param {object} pic.camera  `cameraOf` in ../domain/scenecamera.js
	 * @param {Uint8Array} pic.looks  four bytes a shape: its colour, and its
	 *   level (`levelsOf` in ../domain/scenemesh.js) with `MARKED` added
	 *   where it is marked -- pointed at, or selected
	 * @param {Uint8Array|null} [pic.shown]  a byte a shape: nought for one left
	 *   out of the picture, 255 for one drawn solid, and between for one seen
	 *   through, how much of it is seen; every one drawn where none is said
	 * @param {object|null} pic.plane  `cutPlane` in ../domain/scenecamera.js
	 * @param {number} pic.ratio  device pixels a pixel of the picture
	 * @param {number[]} pic.surface  the ground's colour, `[r, g, b]` from 0 to 1
	 * @param {number[]} pic.line  the edges' colour, `[r, g, b, a]`
	 * @param {number[]} pic.select  the colour a marked shape's edges are drawn in
	 * @returns {{canvas, x, y, w, h}|null} where on the drawing surface the
	 *   picture is, in device pixels from its top left; null while the card
	 *   has taken the surface away
	 */
	draw(pic) {
		const { gl, canvas } = this;
		if (this.lost || gl.isContextLost()) return null;
		const { camera } = pic;
		const ratio = Math.min(pic.ratio ?? 1, SIZE_MOST / Math.max(camera.w, camera.h, 1));
		const W = Math.max(1, Math.round(camera.w * ratio));
		const H = Math.max(1, Math.round(camera.h * ratio));
		// The surface only grows: pictures of several sizes are drawn in its corner.
		if (canvas.width < W || canvas.height < H) {
			canvas.width = Math.max(canvas.width, W);
			canvas.height = Math.max(canvas.height, H);
		}
		gl.bindFramebuffer(gl.FRAMEBUFFER, null);
		gl.viewport(0, 0, W, H);
		gl.enable(gl.SCISSOR_TEST);
		gl.scissor(0, 0, W, H);
		gl.clearColor(pic.surface[0], pic.surface[1], pic.surface[2], 1);
		gl.clearDepth(1);
		gl.depthMask(true);
		gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
		this.setLooks(pic.looks, pic.mesh.count);
		this.setShown(pic.shown ?? null, pic.mesh.count);
		const see = seenThrough(pic.shown, pic.mesh.count);
		const { h, cut, plane } = this.solids(pic, false, see.length ? 1 : 0);
		if (see.length) this.throughs(pic, false, plane, see);
		// The edges over the faces, where they are not behind one.
		gl.enable(gl.BLEND);
		gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
		gl.depthMask(false);
		gl.disable(gl.CULL_FACE);
		const fine = { colour: pic.line, width: ratio, W, H };
		this.edges(h.lines, pic, { ...fine, plane });
		if (cut) this.edges(cut.lines, pic, { ...fine, plane: null });
		// What is marked: its edges bold where they are seen, and faintly
		// through whatever stands in front of them, so that a shape inside
		// another can be pointed at and found.
		const bold = { colour: [pic.select[0], pic.select[1], pic.select[2], 1], width: 2 * ratio, marked: true, W, H };
		const through = { ...bold, colour: [pic.select[0], pic.select[1], pic.select[2], THROUGH] };
		this.edges(h.lines, pic, { ...bold, plane });
		gl.disable(gl.DEPTH_TEST);
		// Once a pixel, however many of the edges meet or cross there: a count
		// kept beside the picture lets the first of them through and no other,
		// or a corner would show stronger than the lines that make it.
		gl.enable(gl.STENCIL_TEST);
		gl.clearStencil(0);
		gl.clear(gl.STENCIL_BUFFER_BIT);
		gl.stencilFunc(gl.EQUAL, 0, 0xff);
		gl.stencilOp(gl.KEEP, gl.KEEP, gl.INCR);
		this.edges(h.lines, pic, { ...through, plane });
		gl.disable(gl.STENCIL_TEST);
		if (cut) this.edges(cut.lines, pic, { ...bold, plane: null });
		gl.depthMask(true);
		gl.disable(gl.BLEND);
		gl.disable(gl.SCISSOR_TEST);
		return { canvas, x: 0, y: canvas.height - H, w: W, h: H };
	}

	/**
	 * Which shape is seen at each pixel of a picture.
	 *
	 * @param {object} pic  as `draw` takes it; drawn a pixel a pixel, whatever its `ratio`
	 * @returns {object|null} `seenIn`; null while the card has taken the surface away
	 */
	idsOf(pic) {
		const { gl } = this;
		if (this.lost || gl.isContextLost()) return null;
		const w = Math.max(1, Math.min(SIZE_MOST, Math.round(pic.camera.w)));
		const h = Math.max(1, Math.min(SIZE_MOST, Math.round(pic.camera.h)));
		let t = this.target;
		if (!t || t.w !== w || t.h !== h) {
			if (t) {
				gl.deleteFramebuffer(t.frame);
				gl.deleteTexture(t.colour);
				gl.deleteRenderbuffer(t.depth);
			}
			const colour = gl.createTexture();
			gl.activeTexture(gl.TEXTURE1);
			gl.bindTexture(gl.TEXTURE_2D, colour);
			gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
			gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
			gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
			gl.activeTexture(gl.TEXTURE0);
			// A stencil beside the depth: where a solid shape was drawn, which one seen through is not found over.
			const depth = gl.createRenderbuffer();
			gl.bindRenderbuffer(gl.RENDERBUFFER, depth);
			gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH24_STENCIL8, w, h);
			const frame = gl.createFramebuffer();
			gl.bindFramebuffer(gl.FRAMEBUFFER, frame);
			gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, colour, 0);
			gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_STENCIL_ATTACHMENT, gl.RENDERBUFFER, depth);
			t = { w, h, frame, colour, depth };
			this.target = t;
		}
		gl.bindFramebuffer(gl.FRAMEBUFFER, t.frame);
		gl.viewport(0, 0, w, h);
		gl.disable(gl.SCISSOR_TEST);
		gl.clearColor(0, 0, 0, 0);
		gl.clearDepth(1);
		gl.clearStencil(0);
		gl.depthMask(true);
		gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT | gl.STENCIL_BUFFER_BIT);
		this.setLooks(pic.looks, pic.mesh.count);
		this.setShown(pic.shown ?? null, pic.mesh.count);
		const see = seenThrough(pic.shown, pic.mesh.count);
		if (!see.length) this.solids(pic, true);
		else {
			// The solid shapes, marking where they are; then those seen through, where none of them is.
			gl.enable(gl.STENCIL_TEST);
			gl.stencilFunc(gl.ALWAYS, 1, 0xff);
			gl.stencilOp(gl.KEEP, gl.KEEP, gl.REPLACE);
			const { plane } = this.solids(pic, true, 1);
			gl.stencilFunc(gl.EQUAL, 0, 0xff);
			gl.stencilOp(gl.KEEP, gl.KEEP, gl.KEEP);
			this.throughs(pic, true, plane, see);
			gl.disable(gl.STENCIL_TEST);
		}
		const data = new Uint8Array(w * h * 4);
		gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, data);
		gl.bindFramebuffer(gl.FRAMEBUFFER, null);
		return seenIn(data, w, h);
	}
}

/** The shapes seen through, by their place in the scene: those whose byte (`setShown`) is neither nought nor 255. */
export function seenThrough(shown, count) {
	const out = [];
	if (!shown) return out;
	const n = Math.min(shown.length, count);
	for (let k = 0; k < n; k++) if (shown[k] > 0 && shown[k] < 255) out.push(k);
	return out;
}

/**
 * What a drawing of the scene with every shape in the colour that is its
 * number says, read back off the card: which shape is seen where.
 *
 * A shape's number is written one more than its place in the scene's list,
 * its low byte in the red and its high byte in the green, so that nothing
 * drawn -- all noughts -- is no shape.
 *
 * @param {Uint8Array} data  four bytes a pixel, a row after a row from the
 *   foot of the picture up, as the card hands them back
 * @param {number} w  the picture's size, in pixels
 * @param {number} h
 * @returns {{w: number, h: number, at: (x: number, y: number) => number, regions: (count: number) => Float64Array}}
 *   `at` gives the place in the scene's list of the shape at a point of the
 *   picture, counted from its top left, or -1; `regions` what of the picture
 *   each of `count` shapes is seen in, seven numbers a shape: its left, top,
 *   right and bottom pixel, the sums of its pixels' places across and down,
 *   and how many they are -- none, of a shape that is hidden
 */
export function seenIn(data, w, h) {
	return {
		w,
		h,
		at: (x, y) => {
			const px = Math.floor(x);
			const py = Math.floor(y);
			if (!(px >= 0 && py >= 0 && px < w && py < h)) return -1;
			// The card's rows run from the foot of the picture up.
			const i = ((h - 1 - py) * w + px) * 4;
			return data[i] + data[i + 1] * 256 - 1;
		},
		regions: (count) => {
			const out = new Float64Array(Math.max(0, count) * 7);
			for (let k = 0; k < count; k++) {
				out[k * 7] = Infinity;
				out[k * 7 + 1] = Infinity;
				out[k * 7 + 2] = -Infinity;
				out[k * 7 + 3] = -Infinity;
			}
			for (let row = 0; row < h; row++) {
				const py = h - 1 - row;
				let i = row * w * 4;
				for (let px = 0; px < w; px++, i += 4) {
					const k = data[i] + data[i + 1] * 256 - 1;
					if (k < 0 || k >= count) continue;
					const o = k * 7;
					if (px < out[o]) out[o] = px;
					if (py < out[o + 1]) out[o + 1] = py;
					if (px > out[o + 2]) out[o + 2] = px;
					if (py > out[o + 3]) out[o + 3] = py;
					out[o + 4] += px;
					out[o + 5] += py;
					out[o + 6] += 1;
				}
			}
			return out;
		},
	};
}

let shared;

/**
 * The page's renderer, made when the first picture asks for it; null where
 * the browser offers no WebGL 2, which a view says in the picture's place.
 */
export function renderer() {
	if (shared !== undefined) return shared;
	shared = null;
	if (typeof document === 'undefined') return shared;
	try {
		const canvas = document.createElement('canvas');
		const gl = canvas.getContext('webgl2', {
			alpha: false, antialias: true, depth: true, stencil: true, preserveDrawingBuffer: true,
		});
		if (gl) shared = new Renderer(canvas, gl);
	} catch (err) {
		// A browser that has the card on a list of those it will not use says so by throwing.
		console.warn('The 3D picture cannot be drawn here.', err);
		shared = null;
	}
	return shared;
}
