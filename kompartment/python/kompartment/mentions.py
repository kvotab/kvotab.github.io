"""The model named outside its blocks, followed through a rename.

The equations, the reductions and an app follow a rename in :mod:`.model` and
:mod:`.apps`. What is left is lists of names, each read by something that takes
a name it does not find for one that is not there: the endpoints, the switch
times, the inputs a sample varies (``varied``, as an imported project says it,
and ``partial``, as the application's *Vary only some* does), the inputs of the
last parameter sweep, the pairs drawn together, the categories, the series a
derived output is read off, what a limit or measured data are of, and the
saved views of the chart.

The same walks as the application's ``src/domain/mentions.js``, and the same
results: ``tests/test_app_parity.py`` runs both.
"""

from __future__ import annotations

import math
import re
from decimal import Decimal
from typing import Any, Callable, Dict, Iterable, List, Mapping, Optional, Sequence, Tuple

from .apps import _follow_name, derived_names, rename_app_name
from .jsonio import js_number, js_text, js_text_of

#: The ways a chart cuts a list that are not one of its indices.
_SPLIT_WAYS = ('panel', 'sum')

#: What stands before a parameter's name in a sweep that moves all its values at once.
_EVERY = 'every '


def _each_text(items: Any, fn: Callable[[str], str]) -> None:
    if isinstance(items, list):
        items[:] = [fn(v) if isinstance(v, str) and v else v for v in items]


def _each_field(items: Any, fields: Sequence[str], fn: Callable[[str], str]) -> None:
    if not isinstance(items, list):
        return
    for it in items:
        if not isinstance(it, dict):
            continue
        for f in fields:
            if isinstance(it.get(f), str) and it[f]:
                it[f] = fn(it[f])


def _views(raw: Mapping[str, Any]) -> List[Dict[str, Any]]:
    view = raw.get('view')
    views = view.get('chart_views') if isinstance(view, dict) else None
    return [v for v in views if isinstance(v, dict)] if isinstance(views, list) else []


def _splits(raw: Mapping[str, Any]) -> List[Dict[str, Any]]:
    out: List[Dict[str, Any]] = []
    for v in _views(raw):
        if isinstance(v.get('split'), dict):
            out.extend(s for s in v['split'].values() if isinstance(s, dict))
    return out


def _each_mention(raw: Mapping[str, Any], fn: Callable[[str], str]) -> None:
    """Every place that names a block, a series or a sampled input, put back as ``fn`` gives it."""
    sim = raw.get('simulation')
    if isinstance(sim, dict):
        _each_text(sim.get('endpoints'), fn)
        _each_text(sim.get('switch_times'), fn)
        _each_text(sim.get('varied'), fn)
        _each_text(sim.get('partial'), fn)
        sweep = sim.get('sweep')
        _each_field(sweep.get('axes') if isinstance(sweep, dict) else None, ('of',),
                    lambda key: _EVERY + fn(key[len(_EVERY):]) if key.startswith(_EVERY) else fn(key))
        _each_field(sim.get('correlations'), ('a', 'b', 'group'), fn)
        _each_field(sim.get('categories'), ('output',), fn)
    _each_field(raw.get('derived'), ('of',), fn)
    _each_field(raw.get('references'), ('of',), fn)
    for v in _views(raw):
        picks = v.get('picks')
        _each_field(picks, ('block',), fn)
        for p in picks if isinstance(picks, list) else []:
            if isinstance(p, dict):
                _each_text(p.get('labels'), fn)
        if isinstance(v.get('split'), dict):
            v['split'] = {fn(k): s for k, s in v['split'].items()}


def parted(text: str) -> Tuple[str, str]:
    """A series' label or a sampled input's name as the name and the brackets after it."""
    at = text.find('[')
    if at <= 0 or not text.endswith(']'):
        return text, ''
    end = at - 1 if text[at - 1] == ' ' else at
    return text[:end], text[end:]


# --- the name a derived output is given where nobody has said ----------------------------------

