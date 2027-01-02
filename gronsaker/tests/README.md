# Tests for gronsaker.html (Grönsakslandet)

Thirteen suites. Nine run in Node and need nothing else:

    node gronsaker/tests/test-veg.js         # the sorts, the dishes, what is told of each
    node gronsaker/tests/test-text.js        # the field that takes a word, a list or a sentence
    node gronsaker/tests/test-sentences.js   # 2,801 everyday sentences, and how many are read rightly
    node gronsaker/tests/test-store.js       # what is remembered
    node gronsaker/tests/test-safe.js        # which copies stay, and that they can be read
    node gronsaker/tests/test-game.js        # what the days add up to
    node gronsaker/tests/test-example.js     # the example, whatever day it is
    node gronsaker/tests/test-art.js         # the drawings
    node gronsaker/tests/test-family.js      # what a family's phones share

In the scripts and here a *vegetable* is any of the sorts, a pear and a walnut
too. There are four kinds of them: vegetables, fruit, berries, and nuts and
seeds.

`test-veg.js` has the list of names that are never to change: what families have
in their browsers calls the sorts by them. It also asks that every sort has
something told of it, a season or a word on why it has none, that what is written
fits its packet, and that those that small children are advised against are never
proposed.

`test-text.js` has everything the field is to understand: every name of every
sort, misspelt words, lists, and sentences as people say them, with names, "alla
utom", "lämnade" and "Mormor bjöd på" in them; what it must not take for
something to eat, and what it need not ask about.

`test-sentences.js` says how good the reader is at what families write.
`sentences.json` has 2,801 sentences, as messages typed with a thumb, as speech
that a phone takes down, and with all that somebody did not eat, each with the
reading that is wanted by the rules in [SENTENCES.md](SENTENCES.md). Seven
hundred of them were written, and read a second time, without a look at the
reader; nearly as many were written by whoever built it, and read again by others;
the last fourteen hundred were written by whoever mended it, and read again by
nobody. Those that are still not read rightly stand in the test, one by one;
one that was read rightly before and no longer is makes it fail. `--show` prints
what goes wrong, and how. The reader has been mended by means of these sentences,
so that nearly all go right. Of three hundred that it had never seen, written by
others, it read 266 as they were meant; of 347 more, written by whoever had mended
it, it read 309 so at the first reading, and 18 wrongly. (The reader before it read
302 of them so, and 20 wrongly: what the mending did is in the rarer sentences.)

`test-store.js` gives the page files and stored states that are damaged, from
another page or made to do harm, and asks that nothing of it comes through.
`test-game.js` notes and takes back at random, thousands of times, and asks that
what is counted is the same as if it had been counted from the beginning.

`test-family.js` has two or three phones of a family note something each, and
brings them in step with the family link's own code
(`family/js/family-sync.js`), without any page:

- **What goes and what stays.** The family, the days, their own sorts and dishes,
  the week's cards, the wishes and what is left out go to all. Who is ticked, who
  "jag" is, the sound and what has been told of stay on the phone.
- **Two note at the same time:** all of it is there, a sort that both have noted
  counts once, and Ångra on one phone takes away that one and nothing else.
- **Two gardens become one:** the same name is the same person, the same sort and
  the same dish. The week's card is one, and no full row goes with the other.
- **What is taken away is taken away everywhere**, but only what somebody has
  taken away, and not somebody whom another phone has noted for meanwhile. A
  garden begun anew stays empty of the old one, also when the same names are
  written in again, and nobody is in it twice.
- **A sort of their own that the page has learned since** is one sort, on a phone
  with the page from yesterday as well.
- **A phone whose clock is wrong**, an earlier day that comes back, more than
  there is room for, and a box with rubbish in it.
- Three phones that do things at random, lose answers and are given rubbish end
  with the same (`family/tests/adapter.js`); so do three that take people, sorts
  and dishes away and make them again, begin anew and bring earlier days back.

The tenth drives the page in a headless Chrome, with a finger:

    python3 resources/tests/serve.py 8886
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" \
      --headless=new --remote-debugging-port=9386 --no-first-run \
      --user-data-dir=/some/empty/folder --disable-gpu --mute-audio about:blank

    python3 gronsaker/tests/test-ui.py               # all of it
    python3 gronsaker/tests/test-ui.py press week    # these parts

