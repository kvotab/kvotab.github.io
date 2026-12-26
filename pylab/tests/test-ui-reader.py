#!/usr/bin/env python3
"""pylab.html for whoever hears it: what a screen reader is told, and what
the keyboard alone reaches. Every section works by keys, and reads what the
page puts into the box that a screen reader listens to, what has the
keyboard, and by which name.

- said: a command's result, its error, a figure in a line, that a program
  runs and that it has ended, what it asks for; much output cut short; the
  same text not twice; a text gone from the page again after some seconds.
- keys: F6 goes round the windows and Shift+F6 back; a menu, a row's menu
  and a box give the keyboard back to where it was; Tab leaves the Editor
  after Escape; the Command History, with an error in it and with nothing.
- grid: the Workspace, the Current Folder and an open variable: the cell or
  the row one comes to, what is selected, a change and its undoing.
- editor: a list of completions, how a function is called, asked for and as
  it is typed, the search's matches, the checker's messages, breakpoints.
- debug: where a program stops, step by step, and an error's place.
- figures: pictures in words, from the engine; a progress bar; the property
  editor.
- programs: a program's own windows: names of its fields from the texts
  beside them, knobs, spinners, menus, tables, boxes with questions.
- designer: a component added, moved, chosen and deleted by keys; its own
  Save and Run, and the app that is run over it.
- help: a function looked for and read, files searched, a program timed, one
  published and its page gone to, a file imported.
- begin: the start page, the search for commands, files and functions, a
  subject of the guide, what is found in all of Help.
- kept: Save As, a file's earlier versions, texts compared, deleted files
  restored, Files and Storage.
- beside: an error explained, output beside the code, a name given another.

After each of these states the page is gone through for what could not be
told: a control without a name, a reference to nothing, something hidden
that takes the keyboard, a part outside what it belongs to; in Chrome its
own tree for screen readers is asked too.

What no program can judge is how it sounds. The words that Orca says of the
page were read, as orca.py prints them, and not heard (README.md says how).

Start a server on the repository root and headless Chrome as README.md
says, on PYLAB_HTTP_PORT and PYLAB_CDP_PORT (defaults 8811 and 9311), then

    python3 pylab/tests/test-ui-reader.py            # every section
    python3 pylab/tests/test-ui-reader.py --jobs 4   # four side by side
    python3 pylab/tests/test-ui-reader.py said keys  # the ones named

Each section has a tab and a storage of its own. Exit status 0 when every
check passes.
"""
import asyncio
import json
import re
import sys

from cdp import BASE, Checks, open_page, run_parts, until, wait_engine

check = Checks()

# What the sections share, in the page: EAR.
HELPERS = r"""window.EAR = {
  told: [],
  at: 0,
  flat: (s) => String(s ?? '').replace(/\s+/g, ' ').trim(),
  // the box that stands ready to be read out: how it is announced, and whether anybody is kept from it
  begin() {
    const box = document.querySelector('.pl-ear');
    if (!box) return null;
    new MutationObserver((ms) => { for (const m of ms) for (const n of m.addedNodes) { EAR.told.push(n.textContent); EAR.at = performance.now(); } }).observe(box, { childList: true });
    const s = getComputedStyle(box);
    return [box.getAttribute('aria-live'), !box.closest('[aria-hidden=true], [hidden], [inert]') && s.display !== 'none' && s.visibility === 'visible', box.children.length];
  },
  // a program runs, and waits for nobody
  busy: () => (PL.engine.busy || PL.app.cmd.busy) && !PL.app.debug && PL.app.cmd.mode === 'normal' && !document.querySelector('.pl-dialog'),
  // what was said since the last time: once something was, and no more comes; [] when nothing is within the time
  async heard(within = 10000, still = 300) {
    const t0 = performance.now();
    for (let ran = t0; performance.now() - t0 < within && !(EAR.told.length && performance.now() - Math.max(EAR.at, ran) > still);) {
      await new Promise((r) => setTimeout(r, 20));
      if (EAR.busy()) ran = performance.now();
    }
    return EAR.told.splice(0);
  },
  // an element's own words: without what is hidden, and without the field in a label
  text(e, but = null) {
    let s = '';
    const go = (n) => {
      if (n.nodeType === 3) { s += n.nodeValue; return; }
      if (n.nodeType !== 1 || n === but || n.getAttribute('aria-hidden') === 'true' || n.matches('select, textarea, style, script')) return;
      if (n !== e && n.getAttribute('aria-label')) { s += ` ${n.getAttribute('aria-label')} `; return; }
      if (n.matches('img')) { s += n.alt; return; }
      const shown = getComputedStyle(n).display, block = !/^inline/.test(shown);
      if (n !== e && shown === 'none' && n.localName !== 'title') return;          // (the title of a drawing is its name, and Safari counts it as not shown)
      if (block) s += ' ';
      n.childNodes.forEach(go);
      if (block) s += ' ';
    };
    if (e) go(e);
    return EAR.flat(s);
  },
  // the name that something has for a screen reader
  name(e) {
    if (!e) return null;
    const by = e.getAttribute('aria-labelledby');
    if (by) return EAR.flat(by.split(' ').map((i) => EAR.text(document.getElementById(i))).join(' '));
    if (EAR.flat(e.getAttribute('aria-label'))) return EAR.flat(e.getAttribute('aria-label'));
    if (e.labels && e.labels.length) return EAR.flat([...e.labels].map((l) => EAR.text(l, e)).join(' '));
    if (e.matches('img')) return EAR.flat(e.alt);
    if (!e.matches('input, select, textarea') && EAR.text(e)) return EAR.text(e);
    return EAR.flat(e.getAttribute('title') || e.getAttribute('placeholder'));
  },
  role: (e) => e.getAttribute('role') || ({ A: 'link', BUTTON: 'button', SELECT: 'list', TEXTAREA: 'text', INPUT: { checkbox: 'checkbox', radio: 'radio', range: 'slider' }[e.type] || 'text' }[e.tagName] || e.tagName.toLowerCase()),
  // what has the keyboard: what it is, its name, and the row or item it stands at
  where() {
    const a = document.activeElement;
    if (!a || a === document.body) return null;
    const to = a.getAttribute('aria-activedescendant');
    return [EAR.role(a), EAR.name(a), ...(to ? [EAR.name(document.getElementById(to))] : [])];
  },
  seen: (e) => e.getClientRects().length > 0 && getComputedStyle(e).visibility === 'visible' && !e.closest('[aria-hidden=true]'),
  // what in the page could not be told, or would lead nowhere
  audit() {
    const out = [], bad = (what, e) => out.push(`${what}: ${e.outerHTML.replace(/\s+/g, ' ').slice(0, 160)}`);
    const NAMED = 'a[href], button, input:not([type=hidden]), select, textarea, summary, iframe, img, canvas, [tabindex], ' + ['button', 'tab', 'menuitem', 'menuitemcheckbox', 'menuitemradio', 'option', 'slider', 'spinbutton', 'checkbox', 'switch',
      'combobox', 'listbox', 'grid', 'tree', 'treeitem', 'img', 'dialog', 'toolbar', 'region', 'application', 'progressbar', 'tablist', 'tabpanel', 'menu', 'menubar', 'log', 'group'].map((r) => `[role=${r}]`).join(', ');
    const KEYS = ['a[href]', 'button:not(:disabled)', 'input:not(:disabled)', 'select:not(:disabled)', 'textarea:not(:disabled)', '[tabindex]'].map((s) => `${s}:not([tabindex="-1"])`).join(', ');
    // (what is not gone to, and only holds what is, such as the frame of an Editor, needs none)
    for (const e of document.querySelectorAll(NAMED)) if (EAR.seen(e) && !EAR.name(e) && !e.matches('img[alt=""]') && !(e.matches('[tabindex="-1"]:not([role])') && e.querySelector(KEYS))) bad('no name', e);
    for (const a of ['aria-labelledby', 'aria-describedby', 'aria-activedescendant', 'aria-controls', 'aria-owns']) {
      for (const e of document.querySelectorAll(`[${a}]`)) if (EAR.seen(e)) for (const id of e.getAttribute(a).split(' ')) if (document.querySelectorAll(`[id="${id}"]`).length !== 1) bad(`${a} leads to ${document.querySelectorAll(`[id="${id}"]`).length} things`, e);
    }
    for (const h of document.querySelectorAll('[aria-hidden=true]')) for (const e of [h, ...h.querySelectorAll('*')]) if (e.matches(KEYS) && e.getClientRects().length && getComputedStyle(e).visibility === 'visible') bad('takes the keyboard and is hidden', e);
    for (const e of document.querySelectorAll('[tabindex]')) if (e.tabIndex > 0) bad('has a place of its own in the order', e);
    const IN = { option: '[role=listbox], select', tab: '[role=tablist]', menuitem: '[role=menu], [role=menubar]', menuitemcheckbox: '[role=menu], [role=menubar]', menuitemradio: '[role=menu], [role=menubar]', treeitem: '[role=tree]',
      gridcell: '[role=row]', columnheader: '[role=row], tr', rowheader: '[role=row], tr', row: '[role=grid], [role=table], [role=treegrid], table' };
    for (const [r, within] of Object.entries(IN)) for (const e of document.querySelectorAll(`[role=${r}]`)) if (EAR.seen(e) && !e.parentElement.closest(within)) bad(`${r} outside of its ${within}`, e);
    // a list holds what it is a list of, and nothing else: a reader counts from the first thing in it
    const OF = { listbox: ['option', 'group'], tablist: ['tab'], tree: ['treeitem', 'group'], menu: ['menuitem', 'menuitemcheckbox', 'menuitemradio', 'group', 'separator'], menubar: ['menuitem', 'menuitemcheckbox', 'menuitemradio'] };
    for (const [r, held] of Object.entries(OF)) for (const e of document.querySelectorAll(`[role=${r}]`)) if (EAR.seen(e)) for (const c of e.children) {
      const is = c.getAttribute('role') || { HR: 'separator', OPTION: 'option' }[c.tagName] || c.tagName;
      if (EAR.seen(c) && !held.includes(is)) bad(`${is} in a ${r}`, c);
    }
    // of these Orca reads the text, where it is plain, before the name: what is to be heard has to be in the text
    for (const e of document.querySelectorAll('[role=option], [role=listitem], [role=columnheader], [role=rowheader], [role=group], [role=form], th, li')) {
      if (EAR.seen(e) && e.hasAttribute('aria-label') && EAR.text(e) && EAR.text(e) !== EAR.name(e) && ![...e.children].some((c) => !/^(inline|none)$/.test(getComputedStyle(c).display) || c.matches('img, svg'))) bad('its text is read, and not its name', e);
    }
    // a box that scrolls is a stop of the Tab key in Firefox, one without a word: not where what it holds has the keyboard
    for (const e of document.querySelectorAll('body *')) {
      if (e.hasAttribute('tabindex') || (e.scrollHeight <= e.clientHeight + 1 && e.scrollWidth <= e.clientWidth + 1) || e.matches('textarea, input, select, iframe') || !EAR.seen(e)) continue;
      const s = getComputedStyle(e), over = (o, more) => more && /auto|scroll/.test(o);
      if ((over(s.overflowY, e.scrollHeight > e.clientHeight + 1) || over(s.overflowX, e.scrollWidth > e.clientWidth + 1)) && e.querySelector(KEYS)) bad('scrolls, and is a stop of its own', e);
    }
    // a row that has the keyboard itself: a reader says its name, and not what is in its cells
    for (const e of document.querySelectorAll('tr[tabindex], [role=row][tabindex]')) if (EAR.seen(e) && !e.getAttribute('aria-label')) bad('a row without words of its own', e);
    // what one moves in by the arrows: it, or something in it, has to be reached by Tab, or a field leads there
    for (const e of document.querySelectorAll('[role=grid], [role=listbox], [role=tree], [role=tablist], [role=toolbar], [role=menubar], [role=slider], [role=spinbutton], [role=switch]')) {
      if (EAR.seen(e) && !e.matches(KEYS) && !e.querySelector(KEYS) && !e.querySelector(':focus') && e !== document.activeElement && !(e.id && document.querySelector(`[aria-controls~="${e.id}"], [aria-owns~="${e.id}"]`)) && !e.matches(':disabled, [aria-disabled=true]') && e.querySelector(':not(:disabled)')) bad('not reached by the keyboard', e);
    }
    return out;
  },
}; 1"""

