"""Kompartment under a visitor who presses, types and drags as the dice fall.

The other tests do what somebody has thought of. This one presses, types, chooses and drags at random in the page, or in
whatever window or menu is open, one step in four before the page is done with the last: the orders that nobody thinks of.
After every step

  - no mistake has been raised, by the page or by a worker of its, and none written to the console;
  - no word of the program's own is among those that are seen, nor in the name of a control: undefined, null, NaN, [object;
  - the page is no wider than its window, and the title of every window open can be taken hold of;
  - and the keyboard is somewhere after a key, for somebody who is there by keys.

And at the end the page comes to rest, everything undone is the model that was opened, everything redone the one it was
left as, and the draft that is offered when the page is loaded again is that one too.

    python3 resources/tests/site/test-chrome-kompartment-visitor.py              six visitors, a hundred steps each
    python3 resources/tests/site/test-chrome-kompartment-visitor.py 41 42 43     these ones: the numbers are the seeds
    SITE_STEPS=500 python3 resources/tests/site/test-chrome-kompartment-visitor.py 7

A visitor does the same with the same seed, as far as the page answers in the same time. One with an odd number stays in
the model it begins with; one with an even number may open others, and then what is undone is not compared. What goes
wrong is said with the steps before it.

Nothing is fetched from elsewhere, copied to the clipboard, printed or saved to a file: what the page has for that is
replaced by what does nothing.

Serve the repository and start headless Chrome (the recipe is in README.md), by default on ports 8765 and 9222;
SITE_HTTP_PORT and SITE_CDP_PORT choose others. Exit status is 0 when every check passes.
"""
import json
import os
import random
import sys
from kompartment_driver import CTRL, IDLE, META, SHIFT, main

STEPS = int(os.environ.get('SITE_STEPS', '100'))
SEEDS = [int(a) for a in sys.argv[1:] if a.isdigit()] or [1, 2, 3, 4, 5, 6]
sys.argv = sys.argv[:1]

MODELS = ['biosphere.json', 'landscape.json', 'farfield.json', 'waste-packages.json', 'scenarios.json', 'recorders.json',
          'lookup-driver.json', 'decay-chain.json', 'thermostat.json', 'post-processing.json', '']
SIZES = [(1440, 900), (1100, 760), (1700, 1000), (820, 1100), (430, 860)]
TEXTS = ['', '0', '-1', '1e309', 'abc', '0,5', '1e-300', 'k * 2', 'time() * 3', ')(', 'Soil + 1', 'a b', '1/0', 'ln(-1)', 'max(1, 2',
         '1 2 3; 4', '<b>x</b>', '__proto__', 'constructor', 'toString', '\U0001f600', '\u00c5', '1' * 60, 'if(time() > 5, 1, 0)', '100', '5',
         '0.1', 'C*_out', '*', '[I-129]', 'Kd[I-129]', '\\', '10', '2', '1e6', '0.5', 'year', 'Bq', 'm^3/year', 'Lake', 'x', '1000', '12', '3']
KEYS = [('Escape', 0), ('Enter', 0), ('Delete', 0), ('Backspace', 0), ('ArrowDown', 0), ('ArrowUp', 0), ('ArrowLeft', 0), ('ArrowRight', 0),
        ('Tab', 0), ('Tab', 0), ('Tab', SHIFT), ('Home', 0), ('End', 0), ('PageDown', 0), (' ', 0), ('/', 0),
        ('z', META), ('z', META), ('z', META | SHIFT), ('a', META), ('g', META), ('k', META), ('s', META), ('Enter', META)]
#: Keys that a browser with a clipboard of the computer's has for itself: pressed in Chrome alone, which has none without a window.
COPIED = [('c', META), ('x', META), ('v', META)]

