# Gitarrstämmare

Tune a guitar with the microphone of a phone or a computer. The page hears
which string you pluck, also while the others ring on, and shows on the
headstock which tuning peg to turn, and which way. The page is in Swedish.

- **Tunings:** standard and eleven others (drop D, DADGAD, open G, half a tone
  down and so on), one of your own, set string by string, a capo, and another
  concert pitch than A = 440 Hz.
- **The guitar:** three pegs a side or six in a row, right- or left-handed, and
  pegs that turn the other way.
- **Hands on the guitar:** the strings can be taken one after the other, the
  page going on by itself when one is in tune, and a chime can say when.
- **By ear:** the page plays the tone of a string.
- **Any note:** in place of the headstock a ring of the twelve notes shows
  whichever note is played, for a fretted note or another instrument.
- **Without a connection:** once opened, the page works where there is no
  network.

The sound is analysed in the browser. Nothing is recorded or sent anywhere.

**Page:** [`gitarr.html`](../gitarr.html) · **On the web:** <https://kvotab.se/gitarr.html>

## Running it

`gitarr.html` stays at the top of the repository, so that its address on the
site does not change. It loads its own files from this folder and the site's
shared ones from `resources/` and `vendors/`. To run it from a copy of the
repository, serve the repository's top folder:

```sh
python3 resources/tests/serve.py 8000
```

and open <http://127.0.0.1:8000/gitarr.html>.

The browser asks for the microphone; it allows it on `127.0.0.1` and
`localhost` as on the site.

### Only this tool

To fetch this tool without the rest of the repository:

```sh
git clone --depth 1 --filter=blob:none --sparse https://github.com/kvotab/kvotab.github.io.git
cd kvotab.github.io
git sparse-checkout set gitarr resources vendors
```

That fetches this folder and the site's shared `resources/` and `vendors/`, with
the pages at the top of the repository but not the history (drop `--depth 1` to
have it). Serve it as above. The other pages come along, but each needs its own
folder.

## What is in this folder

| Path | What it is |
|---|---|
| `js/gitarr-ear.js` | the ear: which string was just plucked, and how far out it is, while others ring |
| `js/gitarr-pitch.js` | what is shown of the ear's readings, when a string counts as in tune, and which way a peg turns; and the pitch detector that the piano page listens with |
| `js/gitarr-tunings.js` | the tunings, the capo and the concert pitch, what the strings are called, and the settings |
| `js/gitarr-tone.js` | the tones the page plays: a plucked string and the chime |
| `js/gitarr-head.js` | the drawing: the headstocks with their arrows, and the ring of notes |
| `js/gitarr.js` | the page: the microphone, the loop that turns what is heard into the peg to turn, the dialogs |
| `css/gitarr.css` | the page's layout |
| `tests/` | the tests, which hear plucked strings made by `tests/synth.js` |

The first four have no page in them and run in Node as they are.

One file is at the top of the repository, beside the page, because a service
worker reaches only addresses at or under its own place:
[`gitarr-sw.js`](../gitarr-sw.js) keeps the copy that answers when there is no
network. It is registered for the addresses that begin with `/gitarr` and no
others.

The piano page uses `js/gitarr-pitch.js` too.

## How it hears a string among others

A pitch detector looks for the one period of a sound, and a guitar that is
being tuned rarely has one: an A that rings under a D repeats best at the low D
beneath them both, which is nearest the low E. The ear asks what is new
instead. At a pluck it keeps the spectrum from just before, and what has grown
since then is the string just plucked. Its fundamental is the one whose
multiples explain that growth best, and from then on only that string's
partials are followed, until something else is plucked or it has died away.

Not all that grows is a pluck. Two strings that share a partial beat against
each other, and one string beats against itself, for it swings in two planes
that lie a little apart in pitch. So a pluck counts only when its loudest
partial is clearly louder than it has been in the last few seconds.

A string picked on the headstock, or the one whose turn it is, is measured
against its own note, from an octave under it, as a new string can be, to seven
semitones over.

A room is never silent, and its noise is a hundred times louder at 80 Hz than
at 2000. The ear learns it as it goes, band by band, and a partial is one that
stands clear of the noise where it lies. Three sounds that are no strings have
partials like a string's, and are known by what becomes of them: the hum of the
mains or a fan does not die away, a knock on the guitar's body is gone in a
tenth of a second, and a voice slides from one pitch to the next.

What it can miss is a string plucked very softly while louder ones ring, or in
a loud room. The comments in `js/gitarr-ear.js` have the rest.

## Tests

```sh
node gitarr/tests/test-ear.js       # what the microphone hears
node gitarr/tests/test-pitch.js     # what is shown of it, and which way a peg turns
node gitarr/tests/test-tunings.js   # the tunings, the names, the settings
node gitarr/tests/test-tone.js      # the tones the page plays
python3 gitarr/tests/test-ui.py     # the page: needs a server and a headless Chrome
python3 gitarr/tests/test-webkit.py # the page in Safari's engine: needs a server and a Mac
```

[tests/README.md](tests/README.md) says what each test checks and against what,
and how to start the server and the headless Chrome that the first of the two
browser tests drives.

## Licence

Kvot AB's code in this folder is under the MIT licence: see [LICENSE](LICENSE).
Everything the site uses from others is listed in
[THIRD-PARTY-NOTICES.md](../THIRD-PARTY-NOTICES.md).
