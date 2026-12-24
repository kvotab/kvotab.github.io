# SKB QC Summary tests

Three tests run in Node and three drive `skb_qa_summary.html` in headless
Chrome over its debugging port (CDP). Each prints a line for every check and
exits 0 when all of them pass. Nothing but the scripts is checked in: every
workbook is written anew for each run, with invented contents.

| Test | What it checks |
|---|---|
| `test-config.mjs` | the rules that tie a calculation case to its workbooks (`js/skb-qa-config.mjs`) |
| `test-xlsx-stream.mjs` | the streaming reader for `.xlsx` and `.xlsm` (`js/xlsx-stream.mjs`), and what is read out of a workbook (`js/skb-qa-read.mjs`, `js/skb-qa-sheet.js`) |
| `test-model.mjs` | what the page makes of the rows: statuses, values and units compared, parameters and what is checked in them, exports traced and compared, input sets and cases, snapshots and differences (`js/skb-qa-base.js`, `-model.js`, `-compare.js`) |
| `test-ui.py` | how files get in: folders and files dropped and chosen, the cases, the exports, stopped readings |
| `test-ui-work.py` | what can be done with what was read, by mouse and keys, on the page's own example: numbers, filters, search, panel, steps back, comparisons, exports, paper, every window size |
| `test-ui-again.py` | the same files again and files from elsewhere: Read again, folders of earlier visits, links to a view, snapshots, names with å, ä and ö written in either way, names and texts full of markup, the page opened from disk |

    node skb_qa_summary/tests/test-config.mjs
    node skb_qa_summary/tests/test-xlsx-stream.mjs
    node skb_qa_summary/tests/test-model.mjs

    python3 resources/tests/serve.py 8765  # from the repository root
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" \
      --headless=new --mute-audio --remote-debugging-port=9222 --no-first-run \
      --user-data-dir=<a fresh directory> about:blank
    python3 skb_qa_summary/tests/test-ui.py
    python3 skb_qa_summary/tests/test-ui-work.py
    python3 skb_qa_summary/tests/test-ui-again.py

The page tests need `openpyxl` and `websockets`, and take a few seconds each.
`QC_HTTP_PORT` and `QC_CDP_PORT` choose other ports. Each test has a browser
context of its own, with its own storage, so all three can run at the same
time against one Chrome. On a loaded machine `QC_WAIT=60` lets every wait last
up to a minute instead of 20 seconds.

`qcpage.py` is what the page tests share: the folders they read and the tab
they drive.

## In Safari's engine

`rb/tests/webkit.py` (macOS) answers in Chrome's place with WebKit, in windows
that are not on the screen. The page tests run in it as they are:

    python3 rb/tests/webkit.py 9395
    QC_CDP_PORT=9395 python3 skb_qa_summary/tests/test-ui.py

What Chrome alone has is left out there: handles to folders and the folders of
earlier visits, the accessibility tree, the paper and the page opened from
disk. Safari itself, Firefox and a real phone are not driven by any test.

## Calculation cases

TOML files are read beside the workbooks. `link.toml` and `data.toml` are
special, and every other TOML file is a calculation case. The rules are those
the calculation-case code applies when it builds the parameter files:

- a case's `parameter_files`, and a domain's own, are `<set>.h5`, built by
  the input set `<set>` of `link.toml`;
- a set lists its data files under `files`, or takes those of `init_file`
  without its `skip` and with its `add`. A `_det` name is the deterministic
  copy of a data file;
- a data file's workbook is `<path>/<name>.xlsx` under the Excel folder, and
  `sheet_names` keeps only those sheets. With a `raw_path` it also has raw
  data, which may stand in for the workbook: its workbook is looked for all
  the same, and only one without raw data lacks it when none is found.

`test-config.mjs` checks these rules on their own, on small TOML texts parsed
with the page's own copy of smol-toml: chains, loops, skips of names a set does
not have, which copy of a workbook is taken, and the checks the page lists. A
set or data file called `constructor` must stay a name.

`test-ui.py` writes a configuration of three cases, with a broken TOML file
beside them. It drops the config folder alone, then its Excel folder, and
checks each case's input, the QC counted from its workbooks, the case filter
(only the sheets `data.toml` names) and the case details. One case's
description carries `<b>`, a `<script>` and an `<img onerror>`: the bold must
show, and nothing may run.

Real configurations are client data, never part of this repository. To try
one, drop its config and excel folders on the page.

## Input-set exports

An export is the workbook the calculation-case code writes for an input set
(`<set>.h5`): one row per value, with the workbook, sheet and row it was read
from in the columns `file`, `sheet` and `row`. The page traces each value to
its QC row once every workbook is read:

- a source is matched by its path below the folder called `excel`, so an
  export made on another machine still finds `excel/base_case/x.xlsx`;
- an ID on one row is that row; a time point (a value with a time) is the
  next of its ID's rows, since the export gives a time point its place among
  the sheet's time series rather than its row; a value without a time on
  several rows is the row the export names, or the last, which the import
  kept;
- raw data (a source outside an `excel` folder) have no row of their own, but
  the workbooks may hold a register with a row for each delivery. A value is
  then traced to its delivery's row, by the delivery's number in the path;
