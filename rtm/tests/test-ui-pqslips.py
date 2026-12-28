#!/usr/bin/env python3
"""rtm.html, slips in an input for PHREEQC and what PHREEQC warns of, in a real browser: under the water on the Model tab
and under a batch's input, what PHREEQC would read otherwise than it is meant is listed as it is typed, with its line, and a
press or a key puts it right in the box, so that the browser's own undo takes it back; what PHREEQC takes is never listed
and never refused; its warnings come first in the report, in the warning's tone, and over a batch once with how many rows
had them. test-pqcheck.js proves the rules, PHREEQC itself asked about every one.

Run as rtm_parts.py says: python3 rtm/tests/test-ui-pqslips.py [part ...] [--together N]
"""
import csv
import io
import json

from rtm_parts import A, check, ex, main, shot

STATUS = A.STATUS
TONE = "document.getElementById('rtmStatus').className"
WATER = "document.getElementById('rtmPqWater').value"
BATCH = "document.getElementById('rtmPqBatchText').value"
# The list under a box: each entry's words without its buttons, and the buttons' words.
def listed(box):
    return ("(() => { const b = document.getElementById('%s'); if (b.hidden) return []; return [...b.querySelectorAll('li')].map((li) =>"
            " [li.querySelector('span').textContent, [...li.querySelectorAll('.rtm-fix')].map((x) => x.textContent)]); })()" % box)
SLIPS, BATCH_SLIPS = listed('rtmPqSlips'), listed('rtmPqBatchSlips')
HEAD = "(() => { const p = document.querySelector('#rtmPqSlips .rtm-problems-head'); return p && !p.hidden ? p.textContent : ''; })()"
FOCUS = "(() => { const e = document.activeElement; return e.id || e.textContent; })()"
REPORT = "[...document.getElementById('rtmPqReport').children].map((e) => [e.tagName, e.className, e.textContent])"
CHOSEN = "(() => { const t = document.getElementById('rtmPqWater'); return [document.activeElement === t, t.value.slice(t.selectionStart, t.selectionEnd)]; })()"

WRONG = """SOLUTON 1 a groundwater
  temp 15
  pH 7,4
  units mmol/kgw
  Na 50,5; Ca 1,500
  Cl 52 charge
  SO4 2.5
END
"""
# What PHREEQC takes as it stands: commas in descriptions, in comments and in BASIC, a keyword by another of its names.
TAKEN = """TITLE A water, as sampled in 1,5 m of rock
SOLUTION 1 borehole 3, 1,5 m down, SO4 1,2
  temp 15   # 15,5 at the top
  pH 7.4
  units mmol/kgw
  Na 50; Ca 1.5   # was 1,6, CO3 0,2
  Cl 52 charge
  C 1
EQUILIBRIUM PHASES 1 in air, 0,2 of it
  CO2(g) -3.5 10
RATES
  Slow
-start
10 rate = 1,5
20 x = INSTR("a,b", ",")
30 SAVE 0
-end
USER_PRINT
10 PRINT PAD("a,b", 5), TOT("Na")
END
"""


# A database of the reader's own: water, sodium and chloride.
SHORT = """SOLUTION_MASTER_SPECIES
H     H+    -1  H      1.008
H(0)  H2     0  H
H(1)  H+    -1  0
E     e-     0  0      0
O     H2O    0  O      16
O(0)  O2     0  O
O(-2) H2O    0  0
Na    Na+    0  Na     22.99
Cl    Cl-    0  Cl     35.45
Alkalinity H+ -1 1 1
SOLUTION_SPECIES
H+ = H+
  -gamma 9 0
e- = e-
H2O = H2O
Na+ = Na+
  -gamma 4 0.075
Cl- = Cl-
  -gamma 3.5 0.015
H2O = OH- + H+
  log_k -14
2 H2O = O2 + 4 H+ + 4 e-
  log_k -86.08
2 H+ + 2 e- = H2
  log_k -3.15
PHASES
Halite
  NaCl = Na+ + Cl-
  log_k 1.57
END
"""


async def tab(page, name):
    await A.press(page, f'.rtm-tabs button[data-tab="{name}"]')


async def panel(page, text):
    """From PHREEQC… open on the Model tab, with an input typed in it."""
    await tab(page, 'model')
    if not await page.ev("!document.getElementById('rtmPq').hidden"):
        await A.press(page, '#rtmPqToggle')
    await A.fill(page, '#rtmPqWater', text)


