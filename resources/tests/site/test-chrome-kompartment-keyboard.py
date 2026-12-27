"""Kompartment: the keyboard on the page itself.

⌘Enter runs the model and ⌘S saves it, from wherever the keyboard is and with what is being typed; what has the keyboard
has it afterwards, also where the page is drawn again under it; and text edited on the JSON tab is not lost
(kompartment/src/ui/keyboard.js, and takeIn, runNow, saveNow and the JSON tab in app.js). Pressed and typed as by a
person, on two of the bundled examples:

  - a value typed in the left panel, in a block's settings beside the page and in a control of a running app: ⌘Enter and
    Ctrl+Enter each run the model once with it, with auto-run off and on, and the keyboard stays in the box;
  - a value the box does not take is marked, and nothing is run with the one from before;
  - ⌘S and ⇧⌘S write the file with the value typed, and the command box runs with it;
  - after a run the keyboard is where it was: from everything Tab stops at beside the chart and the table, a name in the
    chart's legend among them, and from Run itself;
  - while the numbers of a run are on their way the legend keeps its names, in their order;
  - what answers to Enter does not answer to ⌘Enter: a row of the tree is not selected and nothing is put on the chart, a
    link in an equation, a nuclide of the decay chains, a part of an app, the search of the Help and the box a nuclide is
    added in stay as they are, and in a list of suggestions the text is taken as typed; a tick box, a row to choose and a
    row of two trees press the window's main button;
  - Enter in the boxes of the left panel, Information folded up, a name followed in an equation, a window closed whose
    opener has been drawn again or is gone, one opened from a button that only the pointer brings out, and buttons that go
    away with their own press leave the keyboard where the next key does something; and so does everything on the tabs Index lists, Chart and Table, each used with a key of its own;
    and a nuclide of the decay chains has it still when they are drawn for another width of the window;
  - Escape closes the panel an (i) has opened from wherever the keyboard is, and leaves the keyboard there, once it is of no
    use where it is: a row let go of and a search emptied come first; and in the search over the tree it takes off all that
    narrows the tree, as Clear does;
  - text edited on the JSON tab is run by ⌘Enter and saved by ⌘S, and where it cannot be read neither is done, which is
    said; it is there after a change made elsewhere, with that change in it, and the same place changed in both is said;
    after another model has been opened and this one brought back; and after a reload; the dates of a save are in it;
  - and the page raised nothing.

Serve the repository and start headless Chrome (the recipe is in README.md), by default on ports 8765 and 9222;
SITE_HTTP_PORT and SITE_CDP_PORT choose others. pylab/tests/webkit.py and firefox.py stand in for Chrome's port, and the
test runs in Safari's engine and in Firefox as it is. Exit status is 0 when every check passes.
"""
import json
from kompartment_driver import CTRL, IDLE, META, NOTICE, RAN, SHIFT, main

# What the page asks its workers to run, with the model it sends; and the dialog for a file, answered by the page.
SEEN = """window.__sent = []; window.__saved = [];
{ const post = Worker.prototype.postMessage;
  Worker.prototype.postMessage = function (m, ...more) {
    if (m?.type === 'run' || m?.type === 're-evaluate') window.__sent.push({ type: m.type, end: m.project?.simulation?.end_time ?? null, text: JSON.stringify(m.project ?? null) });
    return post.call(this, m, ...more); }; }
window.showSaveFilePicker = async (o) => ({ kind: 'file', name: o?.suggestedName ?? 'model.json', queryPermission: async () => 'granted', requestPermission: async () => 'granted',
  getFile: async () => new File([''], 'model.json', { lastModified: 1 }),
  createWritable: async () => { let all = ''; return { write: async (body) => { all += typeof body === 'string' ? body : await new Blob([body.data ?? body]).text(); }, close: async () => { window.__saved.push(all); } }; } });
window.__called = (a) => (!a || a === document.body ? 'nothing' : [a.tagName.toLowerCase(), a.id || a.dataset?.sim || a.dataset?.key || '',
  (a.getAttribute('aria-label') || a.labels?.[0]?.textContent || a.textContent || '').replace(/\\s+/g, ' ').trim().slice(0, 60)].filter(Boolean).join(' '));"""
ON = 'window.__called(document.activeElement)'
END = "document.querySelector('#sidebar [data-sim=\"end_time\"]')"
FRONT = "[...document.querySelectorAll('dialog[open]')].at(-1)"
ROW = "document.querySelector('#blocklist .trow[data-key=\"b:%s\"]')"
#: The list of suggestions under a box, where it is open.
LIST = "document.querySelector('.ac-pop:not([hidden])')"
TEXT = "document.querySelector('#json')"


async def opened(browser, model='biosphere.json', more='', run=False):
    page = await browser.open('?model=%s&theme=light%s' % (model, more), prelude=SEEN)
    await page.need(IDLE, 'the page is not ready')
    page.mod = META if await page.ev("/mac/i.test(navigator.userAgentData?.platform || navigator.platform)") else CTRL
    # The parts of the left panel, unfolded.
    await page.ev("document.querySelectorAll('#sidebar details').forEach((d) => { d.open = true; })")
    if run:
        await page.key('Enter', page.mod)
        await page.need(RAN, 'the model did not run')
    await page.ev('window.__sent.length = 0')
    return page


async def into(page, box, text):
    """Text typed into a box, in place of what is in it."""
    await page.click(box)
    await page.need('document.activeElement === %s' % box, 'a press on the box does not give it the keyboard')
    await page.key('a', page.mod)
    await page.type(text)


async def on(page, find):
    """The keyboard given to what the expression names, as by Tab."""
    await page.need('!!(%s)' % find, 'it is not there: %s' % find)
    await page.ev("(() => { const n = %s; n.scrollIntoView({ block: 'nearest' }); n.focus(); return true; })()" % find)
    await page.need('document.activeElement === %s' % find, 'it does not take the keyboard: %s' % find)


async def once(page, what, end=None, holds=None):
    """One run was asked for, with what was typed, and it is done; and no other after it, as the auto-run's would be."""
    came = await page.wait('window.__sent.length > 0 && %s' % RAN, 20)
    twice = await page.wait('window.__sent.length > 1', 1)
    sent = await page.ev('window.__sent.map((s) => [s.type, s.end])')
    page.check(came and not twice, '%s: the runs asked for are %s' % (what, sent))
    if sent and end is not None:
        page.check(sent[0] == ['run', end], '%s: the run is %s, and %s was typed' % (what, sent[0], end))
    if sent and holds is not None:
        page.check(await page.ev('window.__sent[0].text.includes(%s)' % json.dumps(holds)), '%s: the run has not %s in it' % (what, holds))
    await page.ev('window.__sent.length = 0')


async def none(page, what):
    """No run was asked for, a second after the key."""
    page.check(not await page.wait('window.__sent.length > 0', 1), '%s: a run was asked for: %s' % (what, await page.ev('window.__sent.map((s) => [s.type, s.end])')))
    await page.ev('window.__sent.length = 0')


