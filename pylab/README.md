# PyLAB

A desktop for MATLAB-language programs in the browser: a Command Window, an
Editor with breakpoints, the Workspace, the Current Folder, the Command History
and figure windows. What is typed or run is compiled to Python and run on NumPy
and SciPy in Pyodide, in the page, so nothing is installed and nothing leaves
the computer.

The files are kept in the browser, with what they were before each change, or
in a folder of the computer that is opened in the page (Chrome and Edge). After
a first visit the page works without a network, and it can be installed as an
app.

**Page:** [`pylab.html`](../pylab.html) · **On the web:** <https://kvotab.se/pylab.html>

## Running it

`pylab.html` stays at the top of the repository, so that its address on the
site does not change. It loads its own files from this folder and the site's
shared ones from `resources/` and `vendors/`. To run it from a copy of the
repository, serve the repository's top folder:

```sh
python3 resources/tests/serve.py 8000
```

and open <http://127.0.0.1:8000/pylab.html>.

`pylab-sw.js`, the service worker that answers from the copy kept for work
without a network, is at the top beside the page as well: a service worker
reaches only the addresses at or under its own place.

### Only this tool

To fetch this tool without the rest of the repository:

```sh
git clone --depth 1 --filter=blob:none --sparse https://github.com/kvotab/kvotab.github.io.git
cd kvotab.github.io
git sparse-checkout set pylab resources vendors
```

That fetches this folder and the site's shared `resources/` and `vendors/`, with
the pages at the top of the repository but not the history (drop `--depth 1` to
have it). Serve it as above. The other pages come along, but each needs its own
folder.

`tests/test_gsa.py` compares the sensitivity analyses with Kompartment's own
functions. For it, add the folder they are in:

```sh
git sparse-checkout add kompartment/src
```

## What is in this folder

| Path | What it is |
|---|---|
| `py/plab/` | the language and its library, in Python: the lexer and parser, the compiler to async Python, the runtime and its values, the built-in functions (one module per area, in `builtins/`), graphics objects, MAT-files and figure files, what an error means and what to do about it, where a program's names are used, and the examples a new home folder starts with |
| `js/` | the desktop: the dock and its panels, the editor and debugger, the Variables view, the views of Find Files, the profiler and published pages, the figure windows, a figure told in words for a screen reader, the Help browser with its guide, the search and the start page, the output beside the code, and the property inspector; the module worker that runs Pyodide (`pylab-worker.mjs`) and what keeps the files, in the browser and in a folder of the computer (`pylab-store.mjs`) |
| `css/` | the desktop's style |
| `images/start/` | the examples' pictures on the start page, taken in the page itself by `tests/start_pictures.py` |
| `js/pylab-offline.js`, `pylab.webmanifest` | the copy of the page, the interpreter and Python that opens it without a network, and the page as an app |
| `data/pylab-docs/` | the Help browser's function pages: written in `src/`, then built by `tests/pylab_docs.py`, which runs every example in PyLAB and keeps what it prints and draws |
| `scripts/gen-caret-face.py` | makes `PL Caret`, the font in `css/pylab.css` that has no letters, only an ascent and a descent: it centres the caret on the code in Safari |
| `scripts/gen-vernertab.py` | writes `py/plab/vernertab.py`, the coefficients of the Verner pairs behind ode78 and ode89 |
| `tests/` | the tests; [tests/README.md](tests/README.md) also maps where everything is in `py/plab/` |

## Tests

```sh
python3 pylab/tests/test_lang.py       # the language, natively: needs numpy and scipy
python3 pylab/tests/test_matfile.py    # MAT-files: needs h5py too
python3 pylab/tests/serve_kept.py 8811 # the server for the suites in a browser: Python fetched once and kept
python3 pylab/tests/test-ui.py         # the desktop: needs that server and a headless Chrome
python3 pylab/tests/test-ui-desk.py    # the Editor's and the desktop's aids, on the same server and Chrome
python3 pylab/tests/test-ui-work.py    # variables, files and programs worked on, on the same server and Chrome
python3 pylab/tests/test-ui-touch.py   # the page by finger and on a phone, on the same server and Chrome
python3 pylab/tests/test-ui-reader.py  # what a screen reader is told, by keys alone, on the same server and Chrome
python3 pylab/tests/test-ui-files.py   # the files: several tabs, earlier versions, deleted ones, a backup, on the same server and Chrome
python3 pylab/tests/test-ui-disk.py    # a folder of the computer open in the page, on the same server and Chrome
python3 pylab/tests/test-ui-errors.py  # errors and their explanations, on the same server and Chrome
python3 pylab/tests/test-ui-start.py   # the start page, the search, the guide, the start itself, on the same server and Chrome
python3 pylab/tests/test-ui-beside.py  # the output beside the code, on the same server and Chrome
python3 pylab/tests/test-ui-offline.py # without a network, and as an app: needs the same Chrome, no server
python3 pylab/tests/webkit.py 9331     # Safari's engine in Chrome's place, for the desktop's tests (on a Mac)
python3 pylab/tests/firefox.py 9341    # Firefox in Chrome's place, for the same tests
python3 pylab/tests/orca.py firefox http://127.0.0.1:8811/pylab.html < pylab/tests/orca-tour.txt    # what a real screen reader says (on Linux)
node pylab/tests/test-desk.js          # the helpers under those aids: needs Node only
node pylab/tests/test-store.js         # how files of several tabs are made one: needs Node only
node pylab/tests/test-disk.js          # a folder on a disk in step with the one in memory: needs Node only
node pylab/tests/test-search.js        # the search, the guide: needs Node only
```

There is a suite for each area of the library (`test_<area>.py`), run the same
way. [tests/README.md](tests/README.md) says what each test checks and against
what, and how to start the server and the headless Chrome that the browser
tests drive.

## Licence

Kvot AB's code in this folder is under the MIT licence: see [LICENSE](LICENSE).
The help texts and examples are written for this page: nothing is copied from
MathWorks documentation or software. Two files hold the work of others, under
the notices in LICENSE: `py/plab/odesolvers.py` uses SciPy's BDF method and its
initial step (BSD-3-Clause), and `py/plab/vernertab.py` holds coefficients read
from OrdinaryDiffEq.jl (MIT). Everything the site uses from others is listed in
[THIRD-PARTY-NOTICES.md](../THIRD-PARTY-NOTICES.md).
