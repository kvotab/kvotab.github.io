# SKB QC Summary

How far the QC review of the input data has come: the review columns of the
source workbooks, the input sets traced back to them, and the calculation cases
that read them. Everything is processed locally in the browser.

**Page:** [`skb_qa_summary.html`](../skb_qa_summary.html) · **On the web:** <https://kvotab.se/skb_qa_summary.html>

What it does with the folders and files given to it:

- **Overview**: how much is approved, by status, reviewer, workbook, sheet,
  input set or case, what needs attention or is worth a look, and what has
  moved since an earlier state. A name filters the page to it; a number opens
  the parameters it counts.
- **Parameters** and **Data points**: every parameter with its value, unit,
  distribution, review and reference, and the rows behind it. An ID opens the
  parameter beside the list: its time series as a chart, its review, where it
  stands in the workbook, and the input sets and cases that use it.
- **Files**: the source workbooks, and the input-set exports with each value
  traced to its row and compared with it. An export that holds another value
  than its workbook does now is out of date.
- **Cases**: the calculation cases, the input they read and how far its review
  has come.
- **Compare**: the review with an earlier state (a snapshot saved here, or how
  it stood before the last reading), and two workbooks, input sets or cases
  with each other.

What is shown can be saved as an Excel workbook, as CSV, or as a work list with
a sheet for each reviewer, printed, or passed on as a link to the view. The
link holds the filters, not the files.

**Try an example** on the start page shows all of it with invented data.

## Folders, and reading them again

A folder is read with all its subfolders, and every row keeps the folder its
workbook came from. **Read again** reads only the files that have changed.

| | Chrome, Edge | Safari |
|---|---|---|
| A folder dropped on the page | is read again by a press | is read again by a press |
| A folder chosen in the browser's dialog | is read again by a press | has to be chosen again; only what has changed is read |
| Files changed since they were read | the button says how many | the button cannot tell |
| Folders of earlier visits | the last four can be opened from the start page | not kept |

Firefox has the means Safari has; it has not been tried.

Chrome leaves some files out of a folder that is *chosen*, without a word:
those whose name holds `"`, `*`, `:`, `<`, `>`, `?`, `|` or `\`, begins with
`~`, begins or ends with a space, ends with a dot, or is one that Windows keeps
for itself (`con.xlsx`). A slash in a name in the Finder is such a colon. In a
folder that is *dropped*, the page finds them.

Excel's own `~$` files, hidden files and hidden folders are passed over.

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
| `js/skb-qa-base.js` | what the other scripts share: the statuses, values and units as they are compared, names in order, texts |
| `js/skb-qa-model.js` | the parameters, what is checked in them, and the exports traced back to the workbooks |
| `js/skb-qa-compare.js` | what differs between two states, workbooks, input sets or cases; the snapshots |
| `js/skb-qa-files.js` | what is dropped or chosen: folders walked, files read a few at a time, read again |
| `js/skb-qa-keep.js` | the folders of earlier visits, in the browser's database |
| `js/skb-qa-filters.js` | the filters, the search, the steps of the browser's Back and the links to a view |
| `js/skb-qa-views.js` | the views: Overview, Parameters, Data points, Files |
| `js/skb-qa-cases.js` | the view of the calculation cases |
| `js/skb-qa-changes.js` | the view of what differs |
| `js/skb-qa-card.js` | the panel of one parameter, with its chart |
| `js/skb-qa-export.js` | what can be saved: Excel, CSV, the work list, the link |
| `js/skb-qa-help.js` | the texts behind the (i) buttons |
| `js/skb-qa-example.js` | the example, made up in the browser |
| `js/skb-qa-ui.js` | lists, menus, hints and messages, and what is remembered of the reader's choices |
| `js/skb-qa-app.js` | the page put together: buttons, keys, drops |
| `js/skb-qa-sheet.js` | what a sheet is, and what is kept of its rows, for both readers |
| `js/skb-qa-read.mjs` | one workbook read: its QC sheets and input-set exports |
| `js/skb-qa-worker.mjs` | reading several workbooks at once, off the page |
| `js/skb-qa-config.mjs` | the calculation cases: what their TOML files say, and how a case reaches the workbooks its data come from |
| `js/xlsx-stream.mjs` | a streaming reader for the cells of large .xlsx and .xlsm workbooks |
| `css/skb-qa-summary.css` | the page's layout, on paper too |
| `tests/` | the tests |

## Tests

```sh
node skb_qa_summary/tests/test-config.mjs
node skb_qa_summary/tests/test-model.mjs
node skb_qa_summary/tests/test-xlsx-stream.mjs
python3 skb_qa_summary/tests/test-ui.py        # these three need a server
python3 skb_qa_summary/tests/test-ui-work.py   # and a headless Chrome
python3 skb_qa_summary/tests/test-ui-again.py
```

The tests make the workbooks they read. [tests/README.md](tests/README.md) says
what each test checks and against what, and how to start the server and the
headless Chrome that the browser tests drive.

## Licence

Kvot AB's code in this folder is under the MIT licence: see [LICENSE](LICENSE).
It reads TOML with smol-toml, and .xls and .xlsb files with SheetJS, both served
from `../vendors/js/` under their own licences; the Excel files it saves are
packed by JSZip, fetched from cdnjs when one is asked for. Everything the site
uses from others is listed in
[THIRD-PARTY-NOTICES.md](../THIRD-PARTY-NOTICES.md).
