"""The project a run is built from: a model file read, normalised and checked.

A port of ``Project`` in ``src/domain/project.js``. It takes the model as the
file has it -- or as :class:`kompartment.Model` holds it -- and produces the
typed, validated shape the builder reads: every block with its defaults, its
dimensions and its entries resolved; the index space; the decay model; the
connections' ends qualified; disabled blocks set aside. Anything the
application would refuse to load is refused here with the same message, as a
:class:`ValidationError`.
"""

from __future__ import annotations

import copy
import math
import re
from typing import Any, Callable, Dict, Iterable, List, Optional, Sequence, Set

import numpy as np

from .. import decay as _decay
from ..blocks import joined_targets, point_pairs
from ..ends import no_flux_why
from ..errors import KompartmentError
from ..io.csv import JS_WHITESPACE, js_to_number
from ..io.datalinks import unresolved as unresolved_links
from ..jsonio import dumps, js_key, js_text, js_text_of
from ..jsonio import js_number as number_text
from ..indexlists import (
    clashing_dimensions, clashing_dimensions_why, derive_block_lists, derive_elements, desugar_nuclides,
    list_applies, list_applies_why, shared_dims, summed_dims,
)
from ..indexlists import index_name as _index_name
from ..keys import COLLECTIONS, migrate_keys
from ..names import NAME_RE, RESERVED, is_within, qualified_name, resolve_reference, system_of, system_paths
from ..simulation import DEFAULTS as DEFAULT_SIMULATION
from ..simulation import TIME_UNITS, shorthand_points
from .farfield import (FARF_DEFAULTS, FARF_EQUATION_KEYS, FARF_NUCLIDE_KEYS, FARF_STRUCTURE_KEYS,
                       FARF_SURFACE_DEFAULTS, SURFACE_KEY, surface_of)
from .farfield import geometry_problem, rock_problem, structure_problem
from .. import jsmath
from .indexspace import IndexError_, IndexSpace

MAX_OUTPUT_POINTS = 100000
SECONDS_PER_YEAR = 365.25 * 24 * 3600
LN2 = math.log(2)
DECAY_UNITS = ('Bq', 'mol')
SPACINGS = ('log', 'linear', 'series', 'solver', 'both')
INTERPOLATIONS = ('linear', 'extrapolate', 'below', 'above', 'nearest')
OPERATIONS = ('sum', 'product', 'min', 'max', 'mean', 'percentile')
AGGREGATE_OPERATIONS = ('sum', 'product', 'min', 'max', 'mean')
EXTREMES = ('max', 'min')
DIRECTIONS = ('rising', 'falling', 'both')
FAILURES = ('never', 'at', 'uniform', 'exponential', 'weibull')
FAILURE_KEYS = {
    'never': (), 'at': ('fail_at',), 'uniform': ('fail_from', 'fail_to'),
    'exponential': ('fail_start', 'fail_rate'), 'weibull': ('fail_start', 'fail_scale', 'fail_shape'),
}
FAILURE_LABEL = {
    'never': 'never', 'at': 'all at one time', 'uniform': 'evenly over a window',
    'exponential': 'at a constant rate', 'weibull': 'Weibull',
}
WASTE_NUCLIDE_KEYS = ('inventory', 'irf', 'degradation_rate')
WASTE_SINGLE_KEYS = ('fail_at', 'fail_from', 'fail_to', 'fail_start', 'fail_rate', 'fail_scale', 'fail_shape')
WASTE_EQUATION_KEYS = WASTE_NUCLIDE_KEYS + WASTE_SINGLE_KEYS
WASTE_LABEL = {
    'inventory': 'Inventory', 'irf': 'Instant release fraction', 'degradation_rate': 'Matrix degradation rate',
    'fail_at': 'Fail at', 'fail_from': 'Failures from', 'fail_to': 'Failures until', 'fail_start': 'Failures start',
    'fail_rate': 'Failure rate', 'fail_scale': 'Weibull scale', 'fail_shape': 'Weibull shape',
}
WASTE_DEFAULTS: Dict[str, Any] = {
    'failure': 'never', 'packages': 1, 'inventory': '0', 'irf': '0', 'degradation_rate': '0',
    'fail_at': '', 'fail_from': '', 'fail_to': '', 'fail_start': '0', 'fail_rate': '', 'fail_scale': '',
    'fail_shape': '1', 'handle_decay': True,
}
TIMINGS = ('at', 'poisson', 'trigger')
ACTIONS = ('fail', 'move')
# `trigger` is an equation in the sense a snapshot's is: its one token names the
# trigger that sets the event off (``DIS_EQUATION_KEYS`` in disruption.js).
DIS_EQUATION_KEYS = ('at', 'rate', 'from', 'until', 'trigger')
DIS_DEFAULTS: Dict[str, Any] = {'timing': 'at', 'at': '', 'rate': '', 'from': '', 'until': '', 'trigger': '',
                                'sampled': True, 'actions': []}
# What each timing reads as a value; a trigger is read as a name, by the builder.
TIMING_KEYS = {'at': ('at',), 'poisson': ('rate', 'from', 'until'), 'trigger': ()}
TRANSPORT_ROLES = {'compartment': ('begin', 'end'), 'expression': ('number', 'counter', 'operation')}

INTERPOLATION_FROM_ECO = {
    'Interpolation-Use End Values': 'linear', 'Interpolation-Extrapolation': 'extrapolate',
    'Use Input Below': 'below', 'Use Input Above': 'above', 'Use Input Nearest': 'nearest',
}
OPERATION_FROM_ECO = {
    'SUM': 'sum', 'PRODUCT': 'product', 'MIN': 'min', 'MAX': 'max', 'MEAN': 'mean', 'PERCENTILE': 'percentile',
    'Sum': 'sum', 'Product': 'product', 'Minimum': 'min', 'Maximum': 'max', 'Mean': 'mean',
    'Percentile': 'percentile',
}
DIRECTION_FROM_ECO = {'RIGHT': 'rising', 'LEFT': 'falling', 'BOTH': 'both'}

VALUE_KEYS: Dict[str, Sequence[str]] = {
    'compartment': ('initial', 'abstol', 'non_negative', 'dydt'),
    'function': ('equation',),
    # The rate alone: whether it is multiplied by the donor is one setting of
    # the whole transfer, and an entry that says otherwise is refused (``_block``).
    'transfer': ('rate',),
    'expression': ('equation',),
    'parameter': ('value', 'pdf'),
    'inflow': ('rate',),
    # `realisations` beside the points they vary: the table's curves, one per realisation (builder.py).
    'lookup': ('points', 'realisations'),
    'index_reduction': ('target',),
    'block_reduction': ('targets',),
    'min_max': ('target', 'reset_trigger', 'start_trigger', 'stop_trigger'),
    'running_mean': ('target', 'reset_trigger', 'start_trigger', 'stop_trigger'),
    'snapshot': ('target', 'trigger', 'initial'),
    'delay': ('target', 'delay'),
    'trigger': ('first', 'second', 'direction'),
    'farfield': FARF_EQUATION_KEYS,
    'waste_package': WASTE_EQUATION_KEYS,
    'event': DIS_EQUATION_KEYS,
}

BLOCK_COLLECTIONS = (
    'parameters', 'compartments', 'expressions', 'transfers', 'inflows', 'lookups', 'index_reductions',
    'block_reductions', 'functions', 'min_maxes', 'running_means', 'snapshots', 'delays', 'triggers',
    'farfields', 'waste_packages', 'events',
)
KIND_OF = {
    'parameters': 'parameter', 'compartments': 'compartment', 'expressions': 'expression',
    'transfers': 'transfer', 'inflows': 'inflow', 'lookups': 'lookup', 'index_reductions': 'index_reduction',
    'block_reductions': 'block_reduction', 'functions': 'function', 'min_maxes': 'min_max',
    'running_means': 'running_mean', 'snapshots': 'snapshot', 'delays': 'delay', 'triggers': 'trigger',
    'farfields': 'farfield', 'waste_packages': 'waste_package', 'events': 'event',
}

DEFAULTS: Dict[str, Dict[str, Any]] = {
    'compartment': {'initial': '0', 'non_negative': True, 'handle_decay': True, 'color': None, 'unit': 'Bq'},
    'transfer': {'from': None, 'to': None, 'rate': '0', 'multiply_by_donor': True, 'unit': '1/year'},
    'expression': {'equation': '0', 'unit': ''},
    'parameter': {'value': 0, 'unit': ''},
    'inflow': {'to': None, 'rate': '0', 'unit': 'Bq/year'},
    'lookup': {'points': [], 'interpolation': 'linear', 'cyclic': False, 'argument': None, 'unit': ''},
    'index_reduction': {'target': None, 'operation': 'sum', 'percentile': None, 'unit': ''},
    'block_reduction': {'targets': [], 'operation': 'sum', 'unit': ''},
    'function': {'parameters': [], 'equation': '', 'unit': ''},
    'min_max': {'target': '0', 'operation': 'max', 'reset_trigger': None, 'start_trigger': None,
                'stop_trigger': None, 'unit': ''},
    'running_mean': {'target': '0', 'reset_trigger': None, 'start_trigger': None, 'stop_trigger': None, 'unit': ''},
    'snapshot': {'target': '0', 'trigger': None, 'initial': '0', 'unit': ''},
    'delay': {'target': '0', 'delay': '0', 'unit': ''},
    'trigger': {'first': '0', 'second': '0', 'direction': 'rising', 'unit': ''},
    'farfield': {**FARF_DEFAULTS, 'unit': ''},
    'waste_package': {**WASTE_DEFAULTS, 'unit': ''},
    'event': {**DIS_DEFAULTS, 'unit': ''},
}

INDEX_NAME_BAD = re.compile('[\r\n  <>]')


