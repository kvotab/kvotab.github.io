#!/usr/bin/env python3
"""proj.html in a real browser.

The page as a visitor uses it, in the parts at the end of this file: the
position typed, pasted, tabbed through, clicked and dragged on the map and
opened from a link; the box at the top with coordinates, links, names of
places, addresses and lines that are a list; the grid panels with their zones, notes,
outlines and flags; the menus; and the list: read, converted as it changes, in
the worker and without one, opened from files of every kind and saved as them,
shown as text, as a table and as pins; the settings remembered; phones; and
the page with no map or a late one. The arithmetic is test-core.js's, and
what texts are read as test-read.js's.

Start a server on the repository root and headless Chrome, by default on
ports 8874 and 9374 (PJ_HTTP_PORT and PJ_CDP_PORT for others). Check the
ports first with lsof -nP -iTCP:<port> -sTCP:LISTEN; other sessions use
ports too.

    python3 resources/tests/serve.py 8874
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" \\
      --headless=new --remote-debugging-port=9374 --no-first-run \\
      --user-data-dir=/tmp/pjtest --disable-gpu --mute-audio about:blank

    python3 proj/tests/test-ui.py              # every part, some side by side
    python3 proj/tests/test-ui.py box menus    # those parts
    python3 proj/tests/test-ui.py -v box       # ... every check said

Each part has a browser context of its own, so that they do not meet;
PJ_AT_ONCE (4) says how many run at a time. Leaflet comes from the network.
The map's pictures, Wikidata's, Nominatim's and the proxy's answers and the
clipboard are stand-ins (page.py), and nothing else is asked for. Exit status is 0 when
every check passes.
"""
import asyncio
import json
import os
import sys
import tempfile
import time

from page import Browser, HOME, LEAFLET, NOMINATIM, ORIGIN, PREFERENCES, PROXY, WIKIDATA

STOCKHOLM = [59.329323, 18.068581]
AT = '[latitude, longitude]'


def fields(*ids):
    """The values of fields, by their ids, as an expression."""
    return json.dumps(list(ids)) + '.map(id => document.getElementById(id).value)'


POSITION = fields('lat_dd', 'long_dd')
STATUS = "document.getElementById('find_status').textContent"
CHOICES = "[...document.querySelectorAll('#find_results button')].map(b => b.innerText.replace(/\\s+/g, ' ').trim())"
# Who the choices are credited to, and whether what is said is in red.
CREDIT = "[...document.querySelectorAll('#find_results li:not(:has(button))')].map(e => [e.innerText, ...[...e.querySelectorAll('a')].map(a => a.href)])"
IN_RED = "document.getElementById('find_status').classList.contains('error')"
FLAGGED = "[...document.querySelectorAll('.out-of-zone')].map(e => e.id)"
NOTES = "['rt90', 'sweref99'].map(g => document.querySelector('#' + g + '_note .note-words').textContent)"
EPSG = "[...document.querySelectorAll('.note-epsg')].map(e => e.textContent)"
FOCUS = "document.activeElement.id || document.activeElement.textContent.trim()"
# The fields left with what is no coordinate, by the colour of their edge too.
WRONG = ("[...document.querySelectorAll('.proj-left input[type=text]')].filter(e => e.getAttribute('aria-invalid') === 'true' &&"
         " getComputedStyle(e).borderTopColor === getComputedStyle(document.querySelector('.find-status.error, .proj-card:has([aria-invalid]) .note-words')).color).map(e => e.id)")


# All of a zone's outline in view, without its central meridian, and no closer fit to be had.
WHOLE = ("(() => { const rings = zone_layers.GRID.getLayers().filter(l => l.getLatLngs().length > 2), all = L.latLngBounds([]); rings.forEach(l => all.extend(l.getBounds()));"
         " return [map.getBounds().contains(all), map.getZoom() === map.getBoundsZoom(all, false, L.point(24, 24))]; })()")


def still(expr='true'):
    """An expression's value once the map is at rest, or null while it is not.
    At rest is some frames in a row with nothing asked of it or on its way, as
    Leaflet starts a zoom in the frame after the one it is asked for in."""
    return f"""(async () => {{
        for (let n = 0; n < 3; n++) {{
            await new Promise(requestAnimationFrame);
            if (view_wanted || zoom_wanted !== null || map_waking || map_zooming || map._panAnim && map._panAnim._inProgress) return null;
        }}
        return {expr};
    }})()"""


# ── The page opened ──────────────────────────────────────────────────────

async def start(p):
    await p.go()
    p.check('no jQuery on the page', await p.js('typeof jQuery'), 'undefined')
    p.check('opens at Stockholm', await p.js(POSITION), ['59.329323', '18.068581'])
    p.check('... in deg/min', await p.js(fields('lat_dm', 'long_dm')), ["N 59° 19.7594'", "E 18° 4.1149'"])
    p.check('... in deg/min/sec', await p.js(fields('lat_dms', 'long_dms')), ['N 59° 19\' 45.56"', 'E 18° 4\' 6.89"'])
    p.check('... in RT 90 2.5 gon V', await p.js(fields('x_rt90', 'y_rt90')), ['6580911.174', '1628831.358'])
    p.check('... in SWEREF 99 TM', await p.js(fields('n_sweref99', 'e_sweref99')), ['6580745.518', '674570.668'])
    p.check('the local zones there are named', await p.js(NOTES),
            ['The local zone here is RT 90 0 gon.', 'The local zone here is SWEREF 99 18 00.'])
    p.check('... beside the grids\' EPSG codes', await p.js(EPSG), ['EPSG:3021', 'EPSG:3006'])
    p.check('the map is centred on it at zoom 12', await p.js(
        "[Math.abs(map.getCenter().lat - 59.329323) < 1e-9, Math.abs(map.getCenter().lng - 18.068581) < 1e-9, map.getZoom()]"), [True, True, 12])
    p.check('the marker is on it', await p.js('map.hasLayer(map_marker) && map_marker.getLatLng().equals([59.329323, 18.068581])'))
    p.check('both zones are outlined', await p.js('map.hasLayer(zone_layers.rt90) && map.hasLayer(zone_layers.sweref99)'))
    p.check('... each by Sweden\'s territory, solid, and its central meridian; no coastline', await p.js(
        "['rt90', 'sweref99'].map(g => zone_layers[g].getLayers()"
        ".map(l => [l.getLatLngs().length, l.options.weight, l.options.dashArray || null])).concat([typeof sweden_border])"),
        await p.js("(() => { const t = sweden_territory.map(r => [r.length + 1, 3, null]).concat([[2, 1.5, '4,6']]);"
                   " return [t, t, 'undefined']; })()"))
    p.check('no panel is flagged', await p.js(FLAGGED), [])
    p.check('the tiles\' credits show, and no link to Leaflet', await p.js(
        "(() => { const a = document.querySelector('.leaflet-control-attribution'); return [a.getBoundingClientRect().height > 0, a.innerText.trim()]; })()"),
        [True, '\u00a9 JawgMaps | \u00a9 OpenStreetMap'])
    p.check('nothing is said, listed or open', await p.js(
        f"[{STATUS}, document.getElementById('find_results').hidden, window.__said.length,"
        " document.getElementById('import_panel').hidden, document.getElementById('results_panel').hidden,"
        " document.getElementById('bulk_hint').hidden, document.getElementById('bulk_put_back').hidden,"
        " document.querySelectorAll(':popover-open').length]"), ['', True, 0, True, True, True, True, 0])
    p.check('Previous waits for a position to go back to', await p.js("document.getElementById('position_back').disabled"))
    p.check('the page is no wider than the window', await p.js(
        'document.documentElement.scrollWidth <= document.documentElement.clientWidth'))
    p.check('nobody has been asked but Leaflet\'s source and the map\'s', p.others(), ['tile.jawg.io', 'unpkg.com'])
    audit = await p.js('KvotInfo.audit()')
    p.check('an (i) for each topic, and a topic for each', [audit['topics'], audit['slots'], audit['buttons'], audit['noTopic'], audit['brokenMore']],
            [7, 7, 7, [], []])


async def short_window(p):
    """The map runs under the site's footer in a window too short for it, and
    the footer stays on top."""
    await p.window(1100, 480)
    await p.go()
    p.check('a window too short for the map: the footer stays on top of it', await p.run(
        "const f = document.querySelector('body > footer').getBoundingClientRect();"
        " const m = document.getElementById('coord-map').getBoundingClientRect();"
        " if (m.bottom <= f.top) return 'the map ends above the footer';"
        " const e = document.elementFromPoint(Math.round(m.left + m.width / 2), Math.round(f.top + f.height / 2));"
        " return !e ? null : e.closest('body > footer') ? 'footer' : e.closest('#coord-map') ? 'map' : e.tagName;"), 'footer')


# ── Links ────────────────────────────────────────────────────────────────

async def links(p):
    async def opened(query):
        await p.go(query)
        return await p.js(POSITION)

    p.check('an old ?latlong= link', await opened('?latlong=57.70887,11.97456'), ['57.708870', '11.974560'])
    p.check('an old ?rt90= link, in the national zone', await opened('?rt90=6580911.174,1628831.358'), ['59.329323', '18.068581'])
    p.check('an old ?sweref99tm= link', await opened('?sweref99tm=6580745.518,674570.668'), ['59.329323', '18.068581'])
    p.check('... numbers that are no place: the default', await opened('?sweref99tm=5e7,9e7'), ['59.329323', '18.068581'])
    p.check('lat and lon win over an old position', await opened('?lat=55.6&lon=13&latlong=57.70887,11.97456'), ['55.600000', '13.000000'])
    p.check('a latitude out of range is the default\'s', await opened('?lat=999&lon=13'), ['59.329323', '13.000000'])
    p.check('... and an empty one', await opened('?lat=&lon=&zoom='), ['59.329323', '18.068581'])
    for query, zoom in (('?zoom=40', 22), ('?zoom=22', 22), ('?zoom=20', 20), ('?zoom=1', 3), ('?zoom=abc', 12), ('?zoom=', 12)):
        await p.go(query)
        p.check(f'{query}: zoom {zoom}', await p.js('map.getZoom()'), zoom)
    await p.js('void map.setZoom(21, { animate: false })')
    await p.said(p.press('#copy_link'))
    await p.go('?' + (await p.js('window.__copied')).split('?')[1])
    p.check('a link copied at the map\'s closest opens as close', await p.js('map.getZoom()'), 21)

    await p.go('?lat=65.58&lon=22.15&rt90=rt90_5.0_gon_o&sweref=sweref_99_1800')
    p.check('a link\'s projections are chosen', [await p.value('#proj_rt90'), await p.value('#proj_sweref99')], ['rt90_5.0_gon_o', 'sweref_99_1800'])
    p.check('... and outlined', await p.js(
        "[zone_layers.rt90.getLayers()[0].getPopup().getContent().includes(rt90_zones['rt90_5.0_gon_o'].name),"
        " zone_layers.sweref99.getLayers()[0].getPopup().getContent().includes(sweref99_zones['sweref_99_1800'].name)]"), [True, True])
    p.check('... the local RT 90 zone drawn as the territory cut to its band, dashed', await p.js(
        "zone_layers.rt90.getLayers().map(l => [l.getLatLngs().length, l.options.dashArray])"),
        await p.js("(() => { const b = get_zone_bounds('rt90_5.0_gon_o');"
                   " return sweden_territory.map(r => clip_ring_to_strip(r, b.west, b.east)).filter(Boolean)"
                   ".map(r => [r.length + 1, '6,4']).concat([[2, '4,6']]); })()"))
    p.check('... and the grids are in them', await p.value('#n_sweref99'), await p.js("to_grid('sweref_99_1800', 65.58, 22.15)[0].toFixed(3)"))
    p.check('... which the local zone is not here: flagged, and said', [await p.js(FLAGGED), await p.js(NOTES)],
            [['sweref99'], ['The local zone here.', 'Outside this zone. The local zone here is SWEREF 99 21 45.']])
    await p.go('?rt90=bogus&sweref=bogus')
    p.check('an unknown projection in a link is ignored', [await p.value('#proj_rt90'), await p.value('#proj_sweref99')], ['rt90_2.5_gon_v', 'sweref_99_tm'])

    await p.choose('#proj_sweref99', 'sweref_99_1500')
    await p.go('?sweref=sweref_99_2315')
    p.check('a link\'s projection wins over the remembered one', await p.value('#proj_sweref99'), 'sweref_99_2315')
    await p.go()
    p.check('... and is not remembered', await p.value('#proj_sweref99'), 'sweref_99_1500')
    await p.choose('#proj_sweref99', 'sweref_99_tm')

    await p.go('?latlong=57.70887,11.97456&foo=1')
    p.check('Copy link says so', await p.said(p.press('#copy_link')), ['Shareable link copied.'])
    p.check('... the page\'s position, projections and zoom, other parameters kept', await p.js('Object.fromEntries(new URLSearchParams(location.search))'),
            {'foo': '1', 'lat': '57.708870', 'lon': '11.974560', 'rt90': 'rt90_2.5_gon_v', 'sweref': 'sweref_99_tm', 'zoom': '12'})
    p.check('... on the clipboard', await p.js('window.__copied === location.href'))
    await p.type_into('#lat_dd', 'abc')
    await p.said(p.press('#copy_link'))
    p.check('Copy link with no position: no lat or lon', sorted(await p.js('[...new URLSearchParams(location.search).keys()]')), ['foo', 'rt90', 'sweref', 'zoom'])
    await p.js('window.__no_clipboard = true')
    p.check('... and where the browser does not let it copy: said', await p.said(p.press('#copy_link')), ['error: Could not copy the link.'])


# ── The position in the fields ───────────────────────────────────────────

