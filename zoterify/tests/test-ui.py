#!/usr/bin/env python3
"""zoterify.html in a real browser, and the document it writes.

Loads the page, gives it fixtures/fixture.docx and the fixture Zotero
database (with its -wal file), analyses, makes the decisions a user would,
saves, and then takes the saved .docx apart:

  - every tracked change the page made is by its author and well formed;
  - accepting them gives the original text, with each citation now the
    result of a Zotero field whose JSON names the right items;
  - rejecting them gives the original text exactly, other people's
    revisions untouched;
  - revision ids are unique and above every id the document had;
  - w:trackRevisions sits where the schema puts it, the author is in
    people.xml, and the parts the page did not edit are byte for byte the
    parts it was given.

On the way it checks the (i) beside each section, setting and tab
(check_info): a topic for every slot and a target for every Help link,
each (i) opening its own topic, the ×, the same (i) and Escape closing it,
and no tooltip left on the tool.

Start a server at the repository root and a headless Chrome, as in
../../rb/tests/README.md (ZF_PORT and ZF_CDP choose the ports), then

    python3 zoterify/tests/test-ui.py

Exit status is 0 when every check passes.
"""
import asyncio
import base64
import io
import json
import os
import re
import sys
import urllib.request
import zipfile
from xml.dom import minidom

import websockets

PORT = int(os.environ.get('ZF_PORT', '8765'))
CDP = int(os.environ.get('ZF_CDP', '9222'))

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
URL = f'http://127.0.0.1:{PORT}/zoterify.html'
FIX = '/zoterify/tests/fixtures/'
HERE = os.path.dirname(os.path.abspath(__file__))
W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main'

failures = []
checks = 0


def check(label, got, want=True):
    global checks
    checks += 1
    ok = got == want
    print(f'{"ok  " if ok else "FAIL"}  {label}' + ('' if ok else f': {got!r} (expected {want!r})'))
    if not ok:
        failures.append(label)


class Page:
    def __init__(self, bws):
        self.bws = bws
        self.n = 0
        self.pending = {}
        self.sid = None
        self.errors = []

    async def call(self, method, params=None, session=None):
        self.n += 1
        i = self.n
        msg = {'id': i, 'method': method, 'params': params or {}}
        if session:
            msg['sessionId'] = session
        fut = asyncio.get_event_loop().create_future()
        self.pending[i] = fut
        await self.bws.send(json.dumps(msg))
        return await asyncio.wait_for(fut, 180)

    async def pump(self):
        async for raw in self.bws:
            r = json.loads(raw)
            if r.get('method') == 'Runtime.exceptionThrown':
                d = r['params']['exceptionDetails']
                self.errors.append(str(d.get('exception', {}).get('description') or d.get('text', ''))[:300])
            if r.get('method') == 'Runtime.consoleAPICalled' and r['params'].get('type') == 'error':
                self.errors.append(' '.join(str(a.get('value', a.get('description', ''))) for a in r['params']['args'])[:300])
            if 'id' in r and r['id'] in self.pending and not self.pending[r['id']].done():
                self.pending[r['id']].set_result(r)

    async def ev(self, expr):
        r = await self.call('Runtime.evaluate', {'expression': expr, 'returnByValue': True, 'awaitPromise': True}, session=self.sid)
        res = r.get('result', {})
        if 'exceptionDetails' in res:
            return 'EXCEPTION: ' + str(res['exceptionDetails'].get('exception', {}).get('description', ''))[:400]
        return res.get('result', {}).get('value')


# ---------------------------------------------------------------------------
# Reading a saved document back
# ---------------------------------------------------------------------------

def el_children(node):
    return [c for c in node.childNodes if c.nodeType == c.ELEMENT_NODE]


def local(node):
    return node.localName


def visible_text(p, accept_author=None, reject_author=None):
    """The text of a paragraph with tracked changes applied: as it stands,
    or with one author's changes accepted or rejected."""
    out = []
    stack = []

    def is_ours(node):
        return node.getAttributeNS(W, 'author') == (accept_author or reject_author)

    def walk(node):
        for c in el_children(node):
            name = local(c)
            if name in ('del', 'moveFrom'):
                if reject_author and is_ours(c):
                    walk_deleted(c)
                continue
            if name == 'ins' and reject_author and is_ours(c):
                continue
            if name == 'r':
                run(c, deleted=False)
            elif name in ('ins', 'moveTo', 'hyperlink', 'smartTag', 'customXml', 'fldSimple', 'sdt', 'sdtContent'):
                walk(c)

    def walk_deleted(node):
        for c in el_children(node):
            if local(c) == 'r':
                run(c, deleted=True)
            else:
                walk_deleted(c)

    def run(r, deleted):
        for c in el_children(r):
            name = local(c)
            if name == 'fldChar':
                typ = c.getAttributeNS(W, 'fldCharType')
                if typ == 'begin':
                    stack.append('instr')
                elif typ == 'separate' and stack:
                    stack[-1] = 'result'
                elif typ == 'end' and stack:
                    stack.pop()
            elif name in ('t', 'delText') and all(s == 'result' for s in stack):
                if name == 't' or deleted:
                    out.append(c.firstChild.data if c.firstChild else '')
            elif name in ('tab', 'ptab') and all(s == 'result' for s in stack):
                out.append('\t')
            elif name in ('br', 'cr') and all(s == 'result' for s in stack):
                out.append('\n')
            elif name == 'noBreakHyphen' and all(s == 'result' for s in stack):
                out.append('\u2011')
    walk(p)
    return ''.join(out)


def paragraphs(doc):
    body = doc.getElementsByTagNameNS(W, 'body')[0]
    found = []

    def walk(node):
        for c in el_children(node):
            if local(c) == 'p':
                found.append(c)
            elif local(c) not in ('sectPr', 'pPr'):
                walk(c)
    walk(body)
    return found


def zotero_fields(doc):
    """(instruction JSON, result text) of every ZOTERO_ITEM field, from the
    runs in document order, following w:instrText and w:delInstrText alike."""
    fields = []
    for p in doc.getElementsByTagNameNS(W, 'p'):
        # The field open at this point, {} when none is: an open one is never
        # empty, and a dict throughout lets a linter follow `cur` from one run
        # to the next, which it cannot through None.
        cur = {}
        for r in p.getElementsByTagNameNS(W, 'r'):
            deleted = any(local(a) == 'del' for a in ancestors(r))
            for c in el_children(r):
                name = local(c)
                if name == 'fldChar':
                    typ = c.getAttributeNS(W, 'fldCharType')
                    if typ == 'begin' and not cur:
                        cur = {'instr': '', 'text': '', 'phase': 'instr', 'deleted': deleted, 'depth': 1}
                    elif typ == 'begin':
                        cur['depth'] += 1
                    elif typ == 'separate' and cur and cur['depth'] == 1:
                        cur['phase'] = 'result'
                    elif typ == 'end' and cur:
                        cur['depth'] -= 1
                        if cur['depth'] == 0:
                            fields.append(cur)
                            cur = {}
                elif name in ('instrText', 'delInstrText') and cur and cur['phase'] == 'instr' and cur['depth'] == 1:
                    cur['instr'] += c.firstChild.data if c.firstChild else ''
                elif name in ('t', 'delText') and cur and cur['phase'] == 'result':
                    cur['text'] += c.firstChild.data if c.firstChild else ''
    out = []
    for f in fields:
        if 'ZOTERO_ITEM' not in f['instr']:
            continue
        j = f['instr']
        out.append({'json': json.loads(j[j.index('{'):j.rindex('}') + 1]), 'text': f['text'], 'deleted': f['deleted']})
    return out


def ancestors(node):
    a = node.parentNode
    while a is not None and a.nodeType == a.ELEMENT_NODE:
        yield a
        a = a.parentNode


