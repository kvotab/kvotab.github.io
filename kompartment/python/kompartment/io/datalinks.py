"""Lists of values kept in a data file beside the model.

A list of values (``pg``) is not a distribution but the sample itself, one value per realisation, and a
probabilistic assessment model can carry thousands of them, a thousand values each. Written into the model's
JSON a value costs 20 to 34 bytes (8 as a double), so such a model runs to hundreds of megabytes of text --
more than the application will decompress, and more than a model should be to read or to compare with another.

A model may keep them in an HDF5 file beside it instead. It names the file once::

    "data_file": {"path": "run7.h5", "sha256": "9f2c..."}

and each list kept there names its dataset where its values would be::

    "pdf": {"kind": "pg", "values": {"h5": "/parameters/NearField.Kd/values", "row": 3}, ...}

``h5`` is the dataset's path in the file; ``row`` the row of a two-dimensional dataset (from 0), which a
one-dimensional one has none of; ``start`` and ``count`` a part of that row (from ``start``, 0 by default,
``count`` values, the rest by default) -- which is how a column whose first value is the deterministic one
(``{"type": "raw", "include_deterministic": true}``) is linked: ``"start": 1``. The dataset holds numbers of any
width, read as doubles. The file's path is relative to the model file's folder, or absolute. ``sha256``, of the
whole file, is checked before anything is read when the model gives it, so a data file of another run is refused
rather than read.

Every engine reads the lists as it loads the model for a run -- this package, the application, the Julia
package and the C++ engine -- into the list the specification would otherwise hold, so nothing that samples
can tell a linked list from one written out. A value that is not a finite number (NaN) is a gap in the list, as
``null`` is in a list written out: the realisation holds the value before it.

The model itself keeps the link: :meth:`kompartment.Model.save` writes it back as it was, the file's path made
relative to wherever the model is saved, and ``save(path, data=...)`` writes every list of numbers into a new
data file (:func:`write`), a group per block::

    /<collection>/<qualified block name>/values    rows x realisations, one row per list of the block
    /<collection>/<qualified block name>/rows      whose list each row is: 'Kd_cement [Cs-135, DSI]'

Lists of different lengths in one block are padded with NaN and linked with their ``count``; a list holding
anything but finite numbers (a gap, a word) stays in the model as it was written, since a data file has no way
to say it.

Reading is :func:`resolve` (in place) on a copy of the model, which is what :meth:`kompartment.Model.project`
does. The engine's :class:`kompartment.engine.Project` refuses a model that still holds a link: unread, a list
would be no list at all, and the parameter would sit at its deterministic value in every realisation without a
word.
"""

from __future__ import annotations

import hashlib
import json
import math
import os
import posixpath
import sys
from array import array
from pathlib import Path
from typing import Any, Dict, Iterator, List, Mapping, MutableMapping, Optional, Sequence, Tuple, Union

from ..errors import KompartmentError
from ..jsonio import js_text
from ..keys import COLLECTIONS

#: The model's key naming its data file.
DATA_FILE = 'data_file'
#: The key of a link: the dataset's path.
LINK = 'h5'

PathLike = Union[str, 'os.PathLike[str]']


class DataLinkError(KompartmentError, ValueError):
    """A list linked to a data file that cannot be read: no file named, the file missing or another, a dataset
    that is not there or not a list of numbers."""


# --- where the lists are -----------------------------------------------------------------------------------


def is_link(values: Any) -> bool:
    """Whether a list's ``values`` is a link rather than the values."""
    return isinstance(values, Mapping) and isinstance(values.get(LINK), str)


def _is_list_spec(spec: Any) -> bool:
    return isinstance(spec, MutableMapping) and spec.get('kind') == 'pg'


def _qualified(block: Mapping[str, Any]) -> str:
    system = block.get('system')
    name = str(block.get('name') if block.get('name') is not None else '')
    return f'{system}.{name}' if system else name


