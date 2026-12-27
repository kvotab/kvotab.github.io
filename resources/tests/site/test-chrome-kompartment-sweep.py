"""Kompartment: a parameter sweep -- which values of what, and what the outputs make of them.

The arithmetic is in kompartment/test/sweep.js: which values a row comes to, where each run lies along it, and that a
swept run is the ordinary run at that value. This is the two windows (kompartment/src/ui/sweepdialog.js) with real
presses and keys, and what they share with the other analyses' windows:

  - the window that asks begins with what is selected, says what each row comes to as it is typed and why it comes to
    nothing, and what the runs will cost; what was typed for one input is there when it is chosen again; two inputs are
    never the same number; the row over an input given as a list of values goes from the least of them to the greatest;
  - the answer is drawn at once in its full size, whichever output, reading and picture is chosen, and says what is worth
    saying of it: an output the input does not reach, one that is the same at every value, a value outside the row;
  - a value is picked in the table, with the arrow keys and on the chart; the model is run at it and is not changed, or
    is given it, as one step to undo; a locked parameter is not;
  - the window opens again as it was left, and says that the model has changed since; what was swept is saved with the
    model; when the runs are gone it keeps what it shows and says so;
  - the chart and the numbers can be saved and copied from a menu in the window, and Esc shuts the menu and not the window;
  - in the windows of the other analyses too: the keyboard begins in the first box, Enter runs, a number that cannot be
    used is seen before anything is run with it, and a list keeps the keyboard while the answer is worked out;
  - more of them than a drop-down holds are searched word by word in a window over this one, all of it from the keyboard;
  - on a phone, upright and on its side, all of it can be reached.

The clipboard and the files are the test's own: nothing is read from or written to the ones of the computer it runs on.

Serve the repository and start headless Chrome (the recipe is in README.md), by default on ports 8765 and 9222;
SITE_HTTP_PORT and SITE_CDP_PORT choose others. Exit status is 0 when every check passes.
"""
import json
import re
from kompartment_driver import IDLE, META, NOTICE, RAN, main

WINDOW = "[...document.querySelectorAll('dialog[open]')].at(-1)"
SHUT = "!document.querySelector('dialog[open]')"
ASKING = "!!document.querySelector('dialog[open] .sweep-axis')"
ANSWER = "!!document.querySelector('dialog[open] .sweep-table')"
AT = "document.activeElement?.getAttribute('aria-label')"
#: What the page would put on the clipboard is kept here instead.
CLIPBOARD = "Object.defineProperty(Navigator.prototype, 'clipboard', { configurable: true, get: () => ({ writeText: async (t) => { window.__copied = t; } }) });"
#: The rows of the table, the first column without the word that marks the model's own.
ROWS = "[...document.querySelectorAll('dialog[open] .sweep-table tbody tr')].map((r) => [r.querySelector('th .mono').textContent, ...[...r.querySelectorAll('td')].map((c) => c.textContent)])"
HEADS = "[...document.querySelectorAll('dialog[open] .sweep-table thead th')].map((h) => h.textContent)"
#: The row picked, by its value; the one that is the model's own; the value in the box, if any, that is marked with its line.
PICKED = "(document.querySelector('dialog[open] .sweep-table tr.is-on th .mono')?.textContent ?? null)"
OWN = "[...document.querySelectorAll('dialog[open] .sweep-table tr.is-own th')].map((h) => h.textContent)"
SAYS = "document.querySelector('dialog[open] .sweep-pick p').textContent"
NOTE = "document.querySelector('dialog[open] .sens-note').textContent"
TITLE = WINDOW + ".querySelector('.modal-title').textContent"
SUB = WINDOW + ".querySelector('.modal-sub').textContent"
LEGEND = "[...document.querySelectorAll('dialog[open] .sweep-picture .legend-item')].map((l) => l.textContent)"
#: How big the chart is drawn, and how much of it is something else than its ground: nothing drawn is nought.
DRAWN = """(() => { const c = document.querySelector('dialog[open] .sweep-chart canvas'), b = c.getBoundingClientRect();
  if (b.width < 100 || c.width < 100) return { width: b.width, inked: 0 };
  const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0;
  for (let i = 0; i < d.length; i += 4) if (d[i] !== d[0] || d[i + 1] !== d[1] || d[i + 2] !== d[2]) n++;
  return { width: b.width, inked: n / (c.width * c.height) }; })()"""
IS_DRAWN = "(({ width, inked }) => width > 250 && inked > 0.005)(%s)" % DRAWN
#: Where on the chart there is something in a colour, from the top of it: the lines, but not the axes, the letters or the mark of the model's own.
COLOURED = """(() => { const c = document.querySelector('dialog[open] .sweep-chart canvas'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
  let [top, foot] = [Infinity, -Infinity];
  for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 128 && Math.max(d[i], d[i + 1], d[i + 2]) - Math.min(d[i], d[i + 1], d[i + 2]) > 60) { const y = Math.floor(i / 4 / c.width); top = Math.min(top, y); foot = Math.max(foot, y); }
  return foot < 0 ? null : [top / c.height, foot / c.height]; })()"""


def item(label):
    return "[...document.querySelectorAll('.menu-panel .menu-item')].find((b) => b.textContent.trim().startsWith(%s))" % json.dumps(label)


def button(text):
    return "[...%s.querySelectorAll('button')].find((b) => !b.hidden && b.textContent.trim() === %s)" % (WINDOW, json.dumps(text))


def field(label):
    return "%s.querySelector('[aria-label=%s]')" % (WINDOW, json.dumps(label))


def says(n=0):
    """What is said of a row of values."""
    return "document.querySelectorAll('dialog[open] .sweep-said')[%d].textContent" % n


async def analyse(page, label='Parameter sweep…', there=ASKING):
    await page.click("document.querySelector('#analyse')")
    await page.click(item(label))
    await page.need(there, '%s opens no window' % label)


async def pick(page, label, text):
    """A choice in a drop-down, as made with the keyboard: the list has it all along."""
    done = await page.ev("""(() => { const s = %s; if (!s) return 'there is no such list'; const o = [...s.options].find((x) => x.textContent.trim() === %s);
      if (!o) return 'it has only ' + [...s.options].map((x) => x.textContent).join(', ');
      s.focus(); s.value = o.value; s.dispatchEvent(new Event('input', { bubbles: true })); s.dispatchEvent(new Event('change', { bubbles: true })); return null; })()""" % (field(label), json.dumps(text)))
    if done:
        raise AssertionError('%s cannot be %s: %s' % (label, text, done))


