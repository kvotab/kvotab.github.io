"""The model: read a Kompartment project file, edit it, write it back.

::

    import kompartment as kp

    m = kp.Model.new('Two boxes')
    m.add_nuclides(['Cs-137'])
    m.add_compartment('Soil', initial='1e10')
    m.add_compartment('Well')
    m.add_parameter('k', 0.05, unit='1/year')
    m.add_transfer('Soil', 'Well', rate='k')
    m.save('two-boxes.json')

A :class:`Model` holds the project exactly as the file does -- a dictionary,
reachable as :attr:`Model.raw` -- and every block, index list and setting is a
view onto it. Reading a file brings it into the shape Kompartment itself works
on, as the application does when it opens one: older keys renamed, the two
built-in material lists present, every block's dimensions written down,
transfer ends written as qualified names, and the units that follow from the
model filled in. Nothing else about the model changes.

The edits that reach across the model -- renaming or moving a block, deleting
one, renaming an index or a sub-system -- follow the change through every
reference the way the application's own editor (``src/domain/edit.js``) does,
and refuse the ones it refuses.

**What follows from the model** -- a transfer's unit, which follows from its
donor and the time unit; its dimensions, which follow from its two ends; a
transport's dimensions, which follow from what it is connected to -- is brought
up to date by :meth:`Model.settle`, which the application runs after every
edit. Here it runs whenever the model is written out or checked, and the edits
that depend on it run the part they need on the spot.
"""

from __future__ import annotations

import copy
import datetime as _dt
import json
import math
import re
from pathlib import Path
from typing import Any, Callable, Dict, Iterable, Iterator, List, Mapping, Optional, Sequence, Set, Tuple, Union

from . import decay as _decay
from .apps import rename_app_index, rename_app_index_list, retarget_app_indexes, retarget_app_names
from .mentions import rename_mention_list, retarget_mention_indexes, retarget_mentions
from . import scenes as _scenes
from .blocks import (
    AGGREGATE_OPERATIONS, DIRECTIONS, EVENT_DEFAULTS, EXTREMES, FARF_DEFAULTS, FARF_NUCLIDE_KEYS,
    FARF_OPTIONAL_KEYS, INTERPOLATIONS, KINDS, OPERATIONS, SINGULAR, TRANSPORT_ARGUMENTS,
    TRANSPORT_OPERATIONS, WASTE_DEFAULTS, WASTE_NUCLIDE_KEYS, Block, BlockReduction, Compartment, Delay,
    Event, Expression, Farfield, Function, IndexReduction, Inflow, Lookup, MinMax, Parameter, RunningMean,
    Snapshot, Transfer, Trigger, WastePackage, equation_text, farfield_cells, joined_targets, point_pairs,
)
from .blocks import view as _view_of
from .ends import HOLDS_INVENTORY, RELEASING, no_flux_why
from .equations import references_in, rewrite_references, rewrite_written_indices
from .errors import EditError, KompartmentError
from .indexlists import (
    COMPARTMENT_LIST, ELEMENT_LIST, MATERIAL_LIST, NUCLIDE_LIST, TRANSFER_LIST, ListKin, clashing_dimensions,
    clashing_dimensions_why, derive_elements, find_list, index_name, is_decay_dim, lineage,
    list_applies, list_applies_why, normalise_indices, scenario_called, scenario_dims, scenario_lists, scenario_root,
    shared_dims, split_material_roles, united_dims,
)
from .io.csv import JS_WHITESPACE, js_to_number
from .jsonio import PathLike, dumps, js_number, js_text, read_model_file, write_model_file
from .keys import COLLECTIONS, migrate_keys
from .modelshape import check_shape
from .names import (
    NAME_RE, RESERVED, base_name, is_name, is_valid_path, is_within, name_problem, parent_of, parts,
    qualified_name, qualify, reference_from, reparent, resolve_reference, system_of, system_paths,
)
from .groups import group_index as _group_index, group_list as _group_list
from .groups import group_of_block as _group_of_block, group_of_system as _group_of_system
from .groups import (
    group_chain as _group_chain, group_id, group_members as _group_members, group_name as _group_name,
    group_within as _group_within, groups_on as _groups_on, is_group_id, split_group_id,
)
from .references import (
    RECORDER_COLLECTION, EquationVisitor, TargetVisitor, each_equation, each_target, read_past,
    takes_its_place, top_level_reads, written_from,
)
from .simulation import DEFAULTS as SIM_DEFAULTS
from .simulation import Simulation
from .stats.pdf import opened_spec

Index = Union[None, str, Sequence[str], Mapping[str, str]]
XY = Tuple[float, float]

#: The value key each kind stores per index (``ENTRY_KEY`` in edit.js).
ENTRY_KEY = {
    'compartment': 'initial', 'transfer': 'rate', 'expression': 'equation', 'parameter': 'value',
    'inflow': 'rate', 'lookup': 'points', 'index_reduction': 'target', 'block_reduction': 'targets',
    'function': 'equation', 'farfield': 'kd_f', 'waste_package': 'inventory', 'event': 'at',
}
#: The name each kind is given when none is.
DEFAULT_NAME = {
    'compartment': 'C', 'expression': 'E', 'parameter': 'p', 'lookup': 'L',
    'index_reduction': 'Total', 'block_reduction': 'Sum', 'function': 'Func', 'min_max': 'Peak',
    'running_mean': 'Mean', 'snapshot': 'Snapshot', 'delay': 'Delayed', 'trigger': 'Trigger',
    'inflow': 'In', 'farfield': 'Farfield', 'waste_package': 'Packages', 'event': 'Event',
}
#: The settings of a run that every run has, and a file may leave out.
_RUN_SETTINGS = ('start_time', 'end_time', 'output_points', 'spacing', 'solver', 'rtol', 'abstol', 'time_unit')
DECAY_UNITS = ('Bq', 'mol')
CONNECTION_LABELS = ('name', 'rate', 'none')
INFLUENCE_MODES = ('none', 'all', 'selected')
DERIVED_KINDS = ('max', 'min', 'time_of_max', 'at_time', 'integral', 'period_mean',
                 'period_sum', 'period_change', 'period_rate')
PERIOD_KINDS = ('period_mean', 'period_sum', 'period_change', 'period_rate')
SHAPE_COLORS = ('slate', 'blue', 'teal', 'green', 'olive', 'amber', 'orange', 'red', 'purple', 'brown')
SHAPE_DASHES = ('solid', 'dashed', 'dotted')
SHAPE_TEXT_FONTS = ('sans', 'scribble', 'serif', 'mono')
SHAPE_TEXT_ALIGNS = ('left', 'center', 'right')
NOT_REVIEWED = frozenset({'x', 'y', 'w', 'h', 'shape', 'colour', 'color', 'label', 'collapsed',
                          'comment', 'note', 'notes', 'qa', 'group'})
EDGE_PREFIX = 'edge:'

#: What the diagram shows when a model says nothing.
DEFAULT_VIEW: Dict[str, Any] = {
    'show_expressions': True, 'show_parameters': False, 'show_lookups': True,
    'show_reductions': True, 'show_functions': True, 'show_warning_list': True,
    'show_recorders': True, 'show_influences': 'selected', 'show_sinks': True, 'show_sources': True,
    'show_help': False, 'show_tooltips': False, 'show_grid': True, 'snap_to_grid': True,
    'connection_label': 'name',
    # How the application's Chart tab draws its axes: 'log' or 'linear'.
    'chart_time_scale': 'log', 'chart_value_scale': 'log',
}
#: The two ways the chart can draw an axis.
CHART_SCALES = ('log', 'linear')


def _blank(name: str) -> Dict[str, Any]:
    """A new model, as the application's *New* makes one: dated now."""
    return {
        'name': name,
        'description': '',
        'created': _stamp(),
        'simulation': dict(SIM_DEFAULTS, end_time=1000),
        'parameters': [], 'compartments': [], 'transfers': [], 'expressions': [], 'inflows': [],
    }


#: The top of a model file, in the order it is written (``HEADER_KEYS`` in
#: ``src/domain/edit.js``); the rest follows in whatever order it already had.
HEADER_KEYS = ('name', 'description', 'author', 'created', 'saved')


def _stamp(when: Optional[_dt.datetime] = None) -> str:
    """A time as the application writes one: ``toISOString``, UTC to the millisecond."""
    at = (when or _dt.datetime.now(_dt.timezone.utc)).astimezone(_dt.timezone.utc)
    return at.isoformat(timespec='milliseconds').replace('+00:00', 'Z')


def _read_stamp(value: Any) -> Optional[_dt.datetime]:
    """A stamp read back as a time (UTC), or None for one that is not a date and time."""
    if not isinstance(value, str) or not re.match(r'^\d{4}-\d{2}-\d{2}T', value, re.A):
        return None
    try:
        at = _dt.datetime.fromisoformat(value.replace('Z', '+00:00'))
    except ValueError:
        return None
    return at if at.tzinfo else at.replace(tzinfo=_dt.timezone.utc)


def _data_path_beside(path: PathLike) -> Path:
    """The data file a model saved at ``path`` keeps its lists in by default: its name with ``.h5``
    (``CC1.json.gz`` -> ``CC1.h5``)."""
    p = Path(path)
    name = p.name
    for ending in ('.json.gz', '.json.zip', '.json', '.gz', '.zip'):
        if name.lower().endswith(ending) and len(name) > len(ending):
            name = name[:-len(ending)]
            break
    return p.with_name(name + '.h5')


def _header_first(raw: Dict[str, Any]) -> None:
    """Puts the header first, in place, as ``headerFirst`` does in the application."""
    keys = list(raw)
    want = [k for k in HEADER_KEYS if k in raw] + [k for k in keys if k not in HEADER_KEYS]
    if want != keys:
        items = [(k, raw[k]) for k in want]
        raw.clear()
        raw.update(items)


def _js_string(v: Any) -> str:
    """``String(v ?? '')``, as the application reads a unit."""
    return '' if v is None else js_text(v)


def _js_number(v: Any) -> float:
    """``Number(v)``: NaN where JavaScript would give NaN, text read by its grammar
    (``1_000`` and ``inf`` are NaN, ``0x10`` is 16)."""
    if v is None:
        return math.nan
    if isinstance(v, bool):
        return 1.0 if v else 0.0
    if isinstance(v, (int, float)):
        return v
    return js_to_number(v)


def _js_round(v: float) -> int:
    """``Math.round``: halves go up, towards positive infinity."""
    return int(math.floor(float(v) + 0.5))


def _finite_number(v: Any) -> bool:
    """``Number.isFinite``: a number, and neither infinite nor NaN. True and False are not numbers."""
    return isinstance(v, (int, float)) and not isinstance(v, bool) and math.isfinite(v)


def _per(quantity: str, time: str) -> str:
    """``Bq/m3`` over a year is ``(Bq/m3)/year``, not ``Bq/m3/year``."""
    return f'({quantity})/{time}' if any(c in quantity for c in '/ \t\n\r\f\v') else f'{quantity}/{time}'


def _parse_edge_key(key: str) -> Optional[Tuple[str, Optional[str]]]:
    if not str(key).startswith(EDGE_PREFIX):
        return None
    rest = key[len(EDGE_PREFIX):]
    at = rest.find('@')
    return (rest, None) if at < 0 else (rest[:at], rest[at + 1:])


def _edge_key(name: str, view: Optional[str] = None) -> str:
    return EDGE_PREFIX + name if view is None else f'{EDGE_PREFIX}{name}@{view}'


def _fit_entries(block: Dict[str, Any], kin: ListKin) -> None:
    """Keeps a block's values per index to the lists it is indexed by (``fitEntries``).

    A value belongs to its index, whichever list the index is looked at in:
    where a list has given way to another of its family -- to a part of it, or
    to the whole -- the values go over to that one, all but those of an index it
    has not got. What was keyed by a list that is simply gone goes with it.
    """
    dims = block.get('index_lists') or []

    def moved(index: Mapping[str, Any]) -> Optional[Dict[str, Any]]:
        now: Dict[str, Any] = {}
        for d, at in index.items():
            to = d if d in dims else next((x for x in dims if kin.family(x) == kin.family(d)), None)
            if to is None or to in now or (to != d and not kin.has(to, at)):
                return None
            now[to] = at
        return now

    had = block.get('entries')
    if not isinstance(had, list) or not had:
        return
    kept = []
    for e in had:
        index = (e or {}).get('index') or {}
        if any(d not in dims for d in index):
            now = moved(index)
            if now is None:
                continue
            e['index'] = now
        kept.append(e)
    if len(kept) != len(had):
        block['entries'] = kept


def _following_dims(dims: Sequence[str], gives: Sequence[str], kin: ListKin, was: Optional[Sequence[str]],
                    extra: Callable[[str], bool], stated: bool = False) -> Optional[List[str]]:
    """The lists of a block that hangs on others, given what those give it, or
    ``None`` where it may stay as it is (``followingDims``).

    Each list they give, or in its place a part of it that the block is on by
    the modeller's word; and, where ``extra`` lets it, a list of the block's own
    that they have nothing to do with. ``was`` is what they gave it before, where
    that is known: a list among those came from them, and goes as they do.
    ``stated`` is for lists that stand as they are where the others have not
    moved: a part of theirs that has come to have an index they have not, or
    none at all, is still the part that was meant. The build says what is wrong
    with it, where the whole list in its place would have the flux act on what
    it was kept from.
    """
    own = [d for d in dims if d not in (was or ())]

    def as_stated(g: str) -> Optional[str]:
        if not stated or g in dims:
            return None
        return next((d for d in dims if d not in gives and kin.part_of(d, kin.family(g))), None)
    out = [next((d for d in own if d != g and kin.within(d, g)), None) or as_stated(g) or g for g in gives]
    out += [d for d in own if extra(d) and not any(kin.root(g) == kin.root(d) for g in gives)]
    return None if len(out) == len(dims) and all(d in dims for d in out) else out


def _own_of_connection(block: Dict[str, Any], kin: ListKin) -> Callable[[str], bool]:
    """Which lists a connection may have of its own: one the flux is added up
    over, where it says so, and the scenarios, one of which is live at a time."""
    sums = block.get('sum_extra_indices') in (True, 'true')
    return lambda d: sums or kin.scenarios(d)


def _quoted(names: Sequence[str]) -> str:
    each = [f"'{n}'" for n in names]
    return f"{', '.join(each[:-1])} and {each[-1]}" if len(each) > 1 else (each[0] if each else 'nothing')


def _position_of(xy: Any) -> XY:
    if isinstance(xy, Mapping):
        return (float(xy['x']), float(xy['y']))
    x, y = xy
    return (float(x), float(y))


def _follow_order(twin: List[Dict[str, Any]], order: Sequence[str], name: str) -> None:
    """Puts ``name`` in ``twin`` (a list's indices, in place) where its neighbours in
    ``order`` say: before the first index after it there that ``twin`` also holds,
    or else just after the last one before it (``followOrder``). What ``twin`` holds
    and ``order`` does not stays where it is."""
    at = next((k for k, i in enumerate(twin) if i.get('name') == name), -1)
    if at < 0:
        return
    held = {i.get('name') for i in twin}
    k = list(order).index(name)
    nxt = next((n for n in order[k + 1:] if n in held), None)
    prev = None if nxt is not None else next((n for n in reversed(order[:k]) if n in held), None)
    if nxt is None and prev is None:
        return
    entry = twin.pop(at)
    if nxt is not None:
        to = next(j for j, i in enumerate(twin) if i.get('name') == nxt)
    else:
        to = next(j for j, i in enumerate(twin) if i.get('name') == prev) + 1
    twin.insert(to, entry)



class _BlockList(dict):
    """``Compartments`` or ``Transfers``: one index per block, derived from the
    model. Its indices are only worked out when something reads them, so a
    model with thousands of blocks does not rebuild the list on every edit."""

    def __init__(self, model: Dict[str, Any], name: str, collection: str, what: str) -> None:
        super().__init__(name=name, derived=True, auto=collection,
                         note=(f'One index per {what} in the model \u2014 the {what}s are the '
                               f'indices, so there is nothing to edit here. Add a {what} and '
                               'this list gains an index; rename one and the index follows.'))
        self._model = model
        self._collection = collection

    def _fill(self) -> None:
        if dict.__contains__(self, 'indices'):
            return
        names = []
        for b in self._model.get(self._collection) or []:
            if not isinstance(b, dict) or b.get('hidden'):
                continue
            n = f"{b['system']}.{b.get('name')}" if b.get('system') else b.get('name')
            if isinstance(n, str) and n:
                names.append(n)
        dict.__setitem__(self, 'indices', [{'name': n, 'enabled': True} for n in names])

    def get(self, key: Any, default: Any = None) -> Any:
        if key == 'indices':
            self._fill()
        return dict.get(self, key, default)

    def __getitem__(self, key: Any) -> Any:
        if key == 'indices':
            self._fill()
        return dict.__getitem__(self, key)

    def __contains__(self, key: object) -> bool:
        return key == 'indices' or dict.__contains__(self, key)


class View:
    """What the diagram and the chart show: the model's ``view`` settings,
    defaults filled in.

    Every setting is an attribute -- ``show_parameters``, ``show_influences``
    (``'none'``, ``'all'`` or ``'selected'``), ``connection_label`` (``'name'``,
    ``'rate'`` or ``'none'``), ``chart_time_scale`` and ``chart_value_scale``
    (``'log'`` or ``'linear'``) and the rest of :data:`DEFAULT_VIEW`.
    """

    def __init__(self, model: 'Model') -> None:
        object.__setattr__(self, '_model', model)

    def __getattr__(self, key: str) -> Any:
        if key not in DEFAULT_VIEW:
            raise AttributeError(key)
        return (self._model._raw.get('view') or {}).get(key, DEFAULT_VIEW[key])

    def __setattr__(self, key: str, value: Any) -> None:
        if key not in DEFAULT_VIEW:
            raise AttributeError(f"The view has no setting '{key}'")
        self.set(**{key: value})

    def set(self, **settings: Any) -> None:
        """Sets several view settings at once."""
        label = settings.get('connection_label')
        if label is not None and label not in CONNECTION_LABELS:
            raise EditError(f"'{label}' is not a label mode ({', '.join(CONNECTION_LABELS)})")
        inf = settings.get('show_influences')
        if inf is not None and not isinstance(inf, bool) and inf not in INFLUENCE_MODES:
            raise EditError(f"'{inf}' is not a way of showing influences ({', '.join(INFLUENCE_MODES)})")
        for key in ('chart_time_scale', 'chart_value_scale'):
            scale = settings.get(key)
            if scale is not None and scale not in CHART_SCALES:
                raise EditError(f"'{scale}' is not a chart scale ({', '.join(CHART_SCALES)})")
        merged = dict(DEFAULT_VIEW)
        merged.update(self._model._raw.get('view') or {})
        merged.update(settings)
        self._model._raw['view'] = merged

    def to_dict(self) -> Dict[str, Any]:
        out = dict(DEFAULT_VIEW)
        out.update(self._model._raw.get('view') or {})
        return out

    def __repr__(self) -> str:
        return f'View({self.to_dict()})'


class IndexList:
    """One index list of the model, as a view onto its dictionary.

    Edits go through the model, which carries a renamed or removed index into
    every per-index value, sub-set, mapping and equation that names it.
    """

    def __init__(self, model: 'Model', raw: Dict[str, Any]) -> None:
        self._model = model
        self._raw = raw

    @property
    def raw(self) -> Dict[str, Any]:
        """The list's own dictionary, live."""
        return self._raw

    @property
    def name(self) -> str:
        return self._raw.get('name', '')

    @property
    def indices(self) -> List[str]:
        """Every index, switched on or not, in order."""
        return [index_name(i) for i in self._raw.get('indices') or []]

    @property
    def enabled_indices(self) -> List[str]:
        """The indices that take part in the run, in order."""
        return [index_name(i) for i in self._raw.get('indices') or []
                if not (isinstance(i, dict) and i.get('enabled') is False)]

    @property
    def is_materials(self) -> bool:
        """Whether this is the built-in material catalogue."""
        return bool(self._raw.get('for_contaminants'))

    @property
    def is_nuclides(self) -> bool:
        """Whether this is the built-in radionuclide list."""
        return bool(self._raw.get('for_nuclides'))

    @property
    def is_scenarios(self) -> bool:
        """Whether this list holds the model's scenarios."""
        return bool(self._raw.get('for_scenarios'))

    @property
    def is_derived(self) -> bool:
        """Whether the list is worked out from the model rather than stored."""
        return bool(self._raw.get('derived'))

    @property
    def subset_of(self) -> Optional[str]:
        """The list this is a sub-set of, or ``None``."""
        return self._raw.get('sub_set_of')

    @property
    def mapping(self) -> Optional[Dict[str, Any]]:
        """``{'to': list, 'pairs': [{'from': own index, 'to': parent index}]}``, or ``None``."""
        return self._raw.get('mapping')

    @property
    def comment(self) -> str:
        """Free text about the list."""
        return self._raw.get('comment', '')

    @comment.setter
    def comment(self, text: Optional[str]) -> None:
        if text:
            self._raw['comment'] = str(text)
        else:
            self._raw.pop('comment', None)

    def add_index(self, name: str) -> None:
        """Adds an index. A radionuclide goes into the catalogue as well, and is
        made stable if ICRP 107 does not know its half-life."""
        self._model.add_index(self.name, name)

    def add_indices(self, names: Iterable[str]) -> None:
        for n in names:
            self.add_index(n)

    def remove_index(self, name: str) -> None:
        """Removes an index, and every per-index value keyed by it."""
        self._model.remove_index(self.name, name)

    def rename_index(self, old: str, new: str) -> None:
        """Renames an index everywhere it is written."""
        self._model.rename_index(self.name, old, new)

    def set_enabled(self, name: str, on: bool) -> None:
        """Takes an index out of the run (``False``) or back in; its values stay."""
        self._model.set_index_enabled(self.name, name, on)

    def move_index(self, name: str, before: Optional[str] = None) -> bool:
        """Puts an index just before ``before``, or last; whether the order changed.
        A radionuclide moves in the material catalogue too, and the other way round."""
        return self._model.move_index(self.name, name, before)

    def map_index(self, parent_index: str, own_index: Optional[str]) -> None:
        """For a mapping: which of this list's indices ``parent_index`` belongs to."""
        self._model.map_index(self.name, parent_index, own_index)

    def rename(self, new_name: str) -> None:
        """Renames the list, and every block dimension and per-index value keyed by it."""
        self._model.rename_index_list(self.name, new_name)

    def delete(self) -> None:
        """Deletes the list; refused while anything is indexed by it."""
        self._model.delete_index_list(self.name)

    def users(self) -> List[str]:
        """The lists defined from this one, and the blocks indexed by it."""
        return self._model.index_list_users(self.name)

    def __repr__(self) -> str:
        shown = self.indices
        more = '...' if len(shown) > 6 else ''
        return f'<IndexList {self.name}: {", ".join(shown[:6])}{more}>'


class Shape:
    """An annotation drawn on a sub-system's canvas: a box, an arrow, a figure,
    a sticky note. Nothing in the model reads it."""

    ALLOWED = ('figure', 'x', 'y', 'w', 'h', 'fill', 'line', 'line_width', 'dash', 'text',
               'text_size', 'text_font', 'text_align', 'text_bold', 'text_italic', 'flip_x', 'flip_y')

    def __init__(self, model: 'Model', raw: Dict[str, Any]) -> None:
        self._model = model
        self._raw = raw

    @property
    def raw(self) -> Dict[str, Any]:
        return self._raw

    @property
    def id(self) -> str:
        return self._raw.get('id', '')

    @property
    def system(self) -> str:
        """The sub-system whose canvas it is drawn on; ``''`` is the top level."""
        return self._raw.get('system') or ''

    def __getattr__(self, key: str) -> Any:
        if key in Shape.ALLOWED:
            return self._raw.get(key)
        raise AttributeError(key)

    def update(self, **patch: Any) -> 'Shape':
        """Changes the shape's properties, checked as the application checks
        them: ``fill`` and ``line`` one of :data:`SHAPE_COLORS` or ``'none'``;
        ``dash``, ``text_font`` and ``text_align`` from their lists."""
        for key, value in patch.items():
            if key not in Shape.ALLOWED:
                raise EditError(f"A shape has no '{key}'")
            if key in ('fill', 'line'):
                v = _js_string(value).strip(JS_WHITESPACE)
                if v != 'none' and v not in SHAPE_COLORS:
                    raise EditError(f"'{value}' is not a shape colour ({', '.join(SHAPE_COLORS)}, none)")
                self._raw[key] = v
                continue
            if key == 'dash' and value not in SHAPE_DASHES:
                raise EditError(f"'{value}' is not a line style")
            if key == 'text_font' and value not in SHAPE_TEXT_FONTS:
                raise EditError(f"'{value}' is not a hand to write in ({', '.join(SHAPE_TEXT_FONTS)})")
            if key == 'text_align' and value not in SHAPE_TEXT_ALIGNS:
                raise EditError(f"'{value}' is not an alignment ({', '.join(SHAPE_TEXT_ALIGNS)})")
            if key in ('text_bold', 'text_italic', 'flip_x', 'flip_y'):
                if value:
                    self._raw[key] = True
                else:
                    self._raw.pop(key, None)
                continue
            if key == 'text':
                text = _js_string(value)
                if text.strip(JS_WHITESPACE):
                    self._raw['text'] = text
                else:
                    self._raw.pop('text', None)
                continue
            self._raw[key] = value
        return self

    def move_to(self, system: str) -> None:
        """Moves the shape onto another sub-system's canvas."""
        if system and system not in self._model.systems:
            raise EditError(f"No sub-system named '{system}'")
        if system:
            self._raw['system'] = system
        else:
            self._raw.pop('system', None)

    def delete(self) -> None:
        self._model.remove_shape(self.id)

    def __repr__(self) -> str:
        return f"<Shape {self.id} {self._raw.get('figure')} on '{self.system}'>"