def _fmt_time(n: float) -> str:
    """``fmtTime`` of ``src/domain/timeseries.js``: a number short enough for a name."""
    from .stats.pdf import _to_precision
    if not math.isfinite(n):
        return js_text(n)
    if n != 0 and (abs(n) >= 1e5 or abs(n) < 1e-3):
        t = Decimal(repr(float(_to_precision(n, 4)))).normalize().as_tuple()
        first, *more = map(str, t.digits)
        return f"{'-' if t.sign else ''}{first}{'.' if more else ''}{''.join(more)}e{len(more) + int(t.exponent)}"
    return js_number(float(_to_precision(n, 6)))


def _each_period(n: float, unit: str) -> str:
    """``year`` and 1 as ``each year``, and 10 as ``each 10 years``."""
    if n == 1:
        return f'each {unit}'
    return f"each {_fmt_time(n)} {unit}{'s' if unit in _UNIT_WORDS else ''}"


_UNIT_WORDS = ('second', 'minute', 'hour', 'day', 'week', 'month', 'year')


def peak_name(raw: Mapping[str, Any], d: Mapping[str, Any]) -> str:
    """What a derived output is called where nobody has said: ``Peak of Dose I-129``."""
    from .stats.pdf import _prop, _to_number
    it = re.sub(r' \[([^\n\r\u2028\u2029]*)\]\Z', lambda m: ' ' + m[1].replace(', ', ' '), js_text_of(d, 'of'),
                count=1)
    kind = d.get('kind')
    if kind == 'max':
        return f'Peak of {it}'
    if kind == 'time_of_max':
        return f'Peak time of {it}'
    if kind == 'min':
        return f'Lowest of {it}'
    if kind == 'at_time':
        return f"{it} at {_fmt_time(_to_number(_prop(d, 'at')))}"
    if kind == 'integral':
        return f'Total of {it}'
    sim = raw.get('simulation')
    unit = sim.get('time_unit') if isinstance(sim, dict) else None
    every = _each_period(_to_number(_prop(d, 'period')), 'year' if unit is None else js_text(unit))
    if kind == 'period_mean':
        return f'Mean of {it}, {every}'
    if kind == 'period_sum':
        return f'Total of {it}, {every}'
    if kind == 'period_change':
        return f'Change of {it}, {every}'
    return f'Rate of change of {it}, {every}'


def _derived_of(raw: Mapping[str, Any]) -> List[Dict[str, Any]]:
    derived = raw.get('derived')
    return [d for d in derived if isinstance(d, dict)] if isinstance(derived, list) else []


def _name_of(d: Mapping[str, Any]) -> str:
    return '' if d.get('name') is None else js_text(d['name'])


def auto_named(raw: Mapping[str, Any], d: Mapping[str, Any]) -> bool:
    """Whether one still has the name it was given when it was made."""
    return re.sub(r' \([0-9]+\)\Z', '', _name_of(d)) == peak_name(raw, d)


def _free_derived_name(raw: Mapping[str, Any], wanted: str, own: Mapping[str, Any]) -> str:
    """``wanted``, or that with the first number that makes it no other derived output's."""
    taken = {_name_of(d) for d in _derived_of(raw) if d is not own}
    name, n = wanted, 2
    while name in taken:
        name, n = f'{wanted} ({n})', n + 1
    return name


def _call_derived(raw: Mapping[str, Any], d: Dict[str, Any], name: str) -> None:
    """Calls a derived output something else, wherever it is named. Another that
    was named after it, and by nobody -- the peak of it -- is named again."""
    before = _name_of(d)
    if name == before:
        return
    after = [x for x in _derived_of(raw) if x is not d and js_text_of(x, 'of') == before and auto_named(raw, x)]
    d['name'] = name
    _each_mention(raw, lambda text: name if text == before else text)
    rename_app_name(raw, before, name)
    for x in after:
        _call_derived(raw, x, _free_derived_name(raw, peak_name(raw, x), x))


