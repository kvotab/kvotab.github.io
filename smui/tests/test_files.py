#!/usr/bin/env python3
"""The files the engine reads with packages of their own (smui/py/smui/files.py):
the sheets of .xls and .ods workbooks as rows of texts, by python-calamine;
Parquet, Feather and Arrow files as columns, by pyarrow: every type of column,
the levels of a dictionary, pandas' index, what the page cannot hold to the
last digit, and files that are damaged or something else. The parts whose
package is not installed are left out, and say so.

    python3 smui/tests/test_files.py
"""
import datetime as dt
import decimal
import importlib.util
import io
import json
import sys

import pandas as pd

from backend import Checks
from made_files import PARQUET, XLS, ods
from smui import registry

check = Checks()
have = lambda name: importlib.util.find_spec(name) is not None  # noqa: E731


def read(fn, name, data):
    return json.loads(registry.dispatch_bytes(fn, json.dumps({'name': name}), data))


def said(fn, name, data):
    try:
        read(fn, name, data)
        return 'no error'
    except Exception as e:
        return str(e)


check('what each needs is known before it is called', [json.loads(registry.packages_for(f)) for f in ('files.workbook', 'files.arrow', 'datasets.read_file')], [['python-calamine'], ['pyarrow'], []])

if have('python_calamine'):
    r = read('files.workbook', 'prov.xls', XLS)
    check('.xls: the sheets by their names, the empty one too', [(s['name'], len(s['rows'])) for s in r['sheets']], [('Prov', 6), ('Tomt', 0), ('Koder', 3)])
    rows = r['sheets'][0]['rows']
    check('the title, the empty line and the names stand where they do', [rows[0][0], rows[1], rows[2]], ['Made-up samples, for the tests of smui.html', [''] * 7, ['plats', 'dag', 'stund', 'halt', 'andel', 'godkänd', 'klocka']])
    check('cells: a text, a day, a day and time, numbers, true or false, a time of day', rows[3:], [
        ['Malmö', '2025-12-01', '2025-12-01 08:30:00', '1.25', '0.1', 'TRUE', '08:30:00'],
        ['Åre', '2025-12-02', '2025-12-02 09:00:00', '0.001', '0.25', 'FALSE', '09:00:00'],
        ['Hjo', '2025-12-03', '2025-12-03 23:59:59', '12', '1', 'TRUE', '23:59:59']])
    r = read('files.workbook', 'prov.ods', ods({'Blad <1>': [['a', 'b', 'c'], [1, 'å & ä', dt.date(2025, 1, 2)], [0.1, None, dt.datetime(2025, 1, 2, 3, 4, 5)], [True, dt.time(1, 2, 3), 1e22]]}))
    check('.ods: the same', r['sheets'], [{'name': 'Blad <1>', 'rows': [['a', 'b', 'c'], ['1', 'å & ä', '2025-01-02'], ['0.1', '', '2025-01-02 03:04:05'], ['TRUE', '01:02:03', '1e+22']]}])
    r = read('files.workbook', 'far.ods', ods({'Far': [[None], [None, None], [None, 'a'], [None, 1]], 'Clock': [['t'], [dt.time(8, 30, 0, 250000)]]}))
    check('a sheet whose table begins further in keeps the empty rows and columns before it', r['sheets'][0]['rows'], [['', ''], ['', ''], ['', 'a'], ['', '1']])
    check('a time of day with parts of a second', r['sheets'][1]['rows'][1], ['08:30:00.250'])
    check('something else is no workbook', said('files.workbook', 'x.xls', b'a;b\n1;2\n').startswith('the workbook could not be read: '), True)
    check('a locked one says so', said('files.workbook', 'x.xlsx', b'\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1' + bytes(600) + 'EncryptedPackage'.encode('utf-16-le') + bytes(600)), 'the workbook is locked with a password; save it without one')
else:
    print('      python-calamine is not here: the workbooks are not tested')

