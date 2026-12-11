"""Scenes: a model drawn as what it stands for.

A compartment model is boxes and arrows, and what it models is a vault in
rock, a lake in a valley, a canister in clay. A **scene** places forms in
space -- a box, a cylinder, a ring, an outline drawn in plan and raised --
each with a position and a size in metres, and says which of the model's
series each one shows. Kompartment's App designer draws scenes and a Scene
part of an app colours one by a run; this module makes and changes them from
code, so that a scene of a thousand shapes can be written by a loop.

A scene is kept in the model file under ``scenes``, beside the app. It changes
no number the model computes, and a rename in the model follows into it
(:mod:`kompartment.apps` walks a scene's series with an app's).

This is the application's ``src/domain/scenes.js``, function for function:
the same reading, the same edits, the same refusals in the same words, and the
same file afterwards, key for key. The scene as a table of text, which the
application offers for a spreadsheet, is not here: a program has the shapes
themselves.

Lengths are metres: ``x`` east, ``y`` north, ``z`` up. A shape's ``at`` is its
centre in plan and the level of its underside.
"""

from __future__ import annotations

import math
import re
from typing import Any, Callable, Dict, Iterable, List, Mapping, Optional, Sequence, Tuple, TypeVar

from .apps import rename_app_scene
from .errors import EditError
from .indexlists import derive_block_lists, derive_elements
from .io.csv import JS_WHITESPACE
from .jsonio import js_text

T = TypeVar('T')

#: How many scenes a model may have.
MAX_SCENES = 24

#: How many shapes one scene may have.
MAX_SHAPES = 5000

#: How many points an outline may have.
MAX_POINTS = 400

#: How far from the origin anything may be, and how large, in metres.
REACH = 1e9

#: How many series one shape may show (an app's result takes as many).
MAX_SERIES = 32

_NAME_MAX = 60

#: The forms a shape can be, in the order the application offers them, and what each is called.
FORMS: Dict[str, str] = {'box': 'Box', 'cylinder': 'Cylinder', 'ring': 'Ring', 'outline': 'Outline'}

#: The colours a shape that shows nothing can be drawn in.
SCENE_COLOURS = ['slate', 'blue', 'teal', 'green', 'olive', 'amber', 'orange', 'red', 'purple', 'brown']

#: The keys each form carries besides its id, in the order they are written.
#:
#: ``name``    what the shape is called on the picture; without one it is called by what it shows
#: ``at``      its centre in plan and the level of its underside: east, north and up
#: ``size``    a box's lengths east, north and up, before it is turned
#: ``radius``  a cylinder's or a ring's, and ``inner`` a ring's bore
#: ``height``  how far it runs along its axis: its height standing, its length lying
#: ``axis``    ``x`` or ``y`` for a cylinder or a ring that lies along one
#: ``points``  an outline in plan, as easts and norths from ``at``
#: ``turn``    degrees about the vertical through ``at``, anticlockwise from above
#: ``colour``  what it is drawn in while it shows nothing
#: ``hollow``  True where a flat picture draws its outline and not its face, so that what is under it is seen
#: ``series``  what it shows: the model's series it adds up, each ``{block}`` or ``{block, index}``
SHAPE_KEYS: Dict[str, List[str]] = {
    'box': ['name', 'at', 'size', 'turn', 'colour', 'hollow', 'series'],
    'cylinder': ['name', 'at', 'radius', 'height', 'axis', 'turn', 'colour', 'hollow', 'series'],
    'ring': ['name', 'at', 'radius', 'inner', 'height', 'axis', 'turn', 'colour', 'hollow', 'series'],
    'outline': ['name', 'at', 'points', 'height', 'turn', 'colour', 'hollow', 'series'],
}

#: A map under a scene's plan: a picture held in the file itself, as a data URL of one of
#: ``MAP_TYPES`` and no longer than ``MAP_MOST`` characters, with ``box`` where its edges are
#: (west, south, east and north, in metres), ``pale`` how far it is drawn towards the ground the
#: picture is on (nothing to ``MAP_PALEST``) and ``grey`` True where its colours are drawn as greys.
MAP_KEYS = ['src', 'box', 'pale', 'grey']
MAP_TYPES = ['image/png', 'image/jpeg', 'image/webp']
MAP_MOST = 2 * 1024 * 1024
MAP_PALEST = 0.9
_MAP_SRC_RE = re.compile(r'data:image/(?:png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}')

