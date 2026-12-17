/**
 * The runtime side of a FARFCOMP block: one `FarfPath` per block, holding the
 * transport matrix over its own cells and applying it to the state vector.
 *
 * WHY A RUNTIME OBJECT rather than generated code, which is how every other
 * block in this tool works. A path of 20 fracture cells by 20 matrix layers
 * has 420 cells per nuclide and about 1,250 non-zero rates; a model with ten
 * nuclides would emit 12,500 lines for one block, and the same again for the
 * Jacobian's pattern and its tangent. The structure is identical for every
 * nuclide and every index of the block, so it is built once as index arrays
 * and walked in a flat loop instead. See ../domain/farfield.js for the
 * arithmetic itself.
 *
 * The state is laid out nuclide-innermost --
 *
 *     base + other*(cells*nuclides) + cell*nuclides + m
 *
 * -- so the decay chain, which couples nuclides within one cell and nothing
 * else, is a stride-1 walk, and the transport, which couples cells within one
 * nuclide, strides by the nuclide count.
 */

import {
	cellStructure, cellValues, coefficients, coefficientsTangent,
	releaseCells, releaseWeights, FARF_EQUATION_KEYS,
	effectiveStructure, matchedGrid, layerDepths, wettedSurface, rockSettingProblem, FarfError, coarseLayersWarning,
} from '../domain/farfield.js';

/**
 * The name of one combination of a path's other dimensions, for holding its
 * layers from outside (`pinLayers`): the index names, joined by NUL, which no
 * name contains -- '' for a path with no other dimensions. By name rather
 * than by position, so that a part of a split run, which holds fewer of some
 * list, still finds the whole model's combination.
 */
export function layerKey(space, dims, o) {
	return dims.length ? space.tupleAt(dims, o).join('\u0000') : '';
}

