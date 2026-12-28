"""What comes late: values, files and rows that the page has asked for, and that
come when its reader has gone on to something else.

    python3 resources/tests/serve.py 8893          (from the root of the site)
    Chrome with --remote-debugging-port=9493, headless and --mute-audio
    RB_TEST_HTTP=8893 RB_TEST_CDP=9493 python3 rb/tests/test-late.py [part …]

The parts:
    waits     a dataset chosen in a file that is read as it is looked at, before
              its values are there: the page says so, and what is made of the
              chart meanwhile is of the chart that is on it; the switches; one
              choice overtaken by another; whose axes, and whose preset
    link      a file named in the page's address, and something else chosen
              before it has come; two of them, to be shown as one tree
    visit     the last visit gone on from, and the example, in the same way, and
              something chosen as the files of the visit are being shown
    dialog    an address asked for in a dialog that is put away and opened again
              for another: neither shuts the other's, nor writes in it
    names     two files of one name from two addresses, and one address twice,
              on their way at once
    goes      a name pressed whose row has to be fetched, in a group's contents
              and in a comparison, and another row chosen before it has; and
              where the keyboard is when a file has closed
    handed    a file that another page hands over while the page's own scripts
              are still on their way

What the page waits for is held back here for as long as the test says: between
the question and the answer something is done, as by a reader who does not wait.
"""
import asyncio
import base64
import json
import os
import sys
import tempfile

import h5py
import numpy as np

import page as pages
from page import Browser, check, fixture, report

PARTS = ('waits', 'link', 'visit', 'dialog', 'names', 'goes', 'handed')

WITHIN = r"""
window.__row = (path, fileKey) => findTreeItem(path, { fileKey, root: document.getElementById('tree') });
window.__chosen = () => selectionNow().items.map(({ path }) => path);
window.__marked = () => [...document.querySelectorAll('#tree [aria-selected="true"]')].map(row => row.getAttribute('data-path'));
window.__name = () => document.querySelector('#chartTitle .chart-name')?.textContent || '';
window.__drawn = () => { const l = document.querySelector('.plotly-loading'); return (!l || l.style.display === 'none') && !document.querySelector('#info > .loading'); };
window.__chart = (name) => __name() === name && __drawn() && (document.getElementById('plotlyChart').data || []).length > 0;
window.__lines = () => (document.getElementById('plotlyChart').data || []).filter(line => !line._isCIBand && !line._isSDOMBand).map(line => line._path || line.name);
window.__ticker = () => { const t = document.getElementById('fileLoadTicker'); return t.hidden ? '' : t.querySelector('.ticker-text').textContent; };
window.__busy = () => document.querySelector('.right-panel-content').getAttribute('aria-busy') === 'true';
window.__told = () => { const b = document.querySelector('#failureBanner.show .failure-banner-text'); return b ? b.textContent : ''; };
window.__still = (n) => fileOrder.length === n && document.querySelectorAll('.file-tab').length === n && document.getElementById('tree').getAttribute('aria-busy') !== 'true'
  && document.querySelectorAll('#tree .root-node').length >= Math.min(1, n);
/* What is saved, by its name */
window.__saved = [];
{ const press = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function () { if (this.download) __saved.push(this.download); else press.call(this); }; }
/* What the reader of a file is asked for is held back while __hold says so of it, until __release() */
window.__held = [];
window.__hold = () => false;
window.__holdReader = () => {
  const ask = rbLazyCall;
  rbLazyCall = (what, args) => {
    const answer = ask(what, args);
    return !__hold(what, JSON.stringify(args)) ? answer : new Promise((ok, no) => { __held.push(() => answer.then(ok, no)); });
  };
};
window.__release = () => { __hold = () => false; for (const go of __held.splice(0)) go(); };
"""
LAZILY = "\nlocalStorage.setItem('kvot-rb-lazy', 'always');"


def files_of(where):
    """Three results over time alike in form: one, two and three."""
    t = np.arange(0, 1001, 10.0)
    for name, factor in (('one', 1.0), ('two', 2.5), ('three', 4.0)):
        with h5py.File(f'{where}/{name}.h5', 'w') as f:
            f['time'] = t
            f['time'].attrs['unit'] = 'years'
            f['spread'] = np.sin(np.arange(200.0))
            for group in ('bio/areaA', 'bio/areaB', 'dose'):
                g = f.create_group(group)
                g.attrs.update({'IndexLists': ['Radionuclides'], 'time_dependent': 'TRUE', 'unit': 'Bq'})
                for nuclide, peak in (('Cs-137', 300), ('I-129', 700)):
                    d = g.create_dataset(nuclide, data=factor * np.exp(-((t - peak) / 120) ** 2))
                    d.attrs.update({'unit': 'Bq', 'time_dependent': 'TRUE'})


