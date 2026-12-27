"""Kompartment: what an edit does to the rest of the model.

An edit seldom touches one thing only. A list of indices becomes a part of another, a block has the name another one is
read by, blocks come from a file into a model with lists of its own: what follows from it is done with it, or said, or the
edit is refused with the reason and the model is as it was. On the page:

  - an index list made a part of another, on the Index lists tab: of the one it can be made from where there is one, and
    only once it is chosen where there are more; what goes with it is counted, and one Undo has it back; and a list that
    others are defined from is not made from another;
  - what is locked stays as it was approved, whichever way an edit elsewhere would reach it: an index taken away, a block
    it reads that is renamed or deleted; unlocked, the same edit is made;
  - an index taken out of a grouping takes with it what it grouped, and the model says for which there is no value now;
  - a name that would be read in place of another block's is refused, with who reads it, and a block picked from a list is
    the one that is read or is refused;
  - blocks from a file: an arrow chosen by itself brings its ends, a list comes with what the model has room for and what is
    left out is said, an approval and its lock come along with a block that comes whole, and into a new model everything
    comes, values per index too, and runs to the same end;
  - and a function has the settings a function has, and the tree can show any kind of block by itself.

Serve the repository and start headless Chrome (the recipe is in README.md), by default on ports 8765 and 9222;
SITE_HTTP_PORT and SITE_CDP_PORT choose others. pylab/tests/webkit.py and firefox.py stand in for Chrome's port, and the
test runs in Safari's engine and in Firefox as it is. Exit status is 0 when every check passes.
"""
import json
import os
import tempfile

from kompartment_driver import IDLE, META, SAID, main
from kompartment_files import GATES, SHUT, importing, words
from kompartment_runs import TEXT, button, chosen, run

YEARS = {'start_time': 0, 'end_time': 10, 'output_points': 3, 'spacing': 'linear', 'time_unit': 'year'}
LOCKED = {'status': 'approved', 'locked': True, 'at': '2026-01-01T00:00:00.000Z'}


def listed(name, indices, **more):
    return {'name': name, 'indices': indices, **more}


#: Lists that are parts of one another in several ways, and blocks over them.
SHORES = {'name': 'Shores', 'simulation': YEARS,
          'index_lists': [listed('Object', ['a', 'b', 'c', 'd']), listed('Wet', ['a', 'b']), listed('Odd', ['a', 'x']),
                          listed('Shore', ['a', 'b', 'c'], sub_set_of='Object'), listed('Place', ['north', 'south'])],
          'parameters': [{'name': 'q', 'index_lists': ['Wet'], 'value': 1, 'entries': [{'index': {'Wet': 'a'}, 'value': 7}, {'index': {'Wet': 'b'}, 'value': 9}]},
                         {'name': 'r', 'index_lists': ['Odd'], 'value': 1, 'entries': [{'index': {'Odd': 'a'}, 'value': 2}, {'index': {'Odd': 'x'}, 'value': 3}]}],
          'compartments': [{'name': 'A', 'index_lists': ['Object'], 'initial': '100'}],
          'transfers': [{'name': 'Loss', 'from': 'A', 'to': None, 'rate': '0.1', 'index_lists': ['Shore']}]}

#: Two blocks of one name, one at the top level and one in a sub-system, and one in there that reads the first.
NAMES = {'name': 'Names', 'simulation': YEARS, 'systems': ['Bio'], 'index_lists': [listed('Object', ['a', 'b'])],
         'parameters': [{'name': 'k', 'index_lists': [], 'value': 0.1}, {'name': 'Kd', 'index_lists': ['Object'], 'value': 100},
                        {'name': 'Kd', 'system': 'Bio', 'index_lists': ['Object'], 'value': 1}, {'name': 'x', 'system': 'Bio', 'index_lists': ['Object'], 'value': 5}],
         'compartments': [{'name': 'Tank', 'index_lists': [], 'initial': '1'}], 'transfers': [{'name': 'Leak', 'from': 'Tank', 'to': None, 'rate': 'k'}],
         'expressions': [{'name': 'Dose', 'system': 'Bio', 'equation': 'k * 2', 'index_lists': []}],
         'index_reductions': [{'name': 'Sum', 'system': 'Bio', 'target': 'x', 'operation': 'sum', 'index_lists': []}],
         'functions': [{'name': 'twice', 'parameters': ['v'], 'equation': '2 * v'}]}

