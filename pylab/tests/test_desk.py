"""What the desktop's views ask of the engine, run natively (CPython with
numpy and scipy): the Variables view (vareditor.py: blocks of any kind of
variable as text, cells typed, blocks pasted, rows and columns, undo), the
code checker (codecheck.py), text files taken apart (_delimited.py), the
workspace packed and unpacked, text found in files, how a function is
called (desk.py), the debugger's prompt with the page's answers given here
(worker_api.py), publish and its formulas (publishing.py, texmath.py; the
formulas read back by an XML parser).

    python3 test_desk.py          (from any folder)
"""
import asyncio
import base64
import json
import math
import os
import re
import sys
import tempfile
import xml.dom.minidom
import zipfile

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', 'py'))

from plab import runtime as R  # noqa: E402
from plab import worker_api as WA  # noqa: E402
from plab import vareditor as V  # noqa: E402
from plab import codecheck as CC  # noqa: E402
from plab.builtins import _delimited as DL  # noqa: E402
from plab.builtins import publishing as PUB  # noqa: E402
from plab.texmath import mathml  # noqa: E402
from plab.values import Cell, Char  # noqa: E402

R.setup()
R.DEBUGGER = WA.Debugger()
TMP = tempfile.mkdtemp(prefix='pylab-desk-')
R.STATE['cwd'] = TMP


class Checks:
    def __init__(self):
        self.n = 0
        self.failed = []

    def __call__(self, label, ok, detail=''):
        self.n += 1
        if not ok:
            self.failed.append(label)
            print(f'FAIL  {label}  {detail}')
        return ok

    def done(self):
        print(f'\n{self.n - len(self.failed)} of {self.n} checks passed')
        return 1 if self.failed else 0


C = Checks()


def same(label, got, want):
    return C(label, got == want, f'{got!r} (expected {want!r})')


def run(code, keep=False):
    if not keep:
        R.BASE.clear()
    R.take_output()
    asyncio.run(R.execute(code))
    return R.take_output()


def view(name, r0=0, c0=0, nr=200, nc=60, **o):
    return json.loads(WA.var_view(name, r0, c0, nr, nc, json.dumps(o)))


def cells(name, **o):
    v = view(name, **o)
    return v.get('cells', v)


def edit(name, **op):
    r = json.loads(WA.var_edit(name, json.dumps(op)))
    r.pop('ws', None)
    return r


def text(name, r0, r1, c0, c1, **o):
    r = json.loads(WA.var_text(name, json.dumps(dict(r0=r0, r1=r1, c0=c0, c1=c1, **o))))
    return r.get('text', r)


def val(expr):
    """An expression's value as the language writes it."""
    return run(f'disp(mat2str({expr}))', keep=True).strip()


# ---- numbers as people write them ------------------------------------------------------------------
for s, comma, want in [('3.14', False, 3.14), ('3,14', True, 3.14), ('1 234,5', True, 1234.5), ('1.234,5', True, 1234.5), ('1,234.5', False, 1234.5), ('1 234 567', False, 1234567.0),
                       ('-2', False, -2.0), ('\u22122', False, -2.0), ('1e-3', False, 0.001), ('1,5E+03', True, 1500.0), ('12 %', False, 0.12), ('.5', False, 0.5), ('5.', False, 5.0),
                       ('TRUE', False, 1.0), ('-Inf', False, -math.inf)]:
    same(f'a number as written: {s!r}', V.read_number(s, comma), want)
for s in ('abc', '1.2.3', '12a', '--1', '1e', '2026-01-02', '0x10'):
    same(f'no number: {s!r}', V.read_number(s, False), None)
C('nothing, NaN and #N/A are NaN', all(math.isnan(V.read_number(s, False)) for s in ('', ' ', 'NaN', 'nan', '#N/A', 'NA')))
for t, want in [(['1,5', '2'], True), (['1.5', '2'], False), (['1,234'], True), (['1,234', '1.5'], False), (['1,234,567'], False), (['1.234,5'], True), (['1,234.5'], False), (['0,125'], True),
                (['a,b'], False), (['1.234.567'], True), ([], False)]:
    same(f'a decimal comma in {t}', V.decimal_comma(t), want)
for t, want in [('1\t2\n3\t4\n', [['1', '2'], ['3', '4']]), ('"two\nlines"\t"say ""hi"""\r\n', [['two\nlines', 'say "hi"']]), ('1 2 3', [['1', '2', '3']]), ('1;2;3', [['1', '2', '3']]),
                ('1.5, 2.5', [['1.5', '2.5']]), ('1,5 2,5', [['1,5', '2,5']]), ('[1 2; 3, 4]', [['1', '2'], ['3', '4']]), ('a sentence, with words', [['a sentence, with words']]), ('5" pipe\t1', [['5" pipe', '1']]),
                ('a\t\nb\tc', [['a', ''], ['b', 'c']]), ('one\ntwo', [['one'], ['two']])]:
    same(f'a clipboard text apart: {t!r}', V.split_text(t), want)

# ---- blocks of variables ------------------------------------------------------------------------------
run("A = magic(4)/7; i8 = int8([1 -2]); f = single([0.1 1e6/3]); z = [1+2i 3]; b = [true false]; s = 'hello'; S = ['ab'; 'cd']; st = [\"a\" missing]; c = {1, 'x'; [1 2 3], struct('k', 1)}; "
    "B = reshape(1:24, 2, 3, 4); T = table([1.5; 2], {'a'; 'b'}, [\"p\"; missing], categorical({'u'; 'v'}), 'VariableNames', {'n', 'cs', 'str', 'cat'}); d = datetime(2026, 1, [1 2]); "
    "q = struct('a', 1, 'nm', 'bo', 'data', rand(3)); e = []; sp = sparse([1 0; 0 2]); sa = struct('k', {1, 2}); C4 = {1, 2}; g = @sin; big = zeros(1e5, 2); big(end) = 7; x = 0.1 + 0.2;")
