# Tests for winnetkakort.html

Six files in Node, for the rules that have no page in them, four in headless
Chrome, for the page, its looks and a family's devices, and one that puts the
page in Safari's engine. `driver.py` is what these last share, but for the
family's devices, which have a driver of their own.

## In Node

    for t in sets plan own keep paper family; do node winnetkakort/tests/test-$t.js; done

No page and no browser, a second or so each. Each exits 0 when all its checks
pass.

### test-sets.js

66 checks. It checks that:

- **The piles hold what their names say.** Lilla plus is the 45 sums of 1–9 up
  to 10 and stora plus the 36 from 11. Lilla and stora minus mirror them, and
  the two piles with a two-digit number have every pair of ones that crosses a
  ten, once. A table is ten cards. No pile holds a fact twice.
- **Every answer is right.** Every operation is recomputed. The text cards
  (dubbelt, procent, bråk, kvadratrötter) are spot-checked. The amounts in the
  piles of units are worked out from the definitions, which the test has of its
  own. The tiopotenser come out exact in spite of floating point (0,05 · 100 is
  5, not 5.000000000000001).
- **The question forms** put the blank where they say, and "Saknat tal" never
  asks for the result.
- **The progress grids find every cell:** plus and minus 9 × 9, gånger
  10 × 10, delat 9 × 10.
- **Typed answers are read as a Swedish child writes them:** decimal comma,
  hyphen, dash or true minus sign, spaces in 4 500, a trailing %.
- **No hint gives its answer away.** A hint may repeat a number the question
  shows (5² = ? may say 5 · 5), but never the hidden answer. This found real
  cases: 100 − 90 said "10 tiotal", 2 · 5 said "· 10" and 95 + ? = 100 said
  "+ 5". Add a pile and this check covers its hints too.
- **What a hint says is true.** Every sum written out in one is reckoned again,
  and what a number is taken apart into is put together again: in the piles, in
  the doubles and halves of every number up to 999, and in some 30,000 sums
  somebody might write in a pile of their own.
- **The way through the piles:** each is a step on its group's path, once, or
  gathered from those that are.

### test-plan.js

63 checks of the rules about days:

- A day is the day where the child is, and the weeks have the numbers of a
  Swedish calendar, over New Year and the change to summer time.
- A card that is known comes back after 2, 7, 21 and 60 days and only climbs a
  step when it has waited its time; a miss puts it back to the start.
- The day's round: the missed first, the latest of them foremost; those on
  their way; the due, the longest over their time first; and new ones from the
  pile one is at, unless half the round is cards one cannot do yet.
- Which pile is next, and which one somebody was at, from the records alone.
- The diary: days in a row, the longest row, how much a day was, whole weeks.

### test-own.js

38 checks of the piles one writes oneself:

- What a line becomes: sums however their signs are written, a number left out,
  spans (6–9 · 6–9), parts, percentages, doubles, halves, squares, roots, and
  any question whose answer is a number.
- What is refused, and the reason in words: a wrong answer, what does not come
  out even, division by nought, what is too long, too large or too many.
- Every sum of two numbers up to 20, and a spread of larger ones, comes out
  right in every form, with no hint that tells and no picture without a size.
- The link that carries a pile gives it back letter for letter, and one that is
  cut short, changed or something else gives nothing.

### test-keep.js

40 checks of what is kept:

- A store is right in every field whatever was read: nothing, rubbish, or what
  an older version of the page kept, whose people keep their records, looks and
  settings.
- The file with everybody's progress, read into a browser with none and into
  one with some: the same name is the same person, of two records the one
  answered last counts, and the same file twice changes nothing.
- A name that is cut short is the same when it is read again.

### test-paper.js

27 checks of what is printed and drawn: every answer is behind its own
question when the sheet is turned over, a page of problems and its key agree,
a diploma says no more than there is, a name is text whatever is in it, and the
pictures of the hints have the dots they should.

### test-family.js

68 checks of what a family's devices share, with the family link's own way of
bringing them in step (`family/js/family-sync.js`) and no page:

- **What goes and what stays.** Progress, settings, looks and piles go; who is
  practising, what is folded, the sounds and the key pad stay. Nor does somebody
  go whom the page has made up itself and nobody has practised as.
- **Two devices that meet:** the same name is the same person and the same pile
  the same pile; everybody has the best of both. What somebody has chosen stands
  where the other has only what the page began with. Nobody is stopped by what is
  no person or no pile, and nobody goes, however many they are.
- **A card answered on both** counts all the answers, also when it was new to
  both, and stands where the last one put it. Days are added up; bests are the
  best. What one device has from a file of the other's is not counted twice.
- **A round that was left** is on the others too, also when its device has just
  joined. Of two it is the later day's, and of one day the one that had come
  further. That it is over is no loss: an earlier day does not bring it back.
- **What is removed is removed everywhere,** and only what somebody has removed:
  not what a file, an old copy or a new device lacks.
- **An earlier day that is brought back** gives what has been taken away since,
  and leaves what is here as it is; a line that has been put right does not come
  back beside the right one.
- **Whoever is called Jag** becomes the one who uses the device, once that is
  known, and what they have done goes with them.
- Three devices that do things at random, lose answers and are given rubbish end
  with the same (`family/tests/adapter.js`): `test-family.js 150 7` runs 150
  rounds from the seed 7.

## In Chrome

Serve the repository and start Chrome first. The ports are 8847 and 9347 unless
`WK_HTTP_PORT` and `WK_CDP_PORT` say otherwise. Check them with
`lsof -nP -iTCP:<port> -sTCP:LISTEN` first, because other sessions use ports
too. `--mute-audio` keeps the page's sounds out of the room. The last three
flags keep the pages in sight when the display goes to sleep: a round pauses by
itself when its page is out of sight, and the test would wait in vain.

    python3 resources/tests/serve.py 8847
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" \
      --headless=new --remote-debugging-port=9347 --no-first-run --mute-audio \
      --user-data-dir=/tmp/wktest --disable-gpu \
      --disable-backgrounding-occluded-windows --disable-renderer-backgrounding \
      --disable-features=MacWebContentsOcclusion,CalculateNativeWinOcclusion \
      about:blank

    python3 winnetkakort/tests/test-ui.py
    python3 winnetkakort/tests/test-ui-more.py
    python3 winnetkakort/tests/test-looks.py

Each test is a number of parts, and each part has a tab and a storage of its
own, so four run at a time (`WK_AT_ONCE`) and any of them runs alone:

    python3 winnetkakort/tests/test-ui.py phones sound

Answers are typed, and Enter, Space and the arrow keys pressed, as trusted CDP
key events, not set from script; so are the clicks and the taps that matter.
Nothing is given a length of time to happen in: the page is asked until the
thing is so, for at least `WK_PATIENCE` seconds (20). The page's own clock runs
at a tenth of its pace, so that a machine at work never makes a quick answer a
slow one, and the test moves it on where time is what is tested.
`WK_SLOWED=6` makes the page six times slower, to see that nothing depends on
speed. `WK_SHOTS=<folder>` saves screenshots and the printed pages.

The page exposes `WK.inspect()` for these tests: the current round, the status
of a fact, and a copy of the store. It is read-only.

### test-ui.py

228 checks in 13 parts: the page played the way a child plays it.

- **rounds:** ten cards all right, the record kept, each fact stored, the tile
  and the tables updated. A wrong answer waits, with Nästa kort focused, shows
  up in "Mina svåra kort", becomes "på gång" after one right answer and "kan"
  after two. "Öva på de 2 korten igen", until the Öva mer pile is empty.
- **slow:** the hint and a slow answer both send a right answer to Öva mer, and
  with no time limit there is no timer bar.
- **answers:** whole piles typed: bråk and procent with a decimal comma,
  negative numbers with a hyphen and with the true minus sign, the tiopotenser.
  A large pile starts with the facts missed before.
- **forms:** "Saknat tal", the × ÷ signs, and Vänd kortet: Space turns the
  card, →, ←, K, Ö and a tap on a pile sort it, and Kan is off once the hint
  has been used.
- **pad:** the key pad, with `inputmode="none"` so no system keyboard covers
  it. Settings survive a reload.
