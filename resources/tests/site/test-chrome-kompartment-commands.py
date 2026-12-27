"""Kompartment: everything that can be asked of a model in one menu, and everything the tool does by name.

The rules are in kompartment/test/commands.js: which analysis waits for what, and what a word finds. This is what the
page makes of them (kompartment/src/ui/analyses.js, commands.js, commandbox.js and app.js), with real presses and keys:

  - Analyse beside Run lists every analysis; before a run the first ones are grey with the reason under them or, for a
    whole group, under its heading; after a run they open, and after an edit the check of the run waits again; a second
    press shuts the menu, its last item says what each of them answers, and the Simulation section has the same menu;
  - \u2318K opens the command box, from the page and from a field, but not over a window that has to be answered nor in an
    app that is running; the keyboard is in its line and nothing is marked, so that \u2318K and Enter do nothing;
  - typing finds: arrows, Page Down and the ends, Enter does it, Esc and \u2318K shut the box, and a press on a row does it too;
    a whole sentence finds what is meant, and where nothing has every word the nearest are listed and said to be that;
  - a setting puts the keyboard in its box, in the advanced ones too; a block is selected and brought to the middle, in
    whichever sub-system it is; a sub-system is opened; an analysis, a tab, an example, a switch, a block to add;
  - what cannot be done is there, grey, with its reason, and Enter on it does nothing; what waits for a run to be over can
    be done as soon as it is, in the box that is open; what was done last is listed first, in the next window too;
  - what is selected is copied, cut, pasted and deleted by name; a cut is waited with until it is pasted, and one made in a
    model that is left is called off with it;
  - a question about the model is asked from there as well, and its answer is on show though the panel it is shown in was
    folded away; and the model's app is run, which Escape leaves for the tab it is laid out on;
  - a section of the Help is gone to, and what no name has is looked for in all of the Help;
  - in the site's own page the box is under its header, and the theme and the full window are the page's; on a phone the
    box is whole, what an analysis waits for can be read, and the button is under a finger.

Serve the repository and start headless Chrome (the recipe is in README.md), by default on ports 8765 and 9222;
SITE_HTTP_PORT and SITE_CDP_PORT choose others. Exit status is 0 when every check passes.
"""
import json
from kompartment_driver import CTRL, IDLE, META, RAN, SITE, main
from kompartment_files import GATES, at, let, shut

MENU = "document.querySelector('.menu-panel:popover-open, .menu-panel')"
OPEN = "document.querySelector('dialog[open].commandbox')"
WINDOW = "document.querySelector('dialog[open]')"
LINE = "document.querySelector('.cmd-box')"
ROWS = "[...document.querySelectorAll('.cmd-row')].map((r) => r.querySelector('.cmd-label').firstChild ? [...r.querySelector('.cmd-label').childNodes].filter((n) => !n.classList?.contains('cmd-state')).map((n) => n.textContent).join('') : '')"
MARKED = "(() => { const r = document.querySelector('.cmd-row[aria-selected=\"true\"]'); return r ? [...r.querySelector('.cmd-label').childNodes].filter((n) => !n.classList?.contains('cmd-state')).map((n) => n.textContent).join('') : null; })()"
WHY = "document.querySelector('.cmd-row[aria-selected=\"true\"] .cmd-what')?.textContent ?? ''"
SELECTED = "(document.querySelector('.graph-host .gnode.is-selected')?.dataset.name ?? null)"
TAB = "document.querySelector('.tab[aria-selected=\"true\"]').dataset.tab"


def item(label):
    return "[...document.querySelectorAll('.menu-panel .menu-item')].find((b) => b.textContent.trim().startsWith(%s))" % json.dumps(label)


async def menu(page):
    """What the menu on show says: each heading with the reason under it, and each item with whether it waits, and for what."""
    return await page.ev("""[...document.querySelectorAll('.menu-panel > *')].map((n) => {
      const under = n.nextElementSibling;
      if (n.classList.contains('menu-heading')) return { heading: n.textContent.trim(), note: under?.classList.contains('menu-note') ? under.textContent : '' };
      if (!n.classList.contains('menu-item')) return null;
      const note = n.querySelector('.menu-note')?.textContent ?? '', all = n.textContent.trim();
      return { label: all.slice(0, all.length - note.length).trim(), off: !!n.disabled || n.getAttribute('aria-disabled') === 'true', note };
    }).filter(Boolean)""")


async def keys(page, name='k'):
    """The key that opens the box, of the computer the browser runs on."""
    mac = await page.ev("/mac/i.test(navigator.userAgentData?.platform || navigator.platform)")
    await page.key(name, META if mac else CTRL)


async def box(page, words=None):
    """The command box opened by its key, and something typed in it."""
    await keys(page)
    await page.need(OPEN, 'the key does not open the command box')
    if words is not None:
        await page.type(words)
        await page.need("%s.value === %s && document.querySelector('.cmd-row[aria-selected=\"true\"]')" % (LINE, json.dumps(words)), 'nothing is marked for %r' % words)


