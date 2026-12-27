#!/usr/bin/env python3
"""Make the picture that a link to Bokstäver is shown with
(bokstaver/images/bokstaver-share.png, named in the head of bokstaver.html): a
photograph of share-picture.html, 1200 x 630, taken by a Chrome with no window.

    python3 bokstaver/scripts/gen-share-picture.py [out.png]

It serves the repository on a free port meanwhile, as the page takes the
site's fonts and the exercises' own drawing, and needs Google Chrome and Pillow
(which makes the file a fraction of the size: a palette of 256 colours).
"""
import functools
import http.server
import io
import pathlib
import subprocess
import sys
import tempfile
import threading

from PIL import Image

ROOT = pathlib.Path(__file__).resolve().parents[2]
OUT = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT / 'bokstaver/images/bokstaver-share.png'
CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
SIZE = (1200, 630)


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


class Server(http.server.ThreadingHTTPServer):
    request_queue_size = 128   # the page asks for a dozen files at once; of more than five waiting, the rest are turned away


def main():
    server = Server(('127.0.0.1', 0), functools.partial(Quiet, directory=str(ROOT)))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as tmp:
        shot = pathlib.Path(tmp) / 'shot.png'
        run = subprocess.run([CHROME, '--headless=new', '--enable-logging=stderr', '--mute-audio', '--no-first-run', f'--user-data-dir={tmp}/profile', '--hide-scrollbars',
                              '--force-device-scale-factor=1', f'--window-size={SIZE[0]},{SIZE[1]}', '--virtual-time-budget=5000', f'--screenshot={shot}',
                              f'http://127.0.0.1:{server.server_port}/bokstaver/scripts/share-picture.html'],
                             timeout=120, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE, text=True, errors='replace')
        # not by its exit status: on a busy computer Chrome gives up its own tidying away, with the picture long made
        if not shot.exists():
            sys.exit('Chrome made no picture')
        wrong = [line for line in run.stderr.splitlines() if 'CONSOLE' in line and ('Uncaught' in line or 'Failed to load' in line)]
        if wrong:
            sys.exit('something went wrong in the page, and the picture is not whole:\n' + '\n'.join(wrong))
        picture = Image.open(io.BytesIO(shot.read_bytes())).convert('RGB')
    server.shutdown()
    if picture.size != SIZE:
        sys.exit(f'the picture is {picture.size}, not {SIZE}')
    OUT.parent.mkdir(exist_ok=True)
    picture.quantize(256, dither=Image.Dither.NONE).save(OUT, optimize=True)
    print(f'{OUT}: {OUT.stat().st_size / 1024:.0f} KB')


if __name__ == '__main__':
    main()
