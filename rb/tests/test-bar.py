#!/usr/bin/env python3
"""The files bar: the files open, a box each, Open, and the full window.

Above the two panels, since 2026-11-24, in place of the tabs and buttons that
hung from the site's header:

    a box a file      its tick puts the file in the tree and the charts; its
                      number is its place among the ticked ones (1 is drawn
                      with full lines in a chart of several files, the others
                      thinner); a drag or Alt with an arrow moves it; × or
                      Delete closes it, and the keyboard goes to the next box
    the right end     Open, a menu of the ways in: files on this computer, a
                      URL, Google Drive (when configured), the sample data, and
                      the VS Code extension; with no file open the hint before
                      it reads on into it. Then the full window: the page
                      without the site's header and footer, the kvot mark then
                      going home and the light/dark switch beside the button;
                      kept in localStorage kvot.rb.full and put on by the
                      page's head before the first paint
    ∅ ∩ ∪             not in the bar since 2026-12-01: at the right of the
                      tree's heading, for two files ticked or more, the signs
                      drawn (IBM Plex has none of them, and browsers took each
                      from a font of their own, in sizes of their own)
    many files        the boxes wrap to more rows, and the kvot mark and the
                      right end stay on the first (they slid down to the
                      middle of the rows until they were set at the top)
    what is done      while files are read and the tree is drawn: beside Open,
                      over the boxes where they reach so far, with how far it
                      is where that is known; nothing moves for it, and on a
                      phone it has the boxes' room (it once left them none)

Clicks and keys are real ones, sent with CDP's Input domain, since what is
tested is what the browser does with them: a label that ticks its box, a key
on a focused tick. A drag is not: SortableJS moves the box with the browser's
own drag and drop, which CDP's mouse does not start, so its end is played by
moving the box in the list and calling the end it was given.

Uses the committed fixtures sample-a.h5 and sample-b.h5. Start the server and
the browser as in README.md, then

    python3 rb/tests/test-bar.py

Exit status is 0 when every check passes.
"""
import asyncio
import json
import sys
import urllib.request

import websockets

from driver import open_page, load_again, load_samples

failures = []
checks = 0


def check(label, got, want=True):
    global checks
    checks += 1
    ok = got == want
    print(f'{"ok  " if ok else "FAIL"}  {label}' + ('' if ok else f': {got!r} (expected {want!r})'))
    if not ok:
        failures.append(label)


A, B = 'sample-a.h5', 'sample-b.h5'

# Every box, in order: its file, tick, number, class, and whether it is drawn.
BOXES = r"""[...document.querySelectorAll('#fileTabs .file-tab')].map(b => [b.dataset.file,
  b.querySelector('.file-tab-check').checked, b.querySelector('.file-tab-order').textContent,
  b.classList.contains('enabled') ? 'enabled' : 'disabled'])"""

# What has the keyboard: a box's tick or ×, Open, or something else.
FOCUS = r"""(() => { const e = document.activeElement, b = e && e.closest('.file-tab');
  return b ? [b.dataset.file, e.classList.contains('file-tab-close') ? 'close' : 'tick'] : (e && e.id) || e.tagName; })()"""

CENTER = r"""((sel) => { const e = document.querySelector(sel); if (!e) return null;
  const r = e.getBoundingClientRect(); return r.width ? [r.left + r.width / 2, r.top + r.height / 2] : null; })(%s)"""

FULL = r"""(() => { const h = document.querySelector('body > header'), f = document.querySelector('body > footer'),
  b = document.getElementById('rbFull'), shown = (s) => { const e = document.querySelector(s); return !!e && getComputedStyle(e).display !== 'none'; };
  return { on: document.documentElement.classList.contains('rb-full'), header: getComputedStyle(h).display,
    footer: getComputedStyle(f).display, barTop: Math.round(document.getElementById('rbBar').getBoundingClientRect().top),
    mark: shown('#rbBar .rb-homelink'), theme: shown('#rbBar .theme-toggle'),
    corners: [...b.querySelectorAll('path')].map(p => getComputedStyle(p).display),
    pressed: b.getAttribute('aria-pressed'), key: localStorage.getItem('kvot.rb.full'),
    panelsEnd: Math.round(document.getElementById('leftPanel').getBoundingClientRect().bottom) }; })()"""

