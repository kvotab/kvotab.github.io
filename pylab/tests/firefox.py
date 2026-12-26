#!/usr/bin/env python3
"""Firefox in Chrome's place, for the browser suites in this folder.

    python3 pylab/tests/firefox.py [PORT] [--firefox PROGRAM] [--bars always|overlay] [--private]

It listens where Chrome's debugging port would be, 9311 unless another is named,
and does what cdp.py and the suites ask of that port with pages of Firefox: they
run as they are, with PYLAB_CDP_PORT set to the port. Firefox is told by its own
protocol, WebDriver BiDi. It has no window, and a profile that goes when this
ends, which Ctrl+C does. A page opened with own=True has a Firefox to itself, as
only one page of a Firefox has the keyboard at a time.

    --firefox PROGRAM   the program inside the application (or FIREFOX in the environment);
                        without it, the Firefox among the applications
    --bars always       scroll bars that take room, as with a mouse at the computer
           overlay      that lie over what scrolls (the default)
    --private           every page as in a private window

Nothing is heard: Firefox is told to find no loudspeaker, and its microphone is
one that hums. The clipboard is the program's own, not the computer's.
"""
import argparse
import asyncio
import contextlib
import itertools
import json
import os
import re
import shutil
import signal
import sys
import tempfile
import traceback
import uuid

from websockets.asyncio.client import connect
from websockets.asyncio.server import serve
from websockets.datastructures import Headers
from websockets.exceptions import ConnectionClosed
from websockets.http11 import Response

# As Firefox is for a person, but that it asks nobody anything at its start, fetches nothing by itself and is not heard.
# (The list its remote control has for tests is left off: it lets every page open windows and never minds a slow script.)
SETTINGS = {
    'remote.prefs.recommended': False,
    'media.cubeb.force_null_context': True, 'media.volume_scale': '0.0',
    'media.navigator.streams.fake': True, 'media.navigator.permission.disabled': True,
    'browser.startup.page': 0, 'browser.startup.homepage': 'about:blank', 'browser.startup.homepage_override.mstone': 'ignore',
    'browser.newtabpage.enabled': False, 'browser.aboutwelcome.enabled': False, 'browser.preonboarding.enabled': False, 'browser.shell.checkDefaultBrowser': False,
    'browser.sessionstore.resume_from_crash': False, 'browser.tabs.warnOnClose': False, 'browser.warnOnQuit': False, 'browser.tabs.unloadOnLowMemory': False,
    'browser.discovery.enabled': False, 'browser.region.network.url': '', 'browser.region.update.enabled': False, 'browser.search.update': False,
    'browser.topsites.contile.enabled': False, 'browser.newtabpage.activity-stream.asrouter.userprefs.cfr.features': False, 'browser.newtabpage.activity-stream.feeds.system.topstories': False,
    'browser.ml.enable': False, 'browser.translations.enable': False, 'browser.backup.enabled': False, 'browser.pagethumbnails.capturing_disabled': True,
    'browser.safebrowsing.malware.enabled': False, 'browser.safebrowsing.phishing.enabled': False, 'browser.safebrowsing.downloads.enabled': False,
    'browser.safebrowsing.blockedURIs.enabled': False, 'browser.safebrowsing.update.enabled': False, 'browser.download.alwaysOpenPanel': False,
    'app.update.disabledForTesting': True, 'app.normandy.enabled': False, 'app.normandy.api_url': '', 'app.shield.optoutstudies.enabled': False, 'nimbus.rollouts.enabled': False,
    'datareporting.policy.dataSubmissionEnabled': False, 'datareporting.healthreport.uploadEnabled': False, 'datareporting.usage.uploadEnabled': False,
    'toolkit.telemetry.unified': False, 'toolkit.telemetry.enabled': False, 'toolkit.telemetry.server': '', 'toolkit.telemetry.reportingpolicy.firstRun': False, 'termsofuse.bypassNotification': True,
    'extensions.update.enabled': False, 'extensions.systemAddon.update.enabled': False, 'extensions.getAddons.cache.enabled': False, 'extensions.formautofill.addresses.enabled': False,
    'extensions.formautofill.creditCards.enabled': False, 'signon.rememberSignons': False, 'dom.push.connection.enabled': False,
    'network.captive-portal-service.enabled': False, 'network.connectivity-service.enabled': False, 'network.dns.disablePrefetch': True, 'network.prefetch-next': False,
    'network.http.speculative-parallel-limit': 0, 'services.settings.server': 'data:,#remote-settings-dummy/v1', 'security.remote_settings.intermediates.enabled': False,
    'security.remote_settings.crlite_filters.enabled': False, 'geo.provider.network.url': '', 'dom.ipc.reportProcessHangs': False,
    'layout.css.prefers-color-scheme.content-override': 1,      # (light, whatever the computer is set to)
    'focusmanager.testmode': True, 'dom.file.createInChild': True, 'dom.filesystem.pathcheck.disabled': True,     # (a window that is not in front has the keyboard; files and folders given to a page by a test)
}

# What a page's keyboard, mouse and fingers are called in the protocol
KEYS = {'Enter': '\ue007', 'Tab': '\ue004', 'Backspace': '\ue003', 'Delete': '\ue017', 'Escape': '\ue00c', 'ArrowLeft': '\ue012', 'ArrowUp': '\ue013', 'ArrowRight': '\ue014',
        'ArrowDown': '\ue015', 'Home': '\ue011', 'End': '\ue010', 'PageUp': '\ue00e', 'PageDown': '\ue00f', 'Insert': '\ue016',
        'Shift': '\ue008', 'Control': '\ue009', 'Alt': '\ue00a', 'Meta': '\ue03d', **{f'F{n}': chr(0xe030 + n) for n in range(1, 13)}}
HELD = {1: 'Alt', 2: 'Control', 4: 'Meta', 8: 'Shift'}
BUTTONS = {'left': 0, 'middle': 1, 'right': 2}

# Asked for by every suite, and nothing to do for them
GRANTED = {'Runtime.enable', 'Page.enable', 'Log.enable', 'DOM.enable', 'CSS.enable', 'Network.enable', 'Page.bringToFront', 'Emulation.setFocusEmulationEnabled'}

