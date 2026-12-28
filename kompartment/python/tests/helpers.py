"""What the tests share: the paths, and the application's own code through Node."""

from __future__ import annotations

import json
import os
import random
import shutil
import subprocess
import sys
import unittest
from pathlib import Path
from typing import Any, Dict, Iterator, List, Tuple
from unittest import mock

HERE = Path(__file__).resolve().parent
PACKAGE = HERE.parent
APP = PACKAGE.parent  # kompartment/, the application
SRC = APP / 'src'
EXAMPLES = APP / 'examples'

if str(PACKAGE) not in sys.path:
    sys.path.insert(0, str(PACKAGE))

# What a split run's auto learns is kept in the user's cache directory; the
# tests neither read it nor add to it (the ones about it say where it goes).
os.environ.setdefault('KOMPARTMENT_SPLIT_MEMORY', '0')

NODE = shutil.which('node')
HAVE_APP = NODE is not None and (SRC / 'domain' / 'project.js').is_file()

needs_app = unittest.skipUnless(HAVE_APP, 'needs node and the Kompartment sources')


def app(task: str, **request: Any) -> Dict[str, Any]:
    """Asks the application's own code (see tests/node/app.mjs)."""
    assert NODE is not None
    proc = subprocess.run([NODE, str(HERE / 'node' / 'app.mjs'), str(SRC)],
                          input=json.dumps({'task': task, **request}), capture_output=True,
                          text=True, timeout=600, encoding='utf-8')
    if proc.returncode:
        raise RuntimeError(proc.stderr)
    return json.loads(proc.stdout)


def example(name: str) -> Dict[str, Any]:
    return json.loads((EXAMPLES / f'{name}.json').read_text('utf-8'))


def any_form() -> Any:
    """While this is entered a model is made whatever its form, as the application's code makes one when it is
    asked here: what becomes of a value that no file may have, and that a program may have put into a model all
    the same."""
    return mock.patch('kompartment.model.check_shape')


def audit_model(solver: str = 'ndf') -> Dict[str, Any]:
    """waste-packages with the mass-balance audit on and every kind of term a
    budget accumulates: a release delivered nowhere audited (the canisters'
    own transfer taken out), a source, a dy/dt term, a move between families
    (the nuclides' flux summed into one tank), decay and ingrowth, and an
    event's move out of the model at an expected rate."""
    m = example('waste-packages')
    m['simulation'].update(mass_balance=True, solver=solver, end_time=1e5)
    m['transfers'] = [t for t in m['transfers'] if t['name'] != 'Release']
    m['compartments'].append({'name': 'Tank', 'index_lists': [], 'initial': '1', 'unit': 'Bq'})
    m['transfers'].append({'name': 'ToTank', 'from': 'Geosphere', 'to': 'Tank', 'rate': '1e-4', 'unit': '1/year',
                           'index_lists': ['Radionuclides'], 'sum_extra_indices': True})
    m.setdefault('inflows', []).append({'name': 'Seep', 'to': 'NearField', 'rate': '1e3', 'unit': 'Bq/year',
                                        'index_lists': ['Radionuclides']})
    for c in m['compartments']:
        if c['name'] == 'Geosphere':
            c['dydt'] = '-1e-5 * Geosphere'
    for e in m['events']:
        if e['name'] == 'Glaciation':
            e.update(timing='poisson', rate='1e-5', start='', until='')
            e.pop('at', None)
    return m


#: Lists that are parts of one another, a grouping, one that stands on its own and the scenarios.
LISTS = [{**more, 'name': name, 'indices': [{'name': i, 'enabled': True} for i in indices.split()]} for name, indices, more in (
    ('Object', 'a b c', {}), ('Wet', 'a b', {'sub_set_of': 'Object'}), ('Shore', 'a', {'sub_set_of': 'Object'}),
    ('Dry', 'c', {'sub_set_of': 'Object'}), ('Site', 'x y', {}), ('Climate', 'warm cold', {'for_scenarios': True}),
    ('Region', 'n s', {'mapping': {'to': 'Object', 'pairs': [{'from': o, 'to': i} for o, i in ('na', 'nb', 'sc')]}}),
)]


