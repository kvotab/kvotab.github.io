#!/usr/bin/env python3
"""Write the fixtures test-odd-files.py reads. odd.h5: the kinds of data and of
links that a result file seldom has and the page must still show, search and
export. unclosed.h5: a file as it is while the program that writes it is still
running. The values are made up.

    python3 make-odd.py        # needs h5py
"""
import shutil

import h5py
import numpy as np

with h5py.File('odd.h5', 'w') as f:
    f.create_dataset('time', data=np.array([0.0, 10.0, 20.0])).attrs['unit'] = 'years'

    # --- types: one of each kind ------------------------------------------
    t = f.create_group('types')
    half = t.create_dataset('half', data=np.array([1.5, -2, 65504, np.inf, np.nan, 2 ** -24], 'f2'))
    half.attrs['unit'] = 'm'
    half.attrs['note'] = '=1+1'          # text, and no formula, in a workbook
    half.attrs['=cmd'] = 'a name that looks like one'
    t.create_dataset('double', data=np.array([0.1, 0.2]))
    t.create_dataset('flags', data=np.array([True, False, True]))
    kind = h5py.enum_dtype({'WET': 0, 'DRY': 1, 'ICE': 5}, basetype='i1')
    t.create_dataset('state', data=np.array([0, 1, 1, 5], 'i1'), dtype=kind)
    t.create_dataset('one_state', data=np.array([5], 'i1'), dtype=kind)
    t.create_dataset('table', data=np.array([(1, b'wall', 0.5), (2, b'a "b", c', 1.5)],
                                            dtype=[('id', '<i4'), ('what', 'S8'), ('x', '<f8')]))
    t.create_dataset('big', data=np.array([2 ** 53 + 1, -2 ** 63], 'i8'))
    t.create_dataset('small', data=np.array([1, 255], 'u1'))
    t.create_dataset('fixed', data=np.array([b'ab', b'c'], 'S5'))
    t.create_dataset('words', data=['x', 'longer'], dtype=h5py.string_dtype())
    t.create_dataset('empty', data=h5py.Empty('f8'))       # a dataset with no place for a value
    t.create_dataset('nothing', shape=(0, 3), dtype='f8')  # and one with none
    lists = t.create_dataset('lists', (2,), dtype=h5py.vlen_dtype('i4'))
    lists[0], lists[1] = [1, 2, 3], [4]
    t.create_dataset('blob', data=np.array([b'\x01\x02\x03\x04'] * 2, 'V4'))

    # --- a series and a matrix over time, for the exports -------------------
    out = f.create_group('out')
    d = out.create_dataset('dose', data=np.array([[1.0, 2.0], [3.0, 4.0], [5.0, 6.0]]))
    d.attrs['unit'], d.attrs['time_dependent'], d.attrs['probabilistic'] = 'Sv/year', 'TRUE', 'TRUE'
    q = out.create_dataset('a "quoted" name', data=np.array([1.0, 2.0, 3.0]))
    q.attrs['unit'], q.attrs['time_dependent'] = 'Sv/year', 'TRUE'

    # --- links --------------------------------------------------------------
    k = f.create_group('links')
    k.create_group('real').create_dataset('x', data=np.array([7.0, 8.0]))
    k['alias'] = h5py.SoftLink('/links/real')   # to a group beside it
    k['near'] = h5py.SoftLink('real/x')         # to a dataset, from where it is
    k['round'] = h5py.SoftLink('/links')        # to the group it is in: without an end
    k['gone'] = h5py.SoftLink('/not/there')
    k['away'] = h5py.ExternalLink('other.h5', '/x')
    f['x'] = h5py.SoftLink('/links/real/x')     # and one at the root, of the dataset's name

# Copied while it is being written: HDF5 marks such a file, and takes the mark
# off when it is closed.
with h5py.File('writing.tmp', 'w', libver='latest') as f:
    f.create_dataset('x', data=np.arange(4.0))
    f.swmr_mode = True
    f.flush()
    shutil.copyfile('writing.tmp', 'unclosed.h5')
