"""Writing a model file the way the application writes one.

``JSON.stringify(model, null, 2)`` and Python's ``json.dumps(..., indent=2)``
agree on everything but numbers: Python writes ``100000.0`` and ``1.5e-05``
where JavaScript writes ``100000`` and ``0.000015``. Both read back as the same
number, but a file saved from Python would then differ from the same model
saved from Kompartment on every such line. So numbers are written here the way
JavaScript writes them, and a model round-trips through Python byte for byte.

Reading and writing ``.json``, ``.json.gz`` and ``.zip`` model files is here
too: a ZIP holds the model as a ``.json`` entry at its root (a saved run, when
it carries one, is under ``results/`` and is not read here).
"""

from __future__ import annotations

import gzip
import io
import json
import math
import re
import zipfile
from decimal import Decimal
from pathlib import Path
from typing import Any, Union

PathLike = Union[str, Path]


def js_number(x: Union[int, float]) -> str:
    """A number as JavaScript's ``String(x)`` writes it.

    The shortest digits that round-trip -- which Python's ``repr`` and
    JavaScript agree on -- laid out by JavaScript's rule: plain up to 21 digits
    before the point and down to six zeros after it (``100000``, ``0.000015``),
    exponential beyond (``1e-7``, ``1.5e+21``). NaN and the infinities have no
    JSON form and come out as ``null``, as ``JSON.stringify`` writes them.
    """
    if isinstance(x, bool):
        return 'true' if x else 'false'
    if isinstance(x, int):
        return str(x)
    if math.isnan(x) or math.isinf(x):
        return 'null'
    if x == 0:
        return '0'
    sign = '-' if x < 0 else ''
    t = Decimal(repr(abs(x))).normalize().as_tuple()
    digits = ''.join(map(str, t.digits))
    k = len(digits)
    n = k + int(t.exponent)  # value = 0.digits x 10^n
    if k <= n <= 21:
        return sign + digits + '0' * (n - k)
    if 0 < n <= 21:
        return f'{sign}{digits[:n]}.{digits[n:]}'
    if -6 < n <= 0:
        return f"{sign}0.{'0' * (-n)}{digits}"
    e = n - 1
    mant = digits if k == 1 else f'{digits[0]}.{digits[1:]}'
    return f"{sign}{mant}e{'+' if e >= 0 else '-'}{abs(e)}"


def js_text(v: Any) -> str:
    """What JavaScript's ``String(v)`` (and a template literal) makes of a
    value a model's JSON can hold -- for messages that quote what was written."""
    if v is None:
        return 'null'
    if isinstance(v, bool):
        return 'true' if v else 'false'
    if isinstance(v, (int, float)):
        f = float(v)
        if f != f:
            return 'NaN'
        if math.isinf(f):
            return 'Infinity' if f > 0 else '-Infinity'
        return js_number(v)
    if isinstance(v, (list, tuple)):
        return ','.join('' if x is None else js_text(x) for x in v)
    if isinstance(v, dict):
        return '[object Object]'
    return str(v)


def js_text_of(d: Any, key: str) -> str:
    """``String(d?.[key])``: what stands under ``key`` as :func:`js_text`
    writes it, and ``undefined`` where nothing does -- a key that is not
    there, or a ``d`` that is no object at all."""
    return js_text(d[key]) if isinstance(d, dict) and key in d else 'undefined'


def js_key(v: Any) -> Any:
    """``v`` as the key of a dictionary or a set, for a value a file has where
    a name goes: itself, or -- for a list or an object, which JavaScript's
    ``Map`` finds by nothing but itself -- a key that no other value is."""
    return ('of', id(v)) if isinstance(v, (list, dict)) else v


def dumps(value: Any, indent: int = 2) -> str:
    """``value`` as JSON text, formatted as ``JSON.stringify(value, null, indent)``."""
    out: list = []
    _write(value, out, 0, indent)
    return ''.join(out)