def indexed(name: str, *dims: str, **more: Any) -> Dict[str, Any]:
    """A block of a model's file over these lists: a compartment, unless it has a rate or a value."""
    return {'name': name, **({} if 'rate' in more or 'value' in more else {'initial': '1'}), 'index_lists': list(dims), **more}


def by_hand(rng: random.Random) -> Dict[str, Any]:
    """A model drawn at random as somebody may have written it in a text editor, or as an older file holds it: indices
    by their names alone, a list with none, a function that states index lists, the numbers of a distribution as text
    or left blank, categories that read a series at a time's number, and approvals stamped as files have been."""
    from kompartment import Model

    def index(name: str) -> Any:
        return rng.choice([name, name, {'name': name}, {'name': name, 'enabled': rng.random() < 0.7}, {'enabled': True, 'name': name}])

    def number(v: float) -> Any:
        return rng.choice([v, v, v, f'{v}', f' {v} ', '', ' ', None, 'x'])

    def pdf() -> Any:
        kind = rng.choice(['unif', 'norm', 'logn5', 'pg', 'text', 'none'])
        cut = {k: number(rng.randrange(4)) for k in ('trmin', 'trmax', 'pmin', 'pmax') if rng.random() < 0.3}
        return {'unif': {'kind': 'unif', 'params': {'min': number(1), 'max': number(3)}, **cut},
                'norm': {'kind': 'norm', 'params': {'mean': number(0.5), 'sd': number(1e-7)}, **cut},
                'logn5': {'kind': 'logn5', 'params': dict(zip(('p1', 'x1', 'p2', 'x2'), map(number, (5, 1, 95, 10)))), **cut},
                'pg': {'kind': 'pg', 'values': [1, '2', None], **cut},
                'text': rng.choice(['unif(min=1,max=3)', 'pg(values=1;2)', 'about 3', '']), 'none': None}[kind]

    raw: Dict[str, Any] = {
        'name': 'By hand', 'simulation': {'start_time': 0, 'end_time': 100, 'output_points': 5, 'spacing': 'linear', 'categories': [
            {'label': f'c{i}', 'output': 'A', 'stat': rng.choice(['at', 'at', 'max']), 'op': '>', 'value': 1,
             **rng.choice([{'at': rng.randrange(-1, 7)}, {'time': 30}, {'at': 2, 'time': 30}, {'at': 1.5}, {}])}
            for i in range(rng.randrange(4))]},
        'index_lists': [
            {'name': 'Object', 'indices': [index(n) for n in 'abc']},
            {'name': 'Wet', 'sub_set_of': 'Object', 'indices': [index(n) for n in 'ab']},
            {'name': 'Region', 'indices': [index(n) for n in 'ns'],
             'mapping': {'to': 'Object', 'pairs': [{'from': 'n', 'to': 'a'}, {'from': 's', 'to': 'b'}]}},
            {'name': 'Bare', **rng.choice([{}, {'indices': None}, {'indices': []}, {'sub_set_of': 'Object'}])}],
        'compartments': [{'name': 'A', 'initial': '1', 'index_lists': ['Object']}],
        'parameters': [{'name': f'k{i}', 'value': 1, 'index_lists': rng.choice([[], ['Object']]), 'pdf': pdf(),
                        'entries': [{'index': {'Object': 'a'}, 'value': 2, 'pdf': pdf()}]} for i in range(2)],
        'lookups': [{'name': 'T', 'index_lists': [], 'points': [[0, 1, pdf()], [1, 2], {'x': 2, 'y': 3, 'pdf': pdf()}]}],
        'functions': [{'name': f'f{i}', 'parameters': rng.choice([['x'], []]), 'equation': '1',
                       **rng.choice([{}, {'index_lists': []}, {'index_lists': ['Object']}, {'index_lists': None}])} for i in range(3)],
    }
    for b in [*raw['functions'], *raw['parameters']]:
        if rng.random() < 0.7:
            as_was = {**b, **rng.choice([{}, {'index_lists': []}, {'index_lists': ['Wet']}, {'index_lists': ['Object', 'Wet']},
                                         {'index_lists': ['Gone']}, {'equation': '2'}])}
            stamp = rng.choice([Model.review_stamp, Model._shallow_stamp])(as_was)  # pylint: disable=protected-access
            b['qa'] = {'status': 'approved', 'stamp': stamp, 'locked': False, 'history': []}
    return raw


