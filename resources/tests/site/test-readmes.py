#!/usr/bin/env python3
"""Each folder's README says what is in the folder, and a tool's README how to
fetch only that tool.

    python3 resources/tests/site/test-readmes.py

The READMEs are the top one and one in each folder at the top of the
repository. A README's table of paths, the one whose first column is headed
"Path", is checked against the folder it sits in:

  * every path the table names is there: a file, a folder (written with a
    closing /), or a pattern (* for any part of a name, <...> for a
    placeholder) that matches at least one file;
  * every file of the folder is named by a row, by its path, a pattern or a
    folder, but the README and the LICENSE themselves. A file added without a
    row, or renamed or removed without its row, fails here.

And in every README:

  * each link to a file of the repository, [text](path), reaches one;
  * each script that a command in a code block runs (node, python3, bash, sh
    or julia, then the script) is there, from the top of the repository or
    from the README's folder, or from the folder that a cd before it went to;
  * each folder that a `git sparse-checkout set` or `add` line names is a
    folder of the repository. A tool's README has a `set` line; it names the
    tool's folder, and the folder of every file that the tool's page loads by
    its own tags (scripts, styles, icons, pictures; not the links it offers)
    and that those styles load (the fonts). And what a set line fetches, with
    an add line's folders for that line, imports nothing it leaves out: every
    relative import, export from, import(), require() and importScripts() of a
    literal path in the scripts of the folders named, but resources and
    vendors, reaches a file the line fetches. A folder named by a deeper path,
    such as kompartment/src, brings that folder and the files directly in its
    parents, as cone mode does;
  * with every folder that the add lines name, the paths that the scripts in
    the tool's own folder spell out, read from the script's folder, are
    fetched too: a string such as '../../gitarr/tests/synth.js', or a run of
    them such as path.join(__dirname, '..', '..', 'kompartment', 'test',
    'fixtures', name), as far as the repository has it. That is how tests
    reach other tools' files and fixtures when they run. Only the tool's own
    scripts: a folder fetched for the tool is not there to run its own tests.

Files are the ones git tracks (git ls-files), so the test needs a git
checkout. A README that a sparse checkout left out is skipped. No server and
no browser. Exit status is 0 when every check passes.
"""
import posixpath
import re
import shlex
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]

FILES = set(subprocess.run(['git', 'ls-files', '-z'], cwd=ROOT, capture_output=True, text=True,
                           check=True).stdout.split('\0')) - {''}
DIRS = set()
for f in FILES:
    d = posixpath.dirname(f)
    while d and d not in DIRS:
        DIRS.add(d)
        d = posixpath.dirname(d)
TOPS = sorted(f.split('/')[0] for f in FILES if f.count('/') == 1 and f.endswith('/README.md'))

# The pages of a tool whose page is not named after its folder.
PAGES = {'farf31': ['FARF31.html'], 'simplefunctions': ['SimpleFunctions.html'],
         'sl': ['solna.html', 'uppsala.html']}
# Folders that are no tool: they say what is in them, but nobody fetches them alone.
NOT_TOOLS = {'resources', 'scripts', 'vendors', 'rb-vscode'}
RUNNERS = {'node', 'python3', 'python', 'bash', 'sh', 'julia'}
SCRIPT = re.compile(r'\.(?:js|mjs|cjs|py|sh|jl)$')

checks, failures = 0, []


def check(label, ok, detail=''):
    global checks
    checks += 1
    print(f"{'ok  ' if ok else 'FAIL'}  {label}{'' if ok or not detail else ': ' + detail}")
    if not ok:
        failures.append(label)


def pages_of(top):
    if top in NOT_TOOLS:
        return []
    return [p for p in PAGES.get(top, [f'{top}.html']) if p in FILES]


def table_paths(text):
    """The backticked paths in the first column of each table headed "Path"."""
    paths, inside = [], False
    for line in text.splitlines():
        if not line.startswith('|'):
            inside = False
            continue
        cells = [c.strip() for c in line.strip().strip('|').split('|')]
        if cells[0] == 'Path':
            inside = True
        elif inside and not re.fullmatch(r'[-: ]+', cells[0]):
            paths += re.findall(r'`([^`]+)`', cells[0])
    return paths


def pattern(p):
    rx = re.escape(p).replace(r'\*', '[^/]*')
    rx = re.sub(r'<[^>]*>', '[^/]*', rx)
    return re.compile(rx + ('.*' if p.endswith('/') else '') + r'\Z')


def code_blocks(text):
    blocks, cur = [], None
    for line in text.splitlines():
        if line.lstrip().startswith('```'):
            if cur is None:
                cur = []
            else:
                blocks.append(cur)
                cur = None
        elif cur is not None:
            cur.append(line)
    return blocks


