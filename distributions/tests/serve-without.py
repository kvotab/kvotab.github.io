#!/usr/bin/env python3
"""The test server, but one that can be told to be without some files, for test-faults.py in a browser that cannot be told
to leave them out itself (Safari's engine and Firefox: DS_WITHOUT=server).

    python3 distributions/tests/serve-without.py 8852
    curl 'http://127.0.0.1:8852/__without?gone=*plotly-2.27*'    # without these, by * and ?, until told otherwise
    curl 'http://127.0.0.1:8852/__without?empty=*js/chart.js*'   # with these, but nothing in them
    curl 'http://127.0.0.1:8852/__without'                       # with everything again

What the page asks of Plotly's own server it asks of this one, so that that can be missing too. Nothing that it gives is
kept by the browser.
"""
import fnmatch
import functools
import os
import sys
import urllib.parse

REPO = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, os.path.join(REPO, 'resources', 'tests'))
import serve  # noqa: E402

PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 8852
CDN = b'https://cdn.plot.ly/'
missing, empty = [], []


def read(path):
    with open(os.path.join(REPO, path), 'rb') as f:
        return f.read()


class Handler(serve.Handler):
    def do_GET(self):
        at = urllib.parse.urlsplit(self.path)
        if at.path == '/__without':
            told = urllib.parse.parse_qs(at.query)
            missing[:], empty[:] = told.get('gone', []), told.get('empty', [])
            return self.give(b'ok', 'text/plain')
        if any(fnmatch.fnmatch(self.path, one) for one in missing):
            return self.send_error(404)
        if any(fnmatch.fnmatch(self.path, one) for one in empty):
            return self.give(b'', 'text/javascript')
        if at.path.startswith('/cdn.plot.ly/'):
            return self.give(read('vendors/js/plotly-2.27.0.min.js'), 'text/javascript')
        if at.path.endswith('/distributions/js/plotter.js'):
            return self.give(read('distributions/js/plotter.js').replace(CDN, b'http://127.0.0.1:%d/cdn.plot.ly/' % PORT), 'text/javascript')
        return super().do_GET()

    def give(self, body, kind):
        self.send_response(200)
        self.send_header('Content-Type', kind)
        self.send_header('Content-Length', str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def end_headers(self):
        self.send_header('Cache-Control', 'no-store')
        super().end_headers()

    def log_message(self, *args):
        pass


if __name__ == '__main__':
    serve.Server(('127.0.0.1', PORT), functools.partial(Handler, directory=REPO)).serve_forever()
