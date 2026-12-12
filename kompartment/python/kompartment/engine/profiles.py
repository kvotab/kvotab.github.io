"""A chain read by place: what each compartment of a transport, or each cell
of a far-field path, holds of one nuclide at every output time of a run --
the application's ``chainProfile`` (src/sim/profiles.js), number for number.
An engine that holds a run for its page answers this itself, so that a run of
an assessment's size is not sent over for a picture.

A run lists a chain by its ends. A transport's compartments between Begin and
End take part in the run and are not among its series, and a far-field path's
cells are listed only where the path asks for them. A picture of the chain by
place needs every one of them at every output time: they are all among the
run's states, and this reads them out of it. Nothing is solved again.

**One nuclide at a time**, or all of them added up (``ALL_NUCLIDES``); and
**added up over everything else the chain is indexed by**, as what a block
holds on the diagram is: a path indexed by the landscape objects as well is
that many paths side by side, and a place along it holds what they all hold
there. Its layers are then no one depth, and it is given none.

    p = chain_profile(results, 'Rock', 'U-234')     # a far-field path, cell by cell
    p = chain_profile(results, 'Col.Top', '*')      # a transport, by its Begin
"""

from __future__ import annotations

import json
import math
import re
import struct
from typing import Any, Dict, List, Optional, Sequence

import numpy as np

from ..names import system_of
from .farfield import cell_index
from .flows import ALL_NUCLIDES, _name, _nuclide_dim, _positions, _rows, _unit_at
from .transport import role_of, transport_paths

#: The most numbers one reading hands over (``PROFILE_MOST``): a quarter of a
#: gigabyte of them, more than a picture has pixels.
PROFILE_MOST = 32e6


class ProfileError(ValueError):
    """A chain that cannot be read by place, with why: said on the part that asked."""


def _transport_of(project: Any, chain: str) -> Optional[str]:
    """Which transport a name stands for (``transportOf``): the sub-system itself,
    or its Begin or its End -- a part names the chain by a block, so that a rename
    or a move carries it along. None for a name that is none of them."""
    paths = transport_paths(project)
    if chain in paths:
        return chain
    blocks = list(project.compartments or [])
    block = next((c for c in blocks if _name(c) == chain), None)
    if block is None:
        # A Begin or an End that is switched off is not among the project's
        # blocks, and its transport is off with it: the chain is then the
        # sub-system the name stands in, which the reader says is switched off.
        parent = chain[:max(0, chain.rfind('.'))]
        if chain not in (project.disabled or set()) or parent not in paths:
            return None
        roles = [role_of(c) for c in blocks if system_of(c) == parent]
        return None if 'begin' in roles and 'end' in roles else parent
    role = role_of(block)
    if role not in ('begin', 'end'):
        return None
    path = system_of(block)
    return path if path in paths else None


def _chosen(names: Sequence[str], asked: Optional[str]) -> Dict[str, Any]:
    """Which nuclides a reading is of (``chosen``): the one asked for where the
    chain has it, else its first; all of them for ``ALL_NUCLIDES``."""
    if not names:
        return {'nuclide': None, 'picked': None}
    if asked == ALL_NUCLIDES and len(names) > 1:
        return {'nuclide': ALL_NUCLIDES, 'picked': list(range(len(names)))}
    at = names.index(asked) if asked in names else -1
    return {'nuclide': names[max(0, at)], 'picked': [max(0, at)]}


def _sized(chain: str, times: int, cells: int) -> None:
    """Refuses a reading too large to hand over (``sized``)."""
    if times * cells > PROFILE_MOST:
        raise ProfileError(f"'{chain}' is {cells:,} places at {times:,} output times, which is more than can be "
                           'drawn: report the run at fewer times.')


def _gather(Y: np.ndarray, times: int, sources: Sequence[Sequence[int]]) -> np.ndarray:
    """Adds the states up into the reading (``gather``): ``sources[c]`` the states
    place ``c`` holds, added in order onto nothing, at every output time --
    ``values[k * cells + c]``."""
    cells = len(sources)
    out = np.zeros((times, cells))
    for c, from_ in enumerate(sources):
        acc = np.zeros(times)
        for j in from_:
            acc += Y[:, j]
        out[:, c] = acc
    return out.reshape(-1)


def _path_profile(results: Any, entry: Any, asked: Optional[str]) -> Dict[str, Any]:
    """A far-field path, cell by cell (``pathProfile``)."""
    system = results.system
    b = system.builder
    space = b.space
    T = len(results.t)
    Y = _rows(results)
    f = entry.farf
    if f.laplace:
        raise ProfileError(f"'{entry.name}' is worked out semi-analytically and has no cells to show: "
                           'a path worked out on cells has.')
    g = f.structure
    names = list(space.index_names(f.list_name)) if f.list_name else []
    ch = _chosen(names, asked)
    along = g['n_f'] + g['n_b']
    layers = g['n_m']
    _sized(entry.name, T, along * (layers + 1))
    ms = ch['picked'] if ch['picked'] is not None else [0]
    sources: List[List[int]] = []
    for k in range(along):
        for j in range(layers + 1):
            cell = cell_index(k, j, layers)
            sources.append([entry.base + o * f.ncells * f.nnuc + cell * f.nnuc + m
                            for o in range(f.other_width) for m in ms])
    # The rock the cells are of, where the path is one path: the water's own
    # depth in front of the first layer, then each layer's, as the run starts
    # with them.
    depth: Optional[np.ndarray] = None
    if f.other_width == 1 and T:
        try:
            X = system.evaluate_algebraic(float(results.t[0]), np.ascontiguousarray(Y[0]))
            geo = b.FARF[entry.farf_index].geometry_at(X, 0)
            aw = float(geo['aw'])
            if len(geo['d']) == layers and aw > 0 and math.isfinite(aw):
                depth = np.empty(layers + 1)
                depth[0] = 1 / aw
                depth[1:] = geo['d']
        except Exception:  # noqa: BLE001 - a path whose layers cannot be laid out again is drawn by their numbers
            depth = None
    unit = entry.block.get('unit')
    # What follows the last '/' goes, as the application's /\/[^/]*$/ takes it (`\Z`: nothing after).
    unit = re.sub(r'/[^/]*\Z', '', '' if unit is None else str(unit)) or 'Bq'
    return {
        'chain': entry.name, 'kind': 'farfield', 'nuclide': ch['nuclide'], 'nuclides': names,
        # The release is an inventory a unit of time; what a cell holds is the inventory.
        'unit': unit,
        'along': along,
        # The cells past the release point stand for rock downstream of it.
        'release': g['n_f'] if g.get('downstream') else along,
        'layers': layers, 'depth': depth, 'times': T,
        'values': _gather(Y, T, sources),
    }


