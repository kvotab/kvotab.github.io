#!/usr/bin/env python3
"""skbref.html used as a person uses it: a real mouse, real keys, files
dropped and saved, on a wide window and on a phone.

Each part below has a tab of its own, in a browser context of its own, and
several run at once. The reports are written here as lines and made into Word
files by suite-checks.js; nothing in them is true, and the authors are trees.

Needs: python3 resources/tests/serve.py 8765
       chrome --headless=new --mute-audio --remote-debugging-port=9222
         --disable-renderer-backgrounding --disable-backgrounding-occluded-windows
SKBREF_PORT and SKBREF_CDP name other ports. Without the last two a browser
counts the window opened last as hidden, and on a busy computer its page gets
next to no time.
  python3 skbref/tests/test-ui.py [part ...]
"""
import asyncio
import base64
import json
import os
import shutil
import sys
import tempfile
import time
from urllib.parse import parse_qs, urlsplit

from driver import HERE, Tally, browser

AT_ONCE = 4
tally = Tally()
check = tally.check
FOLDER = tempfile.mkdtemp(prefix='skbref-reports-')

HILL = [
    '# Flow',
    'The flow is slow (Alder 2004, Larsson 1997){note:See Birch & Elm (2005).}.',
    'It holds 20% of the salt, as Zorn et al. (2003) found, see Figure 1-1.',
    '= Figure 1-1. The hill.',
    '## Rock',
    'The rock holds 30% of it (Zorn et al. 2003), and the sand holds 40% of it.',
    'The center of the hill is old, and the colour of the sand is grey.',
    '#! References',
    '{b:Alder A, 2004.} Wells in hills. Hilltown: The Survey.',
    '{b:Oak O, 2012.} Wells in sand. Hilltown: The Survey.',
    '{b:Larson L, 1997.} Wells in rock. Hilltown: The Survey.',
]
PERCENT = 'Use a non-breaking space between a number and % or ‰.'
FINDINGS = "analysis.findings.filter(finding => !findingIsDone(finding)).length"
SHOWN = "[...document.querySelectorAll('#findings-list .sr-finding mark')].map(mark => mark.textContent)"


async def write_reports(chrome):
    """The reports of this test, as files."""
    page = await chrome.tab()
    with open(os.path.join(HERE, 'suite-checks.js'), encoding='utf-8') as suite:
        await page.script(suite.read())

    async def one(name, lines, **more):
        code = "reportBytes(%s, %s).then(bytes => btoa(Array.from(bytes, byte => String.fromCharCode(byte)).join('')))" % (json.dumps(lines), json.dumps(more))
        with open(os.path.join(FOLDER, name), 'wb') as handle:
            handle.write(base64.b64decode(await page.ev(code)))
    await one('hill.docx', HILL)
    os.mkdir(os.path.join(FOLDER, 'later'))
    # The same report later on: one percentage put right, another added.
    await one('later/hill.docx', [line.replace('holds 20% of', 'holds 20\u00a0% of').replace('The center', 'About 5% of the center') for line in HILL])
    for name in ('broken.docx', 'old.doc'):
        with open(report(name), 'wb') as handle:
            handle.write(b'not a zip file')
    await one('chapter.docx', HILL[:HILL.index('#! References')])
    await one('long.docx', ['# Flow'] + [f'Hole {number} holds {number}% of it.' for number in range(1, 61)])
    await page.close()


def report(name):
    return os.path.join(FOLDER, name)


async def text(page, selector):
    return await page.ev(f"document.querySelector({json.dumps(selector)})?.textContent.trim().replace(/\\s+/g, ' ')")


async def tab(page, name):
    await page.click(f'#tab-{name}')
    await page.until(f"!document.getElementById('pane-{name}').hidden")


# ── The parts ────────────────────────────────────────────────────────────────

