"""Errors, run natively (CPython with numpy and scipy): what the Command
Window writes of them, and what Explain says.

- told: a message alone at the prompt, the lines of the program it came
  through, calls that repeat written once, no Python in it;
- handles: a function handle that names what has no value yet;
- memory: an array that no page has room for;
- explained: for each of the texts of errorhelp.WORDS a program that brings
  that very error about, so that no text waits for a message that is never
  given; the variables of the line; what is said of just this error;
- kept: the records hold texts, not the variables.

    python3 test_errors.py          (from any folder)
"""
import asyncio
import gc
import os
import re
import sys
import tempfile
import warnings
import weakref

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', 'py'))

from plab import runtime as R  # noqa: E402
from plab import errorhelp as EH  # noqa: E402
from plab import worker_api as API  # noqa: E402
from plab.builtins import _util  # noqa: E402
from plab.values import py_str  # noqa: E402


R.setup()
warnings.filterwarnings('ignore')
TMP = tempfile.mkdtemp(prefix='plab-errors-')
OUT, EVENTS = [], []
N = [0]
FAILED = []


def C(label, ok, detail=''):
    N[0] += 1
    if not ok:
        FAILED.append(label)
        print(f'FAIL  {label}  {detail}'[:900])


def eq(label, got, want):
    C(label, got == want, f'{got!r} (expected {want!r})')


def plain(text):
    return re.sub('\x01[^\x02]*\x02', '', text).replace('\x03', '')


def run(code, files=()):
    """What a command writes with a page there, and the record of its error (or None)."""
    for name, text in files:
        with open(os.path.join(TMP, name), 'w', encoding='utf-8') as f:
            f.write(text)
    R.bump_epoch()
    R.BASE.clear()
    R.GLOBALS.clear()
    R.STATE['cwd'] = TMP
    OUT.clear()
    EVENTS.clear()
    EH.KEPT.clear()
    R.OUT_HOOK[0] = lambda text, kind: OUT.append((kind, text))
    R.EVENT_HOOK[0] = EVENTS.append
    try:
        asyncio.run(R.execute(code))
        R.flush()
    finally:
        R.OUT_HOOK[0] = R.EVENT_HOOK[0] = None
    return ''.join(t for k, t in OUT if k == 'err'), (EH.KEPT[-1] if EH.KEPT else None)


# ---- told -------------------------------------------------------------------------------------------

eq('told: the message of error at the prompt stands alone', run("error('My message')")[0], 'My message\n')
eq('told: with an identifier too', run("error('a:b', 'With %d', 3)")[0], 'With 3\n')
C('told: and needs no explanation', not any(k == 'explain' for k, _ in OUT), str(OUT))
text, rec = run('thrower(3)', [('thrower.m', "function thrower(x)\nif x > 1\n  error('My:id', '%d is too large.', x);\nend\nend\n")])
eq('told: from a program, with its name', plain(text), 'Error using thrower\n3 is too large.\n')
eq('told: ... explained by where it is', EH.explain(rec['n'])['what'], 'The program stopped itself here (thrower, line 3) with `error`: the text is its own.')
text, _ = run('outer(1)', [('outer.m', "function outer(x)\ninner(x)\nend\nfunction inner(x)\ny = x + [1 2; 3 4] * [1 2 3];\nend\n")])
eq('told: the lines it came through, the innermost first', plain(text).split('\n')[1:],
   ['', 'Error in outer>inner (line 5)', 'y = x + [1 2; 3 4] * [1 2 3];', 'Error in outer (line 2)', 'inner(x)', ''])
