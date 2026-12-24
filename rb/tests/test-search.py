#!/usr/bin/env python3
"""What the tree's search finds, typed into the search box.

A term is searched in the names of the tree, with * for any characters. A term
with a slash is searched in full paths instead, and so is a term with a dot, a
space or a star that no name holds as written. There the star stands for
slashes too: 'vault*mire' finds /biosphere/vault_A/mire as 'vault*/mire' does.
Until 2026-11-24 a star was tried on names alone, and 'Kd*Po' found nothing in
a file whose Po datasets sit in Kd groups, while 'Kd*/Po' found all eleven.

A star term that some name holds stays a name search, for 'Pu*9' is a search
for Pu-239: on full paths it would also find every name with a 9 below a group
whose name holds 'pu' (input_data).

A search also loads the folders its matches are in, at most 200 matches a file
(SEARCH_LOAD_LIMIT; 50 until 2026-11-24). Those used to be found by trying the
term on whole paths too, so the limit went on items the filter then hid --
everything below a match, and every name under a group whose name held the
letters -- and matches further on were never loaded: in a results file 'Pu*9'
showed 5 of its 49 Pu-239 items. The file's names are now asked first, and its
paths only when no name holds the term. A file built in the page has a group
searched first that holds more such items than the limit (250 for 'Pu-239',
500 for 'Pu*9'), and three Pu-239 datasets in folders of their own beyond it.
Another has 250 Pu-239 datasets, each in a folder of its own, of which a
search loads 200.

That search asks the file for a few seconds, and the last part is what may
happen meanwhile. Until 2026-12-22 a word typed while another was being looked
for left the tree showing the earlier word under a box that held the later
one; the box emptied meanwhile had the tree filtered again by the word taken
out; a tree drawn again under a search (a file opened, the order changed) was
not searched again, and showed nothing of what its closed groups hold; and the
"Searching..." ticker stayed on after every search that had loaded a group.
The line under the search box says that the files are being asked while they
are, and not that nothing was found.

Uses the committed fixture sample-a.h5. Start the server and the browser as in
README.md, then

    python3 rb/tests/test-search.py

The last part runs alone when named: python3 rb/tests/test-search.py meanwhile

Exit status is 0 when every check passes.
"""
import asyncio
import json
import sys
import urllib.request

import websockets

from driver import open_page, load_samples

failures = []
checks = 0


def check(label, got, want=True):
    global checks
    checks += 1
    ok = got == want
    print(f'{"ok  " if ok else "FAIL"}  {label}' + ('' if ok else f': {got!r} (expected {want!r})'))
    if not ok:
        failures.append(label)


TOTAL = '/biosphere/vault_A/mire/total'
NUCLIDES = ['Ac-227', 'Cl-36', 'I-129', 'Nb-94', 'Ni-59', 'Ra-226', 'Se-79', 'Th-230', 'U-238']
BELOW_MIRE = sorted(['/biosphere/vault_A/mire', TOTAL] + [f'{TOTAL}/{n}' for n in NUCLIDES])

HELPERS = r"""(() => {
  window.__wait = (ms) => new Promise(r => setTimeout(r, ms));
  // Type a term into the search box as a person does: one input event, then
  // the debounce, the search of the file for groups not yet loaded, and the
  // filter again once they are.
  window.__search = async (term) => {
    const box = document.getElementById('treeSearch');
    box.value = term;
    box.dispatchEvent(new Event('input', { bubbles: true }));
    const t0 = performance.now();
    await __wait(600);
    for (let i = 0; i < 600 && window._searchExpansionState.inProgress; i++) await __wait(100);
    const ms = Math.round(performance.now() - t0);
    await __wait(600);
    const tree = document.getElementById('tree');
    const rows = [...tree.querySelectorAll('.tree-item')];
    return {
      ms,
      pathSearch: isPathSearchTerm(term),
      matches: rows.filter(r => r.classList.contains('search-match')).map(r => r.getAttribute('data-path')).sort(),
      shown: rows.filter(r => !r.classList.contains('search-hidden')).map(r => r.getAttribute('data-path')).sort(),
      marked: Object.fromEntries(rows.filter(r => r.querySelector('.search-highlight'))
        .map(r => [r.getAttribute('data-path'), r.querySelector('.search-highlight').textContent]))
    };
  };
  return true;
})()"""

LIMIT = 200   # SEARCH_LOAD_LIMIT in rb-search.js