async def stays(page, box, what, value=None):
    """The keyboard is in the box still, and the box as it was left."""
    page.check(await page.wait('document.activeElement === %s' % box, 3), '%s: the keyboard is on %s' % (what, await page.ev(ON)))
    if value is not None:
        page.check(await page.ev('%s.value' % box) == value, '%s: the box has %r, not %r' % (what, await page.ev('%s.value' % box), value))


# --- what is typed is run, and saved ---------------------------------------------------------------------------------------

async def runs_what_is_typed(browser):
    page = await opened(browser)
    value = 700
    for auto in (False, True):
        if auto:
            await page.click("document.querySelector('#autorun')")
            await page.wait('window.__sent.length > 0', 1)
            await page.need(IDLE, 'the auto-run does not end')
            await page.ev('window.__sent.length = 0')
        for name, mod in (('⌘Enter', META), ('Ctrl+Enter', CTRL)):
            value += 7
            what = '%s, auto-run %s' % (name, 'on' if auto else 'off')
            await into(page, END, str(value))
            await page.key('Enter', mod)
            await once(page, what, value)
            await stays(page, END, what, str(value))
    # And from the box again, with nothing typed since: it is run as it is.
    await page.key('Enter', page.mod)
    await once(page, '⌘Enter again')
    await stays(page, END, '⌘Enter again', str(value))
    await page.quiet()


async def a_value_not_taken(browser):
    page = await opened(browser, run=True)
    was = await page.ev('%s.value' % END)
    await into(page, END, 'soon')
    await page.key('Enter', page.mod)
    await none(page, 'a word for a time')
    await page.need('document.activeElement === %s' % END, 'the keyboard is on %s' % await page.ev(ON))
    page.check(await page.ev("%s.selectionStart === 0 && %s.selectionEnd === %s.value.length" % (END, END, END)), 'the box is not marked')
    # The next number typed is in the place of it, and run.
    await page.type('808')
    await page.key('Enter', page.mod)
    await once(page, 'a number after the word', 808)
    page.check(was != '808', 'the example ends at the time the test types')
    await page.quiet()


async def from_a_window(browser):
    page = await opened(browser)
    await page.click(ROW % 'geoTransit', clicks=2)
    box = "[...document.querySelectorAll('dialog.is-floating[open] input')].find((n) => (n.getAttribute('aria-label') || n.labels?.[0]?.textContent || '').trim().startsWith('Value'))"
    await page.need('!!(%s)' % box, 'the settings do not open')
    await into(page, box, '0.0003')
    await page.key('Enter', page.mod)
    await once(page, 'in the settings of a block', holds='0.0003')
    await stays(page, box, 'in the settings of a block', '0.0003')
    page.check(await page.ev("document.querySelectorAll('dialog.is-floating[open]').length") == 1, 'the settings are gone')
    await page.quiet()


async def saves_what_is_typed(browser):
    page = await opened(browser)
    for name, mods, value in (('⌘S', page.mod, 901), ('⇧⌘S', page.mod | SHIFT, 902)):
        await into(page, END, str(value))
        await page.key('s', mods)
        page.check(await page.wait('window.__saved.length === 1', 10), '%s: %d files are written' % (name, await page.ev('window.__saved.length')))
        end = await page.ev('window.__saved.length ? JSON.parse(window.__saved.at(-1)).simulation.end_time : null')
        page.check(end == value, '%s: the file has %s, and %d was typed' % (name, end, value))
        await stays(page, END, name, str(value))
        await page.ev('window.__saved.length = 0')
    await none(page, 'a save')
    await page.quiet()


async def through_the_command_box(browser):
    page = await opened(browser)
    await into(page, END, '1234')
    await page.command('Run', "!document.querySelector('.commandbox[open]')")
    await once(page, 'typed, ⌘K and Run', 1234)
    await stays(page, END, 'typed, ⌘K and Run', '1234')
    await page.quiet()


async def in_a_running_app(browser):
    page = await opened(browser, more='&tab=app')
    await page.click("[...document.querySelectorAll('#panel-app button')].find((b) => b.textContent.endsWith('Run app'))")
    box = "[...document.querySelectorAll('.app-item input')].filter((n) => /^(text|number)$/.test(n.type) && n.checkVisibility())[1]"
    await page.need('!!(%s)' % box, 'the app has no box for a number')
    await page.need(IDLE, 'the app is not ready')
    await page.wait('window.__sent.length > 0 && %s' % IDLE, 3)
    await page.ev('window.__sent.length = 0')
    was = await page.ev('%s.value' % box)
    await into(page, box, '0.00017')
    await page.key('Enter', page.mod)
    await once(page, 'in an app', holds='0.00017')
    await stays(page, box, 'in an app')
    page.check(was != await page.ev('%s.value' % box), 'the box of the app has the value from before')
    # Enter by itself reads the box too, and leaves the keyboard in it.
    await page.key('a', page.mod)
    await page.type('0.00018')
    await page.key('Enter')
    page.check(await page.wait("window.__sent.some((m) => m.text.includes('0.00018'))"), 'Enter in a box of the app does not have it read')
    await page.need(IDLE, 'the app is not ready')
    await stays(page, box, 'Enter in an app')
    page.check(await page.ev('Number(%s.value)' % box) == 0.00018, 'after Enter the box of the app has %r' % await page.ev('%s.value' % box))
    await page.quiet()


# --- after a run it is where it was ----------------------------------------------------------------------------------------

STOPS = """window.__stops = () => [...document.querySelectorAll('button, a[href], summary, input, select, textarea, [tabindex]')]
  .filter((n) => n.tabIndex >= 0 && !n.disabled && n.checkVisibility({ visibilityProperty: true }) && !n.closest('dialog'));
window.__run = async (k, mod, within) => {
  const n = window.__stops().filter((m) => m.closest(within))[k];
  if (!n) return null;
  n.focus({ preventScroll: true });
  if (document.activeElement !== n) return null;
  const was = window.__called(n), like = window.__stops().filter((m) => window.__called(m) === was).indexOf(n);
  const looks = () => JSON.stringify([...document.querySelectorAll('.tab[aria-selected=true], #blocklist .trow.is-selected, #legend .legend-line, .pick-chip')].map((m) => m.textContent));
  const page = looks();
  window.__sent.length = 0;
  n.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', [mod]: true, bubbles: true, cancelable: true }));
  const idle = () => document.querySelector('#run')?.disabled === false && !document.querySelector('#run-progress.is-on');
  for (let i = 0; i < 400 && !(window.__sent.length && idle()); i++) await new Promise((r) => setTimeout(r, 5));
  for (let i = 0; i < 3; i++) await new Promise((r) => { requestAnimationFrame(r); setTimeout(r, 60); });
  const a = document.activeElement, now = window.__called(a);
  return { was, now, runs: window.__sent.length, same: now === was && window.__stops().filter((m) => window.__called(m) === was).indexOf(a) === like, page: looks() === page };
};"""


