"""What a scene's arrows and the diagram's holdings read of a run, worked out
from its states where the run is held: the application's ``heldAndCarried``
(src/sim/flows.js) and ``sceneFlows`` (src/sim/sceneflows.js), number for
number, as the C++ and Julia engines work them out. An engine that holds a run
for its page answers these itself, so that a run of an assessment's size is not
sent over for a picture.

    h = held_and_carried(results, family='I-129')             # what each block holds, each line carries
    f = scene_flows(results, shapes, nuclide=ALL_NUCLIDES)    # what moves between a scene's shapes

Each is worked out at every output time from the stored states, by the
derivative's own arithmetic: a transfer carries its value times its donor's
inventory, or its value alone where it is an absolute flux; a source delivers
its value; each index carried to its two ends through the projection the
builder writes. Nothing is solved again. Every series is added up in the
application's order, so the numbers are its numbers to the bit.
"""

from __future__ import annotations

import json
import math
import struct
from typing import Any, Dict, List, Optional, Sequence

import numpy as np

from .builder import decay_tables
from .farfield import held_cells
from .project import js_truthy
from .runner import _material_dim

#: What is of no nuclide, as the audit names it (``UNINDEXED``).
UNINDEXED_FAMILY = 'not by nuclide'
#: A scene's nuclide that is every nuclide together (``ALL_NUCLIDES``).
ALL_NUCLIDES = '*'
#: The most numbers a reading of arrows hands over: arrows times output times (``FLOWS_MOST``).
FLOWS_MOST = 32e6
_OUTSIDE = '(outside)'


def _positions(space: Any, dims: Sequence[str], off: int) -> List[int]:
    """The position along each of ``dims`` of the tuple at ``off``."""
    out = []
    rest = off
    for st in space.strides(dims):
        p = rest // st
        out.append(p)
        rest -= p * st
    return out


class _Locator:
    """Where an index of a block of some dimensions reads a state (``locator``):
    the builder's projection, evaluated rather than written as code."""

    def __init__(self, space: Any, source_dims: Sequence[str], entry: Any, owner: str) -> None:
        self.ok, self.scalar, self.base, self.terms = False, False, 0, []
        if entry is None:
            return
        self.base = entry.base
        if not entry.dims:
            self.ok = self.scalar = True
            return
        try:
            self.terms = space.projection(source_dims, entry.dims, {}, {'owner': owner, 'target': entry.name})
            self.ok = True
        except Exception:  # noqa: BLE001 - a projection that cannot be made reaches nothing
            self.ok = False

    def at(self, pos: Sequence[int]) -> int:
        """The state at these positions along the source dimensions, or -1 for none."""
        if self.scalar:
            return self.base
        off = self.base
        for term in self.terms:
            if term.get('fixed') is not None:
                off += term['fixed'] * term['stride']
                continue
            v = pos[term['from']]
            table = term.get('table')
            p = (int(table[v]) if 0 <= v < len(table) else -1) if table is not None else v
            if not p >= 0:
                return -1
            off += p * term['stride']
        return off


def _unit_at(entry: Any, material: Optional[str], units: Dict[str, str]) -> str:
    """What a state is counted in at an index whose material is ``material``
    (``unitAt``): what its entry states -- a set of waste packages' inventories
    theirs -- or else its block, and where neither does, the unit of the material."""
    if entry.kind == 'waste_package':
        u = entry.get('unit') or ''
    else:
        block = entry.get('block')
        u = block.get('unit') if isinstance(block, dict) and isinstance(block.get('unit'), str) else ''
    if u or material is None:
        return u
    return units.get(material, '')


def _name(block: Dict[str, Any]) -> str:
    q = block.get('qname')
    return q if isinstance(q, str) else block['name']


def _text(v: Any) -> Optional[str]:
    return v if isinstance(v, str) else None


def _moves(series: np.ndarray) -> bool:
    return bool(np.any(series != 0.0))   # NaN moves too


def _nuclide_dim(builder: Any, dims: Sequence[str]) -> int:
    return next((i for i, d in enumerate(dims) if builder.is_nuclide_dim(d)), -1)


