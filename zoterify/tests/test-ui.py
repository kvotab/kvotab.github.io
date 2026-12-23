#!/usr/bin/env python3
"""zoterify.html in a real browser: the document it writes, and the page it is.

Fourteen parts, each in a page and a browser storage of its own, several at a
time (driver.py): all of them, or those named.

    start      the first screen, the example, and files of one's own after it
    write      the fixture analysed, decided and saved, and the saved .docx
               taken apart (below); with comments; without Track Changes
    info       the (i) beside each section, setting and tab
    names      the list of abbreviated names; a database that is none
    review     To review: the groups, the keys, decisions made and taken back
    long       a card with many items: all of them, more hits, other titles
    document   the text with its marks, and the card under a paragraph
    tables     Resolved, All citations and Reference list
    keep       decisions kept: through an analysis, a visit, for another document
    files      the file fields, the dialogs, drops, and a file read again
    exports    the menu under Export, its files and its copies
    settings   what is kept of them, the panel's width, the tabs, the Help
    numbers    a reference list that Word numbers
    looks      a phone, a narrow window, light and dark, the full window

Of the saved document it asserts:

  - every tracked change the page made is by its author and well formed;
  - accepting them gives the original text, with each citation now the
    result of a Zotero field whose JSON names the right items;
  - rejecting them gives the original text exactly, other people's
    revisions untouched;
  - revision ids are unique and above every id the document had;
  - w:trackRevisions sits where the schema puts it, the author is in
    people.xml, and the parts the page did not edit are byte for byte the
    parts it was given.

Start a server at the repository root and a headless Chrome, as in
../../rb/tests/README.md (ZF_PORT and ZF_CDP choose the ports), then

    python3 zoterify/tests/test-ui.py
    python3 zoterify/tests/test-ui.py review keep

Exit status is 0 when every check passes.
"""
import asyncio
import base64
import importlib.util
import json
import os
import re
import shutil
import sqlite3
import sys
import tempfile
import time

from docx_read import W, comment_texts, el_children, field_runs, local, make_docx, opened, paragraphs, part, ranged_text, visible_text, zotero_fields
from driver import SHIFT, run_parts

HERE = os.path.dirname(os.path.abspath(__file__))
FIX = os.path.join(HERE, 'fixtures')

# Chrome's rule for a control inside a <summary> ("An interactive element was
# found within a <summary> element"): the summaries that break it, or ''.
NO_CONTROL_IN_SUMMARY = (
    "[...document.querySelectorAll('summary')].filter((s) => s.querySelector('a[href], audio[controls], button,"
    " details, embed, iframe, img[usemap], input:not([type=hidden]), label, object[usemap], select, textarea,"
    " video[controls], [tabindex], [contenteditable]')).map((s) => s.textContent.trim()).join(' | ')")
# The headings whose (i), in the slot before their <details>, is not centred
# on the summary's line and at its end, or ''; %s is the box holding the two.
HEADING_I_OFF = (
    "[...document.querySelectorAll('%s > details')].filter((d) => {"
    " const s = d.querySelector(':scope > summary');"
    " const b = d.previousElementSibling && d.previousElementSibling.querySelector('.info-btn');"
    " if (!s || !b || !s.getClientRects().length) return false;"
    " const cs = getComputedStyle(s), r = s.getBoundingClientRect(), q = b.getBoundingClientRect();"
    " const px = (v) => parseFloat(v) || 0;"
    " const top = r.top + px(cs.borderTopWidth) + px(cs.paddingTop);"
    " const bottom = r.bottom - px(cs.borderBottomWidth) - px(cs.paddingBottom);"
    " const right = r.right - px(cs.borderRightWidth) - px(cs.paddingRight);"
    " return Math.abs((q.top + q.bottom) / 2 - (top + bottom) / 2) > 0.5 || Math.abs(q.right - right) > 0.5;"
    "}).map((d) => d.querySelector('summary').textContent.trim()).join(' | ')")


def fixture(name):
    with open(os.path.join(FIX, name), 'rb') as f:
        return f.read()


# ---------------------------------------------------------------------------
# What the parts ask of the page
# ---------------------------------------------------------------------------
STATUS = "document.getElementById('zfStatus').textContent"
READY = f"{STATUS} === 'Press Analyse.'"
DONE = 'ZFPage.getState().run && !ZFPage.getState().busy'
# Every reference and where it stands: { 'Smith 2020': 'matched' }.
STANDS = "Object.fromEntries([...ZFPage.getState().run.works.values()].map((w) => [w.label, ZFPage.statusOf(w.at[0])]))"
# The item each is linked to, by its key.
LINKS = "Object.fromEntries([...ZFPage.getState().run.works.values()].map((w) => [w.label, ZFPage.resolve(w.at[0])]).filter(([, r]) => r).map(([l, r]) => [l, r.item.key]))"
# The cards under To review, in order, and the one the keyboard is on.
CARDS = "[...document.querySelectorAll('#zfReview .zf-item .zf-cite')].map((e) => e.textContent)"
ON = "(document.activeElement.closest('.zf-item') || document.createElement('i')).querySelector('.zf-cite')?.textContent || document.activeElement.tagName + '.' + document.activeElement.className"
# The chips over the cards: 'Choose 1'.
CHIPS = "[...document.querySelectorAll('#zfChips .zf-chip')].map((b) => b.firstChild.textContent + ' ' + b.lastChild.textContent)"
COUNTS = "Object.fromEntries([...document.querySelectorAll('.zf-tabs button')].map((b) => [b.dataset.tab, b.querySelector('.zf-count') ? b.querySelector('.zf-count').textContent : '']))"


def card(label, inside=''):
    """A card under To review, or what is in it, as an expression to press or to ask of."""
    found = f"[...document.querySelectorAll('#zfReview .zf-item')].find((e) => e.querySelector('.zf-cite').textContent === {json.dumps(label)})"
    return f'({found})' if not inside else f'({found}).querySelector({json.dumps(inside)})'


def named(scope, text):
    """The button of a part of the page with these words on it."""
    return f"([...document.querySelectorAll({json.dumps(scope + ' button')})].find((b) => b.textContent.trim() === {json.dumps(text)} && b.getClientRects().length))"


def act(name, scope=''):
    return f"{scope}[data-on-click=\"zf:{name}\"]"


async def open_fixture(p, name='fixture.docx', data=None):
    await p.give((name, data or fixture('fixture.docx')), *((n, fixture(n)) for n in ('fixture-wal.sqlite', 'fixture-wal.sqlite-wal')))
    await p.need(READY, 'the two files')


async def analyse(p):
    await p.press('#zfAnalyse')
    await p.need(DONE, 'the analysis')


async def tick(p, on, *ids):
    """Boxes of the settings ticked, or not."""
    for box in ids:
        if await p.ev(f"document.getElementById('{box}').checked") != on:
            await p.press(f'#{box}')


async def tab(p, name):
    await p.press(f'#zfTab-{name}')
    await p.need(f"!document.getElementById('zfPane-{name}').hidden", f'the tab {name}')


# ---------------------------------------------------------------------------
# The first screen, and the example
# ---------------------------------------------------------------------------

async def part_start(p):
    p.check('the rule files are there', await p.ev('[typeof ZFParse, typeof ZFMatch, typeof ZFZotero, typeof ZFDocx, typeof ZFEntry, typeof ZFChoices, typeof ZFKeep, typeof ZFPage].join()'),
            ','.join(['object'] * 8))
    p.check('Analyse, Save and Export wait for something to do', await p.ev("['zfAnalyse', 'zfSave', 'zfExport'].map((id) => document.getElementById(id).disabled)"), [True] * 3)
    # renderNav leaves the current page out of its own menu, so: the entry is
    # in site.js for every other page, and this page's menu lists the others.
    p.check('site.js lists the page for the other pages\' menus',
            await p.ev("fetch('./resources/js/site.js').then(r => r.text()).then(t => t.includes(\"href: './zoterify.html'\"))"))
    # (href$=: zoterify's own repository, which has no skbref page, links kvotab.se's)
    p.check('and this page\'s menu lists the others', await p.ev("!!document.querySelector('#menu a[href$=\"/skbref.html\"]')"))
    steps = "[...document.querySelectorAll('.zf-steps > li')].map((li) => li.className + ' ' + li.querySelector('b').textContent)"
    await p.says('a visit starts with the steps, the first of them the one to take', steps, ['now The Word document', ' Your Zotero library', ' Analyse'])
    primary = "[...document.querySelectorAll('.zf-btn')].filter((b) => b.getClientRects().length && !b.disabled && !b.classList.contains('secondary') && !b.classList.contains('small')).map((b) => b.textContent)"
    p.check('... with the one button of the page\'s colour', await p.ev(primary), ['Open the document…'])
    for name, words in (('doc', 'the text of the document'), ('linked', 'the references linked'), ('all', 'every citation found'), ('refs', 'where the reference list is')):
        await tab(p, name)
        p.check(f'the empty {name} tab says what will be there, and shows nothing else', await p.ev(
            f"(() => {{ const pane = document.getElementById('zfPane-{name}'); const seen = [...pane.querySelectorAll('.zf-empty, input, select, .zf-chip, table')].filter((e) => e.getClientRects().length);"
            f" return [seen.length, seen[0].textContent.includes('{words}')]; }})()"), [1, True])
    await tab(p, 'review')

    # --- the example ------------------------------------------------------
    await p.press(act('example'))
    await p.need(DONE, 'the example, analysed')
    want = {'Ekblad 2011': 'matched', 'Moreau & Tanaka 2018': 'matched', 'Lindqvist et al. 2019': 'matched', 'Okafor 2016': 'matched', 'Haapala 2017': 'matched',
            'Berglund 2015': 'ambiguous', 'Petrov 2009': 'year', 'National Ice Survey 2012': 'possible', 'Ferreira 2014': 'none', 'Novak & Sato 2020': 'none'}
    p.check('the example has one of each thing the page asks about', await p.ev(STANDS), want)
    p.check('... a program with its year, which is no citation, and two entries nothing cites', await p.ev(
        "[[...ZFPage.getState().run.aside.values()].map((a) => [a.label, a.why]), ZFPage.getState().run.uncited.map((e) => e.text.split('.')[0])]"),
        [[['Excel 2019', 'name']], ['Petrov K, 2008', 'Winter A, 2005']])
    p.check('the status line says how far it is', re.sub(r'\(\d+\.\d s\)', '(… s)', await p.ev(STATUS)),
            '10 references in 12 citations: 5 resolved, 3 to decide, 2 not found (… s). Work through “To review”, then save.')
    p.check('and the tabs, by their numbers', await p.ev(COUNTS), {'review': '5', 'doc': '', 'linked': '5', 'all': '15', 'refs': '4', 'help': ''})
    p.check('Save is now the button of the page\'s colour, and Analyse again beside it', await p.ev(
        "['zfAnalyse', 'zfSave'].map((id) => { const b = document.getElementById(id); return [b.textContent, b.disabled, b.classList.contains('secondary')]; })"),
        [['Analyse again', False, True], ['Save document', False, False]])
    p.check('its items have no link to the reader\'s own Zotero', await p.ev("document.querySelectorAll('.zf-inzotero').length"), 0)
    await p.press(card('Ferreira 2014', act('leave')))
    await p.need(f"({STANDS})['Ferreira 2014'] === 'left'", 'the decision')
    p.check('nothing decided about it is kept', [await p.ev('ZFKeep.documents()'), await p.ev("document.getElementById('zfKeptInfo').hidden")], [[], True])

    # --- a file of one's own after it ---------------------------------------
    await p.give(('fixture.docx', fixture('fixture.docx')))
    p.check('a document of one\'s own puts the example\'s library away with its document', await p.ev(
        "[ZFPage.getState().db, ZFPage.getState().run, document.getElementById('zfScope').disabled, document.getElementById('zfDbInfo').hidden, document.getElementById('zfAnalyse').disabled]"),
        [None, None, True, True, True])
    p.check('... and the steps go on from there', await p.ev(steps), ['done The Word document', 'now Your Zotero library', ' Analyse'])
    p.check('... without the way to the example', await p.ev("!!document.querySelector('[data-on-click=\"zf:example\"]')"), False)
    await p.reload()
    await p.press(act('example'))
    await p.need(DONE, 'the example, analysed')
    await p.press(card('Ferreira 2014', act('leave')))
    await p.need(f"({STANDS})['Ferreira 2014'] === 'left'", 'the decision')
    await p.give(('fixture-wal.sqlite', fixture('fixture-wal.sqlite')))
    p.check('a library of one\'s own puts the example\'s document away', await p.ev("[ZFPage.getState().doc, ZFPage.getState().db.name, ZFPage.getState().run]"),
            [None, 'fixture-wal.sqlite', None])
    await tick(p, False, 'zfKeep')
    await tick(p, True, 'zfKeep')
    p.check('... and what was decided about it is not kept, the setting ticked again', await p.ev('ZFKeep.documents()'), [])

    # --- a document that cites nothing -----------------------------------------
    texts = ['A line with nothing to cite.', 'The figures were drawn with a program (Excel 2019).', 'References', 'Smith J, 2020. Buffer erosion in dilute groundwater. Applied Clay Science 185, 105–117.']
    await p.give(('plain.docx', make_docx(texts, headings=(2,))))
    await analyse(p)
    p.check('a document without a citation is said to have none, with where else to look', await p.ev("[document.getElementById('zfReview').textContent, document.getElementById('zfSummary').hidden]"),
            ['No plain-text citation was found in the document. What has the form of a citation and was not read as one is under “Not citations”. '
             'The paragraphs of the reference list are not searched: the tab Reference list says where it begins and ends.', True])
    p.check('... and to save it is not what is next', [re.sub(r'\(\d+\.\d s\)', '(… s)', await p.ev(STATUS)), await p.ev("['zfAnalyse', 'zfSave'].map((id) => document.getElementById(id).classList.contains('secondary'))")],
            ['No plain-text citation was found in the document (… s).', [True, True]])


# ---------------------------------------------------------------------------
# The document written
# ---------------------------------------------------------------------------

async def part_write(p):
    p.check('the document is read', await p.give(('fixture.docx', fixture('fixture.docx'))), 'Now open your zotero.sqlite.')
    info = await p.ev("document.getElementById('zfDocInfo').textContent")
    p.check('its paragraphs are counted, those of the notes apart', 'fixture.docx' in info and re.search(r'fixture\.docx([\d,]+ paragraphs, 1 paragraph in notes)\d', info) is not None)
    p.check('its tracked changes are counted', '3 tracked changes already in it' in info)
    p.check('and its existing citations', 'Already coded: 1 Zotero citation, 1 EndNote citation.' in info)
    p.check('the database opens (sql.js from cdnjs, integrity checked)',
            await p.give(*((n, fixture(n)) for n in ('fixture-wal.sqlite', 'fixture-wal.sqlite-wal'))), 'Press Analyse.')
    info = await p.ev("document.getElementById('zfDbInfo').textContent")
    p.check('the -wal file is replayed', '11 pages of recent changes replayed from the WAL file' in info)
    p.check('13 citable items, Stone from the -wal file among them', '13 citable items in My Library and Team references' in info)
    p.check('the scope list has both libraries and the live collections',
            await p.ev("[...document.getElementById('zfScope').options].map(o => o.textContent).join('|')"),
            'All libraries (13)|My Library (11)|Team references (2)|My Library / Thesis (1)|My Library / Thesis / Chapter 2 (2)|Team references / Site data (1)')
    await analyse(p)

    p.check('where every reference stands', await p.ev(STANDS), {
        'Smith 2020': 'matched', 'Garcia & Lopez 2021': 'matched', 'Brown 2019': 'matched', 'Jones 2020': 'matched', 'Zzyzx 1999': 'none', 'Öhman et al. 2014': 'matched',
        'Lane 2014': 'matched', 'Bildtgård 2010': 'matched', 'Stone et al. 2017': 'year', 'Nilsson 2015': 'ambiguous', 'SKB R-13-25': 'matched', 'SKB R-19-01': 'matched'})
    links = await p.ev(LINKS)
    p.check('the reference list settles the two Jones 2020 papers', [links['Jones 2020'], await p.ev("[...ZFPage.getState().run.works.values()].find((w) => w.label === 'Jones 2020').result.entryConfirmed")],
            ['JONES20A', True])
    p.check('report numbers find their items, in the group library too', [links['SKB R-13-25'], links['SKB R-19-01']], ['OHMAN014', 'BROWN019'])
    labels = await p.ev('ZFPage.getState().run.parsed.refs.map((r) => r.label)')
    p.check('the deleted "(Jones, 2018)" is not a citation', 'Jones 2018' in labels, False)
    p.check('the existing Zotero citation is not found again', labels.count('Lane 2014'), 1)
    p.check('the EndNote citation is found in its field result', labels.count('Brown 2019') >= 4)
    p.check('the footnote citation is found', await p.ev("ZFPage.getState().run.parsed.groups.some(g => g.story === 'footnote' && g.text === '(Smith, 2020)')"))
    p.check('the table citation is found', await p.ev("ZFPage.getState().run.parsed.groups.some(g => ZFPage.getState().run.shown[g.para].startsWith('In a table'))"))
    p.check('one uncited entry', await p.ev("ZFPage.getState().run.uncited.map(e => e.text)"), ['Uncited U, 2001. Never cited anywhere. Nowhere Press.'])

    # --- decisions, and a save without comments -------------------------------
    await p.press(f"({card('Nilsson 2015')}.querySelectorAll('[data-on-click=\"zf:choose\"]')[1])")
    await p.press(card('Stone et al. 2017', act('choose')))
    await p.says('the choices are in use', f"['Nilsson 2015', 'Stone et al. 2017'].map((l) => ({LINKS})[l])", ['NILSS15B', 'STONE018'])
    p.check('both comment options are on by default', await p.ev("[document.getElementById('zfComment').checked, document.getElementById('zfSummaryComment').checked]"), [True, True])
    await tick(p, False, 'zfComment', 'zfSummaryComment')
    name, saved = await save(p)
    status = await p.ev(STATUS)
    p.note(status)
    p.check('the save reports what it wrote', [name, status.startswith('Saved fixture_zotero.docx: ')], ['fixture_zotero.docx', True])
    await tab(p, 'linked')
    report = await p.ev("document.getElementById('zfSaveReport').textContent")
    p.check('the footnote-reference case is refused with its reason', 'the text contains a footnote reference' in report)
    p.check('the half-resolved parenthesis is left as text', 'not every reference in it is resolved yet' in report)
    original = fixture('fixture.docx')
    check_document(p, original, saved)

    # --- with comments ------------------------------------------------------------
    await tick(p, True, 'zfComment', 'zfSummaryComment')
    # A level and a place to look chosen after Analyse take effect at the next
    # one: the summary names those this analysis used (check_comments).
    set_level_scope = ("(() => { const l = document.getElementById('zfLevel'); l.value = '%s'; l.dispatchEvent(new Event('change', { bubbles: true }));"
                       " const s = document.getElementById('zfScope'); s.value = '%s'; s.dispatchEvent(new Event('change', { bubbles: true })); })()")
    await p.ev(set_level_scope % ('2', 'lib:2'))
    _, commented = await save(p)
    status = await p.ev(STATUS)
    p.note(status)
    p.check('the save says the places left as text have comments, and there is a summary',
            ['3 places left as text, each with a comment' in status, 'a summary comment at the start' in status], [True, True])
    check_comments(p, original, saved, commented)
    await p.ev(set_level_scope % ('1', ''))

    # --- what the user leaves as text on purpose is not commented on ---------------
    await tab(p, 'review')
    await p.press(card('Zzyzx 1999', act('leave')))
    await p.need(f"({STANDS})['Zzyzx 1999'] === 'left'", 'the decision')
    _, meant = await save(p)
    texts = comment_texts(opened(meant).read('word/comments.xml'), 'Zoterify')
    p.check('a citation left as text on purpose has no comment, one with another reference in it too, and the summary counts it',
            [len(texts), [line for lines in texts.values() for line in lines if line.startswith('Left as text')]],
            [2, ['Left as text: 3 citations (2 left so on purpose, 1 that could not be replaced safely); 1 of them has a comment saying why.']])
    await tick(p, False, 'zfComment', 'zfSummaryComment')

    # A document with no comments part yet: the writer makes one.
    await check_new_comments_part(p)

    # --- without Track Changes -----------------------------------------------------
    await tick(p, False, 'zfTrack', 'zfKeepTracking')
    p.check('with no change tracked and no comment, nothing carries the author\'s name', await p.ev("document.getElementById('zfAuthor').disabled"))
    plain = opened((await save(p))[1])
    doc = part(plain)
    p.check('without Track Changes: no revision by the page', [e for e in doc.getElementsByTagNameNS(W, '*') if local(e) in ('ins', 'del') and e.getAttributeNS(W, 'author') == 'Zoterify'], [])
    p.check('Alice\'s revisions are still there', len([e for e in doc.getElementsByTagNameNS(W, '*') if local(e) in ('ins', 'del', 'rPrChange') and e.getAttributeNS(W, 'author') == 'Alice']) >= 3)
    p.check('the same fields are written', sorted(f['text'] for f in zotero_fields(doc) if not f['deleted']), sorted(f['text'] for f in zotero_fields(part(opened(saved))) if not f['deleted']))
    p.check('the old EndNote field is gone, not struck through', 'EN.CITE' in plain.read('word/document.xml').decode(), False)
    p.check('the text reads the same', all(visible_text(a) == visible_text(b) for a, b in zip(paragraphs(part(opened(original))), paragraphs(doc))))
    p.check('Track Changes is not switched on', b'trackRevisions' in plain.read('word/settings.xml'), False)
    p.check('no people.xml without revisions', 'word/people.xml' in plain.namelist(), False)