NAV = "[...document.querySelectorAll('.ix-nav-item')].find((b) => b.querySelector('.ix-nav-name').textContent === %s)"
ROLE = "document.querySelector('.ix-role-kind').value"
CHIPS = "[...document.querySelectorAll('.ix-chips [data-index]')].map((c) => c.dataset.index)"
CROSS = "document.querySelector('.ix-chips [data-index=%s] .chip-x')"
UNDO = "document.querySelector('#undo').title"
PROBLEMS = TEXT + "(document.querySelector('#error'))"
ROW = "document.querySelector('#blocklist .trow[data-key=\"%s\"] .tname')"
ROWS = "[...document.querySelectorAll('#blocklist .trow')].map((r) => r.dataset.key).filter((k) => k?.startsWith('b:')).map((k) => k.slice(2))"
WINDOW = "document.querySelector('dialog[open]')"
BOX = "[...document.querySelectorAll('dialog[open] .insp-row')].find((r) => r.querySelector('.insp-label')?.textContent === %s)?.querySelector('input, select, textarea')"
REPORT = TEXT + "(document.querySelector('#import-report, .import-report'))"


async def holding(browser, model):
    """A page with a model of the test's own, whole and without a problem."""
    page = await browser.open('?model=exponential-decay.json&theme=light', prelude=GATES)
    await page.apply('for (const k of Object.keys(m)) delete m[k]; Object.assign(m, %s)' % json.dumps(model))
    assert await page.ev("document.querySelector('#error').textContent") == '', await page.ev(PROBLEMS)
    return page


async def lists(page, name):
    """The Index lists tab, with one of them open."""
    await page.tab('indexlists')
    await page.click(NAV % words(name))
    await page.need(NAV % words(name) + ".getAttribute('aria-current') === 'true' || " + NAV % words(name) + ".classList.contains('is-on') || document.querySelector('.ix-role-kind')", 'the list %s does not open' % name)


async def told(page, what):
    """What a notice says once it says this; the ones before are put away first by whoever asks."""
    if not await page.wait("%s.some((t) => %s.test(t))" % (SAID, what), 5):
        return 'it is not said: %s' % await page.ev(SAID)
    return ''


async def quietly(page):
    await page.ev("document.querySelector('#flash').replaceChildren(); true")


async def settings(page, name):
    """A block's window, opened from its row."""
    await page.click(ROW % ('b:' + name), clicks=2)
    await page.need(WINDOW, 'the settings of %s do not open' % name)


async def left(page):
    await page.key('Escape')
    await page.need(SHUT, 'the window stays')


async def named(page, text):
    """Another name in the window of a block, by Enter."""
    await page.click(BOX % words('Name'))
    await page.key('a', META)
    await page.type(text)
    await page.key('Enter')


# --- lists of indices ----------------------------------------------------------------------------------------------------------------