# Build a file in the page with h5wasm and open it as the page's only file.
# `body` fills the h5wasm File `w`, with `put(group, name)` for a dataset.
BUILD = r"""(async () => {
  await waitForH5Wasm();
  const { FS, File } = window.h5wasm;
  const path = '/built-' + Date.now() + '.h5';
  const w = new File(path, 'w');
  const data = Float64Array.from([1, 2, 3]);
  const put = (g, name) => g.create_dataset({ name, data, shape: [3], dtype: '<f8' });
  try {
    %s
  } finally {
    w.close();
  }
  loadedFileBuffers[%s] = FS.readFile(path).slice().buffer;
  loadedFiles[%s] = tellsDamage(new File(path, 'r'));
  fileStates[%s] = true;
  if (!fileOrder.includes(%s)) fileOrder.push(%s);
  await updateTabs(true);
  await new Promise(r => setTimeout(r, 1500));
  return fileOrder.slice();
})()"""


def build(name, body):
    n = json.dumps(name)
    return BUILD % (body, n, n, n, n, n)


# Three Pu-239 datasets in folders of their own under a_res, and z_input, which
# the search walks first (it is the last pushed), holding a Pu-239 group of 250
# members and 250 names with a 9 in them, x9000 to x9249. On whole paths
# 'Pu-239' holds for the group's members and 'Pu*9' for all 500 ('pu' in
# z_input); in their own names for none of them. Both are past the limit.
NOISE = build('noise.h5', r"""
    const res = w.create_group('a_res');
    for (const k of ['one', 'two', 'three']) put(res.create_group(k), 'Pu-239');
    const z = w.create_group('z_input');
    const pu = z.create_group('Pu-239');
    for (let i = 0; i < 250; i++) put(pu, 'g' + String(i).padStart(3, '0'));
    const t = z.create_group('tables');
    for (let i = 0; i < 250; i++) put(t, 'x9' + String(i).padStart(3, '0'));""")

PU239 = ['/a_res/one/Pu-239', '/a_res/three/Pu-239', '/a_res/two/Pu-239', '/z_input/Pu-239']

# 250 Pu-239 datasets, each in a folder of its own, f000 to f249 under m.
CAP = build('cap.h5', r"""
    const m = w.create_group('m');
    for (let i = 0; i < 250; i++) put(m.create_group('f' + String(i).padStart(3, '0')), 'Pu-239');""")


async def fresh_search(bws, built, term, unloaded):
    """Build a file on a fresh page and search it, so the search starts on a
    tree with only its top level loaded, as a file just opened has."""
    tid, page = await open_page(bws, settle=7)
    try:
        files = await page.ev(built, timeout=120)
        await page.ev(HELPERS)
        not_loaded = await page.ev(f"!findTreeItem({json.dumps(unloaded)}, {{ root: document.getElementById('tree') }})")
        found = await page.ev(f"__search({json.dumps(term)})", timeout=120)
        return files, not_loaded, found, page.logs[:3]
    finally:
        await bws.send(json.dumps({'id': 98, 'method': 'Target.closeTarget',
                                   'params': {'targetId': tid}}))
        await bws.recv()


# What happens while the files are asked. mean.h5 has cap.h5's 250 matches,
# each in a folder of its own, so a search for Pu-239 is at work for some
# seconds: time for the box to move on, to be emptied, and for the tree to be
# drawn again. It also has 20 datasets named zeta in folders of their own
# under n, which a search for Pu-239 never loads: zeta is found only if the
# file is asked for it.
MEAN = build('mean.h5', r"""
    const m = w.create_group('m');
    for (let i = 0; i < 250; i++) put(m.create_group('f' + String(i).padStart(3, '0')), 'Pu-239');
    const n = w.create_group('n');
    for (let i = 0; i < 20; i++) put(n.create_group('k' + String(i).padStart(2, '0')), 'zeta');""")