HELD = {'alt': 1, 'ctrl': 2, 'meta': 4, 'shift': 8}
# A key by its name here: as the page gets it, its number (without it Chrome does nothing of its own), what it types.
KEYS = {'Enter': ('Enter', 'Enter', 13, '\r'), 'Tab': ('Tab', 'Tab', 9, ''), 'Escape': ('Escape', 'Escape', 27, ''), 'Space': (' ', 'Space', 32, ' '), 'Up': ('ArrowUp', 'ArrowUp', 38, ''), 'Down': ('ArrowDown', 'ArrowDown', 40, ''),
        'Left': ('ArrowLeft', 'ArrowLeft', 37, ''), 'Right': ('ArrowRight', 'ArrowRight', 39, ''), 'Home': ('Home', 'Home', 36, ''), 'End': ('End', 'End', 35, ''), 'PageUp': ('PageUp', 'PageUp', 33, ''), 'PageDown': ('PageDown', 'PageDown', 34, ''),
        'Delete': ('Delete', 'Delete', 46, ''), 'Backspace': ('Backspace', 'Backspace', 8, ''), **{f'F{i}': (f'F{i}', f'F{i}', 111 + i, '') for i in range(1, 13)}}


async def key(page, *combos):
    """Keys as a keyboard gives them: 'Down', 'shift+F6', 'mod+z' (⌘ on a Mac, Ctrl elsewhere)."""
    for combo in combos:
        *held, name = combo.split('+')
        k, code, vk, text = KEYS.get(name) or (name, f'Key{name.upper()}' if name.isalpha() else name, ord(name.upper()), name)
        mods = sum(HELD[(page.mod if h == 'mod' else h)] for h in held)
        for kind in ('keyDown', 'keyUp'):
            await page.call('Input.dispatchKeyEvent', {'type': kind, 'key': k, 'code': code, 'windowsVirtualKeyCode': vk, 'text': text if kind == 'keyDown' and not mods & 7 else '', 'modifiers': mods}, session=page.sid)
        await asyncio.sleep(0.04)


async def pressed(page, sign, place, shift=False):
    """A key with ⌘ or Ctrl as a keyboard of another language sends it: its sign, and the name of its place, which goes by a US
    keyboard. (Told to the page by itself: the stand-ins for Safari and Firefox know the US keyboard alone.) Whether the
    page leaves it to the browser."""
    return await page.ev(f"document.activeElement.dispatchEvent(new KeyboardEvent('keydown', {{ key: {json.dumps(sign)}, code: '{place}', shiftKey: {json.dumps(shift)}, {page.mod}Key: true, bubbles: true, cancelable: true }}))")


async def typed(page, text):
    await page.call('Input.insertText', {'text': text}, session=page.sid)
    await asyncio.sleep(0.05)


async def heard(page, within=10):
    return '\n'.join(await page.ev(f'EAR.heard({within * 1000})'))


async def silent(page, secs=0.6):
    """What is said although nothing should be."""
    await asyncio.sleep(secs)
    return await page.ev('EAR.told.splice(0)')


async def run(page, code, within=20):
    """A command at the prompt, given with Enter; what is said of it."""
    await page.ev(f"EAR.told.splice(0); PL.app.cmd.ta.focus(); PL.app.cmd.ta.value = {json.dumps(code)}; 1")
    await key(page, 'Enter')
    return await heard(page, within)


async def where(page):
    return await page.ev('EAR.where()')


async def came(page, want, secs=6):
    """Where the keyboard is, as soon as it is where it should be (or at the end of the time)."""
    for _ in range(int(secs * 20)):
        got = await where(page)
        if got == want:
            break
        await asyncio.sleep(0.05)
    return got


NAMELESS = {'button', 'link', 'textbox', 'searchbox', 'combobox', 'listbox', 'checkbox', 'radio', 'switch', 'slider', 'spinbutton', 'tab', 'tabpanel', 'menu', 'menuitem', 'menuitemcheckbox', 'menuitemradio', 'treeitem', 'grid', 'dialog',
            'image', 'progressbar', 'toolbar', 'application', 'region', 'Iframe', 'ProgressIndicator', 'table', 'splitter'}


async def audit(page, what):
    """What of the page as it stands could not be told; in Chrome by its own tree too."""
    faults = await page.ev('EAR.audit()')
    if page.browser == 'Chrome':
        nodes = (await page.call('Accessibility.getFullAXTree', {}, session=page.sid))['result']['nodes']
        for n in nodes:
            role = (n.get('role') or {}).get('value')
            if not n.get('ignored') and role in NAMELESS and not str((n.get('name') or {}).get('value') or '').strip():
                r = await page.call('DOM.describeNode', {'backendNodeId': n['backendDOMNodeId']}, session=page.sid)
                d = r.get('result', {}).get('node', {})
                a = d.get('attributes') or []
                faults.append(f"Chrome tells of a {role} without a name: {d.get('nodeName')} {dict(zip(a[::2], a[1::2]))}"[:260])
    check(f'names: {what}: nothing that could not be told', faults, [])


async def fresh(**how):
    page = await open_page(f'{BASE}/pylab.html', own=True, **how)
    await until(page, "!!(window.PL && PL.app && document.querySelector('.pl-ear'))", 30)
    await page.ev(HELPERS)
    page.stands = await page.ev('EAR.begin()')
    state = await wait_engine(page)
    if state != 'ready':
        raise RuntimeError(f'the engine is {state!r}')
    page.mod = 'meta' if await page.ev('PL.util.isMac') else 'ctrl'
    page.browser = await page.ev("'GestureEvent' in window ? 'Safari' : 'mozInnerScreenX' in window ? 'Firefox' : 'Chrome'")
    await page.ev('PL.app.cmd.focus(); 1')
    page.greeting = '\n'.join(await page.ev('EAR.heard(2500, 600)'))
    return page


async def leave(page, name):
    try:
        check(f'{name}: no script errors', page.errors, [])
    finally:
        await page.close()


# what the first error of a visit has said after it
MORE = 'Explain, the link before the prompt, says more of it.'


# ---- said ---------------------------------------------------------------------------------------
async def sec_said():
    page = await fresh()
    try:
        check('said: the box that is read out stands in the page, politely and for everybody', page.stands[:2], ['polite', True])
        check('said: as Python is ready, where to begin', 'The examples are in the examples folder' in page.greeting, True) or print('   ', page.greeting)
        check('said: a command that shows nothing: that the prompt is back', await run(page, 'x = linspace(0, 10, 50); y = sin(x);'), 'Ready')
        check('said: a matrix, a comma between its columns', await run(page, 'A = magic(4)'), 'A = 16, 2, 3, 13\n5, 11, 10, 8\n9, 7, 6, 12\n4, 14, 15, 1')
        await page.ev("PL.app.cmd.ta.value = 'b = 3, c = \"word\"'; 1")
        await key(page, 'Enter')
        check('said: two results together, in one message', await page.ev('EAR.heard()'), ['b = 3\nc = "word"'])
        check('said: a mistake is called one, and the first time where more is said of it', await run(page, 'undefined_thing'), "Error: Unrecognized function or variable 'undefined_thing'.\n" + MORE)
        check('said: ... the next without that', await run(page, 'undefined_thing'), "Error: Unrecognized function or variable 'undefined_thing'.")
        check('said: a figure in a line, with what the program calls its parts', await run(page, "plot(x, y, 'r--'); title('Damped'); xlabel('time (s)'); ylabel('height')"),
              'Figure 1: Damped: 1 line; time (s) from 0 to 10, height from -1 to 1')
        check('said: of many figures the first three', await run(page, 'close all; for k = 1:5, figure; plot(1:3, [1 k 2]); end'),
              'Figure 1: 1 line; x from 1 to 3, y from 1 to 2\nFigure 2: 1 line; x from 1 to 3, y from 1 to 2\nFigure 3: 1 line; x from 1 to 3, y from 1 to 3\nand 2 more figures')
        got = await run(page, "close all; disp(repmat('x', 1, 900)); for k = 1:300, fprintf('line %d of them\\n', k); end")
        lines = got.split('\n')
        check('said: of much output the beginning, how much is left and the last line',
              (lines[0] == 'x' * 400 + '…', lines[1:4], 40 < len(lines) < 90, bool(re.fullmatch(r'2\d\d more lines, the last: line 300 of them', lines[-1]))), (True, ['line 1 of them', 'line 2 of them', 'line 3 of them'], True, True)) or print('   ', len(lines), lines[-1])
        # a program that runs for some time: what it writes when it writes it, and that it goes on (each step ends when the test
        # has heard it, however long that takes)
        await asyncio.sleep(2)
        goes_on = lambda k: page.ev(f"PL.engine.fs('write', {{ path: '/home/user/heard{k}.txt', data: '1' }}).then(() => 1)")
        await page.ev("EAR.told.splice(0); PL.app.cmd.ta.focus(); PL.app.cmd.ta.value = \"for k = 1:3, fprintf('step %d\\\\n', k); while ~isfile(sprintf('/home/user/heard%d.txt', k)), pause(0.05); end; end\"; 1")
        await key(page, 'Enter')
        got = []
        for k in (1, 2, 3):
            got.append(await until(page, f"EAR.told.some((t) => t.includes('step {k}')) && EAR.busy()", 8))
            await goes_on(k)
        await until(page, '!EAR.busy()')
        # (how long it took is told as well when that was three seconds or more)
        steps = re.sub(r'\nReady, after .*$', '', '\n'.join(await silent(page)))
        check('said: each step of a program as it comes, and not again at the end', (got, steps), ([True] * 3, 'step 1\nstep 2\nstep 3'))
        await page.ev("PL.app.cmd.ta.value = \"pause(4); while ~isfile('/home/user/heard4.txt'), pause(0.05); end\"; 1")
        await key(page, 'Enter')
        got = await until(page, "EAR.told.join() === 'Running' && EAR.busy()", 8)
        await goes_on(4)
        rest = await heard(page)
        check('said: a program that is silent for some seconds runs, and then has ended, after so long', (got, bool(re.fullmatch(r'Running\nReady, after ([4-9]\.\d|\d\d.*) s', rest))), (True, True)) or print('   ', rest)
        # what it asks for
        check('said: what a program asks', (await run(page, "n = input('How many? '); disp(n * 2)"), await where(page)), ('How many?', ['text', 'How many?']))
        await typed(page, '21')
        await key(page, 'Enter')
        check('said: ... and what comes of the answer', (await heard(page), await where(page)), ('42\nReady', ['text', 'Command']))
        check('said: a program that waits for a key', await run(page, "disp('Press a key'); pause; disp('gone on')"), 'Press a key\nPaused: press Enter in the Command Window to go on.')
        await key(page, 'Enter')
        check('said: ... goes on', await heard(page), 'gone on\nReady')
        # the window itself, for reading back
        got = await page.ev("(() => { const o = document.querySelector('.pl-cmd-out'); return [o.getAttribute('role'), o.getAttribute('aria-live'), [...o.querySelectorAll('[role=heading]')].slice(-1)[0].textContent.trim()]; })()")
        check('said: in the Command Window each command is a heading, and nothing there is read out by itself', got, ['log', 'off', ">> disp('Press a key'); pause; disp('gone on')"])
        check('said: the same text within a moment is said once', (await page.ev("PL.util.say('one'); PL.util.say('one'); PL.util.say('two'); 1"), await heard(page)), (1, 'one\ntwo'))
        await audit(page, 'the desktop as it opens')
        check('said: what was said is gone from the page after some seconds', await until(page, "document.querySelectorAll('.pl-ear > div').length === 0", 14), True)
    finally:
        await leave(page, 'said')


