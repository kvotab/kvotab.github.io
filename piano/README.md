# Pianoskolan

Learn to play the piano in short lessons, with Christmas songs along the way.
The page listens to the piano through the microphone and shows whether the note
was right; the keys on the screen, the computer's keyboard and a MIDI keyboard
work as well. Points, stars and days in a row make it fun to practise a little
every day. The page is in Swedish.

**Page:** [`piano.html`](../piano.html) · **On the web:** <https://kvotab.se/piano.html>

## Running it

`piano.html` stays at the top of the repository, so that its address on the
site does not change. It loads its own files from this folder and the site's
shared ones from `resources/` and `vendors/`. To run it from a copy of the
repository, serve the repository's top folder:

```sh
python3 resources/tests/serve.py 8000
```

and open <http://127.0.0.1:8000/piano.html>.

## What is in this folder

| Path | What it is |
|---|---|
| `js/piano-songs.js` | the notes, the songs and the lessons |
| `js/piano-game.js` | right and wrong, stars, points and days in a row |
| `js/piano-ear.js` | which key was played, heard through the microphone |
| `js/piano-sound.js` | the page's own sounds, made with the Web Audio API |
| `js/piano.js` | the page |
| `css/piano.css` | the page's layout |
| `tests/` | the tests |

The ear uses the guitar tuner's pitch detector, `../gitarr/js/gitarr-pitch.js`.

## Tests

```sh
node piano/tests/test-songs.js     # the notes, the songs, the lessons
node piano/tests/test-game.js      # right and wrong, stars, points
node piano/tests/test-ear.js       # what the microphone hears
python3 piano/tests/test-ui.py     # needs a server and a headless Chrome
```

[tests/README.md](tests/README.md) says what each test checks and against what,
and how to start the server and the headless Chrome that the browser tests
drive.

## Licence

Kvot AB's code in this folder is under the MIT licence: see [LICENSE](LICENSE).
Everything the site uses from others is listed in
[THIRD-PARTY-NOTICES.md](../THIRD-PARTY-NOTICES.md).
