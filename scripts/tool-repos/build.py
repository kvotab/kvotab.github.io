#!/usr/bin/env python3
"""A tool as a repository of its own, made from this one.

    python3 scripts/tool-repos/build.py --list <tool>             what its repository holds, and why
    python3 scripts/tool-repos/build.py <tool> --out <folder>     write that into a new folder
    python3 scripts/tool-repos/build.py <tool> --into <clone>     into a clone of its repository, as a commit
    python3 scripts/tool-repos/build.py --carriers <path> ...     which tools' repositories hold these files

<tool> names a list beside this script, <tool>.txt, and is also the tool's
folder. README.md here says what a tool's repository holds and how it is
published; in short:

  * What its list names, always its page and its folder, and every file of
    this repository that they use, at the same paths as here, so that every
    relative path in them still works. "Use" is read from the files: what a
    page loads by its tags, what a style loads by url(), the icons that a web
    manifest names, and every quoted path in a script that names a file of the
    repository, read from the script's folder, from the top and from each
    folder with a page in it; also a run of quoted pieces,
    os.path.join(HERE, '..', 'rb', 'tests', 'x.mat'). Then what those use, and
    so on. A line that starts a comment is not read. A page at the top is a
    link, not a use: it comes only when the list names it.
  * Every licence or notice in the folder of a file it holds and the folders
    above it, and the package.json nearest above a script.
  * At the top: LICENSE, THIRD-PARTY-NOTICES.md and resources/tests/serve.py
    as they are here, and a README, an index.html that opens the tool's page,
    and a .gitignore, written for the tool's repository.
  * Changed on the way: site.js's menu sends the pages it does not hold to
    kvotab.se, and so does every other link to a page at the top that it does
    not hold, in a page, in the HTML a script writes (href="privacy.html") or
    in a Markdown file; the tool README's section on fetching only this tool
    says that this repository is that, and a link in a Markdown file to any
    other file it does not hold goes to this repository on GitHub. The Data
    Browser's Google Drive settings are left empty, so that its button is not
    shown: Google lets it sign in from kvotab.se alone.

Everything comes from a commit of this repository, never from the working
tree: origin/main by default, which is on GitHub already. A commit that is not
on origin/main is refused, so that a tool's repository never holds what this
one has not published; --unpushed lets one through, but only for --list and
--out. The lists themselves are read from the working tree.

Options:
    --commit <ref>    the commit to take the files from (origin/main)
    --unpushed        allow a commit that is not on origin/main (--list, --out)
    --trailer <line>  a line to end the commit's message with (--into); repeatable
"""
import argparse
import os
import posixpath
import re
import subprocess
import sys
import textwrap
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
UPSTREAM = 'kvotab/kvotab.github.io'
UPSTREAM_URL = f'https://github.com/{UPSTREAM}'
SITE = 'https://kvotab.se'

# Files of the top of the repository that belong to the site, never to a tool's repository. The top
# README and .gitignore are written for each tool's repository instead.
NEVER = {'CNAME', 'robots.txt', 'sitemap.xml', '404.html', 'index.html', 'README.md', '.gitignore',
         'pyrightconfig.json'}
# Every tool's repository has these: the licences, the server that the READMEs say to serve it with (the
# standard library's own drops part of a page's requests), and .nojekyll, which smui's tests ask for:
# GitHub Pages, were it ever on, would leave out the files whose names start with _ (__init__.py).
ALWAYS = ['LICENSE', 'THIRD-PARTY-NOTICES.md', 'resources/tests/serve.py', '.nojekyll']