async def typed(p):
    await p.go()
    # How long after the last change the map goes, by the page's own clock.
    await p.run("window.addEventListener('input', () => { window.__typed = performance.now(); });"
                " map.on('movestart', () => { window.__rested = performance.now() - window.__typed; });")
    await p.type_into('#lat_dd', '57,5')
    p.check('typing a latitude: the other formats follow at once', await p.js(fields('lat_dm', 'lat_dms')), ["N 57° 30.0000'", 'N 57° 30\' 0.00"'])
    p.check('... the field typed in is left as typed', await p.value('#lat_dd'), '57,5')
    p.check('... the grids follow', await p.value('#n_sweref99'), await p.js("to_grid('sweref_99_tm', 57.5, 18.068581)[0].toFixed(3)"))
    p.check('... and the marker', await p.js('map_marker.getLatLng().lat'), 57.5)
    await p.becomes('... and the map', still('map.getBounds().contains([57.5, 18.068581])'))
    p.check('... which waits for the typing to rest', await p.js('window.__rested > 600'))
    await p.key('Tab')
    p.check('leaving the field writes it as read', await p.value('#lat_dd'), '57.500000')

    await p.type_into('#lat_dms', 'S 33 52 30')
    p.check('a southern latitude', [await p.js('latitude'), await p.js(fields('lat_dd', 'lat_dm'))], [-33.875, ['-33.875000', "S 33° 52.5000'"]])
    await p.type_into('#long_dm', 'v 70 30')
    p.check('a western longitude, v for väst', [await p.js('longitude'), await p.value('#long_dms')], [-70.5, 'W 70° 30\' 0.00"'])
    await p.key('Tab')
    p.check('... written as read', await p.value('#long_dm'), "W 70° 30.0000'")
    await p.type_into('#long_dd', '151.2')
    p.check('in Sydney, too far off for the grids: empty, and said', [await p.js(fields('x_rt90', 'n_sweref99')), await p.js(NOTES)],
            [['', ''], ['Too far from Sweden for this grid.'] * 2])
    nothing = ['error: There is no position to copy.']
    p.check('... and nothing of them to copy', await p.said(p.press('#rt90 .btn-copy')), nothing)

    await p.type_into('#lat_dd', 'abc')
    p.check('a latitude that is not one: the rest empty', await p.js(fields('lat_dm', 'x_rt90', 'n_sweref99')), ['', '', ''])
    p.check('... no marker, no notes and no flags', [await p.js('map.hasLayer(map_marker)'), await p.js(NOTES), await p.js(FLAGGED)], [False, ['', ''], []])
    p.check('... and nothing said yet: it may be half of one', await p.js(f"[{STATUS}, document.querySelectorAll('[aria-invalid]').length]"), ['', 0])
    await p.key('Tab')
    p.check('... left: it stays, to be put right, its edge red, and why is said', [await p.value('#lat_dd'), await p.js(WRONG), await p.js(STATUS)],
            ['abc', ['lat_dd'], 'Latitude "abc" cannot be read.'])
    p.check('... and nothing to copy, in the row that does not read or in an empty one',
            [await p.said(p.press(f'#wgs84 .coord-row:nth-child({row}) .btn-copy')) for row in (2, 3)], [nothing] * 2)
    await p.js('set_lat_long(59.5, 18.5)')
    p.check('... until there is a position', [await p.value('#lat_dd'), await p.js(f"[{STATUS}, document.querySelectorAll('[aria-invalid]').length]")], ['59.500000', ['', 0]])
    await p.press('#position_back')
    p.check('... and it is not among the ones before', await p.js(AT), [-33.875, 151.2])
    for field, text, words in (('lat_dd', '95', 'Latitude 95 is not between -90 and 90.'), ('long_dd', '-190,5', 'Longitude -190.5 is not between -180 and 180.'),
                               ('long_dms', 'W 181', 'Longitude "W 181" cannot be read.')):
        await p.type_into('#' + field, text)
        await p.key('Enter')
        p.check(f'{text} and Enter: the same', [await p.value('#' + field), field in await p.js(WRONG), await p.js(STATUS)], [text, True, words])
    await p.paste_into('#lat_dm', 'Stockholm')
    p.check('... at once for what is pasted', await p.js(STATUS), 'Latitude "Stockholm" cannot be read.')

    await p.js('set_lat_long(60, 15)')
    await p.type_into('#lat_dd', '59 19 45.56')
    p.check('another notation than the field\'s, typed', await p.value('#lat_dm'), '')
    await p.key('Enter')
    p.check('... is read when the field is left', [await p.js(POSITION), await p.js(STATUS)], [['59.329322', '15.000000'], ''])
    await p.type_into('#long_dm', '57.70887, 11.97456')
    await p.key('Tab')
    p.check('... and so is a whole position', await p.js(POSITION), ['57.708870', '11.974560'])
    await p.type_into('#y_rt90', '59.5 N 18.5 E')
    await p.key('Tab')
    p.check('... in a grid\'s field too', await p.js(POSITION), ['59.500000', '18.500000'])
    for field, half, rest in (('lat_dd', '59.3', '29323'), ('n_sweref99', '6580', '745')):
        await p.type_into('#' + field, half)
        await p.run(f"{field}.dispatchEvent(new FocusEvent('blur'));")
        before = await p.value('#' + field)
        await p.call('Input.insertText', {'text': rest})
        p.check(f'the window left for another and come back to: {field} is typed on as it was', [before, await p.value('#' + field)], [half, half + rest])
    p.check('... and is the position', await p.js('latitude.toFixed(4)'), await p.js("to_latlon('sweref_99_tm', 6580745, Number(e_sweref99.value))[0].toFixed(4)"))

    await p.js(f'set_lat_long({STOCKHOLM[0]}, {STOCKHOLM[1]})')
    await p.run("find_say('Something about the position there was.')")
    await p.type_into('#x_rt90', '65809x1')
    p.check('a grid\'s number that is none: the rest empty', await p.js(fields('lat_dd', 'long_dms', 'n_sweref99', 'y_rt90')), ['', '', '', '1628831.358'])
    p.check('... and nothing said yet, nor any more of the one there was', await p.js(f'[...{NOTES}, {STATUS}]'), ['', '', ''])
    await p.key('Tab')
    wrong = ['65809x1', ['x_rt90'], ['X "65809x1" cannot be read.', '']]
    p.check('... left: it stays, and its panel says why', [await p.value('#x_rt90'), await p.js(WRONG), await p.js(NOTES)], wrong)
    await p.choose('#proj_rt90', 'rt90_5.0_gon_v')
    await p.press('#rt90_show_zone')
    await p.press('#rt90_show_zone')
    p.check('... whatever else is chosen in the panel', [await p.value('#x_rt90'), await p.js(WRONG), await p.js(NOTES)], wrong)
    await p.type_into('#x_rt90', '6580911')
    p.check('... put right: the position again', [await p.js('position_valid()'), await p.js("document.querySelectorAll('[aria-invalid]').length")], [True, 0])
    await p.press('#position_back')
    p.check('... and Previous is the one before it all', await p.js(AT), STOCKHOLM)
    await p.type_into('#y_rt90', '')
    await p.key('Tab')
    await p.choose('#proj_rt90', 'rt90_2.5_gon_v')
    p.check('half a pair is not wrong, and stays', [await p.js(fields('x_rt90', 'y_rt90')), await p.js(NOTES), await p.js("document.querySelectorAll('[aria-invalid]').length")],
            [[await p.js(f"to_grid('rt90_5.0_gon_v', {STOCKHOLM[0]}, {STOCKHOLM[1]})[0].toFixed(3)"), ''], ['', ''], 0])
    await p.choose('#proj_sweref99', 'sweref_99_1800')
    await p.type_into('#n_sweref99', '6580000')
    await p.type_into('#e_sweref99', '11700000')
    await p.key('Enter')
    p.check('numbers that are no place in a grid', [await p.js(NOTES), await p.js(WRONG)],
            [['', 'N 6580000, E 11700000 is no place in SWEREF 99 18 00.'], ['n_sweref99', 'e_sweref99']])
    await p.choose('#proj_sweref99', 'sweref_99_tm')
    p.check('... may be one in another', [await p.js('[Math.round(latitude), Math.round(longitude)]'), await p.js(NOTES), await p.js("document.querySelectorAll('[aria-invalid]').length")],
            [[17, 95], ['Outside Sweden.', 'Outside Sweden.'], 0])

    await p.js('set_lat_long(59.123456789, 18.987654321)')
    await p.js("document.getElementById('lat_dd').focus()")
    for _ in range(8):
        await p.key('Tab')
    p.check('tabbing through the six fields and their buttons', await p.js(FOCUS), 'Copy')
    p.check('... leaves the position as it was', await p.js(AT), [59.123456789, 18.987654321])
    p.check('... and the fields as written', await p.js(fields('lat_dd', 'long_dms')), ['59.123457', 'E 18° 59\' 15.56"'])

    await p.type_into('#x_rt90', '6580911.174')
    await p.type_into('#y_rt90', '1628831.358')
    p.check('a grid position typed', [await p.js(POSITION), await p.value('#e_sweref99')],
            [['59.329323', '18.068581'], await p.js("to_grid('sweref_99_tm', latitude, longitude)[1].toFixed(3)")])
    await p.type_into('#x_rt90', '6 580 911,1')
    p.check('... with spaces between the thousands and a decimal comma', [await p.js(POSITION), await p.value('#x_rt90')],
            [['59.329322', '18.068581'], '6 580 911,1'])
    await p.key('Tab')
    p.check('... written as read when it is left', await p.value('#x_rt90'), '6580911.100')
    for text in ('abc', '6580911x', '99999999999'):
        await p.type_into('#x_rt90', text)
        p.check(f'a grid field holding {text!r}: no position', [await p.js(fields('lat_dd', 'n_sweref99')), await p.js('map.hasLayer(map_marker)')], [['', ''], False])
    await p.key('Tab')
    p.check('... and the pair kept as it was typed, to be put right', await p.js(fields('x_rt90', 'y_rt90')), ['99999999999', '1628831.358'])

    for i, words in enumerate(('in degrees', 'in degrees and minutes', 'in degrees, minutes and seconds')):
        await p.js(f'set_lat_long({STOCKHOLM[0]}, {STOCKHOLM[1]})')
        want = ['59.329323, 18.068581', "N 59° 19.7594', E 18° 4.1149'", 'N 59° 19\' 45.56", E 18° 4\' 6.89"'][i]
        p.check(f'Copy {words}', [await p.said(p.press(f'[aria-label="Copy the position {words}"]')), await p.js('window.__copied')], [['Copied ' + want], want])
    p.check('Copy in a grid', [await p.said(p.press('[aria-label="Copy the position in SWEREF 99"]')), await p.js('window.__copied')],
            [['Copied 6580745.518, 674570.668'], '6580745.518, 674570.668'])


async def pasted(p):
    await p.go()
    for field, text, want in (('#lat_dm', '57.70887', ['57.708870', "N 57° 42.5322'"]), ('#lat_dms', '57,5', ['57.500000', "N 57° 30.0000'"]), ('#lat_dms', '57 42.5322', ['57.708870', "N 57° 42.5322'"])):
        await p.type_into(field, text)
        await p.js('document.activeElement.blur(), 1')
        p.check(f'{text} typed in {field}: the decimals are the degrees\', or the minutes\'', await p.js(fields('lat_dd', 'lat_dm')), want)
    await p.go()
    for selector, text, position in (
            ('#lat_dd', '59° 19\' 45.56" N, 18° 4\' 6.89" E', ['59.329322', '18.068581']),
            ('#long_dms', '57.70887, 11.97456', ['57.708870', '11.974560']),
            ('#lat_dm', '6580745.518 674570.668', ['59.329323', '18.068581']),
            ('#x_rt90', '55.605, 13.0038', ['55.605000', '13.003800']),
            ('#e_sweref99', 'X 6580911.174 Y 1628831.358', ['59.329323', '18.068581'])):
        await p.paste_into(selector, text)
        p.check(f'a position pasted into {selector}, {text}', await p.js(POSITION), position)
        p.check('... is said to be read, and in the field in its own form',
                [(await p.js(STATUS)).startswith('Read as '), await p.value(selector) != text], [True, True])
    await p.becomes('... the marker and the map on it', still('map_marker.getLatLng().equals([latitude, longitude], 1e-9) && map.getBounds().contains([latitude, longitude])'))
    await p.paste_into('#lat_dd', 'S 33° 52\' 30"')
    p.check('one coordinate pasted in another of the notations', [await p.js('latitude'), await p.js(STATUS)], [-33.875, ''])
    await p.paste_into('#n_sweref99', '6580745,518')
    p.check('... and a grid\'s number', await p.value('#n_sweref99'), '6580745,518')
    await p.paste_into('#lat_dd', 'Uppsala')
    p.check('... and no coordinate at all', [await p.js('latitude'), await p.value('#lat_dd')], [None, 'Uppsala'])


async def zones(p):
    await p.go()
    halden = await p.js("to_grid('sweref_99_tm', 59.12, 11.387).map(v => v.toFixed(3))")
    await p.type_into('#n_sweref99', halden[0])
    await p.type_into('#e_sweref99', halden[1])
    p.check('a position in Norway typed in SWEREF 99 TM: both panels flagged, the one typed in too', await p.js(FLAGGED), ['rt90', 'sweref99'])
    p.check('... and said', await p.js(NOTES), ['Outside Sweden.', 'Outside Sweden.'])
    await p.press('#sweref99_show_zone')
    p.check('Show zone cleared: no flag and no outline', [await p.js(FLAGGED), await p.js('zone_layers.sweref99')], [['rt90'], None])
    await p.press('#sweref99_show_zone')
    p.check('... ticked again: both back', [await p.js(FLAGGED), await p.js('map.hasLayer(zone_layers.sweref99)')], [['rt90', 'sweref99'], True])
    await p.js('set_lat_long(58.3, 10.1)')
    p.check('in the Skagerrak, west of every local RT 90 zone', await p.js(NOTES), ['The national grid.', 'The local zone here is SWEREF 99 12 00.'])
    await p.choose('#proj_rt90', 'rt90_7.5_gon_v')
    p.check('... of the nearest too', [await p.js(NOTES + '[0]'), await p.js(FLAGGED)], ['Outside this zone.', ['rt90']])
    await p.choose('#proj_rt90', 'rt90_2.5_gon_v')
    await p.js(f'set_lat_long({STOCKHOLM[0]}, {STOCKHOLM[1]})')
    p.check('back in Stockholm: no flags', await p.js(FLAGGED), [])

    await p.press('#sweref99 .btn-link')
    p.check('Use it: the local zone chosen, the keyboard on its list', [await p.value('#proj_sweref99'), await p.js(FOCUS)], ['sweref_99_1800', 'proj_sweref99'])
    p.check('... the pair in it, and nothing more to use', [await p.js(fields('n_sweref99', 'e_sweref99')), await p.js(NOTES + '[1]'),
            await p.js("getComputedStyle(document.querySelector('#sweref99 .btn-link')).display")], [['6579357.009', '153904.009'], 'The local zone here.', 'none'])
    p.check('... and its outline', await p.js(
        "zone_layers.sweref99.getLayers()[0].getPopup().getContent().includes(sweref99_zones['sweref_99_1800'].name)"))
    await p.press('#rt90 .btn-link')
    p.check('... in the other panel too', [await p.value('#proj_rt90'), await p.js(FOCUS), await p.js(NOTES + '[0]')], ['rt90_0.0_gon_v', 'proj_rt90', 'The local zone here.'])
    p.check('... each with its EPSG code', await p.js(EPSG), ['EPSG:3022', 'EPSG:3011'])
    await p.choose('#proj_rt90', 'rt90_2.5_gon_v')
    p.check('... drawn twice over: its municipalities dashed, the sea beyond them dotted', await p.js(
        "['6,4', '2,6'].map(dash => zone_layers.sweref99.getLayers().filter(l => l.options.dashArray === dash)"
        ".map(l => l.getLatLngs().length))"),
        await p.js("['municipalities', 'beyond'].map(part => sweref99_zone_areas.sweref_99_1800[part].map(r => r.length + 1))"))
    await p.press('#sweref99 .zone-row .btn')
    await p.becomes('Whole zone: all of it in view', still(WHOLE.replace('GRID', 'sweref99')), [True, True])
    await p.press('#sweref99_show_zone')
    await p.press('#rt90 .zone-row .btn')
    await p.becomes('... of the other grid', still('map.getBounds().contains(zone_layers.rt90.getBounds())'))
    await p.choose('#proj_rt90', 'rt90_7.5_gon_v')
    await p.press('#rt90 .zone-row .btn')
    await p.becomes('... of a strip in the south-west', still(WHOLE.replace('GRID', 'rt90')), [True, True])
    await p.choose('#proj_rt90', 'rt90_2.5_gon_v')
    await p.press('#sweref99 .zone-row .btn')
    p.check('... ticks Show zone if it is not', await p.js("document.getElementById('sweref99_show_zone').checked && map.hasLayer(zone_layers.sweref99)"))

    async def flagged(lat, lon):
        await p.js(f'set_lat_long({lat}, {lon})')
        return 'sweref99' in await p.js(FLAGGED)

    await p.choose('#proj_sweref99', 'sweref_99_1330')
    p.check('Malmö, at the coast, is in 13 30', await flagged(55.605, 13.0038), False)
    p.check('... and so is Ven, an island', await flagged(55.91, 12.695), False)
    p.check('... but not Helsingør, across the water in Denmark', await flagged(56.0361, 12.6136), True)
    p.check('... nor Kalmar, in 16 30', await flagged(56.6634, 16.3567), True)
    p.check('a click on an outline tells of the zone', await p.js(
        "zone_layers.rt90.getLayers()[0].getPopup().getContent().replace(/<[^>]+>/g, ' ')"), await p.js(
        "' RT 90 2.5 gon V  (national) EPSG:3021 Central meridian: 15\u00b048\u203229.8\u2033E Ellipsoid: Bessel 1841 a = 6\u2009377\u2009397.155 m"
        " 1/f = 299.1528128 Scale factor: 1 False northing: 0 m False easting: 1\u2009500\u2009000 m  From SWEREF 99 by the direct projection"
        " Central meridian: 15\u00b048\u203222.624306\u2033E Ellipsoid: GRS 80 Scale factor: 1.00000561024 False northing: \u2212667.711 m"
        " False easting: 1\u2009500\u2009064.274 m '"))
    await p.choose('#proj_rt90', 'rt90_5.0_gon_v')
    p.check('... of a local RT 90 zone, by way of the national', await p.js(
        "(t => [t.includes('Central meridian: 13\u00b033\u203229.8\u2033E'), t.includes('From SWEREF 99 by way of 2.5 gon V')])"
        "(zone_layers.rt90.getLayers()[0].getPopup().getContent())"), [True, True])
    p.check('... of the national SWEREF 99 grid', await p.run(
        "show_zone_outline('sweref99', 'sweref_99_tm');"
        " return zone_layers.sweref99.getLayers()[0].getPopup().getContent().replace(/<[^>]+>/g, ' ');"),
        ' SWEREF 99 TM  (national) EPSG:3006 Central meridian: 15°00′0.0″E Ellipsoid: GRS 80 a = 6 378 137 m'
        ' 1/f = 298.257222101 Scale factor: 0.9996 False northing: 0 m False easting: 500,000 m')
    # Every outline is closed, and over a net of points all over Sweden and
    # beyond it the inside of what is drawn is what the flag goes by.
    p.check('the outline of each local RT 90 zone is where its flag goes', await p.run("""
        return Object.keys(rt90_zones).filter(is_local_rt90).map(zone => {
            show_zone_outline('rt90', zone);
            const rings = zone_layers.rt90.getLayers().filter(l => l.options.dashArray === '6,4').map(l => l.getLatLngs().map(ll => [ll.lat, ll.lng]));
            const closed = rings.length > 0 && rings.every(ring => String(ring[0]) === String(ring[ring.length - 1]));
            let inside = 0, wrong = 0;
            for (let lat = 55.05; lat < 69.2; lat += 0.61) {
                for (let lon = 10.03; lon < 25; lon += 0.37) {
                    const drawn = point_in_rings(rings, lat, lon);
                    inside += drawn;
                    wrong += drawn !== point_in_zone_bounds(get_zone_bounds(zone), lat, lon);
                }
            }
            return [zone, closed, inside > 10, wrong];
        });"""), await p.js("Object.keys(rt90_zones).filter(is_local_rt90).map(zone => [zone, true, true, 0])"))


# ── The box at the top ───────────────────────────────────────────────────