- the rest is counted by why: raw data without such a row, no source, a
  workbook not read, a sheet without the QC columns, a row no longer there.

Then the value, time and distribution of the export are compared with the
row's, to twelve digits. An export is out of date when one of them differs, when
a workbook has not been read or when a row is no longer there. A whole series
moved by one amount, in time or in value, and a unit that is another than the
workbook's are told, but do not make the export out of date.

`test-model.mjs` has each of these rules on rows of its own. `test-ui.py`
writes an Excel folder and a QC folder with one value of each kind and a time
series whose rows the export gives wrongly, and checks the counts and the rows
traced, the Input set filter, the Files view under a reviewer filter, the
export's sources when opened and the file list as CSV; and the same tracing
where there are no workers, where the browser refuses to start one, and where
one breaks as it starts.

## The folders of `test-ui.py`

The tree holds, on purpose:

- two workbooks called `params.xlsx` in two folders. They must count as two
  files, and the ID they share as two parameters, neither flagged for it: a
  variant's workbook gives its own value for an ID of the common one;
- a parameter whose two rows disagree on status, under two reviewers, which
  must be flagged for both;
- a `.xlsm`, an `.xls` (written with the page's own SheetJS, as openpyxl cannot
  write BIFF) and a sheet still headed QA rather than QC;
- a sheet whose header is in row 3: its rows must come out as Excel's 4 and 5,
  from the page's own reader and from SheetJS;
- a data sheet before the QC sheet;
- what a real folder holds besides workbooks: an Excel `~$` owner file, a
  macOS `._` copy, a hidden folder with a valid QC workbook in it, and a text
  file. None of them may be read;
- a workbook cut short (a plain text file will not do here: SheetJS reads text
  as a one-cell sheet), a folder with no workbook, and twelve small workbooks
  for stopping a reading part-way.

## The example, and markup in names

The example of the start page (`js/skb-qa-example.js`) has one of everything
the page looks for, and its numbers in `test-ui-work.py` are worked out by hand
from it. A change to the example needs them worked out again, not copied from
the page.

`test-ui-again.py` reads a folder whose own name, files, sheets, IDs, units,
reviewers, comments, statuses and references are markup that would run a script,
begin with `=`, or are words such as `constructor`. It opens every view, list,
panel and hint, and looks for elements the markup made. The markup begins with
`">`: without the quotation mark, a text put unescaped into an attribute would
not show.

## How the browser is driven

- **Folder drop**: `Input.dispatchDragEvent` with a directory path in
  `data.files`. The page gets a trusted drop whose item has a real
  `FileSystemDirectoryEntry` and, in Chrome, a real handle.
- **Folder picker**: `DOM.setFileInputFiles` with a directory path on the
  `webkitdirectory` input. Chrome lists a folder only for the tab in front and
  calls the choice off for any other, so the test brings its tab in front and
  chooses again when another test's came between. Chrome's own dialog, which
  gives a handle, is stood in for by a folder of the browser's private storage.
- **Waiting for a reading**: every reading replaces the page's `queue` promise.
  The tests keep the old one, wait until it has been replaced (which proves
  that the reading was queued), then await `queue` until it stops changing.
  Polling for "nothing is being read" can return before the drop has been
  handled at all.
- **Stop and Clear all part-way**: a `MutationObserver` on the status line
  clicks the button as soon as "Reading 3 of 12" appears. The observer runs
  before the page reads the next workbook, so the result is the same on every
  run: three workbooks are kept on Stop, none on Clear all.
- **Which chooser opened**: with `Page.setInterceptFileChooserDialog`, the
  `Page.fileChooserOpened` event names the input by `backendNodeId`.
- **An item with no entry** (a mail attachment, say) is a synthetic drop of a
  `File` made in the page. Chrome gives such an item no `webkitGetAsEntry()`,
  and Safari one that leads nowhere; both must be read as a file on its own.
- **What the page saves**: the click on its download link is caught and the
  file read from its address, so nothing is downloaded. Excel files are read
  back with openpyxl.
- **Every number**: `PRESS_ALL` in `test-ui-work.py` presses every number of a
  view, under sixteen filters, and compares it with the parameters that are
  then listed. It keeps the page from noting each step for Back, as Chrome
  drops `pushState` calls beyond some 200 in ten seconds.
- **SheetJS**: the tests check that the page loads its own copy from
  `vendors/js/` only when a workbook needs it, that the loaded `XLSX.version`
  is the one in the file name, and that it is 0.20.2 or later. Versions before
  0.19.3 have a prototype-pollution flaw (CVE-2023-30533) and versions before
  0.20.2 a slow-regex flaw (CVE-2024-22363), both triggered by crafted files.
- **Layout**: at twelve window sizes, from 320 × 568 to a wide screen, no
  sideways scroll, and every list and menu inside the window. On a phone,
  fields must be 16 px (iOS zooms into smaller ones and stays zoomed). In the
  dark theme, each tile's number must contrast 4.5:1 or more with its tile;
  colours are read back through a canvas, because a `color-mix()` background
  computes to `color(srgb …)`, not `rgb()`.
