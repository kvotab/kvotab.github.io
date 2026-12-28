#!/usr/bin/env python3
"""rtm.html without a network, and as an app, in a real browser: rtm-sw.js, rtm-ui-offline.js, rtm-parts.js and
rtm/rtm.webmanifest. What is kept after a first visit and after a first run; the page, PHREEQC, a batch, the uncertainty
tab, workbooks and .zip files with the network gone; what is said where a part was never fetched, and that it works once
there is a network; a network that takes what is asked and never answers; a new version of the site that is lost half way,
that comes whole, that comes while the page is open, that another tab has, and that no file of it is ever kept as one of
the version before; files that come empty or changed; how little is read of the copy at a later visit; the window
that tells what is kept, by the mouse, by the keyboard and on a phone; the browser's offer to install, and files that the
computer opens the app with; and that nothing is kept where nothing can be, from the disk and over plain http.

The site is a server of the suite's own (rtm_net.py), which can be cut off. Run as rtm_parts.py says:
python3 rtm/tests/test-ui-offline.py [part ...] [--together N]
"""
import asyncio
import base64
import io
import json
import os
import re
import time
import zipfile

from rtm_net import SITE, Net
from rtm_parts import A, check, ex, main, shot

STATUS = A.STATUS
# Whose texts the page has read, by address: what it reads of what it fetches or keeps.
READS = """window.__read = []; { const text = Response.prototype.text; Response.prototype.text = function () { window.__read.push(this.url.slice(location.origin.length)); return text.call(this); }; }
"""
ON = "try { if (localStorage.getItem('kvot-rtm-offline') === null) localStorage.setItem('kvot-rtm-offline', 'on'); } catch (e) {}\n"
KEPT = """(async () => { const out = {}; for (const n of await caches.keys()) out[n] = (await (await caches.open(n)).keys()).map((r) => r.url.slice(location.origin.length)); return out; })()"""
# The version kept is this one, whole: the page's place is taken, and none waits beside it.
KEEPS = """(async () => { if (!await caches.has('rtm-v1')) return false; const c = await caches.open('rtm-v1');
  return !!(await c.match(location.origin + '/rtm.html')) && !(await c.match(location.origin + '/rtm.html?next')); })()"""
SAID = "document.getElementById('rtmOfflineSaid').textContent"
ROWS = "[...document.querySelectorAll('#rtmOfflineParts tr')].map((r) => [...r.children].map((c) => c.textContent))"
NOTICE = "[...document.querySelectorAll('#rtmNotices .rtm-notice')].map((n) => n.textContent.replace(/\\s+/g, ' ').trim())"
SHOWN = "((s) => { const e = document.querySelector(s); return !!e && e.getClientRects().length > 0; })(%s)"
MODEL = '# {}\n<SETTINGS>\nTEND = 10\nCONC_UNIT = mol/L\n\n<SPECIES>\nA 1\nB 0\nCO2 1e-3\n\n<REACTIONS>\nA => B, k = 0.1\n'
WATER = 'SOLUTION 1\n  temp 25\n  pH 7\n  units mmol/kgw\n  Na 1\n  Cl 1 charge\nEND\n'
ROW = 'SOLUTION 1\n  temp 25\n  pH {pH}\n  units mmol/kgw\n  Ca 1\n  C(4) 1\nSELECTED_OUTPUT\n  -reset false\n  -pH\n  -totals Ca\n  -saturation_indices Calcite\nEND\n'
PARTS = ['The page itself, its solver and its charts', 'PHREEQC, with its database phreeqc.dat', "The Batch tab's Simple Functions and reference waters",
         "The Uncertainty tab's distributions and sensitivity indices", 'Excel and .zip files, read and written', 'The pictures of the examples',
         'The problems of Check this page, with their answers']
GONE = 'this needs {}, a part of the page that has not been fetched yet, and there is no connection; try again when there is one.'


async def with_words(page, expr, words):
    """What the expression, a text, gives once these words are in it; the last it gave where they never are."""
    await A.until(page, f'({expr}).includes({json.dumps(words)})')
    return await page.ev(expr)


async def tab(page, name):
    await A.press(page, f'.rtm-tabs button[data-tab="{name}"]')


async def cut(page, net, gone=True):
    """The network gone, or back: for the browser's tab, which says so to the page, and for the site."""
    net.set('off' if gone else 'on')
    await page.call('Network.emulateNetworkConditions', {'offline': gone, 'latency': 0, 'downloadThroughput': -1, 'uploadThroughput': -1}, session=page.sid)


async def give(page, sel, files):
    """Files chosen in a file field, [(name, bytes)]."""
    await page.ev("""(() => { const dt = new DataTransfer();
      for (const [name, b] of %s) dt.items.add(new File([Uint8Array.from(atob(b), (c) => c.charCodeAt(0))], name));
      const box = document.querySelector(%s); box.files = dt.files; box.dispatchEvent(new Event('change', { bubbles: true })); })()"""
                  % (json.dumps([[n, base64.b64encode(w).decode()] for n, w in files]), json.dumps(sel)))


async def visit(page, net, **how):
    """The page from the suite's own site, whole, and what of it is wanted at every visit kept."""
    how = {'whole': True, **how}
    if not await net.goto(page, **how):
        raise TimeoutError('the page did not come up')
    await A.need(page, KEEPS, 'the copy of the page', 120)


async def window(page):
    """The window that tells what is kept, opened as a person opens it, and what it says once it has looked."""
    await tab(page, 'help')
    # On a phone it stands under the list of sections, which is opened first.
    if not await page.ev("document.querySelector('.rtm-help-doors').offsetHeight > 0"):
        await A.press(page, '#rtmHelpTocToggle')
    await A.press(page, '.rtm-help-offline')
    await A.need(page, f"!{SAID}.startsWith('Looking')", 'what the window says')
    return await page.ev(SAID)


async def small(page, title='small'):
    await tab(page, 'model')
    await A.set_text(page, MODEL.format(title))
    await A.compiled(page)


