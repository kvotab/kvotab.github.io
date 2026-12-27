"""Probability distributions on parameters and lookup-table points.

A parameter carries its number in ``value`` and, beside it, the distribution a
probabilistic run draws that number from in ``pdf`` -- per index as well, in its
``entries``, since a sorption coefficient has one per nuclide and so does its
spread. A lookup table's point may carry one as its third element,
``[x, y, pdf]``.

A distribution is stored as an object::

    {"kind": "logt", "params": {"min": 1e-5, "max": 1e-3, "mode": 1e-4},
     "values": null, "trmin": null, "trmax": null, "inorder": true, "pos": 0}

This module builds those objects (:func:`make_pdf`, or one function per kind:
:func:`uniform`, :func:`log_triangular`, ...) and checks them the way the
application does (:func:`pdf_problems`).

Kinds, as Kompartment names them and with the parameters each takes:

============  ===========================  =======================================
kind          what                         params
============  ===========================  =======================================
``unif``      Uniform                      ``min``, ``max``
``triang``    Triangular                   ``min``, ``max``, ``mode``
``dtriang``   Double-triangular            ``min``, ``max``, ``mode`` (the median)
``norm``      Normal                       ``mean``, ``sd``
``logu``      Log-uniform                  ``min``, ``max``
``logt``      Log-triangular               ``min``, ``max``, ``mode``
``logdt``     Log-double-triangular        ``min``, ``max``, ``mode``
``Logn4``     Log-normal (geometric)       ``gm``, ``gsd``
``logn``      Log-normal (mean, SD)        ``mean``, ``sd``
``logn5``     Log-normal (two quantiles)   ``p1``, ``x1``, ``p2``, ``x2``
``pg``        List of values               none; the sample is in ``values``
============  ===========================  =======================================

The shares ``p1`` and ``p2`` of a log-normal through two quantiles are
probabilities, 0.05 and 0.95; where either is more than 1, both are read as
percent, 5 and 95. A share of 1 is the whole of the curve, and no share.

Any curve of them may be truncated, by value (``trmin``, ``trmax``) or by
percentile of its own (``pmin``, ``pmax``, as probabilities: 0.05, not 5). A
list of values is not: a run draws every value in it. Any of them may name a
correlation ``group``.

A list's ``values`` may be a link to the list in the model's data file instead
of the numbers -- ``{'h5': '/parameters/Kd/values', 'row': 3}``, with ``start``
and ``count`` for a part of the row -- the model's ``data_file`` naming the
file (see :mod:`kompartment.io.datalinks`)::

    kd.set_distribution('pg', values={'h5': '/parameters/Kd/values', 'row': 3}, at='Cs-135')
"""

from __future__ import annotations

import math
import numbers
from typing import Any, Dict, List, Mapping, Optional, Sequence, Union

from .io.csv import JS_WHITESPACE

#: kind -> (label, [(param, must be positive)], only defined above zero, is a list)
KINDS: Dict[str, Any] = {
    'unif': ('Uniform', [('min', False), ('max', False)], False, False),
    'triang': ('Triangular', [('min', False), ('max', False), ('mode', False)], False, False),
    'dtriang': ('Double-triangular', [('min', False), ('max', False), ('mode', False)], False, False),
    'norm': ('Normal', [('mean', False), ('sd', True)], False, False),
    'logu': ('Log-uniform', [('min', True), ('max', True)], True, False),
    'logt': ('Log-triangular', [('min', True), ('max', True), ('mode', True)], True, False),
    'logdt': ('Log-double-triangular', [('min', True), ('max', True), ('mode', True)], True, False),
    'Logn4': ('Log-normal (geometric)', [('gm', True), ('gsd', True)], True, False),
    'logn': ('Log-normal (mean, SD)', [('mean', True), ('sd', True)], True, False),
    'logn5': ('Log-normal (two quantiles)', [('p1', False), ('x1', True), ('p2', False), ('x2', True)], True, False),
    'pg': ('List of values', [], False, True),
}

#: The kinds, in the order the application offers them.
KIND_IDS = tuple(KINDS)


class DistributionError(ValueError):
    """A distribution that cannot be written down."""