same('five digits a cell', cells('A')[0], ['2.2857', '0.28571', '0.42857', '1.8571'])
same('every digit when asked for', cells('x', long=True), [['0.30000000000000004']])
same('integers, singles, complex numbers, logicals', [cells(n)[0] for n in ('i8', 'f', 'z', 'b')], [['1', '-2'], ['0.1', '3.3333e+05'], ['1+2i', '3+0i'], ['1', '0']])
same('a line of text is one cell, lines of text a cell each', (cells('s'), cells('S')), ([['hello']], [['ab'], ['cd']]))
same('a string array, a missing one empty', cells('st'), [['a', '']])
v = view('c')
same('a cell array, and which cells hold more than one value', (v['cells'], v['opens']), ([['[1]', "'x'"], ['[1 2 3]', '1×1 struct']], [[False, False], [True, True]]))
v = view('B', page=[3])
same('a page of an array of three dimensions', (v['cells'], v['pages'], v['page'], v['rows'], v['cols']), ([['13', '15', '17'], ['14', '16', '18']], [4], [3], 2, 3))
same('a page past the last is the last', view('B', page=[9])['page'], [4])
v = view('T')
same('a table: its variables, their classes, text as itself', (v['fields'], v['fieldClasses'], v['cells']), (['n', 'cs', 'str', 'cat'], ['double', 'cell', 'string', 'categorical'], [['1.5', 'a', 'p', 'u'], ['2', 'b', '<missing>', 'v']]))
same('a struct: its fields, those that open and those changed here', [(f['name'], f['open'], f['edit']) for f in view('q')['fields']], [('a', False, True), ('nm', False, True), ('data', True, False)])
same('nothing, a sparse matrix, a struct array', ((view('e')['rows'], view('e')['cols']), cells('sp'), view('sa')['kind']), ((0, 0), [['1', '0'], ['0', '2']], 'structarray'))
same('a function handle is shown, and nothing of it changed', (view('g')['kind'], view('g')['fields'][0]['value']), ('object', '@sin'))
v = view('big', 99990, 1, 64, 24)
same('a block far down a long variable, no more than there is', (v['r0'], len(v['cells']), v['cells'][-1], v['rows']), (99990, 10, ['7'], 100000))
same('an expression is shown and not changed', (cells("A'")[0][1], view("A'")['editable'], view('c{2,1}')['editable']), ('0.71429', False, True))
same('a name there is none of: said', view('nosuch')['error'], "Unrecognized function or variable 'nosuch'.")

# ---- typed in ----------------------------------------------------------------------------------------------
run("A = magic(4); b = true(2, 2); i8 = int8([1 2]); s = 'hello'; st = [\"a\" \"b\"]; c = {1, 'x'}; B = zeros(2, 2, 3); T = table([1; 2], {'a'; 'b'}, [true; false], categorical({'u'; 'v'}), datetime(2026, 1, [1; 2])); q = struct('a', 1, 'nm', 'bo', 'm', [1 2]); x = 5; k = 3; d = datetime(2026, 1, [1 2]);")
for name, op, expr, want in [
        ('A', dict(r=0, c=0, text='3,14'), 'A(1)', '3.14'), ('A', dict(r=0, c=1, text='k^2'), 'A(1,2)', '9'), ('A', dict(r=0, c=2, text='=1/4'), 'A(1,3)', '0.25'), ('A', dict(r=5, c=4, text='1'), 'size(A)', '[6 5]'),
        ('b', dict(r=0, c=0, text='0'), 'class(b)', "'logical'"), ('b', dict(r=0, c=1, text='2'), 'b', '[0 2;1 1]'), ('i8', dict(r=0, c=0, text='300'), 'double(i8)', '[127 2]'),
        ('s', dict(r=0, c=0, text="it's"), 's', "'it''s'"), ('c', dict(r=0, c=1, text='word'), 'c{2}', "'word'"), ('c', dict(r=0, c=1, text='2,5'), 'c{2}', '2.5'), ('c', dict(r=0, c=0, text='[1 2 3]'), 'c{1}', '[1 2 3]'),
        ('c', dict(r=0, c=0, text="'5'"), 'c{1}', "'5'"), ('B', dict(r=1, c=1, text='7', page=[3]), 'find(B)', '12'), ('x', dict(r=0, c=0, text='6'), 'x', '6'), ('x', dict(r=0, c=2, text='1'), 'x', '[6 0 1]'),
        ('q', dict(r=0, c='a', text='4,5'), 'q.a', '4.5'), ('q', dict(r=0, c='nm', text='eva'), 'q.nm', "'eva'"), ('q.m', dict(r=0, c=1, text='9'), 'q.m', '[1 9]'),
        ('T', dict(r=1, c=0, text='7'), 'T.Var1', '[1;7]'), ('T', dict(r=0, c=2, text='0'), 'T.Var3', '[false;false]'), ('T', dict(r=2, c=0, text='5'), 'T.Var1', '[1;7;5]')]:
    r = edit(name, op='set', **op)
    same(f'typed: {name} {op}', (r, val(expr)), ({'ok': True}, want))
edit('st', op='set', r=0, c=1, text='=1+1')
same('a string takes what is typed as it is', cells('st'), [['a', '=1+1']])
edit('T', op='set', r=0, c=1, text='zz'), edit('T', op='set', r=0, c=3, text='w'), edit('T', op='set', r=0, c=4, text='2026-12-24')
same('a table\'s text, category and time', [cells('T')[0][k] for k in (1, 3, 4)], ['zz', 'w', '24-Dec-2026'])
same('its new row: missing where nothing was typed', cells('T')[2], ['5', '', 'false', '<undefined>', 'NaT'])
edit('d', op='set', r=0, c=0, text='2026-05-06')
same('a time in an array of them', cells('d')[0][0], '06-May-2026')
for name, op, part in [('A', dict(r=0, c=0, text='abc'), "'abc'"), ('A', dict(r=0, c=0, text='[1 2]'), 'takes one number'), ('A', dict(r=0, c=0, text='1; clear all'), ''), ("A'", dict(r=0, c=0, text='1'), 'worked out from other variables'),
                       ('q', dict(r=0, c='m', text='1'), 'a view of its own'), ('T', dict(r=0, c=9, text='1'), 'by its name')]:
    r = edit(name, op='set', **op)
    C(f'refused and said: {name} {op["text"]}', 'error' in r and part in r['error'], r)