async def do(page, words, name, gone=True):
    """What `words` finds first, which is to be `name`, done with Enter."""
    await box(page, words)
    page.check(await page.wait("%s === %s" % (MARKED, json.dumps(name)), 5), '%r marks %s, not %s' % (words, await page.ev(MARKED), name))
    await page.key('Enter')
    if gone:
        await page.need('!' + OPEN, 'the box stays open after Enter on %s' % name)


async def analyse(browser):
    page = await browser.open('?model=biosphere.json&theme=light')
    button = "document.querySelector('#analyse')"
    await page.click(button)
    await page.need(MENU, 'Analyse opens no menu')
    page.check(await page.ev(button + ".getAttribute('aria-expanded')") == 'true', 'the button does not say that its menu is open')
    said = await menu(page)
    heads = [m['heading'] for m in said if 'heading' in m]
    page.check(heads == ['The run on show', 'The inputs at their values', 'The inputs over their distributions', 'The realisations'], 'the groups are %s' % heads)
    by = {m['label']: m for m in said if 'label' in m}
    notes = {m['heading']: m['note'] for m in said if 'heading' in m}
    page.check(all(by[k]['off'] for k in ('Check the run…', 'Where the inventory goes…', 'Run log…')) and not by['Peaks and totals…']['off'], 'before a run: %s' % by)
    page.check(notes['The run on show'] == 'Run the model first.' and not by['Check the run…']['note'], 'the reason is not once under the heading: %s' % said[:5])
    page.check(notes['The realisations'] == 'Needs a probabilistic run.', 'the realisations wait for: %s' % notes)
    page.check(not by['Probabilistic…']['off'] and not by['Tornado…']['off'] and by['Global sensitivity result…']['note'] == 'Needs a global sensitivity run.', 'the inputs: %s' % by)
    # A reason that is greyed with its item could not be read.
    faint = await page.ev("(() => { const off = (e) => { let o = 1; for (; e && e !== document.body; e = e.parentElement) o *= Number(getComputedStyle(e).opacity); return o; }; "
                          "return [...document.querySelectorAll('.menu-panel .menu-note')].map(off); })()")
    page.check(faint and min(faint) == 1, 'a reason is drawn faint: %s' % faint)
    await page.click(button)
    page.check(await page.wait('!' + MENU), 'a second press does not shut the menu')
    page.check(await page.ev(button + ".getAttribute('aria-expanded')") == 'false', 'the button says that a shut menu is open')

    await page.click("document.querySelector('#run')")
    await page.need(RAN, 'the model did not run')
    await page.click(button)
    await page.need(MENU, 'Analyse opens no menu')
    by = {m['label']: m for m in await menu(page) if 'label' in m}
    page.check(not any(by[k]['off'] for k in ('Check the run…', 'Where the inventory goes…', 'Peaks and totals…', 'Run log…')), 'after a run: %s' % by)
    await page.click(item('Where the inventory goes…'))
    await page.need(WINDOW, 'the item opens no window')
    page.check((await page.ev(WINDOW + '.textContent')).strip().startswith('Where it goes'), 'it opened %s' % await page.ev(WINDOW + ".textContent.slice(0, 60)"))
    await page.key('Escape')
    await page.need('!' + WINDOW, 'the window does not close')

    # An edit: the run is of another model, so checking it waits, and what reads it does not.
    await page.click("document.querySelector('.tree-tab[aria-label=\"Add a compartment\"]')")
    await page.need("document.querySelector('#dirty').classList.contains('is-on')", 'the edit does not make the run old')
    await page.click(button)
    await page.need(MENU, 'Analyse opens no menu')
    by = {m['label']: m for m in await menu(page) if 'label' in m}
    page.check(by['Check the run…']['off'] and by['Check the run…']['note'].startswith('The model has changed since the run') and not by['Where the inventory goes…']['off'], 'after an edit: %s' % by)
    await page.click(item('What each of these answers'))
    await page.need("document.querySelector('.info-panel')?.textContent.includes('Tornado')", 'the last item does not say what each of them answers')
    topic = await page.ev("document.querySelector('.info-panel').textContent")
    missing = [k for k in by if k != 'What each of these answers' and k.rstrip('…') not in topic]
    page.check(not missing, 'the panel is without %s' % missing)
    await page.key('Escape')

    # The Simulation section's button: the same list.
    await box(page, 'toler')
    await page.key('Enter')
    await page.need("document.activeElement?.dataset?.sim", 'the setting is not gone to')
    await page.click("document.querySelector('.sb-more')")
    await page.need(MENU, 'the button in the panel opens no menu')
    page.check([m['label'] for m in await menu(page) if 'label' in m] == list(by), 'the panel has another list: %s' % await menu(page))
    await page.key('Escape')
    page.check(await page.wait('!' + MENU), 'Esc does not shut the panel\'s menu')

    # A model with no parameters and no distributions: everything is listed all the same.
    await page.click("document.querySelector('#new')")
    await page.need("document.querySelectorAll('.graph-host .gnode').length === 0", 'New did not give an empty model')
    page.check(await page.ev("!document.querySelector('.sb-more')"), 'the panel has the menu with nothing to sample')
    await page.click(button)
    await page.need(MENU, 'Analyse opens no menu on an empty model')
    said = await menu(page)
    page.check(len([m for m in said if 'label' in m]) == len(by), 'an empty model has a shorter list: %s' % said)
    page.check([m['label'] for m in said if 'label' in m and not m['off']] == ['Peaks and totals…', 'What each of these answers'], 'an empty model can be asked for %s' % [m['label'] for m in said if 'label' in m and not m['off']])
    await page.key('Escape')
    await page.quiet()


