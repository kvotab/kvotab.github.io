"""Files that are not HDF5: NetCDF of the classic formats, NumPy's arrays, tables
in text, what is packed with gzip or zip, and those the page does not open
(rb-kinds.js, rb-netcdf.js, rb-numpy.js, rb-table.js, rb-packed.js).

The files are made here, by the formats' own descriptions or by NumPy, and what
the page makes of each is compared with what went in. The NetCDF files are
read by SciPy too, where it is installed, so that the writer here is not taken
at its word.

    python3 test-formats.py [netcdf] [numpy] [tables] [packed] [others]
"""
import asyncio
import base64
import datetime
import gzip
import io
import json
import math
import os
import struct
import sys
import tempfile
import zipfile

import numpy as np

from page import Browser, check, fixture, report

OPENS = 'This page opens HDF5, NetCDF, MATLAB, NumPy, CSV, JSON, XML and Ecolego files, also packed with gzip or zip.'

# What a file holds, as the page has it: {path: {type, shape, values, attrs}}; a number that JSON has no word for in words
WITHIN = """
window.__plain = (v) => (typeof v === 'bigint' ? String(v) : typeof v === 'number' && !Number.isFinite(v) ? String(v) : v instanceof Map
  ? Object.fromEntries([...v].map(([k, x]) => [k, __plain(x)])) : Array.isArray(v) || ArrayBuffer.isView(v) ? Array.from(v, __plain) : v);
window.__holds = (key) => {
  const out = {};
  const own = (o) => Object.fromEntries(Object.entries(o.attrs).filter(([k]) => !/^(CLASS|NAME|DIMENSION_LIST|REFERENCE_LIST|DIMENSION_LABELS|Information)$/.test(k)).map(([k, a]) => [k, __plain(a.value)]));
  const walk = (group, at) => {
    for (const name of group.keys()) {
      const child = group.get(name);
      const path = `${at}/${name}`;
      if (child.type === 'Group') { out[path] = { attrs: own(child) }; walk(child, path); continue; }
      const one = { type: child.dtype, shape: child.shape, values: __plain(child.value), attrs: own(child) };
      const scales = child.shape.map((_, i) => child.get_attached_scales(i)[0] || '');
      if (scales.some(Boolean)) one.scales = scales;
      if (child.get_scale_name() !== null && child.attrs.CLASS) one.scale = child.get_scale_name();
      out[path] = one;
    }
  };
  walk(loadedFiles[key], '');
  return { holds: out, attrs: own(loadedFiles[key]), says: String((loadedFiles[key].attrs.Information || {}).value || '') };
};
window.__open = async (name, b64) => {
  const bytes = Uint8Array.from(atob(b64), c => c.charCodeAt(0));
  try {
    const names = await ingestFileBuffer(name, bytes.buffer, 'test-formats');
    const got = names.map(__holds);
    for (const n of names) { releaseLoadedFile(n); delete fileStates[n]; delete loadedFileBuffers[n]; }
    fileOrder = [];
    return names.length === 1 ? { names, ...got[0] } : { names, files: got };
  } catch (e) { return { refused: e.message }; } finally { hideFileLoadTicker(); }
};
"""


async def opened(page, name, data):
    got = await page.ev(f'__open({json.dumps(name)}, {json.dumps(base64.b64encode(data).decode())})')
    if isinstance(got, str):
        raise RuntimeError(f'{name}: {got}')
    return got


# ── NetCDF ───────────────────────────────────────────────────────────────

KINDS = {'b': (1, 'b'), 'c': (2, 's'), 'h': (3, 'h'), 'i': (4, 'i'), 'f': (5, 'f'), 'd': (6, 'd'),
         'B': (7, 'B'), 'H': (8, 'H'), 'I': (9, 'I'), 'q': (10, 'q'), 'Q': (11, 'Q')}


