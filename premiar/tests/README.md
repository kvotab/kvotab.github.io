# Tests for premiar.html (Premiär)

Eight suites. The first four need no browser, three of them Node and the
fourth Python, and take a few seconds:

    node premiar/tests/test-game.js             # the rules, the films and the songs
    node premiar/tests/test-own.js              # how a list of the players' own is read
    node premiar/tests/test-words.js            # the texts, in both languages
    python3 premiar/tests/test-build-music.py   # the rules the list of songs is made by

`test-game.js` plays each rule out on a small match set up for it. The
settings (only the choices offered are taken). The waiting room: names tidied
and cut, the second of one name given a number, the same id the same player,
ten players at most with ten colours, no start while a phone's player has no
name or the films are too few. The start: one film and the tickets set for
each, an order with everyone in it once, a film with no year or with an id in
use left out, one seed one game, and the first film the one that has been
fetched, where there is one. Where
a film fits: before, between and after, and on either side of a film of its
own year. A turn: pointing, the year (kept, taken back, refused when it is no
year), another trailer for a ticket (the place and the year do not follow to
the new film, and the phones are told it is another film), half of the places
struck out for a ticket (once a film, and never a right one), a trailer passed
over at no cost (the ticket for half of its places comes back) and one put off
to the bottom of the deck, placing, right and wrong. The year named exactly wins a ticket whether the film stays or not,
and never a sixth. The time to place: when it is up, a place pointed at
counts, and without one the film is lost. A film that does not count: films,
tickets and figures as they were, and another for the same player. The doubts:
not by the player on turn, not at the place taken or one another doubter has,
one each, a ticket each whatever comes of it; the film to the first doubter
who is right, into their own line where it belongs there; the answer as soon
as everyone in contact has had their say or no place is left, and none where
no one has a ticket. The end: the round played out after the first full line,
a shared win, the longest line winning, the films running out, the game ended
by hand, played again, and back to the waiting room. Players lost and found,
and taken out on turn, off turn, while the answer waits for them, and as the
last of a round. One who comes while a game is under way: as many films as the
shortest line has, a turn in the same round, no say about the film that was on
show, and not in the game before they have a name. One whose phone has given
up, going on at the big screen with the same films, and with the phone again
when it is back. What a phone is told:
nothing of the film before the answer, the guess at the year to its player
only, who may doubt and where.

The other two ways to play. Everyone at once: each points in their own line,
the last to place brings the answer, one out of contact is not waited for,
every film is a round. Together: one line, one purse and the misses, the
others' places as advice, and the end with the last miss. The list of what was
shown. A list of the players' own: one film in three from it as long as it and
the others last, or a game of it alone. A match kept as data: taken up again
it is the same, in the middle of a film, while the others doubt and at the
answer; and what is no match, one of another form, or one with a film in a
line that is no longer known is not taken up. A game of songs: a phone is told
which kind of game it is, a line and the answer say who sings, and a video's
id never leaves the big screen.

About how long a game takes, which the page says before it begins: held
against whole games in each of the three ways, played by players who miss a
year by seven, mostly, for two to ten players and every length of line. How
long a turn takes is assumed.

Then 900 whole games by chance, 300 in each way to play, with every line
checked for its order, every film for being in one place only and every
ticket count for its bounds after every step, and the match the same when it
has been packed and unpacked.

The deck (`js/premiar-deck.js`): every row whole, no trailer and no film
twice, the addresses written right (also for a file name with a question
mark in it), what each setting leaves (the best known, from a year on,
without horror: enough films for ten players whatever is chosen), and a
game's draw: none twice, none of those shown lately while others are left,
old films more often than their share of the deck.

