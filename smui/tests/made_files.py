"""Files of other programs for the tests of the readers (smui/py/smui/files.py
and xport.py, and the page), all of them made up: an old .xls written once with
xlwt, and a Parquet file written once with pyarrow, kept here as text; .ods
workbooks and SAS transport files, written here.

    XLS            the bytes of an .xls: the sheet Prov with a title, an empty
                   line, names and three rows (a text, a day, a day and time, a
                   number, a percentage, true or false, a time of day), an empty
                   sheet Tomt, and the sheet Koder with two columns
    PARQUET        the bytes of a Parquet file of three rows: plats (text), halt,
                   antal, id (nineteen digits), dag (a date), ok (true or false)
                   and djup (a dictionary: ytan, botten)
    ods({name: rows})   the bytes of an .ods with these sheets
    xpt(set, …)         the bytes of a SAS transport file with these data sets
"""
import base64
import datetime as dt
import io
import struct
import zipfile
import zlib
from xml.sax.saxutils import escape, quoteattr

XLS = zlib.decompress(base64.b64decode(
    'eNrtWF1oHFUU/u7M3M1ukk02bSK0QhgKVm0SofXBUmi3SrUB2RKt4g9CnHamSd2fCbuToj5oteZREHxS+1KpFStUfVGrFuqD4IPYoqAiCEmr7Y'
    'MPIvjThzbjOWdmNpt0Iw20geieZc7cc+458917z7nnzs7ZMz3TRz5YO4MFtA0mZsMMUg06RVcmEXKg/jDkZnJP0xW2aEVRJk2BTGl8mv2qjWPI'
    '8Z6Bgfetz4kD5+h6AhPY5Vc8exnpHhmDo3gMW1WKcs+gjDxMvAtrZGSrhO8Vvlr4e2L9mfDtonlZ+FaynVaP40x+14bNcSY/aqyTvi7iCh+Jz4'
    '+i2Yg+fMmZ/PwrKrLVuLu63yn9fzv6rU4cBeXHTq/iVVnuxltoBx4jGioUhnbs6Lf6cIyLwpzKHh7eUij0W1m8zaVBpC27d0+jl7LsKP4MbeCP'
    'pJyctlv65dUrkP7SfH3bIvo0hbuZPkMxb6Zvp55m+g5KhYX6Vw0LOIjwScU7cQqdcDX3WBip+gdYPpyO5If8cjCFLM7KIaRxv+961ct4A90k8j'
    'UAFBzXG5qcsGtOeaLk1QbtfX7VDsY9O/BqQc3299m18uT+O8aDcolQJkpOUDMB1xkjqRZMVlwazLhTCkh0Kq5XoqQf893izxWXKmOx5O8tOppR'
    'SuW/yO+Lqkd8+CmfeNFn38B7OiDBC5gHB35p5zNTamxuXo3NSt3pJO7S0LndI9UnR2t9+Z3fvynsGcmPiuagnKvR6XsLrxVCvMAe5NyF5Hng7Y'
    'kN4jEg/EV56s3SXiu8l9aM7utH+uLGfYfE5iXpXU84dwp9m7+1oX0btad+feDj/qnz+dupfWLnzLO9J77PH8E6irJL/vw7hEE1qF5/jelkPrmr'
    'uEr/JHzNVRU7beTiuYXxK0Y3rnBhIeoRzhaGzG6+hSEWvCaRlKxfJBkkmXXJJMmqSxZJui5pklJ1KUVSW4xqNkE1BZXj8ZzBEs/vza8JgSJhkv'
    '9qPEzUMXlh+ynqMQX5b8UrPyAZrI006bSMPPJJUc199zjTd3lGtZqgWoKaiVEtQT0Wo1qCyjRIqJGGUZMcijwsGsEY7xnCtwQfsTfjR/SD4Osm'
    '+Frw22N8LfjHY3wt+Hd9cjEcjWetBX+T5FuqPmvdMGstqJtG2eu3/DZjFT7k0NGZPUfXb99g0X0zRytt38ia4cat2eK1xhRurOBaYzStNR1xDY'
    'CsTmdsrxbYc/4rsU9qhhL7bEOlWmhv1HfPXKXq+tcYtqhFLWrRcpCKq7kpJzXkrE/Fb5P8XecKXbOtzyT/WXoQPv0C+k92Lyp0r+KZJeXPTdAq'
    'eZa6Rp/keyHTI4ReRRF7ZBzFJecvnfmqcT7X7Ji7fltoqfizSxnnDcb/B1l2puA='
))