async def opening(chrome):
    """The start page, the example, a report dropped and closed again."""
    page = await chrome.tab()
    check('opening: the export menu waits for a report', await page.ev("document.getElementById('export-btn').disabled"))
    for name in ('findings', 'citations', 'list', 'document'):
        await tab(page, name)
        check(f'opening: the {name} tab says what to do', await page.until(f"/Open a report/.test(document.getElementById('pane-{name}').textContent)", 5))
    await tab(page, 'overview')
    await page.click('#example-btn')
    await page.need('analysis?.document.example', 'the example')
    check('opening: the example is on the page', await page.ev("document.getElementById('dropzone').hidden && !document.getElementById('report-actions').hidden"))
    check('opening: the tab says how many findings are left', await text(page, '#count-findings'), str(await page.ev(FINDINGS)))
    await page.drop(report('hill.docx'), stop_before_drop=True)
    check('opening: a file over the page is asked to be dropped', await page.until("!document.getElementById('drop-over').hidden", 5))
    await page.drop(report('hill.docx'))
    await page.need("analysis?.document.filename === 'hill.docx'", 'the dropped report')
    check('opening: and dropped, it is read', await page.ev("[document.getElementById('drop-over').hidden, document.querySelector('.sr-file-name').textContent]"), [True, 'hill.docx'])
    await page.drop(os.path.join(HERE, 'README.md'), report('old.doc'), report('long.docx'))
    await page.need("analysis?.document.filename === 'long.docx'", 'the one report among three files')
    words = 'One report at a time: long.docx is opened, and the other 2 files are not.'
    check('opening: of several files the report is read, and the page says so', await page.ev("document.querySelector('#failureBanner.show .failure-banner-text')?.textContent"), words)
    if page.HANDLES:
        check('opening: and it is that file the page can read again', await page.ev("currentDocument.handle?.name"), 'long.docx')
    await page.drop(report('hill.docx'))
    await page.need("analysis?.document.filename === 'hill.docx'", 'the report dropped again')
    check('opening: the cards count what is to correct', await text(page, '[data-go="level:fix"] b'), str(await page.ev("analysis.findings.filter(finding => finding.level === 'fix').length")))
    await page.click('[data-go="citations:orphan"]')
    check('opening: a card leads to what it counts', await page.settle("[shownTab, [...document.querySelectorAll('#citations-table .sr-source .ref-key')].map(cell => cell.textContent)]", ['citations', ['Zorn et al. 2003', 'Birch and Elm 2005']]), ['citations', ['Zorn et al. 2003', 'Birch and Elm 2005']])
    await page.click('#reset-btn')
    check('opening: the report closed, the start page is back', await page.until("!document.getElementById('dropzone').hidden && shownTab === 'overview' && !analysis", 10))
    await page.give('#file-input', os.path.join(HERE, 'README.md'))
    check('opening: a file it does not read is refused in words', await page.until("/reads \\.docx and \\.pdf reports\\. Choose/.test(document.querySelector('#failureBanner.show')?.textContent)", 10))
    await page.give('#file-input', report('old.doc'))
    check('opening: and one that Word opens is to be saved anew', await page.until("/In Word, save this one as/.test(document.querySelector('#failureBanner.show')?.textContent)", 10))
    await page.give('#file-input', report('broken.docx'))
    check('opening: and one that is no Word file inside', await page.until("/broken\\.docx could not be read/.test(document.querySelector('#results .analysis-error')?.textContent) && !document.getElementById('reset-btn').disabled", 20))
    return page


async def frame(chrome):
    """The tabs by their keys, and the settings column as it is left."""
    page = await chrome.tab()
    shown = "[shownTab, document.activeElement.id]"
    await page.click('#tab-overview')
    for key, want in (('ArrowRight', 'findings'), ('End', 'help'), ('ArrowRight', 'overview'), ('ArrowLeft', 'help'), ('Home', 'overview')):
        await page.key(key)
        check(f'frame: {key} on the tabs', await page.settle(shown, [want, f'tab-{want}'], 5), [want, f'tab-{want}'])
    wide = "Math.round(document.querySelector('.sr-side').getBoundingClientRect().width)"
    before = await page.ev(wide)
    await page.drag('#side-resize', 120)
    check('frame: the settings are made wider by their edge', await page.settle(wide, before + 120, 5), before + 120)
    await page.goto()
    check('frame: and are as wide after a reload', await page.settle(wide, before + 120, 5), before + 120)
    await page.ev("document.getElementById('side-resize').focus()")
    await page.key('ArrowLeft')
    after = await page.settle(wide, before + 104, 5)
    check('frame: and by the keys', after, before + 104)
    folded = await page.ev("document.getElementById('rule-packs').open")
    await page.click('#rule-packs > summary')
    await page.until(f"keepRead('sections', {{}})['rule-packs'] === {json.dumps(not folded)}")
    await page.goto()
    check('frame: and stay so after a reload', await page.settle(f"[{wide}, document.getElementById('rule-packs').open]", [after, not folded], 5), [after, not folded])
    return page


