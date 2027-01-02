#!/usr/bin/env python3
"""cyklar.html in Firefox, every page of it.

What test-ui.py and test-random.py ask of Chrome's debugging port is asked of
Firefox here, by its own protocol (WebDriver BiDi): their sections and their
evenings run as they are, with the big screen and all the phones in windows
of one Firefox, each device with a storage of its own. Firefox is started
here, without a window, in a home folder and with a profile that go when it
does: nothing is written in yours, and nothing is heard.

    FIREFOX=<the program> python3 cyklar/tests/test-firefox.py [seed or section ...]

FIREFOX is the program inside the application, as in
/Applications/Firefox.app/Contents/MacOS/firefox (where it is looked for if
none is named); it can also be a copy that is not installed. Numbers are
evenings at random, names the sections of test-ui.py; without either, two
evenings and the sections in SECTIONS. The same server as for test-ui.py is
needed (CY_HTTP_PORT, CY_RELAY_PORT), and no Chrome.

Not everything of test-ui.py's can be asked of Firefox:

- lobby, pocket and nocamera read codes with a reader that only Chrome has.
- Nothing sounds where there is no loudspeaker (keys).
- A tablet's finger can not be told to a page (three checks in front, two in
  wayout).
- A page that is loaded again, and now and then one that is closed, has lost
  its connections before it is told so: the phones of a game that is gone for
  good hear that contact was lost, not that it is over (room, keeptabs, leave).
- Addresses on the Wi-Fi are told as they are. As a rule Firefox gives made-up
  names for them, as Safari and Chrome do; between several Firefoxes on one
  computer those are now and then not found. CY_NAMES=1 leaves them on.
"""
import asyncio
import importlib.util
import json
import os
import re
import shutil
import sys
import tempfile
import traceback

import websockets
import websockets.exceptions

HERE = os.path.dirname(os.path.abspath(__file__))
PROGRAM = os.environ.get('FIREFOX', '/Applications/Firefox.app/Contents/MacOS/firefox')
SECTIONS = ['practice', 'look', 'words', 'line', 'keep', 'stand', 'leave', 'wayout', 'think', 'setup', 'faults', 'told', 'end',
            'spent', 'naming', 'faces', 'lastround', 'gap', 'nortc', 'oldtv', 'contrast_theme', 'corners']


def load(name, file):
    spec = importlib.util.spec_from_file_location(name, os.path.join(HERE, file))
    m = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(m)
    return m


T = load('cytest', 'test-ui.py')

