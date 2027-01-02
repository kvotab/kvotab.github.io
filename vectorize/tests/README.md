# Tests for vectorize.html

Six files for what is worked out, in Node with no page and no browser, and two
for the page, in a headless Chrome and in Safari's engine. None needs a file:
every picture is painted by the test, so its true lines, colours and light are
known, or is the page's own sample.

| File | What it is about | Checks |
|---|---|---|
| `test-trace.js` | `vectorize-trace.js`: tracing in one colour, the black lines of a cartoon, the edits | 72 |
| `test-colour.js` | `vectorize-colour.js`: tracing in colours, and what a picture is like | 107 |
| `test-light.js` | `vectorize-light.js`: uneven light, and light with a tint | 50 |
| `test-frame.js` | `vectorize-frame.js`: crop, turn, straighten, and the sheet of paper in a photograph | 27 |
| `test-out.js` | `vectorize-out.js`: SVG, DXF and a PNG's density, and how large an SVG is | 34 |
| `test-poster.js` | `vectorize-poster.js`: the PDFs | 79 |
| `test-ui.py` | the page, in Chrome | 448 |
| `test-webkit.py` | the same, in Safari's engine | 443 |

```sh
for t in trace colour light frame out poster; do node vectorize/tests/test-$t.js; done
python3 -u vectorize/tests/test-ui.py              # all of it
python3 -u vectorize/tests/test-ui.py edit crop    # or some of its parts
python3 -u vectorize/tests/test-webkit.py          # and the same parts in Safari's engine
```

Each exits 0 when every check passes. `pictures.js` is what the Node tests share:
pictures painted from a formula (`image`, `colourImage`, which also says where
black is), noise and softness put on them, a JPEG's own losses (`jpeg`: its
quantisation tables, its colour kept for every second pixel), and the traced
path read back, sampled and filled again, to be laid over the truth.

## test-trace.js

- **Outlines are right:** a ring is two outlines wound opposite ways, on its
  true radii within 0.3 px, in a handful of curves; smoothing takes the pixel
  steps out of a hard-edged circle without changing its size; specks go by
  area; light lines on a dark ground; a checkerboard's every outline closes.
- **Faint lines** on grainy grey paper come out unbroken and as wide as a
  black line of the same width, and the paper stays paper.
- **Corners** are kept when asked for.
- **How wide the lines are,** which the pen starts at: whichever way they run,
  and among large black areas and dust.
- **Black lines only,** on a cartoon with flat fills of every kind (red, navy,
  dark brown, greys) outlined in black, clean and as a JPEG: every fill is
  paper, however dark; the black lines are traced (overlap with the true ones
  over 0.8), thin ones, crossing ones and those over bands of two colours
  unbroken, bands no wider than a line among them; lines in blue, green and red
  are let go; a solid black disc keeps its area within 5 % and has no hole where
  colour is smeared into it. A felt pen's lines are solid too, though they are
  22 px wide and no darker than a quarter of white, clean, grainy or as a JPEG,
  and in a picture of 3,000 px; a brown and a dark blue as dark as they are stay
  paper.
- **Pieces:** an outline and its holes are one piece, a disc inside a hole
  another; each seed is ink of its own piece; on a checkerboard every piece has
  one outer outline, and below half, joined at the corners, it is one piece.
