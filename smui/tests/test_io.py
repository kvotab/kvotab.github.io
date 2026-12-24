#!/usr/bin/env python3
"""Reading foreign files in the engine (datasets.read_file): a Stata file
written here by pandas, with value labels and variable labels, comes back
as the page's columns (value labels as the Value Labels property of the
coded column, as JMP opens a labelled file); the encoding a .sas7bdat is asked
to be read in; Stata's and SAS's times of day; and the statsmodels datasets
list and load.

    python3 smui/tests/test_io.py
"""
import io
import json
import sys

import numpy as np
import pandas as pd

from backend import Checks, call
from smui import registry

check = Checks()
rng = np.random.default_rng(7)
df = pd.DataFrame({
    'x': rng.normal(size=12),
    'n': np.arange(12, dtype='int16'),
    'grade': pd.Categorical(rng.choice(['low', 'mid', 'high'], 12), categories=['low', 'mid', 'high'], ordered=True),
    'name': [f'r{i}' for i in range(12)],
})
df.loc[3, 'x'] = np.nan
buf = io.BytesIO()
df.to_stata(buf, write_index=False, variable_labels={'x': 'a normal draw'}, data_label='made by the test')
r = json.loads(registry.dispatch_bytes('datasets.read_file', json.dumps({'name': 'demo.dta'}), buf.getvalue()))
cols = {c['name']: c for c in r['columns']}
check('the columns', list(cols), ['x', 'n', 'grade', 'name'])
check('numbers with a missing value', (cols['x']['values'][3], round(cols['x']['values'][0], 12)), (None, round(float(df.x[0]), 12)))
# value labels: the codes stay the values (pandas writes a Categorical's codes, 0, 1, 2), their labels the Value Labels property, nominal
codes_ = df['grade'].cat.codes.astype(float).tolist()
check('value labels: the column keeps its codes, numeric and nominal', (cols['grade']['dataType'], cols['grade']['modelingType'], cols['grade']['values']), ('numeric', 'nominal', codes_))
check('... and the labels are its Value Labels, in coded order', cols['grade']['valueLabels'], [[0.0, 'low'], [1.0, 'mid'], [2.0, 'high']])
# a partly labelled column: a code without a label keeps its number and no label
part = pd.DataFrame({'q': [1, 2, 3, 9, 1]})
buf2 = io.BytesIO()
part.to_stata(buf2, write_index=False, value_labels={'q': {1: 'agree', 2: 'neutral', 3: 'disagree'}})
r2 = json.loads(registry.dispatch_bytes('datasets.read_file', json.dumps({'name': 'part.dta'}), buf2.getvalue()))
q_ = r2['columns'][0]
check('a code without a label (9) keeps its number and gets none', (q_['values'], q_['valueLabels']), ([1.0, 2.0, 3.0, 9.0, 1.0], [[1.0, 'agree'], [2.0, 'neutral'], [3.0, 'disagree']]))
check('variable label as the column notes', cols['x'].get('notes'), 'a normal draw')
check('data label as the table note', r['note'], 'made by the test')
check('the name without the extension', r['name'], 'demo')
# dates of a day are shown as dates, those with a time of day with it; years far away are no trouble
buf = io.BytesIO()
pd.DataFrame({'t': pd.to_datetime(['2025-01-01 08:30', None]), 'd': pd.to_datetime(['2025-01-01', None])}).to_stata(buf, write_index=False, convert_dates={'t': 'tc', 'd': 'td'})
r = json.loads(registry.dispatch_bytes('datasets.read_file', json.dumps({'name': 'dates.dta'}), buf.getvalue()))
check('a date with a time of day is shown with it, a day without', [(c['format'], c['values']) for c in r['columns']], [({'kind': 'datetime'}, [1735720200000, None]), ({'kind': 'date'}, [1735689600000, None])])
# a time of day in Stata is a date and time on its first day, shown without the day. (pandas writes %tc: the format is put in)
def clock_file(times, fmt):
    buf = io.BytesIO()
    pd.DataFrame({'t': pd.to_datetime(times, format='ISO8601'), 'n': [1.0, 2.0]}).to_stata(buf, write_index=False, convert_dates={'t': 'tc'}, variable_labels={'t': 'opens'})
    assert buf.getvalue().count(b'%tc' + bytes(46)) == 1
    return buf.getvalue().replace(b'%tc' + bytes(46), fmt.encode().ljust(49, bytes(1)))