async def save(p):
    """The document saved by the button; its name and bytes."""
    n = await p.ev('window.__saved.length')
    await p.press('#zfSave')
    await p.need(f'window.__saved.length > {n} && !ZFPage.getState().busy', 'the saved document')
    return await p.saved()


# ---------------------------------------------------------------------------
# The (i) panels
# ---------------------------------------------------------------------------

async def part_info(p):
    """The (i) beside each section, setting and tab (resources/js/kvot-info.js):
    every slot has a topic and every Help link a target; each (i) opens its
    own topic, and the ×, the same (i) and Escape close it; a list of
    choices marks the current setting; the panel sits between the header and
    the footer; "Read more in Help" leads to the paragraph."""
    await open_fixture(p)
    with open(os.path.join(HERE, '..', '..', 'zoterify.html'), encoding='utf-8') as f:
        static = f.read().count('data-info-key="')
    audit = await p.ev('KvotInfo.audit()')
    p.note(audit)
    p.check('every (i) slot has a topic', audit['noTopic'], [])
    p.check('every topic has a title, and its Help link a target in the page', audit['brokenMore'], [])
    p.check('no topic is without its slot', audit.get('unused', []), [])
    p.check(f'an (i) in every slot, at least the {static} of the markup', [audit['buttons'] >= static, audit['buttons'] == audit['slots']], [True, True])
    # A section heading's (i) is in the slot before its <details>, not in the
    # summary: Chrome reports every control inside a <summary>.
    p.check('no (i) slot is inside a <summary>', audit.get('inSummary'), [])
    p.check('nor any other control inside a <summary>', await p.ev(NO_CONTROL_IN_SUMMARY), '')
    p.check('each heading\'s (i) is centred on its line, at its end', await p.ev(HEADING_I_OFF % '.kvot-info-sec'), '')
    # (Not the full window's buttons at the tabs' ends, kvot-fullwin.js: their
    # title names an icon, as the footer's own switch has one.)
    p.check('no tooltip is left on the tool: the (i) holds that text',
            await p.ev("[...document.querySelectorAll('#zf [title]')].filter(e => !e.closest('.kvot-fullwin, .kvot-fullwin-home')).length"), 0)

    sections = "[...document.querySelectorAll('details.zf-sec')].map(d => d.open)"
    folded = await p.ev(sections)
    rows = await p.ev("""[...document.querySelectorAll('.kvot-info-slot .info-btn')].map((b) => {
        b.click();
        const panel = document.querySelector('.info-panel');
        const title = panel ? panel.querySelector('.info-panel-title').textContent : '';
        const body = panel ? panel.querySelector('.info-panel-body').textContent : '';
        const row = [b.dataset.info, title, b.getAttribute('aria-label') === `About ${title}`, b.getAttribute('aria-expanded') === 'true',
                     body.trim().length > 40, !/[*][*]|`/.test(body)];
        if (panel) panel.querySelector('.info-panel-close').click();
        return row.concat([!document.querySelector('.info-panel'), b.getAttribute('aria-expanded') === 'false']);
    })""")
    p.check(f'each of the {len(rows)} (i)s opens its own topic, named as its label says, with no stray markup, and the × closes it',
            [r for r in rows if not (r[1] and all(r[2:]))], [])
    p.check('... and no section folded or unfolded on the way', await p.ev(sections), folded)

    # A real press on the (i) of a section heading, then the same (i), then Escape.
    here = '[data-info="sec:match"]'
    await p.press(here)
    await p.says('a press on the (i) of a section heading opens its topic, and the section stays open',
                 "[KvotInfo.current(), document.querySelector('.info-panel .info-panel-title').textContent, document.getElementById('sec-match').open]", ['sec:match', 'Matching', True])
    await p.press(here)
    await p.says('the same (i) closes it', "[!!document.querySelector('.info-panel'), document.getElementById('sec-match').open]", [False, True])
    await p.press(here)
    await p.need("document.querySelector('.info-panel')", 'the panel')
    await p.key('Escape')
    await p.says('Escape closes it, and the focus goes back to its (i)', f"!document.querySelector('.info-panel') && document.activeElement === document.querySelector('{here}')")

    # Function topics follow the settings.
    current = "[...document.querySelectorAll('.info-panel .info-choices dt.is-current')].map(d => d.textContent)"
    level = "(() => { const s = document.getElementById('zfLevel'); s.value = '%d'; s.dispatchEvent(new Event('change', { bubbles: true })); })()"
    await p.ev("KvotInfo.open('set:level')")
    before = await p.ev(current)
    await p.ev(level % 2)
    after = await p.ev(current)
    await p.ev(level % 1)
    p.check('a list of choices marks the current setting, and follows it while open', [before, after], [['Balanced'], ['Strict']])
    p.check('the thresholds shown are the matcher\'s',
            await p.ev("[...document.querySelectorAll('.info-panel .info-facts dt')].slice(0, 3).map(d => `${d.textContent}: ${d.nextElementSibling.textContent}`).join('|')"),
            await p.ev("Object.entries(ZFMatch.LEVELS).map(([k, v]) => `${k[0].toUpperCase()}${k.slice(1)}: fit ${v.name.toFixed(2)} · ahead ${v.margin.toFixed(2)}`).join('|')"))
    await p.ev("KvotInfo.open('set:scope')")
    p.check('the scope topic says what is chosen', await p.ev("document.querySelector('.info-panel .info-facts dd').textContent"), 'All libraries (13)')
    await p.says('the panel sits between the header and the footer, at the right-hand edge',
                 """(() => { const panel = document.querySelector('.info-panel');
              panel.getAnimations().forEach((a) => a.finish());   // it slides in from 24px to the right
              const p = panel.getBoundingClientRect();
              return [p.top - document.querySelector('header').getBoundingClientRect().bottom,
                      document.querySelector('footer').getBoundingClientRect().top - p.bottom, innerWidth - p.right].map(Math.round).map(Math.abs); })()""",
                 [0, 0, 0])
    await p.ev("KvotInfo.open('set:comment')")
    await p.press('.info-panel .info-panel-more')
    await p.says('"Read more in Help" closes the panel, shows the Help and scrolls to the paragraph',
                 """(() => { const pane = document.getElementById('zfPane-help'), b = document.getElementById('help-comments').getBoundingClientRect();
              let box = document.getElementById('help-comments'); while (box && !(box.scrollHeight > box.clientHeight + 4 && /auto|scroll/.test(getComputedStyle(box).overflowY))) box = box.parentElement;
              const a = box.getBoundingClientRect();
              return [!document.querySelector('.info-panel'), !pane.hidden, box.scrollTop > 0, b.top >= a.top - 1 && b.top < a.bottom]; })()""",
                 [True, True, True, True])


# ---------------------------------------------------------------------------
# Abbreviated names
# ---------------------------------------------------------------------------

async def set_names(p, text):
    await p.ev(f"(() => {{ const b = document.getElementById('zfNames'); b.value = {json.dumps(text)}; for (const t of ['input', 'change']) b.dispatchEvent(new Event(t, {{ bubbles: true }})); }})()")


async def part_names(p):
    """The list of abbreviated names: paragraph 19 of the fixture, with
    "Data report: SKB R-19-01" listed; a document with such a list of its
    own; and a database that is none."""
    await open_fixture(p)
    await tick(p, False, 'zfComment')
    await set_names(p, 'Data report: SKB R-19-01\nno colon here')
    p.check('the list is read as it is typed, with the line it cannot read', await p.ev("[...document.querySelectorAll('#zfNamesInfo li')].map(l => l.textContent)"),
            ['Line 2: there is no colon between the name and what it refers to.', 'Data report → report number R-19-01'])
    await set_names(p, 'Data report: SKB R-19-01')
    p.check('the bold option is on by default', await p.ev("document.getElementById('zfBoldNames').checked"))
    await analyse(p)
    rows = await p.ev("ZFPage.getState().run.parsed.refs.map((r, i) => [r.label, ZFPage.statusOf(i), (ZFPage.resolve(i) || { item: {} }).item.key, ZFPage.getState().run.parsed.groups[r.group].text]).filter(r => r[0] === 'Data report')")
    p.check('the name, twice in running text and once in a parenthesis, is matched by its report number',
            rows, [['Data report', 'matched', 'BROWN019', 'Data report'], ['Data report', 'matched', 'BROWN019', 'Data report'],
                   ['Data report', 'matched', 'BROWN019', '(Data report, Section 3)']])
    await tab(p, 'all')
    p.check('"All citations" says which were not in bold', await p.ev("[...document.querySelectorAll('#zfAll tr')].filter(r => r.textContent.includes('not in bold')).length"), 2)
    await tab(p, 'linked')
    p.check('"Resolved" too', await p.ev("[...document.querySelectorAll('#zfLinked tr')].find(r => r.textContent.includes('Data report')).querySelector('.zf-kind').textContent"),
            'abbreviated name · 2 of 3 not in bold')
    await tab(p, 'refs')
    p.check('a name of one\'s own list is not said to be wanting in the reference list', await p.ev("[...document.querySelectorAll('#zfRefs-0 + ul li > b')].map((e) => e.textContent)"), ['Zzyzx 1999', 'Stone et al. 2017', 'Nilsson 2015'])
    await tab(p, 'doc')
    await p.press("([...document.querySelectorAll('.zf-m')].find((e) => e.textContent === 'Data report'))")
    p.check('its card has the line of the list, and nothing about its being a citation', await p.ev("[document.querySelector('.zf-here .zf-hint').textContent, [...document.querySelectorAll('.zf-here button')].map((b) => b.textContent)]"),
            ['Your list: Data report → report number R-19-01', ['¶ 20', 'cited 3 times', '✕', 'Unlink']])
    z = opened((await save(p))[1])
    keep_copy(z.fp.getvalue(), '-names')
    ps = paragraphs(part(z))
    fields = field_runs(ps[19])
    p.check('three fields, and "the data report" in lower case left as prose',
            [''.join(t for t, _ in f['runs']) for f in fields], ['Data report', 'Data report', '(Data report, Section 3)'])
    p.check('each keeps its text: Zotero is told not to update it', [f['json']['properties'].get('dontUpdate') for f in fields], [True, True, True])
    p.check('... and each cites the report numbered R-19-01, the parenthesis with its section',
            [[(ci['uris'][0].rsplit('/', 1)[1], ci.get('locator'), ci.get('label')) for ci in f['json']['citationItems']] for f in fields],
            [[('BROWN019', None, None)], [('BROWN019', None, None)], [('BROWN019', '3', 'section')]])
    p.check('the name not in bold is made bold, w:b where the schema puts it', fields[0]['runs'], [('Data report', ['rFonts', 'b', 'lang'])])
    p.check('the name in bold stays so', fields[1]['runs'], [('Data report', ['b'])])
    p.check('in the parenthesis only the name is made bold', fields[2]['runs'], [('(', []), ('Data report', ['b']), (', Section 3)', [])])
    others = [f for k, q in enumerate(ps) if k != 19 for f in field_runs(q)]
    p.check('other citations are left for Zotero to format', [f for f in others if f['json'].get('properties', {}).get('dontUpdate')], [])
    original = paragraphs(part(opened(fixture('fixture.docx'))))[19]
    p.check('accepting or rejecting the changes gives the text as it was', [visible_text(ps[19]), visible_text(ps[19], reject_author='Zoterify')], [visible_text(original)] * 2)
    summary = [line for lines in comment_texts(z.read('word/comments.xml'), 'Zoterify').values() for line in lines if line.startswith('By abbreviated name')]
    p.check('the summary counts them, and the names that were not in bold',
            summary, ['By abbreviated name: 3 citations, each keeping the name as its text, which Zotero leaves as it is; 2 names were not in bold and now are.'])

    # --- a name whose work is not in the reference list --------------------------
    await set_names(p, 'Field notes: SKB R-19-01')
    texts = ['The Field notes say so (Smith 2020), as does Berg (2001).', 'References', 'Smith J, 2020. Buffer erosion in dilute groundwater. Applied Clay Science 185, 105–117.']
    await p.give(('notes.docx', make_docx(texts, headings=(1,))))
    await analyse(p)
    p.check('a name of the list is not looked for in the reference list', await p.ev(f"[({STANDS})['Field notes'], ({COUNTS}).refs]"), ['matched', '1'])
    await tab(p, 'refs')
    p.check('... nor said to be missing in it', await p.ev("[...document.querySelectorAll('#zfRefs-0 + ul li > b')].map((e) => e.textContent)"), ['Berg 2001'])
    lines = [line for lines in comment_texts(opened((await save(p))[1]).read('word/comments.xml'), 'Zoterify').values() for line in lines]
    p.check('... in the document neither', [line for line in lines if line.startswith('Cited, and not')], ['Cited, and not in the reference list: Berg 2001.'])
    await set_names(p, 'Data report: SKB R-19-01')

    # --- a document with its own list of them -----------------------------------
    # The names not yet in the user's list are offered, and added with their
    # report number or, without one, their title and year.
    texts = ['The Data report and the Climate report agree (SKB 2011).', 'References', 'References with abbreviated names',
             'Data report, 2019. Groundwater flow at Forsmark. SKB R-19-01, Svensk Kärnbränslehantering AB.',
             'Climate report, 2014. Hydrogeological modelling of SFR. Svensk Kärnbränslehantering AB.',
             'Other references', 'SKB, 2011. A report of that year. Svensk Kärnbränslehantering AB.']
    await p.give(('names.docx', make_docx(texts)))
    await analyse(p)
    p.check('the names of the reference list not yet listed are offered', await p.ev("document.getElementById('zfNamesAdd').textContent"),
            'The reference list has 1 abbreviated name not in this list: Climate report. Add it')
    await p.press('#zfNamesAdd button')
    await p.says('... and added, by its title and year for want of a report number',
                 "[document.getElementById('zfNames').value, document.getElementById('zfNamesAdd').hidden]", ['Data report: SKB R-19-01\nClimate report: Hydrogeological modelling of SFR 2014\n', True])
    await analyse_again(p)
    p.check('both names are then citations, the second found by its title words', await p.ev(f"['Data report', 'Climate report'].map((l) => [({STANDS})[l], ({LINKS})[l]])"),
            [['matched', 'BROWN019'], ['matched', 'OHMAN014']])

    # --- a file that is no database ------------------------------------------------
    # The list of where to look is again the one the page starts with, as no
    # library is open; the analysis before it stays, and a save of it names
    # the database it used.
    await p.give(('broken.sqlite', b'not a database at all'))
    status = await p.ev(STATUS)
    p.check('a file that is not SQLite is refused with the reason', status.startswith('broken.sqlite: This is not an SQLite database.'))
    p.check('... and the list of where to look is the one the page starts with', await p.ev("[[...document.getElementById('zfScope').options].map(o => o.textContent), document.getElementById('zfScope').disabled]"),
            [['All libraries'], True])
    z = opened((await save(p))[1])
    first = [lines[0] for lines in comment_texts(z.read('word/comments.xml'), 'Zoterify').values() if lines and lines[0].startswith('Zoterify, ')]
    p.check('a save of the analysis made before names the database that analysis used', [re.sub(r'^Zoterify, [\d-]+ [\d:]+: ', '', line) for line in first],
            ['this document was matched against fixture-wal.sqlite (All libraries (13)), with balanced matching.'])