# ---- keys ---------------------------------------------------------------------------------------
STOPS = [['tab', 'Home'], ['grid', 'Current Folder'], ['group', 'Select a file to see its details.'], ['text', 'Command'], ['grid', 'Workspace'], ['listbox', 'Command history']]


async def rounds(page, combo, n):
    out = []
    for _ in range(n):
        await key(page, combo)
        out.append((await where(page) or [None])[:2])
    return out


async def sec_keys():
    page = await fresh()
    try:
        at = STOPS.index(['text', 'Command'])
        turn = STOPS[at + 1:] + STOPS[:at + 1]
        check('keys: F6 goes round the windows, from the Command Window to itself', await rounds(page, 'F6', len(STOPS)), turn)
        check('keys: Shift+F6 goes back', await rounds(page, 'shift+F6', len(STOPS)), turn[-2::-1] + turn[-1:])
        await run(page, "plot(1:3); title('Three')")
        await key(page, 'F6')
        check('keys: to a figure that has just come first', await where(page), ['img', 'Three: 1 line; x from 1 to 3, y from 1 to 3'])
        await key(page, f'{page.mod}+0')
        check('keys: to the Command Window from anywhere', await where(page), ['text', 'Command'])
        await run(page, 'close all; doc cos')
        await key(page, 'F6')
        check('keys: to a page of Help that has just come, at its heading', await came(page, ['h2', 'sin, cos, tan']), ['h2', 'sin, cos, tan'])
        await audit(page, 'a page of Help with its examples')
        # a menu, by the keyboard, and back to its button
        await page.ev("[...document.querySelectorAll('.pl-strip [aria-haspopup=menu]')].find((b) => b.textContent.includes('Layout')).focus(); 1")
        await key(page, 'Enter')
        got = [await until(page, "document.activeElement.closest('[role=menu]') ? EAR.where() : null", 4), *(await page.ev("[document.querySelector('[role=menu]').getAttribute('aria-label'), document.querySelector('.pl-strip [aria-haspopup=menu][aria-expanded=true]')?.getAttribute('aria-expanded')]"))]
        await audit(page, 'a menu')
        await key(page, 'Down')
        got.append(await where(page))
        await key(page, 'Escape')
        check('keys: a menu opens at its first item, Down goes on in it, and Escape gives the keyboard back to its button', (got, await where(page)),
              ([['menuitemcheckbox', 'Command Window'], 'Layout', 'true', ['menuitemcheckbox', 'Workspace']], ['button', 'Layout']))
        check('keys: ... which says whether its menu is open', await page.ev("document.activeElement.getAttribute('aria-expanded')"), 'false')
        # a row's menu
        await run(page, 'clear; apple = 1; pear = 2;')
        await page.ev('PL.app.ws.takeKeys(); 1')
        await key(page, 'Down')
        check('keys: Down in the Workspace comes to its first variable', (await where(page))[:2] + [(await where(page))[2].split(' ')[0]], ['grid', 'Workspace', 'apple'])
        # (the key for it is the browser's: what it sends then)
        await page.ev("(() => { const a = document.activeElement, r = a.getBoundingClientRect(); a.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: r.left + 5, clientY: r.top + 5 })); return 1; })()")
        got = await until(page, "document.activeElement.closest('[role=menu]') ? [document.querySelector('[role=menu]').getAttribute('aria-label'), EAR.where()[1]] : null", 4)
        check('keys: the key for the context menu opens the row\'s menu, named for the row', got, ['apple, actions', 'Open selection'])
        await key(page, 'Escape')
        check('keys: ... and Escape goes back to the row', (await where(page))[1:], (await page.ev("['Workspace', EAR.name(document.getElementById('pl-ws-apple'))]")))
        await key(page, 'Delete')
        check('keys: Delete takes the variable away, and it is said', await heard(page), 'clear apple\nReady')
        check('keys: ... with the keyboard still in the Workspace', (await where(page))[:2], ['grid', 'Workspace'])
        # the commands given
        await page.ev('PL.app.histPanel.takeKeys(); 1')
        await key(page, 'Home')
        told = "document.getElementById(document.activeElement.getAttribute('aria-activedescendant')).getAttribute('aria-description')"
        got = [await where(page), await page.ev(told)]
        await key(page, 'Down')
        got += [await where(page), await page.ev(told)]
        check('keys: the first command of the history, which tells when its session began, and the next', (got[0], str(got[1])[:23], got[2:]),
              (['listbox', 'Command history', "plot(1:3); title('Three')"], 'The first of a session,', [['listbox', 'Command history', 'close all; doc cos'], None]))
        await run(page, 'nosuchname')
        await page.ev('PL.app.histPanel.takeKeys(); 1')
        await key(page, 'End')
        check('keys: ... one that ended in an error says so, in its text', (await where(page), await page.ev("EAR.text(document.getElementById(document.activeElement.getAttribute('aria-activedescendant')))")), (['listbox', 'Command history', 'nosuchname, an error'], 'nosuchname, an error'))
        await audit(page, 'an error in the history')
        await page.ev("(() => { const f = PL.app.histPanel.find; f.value = 'zzz'; f.dispatchEvent(new Event('input')); return 1; })()")
        got = await page.ev("[PL.app.histPanel.list.getAttribute('aria-description'), PL.app.histPanel.list.textContent]")
        await audit(page, 'a history with nothing to show')
        await page.ev("(() => { const f = PL.app.histPanel.find; f.value = ''; f.dispatchEvent(new Event('input')); return 1; })()")
        check('keys: ... with none that has the text looked for, that, and no more of it once they are there', (got, await page.ev("PL.app.histPanel.list.getAttribute('aria-description')")), (['No command has zzz.'] * 2, None))
        # boxes of the desktop
        await page.ev('PL.app.ws.takeKeys(); PL.app.preferences(); 1')
        got = await until(page, "document.activeElement.closest('.pl-dialog') ? [document.querySelector('.pl-dialog').getAttribute('aria-modal'), EAR.name(document.querySelector('.pl-dialog')), EAR.where()[1]] : null", 4)
        check('keys: Preferences: a box that says its name, with the keyboard in its first field', got, ['true', 'Preferences', 'Numeric format (format …)'])
        await audit(page, 'Preferences')
        await key(page, 'Escape')
        check('keys: ... and back to where the keyboard was', (await where(page))[:2], ['grid', 'Workspace'])
        # tabs
        await page.ev('PL.app.newScript("a = 1;\\n").then(() => PL.app.newScript("b = 2;\\n")).then(() => 1)')
        await came(page, ['text', 'Editor: untitled2.m'])
        await page.ev("PL.app.current.editor.ta.closest('.pl-dk-group').querySelector('.pl-edtab.is-active').focus(); 1")
        got = [await where(page)]
        for k in ('Right', 'Left', 'Left', 'Enter'):
            await key(page, k)
            got.append(await where(page))
        got[-1] = await came(page, ['text', 'Editor: untitled.m'])
        check('keys: Left and Right go through a row of tabs, and Enter opens one', got,
              [['tab', 'untitled2.m, not saved'], ['tab', 'Help'], ['tab', 'untitled2.m, not saved'], ['tab', 'untitled.m, not saved'], ['text', 'Editor: untitled.m']])
        # a tab closed by its key: one that was only gone to, one that is shown, and one with Help to take its place
        tab = "(t) => [...document.querySelectorAll('.pl-edtab')].find((b) => EAR.name(b).startsWith(t))"
        await page.ev(f"({tab})('Help').focus(); 1")
        await key(page, 'Delete')
        check('keys: Delete closes a tab, and the keyboard goes on in the one that is shown', await came(page, ['text', 'Editor: untitled.m']), ['text', 'Editor: untitled.m'])
        # (the browser's frames late, as on a busy computer: what is gone to in the meantime keeps the keyboard)
        await page.ev("PL.app.openVariable('pear', true); 1")
        await until(page, f"!!({tab})('pear') && document.activeElement.matches('.pl-g-ta')", 5)
        await page.ev(f"window.frame = window.requestAnimationFrame; window.requestAnimationFrame = (f) => setTimeout(() => frame(f), 300); ({tab})('pear').focus(); 1")
        await key(page, 'Delete')
        got = await until(page, "document.activeElement.matches('.ple-ta') ? 'an Editor' : null", 5)
        await key(page, f'{page.mod}+0')
        await asyncio.sleep(0.9)
        check('keys: ... of one that was shown the Editor in its place has it, once: gone to the prompt right after, it stays there', (got, await where(page)), ('an Editor', ['text', 'Command']))
        await page.ev("window.requestAnimationFrame = window.frame; PL.app.showDoc(PL.app.docs.find((d) => d.title === 'untitled.m')); 1")
        await came(page, ['text', 'Editor: untitled.m'])
        # Tab in the Editor, and out of it
        await page.ev("EAR.told.splice(0); PL.app.current.editor.focus(); PL.app.current.editor.ta.setSelectionRange(0, 0); 1")
        await key(page, 'Tab')
        check('keys: Tab indents in the Editor, and the first time says how to get out', (await heard(page), await page.ev('PL.app.current.editor.value')), ('Tab indents. Escape and then Tab goes on from the Editor', '    a = 1;\n'))
        await key(page, 'Escape')
        got = await heard(page)
        await key(page, 'Tab')
        check('keys: ... after Escape Tab goes on, and the text stays', (got, (await where(page) or [None, ''])[1].startswith('Editor'), await page.ev('PL.app.current.editor.value')), ('Tab goes on from the Editor', False, '    a = 1;\n'))
        # keyboards on which a key has another sign: with Shift the one of 0 is = on a Swedish or a German one, and a French one has 0
        # itself with Shift; and the first two have a - in the place of the /
        got = []
        for sign, shift, to in (('0', False, 'Command'), ('=', True, 'Editor: untitled.m'), ('à', False, 'Command'), ('0', True, 'Editor: untitled.m')):
            await pressed(page, sign, 'Digit0', shift)
            got.append(await came(page, ['text', to], 3))
        check('keys: the key of 0 goes to the Command Window, and with Shift to the Editor, also where it types something else', got, [['text', 'Command'], ['text', 'Editor: untitled.m']] * 2)
        got = []
        for sign, place, shift in (('-', 'Slash', False), ('/', 'Digit7', True), ('/', 'Slash', False), ('.', 'Slash', False)):
            got.append([await pressed(page, sign, place, shift), await page.ev('PL.app.current.editor.value.trim()')])
        check('keys: ... a - in the place of the / is left to the browser, which makes the page smaller, and the / makes a comment wherever it is', got,
              [[True, 'a = 1;'], [False, '% a = 1;'], [False, 'a = 1;'], [False, '% a = 1;']]) or print('   ', got)
        # as narrow as a phone, where the toolstrip has the names on its buttons as well
        names = "[...document.querySelectorAll('.pl-strip .pl-big')].filter(EAR.seen).map(EAR.name)"
        await page.ev("document.getElementById('pl-strip-home').click(); 1")
        wide = await page.ev(names)
        await page.call('Emulation.setDeviceMetricsOverride', {'width': 390, 'height': 844, 'deviceScaleFactor': 1, 'mobile': False}, session=page.sid)
        got = await until(page, "matchMedia('(max-width: 760px)').matches && [...document.querySelectorAll('.pl-strip .pl-big')].filter(EAR.seen).every((b) => b.querySelector('span').getClientRects().length)", 5)
        check('keys: on a phone the toolstrip\'s buttons have the names of a wide page, and they are written on them', (got, await page.ev(names), wide), (True, wide, ['New Script', 'Layout', 'Preferences', 'Help']))
        await audit(page, 'the desktop on a phone')
    finally:
        await leave(page, 'keys')