def drawn_over_lists(n: int, seed: int = 20261226) -> Iterator[Tuple[Dict[str, Any], List[tuple]]]:
    """Models drawn at random with every kind of block that has its lists from
    others, whose files say what they like of them, and for each the edits to
    make: ``(what, *arguments)``, by the names of the package's own methods --
    but for ``'sums'``, which has a flux say that it is added up over its lists."""
    rng = random.Random(seed)
    boxes = ['A', 'B', 'C', 'D', 'Rock']
    ends = [*boxes, 'Soil.Begin', 'Soil.End']
    # A flux lives with what it comes from, so it may be found by either name.
    fluxes = ['T1', 'T2', 'T3', 'In', 'Out', 'Soil.T1', 'Soil.Out']

    def lists() -> List[str]:
        return rng.choice([[], ['Object'], ['Wet'], ['Shore'], ['Dry'], ['Site'], ['Climate'], ['Region'], ['Object', 'Site'],
                           ['Site', 'Wet'], ['Object', 'Climate'], ['Wet', 'Climate'], ['Site', 'Climate'], ['Site', 'Shore', 'Climate']])

    def over(key: str) -> Dict[str, Any]:
        """Lists, and entries for them; or for any at all, where there are none."""
        dims = lists()
        entries: List[Dict[str, Any]] = []
        for _ in range(rng.randrange(4)):
            index = {l['name']: rng.choice(l['indices'])['name'] for l in LISTS
                     if l['name'] in (dims or [l['name']]) and rng.random() < 0.7}
            if index and index not in [e['index'] for e in entries]:
                entries.append({'index': index, key: str(rng.randrange(1, 9))})
        return {'index_lists': dims, 'entries': entries}

    for case in range(n):
        chain = lists()
        bare = rng.choice([[], [{'name': 'Bare'}], [{'name': 'Bare', 'indices': None, 'sub_set_of': 'Object'}]])
        raw: Dict[str, Any] = {
            'name': f'Drawn {case}', 'index_lists': [*LISTS, *bare], 'transports': ['Soil'],
            'compartments': [{'name': b, 'initial': '1', **over('initial')} for b in boxes[:4]]
            + [indexed(b, *chain, system='Soil', transport=b.lower()) for b in ('Begin', 'End')],
            'farfields': [{'name': 'Rock', **over('kd_f')}],
            'expressions': [{'name': b, 'system': 'Soil', 'transport': role, 'equation': eq, 'index_lists': dims}
                            for b, role, eq, dims in (('N', 'number', '3', []), ('i', 'counter', '', []), ('Depth', 'operation', '', chain))],
            'parameters': [{'name': 'k', 'value': 1, **over('value')}],
            'functions': [{'name': 'f', 'parameters': ['x'], 'equation': 'x', 'index_lists': lists()}],
            'transfers': [],
            'inflows': [{'name': 'Rain', 'to': rng.choice(boxes), 'rate': '1', **over('rate')}],
            'block_reductions': [{'name': 'Both', 'targets': rng.sample([*boxes, 'k'], 2), 'operation': 'sum', **over('note')}],
            'index_reductions': [{'name': 'Total', 'target': rng.choice(boxes), 'operation': 'sum', **over('note')}],
        }
        for flux in fluxes[:5]:
            a, b = rng.sample(boxes[:4], 2)
            a, b = {'In': (a, 'Soil.Begin'), 'Out': ('Soil.End', b)}.get(flux, (a, b))
            raw['transfers'].append({'name': flux, 'from': a, 'to': b, 'rate': '1', **over('rate'),
                                     **({'sum_extra_indices': True} if rng.random() < 0.4 else {})})
        edits = [('add_block_reduction', 'Sum', rng.sample([*boxes, 'k'], 2)), ('add_index_reduction', 'Mean', rng.choice(boxes)),
                 ('add_transfer', *rng.sample(boxes, 2), 'Late')]
        for _ in range(14):
            edits.append(rng.choice([
                lambda: ('set_dimensions', rng.choice([*boxes, *boxes, *ends, *fluxes, *fluxes, 'Rain', 'Both', 'k', 'Soil.N', 'Soil.i', 'Soil.Depth']), lists()),
                lambda: ('set_dimensions', rng.choice([*boxes, *ends]), lists()),
                lambda: ('set_connection_end', rng.choice(fluxes), rng.choice(['from', 'to']), rng.choice([*ends, None])),
                lambda: ('set_connection_end', 'Rain', 'to', rng.choice(ends)),
                lambda: ('set_reduction_target', rng.choice(['Total', 'Mean']), rng.choice([*ends, 'k'])),
                lambda: ('sums', rng.choice(fluxes[1:3])),
                lambda: ('set_list_role', rng.choice(['Wet', 'Wet', 'Shore', 'Dry', 'Site', 'Object', 'Region', *(l['name'] for l in bare)]),
                         *rng.choice([('plain',), ('sub_set', 'Object'), ('sub_set', 'Site'), ('mapping', 'Object'), ('sub_set', 'Wet')])),
                lambda: ('set_scenario_list', rng.choice(['Climate', 'Object', 'Wet', 'Shore', 'Site']), rng.random() < 0.7),
                lambda: (rng.choice(['add_index', 'add_index', 'remove_index']),
                         rng.choice(['Object', 'Wet', 'Shore', 'Dry', 'Site', 'Region', *(l['name'] for l in bare)]), rng.choice('abcxyzns')),
            ])())
        yield raw, edits


