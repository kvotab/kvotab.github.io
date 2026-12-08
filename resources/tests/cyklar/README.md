# Tests for cyklar.html (Ute och cyklar)

Four suites. The first two run in Node and need nothing else:

    node resources/tests/cyklar/test-game.js     # the rules and the words, under a second
    node resources/tests/cyklar/test-net.js      # the codes and the handshakes, about 4 s

`test-game.js` plays each rule out on a small match set up for it. The waiting
room: names (a number added to one someone has), colours, a drawn face kept
within bounds, ten players at most, three to start. The cards: one cyclist,
every seat the cyclist sometimes over 400 matches, and the cyclist never
drawing first. The drawing: one turn at a time, the drawing waiting for every
card to be seen (but not for a player who is away), the ink (a dot for a stroke
begun, then its length, cut where the ink runs out, and all of it back on
undo), the clock of each turn, the first one's too, a turn skipped for a
player who is away and ended at once for one who leaves while drawing. The
votes: secret, never for oneself, a second ballot between those tied at the
top, and no one caught on a second tie. The guess: the cyclist always guesses,
caught or not; another word for the same thing is right at once, any other
guess is judged by the artists, and counts only with more yes than no. The
points for every outcome, the standings with shared places, the words running
out, and a match played again. What each phone may know: no one but the
artists sees the word before the guess, no one sees who the cyclist is, and
who has voted is seen but not for whom. Then 300 random matches with random
players doing random things, the rules checked after every step. The words: 13
categories in Swedish and English, each with at least 25 words, none twice in
a category, the picker never giving a word twice in a match (nor, while
others are left, one from the last games), and a group's own words.

Twenty of the rules were broken on purpose, one at a time (`CY_GAME=<a copy of
cyklar-game.js>` runs the checks on the copy), and a check failed each time:
each of the four kinds of points changed or dropped, no second ballot, the
cyclist allowed to draw first, a free dot, undo keeping its ink, a vote for
oneself, a tie in the judging counting, the word shown while guessing, the
cyclist given the word, a turn of a player away not skipped, a player who
leaves while drawing holding the turn up, points off the board kept, an
eleventh player, the random numbers left unmixed (the same cyclist every match
for small seeds, as it once was), the first clock taken from nothing, a colour
taken from its player, and the votes shown before they are counted.

`test-net.js`: the QR codes (cyklar-qr.js) are drawn as pixels and read back
by jsQR (`vendors/js/jsQR-1.4.0.js`) at every version from 1 to 40 at every
level, each the smallest that holds its text, and with every mask. jsQR reads
all of them but version 23 at level L, a size the game never makes (the big
screen's code is version 10 or less, the phone's smaller still). The
handshakes (cyklar-net.js): descriptions as Chrome, Firefox and Safari write
them are packed into the short text a code carries, unpacked, and written out
again as a description that reads back the same; addresses of every kind
(IPv4, IPv6, the made-up `.local` names) survive it; a description with no
fingerprint, an unknown one or one cut short is refused, and so is a broken
text; and a link keeps what comes before anyone listens.

The third suite drives the page in headless Chrome: a big screen of 1440 x 900
and three or four phones (eleven in one section), each a tab of a phone's size
in a browser context of its own (storage of its own, as another device has). The phones join as
players do: each opens the address in the big screen's code, and the big
screen's camera is shown the phone's code. The camera is a canvas standing in
for a webcam (getUserMedia is replaced before the page loads), and the big
screen reads it with BarcodeDetector, or with jsQR where there is none. From
then on they talk over real WebRTC data channels, as on a Wi-Fi.

    python3 resources/tests/serve.py 8872
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" \
      --headless=new --remote-debugging-port=9372 --no-first-run \
      --user-data-dir=/tmp/cytest --disable-gpu --mute-audio \
      --disable-background-timer-throttling --disable-renderer-backgrounding \
      --disable-backgrounding-occluded-windows about:blank

    python3 resources/tests/cyklar/test-ui.py      # about two minutes

Chrome must not slow down the tabs in the background: the big screen's clock
has to run while a phone's tab is in front. Its sections:

- `lobby`: the code on the screen reads back as the site's address (a phone
  cannot reach a test server's 127.0.0.1), every code the encoder makes reads
  in Chrome's own reader too, the camera off until asked for, names, colours
  and a drawn face, the settings, a player removed, and the camera turned off
  once the game starts.
- `match`: three rounds played to the end. Cards held to be seen, turns drawn
  with the mouse and with a finger, undo, ink running out, a turn timed out,
  votes with a tie and a second ballot, a guess that is right, one judged and
  none at all, the points on the big screen and on every phone, the gallery
  and its PNG, playing again and ending the game.