async def findings(chrome):
    """Found, looked through, ticked off and taken back."""
    page = await chrome.tab()
    await page.report(report('hill.docx'))
    await tab(page, 'findings')
    before = await page.ev(FINDINGS)
    check('findings: the rules stand at the edge of the settings, with no gap', await page.ev("document.getElementById('findings-groups').getBoundingClientRect().left - document.querySelector('.sr-side').getBoundingClientRect().right"), 0)
    await page.click('#findings-groups [data-group]', 'Use a non-breaking space between a number and %')
    check('findings: a rule shows its places', await page.settle(SHOWN, ['20%', '30%', '40%']), ['20%', '30%', '40%'])
    for name, want in (('n', '20%'), ('n', '30%'), ('p', '20%'), ('j', '30%'), ('k', '20%')):
        await page.key(name)
        check(f'findings: {name} goes to {want}', await page.settle("document.querySelector('.sr-finding.current mark')?.textContent", want, 5), want)
    check('findings: with the heading each is under', await page.ev("[...document.querySelectorAll('#findings-list .sr-finding .sr-place')].map(place => place.textContent)"), ['1 Flow', '1.1 Rock', '1.1 Rock'])
    await page.click('#findings-list .sr-finding [data-act="done"]')
    check('findings: ticked off, it is counted out', await page.settle(FINDINGS, before - 1), before - 1)
    check('findings: beside its rule and its kind too', await page.ev("['#findings-topics [data-topic=all]', '#findings-topics [data-topic=numbers]', '#findings-groups [aria-current]'].map(name => Number(document.querySelector(`${name} .sr-count`).textContent))"), await page.ev("[analysis.findings, analysis.findings.filter(({ topic }) => topic === 'numbers'), analysis.findings.filter(({ description }) => description === %s)].map(list => list.length - 1)" % json.dumps(PERCENT)))
    check('findings: and stays, to be taken back', await text(page, '#findings-list .sr-finding [data-act="done"]'), 'Ticked off · take back')
    await page.click('#findings-list .sr-finding [data-act="done"]')
    check('findings: taken back, it is counted in', await page.settle(FINDINGS, before), before)
    await page.key('n')
    await page.settle("document.querySelector('.sr-finding.current mark')?.textContent", '30%', 5)
    copied = await page.copied(page.key('c'))
    check('findings: c copies the words for Word’s search', copied, {'text/plain': '30%'})
    await page.key('d')
    check('findings: d ticks off and goes on', await page.settle("[%s, document.querySelector('.sr-finding.current mark')?.textContent]" % FINDINGS, [before - 1, '40%']), [before - 1, '40%'])
    await page.key('o')
    check('findings: o shows it in the text', await page.settle("[shownTab, document.querySelector('#document-text .current')?.textContent]", ['document', '40%']), ['document', '40%'])
    await tab(page, 'findings')
    await page.choose('#findings-show', 'done')
    check('findings: those ticked off, by themselves', await page.settle(SHOWN, ['30%']), ['30%'])
    await page.choose('#findings-show', 'open')
    await page.choose('#findings-by', 'chapter')
    check('findings: chapter by chapter', await page.settle("[...document.querySelectorAll('#findings-groups [data-group]')].map(group => group.dataset.group)", ['1 Flow', 'References', 'Footnotes']), ['1 Flow', 'References', 'Footnotes'])
    await page.choose('#findings-by', 'rule')
    await page.key('/')
    check('findings: / goes to the search', await page.until("document.activeElement.id === 'findings-search'", 5))
    await page.write('#findings-search', 'center')
    check('findings: a search leaves what has the words', await page.settle(SHOWN, ['center']), ['center'])
    await page.write('#findings-search', 'zzyzx')
    await page.click('#findings-list [data-act="clear"]')
    check('findings: with nothing left, the filters can be taken away', await page.until("document.getElementById('findings-search').value === '' && document.querySelectorAll('#findings-groups [data-group]').length > 5", 10))
    await page.click('#findings-groups [data-group]', 'Use a non-breaking space between a number and %')
    await page.click('#findings-list [data-act="rule-off"]')
    check('findings: a rule switched off takes its findings away', await page.until("!analysis.findings.some(finding => finding.description === %s)" % json.dumps(PERCENT), 20))
    check('findings: and the settings say so', await text(page, '#rules-off'), ', 1 switched off')
    # A long rule is shown a part at a time.
    await page.report(report('long.docx'))
    await tab(page, 'findings')
    await page.ev("ruleSwitches.clear(), checkCurrentDocument()")
    await page.click('#findings-groups [data-group]', 'Use a non-breaking space between a number and %')
    check('findings: forty at a time', await page.settle(f'{SHOWN}.length', 40), 40)
    await page.click('#findings-list [data-act="more"]')
    check('findings: then the rest', await page.settle(f'{SHOWN}.length', 60), 60)
    await page.click('#findings-list [data-act="all"]')
    check('findings: all of a rule ticked off at once', await page.settle("analysis.findings.filter(findingIsDone).length", 60), 60)
    return page