SCAN = ('.html', '.htm', '.js', '.mjs', '.cjs', '.css', '.py', '.jl', '.sh', '.json', '.webmanifest')
SCAN_LIMIT = 1_500_000          # bytes: larger files are bundles and data, which name nothing
SCHEME = re.compile(r'^[a-z][a-z0-9+.-]*:', re.I)
LITERAL = re.compile(r'''(["'`])([^"'`\s<>{}()$\\|;,*]+?)\1''')
CSS_URL = re.compile(r'''url\(\s*(["']?)([^"')\s]+)\1\s*\)''')
PIECES = re.compile(r'''(?:(["'])[\w.@-]+\1\s*,\s*)+(["'])[\w.@-]+\2''')
PIECE = re.compile(r'''["']([\w.@-]+)["']''')
TEMPLATE = re.compile(r'`([^`$\s]+?)\$\{')   # `./smui/js/smui-hdf5-worker.js?v=${v}`, `smui-mat.js${v}`
# A text of terms, by its name: LICENSE, gsa.LICENSE, LICENSES-LZ4.txt, THIRD-PARTY-NOTICES.md. A script or a
# style that only has the word in its name (test-sl-notices.js) is none.
LICENCE = re.compile(r'(?:licen[cs]e|notice|copying)(?!.*\.(?:js|mjs|cjs|css|py|jl|sh)$)', re.I)
# A link to a page at the top, in a page or in the HTML a script writes:
# href="privacy.html#google-drive", href="./facsimile.html". Not a test's a[href^="privacy.html"],
# nor a page a script opens and talks to.
PAGE_HREF = re.compile(rb'''(\bhref\s*=\s*\\?["'])((?:\.{1,2}/)*[\w.-]+\.html)(?=[#?"'\\])''', re.I)
LINKING = ('.html', '.htm', '.js', '.mjs', '.cjs')


def fail(message):
    sys.exit(f'build.py: {message}')


def git(*args, cwd=ROOT, binary=False, check=True):
    out = subprocess.run(['git', *args], cwd=cwd, capture_output=True, check=False)
    if check and out.returncode:
        fail(f"git {' '.join(args)}: {out.stderr.decode(errors='replace').strip()}")
    return out.stdout if binary else out.stdout.decode('utf-8', errors='replace')


class Commit:
    """The files of one commit: path -> (mode, blob id), and their contents when asked for."""

    def __init__(self, ref):
        self.sha = git('rev-parse', '--verify', ref + '^{commit}').strip()
        self.date = git('show', '-s', '--format=%cI', self.sha).strip()
        self.entries = {}
        for item in git('ls-tree', '-r', '-z', '--full-tree', self.sha, binary=True).split(b'\0'):
            if not item:
                continue
            meta, path = item.split(b'\t', 1)
            mode, kind, blob = meta.decode().split()
            if kind == 'blob':
                self.entries[path.decode('utf-8')] = (mode, blob)
        self.dirs = set()
        for f in self.entries:
            d = posixpath.dirname(f)
            while d and d not in self.dirs:
                self.dirs.add(d)
                d = posixpath.dirname(d)
        self._cat = None
        self._cache = {}

    def under(self, folder):
        prefix = folder.rstrip('/') + '/'
        return [f for f in self.entries if f.startswith(prefix)]

    def read(self, path):
        if path not in self._cache:
            if self._cat is None:
                self._cat = subprocess.Popen(['git', 'cat-file', '--batch'], cwd=ROOT,
                                             stdin=subprocess.PIPE, stdout=subprocess.PIPE)
            self._cat.stdin.write(self.entries[path][1].encode() + b'\n')
            self._cat.stdin.flush()
            header = self._cat.stdout.readline().split()
            size = int(header[2])
            data = self._cat.stdout.read(size)
            self._cat.stdout.read(1)
            self._cache[path] = data
        return self._cache[path]

    def text(self, path):
        return self.read(path).decode('utf-8', errors='replace')