export class FarfPath {
	/**
	 * @param {object} spec
	 * @param {{n_f:number,n_m:number,o_b:number,n_b:number}} spec.structure
	 *   the cells as the grid has them (see `effectiveStructure`)
	 * @param {number} spec.base first state index of the block
	 * @param {number} spec.nnuc how many nuclides the block is indexed over
	 * @param {number} spec.otherWidth combinations of its other dimensions
	 * @param {Int32Array} spec.dimOff for each (other, nuclide), the offset
	 *   within the block's own dimensions -- which is what every algebraic
	 *   slot of the block is addressed by
	 * @param {Int32Array} spec.singleOff for each combination of the other
	 *   dimensions, the offset among *those* -- where a setting that is one
	 *   value per path rather than one per nuclide is read
	 * @param {object} spec.settingBase algebraic base per setting key
	 * @param {string[]} [spec.keys] the settings the path is worked out from,
	 *   in slot order: every equation but the ways of giving the wetted
	 *   surface it does not use
	 * @param {string[]} spec.single which settings hold one value for the whole
	 *   path rather than one per nuclide -- read at their own slot, not at the
	 *   nuclide's
	 * @param {string} [spec.grid] 'matched' or 'reference': how the matrix
	 *   layers are laid out
	 * @param {string} [spec.surface] how the wetted surface is given
	 * @param {number} spec.releaseBase algebraic base of the block's own value
	 * @param {string} [spec.blockName] the block's qualified name, for what
	 *   the run says about it
	 */
	constructor(spec) {
		Object.assign(this, spec);
		this.structure = effectiveStructure(spec.structure);
		this.isSingle = new Set(spec.single ?? []);
		const g = this.structure;
		this.ncells = (g.n_f + g.n_b) * (g.n_m + 1);
		const { rows, cols, nnz } = cellStructure(g);
		this.rows = rows;
		this.cols = cols;
		this.nnz = nnz;
		this.relCells = Int32Array.from(releaseCells(g));
		this.nrel = this.relCells.length;
		this.grid = spec.grid === 'matched' ? 'matched' : 'reference';
		this.surface = spec.surface ?? 'f';
		this.blockName = spec.blockName ?? null;

		const slots = this.otherWidth * this.nnuc;
		this.slots = slots;
		this.vals = new Float64Array(slots * nnz);
		this.relW = new Float64Array(slots * this.nrel);
		// The settings as they were when the rates were last worked out. A
		// path whose parameters are constants -- which is the ordinary case --
		// then costs one root-find for the whole run rather than one per
		// derivative call.
		this.keys = spec.keys ?? FARF_EQUATION_KEYS;
		this.seen = new Float64Array(slots * this.keys.length).fill(NaN);
		// One slot's settings, read out before they are committed to `seen`.
		this.probe = new Float64Array(this.keys.length);
		this.dvals = null;
		this.drelW = null;
		this.setting = {};
		this.dsetting = {};
		// Each nuclide's decay constant, for the matched layers: a nuclide
		// that decays fast has a thin profile to resolve. Zero until the
		// builder hands the decay table over, and zero for a path that does
		// not decay.
		this.lam = new Float64Array(this.nnuc);
		// The matched layers of each combination of the other dimensions, and
		// whether they have been laid out for this run.
		this.layers = new Array(this.otherWidth).fill(null);
		this.laidOut = new Uint8Array(this.otherWidth);
		// The path's entries filed by the colour of their column, for each
		// Jacobian made a colour at a time (`seedFor`), and the colour such a
		// Jacobian is on while it is being made: see `jvp`.
		this.seedLists = new WeakMap();
		this.seedGroups = null;
		this.seedGroup = -1;
		// Where each slot's settings are read, slot by slot in `keys` order:
		// worked out by `_at` once, here, since nothing it reads moves after the
		// build. `refresh` reads every setting of every slot at every call to
		// see whether one moved, and looked up by name each time, that was
		// about a tenth of the paths' share of an assessment's solve. A setting
		// with no slot reads nothing, as it did.
		const nk = this.keys.length;
		this.setAt = new Int32Array(slots * nk);
		for (let o = 0; o < this.otherWidth; o++) {
			for (let m = 0; m < this.nnuc; m++) {
				const slot = o * this.nnuc + m;
				for (let k = 0; k < nk; k++) {
					const at = this._at(this.keys[k], o, this.dimOff[slot]);
					this.setAt[slot * nk + k] = Number.isInteger(at) ? at : -1;
				}
			}
		}
		// The transport's values by entry, each entry's nuclides side by side,
		// and each entry's row and column as offsets into a combination's cells:
		// what `apply` walks. `vals` stays by nuclide, as `cellValues` writes it
		// and the Jacobian's passes read it, and this follows it (`_byEntry`).
		this.valsT = new Float64Array(slots * nnz);
		this.rowOff = Int32Array.from(rows, (r) => r * this.nnuc);
		this.colOff = Int32Array.from(cols, (c) => c * this.nnuc);
	}

	/**
	 * Files the path's entries by the colour of their column, for a Jacobian
	 * made a colour at a time (`evaluate` in ./jacobian.js), which tells `jvp`
	 * which of its `groups` it is on. A pass seeds the columns of one colour, and
	 * an entry whose column is not among them adds nothing but a zero: visiting
	 * only the seeded columns' entries, a Jacobian takes one pass over the path
	 * where it took one per colour -- 65 on an assessment's uranium chain, whose
	 * far field is four fifths of its states.
	 *
	 * @param {number[][]} groups  the Jacobian's colours, each its columns
	 * @param {Int32Array} colourOf  each state's colour, -1 for none
	 */
	seedFor(groups, colourOf) {
		const { nnuc, otherWidth, ncells, nnz, rows, cols, base } = this;
		const ngroups = groups.length;
		const colour = new Int32Array(otherWidth * nnuc * nnz);
		const start = new Int32Array(ngroups + 1);
		let i = 0;
		for (let o = 0; o < otherWidth; o++) {
			const obase = base + o * ncells * nnuc;
			for (let m = 0; m < nnuc; m++) {
				for (let e = 0; e < nnz; e++, i++) {
					const g = colourOf[obase + cols[e] * nnuc + m];
					colour[i] = g;
					if (g >= 0) start[g + 1]++;
				}
			}
		}
		for (let g = 0; g < ngroups; g++) start[g + 1] += start[g];
		// Each colour's entries in the order the whole pass takes them.
		const at = start.slice(0, ngroups);
		const val = new Int32Array(start[ngroups]);
		const row = new Int32Array(start[ngroups]);
		const col = new Int32Array(start[ngroups]);
		i = 0;
		for (let o = 0; o < otherWidth; o++) {
			const obase = base + o * ncells * nnuc;
			for (let m = 0; m < nnuc; m++) {
				const vb = (o * nnuc + m) * nnz;
				for (let e = 0; e < nnz; e++, i++) {
					const g = colour[i];
					if (g < 0) continue;
					const k = at[g]++;
					val[k] = vb + e;
					row[k] = obase + rows[e] * nnuc + m;
					col[k] = obase + cols[e] * nnuc + m;
				}
			}
		}
		this.seedLists.set(groups, { colourOf, start, val, row, col, decayFor: null, decay: null });
	}