async def write(page, label, text, leave=False):
    """What is in a box typed over; and the box left, with Tab."""
    await page.click(field(label))
    await page.key('a', META)
    await page.type(text)
    if leave:
        await page.key('Tab')


async def run(page):
    await page.click(button('Run'))
    await page.need(ANSWER, 'the sweep has no answer')


async def swept(browser, *axes, model='biosphere.json', prelude='', **more):
    """A window with an answer in it: each axis an input and its values."""
    page = await browser.open('?model=%s&theme=light' % model, prelude=CLIPBOARD + prelude, **more)
    await analyse(page)
    for n, (label, values) in enumerate(axes):
        name = 'Input' if len(axes) == 1 else 'First input' if n == 0 else 'Second input'
        if n:
            await page.click(button('Vary a second input with it'))
            await page.need("document.querySelectorAll('.sweep-axis').length === 2", 'there is no second input')
        await pick(page, 'Input' if not n else name, label)
        await pick(page, '%s: values' % ('Input' if not n else name), 'typed one by one')
        await write(page, '%s: the list of values' % ('Input' if not n else name), values)
    await run(page)
    return page


async def on_chart(page, share):
    """A press on the chart so far along it."""
    x, y, w, h = await page.ev("(() => { const b = document.querySelector('dialog[open] .sweep-chart canvas').getBoundingClientRect(); return [b.x, b.y, b.width, b.height]; })()")
    await page.mouse('mouseMoved', x + w * share, y + h / 2)
    await page.mouse('mousePressed', x + w * share, y + h / 2, 'left', 1)
    await page.mouse('mouseReleased', x + w * share, y + h / 2, 'left', 1)


# --- what is asked for --------------------------------------------------------------------------------------------------

async def asking(browser):
    page = await browser.open('?model=biosphere.json&theme=light')
    await analyse(page)
    page.check(await page.ev(AT) == 'Input', 'the keyboard is in %s' % await page.ev(AT))
    page.check(await page.ev(field('Input') + '.value') == 'leachRate, every index at once', 'it begins with %s' % await page.ev(field('Input') + '.value'))
    page.check('4 values of leachRate' in await page.ev("document.querySelector('.sweep-own').textContent"), 'the model\'s own: %s' % await page.ev("document.querySelector('.sweep-own').textContent"))
    summary = "document.querySelector('dialog[open] .prob-summary').textContent"
    page.check((await page.ev(says())).startswith('0.1, 0.158, 0.251') and (await page.ev(summary)).startswith('12 runs'), 'the row is %s; %s' % (await page.ev(says()), await page.ev(summary)))

    await pick(page, 'Input', 'geoTransit')
    page.check(await page.ev(AT) == 'Input', 'after a choice the keyboard is in %s' % await page.ev(AT))
    own = await page.ev("document.querySelector('.sweep-own').textContent")
    page.check('The model has 2e-4 1/year.' in own and '1st percentile' in own, 'of geoTransit it says %s' % own)

    # Said as it is typed, with a comma; the box shows a point when it is left.
    await write(page, 'Input: from', '0,0001')
    page.check((await page.ev(says())).startswith('1e-4, '), 'typed with a comma the row begins %s' % await page.ev(says()))
    await write(page, 'Input: to', '0,001', leave=True)
    await write(page, 'Input: how many values', '5', leave=True)
    page.check(await page.ev(field('Input: from') + '.value') == '0.0001' and await page.ev(says()) == '1e-4, 1.78e-4, 3.16e-4, 5.62e-4, 0.001', 'the row is %s' % await page.ev(says()))
    page.check((await page.ev(summary)).startswith('6 runs'), 'five values come to %s' % await page.ev(summary))
    # Two hundred of them at the most, and neither a word nor the same place twice.
    off = button('Run') + '.disabled'
    for label, text, why in (('Input: how many values', '201', 'From 2 to 200'), ('Input: how many values', '5', None), ('Input: to', 'lots', '“lots” is not a number'),
                             ('Input: to', '0.0001', 'begin and end at the same place'), ('Input: to', '-1', 'the same side of zero'), ('Input: to', '', 'Say where the values end')):
        await write(page, label, text)
        said = await page.ev(says())
        page.check((why in said and await page.ev(off)) if why else not await page.ev(off), '%s = %r is answered %r, Run off: %s' % (label, text, said, await page.ev(off)))
    page.check('when there are values to run' in await page.ev(summary), 'with nothing to run the cost is %s' % await page.ev(summary))
    await write(page, 'Input: to', '0.01', leave=True)
    page.check(not await page.ev(off) and not await page.ev("document.querySelector('.sweep-said').classList.contains('is-wrong')"), 'put right, it is still wrong')
    # A comma that others read as thousands is said to be a decimal mark.
    await pick(page, 'Input: values', 'evenly')
    await write(page, 'Input: to', '1,500', leave=True)
    page.check(await page.wait("!document.querySelector('.sweep-comma').hidden && document.querySelector('.sweep-comma').textContent.includes('1.5')", 5), 'of 1,500 nothing is said')

    # What was typed for one input is its own.
    await pick(page, 'Input', 'intake')
    page.check(await page.ev(field('Input: to') + '.value') != '1.5', 'intake has the values typed for geoTransit')
    await write(page, 'Input: from', '0.2', leave=True)
    await pick(page, 'Input', 'geoTransit')
    page.check(await page.ev(field('Input: to') + '.value') == '1.5' and await page.ev(field('Input: values') + '.value') == 'even', 'geoTransit has lost what was typed for it')

    # A list begins as the row it takes the place of.
    await pick(page, 'Input', 'intake')
    await pick(page, 'Input: values', 'typed one by one')
    page.check((await page.ev(field('Input: the list of values') + '.value')).startswith('0.2, '), 'the list begins %s' % await page.ev(field('Input: the list of values') + '.value'))
    await write(page, 'Input: the list of values', '1 0,5; 0.25')
    page.check(await page.ev(says()) == '0.25, 0.5, 1' and (await page.ev(summary)).startswith('4 runs'), 'the list comes to %s, %s' % (await page.ev(says()), await page.ev(summary)))
    height = await page.ev(field('Input: the list of values') + '.getBoundingClientRect().height')
    page.check(height < 90, 'the box for a list is %d px high' % height)

    # A second one, which is another number.
    await pick(page, 'Input', 'Kd, every index at once')
    await page.click(button('Vary a second input with it'))
    await page.need("document.querySelectorAll('.sweep-axis').length === 2", 'there is no second input')
    offered = await page.ev("[...%s.options].map((o) => o.textContent)" % field('Second input'))
    page.check('geoTransit' in offered and not [o for o in offered if o.startswith('Kd')], 'beside every Kd there are %s' % offered)
    first = await page.ev("[...%s.options].map((o) => o.textContent)" % field('First input'))
    chosen = await page.ev(field('Second input') + '.value')
    page.check(chosen not in first, 'the first can be the same number as the second, %s' % chosen)
    await pick(page, 'Second input', 'soilLeach')
    await write(page, 'Second input: how many values', '9')
    page.check('From 2 to 8' in await page.ev(says(1)) and await page.ev(off), 'nine of the second are answered %s' % await page.ev(says(1)))
    await write(page, 'Second input: how many values', '3', leave=True)
    page.check((await page.ev(summary)).startswith('34 runs') and 'each of the 11 factors on Kd at each of the 3 values of soilLeach' in await page.ev(summary), 'eleven at three is said to be %s' % await page.ev(summary))
    await page.click(button('Remove'))
    page.check(await page.wait("document.querySelectorAll('.sweep-axis').length === 1", 5) and (await page.ev(summary)).startswith('12 runs'), 'the second cannot be taken away')
    await page.click(button('Vary a second input with it'))
    page.check(await page.wait("%s?.value === 'soilLeach'" % field('Second input'), 5), 'taken up again the second is %s' % await page.ev(field('Second input') + '?.value'))
    await page.key('Escape')
    await page.need(SHUT, 'Esc does not close the window')

    # Begun with the block that is selected, and otherwise as it was left.
    await analyse(page)
    page.check(await page.ev("[%s?.value, %s?.value]" % (field('First input'), field('Second input'))) == ['Kd, every index at once', 'soilLeach'], 'opened again it asks about %s' % await page.ev("[...document.querySelectorAll('.sweep-axis select')].map((s) => s.value)"))
    await page.click("%s.querySelector('.info-btn')" % WINDOW)
    page.check(await page.wait("document.querySelector('dialog[open] .info-panel')?.textContent.includes('by equal factors')", 5), 'the (i) says nothing of the values')
    await page.key('Escape')
    await page.click(button('Cancel'))
    await page.need(SHUT, 'Cancel does not close the window')
    page.check(await page.ev("document.querySelector('#undo').disabled"), 'asking for a sweep changed the model')
    await page.click("document.querySelector('.trow[data-key=\"b:wellVolume\"]')")
    await analyse(page)
    page.check(await page.ev(field('Input') + '?.value') == 'wellVolume', 'with wellVolume selected it asks about %s' % await page.ev(field('Input') + '?.value'))
    await page.quiet()