- **people:** add, switch, call somebody something else, remove and start over,
  the last two after asking twice. A name that is being written is not given to
  whoever is chosen meanwhile.
  Printing: 21 cards give two sheets, each with a front and a mirrored back,
  and `Page.printToPDF` gives four A4 pages. No more come from an iPhone, which
  has papers of its own whatever a page asks for (497.5 × 705 points of an A4,
  and now and then 514 × 655, as if they were American), and leaves out a line
  thinner than a pixel.
- **storage:** what is not ours: broken JSON, markup in names and questions
  (shown as text), unknown settings, a `__proto__` fact key. And the dark
  theme.
- **window:** the button hides the site's header, footer and menu, and the page
  then fills the window. The page bar shows the kvot mark (linking to the home
  page), the title and a theme switch that works like the footer's. A reload
  keeps the full window, applied in the page's head before first paint. The
  button in the practice bar brings the chrome back without stopping the round.
- **phones, small:** phones never show the header and footer, and have no
  button. The sizes are what a page really gets once the browser's own bars
  have taken their share, all with touch emulation so the key pad appears by
  itself: an iPhone 13 in Safari (390 × 664 upright, 844 × 340 on its side), an
  iPhone SE (375 × 548 and 667 × 325) and a small Android phone in Chrome
  (360 × 560). At each size:
  - no tap can zoom the page: its fields are 16 px (an iPhone zooms into
    anything smaller and stays zoomed), and a double tap does nothing;
  - the page itself cannot move: the document is pinned, and the content
    scrolls up and down only, without carrying on into the page;
  - the card and the key pad fit with nothing to scroll either way, the card at
    3:2 and at least 150 px tall, its sum on one line;
  - with the hint open all of that still holds, and the card is at most 30 %
    smaller.

  A tablet (820 × 1180) keeps the chrome and the button.
- **motion:** with reduced motion the next card comes at once.
- **levels:** every sound is rendered silently offline and measured, so nobody
  has to listen. Each must be audible without clipping (peak between 0.08 and
  0.9) and short. Wrong must be gentler than right, the card's own sounds and
  the hint quieter than the chime, and the fanfares must grow from done to
  all-in-Kan to record.
- **sound:** sounds are off at first, and no audio exists until they are on.
  They are switched on with a real mouse click (`page.click`, which counts as a
  user gesture where `element.click()` would not). A right answer swishes,
  chimes and taps, a wrong one says uh-oh, the hint bubbles, a finished pile
  plays its fanfare. After a reload they are still on, and wait for the first
  tap.

### test-ui-more.py

544 checks in 31 parts, what the page does around the round itself:

- **today, goal, path:** the day's round and what it is made of, the seven
  days, the goal and the days in a row; the pile that is next, and the star of
  one that sits.
- **choose, folding:** several piles chosen, each card counted once; groups
  that fold and stay so for the one who folded them; and coming back from a
  round, which begins at its own top, to the same place in the list.
- **pause:** by its button, Esc, P, and by itself when the page is out of
  sight; ten minutes later the clock is where it was.
- **tabs, memory:** two tabs with the same storage lose nothing of each
  other's; and where nothing can be stored, what is in memory stays.
- **later, altered:** a round left in the middle and gone on with after a
  reload, its cards, piles and time as they were, also when a pile of one's own
  has been changed or removed since.
- **minute:** the round of one minute, its record, and a pile whose cards leave
  it as they are answered.
- **by_itself:** the card that turns when the answer has all its digits.
- **own, piles, link:** a pile written, changed, practised and removed; what is
  in the box when it is closed by mistake; the link that carries a pile, copied
  and opened.
- **paper, keepfile:** the printing box, the page of problems, the diploma, and
  the file with everybody's progress saved from one browser and read in another;
  other files, and one that cannot be read, are said to be that.
- **tables, calendar:** Mina framsteg walked with the arrow keys.
- **command:** the browser's own print command. It prints the page itself, in
  ink on white, without what is only there to be pressed and with no group of
  piles on two papers; the colours that say something are printed also where
  backgrounds are not. An iPhone now and then counts its papers for another
  size than it prints on: the page is laid out the same for both, or the last
  of them could be missing. A sheet that has been made is printed alone, until
  a press that is not made at once: a phone makes its papers a while later.
