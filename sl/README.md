# SL departure boards

Live departures for SL commuter trains between Solna and Uppsala C, one page
for each direction, updated every 30 seconds from Trafiklab's SL Transport API.

**Pages:** [`solna.html`](../solna.html), [`uppsala.html`](../uppsala.html) · **On the web:** <https://kvotab.se/solna.html> and <https://kvotab.se/uppsala.html>

## Running it

`solna.html` and `uppsala.html` stay at the top of the repository, so that
their addresses on the site do not change. They load their own files from this
folder and the site's shared ones from `resources/` and `vendors/`. To run them
from a copy of the repository, serve the repository's top folder:

```sh
python3 resources/tests/serve.py 8000
```

and open <http://127.0.0.1:8000/solna.html> or
<http://127.0.0.1:8000/uppsala.html>.

### Only this tool

To fetch this tool without the rest of the repository:

```sh
git clone --depth 1 --filter=blob:none --sparse https://github.com/kvotab/kvotab.github.io.git
cd kvotab.github.io
git sparse-checkout set sl resources vendors
```

That fetches this folder and the site's shared `resources/` and `vendors/`, with
the pages at the top of the repository but not the history (drop `--depth 1` to
have it). Serve it as above. The other pages come along, but each needs its own
folder.

## What is in this folder

| Path | What it is |
|---|---|
| `js/sl-board.js` | the board, drawn from the SL Transport API; the two pages differ only in their configuration |
| `css/sl-board.css` | the board's style, from the site's theme |
| `workers/sl-vehicles.js` | a Cloudflare Worker that turns Trafiklab's GTFS-Realtime vehicle feed into JSON the boards can read; it keeps the API keys, which a static page could not keep secret |
| `workers/wrangler.toml` | deploying the Worker from the command line |

Without the Worker the boards run on the departure forecasts alone.

## Tests

The boards' tests are among the site's tests in `../resources/tests/site/`
(`test-chrome-sl-*.py`); its README,
[resources/tests/site/README.md](../resources/tests/site/README.md), says how
to run them.

## Licence

Kvot AB's code in this folder is under the MIT licence: see [LICENSE](LICENSE).
The departure and vehicle data are Trafiklab's (CC BY) and Trafikverket's, and
are credited on the pages. Everything the site uses from others is listed in
[THIRD-PARTY-NOTICES.md](../THIRD-PARTY-NOTICES.md).