async def a_part_of_a_list(browser):
    page = await holding(browser, SHORES)
    # One list has all its indices: it is a part of that one, at once.
    await lists(page, 'Wet')
    before = await page.ev(UNDO)
    await chosen(page, '.ix-role-kind', 'sub_set')
    await page.need('%s !== %s' % (UNDO, words(before)), 'nothing is done')
    page.check([await page.ev("document.querySelector('.ix-role-of').value"), await page.ev(CHIPS), await page.ev(SAID)] == ['Object', ['a', 'b'], []],
               'Wet is made a part of %s, has %s, and it is said %s' % (await page.ev("document.querySelector('.ix-role-of').value"), await page.ev(CHIPS), await page.ev(SAID)))
    # None has: asked for, and nothing goes until it is chosen.
    await lists(page, 'Odd')
    before = await page.ev(UNDO)
    await chosen(page, '.ix-role-kind', 'sub_set')
    page.check(await page.ev("document.querySelector('.ix-role-of').getClientRects().length > 0 && document.querySelector('.ix-role-of').value") == '' and await page.ev(CHIPS) == ['a', 'x']
               and await page.ev(UNDO) == before, 'of which list Odd is a part is not asked: %s, %s' % (await page.ev("document.querySelector('.ix-role-of').value"), await page.ev(CHIPS)))
    await chosen(page, '.ix-role-of', 'Object')
    page.check(not await told(page, '/1 index of Odd is not in Object and went, with 1 value\\. One undo takes it back/'), 'what went with it: %s' % await page.ev(SAID))
    page.check(await page.ev(CHIPS) == ['a'], 'Odd has %s left' % await page.ev(CHIPS))
    await page.key('z', META)
    page.check(await page.wait('%s === "plain" && JSON.stringify(%s) === \'["a","x"]\'' % (ROLE, CHIPS), 5), 'one Undo, and Odd is %s with %s' % (await page.ev(ROLE), await page.ev(CHIPS)))
    # And one that another is defined from.
    await quietly(page)
    await lists(page, 'Object')
    await chosen(page, '.ix-role-kind', 'sub_set')
    await chosen(page, '.ix-role-of', 'Place')
    page.check(not await told(page, "/^'(Wet|Shore)' is defined from 'Object', so 'Object' cannot itself be defined from another list\\./") and await page.ev(ROLE) == 'plain'
               and await page.ev(CHIPS) == ['a', 'b', 'c', 'd'], 'Object made a part of Place: %s, it is %s with %s' % (await page.ev(SAID), await page.ev(ROLE), await page.ev(CHIPS)))
    model = await page.model()
    page.check(model['parameters'][0]['entries'] == SHORES['parameters'][0]['entries'] and model['parameters'][1]['entries'] == SHORES['parameters'][1]['entries'], 'the values per index are %s' % [p['entries'] for p in model['parameters']])
    await page.quiet()


async def a_lock_and_what_follows(browser):
    page = await holding(browser, {**SHORES, 'parameters': [{**SHORES['parameters'][0], 'qa': LOCKED}, SHORES['parameters'][1]],
                                   'expressions': [{'name': 'Held', 'equation': '3 * A', 'index_lists': ['Object'], 'qa': LOCKED}], 'simulation': {**YEARS, 'qa': True}})
    was = await page.model()
    refused = "/^'%s' is locked, and this would change it\\. Unlock it in its settings first\\./"
    # An index that a locked block has a value at.
    await lists(page, 'Wet')
    await page.click(CROSS % 'a')
    page.check(not await told(page, refused % 'q') and await page.ev(CHIPS) == ['a', 'b'], 'an index of what is locked taken away: %s, %s' % (await page.ev(SAID), await page.ev(CHIPS)))
    # A block that a locked one reads, by another name and gone.
    await quietly(page)
    await settings(page, 'A')
    await named(page, 'Tank')
    page.check(not await told(page, refused % 'Held') and await page.ev(BOX % words('Name') + '.value') == 'A', 'what a locked block reads is renamed: %s, %s' % (await page.ev(SAID), await page.ev(BOX % words('Name') + '.value')))
    await left(page)
    page.check(await page.model() == was, 'something of the model has changed')
    # Unlocked, it is one edit, and what reads the block follows.
    await settings(page, 'Held')
    await page.click("[...document.querySelectorAll('dialog[open] button, dialog[open] label')].find((b) => /^(Unlock|Locked)/.test(b.textContent.trim()))")
    await left(page)
    await settings(page, 'A')
    await named(page, 'Tank')
    await page.need(ROW % 'b:Tank', 'unlocked, the block is not renamed: %s' % await page.ev(SAID))
    await left(page)
    now = await page.model()
    page.check([now['expressions'][0]['equation'], now['transfers'][0]['from'], now['compartments'][0]['name']] == ['3 * Tank', 'Tank', 'Tank'], 'renamed, Held is %s and Loss is from %s' % (now['expressions'][0]['equation'], now['transfers'][0]['from']))
    await page.quiet()


