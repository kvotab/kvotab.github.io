"""Output by the lines that make it (plab/beside.py), run natively (CPython
with numpy and scipy), as the page's worker gets it:

- text: what a file's lines write, a local function's and another file's at
  the call, a loop's together; warnings; the lines the page sends counted
  from the first of them; what is written long before the end comes then;
- long: of a line that writes much, the beginning and the end;
- errors: at the line where the program stopped, in a function too, and
  where the text could not be read;
- figures: at the line that changed them last, moving along while the
  program goes on; kept where another section begins, or another line draws
  something else in them or closes them; a loop that draws the same again;
- none: nothing of it when it was not asked for, or once the run has ended,
  and nothing of what is typed at K>>.

    python3 test_beside.py          (from any folder)
"""
import asyncio
import json
import os
import sys
import tempfile
import warnings

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', 'py'))

from plab import runtime as R  # noqa: E402
from plab import beside  # noqa: E402
from plab import worker_api as API  # noqa: E402
from plab.graphics_base import STORE  # noqa: E402

warnings.filterwarnings('ignore')
TMP = tempfile.mkdtemp(prefix='plab-beside-')
SENT = []


def page(text):
    """The page: it keeps what comes, and answers what it is asked (that the figures are drawn) at its next turn."""
    m = json.loads(text)
    SENT.append(m)
    if m['type'] == 'request':
        asyncio.get_event_loop().call_soon(API.reply, m['request']['id'], 'true')


API.setup(page, TMP)
N = [0]
FAILED = []


def C(label, ok, detail=''):
    N[0] += 1
    if not ok:
        FAILED.append(label)
        print(f'FAIL  {label}  {detail}'[:1200])


def eq(label, got, want):
    C(label, got == want, f'{got!r} (expected {want!r})')


def write(name, text):
    with open(os.path.join(TMP, name), 'w', encoding='utf-8') as f:
        f.write(text)
    R._file_cache.clear()
    R.bump_epoch()


def go(command, opts, during=None):
    """The items the page gets of a run, in order."""
    for f in list(STORE.figures.values()):
        f.delete_handle()
    STORE.dirty.clear()
    STORE.closed.clear()
    R.BASE.clear()
    SENT.clear()

    async def both():
        task = asyncio.ensure_future(API.run(command, json.dumps({'beside': opts} if opts else {})))
        if during is not None:
            await during()
        return json.loads(await task)
    go.result = asyncio.run(both())
    return [i for m in SENT if m['type'] == 'beside' for i in m['items']]


def script(text, name='demo', during=None):
    write(f'{name}.m', text)
    return go(name, {'path': os.path.join(TMP, f'{name}.m'), 'first': 1, 'run': 7}, during)


def texts(items):
    """line -> what is written there, put together as the page does."""
    out, ends = {}, {}
    for i in items:
        if i[0] == 'text':
            out[i[1]] = out.get(i[1], '') + i[3]
        elif i[0] == 'end':
            ends[i[1]] = f'<{i[4]}>' + i[3]
    return {k: out.get(k, '') + ends.get(k, '') for k in {**out, **ends}}


def pictures(items):
    """What the page shows in the end: {(line, the figure's number): the titles in it, or the window's now}. A figure that may
    change yet stands at one line at a time."""
    out, live = {}, {}
    now = {}
    for m in SENT:
        if m['type'] == 'figures':
            for f in m['figures']:
                now[f['id']] = f
        if m['type'] != 'beside':
            continue
        for i in m['items']:
            if i[0] != 'figure':
                continue
            _, line, n, fid, what = i
            if fid in live and live[fid] != (line, n):
                out.pop(live.pop(fid), None)
            out[line, n] = what if isinstance(what, dict) else now[fid]
            if what is None:
                live[fid] = (line, n)
            else:
                live.pop(fid, None)
    return {k: ' '.join(a['title']['string'] if isinstance(a.get('title'), dict) else str(a.get('title') or '') for a in f['axes']).strip() for k, f in out.items()}


# ---- text -------------------------------------------------------------------------------------------------

