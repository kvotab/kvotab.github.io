#!/usr/bin/env python3
"""The Sample Data dialog: the runs made up for it, and the files published.

The page makes two runs of made-up numbers itself (rb-example.js), so the
dialog always has something to offer. Files published with the page are listed
after them. None are committed -- they were taken out of the repository so as
not to publish them -- and may come back later, so the dialog has to be
sensible in every state rather than only in the one where files exist:

    no manifest at all      the same thing as none published. A reader should
                            not be shown "HTTP 404" as though the page were
                            broken.
    an empty manifest       the same.
    files listed            listed after the made-up ones, and not ticked.
    a name with no file     reported by name when Load is pressed.
    a broken manifest       reported: that one IS a fault.

The manifest is stubbed by replacing window.fetch rather than by writing files
into the served tree, so the test says nothing about what happens to be in
rb/data when it runs.

Start the server and the browser as in README.md, then

    python3 rb/tests/test-sample.py

Exit status is 0 when every check passes.
"""
import asyncio
import json
import sys
import urllib.request

import websockets

from driver import open_page

failures = []
checks = 0


def check(label, got, want=True):
    global checks
    checks += 1
    ok = got == want
    print(f'{"ok  " if ok else "FAIL"}  {label}' + ('' if ok else f': {got!r} (expected {want!r})'))
    if not ok:
        failures.append(label)


# Answer the manifest request with whatever this test wants, and leave every
# other request alone. `body` of None stands for a 404.
STUB = """(() => {
  if (!window._realFetch) window._realFetch = window.fetch;
  window.fetch = (input, init) => {
    const url = String(input && input.url ? input.url : input);
    if (url.includes('files.json')) {
      const body = %s;
      return Promise.resolve(body === null
        ? new Response('not found', { status: 404 })
        : new Response(body, { status: 200, headers: { 'Content-Type': 'application/json' } }));
    }
    if (url.includes('/rb/data/') && %s) {
      return Promise.resolve(new Response('not found', { status: 404 }));
    }
    return window._realFetch(input, init);
  };
  return true;
})()"""

STATE = """(() => {
  const list = document.getElementById('sampleDataList');
  const err = document.getElementById('sampleDataError');
  const btn = document.getElementById('sampleDataLoadBtn');
  const boxes = [...list.querySelectorAll('input[type="checkbox"]')];
  return JSON.stringify({
    names: boxes.map(b => b.value),
    ticked: boxes.filter(b => b.checked).map(b => b.value),
    error: err.style.display === 'none' ? null : err.textContent,
    load: btn.disabled ? 'disabled' : 'enabled',
  });
})()"""


async def shows(page, manifest, missing_files='false'):
    """Stub the manifest, open the dialog, and report what it shows."""
    await page.ev(STUB % (manifest, missing_files))
    await page.ev("(async () => { await openSampleDataDialog(); return 1; })()")
    await asyncio.sleep(0.3)
    return json.loads(await page.ev(STATE))


