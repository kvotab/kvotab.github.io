#!/usr/bin/env python3
"""
Writes the end of proj/js/sweref99-zones.js: sweden_territory, what
proj.html counts as Sweden, and sweref99_zone_areas, the twelve local
SWEREF 99 zones. The page tests a point against them to say whether it is in
a zone, and its map draws them.

A local zone is the municipalities Lantmaeteriet assigns to it
(ZONE_MUNICIPALITIES, by municipality code), and the municipalities' borders
are Lantmaeteriet's Kommun, Laen och Rike Nedladdning. It is free, under
CC BY 4.0, from Geotorget, where downloading takes an account, and it is not
in the repo:

    https://geotorget.lantmateriet.se/geodataprodukter/kommun-lan-rike-nedladdning-api

Give the file as downloaded, or the GeoPackage in it:

    python3 proj/scripts/gen-sweref99-zones.py ~/Downloads/kommun-lan-rike_aktuell.zip

A municipality there holds its water: its lakes, and at the coast the sea out
to the limit of the territorial sea. So the zones' municipalities hold every
point of Sweden's land and territorial sea once, and the territory is those,
joined, and the economic zone beyond them, out to the median lines with the
neighbours. The economic zone comes from Marine Regions' ring of Sweden's
land and economic zone (MARINE_REGIONS, in the repo, CC BY 4.0). That ring
has a land border too, drawn less finely than Lantmaeteriet's (by up to
2.8 km): where it runs outside Lantmaeteriet's border, on land or in narrow
waters, it makes strips, which are left out. Each zone has the part of the
economic zone nearest it, its "beyond".

How.

  1. Each zone's municipalities are joined, and an exclave smaller than
     MIN_PART_AREA goes to the zone around it. The zones are simplified
     together, as a coverage (Visvalingam-Whyatt, SIMPLIFY_TOLERANCE), so
     that two zones still share the border between them; Sweden's border is
     simplified with them.
  2. The zones are taken into the plane the page tests in (see below), and
     what Marine Regions' ring holds beyond them falls into pieces. A piece
     narrower on average than THIN_WIDTH metres is a strip where the two
     borders part, and is left out (the strips are at most 0.5 km wide on
     average); the others are the economic zone (10 km and more). The
     territory is the zones and the economic zone. A piece of the economic
     zone that borders one zone only goes whole to that zone.
  3. The other pieces go to the nearest zone. The zones' outer edges are
     sampled every SAMPLE_SPACING metres, the samples' Voronoi cells (in
     SWEREF 99 TM, true to 0.2 % over Sweden) joined by zone, and the lines
     where two zones' cells meet simplified (Douglas-Peucker,
     SIMPLIFY_TOLERANCE).
  4. Those lines, the zones' borders and the territory's edge are noded and
     cut into faces. A face inside a zone is in its municipalities; any other
     face of the territory is beyond, in the zone of its piece, or the zone
     nearest it.

So the zones fill the territory with no gap and no overlap. The script checks
that on the shapes, and again on a grid of points tested against the rings
as written, the way the page tests them. Run it again when Lantmaeteriet's
borders change.

Needs numpy and shapely 2.1 or later (GEOS 3.12 or later).
"""
import json
import math
import os
import pathlib
import re
import shutil
import sqlite3
import sys
import tempfile
import zipfile

import numpy as np
import shapely
from shapely.geometry import MultiPoint, Polygon

SIMPLIFY_TOLERANCE = 200.0  # metres: the zones' borders, and the lines between them beyond
MIN_PART_AREA = 0.1e6       # square metres: an exclave smaller goes to the zone around it
SAMPLE_SPACING = 250.0      # metres between samples of a zone's outer edge
THIN_WIDTH = 2000.0         # metres: a piece of Marine Regions' ring narrower on average is a strip
DECIMALS = 5                # of a degree: about a metre
NODE_MARGIN = 5.0           # metres a dividing line runs past the pieces it divides
GRID_STEP = 0.01, 0.02      # degrees of latitude and longitude between the last check's points

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
ZONES_JS = os.path.join(ROOT, 'proj', 'js', 'sweref99-zones.js')
MARINE_REGIONS = os.path.join(ROOT, 'proj', 'data', 'marine-regions-sweden.json')

