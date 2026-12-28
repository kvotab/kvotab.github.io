#!/usr/bin/env python3
"""rtm.html, all of the work as one file, in a real browser: each kind of thing there is, saved, and had back by a browser
that has none of it, the same to the last bit; opened beside work that is here already, of which nothing goes; some of it
chosen, and the rest left; the text and the settings that were here put back; and what is said of a file that is damaged,
is something else, or holds what this page does not take. The file itself is read by Python's own zipfile, and those that
are not as they should be are made by it. What the file is and what is taken out of one is test-work.js's to prove.

Run as rtm_parts.py says: python3 rtm/tests/test-ui-work.py [part ...] [--together N]
"""
import base64
import io
import json
import os
import re
import tempfile
import zipfile

from rtm_parts import A, check, ex, main, shot

OPEN = "[...document.querySelectorAll('dialog')].filter((d) => d.open).map((d) => d.id)"
TITLE = "document.getElementById('rtmWorkTitle').textContent"
LEAD = "document.getElementById('rtmWorkLead').textContent"
SAID = "document.getElementById('rtmWorkSaid').textContent"
GO = "(() => { const b = document.getElementById('rtmWorkGo'); return [b.textContent, b.disabled]; })()"
# The lines of the window: the part, its words, how much there is of it, whether it is ticked and whether it can be; and what is said under it.
LINES = """[...document.querySelectorAll('#rtmWorkParts tr')].map((r) => { const b = r.querySelector('input');
  return [b.dataset.part, r.querySelector('td').textContent, b.checked, b.disabled, (r.querySelector('small') || { textContent: '' }).textContent]; })"""
# (Not what Safari is told of besides, once, as something is kept: test-ui-keeps.py has that.)
NOTES = "[...document.querySelectorAll('#rtmNotices .rtm-notice')].map((n) => n.textContent.replace(/\\s+/g, ' ').trim()).filter((n) => !n.startsWith('Safari forgets'))"
BACK = '#rtmNotices [data-on-click="rtm:workBack"]'
WATERS = 'id,pH,Na\n' + ''.join(f'KFM{i:02d},7.{i},{5 + i}\n' for i in range(1, 7))
DATABASE = 'SOLUTION_MASTER_SPECIES\nH H+ -1 H 1.008\nEND\n'


def model(name, k=0.3, more=''):
    return f'## {name}\n<SETTINGS>\nMODE = batch\nTEND = 10 s\n\n<SPECIES>\nA 1\nB 0\n\n<REACTIONS>\nA => B, k = {k}\n{more}'


COLUMN = """## A column of its own
<SETTINGS>
MODE = transport
CELLS = 12
LENGTH = 1
DIFFUSION = 1
ADVECTION = 1
VELOCITY = 1e-6
LEFT = robin
RIGHT = free
TEND = 2e6
TIME_UNIT = second

<SPECIES>
A 0 D=2e-7 left=1
B 0 D=2e-7

<REACTIONS>
A => B, k = 1e-6
"""

# All that a visitor sees or would miss, as a text: numbers by the sum of their bytes.
STATE = """(async () => {
  const sum = (x) => (x ? [x.constructor.name, x.length, RtmWork.crcOf(new Uint8Array(x.buffer, x.byteOffset, x.byteLength))] : null);
  const run = (r) => r && { n: r.n, width: r.width, t: sum(r.t), states: sum(r.states), between: sum(r.between), temps: sum(r.temps), stats: r.stats, events: r.events, account: r.account, ended: r.ended || null, species: r.model.species };
  const s = RtmUI.state;
  await RtmUI.bringKept();
  return JSON.stringify({
    text: s.text, file: s.modelName || '', tab: s.tab, solver: s.solver, opened: s.opened && [s.opened.kind, s.opened.name, s.opened.text],
    run: run(s.result), ran: s.resultText || null,
    kept: RtmUI.ownRuns().map((k) => [k.name, k.at, k.text, run(k.r)]).sort((a, b) => a[1] - b[1]),
    versions: (await RtmHistory.openStore().versions()).map((v) => [v.at, v.title, v.text, v.why]).sort((a, b) => a[0] - b[0]),
    aside: s.aside.map((x) => [x.title, x.text]),
    models: (await RtmLibrary.openStore().all()).map((m) => [m.name, m.text, m.at, m.picture]),
    databases: await Promise.all((await RtmDatabases.openStore().list()).map(async (d) => [d.name, d.date, sum(await RtmDatabases.openStore().bytes(d.name))])),
    typed: RtmUI.pqNow(), db: RtmUI.pq.db,
    batch: (await RtmPqBatch.openStore().kept()).length,
  }); })()"""


async def state(page):
    return json.loads(await page.ev(STATE))


async def tab(page, name):
    await A.press(page, f'.rtm-tabs button[data-tab="{name}"]')
    await A.need(page, f"RtmUI.state.tab === '{name}'", f'the tab {name}')