async def _from_everywhere(page, what, least, within='body'):
    """The model run from everything Tab stops at, one after the other: one run from each, the keyboard where it was, and
    nothing selected, picked or changed on the page by the key."""
    await page.ev(STOPS + ' true')
    count = await page.ev('window.__stops().filter((n) => n.closest(%s)).length' % json.dumps(within))
    page.check(count >= least, '%s: only %d stops for Tab' % (what, count))
    lost, changed, still = [], [], []
    for k in range(count):
        got = await page.ev("window.__run(%d, %s, %s)" % (k, json.dumps('metaKey' if k % 2 else 'ctrlKey'), json.dumps(within)))
        if not got:
            continue
        if not got['same']:
            lost.append('%s, then %s' % (got['was'], got['now']))
        if not got['page']:
            changed.append(got['was'])
        if got['runs'] != 1:
            still.append('%s: %d' % (got['was'], got['runs']))
    page.check(not lost, '%s: after a run the keyboard is elsewhere: %s' % (what, '; '.join(lost[:6])))
    page.check(not changed, '%s: the key does more than run the model from: %s' % (what, '; '.join(changed[:6])))
    page.check(not still, '%s: not one run from: %s' % (what, '; '.join(still[:6])))


async def from_everywhere_on_the_chart(browser):
    page = await opened(browser, 'landscape.json', more='&tab=chart', run=True)
    await _from_everywhere(page, 'the Chart', 40)
    await page.quiet()


async def from_everywhere_on_the_table(browser):
    page = await opened(browser, 'landscape.json', more='&tab=table', run=True)
    await _from_everywhere(page, 'the Table', 40)
    # Laid out as peaks, where the heads are pressed to put the rows in order.
    await page.ev("(() => { const s = document.querySelector('#table-settings select[aria-label=\"How the table is laid out\"]'); s.value = 'peaks'; "
                  "s.dispatchEvent(new Event('change', { bubbles: true })); return true; })()")
    await page.need("document.querySelectorAll('#table-body th button').length > 2", 'the table is not laid out as peaks')
    await _from_everywhere(page, 'the peaks', 3, '#table-body')
    await page.quiet()


async def from_run_itself(browser):
    page = await opened(browser, 'landscape.json', more='&tab=chart')
    for what in ('the first run', 'the next'):
        await on(page, "document.querySelector('#run')")
        await page.key('Enter')
        await once(page, 'Enter on Run')
        page.check(await page.wait("document.activeElement === document.querySelector('#run')", 3), '%s: Run was pressed, and the keyboard is on %s' % (what, await page.ev(ON)))
    await page.quiet()


async def the_legend(browser):
    page = await opened(browser, 'landscape.json', more='&tab=chart', run=True)
    names = "[...document.querySelectorAll('#legend .legend-line')].filter((n) => !n.hidden).map((n) => n.textContent)"
    await page.need("document.querySelectorAll('#legend .legend-line').length > 3", 'the chart has no legend')
    had = await page.ev(names)
    # Every state of it that is drawn, the run's numbers there or not.
    await page.ev("(() => { window.__legends = []; new MutationObserver(() => window.__legends.push(JSON.stringify(%s))).observe(document.querySelector('#legend'), { childList: true }); return true; })()" % names)
    line = "[...document.querySelectorAll('#legend .legend-line')].find((n) => n.name === %s)" % json.dumps(had[2])
    await on(page, line)
    for _ in range(3):
        await page.key('Enter', page.mod)
        await once(page, 'a name of the legend')
        page.check(await page.ev('document.activeElement === %s' % line), 'after a run from %s of the legend the keyboard is on %s' % (had[2], await page.ev(ON)))
    drawn = await page.ev('window.__legends')
    page.check(len(drawn) >= 3, 'the legend was drawn %d times in three runs' % len(drawn))
    other = [d for d in drawn if json.loads(d) != had]
    page.check(not other, 'the legend is %s, and was %s on the way' % (had, other[:2]))
    # By itself Enter is the name's own: its line picked out.
    await page.key('Enter')
    page.check(await page.wait("%s.getAttribute('aria-pressed') === 'true'" % line, 3), 'Enter on a name does not pick its line out')
    await page.quiet()


# --- everything used with a key of its own ----------------------------------------------------------------------------------

KINDS = STOPS + """ window.__kind = (n) => window.__called(n).replace(/ field-\\d+/, '').replace(/\\d+/g, '0');
window.__there = (within) => window.__stops().filter((n) => n.closest(within) && n.type !== 'file');
window.__to = (within, kind) => { const n = window.__there(within).find((m) => window.__kind(m) === kind); if (!n) return null;
  n.scrollIntoView({ block: 'center' }); n.focus({ preventScroll: true, focusVisible: true });
  return document.activeElement === n ? n.tagName + ' ' + (n.type ?? '') : null; };
window.__other = () => { const n = document.activeElement, all = [...n.options], k = all.findIndex((o, i) => i > n.selectedIndex && !o.disabled);
  n.selectedIndex = k < 0 ? all.findIndex((o) => !o.disabled) : k; for (const t of ['input', 'change']) n.dispatchEvent(new Event(t, { bubbles: true })); return true; };
window.__another = () => { const v = document.activeElement.value.trim(), k = Number(v.replace(',', '.')); return !v ? '3' : Number.isFinite(k) ? String(k + 1) : v + 'x'; }; true"""
#: What has been opened over the page, and all edits taken back.
OVER = "!!document.querySelector('dialog[open], .menu-panel, .info-panel')"
TAKEN_BACK = """(async () => { document.activeElement?.blur?.(); const b = document.querySelector('#undo');
  for (let n = 0; n < 30 && !b.disabled; n++) { b.click(); await new Promise((r) => setTimeout(r, 5)); } return b.disabled; })()"""
FRAMES = "new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 90))))"


async def _used_by_keys(page, what, within, least, ready=None):
    """Everything Tab stops at there, one thing at a time: typed in and Enter, another choice, Space on a tick box and Enter on
    the rest. Something has the keyboard afterwards, and so it has when what was opened by it is closed with Escape."""
    tab = await page.ev("document.querySelector('.tab[aria-selected=true]').dataset.tab")
    await page.ev(KINDS)
    if ready:
        await page.ev(ready)
    used, lost = 0, []
    for kind in dict.fromkeys(await page.ev('window.__there(%s).map(window.__kind)' % json.dumps(within))):
        tag = await page.ev('window.__to(%s, %s)' % (json.dumps(within), json.dumps(kind)))
        if not tag or tag == 'INPUT color':
            continue
        used += 1
        if tag.startswith('SELECT'):
            await page.ev('window.__other()')
        elif tag in ('INPUT checkbox', 'INPUT radio'):
            await page.key(' ')
        elif tag.startswith(('INPUT', 'TEXTAREA')) and tag != 'INPUT range':
            text = await page.ev('window.__another()')
            await page.key('a', page.mod)
            await page.type(text)
            await page.key('Enter')
        else:
            await page.key('Enter')
        await page.ev(FRAMES)
        await page.need(IDLE, '%s, %s: the page does not come to rest' % (what, kind))
        if await page.ev(ON) == 'nothing':
            lost.append(kind)
        opened_it = await page.ev(OVER)
        for _ in range(4):
            if not await page.ev(OVER):
                break
            await page.key('Escape')
            await page.ev(FRAMES)
        if opened_it and await page.ev(ON) == 'nothing':
            lost.append('%s, when what it opened is closed' % kind)
        await page.need(TAKEN_BACK, 'the edits are not taken back')
        await page.tab(tab)
        if ready:
            await page.ev(ready)
    page.check(used >= least, '%s: only %d things were used' % (what, used))
    page.check(not lost, '%s: nothing has the keyboard after %s' % (what, '; '.join(lost[:8])))