_ID_RE = re.compile(r'[A-Za-z0-9_-]{1,40}')
_NUMBERED_RE = re.compile(r's([0-9]{1,9})')
_ARRAY_INDEX_RE = re.compile(r'0|[1-9][0-9]{0,9}')
_UNSAFE_KEYS = {'__proto__', 'constructor', 'prototype'}


# --- reading ----------------------------------------------------------------------

def _is_list(v: Any) -> bool:
    return isinstance(v, (list, tuple))


def _num(v: Any) -> Optional[float]:
    """A number within reach, or None. Only a number is one: nothing here is typed text."""
    if isinstance(v, bool) or not isinstance(v, (int, float)):
        return None
    if isinstance(v, int):
        return v if abs(v) <= REACH else None
    return v if math.isfinite(v) and abs(v) <= REACH else None


def _positive(v: Any) -> Optional[float]:
    """A number above zero within reach, or None."""
    n = _num(v)
    return n if n is not None and n > 0 else None


def _units(s: str) -> int:
    """A text's length as JavaScript counts it: in UTF-16 units."""
    return len(s.encode('utf-16-le', 'surrogatepass')) // 2


def _text(v: Any, most: int) -> str:
    """Text no longer than ``most`` characters, or nothing for what is not text."""
    if not isinstance(v, str):
        return ''
    return v[:most] if _units(v) > most else v


def _cut(v: Any, most: int) -> str:
    """Text cut at ``most`` UTF-16 units, as ``String.prototype.slice`` cuts it."""
    if not isinstance(v, str):
        return ''
    if _units(v) <= most:
        return v
    return v.encode('utf-16-le', 'surrogatepass')[:2 * most].decode('utf-16-le', 'surrogatepass')


def _entries(d: Mapping[str, Any]) -> List[Tuple[str, Any]]:
    """A dictionary's entries in the order JavaScript keeps an object's: the
    keys that are whole numbers first, rising, and then the rest as written."""
    keys = [k for k in d if isinstance(k, str)]
    whole = sorted((k for k in keys if _ARRAY_INDEX_RE.fullmatch(k) and int(k) < 4294967295), key=int)
    if not whole:
        return [(k, d[k]) for k in keys]
    first = set(whole)
    return [(k, d[k]) for k in whole] + [(k, d[k]) for k in keys if k not in first]


def _triple(v: Any, read: Callable[[Any], Optional[float]], fallback: float) -> List[float]:
    """Three numbers, each ``fallback`` where the file gives none."""
    items = list(v) if _is_list(v) else []
    out = []
    for k in range(3):
        n = read(items[k]) if k < len(items) else None
        out.append(fallback if n is None else n)
    return out


def _read_points(v: Any) -> List[List[float]]:
    """An outline's points: every pair of numbers there is, as far as an outline goes."""
    out: List[List[float]] = []
    for p in v if _is_list(v) else []:
        if len(out) >= MAX_POINTS:
            break
        if not _is_list(p):
            continue
        x = _num(p[0]) if len(p) > 0 else None
        y = _num(p[1]) if len(p) > 1 else None
        if x is not None and y is not None:
            out.append([x, y])
    return out


def _read_index(v: Any) -> Optional[Dict[str, str]]:
    if not isinstance(v, dict):
        return None
    out: Dict[str, str] = {}
    for k, x in _entries(v):
        if k in _UNSAFE_KEYS or not k:
            continue
        if isinstance(x, bool) or not isinstance(x, (str, int, float)):
            continue
        out[k] = x if isinstance(x, str) else js_text(x)
        if len(out) >= 16:
            break
    return out or None


def read_series_ref(v: Any) -> Optional[Dict[str, Any]]:
    """What a shape shows, one series of it: a block, and optionally which of
    its indices -- ``{'block': 'Waste'}``, ``{'block': 'Waste', 'index': {'Package': 'p1'}}``.
    None for what names no block."""
    if not isinstance(v, dict):
        return None
    block = _cut(v.get('block'), 400)
    if not block:
        return None
    index = _read_index(v.get('index'))
    return {'block': block, 'index': index} if index else {'block': block}