# With the boxes on more than one row: where the bar's other parts stand
# against the first row, in px (0: level with its top, or its middle for the mark).
TOPS = r"""(() => { const r = (s) => document.querySelector(s).getBoundingClientRect();
  const boxes = [...document.querySelectorAll('#fileTabs .file-tab')].map(b => b.getBoundingClientRect());
  const first = boxes[0], m = r('#rbBar .rb-homelink');
  return { rows: new Set(boxes.map(b => Math.round(b.top))).size, open: Math.round(r('#rbOpen').top - first.top),
    full: Math.round(r('#rbFull').top - first.top),
    mark: m.height ? Math.round(m.top + m.height / 2 - (first.top + first.height / 2)) : null }; })()"""

# The bar's right end, in px: the gap from the hint to Open (when the hint
# shows), from Open to Help's ? and from that to the corners, and the corners'
# inset from the bar's inner edge.
END = r"""(() => { const r = (s) => document.querySelector(s).getBoundingClientRect(), bar = document.getElementById('rbBar');
  const inner = bar.getBoundingClientRect().right - parseFloat(getComputedStyle(bar).paddingRight), hint = r('.rb-files-hint');
  return { hintToOpen: hint.width ? Math.round(r('#rbOpen').left - hint.right) : null,
    openToHelp: Math.round(r('#rbHelp').left - r('#rbOpen').right), helpToCorners: Math.round(r('#rbFull').left - r('#rbHelp').right),
    cornersInset: Math.round(inner - r('#rbFull').right) }; })()"""

# ∅ ∩ ∪ at the tree's heading: where the pill stands against the heading and
# the ≠ after it, and that against the panel's inner edge; its height, and each
# sign's size and place in its button, in px (centres; a button's own box,
# inside its dividing border).
PILL = r"""(() => { const r = (e) => e.getBoundingClientRect(), mid = (b) => b.top + b.height / 2;
  const pill = document.getElementById('treeModeContainer'), heading = pill.parentElement, h3 = heading.querySelector(':scope > h3');
  if (!h3) return { inHeading: false, in: heading.className };
  const panel = document.getElementById('leftPanel'), cs = getComputedStyle(panel);
  const inner = r(panel).right - parseFloat(cs.borderRightWidth) - parseFloat(cs.paddingRight);
  const buttons = [...pill.querySelectorAll('button')], icons = buttons.map((b) => r(b.querySelector('svg')));
  const inside = (b, i) => { const o = r(b); return [o.left + b.clientLeft + b.clientWidth / 2 - (i.left + i.width / 2),
    o.top + b.clientTop + b.clientHeight / 2 - mid(i)].map((d) => +d.toFixed(2)); };
  return { inHeading: heading.matches('#leftPanel > .panel-heading') && heading.firstElementChild === h3,
    toCompare: +(r(document.getElementById('compareBtn')).left - r(pill).right).toFixed(2),
    rightInset: +(inner - r(document.getElementById('compareBtn')).right).toFixed(2), height: +r(pill).height.toFixed(2),
    onHeading: +(mid(r(pill)) - mid(r(h3))).toFixed(2), row: +r(heading).height.toFixed(2),
    signs: icons.map((i) => [+i.width.toFixed(2), +i.height.toFixed(2)]), offsets: buttons.map((b, k) => inside(b, icons[k])),
    typed: buttons.map((b) => b.textContent.trim()).join(''), names: buttons.map((b) => b.getAttribute('aria-label')) }; })()"""

# The tree's heading and the tree's top, to see that the pill moves nothing.
ROW = r"""[document.querySelector('#leftPanel .panel-heading').getBoundingClientRect().height,
  document.getElementById('tree').getBoundingClientRect().top].map((v) => +v.toFixed(2))"""

