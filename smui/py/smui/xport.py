"""SAS transport files (.xpt), of version 5 and of version 8, after SAS's own
descriptions of the two layouts (TS-140, and "Record Layout of a SAS Version 8
or 9 Data Set in SAS Transport Format").

    read(bytes) -> [{'name', 'note', 'columns', 'rows'}]     a data set each

The file is a run of cards of 80 bytes: three for the library, then for each
data set five that name it, a record of 140 bytes for each variable (its name,
label, display format and width), in version 8 the labels that did not fit in
there, and the rows, filled up with blanks to a whole card. The numbers are
those of an IBM mainframe. How the letters are written is not said: UTF-8 when
all of the file can be read so, or else Windows' Western set.

Not by pandas.read_sas: it knows version 5 only, takes a second data set for
more rows of the first, and counts the blank texts of the last card as the
file's padding, by which the last rows are lost.
"""
import re
import struct

import numpy as np

from .util import time_format

# SAS's display formats that say a number is a date (days from 1960), a date
# and time (seconds from 1960) or a time (seconds), without their widths
DATE = re.compile(r'^(DATE|DAY|DOWNAME|(DDMMYY|MMDDYY|YYMMDD|MMYY|YYMM|YYQR?)[BCDNPS]?|YYMON|MONYY|MONNAME|MONTH|JUL(DAY|IAN)|WEEK(DAT[EX]|DAY|V)|WORDDAT[EX]|EURDF(DD|DE|MY|DWN|WDX|WKX)|[EB]8601DA|MINGUO|NENGO|YEAR|QTRR?)$')
DATETIME = re.compile(r'^(DATETIME|DATEAMPM|DTDATE|DTMONYY|DTWKDATX|DTYEAR|EURDFDT|MDYAMPM|TOD|[EB]8601(D[NTXZ]|LX)|NLDATM\w*)$')
TIME = re.compile(r'^(TIME|TIMEAMPM|HHMM|HOUR|MMSS|[EB]8601T[MXZ])$')
LATEST = 8.64e15        # (ms: as far as a date of the page reaches)