def _read_series(v: Any) -> List[Dict[str, Any]]:
    out: List[Dict[str, Any]] = []
    for s in v if _is_list(v) else []:
        if len(out) >= MAX_SERIES:
            break
        ref = read_series_ref(s)
        if ref:
            out.append(ref)
    return out


def read_shape(v: Any) -> Optional[Dict[str, Any]]:
    """One shape as this module understands it, or None for a form it does not
    know and for an outline of fewer than three points, which is no shape.

    Its id is kept where it is one and is empty otherwise: :func:`read_scenes`
    gives every shape of a scene an id of its own once it has read them all.
    """
    if not isinstance(v, dict):
        return None
    form = v.get('form')
    if not isinstance(form, str) or form not in FORMS:
        return None
    ident = v.get('id')
    out: Dict[str, Any] = {'id': ident if isinstance(ident, str) and _ID_RE.fullmatch(ident) else ''}
    name = _text(v.get('name'), _NAME_MAX)
    if name:
        out['name'] = name
    out['form'] = form
    out['at'] = _triple(v.get('at'), _num, 0)
    if form == 'box':
        out['size'] = _triple(v.get('size'), _positive, 1)
    elif form == 'outline':
        out['points'] = _read_points(v.get('points'))
        if len(out['points']) < 3:
            return None
        height = _positive(v.get('height'))
        out['height'] = 1 if height is None else height
    else:
        radius = _positive(v.get('radius'))
        out['radius'] = 0.5 if radius is None else radius
        if form == 'ring':
            inner = _positive(v.get('inner'))
            out['inner'] = inner if inner is not None and inner < out['radius'] else out['radius'] / 2
        height = _positive(v.get('height'))
        out['height'] = 1 if height is None else height
        if v.get('axis') in ('x', 'y') and isinstance(v.get('axis'), str):
            out['axis'] = v['axis']
    turn = _num(v.get('turn'))
    if turn is not None and turn != 0 and abs(turn) <= 360:
        out['turn'] = turn
    colour = v.get('colour')
    if isinstance(colour, str) and colour in SCENE_COLOURS:
        out['colour'] = colour
    if v.get('hollow') is True:
        out['hollow'] = True
    series = _read_series(v.get('series'))
    if series:
        out['series'] = series
    return out


def _read_map_src(v: Any) -> Optional[str]:
    """A map's picture as the file holds one, or None for anything else."""
    return v if isinstance(v, str) and len(v) <= MAP_MOST and _MAP_SRC_RE.fullmatch(v) else None


def _read_map_box(v: Any) -> Optional[List[float]]:
    """A map's edges: four numbers within reach, the east beyond the west and the north beyond the
    south; or None."""
    if not _is_list(v) or len(v) != 4:
        return None
    box = [_num(x) for x in v]
    if any(n is None for n in box) or not (box[0] < box[2] and box[1] < box[3]):
        return None
    return box


def read_map(v: Any) -> Optional[Dict[str, Any]]:
    """A map under a scene, as this module understands one, or None: a picture it cannot read, or
    edges that are not, are no map. How pale it is is held to its range, and nothing is written of
    a map drawn as it is."""
    if not isinstance(v, dict):
        return None
    src = _read_map_src(v.get('src'))
    box = _read_map_box(v.get('box'))
    if not src or not box:
        return None
    out: Dict[str, Any] = {'src': src, 'box': box}
    pale = _num(v.get('pale'))
    if pale is not None and pale > 0:
        out['pale'] = min(pale, MAP_PALEST)
    if v.get('grey') is True:
        out['grey'] = True
    return out


def _next_number(ids: Iterable[Any]) -> int:
    """One more than the largest ``s<n>`` among ``ids``."""
    most = 0
    for ident in ids:
        m = _NUMBERED_RE.fullmatch(ident) if isinstance(ident, str) else None
        if m:
            most = max(most, int(m.group(1)))
    return most + 1


def _read_shapes(v: Any) -> List[Dict[str, Any]]:
    out: List[Dict[str, Any]] = []
    for s in v if _is_list(v) else []:
        if len(out) >= MAX_SHAPES:
            break
        shape = read_shape(s)
        if shape:
            out.append(shape)
    # Ids after the whole scene is read, so a missing or repeated one is given
    # the next free number rather than one a later shape already has.
    seen = set()
    for shape in out:
        if shape['id'] and shape['id'] not in seen:
            seen.add(shape['id'])
        else:
            shape['id'] = ''
    following = _next_number(seen)
    for shape in out:
        if not shape['id']:
            shape['id'] = f's{following}'
            following += 1
    return out