async def main():
    ver = json.load(urllib.request.urlopen(f'http://127.0.0.1:{CDP}/json/version'))
    async with websockets.connect(ver['webSocketDebuggerUrl'], max_size=400 * 1024 * 1024) as bws:
        page = Page(bws)
        asyncio.create_task(page.pump())
        tid = (await page.call('Target.createTarget', {'url': 'about:blank'}))['result']['targetId']
        page.sid = (await page.call('Target.attachToTarget', {'targetId': tid, 'flatten': True}))['result']['sessionId']
        for m in ('Runtime.enable', 'Page.enable', 'Network.enable'):
            await page.call(m, session=page.sid)
        await page.call('Network.setCacheDisabled', {'cacheDisabled': True}, session=page.sid)
        await page.call('Emulation.setDeviceMetricsOverride', {'width': 1400, 'height': 900, 'deviceScaleFactor': 1, 'mobile': False}, session=page.sid)
        await page.call('Page.addScriptToEvaluateOnNewDocument', {'source': """
            try { Object.keys(localStorage).filter(k => k.startsWith('kvot-zf-')).forEach(k => localStorage.removeItem(k)); } catch (e) {}
            // Keep what the page downloads instead of saving it.
            window.__downloads = [];
            const origCreate = URL.createObjectURL;
            URL.createObjectURL = (blob) => { window.__downloads.push(blob); return origCreate(blob); };
            HTMLAnchorElement.prototype.click = function () {};
        """}, session=page.sid)
        await page.call('Page.navigate', {'url': URL}, session=page.sid)
        await asyncio.sleep(2.5)
        try:
            await run_checks(page)
            await check_stored_settings(page)
        finally:
            await page.call('Target.closeTarget', {'targetId': tid})


async def load(page, names):
    js = ('(async () => { const files = [];'
          + ''.join(f"files.push(new File([await (await fetch('{FIX}{n}')).arrayBuffer()], '{n}'));" for n in names)
          + ' await ZFPage.addFiles(files); return document.getElementById("zfStatus").textContent; })()')
    return await page.ev(js)


async def run_checks(page):
    check('the page loads without a script error', page.errors, [])
    check('the modules are there', await page.ev('[typeof ZFParse, typeof ZFMatch, typeof ZFZotero, typeof ZFDocx, typeof ZFPage].join()'),
          'object,object,object,object,object')
    check('Analyse waits for both files', await page.ev("document.getElementById('zfAnalyse').disabled"), True)
    # renderNav leaves the current page out of its own menu, so: the entry is
    # in site.js for every other page, and this page's menu lists the others.
    check('site.js lists the page for the other pages\' menus',
          await page.ev("fetch('./resources/js/site.js').then(r => r.text()).then(t => t.includes(\"href: './zoterify.html'\"))"), True)
    # (href$=: zoterify's own repository, which has no skbref page, links kvotab.se's)
    check('and this page\'s menu lists the others', await page.ev("!!document.querySelector('#menu a[href$=\"/skbref.html\"]')"), True)

    status = await load(page, ['fixture.docx'])
    check('the document is read', status, 'Now open your zotero.sqlite.')
    info = await page.ev("document.getElementById('zfDocInfo').textContent")
    check('its tracked changes are counted', '3 tracked changes already in it' in info, True)
    check('and its existing citations', 'Already coded: 1 Zotero citation, 1 EndNote citation.' in info, True)

    status = await load(page, ['fixture-wal.sqlite', 'fixture-wal.sqlite-wal'])
    check('the database opens (sql.js from cdnjs, integrity checked)', status, 'Press Analyse.')
    info = await page.ev("document.getElementById('zfDbInfo').textContent")
    check('the -wal file is replayed', '11 pages of recent changes replayed from the WAL file' in info, True)
    check('13 citable items, Stone from the -wal file among them', '13 citable items in My Library and Team references' in info, True)
    check('the scope list has both libraries and the live collections',
          await page.ev("[...document.getElementById('zfScope').options].map(o => o.textContent).join('|')"),
          'All libraries (13)|My Library (11)|Team references (2)|My Library / Thesis (1)|My Library / Thesis / Chapter 2 (2)|Team references / Site data (1)')

    await check_info(page)

    await page.ev('ZFPage.analyse()')
    st = await page.ev("JSON.stringify(ZFPage.getState().run.results.map((r, i) => [r.ref.label, ZFPage.statusOf(i), r.item ? r.item.key : null, !!r.entryConfirmed]))")
    rows = json.loads(st)
    print('      ', [f'{l}={s}' for l, s, _, _ in rows])
    got = {}
    for label, status, key, confirmed in rows:
        got.setdefault(label, (status, key, confirmed))
    want = {
        'Smith 2020': 'matched', 'Garcia & Lopez 2021': 'matched', 'Brown 2019': 'matched', 'Jones 2020': 'matched',
        'Zzyzx 1999': 'none', 'Öhman et al. 2014': 'matched', 'Lane 2014': 'matched', 'Bildtgård 2010': 'matched',
        'Stone et al. 2017': 'year', 'Nilsson 2015': 'ambiguous',
        'SKB R-13-25': 'matched', 'SKB R-19-01': 'matched',
    }
    for k, v in want.items():
        check(f'{k} is {v}', got.get(k, (None,))[0], v)
    check('the reference list settles the two Jones 2020 papers', got['Jones 2020'][1:], ('JONES20A', True))
    check('report numbers find their items, in the group library too', [got['SKB R-13-25'][1], got['SKB R-19-01'][1]], ['OHMAN014', 'BROWN019'])
    await page.ev("document.querySelector('[data-tab=\"linked\"]').click()")
    check('... and the page says it was by report number',
          await page.ev("[...document.querySelectorAll('#zfLinked tr')].filter(r => r.textContent.includes('SKB R-19-01')).map(r => r.textContent.includes('report number')).join()"), 'true')
    await page.ev("document.querySelector('[data-tab=\"review\"]').click()")
    labels = [r[0] for r in rows]
    check('the deleted "(Jones, 2018)" is not a citation', 'Jones 2018' in labels, False)
    check('the existing Zotero citation is not found again', labels.count('Lane 2014'), 1)
    check('the EndNote citation is found in its field result', labels.count('Brown 2019') >= 4, True)
    check('the footnote citation is found', await page.ev("ZFPage.getState().run.parsed.groups.some(g => g.story === 'footnote' && g.text === '(Smith, 2020)')"), True)
    check('the table citation is found', await page.ev("ZFPage.getState().run.parsed.groups.some(g => ZFPage.getState().run.shown[g.para].startsWith('In a table'))"), True)
    check('one uncited entry', await page.ev("JSON.stringify(ZFPage.getState().run.uncited.map(e => e.text))"), json.dumps(['Uncited U, 2001. Never cited anywhere. Nowhere Press.']))
    check('the review tab shows the choice, the year and the not found',
          await page.ev("[...document.querySelectorAll('#zfReview .zf-item')].map(e => e.className.replace('zf-item ', '')).join()"), 'amb,sug,none')
    check('the choice offers both Nilsson papers',
          await page.ev("document.querySelectorAll('#zfReview .zf-item.amb .zf-cands li').length"), 2)
    check('the context shows the citation marked',
          await page.ev("document.querySelector('#zfReview .zf-item.amb mark').textContent"), '(Nilsson, 2015)')

    # --- decisions --------------------------------------------------------
    # Choose Nilsson 2015 B, confirm the Stone year, and search for nothing
    # useful on Zzyzx.
    await page.ev("[...document.querySelectorAll('#zfReview .zf-item.amb button[data-on-click=\"zf:choose\"]')].find(b => b.closest('li').textContent.includes('erosion rates')).click()")
    await page.ev("document.querySelector('#zfReview .zf-item.sug button[data-on-click=\"zf:choose\"]').click()")
    await page.ev("(() => { const i = document.querySelector('#zfReview .zf-item.none input'); i.value = 'jones copper'; i.dispatchEvent(new Event('input', { bubbles: true })); })()")
    check('searching the library finds by author and title words',
          await page.ev("document.querySelector('#zfReview .zf-item.none .zf-cands li').textContent.includes('Copper corrosion')"), True)
    check('after deciding, only the unmatched is left to review',
          await page.ev("[...document.querySelectorAll('#zfReview .zf-item')].map(e => e.className.replace('zf-item ', '')).join()"), 'none')
    check('the tab count says 1', await page.ev("document.querySelector('[data-tab=\"review\"] .zf-count').textContent"), '1')

    # --- save -------------------------------------------------------------
    check('both comment options are on by default',
          await page.ev("[document.getElementById('zfComment').checked, document.getElementById('zfSummaryComment').checked]"), [True, True])
    # The first save is the plain one; the comments are checked on their own below.
    await page.ev("(() => { for (const id of ['zfComment', 'zfSummaryComment']) { const b = document.getElementById(id); b.checked = false; b.dispatchEvent(new Event('change', { bubbles: true })); } })()")
    await page.ev('ZFPage.save()')
    status = await page.ev("document.getElementById('zfStatus').textContent")
    print('      ', status)
    check('the save reports what it wrote', status.startswith('Saved fixture_zotero.docx:'), True)
    report = await page.ev("document.getElementById('zfSaveReport').textContent")
    check('the footnote-reference case is refused with its reason', 'the text contains a footnote reference' in report, True)
    check('the half-resolved parenthesis is left as text', 'not every reference in it is resolved yet' in report, True)
    check('no script errors while working', page.errors, [])

    saved = await saved_bytes(page)
    with open(os.path.join(HERE, 'fixtures', 'fixture.docx'), 'rb') as f:
        original = f.read()
    check_document(original, saved)

    # --- the report ---------------------------------------------------------
    await page.ev("document.getElementById('zfExport').click()")
    csv = await page.ev("window.__downloads[window.__downloads.length - 1].text()")
    check('the report is CSV with a header', csv.lstrip('\ufeff').startswith('"where","citation","reference","state","zotero key","zotero item","reference list entry"'), True)
    check('with every reference and where it stands', '"¶ 12","(Zzyzx, 1999)","Zzyzx 1999","not found"' in csv, True)
    check('and the entries nothing cites', '"uncited entry","","","Uncited U, 2001.' in csv, True)

    # --- saving with comments ----------------------------------------------
    await page.ev("(() => { for (const id of ['zfComment', 'zfSummaryComment']) { const b = document.getElementById(id); b.checked = true; b.dispatchEvent(new Event('change', { bubbles: true })); } })()")
    # A level and a place to look chosen after Analyse take effect at the next
    # one: the summary names those this analysis used (check_comments).
    set_level_scope = ("(() => { const l = document.getElementById('zfLevel'); l.value = '%s'; l.dispatchEvent(new Event('change', { bubbles: true }));"
                       " const s = document.getElementById('zfScope'); s.value = '%s'; s.dispatchEvent(new Event('change', { bubbles: true })); })()")
    await page.ev(set_level_scope % ('2', 'lib:2'))
    await page.ev('ZFPage.save()')
    status = await page.ev("document.getElementById('zfStatus').textContent")
    print('      ', status)
    check('the save says the places left as text have comments, and there is a summary',
          ['3 places left as text, each with a comment' in status, 'a summary comment at the start' in status], [True, True])
    commented = await saved_bytes(page)
    check_comments(original, saved, commented)
    await page.ev(set_level_scope % ('1', ''))
    await page.ev("(() => { for (const id of ['zfComment', 'zfSummaryComment']) { const b = document.getElementById(id); b.checked = false; b.dispatchEvent(new Event('change', { bubbles: true })); } })()")

    # A document with no comments part yet: the writer makes one.
    await check_new_comments_part(page)

    # --- saving without Track Changes -------------------------------------
    await page.ev("(() => { for (const id of ['zfTrack', 'zfKeepTracking']) { const b = document.getElementById(id); b.checked = false; b.dispatchEvent(new Event('change', { bubbles: true })); } })()")
    await page.ev('ZFPage.save()')
    plain = zipfile.ZipFile(io.BytesIO(await saved_bytes(page)))
    doc_p = minidom.parseString(plain.read('word/document.xml'))
    check('without Track Changes: no revision by the page', [e for e in doc_p.getElementsByTagNameNS(W, '*') if local(e) in ('ins', 'del') and e.getAttributeNS(W, 'author') == 'Zoterify'], [])
    check('Alice\'s revisions are still there', len([e for e in doc_p.getElementsByTagNameNS(W, '*') if local(e) in ('ins', 'del', 'rPrChange') and e.getAttributeNS(W, 'author') == 'Alice']) >= 3, True)
    check('the same fields are written', sorted(f['text'] for f in zotero_fields(doc_p) if not f['deleted']),
          sorted(f['text'] for f in zotero_fields(minidom.parseString(zipfile.ZipFile(io.BytesIO(saved)).read('word/document.xml'))) if not f['deleted']))
    check('the old EndNote field is gone, not struck through', 'EN.CITE' in plain.read('word/document.xml').decode(), False)
    check('the text reads the same', all(visible_text(a) == visible_text(b) for a, b in zip(paragraphs(minidom.parseString(zipfile.ZipFile(io.BytesIO(original)).read('word/document.xml'))), paragraphs(doc_p))), True)
    check('Track Changes is not switched on', b'trackRevisions' in plain.read('word/settings.xml'), False)
    check('no people.xml without revisions', 'word/people.xml' in plain.namelist(), False)

    # Last, as they analyse again and so clear the choices made above.
    await check_names(page)
    await check_names_from_list(page)
    await check_failed_open(page)
    await check_file_inputs(page)
    check('no script errors at the end', page.errors, [])