MEANWHILE = r"""(() => {
  window.__type = (term) => {
    const box = document.getElementById('treeSearch');
    box.value = term;
    box.dispatchEvent(new Event('input', { bubbles: true }));
  };
  // The debounce, the files asked, the filter after them, and whatever that starts
  window.__settled = async () => {
    await __wait(700);
    for (let round = 0; round < 3; round++) {
      for (let i = 0; i < 600 && window._searchExpansionState.inProgress; i++) await __wait(100);
      await __wait(400);
    }
    return true;
  };
  window.__state = () => {
    const rows = [...document.getElementById('tree').querySelectorAll('.tree-item')];
    const ticker = document.getElementById('fileLoadTicker');
    const count = document.getElementById('treeSearchCount');
    const matches = rows.filter(r => r.classList.contains('search-match')).map(r => r.getAttribute('data-path')).sort();
    return {
      box: document.getElementById('treeSearch').value,
      term: currentSearchTerm,
      matches: matches.length,
      first: matches[0] || null,
      hidden: rows.filter(r => r.classList.contains('search-hidden')).length,
      ticker: !ticker.hidden,
      count: count.hidden ? null : count.textContent,
      atWork: window._searchExpansionState.inProgress,
      loaded: rows.filter(r => /\/Pu-239$/.test(r.getAttribute('data-path'))).length
    };
  };
  // A word typed, and what is done once the files are being asked for it. By the page itself: between two questions put
  // to a browser at work the whole search may have ended. `taken` is how things stood when the tree was filtered for
  // the next word, so that what the first one has brought in since can be told.
  window.__interrupted = async (term, next) => {
    const was = filterTree;
    let taken = null;
    filterTree = (word) => {
      if (word !== term && !taken) taken = { atWork: window._searchExpansionState.inProgress, loaded: __state().loaded };
      return was(word);
    };
    try {
      __type(term);
      for (let i = 0; i < 1200 && !window._searchExpansionState.inProgress; i++) await __wait(25);
      const { atWork, loaded } = __state();
      await next();
      await __settled();
      return { ...__state(), before: { atWork, loaded }, taken };
    } finally { filterTree = was; }
  };
  return true;
})()"""