class Manifest:
    """A tool's list: "key: value" lines, then the paths its repository starts from ("- path" for one
    to leave out though something names it). # starts a note."""

    KEYS = {'repo', 'description', 'run', 'open', 'note'}

    def __init__(self, tool):
        path = HERE / f'{tool}.txt'
        if not path.exists():
            fail(f'no list {path.relative_to(ROOT)}')
        self.tool = tool
        self.keys = {}
        self.roots, self.leave_out = [], []
        for n, raw in enumerate(path.read_text(encoding='utf-8').splitlines(), 1):
            line = raw.split(' #')[0].strip() if not raw.lstrip().startswith('#') else ''
            if not line:
                continue
            m = re.match(r'^([a-z]+):\s*(.*)$', line)
            if m and m.group(1) in self.KEYS:
                if m.group(1) in self.keys and m.group(1) in ('note', 'run'):
                    self.keys[m.group(1)] += '\n' + m.group(2)
                else:
                    self.keys[m.group(1)] = m.group(2)
            elif line.startswith('- '):
                self.leave_out.append(line[2:].strip())
            elif m:
                fail(f'{path.name}:{n}: no such key {m.group(1)!r}')
            else:
                self.roots.append(line)
        for key in ('repo', 'run', 'open'):
            if key not in self.keys:
                fail(f'{path.name}: no {key}: line')
        if f'{tool}/' not in self.roots:
            fail(f'{path.name}: the list does not start from the folder {tool}/')


def resolve(base, ref):
    """A path of the repository that ref names from the folder base, or None."""
    ref = ref.split('#')[0].split('?')[0]
    if not ref or SCHEME.match(ref) or ref.startswith('//'):
        return None
    p = posixpath.normpath(ref[1:] if ref.startswith('/') else posixpath.join(base, ref))
    return None if p.startswith('../') or p in ('.', '..') else p


def code_of(path, text):
    """A file's text without most of its comments, which name files they do not use (`eco.js` in a
    JSDoc line): a style's /* */, a page's <!-- -->, and a line that starts a comment (//, /*, * or
    #). A comment after code on the same line stays."""
    if path.endswith('.css'):
        return re.sub(r'/\*.*?\*/', ' ', text, flags=re.S)
    if path.endswith(('.html', '.htm')):
        text = re.sub(r'<!--.*?-->', ' ', text, flags=re.S)
    starts = ('#',) if path.endswith(('.py', '.jl', '.sh')) else ('//', '/*', '*')
    if path.endswith(('.json', '.webmanifest')):
        return text
    return '\n'.join(line for line in text.split('\n') if not line.lstrip().startswith(starts))


def named_paths(path, text, page_folders):
    """(path, pieces, ref) for each file or folder of the repository that a file's text may name: a
    quoted path or a run of quoted pieces, and a style's url(); read from the file's folder, from the
    top, and from each folder with a page in it (a script's address is read from the page's)."""
    here = posixpath.dirname(path)
    refs = [m.group(2) for m in LITERAL.finditer(text)]
    if path.endswith(('.css', '.html', '.htm')):
        refs += [m.group(2) for m in CSS_URL.finditer(text)]
    # a template's text before its first ${...}, where that is a file's name (a stamp may follow)
    refs += [m.group(1).split('?')[0] for m in TEMPLATE.finditer(text)
             if re.search(r'\.\w{1,6}$', m.group(1).split('?')[0])]
    found = [(ref, False) for ref in refs]
    found += [('/'.join(PIECE.findall(m.group(0))), True) for m in PIECES.finditer(text)]
    out = []
    for ref, pieces in found:
        for base in dict.fromkeys((here, '', *page_folders)):
            p = resolve(base, ref)
            if p:
                out.append((p, pieces, ref))
    return out


