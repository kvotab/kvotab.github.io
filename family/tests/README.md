# Tests for the family link

Six suites run in Node and need nothing else. The first five take a quarter of a
minute together and the last one a minute; run them side by side:

    node family/tests/test-merge.mjs     # two sides' changes put together
    node family/tests/test-sync.mjs      # a box brought in step, cut off anywhere
    node family/tests/test-lock.mjs      # the secret, the lock, the code to type
    node family/tests/test-server.mjs    # the server's rules, and the server
    node family/tests/test-words.mjs     # the texts in two languages
    node --no-warnings family/tests/test-page.mjs    # the page's side of it, cut off anywhere

`test-merge.mjs` tries every kind of change by itself, then changes made at
random on two sides: what only one side has changed must come out as that side
has it, and both sides must get the same answer.

`test-sync.mjs` has two or three devices play the small game in `toy-game.js`.
At random they do things, are cut off while they wait for the server or for the
browser's storage, lose an answer though the box arrived, are written over by a
second tab with an old copy, read in a file, are emptied, are killed before the
browser has written down the last it was told to keep, or do much before the
family is in reach for the first time. Nothing that reached the
family may be lost unless somebody took it away, what was taken away stays away,
a counter is right to the last one, nothing is ever counted twice, all end with
the same, and each time something goes with a box that is replaced the server has
been told so. It takes a number of rounds, a seed and a kind (0 to 8: which of
these troubles there are):

    node family/tests/test-sync.mjs 1000 7 3

What fails is told with its seed, and fails again.

`test-lock.mjs` holds the keys and a locked box against fixed ones, so that a
change that would shut out what is already kept is seen; opens boxes with the
wrong key, in the wrong place and with a byte changed; and unpacks what zlib has
packed, for the browsers that cannot.

`test-server.mjs` turns the clock and tries every limit, and looks at what is
stored at all. With `--cloudflare` it runs the Worker itself in Cloudflare's
own runtime, which takes no account; run it so before a change is deployed. With
`--at` and its address it asks the one that has been deployed, as a page would.

`test-page.mjs` runs `family.js` itself, with the small game's page
(`toy-page.js`), in a browser that is none: `browser.mjs` has just enough of one,
with storage, a database and locks that a device's tabs share, a network that can
be cut, and a clock of its own, so that ten minutes of play take no time and a run
is the same each time for a seed. It has four parts, each of which can be run by
itself, and side by side with the others:

    node --no-warnings family/tests/test-page.mjs stories
    node --no-warnings family/tests/test-page.mjs cuts 'new here'
    node --no-warnings family/tests/test-page.mjs turning
    node --no-warnings family/tests/test-page.mjs play 100 1 tabs

| Part | What it does |
|---|---|
| `stories` | what may happen in a family, one thing at a time: a tab that sleeps with its turn, a family that is out of reach when a game is opened for the first time, taking turns and then another family, a browser with no more room, somebody removed while their device is sharing, something that is missed the same day, a file of the family link's that does not come, a clock that is put right, what the dialog says when something is wrong |
| `cuts` | a sharing, and at every single step of it something that comes in between: the page is closed or sleeps, the network goes, an answer is lost, the database refuses, never answers or is lost, somebody goes on playing. A word says which ones |
| `turning` | somebody else is to play, and at every step of that the same |
| `play` | a family at play for some minutes, at random, with an account of its own of what each of them did: so many rounds of each kind, from a seed, and of which kind |

Whatever happens, what somebody has done is with that person and nobody else,
each thing once; what was taken away stays away; all devices have the same in the
end; and then it comes to rest. `LOG=40` before the command shows the last forty
things that happened in a round of `play` that failed.

The seventh suite is the dialog and the page as people meet them, on several
devices in a headless Chrome without sound. It needs Google Chrome and Python's
`websockets`, starts what it uses on free ports and stops it again:

    python3 family/tests/test-ui.py               # every part, about half a minute
    python3 family/tests/test-ui.py join one      # only these