def _index_label(index: Any) -> str:
    # As JavaScript writes them (`Object.values(index).join(', ')`), so that every engine names a list alike.
    if isinstance(index, Mapping):
        return ', '.join(js_text(v) for v in index.values())
    if isinstance(index, (list, tuple)):
        return ', '.join(js_text(v) for v in index)
    return '' if index is None else js_text(index)


def _number_text(x: Any) -> str:
    return js_text(x)


def _point_specs(points: Any) -> Iterator[Tuple[MutableMapping[str, Any], str]]:
    if not isinstance(points, list):
        return
    for p in points:
        if isinstance(p, list) and len(p) > 2 and _is_list_spec(p[2]):
            yield p[2], f'@ {_number_text(p[0])}'
        elif isinstance(p, MutableMapping) and _is_list_spec(p.get('pdf')):
            yield p['pdf'], f"@ {_number_text(p.get('x'))}"


def _is_table_spec(spec: Any) -> bool:
    """A lookup table's curves, one per realisation: ``realisations`` beside the points they vary, ``{values: rows |
    link, pos}`` (``isTable``)."""
    return isinstance(spec, MutableMapping) and 'values' in spec


def lists(project: Mapping[str, Any]) -> Iterator[Tuple[str, str, MutableMapping[str, Any], str]]:
    """Every list of values in the model: ``(collection, block, spec, where)``, where ``block`` is the block's
    qualified name and ``where`` names the list for a person -- ``'Kd_cement [Cs-135, DSI]'``,
    ``'Release [I-129] @ 1000'``.

    A list is where a distribution can be: a block's ``pdf`` and its entries', and the points of a lookup table
    (the block's own and its entries'). Values are never walked, so this costs the blocks and their entries,
    not the numbers. A table's curves read whole per realisation are :func:`tables`.
    """
    for collection, block, spec, where, table in _walk(project):
        if not table:
            yield collection, block, spec, where


def tables(project: Mapping[str, Any]) -> Iterator[Tuple[str, str, MutableMapping[str, Any], str]]:
    """Every table's curves read whole per realisation: ``(collection, block, spec, where)``, ``spec`` the
    ``realisations`` beside the points they vary, ``{values: rows | link, pos}``."""
    for collection, block, spec, where, table in _walk(project):
        if table:
            yield collection, block, spec, where


def _walk(project: Mapping[str, Any]) -> Iterator[Tuple[str, str, MutableMapping[str, Any], str, bool]]:
    """The lists and the tables' curves, in the order every engine walks them (``listsOf``): a holder's ``pdf``, its
    points' spreads, then its curves per realisation; the block, then its entries."""
    for collection in COLLECTIONS:
        blocks = project.get(collection)
        if not isinstance(blocks, list):
            continue
        for block in blocks:
            if not isinstance(block, Mapping):
                continue
            name = _qualified(block)
            if _is_list_spec(block.get('pdf')):
                yield collection, name, block['pdf'], name, False
            for spec, at in _point_specs(block.get('points')):
                yield collection, name, spec, f'{name} {at}', False
            if _is_table_spec(block.get('realisations')):
                yield collection, name, block['realisations'], name, True
            entries = block.get('entries')
            if not isinstance(entries, list):
                continue
            for entry in entries:
                if not isinstance(entry, Mapping):
                    continue
                label = f"{name} [{_index_label(entry.get('index'))}]"
                if _is_list_spec(entry.get('pdf')):
                    yield collection, name, entry['pdf'], label, False
                for spec, at in _point_specs(entry.get('points')):
                    yield collection, name, spec, f'{label} {at}', False
                if _is_table_spec(entry.get('realisations')):
                    yield collection, name, entry['realisations'], label, True


def links(project: Mapping[str, Any]) -> List[Tuple[MutableMapping[str, Any], str]]:
    """The lists kept in the data file: ``(spec, where)`` for each whose ``values`` is a link -- a table's curves
    read per realisation among them, whose spec is its ``realisations`` (no ``kind``)."""
    return [(spec, where) for _, _, spec, where, _ in _walk(project) if is_link(spec.get('values'))]


