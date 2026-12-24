"""Files read by packages that are loaded when the first such file comes:
the older and the other workbooks (.xls, .xlsb, .ods) by python-calamine,
Apache Parquet and Arrow (.parquet, .feather, .arrow) by pyarrow.

The page makes the tables. A workbook's sheets go to it as rows of texts, as
its own reader of .xlsx files has them (smui-io.js), so that names, units,
numbers and dates are found in the same way; an Arrow table goes as columns,
as datasets.read_file gives them, since it says itself what each column is.
"""
import datetime as dt
import io
import json
import math

from .registry import api
from .util import length_format, time_format

MOST_CELLS = 10_000_000          # of a sheet, as smui-io.js reads of an .xlsx file's
DAY = 86_400_000                 # milliseconds


def _clock(seconds):
    """Hours, minutes and seconds: 8:30:00 as 08:30:00, a day and a half as 36:00:00."""
    s = abs(seconds)
    whole = int(s)
    part = f'{s - whole:.3f}'[1:] if s != whole else ''
    return f'{"-" if seconds < 0 else ""}{whole // 3600:02d}:{whole // 60 % 60:02d}:{whole % 60:02d}{part}'


def _cell(v):
    """A cell as the text that stands for it: a number with a point, a day
    as 2025-12-31, TRUE and FALSE."""
    if v is None or v == '':
        return ''
    if isinstance(v, bool):
        return 'TRUE' if v else 'FALSE'
    if isinstance(v, float):
        return str(int(v)) if v.is_integer() and abs(v) < 1e15 else repr(v)
    if isinstance(v, dt.datetime):
        if v.time() == dt.time():
            return v.date().isoformat()
        return v.isoformat(sep=' ', timespec='milliseconds' if v.microsecond else 'seconds')
    if isinstance(v, dt.time):
        return _clock(v.hour * 3600 + v.minute * 60 + v.second + v.microsecond / 1e6)
    if isinstance(v, dt.timedelta):
        return _clock(v.total_seconds())
    if isinstance(v, dt.date):
        return v.isoformat()
    return str(v)


@api('files.workbook', packages=['python-calamine'])
def workbook(name, data):
    """The sheets of an .xls, .xlsb or .ods workbook: {'sheets': [{'name',
    'rows'}], 'notRead': [what is said of a sheet that is too large]}."""
    from python_calamine import CalamineWorkbook
    try:
        book = CalamineWorkbook.from_filelike(io.BytesIO(data))
    except Exception as e:
        # (a locked .xlsx is an old file with the new one in it, enciphered)
        if 'assword' in str(e) or 'EncryptedPackage'.encode('utf-16-le') in data:
            raise ValueError('the workbook is locked with a password; save it without one') from None
        raise ValueError(f'the workbook could not be read: {e}') from None
    sheets, not_read = [], []
    for title in [m.name for m in book.sheets_metadata if 'WorkSheet' in str(m.typ)]:       # (no chart's sheet)
        try:
            sheet = book.get_sheet_by_name(title)
        except Exception as e:
            not_read.append(f'sheet {title}: {e}')
            continue
        end = sheet.end or (-1, -1)
        if (end[0] + 1) * (end[1] + 1) > MOST_CELLS:
            not_read.append(f'sheet {title}: its values reach row {end[0] + 1:,} and column {end[1] + 1:,}, more cells than the {MOST_CELLS:,} this reads')
            continue
        sheets.append({'name': title, 'rows': [[_cell(v) for v in row] for row in sheet.to_python(skip_empty_area=False)]})
    return {'sheets': sheets, 'notRead': not_read}


def _plain(v):
    """A list, a record or bytes as a text: JSON, and bytes as hex digits."""
    return v.hex() if isinstance(v, bytes) else str(v)