async def with_files(browser, folder, names, before=WITHIN + LAZILY, address='/rb.html', hold=None):
    """The files dropped on the page, and their trees open."""
    page = await browser.page(pages.HTTP + address, before=before, hold=hold)
    if names:
        await page.drop([f'{folder}/{name}' for name in names])
        await page.until(f'__still({len(names)})', 'the files open')
        await page.ev("(async () => { for (const root of document.querySelectorAll('#tree .root-node')) { const row = setGroupOpen(root, true); if (row) await row; await openGroupsBelow(root); } })()")
        await page.ev('__holdReader()')
    return page


async def choose(page, path, file_key='one.h5'):
    await page.click(f'(__row({json.dumps(path)}, {json.dumps(file_key)}))')


async def export(page, words):
    """A way of the chart's Export menu, by its words."""
    await page.click('#chartExport')
    await page.click(f"[...document.querySelectorAll('.tree-menu [role=\"menuitem\"], [role=\"menu\"] [role=\"menuitem\"]')].find(way => way.offsetParent && way.textContent.startsWith({json.dumps(words)}))")


RANGE = "document.getElementById('plotlyChart')._fullLayout.xaxis.range.map(Math.round)"
VALUES = "__hold = (what) => what === 'values' || what === 'part'; true"


async def of_waits(browser, folder):
    print('\na dataset whose values are not there yet')
    page = await with_files(browser, folder, ['one.h5', 'two.h5', 'three.h5'])
    await choose(page, '/bio/areaA/Cs-137')
    await page.until("__chart('Cs-137')", 'the first chart')
    await page.ev(VALUES)
    await page.ev("""(() => {
      const panel = document.querySelector('.right-panel-content');
      document.addEventListener('pointerdown', () => { window.__at = performance.now(); }, true);
      new MutationObserver(() => { if (__busy() && !window.__said) window.__said = performance.now() - __at; }).observe(panel, { attributes: true });
    })()""")
    await choose(page, '/dose/I-129')
    await page.until('__held.length', 'its values asked for')
    check('its row is marked at once', await page.ev('__marked()'), ['/dose/I-129'])
    await page.until('__busy()', 'the page says that it waits')
    check('  that it is read is said after a moment, not before', await page.ev('__said >= 390'))
    check('  and what', await page.ev('__ticker()'), 'Reading I-129…')
    await page.until("getComputedStyle(document.querySelector('.right-panel-content')).opacity === '0.45'", 'the chart before it dimmed')
    check('the chart before it is on the page, by its own name', await page.ev('[__name(), __lines(), document.querySelector("#info .rb-path").textContent]'), ['Cs-137', ['/bio/areaA/Cs-137'], '/bio/areaA/Cs-137'])

    print('\nwhat is made of the chart meanwhile')
    for words in ('Save as PNG', 'Save as SVG', 'Download the data as CSV', 'Download the data and the chart as Excel'):
        saved = await page.ev('__saved.length')
        await export(page, words)
        await page.until(f'__saved.length > {saved}', words)
    check('a picture, a drawing, its data and a workbook are called what the chart is of', await page.ev('__saved.splice(0)'),
          ['areaA_Cs-137_one.png', 'areaA_Cs-137_one.svg', 'areaA_Cs-137_one.csv', 'areaA_Cs-137_one.xlsx'])
    await export(page, 'Python for this chart')
    await page.until("document.getElementById('pythonDialog').getClientRects().length", 'the script')
    check('  and so is the script', await page.ev("[_pythonScript.fileName, (/CHART = \"([^\"]*)\"/.exec(document.getElementById('pythonCode').textContent) || ['', ''])[1]]"), ['areaA_Cs-137_one.py', '/bio/areaA/Cs-137'])
    await page.key('Escape')
    check('  and the paper', await page.ev("(() => { dispatchEvent(new Event('beforeprint')); const name = document.title, seen = getComputedStyle(document.querySelector('.right-panel-content')).opacity; dispatchEvent(new Event('afterprint')); return [name, seen]; })()"), ['areaA_Cs-137_one', '1'])
    check('the choice has not moved for it', await page.ev('[__chosen(), __marked()]'), [['/dose/I-129'], ['/dose/I-129']])
    await page.ev('__release()')
    await page.until("__chart('I-129')", 'its own chart')
    check('when it has come it is drawn, and nothing says that it is read', await page.ev('[__lines(), document.querySelector("#info .rb-path").textContent, __ticker(), __busy()]'), [['/dose/I-129'], '/dose/I-129', '', False])
    await export(page, 'Download the data as CSV')
    await page.until('__saved.length', 'its data')
    check('  and what is made of it is called after it', await page.ev('__saved.splice(0)'), ['dose_I-129_one.csv'])

    print('\na switch of the chart, meanwhile')
    await choose(page, '/bio/areaA')
    await page.until("__chart('areaA')", 'a chart of a group')
    was = await page.ev('__lines()')
    on = await page.ev("document.getElementById('showTotal').checked")
    await page.ev(VALUES)
    await choose(page, '/dose')
    await page.until('__busy()', 'the next is read')
    await page.click('#showTotal')
    await page.ev('new Promise(done => setTimeout(done, 300))')
    check('the chart that is there stays whole', await page.ev("[__name(), __lines(), document.getElementById('chartLeftOut').hidden]"), ['areaA', was, True])
    await page.ev('__release()')
    await page.until("__chart('dose')", 'its own chart')
    check('  and the next is drawn as the switch stands', await page.ev("[document.getElementById('showTotal').checked, __lines().length]"), [not on, 2 if on else 3])

    print('\none choice overtaken by another')
    await page.ev("__hold = (what, args) => what === 'values' && /areaB|two/.test(args); true")
    await page.ev('window.__names = []; new MutationObserver(() => { const name = document.querySelector("#chartTitle").textContent; if (__names[__names.length - 1] !== name) __names.push(name); }).observe(document.getElementById("chartTitle"), { childList: true, subtree: true })')
    await choose(page, '/bio/areaB/Cs-137')
    await page.until('__held.length', 'the first asked for')
    await page.until('__busy()', 'the page says so')
    await choose(page, '/bio/areaB/I-129')
    await page.until('__held.length > 1', 'the second asked for')
    await page.until("__ticker() === 'Reading I-129…'", 'the second named')
    await page.ev('__release()')
    await page.until("__chart('I-129')", 'the second')
    check('only the last one chosen is drawn', await page.ev('[__names, __lines()]'), [['I-129 /bio/areaB in one.h5'], ['/bio/areaB/I-129']])
    await page.ev("__hold = (what, args) => what === 'values' && /areaB/.test(args); true")
    await choose(page, '/bio/areaB', 'two.h5')
    await page.until('__busy()', 'a third asked for')
    await choose(page, '/dose/I-129')
    await page.until("__chart('I-129') && __lines()[0] === '/dose/I-129'", 'one that is there already')
    check('one that is there already is drawn at once, and the sign goes', await page.ev('[__ticker(), __busy(), __held.length > 0]'), ['', False, True])
    await page.ev('__release()')
    await page.ev('new Promise(done => setTimeout(done, 300))')
    check('  the one before it comes, and changes nothing', await page.ev('[__name(), __lines(), __marked()]'), ['I-129', ['/dose/I-129'], ['/dose/I-129']])
    await page.ev("__hold = (what, args) => what === 'values' && /areaB/.test(args); true")
    await choose(page, '/bio/areaB/Cs-137', 'three.h5')
    await page.until('__busy()', 'another asked for')
    await page.click("(__row('/bio/areaB/Cs-137', 'three.h5'))", modifiers=4)
    await page.until('__chosen().length === 0', 'taken back')
    check('one taken back while it is read: nothing is chosen, and nothing says that it is read', await page.ev("[document.getElementById('plotlyChart').getClientRects().length, __marked(), __ticker(), __busy()]"), [0, [], '', False])
    await page.ev('__release()')
    await page.ev('new Promise(done => setTimeout(done, 300))')
    check('  and when it has come it is not drawn', await page.ev("[document.getElementById('plotlyChart').getClientRects().length, __marked()]"), [0, []])

    print('\na chart that Excel has none like')
    await choose(page, '/spread')
    await page.until("__chart('spread')", 'the spread of the values')
    await page.ev(VALUES)
    await choose(page, '/bio/areaA/Cs-137', 'three.h5')
    await page.until('__busy()', 'another is read')
    await page.ev('__saved.length = 0')
    await export(page, 'Download the values as Excel')
    await page.until('__saved.length', 'the workbook')
    check('the workbook is of the values that the chart shows', await page.ev('__saved.splice(0)'), ['one_spread.xlsx'])
    await page.ev('__release()')
    await page.until("__chart('Cs-137')", 'the other')
    await choose(page, '/dose/I-129')
    await page.until("__chart('I-129') && __lines()[0] === '/dose/I-129'", 'the one before it')

    print('\nwhose axes')
    await page.ev("Plotly.relayout('plotlyChart', { 'xaxis.range': [200, 600] }).then(() => true)")
    await page.until("document.getElementById('presetSelect').value !== 'default'", 'the zoom seen')
    await page.ev(VALUES)
    await choose(page, '/bio/areaA/I-129', 'two.h5')
    await page.until('__busy()', 'another file\'s is read')
    await page.click('.file-tab[data-file="three.h5"] .file-tab-check')
    await page.until("document.querySelectorAll('#tree .root-node').length === 2 && document.getElementById('tree').getAttribute('aria-busy') !== 'true'", 'a third file put away')
    kept = await page.ev('(() => { const { selection, axes } = visitNow(); return [selection.items.map(({ path }) => path), axes]; })()')
    check('of a chart not drawn yet no axes are kept', kept, [['/bio/areaA/I-129'], None])
    await page.ev('__release()')
    await page.until("__chart('I-129') && __lines()[0] === '/bio/areaA/I-129'", 'its chart')
    await page.until("document.getElementById('plotlyChart')._fullLayout", 'its axes')
    check('  and it is not drawn with those of the chart before it', await page.ev(RANGE), [0, 1000])

    print('\nwhose preset')
    await page.ev("Plotly.relayout('plotlyChart', { 'xaxis.range': [300, 500] }).then(() => true)")
    await page.until("document.getElementById('presetSelect').value !== 'default'", 'the zoom seen')
    await page.ev(VALUES)
    await choose(page, '/bio/areaA/Cs-137', 'two.h5')
    await page.until('__held.length', 'another is read')
    await page.click('[data-on-click="saveCurrentAsPreset"]')
    await page.until("document.activeElement.matches('input') && document.activeElement.closest('[role=\"dialog\"], dialog, .rb-ask')", 'asked for a name')
    await page.ev('__release()')
    await page.until("__chart('Cs-137')", 'the other drawn, behind the question')
    await page.type('mine')
    await page.key('Enter')
    await page.until("loadPresets().some(p => p.name === 'mine')", 'the preset kept')
    check('the axes saved are those that were on the page when it was asked for', await page.ev("(() => { const p = loadPresets().find(p => p.name === 'mine'); return [Math.round(p.xMin), Math.round(p.xMax)]; })()"), [300, 500])
    check('  and the chart drawn since is not said to have them', await page.ev(f"[document.getElementById('presetSelect').value, {RANGE}]"), ['default', [0, 1000]])
    check('nothing on the console', page.logs, [])
    await page.close()


