#!/usr/bin/env python3
"""What the browser tests of zoterify.html (test-ui.py, test-copy.py) ask of
the page and do to it: its fixtures, the expressions that say where things
stand, and the presses that every part has use for.
"""
import base64
import json
import os

HERE = os.path.dirname(os.path.abspath(__file__))
FIX = os.path.join(HERE, 'fixtures')


def fixture(name):
    with open(os.path.join(FIX, name), 'rb') as f:
        return f.read()


def keep_copy(data, suffix=''):
    """ZF_KEEP=path keeps the saved documents there, to open in Word."""
    if os.environ.get('ZF_KEEP'):
        with open(os.environ['ZF_KEEP'].replace('.docx', f'{suffix}.docx'), 'wb') as f:
            f.write(data)


# ---------------------------------------------------------------------------
# Where things stand
# ---------------------------------------------------------------------------
STATUS = "document.getElementById('zfStatus').textContent"
READY = f"{STATUS} === 'Press Analyse.'"
DONE = 'ZFPage.getState().run && !ZFPage.getState().busy'
SAFARI = '/AppleWebKit/.test(navigator.userAgent) && !/Chrom/.test(navigator.userAgent)'  # where a button that is pressed with the mouse does not get the keyboard
# Whether the browser lets a page keep the way to a file for its next visit. Safari's engine does not; and Safari has neither the dialogs nor the drops that give a page one.
KEEPS_WAYS = """(async () => {
  await __disk.put('way', '');
  const way = await __disk.file('way');
  const db = await new Promise((go) => { const q = indexedDB.open('way'); q.onupgradeneeded = () => q.result.createObjectStore('ways'); q.onsuccess = () => go(q.result); });
  try { db.transaction('ways', 'readwrite').objectStore('ways').put(way, 1); return true; } catch (e) { return false; } finally { db.close(); indexedDB.deleteDatabase('way'); await __disk.take('way'); }
})()"""
# Every reference and where it stands: { 'Smith 2020': 'matched' }.
STANDS = "Object.fromEntries([...ZFPage.getState().run.works.values()].map((w) => [w.label, ZFPage.statusOf(w.at[0])]))"
# The item each is linked to, by its key.
LINKS = "Object.fromEntries([...ZFPage.getState().run.works.values()].map((w) => [w.label, ZFPage.resolve(w.at[0])]).filter(([, r]) => r).map(([l, r]) => [l, r.item.key]))"
# The cards under To review, in order, and the one the keyboard is on.
CARDS = "[...document.querySelectorAll('#zfReview .zf-item .zf-cite')].map((e) => e.textContent)"
ON = "(document.activeElement.closest('.zf-item') || document.createElement('i')).querySelector('.zf-cite')?.textContent || document.activeElement.tagName + '.' + document.activeElement.className"
# The chips over the cards: 'Choose 1'.
CHIPS = "[...document.querySelectorAll('#zfChips .zf-chip')].map((b) => b.firstChild.textContent + ' ' + b.lastChild.textContent)"
COUNTS = "Object.fromEntries([...document.querySelectorAll('.zf-tabs button')].map((b) => [b.dataset.tab, b.querySelector('.zf-count') ? b.querySelector('.zf-count').textContent : '']))"
TAB = 'ZFPage.getState().tab'
# The row with Undo and Redo of the tab in view: [what would be taken back, the buttons there are to press]; null when there is none.
UNDO = "(() => { const b = [...document.querySelectorAll('.zf-undo')].find((e) => e.getClientRects().length); return b ? [b.firstElementChild.textContent, [...b.querySelectorAll('button')].filter((x) => !x.hidden && x.getAttribute('aria-disabled') !== 'true').map((x) => x.textContent)] : null; })()"
# What is said to be kept, under For the next visit, without the button after it.
KEPT = "(document.getElementById('zfKeptInfo').hidden ? 'nothing' : document.getElementById('zfKeptInfo').firstElementChild.firstChild.textContent.trim())"
NONE_KEPT = 'Nothing is kept. Decisions last until the window is closed, or as a file: Export → Decisions.'


def card(label, inside=''):
    """A card under To review, or what is in it, as an expression to press or to ask of."""
    found = f"[...document.querySelectorAll('#zfReview .zf-item')].find((e) => e.querySelector('.zf-cite').textContent === {json.dumps(label)})"
    return f'({found})' if not inside else f'({found}).querySelector({json.dumps(inside)})'


def named(scope, text):
    """The button of a part of the page with these words on it."""
    return f"([...document.querySelectorAll({json.dumps(scope + ' button')})].find((b) => b.textContent.trim() === {json.dumps(text)} && b.getClientRects().length))"