got = script("x = 3\ny = 4;\nfprintf('%d\\n', y)\n\nfor k = 1:3\n  disp(k)\nend\nz = twice(x)\n\nfunction b = twice(a)\nfprintf('twice %d\\n', a);\nb = 2*a;\nend\n")
eq('text: each at the line that writes it; a loop\'s together; a function\'s at the call', texts(got),
   {1: 'x =\n\n     3\n\n', 3: '4\n', 6: '     1\n     2\n     3\n', 8: 'twice 3\nz =\n\n     6\n\n'})
C('text: the run ended well', go.result['ok'], str(go.result)[:300])
eq('text: the number the page gave the run comes with it', {m['run'] for m in SENT if m['type'] == 'beside'}, {7})
write('helper.m', "function helper(n)\nfprintf('helper %d\\n', n);\nwarning('Too %s.', 'much');\nend\n")
got = script("% first\nhelper(1)\nhelper(2);\n")
eq('text: what another file writes stands at the call', {k: v for k, v in texts(got).items()}, {2: 'helper 1\nWarning: Too much.\n', 3: 'helper 2\nWarning: Too much.\n'})
eq('text: a warning is one', [i[:3] for i in got], [['text', 2, 'out'], ['text', 2, 'warn'], ['text', 3, 'out'], ['text', 3, 'warn']])
got = go("a = 1\nb = 2\n", {'path': '', 'first': 41, 'run': 1})
eq('text: lines the page sends are counted from the first of them', texts(got), {41: 'a =\n\n     1\n\n', 42: 'b =\n\n     2\n\n'})
got = go("eval('q = 5')\nhelper(4)", {'path': '', 'first': 10, 'run': 1})
eq('text: ... a text evaluated in them, and a file they call, at their line', texts(got), {10: 'q =\n\n     5\n\n', 11: 'helper 4\nWarning: Too much.\n'})
write('fun.m', "function fun(n)\nif nargin < 1, n = 2; end\nfprintf('n %d\\n', n);\nif n > 0\n  fun(n - 1);\nend\nend\n")
got = go('fun', {'path': os.path.join(TMP, 'fun.m'), 'first': 1, 'run': 1})
eq('text: a function run by itself: its own lines; what it calls of itself at the call', texts(got), {3: 'n 2\n', 5: 'n 1\nn 0\n'})
got = script("x = [1 2 ...\n     3]\ndisp('b')\n")
eq('text: a statement over two lines is at its first', sorted(texts(got)), [1, 3])
got = script("t = 0;\nfprintf('begins\\n');\npause(0.05);\nfprintf('ends\\n');\n")
eq('text: what is written before a pause is sent then', [m['items'][0][1] for m in SENT if m['type'] == 'beside'], [2, 4])
got = script("cellfun(@(v) fprintf('%d;', v), {1, 2, 3});\nf = @() disp('called');\nf()\n")
eq('text: a function written in the line, at the line that calls it', texts(got), {1: '1;2;3;', 3: 'called\n'})
eq('text: the Command Window gets the same', ''.join(m['text'] for m in SENT if m['type'] == 'out'), '1;2;3;called\n')

# ---- long -------------------------------------------------------------------------------------------------

got = script("for k = 1:20000, fprintf('line %d\\n', k); end\ndisp('after')\n")
whole = ''.join(f'line {k}\n' for k in range(1, 20001))
t = texts(got)
head, rest = t[1].split('<', 1)
left, tail = rest.split('>', 1)
C('long: the beginning is there, in whole lines', whole.startswith(head) and head.endswith('\n') and 0.9 * beside.Tap.HEAD < len(head) <= beside.Tap.HEAD, head[-40:])
C('long: and the end', whole.endswith(tail) and 0.5 * beside.Tap.TAIL < len(tail) <= beside.Tap.TAIL and tail.startswith('line '), tail[:40])
eq('long: and how many lines are left out', head.count('\n') + int(left) + tail.count('\n'), 20000)
eq('long: the next line has its own', t[2], 'after\n')
C('long: little of it is sent', sum(len(i[3]) for i in got) < 40000, str(sum(len(i[3]) for i in got)))
got = script("fprintf('%s', repmat('x', 1, 100000))\n")
t = texts(got)[1]
C('long: a single line without an end too', len(t) < 20000 and t.count('x') >= beside.Tap.HEAD, str(len(t)))