async def part_first(page):
    """A first visit, a first run, and the next visit."""
    async with Net() as net:
        await net.goto(page)
        check('while the page starts nothing is fetched for the copy, and nothing is kept', [net.copies, await page.ev(KEPT)], [[], {}])
        await A.need(page, KEEPS, 'the copy of the page', 120)
        check('a moment later the page is kept, in one place, by a worker that is for the addresses beginning with /rtm alone',
              [list(await page.ev(KEPT)), await page.ev('navigator.serviceWorker.getRegistrations().then((all) => all.map((r) => [new URL(r.scope).pathname, new URL((r.active || r.installing).scriptURL).pathname]))')],
              [['rtm-v1'], [['/rtm', '/rtm-sw.js']]])
        kept = set((await page.ev(KEPT))['rtm-v1'])
        asked = {a for a in net.asked if a != '/rtm-sw.js'}
        check(f'nothing that the page has asked for is left out ({len(asked)} files)', [sorted(asked - kept), len(asked) > 60], [[], True])
        check('  with what it has not asked for yet: the letters of every kind, and the app\'s icons',
              [sum('.woff2' in k for k in kept) >= 30, sum('rtm-icon-' in k for k in kept), any('rtm-worker-entry.js?v=' in k for k in kept)], [True, 5, True])
        check('  and nothing of what is fetched when it is first used', [k for k in kept if re.search(r'phreeqc/|/distributions/|xlsx|jszip|simplefunctions|/examples/', k) and k not in asked], [])
        said = await window(page)
        check('the window under the Help says so: it opens without a network, and what is not here comes later',
              [said, [r[0] for r in await page.ev(ROWS)], [r[1] for r in await page.ev(ROWS)][1:]],
              ['The page opens without a network. What is not here yet comes as it is first used, or after a run, when the page has nothing else to do.', PARTS, ['not here yet'] * (len(PARTS) - 1)])
        await shot(page, 'offline-window')
        await A.key(page, 'Escape')

        await net.goto(page)
        await A.need(page, KEEPS, 'the copy of the page')
        versioned = [a for a in net.asked if '?v=' in a]
        check('the next visit asks the site for the page, and for none of the files that tell their version', ['/rtm.html' in net.asked, versioned], [True, []])
        check('  and is said nothing of', await page.ev(NOTICE), [])

        await asyncio.sleep(0.5)
        check('  and reads none of the page\'s scripts and styles through again: what they name is kept with the copy',
              [sorted(set(await page.ev('window.__read')) - {'/rtm.html', '/rtm.html?next', '/rtm.html?list', ''}), len(await page.ev('window.__read')) > 1], [[], True])

        await A.run(page)
        listed = "RtmParts.walk(RtmParts.ofPage(document.documentElement.outerHTML, location.href).map((url) => ({ url, late: false })), async (url) => { const r = await fetch(url); return RtmParts.names(url) ? r.text() : null; }, location.href)"
        want = 'The page opens and works without a network: all of it is here, '
        await window(page)
        check('after a run the rest is fetched too, by itself', await A.until(page, f'{SAID}.startsWith({json.dumps(want)})', 120))
        sizes = [r[1] for r in await page.ev(ROWS)]
        total = float(re.search(r'here, ([\d.]+) MB', await page.ev(SAID)).group(1))
        mb = sum(float(s.split()[0]) * (1 if s.endswith('MB') else 1e-3) for s in sizes)
        check(f'  the window says of each part how much it is, and of all ({total} MB)', [await page.ev("document.querySelectorAll('#rtmOfflineParts tr').length"), abs(total - mb) < 0.3, total > 10], [len(PARTS), True, True])
        check('  with nothing left to ask for', await page.ev(SHOWN % "'#rtmOfflineRest'"), False)
        await shot(page, 'offline-window-all')
        kept = (await page.ev(KEPT))['rtm-v1']
        every = await page.ev(f"{listed}.then((all) => [...all.keys()].map((u) => u.slice(location.origin.length)))")
        pictures = await page.ev("RtmUI.examplePictures().map((at) => new URL(at, location.href).pathname + new URL(at, location.href).search)")
        check(f'every file that the sources name is kept, each once, and the examples\' pictures ({len(every)} and {len(pictures)})',
              [sorted(set(every) - set(kept)), sorted(set(pictures) - set(kept)), len(kept) - len(set(kept)), sorted(set(kept) - set(every) - set(pictures) - {'/rtm.html', '/rtm.html?list'})], [[], [], 0, []])
        have = {f'/rtm/images/examples/{f}' for f in os.listdir(os.path.join(SITE, 'rtm/images/examples')) if f.endswith('.webp')}
        check('  which are all that there are', sorted(have ^ {p.split('?')[0] for p in pictures}), [])

        await visit(page, net)
        await window(page)
        check('the visit after that finds all of it here without reading any of it through, the modules that tell no version among it',
              [(await with_words(page, SAID, 'all of it is here'))[:len(want)], sorted(set(await page.ev('window.__read')) - {'/rtm.html', '/rtm.html?next', '/rtm.html?list', ''})], [want, []])