BLOCK_START = '/* sweden_territory and sweref99_zone_areas: written by proj/scripts/gen-sweref99-zones.py */'
BLOCK_END = '/* end of sweden_territory and sweref99_zone_areas */'

TERRITORY_COMMENT = """/*
  What counts as Sweden. A national grid's zone holds a point when these
  rings do, a local RT 90 zone when they do and its band of longitude does
  (point_in_zone_bounds in proj-grids.js), and the map draws them as the
  zone's outline, cut to the band for a local RT 90 zone. On land, and at
  sea out to the limit of the territorial sea, they are Sweden as
  Lantm\u00e4teriet's municipal borders draw it (Kommun, L\u00e4n och Rike
  Nedladdning, \u00a9 Lantm\u00e4teriet, CC BY 4.0): the municipalities of the
  zones below, joined, so that the border with Norway and Finland is
  simplified as theirs are, to about 200 m. Beyond is the economic zone, out
  to the median lines with the neighbours: Flanders Marine Institute,
  Maritime Boundaries Geodatabase, the union of the ESRI country boundaries
  and EEZ version 12 (marineregions.org, CC BY 4.0), generalised to 100 m.
  Rings of [lat, lon]; a point is in Sweden when an odd number of them hold
  it. A Swedish island in the Torne river that Finnish water parts from the
  rest is a ring of its own.
*/"""

ZONES_COMMENT = """/*
  The local zones, which decide whether a point is in one
  (point_in_zone_bounds in proj-grids.js), and which the map draws.
  "municipalities" is the zone's municipalities as Lantm\u00e4teriet's borders
  draw them, joined and simplified to about 200 m: their land and lakes, and
  at the coast the sea out to the limit of the territorial sea. "beyond" is
  the economic zone nearest the zone, out to the territory's edge. The twelve
  zones hold every point of sweden_territory once, and no other point. Rings
  of [lat, lon]; a hole is a ring of its own, so a point is in
  municipalities, or beyond, when an odd number of their rings hold it.
*/"""

# The municipalities of each local zone, by municipality code (kommunkod), as
# Lantmaeteriet assigns them.
ZONE_MUNICIPALITIES = {
    'sweref_99_1200': '''
        1382 1383 1384 1401 1402 1407 1415 1419 1421 1427 1430 1435 1438 1439 1440 1441
        1460 1461 1462 1463 1480 1481 1482 1484 1485 1486 1487 1488 1489 1492 1730 1765
        1784''',
    'sweref_99_1330': '''
        0617 0642 0643 0662 0665 0680 0683 0765 0767 0781 1214 1230 1231 1233 1256 1257
        1260 1261 1262 1263 1264 1265 1266 1267 1270 1272 1273 1275 1276 1277 1278 1280
        1281 1282 1283 1284 1285 1286 1287 1290 1291 1292 1293 1315 1380 1381 1442 1443
        1444 1445 1446 1447 1452 1465 1466 1470 1471 1472 1473 1490 1491 1493 1494 1495
        1496 1497 1498 1499 1715 1737 1760 1761 1762 1763 1764 1766 1780 1781 1782 1783
        1785 2021 2023 2039''',
    'sweref_99_1415': '''
        2309 2321 2326 2361 2380''',
    'sweref_99_1500': '''
        0509 0512 0513 0560 0580 0583 0584 0586 0604 0682 0684 0685 0686 0687 0760 0761
        0763 0764 0780 0862 1060 1080 1081 1082 1083 1814 1860 1861 1862 1863 1864 1880
        1881 1882 1883 1884 1885 2026 2029 2034 2061 2062 2081 2082 2085''',
    'sweref_99_1545': '''
        2031 2080 2121 2161 2260 2303 2305 2313 2425''',
    'sweref_99_1630': '''
        0331 0381 0428 0461 0480 0481 0482 0483 0484 0486 0561 0562 0563 0581 0582 0821
        0834 0840 0860 0861 0880 0881 0882 0883 0884 0885 1904 1907 1960 1961 1962 1980
        1981 1982 1983 1984 2083 2084 2101 2104 2132 2180 2181 2182 2183 2184''',
    'sweref_99_1715': '''
        2262 2280 2281 2282 2283 2421 2422 2462 2463 2506''',
    'sweref_99_1800': '''
        0114 0115 0117 0120 0123 0125 0126 0127 0128 0136 0138 0139 0140 0160 0162 0163
        0180 0181 0182 0183 0184 0186 0187 0188 0191 0192 0305 0319 0330 0360 0380 0382
        0488''',
    'sweref_99_1845': '''
        0980 2284 2401 2403 2417 2418 2481 2505''',
    'sweref_99_2015': '''
        2404 2409 2460 2480 2482 2510 2523 2584''',
    'sweref_99_2145': '''
        2560 2580 2581 2582''',
    'sweref_99_2315': '''
        2513 2514 2518 2521 2583''',
}