async def given_as_a_list(browser):
    """An input whose spread is a hundred values in no order: its row goes from the least of them to the greatest, and not
    from the one that stands first to the one that stands last."""
    page = await browser.open('?model=biosphere.json&theme=light')
    for inorder in ('true', 'false'):
        await page.apply("m.parameters.find((p) => p.name === 'geoTransit').pdf = { kind: 'pg', values: "
                         "Array.from({ length: 100 }, (_, i) => Number((1e-5 * (1 + (i * 37 + 12) %% 100)).toPrecision(3))), inorder: %s, pos: 0 }" % inorder)
        await page.click("document.querySelector('.trow[data-key=\"b:geoTransit\"]')")
        await analyse(page)
        ends = await page.ev("[%s.value, %s.value]" % (field('Input: from'), field('Input: to')))
        page.check([float(v) for v in ends] == [1e-5, 9.9e-4], 'in order %s: the row goes from %s to %s' % (inorder, *ends))
        own = await page.ev("document.querySelector('.sweep-own').textContent")
        page.check('1e-5 at its 1st percentile and 9.9e-4 at its 99th' in own, 'in order %s: %s' % (inorder, own))
        await run(page)
        rows = [float(r[0]) for r in await page.ev(ROWS)]
        page.check(len(rows) >= 11 and rows == sorted(rows) and (rows[0], rows[-1]) == (1e-5, 9.9e-4), 'in order %s: it was run at %s' % (inorder, rows))
        await page.key('Escape')
        await page.need(SHUT, 'Esc does not close the answer')
    await page.quiet()


# --- what comes of it ---------------------------------------------------------------------------------------------------