class Build:
    """What a tool's repository holds, and why."""

    def __init__(self, commit, manifest):
        self.c, self.m = commit, manifest
        self.why = {}               # path -> what brought it
        self.links = {}             # page at the top that is not held -> who links to it
        self.folders = {}           # folder named, not held whole -> who names it
        self.sent, self.md_links = [], []   # (file, link) files() sent to kvotab.se, and to GitHub
        files = commit.entries
        pages = self.top_pages = {f for f in files if '/' not in f and f.endswith('.html')}
        left = set()
        for p in manifest.leave_out:
            if p.endswith('/'):
                left.update(commit.under(p))
            elif p in files:
                left.add(p)
            else:
                fail(f'{manifest.tool}.txt: "- {p}" is not in {commit.sha[:8]}')
        todo = []

        def site_own(path):
            return path in NEVER or re.fullmatch(r'google[0-9a-f]+\.html', path)

        def take(path, reason):
            if path in self.why or path in left or site_own(path):
                return
            self.why[path] = reason
            todo.append(path)

        for root in manifest.roots + ALWAYS:
            if site_own(root):
                fail(f'{manifest.tool}.txt: {root} belongs to the site, not to a tool')
            if root.endswith('/'):
                inside = commit.under(root)
                if not inside:
                    fail(f'{manifest.tool}.txt: the folder {root} is not in {commit.sha[:8]}')
                for f in inside:
                    take(f, 'list')
            elif root in files:
                take(root, 'list')
            else:
                fail(f'{manifest.tool}.txt: {root} is not in {commit.sha[:8]}')
        own = manifest.tool + '/'
        page_folders = self.page_folders = sorted({posixpath.dirname(f) for f in self.why
                                                   if f.endswith('.html')} - {''})
        while todo:
            f = todo.pop()
            if not f.endswith(SCAN) or len(commit.read(f)) > SCAN_LIMIT:
                continue
            for p, pieces, ref in named_paths(f, code_of(f, commit.text(f)), page_folders):
                if p in files:
                    if p in pages and p not in self.why:
                        self.links.setdefault(p, set()).add(f)
                    elif p not in pages:
                        take(p, f)
                    continue
                if pieces:   # a join may go on with a name made when it runs: as far as the repository has it
                    parts = p.split('/')
                    while parts and '/'.join(parts) not in files and '/'.join(parts) not in commit.dirs:
                        parts.pop()
                    p = '/'.join(parts)
                    if p in files:
                        if p not in pages:
                            take(p, f)
                        continue
                if p in commit.dirs and p.count('/') >= 1 and not p.startswith(own) \
                        and not any(r.endswith('/') and (p + '/').startswith(r) for r in manifest.roots):
                    self.folders.setdefault(p, set()).add(f)
        # A file's terms go with it: every licence or notice in its folder and the folders above it
        # (a tool's LICENSE is at the top of its folder). And the package.json nearest above a script,
        # which tells Node whether it is a module.
        by_folder = {}
        for g in files:
            by_folder.setdefault(posixpath.dirname(g), []).append(g)
        for f in sorted(self.why):
            d, first = posixpath.dirname(f), True
            while True:
                for g in by_folder.get(d, []):
                    if g in self.why or g in left or site_own(g) or g in pages:
                        continue
                    if LICENCE.search(posixpath.basename(g)):
                        self.why[g] = f'terms of {f}'
                    elif first and f.endswith(('.js', '.mjs', '.cjs')) and posixpath.basename(g) == 'package.json':
                        self.why[g] = f'how Node reads {f}'
                        first = False
                if f.endswith(('.js', '.mjs', '.cjs')) and f'{d}/package.json'.lstrip('/') in files:
                    first = False
                if not d:
                    break
                d = posixpath.dirname(d)
        self.pages = sorted(f for f in self.why if f in pages)
        if not self.pages:
            fail(f'{manifest.tool}.txt: no page at the top of the repository')
        self.folders = {d: who for d, who in self.folders.items()
                        if not all(f in self.why for f in commit.under(d))}

    # -- what is written ------------------------------------------------------------------------------

    def readme_of_tool(self):
        return self.c.text(f'{self.m.tool}/README.md')

    def title_and_lead(self):
        text = self.readme_of_tool()
        m = re.search(r'^# (.+)$', text, re.M)
        if not m:
            fail(f'{self.m.tool}/README.md: no title (# ...)')
        paras = [p.strip() for p in re.split(r'\n\s*\n', text[m.end():]) if p.strip()]
        return m.group(1).strip(), paras[0]

    def files(self):
        """path -> (bytes, executable) for every file of the tool's repository."""
        out = {}
        self.sent, self.md_links = [], []     # (file, link) sent to kvotab.se, and to GitHub
        for f in sorted(self.why):
            data = self.c.read(f)
            if f == 'resources/js/site.js':
                data = self.site_js(data.decode('utf-8')).encode('utf-8')
            elif f == f'{self.m.tool}/README.md':
                data = self.only_this_tool(data.decode('utf-8')).encode('utf-8')
            elif f == 'rb/js/rb-drive-config.js':
                data = self.drive_config(data.decode('utf-8')).encode('utf-8')
            if f.endswith(LINKING):
                data = self.page_links(f, data)
            out[f] = (data, self.c.entries[f][0] == '100755')
        out['README.md'] = (self.top_readme().encode('utf-8'), False)
        out['index.html'] = (self.index_html().encode('utf-8'), False)
        out['.gitignore'] = (self.gitignore().encode('utf-8'), False)
        for f in [f for f in out if f.endswith('.md')]:
            text = out[f][0].decode('utf-8')
            new = self.markdown_links(f, text, out)
            if new != text:
                out[f] = (new.encode('utf-8'), out[f][1])
        return out

    def site_js(self, text):
        """The menu's pages that this repository does not hold, and home, on kvotab.se."""
        sent = []

        def project(m):
            if m.group(2) in self.pages:
                return m.group(0)
            sent.append(m.group(2))
            return f"{m.group(1)}'{SITE}/{m.group(2)}'"
        text = re.sub(r"(href: )'\./([\w.-]+\.html)'", project, text)
        home = '<a class="nav-home" href="./index.html">'
        if len(sent) < 10 or text.count(home) != 1:
            fail('site.js: its menu is not written as build.py expects (href: \'./page.html\' and the home '
                 'link): look at site_js() in build.py')
        return text.replace(home, f'<a class="nav-home" href="{SITE}/">')

    def page_links(self, path, data):
        """A link to a page at the top that this repository does not hold, in a page or in the
        HTML a script writes, to the page on kvotab.se: href="privacy.html#google-drive" and the
        like. A page's link is read from its folder, the HTML a script writes from the top, where
        the pages are. Not index.html, which this repository has, written for it; and not a page a
        script opens to hand it data (rb.html's 'smui.html'), which must be on the same server as
        the script."""
        here = posixpath.dirname(path) if path.endswith(('.html', '.htm')) else ''

        def fix(m):
            link = m.group(2).decode('ascii')
            p = resolve(here, link)
            if p not in self.top_pages or p in self.pages or p == 'index.html':
                return m.group(0)
            self.sent.append((path, link))
            return m.group(1) + f'{SITE}/{p}'.encode('ascii')
        return PAGE_HREF.sub(fix, data)

    def drive_config(self, text):
        """The Data Browser's Google Drive settings, empty. Google lets the button sign in only
        from kvotab.se, the one origin the site's Cloud project names, so anywhere else it would
        lead to Google's error page; empty, the button is not shown and nothing of Google's is
        loaded, as the file says. And the site's API key, which is public on kvotab.se by design,
        is not spread to repositories where it does nothing."""
        new, n = re.subn(r"^(  (?:clientId|apiKey|appId): )'[^']*'", r"\1''", text, flags=re.M)
        if n != 3:
            fail('rb/js/rb-drive-config.js: its three settings are not written as build.py expects '
                 "(  clientId: '...', and apiKey and appId): look at drive_config() in build.py")
        return new

    def only_this_tool(self, text):
        """The README's section on fetching only this tool, which here is the whole repository."""
        m = re.search(r'^(#{2,3}) Only .*$', text, re.M)
        if not m:
            fail(f'{self.m.tool}/README.md: no section "## Only ..." or "### Only ..." to replace')
        level = len(m.group(1))
        nxt = re.compile(r'^#{1,%d} ' % level, re.M).search(text, m.end())
        end = nxt.start() if nxt else len(text)
        body = (f'This repository is that: this tool and the files of the site that it uses, at\n'
                f'the same paths as in [{UPSTREAM}]({UPSTREAM_URL}),\n'
                f'the site\'s own repository, where it is made. See the [README](../README.md) at\n'
                f'the top.\n\n')
        return text[:m.end()] + '\n\n' + body + text[end:]

    def top_readme(self):
        title, lead = self.title_and_lead()
        tool, page = self.m.tool, self.main_page()
        note = self.m.keys.get('note', '')

        def para(text):
            return textwrap.fill(' '.join(text.split()), width=79, break_long_words=False,
                                 break_on_hyphens=False)
        holds = (f'This repository holds {title} on its own: the page `{page}` and its folder `{tool}/`, '
                 f'with the files of the site that they use, at the same paths as in '
                 f'[{UPSTREAM}]({UPSTREAM_URL}), the site\'s own repository. It is made from there by a '
                 f'script, so changes and issues go there; each commit here names the commit it was made '
                 f'from. {note}')
        more = (f'and open <{self.m.keys["open"]}>. [{tool}/README.md]({tool}/README.md) says more: what is '
                f'in the folder, and how to run the tests.')
        licence = ("Kvot AB's code is under the MIT licence ([LICENSE](LICENSE)); the libraries, fonts and "
                   "data it uses keep their own, listed in [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).")
        return (f'# {title}\n\n{para(lead)}\n\n**On the web:** <{SITE}/{page}>\n\n{para(holds)}\n\n'
                f'## Running it\n\n```sh\n{self.m.keys["run"]}\n```\n\n{para(more)}\n\n'
                f'## Licence\n\n{para(licence)}\n')

    def index_html(self):
        """The top address opens the tool's page, and so does the kvot mark's link home (./index.html)."""
        title, _ = self.title_and_lead()
        page = self.main_page()
        return f"""<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>{title}</title>
  <link rel="icon" href="data:,">
  <meta http-equiv="refresh" content="0; url=./{page}">
</head>
<body>
  <p>This copy holds {title}: <a href="./{page}">{page}</a>. The rest of the site is at
  <a href="{SITE}/">kvotab.se</a>.</p>
</body>
</html>
"""

    def main_page(self):
        tool = self.m.tool
        return f'{tool}.html' if f'{tool}.html' in self.pages else self.pages[0]

    def gitignore(self):
        """The lines of this repository's .gitignore that apply here: those for any folder, and those under
        a folder this repository holds whole, each with the note above it."""
        held = {r.rstrip('/') for r in self.m.roots if r.endswith('/')}
        out, note, after_a_line = [], [], False
        for line in self.c.text('.gitignore').splitlines():
            s = line.strip()
            if not s:
                note = []
                continue
            if s.startswith('#'):
                if after_a_line:
                    note = []       # it is about what follows; the one before was about that line
                note.append(line)
                after_a_line = False
                continue
            after_a_line = True
            path = s.lstrip('!').lstrip('/')
            inner = path.rstrip('/')
            if '/' not in inner or any(inner == h or inner.startswith(h + '/') for h in held):
                if note:
                    if out:
                        out.append('')
                    out += note
                    note = []
                out.append(line)
        return '\n'.join(out) + '\n'

    def markdown_links(self, path, text, held):
        """Links to files of the repository that this one does not hold go to it on GitHub, and to a
        page at the top, to the page on kvotab.se."""
        here = posixpath.dirname(path)
        lines, fence = text.split('\n'), False

        def fix(target):
            t, _, frag = target.partition('#')
            if not t or SCHEME.match(t) or t.startswith('//'):
                return target
            p = resolve(here, t)
            if p is None or p in held or any(f.startswith(p + '/') for f in held):
                return target
            if p in self.top_pages:
                url = f'{SITE}/{p}'
                self.sent.append((path, target))
            elif p in self.c.entries:
                url = f'{UPSTREAM_URL}/blob/main/{p}'
                self.md_links.append((path, target))
            elif p in self.c.dirs:
                url = f'{UPSTREAM_URL}/tree/main/{p}'
                self.md_links.append((path, target))
            else:
                return target
            return url + ('#' + frag if frag else '')

        for i, line in enumerate(lines):
            if line.lstrip().startswith('```'):
                fence = not fence
                continue
            if fence:
                continue
            line = re.sub(r'(\]\()([^)\s]+)', lambda m: m.group(1) + fix(m.group(2)), line)
            line = re.sub(r'^(\[[^\]]+\]:\s*)(\S+)', lambda m: m.group(1) + fix(m.group(2)), line)
            lines[i] = line
        return '\n'.join(lines)


