"""The example datasets that come with statsmodels (statsmodels.datasets).

They are part of the statsmodels package that the page loads; each carries
its own source and copyright note, which the page shows with it.
"""
import importlib
import re

import numpy as np
import pandas as pd

from .registry import api
from .util import time_format

NAMES = ['anes96', 'cancer', 'ccard', 'china_smoking', 'co2', 'committee', 'copper', 'cpunish', 'danish_data', 'elnino',
         'engel', 'fair', 'fertility', 'grunfeld', 'heart', 'interest_inflation', 'longley', 'macrodata', 'modechoice',
         'nile', 'randhie', 'scotland', 'spector', 'stackloss', 'star98', 'statecrime', 'strikes', 'sunspots']


def _mod(name):
    if name not in NAMES:
        raise KeyError(f'no statsmodels dataset {name!r}')
    return importlib.import_module(f'statsmodels.datasets.{name}')


@api('datasets.list')
def list_datasets():
    out = []
    for n in NAMES:
        try:
            m = _mod(n)
            out.append({'name': n, 'title': getattr(m, 'TITLE', n).strip(), 'short': ' '.join(str(getattr(m, 'DESCRSHORT', '')).split()),
                        'copyright': ' '.join(str(getattr(m, 'COPYRIGHT', '')).split())})
        except Exception as e:  # a dataset that fails to import is left out, not fatal
            out.append({'name': n, 'title': n, 'short': f'not available: {e}', 'copyright': ''})
    return out


def _columns(df):
    cols = []
    for c in df.columns:
        s = df[c]
        if pd.api.types.is_datetime64_any_dtype(s):
            # (milliseconds, which reach every year there is: nanoseconds end in 2262)
            t = s.dt.tz_localize(None) if s.dt.tz is not None else s
            ms = [None if none else int(v) for v, none in zip(t.to_numpy('datetime64[ms]').astype('int64'), s.isna())]
            # shown with the time of day where any of them has one
            cols.append({'name': str(c), 'dataType': 'numeric', 'format': {'kind': 'datetime' if any(x is not None and x % 86_400_000 for x in ms) else 'date'}, 'values': ms})
        elif pd.api.types.is_numeric_dtype(s):
            cols.append({'name': str(c), 'dataType': 'numeric', 'values': s.astype(float).tolist()})
        elif isinstance(s.dtype, pd.CategoricalDtype):
            vals = [None if pd.isna(x) else str(x) for x in s]
            cols.append({'name': str(c), 'dataType': 'character', 'values': vals, 'valueOrder': [str(x) for x in s.cat.categories],
                         'modelingType': 'ordinal' if s.cat.ordered else 'nominal'})
        else:
            cols.append({'name': str(c), 'dataType': 'character', 'values': [None if pd.isna(x) else str(x) for x in s]})
    return cols


@api('datasets.load')
def load(name):
    m = _mod(name)
    ds = m.load_pandas()
    df = ds.data if isinstance(getattr(ds, 'data', None), pd.DataFrame) else pd.concat([ds.endog, ds.exog], axis=1)
    df = df.reset_index() if not isinstance(df.index, pd.RangeIndex) else df
    cols = _columns(df)
    return {'name': name, 'title': getattr(m, 'TITLE', name).strip(), 'columns': cols,
            'note': ' '.join(str(getattr(m, 'DESCRSHORT', '')).split()), 'copyright': ' '.join(str(getattr(m, 'COPYRIGHT', '')).split()),
            'source': ' '.join(str(getattr(m, 'SOURCE', '')).split())}


def _stata_value_labels(data, codes):
    """Stata's value labels, {column: [[code, label], ...]}: the file read
    again with its labels applied, each row's code paired with its label
    (public pandas only; a code without a label keeps its number)."""
    import io
    try:
        with pd.io.stata.StataReader(io.BytesIO(data)) as rd:
            cat = rd.read(convert_categoricals=True, order_categoricals=False)
    except Exception:  # labels that pandas cannot apply (not unique): the codes alone
        return {}
    out = {}
    for c in cat.columns:
        s = cat[c]
        if c not in codes.columns or not isinstance(s.dtype, pd.CategoricalDtype):
            continue
        pairs = {}
        for code, lab in zip(codes[c].to_numpy(), s.to_numpy()):
            if isinstance(lab, str) and not pd.isna(code):
                pairs.setdefault(float(code), lab)
        if pairs:
            out[str(c)] = [[k, v] for k, v in sorted(pairs.items())]
    return out