def is_dir_or_file(rel):
    rel = posixpath.normpath(rel)
    return rel in FILES or rel in DIRS or rel == '.'


def links(readme_dir, text):
    targets = re.findall(r'\[[^\]]*\]\(([^)\s]+)(?:\s+"[^"]*")?\)', text)
    targets += re.findall(r'^\[[^\]]+\]:\s*(\S+)', text, re.M)
    bad = []
    for t in targets:
        if re.match(r'^[a-z][a-z0-9+.-]*:', t, re.I) or t.startswith('#'):
            continue
        rel = posixpath.normpath(posixpath.join(readme_dir, t.split('#')[0]))
        if rel.startswith('..') or not is_dir_or_file(rel):
            bad.append(t)
    return bad


def commands(readme_dir, blocks):
    """Scripts named by commands that are not there, and the sparse-checkout lines."""
    missing, sparse = [], []
    for block in blocks:
        bases, clone_dir = ['', readme_dir], None
        for raw in block:
            line = raw.split(' #')[0].strip()
            if not line or line.startswith('#'):
                continue
            for part in re.split(r'\s*(?:&&|;)\s*', line):
                try:
                    words = shlex.split(part)
                except ValueError:
                    continue
                if not words:
                    continue
                if words[:2] == ['git', 'clone']:
                    url = [w for w in words[2:] if not w.startswith('-')]
                    clone_dir = url[-1].rstrip('/').split('/')[-1].removesuffix('.git') if url else None
                elif words[0] == 'cd' and len(words) > 1:
                    if words[1] == clone_dir:
                        bases = ['']
                    else:
                        bases = [posixpath.normpath(posixpath.join(b, words[1])) for b in bases
                                 if posixpath.normpath(posixpath.join(b, words[1])) in DIRS]
                elif words[:2] == ['git', 'sparse-checkout'] and len(words) > 2 and words[2] in ('set', 'add'):
                    sparse.append((words[2], [w for w in words[3:] if not w.startswith('-')]))
                elif words[0] in RUNNERS:
                    args = [w for w in words[1:] if not w.startswith('-')]
                    if '-m' in words or '-c' in words or '-e' in words or not args:
                        continue
                    script = args[0]
                    if SCRIPT.search(script) and not re.search(r'[$<*]', script):
                        if not any(posixpath.normpath(posixpath.join(b, script)) in FILES for b in bases):
                            missing.append(script)
    return missing, sparse


LOADING_TAG = re.compile(r'<(?:script|link|img|source|audio|video|track|embed|iframe)\b[^>]*>', re.I)
ATTR = re.compile(r'''\b(?:src|href)\s*=\s*["']([^"'#?]+)''', re.I)
CSS_URL = re.compile(r'''url\(\s*["']?([^"')?#]+)''')


def local(base, u):
    if re.match(r'^[a-z][a-z0-9+.-]*:', u, re.I) or u.startswith('//'):
        return None
    p = posixpath.normpath(u.lstrip('/') if u.startswith('/') else posixpath.join(base, u))
    return p if p in FILES else None


def loads(page):
    """The repository files a page loads by its own tags, and what its styles load."""
    html = (ROOT / page).read_text(encoding='utf-8', errors='replace')
    out = set()
    for tag in LOADING_TAG.findall(html):
        for u in ATTR.findall(tag):
            p = local('', u)
            if p and '/' in p and not p.endswith('.html'):
                out.add(p)
    for css in [p for p in out if p.endswith('.css')]:
        text = (ROOT / css).read_text(encoding='utf-8', errors='replace') if (ROOT / css).exists() else ''
        out.update(p for p in (local(posixpath.dirname(css), u) for u in CSS_URL.findall(text)) if p)
    return out


IMPORT = re.compile(r'''(?:\bimport\s+(?:[\w*{}\s,$]+?\s+from\s+)?|\bexport\s+[\w*{}\s,$]+?\s+from\s+|'''
                    r'''\bimport\s*\(\s*|\brequire\s*\(\s*|\bimportScripts\s*\(\s*)['"](\.{1,2}/[^'"?#]+)''')


def unfetched_imports(folders):
    """Imports, in the scripts that the folders bring, of files that they do not bring."""
    roots = [f for f in folders if f.split('/')[0] not in ('resources', 'vendors')]
    out = []
    for f in sorted(FILES):
        if not f.endswith(('.js', '.mjs', '.cjs')) or not any(f.startswith(r + '/') for r in roots):
            continue
        if not (ROOT / f).exists():
            continue
        for u in IMPORT.findall((ROOT / f).read_text(encoding='utf-8', errors='replace')):
            target = posixpath.normpath(posixpath.join(posixpath.dirname(f), u))
            if target in FILES and not covered(target, folders):
                out.append(f'{f} imports {target}')
    return out


