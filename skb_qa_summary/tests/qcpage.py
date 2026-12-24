"""What the page tests of skb_qa_summary.html share: a tab of headless Chrome, and the folders they read.

The folders are written anew for each run, in a temporary place, with
openpyxl; nothing is checked in. A Page drives one tab over Chrome's debugging
port, so each test has a tab of its own and several can run at the same time.

rb/tests/webkit.py answers in Chrome's place with Safari's engine: page.safari
is true there, and the checks of what it has no counterpart to are left out.
"""
import asyncio
import base64
import json
import os
import shutil
import sys
import tempfile
import urllib.request

import websockets
from openpyxl import Workbook

HTTP = int(os.environ.get('QC_HTTP_PORT', '8765'))
CDP = int(os.environ.get('QC_CDP_PORT', '9222'))
URL = f'http://127.0.0.1:{HTTP}/skb_qa_summary.html'
# How long a wait may last, in seconds: a loaded machine needs the time, whoever is at work on the page can do with less.
LIMIT = float(os.environ.get('QC_WAIT', '20'))

ROOT = 'QC granskning'
QC_HEAD = ['ID', 'Value', 'QC reviewer', 'QC comment', 'QC status']


# ---- Folders ------------------------------------------------------------------------------
def book(path, sheets):
    """A workbook at path; sheets maps a sheet name to its rows, top first (None: an empty row)."""
    os.makedirs(os.path.dirname(path), exist_ok=True)
    wb = Workbook()
    wb.remove(wb.active)
    for name, rows in sheets.items():
        ws = wb.create_sheet(name)
        for r, row in enumerate(rows, 1):
            for c, value in enumerate(row or [], 1):
                if value is not None:
                    cell = ws.cell(row=r, column=c, value=value)
                    if cell.data_type == 'f':
                        cell.data_type = 's'  # a text that begins with "=", not a formula
    wb.save(path)


def junk(path, data=b'not a workbook at all'):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, 'wb') as f:
        f.write(data)