# -- SWEREF 99 TM, as gausskruger.js computes it ---------------------------

AXIS = 6378137.0
FLATTENING = 1.0 / 298.257222101
E2 = FLATTENING * (2.0 - FLATTENING)
N = FLATTENING / (2.0 - FLATTENING)
A_ROOF = AXIS / (1.0 + N) * (1.0 + N * N / 4.0 + N ** 4 / 64.0)
CENTRAL_MERIDIAN, SCALE, FALSE_EASTING = 15.0, 0.9996, 500000.0


def to_tm(lat, lon):
    """Latitudes and longitudes to SWEREF 99 TM (easting, northing)."""
    A = E2
    B = (5.0 * E2 ** 2 - E2 ** 3) / 6.0
    C = (104.0 * E2 ** 3 - 45.0 * E2 ** 4) / 120.0
    D = (1237.0 * E2 ** 4) / 1260.0
    b1 = N / 2.0 - 2.0 * N ** 2 / 3.0 + 5.0 * N ** 3 / 16.0 + 41.0 * N ** 4 / 180.0
    b2 = 13.0 * N ** 2 / 48.0 - 3.0 * N ** 3 / 5.0 + 557.0 * N ** 4 / 1440.0
    b3 = 61.0 * N ** 3 / 240.0 - 103.0 * N ** 4 / 140.0
    b4 = 49561.0 * N ** 4 / 161280.0
    phi = np.radians(lat)
    dl = np.radians(np.asarray(lon, float) - CENTRAL_MERIDIAN)
    s = np.sin(phi)
    ps = phi - s * np.cos(phi) * (A + B * s ** 2 + C * s ** 4 + D * s ** 6)
    xi = np.arctan(np.tan(ps) / np.cos(dl))
    eta = np.arctanh(np.cos(ps) * np.sin(dl))
    k = SCALE * A_ROOF
    north = k * (xi + b1 * np.sin(2 * xi) * np.cosh(2 * eta) + b2 * np.sin(4 * xi) * np.cosh(4 * eta)
                 + b3 * np.sin(6 * xi) * np.cosh(6 * eta) + b4 * np.sin(8 * xi) * np.cosh(8 * eta))
    east = k * (eta + b1 * np.cos(2 * xi) * np.sinh(2 * eta) + b2 * np.cos(4 * xi) * np.sinh(4 * eta)
                + b3 * np.cos(6 * xi) * np.sinh(6 * eta) + b4 * np.cos(8 * xi) * np.sinh(8 * eta)) + FALSE_EASTING
    return east, north


def from_tm(east, north):
    """SWEREF 99 TM (easting, northing) to latitudes and longitudes."""
    d1 = N / 2.0 - 2.0 * N ** 2 / 3.0 + 37.0 * N ** 3 / 96.0 - N ** 4 / 360.0
    d2 = N ** 2 / 48.0 + N ** 3 / 15.0 - 437.0 * N ** 4 / 1440.0
    d3 = 17.0 * N ** 3 / 480.0 - 37 * N ** 4 / 840.0
    d4 = 4397.0 * N ** 4 / 161280.0
    As = E2 + E2 ** 2 + E2 ** 3 + E2 ** 4
    Bs = -(7.0 * E2 ** 2 + 17.0 * E2 ** 3 + 30.0 * E2 ** 4) / 6.0
    Cs = (224.0 * E2 ** 3 + 889.0 * E2 ** 4) / 120.0
    Ds = -(4279.0 * E2 ** 4) / 1260.0
    k = SCALE * A_ROOF
    xi = np.asarray(north, float) / k
    eta = (np.asarray(east, float) - FALSE_EASTING) / k
    xp = (xi - d1 * np.sin(2 * xi) * np.cosh(2 * eta) - d2 * np.sin(4 * xi) * np.cosh(4 * eta)
          - d3 * np.sin(6 * xi) * np.cosh(6 * eta) - d4 * np.sin(8 * xi) * np.cosh(8 * eta))
    ep = (eta - d1 * np.cos(2 * xi) * np.sinh(2 * eta) - d2 * np.cos(4 * xi) * np.sinh(4 * eta)
          - d3 * np.cos(6 * xi) * np.sinh(6 * eta) - d4 * np.cos(8 * xi) * np.sinh(8 * eta))
    ps = np.arcsin(np.sin(xp) / np.cosh(ep))
    dl = np.arctan(np.sinh(ep) / np.cos(xp))
    s = np.sin(ps)
    lat = ps + s * np.cos(ps) * (As + Bs * s ** 2 + Cs * s ** 4 + Ds * s ** 6)
    return np.degrees(lat), CENTRAL_MERIDIAN + np.degrees(dl)