def _clean_name(v: Any) -> str:
    """A scene's name as it is kept: trimmed, and no longer than a name is."""
    return _text(v.strip(JS_WHITESPACE) if isinstance(v, str) else '', _NAME_MAX).strip(JS_WHITESPACE)


def _free_name(taken: Iterable[str], wanted: str) -> str:
    """``wanted`` where it is free, and otherwise the first of ``wanted 2``, ``wanted 3``... that is."""
    held = set(taken)
    if wanted and wanted not in held:
        return wanted
    base = wanted or 'Scene'
    k = 2 if wanted else 1
    while f'{base} {k}' in held:
        k += 1
    return f'{base} {k}'


def read_scenes(raw: Mapping[str, Any]) -> List[Dict[str, Any]]:
    """The scenes a model carries, read: every key this module defines and
    nothing else, every scene with a name of its own and every shape with an
    id of its own in its scene. Empty for a model with none.

    Each is ``{'name': ..., 'shapes': [...]}``, and what comes back is a copy:
    changing it changes nothing in the model (see the edits below for that).
    """
    out: List[Dict[str, Any]] = []
    scenes = raw.get('scenes') if isinstance(raw, dict) else None
    if not _is_list(scenes):
        return out
    taken: set = set()
    for s in scenes:
        if len(out) >= MAX_SCENES:
            break
        if not isinstance(s, dict):
            continue
        name = _free_name(taken, _clean_name(s.get('name')))
        taken.add(name)
        scene: Dict[str, Any] = {'name': name, 'shapes': _read_shapes(s.get('shapes'))}
        found = read_map(s.get('map'))
        if found:
            scene['map'] = found
        out.append(scene)
    return out


def find_scene(scenes: Sequence[Dict[str, Any]], name: Any) -> Optional[Dict[str, Any]]:
    """The scene called ``name`` among scenes read, or None."""
    return next((s for s in scenes or [] if isinstance(name, str) and s['name'] == name), None)


def count_scenes(raw: Mapping[str, Any]) -> Tuple[int, int]:
    """How many scenes a model has and how many shapes are in them, however
    they are written: ``(scenes, shapes)``. For the line an export writes about
    what it left out."""
    scenes = 0
    shapes = 0
    listed = raw.get('scenes') if isinstance(raw, dict) else None
    for s in listed if _is_list(listed) else []:
        if not isinstance(s, dict):
            continue
        scenes += 1
        inner = s.get('shapes')
        for shape in inner if _is_list(inner) else []:
            if isinstance(shape, dict):
                shapes += 1
    return scenes, shapes


# --- editing ----------------------------------------------------------------------

def edit_scenes(raw: Dict[str, Any], fn: Callable[[List[Dict[str, Any]]], T]) -> T:
    """Runs ``fn`` on the model's scenes, read, and writes them back whole --
    or takes the key off a model left with none."""
    scenes = read_scenes(raw)
    out = fn(scenes)
    if scenes:
        raw['scenes'] = scenes
    else:
        raw.pop('scenes', None)
    return out


def _scene_named(scenes: List[Dict[str, Any]], name: Any) -> Dict[str, Any]:
    scene = find_scene(scenes, name)
    if scene is None:
        raise EditError(f"There is no scene called '{js_text(name)}'.")
    return scene


def _shape_in(scene: Dict[str, Any], ident: Any) -> int:
    for k, s in enumerate(scene['shapes']):
        if isinstance(ident, str) and s['id'] == ident:
            return k
    raise EditError(f"'{scene['name']}' has no shape '{js_text(ident)}'.")


def add_scene(raw: Dict[str, Any], name: Any = '') -> str:
    """Adds a scene and returns its name: the one asked for, or ``Scene 1``, ``Scene 2``..."""
    def edit(scenes: List[Dict[str, Any]]) -> str:
        if len(scenes) >= MAX_SCENES:
            raise EditError(f'A model holds at most {MAX_SCENES} scenes.')
        wanted = _clean_name(name)
        if wanted and find_scene(scenes, wanted):
            raise EditError(f"There is already a scene called '{wanted}'.")
        made = _free_name((s['name'] for s in scenes), wanted)
        scenes.append({'name': made, 'shapes': []})
        return made
    return edit_scenes(raw, edit)