#: A few names and a few sub-systems, so that the names of a model drawn from them meet.
FEW_NAMES = ['a', 'b', 'K', 'q', 'x', 'p']
FEW_SYSTEMS = ['A', 'B', 'A.B', 'A.C', 'B.A']
#: What each kind of block writes in equations, as far as the models drawn here go.
WRITTEN = {
    'compartments': ('initial', 'dydt'), 'expressions': ('equation',), 'functions': ('equation',), 'transfers': ('rate',),
    'inflows': ('rate',), 'min_maxes': ('target',), 'running_means': ('target',), 'snapshots': ('target', 'initial'),
    'delays': ('target', 'delay'), 'triggers': ('first', 'second'), 'farfields': ('tw', 'aperture', 'kd_m'),
    'waste_packages': ('inventory', 'fail_at', 'fail_rate'), 'events': ('at', 'rate', 'from', 'until', 'trigger'),
}
#: And where it names one trigger, rather than writing an equation.
NAMED = {'min_maxes': ('reset_trigger', 'start_trigger', 'stop_trigger'),
         'running_means': ('reset_trigger', 'start_trigger', 'stop_trigger'), 'snapshots': ('trigger',)}


def path_of(block: Dict[str, Any]) -> str:
    return f"{block['system']}.{block['name']}" if block.get('system') else block['name']