def _write(value: Any, out: list, depth: int, indent: int) -> None:
    if value is None:
        out.append('null')
    elif isinstance(value, bool):
        out.append('true' if value else 'false')
    elif isinstance(value, (int, float)):
        out.append(js_number(value))
    elif isinstance(value, str):
        out.append(json.dumps(value, ensure_ascii=False))
    elif isinstance(value, dict):
        items = [(k, v) for k, v in value.items() if not _undefined(v)]
        if not items:
            out.append('{}')
            return
        pad = '\n' + ' ' * (indent * (depth + 1)) if indent else ''
        out.append('{')
        for i, (k, v) in enumerate(items):
            if i:
                out.append(',')
            out.append(pad)
            out.append(json.dumps(str(k), ensure_ascii=False))
            out.append(': ' if indent else ':')
            _write(v, out, depth + 1, indent)
        out.append('\n' + ' ' * (indent * depth) if indent else '')
        out.append('}')
    elif isinstance(value, (list, tuple)):
        if not value:
            out.append('[]')
            return
        pad = '\n' + ' ' * (indent * (depth + 1)) if indent else ''
        out.append('[')
        for i, v in enumerate(value):
            if i:
                out.append(',')
            out.append(pad)
            _write(None if _undefined(v) else v, out, depth + 1, indent)
        out.append('\n' + ' ' * (indent * depth) if indent else '')
        out.append(']')
    else:
        raise TypeError(f'{type(value).__name__} is not something a model file can hold')


def _undefined(v: Any) -> bool:
    # JavaScript drops a property whose value is undefined; Python has no such
    # value, so nothing is dropped. Kept as a hook for symmetry with `dumps`.
    return False


def read_model_file(path: PathLike) -> dict:
    """The model a ``.json``, ``.json.gz``/``.gz`` or ``.zip`` file holds.

    Raises :class:`kompartment.ModelShapeError` for one that has not the form of
    a model, with where in it and what, as the application refuses to open it.
    """
    from .modelshape import check_shape
    p = Path(path)
    shown = p.name
    data = p.read_bytes()
    if data[:2] == b'\x1f\x8b':
        data = gzip.decompress(data)
    elif data[:4] == b'PK\x03\x04':
        # As the application opens one: the archive read as its `unzip` reads it, the model the
        # first `.json` outside `results/`, and an Ecolego project (a model.xml in it) imported
        # rather than opened.
        from .io.zipread import unzip
        entries = unzip(data)
        if any(re.search(r'(^|/)model\.xml$', n, re.I | re.A) for n in entries):
            raise ValueError(f"'{p.name}' is an Ecolego project (it holds a model.xml); import it with "
                             'Model.from_eco rather than opening it as a model.')
        shown = next((n for n in entries if not n.startswith('results/') and n.lower().endswith('.json')), '')
        if not shown:
            raise ValueError(f"'{p.name}' is a ZIP archive with no model in it \u2014 no .json file and no "
                             f"model.xml. It holds {', '.join(list(entries)[:4])}.")
        data = entries[shown]
    # UTF-8 as the application decodes a file: a byte-order mark dropped, what is not UTF-8 U+FFFD.
    text = data.decode('utf-8', 'replace')
    text = text[1:] if text.startswith('\ufeff') else text
    return check_shape(json.loads(text), shown)


def slug(name: Any) -> str:
    """The file name a model's name gives, as the application makes it."""
    s = re.sub(r'\W+', '-', str(name or ''), flags=re.ASCII).lower().strip('-')
    return s or 'model'


def write_model_file(path: PathLike, model: dict, indent: int = 2) -> Path:
    """Writes a model as ``.json``, ``.json.gz``/``.gz`` or ``.zip`` by the name's ending."""
    p = Path(path)
    text = dumps(model, indent)
    lower = p.name.lower()
    if lower.endswith('.zip'):
        buf = io.BytesIO()
        with zipfile.ZipFile(buf, 'w', compression=zipfile.ZIP_DEFLATED) as z:
            z.writestr(f"{slug(model.get('name'))}.json", text)
        p.write_bytes(buf.getvalue())
    elif lower.endswith('.gz'):
        p.write_bytes(gzip.compress(text.encode('utf-8')))
    else:
        p.write_text(text, encoding='utf-8')
    return p