def build_tree(base, xls_bytes):
    """The fixture folders, and the rows the page must find in ROOT."""
    root = os.path.join(base, ROOT)
    data_sheet = [['a', 'b', 'c']] + [[i, i * 2, i * 3] for i in range(50)]
    book(os.path.join(root, 'PSAR 2024', 'params.xlsx'), {
        'Params': [QC_HEAD] + [['p1', 1, 'revA', '', 'OK-PSAR']] * 3 + [['p2', 2, 'revB', 'check unit', 'Preliminary']] * 2,
        'Data': data_sheet,
    })
    book(os.path.join(root, 'PSAR 2025', 'params.xlsx'), {
        'Data': data_sheet,
        'Params': [QC_HEAD, ['p1', 1, 'revA', '', 'OK-FSAR'], ['p3', 3, 'revC', '', 'In review'], ['p3', 3, 'revD', '', 'OK-PSAR']],
    })
    book(os.path.join(root, 'PSAR 2025', 'äldre', 'legacy.xlsm'), {
        'QA': [['ID', 'QA reviewer', 'QA comment', 'QA status'], ['p4', 'revD', 'old heading', 'OK-UPSAR']],
    })
    # The header in row 3, rows 1 and 2 empty: the sheet's range starts there.
    book(os.path.join(root, 'PSAR 2025', 'offset.xlsx'), {
        'Lower': [None, None, ['ID', 'QC reviewer', 'QC comment', 'QC status'],
                  ['p6', 'revA', '', 'OK-PSAR'], ['p7', 'revA', '', 'Preliminary']],
    })
    junk(os.path.join(root, 'PSAR 2025', 'gammal.xls'), xls_bytes)
    book(os.path.join(root, 'notes.xlsx'), {'Notes': [['Topic', 'Text'], ['x', 'y']]})
    junk(os.path.join(root, '~$params.xlsx'), b'\x05owner' + b'\x00' * 150)
    junk(os.path.join(root, '._notes.xlsx'), b'\x00\x05\x16\x07' + b'\x00' * 60)
    book(os.path.join(root, '.hidden', 'secret.xlsx'), {'Params': [QC_HEAD, ['p99', 0, 'revZ', '', 'OK-PSAR']]})
    junk(os.path.join(root, 'readme.txt'), b'plain text')

    book(os.path.join(base, 'Trasig', 'ok.xlsx'), {'Params': [QC_HEAD, ['p8', 8, 'revA', '', 'OK-PSAR']]})
    # A workbook cut short. Plain text would not do: SheetJS reads it as a one-cell sheet.
    with open(os.path.join(base, 'Trasig', 'ok.xlsx'), 'rb') as f:
        junk(os.path.join(base, 'Trasig', 'broken.xlsx'), f.read()[:2000])
    junk(os.path.join(base, 'Tom', 'readme.txt'), b'nothing here')
    book(os.path.join(base, 'Lös', 'params.xlsx'), {'Params': [QC_HEAD, ['p1', 1, 'revE', '', 'OK-FSAR']]})
    for k in range(1, 13):
        book(os.path.join(base, 'Många', f'book{k:02}.xlsx'), {'Params': [QC_HEAD, [f'm{k:02}', k, 'revM', '', 'OK-PSAR']]})

    # In the order the page reads them: a folder at a time, "äldre" sorting as "aldre".
    f24, f25 = f'{ROOT}/PSAR 2024', f'{ROOT}/PSAR 2025'
    expected = (
        [(f24, 'params.xlsx', 'Params', r, 'p1', 'revA', 'OK-PSAR', '') for r in (2, 3, 4)]
        + [(f24, 'params.xlsx', 'Params', r, 'p2', 'revB', 'Preliminary', 'check unit') for r in (5, 6)]
        + [(f'{f25}/äldre', 'legacy.xlsm', 'QA', 2, 'p4', 'revD', 'OK-UPSAR', 'old heading')]
        + [(f25, 'gammal.xls', 'Gammal', 2, 'p5', 'revB', 'OK-PSAR', 'old format')]
        + [(f25, 'offset.xlsx', 'Lower', 4, 'p6', 'revA', 'OK-PSAR', ''), (f25, 'offset.xlsx', 'Lower', 5, 'p7', 'revA', 'Preliminary', '')]
        + [(f25, 'params.xlsx', 'Params', 2, 'p1', 'revA', 'OK-FSAR', '')]
        + [(f25, 'params.xlsx', 'Params', 3, 'p3', 'revC', 'In review', ''), (f25, 'params.xlsx', 'Params', 4, 'p3', 'revD', 'OK-PSAR', '')]
    )
    return expected


CC_HEAD = ['ID', 'QC reviewer', 'QC comment', 'QC status']
# A description with markup the page keeps (<b>) and markup that must never run.
HOSTILE_INFO = 'The <b style="color:red;">base</b> case <script>window.__pwned = 1</script><img src=x onerror="window.__pwned = 2">'