	/**
	 * Lets the entries filed for `groups` go, once the Jacobian is made by
	 * other colours: its busiest rows by passes of their own (`rowsApart` in
	 * ./jacobian.js).
	 */
	unseed(groups) {
		this.seedLists.delete(groups);
	}

	/**
	 * The decay and ingrowth terms filed by colour as `seedFor` files the
	 * transport entries, for the decay table `D`: each term's row, its column
	 * and which coefficient it takes, -(m + 1) for nuclide m's decay constant,
	 * else the place of its ingrowth coefficient. Filed at the first ask.
	 */
	decaySeeds(list, D) {
		if (list.decayFor === D) return list.decay;
		const { nnuc, otherWidth, ncells, base } = this;
		const { colourOf } = list;
		const ngroups = list.start.length - 1;
		const each = (take) => {
			for (let o = 0; o < otherWidth; o++) {
				const obase = base + o * ncells * nnuc;
				for (let cell = 0; cell < ncells; cell++) {
					const si = obase + cell * nnuc;
					for (let m = 0; m < nnuc; m++) {
						take(si + m, si + m, -(m + 1));
						const o0 = D.ioff[m];
						for (let q = 0; q < D.icnt[m]; q++) take(si + m, si + D.ipar[o0 + q], o0 + q);
					}
				}
			}
		};
		const start = new Int32Array(ngroups + 1);
		each((r, c) => { const g = colourOf[c]; if (g >= 0) start[g + 1]++; });
		for (let g = 0; g < ngroups; g++) start[g + 1] += start[g];
		const at = start.slice(0, ngroups);
		const row = new Int32Array(start[ngroups]);
		const col = new Int32Array(start[ngroups]);
		const term = new Int32Array(start[ngroups]);
		each((r, c, t) => {
			const g = colourOf[c];
			if (g < 0) return;
			const k = at[g]++;
			row[k] = r;
			col[k] = c;
			term[k] = t;
		});
		list.decay = { start, row, col, term };
		list.decayFor = D;
		return list.decay;
	}

	/** The decay constants the path's nuclides decay with, or null for none. */
	setDecay(lam) {
		this.lam.fill(0);
		if (lam) for (let m = 0; m < this.nnuc; m++) this.lam[m] = lam[m] ?? 0;
		this.restart();
	}

	/**
	 * Starts a run: the matched layers are laid out again, from the settings
	 * as they are at its first instant, and held for the whole of it.
	 *
	 * Held, because the layers are where the matrix's inventory is: a layout
	 * that moved with a travel time following a table would carry what one
	 * layer holds into another layer's geometry, which is no physics at all.
	 * Laid out again, because a realisation that draws another diffusivity is
	 * another path. The reference layers are not held -- they follow their
	 * settings, as they always did.
	 */
	restart() {
		this.laidOut.fill(0);
		this.seen.fill(NaN);
		// Layers held from outside are this run's layers before it starts:
		// laid out already, so the first refresh works the rates out over
		// them rather than laying out its own. See `pinLayers`.
		if (!this.pins) return;
		const nm = this.structure.n_m;
		for (let o = 0; o < this.otherWidth; o++) {
			const g = this.pins[o];
			if (!g || g.d?.length !== nm || g.h?.length !== nm) continue;
			this.layers[o] = { kind: 'matched', d: Float64Array.from(g.d), h: Float64Array.from(g.h), q: g.q };
			this.laidOut[o] = 1;
		}
	}