# ---- errors -----------------------------------------------------------------------------------------------

got = script("a = 1\nb = [1 2] + [1 2 3];\nc = 3\n")
t = texts(got)
eq('errors: at the line where the program stopped', sorted(t), [1, 2])
C('errors: what it says, and Explain', t[2].startswith('Error using  +') or 'compatible' in t[2] or 'sizes' in t[2], t[2][:200])
eq('errors: ... as such', [i[2] for i in got if i[1] == 2], ['err', 'explain'])
got = script("b = [1 2] + [1 2 3];\n")
eq('errors: when nothing was written before it too', sorted(texts(got)), [1])
got = script("x = 1;\nx = 2;\ninner(x)\nfunction inner(a)\nerror('Not %d.', a);\nend\n")
eq('errors: in a function, at the call', sorted(texts(got)), [3])
got = script("x = 1;\ny = (2 +;\nz = 3;\n")
eq('errors: a text that cannot be read: at the line that is wrong', sorted(texts(got)), [2])
got = go("a = 1;\nb = nosuchname;\n", {'path': '', 'first': 30, 'run': 1})
eq('errors: in lines that the page sent', sorted(texts(got)), [31])
got = go("a = 1;\nb = (1;\n", {'path': '', 'first': 30, 'run': 1})
eq('errors: ... that cannot be read', sorted(texts(got)), [31])
got = script("try\n  error('caught')\ncatch e\n  disp(e.message)\nend\n")
eq('errors: one that is caught is none', texts(got), {4: 'caught\n'})


async def stop():
    await asyncio.sleep(0.3)
    API.interrupt()

got = script("disp('on')\nwhile true\n  x = 1;\nend\n", during=stop)
eq('errors: a program stopped by hand: at the line it was at', {k: v for k, v in texts(got).items() if k > 1}, {3: 'Operation terminated by user.\n'} if 3 in texts(got) else {2: 'Operation terminated by user.\n'})

# ---- figures ----------------------------------------------------------------------------------------------