async def box(p):
    await p.go()
    await p.key('/')
    p.check('/ puts the keyboard in the box', await p.js(FOCUS), 'find_text')
    await p.type_into('#lat_dd', '5/')
    p.check('... but not from a field', [await p.js(FOCUS), await p.value('#lat_dd')], ['lat_dd', '5/'])
    await p.js(f'set_lat_long({STOCKHOLM[0]}, {STOCKHOLM[1]})')

    await p.type_into('#find_text', '57.70887, 11.97456')
    p.check('a pair typed: how it is read, and what Enter does', await p.js(STATUS), 'Read as latitude 57.708870, longitude 11.974560. Press Enter to go there.')
    p.check('... which it has not done yet', await p.js(AT), STOCKHOLM)
    await p.run('map.setView([62, 15], 5, { animate: false });')
    await p.key('Enter')
    p.check('Enter goes there', [await p.js(POSITION), await p.js(STATUS)], [['57.708870', '11.974560'], 'Read as latitude 57.708870, longitude 11.974560.'])
    await p.becomes('... and the map too, as close as a place is seen at', '[map.getCenter().distanceTo([57.70887, 11.97456]) < 1, map.getZoom()]', [True, 12])
    await p.type_into('#find_text', '55.605 13.0038')
    await p.press('#find_button')
    p.check('... and so does Go', await p.js(POSITION), ['55.605000', '13.003800'])
    await p.type_into('#lat_dd', '56')
    p.check('what was said is taken back as another position is typed', await p.js(STATUS), '')

    await p.paste_into('#find_text', '18.068581, 59.329323')
    p.check('a pair pasted is gone to at once', [await p.js(POSITION), await p.js(STATUS)],
            [['59.329323', '18.068581'], 'Read as longitude and latitude, in that order: latitude 59.329323, longitude 18.068581.'])
    await p.paste_into('#find_text', 'https://www.openstreetmap.org/#map=15/57.70887/11.97456')
    p.check('... and a link', [await p.js(POSITION), await p.js(STATUS)], [['57.708870', '11.974560'], 'From the link: latitude 57.708870, longitude 11.974560.'])
    await p.paste_into('#find_text', 'https://minkarta.lantmateriet.se/plats/3006/v2.0/?e=674571&n=6580746&z=11')
    p.check('... one with a grid\'s pair', await p.js(STATUS), 'From the link, in SWEREF 99 TM: N 6580746, E 674571.')
    await p.paste_into('#find_text', 'SWEREF 99 16 30 6580406.33 239286.942')
    p.check('... in a panel\'s pair, and named there', await p.js(NOTES), ['The local zone here is RT 90 0 gon.', 'Outside this zone. The local zone here is SWEREF 99 18 00.'])
    await p.paste_into('#find_text', '33V 674571 6580746')
    p.check('a pair in a UTM zone', [await p.js(POSITION), await p.js(STATUS)], [['59.329327', '18.068587'], 'Read as UTM zone 33: N 6580746, E 674571.'])
    await p.paste_into('#find_text', 'SWEREF 99 16 30 6580406.33 239286.942')
    p.check('a pair in a named local zone chooses the zone, the pair as given', [await p.value('#proj_sweref99'), await p.js(fields('n_sweref99', 'e_sweref99', 'lat_dd')),
            await p.js(STATUS)], ['sweref_99_1630', ['6580406.330', '239286.942', '59.329323'], 'Read as SWEREF 99 16 30: N 6580406.33, E 239286.942.'])
    await p.paste_into('#find_text', '59.12, 11.387')
    p.check('a place abroad is said to be that', await p.js(STATUS), 'Read as latitude 59.120000, longitude 11.387000. That is outside Sweden.')
    for text, words in (('59.3', 'That is one coordinate. A position takes two.'),
                        ('https://maps.app.goo.gl/AbCdEf', 'A short link holds no position. Open it, and copy the address it leads to.')):
        await p.paste_into('#find_text', text)
        p.check(f'{text}: what is wrong', [await p.js(STATUS), await p.js(IN_RED)], [words, True])
    p.check('... the position as it was', await p.js(POSITION), ['59.120000', '11.387000'])
    await p.type_into('#find_text', '')
    await p.press('#find_button')
    p.check('Go with nothing in the box', [await p.js(STATUS), await p.js(FOCUS)],
            ['Paste coordinates or a link to a map here, or type the name of a place or an address.', 'find_text'])

    await p.choose('#proj_sweref99', 'sweref_99_tm')
    await p.paste_into('#find_text', '6579357 153904')
    p.check('a pair that is a place in several local zones: which?', [await p.js(STATUS), await p.js(CHOICES)],
            ['These numbers are a place in 5 local zones. Which zone are they from?',
             ['SWEREF 99 12 00 59.3293, 12.0686', 'SWEREF 99 13 30 59.3293, 13.5686', 'SWEREF 99 15 00 59.3293, 15.0686',
              'SWEREF 99 16 30 59.3293, 16.5686', 'SWEREF 99 18 00 59.3293, 18.0686']])
    await p.press('#find_results li:nth-child(5) button')
    p.check('... one chosen is the position\'s, and the list goes', [await p.js(POSITION), await p.value('#proj_sweref99'), await p.js("document.getElementById('find_results').hidden")],
            [['59.329323', '18.068581'], 'sweref_99_1800', True])
    await p.choose('#proj_sweref99', 'sweref_99_1330')
    await p.paste_into('#find_text', '6579357 153904')
    p.check('... the same pair once a zone is chosen in the panel: in that one, unasked', [await p.js(POSITION), await p.js("document.getElementById('find_results').hidden")],
            [['59.329323', '13.568581'], True])
    await p.choose('#proj_sweref99', 'sweref_99_tm')
    await p.paste_into('#find_text', '6579357 153904')
    chosen = "document.activeElement.querySelector('b').textContent"
    shut = "document.getElementById('find_results').hidden"
    await p.key('ArrowDown')
    await p.key('ArrowDown')
    down = await p.js(chosen)
    await p.key('ArrowUp')
    p.check('... by the arrow keys, down and up', [down, await p.js(chosen)], ['SWEREF 99 13 30', 'SWEREF 99 12 00'])
    await p.key('ArrowUp')
    p.check('... up from the first, back in the box', [await p.js(FOCUS), await p.js(shut)], ['find_text', False])
    await p.key('Escape')
    p.check('... and Escape shuts them, and leaves what is in the box', [await p.js(shut), await p.value('#find_text')], [True, '6579357 153904'])
    await p.paste_into('#find_text', '6579357 153904')
    await p.key('ArrowDown')
    await p.key('Escape')
    p.check('... in the box, or among them', [await p.js(FOCUS), await p.js(shut)], ['find_text', True])
    await p.paste_into('#find_text', '6579357 153904')
    for _ in range(7):
        await p.key('ArrowDown')
    p.check('... down to the last of them, and no further', await p.js(chosen), 'SWEREF 99 18 00')
    await p.paste_into('#find_text', '   ')
    p.check('nothing but spaces pasted: nothing to say', [await p.js(STATUS), await p.js(shut)], ['', True])
    await p.paste_into('#find_text', '6579357 153904')
    await p.press('#rt90_title')
    p.check('... as a press elsewhere does', await p.js(shut))

    points = 'A\t59.33\t18.07\nB\t57.71\t11.97\nC\t67.86\t20.23'
    await p.paste_into('#find_text', points)
    p.check('several lines pasted: a list, if so wished', [await p.js(STATUS), await p.js(CHOICES), await p.value('#bulk_input')],
            ['That is 3 lines.', ['Take them as a list of points and convert them all, further down'], ''])
    await p.press('#find_results button')
    p.check('... it is one, read in the grid its numbers are in', [await p.value('#bulk_input'), await p.value('#bulk_from'), await p.outcome()],
            [points, 'wgs84_dd', ['3 rows, split by tabs.', '3 of 3 rows converted.']])
    p.check('... brought into view, with the keyboard', await p.js(
        "[document.activeElement.id, (t => t >= 0 && t < 200)(document.getElementById('list_panel').getBoundingClientRect().top)]"), ['list_title', True])
    await p.paste_into('#find_text', 'Lat 57.70887\nLong 11.97456')
    p.check('two lines that are one position are that', await p.js(POSITION), ['57.708870', '11.974560'])
    await p.paste_into('#find_text', 'Drottningholms slott\n178 93 Drottningholm')
    p.check('... and an address of two lines is one', [await p.value('#find_text'), await p.js(STATUS), await p.js(shut)],
            ['Drottningholms slott 178 93 Drottningholm', 'Press Enter to look for this address.', True])
    p.check('nobody was asked anything all this while', p.questions() + p.questions(NOMINATIM), [])


def places_like(*names):
    """Wikidata's answer with places by these names, one degree apart."""
    return {'query': {'pages': [
        {'pageid': i, 'index': len(names) - i, 'title': f'Q{i}', 'coordinates': [{'lat': 60 + i, 'lon': 14 + i}],
         'entityterms': {'label': [name], 'description': [what]}} for i, (name, what) in enumerate(names)]}}


# The last lines of the list: the other search, and the rest of the world.
ADDRESS_TOO, PLACE_TOO = 'Look for a street address in OpenStreetMap', 'Look for a place with this name in Wikidata'
ABROAD_TOO = 'Look outside Sweden too'
SILENT = 'does not answer right now. Try again in a while; coordinates and links need no search.'
# For the page to wait as long as it takes, until its own twelve seconds are
# what is looked at: a machine with much to do can hold an answer for longer.
PATIENT = 'SEARCH_WAIT = 600000'


async def places(p):
    answers = {}
    p.wikidata = lambda asked: answers.get(asked['gsrsearch'], (200, {'batchcomplete': True}))
    p.nominatim = lambda asked: (200, [])
    answers['Mora haswbstatement:P625 haswbstatement:P17=Q34'] = (200, places_like(('Siljan', 'sjö i Dalarna'), ('Mora <b>', 'tätort i Dalarnas län')))
    abroad = places_like(('Mora, Minnesota', 'stad i USA'))
    abroad['query']['pages'] += [
        {'index': 0, 'title': 'Q7', 'coordinates': [{'lat': -43.3, 'lon': -11.2, 'globe': 'moon'}], 'entityterms': {'label': ['Mora'], 'description': ['månkrater']}},
        {'index': 2, 'title': 'Q8', 'coordinates': [{'lat': 99, 'lon': 0, 'globe': 'earth'}], 'entityterms': {'label': ['Ingen plats']}},
        {'index': 3, 'title': 'Q9', 'entityterms': {'label': ['Utan plats']}},
        {'index': 4, 'title': 'Q10', 'coordinates': [{'lat': 45.9, 'lon': -93.3, 'globe': 'earth'}]}]
    answers['Mora haswbstatement:P625'] = (200, abroad)
    await p.go()
    await p.js(PATIENT)
    await p.type_into('#find_text', 'Mora')
    p.check('a name typed: nothing said, and nobody asked', [await p.js(STATUS), p.questions()], ['', []])
    await p.paste_into('#find_text', 'Mora')
    p.check('... or pasted: what Enter does', [await p.js(STATUS), p.questions()], ['Press Enter to look for a place with this name.', []])
    await p.key('Enter')
    await p.becomes('Enter: the places with the name, in the search\'s order', f'[{STATUS}, {CHOICES}]',
                    ['2 places in Sweden, from Wikidata.', ['Mora <b> tätort i Dalarnas län', 'Siljan sjö i Dalarna', ADDRESS_TOO, ABROAD_TOO]])
    p.check('... asked for by that word alone, among items with a position in Sweden', p.questions(), [
        {'action': 'query', 'format': 'json', 'formatversion': '2', 'origin': '*', 'generator': 'search', 'gsrnamespace': '0', 'gsrlimit': '8',
         'gsrsearch': 'Mora haswbstatement:P625 haswbstatement:P17=Q34', 'prop': 'coordinates|entityterms', 'colimit': '50',
         'wbetterms': 'label|description', 'wbetlanguage': 'sv'}])
    p.check('... and OpenStreetMap neither asked nor credited', [p.questions(NOMINATIM), await p.js(CREDIT)], [[], []])
    await p.key('Enter')
    p.check('Enter again takes the first', [await p.js(POSITION), await p.value('#find_text'), await p.js(STATUS)],
            [['61.000000', '15.000000'], 'Mora <b>', 'Mora <b>, tätort i Dalarnas län: 61.00000, 15.00000.'])
    await p.becomes('... the map close enough for a town', still('map.getZoom()'), 13)
    await p.type_into('#find_text', 'Mora')
    await p.press('#find_button')
    await p.need("document.querySelectorAll('#find_results button').length === 4")
    p.check('asked again: from memory', len(p.questions()), 1)
    await p.key('ArrowDown')
    await p.key('Enter')
    await p.becomes('a lake is looked at from further off', still('[latitude, map.getZoom()]'), [60, 9])
    await p.type_into('#find_text', 'Mora')
    await p.key('Enter')
    await p.need("document.querySelectorAll('#find_results button').length === 4")
    await p.press('#find_results li:last-child button')
    await p.becomes(ABROAD_TOO + ': what is on earth, one of them with no name in Swedish', f'[{STATUS}, {CHOICES}]',
                    ['2 places, from Wikidata.', ['Mora, Minnesota stad i USA', 'Mora', ADDRESS_TOO]])

    await p.type_into('#find_text', 'Ingenstans')
    await p.key('Enter')
    await p.becomes('a name that no place has, nor any address', f'[{STATUS}, {CHOICES}]',
                    ['Neither a place nor an address in Sweden was found for “Ingenstans”.', [ABROAD_TOO]])
    await p.key('Enter')
    await p.becomes('... in the whole world either', f'[{STATUS}, {CHOICES}]', ['Neither a place nor an address was found for “Ingenstans”.', []])
    p.check('... both asked, in Sweden and then anywhere', [[q['gsrsearch'] for q in p.questions()][-2:], [(q['q'], q.get('countrycodes')) for q in p.questions(NOMINATIM)]],
            [['Ingenstans haswbstatement:P625 haswbstatement:P17=Q34', 'Ingenstans haswbstatement:P625'], [('Ingenstans', 'se'), ('Ingenstans', None)]])
    await p.type_into('#find_text', 'S:t Olof "x" | haswbstatement:P31')
    await p.key('Enter')
    await p.until(f"{STATUS}.startsWith('Neither')")
    p.check('a name cannot ask for something else', p.questions()[-1]['gsrsearch'], 'S t Olof x haswbstatement P31 haswbstatement:P625 haswbstatement:P17=Q34')

    refused = f'The search for places {SILENT}'
    for name, answer in (('Fel1', (429, {})), ('Fel2', (200, {'error': {'code': 'cirrussearch-too-busy-error'}}))):
        answers[f'{name} haswbstatement:P625 haswbstatement:P17=Q34'] = answer
        await p.type_into('#find_text', name)
        await p.key('Enter')
        await p.becomes(f'Wikidata refuses ({answer[0]}): said, and the others to ask', f'[{STATUS}, {IN_RED}, {CHOICES}, {FOCUS}]',
                        [refused, True, [ADDRESS_TOO, ABROAD_TOO], 'find_text'])
    answers['Fel1 haswbstatement:P625 haswbstatement:P17=Q34'] = (200, places_like(('Fel1', '')))
    await p.press('#find_button')
    await p.type_into('#find_text', 'Fel1')
    await p.key('Enter')
    await p.becomes('... and asked again it answers', CHOICES, ['Fel1', ADDRESS_TOO, ABROAD_TOO])

    p.held = (WIKIDATA,)
    await p.type_into('#find_text', 'Sen')
    await p.key('Enter')
    await p.becomes('while it is asked', STATUS, 'Looking for “Sen”…')
    await p.type_into('#find_text', '59.3, 18.1')
    await p.key('Enter')
    p.check('... a position instead: gone to, and no more said of the name', await p.js(f'[{STATUS}, {IN_RED}, {CHOICES}]'),
            ['Read as latitude 59.300000, longitude 18.100000.', False, []])
    await p.type_into('#find_text', 'Mora')
    await p.key('Enter')
    await p.need("document.querySelectorAll('#find_results button').length === 4")
    await p.let_through()
    p.check('another question takes its place', await p.js(f'[{STATUS}, {CHOICES}.length]'), ['2 places in Sweden, from Wikidata.', 4])
    answers['Falun haswbstatement:P625 haswbstatement:P17=Q34'] = (200, places_like(('Falun', 'tätort'),))
    p.held = (WIKIDATA,)
    await p.type_into('#find_text', 'Falun')
    await p.key('Enter')
    await p.key('Enter')
    await p.js("void document.getElementById('lat_dd').focus()")
    p.check('... or the same again, by one Enter more', await p.let_through(), 2)
    await p.becomes('... whose answer comes', f'[{STATUS}, {CHOICES}]', ['One place in Sweden, from Wikidata.', ['Falun tätort', ADDRESS_TOO, ABROAD_TOO]])
    p.check('... without taking the keyboard from where it is by then', await p.js(FOCUS), 'lat_dd')
    p.held = (WIKIDATA,)
    await p.js('SEARCH_WAIT = 150')
    await p.type_into('#find_text', 'Aldrig')
    await p.key('Enter')
    await p.becomes('no answer in time: said', STATUS, refused)
    p.errors = [e for e in p.errors if '429' not in e]


def an_answer(street, number='', town='Provköping', lat=60.0, lon=15.0, name='', size=0.0001, **more):
    """One of Nominatim's answers, for an address that is made up."""
    kind = {'category': 'place', 'type': 'house', 'place_rank': 30} if number else {'category': 'highway', 'type': 'residential', 'place_rank': 26}
    where = {'house_number': number, 'road': street, 'town': town, 'municipality': f'{town}s kommun', 'county': 'Provs län',
             'postcode': '123 45', 'country': 'Sverige', 'country_code': 'se', **more}
    return {**kind, 'lat': str(lat), 'lon': str(lon), 'name': name or ('' if number else street),
            'display_name': ', '.join(part for part in (name, number, street, town, 'Provs län', '123 45', 'Sverige') if part),
            'address': {key: value for key, value in where.items() if value},
            'boundingbox': [str(lat - size), str(lat + size), str(lon - size), str(lon + size)]}


