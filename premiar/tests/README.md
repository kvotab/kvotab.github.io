# Tests for premiar.html (Premiär)

Four suites. The first two need nothing else, the one Node and the other
Python:

    node premiar/tests/test-game.js             # the rules, the films and the songs, under a second
    python3 premiar/tests/test-build-music.py   # the rules the list of songs is made by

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
only and every ticket count for its bounds after every step. And a game of
songs: a phone is told which kind of game it is, a line and the answer say
who sings, and a video's id never leaves the big screen.

The deck (`js/premiar-deck.js`): every row whole, no trailer and no film
twice, the addresses written right (also for a file name with a question
mark in it), what each setting leaves (the best known, from a year on,
without horror: enough films for ten players whatever is chosen), and a
game's draw: none twice, none of those shown lately while others are left,
old films more often than their share of the deck.

The songs (`js/premiar-music.js`): every row whole (a year, a title, a
performer, a video id of YouTube's eleven characters, a length), no video
twice, no year in a title's own right, what each setting leaves, and a game's
draw as for the films.

`test-build-music.py` runs the rules of `scripts/build-music.py` on songs
made up for it, and fetches nothing: which video is taken for a song (its
title names the song and a performer, says no year, and is no live, lyric,
sound-only or other version); who a card names (those the video names, in
its order, three at most, and not everybody who has recorded the song); and
that a video of somebody born or formed after the song's year, a later
recording, is left out, with two years' grace for a group and none known
doing no harm. It cannot say that the list is right: a year is Wikidata's,
and a later recording by somebody who was already there is found by eye.

The third drives the page in headless Chrome: a big screen of 1440 x 900 and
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
  alone. The end asked for at the bar is asked about first, by a question of
  the page's own, the trailer playing on under it: Enter is *Keep playing*,
  and in full screen the question is in sight and on top. The browser's own
  boxes (confirm, alert, prompt) are counted in every page of every section
  and none is ever shown: such a box stops the page until it is answered,
  and in Safari's full screen it left the screen blank, the trailer still
  playing.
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
  Swedish title with the answer, and the language changed during a game. And
  the game's scripts call none of the browser's own boxes.
- `layouts`: ten players, a line of fourteen films and nine who may doubt on
  the big screen at 1920 x 1080, 1440 x 900, 1280 x 720, 1024 x 768 and
  820 x 1180, with nothing cut off and the picture in its shape; the end with
  ten; the game's own page on a phone, upright and on its side; and a phone's
  screens at five sizes, with fields of 16 px (iOS zooms into smaller ones).

- `music`: a game of music videos, with a stand-in for YouTube's player (an
  empty frame that says what a player says: the test asks nothing of
  YouTube). Settings: films or music, the other settings then speaking of
  songs with the songs to draw from, the waiting room linking YouTube's terms
  and Google's privacy policy, and YouTube's script not asked for before a
  video is shown. A game at the screen: the video in the one player, at
  YouTube's address without cookies; the player in sight before it is asked
  to play, with nothing lying on it, the page's buttons and the answer under
  it and inside the stage; paused, muted, stopped at the time set (the player
  then out of sight behind the page's words) and watched again; the rest
  played with the answer, which says who sings; a video YouTube will not play
  passed over at no cost; one refused its sound, said aloud or not, given a
  Play button; the video stopped when the game ends. The whole of a video,
  and the game in Swedish; the words of a game of songs, each standing for
  one of a game of films, none saying film or trailer. YouTube out of reach:
  the game gives up after a few songs and says so. With phones: a phone's
  words and its answer. The player's shape and least size at three window
  sizes.
- `look`: the page's dress. A game of films as a cinema: the sign's bulbs
  running; the curtain drawn over the picture before a trailer plays, with
  the page's words on it and its button in reach, parted off the picture
  while one plays, and drawn again over one held before its end; the house
  (pelmet, wings, apron) around the picture with no part on it; the sign
  saying right (its bulbs faster) and wrong (standing still); at the end
  paper thrown once, in the winners' colours and gold, in nobody's way and
  gone for the next game; none of the movement for someone who has asked for
  less; the house at six window sizes, left out of the small ones. A game of
  music videos as a stage, in colours of its own, where nothing of the page's
  may share any room with YouTube's player: every element laid out and in
  sight is measured against the player's box, and 25 places over it are
  asked what a pointer meets there (the curtain's halves let the pointer
  through, so asking the pointer alone would not find them), while the video
  plays, is paused, is watched again and plays on with the answer, at five
  window sizes; a box laid over the player unseen, to see that it would be
  found. And the look following the choice in Settings at once, on a phone
  too.
- `room`: a room at a relay, which the section starts itself. The big screen
  opens a room and shows its code to scan, its four letters and where to
  type them, with no second step and no camera, at four sizes, the widest
  code there is within its box; and a field for the code of a game to join,
  which is first on the page in a phone's narrow window. A phone is in by
  the code scanned, in one step, and another by the letters typed (a code
  that is none, and one no game has, each told in words; and *This is the
  big screen* for a device that is to be one after all). A phone's
  connection cut while it chooses a name, in the waiting room and on its
  turn comes back by itself, with what it typed and the place it pointed at,
  and the big screen never shows it gone: its place is held for eight
  seconds. The game's own connection cut and found again. A page closed:
  held, then out of contact, its turn played at the screen, and back as the
  same player with its films by the code, shown with its letters and no
  camera; a stranger turned away. *Let a player in* on a phone shows the
  room's code. The Wi-Fi chosen as the way in, with a phone in that way
  beside those that came by the code. A player taken out, who does not come
  back by itself. Help's words for a site with a relay. The relay out of
  reach: the phones say that they are looking for the game, over all they
  show; the big screen lets phones in over the Wi-Fi after five seconds and
  says so; and with the relay back, the room again. The big screen's page
  closed: the phones are told that the game is over. Then Swedish, a game
  of music videos, a browser with no WebRTC (the room is its only way in);
  the short address (`/premiar`, with no `.html`), by which a phone with a
  room's code after it is sent on to the page and is in; a site with no
  relay, where nothing of a room is shown; and a copy of the site told
  nothing about a relay, which has none and asks nothing of the site's.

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
  one plays by itself, and the picture keeps its shape, with the house around
  it, the curtain parted while the trailer plays and drawn when it is held,
  and paper at the end. The end is asked about by the page itself, its
  answers on the screen and the trailer playing on under it, and by no box
  of the browser's.
- `music`: a game of music videos on the big screen in Safari's engine, with
  the stand-in for YouTube's player: the player in its shape with nothing of
  the page's sharing any room with it (measured as in `look`), out of sight
  when the video is stopped at the time set, and the answer under it.
- `room`: a room at the tests' own relay, the big screen in Chrome. A phone
  in Safari's engine is in by the room's address, in one step, and another
  by the letters typed on the page opened plainly; *Let a player in* shows
  the room's code, whole on the screen; the game starts from the phone; its
  connection cut is found again without the big screen showing it out of
  contact; and with the relay out of reach the phone says that it is looking
  for the game, over what it shows.

It makes no sound: the clip's volume is set to nothing before anything plays.

Every section ends by asking each page whether it asked for a text that does
not exist. Check the ports first (`lsof -nP -iTCP:8873 -sTCP:LISTEN`, and
9373): other sessions use ports too. `PM_HTTP_PORT` and `PM_CDP_PORT` choose
others, `PM_SHOTS=<folder>` saves screenshots, and sections can be named:
`test-ui.py lobby local`.

Every page is told before its scripts run which relay the site has
(`window.__kvotRelay`; the page in Safari's engine by `KVOT_RELAY` in its
program's environment), and that is none in every section but `room`: no
test talks to a relay that is in use. The `room` sections start the tests'
own relay, `cyklar/tests/relay-local.mjs`, on port 8973 (`PM_RELAY_PORT` for
another); it needs Node. The relay itself is tested with the drawing game
(`cyklar/tests/test-relay.mjs`).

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
- **YouTube's player itself.** The `music` section plays a stand-in. Most
  music videos refuse a page at `127.0.0.1` (YouTube's error 150), so the
  real player cannot be tried from the test's server as it is: it was tried
  by hand, the page opened under a host name in a Chrome started with
  `--host-resolver-rules="MAP example.com 127.0.0.1"`, where videos started,
  paused, stopped at the time set and played on with the answer. Whether a
  given video plays depends on its owner and on where the players are;
  `scripts/build-music.py` cues every video of the list in YouTube's player
  once, from one place, and the page passes over one that will not play.
  Advertisements before a video, and what YouTube's player shows of its own
  (its title, its end screen), are YouTube's.
- **Whether a song and its video belong together, and its year.** They are
  put together by Wikidata, and a video is taken when its title on YouTube
  names the song and a performer; none has been looked through. A song's
  year is the earliest Wikidata has, which for a song made known by a later
  recording is not the year of the video.
- **Real phones on a real Wi-Fi**, a real webcam reading a phone's screen,
  Safari on an iPhone and Chrome on Android, **and the relay at Cloudflare
  with real phones through it**: as for the drawing game, whose connection
  this page uses ([its notes](../../cyklar/tests/README.md)).
- **A browser that refuses to play sound** before the page has been pressed
  (Safari, when a phone starts the game and no one has touched the big
  screen). The page then shows a Play button, tried here with a refusal made
  up: neither headless Chrome nor the WKWebView of `test-webkit.py`, its
  clip's volume at nothing, refuses.
- **How the look looks.** The tests measure where things are and what moves;
  that the cinema and the stage please the eye was judged from screenshots,
  in Chrome and in Safari's engine, not on a television across a room. That
  nothing lies on YouTube's player is measured against a stand-in of the
  same box.
- **How it plays with people.** The number of tickets, the time to doubt and
  how much of a trailer is shown were chosen without anyone playing.
