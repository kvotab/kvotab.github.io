#!/usr/bin/env python3
"""proj.html in Safari's engine, on macOS: the same page in a wide window and
in one as narrow as a phone, side by side, each used by a script (webkit.js).

A page in Safari's engine is a WKWebView off every screen: the program of the
drawing game's tests (cyklar/tests/webkit-phone.swift, built here with
swiftc). It runs a script in the page and gives back what the script returns.
The script goes through the page once, by events of its own making: what is
looked at is what the engine does with the page's code and styles, not every
rule of the page, which test-ui.py goes through in Chrome.

The page comes from a server of this test's own, on a port that is free, which
gives the map a grey picture for the site's tiles and answers in Wikidata's
and Nominatim's place, so that no one else is asked; Leaflet comes from the network. Needs
Xcode's command line tools (swiftc).

    python3 proj/tests/test-webkit.py          # about 20 s
    python3 proj/tests/test-webkit.py <folder>  # and keeps a picture of each there
"""
import base64
import functools
import http.server
import json
import os
import subprocess
import sys
import tempfile
import threading
import urllib.parse

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
sys.path.insert(0, os.path.join(ROOT, 'resources', 'tests'))
from page import GREY   # noqa: E402
from serve import Handler, Server   # noqa: E402

SIZES = ('1280x900', '390x844')
# Addresses of others, by the script that asks them, and what stands in.
OTHERS = {
    '/resources/js/site.js': {'https://tile.jawg.io/': '/grey/'},
    '/proj/js/proj-places.js': {'https://www.wikidata.org/w/api.php': '/places', 'https://nominatim.openstreetmap.org/search': '/addresses'},
}
PLACE = {'query': {'pages': [{
    'pageid': 1, 'index': 1, 'title': 'Q1', 'coordinates': [{'lat': 58.02, 'lon': 14.47}],
    'entityterms': {'label': ['Gränna'], 'description': ['tätort i Jönköpings kommun']}}]}}
ADDRESS = [{
    'category': 'place', 'type': 'house', 'place_rank': 30, 'lat': '60.0', 'lon': '15.0', 'name': '', 'display_name': '5, Storgatan, Provköping, Sverige',
    'address': {'house_number': '5', 'road': 'Storgatan', 'town': 'Provköping', 'county': 'Provs län', 'postcode': '123 45', 'country_code': 'se'},
    'boundingbox': ['59.9999', '60.0001', '14.9999', '15.0001']}]


class Site(Handler):
    """The repository's files, with stand-ins for whom the page would ask."""

    def do_GET(self):
        path = urllib.parse.urlsplit(self.path).path
        if path in OTHERS:
            with open(ROOT + path, encoding='utf-8') as f:
                text = f.read()
            for theirs, ours in OTHERS[path].items():
                if theirs not in text:
                    raise RuntimeError(f'{path} no longer names {theirs}')
                text = text.replace(theirs, f'http://127.0.0.1:{self.server.server_port}{ours}')
            self.give('text/javascript', text.encode())
        elif path.startswith('/grey/'):
            self.give('image/png', base64.b64decode(GREY))
        elif path in ('/places', '/addresses'):
            self.give('application/json', json.dumps(PLACE if path == '/places' else ADDRESS).encode())
        else:
            super().do_GET()

    def give(self, kind, body):
        self.send_response(200)
        self.send_header('Content-Type', kind)
        self.send_header('Content-Length', str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, *args):
        pass


def build():
    out = os.path.join(tempfile.gettempdir(), 'cyklar-webkit-phone')
    src = os.path.join(ROOT, 'cyklar', 'tests', 'webkit-phone.swift')
    if not os.path.exists(out) or os.path.getmtime(out) < os.path.getmtime(src):
        subprocess.run(['swiftc', '-O', src, '-o', out], check=True)
    return out


def main():
    keep = sys.argv[1] if len(sys.argv) > 1 else None
    program = build()
    server = Server(('127.0.0.1', 0), functools.partial(Site, directory=ROOT))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    with tempfile.TemporaryDirectory() as scrap:
        runs = [(size, subprocess.Popen(
            [program, f'http://127.0.0.1:{server.server_port}/proj.html', os.path.join(HERE, 'webkit.js'),
             os.path.join(keep or scrap, f'proj-{size}.png'), size],
            stdout=subprocess.PIPE, text=True)) for size in SIZES]
        passed = total = 0
        for size, run in runs:
            said = run.communicate()[0]
            result = [line[7:] for line in said.splitlines() if line.startswith('RESULT ')]
            try:
                checks = json.loads(result[0])
                if not isinstance(checks, list):
                    raise ValueError
            except (IndexError, ValueError):
                print(f'FAIL  {size}: the script did not come to its end\n      {said.strip()[-600:]}')
                total += 1
                continue
            total += len(checks)
            for label, got, want in checks:
                if got == want:
                    passed += 1
                else:
                    print(f'FAIL  {size}: {label}: {got!r}\n      expected {want!r}')
    server.shutdown()
    print(f'\n{passed}/{total} checks passed')
    return 0 if total and passed == total else 1


if __name__ == '__main__':
    sys.exit(main())