# -- Lantmaeteriet's municipalities ----------------------------------------

def read_municipalities(path):
    """[(municipality code, shape in SWEREF 99 TM)] from Lantmaeteriet's file:
    the .zip as downloaded, or the GeoPackage in it."""
    if not zipfile.is_zipfile(path):
        return read_geopackage(path)
    with zipfile.ZipFile(path) as z, tempfile.TemporaryDirectory() as tmp:
        names = [n for n in z.namelist() if n.lower().endswith('.gpkg')]
        if len(names) != 1:
            sys.exit('%s: expected one GeoPackage in it, found %d' % (path, len(names)))
        gpkg = os.path.join(tmp, 'kommun-lan-rike.gpkg')
        with z.open(names[0]) as src, open(gpkg, 'wb') as dst:
            shutil.copyfileobj(src, dst)
        return read_geopackage(gpkg)


def read_geopackage(gpkg):
    uri = pathlib.Path(gpkg).absolute().as_uri() + '?mode=ro&immutable=1'
    try:
        con = sqlite3.connect(uri, uri=True)
        try:
            con.execute('PRAGMA trusted_schema = OFF')
            found = con.execute("SELECT column_name, srs_id FROM gpkg_geometry_columns"
                                " WHERE table_name = 'kommun'").fetchone()
            if not found or found[1] != 3006:
                sys.exit('%s: no layer kommun in SWEREF 99 TM (EPSG:3006)' % gpkg)
            column = '"' + found[0].replace('"', '""') + '"'
            rows = con.execute('SELECT kommunkod, %s FROM kommun' % column).fetchall()
        finally:
            con.close()
    except sqlite3.DatabaseError as e:
        sys.exit('%s: not a GeoPackage Lantmaeteriet\'s way (%s)' % (gpkg, e))
    return [(code, geometry(blob)) for code, blob in rows]


def geometry(blob):
    """A GeoPackage geometry: 'GP', a version, flags, an SRS id and an
    envelope whose size the flags give, then the shape as WKB."""
    blob = bytes(blob)
    envelope = {0: 0, 1: 32, 2: 48, 3: 48, 4: 64}.get((blob[3] >> 1) & 7) if blob[:2] == b'GP' else None
    if envelope is None:
        raise ValueError('not a GeoPackage geometry')
    return shapely.from_wkb(blob[8 + envelope:])