	/**
	 * Holds a combination's matched layers at those given, whatever its own
	 * nuclides would lay out -- one `{d, h, q}` per combination of the other
	 * dimensions, or null for one left to lay out its own -- or, given null,
	 * lets every combination lay out its own again.
	 *
	 * For a part of a split run, which holds only some of the path's nuclides:
	 * left to itself it would size the first layer by those alone, and solve
	 * another path than the whole model's. Given the whole model's layers
	 * (`wholeLayers` in ./split.js), it solves the same one.
	 */
	pinLayers(pins) {
		this.pins = this.grid === 'matched' && pins ? pins : null;
		this.restart();
	}

	/**
	 * Where one setting of one slot lives among the algebraic values.
	 *
	 * A setting that is not per nuclide is still per everything else the
	 * block is indexed by: read at this combination among those, not at the
	 * first slot of the block. With no other dimensions the two are the same
	 * slot, which is why this read zero for as long as a path could only be
	 * the nuclides -- and why, once a path could be more, the five places
	 * that each worked the address out for themselves did not all agree:
	 * `refresh` kept reading a single-valued setting at offset 0, so a second
	 * path's own travel time changing was not a change it could see, and its
	 * rates stayed as they were. One computation now, so there is one thing
	 * to be right -- made for every slot and setting when the path is made
	 * (`setAt`), which is what the calls of a run read.
	 *
	 * @param {string} key the setting
	 * @param {number} o which combination of the other dimensions
	 * @param {number} off `dimOff` of the (combination, nuclide) slot
	 */
	_at(key, o, off) {
		const one = this.singleOff ? this.singleOff[o] : 0;
		return this.settingBase[key] + (this.isSingle.has(key) ? one : off);
	}

	/** The settings for one slot, read out of the algebraic values. */
	_read(X, o, m, into) {
		const off = this.dimOff[o * this.nnuc + m];
		for (const key of this.keys) into[key] = X[this._at(key, o, off)];
		into.nf = this.structure.n_f;
		into.nm = this.structure.n_m;
		into.surface = this.surface;
		into.grid = this.grid;
		into.lam = this.lam[m];
		// An empty first-layer thickness is written as a zero by the equation
		// machinery -- there is no way to write "nothing" in an equation -- and
		// zero is the same request: work it out.
		if (!(into.pen_dep_0 > 0)) into.pen_dep_0 = null;
		return into;
	}

	/**
	 * Lays out the matched layers of one combination, from every nuclide on
	 * it: they share the cells, since a daughter grows in cell by cell. Each
	 * nuclide's rock settings are checked first: they are in the diffusion
	 * depth the layers are sized by.
	 */
	_layOut(X, o) {
		const s = this._read(X, o, 0, {});
		const aw = wettedSurface(s);
		const nucs = new Array(this.nnuc);
		for (let m = 0; m < this.nnuc; m++) {
			const n = this._read(X, o, m, {});
			const rock = rockSettingProblem(n);
			if (rock) throw new FarfError(rock);
			nucs[m] = {
				de: n.de_m, rm: n.eps_m + n.rho_m * n.kd_m, lam: this.lam[m], rf: 1 + n.kd_f * aw,
			};
		}
		return matchedGrid({
			penDep: s.pen_dep, nm: s.nm, first: s.pen_dep_0, aw, tw: s.tw, pe: s.pe, nucs,
		});
	}

	/**
	 * The rock one combination of the path is laid out over, as a run that
	 * starts from these values has it: each matrix layer's thickness, in
	 * metres from the fracture inwards, and the flow-wetted surface per volume
	 * of water, whose inverse is the water's own depth in front of the first
	 * layer. For a picture of the path, which is drawn to them. Nothing of the
	 * path is changed: the layers a run holds are laid out when it starts.
	 *
	 * @returns {{d: Float64Array, aw: number}}
	 */
	geometryAt(X, o) {
		const s = this._read(X, o, 0, {});
		const aw = wettedSurface(s);
		const d = this.grid === 'matched'
			? this._layOut(X, o).d
			: layerDepths(s.pen_dep, s.nm, aw, s.pen_dep_0);
		return { d: Float64Array.from(d), aw };
	}