def held_address(name, gate, answer=None):
    """Requests for a fixture by its name (and the words after its ?), held until the gate is open."""
    def handler(url, _kind):
        return (gate, answer) if url.endswith('/' + name) else None
    return handler


ADDRESS = '/rb/tests/fixtures/sample-a.h5'


async def of_link(browser, folder):
    print('\na file that a link names, and something else chosen before it has come')
    gate = asyncio.Event()
    page = await with_files(browser, folder, [], before=WITHIN, address=f'/rb.html#url={pages.HTTP}{ADDRESS}&path=/time', hold=held_address('sample-a.h5', gate))
    await page.until("/^Loading|^Opening|^0/.test(__ticker()) || /Opening/.test(document.getElementById('rbExpected').textContent)", 'the page says that it is opened')
    await page.drop([fixture('lzf.h5')])
    await page.until('__still(1)', 'a file dropped meanwhile')
    await choose(page, '/x', 'lzf.h5')
    await page.until("__name() === 'x' && __drawn()", 'something in it chosen')
    gate.set()
    await page.until('__still(2) && __ticker() === ""', 'the file of the link')
    await page.ev('new Promise(done => setTimeout(done, 300))')
    check('what was chosen stays so', await page.ev('[__chosen(), __name(), __marked()]'), [['/x'], 'x', ['/x']])
    check('  and what the link names is told of', await page.ev('__told()'), 'What the link names is open, and not selected, as you had chosen something else by then: /time in sample-a.h5.')
    await page.close()

    print('\nand nothing else chosen')
    gate = asyncio.Event()
    page = await with_files(browser, folder, [], before=WITHIN, address=f'/rb.html#url={pages.HTTP}{ADDRESS}&path=/time', hold=held_address('sample-a.h5', gate))
    await page.drop([fixture('lzf.h5')])
    await page.until('__still(1)', 'a file dropped meanwhile, and only looked at')
    gate.set()
    await page.until('__still(2) && __chosen().length', 'the file of the link')
    check('what the link names is selected', await page.ev('[__chosen(), __told()]'), [['/time'], ''])
    check('nothing on the console', page.logs, [])
    await page.close()

    print('\na link with two files, that asks for one tree of both')
    for meanwhile in (True, False):
        gate = asyncio.Event()
        page = await with_files(browser, folder, [], before=WITHIN, address=f'/rb.html#url={pages.HTTP}{ADDRESS}&url={pages.HTTP}{ADDRESS.replace("sample-a", "sample-b")}&trees=union&path=/time',
                                hold=held_address('sample-a.h5', gate))
        await page.drop([fixture('lzf.h5')])
        await page.until('__still(1)', 'a file dropped meanwhile')
        if meanwhile:
            await choose(page, '/x', 'lzf.h5')
            await page.until("__name() === 'x' && __drawn()", 'something in it chosen')
        gate.set()
        await page.until('__still(3) && __ticker() === ""', 'the files of the link')
        if meanwhile:
            await page.ev('new Promise(done => setTimeout(done, 300))')
            check('something chosen meanwhile: the tree stays as its reader has it, and what was chosen with it', await page.ev('[getTreeMode(), __chosen(), __marked()]'), ['separated', ['/x'], ['/x']])
        else:
            await page.until('__chosen().length', 'what the link names')
            check('nothing chosen: one tree, as the link says', await page.ev('[getTreeMode(), __chosen()]'), ['union', ['/time']])
        await page.close()