def covered(path, folders):
    d = posixpath.dirname(path)
    return any(path.startswith(f + '/') or (f + '/').startswith(d + '/') for f in folders)


# A path spelt out in a script: one string that climbs ('../../gitarr/tests/synth.js'), or a run
# of strings that starts with '..' (path.join(__dirname, '..', '..', 'kompartment', 'test', ...)).
SPELT = re.compile(r'''(['"])((?:\.\./)+[\w.-]+(?:/[\w.-]+)*)\1'''
                   r'''|((?:['"]\.\.['"]\s*,\s*)+['"][\w.-]+['"](?:\s*,\s*['"][\w.-]+['"])*)''')


def unfetched_paths(top, folders):
    """Paths of the repository that the scripts in the tool's folder spell out, and the folders do
    not bring. Only the tool's own: a folder fetched for its page or its tests is not there to run
    that folder's own tests."""
    out = set()
    for f in sorted(FILES):
        if not f.endswith(('.js', '.mjs', '.cjs', '.py')) or not f.startswith(top + '/'):
            continue
        if not (ROOT / f).exists():
            continue
        for m in SPELT.finditer((ROOT / f).read_text(encoding='utf-8', errors='replace')):
            rel = m.group(2) or '/'.join(re.findall(r'''['"]([\w.-]+)['"]''', m.group(3)))
            parts = posixpath.normpath(posixpath.join(posixpath.dirname(f), rel)).split('/')
            # as far as the repository has it: a join may go on with a name made when it runs
            while parts and '/'.join(parts) not in FILES and '/'.join(parts) not in DIRS:
                parts.pop()
            p = '/'.join(parts)
            if not parts or (len(parts) == 1 and p in FILES):   # nothing of the repository, or a page at the top
                continue
            if p in FILES:
                fetched = covered(p, folders)
            else:   # a folder: one the lines name, one inside it, or one with a named folder inside
                fetched = any(p == d or p.startswith(d + '/') or d.startswith(p + '/') for d in folders)
            if not fetched:
                out.add(f'{f} reads {p}')
    return sorted(out)


for readme in ['README.md'] + [f'{t}/README.md' for t in TOPS]:
    if not (ROOT / readme).exists():
        print(f'skip  {readme}: not checked out')
        continue
    top = posixpath.dirname(readme)
    text = (ROOT / readme).read_text(encoding='utf-8')
    name = readme

    paths = table_paths(text)
    if paths:
        own = sorted(f[len(top) + 1:] for f in FILES if f.startswith(top + '/')
                     and f[len(top) + 1:] not in ('README.md', 'LICENSE'))
        pats = [(p, pattern(p)) for p in paths]
        dead = [p for p, rx in pats if not any(rx.match(f) for f in own)]
        check(f'{name}: every path its table names is in the folder', not dead, ', '.join(dead))
        unnamed = [f for f in own if not any(rx.match(f) for _, rx in pats)]
        check(f'{name}: every file of the folder has a row in its table', not unnamed, ', '.join(unnamed))

    bad = links(top, text)
    check(f'{name}: its links reach files of the repository', not bad, ', '.join(bad))

    missing, sparse = commands(top, code_blocks(text))
    check(f'{name}: the scripts its commands run are there', not missing, ', '.join(missing))

    named = [f for _, folders in sparse for f in folders]
    unknown = [f for f in named if f not in DIRS]
    if sparse:
        check(f'{name}: its sparse-checkout lines name folders of the repository', not unknown, ', '.join(unknown))

    pages = pages_of(top) if top else []
    if pages:
        sets = [folders for kind, folders in sparse if kind == 'set']
        check(f'{name}: it says how to fetch only this tool (git sparse-checkout set)', bool(sets))
        if sets:
            folders = sets[0]
            check(f'{name}: the set line names {top}', top in folders)
            for page in pages:
                outside = sorted({p.split('/')[0] for p in loads(page) if not covered(p, folders)})
                check(f'{name}: the set line has every folder that {page} and its styles load from',
                      not outside, ', '.join(outside))
            missing_imports = unfetched_imports(folders)
            check(f'{name}: what the set line fetches imports nothing it leaves out',
                  not missing_imports, '; '.join(missing_imports[:5]))
            for kind, more in sparse:
                if kind == 'add':
                    missing_imports = unfetched_imports(folders + more)
                    check(f'{name}: with {" ".join(more)} added, it imports nothing left out',
                          not missing_imports, '; '.join(missing_imports[:5]))
            every = folders + [f for kind, more in sparse if kind == 'add' for f in more]
            missing_paths = unfetched_paths(top, every)
            check(f'{name}: with every folder its lines name, the paths its scripts spell out are fetched',
                  not missing_paths, '; '.join(missing_paths[:5]))

print(f'\n{checks - len(failures)} of {checks} checks passed.')
sys.exit(1 if failures else 0)
