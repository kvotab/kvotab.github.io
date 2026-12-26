"""The names in a program's text: what the one at a place is, and everywhere
that same name is used, for the Editor (which marks its uses, and gives it
another name).

A name means what it does when the program runs here: a variable belongs to
its function, or to the script; a nested function has the variables of the one
it is in but for its own inputs and outputs; an anonymous function's inputs
are its own; a global one is the same in every function that declares it; and
a function of the file is one wherever no variable hides it. Fields, the names
of arguments (f(Name=1)), texts and comments are none of these. In a class
file the methods are looked at one by one, and what the class itself names
(its methods and properties) is left alone.

Places are offsets as the page counts them, where a character beyond the
first 65,536 is two.
"""
import re

from .lexer import tokenize, _ends_value
from .parser import parse, assigned_names, Anon, ArgDecl, Global
from .codecheck import walk, _packages, _Scope
from .values import MError
from . import runtime as R

_NAME = re.compile(r'[A-Za-z]\w*')
_TELLS = ('clear', 'clearvars', 'syms')        # commands whose words are the names of variables
_SET = ('varargin', 'varargout', 'ans')        # variables whose name is given by the language
_HEADS = frozenset('ans nargin nargout py matlab meta com org java javax'.split())
_KEPT = []                                     # the texts looked at last, with what was found: [(text, Text)]


class _Fn:
    """A function of the text, or the script (f None): its names, and which functions it is in and has in it."""

    def __init__(self, f, body, above=None):
        self.f = f
        self.above = above
        self.subs = []
        self.first, self.last = (f.line, f.endline or f.line) if f else (0, 0)
        self.own = {n for n in [*(f.params or []), *(f.outs or [])] if n != '~'} if f else set()
        sc = _Scope(body)
        self.sets = set(sc.sets)
        self.shared = set()                    # its global names
        self.names = set()                     # every name in it (filled from the text)
        for node in sc.nodes:
            if isinstance(node, Global) and not node.persistent:
                self.shared.update(node.names)
        if f:
            self.own.update(d.name for d in walk(f.argspec) if isinstance(d, ArgDecl) and d.name)
            for s in f.subs or []:
                self.subs.append(_Fn(s, s.body, self))

    def all(self):
        yield self
        for s in self.subs:
            yield from s.all()

    def group(self, name):
        """Itself, and the functions in it that have this name of its."""
        yield self
        for s in self.subs:
            if name not in s.own:
                yield from s.group(name)

    def home(self, name):
        """The function whose variable this name in it is: itself, or one that it is in and that has the name too."""
        o = a = self
        while name not in a.own and a.above:
            a = a.above
            if name in a.own or name in a.names:
                o = a
        return o

    def has(self, name):
        return any(name in s.own or name in s.sets for s in self.group(name))


class _Unit:
    """A text read by itself: a whole file, or one method of a class."""

    def __init__(self, src, base=0, method=False):
        self.base = base
        self.method = method
        known = assigned_names(src)
        prog = parse(src, lambda n: n in known, 'file')
        self.script = _Fn(None, prog.body)
        self.tops = [_Fn(f, f.body) for f in prog.funcs]
        self.fns = [x for t in self.tops for x in t.all()]
        self.functions = {x.f.name for x in self.fns if x.above or not method}
        self.main = prog.funcs[0].name if prog.kind == 'function' and prog.funcs and not method else ''
        nodes = [prog.body] + [f.f.body for f in self.fns] + [f.f.argspec for f in self.fns]
        self.anons = sorted((n.at[0], n.at[1], frozenset(n.params)) for b in nodes for n in walk(b) if isinstance(n, Anon) and n.at)
        self.at = []           # (from, to, name, what, line): what is '' (a name), 'def', 'handle', 'command' or 'word'
        self.texts = []        # (text, line) of its texts and the words of its commands
        self._read(tokenize(src, lambda n: n in known), src)

    def owner(self, line):
        """The function a line is in: of those around it the one that begins last."""
        o = self.script
        for f in self.fns:
            if f.first <= line <= f.last and (o.f is None or f.first >= o.first):
                o = f
        return o

    def _read(self, toks, src):
        calls = []             # for each bracket that is open: whether it holds a call's arguments
        header = 0             # in a function's first line: 1 before its name, 2 after it
        for k, t in enumerate(toks):
            before = toks[k - 1] if k else None
            if t.k == 'op':
                if t.v in ('(', '[', '{'):
                    calls.append(t.v == '(' and _ends_value(before) and header == 0)
                    if header and t.v == '(':
                        header = 2
                elif t.v in (')', ']', '}') and calls:
                    calls.pop()
            elif t.k == 'nl':
                header = 0
            elif t.k == 'kw' and t.v == 'function':
                header = 1
            elif t.k in ('str', 'dstr'):
                self.texts.append((str(t.v), t.line))
            elif t.k == 'cmd':
                word, args = t.v
                self._add(t.pos, t.pos + len(word), word, 'command', t.line)
                if word in _TELLS:
                    for m in _NAME.finditer(src, t.pos + len(word), t.end):
                        if not re.match(r'[\w.*]', src[m.start() - 1]) and src[m.start() - 1] != '-' and src[m.end():m.end() + 1] != '*':
                            self._add(m.start(), m.end(), m.group(), 'word', t.line)
                else:
                    self.texts.extend((str(a), t.line) for a in args or [])
            elif t.k == 'id':
                after = toks[k + 1] if k + 1 < len(toks) else None
                sign = after.v if after is not None and after.k == 'op' else None
                if before is not None and before.k == 'op' and before.v in ('.', '?'):
                    continue                                               # a field; the class of ?Name
                if sign == '=' and calls and calls[-1]:
                    continue                                               # the name of an argument
                what = ''
                if before is not None and before.k == 'op' and before.v == '@':
                    what = 'handle'
                elif header == 1 and sign not in ('=', ',') and not calls:
                    what = 'def' if sign != '.' else 'other'
                    header = 2
                if what != 'other':
                    self._add(t.pos, t.end, t.v, what, t.line)

    def _add(self, a, b, name, what, line):
        self.at.append((a, b, name, what, line))
        if what not in ('def', 'command'):
            self.owner(line).names.add(name)

    def means(self, x):
        """What a name in it is: ('inner', an anonymous function), ('variable', a function), ('global', name) or
        ('function', name); None when it is none of this text's."""
        a, _, name, what, line = x
        if what == 'def' or (what in ('handle', 'command') and name in self.functions):
            return ('function', name) if name in self.functions else None
        if what in ('handle', 'command'):
            return None
        if what == '':
            around = [r for r in self.anons if r[0] <= a < r[1] and name in r[2]]
            if around:
                return ('inner', max(around))
        home = self.owner(line).home(name)
        if home.has(name):
            return ('global', name) if any(name in s.shared for s in home.group(name)) else ('variable', home)
        if name in self.functions:
            return ('function', name)
        if _of_others(name):
            return None
        return ('variable', home)              # (nothing here sets it: it comes from the workspace, or is a mistake)