The songs (`js/premiar-music.js`): every row whole (a year, a title, a
performer, a video id of YouTube's eleven characters, a length), no video
twice, no year in a title's own right, what each setting leaves, and a game's
draw as for the films. Both files are made by programs (`scripts/`), the code
around the lists too: what is changed in the one place only is a failed
check.

`test-own.js` reads lines as they may be written in a list of one's own: the
addresses a video on YouTube is given in, a line's parts in any order, with
every mark between them and with none, the year among figures that are not
one, and what is said of a line that cannot be read.

`test-words.js` reads the texts, the page and its script: every text is there
in English and in Swedish with the same things to fill in; one for songs
stands for a text there is, and says neither film nor trailer; every text
asked for exists and is given what it has to be filled in with; and there is
none that nothing asks for.

`test-build-music.py` runs the rules of `scripts/build-music.py` on songs
made up for it, and fetches nothing: which video is taken for a song (its
title names the song and a performer, says no year, and is no live, lyric,
sound-only or other version); who a card names (those the video names, in
its order, three at most, and not everybody who has recorded the song); and
that a video of somebody born or formed after the song's year, a later
recording, is left out, with two years' grace for a group and none known
doing no harm. It cannot say that the list is right: a year is Wikidata's,
and a later recording by somebody who was already there is found by eye.

The fifth, `test-ui.py`, drives the page in headless Chrome: a big screen of
1440 x 900 and phones, each a tab of a phone's size in a browser context of its
own. No
trailer is fetched from anywhere: the films are sixty made up for the test,
each with `clip.mp4` (twenty seconds of ffmpeg's test pattern with a tone,
made with the command below) from the test's own server.

    python3 resources/tests/serve.py 8873
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" \
      --headless=new --remote-debugging-port=9373 --no-first-run \
      --user-data-dir=/tmp/pmtest --disable-gpu --mute-audio \
      --disable-background-timer-throttling --disable-renderer-backgrounding \
      --disable-backgrounding-occluded-windows about:blank

    python3 premiar/tests/test-ui.py                       # every section, one after another
    python3 premiar/tests/test-ui.py lobby local timed     # some of them

Start Chrome with `--mute-audio`: the clip has a tone. Each section has
browser contexts of its own, so sections can be run side by side, each in a
process of its own with the one browser: all of them, five at a time, took nine
minutes on a Mac that was busy with other work, where more than five at a time
would have been no gain. What should come is waited
for, up to four times as long as it may take on a quiet computer
(`PM_PATIENCE` for another number of times), and the test goes on as soon as
it has come; only what should not happen is given a moment in which it could.
Where a clock of the game's would run out before a slow computer has looked at
all there is to look at, the test holds it or gives it more time.

The sections:

- `lobby`: the code and where it leads, players added at the screen with the
  keyboard and taken out, what is shown and how it is played chosen on the
  card, the settings (each holds as soon as it is chosen, is kept for the
  next visit, and says how many films are left; a first year after the last
  moves it), the help, and the start. No field for the players at the screen
  has "name" or "namn" in its label, its hint or its id: Safari would offer the
  contacts of whoever owns the computer. And the words and the picture that a
  link to the page is shown with.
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
  a new phone let in during the game, and in it when it has a name; a player
  taken out; a new name; and the game changed to songs and back, the phones
  following.
- `trailers`: films whose trailer is not there are passed over at no cost and
  do not count as shown; a trailer that never starts is said to be slow, and
  another can be asked for; and when none plays the game says so and stops
  trying.
- `language`: every text there in both languages and none left the same,
  every text the page names exists, a phone takes the game's language, the
  Swedish title with the answer, and the language changed during a game. And
  the game's scripts call none of the browser's own boxes.
- `layouts`: in three parts at once, each of which can be named.
  `layouts_ten`: ten players in the waiting room and in the game, a line of
  fourteen films and nine who may doubt on the big screen at 1920 x 1080, 1440
  x 900, 1280 x 720, 1024 x 768 and 820 x 1180, with nothing cut off, no name
  of a common length cut short and the picture in its shape; the end with ten;
  and in the low windows a laptop's browser leaves (1366 x 650, 1280 x 600 and
  others) the button that starts the game and every player's stub in sight.
  `layouts_small`: the game's own page on a phone, upright and on its side,
  with a finger. `layouts_phone`: a phone's screens at five sizes, with fields
  of 16 px (iOS zooms into smaller ones).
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
  running; the curtain drawn over the picture before a trailer plays, with the
  page's words on it and its button in reach, parted off the picture while one
  plays, and drawn again over one held before its end; the house (pelmet,
  wings, apron) around the picture with no part on it; the sign saying right
  (its bulbs faster) and wrong (standing still); at the end paper thrown once,
  in the winners' colours and gold, in nobody's way and gone for the next
  game; none of the movement for someone who has asked for less; the house at
  six window sizes, left out of the small ones. A game of music videos as a
  stage, in colours of its own, where nothing of the page's may share any room
  with YouTube's player: every element laid out and in sight is measured
  against the player's box, and 25 places over it are asked what a pointer
  meets there (the curtain's halves let the pointer through, so asking the
  pointer alone would not find them), while the video plays, is paused, is
  watched again and plays on with the answer, at five window sizes; a box laid
  over the player unseen, to see that it would be found. A line of forty-five
  songs in low windows: the player keeps its shape and the size YouTube asks
  for, every year is whole on its label, and what finds no room can be
  scrolled to. And the look following the choice in Settings at once, on a
  phone too.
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
  show; one that has not been in yet can type another code instead, and is then
  no longer taken into the first game when that is found; the big screen lets
  phones in over the Wi-Fi after five seconds and
  says so; and with the relay back, the room again. The big screen's page
  closed: the phones are told that the game is over. Then Swedish, a game
  of music videos, a browser with no WebRTC (the room is its only way in);
  the short address (`/premiar`, with no `.html`), by which a phone with a
  room's code after it is sent on to the page and is in; a site with no
  relay, where nothing of a room is shown; and a copy of the site told
  nothing about a relay, which has none and asks nothing of the site's.
