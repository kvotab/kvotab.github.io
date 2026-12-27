# Tests for tangent.html (Tangent)

Ten programs. Five run in Node and need nothing else:

    node tangent/tests/test-game.js     # the rules, about 9 s
    node tangent/tests/test-steps.js    # the first steps, a second
    node tangent/tests/test-book.js     # the players' names, results and unfinished match, a second
    node tangent/tests/test-words.js    # the words in both languages, at once
    node tangent/tests/test-files.js    # the page's files and its copy for playing offline, at once

With names after it each runs those of its parts only (`test-game.js football`).
Five drive the page in a browser: `test-ui.py` and `test-ui-more.py` in Chrome,
`test-random.py` there too, pressing whatever there is at random,
`test-webkit.py` in Safari's engine and `test-firefox.py` in Firefox. Each has
its part further down.

## The rules: test-game.js

It plays each rule out on a small match set up for it: a tap off the circle
along the tangent and onto a new circle turning clockwise, the spheres' beat
and direction, walls, spheres meeting (two colours destroy each other, one
colour passes), hits and the moments after the start when no ship can be hit,
ships knocking each other off their circles, rounds, draws, the match's end and
the walls closing in. Then the computer players play whole matches on arenas
from 0.46 : 1 to 2.4 : 1 with two to eight players: every round ends, nothing
turns into NaN, the same seed plays the same match tap for tap, and a hard
computer beats an easy one far more often than not (a normal one too, less
often).

Football has its own: the teams and where they start on wide and tall pitches,
a flying ship sending a ball on faster than itself while going on as it went,
the least kick of a touch, the drag, the long walls, the end wall beside a goal,
the posts, goals at both ends (and on a tall pitch at the top and the bottom),
the ball back in the middle after a goal, balls knocking each other, the match
won at the points chosen with no ball coming back and no goal counting after,
the waiting room where goals count for no one, and computer players over whole
matches with one to three balls (every match ends, no ball leaves the pitch,
the same seed plays the same match, and a hard computer beats an easy one).
Each rule was broken on purpose once, to see a check fail.

