#!/usr/bin/env python3
"""Cases at the edge of what the Data Browser meets, each where it once failed.

- A dataset of three or more dimensions whose `index` attribute is an empty
  list: its Excel data sheet was a grid of no columns and Infinity rows, and
  Download Excel never finished (the page stood still). Its CSV began with an
  empty line. An `index` of one name, kept as a string, headed a column for
  each of its letters; so did names between commas, which a pdf's lookup
  table reads as a name each.
- A group's chart waits for the browser to paint its loading box first. A
  page given no frame -- a tab behind another, a display gone to sleep -- drew
  no group's chart until it was looked at again. A tab behind another has its
  timers held back too, to one a second and later one a minute, and opening
  a file, drawing a tree and searching names all paused by them.
- A group whose rows could not be fetched said so, and was never fetched
  again; a second caller asking for a group's rows while they were being
  fetched was told they were there before they were.
- A union of the files' trees that worked out no paths kept the last tree's
  paths as its filter. The page itself never asks for one below two files,
  so this is tried by hand. A group below the first level that is empty in the
  first file was "(empty)" in the union, whatever another file has in it.
- A group of radionuclides marked time_dependent = 'true', lower case, was not
  drawn as a group, though a dataset so marked is drawn over time.
- Two MAT-files, figures, JSON or XML files told apart in a legend kept their
  ending: '...2...' where two HDF5 files gave '...2'. (Whole words now.)
- The page called every file it opens HDF5: the drop overlay, the URL
  dialog, the sample data, the help.
- A file opened before the h5wasm script (5.7 MB, deferred) had arrived
  failed after five seconds with the script still on its way, and a script
  that could not be fetched took those five seconds to say so.
- A chart drawn in place of one over a background left that one's tooltip on
  screen, and its listeners on the chart.

The file is written with h5py and opened in the page. Start the server and
the browser as in README.md, then

    python3 rb/tests/test-edge-cases.py

Exit status is 0 when every check passes.
"""
import asyncio
import base64
import json
import os
import sys
import tempfile
import urllib.request

import h5py
import numpy as np
import websockets

from driver import open_page

HTTP = 'http://127.0.0.1:8765'
CDP = 'http://127.0.0.1:9222'
NAME = 'edge-cases.h5'
NAME2 = 'edge-cases-2.h5'

failures = []
checks = 0


def check(label, got, want=True):
    global checks
    checks += 1
    ok = got == want
    print(f'{"ok  " if ok else "FAIL"}  {label}' + ('' if ok else f': {got!r} (expected {want!r})'), flush=True)
    if not ok:
        failures.append(label)


async def evd(page, expr, timeout=60):
    """An evaluation whose answer is an object. An exception in the page, or
    no answer in time, is reported as a failed check, and answers {}."""
    try:
        got = await page.ev(expr, timeout=timeout)
    except asyncio.TimeoutError:
        got = f'no answer in {timeout} s'
    if not isinstance(got, dict):
        check('the page answers', got, 'an object')
        return {}
    return got


def js(expr, **values):
    """The expression with each $NAME in it replaced by the JSON of values[NAME]
    (the longer names first, so that $NAME2 is not taken for $NAME)."""
    for k, v in sorted(values.items(), key=lambda kv: -len(kv[0])):
        expr = expr.replace('$' + k, json.dumps(v))
    return expr