# A step of a drag, in the page's process: Firefox's remote control begins a drag, but has no drop, and takes the middle of
# what is under the mouse for the mouse's place. What comes from outside gets its files and texts at the first step.
DRAG = r'''
    const w = content, u = w.windowUtils, { kind, own, files, items, x, y, effect } = STEP;
    const service = Cc['@mozilla.org/widget/dragservice;1'].getService(Ci.nsIDragService);
    if (!own && kind === 'dragEnter' && u.dragSession) u.dragSession.endDragSession(false, 0);
    if (!own && !u.dragSession) {
        const dt = new w.DataTransfer().mozCloneForEvent('ondragstart');
        let n = 0;
        for (const path of files) {
            const f = Cc['@mozilla.org/file/local;1'].createInstance(Ci.nsIFile);
            f.initWithPath(path);
            dt.mozSetDataAt('application/x-moz-file', f.isDirectory() ? f : await w.File.createFromNsIFile(f), n++);
        }
        for (const one of items) dt.setData(one.mimeType, one.data);
        dt.effectAllowed = 'copy';
        service.startDragSessionForTests(w, Ci.nsIDragService.DRAGDROP_ACTION_COPY);
        u.dragSession.dataTransfer = dt;
    }
    const s = u.dragSession;
    if (!s) return 'none';
    const allowed = s.dataTransfer.effectAllowed.toLowerCase(), may = (one) => ['all', 'uninitialized'].includes(allowed) || allowed.includes(one);
    const send = (name, dropEffect) => {
        const dt = s.dataTransfer.mozCloneForEvent('on' + name), e = w.document.createEvent('DragEvent');
        dt.dropEffect = dropEffect;
        e.initDragEvent(name, true, true, w, 0, w.mozInnerScreenX + x, w.mozInnerScreenY + y, x, y, false, false, false, false, 0, null, dt);
        const taken = !u.dispatchDOMEventViaPresShellForTesting(w.document.elementFromPoint(x, y) || w.document.documentElement, e);
        return taken && may(dt.dropEffect) ? dt.dropEffect : 'none';
    };
    if (kind === 'dragEnter' || kind === 'dragOver') return send('dragover', ['move', 'copy', 'link'].find(may));
    if (kind === 'drop' && effect !== 'none') send('drop', effect);
    else send('dragexit', 'none');
    s.dataTransfer.dropEffect = kind === 'drop' ? effect : 'none';
    s.endDragSession(true, 0);
    return 'none';
'''

# What a person does at Firefox's own window and sees there (test-ui-firefox.py asks for it as Firefox.window): a key, which Firefox
# may take before the page does or after it has left it; the clipboard; the small box "Paste" that it shows before a page may read
# that; what it asks under the address; its print window; what else is open.
WINDOW = r'''window.pylabWindow ??= (() => {
        const board = Services.clipboard, flavor = 'text/plain', holds = ['Meta', 'Control', 'Alt', 'Shift'];
        const hands = Cc['@mozilla.org/text-input-processor;1'].createInstance(Ci.nsITextInputProcessor);
        hands.beginInputTransactionForTests(window, () => true);
        const numbers = { Meta: 224, Shift: 16, Alt: 18, Control: 17, Enter: 13, Escape: 27, Tab: 9, ArrowLeft: 37, ArrowUp: 38, ArrowRight: 39, ArrowDown: 40, '/': 191, "'": 222 };
        const pressed = (key) => new KeyboardEvent('', { key, keyCode: numbers[key] ?? (/^F\d+$/.test(key) ? 111 + Number(key.slice(1)) : key.toUpperCase().charCodeAt(0)),
            code: /^[a-z]$/i.test(key) ? 'Key' + key.toUpperCase() : /^\d$/.test(key) ? 'Digit' + key : { ' ': 'Space', '/': 'Slash', "'": 'Quote' }[key] ?? key + (holds.includes(key) ? 'Left' : '') });
        const cargo = () => { const t = Cc['@mozilla.org/widget/transferable;1'].createInstance(Ci.nsITransferable); t.init(null); t.addDataFlavor(flavor); return t; };
        const box = () => document.getElementById('clipboardReadPasteMenuPopup');
        let signs = false;
        const asked = () => PopupNotifications._currentNotifications || [];
        return {
            async key(key, ...held) {
                for (const one of held) hands.keydown(pressed(one));
                hands.keydown(pressed(key)); hands.keyup(pressed(key));
                for (const one of held.reverse()) hands.keyup(pressed(one));
                await new Promise((r) => setTimeout(r, 150));       // (to the page and back: Firefox does what the page has left it)
            },
            sign(text, key) {        // (a text being put together, as after a dead key, and the key that made it so)
                hands.setPendingCompositionString(text); hands.appendClauseToPendingComposition(text.length, hands.ATTR_RAW_CLAUSE); hands.setCaretInPendingComposition(text.length);
                hands.flushPendingComposition(key && pressed(key)); signs = true;
            },
            signed(text, key) { const was = signs; signs = false; if (was) hands.commitCompositionWith(text, key && pressed(key)); return was; },
            put(text) {
                const t = cargo(), s = Cc['@mozilla.org/supports-string;1'].createInstance(Ci.nsISupportsString);
                s.data = text; t.setTransferData(flavor, s); board.setData(t, null, board.kGlobalClipboard);
            },
            text() {
                const t = cargo(), got = {};
                board.getData(t, board.kGlobalClipboard);
                try { t.getTransferData(flavor, got); } catch (e) { return null; }
                return got.value.QueryInterface(Ci.nsISupportsString).data;
            },
            box: () => box()?.state === 'open',
            paste(yes) { if (yes) box().activateItem(box().querySelector('menuitem')); else box().hidePopup(); },
            asked: () => asked().map((n) => n.id),
            answer(id, yes) { const n = asked().find((one) => one.id === id); (yes ? n.mainAction : n.secondaryActions[0]).callback({ checkboxChecked: true, source: 'button' }); n.remove(); },
            async printed() {       // (what the print window shows: how many sheets, of what; then the window is shut, and nothing is printed)
                const wait = async (what) => { for (let i = 0; i < 100; i++) { const r = what(); if (r) return r; await new Promise((r) => setTimeout(r, 100)); } return null; };
                const find = () => gBrowser.getTabDialogBox(gBrowser.selectedBrowser).getTabDialogManager()._dialogs.find((d) => d._frame?.contentWindow?.PrintEventHandler);
                const box = await wait(find);
                if (!box) return null;
                const shows = box._frame.parentElement.querySelector('print-preview');
                const page = await wait(() => box._frame.contentWindow._initialized && shows.lastPreviewBrowser?.getAttribute('sheet-count') && shows.lastPreviewBrowser);
                const said = page && { sheets: Number(page.getAttribute('sheet-count')), title: page.browsingContext.currentWindowGlobal.documentTitle };
                box.close();
                await wait(() => !find());
                return said;
            },
            zoom(by, letters) { ZoomManager.useFullZoom = !letters; ZoomManager.zoom = by; },
            open: () => ({ tabs: gBrowser.tabs.length, find: !(gBrowser.getCachedFindBar()?.hidden ?? true), boxes: [...document.querySelectorAll('panel, menupopup')].filter((p) => p.state === 'open').map((p) => p.id) }),
        };
    })(); '''