eq('told: ... each a link to its line', re.findall('\x01([^\x02]*)\x02', text), [f'{TMP}/outer.m:5', f'{TMP}/outer.m:2'])
wrong = ('wrong.m', 'x = 1;\ny = (2 +;\nz = 3;\n')
text, rec = run('wrong', [wrong])
eq('told: a program file whose text is wrong: which it is, and where in it', plain(text).split('\n')[:3], ['Error: File: wrong.m, line 2, column 10', ' y = (2 +;', '          ↑'])
eq('told: ... a link to that line', re.findall('\x01([^\x02]*)\x02', text), [f'{TMP}/wrong.m:2'])
eq('told: ... for the Editor too', [(e['path'], e['line']) for e in EVENTS if e['type'] == 'fault'], [(f'{TMP}/wrong.m', 2)])
eq('told: ... and in what is explained', (rec['path'], rec['line'], rec['source']), (f'{TMP}/wrong.m', 2, 'y = (2 +;'))
text, rec = run('user(1)', [wrong, ('user.m', 'function user(n)\nwrong\nend\n')])
eq('told: ... when another file calls it: the wrong file first, then the line that called', re.findall('\x01([^\x02]*)\x02', text), [f'{TMP}/wrong.m:2', f'{TMP}/user.m:2'])
eq('told: ... the Editor marks the wrong file', [(e['path'], e['line']) for e in EVENTS if e['type'] == 'fault'], [(f'{TMP}/wrong.m', 2)])
text, _ = run("try, wrong, catch e, disp(e.message), end", [wrong])
C('told: ... caught, its message is what is wrong alone', any(k == 'out' and t.startswith('Invalid expression.') for k, t in OUT), str(OUT))
text, rec = run('rec(1)', [('rec.m', 'function y = rec(n)\ny = 1 + rec(n + 1);\nend\n')])
lines = plain(text).split('\n')
C('told: a function that calls itself without end: its line once, and how many times', len(lines) < 9 and re.fullmatch(r'\(this \d{3} times\)', lines[-2]), text)
C('told: ... the message says it in words', lines[0].startswith('Maximum recursion limit reached: a function called itself'), lines[0])
text, _ = run('ping(1)', [('ping.m', 'function ping(n)\npong(n + 1);\nend\n'), ('pong.m', 'function pong(n)\nif n > 0\n  ping(n);\nend\nend\n')])
C('told: two that call each other: the two once', re.search(r'\(these 2 in turn, \d+ times\)', text) and text.count('Error in') <= 5, plain(text))
eq('told: rounds of a list', R.rounds(list('abcabcabcx')), [(['a', 'b', 'c'], 3), (['x'], 1)])
eq('told: ... twice is no round', R.rounds(list('aab')), [(['a'], 1), (['a'], 1), (['b'], 1)])
eq('told: ... nothing is lost', [f for one, n in R.rounds(list('xyyyyzabababq')) for f in one * n], list('xyyyyzabababq'))


# a fault of PyLAB's own: made here by a function that breaks
broken = {}
exec(compile("def sinh(*args):\n    return {}['no such key']\n", os.path.join('x', 'builtins', 'broken.py'), 'exec'), broken)
whole = R.B.sinh
R.B.sinh = broken['sinh']
text, rec = run('q = 4; sinh(q)')
eq('told: a fault of its own is called so, with the function it was in', plain(text), "Internal error in sinh: KeyError: 'no such key'\n")
C('told: ... without the lines of Python', 'Traceback' not in text and 'File "' not in ''.join(t for _, t in OUT), str(OUT))
x = EH.explain(rec['n'])
C('told: ... which are kept for a report', 'Traceback' in x['internal'] and 'no such key' in x['internal'], x['internal'][:200])
C('told: ... and it is said that the program is not to blame', x['what'].startswith('This is a fault in PyLAB, not in your program'), x['what'])
run("try, sinh(1); catch e, m = e.message; end")
eq('told: ... and caught by try it is the same text', py_str(R.BASE['m']), "Internal error in sinh: KeyError: 'no such key'")
R.B.sinh = whole

# ---- handles that name what is not there yet -----------------------------------------------------------

eq('handles: one that names itself can be made', run('g = @(n) g(n - 1);')[0], '')
C('handles: ... called, its name is not known', run('g = @(n) g(n - 1); g(3)')[0].startswith("Unrecognized function or variable 'g'."), OUT)
run('sum = @(x) sum(x)/2; y = sum([1 2 3]);')
eq('handles: one with the name of a function that it calls', float(np.asarray(R.BASE['y']).ravel()[0]), 3.0)
run('y = loc(4);', [('loc.m', 'function y = loc(x)\nhalf = @(v) half(v) + 1;\ny = half(x);\nend\nfunction y = half(v)\ny = v / 2;\nend\n')])
eq('handles: ... and of a function of its file', float(np.asarray(R.BASE['y']).ravel()[0]), 3.0)
C('handles: a variable given a value after it was made is not known to it', run('f = @() late + 1; late = 2; f()')[0].startswith("Unrecognized function or variable 'late'."), OUT)
run('a = 2; f = @(x) a*x; a = 5; y = f(3);')
eq('handles: one given before is, as it was then', float(np.asarray(R.BASE['y']).ravel()[0]), 6.0)
run('y = opt(1);', [('opt.m', 'function y = opt(x, k)\nf = @() x + k;\ny = nargin;\nend\n')])
eq('handles: an input that was not given does not stop one from being made', float(np.asarray(R.BASE['y']).ravel()[0]), 1.0)

# ---- memory ----------------------------------------------------------------------------------------------

