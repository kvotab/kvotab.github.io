#!/usr/bin/env python3
"""proj.html in a real browser.

The page as a visitor uses it. The position typed, pasted, tabbed through,
clicked on the map and opened from a link, the old converter's links too;
the grid panels with their zones, outlines and out-of-zone flags; the map's
buttons, the help text, and the site's footer over the map in a short
window; and the bulk list: read with its delimiter,
header and columns, converted in the worker and without one, cancelled,
loaded from a file or dropped, added to from the page's position, shown as
text, as a table and as pins, downloaded and copied; and the settings the
page remembers. The arithmetic is test-core.js's.

Start a server on the repository root and headless Chrome, by default on
ports 8874 and 9374 (PJ_HTTP_PORT and PJ_CDP_PORT for others). Check the
ports first with lsof -nP -iTCP:<port> -sTCP:LISTEN; other sessions use
ports too.

    python3 resources/tests/serve.py 8874
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" \\
      --headless=new --remote-debugging-port=9374 --no-first-run \\
      --user-data-dir=/tmp/pjtest --disable-gpu --mute-audio about:blank

    python3 resources/tests/proj/test-ui.py

The page loads Leaflet and its map tiles from the network; one part blocks
Leaflet's sources, or holds its requests, to see the page without a map and
with one that comes late. Exit status is 0 when every check passes.
"""
import asyncio
import json
import os
import sys
import tempfile
import urllib.request

import websockets

HTTP = int(os.environ.get('PJ_HTTP_PORT', '8874'))
CDP = int(os.environ.get('PJ_CDP_PORT', '9374'))
ORIGIN = f'http://127.0.0.1:{HTTP}'
URL = f'{ORIGIN}/proj.html'
PREFERENCES = 'kvot-proj-preferences-v2'

failures = []
checks = 0


def check(label, got, want=True):
    global checks
    checks += 1
    ok = got == want
    print(f'{"ok  " if ok else "FAIL"}  {label}' + ('' if ok else f': {got!r} (expected {want!r})'), flush=True)
    if not ok:
        failures.append(label)


class Page:
    def __init__(self, ws, tid):
        self.ws, self.tid, self.n, self.pending, self.errors = ws, tid, 0, {}, []
        self.paused = []  # requests held by Fetch.enable, until continued

    async def call(self, method, params=None, timeout=60):
        self.n += 1
        i = self.n
        fut = asyncio.get_event_loop().create_future()
        self.pending[i] = fut
        await self.ws.send(json.dumps({'id': i, 'method': method, 'params': params or {}}))
        r = await asyncio.wait_for(fut, timeout)
        if 'error' in r:
            raise RuntimeError(f"{method}: {r['error']}")
        return r.get('result', {})

    async def pump(self):
        try:
            async for raw in self.ws:
                r = json.loads(raw)
                m = r.get('method')
                if m == 'Runtime.exceptionThrown':
                    d = r['params']['exceptionDetails']
                    self.errors.append(str(d.get('exception', {}).get('description') or d.get('text', ''))[:300])
                elif m == 'Runtime.consoleAPICalled' and r['params']['type'] == 'error':
                    self.errors.append(' '.join(str(a.get('value', a.get('description', ''))) for a in r['params']['args'])[:300])
                elif m == 'Fetch.requestPaused':
                    self.paused.append(r['params'])
                if 'id' in r and r['id'] in self.pending and not self.pending[r['id']].done():
                    self.pending[r['id']].set_result(r)
        except websockets.exceptions.ConnectionClosed:
            pass

    async def js(self, expr):
        """The value of an expression, or of the promise it gives, through JSON."""
        r = await self.call('Runtime.evaluate', {
            'expression': f'Promise.resolve({expr}).then(v => JSON.stringify(v))',
            'returnByValue': True, 'awaitPromise': True})
        if 'exceptionDetails' in r:
            raise RuntimeError(str(r['exceptionDetails'].get('exception', {}).get('description', r['exceptionDetails']))[:300])
        v = r.get('result', {}).get('value')
        return json.loads(v) if v is not None else None

    async def run(self, statements):
        """Statements, run in a function of their own."""
        return await self.js(f'(() => {{ {statements} }})()')

    async def until(self, expr, timeout=10.0):
        for _ in range(int(timeout / 0.05)):
            try:
                if await self.js(expr):
                    return True
            except RuntimeError:
                pass
            await asyncio.sleep(0.05)
        return False

    async def go(self, query='', with_map=True):
        """The page opened anew, once it has started (proj_init, at load)
        and, unless with_map is False, has made its map."""
        await self.js('window.__left = true')
        await self.call('Page.navigate', {'url': URL + query})
        started = await self.until("!window.__left && document.readyState === 'complete'"
                                   + (" && !!window.map" if with_map else '') +
                                   " && document.getElementById('lat_dd').value !== ''", 30)
        if not started:
            raise RuntimeError('the page did not start: ' + URL + query)
        await self.clear_toasts()

    async def type_into(self, selector, text):
        """Text typed or pasted over what a field holds: an input event."""
        await self.js(f'(() => {{ const e = document.querySelector({json.dumps(selector)}); e.focus(); e.select(); }})()')
        await self.call('Input.insertText', {'text': text})

    async def key(self, key, code, vk, modifiers=0):
        base = {'key': key, 'code': code, 'windowsVirtualKeyCode': vk, 'nativeVirtualKeyCode': vk, 'modifiers': modifiers}
        await self.call('Input.dispatchKeyEvent', dict(base, type='rawKeyDown'))
        await self.call('Input.dispatchKeyEvent', dict(base, type='keyUp'))

    async def tab(self):
        await self.key('Tab', 'Tab', 9)

    async def click_at(self, x, y):
        await self.call('Input.dispatchMouseEvent', {'type': 'mouseMoved', 'x': x, 'y': y})
        await self.call('Input.dispatchMouseEvent', {'type': 'mousePressed', 'x': x, 'y': y, 'button': 'left', 'clickCount': 1})
        await self.call('Input.dispatchMouseEvent', {'type': 'mouseReleased', 'x': x, 'y': y, 'button': 'left', 'clickCount': 1})

    async def click(self, selector):
        await self.js(f'document.querySelector({json.dumps(selector)}).click()')

    async def choose(self, selector, value):
        """A select set as the user sets it: its value, then change."""
        await self.js(f'(() => {{ const e = document.querySelector({json.dumps(selector)});'
                      f' e.value = {json.dumps(value)}; e.dispatchEvent(new Event("change", {{ bubbles: true }})); }})()')

    async def value(self, selector):
        return await self.js(f'document.querySelector({json.dumps(selector)}).value')

    async def text(self, selector):
        return await self.js(f'document.querySelector({json.dumps(selector)}).textContent')

    async def toasts(self):
        return await self.js("[...document.querySelectorAll('#toast_region .toast')]"
                             ".map(t => (t.classList.contains('error') ? 'error: ' : '') + t.textContent)")

    async def clear_toasts(self):
        await self.js("document.getElementById('toast_region').textContent = ''")

    async def bulk_input(self, text, typed=False):
        """The list replaced: as typed (an input event, and the preview after
        its pause) or as a script sets it (the preview built at once)."""
        await self.js(f'(() => {{ const e = document.getElementById("bulk_input"); e.value = {json.dumps(text)};'
                      f' e.dispatchEvent(new Event("input", {{ bubbles: true }})); }})()')
        if typed:
            await asyncio.sleep(0.35)
        else:
            await self.js('buildImportModel()')

    async def convert(self, timeout=30):
        """Convert pressed, and the conversion's end awaited."""
        await self.js("document.getElementById('bulk_status').textContent = ''")
        await self.click('#bulk_convert')
        if not await self.until("document.getElementById('bulk_status').textContent !== ''", timeout):
            raise RuntimeError('the conversion did not end')
        return await self.text('#bulk_status')