def rename_scene(raw: Dict[str, Any], old: Any, new: Any) -> str:
    """Renames a scene, and follows the rename into the parts of the app that show it."""
    def edit(scenes: List[Dict[str, Any]]) -> str:
        scene = _scene_named(scenes, old)
        wanted = _clean_name(new)
        if not wanted:
            raise EditError('A scene needs a name.')
        if wanted != scene['name'] and find_scene(scenes, wanted):
            raise EditError(f"There is already a scene called '{wanted}'.")
        scene['name'] = wanted
        return wanted
    made = edit_scenes(raw, edit)
    if made != old:
        rename_app_scene(raw, old, made)
    return made


def remove_scene(raw: Dict[str, Any], name: Any) -> bool:
    """Takes a scene off the model. A part of the app that showed it is left saying so."""
    def edit(scenes: List[Dict[str, Any]]) -> bool:
        scene = _scene_named(scenes, name)
        scenes.remove(scene)
        return True
    return edit_scenes(raw, edit)


def duplicate_scene(raw: Dict[str, Any], name: Any) -> str:
    """Copies a scene, shapes, map and all, and returns the copy's name."""
    def edit(scenes: List[Dict[str, Any]]) -> str:
        scene = _scene_named(scenes, name)
        if len(scenes) >= MAX_SCENES:
            raise EditError(f'A model holds at most {MAX_SCENES} scenes.')
        made = _free_name((s['name'] for s in scenes), _clean_name(f"{_text(scene['name'], _NAME_MAX - 6)} copy"))
        copy: Dict[str, Any] = {'name': made, 'shapes': _read_shapes(scene['shapes'])}
        if scene.get('map'):
            copy['map'] = read_map(scene['map'])
        scenes.insert(scenes.index(scene) + 1, copy)
        return made
    return edit_scenes(raw, edit)


def set_scene_map(raw: Dict[str, Any], scene: Any, patch: Any) -> bool:
    """Puts a map under a scene's plan, or changes the one there: what is given of ``MAP_KEYS``
    replaces what was, and a scene with no map yet needs its picture and its edges. ``None`` takes
    the map away. Returns whether the scene has one after."""
    if patch is not None and not isinstance(patch, dict):
        raise EditError('A map is its picture, its edges, and how pale and how grey it is drawn.')
    given: Dict[str, Any] = dict(_entries(patch)) if isinstance(patch, dict) else {}
    for key in given:
        if key not in MAP_KEYS:
            raise EditError(f"A map has no '{key}'.")
    if 'src' in given and not _read_map_src(given['src']):
        raise EditError(f'A map is a picture held in the file: a PNG, a JPEG or a WebP, as a data URL of at most '
                        f'{MAP_MOST // 1048576} MB.')
    if 'box' in given and not _read_map_box(given['box']):
        raise EditError("A map's edges are four numbers in metres, west, south, east and north, the east beyond the west and the north beyond the south.")  # noqa: E501
    if 'pale' in given and not (_is_number(given['pale']) and 0 <= given['pale'] <= MAP_PALEST):
        raise EditError(f'How pale a map is drawn is a number from 0, as it is, to {MAP_PALEST}.')
    if 'grey' in given and not isinstance(given['grey'], bool):
        raise EditError('Whether a map is drawn in greys is true or false.')

    def edit(scenes: List[Dict[str, Any]]) -> bool:
        target = _scene_named(scenes, scene)
        if patch is None:
            target.pop('map', None)
            return False
        if not target.get('map') and not ('src' in given and 'box' in given):
            raise EditError(f"'{target['name']}' has no map yet: give its picture and its edges.")
        target['map'] = read_map({**(target.get('map') or {}), **given})
        return True
    return edit_scenes(raw, edit)


def _is_number(v: Any) -> bool:
    return _num(v) is not None


def _is_triple(v: Any, ok: Callable[[Any], bool]) -> bool:
    return _is_list(v) and len(v) == 3 and all(ok(x) for x in v)