#: What a link to a list in the model's data file says, as every engine reads it (:mod:`kompartment.io.datalinks`):
#: the dataset's path, the row of a matrix, and the part of the row -- from ``start``, ``count`` values.
LINK_KEYS = ('h5', 'row', 'start', 'count')

#: A list's values: the numbers, or a link to them in the model's data file.
ListValues = Union[Sequence[float], Mapping[str, Any]]


def _whole(v: Any) -> Any:
    """A whole number as an ``int`` -- a NumPy integer, or a float with nothing after the point, which JSON would
    otherwise write as ``3.0`` or not at all -- and anything else as it is."""
    if isinstance(v, bool) or not isinstance(v, numbers.Real):
        return v
    if isinstance(v, numbers.Integral):
        return int(v)
    return int(v) if math.isfinite(v) and float(v).is_integer() else v


def _list_values(values: Optional[ListValues]) -> Any:
    """A list's ``values`` as a distribution keeps them: the numbers as floats, none as an empty list -- a list not
    filled in yet -- and a link as a dict of its own, whole numbers as ints (checked by :func:`pdf_problems`)."""
    if values is None:
        return []
    if isinstance(values, Mapping):
        # Its keys in the order every writer puts them, then any other: the same link saves the same way.
        keys = [k for k in LINK_KEYS if k in values] + [k for k in values if k not in LINK_KEYS]
        return {k: _whole(values[k]) for k in keys}
    return [float(v) for v in values]


def _link_problems(link: Mapping[str, Any]) -> List[str]:
    """What is wrong with a link to a list in the data file: what every engine would refuse it for, said before
    any file is read -- and a key no engine reads, which is most likely one of them misspelt."""
    out: List[str] = []
    unknown = [k for k in link if k not in LINK_KEYS]
    if unknown:
        out.append(f"A list in the data file is linked by {', '.join(LINK_KEYS[:-1])} and {LINK_KEYS[-1]}; "
                   f"{', '.join(map(repr, unknown))} is none of them.")
    if not isinstance(link.get('h5'), str) or not link['h5'].strip():
        out.append("A list in the data file names its dataset: {'h5': '/parameters/Kd/values', 'row': 3}.")
    for key, least in (('row', 0), ('start', 0), ('count', 1)):
        v = link.get(key)
        if v is None:
            continue
        whole = not isinstance(v, bool) and isinstance(v, numbers.Real) and math.isfinite(v) and float(v).is_integer()
        if not whole or v < least:
            out.append(f"A list's {key} in the data file is a whole number of at least {least}, not {v!r}.")
    return out


def _num(value: Any) -> Optional[float]:
    if value is None or value == '':
        return None
    try:
        v = float(value)
    except (TypeError, ValueError):
        raise DistributionError(f"'{value}' is not a number") from None
    if math.isnan(v) or math.isinf(v):
        raise DistributionError(f"'{value}' is not a finite number")
    return int(v) if v.is_integer() and isinstance(value, int) else v


def make_pdf(kind: str, *, values: Optional[ListValues] = None,
             trmin: Optional[float] = None, trmax: Optional[float] = None,
             pmin: Optional[float] = None, pmax: Optional[float] = None,
             group: Optional[str] = None, inorder: bool = True, pos: int = 0,
             check: bool = True, **params: Any) -> Dict[str, Any]:
    """A distribution object, as Kompartment stores one.

    ``params`` are the kind's own parameters by name (see the table in this
    module's documentation); a parameter left out is stored as ``None``, which
    the application accepts as a distribution not yet filled in. ``values`` is
    the sample of a ``pg`` (list of values) distribution -- or a link to it in
    the model's data file, ``{'h5': '/parameters/Kd/values', 'row': 3}``, with
    ``start`` and ``count`` for a part of the row (see
    :mod:`kompartment.io.datalinks`). With ``check`` the result is checked by
    :func:`pdf_problems` and refused if anything is wrong.
    """
    if kind not in KINDS:
        raise DistributionError(
            f"'{kind}' is not a kind of distribution ({', '.join(KIND_IDS)})")
    label, keys, _positive, is_list = KINDS[kind]
    known = [k for k, _ in keys]
    unknown = [k for k in params if k not in known]
    if unknown:
        raise DistributionError(
            f"A {label.lower()} distribution has no parameter {', '.join(map(repr, unknown))}; "
            f"it takes {', '.join(known) or 'none (give values=[...])'}")
    spec: Dict[str, Any] = {
        'kind': kind,
        'params': {k: _num(params.get(k)) for k in known},
        'values': _list_values(values) if is_list else None,
        'trmin': _num(trmin),
        'trmax': _num(trmax),
    }
    for key, v in (('pmin', pmin), ('pmax', pmax)):
        if v is not None:
            spec[key] = _num(v)
    if group is not None and str(group).strip(JS_WHITESPACE):
        spec['group'] = str(group).strip(JS_WHITESPACE)
    spec['inorder'] = bool(inorder)
    spec['pos'] = int(pos)
    if check:
        problems = pdf_problems(spec)
        if problems:
            raise DistributionError(' '.join(problems))
    return spec