class ValidationError(KompartmentError):
    """A model the application would refuse to load. ``block`` names the block
    the problem is about, when it is about one."""

    def __init__(self, message: str, block: Any = None) -> None:
        super().__init__(f'{js_text(block)}: {message}' if js_truthy(block) else message)
        self.block = block
        self.problems = [str(self)]


def js_number(v: Any) -> float:
    """``Number(v)``: text read by JavaScript's grammar (``io.csv.js_to_number``) --
    ``1_000``, ``inf`` and ``infinity`` are NaN, ``0x10`` is 16, blank is 0 -- not by
    Python's ``float``, which reads the first three as numbers and refuses the fourth."""
    if v is None:
        return 0.0
    if isinstance(v, bool):
        return 1.0 if v else 0.0
    if isinstance(v, (int, float)):
        return float(v)
    return js_to_number(v)


def js_truthy(v: Any) -> bool:
    """JavaScript's truthiness (``!!v``): null, false, 0, NaN and the empty
    string are false; everything else -- an empty dictionary or list too -- is
    true."""
    if v is None or v is False:
        return False
    if v is True:
        return True
    if isinstance(v, (int, float)):
        return not (v == 0 or v != v)
    if isinstance(v, str):
        return v != ''
    return True


def js_truthy_switch(v: Any, default: bool) -> bool:
    if default:
        return v is not False and v != 'false' and v != 0
    return v is True or v == 'true' or v == 1


def _text(v: Any) -> str:
    """``String(v ?? '')``: what a file has where a text goes."""
    return '' if v is None else js_text(v)


def _one_name(name: Any) -> Any:
    """A list of one name, which a file may have where a name belongs, is that name."""
    return js_text(name) if isinstance(name, list) and NAME_RE.fullmatch(js_text(name)) else name


def _members(v: Any) -> Dict[str, Any]:
    """``{...v}``: an object's own members, a list's and a text's numbered from 0,
    and none of what has none."""
    if isinstance(v, dict):
        return dict(v)
    return {str(i): x for i, x in enumerate(v)} if isinstance(v, (list, str)) else {}


def value_at(block: Dict[str, Any], key: str, tuple_by_list: Dict[str, str]) -> Any:
    """The value of ``key`` at one index tuple: the most specific matching entry,
    else the block's own."""
    best = None
    best_score = -1
    for entry in block.get('entries') or []:
        if key not in entry:
            continue
        score = 0
        ok = True
        for list_name, index_name in (entry.get('index') or {}).items():
            if tuple_by_list.get(list_name) != index_name:
                ok = False
                break
            score += 1
        if ok and score > best_score:
            best_score = score
            best = entry[key]
    if best_score >= 0:
        return best
    return block.get(key)


def entry_lookup(block: Dict[str, Any], key: str) -> Callable[[Dict[str, str]], Any]:
    """``value_at(block, key, tup)`` as a function of ``tup``, for reading one
    key at every index tuple of a block: its entries indexed once, by the
    lists each names, rather than scanned for every tuple. The same answer --
    the most specific matching entry, the first of them on a tie, else the
    block's own value -- and the very same objects."""
    groups: Dict[Any, Dict[Any, Any]] = {}
    for pos, entry in enumerate(block.get('entries') or []):
        if key not in entry:
            continue
        index = entry.get('index') or {}
        values = tuple(index.values())
        try:
            hash(values)
        except TypeError:
            return lambda tup: value_at(block, key, tup)
        group = groups.setdefault(tuple(index.keys()), {})
        if values not in group:
            group[values] = (pos, entry[key])
    own = block.get(key)
    if not groups:
        return lambda tup: own
    # Most specific first: a less specific group can only lose to a hit.
    order = sorted(groups.items(), key=lambda item: -len(item[0]))

    def look(tup: Dict[str, str]) -> Any:
        best_score = -1
        best_pos = -1
        best: Any = None
        for lists, group in order:
            score = len(lists)
            if score < best_score:
                break
            hit = group.get(tuple(tup.get(name) for name in lists))
            if hit is not None and (score > best_score or hit[0] < best_pos):
                best_score, best_pos, best = score, hit[0], hit[1]
        return best if best_score >= 0 else own
    return look


def has_dydt(block: Dict[str, Any]) -> bool:
    def is_set(v: Any) -> bool:
        return isinstance(v, str) and v.strip(JS_WHITESPACE) != ''
    return is_set(block.get('dydt')) or any(is_set(e.get('dydt')) for e in block.get('entries') or [])


def lam(nuclide: Optional[str], time_unit: str, half_lives: Dict[str, float]) -> float:
    """Decay constant per ``time_unit``: ln 2 over the half-life converted into it."""
    hl = half_lives.get(js_text(nuclide)) if nuclide is not None else None
    if hl is None or not math.isfinite(hl):
        return 0.0
    return LN2 / (hl / TIME_UNITS[time_unit])


def build_decay_model(names: Sequence[str], time_unit: str, half_lives: Dict[str, float],
                      decay_unit: str, chains: Sequence[Sequence[Any]]) -> Dict[str, Any]:
    """Decay constants and, per nuclide, the parents growing into it with their
    coefficients (``buildDecayModel``)."""
    idx = {js_key(n): i for i, n in enumerate(names)}
    lambdas = [lam(n, time_unit, half_lives) for n in names]
    parents: List[List[Dict[str, Any]]] = [[] for _ in names]
    amounts = decay_unit == 'mol'
    for pair in chains:
        parent, daughter, ratio = pair[0], pair[1], pair[2] if len(pair) > 2 else 1
        pi = idx.get(parent)
        di = idx.get(daughter)
        if pi is None or di is None:
            continue
        parents[di].append({'index': pi, 'lambda': lambdas[pi] if amounts else lambdas[di], 'ratio': float(ratio)})
    return {'names': list(names), 'lambdas': lambdas, 'parents': parents}


def _shown(text: str) -> str:
    """A name with its unusable characters shown, so that a message stays one line."""
    return INDEX_NAME_BAD.sub('?', text)


def _check_index_name(name: Any, list_name: Any) -> str:
    text = _text(name)
    if not text.strip(JS_WHITESPACE):
        raise ValidationError(f"An index of '{js_text(list_name)}' has no name", list_name)
    if INDEX_NAME_BAD.search(text):
        raise ValidationError(f"'{_shown(text)}' is not a usable index name: an index may not contain a line break "
                              'or angle brackets', list_name)
    return text


def normalise_index_lists(raw_lists: Sequence[Dict[str, Any]]) -> List[Dict[str, Any]]:
    for l in raw_lists or []:
        if isinstance(l, dict) and js_truthy(l.get('derived')):
            continue
        named = l.get('name') if isinstance(l, dict) else None
        if not NAME_RE.fullmatch(_text(named)):
            said = _shown(js_text_of(l, 'name'))
            raise ValidationError(f"'{said}' is not a valid index list name (letters, digits and underscore; must "
                                  'not start with a digit)', said)
        if js_key(named) in RESERVED:
            raise ValidationError(f"'{named}' is a reserved name", named)
        seen: Set[str] = set()
        for i in l.get('indices') or []:
            name = _check_index_name(_index_name(i), named)
            if name in seen:
                raise ValidationError(f"'{name}' appears twice in index list '{js_text(named)}'. Two indices of the "
                                      'same name are one address for two positions: everything indexed by the list '
                                      'would carry a slot nothing can reach.', named)
            seen.add(name)

    def names_of(l: Dict[str, Any]) -> Set[Any]:
        return {js_key(_index_name(i)) for i in l.get('indices') or []}

    for l in raw_lists or []:
        if js_truthy(l.get('derived')) or not isinstance(l.get('mapping'), dict):
            continue
        target = next((x for x in raw_lists if x.get('name') == l['mapping'].get('to')), None)
        if target is None:
            continue
        own = names_of(l)
        theirs = names_of(target)
        said = js_text(l['name'])
        for pair in l['mapping'].get('pairs') or []:
            frm, to = (pair.get('from'), pair.get('to')) if isinstance(pair, dict) else (None, None)
            if js_key(frm) not in own:
                raise ValidationError(f"Index list '{said}' maps '{_shown(js_text_of(pair, 'from'))}', which is not "
                                      'one of its indices', l['name'])
            if js_key(to) not in theirs:
                raise ValidationError(f"Index list '{said}' maps '{js_text(frm)}' onto "
                                      f"'{_shown(js_text_of(pair, 'to'))}', which is not an index of "
                                      f"'{js_text(target['name'])}'", l['name'])
    out = []
    for l in raw_lists or []:
        d: Dict[str, Any] = {'name': _one_name(l.get('name')),
                             'for_contaminants': js_truthy(l.get('for_contaminants'))}
        for key in ('for_nuclides', 'for_scenarios', 'for_elements'):
            if js_truthy(l.get(key)):
                d[key] = True
        for key in ('sub_set_of', 'mapping', 'comment'):
            if js_truthy(l.get(key)):
                d[key] = l[key]
        if js_truthy(l.get('derived')):
            d['derived'] = True
        for key in ('auto', 'note'):
            if js_truthy(l.get(key)):
                d[key] = l[key]
        idx = []
        for i in l.get('indices') or []:
            if isinstance(i, str):
                idx.append({'name': i, 'enabled': True})
            else:
                e = {'name': i.get('name'), 'enabled': i.get('enabled') is not False}
                unit = _text(i.get('unit')).strip(JS_WHITESPACE)
                if unit:
                    e['unit'] = unit
                idx.append(e)
        d['indices'] = idx
        out.append(d)
    return out


