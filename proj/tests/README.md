# Tests for proj.html (Swedish Coordinate Conversions)

Five suites. Three run in Node and need nothing else:

    node proj/tests/test-core.js      # the conversions, about 3 s
    node proj/tests/test-read.js      # what is read and written as text, about a second
    node proj/tests/test-proxy.mjs    # the proxy for addresses, about 5 s

The first two load the page's own scripts as the page and its worker load them,
each into a context of its own (`node.js`, which also counts the checks).

`test-core.js` checks the grids (six RT 90 zones and thirteen SWEREF 99 ones,
which are national, the SWEREF 99 parameters): against Lantmäteriet's own
control points for RT 90 and SWEREF 99 TM and its example of a step from one
RT 90 zone to another, to the millimetre; SWEREF 99 TM at Stockholm against
EPSG:3006; every grid at four places to the millimetre and back; every grid
there and back over Sweden; and pairs typed to the millimetre in every grid,
which come back as they were typed. Also that there is no pair where a grid
does not reach, and no place for numbers that are none; the zones a place is
in (Sweden's land and sea for a national grid, inside Lantmäteriet's border on
land and out to the edge of the economic zone at sea, the longitude band
within it for a local RT 90 zone, its municipalities and the sea beyond them
for a local SWEREF 99 zone: towns, places at the coast, on islands and on
lakes, an exclave, the sea beyond the territorial limit, and places on both
sides of the border where Lantmäteriet and Marine Regions draw it apart), and
which local zones the page names there; that the twelve local SWEREF 99 zones
fill the territory one zone to a point, and that no place falls between two RT 90
strips; latitudes and longitudes read and
written in the three formats with their rounding, decimals as part of the
figure they stand right after, in whichever field; a list's row (valid,
outside and of what, or an error and its message); and the worker's progress
and results. Its tables hold what the page computed before its scripts were
reorganised; how that was checked, and where the page now gives other answers,
are in its header.

The five local RT 90 zones are reached by way of the national one, 2.5 gon V,
as Lantmäteriet prescribes. Their values in the table are not the page's own
but a separate implementation's (Krüger's series to the sixth order, after
Karney, J. Geodesy 85, 2011), which has all nineteen grids within 0.7 mm of
the page.

`test-read.js` checks one number and one angle as people and programs write
them; some 230 texts pasted into the box at the top (pairs in any notation and
either order, in a grid with and without its name, links to maps, points as
GIS programs write them, numbers that are a place in several local zones, and
what is no position); which words are an address and which a place's name, and
what the box makes of OpenStreetMap's answers, which are made up here; a list's
delimiter, header, columns and lines, a column that only counts the rows, and
the grid its numbers are surely in; lists whose numbers have the delimiter in
them too, decimal commas between commas or spaced thousands between spaces; and
three places in some 3,200 ways of writing them (notation, decimal mark,
separator, what else is in the row, a header or none), each of which has to be
read as those three places; files opened as a list, in the encodings that
Windows and Excel write, and what is refused and in what words; and the
converted list written as CSV, GeoJSON, KML, GPX and a workbook, which is read
back. GPX and KML are opened in the browser's test, whose parser they need.

`test-proxy.mjs` checks the proxy that can ask Nominatim for all of the site's
visitors (`proj/proxy/`). Its rules run with a clock that the test turns and a
Nominatim that answers when the test says: never two questions on their way, and
never less than a second between an answer and the next, also over three days of
visitors who come at random; what is kept and for how long, that neither the
words nor the visitor are stored, and what is still known when the object has
been put away; what each kind of refusal does; and the limits for a day and for
one visitor. The Worker is spoken to as the page does, with a server in
Nominatim's place: which pages are let in, what is passed on, and what is
answered. And what the page asks is held against what the proxy asks for it, and
the settings in `wrangler.toml` against the page's. With `--cloudflare` the
Worker runs in Cloudflare's own runtime, by `npx wrangler dev`, which needs no
account and takes about 20 s.