async def answering(browser):
    # The dose is in proportion to what is drunk, and to nothing else of the model.
    page = await swept(browser, ('intake', '0.3 0.6 0.9 1.2'))
    page.check(await page.wait(IS_DRAWN, 5), 'the chart is not drawn: %s' % await page.ev(DRAWN))
    page.check(await page.ev(TITLE) == 'Dose [I-129] against intake', 'the title is %s' % await page.ev(TITLE))
    page.check('Well [I-129] would have been shown first, but it is the same at every value.' in await page.ev(NOTE), 'why it is the dose is not said: %s' % await page.ev(NOTE))
    page.check(await page.ev(HEADS) == ['intake (m^3/year)', 'Dose [I-129]', '× the model’s own'], 'the columns are %s' % await page.ev(HEADS))
    rows = await page.ev(ROWS)
    page.check([(r[0], r[2]) for r in rows] == [('0.3', '0.5'), ('0.6', '1'), ('0.9', '1.5'), ('1.2', '2')], 'the dose is not in proportion: %s' % rows)
    page.check(await page.ev(OWN) == ['0.6the model’s own'], 'the model\'s own row is %s' % await page.ev(OWN))
    page.check((await page.ev(SUB)).startswith('5 runs'), 'the subtitle is %s' % await page.ev(SUB))
    page.check(await page.wait(NOTICE + ".startsWith('Sweep: 5 runs in ')", 5), 'the runs are not told of: %s' % await page.ev(NOTICE))

    # Picked by a press on a row, by the arrows, and on the chart; the model's own is nothing to go on to.
    off = "[%s.disabled, %s.disabled].join()" % (button('Run at this value'), button('Use this value'))
    page.check(await page.ev(off) == 'true,true' and 'Press a value' in await page.ev(SAYS), 'before a pick: %s, %s' % (await page.ev(off), await page.ev(SAYS)))
    row = "[...document.querySelectorAll('dialog[open] .sweep-table tbody tr')][%d]"
    await page.click(row % 2 + ".querySelector('td')")
    page.check(await page.wait(PICKED + " === '0.9'", 5), 'a press on a row picks %s' % await page.ev(PICKED))
    said = await page.ev(SAYS)
    page.check(said.startswith('intake = 0.9: ') and said.endswith('Sv/year, 1.5 times what it is at the model’s own.') and await page.ev(off) == 'false,false', 'it says %s' % said)
    await page.key('ArrowDown')
    page.check(await page.wait(PICKED + " === '1.2'", 5), 'the arrow does not go on from the row that was pressed: %s' % await page.ev(PICKED))
    await page.click(row % 0 + ".querySelector('input')")
    await page.key('ArrowDown')
    page.check(await page.wait(PICKED + " === '0.6'", 5) and await page.ev(off) == 'true,true' and 'which is what the model has' in await page.ev(SAYS), 'the arrow picks %s, %s' % (await page.ev(PICKED), await page.ev(SAYS)))
    await page.key('ArrowDown')
    await page.key('ArrowDown')
    page.check(await page.wait(PICKED + " === '1.2'", 5), 'the arrows go to %s' % await page.ev(PICKED))
    await on_chart(page, 0.14)
    page.check(await page.wait(PICKED + " === '0.3'", 5), 'a press at the left of the chart picks %s' % await page.ev(PICKED))
    await on_chart(page, 0.78)
    page.check(await page.wait(PICKED + " === '1.2'", 5), 'a press at the right of the chart picks %s' % await page.ev(PICKED))

    # Another reading and another output, read off the same runs: the chart in its size each time, the keyboard where it was.
    async def shown(what):
        page.check(await page.wait(IS_DRAWN, 5), '%s: the chart is not drawn: %s' % (what, await page.ev(DRAWN)))
    await pick(page, 'Reading', 'time of the peak')
    page.check(await page.wait(HEADS + ".length === 2 && %s.every((r) => r[1] === %s[0][1])" % (ROWS, ROWS), 10), 'when it peaks: %s' % await page.ev(ROWS))
    page.check(await page.wait(AT + " === 'Reading'", 5), 'the keyboard went from the list to %s' % await page.ev(AT))
    page.check('is the same at every value of intake, to five figures' in await page.ev(NOTE), 'when it peaks does not depend on what is drunk, and that is not said: %s' % await page.ev(NOTE))
    await shown('the time of the peak')
    await pick(page, 'Output', 'Dose [Cl-36]')
    page.check(await page.wait(TITLE + " === 'Dose [Cl-36] against intake'", 10) and await page.ev(AT) == 'Output', 'another output: %s, the keyboard in %s' % (await page.ev(TITLE), await page.ev(AT)))
    await shown('another output')
    await pick(page, 'Reading', 'peak')
    await page.need(HEADS + '.length === 3', 'the reading is not back')
    await page.click(field('every index of Radionuclides'))
    page.check(await page.wait(HEADS + ".join() === 'intake (m^3/year),Dose [I-129],Dose [Cl-36],Dose [Tc-99],Dose [Se-79]'", 10), 'every nuclide: %s' % await page.ev(HEADS))
    page.check(await page.ev(LEGEND) == ['Dose [I-129]', 'Dose [Cl-36]', 'Dose [Tc-99]', 'Dose [Se-79]', 'the model’s own'], 'the key is %s' % await page.ev(LEGEND))
    await shown('every nuclide')

    # Over time: a curve for each value, and a press takes a time.
    await page.click(button('Over time'))
    page.check(await page.wait(LEGEND + ".join('|') === 'intake = 0.3|intake = 0.6|intake = 0.9|intake = 1.2|the model’s own values'", 10), 'over time the key is %s' % await page.ev(LEGEND))
    await shown('over time')
    page.check(await page.ev("document.querySelectorAll('dialog[open] .sweep-table tbody .series-swatch').length") == 4, 'the rows do not say which curve is theirs')
    await on_chart(page, 0.6)
    page.check(await page.wait(field('Reading') + ".selectedOptions[0].textContent === 'value at a time' && !%s.disabled" % field('Time'), 10), 'a press on the curves does not take its time: %s' % await page.ev(field('Reading') + '.selectedOptions[0].textContent'))
    page.check([r[2] for r in await page.ev(ROWS)] == ['0.5', '1', '1.5', '2'], 'at a time the dose is not in proportion: %s' % await page.ev(ROWS))
    await shown('at a time')
    await page.click(field('Logarithmic axis up'))
    page.check(await page.wait("!%s.checked" % field('Logarithmic axis up'), 5), 'the axis stays logarithmic')
    await shown('on an even axis')
    await page.click(button('Against the input'))
    await page.need(button('Against the input') + ".getAttribute('aria-pressed') === 'true'", 'there is no way back from the curves')
    await shown('against the input again')
    await page.click(button('Close'))
    page.check(await page.wait(SHUT, 5), 'Close does not close it')
    await page.quiet()


