"""The code checker: what checkcode reports for a file, and what the Editor
marks in the text while it is written.

Mistakes the parser finds come alone (there is no tree to look at then).
Otherwise, for scripts and functions alike: names that nothing sets and no
function has, with the nearest name that is one; lines that are never
reached; texts compared with ==; local functions that nothing calls. In
functions also values never used, inputs never read, outputs never set and
results shown for want of a semicolon. Everything but a mistake is a
"might": a program may set variables the checker cannot see (eval, load,
assignin), and then it does not guess about names.
"""
import os
import re

from .values import MError
from . import runtime as R

# statements that show nothing though they end without a semicolon
_QUIET = frozenset('disp display fprintf printf error warning assert plot hold figure close clc clear title xlabel ylabel zlabel legend axis grid drawnow pause print fclose set subplot'.split())
# functions that set, clear or look up variables by name: what is set is not to be seen in the text then
_BY_NAME = frozenset('eval evalin evalc assignin load who whos save exist run clear clearvars import uiimport'.split())
# names every function has, and the first parts of names with dots
_ALWAYS = frozenset('ans nargin nargout varargin varargout end py matlab containers parallel this obj self'.split())
# what callbacks and methods are given whether they use it or not
_GIVEN = frozenset('~ varargin app obj this self src source hObject handles event evt eventdata eventData callbackdata'.split())


def walk(x):
    """Every node and statement under x (the parser's objects, lists and tuples)."""
    from .parser import Node, Stmt, Func, Program, ArgDecl
    kinds = (Node, Stmt, Func, Program, ArgDecl)
    stack = [x]
    while stack:
        o = stack.pop()
        if isinstance(o, (list, tuple)):
            stack.extend(reversed(o))
            continue
        if isinstance(o, dict):
            stack.extend(o.values())
            continue
        if not isinstance(o, kinds):
            continue
        yield o
        for cls in type(o).__mro__:
            for k in getattr(cls, '__slots__', ()):
                if k in ('line', 'parent'):
                    continue
                v = getattr(o, k, None)
                if isinstance(v, kinds + (list, tuple, dict)):
                    stack.append(v)


def _col(text_lines, line, name):
    if 0 < line <= len(text_lines) and name:
        m = re.search(r'(?<![\w.])' + re.escape(name) + r'(?!\w)', text_lines[line - 1])
        if m:
            return [m.start() + 1, m.end()]
    return [1, 1]


def _statement_cols(text_lines, line):
    """A line's code without its indentation: [first, last] (1-based)."""
    if 0 < line <= len(text_lines):
        t = text_lines[line - 1]
        return [len(t) - len(t.lstrip()) + 1, max(len(t.rstrip()), 1)]
    return [1, 1]


class _Scope:
    """What a function's (or a script's) own text says of its names."""

    def __init__(self, body):
        from .parser import Assign, Id, Index, Field, For, Global, Anon, Cmd, FHandle, Try
        self.nodes = list(walk(body))
        self.assigned = {}       # name -> the first line that gives it a value as a whole
        self.sets = set()        # names given a value, whole or in part, or made by a statement
        self.reads = set()       # names read
        self.used = []           # (name, line) of every name read as code
        self.anon = set()        # names of anonymous functions' own inputs
        lhs = set()
        for node in self.nodes:
            if isinstance(node, Assign):
                for t in node.lhs:
                    if isinstance(t, Id):
                        self.assigned.setdefault(t.name, node.line)
                        self.sets.add(t.name)
                        lhs.add(id(t))
                    else:
                        base = t
                        while isinstance(base, (Index, Field)):
                            base = base.base
                        if isinstance(base, Id):
                            self.sets.add(base.name)
                            self.reads.add(base.name)    # an element changed keeps the rest
            elif isinstance(node, For) and isinstance(node.var, Id):
                self.sets.add(node.var.name)
                lhs.add(id(node.var))
            elif isinstance(node, Global):
                self.reads.update(node.names)
                self.sets.update(node.names)
            elif isinstance(node, Try) and node.var:
                self.sets.add(node.var if isinstance(node.var, str) else getattr(node.var, 'name', ''))
            elif isinstance(node, Cmd):
                self.reads.add(node.name)
                words = [w for a in node.args or [] for w in re.findall(r'[A-Za-z]\w*', str(a))]
                self.reads.update(words)
                if node.name == 'syms':
                    self.sets.update(words)
            elif isinstance(node, Anon):
                self.anon.update(p for p in node.params or [] if isinstance(p, str))
                self.reads.update(re.findall(r'[A-Za-z]\w*', node.text or ''))
            elif isinstance(node, FHandle):
                self.reads.add(str(node.name).split('.')[0])
        for node in self.nodes:
            if isinstance(node, Id) and id(node) not in lhs:
                self.reads.add(node.name)
                self.used.append((node.name, getattr(node, 'line', None)))
        self.by_name = bool(self.reads & _BY_NAME)