async def open_page():
    req = urllib.request.Request(f'http://127.0.0.1:{CDP}/json/new?about:blank', method='PUT')
    info = json.load(urllib.request.urlopen(req, timeout=10))
    ws = await websockets.connect(info['webSocketDebuggerUrl'], max_size=200_000_000)
    p = Page(ws, info['id'])
    asyncio.ensure_future(p.pump())
    await p.call('Page.enable')
    await p.call('Runtime.enable')
    await p.call('Network.enable')
    await p.call('Network.setCacheDisabled', {'cacheDisabled': True})
    await p.call('Emulation.setFocusEmulationEnabled', {'enabled': True})
    try:
        await p.call('Browser.grantPermissions', {'origin': ORIGIN,
                     'permissions': ['clipboardReadWrite', 'clipboardSanitizedWrite']})
        p.clipboard = True
    except RuntimeError:
        p.clipboard = False
    return p


def close_page(p):
    try:
        urllib.request.urlopen(f'http://127.0.0.1:{CDP}/json/close/{p.tid}', timeout=5)
    except Exception:
        pass


# ── The page opened ──────────────────────────────────────────────────────

async def start(p):
    await p.go()
    await p.js(f'localStorage.removeItem({json.dumps(PREFERENCES)})')
    await p.go()
    check('no jQuery on the page', await p.js("typeof jQuery"), 'undefined')
    check('opens at Stockholm: latitude', await p.value('#lat_dd'), '59.329323')
    check('opens at Stockholm: longitude', await p.value('#long_dd'), '18.068581')
    check('... in deg/min', [await p.value('#lat_dm'), await p.value('#long_dm')], ["N 59° 19.7594'", "E 18° 4.1149'"])
    check('... in deg/min/sec', [await p.value('#lat_dms'), await p.value('#long_dms')], ['N 59° 19\' 45.56"', 'E 18° 4\' 6.89"'])
    check('... in RT 90 2.5 gon V', [await p.value('#x_rt90'), await p.value('#y_rt90')], ['6580911.174', '1628831.358'])
    check('... in SWEREF 99 TM', [await p.value('#n_sweref99'), await p.value('#e_sweref99')], ['6580745.518', '674570.668'])
    check('the map is centred on it at zoom 12', await p.js(
        "[Math.abs(map.getCenter().lat - 59.329323) < 1e-9, Math.abs(map.getCenter().lng - 18.068581) < 1e-9, map.getZoom()]"),
        [True, True, 12])
    check('the marker is on it', await p.js("map.hasLayer(map_marker) && map_marker.getLatLng().equals([59.329323, 18.068581])"))
    check('both zones are outlined', await p.js("map.hasLayer(zone_layers.rt90) && map.hasLayer(zone_layers.sweref99)"))
    check('... each by Sweden\'s territory, solid, and its central meridian; no coastline', await p.js(
        "['rt90', 'sweref99'].map(g => zone_layers[g].getLayers()"
        ".map(l => [l.getLatLngs().length, l.options.weight, l.options.dashArray || null])).concat([typeof sweden_border])"),
        await p.js("(() => { const t = sweden_territory.map(r => [r.length + 1, 3, null]).concat([[2, 1.5, '4,6']]);"
                   " return [t, t, 'undefined']; })()"))
    check('no panel is flagged in Stockholm', await p.js("document.querySelectorAll('.out-of-zone').length"), 0)
    attribution = await p.js("(() => { const a = document.querySelector('.leaflet-control-attribution');"
                             " return a && [a.getBoundingClientRect().height > 0, a.innerText]; })()")
    check('the tiles\' attribution shows', bool(attribution and attribution[0] and 'OpenStreetMap' in attribution[1]))
    check('... the credits alone, with no link to Leaflet', attribution and attribution[1].strip(),
          '\u00a9 JawgMaps | \u00a9 OpenStreetMap')
    check('the help text is closed', await p.js(
        "[document.getElementById('info_button').getAttribute('aria-expanded'),"
        " getComputedStyle(document.getElementById('wgs84_info')).display]"), ['false', 'none'])


# ── Links ────────────────────────────────────────────────────────────────

async def links(p):
    async def opened(query):
        await p.go(query)
        return [await p.value('#lat_dd'), await p.value('#long_dd')]

    check('an old ?latlong= link', await opened('?latlong=57.70887,11.97456'), ['57.708870', '11.974560'])
    check('an old ?rt90= link, in the national zone', await opened('?rt90=6580911.174,1628831.358'), ['59.329323', '18.068581'])
    check('an old ?sweref99tm= link', await opened('?sweref99tm=6580745.518,674570.668'), ['59.329323', '18.068581'])
    check('lat and lon win over an old position', await opened('?lat=55.6&lon=13&latlong=57.70887,11.97456'), ['55.600000', '13.000000'])
    check('a latitude out of range is the default\'s', await opened('?lat=999&lon=13'), ['59.329323', '13.000000'])
    for query, zoom in (('?zoom=40', 18), ('?zoom=1', 3), ('?zoom=abc', 12)):
        await p.go(query)
        check(f'{query}: zoom {zoom}', await p.js('map.getZoom()'), zoom)

    await p.go('?lat=65.58&lon=22.15&rt90=rt90_5.0_gon_o&sweref=sweref_99_1800')
    check('a link\'s projections are chosen', [await p.value('#proj_rt90'), await p.value('#proj_sweref99')],
          ['rt90_5.0_gon_o', 'sweref_99_1800'])
    check('... and outlined', await p.js(
        "[zone_layers.rt90.getLayers()[0].getPopup().getContent().includes(rt90_zones['rt90_5.0_gon_o'].name),"
        " zone_layers.sweref99.getLayers()[0].getPopup().getContent().includes(sweref99_zones['sweref_99_1800'].name)]"),
        [True, True])
    check('... the local RT 90 zone drawn as the territory cut to its band, dashed', await p.js(
        "zone_layers.rt90.getLayers().map(l => [l.getLatLngs().length, l.options.dashArray])"),
        await p.js("(() => { const b = get_zone_bounds('rt90_5.0_gon_o');"
                   " return sweden_territory.map(r => clip_ring_to_strip(r, b.west, b.east)).filter(Boolean)"
                   ".map(r => [r.length + 1, '6,4']).concat([[2, '4,6']]); })()"))
    check('... and the grids are in them', await p.value('#n_sweref99'),
          await p.js("String(to_grid('sweref_99_1800', 65.58, 22.15)[0])"))
    await p.go('?rt90=bogus&sweref=bogus')
    check('an unknown projection in a link is ignored', [await p.value('#proj_rt90'), await p.value('#proj_sweref99')],
          ['rt90_2.5_gon_v', 'sweref_99_tm'])

    await p.choose('#proj_sweref99', 'sweref_99_1500')
    await p.go('?sweref=sweref_99_2315')
    check('a link\'s projection wins over the remembered one', await p.value('#proj_sweref99'), 'sweref_99_2315')
    await p.go()
    check('... and is not remembered', await p.value('#proj_sweref99'), 'sweref_99_1500')
    await p.js(f'localStorage.removeItem({json.dumps(PREFERENCES)})')

    await p.go('?latlong=57.70887,11.97456&foo=1')
    await p.click('#copy_share_link')
    await p.until("!!document.querySelector('#toast_region .toast')")
    query = await p.js("Object.fromEntries(new URLSearchParams(location.search))")
    check('Copy link: the page\'s position, projections and zoom, other parameters kept', query,
          {'foo': '1', 'lat': '57.708870', 'lon': '11.974560', 'rt90': 'rt90_2.5_gon_v', 'sweref': 'sweref_99_tm', 'zoom': '12'})
    if p.clipboard:
        check('... on the clipboard', [await p.toasts(), await p.js('navigator.clipboard.readText()') == await p.js('location.href')],
              [['Shareable link copied.'], True])
    else:
        print('      (no clipboard permission here: the toast is not checked)')
    await p.type_into('#lat_dd', 'abc')
    await p.clear_toasts()
    await p.click('#copy_share_link')
    await p.until("!!document.querySelector('#toast_region .toast')")
    check('Copy link with no position: no lat or lon', sorted(await p.js("[...new URLSearchParams(location.search).keys()]")),
          ['foo', 'rt90', 'sweref', 'zoom'])