async def written(page):
    """Write the model pressed: how its report begins, and what the status line says of it."""
    since = await page.ev('window.__said.length')
    await A.press(page, '#rtmPqWrite')
    done = "window.__said.slice(%d).find((s) => /^Compiled|could not make a model|^Error/.test(s)) || null" % since
    await A.until(page, f'!!({done}) && !RtmUI.pq.busy')
    return await page.ev(done)


async def part_typed(page):
    await A.compiled(page)
    await panel(page, WRONG)
    want = [
        ['Line 1: SOLUTON is no keyword of PHREEQC’s, which leaves out what follows it. Is SOLUTION meant?', ['Write SOLUTION']],
        ['Line 3: PHREEQC stops at the comma of 7,4, and reads 7.', ['Write 7.4']],
        ['Line 5: PHREEQC stops at the comma of 50,5, and reads 50.', ['Write 50.5']],
        ['Line 5: PHREEQC stops at the comma of 1,500, and reads 1.', ['Write 1.500', 'Write 1500']],
        ['Line 7: phreeqc.dat has no element SO4, and PHREEQC leaves it out of the water. There it is S(6).', ['Write S(6)']]]
    check('what PHREEQC would read otherwise is listed under the input as it is typed, each with its line and what puts it right',
          await A.settle(page, SLIPS, want), want)
    check('and over it how many there are, with one button for the plain decimal commas', await page.ev(HEAD), '5 things to look at Write all 2 with a point')
    await shot(page, 'slips-typed')
    await A.press(page, '#rtmPqSlips li:nth-child(4) .rtm-line-link')
    check('the line, pressed, chooses the place in the box', await A.settle(page, CHOSEN, [True, '1,500']), [True, '1,500'])
    await A.press(page, '#rtmPqSlips li:nth-child(4) .rtm-fix:last-of-type')
    fixed = WRONG.replace('1,500', '1500')
    check('a button puts its own way in, and nothing else', await A.settle(page, WATER, fixed), fixed)
    check('  the entry is gone, and the keyboard is on the next button', await A.settle(page, f'[{SLIPS}.length, {FOCUS}]', [4, 'Write all 2 with a point']),
          [4, 'Write all 2 with a point'])
    await page.ev("document.getElementById('rtmPqWater').focus()")
    await A.key(page, 'z', A.META, commands=['undo'])
    check('the browser\'s undo takes it back, and the list has it again', [await A.settle(page, WATER, WRONG), await A.settle(page, SLIPS, want)], [WRONG, want])
    await A.press(page, '#rtmPqSlips .rtm-problems-head .rtm-fix')
    fixed = WRONG.replace('7,4', '7.4').replace('50,5', '50.5')
    check('every plain decimal comma at one press; the one that may be a thousand is left to be said', await A.settle(page, WATER, fixed), fixed)
    left = [want[0], want[3], want[4]]
    check('  and the three others stand', await A.settle(page, SLIPS, left), left)
    await A.fill(page, '#rtmPqWater', '')
    check('with nothing in the box there is no list', await A.settle(page, "document.getElementById('rtmPqSlips').hidden", True))
    await page.ev("document.activeElement.blur()")
    await A.press(page, '#rtmPq [data-on-click="rtm:pqExample"]')
    await A.until(page, WATER + '.length > 100')
    check('nor of the example water', await A.settle(page, "[document.getElementById('rtmPqSlips').hidden, RtmUI.pqLook('water').length]", [True, 0]), [True, 0])


async def part_keys(page):
    """The keyboard alone: from the box into the list, a slip put right by Enter, on to the next, and back in the box."""
    await A.compiled(page)
    await panel(page, 'SOLUTION 1\n  pH 7,4\n  Na 1\n  SO4 1\n  Cl 1\nEND\n')
    await A.settle(page, f'{SLIPS}.length', 2)
    await A.key(page, 'Tab')
    seen = [await page.ev(FOCUS)]
    for _ in range(3):
        await A.key(page, 'Tab')
        seen.append(await page.ev(FOCUS))
    check('Tab goes from the box to the list, a line and its button at a time', seen, ['Line 2', 'Write 7.4', 'Line 4', 'Write S(6)'])
    ring = "(() => { const s = getComputedStyle(document.activeElement); return s.outlineStyle !== 'none' || s.boxShadow !== 'none'; })()"
    check('  the button with the keyboard shows it', await page.ev(ring))
    await A.key(page, 'Enter')
    check('Enter puts it right, and the keyboard is on the button of the one that is left',
          [await A.settle(page, WATER, 'SOLUTION 1\n  pH 7,4\n  Na 1\n  S(6) 1\n  Cl 1\nEND\n'), await A.settle(page, FOCUS, 'Write 7.4')],
          ['SOLUTION 1\n  pH 7,4\n  Na 1\n  S(6) 1\n  Cl 1\nEND\n', 'Write 7.4'])
    await A.key(page, 'Enter')
    check('and after the last one, in the box', [await A.settle(page, SLIPS, []), await A.settle(page, FOCUS, 'rtmPqWater')], [[], 'rtmPqWater'])