def zone_shapes(municipalities):
    """Each zone's municipalities, joined, in SWEREF 99 TM: exclaves smaller
    than MIN_PART_AREA given to the zone around them, and simplified as a
    coverage."""
    keys = list(ZONE_MUNICIPALITIES)
    zone_of = {code: i for i, k in enumerate(keys) for code in ZONE_MUNICIPALITIES[k].split()}
    have = {code for code, _ in municipalities}
    unknown, missing = sorted(have - set(zone_of)), sorted(set(zone_of) - have)
    if unknown or missing:
        sys.exit('The file\'s municipalities are not those of ZONE_MUNICIPALITIES'
                 ' (new or renumbered: %s; gone: %s). Give each its zone.' % (unknown or 'none', missing or 'none'))
    zone_parts = [[] for _ in keys]
    for i, k in enumerate(keys):
        joined = shapely.coverage_union_all([g for code, g in municipalities if zone_of[code] == i])
        zone_parts[i] = list(shapely.get_parts(joined))

    # Exclaves: a part too small to keep goes to the zone it shares the most
    # border with, measured against the municipalities around it.
    tree = shapely.STRtree([g for _, g in municipalities])
    moves = []
    for i, parts in enumerate(zone_parts):
        for p, part in enumerate(parts):
            if part.area >= MIN_PART_AREA:
                continue
            shared = np.zeros(len(keys))
            for m in tree.query(part):
                code, g = municipalities[m]
                if zone_of[code] != i:
                    shared[zone_of[code]] += shapely.intersection(part.boundary, g.boundary).length
            if shared.max() > 0:
                moves.append((i, p, int(np.argmax(shared))))
    for i, p, j in moves:
        zone_parts[j].append(zone_parts[i][p])
    gone = {(i, p) for i, p, _ in moves}
    joined = [shapely.coverage_union_all([part for p, part in enumerate(parts) if (i, p) not in gone])
              for i, parts in enumerate(zone_parts)]
    simplified = shapely.coverage_simplify(joined, SIMPLIFY_TOLERANCE, simplify_boundary=True)
    if not shapely.coverage_is_valid(simplified):
        sys.exit('The zones simplified are not a coverage.')
    print('%d municipalities in %d zones; %d exclaves under %.2f km2 given to the zone around them;'
          ' simplified at %.0f m, %.1f km2 changed zone' % (
              len(municipalities), len(keys), len(moves), MIN_PART_AREA / 1e6, SIMPLIFY_TOLERANCE,
              sum(a.symmetric_difference(b).area for a, b in zip(joined, simplified)) / 2e6))
    far = strays(shapely.coverage_union_all([g for _, g in municipalities]),
                 shapely.coverage_union_all(simplified))
    print("Sweden's border simplified: Lantmaeteriet's vertices from it, median %.0f m, 99 %% within %.0f m,"
          ' at most %.0f m' % (np.median(far), np.percentile(far, 99), far.max()))
    return keys, list(simplified)


def strays(exact, simplified):
    """How far each vertex of one shape's border is from another's border."""
    segments = []
    for ring in shapely.get_parts(shapely.boundary(simplified)):
        xy = shapely.get_coordinates(ring)
        segments.extend(shapely.linestrings(np.stack([xy[:-1], xy[1:]], axis=1)))
    tree = shapely.STRtree(segments)
    points = shapely.points(shapely.get_coordinates(shapely.boundary(exact)))
    return tree.query_nearest(points, return_distance=True, all_matches=False)[1]


# -- sweref99-zones.js ------------------------------------------------------

def read_block(src, name, opener, closer):
    """A var's JSON-like value: the text from its opener to the line that
    closes it, trailing commas taken out."""
    start = src.index('var ' + name + ' = ' + opener) + len('var ' + name + ' = ')
    end = src.index('\n' + closer + ';', start) + 2
    return json.loads(re.sub(r',\s*([}\]])', r'\1', src[start:end]))


# -- The plane the shapes are cut in ---------------------------------------
#
# Latitude and longitude, scaled to metres at 62 degrees north. The page tests
# a point against rings whose edges are straight in latitude and longitude, so
# the shapes are cut where those edges are the same straight lines, and a
# scale keeps lines straight. Distances in the plane are within 20 % over
# Sweden, which is enough for the widths and margins; the nearest zone is
# measured in SWEREF 99 TM.

PLANE_LATITUDE = 62.0
METRES_PER_DEGREE_LAT = 111132.0
METRES_PER_DEGREE_LON = 111320.0 * math.cos(math.radians(PLANE_LATITUDE))


def to_plane(lat, lon):
    return np.asarray(lon, float) * METRES_PER_DEGREE_LON, np.asarray(lat, float) * METRES_PER_DEGREE_LAT


def from_plane(x, y):
    return np.asarray(y, float) / METRES_PER_DEGREE_LAT, np.asarray(x, float) / METRES_PER_DEGREE_LON


def plane_to_tm(xy):
    east, north = to_tm(*from_plane(xy[:, 0], xy[:, 1]))
    return np.column_stack([east, north])


def tm_to_plane(xy):
    x, y = to_plane(*from_tm(xy[:, 0], xy[:, 1]))
    return np.column_stack([x, y])


def ring_shape(ring):
    a = np.asarray(ring, float)
    return Polygon(np.column_stack(to_plane(a[:, 0], a[:, 1])))