was = _util.ROOM[0]
_util.ROOM[0] = 2 ** 31
for code, want in (('zeros(40000)', 'Requested 40000x40000 array (11.9 GB) exceeds the 2.0 GB that one array can have here.'),
                   ("ones(70000, 'uint8')", 'Requested 70000x70000 array (4.6 GB) exceeds the 2.0 GB that one array can have here.'),
                   ('rand(1e4, 1e4, 10)', 'Requested 10000x10000x10 array (7.5 GB) exceeds the 2.0 GB that one array can have here.')):
    text, rec = run(code)
    eq(f'memory: {code}', text, want + '\n')
    C('memory: ... explained', EH.explain(rec['n'])['what'].startswith('There is no room for an array of that size.'), rec)
eq('memory: one that has room is made', run("x = zeros(5000, 5000, 'uint8');")[0], '')
_util.ROOM[0] = was
for e, want in ((MemoryError('Unable to allocate 763. MiB for an array with shape (10000, 10000) and data type float64'), 'Out of memory: there is no room for an array of 10000x10000 (763 MB).'),
                (MemoryError('Unable to allocate 7.45 GiB for an array with shape (1000000000,) and data type float64'), 'Out of memory: there is no room for an array of 1000000000x1 (7.45 GB).'),
                (MemoryError(), 'Out of memory: the array asked for is too large.'),
                (ValueError('array is too big; `arr.size * arr.dtype.itemsize` is larger than the maximum possible size.'), 'Out of memory: the array asked for is too large.'),
                (ValueError('Maximum allowed dimension exceeded'), 'Out of memory: the array asked for is too large.')):
    m = R.as_merror(e)
    eq(f'memory: what numpy says ({str(e)[:40]})', (m.identifier, m.message), ('MATLAB:nomem', want))
C('memory: another ValueError is no lack of memory', R.as_merror(ValueError('something else')).identifier == 'MATLAB:internal')

# ---- explained: every text by an error that brings it about ---------------------------------------------------

FN = [('two.m', 'function [a, b] = two(x)\na = x;\nif x > 5\n  b = 2;\nend\nend\n'), ('needs.m', 'function y = needs(p, q)\ny = p + q;\nend\n'),
      ('scr.m', 'zz = 1;\n'), ('selfish.m', 'function y = selfish(n)\ny = selfish(n);\nend\n')]
CASES = [
    "y = nosuchname + 1", "x = 1:3; x(0)", "x = []; x(1)", "x = 1:3; x(4)", "A = eye(3); A(4, 1)", "x = 1:3; y = 1:4; x + y", "A = ones(2,3); A * A",
    "A = ones(2,3); A^2", "x = [1 2; 3]", "needs(1)", "sin(1, 2, 3)", "[a, b] = numel(1)", "[p, q] = two(1)", "s.a = 1; s.b", "t = table([1;2]); t.Foo",
    "x = 5; x.a", "x = 5; x{1}", "c = {1}; c + 1", "s.a = 1; s + 1", "f = @sin; f + 1", "d = containers.Map(); d + 1", "fprintf('%d', {1})",
    "m = containers.Map(); m('k')", "load('nofile.mat')", "x = fgetl(99)", "inv([1 2 3])", "chol([1 2; 2 1])", "BIG", "selfish(1)", "x = zeros(1,3); x(2) = [1 2 3];",
    "arrayfun(@(x) [x x], 1:3)", "int8(5) + int16(3)", "reshape(1:6, 4, 2)", "x = zeros(1, 2); x(1) = {1};", "x = [1 2]; if x || 1, end", "fzero(@(x) x.^2 + 1, [0 1])",
    "plot([1 2 3], [1 2])", "s = struct('n', {1, 2}); y = s.n + 1", "d = datetime(2026, 1, 1); d.Foo", "h = figure; delete(h); h.Name", "x = scr(1)", "f = [@sin, @cos]",
    "str2func(3)", "num2str({1})", "cell2mat(3)", "datetime('nonsense')", "interp1([1 2 3], [4 5 6], 'x')", "!ls", "function foo", "[1 2 3](2)",
    "if x = 3, end", "for k = 1:3", "s = 'abc", "x = 2y", "x = (1 + 2", "x = 3 +",
    "pyrun('import nosuchthing')", "py.nosuchthing.f(1)", "pyrun('x = = 1')", "py.range(3)", "pyrun('1/0')",
]
seen = {next(k for k, w in enumerate(EH.WORDS) if 'could not be fetched for Python' in w[0]): 'only in the page (test-ui-offline.py)'}
for code in CASES:
    if code == 'BIG':
        _util.ROOM[0] = 2 ** 31
        _, rec = run('zeros(40000)', FN)
        _util.ROOM[0] = was
    else:
        _, rec = run(code, FN)
    if rec is None:
        C(f'explained: {code} is an error', False, OUT)
        continue
    w = EH.words(rec['message'])
    for k, (rx, entry) in enumerate(EH._READY):
        if rx.search(rec['message']):
            seen.setdefault(k, code)
            break