async def an_index_of_a_grouping(browser):
    pairs = [{'from': 'wet', 'to': 'a'}, {'from': 'wet', 'to': 'b'}, {'from': 'dry', 'to': 'c'}, {'from': 'dry', 'to': 'd'}]
    page = await holding(browser, {**SHORES, 'index_lists': SHORES['index_lists'] + [listed('Region', ['dry', 'wet'], mapping={'to': 'Object', 'pairs': pairs})],
                                   'parameters': SHORES['parameters'] + [{'name': 'share', 'index_lists': ['Region'], 'value': 1, 'entries': [{'index': {'Region': 'wet'}, 'value': 3}, {'index': {'Region': 'dry'}, 'value': 5}]}],
                                   'expressions': [{'name': 'By', 'equation': 'share * A', 'index_lists': ['Object']}]})
    was = await page.model()
    await run(page)
    await lists(page, 'Region')
    picked = "[...document.querySelectorAll('.ix-map-pair')].map((n) => n.querySelector('.ix-map-from').textContent + ' ' + n.querySelector('select').value)"
    assert await page.ev(picked) == ['a wet', 'b wet', 'c dry', 'd dry'], await page.ev(picked)
    await page.click(CROSS % 'dry')
    page.check(await page.wait("JSON.stringify(%s) === '[\"a wet\",\"b wet\",\"c \",\"d \"]'" % picked, 5), 'without dry, the objects are grouped %s' % await page.ev(picked))
    page.check(await page.wait("/'share' is indexed by 'Region', which does not cover every index of 'Object'.*missing c, d/.test(%s)" % PROBLEMS, 5), 'the model says of it: %s' % await page.ev(PROBLEMS))
    await page.key('z', META)
    page.check(await page.wait("JSON.stringify(%s) === '[\"a wet\",\"b wet\",\"c dry\",\"d dry\"]' && !document.querySelector('#error').textContent" % picked, 5), 'one Undo, and they are grouped %s: %s' % (await page.ev(picked), await page.ev(PROBLEMS)))
    page.check(await page.model() == was, 'the model is not as it was')
    await page.quiet()


# --- names and what is picked --------------------------------------------------------------------------------------------------------