async def analyse_again(p):
    """Analyse pressed where there is an analysis: the next one waited for."""
    await p.ev('void (window.__run = ZFPage.getState().run)')
    await p.press('#zfAnalyse')
    await p.need(f'{DONE} && ZFPage.getState().run !== window.__run', 'the next analysis')


def keep_copy(data, suffix=''):
    """ZF_KEEP=path keeps the saved documents there, to open in Word."""
    if os.environ.get('ZF_KEEP'):
        with open(os.environ['ZF_KEEP'].replace('.docx', f'{suffix}.docx'), 'wb') as f:
            f.write(data)


# ---------------------------------------------------------------------------
# To review
# ---------------------------------------------------------------------------

async def part_review(p):
    await open_fixture(p)
    await analyse(p)
    p.check('the cards, in their groups', await p.ev("[...document.querySelectorAll('#zfReview > *')].map((e) => e.matches('h3') ? e.firstChild.textContent : e.className + ' ' + e.querySelector('.zf-cite').textContent)"),
            ['Choose the item', 'zf-item amb Nilsson 2015', 'The year differs', 'zf-item sug Stone et al. 2017', 'Not found', 'zf-item none Zzyzx 1999'])
    p.check('a chip for each group there is', await p.ev(CHIPS), ['To go through 3', 'Choose 1', 'Year differs 1', 'Not found 1'])
    p.check('how far it is, and what a save would do', await p.ev("[...document.getElementById('zfSummary').querySelectorAll('.zf-far, .zf-far-note')].map((e) => e.textContent)"),
            ['9 of 12 references resolved, 3 to go through', 'Saved now, 17 of the 21 citations in the text become Zotero citations.'])
    p.check('the citation is marked in its sentence', await p.ev(f"{card('Nilsson 2015', '.zf-context')}.innerHTML"), 'Swelling was measured (<mark>Nilsson, 2015</mark>) twice.')
    p.check('... a narrative one with its author', await p.ev("(() => { const { run } = ZFPage.getState(); const w = [...run.works.values()].find((x) => x.label === 'Öhman et al. 2014'); return run.shown[run.parsed.groups[w.ref.group].para]; })()"),
            'Results from Öhman et al. (2014) agree.')
    p.check('an item has its facts: where it was published, its key and its library', await p.ev(f"{card('Stone et al. 2017', '.zf-itemline')}.textContent"),
            'Stone; Rees; Wu (2018) Quality conventionsjournal article · STONE018 · My Library · Show in Zotero')
    p.check('the list is one stop of the Tab key', await p.ev("[...document.querySelectorAll('#zfReview .zf-item')].map((c) => c.tabIndex)"), [0, -1, -1])
    p.check('with nothing decided there is nothing to take back', await p.ev("document.getElementById('zfUndo').hidden"))

    # --- by the keys ----------------------------------------------------------
    await p.press(card('Nilsson 2015', '.zf-cite'))
    await p.says('a press on a card puts the keyboard on it', ON, 'Nilsson 2015')
    await p.key('ArrowDown')
    await p.says('Down goes to the next card', ON, 'Stone et al. 2017')
    await p.key('ArrowDown', 'ArrowDown')
    await p.says('... and stops at the last', ON, 'Zzyzx 1999')
    p.check('... which is then the stop', await p.ev("[...document.querySelectorAll('#zfReview .zf-item')].map((c) => c.tabIndex)"), [-1, -1, 0])
    await p.key('ArrowUp', 't')
    await p.says('a card decided, the keyboard goes to the one after it', f"[{ON}, {CARDS}]", ['Zzyzx 1999', ['Nilsson 2015', 'Zzyzx 1999']])
    await p.key('u')
    await p.says('... and with u back to it', ON, 'Stone et al. 2017')
    await p.key('ArrowUp', 'ArrowUp')
    await p.says('Up goes back', ON, 'Nilsson 2015')
    await p.key('2')
    await p.says('2 takes the second item', f"[({LINKS})['Nilsson 2015'], ({STANDS})['Nilsson 2015']]", ['NILSS15B', 'chosen'])
    p.check('... its card is gone, and the keyboard on the next', [await p.ev(CARDS), await p.ev(ON)], [['Stone et al. 2017', 'Zzyzx 1999'], 'Stone et al. 2017'])
    p.check('... and the status line says what was done and what is left', await p.ev(STATUS), 'Nilsson 2015: linked to Nilsson (2015) Bentonite erosion rates. 2 to go through.')
    p.check('... and what Undo would take back', await p.ev("document.getElementById('zfUndoWhat').textContent"), 'Nilsson 2015: linked')
    p.check('... the chips and the tabs too', [await p.ev(CHIPS), (await p.ev(COUNTS))['review'], (await p.ev(COUNTS))['linked']], [['To go through 2', 'Year differs 1', 'Not found 1'], '2', '10'])
    await p.key('1')
    await p.says('1 takes the first', f"({LINKS})['Stone et al. 2017']", 'STONE018')
    await p.key('/')
    await p.says('/ goes to the search', "document.activeElement.matches('.zf-search input')")
    await p.type('j')
    await p.says('one letter is not searched for, and nothing is said of it', f"[{card('Zzyzx 1999', '.zf-search input')}.value, {card('Zzyzx 1999', '.zf-found')}.childElementCount]", ['j', 0])
    await p.type('ones copper')
    found = "[...document.querySelectorAll('#zfReview .zf-found .zf-itemline')].map((e) => e.firstChild.textContent + e.querySelector('.zf-year').textContent)"
    await p.says('the library is searched by author and title words', found, ['Jones (2020)'])
    await p.key('ArrowDown')
    await p.says('Down goes to what it found', "document.activeElement.matches('.zf-found button')")
    await p.key('ArrowUp')
    await p.says('... and Up from the first of them back to the search', "document.activeElement.matches('.zf-search input')")
    await p.key('Escape')
    await p.says('Escape leaves the search for its card, what was typed kept', f"[{ON}, {card('Zzyzx 1999', '.zf-search input')}.value]", ['Zzyzx 1999', 'jones copper'])
    await p.key('/', 'ArrowDown', 'Enter')
    await p.says('Enter takes the item found', f"[({LINKS})['Zzyzx 1999'], ({STANDS})['Zzyzx 1999']]", ['JONES20B', 'picked'])
    await p.says('with nothing left, the list says so and what is next', "[document.querySelector('#zfReview .zf-empty').textContent, document.activeElement === document.querySelector('#zfReview .zf-empty'), document.getElementById('zfTab-review').querySelector('.attention')]",
                 ['Nothing left to go through: every reference is resolved, or left as text by you. Save the document.', True, None])

    p.check('... and so does the status line', await p.ev(STATUS), 'Zzyzx 1999: linked to Jones (2020) Copper corrosion under reducing conditions. Nothing left to go through: save the document.')

    # --- taken back -------------------------------------------------------------
    p.check('the last decision is named beside Undo', await p.ev("document.getElementById('zfUndoWhat').textContent"), 'Zzyzx 1999: linked')
    await p.press(act('undo'))
    await p.says('Undo brings its card back, the keyboard on it, with what was typed and found', f"[{ON}, {card('Zzyzx 1999', '.zf-search input')}.value, {found}]", ['Zzyzx 1999', 'jones copper', ['Jones (2020)']])
    await p.key('u')
    await p.says('u takes back the one before', f"[{ON}, ({STANDS})['Stone et al. 2017']]", ['Stone et al. 2017', 'year'])
    await p.key('0')
    await p.says('0: none of these', f"({STANDS})['Stone et al. 2017']", 'dismissed')
    p.check('... it is then among those not found', await p.ev("[...document.querySelectorAll('#zfReview h3')].at(-1).firstChild.textContent + ': ' + [...document.querySelectorAll('#zfReview .zf-item.none .zf-cite')].map((e) => e.textContent).join()"),
            'Not found: Zzyzx 1999,Stone et al. 2017')
    await p.press(card('Stone et al. 2017', act('withdraw')))
    await p.says('the Undo of a card takes back that decision, and the keyboard stays with it', f"[({STANDS})['Stone et al. 2017'], {ON}]", ['year', 'Stone et al. 2017'])
    await p.press(card('Zzyzx 1999', '.zf-cite'))
    await p.key('t')
    await p.says('t: left as text', f"[({STANDS})['Zzyzx 1999'], {CHIPS}]", ['left', ['To go through 1', 'Year differs 1', 'Left as text 1']])
    p.check('... which is not to go through', await p.ev(f"[document.querySelector('#zfSummary .zf-far').textContent, {STATUS}, ({COUNTS}).review]"),
            ['10 of 12 references resolved, 1 left as text, 1 to go through', 'Zzyzx 1999: left as text. 1 to go through.', '1'])
    await p.press('#zfChips [data-group="left"]')
    await p.says('its chip shows what was left, and keeps the keyboard', f"[{CARDS}, document.querySelector('#zfChips [aria-pressed=\"true\"]').dataset.group, document.activeElement.dataset.group]", [['Zzyzx 1999'], 'left', 'left'])
    await p.press(card('Zzyzx 1999', act('withdraw')))
    await p.says('... and with none left there, all there is to go through is shown', CARDS, ['Stone et al. 2017', 'Zzyzx 1999'])

    # --- what is a citation --------------------------------------------------------
    await p.press(card('Zzyzx 1999', '.zf-cite'))
    await p.key('x')
    await p.says('x: not a citation', "[...ZFPage.getState().run.aside.values()].map((a) => [a.label, a.why, a.at.length])", [['Zzyzx 1999', 'user', 2]])
    p.check('... its words stay with the reference beside it, which can now be written', await p.ev(
        "(() => { const { run } = ZFPage.getState(); const g = run.parsed.groups.find((x) => x.text === '(Smith, 2020; Zzyzx, 1999)'); return [g.refs.map((r) => r.label), g.refs[0].suffix, document.querySelector('.zf-far-note').textContent]; })()"),
        [['Smith 2020'], 'Zzyzx, 1999', 'Saved now, 19 of the 20 citations in the text become Zotero citations.'])
    await p.press('#zfChips [data-group="aside"]')
    await p.says('its chip shows it, with why', "document.querySelector('#zfReview .zf-item').textContent", 'Zzyzx 1999¶ 122 timesyou said that it is not a citationIt is a citationNobody has (Zzyzx, 1999) in a library.')
    await p.press(act('isCitation'))
    await p.says('It is a citation puts it back', f"[({STANDS})['Zzyzx 1999'], ZFPage.getState().run.aside.size]", ['none', 0])
    await p.press(act('undo'))
    await p.says('that taken back, the text is read again without it', f"[({STANDS})['Zzyzx 1999'], ZFPage.getState().run.aside.size]", [None, 1])
    await p.press('#zfChips [data-group="aside"]')
    await p.press('#zfReview .zf-item .zf-cite')
    await p.key('x')
    await p.says('x on what was put aside: it is a citation again', f"[({STANDS})['Zzyzx 1999'], ZFPage.getState().run.aside.size]", ['none', 0])
    await p.press(act('undo'))
    await p.says('... and that taken back too', "ZFPage.getState().run.aside.size", 1)
    await p.press(act('undo'))
    await p.says('both taken back, it is as it was', f"[({STANDS})['Zzyzx 1999'], ZFPage.getState().run.aside.size, {CARDS}]", ['none', 0, ['Stone et al. 2017', 'Zzyzx 1999']])

    # --- a card is left alone by the others --------------------------------------------
    await p.press(card('Zzyzx 1999', '.zf-search input'))
    await p.type(' x')
    await p.ev(f"{card('Zzyzx 1999')}.__mine = true")
    await p.press(card('Stone et al. 2017', act('choose')))
    await p.says('a decision elsewhere leaves a card as it is', f"[{CARDS}, {card('Zzyzx 1999')}.__mine, {card('Zzyzx 1999', '.zf-search input')}.value]", [['Zzyzx 1999'], True, 'jones copper x'])
    p.check('... and nothing in the library has those words', await p.ev(f"{card('Zzyzx 1999', '.zf-found')}.textContent"), 'Nothing in the library has all of those words.')
    await p.press(card('Zzyzx 1999', act('places')))
    await p.says('a reference cited twice shows both places when asked', f"[...{card('Zzyzx 1999')}.querySelectorAll('.zf-places li')].map((li) => li.textContent)",
                 ['¶ 12Nobody has (Zzyzx, 1999) in a library.', '¶ 13Half known (Smith, 2020; Zzyzx, 1999) stays.'])
    p.check('... the keyboard still on the button', await p.ev("[document.activeElement.dataset.onClick, document.activeElement.getAttribute('aria-expanded')]"), ['zf:places', 'true'])
    # A key with Ctrl or Command is the browser's.
    await p.press(card('Zzyzx 1999', '.zf-cite'))
    await p.key('t', mods=2)
    p.check('a key with Ctrl is left to the browser', await p.ev(f"({STANDS})['Zzyzx 1999']"), 'none')


# ---------------------------------------------------------------------------
# A card with many items
# ---------------------------------------------------------------------------

def many_library():
    """The fixture's library with seventy items by one author in one year, and one under another title."""
    spec = importlib.util.spec_from_file_location('fixtures', os.path.join(HERE, 'build-fixtures.py'))
    fx = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(fx)
    folder = tempfile.mkdtemp()
    try:
        path = os.path.join(folder, 'many.sqlite')
        c = sqlite3.connect(path)
        fx.fill(c)
        for k in range(70):
            fx.insert_item(c, (100 + k, 1, 5, f'BERG{k:04d}', '2024-03-01 10:00:00', {'title': f'Study {k + 1} of the bedrock', 'date': '2001-00-00 2001'}, [('Berg', 'Kim', 'author', 0)]))
        c.execute("INSERT INTO fields (fieldID, fieldName) VALUES (15, 'issue')")
        fx.FIELDS[15] = 'issue'
        fx.insert_item(c, (180, 1, 5, 'AHL00001', '2024-03-01 10:00:00', {'title': 'Ice in five parishes', 'date': '2005-00-00 2005', 'publicationTitle': 'Winter Notes', 'volume': '12', 'issue': '3', 'pages': '45--67'},
                           [(n, 'A', 'author', 0) for n in ('Ahl', 'Bok', 'Cederlöf', 'Dahl', 'Ek')]))
        fx.insert_item(c, (200, 1, 5, 'LUND0001', '2024-03-01 10:00:00', {'title': 'On the growth of ice', 'date': '2003-00-00 2003'}, [('Lund', 'Bo', 'author', 0)]))
        c.commit()
        c.close()
        with open(path, 'rb') as f:
            return f.read()
    finally:
        shutil.rmtree(folder)


async def part_long(p):
    texts = ['Bedrock was studied (Berg 2001), and ice grows (Lund 2003; Lund 2004).', 'A boat is another matter (Lund 2006).', 'References', 'Lund B, 2003. A handbook for sailors in northern waters. Harbour Press.',
             'Lund B, 2004. Knots and splices for the owner of a small boat. Harbour Press.',
             'Smith J, 2020. Buffer erosion in dilute groundwater. Applied Clay Science 185.', 'Brown P, 2019. Groundwater flow at Forsmark. SKB R-19-01.']
    await p.give(('long.docx', make_docx(texts, headings=(2,))), ('many.sqlite', many_library()))
    await p.need(READY, 'the two files')
    await analyse(p)
    offered = f"[...{card('Berg 2001')}.querySelectorAll('.zf-cands:not(.zf-found) .zf-itemline')].length"
    p.check('of seventy items the first five are shown', await p.ev(f"[({STANDS})['Berg 2001'], {offered}, {card('Berg 2001', act('showAll'))}.textContent]"), ['ambiguous', 5, 'Show all 70'])
    await p.press(card('Berg 2001', act('showAll')))
    await p.says('... and the rest when asked for, the first nine with a figure', f"[{offered}, {card('Berg 2001', act('showAll'))}.textContent, [...{card('Berg 2001')}.querySelectorAll('.zf-cands .zf-digit')].filter((d) => d.textContent).length]", [70, 'Only the first 5', 9])
    p.check('not in the list: it says so', await p.ev(f"{card('Berg 2001', '.zf-hint')}.textContent"), 'Not in the reference list.')
    p.check('... and which entries are near it, the nearest year first', await p.ev(f"{card('Lund 2006', '.zf-hint')}.textContent"),
            'Not in the reference list. Near it:Lund B, 2004. Knots and splices for the owner of a small boat. Harbour Press.Lund B, 2003. A handbook for sailors in northern waters. Harbour Press.')
    await p.press(card('Berg 2001', '.zf-search input'))
    await p.type('berg')
    hits = f"[...{card('Berg 2001')}.querySelectorAll('.zf-found .zf-itemline')].length"
    await p.says('a search shows eight', f"[{hits}, {card('Berg 2001', act('moreHits'))}.textContent]", [8, '62 more'])
    await p.press(card('Berg 2001', act('moreHits')))
    await p.says('... and fifty more, the keyboard on the first of them', f"[{hits}, {card('Berg 2001', act('moreHits'))}.textContent, [...document.querySelectorAll('.zf-found .zf-btn')].indexOf(document.activeElement)]", [58, '12 more', 8])
    await p.ev(f"(() => {{ const f = {card('Berg 2001', '.zf-search input')}; f.value = 'parishes'; f.dispatchEvent(new Event('input', {{ bubbles: true }})); }})()")
    p.check('an item: three creators and that there are more, and where it was published', await p.ev(f"{card('Berg 2001', '.zf-found .zf-itemline')}.textContent"),
            'Ahl; Bok; Cederlöf et al. (2005) Ice in five parishesWinter Notes 12(3), 45–67 · AHL00001 · My Library · Show in Zotero')
    await p.ev("document.getElementById('zfReview').scrollTop = 900")
    await p.press('#zfChips [data-group="amb"]')
    await p.says('a group is shown from its top', f"[{CARDS}, document.getElementById('zfReview').scrollTop]", [['Berg 2001'], 0])
    await p.press('#zfChips [data-group=""]')
    p.check('an item by the name and of the year whose title is not the entry\'s is offered, not linked, and why', await p.ev(f"[({STANDS})['Lund 2003'], [...{card('Lund 2003')}.querySelectorAll('.zf-hint')].map((e) => e.textContent).pop(), {card('Lund 2003')}.querySelectorAll('.zf-cands:not(.zf-found) .zf-itemline').length]"),
            ['possible', 'The authors and the year fit an item, but the title in the reference list is another.', 1])
    p.check('... of another year too, it is no match', await p.ev(f"[({STANDS})['Lund 2004'], {card('Lund 2004', act('near'))}.textContent]"), ['none', '1 item by that name, with another title'])
    p.check('... the item is not shown before it is asked for', await p.ev(f"[{card('Lund 2004')}.querySelectorAll('.zf-itemline').length, {card('Lund 2004', act('near'))}.getAttribute('aria-expanded')]"), [0, 'false'])
    await p.press(card('Lund 2004', act('near')))
    await p.press(card('Lund 2004', act('choose')))
    await p.says('... but is there to take', f"({LINKS})['Lund 2004']", 'LUND0001')
    await tab(p, 'refs')
    p.check('the entries near one that is not in the list, on the list\'s own page too', await p.ev("[...document.querySelectorAll('#zfRefs-0 + ul li')].map((e) => [e.querySelector('b').textContent, [...e.querySelectorAll('.zf-entry')].map((x) => x.textContent.slice(0, 21))])"),
            [['Berg 2001', []], ['Lund 2006', ['Near it: Lund B, 2004', 'Near it: Lund B, 2003']]])


