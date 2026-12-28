"""Whether a file has the form of a model, before anything is made of it.

A port of ``src/domain/modelshape.js``: the same refusals in the same words,
from the same table (``data/modelshape.json``, which ``tools/gen_data.mjs``
writes from the application's own).

What a model *says* is judged elsewhere, block by block and in the words of
models. All of that takes for granted that a list is a list and a block a block,
and a file written by hand or by a program need not be so: ``"transfers": 5``
would be an error about an ``int`` from whatever first walked the list, and
``"entries": {}`` no error at all, only a block that runs without the entries
somebody wrote. So the form is looked at first, and what is wrong with it is
said by where it is in the file.

Only the containers are looked at. Whether something is a list, an object or a
plain value is what the rest depends on; whether a plain value is a number or a
text is not, since every reader of one makes it what it needs and says so where
it cannot. A key the format has not got may hold anything.
"""

from __future__ import annotations

import json
import numbers
import re
from collections.abc import Mapping
from importlib import resources
from typing import Any, Callable, Dict, Iterable, List, Optional, Tuple, Union

from .errors import ModelShapeError
from .io.csv import JS_WHITESPACE
from .scenes import _entries

__all__ = ['ModelShapeError', 'shape_problems', 'check_shape']

#: How many places are named in the message, and how many are looked for.
SHOWN = 4
MOST = 100


class Shape:
    """What a value may be. ``kind`` is ``'plain'``, ``'text'`` or ``'any'``;
    ``'either'``, one of several (``of``); ``'list'``, where every item is ``of``
    -- ``item`` is what one is called, and ``gaps`` that one may be missing;
    ``'map'``, an object with keys of the model's own, where every value is ``of``;
    or ``'keys'``, an object with the format's ``keys``, under their older
    spellings as well. ``wanted`` is how a sentence says what belongs there."""

    __slots__ = ('kind', 'of', 'keys', 'item', 'gaps', 'wanted', 'called')

    def __init__(self, table: Union[str, Dict[str, Any]], renamed: Dict[str, str]) -> None:
        self.of: Any = None
        self.keys: Dict[str, Shape] = {}
        self.item: Optional[str] = None
        self.gaps = False
        if isinstance(table, str):
            self.kind = table
            self.wanted = {'plain': 'a plain value', 'text': 'a text'}.get(table, 'an object in braces')
        elif 'either' in table:
            self.kind = 'either'
            self.of = [Shape(t, renamed) for t in table['either']]
            self.wanted = ' or '.join(dict.fromkeys(s.wanted for s in self.of))
        elif 'list' in table:
            self.kind = 'list'
            self.of = Shape(table['list'], renamed)
            self.item = table.get('item')
            self.gaps = self.of.kind == 'plain' or bool(table.get('gaps'))
            self.wanted = 'a list'
        else:
            self.kind = 'map' if 'map' in table else 'keys'
            self.wanted = 'an object in braces'
            if self.kind == 'map':
                self.of = Shape(table['map'], renamed)
            else:
                self.keys = {k: Shape(t, renamed) for k, t in table['keys'].items()}
                for old, new in renamed.items():
                    if new in self.keys:
                        self.keys.setdefault(old, self.keys[new])
        #: What it is called on its own, which one of several goes without.
        self.called: str = (table.get('what') if isinstance(table, dict) else None) or self.wanted

    def fits(self, v: Any) -> bool:
        """Whether ``v`` is the kind of thing that belongs here, its inside aside."""
        kind = self.kind
        if kind == 'any':
            return True
        if kind == 'either':
            return any(s.fits(v) for s in self.of)
        if kind == 'list':
            fits = isinstance(v, (list, tuple))
        elif kind == 'plain':
            fits = _is_plain(v)
        elif kind == 'text':
            fits = v is None or isinstance(v, str)
        else:
            fits = isinstance(v, (dict, Mapping))
        # An array, a set, a date: a dictionary made in Python may hold what a file
        # cannot, and what reads it there knows whether it will do.
        return fits or not (_is_plain(v) or isinstance(v, (list, tuple, dict, Mapping)))


def _read_table() -> Shape:
    text = resources.files(__package__).joinpath('data', 'modelshape.json').read_text('utf-8')
    table = json.loads(text)
    return Shape(table, table['renamed'])


MODEL_SHAPE = _read_table()

#: A place in the file: the place it is in, the key there -- or, in a list, the
#: position, the name of what is there and what the list's items are called.
_Place = Optional[Tuple[Any, Optional[str], int, Any, Optional[str]]]
#: What is wrong somewhere: where, what it is, and what it should be.
_Misfit = Tuple[_Place, Any, str]


