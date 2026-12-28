"""What the page tests of a subject of its own share (test-ui-aids.py is one file for many): that file's helpers, by the
name A, and a runner of parts, each in a tab and a browser context of its own.

    from rtm_parts import A, check, ex, main, shot

    async def part_first(page):
        await A.set_text(page, '<SPECIES>\\nA 1\\n')        # the model text put in
        await A.compiled(page)                              # its compile waited for; what the status line says
        await A.run(page)                                   # Run pressed, and waited for
        await A.press(page, '#rtmCheck')                    # a real press of the mouse
        check('what it is to do', await A.settle(page, "document.title", 'x'), 'x')

    main({'first': part_first})

    python3 rtm/tests/test-ui-that.py                all of them, one after the other
    python3 rtm/tests/test-ui-that.py first other    those named
    python3 rtm/tests/test-ui-that.py --together 3   three at a time

A part begins with nothing kept from an earlier visit: a context of its own has a store of its own, so several suites can
run in one browser at the same time. A part that wants another window, address or theme says so on itself, by
part_first.opens = dict(width=390, height=664, mobile=True, frag='#example=ab', theme='light'). page.second() gives
another tab of the same visitor. The words of a chart are as the model writes them, Ca+2; with formulas=True among what a
part says of itself they are as a visitor has them, its charge raised, and the choice is the part's to make. RTM_SHOTS names a folder for pictures; without it none is taken.

The ports are test-ui-aids.py's: RTM_HTTP_PORT, RTM_CDP_PORT, and RTM_WAIT for how long a thing is waited for.
"""
import sys

sys.dont_write_bytecode = True
import asyncio
import base64
import importlib.util
import json
import os
import urllib.request

import websockets

HERE = os.path.dirname(os.path.abspath(__file__))
_spec = importlib.util.spec_from_file_location('rtm_aids', os.path.join(HERE, 'test-ui-aids.py'))
A = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(A)
SHOTS = os.environ.get('RTM_SHOTS', '')

checks = 0
failures = []


def check(label, got, want=True):
    global checks
    checks += 1
    ok = got == want
    print(f'{"ok  " if ok else "FAIL"}  {label}' + ('' if ok else f': {got!r} (expected {want!r})'), flush=True)
    if not ok:
        failures.append(label)
    return ok


async def ex(page, js):
    """JavaScript with statements: the body of an async function, and what it returns."""
    return await page.ev('(async () => {' + js + '\n})()')


async def shot(page, name, full=False):
    """A picture of the page, where a folder is named for them."""
    if not SHOTS:
        return None
    os.makedirs(SHOTS, exist_ok=True)
    r = await page.call('Page.captureScreenshot', {'format': 'png', **({'captureBeyondViewport': True} if full else {})}, session=page.sid)
    path = os.path.join(SHOTS, name + '.png')
    with open(path, 'wb') as f:
        f.write(base64.b64decode(r['result']['data']))
    print('shot', path)
    return path


class Tab(A.Page):
    """A tab, whose browser context may hold others of the same visitor."""

    def __init__(self, ws, tabs):
        super().__init__(ws)
        self.tabs = tabs
        self.n = 1000000 * len(tabs)
        self.ctx = None
        self.opens = {}
        tabs.append(self)

    async def begin(self, ctx, width=1500, height=950, mobile=False, frag='', theme=None, wait=True, source=None, formulas=False):
        self.ctx = ctx
        self.opens = dict(width=width, height=height, mobile=mobile, theme=theme, source=source, formulas=formulas)
        where = {'url': 'about:blank', **({'browserContextId': ctx} if ctx else {})}
        self.tid = (await self.call('Target.createTarget', where))['result']['targetId']
        self.sid = (await self.call('Target.attachToTarget', {'targetId': self.tid, 'flatten': True}))['result']['sessionId']
        for m in ('Runtime.enable', 'Page.enable', 'Network.enable'):
            await self.call(m, session=self.sid)
        await self.call('Network.setCacheDisabled', {'cacheDisabled': True}, session=self.sid)
        await self.call('Emulation.setFocusEmulationEnabled', {'enabled': True}, session=self.sid)
        if A.SLOW > 1:
            await self.call('Emulation.setCPUThrottlingRate', {'rate': A.SLOW}, session=self.sid)
        await A.size(self, width, height, mobile)
        given = A.STANDINS + ('' if formulas else A.PLAIN) + (source or '')
        if theme:
            await self.call('Emulation.setEmulatedMedia', {'features': [{'name': 'prefers-color-scheme', 'value': theme}]}, session=self.sid)
            given += "try { localStorage.setItem('kvot-theme', '%s'); } catch (e) {}" % theme
        await self.call('Page.addScriptToEvaluateOnNewDocument', {'source': given}, session=self.sid)
        if not ctx:
            await A.forget(self, A.KEPT_KEYS, A.KEPT_STORES)
        if wait:
            await A.goto(self, frag)
        return self

    async def second(self, **other):
        """Another tab of the same visitor, opened as this one was but for what is named."""
        return await Tab(self.bws, self.tabs).begin(self.ctx, **{**self.opens, **other})