async def check_info(page):
    """The (i) beside each section, setting and tab (resources/js/kvot-info.js):
    every slot has a topic and every Help link a target; each (i) opens its
    own topic, and the ×, the same (i) and Escape close it; a list of
    choices marks the current setting; the panel sits between the header and
    the footer; "Read more in Help" leads to the paragraph; and the tooltips
    the (i) replaced are gone."""
    with open(os.path.join(HERE, '..', '..', 'zoterify.html'), encoding='utf-8') as f:
        static = f.read().count('data-info-key="')
    audit = await page.ev('KvotInfo.audit()')
    print('      ', audit)
    check('every (i) slot has a topic', audit['noTopic'], [])
    check('every topic has a title, and its Help link a target in the page', audit['brokenMore'], [])
    check(f'an (i) in every slot, at least the {static} of the markup', [audit['buttons'] >= static, audit['buttons'] == audit['slots']], [True, True])
    # A section heading's (i) is in the slot before its <details>, not in the
    # summary: Chrome reports every control inside a <summary>.
    check('no (i) slot is inside a <summary>', audit.get('inSummary'), [])
    check('nor any other control inside a <summary>', await page.ev(NO_CONTROL_IN_SUMMARY), '')
    check('each heading\'s (i) is centred on its line, at its end', await page.ev(HEADING_I_OFF % '.kvot-info-sec'), '')
    # (Not the full window's buttons at the tabs' ends, kvot-fullwin.js: their
    # title names an icon, as the footer's own switch has one.)
    check('no tooltip is left on the tool: the (i) holds that text',
          await page.ev("[...document.querySelectorAll('#zf [title]')].filter(e => !e.closest('.kvot-fullwin, .kvot-fullwin-home')).length"), 0)

    sections = "JSON.stringify([...document.querySelectorAll('details.zf-sec')].map(d => d.open))"
    folded = await page.ev(sections)
    rows = json.loads(await page.ev("""JSON.stringify([...document.querySelectorAll('.kvot-info-slot .info-btn')].map((b) => {
        b.click();
        const p = document.querySelector('.info-panel');
        const title = p ? p.querySelector('.info-panel-title').textContent : '';
        const body = p ? p.querySelector('.info-panel-body').textContent : '';
        const row = [b.dataset.info, title, b.getAttribute('aria-label') === `About ${title}`, b.getAttribute('aria-expanded') === 'true',
                     body.trim().length > 40, !/[*][*]|`/.test(body)];
        if (p) p.querySelector('.info-panel-close').click();
        return row.concat([!document.querySelector('.info-panel'), b.getAttribute('aria-expanded') === 'false']);
    }))"""))
    check(f'each of the {len(rows)} (i)s opens its own topic, named as its label says, with no stray markup, and the × closes it',
          [r for r in rows if not (r[1] and all(r[2:]))], [])
    check('... and no section folded or unfolded on the way', await page.ev(sections), folded)

    # A real click on the (i) of a section heading, then the same (i), then Escape.
    async def click_at(xy):
        for t in ('mousePressed', 'mouseReleased'):
            await page.call('Input.dispatchMouseEvent', {'type': t, 'x': xy[0], 'y': xy[1], 'button': 'left', 'clickCount': 1}, session=page.sid)
    xy = json.loads(await page.ev("""(() => { const b = document.querySelector('[data-info="sec:match"]'); b.scrollIntoView({ block: 'center' });
        const r = b.getBoundingClientRect(); return JSON.stringify([r.left + r.width / 2, r.top + r.height / 2]); })()"""))
    await click_at(xy)
    check('a click on the (i) of a section heading opens its topic, and the section stays open',
          await page.ev("[KvotInfo.current(), document.querySelector('.info-panel .info-panel-title').textContent, document.getElementById('sec-match').open]"),
          ['sec:match', 'Matching', True])
    await click_at(xy)
    check('the same (i) closes it', await page.ev("[!!document.querySelector('.info-panel'), document.getElementById('sec-match').open]"), [False, True])
    await click_at(xy)
    try:
        for t in ('keyDown', 'keyUp'):
            await asyncio.wait_for(page.call('Input.dispatchKeyEvent', {'type': t, 'key': 'Escape', 'code': 'Escape', 'windowsVirtualKeyCode': 27}, session=page.sid), 15)
        closed = await asyncio.wait_for(page.ev("!document.querySelector('.info-panel') && document.activeElement === document.querySelector('[data-info=\"sec:match\"]')"), 15)
    except asyncio.TimeoutError:
        closed = 'Chrome did not answer the Escape'
    check('Escape closes it, and the focus goes back to its (i)', closed, True)

    # Function topics follow the settings.
    current = "[...document.querySelectorAll('.info-panel .info-choices dt.is-current')].map(d => d.textContent)"
    level = "(() => { const s = document.getElementById('zfLevel'); s.value = '%d'; s.dispatchEvent(new Event('change', { bubbles: true })); })()"
    await page.ev("KvotInfo.open('set:level')")
    before = await page.ev(current)
    await page.ev(level % 2)
    after = await page.ev(current)
    await page.ev(level % 1)
    check('a list of choices marks the current setting, and follows it while open', [before, after], [['Balanced'], ['Strict']])
    check('the thresholds shown are the matcher\'s',
          await page.ev("[...document.querySelectorAll('.info-panel .info-facts dt')].slice(0, 3).map(d => `${d.textContent}: ${d.nextElementSibling.textContent}`).join('|')"),
          await page.ev("Object.entries(ZFMatch.LEVELS).map(([k, v]) => `${k[0].toUpperCase()}${k.slice(1)}: fit ${v.name.toFixed(2)} · ahead ${v.margin.toFixed(2)}`).join('|')"))
    await page.ev("KvotInfo.open('set:scope')")
    check('the scope topic says what is chosen', await page.ev("document.querySelector('.info-panel .info-facts dd').textContent"), 'All libraries (13)')
    check('the panel sits between the header and the footer, at the right-hand edge',
          await page.ev("""(() => { const panel = document.querySelector('.info-panel');
              panel.getAnimations().forEach((a) => a.finish());   // it slides in from 24px to the right
              const p = panel.getBoundingClientRect();
              return [p.top - document.querySelector('header').getBoundingClientRect().bottom,
                      document.querySelector('footer').getBoundingClientRect().top - p.bottom, innerWidth - p.right].map(Math.round).map(Math.abs); })()"""),
          [0, 0, 0])

    await page.ev("KvotInfo.open('set:comment')")
    await page.ev("document.querySelector('.info-panel .info-panel-more').click()")
    check('"Read more in Help" closes the panel, shows the Help and scrolls to the paragraph',
          await page.ev("""(() => { const pane = document.querySelector('.zf-pane[data-pane="help"]');
              const a = pane.getBoundingClientRect(), b = document.getElementById('help-comments').getBoundingClientRect();
              return [!document.querySelector('.info-panel'), !pane.hidden, pane.scrollTop > 0, b.top >= a.top - 1 && b.top < a.bottom]; })()"""),
          [True, True, True, True])
    await page.ev("document.querySelector('[data-tab=\"review\"]').click()")
    check('no script errors from the (i)s', page.errors, [])


