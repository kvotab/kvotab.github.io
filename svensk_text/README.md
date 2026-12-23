# Svensk text

Translate English subtitles into Swedish in the browser, for free: a .srt, .vtt
or .ass file, or the subtitles inside an .mkv, .webm, .mp4 or .mov film. Whole
sentences go to the translator instead of single subtitles, fillers, sound
descriptions and adverts are left out, and every subtitle is checked against
Swedish subtitling limits. The translating is done on your own computer, by the
translator built into Chrome and Edge or by an open model.

**Page:** [`svensk_text.html`](../svensk_text.html) · **On the web:** <https://kvotab.se/svensk_text.html>

On the page:

- **What needs a look** is listed with what is wrong and what would help: a
  shorter wording that keeps the most of what is said, the two halves of a
  sentence as one subtitle, a moment longer on the screen.
- **The preview** shows a subtitle as a television does, with the film behind
  it when one is opened, over a timeline of them all.
- **Everything can be changed:** the Swedish; the English, which is then
  translated anew; the times; a word all through, by the search; two subtitles
  joined, one split, any one left out. Every step can be taken back.
- **The times** of them all can be moved, stretched from one frame rate to
  another, or fitted to the film by two lines heard in it.
- **A finished Swedish file** can be checked by itself or put beside the
  English.
- **It is saved** as .srt or .vtt, in UTF-8 or Windows-1252, in Swedish alone
  or with the English under it.

`svensk-text-free.html`, also at the top of the repository, is a standalone
page in one file, without the site's header and footer or its shared files. It
translates, checks and saves, and has nothing of the films, the shorter
wordings, the search or the taking back.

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
| `js/svensk_text-core.js` | the subtitle work around the translator: reading .srt, .vtt and .ass, captions that roll taken a line at a time, a file all in capitals put in ordinary letters, what is left out, whole sentences for the translator and the Swedish divided over the subtitles again, the phrasebook and the mending of the usual slips, when each subtitle comes and goes, the check against the subtitling limits, and the file that is saved |
| `js/svensk_text-shorter.js` | the shorter wordings: what may go or be said in a shorter word, how much is lost by it, and the search for the wording that keeps the most and fits |
| `js/svensk_text-work.js` | what is done to the list: steps that can be taken back, the times moved and stretched, subtitles joined and split, a Swedish file laid beside the English |
| `js/svensk_text-film.js` | the subtitles inside a film file, read without reading more of the film than is needed |
| `js/svensk_text-ui*.js` | the page, in files that share one object (`svensk_text-ui-core.js` lists them) |
| `css/svensk_text.css` | the page's layout |
| `tests/` | the tests |

The first four scripts have no page in them and run in Node as they are.

## Tests

```sh
node svensk_text/tests/test-core.js       # the text, on its way to the translator and back
node svensk_text/tests/test-shorter.js    # the shorter wordings
node svensk_text/tests/test-work.js       # the list: steps, times, joining and splitting
node svensk_text/tests/test-film.js       # the subtitles inside a film
node svensk_text/tests/test-ui-files.js   # the page's files against the rules they share
python3 svensk_text/tests/test-ui.py      # the page: needs a server and a headless Chrome
```

None needs a translator: the page test puts a stand-in in place of Chrome's.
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
