"""An error explained: what it means, what usually brings it about, what to
do, and the variables of the line where it was, as they were then.

    note(e, m)      a record of an error that ended a command, by a number
    explain(n)      what the page shows of it when Explain is pressed

A record holds texts only (names, sizes, the beginning of a value): the
variables themselves are not kept alive by it. The texts of WORDS are chosen
by the error's message, the first that fits; `x` stands for code in them, <0>
and <1> for what the message names.
"""
import difflib
import math
import os
import re

import numpy as np

from . import runtime as R
from . import display as D
from .values import Struct, Cell, Char, Str, FH, Obj, class_of, shape_of, numel

KEPT = []            # the records, the newest last
MOST = 20            # of them
_n = [0]


# ---- the line and its variables ---------------------------------------------------------------

_NO_CODE = re.compile(r"\"(?:[^\"]|\"\")*\"|(?<![\w)\]}'.])'(?:[^']|'')*'|%.*|\.\.\..*")
_NAME = re.compile(r'(?<![\w.])[A-Za-z]\w*')


def bare(line):
    """A line without its texts, comments and what comes after '...' (blanks in their place)."""
    return _NO_CODE.sub(lambda m: ' ' * len(m.group()), line)


def _goes_on(line):
    """Whether a line is continued on the next: ... outside its texts and comments."""
    return '...' in re.sub(_NO_CODE.pattern.rsplit('|', 1)[0], '', line)


def names_in(line):
    return list(dict.fromkeys(_NAME.findall(bare(line))))


def indexed(line):
    """[(name, the text of its first index)] for each name( and name{ of a line."""
    s = bare(line)
    out = []
    for m in re.finditer(r'(?<![\w.])([A-Za-z]\w*)\s?([({])', s):
        depth, k = 0, m.end() - 1
        for k in range(m.end() - 1, len(s)):
            depth += (s[k] in '({[') - (s[k] in ')}]')
            if not depth:
                break
        out.append((m.group(1), s[m.end():k]))
    return out


def _parts(inner):
    """The inputs or subscripts between two parentheses, at their commas."""
    out, depth, last = [], 0, 0
    for k, c in enumerate(inner):
        depth += (c in '({[') - (c in ')}]')
        if c == ',' and not depth:
            out.append(inner[last:k])
            last = k + 1
    return out + [inner[last:]]


def _innermost(e):
    """The last of the program's own frames that the error went through: (its variables, the module, the line)."""
    tb, got = e.__traceback__, None
    while tb is not None:
        fr = tb.tb_frame
        mod = R.MODULES.get(fr.f_code.co_filename)
        if mod is not None and 'W' in fr.f_locals:
            got = (fr.f_locals['W'], mod, mod.linemap[tb.tb_lineno - 1] if 0 < tb.tb_lineno <= len(mod.linemap) else 0)
        tb = tb.tb_next
    return got


def _value(v):
    """What is said of a value beside its size and class: a struct's fields, a map's keys, else its beginning."""
    if type(v) is Struct:
        names = list(v.f)
        return 'fields: ' + ', '.join(names[:12]) + (' …' if len(names) > 12 else '') if names else 'no fields'
    if class_of(v) == 'containers.Map':
        try:
            keys = [str(k) for k in list(v.d)[:8]]
            return ('keys: ' + ', '.join(keys) + (' …' if len(v.d) > 8 else '')) if keys else 'no keys'
        except Exception:
            return ''
    if class_of(v) == 'table':
        try:
            return 'variables: ' + ', '.join(list(v.names)[:12])
        except Exception:
            return ''
    s = D.value_preview(v)
    return s if len(s) <= 70 else s[:69] + '…'


def _size(v):
    return '×'.join(str(d) for d in shape_of(v))


