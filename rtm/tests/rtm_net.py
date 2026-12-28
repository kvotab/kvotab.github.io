"""A site of a suite's own, which can be cut off: the files of the repository on a port of its own, with others in the place
of some where a check wants them so. The browser's own switch for being offline does not hold for a service worker.

    from rtm_net import Net

    async with Net() as net:
        await net.goto(page)                      # the page from there, waited for
        net.set('off')                            # nothing gets through; 'silent': what is asked is taken and never answered
        net.other['/rtm/js/rtm-mix.js'] = b''     # what lies at that path, for the network
        net.lost.add('/rtm/js/rtm-mix.js')        # the line is cut where that one is asked for, and holds for the others
        net.wait = 0.3                            # s that each answer takes
        net.asked                                 # what has been asked for and answered, in order: '/rtm/js/rtm-mix.js?v=…'
        net.copies                                # those of them that were asked for in order to be kept (rtm-ui-offline.js)
"""
import asyncio
import hashlib
import mimetypes
import os
import re

from rtm_parts import A

SITE = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..'))
TYPES = {'.js': 'text/javascript', '.webmanifest': 'application/manifest+json', '.woff2': 'font/woff2'}


class Net:
    def __init__(self):
        self.mode = 'on'
        self.asked = []
        self.copies = []
        self.other = {}
        self.lost = set()
        self.after = None      # called with a path once its file has been given
        self.wait = 0
        self.open = set()

    async def __aenter__(self):
        self.server = await asyncio.start_server(self._serve, '127.0.0.1', 0, limit=2 ** 20, backlog=512)
        self.origin = 'http://127.0.0.1:%d' % self.server.sockets[0].getsockname()[1]
        self.url = f'{self.origin}/rtm.html'
        return self

    async def __aexit__(self, *_):
        self.set('off')
        self.server.close()

    def set(self, mode):
        self.mode = mode
        if mode != 'on':
            for w in list(self.open):
                w.transport.abort()

    async def goto(self, page, mode='on', frag='', whole=True, limit=None):
        """The page loaded afresh on a network that is so. By way of about:blank: an address that differs from the one shown only after its # loads nothing."""
        self.set(mode)
        self.asked.clear()
        self.copies.clear()
        await page.call('Page.navigate', {'url': 'about:blank'}, session=page.sid)
        await A.settle(page, 'location.href', 'about:blank')
        await page.call('Page.navigate', {'url': self.url + frag}, session=page.sid)
        return await A.until(page, A.WHOLE, limit=limit) if whole else None

    async def _serve(self, r, w):
        self.open.add(w)
        try:
            while True:
                head = (await r.readuntil(b'\r\n\r\n')).decode('latin-1')
                if self.mode == 'off':
                    w.transport.abort()
                    return
                target = head.split(' ', 2)[1]
                self.asked.append(target)
                if '\r\nx-rtm-copy:' in head.lower():
                    self.copies.append(target)
                if self.mode == 'silent':
                    await asyncio.sleep(3600)
                await asyncio.sleep(self.wait)
                path = target.split('?')[0]
                if path in self.lost:
                    w.transport.abort()
                    return
                body = self.other.get(path)
                if body is None:
                    body = self.file(path)
                said = '200 OK' if body is not None else '404 Not Found'
                body = b'no such file' if body is None else body
                kind = TYPES.get(os.path.splitext(path)[1]) or mimetypes.guess_type(path)[0] or 'application/octet-stream'
                w.write(f'HTTP/1.1 {said}\r\nContent-Type: {kind}\r\nContent-Length: {len(body)}\r\nETag: "{hashlib.md5(body).hexdigest()}"\r\nCache-Control: max-age=600\r\n\r\n'.encode() + body)
                await w.drain()
                if self.after:
                    await asyncio.sleep(0.1)   # (the browser has it)
                    self.after(path)
        except (asyncio.IncompleteReadError, ConnectionError, asyncio.CancelledError, OSError):
            pass
        finally:
            self.open.discard(w)
            w.close()

    @staticmethod
    def file(path):
        """A file of the repository, as bytes; None where there is none."""
        name = os.path.normpath(os.path.join(SITE, path.lstrip('/')))
        if not name.startswith(SITE) or not os.path.isfile(name):
            return None
        with open(name, 'rb') as f:
            return f.read()

    def version(self, stamp, script='rtm-ui-tune.js', text=None):
        """The site has another version: the page names one script by another address, and what lies there is `text`, or the script as it is with a mark of the version."""
        html = self.file('/rtm.html').decode('utf-8')
        named = re.sub(rf'({re.escape(script)}\?v=)\w+', rf'\g<1>{stamp}', html)
        assert named != html
        self.other['/rtm.html'] = named.encode('utf-8')
        path = f'/rtm/js/{script}'
        self.other[path] = self.file(path) + f"\nwindow.__version = '{stamp}';\n".encode('utf-8') if text is None else text