def _checked(form: str, patch: Any, now: Optional[Dict[str, Any]]) -> Dict[str, Any]:
    """What an edit asks of a shape, checked: every key one the form has, and
    every value one the reader would keep as it is. Raises for the first that
    is not, in the order of ``SHAPE_KEYS``."""
    given: Dict[str, Any] = dict(_entries(patch)) if isinstance(patch, dict) else {}
    for key in given:
        if key not in SHAPE_KEYS[form]:
            raise EditError(f"{'An' if form == 'outline' else 'A'} {FORMS[form].lower()} has no '{key}'.")
    if 'name' in given and not isinstance(given['name'], str):
        raise EditError("A shape's name is text.")
    if 'at' in given and not _is_triple(given['at'], _is_number):
        raise EditError("A shape's place is three numbers: east, north and up, in metres.")
    if 'size' in given and not _is_triple(given['size'], lambda x: _positive(x) is not None):
        raise EditError("A box's size is three numbers above zero: east, north and up, in metres.")
    if 'radius' in given and _positive(given['radius']) is None:
        raise EditError('A radius has to be above zero.')
    if form == 'ring' and ('inner' in given or ('radius' in given and now)):
        radius = given['radius'] if 'radius' in given else (now or {}).get('radius')
        inner = given['inner'] if 'inner' in given else (now or {}).get('inner')
        if _positive(inner) is None or not inner < (0.5 if radius is None else radius):
            raise EditError("A ring's bore has to be above zero and narrower than the ring.")
    if 'height' in given and _positive(given['height']) is None:
        raise EditError('A height has to be above zero.')
    if 'axis' in given and not (isinstance(given['axis'], str) and given['axis'] in ('x', 'y', 'z')):
        raise EditError('A shape lies along x or y, or stands on z.')
    if 'points' in given:
        pts = given['points']
        ok = (_is_list(pts) and 3 <= len(pts) <= MAX_POINTS
              and all(_is_list(p) and len(p) == 2 and all(_is_number(x) for x in p) for p in pts))
        if not ok:
            raise EditError(f'An outline is three points or more, and {MAX_POINTS} at most, '
                            'each an east and a north in metres.')
    if 'turn' in given and not (_is_number(given['turn']) and abs(given['turn']) <= 360):
        raise EditError('A turn is in degrees, from -360 to 360.')
    if 'colour' in given:
        colour = given['colour']
        blank = colour is None or (isinstance(colour, str) and colour == '')
        if not blank and not (isinstance(colour, str) and colour in SCENE_COLOURS):
            raise EditError(f"'{js_text(colour)}' is not a colour a shape can be ({', '.join(SCENE_COLOURS)}).")
    if 'hollow' in given and not isinstance(given['hollow'], bool):
        raise EditError('Whether a shape is drawn as its outline alone is true or false.')
    if 'series' in given:
        listed = given['series']
        if not (_is_list(listed) and len(listed) <= MAX_SERIES and all(read_series_ref(s) for s in listed)):
            raise EditError(f'What a shape shows is a list of at most {MAX_SERIES} series, '
                            'each {block} or {block, index}.')
    return given


def add_scene_shape(raw: Dict[str, Any], scene: Any, form: Any, props: Optional[Mapping[str, Any]] = None) -> str:
    """Adds a shape to a scene and returns its id.

    ``props`` are the form's own keys (``SHAPE_KEYS``); what is not given is
    the form's default -- a box of a metre each way, a cylinder a metre across
    and a metre high -- at the origin. An outline has no default: it needs its
    points.
    """
    if not isinstance(form, str) or form not in FORMS:
        raise EditError(f"There is no form called '{js_text(form)}'.")

    def edit(scenes: List[Dict[str, Any]]) -> str:
        target = _scene_named(scenes, scene)
        if len(target['shapes']) >= MAX_SHAPES:
            raise EditError(f'A scene holds at most {MAX_SHAPES} shapes.')
        shape = read_shape({**_checked(form, {} if props is None else props, None), 'form': form})
        if not shape:
            raise EditError('An outline needs its points: three or more, each an east and a north in metres.')
        shape['id'] = f"s{_next_number(s['id'] for s in target['shapes'])}"
        target['shapes'].append(shape)
        return shape['id']
    return edit_scenes(raw, edit)