async def two_inputs(browser):
    # The dose goes as what is drunk over the volume of the well, as long as the water leaves it fast.
    page = await swept(browser, ('intake', '0.3 0.6 1.2'), ('wellVolume', '2500 10000'))
    page.check((await page.ev(SUB)).startswith('7 runs') and await page.ev(TITLE) == 'Dose [I-129] against intake, for each of 2 values of wellVolume', 'it is called %s, %s' % (await page.ev(TITLE), await page.ev(SUB)))
    page.check(await page.ev(HEADS) == ['intake (m^3/year)', 'wellVolume = 2500', 'wellVolume = 10000'], 'the columns are %s' % await page.ev(HEADS))
    page.check(await page.ev(LEGEND) == ['wellVolume = 2500', 'wellVolume = 10000', 'the model’s own'], 'the key is %s' % await page.ev(LEGEND))
    page.check('with wellVolume = 5000 m^3' in await page.ev(NOTE), 'which volume the point has is not said: %s' % await page.ev(NOTE))
    page.check(await page.wait(IS_DRAWN, 5), 'the chart is not drawn: %s' % await page.ev(DRAWN))
    ratio = await page.ev("(() => { const n = %s.map((r) => r.slice(1).map(Number)); return n.map(([a, b]) => a / b); })()" % ROWS)
    page.check(all(3.9 < r < 4.1 for r in ratio), 'a well four times as large does not have a quarter of the dose: %s' % ratio)

    # A press on a cell is of its line too; the curves are of one value of the second.
    await page.click("[...document.querySelectorAll('dialog[open] .sweep-table tbody tr')][2].querySelectorAll('td')[1]")
    page.check(await page.wait(SAYS + ".startsWith('intake = 1.2, wellVolume = 10000: ')", 5), 'the cell picked is %s' % await page.ev(SAYS))
    page.check(await page.ev("[...document.querySelectorAll('dialog[open] .sweep-table td.is-on')].map((c) => c.closest('tr').rowIndex + ',' + c.cellIndex).join('|')") == '3,2', 'another cell is marked')
    await page.click(button('Over time'))
    await page.need(LEGEND + ".includes('the model’s own values')", 'there are no curves')
    page.check(await page.ev(field('The second input’s value') + '.value') == 'wellVolume = 10000', 'the curves are at %s' % await page.ev(field('The second input’s value') + '.value'))
    await page.click("[...document.querySelectorAll('dialog[open] .sweep-bar button')].find((b) => b.textContent.startsWith('Save'))")
    await page.click("[...document.querySelectorAll('.menu-panel .menu-item')].filter((b) => b.textContent.trim() === 'Copy').at(-1)")
    await page.need("(window.__copied ?? '').startsWith('Time (year)\\tintake = 0.3\\t')", 'the curves are not copied')
    peaks = await page.ev("(() => { const r = window.__copied.trim().split('\\n').slice(1).map((l) => l.split('\\t').map(Number)); return [1, 2, 3].map((k) => Math.max(...r.map((l) => l[k]))); })()")
    page.check(all(abs(a / float(r[2]) - 1) < 1e-3 for a, r in zip(peaks, await page.ev(ROWS))), 'the curves peak at %s, and the column of their line has %s' % (peaks, await page.ev(ROWS)))
    await pick(page, 'The second input’s value', 'wellVolume = 2500')
    page.check(await page.wait(SAYS + ".startsWith('intake = 1.2, wellVolume = 2500: ')", 5) and await page.wait(IS_DRAWN, 5), 'at the other volume it is %s, %s' % (await page.ev(SAYS), await page.ev(DRAWN)))
    await pick(page, 'The second input’s value', 'wellVolume = 10000')
    await page.need(SAYS + ".startsWith('intake = 1.2, wellVolume = 10000: ')", 'the volume does not go back')
    await page.click(button('Use these values'))
    await page.need(SHUT, 'the window stays')
    model = {p['name']: p['value'] for p in (await page.model())['parameters'] if 'value' in p}
    page.check((model['intake'], model['wellVolume']) == (1.2, 10000), 'the model has %s and %s' % (model['intake'], model['wellVolume']))
    await page.click("document.querySelector('#undo')")
    model = {p['name']: p['value'] for p in (await page.model())['parameters'] if 'value' in p}
    page.check((model['intake'], model['wellVolume']) == (0.6, 5000), 'one undo leaves %s and %s' % (model['intake'], model['wellVolume']))
    await page.quiet()


async def to_the_model(browser):
    page = await swept(browser, ('geoTransit', '0.0001 0.0002 0.001'))
    await pick(page, 'Reading', 'value at the end')
    await page.need("document.querySelector('.sweep-chart canvas').getAttribute('aria-label').startsWith('Well [I-129], value at the end')", 'the reading is not there')
    await page.click("[...document.querySelectorAll('dialog[open] .sweep-table tbody tr')][2].querySelector('td')")
    await page.need(PICKED + " === '0.001'", 'nothing is picked')
    there = (await page.ev(ROWS))[2][1]

    # Run at it: the run is of that value, the model is as it was, and what was swept is saved with it.
    await page.click(button('Run at this value'))
    page.check(await page.wait(NOTICE + ".includes('The model itself is untouched')", 10) and 'geoTransit = 0.001' in await page.ev(NOTICE), 'it is not said what was run: %s' % await page.ev(NOTICE))
    await page.need(RAN, 'nothing was run')
    await page.tab('table')
    last = "[...document.querySelectorAll('#table-body tbody tr')].at(-1)?.children[1]?.textContent"
    # As many figures as each of them has.
    same = "(() => { const a = Number(%s), b = Number(%s); return Math.abs(a - b) <= 5e-4 * Math.abs(b); })()" % (last, json.dumps(there))
    page.check(await page.wait(same, 10), 'run at it the well ends at %s, and in the sweep at %s' % (await page.ev(last), there))
    model = await page.model()
    page.check(next(p for p in model['parameters'] if p['name'] == 'geoTransit')['value'] == 0.0002, 'running at a value changed the model')
    page.check(model['simulation'].get('sweep') == {'axes': [{'of': 'geoTransit', 'values': [0.0001, 0.0002, 0.001]}]}, 'saved with the model: %s' % model['simulation'].get('sweep'))

    # Opened again as it was left; an edit since is said; and given to the model, one undo takes it back.
    await analyse(page, 'Parameter sweep result…', ANSWER)
    page.check(await page.ev(field('Reading') + '.selectedOptions[0].textContent') == 'value at the end', 'opened again it reads the %s' % await page.ev(field('Reading') + '.selectedOptions[0].textContent'))
    page.check(await page.ev(PICKED) == '0.001' and 'before the latest edits' not in await page.ev(SUB), 'opened again %s is picked, %s' % (await page.ev(PICKED), await page.ev(SUB)))
    await page.click(button('Use this value'))
    page.check(await page.wait(NOTICE + ".includes('One undo takes it back')", 10), 'it is not said that the model has it: %s' % await page.ev(NOTICE))
    page.check('geoTransit = 0.001' in await page.ev("document.querySelector('#undo').title"), 'the step is called %s' % await page.ev("document.querySelector('#undo').title"))
    page.check(next(p for p in (await page.model())['parameters'] if p['name'] == 'geoTransit')['value'] == 0.001, 'the model does not have it')
    await analyse(page, 'Parameter sweep result…', ANSWER)
    page.check('before the latest edits' in await page.ev(SUB), 'it is not said that the model has changed since: %s' % await page.ev(SUB))
    await page.key('Escape')
    await page.need(SHUT, 'Esc does not close the answer')
    await page.click("document.querySelector('#undo')")
    page.check(next(p for p in (await page.model())['parameters'] if p['name'] == 'geoTransit')['value'] == 0.0002, 'one undo does not take it back')

    # Another model has nothing of it.
    await page.pick('decay-chain.json')
    await page.need("document.title.startsWith('Decay chain') || !document.title.startsWith('Repository')", 'the example does not open')
    await page.click("document.querySelector('#analyse')")
    page.check(await page.ev(item('Parameter sweep result…') + ".matches(':disabled, [aria-disabled=\"true\"]')"), 'another model has the answer of the last')
    await page.key('Escape')
    await page.quiet()


