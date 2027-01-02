# Tests for piano.html (Pianoskolan)

Twelve suites. Seven run in Node and need nothing else:

    node piano/tests/test-songs.js    # the notes, the songs, the 162 lessons and the way through them
    node piano/tests/test-game.js     # right and wrong, stars, points, days in a row, two stores joined
    node piano/tests/test-train.js    # what to practise: the repetition, the games' notes, the ladder, the hard places
    node piano/tests/test-write.js    # songs of one's own: notes as text, played in to the beat, packed into an address
    node piano/tests/test-draw.js     # how notes are set: signs, the room they take, lines, the size in a box
    node piano/tests/test-ear.js      # what the microphone hears
    node piano/tests/test-family.js   # what a family's devices share, and how two of them are put together

Three drive the page in headless Chrome:

    python3 resources/tests/serve.py 8851
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" \
      --headless=new --remote-debugging-port=9351 --no-first-run \
      --user-data-dir=/tmp/pntest --disable-gpu \
      --autoplay-policy=no-user-gesture-required --mute-audio about:blank

    python3 piano/tests/test-ui.py            # the path, the lessons, the settings, the microphone, the screens
    python3 piano/tests/test-ui-songs.py      # a song's page, played in time and up the ladder, one's own, shared
    python3 piano/tests/test-ui-practice.py   # the units, the repetition, the games, Back, what is quiet when

Each takes the names of its parts, to run only those (`test-ui-songs.py own
share`); so does `test-ear.js`, the slowest in Node (`melody`, `every`, `tuning`,
`quiet`, `beat`, `others`). The parts need nothing of one another, so they can run at the same
time, each in a Chrome of its own: its own port and `--user-data-dir`, since
what the page keeps is shared by the tabs of one browser. What the three have
in common - the driver, and the ways of a pupil at the page - is in `page.py`,
which waits until a thing is so and gives nothing a length of time to happen in.
What a check reads of the progress there (`state()`, `KEPT`) is what the page
has saved, not what it holds: what is no longer saved is noticed.

`--mute-audio` keeps the melodies the suite plays out of the speakers; the
page still hears them.

The eleventh runs the same parts, all but those that need something of Chrome
alone, in the engine of an iPhone's and an iPad's browser, on macOS with
Xcode's command line tools; it needs the server but no Chrome:

    python3 piano/tests/test-webkit.py               # all of them
    python3 piano/tests/test-webkit.py own engine    # only these

That engine has no switch for silence, so `webkit-page.swift`, the program
that holds the page, shuts every page's way out for sound before the page's
own scripts run, and the test ends a page that could sound. Whoever changes
it: nothing a test does may be heard.

Check the ports first (`lsof -nP -iTCP:8851 -sTCP:LISTEN`, and 9351): other
sessions use ports too. `PN_HTTP_PORT` and `PN_CDP_PORT` choose others, and
`PN_SHOTS=<folder>` saves screenshots.

The twelfth has a family's devices in a headless Chrome without sound. It starts
what it needs on free ports and stops it again:

    python3 piano/tests/test-family-ui.py                # all of it, about a minute
    python3 piano/tests/test-family-ui.py editor tabs    # only these

[`family/tests/README.md`](../../family/tests/README.md) says how to run it in
Safari's engine, and how to have pictures of it.

## A family's devices

`test-family.js` has the page's store and the family link's own way of bringing
devices in step (`family/js/family-sync.js`), and no page:

- **What goes and what stays.** What has been done, the settings and the songs
  somebody has written go; the sounds, the microphone, how the piano is tuned
  and how loud it is heard stay.
- **Both have played:** the points, the notes and how often a lesson was done are
  added up, the better of two records stays, and the days in a row are those of
  both, also where neither device knew of the whole row. The day's repetition
  counts once a day. A clock that was ahead for a while ends no row.
- **The first meeting,** where it is not known what the two have from one
  another: nothing is counted twice.
- **Begun from the beginning,** on one device or on both, while somebody goes on
  playing; an earlier day brought back; a browser that has lost what it kept, an
  older copy, a file: they take nothing away.
- **The songs** are the family's: one that is taken away is gone everywhere, one
  that two have changed is there in both versions, and more than a page has room
  for are the same ones everywhere.
- **Somebody else plays here:** theirs is what they have done, the songs and what
  the device knows of its piano stay.