async def finding(browser):
    page = await browser.open('?model=biosphere.json&theme=light')
    # The key and Enter in a hurry do nothing: nothing is marked before something is typed.
    title = await page.ev("document.querySelector('#title').textContent")
    await box(page)
    page.check(await page.ev("document.activeElement === %s" % LINE), 'the keyboard is not in the line')
    page.check(await page.ev(MARKED) is None, 'a row is marked before anything is typed: %s' % await page.ev(MARKED))
    heads = await page.ev("[...document.querySelectorAll('.cmd-heading')].map((h) => h.textContent)")
    page.check(heads == ['File', 'Edit', 'Add', 'Go to', 'Run', 'Analyse', 'Show', 'Help'], 'with nothing typed the headings are %s' % heads)
    await page.key('Enter')
    page.check(await page.ev("document.querySelector('#title').textContent") == title and await page.ev('!!' + OPEN), 'Enter with nothing marked did something')

    # The arrows, round the ends, and a page at a time.
    rows = await page.ev(ROWS)
    await page.key('ArrowDown')
    page.check(await page.ev(MARKED) == rows[0], '↓ marks %s' % await page.ev(MARKED))
    await page.key('ArrowUp')
    page.check(await page.ev(MARKED) == rows[-1], '↑ from the first marks %s' % await page.ev(MARKED))
    seen = "(() => { const l = document.querySelector('.cmd-list').getBoundingClientRect(), r = document.querySelector('.cmd-row[aria-selected=\"true\"]').getBoundingClientRect(); return r.top >= l.top - 1 && r.bottom <= l.bottom + 1; })()"
    page.check(await page.ev(seen), 'the last row is marked out of sight')
    await page.key('ArrowDown')
    await page.key('PageDown')
    page.check(await page.ev(MARKED) == rows[8], 'Page Down marks %s, not %s' % (await page.ev(MARKED), rows[8]))
    await page.key('PageUp')
    await page.key('PageUp')
    page.check(await page.ev(MARKED) == rows[0], 'Page Up past the first marks %s' % await page.ev(MARKED))
    page.check(await page.ev("%s.getAttribute('aria-activedescendant') === document.querySelector('.cmd-row[aria-selected=\"true\"]').id" % LINE), 'the line does not name the row marked')
    await keys(page)
    page.check(await page.wait('!' + OPEN), 'the key does not shut the box it opened')

    # What cannot be done is there, with the reason, and nothing happens.
    await box(page, 'undo')
    page.check(await page.ev(MARKED) == 'Undo' and await page.ev(WHY) == 'Nothing to undo.', 'undo marks %s: %s' % (await page.ev(MARKED), await page.ev(WHY)))
    await page.key('Enter')
    page.check(await page.ev('!!' + OPEN), 'Enter on what cannot be done shuts the box')
    await page.key('Escape')
    await page.need('!' + OPEN, 'Esc does not shut the box')

    # A whole sentence, and a word with a letter wrong: what is listed only comes near, which the foot says.
    said = "document.querySelector('.cmd-said').textContent"
    await box(page, 'how do I run the model?')
    page.check(await page.ev(MARKED) == 'Run' and ' found' in await page.ev(said), 'the sentence marks %s, of which is said %s' % (await page.ev(MARKED), await page.ev(said)))
    await page.key('Escape')
    await box(page, 'sensetivity')
    page.check(await page.ev(MARKED) == 'Sensitivity, dy/dp\u2026' and await page.ev(said) == 'Nothing goes by that name. These come nearest.', 'the slip marks %s, of which is said %s' % (await page.ev(MARKED), await page.ev(said)))
    page.check(await page.ev("document.querySelector('.cmd-row[aria-selected=\"true\"] mark').textContent") == 'Sensitivity', 'of the name the word it was taken for is not marked: %s' % await page.ev("document.querySelector('.cmd-row[aria-selected=\"true\"] .cmd-label').innerHTML"))
    rows = await page.ev(ROWS)
    page.check(3 <= len(rows) <= 9 and rows[-1].startswith('Search the Help for'), 'the rows are %s' % rows)
    await page.key('Enter')
    await page.need("%s && !%s" % (WINDOW, OPEN), 'Enter on what comes nearest opens nothing')
    await page.key('Escape')
    await page.need('!' + WINDOW, 'the window does not close')
    # Of what has only a part of what was typed Enter does nothing: the Help is looked in.
    await box(page, 'save tornado')
    rows = await page.ev(ROWS)
    page.check(rows[:2] == ['Search the Help for “save tornado”', 'Tornado…'] and await page.ev(MARKED) == rows[0] and await page.ev(said) == 'Nothing goes by that name. These come nearest.',
               'the rows are %s, and is said %s' % (rows, await page.ev(said)))
    await page.key('Escape')
    await page.need('!' + OPEN, 'Esc does not shut the box')

    # A press on a row does it, and says so by its count.
    await box(page, 'sensitivity')
    page.check(' found' in await page.ev("document.querySelector('.cmd-said').textContent"), 'how many were found is not said: %s' % await page.ev("document.querySelector('.cmd-said').textContent"))
    await page.click("[...document.querySelectorAll('.cmd-row')].find((r) => r.textContent.startsWith('Sensitivity, dy/dp'))")
    await page.need("%s && !%s" % (WINDOW, OPEN), 'a press on a row opens nothing')
    # Over a window that has to be answered it does not open.
    await keys(page)
    await page.ev('new Promise((r) => setTimeout(r, 150))')
    page.check(await page.ev('!' + OPEN), 'the box opened over a window that has to be answered')
    await page.key('Escape')
    await page.need('!' + WINDOW, 'the window does not close')

    # From a field, whose words are left alone.
    await page.click("document.querySelector('#title')")
    await page.need("document.activeElement?.matches('input, [contenteditable]')", 'the name cannot be typed')
    await box(page, 'matrix')
    await page.key('Enter')
    page.check(await page.wait(TAB + " === 'matrix'"), 'the Matrix is not gone to')
    page.check(await page.ev("document.querySelector('#title').textContent") == title, 'the name of the model was changed')

    # Nothing has it: said, and the Help is what is left to look in.
    await box(page, 'qwxz')
    page.check(await page.ev("document.querySelector('.cmd-said').textContent") == 'Nothing goes by that name.', 'it says %s' % await page.ev("document.querySelector('.cmd-said').textContent"))
    page.check(await page.ev(ROWS) == ['Search the Help for “qwxz”'], 'the rows are %s' % await page.ev(ROWS))
    await page.key('Escape')
    await page.quiet()