def human(n):
    return f'{n / 1e6:.1f} MB' if n >= 1e5 else f'{n / 1e3:.0f} kB'


def listing(build):
    files = build.files()
    total = sum(len(d) for d, _ in files.values())
    print(f'{build.m.tool}: {len(files)} files, {human(total)}, from {build.c.sha[:8]} '
          f'for {build.m.keys["repo"]}')
    by_top = {}
    for f in files:
        top = f.split('/')[0] if '/' in f else '.'
        by_top.setdefault(top, []).append(f)
    for top, fs in sorted(by_top.items()):
        print(f'  {top + "/" if top != "." else "(top)":24} {len(fs):5d} files  {human(sum(len(files[f][0]) for f in fs)):>8}')
    own = build.m.tool + '/'
    print('  what comes from outside its folder, and what brought it:')
    for f in sorted(build.why):
        if not f.startswith(own):
            print(f'    {f}   <- {build.why[f]}')
    if build.sent:
        print(f'  links to pages at the top it does not hold, sent to kvotab.se: {len(build.sent)} '
              '(and the menu\'s)')
        for f, t in build.sent:
            print(f'    {f}: {t}')
    # what names such a page still, once its links are on kvotab.se: a page a script opens, say, or
    # what a test expects (./index.html finds the index.html written here, and site.js names pages
    # in its comments, besides its menu's links)
    names = {}
    for p, who in build.links.items():
        for f in who - {'resources/js/site.js'} if p != 'index.html' else ():
            text = files[f][0].decode('utf-8', errors='replace')
            if any(q == p for q, _, _ in named_paths(f, code_of(f, text), build.page_folders)):
                names.setdefault(p, set()).add(f)
    if names:
        print('  pages at the top it does not hold that its files name, not as a link:')
        for p, who in sorted(names.items()):
            print(f'    {p}   <- {", ".join(sorted(who)[:4])}{" ..." if len(who) > 4 else ""}')
    if build.folders:
        print('  folders its files name, not held whole (a file read by a name made when it runs is not seen):')
        for d, who in sorted(build.folders.items()):
            print(f'    {d}/   <- {", ".join(sorted(who)[:3])}{" ..." if len(who) > 3 else ""}')
    if build.md_links:
        print(f'  Markdown links sent to GitHub: {len(build.md_links)}')
        for f, t in build.md_links:
            print(f'    {f}: {t}')