def update_scene_shape(raw: Dict[str, Any], scene: Any, ident: Any, patch: Mapping[str, Any]) -> bool:
    """Changes some of a shape's settings. Its form and its id are not
    settings: see :func:`reform_scene_shape` for the first."""
    def edit(scenes: List[Dict[str, Any]]) -> bool:
        target = _scene_named(scenes, scene)
        at = _shape_in(target, ident)
        now = target['shapes'][at]
        target['shapes'][at] = read_shape({**now, **_checked(now['form'], patch, now), 'form': now['form'], 'id': now['id']})
        return True
    return edit_scenes(raw, edit)


def reform_scene_shape(raw: Dict[str, Any], scene: Any, ident: Any, form: Any) -> bool:
    """Makes a box, a cylinder or a ring one of the other two, keeping its
    place, its name and what it shows, and as near its size as the new form
    has: a cylinder as wide as the box's narrower side, a box round the
    cylinder. An outline is drawn, not sized, and is neither made of one nor
    into one."""
    if not isinstance(form, str) or form not in ('box', 'cylinder', 'ring'):
        raise EditError('A shape can be made a box, a cylinder or a ring.')

    def edit(scenes: List[Dict[str, Any]]) -> bool:
        target = _scene_named(scenes, scene)
        at = _shape_in(target, ident)
        now = target['shapes'][at]
        if now['form'] == 'outline':
            raise EditError('An outline is drawn, not sized: it stays an outline.')
        if now['form'] == form:
            return False
        made: Dict[str, Any] = {'id': now['id'], 'name': now.get('name'), 'form': form, 'at': now['at'],
                                'turn': now.get('turn'), 'colour': now.get('colour'), 'hollow': now.get('hollow'),
                                'series': now.get('series')}
        if form == 'box':
            across = 2 * now['radius']
            if now.get('axis') == 'x':
                made['size'] = [now['height'], across, across]
            elif now.get('axis') == 'y':
                made['size'] = [across, now['height'], across]
            else:
                made['size'] = [across, across, now['height']]
        else:
            if now['form'] == 'box':
                made['radius'] = min(now['size'][0], now['size'][1]) / 2
                made['height'] = now['size'][2]
            else:
                made['radius'] = now['radius']
                made['height'] = now['height']
                made['axis'] = now.get('axis')
            if form == 'ring':
                made['inner'] = made['radius'] / 2
        target['shapes'][at] = read_shape(made)
        return True
    return edit_scenes(raw, edit)


def remove_scene_shapes(raw: Dict[str, Any], scene: Any, ids: Iterable[str]) -> int:
    """Takes shapes off a scene, and returns how many there were."""
    def edit(scenes: List[Dict[str, Any]]) -> int:
        target = _scene_named(scenes, scene)
        gone = set(ids)
        before = len(target['shapes'])
        target['shapes'] = [s for s in target['shapes'] if s['id'] not in gone]
        return before - len(target['shapes'])
    return edit_scenes(raw, edit)


def _tidy(v: float) -> float:
    """A coordinate after arithmetic, on a whole micrometre: a tenth of a
    metre and two tenths make three tenths, not 0.30000000000000004. Rounded
    as ``Math.round`` rounds, a half going up."""
    x = v * 1e6
    low = math.floor(x)
    return (low + 1 if x - low >= 0.5 else low) / 1e6 + 0.0


def _moved(at: Sequence[float], by: Sequence[float], times: int = 1) -> List[float]:
    """A place moved by ``by``, held within reach."""
    out = []
    for c, d in zip(at, by):
        to = _tidy(c + times * d)
        if not abs(to) <= REACH:
            raise EditError('That is further than a scene reaches.')
        out.append(to)
    return out


def _checked_step(by: Any) -> Sequence[float]:
    if not _is_triple(by, _is_number):
        raise EditError('A move is three numbers: east, north and up, in metres.')
    return by


def move_scene_shapes(raw: Dict[str, Any], scene: Any, ids: Iterable[str], by: Sequence[float]) -> int:
    """Moves shapes by so much east, north and up, and returns how many moved."""
    _checked_step(by)

    def edit(scenes: List[Dict[str, Any]]) -> int:
        target = _scene_named(scenes, scene)
        which = set(ids)
        n = 0
        for shape in target['shapes']:
            if shape['id'] not in which:
                continue
            shape['at'] = _moved(shape['at'], by)
            n += 1
        return n
    return edit_scenes(raw, edit)