	/** Recomputes the rates for every slot whose settings have moved. */
	refresh(X) {
		const {
			keys, nnuc, otherWidth, setAt, seen,
		} = this;
		const nk = keys.length;
		const s = this.setting;
		const probe = this.probe;
		const matched = this.grid === 'matched';
		for (let o = 0; o < otherWidth; o++) {
			// A combination laid out afresh has every rate worked out again
			// over its new layers, whether or not a setting moved.
			const fresh = matched && !this.laidOut[o];
			if (fresh) this.layers[o] = this._layOut(X, o);
			try {
				for (let m = 0; m < nnuc; m++) {
					const slot = o * nnuc + m;
					let changed = fresh;
					for (let k = 0; k < nk; k++) {
						probe[k] = X[setAt[slot * nk + k]];
						if (seen[slot * nk + k] !== probe[k]) changed = true;
					}
					if (!changed) continue;
					this._read(X, o, m, s);
					const c = coefficients(s, matched ? this.layers[o] : null);
					cellValues(this.structure, c, this.vals.subarray(slot * this.nnz, (slot + 1) * this.nnz));
					this._byEntry(o, m);
					releaseWeights(this.structure, c, this.relW.subarray(slot * this.nrel, (slot + 1) * this.nrel));
					// Marked seen only now. Recording the settings before working
					// them out meant that a slot whose settings cannot mean
					// anything -- F/TW zero, a Peclet number of zero -- raised its
					// refusal exactly once: whoever called first got the error,
					// and every call after it found the slot up to date and went
					// on using whatever was left in `vals`, which is zeros. A
					// caller that swallows the first failure would then get a
					// silent answer to a question the model cannot answer.
					for (let k = 0; k < nk; k++) seen[slot * nk + k] = probe[k];
				}
			} catch (e) {
				// Layers laid out from settings that cannot be used are not a
				// layout to hold for the run.
				if (fresh) this.laidOut[o] = 0;
				throw e;
			}
			if (fresh) this.laidOut[o] = 1;
		}
	}

	/** Slot (o, m)'s values, as `refresh` has just worked them out, into `valsT`. */
	_byEntry(o, m) {
		const { nnuc, nnz, vals, valsT } = this;
		const from = (o * nnuc + m) * nnz;
		const to = o * nnz * nnuc + m;
		for (let e = 0; e < nnz; e++) valsT[to + e * nnuc] = vals[from + e];
	}

	/**
	 * What the run has to say about this path's layers: matched layers that
	 * grow by more than `COARSE_GROWTH` from one to the next, `{block,
	 * message}`, one per combination of the other dimensions that has them.
	 * Read off the layers this run laid out, so it is the run's own account.
	 */
	layerWarnings() {
		if (this.grid !== 'matched') return [];
		const out = [];
		for (let o = 0; o < this.otherWidth; o++) {
			if (!this.laidOut[o] || !this.layers[o]) continue;
			const where = this.otherWidth > 1 ? ` (index combination ${o + 1} of ${this.otherWidth})` : '';
			const message = coarseLayersWarning(this.layers[o], where);
			if (message) out.push({ block: this.blockName, message });
		}
		return out;
	}

	/** The release out of the path, into the block's own algebraic slot. */
	release(y, X) {
		this.refresh(X);
		const { nnuc, otherWidth, ncells, nrel, relCells, relW, base } = this;
		for (let o = 0; o < otherWidth; o++) {
			const obase = base + o * ncells * nnuc;
			for (let m = 0; m < nnuc; m++) {
				const slot = o * nnuc + m;
				let q = 0;
				for (let r = 0; r < nrel; r++) {
					q += relW[slot * nrel + r] * y[obase + relCells[r] * nnuc + m];
				}
				X[this.releaseBase + this.dimOff[slot]] = q;
			}
		}
	}