async def the_index_lists_by_keys(browser):
    page = await opened(browser, more='&tab=indexlists')
    chosen = "(() => { [...document.querySelectorAll('#panel-indexlists .ix-side button')].find((b) => b.textContent.startsWith('%s')).click(); return true; })()"
    for name, least in (('Radionuclides', 25), ('Elements', 6)):
        await _used_by_keys(page, 'Index lists, ' + name, '#panel-indexlists', least, chosen % name)
    await page.quiet()


async def the_chart_and_the_table_by_keys(browser):
    page = await opened(browser, more='&tab=chart', run=True)
    await _used_by_keys(page, 'the Chart', '#panel-chart', 20)
    await page.tab('table')
    await _used_by_keys(page, 'the Table', '#panel-table', 6)
    await page.quiet()


# --- Enter is a control's own, and ⌘Enter is not ----------------------------------------------------------------------------

async def rows_and_links(browser):
    page = await opened(browser, more='&tab=chart', run=True)
    chosen = "JSON.stringify([...document.querySelectorAll('#blocklist .trow.is-selected, #blocklist .trow[aria-selected=true]')].map((r) => r.dataset.key))"
    picked = "JSON.stringify([...document.querySelectorAll('#legend .legend-item')].map((n) => n.textContent))"
    row = ROW % 'Well'
    before = [await page.ev(chosen), await page.ev(picked)]
    await on(page, row)
    await page.key('Enter', page.mod)
    await once(page, 'a row of the tree')
    page.check([await page.ev(chosen), await page.ev(picked)] == before, 'a row of the tree: selected %s, on the chart %s' % (await page.ev(chosen), await page.ev(picked)))
    await stays(page, row, 'a row of the tree')
    await page.key('Enter')
    page.check(await page.wait("%s !== %s" % (chosen, json.dumps(before[0])), 5), 'Enter on a row of the tree does not select it')
    # A name in an equation, in the Information view.
    await page.tab('build')
    await page.click(ROW % 'Dose')
    link = "[...document.querySelectorAll('#info .math-link')].find((n) => n.getAttribute('aria-label').startsWith('WellConc'))"
    shown = "document.querySelector('#info .info-name')?.textContent"
    await page.need("%s === 'Dose' && !!%s" % (shown, link), 'the equation of the dose is not shown')
    await on(page, link)
    await page.key('Enter', page.mod)
    await once(page, 'a name in an equation')
    page.check(await page.ev(shown) == 'Dose', 'a name in an equation is followed to %s' % await page.ev(shown))
    await stays(page, link, 'a name in an equation')
    await page.key('Enter')
    page.check(await page.wait("%s === 'WellConc'" % shown, 5), 'Enter on a name in an equation does not follow it')
    page.check(await page.wait("!!document.activeElement.closest('#info')", 3), 'after a name is followed the keyboard is on %s' % await page.ev(ON))
    await page.quiet()


async def lists_of_nuclides(browser):
    page = await opened(browser, 'landscape.json', more='&tab=indexlists', run=True)
    await page.click("[...document.querySelectorAll('.ix-nav-item')].find((b) => /^Radionuclides/.test(b.textContent.trim()))")
    member = "[...document.querySelectorAll('#panel-indexlists .cg [role=button]')].find((n) => n.textContent.startsWith('Tc-99'))"
    await on(page, member)
    await page.key('Enter', page.mod)
    await once(page, 'a nuclide of the decay chains')
    page.check('half-life' not in await page.ev(NOTICE), 'a nuclide of the decay chains: %r' % await page.ev(NOTICE))
    await stays(page, member, 'a nuclide of the decay chains')
    # The chains are drawn anew for the room there is.
    await page.ev('window.__was = %s; true' % member)
    await page.size(1130, 900)
    await page.need('%s !== window.__was' % member, 'the chains are not drawn for a narrower window')
    await stays(page, member, 'a nuclide of the decay chains, in a narrower window')
    # The box a nuclide is added in, with its suggestions open.
    box = "[...document.querySelectorAll('#panel-indexlists input')].find((n) => /nuclide/i.test(n.getAttribute('aria-label') ?? ''))"
    chips = "[...document.querySelectorAll('#panel-indexlists .chip')].map((c) => c.textContent.trim())"
    had = await page.ev(chips)
    await page.click(box)
    await page.type('Cs-13')
    await page.need("!!%s" % LIST, 'nothing is suggested')
    await page.key('Enter', page.mod)
    await once(page, 'the box a nuclide is added in')
    page.check(await page.ev(chips) == had, 'the box a nuclide is added in has added one: %s' % await page.ev(chips))
    await stays(page, box, 'the box a nuclide is added in', 'Cs-13')
    page.check(not await page.ev("!!%s" % LIST), 'the suggestions stay open')
    await page.quiet()


async def suggestions(browser):
    """The text is taken as typed, not as the row that is marked."""
    page = await opened(browser, run=True)
    await page.apply("m.parameters.push({ name: 'k_a', value: 2 }, { name: 'k_ab', value: 3 }); m.expressions.push({ name: 'Trial', equation: 'k_ab' })")
    await page.ev('window.__sent.length = 0')
    await page.click(ROW % 'Trial', clicks=2)
    box = "document.querySelector('dialog.is-floating[open] textarea.eq-field')"
    await page.need('!!(%s)' % box, 'the settings of the expression do not open')
    await into(page, box, '')
    await page.key('Backspace')
    await page.type('k_a')
    await page.need("document.querySelectorAll('.ac-pop [role=option]').length >= 2", 'nothing is suggested')
    await page.key('ArrowDown')
    page.check(await page.ev("document.querySelector('.ac-pop [aria-selected=true]')?.textContent.startsWith('k_ab')"), 'the row marked is %r' % await page.ev("document.querySelector('.ac-pop [aria-selected=true]')?.textContent"))
    await page.key('Enter', page.mod)
    await once(page, 'with suggestions open', holds='"equation":"k_a"')
    page.check(not await page.ev("!!%s" % LIST), 'the suggestions stay open')
    await stays(page, box, 'with suggestions open', 'k_a')
    # A pointer lying where the list opens points at nothing until it is moved.
    marked = "document.querySelector('.ac-pop:not([hidden]) [aria-selected=true] .ac-label')?.textContent"
    row = "document.querySelectorAll('.ac-pop:not([hidden]) [role=option]')[1]"
    await page.key('Backspace')
    await page.type('a')
    await page.need('!!%s' % row, 'nothing is suggested again')
    x, y = await page.at(row)
    await page.key('Escape')
    await page.need("!%s" % LIST, 'Escape leaves the suggestions open')
    await page.mouse('mouseMoved', x, y)
    await page.key('Backspace')
    await page.need("!%s" % LIST + " || %s" % row, 'the list is neither open nor shut')
    await page.key('Escape')
    await page.ev("window.__over = false; window.addEventListener('mouseover', (ev) => { if (ev.target.closest('.ac-pop')) window.__over = true; }, true)")
    await page.type('a')
    await page.need('!!%s && window.__over' % row, 'the list does not open under the pointer')
    page.check(await page.ev(marked) == 'k_a', 'a list that opens under the pointer has %s marked' % await page.ev(marked))
    await page.mouse('mouseMoved', x + 2, y)
    page.check(await page.wait("%s === 'k_ab'" % marked), 'the pointer moved over a row leaves %s marked' % await page.ev(marked))
    await page.key('Enter')
    page.check(await page.wait("%s.value === 'k_ab'" % box), 'Enter takes %r' % await page.ev(box + '.value'))
    # The box that finds lines for the chart searches as it is typed in, and is not left to be read.
    await page.key('Escape')
    await page.need("!document.querySelector('dialog[open]')", 'the settings do not close')
    await page.tab('chart')
    await page.click("[...document.querySelectorAll('#panel-chart button')].find((b) => b.textContent.trim() === 'Find lines…')")
    find = "document.querySelector('#pick-search')"
    await page.click(find)
    await page.type('We')
    await page.need('!!%s' % LIST, 'no block is suggested')
    await page.key('Enter', page.mod)
    await once(page, 'the box that finds lines')
    page.check(not await page.ev("!!%s" % LIST), 'the suggestions of the box that finds lines stay open')
    await stays(page, find, 'the box that finds lines', 'We')
    await page.quiet()