The fourth drives the page in headless Chrome:

    python3 resources/tests/serve.py 8874
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" \
      --headless=new --remote-debugging-port=9374 --no-first-run \
      --user-data-dir=/tmp/pjtest --disable-gpu --mute-audio about:blank

    python3 proj/tests/test-ui.py            # every part, about 20 s
    python3 proj/tests/test-ui.py box files  # those parts
    python3 proj/tests/test-ui.py -v box     # every check said, not only those that fail

Check the ports first with `lsof -nP -iTCP:<port> -sTCP:LISTEN`: other
sessions use ports too. `PJ_HTTP_PORT` and `PJ_CDP_PORT` choose others. Leaflet
comes from the network (unpkg, or jsDelivr). What else the page would ask
others for is answered by stand-ins in `page.py`, the driver: the map's
pictures by a grey one, and Wikidata, OpenStreetMap's Nominatim and the proxy in
front of it by what the test gives them. The clipboard is a stand-in too, so
that yours is left alone. A request to anywhere else is an error, and so is any
error on the page.

Each part has a browser context of its own, with its own storage and
permissions, so that they run side by side; `PJ_AT_ONCE` (4) says how many at a
time. Nothing is given a length of time to happen in: the page is asked until
the thing is so, for ten seconds and at least ten times, however slow the
machine is; the map once it has been at rest for three frames; and a control is
pressed with the mouse where it stands, once it is what the pointer reaches.

| Part | What it does |
|---|---|
| `start`, `short_window` | the page as it opens, and the site's footer over the map in a window too short for it |
| `links` | opened from a link: `?lat=&lon=&zoom=&rt90=&sweref=` as Copy link writes it, as close as the map goes, and the old converter's `?latlong=`, `?rt90=` and `?sweref99tm=` |
| `typed`, `pasted` | the position typed into any field, or pasted into one as a pair, a link or lines; the other fields follow, the one typed in is written as read when left (not when it is the window that is left), and tabbing through never moves the position; what cannot be read stays, marked, and why is said |
| `zones` | another grid, the local zone named and taken, Show zone and Whole zone, the outlines, the fields flagged and what is said in words |
| `box`, `places`, `addresses` | the box at the top: positions, links, zones to choose among, several lines as a list, its keys; places by name and addresses, each looked for in the other's source when its own has none; Wikidata and Nominatim busy, slow, or out of reach; and Nominatim's rules: asked only on Enter, once for each address, at least a second apart, told which site asks, and credited |
| `at_home` | the page at `https://kvotab.se/proj.html`, whose files come from the test's server: addresses are asked of the proxy (`proj/proxy/`), and of nobody else when it does not answer |
| `on_the_map`, `my_position`, `menus` | clicked and dragged on the map, beside its buttons too, its buttons, the pointer's coordinates, a place asked for as the map zooms, Previous; the device's position, given or refused, or given when something else has been chosen meanwhile; Open in, and the menus by keyboard |
| `late_searches`, `the_keyboard` | a name's answer that comes when the page has gone elsewhere; and what the Tab key comes to, in windows 760, 680 and 600 high: nothing behind the title bar or the footer, no pin, the box's list shut as it is left, and `/` from a tick box, a list and a menu |
| `list_read`, `list_columns`, `list_kept` | the list read and converted as it changes: what splits it, its header, its columns and its line numbers; numbers in another grid; Example, Clear, Earlier list, Add to list, and what is typed in the middle of it |
| `files`, `saved` | files of each kind opened, dropped, one or several, and refused; the Excel part of the page coming empty; the converted list saved as each kind, opened again |
| `runs` | long lists: the worker's progress and the same results without a worker, 200 rows at a time; Cancel, Clear, another grid and another list each stopping a conversion, and a worker that sends an error as it is stopped; 2,000 pins at most, and as many rows of the table |
| `results`, `settings` | the text, the table and the pins; the filter and the search, Show, a pin pressed; how it is written; Copy; the settings remembered over a visit, and stored ones that do not read |
| `info`, `phones` | the (i) panels, and windows of 390, 375, 360 and 320 dots: nothing cut off, a pair's fields one under the other in the last, no field that makes a phone zoom in, buttons a finger can hit; and a menu in one of 280 |
| `without_the_map` | Leaflet from jsDelivr when unpkg does not serve it, or serves something else; with neither, the page whole without a map; and held back, the map made later on what the page shows by then |

