#!/usr/bin/env python3
"""vectorize.html in Safari's engine, on macOS.

The parts of test-ui.py, and with them its checks, in a WKWebView that is on
no screen (webkit-page.swift, built here with swiftc), a few at a time. What
is asked of the page is the same; the hands are others. A page in this engine
cannot be given a real mouse or real keys from outside, so what they do is
made in the page (HANDS): the events a press, a drag, a key or a finger sends,
in their order, and what a browser does by itself at each, a button pressed, a
box ticked, a field typed in, the next one gone to. Two things follow. What
the engine itself does with a real pointer or key is not tested here, and a
press gives the keyboard to a field and not to a button, as Safari's does.

Left out is the part on a phone, which is about fingers and a phone's own
rules. Two are added:

    narrow   the page at a phone's width: nothing wider than it, the menus and
             the dialogs within it
    paper    what comes on paper, printed to a PDF file, with no panel and no
             printer: on one sheet, in the middle, and as large as it was to be

Serve the repository as for test-ui.py (8861, or VZ_HTTP_PORT); no Chrome.
Needs Xcode's command line tools. VZ_AT_ONCE, VZ_WAIT and VZ_SITE are as there;
VZ_SHOTS=<folder> keeps a picture of each part's end.

    python3 -u vectorize/tests/test-webkit.py              # all of it
    python3 -u vectorize/tests/test-webkit.py edit crop    # or some parts
"""
import asyncio
import base64
import importlib.util
import json
import os
import re
import subprocess
import sys
import tempfile

sys.dont_write_bytecode = True   # no __pycache__ in the repository

import driver
from driver import STANDINS, URL, WHOLE

HERE = os.path.dirname(os.path.abspath(__file__))
SHOTS = os.environ.get('VZ_SHOTS')
spec = importlib.util.spec_from_file_location('vztest', os.path.join(HERE, 'test-ui.py'))
ui = importlib.util.module_from_spec(spec)
spec.loader.exec_module(ui)

