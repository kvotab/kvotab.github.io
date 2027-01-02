# Tests for flashcards.html

Five files of rules run in Node, without a page: the words and how an answer
is judged, spelling and voices, what is kept in the browser, a list read off a
picture, and what a family's devices share. Three tests use the page in
headless Chrome, one of them on several devices at once, and one uses it in
Safari's engine. The page is built on `winnetkakort.css`, so a change there
should be run against `../../winnetkakort/tests/test-ui.py` as well. Its looks
(*Utseenden*) are Winnetkakort's, and `../../winnetkakort/tests/test-looks.py`
tests them on both pages.

## test-words.js

    node flashcards/tests/test-words.js

No page and no browser; exits 0 when all 239 checks pass. It checks that:

- **The themes hold what they should.** There are five groups in each
  language, and the grammar belongs to its language: irregular verbs and
  plurals for English, *el/la* and verb forms for Spanish. No card key appears
  twice in a pile. A word in two piles, like 20 in *Siffror* and *Tal*, is one
  card. Spanish nouns carry their article, and days and months don't.
- **The keys of the cards are what they always were.** What somebody has
  practised is kept by them, so a key that changes is a word forgotten.
- **The numbers are written right,** in all three languages (veintidós,
  treinta y uno, tjugoett).
- **An answer is judged the way a teacher would.**
  - Case, punctuation and apostrophes don't matter. "a", "the", "to", "en",
    "ett" and "att" may come along. Every alternative counts, and so does
    each side of " / ", and several of them at once with a slash between
    ("mum/mom"). What stands in brackets may be left out, as how a word is
    pronounced ("dog [dɒg]").
  - Every other way to write or say a word of the themes that a child could
    be expected to use is right: *idag* for *i dag*, *gilla* for *tycka om*,
    *doktor*, *throat*, *children*. A word that is right in one of the
    languages only ("el niño" is a boy) is right there and not in the other.
  - An answer that is a sign ("utropstecken = !") is read as it is.
  - "monday" is right, with a note on how Monday is written. A list out of
    a word processor may begin every word with a capital ("Hund = Dog"):
    there the note comes only for words that always have one. *color* for
    *colour* and *I'm* for *I am* are right too, with how the list has it.
  - One letter off (a swap counts as one), or two in a word of ten letters
    or more, is *almost*, and doesn't count. A real word in the wrong place
    is not a slip: the page says what that word means.
  - *orange* is the fruit and the colour, whichever theme asked, and a word
    that a theme has is right for a list that has another for the same.
  - Heard and not seen, a word that sounds the same is right: *sun* for *son*.
  - å, ä and ö are letters, not accents.
  - A missing Spanish accent or article is right by default, with a note,
    unless the settings require it. A wrong article is wrong.
  - A phrase with a gap ("jag heter …") takes the child's own name.