- `rejoin`: a phone lost and let back in during a round with the picture so
  far (300 strokes, sent in parts), and a phone that comes after the start
  told to wait for the next game.
- `language`: Swedish and English, kept over a reload, and the phones following
  the big screen's.
- `cameras`: a camera refused and then allowed, a camera allowed before going
  on by itself, a browser with no BarcodeDetector reading the phones with
  jsQR, and a code that is no answer, or an address, passed over.
- `layouts`: every screen of a phone at the sizes Safari leaves a page, upright
  and on its side, with nothing cut off or scrolling sideways, the code at
  least 200 px across and fields of 16 px or more (iOS zooms into smaller
  ones); the big screen at 1920 x 1080, 1280 x 720, 1024 x 768 and 800 x 1000,
  the picture square and whole; and the host moving every step on from the
  big screen.
- `ten`: ten phones in, and an eleventh turned away and told why. From seven
  players the waiting room lists them in two columns, so that all ten and the
  Start button are on the screen; the scores, who has voted, the count (only
  those who had votes) with the nine judges, and the final standings are all
  on the big screen at 1920 x 1080, 1280 x 720 and 1024 x 768 with no
  scrolling; and the phones' lists of ten, and nine to vote for, at every
  size.

Check the ports first (`lsof -nP -iTCP:8872 -sTCP:LISTEN`, and 9372): other
sessions use ports too. `CY_HTTP_PORT` and `CY_CDP_PORT` choose others, and
`CY_SHOTS=<folder>` saves screenshots. Name sections to run only those:
`test-ui.py lobby match` (the others are `rejoin language cameras layouts
ten`).

The fourth, on a Mac only, has a phone in Safari's engine (WebKit) play a
whole match against a big screen in Chrome, over a WebRTC channel between the
two browsers:

    python3 resources/tests/cyklar/test-webkit.py      # about 20 s

It uses the same server and Chrome as `test-ui.py`, and Xcode's command line
tools: `webkit-phone.swift` is built with `swiftc` into the temporary folder
the first time (and again when it changes). That program is a WKWebView in a
window off every screen, with an iPhone's user agent at 390 x 664, the
suppression of hidden pages turned off; it opens the phone's address and runs
`autoplay.js`, a phone that plays by itself with pointer events as a finger
would and says what it does on stdout. The test feeds the code it shows to
the big screen's camera, starts the match from a Chrome phone, and runs the
same `autoplay.js` in the two Chrome phones. Checked: Safari's engine has
WebRTC, it joins, the match ends, it held its card, drew, voted and saw each
result, its lines reached the big screen whole, and no page raised an error.
`CY_SHOTS=<folder>` keeps its last screen as `webkit-phone.png`.

After a change to `site.js`, run `resources/tests/site/test-chrome-nav-menu.py`
too; `FW_PAGES=cyklar resources/tests/site/test-chrome-full-window.py` tries
the full window.

## What the tests cannot say

- **Real phones on a real Wi-Fi.** Every browser here runs on one computer and
  reaches the others through its own network. Between devices, a phone and the
  big screen find each other by the addresses in the handshake, which Chrome
  and Safari give as made-up names ending in `.local`; the other device looks
  them up on the network by multicast. A network that keeps its devices apart
  (many guest and hotel networks, some offices) or drops multicast stops a
  phone from joining, and with no server there is nothing to go round it. A
  phone on mobile data cannot join.
- **Safari on an iPhone, and Chrome on Android.** Safari's engine has played a
  match on a Mac with an iPhone's size and user agent; iOS's own networking,
  a phone locked or another app opened mid-game, and real touches are not
  tried. The page keeps a phone's screen awake where the browser allows it and
  buzzes an Android phone when its turn comes; neither has been seen to work.
- **A phone's camera app**, which reads the big screen's code and opens the
  address, and **a real webcam reading a phone's screen** (glare, brightness,
  distance and focus). The tests show codes to the page as clean pictures. The
  phone's code is made at the lowest error correction to keep its squares big.
- **Firefox.** The handshakes read Firefox's descriptions, but no Firefox has
  played a match.
- **A big screen without a camera.** A phone cannot join one: its half of the
  handshake is too long to type. A laptop with a webcam, its picture on the
  TV, is the way.
- **How it plays with people.** The amounts of ink, the clock's choices and
  the words were chosen without anyone playing them; whether they suit
  children, adults or both is not known yet.
- **Full screen and keeping the screen awake** need a real browser's
  permission; the buttons and calls are there, untried.