def _states_by_name(builder: Any) -> Dict[str, Any]:
    """Every state by its name (``stateByName``): every one the layout has."""
    out: Dict[str, Any] = {}
    for s in builder.states:
        out.setdefault(s.name, s)
    return out


def _rows(results: Any) -> np.ndarray:
    return np.asarray(results.y, dtype=float).reshape(len(results.t), -1)


def _family_routes(results: Any, family: Optional[str]) -> Dict[str, Any]:
    """One family's places and routes in a run (``familyRoutes``): every state that
    holds some of it, and every way an amount of it moves -- ``{kind, name, line,
    from, to}`` and what its rate is made of: ``slot`` (and ``donor``, ``by_donor``)
    for one the algebra gives, ``lam`` and ``state`` for decay, ``parents`` for
    ingrowth. ``line`` is the transfer or source a route is of, None for decay,
    ingrowth and what a set of waste packages does within itself, which are of no
    line."""
    b = results.system.builder
    space = b.space
    Y = _rows(results)
    state_by_name = _states_by_name(b)
    family_of: Dict[int, str] = {}
    place_of: Dict[int, int] = {}
    every: List[Dict[str, Any]] = []
    by_family: Dict[str, List[int]] = {}
    for s in b.states:
        if s.kind not in ('compartment', 'waste_package'):
            continue
        m = _nuclide_dim(b, s.dims)
        for off in range(s.width):
            tuple_ = list(space.tuple_at(s.dims, off)) if s.dims else []
            fam = tuple_[m] if m >= 0 else UNINDEXED_FAMILY
            others = [x for i, x in enumerate(tuple_) if i != m]
            key = f"{s.name} [{', '.join(others)}]" if others else s.name
            owner = s.get('qname')
            state = s.base + off
            family_of[state] = fam
            place_of[state] = len(every)
            by_family.setdefault(fam, []).append(len(every))
            every.append({'key': key, 'block': s.name, 'owner': owner if isinstance(owner, str) and owner else s.name,
                          'state': state})
    families = []
    for fam, places in by_family.items():
        start = 0.0
        for j in places:
            v = Y[0, every[j]['state']] if len(Y) else math.nan
            start += 0.0 if math.isnan(v) else float(v)
        families.append({'name': fam, 'start': start})
    if not families:
        return {'families': families, 'chosen': None, 'places': [], 'routes': []}
    if family is not None and family in by_family:
        chosen = family
    else:
        best = families[0]
        for f in families[1:]:
            if f['start'] > best['start']:
                best = f
        chosen = best['name']
    places = [every[j] for j in by_family[chosen]]

    def in_family(off: int) -> bool:
        return off >= 0 and family_of.get(off) == chosen

    def key_of(state: int) -> str:
        return every[place_of[state]]['key']

    routes: List[Dict[str, Any]] = []
    # The sets of waste packages whose release a transfer carries on to a block.
    carried = set()
    for tr in results.project.transfers:
        line = _name(tr)
        alg = b.alg_by_name.get(line)
        if alg is None:
            continue
        frm, to = _text(tr.get('from')), _text(tr.get('to'))
        W = b.waste_by_name.get(frm) if frm else None
        # Out of a waste package, the release leaves its exposed inventory.
        if W is not None and to and to in state_by_name:
            carried.add(W.q)
        src = W.exposed if W is not None else (state_by_name.get(frm) if frm else None)
        tgt = state_by_name.get(to) if to else None
        find_src = _Locator(space, alg.dims, src, tr['name'])
        find_tgt = _Locator(space, alg.dims, tgt, tr['name'])
        by_donor = js_truthy(tr.get('multiply_by_donor')) and src is not None
        for off in range(alg.width):
            pos = _positions(space, alg.dims, off)
            d = find_src.at(pos) if find_src.ok else -1
            r = find_tgt.at(pos) if find_tgt.ok else -1
            from_here = in_family(d) and d in place_of
            to_here = in_family(r) and r in place_of
            if not (from_here or to_here):
                continue
            routes.append({'kind': 'transfer' if from_here and to_here else 'out' if from_here else 'in',
                           'name': line, 'line': line, 'from': key_of(d) if from_here else _OUTSIDE,
                           'to': key_of(r) if to_here else _OUTSIDE,
                           'slot': alg.base + off, 'donor': d, 'by_donor': by_donor})
    # A set of waste packages' own moves: what fails, from the intact packages to the
    # exposed inventory; and a release no transfer carries, out of the model.
    for W in b.waste_layout:
        for off in range(W.width):
            p = W.intact.base + off
            e = W.exposed.base + off
            if not in_family(p):
                continue
            routes.append({'kind': 'transfer', 'name': f'{W.q} fail', 'line': None, 'from': key_of(p), 'to': key_of(e),
                           'slot': W.hazard_slot.base, 'donor': p, 'by_donor': True})
            if W.q not in carried:
                routes.append({'kind': 'out', 'name': f'{W.q} release', 'line': None, 'from': key_of(e),
                               'to': _OUTSIDE, 'slot': W.release_slot.base + off, 'donor': -1, 'by_donor': False})
    for s in results.project.inflows:
        line = _name(s)
        alg = b.alg_by_name.get(line)
        to = _text(s.get('to'))
        tgt = state_by_name.get(to) if to is not None else None
        if alg is None or tgt is None:
            continue
        find_tgt = _Locator(space, alg.dims, tgt, s['name'])
        if not find_tgt.ok:
            continue
        for off in range(alg.width):
            r = find_tgt.at(_positions(space, alg.dims, off))
            if not (in_family(r) and r in place_of):
                continue
            routes.append({'kind': 'in', 'name': line, 'line': line, 'from': _OUTSIDE, 'to': key_of(r),
                           'slot': alg.base + off, 'donor': -1, 'by_donor': False})
    # Decay and ingrowth, from the same tables the derivative reads.
    project = results.project
    material_list = project.material_list_name
    tables: Dict[str, Dict[str, np.ndarray]] = {}

    def table_for(lst: str) -> Dict[str, np.ndarray]:
        if lst not in tables:
            model = project.decay_model() if lst == material_list else project.decay_model_for(lst)
            tables[lst] = decay_tables(model, space.size(lst))
        return tables[lst]

    for s in b.states:
        if s.kind not in ('compartment', 'waste_package') or not material_list:
            continue
        block = s.get('block')
        if isinstance(block, dict) and block.get('handle_decay') is False:
            continue
        m = _nuclide_dim(b, s.dims)
        if m < 0:
            continue
        D = table_for(s.dims[m])
        stride_m = space.strides(s.dims)[m]
        for off in range(s.width):
            si = s.base + off
            if not in_family(si):
                continue
            nm = _positions(space, s.dims, off)[m]
            key = key_of(si)
            lam = float(D['lam'][nm])
            if lam > 0:
                routes.append({'kind': 'decay', 'name': 'decay', 'line': None, 'from': key, 'to': _OUTSIDE,
                               'lam': lam, 'state': si})
            o, c = int(D['ioff'][nm]), int(D['icnt'][nm])
            if c > 0:
                parents = [(float(D['icoef'][o + q]), si + (int(D['ipar'][o + q]) - nm) * stride_m) for q in range(c)]
                routes.append({'kind': 'ingrowth', 'name': 'ingrowth', 'line': None, 'from': _OUTSIDE, 'to': key,
                               'parents': parents})
    return {'families': families, 'chosen': chosen, 'places': places, 'routes': routes}


