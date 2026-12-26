"""The names in a program's text (plab/names.py), run natively (CPython with
numpy and scipy): what the one at a place is, and everywhere that same name
is used.

The texts below have the caret as | and every use that is to be found in
«», which are taken out before the text is read.

- variables: of a function, of a script, in loops, brackets, indices and
  arguments blocks; what looks the same and is not (fields, texts, comments,
  the names of arguments, another function's);
- functions: of the file, by calls, handles and as commands;
- scopes: nested and anonymous functions, global names;
- classes: a method's own names;
- told: the other names there, texts that say the same, what is no name;
- renamed: every name of every example that comes with the page is given
  another, and the program is then the same but for the name.

    python3 test_names.py          (from any folder)
"""
import glob
import json
import os
import re
import sys
import tempfile
import warnings

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', 'py'))

from plab import runtime as R  # noqa: E402
from plab import names  # noqa: E402
from plab import worker_api as API  # noqa: E402

warnings.filterwarnings('ignore')
TMP = tempfile.mkdtemp(prefix='plab-names-')
API.setup(lambda text: None, TMP)
N = [0]
FAILED = []


def C(label, ok, detail=''):
    N[0] += 1
    if not ok:
        FAILED.append(label)
        print(f'FAIL  {label}  {detail}'[:1500])


def eq(label, got, want):
    C(label, got == want, f'{got!r} (expected {want!r})')


def read(marked):
    """A marked text: (the text, where the caret is, the places marked)."""
    text, spans, caret, start = '', [], None, None
    for c in marked:
        if c == '«':
            start = len(text)
        elif c == '»':
            spans.append([start, len(text)])
        elif c == '|':
            caret = len(text)
        else:
            text += c
    return text, caret, spans


def same(label, marked, kind='variable', where=None):
    text, caret, spans = read(marked)
    got = names.uses(text, caret) or {}
    show = [text[:a].count('\n') + 1 for a, b in got.get('spans', [])]
    C(label, got.get('spans') == spans and got.get('kind') == kind and (where is None or got.get('where') == where),
      f"{got.get('kind')} {got.get('where')} lines {show}, {got.get('spans')} (expected {kind} {where} {spans})")
    # the same from every one of them
    for a, b in spans:
        for at in (a, b):
            r = names.uses(text, at) or {}
            if r.get('spans') != spans and not any(x[0] <= at <= x[1] for x in spans if x != [a, b]):
                C(f'{label}: from the one at {at} too', False, str(r))
    return got