def note(e, m):
    """Keep what there is to tell of an error; its number (0 when there is nothing to it)."""
    at = _innermost(e)
    rec = {'message': m.message, 'identifier': m.identifier, 'fn': getattr(m, 'fn', None) or '', 'own': bool(getattr(m, 'from_error_fn', False)),
           'name': '', 'path': '', 'line': 0, 'source': '', 'vars': [], 'missing': [], 'handle': '', 'internal': ''.join(getattr(m, 'internal', None) or [])}
    W = {}
    file = getattr(m, 'file', None)
    if file:
        # a program file whose text is wrong
        line, lines = m.line, m.text.split('\n')
        rec.update(name=os.path.splitext(os.path.basename(file))[0], path=file, line=line, source=lines[line - 1].strip() if 0 < line <= len(lines) else '')
    elif at is not None:
        W, mod, line = at
        inner = [s[0] for s in m.stack or [] if s[0].startswith('@')]
        rec['handle'] = inner[0] if inner else ''
        rec.update(name=mod.name if mod.path != 'command' else '', path=mod.path if mod.path != 'command' else '', line=line)
        lines = (mod.text or '').split('\n')
        if 0 < line <= len(lines):
            src = lines[line - 1].strip()
            k = line
            while _goes_on(src.split('\n')[-1]) and k < len(lines) and k < line + 6:
                src += '\n' + lines[k].strip()
                k += 1
            rec['source'] = src
            names = names_in(src.replace('\n', ' '))
            rec['missing'] = [n for n in names if n in getattr(W, 'params', ()) and n not in W]
            for n in names:
                if n not in W:
                    continue
                v = W[n]
                try:
                    rec['vars'].append({'name': n, 'size': _size(v), 'class': class_of(v), 'value': _value(v), 'numel': int(numel(v))})
                except Exception:
                    continue
    else:
        # the text itself could not be read: a command, or a program file that is named in the message
        text = getattr(e, 'text', '') or ''
        line = getattr(e, 'line', 0) or 0
        lines = text.split('\n')
        if 0 < line <= len(lines):
            rec['source'] = lines[line - 1].strip()
    try:
        rec['found'] = _found(rec, W)
    except Exception:
        rec['found'] = []
    _n[0] += 1
    rec['n'] = _n[0]
    KEPT.append(rec)
    del KEPT[:-MOST]
    # (what the program said itself at the prompt needs no words; and there must be something to tell)
    at_prompt = rec['own'] and not rec['path']
    return rec['n'] if m.message and not at_prompt and (rec['vars'] or rec['internal'] or rec['path'] or rec['fn'] or words(m.message)) else 0


# ---- what can be said of just this error -------------------------------------------------------------

def _number(v):
    """The values of a small numeric array, or None."""
    try:
        a = np.asarray(v, dtype=float).ravel()
    except (TypeError, ValueError):
        return None
    return a if 0 < a.size <= 100000 else None


def _g(x):
    return format(x, '.10g')


def _found(rec, W):
    """Sentences about the variables of this very line."""
    msg, src = rec['message'], rec['source'].replace('\n', ' ')
    out = []
    # (an element that is given a value may lie beyond the end: only what is read counts)
    eq = _assigns(src)
    read = src[eq + 1:] if eq >= 0 and 'must be positive' not in msg and 'deletion' not in msg else src
    use = [(n, inner) for n, inner in indexed(read) if n in W]
    index = any(s in msg for s in ('Array indices must be', 'Index exceeds', 'Index in position'))
    if index:
        for n, _ in use:
            if n in R.BUILTINS or R.find_file(n):
                out.append(f'`{n}` is a variable here, and hides the function `{n}`. `clear {n}` brings the function back.')
        at = re.match(r'Index in position (\d+)', msg)
        maybe = []
        for n, inner in use:
            parts = _parts(inner)
            if at:
                parts = parts[int(at.group(1)) - 1:int(at.group(1))]
            values = {}
            for i in names_in(' '.join(parts)):
                if i in W and i != n and not isinstance(W[i], (Char, Str, Cell, Struct, FH, Obj)):
                    a = _number(W[i])
                    if a is not None:
                        values[i] = a
            if 'must be positive' in msg:
                for i, a in values.items():
                    bad = a[(a < 1) | (a != np.floor(a)) | ~np.isfinite(a)]
                    if bad.size:
                        x = float(bad[0])
                        whole = math.isfinite(x) and x != round(x) and _g(x) == _g(round(x))
                        said = f'{x!r}, not quite {round(x)}' if whole else _g(x)
                        out.append(f'`{i}` is {said}.' if a.size == 1 else f'`{i}` holds {said}.')
            elif len(values) == 1:
                i, a = next(iter(values.items()))
                worked = _worked(parts[0], i, a) if len(parts) == 1 else None
                if worked is not None:
                    i, a = parts[0].strip(), np.array([worked])
                has = f'is {_size(W[n])}' if at else f'has {numel(W[n])} element{"" if numel(W[n]) == 1 else "s"}'
                there = (shape_of(W[n]) + (1,) * 9)[int(at.group(1)) - 1] if at else numel(W[n])
                s = f'`{i}` is {_g(a[0])}, and `{n}` {has}.' if a.size == 1 else f'The largest in `{i}` is {_g(a.max())}, and `{n}` {has}.'
                if a.max() > there:
                    out.append(s)
                elif parts[0].strip() != i:
                    maybe.append(s)              # (an index that was not worked out here)
        out += maybe if not out else []
    if msg.startswith(('Arrays have incompatible sizes', 'Incorrect dimensions for matrix mult', 'Matrix dimensions must agree', 'Dimensions of arrays being conc', 'Vectors must be the same length')):
        big = [v for v in rec['vars'] if v['numel'] != 1]
        if 2 <= len(big) <= 4:
            out.append(', '.join(f"`{v['name']}` is {v['size']}" for v in big[:-1]) + f" and `{big[-1]['name']}` is {big[-1]['size']}.")
    if msg == 'Not enough input arguments.' and rec['missing'] and not rec['fn']:
        out.append(('`' + '`, `'.join(rec['missing']) + '`') + (' was not given a value in the call.' if len(rec['missing']) == 1 else ' were not given values in the call.'))
    m = re.match(r"Unrecognized function or variable '(\w+)'", msg)
    if m and m.group(1) in names_in(rec['handle']):
        if re.search(rf'(?<![\w.]){m.group(1)}\s*=\s*@\(', src):
            out.append('A function handle cannot call itself by its own name, which had no value yet when it was made. A function that calls itself needs a program file, or a place at the end of one.')
        else:
            out.append(f'`{m.group(1)}` had no value when the function handle was made, and a handle knows only what had one then.')
    m = re.match(r'Unrecognized field name "(.+)"', msg)
    if m:
        for v in rec['vars']:
            if v['class'] == 'struct' and type(W[v['name']]) is Struct:
                near = difflib.get_close_matches(m.group(1), list(W[v['name']].f), n=1, cutoff=0.6)
                if near:
                    out.append(f"`{v['name']}` has a field `{near[0]}`.")
    m = re.match(r"Unrecognized table variable name '(.+)'", msg)
    if m:
        for v in rec['vars']:
            if v['class'] == 'table':
                near = difflib.get_close_matches(m.group(1), list(W[v['name']].names), n=1, cutoff=0.6)
                if near:
                    out.append(f"`{v['name']}` has a variable `{near[0]}`.")
    m = re.search(r"(?:file or directory|the file|matching|The file|filename|find or open) '([^']+)'", msg)
    if m:
        out += _files(m.group(1))
    return list(dict.fromkeys(out))


