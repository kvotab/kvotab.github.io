# The family link

What is done in the site's games stays in the browser it was done in. The
family link lets a family's devices share it: a child goes on with the same
cards on another iPad, a parent writes new ones on a computer, a brother's
progress and a sister's are both there wherever they play. Whoever does not
want it notices nothing of it, and no server is asked anything.

There are no accounts. One device makes a family; the others join it by a link,
a QR code or a code of ten letters. From then on the games that take part
bring each other up to date by themselves. Everything is locked on the devices
before it is sent, with a key that the server never gets.

The server is a small program at Cloudflare, in [`worker/`](worker/README.md).
`SERVER` in [`js/family.js`](js/family.js) is its address; where that is empty,
the pages show nothing of all this.

## What is in this folder

| Path | What it is |
|---|---|
| `js/family.js` | what a page talks to: which family this browser is in, when a game is brought up to date, the section in the settings and the dialog |
| `js/family-sync.js` | one box brought in step with the family's, so that nothing is lost wherever it is cut off |
| `js/family-merge.js` | two sides' changes to the same thing put together |
| `js/family-lock.js` | the secret, the keys made from it, how a box is locked, the code to type |
| `js/family-words.js` | the texts, in Swedish and in English |
| `css/family.css` | how the dialog looks, in the site's own colours |
| `worker/family.mjs` | the server's rules |
| `worker/worker.js` | the same as a Cloudflare Worker |
| `worker/wrangler.toml` | the Worker's name, the pages that may use it and where the families are kept |
| `worker/README.md` | how the server is put up and what it knows and costs |
| `tests/` | the tests, and [what they check](tests/README.md) |

The files are plain scripts that share the page's global scope, as elsewhere on
the site: `FAM_MERGE`, `FAM_LOCK`, `FAM_SYNC`, `FAM_WORDS` and `KVOT_FAMILY`.
The QR code is drawn by `cyklar/js/cyklar-qr.js`; a page without it shows the
link and the code to type.

## How it works

**The secret.** A family is sixteen random bytes. They are in the link, after
the `#` (which a browser never sends to anybody), and in the browsers that have
joined. The page takes them out of the address at once, but the browser's
history has the address that was opened. The family's place at the server, what
the server is shown, the names of the boxes and the key that locks them are all
worked out from the secret, and none of them leads back to it. Whoever has the
link is in the family: there is no way to shut out one device, but a new family
is made in a minute.

**Boxes.** What a game shares lies in one box, or in one for each person in a
game that one person at a time plays. The server keeps the last version of a
box, and how it was on each of the last seven days that it was changed: at the
end of the day, and before something was taken out of it. So what somebody takes
away by mistake can be brought back, the same day too.

**In step.** A device that has something new puts its box in the place of the
one it last saw. If somebody else was there in between, the server says no and
gives the box that is there; the device puts the two together and tries again.
What only one side has changed is taken from that side, whether it was added,
changed or taken away, for each device remembers what they last had in common.
Where both have changed the same thing, the game's own rules say what is right:
the higher number of stars, the sum of what both have counted, the later of two
answers.

**The first meeting.** What a device has when it first asks for a box may be in
it already, from a file or from the other device: nobody knows, so nothing is
taken for removed, and of two counts the larger one stands. What is done after
that is new to the family, and it is put on top of what is there however long it
takes until somebody answers: the server may be out of reach when a game is
opened for the first time. Nor is anything lost when somebody new begins to play
on two devices at once, before the one has heard of the other.

**When.** What is done is shared at once, for whoever has just made something
ready for somebody else may shut the page in the next moment. While somebody
goes on and on it is shared twice a minute after the first few times, whether
anybody answers or not; also when the page is hidden, when it comes back or the
network does, every other minute while somebody is at the page, and at the first
touch when nobody has been for a while. In the middle of an exercise nothing on
the page is changed: what has been done there is sent, and what is new waits
until it is over.

**Several tabs.** One tab at a time brings a game in step (Web Locks); the
others wait for their turn. When a tab has been put to sleep in the middle of it
the others take over after three quarters of a minute, and what it had begun
goes no further when it wakes.

**Who plays.** In a game for one, somebody else can take over on a device:
everything in it is exchanged for what that person has done, in all of its parts
at once or not at all, and only when what is there has reached the family. A
store tells whose it is by its mark, so that nobody's progress ends up with
somebody else, whatever other tabs and devices do meanwhile.

**The same name is the same person.** When a device joins, a person there and a
person in the family who have the same name become one. Somebody who is removed
and then added again under the same name has begun anew, on all the devices; only
what a device has got from them since it last heard is added to it. What was done
on a device before anybody gave a name there, as *Jag*, goes to whoever uses the
device most, which the dialog says when it asks who that is.

