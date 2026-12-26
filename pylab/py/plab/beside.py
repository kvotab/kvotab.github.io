"""What a program writes and draws, by the lines that do it: for the column
beside the code in the Editor (pylab/js/pylab-beside.js).

While NOW[0] is a Tap, runtime.write hands it every text, graphics_base tells
it of every change of a figure, and a script of the start of each of its
sections. Which line it was is read off the program's own frame, the file's
script or function as it was called first: what a function it calls writes
stands at the call. The page gets it as it comes,

    {'type': 'beside', 'run': n, 'items': [...]}

    ['text', line, kind, text]          more text of a line
    ['end', line, kind, text, n]        of a line that writes much, the end of it: n lines before it are left out
    ['figure', line, number, id, what]  a figure and the line that changed it last. what: None, as its window shows it now,
                                        and it may change yet; True, as its window shows it now, and so it stays; or
                                        the figure as it was, before the program made something else of it

A line that is not known (0) is that of what came before it.
"""
import sys
import time

NOW = [None]


class Tap:
    HEAD = 12000            # the characters shown of what one line writes, from the beginning
    TAIL = 3000             # ... and from the end, when there are more
    PART = 0.1              # the part of the program's time that may go to pictures of figures it makes something else of,
    FREE = 0.3              # beside so many seconds

    def __init__(self, post, path='', first=1, run=0):
        self.post = post
        self.run = run
        # a file's own frames have its name; lines sent by the page are a command, whose first line is line `first` there
        self.file = f'<plab:{path}>' if path else '<plab:command#'
        self.shift = 0 if path else first - 1
        self.frame = None
        self.map = ()
        self.last = 0
        self.items = []
        self.sizes = {}         # line -> characters of its text so far
        self.ends = {}          # line -> [kind, the pieces of its end, their characters, the line breaks left out]
        self.at = {}            # figure -> the line that changed it last, since it was last kept
        self.kept = {}          # (line, a figure's number) -> the item that shows it
        self.begun = time.perf_counter()
        self.spent = 0.0
        self.told = self.begun

    # ---- which line ----------------------------------------------------------------------------------------

    def line(self):
        """The line the program is at, as the page counts them."""
        if self.frame is None:
            self._look(sys._getframe(2))
        fr = self.frame
        if fr is not None:
            n = fr.f_lineno or 0
            if 0 < n <= len(self.map) and self.map[n - 1]:
                self.last = self.map[n - 1] + self.shift
        return self.last

    def _own(self, code):
        return code.co_filename.startswith(self.file) and (code.co_name == 'SCRIPT' or code.co_name.startswith('LF_'))

    def _look(self, fr):
        """The program's own frame among those that led here: the outermost of them."""
        from .runtime import MODULES
        while fr is not None:
            if self._own(fr.f_code):
                self.frame = fr
            fr = fr.f_back
        if self.frame is not None:
            mod = MODULES.get(self.frame.f_code.co_filename)
            self.map = mod.linemap if mod is not None else ()

    def failed(self, e):
        """An error ended the program: it is told at the line it passed on its way out, or, when the text itself could not be
        read, at the line that is wrong."""
        tb = e.__traceback__
        while tb is not None and self.frame is None:
            if self._own(tb.tb_frame.f_code):
                self.frame = tb.tb_frame
                self._look(None)
                self.line()
            tb = tb.tb_next
        if self.frame is None and getattr(e, 'line', None):
            path = getattr(e, 'file', None)
            if f'<plab:{path}>' == self.file or not path and self.file.endswith('#'):
                self.last = e.line + self.shift

    # ---- what it writes --------------------------------------------------------------------------------------

    def out(self, text, kind):
        if kind == 'internal':
            return
        line = self.line()
        n = self.sizes.get(line, 0)
        self.sizes[line] = n + len(text)
        end = self.ends.get(line)
        if end is None and n + len(text) > self.HEAD:
            # (whole lines in the first part, where it has any)
            cut = text.rfind('\n', 0, max(0, self.HEAD - n)) + 1
            if not cut and not n:
                cut = self.HEAD
            self._add(line, kind, text[:cut])
            text = text[cut:]
            end = self.ends[line] = [kind, [], 0, 0]
        if end is None:
            self._add(line, kind, text)
            return
        end[0] = kind
        end[1].append(text)
        end[2] += len(text)
        if end[2] > 20 * self.TAIL:
            self._trim(end)

    def _trim(self, end):
        text = ''.join(end[1])
        if len(text) > self.TAIL:
            cut = text.find('\n', len(text) - self.TAIL) + 1
            if not 0 < cut < len(text):
                cut = len(text) - self.TAIL
            end[3] += text.count('\n', 0, cut) or 1
            text = text[cut:]
        end[1], end[2] = [text], len(text)

    def _add(self, line, kind, text):
        if not text:
            return
        i = self.items[-1] if self.items else None
        if i is not None and i[0] == 'text' and i[1] == line and i[2] == kind:
            i[3].append(text)
        else:
            self.items.append(['text', line, kind, [text]])

    # ---- what it draws ---------------------------------------------------------------------------------------

    def touched(self, f):
        """A figure is changed."""
        self.at[f] = self.line()

    DRAWN = ('axes', 'line', 'surface', 'patch', 'image', 'text', 'series', 'hggroup', 'hgtransform')

    def goes(self, obj):
        """An object is about to be deleted. When it is a figure, or something drawn in one, the figure is kept as it is, for
        the line that made it so, unless that one is at work again (a loop that draws the same again and again)."""
        f = obj.figure()
        if f in self.at and (obj is f or obj.TYPE in self.DRAWN and self.at[f] != self.line()):
            self.keep(f)

    def section(self):
        """The program comes to another section: what it drew in the last one stays there."""
        for f in list(self.at):
            self.keep(f)

    def keep(self, f):
        from .graphics_base import STORE, serialize_figure
        line = self.at.pop(f, 0)
        if not line or not self._shown(f):
            return
        t = time.perf_counter()
        if f not in STORE.dirty:
            what = True
        elif self.spent > self.FREE + self.PART * (t - self.begun):
            return
        else:
            try:
                what = serialize_figure(f)
            except Exception:                    # (a figure that cannot be drawn is told of when it is sent)
                return
            self.spent += time.perf_counter() - t
        n = int(f.props['Number'])
        self.kept[line, n] = ['figure', line, n, f.id, what]
        if what is True:
            self.flush()                         # (while the window shows just this)

    @staticmethod
    def _shown(f):
        return f.valid and not f.is_dialog and f.props.get('Visible', True) not in (False, 'off') and bool(f.children)

    def sent(self, figures):
        """Figures have been sent to the page as they are now."""
        for f in figures:
            if f in self.at and self._shown(f):
                n = int(f.props['Number'])
                self.kept[self.at[f], n] = ['figure', self.at[f], n, f.id, None]
        self.flush()

    # ---- to the page ------------------------------------------------------------------------------------------

    def flush(self, ended=False):
        items = [[*i[:3], ''.join(i[3])] for i in self.items]
        self.items.clear()
        items += self.kept.values()
        self.kept.clear()
        now = time.perf_counter()
        if self.ends and (ended or now - self.told > 1):
            self.told = now
            for line, end in self.ends.items():
                self._trim(end)
                items.append(['end', line, end[0], ''.join(end[1]), end[3]])
        if items:
            self.post({'type': 'beside', 'run': self.run, 'items': items})

    def end(self):
        """The program has ended (its figures are sent)."""
        self.flush(ended=True)
        self.frame = None
        self.at.clear()


def start(post, opts):
    """What the program about to run writes and draws goes to the page by its lines too. opts: path (its file; '' when it
    is lines the page sends), first (the line the first of those is) and run (a number the page gives the run)."""
    NOW[0] = Tap(post, opts.get('path') or '', int(opts.get('first') or 1), opts.get('run') or 0)
    return NOW[0]


def stop():
    tap, NOW[0] = NOW[0], None
    if tap is not None:
        tap.end()
