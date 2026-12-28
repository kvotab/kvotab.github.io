"""What a page asks the network for, met on its way: a file held back until it is let go, one that is never had, one that
comes empty. For the suites on what the page does before all of it is there, and without a network.

    from rtm_between import Between

    async with Between(page, {'rtm-ui-charts.js': 'hold'}) as between:
        ...                                  # the page asks, and waits
        await between.asked('rtm-ui-charts.js')
        await between.let_go('rtm-ui-charts.js')

`what` is 'hold', 'none' (the connection fails), 'empty' (an answer with nothing in it) or a number, an answer of that
status. A name is looked for anywhere in an address. It speaks to the page by a connection of its own, beside the
suite's: pages opened with wait=False are not on their way yet. A worker's own requests are not met here.
"""
import asyncio
import json

import websockets

from rtm_parts import A


class Between:
    def __init__(self, page, rules):
        self.page = page
        self.rules = dict(rules)
        self.held = {}
        self.seen = []
        self.n = 0

    async def __aenter__(self):
        self.ws = await websockets.connect(f'ws://127.0.0.1:{A.CDP}/devtools/page/{self.page.tid}', max_size=None, ping_interval=None)
        self.pump = asyncio.create_task(self._pump())
        await self._send('Fetch.enable', {'patterns': [{'urlPattern': '*'}]})
        return self

    async def __aexit__(self, *_):
        await self._send('Fetch.disable', {})
        self.pump.cancel()
        await self.ws.close()

    async def _send(self, method, params):
        self.n += 1
        await self.ws.send(json.dumps({'id': self.n, 'method': method, 'params': params}))

    async def _pump(self):
        async for raw in self.ws:
            r = json.loads(raw)
            if r.get('method') == 'Fetch.requestPaused':
                await self._meet(r['params']['requestId'], r['params']['request']['url'])

    async def _meet(self, rid, url):
        name = next((k for k in self.rules if k in url), None)
        what = self.rules.get(name)
        self.seen.append(url)
        if what == 'hold':
            self.held.setdefault(name, []).append(rid)
        elif what == 'none':
            await self._send('Fetch.failRequest', {'requestId': rid, 'errorReason': 'ConnectionFailed'})
        elif what is None:
            await self._send('Fetch.continueRequest', {'requestId': rid})
        else:
            await self._send('Fetch.fulfillRequest', {'requestId': rid, 'responseCode': 200 if what == 'empty' else what,
                                                      'responseHeaders': [{'name': 'Content-Type', 'value': 'text/javascript'}], 'body': ''})

    async def asked(self, name, limit=30):
        """Whether the page has asked for a file, waited for."""
        for _ in range(int(limit / 0.05)):
            if any(name in u for u in self.seen):
                return True
            await asyncio.sleep(0.05)
        return False

    async def let_go(self, name):
        """The file held back on its way again, and what is asked for by that name from here on let by."""
        self.rules.pop(name, None)
        for rid in self.held.pop(name, []):
            await self._send('Fetch.continueRequest', {'requestId': rid})