def field_runs(p):
    """Each outermost field of a paragraph, from runs not deleted: its
    instruction, its result runs as (text, names of the w:rPr children), and
    the JSON of a Zotero citation ({} for any other field)."""
    out, cur = [], {}    # the open field, {} when none is: see zotero_fields
    for r in p.getElementsByTagNameNS(W, 'r'):
        if any(local(a) == 'del' for a in ancestors(r)):
            continue
        for c in el_children(r):
            if local(c) == 'fldChar':
                typ = c.getAttributeNS(W, 'fldCharType')
                if typ == 'begin' and not cur:
                    cur = {'instr': '', 'runs': [], 'phase': 'instr', 'depth': 1}
                elif typ == 'begin':
                    cur['depth'] += 1
                elif typ == 'separate' and cur and cur['depth'] == 1:
                    cur['phase'] = 'result'
                elif typ == 'end' and cur:
                    cur['depth'] -= 1
                    if not cur['depth']:
                        out.append(cur)
                        cur = {}
            elif local(c) == 'instrText' and cur and cur['phase'] == 'instr' and cur['depth'] == 1:
                cur['instr'] += c.firstChild.data if c.firstChild else ''
        texts = [c for c in el_children(r) if local(c) == 't']
        if cur and cur['phase'] == 'result' and texts:
            props = [c for c in el_children(r) if local(c) == 'rPr']
            cur['runs'].append((''.join(t.firstChild.data for t in texts if t.firstChild), [local(x) for x in el_children(props[0])] if props else []))
    for f in out:
        j = f['instr']
        f['json'] = json.loads(j[j.index('{'):j.rindex('}') + 1]) if 'ZOTERO_ITEM' in j else {}
    return out