# The page translated by Firefox's own code, as when a reader asks for it; the translator is one that only makes capitals.
CAPITALS = r'''const { TranslationsDocument, LRUCache } = ChromeUtils.importESModule('chrome://global/content/translations/translations-document.sys.mjs');
    const line = new content.MessageChannel(), tell = (m) => line.port2.postMessage(Cu.cloneInto(m, content));
    const capitals = (text, isHTML) => (isHTML ? text.replace(/(<[^>]*>)|([^<]+)/g, (m, tag, words) => tag || words.toUpperCase()) : text.toUpperCase());
    line.port2.onmessage = ({ data }) => {
        if (data.type === 'TranslationsPort:GetEngineStatusRequest') tell({ type: 'TranslationsPort:GetEngineStatusResponse', status: 'ready' });
        else if (data.type !== 'TranslationsPort:CancelSingleTranslation')
            tell({ type: 'TranslationsPort:TranslationResponse', translationId: data.translationId, targetText: data.cachedTranslation ?? (data.sourceText ? capitals(data.sourceText, data.isHTML) : null) });
    };
    globalThis.pylabTranslated = new TranslationsDocument(content.document, 'en', 'sv', content.windowGlobalChild.innerWindowId, line.port1, () => {}, () => {}, new LRUCache({ sourceLanguage: 'en', targetLanguage: 'sv' }), true);'''

HERE = os.path.dirname(os.path.abspath(__file__))
with open(os.path.join(HERE, 'silence.js'), encoding='utf-8') as f:      # (with no loudspeaker, Firefox never lets a page's sound begin)
    SILENCE = f.read().replace('userActivation.WHEN', 'userActivation.hasBeenActive')

options = None


class Refused(Exception):
    """What a page or this has no answer to."""


def plain_value(v, seen):
    """What the protocol says of a value, as JSON has it (Chrome's returnByValue)."""
    kind, value = v['type'], v.get('value')
    if kind in ('string', 'boolean', 'bigint'):
        return value
    if kind == 'number':
        return {'NaN': None, 'Infinity': None, '-Infinity': None, '-0': 0}.get(value, value) if isinstance(value, str) else value
    if kind in ('null', 'undefined', 'symbol', 'function'):
        return None
    if kind in ('object', 'array') and value is None:
        raise Refused('Object reference chain is too long')
    if kind == 'object':
        return {k if isinstance(k, str) else str(plain_value(k, seen)): plain_value(x, seen) for k, x in value if x['type'] not in ('undefined', 'function', 'symbol')}
    if kind in ('array', 'htmlcollection', 'nodelist'):
        return [plain_value(x, seen) for x in value or []]
    if kind == 'date':
        return value
    return {}