async def addresses(p):
    answers, places = {}, {}
    p.nominatim = lambda asked: answers.get((asked['q'], asked.get('countrycodes')), (200, []))
    p.wikidata = lambda asked: places.get(asked['gsrsearch'], (200, {'batchcomplete': True}))

    async def look(words, how='Enter'):
        await p.type_into('#find_text', words)
        await (p.key('Enter') if how == 'Enter' else p.press(how))

    def asked():
        return [(q['q'], q.get('countrycodes')) for q in p.questions(NOMINATIM)]

    here = 'Storgatan 5, Provköping'
    answers[here, 'se'] = (200, [an_answer('Storgatan', '5', name='Salong <b>'), an_answer('Storgatan', '5', lat=60.0002)])
    await p.go()
    await p.js(PATIENT)
    pause = await p.js('ADDRESS_PAUSE')
    await p.js('ADDRESS_PAUSE = 0')     # until the pause is what is looked at
    await p.type_into('#find_text', here)
    p.check('an address typed: nothing said, and nobody asked', [await p.js(STATUS), asked()], ['', []])
    await p.paste_into('#find_text', here)
    p.check('... or pasted: what Enter does', [await p.js(STATUS), asked()], ['Press Enter to look for this address.', []])
    await p.key('Enter')
    await p.becomes('Enter: the house, once, and not the shop in it', f'[{STATUS}, {CHOICES}]',
                    ['One match in Sweden, from OpenStreetMap.', ['Storgatan 5 123 45 Provköping, Provs län', PLACE_TOO, ABROAD_TOO]])
    p.check('... a line between it and the searches that go further, which are not in bold', await p.js(
        "[...document.querySelectorAll('#find_results li:has(button)')].map(li => [getComputedStyle(li).borderTopWidth, getComputedStyle(li.querySelector('b')).fontWeight])"),
        [['0px', '600'], ['1px', '400'], ['0px', '400']])
    p.check('... credited under it', await p.js(CREDIT), [['© OpenStreetMap contributors', 'https://www.openstreetmap.org/copyright']])
    p.check('... Nominatim asked for those words in Sweden, and Wikidata not', [p.questions(NOMINATIM), p.questions()], [
        [{'q': here, 'format': 'jsonv2', 'addressdetails': '1', 'limit': '40', 'accept-language': 'sv', 'countrycodes': 'se'}], []])
    sent = next((headers for address, headers in p.headers.items() if address.startswith(NOMINATIM)), {})
    p.check('... told which site asks, as its rules have it', {k.lower(): v for k, v in sent.items()}.get('referer'), ORIGIN + '/')
    await p.key('ArrowDown')
    await p.key('ArrowDown')
    await p.key('ArrowDown')
    p.check('... the arrow keys go through the choices, and not to the credit', await p.js("document.activeElement.querySelector('b')?.textContent"), ABROAD_TOO)
    await p.key('ArrowUp')
    await p.key('ArrowUp')
    await p.key('Enter')
    p.check('Enter on it: gone to, where the house is', [await p.js(POSITION), await p.value('#find_text'), await p.js(STATUS)],
            [['60.000200', '15.000000'], here, 'Storgatan 5, 123 45 Provköping, Provs län: 60.00020, 15.00000.'])
    await p.becomes('... the map close enough for a house', still('map.getZoom()'), 17)
    p.check('... and the list gone, with its credit', await p.js("[document.getElementById('find_results').hidden, document.getElementById('find_results').childElementCount]"), [True, 0])
    await look(here.upper(), '#find_button')
    await p.need("document.querySelectorAll('#find_results button').length === 3")
    p.check('asked again, in capitals: from memory', asked(), [(here, 'se')])

    long_street = [an_answer('Långgatan', lat=60 + 0.001 * i, name='Långgatan', size=0.0005) for i in range(8)]
    answers['Långgatan 500, Provköping', 'se'] = (200, long_street)
    await look('Långgatan 500, Provköping')
    await p.becomes('a number that is not on the map: the street, in one line, and that it is that', f'[{STATUS}, {CHOICES}[0]]',
                    ['One match in Sweden, from OpenStreetMap: the street, but not number 500.', 'Långgatan the street, Provköping, Provs län'])
    await p.key('Enter')
    p.check('... and again when gone to', [await p.js(POSITION), await p.value('#find_text'), await p.js(STATUS)],
            [['60.000000', '15.000000'], 'Långgatan, Provköping', 'Långgatan, Provköping, Provs län: 60.00000, 15.00000.'
             ' That is a point on the street: OpenStreetMap does not have number 500.'])
    await p.becomes('... the map far enough to have the street in it', still('map.getZoom()'), 15)

    # A square is on the map both as a square and as the streets about it.
    def on_a_square(answer, **more):
        where = {('square' if key == 'road' else key): value for key, value in answer['address'].items()}
        return {**answer, 'address': where, **more}
    around = [an_answer('Provtorget', lat=60.001), an_answer('Provtorget', lat=59.999)]
    answers['Provtorget 1, Provköping', 'se'] = (200, [on_a_square(an_answer('Provtorget'), category='place', type='square', place_rank=25), *around])
    await look('Provtorget 1, Provköping')
    await p.becomes('... or that a square does not have: the square, once, and that it is that', f'[{STATUS}, {CHOICES}[0]]',
                    ['One match in Sweden, from OpenStreetMap: the street, but not number 1.', 'Provtorget the street, Provköping, Provs län'])
    await p.key('Enter')
    p.check('... in its middle', [await p.js(POSITION), await p.js(STATUS)],
            [['60.000000', '15.000000'], 'Provtorget, Provköping, Provs län: 60.00000, 15.00000. That is a point on the street: OpenStreetMap does not have number 1.'])
    answers['Provtorget 2, Provköping', 'se'] = (200, [on_a_square(an_answer('Provtorget', '2'))])
    await look('Provtorget 2, Provköping')
    await p.becomes('... and a house whose address is the square', f'[{STATUS}, {CHOICES}[0]]',
                    ['One match in Sweden, from OpenStreetMap.', 'Provtorget 2 123 45 Provköping, Provs län'])

    answers['Nygatan 1', 'se'] = (200, [an_answer('Nygatan', '1', town=f'Ort {i}', lat=56 + i) for i in range(12)])
    await look('Nygatan 1')
    await p.becomes('an address in many towns: ten of them, and what tells them apart', f'[{STATUS}, {CHOICES}.length, {CHOICES}[9]]',
                    ['The first 10 matches in Sweden, from OpenStreetMap. Write the town as well to find the right one.', 12, 'Nygatan 1 123 45 Ort 9, Provs län'])

    # What there is none of in the one is looked for in the other.
    answers['Lillstugan', 'se'] = (200, [an_answer('Skogsvägen', '7', name='Lillstugan', lat=61)])
    await look('Lillstugan')
    await p.becomes('a name that Wikidata has no place by: looked for in OpenStreetMap', f'[{STATUS}, {CHOICES}, {CREDIT}.length]',
                    ['One match in Sweden, from OpenStreetMap.', ['Lillstugan Skogsvägen 7, 123 45 Provköping, Provs län', ABROAD_TOO], 1])
    p.check('... after Wikidata was asked', [p.questions()[-1]['gsrsearch'], asked()[-1]], ['Lillstugan haswbstatement:P625 haswbstatement:P17=Q34', ('Lillstugan', 'se')])
    answers['Lillstugan', None] = (200, [an_answer('Skogveien', '7', name='Lillstugan', lat=62, country='Norge', country_code='no', postcode='0123')])
    before = len(p.questions())
    await p.press('#find_results li:nth-child(2) button')
    await p.becomes('... outside Sweden too: where it was found, and the country', f'[{STATUS}, {CHOICES}]',
                    ['One match, from OpenStreetMap.', ['Lillstugan Skogveien 7, 0123 Provköping, Provs län, Norge', PLACE_TOO]])
    p.check('... and Wikidata not asked about that', len(p.questions()), before)
    places['Hamntorget haswbstatement:P625 haswbstatement:P17=Q34'] = (200, places_like(('Hamntorget', 'torg'),))
    await look('Hamntorget')
    await p.becomes('an address that OpenStreetMap does not have: looked for in Wikidata', f'[{STATUS}, {CHOICES}, {CREDIT}]',
                    ['One place in Sweden, from Wikidata.', ['Hamntorget torg', ABROAD_TOO], []])

    # The two lines of the list that ask the other one.
    places['Björkgatan haswbstatement:P625 haswbstatement:P17=Q34'] = (200, places_like(('Björkgatan', 'gata'),))
    answers['Björkgatan', 'se'] = (200, [an_answer('Björkgatan', name='Björkgatan')])
    await look('Björkgatan')
    await p.need(f'{CHOICES}.includes({json.dumps(PLACE_TOO)})')
    await p.press('#find_results li:nth-child(2) button')
    await p.becomes(PLACE_TOO, f'[{STATUS}, {CHOICES}]', ['One place in Sweden, from Wikidata.', ['Björkgatan gata', ADDRESS_TOO, ABROAD_TOO]])
    await p.press('#find_results li:nth-child(2) button')
    await p.becomes(ADDRESS_TOO, f'[{STATUS}, {CHOICES}[0]]', ['One match in Sweden, from OpenStreetMap. For another town, write its name as well.', 'Björkgatan Provköping, Provs län'])

    await look('753 34')
    await p.becomes('a postcode is looked for, and not taken for two numbers', STATUS, 'Neither a place nor an address in Sweden was found for “753 34”.')
    p.check('... as an address', asked()[-1], ('753 34', 'se'))
    n = len(asked())
    await look('Storgatan ' + 'x' * 200)
    p.check('a text too long for a name: said, and not sent', [await p.js(STATUS), await p.js(IN_RED), await p.js(CHOICES), len(asked())],
            ['That is too long to be the name of a place or an address.', True, [], n])

    # The rules: a second between two questions, by the page's own clock, and
    # one that has been given up before its turn is not asked at all.
    await p.js(f'ADDRESS_PAUSE = {pause}')
    await p.run("for (const words of ['Agatan 1', 'Bgatan 1', 'Cgatan 1']) { find_text.value = words; find_go(); }")
    await p.becomes('three addresses in a row: the last is looked for', STATUS, 'Neither a place nor an address in Sweden was found for “Cgatan 1”.')
    p.check('... and the one before it, whose turn had not come, is not asked', [q for q, _ in asked()[n:] if q != 'Agatan 1'], ['Cgatan 1'])
    await p.js('performance.clearResourceTimings()')
    for words in ('Dgatan 1', 'Egatan 1'):
        await p.run(f"find_text.value = '{words}'; find_go();")
        await p.need(f"{STATUS} === 'Neither a place nor an address in Sweden was found for “{words}”.'")
    gap = await p.js(f"(times => times[1] - times[0])(performance.getEntriesByType('resource').filter(e => e.name.startsWith({json.dumps(NOMINATIM)})).map(e => e.startTime))")
    p.check('two after each other: at least a second apart', gap is not None and gap >= 1000)
    await p.js('ADDRESS_PAUSE = 0')

    # No answer.
    silent = f'The search for addresses {SILENT}'
    for name, answer in (('Felgatan 1', (403, {})), ('Felgatan 2', (429, {})), ('Felgatan 3', (200, {'error': 'x'}))):
        answers[name, 'se'] = answer
        await look(name)
        await p.becomes(f'Nominatim refuses ({answer[0]}): said, and the others to ask', f'[{STATUS}, {IN_RED}, {CHOICES}, {CREDIT}, {FOCUS}]',
                        [silent, True, [PLACE_TOO, ABROAD_TOO], [], 'find_text'])
    answers['Felgatan 1', 'se'] = (200, [an_answer('Felgatan', '1')])
    await look('Felgatan 1')
    await p.becomes('... and asked again it answers', f'{CHOICES}[0]', 'Felgatan 1 123 45 Provköping, Provs län')
    p.refused = (NOMINATIM,)
    await look('Någonstans')
    await p.becomes('out of reach, after Wikidata had nothing: both said', f'[{STATUS}, {IN_RED}, {CHOICES}]',
                    ['No place in Sweden was found for “Någonstans”, and the search for addresses ' + SILENT, True, [ABROAD_TOO]])
    p.refused, p.held = (), (NOMINATIM,)
    await p.js('SEARCH_WAIT = 1500')    # long enough for what is said meanwhile to be seen
    await look('Sengatan 1')
    await p.becomes('while it is asked', STATUS, 'Looking for “Sengatan 1”…')
    await p.becomes('no answer in time: said', f'[{STATUS}, {IN_RED}]', [silent, True])
    p.errors = [e for e in p.errors if '403' not in e and '429' not in e and 'ERR_CONNECTION_REFUSED' not in e]


async def at_home(p):
    """The page at its own address, the only one where it asks the proxy in
    proj/proxy for addresses, and not Nominatim itself."""
    answers = {'Storgatan 5, Provköping': (200, [an_answer('Storgatan', '5')]), 'Felgatan 1': (503, {}), 'Felgatan 2': (429, {})}
    p.at_home = True
    p.proxy = lambda asked: answers[asked['q']]
    p.wikidata = lambda asked: (200, {'batchcomplete': True})

    async def look(words):
        await p.type_into('#find_text', words)
        await p.key('Enter')

    await p.go()
    await p.js(PATIENT)
    p.check('the page at its own address', await p.js('location.href'), HOME + 'proj.html')
    await look('Storgatan 5, Provköping')
    await p.becomes('an address: found, and OpenStreetMap credited', f'[{STATUS}, {CHOICES}[0], {CREDIT}.length]',
                    ['One match in Sweden, from OpenStreetMap.', 'Storgatan 5 123 45 Provköping, Provs län', 1])
    p.check('... by the proxy, asked as Nominatim is elsewhere', p.questions(PROXY), [
        {'q': 'Storgatan 5, Provköping', 'format': 'jsonv2', 'addressdetails': '1', 'limit': '40', 'accept-language': 'sv', 'countrycodes': 'se'}])
    silent = f'The search for addresses {SILENT}'
    for words, why in (('Felgatan 1', 'is not to ask Nominatim'), ('Felgatan 2', 'has been asked too much')):
        await look(words)
        await p.becomes(f'the proxy {why}: said', f'[{STATUS}, {IN_RED}]', [silent, True])
    p.refused = (PROXY,)
    await look('Felgatan 3')
    await p.becomes('... or cannot be reached', f'[{STATUS}, {IN_RED}]', [silent, True])
    p.check('... and Nominatim is not asked in its place', p.questions(NOMINATIM), [])
    p.errors = [e for e in p.errors if '503' not in e and '429' not in e and 'ERR_CONNECTION_REFUSED' not in e]


# ── On the map ───────────────────────────────────────────────────────────

async def on_the_map(p):
    await p.go()

    async def spot(right, down):
        """A point of the map, from its middle: where it is in the window, and on the earth."""
        return await p.run("const m = document.getElementById('coord-map'), r = m.getBoundingClientRect();"
                           f" const x = Math.round(r.left + r.width / 2 + {right}), y = Math.round(r.top + r.height / 2 + {down});"
                           " const ll = map.mouseEventToLatLng({ clientX: x, clientY: y }).wrap(); return [x, y, ll.lat, ll.lng];")

    await p.js("document.getElementById('coord-map').scrollIntoView({ block: 'center' })")
    x, y, lat, lon = await spot(-90, 70)
    await p.mouse(('Moved', x, y, 0, 0))
    await p.becomes('the pointer\'s place is said while it is over the map', "document.getElementById('map_pointer').textContent",
                    f'{lat:.5f}, {lon:.5f} \u00b7 ' + await p.js(f"(g => 'N ' + g[0].toFixed(0) + ', E ' + g[1].toFixed(0))(to_grid('sweref_99_tm', {lat}, {lon}))"))
    await p.run("find_say('Something about the position there was.')")
    await p.click_at(x, y)
    await p.becomes('a click on the map is the position', f'Math.abs(latitude - {lat}) < 1e-9 && Math.abs(longitude - {lon}) < 1e-9')
    p.check('... and what the box said of the one before is gone', await p.js(STATUS), '')
    p.check('... in the fields', await p.value('#lat_dd'), f'{lat:.6f}')
    await p.becomes('... without the map going anywhere', still('Math.abs(map.getCenter().lat - 59.329323) < 1e-9'))
    await p.mouse(('Moved', 5, 5, 0, 0))
    await p.becomes('... and nothing when it is not', "document.getElementById('map_pointer').hidden")
    centre = await p.js('[map.getCenter().lat, map.getCenter().lng]')
    x, y, lat, lon = await spot(*await p.js('(size => [12 - size.x / 2, 0])(map.getSize())'))
    await p.click_at(x, y)
    await p.becomes('a click at the map\'s edge: the position there, the map where it was',
                    still(f'[Math.abs(latitude - {lat}) < 1e-9 && Math.abs(longitude - {lon}) < 1e-9, map.getCenter().lat, map.getCenter().lng]'), [True, *centre])
    await p.press('#position_back')

    x, y = await p.js("(r => [Math.round(r.left + 6), Math.round(r.top + r.height / 2)])(document.querySelector('.map-tools').getBoundingClientRect())")
    p.check('beside the map\'s narrow buttons is the map', await p.js(f"[!!document.elementFromPoint({x}, {y}).closest('#coord-map'), !!document.elementFromPoint({x}, {y}).closest('.map-tools')]"), [True, False])
    lat, lon = await p.js(f'(ll => [ll.lat, ll.lng])(map.mouseEventToLatLng({{ clientX: {x}, clientY: {y} }}))')
    await p.click_at(x, y)
    await p.becomes('... and a click there is the position', f'Math.abs(latitude - {lat}) < 1e-9 && Math.abs(longitude - {lon}) < 1e-9')
    await p.press('#position_back')

    here = await p.js(AT)
    x, y, *there = await spot(100, -60)
    await p.click_at(x, y, 2)
    await p.becomes('a double-click zooms', still('map.getZoom()'), 13)
    p.check('... and leaves the position, and the ones before it, as they were', [await p.js(AT), await p.js('earlier.length')], [here, 1])
    # As events of the page's own, [kind, which click, when it was made]. A
    # double-click says when it is handled, as browsers have it.
    double = f"""(...clicks) => {{
        for (const [kind, detail, at] of clicks) {{
            const e = new MouseEvent(kind, {{ bubbles: true, cancelable: true, detail, clientX: {x}, clientY: {y} }});
            Object.defineProperty(e, 'timeStamp', {{ value: at }});
            map.getContainer().dispatchEvent(e);
        }}
        return [latitude, longitude, earlier.length];
    }}"""
    p.check('... however late the page hears of it', await p.js(f"({double})(['click', 1, 100000], ['click', 2, 100300], ['dblclick', 2, 109000])"), [*here, 1])
    clicked = await p.js(f"({double})(['click', 1, 200000])")
    p.check('a click is a position again', [clicked[:2] != here, clicked[2]], [True, 2])
    p.check('... which a double-click on something that lies on the map does not take back', await p.js(f"({double})(['dblclick', 2, 200400])"), clicked)
    p.check('... nor one whose first click was on that', await p.js(f"({double})(['click', 2, 203000], ['dblclick', 2, 203000])"), clicked)
    await p.need(still())
    await p.press('#position_back')

    await p.press('#position_back')
    p.check('Previous', [await p.js(AT), await p.js("document.getElementById('position_back').disabled")], [STOCKHOLM, True])
    await p.need(still())
    x, y = await p.run("const r = map_marker.getElement().getBoundingClientRect(); return [r.left + r.width / 2, r.top + 12];")
    await p.mouse(('Moved', x, y, 0, 0), ('Pressed', x, y, 1, 1), *(('Moved', x + 10 * step, y + 5 * step, 0, 1) for step in range(1, 9)))
    p.check('the marker dragged: the fields follow', await p.js('map_marker.getLatLng().lat === latitude && longitude > 18.0686') and await p.value('#lat_dd'),
            await p.js('latitude.toFixed(6)'))
    await p.mouse(('Released', x + 80, y + 40, 1, 0))
    dropped = await p.js(AT)
    p.check('... let go: there', [dropped[1] > 18.0686, dropped[0] < 59.3293], [True, True])
    await p.need(still())
    x, y = await p.run("const r = map_marker.getElement().getBoundingClientRect(); return [r.left + r.width / 2, r.top + 12];")
    await p.mouse(('Moved', x, y, 0, 0), ('Pressed', x, y, 1, 1), *(('Moved', x - 10 * step, y, 0, 1) for step in range(1, 9)), ('Released', x - 80, y, 1, 0))
    p.check('... dragged again: further', await p.js('longitude') < dropped[1])
    back = []
    for _ in range(2):
        await p.press('#position_back')
        back.append(await p.js(AT))
    p.check('... Previous: from where it was taken each time', back, [dropped, STOCKHOLM])
    await p.run("set_lat_long(60, 18); set_lat_long(61, 18); set_lat_long(61, 18); set_lat_long(61, 19); find_say('Something about this one.');")
    back = []
    for _ in range(3):
        await p.press('#position_back')
        back.append([*await p.js(AT), await p.js(STATUS), await p.js('document.activeElement.id === "position_back"')])
    p.check('... to each position there was, and once to one gone to twice; what was said of the one left is gone, and the keyboard is on the button while there are more',
            back, [[61, 18, '', True], [60, 18, '', True], [*STOCKHOLM, '', False]])
    off = "[document.getElementById('position_back').disabled, document.activeElement === document.body]"
    p.check('... the button off then, and without the keyboard', await p.js(off), [True, True])
    await p.js(f'set_lat_long({STOCKHOLM[0]}, {STOCKHOLM[1]})')
    p.check('... as it stays when one goes to where one is', await p.js(off), [True, True])

    await p.need(still())
    zoom = await p.js('map.getZoom()')
    on_screen = '(q => [q.x, q.y])(map.latLngToContainerPoint(map_marker.getLatLng()))'
    x, y = await p.js(on_screen)
    await p.run("const b = document.querySelector('[data-on-click=\"map_zoom_in\"]'); b.click(); b.click(); b.click();")
    await p.becomes('Zoom in pressed three times at once: three steps', still('map.getZoom()'), zoom + 3)
    p.check('... about the marker, which stays where it is', await p.js(f'(q => Math.abs(q[0] - {x}) <= 1 && Math.abs(q[1] - {y}) <= 1)({on_screen})'))
    await p.press('[data-on-click="map_zoom_out"]')
    await p.becomes('Zoom out', still('map.getZoom()'), zoom + 2)
    middle = 'map.getCenter().distanceTo([62, 15]) < 100'
    for what, set_up in (('the marker out of view', ''), ('no position', "lat_dd.value = ''; angle_typed({}, lat_dd);")):
        await p.run(f"map.setView([62, 15], 9, {{ animate: false }}); {set_up}")
        await p.press('[data-on-click="map_zoom_in"]')
        await p.becomes(f'... with {what}: about the middle', still(f'[map.getZoom(), {middle}]'), [10, True])
    await p.run(f'map.setView({STOCKHOLM}, 12, {{ animate: false }}); set_lat_long(59.335, 18.06);')
    await p.becomes('a position in view leaves the map where it is', still(f'[map.getZoom(), map.getCenter().distanceTo({STOCKHOLM}) < 100]'), [12, True])
    await p.run('const b = map.getBounds(); set_lat_long(b.getNorth() - 0.02 * (b.getNorth() - b.getSouth()), b.getCenter().lng);')
    await p.becomes('... and one at its very edge brings it along', still('[map.getZoom(), map.getCenter().distanceTo([latitude, longitude]) < 100]'), [12, True])

    zooms = {'a button': "document.querySelector('[data-on-click=\"map_zoom_in\"]').click()",
             'the wheel': 'map.setZoom(13)', 'one zoom asked for twice': 'map.setZoom(13); map.setZoom(13)'}
    views = {'a position': ('go_to(59.6, 18.6, 11)', 'map.getCenter().distanceTo([59.6, 18.6]) < 100 && map.getZoom() === 11'),
             'one out of view': ('set_lat_long(59.6, 18.6)', 'map.getCenter().distanceTo([59.6, 18.6]) < 100'),
             'a zone': ("see_zone(null, document.querySelector('#rt90 .zone-row .btn'))", 'map.getZoom() < 8')}
    for how, zoom_in in zooms.items():
        for what, (ask, there) in views.items():
            for when, both in (('as', f'{zoom_in}; {ask}; done();'), ('while', f"map.once('zoomanim', () => {{ {ask}; done(); }}); {zoom_in};")):
                await p.run(f'go_to({STOCKHOLM[0]}, {STOCKHOLM[1]}, 12);')
                await p.need(still())
                await p.js(f'new Promise(done => {{ {both} }})')
                await p.becomes(f'{what} asked for {when} {how} zooms the map: gone to from there', still(there))
    await p.run('map.setView([62, 15], 6, { animate: false });')
    await p.press('[data-on-click="map_centre"]')
    await p.becomes('Go to the marker', still('map.getCenter().distanceTo(map_marker.getLatLng()) < 1 && map.getZoom()'), 12)

    layers = ("[map_layers.active, map.hasLayer(map_layers.street), map.hasLayer(map_layers.satellite),"
              " document.getElementById('map_layer_btn').innerText.trim()]")
    await p.press('#map_layer_btn')
    p.check('the layer button: satellite on, and the button offers the map', await p.js(layers), ['satellite', False, True, 'Map'])
    p.check('... with the sources Esri names', (await p.js("document.querySelector('.leaflet-control-attribution').innerText")).strip(),
            '\u00a9 Esri \u2014 Source: Esri, Vantor, Earthstar Geographics, and the GIS User Community')
    await p.press('#map_layer_btn')
    p.check('... and back', await p.js(layers), ['street', True, False, 'Satellite'])
    closest = await p.js('[map_layers.street.options.maxZoom, map_layers.satellite.options.maxZoom]')
    p.check('the map goes closer than the satellite pictures', closest[0] > closest[1])
    for when, both in (('from that close', f'map.setView(map_marker.getLatLng(), {closest[0]}, {{ animate: false }}); map_toggle_layer(); done();'),
                       ('on the way there', f"map.setView(map_marker.getLatLng(), {closest[0]} - 1, {{ animate: false }});"
                                            f" map.once('zoomanim', () => {{ map_toggle_layer(); done(); }}); map.setZoom({closest[0]});")):
        await p.js(f'new Promise(done => {{ {both} }})')
        await p.becomes(f'... {when} to them: as close as they go', still('[map_layers.active, map.getZoom()]'), ['satellite', closest[1]])
        await p.click('#map_layer_btn')
    p.check('... a layer that goes as close asks nothing of the map', await p.run('map_toggle_layer(); map_toggle_layer(); return [view_wanted, zoom_wanted, map_waking];'), [None, None, False])

    await p.run('map.setView([59.33, 378.07], 12, { animate: false });')
    x, y, lat, lon = await spot(60, 60)
    await p.click_at(x, y)
    await p.becomes('a click a turn around the world away: the place on this one', '[Math.abs(longitude - 18.07) < 0.2, lat_dd.value !== "", n_sweref99.value !== ""]', [True, True, True])
    await p.js("document.getElementById('coord-map').focus()")

    await p.js(f'set_lat_long({STOCKHOLM[0]}, {STOCKHOLM[1]})')
    for place in ((55.6, 13.0), (57.7, 11.97), (67.86, 20.23)):
        await p.js(f'set_lat_long({place[0]}, {place[1]})')
    await p.becomes('a position out of view brings the map', still('map.getBounds().contains([67.86, 20.23])'))
    back = []
    for _ in range(3):
        await p.press('#position_back')
        back.append(await p.js(AT))
    p.check('Previous, one by one', back, [[57.7, 11.97], [55.6, 13.0], STOCKHOLM])
    p.check('... as far back as they are kept', await p.run(
        'earlier = []; EARLIER_KEPT = 3; for (const lat of [55, 56, 57, 58, 59]) set_lat_long(lat, 15); return earlier.map(at => at[0]);'), [56, 57, 58])