# Firefox is not heard, asks nobody anything, fetches nothing by itself, and does not slow down a page whose window is not in front.
PREFS = {
    'media.cubeb.force_null_context': True, 'media.volume_scale': '0.0', 'media.autoplay.default': 0,
    'media.navigator.streams.fake': True, 'media.navigator.permission.disabled': True,
    'media.peerconnection.ice.obfuscate_host_addresses': os.environ.get('CY_NAMES') == '1',
    'dom.min_background_timeout_value': 4, 'dom.timeout.enable_budget_timer_throttling': False, 'dom.suspend_inactive.enabled': False,
    'dom.require_user_interaction_for_beforeunload': False, 'dom.disable_open_during_load': False,
    'browser.startup.page': 0, 'browser.startup.homepage': 'about:blank', 'browser.startup.homepage_override.mstone': 'ignore',
    'browser.newtabpage.enabled': False, 'browser.aboutwelcome.enabled': False, 'browser.preonboarding.enabled': False, 'browser.shell.checkDefaultBrowser': False,
    'browser.sessionstore.resume_from_crash': False, 'browser.tabs.warnOnClose': False, 'browser.warnOnQuit': False, 'browser.tabs.unloadOnLowMemory': False,
    'browser.discovery.enabled': False, 'browser.region.network.url': '', 'browser.region.update.enabled': False, 'browser.search.update': False,
    'browser.safebrowsing.malware.enabled': False, 'browser.safebrowsing.phishing.enabled': False, 'browser.safebrowsing.downloads.enabled': False,
    'browser.safebrowsing.blockedURIs.enabled': False, 'browser.safebrowsing.update.enabled': False, 'browser.ml.enable': False, 'browser.translations.enable': False,
    'app.update.disabledForTesting': True, 'app.normandy.enabled': False, 'app.shield.optoutstudies.enabled': False, 'nimbus.rollouts.enabled': False,
    'datareporting.policy.dataSubmissionEnabled': False, 'datareporting.healthreport.uploadEnabled': False, 'datareporting.usage.uploadEnabled': False,
    'toolkit.telemetry.unified': False, 'toolkit.telemetry.enabled': False, 'toolkit.telemetry.server': '', 'termsofuse.bypassNotification': True,
    'extensions.update.enabled': False, 'extensions.systemAddon.update.enabled': False, 'extensions.getAddons.cache.enabled': False,
    'dom.push.connection.enabled': False, 'network.captive-portal-service.enabled': False, 'network.connectivity-service.enabled': False,
    'signon.rememberSignons': False,
}
# What Firefox tells of by itself as an error, and is none of the page's: a relay out of reach, a font not fetched to its end as the page is left.
NOT_THE_PAGES = re.compile(r'to the server at ws://|^The connection to ws://|^downloadable font: .*status=2152398850')
KEYS = {'Enter': '\ue007', 'Escape': '\ue00c', 'Tab': '\ue004', 'ArrowLeft': '\ue012', 'ArrowUp': '\ue013', 'ArrowRight': '\ue014', 'ArrowDown': '\ue015'}
HELD = ((1, '\ue00a'), (2, '\ue009'), (4, '\ue03d'), (8, '\ue008'))   # Alt, Ctrl, Command, Shift, by Chrome's numbers