- `ways`: everyone at once, with two at the screen and two phones. The film is
  everyone's; those at the screen place it one after another, the phones when
  they like, each in their own line; who has placed is ticked and who has not
  is named; the answer with a card for each, or asked for, by the first phone
  in too; everyone right and no one right; the end with the film that fills a
  line. And together: one line, its misses and its tickets; the places the
  others would choose, by their names; half of the places struck out, on the
  phones too, and passed over by the arrow keys; a wrong one with nobody to
  doubt it; the end after three, a record or not, kept for the settings it was
  played with, and said in the waiting room.
- `crowd`: those two with ten players at the sizes of a big screen, low windows
  too, while a trailer is shown and at the answer: all that is under the
  picture, and every player's stub, on the screen with nothing sideways and a
  picture of a fair size. A team's line of forty-five films, with every year
  whole and every place wide enough to press.
- `kept`: a page loaded again in the middle of a game asks whether to go on,
  and says how the game stood; gone on with, it is the same game (the place
  pointed at and the year typed too), in its room, with its phones back by
  themselves; or it is started afresh with the same players. A second tab of
  the same browser does not offer a game that is open in the first, and does
  when the first is closed. A game more than twelve hours old, one of another
  make and one that is no game are not offered. Where a game cannot be kept,
  the browser asks before the page is left. It has a relay of its own, as
  `room` has.
- `timed`: the time to place a film stands still while the trailer plays, under
  Help and while it is watched again, is on the phone as well, and marks its
  last five seconds; when it is up a place pointed at counts, and without one
  the film is lost.
- `struck`: a film that does not count, asked about first by its name; films
  and tickets as they were and another film for the same player; it is not
  shown again, in this game or the next; the list of those taken out in
  Settings, copied, and each put back.
- `own`: a list of one's own, written over Settings and read as it is typed,
  with the lines that cannot be read and why; alone or among the others, with
  what is said when it is too short; a film of it in YouTube's player (the
  stand-in) in a game that is one of films still, its last seconds kept for the
  answer; and the list there on the next visit.
- `sound`: how loud the trailers are, by the slider and the arrow keys, kept for
  the next visit, and left alone until someone chooses; the keys for the
  sound, full screen and the help, which are a field's own while one is
  written in and go past no open dialog; the same for YouTube's player; no
  slider where only the device's own buttons set how loud it is; and a screen
  that is asked to stay on during a game, and let go of after it.
- `late`: players who come while a game is under way, at the screen and by a
  phone, up to ten and an eleventh turned away, in all three ways to play.
- `ending`: the winner first, each with what they did; the lines, and what was
  shown with the page of each trailer; the game as a text to copy; and a game
  of forty films in windows from a television's to a phone's, with nothing out
  of reach.
- `pocket`: what a phone can do besides its turn. The rules read in the middle
  of a game; half of the places, or another trailer, for a ticket; the trailer
  once more when it has stopped, for the one whose turn it is; a trailer that
  is slow; the faces, one at a time however fast they are pressed, by the
  player's name on the big screen; and at the end its own line, with what its
  player did. What a phone may not ask for is not done when it is asked for all
  the same, by a message made by hand.