async def part_database(page):
    """The names are the chosen database's: one of the reader's own with sodium and chloride alone."""
    await A.compiled(page)
    await panel(page, 'SOLUTION 1\n  pH 7\n  Na 1\n  Br 1\n  Cl 1\nEND\n')
    check('phreeqc.dat has bromide', [await A.until(page, 'RtmUI.pqKnown().names !== null'), await page.ev("RtmUI.pqLook('water').length")], [True, 0])
    await A.give_files(page, '#rtmPqDbFile', [['short.dat', SHORT]])
    want = [['Line 4: short.dat has no element Br, and PHREEQC leaves it out of the water: a database that has it may be opened, or the element defined '
             'in the input.', []]]
    check('a database opened, and the list is by its names', await A.settle(page, SLIPS, want), want)
    said = await written(page)
    first = await page.ev(REPORT)
    check('PHREEQC says the same of it, first in the report, and there is nothing to put it right with', [first[0], first[1][2][:26]],
          [['P', 'warn', 'PHREEQC warns: short.dat has no element Br: the water is worked out without it.'], 'Written into the text below'[:26]])
    await page.ev("(() => { const s = document.getElementById('rtmPqDb'); s.value = 'builtin'; s.dispatchEvent(new Event('change', { bubbles: true })); })()")
    check('phreeqc.dat chosen again, and there is nothing to say', await A.settle(page, SLIPS, []), [])


async def part_written(page):
    """What PHREEQC warns of is told before anything else, and the model goes in all the same."""
    await A.compiled(page)
    await panel(page, 'SOLUTION 1\n  pH 7\n  units mmol/kgw\n  Na 1\n  SO4 1\n  Cl 1\nEND\n')
    said = await written(page)
    report = await page.ev(REPORT)
    check('the report begins with PHREEQC\'s warning, in plain words and in the warning\'s tone, and then the model that was written',
          [r[:2] for r in report[:3]] + [report[0][2], report[1][2], report[2][2][:26]],
          [['P', 'warn'], ['P', 'warn'], ['P', '']] + ['PHREEQC warns: phreeqc.dat has no element SO4: the water is worked out without it. There it is S(6).',
           'What puts it right is under the input.', 'Written into the text below'[:26]])
    check('the status line says there is one, in the same tone, with the model compiled',
          [said[:9], said.endswith(' PHREEQC warned of 1 thing: the report under its input begins with it.'), 'warn' in await page.ev(TONE)], ['Compiled:', True, True])
    check('nothing of it is told a second time at the report\'s end', 'WARNING' in json.dumps(report), False)
    await shot(page, 'slips-written')
    await A.press(page, '#rtmPqSlips .rtm-fix')
    await A.settle(page, SLIPS, [])
    said = await written(page)
    report = await page.ev(REPORT)
    check('put right, the report begins with the model, and the status line has nothing more to say',
          [report[0][2][:26], 'PHREEQC' in said, 'warn' in await page.ev(TONE)], ['Written into the text below'[:26], False, False])
    # A slip that PHREEQC passes over without a word: 7,4 is read as 7.
    await A.fill(page, '#rtmPqWater', 'SOLUTION 1\n  pH 7,4\n  units mmol/kgw\n  Na 1\n  Cl 1\nEND\n')
    said = await written(page)
    report = await page.ev(REPORT)
    check('a comma that PHREEQC stops at without a word is told all the same: in the report and in the status line',
          [report[0], said.endswith(' PHREEQC\'s input has 1 thing to look at, listed under it.')],
          [['P', 'warn', 'The input has 1 thing to look at, listed under it: the model is of the input as PHREEQC reads it.'], True])
    check('  the pH of the water written is the one PHREEQC read', 'pH 7.000 as PHREEQC has it' in report[1][2])