# ── The position in the fields ───────────────────────────────────────────

async def fields(p):
    await p.go()
    await p.type_into('#lat_dd', '57,5')
    check('typing a latitude: the other formats follow at once', [await p.value('#lat_dm'), await p.value('#lat_dms')],
          ["N 57° 30.0000'", 'N 57° 30\' 0.00"'])
    check('... the field typed in is left as typed', await p.value('#lat_dd'), '57,5')
    check('... the grids follow', await p.value('#n_sweref99'), await p.js("String(to_grid('sweref_99_tm', 57.5, 18.068581)[0])"))
    check('... and the marker', await p.js("map_marker.getLatLng().lat"), 57.5)
    await p.tab()
    check('leaving the field writes it as read', await p.value('#lat_dd'), '57.500000')

    await p.type_into('#lat_dms', 'S 33 52 30')
    check('a southern latitude', [await p.js('latitude'), await p.value('#lat_dd'), await p.value('#lat_dm')],
          [-33.875, '-33.875000', "S 33° 52.5000'"])
    await p.type_into('#long_dm', "v 70 30")
    check('a western longitude, v for väst', [await p.js('longitude'), await p.value('#long_dms')], [-70.5, 'W 70° 30\' 0.00"'])
    await p.tab()
    check('... written as read', await p.value('#long_dm'), "W 70° 30.0000'")

    await p.type_into('#lat_dd', 'abc')
    check('a latitude that is not one: the rest empty', [await p.value('#lat_dm'), await p.value('#x_rt90'), await p.value('#n_sweref99')],
          ['', '', ''])
    check('... and no marker', await p.js('map.hasLayer(map_marker)'), False)

    await p.js('set_lat_long(59.123456789, 18.987654321)')
    await p.js("document.getElementById('lat_dd').focus()")
    for _ in range(6):
        await p.tab()
    check('tabbing through the six fields leaves the position as it was',
          await p.js('[latitude, longitude]'), [59.123456789, 18.987654321])
    check('... and the fields as written', [await p.value('#lat_dd'), await p.value('#long_dms')], ['59.123457', 'E 18° 59\' 15.56"'])

    await p.type_into('#x_rt90', '6580911.174')
    await p.type_into('#y_rt90', '1628831.358')
    check('a grid position typed', [await p.value('#lat_dd'), await p.value('#long_dd'), await p.value('#e_sweref99')],
          ['59.329323', '18.068581', await p.js("String(to_grid('sweref_99_tm', latitude, longitude)[1])")])
    await p.type_into('#x_rt90', '6 580 911,174')
    check('... with spaces between the thousands and a decimal comma', [await p.value('#lat_dd'), await p.value('#long_dd')],
          ['59.329323', '18.068581'])
    for typed in ('abc', '6580911x'):
        await p.type_into('#x_rt90', typed)
        check(f'a grid field holding {typed!r}: no position', [await p.value('#lat_dd'), await p.value('#n_sweref99'),
              await p.js('map.hasLayer(map_marker)')], ['', '', False])
    check('... and the fields typed in kept', [await p.value('#x_rt90'), await p.value('#y_rt90')], ['6580911x', '1628831.358'])

    halden = await p.js("to_grid('sweref_99_tm', 59.12, 11.387)")
    await p.type_into('#n_sweref99', str(halden[0]))
    await p.type_into('#e_sweref99', str(halden[1]))
    check('a position in Norway typed in SWEREF 99 TM: both panels flagged, the one typed in too',
          [await p.js("document.getElementById('sweref99').classList.contains('out-of-zone')"),
           await p.js("document.getElementById('rt90').classList.contains('out-of-zone')")], [True, True])
    await p.click('#sweref99_show_zone')
    check('Show zone cleared: no flag and no outline',
          [await p.js("document.getElementById('sweref99').classList.contains('out-of-zone')"), await p.js('zone_layers.sweref99')],
          [False, None])
    await p.click('#sweref99_show_zone')
    check('... ticked again: both back', await p.js(
        "[document.getElementById('sweref99').classList.contains('out-of-zone'), map.hasLayer(zone_layers.sweref99)]"), [True, True])
    await p.type_into('#n_sweref99', '6580745.518')
    await p.type_into('#e_sweref99', '674570.668')
    check('back in Stockholm: no flags', await p.js("document.querySelectorAll('.out-of-zone').length"), 0)

    await p.choose('#proj_sweref99', 'sweref_99_1800')
    check('another projection: the grid in it', [await p.value('#n_sweref99'), await p.value('#e_sweref99')],
          await p.js("to_grid('sweref_99_1800', latitude, longitude).map(String)"))
    check('... and its outline', await p.js(
        "zone_layers.sweref99.getLayers()[0].getPopup().getContent().includes(sweref99_zones['sweref_99_1800'].name)"))
    check('... drawn twice over: its municipalities dashed, the sea beyond them dotted', await p.js(
        "['6,4', '2,6'].map(dash => zone_layers.sweref99.getLayers().filter(l => l.options.dashArray === dash)"
        ".map(l => l.getLatLngs().length))"),
        await p.js("['municipalities', 'beyond'].map(part => sweref99_zone_areas.sweref_99_1800[part].map(r => r.length + 1))"))

    async def flagged(lat, lon):
        await p.js(f'set_lat_long({lat}, {lon})')
        return await p.js("document.getElementById('sweref99').classList.contains('out-of-zone')")

    await p.choose('#proj_sweref99', 'sweref_99_1330')
    check('Malmö, at the coast, is in 13 30', await flagged(55.605, 13.0038), False)
    check('... and so is Ven, an island', await flagged(55.91, 12.695), False)
    check('... but not Helsingør, across the water in Denmark', await flagged(56.0361, 12.6136), True)
    check('... nor Kalmar, in 16 30', await flagged(56.6634, 16.3567), True)
    await p.choose('#proj_sweref99', 'sweref_99_tm')
    await p.js(f'localStorage.removeItem({json.dumps(PREFERENCES)})')