def act(name, scope=''):
    return f"{scope}[data-on-click=\"zf:{name}\"]"


def seen(name):
    """The one button of an action that is in view: Undo stands in three tabs."""
    return f"([...document.querySelectorAll({json.dumps(act(name))})].find((b) => b.getClientRects().length))"


def row(what):
    """The row of the menu under Export with this title."""
    return f"([...document.querySelectorAll('#zfExportMenu button')].find((b) => b.querySelector('b').textContent === {json.dumps(what)}))"


# ---------------------------------------------------------------------------
# What is done
# ---------------------------------------------------------------------------

async def open_fixture(p, name='fixture.docx', data=None):
    await p.give((name, data or fixture('fixture.docx')), *((n, fixture(n)) for n in ('fixture-wal.sqlite', 'fixture-wal.sqlite-wal')))
    await p.need(READY, 'the two files')


async def analyse(p):
    await p.press('#zfAnalyse')
    await p.need(DONE, 'the analysis')


async def analyse_again(p):
    """Analyse pressed where there is an analysis: the next one waited for."""
    await p.ev('void (window.__run = ZFPage.getState().run)')
    await p.press('#zfAnalyse')
    await p.need(f'{DONE} && ZFPage.getState().run !== window.__run', 'the next analysis')


# A file with a name like __slow gives no byte until its name is among __here: one that is kept online only, and has to be fetched.
SLOW = """void (() => { const { slice, arrayBuffer } = Blob.prototype; window.__slow = /^slow/; window.__here = new Set();
  const come = async ({ name }) => { while (__slow.test(name) && !__here.has(name)) await new Promise((go) => { setTimeout(go, 10); }); };
  File.prototype.arrayBuffer = async function () { await come(this); return arrayBuffer.call(this); };
  File.prototype.slice = function (...of) { const part = slice.apply(this, of); part.arrayBuffer = async () => { await come(this); return arrayBuffer.call(part); }; return part; }; })()"""


def opening(name, data):
    """A file opened as by a dialog, as an expression of the page's: a promise."""
    return f"ZFPage.addFiles([new File([Uint8Array.from(atob('{base64.b64encode(data).decode()}'), (c) => c.charCodeAt(0))], {json.dumps(name)})])"


async def unfold(p, control):
    """The section of the settings a control is in, opened."""
    of = f"document.getElementById('{control}').closest('details')"
    if await p.ev(f'{of} && !{of}.open'):
        section = await p.ev(f'{of}.id')
        await p.press(f'#{section} > summary')
        await p.need(f"document.getElementById('{section}').open", f'the section {section}')


async def tick(p, on, *ids):
    """Boxes of the settings ticked, or not."""
    for box in ids:
        await unfold(p, box)
        if await p.ev(f"document.getElementById('{box}').checked") != on:
            await p.press(f'#{box}')


async def choose_option(p, control, value):
    """A list or a slider set to a value, as a hand does it: the page is told by the control's own event."""
    await p.ev(f"(() => {{ const s = document.getElementById('{control}'); s.value = {json.dumps(value)}; s.dispatchEvent(new Event('change', {{ bubbles: true }})); }})()")


async def set_names(p, text):
    await p.ev(f"(() => {{ const b = document.getElementById('zfNames'); b.value = {json.dumps(text)}; for (const t of ['input', 'change']) b.dispatchEvent(new Event(t, {{ bubbles: true }})); }})()")


async def tab(p, name):
    await p.press(f'#zfTab-{name}')
    await p.need(f"!document.getElementById('zfPane-{name}').hidden", f'the tab {name}')


async def save(p, by=None):
    """The document saved by the button; its name and bytes. The page shows the tab Saved after it."""
    n = await p.ev('window.__saved.length')
    await p.ev('void (window.__was = ZFPage.getState().saved)')
    if by:
        await by()
    else:
        await p.press('#zfSave')
    await p.need('ZFPage.getState().saved !== window.__was && !ZFPage.getState().busy', 'the save')
    faults = await p.ev('ZFPage.getState().saved.held ? ZFPage.getState().saved.faults : null')
    if faults:
        raise RuntimeError(f'the copy was held back: {faults}')
    await p.need(f'window.__saved.length > {n}', 'the saved document')
    return await p.saved()


async def take(p, what):
    """A row of the menu under Export pressed."""
    await p.press('#zfExport')
    await p.need("!document.getElementById('zfExportMenu').hidden", 'the menu')
    await p.press(row(what))
