# Tests for premiar.html (Premiär)

Three suites. The first runs in Node and needs nothing else:

    node premiar/tests/test-game.js     # the rules and the deck, under a second

`test-game.js` plays each rule out on a small match set up for it. The
settings (only the choices offered are taken). The waiting room: names
tidied and cut, the same id the same player, ten players at most with ten
colours, no start while a phone's player has no name or the films are too
few. The start: one film and the tickets set for each, an order with
everyone in it once, a film with no year or with an id in use left out, and
one seed one game. Where a film fits: before, between and after, and on
either side of a film of its own year. A turn: pointing, the year (kept,
taken back, refused when it is no year), another trailer for a ticket (the
place and the year do not follow to the new film, and the phones are told it
is another film), a trailer passed over at no cost, placing, right and
wrong. The year named exactly wins a ticket whether the film stays or not,
and never a sixth. The doubts: not by the player on turn, not at the place
taken or one another doubter has, one each, a ticket each whatever comes of
it; the film to the first doubter who is right, into their own line where it
belongs there; the answer as soon as everyone in contact has had their say
or no place is left, and none where no one has a ticket. The end: the round
played out after the first full line, a shared win, the longest line
winning, the films running out, the game ended by hand, played again, and
back to the waiting room. Players lost and found, and taken out on turn, off
turn, while the answer waits for them, and as the last of a round. What a
phone is told: nothing of the film before the answer, the guess at the year
to its player only, who may doubt and where. Then 400 whole games by chance,
with every line checked for its order, every film for being in one place
only and every ticket count for its bounds after every step.

The deck (`js/premiar-deck.js`): every row whole, no trailer and no film
twice, the addresses written right (also for a file name with a question
mark in it), what each setting leaves (the best known, from a year on,
without horror: enough films for ten players whatever is chosen), and a
game's draw: none twice, none of those shown lately while others are left,
old films more often than their share of the deck.

The second drives the page in headless Chrome: a big screen of 1440 x 900 and
phones, each a tab of a phone's size in a browser context of its own. No
trailer is fetched from anywhere: the films are sixty made up for the test,
each with `clip.mp4` (twenty seconds of ffmpeg's test pattern with a tone,
made with the command below) from the test's own server.

    python3 resources/tests/serve.py 8873
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" \
      --headless=new --remote-debugging-port=9373 --no-first-run \
      --user-data-dir=/tmp/pmtest --disable-gpu --mute-audio \
      --disable-background-timer-throttling --disable-renderer-backgrounding \
      --disable-backgrounding-occluded-windows about:blank

    python3 premiar/tests/test-ui.py      # about two minutes

Start Chrome with `--mute-audio`: the clip has a tone. Its sections:

- `lobby`: the code and where it leads, players added at the screen with the
  keyboard and taken out, the settings (taken when the dialog closes, kept
  for the next visit, and how many films they leave), the help, and the
  start.
- `local`: a game of two at the screen with the mouse and the keys. A
  browser that will not play before the page has been pressed (made up for
  the test) is told of, with a Play button. The trailer plays, pauses with
  the space bar, stops eight seconds before its end and can be watched
  again; a place pointed at with the mouse and moved
  with the arrow keys; the year; Enter to place, to show the answer and to go
  on; the rest of the trailer with the answer; a wrong place and a doubt that
  takes the film, the clock waiting while the doubter points; another trailer
  for a ticket; the game played to its end, again, ended at the bar, and
  alone.
- `phones`: one phone let in by the camera (a canvas standing in for a
  webcam, read with BarcodeDetector) and one by its link, pasted, both over
  real WebRTC. The first phone in starts the game. A turn on a phone: the
  place seen on the big screen and the other phone as it is pointed at, the
  year seen by no one else, the film placed; the other phone doubts, and
  takes the film; nothing of the film is in what a phone is sent before the
  answer. A turn taken over at the screen; a phone lost, its turn played at
  the screen, and the same phone let in again during the game with its films;
  a new phone turned away once the game has started; a player taken out; a
  new name.
- `trailers`: films whose trailer is not there are passed over at no cost and
  do not count as shown; a trailer that never starts is said to be slow, and
  another can be asked for; and when none plays the game says so and stops
  trying.
- `language`: every text there in both languages and none left the same,
  every text the page names exists, a phone takes the game's language, the
  Swedish title with the answer, and the language changed during a game.
- `layouts`: ten players, a line of fourteen films and nine who may doubt on
  the big screen at 1920 x 1080, 1440 x 900, 1280 x 720, 1024 x 768 and
  820 x 1180, with nothing cut off and the picture in its shape; the end with
  ten; the game's own page on a phone, upright and on its side; and a phone's
  screens at five sizes, with fields of 16 px (iOS zooms into smaller ones).

On a Mac, `test-webkit.py` puts the page in Safari's engine (a WKWebView:
the program of the drawing game's tests, `cyklar/tests/webkit-phone.swift`,
built with `swiftc`), with the same server and Chrome:

    python3 premiar/tests/test-webkit.py      # about 40 s

- `phone`: a phone in Safari's engine joins a big screen in Chrome by its
  link, starts the game, plays its turn (a place, the year, the film placed)
  and doubts the other player's film, over a WebRTC channel between the two
  browsers; its screens hold their buttons and nothing scrolls sideways.
- `screen`: the big screen in Safari's engine, with a Chrome phone: the
  trailer plays, stops before its end and plays on with the answer, the next
  one plays by itself, and the picture keeps its shape.

It makes no sound: the clip's volume is set to nothing before anything plays.

Every section ends by asking each page whether it asked for a text that does
not exist. Check the ports first (`lsof -nP -iTCP:8873 -sTCP:LISTEN`, and
9373): other sessions use ports too. `PM_HTTP_PORT` and `PM_CDP_PORT` choose
others, `PM_SHOTS=<folder>` saves screenshots, and sections can be named:
`test-ui.py lobby local`.

The clip:

    ffmpeg -f lavfi -i "testsrc=size=160x90:rate=5:duration=20" \
      -f lavfi -i "sine=frequency=330:sample_rate=22050:duration=20" \
      -c:v libx264 -preset veryslow -crf 36 -pix_fmt yuv420p -g 10 \
      -c:a aac -b:a 16k -ac 1 -movflags +faststart -map_metadata -1 clip.mp4

## What the tests cannot say

- **The trailers themselves.** The tests play one made-up clip. The deck's
  trailers are at the Internet Archive and Wikimedia Commons, which can be
  slow, take a file down or change an address; the page passes over a trailer
  that does not play, and `scripts/build-deck.py --probe N` asks ffprobe about
  N of them. The test's server does not serve parts of a file, so winding a
  trailer is not tried (the clip is played fast instead).
- **What a trailer gives away.** A trailer may show its year in the middle,
  or be a later re-release's; none has been looked through. Only its end is
  held back.
- **Whether a film and its trailer belong together.** They are matched by
  title and year, not by eye.
- **Real phones on a real Wi-Fi**, a real webcam reading a phone's screen,
  Safari on an iPhone and Chrome on Android: as for the drawing game, whose
  connection this page uses ([its notes](../../cyklar/tests/README.md)).
- **A browser that refuses to play sound** before the page has been pressed
  (Safari, when a phone starts the game and no one has touched the big
  screen). The page then shows a Play button, tried here with a refusal made
  up: neither headless Chrome nor the WKWebView of `test-webkit.py`, its
  clip's volume at nothing, refuses.
- **How it plays with people.** The number of tickets, the time to doubt and
  how much of a trailer is shown were chosen without anyone playing.