async def my_position(p):
    async def allowed(setting):
        await p.browser.wire.call('Browser.setPermission', {'permission': {'name': 'geolocation'}, 'setting': setting, 'origin': ORIGIN, 'browserContextId': p.context})
    await allowed('granted')
    await p.call('Emulation.setGeolocationOverride', {'latitude': 57.70887, 'longitude': 11.97456, 'accuracy': 48.6})
    await p.go()
    await p.press('#my_position_btn')
    await p.becomes('My position', f'[{POSITION}, {STATUS}]', [['57.708870', '11.974560'], 'Your position, to within about 49 m.'])
    await p.becomes('... the map close to it, a circle as wide as it is unsure', still("[map.getZoom(), map_circle.getRadius(), map_circle.getLatLng().equals([57.70887, 11.97456]), map_circle.getElement().matches('.map-accuracy')]"), [15, 48.6, True, True])
    p.check('... and the button ready again', await p.js("[my_position_btn.disabled, my_position_btn.hasAttribute('aria-busy')]"), [False, False])
    await p.js('set_lat_long(59, 18)')
    p.check('another position: no circle', await p.js('map_circle'), None)
    await allowed('denied')
    await p.press('#my_position_btn')
    await p.becomes('... where the browser may not tell', f"[{STATUS}, document.getElementById('find_status').classList.contains('error')]",
                    ['The browser may not tell this page where you are. Allow it for this site, and try again.', True])
    p.check('... the position as it was', await p.js(AT), [59, 18])
    for code, words in ((2, 'Your device cannot tell where it is right now.'), (3, 'Your device did not tell where it is in time. Try again.')):
        await p.run(f'Geolocation.prototype.getCurrentPosition = (found, failed) => failed({{ code: {code} }});')
        await p.press('#my_position_btn')
        p.check(f'... where the device does not, for reason {code}', await p.js(f'[{STATUS}, my_position_btn.disabled]'), [words, False])

    # An answer that comes when something else has been done meanwhile.
    await p.run("Geolocation.prototype.getCurrentPosition = (found, failed) => { window.__found = () => found({ coords: { latitude: 65, longitude: 22, accuracy: 10 } }); window.__failed = () => failed({ code: 3 }); };")
    asking = 'Asking your device where it is…'
    for what, action, want in (
            ('a position typed', lambda: p.type_into('#lat_dd', '57.5'), [57.5, 18]),
            ('a click on the map', lambda: p.js('map_on.pick(58.5, 16.5), 1'), [58.5, 16.5]),
            ('Previous', lambda: p.press('#position_back'), None),
            ('something written in the box', lambda: p.type_into('#find_text', 'Upps'), None)):
        for answer in ('__found', '__failed'):
            await p.js('set_lat_long(59, 18), set_lat_long(59, 17.5), set_lat_long(59, 18), 1')
            await p.press('#my_position_btn')
            p.check(f'My position asks, and then comes {what}', await p.js(f'[{STATUS}, my_position_btn.disabled]'), [asking, True])
            await action()
            before = await p.js(AT)
            await p.js(f'window.{answer}(), 1')
            p.check(f'... which stands when the device {"answers" if answer == "__found" else "gives up"}, and nothing is said', await p.js(f'[{AT}, {STATUS}, my_position_btn.disabled, !!map_circle]'),
                    [want or before, '', False, False])
    await p.js('set_lat_long(59, 18), 1')
    await p.press('#my_position_btn')
    await p.js('window.__found(), 1')
    p.check('... and with nothing between, it is the position', await p.js(f'[{AT}, {STATUS}]'), [[65, 22], 'Your position, to within about 10 m.'])

    for owner, name, value, words in (('Navigator.prototype', 'geolocation', 'undefined', 'This browser cannot tell where you are.'),
                                      ('window', 'isSecureContext', 'false', 'A page may ask for your position over HTTPS only.')):
        await p.run(f"Object.defineProperty({owner}, '{name}', {{ value: {value}, configurable: true }});")
        await p.press('#my_position_btn')
        p.check(f'... where it cannot be asked for: {name}', await p.js(f"[{STATUS}, document.getElementById('find_status').classList.contains('error'), my_position_btn.disabled]"),
                [words, True, False])


async def the_keyboard(p):
    """What the keyboard comes to: seen, clear of the two bars, and not under the box's list."""
    p.wikidata = lambda q: (200, places_like(('Sala', 'ort'), ('Salem', 'ort'), ('Salen', 'ort')))
    await p.window(1280, 620)
    await p.go()
    await p.js('document.activeElement.blur(), window.scrollTo(0, 0), 1')
    await p.key('Tab')
    await p.becomes('the first stop is the link to the content, over the title bar', "(e => { const r = e.getBoundingClientRect(); return [e.className, document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2) === e]; })(document.activeElement)", ['skip-link', True])

    async def found():
        await p.type_into('#find_text', 'Sal')
        await p.key('Enter')
        await p.need('!find_results.hidden')
    await found()
    await p.becomes('a name looked for: the keyboard is on the first of the finds', "document.activeElement.closest('#find_results') !== null")
    for _ in range(12):
        await p.key('Tab')
        if await p.js("!document.activeElement.closest('.find')"):
            break
    p.check('Tab out of the box shuts its list, which lies over what comes next', await p.js("[!!document.activeElement.closest('.find'), document.activeElement !== document.body, find_results.hidden]"), [False, True, True])
    await found()
    await p.key('ArrowUp')
    p.check('... and up to the field does not', await p.js("[document.activeElement.id, find_results.hidden]"), ['find_text', False])
    await p.key('Escape')

    for place in ('#rt90_show_zone', '#proj_rt90', '#bulk_from', '#copy_link'):
        await p.js(f"document.querySelector('{place}').focus(), 1")
        await p.key('/')
        p.check(f'/ from {place} goes to the box', await p.js(FOCUS), 'find_text')
    for place in ('#lat_dd', '#bulk_input'):
        await p.js(f"document.querySelector('{place}').focus(), 1")
        await p.key('/')
        p.check(f'... and is written in {place}', await p.js(f"[document.activeElement.id, document.querySelector('{place}').value.includes('/')]"), [place[1:], True])
    await p.go()
    await p.press('[popovertarget=open_menu]')
    await p.need("open_menu.matches(':popover-open')")
    await p.key('/')
    p.check('... out of an open menu, which shuts', await p.js("[document.activeElement.id, open_menu.matches(':popover-open')]"), ['find_text', False])

    await p.choose('#bulk_from', 'wgs84_dd')
    await p.list('A;59.33;18.07\nB;57.71;11.97\nC;55.60;13.00')
    await p.need('bulk_pins && bulk_pins.getLayers().length === 3')
    p.check('the pins are no stops for the Tab key', await p.js("[...document.querySelectorAll('.bulk-pin')].map(e => e.tabIndex)"), [-1, -1, -1])
    for height in (760, 680, 600):
        await p.window(1280, height)
        await p.js("document.activeElement.blur(), window.scrollTo(0, 0), 1")
        under, stops, last = [], 0, None
        for _ in range(110):
            await p.key('Tab')
            # Its name, and how far of it is behind the title bar or the footer; of the
            # list's field, which is half the window high, of its first lines.
            at = await p.js("(e => { if (!e || e === document.body || e.closest('body > header, body > footer, nav, .nav-toggle, .skip-link')) return null; const r = e.getBoundingClientRect(), end = e.tagName === 'TEXTAREA' ? r.top + 60 : r.bottom;"
                            " const top = document.querySelector('body > header').getBoundingClientRect().bottom, bottom = document.querySelector('body > footer').getBoundingClientRect().top;"
                            " return [e.id || e.className || e.textContent.trim(), r.height > bottom - top ? 0 : Math.round(Math.max(0, top - r.top, end - bottom))]; })(document.activeElement)")
            if at and at != last:
                stops += 1
                if at[1] > 1:
                    under.append(at)
            last = at
        p.check(f'in a window {height} high, whatever Tab comes to is clear of the title bar and the footer', [stops > 40, under], [True, []])


async def late_searches(p):
    """A search whose answer comes when the page has gone elsewhere."""
    p.wikidata = lambda q: (200, places_like(('Sala', 'ort'), ('Salem', 'ort')))
    await p.go()
    for what, action in (('a position is typed', lambda: p.type_into('#lat_dd', '57.5')), ('the map is clicked', lambda: p.js('map_on.pick(58.5, 16.5), 1'))):
        p.held = (WIKIDATA,)
        await p.type_into('#find_text', 'Sal' + what[-2:])
        await p.key('Enter')
        async for _ in p.looks(10):
            if p.waiting:
                break
        p.check('a search on its way', [len(p.waiting), (await p.js(STATUS))[:11]], [1, 'Looking for'])
        await action()
        await p.let_through()
        await p.js('new Promise(done => setTimeout(done, 200)).then(() => 1)')
        p.check(f'... and {what}: its answer opens no list over that, and says nothing', await p.js(f'[find_results.hidden, {STATUS}]'), [True, ''])


async def menus(p):
    await p.go()
    items = "[...document.querySelectorAll('#open_menu [role=menuitem]:not([hidden])')].map(a => [a.textContent, a.href])"
    is_open = "document.getElementById('{0}').matches(':popover-open') && document.querySelector('[popovertarget=\"{0}\"]').getAttribute('aria-expanded')"
    await p.press('[popovertarget="open_menu"]')
    await p.becomes('Open in opens a menu', is_open.format('open_menu'), 'true')
    p.check('... just under its button, right edges together', await p.js("(() => { const m = document.getElementById('open_menu').getBoundingClientRect(),"
            " b = document.querySelector('[popovertarget=open_menu]').getBoundingClientRect(); return [Math.round(m.top - b.bottom), Math.round(b.right - m.right)]; })()"), [4, 0])
    p.check('... of maps, each at the position', await p.js(items), [
        ['Google Maps', 'https://www.google.com/maps/search/?api=1&query=59.329323%2C18.068581'],
        ['OpenStreetMap', 'https://www.openstreetmap.org/?mlat=59.329323&mlon=18.068581#map=12/59.329323/18.068581'],
        ['Min karta', 'https://minkarta.lantmateriet.se/plats/3006/v2.0/?e=674571&n=6580746&z=11&mapprofile=karta']])
    p.check('... in tabs of their own, which are told nothing of this one', await p.js(
        "[...document.querySelectorAll('#open_menu a')].every(a => a.target === '_blank' && a.rel === 'noopener noreferrer')"))
    await p.becomes('... its first choice has the keyboard', FOCUS, 'Google Maps')
    walk = []
    for key in ('ArrowDown', 'ArrowDown', 'ArrowDown', 'ArrowUp', 'Home', 'End'):
        await p.key(key)
        walk.append(await p.js(FOCUS))
    p.check('... and the arrow keys go round it', walk, ['OpenStreetMap', 'Min karta', 'Google Maps', 'Min karta', 'Google Maps', 'Min karta'])
    await p.key('Escape')
    await p.becomes('Escape shuts it, the keyboard back on its button',
                    "[document.getElementById('open_menu').matches(':popover-open'), document.activeElement.getAttribute('popovertarget'), document.activeElement.getAttribute('aria-expanded')]",
                    [False, 'open_menu', 'false'])
    await p.js('set_lat_long(59.12, 11.387)')
    await p.press('[popovertarget="open_menu"]')
    await p.becomes('abroad Lantmäteriet\'s map is not among them', items + '.map(i => i[0])', ['Google Maps', 'OpenStreetMap'])
    await p.press('#rt90_title')
    await p.becomes('a press elsewhere shuts it', "document.getElementById('open_menu').matches(':popover-open')", False)
    await p.type_into('#lat_dd', 'abc')
    await p.press('[popovertarget="open_menu"]')
    await p.becomes('with no position there is none to open', "[...document.querySelectorAll('#open_menu > *')].filter(e => e.checkVisibility()).map(e => e.textContent)", ['There is no position to open.'])
    await p.key('Escape')

    await p.js("window.scrollTo(0, document.getElementById('bulk_save').getBoundingClientRect().top + scrollY - innerHeight + document.querySelector('body > footer').offsetHeight + 60)")
    x, y = await p.js("(r => [r.left + r.width / 2, r.top + r.height / 2])(document.getElementById('bulk_save').getBoundingClientRect())")
    await p.click_at(x, y)
    await p.becomes('Save as, low in the window, opens over its button and all in view', "(() => { const m = document.getElementById('save_menu'), r = m.getBoundingClientRect(),"
                    " b = document.getElementById('bulk_save').getBoundingClientRect(); return m.matches(':popover-open') && r.top >= 0 && r.bottom <= b.top && r.right <= innerWidth && r.left >= 0; })()")
    await p.press('#bulk_leave_out')
    p.check('a choice that is ticked leaves it open', await p.js("[document.getElementById('bulk_leave_out').getAttribute('aria-checked'), document.getElementById('save_menu').matches(':popover-open')]"), ['true', True])
    await p.js("window.scrollBy(0, 60)")
    await p.becomes('its button scrolling away shuts it', "document.getElementById('save_menu').matches(':popover-open')", False)


# ── The list read ────────────────────────────────────────────────────────