- **after:** what is said when a round is over, when it is a record, and when it
  rains.
- **moving:** the side of the card that is up is the one that is seen, as it
  comes, as it turns and all the way to its pile. An opacity on the card itself
  lays its two sides flat, and its front showed through its back, mirrored.
- **unseen:** no press takes a card away before what it says can be seen. A
  second tap lands on the button that has taken the first one's place: two on
  OK skipped a miss, and two on Vänd kortet put the card in Kan. It counts once
  the card has turned, and a key that is held down counts once.
- **twice:** nor does the second of two quick taps press anything else that has
  come where the first one was: the link that leads away from the page, where
  Avsluta was, the button that now asks whether all of it is to go, or what is
  behind a box that has closed. Where what was tapped is still there and says
  the same, a digit or a pile, both count.
- **still, tips, narrow:** on phones, upright and on their side, the card stays
  where it is after a miss, each of the page's tips is seen whole, in the looks
  with the widest letters too, and a tip that is longer than any of them is
  scrolled. While the card is to be answered a tip pushes no key out of sight.
  Nothing is wider than the window, down to 320 px.
- **keyboard, strip:** a phone with the key pad chosen away and its own
  keyboard up, which makes the page lower (Chrome, where a page asks for it) or
  lies over it (Safari, and Chrome otherwise). An upright one is then wider
  than it is high, and still laid out as an upright one: the question, the
  answer and the button are in sight, a tip can be scrolled to, the keyboard
  stays for the next card, and in the box for a pile of one's own the line
  being written is in sight. One on its side has a strip left, 46 px on an
  iPhone and 9 as Safari counts with a row of tabs, and the question and the
  answer have it to themselves, in one row. No field is called a name, or an
  iPhone would offer one's contacts above its keyboard, whatever the page says
  about filling in.
- **words:** a word longer than its place, in a pile's name, in a question or in
  somebody's name, is broken and not cut off, on the screen; `paper` has the
  same for what is printed.
- **older:** somebody who practised on an older version of the page.

### test-looks.py

89 checks in 11 parts: the looks (*Utseenden*: `winnetkakort/css/card-looks.css`
and `winnetkakort/js/card-looks.js`) on both pages. `WK_SHOTS=<folder>` saves
the picker, a card in every look on a phone, and Glosor in the looks. It checks
that:

- **Every look can be read.** Its colours are measured against each other by
  WCAG contrast, in the browser, from the computed colours. Text on the page
  and on cards needs 7:1, other text, buttons and piles 4.5:1, and field
  borders, focus rings and ticks 3:1. Kvot is measured light and dark. The
  other looks ignore the site's dark mode and set `color-scheme` for the
  browser's own controls. A new look has to pass.
- **And so can every text on every screen, in every look:** the first view with
  all of it open, the boxes, and each step of a card. What is behind a text is
  worked out from the elements under it. This found the numbers in the squares
  for "på gång", at 2.7:1 to 4.1:1 in six of the dark looks. The first view, the
  calendar and the end of a round are measured as they are printed too, with the
  backgrounds and without them.
- **Each look is what it says.** Its motif is the one in the picker, the cards
  have cut, round or square corners, and the card fonts differ.
- **The window-sized layers of a background are drawn.** The pinned body leaves
  `<html>` no height. While `<html>` drew the body's background, Rymden's
  planet, Solnedgång's sun and every gradient came out zero pixels high. A
  pixel of the screenshot must now be the planet. The planet and the sun sit in
  the margin beside the page, off the screen of a phone, since light text on
  the planet could not be read.
- **Printed, every look is ink on white paper.** Without that, a browser
  printing backgrounds put the look behind the cards, and a dark look's page
  margins came out in Chrome's dark canvas colour. The test prints in Rymden
  and reads the paper, the ink, a band, and the line that says which corner of a
  card to cut off, on its front and on its back.
- **The picker** has 20 tiles, calm looks first. Each tile is in its own look,
  Kvot's too while the page is in space. Choosing one keeps the focus on it,
  shows in the settings line and is kept with the person.
