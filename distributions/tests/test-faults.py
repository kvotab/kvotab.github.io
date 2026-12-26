#!/usr/bin/env python3
"""distributions.html in headless Chrome when something around it goes wrong,
and what must then not be lost: the script that draws the charts blocked, a
part of the page missing, or empty, a worker that does not come or breaks, a
tab shut the moment after something was typed, the page open in two windows,
and a set in the browser's storage that cannot be read.

Seven parts, each in a tab and a storage of its own, three at a time:

  plotly   scripts   empty   workers   leaving   windows   aside

All of them, or those named:

    python3 distributions/tests/test-faults.py
    python3 distributions/tests/test-faults.py windows aside

Start the server and the browser as for test-ui.py (README.md); browser.py is
what the browser tests share. Chrome is told which files not to load. Another
browser cannot be: with DS_WITHOUT=server it is the server that is without
them, serve-without.py, and the parts run one at a time. Exit status 0 when
every check passes.
"""
import json
import os
import urllib.parse
import urllib.request

import browser
from browser import HTTP, KEPT, URL, main

OWN = {'v': 1, 'active': 'A', 'dists': [{'slot': 0, 'id': 'A', 'kind': 'family', 'family': 'normal', 'param': 'mu-sigma', 'name': 'Mine', 'values': {'mu-sigma': {'mu': '123', 'sigma': '4'}}}]}
STATUS = "document.getElementById('dsStatus').textContent"
OFFER = "(() => { const o = document.getElementById('dsOffer'); return o.hidden ? null : [...o.querySelectorAll('button')].map((b) => b.textContent); })()"
CDN, SITE = '*cdn.plot.ly*', '*vendors/js/plotly*'
WAITS = "document.querySelector('#dsPlotTop .ds-plot-wait')"
BY_SERVER = os.environ.get('DS_WITHOUT') == 'server'


async def without(p, gone=(), empty=()):
    """From now on the files at these addresses do not come, or come with nothing in them."""
    if BY_SERVER:
        ask = urllib.parse.urlencode([('gone', u) for u in gone] + [('empty', u) for u in empty])
        urllib.request.urlopen(f'http://127.0.0.1:{HTTP}/__without?{ask}').read()
        return

    async def nothing(r):
        await p.call('Fetch.fulfillRequest', {'requestId': r['requestId'], 'responseCode': 200, 'responseHeaders': [{'name': 'Content-Type', 'value': 'text/javascript'}], 'body': ''})
    await p.call('Network.setBlockedURLs', {'urls': list(gone)})
    if empty:
        p.on['Fetch.requestPaused'] = nothing
        await p.call('Fetch.enable', {'patterns': [{'urlPattern': u} for u in empty]})
    else:
        await p.call('Fetch.disable')


async def come(p, state=None, blocked=(), ready="!!document.querySelector('#dsList .ds-item')", source='', empty=()):
    """The page loaded with some addresses blocked, or empty; a state is put in its storage the first time only."""
    put = f"if (!sessionStorage.getItem('put')) {{ sessionStorage.setItem('put', '1'); localStorage.setItem({json.dumps(KEPT)}, {json.dumps(json.dumps(state) if not isinstance(state, str) else state)}); }}" if state is not None else ''
    await p.on_new_document(f"try {{ localStorage.setItem('kvot-theme', 'light'); {put} }} catch (e) {{}} {source}")
    await without(p, blocked, empty)
    await p.call('Page.navigate', {'url': 'about:blank'})
    await p.until("location.href === 'about:blank'")
    await p.call('Page.navigate', {'url': URL})
    p.check('the page comes up', await p.until(f"document.readyState === 'complete' && ({ready})"))
    await p.settled()


async def keeps(p):
    """The names in the storage."""
    return await p.ev(f"JSON.parse(localStorage.getItem('{KEPT}') || '{{\"dists\": []}}').dists.map((d) => d.name)")


async def name(p, text):
    """The selected distribution's name typed, and nothing waited for."""
    await p.ev(f"(() => {{ const i = document.getElementById('dsCalled'); i.value = {json.dumps(text)}; i.dispatchEvent(new Event('input', {{ bubbles: true }})); }})()")