def held_and_carried(results: Any, family: Optional[str] = None) -> Dict[str, Any]:
    """What every block holds of one family and what every line carries of it,
    at each output time (``heldAndCarried``): ``{family, families, unit, held,
    carried}``, ``held`` and ``carried`` each ``[{name, series}]``. A block holds
    what its states of the family do, added up -- a compartment over its other
    indices, a set of waste packages its intact and its exposed inventory, a
    far-field path the cells this side of its release point; a line carries its
    routes' rates added up. ``family`` None: the one with the most inventory at
    the start. ``unit`` '' none, None more than one. A line that never carries any
    of the family is left out."""
    system = results.system
    b = system.builder
    space = b.space
    T = len(results.t)
    Y = _rows(results)
    fr = _family_routes(results, family)
    if fr['chosen'] is None:
        return {'family': None, 'families': fr['families'], 'unit': '', 'held': [], 'carried': []}
    chosen = fr['chosen']
    held: List[Dict[str, Any]] = []
    held_at: Dict[str, int] = {}

    def series_of(name: str) -> int:
        if name not in held_at:
            held_at[name] = len(held)
            held.append({'name': name, 'series': np.zeros(T)})
        return held_at[name]

    adds = [(series_of(p['owner']), p['state']) for p in fr['places']]
    # A far-field path's cells are not places of the account, but the path holds what they do.
    for s in b.states:
        if s.kind != 'farfield' or s.get('farf') is None:
            continue
        f = s.farf
        if f.list_name:
            names = list(space.index_names(f.list_name))
            m = names.index(chosen) if chosen in names else -1
        else:
            m = 0 if chosen == UNINDEXED_FAMILY else -1
        cells = held_cells(s.block)
        if m < 0 or not cells > 0:
            continue
        series = series_of(s.name)
        for o in range(f.other_width):
            base = s.base + o * f.ncells * f.nnuc
            for cell in range(cells):
                adds.append((series, base + cell * f.nnuc + m))
    for series, state in adds:
        held[series]['series'] += Y[:, state]

    # Only the routes that are of a line: decay, ingrowth and what a set of waste
    # packages does within itself are drawn as no line.
    routes = [r for r in fr['routes'] if r['line'] is not None]
    rates = [np.zeros(T) for _ in routes]
    if routes:
        for k in range(T):
            row = np.ascontiguousarray(Y[k])
            X = system.evaluate_algebraic(float(results.t[k]), row)
            for j, r in enumerate(routes):
                v = float(X[r['slot']]) * (float(row[r['donor']]) if r['donor'] >= 0 else 0.0) if r['by_donor'] \
                    else float(X[r['slot']])
                rates[j][k] = v if math.isfinite(v) else math.nan
    carried: List[Dict[str, Any]] = []
    carried_at: Dict[str, int] = {}
    for j, r in enumerate(routes):
        if r['line'] not in carried_at:
            carried_at[r['line']] = len(carried)
            carried.append({'name': r['line'], 'series': rates[j]})
        else:
            carried[carried_at[r['line']]]['series'] += rates[j]
    # What the family's places are counted in: '' none, None more than one.
    material = None if chosen == UNINDEXED_FAMILY else chosen
    units = system.layout.material_units
    state_by_name = _states_by_name(b)
    unit: Optional[str] = None
    for i, p in enumerate(fr['places']):
        e = state_by_name.get(p['block'])
        u = _unit_at(e, material, units) if e is not None else ''
        if i == 0:
            unit = u
        elif u != unit:
            unit = None
            break
    return {'family': chosen, 'families': fr['families'], 'unit': '' if unit is None and not fr['places'] else unit,
            'held': held, 'carried': [c for c in carried if _moves(c['series'])]}


