# Tangent

A party game for up to eight players on one screen: an iPad or a phone on the
table, or a computer's keyboard, mouse and gamepads. Each player has one
button, or two. Your ship circles and throws spheres of your colour; tap to fly
off along the tangent, tap again to circle. The last ship left takes the round.
Eight more games are played with the same buttons, and in Mixed every round is
another game.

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

`tests/test-webkit.py` tries the page in Safari's engine with a program that is
among the drawing game's tests. For it, add that game's folder:

```sh
git sparse-checkout add cyklar
```

## What is in this folder

| Path | What it is |
|---|---|
| `js/tangent-game.js` | the game itself: the players, the arena, the rules of each game, and the computer players |
| `js/tangent-book.js` | what is kept about the players: their names, who played last, and what each did in a match |
| `js/tangent.js` | the page: seating the players, their taps, the arena drawn, the rounds and the menus |
| `js/tangent-sound.js` | short sounds made with Web Audio, with no files |
| `css/tangent.css` | the page's layout |
| `tests/` | the tests |

## Tests

```sh
node tangent/tests/test-game.js        # the rules, about 9 s
node tangent/tests/test-book.js        # the players' names and results, about 1 s
python3 tangent/tests/test-ui.py       # needs a server and a headless Chrome
python3 tangent/tests/test-webkit.py   # Safari's engine: needs a server and a Mac with swiftc
```

[tests/README.md](tests/README.md) says what each test checks and against what,
and how to start the server and the headless Chrome that the browser tests
drive.

## Licence

Kvot AB's code in this folder is under the MIT licence: see [LICENSE](LICENSE).
The games are written for this page. Everything the site uses from others is
listed in [THIRD-PARTY-NOTICES.md](../THIRD-PARTY-NOTICES.md).