async def _pump(ws, tabs):
    async for raw in ws:
        r = json.loads(raw)
        m = r.get('method')
        tab = next((t for t in tabs if t.sid and t.sid == r.get('sessionId')), None)
        if m == 'Runtime.exceptionThrown' and tab:
            d = r['params']['exceptionDetails']
            tab.errors.append(str(d.get('exception', {}).get('description') or d.get('text', ''))[:400])
        elif m == 'Runtime.consoleAPICalled' and tab and r['params'].get('type') in ('error', 'warning', 'assert'):
            tab.console.append(' '.join(str(a.get('value', a.get('description', ''))) for a in r['params'].get('args', []))[:400])
        elif m == 'Page.javascriptDialogOpening' and tab:
            tab.dialogs += 1
            asyncio.create_task(tab.call('Page.handleJavaScriptDialog', {'accept': False}, session=r.get('sessionId')))
        if 'id' in r:
            for t in tabs:
                f = t.pending.pop(r['id'], None)
                if f and not f.done():
                    f.set_result(r)


async def _part(name, part):
    ver = json.load(urllib.request.urlopen(f'http://127.0.0.1:{A.CDP}/json/version'))
    async with websockets.connect(ver['webSocketDebuggerUrl'], max_size=None, ping_interval=None) as ws:
        tabs = []
        page = Tab(ws, tabs)
        pump = asyncio.create_task(_pump(ws, tabs))
        ctx = None
        try:
            got = await page.call('Target.createBrowserContext', {'disposeOnDetach': True})
            ctx = got.get('result', {}).get('browserContextId')
            # A file saved is handed to the test's stand-in; one that slipped past it would land in ~/Downloads.
            await page.call('Browser.setDownloadBehavior', {'behavior': 'deny', **({'browserContextId': ctx} if ctx else {})})
            await page.begin(ctx, **getattr(part, 'opens', {}))
            await part(page)
        except Exception as e:  # a part that stops is a failure of the part, said, and the others still run
            check(f'{name}: the part ran to its end', f'{type(e).__name__}: {e}', True)
        finally:
            check(f"{name}: no error of the page's, nothing on the console, and no box of the browser's own",
                  [[e for t in tabs for e in t.errors], [c for t in tabs for c in t.console], sum(t.dialogs for t in tabs)], [[], [], 0])
            try:
                if ctx:
                    await asyncio.wait_for(page.call('Target.disposeBrowserContext', {'browserContextId': ctx}), 20)
                else:
                    for t in tabs:
                        await A.close_page(t)
            except Exception:
                pass
            pump.cancel()


async def _all(parts, asked, together):
    turn = asyncio.Semaphore(together)

    async def one(name):
        async with turn:
            print(f'--- {name} ---', flush=True)
            await _part(name, parts[name])
    await asyncio.gather(*[one(name) for name in asked or list(parts)])


def main(parts):
    args = sys.argv[1:]
    together = 1
    if '--together' in args:
        k = args.index('--together')
        together = max(1, int(args[k + 1]))
        del args[k:k + 2]
    unknown = [a for a in args if a not in parts]
    if unknown:
        print(f'No such part: {", ".join(unknown)}. The parts are: {", ".join(parts)}.')
        sys.exit(2)
    asyncio.run(_all(parts, args, together))
    print(f'\n{checks - len(failures)} of {checks} checks passed')
    if failures:
        print('FAILED: ' + '; '.join(failures))
        sys.exit(1)