# ---- 1. the script that draws the charts ------------------------------------------------------
async def plotly(p):
    drawn = "!!document.getElementById('dsPlotTop').data"
    await come(p, OWN, [SITE], ready=drawn)
    p.check('the site\'s own copy blocked: the charts are drawn by the other one', await p.names(), 'AMine')
    p.errors.clear()

    await come(p, OWN, [SITE, CDN], ready=f"/did not come/.test(({WAITS} || {{}}).textContent)")
    p.check('both blocked: the page is there all the same, with the reader\'s own', await p.names(), 'AMine')
    p.check('  the places of the charts say why they are empty', 'Everything else on the page works without it' in await p.text('#dsPlotTop'))
    p.check('  nothing kept is lost', await keeps(p), ['Mine'])
    p.check('  the numbers under the charts are there', (await p.table('#dsBelowTable'))[1][1:4], ['123', '4', '123'])
    await p.tab('stats')
    p.check('  the statistics too', (await p.text('#dsStatsTable')).startswith('Statistic') or '123' in await p.text('#dsStatsTable'))
    await p.tab('fit')
    await p.do('fitExample')
    p.check('  a fit is made', await p.until("/ fits in /.test(document.getElementById('dsFitState').textContent)") and (await p.table('#dsFitTable'))[1][2] != '')
    p.check('  and its plot says why it is empty', await p.until("/did not come/.test(document.getElementById('dsFitPlot').textContent)"))
    await p.tab('chart')
    await p.press('[popovertarget="dsChartExport"]')
    await p.press('#dsChartExport [data-on-click="ds:chartSvg"]')
    p.check('  a picture of the chart cannot be had, and that is said', await p.until(f"/^The chart could not be made a picture: the script that draws the charts did not come\\.$/.test({STATUS})"))
    p.errors.clear()
    await without(p, [CDN])
    await p.press('#dsPlotTop [data-on-click="ds:plotAgain"]')
    p.check('Try again draws them when the site\'s own copy can be had', await p.until(drawn) and await p.ev(f"!{WAITS}"))
    await p.tab('fit')
    p.check('  the fit\'s plot as well', await p.until("!!document.getElementById('dsFitPlot').data && !document.querySelector('#dsFitPlot .ds-plot-wait')"))
    p.errors.clear()


# ---- 2. a part of the page missing, or empty ---------------------------------------------------
DEAD = "!document.getElementById('dsDead').hidden && document.getElementById('dsRoot').getClientRects().length === 0"


async def again(p, what):
    """The page loaded again by its button, with everything to be had: what was kept is there."""
    await p.ev("window.__asked = []; const asked = window.fetch; window.fetch = (u, how) => { window.__asked.push([String(u), (how || {}).cache]); sessionStorage.setItem('asked', JSON.stringify(window.__asked)); return asked(u, how); }; document.getElementById('dsDeadAgain').click()")
    p.check(f'loaded again after {what}, it is there', await p.until("(document.querySelector('#dsList .ds-item-name') || {}).textContent === 'AMine' && document.getElementById('dsDead').hidden"))
    await p.settled()
    p.errors.clear()


async def scripts(p):
    for what, address in (('a module', '*distributions/js/chart.js*'), ('the page\'s main module', '*distributions/js/ui.js*'), ('a script of the site', '*kvot-actions.js*'), ('the info panels', '*kvot-info.js*')):
        await come(p, OWN, [address], ready=DEAD)
        p.check(f'{what} missing: the page says so, in the place of its tools', 'could not start' in await p.text('#dsDead'))
        p.check('  and nothing kept is lost', await keeps(p), ['Mine'])
    p.errors.clear()
    await without(p)
    await again(p, 'a missing part')
    # Safari does not ask again, by itself, for a module that did not come
    asked = json.loads(await p.ev("sessionStorage.getItem('asked')"))
    p.check('  each of its parts asked for anew, past what the browser has kept', [{how for _, how in asked}, len(asked) > 60, [n for n in ('js/ui.js', 'js/chart.js', 'kvot-actions.js', 'css/distributions.css') if not any(n in u for u, _ in asked)]], [{'reload'}, True, []])

    for what, address in (('its own looks', '*css/distributions.css*'), ('the site\'s', '*css/kvot.css*')):
        await come(p, OWN, [address], ready="!document.getElementById('dsDead').hidden")
        p.check(f'{what} missing: it is said too', 'could not start' in await p.text('#dsDead'))
    await without(p)
    await again(p, 'that')