async def list_read(p):
    await p.go()
    await p.choose('#bulk_from', 'wgs84_dd')
    heads = "[...document.querySelectorAll('#import_preview th')].map(t => t.textContent + (t.dataset.role ? ' = ' + t.dataset.role : ''))"
    p.check('one row pasted is read and converted at once', await p.list('59.3\t18.0'), ['1 row, split by tabs.', '1 of 1 row converted.'])
    p.check('... its columns, and what they are read as', await p.js(heads), ['Column 1 = Latitude', 'Column 2 = Longitude'])
    p.check('... as whole metres', await p.text('#bulk_output'), await p.js("to_grid('sweref_99_tm', 59.3, 18).map(v => v.toFixed(0)).join('\\t')"))
    p.check('a header, semicolons and a name', await p.list('id;lat;lon;djup\nA;59.3;18.0;7\nB;59.4;18.1;8'), ['2 rows, split by semicolons, under a header.', '2 of 2 rows converted.'])
    p.check('... the columns marked, and the rest', await p.js(heads), ['id = Name', 'lat = Latitude', 'lon = Longitude', 'djup'])
    p.check('... those that are not read are dimmed', await p.js("[...document.querySelectorAll('#import_preview tbody tr:first-child td')].map(c => c.className)"), ['read', 'read', 'read', ''])
    p.check('... to choose from', await p.js("['import_col1', 'import_id'].map(id => [...document.getElementById(id).options].map(o => o.textContent))"),
            [['id', 'lat', 'lon', 'djup'], ['None', 'id', 'lat', 'lon', 'djup']])
    p.check('... under the names of the pair', await p.js("[import_col1_name.textContent, import_col2_name.textContent]"), ['Latitude', 'Longitude'])
    await p.choose('#bulk_from', 'rt90_2.5_gon_v')
    p.check('... which are those of the grid', await p.js("[import_col1_name.textContent, import_col2_name.textContent]"), ['X', 'Y'])
    await p.choose('#bulk_from', 'wgs84_dd')

    await p.list('a;b\n59.3;18')
    await p.choose('#import_header', 'no')
    p.check('a first row of names read as a point when told so', await p.outcome(), ['2 rows, split by semicolons.', '1 of 2 rows converted, 1 error.'])
    await p.list('a;b\n59.3;18\n59.4;18.1')
    p.check('... nor when a row is added to it', [await p.value('#import_header'), await p.text('#import_status')], ['no', '3 rows, split by semicolons.'])
    await p.list('c;d\n59.5;18\n59.6;18.1')
    p.check('... but another list is read afresh', [await p.value('#import_header'), await p.text('#import_status')], ['auto', '2 rows, split by semicolons, under a header.'])
    await p.choose('#import_delimiter', 'comma')
    p.check('split by what is not in it: one column, and what is missing', [await p.text('#import_status'),
            await p.js("document.getElementById('import_status').classList.contains('error')")],
            ['Each row needs two coordinates, with a tab, semicolon, comma or space between them.', True])
    await p.choose('#import_delimiter', 'auto')

    p.check('comments and blank lines are passed over', (await p.list('# a comment\n\n59.3\t18.0\n'))[0], '1 row, split by tabs.')
    p.check('... and a row goes by its line everywhere', await p.js(
        "[bulk_gutter.textContent, results_table.tBodies[0].rows[0].cells[0].textContent, bulk_pins.getLayers()[0].options.icon.options.html]"), ['3', '3', '<span>3</span>'])
    p.check('the lines are numbered', await p.text('#bulk_lines'), '1\n2\n3\n4\n')
    await p.list('59.3\t\n59.4\t18.1\nabc\t1\n95\t18')
    p.check('what is wrong with a row is said on its line', [await p.text('#bulk_status'), (await p.text('#bulk_output')).split('\n')[0::2], (await p.text('#bulk_output')).split('\n')[3]],
            ['1 of 4 rows converted, 3 errors.', ['ERROR line 1: Longitude is missing', 'ERROR line 3: Latitude "abc" cannot be read'],
             'ERROR line 4: Latitude 95 is not between -90 and 90'])

    await p.type_into('#bulk_input', '')
    await p.becomes('emptied: nothing left of it', "[import_panel.hidden, results_panel.hidden, import_status.textContent, bulk_status.textContent, bulk_output.textContent, bulk_pins]",
                    [True, True, '', '', '', None])
    await p.call('Input.insertText', {'text': '59.3\t18'})
    await p.becomes('typed: converted when the typing rests', "[import_status.textContent, bulk_status.textContent]", ['1 row, split by tabs.', '1 of 1 row converted.'])
    await p.call('Input.insertText', {'text': '\n59.4\t'})
    await p.need('bulkTimer === 0')
    p.check('... a line not finished is not wrong yet', await p.outcome(), ['1 row, split by tabs.', '1 of 1 row converted.'])
    await p.key('Tab')
    p.check('... until the list is left', await p.outcome(), ['2 rows, split by tabs.', '1 of 2 rows converted, 1 error.'])
    await p.js("(t => { t.focus(); t.setSelectionRange(t.value.length, t.value.length); })(bulk_input)")
    await p.call('Input.insertText', {'text': '18.1'})
    await p.key('Enter', modifiers=2)
    await p.becomes('Ctrl+Enter converts what was just typed', 'bulk_status.textContent', '2 of 2 rows converted.')
    await p.call('Input.insertText', {'text': '\n59.5\t18.2'})
    p.check('... and so does Copy', [await p.said(p.click('#bulk_copy')), len((await p.js('window.__copied')).split('\n'))], [['Copied 3 rows.'], 3])

    await p.choose('#bulk_from', 'rt90_2.5_gon_v')
    hint = "[bulk_hint.hidden, bulk_hint.querySelector('span').textContent, bulk_hint.querySelector('button').textContent]"
    p.check('numbers that are surely in another grid: said, with what to do', await p.js(hint),
            [False, 'These numbers look like latitude and longitude, not RT 90 2.5 gon V.', 'Read them as latitude and longitude'])
    await p.press('#bulk_hint button')
    p.check('... and done', [await p.value('#bulk_from'), await p.js('bulk_hint.hidden'), await p.text('#bulk_status')], ['wgs84_dd', True, '3 of 3 rows converted.'])
    await p.list('6580745\t674571')
    p.check('... for a grid too', (await p.js(hint))[1:], ['These numbers look like SWEREF 99 TM, not latitude and longitude.', 'Read them as SWEREF 99 TM'])
    await p.list('\n6580745\t674571')
    p.check('an empty line first is a line too', await p.text('#bulk_lines'), '1\n2\n')
    await p.run('map.setView([66, 20], 9, { animate: false });')
    await p.choose('#bulk_from', 'sweref_99_tm')
    await p.becomes('another grid to read a list in takes the map to its points', still('map.getBounds().contains([59.3293, 18.0686])'))
    await p.run('map.setView([66, 20], 9, { animate: false });')
    await p.choose('#bulk_to', 'wgs84_dms')
    p.check('... and another to convert it to does not', [await p.text('#bulk_status'), await p.js("bulk_output.textContent[0]")], ['1 of 1 row converted.', 'N'])
    await p.becomes('... the map where it was', still('[map.getZoom(), map.getCenter().distanceTo([66, 20]) < 100]'), [9, True])


async def list_columns(p):
    await p.go()
    await p.choose('#bulk_from', 'wgs84_dd')
    await p.list('name;lat;lon\nA;59.3;18.0')
    p.check('new columns: the ones the header names, and the name', await p.columns(), ['1', '2', '0'])
    await p.choose('#import_col1', '2')
    p.check('the same column for both: kept, and said', [await p.columns(), await p.outcome()],
            [['2', '2', '0'], ['Latitude and Longitude must be different columns.', '0 of 1 row converted, 1 error.']])
    p.check('... and each row an error', await p.text('#bulk_output'), 'ERROR line 2: Latitude and Longitude must be different columns')
    await p.choose('#import_col2', '1')
    p.check('columns chosen by hand', await p.js('[bulkResults[0].id, bulkResults[0].input1, bulkResults[0].input2]'), ['A', 18, 59.3])
    await p.type_into('#bulk_input', 'name;lat;lon\nA;59.3;18.0\nB;59.4;18.1\n')
    await p.becomes('... are kept as rows are typed', "[bulk_status.textContent, import_col1.value, import_col2.value]", ['2 of 2 rows converted.', '2', '1'])
    await p.choose('#bulk_from', 'sweref_99_tm')
    p.check('... and with another grid', (await p.columns())[:2], ['2', '1'])
    await p.list('name;lat;lon;N;E\nA;59.3;18.0;6580822;674032')
    p.check('another list has its own: the pair the grid reads', await p.columns(), ['3', '4', '0'])
    await p.choose('#bulk_from', 'wgs84_dd')
    p.check('... another grid, the other pair', [await p.columns(), await p.js('bulkResults[0].input1')], [['1', '2', '0'], 59.3])

    async def example():
        await p.press('#bulk_example')
        return [await p.value('#bulk_input'), await p.columns(), await p.outcome()]
    p.check('Example, in degrees', await example(),
            ['Place\tLatitude\tLongitude\nStockholm\t59.329323\t18.068581\nGöteborg\t57.708870\t11.974560\nKiruna\t67.855800\t20.225280', ['1', '2', '0'],
             ['3 rows, split by tabs, under a header.', '3 of 3 rows converted.']])
    await p.choose('#bulk_from', 'rt90_2.5_gon_v')
    p.check('... and in the grid the list is read in, which it leaves as it was', [(await example())[0].split('\n')[:2], await p.value('#bulk_from')],
            [['Place\tX\tY', 'Stockholm\t6580911\t1628831'], 'rt90_2.5_gon_v'])


async def list_kept(p):
    """The list there was before the one there is."""
    await p.go()
    await p.press('#add_to_list')
    p.check('Add to list, the first thing on the page', [await p.value('#bulk_input'), await p.text('#import_status')],
            ['6580911.174\t1628831.358', '1 row, split by tabs.'])
    await p.go()
    await p.choose('#bulk_from', 'wgs84_dd')
    await p.list('mina;59.3;18.0')
    await p.choose('#bulk_from', 'sweref_99_tm')
    await p.choose('#bulk_from', 'wgs84_dd')
    await p.press('#bulk_example')
    p.check('a list that another takes the place of can be had back', await p.js('getComputedStyle(bulk_put_back).display !== "none"'))
    await p.choose('#bulk_from', 'rt90_2.5_gon_v')
    await p.press('#bulk_put_back')
    p.check('... with the grid it was read in', [await p.value('#bulk_input'), await p.value('#bulk_from'), await p.text('#bulk_status')], ['mina;59.3;18.0', 'wgs84_dd', '1 of 1 row converted.'])
    await p.press('#bulk_put_back')
    p.check('... and the other one in its turn', (await p.value('#bulk_input'))[:5], 'Place')
    await p.press('#bulk_clear')
    p.check('Clear empties the list', [await p.value('#bulk_input'), await p.js('[import_panel.hidden, results_panel.hidden, bulk_pins]')], ['', [True, True, None]])
    await p.press('#bulk_put_back')
    p.check('... which can be had back too', (await p.value('#bulk_input'))[:5], 'Place')
    p.check('... and then there is none before it', await p.js('getComputedStyle(bulk_put_back).display'), 'none')

    await p.press('#bulk_clear')
    await p.choose('#bulk_from', 'rt90_2.5_gon_v')

    async def added():
        said = await p.said(p.press('#add_to_list'))
        return [await p.value('#bulk_input'), said, await p.text('#bulk_status')]

    await p.run('map.setView([59.4, 18.2], 10, { animate: false });')
    view = '[map.getCenter().distanceTo([59.4, 18.2]) < 1, map.getZoom()]'
    p.check('Add to list, into an empty one', await added(), ['6580911.174\t1628831.358', ['Added to the list, on line 1.'], '1 of 1 row converted.'])
    await p.becomes('... pinned on the map, which stays where it is', still(f'[bulk_pins.getLayers().length, {view}]'), [1, [True, 10]])
    await p.list('name;x;y\nA;6580000;1628000')
    p.check('... into one of three columns, as its rows are', (await added())[0], 'name;x;y\nA;6580000;1628000\n;6580911.174;1628831.358')
    await p.list('6580000\n')
    p.check('... into one of one column, as two', (await added())[0], '6580000\n6580911.174\t1628831.358')
    await p.press('#bulk_clear')
    await p.choose('#bulk_from', 'wgs84_dd')
    p.check('... in degrees', (await added())[0], '59.329323\t18.068581')
    await p.list('namn lat lon\nA 59.3 18.0')
    p.check('... into one split by spaces, an empty name as ""', await added(),
            ['namn lat lon\nA 59.3 18.0\n"" 59.329323 18.068581', ['Added to the list, on line 3.'], '2 of 2 rows converted.'])
    for text, line in (('59,3000, 18,0000\n55,6050, 13,0038', '59.329323, 18.068581'), ('A,59,3000,18,0000\nB,55,6050,13,0038', ',59.329323,18.068581'), ('59 18 0 18 0 0\n55 36 18 13 0 14', '59.329323 18.068581')):
        await p.list(text)
        got = await added()
        p.check(f'... into one whose numbers have the delimiter in them, {text.split(chr(10))[0]}', [got[0], got[2], await p.js('bulkResults.map(r => [r.lat.toFixed(1), r.lon.toFixed(1)])')],
                [text + '\n' + line, '3 of 3 rows converted.', [['59.3', '18.0'], ['55.6', '13.0'], ['59.3', '18.1']]])
    await p.type_into('#lat_dd', 'abc')
    p.check('... with no position: said', (await added())[1], ['error: Set a position first.'])
    await p.js('set_lat_long(-33.9, 151.2)')
    await p.choose('#bulk_from', 'sweref_99_tm')
    p.check('... or one its grid does not reach', (await added())[1], ['error: The position is too far from Sweden for SWEREF 99 TM.'])


# ── Files ────────────────────────────────────────────────────────────────

GPX = '''<?xml version="1.0"?><gpx version="1.1" xmlns="http://www.topografix.com/GPX/1/1">
<wpt lat="59.33" lon="18.07"><ele>12</ele><name>Slottet</name></wpt><wpt lat="57.71" lon="11.97"/>
<trk><name>T</name><trkseg><trkpt lat="1" lon="2"/></trkseg></trk></gpx>'''
KML = '''<kml xmlns="http://www.opengis.net/kml/2.2"><Document><name>Kartan</name>
<Placemark><name> Slottet </name><Point><coordinates> 18.07,59.33,0 </coordinates></Point></Placemark>
<Placemark><name>Linje</name><LineString><coordinates>1,2 3,4</coordinates></LineString></Placemark>
<Placemark><Point><coordinates>11.97,57.71</coordinates></Point></Placemark></Document></kml>'''