# ---- grid ---------------------------------------------------------------------------------------
async def sec_grid():
    page = await fresh()
    try:
        await run(page, "A = magic(4); c = {1, 'two', [1 2 3]}; s.name = 'Ada'; s.m = magic(3); T = table([1;2;3], [\"a\";\"b\";\"c\"], 'VariableNames', {'n', 'word'});")
        await page.ev('PL.app.ws.takeKeys(); 1')
        rows = []
        for _ in range(4):
            await key(page, 'Down')
            rows.append((await where(page))[2])
        check('grid: the variables one by one, with value and class', (rows[0], [r.split(' ')[0] for r in rows]), ('A 4×4 double 4×4 double', ['A', 'c', 's', 'T'])) or print('   ', rows)
        await key(page, 'Home')
        rows.append((await where(page))[2].split(' ')[0])
        await key(page, 'End')
        rows.append((await where(page))[2].split(' ')[0])
        check('grid: Home and End to the first and the last', rows[-2:], ['A', 'T'])
        await key(page, 'Home', 'Enter')
        await until(page, "document.activeElement.matches('.pl-g-ta')")
        check('grid: a variable opens at its first cell, which is said with its place', (await heard(page), await where(page)), ('16, row 1, column 1', ['text', 'A, 4 by 4 double']))
        await audit(page, 'a matrix open')
        out = []
        for k in ('Down', 'Down', 'Right'):
            await key(page, k)
            out.append(await heard(page))
        check('grid: of the next cell what is new about its place', out, ['5, row 2', '9, row 3', '7, column 2'])
        await key(page, 'shift+Down')
        check('grid: what is selected, and what it comes to', await heard(page), 'rows 3 to 4, column 2 selected\n2 cells, sum 21, mean 10.5, min 7, max 14')
        await key(page, 'shift+Right')
        check('grid: ... in both directions', await heard(page), 'rows 3 to 4, columns 2 to 3 selected\n4 cells, sum 42, mean 10.5, min 6, max 15')
        await key(page, 'Escape', 'Left')
        check('grid: a cell again', await heard(page), '14, row 4, column 2')
        # (a cell is told once the keys have rested for a moment, 60 ms: here for longer, so that it is changed before that)
        await page.ev("window.soon = window.setTimeout; window.setTimeout = (f, ms, ...a) => soon(f, ms === 60 ? 700 : ms, ...a); 1")
        await key(page, 'Up', 'F2')
        await until(page, "PL.app.current.vv && document.activeElement.value !== ''", 4)
        await page.ev('document.activeElement.select && document.activeElement.select(); EAR.told.splice(0); 1')
        await typed(page, '99')
        await key(page, 'Enter')
        await until(page, "!!(document.activeElement.matches('.pl-g-ta') && !EAR.busy())")
        check('grid: a cell changed: the one that comes after it, with all of its place, as the one before was not told', await heard(page), '14, row 4, column 2')
        await page.ev('window.setTimeout = window.soon; 1')
        check('grid: ... and the change is made', await run(page, 'A(3, 2)'), 'ans = 99')
        await page.ev('PL.app.openVariable("A", true); 1')
        await until(page, "document.activeElement.matches('.pl-g-ta')")
        await heard(page, 2)
        await key(page, 'Up')
        got = await heard(page)
        await typed(page, '98')
        await key(page, 'Enter')
        check('grid: ... one that was told and then typed over: of the next what is new', (got, await heard(page)), ('99, row 3', '14, row 4'))
        await key(page, f'{page.mod}+z')
        check('grid: a change taken back is said', await heard(page), 'The last change is taken back')
        await key(page, 'Down', 'Down', 'Down')
        got = await heard(page)
        check('grid: past the last row that is said too', got.split('\n')[-1].startswith('past the end, row'), True) or print('   ', got)
        # a cell array, a struct, a table
        await page.ev('EAR.told.splice(0); PL.app.openVariable("c", true); 1')
        out = [await heard(page)]
        for k in ('Right', 'Right'):
            await key(page, k)
            out.append(await heard(page))
        check('grid: a cell array, and what opens', out, ['[1], row 1, column 1', "'two', column 2", '[1 2 3], F2 opens it, column 3'])
        await page.ev('PL.app.openVariable("s", true); 1')
        got = [await came(page, ['grid', 's, 1 by 1 struct, its fields', "name 'Ada' 1×3 char"])]
        await key(page, 'Down')
        got.append(await where(page))
        check('grid: a struct is a grid of its fields, a row each', got, [['grid', 's, 1 by 1 struct, its fields', "name 'Ada' 1×3 char"], ['grid', 's, 1 by 1 struct, its fields', 'm [3×3 double] 3×3 double']])
        await audit(page, 'a struct open')
        await key(page, 'Enter')
        check('grid: ... Enter opens a field', (await heard(page), await where(page)), ('8, row 1, column 1', ['text', 's.m, 3 by 3 double']))
        await page.ev('PL.app.openVariable("T", true); 1')
        out = [await heard(page)]
        for k in ('Down', 'Right'):
            await key(page, k)
            out.append(await heard(page))
        check('grid: a table by its columns\' names', out, ['1, row 1, n', '2, row 2', 'b, word'])
        got = await page.ev("[...[...document.querySelectorAll('.pl-g thead')].find(EAR.seen).querySelectorAll('th[data-c]')].slice(0, 2).map((th) => EAR.flat(th.textContent))")
        check('grid: ... whose heads are names and classes, two words each', got, ['n, double', 'word, string']) or print('   ', got)
        await audit(page, 'a table open')
        # the Current Folder
        await page.ev("PL.engine.fs('write', { path: '/home/user/zz1.m', data: 'x = 1;\\n' }).then(() => PL.app.folder.refresh()).then(() => { PL.app.folder.takeKeys(); return 1; })")
        await key(page, 'Down')
        got = await where(page)
        check('grid: the Current Folder: a folder is called one', (got[:2], got[2].startswith('examples, folder')), (['grid', 'Current Folder'], True)) or print('   ', got)
        await page.ev('EAR.told.splice(0); 1')
        await key(page, 'Enter')
        got = await heard(page)
        check('grid: ... Enter goes into it, and how much is there is said', bool(re.fullmatch(r'examples: \d+ items', got)), True) or print('   ', got)
        await key(page, 'alt+Up')
        got = await heard(page)
        check('grid: ... Alt+Up out of it', bool(re.fullmatch(r'user: \d+ items?', got)), True) or print('   ', got)
    finally:
        await leave(page, 'grid')


# ---- editor -------------------------------------------------------------------------------------
PROGRAM = '% a program\nx = 1:5\nfor k = 1:3\n    disp(k)\nend\ny = zzz + 1;\n'


async def sec_editor():
    page = await fresh()
    try:
        await page.ev(f'PL.app.newScript({json.dumps(PROGRAM)}); 1')
        await until(page, "document.activeElement.matches('.ple-ta')")
        check('editor: by its file\'s name', await where(page), ['text', 'Editor: untitled.m'])
        await until(page, '!!(PL.app.current.editor.lint && PL.app.current.editor.lint.length)', 10)
        await audit(page, 'a program open')
        await page.ev('EAR.told.splice(0); 1')
        await key(page, 'F8')
        check('editor: F8 goes to the checker\'s next message and says it', await heard(page), "Line 6, warning: 'zzz' is not set here, and no function or file has that name.")
        await page.ev('PL.app.current.editor.gotoLine(4); PL.app.current.editor.focus(); 1')
        await silent(page, 0.3)
        await key(page, 'F12')
        out = [await heard(page)]
        await key(page, 'Down')
        out.append('\n'.join(await silent(page)))
        await key(page, 'Up')
        out.append(await heard(page))
        await key(page, 'F12')
        out.append(await heard(page))
        check('editor: a breakpoint set, come upon and cleared', out, ['Breakpoint set at line 4', '', 'Breakpoint', 'Breakpoint cleared at line 4'])
        await key(page, f'{page.mod}+f')
        check('editor: the search has a name', await came(page, ['text', 'Find']), ['text', 'Find'])
        await audit(page, 'the search in a program')
        await typed(page, 'k')
        out = [await heard(page)]
        for k in ('Enter', 'shift+Enter'):
            await key(page, k)
            out.append(await heard(page))
        await key(page, 'Escape')
        check('editor: each match with its number and its line, and Escape back to the text', (out, await where(page)), (['2 of 2, line 4: disp(k)', '1 of 2, line 3: for k = 1:3', '2 of 2, line 4: disp(k)'], ['text', 'Editor: untitled.m']))
        # a call, and names to complete
        await page.ev("PL.app.current.editor.gotoLine(6); PL.app.current.editor.focus(); 1")
        await key(page, 'End', 'Enter')
        await silent(page, 0.3)
        await typed(page, 'plot(')
        await key(page, 'ctrl+shift+Space')
        got = (await heard(page)).split('\n')
        check('editor: how a function is called, asked for: all its forms and what it does', got, ['plot(y)', 'plot(x, y)', 'plot(x, y, LineSpec)', 'plot(x1, y1, x2, y2, ...)', 'Lines and markers in 2-D.'])
        await key(page, 'Escape')
        await page.ev("(() => { const e = PL.app.current.editor; e.value = ''; e.focus(); return 1; })()")
        await silent(page, 0.3)
        out = []
        for part, says in (('plot(', True), ('t', False), (', ', True), ('sin(t', True), (')', True), (', ', True), (')', False)):
            await typed(page, part)
            out.append(await heard(page) if says else '\n'.join(await silent(page, 0.8)))
        check('editor: ... by itself while it is typed: how it is called, then only the input that one has come to, and a call within the call', out, ['plot(y)', '', 'y', 'y = sin(x)', 'plot(x, y)', 'LineSpec', '']) or print('   ', out)
        await page.ev("(() => { const e = PL.app.current.editor; e.value = 'x = 1;\\n'; e.ta.setSelectionRange(7, 7); e.focus(); return 1; })()")
        await typed(page, 'lins')
        await key(page, 'ctrl+Space')
        got = await until(page, "(() => { const w = EAR.where(); return w[2] ? w : null; })()", 6)
        check('editor: the names that fit: the one chosen, and what it is', (got or [])[:2] + [(got or [0, 0, ''])[2]], ['text', 'Editor: untitled.m', 'linsmf, function']) or print('   ', got)
        await audit(page, 'a list of names')
        await key(page, 'Down')
        check('editor: ... Down goes to the next', (await where(page))[2], 'linsolve, function')
        await key(page, 'Escape')
        check('editor: ... and Escape leaves the list', await where(page), ['text', 'Editor: untitled.m'])
        # in the Command Window
        await page.ev("PL.app.cmd.focus(); EAR.told.splice(0); 1")
        await typed(page, 'magi')
        await key(page, 'Tab')
        check('editor: in the Command Window Tab completes a name, and says it', (await heard(page), await page.ev('PL.app.cmd.ta.value')), ('magic', 'magic'))
        await key(page, 'Escape')
        await key(page, 'Tab')
        check('editor: ... with an empty line Tab goes on in the page', (await where(page) or [0, ''])[1] != 'Command', True)
    finally:
        await leave(page, 'editor')


