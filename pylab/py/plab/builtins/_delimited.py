"""Text files of columns taken apart, for readtable, readmatrix, readcell and
the import window: which character stands between the columns, whether
numbers have a decimal comma, how many lines stand over the columns.

What the program says (Delimiter, DecimalSeparator, ThousandsSeparator,
NumHeaderLines) holds; the rest is found from the file as a whole. A file
from a spreadsheet of a country that writes 3,14 has its columns apart by
semicolons: there the comma is the decimal sign.
"""
import csv
import math
import re

NAMED = {'comma': ',', 'tab': '\t', '\\t': '\t', 'semi': ';', 'space': ' ', 'bar': '|'}
ORDER = ('\t', ';', ',', '|')        # of characters that part the lines equally well
_COMMA_NUMBER = re.compile(r'[+-]?\d+,\d+(?:[eE][+-]?\d+)?')
_ANY_NUMBER = re.compile(r'[+-]?(?:\d+(?:,\d+)?|,\d+)(?:[eE][+-]?\d+)?')
_SPACED = ' \u00a0\u2009\u202f'


def lines_of(path):
    """A text file's lines: UTF-8, or Windows-1252 where it is not (a file of an older program)."""
    with open(path, 'rb') as f:
        data = f.read()
    try:
        text = data.decode('utf-8-sig')
    except UnicodeDecodeError:
        text = data.decode('cp1252', errors='replace')
    if data[:2] in (b'\xff\xfe', b'\xfe\xff'):
        text = data.decode('utf-16')          # (a spreadsheet's Unicode text)
    return text.splitlines()


def _count(line, d):
    """How many of d stand in a line outside quotes."""
    if '"' not in line:
        return line.count(d)
    n, q = 0, False
    for c in line:
        if c == '"':
            q = not q
        elif c == d and not q:
            n += 1
    return n


def delimiter_of(lines):
    """The character between the columns: the one that most lines have the same number of; ' ' for blanks."""
    lines = [x for x in lines if x.strip()]
    data = lines[-200:] if len(lines) > 220 else lines        # (the lines over the columns count for little)
    if not data:
        return ','
    best, share = ' ', 0.0
    for d in ORDER:
        n = [_count(x, d) for x in data]
        have = [k for k in n if k]
        if not have:
            continue
        common = max(set(have), key=have.count)
        s = have.count(common) / len(data)
        if s > share + 1e-9 and s >= 0.4:
            best, share = d, s
    if best == ',':
        # 1,5  2,5: columns apart by blanks, the commas decimal signs
        words = [x.split() for x in data]
        if all(len(w) > 1 for w in words) and all(_ANY_NUMBER.fullmatch(t) for w in words for t in w) and any(_COMMA_NUMBER.fullmatch(t) for w in words for t in w):
            return ' '
    return best


def split_rows(lines, d):
    """Each line's columns as texts (a quoted one without its quotes)."""
    if d == ' ' or not d:
        return [x.split() for x in lines]
    if len(d) > 1:
        return [x.split(d) for x in lines]
    return [list(r) for r in csv.reader(lines, delimiter=d, skipinitialspace=True)]


def header_lines(rows):
    """How many lines stand over the columns: those at the top with one text where the rows after them have several."""
    n = [len(r) for r in rows]
    if len(n) < 3:
        return 0
    tail = n[len(n) // 3:]
    common = max(set(tail), key=tail.count)
    if common < 2:
        return 0
    k = 0
    while k < len(n) and n[k] < 2:
        k += 1
    return k if k and k < len(n) and n[k] == common else 0


def has_decimal_comma(rows, d):
    """Whether the numbers of these rows are written 3,14 (d: what stands between the columns; never a comma then)."""
    if d == ',':
        return False
    from ..vareditor import decimal_comma
    cells = [c for r in rows[:500] for c in r if ',' in c or '.' in c]
    return bool(cells) and decimal_comma(cells)


def number_text(s, decimal, thousands):
    """A cell that is a number written with these signs, as Python writes it; any other text as it is."""
    t = s.strip()
    if not t or not re.fullmatch(r"[+-]?[\d.,'" + _SPACED + r"]*\d[\d.,'" + _SPACED + r"]*(?:[eEdD][+-]?\d+)?", t):
        return s
    if thousands:
        body = re.sub(r'(?<=\d)[' + re.escape(thousands) + r'](?=\d{3}(?!\d))', '', t)
    else:
        body = t
    if decimal != '.':
        if '.' in body:
            return s
        body = body.replace(decimal, '.', 1)
    return body if re.fullmatch(r'[+-]?(?:\d+\.?\d*|\.\d+)(?:[eEdD][+-]?\d+)?', body) else s


def read(path, delimiter=None, decimal=None, thousands=None, skip=None, names=True):
    """A file's rows of texts, its numbers with a decimal point: (rows, delimiter, decimal sign, lines passed over).
    names: the first row may be names over the columns."""
    lines = lines_of(path)
    found = 0
    if skip:
        lines = lines[int(skip):]
        found = int(skip)
    lines = [x for x in lines if x.strip()]
    d = NAMED.get(delimiter, delimiter) if delimiter else delimiter_of(lines)
    rows = split_rows(lines, d)
    if skip is None:
        k = header_lines(rows)
        rows = rows[k:]
        found = k
    if decimal is None:
        decimal = ',' if has_decimal_comma(rows[1:] if names and len(rows) > 1 else rows, d) else '.'
    if decimal != '.' or thousands:
        if decimal == ',' and thousands is None:
            thousands = '.' + _SPACED
        rows = [[number_text(c, decimal, thousands) for c in r] for r in rows]
    return rows, d, decimal, found


def as_float(s):
    """A cell's number, NaN where it says none."""
    if s is None or s == '':
        return math.nan
    if isinstance(s, (bool, int, float)):
        return float(s)
    try:
        return float(s.strip().replace('d', 'e').replace('D', 'e') if re.fullmatch(r'\s*[+-]?[\d.]+[dD][+-]?\d+\s*', s) else s)
    except ValueError:
        return math.nan