async def locked(browser):
    # A parameter that was approved and locked is not written, and the reader is told.
    page = await browser.open('?model=biosphere.json&theme=light')
    await page.apply("m.simulation.qa = true; const p = m.parameters.find((x) => x.name === 'intake'); p.qa = { status: 'approved', reviewer: 'A. Reader', at: '2026-12-01', locked: true }")
    await analyse(page)
    await pick(page, 'Input', 'intake')
    await run(page)
    await page.click("[...document.querySelectorAll('dialog[open] .sweep-table tbody tr')][0].querySelector('td')")
    await page.need(button('Use this value') + '.disabled === false', 'nothing is picked')
    await page.click(button('Use this value'))
    page.check(await page.wait("/lock/i.test(%s)" % NOTICE, 10), 'nothing is said of the lock: %s' % await page.ev(NOTICE))
    page.check(next(p for p in (await page.model())['parameters'] if p['name'] == 'intake')['value'] == 0.6, 'a locked parameter was written')
    await page.quiet()


async def out_of_it(browser):
    page = await swept(browser, ('intake', '0.3 0.6 1.2'), files=True)
    save = "[...document.querySelectorAll('dialog[open] .sweep-bar button')].find((b) => b.textContent.startsWith('Save'))"
    panel = "document.querySelector('.menu-panel')"
    await page.click(save)
    await page.need(panel, 'Save opens no menu')
    # In the window, where it can be seen and pressed; Esc and a press beside it are the menu's.
    page.check(await page.ev("(() => { const i = %s, b = i.getBoundingClientRect(), on = document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2); return i.contains(on); })()" % item('Save as CSV…')), 'the menu is behind the window')
    heads = await page.ev("[...document.querySelectorAll('.menu-panel .menu-heading')].map((h) => h.textContent)")
    page.check(heads == ['The chart', 'The table'], 'the menu has %s' % heads)
    await page.key('Escape')
    page.check(await page.wait('!' + panel, 5) and await page.ev(ANSWER), 'Esc in the menu shuts the window')
    await page.click(save)
    await page.need(panel, 'Save opens no menu')
    await page.mouse('mousePressed', 5, 450, 'left', 1)
    await page.mouse('mouseReleased', 5, 450, 'left', 1)
    page.check(await page.wait('!' + panel, 5) and await page.ev(ANSWER), 'a press beside the menu shuts the window')

    await page.click(save)
    await page.click(item('Save as CSV…'))
    page.check(await page.wait("window.__files.length === 1", 10) and (await page.ev('window.__files[0]')).endswith('sweep of intake - table.csv'), 'the file is called %s' % await page.ev('window.__files'))
    await page.need(NOTICE + ".startsWith('Saved 3 rows')", 'it is not said that it was saved')
    page.check(await page.ev("document.querySelector('#flash').closest('dialog') === %s" % WINDOW), 'that it was saved is said behind the window')
    text = await page.ev("window.__read(window.__files[0].replace(/^save /, ''))")
    rows = [line.split(',') for line in text.strip().split('\n')]
    page.check(text.split('\n')[0] == 'intake (m^3/year),"Dose [I-129], peak"', 'the first line is %s' % text.split('\n')[0])
    page.check([r[0] for r in rows[1:]] == ['0.3', '0.6', '1.2'] and abs(float(rows[3][1]) / float(rows[1][1]) - 4) < 1e-9, 'the numbers are %s' % rows[1:])
    await page.click(save)
    await page.click("[...document.querySelectorAll('.menu-panel .menu-item')].filter((b) => b.textContent.trim() === 'Copy').at(-1)")
    page.check(await page.wait("(window.__copied ?? '').split('\\n').length === 4 && window.__copied.split('\\t')[0] === 'intake (m^3/year)'", 5), 'copied: %s' % await page.ev('window.__copied'))
    await page.click(button('Over time'))
    await page.need(LEGEND + ".includes('the model’s own values')", 'there are no curves')
    await page.click(save)
    await page.need(panel, 'Save opens no menu')
    page.check(await page.ev("[...document.querySelectorAll('.menu-panel .menu-heading')].at(-1).textContent") == 'The curves over time', 'the curves cannot be saved')
    await page.click("[...document.querySelectorAll('.menu-panel .menu-item')].filter((b) => b.textContent.trim() === 'Save as CSV…').at(-1)")
    page.check(await page.wait("window.__files.length === 2 && window.__files[1].endsWith('- curves.csv')", 10), 'the files are %s' % await page.ev('window.__files'))
    await page.need(NOTICE + ".startsWith('Saved 400 rows')", 'it is not said that the curves were saved')
    curves = (await page.ev("window.__read(window.__files[1].replace(/^save /, ''))")).strip().split('\n')
    page.check(len(curves) == 401 and curves[0].split(',')[1:] == ['intake = 0.3', 'intake = 0.6', 'intake = 1.2', 'the model’s own values'], 'the curves are %d lines, %s' % (len(curves), curves[0]))
    page.check(await page.ev(ANSWER), 'saving shut the window')
    await page.quiet()


async def let_go(browser):
    # Stopping a later run leaves the sweep's where they are, and they go on answering.
    page = await swept(browser, ('intake', '0.3 0.6 1.2'))
    warned = "document.querySelector('dialog[open] .prob-warn')?.textContent.includes('The runs are no longer held')"

    async def another_stopped():
        await page.key('Escape')
        await page.need(SHUT, 'Esc does not close the answer')
        await analyse(page, 'Probabilistic…', "%s?.querySelector('.modal-title').textContent === 'Probabilistic run'" % WINDOW)
        await page.type('5000')
        await page.key('Enter')
        await page.need("!document.querySelector('#cancel').hidden", 'the sample cannot be stopped')
        await page.click("document.querySelector('#cancel')")
        await page.need(IDLE, 'it does not stop')
        await analyse(page, 'Parameter sweep result…', ANSWER)
    await another_stopped()
    await pick(page, 'Output', 'Dose [Cl-36]')
    page.check(await page.wait("(%s)[1] === 'Dose [Cl-36]'" % HEADS, 10) and not await page.ev('!!(%s)' % warned), 'after a Stop the runs do not answer: %s' % await page.ev(HEADS))
    # Where the worker does not hear the Stop it is ended, and they go with it: what is drawn stays.
    await page.ev("""(() => { const send = Worker.prototype.postMessage;
        Worker.prototype.postMessage = function (m, ...more) { if (m?.type !== 'cancel') send.call(this, m, ...more); }; return true; })()""")
    await another_stopped()
    await pick(page, 'Output', 'Dose [I-129]')
    page.check(await page.wait(warned, 10), 'it is not said that the runs are gone')
    page.check(await page.ev(field('Output') + '.disabled') and (await page.ev(HEADS))[1] == 'Dose [Cl-36]', 'what is there is %s' % await page.ev(HEADS))
    await page.click("[...document.querySelectorAll('dialog[open] .sweep-table tbody tr')][2].querySelector('td')")
    page.check(await page.wait(button('Use this value') + '.disabled === false', 5) and await page.ev(IS_DRAWN), 'what is on screen can no longer be used')
    await page.quiet()