def _assigns(s):
    """Where the = of an assignment stands in a statement, or -1."""
    depth = 0
    for k, c in enumerate(bare(s)):
        depth += (c in '({[') - (c in ')}]')
        if c == '=' and depth == 0:
            if s[k + 1:k + 2] == '=' or s[k - 1:k] in ('=', '<', '>', '~', '!'):
                return -1
            return k
    return -1


def _worked(text, name, a):
    """The value of an index such as k + 1, of the one variable in it; None when it is anything but arithmetic."""
    if a.size != 1 or text.strip() == name:
        return None
    s = re.sub(rf'(?<![\w.]){name}(?!\w)', f'({float(a[0])!r})', bare(text))
    if not re.fullmatch(r'[\d\s.+\-*/()e]{1,200}', s) or '**' in s:
        return None
    try:
        return float(eval(s, {'__builtins__': {}}, {}))      # noqa: S307 -- digits, signs and parentheses alone
    except Exception:
        return None


def _files(name):
    """Of a file that is not there: whether the path is one of the computer's, and what is there of nearly that name."""
    if re.match(r'[A-Za-z]:[\\/]|\\\\|/(Users|Volumes|mnt|media)/', name) or re.match(r'/home/(?!user(/|$))', name):
        return _of_computer(name)
    shut = re.match(re.escape(R.DISK) + r'/([^/]+)', name)
    if shut and not os.path.isdir(shut.group()):
        return [f'The folder `{shut.group(1)}` of the computer is not open here now. Places, the button before the path in the address bar, has it, to be opened again.']
    folder, base = os.path.split(name)
    where = os.path.join(R.STATE['cwd'], folder)
    try:
        there = sorted(f for f in os.listdir(where) if not f.startswith('.'))
    except OSError:
        return [f'There is no folder `{folder}`{"" if folder.startswith("/") else " in the current one"}.'] if folder else []
    stem = os.path.splitext(base)[0].lower()
    near = [f for f in there if f.lower() == base.lower() or os.path.splitext(f)[0].lower() == stem]
    near = near or difflib.get_close_matches(base, there, n=3, cutoff=0.7)
    return ['There is ' + ', '.join(f'`{os.path.join(folder, f)}`' for f in near[:3]) + (' in the current folder.' if not folder else '.')] if near else []


def _of_computer(name):
    """Of a path of the computer's: where it is here, when it is in a folder that is open."""
    parts = [p for p in re.split(r'[\\/]+', name) if p]
    for top in R.disks():
        for k, p in enumerate(parts):
            if p != os.path.basename(top):
                continue
            here = '/'.join([top, *parts[k + 1:]])
            if os.path.exists(here):
                return [f'This is a path on the computer. Its folder `{p}` is open here, and in PyLAB the file is `{here}`.']
    return ['This is a path on the computer. A page cannot read the computer’s folders by their paths: bring the file in first (drop it on the Current Folder window, or Import in the HOME tab), and name it without that path.',
            'In Chrome and Edge, Open Folder… in the HOME tab opens a whole folder of the computer.']


# ---- the words -------------------------------------------------------------------------------------
# (what is looked for in the message, what it means, what usually brings it about, what to do, whose help to see)