def build(path):
    s = h5py.string_dtype()
    n = 30
    t = np.array([0.0] + list(np.logspace(1, 5, n - 1)))

    def nuclides(g, series, flag='TRUE'):
        g.attrs['IndexLists'] = np.array(['Radionuclides'], dtype=s)
        g.attrs['time_dependent'] = flag
        g.attrs['unit'] = 'Bq'
        for name, k in series:
            d = g.create_dataset(name, data=k * (t + 1))
            d.attrs['unit'] = 'Bq'

    with h5py.File(path, 'w') as f:
        f.create_dataset('time', data=t).attrs['unit'] = 'years'
        # Excel and CSV: three dimensions with an empty index list; one name as a string, on a column and on a vector
        f.create_dataset('grid3', data=np.arange(24, dtype=float).reshape(2, 3, 4)).attrs['index'] = np.array([], dtype=s)
        f.create_dataset('column', data=np.arange(4, dtype=float).reshape(4, 1)).attrs['index'] = 'Cs-137'
        f.create_dataset('vector', data=np.arange(5, dtype=float)).attrs['index'] = 'Cs-137'
        # Two names in one string, between commas (as a pdf's lookup table has them); and an empty string
        f.create_dataset('pair', data=np.arange(6, dtype=float).reshape(3, 2)).attrs['index'] = 'Cs-137, I-129'
        f.create_dataset('blank', data=np.arange(3, dtype=float)).attrs['index'] = ''
        # Groups of radionuclides: one for each check that draws one, with names of its own, so that a chart
        # left from a check before cannot pass for it
        nuclides(f.create_group('frames'), [('Sr-90', 1.0), ('Ni-63', 0.5)])
        nuclides(f.create_group('hidden'), [('Tc-99', 1.0), ('Se-79', 0.5)])
        nuclides(f.create_group('lower'), [('Ra-226', 1.0), ('U-238', 0.3)], flag='true')
        bg = f.create_group('background')
        nuclides(bg, [('Cs-137', 1.0), ('I-129', 0.3)])
        bg.create_dataset('_phase', data=np.array([1000.0, 10000.0, 100000.0])).attrs['Index'] = '["Submerged","Shore","Terrestrial"]'
        geo = f.create_group('geo')
        for name, fn in (('flux', np.sin), ('flux2', np.cos)):
            d = geo.create_dataset(name, data=fn(np.arange(n) / 5) + 2)
            d.attrs['unit'] = 'Bq/year'
            d.attrs['time_dependent'] = 'True'
        # A value that does not vary over time: the data preview
        f.create_group('params').create_dataset('kd', data=np.random.default_rng(1).lognormal(0, 1, 200))
        # Groups for the tree's fetches, each fetched once
        for g in ('retry', 'twice'):
            grp = f.create_group(g)
            for name in ('a', 'b'):
                grp.create_dataset(name, data=np.arange(3, dtype=float))


def file_b64():
    with tempfile.TemporaryDirectory() as folder:
        path = os.path.join(folder, NAME)
        build(path)
        with open(path, 'rb') as fh:
            return base64.b64encode(fh.read()).decode()


LOAD = r"""(async (b64, name) => {
  const bytes = Uint8Array.from(atob(b64), c => c.charCodeAt(0));
  await ingestHdf5Buffer(name, bytes.buffer);
  await updateTabs(true);
  return fileOrder.slice();
})($B64, $NAME)"""

HELPERS = r"""(() => {
  window.__wait = (ms) => new Promise(r => setTimeout(r, ms));
  window.__row = (path, kind) => findTreeItem(path, { extra: kind ? '.' + kind : '' });
  window.__kids = (path) => __row(path, 'group').nextElementSibling;
  window.__toggle = async (path) => { __row(path, 'group').querySelector('.tree-toggle').click(); await __wait(900); };
  window.__lines = () => (document.getElementById('plotlyChart').data || []).map(t => t.name);
  window.__tip = () => {
    const t = document.getElementById('backgroundOverlayTooltip');
    return t && t.style.display !== 'none' ? t.textContent : null;
  };
  window.__clickGroup = (path) => __row(path, 'group').dispatchEvent(new MouseEvent('click', { bubbles: true }));
  // Until the chart has a line of this name, for as long as `ms`
  window.__drawn = async (line, ms) => {
    const t0 = Date.now();
    while (Date.now() - t0 < ms && !__lines().includes(line)) await __wait(200);
    return __lines();
  };
  return true;
})()"""

# Where x (in years) is on screen, if it is on the axis at all (as in test-axes.py)
WHERE = r"""((x) => {
  const pd = document.getElementById('plotlyChart');
  const xa = pd._fullLayout.xaxis, ya = pd._fullLayout.yaxis;
  const r = pd.getBoundingClientRect();
  const lin = xa.type === 'log' ? Math.log10(x) : x;
  if (lin < Math.min(...xa.range) || lin > Math.max(...xa.range)) return null;
  return [r.left + xa._offset + xa.l2p(lin), r.top + ya._offset + ya._length / 2];
})($X)"""