class Fox:
    """One Firefox, and the line to it."""

    def __init__(self):
        self.n = 0
        self.pending = {}
        self.pages = {}     # by the names of its browsing contexts
        self.window = None  # its own window, for its settings

    async def start(self):
        if not os.path.exists(PROGRAM):
            raise RuntimeError(f'no Firefox at {PROGRAM}: name one by FIREFOX')
        self.folder = tempfile.mkdtemp(prefix='cy-firefox-')
        profile, home = os.path.join(self.folder, 'profile'), os.path.join(self.folder, 'home')
        # (what is missing of a home macOS makes when Firefox asks where it is, as folders that nobody may delete)
        for one in ('Library/Application Support', 'Library/Caches', 'Library/Preferences', 'Desktop', 'Documents', 'Downloads', 'Movies', 'Music', 'Pictures'):
            os.makedirs(os.path.join(home, one))
        os.mkdir(profile)
        with open(os.path.join(profile, 'user.js'), 'w', encoding='utf-8') as f:
            f.writelines(f'user_pref({json.dumps(k)}, {json.dumps(v)});\n' for k, v in PREFS.items())
        env = {**os.environ, 'HOME': home, 'CFFIXED_USER_HOME': home, 'MOZ_HEADLESS': '1', 'MOZ_HEADLESS_WIDTH': '1600', 'MOZ_HEADLESS_HEIGHT': '1300',
               'MOZ_CRASHREPORTER_DISABLE': '1', 'MOZ_NO_REMOTE': '1', 'MOZ_DISABLE_AUTO_SAFE_MODE': '1', 'MOZ_REMOTE_ALLOW_SYSTEM_ACCESS': '1'}
        self.proc = await asyncio.create_subprocess_exec(PROGRAM, '--headless', '--no-remote', '--profile', profile, '--remote-debugging-port', '0', 'about:blank',
                                                         stdin=asyncio.subprocess.DEVNULL, stdout=asyncio.subprocess.DEVNULL, stderr=asyncio.subprocess.PIPE, env=env)
        self.address = asyncio.get_event_loop().create_future()
        self.reading = asyncio.ensure_future(self.read())
        # (on a computer that is busy with much else it takes minutes to begin; one that does not begin at all is not left running)
        try:
            address = await asyncio.wait_for(self.address, 240)
            self.ws = await websockets.connect(address + '/session', max_size=2 ** 26, ping_interval=None, open_timeout=240)
            self.pumping = asyncio.ensure_future(self.pump())
            await self.call('session.new', {'capabilities': {'alwaysMatch': {'unhandledPromptBehavior': {'default': 'accept', 'beforeUnload': 'accept'}}}}, timeout=240)
        except Exception:
            self.proc.kill()
            await self.proc.wait()
            shutil.rmtree(self.folder, ignore_errors=True)
            raise
        await self.call('session.subscribe', {'events': ['log.entryAdded', 'network.beforeRequestSent', 'browsingContext.userPromptOpened']})

    async def read(self):
        while True:
            raw = await self.proc.stderr.readline()
            if not raw:
                break
            m = re.search(r'WebDriver BiDi listening on (ws://\S+)', raw.decode('utf-8', 'replace'))
            if m and not self.address.done():
                self.address.set_result(m.group(1))

    async def call(self, method, params=None, timeout=180):   # (one more window can take over a minute on a busy computer)
        self.n += 1
        i = self.n
        fut = asyncio.get_event_loop().create_future()
        self.pending[i] = fut
        await self.ws.send(json.dumps({'id': i, 'method': method, 'params': params or {}}))
        r = await asyncio.wait_for(fut, timeout)
        if r.get('type') == 'error':
            raise RuntimeError(f"{method}: {r.get('error')}: {str(r.get('message'))[:200]}")
        return r.get('result', {})

    async def pump(self):
        try:
            async for raw in self.ws:
                r = json.loads(raw)
                m, p = r.get('method'), r.get('params') or {}
                if m == 'log.entryAdded':
                    page = self.pages.get((p.get('source') or {}).get('context'))
                    if page and p.get('level') == 'error' and not NOT_THE_PAGES.search(str(p.get('text'))):
                        page.errors.append(str(p.get('text'))[:300])
                elif m == 'network.beforeRequestSent' and p.get('isBlocked'):
                    asyncio.ensure_future(self.call('network.failRequest', {'request': p['request']['request']}))
                elif m == 'browsingContext.userPromptOpened' and p.get('type') == 'beforeunload' and p.get('context') in self.pages:
                    self.pages[p['context']].leaving += 1
                elif r.get('id') in self.pending:
                    fut = self.pending.pop(r['id'])
                    if not fut.done():
                        fut.set_result(r)
        except websockets.exceptions.ConnectionClosed:
            pass

    async def set(self, name, value):
        """One of Firefox's own settings, as in about:config, while it runs."""
        if not self.window:
            self.window = (await self.call('browsingContext.getTree', {'moz:scope': 'chrome'}))['contexts'][0]['context']
        r = await self.call('script.evaluate', {'expression': f'Services.prefs.setIntPref({json.dumps(name)}, {value})', 'target': {'context': self.window}, 'awaitPromise': False})
        if r.get('type') == 'exception':
            raise RuntimeError(f"{name}: {r['exceptionDetails'].get('text')}")

    async def end(self):
        try:
            await asyncio.wait_for(self.call('browser.close'), 8)
        except Exception:
            pass
        try:
            await asyncio.wait_for(self.proc.wait(), 10)
        except Exception:
            self.proc.kill()
            await self.proc.wait()
        await asyncio.wait([self.reading, self.pumping], timeout=5)
        shutil.rmtree(self.folder, ignore_errors=True)


