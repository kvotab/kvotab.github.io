# Blockmodellen

Learn the bar model (*blockmodellen*, the Singapore model method) for maths
word problems: short explanations, worked examples to step through, and
problems where you draw the model yourself, one step of the method at a time.
Part and whole, comparison, times as many, fractions, before and after, ratio
and percentages. There is practice of one kind or of all of them, a test,
sheets of problems to print, and a board for the problems in a school book,
which says whether a model you have drawn is enough to work out the answer.
The page is in Swedish, written for pupils of about twelve.

What has been done is kept in the browser. A link carries it to another device,
and another kind of link carries a model you have drawn: both have all of it in
the address, after the `#`. A family can have it, and the models, on all their
devices ([`family/`](../family/README.md)); nothing else is sent anywhere.

**Page:** [`blockmodellen.html`](../blockmodellen.html) · **On the web:** <https://kvotab.se/blockmodellen.html>

## Running it

`blockmodellen.html` stays at the top of the repository, so that its address on
the site does not change. It loads its own files from this folder, the site's
shared ones from `resources/` and `vendors/`, and for the family's devices
those in `family/` and the drawing game's QR code (`cyklar/js/cyklar-qr.js`). To
run it from a copy of the repository, serve the repository's top folder:

```sh
python3 resources/tests/serve.py 8000
```

and open <http://127.0.0.1:8000/blockmodellen.html>.

### Only this tool

To fetch this tool without the rest of the repository:

```sh
git clone --depth 1 --filter=blob:none --sparse https://github.com/kvotab/kvotab.github.io.git
cd kvotab.github.io
git sparse-checkout set blockmodellen family cyklar resources vendors
```

That fetches this folder, the family link, the drawing game with its QR code and
the site's shared `resources/` and `vendors/`, with the pages at the top of the
repository but not the history (drop `--depth 1` to have it). Serve it as above.
The other pages come along, but each needs its own folder.

## What is in this folder

| Path | What it is |
|---|---|
| `js/blockmodellen-problems.js` | the problems, made from templates with numbers drawn at random, so that there is always a new one; the lessons |
| `js/blockmodellen-draw.js` | drawing a model in SVG, and the drawing rules |
| `js/blockmodellen-game.js` | stars, days in a row, badges, what is remembered, and how it goes to another device |
| `js/blockmodellen-own.js` | the pupil's own models: what one is, what its numbers say about its question mark, and how one goes in a link |
| `js/blockmodellen-dom.js` | the small tools the other files share: elements, icons, rows of choices, number keys |
| `js/blockmodellen-sheet.js` | the cheat sheet |
| `js/blockmodellen-results.js` | how it is going: the days, the kinds, the badges, and the problems of a lesson once more |
| `js/blockmodellen-board.js` | the board a model is drawn on, and what the page says of a drawing |
| `js/blockmodellen-rita.js` | the tab *Rita*, for models of one's own |
| `js/blockmodellen-paper.js` | what is printed, and a model as a picture |
| `js/blockmodellen-family.js` | what a family's devices share of all this, and how what two devices have is put together |
| `js/blockmodellen.js` | the page: the lessons, the steps, practice, the test, the addresses |
| `css/blockmodellen.css` | the layout, on a screen and on paper |
| `tests/` | the tests |

## Addresses

A lesson, a kind of practice and a tab each have an address, to bookmark or to
send to a class:

| Address | What it opens |
|---|---|
| `#jmf-2` | a lesson: its chapter and its number, here *Rita själv* under *Jämförelse* |
| `#ova-jmf` | practice of one kind |
| `#ova-blandat`, `#ova-kluriga` | practice of all kinds, or of those missed before |
| `#prov` | a test |
| `#trana`, `#rita`, `#fusklapp` | a tab |

The chapters are `start`, `delhel`, `jmf`, `lika`, `ggr`, `sumdiff`, `brak`,
`rest`, `fore`, `forh` and `mix`; the kinds are those between the first and
the last.

## Tests

```sh
node blockmodellen/tests/test-problems.js    # every template from 400 seeds, checked against itself
node blockmodellen/tests/test-game.js        # stars, days in a row, badges, what is kept
node blockmodellen/tests/test-own.js         # the pupil's own models, and what is said of them
node blockmodellen/tests/test-family.js      # what a family's devices share, and how it is put together
python3 blockmodellen/tests/test-ui.py       # the page; needs a server and a headless Chrome
python3 blockmodellen/tests/test-family-ui.py # a family's devices: starts what it needs
```

[tests/README.md](tests/README.md) says what each test checks and against what,
and how to start the server and the headless Chrome that the browser tests
drive.

## Licence

Kvot AB's code in this folder is under the MIT licence: see [LICENSE](LICENSE).
The problems are written for this page. Everything the site uses from others is
listed in [THIRD-PARTY-NOTICES.md](../THIRD-PARTY-NOTICES.md).