def netcdf(version, dims, attrs, variables, records, streamed=False):
    """A file as the format's description has it. dims: [(name, length or None for the one that grows)];
    variables: [(name, dims, kind, values, attrs)], the values of one along records with those first."""
    wide = version == 5
    count = (lambda n: struct.pack('>q', n)) if wide else (lambda n: struct.pack('>i', n))
    place = (lambda n: struct.pack('>i', n)) if version == 1 else (lambda n: struct.pack('>q', n))
    pad = lambda b: b + bytes(-len(b) % 4)  # noqa: E731
    name = lambda s: count(len(s.encode())) + pad(s.encode())  # noqa: E731

    def raw(kind, values):
        return values.encode() if kind == 'c' else np.asarray(values, dtype=f'>{KINDS[kind][1]}').tobytes()

    def listed(tag, items):
        return struct.pack('>i', tag if items else 0) + count(len(items)) + b''.join(items)

    def attributes(of):
        out = []
        for key, value in of.items():
            kind, values = ('c', value) if isinstance(value, str) else value
            held = raw(kind, values)
            out.append(name(key) + struct.pack('>i', KINDS[kind][0]) + count(len(values.encode()) if kind == 'c' else len(values)) + pad(held))
        return listed(0x0c, out)
    length = dict(dims)
    grown = [v for v in variables if v[1] and length[v[1][0]] is None]
    slab = {}
    for v in variables:
        n = math.prod(length[d] for d in v[1] if length[d] is not None)
        slab[v[0]] = n * np.dtype(KINDS[v[2]][1] if v[2] != 'c' else 'S1').itemsize
    size = lambda v: slab[v[0]] if v in grown and len(grown) == 1 else slab[v[0]] + -slab[v[0]] % 4  # noqa: E731

    def head(begins):
        out = b'CDF' + bytes([version]) + (b'\xff' * (8 if wide else 4) if streamed else count(records))
        out += listed(0x0a, [name(d) + count(n or 0) for d, n in dims]) + attributes(attrs)
        return out + listed(0x0b, [name(v[0]) + count(len(v[1])) + b''.join(count([d for d, _ in dims].index(x)) for x in v[1]) + attributes(v[4])
                                   + struct.pack('>i', KINDS[v[2]][0]) + count(slab[v[0]] + -slab[v[0]] % 4) + place(begins.get(v[0], 0)) for v in variables])
    at = len(head({}))
    begins = {}
    for v in variables:
        if v not in grown:
            begins[v[0]] = at
            at += size(v)
    for v in grown:
        begins[v[0]] = at
        at += size(v)
    body = b''.join(pad(raw(v[2], v[3])) for v in variables if v not in grown)
    for r in range(records):
        for v in grown:
            held = raw(v[2], v[3])[r * slab[v[0]]:(r + 1) * slab[v[0]]]
            body += held + bytes(size(v) - len(held))
    return head(begins) + body


async def of_netcdf(page):
    print('\nNetCDF of the classic formats')
    lat, lon = [10.5, -20.25], [0.0, 90.0, 180.0, 270.0]
    time = [0.0, 1.5, 4.0]
    temp = (np.arange(24) * 7 - 60).tolist()
    dims = [('time', None), ('lat', 2), ('lon', 4), ('length', 8)]
    variables = [
        ('time', ['time'], 'd', time, {'units': 'days since 2000-01-01'}),
        ('lat', ['lat'], 'f', lat, {'units': 'degrees_north'}),
        ('lon', ['lon'], 'f', lon, {'units': 'degrees_east'}),
        ('temp', ['time', 'lat', 'lon'], 'h', temp, {'scale_factor': ('d', [0.01]), 'valid_range': ('h', [-100, 200]), 'units': 'degC'}),
        ('flag', ['time'], 'b', [1, -2, 3], {}),
        ('place', ['lat', 'length'], 'c', 'Uppsala\0Ytterön\0'[:15] + '\0', {}),
        ('letters', ['time'], 'c', 'abc', {}),
        ('one', [], 'd', [2.5], {'long_name': 'a value alone'}),
        ('whole', ['lon'], 'i', [1, -2, 3, 2147483647], {}),
    ]
    big = [('ub', ['lon'], 'B', [0, 1, 2, 255], {}), ('us', ['lon'], 'H', [0, 1, 2, 65535], {}), ('ui', ['lon'], 'I', [0, 1, 2, 4294967295], {}),
           ('ll', ['lon'], 'q', [0, -1, 2, 9223372036854775807], {}), ('ull', ['lon'], 'Q', [0, 1, 2, 18446744073709551615], {})]
    place = variables[5]
    variables[5] = (*place[:3], 'Uppsala\0Växjö\0', place[4])   # 7 + 1 and, in UTF-8, 7 + 1 bytes
    for version in (1, 2, 5):
        these = variables + (big if version == 5 else [])
        data = netcdf(version, dims, {'title': 'Made up — by hand', 'numbers': ('f', [1.5, 2.5])}, these, 3)
        if version != 5:
            try:
                from scipy.io import netcdf_file
                with netcdf_file(io.BytesIO(data), 'r', mmap=False) as f:
                    as_scipy = [f.variables['temp'][:].tolist(), f.variables['flag'][:].tolist(), f.variables['time'][:].tolist()]
                check(f'format {version}: SciPy reads what is written here', as_scipy,
                      [np.reshape(temp, (3, 2, 4)).tolist(), [1, -2, 3], time])
            except ImportError:
                print('      (SciPy is not installed: the writer here goes unchecked)')
        got = await opened(page, f'made{version}.nc', data)
        holds = got.get('holds', got)
        check(f'format {version}: its variables', sorted(holds), sorted(f'/{v[0]}' for v in these))
        check('  a coordinate is a scale', [holds['/time'].get('scale'), holds['/time']['values'], holds['/time']['attrs']], ['time', time, {'units': 'days since 2000-01-01'}])
        check('  one of three dimensions, of records', holds['/temp'], {
            'type': '<h', 'shape': [3, 2, 4], 'values': temp, 'attrs': {'scale_factor': 0.01, 'valid_range': [-100, 200], 'units': 'degC'}, 'scales': ['/time', '/lat', '/lon']})
        check('  bytes among the records', [holds['/flag']['type'], holds['/flag']['values']], ['<b', [1, -2, 3]])
        check('  text, a row for each', [holds['/place']['shape'], holds['/place']['values'], holds['/place']['scales']], [[2], ['Uppsala', 'Växjö'], ['/lat']])
        check('  text along the records is one', holds['/letters']['values'], 'abc')
        check('  a value alone', [holds['/one']['shape'], holds['/one']['values']], [[], 2.5])
        check('  its own attributes', got['attrs'], {'title': 'Made up — by hand', 'numbers': [1.5, 2.5]})
        check('  and what it says of itself', got['says'], f'<p>made{version}.nc: NetCDF, the {["", "classic format", "format with 64-bit offsets", "", "", "format with 64-bit data"][version]}. '
              f'{len(these)} variables, over 4 dimensions: time (3, can grow), lat (2), lon (4), length (8).</p>')
        if version == 5:
            check('  the types that this format alone has', [[holds['/' + n]['type'], holds['/' + n]['values'][-1]] for n, *_ in big],
                  [['<B', 255], ['<H', 65535], ['<I', 4294967295], ['<q', '9223372036854775807'], ['<Q', '18446744073709551615']])

    alone = [('n', ['time'], 'h', [5, 6, 7, 8, 9], {})]
    got = await opened(page, 'alone.nc', netcdf(1, [('time', None)], {}, alone, 5))
    check('one variable alone along the records is not filled out', got['holds']['/n']['values'], [5, 6, 7, 8, 9])
    got = await opened(page, 'streamed.nc', netcdf(2, dims, {}, variables, 3, streamed=True))
    check('a file that does not say how many records it has', [got['holds']['/time']['values'], got['holds']['/temp']['values']], [time, temp])
    got = await opened(page, 'none.nc', netcdf(1, [('time', None), ('lat', 2)], {}, [('time', ['time'], 'd', [], {}), ('x', ['time', 'lat'], 'f', [], {}), ('lat', ['lat'], 'f', lat, {})], 0))
    check('one without a record', [got['holds']['/x']['shape'], got['holds']['/lat']['values']], [[0, 2], lat])

    whole = netcdf(1, dims, {}, variables, 3)
    got = await opened(page, 'cut.nc', whole[:-60])
    check('cut short: refused, and it is said where', got.get('refused', '').startswith('cut.nc: It is cut short: '), True)
    got = await opened(page, 'head.nc', whole[:90])
    check('cut in its head', got, {'refused': 'head.nc: It is cut short: it ends before it has said what it holds.'})
    got = await opened(page, 'damaged.nc', whole[:8] + b'\x00\x00\x00\x0f' + whole[12:])
    check('damaged', got, {'refused': 'damaged.nc: It is damaged: its list of dimensions is not one'})
    got = await opened(page, 'huge.nc', whole[:12] + b'\x7f\xff\xff\xff' + whole[16:])
    check('a list longer than the file', got, {'refused': 'huge.nc: It is damaged: its list of dimensions is not one'})
    got = await opened(page, 'renamed.h5', netcdf(1, [('time', None)], {}, alone, 5))
    check('known by how it begins, whatever it is called', got['holds']['/n']['values'], [5, 6, 7, 8, 9])


