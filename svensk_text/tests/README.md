# Tests for svensk_text.html

Six of them. Five are plain Node and take about a second each; the sixth is the
page in a headless Chrome:

- `test-core.js`: the text, on its way to the translator and back (`svensk_text-core.js`).
- `test-shorter.js`: the shorter wordings (`svensk_text-shorter.js`).
- `test-work.js`: what is done to the list of subtitles (`svensk_text-work.js`).
- `test-film.js`: the subtitles inside a film (`svensk_text-film.js`).
- `test-ui-files.js`: the page's own files (`svensk_text-ui-core.js` to `svensk_text-ui.js`) read against the rules they share.
- `test-ui.py`: the page, with real keys and a real mouse. `driver.py` is its hands and eyes.

```sh
node svensk_text/tests/test-core.js
node svensk_text/tests/test-shorter.js
node svensk_text/tests/test-work.js
node svensk_text/tests/test-film.js
node svensk_text/tests/test-ui-files.js
python3 svensk_text/tests/test-ui.py [part ...]
```

Each exits 0 when every check passes. None needs a translator: the text is
tried on what translate.google.com returned for the sample scene
(`SAMPLE_GOOGLE` in the core), and the page is given a stand-in for Chrome's
translator.

## test-core.js

210 checks:

- **Files are read** as .srt, .vtt, .ass or .ssa, in UTF-8, UTF-16 or
  Windows-1252, with CRLF, a BOM, a missing blank line, cue settings, voices
  and coordinates. Of an .ass file the text, the italics and the place are
  kept, not what is drawn or a comment. A position tag and italics over a whole
  subtitle are kept aside and put back. Captions that roll, as YouTube's
  automatic ones and those of live television do, have each line once.
- **What subtitles for the deaf carry is left out:** [sounds], (SIGHS) and
  speaker labels, ALL-CAPS ones and those a file uses three times or more,
  inside italics and dialogue too, but not a clock time or a lone "I:".
- **So are adverts, and lines about who made the subtitles,** and nothing that
  somebody says. The rule was tried by hand on Tatoeba's 2,043,615 English
  sentences too: it takes 24 of them, each with a web address in it.
- **A file all in capitals is put in ordinary letters:** a capital where a
  sentence begins, for "I", for what is said letter by letter, for a label and
  for a name that a label or a title gives away. The sample in capitals comes
  back as it was but for its other names.
- **The English is made ready:** hesitations, stutters and the fillers "you
  know", "I mean", "like" and "well" out, and nothing that only looks like them
  ("Do you know what I mean?", "Her umbrella").
- **Sentences are joined** over subtitles when one goes on into the next, and
  not across a full stop, a pause of three seconds or a new speaker. A name on
  its own ("Will!", "Dr. Patel?") is never sent to the translator.
- **The Swedish is put back:** one sentence divided over its subtitles where
  Google itself breaks it, lines broken bottom-heavy within 42 characters,
  never after a preposition or between a number and what it counts; the
  phrasebook; and the mending of the usual slips (an apology as "Förlåt",
  eventually, billion, miles to kilometres in figures or in words, "min Gud",
  numbers two to ten in words but not times or dates, mr and dr).
- **A name taken for a word** ("Red" as "Röd") is found by how the rest of the
  film treats it, and put back where it is sure which word it was.
- **When each subtitle comes and goes:** one too fast to read stays into the
  pause after it, for a second at most, or borrows up to a quarter of a second
  from the one beside it. Tried on 6,000 made-up ones: none moved too far, over
  another, or left with too little for having lent.
- **Every subtitle is checked:** the reading speed, a line too long, English
  left as it was, an open italics tag, a lost number, a wrong clock time and a
  right one as digits or as Swedish says it ("halv fyra" for 3:30), a measure
  left in feet, a name gone, a time too long or too short.
- **The sample from start to end:** 23 subtitles, the seven Google left too
  long marked, and the file saved in each of its forms.

## test-shorter.js

170 checks. Every rule that takes something out or puts a shorter word in has
at least one example that only it satisfies, and every example is some rule's,
so a rule added without one, or one that no longer does what its example says,
is a failed check. After them, what no rule may do, on the sample and on lines
written to tempt it: drop a denial or a swear word, take a word a denial stands
before, turn a statement into a question, leave a sentence without its capital
or a blank before a comma. Then the search: the cheapest step first, a name
only where a "ju" was not enough, and what cannot be made to fit as short as it
gets, and said to be.