async def of_visit(browser, folder):
    print('\nthe last visit, and something else chosen before its files have come')
    gate = asyncio.Event()
    gate.set()
    page = await with_files(browser, folder, [], before=WITHIN, hold=held_address('sample-a.h5', gate))
    await page.ev(f"openAddress('{pages.HTTP}{ADDRESS}').then(() => showOpenedFiles())")
    await page.until('__still(1)', 'a file from an address')
    await choose(page, '/time', 'sample-a.h5')
    await page.until("__name() === 'time' && __drawn()", 'something in it')
    await page.ev("document.getElementById('histLogScale').checked = !document.getElementById('histLogScale').checked; writeVisit()")
    gate.clear()
    await page.again()
    await page.until("document.querySelector('.rb-visit-go')", 'the visit offered')
    await page.click('.rb-visit-go')
    await page.until("__ticker() !== ''", 'its file asked for')
    await page.drop([fixture('lzf.h5')])
    await page.until('__still(1)', 'a file dropped meanwhile')
    await choose(page, '/x', 'lzf.h5')
    await page.until("__name() === 'x' && __drawn()", 'something in it chosen')
    gate.set()
    await page.until('__still(2) && __ticker() === ""', 'the file of the visit')
    await page.ev('new Promise(done => setTimeout(done, 300))')
    check('what was chosen stays so', await page.ev('[__chosen(), __name(), __told()]'), [['/x'], 'x', ''])
    check('  and the page is as its reader has it, with the file of the visit after theirs', await page.ev("[fileOrder.slice(), document.getElementById('histLogScale').checked]"), [['lzf.h5', 'sample-a.h5'], False])
    check('nothing on the console', page.logs, [])
    await page.close()

    print('\nand something chosen while the files of the visit are being shown')
    page = await with_files(browser, folder, [], before=WITHIN)
    await page.ev(f"openAddress('{pages.HTTP}{ADDRESS}').then(() => showOpenedFiles())")
    await page.until('__still(1)', 'a file from an address')
    await choose(page, '/time', 'sample-a.h5')
    await page.until("__name() === 'time' && __drawn()", 'something in it')
    await page.ev('writeVisit()')
    await page.again()
    await page.until("document.querySelector('.rb-visit-go')", 'the visit offered')
    await page.ev('waitForH5Wasm().then(() => { const show = showOpenedFiles; window.__shown = null; showOpenedFiles = async (...of) => { await show(...of); await new Promise(done => { __shown = done; }); showOpenedFiles = show; }; })')
    await page.click('.rb-visit-go')
    await page.until('window.__shown', 'its file is in the tree')
    await choose(page, '/geosphere', 'sample-a.h5')
    await page.until("__chosen()[0] === '/geosphere'", 'something else in it chosen')
    await page.ev('__shown()')
    await page.ev('new Promise(done => setTimeout(done, 300))')
    check('what was chosen stays so', await page.ev('[__chosen(), __marked()]'), [['/geosphere'], ['/geosphere']])
    await page.close()

    print('\nthe example')
    page = await with_files(browser, folder, [], before=WITHIN)
    await page.ev('waitForH5Wasm().then(() => { const make = exampleBytes; window.__made = null; exampleBytes = async (name) => { await new Promise(done => { __made = done; }); exampleBytes = make; return make(name); }; })')
    await page.click('[data-on-click="openExample"]')
    await page.until('window.__made', 'it is being made')
    await page.drop([fixture('lzf.h5')])
    await page.until('__still(1)', 'a file dropped meanwhile')
    await choose(page, '/x', 'lzf.h5')
    await page.until("__name() === 'x' && __drawn()", 'something in it chosen')
    await page.ev('__made()')
    await page.until('__still(3) && __ticker() === ""', 'the example')
    await page.ev('new Promise(done => setTimeout(done, 300))')
    check('what was chosen stays so', await page.ev('[__chosen(), __name()]'), [['/x'], 'x'])
    await page.close()


