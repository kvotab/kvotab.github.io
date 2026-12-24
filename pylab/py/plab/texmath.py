"""TeX formulas as MathML, which browsers draw themselves: for the formulas
in a published program's text ($...$ and $$...$$).

The part of TeX people write in a line of text: letters and numbers, ^ and
_, \\frac and \\sqrt, sums and integrals with their limits, Greek letters and
the common symbols, \\left and \\right, accents, \\text and \\mathbf, and
matrices (matrix, pmatrix, bmatrix, vmatrix, cases, aligned). A command that
is not known is written as it stands, so that nothing of a formula is lost.
"""
import re
from html import escape

GREEK = {n: c for n, c in zip(
    'alpha beta gamma delta epsilon zeta eta theta iota kappa lambda mu nu xi pi rho sigma tau upsilon phi chi psi omega'.split(),
    'αβγδϵζηθικλμνξπρστυϕχψω')}
GREEK.update({n: c for n, c in zip('Gamma Delta Theta Lambda Xi Pi Sigma Upsilon Phi Psi Omega'.split(), 'ΓΔΘΛΞΠΣΥΦΨΩ')})
GREEK.update(varepsilon='ε', vartheta='ϑ', varphi='φ', varrho='ϱ', varsigma='ς', varpi='ϖ')
LETTERS = {'infty': '∞', 'partial': '∂', 'nabla': '∇', 'hbar': 'ℏ', 'ell': 'ℓ', 'Re': 'ℜ', 'Im': 'ℑ', 'emptyset': '∅', 'aleph': 'ℵ', 'prime': '′', 'degree': '°'}
OPS = {'cdot': '⋅', 'times': '×', 'div': '÷', 'pm': '±', 'mp': '∓', 'ast': '∗', 'circ': '∘', 'bullet': '∙', 'oplus': '⊕', 'otimes': '⊗',
       'le': '≤', 'leq': '≤', 'ge': '≥', 'geq': '≥', 'ne': '≠', 'neq': '≠', 'approx': '≈', 'equiv': '≡', 'sim': '∼', 'simeq': '≃', 'cong': '≅', 'propto': '∝',
       'll': '≪', 'gg': '≫', 'in': '∈', 'notin': '∉', 'ni': '∋', 'subset': '⊂', 'subseteq': '⊆', 'supset': '⊃', 'supseteq': '⊇', 'cup': '∪', 'cap': '∩',
       'setminus': '∖', 'forall': '∀', 'exists': '∃', 'neg': '¬', 'land': '∧', 'wedge': '∧', 'lor': '∨', 'vee': '∨', 'to': '→', 'rightarrow': '→', 'leftarrow': '←',
       'Rightarrow': '⇒', 'Leftarrow': '⇐', 'leftrightarrow': '↔', 'Leftrightarrow': '⇔', 'iff': '⇔', 'mapsto': '↦', 'uparrow': '↑', 'downarrow': '↓',
       'ldots': '…', 'dots': '…', 'cdots': '⋯', 'vdots': '⋮', 'ddots': '⋱', 'mid': '|', 'parallel': '∥', 'perp': '⊥', 'angle': '∠',
       'langle': '⟨', 'rangle': '⟩', 'lfloor': '⌊', 'rfloor': '⌋', 'lceil': '⌈', 'rceil': '⌉', '{': '{', '}': '}', '|': '‖', '%': '%', '#': '#', '&': '&', '$': '$', '_': '_'}
BIG = {'sum': '∑', 'prod': '∏', 'coprod': '∐', 'int': '∫', 'iint': '∬', 'iiint': '∭', 'oint': '∮', 'bigcup': '⋃', 'bigcap': '⋂', 'bigoplus': '⨁', 'bigotimes': '⨂'}
FUNCS = frozenset('sin cos tan cot sec csc arcsin arccos arctan sinh cosh tanh coth log ln lg exp max min sup inf lim limsup liminf det dim ker arg deg gcd Pr'.split())
UNDER = frozenset('lim max min sup inf limsup liminf det gcd Pr'.split())
ACCENTS = {'hat': '^', 'widehat': '^', 'bar': '¯', 'overline': '¯', 'tilde': '~', 'widetilde': '~', 'vec': '→', 'dot': '˙', 'ddot': '¨'}
SPACES = {',': 0.167, ':': 0.222, ';': 0.278, '!': -0.167, ' ': 0.25, 'quad': 1, 'qquad': 2}
STYLES = {'mathbf': 'bold', 'boldsymbol': 'bold-italic', 'mathbb': 'double-struck', 'mathcal': 'script', 'mathfrak': 'fraktur', 'mathsf': 'sans-serif', 'mathtt': 'monospace'}
FENCES = {'pmatrix': '()', 'bmatrix': '[]', 'vmatrix': '||', 'Vmatrix': '‖‖', 'Bmatrix': '{}', 'cases': '{ '}
_TOKEN = re.compile(r'\\([A-Za-z]+|.)|(\d+(?:\.\d+)?|\.\d+)|(\s+)|(.)', re.S)