async def part_refused(page):
    await A.compiled(page)
    text = await page.ev(A.TEXT)
    await panel(page, 'SOLUTION 1\n  pH = 7,4\n  units mmol/kgw\n  Na 1\n  Cl 1\nEND\n')
    want = [['Line 2: PHREEQC takes no = between a name and its value.', ['Write pH 7.4']]]
    check('an equals sign, and the comma after it, are one slip with one way to put it right', await A.settle(page, SLIPS, want), want)
    said = await written(page)
    report = await page.ev(REPORT)
    check('what PHREEQC refuses is said in its words, without its marks for them, and that the list has it',
          [report[0][1], 'ERROR' in report[0][2], report[0][2][:46], report[1][1:]],
          ['error', False, 'PHREEQC could not make a model of that water: ', ['warn', 'The input has 1 thing to look at, listed under it.']])
    check('  the model text is as it was', await page.ev(A.TEXT) == text)
    await shot(page, 'slips-refused')
    await A.press(page, '#rtmPqSlips .rtm-fix')
    await A.settle(page, SLIPS, [])
    said = await written(page)
    check('put right by the button, the same water is written', [said[:9], 'pH 7.400 as PHREEQC has it' in (await page.ev(REPORT))[0][2]], ['Compiled:', True])


async def part_taken(page):
    """What PHREEQC takes is neither listed nor refused, however many commas there are in it."""
    await A.compiled(page)
    await panel(page, TAKEN)
    await A.until(page, 'RtmUI.pqKnown().names !== null')
    check('commas in a title, a description, a comment and BASIC are nobody\'s slip', await page.ev("[RtmUI.pqLook('water'), document.getElementById('rtmPqSlips').hidden]"), [[], True])
    said = await written(page)
    report = await page.ev(REPORT)
    check('and PHREEQC writes the model of it without a word of warning', [said[:9], report[0][2][:26], 'warn' in await page.ev(TONE)], ['Compiled:', 'Written into the text below'[:26], False])


ROWS = 12
# The column Na with a decimal comma, quoted as a spreadsheet in Swedish saves it; an element that is another in three rows.
TABLE = 'water,Na,what\n' + ''.join(f'w{i + 1},"{i + 1},5",{"Zz" if i in (3, 7, 9) else "K"}\n' for i in range(ROWS))
INPUT = """SOLUTION 1
 units mmol/kgw
 pH 7 charge
 Na {Na}
 {what} 1
SELECTED_OUTPUT 1
 -reset false
 -totals Na K
USER_PUNCH 1
 -headings index
 10 PUNCH SI("Halite")
END
"""


async def table(page, text, name='waters.csv'):
    await tab(page, 'batch')
    await A.give_files(page, '#rtmPqBatchFile', [[name, text]])
    await A.need(page, "(document.getElementById('rtmPqBatchTable').textContent || '').startsWith(%s)" % json.dumps(name), 'the table')


async def saved(page, item, what):
    """A file saved by an item of the batch's Export menu, pressed: which of the files saved it is, and what is said of it."""
    n = await page.ev('window.__saved.length')
    since = await page.ev('window.__said.length')
    await A.press(page, '[popovertarget="rtmExportPqBatch"]')
    await A.press(page, item)
    await A.need(page, f'window.__saved.length > {n} && window.__said.length > {since}', what)
    return n, await page.ev(f'window.__said[{since}]')


async def batch(page):
    await page.ev('document.activeElement.blur()')
    since = await page.ev('window.__said.length')
    await A.press(page, '#rtmPqBatchGo')
    done = "window.__said.slice(%d).find((s) => / run through PHREEQC |could not be run/.test(s)) || null" % since
    await A.until(page, f'!!({done}) && !RtmUI.pq.batchRunning')
    return await page.ev(done)