async def empty(p):
    # by itself, since Safari's engine asks only once for a module that has come: this one it has never had
    await come(p, OWN, ready=DEAD, empty=['*distributions/js/chart.js*'])
    p.check('a module that comes as an empty file: the page says that it could not start', 'could not start' in await p.text('#dsDead'))
    p.check('  and nothing kept is lost', await keeps(p), ['Mine'])
    await without(p)
    await again(p, 'that')


# ---- 3. the page's workers ---------------------------------------------------------------------
async def workers(p):
    fits = "/ fits in /.test(document.getElementById('dsFitState').textContent)"
    makes = "window.__made = []; const W0 = window.Worker; window.Worker = class extends W0 { constructor(u, o) { super(u, o); window.__made.push(window.__fetched.length); } };"
    await come(p, OWN, source=makes)
    p.check('no module of the page is asked for by its bare name, or twice', await p.ev("(() => { const got = performance.getEntriesByType('resource').map((e) => e.name).filter((n) => /distributions\\/js\\//.test(n)); return [got.length > 40, got.filter((n) => !/\\?v=[0-9a-f]{8}$/.test(n)), got.length - new Set(got).size]; })()"), [True, [], 0])
    p.check('  nor a worker\'s before one is wanted', await p.ev('window.__fetched.length'), 0)
    await p.tab('fit')
    await p.do('fitExample')
    p.check('the first job: the worker\'s files are asked for past what the browser has kept, and then it is made', await p.until(fits) and await p.ev("[window.__made.length, window.__fetched.length === window.__made[0], window.__fetched.length > 15, [...new Set(window.__fetched.map((f) => f[1]))].join()]"), [1, True, True, 'no-cache'])
    await come(p, source=makes)
    await p.tab('fit')
    await p.do('fitExample')
    p.check('the next visit, with the same version, asks for none of them', await p.until(fits) and await p.ev('[window.__made.length, window.__fetched.length]'), [1, 0])
    first = (await p.table('#dsFitTable'))[1]

    # its address made one the server has nothing at: the browser fetches a worker past what blocks the page's own files
    await come(p, source=makes.replace('super(u, o)', "super(String(u).replace('worker.js', 'gone.js'), o)"))
    await p.tab('fit')
    await p.do('fitExample')
    p.check('no worker to be had: the page fits by itself, and gets the same', await p.until(fits) and (await p.table('#dsFitTable'))[1] == first)
    await p.do('fitClear')
    await p.do('fitExample')
    p.check('  asked for once more, and then no more', await p.until(fits) and await p.ev('window.__made.length'), 2)
    await p.do('fitClear')
    await p.do('fitExample')
    p.check('  the page does it all from then on', await p.until(fits) and await p.ev('window.__made.length'), 2)
    p.errors.clear()

    # one that breaks over a job, and works the next time
    await come(p, source=makes + "const post = window.Worker.prototype.postMessage; window.Worker.prototype.postMessage = function (...a) { if (window.__made.length === 1) { this.dispatchEvent(new ErrorEvent('error', { message: 'planted', cancelable: true })); return undefined; } return post.apply(this, a); };")
    await p.tab('fit')
    await p.do('fitExample')
    p.check('a worker that breaks: what it was at is done in the page', await p.until(fits) and (await p.table('#dsFitTable'))[1] == first)
    await p.do('fitClear')
    await p.do('fitExample')
    p.check('  and the next job has a new one', await p.until(fits) and await p.ev("[window.__made.length, window.__sent.filter((t) => t === 'fit').length]"), [2, 1])

    # one that is never heard from, as over a connection gone silent: the page's twelve seconds made short
    await come(p, source="window.__made = []; window.Worker = class { constructor() { window.__made.push(0); } postMessage() {} terminate() {} }; const later = window.setTimeout; window.setTimeout = (f, ms, ...more) => later(f, ms === 12000 ? 60 : ms, ...more);")
    await p.tab('fit')
    await p.do('fitExample')
    p.check('a worker that is never heard from: it is waited for only so long', await p.until(fits) and [(await p.table('#dsFitTable'))[1] == first, await p.ev('window.__made.length')], [True, 1])