async def places(browser):
    page = await browser.open('?model=biosphere.json&theme=light')
    await box(page, 'toler')
    first = await page.ev(MARKED)
    page.check('toler' in first.lower(), 'toler marks %s' % first)
    page.check((await page.ev(WHY)).startswith('set to '), 'the setting does not say what it is set to: %s' % await page.ev(WHY))
    await page.key('Enter')
    page.check(await page.wait("document.activeElement?.dataset?.sim === 'rtol'"), 'the keyboard is not in the setting: %s' % await page.ev("document.activeElement?.outerHTML.slice(0, 120)"))
    page.check(await page.ev("(() => { const f = document.activeElement; return f.value.length > 0 && f.selectionStart === 0 && f.selectionEnd === f.value.length; })()"), 'its text is not selected, to be typed over')
    # One of the advanced, which are folded away.
    await box(page, 'mass balance')
    await page.key('Enter')
    page.check(await page.wait("document.activeElement?.dataset?.sim === 'mass_balance'"), 'an advanced setting is not gone to')
    page.check(await page.ev("(() => { const b = document.activeElement.getBoundingClientRect(); return b.height > 0 && b.top >= 0 && b.bottom <= innerHeight; })()"), 'it is not in sight')

    # A block, from another tab: on the diagram, selected and in the middle.
    await page.tab('table')
    await do(page, 'conc', 'WellConc')
    page.check(await page.wait("%s === 'build' && %s === 'WellConc'" % (TAB, SELECTED)), 'WellConc is not selected on the diagram: %s, %s' % (await page.ev(TAB), await page.ev(SELECTED)))
    middle = "(() => { const h = document.querySelector('.graph-host').getBoundingClientRect(), n = document.querySelector('.gnode.is-selected').getBoundingClientRect(); return Math.hypot(n.x + n.width / 2 - h.x - h.width / 2, n.y + n.height / 2 - h.y - h.height / 2); })()"
    page.check(await page.wait(middle + ' < 60', 5), 'it is %s px from the middle' % await page.ev(middle))

    # A block to add, and its step back by name.
    before = await page.ev("document.querySelectorAll('.graph-host .gnode').length")
    await do(page, 'add compartment', 'Add: Compartment')
    page.check(await page.wait("document.querySelectorAll('.graph-host .gnode').length === %d" % (before + 1)), 'the block is not added')
    await do(page, 'undo', 'Undo')
    page.check(await page.wait("document.querySelectorAll('.graph-host .gnode').length === %d" % before), 'Undo by name takes nothing back')

    # A switch says whether it is on, and turns.
    await box(page, 'auto')
    page.check(await page.ev("document.querySelector('.cmd-row[aria-selected=\"true\"] .cmd-state')?.textContent") == 'off', 'the switch does not say that it is off: %s' % await page.ev(MARKED))
    await page.key('Enter')
    page.check(await page.wait("document.querySelector('#autorun').checked"), 'the switch does not turn')
    await box(page, 'auto')
    page.check(await page.ev("document.querySelector('.cmd-row[aria-selected=\"true\"] .cmd-state')?.textContent") == 'on', 'the switch does not say that it is on')
    # Beside its name and not in it, where the two would be read out as one word.
    parts = await page.ev("document.querySelector('.cmd-row[aria-selected=\"true\"]').innerText.split('\\n').map((s) => s.trim()).filter(Boolean)")
    page.check('on' in parts, 'the switch and its name are one: %s' % parts)
    await page.key('Enter')
    await page.need("!document.querySelector('#autorun').checked && " + IDLE, 'the switch does not turn back')

    # An example, whose model takes the place of the one open; and a sub-system of it.
    name = await page.ev("[...document.querySelectorAll('#example option')].find((o) => o.value === 'thermostat.json').textContent")
    await do(page, 'thermostat', name)
    page.check(await page.wait("/thermostat/i.test(document.querySelector('#title').textContent)"), 'the example is not opened: %s' % await page.ev("document.querySelector('#title').textContent"))
    await page.quiet()