	/** Transport and decay, added into the derivative. */
	apply(y, out, X, D) {
		this.refresh(X);
		const {
			nnuc, otherWidth, ncells, nnz, valsT, rowOff, colOff, base,
		} = this;
		for (let o = 0; o < otherWidth; o++) {
			const obase = base + o * ncells * nnuc;
			// Transport: the matrix couples one nuclide's cells, by one structure
			// for every nuclide, so each entry is taken for all of them at once --
			// its place worked out once rather than once a nuclide, their values
			// side by side. A nuclide's cells meet the entries in the order they
			// did one nuclide at a time, so every sum is the one it was.
			// A path of one nuclide is one loop: a loop over its nuclides, run
			// once an entry, made it slower than taking it by nuclide had been.
			const vb = o * nnz * nnuc;
			if (nnuc === 1) {
				for (let e = 0; e < nnz; e++) out[obase + rowOff[e]] += valsT[vb + e] * y[obase + colOff[e]];
			} else {
				for (let e = 0; e < nnz; e++) {
					const r = obase + rowOff[e];
					const c = obase + colOff[e];
					const v = vb + e * nnuc;
					for (let m = 0; m < nnuc; m++) out[r + m] += valsT[v + m] * y[c + m];
				}
			}
			// Decay and ingrowth: within one cell, over the nuclides, exactly
			// as a compartment does it. Every cell of the path holds an
			// inventory and every one of them decays -- unless the block says
			// not to, which is the same switch a compartment has and is there
			// for the same reason: to compare against something that does not.
			// A cell's inventory is what is dissolved in its water and what is
			// sorbed on its surfaces together, so the sorbed part decays too,
			// and a daughter born of it takes up its own equilibrium in the
			// same cell -- which is what the analytical models assume as well.
			if (!D) continue;
			const {
				lam, ioff, icnt, icoef, ipar,
			} = D;
			for (let cell = 0; cell < ncells; cell++) {
				const si = obase + cell * nnuc;
				for (let m = 0; m < nnuc; m++) {
					out[si + m] -= lam[m] * y[si + m];
					const o0 = ioff[m];
					const cnt = icnt[m];
					for (let q = 0; q < cnt; q++) out[si + m] += icoef[o0 + q] * y[si + ipar[o0 + q]];
				}
			}
		}
	}

	/**
	 * The rates' own tangents, for the Jacobian and for df/dp.
	 *
	 * Along the state, only reached when a setting depends on it -- a travel
	 * time that follows a compartment, say; along a parameter, when a setting
	 * is worked out from it -- a diffusivity, a Kd. Where no setting moves,
	 * `dX` is zero at every setting slot and this does nothing. The matched
	 * layers are held for the run, so only the rates over them move; see
	 * `coefficientsTangent`.
	 *
	 * @returns {boolean} whether any rate moves along `dX` at all
	 */
	refreshTangent(X, dX) {
		const {
			keys, nnuc, otherWidth, nnz, nrel, setAt,
		} = this;
		const nk = keys.length;
		let any = false;
		for (let i = 0, end = this.slots * nk; i < end; i++) {
			if (dX[setAt[i]] !== 0) { any = true; break; }
		}
		if (!any) {
			if (this.dvals) { this.dvals.fill(0); this.drelW.fill(0); }
			return false;
		}
		if (!this.dvals) {
			this.dvals = new Float64Array(this.slots * nnz);
			this.drelW = new Float64Array(this.slots * nrel);
		}
		const s = this.setting;
		const ds = this.dsetting;
		const matched = this.grid === 'matched';
		for (let o = 0; o < otherWidth; o++) {
			for (let m = 0; m < nnuc; m++) {
				const slot = o * nnuc + m;
				this._read(X, o, m, s);
				for (let k = 0; k < nk; k++) ds[keys[k]] = dX[setAt[slot * nk + k]];
				ds.nf = 0;
				ds.nm = 0;
				const c = coefficients(s, matched ? this.layers[o] : null);
				const dc = coefficientsTangent(s, ds, c);
				cellValues(
					this.structure, dcAsRates(dc),
					this.dvals.subarray(slot * nnz, (slot + 1) * nnz),
				);
				releaseWeights(
					this.structure, dcAsRates(dc),
					this.drelW.subarray(slot * nrel, (slot + 1) * nrel),
				);
			}
		}
		return true;
	}