## test-work.js

60 checks: a step taken back and made again leaves the list exactly as it was;
the times moved, stretched and fitted to two places in the film; two subtitles
joined, as one or as two speakers, and one split, each split joined again to
what it was; a Swedish file laid beside the English by its times; and which
language a text is in.

## test-film.js

46 checks, on two kinds of files. Four are in `fixtures/`, test pictures and
silence with subtitles of our own text, which `fixtures/make-films.py` made
with FFmpeg (it is not needed to run the tests). Others are written by the test
itself, byte by byte, for what FFmpeg does not write: tracks packed with zlib
or with a header taken off each block, an index as mkvmerge writes it, clusters
that do not say how long they are, an edit list, and files that are cut short
or damaged, each of which must be read as far as it goes or refused in words.
How much of a big film is read is measured on one that is mostly not there.

Not tried: files that mkvmerge itself has written, since it is not on the
computer the tests were written on.

## test-ui-files.js

14 checks. Nothing is run: the page's eight files are read, and checked to load
in the order `svensk_text-ui-core.js` lists them, to take from one another only
what is given, to use no name that nobody declares, and to register each action
the page asks for, once. The checks themselves are
`../../resources/tests/ui-files.js`, which rtm.html's, ensdf.html's and
zoterify.html's files are checked by too, and which says what it looks for.

## test-ui.py

559 checks in twenty-six parts, each in a window of its own, four at a time;
half a minute or so on a computer at rest. `python3 test-ui.py run film` does
those two alone; the top of the file lists the parts.

It needs the `websockets` package, the repository served and Chrome started.
The ports are 8851 and 9351 unless `ST_HTTP_PORT` and `ST_CDP_PORT` say
otherwise. Check them with `lsof -nP -iTCP:<port> -sTCP:LISTEN` first, because
other sessions use ports too:

```sh
python3 resources/tests/serve.py 8851
"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" \
  --headless=new --remote-debugging-port=9351 --no-first-run --mute-audio \
  --disable-backgrounding-occluded-windows --disable-renderer-backgrounding \
  --user-data-dir=/tmp/sttest about:blank
```

`--mute-audio` because the films are played. The two switches after it because
the windows lie over one another: Chrome takes a covered one for one that nobody
sees, and gives it no frames and little of the processor, so that a film in it
does not play and the list does not follow.

The page gets three stand-ins, so that nothing of the test's leaves it. Chrome's
translator answers "SV " and the English, or Google's own answer to the sample,
or what a check wants said; it can be told to keep its answers until later, to
fail, and to give nothing. The files saved and the text copied are kept for the
test to read, and the clipboard can be told to refuse. In the part `behind`
another stands in for the open model.

Three things to know before changing it:

- **It waits for a thing to be so, never for a time to pass.** `sees` and `need`
  ask the page until it is, for twenty seconds at most (`ST_WAIT`), and three
  times that for a page to load. What is so only for a moment, a subtitle being
  played, is written down by the page and read afterwards. `ST_SLOW=4` slows the
  page's own thread four times, to try the waits.
- **A press is a press:** `click` waits until the control stands still and is
  what the pointer reaches there, so a button under something else fails.
- **An error a button's handler throws** counts as a script error. The site's
  dispatcher catches it and only logs it.

### Faults put in on purpose

A test proves something only if it fails when the page is wrong. So faults were
put into copies of the page, one at a time, and the tests run on each: 173 in
the four files without a page in them and 162 in the page itself. All are
noticed but three, in the first four files, which change nothing that can be
seen.

The tests were not that good at first: they missed 14 of the first 125 faults in
those four files, and 31 of the first 113 in the page. Two of the 31 were in
lines that did nothing, which were taken out, and one changed nothing that can
be seen. Checks were written for the others.

## What the tests cannot say

- **How good the Swedish is.** The stand-in does not translate. Google's own
  translator was tried through the page by hand, in headless Chrome 159 on macOS,
  which fetches the model as an ordinary Chrome does: the 799 subtitles of an
  old film took 15 seconds, and 175 of them needed a look, nearly all to be
  shortened.
- **The open model** in the page: it is fetched from its publisher the first
  time it is chosen, some 105 MB, and is not fetched by the tests. Tried through
  the page by hand it translated 40 subtitles in 5 to 11 seconds.
- **Safari and Firefox, real phones, and a screen reader.** The phone's layout is
  tried in Chrome at three sizes, with touch.
