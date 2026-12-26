#!/usr/bin/env python3
"""The server for the page suites with Python from this computer: resources/tests/serve.py, and one thing more.

    python3 pylab/tests/serve_kept.py 8811
    python3 pylab/tests/serve_kept.py 8811 --directory another/copy --keep some/folder

Every page of PyLAB fetches 35 MB from cdn.jsdelivr.net (Pyodide, NumPy and SciPy), and the suites open some hundred
pages, each with a cache of its own. On a network that is slow for a minute one of them is not ready in time, and a check
fails that has nothing to do with it. Here a file of Pyodide's is fetched when somebody first asks for it and kept in a
folder (--keep; else one among the user's caches), and all pages get it from there: a run takes about half the time and
fetches nothing.

The page learns of it by the one line of pylab/js/pylab-worker.mjs that has the address, which is changed as that file is
sent; on the disk it stays as it is. test-ui-offline.py, which is about the network, has a server of its own and does
without this one.

Fetches with curl.
"""
import argparse
import functools
import importlib.util
import os
import re
import subprocess
import threading

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
CDN = 'https://cdn.jsdelivr.net'
FILE = re.compile(r'/pyodide/v[\w.]+/full/[\w.+-]+')
WORKER = '/pylab/js/pylab-worker.mjs'

spec = importlib.util.spec_from_file_location('serve', os.path.join(ROOT, 'resources', 'tests', 'serve.py'))
serve = importlib.util.module_from_spec(spec)
spec.loader.exec_module(serve)


def caches():
    """The user's folder for what can be fetched again."""
    mac = os.path.expanduser('~/Library/Caches')
    return os.environ.get('XDG_CACHE_HOME') or (mac if os.path.isdir(mac) else os.path.expanduser('~/.cache'))


class Handler(serve.Handler):
    """The files of a folder, those of Pyodide's out of another, and the worker with their address here."""
    extensions_map = {**serve.Handler.extensions_map, '.mjs': 'text/javascript', '.wasm': 'application/wasm'}
    keep = ''
    ones, guard = {}, threading.Lock()       # a lock for each file, so that none is fetched twice

    def translate_path(self, path):
        """A path of the site's, or of the files kept."""
        bare = path.split('?')[0].split('#')[0]
        return os.path.join(self.keep, *bare.split('/')[2:]) if FILE.fullmatch(bare) else super().translate_path(path)

    def fetched(self, path):
        """Whether the file of Pyodide's at path is here, or could be fetched now."""
        at = self.translate_path(path)
        with self.guard:
            lock = self.ones.setdefault(at, threading.Lock())
        with lock:
            if os.path.exists(at):
                return True
            os.makedirs(os.path.dirname(at), exist_ok=True)
            part = f'{at}.{os.getpid()}.part'
            # (a connection that goes silent is given up after a quarter of a minute, and another is tried)
            for _ in range(5):
                code = subprocess.run(['curl', '-sf', '--compressed', '--connect-timeout', '20', '--speed-time', '15', '--speed-limit', '1000', '-o', part, CDN + path], check=False).returncode
                if code == 0:
                    os.replace(part, at)
                    print(f'fetched {CDN}{path}', flush=True)
                    return True
                if code == 22:                       # (there is no such file)
                    break
            if os.path.exists(part):
                os.remove(part)
            return False

    def do_GET(self):
        """Files as ever, but for the two."""
        bare = self.path.split('?')[0]
        if FILE.fullmatch(bare) and not self.fetched(bare):
            self.send_error(502, f'{CDN}{bare} could not be fetched')
        elif bare == WORKER and os.path.isfile(self.translate_path(bare)):
            with open(self.translate_path(bare), encoding='utf-8') as f:
                data = f.read().replace(f'{CDN}/pyodide/', f'http://{self.headers["Host"]}/pyodide/').encode()
            self.send_response(200)
            self.send_header('Content-Type', 'text/javascript')
            self.send_header('Content-Length', str(len(data)))
            self.end_headers()
            self.wfile.write(data)
        else:
            super().do_GET()


def main():
    """Serve until interrupted."""
    ap = argparse.ArgumentParser(description=__doc__.split('\n', 1)[0])
    ap.add_argument('port', nargs='?', type=int, default=8811)
    ap.add_argument('--directory', '-d', default=ROOT)
    ap.add_argument('--keep', default=os.path.join(caches(), 'pylab-tests'), metavar='FOLDER')
    a = ap.parse_args()
    Handler.keep = os.path.abspath(a.keep)
    with serve.Server(('127.0.0.1', a.port), functools.partial(Handler, directory=a.directory)) as httpd:
        print(f'Serving {a.directory} on http://127.0.0.1:{httpd.server_address[1]}/, Python out of {Handler.keep}', flush=True)
        try:
            httpd.serve_forever()
        except KeyboardInterrupt:
            print()


if __name__ == '__main__':
    main()