_UNSET = object()


def _family_unit(system: Any, b: Any, chosen: str, places: Sequence[Dict[str, Any]]) -> Optional[str]:
    """What a family is counted in (``familyUnit``): what its places are, '' where they
    have none, None where they are counted in more than one."""
    material = None if chosen == UNINDEXED_FAMILY else chosen
    units = system.layout.material_units
    state_by_name = _states_by_name(b)
    unit: Any = _UNSET
    for p in places:
        e = state_by_name.get(p['block'])
        u = _unit_at(e, material, units) if e is not None else ''
        if unit is _UNSET:
            unit = u
        elif u != unit:
            return None
    return '' if unit is _UNSET else unit


def _route_rates(results: Any, Y: np.ndarray, routes: Sequence[Dict[str, Any]]) -> np.ndarray:
    """Each route's rate at every output time (``ratesOf``), a row a route: NaN where
    the model gives no number."""
    T = len(results.t)
    rates = np.zeros((len(routes), T))
    needs_x = any(r['kind'] in ('transfer', 'in', 'out') for r in routes)
    system = results.system
    for k in range(T):
        row = np.ascontiguousarray(Y[k])
        X = system.evaluate_algebraic(float(results.t[k]), row) if needs_x else None
        for j, r in enumerate(routes):
            if 'slot' in r:
                v = (float(X[r['slot']]) * (float(row[r['donor']]) if r['donor'] >= 0 else 0.0) if r['by_donor']
                     else float(X[r['slot']]))
            elif 'lam' in r:
                v = r['lam'] * float(row[r['state']])
            else:
                v = 0.0
                for coef, at in r['parents']:
                    v += coef * float(row[at])
            rates[j, k] = v if math.isfinite(v) else math.nan
    return rates


