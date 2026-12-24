#!/usr/bin/env python3
"""SAS transport files (.xpt, smui/py/smui/xport.py), written byte by byte
(made_files.py) after SAS's own descriptions of version 5 and version 8: names,
labels long and short, letters in UTF-8 and in Windows' set, numbers of every
width, zeros and missing values, dates, times, several data sets in one file,
last rows with nothing but blanks, and files that are cut, damaged or something
else.

    python3 smui/tests/test_xport.py
"""
import json
import random
import sys

from backend import Checks
from made_files import xpt
from smui import registry

check = Checks()


def read(data):
    r = json.loads(registry.dispatch_bytes('datasets.read_file', json.dumps({'name': 'prov.xpt'}), data))
    return [r] + r.get('more', [])


def said(data):
    try:
        read(data)
        return 'no error'
    except Exception as e:
        return str(e)


COLS = [('SITE', 'Where', '', 8, ['Malmö', 'Åre', '']), ('X', 'Concentration', 'BEST', 'n', [0, -118.625, None]), ('D', '', 'DATE', 'n', [24107, None, -400000]),
        ('T', 'Taken', 'DATETIME', 'n', [2082880200, 0, None]), ('C', 'Begun', 'TIME', 'n', [30600, 0, None])]
WANT = [
    {'name': 'SITE', 'dataType': 'character', 'values': ['Malmö', 'Åre', None], 'notes': 'Where'},
    {'name': 'X', 'dataType': 'numeric', 'values': [0, -118.625, None], 'notes': 'Concentration'},
    {'name': 'D', 'dataType': 'numeric', 'format': {'kind': 'date'}, 'values': [(24107 - 3653) * 86400000, None, (-400000 - 3653) * 86400000]},
    {'name': 'T', 'dataType': 'numeric', 'format': {'kind': 'datetime'}, 'values': [(2082880200 - 315619200) * 1000, -315619200000, None], 'notes': 'Taken'},
    {'name': 'C', 'dataType': 'numeric', 'format': {'kind': 'time', 'short': True}, 'values': [30600, 0, None], 'notes': 'Begun'}]
for version in (5, 8):
    for encoding in ('utf-8', 'cp1252'):
        r = read(xpt(('PROV', 'Ett försök', COLS), encoding=encoding, version=version))
        check(f'version {version} in {encoding}: named as the file, the data set\'s label in the notes', [(s['name'], s['note'], s['rows']) for s in r], [('prov', 'Ett försök', 3)])
        check('... letters, numbers, a zero, dates of any year, times, labels', r[0]['columns'], WANT)

# what version 8 has more of
long = 'En lång beskrivning, som är längre än de fyrtio tecken en post har plats för'
r = read(xpt(('EN_TABELL_MED_LANGT_NAMN', '', [('concentration_in_the_well', long, '', 'n', [1.5]), ('SHORT', 'kort', '', 3, ['abc'])]), version=8))
check('version 8: a long name and a long label', [(c['name'], c['notes'], c['values']) for c in r[0]['columns']], [('concentration_in_the_well', long, [1.5]), ('SHORT', 'kort', ['abc'])])
r = read(xpt(('T', '', [('WHEN', long, 'NLDATMYMDW', 'n', [315619200]), ('X', 'kort', 'BEST', 'n', [2])]), version=8))
check('... and a display format with a long name', [(c['name'], c['notes'], c.get('format'), c['values']) for c in r[0]['columns']], [('WHEN', long, {'kind': 'datetime'}, [0]), ('X', 'kort', None, [2])])
r = read(xpt(('A', '', [('X', 'å' * 30, '', 'n', [1])])))
check('version 5 cuts a label at forty bytes: what is left of a letter does not make a mess of all the others', r[0]['columns'][0]['notes'], 'å' * 20)

# times: seconds, shown as times, with the seconds and decimals that they have
times = lambda fmt, values: [(c.get('format'), c['values']) for c in read(xpt(('A', '', [('T', '', fmt, 'n', values)])))[0]['columns']][0]  # noqa: E731
check('times with seconds, with tenths, over a day long', [times('TIME', v)[0] for v in ([30600, 30605], [30600.5, None], [90000, 60])],
      [{'kind': 'time', 'digits': 0}, {'kind': 'time', 'digits': 1}, {'kind': 'time', 'short': True}])
check('HHMM. shows a time, and so does TOD. when no value is past the first day', [times(f, [30600, None]) for f in ('HHMM', 'TOD')], [({'kind': 'time', 'short': True}, [30600, None])] * 2)
check('... else the time of a date and time, which stays one', times('TOD', [2082880200, 0]), ({'kind': 'datetime'}, [(2082880200 - 315619200) * 1000, -315619200000]))
check('... a column of nothing says nothing of times', times('TOD', [None, None]), ({'kind': 'datetime'}, [None, None]))