async def long_lists(browser):
    # More inputs and outputs than a drop-down holds: a button, and a window over this one with all of them.
    page = await browser.open('?theme=light')
    await page.apply("""m.index_lists.push({ name: 'Object', indices: Array.from({ length: 320 }, (_, i) => ({ name: 'o' + i })) });
        m.parameters = [{ name: 'k', value: 0.1, unit: '1/year', index_lists: ['Object'] }];
        m.compartments = [{ name: 'A', initial: '1', unit: 'Bq', index_lists: ['Object'] }];
        m.transfers = [{ name: 'out', from: 'A', to: null, rate: 'k', index_lists: ['Object'] }];
        m.simulation.end_time = 10; m.simulation.output_points = 5""")
    of = "document.querySelector('dialog[open] .peak-of')"
    found = "[...document.querySelectorAll('.pick-row')].map((r) => r.querySelector('.pick-name').textContent)"
    two = "document.querySelectorAll('dialog[open]').length === 2"
    row = "document.activeElement?.closest('.pick-row')?.querySelector('.pick-name').textContent"
    await analyse(page)
    page.check(await page.ev(of + '.textContent') == 'k, every index at once▾', 'the input is %s' % await page.ev(of + '.textContent'))
    await page.key('Enter')
    await page.need(two, 'the button opens no list')
    page.check(await page.ev(AT) == 'Search' and await page.ev(found + '.length') == 300, 'the keyboard is in %s, over %s rows' % (await page.ev(AT), await page.ev(found + '.length')))
    page.check(await page.ev("(async () => (await import('./src/ui/parts.js')).frontWindow() === %s)()" % WINDOW), 'a notice and a menu would go in the window behind')
    # Every word, in any order; the arrows go through the rows and take none, and Enter takes the one they are on.
    await page.type('1/year o31')
    page.check(await page.wait(found + ".join() === 'k[o31],k[o310],k[o311],k[o312],k[o313],k[o314],k[o315],k[o316],k[o317],k[o318],k[o319]'", 5), 'two words find %s' % await page.ev(found))
    await page.key('ArrowDown')
    await page.key('ArrowDown')
    page.check(await page.ev(two) and await page.ev(row) == 'k[o310]', 'the arrows go to %s' % await page.ev(row))
    await page.key('ArrowUp')
    await page.key('ArrowUp')
    page.check(await page.ev(AT) == 'Search', 'up from the first row goes to %s' % await page.ev(row))
    await page.key('Enter')
    page.check(await page.ev(two), 'Enter took one of eleven')
    await page.key('a', META)
    await page.type('o317')
    await page.need(found + '.length === 1', 'the search does not narrow')
    await page.key('Enter')
    page.check(await page.wait("!(%s) && %s.textContent === 'k[o317]▾' && document.activeElement === %s" % (two, of, of), 5), 'the only one left is not taken: %s' % await page.ev(of + '.textContent'))
    # The one chosen is there to be seen, past the three hundred that are drawn; taken again it stays.
    await page.key('Enter')
    await page.need(two, 'the button opens no list')
    page.check(await page.ev(found + '.length') == 300 and await page.ev("document.querySelector('.pick-row input:checked').closest('.pick-row').querySelector('.pick-name').textContent") == 'k[o317]', 'the one chosen is not marked')
    await page.click("document.querySelector('.pick-row input:checked')")
    page.check(await page.wait("!(%s) && %s.textContent === 'k[o317]▾'" % (two, of), 5), 'the one chosen cannot be taken again')
    await run(page)
    page.check(await page.ev(TITLE) == 'A [o317] against k[o317]', 'the answer opens on %s' % await page.ev(TITLE))
    page.check(re.search(r'A \[o0\] would have been shown first, but it moves by no more than 0\.0\d+% of its largest\.', await page.ev(NOTE)), 'why it is not the first of them is not said: %s' % await page.ev(NOTE))
    await page.click(of)
    await page.need(two, 'the outputs open no list')
    await page.type('compartment o200')
    await page.key('Enter')
    page.check(await page.wait("%s === 'A [o200] against k[o317]'" % TITLE, 10) and 'is the same at every value of k[o317]' in await page.ev(NOTE), 'another output: %s; %s' % (await page.ev(TITLE), await page.ev(NOTE)))
    page.check(await page.wait("document.activeElement === %s" % of, 5), 'the keyboard is in %s' % await page.ev("document.activeElement.outerHTML.slice(0, 80)"))
    page.check(await page.wait(IS_DRAWN, 5), 'the chart is not drawn: %s' % await page.ev(DRAWN))
    # At the end it has other last figures from run to run, which are the solver's: that is said, and no mountains are drawn of them.
    await pick(page, 'Reading', 'value at the end')
    page.check(await page.wait("/moves by 0\\.0\\d+%% at the most, and as much can be the solver’s own steps: the runs are held to a relative tolerance of 0\\.001\\./.test(%s)" % NOTE, 10), 'the solver’s own part is not told apart: %s' % await page.ev(NOTE))
    tall = await page.wait(IS_DRAWN, 5) and await page.ev(COLOURED)
    page.check(tall and 0 < tall[1] - tall[0] < 0.1, 'the line goes from %s of the way down' % (tall,))
    await page.quiet()


# --- the windows of the other analyses ----------------------------------------------------------------------------------