async def elsewhere(page):
    """Another computer: nothing of the page's is in the browser, and the page is loaded."""
    await page.call('Page.navigate', {'url': f'http://127.0.0.1:{A.HTTP}/rtm/css/rtm.css'}, session=page.sid)
    await A.settle(page, "location.pathname.endsWith('rtm.css') && document.readyState", 'complete')
    await page.ev("""(async () => { localStorage.clear(); sessionStorage.clear();
      for (const { name } of await indexedDB.databases()) await new Promise((r) => { const q = indexedDB.deleteDatabase(name); q.onsuccess = q.onerror = () => r(); }); })()""")
    await A.goto(page)


async def again(page):
    await page.ev('window.__old = true')
    await page.call('Page.reload', {}, session=page.sid)
    await A.need(page, '!window.__old && ' + A.WHOLE, 'the page loaded again')


async def window(page):
    await tab(page, 'model')
    await A.press(page, '.rtm-toolbar [data-on-click="rtm:work"], [data-pane="model"] [data-on-click="rtm:work"]')
    await A.need(page, "document.getElementById('rtmWork').open", 'the window')


async def tick(page, *parts):
    """Those parts ticked, and no other, by presses: the text first, which others come and go with."""
    for part in [x[0] for x in await page.ev(LINES)]:
        _, _, on, off, _ = next(x for x in await page.ev(LINES) if x[0] == part)
        if on != (part in parts) and not off:
            await A.press(page, f'#rtmWorkParts input[data-part="{part}"]')


async def save(page):
    """The window's button pressed: the file, its name and its bytes."""
    await page.ev('window.__saved.length = 0')
    await A.press(page, '#rtmWorkGo')
    await A.need(page, 'window.__saved.length > 0', 'the file')
    name, data = await ex(page, """const { name, blob } = window.__saved[0]; const b = new Uint8Array(await blob.arrayBuffer());
      let s = ''; for (let i = 0; i < b.length; i += 32768) s += String.fromCharCode(...b.subarray(i, i + 32768)); return [name, btoa(s)];""")
    return name, base64.b64decode(data)


async def give(page, data, name='work.rtmwork', sel='#rtmFile'):
    """The file chosen at Open…"""
    await ex(page, """const s = atob(%s); const b = Uint8Array.from(s, (c) => c.charCodeAt(0)); const dt = new DataTransfer(); dt.items.add(new File([b], %s));
      const box = document.querySelector(%s); box.files = dt.files; box.dispatchEvent(new Event('change', { bubbles: true }));"""
             % (json.dumps(base64.b64encode(data).decode()), json.dumps(name), json.dumps(sel)))


async def take(page, reload=True):
    """The window's button pressed, and what it does waited for: loaded again where the text comes with it."""
    await page.ev('window.__old = true')
    await A.press(page, '#rtmWorkGo')
    await A.need(page, ('!window.__old && ' + A.WHOLE) if reload else "!document.getElementById('rtmWork').open", 'the work in the page')


def rewritten(data, change):
    """A file of work with some of what is in it otherwise: { path: bytes, or None for one that is not there }."""
    was = zipfile.ZipFile(io.BytesIO(data))
    out = io.BytesIO()
    with zipfile.ZipFile(out, 'w', zipfile.ZIP_DEFLATED) as z:
        for path in was.namelist():
            got = change.get(path, was.read(path))
            if got is not None:
                z.writestr(path, got)
        z.comment = was.comment
    return out.getvalue()


async def fill(page):
    """Something of each kind there is, and settings that are not the page's own."""
    await A.set_text(page, model('One', 0.2))
    await A.compiled(page)
    await A.run(page)
    await A.press(page, '#rtmKeep')
    await A.need(page, "RtmHistory.openStore().beside([]).then((all) => all.length === 1)", 'the run kept')
    await page.ev("RtmHistory.openStore().beside([]).then(([run]) => RtmHistory.openStore().putBeside({ ...run, name: 'More clay' }))")
    await page.ev("RtmDatabases.openStore().keep({ name: 'mine.dat', date: 1.7e12, bytes: new TextEncoder().encode(%s) })" % json.dumps(DATABASE))
    await page.ev("RtmLibrary.openStore().put([{ id: 'm1', name: 'Mine', text: %s, at: 1.75e12, picture: '' }])" % json.dumps(model('Mine')))
    await tab(page, 'batch')
    await A.give_files(page, '#rtmPqBatchFile', [['waters.csv', WATERS]])
    await A.need(page, "RtmPqBatch.openStore().kept().then((b) => b.length === 1)", 'the table kept')
    await A.fill(page, '#rtmPqBatchText', 'SOLUTION 1\n  pH {pH}\nEND\n')
    # (The databases and the models are read as the page starts.)
    await again(page)
    await tab(page, 'model')
    await A.set_text(page, COLUMN)
    await A.compiled(page)
    await ex(page, """for (const [id, v] of [['rtmPqDb', 'mine.dat'], ['rtmRtol', '1e-5'], ['rtmMethod', 'ode15s']]) { const e = document.getElementById(id); if (e.options && ![...e.options].some((o) => o.value === v)) continue;
      e.value = v; e.dispatchEvent(new Event('change', { bubbles: true })); }""")
    await A.run(page)
    await A.need(page, "RtmUI.keepNow().then(() => true)", 'the run kept')


