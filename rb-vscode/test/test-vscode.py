#!/usr/bin/env python3
"""The Data Browser extension in a real VS Code: what the site does not have.

characterise-vscode.py shows the page behaves inside VS Code as it does on
the site. This covers what is the extension's own:

  * opening: read whole, read lazily (the extension host's reader), a file
    past 2 GiB, a compressed one both ways, an empty one, and a file dropped
    into the page, which the page's own worker reads;
  * the webview frame: workers, the CDN copies, the policy (nothing blocked,
    nothing logged), VS Code's theme followed as it changes;
  * the files bar: no site header above it, the files' boxes from its left,
    Add Files, the light/dark toggle and the ? for Help at its right end; the
    toggle's choice kept in hdf5Browser.theme, followed by every view, and
    undone by toggling back; Help under the bar and down to the window's
    foot, where the site has its footer;
  * the start screen, which a view has while its file is on its way and once
    its last file is closed: Add Files, and none of the site's other ways in;
  * the kinds of file: HDF5 under other names, and NetCDF, MATLAB, NumPy and
    CSV, which are read whole whatever readLazily says;
  * what needs VS Code's dialogs: Save (CSV and Excel from the chart's Export
    menu, presets, the tree's selection as HDF5, which its right-click menu
    offers here beside the row's own lines and without Send; the chart as a
    PNG and as an SVG from its right-click menu; a dataset's values as CSV
    from their table) and Add Files; and the preset name, asked in the page
    since prompt() shows nothing here;
  * Open Together with two files of the same name, and a file rewritten on
    disk being read again;
  * an Ecolego assessment (.eas): read whole whatever readLazily says, opened
    as a file for each run, the runs asked for in the page, taken by Add Files
    and Open Together, rewritten on disk opening the same runs again without
    asking, and a run saved as the HDF5 file it was opened as;
  * the channel: the page cannot reach a file by a token it was not given.

A big file is made with h5py when it is installed (a hole, so it costs no
disk); without h5py those checks are skipped and say so.

    python3 rb-vscode/test/test-vscode.py

RB_VSCODE_EXE names a VS Code to use; otherwise @vscode/test-electron
downloads one (npm install in rb-vscode first). Exit status 0 when every
check passes.
"""
import asyncio
import json
import os
import shutil
import struct
import subprocess
import sys
import tempfile
import zipfile

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from vscode_driver import VSCode  # noqa: E402

FIXTURES = os.path.join(HERE, '..', '..', 'rb', 'tests', 'fixtures')
# The site's writers of Ecolego assessments (rb/tests/eas_fixtures.py).
sys.path.insert(0, os.path.join(HERE, '..', '..', 'rb', 'tests'))
from eas_fixtures import TIMES, expected, old_e5, runs_e6  # noqa: E402
GROUP = '/biosphere/vault_A/mire/total'

# Where the files bar's parts stand, in px: no site header above it, the first
# box at its left, and at its right end Add Files, then the light/dark toggle,
# then the ? for Help.
BAR = """(() => {
  const el = document.getElementById('rbBar'), bar = el.getBoundingClientRect();
  const inner = bar.right - parseFloat(getComputedStyle(el).paddingRight);
  const box = sel => document.querySelector(sel).getBoundingClientRect();
  return {
    site: ['body > header', 'body > footer', '#kvotmap', '#rbBar .rb-homelink', '#rbFull', '#rbOpenMenu']
      .filter(s => document.querySelector(s)),
    top: +bar.top.toFixed(1),
    boxStart: +(box('.file-tab').left - bar.left).toFixed(1),
    addBeforeToggle: +(box('.rb-theme-toggle').left - box('.rb-vscode-add').right).toFixed(1),
    toggleBeforeHelp: +(box('#rbHelp').left - box('.rb-theme-toggle').right).toFixed(1),
    helpInset: +(inner - box('#rbHelp').right).toFixed(1)
  };
})()"""

# What the start screen has, when it is shown.
START = """(() => {
  const el = document.getElementById('rbStart'), shown = e => !!e && e.getClientRects().length > 0 && e.checkVisibility();
  return {
    shown: shown(el), waits: shown(document.getElementById('rbExpected')) ? document.getElementById('rbExpected').textContent : '',
    title: shown(document.getElementById('rbStartTitle')) ? document.getElementById('rbStartTitle').textContent : '',
    ways: [...el.querySelectorAll('button')].filter(shown).map(b => b.textContent),
    kinds: [...el.querySelectorAll('.rb-start-kinds dt')].filter(shown).length
  };
})()"""

failures = []
checks = 0


def check(label, got, want=True):
    global checks
    checks += 1
    ok = got == want
    print(f'{"ok  " if ok else "FAIL"}  {label}' + ('' if ok else f': {got!r} (expected {want!r})'))
    if not ok:
        failures.append(label)


def fixture(name):
    return os.path.abspath(os.path.join(FIXTURES, name))