The page is also in suites of `resources/tests/site/`: `test-actions.py
proj.html` (every `data-on-*` name wired), `test-chrome-bulk-worker.py` (the
worker against the page's thread, and the zones' in and out at the border),
`test-chrome-map-theme.py` (the street tiles and outlines in light and dark),
and the site-wide checks of buttons, full window, the menu and icons. Of
those, `test-actions.py`, `test-chrome-map-theme.py` and
`test-chrome-full-window.py` take `SITE_HTTP_PORT` and `SITE_CDP_PORT`; the
others are on 8765 and 9222.

The fifth, on a Mac with Xcode's command line tools (`swiftc`), has the page
in Safari's engine, in a wide window and in one as narrow as a phone, side by
side:

    python3 proj/tests/test-webkit.py            # about 10 s
    python3 proj/tests/test-webkit.py <folder>   # and keeps a picture of each there

It builds the program of the drawing game's tests
(`cyklar/tests/webkit-phone.swift`: a WKWebView off every screen) into the
temporary folder, and starts a server of its own on a free port, which gives
the map a grey picture and answers in Wikidata's and Nominatim's place. `webkit.js` is what
runs in the page. It goes through it once, by events of its own making: the
box, a place and an address, a pair pasted, the map's zooms, Whole zone, a menu, the list, each kind of
file saved and opened again, the worker, an (i) panel and the page's own
tests. What each rule of the page is, `test-ui.py` checks; this one is for
what an engine may do in a way of its own.

## The territory and the local zones

What decides whether a point is in Sweden, for a national grid and within a
local RT 90 zone's band, is `sweden_territory` in `sweref99-zones.js`, and
whether it is in a local SWEREF 99 zone, `sweref99_zone_areas` there: the
zone's municipalities, as Lantmäteriet's borders draw them, with their lakes
and their sea out to the territorial limit, and beyond that the part of the
economic zone nearest them. The territory is the twelve zones'
municipalities joined, and the economic zone beyond them.
`proj/scripts/gen-sweref99-zones.py` writes both from Lantmäteriet's Kommun, Län
och Rike Nedladdning (CC BY 4.0, free from Geotorget with an account, and not
in the repo), and takes the economic zone from Marine Regions' ring of
Sweden's land and economic zone, which is in the repo
(`proj/data/marine-regions-sweden.json`, CC BY 4.0):

    python3 proj/scripts/gen-sweref99-zones.py ~/Downloads/kommun-lan-rike_aktuell.zip

It needs numpy and shapely 2.1, and holds the municipalities of each zone by
code: if Lantmäteriet's file has a municipality it does not know, or lacks
one, it stops and names them. Run it again when the borders change, then
the suites; the generator checks that the zones fill the territory once,
and `test-core.js` checks it again as the page tests points.

The borders are simplified to about 200 m: 61 km² of 532,000 change zone,
and Sweden's border is at most 257 m from Lantmäteriet's, half of it within
14 m. So within that of where two zones meet, a point may be given to the
neighbour, and within that of the border, put on its other side. An exclave
under 0.1 km² goes to the zone around it; the Swedish islands in the Torne
river that Finnish water parts from the rest are rings of their own. Marine
Regions' ring has a land border too, drawn less finely than Lantmäteriet's,
by up to 2.8 km: the strips where it runs outside Lantmäteriet's border, on
land or in narrow waters, are left out (96 km²), and what Lantmäteriet holds
outside it is in (176 km²).