def _sas(data):
    """A .sas7bdat as (data frame, {column: label}, the columns shown as
    times). It says how it writes its letters; Latin-1 is for a file that
    says something Python does not know, or not the truth."""
    import io
    from .xport import bare, timed
    clock = lambda fmt: timed(fmt) or bare(fmt) == 'TOD'  # noqa: E731
    text = lambda b: (b.decode('latin-1') if isinstance(b, bytes) else str(b or '')).strip()  # noqa: E731
    for encoding in ('infer', 'latin-1'):
        try:
            with pd.read_sas(io.BytesIO(data), format='sas7bdat', encoding=encoding, iterator=True) as rd:
                df = rd.read()
                try:        # (the columns' labels and formats, where this pandas keeps them)
                    return df, {text(c.name): text(c.label) for c in rd.columns}, {text(c.name) for c in rd.columns if clock(text(c.format))}
                except Exception:
                    return df, {}, set()
        except (UnicodeDecodeError, LookupError):       # not that, or an encoding Python does not have
            continue
    raise ValueError('the text in the file could not be read')


DAY_ONE = -315_619_200_000      # 1 January 1960, where Stata's clock and SAS's begin, in milliseconds since 1970

# Stata's formats of a date and time that show the time alone: %tcHH:MM:SS, %tcHh:MM_am
STATA_CLOCK = re.compile(r'%-?\d*t[cC](?:HH|Hh|hH|hh|MM|mm|SS|ss|\.s{1,3}|[aA]\.?[mM]\.?|[.,:/\\_+-]|!.)+')


def _clock(c):
    """A column whose format in the file shows times: seconds after midnight.
    Stata has no other kind than a date and time, and SAS's TOD. shows the
    time of either: a date and time is a time of day only when all of the
    column is on the first day of their clocks."""
    if c['dataType'] != 'numeric':
        return
    if c.get('format'):
        if not all(v is None or 0 <= v - DAY_ONE < 86_400_000 for v in c['values']) or all(v is None for v in c['values']):
            return
        c['values'] = [None if v is None else (v - DAY_ONE) / 1000 for v in c['values']]
    c['format'] = time_format(c['values'])


@api('datasets.read_file')
def read_file(name, data):
    """A Stata (.dta) or SAS (.sas7bdat) file, read by pandas, a SAS transport
    file (.xpt, xport.py) or a JMP data table (.jmp, jmp.py). Stata's value
    labels become the Value Labels property of their numeric column, which
    keeps the codes (nominal, its levels in coded order), as JMP opens a
    labelled file; the variables' labels become the columns' notes; dates stay
    dates, and times of day seconds after midnight, shown as times. The first
    data set of a file that holds several is the answer, with the others in
    `more`, each by its own name."""
    import io
    lower = name.lower()
    stem = name.rsplit('.', 1)[0]
    if lower.endswith('.jmp'):
        from . import jmp
        return jmp.read(name, data)
    if lower.endswith('.xpt'):
        from . import xport
        first, *more = xport.read(data)
        return {**first, 'more': more} if more else {**first, 'name': stem}
    buf = io.BytesIO(data)
    notes = ''
    vlabels, clocks = {}, set()
    if lower.endswith('.dta'):
        with pd.io.stata.StataReader(buf) as rd:
            df = rd.read(convert_categoricals=False)
            try:
                notes = rd.data_label or ''
                labels = rd.variable_labels()
            except Exception:
                labels = {}
            # (where this pandas keeps the columns' formats)
            clocks = {n for n, f in zip(getattr(rd, '_varlist', ()), getattr(rd, '_fmtlist', ())) if STATA_CLOCK.fullmatch(f)}
        buf.seek(0)
        # Whether the codes' order means anything is the user's call
        # (Column Info), so nominal.
        vlabels = _stata_value_labels(data, df)
    elif lower.endswith('.sas7bdat'):
        df, labels, clocks = _sas(data)
    else:
        raise ValueError(f'not a Stata, SAS or JMP file: {name}')
    df = df.reset_index(drop=True)
    cols = _columns(df)
    for c in cols:
        if c['name'] in clocks:
            _clock(c)
        if labels.get(c['name']):
            c['notes'] = labels[c['name']]
        if vlabels.get(c['name']) and c['dataType'] == 'numeric':
            c['valueLabels'] = vlabels[c['name']]
            c['modelingType'] = 'nominal'
    return {'name': stem, 'columns': cols, 'note': notes, 'rows': int(len(df))}