def _is_table_link(spec: Mapping[str, Any]) -> bool:
    return spec.get('kind') != 'pg'


def data_file(project: Mapping[str, Any]) -> Optional[Dict[str, Any]]:
    """The model's ``data_file`` -- ``{'path', 'sha256'}`` -- or None when it names none. Raises
    :class:`DataLinkError` for one that is not a path."""
    raw = project.get(DATA_FILE)
    if raw is None:
        return None
    if not isinstance(raw, Mapping) or not isinstance(raw.get('path'), str) or not raw['path'].strip():
        raise DataLinkError(f"The model's {DATA_FILE} names no file: it should be "
                            '{"path": "<file>.h5", "sha256": "<its SHA-256>"}.')
    sha = raw.get('sha256')
    if sha is not None and not (isinstance(sha, str) and len(sha) == 64
                                and all(c in '0123456789abcdefABCDEF' for c in sha)):
        raise DataLinkError(f"The model's {DATA_FILE} gives {json.dumps(sha)} as the file's SHA-256, "
                            'which is 64 hexadecimal digits.')
    return {'path': raw['path'], 'sha256': sha.lower() if isinstance(sha, str) else None}


def locate(path: str, base: Optional[PathLike] = None) -> Path:
    """The data file named ``path`` (as the model writes it, with ``/``), from a model in the folder ``base`` (the
    working directory when None)."""
    p = Path(path)
    if p.is_absolute():
        return p
    parts = posixpath.normpath(path.replace('\\', '/')).split('/')
    return Path(base if base is not None else os.getcwd()) / Path(*parts)


# --- reading ------------------------------------------------------------------------------------------------


def sha256_of(data: Union[bytes, bytearray, memoryview]) -> str:
    """The SHA-256 of a file's bytes, in lowercase hexadecimal as the model writes it."""
    return hashlib.sha256(data).hexdigest()


def _norm(path: str) -> str:
    parts = [p for p in str(path).replace('\\', '/').split('/') if p not in ('', '.')]
    return '/' + '/'.join(parts)