# ── The map and its buttons ──────────────────────────────────────────────

async def on_the_map(p):
    await p.go()
    x, y, *want = await p.run(
        "const m = document.getElementById('coord-map'); m.scrollIntoView({ block: 'center' });"
        " const r = m.getBoundingClientRect();"
        " const x = Math.round(r.left + r.width / 2 + 90), y = Math.round(r.top + r.height / 2 + 70);"
        " const ll = map.mouseEventToLatLng({ clientX: x, clientY: y }); return [x, y, ll.lat, ll.lng];")
    await p.click_at(x, y)
    await p.until('latitude !== 59.329323')
    got = await p.js('[latitude, longitude]')
    check('a click on the map is the position', [abs(got[0] - want[0]) < 1e-9, abs(got[1] - want[1]) < 1e-9], [True, True])
    check('... in the fields', await p.value('#lat_dd'), f'{want[0]:.6f}')

    async def zoomed(button):
        """The map's zoom once the zoom a button starts has ended: Leaflet
        drops a zoom asked for while another is under way."""
        await p.run("window.__zoomed = new Promise(r => map.once('zoomend', r));")
        await p.click(f'[data-on-click="{button}"]')
        return await p.js("Promise.race([window.__zoomed.then(() => map.getZoom()),"
                          " new Promise(r => setTimeout(() => r('no zoomend'), 5000))])")
    await p.until('!map._animatingZoom && !(map._panAnim && map._panAnim._inProgress)', 5)
    zoom = await p.js('map.getZoom()')
    check('Zoom in', await zoomed('map_zoom_in'), zoom + 1)
    check('Zoom out', await zoomed('map_zoom_out'), zoom)

    async def layer_state():
        return await p.js("[map_layers.active, map.hasLayer(map_layers.street), map.hasLayer(map_layers.satellite),"
                          " document.getElementById('map_layer_btn').innerText.trim()]")
    await p.click('#map_layer_btn')
    check('the layer button: satellite on, and the button offers the map', await layer_state(),
          ['satellite', False, True, 'Map'])
    check('... with its attribution, the sources Esri names', (await p.js(
        "document.querySelector('.leaflet-control-attribution').innerText")).strip(),
        '\u00a9 Esri \u2014 Source: Esri, Vantor, Earthstar Geographics, and the GIS User Community')
    await p.click('#map_layer_btn')
    check('... and back', await layer_state(), ['street', True, False, 'Satellite'])

    async def help_state():
        return await p.js("[document.getElementById('info_button').getAttribute('aria-expanded'),"
                          " document.querySelector('.proj-container').classList.contains('help-open'),"
                          " getComputedStyle(document.getElementById('wgs84_info')).display !== 'none',"
                          " getComputedStyle(document.getElementById('about_info')).display !== 'none']")
    await p.click('#info_button')
    check('the help button opens the help text', await help_state(), ['true', True, True, True])
    await p.click('#info_button')
    check('... and closes it', await help_state(), ['false', False, False, False])


async def in_a_short_window(p):
    """A window too short to show the map above the site's footer: the map
    runs under the footer, which stays on top of it."""
    await p.call('Emulation.setDeviceMetricsOverride', {'width': 1100, 'height': 480, 'deviceScaleFactor': 1, 'mobile': False})
    try:
        await p.go()
        check('a window too short for the map: the footer stays on top of it', await p.run(
            "const f = document.querySelector('body > footer').getBoundingClientRect();"
            " const m = document.getElementById('coord-map').getBoundingClientRect();"
            " if (m.bottom <= f.top) return 'the map ends above the footer';"
            " const e = document.elementFromPoint(Math.round(m.left + m.width / 2), Math.round(f.top + f.height / 2));"
            " return !e ? null : e.closest('body > footer') ? 'footer' : e.closest('#coord-map') ? 'map' : e.tagName;"),
            'footer')
    finally:
        await p.call('Emulation.clearDeviceMetricsOverride')


# ── The bulk list read ───────────────────────────────────────────────────

async def bulk_reading(p):
    await p.go()
    await p.choose('#bulk_from', 'wgs84_dd')
    await p.choose('#bulk_to', 'sweref_99_tm')

    async def read(text):
        await p.bulk_input(text, typed=True)
        return await p.text('#import_status')

    check('one row', await read('59.3\t18.0'), '1 data row detected using tab.')
    check('... its columns named', await p.js("[...document.querySelectorAll('#import_preview th')].map(t => t.textContent)"),
          ['Column 1', 'Column 2'])
    check('a header row and semicolons', await read('a;b;c\n1;2;3\n4;5;6'), '2 data rows detected using semicolon with header.')
    check('... the columns to choose from', await p.js(
        "['import_col1', 'import_id'].map(id => [...document.getElementById(id).options].map(o => o.textContent))"),
        [['a', 'b', 'c'], ['None', 'a', 'b', 'c']])
    check('commas', await read('59.3,18.0\n59.4,18.1'), '2 data rows detected using comma.')
    await p.choose('#import_header', 'no')
    await p.bulk_input('a;b\n1;2')
    check('a first row of names read as data when told so', await p.text('#import_status'), '2 data rows detected using semicolon.')
    await p.choose('#import_header', 'auto')
    check('one column: what is missing', await read('59.3\n59.4'),
          '2 data rows detected using tab. Each row needs two coordinates, separated by a tab, semicolon, comma or spaces.')
    check('spaces', await read('59.3 18.0\n  59.4   18.1'), '2 data rows detected using spaces.')
    check('... with decimal commas', await read('59,3 18,0\n59,4 18,1'), '2 data rows detected using spaces.')
    await p.choose('#import_delimiter', 'space')
    check('Spaces chosen: a tab is a space too', await read('59.3\t18.0'), '1 data row detected using spaces.')
    await p.choose('#import_delimiter', 'auto')
    await p.bulk_input('namn lat lon\n"Upplands Väsby" 59,5 17,9')
    check('... a name with spaces in quotes', [await p.convert(),
          await p.js('[bulkResults[0].id, bulkResults[0].input1, bulkResults[0].input2]')],
          ['1 of 1 rows converted', ['Upplands Väsby', 59.5, 17.9]])

    await p.bulk_input('# a comment\n\n59.3\t18.0\n')
    check('comments and blank lines skipped, the row knows its line', [await p.convert(), await p.js('bulkResults[0].sourceLine')],
          ['1 of 1 rows converted', 3])
    await p.bulk_input('59,3;18,0')
    check('decimal commas', [await p.convert(), await p.js('[bulkResults[0].input1, bulkResults[0].input2]')],
          ['1 of 1 rows converted', [59.3, 18]])
    await p.choose('#bulk_from', 'rt90_2.5_gon_v')
    await p.bulk_input('6 580 911\t1 628 831')
    check('spaces between the thousands', [await p.convert(), await p.js('[bulkResults[0].input1, bulkResults[0].input2]')],
          ['1 of 1 rows converted', [6580911, 1628831]])
    await p.bulk_input('6580911;1628831\n6580911;1 628 83')
    check('... and a space elsewhere in a number: none', [await p.convert(), (await p.text('#bulk_output')).split('\n')[1]],
          ['1 of 2 rows converted, 1 error', 'ERROR line 2: Coordinates must be numeric'])
    await p.choose('#bulk_from', 'wgs84_dd')
    await p.bulk_input('59.3\t\n59.4\t18.1\nabc\t1')
    check('an empty cell is no coordinate (not 0)', await p.convert(), '1 of 3 rows converted, 2 errors')
    out = (await p.text('#bulk_output')).split('\n')
    check('... said on its line', [len(out), out[0], out[2]],
          [3, 'ERROR line 1: Coordinates must be numeric', 'ERROR line 3: Coordinates must be numeric'])
    await p.bulk_input('59.3\t18\n59\t')
    check('one error', await p.convert(), '1 of 2 rows converted, 1 error')

    await p.js("document.getElementById('bulk_status').textContent = ''")
    await p.bulk_input('59.4\t18.1')
    await p.js("document.getElementById('bulk_input').focus()")
    await p.key('Enter', 'Enter', 13, modifiers=2)
    check('Ctrl+Enter in the list converts it', await p.until("document.getElementById('bulk_status').textContent === '1 of 1 rows converted'"))