UP = "document.getElementById('urlDialog').getClientRects().length > 0"
DIALOG = f"[{UP}, document.getElementById('urlInput').value, document.getElementById('urlLoadBtn').disabled, document.getElementById('urlError').textContent]"


async def ask_for(page, address):
    """An address typed in the dialog, and Load pressed."""
    await page.ev('openUrlDialog()')
    await page.click('#urlInput')
    await page.ev("document.activeElement.value = ''")
    await page.send('Input.insertText', text=address)
    await page.click('#urlLoadBtn')


async def of_dialog(browser, folder):
    print('\nan address asked for in a dialog that is put away, and opened again')
    gate = asyncio.Event()
    page = await with_files(browser, folder, [], before=WITHIN, hold=held_address('sample-a.h5', gate))
    await ask_for(page, pages.HTTP + ADDRESS)
    await page.until("document.getElementById('urlLoadBtn').disabled", 'it is loading')
    await page.key('Escape')
    await page.until(f'!({UP})', 'put away')
    await page.ev('openUrlDialog()')
    await page.click('#urlInput')
    await page.send('Input.insertText', text='https://a.example/mine.h5')
    check('the next one can be used while the first loads', await page.ev(DIALOG), [True, 'https://a.example/mine.h5', False, ''])
    gate.set()
    await page.until("__still(1)", 'the first file')
    await page.ev('new Promise(done => setTimeout(done, 300))')
    check('  and stays, with what is typed in it, when that has come', await page.ev(DIALOG), [True, 'https://a.example/mine.h5', False, ''])
    await page.key('Escape')
    await page.close()

    print('\nthe same, and the first cannot be had')
    gate = asyncio.Event()
    page = await with_files(browser, folder, [], before=WITHIN, hold=held_address('sample-a.h5', gate, (404, 'text/plain', b'')))
    await ask_for(page, pages.HTTP + ADDRESS)
    await page.until("document.getElementById('urlLoadBtn').disabled", 'it is loading')
    await page.key('Escape')
    await page.ev('openUrlDialog()')
    await page.click('#urlInput')
    await page.send('Input.insertText', text='https://a.example/mine.h5')
    gate.set()
    await page.until("__told() !== '' || document.getElementById('urlError').textContent !== ''", 'it is told of')
    check('it is told of on the page, by its name, and not in the dialog of the other', [await page.ev("__told().startsWith('sample-a.h5 could not be opened')"), await page.ev(DIALOG)], [True, [True, 'https://a.example/mine.h5', False, '']])
    await page.key('Escape')

    print('\nand in a dialog that stays')
    await ask_for(page, pages.HTTP + ADDRESS)
    await page.until("document.getElementById('urlError').textContent !== ''", 'the answer')
    check('there it is said, and Load can be pressed again', await page.ev(f"({DIALOG}).map((is, i) => (i === 3 ? is.startsWith('The file could not be opened') : is))"), [True, pages.HTTP + ADDRESS, False, True])
    await page.close()