async def words(page):
    print('\nwhat the page calls the files it opens')
    got = await evd(page, r"""(() => ({
      overlay: document.querySelector('#dropOverlay .message').textContent.trim(),
      urlTitle: document.getElementById('urlDialogTitle').textContent.trim(),
      sample: document.querySelector('#sampleDataDialog p').textContent.trim(),
      url: document.querySelector('#urlDialog p').textContent.trim(),
      start: [...document.querySelectorAll('#rbStart .rb-start-kinds dt')].map(e => e.textContent)
    }))()""")
    check('the drop overlay', got.get('overlay'), 'Drop files here')
    check('the URL dialog\'s title', got.get('urlTitle'), 'Load a file from a URL')
    check('the sample data', got.get('sample'), 'Runs of made-up numbers, to try the page with: they describe nothing real.')
    check('  which names the kinds of file', got.get('url'), 'The address of the file itself, not of a page that has a link to it. It can be of any kind that opens from the disk: '
          'HDF5, NetCDF, MATLAB, NumPy, CSV, JSON, XML or Ecolego, also packed with gzip or zip.')
    check('and so does the start screen', got.get('start'), ['HDF5', 'NetCDF', 'MATLAB', 'NumPy', 'Tables in text', 'JSON, XML', 'Ecolego', 'Any of these, packed'])


async def names(page):
    print('\nfiles told apart by name')
    got = await evd(page, r"""(() => ({
      diff: ['h5', 'mat', 'fig', 'json', 'xml', 'eas'].map(e => ['results_case1.' + e, 'results_case2.' + e]).map(names => names.map(n => fileTag(n, names))),
      others: [['run1.mat', 'run2.mat'], ['run_1.h5', 'run_2.h5', 'run_10.h5'], ['site_dose_R108.h5', 'site_dose_R109.h5'],
               ['site_old_long_name_A.h5', 'site_newer_long_name_B.h5'], ['a_x_1.h5', 'b_x_2.h5'], ['results.h5', 'results (2).h5'],
               ['mire results.h5', 'mire results (one).h5'], ['results.h5', 'results.mat', 'other.h5'], ['base.h5', 'base_low_sorption.h5'],
               ['low-sorption.h5', 'high-sorption.h5'], ['2024-01-02.h5', '2024-01-03.h5'], ['_.h5', '__.h5'], ['alone.h5']]
        .map(names => names.map(n => fileTag(n, names))),
      urls: ['data.geojson', 'data.mat', 'data.xml', 'data'].map(n => hdf5FileNameFromUrl(new URL('https://example.com/a/' + n)))
    }))()""")
    check('two files of each kind: what tells them apart, without the ending', got.get('diff'), [['case1', 'case2']] * 6)
    check('  in whole words, and never a number alone', got.get('others'), [
        ['run1', 'run2'], ['run_1', 'run_2', 'run_10'], ['R108', 'R109'],
        ['old…A', 'newer…B'], ['a_x_1', 'b_x_2'], ['results', 'results (2)'],
        ['results', 'results (one)'], ['results.h5', 'results.mat', 'other'], ['base', 'base_low_sorption'],
        ['low', 'high'], ['2024-01-02', '2024-01-03'], ['_', '__'], ['alone']])
    check('a file from a URL keeps the ending of a file the page opens; .h5 where it had none',
          got.get('urls'), ['data.geojson', 'data.mat', 'data.xml', 'data.h5'])
    got = await evd(page, "({ stems: ['a.h5', 'a.HDF5', 'a.mat', 'a.json.h5', 'a.log'].map(fileStem) })")
    check('fileStem takes off one ending the page knows', got.get('stems'), ['a', 'a', 'a', 'a.json', 'a.log'])


# A file opened, its tree drawn, a group in it opened, and 450 names searched, where the search
# pauses at each 200: what came of it is left in window.__away
OPEN_AWAY = r"""(() => {
  window.__away = null;
  (async () => {
    const bytes = Uint8Array.from(atob($B64), c => c.charCodeAt(0));
    const name = await ingestHdf5Buffer('away.h5', bytes.buffer);
    await updateTabs(true);
    await expandAndLoadPath(name, '/geo');
    const many = { keys: () => Array.from({ length: 450 }, (_, i) => 'v' + i), get: () => ({ type: 'dataset' }) };
    const found = await asyncFindMatchingPaths(many, /^v44/);
    window.__away = { name, rows: hasTreeItemForPath('/geo/flux', name), found: found.length };
  })().catch(e => { window.__away = String(e && e.stack || e); });
  return true;
})()"""


async def until(page, expr, good, seconds=60):
    """What the expression gives, asked from outside the page until it is good."""
    end = asyncio.get_running_loop().time() + seconds
    while True:
        got = await page.ev(expr)
        if good(got) or asyncio.get_running_loop().time() > end:
            return got
        await asyncio.sleep(0.2)