async def check_names(page):
    """The list of abbreviated names: paragraph 19 of the fixture, with
    "Data report: SKB R-19-01" listed, and Track Changes on again."""
    js_set = "(() => { const b = document.getElementById('zfNames'); b.value = %s; for (const t of ['input', 'change']) b.dispatchEvent(new Event(t, { bubbles: true })); })()"
    await page.ev(js_set % json.dumps('Data report: SKB R-19-01\nno colon here'))
    check('the list is read as it is typed, with the line it cannot read',
          await page.ev("[...document.querySelectorAll('#zfNamesInfo li')].map(l => l.textContent)"),
          ['Line 2: there is no colon between the name and what it refers to.', 'Data report → report number R-19-01'])
    await page.ev(js_set % json.dumps('Data report: SKB R-19-01'))
    await page.ev("(() => { for (const id of ['zfTrack', 'zfKeepTracking', 'zfSummaryComment']) { const b = document.getElementById(id); b.checked = true; b.dispatchEvent(new Event('change', { bubbles: true })); } })()")
    check('the bold option is on by default', await page.ev("document.getElementById('zfBoldNames').checked"), True)
    await page.ev('ZFPage.analyse()')
    rows = json.loads(await page.ev("JSON.stringify(ZFPage.getState().run.results.map((r, i) => [r.ref.label, ZFPage.statusOf(i), r.item ? r.item.key : null, ZFPage.getState().run.parsed.groups[r.ref.group].text]).filter(r => r[0] === 'Data report'))"))
    check('the name, twice in running text and once in a parenthesis, is matched by its report number',
          rows, [['Data report', 'matched', 'BROWN019', 'Data report'], ['Data report', 'matched', 'BROWN019', 'Data report'],
                 ['Data report', 'matched', 'BROWN019', '(Data report, Section 3)']])
    check('"All citations" says which were not in bold',
          await page.ev("[...document.querySelectorAll('#zfAll tr')].filter(r => r.textContent.includes('not in bold')).length"), 2)
    check('"Resolved" too', await page.ev("[...document.querySelectorAll('#zfLinked tr')].find(r => r.textContent.includes('Data report')).querySelector('.zf-kind').textContent"),
          'abbreviated name · 2 of 3 not in bold')
    await page.ev('ZFPage.save()')
    z = zipfile.ZipFile(io.BytesIO(await saved_bytes(page)))
    if os.environ.get('ZF_KEEP'):
        with open(os.environ['ZF_KEEP'].replace('.docx', '-names.docx'), 'wb') as f:
            f.write(z.fp.getvalue())
    doc = minidom.parseString(z.read('word/document.xml'))
    ps = paragraphs(doc)
    fields = field_runs(ps[19])
    check('three fields, and "the data report" in lower case left as prose',
          [''.join(t for t, _ in f['runs']) for f in fields], ['Data report', 'Data report', '(Data report, Section 3)'])
    check('each keeps its text: Zotero is told not to update it', [f['json']['properties'].get('dontUpdate') for f in fields], [True, True, True])
    check('... and each cites the report numbered R-19-01, the parenthesis with its section',
          [[(ci['uris'][0].rsplit('/', 1)[1], ci.get('locator'), ci.get('label')) for ci in f['json']['citationItems']] for f in fields],
          [[('BROWN019', None, None)], [('BROWN019', None, None)], [('BROWN019', '3', 'section')]])
    check('the name not in bold is made bold, w:b where the schema puts it', fields[0]['runs'], [('Data report', ['rFonts', 'b', 'lang'])])
    check('the name in bold stays so', fields[1]['runs'], [('Data report', ['b'])])
    check('in the parenthesis only the name is made bold', fields[2]['runs'], [('(', []), ('Data report', ['b']), (', Section 3)', [])])
    others = [f for k, p in enumerate(ps) if k != 19 for f in field_runs(p)]
    check('other citations are left for Zotero to format', [f for f in others if f['json'].get('properties', {}).get('dontUpdate')], [])
    original = paragraphs(minidom.parseString(zipfile.ZipFile(os.path.join(HERE, 'fixtures', 'fixture.docx')).read('word/document.xml')))[19]
    check('accepting or rejecting the changes gives the text as it was',
          [visible_text(ps[19]), visible_text(ps[19], reject_author='Zoterify')], [visible_text(original)] * 2)
    summary = [line for lines in comment_texts(z.read('word/comments.xml'), 'Zoterify').values() for line in lines if line.startswith('By abbreviated name')]
    check('the summary counts them, and the names that were not in bold',
          summary, ['By abbreviated name: 3 citations, each keeping the name as its text, which Zotero leaves as it is; 2 names were not in bold and now are.'])


async def check_names_from_list(page):
    """A document with its own "References with abbreviated names": the
    names not yet in the list are offered, and added with their report
    number or, without one, their title and year."""
    texts = ['The Data report and the Climate report agree (SKB 2011).', 'References', 'References with abbreviated names',
             'Data report, 2019. Groundwater flow at Forsmark. SKB R-19-01, Svensk Kärnbränslehantering AB.',
             'Climate report, 2014. Hydrogeological modelling of SFR. Svensk Kärnbränslehantering AB.',
             'Other references', 'SKB, 2011. A report of that year. Svensk Kärnbränslehantering AB.']
    body = ''.join(f'<w:p><w:r><w:t xml:space="preserve">{t}</w:t></w:r></w:p>' for t in texts)
    parts = {
        '[Content_Types].xml': '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\r\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
                               '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>'
                               '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>',
        '_rels/.rels': '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\r\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
                       '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>',
        'word/document.xml': f'<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\r\n<w:document xmlns:w="{W}"><w:body>{body}<w:sectPr/></w:body></w:document>',
    }
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, 'w', zipfile.ZIP_DEFLATED) as z:
        for name, text in parts.items():
            z.writestr(name, text)
    b64 = base64.b64encode(buf.getvalue()).decode()
    await page.ev(f"ZFPage.addFiles([new File([Uint8Array.from(atob('{b64}'), (c) => c.charCodeAt(0))], 'names.docx')])")
    await page.ev('ZFPage.analyse()')
    check('the names of the reference list not yet listed are offered', await page.ev("document.getElementById('zfNamesAdd').textContent"),
          'The reference list has 1 abbreviated name not in this list: Climate report. Add it')
    await page.ev("document.querySelector('#zfNamesAdd button').click()")
    check('... and added, by its title and year for want of a report number',
          [await page.ev("document.getElementById('zfNames').value"), await page.ev("document.getElementById('zfNamesAdd').hidden")],
          ['Data report: SKB R-19-01\nClimate report: Hydrogeological modelling of SFR 2014\n', True])
    await page.ev('ZFPage.analyse()')
    rows = json.loads(await page.ev("JSON.stringify(ZFPage.getState().run.results.map((r, i) => [r.ref.label, ZFPage.statusOf(i), r.item ? r.item.key : null]))"))
    check('both names are then citations, the second found by its title words',
          [r for r in rows if r[0] in ('Data report', 'Climate report')], [['Data report', 'matched', 'BROWN019'], ['Climate report', 'matched', 'OHMAN014']])


async def check_failed_open(page):
    """A file that is not a database: the list of where to look is again the
    one the page starts with, as no library is open, and a save of the
    analysis made before names the database that analysis used."""
    js = ("(async () => { await ZFPage.addFiles([new File([new TextEncoder().encode('not a database at all')], 'broken.sqlite')]);"
          " const s = document.getElementById('zfScope');"
          " return JSON.stringify([document.getElementById('zfStatus').textContent, [...s.options].map(o => o.textContent), s.disabled]); })()")
    status, options, disabled = json.loads(await page.ev(js))
    check('a file that is not SQLite is refused with the reason', status.startswith('broken.sqlite: This is not an SQLite database.'), True)
    check('... and the list of where to look is the one the page starts with', [options, disabled], [['All libraries'], True])
    await page.ev('ZFPage.save()')
    z = zipfile.ZipFile(io.BytesIO(await saved_bytes(page)))
    first = [lines[0] for lines in comment_texts(z.read('word/comments.xml'), 'Zoterify').values() if lines and lines[0].startswith('Zoterify, ')]
    check('a save of the analysis made before names the database that analysis used',
          [re.sub(r'^Zoterify, [\d-]+ [\d:]+: ', '', line) for line in first],
          ['this document was matched against fixture-wal.sqlite (All libraries (13)), with balanced matching.'])


async def check_file_inputs(page):
    """The two file fields, which every other check here goes around: what is
    chosen in them is read, the database with its -wal from one choice, and
    each is emptied after, so that the same file can be chosen again."""
    await page.call('DOM.enable', session=page.sid)

    async def choose(selector, names, done):
        doc = await page.call('DOM.getDocument', {'depth': 0}, session=page.sid)
        node = await page.call('DOM.querySelector', {'nodeId': doc['result']['root']['nodeId'], 'selector': selector}, session=page.sid)
        await page.call('DOM.setFileInputFiles', {'nodeId': node['result']['nodeId'],
                                                  'files': [os.path.join(HERE, 'fixtures', n) for n in names]}, session=page.sid)
        for _ in range(150):
            if await page.ev(done):
                break
            await asyncio.sleep(0.2)
        return await page.ev(f"document.querySelector('{selector}').value")

    left = await choose('#zfDbFile', ['fixture-wal.sqlite', 'fixture-wal.sqlite-wal'],
                        "document.getElementById('zfStatus').textContent === 'Press Analyse.'")
    check('the database field opens the database and its -wal',
          [await page.ev("document.getElementById('zfStatus').textContent"),
           '11 pages of recent changes replayed from the WAL file' in await page.ev("document.getElementById('zfDbInfo').textContent"),
           await page.ev("document.getElementById('zfScope').options[0].textContent")],
          ['Press Analyse.', True, 'All libraries (13)'])
    check('... and the field is emptied after', left, '')
    await page.ev('window.__docBefore = ZFPage.getState().doc')
    left = await choose('#zfDocFile', ['fixture.docx'],
                        "ZFPage.getState().doc !== window.__docBefore && document.getElementById('zfStatus').textContent === 'Press Analyse.'")
    check('the document field reads the document', await page.ev(
        "ZFPage.getState().doc !== window.__docBefore && ZFPage.getState().doc.name === 'fixture.docx'"), True)
    check('... and that field is emptied after too', left, '')


