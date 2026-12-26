#!/usr/bin/env python3
"""Every list in scripts/tool-repos still makes a tool's repository, from HEAD, that holds what it
loads.

    python3 resources/tests/site/test-tool-repos.py

For each list, scripts/tool-repos/<tool>.txt, build.py works out the tool's repository from HEAD
(whether or not HEAD is on GitHub yet), and:

  * it builds: every path the list names is there, the tool's README has the section on fetching
    only this tool that the build rewrites, and site.js's menu is written as the build expects;
  * what it holds comes from git, but for the README, index.html and .gitignore it writes, and
    none of it is the site's own (CNAME, robots.txt, sitemap.xml, 404.html);
  * what comes along as a licence or a notice is a text, not a script or a style that only has the
    word in its name;
  * each line in its .gitignore stands under the note that it has in the site's, and under no other;
  * each page it holds loads, by its own tags and its styles' url(), only files it holds, read
    from the page's folder, and each web manifest names only icons it holds;
  * each relative import, export from, import(), require() and importScripts() of a literal path,
    in the scripts it holds, reaches a file it holds where this repository has one;
  * each link in its Markdown files to a file of this repository reaches a file it holds, or goes
    to this repository on GitHub, or to the page on kvotab.se;
  * each link in a page it holds, or in the HTML a script writes, to a page at the top that it
    does not hold goes to the page on kvotab.se (./index.html finds the one it writes);
  * it holds no Google API key: the Data Browser's Drive settings are left empty;
  * scripts/tool-repos/README.md has a row for the list.

What a script loads by a name made when it runs is not seen here: that is what serving a built
repository alone and running the tool's tests in it shows (scripts/tool-repos/README.md says how).
No server and no browser; it needs a git checkout. Exit status is 0 when every check passes.
"""
import importlib.util
import json
import posixpath
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
spec = importlib.util.spec_from_file_location('build', ROOT / 'scripts' / 'tool-repos' / 'build.py')
build = importlib.util.module_from_spec(spec)
spec.loader.exec_module(build)

WRITTEN = {'README.md', 'index.html', '.gitignore'}
LOADING_TAG = re.compile(r'<(?:script|link|img|source|audio|video|track|embed|iframe)\b[^>]*>', re.I)
ATTR = re.compile(r'''\b(?:src|href)\s*=\s*["']([^"'#?]+)''', re.I)
IMPORT = re.compile(r'''(?:\bimport\s+(?:[\w*{}\s,$]+?\s+from\s+)?|\bexport\s+[\w*{}\s,$]+?\s+from\s+|'''
                    r'''\bimport\s*\(\s*|\brequire\s*\(\s*|\bimportScripts\s*\(\s*)['"](\.{1,2}/[^'"?#]+)''')
MD_LINK = re.compile(r'\]\(([^)\s]+)')
LINK = re.compile(r'''\bhref\s*=\s*\\?["']([^"'\\#?\s]+)''', re.I)   # also in a script's HTML: href=\"...\"
GOOGLE_KEY = re.compile(rb'AIza[0-9A-Za-z_-]{35}')

checks, failures = 0, []


def check(label, ok, detail=''):
    global checks
    checks += 1
    print(f"{'ok  ' if ok else 'FAIL'}  {label}{'' if ok or not detail else ': ' + detail}")
    if not ok:
        failures.append(label)


def text(data):
    return data.decode('utf-8', errors='replace')


def notes_of(gitignore):
    """The lines of a .gitignore, each with the note it stands under: the comment above it, or above the
    lines it follows; '' for none."""
    notes, note, after_a_line = {}, [], False
    for line in gitignore.splitlines():
        if not line.strip():
            note, after_a_line = [], False
        elif line.startswith('#'):
            note, after_a_line = ([] if after_a_line else note) + [line], False
        else:
            notes[line], after_a_line = '\n'.join(note), True
    return notes