async def a_name_that_is_read(browser):
    page = await holding(browser, NAMES)
    await page.click("document.querySelector('#blocklist .trow[data-key=Bio] .twisty')")
    await page.need(ROW % 'b:Bio.x', 'the sub-system does not open')
    # x in Bio is to be called k, which Bio.Dose reads at the top level.
    await settings(page, 'Bio.x')
    await named(page, 'k')
    page.check(not await told(page, "/^'Bio\\.Dose' reads 'k' of the top level, and a block called that in 'Bio' would be read in its place\\. Choose another name\\./"), 'the name of what is read: %s' % await page.ev(SAID))
    page.check(await page.ev(BOX % words('Name') + '.value') == 'x' and 'Bio.x' in await page.ev(ROWS), 'refused, the block is called %s' % await page.ev(BOX % words('Name') + '.value'))
    await left(page)
    # What Reduce is to read, from the list of what there is: two that are called Kd.
    await quietly(page)
    await settings(page, 'Bio.Sum')
    pick = BOX % words('Reduce')
    if not await page.ev('!!(%s) && [...(%s).options].some((o) => o.textContent === "Bio.Kd")' % (pick, pick)):
        pick = "[...document.querySelectorAll('dialog[open] select')].find((s) => [...s.options].some((o) => o.textContent === 'Bio.Kd'))"
    choose = "(() => { const s = %s; s.value = [...s.options].find((o) => o.textContent === '%s').value; s.dispatchEvent(new Event('change', { bubbles: true })); return true; })()"
    shows = '(%s).selectedOptions[0].textContent' % pick
    await page.ev(choose % (pick, 'Kd'))
    page.check(not await told(page, "/Kd/") and await page.ev(shows) == 'Bio.x', 'the Kd of the top level, which cannot be named from here: %s, and the list shows %s' % (await page.ev(SAID), await page.ev(shows)))
    await page.ev(choose % (pick, 'Bio.Kd'))
    page.check(await page.wait("%s === 'Bio.Kd'" % shows, 5), 'the list shows %s' % await page.ev(shows))
    await left(page)
    page.check((await page.model())['index_reductions'][0]['target'] in ('Kd', 'Bio.Kd'), 'what is reduced is %s' % (await page.model())['index_reductions'][0]['target'])
    await page.tab('table')
    await run(page)
    if not await page.ev("/Sum/.test(document.querySelector('#table-body thead')?.textContent ?? '')"):
        await page.click("document.querySelector('#blocklist .trow[data-key=\"b:Bio.Sum\"] .ttick')")
    await page.need("/Sum/.test(document.querySelector('#table-body thead')?.textContent ?? '')", 'the sum is not in the table')
    sums = await page.ev("(() => { const k = [...document.querySelectorAll('#table-body thead tr:last-child th')].findIndex((c) => /Sum/.test(c.textContent)); return [...document.querySelectorAll('#table-body tbody tr')].map((r) => Number(r.children[k].textContent)); })()")
    page.check(sums and set(sums) == {2}, 'Bio.Kd is 1 at both, and the sum of them %s' % sums)
    await page.quiet()


# --- blocks from a file --------------------------------------------------------------------------------------------------------------

def filed(folder, model, name='other.json'):
    path = os.path.join(folder, name)
    with open(path, 'w', encoding='utf-8') as f:
        json.dump(model, f)
    return path


IMPORT = "document.querySelector('dialog[open] .imp-foot .primary')"


async def brought(page):
    await page.need("/The model still builds/.test(%s.textContent)" % WINDOW, 'the window does not say that the model still builds: %s' % await page.ev("%s(%s)" % (TEXT, WINDOW)), 20)
    await page.click(IMPORT)
    await page.need(SHUT, 'the window stays')
    await page.need("document.querySelector('#import-report, .import-report')?.getClientRects().length", 'nothing is said of what came')


async def an_arrow_by_itself(browser):
    page = await browser.open('?model=exponential-decay.json&theme=light', prelude=GATES)
    with tempfile.TemporaryDirectory() as folder:
        await importing(page, filed(folder, {'name': 'Other', 'compartments': [{'name': 'P', 'initial': '3'}, {'name': 'Q', 'initial': '1'}],
                                             'transfers': [{'name': 'T', 'from': 'P', 'to': 'Q', 'rate': '0.1'}], 'simulation': {'end_time': 10}}))
        await page.click(button('None'))
        box = "[...document.querySelectorAll('dialog[open] .imp-row')].find((r) => r.title.startsWith('T')).querySelector('input')"
        await page.ev('%s.focus(); true' % box)
        await page.key(' ')
        await page.need("/3 blocks\\s*· 2 brought along/.test(%s(%s))" % (TEXT, WINDOW), 'its ends do not come along: %s' % await page.ev('%s(%s)' % (TEXT, WINDOW)))
        page.check(await page.ev("/Brought along: P, Q/.test(%s(%s))" % (TEXT, WINDOW)), 'which come along is not said')
        await brought(page)
    page.check(set('PQT') <= set(await page.ev(ROWS)), 'the model has %s' % await page.ev(ROWS))
    await run(page)
    await page.quiet()