def normalise_series(raw: Any) -> List[Dict[str, Any]]:
    out = []
    for spec in raw if isinstance(raw, list) else []:
        if not isinstance(spec, dict):
            continue
        kind = series_kind_of(spec)
        if kind == 'times':
            times = sorted(v for v in (js_number(x) for x in spec.get('times') or []) if math.isfinite(v))
            if times:
                out.append({'kind': 'times', 'times': times})
            continue
        pts = js_number(spec.get('points', 0))
        points = int(math.floor(pts + 0.5)) if math.isfinite(pts) else 0
        if not (points >= 2):
            continue

        def num(v: Any) -> Optional[float]:
            if v is None or v == '':
                return None
            n = js_number(v)
            return n if math.isfinite(n) else None

        out.append({'kind': kind, 'points': points, 'from': num(spec.get('from')), 'to': num(spec.get('to'))})
    return out


def series_kind_of(spec: Dict[str, Any]) -> str:
    if isinstance(spec.get('times'), list):
        return 'times'
    named = js_text(next((spec[k] for k in ('kind', 'spacing') if spec.get(k) is not None), 'log'))
    return 'linear' if named == 'linear' else ('times' if named == 'times' else 'log')


def _gone(v: Any) -> bool:
    """Whether one of a point's two numbers is not there: nothing, or text with nothing in it."""
    return v is None or (isinstance(v, str) and v.strip(JS_WHITESPACE) == '')


def normalise_points(points: Any, block_name: str) -> List[List[Any]]:
    if points is None:
        return []
    if not isinstance(points, list):
        raise ValidationError('Lookup points must be a list of [x, y] pairs', block_name)
    out = []
    for i, pt in enumerate(point_pairs(points)):
        x, y, pdf = [*(pt if isinstance(pt, list) else []), None, None, None][:3]
        nx, ny = (math.nan if _gone(v) else js_number(v) for v in (x, y))
        if not math.isfinite(nx) or not math.isfinite(ny):
            sx, sy = ('nothing' if _gone(v) else js_text(v) for v in (x, y))
            raise ValidationError(f'Lookup point {i + 1} is ({sx}, {sy}); both parts must be numbers', block_name)
        out.append([nx, ny, pdf] if js_truthy(pdf) else [nx, ny])
    return out


def normalise_targets(targets: Any, block_name: str) -> List[str]:
    if targets is None:
        return []
    if isinstance(targets, str):
        return joined_targets(targets)
    if not isinstance(targets, list):
        raise ValidationError('Aggregate targets must be a list of block names', block_name)
    return [t for t in (js_text(t).strip(JS_WHITESPACE) for t in targets) if t]


def normalise_entry_index(index: Any, material_list_name: Optional[str], dims: Sequence[str]) -> Dict[str, str]:
    if index is None:
        return {}
    if isinstance(index, str):
        lst = dims[0] if len(dims) == 1 else material_list_name
        if not lst:
            raise ValidationError(f"Entry index '{index}' is ambiguous: name the index list explicitly, as "
                                  f'{{ "ListName": "{index}" }}')
        return {lst: index}
    if isinstance(index, list):
        if len(index) != len(dims):
            raise ValidationError(f'Entry index has {len(index)} component(s) but the block has {len(dims)} '
                                  'dimension(s)')
        return {dims[i]: v for i, v in enumerate(index) if v is not None}
    if not isinstance(index, dict):
        raise ValidationError(f"Entry index '{js_text(index)}' is not an index: write it as a name, a list of names, "
                              'or an object keyed by index list.')
    return dict(index)


def normalise_entries(raw: Dict[str, Any], kind: str, material_list_name: Optional[str],
                      dims: Sequence[str]) -> List[Dict[str, Any]]:
    out: List[Dict[str, Any]] = []
    keys = VALUE_KEYS[kind]
    for e in raw.get('entries') or []:
        if not isinstance(e, dict):
            # Of no index and with no value: it stands for nothing, in its place.
            out.append({'index': {}})
            continue
        index = normalise_entry_index(e.get('index'), material_list_name, dims)
        values = {k: e[k] for k in keys if k in e}
        if kind == 'lookup' and 'points' in values:
            values['points'] = normalise_points(values['points'], raw.get('name', ''))
        if kind == 'block_reduction' and 'targets' in values:
            values['targets'] = normalise_targets(values['targets'], raw.get('name', ''))
        if 'non_negative' in values:
            v = values['non_negative']
            values['non_negative'] = v is not False and v != 'false' and v != 0
        if kind == 'trigger' and 'direction' in values:
            # In the words the block's own is read in; one left empty is the block's.
            d = values.pop('direction')
            if d is not None and d != '':
                values['direction'] = DIRECTION_FROM_ECO.get(js_text(d).strip(JS_WHITESPACE).upper()) or d
        if kind == 'farfield' and material_list_name and material_list_name in index:
            values = {k: v for k, v in values.items() if k in FARF_NUCLIDE_KEYS}
        if kind == 'waste_package' and material_list_name and material_list_name in index:
            values = {k: v for k, v in values.items() if k in WASTE_NUCLIDE_KEYS}
        out.append({'index': index, **values})
    init = raw.get('initial')
    if kind == 'compartment' and isinstance(init, dict) and material_list_name:
        for nuc, v in init.items():
            out.append({'index': {material_list_name: nuc}, 'initial': js_text(v)})
    if kind == 'parameter' and material_list_name:
        for nuc, v in _members(raw.get('values_by_nuclide')).items():
            out.append({'index': {material_list_name: nuc}, 'value': js_number(v)})
    return out


def normalise_actions(raw: Any) -> List[Dict[str, Any]]:
    if not isinstance(raw, list):
        return []
    out = []
    for a in raw:
        if not isinstance(a, (dict, list)):
            continue
        a = a if isinstance(a, dict) else {}
        d: Dict[str, Any] = {'kind': 'move' if a.get('kind') is None else js_text(a['kind']),
                             'fraction': '1' if a.get('fraction') is None else js_text(a['fraction'])}
        if d['kind'] == 'fail':
            d['block'] = None if a.get('block') is None else js_text(a['block'])
        else:
            d['from'] = None if a.get('from') is None else js_text(a['from'])
            d['to'] = None if a.get('to') is None or a.get('to') == '' else js_text(a['to'])
        out.append(d)
    return out


def summed_dims_why(flux: str, end: str, end_name: str, dims: Sequence[str], size_of: Any = None) -> str:
    named = [f"'{d}'" for d in dims]
    lst = f"{', '.join(named[:-1])} and {named[-1]}" if len(named) > 1 else named[0]
    sizes = [size_of(d) if size_of else None for d in dims]
    count = int(np.prod(sizes)) if all(sizes) else None
    over = f'all {count} of them' if count else 'all of them'
    each = f'each of the {count} of them' if count else 'each of them'
    body = (f": the flux would be added up over {over} and delivered into the one '{end_name}' cell." if end == 'to'
            else f": the flux would be taken out of the one '{end_name}' cell once for {each}.")
    return (f"'{flux}' is indexed by {lst}, which '{end_name}' is not{body} Give both ends the same dimensions, or "
            f"tick \"sum extra indices\" on '{flux}' to ask for that total on purpose.")


