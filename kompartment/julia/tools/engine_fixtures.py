"""Reference numbers for the Julia engine's tests, from the Python engine.

For every model given (the bundled examples by default) this builds the model
with the Python package's engine and writes, as JSON with every float as its
hex text (``float.hex``), what the Julia engine must reproduce bit for bit:
the layout (states, algebraic slots, parameters), the parameter vector, the
algebraic slots that never change, the initial state, and the derivative and
every algebraic slot at the start and at a few random states and times.

With no model given it writes, in OUT_DIR/words, what is said as well: in
``refusals.json`` files with something odd in a place of them and the sentence
each is refused with as it is read or as its system is built, and in
``starts.json`` small models that divide by nought and the warnings at their
start. Both are drawn at random by the generators of the Python package's own
tests, which hold the same words to the application's
(KOMPARTMENT_MALFORMED_FUZZ, 400, and KOMPARTMENT_START_FUZZ, 200, of them).

    python3 tools/engine_fixtures.py OUT_DIR [model.json ...]

Run it with the repository's Python package on the path
(``PYTHONPATH=kompartment/python``).
"""

from __future__ import annotations

import copy
import json
import math
import os
import random
import sys
from pathlib import Path

import numpy as np

HERE = Path(__file__).resolve().parent
EXAMPLES = HERE.parent.parent / 'examples'


def hexes(v):
    return [float(x).hex() for x in np.asarray(v, dtype=float).ravel()]


def fixture(path: Path) -> dict:
    import kompartment as kp
    from kompartment.engine import Project, build_system
    model = kp.Model.load(path)
    out = {'name': path.name}
    try:
        project = Project(model.to_dict())
        system = build_system(project)
    except Exception as e:  # noqa: BLE001 - the error is the fixture
        out['error'] = f'{type(e).__name__}: {e}'
        return out
    b = system.builder
    out['nstate'] = system.nstate
    out['nalg'] = system.nalg
    out['nparam'] = system.nparam
    out['states'] = [{'name': s.name, 'kind': s.kind, 'base': s.base, 'width': s.width, 'dims': list(s.dims or [])}
                     for s in b.states]
    out['algebraic'] = [{'name': a.name, 'kind': a.kind, 'base': a.base, 'width': a.width, 'cls': int(a.cls)}
                        for a in b.algebraic]
    out['P'] = hexes(system.P[:max(1, system.nparam)])
    X0 = np.array(system.X, dtype=float)
    out['X_invariant'] = hexes(X0)
    with np.errstate(all='ignore'):
        y0 = system.initial_state()
    out['y0'] = hexes(y0)
    out['grid'] = hexes(project.time_grid())
    rng = np.random.default_rng(12345)
    probes = []
    t0, t1 = system.start_time, system.end_time
    states = [y0]
    for _ in range(4):
        scale = np.where(np.abs(y0) > 0, np.abs(y0), 1.0)
        states.append(y0 + scale * rng.uniform(-0.5, 1.5, size=y0.size))
    times = [t0, t0 + 0.37 * (t1 - t0), t0 + 0.81 * (t1 - t0), t1, t0 + 1e-3 * (t1 - t0)]
    for y, t in zip(states, times):
        with np.errstate(all='ignore'):
            dy = system.dydt(t, y)
            X = np.array(system.evaluate_algebraic(t, y), dtype=float)
        probes.append({'t': float(t).hex(), 'y': hexes(y), 'dydt': hexes(dy), 'X': hexes(X)})
    out['probes'] = probes
    out['derivative_blocks'] = sorted(b.derivative_blocks) if b.derivative_blocks is not None else None
    return out


def refusals() -> list:
    """What is said of each of the files drawn: a sentence, or None where it is run. Left out is one that breaks off
    without a sentence, and one where something else altogether stands for a whole list: the application has no
    sentence for that either."""
    from kompartment.engine import Project, build_system
    from kompartment.engine.builder import BuildError
    from kompartment.engine.project import ValidationError
    from test_engine_parity import WHOLE, spoilt
    rng = random.Random(20261227)
    models = [spoilt(rng) for _ in range(int(os.environ.get('KOMPARTMENT_MALFORMED_FUZZ', '400')))]
    # An unknown half-life is told by the nuclide's name, which may be a number or none.
    models += [{**copy.deepcopy(WHOLE), 'nuclides': ['Cs-137', name]} for name in (7, None, False, ['x'], 'Zz-9')]
    out = []
    for model in models:
        if any(isinstance(v, list) and not isinstance(model.get(k) if model.get(k) is not None else [], list) for k, v in WHOLE.items()):
            continue
        said = None
        try:
            build_system(Project(copy.deepcopy(model)), jacobian=False)
        except (ValidationError, BuildError) as e:
            said = f'{type(e).__name__}: {e}'
        except Exception:  # noqa: BLE001 - no sentence to compare
            continue
        out.append({'model': model, 'said': said})
    return out


def starts() -> list:
    """The warnings at the start of small models with a division by nought in them, wherever it is read."""
    from kompartment.engine import Project, values_at_start
    from test_nonfinite import holed
    rng = random.Random(20261227)
    models = [holed(rng) for _ in range(int(os.environ.get('KOMPARTMENT_START_FUZZ', '200')))]
    return [{'model': m, 'warnings': values_at_start(Project(copy.deepcopy(m))).warnings} for m in models]


def main() -> None:
    out_dir = Path(sys.argv[1])
    out_dir.mkdir(parents=True, exist_ok=True)
    if not sys.argv[2:]:
        sys.path.insert(0, str(HERE.parent.parent / 'python' / 'tests'))
        words = out_dir / 'words'
        words.mkdir(exist_ok=True)
        for name, cases in (('refusals', refusals()), ('starts', starts())):
            (words / f'{name}.json').write_text(json.dumps(cases))
            print(name, len(cases))
    paths = [Path(p) for p in sys.argv[2:]] or sorted(EXAMPLES.glob('*.json'))
    for path in paths:
        data = fixture(path)
        (out_dir / (path.stem + '.json')).write_text(json.dumps(data))
        print(path.name, data.get('error') or f"{data['nstate']} states")


if __name__ == '__main__':
    main()