# What a page's hands do, and what it had to say of itself, before its own scripts.
HANDS = r"""
(() => {
  const errors = window.__errors = [];
  addEventListener('error', (e) => { if (e.message) errors.push(e.message); });
  addEventListener('unhandledrejection', (e) => { errors.push('not caught: ' + String(e.reason)); });
  for (const kind of ['error', 'warn']) { const was = console[kind]; console[kind] = (...a) => { errors.push(a.map(String).join(' ')); was.apply(console, a); }; }
  window.__boxes = 0;
  for (const box of ['alert', 'confirm', 'prompt']) window[box] = () => { window.__boxes++; };

  // Only a real pointer can be held on to: this keeps the ones made here.
  const held = new Map();
  Element.prototype.setPointerCapture = function (id) { held.set(id, this); };
  Element.prototype.releasePointerCapture = function (id) { held.delete(id); };
  Element.prototype.hasPointerCapture = function (id) { return held.get(id) === this; };

  const keysOf = (m) => ({ altKey: !!(m & 1), ctrlKey: !!(m & 2), metaKey: !!(m & 4), shiftKey: !!(m & 8) });
  const line = (e) => { const out = []; for (; e; e = e.parentElement) out.push(e); return out; };
  const FIELD = 'input:not([type=range]):not([type=checkbox]):not([type=radio]):not([type=button]):not([type=color]), textarea, select, [tabindex], [contenteditable]';
  const TEXT = /^(text|url|search|number|email|tel|password)$/;
  const typed = () => { const e = document.activeElement; return e && (e.tagName === 'TEXTAREA' || (e.tagName === 'INPUT' && TEXT.test(e.type))) && !e.disabled && !e.readOnly ? e : null; };
  const off = (e) => !!e.closest('[inert]') || !!e.disabled || (!!document.querySelector('dialog:modal') && !document.querySelector('dialog:modal').contains(e));

  let over = null, down = null;
  /* Where a pointer is: what it leaves and comes to is told so. */
  function reach(x, y, init) {
    const now = document.elementFromPoint(x, y);
    if (now !== over) {
      const was = line(over), is = line(now);
      if (over && over.isConnected) over.dispatchEvent(new PointerEvent('pointerout', init));
      for (const e of was) if (!is.includes(e)) e.dispatchEvent(new PointerEvent('pointerleave', { ...init, bubbles: false }));
      if (now) now.dispatchEvent(new PointerEvent('pointerover', init));
      for (const e of is.reverse()) if (!was.includes(e)) e.dispatchEvent(new PointerEvent('pointerenter', { ...init, bubbles: false }));
      over = now;
    }
    return now;
  }

  window.__hands = {
    mouse(kind, x, y, buttons, button, count, mods) {
      const b = { left: 0, middle: 1, right: 2 }[button], init = { bubbles: true, cancelable: true, composed: true, view: window, clientX: x, clientY: y, screenX: x, screenY: y, buttons, detail: count, ...keysOf(mods), pointerId: 1, pointerType: 'mouse', isPrimary: true };
      const at = held.get(1) || reach(x, y, { ...init, button: -1 }) || document.documentElement;
      if (kind === 'mouseMoved') {
        at.dispatchEvent(new PointerEvent('pointermove', { ...init, button: -1 }));
        at.dispatchEvent(new MouseEvent('mousemove', init));
      } else if (kind === 'mousePressed') {
        down = at;
        const gone = [...document.querySelectorAll('[popover]:popover-open')].filter(p => !p.contains(at) && !(at.closest('[popovertarget]') || { popoverTargetElement: null }).popoverTargetElement);
        const go = at.dispatchEvent(new PointerEvent('pointerdown', { ...init, button: b }));
        if (go && at.dispatchEvent(new MouseEvent('mousedown', { ...init, button: b }))) {
          const f = at.closest(FIELD) || (at.closest('label') && at.closest('label').control && at.closest('label').control.matches(FIELD) ? at.closest('label').control : null);
          if (f && !f.disabled) f.focus({ preventScroll: true }); else if (document.activeElement !== document.body && !document.querySelector('dialog:modal')) document.activeElement.blur();
        }
        for (const p of gone) p.hidePopover();
      } else {
        at.dispatchEvent(new PointerEvent('pointerup', { ...init, button: b }));
        at.dispatchEvent(new MouseEvent('mouseup', { ...init, button: b }));
        const both = line(down).find(e => e.contains(at));
        held.delete(1); down = null;
        if (both && b === 0 && !both.closest(':disabled')) {
          both.dispatchEvent(new MouseEvent('click', init));
          if (count === 2) both.dispatchEvent(new MouseEvent('dblclick', init));
        }
        reach(x, y, { ...init, button: -1 });
      }
    },

    wheel(x, y, by) { document.elementFromPoint(x, y).dispatchEvent(new WheelEvent('wheel', { bubbles: true, cancelable: true, clientX: x, clientY: y, deltaY: by })); },

    fingers(kind, points) {
      const was = window.__hands.on || new Map(), now = new Map(kind === 'touchEnd' ? [] : points.map((p, i) => [10 + i, p]));
      const tell = (type, id, [x, y]) => {
        const init = { bubbles: true, cancelable: true, composed: true, clientX: x, clientY: y, pointerId: id, pointerType: 'touch', isPrimary: id === 10, button: type === 'pointermove' ? -1 : 0, buttons: type === 'pointerup' ? 0 : 1 };
        const to = held.get(id) || (type === 'pointerdown' ? document.elementFromPoint(x, y) : null) || document.elementFromPoint(x, y);
        if (type === 'pointerdown') held.set(id, to);
        to.dispatchEvent(new PointerEvent(type, init));
        return to;
      };
      for (const [id, p] of was) if (!now.has(id)) { const to = tell('pointerup', id, p); held.delete(id); if (was.size === 1 && !window.__hands.went) to.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window, clientX: p[0], clientY: p[1], detail: 1 })); }
      for (const [id, p] of now) if (!was.has(id)) { tell('pointerdown', id, p); window.__hands.went = now.size > 1; } else if (p[0] !== was.get(id)[0] || p[1] !== was.get(id)[1]) { window.__hands.went = true; tell('pointermove', id, p); }
      window.__hands.on = now;
    },

    key(key, code, mods, isDown, isUp) {
      const init = { key, code, bubbles: true, cancelable: true, composed: true, view: window, ...keysOf(mods) }, t = document.activeElement || document.body;
      if (isDown && t.dispatchEvent(new KeyboardEvent('keydown', init)) && !(mods & 7)) {
        const f = typed(), modal = document.querySelector('dialog:modal'), menu = [...document.querySelectorAll('[popover=""]:popover-open, [popover=auto]:popover-open')].pop();
        if (key.length === 1 && f) document.execCommand('insertText', false, key);
        else if (key === 'Escape' && menu) menu.hidePopover();
        else if (key === 'Escape' && modal) { if (modal.dispatchEvent(new Event('cancel', { cancelable: true }))) modal.close(); }
        else if (key === 'Enter' && f && f.form) f.form.requestSubmit();
        else if ((key === 'Enter' || key === ' ') && t.matches('button, a[href], summary') || key === ' ' && t.matches('input[type=checkbox]')) t.click();
        else if (key === 'Tab') {
          const all = [...document.querySelectorAll('input, select, textarea, button, a[href], [tabindex]')].filter(e => e.tabIndex >= 0 && !off(e) && e.checkVisibility({ visibilityProperty: true })), i = all.indexOf(t) + (mods & 8 ? -1 : 1);
          (all[(i + all.length) % all.length] || document.body).focus();
        } else if (t.type === 'range' && /^Arrow/.test(key)) {
          if (/Right|Up/.test(key)) t.stepUp(); else t.stepDown();
          for (const type of ['input', 'change']) t.dispatchEvent(new Event(type, { bubbles: true }));
        }
      }
      if (isUp) (document.activeElement || document.body).dispatchEvent(new KeyboardEvent('keyup', init));
    },
  };
})();
"""