commit = build.Commit('HEAD')
ignored = notes_of(commit.text('.gitignore'))
readme = (build.HERE / 'README.md').read_text(encoding='utf-8')
for list_file in sorted(build.HERE.glob('*.txt')):
    tool = list_file.stem
    name = f'{tool}.txt'
    try:
        b = build.Build(commit, build.Manifest(tool))
        files = b.files()
    except SystemExit as e:
        check(f'{name}: makes a repository from HEAD', False, str(e))
        continue
    check(f'{name}: makes a repository from HEAD ({len(files)} files)', True)

    alien = sorted(f for f in files if f not in commit.entries and f not in WRITTEN)
    check(f'{name}: what it holds comes from git, but what it writes', not alien, ', '.join(alien[:5]))
    own = sorted(f for f in files if f in build.NEVER - WRITTEN)
    check(f'{name}: it holds none of the site\'s own files', not own, ', '.join(own))
    stray = sorted(f for f, why in b.why.items()
                   if why.startswith('terms of') and f.endswith(('.js', '.mjs', '.cjs', '.css', '.py', '.jl', '.sh')))
    check(f'{name}: what it holds as a licence or a notice is a text', not stray, ', '.join(stray[:5]))
    strange = [f'{line} is under {note!r}' for line, note in notes_of(text(files['.gitignore'][0])).items()
               if ignored.get(line) != note]
    check(f'{name}: each line in its .gitignore is under its own note', not strange, '; '.join(strange[:5]))

    missing = []
    for page in sorted(f for f in files if f.endswith('.html') and f not in WRITTEN):
        here = posixpath.dirname(page)
        for tag in LOADING_TAG.findall(text(files[page][0])):
            for ref in ATTR.findall(tag):
                p = build.resolve(here, ref)
                if p and p in commit.entries and p not in files:
                    missing.append(f'{page} loads {p}')
    for css in sorted(f for f in files if f.endswith('.css')):
        for m in build.CSS_URL.finditer(build.code_of(css, text(files[css][0]))):
            p = build.resolve(posixpath.dirname(css), m.group(2))
            if p and p in commit.entries and p not in files:
                missing.append(f'{css} loads {p}')
    for app in sorted(f for f in files if f.endswith('.webmanifest')):
        what = json.loads(text(files[app][0]))
        for picture in [p for part in (what, *what.get('shortcuts', [])) for k in ('icons', 'screenshots') for p in part.get(k, [])]:
            p = build.resolve(posixpath.dirname(app), picture['src'])
            if p not in files:
                missing.append(f'{app} names {p}')
    check(f'{name}: its pages, styles and web manifests load only files it holds', not missing, '; '.join(missing[:5]))

    missing = []
    for f in sorted(f for f in files if f.endswith(('.js', '.mjs', '.cjs', '.html'))):
        for ref in IMPORT.findall(build.code_of(f, text(files[f][0]))):
            p = build.resolve(posixpath.dirname(f), ref)
            if p and p in commit.entries and p not in files:
                missing.append(f'{f} imports {p}')
    check(f'{name}: its scripts import only files it holds', not missing, '; '.join(missing[:5]))

    missing = []
    for f in sorted(f for f in files if f.endswith('.md')):
        for ref in MD_LINK.findall(text(files[f][0])):
            p = build.resolve(posixpath.dirname(f), ref)
            if p and (p in commit.entries or p in commit.dirs) and p not in files \
                    and not any(g.startswith(p + '/') for g in files):
                missing.append(f'{f} links {ref}')
    check(f'{name}: its Markdown links reach files it holds, GitHub or kvotab.se', not missing,
          '; '.join(missing[:5]))

    missing = []
    for f in sorted(f for f in files if f.endswith(('.html', '.htm', '.js', '.mjs', '.cjs')) and f not in WRITTEN):
        here = posixpath.dirname(f) if f.endswith(('.html', '.htm')) else ''   # a script's HTML: its page's
        for ref in LINK.findall(text(files[f][0])):
            p = build.resolve(here, ref)
            if p and '/' not in p and p.endswith('.html') and p in commit.entries and p not in files:
                missing.append(f'{f} links {ref}')
    check(f'{name}: it links a page it does not hold on kvotab.se', not missing, '; '.join(missing[:5]))

    keys = sorted(f for f, (data, _) in files.items() if GOOGLE_KEY.search(data))
    check(f'{name}: it holds no Google API key', not keys, ', '.join(keys[:5]))

    check(f'{name}: scripts/tool-repos/README.md has a row for it',
          re.search(r'^\| `' + re.escape(name) + '` \\|', readme, re.M) is not None)

print(f'\n{checks - len(failures)} of {checks} checks passed.')
sys.exit(1 if failures else 0)