async def frames(page, bws, b64):
    print('\na group\'s chart in a page given no frame')
    lines = await page.ev(r"""(async () => {
      const raf = window.requestAnimationFrame;
      window.requestAnimationFrame = () => 0;     // as a display gone to sleep: no frame comes
      try {
        __clickGroup('/frames');
        return await __drawn('Sr-90', 10000);
      } finally {
        window.requestAnimationFrame = raf;
      }
    })()""", timeout=60)
    check('the page in view, given no frame: the group\'s chart is drawn', sorted(lines or []), ['Ni-63', 'Sr-90', 'Total'])

    # A tab in front of this one: this one is out of view. It is given no frames then, and its
    # timers come once a second, once a minute or, on a busy computer, not for minutes: here never.
    # What is waited for is asked from outside, for the same reason.
    await page.ev("(() => { window.__paused = null; pause(3600000).then(() => { window.__paused = 'over'; }); })()")
    await bws.send(json.dumps({'id': 50, 'method': 'Target.createTarget', 'params': {'url': 'about:blank'}}))
    front = json.loads(await bws.recv())['result']['targetId']
    try:
        view = await until(page, 'document.visibilityState', lambda got: got == 'hidden', 10)
        check('a tab in front: the page is out of view', view, 'hidden')
        if view != 'hidden':
            print('      (so the checks of a page out of view are left out. Chrome does not tell a page of the tab in front'
                  '\n      while the Mac\'s screen is locked, unless it is started with the switches in README.md.)')
            return
        check('  a pause begun in view, of an hour, is over', await until(page, 'window.__paused', bool, 10), 'over')
        await page.ev("(() => { window.__timer = window.setTimeout; window.setTimeout = () => 0; })()")
        await page.ev("__clickGroup('/hidden')")
        lines = await until(page, '__lines()', lambda got: 'Tc-99' in got)
        check('  and the group\'s chart is drawn while it is, with no timer of the page\'s run', sorted(lines), ['Se-79', 'Tc-99', 'Total'])
        await page.ev(js(OPEN_AWAY, B64=b64), timeout=20)
        got = await until(page, 'window.__away', bool)
        check('  a file opened, its tree drawn, a group in it opened, and names searched', got,
              {'name': 'away.h5', 'rows': True, 'found': 11})
        await page.ev("removeFile('away.h5').then(() => true)", timeout=20)
    finally:
        await page.ev("(() => { if (window.__timer) window.setTimeout = window.__timer; })()")
        await bws.send(json.dumps({'id': 51, 'method': 'Target.closeTarget', 'params': {'targetId': front}}))
        await bws.recv()
        await page.send('Page.bringToFront')
        await asyncio.sleep(1)
    check('the page in view again', await page.ev('document.visibilityState'), 'visible')


async def lower_case(page):
    print('\na group marked time_dependent = \'true\'')
    got = await evd(page, r"""(async () => {
      __clickGroup('/lower');
      const lines = await __drawn('Ra-226', 8000);
      return { group: selectedIsRadionuclidesGroup, lines: lines.slice().sort() };
    })()""", timeout=60)
    check('drawn as a group: its radionuclides and their Total', got, {'group': True, 'lines': ['Ra-226', 'Total', 'U-238']})