# ---- debug --------------------------------------------------------------------------------------
async def sec_debug():
    page = await fresh()
    try:
        await page.ev(r"PL.engine.fs('write', { path: '/home/user/try1.m', data: 'function y = try1(x)\ny = x + 1;\nz = y * 2;\ny = z;\nend\n' }).then(() => PL.engine.fs('write', { path: '/home/user/try2.m', data: 'a = 1;\nb = [1 2 3];\nc = b(9);\n' })).then(() => PL.app.openFile('/home/user/try1.m')).then(() => 1)")
        await until(page, "document.activeElement.matches('.ple-ta')")
        await page.ev('PL.app.current.editor.gotoLine(3); 1')
        await silent(page, 0.3)
        await key(page, 'F12')
        check('debug: a breakpoint', await heard(page), 'Breakpoint set at line 3')
        check('debug: where the program stops', await run(page, 'try1(4)'), 'Paused in try1, line 3: z = y * 2;')
        await until(page, '!!PL.app.debug')
        check('debug: a command while it stands', (await run(page, 'y'), await where(page)), ('y = 5', ['text', 'Command, the program paused']))
        await audit(page, 'a program that stands')
        await key(page, 'F10')
        check('debug: a step: the line it comes to', await heard(page), 'Line 4: y = z;')
        await key(page, 'F5')
        check('debug: on to the end', await heard(page), 'ans = 10\nReady')
        await run(page, 'try1(4)')
        check('debug: by commands at K>>: a step, as the toolbar\'s', await run(page, 'dbstep'), 'Line 4: y = z;')
        check('debug: ... the workspace of what called it, and that there is none above', (await run(page, 'dbup'), await run(page, 'dbup')), ('The base workspace', 'This is the base workspace.'))
        check('debug: ... and back', await run(page, 'dbdown'), 'The workspace of try1, line 4')
        check('debug: ... something shown, and on to the end', await run(page, 'z, dbcont'), 'z = 10\nans = 10\nReady')
        await run(page, 'dbclear all')
        check('debug: an error of a function that says so itself', await run(page, 'try1(1, 2)'), 'Error using try1\nToo many input arguments.\nError in try1 (line 1)\nfunction y = try1(x)\n' + MORE)
        check('debug: an error in a file, with its line', await run(page, 'try2'), 'Error: Index exceeds the number of array elements. Index must not exceed 3.\nError in try2 (line 3)\nc = b(9);')
        got = await page.ev("[...document.querySelectorAll('.pl-cmd-out a')].slice(-2).map((a) => EAR.name(a))")
        check('debug: ... which is a link there, before the one that explains it', got, ['try2 (line 3)', 'Explain'])
    finally:
        await leave(page, 'debug')


# ---- figures ------------------------------------------------------------------------------------
# of the figure that came last: its picture's name and role, and what stands after it to be read
WORDS = "(() => { const w = [...PL.app.figures.wins.values()].sort((a, b) => a.fig.order - b.fig.order).pop(); w.tell(); return [w.canvas.getAttribute('role'), w.canvas.getAttribute('aria-label'), [...w.words.children].map((p) => p.textContent)]; })()"
# what draws it, the line that is said of it, and what is written of it
PICTURES = [
    ("x = 0:0.1:10; plot(x, sin(x), x, cos(x)); legend('sin', 'cos'); title('Waves'); xlabel('t'); ylabel('y');", 'Waves: 2 lines, sin and cos; t from 0 to 10, y from -1 to 1',
     ['Waves: 2 lines, sin and cos.', 'Axes: t from 0 to 10; y from -1 to 1.', 'sin: 101 points, from 0 at 0 to -0.544 at 10; lowest -0.9999 at 4.7, highest 0.9996 at 1.6.', 'cos: 101 points, from 1 at 0 to -0.8391 at 10; lowest -0.9997 at 9.4, highest 1 at 0.']),
    ("bar([3 5 2]); set(gca, 'XTickLabel', {'a', 'b', 'c'});", '1 set of bars; x: a, b and c; y from 0 to 5', ['Drawn: 1 set of bars.', 'Axes: x: a, b and c; y from 0 to 5.', 'Set of bars: a: 3, b: 5, c: 2.']),
    ("subplot(2,1,1); plot(1:10); title('One'); subplot(2,1,2); semilogy(1:5, 10.^(1:5), 'o'); title('Two');", '2 plots: One; Two',
     ['Plot 1 of 2: One: 1 line.', 'Axes: x from 1 to 10; y from 0 to 10.', 'Line: 10 points, rising from 1 at 1 to 10 at 10.', 'Plot 2 of 2: Two: 1 set of points.', 'Axes: x from 1 to 5; y from 10 to 100000, logarithmic.', 'Set of points: 5 points, x 1 to 5, y 10 to 100000.']),
    ("surf(peaks(20)); title('Peaks');", 'Peaks: 1 surface; x from 0 to 20, y from 0 to 20, z from -10 to 10',
     ['Peaks: 1 surface.', 'Axes: x from 0 to 20; y from 0 to 20; z from -10 to 10.', 'Surface: 20 by 20 points, lowest -6.361 at x 11, y 5; highest 7.556 at x 10, y 16.']),
    ("pie([1 2 3], {'x', 'y', 'z'});", '1 pie', ['Drawn: 1 pie.', 'Pie: x: 16.7 %, y: 33.3 %, z: 50 %.']),
    ("imagesc(magic(8)); colorbar", '1 image; x from 0.5 to 8.5, y from 0.5 to 8.5', ['Drawn: 1 image.', 'Axes: x from 0.5 to 8.5; y from 0.5 to 8.5.', 'Colours: from 1 to 64.', 'Image: 8 rows by 8 columns, values 1 to 64.']),
    ("contourf(peaks);", '1 set of contour lines; x from 1 to 49, y from 1 to 49', ['Drawn: 1 set of contour lines.', 'Axes: x from 1 to 49; y from 1 to 49.', 'Set of contour lines: 9 levels, -8 to 8; lowest -6.547 at x 27, y 12; highest 8.075 at x 25, y 38.']),
    ("errorbar(1:4, [2 3 1 4], [.1 .2 .1 .3]);", '1 line with error bars; x from 1 to 4, y from 0.5 to 4.5',
     ['Drawn: 1 line with error bars.', 'Axes: x from 1 to 4; y from 0.5 to 4.5.', 'Line with error bars: 2 (1.9 to 2.1) at 1, 3 (2.8 to 3.2) at 2, 1 (0.9 to 1.1) at 3, 4 (3.7 to 4.3) at 4.']),
    ("yyaxis left; plot(1:5); ylabel('left one'); yyaxis right; plot((1:5).^2); ylabel('right one')", '1 line, and 1 line against the axis on the right; x from 1 to 5, left one from 1 to 5, right one from 0 to 25',
     ['Drawn: 1 line.', 'Axes: x from 1 to 5; left one from 1 to 5.', 'Line: 5 points, rising from 1 at 1 to 5 at 5.', 'Against the axis on the right, right one from 0 to 25: 1 line.', 'Line: 5 points, rising from 1 at 1 to 25 at 5.']),
    ("plot(datetime(2024,1,1:10), 1:10); title('Days')", 'Days: 1 line; x from 1 Jan 2024 to 10 Jan 2024, y from 1 to 10', ['Days: 1 line.', 'Axes: x from 1 Jan 2024 to 10 Jan 2024; y from 1 to 10.', 'Line: 10 points, rising from 1 at 1 Jan 2024 to 10 at 10 Jan 2024.']),
    ("boxplot([1 2 3 4 20; 2 3 4 5 6]');", '2 boxes; x from 0.5 to 2.5, y from 0 to 20',
     ['Drawn: 2 boxes.', 'Axes: x from 0.5 to 2.5; y from 0 to 20.', 'Box 1: at 1, 5 values, median 3, the middle half from 1.75 to 8, whiskers from 1 to 8, 1 value beyond them.', 'Box 2: at 2, 5 values, median 4, the middle half from 2.75 to 5.25, whiskers from 2 to 6.']),
    ("spy(speye(10));", '1 matrix pattern', ['Drawn: 1 matrix pattern.', 'Matrix pattern: 10 by 10, 10 elements that are not zero.']),
    ("plot(graph([1 2 3], [2 3 1]));", '1 graph', ['Drawn: 1 graph.', 'Graph: 3 nodes, 3 edges: 1 with 2, 1 with 3, 2 with 3.']),
    ("confusionchart([5 1; 2 7]);", '1 confusion matrix', ['Drawn: 1 confusion matrix.', 'Confusion matrix: 2 rows by 2 columns, values 1 to 7.', 'Row 1: 5, 1.', 'Row 2: 2, 7.']),
]