def flow_account(results: Any, family: Optional[str] = None) -> Dict[str, Any]:
    """Where the inventory goes (``flowAccount``): the account of one family over a
    run -- what each of its places held at every output time, and what each route
    carried from the start to every output time, added up between the output times by
    the trapezium rule. What no route accounts for is each place's change of inventory
    less every route, a route of its own (``other``). ``{family, families, unit, t,
    places: [{key, label, block, series}], links: [{kind, name, from, to, cum}]}``;
    ``family`` None, and nothing else, for a run with no compartment."""
    t = np.asarray(results.t, dtype=float)
    T = len(t)
    b = results.system.builder
    fr = _family_routes(results, family)
    if fr['chosen'] is None:
        return {'family': None, 'families': [], 't': t.copy(), 'places': [], 'links': [], 'held': 0}
    Y = _rows(results)
    routes = fr['routes']
    rates = _route_rates(results, Y, routes)
    # Added up between the output times, where both ends are numbers.
    cum = np.zeros((len(routes), T))
    total = np.zeros(len(routes))
    for k in range(1, T):
        dt = float(t[k] - t[k - 1])
        a, c = rates[:, k - 1], rates[:, k]
        if dt > 0:
            ok = np.isfinite(a) & np.isfinite(c)
            total[ok] += 0.5 * (a[ok] + c[ok]) * dt
        cum[:, k] = total
    # A route that never carried anything is no route of this account.
    links: List[Dict[str, Any]] = []
    for j, r in enumerate(routes):
        if np.any(cum[j] != 0):
            links.append({'kind': r['kind'], 'name': r['name'], 'from': r['from'], 'to': r['to'], 'cum': cum[j].copy()})
    # What no route accounts for, place by place: its change of inventory less what the
    # routes brought and took.
    series = {p['key']: Y[:, p['state']].astype(float) for p in fr['places']}
    for p in fr['places']:
        s = series[p['key']]
        other = s - s[0]
        for l in links:
            if l['to'] == p['key']:
                other -= l['cum']
            if l['from'] == p['key']:
                other += l['cum']
        # As Math.max takes it: what is not a number is the most, and nothing then.
        biggest = float(np.max(np.abs(other))) if T else 0.0
        if biggest > 0:
            links.append({'kind': 'other', 'name': 'other', 'from': _OUTSIDE, 'to': p['key'], 'cum': other})
    # Nor is a place that never held anything and that no route touches.
    touched = {l['from'] for l in links} | {l['to'] for l in links}
    kept = [p for p in fr['places'] if p['key'] in touched or np.any(series[p['key']] != 0)]
    return {
        'family': fr['chosen'],
        'families': fr['families'],
        'unit': _family_unit(results.system, b, fr['chosen'], kept if kept else fr['places']),
        't': t.copy(),
        'places': [{'key': p['key'], 'label': p['key'], 'block': p['block'], 'series': series[p['key']]} for p in kept],
        'links': links,
    }


