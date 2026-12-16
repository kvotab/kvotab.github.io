# FARF31 Far-Field Transport

Far-field radionuclide transport along a stream tube, the model of SKB's FARF31
in the browser: advection and dispersion, matrix diffusion into rock of finite
depth with linear sorption, sorption on the fracture surfaces as an option, and
radioactive chain decay, solved in the Laplace domain and convolved with the
release you give.

**Page:** [`FARF31.html`](../FARF31.html) · **On the web:** <https://kvotab.se/FARF31.html>

It reads and writes FARF31's own input and output files, so a case set up for
the original can be run here and compared.

## Running it

`FARF31.html` stays at the top of the repository, so that its address on the
site does not change. It loads its own files from this folder and the site's
shared ones from `resources/` and `vendors/`. To run it from a copy of the
repository, serve the repository's top folder:

```sh
python3 resources/tests/serve.py 8000
```

and open <http://127.0.0.1:8000/FARF31.html>.

### Only this tool

To fetch this tool without the rest of the repository:

```sh
git clone --depth 1 --filter=blob:none --sparse https://github.com/kvotab/kvotab.github.io.git
cd kvotab.github.io
git sparse-checkout set farf31 resources vendors
```

That fetches this folder and the site's shared `resources/` and `vendors/`, with
the pages at the top of the repository but not the history (drop `--depth 1` to
have it). Serve it as above. The other pages come along, but each needs its own
folder.

## What is in this folder

| Path | What it is |
|---|---|
| `js/farf31-model.js` | the model: the solution in the Laplace domain, its numerical inversion and the convolution with the release |
| `js/farf31-io.js` | readers and writers for FARF31's files (`in.dat`, `in.par`, `in.ts`, the `.prm` file, `out.ts`) and the page's own |
| `js/farf31-data.js` | the half-lives, chains and examples the presets use |
| `js/farf31-worker.js` | the calculation off the page |
| `js/farf31-ui.js` | the page |
| `css/farf31.css` | the page's layout |
| `tests/` | the tests, with input files in `tests/fixture/` and reference values in `tests/ref/` |

## Tests

```sh
node farf31/tests/test-model.js
python3 farf31/tests/test-ui.py           # needs a server and a headless Chrome
python3 farf31/tests/gen-mpmath-ref.py    # rewrites tests/ref/mpmath-ref.json
```

The model is checked against closed forms and against an independent inversion
in mpmath. [tests/README.md](tests/README.md) says what each test checks and
against what, and how to start the server and the headless Chrome that the
browser tests drive.

## Licence

Kvot AB's code in this folder is under the MIT licence: see [LICENSE](LICENSE).
The page is written from the published description of the model (Norman and
Kjellbert 1990, SKB TR 90-01; SKB R-04-51, section 3), and contains no code of
FARF31. Everything the site uses from others is listed in
[THIRD-PARTY-NOTICES.md](../THIRD-PARTY-NOTICES.md).