def _chain_unit(units: Dict[str, str], first: Any, materials: Sequence[Optional[str]]) -> Optional[str]:
    """What the run's own series of Begin are in, at the nuclides read (``chainUnit``):
    None where the nuclides added up are in more than one."""
    seen: List[str] = []
    for material in materials:
        u = _unit_at(first, material, units)
        if u not in seen:
            seen.append(u)
    return None if len(seen) > 1 else (seen[0] if seen else '')


def _transport_profile(results: Any, path: str, asked: Optional[str]) -> Dict[str, Any]:
    """A transport, compartment by compartment (``transportProfile``)."""
    system = results.system
    b = system.builder
    space = b.space
    T = len(results.t)
    elements = (getattr(b.project, 'transport_elements', None) or {}).get(path)
    if not elements:
        raise ProfileError(f"'{path}' is switched off, or is no chain in this run: it has no compartments to show.")
    by_name = {s.name: s for s in b.states if s.kind == 'compartment'}
    states = [by_name.get(q) for q in elements]
    if any(s is None for s in states):
        raise ProfileError(f"'{path}' is not in this run as the chain it is now: run the model again.")
    first = states[0]
    m = _nuclide_dim(b, first.dims)
    names = list(space.index_names(first.dims[m])) if m >= 0 else []
    ch = _chosen(names, asked)
    _sized(path, T, len(states))
    wanted = set(ch['picked']) if ch['picked'] is not None else None
    sources = []
    for s in states:
        sources.append([s.base + off for off in range(s.width)
                        if wanted is None or _positions(space, s.dims, off)[m] in wanted])
    materials = [names[i] for i in ch['picked']] if ch['picked'] is not None else [None]
    return {
        'chain': path, 'kind': 'transport', 'nuclide': ch['nuclide'], 'nuclides': names,
        'unit': _chain_unit(system.layout.material_units, first, materials),
        'along': len(states), 'release': len(states), 'layers': 0, 'depth': None,
        'names': [q[q.rfind('.') + 1:] for q in elements],
        'times': T,
        'values': _gather(_rows(results), T, sources),
    }


def chain_profile(results: Any, chain: Optional[str] = None, nuclide: Optional[str] = None) -> Dict[str, Any]:
    """A chain of a run, read by place (``chainProfile``): a far-field path by its
    qualified name, or a transport by its sub-system or by its Begin or its End;
    ``nuclide`` the chain's first where it has none of that name, and
    ``ALL_NUCLIDES`` for all of them added up.

    ``{chain, kind, nuclide, nuclides, unit, along, release, layers, depth, names?,
    times, values}``: ``kind`` 'farfield' or 'transport'; ``along`` the places along
    the chain, of which the first ``release`` are this side of the point its release
    is measured at; ``layers`` the matrix layers behind each, none for a transport;
    ``depth`` the thickness in metres of what each row holds -- the water in the
    fracture, then each layer -- or None where the layers are of no one depth;
    ``names`` a transport's compartments; ``values`` what each cell holds,
    ``values[(k * along + place) * (layers + 1) + row]``. Raises ``ProfileError``
    for a name that is no chain of the run, and for a chain with nothing to read by
    place, in the application's words."""
    name = '' if chain is None else str(chain)
    b = results.system.builder
    entry = next((s for s in b.states if s.kind == 'farfield' and s.name == name), None)
    if entry is not None:
        return _path_profile(results, entry, nuclide)
    path = _transport_of(results.project, name)
    if path:
        return _transport_profile(results, path, nuclide)
    raise ProfileError(f"'{name}' is no far-field path and no transport of this run." if name else 'No chain is named.')


def profile_answer(p: Dict[str, Any]) -> bytes:
    """A reading as the engines send it to the page: the header's length (four
    bytes, little-endian), the header as JSON, zeros to the next multiple of eight
    bytes, then the depths where there are any (``depth`` in the header is how
    many) and every value, as little-endian doubles (the C++ engine's
    ``profile_answer``)."""
    depth = p['depth']
    header = {k: p[k] for k in ('chain', 'kind', 'nuclide', 'nuclides', 'unit', 'along', 'release', 'layers')}
    header['depth'] = None if depth is None else len(depth)
    if 'names' in p:
        header['names'] = p['names']
    header['times'] = int(p['times'])
    text = json.dumps(header, ensure_ascii=False, separators=(',', ':'), allow_nan=False).encode('utf-8')
    out = bytearray(struct.pack('<I', len(text)))
    out += text
    out += b'\0' * ((-len(out)) % 8)
    if depth is not None:
        out += np.asarray(depth, dtype='<f8').tobytes()
    out += np.asarray(p['values'], dtype='<f8').tobytes()
    return bytes(out)