def build_config(base):
    """A configuration of three calculation cases in SFR/config, and the workbooks of its data files in SFR/excel."""
    config = os.path.join(base, 'SFR', 'config')
    os.makedirs(config, exist_ok=True)
    files = {
        'link.toml': "info = 'linked files'\n[base]\n    files = ['alpha', 'beta', 'gamma']\n"
                     "[variant]\n    init_file = 'base'\n    skip = ['beta']\n    add = ['delta']\n",
        'data.toml': "[alpha]\n    path = 'base_case'\n[beta]\n    path = 'base_case'\n    sheet_names = 'nearfield'\n"
                     "[gamma]\n    path = 'other'\n    raw_path = 'HYDRO'\n    flows = ['Inflow', 'Outflow']\n[delta]\n    path = 'other'\n",
        'CC001.toml': f"info = '{HOSTILE_INFO}'\nrepositories = 'all'\nparameter_files = 'base.h5'\n"
                      "[nearfield]\nendpoints = 'full'\n[biosphere]\nendpoints = 'full'\n",
        'CC002.toml': 'info = """\nThe variant case,\nover two lines.\n"""\nrepositories = [\'Silo\', \'1BTF\']\n'
                      "parameter_files = 'variant.h5'\nbase_cc = 'CC001'\nn_iter = 100\n[farfield]\nsource_cc = 'CC001'\n"
                      "[solver]\nt_eval = [" + ', '.join(str(t) for t in range(0, 1001, 10)) + "]\n",
        'CC003.toml': "info = 'a case on an old parameter file'\nparameter_files = 'Legacy.h5'\n",
        'broken.toml': 'this is = = not toml\n',
    }
    for name, text in files.items():
        with open(os.path.join(config, name), 'w', encoding='utf-8') as f:
            f.write(text)
    excel = os.path.join(base, 'SFR', 'excel')
    book(os.path.join(excel, 'base_case', 'alpha.xlsx'), {'Params': [CC_HEAD, ['a1', 'revA', '', 'OK-FSAR'], ['a2', 'revB', '', 'Preliminary']]})
    # data.toml takes only the sheet 'nearfield' of beta: b9, on another sheet, is in no case.
    book(os.path.join(excel, 'base_case', 'beta.xlsx'), {'nearfield': [CC_HEAD, ['b1', 'revA', '', 'OK-PSAR']],
                                                         'extra': [CC_HEAD, ['b9', 'revC', '', 'Preliminary']]})
    book(os.path.join(excel, 'other', 'delta.xlsx'), {'Params': [CC_HEAD, ['d1', 'revA', '', 'OK-PSAR']]})
    return config, excel


EXPORT_HEAD = ['id', 'time', 'value', 'type', 'linked_file', 'file', 'sheet', 'row', 'reference', 'sample_mean']


def build_exports(base):
    """An Excel folder and a QC folder of two input-set exports, as the calculation-case code writes them.

    set1 holds a value traced by its row, a time series whose rows the export
    gives wrongly (as it does for a lookup table), a value from raw data, one
    with no source, one from a workbook not read, one from a sheet without QC
    columns and one whose row is no longer in its workbook. set2 holds one
    value of the same workbook."""
    root = os.path.join(base, 'Exp')
    excel = os.path.join(root, 'excel')
    book(os.path.join(excel, 'base_case', 'alpha.xlsx'), {'nearfield': [
        ['ID', 'Time', 'Value', 'QC reviewer', 'QC comment', 'QC status'],
        ['a.one', None, 1, 'revA', '', 'OK-PSAR'],
        ['a.ts', 0, 1, 'revB', '', 'Preliminary'], ['a.ts', 100, 2, 'revB', '', 'Preliminary'], ['a.ts', 200, 3, 'revB', '', 'Preliminary'],
        ['a.two', None, 5, 'revC', '', 'In review'],
    ]})
    book(os.path.join(excel, 'base_case', 'noqc.xlsx'), {'Sheet1': [['ID', 'Value', 'revX', 'PSAR', 'OK-PSAR'], ['n.one', 1, 'x', 'y', 'z']]})
    src = '/Users/someone/data/excel/base_case/alpha.xlsx'
    rows1 = [
        ['nearfield.a.one', None, 1, 'const', '../base_case/alpha_v3.h5', src, 'nearfield', 2],
        # The time series: the export gives rows 2, 3 and 4, its own rows are 3, 4 and 5.
        ['nearfield.a.ts', 0, 1, 'const', '../base_case/alpha_v3.h5', src, 'nearfield', 2],
        ['nearfield.a.ts', 100, 2, 'const', '../base_case/alpha_v3.h5', src, 'nearfield', 3],
        ['nearfield.a.ts', 200, 3, 'const', '../base_case/alpha_v3.h5', src, 'nearfield', 4],
        ['nearfield.a.two', None, 5, 'const', '../base_case/alpha_v3.h5', src, 'nearfield', 6],
        ['nearfield.flow', None, 7, 'raw', '../hydro/NCC1_v1.h5', '/Volumes/raw/HYDRO/NCC1/flow.csv', '', None],
        ['nearfield.computed', None, 8, 'const', '../hydro/NCC1_v1.h5', None, None, None],
        ['nearfield.gone', None, 9, 'const', '../other/gone_v1.h5', '/Users/someone/data/excel/other/gone.xlsx', 'nearfield', 2],
        ['Sheet1.n.one', None, 1, 'const', '../base_case/noqc_v1.h5', '/Users/someone/data/excel/base_case/noqc.xlsx', 'Sheet1', 2],
        ['nearfield.a.removed', None, 9, 'const', '../base_case/alpha_v3.h5', src, 'nearfield', 99],
    ]
    book(os.path.join(root, 'qc', 'set1.xlsx'), {'Data': [EXPORT_HEAD] + [r + [None, None] for r in rows1]})
    book(os.path.join(root, 'qc', 'set2.xlsx'), {'Data': [EXPORT_HEAD, ['nearfield.a.two', None, 5, 'const', '../base_case/alpha_v3.h5', src, 'nearfield', 6, None, None]]})
    return root