same('and nothing is left behind of a refusal', sorted(n for n in R.BASE if n.startswith('plabTmp')), [])

# ---- taken back ------------------------------------------------------------------------------------------------
run('U = [1 2; 3 4]; w = 1; s = struct(\'m\', [1 2]);')
edit('U', op='set', r=0, c=0, text='10'), edit('U', op='set', r=2, c=2, text='5')
steps = []
for op in ('undo', 'undo', 'undo', 'redo', 'redo', 'redo'):
    r = edit('U', op=op)
    steps.append((val('U'), 'error' in r))
same('undo and redo, and no further than there is', steps, [('[10 2;3 4]', False), ('[1 2;3 4]', False), ('[1 2;3 4]', True), ('[10 2;3 4]', False), ('[10 2 0;3 4 0;0 0 5]', False), ('[10 2 0;3 4 0;0 0 5]', True)])
edit('w', op='set', r=0, c=0, text='2'), edit('w', op='undo')
same('a scalar too', val('w'), '1')
edit('s.m', op='set', r=0, c=0, text='7'), edit('s.m', op='undo')
same('a field too', val('s.m'), '[1 2]')
edit('U', op='undo')
run('U(1,1) = -1;', keep=True)
same('a program that changed the variable ends what can be taken back', (view('U')['undo'], view('U')['redo'], 'error' in edit('U', op='undo'), val('U(1,1)')), (0, 0, True, '-1'))
edit('U', op='set', r=0, c=0, text='1')
run('V = U;', keep=True)
edit('V', op='set', r=0, c=0, text='99')
same('a copy changed leaves the one it was copied from', (val('U(1)'), val('V(1)')), ('1', '99'))

# ---- pasted, copied ---------------------------------------------------------------------------------------------------
run("P = zeros(2); L = true(2); G = {}; K = strings(1, 2); N = []; I = int32([1 2]); T = table([1; 2], {'a'; 'b'}); s = 'x';")
r = edit('P', op='paste', r=1, c=1, text='1,5\t2,25\r\n3\t4,0\r\n')
same('a block with decimal commas pasted past the edge', (r, val('P')), ({'ok': True, 'size': [2, 2]}, '[0 0 0;0 1.5 2.25;0 3 4]'))
edit('P', op='paste', r=0, c=0, text='7', nr=2, nc=2)
same('one cell over four', val('P(1:2,1:2)'), '[7 7;7 7]')
edit('P', op='paste', r=0, c=0, text='1\t2', nr=3, nc=2)
same('a row down three', val('P(:,1:2)'), '[1 2;1 2;1 2]')
r = edit('P', op='paste', r=0, c=0, text='a\t1\n2\tb')
same('what is no number: NaN, and counted', (r.get('note'), val('P(1:2,1:2)')), ('2 of the 4 cells pasted are no numbers: NaN there.', '[NaN 1;2 NaN]'))
edit('L', op='paste', r=0, c=0, text='0\t1')
same('0 and 1 keep a logical array', val('L'), '[false true;true true]')
edit('L', op='paste', r=0, c=0, text='0\t2')
same('another number makes it one of numbers', val('L'), '[0 2;1 1]')
edit('I', op='paste', r=0, c=0, text='1.6\t')
same('into integers: rounded, nothing is 0', val('double(I)'), '[2 0]')
edit('G', op='paste', r=0, c=0, text='name\t1,5\n"two\nlines"\t')
same('into a cell array: numbers and texts', cells('G'), [["'name'", '[1.5]'], ["'two↵lines'", '[]']])
edit('K', op='paste', r=0, c=1, text='1\tb')
same('into strings: as text', cells('K'), [['', '1', 'b']])
edit('N', op='paste', r=0, c=0, text='1 2 3\n4 5 6')
same('into nothing', val('N'), '[1 2 3;4 5 6]')
r = edit('T', op='paste', r=1, c=0, text='5\tx\ty\n6\tz\tw')
same('into a table: rows put to it, columns past its last left out and said', (cells('T'), 'went past them' in r.get('note', '')), ([['1', 'a'], ['5', 'x'], ['6', 'z']], True))
run("A = [0.1 1e-20; NaN -Inf]; t = [\"a\tb\" \"c\"]; T = table([1.5; 2], [\"p\"; \"q\"], 'VariableNames', {'n', 'w'}); c = {1, 'it''s'}; b = [true false];")
same('copied: every digit, as the language names what is no number', text('A', 0, 2, 0, 2), '0.1\t1e-20\nNaN\t-Inf')
same('read back it is the same', V.numbers(V.split_text(text('A', 0, 1, 0, 2)), False)[0].tolist(), [[0.1, 1e-20]])
same('with decimal commas', text('A', 0, 1, 0, 1, comma=True), '0,1')
same('a tab in a text stands in quotes', text('t', 0, 1, 0, 2), '"a\tb"\tc')
same('a table with its names', text('T', 0, 9, 0, 9, heads=True), 'n\tw\n1.5\tp\n2\tq')
same('as code', (text('A', 0, 2, 0, 2, code=True), text('c', 0, 1, 0, 2, code=True), text('t', 0, 1, 1, 2, code=True), text('b', 0, 1, 0, 2, code=True)), ('[0.1 1e-20; NaN -Inf]', "{1, 'it''s'}", '"c"', '[1 0]'))
C('a selection past what is copied at once is refused', 'error' in json.loads(WA.var_text('zz', json.dumps(dict(r0=0, r1=2000, c0=0, c1=2000)))) if run('zz = zeros(2000);', keep=True) == '' else False)
same('one cell to edit', json.loads(WA.var_cell('A', 0, 0))['text'], '0.1')

