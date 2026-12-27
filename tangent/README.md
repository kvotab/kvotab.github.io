# Tangent

A party game for up to eight players on one screen: an iPad or a phone on the
table, or a computer's keyboard, mouse and gamepads. Each player has one
button, or two. Your ship circles and throws spheres of your colour; tap to fly
off along the tangent, tap again to circle. The last ship left takes the round.
Eight more games are played with the same buttons, and in Mixed every round is
another game. Whoever has never played learns it on their own in a minute, a
match that is broken off can be gone on with for twelve hours, and once the
page has been opened it works without a connection. It is in English and
Swedish, and nothing about the players or the matches is sent anywhere.

**Page:** [`tangent.html`](../tangent.html) · **On the web:** <https://kvotab.se/tangent.html>

## Running it

`tangent.html` stays at the top of the repository, so that its address on the
site does not change. It loads its own files from this folder and the site's
shared ones from `resources/` and `vendors/`. To run it from a copy of the
repository, serve the repository's top folder:

```sh
python3 resources/tests/serve.py 8000
```

and open <http://127.0.0.1:8000/tangent.html>.

`tangent-sw.js`, the service worker that keeps the page's copy for playing
without a connection, stays at the top beside the page as well: a service
worker reaches only the addresses at or under its own place. The icons of the
page and of the app are in `resources/images/`, drawn by
`scripts/gen-tangent-icon.py`.

### Only this tool

To fetch this tool without the rest of the repository:

```sh
git clone --depth 1 --filter=blob:none --sparse https://github.com/kvotab/kvotab.github.io.git
cd kvotab.github.io
git sparse-checkout set tangent resources vendors
```

That fetches this folder and the site's shared `resources/` and `vendors/`, with
the pages at the top of the repository but not the history (drop `--depth 1` to
have it). Serve it as above. The other pages come along, but each needs its own
folder.

`tests/test-webkit.py` and `tests/test-firefox.py`, which try the page in
Safari's engine and in Firefox, use programs that are among the drawing game's
tests. For them, add that game's folder:

```sh
git sparse-checkout add cyklar
```

## What is in this folder

| Path | What it is |
|---|---|
| `js/tangent-game.js` | the game itself: the players, the arena, the rules of each game, and the computer players |
| `js/tangent-steps.js` | *Learn it in a minute*: the first steps, one small match after another, for one player on their own |
| `js/tangent-book.js` | what is kept about the players: their names, who played last, a match that is not finished, what each did in it, and the titles given at its end |
| `js/tangent-words.js` | everything the page says, and its Help, in English and Swedish |
| `js/tangent-sound.js` | short sounds made with Web Audio, with no files |
| `js/tangent-offline.js` | the page's copy for playing without a connection, a newer version, and the page as an app |
| `js/tangent.js` | the page: seating the players, their taps, the arena drawn, the rounds and the menus |
| `css/tangent.css` | the page's layout |
| `index.html` | answers at `kvotab.se/tangent/` and sends whoever opens it on to `tangent.html`; `kvotab.se/tangent`, the short address, GitHub Pages answers with `tangent.html` as it is |
| `tangent.webmanifest` | the app: its name and its icons |
| `images/tangent-share.png` | the picture that a link to the page is shown with |
| `scripts/gen-share-picture.py`, `scripts/share-picture.html` | make that picture |
| `tests/` | the tests |

The files for the rules, the first steps, the players' book and the words know
nothing of the page, so Node runs them as they are for the tests.

A file that is changed gets a new version stamp (`?v=`) in `tangent.html`: a
browser that has the old file then asks for the new one, and the copy for
playing without a connection is made of one version.

## Tests

```sh
node tangent/tests/test-game.js        # the rules, about 9 s
node tangent/tests/test-steps.js       # the first steps, a second
node tangent/tests/test-book.js        # the players' names, results and unfinished match, a second
node tangent/tests/test-words.js       # both languages, and that every word asked for is there
node tangent/tests/test-files.js       # the page's files, their stamps, and the copy for playing offline
python3 tangent/tests/test-ui.py       # the page: needs a server and a headless Chrome
python3 tangent/tests/test-ui-more.py  # the rest of the page, in the same way
python3 tangent/tests/test-random.py   # somebody who presses everything, at random
python3 tangent/tests/test-webkit.py   # Safari's engine: needs a server and a Mac with swiftc
python3 tangent/tests/test-firefox.py  # Firefox: needs a server and a Firefox
```

[tests/README.md](tests/README.md) says what each test checks and against what,
and how to start the server and the headless Chrome that the browser tests
drive.

## Licence

Kvot AB's code in this folder is under the MIT licence: see [LICENSE](LICENSE).
The games are written for this page. Everything the site uses from others is
listed in [THIRD-PARTY-NOTICES.md](../THIRD-PARTY-NOTICES.md).