class Model:
    """A Kompartment model. See the module documentation."""

    # --- making one ---------------------------------------------------------------

    def __init__(self, data: Optional[Mapping[str, Any]] = None, *, normalise: bool = True) -> None:
        """A model from a project dictionary (which is copied), or a new empty
        model.

        ``normalise`` brings it into the shape Kompartment works on, as the
        application does when it opens a file, and refuses what has not the
        form of a model (:class:`kompartment.ModelShapeError`); leave it on
        unless you mean to edit the dictionary exactly as it is.
        """
        if normalise and data is not None:
            check_shape(data)
        raw = copy.deepcopy(dict(data)) if data is not None else _blank('New model')
        self._raw: Dict[str, Any] = migrate_keys(raw) if normalise else raw
        self._index: Optional[Dict[str, Tuple[str, Dict[str, Any]]]] = None
        self._index_fp: Any = None
        self._systems: Optional[List[str]] = None
        self._systems_fp: Any = None
        self._system_lookup: Set[str] = set()
        #: What an import from another tool reported (see :meth:`from_eco`).
        self.import_report: Any = None
        #: What the last export to another tool reported (see :meth:`to_eco`).
        self.export_report: Any = None
        #: The folder the model's data file is named from (its ``data_file``, where lists of values are kept: see
        #: :mod:`kompartment.io.datalinks`): the model file's own folder when it was loaded, else None, the working
        #: directory.
        self.data_dir: Optional[Path] = None
        self._data_cache: Any = None
        if normalise:
            self._normalise()
            self._say_category_times()
            self._sync_derived_units()
            self._renew_stamps()

    @classmethod
    def new(cls, name: str = 'New model', description: str = '') -> 'Model':
        """A new, empty model, as the application's *New* makes one: 0 to 1000
        years on a log grid, the default solver and tolerances, and the two
        material lists, empty."""
        raw = _blank(name)
        raw['description'] = description
        return cls(raw)

    @classmethod
    def load(cls, path: PathLike, *, normalise: bool = True) -> 'Model':
        """Reads a model file: ``.json``, ``.json.gz`` or ``.zip``. Lists of values it keeps in a data file
        (``data_file``) are read from there when they are needed, the file named from the model file's folder."""
        m = cls(read_model_file(path), normalise=normalise)
        m.data_dir = Path(path).absolute().parent
        # An archive that carries the model's data file beside it, as the application saves one: the file is the
        # entry, wherever the archive is.
        from .io import datalinks
        with open(path, 'rb') as f:
            archive = f.read(4) == b'PK\x03\x04'
        if archive and datalinks.links(m._raw):
            import zipfile
            with zipfile.ZipFile(path) as z:
                entry = datalinks.carried_entry(m._raw, z.namelist())
                if entry is not None:
                    m._data().carry(entry, z.read(entry))
        return m

    @classmethod
    def from_json(cls, text: str, *, normalise: bool = True, data_dir: Optional[PathLike] = None) -> 'Model':
        """A model from the text of a project file. ``data_dir`` is the folder its data file is named from,
        where it names one (the working directory by default)."""
        data = json.loads(text)
        if not normalise:
            check_shape(data)
        m = cls(data, normalise=normalise)
        m.data_dir = Path(data_dir).absolute() if data_dir is not None else None
        return m

    @classmethod
    def from_dict(cls, data: Mapping[str, Any], *, normalise: bool = True,
                  data_dir: Optional[PathLike] = None) -> 'Model':
        """A model from a project dictionary, which is copied. ``data_dir`` as for :meth:`from_json`."""
        m = cls(data, normalise=normalise)
        m.data_dir = Path(data_dir).absolute() if data_dir is not None else None
        return m

    @classmethod
    def from_eco(cls, source: Any, *, file_name: Optional[str] = None, version: Optional[str] = None) -> 'Model':
        """A model imported from an Ecolego project (``.eco``), assessment
        (``.eas``) or bare ``model.xml``, as the application's *Import* reads
        it: ``source`` is a path or the file's bytes.

        What the import left out, renamed or switched off is in
        ``model.import_report`` (``skipped``, ``renamed``, ``disabled``,
        ``warnings``, ``counts``); read it before trusting the numbers.
        Raises :class:`kompartment.importers.eco.EcoImportError` for a file
        that cannot be read.
        """
        from .importers.eco import import_eco_file
        project, report = import_eco_file(source, file_name=file_name, version=version)
        m = cls(project)
        m.import_report = report
        return m

    def copy(self) -> 'Model':
        """An independent copy."""
        m = Model(self._raw, normalise=False)
        m.data_dir = self.data_dir
        return m

    # --- lists of values kept in a data file ----------------------------------------------

    def _data(self) -> Any:
        from .io.datalinks import Cache
        if self._data_cache is None:
            self._data_cache = Cache()
        return self._data_cache

    def _resolved_raw(self) -> Dict[str, Any]:
        """The project dictionary with the lists kept in the data file read into it: the dictionary itself when
        there are none, else a copy."""
        from .io import datalinks
        if not datalinks.links(self._raw):
            return self._raw
        out = copy.deepcopy(self._raw)
        datalinks.resolve(out, self.data_dir, cache=self._data())
        return out

    def data_links(self) -> List[Tuple[str, Dict[str, Any]]]:
        """The lists of values the model keeps in its data file: ``(where, link)`` for each, ``where`` naming the
        list (``'Kd_cement [Cs-135, DSI]'``) and ``link`` saying where it is (``{'h5': path, 'row': 3}``). See
        :mod:`kompartment.io.datalinks`."""
        from .io import datalinks
        return [(where, dict(spec['values'])) for spec, where in datalinks.links(self._raw)]

    def inline_data(self) -> int:
        """Reads every list of values kept in the model's data file into the model itself and lets go of the file
        (``data_file``): saved afterwards, the model holds its lists as numbers again. Returns how many lists were
        read."""
        from .io import datalinks
        n = datalinks.resolve(self._raw, self.data_dir, cache=self._data())
        self._raw.pop(datalinks.DATA_FILE, None)
        return n

    # --- writing it ---------------------------------------------------------------------

    @property
    def raw(self) -> Dict[str, Any]:
        """The project dictionary itself, live. Editing it directly bypasses
        every check: a block renamed or moved this way leaves its references
        behind."""
        return self._raw

    def to_dict(self) -> Dict[str, Any]:
        """The project dictionary, settled (see :meth:`settle`), as a deep copy."""
        self.settle()
        return copy.deepcopy(self._raw)

    def to_json(self, indent: int = 2) -> str:
        """The project file's text, settled and formatted as the application
        writes it: a model saved by the application round-trips byte for byte."""
        self.settle()
        return dumps(self._raw, indent)

    def save(self, path: PathLike, indent: int = 2, *, data: Union[None, bool, PathLike] = None,
             compress: Union[None, bool, int] = None) -> Path:
        """Writes the model: ``.json``, ``.json.gz`` or ``.zip`` by the ending --
        or ``.eco``, an Ecolego 6 project, as :meth:`to_eco` makes it; what that
        left out is then in ``model.export_report``.

        A model file is stamped as the application's *Save* stamps one:
        ``saved`` is now, and ``created`` too if the model has none (see
        :attr:`created`). An ``.eco`` is an export, and is not.

        ``data`` keeps the model's lists of values in an HDF5 file beside it
        rather than in the model file (see :mod:`kompartment.io.datalinks`):
        the path to write it at, or True for the model file's name with
        ``.h5``. Every list of numbers goes there, the model file naming the
        file and, for each list, where in it its values are. The model in
        memory is not changed. Without ``data``, lists the model already keeps
        in a data file stay there, the file named from where the model is now
        saved.

        ``compress`` (with ``data``) shuffles and deflates the data file's
        larger datasets, which every engine reads: True for deflate level 4,
        or a level from 1 to 9. Samples of doubles come to some 60 % of their
        size; without it the file is the application's, byte for byte."""
        if str(path).lower().endswith('.eco'):
            p = Path(path)
            p.write_bytes(self.to_eco().bytes)
            return p
        from .io import datalinks
        self.settle()
        at = _stamp()
        if _read_stamp(self._raw.get('created')) is None:
            self._raw['created'] = at
        self._raw['saved'] = at
        _header_first(self._raw)
        out = self._raw
        if data is not None and data is not False:
            target = _data_path_beside(path) if data is True else Path(data)
            out = copy.deepcopy(self._raw)
            datalinks.resolve(out, self.data_dir, cache=self._data())
            level = 4 if compress is True else (compress or None)
            blob = datalinks.write(out, path, target, compress=level)
            if blob:
                target.write_bytes(blob)
        elif isinstance(self._raw.get(datalinks.DATA_FILE), Mapping):
            # The same file, named from the folder the model is going to.
            out = dict(self._raw)
            datalinks.moved(out, self.data_dir, path)
        return write_model_file(path, out, indent)

    def to_eco(self, *, modified: Any = None) -> Any:
        """The model as an Ecolego 6 project (``.eco``), as the application's
        *Save* writes one: ``(bytes, xml, report)``, the archive, its
        ``model.xml`` and what the export did.

        The report says what an Ecolego project has no place for and was left
        out (``skipped``), what was written as an equivalent Ecolego construct
        (``rewritten``), what was renamed and what else is worth knowing; it is
        also kept as ``model.export_report``. The same model gives the same
        bytes as the application's export. ``modified`` (a datetime) is written
        as the project's modification date and on the archive's entries. See
        :mod:`kompartment.io.ecoexport`.

        Lists of values kept in the model's data file are written into the
        project, which has no other place for them.
        """
        from .io import datalinks
        from .io.ecoexport import export_eco
        source = self
        if datalinks.links(self._raw):
            source = self.copy()
            source.inline_data()
        out = export_eco(source, modified=modified)
        self.export_report = out.report
        return out

    def __repr__(self) -> str:
        counts = ', '.join(f'{len(self._raw.get(c) or [])} {c}' for c in COLLECTIONS if self._raw.get(c))
        return f"<Model {self.name!r}: {counts or 'empty'}>"

    # --- the shape Kompartment works on (materialiseShorthand) ------------------------------

    def _normalise(self) -> None:
        raw = self._raw
        if raw.get('nuclides') and isinstance(raw['nuclides'], list) and not any(
                isinstance(l, dict) and (l.get('for_contaminants') or l.get('for_nuclides'))
                for l in raw.get('index_lists') or []):
            indices = [{'name': n, 'enabled': True} for n in raw['nuclides']]
            raw['index_lists'] = [
                {'name': MATERIAL_LIST, 'for_contaminants': True, 'indices': [dict(i) for i in indices]},
                {'name': NUCLIDE_LIST, 'for_nuclides': True, 'sub_set_of': MATERIAL_LIST, 'indices': indices},
                *(raw.get('index_lists') or []),
            ]
        # An index written as its name alone, or without saying whether it is on, as every other one is: what adds,
        # copies or compares lists reads the name of each, and reading a list is not to write in the model. A list
        # that says nothing of its indices has none, as a run reads it.
        for lst in raw.get('index_lists') or []:
            if not isinstance(lst, dict):
                continue
            if isinstance(lst.get('indices'), list):
                lst['indices'] = [{'name': i, 'enabled': True} if isinstance(i, str)
                                  else {**i, 'enabled': True} if isinstance(i, dict) and 'enabled' not in i else i
                                  for i in lst['indices']]
            elif lst.get('indices') is None:
                lst['indices'] = []
        self._materialise_legacy_entries()
        self._drop_donor_copies()
        for table in raw.get('lookups') or []:
            entries = table.get('entries') if isinstance(table, dict) else None
            for holder in [table, *(entries if isinstance(entries, list) else [])]:
                if isinstance(holder, dict) and holder.get('points'):
                    holder['points'] = point_pairs(holder['points'])
        for operation in raw.get('block_reductions') or []:
            entries = operation.get('entries') if isinstance(operation, dict) else None
            for holder in [operation, *(entries if isinstance(entries, list) else [])]:
                if isinstance(holder, dict) and isinstance(holder.get('targets'), str):
                    holder['targets'] = joined_targets(holder['targets'])
        self._spell_out_distributions()
        self._settle_run_settings()
        self._ensure_material_lists()
        self._qualify_endpoints()
        self._make_dimensions_explicit()

    def _spell_out_distributions(self) -> None:
        """A distribution written as text, ``unif(min=1,max=3)``, as the dictionary every part of the package reads,
        and the numbers in one as numbers. Text that is none stays as it is, the text of a number as well."""
        def holders(collection: str) -> Iterator[Dict[str, Any]]:
            for block in self._raw.get(collection) or []:
                entries = block.get('entries') if isinstance(block, dict) else None
                for holder in [block, *(entries if isinstance(entries, list) else [])]:
                    if isinstance(holder, dict):
                        yield holder

        for holder in holders('parameters'):
            if holder.get('pdf'):
                holder['pdf'] = opened_spec(holder['pdf'])
        for holder in holders('lookups'):
            points = holder.get('points')
            for p in points if isinstance(points, list) else []:
                if isinstance(p, list) and len(p) > 2 and p[2]:
                    p[2] = opened_spec(p[2])

    def _say_category_times(self) -> None:
        """A category of an older file, which reads its series at one of the output times by its number, given the
        time itself: the number is another time as soon as the output times are changed (``sayTimes``)."""
        sim = self._raw.get('simulation')
        if isinstance(sim, dict) and sim.get('categories'):
            from .engine.project import Project
            from .stats.categories import say_times
            say_times(self._raw, lambda: Project(copy.deepcopy(self._raw)).time_grid())

    def _settle_run_settings(self) -> None:
        """What a run takes for a setting of its own that the file leaves out, written down."""
        if self._raw.get('simulation') is None:
            self._raw['simulation'] = {}
        sim = self._raw['simulation']
        if isinstance(sim, dict):
            for key in _RUN_SETTINGS:
                if key not in sim:
                    sim[key] = SIM_DEFAULTS[key]

    def _materialise_legacy_entries(self) -> None:
        for collection in COLLECTIONS:
            key = ENTRY_KEY.get(SINGULAR[collection])
            if key is None:
                continue
            for b in self._raw.get(collection) or []:
                if not isinstance(b, dict) or 'default' not in b:
                    continue
                if key not in b:
                    b[key] = b['default']
                del b['default']
        material = self.material_dimension()
        if not material:
            return

        def add(block: Dict[str, Any], index: Dict[str, str], key: str, value: Any) -> None:
            if not isinstance(block.get('entries'), list):
                block['entries'] = []
            for e in block['entries']:
                if (e.get('index') or {}) == index:
                    if key not in e:
                        e[key] = value
                    return
            block['entries'].append({'index': index, key: value})

        for p in self._raw.get('parameters') or []:
            vmap = p.get('values_by_nuclide') if isinstance(p, dict) else None
            if not isinstance(vmap, dict):
                continue
            if material not in self._effective_dims(p):
                continue
            for nuc, v in vmap.items():
                add(p, {material: nuc}, 'value', 0 if v is None else _js_number(v))
            del p['values_by_nuclide']
        for c in self._raw.get('compartments') or []:
            imap = c.get('initial') if isinstance(c, dict) else None
            if not isinstance(imap, dict):
                continue
            if material not in self._effective_dims(c):
                continue
            for nuc, v in imap.items():
                add(c, {material: nuc}, 'initial', _js_string(v))
            c['initial'] = '0'

    def _drop_donor_copies(self) -> None:
        """An entry's copy of its transfer's ``multiply_by_donor`` that agrees
        with it, which older imports kept on every row: it is one setting of the
        whole transfer, and a copy would disagree the moment the transfer's own
        was changed. One that disagrees stays, for the Project to name
        (``dropDonorCopies``)."""
        for t in self._raw.get('transfers') or []:
            if not isinstance(t, dict) or not isinstance(t.get('entries'), list):
                continue
            own = t.get('multiply_by_donor') is not False
            dropped = False
            for e in t['entries']:
                if isinstance(e, dict) and 'multiply_by_donor' in e and (e['multiply_by_donor'] is not False) == own:
                    del e['multiply_by_donor']
                    dropped = True
            if dropped:
                t['entries'] = [e for e in t['entries'] if not isinstance(e, dict) or any(k != 'index' for k in e)]

    def _ensure_material_lists(self) -> None:
        split = split_material_roles(self._raw)
        if split is not self._raw and isinstance(split.get('index_lists'), list):
            self._raw['index_lists'] = split['index_lists']
        materials = self._material_list_raw()
        nuclides = next((l for l in self._stored_lists() if l.get('for_nuclides')), None)
        if materials is not None and nuclides is not None:
            return
        self._make_dimensions_explicit()
        if not isinstance(self._raw.get('index_lists'), list):
            self._raw['index_lists'] = []
        lists = self._raw['index_lists']
        if materials is None:
            materials = {
                'name': self._unique_list_name(MATERIAL_LIST),
                'for_contaminants': True,
                'comment': 'Every material the model knows.',
                'indices': [{'name': i, 'enabled': True} if isinstance(i, str) else dict(i)
                            for i in (nuclides or {}).get('indices') or []],
            }
            lists.insert(0, materials)
        if nuclides is None:
            nuclides = {
                'name': self._unique_list_name(NUCLIDE_LIST),
                'for_nuclides': True,
                'sub_set_of': materials['name'],
                'comment': 'The materials that have a half-life.',
                'indices': [],
            }
            at = next(k for k, l in enumerate(lists) if l is materials)
            lists.insert(at + 1, nuclides)
        self._sync_nuclides()

    def _unique_list_name(self, base: str) -> str:
        if not self._list_any(base):
            return base
        for i in range(1, 1000):
            if not self._list_any(f'{base}{i}'):
                return f'{base}{i}'
        raise EditError(f"Could not find a free name based on '{base}'")

    def _qualify_endpoints(self) -> None:
        ends = {qualified_name(c) for c in self._raw.get('compartments') or [] if isinstance(c, dict)}
        known = ends.__contains__
        for conn in (self._raw.get('transfers') or []) + (self._raw.get('inflows') or []):
            if not isinstance(conn, dict):
                continue
            for end in ('from', 'to'):
                ref = conn.get(end)
                if isinstance(ref, str) and not known(ref):
                    conn[end] = resolve_reference(ref, system_of(conn), known) or ref

    def _make_dimensions_explicit(self) -> None:
        for collection in COLLECTIONS:
            for b in self._raw.get(collection) or []:
                if not isinstance(b, dict):
                    continue
                # A function has none to write down, and one that a file gives it would count it among the
                # blocks that use the list.
                if collection == 'functions':
                    b.pop('index_lists', None)
                else:
                    b['index_lists'] = self._effective_dims(b)
                b.pop('per_nuclide', None)

    def _sync_nuclides(self) -> None:
        lst = self._nuclide_list_raw()
        if lst is None:
            self._raw.pop('nuclides', None)
            return
        self._raw['nuclides'] = [index_name(i) for i in lst.get('indices') or []
                                 if not (isinstance(i, dict) and i.get('enabled') is False)]

    # --- what follows from the model (syncDerivedUnits, pruneLayout) --------------------------

    def settle(self) -> List[str]:
        """Brings what follows from the model up to date, as the application
        does after every edit: every flux's dimensions from its two ends (and
        every transport's from what it is connected to), a blank compartment
        unit on a material dimension from the materials, every transfer's and
        inflow's unit from its donor and the time unit, and the diagram
        entries of blocks that no longer exist dropped. What a flux states of
        its own stays: a sub-set of what its ends share, a value per scenario,
        and a list it is added up over (``sum_extra_indices``).

        Runs by itself whenever the model is written out or checked. Returns
        the names of the blocks it changed.
        """
        self._prune_layout()
        return self._sync_derived_units()

    def _prune_layout(self) -> None:
        layout = self._raw.get('layout')
        if not layout or not isinstance(layout, dict):
            return
        names = set(self.systems) | set(self._idx())
        for k in list(layout):
            edge = _parse_edge_key(k)
            owner = edge[0] if edge else k
            canvas_gone = edge is not None and edge[1] not in (None, '') and edge[1] not in names
            if owner not in names or canvas_gone:
                del layout[k]

    def _sync_derived_units(self) -> List[str]:
        changed = self._sync_transfer_dimensions()
        changed += self._sync_inventory_units()
        changed += self._sync_flux_units()
        return changed

    def _sync_transfer_dimensions(self) -> List[str]:
        lists = self._lists()
        kin = ListKin(lists)
        changed = self._sync_transport_inheritance(lists)
        for collection in ('transfers', 'inflows'):
            for b in self._raw.get(collection) or []:
                if not isinstance(b, dict):
                    continue
                shared = self._transfer_dims(b, lists)
                if shared is None or not isinstance(b.get('index_lists'), list):
                    continue
                if self._settle_connection(b, shared['dims'], kin, stated=True):
                    changed.append(b.get('name'))
        return changed

    def _material_dimension_names(self) -> List[str]:
        lists = self._lists()
        root = next((l.get('name') for l in lists if l.get('for_contaminants')), None)
        if not root:
            name = self.material_dimension()
            return [name] if name else []
        return [l['name'] for l in lists if is_decay_dim(lists, l.get('name'), root) and l.get('indices')]

    def _sync_inventory_units(self) -> List[str]:
        names = self._material_dimension_names()
        if not names:
            return []
        want = {n: self._dimension_unit(n) for n in names}
        filled = []
        for c in self._raw.get('compartments') or []:
            if not isinstance(c, dict):
                continue
            on = next((d for d in self._effective_dims(c) if d in want), None)
            if on is None or _js_string(c.get('unit')).strip(JS_WHITESPACE):
                continue
            u = want[on]
            if not u:
                continue
            c['unit'] = u
            filled.append(c.get('name'))
        return filled

    def _material_unit(self, name: str) -> str:
        lists = self._stored_lists()
        catalogue = next((l for l in lists if l.get('for_contaminants')), None)
        own = next((i for i in (catalogue or {}).get('indices') or []
                    if isinstance(i, dict) and i.get('name') == name), None)
        stated = _js_string((own or {}).get('unit')).strip(JS_WHITESPACE)
        if stated:
            return stated
        nuclides = next((l for l in lists if l.get('for_nuclides')), None) or catalogue
        if nuclides is not None:
            is_nuclide = any(index_name(i) == name for i in nuclides.get('indices') or [])
        else:
            is_nuclide = name in (self._raw.get('nuclides') or [])
        return self.decay_unit if is_nuclide else ''

    def _dimension_unit(self, list_name: str) -> str:
        lists = self._stored_lists()
        lst = find_list(lists, list_name)
        if lst is None:
            return '' if any(l.get('for_contaminants') or l.get('for_nuclides') for l in lists) \
                else self.decay_unit
        one = None
        for i in lst.get('indices') or []:
            if isinstance(i, dict) and i.get('enabled') is False:
                continue
            u = self._material_unit(index_name(i))
            if not u:
                return ''
            if one is None:
                one = u
            elif one != u:
                return ''
        return one or ''

    def _time_unit(self) -> str:
        sim = self._raw.get('simulation') or {}
        return _js_string(sim['time_unit']) if sim.get('time_unit') is not None else 'year'

    def _unit_of_compartment(self, name: Optional[str]) -> str:
        if name is None:
            return ''
        cs = [c for c in self._raw.get('compartments') or [] if isinstance(c, dict)]
        c = next((x for x in cs if qualified_name(x) == name), None) \
            or next((x for x in cs if x.get('name') == name), None)
        return _js_string(c.get('unit')).strip(JS_WHITESPACE) if c else ''

    def _transfer_unit(self, raw: Dict[str, Any]) -> str:
        t = self._time_unit()
        if raw.get('multiply_by_donor') is not False:
            return f'1/{t}'
        # What leaves a far-field path or a set of waste packages is that block's own value, an inventory per unit time
        # already: in its unit as it stands, or in the one a run gives it where it states none.
        releases = [f for key in ('farfields', 'waste_packages') for f in self._raw.get(key) or [] if isinstance(f, dict)]
        release = next((f for f in releases if qualified_name(f) == raw.get('from')), None) \
            or next((f for f in releases if f.get('name') == raw.get('from')), None)
        if release is not None:
            stated = release.get('unit')
            return f'{self.decay_unit}/{t}' if stated is None else _js_string(stated).strip(JS_WHITESPACE)
        u = self._unit_of_compartment(raw.get('from') if raw.get('from') is not None else raw.get('to'))
        return _per(u, t) if u else ''

    def _inflow_unit(self, raw: Dict[str, Any]) -> str:
        u = self._unit_of_compartment(raw.get('to'))
        return _per(u, self._time_unit()) if u else ''

    def derived_unit(self, block: Union[str, Block]) -> str:
        """The unit a transfer or an inflow carries, worked out from the model:
        ``1/<time>`` for a rate coefficient, the donor's unit per time for an
        absolute flux, the receiver's per time for an inflow; ``''`` when it
        cannot be known."""
        b = self.block(block) if isinstance(block, str) else block
        if b.kind == 'inflow':
            return self._inflow_unit(b.raw)
        if b.kind == 'transfer':
            return self._transfer_unit(b.raw)
        raise EditError(f"A {b.kind.replace('_', ' ')}'s unit is its own, not worked out")

    def _sync_flux_units(self) -> List[str]:
        changed = []
        for collection, unit_of in (('transfers', self._transfer_unit), ('inflows', self._inflow_unit)):
            for b in self._raw.get(collection) or []:
                if not isinstance(b, dict):
                    continue
                want = unit_of(b)
                if _js_string(b.get('unit')) == want:
                    continue
                if want:
                    b['unit'] = want
                else:
                    b.pop('unit', None)
                changed.append(b.get('name'))
        return changed

    # --- blocks by name -------------------------------------------------------------------

    def _fingerprint(self) -> Tuple[Any, ...]:
        r = self._raw
        return tuple((id(r.get(c)), len(r.get(c) or ())) for c in COLLECTIONS)

    def _rebuild_index(self) -> None:
        index: Dict[str, Tuple[str, Dict[str, Any]]] = {}
        for collection in COLLECTIONS:
            for b in self._raw.get(collection) or []:
                if isinstance(b, dict):
                    index.setdefault(qualified_name(b), (collection, b))
        self._index = index
        self._index_fp = self._fingerprint()

    def _idx(self) -> Dict[str, Tuple[str, Dict[str, Any]]]:
        if self._index is None or self._index_fp != self._fingerprint():
            self._rebuild_index()
        assert self._index is not None
        return self._index

    def _invalidate(self) -> None:
        """Forgets what is cached about the model's names and sub-systems."""
        self._index = None
        self._systems = None

    def _register(self, collection: str, raw: Dict[str, Any]) -> None:
        """Adds a block that has just been appended to the name index."""
        if self._index is not None:
            self._index.setdefault(qualified_name(raw), (collection, raw))
            self._index_fp = self._fingerprint()

    def _find(self, name: Optional[str]) -> Optional[Tuple[str, Dict[str, Any]]]:
        if not isinstance(name, str):
            return None
        hit = self._idx().get(name)
        if hit is not None and qualified_name(hit[1]) != name:
            self._rebuild_index()
            hit = self._idx().get(name)
        return hit

    def _names(self) -> Set[str]:
        return set(self._idx())

    def _known(self) -> Callable[[str], bool]:
        """Whether a block of a qualified name exists, as the model stands."""
        return self._idx().__contains__

    def _kind_of(self, name: Optional[str]) -> Optional[str]:
        hit = self._find(name)
        return SINGULAR[hit[0]] if hit else None

    def get(self, name: str) -> Optional[Block]:
        """The block of that qualified name, or ``None``."""
        hit = self._find(name)
        return _view_of(self, hit[0], hit[1]) if hit else None

    def block(self, name: str) -> Block:
        """The block of that qualified name; :class:`EditError` if there is none."""
        b = self.get(name)
        if b is None:
            raise EditError(f"No block named '{name}'")
        return b

    def __getitem__(self, name: str) -> Block:
        return self.block(name)

    def __contains__(self, name: object) -> bool:
        return isinstance(name, str) and self._find(name) is not None

    def blocks(self, kind: Optional[str] = None, system: Optional[str] = None,
               deep: bool = True) -> List[Block]:
        """Every block, or those of one ``kind`` (``'compartment'``,
        ``'transfer'``, ...), or those in one sub-system (``deep``: and in the
        sub-systems inside it)."""
        if kind is not None and kind not in KINDS:
            raise EditError(f"'{kind}' is not a kind of block ({', '.join(KINDS)})")
        out = []
        for collection in COLLECTIONS:
            if kind is not None and SINGULAR[collection] != kind:
                continue
            for b in self._raw.get(collection) or []:
                if not isinstance(b, dict):
                    continue
                if system is not None:
                    home = system_of(b)
                    if not (is_within(home, system) if deep else home == system):
                        continue
                out.append(_view_of(self, collection, b))
        return out

    def __iter__(self) -> Iterator[Block]:
        return iter(self.blocks())

    def names(self, kind: Optional[str] = None) -> List[str]:
        """The qualified names of every block, or of one kind."""
        return [b.qualified_name for b in self.blocks(kind)]

    def _collection_views(self, collection: str) -> List[Any]:
        return [_view_of(self, collection, b) for b in self._raw.get(collection) or [] if isinstance(b, dict)]

    @property
    def compartments(self) -> List[Compartment]:
        """Every compartment."""
        return self._collection_views('compartments')

    @property
    def transfers(self) -> List[Transfer]:
        """Every transfer."""
        return self._collection_views('transfers')

    @property
    def inflows(self) -> List[Inflow]:
        """Every inflow (source term)."""
        return self._collection_views('inflows')

    @property
    def parameters(self) -> List[Parameter]:
        """Every parameter."""
        return self._collection_views('parameters')

    @property
    def expressions(self) -> List[Expression]:
        """Every expression."""
        return self._collection_views('expressions')

    @property
    def lookups(self) -> List[Lookup]:
        """Every lookup table."""
        return self._collection_views('lookups')

    @property
    def index_reductions(self) -> List[IndexReduction]:
        """Every index reduction."""
        return self._collection_views('index_reductions')

    @property
    def block_reductions(self) -> List[BlockReduction]:
        """Every block reduction (aggregate)."""
        return self._collection_views('block_reductions')

    @property
    def functions(self) -> List[Function]:
        """Every function."""
        return self._collection_views('functions')

    @property
    def min_maxes(self) -> List[MinMax]:
        """Every min/max."""
        return self._collection_views('min_maxes')

    @property
    def running_means(self) -> List[RunningMean]:
        """Every running mean."""
        return self._collection_views('running_means')

    @property
    def snapshots(self) -> List[Snapshot]:
        """Every snapshot."""
        return self._collection_views('snapshots')

    @property
    def delays(self) -> List[Delay]:
        """Every delay."""
        return self._collection_views('delays')

    @property
    def triggers(self) -> List[Trigger]:
        """Every trigger."""
        return self._collection_views('triggers')

    @property
    def farfields(self) -> List[Farfield]:
        """Every far-field path."""
        return self._collection_views('farfields')

    @property
    def waste_packages(self) -> List[WastePackage]:
        """Every set of waste packages."""
        return self._collection_views('waste_packages')

    @property
    def events(self) -> List[Event]:
        """Every disruptive event."""
        return self._collection_views('events')

    # --- the model's own name, description and settings ---------------------------------

    @property
    def name(self) -> str:
        """The model's name: shown in the header and used for the file name."""
        return str(self._raw.get('name') or '').strip(JS_WHITESPACE) or 'Untitled model'

    @name.setter
    def name(self, value: str) -> None:
        self._raw['name'] = str(value or '').strip(JS_WHITESPACE)

    @property
    def description(self) -> str:
        """Free text: what the model is and where it came from."""
        return str(self._raw.get('description') or '')

    @description.setter
    def description(self, value: str) -> None:
        self._raw['description'] = str(value or '')

    @property
    def author(self) -> str:
        """Who wrote the model, or ``''``. An Ecolego project's author comes in
        as this, and goes out as it."""
        return str(self._raw.get('author') or '').strip(JS_WHITESPACE)

    @author.setter
    def author(self, value: str) -> None:
        text = str(value or '').strip(JS_WHITESPACE)
        if text:
            self._raw['author'] = text
        else:
            self._raw.pop('author', None)
        _header_first(self._raw)

    @property
    def created(self) -> Optional[_dt.datetime]:
        """When the model was made (UTC), or None: :meth:`new` dates it, and a
        model made before the field existed is dated by its first save."""
        return _read_stamp(self._raw.get('created'))

    @property
    def saved(self) -> Optional[_dt.datetime]:
        """When the model was last saved (UTC), by this package or by the
        application, or None."""
        return _read_stamp(self._raw.get('saved'))

    @property
    def simulation(self) -> Simulation:
        """The simulation settings."""
        if not isinstance(self._raw.get('simulation'), dict):
            self._raw['simulation'] = {}
        return Simulation(self._raw['simulation'])

    @property
    def view(self) -> View:
        """What the diagram shows."""
        return View(self)

    @property
    def layout(self) -> Dict[str, Any]:
        """Diagram geometry, keyed by qualified name (blocks and sub-systems),
        live. Presentation only: nothing in a run reads it."""
        if not isinstance(self._raw.get('layout'), dict):
            self._raw['layout'] = {}
        return self._raw['layout']

    # --- index lists ----------------------------------------------------------------------

    def _stored_lists(self) -> List[Dict[str, Any]]:
        return [l for l in self._raw.get('index_lists') or [] if isinstance(l, dict)]

    def _stored_list(self, name: Optional[str]) -> Optional[Dict[str, Any]]:
        return find_list(self._stored_lists(), name)

    def _lists(self) -> List[Dict[str, Any]]:
        """Every list, the derived ones (Elements, Compartments, Transfers) included."""
        out = derive_elements(self._stored_lists())
        for name, collection, what in ((COMPARTMENT_LIST, 'compartments', 'compartment'),
                                       (TRANSFER_LIST, 'transfers', 'transfer')):
            if any(l.get('name') == name for l in out):
                continue
            if not any(isinstance(b, dict) and not b.get('hidden') and isinstance(b.get('name'), str)
                       and b.get('name') for b in self._raw.get(collection) or []):
                continue
            out.append(_BlockList(self._raw, name, collection, what))
        return out

    def _list_any(self, name: Optional[str]) -> Optional[Dict[str, Any]]:
        return find_list(self._lists(), name)

    @property
    def index_lists(self) -> List[IndexList]:
        """The index lists the model stores (the derived ones are not stored)."""
        return [IndexList(self, l) for l in self._stored_lists()]

    def all_index_lists(self) -> List[IndexList]:
        """Every index list, including the derived ``Elements``,
        ``Compartments`` and ``Transfers``."""
        return [IndexList(self, l) for l in self._lists()]

    def index_list(self, name: str) -> IndexList:
        """The index list of that name (derived ones included)."""
        lst = self._list_any(name)
        if lst is None:
            raise EditError(f"No index list named '{name}'")
        return IndexList(self, lst)

    def _material_list_raw(self) -> Optional[Dict[str, Any]]:
        return next((l for l in self._stored_lists() if l.get('for_contaminants')), None)

    def _nuclide_list_raw(self) -> Optional[Dict[str, Any]]:
        lists = self._stored_lists()
        return (next((l for l in lists if l.get('for_nuclides')), None)
                or next((l for l in lists if l.get('for_contaminants')), None))

    def material_dimension(self) -> Optional[str]:
        """What a new block is indexed by when nothing says otherwise: the
        radionuclides, or the catalogue when there are none, or nothing when
        the model has no materials at all."""
        nuc = next((l for l in self._stored_lists() if l.get('for_nuclides')), None)
        explicit = nuc if nuc is not None and nuc.get('indices') else self._material_list_raw()
        if explicit is not None:
            return explicit.get('name') if explicit.get('indices') else None
        if self._raw.get('nuclides') and isinstance(self._raw['nuclides'], list):
            return NUCLIDE_LIST
        return None

    def _editable(self, name: str) -> Dict[str, Any]:
        lst = self._list_any(name)
        if lst is not None and lst.get('derived'):
            follows = ("the model's compartments" if lst.get('auto') == 'compartments'
                       else "the model's transfers" if lst.get('auto') == 'transfers' else 'the nuclide list')
            raise EditError(f"'{name}' follows {follows}, so it cannot be edited on its own. "
                            f"Change {'the model' if lst.get('auto') else 'the nuclides'} and it changes with it.")
        if lst is None:
            raise EditError(f"No index list named '{name}'")
        lst['indices'] = normalise_indices(lst.get('indices') or [])
        return lst

    def add_index_list(self, name: str, indices: Sequence[str] = (), *,
                       subset_of: Optional[str] = None, mapping_to: Optional[str] = None,
                       pairs: Optional[Mapping[str, str]] = None, comment: Optional[str] = None,
                       scenarios: bool = False) -> IndexList:
        """Adds an index list.

        ``subset_of`` makes it a sub-set of another list, whose indices it has
        to be taken from; ``mapping_to`` a grouping of one, with ``pairs``
        saying which of this list's indices each of the other's belongs to
        (``{parent_index: own_index}``). ``scenarios`` makes it the model's
        scenario list, its first index the live scenario.

        Every block's current dimensions are written down first, as the
        application does, so adding a list changes what nothing is indexed by.
        """
        self._make_dimensions_explicit()
        if not NAME_RE.fullmatch(str(name)):
            raise EditError(f"'{name}' is not a valid index list name (letters, digits and "
                            'underscore; must not start with a digit)')
        if name in RESERVED:
            raise EditError(f"'{name}' is a reserved name.")
        if self._list_any(name):
            raise EditError(f"An index list named '{name}' already exists")
        if subset_of and mapping_to:
            raise EditError('A list is a sub-set of one list or a mapping onto one, not both')
        seen: Set[str] = set()
        for i in indices:
            self._check_index_name(i, name)
            if i in seen:
                raise EditError(f"'{i}' appears twice in index list '{name}'")
            seen.add(i)
        if subset_of:
            parent = self._list_any(subset_of)
            if parent is None:
                raise EditError(f"No index list named '{subset_of}'")
            have = {index_name(i) for i in parent.get('indices') or []}
            missing = [i for i in indices if i not in have]
            if missing:
                raise EditError(f"{', '.join(missing)} {'is' if len(missing) == 1 else 'are'} not in "
                                f"'{subset_of}', so a sub-set of it cannot hold them")
        lst: Dict[str, Any] = {'name': name, 'indices': [{'name': i, 'enabled': True} for i in indices]}
        if comment:
            lst['comment'] = comment
        if not isinstance(self._raw.get('index_lists'), list):
            self._raw['index_lists'] = []
        self._raw['index_lists'].append(lst)
        try:
            if subset_of:
                self.set_list_role(name, 'sub_set', subset_of)
            elif mapping_to:
                self.set_list_role(name, 'mapping', mapping_to)
                for parent_index, own in (pairs or {}).items():
                    self.map_index(name, parent_index, own)
            if scenarios:
                self.set_scenario_list(name, True)
        except EditError:
            self._raw['index_lists'] = [l for l in self._raw['index_lists'] if l is not lst]
            raise
        return IndexList(self, lst)

    @staticmethod
    def _check_index_name(name: Any, list_name: str) -> None:
        text = str(name if name is not None else '')
        if not text.strip(JS_WHITESPACE):
            raise EditError(f"An index of '{list_name}' has no name")
        if any(c in text for c in '\r\n  <>'):
            raise EditError(f"'{text}' is not a usable index name: an index may not contain a line "
                            'break or angle brackets')

    def set_list_role(self, name: str, role: str, target: Optional[str] = None) -> None:
        """Defines a list against another: ``role`` ``'plain'``, ``'sub_set'``
        (of ``target``) or ``'mapping'`` (onto ``target``)."""
        lst = self._editable(name)
        if lst.get('for_contaminants') or lst.get('for_nuclides') or lst.get('derived'):
            raise EditError(f"'{name}' is built in, so it cannot be defined from another list")
        if role == 'plain':
            self._refuse_widened(lst)
            lst.pop('sub_set_of', None)
            lst.pop('mapping', None)
            return
        parent = self._list_any(target) if target else None
        if parent is None:
            raise EditError(f"No index list named '{target}'")
        if parent.get('name') == name:
            raise EditError('A list cannot be defined from itself')
        if parent.get('sub_set_of') or parent.get('mapping'):
            raise EditError(f"'{parent['name']}' is itself defined from another list. A sub-set or a "
                            'mapping has to be taken from a root list.')
        by = next((l['name'] for l in self._lists() if l.get('sub_set_of') == name
                   or (l.get('mapping') or {}).get('to') == name), None)
        if by is not None:
            raise EditError(f"'{by}' is defined from '{name}', so '{name}' cannot itself be defined from another list.")
        if role == 'sub_set':
            if lst.get('sub_set_of') != parent['name']:
                self._refuse_widened(lst)
            lst.pop('mapping', None)
            lst['sub_set_of'] = parent['name']
            # A sub-set holds only the names its parent has: the others go, and with them
            # what a block has a value for there.
            have = {index_name(i) for i in parent.get('indices') or []}
            lst['indices'] = [i for i in lst['indices'] if i['name'] in have]
            for b in self._all_raw():
                if isinstance(b.get('entries'), list):
                    b['entries'] = [e for e in b['entries'] if (e.get('index') or {}).get(name) is None
                                    or e['index'][name] in have]
            return
        if role == 'mapping':
            self._refuse_widened(lst)
            lst.pop('sub_set_of', None)
            m = lst.get('mapping')
            keep = (m.get('pairs') or []) if isinstance(m, dict) and m.get('to') == parent['name'] else []
            lst['mapping'] = {'to': parent['name'], 'pairs': keep}
            return
        raise EditError(f"'{role}' is not a way to define an index list (plain, sub_set, mapping)")

    def _refuse_widened(self, lst: Dict[str, Any]) -> None:
        """Refuses to let a sub-set become another thing where a flux, or a
        transport, is kept to a part of what its ends are over, and it is the
        sub-set that is that part or that is what the ends are over: with nothing
        left to say that the one is a part of the other, the flux would come to
        act on all of it."""
        if not lst.get('sub_set_of'):
            return
        lists = self._lists()
        kin = ListKin(lists)
        kept: List[Tuple[str, str, str]] = []

        def turns(ends: Sequence[Optional[str]]) -> List[str]:
            """What the ends are over of the scenarios: no axis of a flux, and one kept to a part of those is kept to
            a part all the same."""
            hits = [self._find(end) for end in ends if end is not None]
            return [d for hit in hits if hit for d in self._effective_dims(hit[1]) if kin.scenarios(d)]

        def look(block: Dict[str, Any], dims: Sequence[str], gives: Sequence[str]) -> None:
            """The part a block is kept to and the list it is a part of, where the list in hand is one of the two."""
            for part in dims:
                whole = None if part in gives else next((g for g in gives if kin.family(g) == kin.family(part)), None)
                if whole is not None and lst['name'] in (part, whole):
                    kept.append((qualified_name(block), part, whole))
                    return
        for b in self._connections_at():
            shared = self._transfer_dims(b, lists)
            look(b, b.get('index_lists') or [], (shared['dims'] if shared else []) + turns([b.get('from'), b.get('to')]))
        for path in self.transports:
            begin = self._transport_parts(path)['begin']
            given = None if begin is None else self._transport_dims(path, lists)
            if given is not None:
                frm, to = self._transport_ends(path)
                look(begin, self._effective_dims(begin), given['dims'] + turns(frm + to))
        if not kept:
            return
        name, part, whole = kept[0]
        more = sum(k[1:] == (part, whole) for k in kept) - 1
        raise EditError(f"'{name}'" + (f' and {more} more are' if more else ' is') + f" kept to '{part}' as a part "
                        f"of '{whole}', and would come to act on all of it. Change {'their' if more else 'its'} index "
                        'lists first.', [k[0] for k in kept])

    def map_index(self, name: str, parent_index: str, own_index: Optional[str]) -> None:
        """In a mapped list: which of its indices ``parent_index`` belongs to
        (``None`` unassigns it)."""
        lst = self._editable(name)
        m = lst.get('mapping')
        if not isinstance(m, dict):
            raise EditError(f"'{name}' is not a mapped index list")
        parent = self._list_any(m.get('to'))
        if parent is None:
            raise EditError(f"No index list named '{m.get('to')}'")
        if parent_index not in [index_name(i) for i in parent.get('indices') or []]:
            raise EditError(f"'{parent_index}' is not an index of '{parent['name']}'")
        if own_index is not None and own_index not in [i['name'] for i in lst['indices']]:
            raise EditError(f"'{own_index}' is not an index of '{name}'")
        pairs = [p for p in m.get('pairs') or [] if p.get('to') != parent_index]
        if own_index is not None:
            pairs.append({'from': own_index, 'to': parent_index})
        m['pairs'] = pairs

    def set_scenario_list(self, name: str, on: bool = True) -> None:
        """Makes a list the model's scenarios (one list at most), or stops it being them."""
        lst = self._list_any(name)
        if lst is None:
            raise EditError(f"No index list named '{name}'")
        if on and (lst.get('for_contaminants') or lst.get('for_nuclides') or lst.get('derived')):
            raise EditError(f"'{name}' is built in, so it cannot be the scenarios")
        for other in self._stored_lists():
            if other is not lst:
                other.pop('for_scenarios', None)
        if on:
            lst['for_scenarios'] = True
        else:
            lst.pop('for_scenarios', None)
        names = self.scenarios
        if scenario_called(names, self._raw.get('scenario')) is None:
            if names:
                self._raw['scenario'] = names[0]
            else:
                self._raw.pop('scenario', None)

    @property
    def scenarios(self) -> List[str]:
        """The scenarios, when the model has a scenario list; the ones switched off do not run."""
        lists = self._stored_lists()
        lst = find_list(lists, scenario_root(lists))
        return IndexList(self, lst).enabled_indices if lst else []

    @property
    def scenario(self) -> Optional[str]:
        """Which scenario is live: the one chosen, or the first."""
        names = self.scenarios
        chosen = scenario_called(names, self._raw.get('scenario'))
        return chosen if chosen is not None else (names[0] if names else None)

    @scenario.setter
    def scenario(self, name: Optional[str]) -> None:
        if name is None:
            self._raw.pop('scenario', None)
            return
        names = self.scenarios
        found = scenario_called(names, name)
        if found is None:
            raise EditError(f"'{name}' is not a scenario in this model"
                            + (f" ({', '.join(js_text(n) for n in names)})" if names else ''))
        self._raw['scenario'] = found

    def add_scenarios(self, names: Sequence[str], list_name: str = 'Scenarios') -> IndexList:
        """Gives the model a scenario list with these scenarios, the first live."""
        return self.add_index_list(list_name, names, scenarios=True)

    def rename_index_list(self, old: str, new: str) -> None:
        """Renames a list and follows it into every dimension, per-index value,
        sub-set and mapping."""
        self._editable(old)
        if old == new:
            return
        if not NAME_RE.fullmatch(str(new)):
            raise EditError('An index list name uses letters, digits and underscore, and may not '
                            'start with a digit.')
        if new in RESERVED:
            raise EditError(f"'{new}' is a reserved name.")
        lst = self._list_any(old)
        assert lst is not None
        if lst.get('for_contaminants') or lst.get('for_nuclides'):
            what = 'the material catalogue' if lst.get('for_contaminants') else 'the radionuclide dimension'
            raise EditError(f"'{old}' is {what} and keeps its name.")
        if self._list_any(new):
            raise EditError(f"An index list named '{new}' already exists")
        lst['name'] = new
        for other in self._lists():
            if other.get('sub_set_of') == old:
                other['sub_set_of'] = new
            if isinstance(other.get('mapping'), dict) and other['mapping'].get('to') == old:
                other['mapping']['to'] = new
        for b in self._all_raw():
            if isinstance(b.get('index_lists'), list):
                b['index_lists'] = [new if d == old else d for d in b['index_lists']]
            for e in b.get('entries') or []:
                ix = e.get('index')
                if isinstance(ix, dict) and old in ix:
                    ix[new] = ix.pop(old)
        rename_app_index_list(self._raw, old, new)
        rename_mention_list(self._raw, old, new)

    def index_list_users(self, name: str) -> List[str]:
        """The lists defined from ``name`` and the blocks indexed by it."""
        users: List[str] = []
        for other in self._lists():
            m = other.get('mapping')
            if other.get('sub_set_of') == name or (isinstance(m, dict) and m.get('to') == name):
                users.append(other['name'])
        for b in self._all_raw():
            if name in (b.get('index_lists') or []):
                users.append(qualified_name(b))
        return list(dict.fromkeys(users))

    def delete_index_list(self, name: str) -> None:
        """Deletes a list; refused while anything is defined from it or indexed by it."""
        lst = self._editable(name)
        if lst.get('for_contaminants') or lst.get('for_nuclides'):
            what = 'the material catalogue' if lst.get('for_contaminants') else 'the radionuclide dimension'
            raise EditError(f"'{name}' is {what}, which every model has. Remove its "
                            f"{'materials' if lst.get('for_contaminants') else 'nuclides'} instead.")
        users = self.index_list_users(name)
        if users:
            raise EditError(f"'{name}' is still used by {', '.join(users)}. Remove it from those first.", users)
        self._raw['index_lists'] = [l for l in self._raw['index_lists'] if l is not lst]

    def add_index(self, list_name: str, index: str) -> None:
        """Adds an index to a list. A radionuclide goes into the catalogue too,
        and one ICRP 107 has no half-life for is made stable. Any other sub-set
        takes what the list it is of has: the index is added there first."""
        lst = self._editable(list_name)
        self._check_index_name(index, list_name)
        if index in [i['name'] for i in lst['indices']]:
            raise EditError(f"'{index}' is already in '{list_name}'")
        as_nuclide = self._is_nuclide_role(lst)
        if as_nuclide:
            root = self._material_list_raw()
            if root is not None and root is not lst:
                root['indices'] = normalise_indices(root.get('indices') or [])
                if index not in [i['name'] for i in root['indices']]:
                    root['indices'].append({'name': index, 'enabled': True})
        elif lst.get('sub_set_of'):
            # A model whose sub-set has an index of its own does not build.
            root = self._list_any(lst['sub_set_of'])
            if root is not None and index not in [index_name(i) for i in root.get('indices') or []]:
                raise EditError(f"'{index}' is not in '{root['name']}', which '{list_name}' is a sub-set of. "
                                'Add it there first.')
        lst['indices'].append({'name': index, 'enabled': True})
        if lst.get('for_nuclides') or lst.get('for_contaminants'):
            self._sync_nuclides()
            self._add_element_for(index)
        if as_nuclide and self.half_life(index) is None:
            self.set_half_life(index, _decay.STABLE)

    def _is_nuclide_role(self, lst: Dict[str, Any]) -> bool:
        if lst.get('for_nuclides'):
            return True
        return bool(lst.get('for_contaminants')) and not any(
            l.get('for_nuclides') for l in self._stored_lists())

    def _stored_elements(self) -> Optional[Dict[str, Any]]:
        root = self._material_list_raw()
        if root is None:
            return None
        return next((l for l in self._stored_lists()
                     if not l.get('derived') and isinstance(l.get('mapping'), dict)
                     and l['mapping'].get('to') == root['name']
                     and (l.get('for_elements') or l.get('name') == ELEMENT_LIST)), None)

    def _add_element_for(self, material: str) -> None:
        elements = self._stored_elements()
        if elements is None:
            return
        name = _decay.element_of(material) or material
        if not name:
            return
        if not isinstance(elements.get('indices'), list):
            elements['indices'] = []
        if name not in [index_name(i) for i in elements['indices']]:
            elements['indices'].append({'name': name, 'enabled': True})
        pairs = elements['mapping'].setdefault('pairs', [])
        if not any(p.get('to') == material for p in pairs):
            pairs.append({'from': name, 'to': material})

    def remove_index(self, list_name: str, index: str) -> None:
        """Removes an index, and every per-index value keyed by it. Removing a
        radionuclide removes the material: the two lists hold one material."""
        lst = self._editable(list_name)
        names = [i['name'] for i in lst['indices']]
        if index not in names:
            raise EditError(f"'{index}' is not in '{list_name}'")
        if self._is_nuclide_role(lst):
            root = self._material_list_raw()
            if root is not None and root is not lst and index in [index_name(i) for i in root.get('indices') or []]:
                self.remove_index(root['name'], index)
                return
        del lst['indices'][names.index(index)]
        # What a grouping had under it is under none of its indices.
        if isinstance(lst.get('mapping'), dict):
            lst['mapping']['pairs'] = [p for p in lst['mapping'].get('pairs') or [] if p.get('from') != index]
        # A sub-set cannot keep an index its root has lost, nor a sub-set of that
        # one, nor a block a value for it there.
        lost = [list_name]
        for at in lost:
            lost.extend(l['name'] for l in self._stored_lists() if l.get('sub_set_of') == at and l['name'] not in lost)
        for other in self._stored_lists():
            other['indices'] = normalise_indices(other.get('indices') or [])
            if other.get('name') in lost:
                other['indices'] = [i for i in other['indices'] if i['name'] != index]
            m = other.get('mapping')
            if isinstance(m, dict) and m.get('to') in lost:
                m['pairs'] = [p for p in m.get('pairs') or [] if p.get('to') != index]
        for b in self._all_raw():
            if b.get('entries'):
                b['entries'] = [e for e in b['entries'] if index not in [(e.get('index') or {}).get(n) for n in lost]]
        if lst.get('for_contaminants') or lst.get('for_nuclides'):
            self._sync_nuclides()
            if lst.get('for_contaminants') and isinstance(self._raw.get('half_lives'), dict):
                self._raw['half_lives'].pop(index, None)
            if lst.get('for_contaminants'):
                self._drop_empty_element(index)

    def _drop_empty_element(self, material: str) -> None:
        elements = self._stored_elements()
        if elements is None:
            return
        name = _decay.element_of(material) or material
        if name not in [index_name(i) for i in elements.get('indices') or []]:
            return
        if any(p.get('from') == name for p in elements['mapping'].get('pairs') or []):
            return
        self.remove_index(elements['name'], name)

    def _sharing_indices(self, lst: Dict[str, Any]) -> List[Dict[str, Any]]:
        """The lists that hold the same indices as this one, itself among them:
        the list it is a sub-set of, and so on up, and every sub-set of any of
        them. A material is one material in both material lists."""
        def role(l: Dict[str, Any]) -> bool:
            return bool(l.get('for_contaminants') or l.get('for_nuclides'))
        kin = [lst]
        before = 0
        while before != len(kin):
            before = len(kin)
            names = {l['name'] for l in kin}
            above = {l.get('sub_set_of') for l in kin if l.get('sub_set_of')}
            material = any(role(l) for l in kin)
            for l in self._stored_lists():
                if not any(l is k for k in kin) and (l.get('sub_set_of') in names or l.get('name') in above
                                                     or (material and role(l))):
                    kin.append(l)
        for l in kin:
            l['indices'] = normalise_indices(l.get('indices') or [])
        return kin

    def rename_index(self, list_name: str, old: str, new: str) -> None:
        """Renames an index everywhere it is written: every list that holds it
        (its sub-sets, and the list it is a sub-set of), per-index values,
        mappings, the live scenario, half-lives, decay pairs, the series named
        outside the blocks and ``X[old]`` in equations (unless another list has
        an index of that name)."""
        lst = self._editable(list_name)
        if old not in [i['name'] for i in lst['indices']]:
            raise EditError(f"'{old}' is not in '{list_name}'")
        to = str(new if new is not None else '').strip(JS_WHITESPACE)
        if not to:
            raise EditError('An index needs a name')
        if to == old:
            return
        self._check_index_name(to, list_name)
        kin = self._sharing_indices(lst)
        kin_names = {l['name']: None for l in kin}
        material_roles = any(l.get('for_contaminants') or l.get('for_nuclides') for l in kin)
        for l in kin:
            if to in [i['name'] for i in l['indices']]:
                raise EditError(f"'{l['name']}' already has an index called '{to}'")
        for l in kin:
            l['indices'] = [({**i, 'name': to} if i.get('name') == old else i) if isinstance(i, dict)
                            else (to if i == old else i) for i in l.get('indices') or []]
        elsewhere = any(l['name'] not in kin_names and any(index_name(i) in (old, to) for i in l.get('indices') or [])
                        for l in self._lists())
        if not elsewhere:
            self._each_equation(lambda text, system, block, locals_: rewrite_written_indices(
                text, lambda n: to if n == old else None))
        for b in self._all_raw():
            for e in b.get('entries') or []:
                ix = e.get('index')
                if isinstance(ix, dict):
                    for n in kin_names:
                        if ix.get(n) == old:
                            ix[n] = to
        rename_app_index(self._raw, kin_names, old, to)
        self._mention_indexes({n: {old: to} for n in kin_names})
        for other in self._stored_lists():
            m = other.get('mapping')
            if isinstance(m, dict) and m.get('to') in kin_names:
                for p in m.get('pairs') or []:
                    if p.get('to') == old:
                        p['to'] = to
        for l in kin:
            m = l.get('mapping')
            if isinstance(m, dict):
                for p in m.get('pairs') or []:
                    if p.get('from') == old:
                        p['from'] = to
        if any(l.get('for_scenarios') for l in kin) and scenario_called([old], self._raw.get('scenario')) is not None:
            self._raw['scenario'] = to
        if material_roles:
            self._sync_nuclides()
            hl = self._raw.get('half_lives')
            if isinstance(hl, dict) and old in hl:
                hl[to] = hl.pop(old)
            for pair in self._raw.get('chains') or []:
                if pair[0] == old:
                    pair[0] = to
                if pair[1] == old:
                    pair[1] = to

    def set_index_enabled(self, list_name: str, index: str, on: bool) -> None:
        """Takes an index out of the run or back in. For a material, in both
        material lists: switching is a property of the material."""
        lst = self._editable(list_name)
        idx = next((i for i in lst['indices'] if i['name'] == index), None)
        if idx is None:
            raise EditError(f"'{index}' is not in '{list_name}'")
        idx['enabled'] = bool(on)
        if lst.get('for_contaminants') or lst.get('for_nuclides'):
            for other in self._stored_lists():
                if other is lst or not (other.get('for_contaminants') or other.get('for_nuclides')):
                    continue
                twin = next((i for i in other.get('indices') or []
                             if isinstance(i, dict) and i.get('name') == index), None)
                if twin is not None:
                    twin['enabled'] = bool(on)
            self._sync_nuclides()

    def move_index(self, list_name: str, index: str, before: Optional[str] = None) -> bool:
        """Puts an index somewhere else in its list: just before ``before``, another
        index of the same list, or last when ``before`` is ``None`` (``moveIndex``).
        Returns whether the order changed.

        A list's order is the order of a block's values along it and the order its
        indices are listed in; a value set for an index, a sub-set's members and a
        grouping's pairs all name it, so a move changes no result. The materials and
        the radionuclides are one list of materials looked at two ways: a material
        moved in either goes to the same place in the other -- before the first index
        after it there that the other also holds, or else after the last one before
        it -- and what only one of them holds stays where it is. Any other sub-set
        has an order of its own."""
        lst = self._editable(list_name)
        names = [i['name'] for i in lst['indices']]
        if index not in names:
            raise EditError(f"'{index}' is not in '{list_name}'")
        if before is not None and before not in names:
            raise EditError(f"'{before}' is not in '{list_name}'")
        if before == index:
            return False
        at = names.index(index)
        entry = lst['indices'].pop(at)
        to = (len(lst['indices']) if before is None
              else next(k for k, i in enumerate(lst['indices']) if i['name'] == before))
        lst['indices'].insert(to, entry)
        if to == at:
            return False
        if lst.get('for_contaminants') or lst.get('for_nuclides'):
            order = [i['name'] for i in lst['indices']]
            for other in self._stored_lists():
                if other is lst or not (other.get('for_contaminants') or other.get('for_nuclides')):
                    continue
                other['indices'] = normalise_indices(other.get('indices') or [])
                _follow_order(other['indices'], order, index)
            self._sync_nuclides()
        return True

    def index_combinations(self, dims: Sequence[str]) -> List[Dict[str, str]]:
        """Every combination of the enabled indices of ``dims``, the last varying
        fastest -- the order the solver lays out a block's values in."""
        if not dims:
            return []
        rows: List[Dict[str, str]] = [{}]
        for d in dims:
            rows = [dict(r, **{d: n}) for r in rows for n in self._enabled_of(d)]
        return rows

    def _enabled_of(self, dim: str) -> List[str]:
        lst = self._list_any(dim)
        if lst is None:
            return list(self._raw.get('nuclides') or []) if dim == NUCLIDE_LIST else []
        return IndexList(self, lst).enabled_indices

    def combination_count(self, dims: Sequence[str]) -> int:
        """How many values a block indexed by ``dims`` holds (1 for none)."""
        n = 1
        for d in dims:
            n *= len(self._enabled_of(d))
        return n

    # --- materials, radionuclides and decay ----------------------------------------------

    @property
    def materials(self) -> List[str]:
        """Every material in the catalogue, radionuclides included."""
        lst = self._material_list_raw()
        return [index_name(i) for i in lst.get('indices') or []] if lst else list(self._raw.get('nuclides') or [])

    @property
    def nuclides(self) -> List[str]:
        """The radionuclides: the materials that have a half-life."""
        lst = next((l for l in self._stored_lists() if l.get('for_nuclides')), None)
        return [index_name(i) for i in lst.get('indices') or []] if lst else []

    def add_nuclides(self, names: Iterable[str], half_lives: Optional[Mapping[str, Any]] = None,
                     pairs: Optional[Iterable[Sequence[Any]]] = None) -> List[str]:
        """Adds radionuclides, to the radionuclide list and the catalogue.

        A name ICRP 107 knows arrives with its half-life; one it does not is
        made stable until told otherwise. ``half_lives`` sets overrides, in
        years (or ``'stable'``), for names in this call. ``pairs`` --
        ``[(parent, daughter, branching), ...]`` -- replaces every decay pair
        out of these nuclides, as the application's nuclide picker does; a pair
        that would close a loop is skipped. Returns the names that were added.
        """
        wanted = list(dict.fromkeys(names))
        lst = next((l for l in self._stored_lists() if l.get('for_nuclides')), None)
        if lst is None:
            self._ensure_material_lists()
            lst = next(l for l in self._stored_lists() if l.get('for_nuclides'))
        have = set(self.nuclides)
        added = []
        for n in wanted:
            if n in have:
                continue
            self.add_index(lst['name'], n)
            added.append(n)
        for n, years in (half_lives or {}).items():
            if n in wanted:
                self.set_half_life(n, years)
        pairs = list(pairs or [])
        if pairs:
            chains = self._own_chains()
            mine = set(wanted)
            chains[:] = [c for c in chains if c[0] not in mine]
            for p in pairs:
                parent, daughter = p[0], p[1]
                ratio = p[2] if len(p) > 2 else 1
                if parent == daughter or self._reaches(chains, daughter, parent):
                    continue
                chains.append([parent, daughter, _js_number(ratio)])
        return added

    def add_material(self, name: str, unit: Optional[str] = None) -> None:
        """Adds a material that does not decay -- stable carbon, water, a
        population -- to the catalogue, with its own unit."""
        root = self._material_list_raw()
        if root is None:
            self._ensure_material_lists()
            root = self._material_list_raw()
        assert root is not None
        self.add_index(root['name'], name)
        if unit:
            self.set_material_unit(name, unit)

    def remove_material(self, name: str) -> None:
        """Removes a material (or a radionuclide) and everything keyed by it."""
        root = self._material_list_raw()
        if root is None or name not in self.materials:
            raise EditError(f"'{name}' is not a material of this model")
        self.remove_index(root['name'], name)

    remove_nuclide = remove_material

    def set_material_unit(self, name: str, unit: Optional[str]) -> None:
        """The unit of a material that does not decay. A radionuclide's is the
        model's :attr:`decay_unit`."""
        root = self._material_list_raw()
        if root is None:
            raise EditError('This model has no materials')
        root['indices'] = normalise_indices(root.get('indices') or [])
        idx = next((i for i in root['indices'] if i['name'] == name), None)
        if idx is None:
            raise EditError(f"'{name}' is not a material of this model")
        nuc = next((l for l in self._stored_lists() if l.get('for_nuclides')), None)
        if nuc is not None and nuc is not root and name in [index_name(i) for i in nuc.get('indices') or []]:
            raise EditError(f"'{name}' is a radionuclide, and an inventory of one is measured in "
                            f"{' or '.join(DECAY_UNITS)} for the whole model -- set decay_unit instead. "
                            'A material with a unit of its own is one that does not decay.')
        u = str(unit or '').strip(JS_WHITESPACE)
        if u:
            idx['unit'] = u
        else:
            idx.pop('unit', None)
        self._sync_derived_units()

    def material_unit(self, name: str) -> str:
        """The unit one material is measured in: its own, or the decay unit for
        a radionuclide; ``''`` when it has none."""
        return self._material_unit(name)

    @property
    def decay_unit(self) -> str:
        """What a radionuclide inventory is measured in: ``'Bq'`` or ``'mol'``.

        Changing it relabels the compartments that carried the other unit, as
        the application does; no number is converted.
        """
        u = _js_string(self._raw.get('decay_unit')).strip(JS_WHITESPACE)
        return u if u in DECAY_UNITS else 'Bq'

    @decay_unit.setter
    def decay_unit(self, unit: str) -> None:
        want = _js_string(unit).strip(JS_WHITESPACE)
        if want not in DECAY_UNITS:
            raise EditError(f"'{unit}' is not a unit an inventory can be held in ({' or '.join(DECAY_UNITS)})")
        was = self.decay_unit
        self._raw['decay_unit'] = want
        if was != want:
            for c in self._raw.get('compartments') or []:
                if _js_string(c.get('unit')).strip(JS_WHITESPACE) == was:
                    c['unit'] = want
        self._sync_derived_units()

    def half_life(self, nuclide: str) -> Optional[float]:
        """The half-life the model gives a nuclide, in years: its own override
        or ICRP 107's; ``math.inf`` when stable, ``None`` when nothing knows it."""
        given = self._raw.get('half_lives')
        own = given.get(js_text(nuclide)) if isinstance(given, dict) else None
        if own is not None:
            return math.inf if _decay.means_stable(own) else _js_number(own)
        return _decay.half_life(js_text(nuclide))

    def set_half_life(self, nuclide: str, years: Any) -> None:
        """Overrides a half-life, in years; ``'stable'`` (or ``math.inf``) for a
        nuclide that does not decay; ``None`` drops the override."""
        if years is None:
            if isinstance(self._raw.get('half_lives'), dict):
                self._raw['half_lives'].pop(nuclide, None)
            return
        if not isinstance(self._raw.get('half_lives'), dict):
            self._raw['half_lives'] = {}
        hl = self._raw['half_lives']
        if _decay.means_stable(years):
            hl[nuclide] = _decay.STABLE
            return
        v = _js_number(years)
        if not v > 0:
            raise EditError('A half-life must be greater than zero')
        hl[nuclide] = v

    @property
    def decay_chains(self) -> List[Tuple[str, str, float]]:
        """The decay pairs in force, ``(parent, daughter, branching)``: the
        model's own when it states them, otherwise the ones ICRP 107 gives the
        materials it carries (:func:`kompartment.decay.default_chains`).

        Worked out as a run works them out: through a nuclide that is switched
        off, as through one the model does not have, and not through one that
        outlives ``simulation['decay_ceiling']``. The first edit of a pair
        writes these down."""
        own = self._raw.get('chains')
        if _decay.chains_stated(own):
            return [(p[0], p[1], p[2] if len(p) > 2 else 1) for p in own]
        lst = self._material_list_raw()
        names = IndexList(self, lst).enabled_indices if lst else self.materials
        ceiling = _js_number((self._raw.get('simulation') or {}).get('decay_ceiling'))
        return _decay.default_chains(names, ceiling if ceiling > 0 else math.inf)

    @property
    def has_own_chains(self) -> bool:
        """Whether the model states its decay pairs rather than following its nuclides."""
        return _decay.chains_stated(self._raw.get('chains'))

    def _own_chains(self) -> List[List[Any]]:
        if not _decay.chains_stated(self._raw.get('chains')):
            self._raw['chains'] = [list(p) for p in self.decay_chains]
        return self._raw['chains']

    def set_decay_chains(self, pairs: Iterable[Sequence[Any]]) -> None:
        """States the decay pairs outright, ``[(parent, daughter, branching), ...]``.
        From then on the chains no longer follow the nuclides."""
        chains: List[List[Any]] = []
        for p in pairs:
            parent, daughter = p[0], p[1]
            ratio = p[2] if len(p) > 2 else 1
            self._check_pair(parent, daughter, ratio)
            if self._reaches(chains, daughter, parent):
                raise EditError(f'That would make a loop: {parent} is already reachable from {daughter}.')
            chains.append([parent, daughter, _js_number(ratio)])
        self._raw['chains'] = chains

    def reset_decay_chains(self) -> None:
        """Forgets the model's own pairs: the chains follow the nuclides again."""
        self._raw.pop('chains', None)

    @staticmethod
    def _check_pair(parent: str, daughter: str, ratio: Any) -> None:
        if not parent or not daughter:
            raise EditError('A decay pair needs both nuclides')
        if parent == daughter:
            raise EditError('A nuclide cannot decay into itself')
        r = _js_number(ratio)
        if not (r > 0) or r > 1:
            raise EditError('A branching ratio must be greater than 0 and at most 1')

    def add_decay_pair(self, parent: str, daughter: str, ratio: float = 1) -> None:
        """Adds a decay pair. The first edit writes the chains in force into the model."""
        self._check_pair(parent, daughter, ratio)
        chains = self._own_chains()
        if any(c[0] == parent and c[1] == daughter for c in chains):
            raise EditError(f'{parent} to {daughter} is already in the chain list')
        if self._reaches(chains, daughter, parent):
            raise EditError(f'That would make a loop: {parent} is already reachable from {daughter}.')
        chains.append([parent, daughter, _js_number(ratio)])

    def remove_decay_pair(self, parent: str, daughter: str) -> None:
        chains = self._own_chains()
        for k, c in enumerate(chains):
            if c[0] == parent and c[1] == daughter:
                del chains[k]
                return
        raise EditError(f'{parent} to {daughter} is not in the chain list')

    def set_decay_ratio(self, parent: str, daughter: str, ratio: float) -> None:
        r = _js_number(ratio)
        if not (r > 0) or r > 1:
            raise EditError('A branching ratio must be greater than 0 and at most 1')
        for c in self._own_chains():
            if c[0] == parent and c[1] == daughter:
                c[2] = r
                return
        raise EditError(f'{parent} to {daughter} is not in the chain list')

    @staticmethod
    def _reaches(chains: Sequence[Sequence[Any]], start: str, goal: str) -> bool:
        seen: Set[str] = set()
        stack = [start]
        while stack:
            n = stack.pop()
            if n == goal:
                return True
            if n in seen:
                continue
            seen.add(n)
            stack.extend(c[1] for c in chains if c[0] == n)
        return False

    # --- dimensions and entries --------------------------------------------------------------

    def _effective_dims(self, b: Dict[str, Any]) -> List[str]:
        # A function is indexed by nothing, whatever a file says of it: it is called, and worked
        # out at the indices of the block that calls it. Told by its shape, as an event is.
        if isinstance(b.get('parameters'), list):
            return []
        if isinstance(b.get('index_lists'), list):
            return list(b['index_lists'])
        if 'actions' in b or 'timing' in b:
            return []
        if 'from' in b or 'to' in b:
            shared = self._transfer_dims(b)
            if shared is not None:
                return list(shared['dims'])
        name = self.material_dimension()
        if name and b.get('per_nuclide') is not False:
            return [name]
        return []

    def _end_dims(self, name: Optional[str]) -> Optional[List[str]]:
        if name is None:
            return None
        hit = self._find(name)
        if hit is None or SINGULAR[hit[0]] not in HOLDS_INVENTORY:
            return None
        b = hit[1]
        if isinstance(b.get('index_lists'), list):
            return list(b['index_lists'])
        material = self.material_dimension()
        return [material] if material and b.get('per_nuclide') is not False else []

    def _transfer_dims(self, b: Dict[str, Any], lists: Optional[List[Dict[str, Any]]] = None
                       ) -> Optional[Dict[str, Any]]:
        return shared_dims(lists if lists is not None else self._lists(),
                           self._end_dims(b.get('from')), self._end_dims(b.get('to')))

    def default_dimensions(self, kind: str) -> List[str]:
        """What a new block of ``kind`` is indexed by: the radionuclides (or the
        catalogue) for most kinds, nothing for a parameter or a lookup table."""
        if kind in ('parameter', 'lookup'):
            return []
        name = self.material_dimension()
        return [name] if name else []

    def _check_dims(self, kind: str, dims: Sequence[str]) -> List[str]:
        lists = self._lists()
        out: List[str] = []
        for d in dims:
            lst = find_list(lists, d)
            if lst is None:
                raise EditError(f"No index list named '{d}'")
            if not list_applies(lst, kind):
                raise EditError(list_applies_why(lst, kind))
            out.append(d)
        clash = clashing_dimensions(lists, out)
        if clash:
            raise EditError(clashing_dimensions_why(clash))
        if kind in ('farfield', 'waste_package'):
            root = next((l['name'] for l in lists if l.get('for_contaminants')), None) or self.material_dimension()
            decaying = [d for d in out if root and is_decay_dim(lists, d, root)]
            if len(decaying) > 1:
                raise EditError(f"{'A far-field path runs' if kind == 'farfield' else 'Waste packages run'} one "
                                f"decay chain, and '{decaying[0]}' and '{decaying[1]}' are two radionuclide "
                                'dimensions. Index it by one of them.')
        return out

    def set_dimensions(self, block: Union[str, Block], dims: Sequence[str]) -> List[str]:
        """Sets which index lists a block is indexed by. Returns the names of the
        connections, transport parts and reductions whose dimensions followed.

        The values set per index follow their index where a list gives way to a
        sub-set of it, or to the whole; those of a list the block no longer has
        are dropped. Refused for a transfer, an inflow or a part of a transport,
        whose lists follow from other blocks, where they could not be these: a
        sub-set of what the ends share can take its place, and a flux with
        ``sum_extra_indices`` may have lists of its own.
        """
        b = self.block(block) if isinstance(block, str) else block
        if b.kind in ('function', 'event'):
            if dims:
                raise EditError(f"A {b.kind} is not indexed")
            return []
        dims = self._check_dims(b.kind, list(dims))
        raw, name = b.raw, b.qualified_name
        lists = self._lists()
        kin = ListKin(lists)
        why = self._why_not_indexed(raw, dims, lists, kin)
        if why:
            raise EditError(why)
        # What the blocks that hang on this one are given by it now. Without it a
        # list that came from an end cannot be told from one the modeller chose.
        connections = self._connections_given(name, lists, kin)
        chains = self._chains_given(lists, name)
        aggregates = {id(g): self._targets_give(targets, kin)
                      for g, targets in self._aggregates() if name in targets}
        raw['index_lists'] = list(dims)
        _fit_entries(raw, kin)
        followed: List[str] = []
        if b.kind in HOLDS_INVENTORY:
            followed += self._sync_connection_dims(name, connections)
        followed += self._sync_transport_dims(raw, dims)
        followed += self._sync_transport_inheritance(lists, chains)
        followed += self._sync_reduction_dims(name, aggregates)
        return followed

    def _given_dims(self, raw: Dict[str, Any], lists: List[Dict[str, Any]]) -> Optional[Dict[str, Any]]:
        """What a block's lists follow from, where they are not its own to
        choose -- ``{'from', 'dims', 'of'}`` -- or ``None`` where they are
        (``givenDims``)."""
        if 'from' in raw or 'to' in raw:
            shared = self._transfer_dims(raw, lists)
            return shared and {'from': 'ends', 'dims': shared['dims'],
                               'of': [n for n in (raw.get('from'), raw.get('to')) if n is not None]}
        path = self._transport_of(raw)
        if not path:
            return None
        role = raw['transport']
        if role in ('begin', 'end'):
            given = self._transport_dims(path, lists)
            return given and {'from': 'transport', **given}
        if role != 'operation':
            return {'from': role, 'dims': [], 'of': [path]}
        begin = self._transport_parts(path)['begin']
        return {'from': 'chain', 'dims': self._effective_dims(begin) if begin is not None else [], 'of': [path]}

    def _why_not_indexed(self, raw: Dict[str, Any], dims: Sequence[str], lists: List[Dict[str, Any]],
                         kin: ListKin) -> Optional[str]:
        """Why a block cannot be indexed by these lists, where they follow from
        other blocks, or ``None`` where it can (``whyNotIndexed``)."""
        given = self._given_dims(raw, lists)
        if given is None:
            return None
        name, of = qualified_name(raw), given['of']
        if given['from'] == 'chain':
            return None if sorted(dims) == sorted(given['dims']) else (
                f"An operation over a transport is indexed as the transport is, and '{of[0]}' is indexed by "
                f"{_quoted(given['dims'])}.")
        if given['from'] == 'number':
            return None if set(dims) <= set(scenario_dims(lists)) else (
                f"'{name}' is how many compartments '{of[0]}' has, which is one number for the whole of it: "
                'only the scenarios can index it.')
        if given['from'] == 'counter':
            return None if not dims else (
                f"'{name}' tells which compartment of '{of[0]}' an equation is worked out for, "
                'and is indexed by nothing.')
        flux = given['from'] == 'ends'
        own: Callable[[str], bool] = _own_of_connection(raw, kin) if flux else lambda d: False
        if _following_dims(dims, given['dims'], kin, None, own) is None:
            return None
        several = len(of) > 1
        odd = next((d for d in dims if not own(d) and not any(kin.within(d, g) for g in given['dims'])), None)
        if odd is not None:
            whole = next((g for g in given['dims'] if kin.family(g) == kin.family(odd)), None)
            if whole is not None:
                return (f"'{odd}' has indices that '{whole}' has not, and '{name}' has what {_quoted(of)} "
                        f"{'share' if several else 'has'}.")
            if flux:
                ends = ' nor '.join(f"'{n}'" for n in of)
                return (f"{f'Neither {ends} is' if several else f'{ends} is not'} indexed by '{odd}', "
                        f"so '{name}' cannot be.")
            return (f"'{name}' is indexed by what its transport is connected to, and {_quoted(of)} "
                    f"{'do not share' if several else 'is not indexed by'} '{odd}'.")
        left = [g for g in given['dims'] if not any(kin.within(d, g) for d in dims)]
        part = next((l['name'] for l in lists if any(l['name'] != g and kin.within(l['name'], g) for g in left)), None)
        return (f"'{name}' is indexed by {_quoted(left)} because {_quoted(of)} {'are' if several else 'is'}."
                + (f" Only a sub-set of it can take its place, such as '{part}'." if part else ''))

    def _settle_connection(self, block: Dict[str, Any], gives: Sequence[str], kin: ListKin,
                           was: Optional[Sequence[str]] = None, stated: bool = False) -> bool:
        """Gives a connection the lists that follow from its ends. Says whether they changed."""
        dims = _following_dims(block.get('index_lists') or [], gives, kin, was, _own_of_connection(block, kin), stated)
        if dims is None:
            return False
        block['index_lists'] = dims
        _fit_entries(block, kin)
        return True

    def _connections_at(self, name: Optional[str] = None) -> Iterator[Dict[str, Any]]:
        """The transfers and inflows with an end at a block, or all there are."""
        for collection in ('transfers', 'inflows'):
            for t in self._raw.get(collection) or []:
                if name is None or t.get('to') == name or (collection == 'transfers' and t.get('from') == name):
                    yield t

    def _ends_give(self, block: Dict[str, Any], lists: List[Dict[str, Any]], kin: ListKin) -> List[str]:
        """What the ends of a connection give it to be indexed by: what they
        share, or, where they do not correspond, all that either of them has."""
        shared = self._transfer_dims(block, lists)
        if shared is not None:
            return list(shared['dims'])
        hits = [self._find(block.get(end)) for end in ('from', 'to')]
        return united_dims([self._effective_dims(hit[1]) for hit in hits if hit], kin)

    def _connections_given(self, name: str, lists: List[Dict[str, Any]], kin: ListKin) -> Dict[int, List[str]]:
        """What the ends of each connection at a block give it, as the model stands."""
        return {id(t): self._ends_give(t, lists, kin) for t in self._connections_at(name)}

    def _sync_connection_dims(self, name: Optional[str] = None, was: Optional[Mapping[int, Sequence[str]]] = None
                              ) -> List[str]:
        lists = self._lists()
        kin = ListKin(lists)
        return [t.get('name') for t in self._connections_at(name)
                if self._settle_connection(t, self._ends_give(t, lists, kin), kin, (was or {}).get(id(t)))]

    def _transport_parts(self, path: str) -> Dict[str, Any]:
        found: Dict[str, Any] = {'begin': None, 'end': None, 'number': None, 'counter': None, 'operations': []}
        for collection, roles in (('compartments', ('begin', 'end')),
                                  ('expressions', ('number', 'counter', 'operation'))):
            for b in self._raw.get(collection) or []:
                if system_of(b) != path:
                    continue
                role = b.get('transport')
                if role not in roles:
                    continue
                if role == 'operation':
                    found['operations'].append(b)
                elif found[role] is None:
                    found[role] = b
        return found

    def _transport_of(self, raw: Dict[str, Any]) -> Optional[str]:
        if not raw.get('transport'):
            return None
        path = system_of(raw)
        return path if path and path in self.transports else None

    def _sync_transport_dims(self, raw: Dict[str, Any], dims: Sequence[str]) -> List[str]:
        if raw.get('transport') not in ('begin', 'end'):
            return []
        path = self._transport_of(raw)
        if not path:
            return []
        p = self._transport_parts(path)
        lists = self._lists()
        kin = ListKin(lists)
        followed = []
        for other in [p['begin'], p['end'], *p['operations']]:
            if other is None or other is raw:
                continue
            if sorted(other.get('index_lists') or []) == sorted(dims):
                continue
            q = qualified_name(other)
            end = other.get('transport') != 'operation'
            before = self._connections_given(q, lists, kin) if end else None
            other['index_lists'] = list(dims)
            _fit_entries(other, kin)
            followed.append(q)
            if end:
                followed += self._sync_connection_dims(q, before)
        return followed

    def _transport_ends(self, path: str) -> Tuple[List[str], List[str]]:
        p = self._transport_parts(path)

        def inside(n: Optional[str]) -> bool:
            hit = self._find(n)
            return hit is not None and system_of(hit[1]) == path

        heads = {qualified_name(b) for b in (p['begin'], p['end']) if b is not None}
        frm: List[str] = []
        to: List[str] = []
        for t in self._raw.get('transfers') or []:
            if t.get('to') is not None and t['to'] in heads and t.get('from') is not None and not inside(t['from']):
                frm.append(t['from'])
            if t.get('from') is not None and t['from'] in heads and t.get('to') is not None and not inside(t['to']):
                to.append(t['to'])
        return list(dict.fromkeys(frm)), list(dict.fromkeys(to))

    def _transport_dims(self, path: str, lists: List[Dict[str, Any]]) -> Optional[Dict[str, Any]]:
        frm, to = self._transport_ends(path)
        names = frm + to
        if not names:
            return None

        takes_turns = scenario_lists(lists)

        def plain(dims: Sequence[str]) -> List[str]:
            return [d for d in dims or [] if not takes_turns(d)]

        def root(n: str) -> str:
            return lineage(lists, n)['root']

        acc: Optional[List[str]] = None
        for n in names:
            hit = self._find(n)
            if hit is None or SINGULAR[hit[0]] not in HOLDS_INVENTORY:
                return None
            d = self._effective_dims(hit[1])
            if acc is None:
                acc = d
                continue
            dims: List[str] = []
            rest = plain(d)
            for s in plain(acc):
                at = next((k for k, t in enumerate(rest) if root(t) == root(s)), -1)
                if at < 0:
                    continue
                t = rest.pop(at)
                if s == t:
                    dims.append(s)
                    continue
                ls, lt = find_list(lists, s) or {}, find_list(lists, t) or {}
                narrower = s if ls.get('sub_set_of') == t else (t if lt.get('sub_set_of') == s else None)
                if narrower is None:
                    return None
                dims.append(narrower)
            acc = dims
        return {'dims': acc or [], 'of': names}

    def _chains_given(self, lists: List[Dict[str, Any]], name: Optional[str] = None
                      ) -> Dict[str, Optional[List[str]]]:
        """What each transport is given by what it is connected to, as the model
        stands; with a ``name``, those connected to that block."""
        out: Dict[str, Optional[List[str]]] = {}
        for path in self.transports:
            if name is None or any(name in ends for ends in self._transport_ends(path)):
                given = self._transport_dims(path, lists)
                out[path] = given['dims'] if given else None
        return out

    def _sync_transport_inheritance(self, lists: List[Dict[str, Any]],
                                    was: Optional[Mapping[str, Optional[Sequence[str]]]] = None) -> List[str]:
        """Gives every transport the lists its connections imply; or those in
        ``was``, which says what each was given before the edit."""
        changed: List[str] = []
        kin = ListKin(lists)
        for path in self.transports if was is None else was:
            begin = self._transport_parts(path)['begin']
            inherited = self._transport_dims(path, lists) if begin is not None else None
            if inherited is None:
                continue
            dims = _following_dims(self._effective_dims(begin), inherited['dims'], kin, (was or {}).get(path),
                                   lambda d: False, stated=was is None)
            if dims is None:
                continue
            name = qualified_name(begin)
            before = self._connections_given(name, lists, kin)
            begin['index_lists'] = dims
            _fit_entries(begin, kin)
            changed.append(name)
            changed += self._sync_transport_dims(begin, dims)
            changed += self._sync_connection_dims(name, before)
        return changed

    @staticmethod
    def _reduced_of(own: Sequence[str], dims: Sequence[str], kin: ListKin) -> Optional[str]:
        """Which of its target's lists a reduction is over: the one the target has and it
        has not. A list and a part of it are one, whichever of them each of the two has."""
        have = {kin.family(d) for d in own}
        missing = [d for d in dims if kin.family(d) not in have]
        return missing[0] if len(missing) == 1 else None

    def _reduced_list(self, block: Block) -> Optional[str]:
        target = block.raw.get('target')
        if not target:
            return None
        q = resolve_reference(str(target), block.system, self._known())
        hit = self._find(q)
        if hit is None:
            return None
        return self._reduced_of(block.raw.get('index_lists') or [], self._effective_dims(hit[1]),
                                ListKin(self._lists()))

    def _aggregates(self) -> List[Tuple[Dict[str, Any], List[str]]]:
        """Every aggregate, with the full names of the blocks it combines."""
        known = self._known()
        return [(g, [q for ref in g.get('targets') or []
                     for q in [resolve_reference(_js_string(ref), system_of(g), known)] if q is not None])
                for g in self._raw.get('block_reductions') or []]

    def _targets_give(self, targets: Sequence[str], kin: ListKin) -> List[str]:
        """What an aggregate of these blocks is indexed by: it combines them element
        by element, so it has to be wide enough to reach every one of them."""
        return united_dims([self._effective_dims(hit[1]) for hit in map(self._find, targets) if hit], kin)

    def _sync_reduction_dims(self, name: Optional[str] = None, was: Optional[Mapping[int, Sequence[str]]] = None
                             ) -> List[str]:
        known = self._known()
        kin = ListKin(self._lists())
        touched = []
        for o in self._raw.get('index_reductions') or []:
            if not o.get('target'):
                continue
            q = resolve_reference(_js_string(o['target']), system_of(o), known)
            if q is None or (name is not None and q != name):
                continue
            hit = self._find(q)
            if hit is None:
                continue
            dims = self._effective_dims(hit[1])
            keep = self._reduced_of(o.get('index_lists') or [], dims, kin)
            reduced = keep if keep in dims else (dims[0] if dims else None)
            nxt = [d for d in dims if d != reduced]
            if (o.get('index_lists') or []) == nxt:
                continue
            o['index_lists'] = nxt
            _fit_entries(o, kin)
            touched.append(o.get('name'))
        for g, targets in self._aggregates():
            if name is not None and name not in targets:
                continue
            have = g.get('index_lists') or []
            before = (was or {}).get(id(g))
            nxt = _following_dims(have, self._targets_give(targets, kin), kin, before, lambda d: before is not None)
            if nxt is None or nxt == have:
                continue
            g['index_lists'] = nxt
            _fit_entries(g, kin)
            touched.append(g.get('name'))
        return touched

    def _index_of(self, block: Block, at: Index) -> Dict[str, str]:
        dims = block.index_lists
        if at is None:
            return {}
        if isinstance(at, str):
            if len(dims) == 1:
                index = {dims[0]: at}
            else:
                matches = [d for d in dims if at in self.index_list(d).indices]
                if len(matches) != 1:
                    raise EditError(f"'{at}' is ambiguous for {block.name}, which is indexed by "
                                    f"{', '.join(dims) or 'nothing'}: give the index as {{list: index}}")
                index = {matches[0]: at}
        elif isinstance(at, Mapping):
            index = {str(k): str(v) for k, v in at.items()}
        else:
            seq = list(at)
            if len(seq) != len(dims):
                raise EditError(f'{block.name} has {len(dims)} dimension(s) and the index gives {len(seq)}')
            index = {d: str(i) for d, i in zip(dims, seq) if i is not None}
        for lst_name, idx in index.items():
            if lst_name not in dims:
                raise EditError(f"'{block.qualified_name}' is not indexed by '{lst_name}'")
            lst = self._list_any(lst_name)
            if lst is None or idx not in [index_name(i) for i in lst.get('indices') or []]:
                raise EditError(f"'{idx}' is not an index of '{lst_name}'")
        return index

    def _set_entry(self, block: Block, index: Dict[str, str], values: Dict[str, Any]) -> Dict[str, Any]:
        raw = block.raw
        if block.kind in ('farfield', 'waste_package'):
            nuclide_keys = FARF_NUCLIDE_KEYS if block.kind == 'farfield' else WASTE_NUCLIDE_KEYS
            material = self.material_dimension()
            if material in index:
                wrong = [k for k in values if k not in nuclide_keys]
                if wrong:
                    raise EditError(f"{block.name}: {', '.join(wrong)} hold one value whatever the nuclide; "
                                    f"only {', '.join(nuclide_keys)} are per nuclide")
        if not isinstance(raw.get('entries'), list):
            raw['entries'] = []
        entry = next((e for e in raw['entries'] if (e.get('index') or {}) == index), None)
        if entry is None:
            entry = {'index': dict(index)}
            raw['entries'].append(entry)
        entry.update(values)
        return entry

    # --- adding blocks ------------------------------------------------------------------------

    def _check_new_name(self, name: str, system: str, allow: Optional[str] = None) -> None:
        problem = name_problem(name)
        if problem:
            raise EditError(problem)
        target = qualify(system, name)
        if target != allow and self._find(target) is not None:
            raise EditError(f"'{name}' is already used by another block"
                            + (f" in '{system}'." if system else '.'))
        if target != allow and target in self._system_set():
            raise EditError(f"'{name}' is already used by a sub-system.")
        reader = None if target == allow else read_past(self._raw, system, self._known())(name)
        if reader is not None:
            raise EditError(f'{takes_its_place(reader, name, system)} Choose another name.')

    def _id_taken(self, qname: str) -> bool:
        return self._find(qname) is not None or qname in self._system_set()

    def unique_name(self, base: str, system: str = '') -> str:
        """``base``, or ``base1``, ``base2``, ... -- the first name free in
        ``system``: neither a block's nor a sub-system's, nor one by which an
        equation there reads a block of the top level."""
        read = read_past(self._raw, system, self._known())

        def free(local: str) -> bool:
            return not self._id_taken(qualify(system, local)) and read(local) is None
        if free(base):
            return base
        for i in range(1, 100000):
            if free(f'{base}{i}'):
                return f'{base}{i}'
        raise EditError(f"Could not find a free name based on '{base}'")

    def _name_for(self, kind: str, name: Optional[str], system: str) -> str:
        return name if name is not None else self.unique_name(DEFAULT_NAME[kind], system)

    def _check_system(self, system: str) -> None:
        if system and system not in self._system_set():
            raise EditError(f"No sub-system named '{system}'")

    def _append(self, collection: str, raw: Dict[str, Any], system: str,
                position: Optional[Any] = None, system_first: bool = False) -> Block:
        """Checks a new block's name and puts it in the model, its sub-system
        written where the application writes it."""
        self._check_system(system)
        self._check_new_name(raw['name'], system)
        if system:
            raw = {'system': system, **raw} if system_first else {**raw, 'system': system}
        if not isinstance(self._raw.get(collection), list):
            self._raw[collection] = []
        self._raw[collection].append(raw)
        self._register(collection, raw)
        b = _view_of(self, collection, raw)
        if position is not None:
            self._set_position(b.qualified_name, _position_of(position))
        return b

    @staticmethod
    def _extras(raw: Dict[str, Any], comment: Optional[str], symbol: Optional[str]) -> None:
        if comment:
            raw['comment'] = comment
        if symbol:
            raw['symbol'] = symbol

    def _dims_for(self, kind: str, index_lists: Optional[Sequence[str]]) -> List[str]:
        return self._check_dims(kind, list(index_lists)) if index_lists is not None \
            else self.default_dimensions(kind)

    def add_compartment(self, name: Optional[str] = None, initial: Any = '0', *,
                        unit: Optional[str] = None, index_lists: Optional[Sequence[str]] = None,
                        system: str = '', dydt: Any = None, non_negative: bool = True,
                        handle_decay: bool = True, abstol: Optional[float] = None,
                        comment: Optional[str] = None, symbol: Optional[str] = None,
                        position: Optional[XY] = None) -> Compartment:
        """Adds a compartment: a state variable holding an inventory.

        ``initial`` is the initial inventory (a number or a constant equation);
        set it per index with :meth:`Block.set_value`. ``index_lists`` defaults
        to the radionuclides when the model has any, and ``unit`` to the
        model's decay unit. ``dydt`` is an optional extra term in the rate of
        change; ``non_negative`` keeps the inventory from going below zero;
        ``handle_decay`` applies decay and ingrowth along its radionuclides;
        ``abstol`` is its own absolute tolerance. ``position`` is where it is
        drawn, ``(x, y)``; the application places what has none.
        """
        n = self._name_for('compartment', name, system)
        raw: Dict[str, Any] = {'name': n, 'initial': equation_text(initial),
                               'unit': unit if unit is not None else self.decay_unit,
                               'handle_decay': bool(handle_decay),
                               'index_lists': self._dims_for('compartment', index_lists)}
        if dydt is not None:
            raw['dydt'] = equation_text(dydt)
        if not non_negative:
            raw['non_negative'] = False
        if abstol is not None:
            v = Compartment.abstol.coerce(abstol)
            if not v > 0:
                raise EditError(f'{n}: an absolute tolerance has to be greater than zero')
            raw['abstol'] = v
        self._extras(raw, comment, symbol)
        return self._append('compartments', raw, system, position)  # type: ignore[return-value]

    def add_parameter(self, name: Optional[str] = None, value: Any = 0, *, unit: str = '',
                      index_lists: Optional[Sequence[str]] = None, system: str = '',
                      distribution: Optional[Dict[str, Any]] = None, comment: Optional[str] = None,
                      symbol: Optional[str] = None, position: Optional[XY] = None) -> Parameter:
        """Adds a parameter: a constant, one per index when indexed.

        ``distribution`` is what a probabilistic run draws it from (a dict from
        :mod:`kompartment.distributions`). Not indexed unless ``index_lists`` says so.
        """
        n = self._name_for('parameter', name, system)
        raw: Dict[str, Any] = {'name': n, 'value': 0, 'unit': unit,
                               'index_lists': self._dims_for('parameter', index_lists)}
        self._extras(raw, comment, symbol)
        draft = Parameter(self, raw)
        draft.value = value
        if distribution is not None:
            draft.distribution = distribution
        return self._append('parameters', raw, system, position)  # type: ignore[return-value]

    def add_expression(self, name: Optional[str] = None, equation: Any = '0', *, unit: str = '',
                       index_lists: Optional[Sequence[str]] = None, system: str = '',
                       comment: Optional[str] = None, symbol: Optional[str] = None,
                       position: Optional[XY] = None) -> Expression:
        """Adds an expression: an algebraic quantity worked out from the state.

        Indexed by the radionuclides by default when the model has any; pass
        ``index_lists=[]`` for a single value.
        """
        n = self._name_for('expression', name, system)
        raw: Dict[str, Any] = {'name': n, 'equation': equation_text(equation), 'unit': unit,
                               'index_lists': self._dims_for('expression', index_lists)}
        self._extras(raw, comment, symbol)
        return self._append('expressions', raw, system, position)  # type: ignore[return-value]

    def _endpoint(self, name: Optional[str], end: str) -> Optional[str]:
        """A connection end as the application stores it: qualified, a
        transport meaning its End as a donor and its Begin as a receiver."""
        if name is None:
            return None
        q = name
        if q in self.transports:
            p = self._transport_parts(q)
            part = p['end'] if end == 'from' else p['begin']
            if part is None:
                raise EditError(f"'{name}' has no {'End' if end == 'from' else 'Begin'} compartment, so there "
                                f"is nothing in it to connect {'from' if end == 'from' else 'to'}.")
            q = qualified_name(part)
        kind = self._kind_of(q)
        if kind is None:
            raise EditError(f"'{name}' is not a block in this model")
        if kind not in HOLDS_INVENTORY:
            raise EditError(f"'{name}' is not a compartment")
        apart = no_flux_why(None, kind, {'to': q}) if end == 'to' else ''
        if apart:
            raise EditError(apart)
        return q

    def _refuse_apart(self, source: Optional[str], target: Optional[str]) -> None:
        """Refuses a flux between two blocks that none may run between (:mod:`kompartment.ends`); None is
        outside the model."""
        kinds = [self._kind_of(q) if q is not None else None for q in (source, target)]
        apart = no_flux_why(kinds[0], kinds[1], {'from': source, 'to': target})
        if apart:
            raise EditError(apart)

    def _release_taken(self, path: str, allow: Optional[str] = None) -> str:
        held = [t for t in self._raw.get('transfers') or [] if t.get('from') == path and qualified_name(t) != allow]
        if not held:
            return ''
        to = held[0].get('to') or 'outside the model'
        return (f"{path} already delivers its release to {to}, as '{held[0].get('name')}'. A block has "
                'one release, and a second line carrying it would deliver the whole of it again.')

    def add_transfer(self, source: Optional[str], target: Optional[str], rate: Any = '0', *,
                     name: Optional[str] = None, multiply_by_donor: Optional[bool] = None,
                     index_lists: Optional[Sequence[str]] = None, system: Optional[str] = None,
                     sum_extra_indices: bool = False, comment: Optional[str] = None,
                     symbol: Optional[str] = None) -> Transfer:
        """Adds a transfer from ``source`` to ``target`` -- either may be
        ``None``, for outside the model -- by qualified names.

        ``rate`` is a rate coefficient, multiplied by the donor's inventory,
        unless ``multiply_by_donor`` is off (an absolute flux); it is on by
        default when there is a donor. The name defaults to ``Source_Target``.
        The transfer lives in its donor's sub-system (its receiver's when there
        is no donor), and is indexed by what its two ends share. Its unit
        follows from the donor and the time unit. A transfer out of a far-field
        path or waste packages carries their release: its rate is their name,
        and a block has one release.
        """
        src = self._endpoint(source, 'from')
        tgt = self._endpoint(target, 'to')
        if src is None and tgt is None:
            raise EditError('A transfer needs a source, a target, or both')
        if src is not None and src == tgt:
            raise EditError('A transfer cannot start and end at the same compartment')
        self._refuse_apart(src, tgt)
        release = src is not None and self._kind_of(src) in RELEASING
        if release:
            taken = self._release_taken(src)  # type: ignore[arg-type]
            if taken:
                raise EditError(taken)
        home = system if system is not None else parent_of(src if src is not None else tgt)
        base = f'{base_name(src)}_{base_name(tgt)}' if src and tgt else 'T'
        n = name if name is not None else self.unique_name(base, home)
        if index_lists is not None:
            dims = self._check_dims('transfer', list(index_lists))
        else:
            lists = self._lists()
            dims = self._ends_give({'from': src, 'to': tgt}, lists, ListKin(lists))
        raw: Dict[str, Any] = {
            'name': n, 'from': src, 'to': tgt,
            'rate': src if release else equation_text(rate),
            'multiply_by_donor': False if release else (
                bool(multiply_by_donor) if multiply_by_donor is not None else src is not None),
            'index_lists': dims,
        }
        unit = self._transfer_unit(raw)
        if unit:
            raw['unit'] = unit
        if sum_extra_indices:
            raw['sum_extra_indices'] = True
        self._extras(raw, comment, symbol)
        return self._append('transfers', raw, home, system_first=True)  # type: ignore[return-value]

    def add_inflow(self, target: str, rate: Any = '0', *, name: Optional[str] = None,
                   index_lists: Optional[Sequence[str]] = None, system: Optional[str] = None,
                   sum_extra_indices: bool = False, comment: Optional[str] = None,
                   symbol: Optional[str] = None) -> Inflow:
        """Adds an inflow (source term): an absolute flux into ``target`` -- a
        compartment or a far-field path -- from outside the model. It lives in
        its target's sub-system and is indexed as its target is."""
        if not target:
            raise EditError('A source needs a target compartment')
        tgt = self._endpoint(target, 'to')
        assert tgt is not None
        home = system if system is not None else parent_of(tgt)
        n = self._name_for('inflow', name, home)
        if index_lists is not None:
            dims = self._check_dims('inflow', list(index_lists))
        else:
            shared = self._transfer_dims({'from': None, 'to': tgt})
            dims = list(shared['dims']) if shared is not None else self.default_dimensions('inflow')
        raw: Dict[str, Any] = {'name': n, 'to': tgt, 'rate': equation_text(rate)}
        unit = self._inflow_unit(raw)
        if unit:
            raw['unit'] = unit
        raw['index_lists'] = dims
        if sum_extra_indices:
            raw['sum_extra_indices'] = True
        self._extras(raw, comment, symbol)
        return self._append('inflows', raw, home)  # type: ignore[return-value]

    add_source = add_inflow

    def add_lookup(self, name: Optional[str] = None, points: Optional[Sequence[Sequence[Any]]] = None, *,
                   interpolation: str = 'linear', cyclic: bool = False, argument: Optional[str] = None,
                   unit: str = '', index_lists: Optional[Sequence[str]] = None, system: str = '',
                   comment: Optional[str] = None, symbol: Optional[str] = None,
                   position: Optional[XY] = None) -> Lookup:
        """Adds a lookup table: a value following ``points`` ``[(x, y), ...]``.

        Read at the simulation clock, or -- with an ``argument`` -- called from
        equations as ``Name(x)``. ``interpolation`` is one of ``linear`` (end
        values held beyond the points), ``extrapolate``, ``below``, ``above``,
        ``nearest``. Without points it is a flat line at zero over the run.
        """
        if interpolation not in INTERPOLATIONS:
            raise EditError(f"'{interpolation}' is not an interpolation rule ({', '.join(INTERPOLATIONS)})")
        n = self._name_for('lookup', name, system)
        if points is None:
            sim = self._raw.get('simulation') or {}
            start = _js_number(sim.get('start_time') if sim.get('start_time') is not None else 0)
            end = _js_number(sim.get('end_time') if sim.get('end_time') is not None else 1)
            start = start if math.isfinite(start) else 0
            points = [[start, 0], [end if math.isfinite(end) and end > start else start + 1, 0]]
        raw: Dict[str, Any] = {'name': n, 'unit': unit, 'interpolation': interpolation,
                               'cyclic': bool(cyclic), 'points': [],
                               'index_lists': self._dims_for('lookup', index_lists)}
        self._extras(raw, comment, symbol)
        draft = Lookup(self, raw)
        draft.points = points  # type: ignore[assignment]
        if argument:
            draft.argument = argument
        return self._append('lookups', raw, system, position)  # type: ignore[return-value]

    def add_index_reduction(self, name: Optional[str] = None, target: Optional[str] = None, *,
                            over: Optional[str] = None, operation: str = 'sum',
                            percentile: Optional[float] = None, unit: str = '', system: str = '',
                            comment: Optional[str] = None, symbol: Optional[str] = None,
                            position: Optional[XY] = None) -> IndexReduction:
        """Adds an index reduction: ``target`` reduced along one of its index
        lists (``over``; its first by default) -- ``sum``, ``product``, ``min``,
        ``max``, ``mean`` or ``percentile`` (with ``percentile``, 0 to 100).
        ``target`` is written as an equation would write it from ``system``."""
        if operation not in OPERATIONS:
            raise EditError(f"'{operation}' is not a reduction ({', '.join(OPERATIONS)})")
        if operation == 'percentile' and not (percentile is not None and 0 <= float(percentile) <= 100):
            raise EditError('A percentile reduction needs a percentile between 0 and 100')
        n = self._name_for('index_reduction', name, system)
        raw: Dict[str, Any] = {'name': n, 'target': None, 'operation': operation, 'unit': unit,
                               'index_lists': []}
        if percentile is not None:
            raw['percentile'] = percentile
        self._extras(raw, comment, symbol)
        if target:
            raw['target'], raw['index_lists'] = target, self._reduction_dims(system, target, over, [])
        return self._append('index_reductions', raw, system, position)  # type: ignore[return-value]

    def set_reduction_target(self, name: str, target: Optional[str], *, over: Optional[str] = None) -> None:
        """Points an index reduction at a block and re-derives its dimensions:
        the target's, less the one it reduces over (``over``; else the one it
        reduced before, when the new target has it; else the first)."""
        b = self.block(name)
        if b.kind != 'index_reduction':
            raise EditError(f"'{name}' is not an index operation")
        if not target:
            b.raw['target'] = None
            return
        b.raw['index_lists'] = self._reduction_dims(b.system, target, over, b.raw.get('index_lists') or [])
        b.raw['target'] = target
        _fit_entries(b.raw, ListKin(self._lists()))
        b.raw.pop('per_nuclide', None)

    def _reduction_dims(self, system: str, target: str, over: Optional[str], own: Sequence[str]) -> List[str]:
        hit = self._find(self.meant_by(target, system))
        if hit is None:
            raise EditError(f"No block named '{target}'")
        dims = self._effective_dims(hit[1])
        if over is not None and over not in dims:
            raise EditError(f"'{qualified_name(hit[1])}' is not indexed by '{over}'")
        keep = over if over is not None else self._reduced_of(own, dims, ListKin(self._lists()))
        reduced = keep if keep in dims else (dims[0] if dims else None)
        return [d for d in dims if d != reduced]

    def add_block_reduction(self, name: Optional[str] = None, targets: Sequence[str] = (), *,
                            operation: str = 'sum', unit: str = '', system: str = '',
                            comment: Optional[str] = None, symbol: Optional[str] = None,
                            position: Optional[XY] = None) -> BlockReduction:
        """Adds a block reduction (aggregate): several blocks combined
        element-wise -- ``sum``, ``product``, ``min``, ``max`` or ``mean`` --
        indexed by the union of their dimensions."""
        if operation not in AGGREGATE_OPERATIONS:
            raise EditError(f"'{operation}' is not a reduction an aggregate can do "
                            f"({', '.join(AGGREGATE_OPERATIONS)})")
        n = self._name_for('block_reduction', name, system)
        raw: Dict[str, Any] = {'name': n, 'targets': [], 'operation': operation, 'unit': unit,
                               'index_lists': []}
        self._extras(raw, comment, symbol)
        raw['targets'], raw['index_lists'] = list(targets), self._aggregate_dims(system, targets)
        return self._append('block_reductions', raw, system, position)  # type: ignore[return-value]

    def set_aggregate_targets(self, name: str, targets: Sequence[str]) -> None:
        """Sets what a block reduction combines, and re-derives its dimensions."""
        b = self.block(name)
        if b.kind != 'block_reduction':
            raise EditError(f"'{name}' is not an aggregate")
        b.raw['index_lists'] = self._aggregate_dims(b.system, targets)
        b.raw['targets'] = list(targets)
        _fit_entries(b.raw, ListKin(self._lists()))

    def _aggregate_dims(self, system: str, targets: Sequence[str]) -> List[str]:
        names = []
        for ref in targets:
            q = self.meant_by(ref, system)
            if self._find(q) is None:
                raise EditError(f"No block named '{ref}'")
            names.append(q)
        return self._targets_give(names, ListKin(self._lists()))

    def add_function(self, name: Optional[str] = None, parameters: Sequence[str] = ('x',),
                     equation: Any = '', *, unit: str = '', system: str = '',
                     comment: Optional[str] = None) -> Function:
        """Adds a function: a body (``equation``) in terms of its ``parameters``,
        callable from any equation as ``name(a, b)``."""
        n = self._name_for('function', name, system)
        raw: Dict[str, Any] = {'name': n, 'parameters': [], 'equation': equation_text(equation), 'unit': unit}
        if comment:
            raw['comment'] = comment
        raw['parameters'] = self._function_parameters(parameters)
        return self._append('functions', raw, system, system_first=True)  # type: ignore[return-value]

    def set_function_parameters(self, name: str, parameters: Sequence[str]) -> None:
        """Sets a function's parameters: names, not repeated, not reserved, not a block's."""
        b = self.block(name)
        if b.kind != 'function':
            raise EditError(f"No function named '{name}'")
        b.raw['parameters'] = self._function_parameters(parameters)

    def _function_parameters(self, parameters: Sequence[str]) -> List[str]:
        taken = self._idx()
        out: List[str] = []
        for p in parameters:
            p = str(p if p is not None else '').strip(JS_WHITESPACE)
            if not p:
                continue
            if not NAME_RE.fullmatch(p):
                raise EditError(f"'{p}' is not a valid parameter name: letters, digits and underscore, "
                                'not starting with a digit.')
            if p in RESERVED:
                raise EditError(f"'{p}' is the name of a built-in function.")
            if p in out:
                raise EditError(f"'{p}' is named twice.")
            if p in taken:
                raise EditError(f"'{p}' is already a block in this model, so the body would have no way to "
                                'mean the block. Choose another name for the parameter.')
            out.append(p)
        return out

    def _recorder(self, kind: str, name: Optional[str], watched: Any, fields: Dict[str, Any], unit: str,
                  system: str, comment: Optional[str], index_lists: Optional[Sequence[str]],
                  position: Optional[XY]) -> Block:
        n = self._name_for(kind, name, system)
        if index_lists is not None:
            dims = self._check_dims(kind, list(index_lists))
        else:
            dims = []
            if watched is not None and str(watched).strip(JS_WHITESPACE):
                q = resolve_reference(str(watched).strip(JS_WHITESPACE), system, self._known()) or str(watched)
                hit = self._find(q)
                dims = self._effective_dims(hit[1]) if hit else []
        raw: Dict[str, Any] = {'name': n, 'index_lists': dims, 'unit': unit, **fields}
        if comment:
            raw['comment'] = comment
        return self._append(RECORDER_COLLECTION[kind], raw, system, position)

    def add_min_max(self, name: Optional[str] = None, target: Any = '0', *, operation: str = 'max',
                    reset_trigger: Optional[str] = None, start_trigger: Optional[str] = None,
                    stop_trigger: Optional[str] = None, unit: str = '', system: str = '',
                    index_lists: Optional[Sequence[str]] = None, comment: Optional[str] = None,
                    position: Optional[XY] = None) -> MinMax:
        """Adds a min/max: the largest (or smallest) value ``target`` has taken,
        indexed as the block it watches. The triggers name trigger blocks that
        restart, start or stop it."""
        if operation not in EXTREMES:
            raise EditError(f"'{operation}' is not a min/max operation ({', '.join(EXTREMES)})")
        return self._recorder('min_max', name, target, {
            'target': equation_text(target), 'operation': operation, 'reset_trigger': reset_trigger,
            'start_trigger': start_trigger, 'stop_trigger': stop_trigger,
        }, unit, system, comment, index_lists, position)  # type: ignore[return-value]

    def add_running_mean(self, name: Optional[str] = None, target: Any = '0', *,
                         reset_trigger: Optional[str] = None, start_trigger: Optional[str] = None,
                         stop_trigger: Optional[str] = None, unit: str = '', system: str = '',
                         index_lists: Optional[Sequence[str]] = None, comment: Optional[str] = None,
                         position: Optional[XY] = None) -> RunningMean:
        """Adds a running mean: the mean of ``target`` over the time it has recorded."""
        return self._recorder('running_mean', name, target, {
            'target': equation_text(target), 'reset_trigger': reset_trigger,
            'start_trigger': start_trigger, 'stop_trigger': stop_trigger,
        }, unit, system, comment, index_lists, position)  # type: ignore[return-value]

    def add_snapshot(self, name: Optional[str] = None, target: Any = '0', trigger: Optional[str] = None, *,
                     initial: Any = '0', unit: str = '', system: str = '',
                     index_lists: Optional[Sequence[str]] = None, comment: Optional[str] = None,
                     position: Optional[XY] = None) -> Snapshot:
        """Adds a snapshot: ``target`` as it was when ``trigger`` last fired,
        ``initial`` until then."""
        return self._recorder('snapshot', name, target, {
            'target': equation_text(target), 'trigger': trigger, 'initial': equation_text(initial),
        }, unit, system, comment, index_lists, position)  # type: ignore[return-value]

    def add_delay(self, name: Optional[str] = None, target: Any = '0', delay: Any = '0', *, unit: str = '',
                  system: str = '', index_lists: Optional[Sequence[str]] = None,
                  comment: Optional[str] = None, position: Optional[XY] = None) -> Delay:
        """Adds a delay: ``target`` as it was ``delay`` ago."""
        return self._recorder('delay', name, target, {
            'target': equation_text(target), 'delay': equation_text(delay),
        }, unit, system, comment, index_lists, position)  # type: ignore[return-value]

    def add_trigger(self, name: Optional[str] = None, first: Any = '0', second: Any = '0', *,
                    direction: str = 'rising', unit: str = '', system: str = '',
                    index_lists: Optional[Sequence[str]] = None, comment: Optional[str] = None,
                    position: Optional[XY] = None) -> Trigger:
        """Adds a trigger: the instant ``first`` crosses ``second`` (``rising``,
        ``falling`` or ``both``). The solver stops there, and recorders and
        snapshots can be driven by it."""
        if direction not in DIRECTIONS:
            raise EditError(f"'{direction}' is not a crossing direction ({', '.join(DIRECTIONS)})")
        return self._recorder('trigger', name, first, {
            'first': equation_text(first), 'second': equation_text(second), 'direction': direction,
        }, unit, system, comment, index_lists, position)  # type: ignore[return-value]

    def add_farfield(self, name: Optional[str] = None, *, index_lists: Optional[Sequence[str]] = None,
                     system: str = '', comment: Optional[str] = None, position: Optional[XY] = None,
                     **settings: Any) -> Farfield:
        """Adds a far-field path (FARFCOMP), indexed by the radionuclides when the
        model has them and by nothing otherwise (one quantity that does not
        decay; ``index_lists`` may name any list, a chemical species list say),
        with the defaults of a new path for every setting not given (``tw``,
        ``surface``, ``f``, ``aw``, ``aperture``, ``kd_f``, ``kd_m``, ``de_m``,
        ``eps_m``, ``rho_m``, ``pe``, ``pen_dep``, ``pen_dep_0``, ``n_f``,
        ``n_m``, ``o_b``, ``n_b``, ``grid``, ``handle_decay``, ``report_cells``
        -- see :class:`Farfield`)."""
        material = self.material_dimension()
        unknown = [k for k in settings if k not in FARF_DEFAULTS and k not in FARF_OPTIONAL_KEYS]
        if unknown:
            raise EditError(f"A far-field path has no setting {', '.join(map(repr, unknown))}")
        n = self._name_for('farfield', name, system)
        raw: Dict[str, Any] = {'name': n, **copy.deepcopy(FARF_DEFAULTS),
                               'unit': f"{self.decay_unit}/{self._time_unit()}",
                               'index_lists': self._check_dims('farfield', list(index_lists))
                               if index_lists is not None else ([material] if material else [])}
        if comment:
            raw['comment'] = comment
        draft = Farfield(self, raw)
        for k, v in settings.items():
            setattr(draft, k, v)
        return self._append('farfields', raw, system, position)  # type: ignore[return-value]

    def add_waste_package(self, name: Optional[str] = None, *, failure: str = 'never',
                          index_lists: Optional[Sequence[str]] = None, system: str = '',
                          comment: Optional[str] = None, position: Optional[XY] = None,
                          **settings: Any) -> WastePackage:
        """Adds a set of waste packages, indexed by the radionuclides when the
        model has any. ``failure`` and the settings its law reads (``fail_at``,
        ``fail_from``, ``fail_to``, ``fail_start``, ``fail_rate``, ``fail_scale``,
        ``fail_shape``), and ``inventory``, ``irf``, ``degradation_rate``,
        ``packages``, ``handle_decay`` may be given."""
        unknown = [k for k in settings if k not in WASTE_DEFAULTS or k == 'failure']
        if unknown:
            raise EditError(f"Waste packages have no setting {', '.join(map(repr, unknown))} here")
        material = self.material_dimension()
        n = self._name_for('waste_package', name, system)
        raw: Dict[str, Any] = {'name': n, **copy.deepcopy(WASTE_DEFAULTS),
                               'unit': f"{self.decay_unit}/{self._time_unit()}",
                               'index_lists': self._check_dims('waste_package', list(index_lists))
                               if index_lists is not None else ([material] if material else [])}
        if comment:
            raw['comment'] = comment
        draft = WastePackage(self, raw)
        for k, v in settings.items():
            setattr(draft, k, v)
        if failure != 'never':
            draft.set_failure(failure)
        return self._append('waste_packages', raw, system, position)  # type: ignore[return-value]

    def add_event(self, name: Optional[str] = None, *, timing: str = 'at', at: Any = '', rate: Any = '',
                  start: Any = '', until: Any = '', trigger: Any = '', sampled: bool = True, system: str = '',
                  comment: Optional[str] = None, position: Optional[XY] = None) -> Event:
        """Adds a disruptive event: once ``at`` a time (``timing='at'``), at
        random at ``rate`` per unit time between ``start`` and ``until``
        (``timing='poisson'``; blank is the run's start and end), or every time
        the trigger named ``trigger`` fires (``timing='trigger'``). Give it
        actions with :meth:`Event.add_fail_action` and :meth:`Event.add_move_action`."""
        n = self._name_for('event', name, system)
        raw: Dict[str, Any] = {'name': n, **copy.deepcopy(EVENT_DEFAULTS), 'unit': '', 'index_lists': []}
        if comment:
            raw['comment'] = comment
        draft = Event(self, raw)
        draft.timing = timing
        draft.at, draft.rate, draft.start, draft.until = at, rate, start, until
        draft.trigger = trigger
        draft.sampled = sampled
        return self._append('events', raw, system, position)  # type: ignore[return-value]

    # --- connections and releases ---------------------------------------------------------------

    def set_connection_end(self, name: str, end: str, target: Optional[str]) -> Block:
        """Re-attaches one end (``'from'`` or ``'to'``) of a transfer or inflow;
        ``None`` is outside the model. A transfer moves with its donor."""
        b = self.block(name)
        if end not in ('from', 'to'):
            raise EditError(f"'{end}' is not an end of a connection (from, to)")
        if b.kind == 'inflow':
            if end == 'from':
                raise EditError('A source always comes from outside the model')
            if target is None:
                raise EditError('A source needs a target compartment')
            to = self._endpoint(target, 'to')
            settle = self._before_moving(b.raw)
            b.raw['to'] = to
            settle()
            return self._rehome(b)
        if b.kind != 'transfer':
            raise EditError(f"'{name}' is not a connection")
        new = self._endpoint(target, end)
        other = b.raw.get('to') if end == 'from' else b.raw.get('from')
        if new is not None and new == other:
            raise EditError('A transfer cannot start and end at the same compartment')
        if new is None and other is None:
            raise EditError('A transfer needs a compartment at one end at least')
        self._refuse_apart(*((new, other) if end == 'from' else (other, new)))
        if end == 'from' and new is not None and self._kind_of(new) in RELEASING:
            taken = self._release_taken(new, allow=b.qualified_name)
            if taken:
                raise EditError(taken)
        settle = self._before_moving(b.raw)
        b.raw[end] = new
        settle()
        if b.raw.get('from') is None:
            b.raw['multiply_by_donor'] = False
        if b.raw.get('from') is not None and self._kind_of(b.raw['from']) in RELEASING:
            b.raw['rate'] = b.raw['from']
            b.raw['multiply_by_donor'] = False
        return self._rehome(b)

    def _before_moving(self, conn: Dict[str, Any]) -> Callable[[], None]:
        """Ready to settle what a connection's ends decide, once one of them has
        been moved: its own lists, and those of a transport it feeds or is fed
        by. Asked for before the move, for what it was given then."""
        lists = self._lists()
        kin = ListKin(lists)
        was = self._ends_give(conn, lists, kin)
        chains = self._chains_given(lists)

        def settle() -> None:
            self._sync_transport_inheritance(lists, chains)
            self._settle_connection(conn, self._ends_give(conn, lists, kin), kin, was)
        return settle

    def _rehome(self, b: Block) -> Block:
        home = parent_of(b.raw.get('from') if b.raw.get('from') is not None else b.raw.get('to'))
        if b.system == home:
            return b
        return self.block(self.move_block(b.qualified_name, home))

    def set_release(self, path: str, to: Optional[str]) -> Optional[Transfer]:
        """Sends a far-field path's or waste packages' release to a compartment,
        or nowhere (``None``: the release is only read, by name). A block has
        one release, so pointing it somewhere new moves the one there is."""
        b = self.block(path)
        if b.kind not in RELEASING:
            raise EditError(f"'{path}' has no release to send anywhere")
        held = [t for t in self._raw.get('transfers') or [] if t.get('from') == b.qualified_name]
        if to is None or to == '':
            for t in held:
                self.delete_block(qualified_name(t))
            return None
        target = self._endpoint(to, 'to')
        self._refuse_apart(b.qualified_name, target)
        if len(held) == 1 and held[0].get('to') == target:
            return self.block(qualified_name(held[0]))  # type: ignore[return-value]
        if held:
            for t in held[1:]:
                self.delete_block(qualified_name(t))
            return self.set_connection_end(qualified_name(held[0]), 'to', target)  # type: ignore[return-value]
        return self.add_transfer(b.qualified_name, target)

    # --- the equations of the model, walked ---------------------------------------------------

    def _all_raw(self) -> Iterator[Dict[str, Any]]:
        for collection in COLLECTIONS:
            for b in self._raw.get(collection) or []:
                if isinstance(b, dict):
                    yield b

    def _each_equation(self, fn: EquationVisitor) -> None:
        each_equation(self._raw, fn)

    def _each_target(self, fn: TargetVisitor) -> None:
        each_target(self._raw, fn)

    def references_graph(self) -> Dict[str, List[str]]:
        """Every block's qualified name -> the blocks it reads: in its
        equations, as its targets, at its ends, in its actions."""
        known = self._known()
        reads: Dict[str, List[str]] = {q: [] for q in self._idx()}

        def note(referrer: str, target: Optional[str]) -> None:
            if target is None or target == referrer or target not in reads:
                return
            lst = reads.setdefault(referrer, [])
            if target not in lst:
                lst.append(target)

        def equation(text: str, system: str, block: Dict[str, Any], locals_: Optional[Set[str]]) -> None:
            for q in references_in(text, system, known, locals_):
                note(qualified_name(block), q)

        self._each_equation(equation)  # type: ignore[arg-type]

        def target(ref: str, system: str, block: Dict[str, Any]) -> str:
            note(qualified_name(block), resolve_reference(ref.strip(JS_WHITESPACE), system, known))
            return ref

        self._each_target(target)
        for t in self._raw.get('transfers') or []:
            note(qualified_name(t), t.get('from'))
            note(qualified_name(t), t.get('to'))
        for s in self._raw.get('inflows') or []:
            note(qualified_name(s), s.get('to'))
        for d in self._raw.get('events') or []:
            for a in d.get('actions') or []:
                for end in ('block', 'from', 'to'):
                    v = a.get(end)
                    if isinstance(v, str) and v.strip(JS_WHITESPACE):
                        note(qualified_name(d), resolve_reference(v.strip(JS_WHITESPACE), system_of(d), known))
        return reads

    def meant_by(self, reference: str, system: str = '') -> str:
        """The full name of the block a reference written in ``system`` means;
        the text itself where it means none."""
        written = _js_string(reference).strip(JS_WHITESPACE)
        return resolve_reference(written, system, self._known()) or written

    def read_from(self, names: Iterable[str], system: str = '') -> List[str]:
        """Those of some blocks, given by their full names, that can be read
        from inside ``system`` (:meth:`reference_to`)."""
        return [n for n in names if self.meant_by(n, system) == n]

    def reference_to(self, name: str, system: str = '') -> str:
        """The reference that reads a block, given by its full name, from inside
        ``system``: what to write in an equation there, or as a target.

        A block of the top level has none in a sub-system with a block of the
        same name: the name means the one there, and nothing else spells the
        other, so it is refused."""
        means = self.meant_by(name, system)
        if means != name:
            raise EditError(f"'{name}' of the top level cannot be read from inside '{system}': there that name "
                            f"means '{means}'. Rename or move one of the two first.")
        return name

    def reads(self, name: str) -> List[str]:
        """The blocks ``name`` reads: in its equations, as its targets, at its ends."""
        self.block(name)
        return self.references_graph().get(name, [])

    def references_to(self, name: str) -> List[str]:
        """The blocks that read ``name``: in an equation, as a reduction target,
        as a transfer end or in an event's action."""
        self.block(name)
        return [q for q, targets in self.references_graph().items() if name in targets]

    # --- renaming, moving, deleting ---------------------------------------------------------------

    def _refuse_misread(self, before: Callable[[str], bool], after: Callable[[str], bool],
                        new_name_of: Callable[[str], Optional[str]],
                        new_system_of: Callable[[str, Optional[Dict[str, Any]]], str]) -> None:
        """Refuses an edit that would leave a reference meaning another block,
        before anything is written.

        A block of the top level is written by its bare name, and from inside a
        sub-system with a block of the same name that name means the one there:
        nothing else spells the other. ``before`` is what a reference is read
        by, its text being as it was; ``after`` what it will be read by, once
        every block has the name and the sub-system the edit gives it."""
        misread: List[Dict[str, Any]] = []

        def look(q: str, system: str, block: Dict[str, Any], locals_: Optional[Set[str]] = None) -> None:
            means = new_name_of(q) or q
            where = new_system_of(system, block)
            # One the edit does not touch stays as it is written: by its path, which finds it
            # from anywhere, or by the bare name it is asked by.
            kept = means == q and where == system
            reference = q if kept else written_from(means, where, after, locals_)
            own = not kept and locals_ is not None and reference in locals_
            if own or resolve_reference(reference, where, after) != means:
                misread.append({'block': qualified_name(block), 'reference': reference, 'means': means,
                                'where': where, 'kept': kept, 'own': own})

        def equation(text: str, system: str, block: Dict[str, Any], locals_: Optional[Set[str]]) -> None:
            for q in references_in(text, system, before, locals_):
                look(q, system, block, locals_)

        def target(ref: str, system: str, block: Dict[str, Any]) -> str:
            q = resolve_reference(ref, system, before)
            if q is not None:
                look(q, system, block)
            return ref

        self._each_equation(equation)  # type: ignore[arg-type]
        self._each_target(target)
        if not misread:
            return
        s = misread[0]
        more = f' (and {len(misread) - 1} more)' if len(misread) > 1 else ''
        users = [x['block'] for x in misread]
        if s['kept']:
            raise EditError(f"{takes_its_place(s['block'], s['means'], s['where'])} Choose another name.{more}",
                            users)
        raise EditError(
            f"'{s['block']}' reads '{s['means']}', which from inside '{s['where'] or 'the top level'}' would "
            f"have to be written '{s['reference']}' -- and there that name "
            + ('is a parameter of its own. Rename one of the two first.' if s['own']
               else 'means a different block. Rename or move one of the two first.') + more, users)

    def _retarget_all(self, new_name_of: Callable[[str], Optional[str]],
                      new_system_of: Callable[[str, Optional[Dict[str, Any]]], str]) -> None:
        """Writes every reference in the model anew for the names and the
        sub-systems an edit gives its blocks: ``new_name_of`` says what a block
        will be called (``None``: as it is), ``new_system_of`` where what is
        written in a sub-system will be. Run before the blocks themselves are
        moved, and refused, with the model as it was, where a reference cannot
        be written so that it goes on meaning its block."""
        before = self._known()
        after = {new_name_of(n) or n for n in self._idx()}.__contains__
        self._refuse_misread(before, after, new_name_of, new_system_of)
        for conn in (self._raw.get('transfers') or []) + (self._raw.get('inflows') or []):
            for end in ('from', 'to'):
                if conn.get(end) is not None:
                    conn[end] = new_name_of(conn[end]) or conn[end]
        for d in self._raw.get('events') or []:
            for a in d.get('actions') or []:
                for end in ('block', 'from', 'to'):
                    if isinstance(a.get(end), str) and a[end]:
                        a[end] = new_name_of(a[end]) or a[end]

        def rewrite(text: str, system: str, block: Dict[str, Any], locals_: Optional[Set[str]]) -> str:
            def replace(q: str, _system: str) -> Optional[str]:
                to = new_name_of(q) or q
                where = new_system_of(system, block)
                # Nothing moved on either side: the text stays exactly as it was written.
                return None if to == q and where == system else written_from(to, where, after, locals_)
            return rewrite_references(text, system, before, replace, locals_)

        self._each_equation(rewrite)

        def target(ref: str, system: str, block: Dict[str, Any]) -> str:
            q = resolve_reference(ref, system, before)
            if q is None:
                return ref
            to = new_name_of(q) or q
            where = new_system_of(system, block)
            return ref if to == q and where == system else reference_from(to, where, after)

        self._each_target(target)
        # An app built on the model names blocks by their qualified names too;
        # and a shape of a scene may name a sub-system by its path, standing
        # for what it holds, which goes where the sub-system goes.
        def app_name_of(n: str) -> Optional[str]:
            to = new_name_of(n)
            if to:
                return to
            where = new_system_of(n, None)
            return where if where and where != n else None
        retarget_app_names(self._raw, app_name_of)
        # And so do the lists of names the model keeps outside its blocks: after
        # the indices, which are read against the lists of the block a text names,
        # while the blocks still have the names they had.
        moves: Dict[str, Dict[str, str]] = {}
        for collection, list_name in (('compartments', COMPARTMENT_LIST), ('transfers', TRANSFER_LIST)):
            m = {}
            for b in self._raw.get(collection) or []:
                was = qualified_name(b)
                to = new_name_of(was)
                if to and to != was:
                    m[was] = to
            if m:
                moves[list_name] = m
        self._retarget_block_indexes(moves)
        retarget_mentions(self._raw, app_name_of)

    def _mention_indexes(self, moves: Mapping[str, Mapping[str, str]]) -> None:
        """Index renames followed into what names a series outside the blocks."""
        def dims_of(name: str) -> Optional[List[str]]:
            b = next((b for b in self._all_raw() if qualified_name(b) == name), None)
            return None if b is None else self._effective_dims(b)

        def indices_of(name: str) -> List[str]:
            lst = self._list_any(name)
            return [index_name(i) for i in (lst or {}).get('indices') or []]
        retarget_mention_indexes(self._raw, moves, dims_of, indices_of)

    def _retarget_block_indexes(self, moves: Dict[str, Dict[str, str]]) -> None:
        if not any(moves.values()):
            return
        lists = self._lists()
        written: Dict[str, Optional[str]] = {}
        for list_name, m in moves.items():
            for frm, to in m.items():
                ambiguous = any(l.get('name') != list_name
                                and frm in [index_name(i) for i in l.get('indices') or []]
                                for l in lists)
                written[frm] = None if (ambiguous or frm in written) else to
        for b in self._all_raw():
            for e in b.get('entries') or []:
                ix = e.get('index')
                if not isinstance(ix, dict):
                    continue
                for list_name, m in moves.items():
                    was = ix.get(list_name)
                    if was is not None and was in m:
                        ix[list_name] = m[was]
        retarget_app_indexes(self._raw, moves)
        self._mention_indexes(moves)
        if not any(written.values()):
            return
        mapping = written.get
        self._each_equation(lambda text, system, block, locals_: rewrite_written_indices(text, mapping))
        self._each_target(lambda ref, system, block: rewrite_written_indices(ref, mapping))

    def _retarget_layout(self, new_name_of: Callable[[str], Optional[str]],
                         canvas_of: Optional[Callable[[str], str]] = None) -> None:
        layout = self._raw.get('layout')
        if not isinstance(layout, dict) or not layout:
            return
        nxt: Dict[str, Any] = {}
        for key, value in layout.items():
            edge = _parse_edge_key(key)
            if edge is not None:
                name, canvas = edge
                if canvas not in (None, ''):
                    canvas = canvas_of(canvas) if canvas_of else (new_name_of(canvas) or canvas)
                nxt[_edge_key(new_name_of(name) or name, canvas)] = value
                continue
            nxt[new_name_of(key) or key] = value
        self._raw['layout'] = nxt

    def rename_block(self, name: str, new_name: str) -> str:
        """Renames a block -- a local name; use :meth:`move_block` to change its
        sub-system -- and follows the change through every reference:
        equations, transfer ends, reduction targets, event actions, per-index
        values keyed by it, its place on the diagram. Returns the new
        qualified name."""
        b = self.block(name)
        if base_name(new_name) != new_name:
            raise EditError(f"'{new_name}' is a path, not a name. Use move_block() to put a block in "
                            'another sub-system.')
        target = qualify(b.system, new_name)
        if target == name:
            return name
        self._check_new_name(new_name, b.system, allow=name)
        self._retarget_all(lambda q: target if q == name else None, lambda s, blk: s)
        b.raw['name'] = new_name
        layout = self._raw.get('layout')
        if isinstance(layout, dict) and layout:
            # One name moves, and its entries move to the end, as the application's do.
            keys = [name] + [k for k in layout if (_parse_edge_key(k) or ('',))[0] == name]
            for key in keys:
                if key not in layout:
                    continue
                edge = _parse_edge_key(key)
                to = _edge_key(target, edge[1]) if edge else target
                layout[to] = layout.pop(key)
        self._invalidate()
        return target

    def move_block(self, name: str, system: str = '') -> str:
        """Moves a block into another sub-system (``''``: the top level) as
        :meth:`move_blocks` does: a compartment, a far-field path or a set of
        waste packages with its outgoing transfers and its inflows. Returns the
        new qualified name."""
        return self.move_blocks([name], system)[name]

    def move_blocks(self, names: Iterable[str], system: str = '') -> Dict[str, str]:
        """Moves several blocks into one sub-system (``''``: the top level) as
        one edit: all of them at once, or none.

        Every name they will have is settled first, and then every reference in
        the model is written once, for where its block and the one it reads will
        both be: a block goes on reading another of the set, whichever of them
        is named first. A compartment, a far-field path or a set of waste
        packages takes its outgoing transfers and its inflows with it. A name
        taken there is numbered, and so is one by which an equation there, or one
        that arrives, reads a block of the top level.

        Returns ``{old name: new name}`` in the order they are named, a
        block's connections after it; a block that is there already has
        the name it had."""
        wanted = list(dict.fromkeys(names))
        self._check_system(system)
        for n in wanted:
            self.block(n)
        moved: Dict[str, str] = {}
        going: Dict[int, Tuple[Dict[str, Any], str]] = {}

        def take(name: str) -> None:
            if name in moved:
                return
            moved[name] = name
            b = self.block(name)
            if b.system == system:
                return
            # A part of a transport stays in it: the chain is those blocks.
            home = self._transport_of(b.raw)
            if home:
                raise EditError(f"'{b.name}' is the transport {b.raw['transport']} of '{home}' and stays in it.")
            going[id(b.raw)] = (b.raw, name)
            if b.kind not in HOLDS_INVENTORY:
                return
            for conn in [t for t in self._raw.get('transfers') or [] if t.get('from') == name] + \
                        [s for s in self._raw.get('inflows') or [] if s.get('to') == name]:
                if system_of(conn) != system:
                    take(qualified_name(conn))

        for n in wanted:
            take(n)
        if not going:
            return moved
        taken = self._names() | self._system_set()
        read = top_level_reads(self._raw, lambda s, blk: s == system or id(blk) in going, self._known()) \
            if system else {}
        leaving = {name for _, name in going.values()}
        for raw, name in going.values():
            base = local = raw.get('name', '')
            k = 1
            # One of the top level that is read by its name leaves it, if it goes too.
            while qualify(system, local) in taken or (local in read and local not in leaving):
                local = f'{base}{k}'
                k += 1
            taken.add(qualify(system, local))
            moved[name] = qualify(system, local)

        def new_name_of(q: str) -> Optional[str]:
            return moved[q] if q in leaving else None
        self._retarget_all(new_name_of, lambda s, blk: system if id(blk) in going else s)
        self._retarget_layout(new_name_of)
        for raw, name in going.values():
            raw['name'] = base_name(moved[name])
            if system:
                raw['system'] = system
            else:
                raw.pop('system', None)
            # A group is a set of one sub-system's blocks, so a block that leaves the
            # sub-system leaves its group; and a part without its transport is a plain block.
            raw.pop('group', None)
            if raw.get('transport'):
                del raw['transport']
        self._invalidate()
        return moved

    def _guard_transport_parts(self, going: Dict[str, None]) -> None:
        # In the order the names were given, as the application walks them: a set's order
        # follows the string hashes, which change from one process to the next, and a
        # refusal over two parts named either of them by chance.
        for name in going:
            hit = self._find(name)
            if hit is None:
                continue
            raw = hit[1]
            role = raw.get('transport')
            if role not in ('begin', 'end', 'number'):
                continue
            path = self._transport_of(raw)
            if not path:
                continue
            if all(qualified_name(b) in going for b in self._all_raw() if system_of(b) == path):
                continue
            raise EditError(f"'{raw.get('name')}' is the transport {role} of '{path}', and a transport is a "
                            'chain from its Begin to its End. Delete the transport instead, with '
                            'delete_system(path, contents="delete").')

    def delete_blocks(self, names: Iterable[str]) -> List[str]:
        """Deletes several blocks as one edit. The transfers and inflows of a
        compartment (or a path, or waste packages) go with it. Anything outside
        the set still reading one of them refuses the delete, naming what reads
        it -- two blocks reading each other can go together. Returns what was
        removed."""
        wanted = list(dict.fromkeys(names))
        for n in wanted:
            self.block(n)
        going: Dict[str, None] = dict.fromkeys(wanted)
        for n in wanted:
            if self._kind_of(n) not in HOLDS_INVENTORY:
                continue
            for t in self._raw.get('transfers') or []:
                if t.get('from') == n or t.get('to') == n:
                    going.setdefault(qualified_name(t))
            for s in self._raw.get('inflows') or []:
                if s.get('to') == n:
                    going.setdefault(qualified_name(s))
        gone = set(going)
        self._guard_transport_parts(going)
        graph = self.references_graph()
        blocked: Dict[str, List[str]] = {}
        for referrer, targets in graph.items():
            if referrer in gone:
                continue
            for t in targets:
                if t in gone:
                    blocked.setdefault(t, []).append(referrer)
        if blocked:
            order = [n for n in going if n in blocked]
            first = order[0]
            rest = len(blocked) - 1
            raise EditError(f"'{first}' is still used by {', '.join(blocked[first])}."
                            + (f" {rest} more of the selection {'is' if rest == 1 else 'are'} too." if rest else '')
                            + ' Change those equations first.',
                            list(dict.fromkeys(u for n in order for u in blocked[n])))
        removed = []
        for q in going:
            hit = self._find(q)
            if hit is None:
                continue
            collection, raw = hit
            self._raw[collection] = [b for b in self._raw[collection] if b is not raw]
            self._invalidate()
            layout = self._raw.get('layout')
            if isinstance(layout, dict):
                layout.pop(q, None)
            removed.append(q)
            list_name = COMPARTMENT_LIST if collection == 'compartments' else (
                TRANSFER_LIST if collection == 'transfers' else None)
            if list_name:
                for b in self._all_raw():
                    if isinstance(b.get('entries'), list):
                        b['entries'] = [e for e in b['entries'] if (e.get('index') or {}).get(list_name) != q]
        return removed

    def delete_block(self, name: str) -> List[str]:
        """Deletes a block. A compartment's (or path's, or packages') transfers
        and inflows go with it; anything else still reading it refuses the
        delete. Returns the qualified names removed."""
        return self.delete_blocks([name])

    # --- sub-systems and transports ---------------------------------------------------------------

    def _system_set(self) -> Set[str]:
        fp = (id(self._raw.get('systems')), len(self._raw.get('systems') or ()),
              id(self._raw.get('transports')), len(self._raw.get('transports') or ()))
        if self._systems is None or self._systems_fp != fp:
            self._systems = system_paths(self._raw.get('systems') or [], self._raw.get('transports') or [],
                                         (system_of(b) for b in self._all_raw()))
            self._systems_fp = fp
            self._system_lookup = set(self._systems)
        return self._system_lookup

    @property
    def systems(self) -> List[str]:
        """Every sub-system, as a dotted path, shallowest first."""
        self._system_set()
        return list(self._systems or [])

    @property
    def transports(self) -> List[str]:
        """The sub-systems that are transports: a chain of N compartments drawn as two."""
        out = []
        for p in self._raw.get('transports') or []:
            path = p if isinstance(p, str) else (p or {}).get('name') if isinstance(p, dict) else None
            if path:
                out.append(path)
        return out

    def _next_system_name(self, parent: str, base: str, allow: Optional[str] = None) -> str:
        existing = self._system_set() | set(self._idx())
        if allow:
            existing = existing - {allow}
        local = base
        i = 1
        while qualify(parent, local) in existing:
            local = f'{base}{i}'
            i += 1
        return local

    def add_system(self, name: Optional[str] = None, parent: str = '') -> str:
        """Creates a sub-system inside ``parent`` (``''``: the top level) and
        returns its path. A name another sub-system already has there is
        numbered (``Sub`` becomes ``Sub1``); one a block has is refused."""
        self._check_system(parent)
        if parent and parent in self.transports:
            raise EditError(f"'{parent}' is a transport, which is a chain of compartments and holds no "
                            'sub-system of its own.')
        if name is not None:
            problem = name_problem(name)
            if problem:
                raise EditError(problem)
            if self._find(qualify(parent, name)) is not None:
                raise EditError(f"'{name}' is already used by a block in {repr(parent) if parent else 'this model'}. "
                                'A sub-system and a block cannot share a name.')
        path = qualify(parent, self._next_system_name(parent, name if name is not None else 'Sub'))
        if not isinstance(self._raw.get('systems'), list):
            self._raw['systems'] = self.systems
        self._raw['systems'].append(path)
        self._systems = None
        return path

    def rename_system(self, path: str, new_name: str) -> str:
        """Renames a sub-system -- and so every block inside it -- following
        every reference. Returns the new path."""
        if not path:
            raise EditError('The model itself has no name to change')
        self._check_system(path)
        if not new_name or base_name(new_name) != new_name or not is_valid_path(new_name):
            raise EditError(f"'{new_name}' is not a valid name for a sub-system (letters, digits and "
                            'underscore; must not start with a digit)')
        parent = parent_of(path)
        target = qualify(parent, new_name)
        if target == path:
            return path
        if target in self._system_set():
            raise EditError(f"'{new_name}' is already a sub-system of {repr(parent) if parent else 'this model'}")
        if self._find(target) is not None:
            raise EditError(f"'{new_name}' is already used by a block in {repr(parent) if parent else 'this model'}. "
                            'A sub-system and a block cannot share a name.')
        if new_name in RESERVED:
            raise EditError(f"'{new_name}' is a reserved name.")
        return self._relocate_system(path, target)

    def move_system(self, path: str, parent: str = '') -> str:
        """Moves a sub-system into another (``''``: the top level), numbering
        its name if taken there. Returns its new path."""
        if not path:
            raise EditError('The model itself cannot be moved')
        self._check_system(path)
        self._check_system(parent)
        if parent and is_within(parent, path):
            raise EditError(f"'{base_name(path)}' cannot be moved into itself" if parent == path
                            else f"'{base_name(path)}' cannot be moved into '{parent}', which is inside it")
        if parent and parent in self.transports:
            raise EditError(f"'{parent}' is a transport, which is a chain of compartments and holds no "
                            'sub-system of its own.')
        if parent_of(path) == parent:
            return path
        taken = self._system_set() | set(self._idx())
        local = base_name(path)
        k = 1
        while qualify(parent, local) in taken:
            local = f'{base_name(path)}{k}'
            k += 1
        target = self._relocate_system(path, qualify(parent, local))
        # The group it sat in was one of the sub-system it has left.
        layout = self._raw.get('layout')
        entry = layout.get(target) if isinstance(layout, dict) else None
        if isinstance(entry, dict) and 'group' in entry:
            del entry['group']
            if not entry:
                del layout[target]
        return target

    def _relocate_system(self, path: str, target: str) -> str:
        moved: Dict[str, str] = {}
        for b in self._all_raw():
            if is_within(system_of(b), path):
                moved[qualified_name(b)] = qualify(reparent(system_of(b), path, target), b.get('name', ''))
        self._retarget_all(moved.get, lambda s, blk: reparent(s, path, target))
        # The sub-systems inside it go along as well: each has a layout entry of its own,
        # keyed by its path (its node on the diagram, its place on the transfer grid).
        inside = {p for p in self.systems if p != path and is_within(p, path)}
        self._retarget_layout(lambda q: moved.get(q) or (reparent(q, path, target) if q in inside else None),
                              lambda canvas: reparent(canvas, path, target) if is_within(canvas, path) else canvas)
        systems_before = self.systems
        for b in self._all_raw():
            if is_within(system_of(b), path):
                b['system'] = reparent(system_of(b), path, target)
        self._raw['systems'] = list(dict.fromkeys(reparent(p, path, target) for p in systems_before))
        if self.transports:
            self._raw['transports'] = [reparent(p, path, target) for p in self.transports]
        if self._disabled_systems():
            self._raw['disabled_systems'] = [reparent(p, path, target) for p in self._disabled_systems()]
        layout = self._raw.get('layout')
        if isinstance(layout, dict) and layout.get(path) is not None:
            layout[target] = layout.pop(path)
        for sh in self._raw.get('shapes') or []:
            if isinstance(sh, dict) and is_within(sh.get('system') or '', path):
                to = reparent(sh.get('system') or '', path, target)
                if to:
                    sh['system'] = to
                else:
                    sh.pop('system', None)
        # And so do its groups, and those of every sub-system inside it.
        for g in _group_list(self._raw):
            if is_within(g.get('system') or '', path):
                to = reparent(g.get('system') or '', path, target)
                if to:
                    g['system'] = to
                else:
                    g.pop('system', None)
        self._invalidate()
        return target

    def delete_system(self, path: str, contents: str = 'move') -> str:
        """Removes a sub-system. Its contents move out to the sub-system around
        it (numbered where names collide), or are deleted with
        ``contents='delete'`` -- which a transport always needs. Returns the
        parent's path."""
        if not path:
            raise EditError('The model itself cannot be removed')
        self._check_system(path)
        if contents not in ('move', 'delete'):
            raise EditError("contents is 'move' or 'delete'")
        parent = parent_of(path)
        systems_before = self.systems
        systems_out: Dict[str, str] = {}
        if contents == 'delete':
            self.delete_blocks([qualified_name(b) for b in self._all_raw() if is_within(system_of(b), path)])
            # Its groups, and those of every sub-system inside it, go with what they held.
            going = [g for g in _group_list(self._raw) if is_within(g.get('system') or '', path)]
            if going:
                self._raw['groups'] = [g for g in self._raw['groups'] if not any(g is x for x in going)]
                if not self._raw['groups']:
                    del self._raw['groups']
            shapes = self._raw.get('shapes')
            if isinstance(shapes, list):
                self._raw['shapes'] = [sh for sh in shapes
                                       if not (isinstance(sh, dict) and is_within(sh.get('system') or '', path))]
        else:
            if path in self.transports:
                raise EditError(f"'{path}' is a transport, and a transport is a chain from its Begin to its End "
                                'rather than a place blocks are kept: its parts cannot be let out as ordinary '
                                'blocks. Delete it, with everything in it (contents="delete").')
            # Blocks and sub-systems share one namespace, so what comes out is numbered past
            # either. What is inside has left its own names.
            outside = [p for p in systems_before if not is_within(p, path)] + \
                      [qualified_name(b) for b in self._all_raw() if not is_within(system_of(b), path)]
            taken_systems = set(outside)
            nested = sorted((p for p in systems_before if is_within(p, path) and p != path),
                            key=lambda p: len(parts(p)))
            for p in nested:
                frm = parent_of(p)
                home = parent if frm == path else systems_out.get(frm, frm)
                local = base_name(p)
                k = 1
                while qualify(home, local) in taken_systems:
                    local = f'{base_name(p)}{k}'
                    k += 1
                to = qualify(home, local)
                taken_systems.add(to)
                systems_out[p] = to

            def home_of(system: str) -> str:
                return parent if system == path else systems_out.get(system, reparent(system, path, parent))

            # Its groups come out with what they hold, numbered past the groups already there;
            # what was in no group at its top lands in the group the sub-system itself sat in.
            # ``deleteSystem`` in src/domain/edit.js.
            group_idx = _group_index(self._raw, systems_before)
            around = _group_of_system(self._raw, path, group_idx)
            around_name = group_idx[around]['name'] if around else None
            taken_groups = {g['name'] for g in group_idx.values() if g['system'] == parent}
            group_rename: Dict[str, str] = {}
            for g in group_idx.values():
                if g['system'] != path:
                    continue
                local = g['name']
                k = 1
                while local in taken_groups:
                    local = f"{g['name']}{k}"
                    k += 1
                taken_groups.add(local)
                group_rename[g['id']] = local

            def out_group(gid: Optional[str]) -> Optional[str]:
                return group_rename.get(gid) if gid else around_name

            top_blocks = [(b, out_group(_group_of_block(b, group_idx)))
                          for b in self._all_raw() if system_of(b) == path]
            top_systems = [(p, out_group(_group_of_system(self._raw, p, group_idx)))
                           for p in nested if parent_of(p) == path]
            groups_out = [g for g in group_idx.values() if is_within(g['system'], path)]

            # Names that would collide once the wrapper is gone are numbered, and so are those
            # an equation there reads a block of the top level by.
            moved: Dict[str, str] = {}
            taken = {*outside, *systems_out.values()}
            read = top_level_reads(self._raw, lambda s, blk: home_of(s) == parent, self._known()) \
                if parent else {}
            for b in self._all_raw():
                if not is_within(system_of(b), path):
                    continue
                to_sys = home_of(system_of(b))
                local = b.get('name', '')
                k = 1
                while qualify(to_sys, local) in taken or (to_sys == parent and local in read):
                    local = f"{b.get('name', '')}{k}"
                    k += 1
                taken.add(qualify(to_sys, local))
                moved[qualified_name(b)] = qualify(to_sys, local)
            self._retarget_all(moved.get, lambda s, blk: home_of(s))
            self._retarget_layout(moved.get)
            for b in self._all_raw():
                was = qualified_name(b)
                if was not in moved:
                    continue
                now = moved[was]
                b['system'] = parent_of(now)
                b['name'] = base_name(now)
                if not b['system']:
                    del b['system']
            layout = self._raw.get('layout')
            for was, now in systems_out.items():
                if isinstance(layout, dict) and layout.get(was) is not None:
                    layout[now] = layout.pop(was)
            for b, gname in top_blocks:
                if gname:
                    b['group'] = gname
                else:
                    b.pop('group', None)
            for was, gname in top_systems:
                now = systems_out[was]
                if gname:
                    if not isinstance(self._raw.get('layout'), dict):
                        self._raw['layout'] = {}
                    layout = self._raw['layout']
                    entry = layout.get(now)
                    layout[now] = {**(entry if isinstance(entry, dict) else {}), 'group': gname}
                    continue
                layout = self._raw.get('layout')
                entry = layout.get(now) if isinstance(layout, dict) else None
                if not isinstance(entry, dict) or 'group' not in entry:
                    continue
                del entry['group']
                if not entry:
                    del layout[now]
            for g in groups_out:
                decl = g['decl']
                to = home_of(g['system'])
                if to:
                    decl['system'] = to
                else:
                    decl.pop('system', None)
                if g['system'] != path:
                    continue
                decl['name'] = group_rename[g['id']]
                up = group_rename.get(g['parent']) if g['parent'] else around_name
                if up:
                    decl['group'] = up
                else:
                    decl.pop('group', None)
            for sh in self._raw.get('shapes') or []:
                if isinstance(sh, dict) and is_within(sh.get('system') or '', path):
                    to = reparent(sh.get('system') or '', path, parent)
                    if to:
                        sh['system'] = to
                    else:
                        sh.pop('system', None)

        def keep(p: str) -> Optional[str]:
            if p == path:
                return None
            if is_within(p, path):
                return systems_out.get(p)
            return p

        self._invalidate()
        self._raw['systems'] = list(dict.fromkeys(q for q in (keep(p) for p in self.systems) if q))
        if self._disabled_systems():
            ds = [q for q in (keep(p) for p in self._disabled_systems()) if q]
            if ds:
                self._raw['disabled_systems'] = ds
            else:
                self._raw.pop('disabled_systems', None)
        if self.transports:
            self._raw['transports'] = [q for q in (keep(p) for p in self.transports) if q]
        layout = self._raw.get('layout')
        if isinstance(layout, dict):
            layout.pop(path, None)
        self._invalidate()
        return parent

    def _disabled_systems(self) -> List[str]:
        return [str(p).strip(JS_WHITESPACE) for p in self._raw.get('disabled_systems') or []
                if p is not None and str(p).strip(JS_WHITESPACE)]

    def system_enabled(self, path: str) -> bool:
        """Whether a sub-system takes part in the run: neither it nor any
        sub-system around it is switched off."""
        if not path:
            return True
        return not any(is_within(path, p) for p in self._disabled_systems())

    def set_system_enabled(self, path: str, on: bool) -> None:
        """Switches a whole sub-system on or off; its blocks keep their own switches."""
        if not path or path not in self._system_set():
            raise EditError(f"No sub-system named '{path}'")
        off = [p for p in self._disabled_systems() if p != path]
        if not on:
            off.append(path)
        if off:
            self._raw['disabled_systems'] = off
        else:
            self._raw.pop('disabled_systems', None)

    def add_transport(self, name: Optional[str] = 'Transport', parent: str = '', *, number: Any = '5',
                      position: Optional[XY] = None) -> str:
        """Makes a transport: a sub-system standing for a chain of ``number``
        identical compartments, with the four blocks the application puts in
        one -- the Begin and End compartments, N and the element counter i.
        Returns its path."""
        path = self.add_system(name if name is not None else 'Transport', parent)
        if not isinstance(self._raw.get('transports'), list):
            self._raw['transports'] = self.transports
        self._raw['transports'].append(path)
        self._systems = None
        if position is not None:
            self._set_position(path, _position_of(position))
        begin = self.add_compartment(self.unique_name('Begin', path), system=path, position=(80, 90))
        begin.raw['transport'] = 'begin'
        end = self.add_compartment(self.unique_name('End', path), system=path, position=(420, 90))
        end.raw['transport'] = 'end'
        n = self.add_expression(self.unique_name('N', path), number, system=path)
        n.raw['transport'] = 'number'
        n.raw['index_lists'] = []
        self._set_position(n.qualified_name, (80, 210))
        i = self.add_expression(self.unique_name('i', path), '1', system=path)
        i.raw['transport'] = 'counter'
        i.raw['index_lists'] = []
        self._set_position(i.qualified_name, (420, 210))
        return path

    def add_transport_operation(self, system: str, name: Optional[str] = None, *,
                                operation: str = 'mean', argument: str = 'all',
                                position: Optional[XY] = None) -> Expression:
        """Adds an operation over a transport's chain: the ``sum`` or ``mean`` of
        its compartments, read as a value (``argument='all'``) or called with a
        position along it (``'point'``) or two (``'range'``)."""
        if system not in self.transports:
            raise EditError(f"'{system or 'The top level'}' is not a transport, so an operation over its "
                            'chain has nothing to work on.')
        if operation not in TRANSPORT_OPERATIONS:
            raise EditError(f"'{operation}' is not a transport operation ({', '.join(TRANSPORT_OPERATIONS)})")
        if argument not in TRANSPORT_ARGUMENTS:
            raise EditError(f"'{argument}' is not a way of reading one ({', '.join(TRANSPORT_ARGUMENTS)})")
        begin = self._transport_parts(system)['begin'] or {}
        n = name if name is not None else self.unique_name('TransportOp', system)
        raw: Dict[str, Any] = {'name': n, 'equation': '0', 'unit': begin.get('unit', ''),
                               'index_lists': list(begin.get('index_lists') or []),
                               'transport': 'operation', 'operation': operation, 'argument': argument}
        return self._append('expressions', raw, system, position)  # type: ignore[return-value]

    # --- groups ----------------------------------------------------------------------------------
    # A named set of the blocks of one sub-system, which changes no id and no number: what a
    # model file says about one is in groups.py. A group is addressed by its id, ``group:`` and
    # its qualified name (``group:NearField.Wells``), which no block or sub-system can have. Each
    # edit here is the application's of the same name in src/domain/edit.js.

    #: The narrowest and widest a group's kept area may be (``MIN_SIZE.w`` and ``SHAPE_MAX`` in edit.js).
    GROUP_SIZE = (60, 4000)

    def _group_index(self) -> Dict[str, Dict[str, Any]]:
        return _group_index(self._raw, self.systems)

    def _group_info(self, group: Any, index: Optional[Dict[str, Dict[str, Any]]] = None) -> Dict[str, Any]:
        """A group's entry in the index, or an EditError naming what was asked for."""
        info = (self._group_index() if index is None else index).get(group) if isinstance(group, str) else None
        if info is not None:
            return info
        split = split_group_id(group)
        if split:
            raise EditError(f"No group '{split[1]}'" + (f" in '{split[0]}'" if split[0] else ' at the top level'))
        raise EditError(f"'{group}' is not a group's id: a group is named by 'group:' and its qualified name"
                        + (f", as in 'group:{group}'" if isinstance(group, str) and group else ''))

    def _group_name_problem(self, name: Any, system: str, allow: Optional[str] = None,
                            index: Optional[Dict[str, Dict[str, Any]]] = None) -> Optional[str]:
        if not is_name(name):
            return (f"'{name}' is not a valid name: use letters, digits and underscore, "
                    'and do not start with a digit.')
        if group_id(system, name) != allow and group_id(system, name) in (self._group_index() if index is None
                                                                          else index):
            return f"There is already a group called '{name}' in " + (f"'{system}'." if system else 'the top level.')
        return None

    def _group_of_in(self, name: Any, index: Mapping[str, Any]) -> Optional[str]:
        if is_group_id(name):
            info = index.get(name)
            return info['parent'] if info else None
        hit = self._find(name) if isinstance(name, str) else None
        if hit is not None:
            return _group_of_block(hit[1], index)
        return _group_of_system(self._raw, name, index) if isinstance(name, str) else None

    def _member_kind(self, name: Any, index: Mapping[str, Any]) -> Optional[str]:
        """What a member of a group is: ``'block'``, ``'system'`` or ``'group'``, or None."""
        if not isinstance(name, str):
            return None
        if is_group_id(name):
            return 'group' if name in index else None
        if self._find(name) is not None:
            return 'block'
        if name and name in self._system_set():
            return 'system'
        return None

    def _member_canvas(self, name: str, kind: str, index: Mapping[str, Any]) -> str:
        """The canvas a member is drawn on: a block's sub-system, a sub-system's parent, a group's own."""
        if kind == 'group':
            return index[name]['system']
        if kind == 'block':
            return system_of(self._find(name)[1])  # type: ignore[index]
        return parent_of(name)

    def _put_in_group(self, name: str, kind: str, local: Optional[str], index: Mapping[str, Any]) -> None:
        """Writes which group a member is in: ``local`` is the group's own name, None for none."""
        if kind in ('group', 'block'):
            raw = index[name]['decl'] if kind == 'group' else self._find(name)[1]  # type: ignore[index]
            if local:
                raw['group'] = local
            else:
                raw.pop('group', None)
            return
        if local:
            layout = self.layout
            entry = layout.get(name)
            layout[name] = {**(entry if isinstance(entry, dict) else {}), 'group': local}
            return
        layout = self._raw.get('layout')
        entry = layout.get(name) if isinstance(layout, dict) else None
        if not isinstance(entry, dict) or 'group' not in entry:
            return
        del entry['group']
        if not entry:
            del layout[name]  # type: ignore[union-attr]

    def _clear_matrix_place(self, name: str) -> bool:
        """Forgets where ``name`` was put on the transfer grid's diagonal (``clearMatrixPlace``):
        its place was among the neighbours it has left."""
        if is_group_id(name):
            info = self._group_index().get(name)
            if info is None or 'matrix' not in info['decl']:
                return False
            del info['decl']['matrix']
            return True
        layout = self._raw.get('layout')
        entry = layout.get(name) if isinstance(layout, dict) else None
        if not isinstance(entry, dict) or 'matrix' not in entry:
            return False
        del entry['matrix']
        if not entry:
            del layout[name]  # type: ignore[union-attr]
        return True

    def _drop_group_decl(self, decl: Dict[str, Any]) -> None:
        groups = self._raw['groups']
        del groups[next(k for k, g in enumerate(groups) if g is decl)]
        if not groups:
            del self._raw['groups']

    @property
    def groups(self) -> List[str]:
        """Every group, as an id, in the file's order. Read as the application reads them: a
        declaration for a sub-system the model does not have is no group, and of two
        declarations of one id the first counts."""
        return list(self._group_index())

    def group_of(self, name: str) -> Optional[str]:
        """The group something is in, as an id, or None: a block's (by its qualified name), a
        sub-system's (by its path), or -- given a group's id -- the group that one is inside."""
        return self._group_of_in(name, self._group_index())

    def group_members(self, group: str, *, deep: bool = False) -> Dict[str, List[str]]:
        """What a group holds: ``{'blocks': [...], 'systems': [...], 'groups': [...]}``, the
        blocks by qualified name, the sub-systems by path and the groups by id. Only what is
        directly in it, or with ``deep`` everything inside it however many groups down."""
        index = self._group_index()
        self._group_info(group, index)
        return _group_members(self._raw, group, index, self.systems, deep=deep)

    def add_group(self, name: Optional[str] = None, system: str = '', *, group: Any = ...,
                  members: Iterable[str] = (), position: Optional[XY] = None) -> str:
        """Makes a group in ``system`` and puts ``members`` in it -- blocks, sub-systems and
        groups drawn on that sub-system's canvas. Returns its id.

        ``name`` is ``Group``, ``Group1``, ... when not given; it has to be unique among the
        groups of its sub-system only, as no equation names a group. ``group`` is the id of the
        group the new one goes in, or None for the top of the sub-system; left out, a group made
        of things that already share one goes inside the innermost they share. ``position`` is
        where the area of a group made empty starts on the diagram."""
        if system and system not in self._system_set():
            raise EditError(f"No sub-system named '{system}'")
        index = self._group_index()
        if name is not None:
            why = self._group_name_problem(name, system, index=index)
            if why:
                raise EditError(why)
        wanted = [members] if isinstance(members, str) else list(members or ())
        parent = group
        if parent is ...:
            # The innermost group every member is already in, if they share one.
            chains = []
            for n in wanted:
                kind = self._member_kind(n, index)
                own = (index[n]['parent'] if kind == 'group' else self._group_of_in(n, index)) if kind else None
                chains.append(_group_chain(index, own) if own else [])
            parent = None
            if chains:
                for gid in chains[0]:
                    if all(gid in c for c in chains[1:]):
                        parent = gid
                    else:
                        break
            # One of another sub-system's groups is no place for this one: what is in it is on
            # another canvas, which set_group says.
            if parent and index[parent]['system'] != system:
                parent = None
        if parent:
            p = self._group_info(parent, index)
            if p['system'] != system:
                raise EditError(f"'{p['name']}' is a group of " + (f"'{p['system']}'" if p['system'] else 'the top level')
                                + ', not of ' + (f"'{system}'" if system else 'the top level'))
        if name is None:
            taken = {g['name'] for g in _groups_on(index, system)}
            name = 'Group'
            k = 1
            while name in taken:
                name = f'Group{k}'
                k += 1
        decl: Dict[str, Any] = {'name': name}
        if system:
            decl['system'] = system
        if parent:
            decl['group'] = _group_name(parent)
        if position is not None:
            x, y = _position_of(position)
            if math.isfinite(x) and math.isfinite(y):
                decl['x'] = _js_round(x)
                decl['y'] = _js_round(y)
        if not isinstance(self._raw.get('groups'), list):
            self._raw['groups'] = []
        self._raw['groups'].append(decl)
        gid = group_id(system, name)
        if wanted:
            try:
                self.set_group(wanted, gid)
            except EditError:
                self._drop_group_decl(decl)
                raise
        return gid

    def set_group(self, names: Union[str, Iterable[str]], group: Optional[str] = None) -> List[str]:
        """Puts blocks, sub-systems and groups into ``group`` (an id) or, with None, takes them
        out of whatever group they are in, to the top of their sub-system. Returns every name
        whose group changed.

        A group holds what is on its own sub-system's canvas: something drawn on another is
        refused (moving it there is ``move_block``'s or ``move_system``'s business, being a
        change of its id), as is a group put into itself or into a group inside it. A
        compartment takes along the transfers out of it and the inflows into it that were in the
        group it is leaving. Checked first and then done, so all of them land or none does."""
        index = self._group_index()
        into = self._group_info(group, index) if group else None
        wanted = list(dict.fromkeys([names] if isinstance(names, str) else (names or ())))
        items = []
        for name in wanted:
            kind = self._member_kind(name, index)
            if not kind:
                raise EditError(f"'{_group_name(name)}' is not a block, a sub-system or a group")
            canvas = self._member_canvas(name, kind, index)
            if into and canvas != into['system']:
                raise EditError(
                    f"'{_group_name(name) if kind == 'group' else name}' is in "
                    + (f"'{canvas}'" if canvas else 'the top level') + f", and '{into['name']}' is a group of "
                    + (f"'{into['system']}'" if into['system'] else 'the top level')
                    + ": a group holds what is on its own sub-system's canvas. Move it there first, "
                    'with move_block or move_system.')
            if kind == 'group' and into and _group_within(index, group, name):
                raise EditError(f"'{into['name']}' cannot go into itself" if group == name else
                                f"'{_group_name(name)}' cannot go into '{into['name']}', which is inside it")
            items.append((name, kind, index[name]['parent'] if kind == 'group' else self._group_of_in(name, index)))
        local = into['name'] if into else None
        target = None if group is None else group
        changed: List[str] = []
        for name, kind, was in items:
            if was == target:
                continue
            self._put_in_group(name, kind, local, index)
            # Its place on the grid's diagonal was among the neighbours it has left.
            self._clear_matrix_place(name)
            changed.append(name)
            if kind != 'block':
                continue
            collection, block = self._find(name)  # type: ignore[misc]
            if SINGULAR[collection] not in HOLDS_INVENTORY:
                continue
            attached = [t for t in self._raw.get('transfers') or [] if isinstance(t, dict) and t.get('from') == name]
            attached += [i for i in self._raw.get('inflows') or [] if isinstance(i, dict) and i.get('to') == name]
            for conn in attached:
                q = qualified_name(conn)
                if q in wanted or system_of(conn) != system_of(block):
                    continue
                if _group_of_block(conn, index) != was:
                    continue
                if local:
                    conn['group'] = local
                else:
                    conn.pop('group', None)
                changed.append(q)
        return changed

    def rename_group(self, group: str, new_name: str) -> str:
        """Renames a group, and what its members say. Nothing else names one -- an equation
        cannot -- and no id changes. Returns the group's new id."""
        index = self._group_index()
        info = self._group_info(group, index)
        if new_name == info['name']:
            return group
        why = self._group_name_problem(new_name, info['system'], allow=group, index=index)
        if why:
            raise EditError(why)
        old = info['name']
        for g in _group_list(self._raw):
            if (g.get('system') or '') == info['system'] and g is not info['decl'] and g.get('group') == old:
                g['group'] = new_name
        info['decl']['name'] = new_name
        for b in self._all_raw():
            if system_of(b) == info['system'] and b.get('group') == old:
                b['group'] = new_name
        layout = self._raw.get('layout')
        for path in self.systems:
            if parent_of(path) != info['system']:
                continue
            entry = layout.get(path) if isinstance(layout, dict) else None
            if isinstance(entry, dict) and entry.get('group') == old:
                entry['group'] = new_name
        return group_id(info['system'], new_name)

    def dissolve_group(self, group: str) -> Optional[str]:
        """Takes a group away and leaves what was in it where the group was: in the group around
        it, or at the top of the sub-system. Nothing is deleted. Returns the group its members
        are now in."""
        index = self._group_index()
        info = self._group_info(group, index)
        outer = info['parent']
        local = index[outer]['name'] if outer else None
        held = _group_members(self._raw, group, index, self.systems)
        for kind, key in (('group', 'groups'), ('block', 'blocks'), ('system', 'systems')):
            for name in held[key]:
                self._put_in_group(name, kind, local, index)
        self._drop_group_decl(info['decl'])
        return outer

    def delete_group(self, group: str) -> Dict[str, List[str]]:
        """Deletes a group and everything in it, however deep: its blocks, the sub-systems in it
        with all they hold, and the groups inside it. Refused, as any delete is, while something
        outside still reads what would go. Returns ``{'removed': [...], 'systems': [...]}``:
        every block that went, the connections that could not outlive an end included, and the
        sub-systems that went with them."""
        index = self._group_index()
        self._group_info(group, index)
        deep = _group_members(self._raw, group, index, self.systems, deep=True)
        result = self._delete_selection(deep['blocks'] + deep['systems'])
        going = {group, *deep['groups']}
        self._raw['groups'] = [g for g in _group_list(self._raw)
                               if group_id(g.get('system') or '', g['name']) not in going]
        if not self._raw['groups']:
            del self._raw['groups']
        return result

    def _delete_selection(self, names: Iterable[str]) -> Dict[str, List[str]]:
        """Deletes blocks and sub-systems as one edit, a sub-system with everything inside it
        (``deleteSelection``): what still reads them is judged across the whole set."""
        wanted = list(dict.fromkeys(names))
        paths = self.systems
        chosen = [n for n in wanted if n in paths]
        roots = [p for p in chosen if not any(q != p and is_within(p, q) for q in chosen)]
        blocks = []
        for n in wanted:
            if n in paths:
                continue
            hit = self._find(n)
            if hit is None or any(is_within(system_of(hit[1]), p) for p in roots):
                continue
            blocks.append(n)
        inside = [qualified_name(b) for p in roots for b in list(self._all_raw()) if is_within(system_of(b), p)]
        removed = self.delete_blocks(list(dict.fromkeys(blocks + inside)))
        if roots:
            def gone(p: str) -> bool:
                return any(is_within(p, c) for c in roots)

            if isinstance(self._raw.get('groups'), list):
                going = [g for g in _group_list(self._raw) if gone(g.get('system') or '')]
                if going:
                    self._raw['groups'] = [g for g in self._raw['groups'] if not any(g is x for x in going)]
                    if not self._raw['groups']:
                        del self._raw['groups']
            # The shapes drawn inside them go with them, as they go with a sub-system deleted
            # with everything in it.
            shapes = self._raw.get('shapes')
            if isinstance(shapes, list) and shapes:
                ids = {sh.get('id') for sh in shapes if isinstance(sh, dict) and gone(sh.get('system') or '')}
                self._raw['shapes'] = [sh for sh in shapes if not (isinstance(sh, dict) and sh.get('id') in ids)]
            self._invalidate()
            self._raw['systems'] = [p for p in self.systems if not gone(p)]
            if self.transports:
                self._raw['transports'] = [p for p in self.transports if not gone(p)]
            if self._disabled_systems():
                off = [p for p in self._disabled_systems() if not gone(p)]
                if off:
                    self._raw['disabled_systems'] = off
                else:
                    self._raw.pop('disabled_systems', None)
            layout = self._raw.get('layout')
            if isinstance(layout, dict):
                for key in list(layout):
                    edge = _parse_edge_key(key)
                    named, on = edge if edge else (key, None)
                    if any(is_within(named, c) or (on and is_within(on, c)) for c in roots):
                        del layout[key]
            self._invalidate()
        return {'removed': removed, 'systems': roots}

    def group_collapsed(self, group: str) -> bool:
        """Whether a group is drawn folded up into one node."""
        return self._group_info(group)['decl'].get('collapsed') is True

    def set_group_collapsed(self, group: str, collapsed: bool = True) -> None:
        """Folds a group up into one node on the diagram, or opens it out again."""
        decl = self._group_info(group)['decl']
        if collapsed:
            decl['collapsed'] = True
        else:
            decl.pop('collapsed', None)

    def group_box(self, group: str) -> Dict[str, Optional[float]]:
        """The area a group keeps on the diagram, ``{'x', 'y', 'w', 'h'}``, each None when not
        kept. The diagram draws the area round the group's members and this together; ``x``
        and ``y`` are also where its node is drawn when it is folded up."""
        decl = self._group_info(group)['decl']
        return {k: decl[k] if _finite_number(decl.get(k)) else None for k in ('x', 'y', 'w', 'h')}

    def set_group_box(self, group: str, **box: Optional[float]) -> None:
        """Keeps a group's area: any of ``x``, ``y``, ``w`` and ``h``; one given as None is
        forgotten. A width or height is kept between :attr:`GROUP_SIZE`'s two."""
        decl = self._group_info(group)['decl']
        for key in box:
            if key not in ('x', 'y', 'w', 'h'):
                raise EditError(f"A group's area has no '{key}': x, y, w and h")
            v = box[key]
            if v is not None and not _finite_number(v):
                raise EditError(f"'{v}' is not a number for a group's {key}")
        for key in ('x', 'y', 'w', 'h'):
            if key not in box:
                continue
            v = box[key]
            if v is None:
                decl.pop(key, None)
            else:
                lo, hi = self.GROUP_SIZE
                decl[key] = _js_round(min(hi, max(lo, v)) if key in ('w', 'h') else v)

    def shift_group(self, group: str, dx: float, dy: float) -> None:
        """Moves a group on the diagram with everything in it: its kept area, the blocks and
        sub-system nodes in it however many groups down, the bends of the lines drawn wholly
        among them and the loose ends hanging off them. What has never been placed stays
        unplaced."""
        index = self._group_index()
        info = self._group_info(group, index)
        for v in (dx, dy):
            if not _finite_number(v):
                raise EditError(f"'{v}' is not a distance to move a group by")
        if not dx and not dy:
            return
        deep = _group_members(self._raw, group, index, self.systems, deep=True)
        layout = self._raw.get('layout')

        def move(key: str) -> None:
            entry = layout.get(key) if isinstance(layout, dict) else None
            if not isinstance(entry, dict) or not _finite_number(entry.get('x')) or not _finite_number(entry.get('y')):
                return
            entry['x'] = _js_round(entry['x'] + dx)
            entry['y'] = _js_round(entry['y'] + dy)

        for g in [group] + deep['groups']:
            decl = index[g]['decl'] if g in index else None
            if decl is not None and _finite_number(decl.get('x')) and _finite_number(decl.get('y')):
                decl['x'] = _js_round(decl['x'] + dx)
                decl['y'] = _js_round(decl['y'] + dy)
        for name in deep['blocks'] + deep['systems']:
            move(name)
        # A line goes with the group when what it is drawn between here does: a block in the
        # group, or anything inside a sub-system in it. Its bend is on the canvas it is drawn
        # whole on; a pipe into another sub-system has a place of its own on this one.
        here = info['system']
        held = set(deep['blocks'])

        def covered(name: str) -> bool:
            return name in held or any(is_within(parent_of(name), p) for p in deep['systems'])

        inflows = [i for i in self._raw.get('inflows') or [] if isinstance(i, dict)]
        transfers = [t for t in self._raw.get('transfers') or [] if isinstance(t, dict)]
        for conn, is_inflow in [(t, False) for t in transfers] + [(i, True) for i in inflows]:
            q = qualified_name(conn)
            ends = [e for e in ([None] if is_inflow else [conn.get('from')]) + [conn.get('to')] if e is not None]
            if not ends:
                continue
            visible = [e for e in ends if is_within(parent_of(e), here)]
            if not visible or not all(covered(e) for e in visible):
                continue
            if len(visible) < len(ends):
                move(_edge_key(q, here))
                continue
            steps = [parts(parent_of(e)) for e in ends]
            k = 0
            while all(k < len(st) and st[k] == steps[0][k] for st in steps):
                k += 1
            if '.'.join(steps[0][:k]) == here:
                move(_edge_key(q))

    # --- layout, shapes, derived outputs -------------------------------------------------------

    def _set_position(self, name: str, xy: Optional[XY]) -> None:
        layout = self.layout
        entry = layout.get(name)
        if xy is None:
            if isinstance(entry, dict):
                entry.pop('x', None)
                entry.pop('y', None)
                if not entry:
                    layout.pop(name)
            return
        if not isinstance(entry, dict):
            entry = {}
        entry['x'] = _js_round(xy[0])
        entry['y'] = _js_round(xy[1])
        layout[name] = entry

    def _set_size(self, name: str, wh: Optional[XY]) -> None:
        layout = self.layout
        entry = layout.get(name)
        if wh is None:
            if isinstance(entry, dict):
                entry.pop('w', None)
                entry.pop('h', None)
            return
        if not isinstance(entry, dict):
            entry = {'x': 0, 'y': 0}
        entry['w'] = _js_round(min(520, max(60, wh[0])))
        entry['h'] = _js_round(min(320, max(32, wh[1])))
        layout[name] = entry

    def system_position(self, path: str) -> Optional[XY]:
        """Where a sub-system's node is drawn on its parent's canvas."""
        entry = self.layout.get(path)
        return (entry['x'], entry['y']) if isinstance(entry, dict) and 'x' in entry and 'y' in entry else None

    def set_system_position(self, path: str, xy: Optional[XY]) -> None:
        self._check_system(path)
        self._set_position(path, _position_of(xy) if xy is not None else None)

    @property
    def shapes(self) -> List[Shape]:
        """The annotations drawn on the canvases, in drawing order."""
        return [Shape(self, s) for s in self._raw.get('shapes') or [] if isinstance(s, dict)]

    def add_shape(self, figure: str, x: float = 0, y: float = 0, w: float = 180, h: float = 120, *,
                  system: str = '', **style: Any) -> Shape:
        """Draws a shape on a sub-system's canvas: ``figure`` is ``rect``,
        ``ellipse``, ``arrow``, ``line``, ``sticky`` or another of the
        application's figures, ``(x, y)`` its top-left corner. ``style`` sets
        ``fill``, ``line``, ``line_width``, ``dash``, ``text`` and the rest of
        :attr:`Shape.ALLOWED`."""
        name = str(figure or '').strip(JS_WHITESPACE)
        if not name:
            raise EditError('A shape needs a figure to draw')
        self._check_system(system)
        taken = {s.get('id') for s in self._raw.get('shapes') or [] if isinstance(s, dict)}
        k = 1
        while f'sh{k}' in taken:
            k += 1
        raw: Dict[str, Any] = {'id': f'sh{k}', 'figure': name}
        if system:
            raw['system'] = system
        raw.update({'x': _js_round(x), 'y': _js_round(y), 'w': _js_round(w), 'h': _js_round(h),
                    'fill': 'slate', 'line': 'slate', 'line_width': 2, 'dash': 'solid'})
        if name == 'sticky':
            raw.update({'fill': 'amber', 'line': 'none', 'text_font': 'scribble', 'text_align': 'left',
                        'text_size': 18})
        if not isinstance(self._raw.get('shapes'), list):
            self._raw['shapes'] = []
        self._raw['shapes'].append(raw)
        shape = Shape(self, raw)
        try:
            shape.update(**style)
        except EditError:
            self._raw['shapes'] = [s for s in self._raw['shapes'] if s is not raw]
            raise
        return shape

    def remove_shape(self, shape_id: str) -> None:
        """Removes a shape by its id."""
        shapes = self._raw.get('shapes') or []
        for k, s in enumerate(shapes):
            if isinstance(s, dict) and s.get('id') == shape_id:
                del shapes[k]
                return
        raise EditError(f"No shape '{shape_id}'")

    @property
    def derived(self) -> List[Dict[str, Any]]:
        """Numbers read off the finished curves -- a peak, when it peaked, a
        total -- live: each ``{name, kind, of, at?, period?}``."""
        if not isinstance(self._raw.get('derived'), list):
            self._raw['derived'] = []
        return self._raw['derived']

    def add_derived(self, name: str, kind: str, of: str, *, at: Optional[float] = None,
                    period: Optional[float] = None) -> Dict[str, Any]:
        """Adds a number read off a finished curve: ``kind`` is one of
        :data:`DERIVED_KINDS`, ``of`` the series' label as the chart spells it
        (``'Soil [Cs-137]'``); ``at`` for ``at_time``, ``period`` for the
        period kinds (in the run's time unit)."""
        if not str(name or '').strip(JS_WHITESPACE):
            raise EditError('A derived output needs a name')
        if kind not in DERIVED_KINDS:
            raise EditError(f"'{kind}' is not one of {', '.join(DERIVED_KINDS)}.")
        if not str(of or '').strip(JS_WHITESPACE):
            raise EditError('It does not say which series it is of.')
        d: Dict[str, Any] = {'name': name, 'kind': kind, 'of': of}
        if kind == 'at_time':
            if at is None or not math.isfinite(_js_number(at)):
                raise EditError(f"'{at}' is not a time. It has to be a number of the run's time unit.")
            d['at'] = at
        if kind in PERIOD_KINDS:
            if period is None or not _js_number(period) > 0:
                raise EditError(f"'{period}' is not a period. It has to be a length of time greater than zero.")
            d['period'] = period
        self.derived.append(d)
        return d

    def remove_derived(self, name: str) -> None:
        """Removes a derived output by its name."""
        before = len(self.derived)
        self._raw['derived'] = [d for d in self.derived if d.get('name') != name]
        if len(self._raw['derived']) == before:
            raise EditError(f"No derived output named '{name}'")

    # --- scenes: the model drawn as what it stands for -----------------------------------------------

    @property
    def scenes(self) -> List[Dict[str, Any]]:
        """The scenes the model carries, read: each ``{'name': ..., 'shapes': [...]}``,
        a shape a form (``box``, ``cylinder``, ``ring`` or ``outline``) with its
        place and its size in metres and the series it shows. A copy: change a
        scene with the methods below. See :mod:`kompartment.scenes`."""
        return _scenes.read_scenes(self._raw)

    def add_scene(self, name: str = '') -> str:
        """Adds a scene and returns its name: the one asked for, or ``Scene 1``,
        ``Scene 2``..."""
        return _scenes.add_scene(self._raw, name)

    def rename_scene(self, old: str, new: str) -> str:
        """Renames a scene; the parts of the app that show it follow."""
        return _scenes.rename_scene(self._raw, old, new)

    def remove_scene(self, name: str) -> None:
        """Takes a scene off the model, with its shapes."""
        _scenes.remove_scene(self._raw, name)

    def duplicate_scene(self, name: str) -> str:
        """Copies a scene, shapes, map and all, and returns the copy's name."""
        return _scenes.duplicate_scene(self._raw, name)

    def set_scene_map(self, scene: str, map: Optional[Dict[str, Any]]) -> bool:
        """Puts a map under a scene's plan, or changes the one there; None takes it away.

        ``src`` is the picture, a PNG, JPEG or WebP as a ``data:`` URL of at most 2 MB; ``box`` where
        its edges are, ``[west, south, east, north]`` in metres; ``pale`` how far it is drawn towards
        the ground, from 0 to 0.9; ``grey`` True to draw it in greys. A scene with no map yet needs
        ``src`` and ``box``; after that any of the four changes alone. ::

            m.set_scene_map('Landscape', {'src': png, 'box': [0, 0, 2000, 1500], 'pale': 0.5})
            m.set_scene_map('Landscape', {'grey': True})
        """
        return _scenes.set_scene_map(self._raw, scene, map)

    def add_scene_shape(self, scene: str, form: str, **props: Any) -> str:
        """Adds a shape to a scene and returns its id.

        ``form`` is ``box``, ``cylinder``, ``ring`` or ``outline``. In metres,
        x east, y north and z up: ``at=[x, y, z]`` is its centre in plan and
        the level of its underside; a box takes ``size=[east, north, up]``; a
        cylinder and a ring ``radius`` and ``height`` (a ring its ``inner``
        radius too, and ``axis='x'`` or ``'y'`` lays either down); an outline
        ``points=[[east, north], ...]`` from ``at``, and ``height``.

        ``series`` is what it shows, added up: ``[{'block': 'Waste', 'index':
        {'Package': 'p1'}}]``, each a block and optionally which of its
        indices. ``name``, ``turn`` (degrees anticlockwise from above),
        ``colour`` (for a shape that shows nothing) and ``hollow`` (True to
        draw it on a flat picture as its outline alone, the map under the plan
        seen through it) are the rest. ::

            m.add_scene('Vault')
            m.add_scene_shape('Vault', 'box', at=[0, 0, -60], size=[20, 160, 12],
                              series=[{'block': 'Waste'}])
        """
        return _scenes.add_scene_shape(self._raw, scene, form, props)

    def update_scene_shape(self, scene: str, shape_id: str, **props: Any) -> None:
        """Changes some of a shape's settings: the keys :meth:`add_scene_shape` takes."""
        _scenes.update_scene_shape(self._raw, scene, shape_id, props)

    def reform_scene_shape(self, scene: str, shape_id: str, form: str) -> bool:
        """Makes a box, a cylinder or a ring one of the other two, as near its
        size as the new form has. False where it is that form already."""
        return _scenes.reform_scene_shape(self._raw, scene, shape_id, form)

    def remove_scene_shapes(self, scene: str, ids: Iterable[str]) -> int:
        """Takes shapes off a scene, and returns how many there were."""
        return _scenes.remove_scene_shapes(self._raw, scene, [ids] if isinstance(ids, str) else ids)

    def move_scene_shapes(self, scene: str, ids: Iterable[str], by: Sequence[float]) -> int:
        """Moves shapes by so much east, north and up, in metres."""
        return _scenes.move_scene_shapes(self._raw, scene, [ids] if isinstance(ids, str) else ids, by)

    def duplicate_scene_shapes(self, scene: str, ids: Iterable[str], by: Sequence[float] = (0, 0, 0)) -> List[str]:
        """Copies shapes within their scene, each copy ``by`` east, north and
        up of what it copies, and returns the copies' ids."""
        return _scenes.duplicate_scene_shapes(self._raw, scene, [ids] if isinstance(ids, str) else ids, by)

    def repeat_scene_shape(self, scene: str, shape_id: str, count: int, step: Sequence[float],
                           along: str = '') -> List[str]:
        """Makes a row of a shape: ``count`` of it in all, each ``step`` east,
        north and up of the one before, and returns the ids of the ones made.

        ``along`` names an index list the shape shows one index of: each shape
        of the row then shows the next index, and the row ends where the list
        does -- ten packages down a tunnel from one line::

            m.repeat_scene_shape('Tunnel', first, 10, [0, 6, 0], along='Package')
        """
        how: Dict[str, Any] = {'count': count, 'step': step}
        if along:
            how['along'] = along
        return _scenes.repeat_scene_shape(self._raw, scene, shape_id, how)

    # --- review tracking -------------------------------------------------------------------------

    @property
    def review_tracking(self) -> bool:
        """Whether the model tracks which definitions have been reviewed."""
        return (self._raw.get('simulation') or {}).get('qa') is True

    @review_tracking.setter
    def review_tracking(self, on: bool) -> None:
        self.simulation  # makes sure the settings exist
        sim = self._raw['simulation']
        if on:
            sim['qa'] = True
        else:
            sim.pop('qa', None)

    @staticmethod
    def _reviewed(raw: Dict[str, Any]) -> Dict[str, Any]:
        """A block with what a review is about left in it."""
        keep = {k: v for k, v in raw.items() if k not in NOT_REVIEWED}
        if isinstance(raw.get('entries'), list):
            keep['entries'] = [{k: v for k, v in e.items() if k not in NOT_REVIEWED}
                               if isinstance(e, dict) else {} for e in raw['entries']]
        return keep

    @staticmethod
    def review_stamp(block: Union[Block, Dict[str, Any]]) -> str:
        """What a review of the block covers, as the application stamps it:
        everything but where and how it is drawn, its comment and the record,
        however far in it lies: the parameters of a distribution, the index an
        entry is for."""
        return _stringify_sorted(Model._reviewed(block.raw if isinstance(block, Block) else block))

    def _renew_stamps(self) -> None:
        """Gives the approvals of an older file the stamp they would have been
        given now, where they still hold as that file could tell: its stamps
        say nothing of what lies inside a distribution or an index. And a
        function has no index lists, but the stamp of one approved in a file
        that gave it some has them in it: none, or one of the model's. The same
        as the application does when it opens one (``renewStamps``)."""
        lists = self._raw.get('index_lists')
        written: List[List[Any]] = [[], *([l.get('name') if isinstance(l, dict) else None]
                                          for l in (lists if isinstance(lists, list) else []))]
        for collection in COLLECTIONS:
            for raw in self._raw.get(collection) or []:
                qa = raw.get('qa') if isinstance(raw, dict) else None
                if not isinstance(qa, dict) or not isinstance(qa.get('stamp'), str):
                    continue
                now = self.review_stamp(raw)
                if qa['stamp'] == now:
                    continue
                was = [raw, *({**raw, 'index_lists': dims} for dims in written)] if collection == 'functions' else [raw]
                if any(qa['stamp'] in (self.review_stamp(b), self._shallow_stamp(b)) for b in was):
                    qa['stamp'] = now

    @staticmethod
    def _shallow_stamp(raw: Dict[str, Any]) -> str:
        """The stamp as files up to December 2026 have it: the names of a block's own keys say which are written
        at every depth, so what lies inside a distribution or an index is left out."""
        keep = Model._reviewed(raw)
        return _stringify_allowed(keep, sorted(keep))

    def record_review(self, name: str, status: str = 'approved', *, by: str = '', reviewer: str = '',
                      comment: str = '', locked: bool = False, at: Optional[str] = None) -> Dict[str, Any]:
        """Records an approval (``status='approved'``) or a request for review
        (``'review'``) on a block, stamped as the application stamps it.
        ``locked`` (approvals only) makes the application refuse edits to it."""
        b = self.block(name)
        qa = b.raw.get('qa')
        if not isinstance(qa, dict):
            qa = b.raw['qa'] = {'history': []}
        entry = {
            'status': 'approved' if status == 'approved' else 'review',
            'by': str(by or '').strip(JS_WHITESPACE), 'reviewer': str(reviewer or '').strip(JS_WHITESPACE),
            'comment': str(comment or '').strip(JS_WHITESPACE),
            'at': at or _dt.datetime.now(_dt.timezone.utc).isoformat(timespec='milliseconds').replace('+00:00', 'Z'),
        }
        qa['status'] = entry['status']
        qa['stamp'] = self.review_stamp(b)
        qa['locked'] = entry['status'] == 'approved' and bool(locked)
        qa['history'] = (list(qa.get('history') or []) + [entry])[-50:]
        return qa

    def clear_review(self, name: str) -> None:
        """Forgets a block's review record entirely."""
        self.block(name).raw.pop('qa', None)

    def review_status(self) -> Dict[str, str]:
        """Every block's review state: ``approved``; ``stale`` (changed since it
        was approved); ``review`` (marked so, or reads something that is not
        approved); ``none``."""
        out: Dict[str, str] = {}
        for q, (_collection, raw) in self._idx().items():
            qa = raw.get('qa')
            if not isinstance(qa, dict) or not qa.get('status'):
                out[q] = 'none'
            elif qa['status'] != 'approved':
                out[q] = 'review'
            elif qa.get('stamp') != self.review_stamp(raw):
                out[q] = 'stale'
            else:
                out[q] = 'approved'
        graph = self.references_graph()
        for _ in range(len(out) + 1):
            moved = False
            for q, state in out.items():
                if state != 'approved':
                    continue
                if any(out.get(d, 'approved') != 'approved' for d in graph.get(q, [])):
                    out[q] = 'review'
                    moved = True
            if not moved:
                break
        return out

    # --- size, checks and validation ---------------------------------------------------------------

    def state_count(self) -> int:
        """How many state variables the solver will integrate, as the
        application counts them."""
        n = 0
        for collection in ('compartments', 'running_means'):
            for b in self._raw.get(collection) or []:
                n += self.combination_count(self._effective_dims(b))
        for f in self._raw.get('farfields') or []:
            n += farfield_cells(f) * self.combination_count(self._effective_dims(f))
        for w in self._raw.get('waste_packages') or []:
            n += 2 * self.combination_count(self._effective_dims(w))
        n += len(self._raw.get('events') or [])
        if (self._raw.get('simulation') or {}).get('mass_balance'):
            m = self.material_dimension()
            n += 6 * ((self.combination_count([m]) if m else 0) + 1)
        return n

    def check(self) -> List[str]:
        """What is wrong with the model that this package can see, in words:
        names, transfer ends, references to nothing, index lists, per-index
        values, settings. Empty when nothing is.

        Not the whole of what the application checks -- unit consistency and
        whether the model builds are its alone: see :meth:`validate`.

        Lists of values kept in a data file are read from it, so a file that
        is missing, another run's or short of a list is said here.
        """
        from .check import check_model
        from .io import datalinks
        self.settle()
        problems = check_model(self)
        if datalinks.links(self._raw):
            try:
                datalinks.resolve(copy.deepcopy(self._raw), self.data_dir, cache=self._data())
            except datalinks.DataLinkError as e:
                problems.append(str(e))
        return problems

    # --- running ---------------------------------------------------------------

    def _engine_dict(self, simulation: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
        """The project dictionary the engine is handed: a copy, with the lists kept in the data file read into it."""
        from .io import datalinks
        self.settle()
        data = copy.deepcopy(self._raw)
        datalinks.resolve(data, self.data_dir, cache=self._data())
        if simulation:
            data['simulation'] = {**(data.get('simulation') or {}), **simulation}
        return data

    def project(self, **simulation: Any) -> Any:
        """The model loaded as the engine loads it (a
        :class:`kompartment.engine.Project`): every block with its defaults
        and dimensions, checked as the application checks a model it opens.
        Keyword arguments override simulation settings for this load only.
        Raises :class:`kompartment.engine.ValidationError` with the
        application's message when the model would be refused."""
        from .engine.project import Project
        return Project(self._engine_dict(simulation))

    def build(self, *, jacobian: bool = True, **simulation: Any) -> Any:
        """The model built into equations (a :class:`kompartment.engine.System`):
        the derivative, the algebraic values, the initial state and the
        Jacobian, for work below the level of a run. Raises
        :class:`kompartment.engine.BuildError` for a model that cannot be."""
        from .engine.builder import build_system
        return build_system(self.project(**simulation), jacobian=jacobian)

    def run(self, *, on_progress: Any = None, workers: Optional[int] = None, compiled: Any = 'auto',
            **simulation: Any) -> Any:
        """Runs the model and returns its :class:`kompartment.engine.Results`.

        Keyword arguments override simulation settings for this run only --
        ``m.run(end_time=1e6, solver='ros23', rtol=1e-8)`` -- without changing
        the model. ``on_progress(fraction, t)`` is called as the run goes, ``t``
        being ``nan`` where its parts are solved one after another.
        ``workers`` caps the processes of a run solved in parts
        (``split='on'``; every core by default). ``compiled`` -- 'auto', True
        or False -- is whether the solve runs compiled with numba (see
        :func:`kompartment.engine.runner.run`): the same answer to the last
        bit, several times sooner on a small model.
        """
        from .engine.runner import run
        return run(self.project(**simulation), on_progress=on_progress, workers=workers, compiled=compiled)

    def values_at_start(self, name: Optional[str] = None, **simulation: Any) -> Any:
        """What the equations work out to at the first instant of a run: for
        one block (``{'kind', 'dims', 'own': [{index, label, unit, value}],
        'fields': {setting: [...]}}``), or an object answering ``of(name)``
        for every block when no name is given."""
        from .engine.atstart import values_at_start
        v = values_at_start(self.project(**simulation))
        return v.of(name) if name is not None else v

    def run_scenarios(self, scenarios: Optional[Sequence[str]] = None, *, workers: int = 1,
                      **simulation: Any) -> Dict[str, Any]:
        """Runs the model once per scenario and returns ``{scenario: Results}``."""
        from .engine.atstart import run_scenarios
        return run_scenarios(self, scenarios, workers=workers, **simulation)

    def run_probabilistic(self, iterations: int = 100, *, seed: int = 1, **opts: Any) -> Any:
        """A probabilistic run over the model's distributions (see
        :func:`kompartment.engine.probabilistic.run_probabilistic`): keep=,
        latin=, varied=, workers=, tornado=, gsa=. ``progress=True`` shows how
        far it has got and how long it has left; ``on_progress(done, total)``
        is called after every realisation, for a display of your own."""
        from .engine.probabilistic import run_probabilistic
        return run_probabilistic(self.project(), iterations=iterations, seed=seed, **opts)

    def local_sensitivity(self, parameters: Sequence[str], *, most: Optional[int] = None,
                          differenced: bool = False, compiled: Any = 'auto') -> Dict[str, Any]:
        """How every state moves with each parameter named: ``dy/dp`` integrated
        with the model (see :func:`kompartment.engine.localsens.run_sensitivity`).
        ``parameters`` are slot labels, ``'k'`` or ``'Kd[I-129]'``; ``compiled``
        as for :meth:`run`, for the model's derivative in the sensitivity
        equations. Returns ``{'t', 'y', 'sens', 'chosen', 'states', 'stats'}``."""
        from .engine.localsens import run_sensitivity
        return run_sensitivity(self, parameters, most=most, differenced=differenced, compiled=compiled)

    def calibrate(self, targets: Sequence[Mapping[str, Any]], variables: Sequence[Mapping[str, Any]], *,
                  method: Optional[str] = None, max_evals: Optional[int] = None, seed: Optional[int] = None,
                  on_progress: Optional[Callable[[Dict[str, Any]], Any]] = None,
                  apply: bool = False, precision: bool = True) -> Dict[str, Any]:
        """Searches for the parameter values that put endpoints where they are
        asked to be (see :func:`kompartment.engine.calibrate.calibrate`).

        ``targets``: ``{'output': label, 'when': 'end'|'max'|'time'|..., 'time',
        'value', 'scale', 'weight'}``; ``variables``: ``{'key': slot label,
        'lower', 'upper', 'space': 'linear'|'log', 'start'}``; ``method``
        'nelder' (the default), 'lm' or 'de'. ``apply=True`` writes the values
        found into this model, as :meth:`put_values` does. Returns the search's
        result, ``result['values']`` holding each variable's ``was`` and
        ``value``, ``result['matched']`` whether every target was met and
        ``result['precision']`` how well the values are known (standard
        errors, ranges, correlations; ``precision=False`` leaves it out).
        """
        from .engine.calibrate import calibrate
        result = calibrate(self, targets=targets, variables=variables, method=method, max_evals=max_evals,
                           seed=seed, on_progress=on_progress, precision=precision)
        if apply:
            self.put_values(result.get('values') or [])
        return result

    def data_rows(self, blocks: Optional[Iterable[str]] = None) -> List[Dict[str, Any]]:
        """The model's data as rows, as *Save data* collects them: every
        parameter and lookup table (or those of ``blocks``, by qualified
        name), one row per value -- ``{'id', 'unit', 'time', 'value', 'pdf',
        'note', 'kind', ...}``. See :func:`kompartment.datatable.collect`."""
        from .datatable import collect
        rows = collect(self._resolved_raw())
        if blocks is None:
            return rows
        want = set(blocks)

        def name_of(row: Mapping[str, Any]) -> str:
            b = row.get('block')
            if not b:
                return str(row.get('id'))
            return f"{b['system']}.{b['name']}" if b.get('system') else str(b.get('name'))

        return [r for r in rows if name_of(r) in want]

    def export_data(self, path: PathLike, blocks: Optional[Iterable[str]] = None) -> bytes:
        """Writes the model's parameters and lookup tables to a spreadsheet
        (``.xlsx``) or an HDF5 file (``.h5``, ``.hdf5``), as *Save data*
        does; returns the bytes. The file can be edited and read back with
        :meth:`import_data`, here or in the application."""
        from .io.datafile import write_data_hdf5, write_data_workbook
        from .jsonio import slug
        rows = self.data_rows(blocks)
        if not rows:
            raise EditError('This model has no parameters or lookup tables to write out.')
        suffix = Path(path).suffix.lower()
        if suffix == '.xlsx':
            data = write_data_workbook(rows, slug(self._raw.get('name'))[:31] or 'data')
        elif suffix in ('.h5', '.hdf5'):
            data = write_data_hdf5(rows, self._raw.get('name') or 'model')
        else:
            raise EditError(f"'{path}': data is written as .xlsx or .h5")
        Path(path).write_bytes(data)
        return data

    def import_data(self, source: Any, *, create: bool = False) -> Any:
        """Reads values, distributions and lookup tables from a spreadsheet
        or an HDF5 data file into the model, as *Open data* does, and returns
        the report (``values``, ``tables``, ``pdfs``, ``created``,
        ``unmatched``, ``problems``...; ``str(report)`` says it in a
        paragraph). An id nothing in the model matches is reported, or with
        ``create=True`` becomes a new parameter or lookup table. ``source`` is
        a path or the file's bytes (a spreadsheet or HDF5, told by its
        content)."""
        from .datatable import apply
        from .io.datafile import read_data_hdf5, read_data_workbook
        data = source if isinstance(source, (bytes, bytearray, memoryview)) else Path(source).read_bytes()
        got = read_data_hdf5(data) if bytes(data[:8]) == b'\x89HDF\r\n\x1a\n' else read_data_workbook(data)
        report = apply(self._raw, got['rows'], create=create)
        report.problems[:0] = list(got.get('problems') or [])
        self._invalidate()
        self.settle()
        return report

    def put_values(self, values: Iterable[Mapping[str, Any]]) -> int:
        """Writes ``{'key', 'value'}`` pairs into the model, ``key`` a slot
        label as the sampler, the sensitivity and the optimiser spell it
        (``'k'``, ``'Kd[I-129]'``): the block's own value, or its value at the
        index the label names. Returns how many were written; a key naming no
        block, a value that is not a finite number and a value the block
        refuses are passed over (the application's *Update the parameters*)."""
        n = 0
        for v in values:
            value = v.get('value')
            if isinstance(value, bool) or not isinstance(value, (int, float)) or not math.isfinite(value):
                continue
            m = re.match(r'^([^[]+)((?:\[[^\]]*\])*)$', str(v.get('key') if v.get('key') is not None else ''))
            if not m:
                continue
            block = self.get(m.group(1))
            if block is None:
                continue
            lists = list(block.raw.get('index_lists') or [])
            parts = re.findall(r'\[([^\]]*)\]', m.group(2))
            at = {lists[i]: part for i, part in enumerate(parts) if i < len(lists)}
            try:
                if at:
                    block.set_value(js_text(value), at=at, key='value')
                else:
                    block.set_value(js_text(value), key='value')
            except (KompartmentError, ValueError, KeyError, TypeError):
                continue
            n += 1
        return n

    def validate(self, *, node: str = 'node', timeout: float = 300) -> List[str]:
        """Runs Kompartment's own checks on the model, through Node.js.

        Loads the model as the application does, checks every equation, and
        builds it as a run would. Returns the warnings; raises
        :class:`kompartment.ValidationError` with every error when there are
        any. Needs ``node`` on the path and the Kompartment sources: this
        package's own repository, or the ``src`` directory named by the
        ``KOMPARTMENT_SRC`` environment variable.

        Lists of values kept in the model's data file are read into what is
        handed over: the application refuses a model with any unread.
        """
        from .check import validate_with_node
        from .io import datalinks
        self.settle()
        source = self
        if datalinks.links(self._raw):
            source = self.copy()
            source.inline_data()
        return validate_with_node(source, node=node, timeout=timeout)


def _stringify_sorted(value: Any) -> str:
    """``JSON.stringify`` with the keys of every object in order, as the application's ``canonical`` puts them:
    by their letters, those that are whole numbers first and by their size."""
    if isinstance(value, dict):
        def place(k: str) -> Tuple[int, int, bytes]:
            whole = re.fullmatch(r'0|[1-9][0-9]{0,9}', k) is not None and int(k) < 2 ** 32 - 1
            return (0, int(k), b'') if whole else (1, 0, k.encode('utf-16-be', 'surrogatepass'))
        return '{' + ','.join(json.dumps(k, ensure_ascii=False) + ':' + _stringify_sorted(value[k])
                              for k in sorted(value, key=place)) + '}'
    if isinstance(value, (list, tuple)):
        return '[' + ','.join(_stringify_sorted(v) for v in value) + ']'
    return _stringify_allowed(value, ())


def _stringify_allowed(value: Any, allow: Sequence[str]) -> str:
    """``JSON.stringify(value, allow)``: the property list applies at every depth."""
    if value is None:
        return 'null'
    if isinstance(value, bool):
        return 'true' if value else 'false'
    if isinstance(value, (int, float)):
        return js_number(value)
    if isinstance(value, str):
        return json.dumps(value, ensure_ascii=False)
    if isinstance(value, dict):
        return '{' + ','.join(json.dumps(k, ensure_ascii=False) + ':' + _stringify_allowed(value[k], allow)
                              for k in allow if k in value) + '}'
    if isinstance(value, (list, tuple)):
        return '[' + ','.join(_stringify_allowed(v, allow) for v in value) + ']'
    return 'null'