def build():
    """The program, built anew where its source is newer."""
    out, source = os.path.join(tempfile.gettempdir(), 'vectorize-webkit-page'), os.path.join(HERE, 'webkit-page.swift')
    if not os.path.exists(out) or os.path.getmtime(out) < os.path.getmtime(source):
        # Under another name first: a run under way may be using it.
        subprocess.run(['swiftc', '-O', source, '-o', f'{out}.{os.getpid()}'], check=True)
        os.replace(f'{out}.{os.getpid()}', out)
    return out


class Page(driver.Page):
    """A page of driver.Page's kind, in Safari's engine."""

    turns = False    # a sheet is upright there, whatever the page asks for
    hovers = False   # the mouse is only the events of one

    def __init__(self, program, name):
        super().__init__(None, name)
        self.program, self.proc = program, None

    async def open(self, width=1400, height=900, phone=False, dark=False, first='', ratio=1):
        if self.proc:
            await self.close()
        self.folder = tempfile.TemporaryDirectory(prefix='vz-webkit-')
        self.asked, self.n, self.heard_of = {}, 0, {k: asyncio.Queue() for k in ('READY', 'LOADED', 'SIZED', 'SHOT', 'PRINTED')}
        script = os.path.join(self.folder.name, 'first.js')
        with open(script, 'w', encoding='utf-8') as f:
            f.write(STANDINS + HANDS + first)
        self.proc = await asyncio.create_subprocess_exec(self.program, script, f'{width}x{height}', *(['dark'] if dark else []), limit=2 ** 28,
                                                         stdin=asyncio.subprocess.PIPE, stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.DEVNULL)
        self.pump = asyncio.create_task(self.listen())
        await self.told('READY')
        await self.go()
        return self

    async def listen(self):
        why = 'the page is gone'
        async for raw in self.proc.stdout:
            what, _, rest = raw.decode('utf-8', 'replace').rstrip('\n').partition(' ')
            if what == 'VALUE':
                n, _, got = rest.partition(' ')
                f = self.asked.pop(n, None)
                if f and not f.done():
                    f.set_result(got)
            elif what in self.heard_of:
                self.heard_of[what].put_nowait(rest)
            elif what == 'FAIL':
                why = rest
                self.errors.append(rest)
        for f in self.asked.values():
            if not f.done():
                f.set_exception(RuntimeError(why))

    async def tell(self, line):
        self.proc.stdin.write(line.encode() + b'\n')
        await self.proc.stdin.drain()

    async def told(self, what):
        return await asyncio.wait_for(self.heard_of[what].get(), 180)

    async def go(self):
        await self.tell(f'LOAD {URL}')
        await self.told('LOADED')
        await self.need(WHOLE, 'the page')

    reload = go

    async def size(self, width, height, phone=False, ratio=1):
        await self.tell(f'SIZE {width}x{height}')
        await self.told('SIZED')
        await self.until(f'innerWidth === {width}')
        await self.frames()

    async def close(self):
        if not self.proc:
            return
        try:
            if SHOTS:
                os.makedirs(SHOTS, exist_ok=True)
                with open(os.path.join(SHOTS, f'webkit-{self.name}.png'), 'wb') as f:
                    f.write(base64.b64decode(await self.shot()))
            await self.tell('QUIT')
            await asyncio.wait_for(self.proc.wait(), 20)
        except (asyncio.TimeoutError, OSError):
            self.proc.kill()
        self.proc = None
        self.folder.cleanup()

    async def ev(self, expr):
        """What driver.Page's gives; and what the page had to complain of comes with it."""
        self.n += 1
        n, f = str(self.n), asyncio.get_running_loop().create_future()
        self.asked[n] = f
        body = f'const v = await ({expr}\n); return JSON.stringify([v === undefined ? null : v, window.__errors.splice(0), window.__boxes]);'
        await self.tell(f'EVAL {n} {base64.b64encode(body.encode()).decode()}')
        try:
            got = await asyncio.wait_for(f, 60)
        except asyncio.TimeoutError:
            raise RuntimeError('no answer from the page\n  asked: ' + expr[:300]) from None
        if got.startswith('!'):
            raise RuntimeError('in the page: ' + got[1:700] + '\n  asked: ' + expr[:300])
        v, errors, self.boxes = json.loads(got)
        self.errors += errors
        return v

    async def shot(self):
        path = os.path.join(self.folder.name, 'shot.png')
        await self.tell(f'SHOT {path}')
        await self.told('SHOT')
        with open(path, 'rb') as f:
            return base64.b64encode(f.read()).decode()

    async def printed(self):
        path = os.path.join(self.folder.name, 'print.pdf')
        await self.tell(f'PRINT {path}')
        if await self.told('PRINTED') != 'true':
            raise RuntimeError('nothing was printed')
        with open(path, 'rb') as f:
            return f.read()

    async def paper(self):
        """What is printed: how many sheets, and the box of what is drawn on the first, in mm: from its left, from its top, and how wide and high."""
        pdf = await self.printed()
        wide, high = (float(v) / 72 * 25.4 for v in re.search(rb'/MediaBox\s*\[0 0 ([\d.]+) ([\d.]+)\]', pdf).groups())
        subprocess.run(['qlmanage', '-t', '-s', '1600', '-o', self.folder.name, os.path.join(self.folder.name, 'print.pdf')], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=60)
        with open(os.path.join(self.folder.name, 'print.pdf.png'), 'rb') as f:
            png = base64.b64encode(f.read()).decode()
        box = await self.ev("""(async (b) => {
          const bmp = await createImageBitmap(await (await fetch('data:image/png;base64,' + b)).blob()), { width: w, height: h } = bmp, g = new OffscreenCanvas(w, h).getContext('2d');
          g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); g.drawImage(bmp, 0, 0);
          const px = g.getImageData(0, 0, w, h).data; let x0 = w, y0 = h, x1 = 0, y1 = 0;
          for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const o = 4 * (y * w + x); if (Math.min(px[o], px[o + 1], px[o + 2]) < 240) { x0 = Math.min(x0, x); x1 = Math.max(x1, x + 1); y0 = Math.min(y0, y); y1 = Math.max(y1, y + 1); } }
          return x1 ? [x0 / w, y0 / h, (x1 - x0) / w, (y1 - y0) / h] : null; })""" + f"('{png}')")
        return len(re.findall(rb'/Type\s*/Page\b', pdf)), box and [round(v * k, 1) for v, k in zip(box, (wide, high, wide, high))]

    async def mouse(self, kind, x, y, buttons=0, button='left', count=1, mods=0):
        await self.ev(f'__hands.mouse({json.dumps(kind)}, {x}, {y}, {buttons}, {json.dumps(button)}, {count}, {mods})')

    async def wheel(self, x, y, by):
        await self.ev(f'__hands.wheel({x}, {y}, {by})')

    async def touch(self, kind, *points):
        await self.ev(f'__hands.fingers({json.dumps(kind)}, {json.dumps(points)})')

    async def key(self, key, mods=0, down=True, up=True):
        code = (driver.KEYS.get(key) or (0, ('Digit' if key.isdigit() else 'Key') + key.upper()))[1]
        await self.ev(f'__hands.key({json.dumps(key)}, {json.dumps(code)}, {mods}, {json.dumps(down)}, {json.dumps(up)})')

    async def type(self, text):
        await self.ev(f"document.execCommand('insertText', false, {json.dumps(text)})")