async def part_batch(page):
    await A.compiled(page)
    await table(page, TABLE)
    await A.fill(page, '#rtmPqBatchText', INPUT)
    want = [['The table’s column Na has a comma in 12 of its numbers: PHREEQC stops at it, and reads 1,5 in row 1 as 1.',
             ['Write them with a point']]]
    check('a column of the table with decimal commas is listed under the input that asks for it', await A.settle(page, BATCH_SLIPS, want), want)
    await shot(page, 'slips-batch')
    said = await batch(page)
    na = "RtmUI.pq.batchResult.runs.map((r) => r.values[RtmUI.pq.batchResult.head.indexOf('Na(mol/kgw)')] * 1000)"
    check('run as it stands, PHREEQC reads 1,5 as 1', [round(x, 6) for x in await page.ev(na)][:3], [1, 2, 3])
    await A.press(page, '#rtmPqBatchSlips .rtm-fix')
    check('read with a point, and said', await A.settle(page, f'[{BATCH_SLIPS}, RtmUI.pq.batchTable.rows[0], {STATUS}]',
          [[], ['w1', '1.5', 'K'], 'The column Na is read with a point where it had a comma. The file is as it was.']),
          [[], ['w1', '1.5', 'K'], 'The column Na is read with a point where it had a comma. The file is as it was.'])
    said = await batch(page)
    check('run again, every row has its own sodium', [round(x, 6) for x in await page.ev(na)], [i + 1.5 for i in range(ROWS)])
    check('the status line says that PHREEQC warned, in the warning\'s tone',
          [said.endswith(' PHREEQC warned of 1 thing, said above the table.'), 'warn' in await page.ev(TONE)], [True, True])
    warned = "[...document.querySelectorAll('#rtmPqBatchWarned p')].map((p) => [p.className, p.textContent])"
    want = [['warn', 'PHREEQC warns: phreeqc.dat has no element Zz: the water is worked out without it. In 3 of 12 rows, the first of them w4, row 4.']]
    check('and above the results, once, in how many of the rows and which was the first', await page.ev(warned), want)
    await shot(page, 'slips-batch-warned')
    # The report and the workbook have it too.
    n, _ = await saved(page, '#rtmExportPqBatch [data-on-click="rtm:pqBatchReport"]', 'the report')
    html = await page.ev(f'window.__saved[{n}].text')
    check('the report of the batch says it', 'phreeqc.dat has no element Zz: the water is worked out without it. In 3 of 12 runs, the first of them w4, row 4.' in html)
    n, _ = await saved(page, '#rtmExportPqBatch [data-as="xlsx"]', 'the workbook')
    sheet = await ex(page, """await RtmUI.need('jszip');
      const z = await JSZip.loadAsync(await window.__saved[%d].blob.arrayBuffer());
      const names = [...(await z.file('xl/workbook.xml').async('string')).matchAll(/<sheet [^>]*name="([^"]*)"/g)].map((m) => m[1]);
      const at = names.indexOf('warnings'); if (at < 0) return names;
      const doc = new DOMParser().parseFromString(await z.file(`xl/worksheets/sheet${at + 1}.xml`).async('string'), 'text/xml');
      const s = z.file('xl/sharedStrings.xml'); const shared = s ? [...new DOMParser().parseFromString(await s.async('string'), 'text/xml').querySelectorAll('si')].map((x) => x.textContent) : [];
      return [...doc.querySelectorAll('row')].map((r) => [...r.querySelectorAll('c')].map((c) => (c.getAttribute('t') === 's' ? shared[Number(c.textContent)] : c.textContent)));""" % n)
    check('and the workbook has a sheet of them', sheet, [['PHREEQC warned of', 'in how many runs', 'first in row'],
                                                          ['phreeqc.dat has no element Zz: the water is worked out without it.', '3', '4']])


async def part_lacks(page):
    """A mineral the database lacks, asked for in BASIC: PHREEQC gives -99 for it, which no number of the page's may be."""
    await A.compiled(page)
    await table(page, TABLE.replace('Zz', 'K').replace(',5"', '"'))
    await A.fill(page, '#rtmPqBatchText', INPUT.replace('Halite', 'Nope'))
    await batch(page)
    got = await page.ev("""(() => { const v = RtmUI.pq.batchResult; const at = v.head.indexOf('index');
      return [v.runs.map((r) => r.values[at]).every((x) => x === -99), v.lacks, [...document.querySelectorAll('#rtmPqBatchOut tbody tr')].slice(0, 2).map((r) => r.lastElementChild.textContent),
        document.getElementById('rtmPqBatchNone').textContent]; })()""")
    check('its column has a dash in every row, and the note says there is no number', got,
          [True, True, ['–', '–'], 'None of the 12 waters has a number for index: PHREEQC wrote its mark for a mineral or a species that is not there.'])
    n, told = await saved(page, '#rtmPqBatchCsvItem', 'the file')
    text = await page.ev(f'window.__saved[{n}].text')
    check('the file has -99 as PHREEQC gave it, and what it is is said', [list(csv.DictReader(io.StringIO(text)))[0]['index'], told],
          ['-99', "Saved as waters_batch.csv. -99 in index: that is no number, but PHREEQC's mark for what is not there."])