CARD = 80
_card = lambda name: b'HEADER RECORD*******' + name.ljust(8) + b'HEADER RECORD!!!!!!!'  # noqa: E731
_cards = lambda n: -(-n // CARD) * CARD  # noqa: E731


def bare(fmt):
    """The name of a display format, without its width: DATE9. is DATE."""
    return re.sub(r'[\d.]+$', '', fmt.strip().upper())


def timed(fmt):
    """Whether a display format shows a number of seconds as a time."""
    return bool(TIME.match(bare(fmt)))


def _text(b, encoding):
    """A field's text without the blanks behind it, and without the first
    bytes of a letter that the field's width cut."""
    try:
        s = b.decode(encoding)
    except UnicodeDecodeError as e:
        if encoding != 'utf-8' or e.reason != 'unexpected end of data' or len(b) - e.start > 3:
            raise
        s = b[:e.start].decode(encoding)
    return s.rstrip(' \0')


def _numbers(raw):
    """Numbers of 2 to 8 bytes: the sign and a power of sixteen in the first,
    a fraction in the others. '.', '._' and '.A' to '.Z' are missing."""
    full = np.zeros((len(raw), 8), np.uint8)
    full[:, :raw.shape[1]] = raw
    fraction = full.view('>u8').ravel().astype(np.uint64) & np.uint64(0x00FFFFFFFFFFFFFF)
    first = full[:, 0]
    x = np.ldexp(fraction.astype(float), 4 * ((first & 127).astype(int) - 64) - 56)
    x[first > 127] *= -1
    x[(fraction == 0) & ((first == 46) | (first == 95) | ((first >= 65) & (first <= 90)))] = np.nan
    return x


def _count(card, else_=None):
    """The number a header card ends with, where there is one."""
    t = card[48:].strip()
    return int(t) if t.isdigit() else else_


def _data_set(data, a, b, encoding):
    text = lambda v: _text(v, encoding)  # noqa: E731
    new = data[a + 20:a + 28] == b'MEMBV8  '
    size = int(data[a + 73:a + 78])                     # of a variable's record: 140, or 136 from a VAX
    name = text(data[a + 168:a + (200 if new else 176)])
    label = text(data[a + 272:a + 312])
    at = a + 320
    if data[at:at + 48] != _card(b'NAMSTV8' if new else b'NAMESTR') or size < 88:
        raise ValueError('damaged')
    count, at = int(data[at + 48:at + 58]), at + CARD
    if at + count * size > b:
        raise ValueError('damaged')
    # (the values stand in the order of the variables; the place a record gives
    # for its own is one in SAS's memory, and need not be that)
    fields, row = [], 0
    for k in range(count):
        r = data[at + k * size:at + (k + 1) * size]
        kind, _, width, number = struct.unpack('>hhhh', r[:8])
        if kind not in (1, 2) or width < 1 or (kind == 1 and width > 8):
            raise ValueError('damaged')
        long = text(r[88:120]) if new else ''
        # (a label of more than forty bytes is told in full further down)
        cut = new and struct.unpack('>h', r[120:122])[0] > 40
        fields.append({'number': number, 'char': kind == 2, 'width': width, 'at': row, 'name': long or text(r[8:16]),
                       'label': '' if cut else text(r[16:56]), 'format': text(r[56:64])})
        row += width
    at += _cards(count * size)
    for version, parts in ((b'LABELV8', 3), (b'LABELV9', 5)):
        if data[at:at + 48] != _card(version):
            continue
        start = at = at + CARD
        for _ in range(_count(data[at - CARD:at], 0)):
            number, *lengths = struct.unpack(f'>{parts}h', data[at:at + 2 * parts])
            at += 2 * parts
            got = []
            for n in lengths:
                got.append(text(data[at:at + n]))
                at += n
            for f in fields:
                if f['number'] == number:
                    f.update(name=got[0] or f['name'], label=got[1], **({'format': got[2]} if parts == 5 and got[2] else {}))
        at = start + _cards(at - start)
    if data[at:at + 48] != _card(b'OBSV8' if new else b'OBS'):
        raise ValueError('damaged')
    told, at = _count(data[at:at + CARD]) if new else None, at + CARD

    # How many rows: version 8 may say. Else what is left of the file, but
    # for the blanks that fill its last card -- which with short rows could
    # be rows of blank texts as well: those that the card has no need of are.
    have = max(b - at, 0)
    if not row:
        rows = 0
    elif told and told * row <= have:
        rows = told
    elif row > CARD:
        rows = have // row
    else:
        rows = min(have // row, max(-(-len(data[at:b].rstrip(b' ')) // row), -(-(have - CARD + 1) // row), 0))
    raw = np.frombuffer(data, np.uint8, rows * row, at).reshape(rows, row) if rows else np.zeros((0, max(row, 1)), np.uint8)

    columns = []
    for f in fields:
        part = raw[:, f['at']:f['at'] + f['width']]
        if f['char']:
            seen, which = np.unique(np.ascontiguousarray(part).view(f'S{f["width"]}').ravel(), return_inverse=True)
            seen = [text(v.ljust(f['width'], b'\0')) or None for v in seen.tolist()]
            c = {'name': f['name'], 'dataType': 'character', 'values': [seen[i] for i in which.ravel().tolist()]}
        else:
            x, fmt = _numbers(part), bare(f['format'])
            c = {'name': f['name'], 'dataType': 'numeric'}
            # (TOD. shows a time, or the time of a date and time: within the first day of SAS's clock, a time)
            clock = timed(fmt) or fmt == 'TOD' and np.nanmin(x, initial=np.inf) >= 0 and np.nanmax(x, initial=-np.inf) < 86400 and not np.isnan(x).all()
            if not clock and (DATE.match(fmt) or DATETIME.match(fmt)):
                c['format'] = {'kind': 'date' if DATE.match(fmt) else 'datetime'}
                x = np.round((x - 3653) * 86_400_000 if DATE.match(fmt) else (x - 315_619_200) * 1000)
                x[np.abs(x) > LATEST] = np.nan
                c['values'] = [None if v != v else int(v) for v in x.tolist()]
            else:
                c['values'] = [None if v != v else v for v in x.tolist()]
                if clock:
                    c['format'] = time_format(c['values'])
        if f['label']:
            c['notes'] = f['label']
        columns.append(c)
    short = have % CARD if b == len(data) else 0
    note = '\n'.join(x for x in (label, f'The file ends in the middle of a row, and may have been cut: {rows} rows were read' if short else '') if x)
    return {'name': name, 'note': note, 'columns': columns, 'rows': rows}


def read(data):
    if data[:48] not in (_card(b'LIBRARY'), _card(b'LIBV8')):
        if b'**COMPRESSED**' in data[:80]:
            raise ValueError('written by SAS\'s PROC CPORT, in a form that only SAS reads; write it with the XPORT engine')
        raise ValueError('not a SAS transport file: it does not begin as one')
    starts = []
    for card in (_card(b'MEMBER'), _card(b'MEMBV8')):
        at = data.find(card)
        while at >= 0:
            if at % CARD == 0:
                starts.append(at)
            at = data.find(card, at + 1)
    starts.sort()
    if not starts:
        raise ValueError('the file has no data set')
    for encoding in ('utf-8', 'cp1252', 'latin-1'):
        try:
            sets = [_data_set(data, a, b, encoding) for a, b in zip(starts, starts[1:] + [len(data)])]
            return [s for s in sets if s['columns']] or sets[:1]
        except UnicodeDecodeError:
            continue
        except (ValueError, struct.error, IndexError):
            raise ValueError('the file is damaged, or not all of it is there') from None