async def part_without(page):
    """The network gone, everything of the page here: it is used as with one."""
    async with Net() as net:
        await visit(page, net)
        await window(page)
        net.wait = 0.15
        await page.ev(WATCH)
        await A.press(page, '#rtmOfflineRest')
        await A.until(page, f"{SAID}.includes('is being fetched')")
        await shot(page, 'offline-fetching')
        check('Fetch the rest now fetches it, without a run', await A.until(page, f"{SAID}.includes('all of it is here')", 120))
        net.wait = 0
        # (The line is written every second or so, and a kind of few files may come between two of them.)
        kinds = await page.ev("RtmParts.KINDS.map((k) => k.replace(/^The /, 'the '))")
        told = [t.split('is being fetched: ')[1].rstrip('.') for t in await page.ev('window.__told') if 'is being fetched: ' in t]
        check('  and tells what is on its way, by its kind, the pictures of the examples last', [[t for t in told if t not in kinds], told[-1:], await page.ev('window.__way')],
              [[], ['the pictures of the examples'], True])
        await cut(page, net)
        began = time.time()
        came = await net.goto(page, 'off')
        check(f'without a network the page starts ({time.time() - began:.1f} s), and nothing is asked of the site that is answered', [came, net.asked], [True, []])
        check('  in its own letters', await page.ev("document.fonts.load('600 16px \"IBM Plex Sans\"').then(() => document.fonts.load('16px \"IBM Plex Mono\"')).then(() => ['600 16px \"IBM Plex Sans\"', '16px \"IBM Plex Mono\"'].map((f) => document.fonts.check(f)))"), [True, True])
        check('  a model runs', (await A.run(page))[:5], 'Done ')
        await tab(page, 'time')
        check('  its curves are drawn', await A.until(page, "document.querySelectorAll('[data-pane=\"time\"] .scatterlayer .trace').length > 0"))
        await small(page)
        await A.run(page)
        await tab(page, 'time')
        check('  the pressure of a dissolved gas is worked out, for which phreeqc.dat is read', await A.until(page, "/CO2 0\\.029\\d* atm; by phreeqc\\.dat/.test(document.querySelector('[data-pane=\"time\"]').textContent)"))

        await tab(page, 'phreeqc')
        await A.press(page, '#rtmPqLook')
        check('PHREEQC looks at the run', [await A.until(page, "!document.getElementById('rtmPqShow').hidden"), (await page.ev(STATUS))[:7]], [True, 'PHREEQC'])
        await tab(page, 'batch')
        await A.fill(page, '#rtmPqBatchText', ROW)
        await give(page, '#rtmPqBatchFile', [('waters.csv', b'pH\n6\n7\n8\n')])
        await A.until(page, "document.getElementById('rtmPqBatchTable').textContent.startsWith('waters.csv')")
        await A.press(page, '#rtmPqBatchGo')
        check('  works through a batch', [await A.until(page, "!!RtmUI.pq.batchResult"), await page.ev("RtmUI.pq.batchResult.runs.length")], [True, 3])
        check('  whose spread has its fits, by the statistics of the Simple Functions', [await A.until(page, "document.querySelectorAll('#rtmPqBatchStats tr, .rtm-pq-batch-stats tr').length > 3"), await page.ev("document.getElementById('rtmPqBatchStatsGone').hidden")], [True, True])
        await page.ev("window.__saved = [], [...document.querySelectorAll('#rtmPqBatchShow [data-on-click=\"rtm:pqBatchSave\"]')].find((b) => b.dataset.as === 'xlsx').click()")
        await A.until(page, 'window.__saved.length === 1')
        data = base64.b64decode(await ex(page, "const a = new Uint8Array(await window.__saved[0].blob.arrayBuffer()); let s = ''; for (const c of a) s += String.fromCharCode(c); return btoa(s);"))
        check('  a workbook is written', [data[:2], 'xl/workbook.xml' in zipfile.ZipFile(io.BytesIO(data)).namelist()], [b'PK', True])
        await give(page, '#rtmPqBatchFile', [('back.xlsx', data)])
        check('  and one is read', [await A.until(page, "document.getElementById('rtmPqBatchTable').textContent.startsWith('back.xlsx')"), (await page.ev(STATUS))[:9]], [True, 'back.xlsx'])
        await tab(page, 'uncertainty')
        await A.fill(page, '#rtmUnN', '24')
        await A.press(page, '#rtmUnGo')
        check('the uncertainty tab draws and runs', await A.until(page, "!!RtmUI.state.unResult && !RtmUI.state.running && !document.getElementById('rtmUnShowBar').hidden"))
        await page.ev("(() => { const s = document.getElementById('rtmUnShow'); s.value = 'indices'; s.dispatchEvent(new Event('change', { bubbles: true })); })()")
        check('  and works out its sensitivity indices', (await with_words(page, STATUS, 'Sensitivity indices worked out'))[:30], 'Sensitivity indices worked out')

        buf = io.BytesIO()
        with zipfile.ZipFile(buf, 'w') as z:
            z.writestr('one.rtm', MODEL.format('out of a zip'))
        await tab(page, 'model')
        await give(page, '#rtmFile', [('one.zip', buf.getvalue())])
        check('a .zip is opened', await A.until(page, f"{A.TEXT}.includes('out of a zip')"))
        await A.press(page, '#rtmGalleryGo')
        check('the examples have their pictures', await A.until(page, "(() => { const all = [...document.querySelectorAll('#rtmGallery .rtm-card-pic img')].slice(0, 4); return all.length === 4 && all.every((i) => i.complete && i.naturalWidth > 100); })()"))
        check('all of it without a word of a network, and nothing tried that is not here', [net.asked, page.console], [[], []])


async def part_parts(page):
    """What has never been fetched, with the network gone: said in words at each place, and there when it is back."""
    async with Net() as net:
        await visit(page, net)
        await cut(page, net)
        await small(page)

        async def told(what, sel_or_js, want):
            got = await A.settle(page, sel_or_js, want)
            check(what, got, want)

        await A.press(page, '#rtmPqToggle')
        await A.fill(page, '#rtmPqWater', WATER)
        await A.press(page, '#rtmPqWrite')
        await told('a model from PHREEQC: what is missing, and when to try again', "document.getElementById('rtmPqReport').textContent.trim()", 'PHREEQC could not make a model of that water: ' + GONE.format('PHREEQC'))
        await shot(page, 'offline-gone')
        await A.run(page)
        await tab(page, 'time')
        check('what is a gas by its name: that its pressure is not worked out, and why', await A.until(
            page, 'document.querySelector(\'[data-pane="time"]\').textContent.includes(%s)' % json.dumps('The pressure of the dissolved gas CO2 is not worked out: ' + GONE.format("PHREEQC's database phreeqc.dat"))))
        await tab(page, 'phreeqc')
        await A.press(page, '#rtmPqLook')
        await told('a look through PHREEQC', STATUS, 'PHREEQC could not look at the run: ' + GONE.format('PHREEQC'))
        await tab(page, 'batch')
        await A.fill(page, '#rtmPqBatchText', ROW)
        await give(page, '#rtmPqBatchFile', [('waters.csv', b'pH\n6\n7\n8\n')])
        await A.until(page, "document.getElementById('rtmPqBatchTable').textContent.startsWith('waters.csv')")
        await A.press(page, '#rtmPqBatchGo')
        await told('a batch', STATUS, 'The batch could not be run: ' + GONE.format('PHREEQC'))
        await give(page, '#rtmPqBatchFile', [('waters.xlsx', b'PK\x03\x04' + b'0' * 600)])
        await told('a workbook as its table, by its name, with a way on', STATUS, 'waters.xlsx could not be read: ' + GONE.format('what reads a workbook (SheetJS)') + ' Saved as CSV, a sheet of it can be opened as it is.')
        await give(page, '#rtmPqBatchRefFile', [('limits.mat', b'MATLAB 5.0 MAT-file' + b' ' * 200)])
        await told('a reference in a MATLAB file', STATUS, 'limits.mat could not be read as a reference: ' + GONE.format('what reads MATLAB files'))
        await give(page, '#rtmPqBatchRefFile', [('limits.xlsx', b'PK\x03\x04' + b'0' * 600)])
        await told('  in a workbook', STATUS, 'limits.xlsx could not be read: ' + GONE.format('what reads a workbook (SheetJS)') + ' Saved as CSV, a sheet of it can be opened as it is.')
        await A.press(page, '#rtmPqBatchSfBtn')
        await A.press(page, '#rtmPqBatchSfMenu [data-on-click="rtm:pqBatchSf"]')
        await told('the Simple Functions', STATUS, 'The Simple Functions could not be set up: ' + GONE.format("PHREEQC's database phreeqc.dat"))
        await tab(page, 'uncertainty')
        await A.press(page, '#rtmUnGo')
        await told('draws of what is uncertain', STATUS, 'The draws could not be made: ' + GONE.format('the distributions to draw from'))
        await tab(page, 'time')
        await page.ev("document.querySelector('[data-on-click=\"rtm:export\"][data-pane=\"time\"][data-as=\"xlsx\"]').click()")
        await told('a workbook to be saved, with a way on', STATUS, 'This needs what reads and writes .zip and Excel files (JSZip), a part of the page that has not been fetched yet, and there is no connection; try again when there is one. The numbers can be saved as CSV meanwhile.')
        buf = io.BytesIO()
        with zipfile.ZipFile(buf, 'w') as z:
            z.writestr('one.rtm', MODEL.format('out of a zip'))
        await tab(page, 'model')
        await give(page, '#rtmFile', [('one.zip', buf.getvalue())])
        await told('a .zip, with a way on', STATUS, 'one.zip is a .zip, and ' + GONE.format('what reads and writes .zip and Excel files (JSZip)') + ' Unzipped, what it holds can be opened as it is.')
        await A.press(page, '#rtmGalleryGo')
        check('an example whose picture is not here shows the facts of its model in its place', await A.until(page, "document.querySelectorAll('#rtmGallery .rtm-card-pic.facts').length > 5"))
        await A.key(page, 'Escape')
        said = await window(page)
        await A.press(page, '#rtmOfflineRest')
        await told('the rest asked for by hand without a network: why it did not come', SAID, 'The page opens without a network. The rest could not be fetched just now: there is no connection. What is not here yet comes as it is first used, or after a run, when the page has nothing else to do.')
        check('  and it can be asked for again', await A.until(page, SHOWN % "'#rtmOfflineRest'"))
        await A.key(page, 'Escape')
        page.console.clear()

        await cut(page, net, False)
        await tab(page, 'time')
        check('the network back, what could not be worked out is, without a press: the pressure of the gas', await A.until(page, "/CO2 0\\.029\\d* atm; by phreeqc\\.dat/.test(document.querySelector('[data-pane=\"time\"]').textContent)"))
        await tab(page, 'batch')
        await A.press(page, '#rtmPqBatchGo')
        check('  and the same presses work: the batch', [await A.until(page, '!!RtmUI.pq.batchResult'), await page.ev('RtmUI.pq.batchResult.runs.length')], [True, 3])
        await tab(page, 'model')
        await A.press(page, '#rtmPqWrite')
        check('  the model from PHREEQC', await A.until(page, f"{A.TEXT}.includes('<EQUILIBRIUM>') || {A.TEXT}.includes('Na+')"))
        await tab(page, 'uncertainty')
        await A.fill(page, '#rtmUnN', '8')
        await A.press(page, '#rtmUnGo')
        check('  the draws', await A.until(page, "!!RtmUI.state.unResult && !document.getElementById('rtmUnShowBar').hidden"))