def clock_read(times, fmt):
    c = json.loads(registry.dispatch_bytes('datasets.read_file', json.dumps({'name': 'clock.dta'}), clock_file(times, fmt)))['columns'][0]
    return c['format'], c['values'], c['notes']


day_one = ['1960-01-01 08:30', '1960-01-01 17:45:10']
check('Stata\'s %tcHH:MM:SS on the first day: times of day, in seconds after midnight', clock_read(day_one, '%tcHH:MM:SS'), ({'kind': 'time', 'digits': 0}, [30600, 63910], 'opens'))
check('... and %tcHh:MM_am, with a missing one', clock_read([day_one[0], None], '%tcHh:MM_am'), ({'kind': 'time', 'short': True}, [30600, None], 'opens'))
check('... midnight too', clock_read(['1960-01-01', None], '%tcHH:MM'), ({'kind': 'time', 'short': True}, [0, None], 'opens'))
check('... on another day it is the time of a date, which stays one', clock_read(['2025-01-01 08:30', None], '%tcHH:MM'), ({'kind': 'datetime'}, [1735720200000, None], 'opens'))
check('... and shown with its day, the first day is a day', [clock_read(day_one, f)[0] for f in ('%tc', '%tcDDmonCCYY_HH:MM')], [{'kind': 'datetime'}] * 2)

try:
    registry.dispatch_bytes('datasets.read_file', json.dumps({'name': 'x.sav'}), b'')
    check('an unknown type is refused', False, True)
except ValueError:
    check('an unknown type is refused', True, True)

# (no program here writes a .sas7bdat: what is asked of pandas for one)
asked, real = [], pd.read_sas
pd.read_sas = lambda b, format, encoding, iterator: (asked.append(encoding), real(b, format=format, encoding=encoding, iterator=iterator))[1]
try:
    registry.dispatch_bytes('datasets.read_file', json.dumps({'name': 'x.sas7bdat'}), bytes(2000))
except Exception:
    pass
finally:
    pd.read_sas = real
check('a .sas7bdat is read in the encoding it says it has', asked[:1], ['infer'])


class Sas:
    """What pandas gives for a .sas7bdat: a frame, and its columns with their labels and formats (bytes, in some versions)."""
    class Column:
        def __init__(self, name, label, fmt):
            self.name, self.label, self.format = name, label, fmt
    columns = [Column('begun', b'Begun', b'TIME8.'), Column('at', 'At', 'TOD5.'), Column('when', '', 'TOD5.'), Column('n', '', 'BEST12.')]
    __enter__ = lambda self: self  # noqa: E731
    __exit__ = lambda self, *a: None  # noqa: E731
    read = lambda self: pd.DataFrame({'begun': [30600.0, None], 'at': pd.to_datetime(['1960-01-01 08:30:05', None]), 'when': pd.to_datetime(['2025-01-01 08:30', None]), 'n': [1.0, 2.0]})  # noqa: E731


pd.read_sas = lambda *a, **k: Sas()
try:
    r = json.loads(registry.dispatch_bytes('datasets.read_file', json.dumps({'name': 'x.sas7bdat'}), b''))
finally:
    pd.read_sas = real
check('a .sas7bdat: TIME. and TOD. as times, the time of a date and time as that', [(c['name'], c.get('format'), c['values'][0], c.get('notes')) for c in r['columns']],
      [('begun', {'kind': 'time', 'short': True}, 30600, 'Begun'), ('at', {'kind': 'time', 'digits': 0}, 30605, 'At'), ('when', {'kind': 'datetime'}, 1735720200000, None), ('n', None, 1, None)])
lst = call('datasets.list')
check('statsmodels datasets listed', len(lst) >= 20 and all('title' in d for d in lst), True)
lon = call('datasets.load', name='longley')
check('longley loads', (lon['columns'][0]['name'], len(lon['columns'][0]['values'])), ('TOTEMP', 16))
sys.exit(check.done())