async def tooltip(page):
    print('\nthe tooltip of a chart over a background')

    async def show_tip():
        got = await page.ev(r"""(async () => {
          __clickGroup('/background');
          await __drawn('Cs-137', 8000);
          const sel = document.getElementById('backgroundSourceSelect');
          sel.value = [...sel.options].map(o => o.value).find(v => v.endsWith('_phase'));
          sel.dispatchEvent(new Event('change', { bubbles: true }));
          await __wait(2000);
          return sel.value;
        })()""", timeout=60)
        at = await page.ev(js(WHERE, X=5000))
        if at:
            for dx in (-4, 0):
                await page.send('Input.dispatchMouseEvent', {'type': 'mouseMoved', 'x': at[0] + dx, 'y': at[1]})
            await asyncio.sleep(0.1)
        return (got or '').endswith('_phase'), await page.ev('__tip()')

    check('the group over its background: the phase under the pointer is named', await show_tip(), (True, 'Shore'))
    # The pointer stays where it is while another chart takes the place of this one
    got = await evd(page, js(r"""(async () => {
      const items = [{ path: '/geo/flux', fileKey: $NAME }, { path: '/geo/flux2', fileKey: $NAME }];
      multiSelectMode = true; selectedFileKey = null; selectedDatasets = items.slice(); selectedIsRadionuclidesGroup = false;
      EventBus.emit('selection:changed', { mode: 'multi', items });
      const lines = await __drawn('flux2', 8000);
      return { lines: lines.slice().sort(), tip: __tip(), listening: !!document.getElementById('plotlyChart').__bgTooltipHandlers };
    })()""", NAME=NAME), timeout=60)
    check('a chart of several datasets in its place: no tooltip left, nothing listening for one',
          got, {'lines': ['flux', 'flux2'], 'tip': None, 'listening': False})

    check('the group again, the phase named', await show_tip(), (True, 'Shore'))
    got = await evd(page, r"""(async () => {
      selectDataset('/params/kd');
      const t0 = Date.now();
      while (Date.now() - t0 < 8000 && !currentPdfHistogram) await __wait(200);
      await __wait(500);
      return { preview: currentPdfHistogram, tip: __tip(), listening: !!document.getElementById('plotlyChart').__bgTooltipHandlers };
    })()""", timeout=60)
    check('the data preview in its place: no tooltip left, nothing listening', got, {'preview': True, 'tip': None, 'listening': False})

    check('the group again, the phase named', await show_tip(), (True, 'Shore'))
    got = await evd(page, r"""(async () => {
      EventBus.emit('selection:changed', { mode: 'none' });
      await __wait(1500);
      return { tip: __tip(), listening: !!document.getElementById('plotlyChart').__bgTooltipHandlers };
    })()""", timeout=60)
    check('nothing selected, the chart put away: no tooltip left, nothing listening', got, {'tip': None, 'listening': False})
    await page.send('Input.dispatchMouseEvent', {'type': 'mouseMoved', 'x': 5, 'y': 5})


async def tree(page):
    print('\nthe rows of a group, fetched when it is first opened')
    got = await evd(page, r"""(async () => {
      const real = buildTree;
      window.buildTree = async () => { throw new Error('a simulated failure'); };
      try {
        await __toggle('/retry');                 // opened: the fetch fails
      } finally {
        window.buildTree = real;
      }
      const failed = __kids('/retry').textContent.trim();
      await __toggle('/retry');                   // closed
      await __toggle('/retry');                   // opened again
      return { failed, rows: [...__kids('/retry').querySelectorAll('.tree-item')].map(r => r.getAttribute('data-path')) };
    })()""", timeout=60)
    check('a fetch that fails says so', got.get('failed'), '(error: a simulated failure)')
    check('  and the group opened again is fetched again', got.get('rows'), ['/retry/a', '/retry/b'])

    got = await page.ev(r"""(async () => {
      const real = buildTree;
      window.buildTree = async (...a) => { await __wait(1000); return real(...a); };
      try {
        const row = __row('/twice', 'group');
        const first = loadGroupChildren(row, '/twice');
        const second = loadGroupChildren(row, '/twice');
        await second;
        const whenSecondDone = __kids('/twice').querySelectorAll('.tree-item').length;
        await first;
        return whenSecondDone;
      } finally {
        window.buildTree = real;
      }
    })()""", timeout=60)
    check('a second caller while the rows are fetched is answered when they are there', got, 2)