# ---------------------------------------------------------------------------
# The document with its marks
# ---------------------------------------------------------------------------

def mark(n):
    """The mark of the n-th reference of the document."""
    return f'(document.querySelector(\'.zf-m[data-ref="{n}"]\'))'


async def part_document(p):
    await open_fixture(p)
    await analyse(p)
    await tab(p, 'doc')
    chips = "[...document.querySelectorAll('#zfMarks .zf-chip')].map((b) => b.firstChild.textContent + ' ' + b.lastChild.textContent)"
    p.check('every citation is marked by where it stands', await p.ev(chips), ['Resolved 20', 'To decide 2', 'Not found 2'])
    para = lambda label: f"([...document.querySelectorAll('.zf-p')].find((e) => e.dataset.label === {json.dumps(label)}))"
    p.check('a citation with its author is one mark, one in brackets the reference in them', await p.ev(
        f"[{para('¶ 3')}, {para('¶ 4')}].map((e) => [...e.querySelectorAll('.zf-m')].map((m) => m.className + ': ' + m.textContent))"),
        [['zf-m ok: Smith (2020, p. 4)'], ['zf-m ok: Garcia & Lopez, 2021', 'zf-m ok: Brown 2019']])
    p.check('the text is the document\'s as it stands: another\'s insertion in it, a deletion not', await p.ev(f"[{para('¶ 5')}.textContent, {para('¶ 6')}.textContent]"),
            ['Flow is channelled as reported (Brown, 2019) earlier and stable.', 'The new view (Smith, 2020) holds.'])
    p.check('a citation Zotero has already is not marked', await p.ev(f"[{para('¶ 7')}.textContent, {para('¶ 7')}.querySelectorAll('.zf-m').length]"), ['Quality is contingent (Lane, 2014).', 0])
    p.check('the reference list is in it, with what nothing cites, and the notes under a heading of theirs', await p.ev(
        "[[...document.querySelectorAll('.zf-p.list')].length, [...document.querySelectorAll('.zf-uncited')].map((e) => e.parentNode.textContent), document.querySelector('#zfDocText h3').textContent, document.querySelector('#zfDocText h3').nextElementSibling.textContent]"),
        [9, ['Uncited U, 2001. Never cited anywhere. Nowhere Press. nothing cites it'], 'Footnotes', ' A note citing (Smith, 2020) as well.'])

    # --- a card under its paragraph ---------------------------------------------------
    of = "(() => { const { run } = ZFPage.getState(); return Object.fromEntries(run.parsed.refs.map((r, i) => [r.label, i]).reverse()); })()"
    at = await p.ev(of)
    nilsson, stone, zzyzx = mark(at['Nilsson 2015']), mark(at['Stone et al. 2017']), mark(at['Zzyzx 1999'])
    here = "(() => { const h = document.querySelector('.zf-here'); return h && [h.previousElementSibling.dataset.label, h.querySelector('.zf-cite').textContent, h.querySelector('.zf-status-tag').textContent]; })()"
    await p.press(nilsson)
    await p.says('a press on a mark opens its card under the paragraph', here, ['¶ 18', 'Nilsson 2015', 'choose'])
    p.check('... with the keyboard in it, and the mark shown as the open one', await p.ev(f"[document.activeElement.matches('.zf-here .zf-item'), {nilsson}.className, document.querySelectorAll('.zf-here').length]"), [True, 'zf-m sug open', 1])
    await p.key('Escape')
    await p.says('Escape closes it, the keyboard back on the mark', f"[document.querySelectorAll('.zf-here').length, document.activeElement === {nilsson}, {nilsson}.className]", [0, True, 'zf-m sug'])
    await p.key('Enter')
    await p.says('Enter on a mark opens it', here, ['¶ 18', 'Nilsson 2015', 'choose'])
    await p.ev("(() => { const h = document.getElementById('zfDocText'); window.__top = h.scrollTop; })()")
    await p.key('2')
    await p.says('the keys of a card work there, and the mark goes with the decision', f"[{here}, {nilsson}.className, ({LINKS})['Nilsson 2015']]", [['¶ 18', 'Nilsson 2015', 'chosen'], 'zf-m ok open', 'NILSS15B'])
    p.check('... the text has not moved, and the numbers follow', await p.ev(f"[document.getElementById('zfDocText').scrollTop === window.__top, {chips}, ({COUNTS}).review]"), [True, ['Resolved 21', 'To decide 1', 'Not found 2'], '2'])
    await p.press(nilsson)
    await p.says('a press on the open mark closes its card', here, None)

    await p.press(mark(at['Lane 2014']))
    await p.says('the card of a resolved one: its item, what the link rests on, and the ways to take it away', "[...document.querySelectorAll('.zf-here :is(.zf-key, .zf-conf, .zf-btn)')].map((e) => e.textContent)",
                 ['Not a citation', '✕', 'LANE0014', 'title in the reference list', 'Unlink'])
    await p.key('Escape')

    # --- from mark to mark -----------------------------------------------------------------
    # In a low window, and come to from below: the nearest edge would leave the mark out of sight.
    await p.size(1400, 560)
    await p.press('#zfMarks [data-mark="none"]')
    await p.says('a chip goes to the next mark of its kind', f"[{here}, {zzyzx}.className]", [['¶ 12', 'Zzyzx 1999', 'not found'], 'zf-m none open'])
    await p.press('#zfMarks [data-mark="none"]')
    await p.says('... then to the one after it', here, ['¶ 13', 'Zzyzx 1999', 'not found'])
    await p.ev("document.getElementById('zfDocText').scrollTop = 1e6")
    await p.press('#zfMarks [data-mark="none"]')
    await p.says('... and round to the first', here, ['¶ 12', 'Zzyzx 1999', 'not found'])
    middle = lambda it: f"(() => {{ const r = {it}.getBoundingClientRect(), b = document.getElementById('zfDocText').getBoundingClientRect(); return r.top > b.top + b.height / 5 && r.bottom < b.bottom - b.height / 5; }})()"
    p.check('the mark come to is in the middle of what is seen', await p.ev(middle(zzyzx)))

    # --- what is a citation, said here -----------------------------------------------------
    await p.press(act('notCitation', '.zf-here '))
    await p.says('Not a citation: the text is read again, and the card is where it was', f"[document.querySelector('.zf-here').previousElementSibling.dataset.label, document.querySelector('.zf-here .zf-kind').textContent, {chips}]",
                 ['¶ 12', 'you said that it is not a citation', ['Resolved 21', 'To decide 1', 'Not citations 2']])
    await p.press(act('isCitation', '.zf-here '))
    await p.says('... and puts it back', f"[{here}, {chips}]", [['¶ 12', 'Zzyzx 1999', 'not found'], ['Resolved 21', 'To decide 1', 'Not found 2']])
    await p.press(act('closeHere', '.zf-here '))
    await p.says('the cross closes it', here, None)

    # --- there from a card -------------------------------------------------------------------
    await p.ev("document.getElementById('zfDocText').scrollTop = 1e6")
    await tab(p, 'review')
    await p.press(card('Stone et al. 2017', act('goTo')))
    await p.says('the place on a card leads to it in the text', f"[document.getElementById('zfPane-doc').hidden, {here}]", [False, ['¶ 17', 'Stone et al. 2017', 'year differs']])
    p.check('... in the middle of what is seen', await p.ev(middle(stone)))
    await p.size(1400, 900)

    # --- the same document read again: the place in the text is kept --------------------------
    await p.ev("document.getElementById('zfDocText').scrollTop = 120")
    await p.ev('void (window.__run = ZFPage.getState().run)')
    await p.ev("(async () => { const f = new File([ZFPage.getState().doc.bytes], ZFPage.getState().doc.name); await ZFPage.addFiles([f]); await ZFPage.analyse(true); })()")
    await p.need(f"{DONE} && ZFPage.getState().run !== window.__run", 'the next analysis')
    await p.says('read again, the text is where it was, and the tab the same', "[document.getElementById('zfDocText').scrollTop, ZFPage.getState().tab]", [120, 'doc'])
    await tab(p, 'review')
    await p.ev('void (window.__run = ZFPage.getState().run)')
    await p.ev("(async () => { const f = new File([ZFPage.getState().doc.bytes], ZFPage.getState().doc.name); await ZFPage.addFiles([f]); await ZFPage.analyse(true); })()")
    await p.need(f"{DONE} && ZFPage.getState().run !== window.__run", 'the next analysis')
    await tab(p, 'doc')
    await p.says('... with another tab in view meanwhile too', "document.getElementById('zfDocText').scrollTop", 120)
    await p.give(('other.docx', make_docx(['One line (Smith, 2020).'] + [f'Paragraph {k}.' for k in range(80)])))
    await p.ev('ZFPage.analyse(true)')
    await p.says('another document starts at its first line', f"[document.getElementById('zfDocText').scrollTop, {chips}]", [0, ['Resolved 1']])


# ---------------------------------------------------------------------------
# The tables
# ---------------------------------------------------------------------------

async def part_tables(p):
    await open_fixture(p)
    await analyse(p)
    await tab(p, 'linked')
    rows = "[...document.querySelectorAll('#zfLinked tbody tr')].map((r) => r.querySelector('b').textContent + ': ' + r.querySelector('.zf-status-tag').textContent)"
    p.check('each link with what it rests on', await p.ev(rows), [
        'Smith 2020: title in the reference list', 'Garcia & Lopez 2021: title in the reference list', 'Brown 2019: report number', 'Jones 2020: title in the reference list',
        'Öhman et al. 2014: report number', 'Lane 2014: title in the reference list', 'Bildtgård 2010: title in the reference list', 'SKB R-13-25: report number', 'SKB R-19-01: report number'])
    p.check('... to choose from by that', await p.ev("[...document.getElementById('zfLinkedKind').options].map((o) => o.textContent)"),
            ['All links (9)', 'The title in the reference list (5)', 'A report number, designation or key (4)'])
    await p.ev("(() => { const s = document.getElementById('zfLinkedKind'); s.value = 'number'; s.dispatchEvent(new Event('change', { bubbles: true })); })()")
    p.check('... one kind alone', await p.ev(rows), ['Brown 2019: report number', 'Öhman et al. 2014: report number', 'SKB R-13-25: report number', 'SKB R-19-01: report number'])
    await p.ev("(() => { const s = document.getElementById('zfLinkedKind'); s.value = ''; s.dispatchEvent(new Event('change', { bubbles: true })); })()")
    await p.press('#zfLinkedText')
    await p.type('BILDTGARD')
    await p.says('a filter is typed as it comes, without its accents and in capitals too', rows, ['Bildtgård 2010: title in the reference list'])
    await p.ev("(() => { const f = document.getElementById('zfLinkedText'); f.value = ''; f.dispatchEvent(new Event('input', { bubbles: true })); })()")
    await p.type('ohman')
    await p.says('the filter looks in the reference, the item and the entry, accents or none', rows, ['Öhman et al. 2014: report number', 'SKB R-13-25: report number'])
    await p.type(' zzz')
    await p.says('... and says when nothing has the words', "document.getElementById('zfLinked').textContent", 'No link has those words.')
    await p.ev("(() => { const f = document.getElementById('zfLinkedText'); f.value = ''; f.dispatchEvent(new Event('input', { bubbles: true })); })()")
    links = "[...document.querySelectorAll('#zfLinked .zf-inzotero')].slice(3, 5).map((a) => a.getAttribute('href'))"
    p.check('a link shows the item in Zotero, in one\'s own library and in a group\'s', await p.ev(links), ['zotero://select/library/items/JONES20A', 'zotero://select/groups/777/items/OHMAN014'])

    await p.press("([...document.querySelectorAll('#zfLinked tbody tr')].find((r) => r.textContent.includes('Jones 2020')).querySelector('td:last-child button'))")
    await p.says('Unlink takes a link away, the keyboard on the row after it', f"[({STANDS})['Jones 2020'], document.activeElement.closest('tr').querySelector('b').textContent, ({COUNTS}).linked, ({COUNTS}).review]", ['unlinked', 'Öhman et al. 2014', '8', '4'])
    await tab(p, 'review')
    p.check('... and its card is there to decide, the item it had to restore, the other offered', await p.ev(
        f"[{card('Jones 2020')}.className, {named('#zfReview .zf-item.none', 'Restore')} !== undefined, [...{card('Jones 2020')}.querySelectorAll('.zf-cands .zf-key')].map((e) => e.textContent)]"),
        ['zf-item none', True, ['JONES20B']])
    await p.press(named('#zfReview .zf-item.none', 'Restore'))
    await p.says('... Restore links it again', f"({STANDS})['Jones 2020']", 'matched')

    # --- every place -----------------------------------------------------------------------
    # (the table was in view before, with every reference in it)
    await tab(p, 'all')
    p.check('all citations, one row for each reference', await p.ev("document.querySelectorAll('#zfAll tbody tr').length"), 24)
    await tab(p, 'linked')
    await p.press("([...document.querySelectorAll('#zfLinked tbody tr')].find((r) => r.textContent.includes('Smith 2020')).querySelector('[data-on-click=\"zf:allOf\"]'))")
    places = "[...document.querySelectorAll('#zfAll tbody tr')].map((r) => [...r.cells].slice(0, 3).map((c) => c.textContent).join(' | '))"
    smith = [f'{w} | Smith 2020 | matched' for w in ('¶ 2', '¶ 3', '¶ 6', '¶ 9', '¶ 10', '¶ 13', 'footnote')]
    await p.says('all the places of a reference', f"[document.getElementById('zfAllText').value, document.getElementById('zfPane-all').hidden, {places}]", ['Smith 2020', False, smith])
    await p.ev("(() => { const f = document.getElementById('zfAllText'); f.value = ''; f.dispatchEvent(new Event('input', { bubbles: true })); const s = document.getElementById('zfAllKind'); s.value = 'decide'; s.dispatchEvent(new Event('change', { bubbles: true })); })()")
    p.check('... or of a state', await p.ev(places), ['¶ 17 | Stone et al. 2017 | year differs', '¶ 18 | Nilsson 2015 | choose'])
    p.check('the states there are', await p.ev("[...document.getElementById('zfAllKind').options].map((o) => o.textContent)"), ['All states (24)', 'Resolved (20)', 'To decide (2)', 'Not found (2)'])

    # --- the reference list ------------------------------------------------------------------
    await tab(p, 'refs')
    p.check('the list: where it is, and what is wanting in it', await p.ev("[[...document.querySelectorAll('#zfRefs h3')].map((h) => h.textContent), [...document.querySelectorAll('#zfRefsBar .zf-chip')].map((b) => b.textContent)]"),
            [['The reference list', 'Cited, and not in the list 3', 'Entries nothing cites 1', 'Cited, in the list, and not in the library 0', 'Zotero citations already in the document 1'],
             ['Not in the list3', 'Nothing cites1', 'Not in the library0', 'Already Zotero1']])
    p.check('... where it begins and ends', await p.ev("document.querySelector('#zfRefs p').textContent"),
            'It begins at ¶ 22: “References”, with 8 entries. It runs to the end of the document. Paragraphs inside it are not searched for citations.')
    p.check('... the works it has no entry for', await p.ev("[...document.querySelectorAll('#zfRefs-0 + ul li > b')].map((e) => e.textContent)"), ['Zzyzx 1999', 'Stone et al. 2017', 'Nilsson 2015'])
    await p.press('#zfRefsBar [data-to="zfRefs-3"]')
    await p.says('a chip leads to its section', "document.activeElement.textContent", 'Zotero citations already in the document 1')
    p.check('the tab has the number of what is wanting', (await p.ev(COUNTS))['refs'], '4')

    # --- after a save ----------------------------------------------------------------------------
    await save(p)
    await tab(p, 'linked')
    p.check('what the save did is over the links', await p.ev("[document.querySelector('.zf-report h4').textContent, document.querySelectorAll('.zf-report li').length]"), ['Saved fixture_zotero.docx', 5])

    # --- a link of one's own choice ----------------------------------------------------------------
    await tab(p, 'review')
    await p.press(card('Nilsson 2015', act('choose')))
    await tab(p, 'linked')
    p.check('a link of one\'s own choice is said to be', await p.ev(f"[{rows}.filter((r) => r.startsWith('Nilsson')), [...document.getElementById('zfLinkedKind').options].at(-1).textContent]"), [['Nilsson 2015: your choice'], 'Your choice (1)'])

    # --- the document saved, opened again --------------------------------------------------------------
    name, written = await save(p)
    await p.give((name, written))
    await analyse(p)
    p.check('in the saved document, what the citations of Zotero cite is no longer looked for, and is not said to be cited nowhere', await p.ev(
        f"[Object.keys({STANDS}), ZFPage.getState().run.uncited.map((e) => e.text)]"), [['Smith 2020', 'Zzyzx 1999', 'Stone et al. 2017'], ['Uncited U, 2001. Never cited anywhere. Nowhere Press.']])

    await p.give(('coded.docx', make_docx(['Erosion was measured (Smith 2020).'])))
    await analyse(p)
    await p.give(await save(p))
    await analyse(p)
    p.check('a document whose citations are Zotero\'s already: there is none to convert, and how to match them again', await p.ev("document.getElementById('zfReview').textContent"),
            'No plain-text citation was found in the document. 1 Zotero citation already in it is left as it is: to match it again, tick “Match Zotero citations again as well” under Citations that are already fields, and press Analyse again.')
    await p.ev("document.getElementById('sec-fields').open = true")
    await tick(p, True, 'zfRecodeZotero')
    await tab(p, 'help')
    await analyse_again(p)
    p.check('... which does, and begun from the Help the analysis shows what it found', await p.ev(f"[{LINKS}, ZFPage.getState().tab]"), [{'Smith 2020': 'SMITH020'}, 'review'])

    # --- an analysis that fails -----------------------------------------------------------------------------
    await p.ev("void (ZFMatch.createMatcher = () => { throw new Error('a fault of the test\\'s own'); })")
    await p.press('#zfAnalyse')
    await p.says('an analysis that fails is said to, and there is then nothing to save', f"[{STATUS}, document.getElementById('zfSave').disabled, document.getElementById('zfReviewEmpty').hidden]",
                 ['The analysis failed: a fault of the test\'s own', True, False])
    p.check('... with what went wrong on the console', any('a fault of the test' in line for line in p.took()))


