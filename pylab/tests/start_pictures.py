"""The Start page's pictures of the examples: pylab/images/start/NAME.webp, 464 by 290.

    python3 start_pictures.py              make them all
    python3 start_pictures.py waves        make those

Each example runs in the page itself, in a tab of its own, and what it draws is photographed: a figure's axes (with its
controls, for an app), or for an example that draws none what it writes in the Command Window. Needs a server for the
repository and a Chrome with a debugging port, as the page tests do (README.md); make them anew when an example or the
look of a figure has changed.
"""
import asyncio
import base64
import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from cdp import HTTP, open_page, until, wait_engine  # noqa: E402

OUT = os.path.normpath(os.path.join(HERE, '..', 'images', 'start'))
W, H = 464, 290

# what to run (else the example's name), and how large the figure is (else 520 by 325)
RUNS = {'collatz': 'collatz(27)'}
SIZES = {'surfaces': (680, 425)}

SMALLER = """async (data) => {
  const img = new Image();
  img.src = 'data:image/png;base64,' + data;
  await img.decode();
  // (halved step by step: a single large step loses thin lines)
  let from = img, w = img.naturalWidth, h = img.naturalHeight;
  while (w > 2 * %d) {
    const c = new OffscreenCanvas(Math.round(w / 2), Math.round(h / 2)), g = c.getContext('2d');
    g.imageSmoothingQuality = 'high';
    g.drawImage(from, 0, 0, c.width, c.height);
    from = c; w = c.width; h = c.height;
  }
  const c = document.createElement('canvas');
  c.width = %d; c.height = %d;
  const g = c.getContext('2d'), k = Math.min(c.width / w, c.height / h);
  g.fillStyle = '#fff';
  g.fillRect(0, 0, c.width, c.height);
  g.imageSmoothingQuality = 'high';
  g.drawImage(from, (c.width - w * k) / 2, (c.height - h * k) / 2, w * k, h * k);
  return c.toDataURL('image/webp', 0.86);
}""" % (W, W, H)


async def photograph(page, name):
    w, h = SIZES.get(name, (520, 325))
    run = RUNS.get(name, name)
    figure = f"figure('Position', [200 200 {w} {h}], 'Color', 'w'); " if name not in ('basics', 'wavelab') else ''
    await page.ev(f"PL.app.runCommand({json.dumps(f'cd /home/user/examples; clc; {figure}{run}')}); 1")
    await until(page, "PL.engine.busy", 5)
    await until(page, "!PL.engine.busy", 60)
    await asyncio.sleep(0.8)
    # the figure's stage; the Command Window's output where there is no figure
    at = await page.ev("""(() => {
      const w = [...PL.app.figures.wins.values()].pop();
      let el = w ? w.stage : null;
      if (!el) {
        const out = PL.app.cmd.out, r = out.getBoundingClientRect(), t = document.createTreeWalker(out, NodeFilter.SHOW_TEXT);
        for (let n = t.nextNode(); n; n = t.nextNode()) if (/^M =/m.test(n.data)) {
          const g = document.createRange(), i = n.data.search(/^M =/m);
          g.setStart(n, i); g.setEnd(n, i + 1);
          const y = g.getBoundingClientRect().top - 12;
          return { x: r.left + 2, y, width: 400, height: 250, scale: 1 };
        }
      }
      const r = el.getBoundingClientRect();
      return { x: r.left, y: r.top, width: r.width, height: r.height, scale: 1 };
    })()""")
    shot = await page.call('Page.captureScreenshot', {'format': 'png', 'clip': at}, session=page.sid)
    small = await page.ev(f"({SMALLER})({json.dumps(shot['result']['data'])})")
    await page.ev("PL.app.runCommand('close all force; clear; clc'); 1")
    await until(page, "!PL.engine.busy", 30)
    data = base64.b64decode(small.split(',', 1)[1])
    os.makedirs(OUT, exist_ok=True)
    with open(os.path.join(OUT, name + '.webp'), 'wb') as fh:
        fh.write(data)
    print(f'{name}: {len(data)} bytes, of {at["width"]:.0f} by {at["height"]:.0f}')


async def main(names):
    page = await open_page(f'http://127.0.0.1:{HTTP}/pylab.html', width=1400, height=1000, own=True, scale=2)
    if await wait_engine(page) != 'ready':
        return 1
    known = [e[0] for e in await page.ev('PL.start.EXAMPLES')]
    wrong = [n for n in names if n not in known]
    if wrong:
        print('no such example on the Start page:', ', '.join(wrong))
        return 1
    # (the desktop gives its room to the Command Window: what basics writes is seen whole)
    await page.ev("PL.app.commandOnly(); 1")
    for name in names or known:
        await photograph(page, name)
    await page.close()
    return 0


if __name__ == '__main__':
    sys.exit(asyncio.run(main(sys.argv[1:])))