def named_alike(rng: random.Random) -> Dict[str, Any]:
    """A model of small sub-systems with few names between them, whose blocks
    read one another by their bare names and by their paths, in every place a
    name is written: equations, targets, ends, actions, and outside the blocks."""
    systems = [s for s in FEW_SYSTEMS if rng.random() < 0.8]
    raw: Dict[str, Any] = {'name': 'Named alike', 'systems': systems, 'layout': {},
                           'index_lists': [{'name': 'L', 'indices': [{'name': 'i', 'enabled': True}, {'name': 'j', 'enabled': True}]}]}
    systems += [s for s in dict.fromkeys(s.split('.')[0] for s in systems) if s not in systems]
    taken = set(systems)

    def make(kind: str, more: Dict[str, Any]) -> None:
        for _ in range(20):
            at = '' if rng.random() < 0.35 else rng.choice(['', '', *systems])
            b = {'name': rng.choice(FEW_NAMES), **({'system': at} if at else {}), **more}
            if path_of(b) not in taken:
                taken.add(path_of(b))
                raw.setdefault(kind, []).append(b)
                return

    for i in range(4):
        make('parameters', {'value': i})
        make('compartments', {})
        make('expressions', {})
    for kind, often, more in (
            ('functions', 0.5, {'parameters': [rng.choice(FEW_NAMES), 'u']}), ('lookups', 0.4, {'points': [[0, 1], [1, 2]]}),
            ('index_reductions', 0.5, {'operation': 'sum'}), ('block_reductions', 0.5, {'operation': 'sum'}), ('snapshots', 0.4, {}),
            ('min_maxes', 0.3, {}), ('running_means', 0.3, {}), ('delays', 0.3, {}), ('triggers', 0.4, {}), ('farfields', 0.3, {}),
            ('waste_packages', 0.3, {}), ('events', 0.6, {}), ('transfers', 1, {}), ('transfers', 1, {}), ('transfers', 1, {}),
            ('inflows', 0.5, {})):
        if rng.random() < often:
            make(kind, more)
    kinds = [k for k in raw if k in WRITTEN or k in ('parameters', 'lookups', 'index_reductions', 'block_reductions')]
    every = [b for k in kinds for b in raw[k]]
    there = {path_of(b): b for b in every}
    boxes = [path_of(b) for b in raw['compartments']]

    def written(b: Dict[str, Any], at: str, own: Any = ()) -> str:
        """A name that means the block where it is written, or a number where none does."""
        nearest = there.get(f"{at}.{b['name']}") if at else None
        if b['name'] not in own and (nearest or there.get(b['name'])) is b and not (b.get('system') and rng.random() < 0.15):
            return b['name']
        return path_of(b) if b.get('system') else '1'

    def equation(at: str, own: Any = ()) -> str:
        parts = [written(rng.choice(every), at, own) for _ in range(rng.randrange(1, 4))]
        parts += [own[0]] if own and rng.random() < 0.7 else []
        # By their paths, those a function's own parameter has the name of.
        parts += [path_of(b) for b in every if b['name'] in own and b.get('system') and rng.random() < 0.5]
        parts += [f'{parts[0]}[{rng.choice(boxes)}]'] if parts[0] != '1' and rng.random() < 0.1 else []
        parts += ['nowhere'] if rng.random() < 0.1 else []
        return rng.choice([' + ', ' * ']).join(parts)

    for kind in kinds:
        for b in raw[kind]:
            at = b.get('system', '')
            for key in WRITTEN.get(kind, ()):
                if rng.random() < 0.85:
                    b[key] = equation(at, b.get('parameters', ()))
            for key in NAMED.get(kind, ()):
                if rng.random() < 0.85:
                    b[key] = written(rng.choice(every), at)
            if kind == 'expressions' and rng.random() < 0.2:
                b.update(index_lists=['L'], entries=[{'index': {'L': 'i'}, 'equation': equation(at)}])
            elif kind == 'parameters' and rng.random() < 0.2:
                b.update(index_lists=['Compartments'], entries=[{'index': {'Compartments': rng.choice(boxes)}, 'value': 7}])
            elif kind == 'transfers':
                b.update({'from': rng.choice(boxes), 'to': rng.choice([*boxes, None])})
                if rng.random() < 0.3:
                    b['availability'] = {'scheme': 'solubility', 'limit': equation(at)}
            elif kind == 'inflows':
                b['to'] = rng.choice(boxes)
            elif kind == 'index_reductions':
                b['target'] = written(rng.choice(every), at)
            elif kind == 'block_reductions':
                b['targets'] = [written(rng.choice(every), at) for _ in range(2)]
            elif kind == 'events':
                b['actions'] = [{'kind': 'move', 'from': rng.choice(boxes), 'to': rng.choice([*boxes, None]), 'fraction': equation(at)}]
                b['actions'] += [{'kind': 'fail', 'block': path_of(w), 'fraction': '1'} for w in raw.get('waste_packages', [])]
            if rng.random() < 0.3:
                raw['layout'][path_of(b)] = {'x': rng.randrange(9), 'y': 1}
            if rng.random() < 0.2:
                b['group'] = 'g'
    for t in raw.get('transfers', []):
        raw['layout'][f'edge:{path_of(t)}'] = {'x': 1}
        raw['layout'][f"edge:{path_of(t)}@{rng.choice(['', *systems])}"] = {'x': 2}
    raw['layout'].update({s: {'x': 3, **({'group': 'g'} if rng.random() < 0.3 else {})} for s in systems if rng.random() < 0.7})
    raw['shapes'] = [{'id': f's{k}', 'kind': 'rect', 'x': 1, 'y': 1, 'w': 9, 'h': 9, **({'system': s} if s else {})}
                     for k, s in enumerate(['', *systems]) if rng.random() < 0.5]
    some = [path_of(b) for b in every if rng.random() < 0.5]
    inputs = [path_of(b) for b in raw['parameters']]
    raw['simulation'] = {'start_time': 0, 'end_time': 1, 'endpoints': some, 'varied': inputs[:2], 'partial': inputs[1:],
                         'sweep': {'axes': [{'of': f'every {inputs[0]}'}, {'of': f'{inputs[-1]} [i]'}, {'of': some[0] if some else 'K'}]},
                         'correlations': [{'a': inputs[0], 'b': inputs[-1], 'value': 0.5}]}
    raw['derived'] = [{'name': f'Peak of {some[0]}', 'kind': 'max', 'of': some[0]}] if some else []
    return raw