# ---- 4. the page left at once -----------------------------------------------------------------
async def leaving(p):
    await come(p, OWN)
    for i, way in enumerate(("location.href = 'about:blank'", "location.reload()"), 1):
        await p.ev(f"(() => {{ const i = document.getElementById('dsCalled'); i.value = 'typed last {i}'; i.dispatchEvent(new Event('input', {{ bubbles: true }})); {way}; }})()")
        await p.until("location.href === 'about:blank'" if i == 1 else f"performance.getEntriesByType('navigation')[0].type === 'reload' && !!document.querySelector('#dsList .ds-item')")
        if i == 1:
            await p.call('Page.navigate', {'url': URL})
            await p.until("!!document.querySelector('#dsList .ds-item')")
        await p.settled()
        p.check(f'typed, and the page {"left" if i == 1 else "loaded again"} at once: it is there', await p.names(), f'Atyped last {i}')
    await p.ev("window.dispatchEvent(new Event('blur'))")
    await name(p, 'and then another window')
    await p.ev("window.dispatchEvent(new Event('blur'))")
    p.check('another window gone to: written before that', await keeps(p), ['and then another window'])
    await p.settled()


# ---- 5. two windows ----------------------------------------------------------------------------
async def windows(p):
    await come(p, OWN)
    await p.tab('stats')
    first = p.sid
    target = (await p.call('Target.createTarget', {'url': 'about:blank', 'browserContextId': p.context}, session=False))['result']['targetId']
    second = (await p.call('Target.attachToTarget', {'targetId': target, 'flatten': True}, session=False))['result']['sessionId']

    async def at(which):
        # in front, where its frames are drawn; the other window is then behind it and looks when it is come back to
        p.sid = which
        await p.call('Page.bringToFront')

    await at(second)
    for m in ('Runtime.enable', 'Page.enable'):
        await p.call(m)
    await p.call('Emulation.setFocusEmulationEnabled', {'enabled': True})
    await come(p)
    p.check('a second window has the same set', await p.names(), 'AMine')
    await name(p, 'Renamed there')
    await p.settled()
    await at(first)
    p.check('what is done in it is shown in the first one', await p.until("document.querySelector('#dsList .ds-item-name').textContent === 'ARenamed there'"))
    await p.settled()
    p.check('  in the tab the first one was at, and it says so', [await p.ev("document.querySelector('.ds-tabs .active').dataset.tab"), await p.text('#dsStatus')], ['stats', 'Changed in another window of this page. Undo'])
    await at(second)
    await p.settled()
    p.check('  the second one is left as it was', [await p.names(), await p.text('#dsStatus')], ['ARenamed there', ''])
    await p.do('add')
    await p.set('#dsEditor [data-path="values.mu-sigma.mu"]', '7')
    await at(first)
    p.check('a distribution added there comes too', await p.until("document.querySelectorAll('#dsList .ds-item').length === 2"))
    p.check('  the one selected here stays selected', await p.ev("document.querySelector('#dsList .ds-item.active .ds-letter').textContent"), 'A')
    await p.settled()
    await p.tab('chart')
    p.check('a tab opened here writes over nothing of it', await p.ev(f"JSON.parse(localStorage.getItem('{KEPT}')).dists.map((d) => (d.values['mu-sigma'] || {{}}).mu)"), ['123', '7'])
    p.check('all of it is one step here', await p.ev("document.getElementById('dsUndo').getAttribute('aria-label')"), 'Undo: the changes of another window')
    await p.do('undo')
    p.check('  taken back', await p.names(), 'AMine')
    await at(second)
    p.check('  which the second one follows', await p.until("document.querySelectorAll('#dsList .ds-item').length === 1 && document.querySelector('#dsList .ds-item-name').textContent === 'AMine'"))
    await p.settled()
    # data too large for the storage: the other window fills in its own
    await p.ev(f"""(async () => {{ const ui = await window.__page(); const d = ui.app.state.dists[0]; d.data = Array.from({{ length: 300000 }}, (_, i) => i * Math.PI); d.dataLabel = 'many'; ui.app.refresh({{ editor: true }}); }})()""")
    await p.settled()
    p.check('data the storage has no room for: said', (await p.text('#dsStatus')).startswith('The largest data sets are too big for this browser’s storage'))
    await at(first)
    p.check('  the rest of the set comes to the other window', await p.until(f"JSON.parse(localStorage.getItem('{KEPT}')).dists[0].left === 300000 && document.querySelector('#dsList .ds-item-name').textContent === 'AMine'"))
    await name(p, 'Small again')
    await p.settled()
    await at(second)
    p.check('  and goes on from there', await p.until("document.querySelector('#dsList .ds-item-name').textContent === 'ASmall again'"))
    await p.settled()
    await p.call('Target.closeTarget', {'targetId': target}, session=False)
    await at(first)
    await p.settled()