async def bulk_columns(p):
    await p.go()
    await p.choose('#bulk_from', 'wgs84_dd')
    await p.choose('#bulk_to', 'sweref_99_tm')
    await p.bulk_input('name;lat;lon\nA;59.3;18.0', typed=True)
    check('new columns: the ones the header names, and the name', [await p.value('#import_col1'),
          await p.value('#import_col2'), await p.value('#import_id')], ['1', '2', '0'])
    await p.choose('#import_col1', '1')
    await p.choose('#import_col2', '2')
    await p.choose('#import_id', '0')
    check('columns chosen', [await p.convert(), await p.js('[bulkResults[0].id, bulkResults[0].input1, bulkResults[0].input2]')],
          ['1 of 1 rows converted', ['A', 59.3, 18]])
    await p.bulk_input('name;lat;lon\nA;59.3;18.0\nB;59.4;18.1', typed=True)
    check('a row typed: the choices kept', [await p.value('#import_col1'), await p.value('#import_col2'), await p.value('#import_id')],
          ['1', '2', '0'])
    await p.choose('#import_col2', '1')
    check('the same column for both: kept, and said', [await p.value('#import_col2'), (await p.text('#import_status')).endswith(
          ' Coordinates 1 and 2 must be different columns.')], ['1', True])
    check('... and each row an error', [await p.convert(), (await p.text('#bulk_output')).split('\n')[0]],
          ['0 of 2 rows converted, 2 errors', 'ERROR line 2: Coordinates 1 and 2 must be different columns'])
    await p.choose('#import_col1', '0')
    await p.choose('#import_col2', '0')
    check('... also the first column', [await p.value('#import_col2'), (await p.text('#import_status')).endswith(
          'must be different columns.')], ['0', True])
    await p.choose('#import_col1', '1')
    await p.choose('#import_col2', '2')
    await p.click('#bulk_example')
    await p.until("document.getElementById('bulk_status').textContent !== ''")
    check('Example after a list of three columns: read from its own two',
          [await p.value('#import_col1'), await p.value('#import_col2'), await p.text('#bulk_status')],
          ['0', '1', '2 of 2 rows converted'])
    check('... the example in the source grid\'s units', await p.value('#bulk_input'), '59.329323\t18.068581\n57.708870\t11.974560')
    await p.bulk_input('18.07\t59.33')
    await p.choose('#import_col1', '1')
    await p.choose('#import_col2', '0')
    await p.click('#bulk_example')
    await p.until("document.getElementById('bulk_status').textContent !== ''")
    check('Example after a list of two columns read the other way round: read its own way',
          [await p.value('#import_col1'), await p.value('#import_col2'), await p.js('bulkResults[0].input1')],
          ['0', '1', 59.329323])

    async def picked(text, source):
        await p.choose('#bulk_from', source)
        await p.bulk_input(text)
        return [await p.value('#import_col1'), await p.value('#import_col2'), await p.value('#import_id')]

    check('N and E named, either way round', await picked('Punkt;E;N\nA;674032;6580822', 'sweref_99_tm'), ['2', '1', '0'])
    check('only a name named: the coordinates from the first two columns besides it',
          await picked('namn;a;b\nA;59.3;18.0', 'wgs84_dd'), ['1', '2', '0'])
    check('X and Y, north and east as Swedish grids have them', await picked('id,X,Y\nA,6580911,1628831', 'rt90_2.5_gon_v'),
          ['1', '2', '0'])
    check('... and the other way round, as the numbers say', await picked('id,x,y\nA,1628831,6580911', 'rt90_2.5_gon_v'),
          ['2', '1', '0'])
    check('degrees and a grid both named: the pair the source grid reads',
          await picked('name;lat;lon;N;E\nA;59.3;18.0;6580822;674032', 'wgs84_dd'), ['1', '2', '0'])
    await p.choose('#bulk_from', 'sweref_99_tm')
    check('... another source grid: the other pair', [await p.value('#import_col1'), await p.value('#import_col2')], ['3', '4'])
    check('... converted from it', [await p.convert(), await p.js('[bulkResults[0].input1, bulkResults[0].input2]')],
          ['1 of 1 rows converted', [6580822, 674032]])
    await p.choose('#import_col2', '1')
    await p.choose('#bulk_from', 'wgs84_dd')
    check('... but not columns chosen by hand', [await p.value('#import_col1'), await p.value('#import_col2')], ['3', '1'])