def write(files, dest):
    for f, (data, executable) in files.items():
        p = dest / f
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_bytes(data)
        if executable:
            p.chmod(0o755)


def commit_into(build, clone, trailers):
    files = build.files()
    if not (clone / '.git').exists():
        fail(f'{clone} is not a clone')
    if git('status', '--porcelain', cwd=clone).strip():
        fail(f'{clone} has changes or files git does not track: start from a clean clone')
    if not git('rev-parse', '--verify', '-q', 'HEAD', cwd=clone, check=False).strip():
        git('symbolic-ref', 'HEAD', 'refs/heads/main', cwd=clone)   # a new repository's first commit is on main
    for f in git('ls-files', '-z', cwd=clone).split('\0'):
        if f:
            (clone / f).unlink()
    for d in sorted((p for p in clone.rglob('*') if p.is_dir() and '.git' not in p.parts), reverse=True):
        if not any(d.iterdir()):
            d.rmdir()
    write(files, clone)
    git('add', '-A', cwd=clone)
    if not git('status', '--porcelain', cwd=clone).strip():
        print(f'{build.m.tool}: nothing changed since {git("log", "-1", "--format=%h", cwd=clone, check=False).strip() or "nothing"}')
        return
    title, _ = build.title_and_lead()
    short = build.c.sha[:8]
    message = (f'{title} as of {UPSTREAM}@{short}\n\n'
               f'Made by scripts/tool-repos/build.py from commit {build.c.sha}\n'
               f'of {UPSTREAM_URL}: {len(files)} files.\n')
    if trailers:
        message += '\n' + '\n'.join(trailers) + '\n'
    name = git('config', 'user.name').strip()
    email = git('config', 'user.email').strip()
    env = dict(os.environ, GIT_AUTHOR_NAME=name, GIT_AUTHOR_EMAIL=email, GIT_AUTHOR_DATE=build.c.date,
               GIT_COMMITTER_NAME=name, GIT_COMMITTER_EMAIL=email, GIT_COMMITTER_DATE=build.c.date)
    subprocess.run(['git', 'commit', '-q', '-F', '-'], cwd=clone, input=message.encode(), env=env, check=True)
    print(f'{build.m.tool}: committed {git("log", "-1", "--format=%h %s", cwd=clone).strip()}')