async def lists_that_differ(browser):
    page = await holding(browser, SHORES)
    value = lambda name, *at: {'name': name, 'index_lists': ['Damp'], 'value': 1, 'entries': [{'index': {'Damp': i}, 'value': v} for i, v in at]}
    v, u = value('v', ('a', 4), ('e', 6)), value('u', ('a', 8))
    # As they were approved: the stamp is of the block as it stands.
    for block in (v, u):
        block['qa'] = {**LOCKED, 'stamp': await page.ev("import(new URL('src/domain/qa.js', location.href).href).then((m) => m.stamp(%s))" % json.dumps(block))}
    other = {'name': 'Other', 'index_lists': [listed('Object', ['a', 'b', 'e']), listed('Damp', ['a', 'e'], sub_set_of='Object'), listed('Season', ['winter', 'summer'])],
             'parameters': [v, u, {'name': 'w', 'index_lists': ['Season'], 'value': 1, 'entries': [{'index': {'Season': 'winter'}, 'value': 0}]}],
             'expressions': [{'name': 'Sum', 'equation': 'v * w', 'index_lists': ['Damp', 'Season']}], 'simulation': {'end_time': 10, 'time_unit': 'year', 'qa': True}}
    with tempfile.TemporaryDirectory() as folder:
        await importing(page, filed(folder, other))
        await page.need("/not in Object, so left out of Damp, and 1 value will be dropped/.test(%s(%s))" % (TEXT, WINDOW), 'what is left out is not said beforehand: %s' % await page.ev('%s(%s)' % (TEXT, WINDOW)))
        await brought(page)
    said = await page.ev(REPORT)
    page.check('Season (2), Damp (1) added' in said and '1 value per index is given for an index this model does not have, and could not be kept.' in said, 'of what came it is said %r' % said)
    now = await page.model()
    by = {l['name']: l for l in now['index_lists']}
    page.check([[i['name'] for i in by[n]['indices']] for n in ('Object', 'Damp', 'Season')] == [['a', 'b', 'c', 'd'], ['a'], ['winter', 'summer']] and by['Damp']['sub_set_of'] == 'Object',
               'the lists are %s' % {n: [i.get('name') for i in l['indices']] for n, l in by.items()})
    p = {b['name']: b for b in now['parameters']}
    page.check([p['v']['entries'], p['w']['entries']] == [v['entries'][:1], other['parameters'][2]['entries']], 'the values are %s and %s' % (p['v']['entries'], p['w']['entries']))
    # The one that came whole is what was approved, and locked; the other is not what was.
    page.check([bool(p[n].get('qa', {}).get('locked')) for n in ('u', 'v')] == [True, False], 'locked: u %s, v %s' % (p['u'].get('qa'), p['v'].get('qa')))
    await run(page)
    await page.quiet()


async def into_a_new_model(browser):
    ends = "[...[...document.querySelectorAll('#table-body tbody tr')].at(-1).children].map((c) => c.textContent)"
    page = await browser.open('?model=biosphere.json&theme=light', prelude=GATES)
    await run(page)
    await page.tab('table')
    first = await page.ev(ends)
    example = json.loads(await page.ev("fetch('examples/biosphere.json').then((r) => r.text())"))
    await page.click("document.querySelector('#new')")
    await page.need("document.title.startsWith('New model') && %s" % IDLE, 'there is no new model')
    with tempfile.TemporaryDirectory() as folder:
        await importing(page, filed(folder, example, 'biosphere.json'))
        await page.click(button('All'))
        await brought(page)
    page.check(await page.ev('%s.length' % ROWS) == 20 and not await page.ev("document.querySelector('#error').textContent"), '%d blocks, and %r' % (await page.ev('%s.length' % ROWS), await page.ev(PROBLEMS)))
    model = await page.model()
    coeff = next(b for b in model['parameters'] if b['name'] == 'doseCoeff')
    page.check(len(coeff['entries']) == 4 and model['nuclides'] == ['I-129', 'Cl-36', 'Tc-99', 'Se-79'], 'of %s the coefficients %s came' % (model.get('nuclides'), coeff.get('entries')))
    # Run as long and by the same settings, it comes to the same.
    await page.apply('Object.assign(m.simulation, %s)' % json.dumps(example['simulation']))
    await page.tab('table')
    await run(page)
    head = "[...document.querySelectorAll('#table-body thead tr:last-child th')].length"
    if await page.ev(head) != len(first):
        for name in await page.ev(ROWS):
            on = "document.querySelector('#blocklist .trow[data-key=\"b:%s\"] .ttick')" % name
            if await page.ev("!!(%s) && (%s).getAttribute('aria-pressed') !== String(%s)" % (on, on, 'true' if name == 'Well' else 'false')):
                await page.click(on)
    page.check(await page.wait('JSON.stringify(%s) === %s' % (ends, words(json.dumps(first, ensure_ascii=False, separators=(',', ':')))), 10), 'the last row is %s, and the example\u2019s %s' % (await page.ev(ends), first))
    await page.quiet()