# (a fault of PyLAB's own is above)
eq('explained: no text without an error that it is for', [w[0][:70] for k, w in enumerate(EH.WORDS) if k not in seen and not w[0].startswith('^Internal')], [])
for rx, what, why, do, see in EH.WORDS:
    C(f'explained: {rx[:50]}: code stands between two backticks', all(s.count('`') % 2 == 0 for s in [what, *why, *do]), what)
    C(f'explained: {rx[:50]}: whose help it names has a page', all((s in R.BUILTINS or s in EH._LANGUAGE) and '"text"' in API.help_text(s) for s in see), see)
    C(f'explained: {rx[:50]}: there is something to do', bool(do), what)


def told(code, files=(), n=None):
    _, rec = run(code, files)
    return EH.explain(rec['n'])


x = told('k = 5; x = 1:3; y = x(k) + 1')
eq('explained: the variables of the line, as they were', [(v['name'], v['size'], v['class'], v['value']) for v in x['vars']], [('k', '1×1', 'double', '5'), ('x', '1×3', 'double', '[1,2,3]')])
eq('explained: the index and the length', x['found'], ['`k` is 5, and `x` has 3 elements.'])
x = told('stepper', [('stepper.m', "x = [3 1 4];\nd = zeros(1, 3);\nfor k = 1:3\n  d(k) = x(k+1) - x(k);\nend\n")])
eq('explained: an index that is worked out; what is only written to is no cause', x['found'], ['`k+1` is 4, and `x` has 3 elements.'])
eq('explained: ... the place', (x['name'], x['path'], x['line'], x['source']), ('stepper', f'{TMP}/stepper.m', 4, 'd(k) = x(k+1) - x(k);'))
eq('explained: the second subscript of two', told('A = eye(3); j = 7; i = 1; A(i, j)')['found'], ['`j` is 7, and `A` is 3×3.'])
eq('explained: an index that cannot be worked out here', told('x = 1:3; k = 3; x(max(k, 2) + 1)')['found'], ['`k` is 3, and `x` has 3 elements.'])
eq('explained: an array of them', told('x = 1:3; ix = [1 9 2]; x(ix)')['found'], ['The largest in `ix` is 9, and `x` has 3 elements.'])
eq('explained: an index of 0', told('k = 0; x = 1:3; x(k)')['found'], ['`k` is 0.'])
eq('explained: one that is almost whole', told('n = 0.3/0.1; x = 1:5; x(n)')['found'], ['`n` is 2.9999999999999996, not quite 3.'])
eq('explained: 0 inside an array of them', told('ix = [3 2 0]; x = 1:3; x(ix)')['found'], ['`ix` holds 0.'])
eq('explained: a variable with the name of a function', told('max = 3; max(0)')['found'], ['`max` is a variable here, and hides the function `max`. `clear max` brings the function back.'])
eq('explained: two sizes', told('A = ones(2,3); B = ones(3,2); C = A .* B;')['found'], ['`A` is 2×3 and `B` is 3×2.'])
eq('explained: a field of nearly that name', told('s.value = 1; s.valeu')['found'], ['`s` has a field `value`.'])
eq('explained: a variable of a table', told("Temp = [1;2]; t = table(Temp); t.Tmep")['found'], ['`t` has a variable `Temp`.'])
eq('explained: an input that was not given', told('needs(1)', FN)['found'], ['`q` was not given a value in the call.'])
eq('explained: a file of another ending', told("load('scr.mat')", FN)['found'], ['There is `scr.m` in the current folder.'])
C('explained: a path of the computer', told(r"load('C:\Users\me\data.mat')")['found'][0].startswith('This is a path on the computer.'))
C('explained: ... of a Mac too', told("readtable('/Users/me/x.csv')")['found'][0].startswith('This is a path on the computer.'))
C('explained: ... and how a folder of it is opened here', 'Open Folder…' in told("readtable('/Users/me/x.csv')")['found'][1])
# (folders of the computer that are open: what the page has under /disk)
was, R.DISK = R.DISK, os.path.join(TMP, 'disk')
os.makedirs(os.path.join(R.DISK, 'Work', 'sub'))
for name, text in (('x.csv', '1,2\n'), ('faraway.m', 'y = 1;\n')):
    with open(os.path.join(R.DISK, 'Work', 'sub', name), 'w') as f:
        f.write(text)