# ---- A tab ------------------------------------------------------------------------------------
class Page:
    def __init__(self, ws):
        self.ws = ws
        self.n = 0
        self.events = []
        self.errors = []

    async def send(self, method, params=None):
        self.n += 1
        await self.ws.send(json.dumps({'id': self.n, 'method': method, 'params': params or {}}))
        while True:
            r = json.loads(await self.ws.recv())
            if r.get('id') == self.n:
                if 'error' in r:
                    raise RuntimeError(f'{method}: {r["error"]}')
                return r.get('result', {})
            self.note(r)

    def note(self, r):
        m = r.get('method')
        if m == 'Runtime.exceptionThrown':
            d = r['params']['exceptionDetails']
            self.errors.append((d.get('exception', {}).get('description') or d.get('text', ''))[:300])
        elif m == 'Runtime.consoleAPICalled' and r['params']['type'] == 'error':
            self.errors.append(' '.join(str(a.get('value', a.get('description', ''))) for a in r['params']['args'])[:300])
        elif m:
            self.events.append(r)

    async def ev(self, expr):
        r = await self.send('Runtime.evaluate', {'expression': expr, 'returnByValue': True, 'awaitPromise': True, 'userGesture': True})
        if 'exceptionDetails' in r:
            raise RuntimeError(f'{expr[:80]}: {r["exceptionDetails"].get("exception", {}).get("description", r["exceptionDetails"])}')
        return r['result'].get('value')

    async def until(self, expr, limit=None):
        """Wait until expr is true; what it last was is in the error of a wait that never ends."""
        last = None
        for _ in range(int((limit or LIMIT) / 0.04)):
            last = await self.ev(expr)
            if last:
                return last
            await asyncio.sleep(0.04)
        raise TimeoutError(f'never true: {expr[:200]} (last {last!r})')

    async def reads(self, expr, want):
        """What expr is once it is what is wanted, or what it still is when the wait has lasted long enough: a mouse moved is told to the page a little later."""
        try:
            await self.until(f'({expr}) === {json.dumps(want)}')
        except TimeoutError:
            pass
        return await self.ev(expr)

    async def open(self, url=URL):
        await self.send('Page.navigate', {'url': url})
        await self.until("document.readyState === 'complete' && typeof queue !== 'undefined' && typeof KvotInfo !== 'undefined'")

    async def go(self, url):
        """To another place in the page that is open. (Safari's stand-in waits for a new page to have come, and here none does.)"""
        if self.safari:
            await self.ev(f'location.href = {json.dumps(url)}')
        else:
            await self.send('Page.navigate', {'url': url})

    async def settled(self):
        await asyncio.wait_for(self.ev('(async () => { let q; do { q = queue; await q; } while (q !== queue); })()'), 120)

    async def read_after(self, action):
        """Run action, which makes the page queue a read, and wait for it.

        The page's queue is a promise each read replaces, so a new one proves
        the read was queued, and awaiting the queue until it stops changing
        waits for it and anything queued behind it."""
        await self.ev('window.__queue = queue')
        await action()
        await self.until('queue !== window.__queue')
        await self.settled()

    async def example(self):
        """The invented example of the start page, read, with its earlier states."""
        await self.click('#example-btn')
        await self.until("typeof model !== 'undefined' && model && !jobs.size && snapshots.length === 2 && /invented example/.test($('status-text').textContent)")

    async def drop(self, paths, x=200, y=150):
        async def act():
            data = {'items': [], 'files': paths, 'dragOperationsMask': 1}
            for kind in ('dragEnter', 'dragOver', 'drop'):
                await self.send('Input.dispatchDragEvent', {'type': kind, 'x': x, 'y': y, 'data': data})
        await self.read_after(act)

    async def choose(self, selector, paths):
        """Files or a folder given to one of the page's file boxes.

        Chrome lists a folder only for the tab in front, and calls the choice
        off for any other. Another test's tab may have come in front in the
        meantime, so a choice that was called off is made again."""
        async def act():
            await self.ev(f"window.__off = 0; window.__count ??= () => {{ window.__off++; }}; document.querySelector({json.dumps(selector)}).addEventListener('cancel', window.__count)")
            for turn in range(40):
                await self.send('Page.bringToFront')
                doc = await self.send('DOM.getDocument')
                node = await self.send('DOM.querySelector', {'nodeId': doc['root']['nodeId'], 'selector': selector})
                await self.send('DOM.setFileInputFiles', {'nodeId': node['nodeId'], 'files': paths})
                await self.until(f'queue !== window.__queue || window.__off > {turn}')
                if await self.ev('queue !== window.__queue'):
                    return
        await self.read_after(act)

    async def click(self, selector, count=1):
        """A press of the mouse in the middle of an element, brought into view first; an error when something else lies there."""
        x, y, over = await self.ev(f"(() => {{ const el = document.querySelector({json.dumps(selector)}); if (!el) return [0, 0, 'nothing of that name']; el.scrollIntoView({{block: 'nearest', inline: 'nearest'}});"
                                   " const b = el.getBoundingClientRect(), x = b.x + b.width / 2, y = b.y + b.height / 2, top = document.elementFromPoint(x, y);"
                                   " return [x, y, top && (el.contains(top) || top.contains(el)) ? '' : top ? top.outerHTML.slice(0, 120) : 'out of the window']; })()")
        if over:
            raise RuntimeError(f'{selector} cannot be pressed: {over}')
        for kind in ('mouseMoved', 'mousePressed', 'mouseReleased'):
            await self.send('Input.dispatchMouseEvent', {'type': kind, 'x': x, 'y': y, 'button': 'none' if kind == 'mouseMoved' else 'left', 'clickCount': 0 if kind == 'mouseMoved' else count})

    async def type(self, text):
        """What a keyboard, a phone's or an input method gives the field that has the focus."""
        await self.send('Input.insertText', {'text': text})

    async def key(self, name, text=None, modifiers=0):
        code = {'Enter': 13, 'Escape': 27, 'ArrowDown': 40, 'ArrowUp': 38, 'ArrowLeft': 37, 'ArrowRight': 39, 'Tab': 9, 'Home': 36, 'End': 35, '/': 191}[name]
        text = {'Enter': '\r', '/': '/'}.get(name) if text is None else text
        await self.send('Input.dispatchKeyEvent', {'type': 'keyDown', 'key': name, 'code': name if name != '/' else 'Slash', 'windowsVirtualKeyCode': code, 'modifiers': modifiers, **({'text': text} if text else {})})
        await self.send('Input.dispatchKeyEvent', {'type': 'keyUp', 'key': name, 'code': name if name != '/' else 'Slash', 'windowsVirtualKeyCode': code, 'modifiers': modifiers})

    async def saved(self, action, limit=None):
        """The file the page gives when action runs: (its name, its bytes). The click on its link is caught, so nothing is downloaded."""
        await self.ev("(() => { window.__saved = null; window.__click ??= HTMLAnchorElement.prototype.click;"
                      " HTMLAnchorElement.prototype.click = function () { if (this.download) window.__saved = [this.download, this.href]; else window.__click.call(this); }; })()")
        try:
            await self.ev(action)
            await self.until('window.__saved', limit)
            name, data = await self.ev("(async () => { const b = await (await fetch(window.__saved[1])).blob();"
                                       " return [window.__saved[0], await new Promise((r) => { const f = new FileReader(); f.onload = () => r(f.result.split(',')[1] || ''); f.readAsDataURL(b); })]; })()")
        finally:
            await self.ev('HTMLAnchorElement.prototype.click = window.__click')
        return name, base64.b64decode(data)

    async def size(self, width, height, phone=False):
        await self.send('Emulation.setDeviceMetricsOverride', {'width': width, 'height': height, 'deviceScaleFactor': 2 if phone else 1, 'mobile': phone})
        await self.send('Emulation.setTouchEmulationEnabled', {'enabled': phone, **({'maxTouchPoints': 5} if phone else {})})