# --- what a kind of block has --------------------------------------------------------------------------------------------------------

async def a_function(browser):
    page = await holding(browser, NAMES)
    items = "[...document.querySelectorAll('.menu-panel [role=menuitem]')].map((n) => n.textContent)"
    has = "[...document.querySelectorAll('dialog[open] .insp-label, dialog[open] .insp-check, dialog[open] summary')].map((n) => n.textContent.trim())"
    seen = {}
    for name in ('twice', 'k'):
        await settings(page, name)
        labels = await page.ev(has)
        await left(page)
        await page.click(ROW % ('b:' + name), button='right')
        await page.need("document.querySelector('.menu-panel [role=menuitem]')", 'no menu opens')
        seen[name] = [labels, await page.ev(items)]
        await page.key('Escape')
        await page.need("!document.querySelector('.menu-panel [role=menuitem]')", 'the menu stays')
    labels, menu = seen['twice']
    page.check([t for t in labels if t != 'Sub-system'][:4] == ['Name', 'Unit', 'Parameters', 'Body'] and not [t for t in labels if t.startswith(('Indexed by', 'Values per index', 'Enabled', 'At the start'))], 'the window of a function has %s' % labels)
    page.check('Disable' not in menu, 'the menu of a function has %s' % menu)
    labels, menu = seen['k']
    page.check('Indexed by' in labels and 'Enabled' in labels and 'Disable' in menu, 'a parameter has %s and %s' % (labels, menu))
    await page.quiet()


async def a_kind_by_itself(browser):
    chip = "document.querySelector('.search-kinds .search-chip[data-chipvalue=%s]')"
    for model, kinds in (('farfield.json', {'farfield': ['Rock'], 'event': None}), ('waste-packages.json', {'waste_package': ['Canisters'], 'event': ['Glaciation', 'Quake'], 'farfield': None})):
        page = await browser.open('?model=%s&theme=light' % model)
        rows = await page.ev(ROWS)
        await page.click("document.querySelector('#sidebar .search-toggle')")
        for kind, names in kinds.items():
            await page.need(chip % kind, 'there is no %s among the kinds' % kind)
            if names is None:
                page.check(await page.ev(chip % kind + '.disabled'), '%s has no %s, and it can be asked for' % (model, kind))
                continue
            await page.click(chip % kind)
            page.check(await page.wait('JSON.stringify(%s) === %s' % (ROWS, words(json.dumps(names, separators=(',', ':')))), 5), 'by themselves the %s are %s' % (kind, await page.ev(ROWS)))
            await page.click(chip % kind)
            await page.need('%s.length === %d' % (ROWS, len(rows)), 'the others do not come back')
        await page.quiet()
        await page.close()


main(a_part_of_a_list, a_lock_and_what_follows, an_index_of_a_grouping, a_name_that_is_read, an_arrow_by_itself, lists_that_differ, into_a_new_model, a_function, a_kind_by_itself)