PARQUET = zlib.decompress(base64.b64decode(
    'eNqFVc9PE0EUnp1uN6RpTEOYTTfZQw8wgQhYiQQ1EDvbn8RiodHUGi9LW1ugtKVdKBJivGg4+Cd4Nh48G48mJOqf4F/gwTNHD755u9tWQNjs7sy8933vffPNpl0XxdtMZZNsOg8DGSdkPKURQtbs5u'
    '7pZxVmp2+6NaaxEAs9h4HCE0GkCblAQAlQWMXYpE+PLBO8zh6443Tiv+SgS44yMw8JSQ7PKpCgMgkPBMMsLInkH6Km0MAkgWWcxX1mVFVIUElEqNs1EnTH62tE2IQvfcz8XiDkRwFZV+xXRiJ+UhtJ'
    'onDlvJ3SxJeO3ZK2brYdp9Yalj8vCh0x3i2SqNarNGq7NrtBWHiKRoOdpu30pkhe4lgIImrDbjqEUZm0W47dhN3AnG5V3WCgatenwvmmxBOZaO+4pdTq9n7Hq6Rrhmkcc2KysLFItIjhNWJU1/Qj/R'
    'XP87GZWSmQUSgDWilZ1icMzeBU7ksyQx4TBSHxQD/i3xT+VrlAnRklUr8lykdmR3f4F8pf00uZRPOYqseEzSLtRIGbfw3ws2uIfktpDjJf6Nv8k8r/BK6WSgymGdJCJCX0BP+lrpp4fOehvpFo88DH'
    '30H+IXjRSdPw1eknmq7xMf29RgwzGhbFYqF03/0Goj/VW/JaqltCiA3hXg+F6AurLjJC1EWyjjELAGk5aa8Dvo/QnHw9k+GkgHRqR64d+VqVJAuZGWQLkYWoEGVh9cWaXGeG/SyriNM7SMWQn0IqkI'
    't71afuOulBrOEIxR6DqLu4RGZh+yas63JrWL+B1CcD/KCUEJsLPXgfAfJe2scnrUvxKdxvNtMSubzfT2yiH1Ly6sZgvyP6hXQh2wRvUhtefa9ysuz3E40BcrQfliqXFuPlUt+zpi9F5zwowtGERylP'
    'TzqFh2QhPj0sJfVY7XLpMC7wKOrydLIDH9zzGJ6PSx45Hxwrl+mrZA8b1dyQ4uZXVkg01rG7e/s1Z67S6czZ3W67HzuodXtb7VZsYWk+Ph83juGH4uJNPsIHvw7/Hn8BqB8atw=='
))

_NS = ('xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" xmlns:table="urn:oasis:names:tc:opendocument:xmlns:table:1.0" '
       'xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0"')


def _cell(v):
    if v is None:
        return '<table:table-cell/>'
    if isinstance(v, bool):
        kind, at, shown = 'boolean', f'office:boolean-value="{str(v).lower()}"', str(v).upper()
    elif isinstance(v, (int, float)):
        kind, at, shown = 'float', f'office:value="{v!r}"', str(v)
    elif isinstance(v, dt.date):            # (a datetime is one too)
        kind, at, shown = 'date', f'office:date-value="{v.isoformat()}"', str(v)
    elif isinstance(v, dt.time):
        kind, at, shown = 'time', f'office:time-value="{v.strftime("PT%HH%MM%S")}{f".{v.microsecond:06d}" if v.microsecond else ""}S"', str(v)
    else:
        kind, at, shown = 'string', '', str(v)
    return f'<table:table-cell office:value-type="{kind}" {at}><text:p>{escape(shown)}</text:p></table:table-cell>'