async def meanwhile(bws):
    """A search that is at work for a while, and what is done to it meanwhile."""
    note = f'{LIMIT} found; there may be more in groups not opened'

    async def mean_page():
        tid, page = await open_page(bws, settle=7)
        await page.ev(MEAN, timeout=120)
        await page.ev(HELPERS)
        await page.ev(MEANWHILE)
        return tid, page

    async def close(tid):
        await bws.send(json.dumps({'id': 98, 'method': 'Target.closeTarget', 'params': {'targetId': tid}}))
        await bws.recv()

    async def working(page, secs=30.0):
        """The page's state once the files are being asked. Waited for, and not read after a fixed time: on a
        machine at work the box's own wait and the first filtering take as long as they take."""
        waited = 0.0
        while True:
            state = await page.ev('__state()')
            if state['atWork'] or waited >= secs:
                return state
            await asyncio.sleep(0.1)
            waited += 0.1

    logs = []

    # One search, from its start to its end; then the same word again, and the tree drawn again
    tid, page = await mean_page()
    try:
        await page.ev("__type('Pu-239')")
        early = await working(page)
        check('while the files are asked the line under the box says so, and not that nothing was found',
              (early['atWork'], early['ticker'], early['count']), (True, True, 'Looking in the files…'))
        await page.ev('__settled()', timeout=180)
        done = await page.ev('__state()')
        check('a search that is done has put its ticker away', (done['atWork'], done['ticker']), (False, False))
        check('  and says what it found, and that there may be more', (done['matches'], done['count']), (LIMIT, note))

        await page.ev("__type('')")
        await page.ev('__settled()', timeout=180)
        empty = await page.ev('__state()')
        check('the box emptied shows every row, and no line under it',
              (empty['hidden'], empty['matches'], empty['count'], empty['ticker']), (0, 0, None, False))
        await page.ev("__type('Pu-239')")
        await page.ev('__settled()', timeout=180)
        again = await page.ev('__state()')
        check('the same word typed again finds the same, and still says there may be more',
              (again['matches'], again['count'], again['ticker']), (LIMIT, note, False))

        await page.ev('updateTabs(true)', timeout=120)
        await asyncio.sleep(0.3)
        await page.ev('__settled()', timeout=180)
        redrawn = await page.ev('__state()')
        check('a tree drawn again under a search is searched again',
              (redrawn['box'], redrawn['matches'], redrawn['count'], redrawn['ticker']), ('Pu-239', LIMIT, note, False))

        # (the folders are in the tree by now: the file is asked, and has nothing to add)
        # (every text the line is given from here on, also one that the next replaces within the same step)
        await page.ev("""(() => { window.__said = [];
          new MutationObserver((records) => { for (const r of records) for (const n of r.addedNodes) window.__said.push(n.textContent); })
            .observe(document.getElementById('treeSearchCount'), { childList: true }); })()""")
        await page.ev("__type('f24')")
        await page.ev('__settled()', timeout=180)
        known = await page.ev('__state()')
        check('a word whose items are all in the tree says how many, once the file has been asked',
              (known['matches'], known['first'], known['count'], known['ticker']), (10, '/m/f240', '10 found', False))
        check('  and while the file was asked, how many it had found so far and that it was looking',
              [t for t in await page.ev('window.__said') if 'looking' in t][:1], ['10 found; looking in the files…'])
        logs += page.logs[:3]
    finally:
        await close(tid)

    # The box moves on while the files are asked
    tid, page = await mean_page()
    try:
        moved = await page.ev("__interrupted('Pu-239', () => __type('zeta'))", timeout=240)
        check('a word typed while another is being looked for is the one the tree shows, and the file is asked for it',
              (moved['before']['atWork'], moved['box'], moved['term'], moved['matches'], moved['first'], moved['count'], moved['ticker']),
              (True, 'zeta', 'zeta', 20, '/n/k00/zeta', '20 found', False))
        # (the one group it was loading then may still come)
        check('  and from then on the file is no longer asked for the first word',
              (moved['taken']['atWork'], moved['taken']['loaded'] < LIMIT, moved['loaded'] - moved['taken']['loaded'] <= 1), (True, True, True))
        logs += page.logs[:3]
    finally:
        await close(tid)

    # The box emptied while the files are asked
    tid, page = await mean_page()
    try:
        cleared = await page.ev("__interrupted('Pu-239', () => document.getElementById('clearSearch').click())", timeout=240)
        check('the box emptied while a word is being looked for leaves the tree unfiltered',
              (cleared['before']['atWork'], cleared['box'], cleared['term'], cleared['hidden'], cleared['matches'], cleared['count'], cleared['ticker']),
              (True, '', '', 0, 0, None, False))
        check('  and from then on the file is no longer asked for it',
              (cleared['taken']['atWork'], cleared['taken']['loaded'] < LIMIT, cleared['loaded'] - cleared['taken']['loaded'] <= 1), (True, True, True))
        await page.ev("__type('Pu-239')")
        await page.ev('__settled()', timeout=180)
        back = await page.ev('__state()')
        check('  and the word typed again is looked for from its start',
              (back['matches'], back['count'], back['ticker']), (LIMIT, note, False))
        logs += page.logs[:3]
    finally:
        await close(tid)

    # The tree drawn again while the files are asked
    tid, page = await mean_page()
    try:
        drawn = await page.ev("__interrupted('Pu-239', async () => { await updateTabs(true); await __wait(300); })", timeout=240)
        check('the tree drawn again while a word is being looked for is searched from its start',
              (drawn['before']['atWork'], drawn['box'], drawn['matches'], drawn['count'], drawn['ticker']), (True, 'Pu-239', LIMIT, note, False))
        logs += page.logs[:3]
    finally:
        await close(tid)

    # The box moves on and comes back within one step of the search: two words filtered for in one task, the second
    # of them the word being looked for
    tid, page = await mean_page()
    try:
        back = await page.ev("__interrupted('Pu-239', () => { filterTree('zeta'); filterTree('Pu-239'); })", timeout=240)
        check('a word left and typed again while it is being looked for is looked for to its end',
              (back['before']['atWork'], back['before']['loaded'] < LIMIT, back['term'], back['matches'], back['count'], back['ticker']),
              (True, True, 'Pu-239', LIMIT, note, False))
        logs += page.logs[:3]
    finally:
        await close(tid)

    check('no console errors in those pages', logs, [])


async def noise_session(bws):
    out = {'logs': []}
    for term in ('Pu-239', 'Pu*9', 'input*x902'):
        out['files'], out['loaded'], out[term], logs = await fresh_search(bws, NOISE, term, '/a_res/one')
        out['logs'] += logs
    return out


def result():
    print(f'\n{checks - len(failures)} of {checks} checks passed')
    if failures:
        print('failed: ' + ', '.join(failures))
    return 1 if failures else 0