async def part_typing(page):
    """A batch that ends while a field is typed in: what stands there is not read yet, and is not wiped."""
    await A.compiled(page)
    await table(page, TABLE.replace(',5"', '"').replace('Zz', 'K'))
    await A.fill(page, '#rtmPqBatchText', INPUT)
    await A.fill(page, '#rtmPqBatchRows', '1-3')
    await page.ev('RtmUI.pqBatchRender()')
    check('the rows typed and not yet read stand, whatever is drawn again meanwhile', await page.ev("[document.getElementById('rtmPqBatchRows').value, RtmUI.pq.batch.rows]"), ['1-3', ''])
    await page.ev("document.activeElement.blur()")
    check('and are read as the field is left', await A.settle(page, 'RtmUI.pq.batch.rows', '1-3'), '1-3')
    await A.fill(page, '#rtmPqBatchText', INPUT + '# more')
    await page.ev('RtmUI.pqBatchRender()')
    check('an input typed is kept as it is typed', await page.ev(f"[{BATCH}.endsWith('# more'), RtmUI.pq.batch.text.endsWith('# more')]"), [True, True])
    said = await batch(page)
    check('and three rows are what is run', said[:14], '3 of 3 rows ru')


async def part_nonet(page):
    """phreeqc.dat not to be had: the commas and the keywords are told of all the same, the names once it has come."""
    await A.compiled(page)
    await page.call('Network.setBlockedURLs', {'urls': ['*phreeqc-dat.js*']}, session=page.sid)
    await panel(page, 'SOLUTION 1\n  pH 7,4\n  Na 1\n  SO4 1\nEND\n')
    want = [['Line 2: PHREEQC stops at the comma of 7,4, and reads 7.', ['Write 7.4']]]
    check('without the database the comma is told of', await A.settle(page, SLIPS, want), want)
    await page.call('Network.setBlockedURLs', {'urls': []}, session=page.sid)
    await page.ev('window.dispatchEvent(new Event("online"))')
    want.append(['Line 4: phreeqc.dat has no element SO4, and PHREEQC leaves it out of the water. There it is S(6).', ['Write S(6)']])
    check('and with the connection back, the element', await A.settle(page, SLIPS, want), want)
    page.console.clear()


async def part_phone(page):
    await A.compiled(page)
    await panel(page, WRONG)
    await A.settle(page, f'{SLIPS}.length', 5)
    await page.ev("document.getElementById('rtmPqSlips').scrollIntoView({ block: 'center' })")
    await A.frames(page)
    got = await page.ev("""(() => { const b = document.getElementById('rtmPqSlips'); const r = b.getBoundingClientRect();
      const fixes = [...b.querySelectorAll('.rtm-fix')].map((x) => x.getBoundingClientRect());
      return [b.scrollWidth <= b.clientWidth + 1, r.left >= 0 && r.right <= innerWidth, fixes.every((f) => f.left >= r.left && f.right <= r.right + 1), document.documentElement.scrollWidth <= innerWidth]; })()""")
    check('at 390 px the list and its buttons keep inside the window', got, [True, True, True, True])
    await shot(page, 'slips-phone')
    await A.press(page, '#rtmPqSlips .rtm-problems-head .rtm-fix')
    check('and a press puts both right', await A.settle(page, f'{SLIPS}.length', 3), 3)
    await A.fill(page, '#rtmPqWater', 'SOLUTION 1\n  pH 7,4\nEND\n')
    await page.ev('document.activeElement.blur()')
    await A.settle(page, f'{SLIPS}.length', 1)
    await A.press(page, '#rtmPqSlips .rtm-fix')
    check('the last of them put right, the box has not the keyboard, which would bring the phone\'s own up',
          [await A.settle(page, SLIPS, []), await page.ev(FOCUS) != 'rtmPqWater'], [[], True])


part_phone.opens = dict(width=390, height=844, mobile=True)
part_written.opens = dict(theme='dark')

main({'typed': part_typed, 'keys': part_keys, 'database': part_database, 'written': part_written, 'refused': part_refused, 'taken': part_taken,
      'batch': part_batch, 'lacks': part_lacks, 'typing': part_typing, 'nonet': part_nonet, 'phone': part_phone})
