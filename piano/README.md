# Pianoskolan

Learn to play the piano in short lessons, with well-known melodies along the
way: songs for the whole year, and Christmas songs that wait for Christmas.
The page listens to the piano through the microphone and shows whether the note
was right; the keys on the screen, the computer's keyboard and a MIDI keyboard
work as well. Points, stars and days in a row make it fun to practise a little
every day.

Besides the lessons there is a page for every song, with its notes on a sheet,
to listen to, play in parts, in time or a step faster each time, and print; a
few minutes' repetition for each day, made of what goes least well; two games,
one of reading notes and one of playing by ear; and an editor for songs of
one's own, typed, pressed on the keys or played in to the beat. What has been
done stays in the browser, and can be moved to another by a link or a file; a
family can have it, and the songs they write, on all their devices
([`family/`](../family/README.md)). The page is in Swedish.

**Page:** [`piano.html`](../piano.html) · **On the web:** <https://kvotab.se/piano.html>

## Running it

`piano.html` stays at the top of the repository, so that its address on the
site does not change. It loads its own files from this folder, the guitar
tuner's pitch detector from `gitarr/`, the site's shared files from `resources/`
and `vendors/`, and for the family's devices those in `family/` and the drawing
game's QR code (`cyklar/js/cyklar-qr.js`). To run it from a copy of the
repository, serve the repository's top folder:

```sh
python3 resources/tests/serve.py 8000
```

and open <http://127.0.0.1:8000/piano.html>.

### Only this tool

To fetch this tool without the rest of the repository:

```sh
git clone --depth 1 --filter=blob:none --sparse https://github.com/kvotab/kvotab.github.io.git
cd kvotab.github.io
git sparse-checkout set piano gitarr family cyklar resources vendors
```

That fetches this folder, `gitarr/` (the ear uses the guitar tuner's pitch
detector, and the tests its synthesizer), the family link, the drawing game with
its QR code and the site's shared `resources/` and `vendors/`, with the pages at
the top of the repository but not the history (drop `--depth 1` to have it).
Serve it as above. The other pages come along, but each needs its own folder.

## What is in this folder

| Path | What it is |
|---|---|
| `js/piano-songs.js` | the notes, the songs and the lessons |
| `js/piano-game.js` | right and wrong, stars, points and days in a row, and what is stored |
| `js/piano-train.js` | what to practise: how well each note is known, the day's repetition, the games' notes, the tempo ladder, a song's hard places |
| `js/piano-write.js` | songs of one's own: notes as text, what was played to the beat as notes, a song packed into an address |
| `js/piano-ear.js` | which key was played, heard through the microphone |
| `js/piano-sound.js` | the page's own sounds, made with the Web Audio API |
| `js/piano-draw.js` | what is drawn: notes on a strip or a sheet, the keys, the icons |
| `js/piano-songpage.js` | a song's own page, and its print |
| `js/piano-practice.js` | the practice tab: the repetition, the two games, your notes |
| `js/piano-own.js` | the editor for songs of one's own |
| `js/piano-share.js` | links and files: a song to somebody, everything to another screen |
| `js/piano-family.js` | what a family's devices share of all this, and how two devices' progress is put together |
| `js/piano.js` | the page: the path, the lessons, the microphone, the settings |
| `css/piano.css` | the page's layout, and the paper's |
| `tests/` | the tests |

The files from `piano-songs.js` to `piano-ear.js`, and `piano-family.js`, have no
page in them and run in Node as they are; so does what `piano-draw.js` works out
before it draws, and the beat that `piano-sound.js` makes. The beat has to be
heard by the player and not by the page: its tones lie where the listener does
not listen, and `test-ear.js` sees that no key is heard in it.

The ear uses the guitar tuner's pitch detector, `../gitarr/js/gitarr-pitch.js`.

## Tests

```sh
node piano/tests/test-songs.js     # the notes, the songs, the lessons
node piano/tests/test-game.js      # right and wrong, stars, points
node piano/tests/test-train.js     # what to practise
node piano/tests/test-write.js     # songs of one's own
node piano/tests/test-draw.js      # how notes are set
node piano/tests/test-ear.js       # what the microphone hears
node piano/tests/test-family.js    # what a family's devices share

# These need a server and a headless Chrome:
python3 piano/tests/test-ui.py            # the path, the lessons, the microphone, the screens
python3 piano/tests/test-ui-songs.py      # the songs
python3 piano/tests/test-ui-practice.py   # the practice, and the ways back

# This one a headless Chrome, and starts what it needs
python3 piano/tests/test-family-ui.py     # a family's devices

# This one a server and macOS: the same in the engine of an iPhone and an iPad
python3 piano/tests/test-webkit.py
```

[tests/README.md](tests/README.md) says what each test checks and against what,
and how to start the server and the headless Chrome that the browser tests
drive.

## Licence

Kvot AB's code in this folder is under the MIT licence: see [LICENSE](LICENSE).
Everything the site uses from others is listed in
[THIRD-PARTY-NOTICES.md](../THIRD-PARTY-NOTICES.md).