# Files enough to wrap the boxes: copies of sample-a.h5 under longer names.
MANY = r"""(async () => { const { FS, File } = window.h5wasm; const names = [];
  for (let i = 1; i <= %d; i++) { const n = 'run-' + String(i).padStart(2, '0') + '-of-the-assessment.h5'; names.push(n);
    loadedFileBuffers[n] = loadedFileBuffers['sample-a.h5']; const p = '/many-' + n;
    FS.writeFile(p, new Uint8Array(loadedFileBuffers[n])); loadedFiles[n] = tellsDamage(new File(p, 'r'));
    fileStates[n] = true; if (!fileOrder.includes(n)) fileOrder.push(n); }
  await updateTabs(true); await new Promise(r => setTimeout(r, 1500)); return names; })()"""

# What is being done, said with a text and a share in per cent, or null: whether
# the bar and the boxes are where they were without it, and how it stands.
DOING = r"""((text, percent) => {
  const r = (e) => e.getBoundingClientRect(), bar = document.getElementById('rbBar'), el = document.getElementById('fileLoadTicker');
  const words = el.querySelector('.ticker-text'), track = el.querySelector('.ticker-progress'), fill = track.firstElementChild;
  const places = () => [r(bar).height, ...[...document.querySelectorAll('#fileTabs .file-tab')].flatMap(b => [r(b).left, r(b).top])].map(Math.round).join();
  const before = places();
  fill.style.transition = 'none';
  setTicker(text, percent);
  const spinner = getComputedStyle(el.querySelector('.spinner')), range = document.createRange();
  range.selectNodeContents(words);
  const out = { still: places() === before, toOpen: Math.round(r(document.getElementById('rbOpen')).left - r(el).right), height: Math.round(r(el).height),
    lines: new Set([...range.getClientRects()].map(q => Math.round(q.top))).size, turns: spinner.borderTopColor !== spinner.borderLeftColor,
    share: r(track).width ? Math.round(100 * r(fill).width / r(track).width) : null,
    seen: r(fill).height >= 3 && getComputedStyle(fill).backgroundColor !== getComputedStyle(track).backgroundColor,
    inside: r(el).left >= r(bar).left && r(document.getElementById('rbFull')).right <= innerWidth };
  hideFileLoadTicker();
  fill.style.transition = '';
  return out; })(%s, %s)"""

# The site's message banner (kvot-errors.js): where it stands against the bar.
BANNER = r"""(async () => { showFailureBanner('A message from the page', 'info');
  await new Promise(r => setTimeout(r, 100));
  const b = document.getElementById('failureBanner').getBoundingClientRect(), bar = document.getElementById('rbBar').getBoundingClientRect();
  hideFailureBanner(); return [b.top >= bar.bottom, Math.round(b.top - bar.bottom)]; })()"""

# The page's state when the parser puts rb-tabs.js in: before the page's own
# script has run (the button is not marked pressed yet), so only the head can
# have put it in the full window. The parser runs a microtask checkpoint
# before it runs a script, so this record comes first.
EARLY = r"""new MutationObserver((records, observer) => {
  if (window.rbEarly || !document.querySelector('script[src*="rb-tabs.js"]')) return;
  const h = document.querySelector('body > header'), b = document.getElementById('rbFull');
  window.rbEarly = { full: document.documentElement.classList.contains('rb-full'),
    header: h ? getComputedStyle(h).display : null,
    barTop: Math.round(document.getElementById('rbBar').getBoundingClientRect().top),
    corners: [...b.querySelectorAll('path')].map((p) => getComputedStyle(p).display),
    pressed: b.getAttribute('aria-pressed') };
  observer.disconnect();
}).observe(document, { childList: true, subtree: true });"""