async def sources(chrome):
    """The sources cited, the entries of the list, and the text."""
    page = await chrome.tab()
    await page.report(report('hill.docx'))
    await tab(page, 'citations')
    names = "[...document.querySelectorAll('#citations-table .sr-source .ref-key')].map(cell => cell.textContent)"
    check('sources: each once, in the order of the text', await page.settle(names, ['Alder 2004', 'Larsson 1997', 'Zorn et al. 2003', 'Birch and Elm 2005']), ['Alder 2004', 'Larsson 1997', 'Zorn et al. 2003', 'Birch and Elm 2005'])
    await page.click('#citations-chips [data-filter="otherwise"]')
    check('sources: those written otherwise', await page.settle(names, ['Larsson 1997']), ['Larsson 1997'])
    await page.click('#citations-chips [data-filter="all"]')
    await page.write('#citations-search', 'zorn')
    check('sources: a search', await page.settle(names, ['Zorn et al. 2003']), ['Zorn et al. 2003'])
    await page.click('#citations-table [data-places]')
    places = "[...document.querySelectorAll('#citations-table .sr-place-list mark')].map(mark => mark.textContent)"
    check('sources: its places unfold', await page.settle(places, ['Zorn et al. (2003)', 'Zorn et al. 2003']), ['Zorn et al. (2003)', 'Zorn et al. 2003'])
    await page.click('#citations-table .sr-place-list li:last-child [data-paragraph]')
    check('sources: and lead into the text', await page.settle("[shownTab, document.querySelector('#document-text .current')?.textContent]", ['document', 'Zorn et al. 2003']), ['document', 'Zorn et al. 2003'])
    check('sources: where the mark says what it stands for', await page.ev("document.querySelector('#document-card h4').textContent"), 'Zorn et al. 2003')

    # The text, mark by mark.
    await page.choose('#document-marks', 'topic:numbers')
    marks = await page.ev("shownMarks().length")
    check('sources: the marks of one kind', await page.settle("document.getElementById('document-at').textContent", f'{marks} marks'), f'{marks} marks')
    await page.click('#document-on')
    await page.click('#document-on')
    check('sources: on to the second', await page.settle("document.getElementById('document-at').textContent", f'2 of {marks}'), f'2 of {marks}')
    await page.click('#document-card [data-act="done"]')
    check('sources: ticked off in the text', await page.until("document.querySelector('#document-text .current').classList.contains('done')", 10))
    await page.click('#document-card [data-in-list]')
    check('sources: and found again under Findings', await page.settle("[shownTab, document.querySelector('.sr-finding.current')?.classList.contains('done')]", ['findings', True]), ['findings', True])
    await tab(page, 'document')
    # The last heading of a text that fits in the window, and of one that does not.
    reading = "[...document.querySelectorAll('#document-outline [aria-current] .sr-group-name, #document-text .sr-here')].map(element => element.textContent.replace(/\\s/g, ' '))"
    await page.click('#document-outline [data-heading]', 'References')
    check('sources: a heading of the contents is gone to and lit up, at the end of the text too', await page.settle(reading, ['References', 'References']), ['References', 'References'])
    await page.size(1400, 420)
    await page.click('#document-outline [data-heading]', '1.1 Rock')
    check('sources: another one takes its place', await page.settle(reading, ['1.1 Rock', '1.1 Rock']), ['1.1 Rock', '1.1 Rock'])
    await page.ev("document.getElementById('document-scroll').scrollTop = 0")
    check('sources: until the text is scrolled', await page.settle(reading, ['1 Flow', '1.1 Rock']), ['1 Flow', '1.1 Rock'])
    await page.size(1400, 900)

    # The list.
    await tab(page, 'list')
    await page.click('#list-chips [data-filter="uncited"]')
    entries = "[...document.querySelectorAll('#list-table [data-row] .ref-key')].map(cell => cell.textContent)"
    check('sources: the entries nobody cites', await page.settle(entries, ['Oak 2012']), ['Oak 2012'])
    await page.click('#list-chips [data-filter="all"]')
    copied = await page.copied(page.click('#list-copy'))
    check('sources: the list copied in order', [line.split(',')[0] for line in copied['text/plain'].split('\n')], ['Alder A', 'Larson L', 'Oak O'])
    check('sources: with its bold', '<strong>Larson L, 1997.</strong>' in copied['text/html'] or '<b>Larson L, 1997.</b>' in copied['text/html'])

    # A chapter by itself has no list, which is one thing to tell and not four.
    await page.report(report('chapter.docx'))
    check('sources: a report without a list has one finding for it', await page.ev("analysis.findings.filter(finding => finding.topic === 'match').map(finding => [finding.level, finding.match])"), [['judge', 'Alder 2004']])
    await tab(page, 'overview')
    check('sources: and a card with what it cites', await text(page, '[data-go="citations:all"]'), '4sources citedThere is no reference list to compare with.')
    await page.click('[data-go="citations:all"]')
    states = "[...new Set([...document.querySelectorAll('#citations-table .sr-source .sr-state')].map(state => state.textContent))]"
    check('sources: none is said to be missing', await page.settle(states, ['No list to compare with']), ['No list to compare with'])
    check('sources: and all can be looked for in Zotero', await text(page, '#citations-zotero button'), 'Check all 4 sources in Zotero')
    return page