class Firefox:
    """One Firefox with a profile of its own: a line to it, and what it says by itself."""

    async def start(self, storage):
        try:
            return await self.begin(storage)
        except BaseException:
            if getattr(self, 'process', None):
                await self.leave()
            raise

    async def begin(self, storage):
        self.storage, self.last, self.waiting, self.pages, self.chrome, self.leaving = storage, 0, {}, {}, None, False
        self.folder = tempfile.mkdtemp(prefix='pylab-firefox-')
        self.profile, home = os.path.join(self.folder, 'profile'), os.path.join(self.folder, 'home')
        # (what is missing of a home macOS makes when Firefox asks where it is, as folders that nobody may delete)
        for one in ('Library/Application Support', 'Library/Caches', 'Library/Preferences', 'Desktop', 'Documents', 'Downloads', 'Movies', 'Music', 'Pictures'):
            os.makedirs(os.path.join(home, one))
        os.mkdir(self.profile)
        through = {}
        if storage in proxies:      # (a site on this computer is asked for through it too, as Chrome is told to with <-loopback>)
            host, port = proxies[storage].removeprefix('http://').rsplit(':', 1)
            through = {'network.proxy.type': 1, 'network.proxy.no_proxies_on': '', 'network.proxy.allow_hijacking_localhost': True,
                       **{f'network.proxy.{kind}': host for kind in ('http', 'ssl')}, **{f'network.proxy.{kind}_port': int(port) for kind in ('http', 'ssl')}}
        settings = {**SETTINGS, 'ui.useOverlayScrollbars': 0 if options.bars == 'always' else 1, **({'browser.privatebrowsing.autostart': True} if options.private else {}), **through, **options.set}
        with open(os.path.join(self.profile, 'user.js'), 'w', encoding='utf-8') as f:
            f.writelines(f'user_pref({json.dumps(k)}, {json.dumps(v)});\n' for k, v in settings.items())
        # (a home of its own too: nothing is written in the person's, and what it finds there makes no difference)
        env = {**os.environ, 'HOME': home, 'CFFIXED_USER_HOME': home, 'MOZ_HEADLESS': '1', 'MOZ_HEADLESS_WIDTH': '2200', 'MOZ_HEADLESS_HEIGHT': '1500', 'MOZ_CRASHREPORTER_DISABLE': '1', 'MOZ_NO_REMOTE': '1', 'MOZ_REMOTE_ALLOW_SYSTEM_ACCESS': '1', 'MOZ_DISABLE_AUTO_SAFE_MODE': '1'}
        self.process = await asyncio.create_subprocess_exec(options.firefox, '--headless', '--no-remote', '--profile', self.profile, '--width', '2100', '--height', '1400',
                                                            '--remote-debugging-port', '0', 'about:blank',
                                                            stdin=asyncio.subprocess.DEVNULL, stdout=asyncio.subprocess.DEVNULL, stderr=asyncio.subprocess.PIPE, env=env)
        where = None
        async with asyncio.timeout(120):
            while line := (await self.process.stderr.readline()).decode(errors='replace'):
                if m := re.search(r'WebDriver BiDi listening on (ws://\S+)', line):
                    where = m[1]
                    break
        if not where:
            raise Refused('Firefox did not start')
        self.hearing = asyncio.create_task(self.drain())
        self.line = await connect(f'{where}/session', max_size=1 << 29, open_timeout=60, ping_interval=None, compression=None)
        self.reading = asyncio.create_task(self.read())
        await self.ask('session.new', {'capabilities': {'alwaysMatch': {'acceptInsecureCerts': True, 'unhandledPromptBehavior': {'default': 'ignore', 'file': 'dismiss'}}}})
        await self.ask('session.subscribe', {'events': ['log.entryAdded', 'browsingContext.userPromptOpened', 'browsingContext.contextCreated', 'input.fileDialogOpened']})
        await self.ask('script.addPreloadScript', {'functionDeclaration': f'() => {{ {SILENCE} }}'})
        self.first = (await self.ask('browsingContext.getTree', {}))['contexts'][0]['context']
        self.chrome = (await self.ask('browsingContext.getTree', {'moz:scope': 'chrome'}))['contexts'][0]['context']
        return self

    async def drain(self):
        while line := await self.process.stderr.readline():
            if options.loud:
                print('  firefox:', line.decode(errors='replace').rstrip()[:300], flush=True)

    async def read(self):
        with contextlib.suppress(ConnectionClosed):
            async for text in self.line:
                m = json.loads(text)
                if m.get('type') == 'event':
                    asyncio.create_task(self.said(m['method'], m['params']))
                    continue
                f = self.waiting.pop(m.get('id'), None)
                if f and not f.done():
                    if m['type'] == 'success':
                        f.set_result(m['result'])
                    else:
                        f.set_exception(Refused(f'{m["error"]}: {m["message"]}'))
        for f in self.waiting.values():
            if not f.done():
                f.set_exception(Refused('this Firefox has ended'))
        if not self.leaving:
            print('a Firefox has ended by itself', flush=True)

    async def ask(self, method, params):
        self.last += 1
        who = self.last
        f = self.waiting[who] = asyncio.get_running_loop().create_future()
        await self.line.send(json.dumps({'id': who, 'method': method, 'params': params}))
        return await f

    async def privileged(self, script):
        """A script with Firefox's own rights, run in its window."""
        r = await self.ask('script.evaluate', {'expression': script, 'target': {'context': self.chrome}, 'awaitPromise': True, 'resultOwnership': 'none'})
        if r['type'] == 'exception':
            raise Refused(r['exceptionDetails']['text'])
        return plain_value(r['result'], set())

    async def set(self, **settings):
        for name, value in settings.items():
            kind = 'Bool' if isinstance(value, bool) else 'Int' if isinstance(value, int) else 'String'
            await self.privileged(f'Services.prefs.set{kind}Pref({json.dumps(name.replace("__", "."))}, {json.dumps(value)}); 1')

    async def said(self, method, p):
        """What this Firefox says by itself."""
        try:
            context = p.get('context') or (p.get('source') or {}).get('context')
            page = self.pages.get(context)
            if method == 'browsingContext.contextCreated':
                opener = self.pages.get(p.get('originalOpener') or '')
                if opener and not p.get('parent'):
                    await opener.tell('Page.windowOpen', {'url': p['url']})
                    if p['context'] not in self.pages:
                        opener.opened.append(p['context'])
            elif not page:
                return
            elif method == 'log.entryAdded':
                if p['type'] == 'javascript':
                    # (the words, with no place, are Firefox's for a worker ended in mid-calculation: nothing of the page hears of it)
                    if p['level'] == 'error' and (p['text'] != 'uncaught exception: undefined' or p.get('stackTrace')):
                        stack = '\n'.join(f'{f["functionName"]}@{f["url"]}:{f["lineNumber"]}' for f in (p.get('stackTrace') or {}).get('callFrames', [])[:6])
                        await page.tell('Runtime.exceptionThrown', {'exceptionDetails': {'text': p['text'], 'exception': {'description': f'{p["text"]}\n{stack}'}}})
                elif p['level'] in ('error', 'warn') and await page.knows((p.get('stackTrace') or {}).get('callFrames', [])):
                    await page.tell('Runtime.consoleAPICalled', {'type': 'warning' if p['level'] == 'warn' else 'error', 'args': [{'type': 'string', 'value': p['text']}]})
            elif method == 'browsingContext.userPromptOpened':
                await page.tell('Page.javascriptDialogOpening', {'type': p['type'], 'message': p.get('message', '')})
            elif method == 'input.fileDialogOpened':
                page.box = p.get('element')
                if page.asks:
                    await page.tell('Page.fileChooserOpened', {'mode': 'selectMultiple' if p.get('multiple') else 'selectSingle', 'backendNodeId': -1})
            elif method == 'network.beforeRequestSent' and p.get('isBlocked'):
                await page.held(p)
        except Refused as e:
            print(f'{method}: {e}', flush=True)

    async def leave(self):
        self.leaving = True
        if hasattr(self, 'reading'):
            with contextlib.suppress(Refused, ConnectionClosed, asyncio.TimeoutError):
                await asyncio.wait_for(self.ask('browser.close', {}), 10)
        else:
            self.process.kill()
        with contextlib.suppress(asyncio.TimeoutError):
            await asyncio.wait_for(self.process.wait(), 15)
        if self.process.returncode is None:
            self.process.kill()
            await self.process.wait()
        for _ in range(20):
            shutil.rmtree(self.folder, ignore_errors=True)
            if not os.path.exists(self.folder):
                break
            await asyncio.sleep(0.2)


async def deaf(method, params):
    """A page that nobody listens to yet."""