# ---- rows, columns, order -------------------------------------------------------------------------------------------------
run("M = magic(4); Z = {3, 'b'; 1, 'a'; 'z', 'c'}; Q = [\"b\"; missing; \"a\"]; W = [3 1 NaN 2]; T = table([3; 1; 2], {'c'; 'a'; 'b'}); B = reshape(1:8, 2, 2, 2); e = []; S = ['ab'; 'cd']; D = [3 1; 1 2; 3 3; NaN 0; 1 9]; sp = sparse([1 0; 0 2]);")
for name, op, expr, want in [
        ('M', dict(op='insrows', at=1, n=2), 'M(:,1)', '[16;0;0;5;9;4]'), ('M', dict(op='delrows', r0=1, r1=3, c0=0, c1=4), 'isequal(M, magic(4))', 'true'), ('M', dict(op='inscols', at=4, n=1), 'size(M)', '[4 5]'),
        ('M', dict(op='delcols', r0=0, r1=1, c0=4, c1=5), 'isequal(M, magic(4))', 'true'), ('M', dict(op='sort', c=1), 'M(:,2)', '[2;7;11;14]'), ('M', dict(op='sort', c=1, desc=True), 'M(:,2)', '[14;11;7;2]'),
        ('M', dict(op='transpose'), 'M(2,:)', '[14 11 7 2]'), ('M', dict(op='empty', r0=0, r1=1, c0=0, c1=9), 'M(1,:)', '[0 0 0 0]'), ('W', dict(op='sort', c=0, desc=True), 'W', '[3 2 1 NaN]'),
        ('B', dict(op='insrows', at=1, n=1, page=[2]), 'squeeze(B(:,1,:))', '[1 5;0 0;2 6]'), ('B', dict(op='delcols', r0=0, r1=1, c0=1, c1=2), 'size(B)', '[3 1 2]'),
        ('D', dict(op='sort', c=0), 'D', '[1 2;1 9;3 1;3 3;NaN 0]'), ('D', dict(op='sort', c=0, desc=True), 'D', '[3 1;3 3;1 2;1 9;NaN 0]'), ('e', dict(op='insrows', at=0, n=2), 'size(e)', '[2 1]'),
        ('sp', dict(op='transpose'), 'issparse(sp)', 'true')]:
    r = edit(name, **op)
    same(f'{name} {op}', (r, val(expr)), ({'ok': True}, want))
edit('Z', op='sort', c=0), edit('Q', op='sort', c=0), edit('T', op='sort', c=1, desc=True)
same('sorted: numbers before texts, what is missing last, a table by a variable', (cells('Z'), cells('Q'), cells('T')), ([['[1]', "'a'"], ['[3]', "'b'"], ["'z'", "'c'"]], [['a'], ['b'], ['']], [['3', 'c'], ['2', 'b'], ['1', 'a']]))
edit('T', op='insrows', at=1, n=1), edit('T', op='empty', r0=0, r1=1, c0=0, c1=2), edit('S', op='insrows', at=1, n=1)
same('a row put into a table and into text; cells of a table emptied', (cells('T'), cells('S')), ([['0', ''], ['NaN', ''], ['2', 'b'], ['1', 'a']], [['ab'], ['  '], ['cd']]))
same('a part as a variable of its own, under a name that is free', (edit('M', op='part', r0=1, r1=3, c0=0, c1=2)['made'], val('M1')), ('M1', '[14 11;15 10]'))
same('of a name with a dot, by its last part', (run("s.deep = 1:3;", keep=True), edit('s.deep', op='part', r0=0, r1=1, c0=1, c1=3)['made'], val('deep1'))[1:], ('deep1', '[2 3]'))
C('what is not done to a struct array is said', all('error' in edit('sa', **op) for op in (dict(op='empty', r0=0, r1=1, c0=0, c1=1), dict(op='sort', c=0))) if run("sa = struct('k', {1, 2});", keep=True) == '' else False)
run('p1 = 1:3; global G5; G5 = [1 2];')
edit('G5', op='set', r=0, c=0, text='8')
same('a global variable is changed where it is', val('G5'), '[8 2]')
for t, kind, expr, want in [('1\t2\n3\t4', 'matrix', '{0}', '[1 2;3 4]'), ('t\tq\n0,5\t1\n1\t2', 'table', "{0}.t", '[0.5;1]'), ('a\tb\nc\td', 'string', 'size({0})', '[2 2]')]:
    r = json.loads(WA.var_new(t))
    same(f'a new variable of a pasted text: {kind}', (r['kind'], val(expr.format(r['made']))), (kind, want))
same('names over a table\'s columns: valid, each its own', V.var_names(['Flow (m3/s)', '', '2nd', 'a', 'a']), ['Flow_m3_s', 'Var2', 'x2nd', 'a', 'a_1'])
stats = json.loads(WA.var_stats('p1', json.dumps(dict(r0=0, r1=1, c0=0, c1=3))))['text'].split()
same('what a selection adds up to', stats, ['3', 'cells', 'sum', '6', 'mean', '2', 'min', '1', 'max', '3'])

# ---- the code checker ------------------------------------------------------------------------------------------------------
def found(t, name='f', ws=()):
    return [(m[0], m[2]) for m in CC.findings(t, name, ws)]


same('nothing in a sound function', found('function r = f(x)\nr = x + 1;\nend\n'), [])
same('a name nothing has, with the one it may be', [(m[3], m[4]) for m in CC.findings('function r = f(x)\nr = lenght(x);\nend\n', 'f')], [("'lenght' is not set here, and no function or file has that name. Did you mean length?", 'length')])
same('its own variable suggested before a function', CC.findings('function r = f(x)\ntotals = x;\nr = totls + 1 + totals;\nend\n', 'f')[0][4], 'totals')
same('names that may be set unseen are not guessed about', found("function r = f(x)\nload data.mat\nr = q + x;\nend\n"), [])
same('nor those a script takes from the workspace', (found('y = q + 1;\n', 's', ['q']), found('y = q + 1;\n', 's')), ([], [(1, 'UNDEF')]))
same('inputs of anonymous functions, loops, catch, syms, globals, nested functions are names', found(
    "function r = f(x)\nglobal gg\ng = @(t, u) t + u + x;\ntry\n    r = g(1, 2) + gg;\ncatch err\n    disp(err.message)\n    r = 0;\nend\nfor k = 1:3\n    r = r + k;\nend\nin1();\n    function in1()\n        r = r + x;\n    end\nend\n"), [])