async def rules(chrome):
    """Rules switched, and one of one's own."""
    page = await chrome.tab()
    await page.report(report('hill.docx'))
    await tab(page, 'rules')
    count = await page.ev(FINDINGS)
    await page.write('#rules-search', 'between % ‰')
    row = "[...document.querySelectorAll('#rules-list .sr-rule')]"
    check('rules: a search finds the rule', await page.settle(f'{row}.length', 1), 1)
    await page.click('#rules-list .sr-rule [data-switch]')
    check('rules: switched off', await page.settle(FINDINGS, count - 3), count - 3)
    await page.click('#rules-as-they-come')
    check('rules: and all as they come', await page.settle(FINDINGS, count), count)
    await page.write('#rules-search', '')

    await page.click('#rules-new')
    check('rules: the form says where the places will be shown', await page.settle("document.getElementById('own-tried').textContent", 'The places in hill.docx are shown here as you write.'), 'The places in hill.docx are shown here as you write.')
    await page.write('#own-text', 'sand')
    check('rules: a new one shows where the report has it', await page.until("/^2 places in hill\\.docx/.test(document.getElementById('own-tried').textContent)", 10))
    await page.click('#dialog input[name="expression"]')
    await page.write('#own-text', 'sand(')
    check('rules: an expression that is none is told', await page.until("/not a regular expression/.test(document.getElementById('own-tried').textContent)", 10))
    await page.write('#own-text', r'\bsand\b')
    await page.write('#own-says', 'Write “gravel”')
    await page.choose('#own-weight', 'warning')
    await page.click('#dialog button[value="save"]')
    own = "analysis.findings.filter(finding => finding.topic === 'own').map(finding => [finding.match, finding.level])"
    check('rules: the rule is used at once', await page.settle(own, [['sand', 'fix'], ['sand', 'fix']]), [['sand', 'fix'], ['sand', 'fix']])
    await page.goto()
    await page.report(report('hill.docx'))
    check('rules: and still there after a reload', await page.settle(own, [['sand', 'fix'], ['sand', 'fix']]), [['sand', 'fix'], ['sand', 'fix']])
    await tab(page, 'rules')
    await page.click('#rules-topics [data-topic="own"]')
    await page.click('#rules-list [data-remove]')
    await page.click('#dialog button[value="remove"]')
    check('rules: until it is removed', await page.settle(own, []), [])

    # A rule pack, dropped on the page.
    pack = report('hill-words.json')
    with open(pack, 'w', encoding='utf-8') as handle:
        json.dump({'name': 'Hill words', 'rules': [{'pattern': r'\brock\b', 'description': 'Write granite', 'severity': 'info'}],
                   'switches': {'match-listed-not-cited': False}}, handle)
    here = "[analysis.findings.filter(finding => finding.description === 'Write granite').map(finding => [finding.match, finding.level]), analysis.findings.some(finding => finding.ruleId === 'match-listed-not-cited')]"
    check('rules: before the pack an entry nobody cites is told of', await page.ev(here), [[], True])
    await page.drop(pack)
    check('rules: a rule pack is used at once, with what it switches off', await page.settle(here, [[['rock', 'minor']], False], 20), [[['rock', 'minor']], False])
    check('rules: and is told of in words', await text(page, '#rule-pack-status'), 'Opened: Hill words, 1 rule, with 1 rule switched on or off.')
    await page.click('#rule-pack-list [data-pack="0"]')
    check('rules: a pack is switched off by its box', await page.settle(here, [[], False], 20), [[], False])
    await page.click('#rule-pack-list [data-remove-pack="0"]')
    await page.click('#dialog button[value="remove"]')
    check('rules: and removed', await page.settle("document.querySelectorAll('#rule-pack-list li').length", 1, 10), 1)
    with open(pack, 'w', encoding='utf-8') as handle:
        handle.write('{"rules": [{"pattern": "("}]}')
    await page.drop(pack)
    check('rules: a pack that is none says why', await page.until("/hill-words\\.json: Its rule “\\(” is not a regular expression/.test(document.getElementById('rule-pack-status').textContent)", 10))

    # A setting acts at once and is kept.
    await page.ev("document.getElementById('report-language').scrollIntoView()")
    await page.choose('#report-language', 'sv')
    check('rules: the language chosen is used', await page.until("analysis.isSwedish && /Swedish, as chosen/.test(document.getElementById('doc-info').textContent)", 20))
    await page.goto()
    check('rules: and kept', await page.ev("document.getElementById('report-language').value"), 'sv')
    return page


async def exports(chrome):
    """Every item of the export menu, really saved."""
    page = await chrome.tab()
    await page.report(report('hill.docx'))
    await page.click('#export-btn')
    items = await page.ev("[...document.querySelectorAll('#export-menu button')].map(item => item.id)")
    check('exports: the menu opens on its first item', await page.until("document.activeElement === document.querySelector('#export-menu button')", 5))
    await page.key('Escape')
    check('exports: Escape shuts it and goes back', await page.until("document.getElementById('export-menu').hidden && document.activeElement.id === 'export-btn'", 5))
    await page.click('#export-btn')
    await page.key('End')
    check('exports: End goes to its last item', await page.until("document.activeElement === document.querySelector('#export-menu button:last-child')", 5))
    await page.key('Tab')
    check('exports: and the Tab key from there shuts it', await page.until("document.getElementById('export-menu').hidden", 5))
    await page.click('#export-btn')
    await page.click('#status-msg')
    check('exports: so does a press elsewhere', await page.until("document.getElementById('export-menu').hidden", 5))
    saved = {}
    for item in items:
        if item == 'export-word-btn':
            continue
        await page.click('#export-btn')
        for name, content in await page.saved(page.click(f'#{item}')):
            saved[name] = content
    check('exports: a file for each', sorted(saved), ['hill-analysis.html', 'hill-findings.xlsx', 'hill-rule-summary.csv', 'skbref-rules.json'])
    check('exports: the rules in use are a rule pack', len(json.loads(saved.get('skbref-rules.json', b'{}')).get('rules', [])) > 100)
    check('exports: the workbook is a zip file', saved.get('hill-findings.xlsx', b'')[:2], b'PK')
    check('exports: the web page is whole', saved.get('hill-analysis.html', b'').rstrip().endswith(b'</html>'))
    await page.click('#export-btn')
    await page.click('#export-word-btn')
    await page.need("document.getElementById('dialog').open", 'the dialog of the Word copy')
    for box in await page.ev("[...document.querySelectorAll('#dialog [name=\"level\"]:checked')].map(box => box.value)"):
        await page.click(f'#dialog [name="level"][value="{box}"]')
    check('exports: with no kind chosen there is nothing to save', await page.until("document.querySelector('#dialog button[value=\"save\"]').disabled", 5))
    await page.click('#dialog [name="level"][value="fix"]')
    await page.write('#comments-author', 'A Reader')
    files = await page.saved(page.click('#dialog button[value="save"]'))
    check('exports: the Word copy', [(name, content[:2]) for name, content in files], [('hill-comments.docx', b'PK')])
    check('exports: and the page says so', await page.until("/hill-comments\\.docx is saved, with comments on \\d+ findings/.test(document.getElementById('status-msg').textContent)", 10))
    if files:
        copy = report('hill-comments.docx')
        with open(copy, 'wb') as handle:
            handle.write(files[0][1])
        await page.report(copy)
        check('exports: the copy is a report the page reads, with its comments', await page.ev("analysis.document.all.filter(paragraph => /comments/.test(paragraph.sourcePart)).length") > 3)
    return page