class Page:
    def __init__(self, firefox, context):
        self.firefox, self.context, self.tell = firefox, context, deaf
        self.url, self.nodes, self.opened, self.scripts = 'about:blank', [], [], itertools.count(1)
        self.asks, self.box = False, None         # (a test chooses the files when the page opens a box for some; what opened it)
        self.at, self.down, self.fingers, self.numbers = None, [], {}, {}     # (where the mouse is, the keys held with others, the fingers down, what Firefox calls them)
        self.taken = None         # (a key that the input method has taken)
        self.patterns, self.intercept = [], None
        self.pressed, self.drags, self.effect, self.dropped = False, False, 'none', False       # (a button down; a test wants to hear of a drag; what a drop here would do; a drag is over)

    async def ask(self, method, **params):
        return await self.firefox.ask(method, {'context': self.context, **params})

    async def inside(self, script):
        """A script with Firefox's own rights in the page's process: `content` is the page's window, and what it returns comes back."""
        name = json.dumps(f'pylab {next(self.scripts)}')
        script = json.dumps(f'(async () => {{ let r; try {{ r = {{ good: await (async () => {{ {script} }})() }}; }} catch (e) {{ r = {{ bad: String(e) }}; }} sendAsyncMessage({name}, r); }})();')
        return await self.firefox.privileged(f'''new Promise((good, bad) => {{ const line = gBrowser.selectedBrowser.messageManager;
            line.addMessageListener({name}, function had(m) {{ line.removeMessageListener({name}, had); if ('bad' in m.data) bad(new Error(m.data.bad)); else good(m.data.good); }});
            line.loadFrameScript('data:application/javascript;charset=utf-8,' + encodeURIComponent({script}), false); }})''')

    async def focus(self):
        """The keyboard to this page (at its start the address has it)."""
        await self.ask('browsingContext.activate')
        await self.firefox.privileged('window.focus(); gBrowser.selectedBrowser.focus(); 1')
        for _ in range(100):
            if (await self.evaluate('document.hasFocus()'))['result'].get('value'):
                return
            await asyncio.sleep(0.02)
        print('the page has not got the keyboard', flush=True)

    async def evaluate(self, source):
        try:
            r = await self.firefox.ask('script.evaluate', {'expression': source, 'target': {'context': self.context}, 'awaitPromise': True, 'resultOwnership': 'none',
                                                           'serializationOptions': {'maxDomDepth': 0}})
        except Refused as e:
            return {'result': {'type': 'object'}, 'exceptionDetails': {'text': 'Uncaught', 'exception': {'description': str(e)}}}
        if r['type'] == 'exception':
            d = r['exceptionDetails']
            return {'result': {'type': 'object'}, 'exceptionDetails': {'text': 'Uncaught', 'exception': {'description': d['text']}}}
        v = r['result']
        if v['type'] in ('undefined', 'function', 'symbol'):
            return {'result': {'type': v['type']}}
        return {'result': {'type': v['type'], 'value': plain_value(v, set())}}

    async def knows(self, frames):
        """Whether the page itself has loaded the script that said something: if not, one of its workers has, of which Chrome's port says nothing here."""
        loaded = '[location.href, ...[...document.scripts].map((s) => s.src), ...performance.getEntriesByType("resource").map((r) => r.name)]'
        return not frames or not frames[0]['url'] or frames[0]['url'] in ((await self.evaluate(loaded))['result'].get('value') or [frames[0]['url']])

    async def act(self, *sources):
        await self.ask('input.performActions', actions=[s for s in sources if s['actions']])

    async def hold(self, mods):
        """Exactly these keys held with others."""
        want = [HELD[b] for b in HELD if mods & b]
        actions = [{'type': 'keyUp', 'value': KEYS[k]} for k in self.down if k not in want] + [{'type': 'keyDown', 'value': KEYS[k]} for k in want if k not in self.down]
        self.down = want
        if actions:
            await self.act({'type': 'key', 'id': 'keys', 'actions': actions})

    async def mouse(self, p):
        x, y = p['x'], p['y']
        await self.hold(p.get('modifiers', 0))
        if p['type'] == 'mouseWheel':
            await self.act({'type': 'wheel', 'id': 'wheel', 'actions': [{'type': 'scroll', 'x': round(x), 'y': round(y), 'deltaX': round(p.get('deltaX', 0)), 'deltaY': round(p.get('deltaY', 0))}]})
            return
        actions = []
        if p['type'] == 'mouseMoved' or self.at != (x, y):
            actions.append({'type': 'pointerMove', 'x': x, 'y': y, 'duration': 0})
            self.at = (x, y)
        if p['type'] != 'mouseMoved':
            actions.append({'type': 'pointerDown' if p['type'] == 'mousePressed' else 'pointerUp', 'button': BUTTONS.get(p.get('button'), 0)})
        if p['type'] != 'mouseMoved' and p.get('clickCount', 1) > 1:       # (one press after another counts as a new one there, however soon)
            if len(actions) > 1:
                await self.act({'type': 'pointer', 'id': 'mouse', 'parameters': {'pointerType': 'mouse'}, 'actions': actions[:1]})
            act = self.again(p)
        else:
            act = self.act({'type': 'pointer', 'id': 'mouse', 'parameters': {'pointerType': 'mouse'}, 'actions': actions})
        if p['type'] == 'mouseReleased' and self.dropped:
            self.dropped = False
            await self.unheard(act, 'pointermove', 'mousemove', 'pointerup', 'mouseup', 'click')
        else:
            await act
        if p['type'] != 'mouseMoved':
            self.pressed = p['type'] == 'mousePressed'
        elif self.drags and self.pressed and await self.inside('return !!content.windowUtils.dragSession;'):
            await self.tell('Input.dragIntercepted', {'data': {'items': [], 'own': True, 'dragOperationsMask': 1}})
        if p['type'] == 'mouseReleased':
            await self.hold(0)

    async def again(self, p):
        """The second press of a double-click, or the letting go of it."""
        kind, button = 'mousedown' if p['type'] == 'mousePressed' else 'mouseup', BUTTONS.get(p.get('button'), 0)
        await self.inside(f'content.synthesizeMouseEvent({json.dumps(kind)}, {p["x"]}, {p["y"]}, {{ button: {button}, clickCount: {p["clickCount"]} }}, {{}});')

    async def unheard(self, act, *kinds):
        """Something done of which the page hears nothing (the button let go after a drag, a finger taken away)."""
        kinds = json.dumps(kinds)
        await self.inside(f'globalThis.pylabUnheard = (e) => {{ e.stopImmediatePropagation(); e.preventDefault(); }}; for (const k of {kinds}) addEventListener(k, pylabUnheard, true);')
        try:
            await act
        finally:
            await self.inside(f'for (const k of {kinds}) removeEventListener(k, pylabUnheard, true);')

    async def drag(self, p):
        own = bool(p['data'].get('own'))
        step = {'kind': p['type'], 'own': own, 'files': p['data'].get('files') or [], 'items': p['data'].get('items') or [], 'x': p['x'], 'y': p['y'], 'effect': self.effect}
        self.effect = await self.inside(DRAG.replace('STEP', json.dumps(step)))
        if own and p['type'] in ('drop', 'dragCancel'):
            self.dropped = True

    async def key(self, p):
        name, mods, up = p.get('key', ''), p.get('modifiers', 0), p['type'] == 'keyUp'
        if p.get('windowsVirtualKeyCode') == 229:      # (a key that the input method takes: Firefox tells the page of it with what comes of it)
            self.taken = None if up else name
            return
        if name in HELD.values():
            bit = next(b for b, k in HELD.items() if k == name)
            await self.hold(mods & ~bit if up else mods | bit)
            return
        if name not in KEYS and len(name) != 1:
            raise Refused(f'the key {name!r}')
        if p.get('commands') and mods == 0:       # (the Edit menu; keys that are commands are so here as well)
            await self.firefox.privileged(''.join(f'goDoCommand("cmd_{one}"); ' for one in p['commands']) + '1')
            await self.evaluate('0')
            return
        if not up:
            await self.hold(mods)
        await self.act({'type': 'key', 'id': 'keys', 'actions': [{'type': 'keyUp' if up else 'keyDown', 'value': KEYS.get(name, name)}]})
        if up:
            await self.hold(0)

    async def touch(self, p):
        kind, now = p['type'], {f.get('id', k): f for k, f in enumerate(p['touchPoints'])}
        fingers = lambda some: [{'type': 'pointer', 'id': f'finger {k}', 'parameters': {'pointerType': 'touch'}, 'actions': a} for k, a in some]
        if kind == 'touchStart':
            new = {k: f for k, f in now.items() if k not in self.fingers}
            for k in new:
                self.numbers.setdefault(k, len(self.numbers) + 2)
            await self.act(*fingers((k, [{'type': 'pointerMove', 'x': f['x'], 'y': f['y'], 'duration': 0}, {'type': 'pointerDown', 'button': 0}]) for k, f in new.items()))
            self.fingers.update(new)
        elif kind == 'touchMove':
            await self.act(*fingers((k, [{'type': 'pointerMove', 'x': f['x'], 'y': f['y'], 'duration': 0}]) for k, f in now.items()))
            self.fingers.update(now)
        elif kind == 'touchEnd':
            gone = [k for k in self.fingers if k not in now]
            await self.act(*fingers((k, [{'type': 'pointerUp', 'button': 0}]) for k in gone))
            for k in gone:
                del self.fingers[k]
        elif kind == 'touchCancel':
            there = [{'identifier': self.numbers[k], 'offsetX': round(f['x']), 'offsetY': round(f['y']), 'radiiX': 1, 'radiiY': 1, 'pressure': 1} for k, f in self.fingers.items()]
            await self.inside(f'content.synthesizeTouchEvent("touchcancel", {json.dumps(there)}, 0, {{}});')
            await self.unheard(self.act(*fingers((k, [{'type': 'pointerUp', 'button': 0}]) for k in self.fingers)), 'touchend', 'pointerup', 'mousemove', 'mousedown', 'mouseup', 'click')
            self.fingers.clear()
        else:
            raise Refused(kind)

    async def held(self, p):
        """A request before it is sent: one that a test answers, or another, which goes on."""
        url, who = p['request']['url'], p['request']['request']
        if any(re.fullmatch(re.escape(one).replace(r'\*', '.*').replace(r'\?', '.'), url) for one in self.patterns):
            await self.tell('Fetch.requestPaused', {'requestId': who, 'request': {'url': url, 'method': p['request']['method']}})
        else:
            await self.firefox.ask('network.continueRequest', {'request': who})

    async def do(self, method, p):
        """What Chrome's debugging port does with this, and answers."""
        if method in GRANTED:
            return {}
        if method == 'Runtime.evaluate':
            return await self.evaluate(p['expression'])
        if method == 'Page.navigate':
            self.url = p['url']
            await self.ask('browsingContext.navigate', url=p['url'], wait='interactive')
            await self.focus()
            return {}
        if method == 'Page.reload':
            await self.ask('browsingContext.reload', wait='interactive')
            return {}
        if method == 'Page.addScriptToEvaluateOnNewDocument':
            r = await self.firefox.ask('script.addPreloadScript', {'functionDeclaration': f'() => {{ (0, eval)({json.dumps(p["source"])}); }}', 'contexts': [self.context]})
            return {'identifier': r['script']}
        if method == 'Page.removeScriptToEvaluateOnNewDocument':
            await self.firefox.ask('script.removePreloadScript', {'script': p['identifier']})
            return {}
        if method == 'Page.captureScreenshot':
            clip = p.get('clip')
            if clip and clip.get('scale', 1) != 1:
                k, x, y, wide, high = (clip[one] for one in ('scale', 'x', 'y', 'width', 'height'))      # (with the caret, which the protocol's own pictures lack)
                return {'data': await self.inside(f'''const e = content.document.createElement('canvas'), c = e.getContext('2d'); e.width = Math.round({wide * k}); e.height = Math.round({high * k});
                    c.scale({k}, {k}); c.drawWindow(content, {x}, {y}, {wide}, {high}, 'white', c.DRAWWINDOW_DRAW_CARET); return e.toDataURL('image/png').split(',')[1];''')}
            box = {'clip': {'type': 'box', **{k: clip[k] for k in ('x', 'y', 'width', 'height')}}} if clip else {}
            return {'data': (await self.ask('browsingContext.captureScreenshot', origin='viewport', **box))['data']}
        if method == 'Page.printToPDF':
            return {'data': (await self.ask('browsingContext.print', page={'width': 21.0, 'height': 29.7}))['data']}
        if method == 'Emulation.setEmulatedMedia':
            await self.firefox.privileged(f'gBrowser.selectedBrowser.browsingContext.mediumOverride = {json.dumps(p.get("media") or "")}; 1')
            return {}
        if method == 'Emulation.setDeviceMetricsOverride':
            await self.ask('browsingContext.setViewport', viewport={'width': p['width'], 'height': p['height']}, devicePixelRatio=p.get('deviceScaleFactor') or 1)
            await self.evaluate('new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r(1))))')
            return {}
        if method == 'Emulation.setTouchEmulationEnabled':
            on = p['enabled']
            await self.firefox.set(dom__w3c_touch_events__enabled=1 if on else 2, ui__primaryPointerCapabilities=1 if on else 6, ui__allPointerCapabilities=1 if on else 6)
            return {}
        if method == 'Network.setCacheDisabled':
            return {}
        if method == 'Network.clearBrowserCache':
            await self.firefox.privileged('Services.cache2.clear(); 1')
            return {}
        if method == 'Network.emulateNetworkConditions':        # (with a network or without: no slow one)
            await self.firefox.privileged(f'Services.io.offline = {json.dumps(bool(p.get("offline")))}; 1')
            return {}
        if method == 'Input.dispatchMouseEvent':
            await self.mouse(p)
            return {}
        if method == 'Input.dispatchKeyEvent':
            await self.key(p)
            return {}
        if method == 'Firefox.window':
            return {'value': await self.firefox.privileged(f'{WINDOW} pylabWindow[{json.dumps(p["do"])}](...{json.dumps(p.get("with", []))})')}
        if method == 'Firefox.wheel':            # (one turn of it: by pixels, 0, lines, 1, or pages, 2)
            await self.inside(f'content.windowUtils.sendWheelEvent({p["x"]}, {p["y"]}, 0, {p["by"]}, 0, {p["mode"]}, 0, 0, {p["by"]}, 0);')
            return {}
        if method == 'Firefox.translate':
            await self.inside(CAPITALS)
            return {}
        if method == 'Firefox.set':
            await self.firefox.set(**{p['name']: p['value']})
            return {}
        if method == 'Input.dispatchDragEvent':
            await self.drag(p)
            return {}
        if method == 'Input.setInterceptDrags':
            self.drags = p['enabled']
            return {}
        if method == 'CSS.forcePseudoState':
            await self.inside(f'''const e = content.document.querySelector({json.dumps(self.nodes[p["nodeId"] - 1])}); InspectorUtils.clearPseudoClassLocks(e);
                for (const one of {json.dumps(p["forcedPseudoClasses"])}) InspectorUtils.addPseudoClassLock(e, ':' + one);''')
            return {}
        if method == 'Input.dispatchTouchEvent':
            await self.touch(p)
            return {}
        if method in ('Input.insertText', 'Input.imeSetComposition'):
            text, by = json.dumps(p['text']), json.dumps(self.taken)
            self.taken = None
            await self.firefox.privileged(f'{WINDOW} pylabWindow.sign({text}, {by}); 1' if method == 'Input.imeSetComposition' else
                                          f'{WINDOW} pylabWindow.signed({text}, {by}) || window.windowUtils.sendContentCommandEvent("insertText", null, {text}); 1')
            await self.evaluate('0')       # (once the page has it: a key would overtake it on the way there)
            return {}
        if method == 'Fetch.enable':
            self.patterns = [one['urlPattern'] for one in p.get('patterns') or []]
            await self.firefox.ask('session.subscribe', {'events': ['network.beforeRequestSent'], 'contexts': [self.context]})
            self.intercept = (await self.firefox.ask('network.addIntercept', {'phases': ['beforeRequestSent'], 'contexts': [self.context]}))['intercept']
            return {}
        if method == 'Fetch.fulfillRequest':
            headers = [{'name': h['name'], 'value': {'type': 'string', 'value': h['value']}} for h in p.get('responseHeaders') or []]
            await self.firefox.ask('network.provideResponse', {'request': p['requestId'], 'statusCode': p.get('responseCode', 200), 'reasonPhrase': 'OK', 'headers': headers,
                                                               'body': {'type': 'base64', 'value': p.get('body') or ''}})
            return {}
        if method == 'Fetch.disable':
            if self.intercept:
                await self.firefox.ask('network.removeIntercept', {'intercept': self.intercept})
                self.intercept = None
            return {}
        if method == 'DOM.getDocument':
            return {'root': {'nodeId': 0}}
        if method == 'DOM.querySelector':
            self.nodes.append(p['selector'])
            return {'nodeId': len(self.nodes)}
        if method == 'Page.setInterceptFileChooserDialog':
            self.asks = p['enabled']
            return {}
        if method == 'DOM.setFileInputFiles':
            element = self.box
            if 'nodeId' in p:
                r = await self.firefox.ask('script.evaluate', {'expression': f'document.querySelector({json.dumps(self.nodes[p["nodeId"] - 1])})', 'target': {'context': self.context}, 'awaitPromise': False})
                element = {'sharedId': r['result']['sharedId']}
            if len(p['files']) == 1 and os.path.isdir(p['files'][0]):       # (a folder, which the protocol does not take)
                await self.firefox.ask('script.callFunction', {'functionDeclaration': '(e) => { window.pylabBox = e; }', 'arguments': [element], 'target': {'context': self.context}, 'awaitPromise': False})
                await self.inside(f"XPCNativeWrapper(content.wrappedJSObject.pylabBox).mozSetDndFilesAndDirectories([new content.Directory({json.dumps(p['files'][0])})]);")
                return {}
            await self.ask('input.setFiles', element=element, files=p['files'])
            return {}
        if method == 'Page.handleJavaScriptDialog':
            await self.ask('browsingContext.handleUserPrompt', accept=p.get('accept', True), **({'userText': p['promptText']} if 'promptText' in p else {}))
            return {}
        raise Refused(method)


