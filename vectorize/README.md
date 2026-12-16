# Vectorize

Turn a drawing, scan or logo into a smooth SVG in the browser: drop, paste or
link an image, tune the smoothing, line weight and curves while you watch,
trace only the black lines of a coloured cartoon, take out the parts you do not
want, and download the vector file, or a poster to print over many sheets of
paper. Nothing is uploaded.

**Page:** [`vectorize.html`](../vectorize.html) · **On the web:** <https://kvotab.se/vectorize.html>

## Running it

`vectorize.html` stays at the top of the repository, so that its address on the
site does not change. It loads its own files from this folder and the site's
shared ones from `resources/` and `vendors/`. To run it from a copy of the
repository, serve the repository's top folder:

```sh
python3 resources/tests/serve.py 8000
```

and open <http://127.0.0.1:8000/vectorize.html>.

### Only this tool

To fetch this tool without the rest of the repository:

```sh
git clone --depth 1 --filter=blob:none --sparse https://github.com/kvotab/kvotab.github.io.git
cd kvotab.github.io
git sparse-checkout set vectorize resources vendors
```

That fetches this folder and the site's shared `resources/` and `vendors/`, with
the pages at the top of the repository but not the history (drop `--depth 1` to
have it). Serve it as above. The other pages come along, but each needs its own
folder.

## What is in this folder

| Path | What it is |
|---|---|
| `js/vectorize-trace.js` | the tracing engine: a raster image to filled outlines drawn with smooth curves, as SVG path data |
| `js/vectorize-poster.js` | the poster PDF: the drawing printed large, over as many sheets of A4 or Letter as it takes |
| `js/vectorize.js` | the page: getting an image in, the settings, the two panes and the download; the tracing runs in a worker |
| `css/vectorize.css` | the page's layout |
| `tests/` | the tests |

## Tests

```sh
node vectorize/tests/test-trace.js     # a few seconds
node vectorize/tests/test-poster.js
python3 vectorize/tests/test-ui.py     # needs a server and a headless Chrome
```

Every image the tests use is drawn by the tests, or is the page's own sample.
[tests/README.md](tests/README.md) says what each test checks and against what,
and how to start the server and the headless Chrome that the browser tests
drive.

## Licence

Kvot AB's code in this folder is under the MIT licence: see [LICENSE](LICENSE).
Everything the site uses from others is listed in
[THIRD-PARTY-NOTICES.md](../THIRD-PARTY-NOTICES.md).
