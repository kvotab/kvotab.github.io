# Ute och cyklar

A drawing party game for 3 to 10 players. Every player draws on their own
phone, with a big screen for the picture or with the phones only. Everyone but
one knows the word; that one is out cycling (*ute och cyklar*). Take turns
adding to one picture, with a little ink each or with one line each, then vote
for who did not know.
Play with the game's words or your own. The phones join by QR code. They talk
to each other directly over the Wi-Fi, with no server, or, where the site has
its relay set up ([relay/](relay/README.md)), through it: by a room code of
four letters, from any network, a phone that loses contact finding its way
back by itself.

**Page:** [`cyklar.html`](../cyklar.html) · **On the web:** <https://kvotab.se/cyklar.html>,
or shorter, as a phone is told to type it, <https://kvotab.se/cyklar>

## Two ways to draw

*Ink a turn* in the settings says how a turn is drawn. With ink (a little,
some or lots) a turn is as many lines as the ink is enough for: lift the
finger and draw again, Undo takes a line back, and the turn ends at Done, when
the ink has run out, or with the clock. With *One line* the ink has no end,
but a turn is one line: it is drawn for as long as the finger stays down, and
the turn ends when the finger lifts, with nothing to take back. A player may
pass in both.

Three things about one line a turn that are not in its name. A tap alone (a
touch that goes less than 1.5 % of the board's width) is no line: it leaves no
mark and the turn goes on, so that a phone picked up by its screen costs
nobody a turn. A line that its phone was drawing when its contact with the
game went is taken back, and the turn stays the player's, to draw the line
anew when the phone is back. And no line is without end in a page's memory: it
stops at 60 times the board's width, which is more than paints the whole paper
over.

## How it looks

A sketchbook by day and a blackboard by night. In the site's light theme the
big screen is a desk of brown paper with sheets on it, outlined in ink; in the
dark theme a blackboard, outlined in chalk; a phone is a page of the
sketchbook, or a slate. Everything is drawn as if by hand: no outline has the
same curve at two corners, a button is a stamp with its shadow beside it, a
heading has a squiggle under it, sheets are held by tape, the ink and the
votes are filled in crayon, the picture lies on a pad of paper and a round's
result is a yellow note stuck on it. A card has bicycles on its back and ruled
paper for its face. Under the bar a small cyclist is out cycling, across the
screen and round again, in the gap where nothing else is; the bicycle in the
name does a wheelie now and then, and whoever draws has a pencil by their
name.

It is all in `css/cyklar.css`, as colours the page's own boxes take in place
of the site's (the site's header and footer keep theirs), gradients, shadows
and three small drawings written out in the stylesheet: no image is fetched,
and nothing of it changes the size of a box. The picture is on white paper in
both themes, since the players' colours are chosen for it, and so are a
card's face and the note with a result. Every colour of text has a contrast
of 4.5 to 1 or more with every ground it may lie on. Someone who has asked
their device for less movement gets a cyclist who stands still, no wheelies
and a pencil at rest.

## Running it

`cyklar.html` stays at the top of the repository, so that its address on the
site does not change. It loads its own files from this folder and the site's
shared ones from `resources/` and `vendors/`. To run it from a copy of the
repository, serve the repository's top folder:

```sh
python3 resources/tests/serve.py 8000
```

and open <http://127.0.0.1:8000/cyklar.html>.

### Only this tool

To fetch this tool without the rest of the repository:

```sh
git clone --depth 1 --filter=blob:none --sparse https://github.com/kvotab/kvotab.github.io.git
cd kvotab.github.io
git sparse-checkout set cyklar resources vendors
```

That fetches this folder and the site's shared `resources/` and `vendors/`, with
the pages at the top of the repository but not the history (drop `--depth 1` to
have it). Serve it as above. The other pages come along, but each needs its own
folder.

## What is in this folder

| Path | What it is |
|---|---|
| `js/cyklar-game.js` | the rules: the waiting room, the cards, the order of drawing, the ink or the one line of a turn, the votes, the guess and the points |
| `js/cyklar-words.js` | the categories and their words, in Swedish and English |
| `js/cyklar-net.js` | the connection: WebRTC data channels between the devices, opened by a handshake each side shows as a code; and the game's and a phone's ends of the relay |
| `js/cyklar-qr.js` | making the QR codes |
| `js/cyklar-board.js` | the picture: drawing strokes, and taking them from a finger or a mouse |
| `js/cyklar.js` | the page, in each of its roles: the big screen, a phone, or a phone that runs the game |
| `css/cyklar.css` | the page's two layouts, the big screen's and a phone's, and its look: a sketchbook by day, a blackboard by night |
| `index.html` | answers at `kvotab.se/cyklar/` and sends whoever opens it on to `cyklar.html`, with a room's or a phone's code if the address has one. The short address itself, `kvotab.se/cyklar` with no `/` after it, GitHub Pages answers with `cyklar.html` as it is; a server that does not do that sends it to this page |
| `relay/` | the relay: a small server, a Cloudflare Worker, that passes messages between a game and its phones. Its [README](relay/README.md) says how it is set up |
| `tests/` | the tests |

Where a browser cannot read QR codes itself, the page reads them with jsQR,
served from `../vendors/js/`.

## Tests

```sh
node cyklar/tests/test-game.js     # the rules and the words, under a second
node cyklar/tests/test-net.js      # the codes and the handshakes
node cyklar/tests/test-relay.mjs   # the relay, and the game's and the phones' ends of it
python3 cyklar/tests/test-ui.py    # needs a server and a headless Chrome
```

`test-webkit.py` plays phones in Safari's engine as well.
[tests/README.md](tests/README.md) says what each test checks and against what,
and how to start the server and the headless Chrome that the browser tests
drive.

## Licence

Kvot AB's code in this folder is under the MIT licence: see [LICENSE](LICENSE).
The game, its rules and its words are written for this page. Everything the
site uses from others is listed in
[THIRD-PARTY-NOTICES.md](../THIRD-PARTY-NOTICES.md).