async def sec_figures():
    HERE = "(() => { const b = document.activeElement.closest('[role=region]'); return b && EAR.name(b); })()"
    page = await fresh()
    try:
        for code, line, parts in PICTURES:
            check(f'figures: {code[:60]}', (await run(page, f'close all; figure; {code}'), await page.ev(WORDS)), (f'Figure 1: {line}', ['img', line, parts]))
        check('figures: a figure with nothing in it', (await run(page, 'close all; figure'), await page.ev(WORDS)), ('Figure 1', ['img', 'Nothing drawn', []]))
        await run(page, 'plot([1 3], [2 4])')
        check('figures: what is added to it is told, with what it had', (await run(page, "hold on; plot([1 3], [3 3], 'k--'); title('Both')"), (await page.ev(WORDS))[1:]),
              ('Figure 1: Both: 2 lines; x from 1 to 3, y from 2 to 4',
               ['Both: 2 lines; x from 1 to 3, y from 2 to 4', ['Both: 2 lines.', 'Axes: x from 1 to 3; y from 2 to 4.', 'Line 1: 2 points, rising from 2 at 1 to 4 at 3.', 'Line 2: 2 points, level at 3 from 1 to 3.']]))
        got = await page.ev("(() => { const [f] = PL.app.figures.wins.values(), w = f.el, p = f.words, r = p.getBoundingClientRect(); return [EAR.role(w), EAR.name(w), r.width <= 2 && r.height <= 2, !p.closest('[aria-hidden=true], [hidden]'), w.contains(p)]; })()")
        check('figures: its window says its name; what is written of it is in the window for the ear alone', got, ['dialog', 'Figure 1', True, True, True])
        check('figures: ... and its title is a heading, or it would be read as one with what follows it', await page.ev("(() => { const [f] = PL.app.figures.wins.values(); return [f.title.getAttribute('role'), f.title.textContent]; })()"), ['heading', 'Figure 1'])
        await audit(page, 'a figure')
        got = [await rounds(page, 'F6', 1), await rounds(page, 'shift+F6', 1)]
        check('figures: F6 goes to the one just drawn, and Shift+F6 back to the prompt', got, [[['img', 'Both: 2 lines; x from 1 to 3, y from 2 to 4']], [['text', 'Command']]])
        await page.ev('PL.app.giveKeys([...PL.app.figures.wins.values()][0]); 1')
        await key(page, 'shift+Tab')
        check('figures: from the picture Shift+Tab leads to its tools', (await where(page) or [None])[0], 'button') if page.browser != 'Safari' else None      # (there Tab goes to fields alone, unless set otherwise)
        # the property editor
        said = [await run(page, 'inspect(gca)')]
        while 'Property Editor' not in said[-1] and len(said) < 30:                  # (its contents come from the engine, once the command is done)
            said.append('\n'.join(await silent(page, 0.1)))
        check('figures: the property editor that a program opens is said, with what it shows', '\n'.join(filter(None, said)), "Ready\nProperty Editor: Axes 'Both'")
        got = [await rounds(page, 'F6', 1), await page.ev(HERE), await page.ev("document.activeElement.getAttribute('aria-selected')"), await rounds(page, 'shift+F6', 1)]
        check('figures: ... F6 goes to it, a part of the page with a name, at the object shown, and Shift+F6 back', got, [[['treeitem', "Axes 'Both'"]], 'Property Editor', 'true', [['text', 'Command']]]) or print('   ', got)
        await audit(page, 'the property editor')
        # a progress bar
        check('figures: a progress bar that begins', await run(page, "close all; w = waitbar(0.3, 'Working on it');"), 'Working on it: 30 %\nReady')
        got = [await page.ev(WORDS), await page.ev("(() => { const [f] = PL.app.figures.wins.values(); return [EAR.name(f.el), f.canvas.getAttribute('aria-valuenow')]; })()")]
        check('figures: ... is one to a screen reader too', got, [['progressbar', 'Working on it: 30 %', got[0][2]], ['Progress', '30']])
        said = await run(page, "waitbar(0.7, w, 'Nearly');")
        await until(page, "[...PL.app.figures.wins.values()][0].canvas.getAttribute('aria-valuenow') === '70'", 4)
        check('figures: ... which tells itself how it gets on', (said, (await page.ev(WORDS))[1]), ('Ready', 'Nearly: 70 %'))
        await audit(page, 'a progress bar')
    finally:
        await leave(page, 'figures')


# ---- programs -----------------------------------------------------------------------------------
TOOL = """f = figure('Name','My tool','Position',[100 100 420 300]); uicontrol('Style','text','String','Amplitude:','Position',[10 250 80 20]); uicontrol('Style','edit','String','3','Position',[100 250 60 20]);
uicontrol('Style','slider','Position',[170 250 100 20]); uicontrol('Style','text','String','Kind of wave','Position',[10 215 120 18]); uicontrol('Style','popupmenu','String',{'sine','square'},'Position',[10 190 120 22]);
r = uicontrol('Style','text','String','Result: none','Position',[10 100 200 20]); uicontrol('String','Compute','Position',[10 60 90 24],'Callback',@(o,ev) set(r,'String','Result: 42'));
m = uimenu(f,'Label','&Tools'); uimenu(m,'Label','Reset'); uimenu(m,'Label','Quiet','Checked','on');"""
APP = """g = uifigure('Name','App'); k = uiknob(g,'Position',[40 250 60 60],'Limits',[0 100],'Value',30); uilabel(g,'Text','Speed','Position',[45 330 60 22]); uiswitch(g,'Position',[200 260 45 20]); uilabel(g,'Text','Pump','Position',[205 300 60 22]);
uigauge(g,'Position',[300 230 100 100],'Value',45); uilabel(g,'Text','Pressure','Position',[320 335 80 22]); uilamp(g,'Position',[420 260 20 20],'Color',[1 0 0]); uilabel(g,'Text','Alarm','Position',[415 290 60 22]);
sp = uispinner(g,'Position',[40 180 100 22],'Value',5); uilabel(g,'Text','Count','Position',[40 205 60 20]); uieditfield(g,'numeric','Position',[200 180 100 22],'Value',7); uilabel(g,'Text','Depth (m)','Position',[200 205 80 20]);
uiimage(g,'Position',[320 100 60 60],'AltText','A pump seen from the side'); uitable(g,'Data',[1 2; 3 4],'ColumnName',{'a','b'},'ColumnEditable',[true false],'Position',[40 40 200 100]);
s2 = uispinner(g,'Position',[40 145 100 22],'Value',5,'Limits',[0 10],'Tooltip','Pumps in use'); uislider(g,'Position',[320 50 100 3],'Value',40,'Tooltip','Level');"""
PARTS_OF_APP = """[...document.querySelectorAll('.pl-ua [role], .pl-ua input, .pl-ua select, .pl-uitable input, .pl-uitable table, .pl-ua img')].filter(EAR.seen)
  .map((e) => [EAR.role(e), EAR.name(e), e.getAttribute('aria-valuetext') || (e.value ?? null)].filter((x) => x !== null && x !== ''))"""


async def sec_programs():
    page = await fresh()
    try:
        check('programs: a window of one\'s own by its name', await run(page, TOOL.replace('\n', ' ')), 'Figure 1: My tool')
        # (told as the window comes to rest, or the keyboard to it)
        await until(page, "[...document.querySelectorAll('.pl-figwin .pl-uilayer select')].every((e) => EAR.name(e))", 3)
        got = await page.ev("[...document.querySelectorAll('.pl-figwin .pl-uilayer input, .pl-figwin .pl-uilayer select')].map((e) => [EAR.role(e), EAR.name(e)])")
        check('programs: its fields have the names of the texts beside them or over them', got, [['text', 'Amplitude'], ['slider', 'Amplitude'], ['list', 'Kind of wave']])
        await audit(page, 'a program\'s window')
        await page.ev("[...document.querySelectorAll('.pl-uibtn')].find((x) => x.textContent === 'Compute').focus(); 1")
        await key(page, 'Space')
        check('programs: what a button changes in the window is said', await heard(page), 'Result: 42')
        await page.ev("document.querySelector('.pl-figmenu-top').focus(); 1")
        got = [await where(page)]
        for k in ('Down', 'Down', 'Escape'):
            await key(page, k)
            got.append(await where(page))
            if k == 'Down' and len(got) == 3:
                got.append(await page.ev("document.activeElement.getAttribute('aria-checked')"))
        check('programs: its menus by the keys', got, [['menuitem', 'Tools'], ['menuitem', 'Reset'], ['menuitemcheckbox', 'Quiet'], 'true', ['menuitem', 'Tools']])
        # the parts of an app
        await run(page, 'close all; ' + APP.replace('\n', ' '))
        await until(page, "document.querySelectorAll('.pl-ua-spin input').length === 2 && !!document.querySelector('.pl-uitable table') && EAR.name(document.querySelector('.pl-ua-spin input')) === 'Count'")
        got = await page.ev(PARTS_OF_APP)
        # (the second spinner stands under the first, not under its text)
        check('programs: knob, switch, gauge, lamp, spinner, field, picture and table, each with its name and value', got,
              [['slider', 'Speed', '30'], ['switch', 'Pump: Off'], ['img', 'Pressure: 45, on a scale from 0 to 100'], ['img', 'Alarm: red'], ['spinbutton', 'Count', '5'], ['text', 'Depth (m)', '7'], ['img', 'A pump seen from the side'],
               ['table', 'Table'], ['text', 'a, row 1', '1'], ['text', 'a, row 2', '3'], ['spinbutton', 'Pumps in use', '5'], ['slider', 'Level', '40']])
        # (Orca reads all that stands in a window as one comes to it: the numbers of a scale would run into those of the fields)
        got = await page.ev("(() => { const s = document.querySelector('.pl-ua-slider'); return [s.textContent.replace(/\\s+/g, ' ').trim() !== '', EAR.text(s)]; })()")
        check('programs: a slider has its name and its value to tell, and its scale is for the eye', got, [True, 'Level'])
        got = await page.ev("[...PL.app.figures.wins.values()].map((w) => [EAR.role(w.el), EAR.name(w.el), w.el.getAttribute('aria-describedby')])")
        check('programs: ... whose texts are said with what they name, and not once more of the window', got, [['dialog', 'App', None]])
        await audit(page, 'an app')
        await page.ev("document.querySelector('.pl-ua-knob svg').focus(); 1")
        await key(page, 'Up', 'PageUp')
        got = await until(page, "document.querySelector('.pl-ua-knob svg').getAttribute('aria-valuetext') === '41' && !EAR.busy()", 6)
        check('programs: a knob turned by the arrows and by Page Up, and the program has its value', (got, await run(page, 'k.Value')), (True, 'ans = 41'))
        out = []
        for which in ('sp', 's2'):
            field = "document.querySelectorAll('.pl-ua-spin input')[%d]" % (which == 's2')
            await page.ev(f'{field}.focus(); 1')
            await key(page, 'Up')
            await until(page, f"{field}.value === '6' && !EAR.busy()", 4)
            await page.ev(f"{field}.closest('.pl-ua-spin').querySelector('.arrows button').click()")
            await until(page, f"{field}.value === '7' && !EAR.busy()", 4)
            await asyncio.sleep(0.3)
            out.append((await page.ev(f"[{field}.value, {field}.getAttribute('aria-valuetext')]"), await run(page, f'{which}.Value')))
        check('programs: a spinner goes by the arrow keys and by its arrows, without limits and with them, and stays there', out, [(['7', '7'], 'ans = 7')] * 2)
        # boxes: the keyboard goes there, and comes back
        got = [await run(page, "close all force; msgbox('Saved in results.mat', 'Done')"), await came(page, ['button', 'OK'])]
        got += await page.ev("(() => { const d = document.activeElement.closest('[role=dialog]'); return [EAR.name(d), EAR.text(document.getElementById(d.getAttribute('aria-describedby')))]; })()")
        await audit(page, 'a message box')
        await key(page, 'Enter')
        check('programs: a message box says what it says, and Enter goes back to the prompt', (got, await came(page, ['text', 'Command'])), (['Ready', ['button', 'OK'], 'Done', 'Saved in results.mat'], ['text', 'Command']))
        await page.ev("PL.app.cmd.ta.value = \"a = questdlg('Go on?', 'Ask', 'Yes', 'No', 'Yes'); b = questdlg('And on?', 'Ask', 'Yes', 'No', 'No')\"; EAR.told.splice(0); 1")
        await key(page, 'Enter')
        box = "(() => { const d = document.activeElement.closest('[role=dialog]'); return d && [EAR.name(d), d.getAttribute('aria-modal'), EAR.text(document.getElementById(d.getAttribute('aria-describedby'))), EAR.where()[1]]; })()"
        got = [await until(page, box, 5)]
        await key(page, 'Enter')
        await until(page, "document.activeElement.textContent === 'No'", 5)
        got.append(await page.ev(box))
        await key(page, 'Enter')
        check('programs: one question after another, then the answer and the prompt', (got, await heard(page), await came(page, ['text', 'Command'])),
              ([['Ask', 'true', 'Go on?', 'Yes'], ['Ask', 'true', 'And on?', 'No']], "b = 'No'\nReady", ['text', 'Command']))
        await page.ev("PL.app.cmd.ta.value = \"c = inputdlg({'Name', 'Age'}, 'Who');\"; EAR.told.splice(0); 1")
        await key(page, 'Enter')
        got = [await came(page, ['text', 'Name'])]
        await audit(page, 'a box with fields')
        await typed(page, 'Ada')
        await key(page, 'Tab')
        got.append(await where(page))
        await typed(page, '36')
        await key(page, 'Enter')
        check('programs: a box with fields, by their names', (got, await heard(page), await came(page, ['text', 'Command']), await run(page, "[c{:}]")), ([['text', 'Name'], ['text', 'Age']], 'Ready', ['text', 'Command'], "ans = 'Ada36'"))
        await page.ev("PL.app.cmd.ta.value = \"k = listdlg('ListString', {'one', 'two', 'three'}, 'PromptString', 'Choose some')\"; EAR.told.splice(0); 1")
        await key(page, 'Enter')
        got = await came(page, ['list', 'Choose some'])
        await key(page, 'Down', 'Enter')
        check('programs: a list to choose from, by its question', (got, await heard(page)), (['list', 'Choose some'], 'k = 2\nReady'))
    finally:
        await leave(page, 'programs')