# ---- variables ----
same('a variable of a function', 'function y = twice(«|x»)\n% x is doubled\ny = 2*«x»;\nend\nfunction z = other(x)\nz = x;\nend\n', where='in the function twice')
same('from its end', 'function y = twice(«x»)\ny = 2*«x|»;\nend\n')
same('an output with the name of its function', "function «area» = area(r)\n«|area» = pi*r^2;\nif «area» > 3, «area» = 3; end\nend\n", where='in the function area')
same('functions without end', 'function y = f(«x»)\ny = «|x» + 1;\nfunction z = g(x)\nz = x;\n', where='in the function f')
same('... the other of them', 'function y = f(x)\ny = x + 1;\nfunction z = g(«x»)\nz = «|x»;\n', where='in the function g')
same('a script', "«|n» = 3;\ns = struct('n', «n»);\ns.n = «n» + 1;   % n here\ndisp('n')\nfprintf(\"n %d\\n\", «n»)\nfunction y = f(n)\ny = n;\nend\n", where='in the script')
same('a script: a variable from the workspace', 'y = «|q» + 1;\nz = «q»;\n', where='in the script')
same('a field by a name', 'k = 1;\n«|name» = \'a\';\ns.(«name») = 1;\ns.name = 2;\nname2 = «name»;\n')
same('the name of an argument', "«|LineWidth» = 2;\nplot(1:3, LineWidth=«LineWidth»)\nplot(1:3, 'LineWidth', «LineWidth»)\n")
same('loops', 'for «|k» = 1:3\n  x(«k») = «k»^2;\nend\nfor («k» = 1:2), disp(«k»), end\nparfor («k» = 1:4, 2)\n  y(«k») = 1;\nend\n')
same('an array of outputs', '[«|a», ~] = max([1 2]);\n[b, «a»(2)] = deal(1, «a»);\n«a»(end + 1) = «a»(end);\n')
same('a transpose, and texts beside it', "«|a» = [1 2]';\nb = «a»';\nc = [«a»' «a»'; «a»'];\nd = 'a''a';\n")
same('a cell and a structure', "«|c» = {};\n«c»{end+1} = 1;\n«c»{1}.c = «c»;\nx.c{2} = «c»{:};\n")
same('caught', "try\n  error('err')\ncatch «|err»\n  disp(«err».message)\nend\n")
same('a line that goes on', 'y = «|a» + ... a here\n  «a»;\n')
same('a block comment', '%{\na\n%}\n«|a» = 1;\nb = «a»;\n')
same('an arguments block', "function y = f(«x», opts)\narguments\n  «|x» (1,1) double = 3\n  opts.x (1,1) string = \"x\"\nend\ny = «x» + opts.x;\nend\n")
same('... its options', "function y = f(x, «opts»)\narguments\n  x double\n  «|opts».scale (1,1) double = 2\n  «opts».name string = \"a\"\nend\ny = x * «opts».scale;\nend\n")
same('... a default that uses another input', "function y = f(«n», m)\narguments\n  «|n» double = 3\n  m double = «n» + 1\nend\ny = «n» + m;\nend\n")
same('persistent', 'function y = count\npersistent «n»\nif isempty(«|n»), «n» = 0; end\n«n» = «n» + 1;\ny = «n»;\nend\n')
same('cleared', "«|big» = 1:3;\nclear «big» other\nclear big*\nsave('f.mat', 'big')\n")
same('symbolic', 'syms «|x» y\nf = «x»^2 + y;\n')

# ---- functions ----
same('a function of a script', "y = «|half»(4);\nh = @«half»;\nz = cellfun(@«half», {1, 2});\nfunction y = «half»(x)\ny = x/2;\nend\nfunction y = quarter(x)\nhalf = x;\ny = half/2;\nend\n", 'function', 'in this file')
same('... from its first line', "function r = main(x)\nr = «helper»(x);\nend\nfunction r = «|helper»(x)\nr = x;\nend\n", 'function')
same('... called as a command', "«say» hello\nfunction «|say»(t)\ndisp(t)\nend\n", 'function')
same('... that calls itself', "function y = f(n)\ny = «|fact»(n);\nend\nfunction y = «fact»(n)\nif n < 2, y = 1; else, y = n*«fact»(n - 1); end\nend\n", 'function')
got = same('the first function of a file', "function y = «|main»(x)\nif x > 0, y = «main»(x - 1); else, y = 0; end\nend\n", 'function')
eq('... is said to be that', got.get('main'), True)
eq('a function with the name of a variable is a variable there', names.uses('sum = 3;\ny = sum + 1;\n', 14)['kind'], 'variable')
eq('a handle to a function that a variable hides is still of the function', len(names.uses('f = @half;\nhalf = 2;\nz = half;\nfunction y = half(x)\ny = x;\nend\n', 6)['spans']), 2)