async def again(chrome):
    """The report saved anew under its name, and read again."""
    page = await chrome.tab()
    path = report('hill-again.docx')
    shutil.copy(report('hill.docx'), path)
    await page.drop(path)
    await page.need('analysis', 'the dropped report')
    has_handle = await page.ev('Boolean(currentDocument.handle)')
    check('again: a dropped file is known by its handle', has_handle)
    await tab(page, 'findings')
    await page.click('#findings-groups [data-group]', 'Use a non-breaking space between a number and %')
    await page.ev("tickOff(analysis.findings.filter(finding => finding.match === '40%'), true)")
    check('again: the same file is not called newer', await page.ev("lookForNewerReport().then(() => document.getElementById('primary-btn').classList.contains('attention'))"), False)
    shutil.copy(report('later/hill.docx'), path)
    os.utime(path, (2000000000, 2000000000))
    await page.ev("window.dispatchEvent(new Event('focus'))")
    check('again: the page says that the file is newer', await page.until("/has been saved since it was read/.test(document.getElementById('status-msg').textContent)", 10))
    await page.click('#primary-btn')
    check('again: what is solved and what is new', await page.until("/^Read again: \\d+ solved, \\d+ new/.test(document.getElementById('status-msg').textContent)", 20))
    check('again: by their words', await page.ev("[analysis.changed.gone.map(finding => finding.match).filter(match => /%/.test(match)), analysis.findings.filter(({ mark }) => analysis.changed.fresh.has(mark)).map(finding => finding.match).filter(match => /%/.test(match))]"), [['20%'], ['5%']])
    check('again: the tab and the rule are where they were', await page.settle(f"[shownTab, {SHOWN}]", ['findings', ['30%', '5%']]), ['findings', ['30%', '5%']])
    await tab(page, 'overview')
    await page.click('[data-go="show:new"]')
    check('again: the new ones by themselves', await page.until("findingsView.show === 'new' && document.querySelectorAll('#findings-list .sr-finding').length > 0", 10))
    await page.goto()
    await page.report(path)
    check('again: what was ticked off is so after a reload too', await page.ev("[analysis.findings.filter(findingIsDone).map(finding => finding.match), analysis.changed ?? null]"), [['40%'], None])
    return page


def zotero_item(key, title, names, year):
    """An item as Zotero's web API gives it."""
    return {'key': key, 'version': 1, 'library': {'type': 'group', 'id': 1, 'name': 'Trees', 'links': {}}, 'links': {'alternate': {'href': f'https://www.zotero.org/groups/1/items/{key}'}},
            'meta': {'parsedDate': year},
            'data': {'key': key, 'itemType': 'report', 'title': title, 'creators': [{'creatorType': 'author', 'firstName': name[0], 'lastName': name} for name in names],
                     'date': year, 'institution': 'The Survey', 'place': 'Hilltown', 'collections': [], 'tags': [], 'relations': {}}}


LIBRARY = [zotero_item('AAAA1111', 'Wells in hills', ['Alder'], '2004'), zotero_item('BBBB2222', 'Wells in moss', ['Zorn', 'Pine', 'Fir'], '2003')]