# what has the keyboard is seen, and nothing lies over it
ON_TOP = "(() => { const a = document.activeElement, r = a.getBoundingClientRect(), at = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return !!at && (a.contains(at) || at.contains(a)); })()"


# ---- designer -----------------------------------------------------------------------------------
async def sec_designer():
    page = await fresh()
    try:
        await run(page, 'appdesigner')
        check('designer: opens with the keyboard at the app\'s name', await came(page, ['text', 'App name']), ['text', 'App name'])
        check('designer: F6 goes round its parts', await rounds(page, 'F6', 3), [['button', 'Button'], ['slider', "The app's window"], ['text', 'App name']])
        await key(page, 'F6')
        await page.ev('EAR.told.splice(0); 1')
        await key(page, 'Enter')
        check('designer: a component added, and where', await heard(page), 'Button added, at 20, 418')
        got = await page.ev("(() => { const s = document.querySelector('.pl-ad select'); return [s.selectedOptions[0].textContent, [...s.options].map((o) => o.textContent)]; })()")
        check('designer: ... is the one chosen, in a list of all', got, ['Button', ["The app's window", 'Button']])
        await audit(page, 'the App Designer')
        check('designer: ... which is a part of its own for F6', await rounds(page, 'F6', 4), [['slider', "The app's window"], ['list', 'Chosen'], ['text', 'App name'], ['button', 'Button']])
        await key(page, 'F6')
        await page.ev('EAR.told.splice(0); 1')
        slider = "(() => { const c = document.activeElement; return [c.getAttribute('aria-roledescription'), ...['text', 'now', 'min', 'max'].map((k) => c.getAttribute(`aria-value${k}`))]; })()"
        got = [await page.ev(slider)]
        await key(page, 'Left', 'Down')
        got.append(await page.ev(slider))
        check('designer: the window is a slider in two directions, its value where the chosen component is', got, [['2-D slider', 'Button at 20, 418', '20', '0', '640'], ['2-D slider', 'Button at 19, 417', '19', '0', '640']]) or print('   ', got)
        check('designer: ... which is not said once more', await silent(page), [])
        await key(page, 'Delete')
        check('designer: deleted', (await heard(page), (await page.ev(slider))[1]), ('Button deleted', 'Nothing chosen'))
        # its keys, and nothing to what it covers
        await run(page, "f = fopen('behind.m', 'w'); fclose(f); edit behind.m")
        await until(page, "!!(PL.app.current && PL.app.current.title === 'behind.m')")
        await page.ev('PL.app.current.editor.focus(); 1')
        await typed(page, 'b = 1;')
        await page.ev("document.querySelector('.pl-ad-palette button').focus(); 1")
        await key(page, 'Enter')
        await heard(page)
        await page.ev("document.querySelector('.pl-ad-canvas').focus(); 1")
        await key(page, f'{page.mod}+s')
        check('designer: the key to save is for the app that is made, and not for the file in the Editor behind it', (await heard(page), await page.ev('[PL.designer.kept === PL.designer.code(), PL.app.current.dirty]')), ('MyApp.m saved', [True, True]))
        for k in ('0', 'n', 'shift+0'):
            await key(page, f'{page.mod}+{k}')
        await pressed(page, '=', 'Digit0', True)
        check('designer: ... and none goes to what it covers', (await where(page), await page.ev('PL.app.docs.filter((d) => d.editor).length')), (['slider', "The app's window"], 1))
        await key(page, 'F5')
        got = [await heard(page)]
        for k in ('F6', 'F6', 'F6', 'F6', 'F6', 'F6'):
            await key(page, k)
            got.append([(await where(page))[1], await page.ev(ON_TOP)])
        check('designer: F5 runs it, its window lies in front, and F6 comes to nothing that is covered', got,
              ['MyApp.m saved\nMyApp\nReady', ['My App', True], ['App name', True], ['Button', True], ["The app's window", True], ['Chosen', True], ['My App', True]])
        await page.ev("[...document.querySelectorAll('.pl-ad-bar button')].find((b) => b.textContent === 'Close').focus(); 1")
        await key(page, 'Enter')
        check('designer: closed, the keyboard is at the prompt again', await came(page, ['text', 'Command']), ['text', 'Command'])
    finally:
        await leave(page, 'designer')


# ---- help ---------------------------------------------------------------------------------------
async def sec_help():
    page = await fresh()
    try:
        check('help: a page of Help that has come is said', await run(page, 'doc plot'), 'Help: plot')
        await until(page, "document.querySelectorAll('canvas.pl-doc-fig').length > 0")
        got = await page.ev("[...document.querySelectorAll('canvas.pl-doc-fig')].map((c) => [EAR.role(c), EAR.name(c).startsWith('Figure 1'), / from .* to /.test(EAR.name(c))])")
        check('help: its examples\' figures in words', (len(got) > 0, all(g == ['img', True, True] for g in got)), (True, True)) or print('   ', got)
        await audit(page, 'a page with figures')
        await page.ev("[...document.querySelectorAll('.pl-help input[role=combobox]')].find(EAR.seen).focus(); EAR.told.splice(0); 1")
        check('help: the field to look for a function', await where(page), ['combobox', 'Find a function, or words in all of Help'])
        await typed(page, 'linsol')
        got = await until(page, "(() => { const w = EAR.where(); return w[2] ? w : null; })()", 6)
        check('help: ... what fits it, with what it does', (got or [0, 0, ''])[2], 'linsolve: Solve A*x = b, optionally saying what kind of matrix A is.')
        await audit(page, 'a list of functions')
        # (the page held back a little, to see that something has the keyboard while it is fetched)
        await page.ev("""(() => { const call = PL.engine.call, kept = window.KEPT = [];
          PL.engine.call = function (what, ...rest) { const go = () => call.call(this, what, ...rest); return what === 'help_text' ? new Promise((r) => setTimeout(r, 120)).then(go) : go(); };
          const look = () => { const a = document.activeElement, n = a === document.body ? 'nothing' : a.localName; if (kept[kept.length - 1] !== n) kept.push(n); if (n === 'h2') PL.engine.call = call; else requestAnimationFrame(look); };
          look(); return 1; })()""")
        await key(page, 'Enter')
        check('help: ... Enter opens it, with the keyboard at its heading', (await heard(page), await came(page, ['h2', 'linsolve'])), ('Help: linsolve', ['h2', 'linsolve']))
        check('help: ... which it goes to straight from the field', await page.ev('KEPT'), ['input', 'h2'])
        # a link of the page followed, and back by the button over it
        to = await page.ev("(() => { const a = [...document.querySelectorAll('.pl-help .pl-see a[data-help]')].find(EAR.seen); a.focus(); EAR.told.splice(0); return a.dataset.help; })()")
        await key(page, 'Enter')
        got = [(await heard(page) == f'Help: {to}', (await where(page))[0])]
        await page.ev("[...document.querySelectorAll('.pl-helpnav button')].find((b) => b.title === 'Back').focus(); 1")
        for _ in range(3):
            await key(page, 'Enter')
            got.append((await heard(page), await where(page)))
        check('help: a link goes to the heading of its page, Back keeps the keyboard, and gives it to the page where it has nothing more to do', got,
              [(True, 'h2'), ('Help: linsolve', ['button', 'Back']), ('Help: plot', ['button', 'Back']), ('Help: all functions', ['h2', 'PyLAB'])]) or print('   ', got)
        # files gone through, a program timed, a file read in
        await page.ev(r"PL.engine.fs('write', { path: '/home/user/data.csv', data: 'time,height\n1,2.5\n2,3.5\n3,4.5\n' }).then(() => PL.engine.fs('write', { path: '/home/user/try1.m', data: 'function y = try1(x)\ny = x + 1;\nz = y * 2;\ny = z;\nend\n' })).then(() => { PL.app.findFiles(); return 1; })")
        check('help: files are looked through in a field of that name', await came(page, ['text', 'Find in files']), ['text', 'Find in files'])
        await page.ev('EAR.told.splice(0); 1')
        await typed(page, 'z = y')
        await key(page, 'Enter')
        got = await heard(page)
        check('help: ... how much was found', bool(re.fullmatch(r'1 line in 1 file of \d+', got)), True) or print('   ', got)
        await audit(page, 'files looked through')
        await run(page, 'profile on; for k = 1:50, try1(k); end; profile off; profile viewer')
        await key(page, 'F6')
        got = await where(page)
        check('help: the Profiler: a row says what its columns are', bool(re.fullmatch(r'try1: 50 calls, .*, shown below', got[1])), True) or print('   ', got)
        await audit(page, 'the Profiler')
        await page.ev("document.querySelector('.pl-prof .lines tbody tr').focus(); 1")
        lines = [await where(page)]
        await key(page, 'Down')
        lines.append(await where(page))
        check('help: ... and each of its lines what it is, how often it ran, and how long', [[a, re.sub(r'(< )?[\d.]+ s:', '- s:', b)] for a, b in lines], [['tr', 'Line 2, 50 times, - s: y = x + 1;'], ['tr', 'Line 3, 50 times, - s: z = y * 2;']])
        # a program published: a page in a frame of its own, which would keep the keys to itself
        await page.ev(r"PL.engine.fs('write', { path: '/home/user/rep.m', data: '%% A report\n% What it shows, <https://example.org a link> in it.\n' + '%\n% A line of its text.\n'.repeat(60) + '%% The sum\nx = sum(1:4)\n' }).then(() => 1)")
        check('help: a program published: the page that has come is said', sorted((await run(page, "publish('rep.m');", 40)).split('\n')), ['Page: rep.html', 'Ready'])
        await key(page, 'F6')
        got = [await where(page)]
        await audit(page, 'a published page')
        await key(page, 'End')
        got.append(bool(await until(page, "document.querySelector('iframe.pl-report').contentWindow.scrollY > 200", 4)))
        await key(page, 'F6')
        got.append(await where(page))
        check('help: ... F6 goes to where its reading begins, the keys that scroll do, and F6 goes on', got, [['group', 'A report'], True, ['text', 'Command']]) or print('   ', got)
        # (Safari runs nothing at a key pressed in a frame that may have no scripts)
        if not await page.ev("'GestureEvent' in window"):
            got = []
            for k in ('F6', f'{page.mod}+0'):
                got.append(await page.ev("(() => { const f = document.querySelector('iframe.pl-report'), a = f.contentDocument.querySelector('a[href*=example]'); a.focus(); return [document.activeElement === f, a.textContent]; })()"))
                await key(page, k)
                got.append(await where(page))
            check('help: ... and at a link in it the desktop\'s keys work as anywhere', got, [[True, 'a link'], ['text', 'Command']] * 2) or print('   ', got)
        await run(page, 'profile viewer')
        await key(page, 'F6')
        await page.ev("document.querySelector('.pl-prof tr.is-sel').focus(); 1")
        got = await where(page)
        await page.ev("EAR.told.splice(0); PL.app.importFile('/home/user/data.csv'); 1")
        check('help: a file to import: what it is read as', (await heard(page), await came(page, ['text', 'Variable'])), ('Read as 3 by 2 table', ['text', 'Variable']))
        await audit(page, 'Import Data')
        await key(page, 'Escape')
        check('help: ... and Escape goes back to the Profiler', (await came(page, got))[1], got[1])
    finally:
        await leave(page, 'help')