# ---------------------------------------------------------------------------
# Decisions kept
# ---------------------------------------------------------------------------
KEPT = "(document.getElementById('zfKeptInfo').hidden ? 'nothing' : document.getElementById('zfKeptInfo').firstChild.textContent.trim())"
OFFER = "document.getElementById('zfOffer').hidden ? '' : document.querySelector('#zfOffer span').textContent.replace(/\\d+ \\w+(?=[).])/, 'DAY').replace(/last on \\d+ \\w+/, 'last on DAY')"


async def part_keep(p):
    await open_fixture(p)
    await analyse(p)
    await p.press(f"({card('Nilsson 2015')}.querySelectorAll('[data-on-click=\"zf:choose\"]')[1])")
    await p.press(card('Zzyzx 1999', act('leave')))
    await p.says('what is kept is said under For the next visit', KEPT, 'Kept: 2 decisions about 1 document.')
    two = f"[({LINKS})['Nilsson 2015'], ({STANDS})['Zzyzx 1999']]"

    # --- through an analysis --------------------------------------------------------------------
    await p.press('#zfChips [data-group="left"]')
    await p.ev("(() => { const l = document.getElementById('zfLevel'); l.value = '2'; l.dispatchEvent(new Event('change', { bubbles: true })); })()")
    p.check('a setting the analysis uses asks for another one, and says that the decisions stay', await p.ev(f"[{STATUS}, ['zfAnalyse', 'zfSave'].map((id) => document.getElementById(id).classList.contains('secondary'))]"),
            ['Press Analyse again to use the changed setting. Your decisions are kept.', [False, True]])
    await analyse_again(p)
    p.check('they do', await p.ev(two), ['NILSS15B', 'left'])
    p.check('... and nothing is offered: they never went', await p.ev(OFFER), '')
    p.check('... the group in view is the one it was, and to save is what is next', await p.ev(f"[{CARDS}, ['zfAnalyse', 'zfSave'].map((id) => document.getElementById(id).classList.contains('secondary'))]"), [['Zzyzx 1999'], [True, False]])
    await tab(p, 'help')
    await analyse_again(p)
    await p.says('from the Help an analysis leads to To review', "ZFPage.getState().tab", 'review')

    # --- through a visit -------------------------------------------------------------------------
    await p.reload()
    await p.says('the next visit says what is kept', KEPT, 'Kept: 2 decisions about 1 document.')
    await open_fixture(p)
    await analyse(p)
    p.check('the document analysed again has its decisions, and says so', await p.ev(f"[{two}, {OFFER}]"), [['NILSS15B', 'left'], '2 decisions you made about this document (last on DAY) are in use again.'])
    await p.press(act('startAfresh'))
    await p.says('Start without them', f"[{two}, {OFFER}, {CARDS}]", [[None, 'none'], '', ['Nilsson 2015', 'Stone et al. 2017', 'Zzyzx 1999']])
    await p.press(act('undo'))
    await p.says('... and Undo brings them back, all in one', two, ['NILSS15B', 'left'])

    # --- through the analysis of another document that failed -----------------------------------------
    await p.give(('broken.docx', make_docx(['Another text (Smith 2020).'])))
    await p.ev("void (window.__prepare = ZFMatch.prepareSearch, ZFMatch.prepareSearch = () => { throw new Error('a fault of the test\\'s own'); })")
    await p.press('#zfAnalyse')
    await p.need(f"{STATUS}.startsWith('The analysis failed')", 'the failure')
    p.took()
    await p.ev('void (ZFMatch.prepareSearch = window.__prepare)')
    await open_fixture(p)
    await analyse(p)
    p.check('when the analysis of another document has failed, those of the first are there as they were', await p.ev(two), ['NILSS15B', 'left'])

    # --- for another document -------------------------------------------------------------------------
    texts = ['Swelling was measured again (Nilsson 2015; Zzyzx 1999), and flow (Brown 2019).']
    await p.give(('second.docx', make_docx(texts)))
    await analyse(p)
    p.check('another document that cites the same is offered them, and not given them', await p.ev(f"[{OFFER}, {two}]"), ['You decided about 2 of these references in fixture.docx (DAY).', [None, 'none']])
    await p.press(act('takeOffer'))
    await p.says('taken, they are in use', f"[{two}, {OFFER}, document.getElementById('zfUndoWhat').textContent]", [['NILSS15B', 'left'], '', '2 decisions: taken over'])
    await p.press(act('undo'))
    await p.says('... and taken back in one step', two, [None, 'none'])
    await p.give(('third.docx', make_docx(texts)))
    await analyse(p)
    await p.press(act('refuseOffer'))
    await p.says('or refused', f"[{OFFER}, {two}]", ['', [None, 'none']])
    # What was said of the text is kept as the rest is.
    await p.press(card('Zzyzx 1999', act('notCitation')))
    aside = "[...ZFPage.getState().run.aside.values()].map((a) => [a.label, a.why])"
    await p.need(f"({aside}).length === 1 && {KEPT} === 'Kept: 3 decisions about 2 documents.'", 'the decision, kept')
    await p.reload()
    await open_fixture(p, 'third.docx', make_docx(texts))
    await analyse(p)
    p.check('what one said is no citation is none at the next visit', await p.ev(f"[{aside}, ({STANDS})['Zzyzx 1999'], {OFFER}]"),
            [[['Zzyzx 1999', 'user']], None, '1 decision you made about this document (last on DAY) is in use again.'])
    await p.press(act('startAfresh'))
    await p.says('... and is one again without that decision', f"[{aside}, ({STANDS})['Zzyzx 1999']]", [[], 'none'])
    p.check('a document without a reference list: nothing is said of one', await p.ev(f"[...{card('Zzyzx 1999')}.querySelectorAll('.zf-hint')].map((e) => e.textContent)"), [])

    # --- an item that is not there now, and one that has come ---------------------------------------------
    await p.press(f"({card('Nilsson 2015')}.querySelectorAll('[data-on-click=\"zf:choose\"]')[0])")
    await p.ev("(() => { const s = document.getElementById('zfScope'); s.value = 'lib:2'; s.dispatchEvent(new Event('change', { bubbles: true })); })()")
    await analyse_again(p)
    p.check('an item taken that is not among those looked in now is named', await p.ev(f"[{card('Nilsson 2015')}.textContent.includes('You took Nilsson (2015) Bentonite swelling pressure, which is not among the items looked in now.'), ({STANDS})['Nilsson 2015']]"), [True, 'none'])
    await p.press(named('#zfReview', 'Forget that'))
    await p.says('... and can be forgotten', f"{card('Nilsson 2015')}.textContent.includes('You took')", False)
    await p.give(('fourth.docx', make_docx(['Conventions matter (Stone et al. 2017), said here.'])), ('fixture.sqlite', fixture('fixture.sqlite')))
    await p.need(READY, 'the library without its -wal')
    await analyse(p)
    await p.press(card('Stone et al. 2017', act('leave')))
    await p.says('a reference the library has nothing for is left as text', f"({STANDS})['Stone et al. 2017']", 'left')
    await p.give(*((n, fixture(n)) for n in ('fixture-wal.sqlite', 'fixture-wal.sqlite-wal')))
    await analyse(p)
    p.check('... until the library has something: it is asked again, and says why', await p.ev(f"[({STANDS})['Stone et al. 2017'], [...{card('Stone et al. 2017')}.querySelectorAll('.zf-hint')].at(-1).textContent]"),
            ['year', 'There are other items than when you decided about it last.'])

    # --- not kept ---------------------------------------------------------------------------------------------
    await p.press(act('forgetAll'))
    await p.says('Forget all', KEPT, 'nothing')
    p.check('... of the browser\'s storage too', await p.ev('ZFKeep.documents()'), [])
    await p.press(card('Stone et al. 2017', act('leave')))
    await p.need(f"{KEPT}.includes('1 decision')", 'the decision kept')
    await tick(p, False, 'zfKeep')
    await p.says('the setting off, what was kept is gone', KEPT, 'nothing')
    await p.press(act('undo'))
    await p.press(card('Stone et al. 2017', act('choose')))
    await p.says('a decision is then for this visit alone', f"[({STANDS})['Stone et al. 2017'], {KEPT}]", ['chosen', 'nothing'])
    p.check('... and nowhere else', await p.ev('ZFKeep.documents()'), [])
    await p.give(('second.docx', make_docx(texts)))
    await analyse(p)
    await p.give(('fourth.docx', make_docx(['Conventions matter (Stone et al. 2017), said here.'])))
    await analyse(p)
    p.check('... where it is there when one comes back to the document', await p.ev(f"({STANDS})['Stone et al. 2017']"), 'chosen')
    await tick(p, True, 'zfKeep')
    await p.says('the setting on again, what there is now is kept', KEPT, 'Kept: 1 decision about 1 document.')
    p.check('... of thirty documents, the latest', await p.ev("(async () => { for (let k = 0; k < 31; k++) { const at = Date.now(); while (Date.now() === at); await ZFKeep.keep(`d${k}`, [{ key: 'k', how: 'left' }]); }"
                                                                " return (await ZFKeep.documents()).map((d) => d.name).filter((n, k, all) => k < 2 || k > all.length - 2).concat((await ZFKeep.documents()).length); })()"), ['d30', 'd29', 'd1', 30])
    await tick(p, False, 'zfKeep')
    await p.says('... and off again, none', KEPT, 'nothing')
    await p.reload()
    p.check('the setting itself is kept', await p.ev("document.getElementById('zfKeep').checked"), False)


# ---------------------------------------------------------------------------
# The files
# ---------------------------------------------------------------------------

async def part_files(p):
    """The two file fields, which the other parts go around; the dialogs that
    give the page a way back to a file; what is dropped, from the disk; and a
    file read again after it changed."""
    # --- the fields ------------------------------------------------------------------------
    await p.choose('#zfDbFile', [os.path.join(FIX, n) for n in ('fixture-wal.sqlite', 'fixture-wal.sqlite-wal')])
    await p.says('the database field opens the database and its -wal', STATUS, 'Now open the Word document.')
    p.check('... all of it, and the field is emptied after', await p.ev("[document.getElementById('zfDbInfo').textContent.includes('11 pages of recent changes replayed from the WAL file'), document.getElementById('zfScope').options[0].textContent, document.getElementById('zfDbFile').value]"),
            [True, 'All libraries (13)', ''])
    await p.choose('#zfDocFile', [os.path.join(FIX, 'fixture.docx')])
    await p.says('the document field reads the document', STATUS, 'Press Analyse.')
    p.check('... and is emptied too', await p.ev("[ZFPage.getState().doc.name, document.getElementById('zfDocFile').value]"), ['fixture.docx', ''])
    p.check('a file chosen so has no way back to it: Read it again is not offered', await p.ev("document.querySelectorAll('[data-on-click=\"zf:readAgain\"]').length"), 0)

    # --- what is not one of the two ------------------------------------------------------------
    p.check('an older Word file is refused with what to do', await p.give(('old.doc', b'x')), 'old.doc: only Word .docx documents can be read. Save it as .docx in Word first.')
    p.check('... and another kind of file named', await p.give(('list.txt', b'x')), 'list.txt is neither a .docx document nor an SQLite database.')
    p.check('a .docx that is none is refused, and what was open stays', [(await p.give(('bad.docx', b'nothing'))).split(':')[0], await p.ev("ZFPage.getState().doc.name")], ['bad.docx', 'fixture.docx'])
    await p.reload()
    p.check('a -wal file first waits for its database', await p.give(('fixture-wal.sqlite-wal', fixture('fixture-wal.sqlite-wal'))), 'fixture-wal.sqlite-wal will be read with the database; now open zotero.sqlite.')
    await p.give(('fixture-wal.sqlite', fixture('fixture-wal.sqlite')))
    p.check('... and is read with it', await p.ev("document.getElementById('zfDbInfo').textContent.includes('11 pages of recent changes replayed')"))

    # --- by the browser's dialogs -------------------------------------------------------------------
    await p.reload()
    await p.put('Zotero/zotero.sqlite', fixture('fixture-wal.sqlite'))
    await p.put('Zotero/zotero.sqlite-wal', fixture('fixture-wal.sqlite-wal'))
    await p.put('Empty/readme.txt', b'x')
    await p.put('report.docx', fixture('fixture.docx'))
    await p.ev("window.__fields = []; for (const id of ['zfDocFile', 'zfDbFile']) document.getElementById(id).addEventListener('click', (ev) => { ev.preventDefault(); window.__fields.push(id); })")
    await p.press('#zfDocOpen')
    await p.need('__picks.asked.length === 1', 'the first dialog')
    await p.press('#zfDbFolder')
    await p.says('a dialog closed without a choice changes nothing, and opens no other', f"[__picks.asked, __fields, {STATUS}]", [[['file', 'zoterify-document'], ['folder', 'zoterify-library']], [], 'Open a Word document and your Zotero database.'])
    await p.ev("window.__own = [showOpenFilePicker, showDirectoryPicker]; window.showOpenFilePicker = async () => { throw new DOMException('Not here.', 'SecurityError'); }; delete window.showDirectoryPicker")
    await p.press('#zfDocOpen')
    await p.says('where the browser refuses its dialog, the plain one of the field is there', '__fields', ['zfDocFile'])
    await p.ev("delete window.showOpenFilePicker")
    await p.press('#zfDocOpen')
    await p.press('#zfDbFolder')
    await p.says('... and where it has none', '__fields', ['zfDocFile', 'zfDocFile', 'zfDbFile'])
    await p.ev("[window.showOpenFilePicker, window.showDirectoryPicker] = __own")
    await p.ev("__picks.file = 'report.docx'; __picks.folder = 'Empty'")
    await p.press('#zfDocOpen')
    await p.says('the document by its dialog', f"[{STATUS}, ZFPage.getState().doc.name]", ['Now open your zotero.sqlite.', 'report.docx'])
    await p.press('#zfDbFolder')
    await p.says('a folder that is not Zotero\'s: what is wanting, and where to look', STATUS,
                 'The folder could not be read: there is no zotero.sqlite in the folder “Empty”. Zotero → Settings → Advanced → Files and Folders shows the folder it is in.')
    await p.ev("__picks.folder = 'Zotero'")
    await p.press('#zfDbFolder')
    await p.says('the Zotero folder, its two files read', f"[{STATUS}, document.getElementById('zfDbInfo').textContent.includes('11 pages of recent changes')]", ['Press Analyse.', True])
    await p.says('the ways back to both are kept', KEPT, 'Kept: the way to “Zotero”; the way to “report.docx”.')
    kept = "Promise.all(['library', 'document'].map((role) => ZFKeep.file(role))).then((all) => all.map((f) => f && f.name))"
    await tick(p, False, 'zfKeep')
    await p.says('... not with the setting off', kept, [None, None])
    await p.ev('void (window.__doc = ZFPage.getState().doc)')
    await p.press('#zfDocOpen')
    await p.need('__picks.asked.length === 6 && ZFPage.getState().doc !== window.__doc && ' + READY, 'the document, opened again')
    p.check('... nor of a file opened then', await p.ev(kept), [None, None])
    await tick(p, True, 'zfKeep')
    await p.says('... and on again, of what is open', KEPT, 'Kept: the way to “Zotero”; the way to “report.docx”.')
    await analyse(p)
    await p.press(f"({card('Nilsson 2015')}.querySelectorAll('[data-on-click=\"zf:choose\"]')[1])")
    await tab(p, 'doc')

    # --- changed on the disk, and read again -----------------------------------------------------------
    warned = "[...document.querySelectorAll('.zf-file-warn')].map((e) => e.textContent)"
    await p.ev("window.dispatchEvent(new Event('focus'))")
    p.check('unchanged, coming back to the page says nothing', await p.settle(warned, ['x'], 0.5), [])
    await p.put('report.docx', make_docx(['Swelling was measured (Nilsson 2015), and said again (Brown 2019).', 'It holds (Nilsson 2015).']))
    await p.ev("window.dispatchEvent(new Event('focus'))")
    await p.says('a document changed since is noticed when one comes back to the page', warned, ['It has changed on the disk since it was read.'])
    await p.ev('void (window.__run = ZFPage.getState().run)')
    await p.press('#zfDocInfo ' + act('readAgain'))
    await p.need(f'{DONE} && ZFPage.getState().run !== window.__run', 'the document read again')
    p.check('read again it is analysed again, with the decisions, and the tab in view stays', await p.ev(f"[{STANDS}, ({LINKS})['Nilsson 2015'], ZFPage.getState().tab, {warned}]"),
            [{'Nilsson 2015': 'chosen', 'Brown 2019': 'matched'}, 'NILSS15B', 'doc', []])
    await p.put('Zotero/zotero.sqlite', fixture('fixture.sqlite'))
    await p.ev("(async () => { await __disk.take('Zotero/zotero.sqlite-wal'); window.dispatchEvent(new Event('focus')); })()")
    await p.says('so is a library', warned, ['It has changed since it was read.'])
    await p.ev('void (window.__run = ZFPage.getState().run)')
    await p.press('#zfDbInfo ' + act('readAgain'))
    await p.need(f'{DONE} && ZFPage.getState().run !== window.__run', 'the library read again')
    p.check('... which is read again with its two files as they are now', await p.ev("[ZFPage.getState().db.items.length, ZFPage.getState().db.walName]"), [12, ''])
    await p.ev("(() => { const [H, F] = [FileSystemHandle.prototype, FileSystemFileHandle.prototype]; const own = [H.queryPermission, F.getFile]; window.__read = 0; window.__back = () => { [H.queryPermission, F.getFile] = own; };"
               " H.queryPermission = async () => 'prompt'; F.getFile = function () { window.__read++; return own[1].call(this); }; window.dispatchEvent(new Event('focus')); })()")
    p.check('where the browser would have to ask for its leave again, coming back to the page looks at nothing', await p.settle('window.__read', 1, 0.5), 0)
    await p.ev('window.__back()')

    # --- one thing at a time -----------------------------------------------------------------------------------
    other = base64.b64encode(make_docx(['Another text (Smith 2020).'])).decode()
    bring = lambda name: f"ZFPage.addFiles([new File([Uint8Array.from(atob('{other}'), (c) => c.charCodeAt(0))], '{name}')])"
    await p.ev(f"Promise.all([ZFPage.save(), {bring('other.docx')}]).then(() => 'done')")
    name, data = await p.saved()
    p.check('a document opened while another is saved waits: what is saved is the one it was asked for, under its name', [name, visible_text(paragraphs(part(opened(data)))[1]), await p.ev("[ZFPage.getState().doc.name, ZFPage.getState().run]")],
            ['report_zotero.docx', 'It holds (Nilsson 2015).', ['other.docx', None]])
    await p.ev(f"Promise.all([ZFPage.analyse(), {bring('third.docx')}]).then(() => 'done')")
    p.check('... and while one is analysed: nothing of that is shown for the new one', await p.ev(f"[ZFPage.getState().doc.name, ZFPage.getState().run, {STATUS}]"), ['third.docx', None, 'Press Analyse.'])
    grey = "['zfAnalyse', 'zfSave', 'zfExport'].map((id) => document.getElementById(id).disabled)"
    p.check('... the buttons grey as long as something is done', await p.ev(f"(async () => {{ const done = ZFPage.analyse(); await new Promise((r) => setTimeout(r, 0)); const now = {grey}; await done; await 0; return [now, {grey}]; }})()"), [[True] * 3, [False] * 3])

    # --- the next visit -----------------------------------------------------------------------------------
    await p.reload()
    again = "[...document.querySelectorAll('#zfReviewEmpty [data-on-click=\"zf:readAgain\"]')].map((b) => b.textContent)"
    await p.says('the next visit has both to open again', again, ['Open report.docx again', 'Open Zotero again'])
    await p.press(named('#zfReviewEmpty', 'Open report.docx again'))
    await p.says('... the document by one press', STATUS, 'Now open your zotero.sqlite.')
    await p.press(named('#zfReviewEmpty', 'Open Zotero again'))
    await p.says('... the library by another', STATUS, 'Press Analyse.')
    await p.reload()
    await p.need(f"({again}).length === 2", 'the ways back')
    await p.ev("FileSystemHandle.prototype.queryPermission = async () => 'prompt'; FileSystemHandle.prototype.requestPermission = async () => 'denied'")
    await p.press(named('#zfReviewEmpty', 'Open report.docx again'))
    await p.says('a browser that is not let read says so', STATUS, 'It could not be read again: the browser was not let read “report.docx”.')
    await p.ev("FileSystemHandle.prototype.requestPermission = async () => 'granted'; __disk.take('report.docx')")
    await p.press(named('#zfReviewEmpty', 'Open report.docx again'))
    await p.says('a file that is gone is said to be, and no longer offered', f"[{STATUS}, {again}]", ['“report.docx” is not where it was. Open it from where it is.', ['Open Zotero again']])

    await p.press(act('forgetAll'))
    await p.says('what is forgotten is no longer offered either', again, [])

    # --- dropped, from the disk ---------------------------------------------------------------------------------
    await p.reload()
    folder = tempfile.mkdtemp()
    try:
        zotero = os.path.join(folder, 'Zotero')
        os.mkdir(zotero)
        for ending in ('', '-wal'):
            shutil.copy(os.path.join(FIX, f'fixture-wal.sqlite{ending}'), os.path.join(zotero, f'zotero.sqlite{ending}'))
        report = os.path.join(folder, 'dropped.docx')
        shutil.copy(os.path.join(FIX, 'fixture.docx'), report)
        await p.drop('#zfReviewEmpty', [zotero, report])
        await p.says('a folder and a document dropped together on the page', f"[{STATUS}, ZFPage.getState().doc && ZFPage.getState().doc.name, ZFPage.getState().db && ZFPage.getState().db.name]", ['Press Analyse.', 'dropped.docx', 'zotero.sqlite'])
        p.check('... are read whole, and can be read again', await p.ev("[document.getElementById('zfDbInfo').textContent.includes('11 pages of recent changes'), document.querySelectorAll('.zf-file [data-on-click=\"zf:readAgain\"]').length, document.getElementById('zf').classList.contains('dragging')]"), [True, 2, False])
        with open(report, 'wb') as f:
            f.write(make_docx(['Written anew (Smith 2020).']))
        await p.ev("window.dispatchEvent(new Event('focus'))")
        await p.says('... with a change on the disk noticed', warned, ['It has changed on the disk since it was read.'])

        # --- not to be read: changed since it was chosen, as Zotero's files are while it runs -----------------
        await p.ev("(() => { const i = document.createElement('input'); i.type = 'file'; i.id = 'held'; document.body.append(i); })()")
        for path in (report, os.path.join(zotero, 'zotero.sqlite'), os.path.join(zotero, 'zotero.sqlite-wal')):
            name = os.path.basename(path)
            await p.choose('#held', [path])
            # the browser takes the file's measure when it first looks at it, not when it is chosen
            await p.ev("document.getElementById('held').files[0].slice(0, 9).arrayBuffer().then((b) => b.byteLength)")
            with open(path, 'ab') as f:
                f.write(b'more')
            os.utime(path, (time.time() + 5, time.time() + 5))
            p.check(f'{name}, written to since it was chosen: said not to be read, and what was open stays',
                    await p.ev(f"ZFPage.addFiles(document.getElementById('held').files).then(() => [{STATUS}, ZFPage.getState().doc.name, ZFPage.getState().db.name, ZFPage.getState().db.walName, ZFPage.getState().busy])"),
                    [f'{name} could not be read: it may have changed since it was chosen, or the browser may not be let read it. Open it again.', 'dropped.docx', 'zotero.sqlite', 'zotero.sqlite-wal', False])
    finally:
        shutil.rmtree(folder)
    p.check('what is not taken is still said when a library opened with it is', [await p.give(('old.doc', b'x'), ('fixture.sqlite', fixture('fixture.sqlite'))), await p.ev("ZFPage.getState().db.name")],
            ['old.doc: only Word .docx documents can be read. Save it as .docx in Word first.', 'fixture.sqlite'])
    p.check('... a document that is none as well', (await p.give(('bad.docx', b'nothing'), ('fixture-wal.sqlite', fixture('fixture-wal.sqlite')))).split(':')[0], 'bad.docx')
    await p.ev("(() => { const own = window.kvotFileTooLarge; window.kvotFileTooLarge = () => { window.kvotFileTooLarge = own; throw new Error('a fault of the test\\'s own'); }; })()")
    await p.ev("ZFPage.addFiles([new File(['x'], 'fault.docx')]).catch(() => 0)")
    p.check('one that fails in a way of its own does not hold up the next', await p.give(('fixture.docx', fixture('fixture.docx'))), 'Press Analyse.')