# ── NumPy ────────────────────────────────────────────────────────────────

def npy(array, **how):
    out = io.BytesIO()
    if 'version' in how:
        np.lib.format.write_array(out, array, version=how['version'], allow_pickle=False)
    else:
        np.save(out, array, allow_pickle=True)
    return out.getvalue()


def plain(array):
    """An array's values as the page tells them."""
    return [('NaN' if x != x else 'Infinity' if x == math.inf else '-Infinity' if x == -math.inf else x) if isinstance(x, float) else x for x in np.asarray(array).ravel().tolist()]


async def of_numpy(page):
    print('\nNumPy')
    for kind in ('i1', 'u1', 'i2', 'u2', 'i4', 'u4', 'f4', 'f8', 'f2'):
        for order in '<>':
            a = (np.array([[0, 1, 2], [3, 100, 77]]) - (0 if kind[0] == 'u' else 50)).astype(order + kind)
            got = await opened(page, 'a.npy', npy(a))
            check(f'{order}{kind}', [got['holds']['/a']['shape'], got['holds']['/a']['values']], [[2, 3], a.ravel().tolist()])
    a = np.array([[0, 2**63 - 1], [-2**63, 5]], dtype='>i8')
    got = await opened(page, 'a.npy', npy(a))
    check('whole numbers of 64 bits, each to the last digit', [got['holds']['/a']['type'], got['holds']['/a']['values']], ['<q', [str(x) for x in a.ravel().tolist()]])
    a = np.array([np.inf, -np.inf, np.nan, 6e-8, -0.0, 65504], dtype='f2')
    got = await opened(page, 'a.npy', npy(a))
    check('of 16 bits: the least, the greatest, and none', got['holds']['/a']['values'], plain(a.astype('f8')))
    got = await opened(page, 'b.npy', npy(np.array([True, False, True])))
    check('true and false', [got['holds']['/b']['values'], got['holds']['/b']['attrs']['note']], [[1, 0, 1], 'True is 1 and False is 0.'])
    a = (np.arange(6) + 1j * np.arange(6, 12)).reshape(2, 3)
    for kind in ('>c8', '<c16'):
        got = await opened(page, 'c.npy', npy(np.asfortranarray(a.astype(kind))))
        check(f'complex numbers, {kind}, by columns: each a pair', got['holds']['/c']['values'], [[z.real, z.imag] for z in a.ravel().tolist()])
    a = np.arange(24.).reshape(2, 3, 4)
    got = await opened(page, 'f.npy', npy(np.asfortranarray(a)))
    check('by columns, of three dimensions', [got['holds']['/f']['shape'], got['holds']['/f']['values']], [[2, 3, 4], a.ravel().tolist()])
    got = await opened(page, 's.npy', npy(np.array(['Ågren', 'x', '日本', '😀'])))
    check('text', got['holds']['/s']['values'], ['Ågren', 'x', '日本', '😀'])
    got = await opened(page, 's.npy', npy(np.array([b'one', b'three'])))
    check('text of bytes', got['holds']['/s']['values'], ['one', 'three'])
    days = np.array(['2020-02-29', 'NaT', '1969-12-31'], dtype='M8[D]')
    got = await opened(page, 'd.npy', npy(days))
    check('dates', [got['holds']['/d']['values'], got['holds']['/d']['attrs']['units']], [[18321, 'NaN', -1], 'days since 1970-01-01'])
    got = await opened(page, 'd.npy', npy(np.array(['2020-02-29T12:00:00.5'], dtype='M8[ns]')))
    check('to the billionth of a second', [got['holds']['/d']['values'], got['holds']['/d']['attrs']['units']], [[18321.5 * 86400 + 0.5], 'seconds since 1970-01-01'])
    got = await opened(page, 'd.npy', npy(np.array(['2020-03', '1969-12'], dtype='M8[M]')))
    check('by months', got['holds']['/d']['values'], [18322, -31])
    got = await opened(page, 'd.npy', npy(np.array([1, 36], dtype='m8[h]')))
    check('times that passed', [got['holds']['/d']['values'], got['holds']['/d']['attrs']['units']], [[1, 36], 'hours'])
    got = await opened(page, 'z.npy', npy(np.array(7.5)))
    check('one number', [got['holds']['/z']['shape'], got['holds']['/z']['values']], [[], 7.5])
    got = await opened(page, 'z.npy', npy(np.zeros((0, 3))))
    check('none at all', got['holds']['/z']['shape'], [0, 3])

    kind = np.dtype([('name', 'U8'), ('at', [('x', '<f4'), ('y', '>f8')]), ('of', '<i2', (2,)), ('ok', '?')], align=True)
    rows = np.zeros(3, dtype=kind)
    rows['name'], rows['at']['x'], rows['at']['y'], rows['of'], rows['ok'] = ['a', 'bb', 'ccc'], [1, 2, 3], [4.5, 5.5, 6.5], [[1, 2], [3, 4], [5, 6]], [True, False, True]
    for version in ((1, 0), (2, 0), (3, 0)):
        got = await opened(page, 'r.npy', npy(rows, version=version))
        check(f'records, in version {version[0]} of the format: a dataset for each field', {k: [v['shape'], v['values']] for k, v in got['holds'].items()},
              {'/name': [[3], ['a', 'bb', 'ccc']], '/at.x': [[3], [1, 2, 3]], '/at.y': [[3], [4.5, 5.5, 6.5]], '/of': [[3, 2], [1, 2, 3, 4, 5, 6]], '/ok': [[3], [1, 0, 1]]})

    got = await opened(page, 'o.npy', npy(np.array([{}, []], dtype=object)))
    check('Python objects: refused, in words', got, {'refused': 'o.npy: It holds Python objects, pickled, which only Python can read.'})
    got = await opened(page, 'cut.npy', npy(np.arange(1000.))[:4128])
    check('cut short', got, {'refused': 'cut.npy: It is cut short: 4.0 kB of 7.9 kB are there.'})

    out = io.BytesIO()
    np.savez_compressed(out, **{'time': np.arange(3.), 'runs/first': np.eye(2), 'things': np.array([{}], dtype=object)})
    got = await opened(page, 'all.npz', out.getvalue())
    check('an .npz: a dataset for each of its arrays', [got['holds']['/time']['values'], got['holds']['/runs/first']['values']], [[0, 1, 2], [1, 0, 0, 1]])
    check('  with the one that cannot be read, and why', [got['holds']['/things']['attrs'], got['says']],
          [{'note': 'Not read. It holds Python objects, pickled, which only Python can read.'}, '<p>all.npz: 3 NumPy arrays, of which 1 could not be read: things.</p>'])