class Page(T.Page):
    """A page of Firefox that answers to what test-ui.py asks of one of Chrome's."""

    def __init__(self, fox, context, user):
        super().__init__(None, context, user)
        self.fox = fox

    async def pump(self):
        """(What Firefox tells of comes for all its pages by one line: Fox.pump.)"""

    async def device(self, w, h, touch=False, dpr=3, landscape=False):
        await self.fox.call('browsingContext.setViewport', {'context': self.tid, 'viewport': {'width': w, 'height': h}, 'devicePixelRatio': dpr})
        return await self.js(T.STILL % w)

    async def js(self, expr):
        # (what goes wrong in the question is no error of the page's: it is not to be left for Firefox to tell as one)
        r = await self.fox.call('script.evaluate', {
            'expression': f'(async () => {{ try {{ return JSON.stringify([await ({expr})]); }} catch (e) {{ return "!" + e; }} }})()',
            'target': {'context': self.tid}, 'awaitPromise': True, 'userActivation': True})
        if r.get('type') == 'exception':
            raise RuntimeError(str(r['exceptionDetails'].get('text'))[:300])
        v = r['result'].get('value')
        if v is None or v.startswith('!'):
            raise RuntimeError(str(v)[1:300])
        return json.loads(v)[0]

    async def tap_on(self, selector, at_once=False):
        """(A finger that is put down and lifted by its remote control is a press to Firefox only now and then: the mouse is one.)"""
        await self.click_on(selector, at_once)

    async def act(self, kind, *acts):
        await self.fox.call('input.performActions', {'context': self.tid, 'actions': [
            {'type': 'pointer', 'id': 'the ' + kind, 'parameters': {'pointerType': kind}, 'actions': list(acts)}]})

    async def call(self, method, params=None, timeout=60):
        p = params or {}
        there = lambda q: {'type': 'pointerMove', 'x': max(0, round(q['x'])), 'y': max(0, round(q['y']))}
        down, up = {'type': 'pointerDown', 'button': 0}, {'type': 'pointerUp', 'button': 0}
        if method == 'Page.addScriptToEvaluateOnNewDocument':
            # (not in the empty page, of no address, that Firefox has in between as a window gets its first)
            await self.fox.call('script.addPreloadScript', {'functionDeclaration': "() => { if (!location.host) return;\n" + p['source'] + '\n}', 'contexts': [self.tid]})
        elif method == 'Page.navigate':
            await self.fox.call('browsingContext.navigate', {'context': self.tid, 'url': p['url'], 'wait': 'none'})
        elif method == 'Page.reload':
            await self.fox.call('browsingContext.reload', {'context': self.tid, 'wait': 'none'})
        elif method == 'Page.captureScreenshot':
            return await self.fox.call('browsingContext.captureScreenshot', {'context': self.tid})
        elif method == 'Input.dispatchTouchEvent':
            await self.act('touch', *{'touchStart': lambda: (there(p['touchPoints'][0]), down), 'touchMove': lambda: (there(p['touchPoints'][0]),)}.get(p['type'], lambda: (up,))())
        elif method == 'Input.dispatchMouseEvent':
            await self.act('mouse', there(p), *{'mousePressed': (down,), 'mouseReleased': (up,)}.get(p['type'], ()))
        elif method == 'Input.dispatchKeyEvent':
            await self.fox.call('browsingContext.activate', {'context': self.tid})
            off = p['type'] == 'keyUp'
            keys = [{'type': 'keyUp' if off else 'keyDown', 'value': v} for v in [m for bit, m in HELD if p.get('modifiers', 0) & bit] + [KEYS.get(p['key'], p['key'])]]
            await self.fox.call('input.performActions', {'context': self.tid, 'actions': [{'type': 'key', 'id': 'the keys', 'actions': keys[::-1] if off else keys}]})
        elif method == 'Input.insertText':
            await self.js(f"(document.execCommand('insertText', false, {json.dumps(p['text'])}), 1)")
        elif method == 'Network.setBlockedURLs':
            for u in p['urls']:
                await self.fox.call('network.addIntercept', {'phases': ['beforeRequestSent'], 'contexts': [self.tid], 'urlPatterns': [
                    {'type': 'pattern', 'pathname': f"/{folder}/js/{u.strip('*/')}"} for folder in ('cyklar', 'resources')]})
        elif method == 'Emulation.setEmulatedMedia':
            for f in p.get('features', []):   # (of all its pages at once)
                if f['name'] == 'prefers-reduced-motion':
                    await self.fox.set('ui.prefersReducedMotion', int(f['value'] == 'reduce'))
                elif f['name'] == 'forced-colors':
                    await self.fox.set('browser.display.document_color_use', 2 if f['value'] == 'active' else 0)
        elif method not in ('Runtime.enable', 'Page.enable', 'Network.enable', 'Emulation.setTouchEmulationEnabled', 'Emulation.setFocusEmulationEnabled'):
            raise RuntimeError(f'Firefox is not told how to do {method}')
        return {}