	/**
	 * J*v for this block: the matrix applied to the seed, plus -- when a rate
	 * depends on the state -- the rate's own tangent applied to the state.
	 */
	jvp(y, v, dout, X, dX, D) {
		this.refresh(X);
		const moving = this.refreshTangent(X, dX);
		// A pass of a Jacobian made a colour at a time: only the entries of the
		// columns it seeds (`seedFor`), each added as the whole pass adds it,
		// the transport before the decay. Not where a rate moves along the
		// seed, whose tangent reaches every entry.
		const list = !moving && this.seedGroup >= 0 && this.seedGroups ? this.seedLists.get(this.seedGroups) : null;
		if (list) {
			const g = this.seedGroup;
			const { vals } = this;
			const { start, val, row, col } = list;
			for (let k = start[g], end = start[g + 1]; k < end; k++) dout[row[k]] += vals[val[k]] * v[col[k]];
			if (!D) return;
			const dec = this.decaySeeds(list, D);
			for (let k = dec.start[g], end = dec.start[g + 1]; k < end; k++) {
				const t = dec.term[k];
				if (t < 0) dout[dec.row[k]] -= D.lam[-t - 1] * v[dec.col[k]];
				else dout[dec.row[k]] += D.icoef[t] * v[dec.col[k]];
			}
			return;
		}
		const {
			nnuc, otherWidth, ncells, nnz, rows, cols, vals, dvals, base,
		} = this;
		for (let o = 0; o < otherWidth; o++) {
			const obase = base + o * ncells * nnuc;
			for (let m = 0; m < nnuc; m++) {
				const vb = (o * nnuc + m) * nnz;
				for (let e = 0; e < nnz; e++) {
					const r = obase + rows[e] * nnuc + m;
					const c = obase + cols[e] * nnuc + m;
					dout[r] += vals[vb + e] * v[c];
					if (moving) dout[r] += dvals[vb + e] * y[c];
				}
			}
			// Decay is exactly linear in y, so its tangent is the same
			// expression with the seed in place of the state.
			if (!D) continue;
			for (let cell = 0; cell < ncells; cell++) {
				const si = obase + cell * nnuc;
				for (let m = 0; m < nnuc; m++) {
					dout[si + m] -= D.lam[m] * v[si + m];
					const o0 = D.ioff[m];
					const cnt = D.icnt[m];
					for (let q = 0; q < cnt; q++) dout[si + m] += D.icoef[o0 + q] * v[si + D.ipar[o0 + q]];
				}
			}
		}
	}

	/** The tangent of the release, into the block's own algebraic tangent. */
	releaseTangent(y, v, X, dX) {
		this.refresh(X);
		const moving = this.refreshTangent(X, dX);
		const {
			nnuc, otherWidth, ncells, nrel, relCells, relW, drelW, base,
		} = this;
		for (let o = 0; o < otherWidth; o++) {
			const obase = base + o * ncells * nnuc;
			for (let m = 0; m < nnuc; m++) {
				const slot = o * nnuc + m;
				let dq = 0;
				for (let r = 0; r < nrel; r++) {
					const si = obase + relCells[r] * nnuc + m;
					dq += relW[slot * nrel + r] * v[si];
					if (moving) dq += drelW[slot * nrel + r] * y[si];
				}
				dX[this.releaseBase + this.dimOff[slot]] = dq;
			}
		}
	}