# ── tables ───────────────────────────────────────────────────────────────

def seconds(*when):
    return (datetime.datetime(*when) - datetime.datetime(1970, 1, 1)).total_seconds()


async def table(page, label, text, want, name='t.csv', says=None, attrs=None, unit=None, encoding='utf-8'):
    """A table in text, and what its columns should be: {name: values}."""
    got = await opened(page, name, text if isinstance(text, bytes) else text.encode(encoding))
    if 'holds' not in got:
        return check(label, got, want)
    ok = check(label, {k[1:]: v['values'] for k, v in got['holds'].items()}, want)
    if unit is not None:
        check('  its units', {k[1:]: v['attrs']['units'] for k, v in got['holds'].items() if 'units' in v['attrs']}, unit)
    if says is not None:
        check('  and it says so', says in got['says'].replace('&#39;', "'"), True) or print('      ' + got['says'])
    for path, notes in (attrs or {}).items():
        held = got['attrs'] if path == '/' else got['holds']['/' + path]['attrs']
        check(f'  {path}', {k: held.get(k) for k in notes}, notes)
    return ok


async def of_tables(page):
    print('\ntables in text')
    await table(page, 'commas, and names', 'time,flow,site\n0,1.5,A\n1,2.5,B\n2,-3e-4,C\n', {'time': [0, 1, 2], 'flow': [1.5, 2.5, -3e-4], 'site': ['A', 'B', 'C']},
                says='a table of 3 rows and 3 columns, with commas between them.')
    got = await opened(page, 't.csv', b'time,flow,site\n0,1.5,A\n1,2.5,B\n')
    check('  the first column, which rises, is the scale of the others', [got['holds']['/time'].get('scale'), got['holds']['/flow'].get('scales'), got['holds']['/site'].get('scales')], ['time', ['/time'], ['/time']])
    await table(page, 'semicolons, decimal commas, units after the names, in Windows\' encoding',
                'Tid (h);Flöde [m3/s];Temperatur (°C);Temp (max);Temp (min)\n0;1,5;-2,25;3;1\n1;1 200,5;0;4;2\n', encoding='windows-1252',
                want={'Tid': [0, 1], 'Flöde': [1.5, 1200.5], 'Temperatur': [-2.25, 0], 'Temp (max)': [3, 4], 'Temp (min)': [1, 2]},
                unit={'Tid': 'h', 'Flöde': 'm3/s', 'Temperatur': '°C'}, says='with semicolons between them and a decimal comma in its numbers', attrs={'Flöde': {'header': 'Flöde [m3/s]'}})
    await table(page, 'tabs, and units in a row of their own', 'time\tdose\tnote\n[a]\t(Sv)\t\n1\t2\tx\n10\t3\ty\n', {'time': [1, 10], 'dose': [2, 3], 'note': ['x', 'y']}, unit={'time': 'a', 'dose': 'Sv'})
    await table(page, 'a row of words that are no units is one of the table', 'site,flow\nA,n.d.\nB,2\nC,3\nD,4\nE,5\nF,6\n', {'site': list('ABCDEF'), 'flow': ['NaN', 2, 3, 4, 5, 6]},
                attrs={'flow': {'note': '1 cell is no number (n.d.), and shown as NaN.'}})
    await table(page, 'spaces, the names in a remark', '# Made by a program\n# run 7\n# time   flow\n  0.0   1.0\n  0.5   2.0\n\n  1.0   4.0\n', name='out.dat',
                want={'time': [0, 0.5, 1], 'flow': [1, 2, 4]}, attrs={'/': {'before_the_table': '# Made by a program\n# run 7'}})
    await table(page, 'as Fortran writes', ' step  value\n 1  1.0D-03\n 2  0.123-100\n 3  -2.5d+2\n', {'step': [1, 2, 3], 'value': [1e-3, 0.123e-100, -250]}, name='f.txt')
    await table(page, 'dates', 'date,x\n2020-02-29,1\n2020-03-01,2\n', {'date': [18321, 18322], 'x': [1, 2]}, unit={'date': 'days since 1970-01-01'})
    await table(page, 'dates with times, one of another zone', 'when,x\n2020-02-29T12:00:00Z,1\n2020-02-29 14:30:15.5+01:00,2\n',
                {'when': [seconds(2020, 2, 29, 12), seconds(2020, 2, 29, 13, 30, 15, 500000)], 'x': [1, 2]}, unit={'when': 'seconds since 1970-01-01'})
    await table(page, 'a column of dates and one of times are one', 'Datum;Tid (UTC);T\n1985-10-01;06:00:00;0,7\n1985-10-01;12:00:00;-1,9\n',
                {'Datum Tid (UTC)': [seconds(1985, 10, 1, 6), seconds(1985, 10, 1, 12)], 'T': [0.7, -1.9]}, unit={'Datum Tid (UTC)': 'seconds since 1970-01-01'})
    await table(page, 'the day first, as the file tells', 'd;x\n03/04/2020;1\n13/04/2020;2\n', {'d': [18355, 18365], 'x': [1, 2]})
    await table(page, 'the month first', 'd,x\n04/03/2020,1\n04/13/2020,2\n', {'d': [18355, 18365], 'x': [1, 2]})
    await table(page, 'neither: text', 'd,x\n03/04/2020,1\n05/04/2020,2\n', {'d': ['03/04/2020', '05/04/2020'], 'x': [1, 2]},
                attrs={'d': {'note': 'Dates of which the file does not tell whether the day or the month is first: shown as text.'}})
    await table(page, 'with points between, and with the month\'s name', 'a;b;x\n03.04.2020;3 Apr 2020;1\n04.04.2020;04-Apr-2020;2\n', {'a': [18355, 18356], 'b': [18355, 18356], 'x': [1, 2]})
    await table(page, 'quotes: a comma, a line break and quotes in a cell', 'name,x\n"Smith, J",1\n"two\nlines",2\n"says ""no""",3\n', {'name': ['Smith, J', 'two\nlines', 'says "no"'], 'x': [1, 2, 3]})
    await table(page, 'what is missing', 'a,b,c\n1,,x\nNA,2,\n3,-,z\n', {'a': [1, 'NaN', 3], 'b': ['NaN', 2, 'NaN'], 'c': ['x', '', 'z']}, attrs={'b': {'missing': '2'}, 'c': {'missing': '1'}})
    await table(page, 'too much else for a column of numbers', 'k,v\na,1\nb,<2\nc,<3\nd,4\n', {'k': list('abcd'), 'v': ['1', '<2', '<3', '4']})
    late = 'k,v\n' + ''.join(f'{i},{i}\n' for i in range(1500)) + ''.join(f'{i},word{i}\n' for i in range(1500, 3000))
    got = await opened(page, 'late.csv', late.encode())
    check('a column whose words come late is text from its beginning', [got['holds']['/v']['values'][0], got['holds']['/v']['values'][-1], len(got['holds']['/v']['values'])], ['0', 'word2999', 3000])
    smhi = ('Stationsnamn;Stationsnummer;Höjd\nUppsala;97510;21.0\n\nParameternamn;Beskrivning;Enhet\nLufttemperatur;momentanvärde, 1 gång/tim;celsius\n\n'
            'Datum;Tid (UTC);Lufttemperatur;Kvalitet;;Tidsutsnitt:\n1985-10-01;00:00:00;-1.9;G;;Kvalitetskontrollerade data\n1985-10-01;06:00:00;0.7;G;;\n1985-10-01;12:00:00;4.1;Y;;\n'
            + ''.join(f'1985-10-{d:02d};00:00:00;{d}.5;G;;\n' for d in range(2, 12)))
    got = await opened(page, 'smhi.csv', smhi.encode())
    check('lines of another kind above it are kept beside it', [sorted(got['holds']), got['attrs']['before_the_table'].split('\n')[:2], got['holds']['/Lufttemperatur']['values'][:3]],
          [['/Datum Tid (UTC)', '/Kvalitet', '/Lufttemperatur', '/Tidsutsnitt:'], ['Stationsnamn;Stationsnummer;Höjd', 'Uppsala;97510;21.0'], [-1.9, 0.7, 4.1]])
    await table(page, 'no names: by number, and the whole as a matrix', '1 2 3\n4 5 6\n', {'matrix': [1, 2, 3, 4, 5, 6], 'column 1': [1, 4], 'column 2': [2, 5], 'column 3': [3, 6]}, name='m.txt',
                says='It has no names for its columns: they are numbered.')
    await table(page, 'one column of numbers', '1.5\n2.5\n4\n', {'column 1': [1.5, 2.5, 4]}, name='one.txt')
    await table(page, 'one line of numbers', '# a row\n1, 2.5, -3,\n', {'numbers': [1, 2.5, -3]}, name='row.txt', says='3 numbers on one line, with commas between them.')
    await table(page, 'thousands apart', 'a;b\n"1,234.5";1 000\n"12,345.0";2 000\n', {'a': [1234.5, 12345], 'b': [1000, 2000]})
    for label, text in (('line ends of Windows\'', 'a,b\r\n1,2\r\n3,4\r\n'), ('of an old Mac\'s', 'a,b\r1,2\r3,4\r'), ('a mark at its beginning', '\ufeffa,b\n1,2\n3,4'), ('blank lines, and a comma after the last', '\n\na,b,\n1,2,\n\n3,4,\n\n'),
                        ('a word on what is between', 'sep=,\na,b\n1,2\n3,4\n')):
        await table(page, label, text, {'a': [1, 3], 'b': [2, 4]})
    await table(page, 'in UTF-16', 'a\tå\n1\t2\n3\t4\n', {'a': [1, 3], 'å': [2, 4]}, encoding='utf-16')
    await table(page, 'one name fewer than columns, as R writes', '"x" "y"\n"1" 0.5 2\n"2" 1.5 3\n', {'index': [1, 2], 'x': [0.5, 1.5], 'y': [2, 3]}, name='r.txt')
    await table(page, 'numbers for names', 'nuclide,100,1000\nC-14,1,2\nI-129,3,4\n', {'column 1': ['nuclide', 'C-14', 'I-129'], 'column 2': [100, 1, 3], 'column 3': [1000, 2, 4]})
    await table(page, 'numbers for names over numbers', 'time,1,2\n0,5,6\n1,7,8\n', {'time': [0, 1], '1': [5, 7], '2': [6, 8]})
    await table(page, 'two of one name', 'x,x\n1,2\n3,4\n', {'x': [1, 3], 'x (2)': [2, 4]})
    await table(page, 'text alone, in a .csv', 'name,town\nAda,Uppsala\nBo,Solna\n', {'name': ['Ada', 'Bo'], 'town': ['Uppsala', 'Solna']})
    got = await opened(page, 'notes.txt', b'Some notes, and then some.\nThey hold no table, of 7 rows or any.\n')
    check('words are no table', got, {'refused': f'notes.txt: It is text, and holds no table of numbers. {OPENS}'})