def scene_flows(results: Any, shapes: Sequence[Any], nuclide: Optional[str] = None) -> Dict[str, Any]:
    """What moves between a scene's shapes over a run (``sceneFlows``):
    ``{nuclide, unit, arrows}``, each arrow ``{from, to, series, lines, others}``
    -- ``from`` and ``to`` shapes' ids, one of them None for what leaves or enters
    the scene; ``lines`` the transfers and sources that carry something along it;
    ``others``, of one that leaves or enters the scene, what is at its far end.
    ``shapes`` as a scene gives them: ``[{id, series: [{block, index: {list:
    name}}]}]``; ``nuclide`` one, every one together (``ALL_NUCLIDES``), or None
    for what is of no nuclide. An arrow that never carries anything is left out.
    Refused past ``FLOWS_MOST`` numbers."""
    system = results.system
    b = system.builder
    space = b.space
    project = results.project
    T = len(results.t)
    units = system.layout.material_units
    state_by_name = _states_by_name(b)

    # --- which shapes show each block, and at which of its indices ---------------------------
    shows: Dict[str, List[Any]] = {}
    ids: List[Optional[str]] = []
    for i, shape in enumerate(shapes or []):
        ids.append(_text(shape.get('id')) if isinstance(shape, dict) else None)
        for ref in (shape.get('series') or []) if isinstance(shape, dict) else []:
            if not isinstance(ref, dict) or not ref.get('block'):
                continue
            index = ref.get('index') or {}
            shows.setdefault(ref['block'], []).append((i, list(index.items()) if isinstance(index, dict) else []))

    def end_of(kind: str, name: str, qname: Any, unit_own: Any, block: Any, dims: Sequence[str], base: int,
               off: int) -> Optional[Dict[str, Any]]:
        """An end of a move: the block it is of, where along each of its dimensions, its family and unit."""
        if off < 0:
            return None
        tuple_ = list(space.tuple_at(dims, off - base)) if dims else []
        m = _nuclide_dim(b, dims)
        unit = None
        if kind in ('compartment', 'waste_package'):
            md = _material_dim(system.layout, dims)
            material = tuple_[list(dims).index(md)] if md is not None and list(dims).index(md) < len(tuple_) else None
            unit = _unit_at(_Probe(kind, unit_own, block), material, units)
        return {'block': qname if isinstance(qname, str) and qname else name, 'dims': list(dims), 'tuple': tuple_,
                'family': tuple_[m] if m >= 0 else UNINDEXED_FAMILY, 'unit': unit}

    def end_of_entry(entry: Any, off: int) -> Optional[Dict[str, Any]]:
        if entry is None:
            return None
        return end_of(entry.kind, entry.name, entry.get('qname'), entry.get('unit'), entry.get('block'), entry.dims,
                      entry.base, off)

    def seen_by(end: Optional[Dict[str, Any]]) -> List[int]:
        """The shapes that show an end, by their place in the list: a shape shows
        its block's ends, and one that names a sub-system by its path the ends of
        everything in it."""
        out: List[int] = []
        if end is None:
            return out

        def take(lst: List[Any]) -> None:
            for i, index in lst:
                if i in out:
                    continue
                if all(lst_name in end['dims'] and isinstance(v, str) and end['tuple'][end['dims'].index(lst_name)] == v
                       for lst_name, v in index):
                    out.append(i)

        block = end['block']
        if block in shows:
            take(shows[block])
        # The sub-systems the block is in, the nearest first.
        cut = block.rfind('.')
        while cut > 0:
            within = block[:cut]
            if within in shows:
                take(shows[within])
            cut = block.rfind('.', 0, cut)
        return out

    every = nuclide == ALL_NUCLIDES
    wanted_family = UNINDEXED_FAMILY if nuclide is None else nuclide

    def wanted(end: Optional[Dict[str, Any]]) -> bool:
        return end is not None and (every or end['family'] == wanted_family)

    # --- booking each move to its arrows ----------------------------------------------------------
    arrows: List[Dict[str, Any]] = []
    arrow_at: Dict[Any, int] = {}

    def arrow_of(frm: Optional[str], to: Optional[str]) -> int:
        key = (frm, to)
        if key not in arrow_at:
            arrow_at[key] = len(arrows)
            arrows.append({'from': frm, 'to': to, 'series': None, 'lines': [], 'others': []})
        return arrow_at[key]

    moves: List[Dict[str, Any]] = []

    def book(src: Any, tgt: Any, slot: int, donor: int, by_donor: bool, line: str, frm: str, to: str) -> None:
        if not wanted(src) and not wanted(tgt):
            return
        fs, ts = seen_by(src), seen_by(tgt)
        into: List[Any] = []
        if fs and ts:
            into = [(arrow_of(ids[a], ids[c]), None) for a in fs for c in ts if a != c]
        elif fs:
            into = [(arrow_of(ids[a], None), to) for a in fs]
        elif ts:
            into = [(arrow_of(None, ids[c]), frm) for c in ts]
        if not into:
            return
        # ``src?.unit ?? tgt?.unit``
        unit = src['unit'] if src is not None and src['unit'] is not None else (tgt['unit'] if tgt is not None else None)
        moves.append({'slot': slot, 'donor': donor, 'by_donor': by_donor, 'into': into, 'line': line, 'unit': unit,
                      'carried': False})

    # --- the moves of the model -------------------------------------------------------------------
    def entry_of(name: Optional[str]) -> Any:
        """Out of a set of waste packages, what moves leaves their exposed inventory."""
        if not name:
            return None
        W = b.waste_by_name.get(name)
        return W.exposed if W is not None else state_by_name.get(name)

    # The blocks whose release a transfer carries on: what no transfer carries has left the model.
    carried = set()
    for tr in project.transfers:
        line = _name(tr)
        alg = b.alg_by_name.get(line)
        if alg is None:
            continue
        frm_name, to_name = _text(tr.get('from')), _text(tr.get('to'))
        if frm_name:
            carried.add(frm_name)
        src, tgt = entry_of(frm_name), entry_of(to_name)
        find_src = _Locator(space, alg.dims, src, tr['name'])
        find_tgt = _Locator(space, alg.dims, tgt, tr['name'])
        by_donor = js_truthy(tr.get('multiply_by_donor')) and src is not None
        for off in range(alg.width):
            pos = _positions(space, alg.dims, off)
            d = find_src.at(pos) if find_src.ok else -1
            r = find_tgt.at(pos) if find_tgt.ok else -1
            frm, to = end_of_entry(src, d), end_of_entry(tgt, r)
            book(frm, to, alg.base + off, d, by_donor, line,
                 frm['block'] if frm is not None else (frm_name if frm_name is not None else _OUTSIDE),
                 to['block'] if to is not None else (to_name if to_name is not None else _OUTSIDE))
    # A source delivers into a compartment, or into a far-field path.
    for s in project.inflows:
        line = _name(s)
        alg = b.alg_by_name.get(line)
        tgt = entry_of(_text(s.get('to')))
        if alg is None or tgt is None:
            continue
        find_tgt = _Locator(space, alg.dims, tgt, s['name'])
        if not find_tgt.ok:
            continue
        for off in range(alg.width):
            to = end_of_entry(tgt, find_tgt.at(_positions(space, alg.dims, off)))
            book(None, to, alg.base + off, -1, False, line, line, to['block'] if to is not None else _OUTSIDE)
    # A release no transfer carries on leaves the model: a set of waste packages', and a far-field path's.
    for W in b.waste_layout:
        if W.q in carried:
            continue
        exposed, release = W.get('exposed'), W.get('release_slot')
        if exposed is None or release is None:
            continue
        for off in range(W.width):
            book(end_of_entry(exposed, exposed.base + off), None, release.base + off, -1, False, W.q, W.q, _OUTSIDE)
    for p in b.farf_layout:
        rel = p.get('alg_release')
        if p.name in carried or rel is None:
            continue
        for off in range(rel.width):
            book(end_of('farfield', p.name, None, None, None, rel.dims, 0, off), None, rel.base + off, -1, False,
                 p.name, p.name, _OUTSIDE)

    if len(arrows) * T > FLOWS_MOST:
        raise ValueError(f'What moves between the shapes is {len(arrows):,} arrows at {T:,} output times, which is more '
                         'than can be drawn: report the run at fewer times.')
    for a in arrows:
        a['series'] = np.zeros(T)

    # --- worked out at every output time --------------------------------------------------------------
    if moves:
        Y = _rows(results)
        said = np.zeros((len(moves), T))
        for k in range(T):
            row = np.ascontiguousarray(Y[k])
            X = system.evaluate_algebraic(float(results.t[k]), row)
            for j, mv in enumerate(moves):
                v = float(X[mv['slot']]) * (float(row[mv['donor']]) if mv['donor'] >= 0 else 0.0) if mv['by_donor'] \
                    else float(X[mv['slot']])
                said[j, k] = v if math.isfinite(v) else math.nan
        # Added to the arrows a move at a time, in the order the application adds them.
        for j, mv in enumerate(moves):
            mv['carried'] = bool(np.any(said[j] != 0.0))
            for arrow, _ in mv['into']:
                arrows[arrow]['series'] += said[j]
    unit_list: List[str] = []
    for mv in moves:
        if not mv['carried']:
            continue
        if mv['unit'] is not None and mv['unit'] not in unit_list:
            unit_list.append(mv['unit'])
        for arrow, other in mv['into']:
            a = arrows[arrow]
            if mv['line'] not in a['lines']:
                a['lines'].append(mv['line'])
            if other is not None and other not in a['others']:
                a['others'].append(other)
    return {'nuclide': nuclide, 'unit': None if len(unit_list) > 1 else (unit_list[0] if unit_list else ''),
            'arrows': [a for a in arrows if _moves(a['series'])]}