WORDS = [
    (r"^Python Error: ModuleNotFoundError: No module named '([^']+)'|^Unable to resolve the name 'py\..*Python has no module named '([^']+)' here",
     'Python has no module called `<0>` here: it is none of Python’s own, none of the packages that come with this page, and no file `<0>.py` where files are searched.',
     ['The name of a package is not always that of its module: `import sklearn` is scikit-learn, `import yaml` is PyYAML.',
      'The file is in another folder.',
      'The package is written partly in another language than Python, and not made for the browser.'],
     ['For a file of your own, make its folder the current one, or add it with `addpath`.',
      'A package written in Python alone works when its folder is copied beside your programs.'],
     ['pyrun', 'addpath']),
    (r'^(.+) could not be fetched for Python: is there a network',
     'The packages that come with the page’s Python are fetched the first time one is imported. `<0>` is such a one, and the server that has it did not answer.',
     ['There is no network now, or something on it (a firewall, a content blocker) stops cdn.jsdelivr.net.'],
     ['Try again when there is a network. After that the package is kept in this browser.'], ['pyrun']),
    (r'^Python Error: (?:SyntaxError|IndentationError|TabError)',
     'The Python code cannot be read: something in it is not Python.',
     ['A colon, a bracket or a quote is missing, on this line or the one before.',
      'The lines of a block do not begin at the same column. In `pyrun`, give a string array with a string for each line.'],
     ['Open the file at the line that is told below the message; the mistake may be at the end of the line before.'], ['pyrun']),
    (r"^Python Error: TypeError: '(?:numpy\.)?float(?:64)?' object cannot be interpreted as an integer",
     'Python wants a whole number here, and got a number that may have decimals: a number of the language is a double, and a double is a float in Python.',
     [], ['Give it as an integer: `int32(5)`, not `5`.'], ['int32', 'pyargs']),
    (r'^Python Error: (\w+)',
     'Python code stopped with an error of its own, a `<0>`: what comes after it are Python’s words.',
     [], ['In code of your own, look at the line that is told below the message.',
          'Look at what was sent in: `py.type(x)` says what Python makes of `x`.'], ['pyrun', 'pyargs']),
    (r"^Unrecognized function or variable '(.+)'\.|^Undefined function '([^']+)' for (?:input arguments|these inputs)",
     'There is nothing called `<0>` where this line runs: no variable, no program file in the current folder or on the path, and no function of PyLAB’s own.',
     ['The name is written in another way elsewhere. Capital letters count: `Data` and `data` are two names.',
      'The variable gets its value further down, or inside an `if` or a loop that did not run.',
      'A function sees only its own variables: what the workspace or another function has must come in as an input.',
      'The program file is in a folder that is not searched.'],
     ['Look for the name in the Workspace window, or give `who`.',
      'For a program file, make its folder the current one, or add it with `addpath`.'],
     ['who', 'exist', 'addpath']),
    (r'^Array indices must be positive integers or logical values',
     'The first element is number 1, so an index is 1, 2, 3 and so on, or an array of true and false. An index here is something else.',
     ['It is 0: a loop or a count begins at 0.',
      'It has a fraction, as `n/2` has for an odd `n`, or it is a little off a whole number after a division.',
      'A variable has the name of a function: `max = 3` makes `max(0)` ask for element 0 of it.'],
     ['Let the count begin at 1, or add 1 to the index.', 'Round an index that is calculated: `round`, `floor` or `ceil`.'],
     ['colon', 'round', 'find']),
    (r'^Index exceeds the number of array elements\. Index must not exceed 0\.|^Index in position \d+ exceeds array bounds\. Index must not exceed 0\.',
     'An element was asked for, and the array is empty.',
     ['Nothing was found or read: `find`, `strfind`, `regexp` or a filter gave an empty array.', 'The variable was made as `[]` and has not been filled.'],
     ['Ask before taking an element: `if ~isempty(x)`.'],
     ['isempty', 'numel']),
    (r'^Index exceeds the number of array elements\. Index must not exceed (\d+)',
     'An element was asked for that is not there: the array has <0> in all.',
     ['A loop goes a step too far, as `x(k+1)` does when `k` reaches `numel(x)`.', 'The loop counts by the length of another array.', 'A variable has the name of the function that was meant.'],
     ['Let the loop end at `numel(x)`, or one before it.', '`x(end)` is the last element, however many there are.'],
     ['numel', 'size', 'end']),
    (r'^Index in position (\d+) exceeds array bounds\. Index must not exceed (\d+)',
     'An element was asked for that is not there: along dimension <0> (1 is down the rows, 2 across the columns) the array goes to <1>.',
     ['The row and the column have changed places: it is `A(row, column)`.', 'A loop goes a step too far, or counts by the size of another array.'],
     ['Let the loops end at `size(A, 1)` for the rows and `size(A, 2)` for the columns.', '`A(end, :)` is the last row, `A(:, end)` the last column.'],
     ['size', 'end']),
    (r'^(?:Arrays have incompatible sizes for this operation|Matrix dimensions must agree|A and B must be the same size)',
     'Element by element, two arrays need the same size. Where they differ, one of them must be 1 along that dimension: it is then repeated.',
     ['One is an element shorter: after `diff`, or because the two ranges were made in different ways (`0:0.1:1` has 11 elements).',
      'A row and a column meet, or a matrix and a vector along the wrong side.'],
     ['Compare the sizes, and make both arrays from the same range; `linspace` gives just as many points as are asked for.', 'Turn one of them with `.\'`, as in `x + y.\'`.'],
     ['size', 'linspace', 'transpose']),
    (r'^Incorrect dimensions for matrix multiplication',
     '`*` multiplies matrices: the first must have as many columns as the second has rows.',
     ['Each element was to be multiplied by its partner in the other array: that is `.*`.', 'One of the two stands the other way.'],
     ['Write `.*` for element by element, and `./` and `.^` likewise.', 'For the product of matrices, turn one of them: `A\' * B`.'],
     ['times', 'mtimes', 'transpose']),
    (r'^Incorrect dimensions for raising a matrix to a power',
     '`^` multiplies a matrix by itself, which only a square one allows.',
     ['Each element was to be raised: that is `.^`.'], ['Write `x.^2`.'], ['power', 'mpower']),
    (r'^Dimensions of arrays being concatenated are not consistent',
     'The pieces put together in `[ ]` do not fit: side by side they need as many rows, one above another as many columns.',
     ['A row has one number more or fewer than the others.', 'A blank makes two numbers of one: `[a -b]` is two, `[a - b]` one.', 'Texts of different lengths stand one above another.', 'A row and a column are put side by side.'],
     ['Compare the sizes of the pieces.', 'Of texts, make strings, `["one"; "three"]`, or a cell array, `{\'one\'; \'three\'}`.'],
     ['horzcat', 'vertcat', 'size']),
    (r'^Not enough input arguments',
     'A function was called with fewer inputs than it uses.',
     ['A program file with a function was started by Run, which gives it no inputs.', 'The call leaves an input out.'],
     ['Call it in the Command Window with its inputs: its name, and their values in parentheses.', 'In a function of your own, give an input that may be left out a value: `if nargin < 2, b = 1; end`.'],
     ['nargin', 'arguments']),
    (r'^Too many input arguments',
     'A function was given more inputs than it takes.',
     ['A decimal comma: `f(1,5)` has two inputs, `f(1.5)` one.', 'Another function of the same name was found first: `which -all` and its name lists them.'],
     ['Look at the first line of the function, or at its help, for what it takes.'],
     ['which', 'nargin']),
    (r'^Too many output arguments|^Insufficient number of outputs|^One or more output arguments not assigned',
     'More was asked of a function than it gives back.',
     ['It gives nothing back, and its call stands after `=` or inside another call, as in `x = disp(1)`.', 'More names stand in `[a, b] =` than it has outputs.'],
     ['Call it on a line of its own, or ask for fewer outputs.'],
     ['nargout', 'function']),
    (r'^Output argument "(\w+)"(?: \(and possibly others\))? not assigned a value in the execution with "([^"]+)"',
     'The function `<1>` came to its end without giving its output `<0>` a value.',
     ['It is given one only inside an `if`, a `switch` or a loop that did not run.', 'Its name in the first line of the function is written in another way than below.'],
     ['Give it a value at the top of the function, such as `<0> = [];`.'],
     ['function', 'nargout']),
    (r'^Unrecognized field name "(.+)"',
     'The structure has no field `<0>`.',
     ['The name is written in another way; capital letters count.', 'The field is put in only in a part of the program that did not run.'],
     ['`fieldnames` lists the fields, and `isfield(s, \'<0>\')` asks for one.'],
     ['fieldnames', 'isfield']),
    (r"^Unrecognized table variable name '(.+)'",
     'The table has no variable `<0>`.',
     ['The name is written in another way; capital letters count.', 'When the file was read, names that cannot be variable names were changed.'],
     ['`T.Properties.VariableNames` lists the names of the table `T`.'],
     ['table', 'readtable']),
    (r'^Dot indexing is not supported for variables of this type|because dot indexing is not supported',
     'A name after a dot is a field, and only structures, tables and objects have such. What stands before this dot is something else.',
     ['The variable was a structure and has been given another value since.', 'A function gave a number or a text where a structure was expected.'],
     ['Look at the class of the variable in the Workspace window, or give `class(x)`.'],
     ['struct', 'class']),
    (r'^Brace indexing is not supported for variables of this type|because brace indexing is not supported|brace indexing',
     '`{ }` takes out what is in a cell of a cell array. The variable is no cell array.',
     ['It is an ordinary array: its elements are taken by `( )`.'],
     ['Write `x(2)` in place of `x{2}`.'],
     ['cell', 'iscell']),
    (r"^Operator '(.+)' is not supported for operands of type '(cell)'",
     '`<0>` does not work on a cell array as a whole.',
     ['The cell array was meant to be opened first.'],
     ['Take out what is in a cell: `c{1}`.', 'For all cells: `cellfun`, or `cell2mat` when they hold numbers.'],
     ['cellfun', 'cell2mat']),
    (r"^Operator '(.+)' is not supported for operands of type '(struct)'",
     '`<0>` does not work on a structure as a whole.', [], ['Name the field that is meant: `s.value`.'], ['struct', 'structfun']),
    (r"^Operator '(.+)' is not supported for operands of type '(function_handle)'",
     '`<0>` does not work on a function, only on the values it gives.', ['The function was not called: `f` is the function, `f(x)` its value.'], ['Call it: `f(x) + g(x)`, or make a new one: `h = @(x) f(x) + g(x)`.'], ['function_handle', 'func2str']),
    (r"^Operator '(.+)' is not supported for operands of (?:type '(.+)'|these types)",
     '`<0>` is not made for values of this kind.', [], ['Convert them first, to `double` or `string`, say.'], ['class', 'double']),
    (r"^Function is not defined for '(\w+)' inputs",
     'The function takes numbers or text, and got a `<0>`.', ['A cell array is given where what it holds was meant.'], ['Take it out with `{ }`: `c{1}`, or `c{:}` for all of it.'], ['cell2mat', 'cellfun']),
    (r'^The specified key is not present in this container',
     'The map has nothing under that key.', ['The key is written in another way; capital letters and blanks count.'], ['Ask first: `isKey(m, key)`. `keys(m)` lists them all.'], ['containers.Map', 'isKey']),
    (r"^(?:Unable to find file or directory|Unable to find or open|Unable to find the file|Cannot find files or folders matching|The file|Unable to open file|Could not open file) '?([^']+)'?",
     'There is no file of that name in the current folder or on the path.',
     ['The file is on the computer, and has not been brought into PyLAB’s own folder yet.', 'The current folder is another one, or the name is written in another way.'],
     ['Drop the file on the Current Folder window, or press Import in the HOME tab. In Chrome and Edge, Open Folder… there works in a folder of the computer itself.', '`dir` lists what is there, and `cd` goes to another folder.'],
     ['dir', 'cd', 'exist']),
    (r'^Invalid file identifier',
     '`fopen` gives -1 when a file could not be opened, and nothing can be read from that.', ['The file is not in the current folder.', 'It has been closed already.'], ['See why: `[fid, msg] = fopen(name)`.'], ['fopen', 'dir']),
    (r'^Matrix must be square|^A is square',
     'This is defined for matrices with as many rows as columns.', ['`inv` was used to solve a system with more equations than unknowns.'], ['`x = A \\ b` solves such a system in the sense of least squares.'], ['mldivide', 'pinv']),
    (r'^Matrix must be positive definite',
     '`chol` needs a symmetric matrix whose eigenvalues are all greater than 0.', ['Rounding has made a covariance matrix a little unsymmetric, or an eigenvalue a little less than 0.'], ['Make it symmetric: `A = (A + A\')/2`, and look at `min(eig(A))`.', '`[R, flag] = chol(A)` tells instead of stopping.'], ['chol', 'eig']),
    (r'^Out of memory|^Requested .*exceeds',
     'There is no room for an array of that size. Everything has to go into the memory that a browser gives one page, which is 4 GB at most, and one array into half of it.',
     ['`zeros(n)` is `n` by `n`: a vector is `zeros(n, 1)`.', 'A column combined with a row gives a whole matrix: `(1:20000)\' + (1:20000)` takes 3 GB.', 'Large variables that are no longer needed are still there.'],
     ['Clear what is not needed: the Workspace window shows how large each variable is.', 'A number takes 8 bytes, as `single` 4 and as `uint8` 1; `sparse` keeps only what is not 0.', 'Work through the data in parts.'],
     ['whos', 'clear', 'sparse']),
    (r'^Maximum recursion limit',
     'A function called itself, or functions called each other, hundreds of times without coming back.',
     ['The case that should end it is missing, or never comes.', 'A program file has the name of a function that it calls, and so calls itself.'],
     ['Put the case that ends it first in the function: `if n <= 1, y = 1; return, end`.', 'Give the file a name of its own.'],
     ['function', 'return']),
    (r'^Unable to perform assignment because the (?:left and right sides|size of the left side)',
     'The place on the left and the value on the right hold different numbers of elements.',
     ['A whole row or a text is put into one element: `x(k) = v`.', 'The variable is larger from an earlier run.'],
     ['Give it a row: `x(k, :) = v`, or a cell, which takes anything: `x{k} = v`.', 'Begin with an array of the right size, `x = zeros(n, 3);`, or clear it before the loop.'],
     ['zeros', 'cell']),
    (r'Non-scalar in Uniform output, at index (\d+)',
     '`arrayfun` and `cellfun` put the results in an ordinary array, so the function must give one number or one true or false each time. For element <0> it gave something else.',
     ['The function gives a vector, a text or nothing.'],
     ['Add `\'UniformOutput\', false`: each result then gets a cell of its own.'],
     ['cellfun', 'arrayfun']),
    (r'^Integers can only be combined with integers of the same class',
     'Two integer classes do not mix, such as `int8` and `uint16`.', ['The numbers come from a file or a picture, which has its own class.'], ['Convert first: `double(a) + double(b)`.'], ['double', 'class']),
    (r'^Number of elements must not change',
     '`reshape` puts the same elements into another shape, so the new sizes multiplied must give as many as there are.', [], ['Leave one size open: `reshape(x, [], 3)`.'], ['reshape', 'numel']),
    (r'^Conversion to (\w+) from (\w+) is not possible',
     'A `<1>` cannot be made into a `<0>`.', ['The variable was made as one kind of array and gets a value of another kind.'], ['For a cell array, take out what it holds: `c{1}`, or `cell2mat(c)`.', 'To keep values of different kinds, use a cell array: `x{k} = v`.'], ['cell', 'cell2mat']),
    (r'must be convertible to logical scalar values',
     '`&&` and `||` take one true or false on each side.', ['One side is an array: a comparison of an array gives one answer for each element.', 'One side is empty.'], ['Make one answer of many: `all(x > 0)` or `any(x > 0)`.', 'For texts, compare with `strcmp(a, b)` or as strings, not with `==`.'], ['all', 'any', 'strcmp']),
    (r'^The function values at the interval endpoints must differ in sign',
     '`fzero` looks for the place where a function goes through 0, so it must be negative at one end of the interval and positive at the other.', ['The function only touches 0, or does not reach it there.', 'Both ends lie on the same side of the zero.'], ['Draw it first: `fplot(f, [a b])`.', 'Give one starting point in place of an interval.'], ['fzero', 'fplot', 'fminsearch']),
    (r'^Vectors must be the same length',
     'Each point needs an x and a y, so there must be as many of one as of the other.', ['One is an element shorter: after `diff`, or because the two were made from different ranges.'], ['Make x from y: `x = linspace(0, 1, numel(y))`.', 'After `diff`, leave one out: `plot(x(2:end), diff(y))`.'], ['numel', 'linspace', 'plot']),
    (r'^Expected one output from a curly brace or dot indexing expression, but there were (\d+) results',
     '`c{:}` and `s.name` give one value for each cell or each structure: <0> here, where one is needed.', ['The structure is an array with several elements.'], ['Choose one: `s(1).name`.', 'Put them all in one array: `[s.name]`, or in a cell array: `{s.name}`.'], ['struct', 'arrayfun']),
    (r"^Unrecognized (?:method, property, or field|property) '(.+)' for class '(.+)'",
     'An object of the class `<1>` has nothing called `<0>`.', ['The name is written in another way; capital letters count.'], ['`properties(x)` and `methods(x)` list what an object has.'], ['properties', 'methods']),
    (r'^Invalid or deleted object',
     'The figure, axes or line is gone.', ['Its window was closed, or `clf`, `cla` or a new `plot` took it away.'], ['Ask first: `isgraphics(h)`.'], ['isgraphics', 'hold']),
    (r'^Attempt to execute SCRIPT (\S+) as a function',
     '`<0>` is a script: it takes no inputs and gives nothing back.', ['A script has the name of the function that was meant.', 'A variable of that name was cleared.'], ['Call it by its name alone, or make a function of it: `function y = <0>(x)` as its first line.'], ['function', 'which']),
    (r'^Nonscalar arrays of function handles are not allowed',
     'Functions cannot stand side by side in `[ ]`.', [], ['Put them in a cell array: `f = {@sin, @cos}`, and call `f{2}(x)`.'], ['cell', 'cellfun']),
    (r'^The argument must be a string scalar or character vector|must be a string scalar or character vector|must be text',
     'A text is wanted here.', ['The quotes are missing around a name.', 'Several texts are given where one is wanted.'], ['Write it in quotes: `\'text\'` or `"text"`.', 'A number is made a text by `num2str` or `string`.'], ['num2str', 'string']),
    (r'must be numeric|must be a numeric|must be numeric or logical',
     'The function takes numbers, and got something else.', ['Digits read from a file or typed in quotes are a text: `\'3\'` is not 3.', 'The numbers are in a cell array or a table.'], ['Make numbers of a text with `str2double`.', 'Take them out of a cell array by `cell2mat(c)`, of a table by `T.Name`.'], ['str2double', 'cell2mat', 'class']),
    (r'^Input must be a cell array',
     'The function works on a cell array, and got an ordinary one.', [], ['Put a single value in braces, `{x}`; an array becomes cells by `num2cell(x)`.'], ['num2cell', 'iscell']),
    (r"^Could not recognize the date/time format",
     'The text is not written in a way that is known for dates.', [], ['Say how it is written: `datetime(\'24/12/2026\', \'InputFormat\', \'dd/MM/yyyy\')`.'], ['datetime']),
    (r"^Invalid (?:interpolation )?method '|^Unknown method '|is not an option of|^Invalid option '",
     'The function has no option or method of that name.', ['It is written in another way.'], ['The help of the function lists those there are.'], []),
    (r'^Operating system commands are not available here',
     'A web page has no operating system to give commands to.', [], ['PyLAB’s own files are handled by `dir`, `cd`, `copyfile`, `movefile`, `mkdir` and `delete`, in the Command Window and in programs.'], ['dir', 'copyfile', 'delete']),
    (r'^Functions are defined in program files',
     'In the Command Window only a function handle can be made, such as `f = @(x) x.^2`. Other functions stand in files.', [], ['Press New and Function in the EDITOR tab, and save the file under the name of the function.'], ['function', 'function_handle']),
    (r'^Internal error',
     'This is a fault in PyLAB, not in your program: the function met something it is not made for.',
     [], ['Try another way to the same result: another function, or the values as an ordinary matrix of class double.', 'Copy the details below if you want to report it.'], []),
    # a text that cannot be read as a program
    (r'^Invalid use of operator',
     'A sign stands where none can.', ['`=` gives a variable a value. To compare, write `==`: `if x == 3`.', 'Two signs follow each other, or one is left over.'], ['Look at the place of the arrow.'], ['eq', 'if']),
    (r'At least one END is missing',
     'Each `if`, `for`, `while`, `switch`, `try` and `function` begins something that `end` ends, and one `end` is missing.', [], ['In the Editor, `Smart Indent` shows by the indentation where it is.', 'In the Command Window, Shift+Enter goes to a new line without running what is written.'], ['end', 'for', 'if']),
    (r'^(?:Character vector|String) is not terminated properly',
     'A text begins with a quote, and the quote that ends it is missing on the line.', ['An apostrophe inside `\' \'` ends the text.'], ['Write an apostrophe inside `\' \'` twice, `\'it\'\'s\'`, or use `"it\'s"`.'], ['string', 'char']),
    (r'Check for missing multiplication operator',
     'Something follows here that does not go on with what stands before it.', ['A `*` is left out: `2x` is written `2*x`, and `(a)(b)` is `(a)*(b)`.', 'An array is indexed where it is made: `[1 2 3](2)`. Give it a name first.', 'Parentheses do not match.'], ['Look at the place of the arrow.'], ['mtimes', 'times']),
    (r'check for mismatched delimiters|mismatched delimiters',
     'A parenthesis, bracket or brace that is opened here is not closed, or is closed by another kind.', [], ['Count them from the place of the arrow. In the Editor, the partner of the one at the caret is marked.'], []),
    (r'^Invalid expression|Illegal use of reserved keyword',
     'The line cannot be read as a statement.', ['Something is missing at its end: a number or a name after the last sign.', 'One of the language’s own words, such as `end` or `for`, stands where a name should.'], ['Look at the place of the arrow.'], ['iskeyword']),
]

