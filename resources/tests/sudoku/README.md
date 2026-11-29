# Tests for sudoku.html (Sudoku)

Three suites. The first two run in Node and need nothing else:

    node resources/tests/sudoku/test-engine.js     # the engine, about ten seconds
    node resources/tests/sudoku/test-scan.js       # the picture reader, about a minute

`test-engine.js` checks the grid and the exact solver (a proper puzzle has
one solution, an open one several, a broken one none; the node cap gives
up), random full grids and digging (one solution kept, the symmetry kept,
a puzzle dug without symmetry minimal), the transforms (a puzzle renamed
and reshuffled needs the same techniques), and the logic solver: on 900
random puzzles every step agrees with the solution (no wrong digit placed,
no right candidate removed) and every puzzle is solved by logic alone,
never by the last resort. Then each technique on positions from the
library where it is the next step: found there, sound, found by the
technique alone (what the training asks for), and put into words at all
four hint steps in both languages. Uniqueness techniques stay out when a
puzzle may have several solutions. The library: seven levels of 10,000,
every chunk file whole, a sample of each level with one solution each,
graded at its file's level with the score written beside it, Beginner with
36 clues or more, each level running from its gentlest to its hardest, no
puzzle twice, and every lesson with puzzles to practise on and an example.
New puzzles of each level come out at that level, the same for the same
seed. A puzzle read off a picture is tidied: digits that are not there (a
clashing one, one leaving no solution) come out, the least sure first; a
reading that can be solved stays as it is, and one too broken to mend is
handed back as read. The words: every technique named and described in both languages,
every lesson's techniques real, removals of the same cells said together.
`SU_QUICK=1` runs a smaller sample.

`test-scan.js` checks the reader's pieces on pictures made in memory (the
homography; a clean grid found where it was drawn, and again light on
dark; nothing found where there is no grid; an empty cell, or a speck,
holding no digit), then reads photos of puzzles that
`scripts/train-sudoku-digits.py render` draws for it with a seed of its
own (not the ones the reader learnt from; Python with numpy and Pillow,
skipped without them): the grid found in 90 % of them or more, 99 % of the
given digits read right or more, empty cells left empty, and two found
grids in three read without a single mistake. Then frames as a phone's live
camera hands them over (the drawing script's camera style: grain, a shake,
a darker room, heavy compression, a lens's slight bend, a newspaper's other
side showing through) of real puzzles from the library, read and tidied as
the page does: the grid found where it is in 85 % of them or more and, in
those, at most one digit left in an empty cell in ten frames, nine in ten
read exactly and ready to play. (A grid whose border is bent away from the
straight, by a sagging page or a lens, can be found a box short; it is then
read wrong everywhere, which the review shows at a glance and Adjust the
corners mends.) `SU_PICTURES=<n>` and `SU_CAMERA=<n>` draw more
than the 60 and 40 it draws by default.

The third drives the page in headless Chrome, with real key presses, mouse
clicks and touches:

    python3 resources/tests/serve.py 8867
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" \
      --headless=new --remote-debugging-port=9367 --no-first-run \
      --user-data-dir=/tmp/sutest --disable-gpu --mute-audio about:blank

    python3 resources/tests/sudoku/test-ui.py      # about two minutes

Check the ports first (`lsof -nP -iTCP:<port> -sTCP:LISTEN`): other sessions
use ports too. `SU_HTTP_PORT` and `SU_CDP_PORT` choose others, `SU_SHOTS=<dir>`
saves screenshots.

It starts a level from the home page (its next library puzzle), fills a
cell by a key, writes notes in notes mode and by Shift, clears and undoes
them by keys and buttons, moves by arrows, holds a digit with no cell
picked and fills a cell with it, makes a mistake (counted, not shown while
mistakes show as clashes only, marked by Check the board), and takes hints:
the mistake first, then a technique in four steps (named, the units
tinted, the digit shown), carried out by Enter and by Do it. Fill in
notes, a colour, the solution path and every step there is now, a save
point and back to it, Reveal this cell, pausing (the board covered, the
time standing still) and solving to the end (the level's count, Next
puzzle) follow. The library (pages, a solved puzzle marked, a number
opening its puzzle), the daily puzzles (three, a calendar, a day marked
when solved), the lessons (27; the X-Wing's pattern and what it removes)
and their practice (an empty answer refused, the right removals accepted,
the next position, the answer shown, the practice kept), typing a puzzle
in (checked, graded, played; too few digits said), pasted text, a photo
of a real puzzle as a phone's camera sees it, chosen from a file and read
(80 of 81 cells or more as drawn, nothing added in an empty cell, and
ready to play when all 81 are right; skipped without numpy and Pillow or
before the reader is trained), a planted digit that is not there taken
out of a reading, the settings
(Swedish kept over a reload, mistakes shown at once), printing (the
printout built; `window.print` is a stub), sharing (the link copied, and
the link opening the puzzle) are tried. Then the page at the sizes a phone
and a tablet really give it, Safari's bars taken off: iPhone 13 upright
(390 x 664) and on its side (844 x 340), iPhone SE (375 x 548), a small
Android (360 x 560), an iPad upright and on its side, and a laptop; for
each, the home and the game never scroll sideways, the whole board and
every key are on the screen and clear of each other, cells are 30 px or
more, and on a touch screen a tap on a cell and a key fills it and the
hint card stays on the screen. Last, a game left half done is offered on
the home page after a reload, its digit and its undo kept.

## The library and the digit reader

The library is made by `scripts/gen-sudoku-library.mjs` (about 15 minutes
on nine cores), the digit reader by `scripts/train-sudoku-digits.py all`
(about 30 minutes); see their own notes. Neither uses anything from
outside: the puzzles come from the page's generator and are graded by its
logic solver, and the reader learns from photos the script draws itself.