async def union(page):
    print('\nthe union of two files\' trees')
    got = await evd(page, js(r"""(async () => {
      const bytes = loadedFileBuffers[$NAME];
      await ingestHdf5Buffer($NAME2, bytes.slice(0));
      await updateTabs(true);
      document.querySelector('#treeModeContainer button[data-value=union]').click();
      await __wait(2500);
      const before = { mode: getTreeMode(), paths: window._currentIntersectedPaths ? window._currentIntersectedPaths.size : null };
      const real = getUnionPathsAsync;
      window.getUnionPathsAsync = async () => null;
      window._currentIntersectedPaths = new Set(['/stale']);
      try {
        await refreshTreeStructure();
      } finally {
        window.getUnionPathsAsync = real;
      }
      const kept = window._currentIntersectedPaths ? [...window._currentIntersectedPaths] : null;
      await refreshTreeStructure();
      return { before, kept, after: window._currentIntersectedPaths ? window._currentIntersectedPaths.size : null };
    })()""", NAME=NAME, NAME2=NAME2), timeout=90)
    before = got.get('before') or {}
    check('two files in union: its paths are the filter', (before.get('mode'), (before.get('paths') or 0) > 10), ('union', True))
    check('  a union that works out no paths keeps none, not the last tree\'s', got.get('kept', 'no answer'), None)
    check('  worked out again, its paths are back', got.get('after'), before.get('paths'))

    got = await evd(page, r"""(async () => {
      const { FS, File } = window.h5wasm;
      const made = (name, members) => {
        const f = new File('/made.h5', 'w'), group = f.create_group('deep').create_group('below');
        for (const member of members) group.create_dataset({ name: member, data: new Float64Array([1, 2]) });
        f.flush(); f.close();
        const bytes = FS.readFile('/made.h5').slice();
        FS.unlink('/made.h5');
        return new window.File([bytes], name);
      };
      const tree = document.getElementById('tree');
      const out = [];
      for (const lazy of ['never', 'always']) {
        localStorage.setItem('kvot-rb-lazy', lazy);
        for (const names of [['none.h5', 'two.h5'], ['two.h5', 'none.h5']]) {
          await closeFiles(fileOrder.slice());
          await openFiles(names.map(name => made(name, name === 'two.h5' ? ['C-14', 'I-129'] : [])));
          document.querySelector('#treeModeContainer button[data-value=union]').click();
          for (let i = 0; i < 100 && (i < 6 || tree.getAttribute('aria-busy') === 'true' || !findTreeItem('/deep', { root: tree })); i++) await __wait(50);
          await setGroupOpen(findTreeItem('/deep', { root: tree }), true);
          await setGroupOpen(findTreeItem('/deep/below', { root: tree }), true);
          out.push([getTreeMode(), [...findTreeItem('/deep/below', { root: tree }).nextElementSibling.children].map(e => e.dataset.path || e.textContent)]);
        }
      }
      localStorage.removeItem('kvot-rb-lazy');
      return { rows: out };
    })()""", timeout=90)
    check('a group that is empty in one of the files has the other\'s rows, whichever comes first, in memory and read a piece at a time',
          got.get('rows'), [['union', ['/deep/below/C-14', '/deep/below/I-129']]] * 4)


SHEET = r"""(async (name, path) => {
  const blobs = [];
  const realCOU = URL.createObjectURL, realRevoke = URL.revokeObjectURL;
  URL.createObjectURL = (b) => { blobs.push(b); return 'blob:captured'; };
  URL.revokeObjectURL = () => {};
  try {
    await downloadDatasetAsExcel(path, name);
  } finally {
    URL.createObjectURL = realCOU;
    URL.revokeObjectURL = realRevoke;
  }
  if (!blobs.length) return 'no workbook';
  const zip = await JSZip.loadAsync(await blobs[blobs.length - 1].arrayBuffer());
  const shared = [...(await zip.file('xl/sharedStrings.xml').async('string')).matchAll(/<si>([\s\S]*?)<\/si>/g)]
    .map(m => [...m[1].matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map(x => x[1]).join(''));
  // The Data sheet, as rows of the values in their cells
  for (const file of Object.keys(zip.files).filter(n => /^xl\/worksheets\/[^/]+\.xml$/.test(n))) {
    const xml = await zip.file(file).async('string');
    const rows = {};
    for (const m of xml.matchAll(/<c r="([A-Z]+)(\d+)"([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const v = /<v>([\s\S]*?)<\/v>/.exec(m[4] || '');
      if (!v) continue;
      (rows[m[2]] = rows[m[2]] || []).push(/t="s"/.test(m[3]) ? shared[Number(v[1])] : Number(v[1]));
    }
    if ((rows['1'] || [])[0] === 'Data') return Object.keys(rows).map(Number).sort((a, b) => a - b).map(r => rows[r]);
  }
  return 'no Data sheet';
})($NAME, $PATH)"""

CSV = r"""(async (name, path) => {
  const blobs = [];
  const realCOU = URL.createObjectURL, realRevoke = URL.revokeObjectURL;
  URL.createObjectURL = (b) => { blobs.push(b); return 'blob:captured'; };
  URL.revokeObjectURL = () => {};
  try {
    const node = FileService.get(loadedFiles[name], path);
    downloadDatasetAsCSV(node, Array.from(datasetValues(node)), path, name);
  } finally {
    URL.createObjectURL = realCOU;
    URL.revokeObjectURL = realRevoke;
  }
  return blobs.length ? (await blobs[blobs.length - 1].text()).split(/\r?\n/).slice(0, 3) : 'no file';
})($NAME, $PATH)"""