def polygonal(geometry):
    """The polygons of a geometry, lines and points left out."""
    parts = [g for g in shapely.get_parts(geometry) if g.geom_type == 'Polygon' and not g.is_empty]
    return shapely.union_all(parts) if parts else Polygon()


def read_marine_regions():
    """Marine Regions' ring of Sweden's land and economic zone, [lat, lon]."""
    with open(MARINE_REGIONS, encoding='utf-8') as f:
        return json.load(f)['ring']


def territory_of(zones, ring):
    """Sweden as the page counts it, in the plane: the zones, which hold
    Lantmaeteriet's Sweden out to the limit of the territorial sea, and the
    economic zone, what Marine Regions' ring holds beyond them but for the
    strips where its border runs outside Lantmaeteriet's."""
    sweden = shapely.union_all(zones)
    marine = ring_shape(ring)
    sea, strips = [], []
    for piece in shapely.get_parts(marine.difference(sweden)):
        (sea if 2 * piece.area / piece.length >= THIN_WIDTH else strips).append(piece)
    land = polygonal(shapely.union_all([sweden] + sea))
    # Lantmaeteriet's Sweden has no holes, and Marine Regions' ring none: a
    # hole in the two joined is sea between their two lines for one border.
    holes = [Polygon(r) for p in shapely.get_parts(land) for r in p.interiors]
    land = polygonal(shapely.union_all([land] + holes))
    print("territory %.0f km2: Lantmaeteriet's Sweden %.0f km2 and the economic zone %.0f km2, in %d pieces;"
          " left out, %d strips of Marine Regions' ring, %.1f km2; taken in, %.1f km2 outside that ring;"
          ' %d holes between the two filled, %.3f km2' % (
              km2(land), km2(sweden), km2(shapely.union_all(sea)), len(sea), len(strips),
              km2(shapely.union_all(strips)), km2(sweden.difference(marine)),
              len(holes), sum(km2(h) for h in holes)))
    return land


def zone_areas(zones_tm, ring):
    """The territory in the plane, as its faces join, and each zone's
    (municipalities, beyond) there."""
    zones = [polygonal(shapely.make_valid(shapely.transform(z, tm_to_plane))) for z in zones_tm]
    land = territory_of(zones, ring)
    rest = land.difference(shapely.union_all(zones))

    # Pieces of the rest, the economic zone: a piece goes whole to the one
    # zone it borders, or is divided.
    beside = [z.buffer(1.0) for z in zones]
    whole, divided = [], []
    for piece in shapely.get_parts(rest):
        shared = [shapely.intersection(piece.boundary, b).length for b in beside]
        if sum(1 for x in shared if x > 0) == 1:
            whole.append((piece, int(np.argmax(shared))))
        else:
            divided.append(piece)
    divided = shapely.union_all(divided)

    # The pieces divided go to the nearest zone: Voronoi cells, in SWEREF 99
    # TM, of samples of the zones' outer edges. Where two zones meet is no
    # nearer to the rest than the outer edge around it.
    outer = shapely.union_all(zones).boundary.buffer(NODE_MARGIN)
    points, labels, seen = [], [], set()
    for i, zone in enumerate(zones):
        edge = shapely.intersection(zone.boundary, outer)
        for x, y in shapely.get_coordinates(shapely.segmentize(edge, SAMPLE_SPACING)):
            key = (round(x, 2), round(y, 2))
            if key not in seen:
                seen.add(key)
                points.append((x, y))
                labels.append(i)
    labels = np.array(labels)
    reach = shapely.transform(land, plane_to_tm).envelope.buffer(100000)
    cells = shapely.get_parts(shapely.voronoi_polygons(
        MultiPoint(plane_to_tm(np.array(points))), extend_to=reach, ordered=True))
    if len(cells) != len(points):
        sys.exit('Voronoi gave %d cells for %d samples' % (len(cells), len(points)))
    nearest = [shapely.coverage_union_all(cells[labels == i]) for i in range(len(zones))]

    # The lines between the zones' cells, simplified, within the pieces
    # divided. Cut to those first, a line through a narrow part would fall
    # into pieces of two points, which no simplification thins.
    dividers = shapely.line_merge(shapely.union_all([g.boundary for g in nearest]))
    dividers = shapely.simplify(dividers, SIMPLIFY_TOLERANCE, preserve_topology=False)
    dividers = shapely.intersection(shapely.transform(dividers, tm_to_plane), divided.buffer(NODE_MARGIN))

    # Faces of everything noded together, each given to a zone, in its
    # municipalities or beyond them. The territory written is the faces
    # joined, so that its rings have every vertex the zones' rings have on
    # its edge, and the two round alike.
    lines = shapely.union_all([land.boundary, dividers] + [z.boundary for z in zones])
    faces = shapely.get_parts(shapely.polygonize(shapely.get_parts(lines)))
    probes = shapely.point_on_surface(faces)
    px, py = shapely.get_x(probes), shapely.get_y(probes)
    tm = plane_to_tm(np.column_stack([px, py]))
    for g in [land] + zones + nearest:
        shapely.prepare(g)
    inside = shapely.contains_xy(land, px, py)
    held = np.array([shapely.contains_xy(z, px, py) for z in zones])
    near = np.array([shapely.contains_xy(g, tm[:, 0], tm[:, 1]) for g in nearest])
    piece_owner = np.full(len(faces), -1)
    for piece, i in whole:
        shapely.prepare(piece)
        piece_owner[shapely.contains_xy(piece, px, py)] = i
    owner = np.full(len(faces), -1)
    municipal = held.sum(axis=0) == 1
    for f in np.nonzero(inside)[0]:
        if municipal[f]:
            owner[f] = int(np.argmax(held[:, f]))
        elif piece_owner[f] >= 0:
            owner[f] = piece_owner[f]
        elif near[:, f].any():
            owner[f] = int(np.argmax(near[:, f]))
        else:
            owner[f] = int(np.argmin([g.distance(shapely.points(tm[f])) for g in nearest]))
    areas = [(shapely.coverage_union_all(faces[(owner == i) & municipal]),
              shapely.coverage_union_all(faces[(owner == i) & ~municipal])) for i in range(len(zones))]
    return land, shapely.coverage_union_all(faces[inside]), areas


