# Blockmodellen

Learn the bar model (*blockmodellen*, the Singapore model method) for maths
word problems: short explanations, worked examples to step through, and
problems where you draw the model yourself, one step of the method at a time.
Part and whole, comparison, times as many, fractions, before and after, ratio
and percentages. The page is in Swedish, written for pupils of about twelve.

**Page:** [`blockmodellen.html`](../blockmodellen.html) · **On the web:** <https://kvotab.se/blockmodellen.html>

## Running it

`blockmodellen.html` stays at the top of the repository, so that its address on
the site does not change. It loads its own files from this folder and the
site's shared ones from `resources/` and `vendors/`. To run it from a copy of
the repository, serve the repository's top folder:

```sh
python3 resources/tests/serve.py 8000
```

and open <http://127.0.0.1:8000/blockmodellen.html>.

### Only this tool

To fetch this tool without the rest of the repository:

```sh
git clone --depth 1 --filter=blob:none --sparse https://github.com/kvotab/kvotab.github.io.git
cd kvotab.github.io
git sparse-checkout set blockmodellen resources vendors
```

That fetches this folder and the site's shared `resources/` and `vendors/`, with
the pages at the top of the repository but not the history (drop `--depth 1` to
have it). Serve it as above. The other pages come along, but each needs its own
folder.

## What is in this folder

| Path | What it is |
|---|---|
| `js/blockmodellen-problems.js` | the problems, made from templates with numbers drawn at random, so that there is always a new one |
| `js/blockmodellen-draw.js` | drawing a model in SVG, and the drawing rules |
| `js/blockmodellen-game.js` | stars, days in a row, badges and what is remembered |
| `js/blockmodellen.js` | the page: the lessons, the steps and the practice |
| `css/blockmodellen.css` | the page's layout |
| `tests/` | the tests |

## Tests

```sh
node blockmodellen/tests/test-problems.js    # every template from 400 seeds, checked against itself
node blockmodellen/tests/test-game.js        # stars, days in a row, badges
python3 blockmodellen/tests/test-ui.py       # needs a server and a headless Chrome
```

[tests/README.md](tests/README.md) says what each test checks and against what,
and how to start the server and the headless Chrome that the browser tests
drive.

## Licence

Kvot AB's code in this folder is under the MIT licence: see [LICENSE](LICENSE).
The problems are written for this page. Everything the site uses from others is
listed in [THIRD-PARTY-NOTICES.md](../THIRD-PARTY-NOTICES.md).