- **Which letters were wrong** are found against the answer that is nearest.
- **The grammar cards** accept the forms however they are typed ("went,
  gone", "go went gone", "was/were been"), also as the card writes them
  where there are several ("showed – shown/showed"). *El/la* accepts the article
  alone or with its noun, and a verb form may come with its pronoun.
- **Hints, choices and words to build.** No hint is the whole answer, not of a
  number in figures or a word of one letter either, and a sign before a word
  ("¿qué") does not count as its first letter. In every
  pile, exactly one of the four options is right, never two (*tú* and *tu*
  are never both there), and it may stand in any of the four places. A list
  of two words gets the others from the themes. Built in the right order, a
  word is its own right answer, in every theme.
- **Lists of one's own are read the way teachers write them.** Any of
  `=`, `-`, `–`, `;`, `:` or a tab separates the words, and a line without
  a pair is reported with its number, and told from one that lacks a word. The
  colon of `12:30` or `1:a` separates nothing, nor does that of `EU:s` where
  something else can. A slash is between two answers, but not in `km/h`, `1/2`
  or `and/or`, which come back out of the editor as they went in; an answer
  that is empty is none; `dog; hound` is two. In a Spanish list
  `niño/a`, `cansado/-a`, `profesor/ra` and `inglés, -esa` are the two words,
  and a phrase with one of them is the whole phrase each way (`el/la niño/a` is
  *el niño* and *la niña*), but `el abuelo/la abuela` and `al baño/a la playa`
  are two answers as they stand. A list kept or shared with the ending for an
  answer gets the word, and its cards keep their names. More than 200 words are not
  taken, and it is told which lines they are on. The numbers of a numbered list
  (`1 `, `1.`, `1)`, `(1)`, `1:`, a number and a tab) are no part of the
  words, but a number that is the word stays (`20 = twenty`), and numbers
  that do not count one by one are words too. An assignment pasted from
  the school's app loses its heading (a pair by its colon), the line that
  tells what to do and the numbers, and the week in the heading
  (`v 42`, `vecka 7`) names the list; above a list without numbers, a
  short line that is no pair stays (a pair with its separator missing), and
  `vecka 5 = week 5` is a word of the list and no heading. A
  list written the other way round is turned line by line, without the numbers
  it may have, and nothing in the new first word reads as a separator. Words with a comma between them
  are asked about. An emoji is the word's picture, and a word that is nothing
  but a picture is the question, whichever way the cards ask. A shared link carries the
  list (åäö and ñ included), the longest there can be in any letters too, and
  nothing else: a hostile link is cut down to text of a sane size. What is cut
  never ends in half a picture, as one of a family or a flag.
- **Leitner's boxes.** A word right the first time is known (box 3), a
  wrong one goes back to box 1. Box 2 is due again after two days, box 3
  after a week, and then after three weeks and two months. Asked before it is
  due, a word proves nothing and rests as long as before. One that was answered
  on a day that has not come, by a clock that was wrong, is due at once.

## test-spell.js

    node flashcards/tests/test-spell.js

Spelling and voices, without a page; exits 0 when all 57 checks pass:

- **English in two ways.** Short forms are written out, and American spelling
  the British way; what only looks like one of them is left alone.
- **Words that sound the same**, word for word in a phrase, in English and in
  Spanish.
- **Which letters differ** between an answer and the right word, two that
  changed places among them; none where the words have too little in common.
  For two thousand pairs made up, the pieces make the two words again, and what
  is not marked is the same in both.
- **A word taken apart** into letters, a phrase into words, or a word of more
  than sixteen letters into bits of two or more, and mixed so that it is never
  in the right order, and in every other as often.
- **The voices**, as a Mac lists them: one that sounds like a person before
  one that does not, then the country that is wanted, then the better
  recording.

## test-store.js

    node flashcards/tests/test-store.js

What is kept, without a page; exits 0 when all 69 checks pass:

- **On its way in** everything is checked: settings, people, words, days,
  lists, a list being written, and a round or a test to go on with, which is
  dropped when it does not add up. Of the tests that are marked it is known when
  the last ten were begun. The maps have no prototype. An answer that is empty
  goes, and a pair with nothing on one side, and take no room from the others.
- **The days**: the last seven, and how many in a row, across New Year and the
  change to summer time.
- **The copy in a file** comes back as it was. Put together with what is there,
  people go by their names, each word by whoever asked it last, and a list that
  is there already is not doubled. Twice is as once. A name that gets "(kopia)"
  after it loses no half of a picture.
- **What the family link needs**: the mark by which a shared store is known is
  kept, but is in no file and is taken from none; who or what is added to a
  shared store gets a number that nobody has had; and a name that is cut to
  its length is the same name when it is looked at again.

## test-family.js

    node flashcards/tests/test-family.js
    node flashcards/tests/test-family.js 200 7     200 rounds at random, from the seed 7

What a family's devices share, with the family link's own way of bringing them
in step (`family/js/family-sync.js`) and no page; exits 0 when all 142 checks
pass:

- **What goes and what stays.** The lists go, and everybody's words, days and
  settings, with a round or a test that was left. The language on the screen,
  the sounds, the voices, who is practising and a list that is being written
  stay. Nor does somebody go whom the page has made up itself and nobody has
  practised as.
- **Two devices that meet**: the same name is the same person, and the same
  words in the same language the same list, whatever it is called. What was
  known on either is known on both, and nothing is counted twice.
- **A word asked on both** counts all the answers and stands where the last one
  put it, down as well as up. The days are added up. An answer from a day that
  has not come, given while a clock was wrong, is not the last one for ever.
- **A list that two have changed** has what both have done to it. The one made
  last is the first on the page, on every device, also when some clock has been
  ahead, and of more than two hundred the latest are kept, the same on all.
- **What was left before its end** goes along, by the lists as they are called
  there; of two the later, and a test with words written before a round. The same
  test gone on with on both has what is written on either, also when a word of its
  list has been put right in between, and the same round has come as far as where
  it has come furthest. A test that is marked on one is known for done on the
  other.
- **What is taken away is taken away everywhere**, but only what somebody has
  taken away: not what a file, an old copy of the page or a new device lacks.
- **An earlier day** brings back what has gone, and nothing that is there goes
  for it; nor does a word come back beside the one it has been put right to, or a
  round that is over.
- Three devices that do things at random, lose answers and are given rubbish
  end with the same (`family/tests/adapter.js`).

## test-ui.py

    python3 flashcards/tests/test-ui.py                  all of it
    python3 flashcards/tests/test-ui.py quiz study       these two parts

The page used the way a child uses it: answers written, keys pressed, buttons
clicked and, on a phone, tapped, as trusted events. `driver.py` has what it
needs for that, and says how to start the server and the browser, by default on
ports 8848 and 9348 (`FC_HTTP_PORT` and `FC_CDP_PORT` for others). Check the
ports with `lsof -nP -iTCP:<port> -sTCP:LISTEN` first, because other sessions
use ports too:

    python3 resources/tests/serve.py 8848
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" \
      --headless=new --remote-debugging-port=9348 --no-first-run --mute-audio \
      --user-data-dir=/tmp/fctest --disable-gpu about:blank

Each part has a tab and a storage of its own (a browser context), so several
run at once: six, or `FC_AT_ONCE`. The test waits for what is to happen and
never for a length of time; on a machine at work `FC_PATIENCE=90` lets a thing
take 90 s instead of 30. Speech is a stand-in with the voices a part wants, so
nothing is heard. With `FC_SHOTS=<folder>` pictures and the printed PDFs are
saved there. It exits 0 when all 5,152 checks pass. Every part also checks that
there were no script errors, nothing on the console and no box of the
browser's own.

| Part | What it does |
|---|---|
| `start` | the first view for somebody new: the themes, the settings, the page's icon, and what the bar at the foot says |
| `week`, `overnight`, `progress` | the week's dots and the days in a row; a page left open until the next day; which words are due again when, and the longer waits |
| `search` | a word or a theme found from either language, read out, its theme chosen; nothing found; Escape |
| `write`, `miss`, `due` | a round written, every word right; nearly right, another word, nothing like it, nothing at all; the missed ones again, and "Dags att repetera" |
| `some-at-a-time` | a pile larger than a round: what needs practice first, and then what is left |
| `tips` | the hint for a number in figures and for a question in Spanish, and where the keyboard is after it in each way to answer |
| `helped`, `fair` | the hint, "Räkna som rätt", an answer added to a list; answers that are right though not the ones on the card |
| `other-way`, `among-four`, `turn`, `listen`, `build` | from English to Swedish and mixed, and the four other ways to answer |
| `moving` | a card that comes, turns and goes to its pile, held still on the way: the side that is up is the one that is seen |
| `grammar` | irregular verbs, plurals, the Spanish letters, *el/la*, verb forms, and that no loudspeaker on a front says the answer |
| `held` | a key held down answers once, and does not answer "Tryck igen" |
| `twice` | a double click or a double tap is one press: it does not press what has come up under the finger; what was there already can be pressed as fast as one likes, a loudspeaker again or the letter beside the one just put down |
| `left` | a round left by Back, by a reload or in the other language, and gone on with |
| `two-tabs` | the page open twice, as after a link with a list: neither tab puts back what the other has changed, not even one that was asleep and has not been told of it, and a name written for somebody who has been taken away is not given to somebody else |
| `quiz`, `quiz-left` | a test: Enter and the arrows, a word without an answer, marking, practising what was missed; left and gone on with, also after another one that was only looked at |
| `study`, `read-aloud`, `study-bar` | looking at the words first: covering a side, all of it read out, choosing some, a list made of them, and the bar that stays |
| `persons` | verbs in six persons, each row with its own, on the screen and read out; a list made of a list, with the pictures that were its own |
| `voices`, `no-voice` | which voice reads, choosing another; a browser that has none |
| `lists`, `draft`, `paste` | writing, changing and removing a list; what is written kept while it is written, and thrown away by *Avbryt* alone; the example in an empty box in the language of the list; an assignment pasted in |
| `odd-words` | a list with a slash, a sign, a picture or how a word is pronounced in it: each word answered, both ways round, and back in the editor as it was written |
| `both-forms` | a Spanish list with `niño/a` in words and phrases: written, answered with either form and with both, and one that was saved with the ending for an answer |
| `overfull` | a list of 213 words: what has no room is told, marked and not thrown away |
| `share`, `hostile-link` | a list in a link and a QR code, opened by somebody else, in an open page, twice, or in place of one's own, also while that one is being changed; the longest list there can be; a link made to do harm |
| `offer-waits` | a list in a link that is not answered at once is not in the way of a round, and is there again afterwards; a link that a full stop has come along with |
| `keys-go-on` | every button that is gone once it is pressed: where the keyboard is then |
| `people`, `file`, `storage` | several who practise, and no field that Safari would take for one with a person's name, and offer a contact for; everything saved to a file and read in elsewhere, where a list that is being written is never lost; storage that is broken or not the page's own |
| `printing` | cards (four A4 pages, the backs mirrored), a list, a test with its key; black from a dark look too; no sentence cut off, on the lower rows that an iPhone prints either; no line so thin that an iPhone leaves it out |
| `printed-page` | the browser's own command, in each view: the page as it is, without what is only there to be pressed or the room that is kept for a phone's keyboard, and not the sheet that was made last; a double click on what is to be printed prints it once, and the sheet is there as long as a phone may be reading it |
| `sounds`, `sounds-each` | which of Winnetkakort's sounds is played when, off is off, and each person's own. Their levels are measured in `../../winnetkakort/tests/test-ui.py` |
| `full-window` | without the site's header and footer; less motion |
| `phone-…` | seven phones, by their size: nothing sticks out in any view, no field under 16 px, one row of buttons, each way to answer fits without scrolling, the name of the theme is whole |
| `keys-…` | the same phones, a larger iPhone on its side with one tab open and with several, and a tablet on its side, with the keyboard up, writing and listening, a word as well as a whole sentence: the word, the field, the tip, the answer and the buttons are in what is left of the window, uncovered and whole, on a card as large as there is room for, with the longest words there are too, letters no smaller than 10 px and a field no narrower than 56 px, and where there is room for a single line also in the looks with the widest and the highest letters, and with the tip of a sentence of one's own, longer than any the page has; such a sentence is in sight too, with what was written instead of it; in a Spanish test each word is in sight as one comes to it, with the row of letters between it and the keyboard, and the end of the test can be scrolled up there too |
| `viewport` | the keyboard of an Android is asked to make the page lower, that of an iPhone is not; zooming in with two fingers is not taken for a keyboard |
| `shifted` | Safari's moving of the whole page to show a field: put back in a round, left alone where a list is written |
| `turned` | a phone turned while a word is looked for, a list named or a test written, the keyboard over the page: the line one writes in is still in sight, and not at the very edge. A new list is opened at the top, whatever the keyboard does, and Enter after its title leads on to its words, with what stands over them in sight |
| `ways-…` | every way to answer, with short words, a phrase, the longest the themes have, longer words still, which are built of bits of two letters, phrases of 27 and of 40 letters, and sentences as long as a list takes, to build, to write and to choose from, on the phones, a tablet either way up, laptops and a large window: the card is as large as its place lets it be, and when it is asked, with the tip and when it is answered, nothing is cut off on either side of the card, no word is broken in two, all of it is in sight, what is pressed is large enough for a finger, and neither the card nor the field on it is small; the tip moves no button |
| `fits` | a word too long for the card is made smaller, and the next one is as large as ever; measured again when the window changes or a font comes late; only a word that nothing else helps is broken; a long word to build has small places for its letters, under a word as large as ever |
| `room` | four long answers, one among short ones or one short among long ones, and a long phrase to build, are as large as leaves room for a card of a quarter of the height, for the tip and for what is said about the answer, also when the phone is turned, before or after it is answered, and when a font comes late; in the smallest windows they are no smaller than that makes them; the words of the four are whole, two by two or one over the other; where there is room all are as large as one word; and nothing is left of what was tried |
| `wide` | a tablet and a window: nothing sticks out, and no theme has its name broken in two |
| `narrow` | every theme on the narrowest phone, in Titta först and as a test: no word is broken in two |
| `looks-…` | in each of the twenty looks, and in the dark: every word on the screen against what is behind it has WCAG's contrast (4.5, or 3 for large letters) |

A phone's keyboard is a window that gets lower, as on an Android, or a stand-in
for what Safari says, where the keyboard lies over the page (`keyboard` in
`driver.py`). What is left was measured on iPhones simulated by Xcode (iOS 27):
314 px of an iPhone SE upright and 49 on its side, 396 and 46 of an iPhone 17e.
With several tabs open Safari says that nothing is left of the 17e on its side,
though 41 px are seen: the page then has 42. Safari can make the page lower too,
but would show no page at all there, which is why `flashcards.js` does not let
it.

The page exposes `FC.inspect()` for this test: the view, the round, the test or
the words looked at, a card's status and box, and a copy of the store. It is
read-only.

## test-family-ui.py

    python3 flashcards/tests/test-family-ui.py                all of it, about two minutes
    python3 flashcards/tests/test-family-ui.py editor tabs    these two parts

Several devices at once: browser contexts with a storage of their own, in a
Chrome without sound that the test starts itself, with a server for the pages
and one for the family (`family/tests/devices.py`), on free ports. It exits 0
when all 301 checks pass. At the end of each part nobody does anything more, and
then nothing more is sent.

| Part | What it does |
|---|---|
| `without` | no server, nobody who has asked for a family, or a file of the family link's that does not come: nothing of it is in the way, nobody else is asked anything, and what is said of where things are kept is true |
| `together` | a parent writes a list on a computer, a child practises it on a tablet, and the parent sees how it went |
| `endings` | a Spanish list kept on both devices with the ending of `niño/a` for an answer: the same list, put right on both, and then nothing more is sent |
| `languages` | thirty lists at once, on a phone, told where nothing is pressed; lists in the language that is not on the screen |
| `in_a_round`, `in_a_test` | nothing is changed in the middle of one; one that is left goes on on the other device |
| `one_test`, `one_round` | one test, or one round, gone on with on two devices while it lies on the screen of the other: what is written on either is on both, but not over a word that is being written, and what is done on one is not to be done again |
| `put_right` | a word of a list is put right while a test of it lies on the other device |
| `left_lying` | a round that nobody has touched for two minutes holds nothing up, and can be gone on with |
| `gone` | whoever practises is taken away on another device |
| `list_gone` | a list is taken away while its words are looked at, practised or written in a test |
| `hands` | something held down, read aloud or waiting for an answer: what is new comes when it is over |
| `editor` | what is being written stands, and the family is not asked for it; what two have done to one list is put together |
| `starting_over` | somebody's progress erased, on all devices |
| `file` | a file read in, and one put in the place of everything |
| `tabs` | two tabs of one device beside another device, one of them asleep or out of sight; a test that lies in both and is marked in one |
| `by_itself` | nobody presses anything: what is new comes when the page is looked at again; what is looked at, chosen, open or being written stays as it was |
| `earlier` | *Hämta tillbaka*: a list that was taken away yesterday, and one that was written on one device and taken away on the other today |
| `readable` | the section in the settings and the family's dialog: every text measured, in all twenty looks and in the dark, and windows down to 320 px |

`FAM_SHOTS=<folder>` saves pictures. How the family's dialog itself behaves is
tried in `family/tests/test-ui.py`, and
[family/tests/README.md](../../family/tests/README.md) says how to run such a
test in Safari's engine.

## test-webkit.py

    python3 flashcards/tests/test-webkit.py              all of it
    python3 flashcards/tests/test-webkit.py quiz study   these two parts

The parts of test-ui.py again, with the same checks, in Safari's engine. It
needs a Mac with Xcode's command line tools (`swiftc`), and no Chrome: the page
is in a window off every screen, held by the program of the drawing game's
tests (`../../cyklar/tests/webkit-phone.swift`), and comes from a server of the
test's own on a port that is free. Fingers, clicks and keys are events made by
a script, as is what a browser does by itself with a key. No sound is made.
Left out are the parts that want two tabs, a printer, somebody who asks for
less motion, a script that is there before the page, or an audio that runs
(`two-tabs`, `printing`, `printed-page`, `full-window`, `viewport`, `sounds`,
`sounds-each`).
`FC_AT_ONCE` (three by default), `FC_PATIENCE` and `FC_SHOTS` are as for
test-ui.py. It exits 0 when all 5,055 checks pass.

A picture taken there shows a card with its front up under its back, mirrored:
that is how the engine takes pictures, and not what is seen.

## test-photo.js

    node flashcards/tests/test-photo.js

Words from a picture without a browser: how `flashcards-photo.js` puts the
words Tesseract found back into the rows and columns of a list. The words
are boxes made up for each case, as wide and tall as their printed letters
would be. Exits 0 when all 58 checks pass. It checks that:

- **Rows and columns come back.** Two columns either way round, columns
  that Tesseract read apart, a row that slopes, and a long word that leaves
  only a space before its translation (split where the other rows show the
  column starts).
- **Separators, numbers and headings.** `–`, `=` and `:` separate, spaced
  or stuck to a word, and a hyphen inside a word does not. Numbering goes,
  bare numbers only when most rows have one, and a number may be a word
  (`20 = twenty`). A heading in larger writing is no pair, and "vecka 7" or
  "v. 42" names the list, but a row with the same week on both sides is a pair.
  A heading in the list's own writing cannot be told
  from a pair - the one known limit.
- **What is not a word.** Table lines read as `|`, pronunciation in `[ ]`,
  a speck read as a letter away from the columns, and a paragraph or page
  number beside a glossary. A word of one letter (`ö = island`) stays.
- **Two lists side by side**, left one first; and **holes** - a word
  without its pair, rows missing - which make the page look again.
- **A screenshot of the school's app**: in a numbered list, what comes
  before 1 (the phone's clock and battery) and a number that does not
  belong ("114 ord · 1587 tecken" under a list of four) make no pairs; a
  number read stuck to its word ("2imonerad") is still the number; a time
  is no side of a pair, though a number may be.
- **Which side is Swedish:** å, ä and ö, the articles, the page's own
  words, Spanish accents; column headings decide when there are some; and
  with two readings, the reading that was surer of a column.
- **Two readings.** For Spanish, Swedish alone and Spanish alone. For
  English, both languages and then Swedish alone, which only puts back
  the dots and rings ("6sregnade" → "ösregnade") and changes no other
  letter ("blixt" stays, though the Swedish reading has "blid"). A word of
  the second reading goes with the nearest word of the first, not by its
  box, which can reach over the next word.
- **Into the editor:** lines the editor reads back as the same pairs.
- **The picture:** the slope of lines of writing is found within a quarter
  of a degree; light from one side and the sharp edge of a shadow leave the
  paper white and the writing dark. Light writing on dark is told by what
  stands out from the ground, not by how dark the whole picture is: a
  dark-mode screenshot and a photo of a dark screen against a light wall
  are light writing, a small sheet on a dark desk is not.
- **The reader's files** are pinned to versions, with a SHA-384 and a size,
  from jsDelivr only.

## test-photo-ui.py

    python3 flashcards/tests/test-photo-ui.py

The page reading pictures, with the same server and Chrome as test-ui.py
(`FC_HTTP_PORT`, `FC_CDP_PORT`). It needs the network: the page fetches
the reader from jsDelivr. Exits 0 when all 62 checks pass, in about a
minute and a half. With `FC_SHOTS=<folder>` it saves screenshots and the pictures.

The pictures are made by the test: thirteen sheets laid out the ways
teachers lay out a list (a table with headings, two columns English first,
`dog – hund` under a paragraph, a numbered list, Spanish in columns and in a
table, a table sloping 6.5°, two lists side by side, a sheet photographed
on its side, a dark-mode screenshot, a textbook page with a glossary box),
photographed by Chrome as a phone would - in perspective, with a shadow,
blur, noise and JPEG at 3000 × 4000 - or saved as screenshots. Two copy
what pupils really send: a phone's screenshot of a school app in dark mode
(clock, battery, heading, a numbered `to whisper - att viska` list in a
light typeface, the app's word count), and a photo of a computer screen in
dark mode against a light wall, with glare and a dark patch. Nothing of
them is kept in the repository. The words on them are written for the test.
It checks that:

- **A photo gives the list.** Every pair of every sheet, Swedish first,
  with at most one word misread per sheet (none are, as measured). The page
  says what it is doing, fetches the reader the first time only, names the
  list from a heading, and does not offer headings as missed words.
- **Nothing goes anywhere but jsDelivr**, for the pinned files only, and
  nothing is sent: every request is a GET without a body. A file that does
  not match its SHA-384 is not run (no worker is started), and without the
  network the page says so.
- **The buttons.** *Byt plats på orden* (under the box, for any list)
  turns every pair round and back,
  and a reading after it replaces the turned lines rather than adding to
  them. A
  second page adds to the first and keeps the name. A sheet on its side is
  turned by the reader itself; *Vrid bilden* turns it a quarter further, as
  asked, and four quarters round give the words back once. *Läs igen* in
  Spanish replaces the English reading. *Avbryt läsningen* stops a reading, and
  closing the editor lets the reader go.
- **Lines that made no pair** are offered, short ones only, and a tap adds
  one to the box, where the editor asks for its pair.
- **Pasted and dropped.** A pasted picture is read, a paste with text in it
  is left as text; a picture dropped on the editor is read, a text file is
  not.
- **A phone**: nothing to scroll sideways, the status above the picture, a
  16 px field, and the picture larger at a tap.
- **Without WebAssembly** there is no photo button, and the editor works as
  before.