async def systems(browser):
    """A block in a sub-system, and the sub-system itself: the diagram goes to where they are drawn."""
    page = await browser.open('?model=biosphere.json&theme=light')
    await page.apply("m.expressions.push({ name: 'Deep_one', system: 'NearField.Buffer', equation: '1' }, { name: 'Shallow', system: 'NearField', equation: '2' })")
    await page.need("document.querySelectorAll('.graph-host .gnode').length > 4", 'the edited model is not drawn')
    where = "document.querySelector('.breadcrumb').textContent"
    await do(page, 'deep', 'NearField.Buffer.Deep_one')
    page.check(await page.wait("%s === 'NearField.Buffer.Deep_one' && /Buffer/.test(%s)" % (SELECTED, where)), 'a block two sub-systems down is not selected: %s in %s' % (await page.ev(SELECTED), await page.ev(where)))
    await do(page, 'nearfield', 'NearField')
    page.check(await page.wait("[...document.querySelectorAll('.graph-host .gnode')].some((n) => n.dataset.name === 'NearField.Shallow') && !/Buffer/.test(%s)" % where), 'the sub-system is not opened: %s' % await page.ev(where))
    await page.quiet()


async def moved_by_name(browser):
    """Cut, Copy, Paste and Delete, which act on what is selected on the diagram."""
    page = await browser.open('?model=exponential-decay.json&theme=light')
    drawn = "[...document.querySelectorAll('.graph-host .gnode')].map((n) => n.dataset.name).sort().join()"
    await page.need('%s.length > 0 && %s' % (drawn, IDLE), 'the diagram is empty')
    was = await page.ev(drawn)
    await box(page, 'paste')
    page.check(await page.ev(WHY) == 'Nothing has been cut or copied yet.', 'with nothing copied Paste says %r' % await page.ev(WHY))
    await page.key('Escape')
    await box(page, 'copy')
    page.check(await page.ev("document.querySelector('.cmd-row[aria-selected=\"true\"]').getAttribute('aria-disabled')") == 'true', 'with nothing selected Copy is there to be done')
    await page.key('Escape')
    # Of a model that is left nothing waits to be moved in the next, which may have a block of that name.
    await do(page, 'k', 'k')
    await page.need("%s === 'k'" % SELECTED, 'k is not selected')
    await do(page, 'cut', 'Cut')
    page.check(await page.ev("document.querySelectorAll('.graph-host .is-cut').length") == 1, 'k is not marked to be moved')
    await page.ev("document.querySelector('.graph-host .is-cut').dataset.old = 'yes'; true")
    name = await page.ev("[...document.querySelectorAll('#example option')].find((o) => o.value === 'exponential-decay.json').textContent")
    await do(page, name, name)
    await page.need("%s === %s && !document.querySelector('.graph-host [data-old]') && %s" % (drawn, json.dumps(was), IDLE), 'the example is not opened anew')
    page.check(await page.ev("document.querySelectorAll('.graph-host .is-cut').length") == 0, 'in the next model k is still marked to be moved')
    await box(page, 'paste')
    page.check(await page.ev(WHY) == 'Nothing has been cut or copied yet.', 'in the next model Paste says %r' % await page.ev(WHY))
    await page.key('Escape')
    page.check(await page.ev("document.querySelector('#undo').disabled"), 'the next model has been changed')
    await do(page, 'y0', 'y0')
    await page.need("%s === 'y0'" % SELECTED, 'y0 is not selected')
    await do(page, 'copy', 'Copy')
    page.check(await page.ev(drawn) == was, 'Copy changes the diagram: %s' % await page.ev(drawn))
    await do(page, 'paste', 'Paste')
    page.check(await page.wait("%s.split(',').length === %d" % (drawn, len(was.split(',')) + 1), 5), 'after Paste there are %s' % await page.ev(drawn))
    copy = await page.ev(SELECTED)
    page.check(copy not in was.split(','), 'what was pasted is not selected: %s' % copy)
    await do(page, 'delete', 'Delete')
    page.check(await page.wait('%s === %s' % (drawn, json.dumps(was)), 5), 'after Delete there are %s' % await page.ev(drawn))
    # Cut marks, and moves nothing until there is a place for it.
    await page.apply("m.expressions = [{ name: 'half', equation: 'k/2' }]; m.systems = ['Shed']")
    await page.need("%s.includes('half')" % drawn, 'the edited model is not drawn')
    await do(page, 'half', 'half')
    await page.need("%s === 'half'" % SELECTED, 'half is not selected')
    await do(page, 'cut', 'Cut')
    page.check(await page.ev("%s.includes('half')" % drawn) and await page.ev("document.querySelectorAll('.graph-host .is-cut').length") == 1, 'Cut does not only mark: %s' % await page.ev(drawn))
    await do(page, 'shed', 'Shed')
    await do(page, 'paste', 'Paste')
    page.check(await page.wait("%s === 'Shed.half'" % drawn, 5), 'pasted into Shed there are %s' % await page.ev(drawn))
    model = await page.model()
    page.check([(e['name'], e.get('system')) for e in model['expressions']] == [('half', 'Shed')], 'the model has %s' % model['expressions'])
    await page.quiet()