async def the_app_and_the_help(browser):
    page = await opened(browser, more='&tab=app', run=True)
    part = "document.querySelector('.appd-item[data-id=c7]')"
    await on(page, part)
    await page.key('Enter', page.mod)
    await once(page, 'a part of an app')
    await stays(page, part, 'a part of an app')
    await page.key('Enter')
    page.check(await page.wait("!!document.activeElement.closest('.appd-props')", 5), 'Enter on a part of an app leaves the keyboard on %s' % await page.ev(ON))
    await page.tab('help')
    box = "document.querySelector('.help-search')"
    await page.need("document.querySelectorAll('#panel-help h2').length > 5", 'the Guide is not there')
    await page.click(box)
    await page.type('tornado')
    await page.need("document.querySelectorAll('#panel-help mark, #panel-help .help-hit').length > 0 || /\\d/.test(document.querySelector('#panel-help .help-count')?.textContent ?? '')", 'nothing is found')
    down = "[...document.querySelectorAll('#panel-help, #panel-help *')].filter((n) => n.scrollTop > 0).map((n) => n.scrollTop)"
    was = await page.ev(down)
    await page.key('Enter', page.mod)
    await once(page, 'the search of the Help')
    page.check(await page.ev(down) == was, 'the search of the Help goes to what it found')
    await stays(page, box, 'the search of the Help', 'tornado')
    # A link: the key is not the browser's there, which would open it beside this page, and it is not followed.
    link = "[...document.querySelectorAll('#panel-help .help-doc a')].find((a) => a.textContent === 'the command box')"
    await on(page, link)
    was = await page.ev(down)
    await page.key('Enter', page.mod)
    await once(page, 'a link in the Help')
    page.check(await page.ev(down) == was, 'a link in the Help is followed')
    await stays(page, link, 'a link in the Help')
    await page.quiet()


#: A file to take blocks from.
DONOR = json.dumps({'name': 'Donor', 'simulation': {'start_time': 0, 'end_time': 10, 'output_points': 5, 'spacing': 'linear', 'rtol': 1e-6, 'abstol': 1e-9},
                    'parameters': [{'name': 'k_%d' % k, 'value': k} for k in range(9)], 'compartments': [{'name': 'Donated', 'initial': 0}]})


async def in_windows(browser):
    """The key is the window's main button, and the model behind it is not run."""
    page = await opened(browser, run=True)
    # Two trees: Done.
    await page.command('Endpoints…', "!document.querySelector('.commandbox[open]') && !!(%s)?.querySelector('[role=treeitem]')" % FRONT)
    row = "(%s).querySelector('[role=tree] [tabindex=\"0\"]')" % FRONT
    await on(page, row)
    await page.key('Enter', page.mod)
    page.check(await page.wait("!document.querySelector('dialog[open]')", 5), 'from a row of two trees Done is not pressed')
    await none(page, 'from a row of two trees')
    # A list to choose from: Add, with what is ticked and not the row the keyboard is on.
    await page.command('Optimise…', "!document.querySelector('.commandbox[open]') && !!(%s)?.querySelector('.opt-list')" % FRONT)
    await page.click("[...document.querySelectorAll('dialog[open] button')].find((b) => b.textContent === 'Add parameters…')")
    rows = "[...(%s).querySelectorAll('.pick-row input')]" % FRONT
    await page.need('%s.length > 3' % rows, 'there is no list to choose from')
    await on(page, rows + '[0]')
    await page.key(' ')
    await page.key('ArrowDown')
    page.check(await page.ev('%s[0].checked && document.activeElement === %s[1]' % (rows, rows)), 'the second row has not the keyboard, with the first ticked')
    await page.key('Enter', page.mod)
    page.check(await page.wait("document.querySelectorAll('dialog[open]').length === 1", 5), 'from a row to choose Add is not pressed')
    page.check(await page.wait("document.querySelectorAll('dialog[open] .opt-space').length === 1", 5), 'what is added is %d rows' % await page.ev("document.querySelectorAll('dialog[open] .opt-space').length"))
    await none(page, 'from a row to choose')
    await page.quiet()


async def a_tick_in_a_window(browser):
    page = await opened(browser, 'four-compartment.json', run=True)
    await page.click("document.querySelector('#import')")
    await page.need("!!document.querySelector('#file-picker')", 'the box for the file is not there')
    await page.ev("(() => { const to = new DataTransfer(); to.items.add(new File([%s], 'donor.json', { type: 'application/json' })); const box = document.querySelector('#file-picker'); "
                  "box.files = to.files; box.dispatchEvent(new Event('change', { bubbles: true })); return true; })()" % json.dumps(DONOR))
    press = "[...document.querySelectorAll('dialog[open] button')].find((b) => b.textContent.trim() === 'Import blocks…')"
    await page.need('!!(%s)' % press, 'what the file holds is not shown')
    await page.click(press)
    box = "[...document.querySelectorAll('dialog[open] .imp-row')].find((r) => r.title.startsWith('k_3')).querySelector('input')"
    await page.need("!!document.querySelector('dialog[open] .imp-tree')", 'the import does not open')
    await on(page, box)
    await page.need("%s.checked && document.querySelector('dialog[open] .imp-foot .primary').disabled === false" % box, 'there is nothing to import')
    await page.key('Enter', page.mod)
    page.check(await page.wait("!document.querySelector('.imp-tree')", 5), 'from a tick box Import is not pressed')
    await none(page, 'from a tick box in a window')
    page.check(await page.wait("!!(%s)" % (ROW % 'k_3'), 5), 'the parameter ticked is not in the model')
    await page.quiet()


# --- drawn again, closed, and gone -----------------------------------------------------------------------------------------

