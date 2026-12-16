# Svensk text

Translate English subtitles (.srt or .vtt) into Swedish in the browser, for
free. Whole sentences go to the translator instead of single subtitles, fillers
and sound descriptions are left out, and every subtitle is checked against
Swedish subtitling limits. The translating is done on your own computer, by the
translator built into Chrome and Edge or by an open model.

**Page:** [`svensk_text.html`](../svensk_text.html) · **On the web:** <https://kvotab.se/svensk_text.html>

`svensk-text-free.html`, also at the top of the repository, is a standalone
copy in one file, without the site's header and footer or its shared files.

## Running it

`svensk_text.html` stays at the top of the repository, so that its address on
the site does not change. It loads its own files from this folder and the
site's shared ones from `resources/` and `vendors/`. To run it from a copy of
the repository, serve the repository's top folder:

```sh
python3 resources/tests/serve.py 8000
```

and open <http://127.0.0.1:8000/svensk_text.html>.

### Only this tool

To fetch this tool without the rest of the repository:

```sh
git clone --depth 1 --filter=blob:none --sparse https://github.com/kvotab/kvotab.github.io.git
cd kvotab.github.io
git sparse-checkout set svensk_text resources vendors
```

That fetches this folder and the site's shared `resources/` and `vendors/`, with
the pages at the top of the repository but not the history (drop `--depth 1` to
have it). Serve it as above. The other pages come along, but each needs its own
folder.

## What is in this folder

| Path | What it is |
|---|---|
| `js/svensk_text-core.js` | the subtitle work around the translator: reading .srt and .vtt, what is left out, whole sentences for the translator and the Swedish divided over the subtitles again, and the check against the subtitling limits |
| `js/svensk_text.js` | the page: the translators, the preview, the rules and saving |
| `css/svensk_text.css` | the page's layout |
| `tests/` | the tests |

## Tests

```sh
node svensk_text/tests/test-core.js     # under a second
python3 svensk_text/tests/test-ui.py    # needs a server and a headless Chrome
```

Neither needs a translator: the page test puts a stand-in in place of Chrome's.
[tests/README.md](tests/README.md) says what each test checks and against what,
and how to start the server and the headless Chrome that the browser tests
drive.

## Licence

Kvot AB's code in this folder is under the MIT licence: see [LICENSE](LICENSE).
The open model is the Helsinki-NLP group's OPUS-MT English–Swedish model
(Apache-2.0), run with Transformers.js (Apache-2.0) and ONNX Runtime Web (MIT);
all three are fetched from their publishers when that model is chosen.
Everything the site uses from others is listed in
[THIRD-PARTY-NOTICES.md](../THIRD-PARTY-NOTICES.md).