| Part | What it does |
|---|---|
| `nothing` | without a server nothing shows; with one, nobody is asked before somebody joins; the second of two quick taps does nothing |
| `join` | a family is made; a device joins by the link, another by the code; a broken link, a link once more, another family's |
| `sharing` | what is done comes to the others by itself, when the page is hidden, when the network is back; two at the same time; a page that is busy |
| `tabs` | two tabs of one device, one of which writes an old copy back |
| `locks` | a tab that never gives its turn back, which the others then take |
| `one` | a game for one: whose it is, asked once, and somebody else in their place |
| `people` | somebody added, renamed, removed |
| `leaving` | a device leaves; the family is removed and made again |
| `earlier` | what was taken away is brought back, the same day and the day after, if there is room for it |
| `trouble` | a server that is down, answers that are lost, a server that has forgotten everything |
| `looks` | small windows, light and dark, English, the keys alone |

The eighth has all the games that take part at once, which no game's own test can
see: the family is made in one of them and is there in all, who uses the device
is said once, and what is said in one tab holds in the others.

    python3 family/tests/test-games.py            # every part, about a minute
    python3 family/tests/test-games.py tabs       # only this one
    FAM_GAMES=piano,sudoku python3 family/tests/test-games.py    # only these games

| Part | What it does |
|---|---|
| `around` | a family is made in one game, a tablet joins in another one, and each of the two goes through all the games: everybody's things are there, and in a game for one those of whoever plays |
| `tabs` | all the games lie open at once in one browser; somebody gets another name, and the browser leaves the family, in one of them |
| `ended` | the family is removed in one of the games, and everybody keeps what they have in all of them |

A game that is new here gets a row in its `GAMES`.

`FAM_SHOTS=<folder>` saves pictures. To run the two, or a game's own test of the
family link, in Safari's engine or in Firefox, start the stand-in for Chrome's
debugging port and name the port. Safari's needs a Mac, Firefox's the program:

    python3 pylab/tests/webkit.py 9311
    python3 pylab/tests/firefox.py 9311 --firefox /Applications/Firefox.app/Contents/MacOS/firefox
    FAM_CDP_PORT=9311 python3 family/tests/test-ui.py

Before a change to the server is deployed, have the games share by the Worker
itself, which `wrangler` runs in Cloudflare's own runtime on this computer (it
takes no account). It stands in the place of the tests' own server for a suite
that makes no trouble at it, as `test-games.py`:

    (cd family/worker && npx wrangler dev --port 8788 --var JURISDICTION: --var 'ORIGINS:http://127.0.0.1:*')
    FAM_SERVER=http://127.0.0.1:8788 python3 family/tests/test-games.py

`devices.py` is the driver. It waits a good while for a browser that does not
answer, which happens on a machine at work. When a part is over its devices are
closed, and when the run ends or is told to stop, whatever is still open: in a
browser that was running already the pages would otherwise go on working. The
games' own tests of the family link use the driver too:

```python
from devices import Checks, House

async with House() as house:
    a = await house.device('winnetkakort.html')
    link = await a.make('Pappa')              # the settings are open
    b = await house.device('winnetkakort.html', w=390, h=844, touch=True)
    await b.join(link, new='Kim')
    await b.shared('winnetkakort')            # what there was has come; see below
    await b.shut()                            # the family's dialog is closed
    await a.now()                             # brings a device in step at once
```

A press is a finger on the page, and the link waits for that: what comes at the
very moment a button is pressed is there a second and a half later. So a test
that looks for it right after a press waits for it (`when`, `shared`), and does
not take `now()` for an answer.

So do they `adapter.js`, which tries what a game shares without any page:

```js
const tryPart = require('../../family/tests/adapter.js');
await tryPart({ page, adds, acts, things, check });
```

Its head says what these are. It looks at whether `out` and `into` are pure,
give the same each time and end in the same store when they are done once more;
gives `into` rubbish; and has three devices do the game's things at random while
answers are lost, where the server may not be told that something was taken away
when nothing was. Run by itself it tries the small game:

    node family/tests/adapter.js

`server-local.mjs` is the server for tests: the same rules in Node, everything in
memory, with a way to make trouble on purpose (its head says how). `toy.html`
and `toy-page.js` are the small game as a page.