async def of_names(browser, folder):
    print('\ntwo files of one name, on their way at once')
    gate = asyncio.Event()
    asked = []

    def hold(url, _kind):
        if '/sample-a.h5?' in url:
            asked.append(url.split('?')[1])
            return gate
        return None
    page = await with_files(browser, folder, [], before=WITHIN, hold=hold)
    for which in ('one', 'two', 'one'):
        await ask_for(page, f'{pages.HTTP}{ADDRESS}?{which}')
        await page.until("document.getElementById('urlLoadBtn').disabled", 'it is loading')
        await page.key('Escape')
        await page.until(f'!({UP})', 'put away')
    gate.set()
    await page.until('__still(2)', 'both open')
    await page.ev('new Promise(done => setTimeout(done, 300))')
    check('both open, each by a name of its own', await page.ev("fileOrder.map(key => [key, sourceOf(key).url.split('?')[1]]).sort()"), [['sample-a (2).h5', 'two'], ['sample-a.h5', 'one']])
    check('  and the address asked for twice was fetched once', sorted(asked), ['one', 'two'])
    check('nothing on the console', page.logs, [])
    await page.close()


async def of_goes(browser, folder):
    print('\na name pressed whose row has to be fetched')
    page = await with_files(browser, folder, [], before=WITHIN)
    await page.drop([f'{folder}/one.h5'])
    await page.until('__still(1)', 'a file open')
    await page.ev("(async () => { const row = setGroupOpen(document.querySelector('#tree .root-node'), true); if (row) await row; })()")
    await choose(page, '/bio')
    await page.until("[...document.querySelectorAll('#info .rb-contents-go')].some(b => b.textContent.includes('areaB'))", 'what is in a group')
    await page.ev("(() => { const load = loadGroupChildren; window.__rows = []; loadGroupChildren = (...of) => new Promise((ok, no) => { __rows.push(() => load(...of).then(ok, no)); }); window.__fetched = () => { loadGroupChildren = load; for (const go of __rows.splice(0)) go(); }; })()")
    await page.click("[...document.querySelectorAll('#info .rb-contents-go')].find(b => b.textContent.includes('areaB'))")
    await page.until('__rows.length', 'its row asked for')
    await choose(page, '/time')
    await page.until("__name() === 'time' && __drawn()", 'another row chosen')
    await page.ev('__fetched()')
    await page.until("__row('/bio/areaB', 'one.h5')", 'the row')
    await page.ev('new Promise(done => setTimeout(done, 300))')
    check('what was chosen last stays so', await page.ev('[__chosen(), __marked()]'), [['/time'], ['/time']])
    await choose(page, '/bio')
    await page.until("[...document.querySelectorAll('#info .rb-contents-go')].some(b => b.textContent.includes('areaB'))", 'the group again')
    await page.click("[...document.querySelectorAll('#info .rb-contents-go')].find(b => b.textContent.includes('areaB'))")
    await page.until("__chosen()[0] === '/bio/areaB'", 'gone to')
    check('  and a name alone is gone to', await page.ev('__marked()'), ['/bio/areaB'])
    await page.close()

    print('\na name pressed in a comparison')
    page = await with_files(browser, folder, ['one.h5', 'two.h5'])
    await page.ev("openComparison(['one.h5', 'two.h5'].map(fileKey => ({ fileKey, base: '/' }))); true")
    await page.click("[...document.querySelectorAll('#comparePanel button')].find(b => b.textContent === 'Compare')")
    await page.until("_comparison.state !== 'running' && document.querySelector('#comparePanel tr[data-rel=\"dose/Cs-137\"] button')", 'the files compared')
    await page.ev("(() => { const ask = compareNode; window.__nodes = []; compareNode = (...of) => new Promise((ok, no) => { __nodes.push(() => ask(...of).then(ok, no)); }); window.__told2 = () => { compareNode = ask; for (const go of __nodes.splice(0)) go(); }; })()")
    await page.click('#comparePanel tr[data-rel="dose/Cs-137"] button')
    await page.until('__nodes.length', 'its rows asked for')
    await choose(page, '/time')
    await page.until("__name() === 'time' && __drawn()", 'another row chosen')
    await page.ev('__told2()')
    await page.ev('new Promise(done => setTimeout(done, 300))')
    check('what was chosen last stays so', await page.ev('[__chosen(), __marked()]'), [['/time'], ['/time']])
    await page.click('#comparePanel tr[data-rel="dose/Cs-137"] button')
    await page.until("__chosen().length === 2", 'gone to')
    check('  and else the two are drawn together', await page.ev('__chosen()'), ['/dose/Cs-137', '/dose/Cs-137'])
    await page.close()

    print('\na file closed by the keyboard')
    page = await with_files(browser, folder, ['one.h5', 'two.h5'])
    await page.ev("(() => { const remove = removeFile; removeFile = async (...of) => { await new Promise(done => { window.__closing = done; }); removeFile = remove; return remove(...of); }; })()")
    await page.ev("document.querySelector('.file-tab[data-file=\"one.h5\"] .file-tab-check').focus()")
    await page.key('Delete')
    await page.until('window.__closing', 'it is being closed')
    await page.click('#treeSearch')
    await page.type('Cs')
    await page.ev('__closing()')
    await page.until('__still(1)', 'closed')
    await page.ev('new Promise(done => setTimeout(done, 300))')
    await page.type('-137')
    check('who has gone on to the search has the keyboard there still', await page.ev("[document.activeElement.id, document.getElementById('treeSearch').value]"), ['treeSearch', 'Cs-137'])
    await page.ev("emptySearch(); document.querySelector('.file-tab[data-file=\"two.h5\"] .file-tab-check').focus()")
    await page.key('Delete')
    await page.until('fileOrder.length === 0', 'the last one closed')
    await page.until("document.activeElement.id === 'rbOpen'", 'the keyboard on Open')
    check('  and else it goes to the next box, or to Open', await page.ev('document.activeElement.id'), 'rbOpen')
    check('nothing on the console', page.logs, [])
    await page.close()