# ── packed, and refused ──────────────────────────────────────────────────

def zipped(files, how=zipfile.ZIP_DEFLATED):
    out = io.BytesIO()
    with zipfile.ZipFile(out, 'w', how) as z:
        for name, data in files.items():
            z.writestr(name, data)
    return out.getvalue()


BANNER = "(document.querySelector('#failureBanner.show .failure-banner-text') || {}).textContent || ''"


async def of_packed(page):
    print('\npacked')
    with open(fixture('sample-a.h5'), 'rb') as f:
        h5 = f.read()
    inside = (await opened(page, 'a.h5', h5))['holds']
    got = await opened(page, 'a.h5.gz', gzip.compress(h5))
    check('gzip: the file in it, under its own name', [got['names'], got['holds'] == inside], [['a.h5.gz'], True])
    got = await opened(page, 't.csv.gz', gzip.compress(b'a,b\n1,2\n3,4\n'))
    check('  a table too', [got['names'], got['holds']['/b']['values']], [['t.csv.gz'], [2, 4]])
    got = await opened(page, 'x.gz', gzip.compress(gzip.compress(b'a,b\n1,2\n3,4\n')))
    check('  packed twice', got['holds']['/b']['values'], [2, 4])
    deep = b'a,b\n1,2\n'
    for _ in range(6):
        deep = gzip.compress(deep)
    check('  but not without end', (await opened(page, 'x.gz', deep)).get('refused'), 'x.gz is packed more than 3 times over.')
    refused = (await opened(page, 'cut.h5.gz', gzip.compress(h5)[:3000])).get('refused', '')
    check('  cut short: said so', ('cut.h5.gz could not be unpacked' in refused, 'cut short' in refused), (True, True))
    got = await opened(page, 'one.zip', zipped({'data/': b'', 'data/a.h5': h5, '__MACOSX/data/._a.h5': b'x', '.DS_Store': b'x'}))
    check('zip: the one file in it that is data', [got['names'], got['holds'] == inside], [['one.zip · data/a.h5'], True])
    got = await opened(page, 'stored.zip', zipped({'a.h5': h5}, zipfile.ZIP_STORED))
    check('  stored as it is', got['holds'] == inside)
    got = await opened(page, 'letter.zip', zipped({'a.h5': h5, 'read me.txt': b'What this is\nand where it comes from.\n'}))
    check('  a letter beside it is not taken for data', got['names'], ['letter.zip · a.h5'])
    got = await opened(page, 'texts.zip', zipped({'b.dat': b'1 2\n3 4\n5 6\n', 'read me.txt': b'What this is\nand where it comes from.\n'}))
    check('  a table in a text is', got['names'], ['texts.zip · b.dat'])
    got = await opened(page, 'none.zip', zipped({'a.pdf': b'%PDF-1.4', 'b.exe': b'MZ'}))
    check('  none that opens: said so', got, {'refused': f'none.zip: Of the 2 files in it, none is of a kind that this page opens. {OPENS}'})
    got = await opened(page, 'book.xlsx', zipped({'[Content_Types].xml': b'<x/>', 'xl/workbook.xml': b'<x/>'}))
    check('  an Excel workbook is called one', got, {'refused': 'book.xlsx: It is an Excel workbook. A sheet of it that Excel saves as CSV opens here.'})

    # Chosen among, by the reader; read again; saved for a script
    with tempfile.TemporaryDirectory() as folder:
        at = os.path.join(folder, 'three.zip')
        with open(at, 'wb') as f:
            f.write(zipped({'a.h5': h5, 'sub/t.csv': b'time,x\n0,1\n1,2\n', 'z.npy': npy(np.arange(4.)), 'readme.pdf': b'%PDF'}))
        await page.drop([at])
        await page.until("document.querySelector('.rb-ask-choices')", 'the question')
        asked = await page.ev("document.querySelector('.rb-ask').innerText.replace(/\\s+/g, ' ')")
        check('zip of several: asked which', [w in asked for w in ('Files in three.zip', '3 that this page opens', 'a.h5', 'sub/t.csv', 'z.npy', 'readme')], [True, True, True, True, True, False])
        await page.click("[...document.querySelectorAll('.rb-ask-choices .sample-data-item')].find(e => e.innerText.includes('a.h5'))")
        await page.click('.rb-ask .url-btn-load')
        await page.until("fileOrder.length === 2 && document.querySelectorAll('.file-tab').length === 2", 'the two chosen open')
        check('  those chosen open, each as a file', await page.ev('fileOrder'), ['three.zip · sub/t.csv', 'three.zip · z.npy'])
        check('  each saved, for a script, as HDF5', await page.ev('fileOrder.map(pythonFileName)'), ['t.h5', 'z.h5'])
        check('  the archive has them open', await page.ev("openRunsOf('three.zip')"), ['sub/t.csv', 'z.npy'])
        again = await page.ev("(async () => { const b = await (await fetch('data:application/octet-stream;base64,' + %s)).arrayBuffer(); const n = await ingestFileBuffer('three.zip', b, 'test', { reopen: openRunsOf('three.zip') }); await updateTabs(true); return n; })()"
                              % json.dumps(base64.b64encode(open(at, 'rb').read()).decode()))
        check('  read again without asking', again, ['three.zip · sub/t.csv', 'three.zip · z.npy'])
        await page.ev('closeFiles(fileOrder.slice())')