async def exports(page):
    print('\nthe Excel data sheet and the CSV of a dataset, by its index')
    check('a vector under one name kept as a string: the name heads its column',
          await page.ev(js(SHEET, NAME=NAME, PATH='/vector')), [['Data'], ['Cs-137'], [0], [1], [2], [3], [4]])
    check('a column under one name kept as a string: the name heads it',
          await page.ev(js(SHEET, NAME=NAME, PATH='/column')), [['Data'], ['Cs-137'], [0], [1], [2], [3]])
    check('two columns under two names in one string, between commas: a name heads each',
          await page.ev(js(SHEET, NAME=NAME, PATH='/pair')), [['Data'], ['Cs-137', 'I-129'], [0, 1], [2, 3], [4, 5]])
    check('  and the CSV likewise', await page.ev(js(CSV, NAME=NAME, PATH='/pair')), ['Cs-137,I-129', '0,1', '2,3'])
    check('an index that is an empty string names nothing: the CSV begins with the values',
          await page.ev(js(CSV, NAME=NAME, PATH='/blank')), ['0', '1', '2'])
    check('three dimensions under an empty index list: the CSV begins with the values',
          await page.ev(js(CSV, NAME=NAME, PATH='/grid3')), ['0,1,2,3', '4,5,6,7', '8,9,10,11'])
    # Last on its page: before, this never finished, and the page with it
    try:
        rows = await page.ev(js(SHEET, NAME=NAME, PATH='/grid3'), timeout=30)
    except asyncio.TimeoutError:
        rows = 'did not finish in 30 s'
    check('  and the Excel data sheet is its last dimension\'s columns',
          rows, [['Data'], ['Col 1', 'Col 2', 'Col 3', 'Col 4']] + [[4 * i + j for j in range(4)] for i in range(6)])


class Tab:
    """A tab driven over its own connection, which answers what the tab asks
    while an evaluation is still waiting: a reader passes responses to their
    callers and events to a handler of their own."""

    def __init__(self, ws):
        self.ws = ws
        self.n = 0
        self.waiting = {}
        self.on_event = None
        self.reader = asyncio.ensure_future(self._read())

    async def _read(self):
        async for raw in self.ws:
            r = json.loads(raw)
            if 'id' in r and r['id'] in self.waiting:
                self.waiting.pop(r['id']).set_result(r)
            elif 'method' in r and self.on_event:
                asyncio.ensure_future(self.on_event(r['method'], r.get('params', {})))

    async def send(self, method, params=None, timeout=60):
        self.n += 1
        fut = asyncio.get_running_loop().create_future()
        self.waiting[self.n] = fut
        await self.ws.send(json.dumps({'id': self.n, 'method': method, 'params': params or {}}))
        return await asyncio.wait_for(fut, timeout)

    async def ev(self, expr, timeout=60):
        r = await self.send('Runtime.evaluate', {'expression': expr, 'returnByValue': True, 'awaitPromise': True}, timeout)
        res = r.get('result', {})
        if 'exceptionDetails' in res:
            return 'EXCEPTION: ' + str(res['exceptionDetails'].get('exception', {}).get('description', ''))[:300]
        return res.get('result', {}).get('value')


# A file opened as soon as the page's own scripts have run, h5wasm's not yet there: a file
# dropped on the page as soon as it is shown
OPEN_EARLY = r"""(async () => {
  const t0 = performance.now();
  const buffer = await (await fetch('./rb/tests/fixtures/sample-a.h5')).arrayBuffer();
  const there = !!window.h5wasm;
  try {
    const opened = await ingestFileBuffer('sample-a.h5', buffer, 'test-edge-cases');
    return { opened, there, ms: Math.round(performance.now() - t0) };
  } catch (e) {
    return { error: String(e && e.message || e), there, ms: Math.round(performance.now() - t0) };
  }
})()"""