class _Probe:
    """What ``_unit_at`` reads of an end that is not an entry of its own."""

    def __init__(self, kind: str, unit: Any, block: Any) -> None:
        self.kind, self._unit, self._block = kind, unit, block

    def get(self, key: str, default: Any = None) -> Any:
        return {'unit': self._unit, 'block': self._block}.get(key, default)


def _answer(header: Dict[str, Any], series: Sequence[np.ndarray]) -> bytes:
    """An answer as the engines send it to the page: the header's length (four
    bytes, little-endian), the header as JSON, zeros to the next multiple of eight
    bytes, and then every series of it, one after another, as little-endian
    doubles (the C++ engine's ``holdings_answer``, ``scene_flows_answer``)."""
    text = json.dumps(header, ensure_ascii=False, separators=(',', ':'), allow_nan=False).encode('utf-8')
    out = bytearray(struct.pack('<I', len(text)))
    out += text
    out += b'\0' * ((-len(out)) % 8)
    for s in series:
        out += np.asarray(s, dtype='<f8').tobytes()
    return bytes(out)


def _finite_or_none(v: float) -> Optional[float]:
    return v if math.isfinite(v) else None


def holdings_answer(h: Dict[str, Any], times: int) -> bytes:
    header = {'family': h['family'],
              'families': [{'name': f['name'], 'start': _finite_or_none(f['start'])} for f in h['families']],
              'unit': h['unit'], 'held': [x['name'] for x in h['held']], 'carried': [x['name'] for x in h['carried']],
              'times': int(times)}
    return _answer(header, [x['series'] for x in h['held']] + [x['series'] for x in h['carried']])