same('never reached', found("function r = f(x)\nr = 1;\nif x\n    return\n    r = 2;\nend\nerror('no');\nr = 3;\nend\n"), [(5, 'UNRCH'), (8, 'UNRCH')])
same('texts compared by ==, a letter not, nor a string', found("function r = f(x)\nr = x == 'abc';\nr = r | x == 'a';\nr = r | x == \"abc\";\nend\n"), [(2, 'STRCM')])
same('a local function nothing calls; one named in a text is a callback', found("function f\nuicontrol('Callback', 'cb');\nend\nfunction cb\nend\nfunction lost\nend\n"), [(6, 'UNFCN')])
same('a semicolon missing, a value unused, an input unused, an output not set', found('function [r, q] = f(x, y)\nr = x\nz = 2;\nend\n'), [(1, 'STOUT'), (1, 'INUSD'), (2, 'NOPRT'), (3, 'NASGU')])
same('what callbacks are given is not asked to be used, nor the object of a method; any other input is', (
    found('function press(src, event)\ndisp(1);\nend\n', 'press'), found("function go_Callback(hObject, eventdata, handles)\nset(handles.x, 'String', 'a');\nend\n", 'go_Callback'),
    found('classdef A < handle\n  methods\n    function hi(thing, name)\n      disp(name);\n    end\n    function press(app, event)\n      disp(1);\n    end\n    function both(o, unused)\n      disp(o);\n    end\n  end\nend\n', 'A'),
    found('function dy = f(t, y)\ndy = -y;\nend\n')), ([], [], [(9, 'INUSD')], [(1, 'INUSD')]))
same('a semicolon missing after an element or a field: marked at the variable', [m[:3] for m in CC.findings('function r = f(x)\nr.a = 1;\n  r.b = x\n  r.c(2) = 3\nend\n', 'f')], [(3, [3, 3], 'NOPRT'), (4, [3, 3], 'NOPRT')])
same('a mistake is found alone, with its place', CC.findings('a = 1;\nb = (a + 2;\nc = lenght(a);\n', 's')[0][:3], (2, [12, 12], 'SYNTAX'))
C('text half written never stops it', all(isinstance(CC.findings(t, 'f'), list) for t in ('', 'x', "x = '", 'function', 'function r =', 'if', 'classdef', '%{', '[', 'x(', 'a.', '@', 'end', 'for k', 'x = {', '"', "'''", 'function f(', 'classdef A\nproperties\n')))
j = json.loads(WA.lint('a = lenght(1:3);\nb = (', 's'))
same('for the Editor: columns from 0, what kind, no "Parse error" before the message', (j[0]['kind'], j[0]['line'], 'Parse' in j[0]['message']), ('error', 2, False))
ex = os.path.join(HERE, '..', 'py', 'plab', 'examples')
old, R.STATE['cwd'] = R.STATE['cwd'], ex
same('nothing in the examples every new home folder starts with', {n: found(open(os.path.join(ex, n), encoding='utf-8').read(), n[:-2]) for n in sorted(os.listdir(ex)) if n.endswith('.m')}, {n: [] for n in sorted(os.listdir(ex)) if n.endswith('.m')})
R.STATE['cwd'] = old
out = run('y = lenght(1:3);')
C('an unknown name in a command: the nearest one', 'Did you mean' in out and 'length' in out, out)
C('and none where none is near', 'Did you mean' not in run('qzxwv(1)'))

# ---- the labels of xline and yline ----------------------------------------------------------------------------------------
run("xl = xline(3, '--', '\\alpha'); yl = yline(2, ':', 'b_1', 'Interpreter', 'none'); a = xl.Interpreter; b = yl.Interpreter; xl.Interpreter = 'latex'; c = get(xl, 'Interpreter'); close all")
same('the labels of xline and yline have an Interpreter', (val('a'), val('b'), val('c')), ("'tex'", "'none'", "'latex'"))

# ---- text files apart ---------------------------------------------------------------------------------------------------------
def put(name, body, enc='utf-8'):
    with open(os.path.join(TMP, name), 'wb') as f:
        f.write(body.encode(enc))


for body, d, dec, over, rows in [
        ('a,b\n1,2.5\n3,4\n', ',', '.', 0, [['a', 'b'], ['1', '2.5'], ['3', '4']]),
        ('a;b\n1;2,5\n3;1 234,5\n', ';', ',', 0, [['a', 'b'], ['1', '2.5'], ['3', '1234.5']]),
        ('0;1,25\n1;1,5\n', ';', ',', 0, [['0', '1.25'], ['1', '1.5']]),
        ('a\tb\n1\t2,5\n', '\t', ',', 0, [['a', 'b'], ['1', '2.5']]),
        ('1,5  2,5\n3  4,5\n', ' ', ',', 0, [['1.5', '2.5'], ['3', '4.5']]),
        ('Station 5\nmeasured, 2026\n\nt\tq\n0\t1.5\n1\t2\n2\t3\n', '\t', '.', 2, [['t', 'q'], ['0', '1.5'], ['1', '2'], ['2', '3']]),
        ('n,t\n1,"a, b"\n2,"say ""x"""\n', ',', '.', 0, [['n', 't'], ['1', 'a, b'], ['2', 'say "x"']]),
        ('n|m\n1|2\n', '|', '.', 0, [['n', 'm'], ['1', '2']]),
        ('x;y\n1;2.5\n2;3.5\n', ';', '.', 0, [['x', 'y'], ['1', '2.5'], ['2', '3.5']])]:
    put('t.txt', body)
    same(f'a file apart: {body[:28]!r}', DL.read(os.path.join(TMP, 't.txt')), (rows, d, dec, over))