async def boxes_drawn_again(browser):
    page = await opened(browser)
    await into(page, END, '640')
    await page.key('Enter')
    await stays(page, END, 'Enter in the left panel', '640')
    await page.key('a', page.mod)
    await page.type('641')
    await page.key('Enter', SHIFT)
    await page.key('Enter')
    await stays(page, END, 'Enter once more', '641')
    # What the model is called, and by whom it is.
    for box, text in (("document.querySelector('#model-name')", 'Another'), ("document.querySelector('#model-author')", 'Somebody')):
        await into(page, box, text)
        await page.key('Enter')
        await stays(page, box, 'Enter in the box for %s' % text, text)
    page.check(await page.wait("/^Another/.test(document.title)", 3), 'the name typed is not the model\'s')
    # Information folded up and out with the keyboard.
    await page.click(ROW % 'Dose')
    head = "document.querySelector('#info summary')"
    await on(page, head)
    for open_ in ('false', 'true'):
        await page.key('Enter')
        await page.need("String(document.querySelector('#info details').open) === '%s'" % open_, 'the heading does not fold')
        await stays(page, head, 'Information folded')
    # Folded by the page itself, with the keyboard there.
    await page.ev("(() => { window.__head = %s; document.querySelector('#info details').open = false; return true; })()" % head)
    await page.need("!window.__head.isConnected", 'the heading is not drawn again')
    await stays(page, head, 'Information folded by the page')
    await page.quiet()


async def a_window_closed(browser):
    """Opened from a block on the diagram, which is drawn again by what is changed in it."""
    page = await opened(browser)
    node = "document.querySelector('.graph-nodes .gnode[data-name=Well]')"
    await on(page, node)
    await page.ev("%s.__first = true" % node)
    await page.key('Enter')
    box = "document.querySelector('dialog.is-floating[open] textarea[aria-label^=\"Initial\"], dialog.is-floating[open] .eq-field')"
    await page.need('!!(%s)' % box, 'the settings do not open')
    await into(page, box, '180')
    await page.key('Enter')
    await stays(page, box, 'a value in the settings', '180')
    page.check(await page.ev("!%s.__first" % node), 'the block is not drawn again')
    await page.key('Escape')
    await page.need("!document.querySelector('dialog[open]')", 'the settings do not close')
    await stays(page, node, 'the settings closed')
    # From a block that something else has the selection after: the diagram has the keyboard, and the arrow keys move the group.
    root, group = "document.querySelector('.graph-svg')", "document.querySelector('.graph-svg .ggroup.is-selected')"
    await page.click(node)
    await page.key('g', page.mod)
    await page.need("!!document.querySelector('dialog.ask[open]')", 'no name is asked for')
    await page.key('Enter')
    await page.need("!document.querySelector('dialog[open]') && !!%s" % group, 'no group is made')
    await stays(page, root, 'a group made')
    place = "(() => { const r = %s?.getBoundingClientRect(); return r ? r.x : null; })()" % group
    was = await page.ev(place)
    await page.key('ArrowRight')
    page.check(was is not None and await page.wait('%s > %s' % (place, was), 3), 'an arrow key does not move the group made: %s, and %s' % (was, await page.ev(place)))
    await page.key('z', page.mod)
    await page.key('z', page.mod)
    page.check(await page.wait("!document.querySelector('.graph-svg .ggroup')", 3), 'the group is not taken back')
    await stays(page, root, 'the group taken back')
    await page.quiet()


async def from_a_button_of_a_row(browser):
    """The star of an endpoint is out while the pointer is on its row, and Tab passes it: what is opened from it has the row to go back to."""
    page = await opened(browser, run=True)
    await page.tab('chart')
    star, item = (ROW % 'Leaching') + ".querySelector('.tstar')", "[...document.querySelectorAll('.menu-panel .menu-item')].find((b) => b.textContent.startsWith('%s'))"
    for way in ('nothing done meanwhile', 'the model run meanwhile'):
        await page.need("!!%s && %s" % (star, IDLE), 'the row has no star')
        # Along the row to its star, over which the list's own bar can lie for a moment.
        await page.mouse('mouseMoved', *await page.ev("(() => { const r = %s.getBoundingClientRect(); return [r.x + r.width / 3, r.y + r.height / 2]; })()" % (ROW % 'Leaching')))
        await page.click(star, button='right')
        await page.need('!!%s' % (item % 'Put in group'), 'the row has no menu')
        await page.click(item % 'Put in group')
        await page.need('!!%s' % (item % 'a new group'), 'there is no list of groups')
        if way.startswith('the model'):
            await page.ev('window.__sent.length = 0')
            await page.key('Enter', page.mod)
            await page.need("window.__sent.length && %s" % IDLE, 'the model is not run from the menu')
        await page.click(item % 'a new group')
        await page.need("!!document.querySelector('dialog.ask[open]')", 'no name is asked for')
        await page.key('Enter')
        await page.need("!document.querySelector('dialog[open]')", 'the question does not go away')
        page.check(await page.wait("!!document.activeElement.closest('#blocklist .trow')", 3), 'a group named from the star of a row, %s: the keyboard is on %s' % (way, await page.ev(ON)))
        was = await page.ev(ON)
        await page.key('ArrowDown')
        page.check(await page.wait("!!document.activeElement.closest('#blocklist .trow') && %s !== %s" % (ON, json.dumps(was)), 3), 'there, %s: an arrow key goes nowhere from %s' % (way, was))
        await page.key('z', page.mod)
        await page.need('!!%s' % star, 'the group is not taken back')
    await page.quiet()


async def the_panel_beside(browser):
    """What an (i) opens beside the page is closed by Escape wherever the keyboard is, and the keyboard stays there."""
    page = await opened(browser)
    about, panel = "document.querySelector('[data-info=\"sim:end_time\"]')", "!!document.querySelector('.info-panel')"

    async def shown():
        if not await page.ev(panel):
            await page.click(about)
            await page.need(panel, 'the panel does not open')

    async def closes(what, box, first=None, value=None):
        """The key pressed where the keyboard is: `first` is what it does there before it is the panel's."""
        if first:
            await page.key('Escape')
            page.check(await page.wait(first, 3) and await page.ev(panel), '%s: the first press does not do what it is for there, or closes the panel' % what)
        await page.key('Escape')
        page.check(await page.wait('!(%s)' % panel, 3), '%s: Escape does not close the panel' % what)
        await stays(page, box, what, value)

    await shown()
    await page.key('Escape')
    page.check(await page.wait('!(%s)' % panel, 3), 'Escape in the panel does not close it')
    await stays(page, about, 'closed from the panel itself')
    await shown()
    await on(page, "document.querySelector('#save')")
    await closes('a button', "document.querySelector('#save')")
    await shown()
    await into(page, END, '88')
    await closes('a box being typed in', END, value='88')
    await into(page, END, '10000')
    await page.key('Tab')
    await shown()
    await page.click(ROW % 'geoTransit')
    row = "document.querySelector('#blocklist .trow[tabindex=\"0\"]')"
    await closes('a row of the tree that is selected', row, first="!document.querySelector('#blocklist .trow.is-selected')")
    await shown()
    search = "document.querySelector('#search-name')"
    await into(page, search, 'geo')
    await closes('the search over the tree', search, first='%s.value === ""' % search, value='')
    # Drawn again with the model, the panel keeps the keyboard where it was in it.
    await into(page, END, '9000')
    await page.key('Tab')
    more = "document.querySelector('.info-panel .info-panel-more')"
    await page.click("document.querySelector('[data-info=\"panel:simulation\"]')")
    await on(page, more)
    await page.ev('(%s.__first = true)' % more)
    await page.key('z', page.mod)
    page.check(await page.wait("!%s.__first && %s.value === '10000'" % (more, END), 3), 'the edit is not taken back, or the panel is not drawn again')
    await stays(page, more, 'an edit taken back from the panel')
    await page.quiet()