RUNS = "[document.querySelector('script[src*=\"rtm-ui-tune.js\"]').src.split('v=')[1], window.__version || '']"
BOX = "(() => { const b = document.getElementById('rtmMissing'); return b ? b.querySelector('span').textContent : ''; })()"
STAMP = re.search(r'rtm-ui-tune\.js\?v=(\w+)', open(os.path.join(SITE, 'rtm.html'), encoding='utf-8').read()).group(1)
TUNE = '/rtm/js/rtm-ui-tune.js?v='


async def again(page):
    """Load the page again, where a file of it did not come; what the page without it had on its console is no matter."""
    await A.press(page, '#rtmMissing button')
    await A.need(page, A.WHOLE + " && !document.documentElement.dataset.missing", 'the page whole')
    page.errors.clear()
    page.console.clear()


async def half_a_minute(page, net):
    """Half a minute and more gone by for the service worker, for which the page kept answers after a file has not come."""
    for t in (await page.call('Target.getTargets'))['result']['targetInfos']:
        if t['type'] == 'service_worker' and t['url'].startswith(net.origin):
            sid = (await page.call('Target.attachToTarget', {'targetId': t['targetId'], 'flatten': True}))['result']['sessionId']
            await page.call('Runtime.evaluate', {'expression': 'for (const [url, at] of failing) failing.set(url, at - 31e3); slowAt -= 31e3;'}, session=sid)
            await page.call('Target.detachFromTarget', {'sessionId': sid})


async def tunes(page):
    """The versions of one file that are kept."""
    return [k.split('v=')[1] for k in (await page.ev(KEPT))['rtm-v1'] if k.startswith(TUNE)]


async def part_silent(page):
    """A network that takes what is asked and never answers."""
    async with Net() as net:
        await visit(page, net)
        began = time.time()
        came = await net.goto(page, 'silent')
        took = time.time() - began
        check(f'the page starts all the same, after the four seconds it waits ({took:.1f} s)', [came, took > 3.8], [True, True])
        slow = await page.ev("performance.getEntriesByType('resource').filter((e) => e.duration > 3900).map((e) => e.name)")
        check('  the page alone is waited for, and none of its files', slow, [])
        await net.goto(page, 'silent')
        waited = await page.ev("performance.getEntriesByType('navigation')[0].responseStart")
        check(f'  the next time not even that ({waited:.0f} ms)', waited < 3800)
        check('  and it runs', (await A.run(page))[:5], 'Done ')


