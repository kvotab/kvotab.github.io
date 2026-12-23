# Tests for sudoku.html (Sudoku)

Six suites. Four run in Node and need nothing else:

    node sudoku/tests/test-engine.js     # the engine, about ten seconds
    node sudoku/tests/test-scan.js       # the picture reader, about a minute
    node sudoku/tests/test-record.js     # the record of play, at once
    node sudoku/tests/test-picks.js      # several cells at once, at once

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
`sudoku/scripts/train-sudoku-digits.py render` draws for it with a seed of its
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

`test-record.js` checks the rules the page keeps its record by, with no page
in them: days as the visitor's own calendar has them (over a month's, a
year's and a leap day's end, 800 days stepped one by one), the daily
puzzles' rule (the three puzzles of every day the same as the page has
always given, each a number of the library, the archive from the page's
first day), a puzzle solved on its own day or later (after midnight is
later), the streak (it runs on to yesterday and today, a day missed ends it,
only days solved on the day count, the best the longest run), which games
are worth offering to carry on (a digit, a note or a colour of the
player's), the history (a library game kept by its number, any other by its
cells, a day's puzzle solved later marked so, the newest 1,000 kept, a
level's last times), whether a time is a level's first, a new best or
neither, the address that opens a puzzle again, and the progress file:
written and read back with every field as it was; a file that is no JSON,
of another kind or of a later version refused; and of any file only what
has the right form kept, so that nothing in it reaches an object's
prototype, a setting of the wrong type, a game with no puzzle or a move
that is no move is left out, and a game to carry on that is not there is
none.

`test-picks.js` checks what happens to several cells at once: a digit
noted in every empty one, taken out of all when every empty one has it, and
back as it was when pressed twice; a colour put on all and taken off all;
Erase taking the player's digits first (never a clue), then the notes, then
the colours, and in colour mode the colours; and the cells a drag passes
over, a cell at a time, from where it started to where it ended, none twice,
in the fewest steps.

The fifth and sixth drive the page in headless Chrome, with real key
presses, mouse clicks and touches:

    python3 resources/tests/serve.py 8867
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" \
      --headless=new --remote-debugging-port=9367 --no-first-run \
      --user-data-dir=/tmp/sutest --disable-gpu --mute-audio about:blank

    python3 sudoku/tests/test-ui.py      # about two minutes
    python3 sudoku/tests/test-ui-more.py # about two minutes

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

`test-ui-more.py` tries the rest, in eleven parts, each in a tab of its own
and each runnable by its name (`board menu full card daily going stats file
offline layout help`, any of them after the command):

  * board: the board a grid of nine rows to a screen reader, with one cell
    the Tab key comes to and the keyboard going with the arrows; several
    cells picked by a mouse dragged along a row, a finger down a column, and
    Ctrl or the Command key with a click (a cell picked again taken out); a
    digit then a note in every empty one and taken out of all, undone in one
    step; a colour on all of them and Erase taking it off; Erase taking the
    player's digits first, then the notes; and what picks nothing more: a
    press that stays in its cell, a drag with a digit held, notes mode's own
    click on a note; no menu of the browser's on a right click.
  * menu: the game menu by the arrows, Home and End, round its ends and past
    what cannot be used, closed by Esc with the keyboard back on its button.
  * full: a board full but not solved said so, the game going on.
  * card: the card at the end of a game: a level's first, a new best with
    the best before it, or the best and the average; the result shared by
    the device with the address that opens the puzzle (a library puzzle's by
    its number), or copied where there is no sharing; neither line nor Share
    for a game shown solved, which the history leaves out.
  * daily: the daily puzzles of earlier days: the calendar on today, the
    days to come no buttons, the months back to the first daily puzzle's and
    no further (the keyboard on the other arrow there); a puzzle of yesterday
    solved today kept as solved later, with a ring, a card that says so, the
    key to the marks and no streak; today's with a dot and a streak of one,
    on the home page's tile too.
  * going: the games in progress on the home page: the four played last
    under the one to carry on, the rest at a press, a card opening its game
    where it was left, a game put away after a question (No keeps it), and a
    game opened and left untouched not offered.
  * stats: a time chart of a level's last games: columns as tall as their
    times and no wider than 24 px, the average line where the average is,
    the fastest named, a column's words to a pointer and to the keys (Tab,
    the arrows, Home, End, Esc), a tab for each level; the games listed,
    twenty and then the rest, each played again, a library puzzle by its
    number and any other by its clues; and Reset statistics forgetting them.
  * file: progress saved to a file named by the day, holding the history and
    the game in progress; everything forgotten and loaded back from the file,
    through the browser's own file chooser, after a question (Cancel changes
    nothing); a file that is no JSON, of another kind or of a later version
    refused in words; and a file that reaches for an object's prototype
    changing nothing but what it may.
  * offline: the page's copy, with a server of the test's own on port 8868
    (`SU_OFFLINE_PORT`), which it stops to take the network away: what the
    first visit keeps (the page, its scripts, the worker, the library's
    index and the digit reader, one version of each); the page coming up
    from the copy at both its addresses; a level whose puzzles are not kept
    giving a puzzle made on the device, and saying why; the whole library
    kept from Settings › Offline, and a level's next puzzle then coming from
    it; and a server that takes the request and never answers giving the
    page from its copy in about six seconds. What that address keeps is
    cleared first and last; the part is skipped, failing, when the port is
    taken.
  * layout: all of that at the seven sizes above, with a store of games in
    progress and a history: nothing sideways, the calendar's days and arrows
    36 px or more, a column's words within the screen at either end, and the
    card at the end of a game on the screen with Share on it.
  * help: every word of the page in Swedish too, and the Help's sections on
    the additions in both languages.

Nothing reaches the real clipboard, the device's sharing or a real file:
the page is given stand-ins that keep what they are handed. Nothing is
given a length of time to happen in: the page is asked until the thing is
so, for `SU_WAIT` seconds at the most (60), and a question the browser
leaves unanswered for twice that (two minutes at least) ends the part,
naming the question; `SU_SLOW=<n>` slows the page's thread n times and
`SU_LAG=<ms>` adds that much to every request, to try that. No box of the
browser's own may open, and no part may leave an error on the page or on
its console.

## The library and the digit reader

The library is made by `sudoku/scripts/gen-sudoku-library.mjs` (about 15 minutes
on nine cores), the digit reader by `sudoku/scripts/train-sudoku-digits.py all`
(about 30 minutes); see their own notes. Neither uses anything from
outside: the puzzles come from the page's generator and are graded by its
logic solver, and the reader learns from photos the script draws itself.