async def lately(browser):
    page = await browser.open('?model=biosphere.json&theme=light')
    await do(page, 'table', 'Table')
    page.check(await page.wait(TAB + " === 'table'"), 'the Table is not gone to')
    await do(page, 'tornado', 'Tornado…')
    await page.need(WINDOW, 'Tornado opens no window')
    await page.key('Escape')
    await page.need('!' + WINDOW, 'the window does not close')
    await box(page)
    page.check(await page.ev("document.querySelector('.cmd-heading').textContent") == 'Used lately' and (await page.ev(ROWS))[:2] == ['Tornado…', 'Table'], 'what was used is not first: %s' % (await page.ev(ROWS))[:4])
    await page.key('Escape')
    await page.reload()
    await box(page)
    page.check((await page.ev(ROWS))[:2] == ['Tornado…', 'Table'], 'it is forgotten when the page is loaded again: %s' % (await page.ev(ROWS))[:4])
    await page.key('ArrowDown')
    await page.key('Enter')
    page.check(await page.wait("%s && !%s" % (WINDOW, OPEN)), 'the first of them is not done by ↓ and Enter')
    await page.key('Escape')
    await page.quiet()


async def the_help(browser):
    page = await browser.open('?model=biosphere.json&theme=light')
    await box(page, 'undo and redo')
    page.check(await page.wait("%s.includes('Undo and redo')" % ROWS), 'the sections of the Help are not found: %s' % (await page.ev(ROWS))[:5])
    await page.click("[...document.querySelectorAll('.cmd-row')].find((r) => r.querySelector('.cmd-label').textContent === 'Undo and redo')")
    at = "(() => { const h = [...document.querySelectorAll('#panel-help :is(h1, h2, h3, h4)')].find((e) => e.textContent.trim() === 'Undo and redo'); const b = h?.getBoundingClientRect(); const p = document.querySelector('#panel-help').getBoundingClientRect(); return !!b && b.top >= p.top - 2 && b.top < p.top + p.height / 2; })()"
    page.check(await page.wait("%s === 'help' && %s" % (TAB, at)), 'the section is not gone to')
    await box(page, 'half-life of the pump')
    await page.need("%s.startsWith('Search the Help')" % MARKED, 'nothing has that name, and the Help is not offered')
    await page.key('Enter')
    page.check(await page.wait("[...document.querySelectorAll('#panel-help input')].some((i) => i.value === 'half-life of the pump')"), 'the Help is not searched for it')
    # What does something comes before the sections that are about it, also once these have been read.
    await box(page, 'sweep')
    await page.need("[...document.querySelectorAll('.cmd-group')].some((g) => g.textContent === 'Guide')", 'the sections on sweeping are not listed')
    page.check(await page.ev(MARKED) == 'Parameter sweep…', 'sweep marks %s' % await page.ev(MARKED))
    await page.key('Enter')
    await page.need("%s && !%s" % (WINDOW, OPEN), 'Enter on the sweep opens no window')
    page.check(await page.ev("%s.querySelector('.modal-title').textContent" % WINDOW) == 'Parameter sweep' and await page.ev(TAB) == 'help', 'it opened %s' % await page.ev(WINDOW + ".textContent.slice(0, 60)"))
    await page.key('Escape')
    await page.need('!' + WINDOW, 'the window of the sweep does not close')
    # And a word that is in no name finds what is called something else.
    await do(page, 'plot', 'Chart')
    page.check(await page.wait(TAB + " === 'chart'"), 'the Chart is not gone to')
    await do(page, 'the keys', 'The keys')
    page.check(await page.wait("(() => { const h = [...document.querySelectorAll('#panel-help :is(h1, h2, h3, h4)')].find((e) => e.textContent.trim() === 'The keys'); const b = h?.getBoundingClientRect(); return !!b && b.top >= 0 && b.top < innerHeight; })()"), 'the list of the keys is not gone to')
    await page.quiet()