class _Enough(Exception):
    """As many places as were asked for have been found."""


def _is_plain(v: Any) -> bool:
    return v is None or isinstance(v, (str, int, float, numbers.Number))


class _Look:
    """One look through a file, for at most ``most`` places where a value is not what
    belongs there. ``entries`` gives an object's keys and values in the order they
    are looked at."""

    def __init__(self, raw: Any, most: Optional[int], entries: Callable[[Any], Iterable[Tuple[Any, Any]]]) -> None:
        self.most = most
        self.entries = entries
        self.found: List[_Misfit] = []
        try:
            self.at(raw, MODEL_SHAPE, None)
        except _Enough:
            pass

    def at(self, v: Any, shape: Shape, place: _Place) -> None:
        kind = shape.kind
        if kind == 'list' and isinstance(v, (list, tuple)):
            of, item, gaps = shape.of, shape.item, shape.gaps
            for i, x in enumerate(v):
                # A plain value in a list may be left empty; a block may not.
                if gaps and _is_plain(x):
                    continue
                here = (place, None, i, x.get('name') if isinstance(x, (dict, Mapping)) else None, item)
                if x is None:
                    self.say(x, item or of.wanted, here)
                else:
                    self.at(x, of, here)
        elif kind in ('keys', 'map') and isinstance(v, (dict, Mapping)):
            of, keys = shape.of, shape.keys
            if kind == 'map' and of.kind == 'any':
                return
            for k, x in self.entries(v):
                # Left empty is as good as left out, wherever a key is optional; all are.
                s = None if x is None else of or keys.get(k)
                if s is not None and not (s.kind == 'plain' and _is_plain(x)):
                    self.at(x, s, (place, k, 0, None, None))
        elif kind == 'either':
            fitting = next((s for s in shape.of if s.fits(v)), None)
            if fitting is None:
                self.say(v, shape.called, place)
            else:
                self.at(v, fitting, place)
        elif not shape.fits(v):
            self.say(v, shape.called, place)

    def say(self, v: Any, wanted: str, place: _Place) -> None:
        self.found.append((place, v, wanted))
        if self.most is not None and len(self.found) >= self.most:
            raise _Enough


def _found(v: Any) -> str:
    """What a value is, for a sentence."""
    if v is None:
        return 'empty (null)'
    if isinstance(v, (list, tuple)):
        return 'a list'
    if isinstance(v, (dict, Mapping)):
        return 'an object in braces'
    if isinstance(v, str):
        return 'a text' if v else 'an empty text'
    if isinstance(v, bool):
        return 'true' if v else 'false'
    return 'a number'


def _in_words(place: _Place) -> str:
    """A place in the file, in words: the innermost thing with a name, and what is
    under it."""
    if place is None:
        return 'the file'
    parts: List[str] = []
    numbered = ''
    while place is not None:
        place, key, at, name, item = place
        if key is not None:
            parts.append(f'{numbered}“{key}”')
            numbered = ''
            continue
        # What a list of plain values holds is told of by its number, whatever name it has.
        own = name.strip(JS_WHITESPACE) if item and isinstance(name, str) else ''
        if own:
            if numbered:
                parts.append(numbered[:-len(' in ')])
            parts.append(f"{re.sub('^an? ', 'the ', item)} {own}")
            return ' of '.join(parts)
        numbered += f'number {at + 1} in '
    return ' of '.join(parts + ([numbered[:-len(' in ')]] if numbered else []))


def shape_problems(raw: Any, most: Optional[int] = None) -> List[str]:
    """What is wrong with the form of a model file, a sentence each, up to ``most``
    of them."""
    # In whatever order until something is wrong: the order it is said in, which is
    # JavaScript's for the keys, would be a third of the work.
    if not _Look(raw, 1, lambda d: d.items()).found:
        return []
    return [f'{_in_words(place)} is {_found(v)}, and should be {wanted}'
            for place, v, wanted in _Look(raw, most, _entries).found]


def check_shape(raw: Any, what: str = 'This') -> Any:
    """``raw`` as it is, or a :class:`ModelShapeError` with where and how it has not
    the form of a model. ``what`` is what the file is called in the message."""
    problems = shape_problems(raw, MOST)
    if not problems:
        return raw
    rest = len(problems) - SHOWN
    more = f"; and {'many' if len(problems) >= MOST else rest} more" if rest > 0 else ''
    raise ModelShapeError(f"{what} does not have the form of a model: {'; '.join(problems[:SHOWN])}{more}.", problems)