async def add_to_bulk(p):
    await p.go()
    await p.choose('#bulk_from', 'rt90_2.5_gon_v')
    await p.choose('#bulk_to', 'sweref_99_tm')
    add = '[data-on-click="addPositionToBulk"]'

    async def added():
        await p.js("document.getElementById('bulk_status').textContent = ''")
        await p.click(add)
        await p.until("document.getElementById('bulk_status').textContent !== ''")
        return [await p.value('#bulk_input'), await p.text('#bulk_status')]

    await p.click('[data-on-click="bulkClear"]')
    check('Add to Bulk into an empty list', await added(), ['6580911\t1628831', '1 of 1 rows converted'])
    await p.bulk_input('name;x;y\nA;6580000;1628000')
    await p.choose('#import_col1', '1')
    await p.choose('#import_col2', '2')
    check('... into a list of three columns, as its rows are', await added(),
          ['name;x;y\nA;6580000;1628000\n;6580911;1628831', '2 of 2 rows converted'])
    await p.bulk_input('6580000\n')
    check('... into a list of one column, as two', (await added())[0], '6580000\n6580911\t1628831')
    await p.click('[data-on-click="bulkClear"]')
    await p.choose('#bulk_from', 'wgs84_dd')
    check('... in degrees', (await added())[0], '59.329323\t18.068581')
    await p.bulk_input('namn lat lon\nA 59.3 18.0')
    check('... into a list split by spaces, an empty name as ""', await added(),
          ['namn lat lon\nA 59.3 18.0\n"" 59.329323 18.068581', '2 of 2 rows converted'])
    await p.type_into('#lat_dd', 'abc')
    await p.clear_toasts()
    await p.click(add)
    check('... with no position: said', await p.toasts(), ['error: Set a valid position first.'])