async def the_search_cleared(browser):
    """All that narrows the tree goes with Escape in the box over it, as it does with Clear: what is typed, the kinds, the
    answer to a question and what a sample holds."""
    page = await opened(browser, run=True)
    await page.command('Probabilistic', "document.querySelector('dialog[open] .prob-summary')")
    await page.key('a', page.mod)
    await page.type('20')
    await page.key('Enter')
    await page.need("!document.querySelector('dialog[open]') && %s && /realisations in/.test(%s)" % (IDLE, NOTICE), 'there is no sample')
    rows = "[...document.querySelectorAll('#blocklist .trow')].map((r) => r.dataset.key).join()"
    narrows = "[...document.querySelectorAll('#search .search-chip.is-on, #search .search-pin-what')].map((n) => n.textContent.trim())"
    box, chip = "document.querySelector('#search-name')", "document.querySelector('#search [data-chip%s]')"
    # The block that the question is asked about.
    await page.click(ROW % 'leachRate')
    whole = await page.ev(rows)
    await page.click(chip % '=toggle')
    for how in ('Escape', 'Clear'):
        await page.click(chip % '=ask')
        await page.need("!!document.querySelector('dialog[open] .q-which')", 'the question is not asked')
        await page.key('Enter', page.mod)
        await page.need("!document.querySelector('dialog[open]') && !!document.querySelector('#search .search-pin-what')", 'the answer is not kept over the tree')
        await page.click(chip % '=sample')
        await page.click(chip % 'value=parameter')
        await into(page, box, 'e')
        on_now = await page.ev(narrows)
        page.check(len(on_now) == 4 and await page.ev(rows) != whole, 'the tree is not narrowed by all four: %s' % on_now)
        if how == 'Escape':
            await page.key('Escape')
        else:
            await page.click("document.querySelector('#search .search-clear')")
        page.check(await page.wait("%s === %s" % (rows, json.dumps(whole)), 3), '%s does not bring back the whole tree' % how)
        left = [await page.ev(box + '.value')] + await page.ev(narrows)
        page.check(left == [''], 'after %s the tree is narrowed by %s' % (how, left))
        if how == 'Escape':
            await stays(page, box, 'the search given up', '')
    await page.quiet()


async def buttons_that_go(browser):
    page = await opened(browser)
    undo, redo = "document.querySelector('#undo')", "document.querySelector('#redo')"
    await into(page, END, '640')
    await page.key('Enter')
    await page.need('!%s.disabled' % undo, 'there is nothing to take back')
    await on(page, undo)
    await page.key('Enter')
    await page.need('%s.disabled' % undo, 'the step is not taken back')
    await stays(page, redo, 'the last step taken back')
    await page.key('Enter')
    await page.need('%s.disabled' % redo, 'the step is not put back')
    await stays(page, undo, 'the last step put back')
    # Another model: what was on the page is put aside, and the line about it dismissed.
    await page.pick('four-compartment.json')
    line = "[...document.querySelectorAll('#aside-offer button')].find((b) => b.textContent.trim() === '%s')"
    await page.need('!!(%s)' % (line % 'Dismiss'), 'the model with changes is not put aside')
    await on(page, line % 'Dismiss')
    await page.key('Enter')
    await page.need("document.querySelector('#aside-offer').hidden", 'the line does not go away')
    page.check(await page.wait("%s !== 'nothing'" % ON, 3), 'after Dismiss nothing has the keyboard')
    await page.quiet()


# --- the text of the model, on the JSON tab ---------------------------------------------------------------------------------

SAYS = "document.querySelector('#json-check').textContent"
WRONG = "document.querySelector('#error').textContent"
DOT = "document.querySelector('.tab[data-tab=model]').classList.contains('has-news')"
APPLY = "document.querySelector('#apply')"
DROP = "[...document.querySelectorAll('#json-check button')].find((b) => b.textContent === 'Drop the edit')"


async def the_text(browser, **more):
    page = await opened(browser, more='&tab=model', **more)
    await page.need("(%s?.value.length ?? 0) > 100" % TEXT, 'the text of the model is not there')
    return page


async def write(page, note):
    """A line typed into the text, before the name of the model."""
    await page.ev("(() => { const t = %s; t.focus(); const at = t.value.indexOf('\"name\"'); t.setSelectionRange(at, at); return true; })()" % TEXT)
    await page.type('"author_note": "%s", ' % note)
    await page.need("%s.value.includes(%s) && !%s.disabled" % (TEXT, json.dumps(note), APPLY), 'the text is not typed')


async def rewrite(page, key, value):
    """A number in the text, typed over."""
    await page.ev("(() => { const t = %s; t.focus(); const at = t.value.indexOf('\"%s\": ') + %d; t.setSelectionRange(at, at + /^[\\d.e+-]+/.exec(t.value.slice(at))[0].length); return true; })()" % (TEXT, key, len(key) + 4))
    await page.type(str(value))


async def text_run_and_saved(browser):
    page = await the_text(browser, run=True)
    await rewrite(page, 'end_time', 720)
    page.check(await page.wait('!%s.disabled' % APPLY, 3), 'Apply is not offered with an edit in the text')
    await page.key('Enter', page.mod)
    await once(page, 'the text, ⌘Enter', 720)
    page.check(await page.ev('%s.disabled' % APPLY), 'the text is run and Apply still offered')
    await stays(page, TEXT, 'the text, ⌘Enter')
    page.check(await page.ev("%s.value.slice(%s.selectionStart - 3, %s.selectionStart)" % (TEXT, TEXT, TEXT)) == '720', 'the caret is not where the number was typed')
    await rewrite(page, 'end_time', 730)
    await page.key('s', page.mod)
    page.check(await page.wait('window.__saved.length === 1', 10) and await page.ev('JSON.parse(window.__saved[0]).simulation.end_time') == 730, 'the text, ⌘S: the file has not what was typed')
    await stays(page, TEXT, 'the text, ⌘S')
    await none(page, 'a save')
    # What cannot be read is neither run nor saved, and that is said.
    await page.ev('window.__saved.length = 0')
    await rewrite(page, 'end_time', '7e')
    await page.key('Enter', page.mod)
    page.check(await page.wait("/line \\d+.*Nothing was run/s.test(%s)" % WRONG, 5), 'text that cannot be read, ⌘Enter: %r' % await page.ev(WRONG))
    await none(page, 'text that cannot be read')
    await page.key('s', page.mod)
    page.check(await page.wait("/line \\d+.*Nothing was saved/s.test(%s)" % WRONG, 5), 'text that cannot be read, ⌘S: %r' % await page.ev(WRONG))
    page.check(await page.ev('window.__saved.length') == 0, 'text that cannot be read: a file is written')
    await stays(page, TEXT, 'text that cannot be read')
    await page.quiet()