The seven other games have theirs. Paint: a floor of squares, painted by the
ships that pass and by the blobs where they land, over another's paint too and
in a team's colour in teams; when the time is up the most of the floor takes
the round, and a tie gives it to no one. Tag: someone is "it" from the start, a
touch passes it on with no tag-back, "it" flies a little faster, and when the
fuse burns out "it" is out until one ship is left. Collect: three stars for two
players and six for eight, a star taken and back somewhere else, ten to win and
fifteen in teams. King of the circle: the circle in the middle, its time at full
speed for one ship alone and at half speed each when shared, the circle moving
now and then, a sphere knocking a ship off its circle and hurting no one, and
fifteen seconds to win. Together: the cannon in the middle firing, a player's
sphere destroying the arena's, a ship hit going down and coming back while
someone still flies, a spare bringing everyone back when the last is hit, the
end when no spare is left with how long they lasted, and one player alone.
Light trails: a point of trail every unit or so, another ship's trail deadly at
once (the kill its owner's), a ship's own trail harmless while it is fresh and
deadly once it is a second old (`TRAIL_FRESH`, a kill for no one), a ship that
only circles destroyed by its own trail within its first turn, and trails
fading. Race: six checkpoints round an island, one taken out of turn counting
for nothing, ships bouncing off the island, and three laps to win. Then every
game is played in the waiting room while players join and leave; twenty whole
matches of the new games between computer players (two to four, in teams where
the game has them, on a wide and a tall arena) all come to an end with no NaN;
and the same seed races the same race. Eight of these rules were broken on
purpose (tag-backs allowed, checkpoints in any order, the circle at full speed
when shared, no spare ships, blobs that paint nothing; and in light trails a
ship's own trail never deadly, as it once was, deadly at once, or a ship its
own killer), and a check failed each time.

The buttons have theirs. A match set up to turn anticlockwise: every ship
starts so, its centre to its left, and a tap from a flight puts it on a
circle that way. `turn`: onto a circle the other way through the same point,
on the same way, its centre across the ship; the same way again changes
nothing; off the circle, and from a flight onto a circle either way; nothing
while the round counts down. Presses as the four ways of playing take them:
one button tapped (a press is a tap), two buttons tapped (the button that
turns the way the ship already turns sends it straight on, the other turns
it the other way), one button held (a circle while it is down, straight on
when it comes up) and two held (the last pressed wins, and the other again
when it comes up). Buttons held are kept while the round counts down and
followed when it starts (a ship with none held flies straight on, a
computer's is left as it was); the press that seats a player is only kept;
and a ship knocked off its circle by a wall while its button is held circles
again `RELATCH` later (tapped, it flies on). Anticlockwise, the race goes
round the other way. Computer players with two buttons play every game to
its end, turning both ways, and with one button anticlockwise four games,
turning that way only; a hard computer with two buttons beats an easy one;
the same seed plays the same light trails turn for turn; and the waiting
room with two buttons held plays every game while people press and players
leave. Eleven of these rules were broken on purpose (the circle the other way
refused, the anticlockwise centre on the right, the same button never
straight on, letting go doing nothing, the first of two held winning, held
buttons not followed at the start, no circling again after a knock or
circling again at once, the race always clockwise, the seating press played,
two-button computers turning one way only), and a check failed each time.
With one button, clockwise and tapped, the computer players play as they did
before the buttons were added: 29 seeded matches over the nine games gave
the same taps at the same steps (checked while writing them; not a test).

Mixed: every seven rounds have each of its seven games once, in another order
each match and never the same one twice running; the race has its island and
the others a bare floor; there are two seconds to see which game comes, and
then the count; a point a round, whatever the game; and the waiting room flies
as in the last ship. The last ship in two teams: a team's spheres pass its own
ships and one another, the other team's destroy, the round goes to the team
that still flies (to no one when no one does), and computer players make for a
rival and not for their mate.

The shield of a player who needs help: only the one who was given it has one,
it takes the first hit (in light trails it carries the ship through a trail),
the ship cannot be hit for a moment after, the next hit destroys it, and there
is a new one each round; in the games in which no one is shot down there is
none. Extras: none unless asked for and none in the waiting room; the first
after four seconds and then one every six, each on the floor for nine, away
from the ships and kept inside the walls as these close in; a shield, three
spheres at a time for six seconds, and a sweep that clears the others' spheres
round about; one ship has each of them, and never one that is destroyed; gone
when the next round starts; in mixed only in its rounds of the last ship; and
computer players fly for them.

The last seconds, paint's five and the three of each fuse, tick once each. And
when a player leaves the waiting room, the
floor, the spheres, the trails, how far each has come in the race, who is "it"
and who touched a ball last stay with those they belong to, though the players
after the one who left have moved up a place; what was the leaver's is no
one's.

A match can be begun where another was left: the round, the points and the games
left of a mix are those, and what makes no sense of it is left out. And a
computer can play in a player's place for a while, at the level asked for; then
the player is there again, with no button down.

Everything is seeded, so a failure comes back the same every time.

## The first steps: test-steps.js

*Learn it in a minute* (`js/tangent-steps.js`) is one small match after another
with one ship in it: fly, circle, fly again (or left, right and straight, where
there are two buttons, and hold and let go where they are held), three stars,
ten seconds against the cannon, and a round against an easy computer. Which
steps there are goes by how the buttons are set. Each is done by what it asks
for and by nothing else: the wrong button, a tap where the button is to be held,
a press where a star is to be taken. A step that is failed begins again, as many
times as it takes, and every one can be skipped. And that they can be done is
tried by a player made for it, on a wide screen and a tall one.

## What is kept: test-book.js

What the page keeps about its players (`js/tangent-book.js`). Names: on one
line, of twelve letters at the most, a
letter being what a reader takes for one (an emoji of several parts, an accent
put on afterwards), with no marks that cannot be seen; and the names used
before, the newest first, each only once. The players of the last match, kept
and read back the same, and what is made of a browser's storage that holds
something else: no list, a player with no button, one button or one colour
twice, more than eight players, a level there is none of. And what each player
did: whole matches are played by computer players, and what the book gathers
from a match's events is held against counts made in the test from the match
itself, step by step: hits, stars, how many times "it" was passed on, the most
of the floor, the time in the circle, the quickest lap, goals and own goals,
spheres shot down, and who took each round.

A match that is not finished, put aside as a round begins and read back: the
game, the round, the points, who plays and who is away, and what each has done
so far; the engine takes it up from there. What is no match to go on with: one
that is twelve hours old, or has come no further than its first round, or is
won, or lacks one of its players (a finger's player on a screen that is not
touched), or makes no sense. And the titles at a match's end: the winner who was
last halfway, the longest run of rounds, the one who was a single point behind,
the most walls, bumps and turns and the fewest, each by a clear margin; three at
the most, one a player.

## The words: test-words.js

The two languages have the same words with the same names to fill in, Help has the
same parts in both, every word that the page or a script asks for is there, and
every word there is, is used. The page as it is written has the English ones, for
the moment before its script runs. And how they are set: no straight quotation
marks, no blanks at an end, no long dash, and nothing of what the page was before.

## The files: test-files.js

Every file that the page names is there, and its own scripts and styles have a
version stamp, a new one when the file is another than at the last commit. Each
script makes one name for the others and names nothing twice. The service worker
(`tangent-sw.js`) and `js/tangent-offline.js` mean the same cache and the same
marks; the list of what is kept is read off the page as it is; and the worker's
rule for whether a page and its files are of one version is run on some that are
and some that are not. The manifest's icons are there in their sizes, the picture
that a shared link shows is as large as the page says, and the short address leads
to the page.

## The page: test-ui.py

It drives the page in headless Chrome, with real key presses, mouse buttons and
touches:

    python3 resources/tests/serve.py 8866
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" \
      --headless=new --remote-debugging-port=9366 --no-first-run \
      --user-data-dir=/tmp/tgtest --disable-gpu --mute-audio about:blank

    python3 tangent/tests/test-ui.py                 # 1 to 2 min
    python3 tangent/tests/test-ui.py people board    # some of its parts

It is in nineteen parts, each with tabs of its own in a browser context of its
own, so that no part sees what another has kept in the browser; five run at a
time (`TG_JOBS` for another number). Nothing is given a length of time to
happen in: the page is asked until it is so, a press is given the page's own
frames to be played in, and what stands on the screen for a moment only is
looked at with the page's clock slowed, or going on by the same little in every
frame, so that nothing is stepped over. What is timed is timed in the page's own
seconds, in which a frame of more than a tenth of a second counts as a tenth, as
it does for the game. What no check looks at is hurried through, and never beyond
the moment the next check waits for, so that a call which comes half a second
late has missed nothing. `TG_SLOW=6` slows the page's thread six times, to see
that all this holds.

- `desktop`: players join by keys and by the mouse's left, middle, right and
  back buttons (no menu opens, the back button goes nowhere), a computer player
  is added and its level changed, a player removed, and the points to play to
  chosen. A match is started with Enter, covers the window, counts down, takes
  taps, pauses by Esc and by its button, is played to its end, played again and
  ended; the keyboard alone starts one from the focused Start button. Help,
  settings, Swedish (kept over a reload), the sound setting and the dark theme
  (read off the canvas) are tried. The full window (the four corners,
  kvot-fullwin.js) takes the site's header and footer away and puts the way home
  and the theme switch in the card; the browser's full screen has a button that
  looks different. The site's own test covers the full window too:
  `FW_PAGES=tangent resources/tests/site/test-chrome-full-window.py`.
- `visits`: what a browser has kept from before: the game and how it is played,
  the players of the last match (names, colours, buttons, levels, teams), a
  Swedish browser's first visit, settings that make no sense, settings cut
  short, and a browser that keeps nothing.
- `people`: a name in the list opens the player: the name typed (no letter of it
  a player, twelve at the most), the colour and shape, two players swapping
  theirs, the shield, a computer's level, taking the player out, all of it by
  the mouse and by the keyboard, which is put back where it was. Names used
  before are offered again; the players of the last match come back when the
  page is opened again; Play now starts a match against three computers; Forget
  the names empties what is kept. On an iPad too, where the screen's keyboard is
  not brought up unasked.
- `ipad`: lying flat: seats where the fingers come down, a tap on one's own
  seat, a seat moved along to fit, eight at the most, four fingers at once each
  tapping its own ship, taps in the middle of the arena counting for no one, and
  the pause button clear of every seat.
- `turning`: an iPad on its side is turned upright, and the seats must stay on
  the same spot of the glass; with computers alone the score's strip must be at
  what is the top, at every angle. An iPad in full screen, played by a script,
  that says only when it is upright again: any other turn takes the page out of
  full screen, says why and has a match wait, and neither a keyboard on the
  screen nor another app that leaves its half of it is taken for a turn; nor is a
  tablet of another make that has its size a second after its angle. When it is
  the player who leaves full screen the card says so, though an iPad leaves the
  window too, a moment earlier.
- `phones`: upright (390 x 664) and on their side (844 x 340): joining and a
  round there, the rule shown before it in even lines, and the end card's
  buttons.
- `room`: the waiting room on thirteen screens, from 1920 x 1080 to 320 x 480,
  with no one there and with eight players, in teams or not, in both languages:
  the card on the screen, nothing scrolling sideways, every button in reach, no
  name over the button beside it, and room left for a scrollbar where there may
  be one; and the dialogs on the smallest of them.
- `fullscreen`: full screen started from the settings must leave the settings
  shown on top of it (Safari, and Chrome with a window, put a dialog opened
  before under the full-screen page), and leaving it while playing pauses the
  match; in a tab of its own brought to the front: headless Chrome refuses full
  screen to a tab without the focus, as one from /json/new is, and after an
  Escape the page left to the browser.
- `games`: the Game button opens the list of all ten, each with a picture, the
  one being played marked. Each is chosen, named and described, played in the
  waiting room, offered in teams and with extras only where it has them, started
  with Enter and seen to be on in the game's state; three rounds are then won
  for Red by the test's lever (`TG.test.win`), and the end card says so, with
  what each player did. Paint in teams is won by points. Together is started by
  one player alone, with no points to play to; it ends when everyone is down,
  the end card says how long they lasted, and the best time is kept.
- `football`: players in two teams by turns, a team's button moving a player, no
  match while a team is empty, two balls, each team starting in its own half, no
  spheres, a goal said aloud and written on the floor, three goals winning the
  match, the goals one by one on the end card. On an iPad the players at each
  end start in the team whose goal is on their side.
- `mixed`: before each round its game, number, rule and picture, then the count;
  eight rounds, each of the seven games once before any comes again; the match
  won by points; the end card with each round's game in the colour of whoever
  took it.
- `extras`: chosen and kept; one comes up by itself; a shield, three at a time
  and a sweep flown through, each said by the ship and heard, the first two with
  a ring round the ship while they last, the sweep with one that goes out over
  what it clears; a player's shield there at the start of each round.
- `board`: the points in a strip over the arena, by name, where no one has a
  seat, with what is played beside them, and on the seats, turned to their
  players, where they have; how each is doing in the round (the floor, the
  stars, the seconds in the circle, the laps) by the name; and nothing written
  lies over a ship: a ship put on "Go!", on a banner, on another's word, on the
  seconds counted and on a seat is seen there.
- `ending`: for a moment no press reaches the end card, meant as it may be for
  the match; what each did, the rounds one by one, the matches won, confetti
  (none for someone who asks for less motion); another game chosen there starts
  at once with the same players.
- `pausing`: Play on starts with a short count, everything still; a player's
  space bar does not press the pause card's button; the match waits when the
  window, the tab or the full screen is left; a held button let go meanwhile is
  let go.
- `pace`: slow and fast, measured by the round's clock against the page's; the
  best time of Together kept for each.
- `faster`: fast forward is offered only while computers alone are left in a
  round, in the middle of the arena, saying why; a click makes the round go
  about five times as fast, another goes back, and the round's end turns it off.
  Playing on then needs no count, and leaving the window does not pause.
- `controls`: the buttons, from the settings. Anticlockwise is chosen, kept and
  said, and a player who joins circles that way. Two buttons each: a player
  waits for a second key and is told so, no match starts while anyone waits, and
  the mouse's left and right buttons are one player; in a match the keys turn
  left and right and send the ship straight on as two buttons tapped do, the
  mouse's buttons too. Held: a round started with no key down sends every ship
  straight on; a key held circles, two held the way of the last pressed, the
  last let go the other's, and none straight on; a key held through the start
  circles from the first moment. Back to one button, every player keeps the
  first key or button.
- `pills`: on an iPad with two buttons each the seats are pills, their halves on
  each player's left and right (across the table, on the screen's right), a seat
  moved along to fit, the pause button clear of them all, each half turning its
  way, and a finger kept on a half held. On a phone on its side the players of
  the last match, who sat closer with one button each, are moved apart, each
  ship in front of its seat.

## What is round the game: test-ui-more.py

    python3 tangent/tests/test-ui-more.py                 # about 1 min
    python3 tangent/tests/test-ui-more.py steps kept      # some of its parts

With the same server and Chrome, in fourteen parts:

- `steps`: *Learn it in a minute* gone through by keys from the button to the card
  at its end: what each step says, the dots, the stars counted down, a hit and a
  lost round, the praise; a match against computers from there; skipped, stopped
  and left by Esc, and where it is offered to whom. `ways`: the same with the
  button held, with two of them, and by fingers on an iPad and a phone.
- `empty_room`: while no one is there computers play the chosen game behind the
  card, without a sound or a point; they rest after a while, so that a page that
  is left open costs nothing; whoever comes has the room to try their button in;
  and there is none of it where there is no room beside the card, or where less
  motion is asked for.
- `kept`: a match left by a load of the page, by *End the match* or by closing it is
  offered in the waiting room and gone on with: the same round, points, players
  and buttons, and a mix with the games it had left. Football is kept after each
  goal; what is a day old or makes no sense is not offered.
- `back`: the browser's Back pauses a match, and once more leaves it; from a card it
  goes to the players; and the history is left as it was found.
- `pause_card`: which game, how far, how it stands and its rule; the switch that lets
  a computer play for someone who has to go; the volume; How to play; Start over,
  which asks once more; a match that nobody has pressed a button in for a round,
  which waits; and the same card on a phone, held upright and on its side, with a
  full screen to offer and with none: its buttons fill their rows.
- `options`: the volume, calm effects, the games of the mix, Help and its pictures,
  the facts to put into a letter (no names among them), and what is forgotten.
- `gamepads`: headless Chrome has none, so the page is told of some by a script in the
  browser's place (`navigator.getGamepads` and its events): each button is a
  player, a trigger half pressed too; Start starts, pauses and plays again; when a
  gamepad goes, the match waits and says whose it was, and that it is back; and
  the first steps by its cross.
- `aim`: the line ahead of a ship, for whoever has it, drawn where the ship then
  flies.
- `seats`: a finger kept on a seat takes it along the edge and round the corner, and
  not onto another's; and somebody taken out who presses again is who they were.
- `titles`: the words for a few at the end of a match.
- `faults`: errors made on purpose in the rules, in a picture, in a press and in the
  browser's storage: the round starts over with the points as they were, or the
  players are back in the waiting room with the match to go on with, and what
  happened is said in words.
- `missing`: a script that never came: the page says so, in the browser's language,
  with a button that loads it again.
- `offline`: the page from a server of the test's own. The first visit keeps a copy;
  with the server shut, silent or in trouble the page comes up from it and is
  played; a newer version is said in the waiting room and taken by its button; one
  that lacks a file never takes the place of one that is whole.

## Somebody who presses everything: test-random.py

    python3 tangent/tests/test-random.py                 # seeds 1 to 6, about a minute
    python3 tangent/tests/test-random.py 7 8             # these seeds

A visitor presses, types, slides and leaves by the numbers of a seed, some thirty
times a second, on a computer, an iPad or a phone, while rounds are hurried and
now and then won and, with an odd seed, something goes wrong in the game itself.
After every step the page is looked at: no errors, nothing "undefined", the card
that belongs to what is going on, the ships of those who play, no two with one
colour or one button, no hidden thing with the keyboard, nothing scrolling
sideways, and a Back in the browser that has something to go back to for as long as
a match goes on and nothing in the waiting room. Back twice in a row leaves the
page; the visitor comes in again by Forward and goes on. At the end it has to find
its way back to the waiting room by Esc alone and be played to the end of a match.

## Safari's engine: test-webkit.py

For a Mac with Xcode's command line tools (swiftc). It needs the server above,
and no Chrome, and runs the parts of `test-ui.py` and `test-ui-more.py`:

    python3 tangent/tests/test-webkit.py                 # 2 to 3 min
    python3 tangent/tests/test-webkit.py ipad phones     # some of its parts

The page stands in a web view (the program of the drawing game's tests,
`cyklar/tests/webkit-phone.swift`) in a window off every screen, in a frame as
large as the screen a part asks for, and the same checks are made there. The
layout, what is drawn and how the scripts run are the engine's. What Chrome does
from outside is done by a script in the page: fingers, clicks and keys are events
it makes, and so is what a browser does by itself with a key (a letter in a
field, Enter on a button, Esc in a dialog), so of those it says little. Seven
parts are left out: `desktop` and `controls`, which want a real mouse,
`fullscreen`, `visits`, which wants browsers with other languages and other
settings, and `back`, `offline` and `missing`, which want a page that is no frame
of another. A web view has no switch for the sound as Chrome has: before the
page's scripts run it is given a way out for its sound that never opens. Three
parts run at a time (`TG_JOBS`), and `TG_SHOTS` works here too.

## Firefox: test-firefox.py

    FIREFOX=<the program> python3 tangent/tests/test-firefox.py                 # 3 to 4 min
    FIREFOX=<the program> python3 tangent/tests/test-firefox.py ipad phones     # some of its parts

The same parts with the same checks in Firefox, asked by its own protocol
(WebDriver BiDi). `FIREFOX` is the program inside the application, which does not
have to be installed: a copy taken out of Mozilla's disk image does. Every page
is a Firefox of its own, with no window and no sound, and a profile and a home
folder that are gone when it is. Fingers are the mouse here where a button is
tapped: a finger put down and lifted by Firefox's remote control is a click only
now and then.

## Faults put in on purpose

Faults were put into copies of the scripts on purpose, one at a time, to see a
check fail for each, and the check that was meant for it: one that fails now and
then on a busy computer catches anything. Of 79 in the rules `test-game.js`
catches 78, and the one left changes nothing (the seconds already called are
forgotten twice between two rounds). Of the others none gets through: 58 in what
is kept about the players (`test-book.js`), 4 in the page's files
(`test-files.js`), 206 in the page, its sounds and its styles (`test-ui.py`), and
190 in the first steps, the waiting room, the match that is kept, the pause card,
Help, the errors that are told and the copy for playing without a connection
(`test-ui-more.py`).

## The ports, and other settings

Check the ports first (`lsof -nP -iTCP:8866 -sTCP:LISTEN`, and 9366): other
sessions use ports too. `TG_HTTP_PORT` and `TG_CDP_PORT` choose others, and
`TG_SHOTS=<folder>` saves screenshots. `TG_URL` is another address of the page:
a copy with a fault put into it, say; with `TG_STOP=1` the first check that fails
ends it all, which is all that is asked of such a copy. The game makes sounds:
always start the test Chrome with `--mute-audio`.

After a change to `site.js`, run `resources/tests/site/test-chrome-nav-menu.py`
too.

## What the tests cannot say

- **A real iPad or iPhone.** Touches are Chrome's touch emulation and, in
  Safari's engine, events made by a script. An iPad in Xcode's simulator, with
  its own Safari and a finger driven by XCUITest, has been tried by hand and is
  no part of these programs: four fingers at once, a seat slid along the edge,
  the first steps, full screen, and the iPad turned each way with the seats
  staying at the same side of the glass. Its Safari counts
  `screen.orientation.angle` from the long side and the other way round, so the
  page goes by `window.orientation` where there is one; and in full screen it
  says neither of the two but for upright again. `turning` has an iPad of both
  kinds. One turned right round in full screen, from one side to the other, shows
  nothing at all to the page: the seats are at the wrong sides until full screen
  is left. The page as an app from the home screen has been tried there too, on an
  iPad and an iPhone: added by Safari's Share, turned each way in a match, begun
  with the site cut off, and with a new version of it on the site. Taps count down
  to the edge of the glass, over the home bar as well. How quickly a real screen
  answers, and the system's own gestures (four and five fingers on an iPad, a swipe
  up from the home bar), are not tried; Help says how to turn the iPad's gestures
  off.