def account_answer(a: Dict[str, Any]) -> bytes:
    """*Where it goes* as the engines send it to the page: a header -- the family, the
    families with what each held at the start, the unit, the places and the routes by
    name -- and then the output times, each place's series and each route's total, every
    one as long as the times."""
    header: Dict[str, Any] = {
        'family': a['family'],
        'families': [{'name': f['name'], 'start': _finite_or_none(f['start'])} for f in a['families']],
    }
    if 'unit' in a:
        header['unit'] = a['unit']
    header['places'] = [{'key': p['key'], 'label': p['label'], 'block': p['block']} for p in a['places']]
    header['links'] = [{'kind': l['kind'], 'name': l['name'], 'from': l['from'], 'to': l['to']} for l in a['links']]
    header['times'] = len(a['t'])
    return _answer(header, [a['t'], *[p['series'] for p in a['places']], *[l['cum'] for l in a['links']]])


def scene_flows_answer(f: Dict[str, Any], times: int) -> bytes:
    header = {'nuclide': f['nuclide'], 'unit': f['unit'],
              'arrows': [{'from': a['from'], 'to': a['to'], 'lines': a['lines'], 'others': a['others']} for a in f['arrows']],
              'times': int(times)}
    return _answer(header, [a['series'] for a in f['arrows']])