async def while_a_run_goes(browser):
    """A run that is over with the box open: what waited for it waits no more, in the row that is marked and in every other."""
    page = await browser.open('?model=biosphere.json&theme=light', files=True, prelude=GATES)
    await page.need(IDLE, 'the page is not ready')
    await shut(page, 'said:done')
    await page.click("document.querySelector('#run')")
    await at(page, 'said:done', 'the run does not come to its end')
    await box(page, 'sensitivity')
    # One further down than the first, which a list drawn anew would mark.
    first = await page.ev(MARKED)
    for _ in range(5):
        await page.key('ArrowDown')
        if await page.ev(WHY) == 'A run is under way: stop it first, or wait for it.':
            break
    row = await page.ev(MARKED)
    page.check(row != first and await page.ev(WHY) == 'A run is under way: stop it first, or wait for it.', 'during a run %s says: %s' % (row, await page.ev(WHY)))
    await page.key('Enter')
    page.check(await page.ev('!!' + OPEN), 'Enter on what waits did something')
    await let(page, 'said:done')
    page.check(await page.wait("!/under way/.test(%s) && !document.querySelector('.cmd-row.is-off .cmd-what')?.textContent.includes('under way')" % WHY, 5),
               'with the run over, the box says: %s' % await page.ev(WHY))
    page.check(await page.ev(MARKED) == row and await page.ev(LINE + '.value') == 'sensitivity', 'the mark went from %s to %s' % (row, await page.ev(MARKED)))
    await page.key('Enter')
    page.check(await page.wait("!%s && !!%s" % (OPEN, WINDOW), 5), 'Enter on it does nothing once the run is over')
    await page.key('Escape')
    # And the other way about: there is nothing to stop any more.
    await page.need('!' + WINDOW, 'the window does not close')
    await shut(page, 'said:done')
    await page.click("document.querySelector('#run')")
    await at(page, 'said:done', 'the run does not come to its end')
    await box(page, 'stop')
    page.check(await page.ev(MARKED) == 'Stop' and await page.ev(WHY) != 'No run is under way.', 'during a run %s says: %s' % (await page.ev(MARKED), await page.ev(WHY)))
    await let(page, 'said:done')
    page.check(await page.wait(WHY + " === 'No run is under way.'", 5), 'with the run over, Stop says: %s' % await page.ev(WHY))
    await page.key('Escape')
    # A row that is held as the run is over is not drawn again under the hand.
    await page.need('!' + WINDOW, 'the window does not close')
    await shut(page, 'said:done')
    await page.click("document.querySelector('#run')")
    await at(page, 'said:done', 'the run does not come to its end')
    await box(page, 'left panel')
    x, y = await page.at("document.querySelector('.cmd-row[aria-selected=\"true\"]')")
    await page.mouse('mouseMoved', x, y)
    await page.mouse('mousePressed', x, y, 'left', 1)
    await let(page, 'said:done')
    await page.need(IDLE, 'the run is not over')
    await page.mouse('mouseReleased', x, y, 'left', 1)
    page.check(await page.wait("!%s && !document.querySelector('#sidebar').checkVisibility()" % OPEN, 5), 'Left panel, held as the run was over, did nothing')
    await page.quiet()


async def a_question_and_the_app(browser):
    page = await browser.open('?model=biosphere.json&theme=light')
    await do(page, 'left panel', 'Left panel')
    pinned = "document.querySelector('.search-pin')"
    await page.need("!document.querySelector('#sidebar').checkVisibility()", 'the panel is not folded away')
    await do(page, 'question', 'Ask the model…')
    await page.need("document.querySelector('dialog[open] .modal-title')?.textContent === 'Ask the model'", 'the questions do not open')
    await page.ev("(() => { const s = document.querySelector('.q-which'); s.value = 'dataOnly'; s.dispatchEvent(new Event('change', { bubbles: true })); return true; })()")
    await page.click("document.querySelector('dialog[open] button.primary:enabled')")
    await page.need('!' + WINDOW, 'the questions stay open')
    page.check(await page.wait("%s?.checkVisibility() && %s.textContent.length > 5" % (pinned, pinned), 5), 'the answer is not to be seen')
    await do(page, 'run app', 'Run app')
    await page.need("document.querySelector('.app-run-bar')?.getBoundingClientRect().height > 0", 'the app does not come up')
    await page.key('Escape')
    await page.need("document.querySelector('#app-run').hidden", 'Escape does not leave the app')
    page.check(await page.ev(TAB) == 'app', 'it is left for the %s tab' % await page.ev(TAB))
    await page.quiet()
    # In the same window: Firefox's remote control gives a second one no keyboard.
    await page.go('?model=exponential-decay.json&theme=light')
    await box(page, 'run app')
    page.check(await page.ev(MARKED) == 'Run app' and await page.ev(WHY) == 'The model has no app yet.', 'without an app: %s, %s' % (await page.ev(MARKED), await page.ev(WHY)))
    await page.key('Enter')
    page.check(await page.ev("!!%s && document.querySelector('#app-run').hidden" % OPEN), 'Enter on it did something')
    await page.quiet()


async def in_an_app(browser):
    """In an app that is running the page behind it is out of reach, and so is what the box would do to it."""
    page = await browser.open('?model=biosphere.json&theme=light&app=1')
    await page.need("document.querySelector('.app-run-bar')?.getBoundingClientRect().height > 0", 'the app does not come up')
    await keys(page)
    await page.ev('new Promise((r) => setTimeout(r, 200))')
    page.check(await page.ev('!' + OPEN), 'the box opened over an app that is running')
    await page.quiet()


