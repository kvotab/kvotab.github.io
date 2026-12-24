#!/usr/bin/env python3
"""The in-page questions that replaced prompt() and confirm() (rbAskText,
rbAskConfirm in rb-utils.js), driven with real key events.

Saving a preset asked for its name with prompt() and deleting one asked
confirm(). In a frame sandboxed without allow-modals -- a VS Code webview is
one -- both return at once without showing anything, so a preset could be
neither saved nor deleted there. The questions are dialogs in the page now:

  * Enter in the name field saves, Escape and Cancel save nothing;
  * the delete question opens on top of the presets window, and an Escape
    that closes it must not close the window as well (the question takes the
    key on the document before anything else sees it);
  * a preset's name is shown as text, so one imported from a file cannot
    become markup in the question.

And the dialogs written in rb.html (putDialogUp in rb-utils.js): a file by its
address, the sample data, the VS Code extension. While one is up the Tab key
goes round in it, Enter in either of the address dialog's fields loads,
Escape closes it wherever the keyboard is in it, as a press on the page behind
does, and the keyboard goes back to where it was.

Start the server and the browser as in README.md, then

    python3 rb/tests/test-ask.py [questions | dialogs]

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


# A group that draws a time chart: its axes are what a preset saves. (Its
# member Ac-227 draws a data preview's histogram, which has none to save.)
GROUP = '/biosphere/vault_A/mire/total'

STATE = """(() => {
  const ask = document.querySelector('.rb-ask');
  const sel = document.getElementById('presetSelect');
  return {
    open: !!ask,
    title: ask ? ask.querySelector('h3').textContent : null,
    message: ask && ask.querySelector('p') ? ask.querySelector('p').textContent : null,
    focused: ask ? (document.activeElement.tagName + ':' + (document.activeElement.textContent || document.activeElement.className)) : null,
    markupInQuestion: ask ? ask.querySelectorAll('img, script, svg, a').length : 0,
    manager: !document.getElementById('presetPanel').hidden,
    names: loadPresets().filter(p => !p.builtIn).map(p => p.name),
    selectedName: sel.options[sel.selectedIndex] ? sel.options[sel.selectedIndex].textContent : null
  };
})()"""


async def key(page, name, code, modifiers=0):
    for kind in ('keyDown', 'keyUp'):
        await page.send('Input.dispatchKeyEvent', {'type': kind, 'key': name, 'code': name, 'modifiers': modifiers,
                                                   'windowsVirtualKeyCode': code})


# Where the keyboard is: the control's id, or what it says
AT = "(() => { const e = document.activeElement; return e.id || e.textContent.trim() || e.tagName; })()"
UP = "[...document.querySelectorAll('.url-dialog-overlay')].filter(d => d.getClientRects().length).map(d => d.id)"
SHIFT = 8


async def dialogs(bws):
    tid, page = await open_page(bws, settle=1)
    ev = page.ev
    try:
        for _ in range(300):
            if await ev("document.readyState === 'complete' && typeof putDialogUp === 'function' && typeof openAddress === 'function'") is True:
                break
            await asyncio.sleep(0.1)
        await ev("(() => { window.__asked = []; openAddress = async (url) => { __asked.push([url, githubToken()]); throw new Error('a stand-in'); }; reportFailure = () => {}; return true; })()")

        # --- a file by its address
        await ev("document.getElementById('rbOpen').focus(); openUrlDialog(); true")
        check('the dialog for an address takes the keyboard to its field', [await ev(UP), await ev(AT)], [['urlDialog'], 'urlInput'])
        # (Safari curls the quotes typed in a field that does not ask it to let them be)
        await page.send('Input.insertText', {'text': 'https://x.se/"a"--b.h5 '})
        await asyncio.sleep(0.5)
        check('  where every letter stays as it is typed', await ev("document.getElementById('urlInput').value"), 'https://x.se/"a"--b.h5 ')
        await ev("document.getElementById('urlInput').value = ''")
        stops = await ev("[...document.querySelectorAll('#urlDialog a[href], #urlDialog button, #urlDialog input, #urlDialog summary')]"
                         ".filter(e => e.checkVisibility()).map(e => e.id || e.textContent.trim())")
        seen = []
        for _ in stops:
            await key(page, 'Tab', 9)
            seen.append(await ev(AT))
        check('Tab goes round in it and does not leave it', [sorted(seen), seen[-1]], [sorted(stops), 'urlInput'])
        await ev("document.getElementById('urlInput').focus()")
        await key(page, 'Tab', 9, SHIFT)
        check('  Shift+Tab from its first goes to its last', await ev(AT), stops[-1])
        await ev("(() => { const d = document.createElement('details'); d.id = 'folded'; d.innerHTML = '<summary>More</summary><button>In it</button>';"
                 " document.querySelector('#urlDialog .url-dialog').append(d); document.getElementById('urlInput').focus(); })()")
        await key(page, 'Tab', 9, SHIFT)
        check('  and not to what is folded away', await ev(AT), 'More')
        await ev("document.getElementById('folded').remove()")

        await ev("document.querySelector('#urlDialog details').open = true; document.getElementById('urlToken').focus()")
        await key(page, 'Escape', 27)
        check('Escape in the field of the token closes it, and the keyboard is back where it was', [await ev(UP), await ev(AT)], [[], 'rbOpen'])

        await ev("openUrlDialog(); document.getElementById('urlInput').value = 'https://github.com/o/r/blob/main/a.h5';"
                 " document.querySelector('#urlDialog details').open = true; document.getElementById('urlToken').focus()")
        await page.send('Input.insertText', {'text': 'not-a-token'})
        await key(page, 'Enter', 13)
        await ev("new Promise(r => setTimeout(r, 200))")
        check('Enter in it loads the file, with the token', await ev('__asked'), [['https://github.com/o/r/blob/main/a.h5', 'not-a-token']])
        check('  one that did not come leaves the dialog up', await ev(UP), ['urlDialog'])
        await ev("rememberGithubToken(''); document.getElementById('urlToken').value = ''; closeUrlDialog()")

        # --- the others, and a press on the page behind
        for name, opened in (('sampleDataDialog', 'openSampleDataDialog'), ('vscodeDialog', 'openVscodeDialog')):
            await ev(f"document.getElementById('rbOpen').focus(); {opened}(); new Promise(r => setTimeout(r, 200))")
            inside = await ev(f"document.getElementById('{name}').contains(document.activeElement)")
            await key(page, 'Escape', 27)
            check(f'{name}: the keyboard is in it, and Escape closes it', [inside, await ev(UP), await ev(AT)], [True, [], 'rbOpen'])
        await ev("openVscodeDialog()")
        for kind in ('mousePressed', 'mouseReleased'):
            await page.send('Input.dispatchMouseEvent', {'type': kind, 'x': 20, 'y': 700, 'button': 'left', 'clickCount': 1})
        check('a press on the page behind closes it', await ev(UP), [])

        # --- one on top of another
        await ev("openVscodeDialog(); openUrlDialog(); true")
        await key(page, 'Escape', 27)
        one = await ev(UP)
        await key(page, 'Escape', 27)
        check('of two that are up Escape closes the one on top, then the other', [one, await ev(UP)], [['vscodeDialog'], []])
        check('nothing on the console', [m for _, m in page.logs if 'stand-in' not in m][:3], [])
    finally:
        await bws.send(json.dumps({'id': 98, 'method': 'Target.closeTarget', 'params': {'targetId': tid}}))
        await bws.recv()


async def questions(bws):
    tid, page = await open_page(bws, settle=6)
    stored = await page.ev("localStorage.getItem('chartPresets')")
    try:
        await page.ev("localStorage.removeItem('chartPresets'); populatePresetDropdown(); true")
        await load_samples(page, ['sample-a.h5'])
        await page.ev("(async () => { await expandAndLoadPath('sample-a.h5', %s);"
                      " findTreeItem(%s, { extra: '.group' }).click(); await new Promise(r => setTimeout(r, 4000)); })()"
                      % (json.dumps(GROUP), json.dumps(GROUP)), timeout=120)
        check('a time chart is drawn to save a view of', await page.ev("!!(currentChartData && currentChartData.axisUnits)"))
        base = (await page.ev(STATE))['names']   # the defaults that are not built in

        # --- saving: the name is asked for in the page --------------------
        await page.ev("saveCurrentAsPreset(); true")
        s = await page.ev(STATE)
        check('Save preset opens a question in the page', (s['open'], s['title']), (True, 'Save preset'))
        check('  with the name field focused', s['focused'], 'INPUT:url-input')
        await page.send('Input.insertText', {'text': 'Long term'})
        await key(page, 'Enter', 13)
        await page.ev("new Promise(r => setTimeout(r, 300))")
        s = await page.ev(STATE)
        check('Enter saves the preset under that name', (s['open'], s['names']), (False, base + ['Long term']))
        check('  and selects it', s['selectedName'], 'Long term')

        await page.ev("saveCurrentAsPreset(); true")
        await page.send('Input.insertText', {'text': 'Not wanted'})
        await key(page, 'Escape', 27)
        await page.ev("new Promise(r => setTimeout(r, 300))")
        s = await page.ev(STATE)
        check('Escape closes it and saves nothing', (s['open'], s['names']), (False, base + ['Long term']))

        await page.ev("saveCurrentAsPreset(); true")
        await page.ev("document.querySelector('.rb-ask .url-btn-cancel').click(); new Promise(r => setTimeout(r, 300))")
        s = await page.ev(STATE)
        check('Cancel closes it and saves nothing', (s['open'], s['names']), (False, base + ['Long term']))

        # --- deleting: the question sits on top of the manager -----------
        pid = await page.ev("loadPresets().find(p => p.name === 'Long term').id")
        delete = ("(() => { openPresetManager(); const row = [...document.querySelectorAll("
                  "'#presetManagerList .preset-row')].find(r => r.dataset.presetId === %s);"
                  " [...row.querySelectorAll('button')].find(b => b.textContent === 'Delete').click();"
                  " return true; })()" % json.dumps(pid))
        await page.ev(delete)
        s = await page.ev(STATE)
        check('Delete asks first, naming the preset',
              (s['open'], s['title'], s['message']), (True, 'Delete preset', 'Delete the preset “Long term”?'))
        check('  with its Delete button focused', s['focused'], 'BUTTON:Delete')
        await key(page, 'Escape', 27)
        await page.ev("new Promise(r => setTimeout(r, 300))")
        s = await page.ev(STATE)
        check('Escape answers no, and leaves the manager open',
              (s['open'], s['manager'], s['names']), (False, True, base + ['Long term']))

        await page.ev("openPresetManager(); true")
        await page.ev(delete)
        await page.ev("document.querySelector('.rb-ask .url-btn-load').click(); new Promise(r => setTimeout(r, 300))")
        s = await page.ev(STATE)
        check('Delete in the question deletes it', (s['open'], s['names']), (False, base))
        await page.ev("closePresetManager(); true")

        # --- a name from a file is text ----------------------------------
        await page.ev("""(() => {
          const presets = loadPresets();
          presets.push({ id: 'user_x', name: '<img src=x onerror="window.__owned=1">', builtIn: false,
                         xScale: 'linear', yScale: 'linear', xMin: null, xMax: null, yMin: null, yMax: null });
          savePresetsToStorage(presets);
          populatePresetDropdown();
          return true;
        })()""")
        await page.ev(delete.replace(json.dumps(pid), json.dumps('user_x')))
        s = await page.ev(STATE)
        check('a name with markup in it is shown as text',
              (s['message'], s['markupInQuestion']), ('Delete the preset “<img src=x onerror="window.__owned=1">”?', 0))
        await page.ev("document.querySelector('.rb-ask .url-btn-cancel').click(); closePresetManager(); true")
        check('  and runs nothing', await page.ev("window.__owned === undefined"))

        check('no console errors throughout', page.logs[:3], [])
    finally:
        await page.ev("(v => { if (v === null) localStorage.removeItem('chartPresets');"
                      " else localStorage.setItem('chartPresets', v); return true; })(%s)" % json.dumps(stored))
        await bws.send(json.dumps({'id': 98, 'method': 'Target.closeTarget',
                                   'params': {'targetId': tid}}))
        await bws.recv()


async def main():
    parts = {'questions': questions, 'dialogs': dialogs}
    ver = json.load(urllib.request.urlopen('http://127.0.0.1:9222/json/version'))
    async with websockets.connect(ver['webSocketDebuggerUrl'], max_size=100 * 1024 * 1024) as bws:
        for part in sys.argv[1:] or parts:
            await parts[part](bws)

    print(f'\n{checks - len(failures)} of {checks} checks passed')
    if failures:
        print('failed: ' + ', '.join(failures))
    return 1 if failures else 0


sys.exit(asyncio.run(main()))
