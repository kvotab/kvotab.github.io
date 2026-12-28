"""Writes src/model/icrp107_data.cpp and src/model/modelshape_data.cpp from the
Julia package's data/icrp107.json and data/modelshape.json.

    python3 tools/embed_data.py

The engine is one program with nothing to read beside it, so what the others
read from a file is compiled in: the table of nuclides (ICRP Publication 107 as
Kompartment carries it: half-lives in years and each nuclide's progeny with
their branching), the numbers written with the digits that read back as the same
doubles, and the form of a model file, as the JSON it is. Run this again when
one of the application's tables changes.
"""

import json
from pathlib import Path

HERE = Path(__file__).resolve().parent
DATA = HERE.parent.parent / 'julia' / 'data'
SOURCE = DATA / 'icrp107.json'
TARGET = HERE.parent / 'src' / 'model' / 'icrp107_data.cpp'
SHAPE_TARGET = HERE.parent / 'src' / 'model' / 'modelshape_data.cpp'

data = json.loads(SOURCE.read_text('utf-8'))
rows = data['nuclides']
lines = [
    '// Written by tools/embed_data.py from kompartment/julia/data/icrp107.json: do not edit.',
    '//',
    '// ' + data['source'],
    '',
    '#include "model/decay.hpp"',
    '',
    'namespace kompartment::icrp107_data {',
    '',
    'const Progeny PROGENY[] = {',
]
starts = []
count = 0
for name, half, progeny in rows:
    starts.append(count)
    for daughter, branching in progeny:
        lines.append(f'    {{"{daughter}", {float(branching)!r}}},')
        count += 1
lines += ['    {"", 0.0},', '};', '', 'const Row ROWS[] = {']
for (name, half, progeny), start in zip(rows, starts):
    h = '-1.0' if half is None else repr(float(half))
    lines.append(f'    {{"{name}", {h}, {start}, {len(progeny)}}},')
lines += ['};', '', f'const int ROW_COUNT = {len(rows)};', '', '}  // namespace kompartment::icrp107_data', '']
TARGET.write_text('\n'.join(lines), 'utf-8')
print(f'{TARGET}: {len(rows)} nuclides, {count} progeny')

# A literal for each line: Microsoft's compiler takes no more than 16,380 bytes in one, and
# 65,535 in all of those that stand together.
shape = (DATA / 'modelshape.json').read_text('utf-8').splitlines(keepends=True)
assert max(len(line.encode()) for line in shape) < 16_000 and sum(len(line.encode()) for line in shape) < 65_000
assert not any(')json"' in line for line in shape)
SHAPE_TARGET.write_text(
    '// Written by tools/embed_data.py from kompartment/julia/data/modelshape.json: do not edit.\n\n'
    '#include "model/modelshape.hpp"\n\n'
    'namespace kompartment::modelshape_data {\n\n'
    'const char* const TABLE =\n'
    + '\n'.join(f'    R"json({line})json"' for line in shape)
    + ';\n\n}  // namespace kompartment::modelshape_data\n', 'utf-8')
print(f'{SHAPE_TARGET}: {len(shape)} lines')