def km2(geometry):
    return shapely.transform(geometry, plane_to_tm).area / 1e6


def check(land, areas):
    """The shapes fill the territory, with no overlap. Measured in the plane:
    what is left between two shapes there is a line, of no area, which would
    bulge into some bent into SWEREF 99 TM."""
    shapes = [g for pair in areas for g in pair if not g.is_empty]
    scale = km2(land) / land.area
    gap = land.difference(shapely.union_all(shapes)).area
    overlap = sum(shapes[i].intersection(shapes[j]).area
                  for i in range(len(shapes)) for j in range(i + 1, len(shapes)))
    print('territory %.0f km2; in no zone %.6f km2, in two %.6f km2; coverage valid: %s' % (
        km2(land), gap * scale, overlap * scale, shapely.coverage_is_valid(shapes)))
    if gap > 1e3 or overlap > 1e3:
        sys.exit('The zones do not fill the territory once.')


def rings_of(area):
    """[lat, lon] rings of an area, its holes as rings of their own."""
    rings = []
    for polygon in shapely.get_parts(area):
        for ring in [polygon.exterior] + list(polygon.interiors):
            xy = shapely.get_coordinates(ring)[:-1]
            lat, lon = from_plane(xy[:, 0], xy[:, 1])
            out = []
            for a, b in zip(np.round(lat, DECIMALS), np.round(lon, DECIMALS)):
                point = [float(a), float(b)]
                if not out or out[-1] != point:
                    out.append(point)
            if len(out) > 1 and out[0] == out[-1]:
                out.pop()
            if len(out) >= 3:
                rings.append(out)
    return rings


def number(value):
    text = ('%.' + str(DECIMALS) + 'f') % value
    return text.rstrip('0').rstrip('.') if '.' in text else text


def rings_text(rings):
    return '[' + ','.join('[' + ','.join('[%s,%s]' % (number(a), number(b)) for a, b in ring) + ']'
                          for ring in rings) + ']'