- **How football feels with people.** The ball's drag, the goals' width and the
  computers' play were tuned by computer-only matches (a match of two normal
  computers to five goals takes about four and a half minutes); how it plays
  with children's fingers is not known yet.
- **How the other games feel with people.** Their numbers were tuned the same
  way, by computer players only: a Paint round lasts its 40 s, a Tag fuse 12 s,
  a Collect round about half a minute, King of the circle about 50 s for two
  and a minute and a half for six, a Race of three laps about 45 s, and
  Together lasts about a minute and a half for one normal computer and over
  four minutes for three. Light trails, with every trail deadly (a ship's own
  once it is a second old) and trails lasting 5 s, gives two normal computers
  rounds of about 18 s (the middle of a hundred rounds), four about 10 s and
  eight about 7 s; a hard computer beats a normal one about two rounds in three
  and an easy one nearly always. With two buttons each, light trails'
  computer players last much longer, turning out of tight spots either way:
  rounds of about 36 s for two normal computers, 44 s for four and 48 s for
  eight, ended by the walls closing in; a hard one beats a normal one about
  three rounds in four. Whether people find them too easy or too hard is not
  known: only computer players play the rounds through, and the page's tests
  win theirs by the lever.
- **Holding on a real device.** Hold to turn was tried with Chrome's touch
  emulation and its key events. How many fingers held at once a real iPad
  follows is not known, and many keyboards cannot tell several keys held at
  once (two players each holding two keys can be too many): pick keys far
  apart.
- **Fast forward on a slow device.** It plays five steps for every one, but a
  frame stops after 12 ms of them, so a slow device goes as fast as it can
  rather than stalling. Eight hard computers in Light trails think for about
  15 ms a second of play on the computer the tests ran on (with two buttons
  each about a third more); how fast an older iPad then fast forwards is not
  known.
- **Sound.** It is made, muted. No one has listened to it in these tests.
- **Gamepads.** None of the browsers here has one: the tests stand in for what
  the standard Gamepad API says of them. How a real one numbers its buttons, and
  the stick that some of them have for a cross, are not tried.
- **The page as an app, and offline on a phone.** The copy, the newer version and
  the manifest are tried in headless Chrome; that a phone or a computer offers to
  install it, and what it looks like then, is not.
- **Full screen in a window, and keeping the screen awake.** Full screen is tried
  in headless Chrome only; keeping the screen awake needs a real browser's
  permission: the calls are there, untried.