async def main():
    ver = json.load(urllib.request.urlopen('http://127.0.0.1:9222/json/version'))
    async with websockets.connect(ver['webSocketDebuggerUrl'],
                                  max_size=200 * 1024 * 1024) as bws:
        tid, page = await open_page(bws, settle=7)
        try:
            made = ['example-1.h5', 'example-2.h5']

            s = await shows(page, 'null')
            check('no manifest at all: the made-up runs, both ticked', [s['names'], s['ticked']], [made, made])
            check('  and it is not reported as an error', s['error'], None)
            check('  Load is live', s['load'], 'enabled')

            s = await shows(page, "'[]'")
            check('an empty manifest: the same', [s['names'], s['error'], s['load']], [made, None, 'enabled'])

            s = await shows(page, "'[\"a.h5\", \"b.h5\"]'")
            check('files listed are offered after them, not ticked', [s['names'], s['ticked']], [made + ['a.h5', 'b.h5'], made])
            check('  with no error', s['error'], None)

            # A name in the manifest whose file is not there yet: the reader
            # should be told which one, not left with a dialog that did nothing.
            await page.ev("""(() => {
              for (const c of document.querySelectorAll('#sampleDataList input[type="checkbox"]')) c.checked = c.value === 'a.h5';
              return 1;
            })()""")
            await page.ev("(async () => { await loadSelectedSampleData(); return 1; })()")
            await asyncio.sleep(0.5)
            s2 = json.loads(await page.ev(STATE))
            check('a listed file that is not there is reported by name',
                  bool(s2['error']) and 'a.h5' in s2['error'], True)
            check('  and the dialog stays open to try again', s2['load'], 'enabled')

            # A manifest that is not a list, or not JSON, IS a fault.
            s = await shows(page, "'{\"oops\": 1}'")
            check('a manifest that is not a list: the made-up runs alone', s['names'], made)
            s = await shows(page, "'not json at all'")
            check('a manifest that is not JSON is reported as a failure',
                  bool(s['error']) and 'Could not load sample file list' in s['error'], True)
            check('  and the made-up runs can still be opened', [s['names'], s['load']], [made, 'enabled'])

            print('\nthe made-up runs')
            await page.ev(STUB % ("'[]'", 'false'))
            await page.ev("(async () => { await openSampleDataDialog(); await loadSelectedSampleData(); for (let i = 0; i < 200 && !currentChartData; i++) await new Promise(r => setTimeout(r, 50)); })()", timeout=40)
            check('they open, the dialog closes, and the first is drawn', await page.ev(
                "[fileOrder, getComputedStyle(document.getElementById('sampleDataDialog')).display, selectionNow(), currentChartData.traces.map(t => t.name).sort()]"),
                  [made, 'none', {'mode': 'group', 'items': [{'path': '/dose/lake', 'fileKey': made[0]}]},
                   ['C-14', 'Cl-36', 'I-129', 'Ni-59', 'Ra-226', 'Se-79', 'Total']])
            check('they say what they are', await page.ev("fileOrder.map(k => loadedFiles[k].attrs.description.value)"),
                  ['Made-up numbers to try the Data Browser with. They describe nothing real.'] * 2)
            check('every number in them is one', await page.ev("""(() => { const bad = []; let n = 0;
              const walk = (g, at) => { for (const k of g.keys()) { const c = g.get(k); if (c.type === 'Group') walk(c, at + '/' + k); else { n++; if (!Array.from(c.value).every(Number.isFinite)) bad.push(at + '/' + k); } } };
              for (const k of fileOrder) walk(loadedFiles[k], k); return [n, bad]; })()"""), [2 * (1 + 12 + 6 + 3 + 4), []])
            check('the same each time', await page.ev("""(async () => { const [a, b] = [new Uint8Array(await exampleBytes('example-1.h5')), new Uint8Array(await exampleBytes('example-1.h5'))];
              const read = (bytes) => { const { FS, File } = window.h5wasm; const p = '/same-' + Math.random() + '.h5'; FS.writeFile(p, bytes); const f = new File(p, 'r'); const v = Array.from(f.get('/dose/lake/C-14').value); f.close(); FS.unlink(p); return v; };
              const [x, y] = [read(a), read(b)]; return x.length === 3600 && x.every((v, i) => v === y[i]); })()"""))
            s = await shows(page, "'[]'")
            check('open already, they are not to be opened again', [s['names'], s['ticked'], s['load']], [made, [], 'disabled'])
            await page.ev("closeSampleDataDialog()")
            await page.ev("(async () => { await closeFiles(fileOrder.slice()); for (let i = 0; i < 100 && !document.getElementById('rbStart').getClientRects().length; i++) await new Promise(r => setTimeout(r, 50)); })()")
            await page.ev("(async () => { document.querySelector('#rbStart [data-on-click=openExample]').click(); for (let i = 0; i < 200 && !(fileOrder.length === 2 && currentChartData); i++) await new Promise(r => setTimeout(r, 50)); })()", timeout=40)
            check('Open an example, on the start screen, opens them too', await page.ev('fileOrder'), made)

            await page.ev("(() => { if (window._realFetch) window.fetch = window._realFetch; return 1; })()")
            check('no console errors throughout', page.logs[:3], [])
        finally:
            await bws.send(json.dumps({'id': 98, 'method': 'Target.closeTarget',
                                       'params': {'targetId': tid}}))

    print(f'\n{checks - len(failures)} of {checks} checks passed')
    if failures:
        print('failed: ' + ', '.join(failures))
    return 1 if failures else 0


sys.exit(asyncio.run(main()))
