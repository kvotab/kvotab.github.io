# SKB QC Summary

How far the QC review of the input data has come: the review columns of the
source workbooks, the input sets traced back to them, and the calculation cases
that read them, with filters, a list of the files that match, and CSV export.
Everything is processed locally in the browser.

**Page:** [`skb_qa_summary.html`](../skb_qa_summary.html) · **On the web:** <https://kvotab.se/skb_qa_summary.html>

Workbooks come in dropped or chosen one by one, or as whole folders, and every
row keeps the folder its workbook came from.

## Running it

`skb_qa_summary.html` stays at the top of the repository, so that its address
on the site does not change. It loads its own files from this folder and the
site's shared ones from `resources/` and `vendors/`. To run it from a copy of
the repository, serve the repository's top folder:

```sh
python3 resources/tests/serve.py 8000
```

and open <http://127.0.0.1:8000/skb_qa_summary.html>.

### Only this tool

To fetch this tool without the rest of the repository:

```sh
git clone --depth 1 --filter=blob:none --sparse https://github.com/kvotab/kvotab.github.io.git
cd kvotab.github.io
git sparse-checkout set skb_qa_summary resources vendors
```

That fetches this folder and the site's shared `resources/` and `vendors/`, with
the pages at the top of the repository but not the history (drop `--depth 1` to
have it). Serve it as above. The other pages come along, but each needs its own
folder.

## What is in this folder

| Path | What it is |
|---|---|
| `js/skb-qa-summary.js` | the page: the files read, the filters and the views |
| `js/skb-qa-read.mjs` | what the page reads out of one workbook: QC sheets and parameter exports |
| `js/skb-qa-worker.mjs` | reading several workbooks at once, off the page |
| `js/skb-qa-config.mjs` | the calculation cases: what their TOML files say, and how a case reaches the workbooks its data come from |
| `js/xlsx-stream.mjs` | a streaming reader for the cells of large .xlsx and .xlsm workbooks, which reads only the columns asked for |
| `css/skb-qa-summary.css` | the page's layout |
| `tests/` | the tests |

## Tests

```sh
node skb_qa_summary/tests/test-config.mjs
node skb_qa_summary/tests/test-xlsx-stream.mjs
python3 skb_qa_summary/tests/test-ui.py     # needs a server and a headless Chrome
```

The tests make the workbooks they read. [tests/README.md](tests/README.md) says
what each test checks and against what, and how to start the server and the
headless Chrome that the browser tests drive.

## Licence

Kvot AB's code in this folder is under the MIT licence: see [LICENSE](LICENSE).
It reads TOML with smol-toml and writes and reads Excel files with SheetJS,
both served from `../vendors/js/` under their own licences. Everything the site
uses from others is listed in
[THIRD-PARTY-NOTICES.md](../THIRD-PARTY-NOTICES.md).