- Rubbish, and what a newer version of the page has put there; and three devices
  that do things at random and lose answers end with the same, every point
  counted once (`family/tests/adapter.js`). `test-family.js 150 7` runs 150
  rounds from the seed 7.

`test-family-ui.py` has two or three devices at the page itself, each with a
storage of its own:

| Part | What it does |
|---|---|
| `without` | where there is no server the page is what it was; where there is one, nobody is asked before somebody joins; where a file of the family link does not come, the rest of the page goes on |
| `together` | a parent writes a song on a computer, a child plays it on a tablet, and the parent sees how it went |
| `both` | the same child on two devices that do not hear of one another |
| `playing` | a lesson, a song that is heard or written, a question, a finger that is down: nothing changes meanwhile, and what somebody has walked away from holds nothing up |
| `editor` | a song that is changed or taken away somewhere else while it is written, and drafts of it |
| `removing` | begun from the beginning, where it is shared and where it is not |
| `copies` | a link and a file take nothing away, and have nobody's mark |
| `tabs` | two tabs of one device, one of them in the middle of a lesson or a song; a tab that nobody has told; a browser with no room left |
| `turned` | a tab has slept while another said that somebody else plays here: what is done in it then is not counted as theirs, but a song that is written there is the family's all the same, and the sounds and the microphone are the device's |
| `by_itself` | what came while the page was out of sight is there when it is looked at again, and what is looked at stays where it was |
| `links` | an invitation or a song opened in the middle of a lesson, and the browser's Back after it |
| `persons` | whose it is that lies here is asked once; a device that does not share |
| `readable` | the section in the settings and the family's dialog, every text measured in light and dark, on a computer and on a phone |

## What the tests can and cannot say about the microphone

No test has a piano. `synth.js` makes piano-like notes - stiff strings, the
hammer's thump, the damper, a phone's thin microphone, room noise, a piano out
of tune, strings not quite in unison, the pedal - and the listener is tested
on those, in Node a reading at a time and in the browser through the page's
real audio path (`PN.test.play`). That shows the logic holds; how it does on
a real piano in a real room is for somebody with a piano to say. If notes are
missed or doubled there, the numbers to look at are `EAR` in
`piano/js/piano-ear.js`, and a recording of the piano fed through
`test-ear.js`'s `listen()` will show which of them it is.

No test has a phone or a tablet either. Their engine is tried, by
`test-webkit.py`, but on a Mac, with presses made by a script and without a
microphone or a sound: how the page takes a finger, the ring switch, a call
coming in is not. Chrome is given the size of six
screens (`SCREENS` in `page.py`): the parts `phones` in `test-ui.py` and
`small` in the other two see that what is needed fits on each, that nothing
said over the notes is cut off, and that the notes can be read and the keys
pressed. The microphone in `test-ui.py` is a
stream made in the page (a faint hiss, or exact zeros for a microphone that
gives nothing) whose track says what rate it has, so the tests show what the
page does with what it is given: it listens in a context of its own at the
microphone's rate, starts a stopped context again, and tries once more and
then says so when nothing comes in. What a real device gives - its rate,
what the browser does to the sound, how loud a piano is there - only the
device can show: *Testa mikrofonen* in the page's settings shows it, with a
line of technical detail to read out.

The page's own sounds reach the microphone too. `test-ear.js beat` mixes the
beat into the sound of a piano, and has it alone: no key is heard in it, and
none that is played is lost. `beat` in `test-ui.py` sends all that the page
sounds back into its microphone, as from a loudspeaker beside it, with nobody
at the piano.

## When nobody is there

Parts of `test-ui.py` and `test-ui-practice.py` are about what the page does
by itself:

- `late`: a note that the microphone tells of when its time is over counts, if
  it was struck in time.
- `cable`: a piano that is heard both by its cable and by the microphone counts
  once.
- `idle`: the microphone is closed after a while without a piano, in a lesson
  too, and a press opens it again (`PN.test.idle(ms)` makes the while short).
- `cards`: the cards of a lesson on the smallest phones, upright and on their
  side: nothing touches, is cut off or cannot be reached.
- `quiet`: a page that is put away, or that asks something, goes on with
  nothing until somebody is back.

## The melodies

Each song's text in `piano-songs.js` was checked against published notation
(named in a comment beside it), and `test-songs.js` pins how each begins and
ends, so that a slip of the hand in a song's text is caught.