def block_text(keys, territory, areas):
    rings = rings_of(territory)
    print('sweden_territory: %d rings, %d vertices' % (len(rings), sum(len(r) for r in rings)))
    lines = [BLOCK_START, TERRITORY_COMMENT, 'var sweden_territory = [',
             ',\n'.join(rings_text([ring])[1:-1] for ring in rings), '];',
             ZONES_COMMENT, 'var sweref99_zone_areas = {']
    for i, (k, (municipalities, beyond)) in enumerate(zip(keys, areas)):
        inner, outer = rings_of(municipalities), rings_of(beyond)
        lines.append('"%s":{"municipalities":%s,\n"beyond":%s}%s' % (
            k, rings_text(inner), rings_text(outer), ',' if i < len(keys) - 1 else ''))
        print('%s: municipalities %.0f km2, %d rings, %d vertices; beyond %.0f km2, %d rings, %d vertices' % (
            k, km2(municipalities), len(inner), sum(len(r) for r in inner),
            km2(beyond), len(outer), sum(len(r) for r in outer)))
    lines += ['};', BLOCK_END]
    return '\n'.join(lines)


def check_written(src, land):
    """The rings as written, tested the way the page tests them, at each point
    of a grid over Sweden: the territory's rings hold it when the territory
    does, but within a few metres of its edge, where rounding the last
    decimal may move the edge past it; and the zones hold it once when the
    territory's rings do, else not at all. A zone holds a point when its
    municipalities do or its beyond does, and rings hold it by even-odd."""
    territory = read_block(src, 'sweden_territory', '[', ']')
    zones = read_block(src, 'sweref99_zone_areas', '{', '}')
    lat, lon = np.meshgrid(np.arange(54.9, 69.1, GRID_STEP[0]), np.arange(10.4, 24.2, GRID_STEP[1]), indexing='ij')
    lat, lon = lat.ravel(), lon.ravel()

    def held(rings):
        odd = np.zeros(len(lat), bool)
        for ring in rings:
            shape = Polygon(ring)
            shapely.prepare(shape)
            odd ^= shapely.contains_xy(shape, lat, lon)
        return odd

    want = held(territory)
    x, y = to_plane(lat, lon)
    shapely.prepare(land)
    moved = np.nonzero(shapely.contains_xy(land, x, y) != want)[0]
    edge = land.boundary
    far = [m for m in moved if edge.distance(shapely.points(x[m], y[m])) > 5.0]
    count = sum((held(z['municipalities']) | held(z['beyond'])).astype(int) for z in zones.values())
    wrong = np.nonzero(count != want.astype(int))[0]
    print('%d points of a grid %g by %g degrees: %d in the territory, %d of them where the territory as written'
          ' says otherwise (%d more than 5 m from its edge), %d where the zones hold it otherwise' % (
              len(lat), GRID_STEP[0], GRID_STEP[1], int(want.sum()), len(moved), len(far), len(wrong)))
    for w in far[:10]:
        print('  %.5f, %.5f: the territory as written %d' % (lat[w], lon[w], want[w]))
    for w in wrong[:10]:
        print('  %.5f, %.5f: in %d zones, territory %d' % (lat[w], lon[w], count[w], want[w]))
    if far:
        sys.exit('The territory as written is not the territory.')
    if len(wrong):
        sys.exit('The zones as written do not fill the territory once.')


def main():
    if len(sys.argv) != 2:
        sys.exit(__doc__.split('How.')[0].rstrip() + '\n')
    keys, zones_tm = zone_shapes(read_municipalities(sys.argv[1]))
    src = open(ZONES_JS, encoding='utf-8').read()
    if BLOCK_START in src:
        start = src.index(BLOCK_START)
        end = src.index(BLOCK_END, start) + len(BLOCK_END)
    else:
        start = end = len(src)
    for name in ('sweden_territory', 'sweref99_zone_areas'):
        if 'var %s ' % name in src[:start] + src[end:]:
            sys.exit('%s: var %s stands outside the part this script writes. Take it out first.' % (ZONES_JS, name))
    land, territory, areas = zone_areas(zones_tm, read_marine_regions())
    check(land, areas)
    block = block_text(keys, territory, areas)
    if start < len(src):
        src = src[:start] + block + src[end:]
    else:
        src = src.rstrip('\n') + '\n\n' + block + '\n'
    check_written(src, land)
    with open(ZONES_JS, 'w', encoding='utf-8') as f:
        f.write(src)
    print('Wrote sweden_territory and sweref99_zone_areas in %s (%d bytes)' % (
        os.path.relpath(ZONES_JS, ROOT), len(src.encode('utf-8'))))


if __name__ == '__main__':
    main()