class Project:
    """A model, normalised and validated as the application loads one."""

    def __init__(self, raw: Dict[str, Any]) -> None:
        raw = migrate_keys(copy.deepcopy(raw))
        # A list of values kept in a data file and not read is no list at all: sampled, the parameter would sit
        # at its deterministic value in every realisation without a word (see kompartment.io.datalinks).
        unread = unresolved_links(raw)
        if unread:
            raise ValidationError(unread)
        self.name = raw.get('name') if raw.get('name') is not None else 'Untitled project'
        self.description = raw.get('description') if raw.get('description') is not None else ''
        sim = dict(DEFAULT_SIMULATION)
        sim.update(_members(raw.get('simulation')))
        self.simulation = sim
        for key in ('start_time', 'end_time', 'output_points', 'rtol', 'abstol'):
            v = sim.get(key)
            if v is None and key in ('start_time', 'end_time'):
                sim[key] = 0  # what null counts as, compared and calculated with
            if v is None or (isinstance(v, (int, float)) and not isinstance(v, bool)):
                continue
            n = js_number(v)
            if not math.isfinite(n):
                raise ValidationError(f"'{js_text(v)}' is not a number, and {key.replace('_', ' ')} has to be one")
            sim[key] = n
        # An order is which formula a step takes, and the counts count steps:
        # whole numbers, as the application has them.
        for key, least, most, whole in (('max_step', 0, math.inf, False), ('initial_step', 0, math.inf, False),
                                        ('max_steps', 1, math.inf, True), ('max_order', 1, 5, True),
                                        ('min_order', 1, 5, True), ('newton_kappa', 0, 1, False),
                                        ('max_jac_age', 1, math.inf, True), ('below_tol_run', 0, math.inf, True),
                                        ('stagnation_tol', 0, 1, False)):
            v = sim.get(key)
            if v is None or v == '':
                sim.pop(key, None)
                continue
            n = js_number(v)
            if not math.isfinite(n) or n < least or n > most or (whole and not float(n).is_integer()):
                rng = f'of at least {least}' if most == math.inf else f'between {least} and {most}'
                raise ValidationError(f"'{js_text(v)}' is not a {key.replace('_', ' ')}: "
                                      f"a {'whole number' if whole else 'number'} {rng}")
            sim[key] = n
        if sim.get('min_order') is not None and js_number(sim['min_order']) > js_number(sim.get('max_order', 5)):
            raise ValidationError(f"The lowest order ({js_text(sim['min_order'])}) is above the highest "
                                  f"({js_text(sim.get('max_order', 5))})")
        for key, allowed in (('error_norm', ('rms', 'max')), ('matrix', ('auto', 'refactor', 'sparse', 'dense')),
                             ('jacobian', ('analytic', 'numeric'))):
            v = sim.get(key)
            if v is None or v == '':
                sim.pop(key, None)
                continue
            if v not in allowed:
                raise ValidationError(f"'{js_text(v)}' is not a {key.replace('_', ' ')} ({', '.join(allowed)})")
        sim['norm_control'] = js_truthy_switch(sim.get('norm_control'), False)
        sim['bdf'] = js_truthy_switch(sim.get('bdf'), False)
        sim['non_negative'] = js_truthy_switch(sim.get('non_negative', True), True)
        sim['mass_balance'] = js_truthy_switch(sim.get('mass_balance'), False)
        sim['auto_abstol'] = js_truthy_switch(sim.get('auto_abstol'), False)
        n = js_number(sim.get('iterations'))
        n = math.floor(n + 0.5) if math.isfinite(n) else n
        sim['iterations'] = int(n) if math.isfinite(n) and n > 0 else 1000
        s = js_number(sim.get('seed'))
        sim['seed'] = int(math.floor(s + 0.5)) if math.isfinite(s) else 1
        if sim.get('sampling') != 'random':
            sim['sampling'] = 'latin'
        if js_key(sim.get('time_unit')) not in TIME_UNITS:
            raise ValidationError(f"Unknown time unit '{js_text(sim.get('time_unit'))}'")
        if sim.get('spacing') not in SPACINGS:
            raise ValidationError(f"'{js_text(sim.get('spacing'))}' is not a way of choosing output times "
                                  f"({', '.join(SPACINGS)})")
        self.output_times = normalise_series(sim.get('output_times'))
        sim['output_times'] = self.output_times
        self.output_mode = 'solver' if sim['spacing'] == 'solver' else ('both' if sim['spacing'] == 'both' else 'grid')
        self.solver_points = self.output_mode != 'grid'

        self.nuclides = list(raw['nuclides']) if isinstance(raw.get('nuclides'), (list, str)) else []
        self.decay_unit = js_text('Bq' if raw.get('decay_unit') is None else raw['decay_unit']).strip(JS_WHITESPACE)
        ceiling = js_number(sim.get('decay_ceiling')) if sim.get('decay_ceiling') is not None else math.nan
        self.decay_ceiling = ceiling if math.isfinite(ceiling) and ceiling > 0 else math.inf
        if self.decay_unit not in DECAY_UNITS:
            raise ValidationError(f"Unknown decay unit '{self.decay_unit}' ({' or '.join(DECAY_UNITS)})")
        self.half_lives_override = _members(raw.get('half_lives'))
        self.half_lives: Dict[str, float] = {n: h for n, h in _icrp_half_lives().items()}
        for nuc, v in self.half_lives_override.items():
            if v is None:
                continue
            if re.fullmatch(r'stable|inf(inity)?', js_text(v).strip(JS_WHITESPACE), re.I | re.A):
                self.half_lives[nuc] = math.inf
                continue
            years = js_number(v)
            if not math.isfinite(years) or years <= 0:
                raise ValidationError(f"The half-life of '{nuc}' must be a number of years greater than zero, or "
                                      f"'stable' -- '{js_text(v)}' is neither.", nuc)
            self.half_lives[nuc] = years
        # A list stated -- an empty one too, which means no decay chains --
        # replaces the default pairs, as the application reads it.
        chains = raw.get('chains')
        self.chains_override = [list(c) for c in chains] if _decay.chains_stated(chains) else None
        self._raw = raw
        for pair in self.chains_override or []:
            parent = pair[0] if len(pair) > 0 else None
            daughter = pair[1] if len(pair) > 1 else None
            named = '[' + ', '.join(_json(x) for x in pair) + ']'
            if (not isinstance(parent, str) or not parent.strip(JS_WHITESPACE)
                    or not isinstance(daughter, str) or not daughter.strip(JS_WHITESPACE)):
                raise ValidationError(f'A decay pair is [parent, daughter, branching]; {named} does not name two '
                                      'nuclides.')
            ratio = pair[2] if len(pair) > 2 else None
            r = 1.0 if len(pair) < 3 else js_number(ratio)
            if not math.isfinite(r) or r <= 0 or r > 1:
                raise ValidationError(f"The branching from '{parent}' to '{daughter}' must be greater than zero and "
                                      f"at most 1; {named} gives {'none' if len(pair) < 3 else _json(ratio)}.")
            if len(pair) < 3:
                pair.append(1)

        declared = desugar_nuclides(raw)
        lists = derive_block_lists(derive_elements(declared), raw)
        self._derived_lists = {l['name'] for l in lists if isinstance(l, dict) and l.get('derived')}
        self.index_lists = normalise_index_lists(lists)
        try:
            self.index_space = IndexSpace(self.index_lists)
        except IndexError_ as e:
            raise ValidationError(str(e), e.detail) from None
        materials = self.index_space.material_list()
        self.material_list_name = materials.name if materials else None
        nuc = self.index_space.nuclide_list()
        self.nuclide_list_name = nuc.name if nuc else self.material_list_name
        self.chains = (self.chains_override if self.chains_override is not None
                       else [list(p) for p in _decay.default_chains(self.material_names)])
        if raw.get('scenario') is not None and self.index_space.set_scenario(raw['scenario']) is None:
            sc = self.index_space.scenarios()
            self.index_space.set_scenario(sc[0] if sc else None)
        self.scenario = self.index_space.scenario
        self.scenarios = self.index_space.scenarios()

        self._ends_by_name: Optional[Dict[str, Dict[str, Any]]] = None
        self.blocks: Dict[str, List[Dict[str, Any]]] = {}
        for collection in BLOCK_COLLECTIONS:
            kind = KIND_OF[collection]
            # What is no object is a block that says nothing, not even its name: refused with it.
            self.blocks[collection] = [self._block(b if isinstance(b, dict) else {}, kind)
                                       for b in raw.get(collection) or []]

        def listed(paths: Any) -> List[str]:
            """The sub-systems a list of the file names, each of them once."""
            texts = (_text(p).strip(JS_WHITESPACE) for p in paths) if isinstance(paths, list) else ()
            return list(dict.fromkeys(t for t in texts if t))

        self.disabled: Set[str] = set()
        self.disabled_systems = listed(raw.get('disabled_systems'))

        def off_by_system(block: Dict[str, Any]) -> Optional[str]:
            home = system_of(block)
            if not home:
                return None
            hits = sorted((p for p in self.disabled_systems if is_within(home, p)), key=len)
            return hits[0] if hits else None

        self.off_reasons: Dict[str, str] = {}
        self.switched_off: Dict[str, List[Dict[str, Any]]] = {}
        for collection in BLOCK_COLLECTIONS:
            kept, off = [], []
            for b in self.blocks[collection]:
                by = None if b.get('enabled') is False else off_by_system(b)
                if b.get('enabled') is False or by:
                    self.disabled.add(b['qname'])
                    off.append(b)
                    if by:
                        self.off_reasons[b['qname']] = f"it is in '{by}', which is disabled"
                else:
                    kept.append(b)
            self.blocks[collection] = kept
            if off:
                self.switched_off[collection] = off
        self.systems = system_paths(raw.get('systems') or [], raw.get('transports') or [],
                                    (system_of(b) for c in COLLECTIONS for b in raw.get(c) or []
                                     if isinstance(b, dict)))
        self.transports = listed(raw.get('transports'))
        for p in self.disabled_systems:
            if p not in self.systems:
                raise ValidationError(f"'{p}' is listed as a disabled sub-system, but there is no sub-system of that "
                                      'name', p)
        self._resolve_endpoints()
        self.layout = _members(raw.get('layout'))
        self.shapes = copy.deepcopy(raw.get('shapes')) if isinstance(raw.get('shapes'), list) else []
        self.derived = copy.deepcopy(raw.get('derived')) if isinstance(raw.get('derived'), list) else []
        self.view = _members(raw['view']) if js_truthy(raw.get('view')) else None
        self.validate()
        if not all(isinstance(i['name'], str) for l in self.index_lists for i in l['indices']):
            self._name_indices_in_text()

    def _name_indices_in_text(self) -> None:
        """Gives every index the text of its name, where a file has something else for one: a number, mostly. The
        lists, their mappings and the entries' indices are held against each other as they are written
        (:meth:`validate`); a run writes, joins and looks up names."""
        for l in self.index_lists:
            for i in l['indices']:
                i['name'] = js_text(i['name'])
            if l.get('mapping') and l['mapping'].get('pairs'):
                l['mapping'] = {**l['mapping'], 'pairs': [{**p, 'from': js_text(p['from']), 'to': js_text(p['to'])}
                                                          for p in l['mapping']['pairs']]}
        self.nuclides = [n if n is None else js_text(n) for n in self.nuclides]
        for b in [b for held in (self.blocks, self.switched_off) for bs in held.values() for b in bs]:
            for e in b['entries']:
                e['index'] = {name: v if v is None else js_text(v) for name, v in e['index'].items()}
        live = self.scenario
        self.index_space = IndexSpace(self.index_lists)
        self.index_space.set_scenario(None if live is None else js_text(live))
        self.scenario, self.scenarios = self.index_space.scenario, self.index_space.scenarios()
        if self.chains_override is None:
            self.chains = [list(p) for p in _decay.default_chains(self.material_names)]

    def to_json(self) -> Dict[str, Any]:
        """The project as a file holds it (``toJSON``): the blocks that run and
        the ones switched off, normalised."""
        def every(key: str) -> List[Dict[str, Any]]:
            return self.blocks[key] + self.switched_off.get(key, [])

        out: Dict[str, Any] = {
            'name': self.name, 'description': self.description, 'simulation': self.simulation,
            'nuclides': self.nuclides, 'half_lives': self.half_lives_override, 'decay_unit': self.decay_unit,
        }
        if self.chains_override is not None:
            out['chains'] = self.chains_override
        out['index_lists'] = [l for l in self.index_lists if l['name'] not in self._derived_lists]
        if self.scenario:
            out['scenario'] = self.scenario
        for key in ('parameters', 'compartments', 'expressions', 'transfers', 'inflows'):
            out[key] = every(key)
        for key in ('lookups', 'index_reductions', 'block_reductions', 'functions', 'min_maxes', 'running_means',
                    'snapshots', 'delays', 'triggers', 'farfields', 'waste_packages', 'events'):
            present = self.blocks[key] if key in ('index_reductions', 'triggers') else every(key)
            if present:
                out[key] = every(key)
        if self.transports:
            out['transports'] = list(self.transports)
        if self.disabled_systems:
            out['disabled_systems'] = list(self.disabled_systems)
        if self.systems:
            out['systems'] = list(self.systems)
        out['layout'] = self.layout
        if self.shapes:
            out['shapes'] = self.shapes
        if self.derived:
            out['derived'] = self.derived
        if self.view:
            out['view'] = self.view
        return out

    # --- collections by name -------------------------------------------------------

    def __getattr__(self, name: str) -> Any:
        blocks = self.__dict__.get('blocks')
        if blocks is not None and name in blocks:
            return blocks[name]
        raise AttributeError(name)

    @property
    def material_names(self) -> List[str]:
        return self.index_space.index_names(self.material_list_name) if self.material_list_name else []

    @property
    def nuclide_names(self) -> List[str]:
        return self.index_space.index_names(self.nuclide_list_name) if self.nuclide_list_name else []

    # --- blocks ---------------------------------------------------------------------

    def _block(self, raw: Dict[str, Any], kind: str) -> Dict[str, Any]:
        base = {**copy.deepcopy(DEFAULTS[kind]), **raw}
        base['kind'] = kind
        if 'name' in raw:
            base['name'] = _one_name(raw['name'])
        role = raw.get('transport') if raw.get('transport') in TRANSPORT_ROLES.get(kind, ()) else None
        if role:
            base['transport'] = role
        else:
            base.pop('transport', None)
        if role == 'counter':
            base['equation'] = '1'
        if role == 'operation':
            base['operation'] = _transport_operation(raw.get('operation')) or 'mean'
            base['argument'] = _transport_argument(raw.get('argument')) or 'all'
        if kind == 'compartment':
            base['non_negative'] = base.get('non_negative') is not False
        # Multiplied by the donor unless a model says ``False``.
        if kind == 'transfer':
            base['multiply_by_donor'] = base.get('multiply_by_donor') is not False
        if kind in ('transfer', 'inflow'):
            if base.get('sum_extra_indices') is True or base.get('sum_extra_indices') == 'true':
                base['sum_extra_indices'] = True
            else:
                base.pop('sum_extra_indices', None)
        base['comment'] = raw.get('comment') if raw.get('comment') is not None else ''
        if kind == 'lookup':
            interp = raw.get('interpolation')
            base['interpolation'] = 'linear' if interp is None or interp == '' else (
                INTERPOLATION_FROM_ECO.get(js_text(interp).strip(JS_WHITESPACE)) or interp)
            base['cyclic'] = js_truthy(raw.get('cyclic'))
            base['argument'] = js_text(raw['argument']) if js_truthy(raw.get('argument')) else None
            base['points'] = normalise_points(raw.get('points'), raw.get('name', ''))
        if kind in ('index_reduction', 'block_reduction'):
            op = raw.get('operation')
            base['operation'] = 'sum' if op is None or op == '' \
                else (OPERATION_FROM_ECO.get(js_text(op).strip(JS_WHITESPACE)) or op)
        if kind == 'index_reduction':
            base['target'] = None if raw.get('target') is None else js_text(raw['target'])
            base['percentile'] = None if raw.get('percentile') is None else js_number(raw['percentile'])
        if kind == 'block_reduction':
            base['targets'] = normalise_targets(raw.get('targets'), raw.get('name', ''))
        if kind == 'function':
            given = raw.get('parameters') if isinstance(raw.get('parameters'), list) else []
            base['parameters'] = [p for p in (_text(p).strip(JS_WHITESPACE) for p in given) if p]
            base['equation'] = _text(raw.get('equation'))
            base['system'] = '' if raw.get('system') is None else raw['system']
            base['index_lists'] = []
            base['entries'] = []
            base['qname'] = qualified_name(base)
            return base
        if kind == 'min_max':
            op = raw.get('operation')
            base['operation'] = 'max' if op is None or op == '' else (_extreme(op) or op)
        if kind == 'farfield':
            for key in FARF_STRUCTURE_KEYS:
                given = raw[key] if raw.get(key) is not None else DEFAULTS['farfield'][key]
                # Extra cells left empty are worked out, and kept empty.
                if key == 'n_b' and (given is None or (isinstance(given, str) and given.strip(JS_WHITESPACE) == '')):
                    base[key] = ''
                    continue
                v = js_number(given)
                base[key] = int(math.floor(v + 0.5)) if math.isfinite(v) else raw.get(key)
            # The way the wetted surface is given (kept as written when it is not
            # one, for validation to name), and its equation if the file has none.
            base['surface'] = surface_of(raw) if raw.get('surface') is None or raw.get('surface') == '' \
                else raw.get('surface')
            used = SURFACE_KEY[surface_of(base)]
            if base.get(used) is None:
                base[used] = FARF_SURFACE_DEFAULTS[used]
            base.pop('to', None)
        if kind == 'waste_package':
            f = raw.get('failure')
            base['failure'] = 'never' if f is None or f == '' else f
            n = js_number(raw.get('packages') if raw.get('packages') is not None else WASTE_DEFAULTS['packages'])
            base['packages'] = int(math.floor(n + 0.5)) if math.isfinite(n) else raw.get('packages')
            v = raw.get('handle_decay')
            base['handle_decay'] = v is not False and v != 'false' and v != 0
            base.pop('to', None)
        if kind == 'event':
            t = raw.get('timing')
            base['timing'] = 'at' if t is None or t == '' else t
            v = raw.get('sampled')
            base['sampled'] = v is not False and v != 'false' and v != 0
            base['actions'] = normalise_actions(raw.get('actions'))
        if kind == 'trigger':
            d = raw.get('direction')
            base['direction'] = 'rising' if d is None or d == '' else (
                DIRECTION_FROM_ECO.get(js_text(d).strip(JS_WHITESPACE).upper()) or d)
        base['index_lists'] = self._dimensions_for(raw, kind)
        if kind == 'event':
            base['index_lists'] = []
        unit = raw.get('unit')
        if unit is None and kind in ('transfer', 'inflow'):
            unit = self._derived_unit(base, kind)
        if unit is None and kind == 'compartment':
            unit = self._inventory_unit(base)
        if unit is None and kind in ('farfield', 'waste_package'):
            unit = f"{self.decay_unit}/{self.simulation['time_unit']}"
        if unit is None:
            unit = DEFAULTS[kind].get('unit') or ''
        base['unit'] = unit
        if base.get('transport') in ('number', 'counter'):
            base['unit'] = ''
        base['system'] = '' if raw.get('system') is None else raw['system']
        base['qname'] = qualified_name(base)
        base['entries'] = normalise_entries(raw, kind, self.nuclide_list_name, base['index_lists'])
        if kind == 'transfer':
            raws = raw.get('entries') if isinstance(raw.get('entries'), list) else []
            at = next((k for k, e in enumerate(raws) if isinstance(e, dict) and 'multiply_by_donor' in e
                       and (e['multiply_by_donor'] is not False) != base['multiply_by_donor']), -1)
            if at >= 0:
                index = base['entries'][at].get('index') if at < len(base['entries']) else None
                where = ', '.join(_text(v) for v in (index or {}).values()) or 'one of its entries'
                said = ('It multiplies its rate by the donor' if base['multiply_by_donor']
                        else 'Its rate is an absolute flux')
                raise ValidationError(
                    f'{said}, and {where} says otherwise. That is one setting for the whole transfer -- it makes '
                    'the rate a coefficient or a flux, and gives it its unit -- so a model that needs both has two '
                    'transfers between the same compartments: one by the donor and one an absolute flux, each with '
                    'a zero rate where the other applies.', base.get('name'))
        if isinstance(base.get('initial'), (dict, list)):
            base['initial'] = '0'
        if kind == 'compartment':
            for holder in [base, *base['entries']]:
                if 'dydt' not in holder:
                    continue
                if _text(holder['dydt']).strip(JS_WHITESPACE) == '':
                    del holder['dydt']
                else:
                    holder['dydt'] = js_text(holder['dydt'])
        value_key = VALUE_KEYS.get(kind, [None])[0]
        if value_key and 'default' in raw and value_key not in raw:
            base[value_key] = raw['default']
        for key in ('values_by_nuclide', 'default', 'per_nuclide'):
            base.pop(key, None)
        return base

    def _derived_unit(self, block: Dict[str, Any], kind: str) -> str:
        t = self.simulation.get('time_unit') or 'year'

        def unit_of(name: Optional[str]) -> str:
            if name is None:
                return ''
            cs = self.blocks.get('compartments', []) if hasattr(self, 'blocks') else []
            c = next((x for x in cs if x['qname'] == name), None) \
                or next((x for x in cs if x.get('name') == name), None)
            return str(c.get('unit') or '').strip(JS_WHITESPACE) if c else ''

        def per(q: str) -> str:
            return f'({q})/{t}' if any(c == '/' or c in JS_WHITESPACE for c in q) else f'{q}/{t}'

        if kind == 'inflow':
            u = unit_of(block.get('to'))
            return per(u) if u else ''
        if block.get('multiply_by_donor') is not False:
            return f'1/{t}'
        # What leaves a far-field path or a set of waste packages is that block's own value, an inventory per unit time
        # already: in its unit as it stands, or in the one a run gives it where it states none.
        releases = [f for key in ('farfields', 'waste_packages') for f in self._raw.get(key) or [] if isinstance(f, dict)]
        release = next((f for f in releases if qualified_name(f) == block.get('from')), None) \
            or next((f for f in releases if f.get('name') == block.get('from')), None)
        if release is not None:
            stated = release.get('unit')
            return f'{self.decay_unit}/{t}' if stated is None else js_text(stated).strip(JS_WHITESPACE)
        u = unit_of(block.get('from') if block.get('from') is not None else block.get('to'))
        return per(u) if u else ''

    def _inventory_unit(self, base: Dict[str, Any]) -> str:
        dims = base.get('index_lists') or []
        material = next((d for d in dims if (lambda l: bool(l) and (l.get('for_contaminants') or l.get('for_nuclides')
                                                                   or (l.get('sub_set_of') and l.get('sub_set_of') ==
                                                                       self.material_list_name)))(
            next((x for x in self.index_lists if x['name'] == d), None))), None)
        if not material:
            return self.decay_unit
        return self.dimension_unit(material)

    def material_unit(self, name: str) -> str:
        lists = self.index_lists
        catalogue = next((l for l in lists if l.get('for_contaminants')), None)
        own = next((i for i in (catalogue or {}).get('indices') or [] if i.get('name') == name), None)
        stated = str((own or {}).get('unit') or '').strip(JS_WHITESPACE)
        if stated:
            return stated
        nuclides = next((l for l in lists if l.get('for_nuclides')), None) or catalogue
        if nuclides:
            is_nuclide = any(i.get('name') == name for i in nuclides.get('indices') or [])
        else:
            is_nuclide = name in self.nuclides
        return ('mol' if self.decay_unit == 'mol' else 'Bq') if is_nuclide else ''

    def material_reader(self) -> Callable[[Any], str]:
        """``material_unit`` for many names, the index lists read once: every
        name looked up where :meth:`material_unit` scans the lists for it,
        which over a list of a thousand nuclides made a block's unit a
        million comparisons. The same answers, the first index of a name
        in the catalogue its stated unit."""
        lists = self.index_lists
        catalogue = next((lst for lst in lists if lst.get('for_contaminants')), None)
        nuclides = next((lst for lst in lists if lst.get('for_nuclides')), None) or catalogue
        try:
            first: Dict[Any, Any] = {}
            for i in (catalogue or {}).get('indices') or []:
                first.setdefault(i.get('name'), i)
            names = {i.get('name') for i in nuclides.get('indices') or []} if nuclides else None
        except TypeError:  # a name that is no key: each looked for as material_unit looks
            return self.material_unit
        unit = 'mol' if self.decay_unit == 'mol' else 'Bq'
        own = self.nuclides

        def read(name: Any) -> str:
            try:
                index = first.get(name)
                is_nuclide = name in names if names is not None else name in own
            except TypeError:
                return self.material_unit(name)
            stated = str((index or {}).get('unit') or '').strip(JS_WHITESPACE)
            if stated:
                return stated
            return unit if is_nuclide else ''
        return read

    def material_units(self, names: Any) -> Dict[str, str]:
        """``material_unit`` of each of ``names``."""
        read = self.material_reader()
        return {n: read(n) for n in names}

    def dimension_unit(self, list_name: str) -> str:
        lists = self.index_lists
        lst = next((l for l in lists if l.get('name') == list_name), None)
        if lst is None:
            return '' if any(l.get('for_contaminants') or l.get('for_nuclides') for l in lists) else (
                'mol' if self.decay_unit == 'mol' else 'Bq')
        one = None
        read = self.material_reader()
        for i in lst.get('indices') or []:
            if i.get('enabled') is False:
                continue
            u = read(i.get('name'))
            if not u:
                return ''
            if one is None:
                one = u
            elif one != u:
                return ''
        return one or ''

    def _endpoint_dims(self, name: Optional[str]) -> Optional[List[str]]:
        if name is None:
            return None
        if self._ends_by_name is None:
            self._ends_by_name = {}
            for key in ('compartments', 'farfields', 'waste_packages'):
                for b in self._raw.get(key) or []:
                    if isinstance(b, dict) and b.get('name'):
                        self._ends_by_name[qualified_name(b)] = b
        ends = self._ends_by_name
        end = ends.get(resolve_reference(name, '', lambda n: n in ends)) if isinstance(name, str) else None
        if end is None:
            return None
        if isinstance(end.get('index_lists'), list):
            try:
                return IndexSpace.normalise_dims(end['index_lists'])
            except IndexError_ as e:
                raise ValidationError(str(e), end.get('name')) from None
        implied = self.nuclide_list_name if self.nuclide_list_name and self.index_space.size(
            self.nuclide_list_name) else self.material_list_name
        return [implied] if implied and end.get('per_nuclide') is not False else []

    def _dimensions_for(self, raw: Dict[str, Any], kind: str) -> List[str]:
        if kind == 'function':
            return []
        if isinstance(raw.get('index_lists'), list):
            try:
                dims = IndexSpace.normalise_dims(raw['index_lists'])
            except IndexError_ as e:
                raise ValidationError(str(e), raw.get('name')) from None
            for d in dims:
                if not self.index_space.has(d):
                    raise ValidationError(f"Unknown index list '{js_text(d)}'", raw.get('name'))
                lst = next((l for l in self.index_lists if l['name'] == d), None)
                if not list_applies(lst, kind):
                    raise ValidationError(list_applies_why(lst, kind), raw.get('name'))
            clash = clashing_dimensions(self.index_lists, dims)
            if clash:
                raise ValidationError(clashing_dimensions_why(clash), raw.get('name'))
            return dims
        if kind in ('transfer', 'inflow'):
            shared = shared_dims(self.index_lists, self._endpoint_dims(raw.get('from')),
                                 self._endpoint_dims(raw.get('to')))
            if shared is not None:
                return list(shared['dims'])
        implied = self.nuclide_list_name if self.nuclide_list_name and self.index_space.size(
            self.nuclide_list_name) else self.material_list_name
        if implied and raw.get('per_nuclide') is not False:
            return [implied]
        return []

    def blocks_by_name(self) -> Dict[str, Dict[str, Any]]:
        out: Dict[str, Dict[str, Any]] = {}
        for collection in COLLECTIONS:
            for b in self.blocks.get(collection, []):
                if b['qname'] in out:
                    raise ValidationError(f"Duplicate block name '{b['qname']}'", b['qname'])
                out[b['qname']] = b
        return out

    def all_blocks(self) -> List[Dict[str, Any]]:
        return [b for c in COLLECTIONS for b in self.blocks.get(c, [])]

    # --- connections ----------------------------------------------------------------

    def _resolve_endpoints(self) -> None:
        ends = {b['qname'] for c in ('compartments', 'farfields', 'waste_packages') for b in self.blocks[c]}
        known = ends.__contains__
        for conn in self.blocks['transfers'] + self.blocks['inflows']:
            for end in ('from', 'to'):
                ref = conn.get(end)
                # What is no text names nothing: it is left for `validate`, which quotes it.
                if not isinstance(ref, str):
                    continue
                conn[end] = ref if known(ref) else (resolve_reference(ref, conn.get('system') or '', known) or ref)
        self._follow_disabled_ends()

    def _follow_disabled_ends(self) -> None:
        self.implicitly_disabled = dict(self.off_reasons)
        kept = []
        for t in self.blocks['transfers']:
            if js_key(t.get('from')) in self.disabled:
                self.implicitly_disabled[t['qname']] = (f"its donor '{t['from']}' is disabled, so there is no "
                                                        'inventory for it to move')
                self.disabled.add(t['qname'])
                continue
            if js_key(t.get('to')) in self.disabled:
                self.implicitly_disabled[f"{t['qname']}#to"] = (f"it flows into '{t['to']}', which is disabled, so "
                                                                'what it moves leaves the model')
                t['to'] = None
            kept.append(t)
        self.blocks['transfers'] = kept
        kept = []
        for s in self.blocks['inflows']:
            if js_key(s.get('to')) in self.disabled:
                self.implicitly_disabled[s['qname']] = (f"it flows into '{s['to']}', which is disabled, so there is "
                                                        'nothing for it to feed')
                self.disabled.add(s['qname'])
                continue
            kept.append(s)
        self.blocks['inflows'] = kept

    # --- decay ------------------------------------------------------------------------

    def decay_model(self) -> Dict[str, Any]:
        return self.decay_model_for(self.material_list_name)

    def decay_model_for(self, list_name: Optional[str]) -> Dict[str, Any]:
        names = self.index_space.index_names(list_name) if list_name and self.index_space.has(list_name) else []
        chains = (self.chains_override if self.chains_override is not None
                  else [list(p) for p in _decay.default_chains(names, self.decay_ceiling)])
        return build_decay_model(names, self.simulation['time_unit'], self.half_lives, self.decay_unit, chains)

    # --- validation -------------------------------------------------------------------

    def validate(self) -> 'Project':
        names: Set[str] = set()
        order = ['parameters', 'compartments', 'expressions', 'transfers', 'inflows', 'lookups', 'index_reductions',
                 'block_reductions', 'min_maxes', 'running_means', 'snapshots', 'delays', 'triggers', 'farfields',
                 'waste_packages', 'events', 'functions']
        everything = [b for c in order for b in self.blocks[c]]
        for b in everything:
            if not js_truthy(b.get('name')) or not NAME_RE.fullmatch(js_text(b['name'])):
                raise ValidationError(f"'{js_text_of(b, 'name')}' is not a valid name (letters, digits and "
                                      'underscore; must not start with a digit)', b.get('name'))
            if js_key(b['name']) in RESERVED:
                raise ValidationError(f"'{b['name']}' is a reserved name", b['name'])
            home = system_of(b)
            if js_truthy(b['system']) and not all(map(NAME_RE.fullmatch, home.split('.'))):
                raise ValidationError(f"'{home}' is not a valid sub-system path", b['qname'])
            if b['qname'] in self.systems:
                raise ValidationError(f"'{b['qname']}' is both a block and a sub-system, and the two cannot share a "
                                      'name', b['qname'])
            if b['qname'] in names:
                raise ValidationError(f"Duplicate block name '{b['qname']}'"
                                      + (f" in sub-system '{b['system']}'" if b.get('system') else ''), b['qname'])
            names.add(b['qname'])
        for c in self.blocks['compartments']:
            for holder in [c, *c['entries']]:
                if 'abstol' not in holder or holder['abstol'] is None or holder['abstol'] == '':
                    continue
                v = js_number(holder['abstol'])
                if math.isfinite(v) and v > 0:
                    continue
                where = holder.get('index') if holder is not c else None
                at = f" for {', '.join(map(_text, where.values()))}" if where else ''
                raise ValidationError(f"Absolute tolerance{at} must be a number greater than zero "
                                      f"(got {js_text(holder['abstol'])})", c['qname'])
        compartments = {c['qname'] for c in self.blocks['compartments']}
        packages = {b['qname'] for b in self.blocks['waste_packages']}
        paths = {b['qname'] for b in self.blocks['farfields']} | packages

        def kind_of(name: Any) -> Optional[str]:
            """What an end of a flux is, as :func:`no_flux_why` asks: a compartment is as the world outside is."""
            return None if name is None or name in compartments else 'waste_package' if name in packages else 'farfield'

        releasing: Dict[str, str] = {}
        for t in self.blocks['transfers']:
            if js_key(t.get('from')) not in paths:
                continue
            held = releasing.get(t['from'])
            if held:
                raise ValidationError(f"'{t['from']}' has two releases, '{held}' and '{t['name']}'. A block has one "
                                      '-- for a path the flux out of the far end, for waste packages what leaves '
                                      'them -- and each of these would deliver the whole of it, so the model would '
                                      'release twice what the block let go.', t['name'])
            releasing[t['from']] = t['name']
        for t in self.blocks['transfers']:
            for end, what in (('from', 'source'), ('to', 'target')):
                if t.get(end) is not None and not (isinstance(t[end], str) and (t[end] in compartments
                                                                                or t[end] in paths)):
                    raise ValidationError(f"Unknown {what} compartment '{js_text(t[end])}'", t['name'])
            if t.get('from') is not None and t['from'] in paths and t.get('multiply_by_donor') is not False:
                is_, itself = (('a set of waste packages', 'the packages themselves') if t['from'] in packages
                               else ('a far-field path', 'the path itself'))
                raise ValidationError(f"'{t['from']}' is {is_}, so there is no single donor inventory to multiply by: "
                                      f'a release carries the flux out of {itself}.', t['name'])
            apart = no_flux_why(kind_of(t.get('from')), kind_of(t.get('to')), t)
            if apart:
                raise ValidationError(f'{apart}.', t['name'])
            if t.get('from') is None and t.get('to') is None:
                raise ValidationError('A transfer must have a source, a target, or both', t['name'])
            if t.get('from') == t.get('to'):
                raise ValidationError(f"Source and target are both '{t.get('from')}'", t['name'])
        for s in self.blocks['inflows']:
            if js_key(s.get('to')) not in compartments and js_key(s.get('to')) not in paths:
                raise ValidationError('A source needs a compartment to go into' if s.get('to') is None
                                      else f"Unknown target compartment '{js_text(s['to'])}'", s['name'])
            apart = no_flux_why(None, kind_of(s['to']), {'to': s['to']})
            if apart:
                raise ValidationError(f'{apart}.', s['name'])
        holds = {b['qname']: b for b in self.blocks['compartments'] + self.blocks['farfields']
                 + self.blocks['waste_packages']}

        def size_of(name: str) -> Optional[int]:
            return self.index_space.size(name) if self.index_space.has(name) else None

        for flux in self.blocks['transfers'] + self.blocks['inflows']:
            if flux.get('sum_extra_indices'):
                continue
            for end in ('from', 'to'):
                at = holds.get(flux.get(end)) if flux.get(end) is not None else None
                if at is None:
                    continue
                summed = summed_dims(self.index_lists, flux['index_lists'], at['index_lists'])
                if not summed:
                    continue
                raise ValidationError(summed_dims_why(flux['qname'], end, at['qname'], summed, size_of), flux['qname'])
        for p in waste_problems(self):
            raise ValidationError(p['message'], p['name'])
        for p in disruption_problems(self):
            raise ValidationError(p['message'], p['name'])
        root = self.index_space.get(self.material_list_name).root_name if self.material_list_name else None
        for f in self.blocks['farfields'] + self.blocks['waste_packages']:
            problem = ((structure_problem(f) or geometry_problem(f) or rock_problem(f)) if f['kind'] == 'farfield'
                       else None)
            if problem:
                raise ValidationError(problem, f['qname'])
            chains = [d for d in f['index_lists'] if root and self.index_space.has(d)
                      and not self.index_space.get(d).mapping and self.index_space.get(d).root_name == root]
            if len(chains) > 1:
                what = 'A far-field path runs' if f['kind'] == 'farfield' else 'Waste packages run'
                raise ValidationError(f"{what} one decay chain along one dimension, and '{f['name']}' is indexed by "
                                      f"{len(chains)} of them ({' × '.join(chains)}). A sub-set of the "
                                      'radionuclides is a second set of the same nuclides: pick the one the path '
                                      'carries.', f['qname'])
        for l in self.blocks['lookups']:
            if l['interpolation'] not in INTERPOLATIONS:
                raise ValidationError(f"'{js_text(l['interpolation'])}' is not an interpolation rule "
                                      f"({', '.join(INTERPOLATIONS)})", l['qname'])
            if l.get('argument') is not None and not NAME_RE.fullmatch(str(l['argument'])):
                raise ValidationError(f"'{l['argument']}' is not a valid argument name", l['qname'])
        for f in self.blocks['functions']:
            seen: Set[str] = set()
            for p in f['parameters']:
                if not NAME_RE.fullmatch(p):
                    raise ValidationError(f"'{p}' is not a valid parameter name (letters, digits and underscore; "
                                          'must not start with a digit)', f['qname'])
                if p in RESERVED:
                    raise ValidationError(f"'{p}' is a reserved name, so it cannot be a parameter", f['qname'])
                if p in seen:
                    raise ValidationError(f"'{p}' is named twice in the parameters of '{f['name']}'", f['qname'])
                seen.add(p)
        for o in self.blocks['index_reductions']:
            if o['operation'] not in OPERATIONS:
                raise ValidationError(f"'{js_text(o['operation'])}' is not a reduction ({', '.join(OPERATIONS)})",
                                      o['qname'])
            # `!(p >= 0 && p <= 100)`, where JavaScript compares null as 0: a percentile
            # left out is the 0th, the least.
            pc = o.get('percentile')
            if o['operation'] == 'percentile' and not (0 <= (0 if pc is None else pc) <= 100):
                raise ValidationError(f"A percentile must be between 0 and 100; '{js_text(pc)}' is not", o['qname'])
            if not o.get('target'):
                raise ValidationError('An index operation needs a block to reduce', o['qname'])
        for m in self.blocks['min_maxes']:
            if m['operation'] not in EXTREMES:
                raise ValidationError(f"'{js_text(m['operation'])}' is not a min/max operation ({', '.join(EXTREMES)})",
                                      m['qname'])
        for e in self.blocks['triggers']:
            for direction in [e['direction'], *(x['direction'] for x in e['entries'] if 'direction' in x)]:
                if direction not in DIRECTIONS:
                    raise ValidationError(f"'{js_text(direction)}' is not a crossing direction "
                                          f"({', '.join(DIRECTIONS)})", e['qname'])
        for a in self.blocks['block_reductions']:
            if a['operation'] not in AGGREGATE_OPERATIONS:
                raise ValidationError(f"'{js_text(a['operation'])}' is not a reduction an aggregate can do "
                                      f"({', '.join(AGGREGATE_OPERATIONS)})", a['qname'])
            if not a['targets'] and not any(e.get('targets') for e in a['entries']):
                raise ValidationError('An aggregate needs at least one block to reduce', a['qname'])
        unknown = [n for n in map(js_text, self.nuclide_names) if self.half_lives.get(n) is None]
        if unknown:
            raise ValidationError(f"No half-life for {', '.join(unknown)}. Set one under Radionuclides on the Index "
                                  'lists tab -- or type "stable" there for a nuclide that does not decay -- or give it '
                                  'under "half_lives" in the project file.')
        for b in everything:
            for entry in b['entries']:
                for list_name, named in (entry.get('index') or {}).items():
                    if not self.index_space.has(list_name):
                        raise ValidationError(f"Entry refers to unknown index list '{list_name}'", b['name'])
                    if list_name not in b['index_lists']:
                        raise ValidationError(f"Entry is keyed by '{list_name}', which '{b['name']}' is not indexed by",
                                              b['name'])
                    if not any(i['name'] == named for i in self.index_space.get(list_name).indices):
                        raise ValidationError(f"'{js_text(named)}' is not an index of '{list_name}'", b['name'])
        sim = self.simulation
        start, end = sim['start_time'], sim['end_time']
        if not (end > start):
            raise ValidationError('End time must be greater than start time')
        if sim['spacing'] == 'log' and start < 0:
            raise ValidationError('Logarithmic output needs a non-negative start time')
        points = sim.get('output_points')
        # Only the two shorthands are spread from the count: a list of series carries its own, the
        # solver's own steps are however many it takes, and 'both' is those two together.
        counted = sim['spacing'] in ('log', 'linear')
        if counted and not (points is not None and points >= 2):
            raise ValidationError('At least 2 output points are required')
        if counted and points is not None and points > MAX_OUTPUT_POINTS:
            raise ValidationError(f'{js_text(points)} output points is more than this can report '
                                  f'({MAX_OUTPUT_POINTS}). Every point is a row of every state, so the results would '
                                  "be larger than the memory available. Use the solver's own points, or a list of "
                                  'series, if you need detail somewhere particular.')
        for key, label in (('rtol', 'Relative'), ('abstol', 'Absolute')):
            v = js_number(sim.get(key))
            if not (v > 0):
                raise ValidationError(f'{label} tolerance must be greater than zero (got {js_text(sim.get(key))})')
        return self

    # --- the output grid ---------------------------------------------------------------

    def time_grid(self) -> np.ndarray:
        """The output times: one series over the run, or the combined list of series."""
        sim = self.simulation
        key = (sim['start_time'], sim['end_time'], sim.get('output_points'), sim['spacing'],
               _json(self.output_times) if self.output_times else None)
        cached = getattr(self, '_grid', None)
        if cached is None or cached[0] != key:
            # Worked out once for the settings it is made of: a probabilistic
            # run asks for it at every realisation.
            cached = (key, self._time_grid(*key[:4]))
            self._grid = cached
        return cached[1].copy()

    def _time_grid(self, start: float, end: float, points: Any, spacing: str) -> np.ndarray:
        from .timeseries import combine_series
        if spacing == 'series' or (spacing == 'both' and self.output_times):
            return combine_series(self.output_times, start, end)
        n = shorthand_points(points)
        t = np.zeros(n)
        if spacing in ('log', 'solver', 'both'):
            lo = start if start > 0 else max(end, 1) * 1e-6
            a, b = jsmath.log(lo), jsmath.log(end)
            t[0] = start
            for i in range(1, n):
                t[i] = jsmath.exp(a + ((b - a) * i) / (n - 1))
            t[n - 1] = end
        else:
            for i in range(n):
                t[i] = start + ((end - start) * i) / (n - 1)
        return t