def duplicate_scene_shapes(raw: Dict[str, Any], scene: Any, ids: Iterable[str],
                           by: Sequence[float] = (0, 0, 0)) -> List[str]:
    """Copies shapes within their scene, each copy so much east, north and up
    of what it copies, and returns the copies' ids."""
    _checked_step(by)

    def edit(scenes: List[Dict[str, Any]]) -> List[str]:
        target = _scene_named(scenes, scene)
        which = set(ids)
        copies: List[Dict[str, Any]] = []
        following = _next_number(s['id'] for s in target['shapes'])
        for shape in target['shapes']:
            if shape['id'] not in which:
                continue
            if len(target['shapes']) + len(copies) >= MAX_SHAPES:
                raise EditError(f'A scene holds at most {MAX_SHAPES} shapes.')
            copy = read_shape(shape)
            copy['id'] = f's{following}'
            copy['at'] = _moved(shape['at'], by)
            following += 1
            copies.append(copy)
        target['shapes'].extend(copies)
        return [s['id'] for s in copies]
    return edit_scenes(raw, edit)


def _indices_of(raw: Mapping[str, Any], name: Any) -> Optional[List[str]]:
    """The names of an index list's indices, in its order; None for a list the model has not got."""
    listed = raw.get('index_lists') if isinstance(raw, dict) else None
    lists = derive_block_lists(derive_elements([l for l in listed if isinstance(l, dict)] if _is_list(listed) else []),
                               raw)
    found = next((l for l in lists if isinstance(l, dict) and isinstance(name, str) and l.get('name') == name), None)
    if found is None:
        return None
    indices = found.get('indices')
    out = []
    for i in indices if _is_list(indices) else []:
        n = i if isinstance(i, str) else (i.get('name') if isinstance(i, dict) else None)
        if isinstance(n, str):
            out.append(n)
    return out


def _is_whole(v: Any) -> bool:
    """``Number.isInteger``."""
    if isinstance(v, bool):
        return False
    return isinstance(v, int) or (isinstance(v, float) and v.is_integer())


def repeat_scene_shape(raw: Dict[str, Any], scene: Any, ident: Any, how: Mapping[str, Any]) -> List[str]:
    """Makes a row of a shape: ``how['count']`` of it in all, each
    ``how['step']`` east, north and up of the one before, and returns the ids
    of the ones made.

    ``how['along']`` names an index list, for the row that a list is: ten
    packages down a tunnel, each shape showing the next package. Every series
    of the shape that names an index of that list is moved one index on for
    each step, and the row ends where the list does.
    """
    count = how.get('count') if isinstance(how, dict) else None
    if not _is_whole(count) or count < 2 or count > MAX_SHAPES:
        raise EditError(f'A row is of two shapes or more, and {MAX_SHAPES} at most.')
    count = int(count)
    step = _checked_step(how.get('step'))
    along = how.get('along')
    along = '' if along is None else along
    indices: Optional[List[str]] = None
    if along:
        indices = _indices_of(raw, along)
        if indices is None:
            raise EditError(f"The model has no index list called '{js_text(along)}'.")

    def edit(scenes: List[Dict[str, Any]]) -> List[str]:
        target = _scene_named(scenes, scene)
        at = _shape_in(target, ident)
        first = target['shapes'][at]
        room = count - 1
        if indices is not None:
            start = [indices.index(s['index'][along]) if s['index'][along] in indices else -1
                     for s in first.get('series') or [] if s.get('index') and along in s['index']]
            if not start or any(k < 0 for k in start):
                raise EditError(f"Choose which of '{along}' the shape shows first: the row steps on from it.")
            room = min(room, len(indices) - 1 - max(start))
        if len(target['shapes']) + room > MAX_SHAPES:
            raise EditError(f'A scene holds at most {MAX_SHAPES} shapes.')
        following = _next_number(s['id'] for s in target['shapes'])
        made: List[Dict[str, Any]] = []
        for k in range(1, room + 1):
            copy = read_shape(first)
            copy['id'] = f's{following}'
            copy['at'] = _moved(first['at'], step, k)
            following += 1
            if indices is not None:
                for s in copy.get('series') or []:
                    if s.get('index') and along in s['index']:
                        s['index'][along] = indices[indices.index(s['index'][along]) + k]
            made.append(copy)
        target['shapes'][at + 1:at + 1] = made
        return [s['id'] for s in made]
    return edit_scenes(raw, edit)