HOOKS = r"""(() => {
  window.__faults = [];
  const note = (kind, m, st) => window.__faults.push(`${kind}: ${String(m).slice(0, 300)} ${String(st || '').slice(0, 500)}`);
  addEventListener('error', (e) => { if (e.message) note('raised', e.message, e.error?.stack); });
  addEventListener('unhandledrejection', (e) => note('rejected', e.reason?.message ?? e.reason, e.reason?.stack));
  const said = console.error;
  console.error = (...a) => { note('console', a.map(String).join(' '), a.find((x) => x?.stack)?.stack); said(...a); };
  window.Worker = class extends Worker { constructor(...a) { super(...a); this.addEventListener('error', (e) => note('a worker', e.message, `${e.filename}:${e.lineno}`)); } };

  let held = '';
  const clip = { writeText: async (t) => { held = String(t); }, readText: async () => held, write: async () => {}, read: async () => [] };
  Object.defineProperty(navigator, 'clipboard', { configurable: true, get: () => clip });
  document.execCommand = () => false;
  window.open = () => null;
  window.print = () => {};
  const go = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function () { if (!this.hasAttribute('download')) go.call(this); };
  const ask = window.fetch;
  window.fetch = (what, ...more) => (new URL(what?.url ?? what, location).origin === location.origin ? ask(what, ...more) : Promise.reject(new TypeError('elsewhere')));

  const seen = (e) => e.checkVisibility?.({ visibilityProperty: true });
  const words = (e) => (e.getAttribute('aria-label') || e.labels?.[0]?.textContent || e.textContent || e.value || '').trim().replace(/\s+/g, ' ').slice(0, 44);
  const called = (e) => `${e.tagName.toLowerCase()}${e.id ? `#${e.id}` : ''}.${String(e.className?.baseVal ?? e.className).slice(0, 36)} "${words(e)}"`;
  const OWN = /\bundefined\b|\bNaN\b|\[object |\bnull\b/;
  /** What of the program's own is among the words on the page. */
  const own = () => {
    const out = [];
    const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
      if (!OWN.test(n.data)) continue;
      const e = n.parentElement;
      if (e && !e.closest('script, style, textarea, pre, code, #panel-help, #panel-code, #panel-model, .info-panel, option:not(:checked)') && seen(e)) out.push(`"${n.data.trim().slice(0, 90)}" is seen in ${e.tagName.toLowerCase()}.${e.className}`);
    }
    for (const e of document.querySelectorAll('[aria-label]')) if (OWN.test(e.getAttribute('aria-label')) && seen(e)) out.push(`a control is called ${e.getAttribute('aria-label').slice(0, 90)}`);
    return out;
  };
  const uppermost = () => [...document.querySelectorAll('dialog[open]:not(.is-floating)')].at(-1) ?? [...document.querySelectorAll('dialog[open]')].at(-1);
  window.__on = () => { const a = document.activeElement; return a && a !== document.body && seen(a) ? { what: called(a), byKeys: a.matches(':focus-visible') } : null; };
  window.__look = () => {
    const out = [...window.__faults.splice(0), ...own()];
    const root = document.documentElement;
    if (root.scrollWidth > root.clientWidth + 1) out.push(`the page is ${root.scrollWidth} px wide in a window of ${root.clientWidth}`);
    for (const w of document.querySelectorAll('dialog[open]')) {
      const h = w.querySelector('.modal-head')?.getBoundingClientRect();
      if (h && (h.top < -2 || h.top > innerHeight - 30 || h.right < 40 || h.left > innerWidth - 40)) out.push(`the title of the window ${w.querySelector('.modal-title')?.textContent} is out of reach at ${Math.round(h.left)}, ${Math.round(h.top)}`);
    }
    return { out, model: document.title };
  };
  window.__rest = async () => { for (let k = 0; k < 2; k++) await new Promise((r) => { requestAnimationFrame(r); setTimeout(r, 60); }); return true; };

  const CAN = `button, select, input, textarea, summary, label, td, th, [role=button], [role=tab], [role=option], [role=treeitem], [role^=menuitem], [tabindex="0"],
    canvas, svg.graph, .gnode, .gedge, .gedge-label, .trow, .legend *, .modal-head, .grip, .splitter`;
  /** Something there is to press where a press reaches it, one kind of thing as likely as another however many there are of it. */
  window.__pick = (stay, dice) => {
    const scope = (dice[0] < 0.9 && [...document.querySelectorAll('.menu-panel')].at(-1)) || uppermost() || document;
    const kinds = new Map();
    for (const e of scope.querySelectorAll(CAN)) {
      if (e.type === 'file' || e.closest('a[href^="http"], a[download], #theme, .theme-toggle')) continue;
      if (stay && (e.closest('#example, #new, #open, #import, #file-menu, #draft-offer, #aside-offer, .start-row, .cmd-row')
        || (/^(open|new model|restore|import)/i.test(words(e)) && !e.closest('.info-pop')))) continue;
      const b = e.getBoundingClientRect();
      const [x, y] = [b.x + b.width / 2, b.y + b.height / 2];
      if (b.width < 2 || b.height < 2 || x < 0 || y < 0 || x > innerWidth || y > innerHeight) continue;
      const hit = document.elementFromPoint(x, y);
      if (!hit || !(e.contains(hit) || hit.contains(e))) continue;
      // What shuts a window is pressed less often than there is a chance to.
      if (/^(close|cancel)/i.test(words(e)) && dice[1] < 0.8) continue;
      const kind = `${e.tagName} ${e.type || e.getAttribute('role') || ''} ${String(e.className?.baseVal ?? e.className).split(' ').filter((c) => !c.startsWith('is-'))}`;
      if (!kinds.has(kind)) kinds.set(kind, []);
      kinds.get(kind).push(e);
    }
    const alike = [...kinds.values()][Math.floor(dice[2] * kinds.size)];
    if (!alike) return null;
    const e = window.__picked = alike[Math.floor(dice[3] * alike.length)];
    const b = e.getBoundingClientRect();
    return { tag: e.tagName.toLowerCase(), type: e.type || '', command: e.matches('.cmd-box'), what: called(e), x: b.x + b.width / 2, y: b.y + b.height / 2 };
  };
  window.__choose = (at) => {
    const e = window.__picked;
    const o = e.options[Math.floor(at * e.options.length)];
    if (!o || o.disabled) return 'nothing';
    e.value = o.value;
    for (const type of ['input', 'change']) e.dispatchEvent(new Event(type, { bubbles: true }));
    return o.textContent;
  };
})();"""
#: One button pressed for as long as it can be: how many times.
WALK = "(async () => { const b = document.querySelector('%s'); let n = 0; while (!b.disabled && n < 2000) { b.click(); n++; if (n %% 10 === 0) await new Promise((r) => setTimeout(r)); } return n; })()"
OFFER = "[...document.querySelectorAll('#draft-offer button')].find((b) => b.textContent.trim() === 'Restore')"
SHUT = "[...document.querySelectorAll('dialog[open] .modal-close')].forEach((b) => b.click())"