def main():
    ap = argparse.ArgumentParser(description=__doc__.split('\n')[0])
    ap.add_argument('tools', nargs='*')
    ap.add_argument('--list', action='store_true')
    ap.add_argument('--out')
    ap.add_argument('--into')
    ap.add_argument('--carriers', nargs='+', metavar='PATH')
    ap.add_argument('--commit', default='origin/main')
    ap.add_argument('--unpushed', action='store_true')
    ap.add_argument('--trailer', action='append', default=[])
    a = ap.parse_args()
    commit = Commit(a.commit)
    pushed = subprocess.run(['git', 'merge-base', '--is-ancestor', commit.sha, 'origin/main'], cwd=ROOT).returncode == 0
    if not pushed and (a.into or not a.unpushed):
        fail(f'{a.commit} ({commit.sha[:8]}) is not on origin/main: a tool\'s repository holds only what '
             f'this one has published' + ('' if a.into else ' (--unpushed lets it through for --list and --out)'))
    if a.carriers:
        tools = a.tools or sorted(p.stem for p in HERE.glob('*.txt'))
        for path in a.carriers:
            holders = [t for t in tools if path in Build(commit, Manifest(t)).why]
            print(f'{path}: {", ".join(holders) or "no tool"}')
        return
    if not a.tools:
        ap.error('name a tool')
    if sum(bool(x) for x in (a.list, a.out, a.into)) != 1:
        ap.error('give one of --list, --out and --into')
    if (a.out or a.into) and len(a.tools) != 1:
        ap.error('--out and --into take one tool')
    for tool in a.tools:
        build = Build(commit, Manifest(tool))
        if a.list:
            listing(build)
        elif a.out:
            dest = Path(a.out)
            if dest.exists():
                fail(f'{dest} exists')
            files = build.files()
            write(files, dest)
            print(f'{tool}: wrote {len(files)} files into {dest}')
        else:
            commit_into(build, Path(a.into), a.trailer)


if __name__ == '__main__':
    main()