Its parts each have a browser context of their own, and five are at work at once
(`GR_TOGETHER`):

| Part | What it does |
|---|---|
| `hello`, `begin` | the first time: who the family is, one alone, what is asked about allergies, and what is said to whoever has an iPhone |
| `press` | a press gives to everybody who is ticked, the next takes it back; the strip of heads that corrects it |
| `strip` | where that strip comes: over the question, or at the lower edge when nobody has pressed for a moment, and never over what one presses |
| `who` | choosing one, some or all, in the garden and in the strip at the top |
| `later` | a phone taken up again after a while: the next press is for everybody, and for today, and what was half written still stands there |
| `undo`, `slip` | *Ångra*, and what was given by mistake and taken back at once |
| `sentence`, `find` | the field: what was read is shown before it is noted, misspelt words, one's own sorts |
| `whole` | a sentence with a dish, an unknown word and a day in it: it stays until all of that is seen to |
| `unknown` | a word that nobody here knows: a person, a vegetable, or something of no concern |
| `poison` | apricot kernels, fly agaric, bitter almonds: said before anything else, with a number that can be pressed |
| `called` | "barnen" and "jag": asked about once, and remembered |
| `keyboard` | a phone's keyboard over the lower half of the page, and a slow finger beside it |
| `dishes`, `habit` | a dish whose vegetables are ticked, and one's own dishes; a dish begins with what was in it the last time most of the family had it |
| `drawers` | the four drawers with all the sorts: one open at a time, what is in each, the leaf on those that something was eaten from, one's own sort in its drawer |
| `clover` | three kinds on a day, and all four: what is said, the drops, the week, the packets kind by kind |
| `allergy` | a kind or a single sort that is left out: proposed nowhere, and noted all the same by whoever writes it |
| `careful` | whole nuts and small children, grapefruit and medicine, mushrooms: said where the sort lies, and nothing that is left out proposed by a roundabout way |
| `meant` | what a word or a press was meant for: Enter on a word that is no sort, a press on a line that has just come, a new day |
| `help` | what the page says of itself: that its numbers are those of the game, and that its chapters open |
| `days` | another day, four in the morning, a phone taken up again the next day, light and season |
| `garden`, `pause` | the rainbow, the goal, what comes to the garden and when it is shown |
| `week` | the week, and the picture that is sent on |
| `month`, `year` | the calendar of a month and the months of a year: how green a day is, what they add up to, and where the arrows end |
| `choose` | the calendar that the day's name opens, by finger and by the keys |
| `weekly`, `signs` | goals for the week instead of the day: one choice for all of them, different sorts from Monday to Sunday, what the beds, the week and the lines say of it, in every size of window; and that a goal is not reached by being moved |
| `packets`, `facts` | the seed packets, what is told on them, what each thinks of a vegetable, and one that is never proposed but can be wished for |
| `seek` | the search among the packets, misspelt words and other food in it, and what is in season |
| `bingo`, `wheel`, `guess` | the games |
| `paper` | the papers for the refrigerator: what stands on them, how many sheets they are, and when they go |
| `printed` | what the browser prints of each tab and of the boxes, from a phone and from a computer, in light and in dark: all of it, on white, and nothing that is only there to be pressed |
| `settings`, `files`, `table` | the family, the file, the table for a spreadsheet |
| `copies`, `undoing`, `rescue` | the copies the page keeps by itself, *Ångra* after somebody or all of it was taken away, the question before that, and a store that cannot be read |
| `aside` | where the line with that *Ångra* lies: over none of the buttons at the top |
| `remind` | the word about saving a file: when it comes, and when it does not |
| `trial` | the example: that everything in it can be pressed, and that nothing is written down by whoever has only looked at it |
| `oops` | a part of the page that does not come, one that is broken, a browser that is too old, and what is said when something goes wrong |
| `app` | the page as an app: the manifest, its icons, the button that lays it on the home screen |
| `windows`, `asleep` | the same page in two windows, also while a name is being written in one of them and after Enter, and in one that has not been told what the other wrote |
| `phones`, `lying` | nine sizes of window, from the smallest phone to a computer: nothing outside, nothing cut, nothing covered; and a phone's page made half as large again |
| `light`, `dark` | the contrast of every text, a name for everything to press, nothing too small for a finger |
| `keys`, `focus`, `nowhere` | without a pointer, and where the keys are when what they were on has gone: never nowhere, and never out of sight |
| `told` | what whoever does not see the screen is told |
| `forced` | the colours of somebody who has chosen their own |
| `alone` | a family of one: every text says *du* |
| `taps`, `twice` | quick fingers, a press that comes just as the buttons change, a second press meant for a button that has gone, no ring round what was pressed |
| `sound` | silent until somebody asks for it |
| `calm` | for whoever has asked for less movement |
| `small` | small things that somebody has stumbled over |
| `many` | ten in the family and three years of days |
| `private` | nothing that is written leaves the page, and where the browser keeps nothing a line says so |
| `offline` | the copy that answers when there is no network, and a new version of which only half has come |
| `drawings` | every picture as the browser paints it: inside its square, and no two alike |