- **The runner** (the worker's own code): each piece has its slice of the path,
  its box and its seed; removing by the seed takes a ring out, hole and all, and
  leaves the disc inside it, and holds as the settings change; an erased stroke
  cuts a bar in two where it ran, within 0.3 px of its edge, and leaves the
  outlines it did not touch exactly as they were; a drawn one is ink, and
  within ink changes nothing; edits are made in their order and are undone by
  leaving them out; only what an edit touches is worked out again.
- **The largest and the smallest value near by,** which most of the above and the
  light go by: the same as looking at every value within reach, in 1,600 small
  fields, however far the reach.
- **Speed:** a 1080 × 810 doodle at 3× detail in under 15 s of the processor's
  time, its fill matching the drawing (overlap over 0.84). It is that time and
  not the clock's, so that a computer busy with other things does not fail it.

## test-colour.js

- **Flat colours:** each found as it is, with its share of the picture within
  1 %, the largest at the bottom, over 99 % of the picture in its true colour
  and no gap between two that meet; edges found within the pixel (0.12 px).
- **What a camera and a JPEG do:** noise of up to 9 levels, soft edges and
  colour smeared over 2 × 2 pixels make no colour of their own; the grey edge
  between two strong colours is no black line, and a black line there is one.
- **Black lines** lie on top, and under them the colours meet; left out, no gap
  shows; a navy disc and dark green leaves are colours.
- **Thin lines** in colour, down to 0.7 px, each in its own colour and unbroken,
  with a share that is what they cover.
- **How many colours:** as many as there are to see, or as many as asked for;
  one fewer puts two together and leaves the others.
- **Specks** go by their true area, with their colour, and leave no hole.
- **Edits:** a part taken out is closed over by what is round it, the sky or, of
  two neighbours, each from its own side; erased is paper; a stroke in a colour
  goes under the black lines and one in black on top; colours changed, shown the
  same or left out; each made one by one gives the drawing of all at once.
- **Large pictures** are worked on smaller and drawn in their own pixels; one
  printed in dots, 160,000 of them, has a shape for each.
- **What a picture is like:** coloured or not, with black lines or not, light on
  a dark ground or not, which the page's offers go by; and a sheet of paper on a
  table judged by itself, whatever the table is.

## test-light.js

Drawings lit by the test from one side, with a shadow over them: evened out, the
paper is white all over and the traced drawing the one that was drawn (overlap
over 0.93), where without it is not; black lines stay as dark, dark areas dark,
grain in the shade is not brought up as faint lines are, and even light is left
as it is, to within 6 levels. A sheet that lies on a table, dark or pale, and
takes up a third of the picture, keeps all of its drawing, a pencil line too,
and the table comes out as a few shapes and not as a heap of specks.

The light's own tint goes as well. By a lamp, by a window and by both at once
the drawing is the one it is in white light (overlap over 0.9); on brown paper, a
yellow pad and a red card it is the ink alone; a page by lamplight inside a white
border is no black page; and the light is read from the sheet, not from a larger
table nor from a small thing that is brighter.

In colour the areas keep their colours: a pale blue in yellow light, skin beside
cream, a blue box where the light falls off steeply. And the paper is one white,
at the edge of a shadow and beyond a thick bar too. A drawing coloured in within
black outlines has each colour the same from end to end, close up to the
outlines, and those as black as they were; so has one filled in from side to
side, with paper only in gaps between the colours or round it all, or with a
grey stripe that is none.

Whether the light is uneven is told by the paper alone: a shadow over a drawing
in colours is, and so is one over a white sheet and the pale table it lies on;
neither the edges of the colours nor of the sheet are, nor a white sun and a
grey cloud in a picture that is coloured all over.

## test-frame.js

Sheets of paper photographed by the test, with a camera whose place and lens are
known: a sheet's proportions within 2 % from six places; its four corners found
within 3 px of 800, on a table lighter or darker, in a warm light, running out
of the picture, or with a note, a thumb or two magnets over its edges (2 px);
none found where there is none. And turning, mirroring and cropping, pixel for
pixel; edits that go through a frame and come back as they were.

## test-out.js, test-poster.js

What is written is read back. An SVG's size and layers, and the size of one that
is opened, in any unit or none. A DXF as pairs of a code
and a value, each shape a closed line on its colour's layer, in millimetres, the
right way up and within 0.03 mm of the curve at any size. A PNG's density. The
poster: reading path data (arcs, Q and T, flags written together, malformed data
refused, but of an SVG's own read up to the fault, as browsers do), where an
arrowhead on a path points, the layout of the sheets, the PDF, whose pages are read back with
their clips and marks, an SVG file printed as it is, and the PDF of one page.

## test-ui.py

The page, with a real mouse, real keys and real fingers over the DevTools
protocol (`driver.py`). Twenty parts, each in a tab of its own with storage
of its own, a few at a time; its docstring says what each is about. The
clipboard, the printer and the saving of files are stand-ins throughout. The
drawing is judged by its paths, asked at a place whether they fill it, and by
the colours on the screen there; the files saved are read back. An SVG on the
poster is laid over the browser's own drawing of it, for a dozen SVGs with what
is easily got wrong: arrowheads, clips, symbols, opacity, broken paths.

Serve the repository and start Chrome, muted, first; `test-ui.py` says how. It
looks for them on ports 8861 and 9361.

| To | Set |
|---|---|
| use other ports | `VZ_HTTP_PORT`, `VZ_CDP_PORT` |
| try a copy of the site at an address of its own | `VZ_SITE` |
| run more or fewer parts at a time (4) | `VZ_AT_ONCE` |
| wait longer or shorter for a thing before it is a failure (40 s) | `VZ_WAIT` |
| slow the page's thread so many times, or its requests by so many ms | `VZ_SLOW`, `VZ_LAG` |

Nothing is given a length of time to happen in. The page says on the drawing
itself whether it is still tracing (`aria-busy` on the SVG), and everything else
is asked for until it is so; so a slow computer makes the test slower, not wrong.

## test-webkit.py

The parts of `test-ui.py`, with their checks, in the engine Safari has: a
WKWebView that is on no screen, in a small program (`webkit-page.swift`) that
the test builds and talks to over its pipes. It needs a Mac with Xcode's command
line tools, and the server, but no Chrome. A page there cannot be given a real
mouse or real keys from outside, so what they do is made in the page: the events
of a press, a drag, a key or a finger in their order, and what a browser does by
itself at each. What the engine does with a real pointer is therefore not tested
here, nor a phone. Its storage is that of a private window.

Two parts are only here. `narrow` looks at the page at a phone's width. `paper`
prints, to a PDF file and never to a printer, and measures what is on it: one
sheet, the drawing in the middle, as wide as it was asked to be or as the sheet
has room for. Safari lays a printed page out in ways of its own, and the page
has a layout for it.

`VZ_SHOTS=<folder>` keeps a picture of each part's end; `VZ_HTTP_PORT`,
`VZ_SITE`, `VZ_AT_ONCE` and `VZ_WAIT` are as above.