# ---- scopes ----
same('a nested function has the variables of the one around it', 'function r = outer\n«n» = 1;\nadd\nr = «|n»;\n  function add\n    «n» = «n» + 1;\n  end\nend\n', where='in the function outer')
same('... but its inputs are its own', 'function r = outer(n)\nr = add(n);\n  function m = add(«|n»)\n    m = «n» + 1;\n  end\nend\n', where='in the function add')
same('... from outside', 'function r = outer(«|n»)\nr = add(«n»);\n  function m = add(n)\n    m = n + 1;\n  end\nend\n', where='in the function outer')
same('a nested function by its name', 'function r = outer\nr = «|add»(1);\n  function m = «add»(n)\n    m = n + 1;\n  end\nend\n', 'function', 'in this file')
same('two nested functions with a name of their own each', 'function outer\none\ntwo\n  function one\n    «|k» = 1; disp(«k»)\n  end\n  function two\n    k = 2; disp(k)\n  end\nend\n', where='in the function one')
same('through one in between', 'function r = outer\n«n» = 1;\nmid\nr = «n»;\n  function mid\n    low\n    function low\n      «|n» = 5;\n    end\n  end\nend\n', where='in the function outer')
same('an anonymous function’s input', 'x = 1;\nf = @(«|x») «x».^2 + x0;\ny = f(x);\n', where='in this anonymous function')
same('... from outside', '«|x» = 1;\nf = @(x) x.^2 + x0;\ny = f(«x»);\ng = @(t) t + «x»;\n', where='in the script')
same('... one in another', 'a = 1;\nf = @(«|a») cellfun(@(a) a + 1, {«a»}) + «a»;\nb = a;\n')
same('... the inner one', 'a = 1;\nf = @(a) cellfun(@(«|a») «a» + 1, {a}) + a;\nb = a;\n')
same('... in a cell array, beside each other', 'c = {@(«|t») «t»+1 @(t) t-1, @(t) t};\n')
same('... its named argument', 'f = @(«|x») plot(«x», x=1);\n')
same('global', 'function a\nglobal «|G»\n«G» = 1;\nend\nfunction b\nglobal «G» H\ndisp(«G»)\nend\nfunction c\nG = 3;\ndisp(G)\nend\n', 'global', 'in this file')
same('... from a function that has one of its own', 'function a\nglobal G\nG = 1;\nend\nfunction c\n«|G» = 3;\ndisp(«G»)\nend\n', where='in the function c')

# ---- classes ----
CLS = """classdef Counter < handle
  properties
    n = 0        % the count
  end
  methods
    function «obj» = Counter(start)
      if nargin, «obj».n = start; end
    end
    function r = add(obj, k)
      obj.n = obj.n + k;
      r = obj.n;
    end
  end
end
"""
same('a class: the constructor’s output', CLS.replace('«obj».n = start', '«|obj».n = start'), where='in the function Counter')
C2 = CLS.replace('«', '').replace('»', '')
same('... a method’s input', C2.replace('add(obj, k)', 'add(«|obj», k)').replace('obj.n = obj.n + k', '«obj».n = «obj».n + k').replace('r = obj.n', 'r = «obj».n'), where='in the function add')
eq('... the name of a method is left alone', names.uses(C2, C2.index('add') + 1), {'name': 'add', 'kind': 'other'})
t2 = C2.replace('r = obj.n;', "r = obj.n; disp('k')")
eq('... the lines of texts are the file’s', names.uses(t2, t2.index('k)'))['texts'], [t2[:t2.index("'k'")].count('\n') + 1])

