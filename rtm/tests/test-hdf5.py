#!/usr/bin/env python3
"""Reads what rtm.html's HDF5 writer writes, with the real library.

`resources/js/kvot-hdf5-write.js` writes the format by hand rather than
pulling in h5wasm, so the question that matters is whether libhdf5 agrees that
the result is an HDF5 file. This solves a handful of models through the page's own
worker handler, writes the file rtm.html hands the Data Browser, and opens it
with h5py: the structure, the attributes, and the numbers themselves.

    python3 rtm/tests/test-hdf5.py

They are a batch (one cell), a column (cells, no rock), a dual-porosity column
with more cells than one file should hold datasets for, which is the case where
the rock is deliberately left out, a far-field path, a cylinder of two layers
going on past its outer face, whose areas, volumes and waters are worked out
here from its radii, a column whose water flowing in changes, one whose ions
pull on one another through a held end, and a run that ended before its time.

Needs h5py. Exit status is 0 when every check passes.
"""
import json
import os
import subprocess
import sys
import tempfile

import h5py
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..'))

failures = []
checks = 0


def check(label, got, want=True):
    global checks
    checks += 1
    ok = got == want
    print(f'{"ok  " if ok else "FAIL"}  {label}' + ('' if ok else f': {got!r} (expected {want!r})'))
    if not ok:
        failures.append(label)


def attr(node, name):
    """An attribute as a plain Python value; h5py hands strings back as str."""
    v = node.attrs.get(name)
    if isinstance(v, bytes):
        return v.decode()
    if isinstance(v, np.ndarray) and v.size == 1:
        v = v[0]
    if isinstance(v, np.generic):
        return v.item()
    return v


def write(out, *args):
    """Run a model and write the file, as the page does. Returns its report."""
    proc = subprocess.run(
        ['node', os.path.join(HERE, 'write-h5.js'), out, *args],
        cwd=ROOT, capture_output=True, text=True)
    if proc.returncode != 0 or not os.path.exists(out):
        print(proc.stdout[-2000:])
        print(proc.stderr[-2000:])
        return None
    return json.loads(proc.stdout)


def case(label, out, *args):
    print(f'\n=== {label} ===')
    report = write(out, *args)
    if report is None:
        check(f'{label}: the run produced a file', False)
        return None, None
    print(f'{os.path.getsize(out) / 1024:.0f} kB, {report["cells"]} cells, '
          f'{report["species"]} species, {report["points"]} points')
    return report, h5py.File(out, 'r')


def common(report, f):
    """What every file says, whatever the model was."""
    n = report['points']
    check('the file says what it is', str(attr(f, 'source')).startswith('kvot ab'))
    check('and carries a description for the browser', '<table>' in str(attr(f, 'Information')))
    check('and which solver', attr(f, 'solver'), 'NDF')
    check('and how many steps it took', attr(f, 'steps') > 0)
    check('and is not a probabilistic file', str(attr(f, 'probabilistic')), 'FALSE')

    for name in ('time', 'Species', 'Settings', 'Model', 'IndexLists'):
        check(f'/{name} is there', name in f)

    t = f['/time'][:]
    check('/time is as long as the run says', len(t), n)
    check('/time starts at zero', float(t[0]), 0.0)
    check('/time increases', bool(np.all(np.diff(t) > 0)))
    check('/time is in the model\'s own unit', attr(f['/time'], 'unit'),
          report['timeUnit']['symbol'])
    check('/time ends where the run did', float(t[-1]), report['tend'])

    species = list(f['/Species'].keys())
    check('every species has a series', len(species), report['species'])
    check('each is one value per stored time',
          all(f[f'/Species/{s}'].shape == (n,) for s in species))
    check('each says it is plottable against time',
          all(str(attr(f[f'/Species/{s}'], 'time_dependent')) == 'TRUE' for s in species))
    check('and none of them is a NaN',
          all(bool(np.all(np.isfinite(f[f'/Species/{s}'][:]))) for s in species))
    check('the index list names them all', len(f['/IndexLists/Species'][:]), report['species'])
    check('the model text is kept, a line per value', f['/Model/source'].shape[0] > 10)
    check('and the settings it compiled with', 'MODE' in f['/Settings'])