def uniform(min: float, max: float, **truncation: Any) -> Dict[str, Any]:  # noqa: A002
    """Uniform between ``min`` and ``max``."""
    return make_pdf('unif', min=min, max=max, **truncation)


def triangular(min: float, max: float, mode: float, **truncation: Any) -> Dict[str, Any]:  # noqa: A002
    """Triangular from ``min`` to ``max``, most likely at ``mode``."""
    return make_pdf('triang', min=min, max=max, mode=mode, **truncation)


def double_triangular(min: float, max: float, mode: float, **truncation: Any) -> Dict[str, Any]:  # noqa: A002
    """Double-triangular: half the probability on each side of ``mode``."""
    return make_pdf('dtriang', min=min, max=max, mode=mode, **truncation)


def normal(mean: float, sd: float, **truncation: Any) -> Dict[str, Any]:
    """Normal with mean ``mean`` and standard deviation ``sd``."""
    return make_pdf('norm', mean=mean, sd=sd, **truncation)


def log_uniform(min: float, max: float, **truncation: Any) -> Dict[str, Any]:  # noqa: A002
    """Log-uniform between ``min`` and ``max`` (both positive)."""
    return make_pdf('logu', min=min, max=max, **truncation)


def log_triangular(min: float, max: float, mode: float, **truncation: Any) -> Dict[str, Any]:  # noqa: A002
    """Triangular in ln x (all three positive)."""
    return make_pdf('logt', min=min, max=max, mode=mode, **truncation)


def log_double_triangular(min: float, max: float, mode: float, **truncation: Any) -> Dict[str, Any]:  # noqa: A002
    """Double-triangular in ln x (all three positive)."""
    return make_pdf('logdt', min=min, max=max, mode=mode, **truncation)


def lognormal(mean: float, sd: float, **truncation: Any) -> Dict[str, Any]:
    """Log-normal by the arithmetic mean and standard deviation of the quantity."""
    return make_pdf('logn', mean=mean, sd=sd, **truncation)


def lognormal_geometric(gm: float, gsd: float, **truncation: Any) -> Dict[str, Any]:
    """Log-normal by its geometric mean and geometric standard deviation (> 1)."""
    return make_pdf('Logn4', gm=gm, gsd=gsd, **truncation)


def lognormal_quantiles(p1: float, x1: float, p2: float, x2: float, **truncation: Any) -> Dict[str, Any]:
    """Log-normal through two quantiles: a fraction ``p1`` below ``x1``, ``p2`` below ``x2``. The shares are
    0.05 and 0.95, or 5 and 95."""
    return make_pdf('logn5', p1=p1, x1=x1, p2=p2, x2=x2, **truncation)


def value_list(values: ListValues, in_order: bool = True, pos: int = 0,
               **group: Any) -> Dict[str, Any]:
    """A sample drawn somewhere else, taken one value per realisation: the values, or a link to them in the
    model's data file (``{'h5': '/parameters/Kd/values', 'row': 3}``). It may name a correlation ``group``; it is
    not truncated, so what is not wanted is left out of the values."""
    return make_pdf('pg', values=values, inorder=in_order, pos=pos, **group)