- **There is no flash of the standard look.** After a reload `data-look` is set
  in the head, before the body. A new person starts in Kvot, and a look that
  does not exist falls back to it.
- **Phones, in every look:** a look brings wider fonts and thicker lines, so
  each is tried where the room is least. On an iPhone 13 upright and an iPhone
  SE upright and on its side, nothing scrolls and the key pad is in sight. The
  theme switch shows in Kvot only, since the other looks are light or dark by
  nature.
- **Glosor** has the same picker. Its look is kept with the person, set in the
  head, and readable there too. On an iPhone SE, upright and on its side, the
  card and what answers it fit in every look: Spanish typed, the tallest with
  its row of letters, and four to choose among.

A test chooses a look the way a child does, by clicking its tile. The pages put
the person's own look back whenever they redraw, so a `data-look` set from the
test would not last.

### test-family-ui.py

    python3 winnetkakort/tests/test-family-ui.py               # or some parts by name

105 checks in 9 parts, with two or three devices each: browser contexts with a
storage of their own, a page of its own and a server for the family that the
test starts itself, as it does the rest (`family/tests/devices.py`).

- **without:** where there is no server nothing of it is seen, and where there
  is one, nobody is asked before somebody joins.
- **together:** a parent writes a pile on a computer, a child practises it on a
  tablet, and the parent sees how it went.
- **round:** in the middle of a round nothing is changed; one that is left
  halfway is offered on the other device, with the cards that were left.
- **removing:** a pile, somebody's progress, a person: gone on both, and the
  question says that it will be.
- **called:** whoever practised before anybody gave a name, beside the one who
  uses the device, is on that device alone until they are called something.
  Nothing is changed while a name is written; a field that is left open holds
  nothing up.
- **file:** a file that is read in takes nothing away, and what is in it comes to
  all.
- **tabs:** two tabs of one device beside another device.
- **by_itself:** what came while the page was out of sight is there when it is
  looked at again; what was chosen, what has the keyboard and what is looked at
  stay where they were, a button that asks whether it is meant goes on asking,
  and nothing is drawn anew under a finger.
- **readable:** the section in the settings and the family's dialog, every text
  measured in all twenty looks as in test-looks.py, and in windows down to 320 px.

## In Safari's engine

    python3 winnetkakort/tests/test-webkit.py

On a Mac only, with Xcode's command line tools (`swiftc`). The parts of
test-ui.py and test-ui-more.py, with the same checks, in the engine that Safari
uses: a WKWebView in a window off every screen, driven by the program of the
drawing game's tests (`cyklar/tests/webkit-phone.swift`). With a part of its own
there are 676 checks. It needs neither the server nor Chrome.
`WK_AT_ONCE`, `WK_PATIENCE` and `WK_SHOTS` are as above, and parts can be named.

The page's scripts, its layout and its looks are the engine's. The hands are
not: a finger, a click and a key are events made by a script in the page, and
so is what a browser does by itself with a key. Before the page's own scripts
run, its sound is given a way out that never opens: the engine has no switch
for it.

Six parts are left out. `tabs` needs a browser with tabs, `people`, `paper` and
`command` look at what is printed, and `levels` and `sound` need an audio that
runs. Instead **on_paper** has the engine print to a file
(`webkit-paper.swift`): the cards, the problems and the diploma take two
papers, two and one, also with room for a header and a footer, nothing on them
is a gradient, which Safari prints black where it is see-through, and the page
itself has no group on two papers. The looks are not tried here. The engine's
picture of itself lays every layer flat, so the side of the card that is down
is hidden while a picture is taken.

## Planted faults

Six hundred and fifty-seven faults were put into copies of the files on
purpose, one at a time: 184 in the rules, for the tests in Node, and 473 in the
page's scripts, styles and markup, for those of the parts in Chrome that ought
to see them, each part run first on an unharmed copy. All but one are caught,
many of them only since a check was added or made sharper for it. That one
changes nothing that can be seen: two timers the pause stops, which do nothing
while it lasts. Where no check could be written, the code was not needed, and
is gone.