put('w.csv', 'tid;fl\u00f6de\n1;2,5\n', 'cp1252')
same('a file that is not UTF-8', DL.read(os.path.join(TMP, 'w.csv'))[0][0], ['tid', 'flöde'])
put('u.txt', 'a\tb\n1\t2\n', 'utf-16')
same('a spreadsheet\'s Unicode text', DL.read(os.path.join(TMP, 'u.txt'))[0], [['a', 'b'], ['1', '2']])
put('sv.csv', 'tid;q;plats\n0;1,25;A\n1;1 234,5;B\n')
put('num.txt', '0;1,25\n1;1,5\n')
run("A = readmatrix('num.txt'); B = readmatrix('sv.csv'); T = readtable('sv.csv'); q = T.q; N = readtable('num.txt'); n = width(N); h = height(N); c = readcell('num.txt'); D = readmatrix('num.txt', 'DecimalSeparator', '.');")
same('readmatrix, readtable and readcell of semicolons and decimal commas', (val('A'), val('B'), val('q'), val('cell2mat(c)')), ('[0 1.25;1 1.5]', '[0 1.25 NaN;1 1234.5 NaN]', '[1.25;1234.5]', '[0 1.25;1 1.5]'))
same('a first row of numbers is data and no names', (val('[h n]'), cells('N')), ('[2 2]', [['0', '1.25'], ['1', '1.5']]))
same('what is said holds', val('D'), '[0 NaN;1 NaN]')
run("writematrix(magic(3), 'm.xlsx'); writecell({'a', 1}, 'c.xlsx'); A = readmatrix('m.xlsx'); B = readmatrix('m.xlsx', 'Range', 'B2:C3'); B4 = readmatrix('m.xlsx', 'Range', 'C2'); c = readcell('c.xlsx'); w = class(c{1});")
same('a matrix written as a real spreadsheet, and read, whole and a part', (zipfile.is_zipfile(os.path.join(TMP, 'm.xlsx')), val('A'), val('B'), val('B4'), val('w'), val('c{2}')), (True, '[8 1 6;3 5 7;4 9 2]', '[5 7;9 2]', '[7;2]', "'char'", '1'))
r = json.loads(WA.import_preview(os.path.join(TMP, 'sv.csv'), json.dumps({'file': 'sv.csv'})))
same('the import window: how a file is read, and by which command', (r['as'], r['command'], r['found'], r['size'], cells(WA.import_preview.__globals__['IMPORT'])[1]), ('table', "readtable('sv.csv')", {'delimiter': ';', 'decimal': ',', 'skip': 0}, '2×3', ['1', '1234.5', 'B']))
r = json.loads(WA.import_preview(os.path.join(TMP, 'sv.csv'), json.dumps({'file': "it's.csv", 'as': 'matrix', 'delimiter': '\t', 'skip': 1})))
same('a name with a quote stays a text of the command', r['command'], "readmatrix('it''s.csv', 'Delimiter', '\\t', 'NumHeaderLines', 1)")
WA.import_end()
C('the data it showed is let go when it is closed', 'error' in json.loads(WA.var_view(WA.import_preview.__globals__['IMPORT'], 0, 0, 1, 1)))
C('and one with a control character is refused', 'error' in json.loads(WA.import_preview(os.path.join(TMP, 'sv.csv'), json.dumps({'file': 'a\nb.csv'}))))

# ---- the workspace kept, columns, files looked in, forms -------------------------------------------------------------------------
run("A = magic(4); A(1) = NaN; f = @(t) t + A(2); T = table([1; 2]); d = datetime(2026, 1, 1); m = containers.Map(); m('k') = 5; big = zeros(1000); s = struct('a', {1, {2, 'x'}}); h = figure; q = {h}; o = onCleanup(@() 1); st = \"abc\"; sp = sparse([1 0; 0 2]);")
data = WA.session_dump(1_000_000)
R.BASE.clear()
R.BASE['st'] = 1.0
r = json.loads(asyncio.run(WA.session_load(data)))
same('the workspace packed and back: what means nothing elsewhere, and what is too large, left behind and named', (sorted(r['got']), r['left']), (['A', 'T', 'd', 'f', 'm', 's', 'sp'], ['big', 'h', 'o', 'q']))
same('each worth what it was; a name in use kept', (val('f(1)'), val("m('k')"), val('s(2).a{2}'), val('st'), val('full(sp)')), ('6', '5', "'x'", '1', '[1 0;0 2]'))
R.BASE.clear()
same('nothing of an empty workspace', WA.session_dump(1000), None)
run("A = [3 1; NaN -2]; s = 'abc'; e = []; sp = sparse([0 4; 0 0]);")
WA.ws_columns(json.dumps(['min', 'max', 'mean', 'std', 'bytes', 'nosuch']))
rows = {x['name']: x for x in json.loads(json.dumps(WA.workspace()))}
same('the Workspace\'s columns asked for', ([rows['A'][k] for k in ('min', 'max', 'bytes')], round(rows['A']['mean'], 4), round(rows['A']['std'], 4), rows['s'].get('min'), rows['e'].get('min'), rows['sp']['mean']),
     ([-2.0, 3.0, 32], 0.6667, round(float(np.std([3, 1, -2], ddof=1)), 4), None, None, 1.0))
WA.ws_columns('[]')
C('and none worked out else', 'min' not in WA.workspace()[0])
os.makedirs(os.path.join(TMP, 'look', 'sub'), exist_ok=True)
put('look/a.m', 'x = sum(1);\n% Sum\nsummary = 2;\n'), put('look/sub/b.txt', 'the sum\n'), put('look/c.bin', 'sum\0')
hits = lambda **o: [(f['name'], [h[0] for h in f['hits']]) for f in json.loads(WA.find_text(json.dumps(dict(folder=os.path.join(TMP, 'look'), text='sum', **o))))['files']]  # noqa: E731
same('text in files: any case, whole words, letter case, kinds of files, folders', (hits(), hits(word=True), hits(matchCase=True, word=True), hits(names='*.m'), hits(deep=False)),
     ([('a.m', [1, 2, 3]), ('sub/b.txt', [1])], [('a.m', [1, 2]), ('sub/b.txt', [1])], [('a.m', [1]), ('sub/b.txt', [1])], [('a.m', [1, 2, 3])], [('a.m', [1, 2, 3])]))