def numpy_array(values):
    """A .npy file of these numbers."""
    head = "{'descr': '<f8', 'fortran_order': False, 'shape': (%d,), }" % len(values)
    head += ' ' * (-(10 + len(head) + 1) % 64) + '\n'
    return b'\x93NUMPY\x01\x00' + struct.pack('<H', len(head)) + head.encode() + struct.pack('<%dd' % len(values), *values)


def netcdf_classic(values):
    """A NetCDF file of the format before HDF5, with one variable, depth."""
    name = struct.pack('>i', 5) + b'depth\0\0\0'
    head = b'CDF\x01' + struct.pack('>i', 0)
    head += struct.pack('>ii', 10, 1) + name + struct.pack('>i', len(values))    # its dimension
    head += struct.pack('>ii', 0, 0)                                             # no attributes of the file's own
    head += struct.pack('>ii', 11, 1) + name + struct.pack('>ii', 1, 0) + struct.pack('>ii', 0, 0)
    head += struct.pack('>ii', 6, 8 * len(values))
    return head + struct.pack('>i', len(head) + 4) + struct.pack('>%dd' % len(values), *values)


def make_big(path):
    """A file past 2 GiB whose objects sit past 2 GiB, as a hole: nearly no disk."""
    try:
        import h5py
        import numpy as np
    except ImportError:
        return False
    fid = h5py.h5f.create(path.encode(), h5py.h5f.ACC_TRUNC)
    dcpl = h5py.h5p.create(h5py.h5p.DATASET_CREATE)
    dcpl.set_alloc_time(h5py.h5d.ALLOC_TIME_EARLY)
    dcpl.set_fill_time(h5py.h5d.FILL_TIME_NEVER)
    h5py.h5d.create(fid, b'hole', h5py.h5t.IEEE_F64LE, h5py.h5s.create_simple((300_000_000,)), dcpl=dcpl)
    with h5py.File(fid) as f:
        t = np.logspace(0, 4, 50)
        f.create_dataset('time', data=t).attrs['unit'] = 'years'
        f.create_group('bio').create_dataset('Cs-137', data=t / 100, compression='lzf', chunks=(25,))
    return True


async def wait_for(page, expr, want, seconds=10):
    got = None
    for _ in range(int(seconds / 0.2)):
        got = await page.ev(expr)
        if got == want:
            break
        await asyncio.sleep(0.2)
    return got


async def setting_becomes(vs, key, want, seconds=10):
    got = None
    for _ in range(int(seconds / 0.2)):
        got = vs.command('getSetting', section='hdf5Browser', key=key)
        if got == want:
            break
        await asyncio.sleep(0.2)
    return got


async def opened(vs, since, what, timeout=180):
    return vs.wait_event(lambda e: e['type'] == 'status' and e.get('kind') == 'opened', timeout, what, since=since)


