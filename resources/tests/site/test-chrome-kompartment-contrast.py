"""Kompartment: every text can be read, on light ground and on dark.

What is written in the colour of its own ground, or nearly, is there for the one who made it and for nobody else. At every
place there is, which kompartment_places.py goes to, each text is held against what lies behind it, as a browser would mix
the two: its colour, how much shows through it and through what it stands in, and the grounds one on the other.

  - 4.5 to 1 at the least, which is what WCAG 2.2 asks for (1.4.3), and 3 to 1 for large letters and for what is only a
    sign, as the arrow on a button is;
  - with what is typed in a box, and what an empty one says of itself;
  - both themes, at a desk and on a phone;
  - not looked at: what cannot be used now, which may be faint, letters in the diagram and in a chart, and a notice while
    it comes or goes.

Serve the repository and start headless Chrome (the recipe is in README.md), by default on ports 8765 and 9222;
SITE_HTTP_PORT and SITE_CDP_PORT choose others. Exit status is 0 when every check passes.
"""
from kompartment_driver import IDLE, RAN, main
from kompartment_places import Places

#: The texts of the window in front, or of the page: how many there were, and which are too faint, by how much.
FAINT = r"""(async () => {
  // What comes or goes is waited for; what goes on for ever is not.
  await Promise.all(document.getAnimations().filter((a) => a.effect?.getComputedTiming().endTime < 5000).map((a) => a.finished.catch(() => {})));
  const canvas = (window.__ink ??= document.createElement('canvas').getContext('2d', { willReadFrequently: true })), known = (window.__inks ??= new Map());
  const colour = (c) => {
    if (!known.has(c)) {
      canvas.clearRect(0, 0, 1, 1); canvas.fillStyle = c; canvas.fillRect(0, 0, 1, 1);
      const [r, g, b, a] = canvas.getImageData(0, 0, 1, 1).data; known.set(c, [r, g, b, a / 255]);
    }
    return known.get(c); };
  const over = (top, under) => [0, 1, 2].map((i) => top[i] * top[3] + under[i] * (1 - top[3])).concat(1);
  const light = (c) => { const [r, g, b] = c.slice(0, 3).map((v) => (v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const against = (a, b) => { const [x, y] = [light(a), light(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
  const front = [...document.querySelectorAll('dialog[open]')].at(-1) ?? null, page = colour(getComputedStyle(document.body).backgroundColor);
  /** What lies behind an element, and how much of it shows. */
  const ground = (n) => {
    const grounds = [];
    let shows = 1;
    for (let p = n; p; p = p.parentElement) {
      const s = getComputedStyle(p), c = colour(s.backgroundColor);
      shows *= Number(s.opacity);
      if (c[3] > 0) grounds.push(c);
      if (c[3] >= 1 || p === front) break;
    }
    return { shows, behind: grounds.reverse().reduce((under, c) => over(c, under), page[3] ? page : [255, 255, 255, 1]) }; };
  const cannot = (n) => n.closest(':disabled, [aria-disabled="true"]') || n.closest('label')?.control?.disabled;
  const called = (n) => n.tagName.toLowerCase() + (typeof n.className === 'string' && n.className ? '.' + n.className.trim().split(/\s+/).slice(0, 3).join('.') : '');
  const out = new Map();
  let seen = 0;
  const held = (n, text, ink, behind) => {
    const s = getComputedStyle(n), size = parseFloat(s.fontSize), large = size >= 24 || (size >= 18.66 && Number(s.fontWeight) >= 700);
    const is = against(over(ink, behind), behind), key = `${called(n.parentElement)} > ${called(n)}`;
    seen += 1;
    if (is < (large || !/[\p{L}\p{N}]/u.test(text) ? 3 : 4.5) && !(out.get(key)?.is <= is)) out.set(key, { is, says: `${key} ‘${text.trim().slice(0, 30)}’ ${is.toFixed(2)} to 1` }); };
  const walk = document.createTreeWalker(front ?? document.body, NodeFilter.SHOW_TEXT);
  for (let t = walk.nextNode(); t; t = walk.nextNode()) {
    const n = t.parentElement;
    if (!/\S/.test(t.data) || n.closest('svg, script, style, option, textarea') || !n.checkVisibility({ visibilityProperty: true, opacityProperty: true }) || cannot(n)) continue;
    const { shows, behind } = ground(n), [r, g, b, a] = colour(getComputedStyle(n).color);
    held(n, t.data, [r, g, b, a * shows], behind);
  }
  for (const n of (front ?? document.body).querySelectorAll('input:not([type=checkbox], [type=radio], [type=range], [type=color], [type=file]), textarea, select')) {
    if (cannot(n) || !n.checkVisibility({ visibilityProperty: true })) continue;
    const text = n.value || n.placeholder || '', s = getComputedStyle(n, n.value ? null : '::placeholder'), fill = s.webkitTextFillColor;
    // The text of a box whose letters are drawn in colours by a copy behind it is that copy's.
    const [r, g, b, a] = colour(fill && fill !== 'currentcolor' ? fill : s.color);
    if (!text.trim() || a === 0) continue;
    const { shows, behind } = ground(n);
    held(n, text, [r, g, b, a * shows * (n.value ? 1 : Number(s.opacity))], behind);
  }
  return { seen, faint: [...out.values()].sort((p, q) => p.is - q.is).map((o) => o.says) }; })()"""


def contrast(theme, size):
    class Contrast(Places):
        """What was read in one theme: each place is one check."""
        SIZE = size

        async def open(self, model, run=True):
            self.page = page = await self.browser.open('?model=%s&theme=%s' % (model, theme), size=self.SIZE)
            self.seen = 0
            if run:
                await page.click("document.querySelector('#run')")
                await page.need(RAN, 'the model did not run')
            else:
                await page.need(IDLE, 'the page is not ready')
            return page

        async def look(self, where):
            got = await self.page.ev(FAINT)
            self.seen += got['seen']
            self.page.check(not got['faint'], '%s, %d wide: %s: %d too faint: %s' % (theme, size[0], where, len(got['faint']), '; '.join(got['faint'][:4])))
    return Contrast


main(*contrast('light', (1360, 860)).steps(named='light_%s'), *contrast('dark', (1360, 860)).steps(named='dark_%s'),
     *contrast('light', (390, 780)).steps('tabs', 'windows', 'filled', named='light_phone_%s'), *contrast('dark', (390, 780)).steps('tabs', 'windows', 'filled', named='dark_phone_%s'))