def _json(x: Any) -> str:
    """``JSON.stringify(x)``."""
    return dumps(x, 0)


def _transport_operation(op: Any) -> Optional[str]:
    v = _text(op).strip(JS_WHITESPACE).lower()
    if not v:
        return None
    if v in ('sum', 'mean'):
        return v
    if v == 'point':
        return 'sum'
    return None


def _transport_argument(arg: Any) -> Optional[str]:
    v = _text(arg).strip(JS_WHITESPACE).lower()
    if not v:
        return None
    return v if v in ('all', 'point', 'range') else None


def _extreme(name: Any) -> Optional[str]:
    s = _text(name).strip(JS_WHITESPACE).upper()
    return 'min' if s == 'MIN' else ('max' if s == 'MAX' else None)


_ICRP: Optional[Dict[str, float]] = None


def _icrp_half_lives() -> Dict[str, float]:
    global _ICRP
    if _ICRP is None:
        _ICRP = {n: _decay.half_life(n) for n in _decay.known_nuclides()}  # type: ignore[misc]
    return _ICRP


def waste_problems(project: Project) -> List[Dict[str, Any]]:
    out = []
    for b in project.blocks['waste_packages']:
        name = b['qname']
        f = 'never' if b.get('failure') is None else b['failure']
        if f not in FAILURES:
            out.append({'name': name, 'field': 'failure',
                        'message': f"'{js_text(f)}' is not a way for packages to fail ({', '.join(FAILURES)})."})
            continue
        for key in FAILURE_KEYS[f]:
            if not _text(b.get(key)).strip(JS_WHITESPACE):
                out.append({'name': name, 'field': key,
                            'message': f'Packages that fail {FAILURE_LABEL[f]} need {WASTE_LABEL[key].lower()}: a '
                                       'number or an equation.'})

        def num(key: str) -> Optional[float]:
            # Number('') is 0, so an empty field reads as 0 here, as in the application.
            v = js_number(_text(b.get(key)).strip(JS_WHITESPACE))
            return v if math.isfinite(v) else None

        if f == 'uniform':
            a, z = num('fail_from'), num('fail_to')
            if a is not None and z is not None and not (z > a):
                out.append({'name': name, 'field': 'fail_to',
                            'message': f'The failures end ({number_text(z)}) before they begin ({number_text(a)}).'})
        if f == 'weibull' and num('fail_shape') is not None and not (num('fail_shape') > 0):  # type: ignore[operator]
            out.append({'name': name, 'field': 'fail_shape', 'message': 'A Weibull shape has to be above 0.'})
        if f == 'weibull' and num('fail_scale') is not None and not (num('fail_scale') > 0):  # type: ignore[operator]
            out.append({'name': name, 'field': 'fail_scale', 'message': 'A Weibull scale has to be above 0.'})
        if f == 'exponential' and num('fail_rate') is not None and num('fail_rate') < 0:  # type: ignore[operator]
            out.append({'name': name, 'field': 'fail_rate', 'message': 'A failure rate cannot be negative.'})
        if b.get('packages') is not None and b.get('packages') != '':
            n = js_number(b['packages'])
            if not (math.isfinite(n) and float(n).is_integer()) or n < 1:
                out.append({'name': name, 'field': 'packages',
                            'message': f"'{js_text(b['packages'])}' is not a number of packages: a whole number, at "
                                       'least 1.'})
        for values, where in [(b, None), *((e, e.get('index')) for e in b.get('entries') or [])]:
            def at(key: str) -> Optional[float]:
                text = _text(values.get(key)).strip(JS_WHITESPACE)
                v = js_number(text)
                return v if text != '' and math.isfinite(v) else None
            cell = f" (at {' · '.join(map(_text, where.values()))})" if where else ''
            irf = at('irf')
            if irf is not None and (irf < 0 or irf > 1):
                out.append({'name': name, 'field': 'irf', 'message': f'The instant release fraction is between 0 and 1{cell}.'})
            d = at('degradation_rate')
            if d is not None and d < 0:
                out.append({'name': name, 'field': 'degradation_rate',
                            'message': f'A degradation rate cannot be negative{cell}.'})
    return out