async def with_the_keyboard(browser):
    page = await browser.open('?model=biosphere.json&theme=light')
    value = "document.activeElement?.value"
    tornado = "!!document.querySelector('dialog[open] .tor-row')"
    await analyse(page, 'Tornado…', WINDOW)
    page.check(await page.ev("[%s, getSelection().toString()].join()" % value) == '5,5', 'the keyboard is not in the first box: %s' % await page.ev(value))
    # A word is put back and seen; Enter after that is an answer.
    await page.type('lots')
    await page.key('Enter')
    page.check(await page.ev("%s === '5' && !%s" % (value, tornado)), 'Enter after a word ran the model, or left the box: %s' % await page.ev(value))
    await page.type('10,5')
    await page.key('Enter')
    page.check(await page.wait(tornado, 20) and '10.5th' in await page.ev(SUB), 'Enter does not run it at what was typed: %s' % await page.ev(SUB))
    for label in ('Output', 'Reading'):
        was = await page.ev(TITLE)
        await pick(page, label, 'Dose [Cl-36]' if label == 'Output' else 'value at the end')
        page.check(await page.wait("!/Working it out/.test(%s.textContent) && %s === %s" % (WINDOW, AT, json.dumps(label)), 10), 'tornado: %s loses the keyboard to %s' % (label, await page.ev("document.activeElement.outerHTML.slice(0, 80)")))
    page.check('Dose [Cl-36]' in await page.ev(TITLE), 'the tornado is of %s, and was of %s' % (await page.ev(TITLE), was))
    await page.key('Escape')
    await page.need(SHUT, 'the tornado does not close')

    # Cut to what can be run, it is seen first: by Enter, and by the key that runs the model on the page, which this is not.
    await analyse(page, 'Probabilistic…', WINDOW)
    for with_it in (0, META):
        await page.type('0')
        await page.key('Enter', with_it)
        page.check(await page.wait(value + " === '1'", 5) and not await page.ev(SHUT) and await page.ev(IDLE), 'no realisations: the box has %s, %s' % (await page.ev(value), await page.ev(NOTICE)))
    page.check(not await page.ev(RAN), 'the model was run behind the window')
    await page.type('25')
    await page.key('Enter', META)
    page.check(await page.wait(SHUT + " && /^25 realisations/.test(%s)" % NOTICE, 20), '⌘Enter in the window does not run it: %s' % await page.ev(NOTICE))
    for menu, labels in (('What drove it…', ['Output']), ('Distribution summary…', ['Output'])):
        await analyse(page, menu, WINDOW)
        for label in labels:
            await pick(page, label, 'Dose [Cl-36]')
            page.check(await page.wait("!/Working it out/.test(%s.textContent) && %s === %s" % (WINDOW, AT, json.dumps(label)), 10), '%s: %s loses the keyboard to %s' % (menu, label, await page.ev("document.activeElement.outerHTML.slice(0, 80)")))
        await page.key('Escape')
        await page.need(SHUT, '%s does not close' % menu)

    # ⌘Enter from a list and from a box of several lines, where Enter alone is a new line.
    await analyse(page)
    await pick(page, 'Input', 'intake')
    await pick(page, 'Input: values', 'typed one by one')
    await write(page, 'Input: the list of values', '0.3 0.6')
    await page.key('Enter')
    page.check(await page.ev(ASKING) and '\n' in await page.ev(value), 'Enter in a list of values runs it')
    await page.type('1.2')
    await page.key('Enter', META)
    page.check(await page.wait("%s && %s.length === 3" % (ANSWER, ROWS), 20), '⌘Enter in a list of values does not run it')
    await page.key('Escape')
    await page.need(SHUT, 'the answer does not close')
    await analyse(page, 'Global sensitivity…', WINDOW)
    page.check(await page.ev("document.activeElement.tagName") == 'SELECT', 'the keyboard is in %s' % await page.ev("document.activeElement.outerHTML.slice(0, 80)"))
    await page.key('Enter', META)
    await page.need(field('Output') + ' && ' + IDLE, 'the sensitivity did not run')
    for label, text in (('Output', 'Dose [Cl-36]'), ('Reading', 'value at the end')):
        await pick(page, label, text)
        page.check(await page.wait("!/Working it out/.test(%s.textContent) && %s === %s" % (WINDOW, AT, json.dumps(label)), 10), 'global sensitivity: %s loses the keyboard to %s' % (label, await page.ev("document.activeElement.outerHTML.slice(0, 80)")))
    await page.quiet()


# --- under a finger -----------------------------------------------------------------------------------------------------

async def _phone(browser, width, height):
    page = await browser.open('?model=biosphere.json&theme=light', size=(width, height))
    await page.size(width, height, 2, touch=True)
    await page.need(IDLE, 'the page is not ready')
    await page.click("document.querySelector('#analyse')")
    await page.click(item('Parameter sweep…'))
    await page.need(ASKING, 'the window does not open')
    page.check(await page.ev("!document.activeElement.matches('input, textarea, select')"), 'under a finger the keyboard comes up by itself')
    fits = "(() => { const w = %s, b = w.getBoundingClientRect(), m = w.querySelector('.modal-body'); return b.left >= 0 && b.right <= document.documentElement.clientWidth + 0.5 && b.top >= 0 && b.bottom <= document.documentElement.clientHeight + 0.5 && m.scrollWidth <= m.clientWidth; })()" % WINDOW
    page.check(await page.ev(fits), 'the window that asks does not fit')
    await pick(page, 'Input', 'intake')
    await page.click(button('Run'))
    await page.need(ANSWER, 'the sweep has no answer')
    page.check(await page.wait(IS_DRAWN, 5) and await page.ev(fits), 'the answer does not fit, or is not drawn: %s' % await page.ev(DRAWN))
    await page.click("[...document.querySelectorAll('dialog[open] .sweep-table tbody tr')][2].querySelector('td')")
    page.check(await page.wait(button('Use this value') + '.disabled === false', 5), 'a row cannot be picked with a finger')
    for label in ('Run at this value', 'Over time', 'Close'):
        x, y = await page.at(button(label))
        page.check(0 < x < width and 0 < y < height, '%s cannot be reached' % label)
    await page.click(button('Over time'))
    page.check(await page.wait(LEGEND + ".includes('the model’s own values')", 10) and await page.wait(IS_DRAWN, 5) and await page.ev(fits), 'the curves do not fit: %s' % await page.ev(DRAWN))
    await page.quiet()


async def on_a_phone(browser):
    await _phone(browser, 390, 844)


async def on_its_side(browser):
    await _phone(browser, 844, 390)


main(asking, given_as_a_list, answering, two_inputs, to_the_model, locked, out_of_it, let_go, long_lists, with_the_keyboard, on_a_phone, on_its_side)