def an_edit_of_names(rng: random.Random, m: Any) -> tuple:
    """An edit that gives something in the model a name or another place, drawn
    for the model as it stands: ``(what, *arguments)``, by the package's names."""
    names = [b.qualified_name for b in m.blocks()]
    systems = m.systems

    def where() -> str:
        return rng.choice(['', *systems])

    def system() -> str:
        return rng.choice(systems or ['A'])
    fluxes = [t.qualified_name for t in m.transfers] or names
    boxes = [c.qualified_name for c in m.compartments]
    return rng.choice([
        lambda: ('rename_block', rng.choice(names), rng.choice(FEW_NAMES)),
        lambda: ('rename_block', rng.choice(names), rng.choice([*FEW_NAMES, 'new'])),
        lambda: ('move_block', rng.choice(names), where()),
        lambda: ('move_blocks', rng.sample(names, rng.randrange(1, 1 + min(8, len(names)))), where()),
        lambda: ('move_blocks', rng.sample(names, rng.randrange(1, 1 + min(8, len(names)))), where()),
        lambda: ('rename_system', system(), rng.choice(['A', 'B', 'C', 'K', 'a'])),
        lambda: ('move_system', system(), where()),
        lambda: ('delete_system', system()),
        lambda: ('add_system', rng.choice([*FEW_NAMES, 'C']), where()),
        lambda: ('unique_name', rng.choice(FEW_NAMES), where()),
        lambda: (rng.choice(['meant_by', 'reference_to']), rng.choice([*FEW_NAMES, *names]), where()),
        lambda: ('read_from', names, where()),
        lambda: ('add_parameter', rng.choice(FEW_NAMES), where()),
        lambda: ('add_parameter', rng.choice(FEW_NAMES), where()),
        lambda: ('set_connection_end', rng.choice(fluxes), rng.choice(['from', 'to']), rng.choice(boxes)),
        lambda: ('add_transfer', rng.choice(boxes), rng.choice(boxes)),
        lambda: ('delete_block', rng.choice(names)),
    ])()


def differences(a: Any, b: Any, path: str = '', out: List[str] = None) -> List[str]:
    """Where two JSON values differ, key order included, as readable lines."""
    out = [] if out is None else out
    if isinstance(a, bool) or isinstance(b, bool):
        if a is not b and a != b:
            out.append(f'{path}: {a!r} != {b!r}')
        return out
    if isinstance(a, (int, float)) and isinstance(b, (int, float)):
        if a != b:
            out.append(f'{path}: {a!r} != {b!r}')
        return out
    if type(a) is not type(b):
        out.append(f'{path}: {type(a).__name__} {a!r:.80} != {type(b).__name__} {b!r:.80}')
        return out
    if isinstance(a, dict):
        for k in list(a) + [k for k in b if k not in a]:
            if k not in a:
                out.append(f'{path}/{k}: missing here, {b[k]!r:.80} there')
            elif k not in b:
                out.append(f'{path}/{k}: {a[k]!r:.80} here, missing there')
            else:
                differences(a[k], b[k], f'{path}/{k}', out)
        if set(a) == set(b) and list(a) != list(b):
            out.append(f'{path}: key order {list(a)} != {list(b)}')
    elif isinstance(a, list):
        if len(a) != len(b):
            out.append(f'{path}: {len(a)} items != {len(b)}')
        for i, (x, y) in enumerate(zip(a, b)):
            differences(x, y, f'{path}[{i}]', out)
    elif a != b:
        out.append(f'{path}: {a!r:.80} != {b!r:.80}')
    return out
