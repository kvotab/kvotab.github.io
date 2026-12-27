#!/usr/bin/env python3
"""premiar.html in Firefox, every page of it.

What test-ui.py and test-random.py ask of Chrome's debugging port is asked of
Firefox here, by its own protocol (WebDriver BiDi): their sections and their
evenings run as they are, with the big screen and all the phones in windows of
one Firefox, each device with a storage of its own. How Firefox is started and
spoken to is written with the drawing game (cyklar/tests/test-firefox.py):
without a window, in a home folder and with a profile that go when it does.
Nothing is written in yours, and nothing is heard.

    FIREFOX=<the program> python3 premiar/tests/test-firefox.py [seed or section ...]

FIREFOX is the program inside the application, as in
/Applications/Firefox.app/Contents/MacOS/firefox (where it is looked for if
none is named); it can also be a copy that is not installed. Numbers are
evenings at random, names the sections of test-ui.py; without either, two
evenings and the sections in SECTIONS. The same server as for test-ui.py is
needed (PM_HTTP_PORT, PM_RELAY_PORT), and no Chrome.

Not everything of test-ui.py's can be asked of Firefox, and these four of its
sections are left out:

- ahead: the internet can not be taken from one of Firefox's pages (in the
  evenings that happening is left out).
- older: nor can a page be handed another style sheet than its own.
- unpressed: whatever the test asks of a page counts as a press on it.
- kept: a page that is loaded again has lost its connections before it is told
  so, and the phones of a game that is gone for good hear that contact was lost,
  not that it is over. (All else in it can be asked by its name.)
"""
import asyncio
import importlib.util
import json
import os
import sys
import traceback

HERE = os.path.dirname(os.path.abspath(__file__))
SECTIONS = ['lobby', 'local', 'phones', 'trailers', 'language', 'layouts', 'music', 'look', 'room', 'ways', 'crowd', 'timed', 'struck', 'own', 'sound', 'late', 'ending', 'pocket',
            'pause', 'people', 'contact', 'slips', 'alone', 'keeping', 'faults']


def load(name, *path):
    spec = importlib.util.spec_from_file_location(name, os.path.join(HERE, *path))
    m = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(m)
    return m


T = load('pmtest', 'test-ui.py')
C = load('cyfirefox', '..', '..', 'cyklar', 'tests', 'test-firefox.py')
C.KEYS.update({'End': '\ue010', 'Home': '\ue011'})


class Page(T.Page):
    """A page of Firefox that answers to what test-ui.py asks of one of Chrome's."""

    def __init__(self, fox, context, user):
        super().__init__(None, context, user)
        self.fox = fox
        self.leaving = 0    # (how often it asked before it was left: Fox.pump)

    pump, device, js, act = (C.Page.__dict__[n] for n in ('pump', 'device', 'js', 'act'))

    async def tap_on(self, selector):
        """(A finger that is put down and lifted by its remote control is a press to Firefox only now and then: the mouse is one.)"""
        await self.click_on(selector)

    async def twice(self, selector):
        """(Firefox can not be told when a press is made, and on a slow computer it makes the second one late: the page is told that it came 0.12 s after the first.)"""
        x, y, w, h = await self.rect(selector)
        await self.js("""((real) => {
          const times = new Map();
          Object.defineProperty(Event.prototype, 'timeStamp', { configurable: true, get() {
            if (this.type !== 'click') return real.get.call(this);
            if (!times.has(this)) times.set(this, times.size ? [...times.values()][0] + 120 : real.get.call(this));
            return times.get(this);
          } });
          window.__realTimes = () => Object.defineProperty(Event.prototype, 'timeStamp', real);
          return 1; })(Object.getOwnPropertyDescriptor(Event.prototype, 'timeStamp'))""")
        press = [{'type': 'pointerDown', 'button': 0}, {'type': 'pointerUp', 'button': 0}]
        await self.act('mouse', {'type': 'pointerMove', 'x': round(x + w / 2), 'y': round(y + h / 2)}, *press, *press)
        await asyncio.sleep(0.05)
        await self.js('(window.__realTimes(), 1)')

    async def call(self, method, params=None, timeout=60):
        if method == 'Network.setBlockedURLs':
            for u in params['urls']:
                await self.fox.call('network.addIntercept', {'phases': ['beforeRequestSent'], 'contexts': [self.tid], 'urlPatterns': [
                    {'type': 'pattern', 'pathname': f"/{folder}/{kind}/{u.strip('*/')}"} for folder in ('premiar', 'cyklar', 'resources') for kind in ('js', 'css')]})
            return {}
        if method == 'Emulation.setEmulatedMedia':   # (a setting of Firefox's own, of which its pages hear a moment later)
            less = any(f['name'] == 'prefers-reduced-motion' and f['value'] == 'reduce' for f in params['features'])
            await self.fox.set('ui.prefersReducedMotion', int(less))
            await self.until(f"matchMedia('(prefers-reduced-motion: reduce)').matches === {json.dumps(less)}", 5)
            return {}
        return await C.Page.call(self, method, params, timeout)


class Browser(C.Browser):
    """T.Browser's place: every page in a window of one Firefox, every device a container of its own there."""

    def __init__(self, relay=''):
        super().__init__()
        self.relay = relay

    async def start(self):
        await super().start()
        return self

    async def open(self, user, name):
        c = await self.fox.call('browsingContext.create', {'type': 'window', 'userContext': user})
        p = Page(self.fox, c['context'], user)
        p.name = name
        self.fox.pages[p.tid] = p
        self.pages.append(p)
        if self.relay is not None:
            await p.call('Page.addScriptToEvaluateOnNewDocument', {'source': f'window.__kvotRelay = {json.dumps(self.relay)};'})
        await p.call('Page.addScriptToEvaluateOnNewDocument', {'source': T.EVERY_PRESS})
        return p

    async def end(self):
        for p in list(self.pages):
            try:
                m = await asyncio.wait_for(p.js("typeof PM === 'object' && PM.test && PM.test.missed.length ? PM.test.missed : null"), 5)
                if m:
                    T.missed.append((p.name, m))
            except Exception:
                pass   # a page that is gone, or is no page of the game
        await self.fox.end()


async def main():
    T.Browser = Browser
    R = load('pmrandom', 'test-random.py')
    R.T, R.check = T, T.check   # (counted together)

    class Evening(R.Evening):
        async def offline(self, seconds):
            await asyncio.sleep(seconds)

    for what in sys.argv[1:] or ['1', '2'] + SECTIONS:
        print(f'\n== {what}', flush=True)
        try:
            await (R.evening(int(what), Evening) if what.isdigit() else getattr(T, what)())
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