def same(label, after, before, *but):
    """Every part of what a visitor has, but those named: which of them are otherwise."""
    check(label, {k: after[k] for k in before if k not in but and after[k] != before[k]}, {})


async def part_round(page):
    """Everything saved, and had back where there is nothing."""
    await fill(page)
    before = await state(page)
    check('(there is something of each kind)', [bool(before[k]) for k in ('run', 'kept', 'versions', 'models', 'databases', 'batch')] + [before['db'], before['solver']['rtol']], [True] * 6 + ['mine.dat', '1e-5'])
    await window(page)
    lines = await page.ev(LINES)
    check('the window has a line for each part, all of them ticked, and how much there is of it', [[p, re.sub(r'[\d.]+ (bytes|kB|MB)', 'a size', many), on, off, note] for p, many, on, off, note in lines],
          [['now', 'a size', True, False, ''], ['run', 'a size', True, False, ''], ['kept', '1 run, a size', True, False, ''], ['versions', '2 texts, a size', True, False, ''],
           ['models', '1 model, a size', True, False, ''], ['batch', 'a size', True, False, ''], ['databases', '1 database, a size', True, False, 'mine.dat']])
    await shot(page, 'work-save')
    name, data = await save(page)
    said = await A.settle(page, SAID, None, limit=1)
    check('a file by the model\'s name and the day, and the window says what became of it', [bool(re.fullmatch(r'a_column_of_its_own_\d{4}-\d\d-\d\d\.rtmwork', name)), said], [True, f'Saved as {name}, {round(len(data) / 1000)} kB.'])
    z = zipfile.ZipFile(io.BytesIO(data))
    check('  any program that reads a .zip reads it: the texts and the database are in it as they are',
          [z.testzip(), z.read('model.rtm').decode(), z.read('runs/last.rtm').decode(), z.read('models/1 Mine.rtm').decode(), z.read('databases/mine.dat').decode(), z.read('READ ME.txt').decode().startswith('Work in Reactive Transport, ')],
          [None, COLUMN, COLUMN, model('Mine'), DATABASE, True])
    check('  and nothing of this window\'s own, or of the visit', [k for k in ('life', 'sideWidth', 'footHeight', 'seriesHeight', 'toldSevenDays', 'text') if k in json.loads(z.read('settings.json'))['page']], [])

    await elsewhere(page)
    empty = await state(page)
    check('(on another computer there is nothing of it)', [bool(empty[k]) for k in ('run', 'kept', 'versions', 'models', 'databases', 'batch')] + [empty['text'] == COLUMN], [False] * 7)
    await give(page, data, name)
    await A.need(page, "document.getElementById('rtmWork').open", 'the window')
    lines = await page.ev(LINES)
    check('Open… says what there is in it, before any of it is anywhere', [await page.ev(TITLE), bool(re.match(re.escape(name) + r', saved today \d\d:\d\d: “A column of its own”\. ', await page.ev(LEAD))),
          [[x[0], x[1].split(', ')[0] if ',' in x[1] else '', x[2]] for x in lines], await page.ev(GO)],
          ['Open a file of work', True, [['now', '', True], ['run', '', True], ['kept', '1 run', True], ['versions', '2 texts', True], ['models', '1 model', True], ['batch', '', True], ['databases', '1 database', True]], ['Put it in the page', False]])
    same('  (nor is it)', await state(page), empty)
    await shot(page, 'work-open')
    await take(page)
    check('it says what came out of it, and offers what was there before', [await page.ev(NOTES), await page.ev(f"!!document.querySelector({json.dumps(BACK)})")],
          [[f'Out of {name}: the text and the settings, the run, 1 kept run, 2 earlier texts, 1 model, the table of waters (the Batch tab offers it) and the database mine.dat. Put the text and settings back that were here Close'], True])
    await A.settle(page, '!!RtmUI.state.result', True)
    after = await state(page)
    same('and all of it is here, to the last bit', after, before, 'aside', 'versions', 'opened')
    check('  the text is held against what it was held against there', after['opened'], before['opened'])
    check('  the earlier versions, those of the page that it was among them', [v for v in before['versions'] if v not in after['versions']], [])
    await shot(page, 'work-opened')
    status = await page.ev(A.STATUS)
    check('  the run is drawn as that of the day it was made', bool(re.search(r'The run of today \d\d:\d\d is drawn as it was\.', status)), True)
    await tab(page, 'time')
    check('  its curves are there', await A.settle(page, "(document.getElementById('rtmChartTime').data || []).length > 0", True))
    await tab(page, 'batch')
    await A.press(page, '#rtmPqBatchBring')
    check('  and the table of waters', await A.settle(page, 'RtmUI.pq.batchTable && [RtmUI.pq.batchTable.name, RtmUI.pq.batchTable.rows.length]', ['waters.csv', 6]), ['waters.csv', 6])
    await again(page)
    await A.settle(page, '!!RtmUI.state.result', True)
    same('it stays, the next time the page is loaded', await state(page), after, 'tab', 'aside')
    check('  and nothing more is said of the file', [n for n in await page.ev(NOTES) if 'Out of' in n], [])