def main():
    with tempfile.TemporaryDirectory() as tmp:
        # --- a batch: one cell, and no /Cells or /Grid to go with it --------
        report, f = case('batch', os.path.join(tmp, 'batch.h5'), '--example', 'ab')
        if f:
            common(report, f)
            check('a batch says so', attr(f, 'mode'), 'batch')
            check('and has no cells of its own', 'Cells' not in f)
            check('nor a grid', 'Grid' not in f)
            check('the series is the species it names',
                  list(f['/Species'].keys()), ['A', 'B', 'C'])
            # A => B => C from A = 1: the last point has almost no A left and
            # C holds nearly all of it. The numbers are the model's, not a
            # tolerance to tune -- this is the file carrying the right column.
            a, c = f['/Species/A'][:], f['/Species/C'][:]
            check('and holds the answer: A is spent', a[-1] < 1e-3)
            check('and C has almost all of it', 0.9 < c[-1] <= 1.0)
            f.close()

        # --- a column: a cell group each, and a grid that describes them ----
        report, f = case('column', os.path.join(tmp, 'column.h5'), '--example', 'doseprofile')
        if f:
            common(report, f)
            check('a column says so', attr(f, 'mode'), 'transport')
            check('every cell has a group', len(f['/Cells'].keys()), report['fracture'])
            check('and every one of them every species',
                  all(len(f[f'/Cells/{k}'].keys()) == report['species'] for k in f['/Cells']))
            check('the rock is written when there is none to leave out',
                  str(attr(f, 'matrix_written')), 'TRUE')
            check('/Grid has a row per cell', f['/Grid/x'].shape[0], report['cells'])
            check('and the cells run left to right',
                  bool(np.all(np.diff(f['/Grid/x'][:]) > 0)))
            check('/Species is the cell the page was showing',
                  bool(np.array_equal(f['/Species/P'][:], f['/Cells/cell_000/P'][:])))
            # The dose dies away over the alpha range, so the first cell ends
            # with more in it than the last. That is the model, and it is the
            # check that a cell group holds its own cell's numbers.
            check('a cell group holds that cell, not another',
                  f['/Cells/cell_000/P'][-1] > f['/Cells/cell_039/P'][-1])
            f.close()

        # --- dual porosity: more cells than a file should hold --------------
        # The tracer example with forty layers behind each of its hundred
        # cells: 4100 cells, over what one file should hold.
        deep = os.path.join(tmp, 'deep.rtm')
        with open(deep, 'w') as out:
            out.write('<SETTINGS>\nMODE = transport\nCELLS = 100\nLENGTH = 20\nADVECTION = 1\n'
                      'VELOCITY = 1\nLEFT = robin\nRIGHT = free\nMATRIX_CELLS = 40\n'
                      'MATRIX_DEPTH = 60\nMATRIX_POROSITY = 0.0018\nWETTED_SURFACE = 500\n'
                      'TEND = 120\n<SPECIES>\nX 0 D=0 left=1 Dm=1e-3\n<REACTIONS>\n')
        report, f = case('dual porosity', os.path.join(tmp, 'matrix.h5'), '--text', deep)
        if f:
            common(report, f)
            check('the model has rock behind every cell', report['stride'] > 1)
            check('and too many cells for one file', report['cells'] * report['species'] > 4000)
            check('so the rock is left out, and the file says so',
                  str(attr(f, 'matrix_written')), 'FALSE')
            check('the water is all there', len(f['/Cells'].keys()), report['fracture'])
            check('and no layer of rock is', all('_rock_' not in k for k in f['/Cells']))
            check('/Grid still describes every cell there is',
                  f['/Grid/layer'].shape[0], report['cells'])
            check('and says how deep into the rock each one sits',
                  float(f['/Grid/depth'][:].max()) > 0)
            f.close()

        # --- a far-field path: cells past its end, and what crosses the ends --
        report, f = case('far-field path', os.path.join(tmp, 'farfield.h5'),
                         '--example', 'farfield', '--cell', 'right')
        if f:
            common(report, f)
            check('the path has cells past its right-hand end', report['extra'] > 0)
            check('/Ends holds both ends', sorted(f['/Ends'].keys()), ['left', 'right'])
            check('and every species through each',
                  all(len(f[f'/Ends/{e}'].keys()) == report['species'] for e in ('left', 'right')))
            check('/Species is the end the page was showing',
                  bool(np.array_equal(f['/Species/Tracer'][:], f['/Ends/right/Tracer'][:])))
            check('and says so', attr(f['/Species/Tracer'], 'end'), 'right')
            # A unit a year flows in, and a tracer that does not decay all
            # comes out in the end: the release at a million years is that.
            check('what flows in through the left end is the unit release',
                  bool(np.allclose(f['/Ends/left/Tracer'][1:], 1.0, rtol=1e-12)))
            check('and the tracer all comes out through the right end in the end',
                  abs(float(f['/Ends/right/Tracer'][-1]) - 1.0) < 1e-4)
            check('the radium hardly at all', 0 < float(f['/Ends/right/Ra226'][-1]) < 1e-4)
            check('/Grid has a row for the cells past the end too', f['/Grid/x'].shape[0], report['cells'])
            x = f['/Grid/x'][:][f['/Grid/layer'][:] == 0]
            check('and they lie past LENGTH', bool(np.all(x[-report['extra']:] > 100)))
            past = [k for k in f['/Cells'] if 'past the right-hand end' in str(attr(f[f'/Cells/{k}'], 'description'))]
            check('their groups say where they are', len(past) > 0)
            f.close()

        # --- a cylinder of two layers, going on past its outer face ----------
        model = os.path.join(tmp, 'round.rtm')
        with open(model, 'w') as out:
            out.write('<SETTINGS>\nMODE = transport\nGEOMETRY = cylinder\nINNER_RADIUS = 0.5\nLENGTH = 0.6\nCELLS = 12\n'
                      'POROSITY = por\nADVECTION = 1\nVELOCITY = 0.05\nLEFT = dirichlet\nRIGHT = semi-infinite\nTEND = 3\n'
                      '<PARAMETERS>\npor all 0.2\npor 0-0.2m 0.45\nDp all 0.02\nDp 0-0.2m 0.003\nRc all 1\nRc 0-0.2m 4\n'
                      '<SPECIES>\nA 0 D=Dp left=1 R=Rc\nB 0 D=0.01 left=0.5\n<REACTIONS>\n')
        report, f = case('a cylinder of two layers', os.path.join(tmp, 'round.h5'), '--text', model, '--cell', 'left')
        if f:
            common(report, f)
            check('the file says what it is a cut through', [attr(f, 'geometry'), attr(f, 'inner_radius'), attr(f, 'amounts')],
                  ['cylinder', 0.5, 'per metre of the cylinder'])
            n = report['fracture'] + report['extra']
            width = f['/Grid/width'][:]
            edges = 0.5 + np.concatenate([[0], np.cumsum(width)])
            check('it has cells past its outer face', report['extra'] > 0 and len(width) == n)
            check('/Grid has the radii of the cells', bool(np.allclose(f['/Grid/radius'][:], 0.5 * (edges[1:] + edges[:-1]), rtol=1e-12)))
            check('  and their distances from the inner face', bool(np.allclose(f['/Grid/x'][:], f['/Grid/radius'][:] - 0.5, atol=1e-12)))
            check('  the areas of their faces, to each metre', bool(np.allclose(f['/Grid/area_left'][:], 2 * np.pi * edges[:-1], rtol=1e-12)
                  and np.allclose(f['/Grid/area_right'][:], 2 * np.pi * edges[1:], rtol=1e-12)))
            volume = np.pi * (edges[1:] ** 2 - edges[:-1] ** 2)
            check('  their volumes', bool(np.allclose(f['/Grid/volume'][:], volume, rtol=1e-12)))
            por = np.where(np.arange(n) < 4, 0.45, 0.2)
            check('  and the water in them', bool(np.allclose(f['/Grid/water'][:], volume * por, rtol=1e-12)))
            check('/Material has what is not the same in every cell', sorted(f['/Material'].keys()), ['Dp', 'Rc', 'porosity'])
            check('  a value a cell of the column', [round(float(v), 6) for v in f['/Material/Dp'][:]], [0.003] * 4 + [0.02] * 8)
            check('  and how many layers they make', attr(f['/Material'], 'layers'), 2)
            unit = attr(f['/Ends/left/B'], 'unit')
            check('what crosses an end is per metre of the cylinder, times m²', [unit, 'per metre of the cylinder' in attr(f['/Ends'], 'description')],
                  ['concentration·m²/s', True])
            check('  and is the inner face\'s, not the left end\'s', attr(f['/Ends/left/B'], 'description'), 'B through the inner face')
            t = f['/time'][:]
            for name, hold in (('A', np.where(np.arange(n) < 4, 4.0, 1.0)), ('B', np.ones(n))):
                last = np.array([f[f'/Cells/cell_{c:03d}/{name}'][-1] for c in range(n)])
                there = float(np.sum(last * hold * volume * por))
                came = float(np.trapezoid(f[f'/Ends/left/{name}'][:], t) if hasattr(np, 'trapezoid') else np.trapz(f[f'/Ends/left/{name}'][:], t))
                check(f'  what of {name} has come in by it is what the waters hold', abs(there / came - 1) < 2e-3)
            f.close()

        # --- the water at the left end changes, and is changed back ----------
        model = os.path.join(tmp, 'pulse.rtm')
        with open(model, 'w') as out:
            out.write('<SETTINGS>\nMODE = transport\nLENGTH = 1\nCELLS = 10\nADVECTION = 1\nVELOCITY = 0.1\nPOROSITY = 0.5\n'
                      'LEFT = robin\nRIGHT = free\nTEND = 10\n<SPECIES>\nA 0 D=1e-3 left=1\n<INFLOW>\nt 2 5\nA 3 0.25\n<REACTIONS>\n')
        report, f = case('a pulse', os.path.join(tmp, 'pulse.h5'), '--text', model)
        if f:
            common(report, f)
            t = f['/time'][:]
            want = 0.2 * np.where(t <= 2, 1.0, np.where(t <= 5, 3.0, 0.25))
            check('what flows in through the left end is the water of its time', bool(np.allclose(f['/Ends/left/A'][:], want, rtol=1e-12)))
            check('a plane says so, and what its amounts are to', [attr(f, 'geometry'), attr(f, 'amounts')],
                  ['plane', "per m² of the water's cross-section"])
            check('  its waters are its cells\' widths', bool(np.array_equal(f['/Grid/water'][:], f['/Grid/width'][:])))
            check('  and it has no volumes: they would be the solid\'s too', 'volume' not in f['/Grid'] and 'radius' not in f['/Grid'])
            check('nor a material, being one', 'Material' not in f)
            f.close()

        # --- ions that pull on one another through a held end -----------------
        model = os.path.join(tmp, 'ions.rtm')
        with open(model, 'w') as out:
            out.write('<SETTINGS>\nMODE = transport\nLENGTH = 0.02\nCELLS = 20\nDIFFUSION = nernst-planck\nLEFT = dirichlet\n'
                      'RIGHT = neumann\nTEND = 5000\n<SPECIES>\nNa+ 1e-3 D=1.33e-9 left=1e-3\nH+ 1e-7 D=9.31e-9 left=1e-3\n'
                      'Cl- 1.0001e-3 D=2.03e-9 left=2e-3\n<REACTIONS>\n')
        report, f = case('ions through a held end', os.path.join(tmp, 'ions.h5'), '--text', model)
        if f:
            common(report, f)
            t = f['/time'][:]
            charge = f['/Ends/left/Na+'][1:] + f['/Ends/left/H+'][1:] - f['/Ends/left/Cl-'][1:]
            most = float(np.max(np.abs(f['/Ends/left/Cl-'][1:])))
            check('what crosses the end carries no current', bool(np.max(np.abs(charge)) < 1e-9 * most))
            check('  though sodium, the same on both sides, is driven out by it', float(f['/Ends/left/Na+'][len(t) // 2]) < -0.01 * most)
            f.close()

        # --- a run that ended before its time --------------------------------
        model = os.path.join(tmp, 'cut.rtm')
        with open(model, 'w') as out:
            out.write('## A to B\n# One reaction.\n\n<SETTINGS>\nMODE = batch\nTEND = 1000\n\n<SPECIES>\nA 1\nB 0\n\n<REACTIONS>\nA => B, k = 0.01\n')
        counts = ('steps', 'failed_steps', 'function_evaluations', 'jacobians_formed', 'factorisations')
        for label, more in (('a run that ended before its time', ['--steps', '40']), ('the same run whole', [])):
            report, f = case(label, os.path.join(tmp, 'cut.h5'), '--text', model, *more)
            if f:
                common(report, f)
                top = f['/']
                end = float(f['/time'][-1])
                check('whether it is whole is said, and how far it was to go' if more else '  says that it is', [attr(top, 'complete'), attr(top, 'time_asked_for'), end < 1000], ['FALSE' if more else 'TRUE', 1000 if more else None, bool(more)])
                check('  and of its steps what was counted', [n for n in counts if n in top.attrs], list(counts[:1] if more else counts))
                f.close()

    print(f'\n{checks - len(failures)} of {checks} checks passed')
    if failures:
        print('failed: ' + ', '.join(failures))
    return 1 if failures else 0


if __name__ == '__main__':
    sys.exit(main())