STATUS = "({text: $('status-text').textContent, error: $('status').classList.contains('error'), shown: $('status').classList.contains('show'),"\
    " files: [...$('status-files').querySelectorAll('li')].map(li => li.textContent), listed: !$('status-files').hidden,"\
    " actions: [...$('status-actions').children].map(b => b.textContent),"\
    " stop: !$('stop-btn').hidden, busy: $('status').hasAttribute('aria-busy')})"
WIDE = '[document.documentElement.scrollWidth, document.documentElement.clientWidth]'


def run(test):
    """Run test(page, base, check) in a tab of its own, with a temporary folder; returns the exit status."""
    failures = []

    def check(ok, what, detail=''):
        print(('ok    ' if ok else 'FAIL  ') + what + ('' if ok else f'\n      {str(detail)[:2000]}'), flush=True)
        if not ok:
            failures.append(what)
        return ok

    async def main():
        version = json.load(urllib.request.urlopen(f'http://127.0.0.1:{CDP}/json/version'))
        browser = await websockets.connect(version['webSocketDebuggerUrl'], max_size=2**28)

        async def ask(method, **params):
            await browser.send(json.dumps({'id': 1, 'method': method, 'params': params}))
            return json.loads(await browser.recv())['result']
        # A browser of its own, with storage of its own: what one test keeps is not found by another beside it.
        safari = version['Browser'] == 'WebKit'
        own = {} if safari else {'browserContextId': (await ask('Target.createBrowserContext'))['browserContextId']}
        target = (await ask('Target.createTarget', url='about:blank', **own))['targetId']
        listing = json.load(urllib.request.urlopen(f'http://127.0.0.1:{CDP}/json/list'))
        ws = await websockets.connect([t for t in listing if t['id'] == target][0]['webSocketDebuggerUrl'], max_size=2**28)
        page = Page(ws)
        page.safari = safari
        base = tempfile.mkdtemp(prefix='skb-qc-test-')
        try:
            for domain in ('Runtime', 'Page', 'DOM', 'Network'):
                await page.send(f'{domain}.enable')
            await page.send('Network.setCacheDisabled', {'cacheDisabled': True})
            # A tab of its own is not the one in front: it is told that it has the keyboard, as a page in use has.
            await page.send('Emulation.setFocusEmulationEnabled', {'enabled': True})
            if not safari:
                await page.send('Page.setInterceptFileChooserDialog', {'enabled': True})
                await page.send('Emulation.setEmulatedMedia', {'features': [{'name': 'prefers-color-scheme', 'value': 'light'}]})
            await page.size(1280, 900)
            await test(page, base, check)
            check(not page.errors, 'no exception or console error', page.errors)
        finally:
            shutil.rmtree(base, ignore_errors=True)
            await ws.close()
            await (ask('Target.closeTarget', targetId=target) if safari else ask('Target.disposeBrowserContext', **own))
            await browser.close()

    asyncio.run(main())
    print(f'\n{len(failures)} failed' if failures else '\nall passed')
    return 1 if failures else 0


if __name__ == '__main__':
    sys.exit('This is what test-ui.py and its companions share; run those.')
