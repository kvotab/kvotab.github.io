# Ute och cyklar

A drawing party game for 3 to 10 players. Every player draws on their own
phone, with a big screen for the picture or with the phones only. Everyone but
one knows the word; that one is out cycling (*ute och cyklar*). Take turns
adding to one picture with a little ink each, then vote for who did not know.
Play with the game's words or your own. The phones join by QR code and talk to
each other directly over the Wi-Fi, with no server.

**Page:** [`cyklar.html`](../cyklar.html) · **On the web:** <https://kvotab.se/cyklar.html>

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
| `js/cyklar-game.js` | the rules: the waiting room, the cards, the order of drawing, the ink, the votes, the guess and the points |
| `js/cyklar-words.js` | the categories and their words, in Swedish and English |
| `js/cyklar-net.js` | the connection: WebRTC data channels between the devices, opened by a handshake each side shows as a code |
| `js/cyklar-qr.js` | making the QR codes |
| `js/cyklar-board.js` | the picture: drawing strokes, and taking them from a finger or a mouse |
| `js/cyklar.js` | the page, in each of its roles: the big screen, a phone, or a phone that runs the game |
| `css/cyklar.css` | the page's two looks, the big screen's and a phone's |
| `tests/` | the tests |

Where a browser cannot read QR codes itself, the page reads them with jsQR,
served from `../vendors/js/`.

## Tests

```sh
node cyklar/tests/test-game.js     # the rules and the words, under a second
node cyklar/tests/test-net.js      # the codes and the handshakes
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