async def main():
    ver = json.load(urllib.request.urlopen('http://127.0.0.1:9222/json/version'))
    async with websockets.connect(ver['webSocketDebuggerUrl'], max_size=200 * 1024 * 1024) as bws:
        tid, page = await open_page(bws, settle=7)
        # (what another run opened, and one that was stopped left listed under Open)
        await page.ev('forgetAllRecent()')

        async def click_at(x, y):
            for kind in ('mousePressed', 'mouseReleased'):
                await page.send('Input.dispatchMouseEvent', {'type': kind, 'x': x, 'y': y, 'button': 'left', 'clickCount': 1})

        async def click(selector):
            pos = await page.ev(CENTER % json.dumps(selector))
            if not pos:
                raise RuntimeError(f'nothing to click at {selector}')
            await click_at(*pos)
            await asyncio.sleep(0.4)

        async def key(name, code, vk, modifiers=0, text=None):
            down = {'type': 'keyDown' if text else 'rawKeyDown', 'key': name, 'code': code,
                    'windowsVirtualKeyCode': vk, 'modifiers': modifiers}
            if text:
                down['text'] = text
            await page.send('Input.dispatchKeyEvent', down)
            await page.send('Input.dispatchKeyEvent', {'type': 'keyUp', 'key': name, 'code': code,
                                                      'windowsVirtualKeyCode': vk, 'modifiers': modifiers})
            await asyncio.sleep(0.5)

        async def settle():
            # toggleFileState redraws the boxes after a short pause (scheduleUpdateTabs)
            await asyncio.sleep(1.2)

        def box(name, part=''):
            return f'#fileTabs .file-tab[data-file="{name}"] {part}'.strip()

        try:
            await page.ev("localStorage.removeItem('kvot.rb.full'); true")

            # --- no file open ---------------------------------------------
            empty = await page.ev(r"""(() => { const hint = document.querySelector('.rb-files-hint');
              return [document.querySelectorAll('#fileTabs .file-tab').length, getComputedStyle(hint).display !== 'none',
                hint.textContent.trim(), document.getElementById('rbOpen').textContent.trim(),
                getComputedStyle(document.querySelector('body > header')).display,
                getComputedStyle(document.getElementById('treeModeContainer')).display]; })()""")
            check('with no file the bar says how to open one, beside Open',
                  empty, [0, True, 'No files open: drop them on the page, or', 'Open', 'grid', 'none'])
            check('  the hint, Open, Help and the corners at the bar\'s right end, Open 8px from either side, the corners at its edge',
                  await page.ev(END), {'hintToOpen': 8, 'openToHelp': 8, 'helpToCorners': 4, 'cornersInset': 0})
            check('  while a file is read the hint is away: what is being done is said there',
                  await page.ev("(() => { const shown = () => getComputedStyle(document.querySelector('.rb-files-hint')).display !== 'none'; setTicker('Loading…', null); const during = shown(); hideFileLoadTicker(); return [during, shown()]; })()"),
                  [False, True])
            check('and nothing is left in the site\'s header but its name',
                  await page.ev("[...document.querySelectorAll('body > header button, body > header #fileTabs')].length"), 0)

            # --- boxes ------------------------------------------------------
            await load_samples(page, [A, B])
            await asyncio.sleep(2)
            check('a file opened is a box, ticked and numbered in order',
                  await page.ev(BOXES), [[A, True, '1', 'enabled'], [B, True, '2', 'enabled']])
            check('  with ∅ ∩ ∪ for two files ticked',
                  await page.ev("getComputedStyle(document.getElementById('treeModeContainer')).display !== 'none'"), True)
            pill = await page.ev(PILL)
            if not (isinstance(pill, dict) and pill.get('inHeading')):
                # not in the heading (or not measured): every check of its place and size fails, the count kept
                print(f'      the pill: {pill!r}')
                pill = {'inHeading': False, 'rightInset': 99, 'height': 0, 'onHeading': 99, 'row': 0,
                        'signs': None, 'offsets': [[99, 99]], 'typed': None, 'names': None}
            near = lambda v, want=0, tol=0.5: abs(v - want) <= tol
            check('  at the right of the tree\'s heading: after File Structure, with ≠ after it at the panel\'s inner edge',
                  (pill['inHeading'], near(pill['toCompare'], 8), near(pill['rightInset'])), (True, True, True))
            check('  22px high, as lin/log, centred on the heading, whose row it fills',
                  (near(pill['height'], 22), near(pill['onHeading']), near(pill['row'], 22)), (True, True, True))
            check('  the three signs drawn, not typed, each 12px square', (pill['typed'], pill['signs']), ('', [[12, 12]] * 3))
            check('  each in the middle of its button', all(near(d) for o in pill['offsets'] for d in o), True)
            check('  and named for a screen reader', pill['names'], ['Separated', 'Intersect', 'Union'])
            row_two = await page.ev(ROW)
            check('the bar\'s right end has no hint with files open: Open, Help, then the corners',
                  await page.ev(END), {'hintToOpen': None, 'openToHelp': 8, 'helpToCorners': 4, 'cornersInset': 0})
            check('  and the hint gone', await page.ev("getComputedStyle(document.querySelector('.rb-files-hint')).display"), 'none')
            check('the site\'s message banner stands under the bar, not over its boxes and Open', await page.ev(BANNER), [True, 8])

            theme = await page.ev("document.documentElement.getAttribute('data-theme')")
            for look in ('light', 'dark'):
                await page.ev(f"document.documentElement.setAttribute('data-theme', '{look}')")
                check(f'what is being done, {look}: beside Open on one line, the boxes where they were, two fifths of it done, and it turns',
                      await page.ev(DOING % ("'2/5 — results.h5'", 40)),
                      {'still': True, 'toOpen': 8, 'height': 28, 'lines': 1, 'turns': True, 'share': 40, 'seen': True, 'inside': True})
            await page.ev(f"document.documentElement.setAttribute('data-theme', '{theme or 'light'}')")
            check('  and where nobody knows how far it is, no share', (await page.ev(DOING % ("'Looking…'", 'null')))['share'], None)
            check('  one file is not counted, several are', await page.ev(r"""(() => {
              const says = () => { const el = document.getElementById('fileLoadTicker'), t = el.querySelector('.ticker-progress'); return [el.querySelector('.ticker-text').textContent, t.hidden ? null : t.firstElementChild.style.width]; };
              const out = []; showFileLoadTicker(0, 1, 'a.h5'); out.push(says()); updateFileLoadTicker(1, 1, 'Refreshing tree…'); out.push(says()); hideFileLoadTicker();
              showFileLoadTicker(0, 4, 'a.h5'); out.push(says()); updateFileLoadTicker(3, 4, 'd.h5'); out.push(says()); hideFileLoadTicker(); return out; })()"""),
                  [['a.h5', None], ['Refreshing tree…', None], ['0/4 — a.h5', '0%'], ['3/4 — d.h5', '75%']])

            await click(box(B, '.file-tab-check'))
            await settle()
            check('a click on a tick takes the file out: unticked, unnumbered, and the other is 1',
                  await page.ev(BOXES), [[A, True, '1', 'enabled'], [B, False, '', 'disabled']])
            check('  the tree has the one file, and ∅ ∩ ∪ go',
                  (await page.ev("[...document.querySelectorAll('#tree .tree-item.root-node, #tree .tree-item[data-path=\"/\"]')].length"),
                   await page.ev("getComputedStyle(document.getElementById('treeModeContainer')).display")), (1, 'none'))
            check('  the heading\'s row as high without them, so the tree does not move', await page.ev(ROW), row_two)
            await click(box(B, '.file-tab-name'))
            await settle()
            check('a click on the name ticks it again, as on the tick',
                  await page.ev(BOXES), [[A, True, '1', 'enabled'], [B, True, '2', 'enabled']])
            await page.ev(f"(() => {{ const b = document.querySelector({json.dumps(box(A))});"
                          " b.dispatchEvent(new MouseEvent('click', { bubbles: true })); })()")
            await settle()
            check('and a click on the box\'s edge, beside its label, ticks it as well',
                  await page.ev(BOXES), [[A, False, '', 'disabled'], [B, True, '1', 'enabled']])
            await page.ev("toggleFileState('sample-a.h5'); true")
            await settle()
            check('toggleFileState keeps the tick in step', await page.ev(BOXES),
                  [[A, True, '1', 'enabled'], [B, True, '2', 'enabled']])

            # --- keys -------------------------------------------------------
            await page.ev(f"document.querySelector({json.dumps(box(B, '.file-tab-check'))}).focus(); true")
            await key(' ', 'Space', 32, text=' ')
            await settle()
            check('Space on a tick takes the file out', await page.ev(BOXES),
                  [[A, True, '1', 'enabled'], [B, False, '', 'disabled']])
            check('  and the keyboard stays on that tick, though the boxes were drawn anew', await page.ev(FOCUS), [B, 'tick'])
            await key(' ', 'Space', 32, text=' ')
            await settle()
            await key('ArrowLeft', 'ArrowLeft', 37, modifiers=1)
            await settle()
            check('Alt+← moves a box one place, and the numbers follow',
                  await page.ev(BOXES), [[B, True, '1', 'enabled'], [A, True, '2', 'enabled']])
            check('  in the files\' order', await page.ev('fileOrder.slice()'), [B, A])
            check('  the keyboard still on the box moved', await page.ev(FOCUS), [B, 'tick'])
            await key('ArrowLeft', 'ArrowLeft', 37, modifiers=1)
            check('  not past the first place', await page.ev('fileOrder.slice()'), [B, A])
            await key('ArrowRight', 'ArrowRight', 39, modifiers=1)
            await settle()
            check('Alt+→ moves it back', await page.ev(BOXES), [[A, True, '1', 'enabled'], [B, True, '2', 'enabled']])

            # --- a drag's end -----------------------------------------------
            dragged = await page.ev(r"""(async () => {
              const list = document.getElementById('fileTabs');
              const [a, b] = list.querySelectorAll('.file-tab');
              list.insertBefore(b, a);
              Sortable.get(list).options.onEnd({});
              await new Promise(r => setTimeout(r, 1200));
              return [fileOrder.slice(), document.querySelectorAll('#fileTabs .file-tab-order')[0].textContent,
                Sortable.get(list) ? 1 : 0];
            })()""")
            check('a drag\'s end puts the files in the boxes\' order and numbers them again', dragged, [[B, A], '1', 1])
            await page.ev(r"""(async () => { const list = document.getElementById('fileTabs');
              const [b, a] = list.querySelectorAll('.file-tab'); list.insertBefore(a, b);
              Sortable.get(list).options.onEnd({}); await new Promise(r => setTimeout(r, 1200)); })()""")
            check('  and back', await page.ev('fileOrder.slice()'), [A, B])
            again = await page.ev(r"""(async () => { const list = document.getElementById('fileTabs'); let drawn = 0;
              const keep = window.updateTabs; window.updateTabs = (...a) => { drawn++; return keep(...a); };
              try { Sortable.get(list).options.onEnd({}); } finally { window.updateTabs = keep; }
              await new Promise(r => setTimeout(r, 300)); return drawn; })()""")
            check('a box let go where it was draws nothing again', again, 0)

            # --- Open ------------------------------------------------------
            await click('#rbOpen')
            menu = await page.ev(r"""(() => { const m = document.getElementById('rbOpenMenu'), b = document.getElementById('rbOpen');
              const r = m.getBoundingClientRect(), q = b.getBoundingClientRect();
              return { open: m.matches(':popover-open'), expanded: b.getAttribute('aria-expanded'),
                under: r.top >= q.bottom && r.top - q.bottom < 10, right: Math.round(r.right - q.right),
                items: [...m.querySelectorAll('.rb-menu-item')].filter(i => !i.hidden).map(i => i.textContent.trim()),
                first: document.activeElement === m.querySelector('.rb-menu-item:not([hidden])') }; })()""")
            shown = [i for i in menu.pop('items') if i != 'Google Drive…']
            check('Open opens its menu under it, right edges together, the first way focused',
                  menu, {'open': True, 'expanded': 'true', 'under': True, 'right': 0, 'first': True})
            check('  the ways in, and the extension last',
                  shown, ['Files on this computer…', 'From a URL…', 'Sample data…', 'VS Code extension…'])
            await key('ArrowDown', 'ArrowDown', 40)
            check('  ↓ moves to the next way', await page.ev("document.activeElement.textContent.trim()"), 'From a URL…')
            await key('Escape', 'Escape', 27)
            check('  Escape shuts it', await page.ev("document.getElementById('rbOpenMenu').matches(':popover-open')"), False)
            await click('#rbOpen')
            await click_at(700, 600)
            await asyncio.sleep(0.3)
            check('  and so does a click elsewhere', await page.ev("document.getElementById('rbOpenMenu').matches(':popover-open')"), False)
            # (the browser's own dialog for handles to files cannot be shown here: test-source.py asks for it)
            await page.ev("window.__picked = 0; window.showOpenFilePicker = undefined; document.getElementById('fileInput').click = () => { window.__picked++; }; true")
            await click('#rbOpen')
            await click('#rbOpenMenu [data-on-click="openFilePicker"]')
            check('choosing "Files on this computer…" asks for files, and the menu shuts',
                  await page.ev("[window.__picked, document.getElementById('rbOpenMenu').matches(':popover-open')]"), [1, False])
            await click('#rbOpen')
            await click('#rbOpenMenu [data-on-click="openSampleDataDialog"]')
            await asyncio.sleep(0.8)
            check('choosing "Sample data…" opens its dialog',
                  await page.ev("getComputedStyle(document.getElementById('sampleDataDialog')).display !== 'none'"), True)
            await page.ev("closeSampleDataDialog(); true")

            # --- closing ----------------------------------------------------
            await page.ev(f"document.querySelector({json.dumps(box(A, '.file-tab-check'))}).focus(); true")
            await key('Delete', 'Delete', 46)
            await settle()
            check('Delete on a box closes its file', await page.ev(BOXES), [[B, True, '1', 'enabled']])
            check('  and the keyboard goes to the next box', await page.ev(FOCUS), [B, 'tick'])
            await click(box(B, '.file-tab-close'))
            await settle()
            check('× closes the last: no box, the hint again', await page.ev(
                "[document.querySelectorAll('#fileTabs .file-tab').length, getComputedStyle(document.querySelector('.rb-files-hint')).display !== 'none']"),
                [0, True])
            check('  and the tree says how to start', await page.ev("document.getElementById('tree').textContent.trim()"),
                  'Drop files on the page, or use Open, to start…')
            await load_samples(page, [A, B])
            await asyncio.sleep(2)
            await page.ev(f"document.querySelector({json.dumps(box(B, '.file-tab-check'))}).focus(); true")
            await key('Delete', 'Delete', 46)
            await settle()
            check('Delete on the last box: the keyboard goes to the one before', await page.ev(FOCUS), [A, 'tick'])
            await page.ev(f"document.querySelector({json.dumps(box(A, '.file-tab-check'))}).focus(); true")
            await key('Delete', 'Delete', 46)
            await settle()
            check('  and on the only one, to Open', await page.ev(FOCUS), 'rbOpen')
            await load_samples(page, [A, B])
            await asyncio.sleep(2)

            # --- the full window ---------------------------------------------
            before = await page.ev(FULL)
            check('the page starts with the site\'s header and footer, the mark and switch hidden',
                  (before['on'], before['header'], before['footer'], before['mark'], before['theme'], before['corners'], before['pressed']),
                  (False, 'grid', 'block', False, False, ['inline', 'none'], 'false'))
            await click('#rbFull')
            on = await page.ev(FULL)
            height = await page.ev('innerHeight')
            check('the four corners make the full window: no header or footer, the bar at the top',
                  (on['on'], on['header'], on['footer'], on['barTop'], on['pressed'], on['key']),
                  (True, 'none', 'none', 0, 'true', '1'))
            check('  the kvot mark at the bar\'s left, the light/dark switch beside the button, which now points in',
                  (on['mark'], on['theme'], on['corners']), (True, True, ['none', 'inline']))
            check('  the panels down to the window\'s foot, 16px above it', height - on['panelsEnd'], 16)
            check('  the mark goes home', await page.ev("document.querySelector('#rbBar .rb-homelink').getAttribute('href')"), './index.html')
            check('  and the message banner under the bar there too', await page.ev(BANNER), [True, 8])
            theme0 = await page.ev("document.documentElement.getAttribute('data-theme')")
            await click('#rbBar .theme-toggle')
            theme1 = await page.ev("document.documentElement.getAttribute('data-theme')")
            check('  the switch switches light and dark', theme1 != theme0 and theme1 in ('light', 'dark'), True)
            await click('#rbBar .theme-toggle')

            early = await page.send('Page.addScriptToEvaluateOnNewDocument', {'source': EARLY})
            await load_again(page, settle=7)
            await page.send('Page.removeScriptToEvaluateOnNewDocument', {'identifier': early['result']['identifier']})
            check('the next visit is in the full window before the page\'s script runs: no header while it loads',
                  await page.ev('window.rbEarly || null'),
                  {'full': True, 'header': 'none', 'barTop': 0, 'corners': ['none', 'inline'], 'pressed': 'false'})
            check('  and once it has run, its button is pressed', (await page.ev(FULL))['pressed'], 'true')
            await click('#rbFull')
            off = await page.ev(FULL)
            check('the button again: the header and footer are back, and remembered so',
                  (off['on'], off['header'], off['footer'], off['mark'], off['key']), (False, 'grid', 'block', False, '0'))

            # --- many files: the boxes wrap, the rest stays on the first row ------
            await load_samples(page, [A, B])
            await asyncio.sleep(2)
            many = await page.ev(MANY % 14, timeout=120)
            tops = await page.ev(TOPS)
            check('sixteen files wrap the boxes onto more rows', tops['rows'] >= 2, True)
            check('  and Open and the corners stay on the first row, at its top',
                  (tops['open'], tops['full']), (0, 0))
            doing = await page.ev(DOING % ("'2/5 — results.h5'", 40))
            check('  what is being done lies over them, beside Open, and none of them moves', (doing['still'], doing['toOpen']), (True, 8))
            await click('#rbFull')
            tops = await page.ev(TOPS)
            check('  and in the full window the kvot mark too, level with the first row',
                  (tops['mark'], tops['open'], tops['full']), (0, 0, 0))
            await click('#rbFull')
            await page.ev(f"(async () => {{ for (const n of {json.dumps(many)}) await removeFile(n); return true; }})()")
            await settle()

            # --- a phone ----------------------------------------------------
            await load_samples(page, [A, B, 'sample-a.h5'])
            await page.ev(r"""(async () => { for (const n of ['third-file-with-a-long-name.h5', 'fourth.h5']) {
              loadedFileBuffers[n] = loadedFileBuffers['sample-a.h5']; const { FS, File } = window.h5wasm;
              const p = '/copy-' + n; FS.writeFile(p, new Uint8Array(loadedFileBuffers[n])); loadedFiles[n] = tellsDamage(new File(p, 'r'));
              fileStates[n] = true; if (!fileOrder.includes(n)) fileOrder.push(n); }
              await updateTabs(true); })()""")
            await page.send('Emulation.setDeviceMetricsOverride', {'width': 390, 'height': 844, 'deviceScaleFactor': 2, 'mobile': True})
            await asyncio.sleep(1.5)
            phone = await page.ev(r"""(() => { const list = document.getElementById('fileTabs'), right = (s) => document.querySelector(s).getBoundingClientRect().right;
              return [list.scrollWidth > list.clientWidth, right('#rbOpen') <= innerWidth, right('#rbFull') <= innerWidth,
                document.documentElement.scrollWidth <= innerWidth + 1, document.querySelectorAll('#fileTabs .file-tab').length]; })()""")
            check('phone: four boxes scroll sideways, Open and the corners in sight, the page no wider than the screen',
                  phone, [True, True, True, True, 4])
            check('  what is being done has their room, on one line, and they keep their places under it',
                  await page.ev(DOING % ("'Reading a-file-with-a-long-name.h5…'", 40)),
                  {'still': True, 'toOpen': 6, 'height': 28, 'lines': 1, 'turns': True, 'share': 40, 'seen': True, 'inside': True})

            check('no console errors throughout', page.logs[:3], [])
        finally:
            try:
                await page.ev("localStorage.removeItem('kvot.rb.full'); true")
            except Exception:
                pass
            await bws.send(json.dumps({'id': 98, 'method': 'Target.closeTarget', 'params': {'targetId': tid}}))
            await bws.recv()

    print(f'\n{checks - len(failures)} of {checks} checks passed')
    if failures:
        print('failed: ' + ', '.join(failures))
    return 1 if failures else 0


sys.exit(asyncio.run(main()))