class DataFile:
    """A data file read: its datasets by path (numbers as ``array('d')``, with their dimensions) and what could
    not be read of it, by path."""

    def __init__(self, name: str, data: Union[bytes, bytearray, memoryview]) -> None:
        from .hdf5read import read_hdf5  # pylint: disable=import-outside-toplevel
        self.name = name
        out = read_hdf5(bytes(data))
        self.datasets: Dict[str, Tuple[Any, List[int]]] = {
            _norm(d['path']): (d['values'], [int(x) for x in d['dims']]) for d in out['datasets']}
        self.problems: Dict[str, str] = {}
        for p in out['problems']:
            at, _, why = p.partition(': ')
            self.problems[_norm(at)] = why

    def why_not(self, path: str) -> Optional[str]:
        """Why the dataset at ``path`` could not be read: its own problem, or that of the group it is in (a group
        whose links the reader cannot follow hides everything below it)."""
        parts = path.split('/')
        for n in range(len(parts), 0, -1):
            why = self.problems.get('/'.join(parts[:n]) or '/')
            if why is not None:
                return why
        return None

    def rows(self, link: Mapping[str, Any], where: str) -> List[List[float]]:
        """A table's curves a link takes (``rowsOfLink``): one list per realisation, from a matrix whose rows (or
        columns, ``"realisation": "column"``) are the realisations; ``start`` and ``count`` a run of them."""
        values, dims, first, count, along, width = self._shape(link, where)
        if along == 'row':
            return [values[(first + r) * width:(first + r + 1) * width].tolist() for r in range(count)]
        return [[float(values[j * dims[1] + first + r]) for j in range(width)] for r in range(count)]

    def _shape(self, link: Mapping[str, Any], where: str) -> Tuple[Any, List[int], int, int, str, int]:
        path = _norm(link[LINK])
        said = f'{where}: its realisations are {path} in {self.name}'
        got = self.datasets.get(path)
        if got is None:
            why = self.why_not(path)
            raise DataLinkError(f'{said}, which could not be read: {why}' if why
                                else f'{said}, which holds no such dataset.')
        values, dims = got
        if not isinstance(values, array):
            raise DataLinkError(f'{said}, which holds text, not numbers.')
        if len(dims) != 2:
            raise DataLinkError(f"{said}, which has {'one dimension' if len(dims) == 1 else f'{len(dims)} dimensions'}: "
                                "a table's realisations are a matrix, a curve per row or per column.")
        along = link.get('realisation')
        if along not in ('row', 'column'):
            raise DataLinkError(f'{said}, and the link says neither "realisation": "row" nor "column": which of its '
                                f'{dims[0]}×{dims[1]} the realisations are.')
        total = dims[0] if along == 'row' else dims[1]
        width = dims[1] if along == 'row' else dims[0]
        start = _count(link, 'start', said) or 0
        count = _count(link, 'count', said)
        if count is None:
            count = total - start
        if start > total or count < 1 or start + count > total:
            raise DataLinkError(f'{said}, which holds {total} realisations, and the link asks for {count} from '
                                f'realisation {start} (from 0).')
        return values, dims, start, count, along, width

    def values(self, link: Mapping[str, Any], where: str) -> List[float]:
        """The list a link names, as floats; raises :class:`DataLinkError` naming ``where`` when it cannot be."""
        path = _norm(link[LINK])
        said = f"{where}: its list is {path} in {self.name}"
        got = self.datasets.get(path)
        if got is None:
            why = self.why_not(path)
            raise DataLinkError(f'{said}, which could not be read: {why}' if why
                                else f'{said}, which holds no such dataset.')
        values, dims = got
        if not isinstance(values, array):
            raise DataLinkError(f'{said}, which holds text, not numbers.')
        row = _count(link, 'row', said)
        if len(dims) == 2:
            if row is None:
                raise DataLinkError(f"{said}, which is {dims[0]}×{dims[1]}, and the link names no row of it.")
            if row >= dims[0]:
                raise DataLinkError(f'{said}, which has {dims[0]} rows, and the link names row {row} (from 0).')
            width = dims[1]
            first = row * width
        else:
            if row is not None and row != 0:
                raise DataLinkError(f'{said}, which has one dimension, and the link names row {row} of it.')
            width = len(values)
            first = 0
        start = _count(link, 'start', said) or 0
        count = _count(link, 'count', said)
        if count is None:
            count = width - start
        if start > width or count < 1 or start + count > width:
            raise DataLinkError(f'{said}, which has {width} values{" a row" if len(dims) == 2 else ""}, and the link '
                                f'asks for {count} from value {start} (from 0).')
        return values[first + start:first + start + count].tolist()


def _count(link: Mapping[str, Any], key: str, said: str) -> Optional[int]:
    v = link.get(key)
    if v is None:
        return None
    if isinstance(v, bool) or not isinstance(v, (int, float)) or not math.isfinite(v) or v < 0 or v != int(v):
        raise DataLinkError(f'{said}, and its {key} is {json.dumps(v)}, which is not a whole number of at least 0.')
    return int(v)


def read_file(path: Path, sha256: Optional[str] = None, name: Optional[str] = None) -> DataFile:
    """Reads a data file, checking its SHA-256 first when one is given."""
    shown = name or path.name
    try:
        data = path.read_bytes()
    except FileNotFoundError:
        raise DataLinkError(f'The model keeps lists of values in {shown}, which is not there: {path}') from None
    except OSError as e:
        raise DataLinkError(f'The model keeps lists of values in {shown}, which could not be read: {e}') from None
    if sha256 is not None:
        got = sha256_of(data)
        if got != sha256:
            raise DataLinkError(f'{shown} is not the data file this model was saved with: its SHA-256 is {got}, '
                                f'and the model names {sha256}.')
    try:
        return DataFile(shown, data)
    except DataLinkError:
        raise
    except Exception as e:  # noqa: BLE001 -- the reader's own words, whatever it raised
        raise DataLinkError(f'{shown} could not be read as HDF5: {e}') from None