**What is remembered here.** In `localStorage` under `kvot.family.v1`: the
secret, which device this is, the people and the devices, and who plays which
game here. In IndexedDB, `kvot-family`: what each box held when it was last
seen. Both go when the device leaves the family, but for one thing: what others
than the one who plays now have done in a game for one. That is nowhere else on
the device, so it stays, under the name of whoever did it, and goes to somebody
of that name when the device is in a family again. The dialog says so when
somebody is about to leave.

## How a game takes part

A game has a file of its own for it, `<game>/js/<game>-family.js`, and nothing
of the game's is known here. The page loads, after the game's own scripts and
before the script that starts the game:

```html
<link rel="stylesheet" href="family/css/family.css?v=...">

<script src="cyklar/js/cyklar-qr.js?v=..."></script>
<script src="family/js/family-merge.js?v=..."></script>
<script src="family/js/family-lock.js?v=..."></script>
<script src="family/js/family-sync.js?v=..."></script>
<script src="family/js/family-words.js?v=..."></script>
<script src="family/js/family.js?v=..."></script>
<script src="winnetkakort/js/winnetkakort-family.js?v=..."></script>
```

`family.js` reads an invitation in the address and takes it out as soon as it is
loaded, so a game that looks at the address, or cleans it, does so after that.

When the game has started, its file calls `KVOT_FAMILY.game({...})` with the
game's name, whether it is for one person at a time, and for each store it has a
*part*: the functions that [`js/family-sync.js`](js/family-sync.js) describes in
its head. [`tests/toy-game.js`](tests/toy-game.js) and
[`tests/toy.html`](tests/toy.html) are the smallest whole example of both kinds.
What matters in them:

- **`out` says what is shared**, as JSON where things that have names are in
  objects by their names, not in lists. What belongs to the device stays out:
  how loud it is, how it looks, who is playing just now, a game that is open.
- **`into` makes a store of it**, put right as the game itself would. It gives
  the same answer each time, takes a box in which anything may be missing or
  strange (it may come from a newer version of the page), and what comes out of
  `out(into(x))` is the same as what comes out when it is done once more. What
  does not fit is left out by a rule that is the same on all devices.
- **`store` and `mark` look at what the browser has kept**, whichever tab wrote
  it last. A page that goes by its own memory, until it is told of the other
  tab's change by a `storage` event, may write an old copy over it.
- **Somebody else plays here, said in another tab.** In a game for one person
  the store may be another's from one moment to the next: a mark begins with
  whose it is. What the one before was in the middle of in this tab is over
  then, whatever `busy` says, and what was about to be saved of it is not: it
  would stand among what the other one has done.
- **The rules** say what is right where both sides have changed the same thing;
  `js/family-merge.js` has them. One that is a function is given
  `(mine, theirs, base, how)` and hands `how` on to `FAM_SYNC.RULES.sum`: it says
  whether the two have met before, and so whether what is new on both sides has
  been counted twice or is one count that both have from the same file.
  When an earlier day is brought back, what is here now is `mine`, there is no
  `base` and `how.prefer` is `'mine'`: a rule that goes by a day or a score lets
  what is here now stay then, whatever the earlier one says. For what somebody
  has chosen there is `FAM_SYNC.RULES.chosen(start)`: a setting that nobody has
  touched on the one device does not undo a choice on the other when they first
  meet. And what is not there is left out, not sent as `null`: that would be
  something that the other side has changed.
- **`passing`**, for a game that needs it, names the places in what is shared
  where things come and go by themselves, such as a round that somebody is in the
  middle of: `['people.*.open']`. That it has gone when the round is over is no
  loss, so nothing is kept for its sake, and an earlier day does not bring it
  back.
- **`gone(was, now)`**, for a game where more than that leaves by itself, gives
  how much somebody has taken away of what is shared. The server keeps, of the
  boxes that a day has had, the few from before the most was taken away, so what
  goes in ordinary play may not count: in Sudoku a board that has been solved
  leaves the boards, and stands in the list of what has been solved.
- **The mark.** The game keeps a text in its store that is not its own, in the
  field `mark` at the top, and never lets go of it as long as the store is the
  same: it tells whether this is the store that was last shared, or an older
  copy or one from a file. So the game's own check of its store must let the
  field through; a store that is read from a file or put together with one must
  not have the file's mark (drop the field: that is told from the mark being
  gone), while one that the user empties on purpose keeps it. That is what makes
  a removal reach the other devices, and a file never remove anything. It is a
  text of up to eighty characters, and nothing for the game to look into.