ONE = str(uuid.uuid4())     # the storage of pages that have none of their own
firefoxes = {}              # by storage
proxies = {}                # the proxy of a storage that has one: 'http://host:port'
turn = asyncio.Lock()
pages = {}


async def do(page, method, p, tell):
    if method == 'Target.createBrowserContext':
        who = str(uuid.uuid4())
        if p.get('proxyServer'):
            proxies[who] = p['proxyServer']
        return {'browserContextId': who}
    if method == 'Target.createTarget':
        storage = p.get('browserContextId') or ONE
        if storage not in firefoxes:
            firefoxes[storage] = asyncio.create_task(Firefox().start(storage))
        fox = await firefoxes[storage]
        if fox.first:
            context, fox.first = fox.first, None
        else:
            context = (await fox.ask('browsingContext.create', {'type': 'window'}))['context']
        fox.pages[context] = pages[context] = Page(fox, context)
        return {'targetId': context}
    if method == 'Target.closeTarget':
        one = pages.pop(p['targetId'])
        one.firefox.pages.pop(one.context, None)
        for context in one.opened:
            with contextlib.suppress(Refused):
                await one.firefox.ask('browsingContext.close', {'context': context})
        if one.firefox.pages or one.firefox.storage == ONE:     # (the last page of a Firefox of its own goes with it)
            if one.firefox.pages:
                await one.ask('browsingContext.close')
            else:
                await one.ask('browsingContext.navigate', url='about:blank', wait='complete')
                one.firefox.first = one.context
        return {'success': True}
    if method == 'Target.attachToTarget':
        name = p['targetId']

        async def telling(method, params):
            await tell(method, params, name)
        pages[name].tell = telling
        return {'sessionId': name}
    if method == 'Browser.setDownloadBehavior':
        fox = await firefoxes[p.get('browserContextId') or ONE]
        how = {'type': 'allowed', 'destinationFolder': p['downloadPath']} if p.get('behavior') == 'allow' else None
        await fox.ask('browser.setDownloadBehavior', {'downloadBehavior': how})
        return {}
    if method == 'Target.disposeBrowserContext':
        fox = firefoxes.pop(p['browserContextId'], None)
        if fox:
            await (await fox).leave()
        return {}
    if method == 'Browser.grantPermissions':
        fox = await firefoxes[p.get('browserContextId') or ONE]
        if any(one.startswith('clipboard') for one in p['permissions']):
            await fox.set(dom__events__testing__asyncClipboard=True)
        return {}
    if not page:
        raise Refused(method)
    return await page.do(method, p)