# ---- begin --------------------------------------------------------------------------------------
async def ask(page, what):
    """Something looked for in the desktop's search, by keys; what it found first, which Enter then takes."""
    await key(page, 'mod+k')
    await typed(page, what)
    got = await until(page, "(() => { const w = EAR.where(); return w && w[2] && w[1].startsWith('Search') ? w[2] : null; })()", 6)
    await page.ev('EAR.told.splice(0); 1')
    await key(page, 'Enter')
    return got


async def tabs(page, n, combo='Tab'):
    out = []
    for _ in range(n):
        await key(page, combo)
        out.append(await where(page))
    return out


async def sec_begin():
    page = await fresh()
    try:
        await key(page, 'mod+k')
        got = await came(page, None, 0.5)
        check('begin: the search: a field with what it is for, at the first of what it begins with', got[:2], ['combobox', 'Search commands, files, functions and Help'])
        await audit(page, 'the search before anything is typed')
        await typed(page, 'plot')
        check('begin: ... what fits: what it is and what it does, and how many there are',
              (await until(page, "(EAR.where()[2] || '').startsWith('plot') ? EAR.where()[2] : null", 6), bool(re.fullmatch(r'\d+ found', await heard(page)))), ('plot, function, Lines and markers in 2-D.', True))
        await audit(page, 'the search with what it found')
        await key(page, 'Escape', 'Escape')
        check('begin: ... Escape gives the keyboard back to where it was', await came(page, ['text', 'Command']), ['text', 'Command'])
        # (how many it found is told 0.9 s after the typing, which may be now)
        got = await ask(page, 'stop the program'), [t for t in (await heard(page)).split('\n') if not re.fullmatch(r'\d+ found', t)]
        check('begin: ... what cannot be done now says why', got, ('Stop the Program, command, Ctrl+C in the Command Window, Python', ['No program is running.']))
        await key(page, 'Escape', 'Escape')

        check('begin: the start page asked for has the keyboard, at the first way to begin', (await ask(page, 'start page'), await came(page, ['button', 'New Script'])),
              ('Start Page, command, Ways to begin, the files opened last and the examples, Home › Resources', ['button', 'New Script']))
        await audit(page, 'the start page')
        got = await page.ev("[...document.querySelectorAll('.pl-start section')].map((s) => EAR.name(s) + ': ' + [...s.querySelectorAll('button')].map(EAR.name).slice(0, 3).join(' | '))")
        check('begin: ... its parts by their headings, and an example with what it is', (len(got), got[0].startswith('Begin: New Script | New Function | Open…'), bool(re.match(r'Examples: \S.{20,}', got[-1]))), (4, True, True)) or print('   ', got)

        check('begin: a function found has the keyboard at its heading', (await ask(page, 'regress'), await came(page, ['h2', 'regress'])),
              ('regress, function, Multiple linear regression: least squares of y on the columns of X.', ['h2', 'regress']))
        got = await ask(page, 'running and debugging')
        check('begin: ... and so has a subject of the guide', ((got or '').split(',')[1].strip(), (await until(page, "EAR.where() && EAR.where()[0] === 'h2' && EAR.where()[1] !== 'regress' ? EAR.where() : null", 6) or [None])[0]), ('Help', 'h2')) or print('   ', got)
        await audit(page, 'a subject of the guide')
        got = await page.ev("[...document.querySelectorAll('.pl-help button')].filter(EAR.seen).map(EAR.name).filter((n, i, all) => all.indexOf(n) !== i)")
        check('begin: ... no two buttons of it with the same name', got, [])
        await page.ev("PL.app.openHelp('find:moving average', true); 1")
        await until(page, "document.querySelectorAll('.pl-help mark').length > 3", 8)
        await audit(page, 'what is found in all of Help')
    finally:
        await leave(page, 'begin')


# ---- kept ---------------------------------------------------------------------------------------
async def sec_kept():
    page = await fresh()
    try:
        write = "PL.engine.fs('write', { path: '/home/user/%s', data: %s })"
        for n, text in (('one.m', "x = 1;\ny = 2;\n"), ('two.m', 'x = 1;\n'), ('three.m', 'x = 3;\n')):
            await page.ev(f"{write % (n, json.dumps(text))}.then(() => 1)")
        await page.ev("PL.app.openFile('/home/user/one.m').then(() => 1)")
        await came(page, ['text', 'Editor: one.m'])
        # (what is written has gone to the browser's storage before it is written over)
        await asyncio.sleep(1.5)
        await page.ev("(() => { const t = PL.app.current.editor.ta, put = (a, b, s) => { t.setSelectionRange(a, b); document.execCommand('insertText', false, s); }; t.focus(); put(0, 6, 'x = 2;'); put(t.value.length, t.value.length, 'q = 1;\\n'); return 1; })()")
        await key(page, 'mod+s')
        await until(page, "PL.engine.versions('of', { path: '/home/user/one.m' }).then((v) => v.length === 1)", 10)
        await key(page, 'shift+mod+s')
        got = await came(page, ['text', 'File'])
        check('kept: Save As: at the name', got, ['text', 'File'])
        await audit(page, 'Save As')
        await key(page, 'Escape')

        got = await ask(page, 'earlier versions')
        now = await until(page, "(() => { const w = EAR.where(); return w && w[0] === 'listbox' && w[2] && w[2].includes('next change') ? w : null; })()", 8) or await where(page)
        check('kept: earlier versions: the list of them has the keyboard, at the last', (now[:2], bool(re.match(r'Today \d\d:\d\d(:\d\d)?( [AP]M)? next change \+2 −1$', now[-1]))), (['listbox', 'Earlier versions of one.m'], True)) or print('   ', got, now)
        await audit(page, 'earlier versions')
        await page.ev('EAR.told.splice(0); 1')
        await key(page, 'F8')
        got = [await heard(page)]
        await key(page, 'F8')
        got.append(await heard(page))
        check('kept: F8 goes from difference to difference, and says each', got, ['Difference 2 of 2: line 3 put in. q = 1;', 'Difference 1 of 2: line 1 changed. x = 2;'])

        await page.ev('PL.app.cmd.focus(); 1')
        await run(page, 'delete /home/user/two.m /home/user/three.m')
        await until(page, "PL.engine.versions('deleted').then((v) => v.length === 2)", 10)
        await ask(page, 'deleted files')
        await until(page, "document.querySelectorAll('.pl-deleted tbody button').length === 2", 6)
        await audit(page, 'the deleted files')
        await page.ev("document.querySelector('.pl-deleted tbody button').focus(); 1")
        first, got = (await where(page))[1], []
        for _ in range(2):
            await key(page, 'Enter')
            got.append((await heard(page), (await where(page))[1]))
        names = [first.split()[-1], 'two.m' if first.endswith('three.m') else 'three.m']
        check('kept: a deleted file restored is said, and the keyboard is at the next, then at Close', (first, got), (f'Restore {names[0]}', [(f'{names[0]} restored', f'Restore {names[1]}'), (f'{names[1]} restored', 'Close')]))
        await key(page, 'Enter')
        await ask(page, 'files and storage')
        await until(page, "!!document.querySelector('.pl-storage button')", 6)
        await audit(page, 'Files and Storage')
        await key(page, 'Escape')
        check('kept: ... Escape gives the keyboard back', await came(page, ['text', 'Command']), ['text', 'Command'])
    finally:
        await leave(page, 'kept')


# ---- beside -------------------------------------------------------------------------------------
async def sec_beside():
    page = await fresh()
    try:
        await run(page, 'a = [1 2 3]; a(7)')
        link = (await tabs(page, 1, 'shift+Tab'))[0] if page.browser != 'Safari' else await page.ev("[...document.querySelectorAll('.pl-cmd-out a')].pop().focus() || EAR.where()")
        check('beside: from the prompt Shift+Tab comes to what explains the error', link, ['link', 'Explain'])
        await key(page, 'Enter')
        want = ['group', 'Explanation: Index exceeds the number of array elements. Index must not exceed 3.']
        check('beside: ... which opens under it, and has the keyboard', await came(page, want), want)
        await audit(page, 'an error explained')
        await key(page, 'Escape')
        check('beside: ... Escape shuts it, back at the link', await came(page, ['link', 'Explain']), ['link', 'Explain'])

        text = "a = [1 2 3];\nfprintf('a has %d\\n', numel(a));\nfigure; plot(a);\nb = a(7);\n"
        await page.ev(f"PL.engine.fs('write', {{ path: '/home/user/bad.m', data: {json.dumps(text)} }}).then(() => PL.app.openFile('/home/user/bad.m')).then(() => 1)")
        await came(page, ['text', 'Editor: bad.m'])
        check('beside: output shown beside the code is said', (await ask(page, 'output beside'), await heard(page)), ('Output Beside, command, What a program writes and draws, beside the lines that do it, Editor › Output', 'Output is shown beside the code'))
        await came(page, ['text', 'Editor: bad.m'])
        await key(page, 'F5')
        got = [await heard(page)]
        while 'Figure 1' not in got[-1] and len(got) < 10:
            got.append(await heard(page, 1))
        said = '\n'.join(filter(None, got))
        check('beside: ... a program run then is said as ever, its error and its figure too', [s for s in ('a has 3', 'Error: Index exceeds the number of array elements. Index must not exceed 3.', 'Error in bad (line 4)', 'Figure 1: 1 line; x from 1 to 3, y from 1 to 3') if s not in said], []) or print('   ', said)
        await audit(page, 'output beside the code')
        got = await page.ev("[...document.querySelectorAll('.pl-bs-pane button, .pl-bs-pane a, .pl-bs-pane [role]')].filter(EAR.seen).map(EAR.name)")
        check('beside: ... the column has the figure in words, and the way to its line and its explanation', [w for w in ('Figure 1, 1 line; x from 1 to 3, y from 1 to 3: open it in a window', 'Explain') if w not in got], []) or print('   ', got)

        await page.ev("(() => { const e = PL.app.docs.find((d) => d.title === 'bad.m').editor; e.focus(); e.ta.setSelectionRange(0, 0); EAR.told.splice(0); return 1; })()")
        await key(page, 'F2')
        check('beside: F2 at a name asks for the new one', await came(page, ['text', 'New name']), ['text', 'New name'])
        await audit(page, 'a name to be given another')
        await key(page, 'Escape')
        check('beside: ... and Escape goes back into the text', await came(page, ['text', 'Editor: bad.m']), ['text', 'Editor: bad.m'])
    finally:
        await leave(page, 'beside')


SECTIONS = {'begin': sec_begin, 'kept': sec_kept, 'beside': sec_beside, 'said': sec_said, 'keys': sec_keys, 'grid': sec_grid, 'editor': sec_editor, 'debug': sec_debug, 'figures': sec_figures, 'programs': sec_programs, 'designer': sec_designer, 'help': sec_help}


if __name__ == '__main__':
    sys.exit(asyncio.run(run_parts(SECTIONS, check)))