_READY = []


def _fill(text, groups):
    """<0> and <1> by what the message said."""
    for k, g in enumerate(groups):
        text = text.replace(f'<{k}>', g)
    return text


def words(message):
    """(what, why, do, see) for a message, or None."""
    if not _READY:
        _READY.extend((re.compile(w[0], re.M), w) for w in WORDS)
    for rx, w in _READY:
        m = rx.search(message)
        if m:
            g = [x for x in m.groups() if x is not None]
            return _fill(w[1], g), [_fill(s, g) for s in w[2]], [_fill(s, g) for s in w[3]], list(w[4])
    return None


def explain(n):
    """What there is to say of the error with that number; None when it is no longer kept."""
    rec = next((r for r in KEPT if r['n'] == n), None)
    if rec is None:
        return None
    out = {k: rec[k] for k in ('n', 'message', 'name', 'path', 'line', 'source', 'vars', 'found', 'internal')}
    got = words(rec['message']) if not rec['own'] else None
    if rec['own']:
        where = f'{rec["name"]}, line {rec["line"]}' if rec['name'] else ''
        got = ('The program stopped itself here' + (f' ({where})' if where else '') + ' with `error`: the text is its own.', [],
               ['Look at what the program checks just before that line.'] if where else [], ['error'])
    if got is None:
        fn = rec['fn']
        got = (f'`{fn}` cannot work with what it was given here.' if fn else '', [],
               [f'Compare the inputs with what the help of `{fn}` says that it takes.'] if fn else ['Give the line a part at a time in the Command Window, to see which part it is.'], [])
    what, why, do, see = got
    fn = rec['fn']
    if fn and fn in R.BUILTINS and fn not in see:
        see = [fn] + see
    out.update(what=what, why=why, do=do, see=[s for s in see if s in R.BUILTINS or s in _LANGUAGE])
    return out


# words of the language that have a page of their own in Help
_LANGUAGE = {'end', 'for', 'if', 'function', 'return', 'arguments', 'function_handle', 'while', 'switch', 'try'}