async def check_stored_settings(page):
    """Settings remembered in the browser: an "off" stored before the comment
    options were on by default is the old default and is ignored; one stored
    since is a choice and is kept. A second tab, without the clearing script,
    on the same connection."""
    main_sid = page.sid
    tid = (await page.call('Target.createTarget', {'url': 'about:blank'}))['result']['targetId']
    page.sid = (await page.call('Target.attachToTarget', {'targetId': tid, 'flatten': True}))['result']['sessionId']
    await page.call('Runtime.enable', session=page.sid)
    read = ("JSON.stringify(['zfComment', 'zfSummaryComment', 'zfAuthor', 'zfNames', 'zfBoldNames']"
            ".map(id => { const e = document.getElementById(id); return e.type === 'checkbox' ? e.checked : e.value; }))")
    try:
        for stored, want, label in [
            ({'author': 'Old Author', 'comment': False, 'summary': False}, [True, True, 'Old Author', '', True],
             'settings stored before: the comment options come on, the author is kept'),
            ({'v': 2, 'author': 'New Author', 'comment': False, 'summary': True, 'names': 'Data report: SKB R-19-01', 'boldNames': False},
             [False, True, 'New Author', 'Data report: SKB R-19-01', False],
             'settings stored since: the choices are kept, the list of abbreviated names with them'),
        ]:
            await page.call('Page.navigate', {'url': URL}, session=page.sid)
            await asyncio.sleep(1.5)
            await page.ev(f"localStorage.setItem('kvot-zf-v2', {json.dumps(json.dumps(stored))})")
            await page.call('Page.reload', {'ignoreCache': True}, session=page.sid)
            await asyncio.sleep(2)
            check(label, json.loads(await page.ev(read)), want)
    finally:
        await page.ev("localStorage.removeItem('kvot-zf-v2')")
        await page.call('Target.closeTarget', {'targetId': tid})
        page.sid = main_sid


async def saved_bytes(page):
    b64 = await page.ev("(async () => { const b = ZFPage.getState().lastSaved; let s = ''; for (let i = 0; i < b.length; i += 32768) s += String.fromCharCode.apply(null, b.subarray(i, i + 32768)); return btoa(s); })()")
    return base64.b64decode(b64)


def ranged_text(p, cid):
    """The w:t text between a comment's range marks in one paragraph."""
    out, on = [], False
    for e in p.getElementsByTagNameNS(W, '*'):
        name = local(e)
        if name == 'commentRangeStart' and e.getAttributeNS(W, 'id') == cid:
            on = True
        elif name == 'commentRangeEnd' and e.getAttributeNS(W, 'id') == cid:
            on = False
        elif name == 't' and on:
            out.append(e.firstChild.data if e.firstChild else '')
    return ''.join(out)


def comment_texts(comments_xml, author):
    doc = minidom.parseString(comments_xml)
    out = {}
    for c in doc.getElementsByTagNameNS(W, 'comment'):
        if c.getAttributeNS(W, 'author') != author:
            continue
        out[c.getAttributeNS(W, 'id')] = ['' .join(t.firstChild.data for t in p.getElementsByTagNameNS(W, 't') if t.firstChild)
                                          for p in c.getElementsByTagNameNS(W, 'p')]
    return out


def check_comments(original, first_save, saved):
    """The save with a comment on each citation left as text and a summary."""
    zo = zipfile.ZipFile(io.BytesIO(original))
    zs = zipfile.ZipFile(io.BytesIO(saved))
    if os.environ.get('ZF_KEEP'):
        with open(os.environ['ZF_KEEP'].replace('.docx', '-comments.docx'), 'wb') as f:
            f.write(saved)
    check('with comments: the parts are the same, comments.xml already being one', sorted(set(zs.namelist()) - set(zo.namelist())), ['word/people.xml'])
    texts = comment_texts(zs.read('word/comments.xml'), 'Zoterify')
    check('Bob\'s comment is still there', [c.getAttributeNS(W, 'author') for c in minidom.parseString(zs.read('word/comments.xml')).getElementsByTagNameNS(W, 'comment')][0], 'Bob')
    check('four comments by the page: three citations and the summary', len(texts), 4)
    check('their ids are new: above every id the document had', all(int(i) > 57 for i in texts), True)
    doc_s = minidom.parseString(zs.read('word/document.xml'))
    fn_s = minidom.parseString(zs.read('word/footnotes.xml'))
    marks = {}
    for part in (doc_s, fn_s):
        for e in part.getElementsByTagNameNS(W, '*'):
            if local(e) in ('commentRangeStart', 'commentRangeEnd', 'commentReference') and e.getAttributeNS(W, 'id') in texts:
                marks.setdefault(e.getAttributeNS(W, 'id'), []).append(local(e))
    check('each has its range start, range end and reference, in that order',
          sorted(marks.values()), [['commentRangeStart', 'commentRangeEnd', 'commentReference']] * 4)
    ps = paragraphs(doc_s)
    anchored = {}
    for cid in texts:
        for k, p in enumerate(ps):
            if any(e.getAttributeNS(W, 'id') == cid for e in p.getElementsByTagNameNS(W, 'commentRangeStart')):
                anchored[cid] = (k, ranged_text(p, cid))
    by_text = {t: texts[cid] for cid, (k, t) in anchored.items()}
    check('the comments cover exactly the citations left as text, and the summary sits at the start',
          sorted((k, t) for k, t in anchored.values()), [(0, ''), (8, '(Smith, 2020)'), (11, '(Zzyzx, 1999)'), (12, '(Smith, 2020; Zzyzx, 1999)')])
    check('the unmatched citation: why', by_text['(Zzyzx, 1999)'],
          ['Zoterify read this as an in-text citation but left it as text.', 'Zzyzx 1999: not found in the Zotero library.'])
    check('the half-resolved one: which reference, and that the other was matched', by_text['(Smith, 2020; Zzyzx, 1999)'],
          ['Zoterify read this as an in-text citation but left it as text.', 'Zzyzx 1999: not found in the Zotero library.',
           'The other reference in it was matched; a citation is converted only when all its references are.'])
    check('the refused one: matched, but the text holds a footnote reference', by_text['(Smith, 2020)'],
          ['Zoterify matched this citation to the Zotero library but could not convert it: the text contains a footnote reference.'])
    summary = by_text['']
    print('       summary:', summary)
    check('the summary names the database, the libraries and the level the analysis used, not those chosen since',
          re.sub(r'^Zoterify, \d{4}-\d\d-\d\d \d\d:\d\d: ', '', summary[0]),
          'this document was matched against fixture-wal.sqlite (All libraries (13)), with balanced matching.')
    check('the summary says what was found and converted',
          [summary[1], summary[2]], ['Found: 24 references in 21 in-text citations.', 'Converted: 20 references in 18 Zotero citations, each a tracked change by Zoterify.'])
    check('... what was left as text and why',
          summary[3], 'Left as text: 3 citations (2 with a reference not found in the library, 1 that could not be replaced safely); each has a comment saying why.')
    check('... the Zotero citation left as it was, and the entry nothing cites',
          [summary[4], summary[5]], ['Left as they were: 1 Zotero citation already in the document.',
                                     'Reference list: 8 entries; 1 entry is cited nowhere: Uncited U, 2001. Never cited anywhere. Nowhere Press.'])
    ps_o = paragraphs(minidom.parseString(zo.read('word/document.xml')))
    check('comments change no text: rejecting the page\'s changes still gives the original',
          all(visible_text(ps_, reject_author='Zoterify') == visible_text(po) for po, ps_ in zip(ps_o, ps)), True)
    first = minidom.parseString(zipfile.ZipFile(io.BytesIO(first_save)).read('word/document.xml'))
    check('and the same Zotero fields are written as without comments',
          sorted(f['text'] for f in zotero_fields(doc_s) if not f['deleted']), sorted(f['text'] for f in zotero_fields(first) if not f['deleted']))
    check('no comment mark is inside a tracked change', all(local(r.parentNode.parentNode) == 'p' for r in doc_s.getElementsByTagNameNS(W, 'commentReference')), True)


