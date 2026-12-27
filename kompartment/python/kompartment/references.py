"""What the blocks of a model read: every equation and every target, walked.

A bare name in an equation means the block of the writer's own sub-system
called that, or else the one of the top level (:mod:`.names`). So a name given
to a block can take the place of another that is read by it: put a ``Kd`` into
``A``, and an equation of ``A`` that reads the ``Kd`` of the top level reads the
new one instead, in a model that goes on building with another number in it.
What follows a name through an edit (:mod:`.model`) and what gives a block one
(:class:`~kompartment.Model` and :mod:`.datatable`) therefore ask here what is
read, on the model's dictionary, as ``forEachEquation``, ``forEachTarget`` and
``readPast`` do in the application's ``src/domain/edit.js``.
"""

from __future__ import annotations

from typing import Any, Callable, Dict, Mapping, Optional, Set

from .blocks import EVENT_EQUATION_KEYS, FARF_EQUATION_KEYS, WASTE_EQUATION_KEYS
from .equations import references_in
from .io.csv import js_string
from .names import parent_of, qualified_name, reference_from, resolve_reference, system_of

#: The equations each block that remembers writes, and the triggers it names.
RECORDER_EQUATIONS = {
    'min_max': ('target',), 'running_mean': ('target',), 'snapshot': ('target', 'initial'),
    'delay': ('target', 'delay'), 'trigger': ('first', 'second'),
}
RECORDER_TRIGGERS = {
    'min_max': ('reset_trigger', 'start_trigger', 'stop_trigger'),
    'running_mean': ('reset_trigger', 'start_trigger', 'stop_trigger'),
    'snapshot': ('trigger',), 'delay': (), 'trigger': (),
}
RECORDER_COLLECTION = {
    'min_max': 'min_maxes', 'running_mean': 'running_means', 'snapshot': 'snapshots',
    'delay': 'delays', 'trigger': 'triggers',
}

Known = Callable[[str], bool]
#: Which blocks a walk is over: ``among(system, block)``.
Among = Callable[[str, Dict[str, Any]], bool]
#: What is called on an equation: its text, its sub-system, its block and the names it has of its own.
EquationVisitor = Callable[[str, str, Dict[str, Any], Optional[Set[str]]], Optional[str]]
#: What is called on a target: its text, its sub-system and its block.
TargetVisitor = Callable[[str, str, Dict[str, Any]], str]


def each_equation(raw: Mapping[str, Any], fn: EquationVisitor, among: Optional[Among] = None) -> None:
    """Calls ``fn(text, system, block, locals)`` on every equation in the
    model; a string returned replaces the text. Per-index equations are
    visited as their block's, and so are a transfer's availability operands
    and an event's action shares. ``locals`` are the names an equation has of
    its own: a function's parameters."""

    def visit(holder: Dict[str, Any], key: str, system: str, block: Dict[str, Any],
              locals_: Optional[Set[str]] = None) -> None:
        v = holder.get(key)
        if isinstance(v, str):
            nxt = fn(v, system, block, locals_)
            if nxt is not None:
                holder[key] = nxt

    def both(block: Dict[str, Any], key: str, locals_: Optional[Set[str]] = None) -> None:
        system = system_of(block)
        visit(block, key, system, block, locals_)
        for e in block.get('entries') or []:
            visit(e, key, system, block, locals_)

    def of(collection: str) -> list:
        blocks = raw.get(collection) or []
        return blocks if among is None else [b for b in blocks if among(system_of(b), b)]

    for t in of('transfers'):
        both(t, 'rate')
        a = t.get('availability')
        if isinstance(a, dict):
            for key in ('limit', 'top', 'bottom'):
                visit(a, key, system_of(t), t)
    for s in of('inflows'):
        both(s, 'rate')
    for e in of('expressions'):
        both(e, 'equation')
    for kind, collection in RECORDER_COLLECTION.items():
        for b in of(collection):
            for key in RECORDER_EQUATIONS[kind] + RECORDER_TRIGGERS[kind]:
                both(b, key)
    for f in of('functions'):
        both(f, 'equation', set(map(js_string, f.get('parameters') or [])))
    for c in of('compartments'):
        both(c, 'initial')
        both(c, 'dydt')
        # The per-nuclide map of an older file, whose values are equations too.
        by_nuclide = c.get('initial')
        if isinstance(by_nuclide, dict):
            for nuclide, v in by_nuclide.items():
                nxt = fn(js_string(v), system_of(c), c, None)
                if nxt is not None:
                    by_nuclide[nuclide] = nxt
    for f in of('farfields'):
        for key in FARF_EQUATION_KEYS:
            both(f, key)
    for w in of('waste_packages'):
        for key in WASTE_EQUATION_KEYS:
            both(w, key)
    for d in of('events'):
        for key in EVENT_EQUATION_KEYS:
            both(d, key)
        for a in d.get('actions') or []:
            visit(a, 'fraction', system_of(d), d)


