# Sudoku

Sudoku for computer, iPad and iPhone: 70,000 puzzles in seven levels from
beginner to extreme, three daily puzzles and those of every day before, hints
in four steps that teach the technique behind each move, lessons and training
for the techniques, a solver that solves any valid puzzle and explains every
step, puzzles read from a photo or the camera, a puzzle or a game as it stands
handed on by a link or a QR code, your times and games, and play without a
connection.

What has been done is kept in the browser. A file carries it to another one, and
a link carries a puzzle, or a game as it stands, in the address after the `#`. A
family can have the games, the times and the training of each of them on all
their devices ([`family/`](../family/README.md)); nothing else is sent anywhere.

**Page:** [`sudoku.html`](../sudoku.html) · **On the web:** <https://kvotab.se/sudoku.html>

## Running it

`sudoku.html` stays at the top of the repository, so that its address on the
site does not change. It loads its own files from this folder, the site's shared
ones from `resources/` and `vendors/`, and for the family's devices those in
`family/`; its QR codes are made by the drawing game's `cyklar/js/cyklar-qr.js`. To
run it from a copy of the repository, serve the repository's top folder:

```sh
python3 resources/tests/serve.py 8000
```

and open <http://127.0.0.1:8000/sudoku.html>.

`sudoku-sw.js`, the service worker that keeps the page's copy for playing
without a connection, stays at the top beside the page as well: a service
worker reaches only the addresses at or under its own place.

### Only this tool

To fetch this tool without the rest of the repository:

```sh
git clone --depth 1 --filter=blob:none --sparse https://github.com/kvotab/kvotab.github.io.git
cd kvotab.github.io
git sparse-checkout set sudoku family cyklar resources vendors
```

That fetches this folder, the family link, `cyklar/` (whose QR codes a shared
puzzle and an invitation to the family use), and the site's shared `resources/`
and `vendors/`, with the pages at the top of the repository but not the history
(drop `--depth 1` to have it). Serve it as above.
The other pages come along, but each needs its own folder.

## What is in this folder

| Path | What it is |
|---|---|
| `js/sudoku-core.js` | the grid, the exact solver and the generator |
| `js/sudoku-logic.js` | solving as a person does: the techniques, from the easiest up |
| `js/sudoku-gen.js` | making a puzzle of a chosen level |
| `js/sudoku-text.js`, `js/sudoku-lessons.js` | the names, descriptions and hints of the techniques, and a lesson for each, in English and Swedish |
| `js/sudoku-words.js` | everything else the page says, and its Help, in English and Swedish |
| `js/sudoku-scan.js` | reading a puzzle off a picture: the grid found, its digits read, and the reading held against the rule that a printed puzzle has one solution |
| `js/sudoku-board.js` | the board, for play, for the lessons, for a picture's reading and for printing |
| `js/sudoku-moves.js` | moves: done and taken back, from one position to another, the colours of single notes, and the way back to before a game went wrong |
| `js/sudoku-picks.js` | several cells at once: a digit, a colour or Erase on all of them, and the cells a drag passes over |
| `js/sudoku-record.js` | the record of play: what is kept and how it is put right when it is read, days and the daily puzzles' rule, the streak, the games in progress, the next puzzle of a level, the history of games solved, the addresses of puzzles and of games as they stand, and the progress file |
| `js/sudoku-family.js` | what a family's devices share of that, and how what two devices have is put together |
| `js/sudoku-worker.js` | new puzzles and pictures, off the page |
| `js/sudoku.js` | the page and its views |
| `data/l<level>-<chunk>.txt`, `data/index.json` | the library: seven levels of 10,000 puzzles, each graded |
| `data/digits.json` | the digit reader's weights |
| `scripts/gen-sudoku-library.mjs` | builds the library |
| `scripts/train-sudoku-digits.py`, `scripts/sudoku-scan-dump.mjs` | train the digit reader on pictures of grids it draws itself |
| `css/sudoku.css` | the page's layout |
| `tests/` | the tests |

The files for the engine, the words, the pictures, the moves, the record and what
a family shares know nothing of the page, so Node runs them as they are for the
tests.

## Tests

```sh
node sudoku/tests/test-engine.js    # the solvers, the techniques and the library, about ten seconds
node sudoku/tests/test-scan.js      # the picture reader, about a minute
node sudoku/tests/test-record.js    # the record of play, the daily puzzles' rule and the progress file
node sudoku/tests/test-picks.js     # several cells at once
node sudoku/tests/test-moves.js     # moves, done and taken back
node sudoku/tests/test-words.js     # the words in both languages, and the Help
node sudoku/tests/test-family.js    # what a family's devices share, and how it is put together
python3 sudoku/tests/test-ui.py     # needs a server and a headless Chrome
python3 sudoku/tests/test-ui-more.py  # the same, and a port of its own to play without a connection
python3 sudoku/tests/test-ui-play.py  # likewise a server and a headless Chrome
python3 sudoku/tests/test-webkit.py # Safari's engine: needs a Mac with swiftc, no server
python3 sudoku/tests/test-family-ui.py # a family's devices: starts what it needs
```

[tests/README.md](tests/README.md) says what each test checks and against what,
and how to start the server and the headless Chrome that the browser tests
drive.

## Licence

Kvot AB's code in this folder is under the MIT licence: see [LICENSE](LICENSE).
The puzzles are made by this folder's own generator. Everything the site uses
from others is listed in [THIRD-PARTY-NOTICES.md](../THIRD-PARTY-NOTICES.md).
