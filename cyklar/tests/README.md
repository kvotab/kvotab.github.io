# Tests for cyklar.html (Ute och cyklar)

Nine suites. The first five run in Node and need nothing else:

    node cyklar/tests/test-game.js     # the rules and the words, a second or two
    node cyklar/tests/test-practice.js # practice, and its made-up players
    node cyklar/tests/test-look.js     # the picture drawn again, and the sounds
    node cyklar/tests/test-net.js      # the codes and the handshakes, about 5 s
    node cyklar/tests/test-relay.mjs   # the relay and its two ends, about 10 s

`test-game.js` plays each rule out on a small match set up for it. The waiting
room: names (a number added to one someone has), colours, a drawn face kept
within bounds, ten players at most, three to start. The cards: one cyclist,
every seat the cyclist sometimes over 400 matches. The order of drawing: every
player in it once, anyone drawing first as often as another, and the cyclist
first, second, third or last as often (a cyclist who never started would give
away that whoever does knows the word). The drawing: one turn at a time, the
drawing waiting for every card to be seen (but not for a player who is away),
the ink (a dot for a stroke begun, then its length, cut where the ink runs
out, and all of it back on undo), the clock of each turn, the first one's too,
a turn skipped for a player who is away and ended at once for one who leaves
while drawing. The votes: secret, never for oneself, a second ballot between
those tied at the top, and no one caught on a second tie. The guess: the
cyclist always guesses, caught or not; another word for the same thing is
right at once, any other guess is judged by the artists, and counts only with
more yes than no. The points for every outcome, the standings with shared
places, the words running out, and a match played again. What each phone may
know: no one but the artists sees the word before the guess, no one sees who
the cyclist is, and who has voted is seen but not for whom. Then 300 random
matches with random players doing random things, the rules checked after every
step. The words: 17 categories in Swedish and English, each with at least 25
words, at least ten of them easy (the hard ones have a mark that is in no
word), none twice in a category, the picker never giving a word twice in a
match (nor, while others are left, one from the last games) and no hard one
where only easy words are asked for, and a group's own words, with how many
were cut and how many there was no room for.

One line a turn (the setting *Ink a turn: One line*): a line longer than six
times lots of ink kept whole, no second line in a turn and nothing taken back,
the turn ended by the finger lifting and called so, the next turn's clock from
then; a tap, and a touch that goes less far than a tap may, taken back with
the turn going on; a line cut short (its phone lost contact) taken back by the
page and by nobody else, once, the turn still the player's for one line; the
clock running out under the finger, a player who leaves while drawing, the
host moving on, and a pass; a line stopped at 60 boards; and with ink, a
finger lifted ending no turn. Then 150 random matches with one line a turn:
never two lines in a turn, never a line by one whose turn it was not, and
never a line drawn with the turn not over.