# ---------------------------------------------------------------------------
# Export
# ---------------------------------------------------------------------------

async def part_exports(p):
    await p.press(act('example'))
    await p.need(DONE, 'the example, analysed')
    menu = "document.getElementById('zfExportMenu')"
    await p.press('#zfExport')
    await p.says('the menu opens over its button, the keyboard on its first row', f"[!{menu}.hidden, document.activeElement.querySelector('b').textContent, document.getElementById('zfExport').getAttribute('aria-expanded')]", [True, 'All references', 'true'])
    p.check('... with what each row gives', await p.ev(f"[...{menu}.children].map((e) => e.matches('button') ? [e.querySelector('b').textContent, e.querySelector('span').textContent, e.disabled] : e.textContent)"), [
        ['All references', 'where each stands and the item it is linked to: a .csv', False],
        'Not in the library: 1 work of the reference list, and 1 reference not found has no entry to go by',
        ['For Zotero', 'the entry as an item to import: a .json', False], ['Copy the DOIs', '1, for Add Item by Identifier', False], ['Copy the entries', 'as text, a line each', False]])
    p.check('... all of it in the window', await p.ev(f"(() => {{ const r = {menu}.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight; }})()"))
    row = "document.activeElement.querySelector('b') ? document.activeElement.querySelector('b').textContent : document.activeElement.id"
    await p.key('ArrowDown')
    await p.says('the arrows go along it', row, 'For Zotero')
    await p.key('End', 'ArrowDown')
    await p.says('... and round', row, 'All references')
    await p.key('Escape')
    await p.says('Escape closes it, the keyboard back on the button', f"[{menu}.hidden, {row}]", [True, 'zfExport'])
    await p.key('Enter')
    await p.need(f'!{menu}.hidden', 'the menu')
    await p.press('#zfSummary')
    await p.says('a press elsewhere closes it', f'{menu}.hidden')

    async def take(what):
        await p.press('#zfExport')
        await p.need(f'!{menu}.hidden', 'the menu')
        await p.press(f"([...document.querySelectorAll('#zfExportMenu button')].find((b) => b.querySelector('b').textContent === {json.dumps(what)}))")

    await take('All references')
    name, csv = await p.saved()
    lines = csv.decode('utf-8-sig').split('\r\n')
    p.check('the table: a CSV with its header, and before it the mark by which Excel knows its letters', [name, csv[:3], lines[0]], ['example_zoterify.csv', b'\xef\xbb\xbf', '"where","citation","reference","state","zotero key","zotero item","reference list entry"'])
    p.check('... every reference and where it stands', [sum(line.startswith('"¶') and '"uncited entry"' not in line for line in lines) + sum(line.startswith('"footnote"') for line in lines),
                                                        [line for line in lines if '"Ferreira 2014"' in line], [line for line in lines if line.startswith('"footnote"')]],
            [15, ['"¶ 8","(National Ice Survey 2012; Ferreira 2014)","Ferreira 2014","not found","","",""'],
             ['"footnote","(Ekblad 2011, pp. 40–52)","Ekblad 2011","matched","EKBLAD11","Ekblad (2011) Three centuries of ice records","Ekblad S, 2011. Three centuries of ice records. Uddby: Northern Press."']])
    p.check('... and the entries nothing cites', [line for line in lines if 'uncited entry' in line],
            ['"¶ 22","","","uncited entry","","","Petrov K, 2008. The winter without ice. Ice History 1, 12–20."', '"¶ 23","","","uncited entry","","","Winter A, 2005. Skating on small lakes. Northern Press."'])
    await take('For Zotero')
    await p.says('the works not found, for Zotero: what to do with the file is said', f"{STATUS}.startsWith('Saved example_missing.json, with 1 work. In Zotero: File → Import → A file.')")
    name, data = await p.saved()
    items = json.loads(data)
    p.check('... each entry read as an item', [name, [{k: v for k, v in it.items() if k != 'id'} for it in items]], ['example_missing.json', [{
        'type': 'article-journal', 'title': 'Road salt and the freezing of small lakes', 'author': [{'family': 'Novak', 'given': 'J.'}, {'family': 'Sato', 'given': 'H.'}], 'issued': {'date-parts': [[2020]]},
        'container-title': 'Journal of Invented Limnology', 'volume': '17', 'page': '3-19', 'DOI': '10.5555/invented.2020.17.3'}]])
    await take('Copy the DOIs')
    await p.says('the DOIs, for Zotero\'s Add Item by Identifier', f"[__clip.text, {STATUS}]",
                 ['10.5555/invented.2020.17.3', '1 DOI copied. In Zotero, paste into Add Item by Identifier (the wand). Then read the library again here: the works are matched, and your decisions stay.'])
    await take('Copy the entries')
    await p.says('the entries as text', f"[__clip.text, {STATUS}]", ['Novak J, Sato H, 2020. Road salt and the freezing of small lakes. Journal of Invented Limnology 17, 3–19. https://doi.org/10.5555/invented.2020.17.3', '1 entry copied, a line each.'])
    await p.ev("__clip.refuse = true")
    await take('Copy the DOIs')
    await p.says('a browser that lets no page copy is said to', STATUS, 'The browser did not let the page copy.')
    await p.ev("__clip.refuse = false; __clip.text = null")
    await p.press(card('Novak & Sato 2020', act('copyDoi')))
    await p.says('a card has the DOI of its entry to copy', '__clip.text', '10.5555/invented.2020.17.3')
    # With nothing missing there is nothing to give Zotero.
    for label in ('Ferreira 2014', 'Novak & Sato 2020'):
        await p.press(card(label, act('leave')))
        await p.need(f"({STANDS})[{json.dumps(label)}] === 'left'", 'the decision')
    await p.press('#zfExport')
    await p.says('with nothing missing, what is for Zotero is grey', f"[...{menu}.querySelectorAll('button')].map((b) => b.disabled)", [False, True, True, True])
    await p.key('Escape')

    # --- a citation that two entries fit ---------------------------------------------------
    await open_fixture(p, 'two.docx', make_docx(['It was measured (Lund 2012).', 'References', 'Lund A, 2012. Diffusion of helium in clay. Clays 5, 1–9.', 'Lund A, 2012. Colloids in deep rock. Rocks 7, 2–8.', 'Smith J, 2020. Buffer erosion in dilute groundwater.']))
    await analyse(p)
    await take('For Zotero')
    await p.says('both works that a citation may be are for Zotero', f"{STATUS}.startsWith('Saved two_missing.json, with 2 works.')")


# ---------------------------------------------------------------------------
# Settings, tabs, Help
# ---------------------------------------------------------------------------

async def part_settings(p):
    """An "off" stored before the comment options were on by default is the
    old default and is ignored; one stored since is a choice and is kept."""
    read = "['zfComment', 'zfSummaryComment', 'zfAuthor', 'zfNames', 'zfBoldNames', 'zfKeep', 'zfLevel'].map(id => { const e = document.getElementById(id); return e.type === 'checkbox' ? e.checked : e.value; })"
    for stored, want, label in [
        ({'author': 'Old Author', 'comment': False, 'summary': False}, [True, True, 'Old Author', '', True, True, '1'],
         'settings stored before: the comment options come on, the author is kept'),
        ({'v': 2, 'author': 'New Author', 'comment': False, 'summary': True, 'names': 'Data report: SKB R-19-01', 'boldNames': False, 'keep': False, 'level': 2},
         [False, True, 'New Author', 'Data report: SKB R-19-01', False, False, '2'],
         'settings stored since: the choices are kept, the list of abbreviated names with them'),
        ({'v': 2, 'author': '   ', 'comment': 'yes', 'level': 7, 'keep': 1, 'sideWidth': 'wide', 'sections': 3}, [True, True, 'Zoterify', '', True, True, '1'], 'what no control could have given is not taken'),
    ]:
        await p.ev(f"localStorage.setItem('kvot-zf-v2', {json.dumps(json.dumps(stored))})")
        await p.reload()
        p.check(label, await p.ev(read), want)
    await p.ev("localStorage.setItem('kvot-zf-v2', '{')")
    await p.reload()
    p.check('nor a broken entry', await p.ev(read), [True, True, 'Zoterify', '', True, True, '1'])

    # --- a control changed is kept -------------------------------------------------
    await p.ev("document.getElementById('zfYearTolerance').focus()")
    await p.key('ArrowRight')
    await tick(p, False, 'zfKeepTracking')
    await p.ev("(() => { const f = document.getElementById('zfAuthor'); f.value = '  '; f.dispatchEvent(new Event('change', { bubbles: true })); })()")
    p.check('... at once, too: a save made now has the page\'s name', await p.ev("ZFPage.getState().settings.author"), 'Zoterify')
    await p.reload()
    p.check('a control changed is as it was left at the next visit, and an author of blanks is the page\'s name', await p.ev("[document.getElementById('zfYearTolerance').value, document.getElementById('zfKeepTracking').checked, document.getElementById('zfAuthor').value]"), ['2', False, 'Zoterify'])
    author = "document.getElementById('zfAuthor').disabled"
    await tick(p, False, 'zfTrack')
    first = await p.ev(author)
    await tick(p, False, 'zfComment', 'zfSummaryComment')
    p.check('the author is asked for as long as anything carries the name: a tracked change or a comment', [first, await p.ev(author)], [False, True])
    await tick(p, True, 'zfTrack', 'zfComment', 'zfSummaryComment')

    # --- the panel's width --------------------------------------------------------
    width = "[Math.round(document.querySelector('.zf-side').getBoundingClientRect().width), document.getElementById('zfResize').getAttribute('aria-valuenow')]"
    p.check('the panel is 340 px wide', await p.ev(width), [340, '340'])
    await p.drag('#zfResize', 100)
    await p.says('its edge is dragged', width, [440, '440'])
    p.check('... which is kept', await p.ev("JSON.parse(localStorage.getItem('kvot-zf-v2')).sideWidth"), 440)
    await p.ev("document.getElementById('zfResize').focus()")
    await p.key('ArrowLeft')
    await p.says('... or moved by the arrows', width, [424, '424'])
    await p.key('ArrowRight', mods=SHIFT)
    await p.says('... further with Shift', width, [488, '488'])
    await p.key('Home')
    await p.says('... Home, the least', width, [260, '260'])
    await p.drag('#zfResize', -60)
    await p.says('... past which it cannot be dragged', width, [260, '260'])
    await p.key('End')
    await p.says('... End, the most', width, [640, '640'])
    await p.drag('#zfResize', 120)
    await p.says('... nor past that', width, [640, '640'])
    await p.reload()
    p.check('it is kept for the next visit', await p.ev(width), [640, '640'])
    kept = "JSON.parse(localStorage.getItem('kvot-zf-v2')).sideWidth"
    shares = f"[...{width}, document.getElementById('zfResize').getAttribute('aria-valuemax'), Math.round(document.querySelector('.zf').getBoundingClientRect().right - document.getElementById('zfResize').getBoundingClientRect().right)]"
    await p.size(850, 900)
    await p.says('in a narrow window it gives way: 380 px are the work area\'s', shares, [462, '462', '462', 380])
    p.check('... the width that was set is the one kept', await p.ev(kept), 640)
    await p.size(1400, 900)
    await p.says('... and is back with the room for it', shares, [640, '640', '640', 752])
    await p.size(850, 900)
    await p.says('... its edge', width, [462, '462'])
    await p.drag('#zfResize', -40)
    await p.says('... is dragged from where it is seen', width, [422, '422'])
    p.check('... and that is kept', await p.ev(kept), 422)
    await p.size(1400, 900)
    await p.says('... in a wide window too', width, [422, '422'])
    await p.press('#zfResize', count=2)
    await p.says('a double-click puts it back', width, [340, '340'])
    p.check('nothing lies between the panel and the work area but the handle', await p.ev(
        "(() => { const [a, h, b] = ['.zf-side', '.zf-resize', '.zf-main'].map((s) => document.querySelector(s).getBoundingClientRect()); return [Math.abs(h.left - a.right) <= 8.5, Math.abs(b.left - a.right) <= 8.5]; })()"), [True, True])

    # --- its sections --------------------------------------------------------------
    await p.press('#sec-match > summary')
    await p.need("!document.getElementById('sec-match').open", 'the section folded')
    await p.settle("JSON.parse(localStorage.getItem('kvot-zf-v2')).sections['sec-match']", False)
    await p.reload()
    p.check('a section folded stays folded', await p.ev("[document.getElementById('sec-match').open, document.getElementById('sec-names').open]"), [False, True])

    # --- the tabs -------------------------------------------------------------------
    at = "[document.activeElement.dataset.tab, [...document.querySelectorAll('.zf-tabs button')].filter((b) => b.tabIndex === 0).map((b) => b.dataset.tab), [...document.querySelectorAll('.zf-pane')].filter((e) => !e.hidden).map((e) => e.id)]"
    await p.press('#zfTab-review')
    await p.key('ArrowRight')
    await p.says('the arrows go along the tabs, which are one stop of the Tab key', at, ['doc', ['doc'], ['zfPane-doc']])
    await p.key('End')
    await p.says('End goes to the last', at, ['help', ['help'], ['zfPane-help']])
    await p.key('ArrowRight')
    await p.says('... and on from it to the first', at, ['review', ['review'], ['zfPane-review']])
    await p.key('ArrowLeft')
    await p.says('... and back', at, ['help', ['help'], ['zfPane-help']])

    # --- the Help --------------------------------------------------------------------
    p.check('every line of its contents leads to a section of it', await p.ev("[...document.querySelectorAll('.zf-help-list a')].filter((a) => !document.querySelector(`.zf-help-text ${a.getAttribute('href')}`)).map((a) => a.textContent)"), [])
    p.check('... every section with a heading is in the contents, in order', await p.ev(
        "[...document.querySelectorAll('.zf-help-text :is(h2, h3)[id]')].map((h) => '#' + h.id).join() === [...document.querySelectorAll('.zf-help-list a')].map((a) => a.getAttribute('href')).filter((h) => document.querySelector(h).matches('h2, h3')).join()"))
    await p.press('.zf-help-list a[href="#help-keys"]')
    await p.says('a line leads there', "(() => { const h = document.getElementById('help-keys'); let box = h.parentElement; while (!(box.scrollHeight > box.clientHeight + 4 && /auto|scroll/.test(getComputedStyle(box).overflowY))) box = box.parentElement;"
                 " return [document.activeElement === h, Math.abs(h.getBoundingClientRect().top - box.getBoundingClientRect().top) < 40, location.hash]; })()", [True, True, ''])


