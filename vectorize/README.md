# Vectorize

Turn a drawing, scan, photograph or logo into a smooth SVG in the browser: drop,
paste or link an image and tune the smoothing, the line weight and the curves
while you watch. Trace everything dark, only the black lines of a coloured
cartoon, light lines on a dark ground, or every colour, a shape for each. Uneven
light is evened out, a photographed sheet of paper is put straight, and a part
of the picture can be cut out. In the vector, take parts out, erase, draw what
is missing, and change a colour or leave it out. Save it as SVG, PNG, PDF or DXF
at the size you want, print it, or make a poster over many sheets of paper.
Nothing is uploaded.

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

The scripts are plain ones, each with one name of its own. The first six have no
page in them, so Node runs them for the tests:

| Path | What it is |
|---|---|
| `js/vectorize-trace.js` | the tracing engine, run in a worker: a raster image to filled outlines drawn with smooth curves, as SVG path data; the edits made on it |
| `js/vectorize-colour.js` | tracing in colours: the picture's palette, the colour of every pixel, a shape for each colour and the black lines on top; and what a picture is like, which the page's offers go by |
| `js/vectorize-light.js` | uneven light, found and evened out |
| `js/vectorize-frame.js` | the part of a picture that is traced: cropped, turned, mirrored or straightened; the sheet of paper in a photograph |
| `js/vectorize-out.js` | the drawing as SVG and DXF, its size in pixels, millimetres, centimetres or inches, the density of a PNG, and how large an SVG is that is opened |
| `js/vectorize-poster.js` | the PDFs: one page as large as the drawing is to be, and the poster, the drawing printed large over as many sheets of A4 or Letter as it takes |
| `js/vectorize.js` | the page: getting an image in, the settings, the worker, the two panes and the keys; its top says what the others below are for |
| `js/vectorize-edit.js`, `js/vectorize-palette.js`, `js/vectorize-crop.js`, `js/vectorize-save.js`, `js/vectorize-keep.js` | the tools over the vector and Undo, the colours' swatches, the *Crop and turn* dialog, the files with the poster's dialog and the printer, and the last picture, kept in the browser |
| `js/vectorize-samples.js`, `js/vectorize-topics.js` | the pictures to try the page on, painted when they are asked for, and what each (i) says |
| `css/vectorize.css` | the page's layout |
| `tests/` | the tests |

## Tests

```sh
node vectorize/tests/test-trace.js     # the tracing, the black lines, the edits
node vectorize/tests/test-colour.js    # tracing in colours
node vectorize/tests/test-light.js     # uneven light
node vectorize/tests/test-frame.js     # crop, turn, straighten, and the sheet of paper
node vectorize/tests/test-out.js       # SVG, DXF and a PNG's density
node vectorize/tests/test-poster.js    # the PDFs
python3 vectorize/tests/test-ui.py     # the page; needs a server and a headless Chrome
python3 vectorize/tests/test-webkit.py # the same in Safari's engine; needs a server, on a Mac
```

Every image the tests use is painted by the tests, so its true lines and colours
are known, or is the page's own sample.
[tests/README.md](tests/README.md) says what each test checks and against what,
and how to start the server and the headless Chrome that the browser tests
drive.

## Licence

Kvot AB's code in this folder is under the MIT licence: see [LICENSE](LICENSE).
Everything the site uses from others is listed in
[THIRD-PARTY-NOTICES.md](../THIRD-PARTY-NOTICES.md).