At the end of each part the page must have written no error in the console and
opened no box of the browser's own.

The eleventh uses the same server and the same browser:

    python3 gronsaker/tests/test-night.py               # all of it, about a minute
    python3 gronsaker/tests/test-night.py packet names  # these parts

It is for what would write down the wrong thing without anybody noticing: for the
wrong day, for the wrong one of two, or for whoever was ticked last night.

| Part | What it does |
|---|---|
| `packet`, `dish` | a packet and a dish that stand open when the day ends: in the morning the packet is for everybody and for today, the dish is still for yesterday, and the buttons say so |
| `calendar` | the calendar that stands open moves on to the new day, and a name that is half written stays where it is |
| `whichday` | "i helgen", "i julas", a day that has not been: it is asked which one, with the last seven days to press and the calendar for the others, and nothing can be noted before that |
| `names` | two who are called the same: which of them is asked every time, and where their names are written it is said how they can be told apart |
| `letters` | "E: gurka" is whoever's name begins with it; where there are two it is asked once |
| `some` | "vi två" in a larger family: who they are is asked in every text, and not remembered |
| `already` | a sort of one's own that the page has: it is noted, and taken from nobody |
| `shopping` | the list to buy by is there as long as something stands on it |
| `edge` | a press on the coloured edge of a packet is a press on the packet, and one beside it shuts it |
| `readable` | the months on a packet, and what stands on the drawers in five widths of a phone |

`driver.py` has the pages, the finger and the waiting. Nothing is given a length
of time to happen in: a press waits for its target to be there, to stand still and
to be what the finger reaches, and whatever is to come of it is asked for until it
is so. What is not so after 30 seconds (`GR_WAIT`) stops the part, with what was
waited for and what the page said; where it is what a press was to bring about, that
check fails and the part goes on. Where many files have to come first, the seconds are
counted from the last one that did: on a computer with too much to do, the page's more
than thirty scripts and the files of its copy for a kitchen without a connection, which
it puts aside one after another, can take longer than that.
Such a computer can also leave the page without any time for a minute: when it wakes up
it is asked some more times before it is given up. It is always Christmas Day 2026 at a
quarter past twelve, unless a part asks for another day. The page's own clock goes four
times as fast as the one on the wall (`GR_FAST`), and can be made to stand still; what
it rings for only after five seconds or more, such as the strip at the bottom going
away, comes when the test asks for it.
`GR_SLOW=6` makes the browser six times slower, to see that no check depends on
how fast the computer is.

Safari's engine is driven by the same test, through the stand-in for Chrome's
debugging port in PyLAB's tests:

    python3 pylab/tests/webkit.py 9416
    GR_CDP_PORT=9416 python3 gronsaker/tests/test-ui.py

and so is `test-night.py`. There it is pressed with a mouse. `offline`, `forced`, most of `keyboard`, and
the parts of `files` and `calm` that need Chrome's port ask nothing there.

