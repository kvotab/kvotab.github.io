# Tests for tangent.html (Tangent)

Two suites. The first runs in Node and needs nothing else:

    node resources/tests/tangent/test-game.js     # the rules, about 4 s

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
Light trails: a point of trail every unit or so, a ship's own trail safe and
another's deadly, and trails fading. Race: six checkpoints round an island, one
taken out of turn counting for nothing, ships bouncing off the island, and three
laps to win. Then every game is played in the waiting room while players join
and leave; twenty whole matches of the new games between computer players (two
to four, in teams where the game has them, on a wide and a tall arena) all come
to an end with no NaN; and the same seed races the same race. Six of these rules
were broken on purpose (tag-backs allowed, a ship's own trail deadly,
checkpoints in any order, the circle at full speed when shared, no spare ships,
blobs that paint nothing), and a check failed each time.

Everything is seeded, so a failure comes back the same every time.

The second drives the page in headless Chrome, with real key presses, mouse
buttons and touches:

    python3 resources/tests/serve.py 8866
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" \
      --headless=new --remote-debugging-port=9366 --no-first-run \
      --user-data-dir=/tmp/tgtest --disable-gpu --mute-audio about:blank

    python3 resources/tests/tangent/test-ui.py      # about 100 s

On a computer: players join by keys and by the mouse's left, middle, right and
back buttons (no menu opens, the back button goes nowhere), a computer player
is added and its level changed, a player removed, and the points to play to
chosen. A match is started with Enter, covers the window, counts down, takes
taps, pauses by Esc and by its button, is played to its end, played again and
ended; the keyboard alone starts one from the focused Start button. Help,
settings, Swedish (kept over a reload), the sound setting and the dark theme
(read off the canvas) are tried. On an iPad lying flat: seats where the
fingers come down, a tap on one's own seat, a seat moved along to fit, eight at
most, four fingers at once each tapping its own ship, taps in the middle of
the arena counting for no one, and the pause button clear of every seat. An
iPad on its side is turned upright, and the seats must stay on the same spot of
the glass. Phones upright (390 x 664) and on their side (844 x 340): the
waiting room fits with nothing scrolling sideways, the top edge is a seat like
the others, and the computer's points are drawn clear of the seats.

The full window (the four corners, kvot-fullwin.js) takes the site's header and
footer away and puts the way home and the theme switch in the card; the
browser's full screen has a button that looks different. Full screen started
from the settings must leave the settings shown on top of it (Safari, and
Chrome with a window, put a dialog opened before under the full-screen page),
in a tab of its own brought to the front: headless Chrome refuses full screen
to a tab without the focus, as one from /json/new is, and after an Escape the
page left to the browser. The site's own test covers the full window too:
`FW_PAGES=tangent resources/tests/site/test-chrome-full-window.py`.

Football: chosen and kept, players in two teams by turns, a team's button
moving a player, no match while a team is empty, two balls, each team starting
in its own half, keys tapping ships, no spheres, a goal said aloud, three goals
winning the match with the teams, their players and goals on the end card,
playing again, and back to the last ship. On an iPad the players at each end
start in the team whose goal is on their side, and on a phone on its side the
waiting room still fits.

The other games: the Game button opens the list of all nine, the one being
played marked. Paint, Tag, Collect, King of the circle, Light trails and Race
are each chosen, named and described, played in the waiting room, offered in
teams only where the game has them (Paint, Collect, King of the circle),
started with Enter and seen to be on in the game's state (paint on the floor,
someone "it" with a fuse, three stars out, the circle, trails, each racer's
progress); three rounds are then won for Red by the test's lever
(`TG.test.win`), and the end card says "Red wins!". Paint in teams is chosen
and kept, and the Red team wins by points. Together is started by one player
alone, with no points to play to; it ends when everyone is down, the end card
says how long they lasted, and the best time for one player is kept. On a
phone on its side the waiting room for Paint in teams still fits.

Check the ports first (`lsof -nP -iTCP:8866 -sTCP:LISTEN`, and 9366): other
sessions use ports too. `TG_HTTP_PORT` and `TG_CDP_PORT` choose others, and
`TG_SHOTS=<folder>` saves screenshots. Name sections to run only those:
`test-ui.py desktop fullscreen ipad turning phones football games`. The game
makes sounds: always start the test Chrome with `--mute-audio`.

After a change to `site.js`, run `resources/tests/site/test-chrome-nav-menu.py`
too.

## What the tests cannot say

- **A real iPad or iPhone.** Touches are Chrome's touch emulation. How quickly
  a real screen answers, and the system's own gestures (four and five fingers
  on an iPad, the home bar on an iPhone), are not tried; Help says how to turn
  the iPad's gestures off.
- **Which way iPadOS counts its turns.** The page keeps the seats on the glass
  by `screen.orientation.angle` (or `window.orientation`), taken as degrees the
  device is turned anticlockwise, as the specification, Android and Safari's
  documentation have it. Only Chrome's emulation has been turned. If seats on
  a real iPad land on the opposite side after a turn, the sign in tangent.js's
  `toLayout`, `toNatural` and `setNatural` is the place to look.
- **How football feels with people.** The ball's drag, the goals' width and the
  computers' play were tuned by computer-only matches (a match of two normal
  computers to five goals takes about four and a half minutes); how it plays
  with children's fingers is not known yet.
- **How the other games feel with people.** Their numbers were tuned the same
  way, by computer players only: a Paint round lasts its 40 s, a Tag fuse 12 s,
  a Collect round about half a minute, King of the circle about 50 s for two
  and a minute and a half for six, Light trails about a minute, a Race of three
  laps about 45 s, and Together lasts about a minute and a half for one normal
  computer and over four minutes for three. Whether people find them too easy
  or too hard is not known: only computer players play the rounds through, and
  the page's tests win theirs by the lever.
- **Sound.** It is made, muted. No one has listened to it in these tests.
- **Gamepads.** Headless Chrome has none; the code reads them each frame by the
  standard Gamepad API.
- **Full screen and keeping the screen awake** need a real browser's
  permission; the buttons and calls are there, untried.
