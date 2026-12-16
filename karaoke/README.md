# Karaoke

A karaoke player: song lyrics shown in time with a YouTube video, with a simple
editor for the time codes. The page is in Swedish.

**Page:** [`karaoke.html`](../karaoke.html) · **On the web:** <https://kvotab.se/karaoke.html>

The page is one file, `karaoke.html`. This folder holds
`karaoke-editor-state-femman.json`, a saved state of its editor: the page's
export writes such a file, and *Import JSON* reads one back.

## Running it

`karaoke.html` stays at the top of the repository, so that its address on the
site does not change. To run it from a copy of the repository, serve the
repository's top folder:

```sh
python3 resources/tests/serve.py 8000
```

and open <http://127.0.0.1:8000/karaoke.html>.

### Only this tool

To fetch this tool without the rest of the repository:

```sh
git clone --depth 1 --filter=blob:none --sparse https://github.com/kvotab/kvotab.github.io.git
cd kvotab.github.io
git sparse-checkout set karaoke resources vendors
```

That fetches this folder and the site's shared `resources/` and `vendors/`, with
the pages at the top of the repository but not the history (drop `--depth 1` to
have it). Serve it as above. The other pages come along, but each needs its own
folder.

## Licence

The page's code is under the site's MIT licence: see [LICENSE](../LICENSE). The
video is played by YouTube's player, under YouTube's terms.