def ods(sheets):
    tables = ''.join(f'<table:table table:name={quoteattr(name)}>' + ''.join('<table:table-row>' + ''.join(_cell(v) for v in row) + '</table:table-row>' for row in rows) + '</table:table>' for name, rows in sheets.items())
    out = io.BytesIO()
    with zipfile.ZipFile(out, 'w') as z:
        z.writestr('mimetype', 'application/vnd.oasis.opendocument.spreadsheet', zipfile.ZIP_STORED)
        z.writestr('META-INF/manifest.xml', '<?xml version="1.0" encoding="UTF-8"?><manifest:manifest xmlns:manifest="urn:oasis:names:tc:opendocument:xmlns:manifest:1.0"><manifest:file-entry manifest:full-path="/" manifest:media-type="application/vnd.oasis.opendocument.spreadsheet"/><manifest:file-entry manifest:full-path="content.xml" manifest:media-type="text/xml"/></manifest:manifest>')
        z.writestr('content.xml', f'<?xml version="1.0" encoding="UTF-8"?><office:document-content {_NS} office:version="1.2"><office:body><office:spreadsheet>{tables}</office:spreadsheet></office:body></office:document-content>')
    return out.getvalue()


def ibm(x, width=8):
    """A number as an IBM mainframe has it: the sign, a power of sixteen, fourteen hex digits; a text of one letter is a missing value."""
    if x is None or isinstance(x, str):
        return (x or '.').encode() + bytes(width - 1)
    if x == 0:
        return bytes(width)
    sign, x, e = (0x80 if x < 0 else 0), abs(x), 64
    while x >= 1:
        x, e = x / 16, e + 1
    while x < 1 / 16:
        x, e = x * 16, e - 1
    return (bytes([sign | e]) + int(x * 16 ** 14).to_bytes(7, 'big'))[:width]


def xpt(*sets, encoding='utf-8', version=5, counted=True):
    """The bytes of a file of these data sets, (name, label, columns); a column is (name, label, format, kind, values), its kind the width of a text, or 'n' or 'n4' for numbers."""
    enc = lambda s, n: s.encode(encoding).ljust(n)[:n]  # noqa: E731
    line = lambda s: s.encode('ascii').ljust(80)  # noqa: E731
    head = lambda what, digits: line(f'HEADER RECORD*******{what:<8}HEADER RECORD!!!!!!!{digits}')  # noqa: E731
    fill = lambda b: b.ljust(-(-len(b) // 80) * 80)  # noqa: E731
    new, when = version == 8, '23DEC26:12:00:00'
    out = head('LIBV8' if new else 'LIBRARY', '0' * 30) + line(f'SAS     SAS     SASLIB  9.4     TEST{"":<28}{when}') + line(when)
    for name, label, columns in sets:
        out += head('MEMBV8' if new else 'MEMBER', '000000000000000001600000000140') + head('DSCPTV8' if new else 'DSCRPTR', '0' * 30)
        out += line(f'SAS     {name:<32}SASDATA 9.4     TEST    {when}' if new else f'SAS     {name:<8}SASDATA 9.4     TEST{"":<28}{when}') + (line(when)[:32] + enc(label, 40)).ljust(80)
        out += head('NAMSTV8' if new else 'NAMESTR', f'{len(columns):010d}' + '0' * 20)
        names, long, wide = b'', [], [int(k[1:] or 8) if isinstance(k, str) else k for _, _, _, k, _ in columns]
        nine = any(len(fmt) > 8 for _, _, fmt, _, _ in columns)     # (names of formats too long for a variable's record: they are told with the labels)
        for k, ((name, label, fmt, kind, _), width) in enumerate(zip(columns, wide)):
            full = label.encode(encoding)
            names += struct.pack('>hhhh', 1 if isinstance(kind, str) else 2, 0, width, k + 1) + enc(name, 8) + full.ljust(40)[:40] + enc(fmt, 8) + struct.pack('>hhh', 9, 0, 0) + bytes(2) + enc('', 8)
            names += struct.pack('>hhl', 0, 0, 7) + (enc(name, 32) + struct.pack('>h', len(full)) + bytes(18) if new else bytes(52))
            if nine:
                long.append(struct.pack('>hhhhh', k + 1, len(name), len(full), len(fmt), 0) + name.encode() + full + fmt.encode())
            elif len(full) > 40:
                long.append(struct.pack('>hhh', k + 1, len(name), len(full)) + name.encode() + full)
        out += fill(names)
        if new and long:
            out += head('LABELV9' if nine else 'LABELV8', str(len(long))) + fill(b''.join(long))
        rows = list(zip(*(c[4] for c in columns)))
        out += head('OBSV8' if new else 'OBS', (f'{len(rows):>15}' if counted else '') if new else '0' * 30)
        out += fill(b''.join(ibm(v, w) if isinstance(c[3], str) else enc(v, w) for row in rows for v, w, c in zip(row, wide, columns)))
    return out