def disruption_problems(project: Project) -> List[Dict[str, Any]]:
    out = []
    wastes = {w['qname'] for w in project.blocks['waste_packages']}
    compartments = {c['qname'] for c in project.blocks['compartments']}

    def missing(among: Set[str], name: Any, what: str, so: str) -> Optional[str]:
        # One that is switched off is another mistake than a name that is nobody's.
        if js_key(name) in project.disabled:
            return f"'{name}' is disabled, so {so}. Enable '{name}', or disable this block as well."
        return None if name in among else f"'{name}' is not {what}, so {so}."

    for b in project.blocks['events']:
        name = b['qname']
        timing = 'at' if b.get('timing') is None else b['timing']
        if timing not in TIMINGS:
            out.append({'name': name, 'field': 'timing',
                        'message': f"'{js_text(timing)}' is not a way for an event to happen ({', '.join(TIMINGS)})."})
            continue
        if timing == 'at' and not _text(b.get('at')).strip(JS_WHITESPACE):
            out.append({'name': name, 'field': 'at', 'message': 'An event at a time needs the time: a number or an equation.'})
        if timing == 'poisson' and not _text(b.get('rate')).strip(JS_WHITESPACE):
            out.append({'name': name, 'field': 'rate', 'message': 'A random event needs its rate: occurrences per unit time.'})
        # Whether the name is a trigger is the build's to say, as for a snapshot's.
        if timing == 'trigger' and not _text(b.get('trigger')).strip(JS_WHITESPACE):
            out.append({'name': name, 'field': 'trigger',
                        'message': 'An event set off by a trigger needs the trigger: name one.'})

        def num(text: Any) -> Optional[float]:
            t = _text(text).strip(JS_WHITESPACE)
            if not t:
                return None
            v = js_number(t)
            return v if math.isfinite(v) else None

        if timing == 'poisson' and num(b.get('rate')) is not None and num(b.get('rate')) < 0:  # type: ignore[operator]
            out.append({'name': name, 'field': 'rate', 'message': 'A rate cannot be negative.'})
        if (timing == 'poisson' and num(b.get('from')) is not None and num(b.get('until')) is not None
                and not (num(b.get('until')) > num(b.get('from')))):  # type: ignore[operator]
            out.append({'name': name, 'field': 'until',
                        'message': f"The window ends ({js_text(num(b.get('until')))}) before it opens "
                                   f"({js_text(num(b.get('from')))})."})
        for k, a in enumerate(normalise_actions(b.get('actions'))):
            field = f'actions[{k}]'
            if a['kind'] not in ACTIONS:
                out.append({'name': name, 'field': field,
                            'message': f"'{a['kind']}' is not something an event can do ({', '.join(ACTIONS)})."})
                continue
            if a['kind'] == 'fail':
                why = (missing(wastes, a['block'], 'a set of waste packages', 'it has no packages to fail') if a.get('block')
                       else 'Which packages fail? Name a waste-package block.')
                if why:
                    out.append({'name': name, 'field': field, 'message': why})
            else:
                why = (missing(compartments, a['from'], 'a compartment', 'there is nothing to move out of it') if a.get('from')
                       else 'Move what? Name a compartment.')
                if why:
                    out.append({'name': name, 'field': field, 'message': why})
                into = (None if a.get('to') is None
                        else missing(compartments, a['to'], 'a compartment', 'nothing can be moved into it'))
                if into:
                    out.append({'name': name, 'field': field, 'message': into})
                if a.get('to') is not None and a['to'] == a.get('from'):
                    out.append({'name': name, 'field': field, 'message': f"Moving {a['from']} into itself changes nothing."})
            f = num(a.get('fraction'))
            if f is not None and (f < 0 or f > 1):
                out.append({'name': name, 'field': field,
                            'message': f'A share is between 0 and 1; {js_text(f)} is not.'})
    return out