def differ(a, b, path=''):
    """Where two models are not the same."""
    # An index by its name alone, as a file may have it, is one that is enabled: it is written out where it is used.
    if isinstance(a, str) and isinstance(b, dict):
        a = {'name': a}
    if isinstance(b, str) and isinstance(a, dict):
        b = {'name': b}
    if isinstance(a, dict) and isinstance(b, dict):
        # When it was made and saved are facts of the file, which no undo takes back; and what is not said is enabled.
        keys = [k for k in dict.fromkeys([*a, *b]) if path or k not in ('created', 'saved')]
        given = {'enabled': True}
        return [x for k in keys for x in ([] if k in a and k in b else ['%s.%s: %s, not %s' % (path, k, *(json.dumps(m[k])[:60] if k in m else 'nothing' for m in (a, b)))]
                                          if a.get(k, given.get(k)) != b.get(k, given.get(k)) else []) + (differ(a[k], b[k], path + '.' + k) if k in a and k in b else [])]
    if isinstance(a, list) and isinstance(b, list) and len(a) == len(b):
        return [x for k, (p, q) in enumerate(zip(a, b)) for x in differ(p, q, '%s[%d]' % (path, k))]
    return [] if a == b else ['%s: %s, not %s' % (path, json.dumps(a)[:60], json.dumps(b)[:60])]