async def part_versions(page):
    """A new version of the site: lost half way, whole, and taken in the place of the one before."""
    async with Net() as net:
        await visit(page, net)
        await small(page, 'mine')
        check('the version that is here', await page.ev(RUNS), [STAMP, ''])

        # The page comes, and the one file of it that is new is lost on the way (every script is asked for at once: a line cut after the page may be cut too late).
        net.version('20990101')
        net.lost.add('/rtm/js/rtm-ui-tune.js')
        await net.goto(page, whole=False)
        check('a new version of which one file is lost on the way: which file is said, and no file of another version stands in for it',
              [await A.settle(page, BOX, 'Missing: rtm-ui-tune.js. Is there a network?'), await page.ev("typeof window.__version")], ['Missing: rtm-ui-tune.js. Is there a network?', 'undefined'])
        net.lost.clear()
        net.set('off')
        await again(page)
        check('  Load the page again: the version before it is there, whole, with the model that was left', [await page.ev(RUNS), f'# mine' in await page.ev(A.TEXT)], [[STAMP, ''], True])
        await asyncio.sleep(3.5)
        check('  and the new one has not taken its place', await page.ev("caches.open('rtm-v1').then((c) => c.match(location.origin + '/rtm.html')).then((r) => r.text()).then((t) => /rtm-ui-tune\\.js\\?v=(\\w+)/.exec(t)[1])"), STAMP)

        await net.goto(page)
        check('the network back at once, the page that is whole is still what comes', await page.ev(RUNS), [STAMP, ''])
        await half_a_minute(page, net)
        await net.goto(page)
        check('  half a minute later the new version does, with its own file', await page.ev(RUNS), ['20990101', '20990101'])
        await A.need(page, KEEPS, 'the new version kept', 120)
        check('  it is kept, and the file that only the one before used is not', await A.settle(page, "caches.open('rtm-v1').then((c) => c.keys()).then((all) => all.map((r) => r.url).filter((u) => u.includes('rtm-ui-tune.js')).map((u) => u.split('v=')[1]))", ['20990101']), ['20990101'])
        await net.goto(page, 'off')
        check('  it starts without a network', await page.ev(RUNS), ['20990101', '20990101'])

        # Something fetched late by the version before is had by the new one too before that takes its place.
        net.set('on')
        await net.goto(page)
        await A.run(page)
        await A.until(page, "caches.open('rtm-v1').then((c) => c.keys()).then((all) => all.some((r) => /phreeqc\\.js/.test(r.url)) && all.some((r) => /sampling\\.js/.test(r.url)) && all.some((r) => /xlsx-/.test(r.url)))", 120)
        await A.until(page, "caches.open('rtm-v1').then((c) => c.keys()).then((all) => { const n = all.length; window.__same = window.__n === n ? (window.__same || 0) + 1 : 0; window.__n = n; return window.__same > 20; })", 60)
        html = net.other['/rtm.html'].decode('utf-8')
        net.version('20990102')
        lib = '/rtm/js/rtm-ui-batch.js'
        body = Net.file(lib).decode('utf-8')
        assert body.count('rtm/js/rtm-mix.js?v=') == 1
        net.other[lib] = re.sub(r"rtm/js/rtm-mix\.js\?v=\w+", 'rtm/js/rtm-mix.js?v=20990102', body).encode('utf-8')
        net.other['/rtm.html'] = re.sub(r'(rtm-ui-batch\.js\?v=)\w+', r'\g<1>20990102', net.other['/rtm.html'].decode('utf-8')).encode('utf-8')
        net.other['/rtm/js/rtm-mix.js'] = b''
        await net.goto(page)
        await asyncio.sleep(3.5)
        await A.until(page, "caches.open('rtm-v1').then((c) => c.match(location.origin + '/rtm/js/rtm-ui-batch.js?v=20990102')).then((r) => !!r)")
        check('a version of which a part comes empty that the one before had: that one stays what opens without a network', [await page.ev(RUNS), await page.ev(KEEPS)], [['20990102', '20990102'], False])
        said = await window(page)
        want = 'The version before this one is here, and opens without a network. This one takes its place when it is here too. The rest could not be fetched just now: rtm-mix.js did not come whole.'
        check('  the window says so, and why', await A.settle(page, SAID, want), want)
        await A.key(page, 'Escape')
        del net.other['/rtm/js/rtm-mix.js']
        await net.goto(page)
        check('  whole the next time, it takes its place', await A.until(page, KEEPS, 120))
        check('  and a file of two versions is kept in the later one alone', await A.settle(page, "caches.open('rtm-v1').then((c) => c.keys()).then((all) => all.map((r) => r.url).filter((u) => /rtm-(mix|ui-batch|ui-tune)\\.js/.test(u)).map((u) => u.split('v=')[1]))", ['20990102'] * 3), ['20990102'] * 3)


# What of these is kept, and whether it is the file of the version that the site got later.
MIXED = ['rtm-phreeqc-worker.js', 'rtm-mix.js', 'rtm-sf-phreeqc.js']
# What the window says while the rest is fetched, each thing once, and whether a part was ever said to be on its way.
WATCH = """(() => { const said = document.getElementById('rtmOfflineSaid'), parts = document.getElementById('rtmOfflineParts');
  window.__told = []; window.__way = false;
  const look = () => { if (said.textContent !== window.__told[window.__told.length - 1]) window.__told.push(said.textContent);
    window.__way = window.__way || [...parts.querySelectorAll('td')].some((e) => e.textContent === 'on its way'); };
  for (const e of [said, parts]) new MutationObserver(look).observe(e, { childList: true, characterData: true, subtree: true }); })()"""
LATER = """caches.open('rtm-v1').then(async (c) => { const out = {}; for (const r of await c.keys()) { const name = r.url.split('/').pop().split('?')[0];
  if (%s.includes(name)) out[name] = (await (await c.match(r)).text()).includes('of the version after'); } return out; })""" % json.dumps(MIXED)
# It is time to compare what is kept with what the site has.
DUE = "localStorage.setItem('kvot-rtm-compared', String(Date.now() - 25 * 3600e3))"
TOLD = 'There is a newer version of this page, which is loaded the next time the page is opened. Your model and settings stay; a run is made again. Load it now Close'


def after(net, stamp='20990101'):
    """The site has the next version: its page, and at the addresses of what is fetched late its files, whatever ?v= is asked for."""
    for name in MIXED:
        net.other['/rtm/js/' + name] = Net.file('/rtm/js/' + name) + b'\n// of the version after\n'
    net.version(stamp)


async def part_mixed(page):
    """No file of another version is ever kept as this one's: the site gets a newer version while the page is open, before a part of it has been fetched or while the rest is."""
    async with Net() as net:
        await visit(page, net)
        after(net)
        await A.run(page)
        check('the site has a newer version by the time that the rest of the page is fetched, after a run: that is said', await A.settle(page, NOTICE, [TOLD]), [TOLD])
        check('  and none of its files is kept at the addresses of the version that is open', await page.ev(LATER), {})
        said = await window(page)
        want = 'The page opens without a network. The rest could not be fetched just now: the site has a newer version of it, which is kept when the page is opened the next time. What is not here yet comes as it is first used, or after a run, when the page has nothing else to do.'
        check('  which opens without a network as it did, and the window says why the rest is not here', await A.settle(page, SAID, want), want)
        await A.key(page, 'Escape')
        await tab(page, 'phreeqc')
        await A.press(page, '#rtmPqLook')
        await A.need(page, "!document.getElementById('rtmPqShow').hidden", 'the look through PHREEQC')
        await asyncio.sleep(4)
        check('  nor is one of them after it has been used', await page.ev(LATER), {})
        page.errors.clear()

        await visit(page, net)
        await A.run(page)
        await window(page)
        check('the next visit has the newer version, and all of its files', [await page.ev(RUNS), (await with_words(page, SAID, 'all of it is here'))[:49], await page.ev(LATER)],
              [['20990101', '20990101'], 'The page opens and works without a network: all o', {name: True for name in MIXED}])

    async with Net() as net:
        await visit(page, net)
        await window(page)
        # The site changes when the first of the late files has gone out: what comes after it may be the next version's.
        net.after = lambda path: (after(net), setattr(net, 'after', None)) if path == '/rtm/js/rtm-phreeqc-worker.js' else None
        await A.press(page, '#rtmOfflineRest')
        check('one that comes while the rest is being fetched: said in the window', 'the site has a newer version of it' in await with_words(page, SAID, 'the site has a newer version'))
        check('  and of what had come none is kept that could not be told from the newer one\'s', [name for name, later in (await page.ev(LATER)).items() if later], [])
        check('  while the page is kept as it was', await page.ev(KEEPS))