async def check_new_comments_part(page):
    body = ('<w:p><w:r><w:t xml:space="preserve">A title</w:t></w:r></w:p>'
            '<w:p><w:r><w:t xml:space="preserve">Nobody cited (Nobody, 1999) here.</w:t></w:r>'
            '<w:r><w:footnoteReference w:id="1"/></w:r><w:r><w:t xml:space="preserve"> And on.</w:t></w:r></w:p>')
    notes = ('<w:footnote w:type="separator" w:id="-1"><w:p><w:r><w:separator/></w:r></w:p></w:footnote>'
             '<w:footnote w:type="continuationSeparator" w:id="0"><w:p><w:r><w:continuationSeparator/></w:r></w:p></w:footnote>'
             '<w:footnote w:id="1"><w:p><w:r><w:footnoteRef/></w:r><w:r><w:t xml:space="preserve"> A note (Nobody, 2000).</w:t></w:r></w:p></w:footnote>')
    parts = {
        '[Content_Types].xml': '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\r\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
                               '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>'
                               '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>'
                               '<Override PartName="/word/footnotes.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footnotes+xml"/></Types>',
        '_rels/.rels': '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\r\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
                       '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>',
        'word/document.xml': f'<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\r\n<w:document xmlns:w="{W}"><w:body>{body}<w:sectPr/></w:body></w:document>',
        'word/_rels/document.xml.rels': '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\r\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
                                        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footnotes" Target="footnotes.xml"/></Relationships>',
        'word/footnotes.xml': f'<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\r\n<w:footnotes xmlns:w="{W}">{notes}</w:footnotes>',
    }
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, 'w', zipfile.ZIP_DEFLATED) as z:
        for name, text in parts.items():
            z.writestr(name, text)
    b64 = base64.b64encode(buf.getvalue()).decode()
    out = await page.ev(f"""(async () => {{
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
    z = zipfile.ZipFile(io.BytesIO(base64.b64decode(res['bytes'])))
    check('a document without comments: both citations are commented and the summary made', [res['commented'], res['summarised']], [[True, True], True])
    check('comments.xml is made, with people.xml',
          sorted(set(z.namelist()) - set(parts)), ['word/comments.xml', 'word/people.xml'])
    check('it has its content type', '<Override PartName="/word/comments.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.comments+xml"/>' in z.read('[Content_Types].xml').decode(), True)
    check('and its relationship', 'relationships/comments" Target="comments.xml"' in z.read('word/_rels/document.xml.rels').decode(), True)
    cm = minidom.parseString(z.read('word/comments.xml'))
    check('the comments, with author, initials and one paragraph per line',
          [(c.getAttributeNS(W, 'author'), c.getAttributeNS(W, 'initials'), [''.join(t.firstChild.data for t in p.getElementsByTagNameNS(W, 't')) for p in c.getElementsByTagNameNS(W, 'p')])
           for c in cm.getElementsByTagNameNS(W, 'comment')],
          [('Test Person', 'TP', ['First line.', 'Second line.']),
           ('Test Person', 'TP', ['In the footnote marked here, at “(Nobody, 2000)”:', 'First line.', 'Second line.']), ('Test Person', 'TP', ['A summary.'])])
    doc = minidom.parseString(z.read('word/document.xml'))
    ps = paragraphs(doc)
    ids = [c.getAttributeNS(W, 'id') for c in cm.getElementsByTagNameNS(W, 'comment')]
    check('the citation comment covers the parenthesis; the summary is at the start of the first paragraph',
          [ranged_text(ps[1], ids[0]), [local(c) for c in el_children(ps[0])][:3]], ['(Nobody, 1999)', ['commentRangeStart', 'commentRangeEnd', 'r']])
    note_mark = [c for c in el_children(ps[1]) if c.getElementsByTagNameNS(W, 'footnoteReference')]
    check('the footnote\'s comment is on its mark in the body, none inside the footnote',
          [[local(c) for c in el_children(ps[1])].index('commentRangeStart', 3) + 1 == el_children(ps[1]).index(note_mark[0]),
           b'comment' in z.read('word/footnotes.xml')], [True, False])
    check('and the text is unchanged', [visible_text(p) for p in ps], ['A title', 'Nobody cited (Nobody, 1999) here. And on.'])
    if os.environ.get('ZF_KEEP'):
        with open(os.environ['ZF_KEEP'].replace('.docx', '-comments-new.docx'), 'wb') as f:
            f.write(base64.b64decode(res['bytes']))


def check_document(original, saved):
    zo = zipfile.ZipFile(io.BytesIO(original))
    zs = zipfile.ZipFile(io.BytesIO(saved))
    if os.environ.get('ZF_KEEP'):   # a path: keep the saved document there, to open in Word
        with open(os.environ['ZF_KEEP'], 'wb') as f:
            f.write(saved)
    names_o = set(zo.namelist())
    names_s = set(zs.namelist())
    check('word/people.xml is the one part added', sorted(names_s - names_o), ['word/people.xml'])
    for n in sorted(names_o - {'word/document.xml', 'word/footnotes.xml', 'word/settings.xml', 'word/_rels/document.xml.rels', '[Content_Types].xml'}):
        check(f'{n} is untouched', zs.read(n), zo.read(n))

    doc_o = minidom.parseString(zo.read('word/document.xml'))
    doc_s = minidom.parseString(zs.read('word/document.xml'))
    ps_o = paragraphs(doc_o)
    ps_s = paragraphs(doc_s)
    check('the same number of paragraphs', len(ps_s), len(ps_o))

    author = 'Zoterify'
    ours = [e for e in doc_s.getElementsByTagNameNS(W, '*') if local(e) in ('ins', 'del') and e.getAttributeNS(W, 'author') == author]
    check('every change by the page has an id, author and date without milliseconds',
          all(e.getAttributeNS(W, 'id').isdigit() and re.fullmatch(r'\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ', e.getAttributeNS(W, 'date')) for e in ours), True)
    revision_names = ('ins', 'del', 'moveFrom', 'moveTo', 'rPrChange', 'pPrChange', 'sectPrChange', 'tblPrChange', 'trPrChange', 'tcPrChange')
    ids = [int(e.getAttributeNS(W, 'id')) for part in (doc_s, minidom.parseString(zs.read('word/footnotes.xml')))
           for e in part.getElementsByTagNameNS(W, '*') if e.getAttributeNS(W, 'id').lstrip('-').isdigit() and local(e) in revision_names]
    check('revision ids, formatting changes included, are unique', len(ids), len(set(ids)))
    check('the split run\'s formatting change is in both halves, under two ids',
          sorted(int(e.getAttributeNS(W, 'id')) for e in ps_s[1].getElementsByTagNameNS(W, 'rPrChange'))[0], 43)
    check('... and there are two of them', len(ps_s[1].getElementsByTagNameNS(W, 'rPrChange')), 2)
    new_ids = [int(e.getAttributeNS(W, 'id')) for e in ours]
    check('and the new ones are above every id the document had (57)', min(new_ids) > 57, True)
    check('no w:t is left inside the page\'s deletions',
          sum(len(e.getElementsByTagNameNS(W, 't')) + len(e.getElementsByTagNameNS(W, 'instrText')) for e in ours if local(e) == 'del'), 0)

    # Rejecting the page's changes gives back the original text exactly; the
    # document "as it stands" there includes Alice's insertion and not her
    # deletion.
    for k, (po, ps) in enumerate(zip(ps_o, ps_s)):
        before = visible_text(po)
        rejected = visible_text(ps, reject_author=author)
        if rejected != before:
            check(f'paragraph {k}: rejecting gives the original', rejected, before)
    check('rejecting every change of the page gives the original text of every paragraph',
          all(visible_text(ps, reject_author=author) == visible_text(po) for po, ps in zip(ps_o, ps_s)), True)
    check('accepting them gives the same text too (the field shows the old citation until Zotero refreshes it)',
          all(visible_text(ps) == visible_text(po) for po, ps in zip(ps_o, ps_s)), True)

    fields = zotero_fields(doc_s)
    live = [f for f in fields if not f['deleted']]
    by_text = {}
    for f in live:
        by_text.setdefault(f['text'], []).append(f['json'])
    print('       fields written:', sorted(f['text'] for f in live))
    check('the existing Zotero citation is still there, unchanged', any(f['json']['citationID'] == 'old1' for f in live), True)

    def items(text, n=0):
        return [(ci['uris'][0].rsplit('/', 1)[1], ci.get('locator'), ci.get('label'), ci.get('prefix'), ci.get('suppress-author', False))
                for ci in by_text[text][n]['citationItems']]

    check('the split citation becomes one field', items('(Smith, 2020)')[0], ('SMITH020', None, None, None, False))
    check('the narrative citation: only the parenthesis, author suppressed, page locator',
          items('(2020, p. 4)'), [('SMITH020', '4', 'page', None, True)])
    check('the compound: two items, with its "see" prefix', items('(see Garcia & Lopez, 2021; Brown 2019)'),
          [('GARCI021', None, None, 'see', False), ('BROWN019', None, None, None, False)])
    check('the Jones citation uses the item its reference-list entry names', items('(Jones, 2020)'), [('JONES20A', None, None, None, False)])
    check('the ambiguous citation uses the item chosen', items('(Nilsson, 2015)'), [('NILSS15B', None, None, None, False)])
    check('the accepted suggestion is written', items('(Stone et al., 2017)'), [('STONE018', None, None, None, False)])
    check('narrative et al., with the group URI', by_text['(2014)'][0]['citationItems'][0]['uris'], ['http://zotero.org/groups/777/items/OHMAN014'])
    check('the leading-year compound: Lane suppressed, Bildtgård with cf.',
          items('(2014, 20; cf. Bildtgård 2010)'), [('LANE0014', '20', 'page', None, True), ('BILDT010', None, None, 'cf.', False)])
    check('a report number in a parenthesis, with its section', items('(SKB R-13-25, Section 4.2)'), [('OHMAN014', '4.2', 'section', None, False)])
    check('"SKB (R-19-01)": SKB stays text, the parenthesis is the field', items('(R-19-01)'), [('BROWN019', None, None, None, True)])
    check('"SKB R-19-01" in running text: only the number is the field', items('R-19-01'), [('BROWN019', None, None, None, True)])
    check('the item data is CSL-JSON with the numeric id', by_text['(Jones, 2020)'][0]['citationItems'][0]['itemData']['id'], 11)
    check('the field text and plainCitation agree', all(f['json']['properties']['plainCitation'] == f['text'] for f in live if f['json']['citationID'] != 'old1'), True)
    check('the unmatched citation is still plain text', '(Zzyzx, 1999)' in by_text, False)
    check('so is the half-resolved parenthesis', '(Smith, 2020; Zzyzx, 1999)' in by_text, False)

    # The EndNote field is deleted whole and replaced.
    dels = [e for e in ours if local(e) == 'del']
    check('the EndNote field is deleted as a tracked change, instruction and all',
          any('ADDIN EN.CITE' in ''.join(t.firstChild.data for t in e.getElementsByTagNameNS(W, 'delInstrText') if t.firstChild) for e in dels), True)
    check('its nested EN.CITE.DATA field goes with it',
          any('EN.CITE.DATA' in ''.join(t.firstChild.data for t in e.getElementsByTagNameNS(W, 'delInstrText') if t.firstChild) for e in dels), True)
    check('three fields show (Brown, 2019): the EndNote one, the one in Alice\'s insertion, the one by the comment',
          len(by_text.get('(Brown, 2019)', [])), 3)

    # Alice's insertion: the deletion sits inside it, and it is split around ours.
    p4 = ps_s[4]
    alice = [c for c in el_children(p4) if local(c) == 'ins' and c.getAttributeNS(W, 'author') == 'Alice']
    check('Alice\'s insertion is split in two around the new field', len(alice), 2)
    check('with the deletion of her citation inside the first half',
          any(local(c) == 'del' and c.getAttributeNS(W, 'author') == author for c in el_children(alice[0])), True)
    check('the second half has its own new id', alice[0].getAttributeNS(W, 'id') != alice[1].getAttributeNS(W, 'id'), True)
    kinds = [(local(c), c.getAttributeNS(W, 'author')) for c in el_children(p4) if local(c) in ('ins', 'del')]
    check('in the order her text, our field, her text', kinds, [('ins', 'Alice'), ('ins', author), ('ins', 'Alice')])

    # The hyperlink: split around the field, both halves pointing at the same target.
    p9 = ps_s[9]
    links = [c for c in el_children(p9) if local(c) == 'hyperlink']
    check('the hyperlink is split in two', len(links), 2)
    check('both halves keep the target',
          [l.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id') for l in links], ['rId20', 'rId20'])
    check('the new field sits between them', [local(c) for c in el_children(p9)], ['r', 'hyperlink', 'ins', 'hyperlink', 'r'])
    inserted = [c for c in el_children(p9) if local(c) == 'ins'][0]
    check('and does not take the Hyperlink character style', len(inserted.getElementsByTagNameNS(W, 'rStyle')), 0)

    # The split runs keep their formatting.
    p1_runs = ps_s[1].getElementsByTagNameNS(W, 'r')
    texts = [(''.join(t.firstChild.data for t in r.getElementsByTagNameNS(W, 't') if t.firstChild)
              + ''.join(t.firstChild.data for t in r.getElementsByTagNameNS(W, 'delText') if t.firstChild),
              bool(r.getElementsByTagNameNS(W, 'b')), bool(r.getElementsByTagNameNS(W, 'i'))) for r in p1_runs]
    check('the runs of the split citation keep their own formatting',
          [x for x in texts if x[0]], [('Erosion is slow ', False, False), ('(Smi', False, False), ('th, ', True, False),
                                       ('2020)', False, True), ('(Smith, 2020)', False, False), (' in most holes.', False, True)])

    # The footnote.
    fn = minidom.parseString(zs.read('word/footnotes.xml'))
    check('the footnote citation is converted too', [f['text'] for f in zotero_fields(fn) if not f['deleted']], ['(Smith, 2020)'])
    check('the footnote mark is untouched', len(fn.getElementsByTagNameNS(W, 'footnoteRef')), 1)

    # Settings, people, relationships, content types.
    st = minidom.parseString(zs.read('word/settings.xml')).documentElement
    check('w:trackRevisions is inserted after proofState and before defaultTabStop',
          [local(c) for c in el_children(st)][:4], ['zoom', 'proofState', 'trackRevisions', 'defaultTabStop'])
    people = minidom.parseString(zs.read('word/people.xml'))
    check('people.xml lists the author', [p.getAttributeNS('http://schemas.microsoft.com/office/word/2012/wordml', 'author') for p in people.getElementsByTagNameNS('http://schemas.microsoft.com/office/word/2012/wordml', 'person')], [author])
    rels = zs.read('word/_rels/document.xml.rels').decode()
    check('it has a relationship', 'relationships/people" Target="people.xml"' in rels, True)
    check('and a content type', '<Override PartName="/word/people.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.people+xml"/>' in zs.read('[Content_Types].xml').decode(), True)
    check('the XML declaration is kept', zs.read('word/document.xml').startswith(b'<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'), True)
    check('the comment is kept', len(doc_s.getElementsByTagNameNS(W, 'commentReference')), 1)


if __name__ == '__main__':
    asyncio.run(main())
    print(f'\n{checks} checks, {len(failures)} failed')
    sys.exit(1 if failures else 0)