async def model_of(page):
    """The model as the JSON tab has it, in the lists that a file keeps its blocks in, whatever has been chosen there."""
    await page.tab('model')
    await page.ev("(() => { const b = document.querySelector('#json-filed'); if (b.checked) b.click(); return true; })()")
    return await page.model()


async def press(page, at, button='left', clicks=1):
    await page.mouse('mouseMoved', at['x'], at['y'])
    for n in range(1, clicks + 1):
        await page.mouse('mousePressed', at['x'], at['y'], button, n)
        await page.mouse('mouseReleased', at['x'], at['y'], button, n)


async def one_step(page, dice, stay, keys, size):
    """One thing done: what it was, and the keyboard's place before it where it was a key."""
    way = dice.random()
    at = await page.ev('window.__pick(%s, %s)' % (json.dumps(stay), json.dumps([dice.random() for _ in range(4)])))
    if not at or way < 0.16:
        name, mods = dice.choice([k for k in keys if not stay or k[0] != 'k'])
        was = await page.ev('window.__on()')
        # In the box every command is in it may be on the name of another model.
        if stay and name == 'Enter' and was and 'cmd-box' in was['what']:
            name, mods = 'Tab', 0
        await page.key(name, mods and (mods & ~META) | (page.mod if mods & META else 0))
        return 'the key %s%s%s on %s' % ('\u21e7' if mods & SHIFT else '', '\u2318' if mods & META else '', name, was and was['what']), was
    if at['tag'] == 'select':
        return '%s chosen in %s' % (await page.ev('window.__choose(%f)' % dice.random()), at['what']), None
    if at['tag'] == 'textarea' or (at['tag'] == 'input' and at['type'] in ('text', 'search', 'number')):
        text, end = dice.choice(TEXTS), dice.choice(['Enter', 'Enter', 'Tab', 'Tab', '', '', '\u2318Enter', '\u2318s'])
        if stay and at['command'] and end.endswith('Enter'):
            end = 'Tab'
        await press(page, at)
        await page.key('a', page.mod)
        await (page.type(text) if text else page.key('Backspace'))
        if end:
            await page.key(end.lstrip('\u2318'), page.mod if end[0] == '\u2318' else 0)
        return '%r typed in %s, %s' % (text[:24], at['what'], end or 'and left there'), None
    if way < 0.72 or at['type'] in ('checkbox', 'radio'):
        await press(page, at)
        return 'a press on ' + at['what'], None
    if way < 0.80:
        await press(page, at, 'right')
        return 'a right press on ' + at['what'], None
    if way < 0.88:
        await press(page, at, clicks=2)
        return 'two presses on ' + at['what'], None
    x, y = dice.uniform(4, size[0] - 4), dice.uniform(4, size[1] - 4)
    await page.mouse('mouseMoved', at['x'], at['y'])
    await page.mouse('mousePressed', at['x'], at['y'], 'left', 1)
    for part in (0.1, 0.5, 1):
        await page.mouse('mouseMoved', at['x'] + (x - at['x']) * part, at['y'] + (y - at['y']) * part, 'left')
    await page.mouse('mouseReleased', x, y, 'left', 1)
    return 'a drag from %s to %d, %d' % (at['what'], x, y), None


async def out_of_windows(page):
    for _ in range(4):
        await page.key('Escape')
    await page.ev(SHUT)


