#!/usr/bin/env python3
"""Make the picture that a link to Tangent is shown with
(tangent/images/tangent-share.png, named in the head of tangent.html): a
photograph of share-picture.html, 1200 x 630, taken by a Chrome with no window.

    python3 tangent/scripts/gen-share-picture.py [out.png]

It serves the repository on a free port meanwhile, as the page takes the
site's fonts, the game's icon and the game's own sizes, and needs Google Chrome and Pillow
(which makes the file a fifth of the size: a palette of 256 colours).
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
OUT = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT / 'tangent/images/tangent-share.png'
CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
SIZE = (1200, 630)
# the four ships: a picture taken before the arena was drawn has none of them
SHIPS = ('#ff6b57', '#5f9fff', '#f4c62f', '#4fcf7a')


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


def drawn(picture):
    """Whether every ship is there, by its colour."""
    colours = dict((c, n) for n, c in picture.getcolors(picture.width * picture.height))
    return all(colours.get(tuple(int(s[k:k + 2], 16) for k in (1, 3, 5)), 0) > 500 for s in SHIPS)


def photograph(port):
    """What Chrome makes of the page, or None."""
    with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as tmp:
        shot = pathlib.Path(tmp) / 'shot.png'
        subprocess.run([CHROME, '--headless=new', '--mute-audio', '--no-first-run', f'--user-data-dir={tmp}/profile', '--hide-scrollbars',
                        '--force-device-scale-factor=1', f'--window-size={SIZE[0]},{SIZE[1]}', '--virtual-time-budget=5000', f'--screenshot={shot}',
                        f'http://127.0.0.1:{port}/tangent/scripts/share-picture.html'],
                       timeout=60, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        # not by its exit status: on a busy computer Chrome gives up its own tidying away, with the picture long made
        return Image.open(io.BytesIO(shot.read_bytes())).convert('RGB') if shot.exists() else None


def main():
    server = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Quiet, directory=str(ROOT)))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    # (now and then, on a busy computer, the arena comes out empty)
    for _ in range(4):
        picture = photograph(server.server_port)
        if picture and picture.size == SIZE and drawn(picture):
            break
    else:
        sys.exit('Chrome made no picture with the ships in it')
    server.shutdown()
    OUT.parent.mkdir(exist_ok=True)
    picture.quantize(256, dither=Image.Dither.NONE).save(OUT, optimize=True)
    print(f'{OUT}: {OUT.stat().st_size / 1024:.0f} KB')


if __name__ == '__main__':
    main()
