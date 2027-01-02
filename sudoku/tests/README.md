# Tests for sudoku.html (Sudoku)

Eleven suites run in Node and need nothing else:

    node sudoku/tests/test-engine.js     # the engine, about ten seconds
    node sudoku/tests/test-scan.js       # the picture reader, about a minute
    node sudoku/tests/test-record.js     # the record of play, at once
    node sudoku/tests/test-picks.js      # several cells at once, at once
    node sudoku/tests/test-moves.js      # moves, at once
    node sudoku/tests/test-words.js      # the words, a few seconds
    node sudoku/tests/test-family.js     # what a family's devices share, a few seconds
    node sudoku/tests/test-steps.js      # the first steps, and what a game tells, a few seconds
    node sudoku/tests/test-safe.js       # what keeps the progress safe, a few seconds
    node sudoku/tests/test-looks.js      # the colours, at once
    node sudoku/tests/test-files.js      # the files and their versions, at once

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
handed back as read. The words: every technique named and described in both
languages, every lesson's techniques real, removals of the same cells said
together.
`SU_QUICK=1` runs a smaller sample.

`test-scan.js` has eight parts, each runnable by its name (`pieces photos
frames read turned hand none typeface`). `pieces` works on pictures made in
memory: the homography; a clean grid found where it was drawn, by both ways of
looking for one, and again light on dark; nothing found on a blank picture or on
ruled paper, by one look or by all of them; an empty cell, or a speck, holding
no digit; and the smoothing for a second look. The others read photos of
puzzles that `sudoku/scripts/train-sudoku-digits.py render` draws for them with
seeds of their own (not the ones the reader learnt from; Python with numpy and
Pillow, skipped without them):

  * photos: pages, books and apps, by one reading: the grid found in 80 % of
    them or more, 99 % of the given digits read right or more, empty cells left
    empty, and two found grids in three read without a single mistake.
  * frames: as a phone's live camera hands them over (the drawing script's
    camera style: grain, a shake, a darker room, heavy compression, a lens's
    slight bend, a newspaper's other side showing through), of real puzzles
    from the library, by one reading, tidied: the grid found where it is in
    85 % of them or more and, in those, at most one digit left in an empty cell
    in ten frames, nine in ten read exactly and ready to play.
  * read: the same frames by the whole reading, as the page has them read. It
    goes by what every printed puzzle has, one solution: a reading with one is
    taken for certain, and where there is none, other ways are tried until one
    comes of it (a closer look at the doubtful digits, the picture turned, other
    grids in it, and the picture smoothed a little). Nearly all of them come out
    as the puzzle that was drawn, and none may be taken for certain and be
    another.
  * turned: frames on their side and upside down, turned back, their corners
    too.
  * hand: the corners put near the grid's by hand, up to 4 % and 7 % of its side
    off, and read all the same.
  * none: frames with the grid painted over, in which no puzzle may be found.
  * typeface: a network that takes one digit for another each time it comes, as
    an unusual typeface may make it do: most come out all the same, as marks
    that look alike are changed together.

`SU_PICTURES=<n>` and `SU_CAMERA=<n>` draw more than the 60 photos and 40 frames
of the plain run, and `SU_AT_ONCE=<n>` says how many processes read them side by
side (6).