# ---- 6. a set that cannot be read --------------------------------------------------------------
async def aside(p):
    text = '{"v":1,"dists":[{"slot":0,"id":"A","name":"Torn'
    await come(p, text)
    p.check('a set that cannot be read: the page starts with its example', await p.names(), 'ALognormal | BGamma')
    p.check('  and offers what was there', await p.ev(OFFER), ['Save it as a file', 'Throw it away'])
    await p.press('#dsOffer [data-on-click="ds:asideSave"]')
    p.check('  saved as it was', await p.saved('distributions-set-aside.json'), text)
    await come(p)
    p.check('  offered again at the next visit', await p.ev(OFFER), ['Save it as a file', 'Throw it away'])
    await p.press('#dsOffer [data-on-click="ds:asideDrop"]')
    p.check('  until it is thrown away', await p.ev(OFFER), None)
    await come(p)
    p.check('    for good', await p.ev(OFFER), None)

    # one the page did not come up with
    heavy = json.dumps({**OWN, 'dists': [{**OWN['dists'][0], 'name': 'Heavy'}]})
    await p.ev(f"localStorage.setItem('{KEPT}', {json.dumps(heavy)}); localStorage.setItem('{KEPT}.starting', String(Date.now() - 60000))")
    await p.call('Page.navigate', {'url': 'about:blank'})
    await p.until("location.href === 'about:blank'")
    await p.on_new_document("try { localStorage.setItem('kvot-theme', 'light'); } catch (e) {}")
    await p.call('Page.navigate', {'url': URL})
    await p.until("!!document.querySelector('#dsList .ds-item')")
    await p.settled()
    p.check('a set the page did not come up with the last time is not tried again', [await p.names(), await p.ev(OFFER)], ['ALognormal | BGamma', ['Save it as a file', 'Open it anyway', 'Throw it away']])
    await p.press('#dsOffer [data-on-click="ds:asideOpen"]')
    p.check('  but opened when it is asked for', [await p.names(), await p.ev(OFFER)], ['AHeavy', None])
    await p.do('undo')
    p.check('  as a step like any other', await p.names(), 'ALognormal | BGamma')

    # one the page breaks on
    await come(p, None, source="Object.defineProperty(window, '__breaks', { value: true });")
    await p.ev(f"localStorage.setItem('{KEPT}', {json.dumps(heavy)})")
    await p.on_new_document("const raf = Array.prototype.sort; window.__once = 0; const from = Float64Array.prototype.sort; const g = JSON.parse; JSON.parse = function (...a) { const r = g.apply(this, a); if (r && r.dists && r.dists[0] && r.dists[0].name === 'Heavy' && !window.__once) { window.__once = 1; const make = document.createElement.bind(document); let n = 0; document.createElement = (t) => { if (t === 'li' && n++ === 0) throw new Error('planted'); return make(t); }; } return r; };")
    await p.call('Page.navigate', {'url': 'about:blank'})
    await p.until("location.href === 'about:blank'")
    await p.call('Page.navigate', {'url': URL})
    await p.until("!!document.querySelector('#dsList .ds-item')")
    await p.settled()
    p.check('a set the page breaks on is put aside, and the page comes up', [await p.names(), await p.ev(OFFER)], ['ALognormal | BGamma', ['Save it as a file', 'Open it anyway', 'Throw it away']])
    p.check('  what broke is in the console', any('planted' in e for e in p.errors))
    p.errors.clear()


if __name__ == '__main__':
    if BY_SERVER:
        browser.AT_ONCE = 1
    main([('plotly', plotly), ('scripts', scripts), ('empty', empty), ('workers', workers), ('leaving', leaving), ('windows', windows), ('aside', aside)])