# ── A phone's width ─────────────────────────────────────────────────────────

async def narrow(p):
    await p.open(390, 844)
    wide = 'Math.max(document.documentElement.scrollWidth - innerWidth, (c => c.scrollWidth - c.clientWidth)(document.querySelector(".vz-content")))'
    p.check('a first visit: nothing is wider than the window', await p.ev(wide) <= 0)
    await p.sample('cartoon')
    await p.way('colour')
    p.check('nor is anything with a picture open', await p.ev(wide) <= 0)
    r = await p.ev("['pane-src', 'pane-vec', 'tools'].map(n => { const r = __t.id(n).getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom].map(Math.round); })")
    p.check('the panes are one over the other', [r[0][3] <= r[1][1] + 1, all(q[0] >= 0 and q[2] <= 390 for q in r)], [True, True])
    fits = "(n => { const r = __t.id(n).getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight && r.height > 100; })"
    await p.menu('#vz-save-as', '#vz-save-menu')
    p.check('the menu is in the window', await p.ev(f"{fits}('save-menu')"))
    await p.press('#vz-poster')
    await p.need("__t.id('pp').open", 'the poster’s dialog')
    p.check('so is the poster’s dialog', await p.ev(f"{fits}('pp')"))
    await p.key('Escape')
    await p.press('#vz-crop-open')
    await p.need("__t.id('cr').open", 'the crop dialog')
    await p.frames()
    c = await p.ev(ui.CORNERS)
    p.check('and the one to crop, with its corners', [await p.ev(f"{fits}('cr')"), all(12 < x < 378 for x, y in c)], [True, True])
    size = await p.ev("__t.text('cr-size')")
    await p.touch('touchStart', c[0])
    await p.touch('touchMove', (c[0][0] + 60, c[0][1] + 40))
    await p.frames()
    seen = await ui.shown(p, 'cr-lens')
    await p.touch('touchEnd')
    await p.frames()
    p.check('where a corner goes by a finger, magnified beside it', [seen, await p.ev("__t.text('cr-size')") != size], [['cr-lens'], True])