`test-record.js` checks the rules the page keeps its record by, with no page
in them: days as the visitor's own calendar has them (over a month's, a
year's and a leap day's end, 800 days stepped one by one), the daily
puzzles' rule (the three puzzles of every day the same as the page has
always given, each a number of the library, the archive from the page's
first day), a puzzle solved on its own day or later (after midnight is
later), the streak (it runs on to yesterday and today, a day missed ends it,
only days solved on the day count, the best the longest run; a day that has
not come, by a clock that was wrong, does nothing to it), which games
are worth offering to carry on (a digit, a note or a colour of the
player's; notes the page wrote at the start do not count), how a game is kept
(it is as old as the last thing done on its board, however long it lies open;
thirty at most, those played last), the next puzzle of
a level (in order or any, one neither solved nor begun), the history (a
library game kept by its number, any other by its cells, a day's puzzle solved
later marked so, the newest 1,000 kept, a level's last times), what a game
solved is counted as (once, however often and wherever the same attempt at the
puzzle comes to its end), whether a time
is a level's first, a new best or neither, the address that opens a puzzle
again, with or without a time to beat, and what an address says. A game as it
stands goes into an address whole (level, number, time, clues, digits, notes),
in letters an address may hold; one cut short anywhere is refused, and so are
all but a few of those with a letter changed. Last the progress file: written
and read back with every field as it was; a file that is no JSON, of another
kind or of a later version refused; and of any file only what has the right
form kept, so that nothing in it reaches an object's prototype, a setting of
the wrong type, a game with no puzzle or a move that is no move is left out,
and a game to carry on that is not there is none. What the browser has kept is
put right in the same way each time it is read.

`test-picks.js` checks what happens to several cells at once: a digit
noted in every empty one, taken out of all when every empty one has it, and
back as it was when pressed twice; a colour put on all and taken off all, and
on one digit's notes in them; Erase taking the player's digits first (never a
clue), then the notes, then the colours, and in colour mode the colours; and
the cells a drag passes over, a cell at a time, from where it started to where
it ended, none twice, in the fewest steps.

`test-moves.js` checks a move done and taken back, the move between two
positions, the colours of single notes (kept apart, and gone with their note),
a digit placed with the notes round it tidied, and the way back to before the
first wrong digit; then it plays 300 games of random moves and takes all of
them back.

`test-words.js` holds the page's words in the two languages against each
other: every word in both, none empty, the same things filled in, each one
asked for by the page and each that is asked for there, and what stands in the
page before its script runs the English words; the Help in both, section for
section and part for part (texts, pictures, tables of keys, buttons), each button
leading to a place there is, the parts of the settings called what they are
called there, and nothing of how the page has been at other times; and the names
of cells, rows, columns and boxes that the page finds in the words of a hint,
checked against the hint itself in every step of puzzles of all seven levels.

`test-family.js` has a person's devices without any page, brought in step by the
family link's own code (`family/js/family-sync.js`). A game goes to the others
as it stands, and only its board says who has gone on with it: a page that lies
open and lets its clock run takes nothing back. One that two have gone on with
at the same time becomes two, unless all that has been done on the one is on the
other, and stays two for as long as they both go on; and no board is ever put
together of two. A game solved is gone from those in progress everywhere and is
counted once, also when it is solved on both, when an answer was lost on the
way, at a first meeting and after a file was read in. What two have solved, been
shown and practised is added up; the statistics begun anew on one device are so
on the other, but for what is solved after that. Where there is no room (thirty
games, 1,000 games solved, 400 times) the same ones stay on every device, and
nothing goes to and fro. An earlier day that is brought back brings what has
gone since then, and changes nothing that has been done, chosen or practised
after it. The server is told how much somebody has taken away, for it keeps the
box from before that: a board put away or begun again, or the statistics begun
anew, but not what leaves by itself when a board is solved, a note comes off it
or a list is full. A clock that was wrong, a box from a later version of the
page or with something odd in it, stops nothing. At the end devices do things at
random (`family/tests/adapter.js`) and must all end with the same, and one puzzle
is solved over and over on three of them, each attempt counted once:
`test-family.js 200 7` tries 200 rounds from the seed 7.

`test-steps.js` checks three things that a player is told. The first steps, for
somebody who has never played: each has one answer, begins where the one before
it ended, and says nothing that is not so on its board, in both languages. How a
solved game went: from the second at which each digit came in, the longest stop,
the digits that were left then, and the technique that was the way on; a digit
put wrong is no step on, and a game whose notes do not lead to its solution tells
nothing. And the level that suits a player: the middle one of the last seven
games, one up after three of them without a hint and with a mistake each at the
most, one down after three with four hints or more.

`test-safe.js` checks what keeps the progress safe, as far as it needs no
browser: which copies stay as the days go (played every day for a year: the last
seven days, and one a week for eight weeks before them), each person's by
themselves; a file of the page's asked for once more when nothing has been heard
of it for a while, and given up after that, but waited for when it is slow and
coming; and a text that cannot be read put aside as it is.

`test-looks.js` reads the colours of the three boards, light and dark, out of the
stylesheet: a board names the same ones in light and in dark, and what is written
in one colour on another stands out from it (WCAG 2.1's contrast: 4.5 to 1 for
digits and notes on every ground a cell can have, 7 to 1 for digits on the board
of high contrast, 3 to 1 for lines, marks and coloured notes).

`test-files.js` checks that the page's files are all there, each with one version
stamp wherever it is named, and that one that is another than at the last commit
has another stamp than there; that no script names two things the same in one
place and no two elements of the page share an id; that the app's icons and the
picture for links are of the size that is said, and its shortcuts lead to places
the page knows; that the short address leads to the page with a `/` after it too;
and that the settings offer a choice for all that is kept as one.

The others drive the page in headless Chrome, with real key presses, mouse clicks
and touches:

    python3 resources/tests/serve.py 8867
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" \
      --headless=new --remote-debugging-port=9367 --no-first-run \
      --user-data-dir=/tmp/sutest --disable-gpu --mute-audio about:blank

    python3 sudoku/tests/test-ui.py      # about two minutes
    python3 sudoku/tests/test-ui-more.py # about two minutes
    python3 sudoku/tests/test-ui-play.py # a few minutes
    python3 sudoku/tests/test-ui-app.py  # about two minutes
    python3 sudoku/tests/test-ui-safe.py # about two minutes
    python3 sudoku/tests/test-visitor.py # about a minute

Check the ports first (`lsof -nP -iTCP:<port> -sTCP:LISTEN`): other sessions
use ports too. `SU_HTTP_PORT` and `SU_CDP_PORT` choose others. Each of them, but
for the last, is made of parts, all of them run or those named after the command.
What the page keeps is kept by the port, so parts can run side by side when each
has a server port of its own.

`test-ui.py` has seven parts (`game lessons create picture settings layout
persistence`; `SU_SHOTS=<dir>` saves screenshots). It starts a level from the
home page (its next library puzzle), fills a cell by a key, writes notes in
notes mode and by Shift, clears and undoes them by keys and buttons, moves by
arrows, holds a digit with no cell picked and fills a cell with it, makes a
mistake (counted, not shown while mistakes show as clashes only, marked by
Check the board), and takes hints: the mistake first, then a technique in four
steps (named, the units tinted, the digit shown), carried out by Enter and by
Do it. Fill in notes, a colour, the solution path and every step there is now,
a save point and back to it, Reveal this cell, pausing (the board covered, the
time standing still) and solving to the end (the level's count, Next puzzle)
follow. The library (pages, a solved puzzle marked, a number opening its
puzzle), the daily puzzles (three, a calendar, a day marked when solved), the
27 lessons (the X-Wing's pattern and what it removes) and their practice (an
empty answer refused, the right removals accepted, the next position, the
answer shown, the practice kept), typing a puzzle in (checked, graded, played;
too few digits said), pasted text, a photo of a real puzzle as a phone's
camera sees it, chosen from a file and read (80 of 81 cells or more as drawn,
nothing added in an empty cell, and ready to play when all 81 are right;
skipped without numpy and Pillow or before the reader is trained), a planted
digit that is not there taken out of a reading, the settings (Swedish kept
over a reload, mistakes shown at once), printing (the printout built;
`window.print` is a stub), sharing (the link copied from its dialog, and the
link opening the puzzle) are tried.

Then the page at the sizes a phone and a tablet really give it, Safari's bars
taken off: iPhone 13 upright (390 x 664) and on its side (844 x 340), iPhone
SE (375 x 548), a small Android (360 x 560), an iPad upright and on its side,
and a laptop; for each, the home and the game never scroll sideways, the whole
board and every key are on the screen and clear of each other, cells are 30 px
or more, and on a touch screen a tap on a cell and a key fills it and the hint
card stays on the screen. Last, a game left half done is on the board again
after a reload, its digit and its undo kept, and is offered on the home page
when the page is opened anew.

`test-ui-more.py` has twelve parts, each in a tab of its own:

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
    what cannot be used, closed by Esc with the keyboard back on its button;
    a phone turned with it open, which has it under its button there too; and
    what there is in it for a solved game: its result, and nothing that changes
    the board.
  * full: a board full but not solved said so on the hint card, the game going
    on.
  * card: the card at the end of a game: a level's first, a new best with
    the best before it, or the best and the average; the result shared by
    the device with the address that opens the puzzle (a library puzzle's by
    its number) and the time to beat, or copied where there is no sharing;
    neither line nor Share for a game shown solved, which the history leaves
    out.
  * daily: the daily puzzles of earlier days: the calendar on today, the
    days to come no buttons, the months back to the first daily puzzle's and
    no further (the keyboard on the other arrow there); a puzzle of yesterday
    solved today kept as solved later, with a ring, a card that says so, the
    key to the marks and no streak; today's with a dot and a streak of one,
    on the home page's tile too; and the day's three boards seen in the dark
    theme and in the light one, when it is changed while they are shown.
  * going: the games in progress on the home page: the four played last
    under the one to carry on, the rest at a press, a card opening its game
    where it was left, a game put away after a question (No keeps it), a
    game only looked at neither offered nor kept, and the small boards of all
    of them seen in both themes, as on the daily puzzles' cards.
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
    kept from Settings › This device, and a level's next puzzle then coming
    from it; and a server that takes the request and never answers giving the
    page from its copy in about six seconds. What that address keeps is
    cleared first and last; the part is skipped, failing, when the port is
    taken.
  * versions: the site has a newer version while a page is kept or open: the
    page and its files stay of one version, whichever of them comes first or not
    at all; the copy that is whole stays until the next one is; and a page that
    has been open for long says that there is a newer one.
  * layout: all of that at the seven sizes above, with a store of games in
    progress and a history: nothing sideways, the calendar's days and arrows
    36 px or more, a column's words within the screen at either end, and the
    card at the end of a game on the screen with Share on it.
  * help: every word of the page in Swedish too, and the Help's sections in
    both languages.

`test-ui-play.py` has seventeen, on playing a game and going about the page:

  * carry: a puzzle opened again goes on where it was left, whichever way it
    comes: by its link, pasted, typed in, read off a picture or by its number;
    a link to one with many solutions opens where a puzzle is typed in.
  * clock: another game begins with its own time; the clock stands while a
    dialog is open and while paused; the last moment of a game counts; the
    screen is asked to stay on during a game, let go when it is paused, left,
    solved or idle for ten minutes, and never asked for with the setting off; and
    nothing changes the board under a pause: each tool, key and item of the menu
    that does ends it first.
  * history: the browser's Back and Forward through home, the library, a game,
    a lesson and its practice, each where it was left; Back closing what is open
    first; a page loaded again; and links put in the address of the open page,
    the last of two counting, whichever of them is ready first.
  * held: a digit held and put in each cell tapped, let go at its ninth, another
    taken up by a tap on a clue; a digit's key held down for a note; the
    shading of where the held digit cannot go; a button pressed by the mouse
    leaving the next key to the board; and the browser's own keys left to it.
  * colours: on cells and on the notes of one digit, by the buttons and by the
    keys, held and tapped, kept with the game, and all taken away in one move.
  * mistakes: Check the board, with the wrong digits taken away or the game
    taken back to before it went wrong; a hint about a wrong digit; the names in
    a hint's words ringed on the board; the setting for a hint's whole step at
    once; a save point with a wrong digit in it, which is not counted once more; a
    game begun again with nothing left of the first time; and every single placed
    at once, where a few notes made by hand are not taken for all there is.
  * path: the solution path gone through on the board step by step, a game
    played from one of its steps, and every step there is now, one of them
    done; opening it in a game counted as a hint; a solved game's whole path.
  * share: the link and the QR code of a puzzle from its start and as it stands,
    opened on another device; the question when the puzzle is in progress there
    too; a time to beat, beaten and not; and links that lead to no puzzle: cut
    short, of a number there is not, or of a grid with a digit in every cell.
  * lessons: the lessons for you, after the hints asked for, and mixed practice,
    which tells the technique's name only when its step is found. At five sizes
    of a phone, upright and on its side: the example told step by step with the
    board, the button and the words all seen and nothing moving; the practice
    begun at its top, on another position than the example; its keys and Check
    in the window; and a long answer brought up to the board. A library that
    cannot be fetched is told, not waited for.
  * create: digits typed in kept until another day, a puzzle's solution shown
    and hidden, opened with its solution path or by Enter, and one with several
    solutions told so; the board, the keys and the verdict in the window at the
    five sizes; a grid with a digit in every cell, which cannot be played; and the
    box for text, which says what is wrong and keeps what is written in it.
  * pictures: a puzzle read off a picture upright, on its side and upside down;
    what is shown while it is read, and what when the reading is certain, in
    doubt, or there is no puzzle in it; the picture turned; its corners put in
    by hand, with the finger beside them or by the arrow keys, crossed, and
    given up; each cell held against its piece of the picture; another picture
    chosen before the first is read; a picture one pixel wide, and one of a grid
    with a digit in every cell; the five sizes, and three of a phone on its side
    with less room still, every button whole beside the board at each of them;
    and the language changed.
  * camera: the live camera, which is a page drawn in the browser here: refused;
    allowed only after the player has gone elsewhere; the grid found, taken by
    itself and read; Capture; the camera let go of by Cancel, by Back and
    behind another tab; its picture large at the five sizes; and a digit reader
    that never comes.
  * dropped: files dropped on the page (a picture, a text with a puzzle, a
    progress file, others) and a puzzle pasted, with a dialog open or not; the
    browser never leaves the page for a file; and the same where a picture is
    chosen.
  * newgame: which puzzle a new game gives: one neither solved nor begun, in
    order or any of the level by the setting; a number typed in the library; and a
    level pressed while the library's list is on its way, waited for or gone from.
  * tabs: the page open in two tabs, neither undoing what is done in the
    other, nor closing the hint or the path that is open there; a game solved in
    one of them said to be so in the other, and not counted there once more.
  * dialogs: the settings, longer than the window, by the mouse and by the
    keyboard, whose ring shows only where the keyboard is used; the card at the
    end of a game, the keyboard on its next puzzle; the keyboard keeping its
    place where choices are drawn again; two quick taps in one place, of which
    the second presses nothing that the first has brought there; a hint's Show more
    tapped on and on, which never does the step; what closes a box (a press beside
    it) and what does not (one in its margins, something marked in it and let go of
    beside it, or anything once it has been written in); and the card brought back
    by Show the result.
  * layout: at six sizes, nothing moves when a hint, the colours or the solution
    path open, none of it covers the board, every key can be pressed, and a
    message is clear of the board and the keys; no size is taken from the height
    of a window without the browser's bars, and no text is made larger on a
    phone on its side. At nine small sizes (a window at 300 % and at 400 %, beside
    another one, a phone on its side or sharing its screen) the board, the tools
    and the keys are whole, each 24 px or more and none under another, and the
    hint and the solution path are clear of the board.

`test-ui-app.py` has fourteen, on the page as somebody meets it:

  * visit: the first visit: a welcome with the rule, the level to begin with, and
    nothing that has the keyboard; not for somebody who has played.
  * steps: the first steps by the mouse and the keys: a wrong answer told why, a
    right one leading on, each shown when asked for, and a page loaded again at
    the step it was at.
  * touch: the same with a finger at four sizes of a phone: the board, the words,
    the keys and the buttons in the window at every step; and at four with little
    room, where each key and button can be pressed.
  * home: the day's three puzzles, each at a press and with how far it has come;
    the week behind them; and the level that suits.
  * mine: puzzles typed in, pasted and opened from a link, kept with how far each
    has come, given a name, shared, taken away and brought back.
  * settings: their sections gone to by name, held there when something over them
    is filled in or drawn anew, and marked as they are read; the theme, choices
    by the arrow keys, and the facts for a report of a fault.
  * looks: the three boards and the large digits, and a device that asks for
    contrast or puts its own colours in.
  * idle: a game nobody touches, paused by itself, and its time given back when
    somebody was there; the language changed during a pause; and the clock pressed
    just as the second changes, in the bar and in the panel.
  * back: how a solved game went: its longest stop, drawn and told, and the
    lesson of the technique that was the way on.
  * library: which puzzles are shown (all, not solved, begun, solved), page after
    page, and by the keys.
  * places: each address of a place in the page, as the app's shortcuts open them;
    the page's Back: pressed twice at once, pressed with something else at once,
    and in a browser that goes nowhere; and the short address with a `/` after it.
  * help: its sections, its search, its pictures and each of its buttons; that it
    opens at what one is doing; room for the words beside its pictures at every
    width; and on a phone, in Swedish.
  * print: one, two, four and six puzzles a page on A4 and on Letter, on as many
    sheets as that makes; a game as it stands; and the solutions on pages of
    their own.
  * keys: from the home page into a game, through it and back by the keys alone,
    with the place that has them always to be seen; Enter on a link, which follows
    it whatever else Enter would do there; and digits whose key tells no place, as
    on a screen's keyboard, or is told as an arrow, as with Shift and the number
    pad on Windows.

`test-ui-safe.py` has seven, on what the page does when something round it fails:

  * unkept: a browser that keeps nothing, or is full in the middle of a game: said
    once, with a file to save to, and the game goes on.
  * damaged: what was kept has been cut short: put aside as it was, and the latest
    copy offered, or a file.
  * copies: the copies of earlier days, made, listed and gone back to; a browser
    that cannot keep them; and nothing in the settings that moves when the last
    lines come.
  * left: the page left for another while it makes a copy, which in Safari would
    keep the next one waiting for its own; and gone back to.
  * undone: a game put away, the statistics reset or everything forgotten, and
    brought back from the message that says so or by Ctrl+Z.
  * missing: each of the page's own scripts missing in turn, told in words with a
    button that tries again; and a start that fails on what is kept: the page can
    be opened without it, also in a browser with no room to put it aside, and has it
    back when the start fails without it too.
  * fetched: puzzles, the library's list and the digit reader that do not come,
    come empty or fall silent.

`test-visitor.py` is somebody who presses, drags, holds and types whatever there
is to press, by a seed: `test-visitor.py 11 12` makes the visits of those two,
and `SU_STEPS=600` a longer one. After each step nothing may have failed, the
page may show none of a program's own words, and no clue may have changed; now
and then the browser's entry, which Back goes by, must be of what is shown; at the
end every move is taken back to the board it began with, and a page loaded again
is where it was.

`driver.py` is what all of them but `test-ui.py` share: the browser driven over
its debugging port, real keys, a real mouse and a real finger, and the waiting.

One suite runs them in Safari's engine, which is also that of the browsers on an
iPhone and an iPad:

    python3 sudoku/tests/test-webkit.py            # all of it, a few minutes
    python3 sudoku/tests/test-webkit.py play:held more:board solver picture

It needs macOS with Xcode's command line tools, and no server and no browser:
`webkit-page.swift`, built when it starts, holds a page in a window that is on
no screen and does what `driver.py` asks. The mouse and the keys are events of
that window, a finger's presses events made in the page. It runs the parts of
`test-ui-more.py`, `test-ui-play.py`, `test-ui-app.py` and `test-ui-safe.py`, but
for those that need what such a page has not (a service worker, paper, answers
broken on their way), and two of its own: `solver`, the solution path of a puzzle of
each level, step for step what it is in Node, and `picture`, a phone's frame and
a printed puzzle read cell for cell. `SU_AT_ONCE=<n>` says how many parts run
side by side (4), `SU_SHOTS=<dir>` keeps a picture of each part's end.

Nothing reaches the real clipboard, the device's sharing or a real file:
the page is given stand-ins that keep what they are handed. Nothing is
given a length of time to happen in: the page is asked until the thing is
so, for `SU_WAIT` seconds at the most (60), and a question the browser
leaves unanswered for twice that (two minutes at least) ends the part,
naming the question; `SU_SLOW=<n>` slows the page's thread n times and
`SU_LAG=<ms>` adds that much to every request, to try that. Only the hand
has a pace: two things in one place are never pressed within half a second,
which the page would take for a double tap. No box of the browser's own may
open, and no part may leave an error on the page or on its console.

## A family's devices

The last suite has several devices at once: browser contexts with a storage of
their own, in a Chrome without sound that it starts itself, with a server for the
pages and one for the family (`family/tests/devices.py`, which also says how to run
it in Safari's engine), on free ports:

    python3 sudoku/tests/test-family-ui.py               # every part, a few minutes
    python3 sudoku/tests/test-family-ui.py boards tabs   # these parts

| Part | What it does |
|---|---|
| `without` | no server, or nobody who has asked for a family: nothing of it is in the way, nothing is sent, and what is kept and asked is what it is without it |
| `together` | somebody has played on a tablet, a parent makes a family on a computer, and the one who played goes on there in the middle of a game |
| `boards` | two devices without contact: each goes on with the same puzzle, which is said on both when they meet, and each solves others; the keyboard's place in the lists that change meanwhile |
| `elsewhere` | a game solved on one device while it is on the board of the other, and begun anew after that |
| `away` | a game put away on one device |
| `anew` | the statistics begun anew on one device, while a puzzle is solved on the other |
| `file` | a file with progress: an old one of one's own, and somebody else's |
| `forget` | everything forgotten in one browser: the family's other devices keep what they have |
| `tabs` | two tabs of one device beside another device |
| `unheard` | another tab that saves each time this one looks or is pressed: nothing of either goes, whatever is done |
| `hands` | a finger on the page, the menu, a digit, a colour or several cells held, a hint, the solution path, a question, a practice, a puzzle half typed in, a picture read: what is new waits, but not for what has been left for two minutes |
| `by_itself` | nobody presses anything: what is new comes when the page is looked at again, or at the first touch where it has lain in sight for long, and what is looked at and what has the keyboard stay where they were; and what is only one device's own is not told to the others |
| `person` | somebody else plays here, and then the first one again: each has their own games and their own statistics |
| `turned` | the same, said in one tab while another is in the middle of something, awake or asleep: that ends, and none of it is with what the other has done; and a setting that is pressed just as the page hears of it, which is chosen if it is the device's and not if it is somebody's own |
| `unmarked` | tabs from before there was a family, asleep until somebody has gone on in another one |
| `address` | the family's link, opened in the page in the middle of a game too |
| `offline` | no connection, in a family: the page comes up from its own copy, a game is played to its end, and it goes to the others when there is one again (Chrome only) |
| `earlier` | what was there the day before is brought back, and what has been done since stays |
| `readable` | the section in the settings and the family's dialog, light and dark, and on small windows |

`FAM_SHOTS=<folder>` keeps pictures.

## The library and the digit reader

The library is made by `sudoku/scripts/gen-sudoku-library.mjs` (about 15 minutes
on nine cores), the digit reader by `sudoku/scripts/train-sudoku-digits.py all`
(about 30 minutes); see their own notes. Neither uses anything from
outside: the puzzles come from the page's generator and are graded by its
logic solver, and the reader learns from photos the script draws itself.