async def bulk_files(p, folder):
    await p.go()
    await p.choose('#bulk_from', 'wgs84_dd')
    points = os.path.join(folder, 'points.csv')
    with open(points, 'w', encoding='utf-8') as f:
        f.write('name;lat;lon\nA;59.3;18.0\nB;57.7;11.97\n')
    big = os.path.join(folder, 'big.csv')
    with open(big, 'wb') as f:
        f.write(b'1;2\n' * (5 * 1024 * 1024 // 4) + b'9')

    doc = await p.call('DOM.getDocument')
    node = (await p.call('DOM.querySelector', {'nodeId': doc['root']['nodeId'], 'selector': '#bulk_file'}))['nodeId']

    async def load(path):
        await p.clear_toasts()
        await p.js("document.getElementById('import_status').textContent = ''")
        await p.call('DOM.setFileInputFiles', {'nodeId': node, 'files': [path]})
        await p.until("!!document.querySelector('#toast_region .toast')")

    await p.bulk_input('name;lat;lon\nQ;18;59')
    await p.choose('#import_col1', '2')
    await p.choose('#import_col2', '1')
    await load(points)
    check('a file loaded', [await p.toasts(), await p.value('#bulk_input')],
          [['points.csv loaded.'], 'name;lat;lon\nA;59.3;18.0\nB;57.7;11.97\n'])
    check('... its preview and columns, chosen afresh', [await p.text('#import_status'),
          await p.js("[...document.querySelectorAll('#import_preview th')].map(t => t.textContent)"),
          await p.value('#import_col1'), await p.value('#import_col2')],
          ['2 data rows detected using semicolon with header.', ['name', 'lat', 'lon'], '1', '2'])
    await load(points)
    check('the same file again', await p.toasts(), ['points.csv loaded.'])
    await p.bulk_input('kept\t1')
    await load(big)
    toasts = await p.toasts()
    check('a file over 5 MB: refused, and why', bool(toasts) and toasts[0].startswith(
          'error: big.csv is 5.0 MB, over the 5.0 MB this page can process in the browser.'))
    check('... the list as it was', await p.value('#bulk_input'), 'kept\t1')

    await p.clear_toasts()
    where = await p.js("(() => { const t = document.getElementById('bulk_input'); t.scrollIntoView({ block: 'center' });"
                       " const r = t.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()")
    data = {'items': [], 'files': [points], 'dragOperationsMask': 1}
    for kind in ('dragEnter', 'dragOver', 'drop'):
        await p.call('Input.dispatchDragEvent', {'type': kind, 'x': where[0], 'y': where[1], 'data': data})
    await p.until("!!document.querySelector('#toast_region .toast')")
    check('a file dropped on the list', [await p.toasts(), await p.value('#bulk_input'),
          await p.js("document.getElementById('bulk_drop_zone').classList.contains('bulk-drop-active')")],
          [['points.csv loaded.'], 'name;lat;lon\nA;59.3;18.0\nB;57.7;11.97\n', False])


def rows_text(n):
    return '\n'.join(f'{55.5 + (i % 1000) * 0.01:.4f}\t{12 + (i % 100) * 0.1:.4f}' for i in range(n))


async def bulk_runs(p):
    await p.go()
    await p.choose('#bulk_from', 'wgs84_dd')
    await p.choose('#bulk_to', 'sweref_99_1800')
    spy = ("window.__progress = []; if (!window.__realShowProgress) window.__realShowProgress = showProgress;"
           " window.showProgress = function (d, t) { window.__progress.push([d, t]); return window.__realShowProgress(d, t); }")
    await p.run(spy)
    await p.bulk_input(rows_text(2500))
    status = await p.convert()
    check('2,500 rows in the worker: progress after each 1,000', await p.js('window.__progress'),
          [[1000, 2500], [2000, 2500], [2500, 2500]])
    check('... all converted, the map showing the first 2,000', status, '2500 of 2500 rows converted; the map shows the first 2,000')
    check('... as 2,000 pins', await p.js('bulk_pins.getLayers().length'), 2000)
    check('... and 2,000 rows of the table, then a note across it', await p.js(
        "(() => { const b = document.getElementById('results_table').tBodies[0], last = b.rows[b.rows.length - 1];"
        " return [b.rows.length, last.cells.length, last.cells[0].colSpan, last.textContent]; })()"),
        [2001, 1, 8, 'Showing first 2,000 of 2,500 matching rows.'])
    worker = await p.js('bulkResults')

    errors_before = len(p.errors)
    await p.run("window.__RealWorker = window.Worker; window.Worker = function () { throw new Error('no worker here'); };")
    await p.js('window.__progress = []')
    await p.convert()
    await p.js('window.Worker = window.__RealWorker')
    check('with no worker: on the page\'s thread, 200 rows at a time', (await p.js('window.__progress'))[:3],
          [[200, 2500], [400, 2500], [600, 2500]])
    check('... the same results as the worker\'s', await p.js('bulkResults') == worker)
    reported = p.errors[errors_before:]
    del p.errors[errors_before:]
    check('... and the worker\'s failure reported once', [len(reported), 'no worker here' in ''.join(reported)], [1, True])
    await p.js('window.showProgress = window.__realShowProgress')

    async def cancelled_by(action, label):
        await p.bulk_input(rows_text(200000))
        await p.clear_toasts()
        await p.js("document.getElementById('bulk_status').textContent = ''")
        await p.click('#bulk_convert')
        running = await p.until("/^[1-9]\\d* \\/ 200000$/.test(document.getElementById('bulk_progress_text').textContent)"
                                " && !document.getElementById('bulk_progress_row').hidden", 30)
        await action()
        await asyncio.sleep(2.5)
        check(f'{label} stops a conversion', [running, await p.js(
            "[document.getElementById('bulk_progress_row').hidden, bulkResults.length, document.getElementById('bulk_output').textContent]")],
            [True, [True, 0, '']])

    await cancelled_by(lambda: p.click('#bulk_cancel'), 'Cancel')
    check('... and says so', await p.toasts(), ['Conversion cancelled.'])
    await cancelled_by(lambda: p.click('[data-on-click="bulkClear"]'), 'Clear')
    await cancelled_by(lambda: p.choose('#bulk_to', 'sweref_99_tm'), 'Another target projection')
    await cancelled_by(lambda: p.type_into('#bulk_input', '59.3\t18.0'), 'Typing in the list')


async def bulk_results(p):
    await p.go()
    await p.choose('#bulk_from', 'rt90_2.5_gon_v')
    await p.choose('#bulk_to', 'sweref_99_tm')
    await p.clear_toasts()
    await p.click('#bulk_example')
    await p.until("document.getElementById('bulk_status').textContent !== ''")
    check('Example: two rows converted', [await p.text('#bulk_status'), await p.toasts()],
          ['2 of 2 rows converted', ['Example coordinates loaded.', 'Bulk conversion complete.']])
    check('... as text, tab between', [len((await p.text('#bulk_output')).split('\n')), '\t' in await p.text('#bulk_output'),
          await p.text('#bulk_gutter')], [2, True, '1\n2'])
    check('... in the table', await p.js("document.getElementById('results_table').tBodies[0].rows.length"), 2)
    check('... and as pins', await p.js('bulk_pins.getLayers().length'), 2)
    await p.clear_toasts()
    await p.click('#results_table tbody tr:nth-child(2) button')
    check('Show: the row selected and the map on it', [await p.toasts(), await p.js(
        "document.querySelector('#results_table tbody tr:nth-child(2)').classList.contains('selected')")],
          [['Map centred on row 2.'], True])
    check('... once it has moved', await p.until(
        'map.getCenter().distanceTo([bulkResults[1].lat, bulkResults[1].lon]) < 1', 5))

    await p.choose('#bulk_separator', 'semicolon')
    await p.choose('#bulk_grid_precision', '2')
    await p.convert()
    check('the output\'s separator and decimals', (await p.text('#bulk_output')).split('\n')[0],
          await p.js("bulkResults[0].output1.toFixed(2) + ';' + bulkResults[0].output2.toFixed(2)"))
    await p.choose('#bulk_separator', 'tab')
    await p.choose('#bulk_grid_precision', '0')

    await p.choose('#bulk_from', 'wgs84_dd')
    await p.bulk_input('id;lat;lon\nA;59.33;18.07\nB;abc;18\nC;59.12;11.387')
    await p.choose('#import_col1', '1')
    await p.choose('#import_col2', '2')
    await p.choose('#import_id', '0')
    check('a list with an error and a row in Norway', await p.convert(), '2 of 3 rows converted, 1 error')
    for wanted, ids in (('error', ['B']), ('outside', ['C']), ('valid', ['A']), ('all', ['A', 'B', 'C'])):
        await p.choose('#result_filter', wanted)
        check(f'the filter: {wanted}', await p.js(
            "[...document.getElementById('results_table').tBodies[0].rows].map(r => r.cells[1].textContent)"), ids)
    await p.type_into('#result_search', '11.387')
    check('the search', await p.js(
        "[...document.getElementById('results_table').tBodies[0].rows].map(r => r.cells[1].textContent)"), ['C'])
    await p.js("(() => { const s = document.getElementById('result_search'); s.value = '';"
               " s.dispatchEvent(new Event('input', { bubbles: true })); })()")

    await p.run("window.__downloads = []; window.__realDownloadText = downloadText;"
                " window.downloadText = function (text, name) { window.__downloads.push([name, text]); };")
    await p.click('[data-on-click="bulkDownload"]')
    await p.click('#export_valid')
    downloads = await p.js('window.__downloads')
    await p.js('window.downloadText = window.__realDownloadText')
    a, b = await p.js("[bulkResults[0].output1, bulkResults[0].output2].map(v => v.toFixed(0))")
    c1, c2 = await p.js("[bulkResults[2].output1, bulkResults[2].output2].map(v => v.toFixed(0))")
    check('Download CSV: the list\'s columns, then the results', downloads[0] if downloads else None, [
        'converted_coordinates.csv',
        '\ufeffid\tlat\tlon\tconverted_1\tconverted_2\tconversion_status\tconversion_error\n'
        f'A\t59.33\t18.07\t{a}\t{b}\tvalid\t\nB\tabc\t18\t\t\terror\tCoordinates must be numeric\n'
        f'C\t59.12\t11.387\t{c1}\t{c2}\toutside\t\n'])
    check('Download valid rows: no errors', [downloads[1][0], 'abc' in downloads[1][1]] if len(downloads) > 1 else None,
          ['converted_valid_rows.csv', False])

    await p.clear_toasts()
    await p.click('#bulk_copy')
    await p.until("!!document.querySelector('#toast_region .toast')")
    if p.clipboard:
        check('Copy result', [await p.toasts(), await p.js('navigator.clipboard.readText()') == await p.text('#bulk_output')],
              [['Result copied to the clipboard.'], True])
    else:
        check('Copy result: selected for copying', await p.toasts(), ['Result selected. Press Ctrl+C or Command+C to copy.'])

    await p.click('[data-on-click="bulkClear"]')
    check('Clear: the list, the preview and the results gone', await p.js(
        "[document.getElementById('bulk_input').value, document.getElementById('import_panel').hidden,"
        " document.getElementById('results_panel').hidden, document.getElementById('bulk_output').textContent, bulk_pins]"),
        ['', True, True, '', None])
    for button, said in (('[data-on-click="bulkDownload"]', 'There is no result to download.'),
                         ('#bulk_copy', 'There is no result to copy.')):
        await p.clear_toasts()
        await p.click(button)
        await p.until("!!document.querySelector('#toast_region .toast')")
        check(f'nothing to give: {said}', await p.toasts(), ['error: ' + said])
    await p.clear_toasts()
    await p.click('[data-on-click="bulkConvert"]')
    check('nothing to convert: said', await p.toasts(), ['error: Enter at least one coordinate row.'])

    await p.clear_toasts()
    await p.click('#bulk_swap')
    check('Swap', [await p.value('#bulk_from'), await p.value('#bulk_to'), await p.toasts()],
          ['sweref_99_tm', 'wgs84_dd', ['Source and target projections swapped.']])

    await p.click('#run_self_tests')
    check('the page\'s self-tests', [await p.text('#test_summary'), await p.js("document.getElementById('test_summary').className")],
          ['6 of 6 tests passed.', 'test-summary pass'])


async def settings(p):
    await p.go()
    await p.choose('#bulk_separator', 'comma')
    await p.choose('#proj_rt90', 'rt90_5.0_gon_o')
    await p.choose('#bulk_from', 'sweref_99_1200')
    await p.choose('#bulk_to', 'rt90_2.5_gon_o')
    await p.go()
    check('the settings remembered over a visit', [await p.value('#bulk_separator'), await p.value('#proj_rt90'),
          await p.value('#bulk_from'), await p.value('#bulk_to')], ['comma', 'rt90_5.0_gon_o', 'sweref_99_1200', 'rt90_2.5_gon_o'])
    check('... the remembered zone outlined', await p.js(
        "zone_layers.rt90.getLayers()[0].getPopup().getContent().includes(rt90_zones['rt90_5.0_gon_o'].name)"))
    await p.js(f'localStorage.setItem({json.dumps(PREFERENCES)}, "{{not json")')
    await p.go()
    check('stored settings that do not read: the defaults', [await p.value('#bulk_separator'), await p.value('#proj_rt90')],
          ['tab', 'rt90_2.5_gon_v'])
    await p.js(f'localStorage.setItem({json.dumps(PREFERENCES)}, JSON.stringify({{ proj_rt90: "nonsense", bulk_file: "x" }}))')
    await p.go()
    check('a stored value that is no option, or a control that is not remembered: ignored',
          [await p.value('#proj_rt90'), await p.value('#bulk_file')], ['rt90_2.5_gon_v', ''])
    await p.js(f'localStorage.removeItem({json.dumps(PREFERENCES)})')


# ── Without the map, or with it late ─────────────────────────────────────

MAP_NOTE = "(() => { const n = document.querySelector('#coord-map .map-note'); return n && n.textContent; })()"
MAP_BUTTONS_OFF = ("['map_zoom_in', 'map_zoom_out', 'map_toggle_layer']"
                   ".map(a => document.querySelector('[data-on-click=\"' + a + '\"]').disabled)")
JSDELIVR = 'https://cdn.jsdelivr.net/npm/leaflet@1.9.2/dist/'


async def without_the_map(p):
    """Leaflet from jsDelivr when unpkg does not serve it; the page whole
    without a map when neither does; and a map that comes late opening on
    what the page shows by then."""
    errors_before = len(p.errors)
    try:
        await p.call('Network.setBlockedURLs', {'urls': ['*://unpkg.com/*']})
        await p.go()
        check('unpkg out: the map from jsDelivr, its images too', await p.js(
            "[[...document.querySelectorAll('head style')].some(s => s.textContent.includes("
            f"'url({JSDELIVR}images/marker-icon.png)')),"
            f" map_marker.getElement().src.startsWith('{JSDELIVR}images/marker-icon')]"), [True, True])
        check('... nothing said in its box, its buttons on', [await p.js(MAP_NOTE), await p.js(MAP_BUTTONS_OFF)],
              [None, [False, False, False]])
        check('... and nothing reported', p.errors[errors_before:], [])

        await p.call('Network.setBlockedURLs', {'urls': ['*://unpkg.com/*', '*://cdn.jsdelivr.net/*']})
        await p.go(with_map=False)
        check('Neither serves Leaflet: the map\'s box says so', await p.until(
            f"{MAP_NOTE} === 'The map could not be loaded. Everything else on the page works without it.'", 10))
        check('... its buttons are off, and there is no map', [await p.js(MAP_BUTTONS_OFF), await p.js('map')],
              [[True, True, True], None])
        check('... the page has started all the same', [await p.value('#lat_dd'), await p.value('#x_rt90')],
              ['59.329323', '6580911.174'])
        await p.type_into('#lat_dd', '57.70887')
        await p.type_into('#long_dd', '11.97456')
        check('... converts what is typed', await p.value('#n_sweref99'),
              await p.js("String(to_grid('sweref_99_tm', 57.70887, 11.97456)[0])"))
        await p.click('#copy_share_link')
        await p.until("!!document.querySelector('#toast_region .toast')")
        query = await p.js("Object.fromEntries(new URLSearchParams(location.search))")
        check('... copies a link, with the zoom the map would open at',
              [query.get('lat'), query.get('lon'), query.get('zoom')], ['57.708870', '11.974560', '12'])
        await p.choose('#bulk_from', 'rt90_2.5_gon_v')
        await p.choose('#bulk_to', 'sweref_99_tm')
        await p.click('#bulk_example')
        await p.until("document.getElementById('bulk_status').textContent !== ''")
        check('... converts a bulk list', [await p.text('#bulk_status'), await p.js('bulk_pins')],
              ['2 of 2 rows converted', None])
        await p.clear_toasts()
        await p.click('#results_table tbody tr:nth-child(2) button')
        check('... and says there is no map to show a row on', await p.toasts(),
              ['error: There is no map to show row 2 on.'])
        check('... with nothing reported', p.errors[errors_before:], [])

        await p.call('Network.setBlockedURLs', {'urls': []})
        p.paused.clear()
        await p.call('Fetch.enable', {'patterns': [{'urlPattern': '*/leaflet@1.9.2/dist/leaflet.*', 'requestStage': 'Request'}]})
        await p.go(with_map=False)
        check('Leaflet held back: after a second the map\'s box says it is coming',
              [await p.until(f"{MAP_NOTE} === 'Loading the map…'", 5), await p.js(MAP_BUTTONS_OFF)],
              [True, [True, True, True]])
        await p.type_into('#lat_dd', '57.70887')
        await p.type_into('#long_dd', '11.97456')
        await p.choose('#proj_sweref99', 'sweref_99_1200')
        await p.click('#bulk_example')
        await p.until("document.getElementById('bulk_status').textContent !== ''")
        held = len(p.paused)
        for request in list(p.paused):
            await p.call('Fetch.continueRequest', {'requestId': request['requestId']})
        check('... when it comes, the map is made', [held, await p.until('!!window.map', 10)], [2, True])
        check('... on what the page shows by then: the marker, the zones, the pins, and the view on them', await p.js(
            "[map_marker.getLatLng().lat, map_marker.getLatLng().lng, map.hasLayer(map_marker),"
            " zone_layers.sweref99.getLayers()[0].getPopup().getContent().includes(sweref99_zones['sweref_99_1200'].name),"
            " map.hasLayer(zone_layers.rt90), bulk_pins.getLayers().length,"
            " bulkResults.every(r => map.getBounds().contains([r.lat, r.lon]))]"),
              [57.70887, 11.97456, True, True, True, 2, True])
        check('... its box says nothing, its buttons are on', [await p.js(MAP_NOTE), await p.js(MAP_BUTTONS_OFF)],
              [None, [False, False, False]])
    finally:
        await p.call('Fetch.disable')
        await p.call('Network.setBlockedURLs', {'urls': []})
        await p.js(f'localStorage.removeItem({json.dumps(PREFERENCES)})')
    check('... with nothing reported on the way', p.errors[errors_before:], [])


async def main():
    p = await open_page()
    try:
        with tempfile.TemporaryDirectory() as folder:
            for part in (start, links, fields, on_the_map, in_a_short_window, bulk_reading, bulk_columns, add_to_bulk,
                         lambda p: bulk_files(p, folder), bulk_runs, bulk_results, settings,
                         without_the_map):
                name = getattr(part, '__name__', 'part')
                name = 'bulk_files' if name == '<lambda>' else name
                try:
                    await part(p)
                except Exception as e:
                    check(f'{name} ran to its end', repr(e), 'no error')
        check('no errors in the page', p.errors, [])
    finally:
        close_page(p)
    print(f'\n{checks - len(failures)}/{checks} checks passed')
    sys.exit(1 if failures else 0)


if __name__ == '__main__':
    asyncio.run(main())