def _named_again(raw: Mapping[str, Any], follow: Callable[[], None]) -> None:
    """The derived outputs that have the name they were given, given it again
    once what they are of is called something else: a ``Peak of Well I-129`` of
    what is now ``Borehole [I-129]`` says a block the model has not got."""
    auto = [(d, peak_name(raw, d)) for d in _derived_of(raw) if auto_named(raw, d)]
    follow()
    for d, was in auto:
        now = peak_name(raw, d)
        if now != was:
            _call_derived(raw, d, _free_derived_name(raw, now, d))


# --- the two ways a name changes ------------------------------------------------------------------

def retarget_mentions(raw: Mapping[str, Any], new_name_of: Callable[[str], Optional[str]]) -> None:
    """Follows a rename or a move of blocks."""
    own = derived_names(raw)

    def one(text: str) -> str:
        if text in own:
            return text
        name, rest = parted(text)
        return _follow_name(name, new_name_of) + rest
    _named_again(raw, lambda: _each_mention(raw, one))


def _indices_in(inner: str, sep: str, dims: Sequence[str],
                names_of: Callable[[str], Iterable[str]]) -> Optional[Tuple[List[str], Optional[str]]]:
    """The indices written in a label's brackets, one per list, with whatever
    stands after them; None where they are not the lists' own."""
    found: List[str] = []
    rest: Optional[str] = inner
    for d in dims:
        if rest is None:
            return None
        # The longest that fits, so that ``Clay, dry`` is not read as ``Clay``.
        hit = max((n for n in names_of(d) if rest == n or rest.startswith(n + sep)), key=len, default=None)
        if hit is None:
            return None
        found.append(hit)
        rest = None if rest == hit else rest[len(hit) + len(sep):]
    return found, rest


def retarget_mention_indexes(raw: Mapping[str, Any], moves: Mapping[str, Mapping[str, str]],
                             dims_of: Callable[[str], Optional[Sequence[str]]],
                             indices_of: Callable[[str], Iterable[str]]) -> None:
    """Follows index renames: list name -> {old index: new}. ``dims_of`` gives
    the lists a block is indexed by, in their order, or None for no block."""
    if not any(moves.values()):
        return
    own = derived_names(raw)
    known: Dict[str, Dict[str, None]] = {}

    def names_of(name: str) -> Iterable[str]:
        if name not in known:
            known[name] = dict.fromkeys([*moves.get(name, {}), *indices_of(name)])
        return known[name]

    def one(text: str) -> str:
        if text in own:
            return text
        name, rest = parted(text)
        if not rest:
            return text
        dims = None
        for n in (name, name[:max(0, name.rfind(' '))], name[:max(0, name.rfind('.'))]):
            dims = dims_of(n) if n else None
            if dims is not None:
                break
        if not dims or not any(moves.get(d) for d in dims):
            return text
        opens, sep = (' [', ', ') if rest.startswith(' ') else ('[', '][')
        read = _indices_in(rest[len(opens):-1], sep, dims, names_of)
        if read is None:
            return text
        found, after = read
        now = [moves.get(d, {}).get(n, n) for d, n in zip(dims, found)]
        return f"{name}{opens}{sep.join([*now, *([] if after is None else [after])])}]"
    _named_again(raw, lambda: _each_mention(raw, one))
    for s in _splits(raw):
        others = s.get('others')
        if not isinstance(others, dict):
            continue
        for name, how in others.items():
            if isinstance(how, str) and how not in _SPLIT_WAYS:
                others[name] = moves.get(name, {}).get(how, how)


def rename_mention_list(raw: Mapping[str, Any], old: str, new: str) -> None:
    """Follows a list rename: only a saved view of the chart names a list."""
    for s in _splits(raw):
        if s.get('lines') == old:
            s['lines'] = new
        if isinstance(s.get('others'), dict):
            s['others'] = {(new if k == old else k): v for k, v in s['others'].items()}