async def in_the_site(browser):
    page = await browser.open('?model=biosphere.json', at=SITE + '/kompartment.html', size=(1280, 800), ready=False)
    IN = "document.querySelector('#komp-frame').contentDocument"
    await page.need("/ \\u2014 Kompartment$/.test(%s.title) && %s.querySelectorAll('#example option').length > 0" % (IN, IN), 'the tool did not come up in the page')
    spot = await page.ev("(() => { const f = document.querySelector('#komp-frame').getBoundingClientRect(), b = %s.querySelector('#find').getBoundingClientRect(); return [f.x + b.x + b.width / 2, f.y + b.y + b.height / 2]; })()" % IN)

    async def press():
        await page.mouse('mouseMoved', *spot)
        await page.mouse('mousePressed', *spot, 'left', 1)
        await page.mouse('mouseReleased', *spot, 'left', 1)
        await page.need(IN + ".querySelector('dialog[open].commandbox')", 'the glass does not open the box')
    await press()
    under = await page.ev("(() => { const f = document.querySelector('#komp-frame').getBoundingClientRect(), d = %s.querySelector('dialog[open].commandbox').getBoundingClientRect(); "
                          "const head = document.querySelector('header')?.getBoundingClientRect(); return { top: f.y + d.y, bottom: f.y + d.bottom, head: head?.bottom ?? 0, high: innerHeight }; })()" % IN)
    page.check(under['top'] >= under['head'] and under['bottom'] <= under['high'], 'the box is under the site\'s header, or out of the window: %s' % under)
    dark = "%s.documentElement.getAttribute('data-theme')" % IN
    was = await page.ev(dark)
    other = 'light' if was == 'dark' else 'dark'
    await page.type(other + ' colours')
    await page.need(IN + ".querySelector('.cmd-row[aria-selected=\"true\"]')", 'nothing is marked')
    await page.key('Enter')
    page.check(await page.wait("%s === '%s'" % (dark, other)), 'the theme is not changed')
    page.check(await page.wait("document.documentElement.getAttribute('data-theme') === '%s'" % other), 'the page round the tool keeps its theme')
    await press()
    await page.type('full window')
    await page.need(IN + ".querySelector('.cmd-row[aria-selected=\"true\"]')", 'nothing is marked')
    page.check('window' in await page.ev(IN + ".querySelector('.cmd-row[aria-selected=\"true\"]').textContent"), 'full window marks %s' % await page.ev(IN + ".querySelector('.cmd-row[aria-selected=\"true\"]').textContent"))
    await page.key('Enter')
    page.check(await page.wait("document.querySelector('#komp-frame').getBoundingClientRect().height >= innerHeight - 1"), 'the tool does not take the whole window')
    await page.quiet()


async def on_a_phone(browser):
    page = await browser.open('?model=decay-chain.json&theme=light', size=(390, 844))
    await page.size(390, 844, 3, True)
    await page.need("document.documentElement.classList.contains('is-compact')", 'the page does not lay itself out for a phone')
    size = await page.ev("(() => { const b = document.querySelector('#find').getBoundingClientRect(); return [b.width, b.height, b.left, b.right]; })()")
    page.check(size[0] >= 32 and size[1] >= 29 and size[2] >= 0 and size[3] <= 390, 'the button is %s' % size)
    await page.click("document.querySelector('#find')")
    await page.need(OPEN, 'the glass does not open the box')
    fits = "(() => { const d = %s.getBoundingClientRect(); return d.left >= 0 && d.right <= document.documentElement.clientWidth && d.top >= 0 && d.bottom <= document.documentElement.clientHeight && document.documentElement.scrollWidth <= document.documentElement.clientWidth; })()" % OPEN
    page.check(await page.ev(fits), 'the box is not whole on the phone')
    page.check(await page.ev("parseFloat(getComputedStyle(%s).fontSize)" % LINE) >= 16, 'a phone would enlarge the page for its line')
    page.check(await page.ev("[...document.querySelectorAll('.cmd-keys, .cmd-how')].every((e) => e.getBoundingClientRect().width === 0)"), 'keys are shown where there are none')
    await page.type('monte carlo')
    await page.need("document.querySelector('.cmd-row[aria-selected=\"true\"]')", 'nothing is marked')
    whole = "(() => { const w = document.querySelector('.cmd-row[aria-selected=\"true\"] .cmd-what'); return w.scrollWidth <= w.clientWidth + 1 && w.textContent === 'Nothing in the model has a distribution yet.'; })()"
    page.check(await page.ev(whole), 'why it waits cannot be read: %s' % await page.ev(WHY))
    await page.key('Escape')
    await page.need('!' + OPEN, 'the box does not shut')
    await page.click("document.querySelector('#analyse')")
    await page.need(MENU, 'Analyse opens no menu')
    fits = "(() => { const m = %s.getBoundingClientRect(); return m.left >= 0 && m.right <= document.documentElement.clientWidth && m.top >= 0 && m.bottom <= document.documentElement.clientHeight; })()" % MENU
    page.check(await page.ev(fits), 'the menu is not whole on the phone: %s' % await page.ev("JSON.stringify(%s.getBoundingClientRect())" % MENU))
    tall = await page.ev("Math.min(...[...document.querySelectorAll('.menu-panel .menu-item')].map((b) => b.getBoundingClientRect().height))")
    page.check(tall >= 29, 'an item is %s px high' % tall)
    await page.quiet()


main(analyse, finding, places, systems, moved_by_name, lately, the_help, while_a_run_goes, a_question_and_the_app, in_an_app, in_the_site, on_a_phone)