class Cache:
    """The data file a model read last, kept while the file is the same (its path, size and time) -- or the one
    the archive the model came from carries (:meth:`carry`), which is the model's data file wherever it goes."""

    def __init__(self) -> None:
        self._key: Optional[Tuple[Any, ...]] = None
        self._file: Optional[DataFile] = None
        self._carried: Optional[Tuple[str, bytes]] = None
        self._carried_file: Optional[DataFile] = None

    def carry(self, name: str, data: bytes) -> None:
        """The data file an archive carries beside the model in it, by its entry's name."""
        self._carried = (name.replace('\\', '/').rsplit('/', 1)[-1], bytes(data))
        self._carried_file = None

    def get(self, path: Path, sha256: Optional[str], name: str) -> DataFile:
        if self._carried is not None and self._carried[0] == name:
            if self._carried_file is None:
                data = self._carried[1]
                if sha256 is not None and sha256_of(data) != sha256:
                    raise DataLinkError(f'{name} is not the data file this model was saved with: its SHA-256 is '
                                        f'{sha256_of(data)}, and the model names {sha256}.')
                self._carried_file = DataFile(name, data)
            return self._carried_file
        try:
            st = path.stat()
            key: Optional[Tuple[Any, ...]] = (str(path.absolute()), st.st_size, st.st_mtime_ns, sha256)
        except OSError:
            key = None
        if key is not None and key == self._key and self._file is not None:
            return self._file
        f = read_file(path, sha256, name)
        self._key, self._file = key, f
        return f


def carried_entry(project: Mapping[str, Any], names: Sequence[str]) -> Optional[str]:
    """The entry of an archive that is the model's data file: the one of the name the model gives it, or the one
    HDF5 file outside ``results/``; None for a model that keeps no lists in one, or an archive without it."""
    if not links(project):
        return None
    try:
        df = data_file(project)
    except DataLinkError:
        return None
    want = df['path'].replace('\\', '/').rsplit('/', 1)[-1] if df else None
    h5 = [n for n in names if not n.startswith('results/') and n.lower().endswith(('.h5', '.hdf5', '.he5'))]
    exact = [n for n in h5 if n == want or n.rsplit('/', 1)[-1] == want]
    return exact[0] if exact else (h5[0] if len(h5) == 1 else None)


def resolve(project: MutableMapping[str, Any], base: Optional[PathLike] = None, *,
            cache: Optional[Cache] = None) -> int:
    """Reads every linked list of ``project`` from its data file, in place, and returns how many there were.

    ``base`` is the folder of the model file, which a relative path is read from. The model's ``data_file`` is
    left as it was. Raises :class:`DataLinkError` for any list that cannot be read, naming it.
    """
    found = links(project)
    if not found:
        return 0
    df = data_file(project)
    if df is None:
        spec, where = found[0]
        what = 'its realisations are' if _is_table_link(spec) else 'its list is'
        raise DataLinkError(f"{where}: {what} kept in a data file ({spec['values'].get(LINK)}), and the model "
                            f"names none ({DATA_FILE}).")
    path = locate(df['path'], base)
    name = df['path'].replace('\\', '/').rsplit('/', 1)[-1]
    f = (cache or Cache()).get(path, df['sha256'], name)
    for spec, where in found:
        spec['values'] = f.rows(spec['values'], where) if _is_table_link(spec) else f.values(spec['values'], where)
    return len(found)


def unresolved(project: Mapping[str, Any]) -> Optional[str]:
    """A sentence saying the model still holds links, for an engine that is handed one; None when it holds none."""
    found = links(project)
    if not found:
        return None
    df = project.get(DATA_FILE)
    named = df.get('path') if isinstance(df, Mapping) else None
    n = len(found)
    shown = named.replace('\\', '/').rsplit('/', 1)[-1] if isinstance(named, str) and named else 'a data file'
    return (f"{n} list{'' if n == 1 else 's'} of values {'is' if n == 1 else 'are'} kept in {shown} ({found[0][1]}, "
            f"first), which {'has' if n == 1 else 'have'} not been read: load the model file with kompartment.load(path), "
            'whose data file is read beside it, or read them into the dictionary with resolve(project, folder) from '
            'kompartment.io.datalinks.')