eq('explained: a path of the computer in a folder that is open here', [told(f"readtable('{p}')")['found'] for p in ('/Users/me/Work/sub/x.csv', r'D:\Work\sub\x.csv')],
   [[f'This is a path on the computer. Its folder `Work` is open here, and in PyLAB the file is `{R.DISK}/Work/sub/x.csv`.']] * 2)
C('explained: ... which is not there either', told("readtable('/Users/me/Work/none.csv')")['found'][0].startswith('This is a path on the computer. A page cannot'))
C('explained: a folder that is not open', told(f"readtable('{R.DISK}/Other/x.csv')")['found'][0].startswith('The folder `Other` of the computer is not open here now.'))
C('a program in a folder of the computer that is open: where it is', any(f'faraway.m is in {R.DISK}/Work/sub,' in s for s in R.where_else('faraway')), R.where_else('faraway'))
R.DISK = was
eq('explained: ... but not one of its own', told("load('/home/user/nofolder/x.mat')")['found'], ['There is no folder `/home/user/nofolder`.'])
eq('explained: ... nor a folder beside the current one', told("load('nofolder/x.mat')")['found'], ['There is no folder `nofolder` in the current one.'])
C('explained: a handle that calls itself', 'cannot call itself' in told('g = @(n) g(n - 1); g(3)')['found'][0])
C('explained: ... and one that names what came later', told('f = @() late + 1; late = 2; f()')['found'][0].startswith('`late` had no value when'))
x = told("long = repmat('a', 1, 5000); long(6000)")
C('explained: a long value is cut', len(x['vars'][0]['value']) <= 70, x['vars'])
x = told("s.a = 1; s.bb = 2; m = containers.Map({'one', 'two'}, [1 2]); q = m('three') + s.a")
eq('explained: a structure by its fields, a map by its keys', [v['value'] for v in x['vars']], ['fields: a, bb', 'keys: one, two'])
x = told("a = 1; y = a + ... first\n nosuch;")
eq('explained: a line that goes on', (x['source'], [v['name'] for v in x['vars']]), ('a = 1; y = a + ... first\nnosuch;', ['a']))
eq('explained: names in a text or a comment are no variables of the line', EH.names_in("y = x' + strlength('k % n') % z"), ['y', 'x', 'strlength'])
eq('explained: a text that cannot be read: its line', told('a = 1;\nif a = 3, end')['source'], 'if a = 3, end')
C('explained: an error of a function, by its help', told('bitand(1.5, 2)')['see'][0] == 'bitand' and '`bitand` cannot work with' in told('bitand(1.5, 2)')['what'])
eq('explained: the page is told where it stopped', [(e['path'], e['line'], e['message'][:13]) for e in EVENTS if e['type'] == 'fault'], [('', 1, 'Double inputs')])
eq('explained: what is no longer kept', API.explain_error(-1), 'null')

# ---- kept ---------------------------------------------------------------------------------------------------------


class Held(np.ndarray):
    pass


run('scr')
big = np.zeros((3, 3)).view(Held)
ref = weakref.ref(big)
R.BASE['big'] = big
R.OUT_HOOK[0], R.EVENT_HOOK[0] = (lambda text, kind: None), EVENTS.append
asyncio.run(R.execute('big(7, 7)'))
R.OUT_HOOK[0] = R.EVENT_HOOK[0] = None
C('kept: its record names the variable', [v['name'] for v in EH.KEPT[-1]['vars']] == ['big'], EH.KEPT[-1:])
del big
R.BASE.clear()
R.LASTERR[0] = None
gc.collect()
C('kept: but does not hold it', ref() is None)
for _ in range(EH.MOST + 5):
    R.OUT_HOOK[0], R.EVENT_HOOK[0] = (lambda text, kind: None), EVENTS.append
    asyncio.run(R.execute('nosuchthing'))
R.OUT_HOOK[0] = R.EVENT_HOOK[0] = None
eq('kept: the last ones only', len(EH.KEPT), EH.MOST)
EH.KEPT.clear()
asyncio.run(R.execute('nosuchthing'))
eq('kept: none where there is no page to ask for them', EH.KEPT, [])
C('kept: ... and no link in the text then', 'Explain' not in R.take_output())

print(f'\n{N[0] - len(FAILED)} of {N[0]} checks passed')
if FAILED:
    print('failed:')
    for f in FAILED:
        print(' ', f)
sys.exit(1 if FAILED else 0)
