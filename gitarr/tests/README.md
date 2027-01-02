# Tests for gitarr.html

Four suites run in Node and need nothing else. Two have the page in a browser:
in headless Chrome, and, on a Mac, in Safari's engine:

    node gitarr/tests/test-ear.js       # what the microphone hears: 145 checks
    node gitarr/tests/test-pitch.js     # what is shown of it, which way a key turns: 58
    node gitarr/tests/test-tunings.js   # the tunings, the names, the settings: 83
    node gitarr/tests/test-tone.js      # the tones the page plays: 14
    python3 gitarr/tests/test-ui.py     # the page: 545
    python3 gitarr/tests/test-webkit.py # the page in Safari's engine: 427

`test-ear.js` takes about half a minute, the other three in Node a few seconds
together, and the page a minute or two in each browser. Each prints a line per
check and exits 0 when all of them pass.

No recording is stored here. What the tests play is made by `synth.js`:

- `pluck()` and `add()` make a string plucked a fifth of the way along: its
  partials, the upper ones dying away faster, stretched by the string's
  stiffness `B`, and the click of the pick. If asked, they add a phone
  microphone's high-pass, hiss, a list of partial weights, and a hand that
  winds the string while it rings (`bend`).
- `room()` makes the noise of a room: still air, a road outside, a fan, the
  mains.
- `knock()` makes a hand set down on the guitar: the lowest sounds of its body,
  each gone in some hundredths of a second, and the click of the knuckle.

The rooms are there because white noise is not enough. A real room is a
hundred times louder at 80 Hz than at 2000, and an ear that never went wrong
in white noise took a fan for an A string. The strings that beat against
themselves, below, are there because a sum of steady partials is not enough
either: with those alone, another string that rang came up by itself on the
screen, and no check saw it.

## test-ear.js

It reads each signal as the page reads the microphone, 33 times a second, and
judges every reading.

- **One string:** the right one within 0.1 cent, at sample rates from 8 to
  192 kHz; within 0.6 cent for a stiff string heard by a phone; and the right
  one still when it is 200 cents out.
- **The octave trap:** a low E with its fundamental gone, with weak odd
  partials or with its third partial the loudest is still a low E, and a high E
  that is nearly a pure tone is still a high E.
- **String after string, all left ringing,** in several tunings and orders:
  each pluck shown within 0.4 s, half of them within 0.2 s, and kept until the
  next, also while two strings beat against each other.
- **A picked string** read against itself from nearly an octave flat to six
  semitones sharp, near the microphone and by a phone, and a string followed all
  the way as it is wound up. And another string than the one picked: once none is
  picked any longer, it is heard as itself.
- **What is not a string:** knocks, claps, a sleeve against the wood, white
  noise, the hum of the mains, a fan, someone talking.
- **Rooms:** soft plucks in each kind of room, a room that gets louder, a chair
  moved, a microphone that sends zeros before it starts, a hum that wavers.
- **Knocks over a string that rings,** where no other string may be shown and
  that one has to come back, and the same string plucked again with other
  partials the strongest.
- **Strings as a guitar has them.** A real string swings in two planes that lie
  a little apart in pitch, so its partials swell and sink with nobody near it.
  Up to four such strings ring, another is plucked over them, and none of the
  others may come up by itself. And strings plucked over others in five
  tunings, with the thump of the guitar's body in the pluck.
- **What rings already when the ear opens,** strings told to be forgotten,
  strings that die away over louder ones.
- **Any note** from E1 to C♯6, other concert pitches, other tunings.

## test-pitch.js

The tracker, which makes a steady display of the ear's readings: another
string takes over at once, a silent one stays on screen for 1.6 s, the median
throws out a wild reading, a string is in tune after 300 ms within the limit,
and its tick goes only when it has been well out for 400 ms. Which way each key
turns, in all 96 cases of string, flat or sharp, left-handed or not, three keys
a side or six in a row, keys reversed or not. And the detector and the gate,
which the piano page listens with: this page no longer uses them, but they live
in the same file.

## test-tunings.js

The twelve tunings against notes and frequencies written out in the test, the
capo and the concert pitch, sharps, flats and H for B, what two strings of the
same letter are called, the warnings about strings that may break, which string
comes next when they are taken in order, and what becomes of stored settings
that are damaged.

## test-tone.js

Each tone, of every tuning's strings and of the notes up to D6, measured sample by
sample: its pitch within 0.1 cent, how loud it is, how it dies away, that neither end clicks, and that the low E can be heard from
a phone's small loudspeaker, which plays little under 200 Hz.

