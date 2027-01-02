# Tests for arsredovisning.html

Two tests run under Node, on the page's scripts that have nothing of the page in
them; one drives the page in a headless Chrome.

| Test | What it tests | Checks |
|---|---|---|
| `test-rules.js` | from an accounting program's file to the report's numbers: the file read, the accounts' items, the statements in whole kronor, the notes, what is missing and what is worth a look | 251 |
| `test-document.js` | the documents: the iXBRL written, the checker, the copies in Word and PDF, last year's report read | 272 |
| `test-ui.py` | `arsredovisning.html` in a browser | 344 |

They share the rest of this folder:

| File | What it is |
|---|---|
| `books.js` | three companies that do not exist, a consultant, a workshop and a newcomer, with books kept by vouchers so that they always add up, and written as SIE 4 files |
| `fields.js` | what somebody types on the page for each of them |
| `files.js` | writes the files `test-ui.py` gives the page, and the documents it should get back |
| `load.js` | the page's scripts loaded in Node, in the page's order |
| `dom.js` | a strict XML reader, for the documents in Node |
| `check.js` | what the Node tests say, and count, their checks with |

Nothing here is anybody's bookkeeping, and nothing is fetched to run the Node
tests.

## Running them

The Node tests need nothing else, and take a few seconds each:

```sh
node arsredovisning/tests/test-rules.js
node arsredovisning/tests/test-document.js
```

`test-ui.py` needs Node, Python with `websockets`, a server and a headless
Chrome, and the network for the two libraries the page itself fetches from
cdnjs. See that the ports are free first (`lsof -nP -iTCP:8765 -sTCP:LISTEN`): a
server that fails to start looks like one that works.

```sh
python3 resources/tests/serve.py 8765
"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" \
  --headless=new --remote-debugging-port=9222 --no-first-run --mute-audio \
  --user-data-dir=/tmp/arsredtest --disable-gpu about:blank

python3 arsredovisning/tests/test-ui.py
```

It exits 0 when every check passes. Its parts do not depend on each other. They
run three at a time, and those named are run:

```sh
python3 arsredovisning/tests/test-ui.py document check
```

| Set | To |
|---|---|
| `ARSRED_HTTP_PORT`, `ARSRED_CDP_PORT` | the ports of the server and of Chrome, 8765 and 9222 |
| `ARSRED_WORKERS` | how many parts run at a time, 3 |
| `ARSRED_LIMIT` | the seconds the page is given for a thing to come true, 40 |
| `ARSRED_SLOW` | how many times slower the page's thread is made, to try the waits |
| `ARSRED_LAG` | milliseconds added to every request, for the same |
| `ARSRED_PAGE` | another copy of the page, by its path under the server's root |
| `ARSRED_STOP` | 1 to end a part at its first failed check |
| `ARSRED_JS` | another folder to load the scripts from in Node |

## The rules

**`test-rules.js`** has the expected numbers of the three companies written by
hand, and works out a second time what can be worked out in two ways.

| Section | What it checks |
|---|---|
| numbers | amounts as people type them, half kronor, organisation numbers and their check digit |
| the file | the three character sets that SIE files come in, quoted fields, what is kept of the vouchers, a file that lacks something, the two halves from Spiris, and years put together from several files |
| the accounts' items | where well-known accounts go and which table says so, and of the whole table that every item is one an account can have, that no account has two, and that every sum has parts that exist |
| the statements | the three companies' numbers; a result not booked, a tax debt that has turned to a claim, books that differ by less than a krona, an account moved or left out |
| the change in equity | what the page makes of the accounts' movements, and what stands when rows are corrected and the books are read again |
| the notes on fixed assets | bought, sold, traded in, written down, a project taken into use; with vouchers and without |
| the years | leap days, months' ends, the years before, and what goes on to next year |
| what is missing | everything filled in and then one thing taken away, or made impossible, at a time: that thing is named, and nothing else |
| what is worth a look | one oddity at a time: it is said, and nothing else |
| the example | that the file of the page's example is what `books.js` writes |

What must hold whatever the numbers are is tried on 400 companies made at
random, three years each: every sum is the sum of its rows to the krona, no row
is more than a krona from its accounts and no sum more than two, the change in
equity adds up down and across, and every note begins on last year's balance
sheet and ends on this year's. A few things are wished for and cannot always be
had, such as the nearest krona in every total. For those it counts how often they
are not, and the limits stand in the test.

## The documents

**`test-document.js`** reads the documents back out of their bytes, with readers
that share nothing with the code that wrote them.