got = script("x = 1:3;\nplot(x)\ntitle('one')\nxlabel('x')\ndisp('done')\n")
eq('figures: at the line that changed it last', pictures(got), {(4, 1): 'one'})
got = script("plot(1:3)\npause(0.02)\ntitle('one')\npause(0.02)\nylabel('y')\n")
eq('figures: while the program goes on, it moves along', pictures(got), {(5, 1): 'one'})
C('figures: ... having been shown at each of its lines', [i[1] for i in got if i[0] == 'figure'][:2] == [1, 3], str([i[:4] for i in got]))
got = script("%% A\nplot(1:3); title('first')\n\n%% B\ntitle('second')\n%% C\ndisp('nothing drawn')\n%% D\nfigure; bar(1:3); title('other')\n")
eq('figures: kept as it was where another section begins', pictures(got), {(2, 1): 'first', (5, 1): 'second', (9, 2): 'other'})
got = script("%% A\nplot(1:3); title('first'); drawnow\n\n%% B\nx = 1;\n%% C\ntitle('later')\n")
eq('figures: ... one already shown too', pictures(got), {(2, 1): 'first', (7, 1): 'later'})
C('figures: ... without its being sent again', sum(isinstance(i[4], dict) for i in got if i[0] == 'figure') == 0, str([i[:4] for i in got if i[0] == 'figure']))
got = script("plot(1:3); title('first')\nplot(3:-1:1); title('second')\n")
eq('figures: another line draws something else in it: both are there', pictures(got), {(1, 1): 'first', (2, 1): 'second'})
got = script("plot(1:3); title('first')\nclf\nbar(1:3); title('second')\n")
eq('figures: emptied and drawn anew', pictures(got), {(1, 1): 'first', (3, 1): 'second'})
got = script("plot(1:3); title('first')\nclose\ndisp('gone')\n")
eq('figures: closed: as it was', pictures(got), {(1, 1): 'first'})
got = script("for k = 1:5\n  plot((1:3)*k); title(sprintf('k = %d', k))\nend\n")
eq('figures: a loop that draws the same again: the last of it', pictures(got), {(2, 1): 'k = 5'})
eq('figures: ... and nothing kept on the way', sum(isinstance(i[4], dict) for i in got if i[0] == 'figure'), 0)
got = script("for k = 1:4\n  plot((1:3)*k); title(sprintf('a%d', k))\n  bar((1:3)*k); title(sprintf('b%d', k))\nend\n")
eq('figures: two lines of a loop that draw in turn: the last of each', pictures(got), {(2, 1): 'a4', (3, 1): 'b4'})
got = script("for k = 1:3\n  f = figure; plot(1:k); title(sprintf('k = %d', k));\n  close(f)\nend\n")
eq('figures: one opened and closed again and again: the last of it', pictures(got), {(2, 1): 'k = 3'})
got = script("figure(1); plot(1:3); title('one')\nfigure(2); plot(3:-1:1); title('two')\nfigure(1); hold on; plot([2 2 2]); title('one more')\n")
eq('figures: two of them, each at its last line', pictures(got), {(2, 2): 'two', (3, 1): 'one more'})
got = script("draws(3)\nfunction draws(n)\nfor k = 1:n\n  figure(k); plot(1:k); title(sprintf('nr %d', k));\nend\nend\n")
eq('figures: a function that draws three: all at the call', pictures(got), {(1, 1): 'nr 1', (1, 2): 'nr 2', (1, 3): 'nr 3'})
got = script("f = figure('Visible', 'off'); plot(1:3); title('unseen')\nclose(f)\n")
eq('figures: one that is not to be seen is not shown here either', pictures(got), {})
got = script("subplot(1, 2, 1); plot(1:3); title('left')\nsubplot(1, 2, 2); plot(1:3); title('right')\nlegend('a')\nlegend('b')\n")
eq('figures: a legend made anew is no new picture', pictures(got), {(4, 1): 'left right'})
C('figures: the windows get what they always got', any(m['type'] == 'figures' for m in SENT))
tap = beside.Tap
keep = tap.FREE, tap.PART
tap.FREE, tap.PART = -1, 0
got = script("for k = 1:3\n  plot(1:k); title(sprintf('a%d', k))\n  bar(1:k); title(sprintf('b%d', k))\nend\n")
tap.FREE, tap.PART = keep
eq('figures: no more time for pictures than they may take', pictures(got), {(3, 1): 'b3'})

# ---- none -------------------------------------------------------------------------------------------------

write('demo.m', "x = 3\nplot(1:3)\n")
eq('none: not asked for', go('demo', None), [])
C('none: nothing is on once a run has ended', beside.NOW[0] is None)
got = script("a = 1\nerror('x')\n")
C('none: nor after an error', beside.NOW[0] is None and not go.result['ok'])
write('stops.m', "a = 1\nb = 2\nc = 3\n")
API.set_breakpoints(os.path.join(TMP, 'stops.m'), json.dumps([2]), '{}')


async def at_prompt():
    for text in ({'cmd': 'eval', 'text': "typed = 7", 'n': 1}, {'cmd': 'eval', 'text': "plot(1:3)", 'n': 2}, {'cmd': 'continue'}):
        for _ in range(400):
            waits = [m for m in SENT if m['type'] == 'dbgwait']
            if waits and waits[-1]['id'] in API._futures:
                break
            await asyncio.sleep(0.005)
        API.reply(waits[-1]['id'], json.dumps(text))
        await asyncio.sleep(0.02)

got = go('stops', {'path': os.path.join(TMP, 'stops.m'), 'first': 1, 'run': 1}, at_prompt)
eq('none: what is typed at K>> is not the program\'s', texts(got), {1: 'a =\n\n     1\n\n', 2: 'b =\n\n     2\n\n', 3: 'c =\n\n     3\n\n'})
eq('none: ... nor what is drawn there', pictures(got), {})
C('none: ... which the Command Window has', any('typed' in m.get('text', '') for m in SENT))
API.set_breakpoints(os.path.join(TMP, 'stops.m'), '[]', '{}')
got = go("%% one\na = 1;\n%% two\nb = 2;\n", None)
eq('none: a script with sections runs as before', got, [])

print(f'{N[0] - len(FAILED)} of {N[0]} checks passed')
sys.exit(1 if FAILED else 0)