def _blocks(body):
    """Every list of statements in a body: itself, and the blocks in it."""
    from .parser import If, For, While, Switch, Try
    stack = [body or []]
    while stack:
        b = stack.pop()
        yield b
        for s in b:
            if isinstance(s, If):
                stack.extend(c[1] for c in s.clauses if isinstance(c, (tuple, list)) and c[1])
                if s.els:
                    stack.append(s.els)
            elif isinstance(s, (For, While)):
                stack.append(s.body or [])
            elif isinstance(s, Switch):
                stack.extend(c[1] for c in s.cases if isinstance(c, (tuple, list)) and c[1])
                if s.other:
                    stack.append(s.other)
            elif isinstance(s, Try):
                stack.append(s.body or [])
                if s.cbody:
                    stack.append(s.cbody)


def _call_like(e):
    """An expression statement that is a call (which may print nothing): a name, or name(...) of a function."""
    from .parser import Id, Index
    return isinstance(e, Id) or (isinstance(e, Index) and isinstance(e.base, Id))


def _ends_run(s):
    """The word a statement ends its block with (return, break, continue, error), or None."""
    from .parser import Return, Break, Continue, ExprS, Index, Id
    if isinstance(s, Return):
        return 'return'
    if isinstance(s, Break):
        return 'break'
    if isinstance(s, Continue):
        return 'continue'
    if isinstance(s, ExprS) and isinstance(s.e, Index) and isinstance(s.e.base, Id) and s.e.base.name in ('error', 'rethrow') and not s.e.brace:
        return s.e.base.name
    return None


def _is_script(path):
    """Whether a program file is a script (its first code is neither a function nor a class)."""
    try:
        text = R.read_source(path, 40000)
    except OSError:
        return False
    for line in text.split('\n'):
        t = line.strip()
        if t and not t.startswith('%'):
            return not re.match(r'(function|classdef)\b', t)
    return True


def _packages():
    out = set()
    for d in R.search_dirs():
        try:
            out.update(n[1:] for n in os.listdir(d) if n[:1] in '+@')
        except OSError:
            pass
    return out


def nearest(name, names):
    """The one of names that name is most likely a slip of, or None: a letter wrong, missing or too many."""
    import difflib
    low = name.lower()
    near = [n for n in names if n != name and abs(len(n) - len(name)) <= 2 and (n[:1].lower() == low[:1] or n.lower() == low) and '.' not in n]
    same = [n for n in near if n.lower() == low]
    if same:
        return same[0]
    if len(name) < 4:
        return None
    got = difflib.get_close_matches(name, near, n=1, cutoff=0.82)
    return got[0] if got else None


def check_text(text, fname='', workspace=()):
    """(line, [col0, col1], id, message) for each thing found; workspace: names a script may take from there."""
    return [m[:4] for m in findings(text, fname, workspace)]