- `ahead`: the next trailer fetched while one plays, out of sight and unheard,
  and begun with at once; one that is not there passed over before its film is
  drawn; those that do not answer, whose films go to the bottom of the deck, until
  it is plainly the connection that is slow; a trailer that stops on its way and
  plays on; no internet, without which the trailer that has been fetched still
  plays, and by which no film is lost, the same one playing when it is back; a
  browser that plays no MP4 told so; and one with room for one video at a time
  (made up: the one on show stops, or fails, when the other is given something to
  fetch), which gets them one by one when that has happened twice. A trailer that
  the browser stops the moment it has begun plays on, and that is no reason not to
  fetch the next; a pause that somebody asked for is not undone. The very first
  press on the page being "Start the game", as where everybody came in by phone,
  the next trailer is fetched as after any other press; and being another one,
  the trailer that waits for the game to start is not heard before it does.
- `pause`: the game held from the bar, by the P key and from the first phone:
  the picture, the clocks and what the phones send stand still, and go on where
  they were. The first phone's menu, which does what the big screen's own
  buttons do: how loud it is, the trailer again, a film passed over (asked about
  first), the end, the waiting room, and there what is played and how; and no
  other phone can, not by a message made by hand either. A film passed over in a
  pause, one that was on its way when it came (nothing of either is seen or heard
  before the game goes on), and contact lost for good in one.
- `people`: who is in, during a game: a player taken out after a question; one
  whose phone is gone going on at the screen, and having the phone back when it
  comes; one player in two tabs; leaving, which hands the remote control to the
  next phone; a new name thought better of; somebody who goes again without
  having given one; and two players of one name, whose number is the game's, and
  not kept by the phone.
- `contact`: the relay gone in the middle of a game, which the sign says, with the
  clock standing still and every place held until it is back; the phone of the
  player on turn gone, for which the clock waits, as the other phones are told,
  and another's, for which it does not; the phone that buzzes when its turn comes,
  once; and a place that more than two point at, with their initials.
- `slips`: two quick presses at one place, with the mouse and with a finger: on
  a player's × in the waiting room, which takes one of them out and not the next
  too; on *Another trailer*, which costs one ticket; on what places a film, shows
  the answer and goes on; and on what opens a question or Help, which stays open
  and is not answered, though the answer comes up right under the finger. A press
  and a key on their way to *Show the answer* as the time runs out; one on *No, it
  fits* as it comes up; and Enter held down. (In all other sections every press
  counts, however soon it comes: `PM.test.slipMs`.)
- `unpressed`: a big screen that nobody has pressed since it was opened, on
  which the browser plays no sound: said there and on the first phone before the
  game starts, until somebody presses.
- `alone`: a game alone by one press, loaded again in the middle of it, and the
  waiting room afterwards as it was; somebody coming in after all; about how long
  a game will take; who has won how often this evening, which a game broken off
  does not change and the next evening begins anew; and the three pictures of how
  it is played, which are there where there is room for them.
- `keeping`: what is kept on the device, and cleared: the films shown lately let
  in again, and everything after a question, but not how loud it is. Help's
  contents, by which each part of it is reached.
- `faults`: each of the page's files missing in turn, which the page says, but
  for the two that it can do without; a browser too old for it; and a fault in
  the page's scripts, told of once and in words, on a phone too, with nothing
  lost by loading the page again.
- `older`: the page's style sheets as a browser of 2020 or 2021 reads them, with
  what is newer than it taken out: the waiting room, a game of films and one of
  songs, the end, and a phone.

Where something is copied, and where the screen is asked to stay on, a
stand-in takes it: the computer's own clipboard and screen are left alone.

`test-random.py` goes no way that somebody has thought of. It plays whole
evenings by the numbers of a seed, a minute or so each, with the same server
and Chrome:

    python3 premiar/tests/test-random.py 1 2 3     # these three

One to four phones and players at the screen, in a room at the tests' own
relay, three evenings of films to one of songs. Everyone presses and types as
it falls out: three times in four what the screen asks for, the fourth anything
at all. Meanwhile phones are loaded again, or closed and opened, connections
go, and so do the relay, the internet and the big screen's own page. After
every press the page is looked over, for errors, for words that are missing or
not filled in, for anything asked for outside the computer, and for a dozen
things that have to hold whatever anyone does; now and then what each phone
shows is held against the game. At the end nothing more happens: all of them
have to be in again by what their screens offer, and the game has to come to
its end by what the screens ask for. (It was tried with twelve faults put in on
purpose. Four evenings with each found six of them; the other six are found by
the sections above and by `test-words.js`, which look where chance seldom goes.)