async def part_used(page):
    """A reader who has asked for few bytes: no more of the page is kept than has been used, and that with all that it brings with it."""
    async with Net() as net:
        await visit(page, net)
        await A.run(page)
        await tab(page, 'phreeqc')
        await A.press(page, '#rtmPqLook')
        await A.need(page, "!document.getElementById('rtmPqShow').hidden", 'the look through PHREEQC')
        # (the pictures are those of the examples that the start of the page shows)
        shown = sorted(set(await page.ev("performance.getEntriesByType('resource').map((r) => r.name.split('/').pop().split('?')[0]).filter((n) => /webp$/.test(n))")))
        brought = sorted(['phreeqc-dat.js', 'phreeqc.js', 'rtm-phreeqc-engine.js', 'rtm-phreeqc-worker.js', 'rtm-phreeqc.js', *shown])
        names = "caches.open('rtm-v1').then((c) => c.keys()).then((all) => all.map((r) => r.url.split('/').pop().split('?')[0]).filter((n) => /phreeqc|xlsx|jszip|sampling|rtm-mix|webp/.test(n) && !/^rtm-ui-/.test(n)).sort())"
        check('PHREEQC used: it is kept a moment later, with the scripts that its worker brings in, and nothing that has not been used', [await A.settle(page, names, brought), len(shown) < 10], [brought, True])
        await cut(page, net)
        await net.goto(page, 'off')
        await A.run(page)
        await tab(page, 'phreeqc')
        await A.press(page, '#rtmPqLook')
        check('  and is there without a network', [await A.until(page, "!document.getElementById('rtmPqShow').hidden"), (await page.ev(STATUS))[:7]], [True, 'PHREEQC'])


async def part_newer(page):
    """The site gets a new version while the page is open: said once, when nothing is running, and taken at the next visit or by a press."""
    later = "(() => { const now = Date.now.bind(Date); Date.now = () => now() + 31 * 60e3; document.dispatchEvent(new Event('visibilitychange')); })()"
    async with Net() as net:
        await visit(page, net)
        await small(page, 'left')
        net.asked.clear()
        await page.ev("document.dispatchEvent(new Event('visibilitychange'))")
        await page.ev(later)
        await A.until(page, 'true')
        for _ in range(100):
            if '/rtm.html' in net.asked:
                break
            await asyncio.sleep(0.1)
        check('an open page asks the site once in a while whether there is another version, not each time it is looked at again', net.asked, ['/rtm.html'])
        check('  and says nothing where there is none', await page.ev(NOTICE), [])
        net.version('20990101')
        await page.ev('RtmUI.state.running = true')
        await page.ev(later)
        for _ in range(100):
            if net.asked.count('/rtm.html') > 1:
                break
            await asyncio.sleep(0.1)
        await asyncio.sleep(1)
        check('there is one while a run is going: not said yet', [net.asked.count('/rtm.html'), await page.ev(NOTICE)], [2, []])
        await page.ev('RtmUI.state.running = false')
        want = ['There is a newer version of this page, which is loaded the next time the page is opened. Your model and settings stay; a run is made again. Load it now Close']
        got = await A.settle(page, NOTICE, want)
        check('  once it is over it is, in a line that can be shut, with a button', got, want)
        await shot(page, 'offline-newer')
        await A.press(page, '#rtmNotices [data-on-click="rtm:newerNow"]')
        await A.until(page, "window.__version === '20990101'")
        await A.until(page, A.WHOLE)
        check('  pressed, the newer version is there, with the model as it was left', [await page.ev(RUNS), '# left' in await page.ev(A.TEXT), await page.ev(NOTICE)], [['20990101', '20990101'], True, []])


async def part_changed(page):
    """A file changed on the site under the address that it had; one that comes empty."""
    async with Net() as net:
        net.version('20990101')
        await visit(page, net)
        due_in = await page.ev("(Number(localStorage.getItem('kvot-rtm-compared')) + 24 * 3600e3 - Date.now()) / 60e3")
        check('files that have just come are compared with the site\'s an hour later', 50 < due_in <= 60)
        # (as long as it was: only its letters tell)
        net.version('20990101', text=Net.file('/rtm/js/rtm-ui-tune.js') + b"\nwindow.__version = 'mended 1';\n")
        await visit(page, net)
        check('before that the copy answers for it', [await page.ev(RUNS), [a for a in net.asked if '?v=' in a]], [['20990101', '20990101'], []])
        await page.ev(DUE)
        await visit(page, net)
        want = ['There is a newer version of this page, which is loaded the next time the page is opened. Your model and settings stay; a run is made again. Load it now Close']
        got = await A.settle(page, NOTICE, want)
        check('then all of the files that are kept are, and one that has changed is a newer version', [got, len({a for a in net.asked if '?v=' in a}) > 60], [want, True])
        await visit(page, net)
        check('  which the next visit has', await page.ev(RUNS), ['20990101', 'mended 1'])
        await asyncio.sleep(4)
        check('  and is not compared again until a day has passed', [a for a in net.asked if '?v=' in a], [])

        net.version('20990102', text=b'')
        await net.goto(page, whole=False)
        check('a file that comes empty is one that did not come: said by its name', await A.settle(page, BOX, 'Missing: rtm-ui-tune.js. Is there a network?'), 'Missing: rtm-ui-tune.js. Is there a network?')
        await again(page)
        check('  loaded again, though there is a network, the version before is there, whole', await page.ev(RUNS), ['20990101', 'mended 1'])
        net.version('20990102')
        await half_a_minute(page, net)
        await net.goto(page)
        check('  and the new one when the site has put it right', await page.ev(RUNS), ['20990102', '20990102'])


async def part_between(page):
    """The site gets a newer version as the files that are kept are to be compared with its own: what lies at their addresses by then is that one's."""
    held = "caches.open('rtm-v1').then((c) => c.match(location.origin + '/rtm/js/rtm-ui-tune.js?v=20990101')).then((r) => r.text()).then((t) => /__version = '(\\w+)'/.exec(t)[1])"
    async with Net() as net:
        net.version('20990101')
        await visit(page, net)
        # The page is asked for as it is opened, and once more when the comparison begins: the site changes after the one, and after the other.
        for asks, when in ((1, 'before its files are compared'), (2, 'while its files are compared')):
            await page.ev(DUE)
            left = [asks]

            def then(path):
                left[0] -= path == '/rtm.html'
                if not left[0]:
                    net.version('20990102')
            net.version('20990101')
            net.after = then
            await net.goto(page)
            # (Six files at a time, each time when the browser has nothing else to do, or after five seconds: long on a machine with much to do.)
            got = await A.settle(page, NOTICE, [TOLD], 3 * A.LIMIT)
            await asyncio.sleep(2)
            check(f'the site has a newer version {when}: that is said, and no file of it is kept as one of this version',
                  [got, await page.ev(held), any('/rtm-ui-tune.js?v=' in a for a in net.asked)], [[TOLD], '20990101', asks == 2])
            net.after = None