async def talk(ws):
    async def tell(method, params, sid):
        with contextlib.suppress(ConnectionClosed):
            await ws.send(json.dumps({'method': method, 'params': params, 'sessionId': sid}))

    async def one(m):
        sid = m.get('sessionId')
        try:
            answer = {'result': await do(pages.get(sid), m['method'], m.get('params') or {}, tell)}
        except Refused as e:
            print(f'not in this browser: {m["method"]}: {e}', flush=True)
            answer = {'error': {'code': -32000, 'message': str(e)}, 'result': {}}
        except Exception as e:   # noqa: BLE001 (a fault of this file's own: told, where the test would wait for its answer)
            traceback.print_exc()
            answer = {'error': {'code': -32603, 'message': f'{type(e).__name__}: {e}'}, 'result': {}}
        with contextlib.suppress(ConnectionClosed):
            await ws.send(json.dumps({'id': m['id'], **answer, **({'sessionId': sid} if sid else {})}))

    # Each page's requests one after another, the pages beside each other. A script does not hold up what comes after it,
    # though it may wait for long, and an answer to what waits for one is given at once.
    lines, tasks = {}, set()

    def start(m):
        task = asyncio.create_task(one(m))
        tasks.add(task)
        task.add_done_callback(tasks.discard)

    async def line(q):
        while True:
            m = await q.get()
            if m['method'] == 'Runtime.evaluate':
                start(m)
                await asyncio.sleep(0)
            else:
                await one(m)
    with contextlib.suppress(ConnectionClosed):
        async for text in ws:
            m = json.loads(text)
            if m['method'] in ('Fetch.fulfillRequest', 'Page.handleJavaScriptDialog'):
                start(m)
                continue
            sid = m.get('sessionId') or ''
            if sid not in lines:
                q = asyncio.Queue()
                lines[sid] = (q, asyncio.create_task(line(q)))
            lines[sid][0].put_nowait(m)
    for _, task in lines.values():
        task.cancel()