def findings(text, fname='', workspace=()):
    """As check_text, each with what would put it right: None, ';' (a semicolon after the statement) or a name to
    write in the place of the one marked."""
    from .parser import parse, assigned_names, Assign, ExprS, Id, Bin, Chr, Index, Field
    from . import classdef as CD
    msgs = []
    lines = text.split('\n')
    src = text
    try:
        is_class = CD.is_classdef(text)
        if is_class:
            sp = CD.parse(text)
            src, _ = CD.methods_text(sp, sp.name)
        names = assigned_names(src)
        prog = parse(src, lambda n: n in names, 'file')
    except MError as e:
        line = getattr(e, 'line', 1) or 1
        pos = getattr(e, 'pos', None)
        col = [1, 1]
        if pos is not None:
            start = sum(len(x) + 1 for x in src.split('\n')[:line - 1])
            c = max(pos - start, 0) + 1
            col = [c, c]
        return [(line, col, 'SYNTAX', 'Parse error: ' + e.message, None)]

    def say(line, col, ident, message, fix=None):
        msgs.append((line, col, ident, message, fix))

    funcs = []       # (function, the one around it or None)
    stack = [(f, None) for f in prog.funcs]
    while stack:
        f, outer = stack.pop()
        funcs.append((f, outer))
        stack.extend((g, f) for g in f.subs or [])
    if prog.kind == 'function' and prog.funcs and fname and prog.funcs[0].name != fname and not is_class:
        f0 = prog.funcs[0]
        say(f0.line, _col(lines, f0.line, f0.name), 'FNDEF', f"The function name '{f0.name}' should match the file name '{fname}'.")
    scopes = {id(f): _Scope(f.body) for f, _ in funcs}
    parent = {id(f): outer for f, outer in funcs}
    for f, _ in funcs:
        sc = scopes[id(f)]
        nested = set()
        for sub in f.subs or []:
            for node in walk(sub):
                if isinstance(node, Id):
                    nested.add(node.name)
        outs = [o for o in (f.outs or []) if o not in ('varargout',)]
        if not sc.by_name:
            for name, ln in sorted(sc.assigned.items(), key=lambda x: x[1]):
                if name not in sc.reads and name not in outs and name not in nested and name != 'ans' and not parent[id(f)]:
                    say(ln, _col(lines, ln, name), 'NASGU', f"The value assigned to variable '{name}' might be unused.")
            for p in f.params or []:
                if p not in _GIVEN and not (is_class and p == f.params[0]) and p not in sc.reads and p not in nested:
                    say(f.line, _col(lines, f.line, p), 'INUSD', f"Input argument '{p}' might be unused.")
        for o in outs:
            if o not in sc.sets and not (sc.by_name and 'eval' in sc.reads) and o not in nested and o not in (f.params or []):
                say(f.line, _col(lines, f.line, o), 'STOUT', f"Output argument '{o}' might not be set.")
        for block in _blocks(f.body):
            for node in block:
                if isinstance(node, Assign) and node.show:
                    t = node.lhs[0]
                    while isinstance(t, (Index, Field)):       # x(2) = … and x.f = … are marked at x
                        t = t.base
                    nm = t.name if isinstance(t, Id) else ''
                    say(node.line, _col(lines, node.line, nm), 'NOPRT', 'Terminate statement with semicolon to suppress output (in functions).', ';')
                elif isinstance(node, ExprS) and node.show and not _call_like(node.e):
                    say(node.line, _statement_cols(lines, node.line), 'NOPRT', 'Terminate statement with semicolon to suppress output (in functions).', ';')
    bodies = [(prog.body, None)] + [(f.body, f) for f, _ in funcs]
    for body, f in bodies:
        # lines never reached, texts compared by ==
        for block in _blocks(body):
            for k, s in enumerate(block[:-1]):
                w = _ends_run(s)
                if w:
                    ln = block[k + 1].line
                    col = _statement_cols(lines, ln)
                    if ln == s.line:       # what follows the word on its own line
                        m = re.search(r'\b' + w + r'\b[^,;]*[,;]\s*', lines[ln - 1][col[0] - 1:])
                        if m:
                            col = [col[0] + m.end(), col[1]]
                    say(ln, col, 'UNRCH', f'This is never reached: {w} comes before it.')
                    break
        for node in walk(body):
            if isinstance(node, Bin) and node.op in ('==', '~=') and any(isinstance(x, Chr) and len(x.v) > 1 for x in (node.a, node.b)):
                ln = getattr(node, 'line', None) or 0
                at = lines[ln - 1].find(node.op) if 0 < ln <= len(lines) else -1
                say(ln or 1, [at + 1, at + 2] if at >= 0 else [1, 1], 'STRCM', f'{node.op} compares texts letter by letter and fails where their lengths differ: strcmp compares them whole.')
    if not is_class:
        _unknown_names(prog, funcs, scopes, parent, names, workspace, lines, say)
        _unused_functions(prog, funcs, scopes, lines, text, say)
    msgs.sort(key=lambda m: (m[0], m[1][0]))
    return msgs