async def part_back(page):
    """What was in the page before a file was opened, put back."""
    await fill(page)
    await window(page)
    _, data = await save(page)
    await A.key(page, 'Escape')
    await elsewhere(page)
    await A.set_text(page, model('Here first', 0.7))
    await A.compiled(page)
    await ex(page, "const e = document.getElementById('rtmRtol'); e.value = '1e-4'; e.dispatchEvent(new Event('change', { bubbles: true })); RtmUI.state.sideWidth = 411; RtmUI.saveState();")
    await A.run(page)
    before = await state(page)
    await give(page, data)
    await A.need(page, "document.getElementById('rtmWork').open", 'the window')
    await take(page)
    mid = await state(page)
    check('the panel is as wide as it was here, whatever it was where the file was saved', await page.ev('RtmUI.state.sideWidth'), 411)
    check('the text that was here is put aside, and among the earlier versions', [mid['text'], [a[0] for a in mid['aside']][:1], [v[1] for v in mid['versions'] if v[2] == before['text']]], [COLUMN, ['Here first'], ['Here first']])
    await A.set_text(page, COLUMN + '# written after it\n')
    await A.compiled(page)
    await page.ev('window.__old = true')
    await A.press(page, BACK)
    await A.need(page, '!window.__old && ' + A.WHOLE, 'the page loaded again')
    await A.settle(page, '!!RtmUI.state.result', True)
    after = await state(page)
    same('Put the text and settings back: they are as they were, and the run is drawn', after, before, 'kept', 'versions', 'aside', 'models', 'databases', 'batch')
    check('  what else came out of the file is still here, and that is said', [[m[0] for m in after['models']], [d[0] for d in after['databases']], len(after['kept']), await page.ev(NOTES)],
          [['Mine'], ['mine.dat'], 1, ['The text and the settings are those that were here before work.rtmwork was opened. What else came out of it is still here. Close']])
    check('  and the file\'s text is among the earlier versions, with what was written in it since', [t in [v[2] for v in after['versions']] for t in (COLUMN, COLUMN + '# written after it\n')], [True, True])