async def files(p):
    await p.go()
    with tempfile.TemporaryDirectory() as folder:
        def put(name, content):
            path = os.path.join(folder, name)
            with open(path, 'wb') as f:
                f.write(content if isinstance(content, bytes) else content.encode())
            return path

        async def load(path):
            """A file chosen for Open a file; what is said of it, and the list."""
            await p.quiet()
            await p.run("window.__set = 0; window.__setInput = window.__setInput || bulkSetInput;"
                        " bulkSetInput = function (...a) { window.__setInput(...a); window.__set++; };")
            node = await p.call('Runtime.evaluate', {'expression': "document.getElementById('bulk_file')"})
            await p.call('DOM.setFileInputFiles', {'objectId': node['result']['objectId'], 'files': [path]})
            await p.need('window.__set > 0 && bulkTimer === 0 || window.__said.length > 0')
            return [await p.js('window.__said'), await p.value('#bulk_input'), await p.value('#bulk_from'), await p.text('#import_status')]

        p.check('Open a file... opens the browser\'s window for one', await p.chooser(p.press('#bulk_open')), 1)
        points = put('points.csv', 'name;lat;lon\nA;59.3;18.0\nB;57.7;11.97\n')
        p.check('a text file: its text, read, and called by its name', await load(points),
                [[], 'name;lat;lon\nA;59.3;18.0\nB;57.7;11.97\n', 'rt90_2.5_gon_v', 'points.csv: 2 rows, split by semicolons, under a header.'])
        p.check('... its numbers seen to be degrees', await p.js('bulk_hint.hidden'), False)
        p.check('the same file again', (await load(points))[1][:4], 'name')
        p.check('Excel\'s CSV in Windows-1252', (await load(put('a.csv', 'Ängelholm;6580911;1628831'.encode('cp1252'))))[1], 'Ängelholm;6580911;1628831')
        p.check('GPX: its waypoints, by name or number, in degrees', (await load(put('a.gpx', GPX)))[1:],
                ['name\tlatitude\tlongitude\nSlottet\t59.33\t18.07\n2\t57.71\t11.97\n', 'wgs84_dd', 'a.gpx: 2 rows, split by tabs, under a header.'])
        p.check('... or its track, if it has no more', (await load(put('b.gpx', '<gpx><trk><trkseg><trkpt lat="1" lon="2"/><trkpt lat="3" lon="4"/></trkseg></trk></gpx>')))[1],
                'name\tlatitude\tlongitude\n1\t1\t2\n2\t3\t4\n')
        p.check('KML: its points, by name or number', (await load(put('a.kml', KML)))[1], 'name\tlatitude\tlongitude\nSlottet\t59.33\t18.07\n3\t57.71\t11.97\n')
        p.check('... a point that has none, and spaces about the commas', (await load(put('c.kml', '<kml><Placemark><name>A</name><Point><coordinates/></Point></Placemark>'
                '<Placemark><name>B</name><Point><coordinates> 18.07 , 59.33 , 0 </coordinates></Point></Placemark></kml>')))[1], 'name\tlatitude\tlongitude\nB\t59.33\t18.07\n')
        p.check('... or its lines\' corners', (await load(put('b.kml', KML.replace('<Point>', '<x>').replace('</Point>', '</x>').replace('18.07,59.33,0', ''))))[1],
                'name\tlatitude\tlongitude\nLinje 1\t2\t1\nLinje 2\t4\t3\n3 1\t57.71\t11.97\n')
        geojson = json.dumps({'type': 'FeatureCollection', 'crs': {'type': 'name', 'properties': {'name': 'urn:ogc:def:crs:EPSG::3011'}}, 'features': [
            {'type': 'Feature', 'properties': {'namn': 'Slottet'}, 'geometry': {'type': 'Point', 'coordinates': [153904, 6579357]}}]})
        p.check('GeoJSON, in the grid it names', (await load(put('a.geojson', geojson)))[1:3], ['N\tE\tnamn\n6579357\t153904\tSlottet\n', 'sweref_99_1800'])
        p.check('... converted from it', await p.js('Math.abs(bulkResults[0].lat - 59.329323) < 1e-5'))

        kept = await p.value('#bulk_input')
        for name, content, words in (
                ('big.csv', b'1;2\n' * (5 * 1024 * 1024 // 4) + b'9', 'big.csv is 5.0 MB, over the 5.0 MB this page can process in the browser.'),
                ('a.pdf', b'%PDF-1.7\0\1\2', 'This page cannot read it. It opens text such as CSV, Excel, GPX, KML and GeoJSON.'),
                ('broken.gpx', '<gpx><wpt', 'Its XML is broken.'), ('empty.gpx', '<gpx/>', 'There are no points in it.'), ('a.xml', '<a/>', 'It is XML, but neither GPX nor KML. It opens text such as CSV, Excel, GPX, KML and GeoJSON.'),
                ('a.kmz', b'PK\3\4', 'A KMZ file is a packed KML file. Unpack it, and open the KML in it.')):
            said, text, *_ = await load(put(name, content))
            p.check(f'{name}: refused, and why', [len(said), said[0].startswith(f'error: {name} could not be opened. {words}') if said else said, text == kept], [1, True, True])

        p.check('a text that starts as a workbook does', (await load(put('pk.csv', 'PKT;N;E\nPK1;6580911;1628831')))[1], 'PKT;N;E\nPK1;6580911;1628831')
        p.check('a cell of two lines is one field', [(await load(put('cell.csv', 'N;E;not\n6580911;1628831;"vid\nbron"\n6404685;1271719;x')))[3], await p.js("results_table.tBodies[0].rows.length")],
                ['cell.csv: 2 rows, split by semicolons, under a header.', 2])

        # Excel: written by the page's own SheetJS, fetched for it, and opened again.
        p.check('nothing of SheetJS before it is needed', await p.js('typeof XLSX'), 'undefined')
        source = await p.js('SHEETJS_SOURCE')
        await p.js("SHEETJS_SOURCE = 'data:text/javascript,', 1")
        said, *_ = await load(put('b.xlsx', b'PK\3\4' + bytes(40)))
        p.check('SheetJS comes empty: said, with what to do', [len(said), said[0].startswith('error: b.xlsx could not be opened. '), 'undefined' in said[0]] if said else said, [1, True, False])
        await p.js(f'SHEETJS_SOURCE = {json.dumps(source)}, 1')
        workbook = await p.run(
            "return load_sheetjs().then(X => { const b = X.utils.book_new(); X.utils.book_append_sheet(b, X.utils.aoa_to_sheet([['Om filen']]), 'Om');"
            " X.utils.book_append_sheet(b, X.utils.aoa_to_sheet("
            "[['Punkter i juni'], ['Namn', 'N', 'E'], ['Å', 6580745.5, 674570.7]]), 'Blad2'); return X.write(b, { type: 'base64', bookType: 'xlsx' }); })")
        import base64
        p.check('a workbook: its first sheet with points, and which that is', await load(put('a.xlsx', base64.b64decode(workbook))),
                [[], '# Punkter i juni\nNamn\tN\tE\nÅ\t6580745.5\t674570.7\n', 'sweref_99_1800',
                 'a.xlsx: 1 row, split by tabs, under a header. Its sheet “Blad2” is in the list.'])
        await p.type_into('#bulk_input', '59.3 18.1')
        await p.becomes('a list typed over a file\'s is no longer called by the file\'s name', "import_status.textContent", '1 row, split by spaces.')
        p.check('of two files opened, the one opened last is the list, whichever is read first', await p.js(
            "(async () => { const slow = new File([], 'slow.csv'), quick = new File(['57.7 11.9'], 'quick.csv');"
            " let go; slow.arrayBuffer = () => new Promise(done => { go = () => done(new TextEncoder().encode('1 2').buffer); });"
            " const first = bulkReadFile(slow); await bulkReadFile(quick); go(); await first; return [bulk_input.value, import_status.textContent]; })()"),
            ['57.7 11.9', 'quick.csv: 1 row, split by spaces.'])

        # Dropped, anywhere on the page.
        await p.run('window.scrollTo(0, 0);')
        x, y = await p.js("(r => [r.left + 60, r.top + 8])(document.getElementById('sweref99').getBoundingClientRect())")
        data = {'items': [], 'files': [points], 'dragOperationsMask': 1}
        for kind in ('dragEnter', 'dragOver'):
            await p.call('Input.dispatchDragEvent', {'type': kind, 'x': x, 'y': y, 'data': data})
        await p.becomes('a file held over the page: the list shows that it takes it', "list_panel.classList.contains('dropping')")
        await p.call('Input.dispatchDragEvent', {'type': 'drop', 'x': x, 'y': y, 'data': data})
        await p.becomes('... let go: it is the list', "[import_status.textContent, list_panel.classList.contains('dropping')]",
                        ['points.csv: 2 rows, split by semicolons, under a header.', False])
        two = dict(data, files=[put('first.csv', '6580911;1628831'), put('second.csv', '1;2'), points])

        async def drop():
            for kind in ('dragEnter', 'dragOver', 'drop'):
                await p.call('Input.dispatchDragEvent', {'type': kind, 'x': x, 'y': y, 'data': two})
        p.check('several files let go: the first is the list, and the others are said to be left', await p.said(drop()),
                ['The list takes one file at a time. Of these 3, only first.csv is opened.'])
        await p.becomes('... as it is', 'import_status.textContent', 'first.csv: 1 row, split by semicolons.')


async def saved(p):
    """The converted list as files. One is saved for real; what the others
    hold is taken as they are handed to the browser."""
    await p.go()
    await p.choose('#bulk_from', 'wgs84_dd')
    p.check('nothing converted yet: said, and nothing saved', await p.said(p.click('#save_menu [data-kind="csv"]')), ['error: There is nothing converted to save.'])
    p.check('... nor copied', await p.said(p.press('#bulk_copy')), ['error: There is nothing converted to copy.'])
    p.check('... nor to convert', await p.said(p.press('#bulk_convert')), ['error: There are no rows in the list yet.'])
    await p.list('id;lat;lon\nA;59.33;18.07\nB;abc;18\nC;59.12;11.387')
    a, c = await p.js("[0, 2].map(i => converted_texts(bulkResults[i], writingChoices()))")
    with tempfile.TemporaryDirectory() as folder:
        await p.browser.wire.call('Browser.setDownloadBehavior', {'behavior': 'allow', 'downloadPath': folder, 'browserContextId': p.context})
        await p.press('#bulk_save')
        await p.press('#save_menu [data-kind="csv"]')
        path = os.path.join(folder, 'points SWEREF 99 TM.csv')
        for _ in range(200):
            if os.path.exists(path) and os.path.getsize(path):
                break
            await asyncio.sleep(0.05)
        got = open(path, encoding='utf-8').read() if os.path.exists(path) else os.listdir(folder)
        p.check('CSV saved: the list\'s columns, the pair, the status and a note', got, '\ufeff' + '\n'.join([
            'id;lat;lon;N (SWEREF 99 TM);E (SWEREF 99 TM);Status;Note', f'A;59.33;18.07;{a[0]};{a[1]};valid;',
            'B;abc;18;;;error;"Latitude ""abc"" cannot be read"', f'C;59.12;11.387;{c[0]};{c[1]};outside;Outside Sweden', '']))
    p.check('... and the menu shut', await p.js("document.getElementById('save_menu').matches(':popover-open')"), False)

    await p.run('window.__files = []; window.__download = download_file; download_file = (blob, name) => window.__files.push([name, blob]);')

    async def save(kind):
        await p.js('window.__files = [] && []')
        await p.press('#bulk_save')
        await p.press(f'#save_menu [data-kind="{kind}"]')
        await p.need('window.__files.length > 0')
        return await p.js('window.__files[0][1].arrayBuffer().then(b => [window.__files[0][0], new TextDecoder().decode(b)])')

    await p.press('#bulk_save')
    await p.press('#bulk_leave_out')
    await p.key('Escape')
    name, text = await save('csv')
    p.check('Leave out rows with errors', [name, 'abc' in text, len(text.strip().split('\n'))], ['points SWEREF 99 TM.csv', False, 3])
    name, text = await save('gpx')
    p.check('GPX that a browser reads', await p.js(f"(d => [d.documentElement.localName, d.getElementsByTagName('parsererror').length, [...d.querySelectorAll('wpt')].map(w => [w.getAttribute('lat'), w.querySelector('name').textContent])])"
            f"(new DOMParser().parseFromString({json.dumps(text)}, 'application/xml'))"), ['gpx', 0, [['59.33', 'A'], ['59.12', 'C']]])
    p.check('... and the page', await p.js(f"xml_list({json.dumps(text)}).text"), 'name\tlatitude\tlongitude\nA\t59.33\t18.07\nC\t59.12\t11.387\n')
    name, text = await save('kml')
    p.check('KML, the same', [name, await p.js(f"xml_list({json.dumps(text)}).text")], ['points SWEREF 99 TM.kml', 'name\tlatitude\tlongitude\nA\t59.33\t18.07\nC\t59.12\t11.387\n'])
    name, text = await save('geojson')
    p.check('GeoJSON', [name, [f['geometry']['coordinates'] for f in json.loads(text)['features']]], ['points SWEREF 99 TM.geojson', [[18.07, 59.33], [11.387, 59.12]]])
    name, _ = await save('xlsx')
    p.check('Excel, by SheetJS fetched for it', [name, await p.js(
        "window.__files[0][1].arrayBuffer().then(b => XLSX.utils.sheet_to_json(XLSX.read(b).Sheets.Points, { header: 1 }).map(r => r[0]))")], ['points SWEREF 99 TM.xlsx', ['id', 'A', 'C']])
    await p.list('id;lat;lon\nB;abc;18')
    p.check('a list with nothing but errors: said', await p.said(p.click('#save_menu [data-kind="kml"]')), ['error: No row could be converted, so there is nothing to save.'])


# ── Long lists ───────────────────────────────────────────────────────────

def rows_text(n):
    return '\n'.join(f'{55.5 + (i % 1000) * 0.01:.4f}\t{12 + (i % 100) * 0.1:.4f}' for i in range(n))


async def runs(p):
    await p.go()
    await p.choose('#bulk_from', 'wgs84_dd')
    await p.choose('#bulk_to', 'sweref_99_1800')
    await p.run("window.__progress = []; window.__show = showProgress; showProgress = (d, t) => { window.__progress.push([d, t]); window.__show(d, t); };")
    p.check('a list of 2,000 rows is converted as it changes', await p.list(rows_text(2000)), ['2,000 rows, split by tabs.', '2,000 of 2,000 rows converted.'])
    p.check('a longer one waits for Convert', await p.list(rows_text(2500)), ['2,500 rows, split by tabs.', 'Press Convert for a list of over 2,000 rows.'])
    p.check('... what the last one became gone', await p.js('[bulk_output.textContent, results_panel.hidden, bulk_pins]'), ['', True, None])
    status = await p.convert()
    p.check('2,500 rows in the worker: progress after each 1,000', await p.js('window.__progress'), [[1000, 2500], [2000, 2500], [2500, 2500]])
    p.check('... all converted, the map showing the first 2,000', status, '2,500 of 2,500 rows converted; the map shows the first 2,000.')
    p.check('... as 2,000 pins', await p.js('bulk_pins.getLayers().length'), 2000)
    p.check('... each number within its circle', await p.js(
        "bulk_pins.getLayers().map(m => m.getElement()).filter(c => c.firstChild.getBoundingClientRect().width > c.getBoundingClientRect().width).length"), 0)
    p.check('... and 2,000 rows of the table, then a note across it', await p.js(
        "(() => { const b = results_table.tBodies[0], last = b.rows[b.rows.length - 1];"
        " return [b.rows.length, last.cells.length, last.cells[0].colSpan, last.textContent]; })()"),
        [2001, 1, 7, 'The first 2,000 of 2,500 rows. A file has them all.'])
    worker = await p.js('bulkResults')

    before = len(p.errors)
    await p.run("window.__Worker = window.Worker; window.Worker = function () { throw new Error('no worker here'); }; window.__progress = [];")
    await p.convert()
    await p.js('window.Worker = window.__Worker, 1')
    p.check('with no worker: on the page\'s thread, 200 rows at a time', (await p.js('window.__progress'))[:3], [[200, 2500], [400, 2500], [600, 2500]])
    p.check('... the same results as the worker\'s', await p.js('bulkResults') == worker)
    reported = p.errors[before:]
    del p.errors[before:]
    p.check('... and the worker\'s failure reported once', [len(reported), 'no worker here' in ''.join(reported)], [1, True])

    # The worker's last message is held back, so that a conversion is on its
    # way for as long as it takes to stop it, and comes after that.
    await p.run("""
      window.__workers = 0;
      window.Worker = class extends window.__Worker {
        constructor(...given) { super(...given); window.__workers++; }
        terminate() { window.__workers--; super.terminate(); }
        set onmessage(heard) { super.onmessage = e => { if (e.data.type === 'complete') window.__last = () => heard(e); else heard(e); }; }
      };""")

    async def stopped(action, label, left):
        await p.list(rows_text(2500))
        await p.run('window.__last = null;')
        await p.click('#bulk_convert')
        await p.need('!!window.__last')
        p.check('a conversion on its way', await p.js('[bulk_progress_row.hidden, bulk_progress_text.textContent, window.__workers]'), [False, '2,500 of 2,500', 1])
        await action
        await p.run('window.__last();')
        p.check(f'{label} stops it', await p.js('[bulk_progress_row.hidden, bulkWorker, window.__workers, bulk_output.textContent.length]'), [True, None, 0, left])

    # A worker stopped while it starts can send an error after that, which is
    # no failure of the next one.
    await p.run("""
      window.__stopped = window.Worker; window.__late = window.__unheard = 0;
      window.Worker = class extends EventTarget {
        constructor() { super(); window.__last_worker = this; }
        postMessage() {}
        terminate() {
          const heard = this.onerror, e = new ErrorEvent('error', { message: '', cancelable: true });
          window.__late++;
          if (heard) heard.call(this, e);
          if (!e.defaultPrevented) window.__unheard++;   /* which the browser then tells the page's failure banner */
        }
      };""")
    await p.list(rows_text(2500))
    for _ in range(2):
        await p.click('#bulk_convert')
    await p.click('#bulk_cancel')
    p.check('Convert twice and Cancel, each stopping a worker that sends an error as it goes: no failure is told', await p.js(
        "[window.__late, window.__unheard, bulk_progress_row.hidden, bulk_output.textContent, [...document.querySelectorAll('.failure-banner')].filter(e => e.checkVisibility()).length]"), [2, 0, True, '', 0])
    await p.js('window.Worker = window.__stopped, 1')

    p.check('Cancel says so', await p.said(stopped(p.click('#bulk_cancel'), 'Cancel', 0)), ['Conversion cancelled.'])
    await stopped(p.click('#bulk_clear'), 'Clear', 0)
    await stopped(p.choose('#bulk_to', 'sweref_99_tm'), 'Another grid', 0)
    await stopped(p.paste_into('#bulk_input', '59.3\t18.0'), 'Another list', len(await p.js("to_grid('sweref_99_tm', 59.3, 18).map(v => v.toFixed(0)).join('\\t')")))


# ── What the list became ─────────────────────────────────────────────────

async def results(p):
    await p.go()
    await p.press('#bulk_example')
    p.check('Example, in whole metres', await p.value('#bulk_input'), 'Place\tX\tY\nStockholm\t6580911\t1628831\nGöteborg\t6404685\t1271719\nKiruna\t7535816\t1685892')
    table = "[...results_table.tBodies[0].rows].map(r => [...r.cells].slice(0, -1).map(c => c.textContent))"
    p.check('the table: the line, the name, both pairs and what became of the row', await p.js(table), [
        ['2', 'Stockholm', '6580911', '1628831', '6580745', '674570', 'Valid'],
        ['3', 'Göteborg', '6404685', '1271719', '6400323', '319755', 'Valid'],
        ['4', 'Kiruna', '7535816', '1685892', '7536070', '719582', 'Valid']])
    p.check('... under the names of the grids', await p.js("[...results_table.tHead.rows].map(r => [...r.cells].map(c => c.textContent))"),
            [['Line', 'Name', 'RT 90 2.5 gon V', 'SWEREF 99 TM', 'Status', 'Map'], ['X', 'Y', 'N', 'E']])
    p.check('... each the head of its column, or of its two', await p.js("[...results_table.tHead.rows].map(r => [...r.cells].map(c => c.scope))"),
            [['col', 'col', 'colgroup', 'colgroup', 'col', 'col'], ['col'] * 4])
    await p.becomes('the map shows all the pins', still('bulkResults.every(r => map.getBounds().contains([r.lat, r.lon]))'))
    p.check('... numbered by line', await p.js("bulk_pins.getLayers().map(m => m.getElement().textContent)"), ['2', '3', '4'])
    p.check('... in the middle of their circles', await p.run(
        "return bulk_pins.getLayers().every(m => { const c = m.getElement().getBoundingClientRect(), s = m.getElement().firstChild.getBoundingClientRect();"
        " return Math.abs(c.left + c.right - s.left - s.right) < 2 && Math.abs(c.top + c.bottom - s.top - s.bottom) < 3; });"))
    await p.press('#results_table tbody tr:nth-child(2) button')
    p.check('Show: the row marked, and its point the position', [await p.js("[...results_table.querySelectorAll('.selected')].map(r => r.dataset.index)"), await p.js(POSITION)],
            [['1'], await p.js('[bulkResults[1].lat.toFixed(6), bulkResults[1].lon.toFixed(6)]')])
    await p.becomes('... the map on it, and the page on the map', still('map.getZoom() === 14 && map.getCenter().distanceTo([bulkResults[1].lat, bulkResults[1].lon]) < 1'
                    " && (r => r.top >= 0 && r.bottom <= innerHeight)(document.getElementById('coord-map').getBoundingClientRect())"))
    await p.run('map.fitBounds(bulk_pins.getBounds(), { padding: [30, 30], animate: false });')
    x, y = await p.js("(r => [r.left + r.width / 2, r.top + r.height / 2])(bulk_pins.getLayers()[2].getElement().getBoundingClientRect())")
    await p.click_at(x, y)
    await p.becomes('a pin pressed: its row marked, its point the position, the page where it was',
                    "[[...results_table.querySelectorAll('.selected')].map(r => r.dataset.index), latitude === bulkResults[2].lat]", [['2'], True])

    await p.choose('#bulk_separator', 'semicolon')
    await p.choose('#bulk_grid_precision', '2')
    await p.choose('#bulk_decimal', 'comma')
    p.check('how it is written changes at once', (await p.text('#bulk_output')).split('\n')[0], await p.js(
        "[bulkResults[0].output1, bulkResults[0].output2].map(v => v.toFixed(2).replace('.', ',')).join(';')"))
    p.check('... in the table too', await p.js('results_table.tBodies[0].rows[0].cells[4].textContent'), await p.js("bulkResults[0].output1.toFixed(2).replace('.', ',')"))
    await p.choose('#bulk_separator', 'comma')
    p.check('commas between the columns: points in the numbers', [await p.value('#bulk_decimal'), (await p.text('#bulk_output')).split('\n')[0]],
            ['point', await p.js("[bulkResults[0].output1, bulkResults[0].output2].map(v => v.toFixed(2)).join(',')")])
    await p.choose('#bulk_decimal', 'comma')
    p.check('... and a decimal comma: semicolons between them', await p.value('#bulk_separator'), 'semicolon')
    shown = "['bulk_geo_option', 'bulk_grid_option'].map(id => getComputedStyle(document.getElementById(id)).display !== 'none')"
    p.check('the decimals of a grid', await p.js(shown), [False, True])
    await p.choose('#bulk_to', 'wgs84_dms')
    p.check('... and of a degree', [await p.js(shown), (await p.text('#bulk_output')).split('\n')[0]], [[True, False], 'N 59° 19\' 45,56";E 18° 4\' 6,87"'])
    await p.press('#bulk_swap')
    p.check('Swap: both ways to write degrees are read as one', [await p.value('#bulk_from'), await p.value('#bulk_to'), await p.js(shown)], ['wgs84_dd', 'rt90_2.5_gon_v', [False, True]])
    await p.press('#bulk_swap')
    p.check('... and back', [await p.value('#bulk_from'), await p.value('#bulk_to')], ['rt90_2.5_gon_v', 'wgs84_dd'])

    await p.choose('#bulk_from', 'wgs84_dd')
    await p.choose('#bulk_to', 'sweref_99_tm')
    await p.list('id;lat;lon\nA;59.33;18.07\nB;abc;18\nC;59.12;11.387')
    p.check('a list with an error and a row in Norway', await p.text('#bulk_status'), '2 of 3 rows converted, 1 error.')
    p.check('... said in the table, where the error has no button', await p.js("[...results_table.tBodies[0].rows].map(r => [r.dataset.status, r.cells[6].textContent, !!r.querySelector('button')])"),
            [['valid', 'Valid', True], ['error', 'Latitude "abc" cannot be read', False], ['outside', 'Outside Sweden', True]])
    p.check('... and in red on the map', await p.js("bulk_pins.getLayers().map(m => m.getElement().classList.contains('bulk-pin-bad'))"), [False, True])
    p.check('... which has no pin left of the list before', await p.js("document.querySelectorAll('#coord-map .bulk-pin').length"), 2)
    ids = "[...results_table.tBodies[0].rows].map(r => r.cells.length > 1 ? r.cells[1].textContent : r.textContent)"
    for wanted, want in (('error', ['B']), ('outside', ['C']), ('valid', ['A']), ('all', ['A', 'B', 'C'])):
        await p.choose('#result_filter', wanted)
        p.check(f'the filter: {wanted}', await p.js(ids), want)
    await p.type_into('#result_search', '11.387')
    p.check('the search', await p.js(ids), ['C'])
    await p.type_into('#result_search', 'zzz')
    p.check('... for what is nowhere', await p.js(ids), ['No row is like that.'])
    await p.type_into('#result_search', '')

    p.check('Copy', [await p.said(p.press('#bulk_copy')), await p.js('window.__copied === bulk_output.textContent')], [['Copied 3 rows.'], True])
    await p.js('window.__no_clipboard = true')
    p.check('... where the browser does not let it: selected, and said', [await p.said(p.press('#bulk_copy')), await p.js('String(getSelection()) === bulk_output.textContent')],
            [['error: The browser did not let the page copy. The result is selected: press Ctrl+C or Command+C.'], True])
    p.check('a name is text on the map', await p.run(
        "bulkSetInput('<img src=x onerror=boom>;59.3;18'); bulkRefresh(true); const m = bulk_pins.getLayers()[0]; m.openTooltip(); const t = m.getTooltip().getElement(); return [t.querySelectorAll('img').length, t.textContent.startsWith('1 <img')];"), [0, True])
    await p.press('#run_self_tests')
    p.check('the page\'s own tests', await p.js('[test_summary.textContent, test_summary.className]'), ['7 of 7 tests passed.', 'test-summary pass'])


async def settings(p):
    await p.go()
    for control, value in (('bulk_separator', 'semicolon'), ('bulk_decimal', 'comma'), ('bulk_grid_precision', '3'), ('proj_rt90', 'rt90_5.0_gon_o'),
                           ('bulk_from', 'sweref_99_1200'), ('bulk_to', 'rt90_2.5_gon_o')):
        await p.choose('#' + control, value)
    await p.go()
    p.check('the settings remembered over a visit', await p.js(fields('bulk_separator', 'bulk_decimal', 'bulk_grid_precision', 'proj_rt90', 'bulk_from', 'bulk_to')),
            ['semicolon', 'comma', '3', 'rt90_5.0_gon_o', 'sweref_99_1200', 'rt90_2.5_gon_o'])
    p.check('... the remembered zone outlined', await p.js("zone_layers.rt90.getLayers()[0].getPopup().getContent().includes(rt90_zones['rt90_5.0_gon_o'].name)"))
    await p.js(f'localStorage.setItem({json.dumps(PREFERENCES)}, "{{not json")')
    await p.go()
    p.check('stored settings that do not read: the defaults', await p.js(fields('bulk_separator', 'proj_rt90')), ['tab', 'rt90_2.5_gon_v'])
    await p.js(f'localStorage.setItem({json.dumps(PREFERENCES)}, JSON.stringify({{ proj_rt90: "nonsense", bulk_file: "x" }}))')
    await p.go()
    p.check('a stored value that is no option, or a control that is not remembered: ignored', await p.js(fields('proj_rt90', 'bulk_file')), ['rt90_2.5_gon_v', ''])


# ── The (i) panels, and small windows ────────────────────────────────────

async def info(p):
    await p.go()
    for key, title in (('find', 'Go to a position'), ('wgs84', 'Latitude and longitude'), ('rt90', 'RT 90'), ('sweref99', 'SWEREF 99'),
                       ('map', 'The map'), ('list', 'Convert a list'), ('written', 'The converted list')):
        await p.press(f'.kvot-info-slot[data-info-key="{key}"] button')
        await p.becomes(f'(i) {title}', "[KvotInfo.current(), document.getElementById('kvot-info-panel')?.innerText.includes(" + json.dumps(title) + ")"
                        " ?? document.body.innerText.includes(" + json.dumps(title) + ")]", [key, True])
        await p.key('Escape')
        await p.becomes('... shut by Escape', "[KvotInfo.current(), !!document.querySelector('#kvot-info-panel')?.checkVisibility()]", [None, False])
    p.check('no control of the page\'s own has a tooltip', await p.js(
        "[...document.querySelectorAll('.proj-container [title]')].filter(e => !e.closest('.kvot-fullwin, .leaflet-control-attribution')).map(e => e.title)"), [])


PHONES = ((390, 664), (375, 548), (360, 560), (320, 560))


# How many pins there are, and those that the map's buttons, its scale or its
# credits lie over a part of.
CLEAR_PINS = """(pins => [pins.length, pins.filter(pin => {
    const a = pin.getBoundingClientRect();
    return [...document.querySelectorAll('.map-tools button, .leaflet-control')].some(e => {
        const b = e.getBoundingClientRect();
        return a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
    });
}).map(pin => pin.textContent)])([...document.querySelectorAll('.bulk-pin')])"""


async def phones(p):
    for width, height in PHONES:
        await p.window(width, height, phone=True)
        await p.go()
        size = f'{width} by {height}: '
        await p.choose('#bulk_from', 'rt90_2.5_gon_v')
        await p.press('#bulk_example')
        p.check(size + 'nothing is wider than the window', await p.run(
            "const w = document.documentElement.clientWidth; return [document.documentElement.scrollWidth <= w,"
            " [...document.querySelectorAll('.proj-container *')].filter(e => e.checkVisibility() && !e.closest('#coord-map, .preview-scroll, .results-scroll, .list-box, .sr-only') && !e.matches('.sr-only')"
            " && (r => r.width && (r.right > w + 0.5 || r.left < -0.5))(e.getBoundingClientRect())).map(e => e.id || e.className || e.tagName)];"), [True, []])
        p.check(size + 'no field makes a phone zoom in, and none is cut off', await p.run(
            "const all = [...document.querySelectorAll('.proj-container input:not([type=checkbox]):not([type=file]), .proj-container select, .proj-container textarea')].filter(e => e.checkVisibility());"
            " return [all.filter(e => parseFloat(getComputedStyle(e).fontSize) < 16).map(e => e.id),"
            " all.filter(e => e.tagName === 'INPUT' && e.value && e.scrollWidth > e.clientWidth).map(e => e.id)];"), [[], []])
        p.check(size + 'nor is the hint in the box at the top', await p.run(
            "const s = getComputedStyle(find_text), pen = document.createElement('canvas').getContext('2d'); pen.font = s.font;"
            " return pen.measureText(find_text.placeholder).width <= find_text.clientWidth - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight);"))
        side_by_side = width > 350
        p.check(size + "a pair's fields are side by side, where there is room", await p.js(
            "['lat_dms long_dms', 'x_rt90 y_rt90'].map(pair => pair.split(' ').map(id => document.getElementById(id).getBoundingClientRect()))"
            ".map(([a, b]) => a.top === b.top ? b.left > a.right : b.top > a.bottom && b.left === a.left && b.right === a.right ? 'one under the other' : 'neither')"),
            [True] * 2 if side_by_side else ['one under the other'] * 2)
        p.check(size + 'every button can be hit with a finger, and every field', await p.run(
            "return [...document.querySelectorAll('.proj-container :is(button, select, input:not([type=checkbox]):not([type=file]))')].filter(e => e.checkVisibility() && !e.matches('.btn-link, .info-btn') && !e.closest('.about, .kvot-fullwin'))"
            ".filter(e => e.getBoundingClientRect().height < (e.tagName === 'BUTTON' ? 30 : 40)).map(e => e.id || e.textContent);"), [])
        # A list that would fill the map, but for 31 dots at each side.
        await p.need(still())
        corners = await p.run("map.setView([62, 15], 8, { animate: false }); const s = map.getSize();"
                              " return [[31, 31], [s.x - 31, 31], [s.x - 31, s.y - 31], [31, s.y - 31]].map(at => map.containerPointToLatLng(at))"
                              ".map(ll => ll.lat.toFixed(6) + ' ' + ll.lng.toFixed(6));")
        await p.choose('#bulk_from', 'wgs84_dd')
        await p.list('\n'.join(corners))
        await p.becomes(size + 'nothing lies over a pin of the list, in any corner', still(CLEAR_PINS), [4, []])
        await p.press('#bulk_save')
        await p.becomes(size + 'the menu is all in view', "(r => r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight)(document.getElementById('save_menu').getBoundingClientRect())")
        await p.key('Escape')
    await p.window(280, 653, phone=True)
    await p.go()
    await p.press('#bulk_save')
    await p.becomes('a menu that would start left of a window of 280 is moved in', "document.getElementById('bulk_save').getAttribute('aria-expanded') === 'true'"
                    " && Math.round(document.getElementById('save_menu').getBoundingClientRect().left)", 4)
    p.check('... which nothing is wider than', await p.js('document.documentElement.scrollWidth'), 280)
    await p.window(*PHONES[0], phone=True)
    await p.go()
    await p.js(PATIENT)
    p.wikidata = lambda asked: (200, places_like(*[(f'Ort {i} med ett långt namn', 'tätort i en kommun med ett ännu längre namn, Sverige') for i in range(8)]))
    p.nominatim = lambda asked: (200, [an_answer('Gatan med det allra längsta namnet i hela kommunen', str(i), town='Orten med det långa namnet') for i in range(8)])
    for words, what in (('Ort', 'places'), ('Gatan 1', 'addresses')):
        await p.type_into('#find_text', words)
        await p.key('Enter')
        await p.need("document.querySelectorAll('#find_results button').length === 10")
        p.check(f'{what} on a phone: none wider than the window', await p.js(
            "[...document.querySelectorAll('#find_results :is(button, .find-credit)')].every(b => b.getBoundingClientRect().right <= innerWidth && b.scrollWidth <= b.clientWidth)"))


# ── Without the map, or with it late ─────────────────────────────────────

MAP_NOTE = "(n => n && n.textContent)(document.querySelector('#coord-map .map-note'))"
MAP_BUTTONS_OFF = "[...document.querySelectorAll('.map-tools button')].map(b => b.disabled)"


async def without_the_map(p):
    """Leaflet from jsDelivr when unpkg does not serve it; the page whole
    without a map when neither does; and a map that comes late opening on
    what the page shows by then."""
    unpkg, jsdelivr = LEAFLET

    async def go():
        # With the marker and its shadow in, which come from where Leaflet
        # did: asked for late, they would meet what the next scene refuses.
        await p.go()
        await p.need("[...document.querySelectorAll('#coord-map :is(.leaflet-marker-pane, .leaflet-shadow-pane) img')]"
                     ".filter(i => i.complete && i.naturalWidth > 0).length === 2")

    p.refused = (unpkg,)
    await go()
    p.check('unpkg out: the map from jsDelivr, its images too', await p.js(
        f"[[...document.querySelectorAll('head style')].some(s => s.textContent.includes('url({jsdelivr}images/marker-icon.png)')),"
        f" map_marker.getElement().src.startsWith('{jsdelivr}images/marker-icon')]"), [True, True])
    p.check('... nothing said in its box, its buttons on', [await p.js(MAP_NOTE), await p.js(MAP_BUTTONS_OFF)], [None, [False] * 4])
    p.refused, p.changed = (), (unpkg,)
    await go()
    p.check('unpkg serves something else than Leaflet as it was: that is not run, and jsDelivr\'s is', await p.js(
        f"[typeof __changed, map_marker.getElement().src.startsWith('{jsdelivr}images/marker-icon')]"), ['undefined', True])
    for missing in ('leaflet.js', 'leaflet.css'):
        p.refused, p.changed, p.asked = (unpkg + missing,), (), []
        await go()
        p.check(f'unpkg serves all but {missing}: that alone from jsDelivr', [a for a in p.asked if a.startswith(jsdelivr) and '/images/' not in a], [jsdelivr + missing])

    p.refused = LEAFLET
    await p.go(with_map=False)
    await p.becomes('neither serves Leaflet: the map\'s box says so', MAP_NOTE, 'The map could not be loaded. Everything else on the page works without it.')
    p.check('... its buttons are off, and there is no map', [await p.js(MAP_BUTTONS_OFF), await p.js('map')], [[True] * 4, None])
    p.check('... the page has started all the same', await p.js(fields('lat_dd', 'x_rt90')), ['59.329323', '6580911.174'])
    await p.paste_into('#find_text', '57.70887, 11.97456')
    p.check('... goes to a position', await p.value('#n_sweref99'), await p.js("to_grid('sweref_99_tm', 57.70887, 11.97456)[0].toFixed(3)"))
    await p.said(p.press('#copy_link'))
    query = await p.js('Object.fromEntries(new URLSearchParams(location.search))')
    p.check('... copies a link, with the zoom the map would open at', [query.get('lat'), query.get('lon'), query.get('zoom')], ['57.708870', '11.974560', '12'])
    await p.press('#bulk_example')
    p.check('... converts a list', [await p.text('#bulk_status'), await p.js('bulk_pins')], ['3 of 3 rows converted.', None])
    p.check('... and says there is no map to show a row on', await p.said(p.press('#results_table tbody tr:nth-child(2) button')), ['error: There is no map to show line 3 on.'])
    p.check('... whose point is the position', await p.js('latitude === bulkResults[1].lat'))
    await p.press('#sweref99 .zone-row .btn')
    await p.press('#position_back')
    p.check('... Previous and Whole zone do no harm', await p.js(POSITION), ['57.708870', '11.974560'])

    p.refused, p.held = (), LEAFLET
    await p.go(with_map=False)
    await p.becomes('Leaflet held back: after a second the map\'s box says it is coming', f'[{MAP_NOTE}, {MAP_BUTTONS_OFF}]', ['Loading the map…', [True] * 4])
    await p.type_into('#lat_dd', '57.70887')
    await p.type_into('#long_dd', '11.97456')
    await p.choose('#proj_sweref99', 'sweref_99_1200')
    await p.press('#bulk_example')
    p.check('... when it comes, the map is made', [await p.let_through(), await p.until('!!window.map')], [2, True])
    p.check('... on what the page shows by then: the marker, the zones, the pins, and the view on them', await p.js(
        "[map_marker.getLatLng().lat, map_marker.getLatLng().lng, map.hasLayer(map_marker),"
        " zone_layers.sweref99.getLayers()[0].getPopup().getContent().includes(sweref99_zones['sweref_99_1200'].name),"
        " map.hasLayer(zone_layers.rt90), bulk_pins.getLayers().length,"
        " bulkResults.every(r => map.getBounds().contains([r.lat, r.lon]))]"), [57.70887, 11.97456, True, True, True, 3, True])
    p.check('... its box says nothing, its buttons are on', [await p.js(MAP_NOTE), await p.js(MAP_BUTTONS_OFF)], [None, [False] * 4])


# ── All of them ──────────────────────────────────────────────────────────

PARTS = [start, short_window, links, typed, pasted, zones, box, places, addresses, at_home, on_the_map, my_position, late_searches, the_keyboard, menus, list_read, list_columns, list_kept,
         files, saved, runs, results, settings, info, phones, without_the_map]


async def main(names, every):
    unknown = [n for n in names if n not in [part.__name__ for part in PARTS]]
    if unknown:
        sys.exit(f'no part is called {", ".join(unknown)}; there are {", ".join(part.__name__ for part in PARTS)}')
    browser = await Browser().open()
    room = asyncio.Semaphore(int(os.environ.get('PJ_AT_ONCE', '4')))
    totals = [0, 0]

    async def one(part):
        async with room:
            p, began = await browser.page(part.__name__), time.monotonic()
            try:
                await asyncio.wait_for(part(p), 1200)
            except Exception as e:
                p.check(f'{part.__name__} ran to its end', f'{type(e).__name__}: {e}', 'no error')
            p.check('no errors in the page', p.errors, [])
            await p.close()
        totals[0] += p.checks
        totals[1] += len(p.failures)
        lines = p.lines if every else [line for line in p.lines if line.startswith('FAIL')]
        print('\n'.join([f'{part.__name__}: {p.checks - len(p.failures)}/{p.checks} checks, {time.monotonic() - began:.1f} s'] + lines), flush=True)

    await asyncio.gather(*(one(part) for part in PARTS if not names or part.__name__ in names))
    await browser.close()
    print(f'\n{totals[0] - totals[1]}/{totals[0]} checks passed')
    return 1 if totals[1] else 0


if __name__ == '__main__':
    asked = sys.argv[1:]
    sys.exit(asyncio.run(main([a for a in asked if a != '-v'], '-v' in asked)))