Check the ports first (`lsof -nP -iTCP:8886 -sTCP:LISTEN`, and 9386): other
sessions use ports too. `GR_HTTP_PORT` and `GR_CDP_PORT` choose others.
`GR_SHOTS=<folder>` saves pictures of every size of window, and of where a part
stopped. Nothing is heard: the page's sounds go to a stand-in that counts them.
Start the test Chrome with `--mute-audio` all the same.

After a change to `site.js`, run `resources/tests/site/test-chrome-nav-menu.py`
too; the full window is in `resources/tests/site/test-chrome-full-window.py`
(`FW_PAGES=gronsaker`).

The twelfth does nothing that anybody has thought of. It presses, writes, shuts
boxes and changes its mind as the dice fall, some twenty times a second, often
before the page is done with the last thing:

    python3 gronsaker/tests/test-random.py              # four visitors, less than a minute
    python3 gronsaker/tests/test-random.py 41 42 43     # these ones: the numbers are the seeds

After every step it asks what has to be so whatever anybody does: no error, no
"undefined" among the words, nothing wider than the window, what the browser
keeps is what the page has, the example is not kept, and an *Ångra* that is
pressed at once puts everything back. The page is loaded again three times on the
way and has to come back the same, and at the end somebody can still note a
vegetable. Every fourth visitor has only the keys, and is asked where they are;
one in four has two windows open. A finding comes with the nine steps before it.
It uses the server and the browser of `test-ui.py`, Safari's engine too.

The thirteenth has several phones at once: browser contexts with a storage of their
own, in a Chrome without sound that it starts itself, with a server for the pages
and one for the family (`family/tests/devices.py`), all on free ports.

    python3 gronsaker/tests/test-family-ui.py                all of it, about two minutes
    python3 gronsaker/tests/test-family-ui.py story both     these parts

| Part | What it does |
|---|---|
| `without` | no server, nobody who has asked for a family, or a file of the family link's that does not come: the page is as it is without all this, and what it says of where things are kept is true |
| `story` | a mother has had the garden for weeks; the father comes in with his own phone, puts himself in the garden and notes what he has eaten, and she sees it on hers |
| `both` | two note at the same time for the same child |
| `things` | what has come to the garden is told once on each phone, wherever it was noted, and of many at once the last few |
| `hands` | what comes in the middle of a sentence, a dish, a name or a press waits until that is done, and no longer than two minutes. At a computer a name is done with Enter, though the field has the focus still |
| `still` | what one looks at stays where it is, and a packet that is open goes on from what has come |
| `undo` | the strip says how it is now, and *Ångra* puts back what it says and nothing that another phone has changed |
| `removing` | a person, a sort, a dish and the whole garden: gone on all phones, and the question says that it will be |
| `emptied` | somebody has begun anew by mistake: the first page, which is on all phones then, says how to get the garden back, and all of it comes back |
| `regret` | *Ångra* and the page's own copies after somebody, or all of it, was taken away: back on all phones, whole and once |
| `first` | the garden comes to a first page where somebody has begun to write, by a link and by a code; whoever is not in the garden is asked once |
| `gardens` | two who have a garden each, and one of fourteen people |
| `file` | a file that is read in takes nothing from anybody |
| `tabs` | two windows of one phone beside another phone |
| `mostly` | whom a press is for to begin with, each phone's own choice |
| `readable` | all that has come for several phones, in light and dark and four sizes of window |
| `example` | somebody looks at the example when the family's garden comes, or is emptied: nothing that was tried goes to the others, and the example is over when there is a garden |
| `kitchen` | no connection: the page starts from its copy, and what is noted goes when there is one again (in Chrome) |

In Safari's engine: `FAM_CDP_PORT=9416`, with the stand-in started as above. How
the family link's own box behaves is tried in `family/tests/test-ui.py`. After a
change in `family/`, run the two family tests here too.

All of the page's own scripts have the same stamp (`?v=`) in `gronsaker.html`:
`offline` finds them by it.

## What the tests cannot say

No test has a phone in its hand. How the page feels on an iPhone, whether the
crunch sounds like one, and what the phone's own microphone makes of "Elsa åt
broccoli" is for a real one to say.

And no test is hungry, or five years old. Whether a fox in a wreath makes anybody
taste a fennel is for a family to find out.