async def part_tabs(page):
    """Two tabs, one of them open since the version before."""
    names = "caches.open('rtm-v1').then((c) => c.match(location.origin + '/rtm.html')).then((r) => r.text()).then((t) => /rtm-ui-tune\\.js\\?v=(\\w+)/.exec(t)[1])"
    async with Net() as net:
        await visit(page, net)
        net.version('20990101')
        other = await page.second(wait=False)
        await visit(other, net)
        check('the other tab has the newer version, which is what is kept', [await other.ev(RUNS), await A.settle(other, names, '20990101')], [['20990101', '20990101'], '20990101'])
        await asyncio.sleep(1)
        check('  and the files of the one before stay as long as it is open', sorted(await tunes(other)), sorted([STAMP, '20990101']))
        said = await window(page)
        check('the older tab says what it is', said, 'A newer version of the page is here, and opens without a network: the next visit has it.')
        await A.key(page, 'Escape')
        net.set('off')
        await A.press(page, '#rtmRun')
        await A.need(page, "!!RtmUI.state.result && !RtmUI.state.running", 'a run in the older tab')
        await asyncio.sleep(1)
        check('  a run there leaves the newer one kept', await page.ev(names), '20990101')
        net.set('on')
        await page.call('Page.navigate', {'url': 'about:blank'}, session=page.sid)
        await visit(other, net)
        check('the older one gone, so are its files', await A.settle(other, "caches.open('rtm-v1').then((c) => c.keys()).then((all) => all.map((r) => r.url).filter((u) => u.includes('rtm-ui-tune.js')).map((u) => u.split('v=')[1]))", ['20990101']), ['20990101'])


async def part_tick(page):
    """Whoever wants no copy: the tick taken off, set again, and changed twice in a moment."""
    nothing = "(async () => [await caches.keys(), (await navigator.serviceWorker.getRegistrations()).length])()"
    async with Net() as net:
        await visit(page, net)
        await window(page)
        await A.press(page, '#rtmOfflineTick .rtm-check')
        want = 'Nothing of the page is kept here: it is fetched at each visit.'
        check('the tick taken off, nothing is kept and nothing that would keep it stays', [await A.settle(page, SAID, want), await A.settle(page, nothing, [[], 0])], [want, [[], 0]])
        check('  the window has no list and no button for the rest', await page.ev(f"[{SHOWN % json.dumps('#rtmOfflineParts')}, {SHOWN % json.dumps('#rtmOfflineRest')}]"), [False, False])
        await shot(page, 'offline-off')
        await A.key(page, 'Escape')
        await A.run(page)
        await net.goto(page)
        await asyncio.sleep(4)
        check('  nor at the next visit, which asks the site for everything', [await page.ev(nothing), len([a for a in net.asked if '?v=' in a]) > 60], [[[], 0], True])
        await window(page)
        check('  where the tick is still off', await page.ev("document.getElementById('rtmOfflineKeep').checked"), False)
        await A.press(page, '#rtmOfflineTick .rtm-check')
        check('set again, the page is kept at once', [await A.until(page, KEEPS, 120), (await with_words(page, SAID, 'The page opens'))[:33]], [True, 'The page opens without a network.'])
        # Off and on before the one is done with what the other began.
        await page.ev("(() => { const t = document.getElementById('rtmOfflineKeep'); for (let i = 0; i < 4; i++) t.click(); })()")
        check('changed four times in a moment, what it says last holds', [await page.ev("document.getElementById('rtmOfflineKeep').checked"), await A.until(page, KEEPS, 120)], [True, True])
        await page.ev("(() => { const t = document.getElementById('rtmOfflineKeep'); for (let i = 0; i < 3; i++) t.click(); })()")
        check('  and three times', [await page.ev("document.getElementById('rtmOfflineKeep').checked"), await A.settle(page, nothing, [[], 0])], [False, [[], 0]])


OFFER = """(() => { const e = new Event('beforeinstallprompt', { cancelable: true });
  e.prompt = () => { window.__asked = (window.__asked || 0) + 1; return Promise.resolve({ outcome: 'dismissed' }); };
  window.dispatchEvent(e); return e.defaultPrevented; })()"""
# The page in an app's window, which hands it the files that the computer opens it with.
APP = """(() => { const real = window.matchMedia.bind(window); window.matchMedia = (q) => (q === '(display-mode: standalone)' ? { matches: !!window.__app, addEventListener() {}, removeEventListener() {} } : real(q));
  try { window.__app = sessionStorage.getItem('app') === '1'; } catch (e) {}
  Object.defineProperty(window, 'launchQueue', { value: { setConsumer(fn) { window.__launch = fn; } } });
  window.__hand = (files) => window.__launch({ files: files.map(([name, text]) => ({ kind: 'file', name, getFile: () => (text === null ? Promise.reject(new DOMException('A requested file or directory could not be found.', 'NotFoundError')) : Promise.resolve(new File([text], name))) })) }); })();
"""


async def part_app(page):
    """What the browser is told of the app; its offer to install it; the app's window; files that it is opened with."""
    async with Net() as net:
        await visit(page, net)
        got = (await page.call('Page.getAppManifest', session=page.sid))['result']
        check('the browser finds no mistake in the manifest', got.get('errors'), [])
        await window(page)
        check('nothing is said of installing before the browser offers it', await page.ev(SHOWN % "'#rtmOfflineInstall'"), False)
        check('its offer is taken, so that it makes none of its own', await page.ev(OFFER))
        check('  and is a button in the window', await A.until(page, SHOWN % "'#rtmOfflineInstall'"))
        await shot(page, 'offline-install')
        await A.press(page, '#rtmOfflineInstall')
        check('  pressed, the browser asks, once, and the button goes until it offers again', [await page.ev('window.__asked'), await A.settle(page, SHOWN % "'#rtmOfflineInstall'", False), await page.ev(OFFER), await A.until(page, SHOWN % "'#rtmOfflineInstall'")], [1, False, True, True])
        await page.ev("window.dispatchEvent(new Event('appinstalled'))")
        check('installed, the button is away, and an app has all of the page', [await A.settle(page, SHOWN % "'#rtmOfflineInstall'", False), await A.until(page, f"{SAID}.includes('all of it is here')", 120)], [False, True])

        await page.ev("sessionStorage.setItem('app', '1')")
        await net.goto(page)
        check('the app\'s window has nothing of the site around the page, nor a way back to it',
              await page.ev("['body > header', 'body > footer', '.rtm-homelink', '#rtmFull'].map((s) => { const e = document.querySelector(s); return !!e && e.getClientRects().length > 0; })"), [False] * 4)
        check('  but the switch for light and dark, which is the footer\'s otherwise', await page.ev(SHOWN % "'.rtm-tabbar .theme-toggle'"))
        await shot(page, 'offline-app')
        await page.ev('window.__hand(%s)' % json.dumps([['one.rtm', MODEL.format('from the computer')]]))
        check('a model that the computer opens it with is in the text', await A.until(page, f"{A.TEXT}.includes('from the computer')"))
        await page.ev('window.__hand(%s)' % json.dumps([['well.pqi', WATER]]))
        check('  an input for PHREEQC in its panel', await A.until(page, "document.getElementById('rtmPqWater').value.includes('Cl 1 charge')"))
        await page.ev('window.__hand(%s)' % json.dumps([['gone.rtm', None]]))
        want = 'gone.rtm could not be opened: A requested file or directory could not be found.'
        check('  one that is gone is told of', await A.settle(page, STATUS, want), want)
        await page.ev('window.__launch({ files: [] })')
        await window(page)
        await page.ev(OFFER)
        await asyncio.sleep(0.5)
        check('  and an app offers no installing', await page.ev(SHOWN % "'#rtmOfflineInstall'"), False)