def _mo(c, **attrs):
    return '<mo' + ''.join(f' {k}="{v}"' for k, v in attrs.items()) + f'>{escape(c)}</mo>'


class _Tex:
    def __init__(self, text, display):
        self.t = [(('cmd', m.group(1)) if m.group(1) else ('num', m.group(2)) if m.group(2) else ('sp', ' ') if m.group(3) else ('ch', m.group(4)))
                  for m in _TOKEN.finditer(text)]
        self.i = 0
        self.display = display

    def peek(self):
        while self.i < len(self.t) and self.t[self.i][0] == 'sp':
            self.i += 1
        return self.t[self.i] if self.i < len(self.t) else (None, None)

    def next(self):
        k = self.peek()
        self.i += 1
        return k

    def row(self, stop=()):
        """What stands up to one of stop (not taken), as one string of elements."""
        out = []
        while True:
            k = self.peek()
            if k[0] is None or k in stop:
                return ''.join(out)
            out.append(self.scripted())

    def group(self):
        """An argument: { ... }, or the one thing that comes next."""
        if self.peek() == ('ch', '{'):
            self.next()
            r = self.row((('ch', '}'),))
            self.next()
            return f'<mrow>{r}</mrow>'
        return self.atom()[0]

    def raw(self):
        """An argument as the text it is (\\text, \\begin's name)."""
        if self.peek() != ('ch', '{'):
            return str(self.next()[1] or '')
        self.i += 1
        depth, out = 1, []
        while self.i < len(self.t):
            k, v = self.t[self.i]
            self.i += 1
            if (k, v) == ('ch', '{'):
                depth += 1
            elif (k, v) == ('ch', '}'):
                depth -= 1
                if not depth:
                    break
            out.append('\\' + v if k == 'cmd' and v.isalpha() else v)
        return ''.join(out)

    def scripted(self):
        base, limits = self.atom()
        sub = sup = None
        while self.peek() in (('ch', '^'), ('ch', '_'), ('ch', "'")):
            c = self.next()[1]
            if c == "'":
                n = 1
                while self.peek() == ('ch', "'"):
                    self.next()
                    n += 1
                sup = (sup or '') + _mo('′' * n)
            elif c == '^':
                sup = (sup or '') + self.group()
            else:
                sub = (sub or '') + self.group()
        if sub is None and sup is None:
            return base
        a, b = (f'<mrow>{x}</mrow>' if x is not None else None for x in (sub, sup))
        if limits and self.display:
            return f'<munderover>{base}{a}{b}</munderover>' if a and b else f'<munder>{base}{a}</munder>' if a else f'<mover>{base}{b}</mover>'
        return f'<msubsup>{base}{a}{b}</msubsup>' if a and b else f'<msub>{base}{a}</msub>' if a else f'<msup>{base}{b}</msup>'

    def atom(self):
        """The next thing: (its element, whether its scripts stand over and under it)."""
        k, v = self.next()
        if k is None:
            return '<mrow></mrow>', False
        if k == 'num':
            return f'<mn>{v}</mn>', False
        if k == 'ch':
            if v == '{':
                self.i -= 1
                return self.group(), False
            if v.isalpha():
                return f'<mi>{escape(v)}</mi>', False
            if v == '-':
                v = '−'
            if v == '*':
                v = '∗'
            return _mo(v, stretchy='false') if v in '()[]|' else _mo(v), False
        if v in GREEK:
            return f'<mi>{GREEK[v]}</mi>' if v[0].islower() or v.startswith('var') else f'<mi mathvariant="normal">{GREEK[v]}</mi>', False
        if v in LETTERS:
            return f'<mi mathvariant="normal">{LETTERS[v]}</mi>', False
        if v in BIG:
            return _mo(BIG[v]), 'int' not in v
        if v in FUNCS:
            word = {'limsup': 'lim sup', 'liminf': 'lim inf'}.get(v, v)
            after = self.peek()
            gap = '' if after in (('ch', '('), ('ch', '^'), ('ch', '_'), ('cmd', 'left'), (None, None)) else '<mspace width="0.167em"/>'
            return f'<mi>{word}</mi>{gap}' if gap else f'<mi>{word}</mi>', v in UNDER
        if v in ('frac', 'dfrac', 'tfrac'):
            a = self.group()
            return f'<mfrac>{a}{self.group()}</mfrac>', False
        if v == 'binom':
            a = self.group()
            return f'<mrow>{_mo("(")}<mfrac linethickness="0">{a}{self.group()}</mfrac>{_mo(")")}</mrow>', False
        if v == 'sqrt':
            index = None
            if self.peek() == ('ch', '['):
                self.next()
                index = self.row((('ch', ']'),))
                self.next()
            r = self.group()
            return f'<mroot>{r}<mrow>{index}</mrow></mroot>' if index else f'<msqrt>{r}</msqrt>', False
        if v in ACCENTS:
            return f'<mover accent="true">{self.group()}{_mo(ACCENTS[v], stretchy="true" if v in ("overline", "widehat", "widetilde") else "false")}</mover>', False
        if v == 'underline':
            return f'<munder>{self.group()}{_mo("_")}</munder>', False
        if v in ('text', 'textrm', 'mbox', 'textit', 'textbf'):
            return f'<mtext>{escape(self.raw()).replace(" ", chr(0xa0))}</mtext>', False
        if v in ('mathrm', 'operatorname', 'rm'):
            return f'<mi mathvariant="normal">{escape(self.raw())}</mi>', False
        if v in STYLES:
            s = self.raw()
            return ''.join(f'<mn mathvariant="{STYLES[v]}">{c}</mn>' if c.isdigit() else f'<mi mathvariant="{STYLES[v]}">{escape(GREEK.get(s[1:], c) if s[:1] == chr(92) else c)}</mi>'
                           for c in ([s] if s[:1] == '\\' else s.replace(' ', ''))), False
        if v in SPACES:
            return f'<mspace width="{SPACES[v]}em"/>', False
        if v == 'left':
            a = self.fence()
            r = self.row((('cmd', 'right'),))
            self.next()
            b = self.fence()
            return '<mrow>' + (_mo(a, fence='true') if a else '') + r + (_mo(b, fence='true') if b else '') + '</mrow>', False
        if v == 'begin':
            return self.table(self.raw()), False
        if v in ('displaystyle', 'textstyle', 'limits', 'nolimits', 'nonumber', 'label'):
            return '', False
        if v == '\\':
            return '<mspace linebreak="newline"/>', False
        if v in OPS:
            return _mo(OPS[v], stretchy='false') if v in ('langle', 'rangle', 'lfloor', 'rfloor', 'lceil', 'rceil', '{', '}', '|') else _mo(OPS[v]), False
        return f'<mtext>{escape(chr(92) + v)}</mtext>', False

    def fence(self):
        k, v = self.next()
        return '' if v == '.' else OPS.get(v, v) if k == 'cmd' else (v or '')

    def table(self, name):
        name = name.rstrip('*')
        if name == 'array':
            self.raw()             # the columns' letters
        rows, row = [], []
        while True:
            row.append(self.row((('ch', '&'), ('cmd', '\\'), ('cmd', 'end'))))
            k = self.next()
            if k == ('ch', '&'):
                continue
            rows.append(row)
            row = []
            if k != ('cmd', '\\'):
                if k[0] is not None:
                    self.raw()
                break
        if rows and rows[-1] == ['']:
            rows.pop()
        side = 'left' if name == 'cases' else 'right left' if name in ('aligned', 'align', 'split', 'eqnarray') else 'center'
        body = ''.join('<mtr>' + ''.join(f'<mtd>{c}</mtd>' for c in r) + '</mtr>' for r in rows)
        t = f'<mtable columnalign="{side}"{" displaystyle=" + chr(34) + "true" + chr(34) if side.startswith("right") else ""}>{body}</mtable>'
        f = FENCES.get(name)
        return t if f is None else '<mrow>' + _mo(f[0], fence='true') + t + (_mo(f[1], fence='true') if f[1] != ' ' else '') + '</mrow>'


def mathml(tex, display=False):
    """A formula as a <math> element."""
    t = _Tex(tex, display)
    try:
        body = t.row()
        while t.peek()[0] is not None:          # (a brace that closes nothing: what follows it is written too)
            t.next()
            body += t.row()
    except RecursionError:                      # (braces in braces past any formula)
        return f'<code>{escape(tex, quote=False)}</code>'
    return f'<math xmlns="http://www.w3.org/1998/Math/MathML"{" display=" + chr(34) + "block" + chr(34) if display else ""}><mrow>{body}</mrow></math>'