def answer(status, body, headers):
    return Response(status, 'OK' if status == 200 else 'No', Headers({'Content-Length': str(len(body)), 'Connection': 'close', **headers}), body)


async def plain(connection, request):
    """What the port says to a plain request: which browser it is, and its pages."""
    if request.path.startswith('/devtools/'):
        return None
    at = f'ws://127.0.0.1:{options.port}/devtools'
    what = ({'Browser': 'Firefox', 'webSocketDebuggerUrl': f'{at}/browser'} if request.path == '/json/version'
            else [{'id': name, 'type': 'page', 'url': page.url, 'webSocketDebuggerUrl': f'{at}/page/{name}'} for name, page in pages.items()])
    return answer(200, json.dumps(what).encode(), {'Content-Type': 'application/json'})


async def main():
    async with serve(talk, '127.0.0.1', options.port, process_request=plain, open_timeout=120, max_size=1 << 28):
        print(f'Firefox is at port {options.port}', flush=True)
        over = asyncio.Event()
        for sign in (signal.SIGINT, signal.SIGTERM):
            asyncio.get_running_loop().add_signal_handler(sign, over.set)
        await over.wait()
    for one in list(firefoxes.values()):
        with contextlib.suppress(Exception):
            await (await one).leave()


def setting(text):
    name, _, value = text.partition('=')
    return name, json.loads(value)


if __name__ == '__main__':
    ask = argparse.ArgumentParser(description=__doc__.split('\n')[0])
    ask.add_argument('port', nargs='?', type=int, default=int(os.environ.get('PYLAB_CDP_PORT', '9311')))
    ask.add_argument('--firefox', default=os.environ.get('FIREFOX', '/Applications/Firefox.app/Contents/MacOS/firefox'))
    ask.add_argument('--bars', choices=['always', 'overlay'], default='overlay')
    ask.add_argument('--private', action='store_true')
    ask.add_argument('--loud', action='store_true', help='what Firefox itself says, too')
    ask.add_argument('--set', action='append', type=setting, default=[], metavar='NAME=VALUE', help='a setting of about:config')
    options = ask.parse_args()
    options.set = dict(options.set)
    sys.exit(asyncio.run(main()))