async def part_beside(page):
    """Opened where there is work already: nothing here goes for it."""
    await fill(page)
    await window(page)
    _, data = await save(page)
    await A.key(page, 'Escape')
    theirs = await state(page)
    await elsewhere(page)
    # A model of the same name and id that is another, a database of the same name with other bytes, and three runs kept.
    await ex(page, """await RtmLibrary.openStore().put([{ id: 'm1', name: 'Mine', text: %s, at: 1.76e12, picture: '' }]);
      await RtmDatabases.openStore().keep({ name: 'mine.dat', date: 1.6e12, bytes: new TextEncoder().encode('# another\\n') });""" % json.dumps(model('Mine', 9)))
    await again(page)
    for k in (1, 2, 3):
        await A.set_text(page, model(f'Own {k}', k))
        await A.compiled(page)
        await A.run(page)
        await A.press(page, '#rtmKeep')
        await A.need(page, f"RtmHistory.openStore().beside([]).then((all) => all.length === {k})", 'the run kept')
    await page.ev("RtmHistory.openStore().beside([]).then((all) => RtmHistory.openStore().putBeside({ ...all.at(-1), name: 'More clay' }))")
    await again(page)
    before = await state(page)
    # The text in the file was opened as the model of one's own by that name there.
    settings = json.loads(zipfile.ZipFile(io.BytesIO(data)).read('settings.json'))
    settings['opened'] = {'text': model('Mine'), 'kind': 'mine', 'name': 'Mine', 'at': 1.75e12, 'origins': None, 'mine': 'm1'}
    data = rewritten(data, {'settings.json': json.dumps(settings)})
    await give(page, data)
    await A.need(page, "document.getElementById('rtmWork').open", 'the window')
    await take(page)
    await A.settle(page, '!!RtmUI.state.result', True)
    after = await state(page)
    lost = {k: [x for x in before[k] if x not in after[k]] for k in ('kept', 'versions', 'models', 'databases')}
    check('none of what was here has gone', lost, {k: [] for k in lost})
    check('a model by a name that is taken has a number, and a database too, which the settings then name', [[m[0] for m in after['models'] if m not in before['models']], [d[0] for d in after['databases'] if d not in before['databases']], after['db']],
          [['Mine 2'], ['mine 2.dat'], 'mine 2.dat'])
    check('  each as it was in the file', [[m[1] for m in after['models'] if m[0] == 'Mine 2'], [d[2] for d in after['databases'] if d[0] == 'mine 2.dat']], [[theirs['models'][0][1]], [theirs['databases'][0][2]]])
    check('  and the text is of that model here, not of the one that had its name', await page.ev("RtmLibrary.openStore().all().then((all) => all.find((m) => m.id === RtmUI.state.opened.mine).name)"), 'Mine 2')
    check('  and four runs are kept, the file\'s the fourth, with a number after a name that is taken', [len(after['kept']), ['More clay 2', *theirs['kept'][0][1:]] in after['kept']], [4, True])

    # Once more: it is all here already.
    await give(page, data)
    await A.need(page, "document.getElementById('rtmWork').open", 'the window')
    kept = next(x for x in await page.ev(LINES) if x[0] == 'kept')
    check('opened a second time, a run that is here already takes no place', [kept[2], kept[3], kept[4]], [True, False, ''])
    await tick(page, 'kept', 'versions', 'models', 'databases')
    check('  without the text the run on show and the table of waters cannot be had', [[x[0], x[2], x[3]] for x in await page.ev(LINES) if x[0] in ('now', 'run', 'batch')], [['now', False, False], ['run', False, True], ['batch', False, True]])
    await take(page, reload=False)
    same('  and nothing is put here twice', await state(page), after)
    check('  which is said', (await page.ev(NOTES))[-1], 'Out of work.rtmwork: nothing that was not here already. Close')

    # A fifth has no place.
    await ex(page, "await RtmHistory.openStore().forgetBeside(['nothing']);")
    other = json.loads(zipfile.ZipFile(io.BytesIO(data)).read('work.json'))
    other['kept'][0]['id'] = RT_OTHER
    await give(page, rewritten(data, {'work.json': json.dumps(other)}))
    await A.need(page, "document.getElementById('rtmWork').open", 'the window')
    kept = next(x for x in await page.ev(LINES) if x[0] == 'kept')
    check('where four are kept already there is no room for another, which is said, and it cannot be ticked', kept[2:], [False, True, 'There is room for none of them beside those that you have here, 4 being the most. “Kept runs…” is where you make room first.'])


RT_OTHER = 'beside-of-another'


async def part_some(page):
    """Some of it, into a file and out of one, with the text in the page left as it is."""
    await fill(page)
    await window(page)
    await tick(page, 'models', 'databases')
    name, data = await save(page)
    z = zipfile.ZipFile(io.BytesIO(data))
    check('only what is ticked is in the file', sorted(n for n in z.namelist() if not n.endswith('/')), ['READ ME.txt', 'databases/mine.dat', 'models/1 Mine.rtm', 'work.json'])
    await tick(page)
    check('with nothing ticked there is nothing to save', await page.ev(GO), ['Save…', True])
    await A.press(page, '#rtmWorkParts input[data-part="now"]')
    await A.settle(page, GO, ['Save…', False])
    check('  the run on show and the table of waters are ticked with the text, as they were', [await page.ev(GO), [[x[0], x[2], x[3]] for x in await page.ev(LINES)]],
          [['Save…', False], [['now', True, False], ['run', True, False], ['kept', False, False], ['versions', False, False], ['models', False, False], ['batch', True, False], ['databases', False, False]]])
    await A.key(page, 'Escape')

    await elsewhere(page)
    await A.set_text(page, model('Here first', 0.7))
    await A.compiled(page)
    before = await state(page)
    await page.ev('window.__same = 1')
    await give(page, data, name)
    await A.need(page, "document.getElementById('rtmWork').open", 'the window')
    check('Open… has a line only for what there is', [x[0] for x in await page.ev(LINES)], ['models', 'databases'])
    await take(page, reload=False)
    after = await state(page)
    same('the text in the page and its settings are left alone, and the page is not loaded again', after, before, 'models', 'databases')
    check('  the model and the database are here, the latter among those to choose', [await page.ev('window.__same'), [m[0] for m in after['models']], await page.ev("[...document.getElementById('rtmPqDb').options].some((o) => o.value === 'mine.dat')"), await page.ev(NOTES)],
          [1, ['Mine'], True, [f'Out of {name}: 1 model and the database mine.dat. Close']])
    await page.ev("RtmUI.openGallery('mine')")
    check('  and the window of one\'s own models shows it', await A.settle(page, "document.getElementById('rtmGallery').textContent.includes('Mine')", True))