class Text:
    """A whole text, read once."""

    def __init__(self, text):
        from . import classdef as CD
        self.units = []
        if CD.is_classdef(text):
            lines = [0]
            for ln in text.split('\n'):
                lines.append(lines[-1] + len(ln) + 1)
            for _, part, _, line in CD.parse(text).methods:
                at = text.find(part, lines[line - 1]) if part and 0 < line <= len(lines) else -1
                if at >= 0:
                    u = _Unit(part, at, True)
                    u.line = line
                    self.units.append(u)
        else:
            self.units.append(_Unit(text))

    def find(self, pos):
        """The name that a place is in or beside, and the text it is of."""
        for u in self.units:
            for x in u.at:
                if x[0] <= pos - u.base <= x[1]:
                    return u, x
        return None, None


def _read(text):
    for k, (t, got) in enumerate(_KEPT):
        if t == text:
            _KEPT.insert(0, _KEPT.pop(k))
            return got
    got = Text(text)
    _KEPT.insert(0, (text, got))
    del _KEPT[3:]
    return got


def _of_others(name):
    """Whether a name that no variable here has is that of a function, a file, or a package (the first word of pkg.name)."""
    return (name in R.BUILTINS or name in _HEADS or R.find_file(name) is not None
            or any(n.startswith(name + '.') for n in R.BUILTINS) or name in _packages())


def _outside(text):
    """The places of the characters that the page counts as two."""
    return [k for k, c in enumerate(text) if ord(c) > 0xFFFF]


def uses(text, pos):
    """The name at a place of a text: {'name', 'kind': 'variable', 'global' or 'function', 'where', 'spans': [[from, to],
    ...], 'taken': the other names there, 'texts': the lines where a text says the same, 'main': whether it is the file's first
    function, 'fixed': whether the language gives the name}; {'name', 'kind': 'other'} for one that is no name of this text's; {'error', 'line'} when the text cannot be read; None where no name is."""
    wide = _outside(text)
    if wide:
        for k in wide:
            if k < pos:
                pos -= 1
    try:
        u, x = _read(text).find(pos)
    except MError as e:
        return {'error': e.message, 'line': getattr(e, 'line', None) or 1}
    if x is None:
        return None
    name, means = x[2], u.means(x)
    if means is None:
        return {'name': name, 'kind': 'other'}
    kind, of = means
    same = [y for y in u.at if y[2] == name and u.means(y) == means]
    if kind == 'function':
        within, where = None, 'in this file'
    elif kind == 'global':
        within = [s for f in [u.script, *u.fns] if name in f.shared for s in f.home(name).group(name)]
        where = 'in this file'
    elif kind == 'inner':
        within, where = None, 'in this anonymous function'
    else:
        within = list(of.group(name))
        where = f'in the function {of.f.name}' if of.f else 'in the script'
    if kind == 'inner':
        taken = {y[2] for y in u.at if of[0] <= y[0] < of[1]}
        lines = ()
    elif within is None:
        taken = {y[2] for y in u.at}
        lines = [ln for t, ln in u.texts if re.search(r'(?<!\w)' + re.escape(name) + r'(?!\w)', t)]
    else:
        taken = set().union(*(s.names for s in within)) | {n for s in within for n in s.own}
        lines = [ln for t, ln in u.texts if t == name and u.owner(ln) in within]
    first = getattr(u, 'line', 1) - 1

    def at(k):
        k += u.base
        return k + sum(1 for w in wide if w < k) if wide else k
    return {'name': name, 'kind': 'variable' if kind == 'inner' else kind, 'where': where, 'main': kind == 'function' and name == u.main, 'fixed': name in _SET,
            'spans': [[at(y[0]), at(y[1])] for y in same], 'taken': sorted(taken - {name}), 'texts': sorted({ln + first for ln in lines})}