# ── On paper ────────────────────────────────────────────────────────────────

async def paper(p):
    await p.open()
    await p.sample('cartoon')
    await p.way('colour')

    def right(got, *box):
        """One sheet, with what is drawn on it in this box of it, within 0.6 mm."""
        return got[0] == 1 and bool(got[1]) and all(abs(a - b) < 0.6 for a, b in zip(got[1], box)) or got
    p.check('a drawing is as wide as an A4 sheet has room for', right(await p.paper(), 10, 10, 190, 190 * 380 / 560))
    for unit, width, mm in (('mm', '90', 90), ('in', '4', 101.6)):
        await p.set('unit', unit, 'change')
        await p.set('width', width, 'input', 'change')
        p.check(f'of {width} {unit}, it is that wide, in the middle', right(await p.paper(), 105 - mm / 2, 10, mm, mm * 380 / 560))
    await p.set('width', '40', 'input', 'change')
    p.check('one larger than the sheet is made to fit', right(await p.paper(), 10, 10, 190, 190 * 380 / 560))
    await p.set('width', '', 'input', 'change')
    await p.set('unit', 'px', 'change')
    await p.drop(('tall.png', 200, 600, "g.fillStyle = '#2b62c8'; g.fillRect(0, 0, w, h);"))
    p.check('a tall one is on one sheet too, A4 or Letter', right(await p.paper(), 105 - 259 / 6, 10, 259 / 3, 259))
    await p.set('unit', 'mm', 'change')
    await p.set('width', '150', 'input', 'change')
    p.check('whatever size it is given', right(await p.paper(), 105 - 259 / 6, 10, 259 / 3, 259))


PARTS = [f for f in ui.PARTS if f.__name__ != 'phone'] + [narrow, paper]


async def main():
    parts, program = ui.asked_for(PARTS), build()
    sys.exit(0 if await ui.run(parts, lambda name: Page(program, name)) else 1)


if __name__ == '__main__':
    asyncio.run(main())