def _unknown_names(prog, funcs, scopes, parent, assigned, workspace, lines, say):
    """Names that nothing in the file sets and that no function, file, class or package has."""
    from .parser import Id
    local = {f.name for f, _ in funcs}
    dotted = {n.split('.')[0] for n in R.BUILTINS if '.' in n}
    base = _ALWAYS | local | dotted | _packages()
    files = {}

    def file_kind(n):
        if n not in files:
            p = R.find_file(n)
            files[n] = None if p is None else 'script' if _is_script(p) else 'function'
        return files[n]

    seen = 0
    script = _Scope(prog.body) if prog.body else None
    todo = [(f, scopes[id(f)]) for f, _ in funcs] + ([(None, script)] if script else [])
    for f, sc in todo:
        known = set(base)
        by_name = sc.by_name
        g = f
        while g is not None:       # a nested function has the names of those around it, and they its
            known.update(g.params or [], g.outs or [], scopes[id(g)].sets)
            by_name = by_name or scopes[id(g)].by_name
            for sub in g.subs or []:
                known.update(scopes[id(sub)].sets)
            g = parent[id(g)]
        if f is None:
            known.update(sc.sets, assigned, workspace)
        known.update(sc.anon)
        # (a script it runs may set anything)
        if by_name or any(file_kind(n) == 'script' for n in {n for n, _ in sc.used} | sc.reads if n not in known and n not in R.BUILTINS):
            continue
        told = set()
        for name, ln in sc.used:
            if name in known or name in R.BUILTINS or name in told or file_kind(name):
                continue
            told.add(name)
            seen += 1
            if seen > 60:
                return
            if not ln:
                ln = next((k + 1 for k, t in enumerate(lines) if re.search(r'(?<![\w.])' + re.escape(name) + r'(?!\w)', t.split('%')[0])), 1)
            own = [n for n in known if n not in _ALWAYS]
            like = (nearest(name, own) or nearest(name, R.BUILTINS)) if seen <= 12 else None
            say(ln, _col(lines, ln, name), 'UNDEF', f"'{name}' is not set here, and no function or file has that name." + (f' Did you mean {like}?' if like else ''), like)


def _unused_functions(prog, funcs, scopes, lines, text, say):
    """Local functions that nothing in the file calls, takes a handle to or names in a text (a callback's)."""
    own = prog.funcs if prog.kind != 'function' else prog.funcs[1:]
    if not own:
        return
    texts = ' '.join(a or b for a, b in re.findall(r"'([^'\n]*)'|\"([^\"\n]*)\"", text))
    readers = {}             # name -> the functions that read it (None: the script itself)
    for name in _Scope(prog.body).reads if prog.body else ():
        readers.setdefault(name, []).append(None)
    for f, _ in funcs:
        for name in scopes[id(f)].reads:
            readers.setdefault(name, []).append(f)
    for g in own:
        if all(f is g for f in readers.get(g.name, ())) and not re.search(r'(?<!\w)' + re.escape(g.name) + r'(?!\w)', texts):
            say(g.line, _col(lines, g.line, g.name), 'UNFCN', f"Nothing in this file calls the function '{g.name}'.")