`test-firefox.py` asks the same of Firefox as `test-ui.py` and `test-random.py`
ask of Chrome, all the pages of a game in one Firefox, by its own protocol. It
needs the same server, no Chrome, and a Firefox, which it starts without a
window and with a home folder and a profile of its own:

    FIREFOX=<the program> python3 premiar/tests/test-firefox.py            # two evenings and most sections
    FIREFOX=<the program> python3 premiar/tests/test-firefox.py 3 pause    # an evening, a section

It leaves out four sections, and the top of the file says why.

On a Mac, `test-webkit.py` puts the page in Safari's engine (a WKWebView:
the program of the drawing game's tests, `cyklar/tests/webkit-phone.swift`,
built with `swiftc`), with the same server and Chrome:

    python3 premiar/tests/test-webkit.py      # sections as above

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
- `party`: a game for everyone at once with a time to place, in a room at the
  tests' own relay, the big screen and a small phone (375 x 553) both in
  Safari's engine. How it is played chosen on the card, and the menus in
  Settings as high as the buttons beside them; the trailer, the slider and the
  clock; the rules opened on the phone, and its turn, with the clock, on so
  small a screen; the answer with a card for each; a face; the page loaded
  again and the game gone on with, in its room with its phone; and the end on
  both.
- `alone`: a game alone, begun by one press, the next trailer fetched while one
  plays and begun with at once, and the game held and gone on with. A phone
  that comes in is its remote control: the game held from there, a film passed
  over, the game ended; and its way back when contact is lost for good. Then
  what is kept is cleared.

It makes no sound: the clip's volume is set to nothing before anything plays
(in `party` and `alone` the slider was left at nothing on an earlier visit).

Every section ends by asking each page whether it asked for a text that does
not exist. Check the ports first (`lsof -nP -iTCP:8873 -sTCP:LISTEN`, and
9373): other sessions use ports too. `PM_HTTP_PORT` and `PM_CDP_PORT` choose
others, `PM_SHOTS=<folder>` saves screenshots, and sections can be named:
`test-ui.py lobby local`.

Every page is told before its scripts run which relay the site has
(`window.__kvotRelay`; the page in Safari's engine by `KVOT_RELAY` in its
program's environment), and that is none unless a section needs a room: no test
talks to a relay that is in use. Those with a room (`room`, `kept`, `pause`,
`people`, `contact`, `unpressed`, `alone`, `faults`, `older`, `party` and the evenings by
chance) start the tests' own relay, `cyklar/tests/relay-local.mjs`, on a port
that is free (`PM_RELAY_PORT` for a certain one); it needs Node. The relay itself is tested
with the drawing game (`cyklar/tests/test-relay.mjs`).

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
- **The oldest browsers that it says it is for.** `older` takes the newer words
  out of the style sheets, and the big screen has been run in Chromium 85, 87 and
  94 besides, by hand. No older Safari or Firefox than this year's has been tried:
  15.4 and 98 are the versions from which each is known to have what the page
  uses.
- **A television.** That one with a browser of its own shows the page, has room
  for one video at a time, or goes to sleep, is made up here.
- **Real phones on a real Wi-Fi**, a real webcam reading a phone's screen,
  Safari on an iPhone and Chrome on Android, **and the relay at Cloudflare
  with real phones through it**: as for the drawing game, whose connection
  this page uses ([its notes](../../cyklar/tests/README.md)).
- **A browser that refuses to play sound** before the page has been pressed
  (Safari, when a phone starts the game and no one has touched the big
  screen). The page then shows a Play button, tried here with a refusal made
  up: neither headless Chrome nor the WKWebView of `test-webkit.py`, its
  clip's volume at nothing, refuses.
- **How loud it is on a real device.** That Safari on an iPhone or an iPad lets
  no page set it, so that the slider is left out there, was made up here with a
  video whose loudness cannot be set.
- **A screen that would really go off**, the real clipboard, and a real browser
  closed in the middle of a game and opened the next morning: each is stood in
  for or made up.
- **A screen reader.** What is said to one is there and in its place; none has
  been listened to.
- **How the look looks.** The tests measure where things are and what moves;
  that the cinema and the stage please the eye was judged from screenshots,
  in Chrome and in Safari's engine, not on a television across a room. That
  nothing lies on YouTube's player is measured against a stand-in of the
  same box.
- **How it plays with people.** The number of tickets, the times to place and
  to doubt, how much of a trailer is shown, the misses a team has, and what
  half of the places costs were chosen without anyone playing. So was how long
  a turn takes, from which the page says about how long a game will be.