async def zotero(chrome):
    """Sources looked for on the web, the answers given here."""
    page = await chrome.tab()
    refuse, times = [], []

    def answers(address):
        times.append(time.monotonic())
        if refuse:
            return refuse.pop(0)
        words = ' '.join(parse_qs(urlsplit(address).query).get('q', [''])).lower()
        found = [item for item in LIBRARY if not words or any(word in json.dumps(item).lower() for word in words.split())]
        return 200, {'Content-Type': 'application/json', 'Total-Results': str(len(found)), 'Last-Modified-Version': '1'}, json.dumps(found)
    await page.answer(answers, 'trees.example')
    await page.report(report('hill.docx'))
    await tab(page, 'citations')
    await page.click('#citations-table .zotero-row-btn')
    row = "(() => { const button = document.querySelector('#citations-table .zotero-row-btn'), row = document.querySelector('#citations-table .zotero-detail-row'); return [button.textContent, row.hidden, row.textContent.trim().replace(/\\s+/g, ' ').slice(0, 24)]; })()"
    check('zotero: a source is found', await page.settle(row, ['Check', False, 'Matchedone item fits cle'], 30), ['Check', False, 'Matchedone item fits cle'])
    await page.write('#citations-search', 'zorn')
    await page.settle("document.querySelectorAll('#citations-table .sr-source').length", 1)
    check('zotero: and its details stay open when the table is drawn again', await page.ev(row), ['Check', False, 'Matchedone item fits cle'])
    await page.click('#citations-table .zotero-detail-toggle')
    check('zotero: until they are shut', (await page.settle(row, ['Check', True, 'Matchedone item fits cle'], 5))[1], True)
    copied = await page.copied(page.click('#citations-copy'))
    check('zotero: the references found are copied as entries of the list', copied and copied['text/plain'], 'Zorn Z, Pine P, Fir F, 2003. Wells in moss. The Survey.')
    check('zotero: by its name alone, nothing of the report', all('hill' not in address.lower().replace('hilltown', '') for address in page.asked) and len(page.asked) > 0)
    await tab(page, 'list')
    await page.click('#list-zotero button')
    check('zotero: every entry is looked for', await page.until("analysis.entries.every(entry => zoteroResultOf('reference', entry))", 60))
    check('zotero: the one that is there is matched', await page.ev("analysis.entries.map(entry => [entry.key, zoteroResultOf('reference', entry).status === 'matched'])"), [['Alder 2004', True], ['Oak 2012', False], ['Larson 1997', False]])
    LIBRARY.append(zotero_item('CCCC3333', 'Wells in sand', ['Oak'], '2012'))
    await page.click('#list-table [data-row="1"] .zotero-row-btn')
    status = "analysis.entries.map(entry => zoteroResultOf('reference', entry).status)"
    check('zotero: what is new in the library is found by a new check', await page.settle(status, ['matched', 'matched', 'none'], 30), ['matched', 'matched', 'none'])
    LIBRARY.append(zotero_item('DDDD4444', 'Wells in rock', ['Larson'], '1997'))
    asked = len(page.asked)
    await page.click('#list-zotero button')
    check('zotero: and by checking all again', await page.settle(status, ['matched'] * 3, 30), ['matched'] * 3)
    check('zotero: which asks only for what was not matched', [address for address in page.asked[asked:] if 'larson' not in address.lower() and 'rock' not in address.lower()], [])
    # A server that asks for a pause is given one.
    refuse.append((429, {'Retry-After': '2'}, 'Too many'))
    del times[:]
    LIBRARY.pop(2)
    await page.click('#list-table [data-row="1"] .zotero-row-btn')
    check('zotero: refused for now, it is asked again', await page.settle(status, ['matched', 'none', 'matched'], 30), ['matched', 'none', 'matched'])
    check('zotero: after the time it names', times[1] - times[0] > 1.9)
    refuse.extend([(500, {}, 'no')] * 20)
    await page.click('#list-table [data-row="1"] .zotero-row-btn')
    said = "document.querySelectorAll('#list-table .zotero-detail-row')[1].textContent.trim()"
    words = 'The search failed: SKB’s group on zotero.org answered with an error (HTTP 500); try again in a while.'
    check('zotero: a server that fails is told of', await page.settle(said, words, 30), words)
    await page.click('#list-chips [data-filter="uncited"]')
    await page.click('#list-chips [data-filter="all"]')
    check('zotero: and that is still said when the table is drawn again', await page.settle(said, words, 5), words)
    # One that wants a long pause is left alone, and no other server is.
    refuse[:] = [(429, {'Retry-After': '600'}, 'Too many')]
    asked = len(page.asked)
    await page.click('#list-table [data-row="1"] .zotero-row-btn')
    words = 'The search failed: SKB’s group on zotero.org asks for a pause of 10 minutes; try again after that.'
    check('zotero: a long pause is told of, not sat out', await page.settle(said, words, 30), words)
    check('zotero: and nothing more is asked meanwhile', len(page.asked) - asked, 1)
    await page.click('#zotero-settings > summary')
    await page.choose('#zotero-source-type', 'custom')
    said = "[activeZoteroSettings.customUrl, document.getElementById('zotero-settings-status').textContent]"
    elsewhere = 'Take the key or the password out of the address, and give it under “Sign in with”.'
    for address, words in (('https://', 'Give the whole address, with https:// at its start.'), ('https://trees.example/items?key=secret1', elsewhere), ('https://oak:secret2@trees.example/items', elsewhere),
                           ('https://trees.example/items', 'In use: the library at the address given.')):
        await page.write('#zotero-custom-url', address)
        await page.key('Tab')
        check(f'zotero: what is said of the address {address}', await page.settle(said, [address, words], 5), [address, words])
        check('zotero: and no key or password is kept', await page.ev("Object.values(localStorage).some(value => value.includes('secret'))"), False)
    await page.click('#list-table [data-row="0"] .zotero-row-btn')
    status = "zoteroResultOf('reference', analysis.entries[0])?.status"
    check('zotero: another server is asked at once', await page.settle(status, 'matched', 20), 'matched')
    check('zotero: by its own address', [address for address in page.asked[asked + 1:] if not address.startswith('https://trees.example/items?')], [])
    await page.choose('#zotero-auth-type', 'api-key')
    await page.write('#zotero-api-key', 'secret3')
    await page.key('Tab')
    check('zotero: a key is used', await page.settle("activeZoteroSettings.apiKey", 'secret3', 5), 'secret3')
    check('zotero: and not kept either', await page.ev("[JSON.parse(localStorage.getItem('skbref.zotero')).customUrl, Object.values(localStorage).some(value => value.includes('secret'))]"), ['https://trees.example/items', False])
    return page