# numbers
values = [1.0, -1.0, 0.1, 1 / 3, 1e-70, -7.2e75, 123456789.125, 2.0 ** 52 + 1]
check('numbers to the last digit', read(xpt(('A', '', [('X', '', '', 'n', values)])))[0]['columns'][0]['values'], values)
check('... kept in three bytes: whole numbers up to 8,192, as SAS says', read(xpt(('A', '', [('X', '', '', 'n3', [0, 1, -8192, 4095, None])])))[0]['columns'][0]['values'], [0, 1, -8192, 4095, None])
check('missing values of every letter', read(xpt(('A', '', [('X', '', '', 'n', ['.', '_', 'A', 'Z', 5])])))[0]['columns'][0]['values'], [None, None, None, None, 5])
check('a number too large for a date is none', read(xpt(('A', '', [('X', '', 'MMDDYY', 'n', [0, 1e12])])))[0]['columns'][0]['values'], [-3653 * 86400000, None])

# how many rows: blanks fill the last card, and may be texts as well
for version in (5, 8):
    r = read(xpt(('A', '', [('X', '', '', 'n', [1, 2, 3, 4]), ('S', '', '', 16, ['a', '', '', ''])]), version=version))
    check(f'version {version}: rows that end with blank texts are rows', [c['values'] for c in r[0]['columns']], [[1, 2, 3, 4], ['a', None, None, None]])
check('of texts alone: the blank rows the card has no need of', [len(read(xpt(('A', '', [('S', '', '', 8, ['a'] + [''] * n)])))[0]['columns'][0]['values']) for n in (0, 3, 9, 12)], [1, 1, 1, 11])
check('... unless version 8 says how many', read(xpt(('A', '', [('S', '', '', 8, ['a', '', ''])]), version=8))[0]['columns'][0]['values'], ['a', None, None])
check('... which it need not', read(xpt(('A', '', [('S', '', '', 8, ['a', 'b', 'c'])]), version=8, counted=False))[0]['columns'][0]['values'], ['a', 'b', 'c'])
r, bad = random.Random(3), []
for k in range(200):
    n, w = r.randint(0, 25), r.randint(1, 130)
    t = [('N', '', '', 'n', [float(i) for i in range(n)]), ('S', '', '', w, [r.choice(['', 'x' * r.randint(1, w)]) for _ in range(n)])]
    got = read(xpt(('A', '', t), version=r.choice([5, 8])))[0]['columns']
    if [c['values'] for c in got] != [t[0][4], [v or None for v in t[1][4]]]:
        bad.append((n, w))
check('200 random files: every row, of any width', bad, [])

# several data sets in one file
r = read(xpt(('FIRST', 'the first', COLS[:2]), ('NONE', '', []), ('EMPTY', '', [('X', '', '', 'n', [])]), ('LAST', '', COLS[1:3])))
check('several data sets: each by its own name; one without variables is left out', [(s['name'], s['note'], s['rows'], [c['name'] for c in s['columns']]) for s in r],
      [('FIRST', 'the first', 3, ['SITE', 'X']), ('EMPTY', '', 0, ['X']), ('LAST', '', 3, ['X', 'D'])])
check('... none has rows of another', [r[0]['columns'], r[2]['columns']], [WANT[:2], WANT[1:3]])

# files that are not whole, or not this
b = xpt(('A', '', [('X', '', '', 'n', list(range(100)))]))
r = read(b[:-85])
check('a file that is cut: the rows that are there, and a word of it', (r[0]['rows'], r[0]['note']), (89, 'The file ends in the middle of a row, and may have been cut: 89 rows were read'))
check('cut in its head', said(b[:700]), 'the file is damaged, or not all of it is there')
check('no data set', said(b[:240]), 'the file has no data set')
check('something else', said(b'a;b\n1;2\n'), 'not a SAS transport file: it does not begin as one')
check('what PROC CPORT writes', said(b'**COMPRESSED** **COMPRESSED** **COMPRESSED** **COMPRESSED** **COMPRESSED********'), 'written by SAS\'s PROC CPORT, in a form that only SAS reads; write it with the XPORT engine')
odd = {}
base = [xpt(('PROV', 'Ett försök', COLS), ('MORE', '', COLS[:3]), version=v) for v in (5, 8)]
for k in range(600):
    g = random.Random(k)
    b = bytearray(g.choice(base))
    for _ in range(g.randint(1, 5)):
        b[g.randrange(len(b))] = g.randrange(256)
    try:
        read(bytes(b if k % 3 else b[:g.randrange(len(b))]))
    except ValueError:
        pass
    except Exception as e:
        odd[k] = repr(e)
check('600 damaged files: a table, or words', odd, {})

sys.exit(check.done())