Then the words that the players write themselves (the setting *The words: the
players' own*). In the waiting room: a word handed in with its category, cut
to 24 characters, five waiting for each player at most, not the same word
twice from one player however it is written, not one that has been played,
taken back by its writer only, and gone with a player who leaves; a start
refused, with who is missing, until every player has handed one in. In a
match: each round draws the cyclist among everyone, then the word of one of
the others with words waiting, picked at random (one with five words as often
as one with one). So whoever wrote it is never the cyclist, each of the others
is as often as another, and a player with no words left is the cyclist as
often as anyone (with the writer drawn first, and the cyclist among the rest,
they would be the cyclist in a third of the rounds of four, not a quarter);
the cyclist and the writer each draw first as often as anyone. A round is
played only while three players have words waiting, since with two left either
would know that the other wrote the word: three players with a word each get
one round, and the number of rounds the words are enough for, at the least and
at the most, is met at both ends over 400 matches. A word that two players
wrote is played once, the words of a player who is away wait for them, and
those not played wait for the next match. What each phone may know: its own
words, and in the waiting room how many the others have; never who wrote a
round's word before its result, nor, by a word of its own that goes from its
list as the round is dealt, that another player wrote the same.

Then what goes on around a round. A player who comes in during a game: looks
on, is in no order, vote or judging and gets no points, is dealt a card in the
next round if they have said who they are, and is gone with their seat if they
leave before that; the phones are told who is late, and nothing of the word. A
round dealt again, until its votes are counted: another word, the cyclist drawn
anew (over 1200 rounds each player as often as another, the one it was among
them), among those who are in then, and the round as it was where no new one
can be dealt. Who draws next: the one after in the order who is not away, and
no one after the last turn. What stood out, for the end: whom each award goes
to over matches made for it, none for what most of the players did, none
shared by more than three, and none for someone who only looked on. And a match
written down as plain data and read back: the same to everyone in every phase,
with the clock's time left and not its time of day, a line that was being drawn
ended (and with one line a turn taken back), and nothing read that is no match:
twenty-eight ways to spoil one, and any one value changed for another. The
random matches have all of this in them too: late players, rounds dealt again,
and the match written down and read back in the middle.

Then the time to vote, to guess and to judge, a setting of its own: each has
all of it from its own beginning, a second ballot too, and no vote starts it
afresh; when it is up the votes that are in are counted (with none, no one is
out), a guess that has not come is none, and those who have answered judge. A
player who leaves for good, against one who has lost contact: both are away,
only the second is looked for; the next round is dealt without either, and one
who comes back has the points they left with. The matches won: by whoever has
the most points, by each of those who share them, kept over the waiting room,
over leaving it and over being written down. About how long a match takes, by
its settings and its players: longer for more of anything, never shorter. And
a match written down before there was any of this is read all the same, but not
with nonsense for it. The random matches have players leaving for good and
times running out in them.

Then what a search of the whole game found wrong in January 2027. The ink:
1,500 turns drawn with the phones' own pad (cyklar-board.js) until it says that
there is no ink left, with lines taken back and phones back in the middle of a
turn, and every time the rules say so at the same moment. Words in other
alphabets: a guess is right in other case and without its accents or points,
another word is not, and each of the host's own words is played, once. A match
that ends before its last round, for want of players or of words: that is said,
with the reason, before the button is pressed, and at the end. A phone back
after a while with no contact: the name, the colour and the face that it has now
are heard, unless its player is still choosing them. And a drawn face is kept
whole.

Forty-three of the rules were broken on purpose, one at a time (`CY_GAME=<a
copy of cyklar-game.js>` runs the checks on the copy), and a check failed each
time. Twenty-one of the game's: each of the four kinds of points changed or
dropped, no second ballot, the cyclist kept from drawing first, the order of
drawing not shuffled, a free dot, undo keeping its ink, a vote for oneself, a
tie in the judging counting, the word shown while guessing, the cyclist given
the word, a turn of a player away not skipped, a player who leaves while
drawing holding the turn up, points off the board kept, an eleventh player,
the random numbers left unmixed (the same cyclist every match for small seeds,
as it once was), the first clock taken from nothing, a colour taken from its
player, and the votes shown before they are counted. And twenty-two of those
for the players' own words: the writer allowed to be the cyclist, the cyclist
drawn after the word among those who did not write it, two writers enough for
a round, the writer told from the start, a leaver's words left in the waiting
room, a sixth word taken, the same word twice from one player, a played word
taken again, every player's words in a phone's view, a word two wrote played
twice, a start with a player who has no word, a word handed in during a game
and one taken back, another round promised with too few writers, the words of
players gone kept for the next match, another player's word taken back, the
host's own list of words in the phones' views, the rounds the words are enough
for counted too high at the least and at the most, a word longer than allowed,
the word picked left among those waiting, and a match going on past the rounds
set. And thirteen of those of one line a turn, later: a second line let in, the
finger lifted ending no turn, a tap counted as a line, a tap twice as long,
undo working, a line cut left in the picture, a finished line cut, anybody
cutting it, a line cut leaving the game thinking that it is drawn, a line with
no end, no clock for the turn after a line, a finger lifted ending a turn with
ink, and a tap taken back keeping its ink used. And twenty-one of those for
the time to vote, leaving, the matches won and the length: a time that one of
the three steps is without, that the turns take too, that a second ballot has
not anew, or that goes on from the step before; a match from before refused;
who has left for good forgotten when it is read back; and others like them.

`test-practice.js`: what `cyklar-practice.js` holds, against the rules. Its
starts, 400 of them: the third made-up player is the cyclist in the first
round and the player in the second, whatever the order of the turns. The
players: their faces are faces that the rules keep, their lines lie on the
paper and take no more ink than a turn has. The words: other names for each,
in both languages; the made-up cyclist's guess is close and not the word, so
that it is judged, by two who do not agree, which leaves it to the player;
and a guess of the player's own counts to them when it is some kind of the
right thing. Then four practices played to their end over the links that the
page uses, by players who vote right and wrong, say yes and no, and guess the
word, something near it and nothing: the rules take all that the made-up
players do, and the points are those of the rules. Eleven faults were put in
copies (`CY_PRACTICE` names one), and it catches them all.

`test-look.js`: the picture looked at again (cyklar-board.js) on a canvas, a
clock and frames that are stand-ins and note what is asked of them. One
player's lines at full strength and the others faint; the picture drawn once
more line by line in its order, no faster than 2.5 seconds for all of it and no
slower than 13, each line growing from its beginning, with a moment's lift
between two; whose line it is told once for each line; and all of it put back
at the end, at a press, and when one player is chosen meanwhile. The sounds
(cyklar-sound.js): each of notes that can be heard, not too loud together,
nothing opened before the first press or while the sound is off, nothing
played or saved up while the browser holds the sound back, and each note begun
in its turn and ended. A drawn face with more points than the game takes gets
fewer: none of its lines is left out, each goes the same way from its one end to
its other, and the longest there can be is a small message. And the page's
styles do without `inset`, which the browser of a television of 2021 does not
know, and without which nothing of the page would have a height there
(`CY_CSS` names another file than the page's).

What goes on around a round, the picture looked at again and the sounds had
faults put into copies too, one at a time (`CY_BOARD` and `CY_SOUND` name a copy
of theirs): 52 in the rules, 16 in the picture and 10 in the sounds. The two
suites catch 77 of the 78. The last, no limit to the players of a match that is
read back, changes nothing: there are ten colours, and no two players may have
the same.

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
text; and a link keeps what comes before anyone listens. A handshake carried
as text is found in what is pasted: the text itself, with spaces and line
breaks in it, or at the end of a link, and in nothing else. The offers of a
game, with a stand-in for the browser's connections: the one shown, made once
however often it is asked for at once; one more for each phone that lets
others in, marked as such and never the one shown; which are kept (of those
shown the newest, of those for the phones all, until they grow old) and which
closed; an answer taken once, the first of two to the same offer, and whoever
shows the offer told that it is spent; a phone's first message kept for the
game when it comes before the browser has taken the answer (the browser
connects on threads of its own, and the channel can open first); and the
answers refused (unreadable, an offer, another game's, one the browser will
not take). And the two ends of a link within one page, by which a phone that
runs a game plays in it: what is sent arrives as a copy, after the call that
sends it, and in the order sent, each in a task of its own, even when the
first one's timer is held back longer than the next one's (as a browser holds
back a timer set deep in nested timers); and one end closed closes both. A
browser without WebRTC is known by it. And a connection to the relay that gets
no answer, with a stand-in for the browser's WebSocket: given up after a while
and another asked for, each with longer than the one before, by a phone and by a
game, until the phone has tried for as long as it does; what comes of the first
one after that is nobody's; and when the page is looked at again, one just asked
for is left to come about and one that has been on its way a while is not.

`test-relay.mjs`: the relay ([../relay/](../relay/README.md)), in three
parts. The first speaks to a relay as a page would, one WebSocket at a time,
and checks what the relay says and whom it closes: a room opened under a
code, phones in and out, messages passed each way and to no one else, a code
that is taken, a game or a phone that connects again (the older connection
closed and told why), a phone removed for good and one only dropped, a room
with its sixteen phones turned full, closed by its game, and run out ten
minutes after its game went. The second is the same rules without a network:
which pages may use the relay, and which addresses are rooms. The third
connects the game's and a phone's ends in `cyklar-net.js` (RelayHost and
RelayGuest) through the relay: links made, lost and made anew on either
side, a phone that says it is there and keeps its link, one that falls
silent and is dropped, and when a phone gives up. The relay is the tests'
own, `relay-local.mjs`, started on a free port: the rooms' rules are the
relay's own (`../relay/room.mjs`), and what Cloudflare gives them (the
connections, a room's memory, a clock to be woken by) is given by Node
alone, the WebSockets read by hand, with a clock the test can turn. With
`RELAY_URL=ws://127.0.0.1:8787` the first and third parts speak to the
Cloudflare Worker itself, run by `wrangler dev` (the relay's README says
how), all but the room that runs out, which needs the clock turned; and with
`RELAY_URL=wss://kvot-game-relay.kvotab.workers.dev
RELAY_ORIGIN=https://kvotab.se` to the Worker deployed at Cloudflare, where
the checks of what is taken for dead or gone, which ping in tens of
milliseconds, are given five times as long. The second part also checks
which relay a page has: the site's own for a page of the site, none for a
page served from anywhere else, the one a page names itself, and that the
pages the Worker takes are the pages that are given it.

The sixth suite drives the page in headless Chrome: a big screen of 1440 x 900
and three or four phones (eleven in one section), each a tab of a phone's size
in a browser context of its own (storage of its own, as another device has).
The phones join as players do: each opens the address in the big screen's code,
and the big screen's camera is shown the phone's code. The camera is a canvas
standing in for a webcam (getUserMedia is replaced before the page loads), and
the big screen reads it with BarcodeDetector, or with jsQR where there is none.
From then on they talk over real WebRTC data channels, as on a Wi-Fi. Some
sections go other ways: in `nocamera` the phones get in by a link or through
the phone of a player who is in, in `pocket` a phone runs the game and there is
no big screen, in `words` the players write the words, and in `room`, `line`
and most of the later ones the phones come in by a room's code, through a
relay.

Every page is told before its scripts run which relay the site has
(`window.__kvotRelay`): none, or the tests' own. No test talks to a relay that
is in use.

    python3 resources/tests/serve.py 8872
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" \
      --headless=new --remote-debugging-port=9372 --no-first-run \
      --user-data-dir=/tmp/cytest --disable-gpu --mute-audio \
      --disable-background-timer-throttling --disable-renderer-backgrounding \
      --disable-backgrounding-occluded-windows about:blank

    python3 cyklar/tests/test-ui.py      # about twenty minutes, one section after the other; longer on a busy computer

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
  and its PNG, playing again and ending the game. *End the game* asks
  first, by a question of the page's own with the answer that changes
  nothing under the keyboard: *Keep playing* keeps the game, and in full
  screen the question is in sight and on top. The browser's own boxes
  (confirm, alert, prompt) are counted in every page of every section, and
  none is ever shown: such a box stops the page until it is answered, and in
  Safari's full screen it left the screen blank.
- `rejoin`: a phone lost and let back in during a round with the picture so
  far (300 strokes, sent in parts).
- `language`: Swedish and English, kept over a reload, and the phones following
  the big screen's. The texts themselves: every one is there in both
  languages with the same blanks to fill in, every text the page and its
  script ask for by name exists, none is left that nothing asks for, Help has
  the same sections in both, and what a copy button says for a moment takes no
  more room than its own words. And the game's scripts call none of the
  browser's own boxes.
- `cameras`: a camera refused and then allowed, a camera allowed before going
  on by itself, a browser with no BarcodeDetector reading the phones with
  jsQR, and a code that is no answer, or an address, passed over. And a
  phone whose hello comes before the big screen has taken its answer (the
  big screen's setRemoteDescription held until the phone has sent it) gets
  in.
- `nocamera`: joining with no camera at the big screen. The big screen says
  that it found none and lays open the way in without one. A phone's code is
  also a link: *Copy as a link*, the link shown to be copied by hand where the
  browser cannot copy, and *Send…* where it can hand a link to another app.
  The link pasted in the field, or anywhere on the page, lets the phone in;
  so does the link opened in the big screen's browser, whose tab hands it to
  the game. Refused, each with its own words: what is no link of a phone, the
  big screen's own link, a link that was used, one from another game; and a
  link opened where no game runs. Then the phone of a player who is in: *Let
  a player in* shows a code of its own from the game, and reads the new
  player's code with the phone's camera; the next comes in by the new code;
  a code to join by and another game's are told apart; the camera goes off
  when the code is put away; a camera refused, and none; two codes kept for
  each phone at most; and a player lost during a game let back in from the
  top of another's phone, the code put away when that phone's turn comes.
- `pocket`: with phones only. A page opened plainly at a phone's size asks what
  it is to be, and runs no game and asks for no camera before the choice.
  *Start a game on this phone* runs a game there, with that phone a player in
  it; the others come in by the code on it, or on the phone of anyone who is
  in. The game's sheet behind the button at the top, in the waiting room,
  during a turn and during the votes: the settings, the help, a player taken
  out, a turn skipped, a pause, the votes counted without those still to give
  theirs, the game ended; and what the others have behind theirs. A round on
  the phones alone: the picture small above the votes, the guess and the result
  (a tap makes it big), how many have voted, everyone's points at each result,
  a phone lost, the game standing still for it and going on when it is back
  through another's phone, the standings, the pictures saved as a PNG from the
  phone that runs the game, playing again, and the end of the game altogether,
  of which the others are told. When the last card seen comes right
  after that of the phone that runs the game, its button pressed deep in nested
  timers, that phone shows the drawing as the game does: what the game sends it
  comes in the order sent. And a tablet held upright, which is asked too and
  chooses to be the big screen.
- `words`: the players' own words in the page. The setting; the form on
  every phone and the counts on the big screen (never the words); each
  refusal in words (nothing written, the same word, five waiting, one that
  has been played); one taken back, the button held as another player's word
  comes in too; how many rounds the words are enough for; a phone opened anew
  handing its words in again; rounds whose word a
  player wrote, with the writer never the cyclist, no one told whose it is
  before the result, and the writer told there; the end when the words run
  out, though more rounds were set; and back to the game's words.
- `layouts`: every screen of a phone at the sizes Safari leaves a page, upright
  and on its side, with nothing cut off or scrolling sideways, the code at
  least 200 px across and fields of 16 px or more (iOS zooms into smaller
  ones), and the round, its card and *I've seen it* in sight at once, the card
  with room for its text, the cyclist's and a word's; the big screen at
  1920 x 1080, 1280 x 720, 1024 x 768 and 800 x 1000, the picture square and
  whole; and the host moving every step on from the big screen.
- `ten`: ten phones in, and an eleventh turned away and told why. From seven
  players the waiting room lists them in two columns, so that all ten and the
  Start button are on the screen; the scores (with the button for taking a
  player out over them), who has voted, the count (only
  those who had votes) with the nine judges, and the final standings are all
  on the big screen at 1920 x 1080, 1280 x 720 and 1024 x 768 with no
  scrolling, and a scrollbar that was needed in a lower window goes when it is
  not needed; and the phones' lists of ten, and nine to vote for, at every
  size. With the players' own words: ten counts and what the game waits for,
  on the screen at each size.

- `room`: a room at a relay, which the section starts itself
  (`relay-local.mjs` on port 8972, `CY_RELAY_PORT` for another; it needs
  Node). The big screen opens a room and shows its code to scan, its four
  letters and where to type them, with no second step and no camera, at four
  sizes, the widest code there is within its box. A phone is in by the code
  scanned, in one step, and another by the letters typed on the start screen
  (a code that is none, and one no game has, each told in words). A phone's
  connection cut while it chooses a name, in the waiting room and in the
  middle of its turn comes back by itself, with its turn, its lines and its
  undo, and the big screen never shows it gone: its place is held for eight
  seconds. The game's own connection cut and found again. A page closed:
  held, then out of contact, and back as the same player by the code, shown
  with its letters and no camera. *Let a player in*
  on a phone shows the room's code. The Wi-Fi chosen as the way in, and a
  game with phones that came each way. A player taken out, who does not
  come back by itself. The relay out of reach: the phones say that they are
  looking for the game, over all they show; the big screen keeps their places,
  starts no game without them and says why, and lets phones in over the Wi-Fi
  after five seconds; and with the relay back, the room again, each in the
  place they had. The big screen's page closed: the phones are told that the
  game is over. A game with phones only, with a room. Swedish. A site with
  no relay, where nothing of a room is shown; the short address
  (`/cyklar`, with no `.html`), which leads to the page with what follows it
  in the address; and a copy of the site told nothing about a relay, which
  has none and asks nothing of the site's.
- `look`: the page's dress, in both themes. The colours of the desk and the
  blackboard on the big screen, a phone and a dialog, with the site's header
  keeping the site's; every colour of text against every ground it may lie
  on, 4.5 to 1 or more; the code to scan dark on white. Drawn by hand: no two
  corners of a sheet, a button or a row alike, a stamp's shadow by a button,
  tape that takes no touch, a squiggle under a heading. The cyclist under
  the bar at six sizes of window, in the waiting room and during a game: on
  the screen all the way across, in the gap under the bar, and over nothing
  that is pressed, read or looked at. A card the same on paper and on slate;
  the picture and a phone's board on white paper in both themes; the ink in
  crayon; the pencil by the name of whoever draws and by no other. And for
  someone who has asked for less movement, nothing that moves. The player with
  the black pencil: seen on the blackboard (their row, their ink, their dot)
  and black on paper in both themes. Of five
  faults put in on purpose (less movement ignored, a cyclist too tall for
  the gap, one that takes touches, a text too pale, a picture not on white
  at night) it catches all five.
- `line`: one line a turn, in a room at the tests' own relay. The setting: the
  fourth choice of the ink a turn, what is said under it, the waiting room's
  line, the choice kept, How to play. A game of three: the phone on turn says
  what one line is, with no ink's bar and no Undo, and a button that passes;
  the big screen says it in the ink's place, on one line of text at four sizes;
  the phone's board at every size. A tap leaves nothing on any screen and the
  turn goes on. A line ten boards long reaches the big screen and the other
  phones point for point while the finger is down, and the finger lifted ends
  the turn; whoever drew draws no more. A phone whose connection goes under the
  finger: its line is taken back everywhere at once, while the phone is still
  away and its place held; back, it was never shown gone, the turn is still its
  own, and it draws its line anew, letting no second one be begun even before
  the game has said that the turn is over. A phone that opens the page anew in
  the middle of its line: the line taken back, the turn its own on the new
  page. A pass; the host moving on under the finger, and the finger lifted
  after that ending nobody else's turn; all of it in Swedish too. A line of
  5,500 points: every phone is sent the picture in messages of 48,000
  characters at most, the long line in pieces, and a phone that comes back has
  it whole, point for point. Then a game with ink, where a tap is a dot, a
  finger lifted ends no turn and Undo and Done are as they were; and a game
  with phones only, the phone that runs it ending its own turn by its line. Of
  nineteen faults put in on purpose it catches nineteen (two of them, a line
  left while its phone is away and a phone that lets a second line be begun,
  only since the checks for them were added).

- `keep`: a game kept, by a room's code. Nothing written down in the waiting
  room; a game that starts, and a line drawn, are. The big screen's page closed
  in the middle of a turn: the phones say that the game is away, not that it is
  over. Opened anew the page asks whether to go on, says when it was, which
  round and who plays, and opens no room before the answer; neither Escape nor
  a press beside it is one. *Go on*: the word, the cyclist, the order, the
  picture, the points and the faces that the players drew as they were, in the
  same room, where the phones come back by themselves. The turn's clock stands
  at what was left when the page was closed, however long the question is open,
  until the last phone is back. A clock stopped by hand stays stopped; a phone
  that does not come back is waited for until someone chooses to go on without
  it, where only two others are left. *Start afresh*: the waiting room, the
  same players, no points, and nothing kept.
- `keeptabs`: the other tabs of the same browser. One that is opened while the
  game goes on elsewhere does not ask, and stops asking when the tab with the
  game answers late; of two that ask, one takes the game and the other gets a
  room of its own. A game ended is kept no more. What is offered: eleven hours
  old yes, thirteen no; one that is over for an hour; nothing of another form,
  with no match in it, or that is no game. A browser that keeps nothing: the
  game is played all the same, and leaving its page is asked about first.
- `keepscan`: the same over the Wi-Fi. The browser asks before the page is
  left; taken up again, the game shows the code to come back by at once, and
  each phone is back in its place by its scan.
- `keepphone`: the phone that runs a game with phones only. Its page loaded
  again, the others wait for it and are back by themselves. Opened plainly, the
  page offers the game first among its choices; another game chosen instead is
  not asked about again.
- `late`: a player who comes in during a game, by the relay and by two scans:
  says who they are, looks on at every size of phone, has no card, no vote and
  no judging, is told when they play, and is dealt in at the next round; one
  who has not said who they are waits another. With ten in, no one more is
  offered a place.
- `again`: the picture drawn once more before the votes, on the big screen and
  at a press on the phones, with the name of whose line it is; one player's
  lines standing out, measured in the picture's own pixels; a player chosen in
  the vote; and nothing by itself for someone who has asked for less movement.
- `remote`: the first player's phone does what the big screen's buttons do, and
  no other phone does: behind theirs are the way in for others, the rules and
  the way out. A turn skipped while the clock stands gives the next player all
  of their time, and the pause is over when the drawing is; asked for twice
  from the same step it is done once; new cards ask first where something is
  drawn; and the next phone leads the game when the first is out of contact.
- `held`: buttons pressed for as long as a finger presses, while something comes
  in from the other phones: a button drawn anew meanwhile would not be pressed
  at all. *Skip this turn* while someone draws, on the big screen and in the
  sheet on the first player's phone, counts every time; pressed as the turn goes
  by of itself it is not for the next one, nor is *Go on without them* in that
  sheet, held as the guess is given, for the judging of it. On a phone a colour,
  as another player takes theirs, and *Change my vote*, as another one votes.
- `soon`: presses that come just as the game goes on, which it does by itself
  too. *Go on without them*, *Skip this turn*, *Next round*, *Play again* and
  the others, begun as a step ends or pressed just after the next has come,
  leave that one alone: the cards, the turn, the votes, the cyclist's guess,
  the result and the standings are still there, and a moment later the same
  press counts. So with all that ends something on a phone, *Done* and *Yes*
  among them, which come where the faces were. On the big screen a button
  stays under the finger as something comes in: a player's row and *Go on
  without them* as another one votes, ✕ in the waiting room as another one
  changes their name; and a press whose end is never told holds up the
  drawing for a second and no longer. A moment on the page is seconds here, so
  that a press at once is one on a busy computer too.
- `end`: what stood out, on the big screen and on every phone, as the rules
  have it; the pictures on all of them, line for line and point for point, one
  that is longer than a message holds too; one opened large, its players' lines,
  drawn once more, from one to the next by button and by key, saved alone or
  all together, and handed to a phone's own sheet for sending; a phone that
  goes and comes back moves nothing on the big screen; and the next match
  started from the first player's phone, with nothing of the last one left, a
  picture that was open on the big screen or a phone put away.
- `keys`: the big screen's keys, each doing what its button does, once however
  long it is held, and nothing while something is typed, a window is open or
  the key is the browser's own; the seven sounds reckoned in memory, each to be
  heard, none loud; the sounds asked for at each step, the last seconds one by
  one and nothing before them, the choice to have none kept; the screen kept on
  from the first player; and the bar at fifteen widths with the longest
  category, and a tablet held upright with the clock in sight at seven sizes.
- `extras`: the link to a room copied, the button saying so with nothing moved
  beside it, or the whole link shown where the browser will not copy; the three
  drawings of what the game is, where there is room; all of the categories or
  none; the faces that players press, seen beside their name for a moment, never
  on a phone that has something to do, and on the cyclist's phone as on the
  others' while they guess (one without would tell who it is), and nothing shown
  for what a phone sends that is no face; and a vote changed until everyone has
  voted, the phone saying at once whom it is for.
- `stand`: a game that stands still when it can not go on. One of three out of
  contact: the big screen says for whom it waits, and so do the phones, the
  first player's with the way on; no clock goes, no turn can be skipped and
  nothing is drawn. Back, by the code shown there: it goes on by itself, from
  where its clock stood, with whoever was drawing. *Go on without them*, from
  the big screen and from the first player's phone, but not by a press that
  was under way as the notice came. The relay gone, and with it every phone:
  the game waits for as long as it takes, and nobody is told that it is over.
  One of four out of contact: it goes on, and only the scores say who is away.
- `leave`: the way out, behind the button at the top of every phone; asked
  first; the game does not wait for whoever left, and *Join again* gives them
  their place. *Take a player out*, on the big screen and on the first
  player's phone, and on no other. What each phone that is out is told, and
  that it always has a button that leads on: taken out, the game full, the
  game gone, a code that is none, the game opened in another tab.
- `wayout`: back to the start page. From a game on this phone: before a name is
  given; from its waiting room, at once if no one has come and after a question
  if someone has, but not by the second of two quick presses on *I'm ready*;
  and after the last round, with a question about the pictures. Each time no
  game is kept or offered, its code leads nowhere, and the others are told.
  From a game come into by mistake, which then has that player no more; from
  a phone's code to show; and from a tablet that is the big screen.
- `think`: the time to vote, guess and judge, on the big screen and at the top
  of each phone, its last five seconds in another colour, stopped and started
  again. When it is up, a vote chosen and not yet given is sent, and so is a
  guess that is written; and a round in which no one does anything comes to
  its result by itself. A computer that has slept has taken no one's time, but
  a page behind other tabs, whose clock the browser lets tick once a minute,
  has its votes end all the same. The list of whom to take out goes away when
  the game is ended from a phone.
- `setup`: the settings say what they come to as they are chosen: about how
  long a game takes with those who are in, how many words there are, too few
  for the rounds, a word of one's own that is cut, and too many of them; the
  three quick choices; what is kept, and what a browser has kept that is no
  setting any more. And the matches that each has won, from the second on.
- `practice`: practice from a phone's start page, played by hand to its end: a
  few words at every step, none said twice; nothing sent anywhere and nothing
  kept; its way out, and again from the beginning. From the big screen's
  waiting room, in a tab of its own, with a mouse, in Swedish; the big
  screen as it was, and offering it no more with a player in. And what it says
  in sight with the card and its button at every size of phone, in both of its
  rounds, the card with room for its text.
- `front`: the page as it opens plainly: on a phone, at every size; Help there,
  with its parts listed at the top; a computer with a mouse, a tablet with a
  finger and `#start`; a site with no relay. And the picture and the words for
  whoever is sent a link, the picture there and of the size told.
- `faults`: a fault in the game's own scripts that no one foresaw: the page
  says so once, in words that suit the big screen, a phone and a game that is
  kept, and the game goes on; nothing is said of a fault in something else, an
  extension of the browser's say. Each of the page's scripts missing in turn:
  the page says that it is not whole, in both languages, but does without the
  site's own menu. And pictures that can not be saved: the button says so.
- `told`: what one who does not see a phone's screen is told. The heading of a
  new screen gets the keyboard; at a button in the top line it stays, and the
  heading is said; under a dialog it is said when that is closed; and the clock
  stopped and a second ballot, which change a screen that stays, are said.

And the faults that the search in January 2027 found, each as it was found:

- `spent`: the ink used up by lines as hands draw them, at any angle: the phone
  says that the turn ends, and it does, six turns in a row; and so it does when
  the contact goes as the last of the ink is drawn.
- `naming`: who one is, said at a bad moment. The game begins as two are still
  choosing a name and one is changing theirs: what they have written and drawn by
  then is theirs, and their phones have the button for the game at the top. *I'm
  ready* into a connection that is dead and not yet known to be: heard as soon as
  there is contact. A colour chosen and *I'm ready* at once, on a slow
  connection; the same with a colour that someone else took a moment ago. And a
  name that begins with a picture has that, whole, for its sign.
- `faces`: drawn faces of many lines, of many points and of more than a message to
  the relay can hold, every line of them on the big screen from its one end to its
  other; the same phone in again with the longest; one that was kept by an earlier
  version of the page; and a face with no room for more lines, which says so.
- `lastround`: the first player starts the game as the settings are open on the
  big screen: what is chosen there counts. Then matches that end before their
  last round, for two players who left and for want of words: the button says
  where it leads, on the big screen and the phones, and the end says why. And a
  word in Greek, guessed in capitals.
- `gap`: one phone out of contact. Whoever draws: the clock waits, and nobody is
  told that the game is paused, unless someone pauses it meanwhile, which then
  holds when the phone is back. *Leave the game* pressed there, and pressed into a
  connection that is dead: the game hears it as soon as there is contact. And a
  relay that gives no answer at all at first: the phone asks anew by itself.
- `nortc`: browsers without WebRTC, as the big screen, as phones and as the phone
  that runs the game: a room, and no word of a fault; what is said where there is
  no relay; and a phone that has scanned a code for the Wi-Fi.
- `oldtv`: the page with its styles as the browser of a television of 2021 reads
  them: what that does not know is given a name that no browser knows.
- `contrast_theme`: with the colours forced, as by a contrast theme in Windows:
  the ten colours to choose from are ten and the chosen one is marked, and the
  players' rings, the ink, whose turn it is and a vote that is chosen can be seen.
- `corners`: a Swedish phone's names for what is drawn, the ink and the cameras;
  text marked with the mouse in a dialog and let go of beside it, which closes
  nothing; and four letters of which one is in no room's code.

A hundred and twenty-six faults were put into copies of the page on purpose,
one at a time, for the sections from `keep` on and for what is new in `look`,
`language`, `words` and `ten`, each section run first on an unharmed copy. They
catch a hundred and twenty-five, nine of them only since a check was added or
made sharper for it. The last changes nothing that can be seen: faces offered
to whoever draws, whose tools stand where the faces would be. Sixty-four more,
for the sections from `stand` on and for what came with them in `room`,
`keep`, `remote`, `language` and `layouts`, are caught, every one, some of them
only since a check was added: the colour of a clock's last seconds, and that a
stopped one has none; the keyboard at a button in the top line as the screen
changes; a phone let go of in the waiting room just before the relay goes; a
card that does not grow with its text. The sections from `spent` on were run
on the page as it was before the search, where each of the faults fails at least
one check of them, or of `test-game.js`.

Every section ends by asking each page whether it asked for a text that does
not exist. A phone that gets no contact stops its section with both sides'
account of the handshake: whether the code was read, the addresses offered,
and how far each connection came.

Check the ports first (`lsof -nP -iTCP:8872 -sTCP:LISTEN`, and 9372): other
sessions use ports too. `CY_HTTP_PORT` and `CY_CDP_PORT` choose others, and
`CY_SHOTS=<folder>` saves screenshots. Name sections to run only those:
`test-ui.py lobby match` (the others are `rejoin language cameras nocamera
pocket words layouts ten room look line keep keeptabs keepscan keepphone late
again remote held soon end keys extras stand leave wayout think setup practice
front faults told spent naming faces lastround gap nortc oldtv contrast_theme
corners`). Several can run at once, each with a `CY_RELAY_PORT` of its own. The
buttons that end something are pressed as a person presses them who has seen the
step (`ENDS` in `test-ui.py`): they count only then. A wait gives up after three
times what is written where it is asked for, so that a computer busy with other
things fails nothing; `CY_PATIENCE` is another factor than three.
`CY_THEME=light` or `dark` puts every page in that theme, whatever the computer's
own is: for looking at screenshots.

The seventh is an evening at random, with the same server and Chrome:

    python3 cyklar/tests/test-random.py 1 2 3 4   # these seeds, about a minute each

`test-ui.py` goes the ways that someone has thought of. Here every page has a
visitor who presses, draws, types and leaves by the numbers of a seed: a big
screen and four phones, or with an odd seed five phones, one of which runs the
game. Three presses in four are what the screen asks for, the fourth is
anything that can be pressed. Meanwhile pages are loaded again, or closed and
opened a while later, a connection goes, the relay does, and so does the page
that runs the game; a phone that runs it may end it altogether, and starts
another. After every press it looks for errors, for the page saying
that something went wrong, for texts that do not exist and blanks not filled
in, and whether what the game keeps of who is in contact, whose place is held
and what its clock waits for hangs together. Now and then everybody stops, and
what each phone shows is held against the game. And at the end, when nothing
more happens to anyone, all of them have to come back by what their screens
offer, and the game has to come to its end by what the screens ask for: if it
does not, someone has got stuck. With a finding come the last things that each
page did. Its first find was *Done*, which did nothing while the game was
paused and did not look it. Of faults put in on purpose it catches those that
leave someone stuck or a screen saying what is not so, not those that make the
game go by another rule: for these there are the written checks.

The eighth, on a Mac only, puts pages in Safari's engine (WebKit) in the game,
over WebRTC channels between the two browsers and within Safari's:

    python3 cyklar/tests/test-webkit.py      # some minutes

It uses the same server and Chrome as `test-ui.py`, and Xcode's command line
tools: `webkit-phone.swift` is built with `swiftc` into the temporary folder
the first time (and again when it changes). That program is a WKWebView in a
window off every screen, with an iPhone's user agent at 390 x 664 unless
another size is given, the suppression of hidden pages turned off, and the
page told that the site has no relay unless `KVOT_RELAY` in its environment
names one. Nothing is heard: the engine has no mute, and takes what a test
runs in the page for a press, so before its first press each page is given a
way out for sound that only reckons it, in memory. Its sections, which can be
named as `test-ui.py`'s:

- `guest`: a phone in Safari's engine plays a whole match against a big
  screen in Chrome. The program opens the phone's address and runs
  `autoplay.js`, a phone that plays by itself with pointer events as a finger
  would and says what it does on stdout. The test feeds the code it shows to
  the big screen's camera, starts the match from a Chrome phone, and runs the
  same `autoplay.js` in the two Chrome phones. Checked: Safari's engine has
  WebRTC, it joins, the match ends, it held its card, drew, voted and saw
  each result, its lines reached the big screen whole, and no page raised an
  error.
- `pocket`: a phone in Safari's engine runs a game with phones only. It lets
  in a Chrome phone and then a second phone in Safari's engine, each by the
  code on its screen and its camera (a canvas standing in for one, read with
  jsQR, as Safari has no reader of its own), then starts a match of three
  rounds and moves it on. So Safari's engine offers the channels here, and
  one of them runs from Safari to Safari. Checked: the three play to the
  end, every phone drew in every round, the phone that joined in Safari's
  engine had the picture and everyone's points at each result, and both phones
  in Safari's engine have the standings and the three pictures at the end. A
  game left before a name is given leads back to the start page there, and so
  does the end of the game after the last round, of which the others are told.
- `screen`: the big screen in Safari's engine. Its camera, read with jsQR,
  lets a Chrome phone in, and so does a phone's link, pasted.
- `room`: a room at the tests' own relay, the big screen in Chrome. A phone
  in Safari's engine is in by the room's address, in one step, and another by
  the letters typed on the start screen; a connection cut is found again
  without the big screen showing the phone gone; and with the relay out of
  reach the phone says that it is looking for the game, over what it shows.
- `line`: one line a turn, the big screen and two phones in Chrome and a
  third phone in Safari's engine, in a room at the tests' own relay. On its
  turn the phone in Safari's engine says what one line is; a tap there leaves
  nothing and costs no turn; a line reaches the big screen while the finger
  is down, and the finger lifted ends the turn; it draws no more.
- `kept`: the big screen in Safari's engine, in a room at the tests' own
  relay, with three phones in Chrome. Enter starts the game, with its bell.
  The page is loaded again in the middle of a turn: it asks whether to go on,
  and then has the round as it was, with the phones back by themselves. One of
  them closed, with two left: the game stands still and says so over the
  picture, and goes on by itself when it is back. The picture is drawn once
  more before the votes, and a player's lines stand out,
  measured in its pixels. At the end the pictures, one of them large, and the
  arrow keys, which go from one to the next with the keyboard nowhere, as it
  is in Safari after a press. And each of the seven sounds reckoned: heard,
  not loud, and over within two seconds.
- `first`: a phone in Safari's engine is the first one in, at a big screen in
  Chrome. It starts the game, stops its clock and starts it again, shows a
  face that the big screen shows, has the picture drawn once more, sees the
  lines of whoever it chooses, and changes its vote; at the end it has the
  pictures line for line, one of them large, and hands it to the phone's own
  sheet for keeping.
- `practice`: practice in Safari's engine alone, played by touches to its end,
  with a few words at every step and the pictures of both rounds; and on a
  phone on its side the round, the card and its button in sight at once.
- `random`: an evening of `test-random.py`'s, two of its phones in Safari's
  engine (`CY_SEED` for another than the second).

In all but `guest` the test tells the page what to do as it does a page in
Chrome: run with `-` for the script, the program takes lines on stdin (`EVAL
<id> <base64 of the body of an async function>`, answered with `VALUE <id>
<what it gave back>`; `SHOT`; `QUIT`). `CY_SHOTS=<folder>` keeps each page's
last screen as a PNG.

The ninth puts every page in Firefox:

    FIREFOX=<the program> python3 cyklar/tests/test-firefox.py [seed or section ...]

It runs evenings of `test-random.py` and sections of `test-ui.py` as they are.
What those ask of Chrome's debugging port is asked of Firefox by its own
protocol, WebDriver BiDi, with the big screen and all the phones in windows of
one Firefox, each device with a storage of its own. The program may be a copy
that is not installed; it has a home folder and a profile that go when it does,
no window, and is not heard. Its first finds were a card whose text stuck out
over the button under it, so that the button could not be pressed, and the
cyclist under the bar, who after a change of the window's width rode to where
its edge had been. Some of `test-ui.py` cannot be asked of it: `lobby`,
`pocket` and `nocamera` read codes with a reader that only Chrome has, the
sounds of `keys` never run where there is no loudspeaker, and a page cannot be
told that it is on a tablet (`front`, `wayout`). And one thing Firefox does its
own way (`room`, `keeptabs`, `leave`): a page that is loaded again, and now and
then one that is closed, has lost its connections before it is told so. The
phones of a game that is gone for good then hear that contact was lost, not that
the game is over.

After a change to `site.js`, run `resources/tests/site/test-chrome-nav-menu.py`
too; `FW_PAGES=cyklar resources/tests/site/test-chrome-full-window.py` tries
the full window.

## What the tests cannot say

- **Real phones through the relay.** The rooms' rules have run in the tests'
  own relay, by `wrangler dev` in Cloudflare's runtime on this computer, and
  in the Worker deployed at Cloudflare, spoken to from Node. Phones on their
  own networks are not tried by any test here. What an iPhone does to a
  WebSocket when it is locked, or another app is in front, is known from
  what is written about it, not from these tests: the page takes a
  connection for dead after two unanswered `~p`, and asks at once when it is
  shown again.
- **Real phones on a real Wi-Fi.** Every browser here runs on one computer and
  reaches the others through its own network. Between devices, a phone and the
  big screen find each other by the addresses in the handshake, which Chrome
  and Safari give as made-up names ending in `.local`; the other device looks
  them up on the network by multicast. A network that keeps its devices apart
  (many guest and hotel networks, some offices) or drops multicast stops a
  phone from joining over the Wi-Fi, and a phone on mobile data cannot join
  that way. The relay is the way round it.
- **Safari on an iPhone, and Chrome on Android.** Safari's engine has played
  matches on a Mac with an iPhone's size and user agent; iOS's own networking,
  a phone locked or another app opened mid-game, and real touches are not
  tried. The page keeps a phone's screen awake where the browser allows it and
  buzzes an Android phone when its turn comes; neither has been seen to work.
- **With phones only, the phone that runs the game.** The game lives in that
  phone's page. Locked, or with another app in front, a phone stops running
  its pages: the others then lose contact after a few seconds, and are back
  when it is, by themselves in a room at the relay, else by a code. Closed, its
  game is kept in its browser and taken up again. The tests close links and
  pages; what a real phone does when it is locked for a moment mid-game is not
  tried.
- **What the sounds are like.** Every test is silent. That the page asks for
  them at the right time is checked, and each is reckoned in memory by both
  engines: how loud it is at the most and how long it lasts. How they sound in
  a room is for ears.
- **A phone's camera app**, which reads the big screen's code and opens the
  address, **a real webcam reading a phone's screen**, and **a phone's camera
  reading another phone's screen** (glare, brightness, distance and focus,
  and two people holding two phones). The tests show codes to the page as
  clean pictures. The phone's code is made at the lowest error correction to
  keep its squares big.
- **Getting a link from a phone to the computer.** The tests put the link on
  the clipboard and paste it, or open it in the same browser. How it travels
  between two real devices (a shared clipboard, AirDrop, a message to
  oneself) is the players' own business and untried. Opened in another
  browser than the one that shows the game, or in a private window, a link
  cannot reach the game: that tab says so, and shows the link to copy.
- **Firefox on a phone.** Firefox has played whole evenings on this computer, as
  the big screen and as every phone, pressed by its remote control. Firefox on
  an Android phone is not tried, nor one that meets Chrome or Safari over a
  Wi-Fi.
- **How it plays with people.** The amounts of ink, the clock's choices, the
  words and which of them are easy were chosen without anyone playing them;
  whether they suit children, adults or both is not known yet. Nor has a match
  been timed: how long the settings say that one takes is reckoned.
- **What a screen reader reads out.** The tests ask what has the keyboard and
  what is written where a screen reader is told of changes, not what one says.
- **Keeping the screen awake** is asked of a stand-in in the tests: that the
  page asks is checked, not that a real screen stays on.