async def text_and_changes_elsewhere(browser):
    page = await the_text(browser)
    await write(page, 'typed here')
    await into(page, END, '777')
    await page.key('Tab')
    page.check(await page.wait("%s.value.includes('typed here') && /\"end_time\": 777\\b/.test(%s.value)" % (TEXT, TEXT), 5), 'a change made in the left panel is not in the text beside the edit')
    page.check(await page.ev('!%s.disabled' % APPLY) and not await page.ev(DOT), 'the edit is not offered any more')
    # On another tab, where the JSON tab has a dot, and saved from there: the file is without the edit, which is said.
    await page.tab('build')
    page.check(await page.ev(DOT), 'the JSON tab has no dot')
    page.check(await page.ev("document.querySelector('.tab[data-tab=model]').getAttribute('aria-label')") == 'JSON, with an edit that is not applied', 'the tab is called %r' % await page.ev("document.querySelector('.tab[data-tab=model]').getAttribute('aria-label')"))
    await page.key('s', page.mod)
    await page.need('window.__saved.length === 1', 'nothing is saved')
    page.check(not await page.ev("window.__saved[0].includes('typed here')"), 'the file has the edit that is not applied')
    page.check(await page.wait('/JSON/.test(%s)' % NOTICE, 5), 'it is not said that the edit is not in the file: %r' % await page.ev(NOTICE))
    await page.tab('model')
    page.check(await page.ev("%s.value.includes('typed here')" % TEXT), 'the edit is gone after another tab')
    # Dropped.
    await page.click(DROP)
    page.check(await page.wait("!%s.value.includes('typed here') && %s.disabled" % (TEXT, APPLY), 5), 'the edit is not dropped')
    page.check(await page.ev("/\"end_time\": 777\\b/.test(%s.value)" % TEXT), 'the change made elsewhere went with the edit')
    await page.tab('build')
    page.check(not await page.ev(DOT), 'the JSON tab has a dot with nothing typed')
    await page.quiet()


async def the_same_place(browser):
    page = await the_text(browser, run=True)
    await rewrite(page, 'end_time', 555)
    await into(page, END, '666')
    await page.key('Tab')
    page.check(await page.wait("/The same place in the model has been changed/.test(%s)" % SAYS, 5), 'two changes of one place: %r' % await page.ev(SAYS))
    page.check(await page.ev("/\"end_time\": 555\\b/.test(%s.value)" % TEXT), 'what was typed in the text is not there')
    await page.ev('window.__sent.length = 0')
    # From the text neither is done; from elsewhere the model is run as it is.
    await page.ev('%s.focus()' % TEXT)
    await page.key('Enter', page.mod)
    page.check(await page.wait("/The same place[^]*Nothing was run/.test(%s)" % NOTICE, 5), '⌘Enter in the text: %r' % await page.ev(NOTICE))
    await none(page, 'the same place in both')
    await page.key('s', page.mod)
    page.check(await page.wait("/The same place[^]*Nothing was saved/.test(%s)" % NOTICE, 5) and await page.ev('window.__saved.length') == 0, '⌘S in the text: %r' % await page.ev(NOTICE))
    await page.click(END)
    await page.key('Enter', page.mod)
    await once(page, 'from the left panel', 666)
    # Apply has the text's.
    await page.click(APPLY)
    page.check(await page.wait("%s.value === '555' && %s.disabled" % (END, APPLY), 5), 'Apply does not put the text in: the end is %s' % await page.ev('%s.value' % END))
    await page.quiet()


async def dates_of_a_save(browser):
    page = await the_text(browser)
    dates = "['created', 'saved'].map((k) => new RegExp('\"' + k + '\": \"([^\"]+)\"').exec(%s.value)?.[1] ?? null)" % TEXT
    await page.ev('%s.focus()' % TEXT)
    await page.key('s', page.mod)
    await page.need('window.__saved.length === 1', 'nothing is saved')
    page.check(await page.wait("(%s).every(Boolean)" % dates, 5), 'the dates of the save are not in the text: %s' % await page.ev(dates))
    was = await page.ev(dates)
    await write(page, 'after the save')
    page.check('changed since' not in await page.ev(SAYS), 'after a save: %r' % await page.ev(SAYS))
    await page.key('Enter', page.mod)
    await once(page, 'after a save')
    page.check(await page.ev("%s.disabled && %s.value.includes('after the save')" % (APPLY, TEXT)), 'the text is not taken')
    page.check(await page.ev(dates) == was, 'the dates are %s, and were %s' % (await page.ev(dates), was))
    await page.quiet()


async def text_put_aside(browser):
    page = await the_text(browser)
    await write(page, 'typed and left')
    await page.pick('four-compartment.json')
    back = "[...document.querySelectorAll('#aside-offer button')].find((b) => /back/i.test(b.textContent))"
    await page.need('!!(%s)' % back, 'a model with an edit in its text is not put aside')
    page.check(await page.wait("!%s.value.includes('typed and left')" % TEXT, 5), 'the edit is in the text of another model')
    await page.click(back)
    page.check(await page.wait("%s.value.includes('typed and left') && !%s.disabled" % (TEXT, APPLY), 10), 'the edit does not come back with its model')
    await page.quiet()


async def text_after_a_reload(browser):
    page = await the_text(browser)
    await write(page, 'typed and left')
    restore = "[...document.querySelectorAll('#draft-offer button')].find((b) => b.textContent.trim() === 'Restore')"
    # Written down a little after the typing stops; asked for by coming back until it is there.
    for _ in range(4):
        await page.reload()
        if await page.wait('!!(%s)' % restore, 4):
            break
        await page.need("(%s?.value.length ?? 0) > 100" % TEXT, 'the text is not there')
        await write(page, 'typed and left')
    await page.need('!!(%s)' % restore, 'nothing is offered after a reload')
    await page.click(restore)
    await page.need("document.querySelector('#draft-offer').hidden", 'the offer stays')
    await page.tab('build')
    page.check(await page.wait(DOT, 5), 'the JSON tab has no dot when its edit has come back')
    await page.tab('model')
    page.check(await page.wait("%s.value.includes('typed and left') && !%s.disabled" % (TEXT, APPLY), 10), 'the edit does not come back with the draft')
    await page.quiet()


main(runs_what_is_typed, a_value_not_taken, from_a_window, saves_what_is_typed, through_the_command_box, in_a_running_app,
     from_everywhere_on_the_chart, from_everywhere_on_the_table, from_run_itself, the_legend, the_index_lists_by_keys,
     the_chart_and_the_table_by_keys, rows_and_links, lists_of_nuclides,
     suggestions, the_app_and_the_help, in_windows, a_tick_in_a_window, boxes_drawn_again, a_window_closed, from_a_button_of_a_row, the_panel_beside,
     the_search_cleared, buttons_that_go, text_run_and_saved, text_and_changes_elsewhere, the_same_place, dates_of_a_save, text_put_aside, text_after_a_reload)