async def of_others(page):
    print('\nfiles that do not open')
    says = {
        'x.hdf': (b'\x0e\x03\x13\x01' + bytes(60), 'It is an HDF4 file, an older format that shares little with HDF5 but its name. h4toh5, which The HDF Group gives away, writes it as HDF5.'),
        'x.parquet': (b'PAR1' + bytes(60), 'It is a Parquet table. In Python, pandas reads it and writes it as CSV, which opens here.'),
        'x.db': (b'SQLite format 3\0' + bytes(60), 'It is an SQLite database. A table of it saved as CSV opens here.'),
        'x.grib2': (b'GRIB' + bytes(60), 'It is a GRIB file, as weather services write. grib_to_netcdf, a part of ecCodes, writes it as NetCDF, which opens here.'),
        'x.xls': (b'\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1' + bytes(60), 'It is a file of an older Excel, Word or PowerPoint. A sheet that Excel saves as CSV opens here.'),
        'x.png': (b'\x89PNG\r\n\x1a\n' + bytes(60), f'It is a picture (PNG). {OPENS}'),
        'x.tar': (bytes(257) + b'ustar' + bytes(300), 'It is a tar archive. Unpacked, what is in it may open here.'),
        'x.h5': (bytes(range(1, 9)) * 40, f'It is of no kind this page knows. {OPENS}'),
        'page.h5': (b'<!doctype html><title>x</title>', 'Downloaded content is HTML, not an HDF5 file. The address of a page that shows a file is not the address of the file: look for a "raw" or "download" link on that page and use the address it points at.'),
        'lfs.h5': (b'version https://git-lfs.github.com/spec/v1\noid sha256:1\nsize 12\n', 'This file looks like a Git LFS pointer, not actual HDF5 binary data.'),
    }
    for name, (data, words) in says.items():
        check(name, await opened(page, name, data), {'refused': f'{name}: {words}'})
    check('empty', await opened(page, 'x.csv', b''), {'refused': 'x.csv is empty.'})

    # One read a piece at a time, whatever its name says, is looked at first
    await page.ev("localStorage.setItem('kvot-rb-lazy', 'always'), true")
    with tempfile.TemporaryDirectory() as folder:
        for name, data in (('classic.nc', netcdf(1, [('t', None)], {}, [('n', ['t'], 'h', [5, 6, 7], {})], 3)), ('new.nc', open(fixture('sample-a.h5'), 'rb').read()), ('old.hdf', says['x.hdf'][0])):
            with open(os.path.join(folder, name), 'wb') as f:
                f.write(data)
        await page.drop([os.path.join(folder, 'classic.nc'), os.path.join(folder, 'new.nc')])
        await page.until('fileOrder.length === 2 && document.querySelectorAll(".file-tab").length === 2', 'both NetCDF files open')
        check('.nc of a classic format is read whole, one of HDF5 a piece at a time', await page.ev('fileOrder.map(k => !!lazyStateOf(loadedFiles[k]))'), [False, True])
        await page.drop([os.path.join(folder, 'old.hdf')])
        await page.until(f"({BANNER}).includes('old.hdf')", 'the refusal')
        check('one that does not open is refused without being read', await page.ev(BANNER), f'old.hdf could not be opened. {says["x.hdf"][1]}')
    await page.ev("localStorage.removeItem('kvot-rb-lazy'), true")


async def main():
    async with Browser() as browser:
        async def part(what):
            page = await browser.page(before=WITHIN)
            await page.ev('waitForH5Wasm().then(() => true)')
            await what(page)
            await page.close()
        parts = {'netcdf': of_netcdf, 'numpy': of_numpy, 'tables': of_tables, 'packed': of_packed, 'others': of_others}
        for name in sys.argv[1:] or parts:
            await part(parts[name])
    return report()


if __name__ == '__main__':
    sys.exit(asyncio.run(main()))