def pdf_problems(spec: Optional[Dict[str, Any]]) -> List[str]:
    """What is wrong with a distribution, in words; empty when nothing is.

    The application's own checks (``pdfProblems`` in ``src/domain/pdf.js``),
    except those that need its quantile arithmetic: whether the numbers
    describe a curve that can be drawn at all, and whether a truncation leaves
    anything of it. A truncation with its ends the wrong way round is read as
    the range between them, in every engine; written here it is most likely a
    slip, so it is one of the problems. And, for a list linked to the
    model's data file, what the link says (:data:`LINK_KEYS`) -- not whether the
    file holds it, which is the file's to say when it is read.
    """
    out: List[str] = []
    if not spec or spec.get('kind') not in KINDS:
        return out
    _label, keys, positive, _is_list = KINDS[spec['kind']]
    p = spec.get('params') or {}
    for key, must_be_positive in keys:
        v = p.get(key)
        if v is None:
            continue
        if must_be_positive and not v > 0:
            out.append(f'{key} has to be more than zero.')
    for key in ('pmin', 'pmax'):
        v = spec.get(key)
        if v is not None and not (0 <= v <= 1):
            out.append('A percentile truncation is a probability, so it has to be between '
                       '0 and 1 -- 0.05 for the 5th percentile, not 5.')
            break
    if spec.get('pmin') is not None and spec.get('pmax') is not None and not spec['pmax'] > spec['pmin']:
        out.append('The percentile truncation is the wrong way round, or leaves nothing -- '
                   'pmax has to be above pmin.')
    if spec['kind'] == 'pg' and any(spec.get(key) is not None for key in ('trmin', 'trmax', 'pmin', 'pmax')):
        out.append('A list of values is not truncated: a run draws every value in it. Take those that are not wanted '
                   'out of the list instead.')
    if positive:
        for key in ('trmin', 'trmax'):
            if spec.get(key) is not None and spec[key] < 0:
                out.append('This distribution is only defined above zero, so it cannot be '
                           'truncated below it.')
                break
    kind = spec['kind']
    if kind in ('unif', 'triang', 'dtriang', 'logu', 'logt', 'logdt'):
        if p.get('min') is not None and p.get('max') is not None and not p['max'] > p['min']:
            out.append('The range is empty -- the maximum has to be above the minimum.')
    if kind in ('triang', 'dtriang', 'logt', 'logdt') and p.get('mode') is not None:
        if p.get('min') is not None and p['mode'] < p['min']:
            out.append('The most likely value is below the minimum.')
        if p.get('max') is not None and p['mode'] > p['max']:
            out.append('The most likely value is above the maximum.')
    if kind == 'Logn4' and p.get('gsd') is not None and 0 < p['gsd'] <= 1:
        out.append('A geometric standard deviation of 1 or less is a single value, not a '
                   'spread -- it has to be more than 1.')
    if kind == 'logn5':
        shares = [p[key] for key in ('p1', 'p2') if p.get(key) is not None]
        most = 100 if any(v > 1 for v in shares) else 1
        if any(not 0 < v < most for v in shares):
            out.append('A quantile is a probability, so it has to be between 0 and 1, or between 0 and 100 in percent.')
        if p.get('p1') is not None and p.get('p2') is not None and p['p1'] == p['p2']:
            out.append('The two quantiles have to be different.')
    if spec.get('trmin') is not None and spec.get('trmax') is not None and not spec['trmax'] > spec['trmin']:
        out.append('The truncation is the wrong way round, or leaves nothing -- trmax has to be above trmin.')
    if kind == 'pg' and isinstance(spec.get('values'), Mapping):
        out.extend(_link_problems(spec['values']))
    elif kind == 'pg' and not spec.get('values'):
        pass  # a list not yet filled in is allowed, as it is in the application
    return out


def describe(spec: Optional[Dict[str, Any]]) -> str:
    """A distribution in a few words: ``log-triangular(min=1e-05, max=0.001, mode=0.0001)``."""
    if not spec:
        return 'none'
    kind = spec.get('kind')
    if kind not in KINDS:
        return str(kind)
    label = KINDS[kind][0].lower()
    if kind == 'pg':
        values = spec.get('values')
        if isinstance(values, dict) and isinstance(values.get('h5'), str):
            # Kept in the model's data file (kompartment.io.datalinks): where, not how many.
            row = values.get('row')
            return f"{label} in the data file ({values['h5']}{'' if row is None else f', row {row}'})"
        return f"{label} of {len(values or [])}"
    bits = [f'{k}={v:g}' if isinstance(v, (int, float)) else f'{k}=?'
            for k, v in (spec.get('params') or {}).items()]
    return f"{label}({', '.join(bits)})"
