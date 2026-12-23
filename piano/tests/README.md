# Tests for piano.html (Pianoskolan)

Ten suites. Six run in Node and need nothing else:

    node piano/tests/test-songs.js    # the notes, the songs, the 92 lessons
    node piano/tests/test-game.js     # right and wrong, stars, points, days in a row, two stores joined
    node piano/tests/test-train.js    # what to practise: the repetition, the games' notes, the ladder, the hard places
    node piano/tests/test-write.js    # songs of one's own: notes as text, played in to the beat, packed into an address
    node piano/tests/test-draw.js     # how notes are set: signs, the room they take, lines, the size in a box
    node piano/tests/test-ear.js      # what the microphone hears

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
share`). The parts need nothing of one another, so they can run at the same
time, each in a Chrome of its own: its own port and `--user-data-dir`, since
what the page keeps is shared by the tabs of one browser. What the three have
in common - the driver, and the ways of a pupil at the page - is in `page.py`,
which waits until a thing is so and gives nothing a length of time to happen in.
What a check reads of the progress there (`state()`, `KEPT`) is what the page
has saved, not what it holds: what is no longer saved is noticed.

`--mute-audio` keeps the melodies the suite plays out of the speakers; the
page still hears them.

The tenth runs the same parts, all but those that need something of Chrome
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

## The melodies

Each song's text in `piano-songs.js` was checked against published notation
(named in a comment beside it), and `test-songs.js` pins how each begins and
ends, so that a slip of the hand in a song's text is caught.