same('a file open with changes is looked in as it is there', hits(open={os.path.join(TMP, 'look', 'a.m'): 'nothing'}), [('sub/b.txt', [1])])
put('mine.m', 'function [a, b] = mine(x, ...\n    y)\n%MINE  Does it.\nend\n')
r = json.loads(WA.call_forms('mine'))
same('how a program of one\'s own is called', (r['forms'], r['summary'], r['kind']), (['[a, b] = mine(x, y)'], 'Does it.', 'file'))
C('and a built-in function; none of a name there is none of', json.loads(WA.call_forms('linspace'))['forms'][0] == 'y = linspace(a, b)' and json.loads(WA.call_forms('nosuchthing'))['forms'] == [])
r = json.loads(WA.file_head(os.path.join(TMP, 'sv.csv')))
same('a file\'s first lines for Details', (r['rows'], r['head'].split('\n')[0], r['all']), (3, 'tid;q;plats', True))

# ---- the debugger's prompt ----------------------------------------------------------------------------------------------------------
put('walk.m', 'function r = walk(n)\na = n + 1;\nb = a * 2;\nc = leaf(b);\nd = c + 1;\nr = d;\nend\n')
put('leaf.m', 'function y = leaf(x)\nt = x + 100;\ny = t * 2;\nend\n')


def stops(code, *given, at=(('walk.m', 2),)):
    """A command run with these given at K>>, one after another (a text is a command, a dict what a button sends), and
    dbquit all when they are at an end: what the page is told, and what the Command Window shows."""
    told, said, left = [], [], list(given)

    def post(msg):
        m = json.loads(msg)
        if m['type'] == 'out':
            said.append(m['text'])
        elif m['type'] == 'dbg' and m['state'] == 'paused':
            told.append(f"{os.path.basename(m['file'])}:{m['line']}")
        elif m['type'] == 'dbg' and m['state'] == 'frame':
            told.append('in ' + ' '.join(sorted(x['name'] for x in m['ws'])))
        elif m['type'] == 'dbg' and m['state'] == 'evaluated':
            told.append(m['ok'])
        elif m['type'] == 'dbgwait':
            g = left.pop(0) if left else 'dbquit all'
            WA.reply(m['id'], json.dumps(g if isinstance(g, dict) else {'cmd': 'eval', 'text': g}))
    WA._post, R.OUT_HOOK[0] = post, WA._say
    for f, ln in at:
        R.DEBUGGER.set_breakpoints(os.path.join(TMP, f), [ln])
    try:
        r = json.loads(asyncio.run(WA.run(code)))
    finally:
        WA._post, R.OUT_HOOK[0] = None, None
        for f, _ in at:
            R.DEBUGGER.set_breakpoints(os.path.join(TMP, f), [])
    return told, ''.join(said), r['ok']


run('clear all')
same('K>>: dbcont after what stands before it in the line', (stops('v = walk(1);', 'n = 10; dbcont'), val('v')), ((['walk.m:2', True], '', True), '245'))
same('K>>: dbstep, n lines, into a function and out of it', stops('v = walk(1);', 'dbstep 2', 'dbstep in', 'dbstep out', 'dbstep', 'dbcont')[0],
     ['walk.m:2', True, 'walk.m:4', True, 'leaf.m:2', True, 'walk.m:5', True, 'walk.m:6', True])
same('K>>: the buttons the same', stops('v = walk(1);', {'cmd': 'step'}, {'cmd': 'step'}, {'cmd': 'stepin'}, {'cmd': 'stepout'}, {'cmd': 'continue'})[0], ['walk.m:2', 'walk.m:3', 'walk.m:4', 'leaf.m:2', 'walk.m:5'])
told, said, ok = stops('v = walk(1);', 'dbup', 'dbup', 'far = 3;', 'dbdown', 'dbdown', 'dbcont', at=(('leaf.m', 2),))
same('K>>: dbup and dbdown, and where they end', (told, said, 'far' in R.BASE), (['leaf.m:2', True, 'in a b n', True, 'in v', True, True, 'in a b n', True, 'in x', True], '', True))
same('K>>: no further than the base workspace, and the function it stopped in', stops('walk(1);', 'dbdown', 'dbup', 'dbup', 'dbcont')[1], 'This is the function the program has stopped in.\nThis is the base workspace.\n')
both = (('walk.m', 2), ('leaf.m', 3))
told, said, ok = stops('v = walk(1);', 'k = leaf(1)', 'dbcont', 'dbcont', 'dbcont', at=both)
same('K>>: a program run there stops in its turn; then the first is stopped again', (told, said, ok), (['walk.m:2', 'leaf.m:3', True, 'walk.m:2', True, True, 'leaf.m:3', True], 'k =\n\n   202\n\n', True))
told, said, ok = stops('v = walk(1);', 'k = leaf(1)', 'dbquit', 'w = 1', 'dbquit', at=both)
same('K>>: dbquit ends the innermost', (told, said.count('terminated'), 'w =' in said, ok), (['walk.m:2', 'leaf.m:3', True, 'walk.m:2', False, True, True], 2, True, False))
told, said, ok = stops('v = walk(1);', 'k = leaf(1)', 'dbquit all', 'w = 1', at=both)
same('K>>: dbquit all ends every one', (told, 'w =' in said, ok), (['walk.m:2', 'leaf.m:3', True], False, False))
told, said, ok = stops('v = walk(1);', 'dbstep', 'leaf(1);', {'cmd': 'step'}, 'dbcont')
same('K>>: after a step, a program run there is not stepped through', told, ['walk.m:2', True, 'walk.m:3', True, 'walk.m:4', True])
told, said, ok = stops('v = walk(1);', {'cmd': 'eval', 'text': 'q = 5', 'silent': True, 'n': 7}, {'cmd': 'eval', 'text': 'nosuch', 'silent': True}, 'q', 'dbcont')
same('K>>: what the page runs for itself shows its errors alone', (told, said.count('q ='), 'nosuch' in said), (['walk.m:2', True, False, True, True], 1, True))
told, said, ok = stops('keyboard; v = 8;', 'm = 2;', 'dbcont', at=())
same('K>>: keyboard in the Command Window: the base workspace, in no file', (told, val('m + v')), ([':0', True, True], '10'))
for call, part in [('dbcont', 'No program is stopped'), ('dbstep in', 'No program is stopped'), ('dbstep sideways', "'in', 'out' or a number"), ('dbquit most', "nothing or 'all'"), ('dbup', 'No program is stopped')]:
    C(f'{call} says why not', part in run(call), run(call))