- **As a computer reads it:** what every tag points at is there, the amounts are
  written as their format says, each sum in the taxonomy is the sum of its parts,
  and every amount of the statements is in the document as the books have it.
- **As it is printed:** the statements, the change in equity and the notes are
  added up from the text a reader sees, signs and all. What the law and the
  taxonomy word is there to the letter.
- **The checker:** nothing is said against the right document. Then one fault at
  a time is put into it, and the checker has to name that fault and no other.
- **The copies:** the Word file and the PDF have every word of the document in
  its order. In the PDF nothing is outside the margins or on top of anything
  else, and no heading, signature or name is parted from what it belongs to,
  wherever the pages happen to break.
- **Last year's report:** the same report as iXBRL, Word and PDF gives the same
  answers. Then reports as other programs lay them out, and files that are cut
  short or say something untrue of their own size.

### Is it valid by the taxonomy?

That is a question for a validator, and these tests do not ask it.
[Arelle](https://arelle.org) answers it. It fetches the taxonomy the first time,
and needs about a minute for each document:

```sh
pip install arelle-release
node arsredovisning/tests/files.js /tmp/arsred-files
arelleCmdLine --file /tmp/arsred-files/expected-consultant.xhtml --validate --calc c11r
```

and the same for `expected-workshop.xhtml`, which has every field of the page
filled in, and `expected-newcomer.xhtml`. A valid document gives two lines,
`loaded in …` and `validated in …`, with no error and no warning between them.
Ask again whenever `arsred-bygg.js`, `arsred-noter.js` or `arsred-taxonomi.js`
has changed. The last answer was that all three are valid, from Arelle 2.49.0.

## The page in a browser

`test-ui.py` proves the wiring, with real keys, a real mouse and files chosen and
dropped. The document that the page saves has to be, to the byte, the one that
the scripts write in Node from the same books and the same words.

| Part | What it does |
|---|---|
| `start` | the page before a file is read, the example, the row of steps, beginning again |
| `books` | files read: what is filled in and from where, what is typed and stays, a new export, another company, Spiris's two files, files that are none |
| `accounts` | the list of accounts and where each one's item is from, one moved and one left out, the accounts under an item, the Excel workbook |
| `corrections` | the rows of the change in equity and of the notes corrected, added, taken away, and worked out from the books again |
| `document` | what is missing and the way to it, the document written, the menu of copies, the preview, who signs, going on to part B |
| `lastyear` | last year's report in its three formats: what it offers, what is ticked and filled in, amounts that differ, another company's |
| `drafts` | work kept, opened, removed and brought back, in the browser and in a file; the next year's books; a browser that keeps nothing |
| `swaps` | a draft opened from a file where the browser has another, and the one set aside brought back; no room for both; texts with no books; companies without a number |
| `tabs` | the same draft open in two tabs: changed in one, in both, taken away in one; the notice, and the list |
| `refused` | a browser that keeps nothing: what is written there is asked about before something else takes its place, and each answer |
| `order` | several files at once, and files that are read slower than what is done meanwhile |
| `check` | part B: a right document and one with faults, the list of tags, a document in a zip file, one that would run something |
| `look` | that every text can be read against what it stands on, light and dark, every field has a name, nothing is wider than the window, and a phone |

After each part: no script error, nothing in the console, no box of the browser's
own, and no request to another server but for the libraries.

Each part has a browser context of its own, so none sees another's drafts, and
nothing of the browser's own profile is touched. Nothing is given a length of
time to happen in: the page is asked until the thing is so. Run it with
`ARSRED_SLOW=6 ARSRED_LAG=150` after changing a wait.

The site's own tests also open the page: see
[`resources/tests/site/README.md`](../../resources/tests/site/README.md).

## Whether the tests notice

A test that cannot fail says nothing. After changing one, put a fault where it
should be noticed, in a copy and never in the page's own files:

```sh
mkdir /tmp/arsred-copy
cp -R arsredovisning arsredovisning.html /tmp/arsred-copy
ln -s "$PWD/resources" "$PWD/vendors" /tmp/arsred-copy

# with a fault put into a script of the copy
ARSRED_JS=/tmp/arsred-copy/arsredovisning/js node arsredovisning/tests/test-rules.js

# or into anything of the page
python3 resources/tests/serve.py 8766 --directory /tmp/arsred-copy
ARSRED_HTTP_PORT=8766 ARSRED_STOP=1 python3 arsredovisning/tests/test-ui.py books
```

Run the copy without a fault first. A part that fails then has something else
the matter with it, and would seem to notice everything.

## What is not covered

Safari and Firefox, a real phone, a screen reader, Word itself opening the copy,
and whether Bolagsverket takes the file.