- **Numbers.** A person or a pile that is called `p1` here is somebody else on
  another device. `ids` translates; what it gives and takes is text, so a game
  whose numbers are numbers turns them into that. A number that has been let go
  of may not be given to something new, so a game that counts upward gives out
  long random numbers instead. In what is shared the family's id stands by
  itself, or with a letter of the game's and a colon before it (`e:` for a pile
  of one's own): there it is found when a pile has been taken away and made again.
- **`take`** puts the new store in the page's memory, in storage and on the
  screen, at once and in the tab where it is called: no `storage` event comes
  there. What the user is looking at stays as it was as far as it can: what is
  chosen, what has the keyboard, and where the page is scrolled to.
- **`busy`** is true in the middle of an exercise, while something is dragged or
  typed, while a dialog of the game's is open or a button asks whether it is
  meant, and as long as a finger is down: a press is lost when what it presses is
  drawn anew. `take` is not called then; `out` and `stamp` may be.
- **Parts.** A game that one person at a time plays has a box for each person,
  and one more for each thing that is the whole family's whoever plays, such as
  songs somebody has written: a part of its own (`common: true`, and a `box`),
  with a mark of its own in the store. Switching to another person leaves it
  alone, so the first part's `fresh` keeps it and its mark. A game that keeps one
  person's things in several stores has a part for each; they change together.
- **`before`**, for a game that needs it, is called first of all: there it can
  put something in its store that is to be shared, such as the name of whoever
  uses the device in the place of *Jag*. Such a game also has **`nameless`**,
  which is true when *Jag* has done something: then the dialog says whose that
  will be, where it asks who uses the device.

[`winnetkakort/js/winnetkakort-family.js`](../winnetkakort/js/winnetkakort-family.js)
is one with several people, piles of their own and a round that can be gone on
with. A game's file is tried in Node with
[`tests/adapter.js`](tests/adapter.js), which has three devices do things at
random, and in the page with several devices by means of
[`tests/devices.py`](tests/devices.py).

In the settings there is a place for the family's section:

```html
<fieldset data-family-if hidden>
  <legend>Familjen</legend>
  <div data-family data-text="wk-help" data-button="wk-btn wk-btn-quiet" data-row="wk-buttons"></div>
</fieldset>
```

It is shown when there is a server. The text, the button and the row they are in
get the game's own classes. A game that draws its settings by script calls
`KVOT_FAMILY.refresh()` when it has done so.

Each time the game has saved it calls `KVOT_FAMILY.changed('<game>')`. A question
before something is removed ends with `KVOT_FAMILY.also('<game>')`, which says
that it goes for all of the family's devices, or nothing when it is not shared.
`KVOT_FAMILY.me()` is what the one who uses this device is called, for a game
that would otherwise call somebody *Jag*. A game with a button that empties this
browser and no other calls `KVOT_FAMILY.stop('<game>')` before it does so: what
was kept here of it for the family is forgotten too, whoever did it, and from
then on the game is not shared from here, until it is ticked in the dialog, and
what the family has comes back.

`KVOT_FAMILY.open()` opens the family's dialog, and `KVOT_FAMILY.open('back')` the
days that can be fetched back: for a page that is back at its first screen, far
from the settings, when somebody has emptied the game on all the devices. There
is something to fetch only where the game is shared, `KVOT_FAMILY.on('<game>')`;
elsewhere it is the dialog as usual.

A file may fail to come, and the game goes on all the same: before it calls it asks
whether `typeof KVOT_FAMILY !== 'undefined'`. Where one of the files that `family.js`
needs is missing, `KVOT_FAMILY` is there and shares nothing, as without a server.

A game that is played by one person at a time and is taken away from the site, or
gets another name, has its boxes named in `PERSONAL` in `family.js`: they are
what is removed at the server when a person is.

## Trying it on this computer

The pages of a copy of the site have no server of their own. The tests' one needs
Node alone:

```sh
python3 resources/tests/serve.py 8000
node family/tests/server-local.mjs 8997
```

Open <http://127.0.0.1:8000/family/tests/toy.html>, or a game, and in the
browser's console:

```js
window.__kvotFamily = 'http://127.0.0.1:8997'
```

before the page's scripts run (the tests do that), or set `SERVER` and `PAGES`
in `js/family.js` for a while.

## What is told to those who use it

[`privacy.html`](../privacy.html) says what is kept, where and for how long, and
the dialog says the same in short. A change here that changes any of it has to
change them.

The files in this folder are under the [MIT license](LICENSE).
