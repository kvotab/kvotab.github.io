#!/usr/bin/env python3
"""Firefox in Chrome's place, for the tests in this folder, as webkit.py puts
Safari's engine there.

    python3 firefox.py [PORT] [--firefox PROGRAM] [--bars always|overlay]
    python3 test-keys.py          # as ever

It listens where Chrome's debugging port would be, 9222 or the port named. It is
PyLAB's stand-in, whose head says what else it can be told
(pylab/tests/firefox.py), with what the tests here ask for besides:

    a line to each page        driver.py and page.py talk to a page at an address
                               of its own, PyLAB's tests to all at one
    one window for them all    only the first window of a Firefox has the keyboard,
                               and most tests have one page after another: the next
                               has the window of the last, without what that left
    the theme, and requests    that are let on or failed, not only answered
    a tab that a page opens    is a page of its own there, and can be asked

A test that has two pages beside each other gives each a Browser of its own.
"""
import asyncio
import contextlib
import json
import os
import sys
import types

OWN = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'pylab', 'tests', 'firefox.py')
KINDS = {'script': 'Script', 'style': 'Stylesheet', 'document': 'Document', 'font': 'Font', 'image': 'Image'}


def stand_in():
    """PyLAB's, up to where it begins, and how it begins."""
    with open(OWN, encoding='utf-8') as f:
        text, begins = f.read().split("\nif __name__ == '__main__':\n")
    module = types.ModuleType('firefox_stand_in')
    module.__file__ = os.path.abspath(OWN)
    exec(compile(text, module.__file__, 'exec'), module.__dict__)
    return module, begins


fox, begins = stand_in()
plain_do, plain_page_do, plain_held, plain_talk, plain_said, plain_list = fox.do, fox.Page.do, fox.Page.held, fox.talk, fox.Firefox.said, fox.plain


asked = {}      # what is held back: which kind of request it is, and its headers


class Line:
    """What a test says and hears. Where the line is to one page, what is said gets the page's name on its way in, and what is heard loses it."""

    def __init__(self, ws):
        self.ws, self.name = ws, ws.request.path.partition('/devtools/page/')[2]

    async def send(self, text):
        m = json.loads(text)
        if m.get('method') == 'Fetch.requestPaused':
            kind, headers = asked[m['params']['requestId']]
            m['params'].update(resourceType=kind, request={**m['params']['request'], 'headers': headers})
        if self.name:
            m.pop('sessionId', None)
        if m.get('id') != 'attached':
            await self.ws.send(json.dumps(m))

    async def __aiter__(self):
        if self.name:
            yield json.dumps({'id': 'attached', 'method': 'Target.attachToTarget', 'params': {'targetId': self.name}})
        async for text in self.ws:
            m = json.loads(text)
            if self.name:
                m['sessionId'] = self.name
            if m['method'] in ('Fetch.continueRequest', 'Fetch.failRequest'):
                # (as an answer is given: at once, while the page that waits for it is still on its way)
                m.update(method='Fetch.fulfillRequest', params={**m['params'], 'instead': m['method']})
            yield json.dumps(m)


async def talk(ws):
    await plain_talk(Line(ws))


async def held(self, p):
    """A request before it is sent. A test that answers some of them hears of them all."""
    asks = p['request']
    kind, headers = asked[asks['request']] = KINDS.get(asks.get('destination'), 'Fetch'), {h['name']: h['value'].get('value', '') for h in asks.get('headers') or []}
    await self.tell('Network.requestWillBeSent', {'requestId': asks['request'], 'type': kind, 'request': {'url': asks['url'], 'method': asks['method'], 'headers': headers}})
    try:
        await plain_held(self, p)
    finally:
        asked.pop(asks['request'], None)


async def said(self, method, p):
    await plain_said(self, method, p)
    if method == 'browsingContext.contextCreated' and any(p['context'] in one.opened for one in self.pages.values()):
        opened = fox.pages[p['context']] = self.pages[p['context']] = fox.Page(self, p['context'])
        opened.theirs = True


async def pages_there(connection, request):
    """(where a tab that a page has opened is, nobody has told this file)"""
    if request.path.startswith('/json/list'):
        for one in [*fox.pages.values()]:
            if getattr(one, 'theirs', False):
                one.url = (await one.evaluate('location.href'))['result'].get('value') or 'about:blank'
    return await plain_list(connection, request)


async def page_do(self, method, p):
    if method in ('Page.navigate', 'Page.reload'):
        self.at = None      # (Firefox begins from the corner on every page: the mouse is moved there anew)
    if method == 'Page.bringToFront' and self.opened:
        await self.focus()
    if method == 'Fetch.fulfillRequest' and 'instead' in p:
        await self.firefox.ask(f'network.{"continue" if p["instead"] == "Fetch.continueRequest" else "fail"}Request', {'request': p['requestId']})
        return {}
    if method == 'Emulation.setEmulatedMedia':
        for one in p.get('features') or []:
            if one['name'] == 'prefers-color-scheme':
                await self.firefox.set(**{'layout.css.prefers-color-scheme.content-override': 0 if one['value'] == 'dark' else 1})
    if method == 'Page.addScriptToEvaluateOnNewDocument':
        # (not in the empty page that comes before, where storage is refused)
        answer = await plain_page_do(self, method, {'source': f'if (/^http/.test(location.protocol)) (0, eval)({json.dumps(p["source"])});'})
        self.first = [*getattr(self, 'first', []), answer['identifier']]
        return answer
    return await plain_page_do(self, method, p)


leaving = set()


async def do(page, method, p, tell):
    if method == 'Target.createTarget' and leaving:
        await asyncio.wait(leaving)
    one = fox.pages.get(p.get('targetId')) if method == 'Target.closeTarget' else None
    for context in one.opened if one else []:
        fox.pages.pop(context, None)
        one.firefox.pages.pop(context, None)
    if not one or len(one.firefox.pages) > 1:
        return await plain_do(page, method, p, tell)
    # (a test may be over as soon as it has said this: it is done all the same)
    done = asyncio.create_task(left(one))
    leaving.add(done)
    done.add_done_callback(leaving.discard)
    return await asyncio.shield(done)


async def left(one):
    """Its window goes on to the next page: without its scripts, what it held back, and what its tab kept."""
    # (On a computer that was very busy a page once stopped answering for good: the test is told so.)
    async with asyncio.timeout(120):
        with contextlib.suppress(fox.Refused):
            await one.evaluate('try { sessionStorage.clear(); } catch (e) { /* none */ } 0')
        for script in getattr(one, 'first', []):
            with contextlib.suppress(fox.Refused):
                await one.firefox.ask('script.removePreloadScript', {'script': script})
        if one.intercept:
            await one.firefox.ask('network.removeIntercept', {'intercept': one.intercept})
        for context in one.opened:
            with contextlib.suppress(fox.Refused):
                await one.firefox.ask('browsingContext.close', {'context': context})
        fox.pages.pop(one.context)
        one.firefox.pages.pop(one.context, None)
        await one.ask('browsingContext.navigate', url='about:blank', wait='complete')
    one.firefox.first = one.context
    return {'success': True}


fox.do, fox.Page.do, fox.Page.held, fox.talk, fox.Firefox.said, fox.plain = do, page_do, held, talk, said, pages_there

if __name__ == '__main__':
    os.environ.setdefault('PYLAB_CDP_PORT', '9222')
    sys.argv[0] = fox.__file__
    exec(compile('if True:\n' + begins, fox.__file__, 'exec'), fox.__dict__)