# ---- told ----
eq('the other names there', names.uses('function y = f(x)\nb = x + k;\ny = max(b);\nend\nfunction g\nq = 1;\nend\n', 15)['taken'], ['b', 'k', 'max', 'y'])
eq('... of a function: all of the file', names.uses('a = half(2);\nfunction y = half(x)\ny = x/2;\nend\n', 5)['taken'], ['a', 'x', 'y'])
eq('texts that say the same', names.uses("a = 1;\nsave('f.mat', 'a')\nx = 'a b';\nexist a\n", 0)['texts'], [2, 4])
FN = "feval('half', 2)\nset(h, 'Callback', 'half(3)')\nfunction y = half(x)\ny = x/2;\nend\n"
eq('... of a function, in the middle of a text too', names.uses(FN, FN.index('half(x)'))['texts'], [1, 2])
eq('a function of PyLAB’s own', names.uses('plot(1:3)\n', 2), {'name': 'plot', 'kind': 'other'})
eq('no name at the place', [names.uses(t, p) for t, p in (('x = 1 + 2;\n', 8), ("disp('abc')\n", 8), ('% abc\n', 4), ('s.abc = 1;\n', 4), ('', 0), ('if 1, end\n', 1))], [None] * 6)
eq('the first word of a package', [names.uses(t, 5)['kind'] for t in ('m = containers.Map;\n', 'm = matlab.unittest.TestCase.forInteractiveUse;\n', 'x = py.math.sqrt(2);\n')], ['other'] * 3)
eq('names that the language gives', [(names.uses(t, p)['kind'], names.uses(t, p)['fixed']) for t, p in (('function f(varargin)\ndisp(varargin)\nend\n', 12), ('ans = 3;\ndisp(ans)\n', 1), ('a = 3;\n', 1))],
   [('variable', True), ('variable', True), ('variable', False)])
eq('a text that cannot be read', names.uses('x = 1;\ny = (2;\n', 0).get('line'), 2)
C('... and why', 'error' in names.uses('x = 1;\ny = (2;\n', 0))
EMO = '% 😀😀\n«|x» = \'😀\';\ny = [«x» \'é😀\' «x»];\n'
text, caret, spans = read(EMO)
wide = lambda k: k + sum(1 for c in text[:k] if ord(c) > 0xFFFF)  # noqa: E731
eq('places as the page counts them', names.uses(text, wide(caret))['spans'], [[wide(a), wide(b)] for a, b in spans])
eq('... from the last of them', names.uses(text, wide(spans[2][0]))['spans'], [[wide(a), wide(b)] for a, b in spans])
eq('the worker’s call', json.loads(API.name_uses('a = 1;\nb = a;\n', 0))['spans'], [[0, 1], [11, 12]])
eq('... with no name there', json.loads(API.name_uses('1;\n', 0)), None)

# ---- renamed: the examples ----
NEW = 'zz_other_name'
count = 0


def python(text, other=None, name=''):
    """The words of the Python that a text becomes, sorted, one name written as another."""
    r = json.loads(API.python_of('example.m', text))
    s = r.get('python') or r.get('message') or ''
    return sorted(re.findall(r'\w+|\S', s.replace(other, name) if other else s))


for path in sorted(glob.glob(os.path.join(HERE, '..', 'py', 'plab', 'examples', '*.m'))):
    with open(path, encoding='utf-8') as f:
        src = f.read()
    was = python(src)
    done = set()
    for m in re.finditer(r'[A-Za-z]\w*', src):
        if m.start() in done:
            continue
        got = names.uses(src, m.start())
        if not got or 'spans' not in got or not any(a <= m.start() <= b for a, b in got['spans']):
            continue
        done.update(a for a, _ in got['spans'])
        new, last = '', 0
        for a, b in got['spans']:
            C(f'{os.path.basename(path)}: {got["name"]}: only its own name is at each place', src[a:b] == got['name'], src[a:b])
            new += src[last:a] + NEW
            last = b
        new += src[last:]
        after = names.uses(new, new.index(NEW))
        eq(f'{os.path.basename(path)}: {got["name"]} renamed: as many of it', (len(after['spans']), after['kind'], after['where'].replace(NEW, got['name'])), (len(got['spans']), got['kind'], got['where']))
        eq(f'{os.path.basename(path)}: {got["name"]} renamed: the program is the same', python(new, NEW, got['name']) == was, True)
        count += 1
C('every example has names', count > 60, count)

print(f'\n{N[0] - len(FAILED)} of {N[0]} checks passed')
if FAILED:
    print('failed:', *FAILED[:40], sep='\n  ')
sys.exit(1 if FAILED else 0)