# ---------------------------------------------------------------------------
# A reference list that Word numbers
# ---------------------------------------------------------------------------

async def part_numbers(p):
    texts = ['Introduction', 'Erosion was measured [1], and transport [2, 3]; see also [2-3].', 'The slab is 300 [500] mm thick [44].', 'References',
             'Smith J, 2020. Buffer erosion in dilute groundwater. Applied Clay Science 185, 105–117.',
             'Jones A, 2020. Copper corrosion under reducing conditions. Corrosion Science 3, 1–9.', 'Brown P, 2019. Groundwater flow at Forsmark. SKB R-19-01.']
    await open_fixture(p, 'numbers.docx', make_docx(texts, headings=(0, 3), numbered=(4, 5, 6)))
    await analyse(p)
    p.check('the numbers Word gives the entries are found, though they are nowhere in the text', await p.ev(f"[{LINKS}, {STANDS}]"),
            [{'[1]': 'SMITH020', '[2]': 'JONES20B', '[3]': 'BROWN019'}, {'[1]': 'matched', '[2]': 'matched', '[3]': 'matched'}])
    p.check('... and a number the list has nothing near is put aside', await p.ev("[...ZFPage.getState().run.aside.values()].map((a) => [a.label, a.why])"), [['[500]', 'number'], ['[44]', 'number']])
    _, data = await save(p)
    fields = [f for f in zotero_fields(part(opened(data))) if not f['deleted']]
    p.check('each bracket is written with its items', [[f['text'], [c['uris'][0].rsplit('/', 1)[1] for c in f['json']['citationItems']]] for f in fields],
            [['[1]', ['SMITH020']], ['[2, 3]', ['JONES20B', 'BROWN019']], ['[2-3]', ['JONES20B', 'BROWN019']]])

    # The writer goes by the places the analysis found: in another text they would be other words.
    other = base64.b64encode(make_docx(['Introduction', 'Another text altogether [1].'])).decode()
    await p.ev(f"void (ZFPage.getState().doc.bytes = Uint8Array.from(atob('{other}'), (c) => c.charCodeAt(0)).buffer)")
    await p.press('#zfSave')
    await p.says('a document that reads otherwise than it did when it was analysed is not written', f"[{STATUS}, __saved.length]", ['Saving failed: the document reads differently now than when it was analysed; press Analyse again', 1])
    p.check('... which the console is told too', any('reads differently' in line for line in p.took()))


# ---------------------------------------------------------------------------
# How it looks
# ---------------------------------------------------------------------------
# What reaches past the window's right edge, of what is seen; and the fields a
# phone zooms the page for. Tables scroll in their own box, and are let be.
TOO_WIDE = """(() => { const w = document.documentElement.clientWidth;
  return [document.documentElement.scrollWidth > w, [...document.querySelectorAll('#zf *')].filter((e) => { const r = e.getBoundingClientRect();
    if (!r.width || !r.height || (r.right <= w + 1 && r.left >= -1)) return false;
    for (let b = e.parentElement; b && b.id !== 'zf'; b = b.parentElement) if (/auto|scroll|hidden/.test(getComputedStyle(b).overflowX) && b.getBoundingClientRect().right <= w + 1) return false;
    return true; }).map((e) => e.id || e.className).slice(0, 5)]; })()"""
SMALL_FIELDS = "[...document.querySelectorAll('#zf :is(input:not([type=checkbox], [type=range], [type=file]), select, textarea)')].filter((e) => e.getClientRects().length && parseFloat(getComputedStyle(e).fontSize) < 16).map((e) => e.id || e.className)"
# The contrast of text with the ground under it, WCAG's ratio, for what is
# given; those under 4.5, by their words.
FAINT = """((selector) => {
  const cv = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  const rgb = (c) => { cv.clearRect(0, 0, 1, 1); cv.fillStyle = c; cv.fillRect(0, 0, 1, 1); return [...cv.getImageData(0, 0, 1, 1).data]; };
  const over = (a, b) => a.slice(0, 3).map((v, k) => (v * a[3] + b[k] * (255 - a[3])) / 255);
  const light = (c) => { const [r, g, b] = c.map((v) => { const x = v / 255; return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const ground = (e) => { const up = []; for (let x = e; x; x = x.parentElement) up.push(rgb(getComputedStyle(x).backgroundColor)); return up.reduceRight((under, c) => over(c, under), [255, 255, 255]); };
  const out = new Map();
  for (const e of document.querySelectorAll(selector)) {
    if (!e.getClientRects().length || e.disabled || ![...e.childNodes].some((n) => n.nodeType === 3 && n.data.trim())) continue;
    const g = ground(e), t = over(rgb(getComputedStyle(e).color), g);
    const [a, b] = [light(t), light(g)].sort((x, y) => y - x);
    const ratio = (a + 0.05) / (b + 0.05);
    if (ratio < 4.5) out.set((e.className || e.tagName) + '', `${(e.className || e.tagName)}: ${e.textContent.trim().slice(0, 30)} ${ratio.toFixed(2)}`);
  }
  return [...out.values()]; })('#zf *')"""


# Two controls that lie on each other, so that a press on the one is a press on
# the other: each as what it scrolls in cuts it, and of what is drawn (a card
# off the screen has no layout of its own yet). Three things lie on others on
# purpose: the buttons at the ends of the row of tabs, the panel's foot over
# what is scrolled under it on a phone, and the (i) of one of the panel's
# headings, which stands on that heading.
ON_EACH_OTHER = r"""(() => {
  const root = document.getElementById('zf');
  const cut = (e) => {
    const r = e.getBoundingClientRect(), c = [r.left, r.top, r.right, r.bottom];
    for (let b = e.parentElement; b && root.contains(b); b = b.parentElement) {
      const o = getComputedStyle(b);
      if (!/auto|scroll|hidden/.test(o.overflowX + o.overflowY)) continue;
      const q = b.getBoundingClientRect();
      c[0] = Math.max(c[0], q.left); c[1] = Math.max(c[1], q.top); c[2] = Math.min(c[2], q.right); c[3] = Math.min(c[3], q.bottom);
    }
    return c;
  };
  const all = [...root.querySelectorAll('button, input, select, textarea, a[href], summary')]
    .filter((e) => e.getClientRects().length && e.checkVisibility({ contentVisibilityAuto: true, visibilityProperty: true }))
    .map((e) => [e, cut(e)]).filter(([, r]) => r[2] - r[0] > 1 && r[3] - r[1] > 1);
  const name = (e) => e.getAttribute('aria-label') || e.textContent.trim().slice(0, 24) || e.id;
  const layer = (e) => (/^zfTabs(Back|On)$/.test(e.id) ? 'ends' : e.closest('.zf-side-foot') ? 'foot' : '');
  const own = (i, h) => i.matches('.info-btn') && h.matches('summary') && i.closest('.kvot-info-slot').nextElementSibling === h.parentElement;
  const out = [];
  all.forEach(([a, r], i) => all.slice(i + 1).forEach(([b, q]) => {
    if (a.contains(b) || b.contains(a) || layer(a) !== layer(b) || own(a, b) || own(b, a)) return;
    const w = Math.min(r[2], q[2]) - Math.max(r[0], q[0]), h = Math.min(r[3], q[3]) - Math.max(r[1], q[1]);
    if (w > 0.5 && h > 0.5) out.push(`${name(a)} | ${name(b)}: ${w.toFixed(1)} x ${h.toFixed(1)} px`);
  }));
  return out;
})()"""


async def look_through(p, what, **want):
    """Every tab as it is, asked what is wrong with it."""
    for name in ('review', 'doc', 'linked', 'all', 'refs', 'help'):
        await tab(p, name)
        await p.ev('new Promise((drawn) => requestAnimationFrame(() => requestAnimationFrame(drawn)))')
        got = {'too wide': await p.ev(TOO_WIDE), 'on each other': await p.ev(ON_EACH_OTHER)}
        if want.get('phone'):
            got['small fields'] = await p.ev(SMALL_FIELDS)
        else:
            got['faint'] = await p.ev(FAINT)
        p.check(f'{what}, {name}: nothing wider than the window, no control on another, ' + ('no field that makes a phone zoom' if want.get('phone') else 'no text too faint to read'),
                got, {'too wide': [False, []], 'on each other': [], **({'small fields': []} if want.get('phone') else {'faint': []})})


async def part_looks(p):
    await p.press(act('example'))
    await p.need(DONE, 'the example, analysed')
    await p.press(card('Ferreira 2014', act('leave')))
    await p.press("(document.querySelector('.zf-tabs [data-tab=doc]'))")
    await p.press('#zfMarks [data-mark="sug"]')
    await look_through(p, '1400 px, light')
    p.check('the open tab has the colour of what is under it', await p.ev(
        "(() => { const c = (s) => getComputedStyle(document.querySelector(s)).backgroundColor; const t = c('.zf-tabs .active'); return [t === c('#zfPane-help .zf-toolbar, #zfPane-help') || t === c('.zf-main'), t !== c('.zf-tabbar')]; })()"), [True, True])
    p.check('the sliders are the page\'s own: beside its colour the browser gives a dark page a white track', await p.ev("[...document.querySelectorAll('#zf input[type=range]')].map((e) => getComputedStyle(e).appearance)"), ['none', 'none'])
    p.check('the chips of To review are in one row where there is room', await p.ev(
        "(() => { document.getElementById('zfTab-review').click(); const at = [...document.querySelectorAll('#zfChips .zf-chip')].map((c) => c.getBoundingClientRect().top); return [at.length, new Set(at).size]; })()"), [7, 1])
    p.check('no button has its words on two lines', await p.ev("[...document.querySelectorAll('#zf .zf-btn, #zf .zf-chip')].filter((b) => b.getClientRects().length && b.getBoundingClientRect().height > 34).map((b) => b.textContent)"), [])
    await p.ev("document.documentElement.classList.contains('dark') || document.querySelector('[data-on-click=\"kvot:toggleTheme\"]').click()")
    await p.need("getComputedStyle(document.body).colorScheme.includes('dark') || document.documentElement.dataset.theme === 'dark' || document.documentElement.classList.contains('dark')", 'the dark theme')
    await asyncio.sleep(0.4)  # colours go over in 0.15 s
    await look_through(p, '1400 px, dark')

    # --- the full window -----------------------------------------------------------------
    await tab(p, 'review')
    await p.press('.kvot-fullbtn')
    await p.says('the full window is the tool alone', "(() => { const r = document.getElementById('zf').getBoundingClientRect(); return [Math.round(r.top), Math.round(innerHeight - r.bottom), Math.round(r.width) === innerWidth]; })()", [0, 0, True])
    await p.press('.kvot-fullbtn')
    await p.need("document.getElementById('zf').getBoundingClientRect().top > 10", 'the page as it was')

    # --- narrow, and a phone ------------------------------------------------------------------
    ends = "[document.getElementById('zfTabsBack').hidden, document.getElementById('zfTabsOn').hidden]"
    # what of a tab is under the row's fade or out of the row, in px
    under = "(() => { const l = document.querySelector('.zf-tabs').getBoundingClientRect(), [b, o] = %s; const r = document.getElementById('zfTab-%%s').getBoundingClientRect(); return Math.max(0, Math.round(l.left + (b ? 0 : 46) - r.left), Math.round(r.right - l.right + (o ? 0 : 46))); })()" % ends
    p.check('where all the tabs fit there is no button to more of them', await p.ev(ends), [True, True])
    await p.size(850, 800)
    await p.says('where they do not, a button at the end has more of them, and the row no scroll bar', f"[...{ends}, document.querySelector('.zf-tabs').offsetHeight - document.querySelector('.zf-tabs').clientHeight]", [True, False, 0])
    await p.press('#zfTabsOn')
    await p.says('... it brings them, and the other end has one back', f"[...{ends}, {under % 'help'}]", [False, True, 0])
    await p.press('#zfTabsBack')
    await p.says('... which does as it says', f"[...{ends}, {under % 'review'}]", [True, False, 0])
    for name in ('refs', 'doc', 'help', 'review'):
        await tab(p, name)
        await p.says(f'a tab opened is clear of the fade: {name}', under % name, 0)
    for width in (1000, 850, 700):
        await p.size(width, 800)
        await look_through(p, f'{width} px')
    await p.size(390, 844, mobile=True)
    await p.reload()
    p.check('a phone starts at the top of the page', await p.ev("document.getElementById('zf').scrollTop"), 0)
    await p.press(act('example'))
    await p.need(DONE, 'the example, analysed')
    await p.press(card('Ferreira 2014', act('leave')))
    await p.need("!document.getElementById('zfUndo').hidden", 'Undo, in the bar')
    await look_through(p, 'a phone', phone=True)
    await p.size(320, 640, mobile=True)
    await look_through(p, 'a small phone', phone=True)
    await p.size(390, 844, mobile=True)
    p.check('... a row of a table is a paragraph there', await p.ev("(() => { document.getElementById('zfTab-linked').click(); const r = document.querySelector('.zf-table tbody tr'); return [r.getBoundingClientRect().width > 330, r.scrollWidth <= r.clientWidth, getComputedStyle(document.querySelector('.zf-table thead')).display]; })()"), [True, True, 'none'])
    await tab(p, 'review')
    place = "(() => { const [a, s, f, m] = ['#zf', '.zf-side', '.zf-side-foot', '.zf-main'].map((q) => document.querySelector(q).getBoundingClientRect()); const near = (x, y) => Math.abs(x - y) < 1.5; return %s; })()"
    await p.says('... the work area has the window to itself', place % '[near(m.top, a.top), near(m.bottom, a.bottom), near(m.width, a.width)]', [True, True, True])
    await p.ev("document.getElementById('zf').scrollTop = 0")
    p.check('... the panel over it, its buttons in view from the start', await p.ev(place % '[near(s.top, a.top), near(f.bottom, a.bottom), near(s.width, a.width), s.height > a.height]'), [True, True, True, True])
    await p.ev("document.getElementById('zf').scrollTop = 1e6")
    p.check('... and the work area right under them', await p.ev(place % '[near(m.bottom, a.bottom), near(m.top, s.bottom)]'), [True, True])
    await p.ev("document.getElementById('zf').scrollTop = document.querySelector('.zf-side').offsetHeight - 200")
    await p.press('#zfTab-review')
    await p.says('... a press on a tab brings it up', place % 'near(m.top, a.top)')
    p.check('... its buttons are high enough for a finger', await p.ev("[...document.querySelectorAll('#zf .zf-btn, #zf .zf-chip, #zf .zf-tabs button')].filter((b) => b.getClientRects().length && b.getBoundingClientRect().height < 29.5).map((b) => b.textContent + ' ' + b.getBoundingClientRect().height)"), [])


# ---------------------------------------------------------------------------
# The saved document taken apart
# ---------------------------------------------------------------------------