def _column(name, col, field):
    """One column of an Arrow table as the page keeps columns."""
    import pyarrow as pa
    import pyarrow.compute as pc
    is_ = pa.types
    out = {'name': name, 'dataType': 'numeric'}
    meta = field.metadata or {}
    notes = [next((meta[k].decode('utf-8', 'replace') for k in (b'description', b'comment', b'label') if meta.get(k)), '')]
    t = col.type
    if is_.is_dictionary(t):
        text = is_.is_string(t.value_type) or is_.is_large_string(t.value_type) or is_.is_string_view(t.value_type)
        if text:
            levels = []
            for chunk in col.unify_dictionaries().chunks:
                levels = chunk.dictionary.to_pylist()
            out.update(dataType='character', modelingType='ordinal' if t.ordered else 'nominal',
                       values=col.cast(t.value_type).to_pylist(), valueOrder=[x for x in levels if x])
        else:
            col = col.cast(t.value_type)
            t = col.type
    if 'values' in out:
        pass
    elif is_.is_boolean(t):
        out.update(modelingType='nominal', values=[None if v is None else int(v) for v in col.to_pylist()], valueLabels=[[0, 'False'], [1, 'True']])
    elif is_.is_integer(t):
        values = col.to_pylist()
        # (a number the page cannot hold to the last digit is an identity, not a quantity)
        if any(v is not None and abs(v) > 2 ** 53 for v in values):
            out.update(dataType='character', values=[None if v is None else str(v) for v in values])
        else:
            out['values'] = values
    elif is_.is_floating(t) or is_.is_decimal(t):
        out['values'] = [None if v is None or not math.isfinite(v) else v for v in col.cast(pa.float64()).to_pylist()]
    elif is_.is_date(t):
        out.update(format={'kind': 'date'}, values=[None if v is None else v * DAY for v in col.cast(pa.date32()).cast(pa.int32()).to_pylist()])
    elif is_.is_timestamp(t):
        if t.tz:
            # the day and time a clock there showed
            try:
                col = pc.local_timestamp(col)
                notes.append(f'Times in {t.tz}')
            except Exception:
                notes.append('Times in UTC')
        ms = [v for v in col.cast(pa.timestamp('ms', tz=col.type.tz), safe=False).cast(pa.int64()).to_pylist()]
        out.update(format={'kind': 'datetime' if any(v is not None and v % DAY for v in ms) else 'date'}, values=ms)
    elif is_.is_time(t) or is_.is_duration(t):
        per = {'s': 1, 'ms': 1e3, 'us': 1e6, 'ns': 1e9}[t.unit]
        whole = col.cast(pa.int32() if is_.is_time32(t) else pa.int64()).to_pylist()
        values = [None if v is None else v / per for v in whole]
        shown = length_format(values) if is_.is_duration(t) else time_format(values)
        out.update({'format': shown} if shown else {}, values=values)
        if not shown:
            notes.append('A duration, in seconds')
    elif is_.is_null(t):
        out.update(dataType='character', values=[None] * len(col))
    else:
        values = col.to_pylist()
        nested = is_.is_nested(t)
        out.update(dataType='character', values=[None if v is None else v if isinstance(v, str) else json.dumps(v, ensure_ascii=False, default=_plain) if nested else _plain(v) for v in values])
    notes = '\n'.join(n for n in notes if n)
    if notes:
        out['notes'] = notes
    return out


@api('files.arrow', packages=['pyarrow'])
def arrow(name, data):
    """A Parquet file, or one of Arrow's own (Feather, .arrow, a stream of
    it). Whatever its name, its first bytes say which. A pandas index that
    is not just the rows' numbers comes first, as a column."""
    import pyarrow as pa
    src, known = io.BytesIO(data), True
    try:
        if data[:4] == b'PAR1':
            import pyarrow.parquet as pq
            table = pq.ParquetFile(src).read(use_threads=False)
        elif data[:4] == b'FEA1':
            import pyarrow.feather as feather
            table = feather.read_table(src, use_threads=False)
        elif data[:6] == b'ARROW1':
            table = pa.ipc.open_file(src).read_all()
        else:
            known = False
            table = pa.ipc.open_stream(src).read_all()
    except (pa.ArrowException, OSError) as e:
        if isinstance(e, pa.ArrowNotImplementedError):
            raise
        raise ValueError(f'the file is damaged, or not all of it is there: {" ".join(str(e).split())}' if known
                         else 'not a Parquet or an Arrow file: it does not begin as one') from None
    index = [c for c in ((table.schema.pandas_metadata or {}).get('index_columns') or []) if isinstance(c, str) and c in table.schema.names]
    order = index + [c for c in dict.fromkeys(table.schema.names) if c not in index]
    cols = []
    for c in order:
        for i in table.schema.get_all_field_indices(c):
            title = 'index' if c.startswith('__index_level_') else c
            cols.append(_column(title, table.column(i), table.schema.field(i)))
    return {'name': name.rsplit('.', 1)[0], 'columns': cols, 'note': '', 'rows': table.num_rows}
