# Gitarrstämmare

Tune an acoustic guitar in standard tuning, E A D G B E, with the microphone of
a phone or a computer. The page hears which string you pluck and shows on the
headstock which tuning peg to turn, and which way. The page is in Swedish.

**Page:** [`gitarr.html`](../gitarr.html) · **On the web:** <https://kvotab.se/gitarr.html>

## Running it

`gitarr.html` stays at the top of the repository, so that its address on the
site does not change. It loads its own files from this folder and the site's
shared ones from `resources/` and `vendors/`. To run it from a copy of the
repository, serve the repository's top folder:

```sh
python3 resources/tests/serve.py 8000
```

and open <http://127.0.0.1:8000/gitarr.html>.

The browser asks for the microphone; it allows it on `127.0.0.1` and
`localhost` as on the site.

### Only this tool

To fetch this tool without the rest of the repository:

```sh
git clone --depth 1 --filter=blob:none --sparse https://github.com/kvotab/kvotab.github.io.git
cd kvotab.github.io
git sparse-checkout set gitarr resources vendors
```

That fetches this folder and the site's shared `resources/` and `vendors/`, with
the pages at the top of the repository but not the history (drop `--depth 1` to
have it). Serve it as above. The other pages come along, but each needs its own
folder.

## What is in this folder

| Path | What it is |
|---|---|
| `js/gitarr-pitch.js` | the ear: which string is played, and how far out it is (YIN, with a guard against taking the low E for its octave) |
| `js/gitarr.js` | the page: the headstock, the microphone, and the loop that turns what is heard into the peg to turn |
| `css/gitarr.css` | the page's layout |
| `tests/` | the tests, which hear plucked strings made by `tests/synth.js` |

The piano page uses `js/gitarr-pitch.js` too.

## Tests

```sh
node gitarr/tests/test-pitch.js     # the ear, about 15 s
python3 gitarr/tests/test-ui.py     # needs a server and a headless Chrome
```

[tests/README.md](tests/README.md) says what each test checks and against what,
and how to start the server and the headless Chrome that the browser tests
drive.

## Licence

Kvot AB's code in this folder is under the MIT licence: see [LICENSE](LICENSE).
Everything the site uses from others is listed in
[THIRD-PARTY-NOTICES.md](../THIRD-PARTY-NOTICES.md).