async def part_nowhere(page):
    """Where a browser keeps nothing: a page from the disk, one over plain http; and where it is not asked to, on one's own computer."""
    async with Net() as net:
        # (nothing said: over https it is kept, here not)
        await net.goto(page)
        await A.run(page)
        await asyncio.sleep(4)
        check('a server on one\'s own computer: nothing is kept unless it is asked for', [await page.ev(KEPT), net.copies, await page.ev('navigator.serviceWorker.getRegistrations().then((all) => all.length)')], [{}, [], 0])
        said = await window(page)
        check('  and the tick is off', [said, await page.ev("document.getElementById('rtmOfflineKeep').checked")], ['Nothing of the page is kept here: it is fetched at each visit.', False])
        await page.call('Page.addScriptToEvaluateOnNewDocument', {'source': "Object.defineProperty(window, 'isSecureContext', { value: false }); try { localStorage.setItem('kvot-rtm-offline', 'on'); } catch (e) {}"}, session=page.sid)
        await net.goto(page)
        await A.run(page)
        said = await window(page)
        check('plain http, where a browser lets a page keep none: said, without a tick', [said, await page.ev(SHOWN % "'#rtmOfflineTick'"), await page.ev(KEPT)], ['This browser keeps no copy of the page here, which has to be fetched at each visit.', False, {}])
    page.errors.clear()
    page.console.clear()
    await page.call('Page.navigate', {'url': 'about:blank'}, session=page.sid)
    await A.settle(page, 'location.href', 'about:blank')
    await page.call('Page.navigate', {'url': 'file://' + os.path.join(SITE, 'rtm.html')}, session=page.sid)
    check('from the disk the page starts', await A.until(page, A.WHOLE))
    check('  and runs', (await A.run(page))[:5], 'Done ')
    said = await window(page)
    check('  and says that it needs no network', [said, await page.ev(SHOWN % "'#rtmOfflineTick'")], ['The page was opened from the disk of this computer, and needs no network.', False])


async def part_phone(page):
    """The window on a phone, and by the keyboard alone."""
    async with Net() as net:
        await visit(page, net)
        await tab(page, 'help')
        room = await page.ev("(() => { const r = (q) => document.querySelector(q).getBoundingClientRect(); const s = r('#rtmHelpTocToggle'), p = r('.rtm-help-ways .rtm-menu-btn'), t = r('.rtm-help-text'); return [r('.rtm-help-doors').height, Math.abs(p.top - s.top) < 2, p.left > s.right && p.right <= innerWidth, t.top - s.bottom < 16]; })()")
        check('on a phone the windows take no room over the Help\'s text, where Contents and Print have a line', room, [0, True, True, True])
        await shot(page, 'offline-phone-help')
        await A.press(page, '#rtmHelpTocToggle')
        side = "(() => { const c = document.querySelector('.rtm-help-cols').getBoundingClientRect(), s = document.querySelector('.rtm-help-side').getBoundingClientRect(), l = document.getElementById('rtmHelpToc'); return [s.height <= c.height * 0.45 + 1, l.scrollHeight > l.clientHeight, l.getBoundingClientRect().bottom <= s.bottom]; })()"
        check('  the list of sections opened keeps to under half of the pane, and scrolls', await A.settle(page, side, [True] * 3), [True] * 3)
        doors = await page.ev("(() => { const l = document.getElementById('rtmHelpToc').getBoundingClientRect(), s = document.querySelector('.rtm-help-side').getBoundingClientRect(); return [...document.querySelectorAll('.rtm-help-doors button')].map((b) => { const r = b.getBoundingClientRect(); return r.width > 60 && r.left >= s.left && r.right <= s.right && r.top >= l.bottom - 1 && r.bottom <= s.bottom; }); })()")
        check('  and the windows are under it, each whole', doors, [True] * 3)
        await shot(page, 'offline-phone-sections')
        await A.press(page, '.rtm-help-offline')
        await A.need(page, f"!{SAID}.startsWith('Looking')", 'what the window says')
        fits = await page.ev("(() => { const w = document.getElementById('rtmOffline').getBoundingClientRect(); const t = document.getElementById('rtmOfflineParts').getBoundingClientRect(); return [w.left >= 0 && w.right <= innerWidth && w.top >= 0 && w.bottom <= innerHeight, t.right <= w.right, document.documentElement.scrollWidth <= innerWidth]; })()")
        check('  the window fits it', fits, [True] * 3)
        await shot(page, 'offline-phone')
        await A.key(page, 'Escape')
        check('Escape shuts it, and the keyboard is back where it was', await page.ev("[document.getElementById('rtmOffline').open, document.activeElement.classList.contains('rtm-help-offline')]"), [False, True])
        await A.key(page, 'Enter')
        await A.need(page, f"document.getElementById('rtmOffline').open && !{SAID}.startsWith('Looking')", 'the window by the keyboard')
        seen = []
        for _ in range(6):
            await A.key(page, 'Tab')
            seen.append(await page.ev("document.activeElement.id || document.activeElement.getAttribute('aria-label') || document.activeElement.tagName"))
        check('  Tab goes through what there is in it: the tick, the button for the rest, the way out', sorted(set(seen) & {'rtmOfflineKeep', 'rtmOfflineRest', 'Close'}), ['Close', 'rtmOfflineKeep', 'rtmOfflineRest'])
        await page.ev("document.getElementById('rtmOfflineKeep').focus()")
        await A.key(page, ' ')
        check('  and the space bar takes the tick off', [await page.ev("document.getElementById('rtmOfflineKeep').checked"), await A.settle(page, 'caches.keys()', [])], [False, []])


for part in (part_without, part_parts, part_silent, part_versions, part_mixed, part_newer, part_changed, part_between, part_tabs, part_tick):
    part.opens = dict(wait=False, source=ON)
part_first.opens = dict(wait=False, source=ON + READS)
part_used.opens = dict(wait=False, source=ON + "Object.defineProperty(navigator, 'connection', { value: { saveData: true, effectiveType: '4g', addEventListener() {} } });\n")
part_app.opens = dict(wait=False, source=ON + APP)
part_nowhere.opens = dict(wait=False)
part_phone.opens = dict(width=390, height=844, mobile=True, wait=False, source=ON)

main({k[5:]: v for k, v in globals().items() if k.startswith('part_')})