async def main():
    if sys.argv[1:] not in ([], ['meanwhile']):
        sys.exit('the one part that runs alone is called meanwhile')
    ver = json.load(urllib.request.urlopen('http://127.0.0.1:9222/json/version'))
    async with websockets.connect(ver['webSocketDebuggerUrl'],
                                  max_size=200 * 1024 * 1024) as bws:
        if sys.argv[1:] == ['meanwhile']:
            await meanwhile(bws)
            return result()
        tid, page = await open_page(bws, settle=7)
        try:
            check('sample-a.h5 loads', await load_samples(page, ['sample-a.h5']), ['sample-a.h5'])
            await page.ev(HELPERS)
            await asyncio.sleep(1)
            check('the folders below the top are not loaded yet',
                  await page.ev(f"!findTreeItem({json.dumps(TOTAL)}, {{ root: document.getElementById('tree') }})"), True)

            # --- a star where a slash is --------------------------------------
            star = await page.ev("__search('vault*mire')", timeout=60)
            check('a star term no name holds is searched in full paths', star['pathSearch'], True)
            check('  so vault*mire finds the mire group and all below it, loaded for it',
                  star['matches'], BELOW_MIRE)
            slash = await page.ev("__search('vault*/mire')", timeout=60)
            check('  as vault*/mire does', star['matches'], slash['matches'])
            check('  and shows the same rows', star['shown'], slash['shown'])
            check('the mire group\'s name marks what follows the star, as with the slash',
                  (star['marked'].get('/biosphere/vault_A/mire'), slash['marked'].get('/biosphere/vault_A/mire')),
                  ('mire', 'mire'))
            check('  and the folders above it are shown unmarked',
                  [p for p in ('/', '/biosphere', '/biosphere/vault_A') if p in star['marked']], [])
            check('  though shown', all(p in star['shown'] for p in ('/biosphere', '/biosphere/vault_A')), True)

            # --- a star within a name -----------------------------------------
            name = await page.ev("__search('e*9')", timeout=60)
            check('a star term a name holds stays a name search', name['pathSearch'], False)
            check('  e*9 finds Se-79 alone, not I-129 or Ni-59 below biosphere',
                  name['matches'], [f'{TOTAL}/Se-79'])
            check('  and marks the term in it', name['marked'], {f'{TOTAL}/Se-79': 'e-79'})

            ra = await page.ev("__search('Ra*6')", timeout=60)
            check('Ra*6 finds Ra-226', (ra['pathSearch'], ra['matches']), (False, [f'{TOTAL}/Ra-226']))

            # --- what has not moved -------------------------------------------
            plain = await page.ev("__search('mire')", timeout=60)
            check('a plain term finds names only', (plain['pathSearch'], plain['matches']),
                  (False, ['/biosphere/vault_A/mire']))
            dot = await page.ev("__search('mire.total')", timeout=60)
            check('a dot no name holds is a slash', (dot['pathSearch'], dot['matches']),
                  (True, sorted([TOTAL] + [f'{TOTAL}/{n}' for n in NUCLIDES])))
            none = await page.ev("__search('vault*zzz')", timeout=60)
            check('a star term nothing holds finds nothing', (none['pathSearch'], none['matches']), (True, []))
            cleared = await page.ev("__search('')", timeout=60)
            check('clearing the search shows every row again',
                  (cleared['matches'], await page.ev("document.querySelectorAll('#tree .tree-item.search-hidden').length")),
                  ([], 0))

            check('no console errors throughout', page.logs[:3], [])
        finally:
            await bws.send(json.dumps({'id': 98, 'method': 'Target.closeTarget',
                                       'params': {'targetId': tid}}))
            await bws.recv()

        # --- the matches a file a search loads -----------------------------
        noise = await noise_session(bws)
        check('a file built in the page opens, its folders not loaded', (noise['files'], noise['loaded']),
              (['noise.h5'], True))
        check('Pu-239 finds all four, past the 250 members of the first Pu-239 group',
              noise['Pu-239']['matches'], PU239)
        check('Pu*9 finds the same four, past 500 items whose paths alone hold it',
              (noise['Pu*9']['pathSearch'], noise['Pu*9']['matches']), (False, PU239))
        check('  and marks each Pu-239', set(noise['Pu*9']['marked'].values()), {'Pu-239'})
        check('a star term no name holds still finds its paths: input*x902',
              (noise['input*x902']['pathSearch'], noise['input*x902']['matches']),
              (True, [f'/z_input/tables/x902{i}' for i in range(10)]))

        files, loaded, cap, logs = await fresh_search(bws, CAP, 'Pu-239', '/m/f000')
        check(f'250 matches, each in a folder of its own: the search loads {LIMIT}',
              (files, loaded, len(cap['matches'])), (['cap.h5'], True, LIMIT))
        check('  all of them Pu-239 datasets in their folders',
              all(p.startswith('/m/f') and p.endswith('/Pu-239') for p in cap['matches']), True)
        print(f'      ({len(cap["matches"])} folders loaded in {cap["ms"] / 1000:.1f} s)')
        check('no console errors in those pages', noise['logs'] + logs, [])

        # --- while the files are asked --------------------------------------
        await meanwhile(bws)

    return result()


sys.exit(asyncio.run(main()))
