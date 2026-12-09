# Tests for proj.html (Swedish Coordinate Conversions)

Two suites. The first runs in Node and needs nothing else:

    node resources/tests/proj/test-core.js      # the conversions, under a second

`test-core.js` loads the page's own scripts (`gausskruger.js`,
`lat_lon_conv.js`, `sweref99-zones.js`, `proj-grids.js`) as the page and its
bulk worker load them, and checks the grids (six RT 90 zones and thirteen
SWEREF 99 ones, which are national, the SWEREF 99 parameters), SWEREF 99 TM
at Stockholm against EPSG:3006, every grid at four places to the millimetre
and back, every grid there and back over Sweden, the zones a place is in
(Sweden's land and sea for a national grid, inside Lantmäteriet's border on
land and out to the edge of the economic zone at sea, the longitude band
within it for a local RT 90 zone, its municipalities and the sea beyond them
for a local SWEREF 99 zone: towns, places at the coast, on islands and on
lakes, an exclave, the sea beyond the territorial limit, and places on both
sides of the border where Lantmäteriet and Marine Regions draw it apart),
that the twelve local SWEREF 99 zones fill the territory one zone to a
point, latitudes and longitudes read and written in the three formats with
their rounding, a bulk row's result (valid, outside, or an error and its
message), and the worker's progress and results. Its tables hold what the page computed before its scripts were
reorganised; how that was checked, and where the page now gives other
answers, are in its header.

The second drives the page in headless Chrome:

    python3 resources/tests/serve.py 8874
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" \
      --headless=new --remote-debugging-port=9374 --no-first-run \
      --user-data-dir=/tmp/pjtest --disable-gpu --mute-audio about:blank

    python3 resources/tests/proj/test-ui.py      # about 40 s

Check the ports first with `lsof -nP -iTCP:<port> -sTCP:LISTEN`: other
sessions use ports too. `PJ_HTTP_PORT` and `PJ_CDP_PORT` choose others. The
page loads Leaflet (from unpkg, or jsDelivr) and the map tiles from the
network.

`test-ui.py` uses the page as a visitor does. The position: opened from a
link (`?lat=&lon=&zoom=&rt90=&sweref=` as Copy link writes it, and the old
converter's `?latlong=`, `?rt90=` and `?sweref99tm=`), typed or pasted into
any field (the others follow at once, the field typed in is written as read
when left, and tabbing through the fields never moves the position), typed in
a grid (spaces between the thousands, a decimal comma, a field that holds no
number), and clicked on the map. The grid panels: another projection, Show
zone, the outline (a national zone Sweden's territory, solid, and no
coastline; a local RT 90 zone the territory cut to its band, dashed; a
local SWEREF 99 zone's municipalities dashed, the sea beyond them dotted)
and the out-of-zone flag, the panel typed in too, and
Malmö and Ven in 13 30. The map's buttons and the help text, and the site's
footer kept over the map in a window too short for it. The bulk list:
the delimiter (spaces too, and decimal commas between them), a header row,
the columns chosen (by the names a header gives them, the pair the source
grid reads, chosen again for another source grid until chosen by hand; kept
while the list is edited, chosen afresh for Example or a file, the same
column for both an error), a number with a space elsewhere than between
thousands, comments and blank lines, empty cells, Ctrl+Enter, Add to Bulk
(as the list's rows are written, an empty field between spaces as `""`), a
file
loaded, loaded again, too large, dropped; the worker's progress and the same
results without a worker, 200 rows at a time; Cancel, Clear, another
projection and typing each stopping a conversion; 2,000 pins at most, the
table and its note, the filter and the search, Show, the output's separator
and decimals, the CSV downloads, Copy result, what is said when there is
nothing to convert, copy or download, Swap and the page's own self-tests. The
settings remembered over a visit, and stored settings that do not read. The
map when Leaflet does not come at once (the test blocks its sources, or holds
its requests): from jsDelivr when unpkg does not serve it, with nothing
reported; with neither, the page whole without a map (its box says so, its
buttons are off, a position typed is converted, Copy link keeps the zoom,
a bulk list is converted, and Show says there is no map); and held back, the
box saying after a second that the map is coming, which then opens on the
marker, the zones and the pins the page shows by then. And no error on the
page throughout.

The page is also in suites of `resources/tests/site/`: `test-actions.py
proj.html` (every `data-on-*` name wired), `test-chrome-bulk-worker.py` (the
worker against the page's thread, and the zones' in and out at the border),
`test-chrome-map-theme.py` (the street tiles and outlines in light and dark),
and the site-wide checks of buttons, full window, the menu and icons. Of
those, `test-actions.py`, `test-chrome-map-theme.py` and
`test-chrome-full-window.py` take `SITE_HTTP_PORT` and `SITE_CDP_PORT`; the
others are on 8765 and 9222.

## The territory and the local zones

What decides whether a point is in Sweden, for a national grid and within a
local RT 90 zone's band, is `sweden_territory` in `sweref99-zones.js`, and
whether it is in a local SWEREF 99 zone, `sweref99_zone_areas` there: the
zone's municipalities, as Lantmäteriet's borders draw them, with their lakes
and their sea out to the territorial limit, and beyond that the part of the
economic zone nearest them. The territory is the twelve zones'
municipalities joined, and the economic zone beyond them.
`scripts/gen-sweref99-zones.py` writes both from Lantmäteriet's Kommun, Län
och Rike Nedladdning (CC BY 4.0, free from Geotorget with an account, and not
in the repo), and takes the economic zone from Marine Regions' ring of
Sweden's land and economic zone, which is in the repo
(`resources/data/proj/marine-regions-sweden.json`, CC BY 4.0):

    python3 scripts/gen-sweref99-zones.py ~/Downloads/kommun-lan-rike_aktuell.zip

It needs numpy and shapely 2.1, and holds the municipalities of each zone by
code: if Lantmäteriet's file has a municipality it does not know, or lacks
one, it stops and names them. Run it again when the borders change, then
both suites; the generator checks that the zones fill the territory once,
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