if have('pyarrow'):
    import pyarrow as pa
    import pyarrow.feather as feather
    import pyarrow.parquet as pq
    day, later = dt.date(2025, 1, 1), dt.date(1969, 12, 31)
    C = {
        'i': (pa.array([1, None, 3]), {'dataType': 'numeric', 'values': [1, None, 3], 'notes': 'heltal'}),
        'small': (pa.array([1, 2, 255], pa.uint8()), {'dataType': 'numeric', 'values': [1, 2, 255]}),
        'id': (pa.array([1, 2**60 + 1, None]), {'dataType': 'character', 'values': ['1', '1152921504606846977', None]}),
        'x': (pa.array([0.1, None, float('nan')]), {'dataType': 'numeric', 'values': [0.1, None, None]}),
        'inf': (pa.array([float('inf'), -1.5, None]), {'dataType': 'numeric', 'values': [None, -1.5, None]}),
        'half': (pa.array([1.5, 0.25, None], pa.float32()), {'dataType': 'numeric', 'values': [1.5, 0.25, None]}),
        'price': (pa.array([decimal.Decimal('1.25'), None, decimal.Decimal('3.50')]), {'dataType': 'numeric', 'values': [1.25, None, 3.5]}),
        'ok': (pa.array([True, None, False]), {'dataType': 'numeric', 'modelingType': 'nominal', 'values': [1, None, 0], 'valueLabels': [[0, 'False'], [1, 'True']]}),
        'text': (pa.array(['å', '', None]), {'dataType': 'character', 'values': ['å', '', None]}),
        'day': (pa.array([day, None, later]), {'dataType': 'numeric', 'format': {'kind': 'date'}, 'values': [1735689600000, None, -86400000]}),
        'day64': (pa.array([day, None, later], pa.date64()), {'dataType': 'numeric', 'format': {'kind': 'date'}, 'values': [1735689600000, None, -86400000]}),
        'midnights': (pa.array([dt.datetime(2025, 1, 1), None, dt.datetime(1960, 1, 2)], pa.timestamp('s')), {'dataType': 'numeric', 'format': {'kind': 'date'}, 'values': [1735689600000, None, -315532800000]}),
        'when': (pa.array([dt.datetime(2025, 1, 1, 8, 30), None, dt.datetime(2025, 1, 2)], pa.timestamp('us')), {'dataType': 'numeric', 'format': {'kind': 'datetime'}, 'values': [1735720200000, None, 1735776000000]}),
        'there': (pa.array([dt.datetime(2025, 7, 1, 8, 30), None, dt.datetime(2025, 1, 2)], pa.timestamp('ns', tz='Europe/Stockholm')), {'dataType': 'numeric', 'format': {'kind': 'datetime'}, 'values': [1751365800000, None, 1735779600000], 'notes': 'Times in Europe/Stockholm'}),
        'clock': (pa.array([dt.time(8, 30), None, dt.time(23, 59, 59)], pa.time32('ms')), {'dataType': 'numeric', 'values': [30600, None, 86399], 'format': {'kind': 'time', 'digits': 0}}),
        'opens': (pa.array([dt.time(8, 30), None, dt.time(17, 0)], pa.time64('ns')), {'dataType': 'numeric', 'values': [30600, None, 61200], 'format': {'kind': 'time', 'short': True}}),
        'took': (pa.array([dt.timedelta(hours=1), None, dt.timedelta(milliseconds=1500)]), {'dataType': 'numeric', 'values': [3600, None, 1.5], 'format': {'kind': 'time', 'digits': 1}}),
        'reaction': (pa.array([dt.timedelta(milliseconds=250), None, dt.timedelta(milliseconds=1500)]), {'dataType': 'numeric', 'values': [0.25, None, 1.5], 'notes': 'A duration, in seconds'}),
        'level': (pa.array(['low', 'high', None]).dictionary_encode(), {'dataType': 'character', 'modelingType': 'nominal', 'values': ['low', 'high', None], 'valueOrder': ['low', 'high']}),
        'list': (pa.array([[1, 2], None, []]), {'dataType': 'character', 'values': ['[1, 2]', None, '[]']}),
        'record': (pa.array([{'a': 1, 'b': day}, None, {'a': 2, 'b': None}]), {'dataType': 'character', 'values': ['{"a": 1, "b": "2025-01-01"}', None, '{"a": 2, "b": null}']}),
        'bytes': (pa.array([b'ab', None, b'\xff']), {'dataType': 'character', 'values': ['6162', None, 'ff']}),
        'nothing': (pa.nulls(3), {'dataType': 'character', 'values': [None, None, None]}),
    }
    t = pa.table({k: v[0] for k, v in C.items()})
    t = t.set_column(0, pa.field('i', pa.int64(), metadata={b'description': b'heltal'}), t.column(0))
    want = [{'name': k, **v[1]} for k, v in C.items()]
    out = io.BytesIO()
    pq.write_table(t, out)
    got = read('files.arrow', 'prov.parquet', out.getvalue())
    check('the name without its ending, and the rows', (got['name'], got['rows']), ('prov', 3))
    for g, w in zip(got['columns'], want):
        check(f'a Parquet column of {C[w["name"]][0].type}', g, w)
    for how in ('zstd', 'gzip', 'brotli', 'lz4', 'none'):
        out = io.BytesIO()
        pq.write_table(t, out, compression=how, row_group_size=2)
        check(f'packed by {how}, in two groups of rows: the same', read('files.arrow', 'prov.parquet', out.getvalue())['columns'], want)
    out = io.BytesIO()
    feather.write_feather(t, out)
    check('Feather: the same', read('files.arrow', 'prov.feather', out.getvalue())['columns'], want)
    out = io.BytesIO()
    with pa.ipc.new_stream(out, t.schema) as w:
        w.write_table(t)
    check('an Arrow stream: the same', read('files.arrow', 'prov.arrow', out.getvalue())['columns'], want)

    out = io.BytesIO()
    feather.write_feather(pa.table({'a': pa.array([1, None]), 's': pa.array(['å', 'b'])}), out, version=1)
    check('Feather of its first version', [c['values'] for c in read('files.arrow', 'old.feather', out.getvalue())['columns']], [[1, None], ['å', 'b']])
    out = io.BytesIO()
    pq.write_table(pa.table({'most': pa.array([2**53, -2**53]), 'more': pa.array([2**53 + 1, 1]), 'less': pa.array([-2**53 - 1, 1]), 'fine': pa.array([1735720200123456789, None], pa.timestamp('ns')), 'nest': pa.array([['å'], None])}), out)
    check('whole numbers to 2^53 are numbers, a longer one makes its column text; parts of a millisecond are left out; letters in a list', [c['values'] for c in read('files.arrow', 'edge.parquet', out.getvalue())['columns']],
          [[2**53, -2**53], ['9007199254740993', '1'], ['-9007199254740993', '1'], [1735720200123, None], ['["å"]', None]])

    def parquet(df):
        b = io.BytesIO()
        df.to_parquet(b)
        return [(c['name'], c.get('modelingType'), c.get('valueOrder'), c['values']) for c in read('files.arrow', 'x.parquet', b.getvalue())['columns']]
    check('pandas: an ordered category is ordinal; a named index comes first, as a column', parquet(pd.DataFrame({'x': pd.Categorical(['a', 'b'], categories=['b', 'a'], ordered=True), 'n': pd.array([1, None], dtype='Int64')}, index=pd.Index(['r1', 'r2'], name='rad'))),
          [('rad', None, None, ['r1', 'r2']), ('x', 'ordinal', ['b', 'a'], ['a', 'b']), ('n', None, None, [1, None])])
    check('... one that only numbers the rows does not come, another without a name is index', [parquet(pd.DataFrame({'n': [4, 5]})), parquet(pd.DataFrame({'n': [4, 5]}, index=[7, 9]))], [[('n', None, None, [4, 5])], [('index', None, None, [7, 9]), ('n', None, None, [4, 5])]])
    got = read('files.arrow', 'made.parquet', PARQUET)
    check('the file the page\'s test opens', [(c['name'], c['values']) for c in got['columns']], [('plats', ['Malmö', 'Åre', None]), ('halt', [1.25, None, 12]), ('antal', [1, 2, 3]), ('id', ['1152921504606846977', '1152921504606846978', '5']), ('dag', [1764547200000, 1764633600000, None]), ('ok', [1, 0, None]), ('djup', ['ytan', 'botten', 'ytan'])])
    check('a file that is cut off is damaged', said('files.arrow', 'x.parquet', b'PAR1' + bytes(40) + b'PAR1').startswith('the file is damaged, or not all of it is there: '), True)
    check('something else is neither', said('files.arrow', 'x.parquet', b'a;b\n1;2\n'), 'not a Parquet or an Arrow file: it does not begin as one')
else:
    print('      pyarrow is not here: Parquet and Arrow are not tested')

sys.exit(check.done())
