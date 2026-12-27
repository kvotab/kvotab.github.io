# A repository for each listed tool

`build.py` makes a repository for one tool out of this one: the tool's page and
folder, and every file of this repository that they use, at the same paths as
here, so that every relative path in them still works. The tools are made
here and only here. Their repositories are copies, made again when a tool is
published, and nothing is changed in them.

| List | Repository | What it holds beside the tool |
|---|---|---|
| `kompartment.txt` | [kvotab/kompartment](https://github.com/kvotab/kompartment) | the scripts in `../` that make its sensitivity references and its landscape map |
| `pylab.txt` | [kvotab/pylab](https://github.com/kvotab/pylab) | the Kompartment modules that `tests/test_gsa.py` compares with |
| `smui.txt` | [kvotab/smui](https://github.com/kvotab/smui) | the Data Browser's page, which hands it selections; Kompartment modules and the Data Browser's fixtures, for the tests |
| `rtm.txt` | [kvotab/rtm](https://github.com/kvotab/rtm) | the Data Browser's page, which *View in Data Browser* opens; the files it borrows from FACSIMILE, the Simple Functions, the distributions page and Kompartment |
| `rb.txt` | [kvotab/rb](https://github.com/kvotab/rb) | smui's page and its Python package, which *Send to User Interface for statsmodels* opens; the VS Code extension the *VS Code* button downloads |
| `dose_coefficients.txt` | [kvotab/dose_coefficients](https://github.com/kvotab/dose_coefficients) | the Chart of Nuclides' ENSDF reader, and its list of NNDC's archive, which the decay data menu offers; the site's ODE solver |
| `distributions.txt` | [kvotab/distributions](https://github.com/kvotab/distributions) | the site's Excel writer, which saves its tables; the Kompartment modules that `tests/test-parts.mjs` reads the lines for Kompartment with; the two programs of PyLAB's tests that drive Safari's engine and Firefox for its own (`pylab/tests/webkit.py`, `firefox.py`) |
| `ensdf.txt` | [kvotab/ensdf](https://github.com/kvotab/ensdf) | the ICRP 107 decay data, which its Find nuclides view compares ENSDF with and `tests/test-parse.js` checks the release against; the script by which Radionuclide Decay Chains names its nuclides, which `tests/test-select.js` checks the page's links to it by; and the rules its page script's files share (`resources/tests/ui-files.js`) |
| `sudoku.txt` | [kvotab/sudoku](https://github.com/kvotab/sudoku) | the drawing game's QR codes (`cyklar/js/cyklar-qr.js`), which a shared puzzle's link is shown as; the scripts by which a family's devices share what is done (`family/`), which stay out of sight there, since they are for the site's own pages |
| `vectorize.txt` | [kvotab/vectorize](https://github.com/kvotab/vectorize) | the site's (i) panels |
| `rdc.txt` | [kvotab/rdc](https://github.com/kvotab/rdc) | the Chart of Nuclides' ENSDF scripts, and the site's release of ENSDF with the list of NNDC's archive, which the Database menu offers; its tests, which are among the site's (`resources/tests/site/test-*rdc*`) |
| `proj.txt` | [kvotab/proj](https://github.com/kvotab/proj) | the site's (i) panels; SheetJS, which opens and saves its Excel files; the program from the drawing game's tests (`cyklar/tests/webkit-phone.swift`) with which `tests/test-webkit.py` runs the page in Safari's engine |
| `logn.txt` | [kvotab/logn](https://github.com/kvotab/logn) | the site's error function (`resources/js/erf.js`), which `tests/test-erf.mjs` checks, and its Excel writer, which saves the tables; the Kompartment modules that `tests/test-code.mjs` reads the lines for Kompartment with |
| `zoterify.txt` | [kvotab/zoterify](https://github.com/kvotab/zoterify) | the site's (i) panels, and its Excel writer, which saves the workbook; JSZip and sql.js; the rules its page script's files share (`resources/tests/ui-files.js`), which `tests/test-ui-files.js` holds them to |
| `gitarr.txt` | [kvotab/gitarr](https://github.com/kvotab/gitarr) | nothing beyond the site's frame: its styles, menu, fonts and full-window bar |

## What a tool's repository holds

- **What its list names**, a file or a whole folder (with a closing `/`),
  always the tool's folder and its page.
- **What those files use**, read from the files themselves: what a page loads
  by its tags, what a style loads by `url()`, the icons that a web manifest
  names for the page as an app, and every quoted path in a script that names a
  file of this repository, read from the script's folder, from the top, and
  from each folder with a page in it (a script's address is read from its
  page's). A run of quoted pieces counts too, as in
  `os.path.join(HERE, '..', 'rb', 'tests', 'x.mat')`. Then what those use, and
  so on. Comments are left out of the reading, where a line starts one: they
  name files they do not use. A page at the top is a link, not a use: it comes
  only when the list names it.
- **The terms beside a file**: every licence or notice in its folder and the
  folders above it (so a tool's `LICENSE` comes with any of its files), and
  the `package.json` nearest above a script, which tells Node whether it is a
  module.
- **At the top**: `LICENSE` and `THIRD-PARTY-NOTICES.md` as they are here,
  `resources/tests/serve.py`, the server the READMEs say to serve it with, a
  README written for the tool's repository (its title and first paragraph
  come from the tool's own README), an `index.html` that opens the tool's page
  (the kvot mark's link home, `./index.html`, finds it), and a `.gitignore` of
  the lines of this one that apply to what it holds.
- **Changed on the way**: a link to a page at the top that the repository
  does not hold goes to the page on kvotab.se: in `site.js`'s menu, in a page
  (`href="./facsimile.html"`), in the HTML a script writes
  (`'<a href="privacy.html#google-drive">'`) and in a Markdown file. A page
  that a script opens to hand it data, as the Data Browser opens `smui.html`,
  is not a link: it has to be on the same server, and stays as it is. The
  section of the tool's README on fetching only this tool says that this
  repository is that, and a link in a Markdown file to any other file it does
  not hold goes to this repository on GitHub. The Data Browser's Google Drive
  settings (`rb/js/rb-drive-config.js`) are left empty, so that its button is
  not shown: Google lets it sign in from kvotab.se alone, and the site's API
  key, public there by design, does nothing anywhere else.

Never `CNAME`, `robots.txt`, `sitemap.xml`, `404.html` or the site's own
`index.html` and `README.md`: they are the site's.

What a script loads by a name made when it runs is not seen: a list names it
(the lists say why for each). That is found by serving a tool's repository
alone and running its tests there; a file it lacks is a 404 in the server's
log, or a test that cannot open it.

Everything comes from a commit of this repository, never from the working
tree, and from one that is on GitHub already (`origin/main` unless `--commit`
says otherwise): a tool's repository holds only what this one has published.
Files that git does not track, such as the test data kept out of this
repository, can never reach one.

## A list

```
# a note
repo: kvotab/pylab
description: what GitHub shows under the repository's name
run: python3 resources/tests/serve.py 8000     (run: again for each line)
open: http://127.0.0.1:8000/pylab.html
note: a sentence for the README, after what the repository holds (optional)

pylab.html
pylab/
kompartment/src/domain/gsa.js
- rb-vscode/dist/                               (left out though something names it)
```

## Publishing a tool

1. Push this repository's `main`: a tool's repository is made only from a
   commit that is on GitHub.
2. See what it will hold, and what brought each file from outside its folder:

       python3 scripts/tool-repos/build.py --list pylab

   It also lists the pages the tool links to and does not hold, and the
   folders its files name that it does not hold whole.
3. Write it into a new folder, serve that alone and run the tool's tests in
   it, as its README says:

       python3 scripts/tool-repos/build.py pylab --out /tmp/pylab-copy

4. Make the commit in a clone of the tool's repository, and push it:

       git clone https://github.com/kvotab/pylab.git /tmp/pylab
       python3 scripts/tool-repos/build.py pylab --into /tmp/pylab
       git -C /tmp/pylab push

   `--into` wants a clean clone. It replaces every file, commits only if
   anything changed, and names in the message the commit of this repository
   the files came from; the commit carries that commit's date, so the same
   files make the same commit.

A repository made for the first time:

    gh repo create kvotab/pylab --public --disable-wiki --disable-issues \
      --description "$(sed -n 's/^description: //p' scripts/tool-repos/pylab.txt)" \
      --homepage https://kvotab.se/pylab.html
    gh repo edit kvotab/pylab --enable-projects=false

**GitHub Pages stays off on every tool's repository.** With the site's own
domain on this account, GitHub serves each repository that has Pages at
kvotab.se/<repository>/, and kvotab.se/kompartment/ is this repository's
`kompartment/` folder. `gh api repos/kvotab/pylab/pages` answers 404 while
Pages is off. Push only `main`: a pushed `gh-pages` branch can turn it on.

`--carriers <path>` says which tools' repositories hold a file, for knowing
whose tests a change to a shared file calls for.

`resources/tests/site/test-tool-repos.py` checks that every list still makes
a repository from `HEAD`, with nothing in it that it cannot load.