async def phone(chrome):
    """A narrow window with a finger for a mouse."""
    page = await chrome.tab(width=390, height=844, mobile=True)
    # What is scrolled away in one area may lie under another: each by itself.
    touching = """['.sr-scroll', '.sr-toolbar', '.sr-side-scroll', '.sr-side-foot'].flatMap(area => [...document.querySelectorAll(area)]).flatMap(area => {
      const buttons = [...area.querySelectorAll('.sr-btn')].map(button => [button.textContent.trim(), button.getBoundingClientRect()]).filter(([, box]) => box.width);
      return buttons.flatMap(([name, a], at) => buttons.slice(at + 1).filter(([, b]) => Math.max(a.left - b.right, b.left - a.right, a.top - b.bottom, b.top - a.bottom) < 4).map(([other]) => `${name} and ${other}`));
    })"""
    for width in (320, 390):
        await page.size(width, 780, True)
        await page.frames()
        check(f'phone: no two buttons touch on the start page {width} wide', await page.ev(touching), [])
    await page.report(report('hill.docx'))
    wide = "document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll('.sr-pane:not([hidden]) *')].every(element => { const box = element.getBoundingClientRect(); return !box.width || box.right <= innerWidth + 1 || element.closest('.sr-chips, .sr-doc-table, .sr-tabs, pre, table'); })"
    for width in (320, 390):
        await page.size(width, 780, True)
        for name in ('overview', 'findings', 'citations', 'list', 'document', 'rules', 'help'):
            await page.ev(f"showTab('{name}')")
            await page.frames()
            check(f'phone: {name} fits a window {width} wide', await page.ev(wide))
            check(f'phone: no two buttons of {name} touch at {width}', await page.ev(touching), [])
    small = "[...document.querySelectorAll('input:not([type=checkbox]):not([type=file]), select, textarea')].filter(field => field.getBoundingClientRect().width && parseFloat(getComputedStyle(field).fontSize) < 16).map(field => field.id)"
    check('phone: a field to write in does not make the phone zoom', await page.ev(small), [])
    await page.ev("showTab('findings')")
    await page.click('#findings-groups [data-group]', 'Use a non-breaking space between a number and %')
    check('phone: a rule takes the whole window', await page.settle(SHOWN, ['20%', '30%', '40%']), ['20%', '30%', '40%'])
    await page.click('#findings-list [data-act="back"]')
    check('phone: with a way back to the rules', await page.until("document.querySelector('#findings-groups [data-group]').getBoundingClientRect().width > 200", 5))
    await page.click('#settings-btn')
    check('phone: the settings are behind a button', await page.until("document.getElementById('report-language').getBoundingClientRect().width > 100 && document.getElementById('settings-btn').textContent === 'Close settings'", 5))
    check('phone: where a field is as large as on the page', await page.ev(small), [])
    await page.click('#settings-btn')
    await page.click('.sr-pane:not([hidden]) .info-btn')
    check('phone: an (i) opens its panel', await page.until("document.getElementById('kvot-info-panel')?.getBoundingClientRect().width > 200", 10))
    return page


async def reading_help(chrome):
    """The Help by its address, by its contents and by an (i)."""
    page = await chrome.tab(fragment='#help-zotero')
    at = "(() => { const box = document.getElementById(%s).getBoundingClientRect(); return shownTab === 'help' && box.top >= 0 && box.top < 400; })()"
    check('help: an address leads to its section', await page.until(at % '"help-zotero"', 10))
    await page.click('#help-list a[href="#help-citations"]')
    check('help: so does the contents', await page.until(at % '"help-citations"', 10))
    check('help: and the address follows', await page.settle('location.hash', '#help-citations'), '#help-citations')
    await page.report(report('hill.docx'))
    await tab(page, 'findings')
    await page.click('#pane-findings .info-btn')
    await page.click('#kvot-info-panel .info-panel-more')
    check('help: “Read more in Help” leads to the tab’s section', await page.until(at % '"help-findings"', 10))
    return page


PARTS = [opening, frame, findings, sources, rules, exports, again, zotero, phone, reading_help]


async def main():
    chosen = [part for part in PARTS if not sys.argv[1:] or part.__name__ in sys.argv[1:]]
    gate = asyncio.Semaphore(AT_ONCE)
    async with browser() as chrome:
        await write_reports(chrome)

        async def run(part):
            async with gate:
                try:
                    page = await part(chrome)
                except Exception as error:
                    check(f'{part.__name__}: to its end', f'{type(error).__name__}: {error}'[:500], 'no exception')
                    return
                check(f'{part.__name__}: no script error on the way', page.errors, [])
                check(f'{part.__name__}: and no box of the browser’s own', page.dialogs, [])
                await page.close()
        await asyncio.gather(*[run(part) for part in chosen])
    return tally.end()


if __name__ == '__main__':
    try:
        status = asyncio.run(main())
    finally:
        shutil.rmtree(FOLDER, ignore_errors=True)
    sys.exit(status)