# --- writing ------------------------------------------------------------------------------------------------


_LARGEST = 1.7976931348623157e308


def _numbers(values: Any) -> bool:
    """Whether a list holds finite numbers and nothing else, so that a data file can hold it as it is."""
    if values is None or isinstance(values, (str, bytes, Mapping)):
        return False
    try:
        n = len(values)
    except TypeError:
        return False
    if n == 0:
        return False
    np = sys.modules.get('numpy')
    if np is not None and isinstance(values, np.ndarray):
        return values.ndim == 1 and values.dtype.kind in 'fiu' and bool(np.isfinite(values).all())
    for v in values:
        t = type(v)
        if t is float:
            if not math.isfinite(v):
                return False
        elif t is int:
            # Past what a double holds, JavaScript reads it as Infinity: a gap, not a number.
            if abs(v) > _LARGEST:
                return False
        elif t is bool or isinstance(v, bool):
            return False
        elif isinstance(v, (int, float)):
            if not math.isfinite(float(v)):
                return False
        elif np is not None and isinstance(v, (np.integer, np.floating)) and not isinstance(v, np.bool_):
            if not np.isfinite(v):
                return False
        else:
            return False
    return True


def _matrix(values: Any) -> Optional[List[Any]]:
    """A table's curves as rows of finite numbers, all as long -- what a data file can hold as one matrix -- or None
    for anything else, which stays where it is."""
    if values is None or isinstance(values, (str, bytes, Mapping)):
        return None
    np = sys.modules.get('numpy')
    if np is not None and isinstance(values, np.ndarray):
        if values.ndim != 2 or values.shape[0] == 0 or values.shape[1] == 0 or values.dtype.kind not in 'fiu':
            return None
        return list(values) if bool(np.isfinite(values).all()) else None
    try:
        rows = list(values)
    except TypeError:
        return None
    if not rows or not all(_numbers(r) for r in rows):
        return None
    width = len(rows[0])
    return rows if all(len(r) == width for r in rows) else None


def _safe(name: str) -> str:
    # A slash is the one character an HDF5 name cannot hold.
    return name.replace('/', '%2F') or '_'


#: The size from which ``write(compress=...)`` compresses a dataset: below it the B-tree that points at its one chunk
#: (some 2.6 KB) would cost more than deflating saves.
COMPRESS_FROM = 16384