## test-ui.py

Serve the repository and start Chrome first. The ports are 8849 and 9349 unless
`GT_HTTP_PORT` and `GT_CDP_PORT` say otherwise. See that they are free with
`lsof -nP -iTCP:<port> -sTCP:LISTEN`, because other sessions use ports too:

    python3 resources/tests/serve.py 8849
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" \
      --headless=new --remote-debugging-port=9349 --no-first-run \
      --user-data-dir=/tmp/gttest --disable-gpu \
      --mute-audio about:blank

    python3 gitarr/tests/test-ui.py                 # every part
    python3 gitarr/tests/test-ui.py tunings tones   # some of them

`--mute-audio` keeps the strings out of the speakers; the page still hears
them. It needs the Python package `websockets`.

| Part | What it checks |
|---|---|
| `look` | the page as it comes up, the headstock and the logo carved into it, dark mode, reduced motion |
| `tune` | every string flat and sharp: which key lights, which way its arrows go, the words, the colours, the trace, the ticks and the banner, and what a screen reader is told |
| `choose` | one string picked, a wrong string plucked, a new string far too slack, the strings taken in order, also from one that is in tune already |
| `tunings` | the dialog with the tunings, one's own, the capo, the concert pitch |
| `ring` | the ring of twelve notes |
| `tones` | the tones and the chime, and that the page does not listen to its own sound |
| `keys` | the keyboard, and that it always stands on something |
| `settings` | what each setting does, that it is kept, and that two tabs leave each other's settings alone |
| `help` | the help and its table of strings |
| `microphone` | Starta, Stoppa, the page hidden and shown, a silent microphone, one that is unplugged, muted or falls silent, a browser's question that nobody answers, a choice of two |
| `refused` | a microphone that is refused, missing or busy |
| `played` | strings through the real audio path, and a microphone that hears no guitar |
| `phones`, `tablets` | everything on one screen at the sizes a page really gets, with the longest texts, and nothing that jumps when the words change |
| `small` | windows lower than they are wide and narrower than most phones on their side: nothing slides sideways, every button can be reached; and the page's name whole at every width, with larger letters too |
| `offline` | the copy that answers when there is no network, and how it is renewed |

Each part has a browser context of its own, so three run side by side
(`GT_AT_ONCE` for another number). Nothing is given a length of time to happen
in: the page is asked until the thing is so, for a minute at most (`GT_LIMIT`,
in seconds). `GT_SHOTS=<folder>` saves screenshots. `GT_SITE=<folder>` says
which files the part `offline` serves, when what is tested is a copy of the
page.

Sound reaches the page in three ways:

- `GT.test.run(samples, rate, clock)` and `GT.test.feed()` have the page's own
  code read samples on a clock of the test's, for the many cases.
- `GT.test.play(samples, rate, loop)` plays them through the real audio path in
  place of the microphone.
- A trusted click on Starta, with `getUserMedia` answering with a real
  `MediaStream`. Chrome's own fake microphone is no use: in headless Chrome on
  macOS `getUserMedia` never settles, with or without a WAV file, though the
  permission is granted and the page has the focus.

One thing is left out: Escape in an open dialog, because an Escape sent over
the debugging protocol hangs headless Chrome while a dialog is open.

## test-webkit.py

Every browser on an iPhone or an iPad has Safari's engine, and it differs from
Chrome's where it matters here. A sound context closed within moments of its
start runs on, and no check in Chrome could have seen it.

This test needs the same server, a Mac and `swiftc` (Xcode's command line
tools), but no Chrome. `webkit-page.swift`, which it builds, holds the page in a
`WKWebView` outside every screen and does what the test tells it. The parts are
those of `test-ui.py`, at the same sizes, and one of its own:

| Part | What it checks |
|---|---|
| `engine` | the ear reads six strings as it does in Node, the page plays the right tone, a refused microphone is told of |
| `look`, `tune`, `choose`, `tunings`, `ring`, `keys`, `settings`, `help`, `refused`, `phones`, `tablets`, `small` | the same as in Chrome |

`tones`, `microphone`, `played` and `offline` stay with Chrome: they need sound,
or a service worker, which a `WKWebView` does not have.

**No sound may come out.** Safari's engine has no switch for that, and a script
that runs in the page counts as a press, after which a page may play. So the way
out for sound is shut before the page's first script, and the test ends the page
if it ever finds it open.

Presses and keys are events made by a script. A Mac has no touch screen, so
where the styles ask for one the test answers yes at a phone's or a tablet's
size, and it hides the scrollbars, which take no room there.