async def of_handed(browser, folder):
    print('\na file handed over while the last of the page\'s scripts are on their way')
    with open(f'{folder}/one.h5', 'rb') as f:
        sent = base64.b64encode(f.read()).decode()
    for late in ('rb-smui.js', 'rb-offline.js'):
        gate, asked = asyncio.Event(), asyncio.Event()

        def hold(url, _kind):
            if f'/{late}' not in url:
                return None
            asked.set()
            return gate
        page = await browser.page('/rb/tests/handoff-demo.html', hold=hold, wait=False)
        await page.until("document.readyState === 'complete'", 'the page that sends it')
        # It sends the file the moment it hears that the Data Browser listens.
        await page.ev("""(() => {
          window.__came = [];
          const frame = document.createElement('iframe');
          const bytes = Uint8Array.from(atob(%s), c => c.charCodeAt(0)).buffer;
          let gone = false;
          window.addEventListener('message', ({ data, origin }) => {
            if (!data || origin !== location.origin) return;
            if (data.kvot === 'rb-ready' && !gone) { gone = true; frame.contentWindow.postMessage({ kvot: 'rb-open', name: 'one.h5', buffer: bytes }, origin, [bytes]); }
            if (data.kvot === 'rb-opened') __came.push(['opened', data.names]);
            if (data.kvot === 'rb-error') __came.push(['refused', data.message]);
          });
          frame.id = 'browser';
          frame.style.cssText = 'width: 1200px; height: 800px;';
          frame.src = '/rb.html#handoff=' + encodeURIComponent(location.origin);
          document.body.append(frame);
        })()""" % json.dumps(sent))
        await asyncio.wait_for(asked.wait(), 60)
        await page.ev('new Promise(done => setTimeout(done, 700))')
        gate.set()
        await page.until('__came.length', 'an answer')
        check(f'{late} comes last: the file is opened', await page.ev('__came'), [['opened', ['one.h5']]])
        check('nothing on the console', page.logs, [])
        await page.close()


async def main():
    asked = sys.argv[1:] or PARTS
    unknown = [part for part in asked if part not in PARTS]
    if unknown:
        sys.exit(f'no part called {unknown[0]}: the parts are {", ".join(PARTS)}')
    with tempfile.TemporaryDirectory() as folder:
        files_of(folder)
        async with Browser() as browser:
            for part, run in (('waits', of_waits), ('link', of_link), ('visit', of_visit), ('dialog', of_dialog), ('names', of_names), ('goes', of_goes), ('handed', of_handed)):
                if part in asked:
                    await run(browser, os.path.realpath(folder))
    return report()


if __name__ == '__main__':
    sys.exit(asyncio.run(main()))