def each_target(raw: Mapping[str, Any], fn: TargetVisitor, among: Optional[Among] = None) -> None:
    """Calls ``fn(name, system, block)`` on every block name a reduction
    reduces; what it returns replaces the name."""
    for o in raw.get('index_reductions') or []:
        system = system_of(o)
        if among is not None and not among(system, o):
            continue
        if isinstance(o.get('target'), str) and o['target']:
            o['target'] = fn(o['target'], system, o)
        for e in o.get('entries') or []:
            if isinstance(e.get('target'), str) and e['target']:
                e['target'] = fn(e['target'], system, o)
    for g in raw.get('block_reductions') or []:
        system = system_of(g)
        if among is not None and not among(system, g):
            continue
        if isinstance(g.get('targets'), list):
            g['targets'] = [fn(t, system, g) for t in g['targets']]
        for e in g.get('entries') or []:
            if isinstance(e.get('targets'), list):
                e['targets'] = [fn(t, system, g) for t in e['targets']]


def top_level_reads(raw: Mapping[str, Any], among: Among, known: Known) -> Dict[str, str]:
    """The blocks of the top level that are read by their bare names, each with
    the first block that does: by the equations and the targets of the blocks
    ``among(system, block)`` picks out."""
    read: Dict[str, str] = {}

    def note(q: Optional[str], block: Dict[str, Any]) -> None:
        if q is not None and not parent_of(q):
            read.setdefault(q, qualified_name(block))

    def equation(text: str, system: str, block: Dict[str, Any], locals_: Optional[Set[str]]) -> None:
        for q in references_in(text, system, known, locals_):
            note(q, block)

    def target(ref: str, system: str, block: Dict[str, Any]) -> str:
        note(resolve_reference(ref, system, known), block)
        return ref

    each_equation(raw, equation, among)  # type: ignore[arg-type]
    each_target(raw, target, among)
    return read


def read_past(raw: Mapping[str, Any], system: str, known: Known) -> Callable[[str], Optional[str]]:
    """Asks, of one sub-system, which of its blocks reads a block of the top
    level by a name: the reader's own name, or ``None`` where none does. A
    block given that name in the sub-system would be read in its place."""
    read: Optional[Dict[str, str]] = None

    def reader(local: str) -> Optional[str]:
        nonlocal read
        if not system or not known(local):
            return None
        if read is None:
            read = top_level_reads(raw, lambda where, block: where == system, known)
        return read.get(local)
    return reader


def takes_its_place(reader: str, name: str, system: str) -> str:
    """Says that a name would have another block read than the one meant."""
    return (f"'{reader}' reads '{name}' of the top level, and a block called that in '{system}' would be read in its "
            'place.')


def written_from(target: str, system: str, known: Known, locals_: Optional[Set[str]] = None) -> str:
    """How a block is written from a sub-system: by its path where its bare name
    is one the equation has of its own, a function's parameter."""
    text = reference_from(target, system, known)
    return target if locals_ and text in locals_ else text