class Browser:
    """T.Browser's place: every page in a window of one Firefox, every device a container of its own there."""
    now = None

    def __init__(self):
        self.fox = Fox()
        self.pages = []
        self.b = self       # (what is asked of the browser and not of a page)

    async def start(self):
        await self.fox.start()
        Browser.now = self

    async def open(self, user, name):
        c = await self.fox.call('browsingContext.create', {'type': 'window', 'userContext': user})
        p = Page(self.fox, c['context'], user)
        p.name = name
        self.fox.pages[p.tid] = p
        self.pages.append(p)
        return p

    async def page(self, w, h, name):
        return await self.open((await self.fox.call('browser.createUserContext'))['userContext'], name)

    async def again(self, old, name):
        return await self.open(old.ctx, name)

    @classmethod
    def found(cls, ws, tid, ctx=None):
        """A tab that a page has opened, taken by the test as a page (T.Page's place)."""
        p = cls.now.fox.pages[tid] = Page(cls.now.fox, tid, ctx)
        return p

    async def call(self, method, params=None):
        p = params or {}
        if method == 'Target.getTargets':
            tree = (await self.fox.call('browsingContext.getTree'))['contexts']
            return {'targetInfos': [{'targetId': c['context'], 'url': c['url'], 'type': 'page', 'browserContextId': c['userContext']} for c in tree]}
        if method == 'Browser.setDownloadBehavior':
            await self.fox.call('browser.setDownloadBehavior', {'downloadBehavior': {'type': 'allowed', 'destinationFolder': p['downloadPath']}, 'userContexts': [p['browserContextId']]})
        elif method != 'Browser.grantPermissions':
            raise RuntimeError(f'Firefox is not told how to do {method}')
        return {}

    async def close(self, p):
        try:
            await self.fox.call('browsingContext.close', {'context': p.tid})
        except Exception:
            pass
        self.fox.pages.pop(p.tid, None)
        if p in self.pages:
            self.pages.remove(p)

    async def end(self):
        for p in list(self.pages):
            try:
                m = await asyncio.wait_for(p.js("typeof CY === 'object' && CY.test && CY.test.missed.length ? CY.test.missed : null"), 5)
                if m:
                    T.missed.append((p.name, m))
            except Exception:
                pass   # a page that is gone, or is no page of the game
        await self.fox.end()


class NoSockets:
    """T.websockets' place: a tab that a page has opened needs no line of its own (Browser.found)."""
    exceptions = websockets.exceptions

    @staticmethod
    async def connect(url, **more):
        return None


async def main():
    T.Browser, T.Page, T.websockets = Browser, Browser.found, NoSockets
    R = load('cyrandom', 'test-random.py')
    R.T, R.check = T, T.check   # (counted together)
    for what in sys.argv[1:] or ['1', '2'] + SECTIONS:
        print(f'\n== {what}', flush=True)
        try:
            await (R.evening(int(what)) if what.isdigit() else getattr(T, what)())
        except Exception as e:  # one that dies counts as a failure, and the rest still run
            traceback.print_exc()
            T.check(f'{what} ran to its end', repr(e)[:300], None)
        T.check(f'{what}: no page asked for a text that does not exist', T.missed[:], [])
        T.missed.clear()
    print(f'\n{T.checks - len(T.failures)}/{T.checks} checks passed')
    if T.failures:
        print('failed:\n  ' + '\n  '.join(T.failures))
        sys.exit(1)


if __name__ == '__main__':
    asyncio.run(main())