	/**
	 * The (row, column) pairs this block can fill.
	 *
	 * Three inflows: the transport structure, which is fixed; the decay chain,
	 * which reaches the same cell's other nuclides; and, when a setting
	 * depends on the state, every column that setting depends on -- because a
	 * rate that moves with a compartment makes every rate in the path depend
	 * on it.
	 */
	pattern(PAT, SX, D) {
		const {
			nnuc, otherWidth, ncells, nnz, rows, cols, base,
		} = this;
		// Which columns the rates themselves depend on.
		const rateCols = new Set();
		for (let slot = 0; slot < this.slots; slot++) {
			const off = this.dimOff[slot];
			for (const key of this.keys) {
				for (const c of SX[this._at(key, Math.floor(slot / nnuc), off)]) rateCols.add(c);
			}
		}
		for (let o = 0; o < otherWidth; o++) {
			const obase = base + o * ncells * nnuc;
			for (let m = 0; m < nnuc; m++) {
				for (let e = 0; e < nnz; e++) {
					PAT(obase + rows[e] * nnuc + m, obase + cols[e] * nnuc + m);
				}
			}
			for (let cell = 0; cell < ncells; cell++) {
				const si = obase + cell * nnuc;
				for (let m = 0; m < nnuc; m++) {
					if (D) {
						const o0 = D.ioff[m];
						for (let q = 0; q < D.icnt[m]; q++) PAT(si + m, si + D.ipar[o0 + q]);
					}
					for (const c of rateCols) PAT(si + m, c);
				}
			}
		}
	}

	/**
	 * The columns the block's release depends on: its cells, and its rates.
	 * Along the parameters (`cells` false) only its rates': a cell is a state.
	 */
	releasePattern(SX, cells = true) {
		const {
			nnuc, otherWidth, ncells, nrel, relCells, base,
		} = this;
		for (let o = 0; o < otherWidth; o++) {
			const obase = base + o * ncells * nnuc;
			for (let m = 0; m < nnuc; m++) {
				const slot = o * nnuc + m;
				const s = SX[this.releaseBase + this.dimOff[slot]];
				if (cells) for (let r = 0; r < nrel; r++) s.add(obase + relCells[r] * nnuc + m);
				for (const key of this.keys) {
					for (const c of SX[this._at(key, o, this.dimOff[slot])]) s.add(c);
				}
			}
		}
	}

	/**
	 * The release's tangent along a parameter, the state held. The cells are
	 * states and stay where they are, so what moves is the weights: their own
	 * tangent, from the settings' (`refreshTangent`), applied to the cells --
	 * and nothing at all along a parameter no setting moves with.
	 */
	releaseAlongParameter(y, X, dX) {
		this.refresh(X);
		const moving = this.refreshTangent(X, dX);
		const {
			nnuc, otherWidth, ncells, nrel, relCells, drelW, base,
		} = this;
		for (let o = 0; o < otherWidth; o++) {
			const obase = base + o * ncells * nnuc;
			for (let m = 0; m < nnuc; m++) {
				const slot = o * nnuc + m;
				let dq = 0;
				if (moving) {
					for (let r = 0; r < nrel; r++) {
						dq += drelW[slot * nrel + r] * y[obase + relCells[r] * nnuc + m];
					}
				}
				dX[this.releaseBase + this.dimOff[slot]] = dq;
			}
		}
	}

	/**
	 * The cells' part of df/dp, the state held: the matrix's own tangent
	 * applied to the cells. Decay has none: its coefficients come from the
	 * half-lives, which are no parameter's.
	 */
	alongParameter(y, X, dX, dout) {
		this.refresh(X);
		if (!this.refreshTangent(X, dX)) return;
		const {
			nnuc, otherWidth, ncells, nnz, rows, cols, dvals, base,
		} = this;
		for (let o = 0; o < otherWidth; o++) {
			const obase = base + o * ncells * nnuc;
			for (let m = 0; m < nnuc; m++) {
				const vb = (o * nnuc + m) * nnz;
				for (let e = 0; e < nnz; e++) {
					dout[obase + rows[e] * nnuc + m] += dvals[vb + e] * y[obase + cols[e] * nnuc + m];
				}
			}
		}
	}
}

/**
 * A tangent set of coefficients, shaped like the coefficients themselves so
 * that `cellValues` and `releaseWeights` -- which are linear in the rates --
 * can assemble the tangent matrix with the same code that assembles the
 * matrix.
 */
function dcAsRates(dc) {
	return {
		advF: dc.advF, dF: dc.dF, diffFM1: dc.diffFM1, diffM1F: dc.diffM1F,
		diffMMF: dc.diffMMF, diffMMB: dc.diffMMB,
	};
}