def visitor(seed):
    async def visit(browser):
        dice = random.Random(seed)
        stay = seed % 2 == 1
        model, size = dice.choice(MODELS), dice.choice(SIZES)
        page = await browser.open('?theme=%s%s' % (dice.choice(['light', 'dark']), model and '&model=' + model), size=size, files=True, prelude=HOOKS)
        page.mod = META if await page.ev("/mac/i.test(navigator.userAgentData?.platform || navigator.platform)") else CTRL
        keys = KEYS + (COPIED if await page.ev("/Chrome/.test(navigator.userAgent)") else [])
        first = await model_of(page) if stay else None
        await page.tab('build')
        log, told = [], set()

        def check(found, step):
            """A step is one check, and what it shows is said once."""
            new = [f for f in found if f not in told]
            told.update(new)
            page.check(not new, 'visitor %d (%s, %d \u00d7 %d) at step %d: %s\n       after %s' % (
                seed, model or 'a new model', *size, step, '; '.join(new)[:900], ' | '.join(log[-4:])))

        for step in range(1, STEPS + 1):
            done, was = await one_step(page, dice, stay, keys, size)
            log.append(done)
            if dice.random() < 0.75:
                await page.ev('window.__rest()')
            look = await page.ev('window.__look()')
            found = look['out']
            # Tab goes out of a modal window to the browser's own bars, and Enter in the box of commands may open another model.
            if was and was['byKeys'] and not done.startswith(('the key Tab', 'the key \u21e7Tab')) and 'cmd-box' not in was['what']:
                if not await page.wait('window.__on()?.what', 2):
                    found.append('nothing has the keyboard after ' + done)
            check(found, step)
            # A window that is not shut would keep the visitor in it.
            if step % 45 == 0:
                await out_of_windows(page)
                await page.ev("document.querySelector('.tab[data-tab=\"%s\"]').click()" % dice.choice(
                    ['build', 'matrix', 'indexlists', 'inputs', 'chart', 'table', 'app', 'model', 'code', 'help']))
                await page.ev("document.querySelector('#run:not(:disabled)')?.click()")
        # At rest, and back to where it began.
        await out_of_windows(page)
        await page.need(IDLE, 'visitor %d: the page does not come to rest' % seed)
        await page.ev("[...document.querySelectorAll('button')].find((b) => /^(Leave|Close) the app|^Back to the model/.test(b.textContent.trim()))?.click()")
        await page.ev("(() => { const b = document.querySelector('#autorun'); if (b?.checked) b.click(); return true; })()")
        await page.tab('model')
        await page.ev("[...document.querySelectorAll('#panel-model button')].find((b) => b.textContent.trim() === 'Drop the edit' && b.checkVisibility())?.click()")
        await page.ev(WALK % '#redo')
        last = await model_of(page)
        back = await page.ev(WALK % '#undo')
        if stay:
            check(['everything undone, it is not as it was opened: ' + x for x in differ(first, await model_of(page))[:4]], STEPS)
        again = await page.ev(WALK % '#redo')
        check(['%d steps back and %d forward' % (back, again)] * (back != again) + ['everything redone, it is not as it was left: ' + x for x in differ(last, await model_of(page))[:4]], STEPS)
        # And what is kept of it as the page goes is that. (A model that has nothing to be saved has no draft.)
        await page.tab('build')
        if await page.ev("document.querySelector('#save').classList.contains('is-unsaved')"):
            await page.reload()
            if page.check(await page.wait('!!%s && !document.querySelector("#draft-offer").hidden' % OFFER, 30), 'visitor %d: changes that are not saved, and no draft is offered' % seed):
                await page.click(OFFER)
                await page.need("document.querySelector('#draft-offer').hidden", 'the draft is not taken')
                check(['the draft is not as it was left: ' + x for x in differ(last, await model_of(page))[:4]], STEPS)
    visit.__name__ = 'visitor_%d' % seed
    return visit


main(*[visitor(seed) for seed in SEEDS])