async def part_unlike(page):
    """Files that are not what they should be."""
    await fill(page)
    await window(page)
    _, data = await save(page)
    await A.key(page, 'Escape')
    before = await state(page)
    head = json.loads(zipfile.ZipFile(io.BytesIO(data)).read('work.json'))

    async def refused(bytes_, name, why):
        since = await page.ev('window.__said.length')
        await give(page, bytes_, name)
        await A.until(page, f"window.__said.slice({since}).some((s) => s.includes('could not be opened') || s.includes('nothing'))", 20)
        got = await page.ev(f"window.__said.slice({since}).filter(Boolean).at(-1)")
        check(f'{name}: refused, and why', [got, await page.ev(OPEN)], [f'{name} could not be opened: {why}.', []])

    await refused(data[:len(data) // 2], 'half.rtmwork', 'it is damaged, or is something else by that name')
    await refused(b'## A model\n<SPECIES>\nA 1\n', 'text.rtmwork', 'it is damaged, or is something else by that name')
    out = io.BytesIO()
    with zipfile.ZipFile(out, 'w') as z:
        z.writestr('holiday.txt', 'no work at all')
    await refused(out.getvalue(), 'holiday.rtmwork', 'it is no file of work from this page')
    await refused(rewritten(data, {'work.json': json.dumps({**head, 'version': 2})}), 'later.rtmwork', 'it was saved by a later version of the page: load the page again to have that, and open it then')
    await refused(rewritten(data, {'work.json': json.dumps({'format': 'kvot-rtm-work', 'version': 1, 'at': 1})}), 'empty.rtmwork', 'there is nothing in it')
    # One byte of what it lists turned over: the sum says so.
    at = data.index(b'work.json') + 200
    await refused(data[:at] + bytes([data[at] ^ 255]) + data[at + 1:], 'byte.rtmwork', 'it is damaged')
    same('nothing of the page\'s has changed for any of them', await state(page), before)

    # Shut while it is read: nothing of it is put anywhere.
    await give(page, data)
    await A.need(page, "document.getElementById('rtmWork').open", 'the window')
    await ex(page, "const f = RtmWork.files; RtmWork.files = (...a) => { RtmWork.files = f; document.getElementById('rtmWork').close(); window.__shut = true; return f(...a); };")
    await A.press(page, '#rtmWorkGo')
    await A.need(page, "window.__shut && !document.getElementById('rtmWorkParts').querySelector('input[data-part=\"now\"]').disabled", 'its end')
    same('the window shut while the file is read: nothing of it is here', await state(page), before)

    # By another name it is known by what it says of itself.
    await give(page, data, 'work.zip')
    check('called .zip, it is known all the same', await A.settle(page, TITLE, 'Open a file of work') and await A.settle(page, OPEN, ['rtmWork']), ['rtmWork'])
    await A.key(page, 'Escape')

    # A thing in it that is damaged does not take the rest with it.
    z = zipfile.ZipFile(io.BytesIO(data))
    kept = head['kept'][0]['data']
    wrong = rewritten(data, {'databases/mine.dat': None, 'runs/last.bin': z.read('runs/last.bin')[:-8], f'{kept}.json': z.read(f'{kept}.json').replace(b'"cells":1', b'"cells":2')})
    await elsewhere(page)
    await give(page, wrong)
    await A.need(page, "document.getElementById('rtmWork').open", 'the window')
    await A.press(page, '#rtmWorkParts input[data-part="versions"]')
    await take(page)
    after = await state(page)
    note = (await page.ev(NOTES))[0]
    check('what cannot be read is named, with why, and the rest is here', [note.split(' Put the text')[0], after['text'], [m[0] for m in after['models']], after['run'], after['kept'], after['databases']],
          ['Out of work.rtmwork: the text and the settings, 2 earlier texts, 1 model and the table of waters (the Batch tab offers it). Not to be had: the run on show (the numbers of it are not all there), a run that was kept (its numbers are not all there) and a database (it is not in the file).'
           ' The texts of those runs are among the earlier versions.', COLUMN, ['Mine'], None, [], []])
    check('  the texts of the two runs are among the earlier versions', [t in [v[2] for v in after['versions']] for t in (COLUMN, model('One', 0.2))], [True, True])

    # A run whose text has been changed in the file, so that this page makes another model of it; and a letter of a database that is another.
    await elsewhere(page)
    other = COLUMN.replace('CELLS = 12', 'CELLS = 13')
    plain = io.BytesIO()
    with zipfile.ZipFile(plain, 'w', zipfile.ZIP_STORED) as out:
        for path in z.namelist():
            out.writestr(path, other if path == 'runs/last.rtm' else z.read(path))
        out.comment = z.comment
    wrong = plain.getvalue()
    assert wrong.count(b'SOLUTION_MASTER_SPECIES') == 1
    await give(page, wrong.replace(b'SOLUTION_MASTER_SPECIES', b'SOLUTION_MASTER_SPECIE5'))
    await A.need(page, "document.getElementById('rtmWork').open", 'the window')
    await take(page)
    after = await state(page)
    check('a run whose text is another model\'s is not drawn, and a database that is not what was put there is not taken',
          [(await page.ev(NOTES))[0].split('Not to be had: ')[-1].split(' Put the text')[0], after['run'], after['databases']],
          ['a database (it is damaged) and the run on show (this version of the page reads its text as another model). The text of that run is among the earlier versions.', None, []])
    check('  the text of the run is there', other in [v[2] for v in after['versions']])


async def part_ways(page):
    """The other ways into the page: dropped on it, on whatever tab, and among the models. And while a run is going."""
    await fill(page)
    await window(page)
    name, data = await save(page)
    await A.key(page, 'Escape')
    with tempfile.TemporaryDirectory(prefix='rtm-work-') as folder:
        for called, on in ((name, 'model'), (name, 'batch'), ('from a friend.zip', 'help')):
            path = os.path.join(folder, called)
            with open(path, 'wb') as f:
                f.write(data)
            await tab(page, on)
            at = await A.spot_of(page, '.rtm-tabs button[data-tab="time"]')
            for kind in ('dragEnter', 'dragOver', 'drop'):
                await page.call('Input.dispatchDragEvent', {'type': kind, 'x': at[0], 'y': at[1], 'data': {'items': [], 'files': [path], 'dragOperationsMask': 1}}, session=page.sid)
            check(f'{"the file" if called == name else "called .zip,"} dropped on the page at the tab {on}: the window with what is in it', [await A.settle(page, OPEN, ['rtmWork']), (await page.ev(LEAD)).startswith(called + ', saved today ')], [['rtmWork'], True])
            await A.key(page, 'Escape')
    await page.ev("RtmUI.openGallery('mine')")
    await A.need(page, "document.getElementById('rtmGallery').open", 'the window of the models')
    await give(page, data, name, sel='[data-on-change="rtm:mineChosen"]')
    check('given to Add files…, that window makes way for it', await A.settle(page, OPEN, ['rtmWork']), ['rtmWork'])
    await A.key(page, 'Escape')
    await tab(page, 'model')
    await page.ev('RtmUI.state.running = true')
    await give(page, data, name)
    await A.need(page, "document.getElementById('rtmWork').open", 'the window')
    check('while a run is going, the text that would end it says so', next(x for x in await page.ev(LINES) if x[0] == 'now')[4],
          'They take the place of those in the page. Your text is put aside, and you can have both back. What is at work now is ended.')
    await page.ev('RtmUI.state.running = false')
    await A.key(page, 'Escape')


async def part_without(page):
    """What does not go into a file, and why; and a save called off."""
    await A.set_text(page, model('One', 0.2))
    await A.compiled(page)
    await A.run(page)
    await A.set_text(page, model('One', 0.4))
    await A.compiled(page)
    await window(page)
    run = next(x for x in await page.ev(LINES) if x[0] == 'run')
    check('the run of a text that has been changed since does not go along, and it is said what to do', run, ['run', '', False, True, 'Not in the file: it is of the text as it was before you changed it. “Keep this run”, under “Run”, puts it among those that you keep, and they go along.'])
    await shot(page, 'work-without')
    await page.ev("window.showSaveFilePicker = async () => { throw new DOMException('', 'AbortError'); }")
    await A.press(page, '#rtmWorkGo')
    check('a save called off: nothing was saved, and the window stands', [await A.settle(page, SAID, 'Nothing was saved.'), await page.ev(OPEN), await page.ev(GO)], ['Nothing was saved.', ['rtmWork'], ['Save…', False]])
    await A.key(page, 'Escape')
    await A.press(page, '#rtmKeep')
    await A.need(page, "RtmHistory.openStore().beside([]).then((all) => all.length === 1)", 'the run kept')
    # From the window of the runs, with those alone ticked.
    await A.press(page, '[data-on-click="rtm:keptRuns"]')
    await A.press(page, '#rtmKeptRunsSave')
    await A.need(page, "document.getElementById('rtmWork').open", 'the window')
    check('Save as a file…, in the window of the kept runs, has those ticked alone', [[x[0] for x in await page.ev(LINES) if x[2] and not x[3]], await page.ev(OPEN)], [['kept'], ['rtmWork']])
    await A.key(page, 'Escape')
    # And from what is kept here.
    await page.ev("RtmUI.openKeeps ? RtmUI.openKeeps() : document.querySelector('.rtm-help-keeps').click()")
    await A.press(page, '#rtmKeeps [data-on-click="rtm:work"]')
    check('Save everything…, in What is kept here, has all of it', [await A.settle(page, OPEN, ['rtmWork']), [x[0] for x in await page.ev(LINES) if x[2]]], [['rtmWork'], ['now', 'kept', 'versions']])


# Six waters, one of which PHREEQC refuses; two solids in turn, one of a constant that is drawn.
BATCH = """PHASES
Calcite
  CaCO3 = CO3-2 + Ca+2
  -log_k {k}
SOLUTION 1
  temp 25
  pH {pH}
  units mmol/kgw
  Na {Na}
  Cl {Na} charge
  Ca {Ca}
  S(6) 2
  C(4) 1
EQUILIBRIUM_PHASES 1
  {solid} 0 10
SELECTED_OUTPUT
  -reset false
  -pH true
  -totals Ca
  -saturation_indices Calcite Gypsum
END
"""
ROWS = 'id,pH,Na,Ca\n' + ''.join(f'KFM{i:02d} å,{7 + i / 10:.1f},{5 + i},{"x" if i == 4 else 1 + i / 4}\n' for i in range(1, 7))
# All that the page knows of a batch, as one text: numbers that JSON has no word for are named.
WHOLE = """JSON.stringify([RtmUI.pq.batchTable, RtmUI.pq.batchResult], (k, x) => (typeof x === 'number' && (!Number.isFinite(x) || Object.is(x, -0)) ? `number ${Object.is(x, -0) ? '-0' : x}`
  : x === undefined ? 'nothing' : x instanceof Set || x instanceof Map ? [...x] : x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.keys(x).sort().map((n) => [n, x[n]])) : x))"""


async def part_batch(page):
    """A table of waters, and what PHREEQC made of it: each water with each solid and values drawn, and waters drawn at random."""
    await A.compiled(page)
    for how in ('each', 'random'):
        await tab(page, 'batch')
        await A.give_files(page, '#rtmPqBatchFile', [['waters.csv', ROWS]])
        await A.need(page, "RtmUI.pq.batchTable && RtmUI.pq.batchTable.rows.length === 6", 'the table')
        await ex(page, """for (const [id, v] of Object.entries(%s)) { const e = document.getElementById(id); e.value = v; for (const kind of ['input', 'change']) e.dispatchEvent(new Event(kind, { bubbles: true })); }"""
                 % json.dumps({'rtmPqBatchText': BATCH, 'rtmPqBatchWaters': how, 'rtmPqBatchSolids': 'Calcite, Gypsum', 'rtmPqBatchUncertain': 'k normal -8.48 0.1', 'rtmPqBatchDraws': '3', 'rtmPqBatchRealisations': '4'}))
        await A.press(page, '#rtmPqBatchGo')
        await A.need(page, 'RtmUI.pq.batchResult && !RtmUI.pq.batchRunning', 'the end of the batch', 90)
        whole = await page.ev(WHOLE)
        made = await page.ev('[RtmUI.pq.batchResult.runs.length, RtmUI.pq.batchResult.random, RtmUI.pq.batchResult.runs.some((r) => r.said)]')
        await window(page)
        await tick(page, 'now', 'batch')
        name, data = await save(page)
        await A.key(page, 'Escape')
        await elsewhere(page)
        await give(page, data, name)
        await A.need(page, "document.getElementById('rtmWork').open", 'the window')
        await take(page)
        note = (await page.ev(NOTES))[0]
        await tab(page, 'batch')
        await A.press(page, '#rtmPqBatchBring')
        await A.need(page, '!!RtmUI.pq.batchResult', 'the batch')
        check(f'waters {"in turn" if how == "each" else "drawn at random"}: the table, every run and what is said of them are had back, to the letter', [made[0] > 20 if how == 'each' else made[0] == 8, made[1:], (await page.ev(WHOLE)) == whole, 'Not to be had' in note],
              [True, [how == 'random', True if how == 'each' else made[2]], True, False])


async def part_phone(page):
    await fill(page)
    await window(page)
    await A.need(page, f"{LINES}.length === 7", 'every line')
    await shot(page, 'work-phone')
    room = await page.ev("""(() => { const box = document.getElementById('rtmWork'); const b = box.getBoundingClientRect(); const body = box.querySelector('.rtm-win-body');
      return [b.left >= 0 && b.right <= innerWidth && b.bottom <= innerHeight, body.scrollWidth <= body.clientWidth, [...box.querySelectorAll('button:not([hidden])')].every((x) => { const r = x.getBoundingClientRect(); return r.right <= b.right && r.left >= b.left; })]; })()""")
    check('on a phone the window is within the screen, and its button within the window', room, [True, True, True])


part_phone.opens = dict(width=390, height=664, mobile=True)

main({name[5:]: part for name, part in list(globals().items()) if name.startswith('part_')})