def check_document(p, original, saved):
    zo, zs = opened(original), opened(saved)
    keep_copy(saved)
    names_o = set(zo.namelist())
    names_s = set(zs.namelist())
    p.check('word/people.xml is the one part added', sorted(names_s - names_o), ['word/people.xml'])
    for n in sorted(names_o - {'word/document.xml', 'word/footnotes.xml', 'word/settings.xml', 'word/_rels/document.xml.rels', '[Content_Types].xml'}):
        p.check(f'{n} is untouched', zs.read(n), zo.read(n))

    doc_o, doc_s = part(zo), part(zs)
    ps_o = paragraphs(doc_o)
    ps_s = paragraphs(doc_s)
    p.check('the same number of paragraphs', len(ps_s), len(ps_o))

    author = 'Zoterify'
    ours = [e for e in doc_s.getElementsByTagNameNS(W, '*') if local(e) in ('ins', 'del') and e.getAttributeNS(W, 'author') == author]
    p.check('every change by the page has an id, author and date without milliseconds',
          all(e.getAttributeNS(W, 'id').isdigit() and re.fullmatch(r'\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ', e.getAttributeNS(W, 'date')) for e in ours), True)
    revision_names = ('ins', 'del', 'moveFrom', 'moveTo', 'rPrChange', 'pPrChange', 'sectPrChange', 'tblPrChange', 'trPrChange', 'tcPrChange')
    ids = [int(e.getAttributeNS(W, 'id')) for xml in (doc_s, part(zs, 'word/footnotes.xml'))
           for e in xml.getElementsByTagNameNS(W, '*') if e.getAttributeNS(W, 'id').lstrip('-').isdigit() and local(e) in revision_names]
    p.check('revision ids, formatting changes included, are unique', len(ids), len(set(ids)))
    p.check('the split run\'s formatting change is in both halves, under two ids',
          sorted(int(e.getAttributeNS(W, 'id')) for e in ps_s[1].getElementsByTagNameNS(W, 'rPrChange'))[0], 43)
    p.check('... and there are two of them', len(ps_s[1].getElementsByTagNameNS(W, 'rPrChange')), 2)
    new_ids = [int(e.getAttributeNS(W, 'id')) for e in ours]
    p.check('and the new ones are above every id the document had (57)', min(new_ids) > 57, True)
    p.check('no w:t is left inside the page\'s deletions',
          sum(len(e.getElementsByTagNameNS(W, 't')) + len(e.getElementsByTagNameNS(W, 'instrText')) for e in ours if local(e) == 'del'), 0)

    # Rejecting the page's changes gives back the original text exactly; the
    # document "as it stands" there includes Alice's insertion and not her
    # deletion.
    for k, (po, ps) in enumerate(zip(ps_o, ps_s)):
        before = visible_text(po)
        rejected = visible_text(ps, reject_author=author)
        if rejected != before:
            p.check(f'paragraph {k}: rejecting gives the original', rejected, before)
    p.check('rejecting every change of the page gives the original text of every paragraph',
          all(visible_text(ps, reject_author=author) == visible_text(po) for po, ps in zip(ps_o, ps_s)), True)
    p.check('accepting them gives the same text too (the field shows the old citation until Zotero refreshes it)',
          all(visible_text(ps) == visible_text(po) for po, ps in zip(ps_o, ps_s)), True)

    fields = zotero_fields(doc_s)
    live = [f for f in fields if not f['deleted']]
    by_text = {}
    for f in live:
        by_text.setdefault(f['text'], []).append(f['json'])
    p.note('fields written:', sorted(f['text'] for f in live))
    p.check('the existing Zotero citation is still there, unchanged', any(f['json']['citationID'] == 'old1' for f in live), True)

    def items(text, n=0):
        return [(ci['uris'][0].rsplit('/', 1)[1], ci.get('locator'), ci.get('label'), ci.get('prefix'), ci.get('suppress-author', False))
                for ci in by_text[text][n]['citationItems']]

    p.check('the split citation becomes one field', items('(Smith, 2020)')[0], ('SMITH020', None, None, None, False))
    p.check('the narrative citation: only the parenthesis, author suppressed, page locator',
          items('(2020, p. 4)'), [('SMITH020', '4', 'page', None, True)])
    p.check('the compound: two items, with its "see" prefix', items('(see Garcia & Lopez, 2021; Brown 2019)'),
          [('GARCI021', None, None, 'see', False), ('BROWN019', None, None, None, False)])
    p.check('the Jones citation uses the item its reference-list entry names', items('(Jones, 2020)'), [('JONES20A', None, None, None, False)])
    p.check('the ambiguous citation uses the item chosen', items('(Nilsson, 2015)'), [('NILSS15B', None, None, None, False)])
    p.check('the accepted suggestion is written', items('(Stone et al., 2017)'), [('STONE018', None, None, None, False)])
    p.check('narrative et al., with the group URI', by_text['(2014)'][0]['citationItems'][0]['uris'], ['http://zotero.org/groups/777/items/OHMAN014'])
    p.check('the leading-year compound: Lane suppressed, Bildtgård with cf.',
          items('(2014, 20; cf. Bildtgård 2010)'), [('LANE0014', '20', 'page', None, True), ('BILDT010', None, None, 'cf.', False)])
    p.check('a report number in a parenthesis, with its section', items('(SKB R-13-25, Section 4.2)'), [('OHMAN014', '4.2', 'section', None, False)])
    p.check('"SKB (R-19-01)": SKB stays text, the parenthesis is the field', items('(R-19-01)'), [('BROWN019', None, None, None, True)])
    p.check('"SKB R-19-01" in running text: only the number is the field', items('R-19-01'), [('BROWN019', None, None, None, True)])
    p.check('the item data is CSL-JSON with the numeric id', by_text['(Jones, 2020)'][0]['citationItems'][0]['itemData']['id'], 11)
    p.check('the field text and plainCitation agree', all(f['json']['properties']['plainCitation'] == f['text'] for f in live if f['json']['citationID'] != 'old1'), True)
    p.check('the unmatched citation is still plain text', '(Zzyzx, 1999)' in by_text, False)
    p.check('so is the half-resolved parenthesis', '(Smith, 2020; Zzyzx, 1999)' in by_text, False)

    # The EndNote field is deleted whole and replaced.
    dels = [e for e in ours if local(e) == 'del']
    p.check('the EndNote field is deleted as a tracked change, instruction and all',
          any('ADDIN EN.CITE' in ''.join(t.firstChild.data for t in e.getElementsByTagNameNS(W, 'delInstrText') if t.firstChild) for e in dels), True)
    p.check('its nested EN.CITE.DATA field goes with it',
          any('EN.CITE.DATA' in ''.join(t.firstChild.data for t in e.getElementsByTagNameNS(W, 'delInstrText') if t.firstChild) for e in dels), True)
    p.check('three fields show (Brown, 2019): the EndNote one, the one in Alice\'s insertion, the one by the comment',
          len(by_text.get('(Brown, 2019)', [])), 3)

    # Alice's insertion: the deletion sits inside it, and it is split around ours.
    p4 = ps_s[4]
    alice = [c for c in el_children(p4) if local(c) == 'ins' and c.getAttributeNS(W, 'author') == 'Alice']
    p.check('Alice\'s insertion is split in two around the new field', len(alice), 2)
    p.check('with the deletion of her citation inside the first half',
          any(local(c) == 'del' and c.getAttributeNS(W, 'author') == author for c in el_children(alice[0])), True)
    p.check('the second half has its own new id', alice[0].getAttributeNS(W, 'id') != alice[1].getAttributeNS(W, 'id'), True)
    kinds = [(local(c), c.getAttributeNS(W, 'author')) for c in el_children(p4) if local(c) in ('ins', 'del')]
    p.check('in the order her text, our field, her text', kinds, [('ins', 'Alice'), ('ins', author), ('ins', 'Alice')])

    # The hyperlink: split around the field, both halves pointing at the same target.
    p9 = ps_s[9]
    links = [c for c in el_children(p9) if local(c) == 'hyperlink']
    p.check('the hyperlink is split in two', len(links), 2)
    p.check('both halves keep the target',
          [l.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id') for l in links], ['rId20', 'rId20'])
    p.check('the new field sits between them', [local(c) for c in el_children(p9)], ['r', 'hyperlink', 'ins', 'hyperlink', 'r'])
    inserted = [c for c in el_children(p9) if local(c) == 'ins'][0]
    p.check('and does not take the Hyperlink character style', len(inserted.getElementsByTagNameNS(W, 'rStyle')), 0)

    # The split runs keep their formatting.
    p1_runs = ps_s[1].getElementsByTagNameNS(W, 'r')
    texts = [(''.join(t.firstChild.data for t in r.getElementsByTagNameNS(W, 't') if t.firstChild)
              + ''.join(t.firstChild.data for t in r.getElementsByTagNameNS(W, 'delText') if t.firstChild),
              bool(r.getElementsByTagNameNS(W, 'b')), bool(r.getElementsByTagNameNS(W, 'i'))) for r in p1_runs]
    p.check('the runs of the split citation keep their own formatting',
          [x for x in texts if x[0]], [('Erosion is slow ', False, False), ('(Smi', False, False), ('th, ', True, False),
                                       ('2020)', False, True), ('(Smith, 2020)', False, False), (' in most holes.', False, True)])

    # The footnote.
    fn = part(zs, 'word/footnotes.xml')
    p.check('the footnote citation is converted too', [f['text'] for f in zotero_fields(fn) if not f['deleted']], ['(Smith, 2020)'])
    p.check('the footnote mark is untouched', len(fn.getElementsByTagNameNS(W, 'footnoteRef')), 1)

    # Settings, people, relationships, content types.
    st = part(zs, 'word/settings.xml').documentElement
    p.check('w:trackRevisions is inserted after proofState and before defaultTabStop',
          [local(c) for c in el_children(st)][:4], ['zoom', 'proofState', 'trackRevisions', 'defaultTabStop'])
    people = part(zs, 'word/people.xml')
    p.check('people.xml lists the author', [q.getAttributeNS('http://schemas.microsoft.com/office/word/2012/wordml', 'author') for q in people.getElementsByTagNameNS('http://schemas.microsoft.com/office/word/2012/wordml', 'person')], [author])
    rels = zs.read('word/_rels/document.xml.rels').decode()
    p.check('it has a relationship', 'relationships/people" Target="people.xml"' in rels, True)
    p.check('and a content type', '<Override PartName="/word/people.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.people+xml"/>' in zs.read('[Content_Types].xml').decode(), True)
    p.check('the XML declaration is kept', zs.read('word/document.xml').startswith(b'<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'), True)
    p.check('the comment is kept', len(doc_s.getElementsByTagNameNS(W, 'commentReference')), 1)


def check_comments(p, original, first_save, saved):
    """The save with a comment on each citation left as text and a summary."""
    zo, zs = opened(original), opened(saved)
    keep_copy(saved, '-comments')
    p.check('with comments: the parts are the same, comments.xml already being one', sorted(set(zs.namelist()) - set(zo.namelist())), ['word/people.xml'])
    texts = comment_texts(zs.read('word/comments.xml'), 'Zoterify')
    p.check('Bob\'s comment is still there', [c.getAttributeNS(W, 'author') for c in part(zs, 'word/comments.xml').getElementsByTagNameNS(W, 'comment')][0], 'Bob')
    p.check('four comments by the page: three citations and the summary', len(texts), 4)
    p.check('their ids are new: above every id the document had', all(int(i) > 57 for i in texts), True)
    doc_s, fn_s = part(zs), part(zs, 'word/footnotes.xml')
    marks = {}
    for xml in (doc_s, fn_s):
        for e in xml.getElementsByTagNameNS(W, '*'):
            if local(e) in ('commentRangeStart', 'commentRangeEnd', 'commentReference') and e.getAttributeNS(W, 'id') in texts:
                marks.setdefault(e.getAttributeNS(W, 'id'), []).append(local(e))
    p.check('each has its range start, range end and reference, in that order',
          sorted(marks.values()), [['commentRangeStart', 'commentRangeEnd', 'commentReference']] * 4)
    ps = paragraphs(doc_s)
    anchored = {}
    for cid in texts:
        for k, q in enumerate(ps):
            if any(e.getAttributeNS(W, 'id') == cid for e in q.getElementsByTagNameNS(W, 'commentRangeStart')):
                anchored[cid] = (k, ranged_text(q, cid))
    by_text = {t: texts[cid] for cid, (k, t) in anchored.items()}
    p.check('the comments cover exactly the citations left as text, and the summary sits at the start',
          sorted((k, t) for k, t in anchored.values()), [(0, ''), (8, '(Smith, 2020)'), (11, '(Zzyzx, 1999)'), (12, '(Smith, 2020; Zzyzx, 1999)')])
    p.check('the unmatched citation: why', by_text['(Zzyzx, 1999)'],
          ['Zoterify read this as an in-text citation but left it as text.', 'Zzyzx 1999: not found in the Zotero library.'])
    p.check('the half-resolved one: which reference, and that the other was matched', by_text['(Smith, 2020; Zzyzx, 1999)'],
          ['Zoterify read this as an in-text citation but left it as text.', 'Zzyzx 1999: not found in the Zotero library.',
           'The other reference in it was matched; a citation is converted only when all its references are.'])
    p.check('the refused one: matched, but the text holds a footnote reference', by_text['(Smith, 2020)'],
          ['Zoterify matched this citation to the Zotero library but could not convert it: the text contains a footnote reference.'])
    summary = by_text['']
    p.note('summary:', summary)
    p.check('the summary names the database, the libraries and the level the analysis used, not those chosen since',
          re.sub(r'^Zoterify, \d{4}-\d\d-\d\d \d\d:\d\d: ', '', summary[0]),
          'this document was matched against fixture-wal.sqlite (All libraries (13)), with balanced matching.')
    p.check('the summary says what was found and converted',
          [summary[1], summary[2]], ['Found: 24 references in 21 in-text citations.', 'Converted: 20 references in 18 Zotero citations, each a tracked change by Zoterify.'])
    p.check('... what was left as text and why',
          summary[3], 'Left as text: 3 citations (2 with a reference not found in the library, 1 that could not be replaced safely); each has a comment saying why.')
    p.check('... the Zotero citation left as it was, and the entry nothing cites',
          [summary[4], summary[5]], ['Left as they were: 1 Zotero citation already in the document.',
                                     'Reference list: 8 entries; 1 entry is cited nowhere: Uncited U, 2001. Never cited anywhere. Nowhere Press.'])
    p.check('... what is cited and has no entry, what was not read, and what is next',
          summary[6:], ['Cited, and not in the reference list: Zzyzx 1999 | Stone et al. 2017 | Nilsson 2015.', 'Not read: text boxes, headers and footers.',
                        'In Word, accept the tracked changes before pressing Refresh in Zotero’s tab.'])
    ps_o = paragraphs(part(zo))
    p.check('comments change no text: rejecting the page\'s changes still gives the original',
          all(visible_text(ps_, reject_author='Zoterify') == visible_text(po) for po, ps_ in zip(ps_o, ps)), True)
    first = part(opened(first_save))
    p.check('and the same Zotero fields are written as without comments',
          sorted(f['text'] for f in zotero_fields(doc_s) if not f['deleted']), sorted(f['text'] for f in zotero_fields(first) if not f['deleted']))
    p.check('no comment mark is inside a tracked change', all(local(r.parentNode.parentNode) == 'p' for r in doc_s.getElementsByTagNameNS(W, 'commentReference')), True)


async def check_new_comments_part(p):
    given = make_docx(['A title', 'Nobody cited (Nobody, 1999) here.'], notes=[' A note (Nobody, 2000).'])
    b64 = base64.b64encode(given).decode()
    out = await p.ev(f"""(async () => {{
      const pkg = await ZFDocx.open(Uint8Array.from(atob('{b64}'), (c) => c.charCodeAt(0)), JSZip);
      const a = ZFDocx.analyse(pkg, {{}});
      const group = (para) => {{ const text = a.paras[para].text, start = text.indexOf('('), end = text.indexOf(')') + 1;
        return {{ para, start, end, authorStart: start, text: text.slice(start, end), refs: [{{ label: 'Nobody', key: 'k' + para }}], items: [null], problem: null }}; }};
      const inNote = a.paras.findIndex((p) => p.story === 'footnote' && p.text.includes('(Nobody, 2000)'));
      const r = await ZFDocx.writeCitations(pkg, a, [group(1), group(inNote)], {{ track: true, keepTracking: false, author: 'Test Person',
        commentText: () => ['First line.', 'Second line.'], summaryText: () => ['A summary.'] }});
      const b = await ZFDocx.save(pkg);
      let s = ''; for (let i = 0; i < b.length; i += 32768) s += String.fromCharCode.apply(null, b.subarray(i, i + 32768));
      return JSON.stringify({{ bytes: btoa(s), commented: r.skipped.map((k) => k.commented), summarised: r.summarised }});
    }})()""")
    res = json.loads(out)
    z = opened(base64.b64decode(res['bytes']))
    p.check('a document without comments: both citations are commented and the summary made', [res['commented'], res['summarised']], [[True, True], True])
    p.check('comments.xml is made, with people.xml',
          sorted(set(z.namelist()) - set(opened(given).namelist())), ['word/comments.xml', 'word/people.xml'])
    p.check('it has its content type', '<Override PartName="/word/comments.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.comments+xml"/>' in z.read('[Content_Types].xml').decode(), True)
    p.check('and its relationship', 'relationships/comments" Target="comments.xml"' in z.read('word/_rels/document.xml.rels').decode(), True)
    cm = part(z, 'word/comments.xml')
    p.check('the comments, with author, initials and one paragraph per line',
          [(c.getAttributeNS(W, 'author'), c.getAttributeNS(W, 'initials'), [''.join(t.firstChild.data for t in q.getElementsByTagNameNS(W, 't')) for q in c.getElementsByTagNameNS(W, 'p')])
           for c in cm.getElementsByTagNameNS(W, 'comment')],
          [('Test Person', 'TP', ['First line.', 'Second line.']),
           ('Test Person', 'TP', ['In the footnote marked here, at “(Nobody, 2000)”:', 'First line.', 'Second line.']), ('Test Person', 'TP', ['A summary.'])])
    doc = part(z)
    ps = paragraphs(doc)
    ids = [c.getAttributeNS(W, 'id') for c in cm.getElementsByTagNameNS(W, 'comment')]
    p.check('the citation comment covers the parenthesis; the summary is at the start of the first paragraph',
          [ranged_text(ps[1], ids[0]), [local(c) for c in el_children(ps[0])][:3]], ['(Nobody, 1999)', ['commentRangeStart', 'commentRangeEnd', 'r']])
    note_mark = [c for c in el_children(ps[1]) if c.getElementsByTagNameNS(W, 'footnoteReference')]
    p.check('the footnote\'s comment is on its mark in the body, none inside the footnote',
          [[local(c) for c in el_children(ps[1])].index('commentRangeStart', 3) + 1 == el_children(ps[1]).index(note_mark[0]),
           b'comment' in z.read('word/footnotes.xml')], [True, False])
    p.check('and the text is unchanged', [visible_text(q) for q in ps], ['A title', 'Nobody cited (Nobody, 1999) here.'])
    keep_copy(base64.b64decode(res['bytes']), '-comments-new')


PARTS = {'start': part_start, 'write': part_write, 'info': part_info, 'names': part_names, 'review': part_review, 'long': part_long, 'document': part_document,
         'tables': part_tables, 'keep': part_keep, 'files': part_files, 'exports': part_exports, 'settings': part_settings, 'numbers': part_numbers, 'looks': part_looks}

if __name__ == '__main__':
    sys.exit(asyncio.run(run_parts(PARTS, [a for a in sys.argv[1:] if not a.startswith('-')])))