async def held_h5wasm(bws, how, seconds=0):
    """rb.html with its h5wasm script held back: let through `seconds` after the page has been
    asked to open a file ('delay'), however long the page itself took, or failed ('fail')."""
    await bws.send(json.dumps({'id': 60, 'method': 'Target.createTarget', 'params': {'url': 'about:blank'}}))
    tid = json.loads(await bws.recv())['result']['targetId']
    lst = json.load(urllib.request.urlopen(CDP + '/json/list'))
    ws = await websockets.connect([x['webSocketDebuggerUrl'] for x in lst if x['id'] == tid][0], max_size=200 * 1024 * 1024)
    tab = Tab(ws)
    held = []
    asked = asyncio.Event()

    async def on_event(method, params):
        if method != 'Fetch.requestPaused':
            return
        held.append(params['request']['url'])
        try:
            if how == 'delay':
                await asked.wait()
                await asyncio.sleep(seconds)
                await tab.send('Fetch.continueRequest', {'requestId': params['requestId']})
            else:
                await tab.send('Fetch.failRequest', {'requestId': params['requestId'], 'errorReason': 'Failed'})
        except websockets.ConnectionClosed:
            pass    # the script asked for a second time, by the tree's worker, and the tab closed since

    tab.on_event = on_event
    try:
        await tab.send('Network.enable')
        await tab.send('Network.setCacheDisabled', {'cacheDisabled': True})
        await tab.send('Fetch.enable', {'patterns': [{'urlPattern': '*/h5wasm.js*', 'requestStage': 'Request'}]})
        await tab.send('Page.navigate', {'url': HTTP + '/rb.html'})
        # The page parsed, and so every one of its own scripts run; a deferred
        # script, as h5wasm's is, runs only after that, and DOMContentLoaded after it
        for _ in range(400):
            if await tab.ev("document.readyState !== 'loading' && typeof ingestFileBuffer === 'function'") is True:
                break
            await asyncio.sleep(0.05)
        asked.set()
        got = await tab.ev(OPEN_EARLY, timeout=90)
        return got, held
    finally:
        tab.reader.cancel()
        await ws.close()
        await bws.send(json.dumps({'id': 61, 'method': 'Target.closeTarget', 'params': {'targetId': tid}}))
        await bws.recv()


async def h5wasm_late(bws):
    print('\na file opened before h5wasm has arrived')
    got, held = await held_h5wasm(bws, 'delay', 8)
    got = got if isinstance(got, dict) else {'error': got}
    print(f'      (opened {got})')
    check('h5wasm\'s script held back eight seconds', (len(held) >= 1, got.get('there')), (True, False))
    check('  the file waits for it, and opens', (got.get('opened'), got.get('error')), (['sample-a.h5'], None))
    check('  once it has come', got.get('ms', 0) >= 7000)
    got, held = await held_h5wasm(bws, 'fail')
    got = got if isinstance(got, dict) else {'error': got}
    print(f'      (opened {got}; held {held})')
    check('h5wasm\'s script failed', len(held) >= 1)
    check('  the file is refused at once, and says why',
          ('h5wasm' in (got.get('error') or ''), got.get('ms', 99999) < 2500), (True, True))


async def main():
    ver = json.load(urllib.request.urlopen(CDP + '/json/version'))
    b64 = file_b64()
    async with websockets.connect(ver['webSocketDebuggerUrl'], max_size=200 * 1024 * 1024) as bws:
        tid, page = await open_page(bws, settle=7)
        try:
            await words(page)
            await names(page)
            print('\nthe file')
            check('the file built and opened', await page.ev(js(LOAD, B64=b64, NAME=NAME), timeout=60), [NAME])
            await page.ev(HELPERS)
            # Taking a background's tooltip away must not make one: the page as it opens a file has none
            check('  no chart drawn yet, and no tooltip of a background made',
                  await page.ev("document.getElementById('backgroundOverlayTooltip') === null"))
            await frames(page, bws, b64)
            await lower_case(page)
            await tooltip(page)
            await tree(page)
            await union(page)
            errors = [m for kind, m in page.logs if kind in ('error', 'exception') and 'favicon' not in m.lower()
                      and 'a simulated failure' not in m]
            check('no errors in the console', errors, [])
        finally:
            await bws.send(json.dumps({'id': 98, 'method': 'Target.closeTarget', 'params': {'targetId': tid}}))
            await bws.recv()

        # The exports in a page of their own: before, one of them never finished
        tid, page = await open_page(bws, settle=7)
        try:
            print('\nthe file, in a page of its own')
            check('the file built and opened again', await page.ev(js(LOAD, B64=b64, NAME=NAME), timeout=60), [NAME])
            await exports(page)
        finally:
            await bws.send(json.dumps({'id': 99, 'method': 'Target.closeTarget', 'params': {'targetId': tid}}))
            await bws.recv()

        await h5wasm_late(bws)
    print(f'\n{checks - len(failures)} of {checks} checks pass')
    return 1 if failures else 0


if __name__ == '__main__':
    sys.exit(asyncio.run(main()))