R.BASE.clear()

# ---- publish -------------------------------------------------------------------------------------------------------------------------
asked = []


async def page(req):
    asked.append(req['type'])
    return base64.b64encode(b'PNG%d' % req['figure']).decode() if req['type'] == 'render' else True


R.PAGE_HOOK[0] = page
put('rep.m', r'''%% A *title* & more
% Text with $x^2$, |code|, _slant_, <https://kvotab.se a link> and <b>no tag</b>.
%
% * one
%   goes on
% * two
%
%   as it stands
%
%    y = 'code';
%
% $$\frac{a}{b}$$

n = 2;   % kept

%% Two
for k = 1:2
    %% no section
    disp(k)
end
figure(3), plot(1:3); snapnow, title('b')

%% Three
disp(twice(n))

function y = twice(x)
%% nor this
y = 2*x;
end
''')
run("close all force; w = 1; doc = publish('rep');")
with open(os.path.join(TMP, 'html', 'rep.html'), encoding='utf-8') as f:
    h = f.read()
same('publish: titles', re.findall(r'<h[12][^>]*>(.*?)</h[12]>', h), ['A <strong>title</strong> &amp; more', 'Two', 'Three'])
C('publish: the text\'s marks, and no tag of the program\'s', all(x in h for x in ('<code>code</code>', '<em>slant</em>', '<a href="https://kvotab.se" target="_blank" rel="noopener">a link</a>', '&lt;b&gt;no tag&lt;/b&gt;', '<li>one goes on</li><li>two</li>',
                                                                                 '<pre class="text">as it stands</pre>', '<pre class="code">y = <span class="s">\'code\'</span>;</pre>', 'display="block"')) and '<b>' not in h)
same('publish: what each section printed', [re.sub(r'\s+', ' ', x).strip() for x in re.findall(r'<pre class="out">(.*?)</pre>', h, re.S)], ['1 2', '4'])
same('publish: the figure as snapnow took it and as the section left it', (h.count('<figure>'), asked.count('render')), (2, 2))
same('publish: its variables in the workspace, its figure closed', (sorted(R.BASE), run('isempty(findall(0, \'Type\', \'figure\'))', keep=True).split()[-1]), (['doc', 'k', 'n', 'w'], '1'))
C('publish: no script in a page', '<script' not in h.lower())
put('bad.m', "%% One\na = 1;\n%% Two\nb = nosuchthing(a);\n%% Three\nc = 3;\n")
out = run("doc = publish('bad');")
with open(os.path.join(TMP, 'html', 'bad.html'), encoding='utf-8') as f:
    h = f.read()
C('publish: an error is in the page at its line, and what follows is not run', 'Error in bad (line 4)' in h and 'what follows was not run' in h and 'c' not in R.BASE and 'stopped at an error' in out, out)
put('tags.m', "%% One\ndisp('<img src=x onerror=alert(1)>')\nerror('<b>no</b> & more')\n")
run("doc = publish('tags');")
with open(os.path.join(TMP, 'html', 'tags.html'), encoding='utf-8') as f:
    h = f.read()
C('publish: what a program prints, and its error, are text and never tags', '&lt;img src=x onerror=alert(1)&gt;</pre>' in h and '&lt;b&gt;no&lt;/b&gt; &amp; more' in h and '<img' not in h and '<b>' not in h, h[-600:])
put('fn.m', 'function r = fn(x)\n%FN  Doubles.\nr = 2*x\nend\n')
run("doc = publish('fn', 'codeToEvaluate', 'fn(4)'); d2 = publish('rep', 'showCode', false, 'evalCode', false, 'outputDir', 'elsewhere');")
with open(os.path.join(TMP, 'html', 'fn.html'), encoding='utf-8') as f:
    h = f.read()
with open(os.path.join(TMP, 'elsewhere', 'rep.html'), encoding='utf-8') as f:
    h2 = f.read()
C('publish: a function with the call to run; without code and not run, into another folder', 'Doubles.' in h and re.search(r'class="out">r =\s+8\s', h) and 'class="out"' not in h2 and 'kept' not in h2, h[-600:])
for call, part in [("publish('nosuch')", 'is not a program file'), ("publish('rep', 'pdf')", 'saves it as a PDF'), ("publish('rep', 'nosuch', 1)", 'no option')]:
    C(f'publish: {call} says why not', part in run(call))
same('publish: %% inside a block or a function begins no section', [(p.title, p.code) for p in PUB.parts_of('%% A\nx = 1;\nif x\n%% B\ny = 2;\nend\n%% C\nz = 3;\n', 9)], [('A', (1, 6)), ('C', (7, 9))])
R.PAGE_HOOK[0] = None
for t, want in [('x^2', '<msup><mi>x</mi>'), (r'\frac{a}{b}', '<mfrac>'), (r'\sum_{i=1}^{n} x_i', '<munderover><mo>∑</mo>'), (r'\sqrt[3]{x}', '<mroot>'), (r'\begin{pmatrix} 1 & 2 \\ 3 & 4 \end{pmatrix}', '<mtr><mtd><mn>3</mn></mtd>'),
                (r'\left( x \right)^2', '<mo fence="true">(</mo>'), (r'\alpha \leq \Omega', '<mo>≤</mo>'), (r'\text{if } x', '<mtext>if\u00a0</mtext>'), (r'\nosuch{x}', r'<mtext>\nosuch</mtext>'), ('a}b{', '<mi>b</mi>'), ('', '<mrow></mrow>'),
                (r"f''(x)", '′′'), (r'\hat{x}', 'accent="true"'), (r'\int_0^1', '<msubsup><mo>∫</mo>'), ('a < b & c', '&lt;')]:
    m = mathml(t, True)
    try:
        xml.dom.minidom.parseString(m)
        whole = True
    except Exception:  # noqa: BLE001
        whole = False
    C(f'a formula: {t}', whole and want in m, m)
same('beside the text a sum\'s limits stand after it', '<msubsup>' in mathml(r'\sum_{i}^{n}') and '<munderover>' not in mathml(r'\sum_{i}^{n}'), True)

sys.exit(C.done())
