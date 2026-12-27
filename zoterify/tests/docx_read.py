#!/usr/bin/env python3
"""Word documents for test-ui.py and test-copy.py: one the page saved taken
apart, with nothing of the page's own code, and small ones made.
"""
import io
import json
import zipfile
from xml.dom import minidom
from xml.sax.saxutils import escape

W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main'
XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\r\n'


# ---------------------------------------------------------------------------
# A saved document
# ---------------------------------------------------------------------------

def opened(data):
    """The zip of a document's bytes."""
    return zipfile.ZipFile(io.BytesIO(data))


def part(z, name='word/document.xml'):
    """A part of it, as a DOM."""
    return minidom.parseString(z.read(name))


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


# ---------------------------------------------------------------------------
# A document made
# ---------------------------------------------------------------------------

MC = 'http://schemas.openxmlformats.org/markup-compatibility/2006'
WPS = 'http://schemas.microsoft.com/office/word/2010/wordprocessingShape'


def make_docx(texts, notes=(), headings=(), numbered=(), cells=(), boxes=None, header='', endnotes=()):
    """A document of plain paragraphs, each a string or a list of pieces: a
    string, or (string, how) with how 'raised', 'bold' or both, "raised bold".
    `notes` are footnotes, each on the last of the paragraphs that is no
    heading, and `endnotes` endnotes; `headings` the numbers of the paragraphs under Heading 1;
    `numbered` those in a list that Word numbers [1], [2], [3], which is
    nowhere in their text; `cells` those that stand in a cell of a table each,
    neighbours in one row; `boxes` gives the text of a text box by the number
    of the paragraph it hangs in, written twice as Word writes it; `header`
    is the text at the head of the pages."""
    rel = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
    types = 'application/vnd.openxmlformats-officedocument.wordprocessingml.'

    def run(piece):
        text, how = piece if isinstance(piece, tuple) else (piece, '')
        props = ('<w:b/>' if 'bold' in how else '') + ('<w:vertAlign w:val="superscript"/>' if 'raised' in how else '')
        return f'<w:r>{f"<w:rPr>{props}</w:rPr>" if props else ""}<w:t xml:space="preserve">{escape(text)}</w:t></w:r>'

    def box(text):
        inside = f'<w:txbxContent><w:p>{run(text)}</w:p></w:txbxContent>'
        return (f'<w:r><mc:AlternateContent><mc:Choice Requires="wps"><w:drawing><wps:wsp><wps:txbx>{inside}</wps:txbx></wps:wsp></w:drawing></mc:Choice>'
                f'<mc:Fallback><w:pict>{inside}</w:pict></mc:Fallback></mc:AlternateContent></w:r>')
    on = max(k for k in range(len(texts)) if k not in headings)
    body = []
    for k, text in enumerate(texts):
        style = '<w:pStyle w:val="Heading1"/>' if k in headings else ''
        number = '<w:numPr><w:ilvl w:val="0"/><w:numId w:val="7"/></w:numPr>' if k in numbered else ''
        marks = ''.join(f'<w:r><w:{kind}Reference w:id="{n + 1}"/></w:r>' for kind, some in (('footnote', notes), ('endnote', endnotes)) for n in range(len(some))) if k == on else ''
        said = ''.join(run(piece) for piece in ([text] if isinstance(text, str) else text))
        p = f'<w:p>{f"<w:pPr>{style}{number}</w:pPr>" if style or number else ""}{said}{box(boxes[k]) if boxes and k in boxes else ""}{marks}</w:p>'
        if k in cells:
            p = f'{"" if k - 1 in cells else "<w:tbl><w:tblPr/><w:tr>"}<w:tc><w:tcPr/>{p}</w:tc>{"" if k + 1 in cells else "</w:tr></w:tbl>"}'
        body.append(p)
    sect = f'<w:sectPr>{f"""<w:headerReference w:type="default" r:id="rIdHead"/>""" if header else ""}</w:sectPr>'
    parts = {'document': ('main', f'<w:document xmlns:w="{W}" xmlns:r="{rel}" xmlns:mc="{MC}" xmlns:wps="{WPS}"><w:body>{"".join(body)}{sect}</w:body></w:document>')}
    parts['styles'] = ('styles', f'<w:styles xmlns:w="{W}"><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style>'
                       '<w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:basedOn w:val="Normal"/><w:pPr><w:outlineLvl w:val="0"/></w:pPr></w:style></w:styles>')
    if numbered:
        parts['numbering'] = ('numbering', f'<w:numbering xmlns:w="{W}"><w:abstractNum w:abstractNumId="3"><w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="decimal"/>'
                              '<w:lvlText w:val="[%1]"/></w:lvl></w:abstractNum><w:num w:numId="7"><w:abstractNumId w:val="3"/></w:num></w:numbering>')
    for kind, some in (('footnote', notes), ('endnote', endnotes)):
        if some:
            parts[f'{kind}s'] = (f'{kind}s', f'<w:{kind}s xmlns:w="{W}"><w:{kind} w:type="separator" w:id="-1"><w:p><w:r><w:separator/></w:r></w:p></w:{kind}>'
                                 + ''.join(f'<w:{kind} w:id="{n + 1}"><w:p><w:r><w:{kind}Ref/></w:r>{run(text)}</w:p></w:{kind}>' for n, text in enumerate(some)) + f'</w:{kind}s>')
    if header:
        parts['header1'] = ('header', f'<w:hdr xmlns:w="{W}"><w:p>{run(header)}</w:p></w:hdr>')
    files = {
        '[Content_Types].xml': '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
                               '<Default Extension="xml" ContentType="application/xml"/>'
                               + ''.join(f'<Override PartName="/word/{name}.xml" ContentType="{types}{"document.main" if kind == "main" else kind}+xml"/>' for name, (kind, _) in parts.items()) + '</Types>',
        '_rels/.rels': f'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="{rel}/officeDocument" Target="word/document.xml"/></Relationships>',
        'word/_rels/document.xml.rels': '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
                                        + ''.join(f'<Relationship Id="{"rIdHead" if kind == "header" else f"rId{k}"}" Type="{rel}/{kind}" Target="{name}.xml"/>' for k, (name, (kind, _)) in enumerate(parts.items()) if kind != 'main') + '</Relationships>',
        **{f'word/{name}.xml': text for name, (_, text) in parts.items()},
    }
    out = io.BytesIO()
    with zipfile.ZipFile(out, 'w', zipfile.ZIP_DEFLATED) as z:
        for name, text in files.items():
            z.writestr(name, XML + text)
    return out.getvalue()


def changed(data, name, how):
    """A document's bytes with one of its parts changed by `how`, a function of its bytes; taken out when that gives None."""
    out = io.BytesIO()
    with zipfile.ZipFile(io.BytesIO(data)) as old, zipfile.ZipFile(out, 'w', zipfile.ZIP_DEFLATED) as new:
        for info in old.infolist():
            inside = old.read(info) if info.filename != name else how(old.read(info))
            if inside is not None:
                new.writestr(info.filename, inside)
    return out.getvalue()