async def main():
    work = tempfile.mkdtemp(prefix='rbv-files-')
    vs = VSCode().start()
    page = None
    try:
        # --- a file read whole ---------------------------------------------
        m = vs.mark()
        vs.command('open', paths=[fixture('sample-a.h5')])
        st = await opened(vs, m, 'sample-a.h5 to open')
        check('a small file opens, read whole', st['opened'], [{'name': 'sample-a.h5', 'mode': 'whole'}])
        page = await vs.page()
        s = await page.ev("""(() => ({
          buttons: [...document.querySelectorAll('#rbBar button')].map(b => b.textContent.trim()).filter(Boolean),
          theme: document.documentElement.getAttribute('data-theme'),
          workers: Object.keys(window.KVOT_VSCODE_WORKER_SOURCES).sort()
        }))()""")
        check('the files bar has Add Files and no URL, Sample Data or VS Code (the site\'s download of this extension)',
              'Add Files' in s['buttons'] and not any('URL' in b or 'Sample' in b or 'VS Code' in b for b in s['buttons']))
        check('the page is drawn in VS Code\'s theme (dark)', s['theme'], 'dark')
        await page.ev("(async () => { await expandAndLoadPath('sample-a.h5', %s); findTreeItem(%s, { extra: '.group' }).click();"
                      " await new Promise(r => setTimeout(r, 3500)); return true; })()" % (json.dumps(GROUP), json.dumps(GROUP)))
        traces = await page.ev("(document.getElementById('plotlyChart').data || []).length")
        check('a radionuclide group draws its chart', traces >= 9)

        # --- saving goes through VS Code -----------------------------------
        async def export(text):
            """A line of the menu under the chart's Export button, as a reader chooses it."""
            return await page.ev("""((text) => {
              document.getElementById('chartExport').click();
              const line = [...document.querySelectorAll('button.rb-tree-menu-item')].find(b => b.textContent === text);
              if (line) line.click();
              return !!line;
            })(%s)""" % json.dumps(text))

        m = vs.mark()
        await export('Download the data as CSV')
        saved = vs.wait_event(lambda e: e['type'] == 'saved', 30, 'the CSV to be saved', since=m)
        with open(saved['path']) as fh:
            head = fh.read(200)
        check('the chart\'s data as CSV are saved by the extension', (os.path.basename(saved['path']).endswith('.csv'), head.startswith('Series,X,Y')), (True, True))
        m = vs.mark()
        await export('Download the data and the chart as Excel')
        saved = vs.wait_event(lambda e: e['type'] == 'saved', 30, 'the workbook to be saved', since=m)
        with zipfile.ZipFile(saved['path']) as z:
            check('  and as Excel too: a workbook with the chart in it',
                  (saved['path'].endswith('.xlsx'), 'xl/charts/chart1.xml' in z.namelist()), (True, True))
        m = vs.mark()
        # The chart as Python, and its dialog's Download. (Copy is not tried: in a real VS Code
        # it would put the script on the clipboard of the machine the test runs on.)
        await export('Python for this chart…')
        await wait_for(page, "document.getElementById('pythonDialog').style.display !== 'none' && !!document.getElementById('pythonCode').textContent", True)
        want = await page.ev("(document.getElementById('pythonDownload').click(), pyChartScript(document.getElementById('plotlyChart')).code)")
        saved = vs.wait_event(lambda e: e['type'] == 'saved', 30, 'the script to be saved', since=m)
        with open(saved['path'], encoding='utf-8') as fh:
            check('  and the chart as Python, from the dialog that shows it',
                  (saved['path'].endswith('.py'), fh.read() == want), (True, True))
        await page.ev("closePythonDialog(); true")
        m = vs.mark()
        await page.ev("exportPresets(); true")
        saved = vs.wait_event(lambda e: e['type'] == 'saved', 30, 'the presets to be saved', since=m)
        with open(saved['path']) as fh:
            check('  and the presets, as JSON', isinstance(json.load(fh), list))

        # --- the tree's menu: Save as HDF5 and the row's own lines (no smui here to send to) ---
        menu = await page.ev("""(() => {
          const row = findTreeItem(%s, { extra: '.group' });
          const r = row.getBoundingClientRect();
          row.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: r.left + 30, clientY: r.top + r.height / 2 }));
          const m = document.querySelector('.rb-tree-menu');
          return m ? [...m.querySelectorAll('button.rb-tree-menu-item')].map(b => b.textContent) : null;
        })()""" % json.dumps(GROUP))
        check("the tree's right-click menu saves, and has the row's own lines; it does not send (there is no User Interface for statsmodels here)",
              menu, ['Save as HDF5…', 'Copy the path', 'Open every group below', 'Close every group below'])
        m = vs.mark()
        await page.ev("""(async () => {
          [...document.querySelectorAll('button.rb-tree-menu-item')].find(b => b.textContent === 'Save as HDF5…').click();
          await new Promise(r => setTimeout(r, 500));
          // (values drawn from distributions are asked for first: the 1,000 the histogram draws)
          const ok = document.querySelector('.rb-sample-ask .url-btn-load');
          if (ok) ok.click();
          return true;
        })()""")
        saved = vs.wait_event(lambda e: e['type'] == 'saved', 60, 'the selection to be saved as HDF5', since=m)
        with open(saved['path'], 'rb') as fh:
            head = fh.read(8)
        check('  and saves the selection through VS Code, as an HDF5 file named after the group',
              (os.path.basename(saved['path']), head), ('sample-a total.h5', b'\x89HDF\r\n\x1a\n'))
        try:
            import h5py
            import numpy
        except ImportError:
            h5py = None
            print('skip  what the saved selection holds: h5py is not installed')
        if h5py:
            with h5py.File(saved['path'], 'r') as f, h5py.File(fixture('sample-a.h5'), 'r') as src:
                members = sorted(k for k in src[GROUP] if isinstance(src[GROUP][k], h5py.Dataset))
                got = sorted(k for k in f[GROUP] if isinstance(f[GROUP][k], h5py.Dataset))
                scales = {f[GROUP][k].dims[0][0].name for k in got if len(f[GROUP][k].dims[0])}
                same = all(numpy.array_equal(f[GROUP][k][()], src[GROUP][k][()], equal_nan=True) for k in got)
            check('  holding the group\'s series as they are, on /time', (got, scales, same), (members, {'/time'}, True))

        # --- the chart's menu saves through VS Code -------------------------
        async def chart_line(text):
            return await page.ev("""(async (text) => {
              const chart = document.getElementById('plotlyChart'), r = chart.getBoundingClientRect();
              chart.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, button: 2, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 }));
              await new Promise(r => setTimeout(r, 300));
              const lines = [...document.querySelectorAll('button.rb-tree-menu-item')];
              const line = lines.find(b => b.textContent === text);
              if (line) line.click(); else document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
              return lines.map(b => b.textContent);
            })(%s)""" % json.dumps(text))

        m = vs.mark()
        lines = await chart_line('Save as PNG')
        check("a right-click on the chart has its menu: the chart copied or saved as a picture, its data, its Python, and a line to compare with",
              lines, ['Copy the chart', 'Save as PNG', 'Save as SVG', 'Download the data as CSV', 'Download the data and the chart as Excel', 'Python for this chart…', 'Reference line…'])
        saved = vs.wait_event(lambda e: e['type'] == 'saved', 60, 'the picture to be saved', since=m)
        with open(saved['path'], 'rb') as fh:
            head = fh.read(24)
        check('  Save as PNG is saved by the extension: a picture of 2400 by 1600 dots',
              (saved['path'].endswith('.png'), head[:8], int.from_bytes(head[16:20], 'big'), int.from_bytes(head[20:24], 'big')),
              (True, b'\x89PNG\r\n\x1a\n', 2400, 1600))
        m = vs.mark()
        await chart_line('Save as SVG')
        saved = vs.wait_event(lambda e: e['type'] == 'saved', 60, 'the drawing to be saved', since=m)
        with open(saved['path'], encoding='utf-8') as fh:
            drawing = fh.read()
        check('  and Save as SVG: a drawing', (saved['path'].endswith('.svg'), drawing.lstrip().startswith('<svg'), '</svg>' in drawing), (True, True, True))

        # --- a dataset's values: their table, and the whole of them as CSV ---
        went = await page.ev("""(async (path) => {
          const row = await goToTreeItem(path, 'sample-a.h5');
          for (let i = 0; i < 100 && !document.querySelector('#info .rb-values'); i++) await new Promise(r => setTimeout(r, 100));
          const name = document.querySelector('#info .rb-values .rb-values-name');
          return [!!row, name ? name.textContent : null, document.querySelectorAll('#info .rb-values tbody td[data-row]').length > 0];
        })(%s)""" % json.dumps(GROUP + '/Cl-36'))
        check('a dataset selected shows its values as a table', went, [True, 'Values (60 × 12)', True])
        m = vs.mark()
        await page.ev("document.querySelector('#info .rb-values .info-btn-csv:not(.rb-values-copy)').click(); true")
        saved = vs.wait_event(lambda e: e['type'] == 'saved', 60, 'the values to be saved', since=m)
        with open(saved['path'], encoding='utf-8') as fh:
            rows = [line for line in fh.read().split('\n') if line]
        check('  Download CSV is saved by the extension, every row of it', (saved['path'].endswith('.csv'), len(rows) >= 60), (True, True))

        # --- Help: under the files bar, and down to the window's foot ---------
        helped = await page.ev("""(async () => {
          document.getElementById('rbHelp').click();
          await new Promise(r => setTimeout(r, 400));
          const p = document.getElementById('rbHelpPanel');
          if (!p || p.hidden) return null;
          const r = p.getBoundingClientRect(), bar = document.getElementById('rbBar').getBoundingClientRect();
          const out = { under: Math.round(r.top - bar.bottom) >= 0, toFoot: Math.round(innerHeight - r.bottom), atRight: Math.round(innerWidth - r.right),
            expanded: document.getElementById('rbHelp').getAttribute('aria-expanded'),
            sections: [...p.querySelectorAll('.help-topic h4')].map(h => h.textContent),
            others: p.querySelectorAll('.rb-site-only').length, own: [...p.querySelectorAll('.rb-vscode-only')].filter(l => l.getClientRects().length).length };
          document.getElementById('rbHelp').click();
          await new Promise(r => setTimeout(r, 300));
          out.closed = p.hidden;
          return out;
        })()""")
        check('the ? opens Help beside the page, under the files bar and down to the window\'s foot, and closes it', helped and
              [helped['under'], helped['toFoot'], helped['atRight'], helped['expanded'], 'Keyboard' in helped['sections'], helped['closed']],
              [True, 0, 0, 'true', True, True])
        check('  with the lines that are for the extension, and none that are the site\'s alone', (helped['others'], helped['own']), (0, 2))

        # (the group again, which the steps below go on from)
        await page.ev("(async () => { findTreeItem(%s, { extra: '.group' }).click(); await new Promise(r => setTimeout(r, 3500)); return true; })()" % json.dumps(GROUP))

        # --- the preset name is asked in the page ---------------------------
        await page.ev("saveCurrentAsPreset(); true")
        await page.ev("new Promise(r => setTimeout(r, 300))")
        check('Save preset asks in the page (prompt() shows nothing in a webview)',
              await page.ev("!!document.querySelector('.rb-ask input')"))
        await page.ev("(() => { const i = document.querySelector('.rb-ask input'); i.value = 'In VS Code';"
                      " document.querySelector('.rb-ask .url-btn-load').click(); return true; })()")
        check('  and saves it', await page.ev("loadPresets().some(p => p.name === 'In VS Code')"))

        # --- VS Code's theme, followed --------------------------------------
        vs.command('setting', section='workbench', key='colorTheme', value='Default Light Modern')
        theme = None
        for _ in range(50):
            theme = await page.ev("document.documentElement.getAttribute('data-theme')")
            if theme == 'light':
                break
            await asyncio.sleep(0.2)
        check('switching VS Code to a light theme switches the page', theme, 'light')
        vs.command('setting', section='workbench', key='colorTheme', value='Default Dark Modern')
        await wait_for(page, "document.documentElement.getAttribute('data-theme')", 'dark')

        # --- the files bar: at the top, with none of the site's chrome --------
        h = await page.ev(BAR)
        check('no site header, footer or map, and no kvot mark, full window or Open menu in the bar', h['site'], [])
        check('  so the files bar is at the top, the first box at its left', (h['top'] <= 1, h['boxStart'] <= 17), (True, True))
        check('Add Files at the bar\'s right end, then the light/dark toggle, then the ? for Help at its edge',
              (0 <= h['addBeforeToggle'] <= 12, 0 <= h['toggleBeforeHelp'] <= 12, h['helpInset'] <= 1), (True, True, True))

        # --- the light/dark toggle: kept in the setting ----------------------
        await page.ev("document.querySelector('.rb-theme-toggle').click(); true")
        theme = await wait_for(page, "document.documentElement.getAttribute('data-theme')", 'light')
        check('the toggle switches the page to light', theme, 'light')
        check('  and keeps it in hdf5Browser.theme', await setting_becomes(vs, 'theme', 'light'), 'light')
        check('  and the chart is redrawn light (rb recolours on data-theme)',
              await wait_for(page, "document.getElementById('plotlyChart').layout.plot_bgcolor", '#ffffff'), '#ffffff')
        await page.ev("document.querySelector('.rb-theme-toggle').click(); true")
        theme = await wait_for(page, "document.documentElement.getAttribute('data-theme')", 'dark')
        check('toggling back to VS Code\'s own theme follows VS Code again (auto)',
              (theme, await setting_becomes(vs, 'theme', 'auto')), ('dark', 'auto'))

        # --- Add Files: VS Code's open dialog, answered by the test ---------
        vs.command('nextPick', paths=[fixture('sample-b.h5')])
        m = vs.mark()
        await page.ev("document.querySelector('.rb-vscode-add').click(); true")
        st = await opened(vs, m, 'the added file')
        check('Add Files adds the chosen file to this view', (st['why'], [f['name'] for f in st['opened']]), ('added', ['sample-b.h5']))
        check('  next to the first', await page.ev("fileOrder.slice()"), ['sample-a.h5', 'sample-b.h5'])

        # --- a file dropped into the page: the page's own lazy worker -------
        r = await page.ev("""(async () => {
          localStorage.setItem('kvot-rb-lazy', 'always');
          try {
            const file = new File([loadedFileBuffers['sample-a.h5']], 'dropped.h5');
            await ingestHdf5Lazy(file, 'test');
            const st = loadedFiles['dropped.h5'].__lazy;
            await st.ensureGroup('/'); await st.ensureValues(['/time']);
            return { paths: st.paths.length, time: Array.from(loadedFiles['dropped.h5'].get('time').value.slice(0, 2)) };
          } finally { localStorage.removeItem('kvot-rb-lazy'); }
        })()""")
        check('a file dropped in the page is read by the page\'s worker', isinstance(r, dict) and r['paths'] == 17 and len(r['time']) == 2, True)

        # --- the start screen: the last file closed, and Add Files from there ---
        check('no start screen while files are open', (await page.ev(START))['shown'], False)
        await page.ev("(async () => { for (const key of fileOrder.slice()) await closeFileBox(key); return true; })()")
        s = await wait_for(page, START, {'shown': True, 'waits': '', 'title': 'No file is open here', 'ways': ['Add Files', 'More in Help'], 'kinds': 8})
        check('the last file closed, the view says so, with Add Files and none of the site\'s other ways in', s,
              {'shown': True, 'waits': '', 'title': 'No file is open here', 'ways': ['Add Files', 'More in Help'], 'kinds': 8})
        vs.command('nextPick', paths=[fixture('sample-b.h5')])
        await page.ev("document.querySelector('.rb-start-choose').click(); true")
        check('  which opens one there, that was open in this view before', await wait_for(page, "fileOrder.slice()", ['sample-b.h5']), ['sample-b.h5'])
        vs.command('nextPick', paths=[fixture('sample-b.h5')])
        await page.ev("document.querySelector('.rb-vscode-add').click(); true")
        said = "(document.querySelector('#failureBanner.show .failure-banner-text') || {}).textContent || ''"
        check('  and chosen once more, it is said to be open', (await wait_for(page, said, 'sample-b.h5 is open already.'), await page.ev("fileOrder.slice()")),
              ('sample-b.h5 is open already.', ['sample-b.h5']))

        # --- the channel ------------------------------------------------------
        r = await page.ev("KvotVscodeHost.lazy('not-a-token', 'open', {}).then(() => 'answered', e => e.message)")
        check('a token this view was not given reaches nothing', r, 'that file is not open in this view')
        await page.close()
        page = None

        # --- read lazily: the extension host's reader -----------------------
        vs.command('setting', section='hdf5Browser', key='readLazily', value='always')
        m = vs.mark()
        vs.command('open', paths=[fixture('lzf.h5')], own=True)   # its own view; test-drop.py covers where files go
        st = await opened(vs, m, 'lzf.h5 to open lazily')
        check('with readLazily always, a file is read by the reader', st['opened'], [{'name': 'lzf.h5', 'mode': 'lazy'}])
        page = await vs.page()
        x = await page.ev("(async () => { const st = loadedFiles['lzf.h5'].__lazy; await st.ensureGroup('/'); await st.ensureValues(['/x']);"
                          " return Array.from(loadedFiles['lzf.h5'].get('x').value.slice(0, 4)); })()")
        check('  and LZF data is decoded there (the plugin, in Node)', x, [0, 0.5, 1, 1.5])
        r = await page.ev("loadedFiles['lzf.h5'].__lazy.call('values', { fid: 999, paths: ['/x'] }).then(() => 'answered', e => e.message)")
        check('  and answers only for what it opened for this view (a handle it never gave)', r, 'that file is not open in this view')
        r = await page.ev("loadedFiles['lzf.h5'].__lazy.call('unlink', { fid: 1 }).then(() => 'answered', e => e.message)")
        check('  and only the questions the page asks', r, 'unknown command unlink')
        r = await page.ev("loadedFiles['lzf.h5'].__lazy.call('part', { fid: loadedFiles['lzf.h5'].__lazy.fid, path: '/x', ranges: [[2, 8, 3]] }).then(v => Array.from(v), e => e.message)")
        check('  a part of a dataset among them', r, [1, 2.5])

        # --- the other kinds of file: read whole, but for HDF5 under another name ---
        kinds = os.path.join(work, 'kinds')
        os.makedirs(kinds)
        shutil.copy(fixture('lzf.h5'), os.path.join(kinds, 'scan.nxs'))
        shutil.copy(fixture('matlab-v7.mat'), os.path.join(kinds, 'model.mat'))
        for name, data in (('depth.npy', numpy_array([1.5, 2.5, 4.0])), ('depth.nc', netcdf_classic([1.5, 2.5, 4.0])),
                           ('lake.csv', b'time,depth\n0,1.5\n1,2.5\n2,4\n')):
            with open(os.path.join(kinds, name), 'wb') as fh:
                fh.write(data)
        for name, mode, path, want in (('depth.npy', 'whole', '/depth', [1.5, 2.5, 4]), ('depth.nc', 'whole', '/depth', [1.5, 2.5, 4]),
                                       ('model.mat', 'whole', None, None), ('scan.nxs', 'lazy', None, None)):
            m = vs.mark()
            vs.command('open', paths=[os.path.join(kinds, name)], own=True)
            st = await opened(vs, m, f'{name} to open')
            other = await vs.page_for(name)
            got = await other.ev("Array.from(loadedFiles[%s].get(%s).value)" % (json.dumps(name), json.dumps(path))) if path else None
            check(f'{name} opens, read {"a piece at a time" if mode == "lazy" else "whole"}', (st['opened'], got), ([{'name': name, 'mode': mode}], want))
            await other.close()
        m = vs.mark()
        vs.command('together', paths=[os.path.join(kinds, 'lake.csv')])
        st = await opened(vs, m, 'lake.csv to open')
        other = await vs.page_for('lake.csv')
        check('a table in text too, chosen in the Explorer\'s menu', (st['opened'], await other.ev("Array.from(loadedFiles['lake.csv'].get('/depth').value)")),
              ([{'name': 'lake.csv', 'mode': 'whole'}], [1.5, 2.5, 4]))
        await other.close()

        # The toggle in one view switches every view (the first one is still open).
        first = await vs.page_for('sample-b.h5')
        await page.ev("document.querySelector('.rb-theme-toggle').click(); true")
        check('the toggle in one view switches the others too',
              await wait_for(first, "document.documentElement.getAttribute('data-theme')", 'light'), 'light')
        await first.close()
        await page.close()
        page = None

        vs.command('setting', section='hdf5Browser', key='readLazily', value='never')
        m = vs.mark()
        vs.command('together', paths=[fixture('lzf.h5'), fixture('sample-a.h5')])
        # lzf.h5 is open already, lazily, in its own view: Open Together adds sample-a.h5 to it.
        st = await opened(vs, m, 'sample-a.h5 to be added')
        check('Open Together on an open file adds the rest to its view', [f['name'] for f in st['opened']], ['sample-a.h5'])
        vs.command('closeAll')

        lzf_copy = os.path.join(work, 'copy', 'lzf.h5')
        os.makedirs(os.path.dirname(lzf_copy))
        shutil.copy(fixture('lzf.h5'), lzf_copy)
        m = vs.mark()
        vs.command('open', paths=[lzf_copy])
        st = await opened(vs, m, 'lzf.h5 to open whole')
        page = await vs.page()
        x = await page.ev("(async () => { await rbPrepareSelection({ mode: 'single', path: '/x' });"
                          " return Array.from(loadedFiles['lzf.h5'].get('x').value.slice(0, 4)); })()")
        check('read whole, LZF data is decoded in the page (the plugin through the CDN copy)', (st['opened'][0]['mode'], x), ('whole', [0, 0.5, 1, 1.5]))
        check('a view opened later starts in the chosen theme', await page.ev("document.documentElement.getAttribute('data-theme')"), 'light')
        vs.command('setting', section='hdf5Browser', key='theme', value='auto')
        check('  and setting it back to auto gives VS Code\'s theme again',
              await wait_for(page, "document.documentElement.getAttribute('data-theme')", 'dark'), 'dark')
        await page.close()
        page = None

        # --- two files of the same name, and a rewrite on disk --------------
        for run, src in (('run1', 'sample-a.h5'), ('run2', 'sample-b.h5')):
            os.makedirs(os.path.join(work, run))
            shutil.copy(fixture(src), os.path.join(work, run, 'results.h5'))
        m = vs.mark()
        vs.command('together', paths=[os.path.join(work, 'run1', 'results.h5'), os.path.join(work, 'run2', 'results.h5')])
        vs.wait_event(lambda e: e['type'] == 'status' and any(f['name'] == 'results (run2).h5' for f in e.get('opened', [])),
                      180, 'both results.h5 to open', since=m)
        page = await vs.page()
        check('two results.h5 from two runs are told apart by folder', await page.ev("fileOrder.slice()"), ['results.h5', 'results (run2).h5'])
        m = vs.mark()
        shutil.copy(fixture('sample-b.h5'), os.path.join(work, 'run1', 'results.h5'))
        st = vs.wait_event(lambda e: e['type'] == 'status' and e.get('why') == 'changed', 60, 'the rewritten file to be read again', since=m)
        check('a file rewritten on disk is read again', [f['name'] for f in st['opened']], ['results.h5'])
        # (closed in the page: rewritten together with one that is open, whose coming says that both have been seen to)
        await page.ev("closeFileBox('results.h5').then(() => true)")
        m = vs.mark()
        shutil.copy(fixture('sample-a.h5'), os.path.join(work, 'run1', 'results.h5'))
        await asyncio.sleep(0.3)
        shutil.copy(fixture('sample-a.h5'), os.path.join(work, 'run2', 'results.h5'))
        st = vs.wait_event(lambda e: e['type'] == 'status' and e.get('why') == 'changed', 60, 'the rewritten files to be seen to', since=m)
        check('  but one closed here is not, nor offered back as it was',
              ([f['name'] for f in st['opened']], await page.ev("[fileOrder.slice(), document.getElementById('rbUndo').hidden]")),
              (['results (run2).h5'], [['results (run2).h5'], True]))
        await page.close()
        page = None

        # --- an empty file ----------------------------------------------------
        empty = os.path.join(work, 'empty.h5')
        open(empty, 'wb').close()
        m = vs.mark()
        vs.command('open', paths=[empty], own=True)
        e = vs.wait_event(lambda e: e['type'] == 'failed', 60, 'the empty file to be refused', since=m)
        check('an empty file is refused with a reason', e['message'], 'empty.h5 is empty.')
        page = await vs.page()
        s = await wait_for(page, "(%s).waits" % START, '')
        check('  and nothing is waited for: the view has Add Files', (s, (await page.ev(START))['title']), ('', 'No file is open here'))
        await page.close()
        page = None

        # --- past 2 GiB, lazily without being asked ---------------------------
        big = os.path.join(work, 'big.h5')
        vs.command('setting', section='hdf5Browser', key='readLazily', value='auto')
        if make_big(big):
            m = vs.mark()
            vs.command('open', paths=[big], own=True)
            st = await opened(vs, m, 'the big file to open')
            page = await vs.page()
            r = await page.ev("(async () => { const st = loadedFiles['big.h5'].__lazy; await st.ensureGroup('/bio'); await st.ensureValues(['/bio/Cs-137']);"
                              " return { time: Array.from(loadedFiles['big.h5'].get('time').value.slice(0, 2)),"
                              " cs: Array.from(loadedFiles['big.h5'].get('bio').get('Cs-137').value.slice(0, 2)) }; })()")
            check(f'a {os.path.getsize(big) / 2**30:.1f} GiB file opens lazily without being asked', st['opened'], [{'name': 'big.h5', 'mode': 'lazy'}])
            check('  and its objects past 2 GiB read right', r, {'time': [1, 1.2067926406393286], 'cs': [0.01, 0.012067926406393285]})
            await page.close()
            page = None
        else:
            print('skip  the big file: h5py is not installed')

        # --- an Ecolego assessment: a file for each run it keeps --------------
        one = os.path.join(work, 'old-e5.eas')
        two = os.path.join(work, 'runs-e6.eas')
        with open(one, 'wb') as fh:
            fh.write(old_e5())
        with open(two, 'wb') as fh:
            fh.write(runs_e6())
        vs.command('setting', section='hdf5Browser', key='readLazily', value='always')
        m = vs.mark()
        vs.command('open', paths=[one], own=True)
        st = await opened(vs, m, 'old-e5.eas to open')
        check('an Ecolego assessment opens, read whole even with readLazily always',
              st['opened'], [{'name': 'old-e5.eas', 'mode': 'whole'}])
        page = await vs.page_for('old-e5.eas')
        r = await page.ev("""(() => { const f = loadedFiles['old-e5.eas'];
            return { files: fileOrder.slice(), source: f.get('/').attrs.source.value,
                     cell: Array.from(f.get('/Bio/Dose_Crops/Roots/I-129').value) }; })()""")
        check('  as an HDF5 file of its one run, each cell where Ecolego 5 put it', r,
              {'files': ['old-e5.eas'], 'source': 'Ecolego 5.0', 'cell': expected(3, [3, 2], [1, 1], TIMES)})
        vs.command('setting', section='hdf5Browser', key='readLazily', value='auto')

        vs.command('nextPick', paths=[two])
        m = vs.mark()
        await page.ev("document.querySelector('.rb-vscode-add').click(); true")
        check('Add Files takes an assessment too, and one of two runs asks which in the page',
              await wait_for(page, "!!document.querySelector('.rb-ask')", True, 60), True)
        await page.ev("""(() => { document.querySelector('.rb-ask .rb-ask-all input').click();
            document.querySelectorAll('.rb-ask .sample-data-item input')[2].click();
            document.querySelector('.rb-ask .url-btn-load').click(); return true; })()""")
        await opened(vs, m, 'runs-e6.eas to open')
        check('  the run picked is a file tab beside the first', await page.ev("fileOrder.slice()"),
              ['old-e5.eas', 'runs-e6.eas · Base case'])

        m = vs.mark()
        with open(two, 'wb') as fh:
            fh.write(runs_e6())
        vs.wait_event(lambda e: e['type'] == 'status' and e.get('why') == 'changed', 60, 'the rewritten assessment', since=m)
        await asyncio.sleep(0.5)
        check('rewritten on disk, it opens the same run again, without asking',
              await page.ev("({ asked: !!document.querySelector('.rb-ask'), files: fileOrder.slice() })"),
              {'asked': False, 'files': ['old-e5.eas', 'runs-e6.eas · Base case']})

        m = vs.mark()
        await page.ev("saveOpenedRun('runs-e6.eas · Base case'); true")
        saved = vs.wait_event(lambda e: e['type'] == 'saved', 30, 'the run to be saved as HDF5', since=m)
        with open(saved['path'], 'rb') as fh:
            head = fh.read(8)
        size = await page.ev("loadedFileBuffers['runs-e6.eas · Base case'].byteLength")
        check('a run is saved as the HDF5 file it was opened as',
              (os.path.basename(saved['path']), head, os.path.getsize(saved['path']) == size),
              ('runs-e6 - Base case.h5', b'\x89HDF\r\n\x1a\n', True))

        m = vs.mark()
        vs.command('together', paths=[one, fixture('sample-a.h5')])
        st = await opened(vs, m, 'sample-a.h5 to be added beside the assessment')
        check('Open Together takes an assessment as its first file', [f['name'] for f in st['opened']], ['sample-a.h5'])
        await page.close()
        page = None

        # --- nothing blocked, nothing logged ------------------------------------
        # The empty file's refusal is the one error the pages should have reported.
        logs = [e['text'] for e in vs.events if e['type'] == 'log']
        check('the empty file\'s refusal was reported in its page', any('empty.h5 is empty.' in t for t in logs))
        check('nothing else was blocked by the policy or logged as an error',
              [t[:200] for t in logs if 'empty.h5 is empty.' not in t], [])

        # --- the files replaced under a running extension -------------------
        # As a .vsix of the same version installed over the running one does:
        # the extension keeps its build, the page gets the new files.
        subprocess.run(['node', 'build.mjs'], cwd=os.path.dirname(os.path.dirname(os.path.abspath(__file__))),
                       check=True, capture_output=True)
        m = vs.mark()
        vs.command('open', paths=[fixture('sample-b.h5')], own=True)
        await opened(vs, m, 'sample-b.h5 to open')
        page = await vs.page_for('sample-b.h5')
        bar = ''
        for _ in range(50):
            bar = await page.ev("(document.querySelector('.rb-vscode-stale') || {}).textContent || ''")
            if bar:
                break
            await asyncio.sleep(0.2)
        vs.read_events()
        check('a page from files newer than the extension serving it says to reload the window',
              'Reload Window' in (bar or ''), True)
        check('  and tells the extension\'s log', any('reload the window' in e['text'] for e in vs.events[m:] if e['type'] == 'log'))
    finally:
        if page:
            await page.close()
        vs.stop()
        shutil.rmtree(work, ignore_errors=True)

    print(f'\n{checks - len(failures)} of {checks} checks passed')
    if failures:
        print('failed: ' + ', '.join(failures))
    return 1 if failures else 0


if __name__ == '__main__':
    sys.exit(asyncio.run(main()))