def write(project: MutableMapping[str, Any], json_path: PathLike, data_path: PathLike,
          compress: Optional[int] = None) -> bytes:
    """Moves every list of numbers of ``project`` into a new data file, in place: each list's values become a
    link, and ``data_file`` names the file -- relative to the folder of ``json_path`` where it can be -- with its
    SHA-256. Returns the file's bytes, for the caller to write at ``data_path``.

    ``compress`` (a deflate level, 1 to 9) writes each dataset of at least ``COMPRESS_FROM`` bytes as one chunk,
    shuffled and deflated, which every engine reads: samples of doubles come to some 60 % of their size. Without it
    the file is the application's, byte for byte.

    A table's curves read whole per realisation move too, each a matrix of its own with a curve per row,
    ``/<collection>/<block>/realisations/<_ | [index]>``.

    ``project`` holds no links when this is called (:func:`resolve` them first). A list holding anything but
    finite numbers stays where it is, and so do curves that are not all as long. When nothing moves,
    ``data_file`` is taken out and nothing need be written (the bytes are empty).
    """
    from . import hdf5  # pylint: disable=import-outside-toplevel
    if links(project):
        raise DataLinkError('The model still holds links to a data file: resolve them before writing a new one.')
    by_block: Dict[Tuple[str, str], List[Tuple[MutableMapping[str, Any], str]]] = {}
    curves: List[Tuple[str, str, MutableMapping[str, Any], str, List[Any]]] = []
    for collection, block, spec, where, table in _walk(project):
        if table:
            rows = _matrix(spec.get('values'))
            if rows is not None:
                curves.append((collection, block, spec, where, rows))
        elif _numbers(spec.get('values')):
            by_block.setdefault((collection, block), []).append((spec, where))
    if not by_block and not curves:
        project.pop(DATA_FILE, None)
        return b''
    root = hdf5.group({'model': str(project.get('name') or ''),
                       'written_by': 'Kompartment: the lists of values of the model beside it'})
    for (collection, block), found in by_block.items():
        width = max(len(spec['values']) for spec, _ in found)
        flat = array('d', [math.nan]) * (width * len(found))
        for k, (spec, _) in enumerate(found):
            vals = spec['values']
            flat[k * width:k * width + len(vals)] = array('d', (float(v) for v in vals))
        path = [collection, _safe(block)]
        # Whose list each row is, as a dataset beside the values rather than an attribute: an attribute is one
        # message of at most 64 KB, and a table of thousands of points says more than that.
        hdf5.put(root, [*path, 'rows'], hdf5.dataset([where for _, where in found], hdf5.STR))
        hdf5.put(root, [*path, 'values'], hdf5.dataset(flat, hdf5.F64, dims=[len(found), width],
                                                         compress=_level(compress, len(flat))))
        at = '/' + '/'.join([*path, 'values'])
        for k, (spec, _) in enumerate(found):
            link: Dict[str, Any] = {LINK: at, 'row': k}
            if len(spec['values']) != width:
                link['count'] = len(spec['values'])
            spec['values'] = link
    named: Dict[Tuple[str, str], set] = {}
    for collection, block, spec, where, rows in curves:
        # The block's own curves are `_`; an entry's, its index in brackets -- `[I-129]` -- as `where` gives it.
        own = where[len(block):].strip() or '_'
        taken = named.setdefault((collection, block), set())
        label, k = _safe(own), 2
        while label in taken:
            label, k = f'{_safe(own)} ({k})', k + 1
        taken.add(label)
        width = len(rows[0])
        flat = array('d')
        for r in rows:
            flat.extend(float(v) for v in r)
        path = [collection, _safe(block), 'realisations', label]
        hdf5.put(root, path, hdf5.dataset(flat, hdf5.F64, dims=[len(rows), width], compress=_level(compress, len(flat))))
        spec['values'] = {LINK: '/' + '/'.join(path), 'realisation': 'row'}
    data = hdf5.write_hdf5(root)
    project[DATA_FILE] = {'path': relative_to(data_path, json_path), 'sha256': sha256_of(data)}
    return data


def _level(compress: Optional[int], values: int) -> Optional[int]:
    """The deflate level of a dataset of so many doubles: ``compress`` from ``COMPRESS_FROM`` bytes, else none."""
    return compress if compress and values * 8 >= COMPRESS_FROM else None


def relative_to(data_path: PathLike, json_path: PathLike) -> str:
    """How a model at ``json_path`` names the file at ``data_path``: relative to its folder with ``/``, or
    absolute where no relative path reaches it (another drive)."""
    target = Path(data_path).absolute()
    folder = Path(json_path).absolute().parent
    try:
        rel = os.path.relpath(target, folder)
    except ValueError:
        return target.as_posix()
    return Path(rel).as_posix()


def moved(project: MutableMapping[str, Any], base: Optional[PathLike], json_path: PathLike) -> None:
    """``data_file`` named from a model saved at ``json_path`` rather than one in ``base``, in place: the same file,
    by a path from the new folder. An absolute path is left alone."""
    raw = project.get(DATA_FILE)
    if not isinstance(raw, MutableMapping) or not isinstance(raw.get('path'), str):
        return
    if Path(raw['path']).is_absolute() or base is None:
        return
    project[DATA_FILE] = {**raw, 'path': relative_to(locate(raw['path'], base), json_path)}
