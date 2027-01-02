/* ==========================================================================
   ZOTERIFY.HTML: EDITING THE WORD DOCUMENT IN PLACE

   Opens a .docx, reads its text the way Word shows it, and replaces plain-
   text citations with Zotero field codes. It does that as an editor would
   with Track Changes on: the original document is kept whole, and each
   replacement is a tracked deletion of the old text followed by a tracked
   insertion of the new field, by an author you name. Everything else in the
   file -- styles, comments, other people's revisions, images, headers -- is
   passed through byte for byte, and the parts that are edited are edited,
   not regenerated.

   The usual way -- accept every tracked change, strip the existing citation
   fields and write a new file -- loses the document's history. The approach
   here follows docXMLater (https://github.com/ItMeDiaTech/docXMLater, MIT):
   w:del around the old runs with w:t turned into w:delText, w:ins around the
   new ones, fresh revision ids above every id already in the package,
   w:trackRevisions in settings.xml at its place in the schema's sequence,
   and the author listed in word/people.xml.

   How the text is read (buildModel):
     - runs inside w:del and w:moveFrom are gone, as with changes accepted;
       runs inside w:ins and w:moveTo are there;
     - complex fields are followed across paragraphs with a stack, so text
       is visible only in the result part of every open field, never in an
       instruction;
     - the result of an existing Zotero citation is replaced by spaces of the
       same length, so it is not found again, and so is the text of one that
       Zotero keeps as a bookmark; Endnote and Mendeley citations are left
       readable when they are to be converted, so the parser finds them and
       the writer replaces the whole field;
     - tabs are "\t", line breaks "\n", non-breaking hyphens "-" to the
       parser; model.shown, the text as Word shows it and what a new field
       displays, keeps the non-breaking hyphen as U+2011;
     - the number Word gives a paragraph of a numbered list, which is
       nowhere in the text, is counted as Word counts it (readNumbering),
       so that "[12]" finds its entry in a reference list numbered so;
     - which text is raised is said beside it, since that is all that tells
       a number that cites from one that does not.
   Text boxes, which live inside a paragraph's runs, and headers and footers
   are not converted: Zotero keeps no citations there. What they say is read
   by itself (elsewhere), so that the page can tell which citations stay.

   A replacement is refused, with the reason, when it would have to cut
   through something Word would not survive or the author would not want
   lost: a footnote or comment reference, a picture, another field such as a
   cross-reference, a content control, moved text, or an existing Zotero
   citation. A link around a citation is no hindrance: it goes with the old
   text, and Zotero's citation stands without one.

   What a citation is to print is told Zotero by its items: the place cited,
   in the form its engine reads (locatorParts), and the words around each
   with their commas; and where words lead from one work to the next, or the
   first has its author in the text, that it is not to sort them.

   A citation by abbreviated name keeps its text, run by run, and tells
   Zotero to keep it ("dontUpdate"), since no citation style prints the
   name; the name can be made bold as it is written.

   A citation left as text can get a Word comment saying why (addComment):
   range marks around its runs and a comment reference after them, with
   the comment in word/comments.xml. The text itself is not touched, and,
   as in Word, a comment is not a tracked change.

   What was written is read back before it leaves the page, and held to all
   of this: zoterify-check.js, which edits() tells where to look.

   Needs JSZip, DOMParser and XMLSerializer: the browser, or the page under
   headless Chrome for zoterify/tests/test-ui.py.
   ========================================================================== */
(function (root, factory) {
  'use strict';
  const api = factory(typeof ZFZotero !== 'undefined' ? ZFZotero : require('./zoterify-zotero.js'));
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.ZFDocx = api;
}(typeof self !== 'undefined' ? self : this, function (ZFZotero) {
  'use strict';

  const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
  const W_STRICT = 'http://purl.oclc.org/ooxml/wordprocessingml/main';
  const PKG_RELS = 'http://schemas.openxmlformats.org/package/2006/relationships';
  const CT_NS = 'http://schemas.openxmlformats.org/package/2006/content-types';
  const XML_NS = 'http://www.w3.org/XML/1998/namespace';
  const W15 = 'http://schemas.microsoft.com/office/word/2012/wordml';
  const MC = 'http://schemas.openxmlformats.org/markup-compatibility/2006';
  const REL_BASE = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/';
  const REL_PEOPLE = 'http://schemas.microsoft.com/office/2011/relationships/people';
  const CT_PEOPLE = 'application/vnd.openxmlformats-officedocument.wordprocessingml.people+xml';
  const CT_SETTINGS = 'application/vnd.openxmlformats-officedocument.wordprocessingml.settings+xml';
  const CT_COMMENTS = 'application/vnd.openxmlformats-officedocument.wordprocessingml.comments+xml';
  const CSL_SCHEMA = 'https://github.com/citation-style-language/schema/raw/master/csl-citation.json';
  const XML_DECL = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';

  // Elements that hold runs and may be kept around a deletion or split.
  const SPLITTABLE = new Set(['ins', 'hyperlink', 'smartTag', 'customXml', 'dir', 'bdo']);
  const REVISION = new Set(['ins', 'del', 'moveFrom', 'moveTo']);
  const CONTAINER_REASON = {
    moveTo: 'the text was moved under Track Changes',
    sdt: 'the text is inside a content control',
    sdtContent: 'the text is inside a content control',
    fldSimple: 'the text is the result of a Word field',
  };
  // Run content that is not text and must not be deleted with a citation.
  const NON_TEXT_NAMES = {
    footnoteReference: 'a footnote reference', endnoteReference: 'an endnote reference',
    commentReference: 'a comment', annotationRef: 'a comment mark', drawing: 'a picture',
    pict: 'a picture', object: 'an embedded object', ruby: 'ruby text', footnoteRef: 'a footnote mark',
    endnoteRef: 'an endnote mark', separator: 'a note separator', continuationSeparator: 'a note separator',
    contentPart: 'ink', embedded: 'an embedded object',
  };
  const BENIGN = new Set(['rPr', 't', 'tab', 'ptab', 'br', 'cr', 'noBreakHyphen', 'softHyphen', 'sym',
    'lastRenderedPageBreak', 'fldChar', 'instrText', 'delText', 'delInstrText', 'pgNum',
    'dayShort', 'monthShort', 'yearShort', 'dayLong', 'monthLong', 'yearLong']);

  const isW = (el, local) => el && el.nodeType === 1 && (!local || el.localName === local) && el.namespaceURI === W;
  // Asked of every element of a document, a million times in a long one: from sibling to sibling, which takes a third of the time that a list of the nodes does.
  const kids = (el) => { const all = []; for (let c = el.firstElementChild; c; c = c.nextElementSibling) all.push(c); return all; };
  /** The first w:`local` child of `el`; nothing when `el` is nothing. */
  const childW = (el, local) => { let c = el && el.firstElementChild; while (c && !isW(c, local)) c = c.nextElementSibling; return c || undefined; };
  /** A property such as w:b or w:trackRevisions: on unless its w:val says off. */
  const onOff = (el) => !['0', 'false', 'off'].includes(el.getAttributeNS(W, 'val'));

  /** The prefix the part `doc` gives namespace `ns`, else `fallback`. */
  const prefixIn = (doc, ns, fallback) => doc.documentElement.lookupPrefix(ns) || fallback;

  /** A new element of namespace `ns` for the part `doc`, and its attributes,
      under the prefix the part gives that namespace, else `fallback`. */
  function newEl(doc, ns, fallback, local, attrs) {
    const pfx = prefixIn(doc, ns, fallback);
    const e = doc.createElementNS(ns, `${pfx}:${local}`);
    for (const [k, v] of Object.entries(attrs || {})) e.setAttributeNS(ns, `${pfx}:${k}`, v);
    return e;
  }
  const wEl = (doc, local, attrs) => newEl(doc, W, 'w', local, attrs);

  /* ---------------------------------------------------------------------
     The package
     --------------------------------------------------------------------- */

  function dirOf(path) { const i = path.lastIndexOf('/'); return i < 0 ? '' : path.slice(0, i + 1); }

  function resolveTarget(fromPath, target) {
    if (target.startsWith('/')) return target.slice(1);
    const parts = (dirOf(fromPath) + target).split('/');
    const out = [];
    for (const p of parts) {
      if (p === '..') out.pop();
      else if (p !== '.' && p !== '') out.push(p);
    }
    return out.join('/');
  }

  function relsPathFor(partPath) {
    const d = dirOf(partPath);
    return `${d}_rels/${partPath.slice(d.length)}.rels`;
  }

  function parseXml(text, name) {
    const doc = new DOMParser().parseFromString(text, 'application/xml');
    const err = doc.getElementsByTagName('parsererror')[0];
    if (err || !doc.documentElement) throw new Error(`${name} is not well-formed XML.`);
    return doc;
  }

  async function readPart(pkg, path) {
    if (pkg.parts.has(path)) return pkg.parts.get(path).doc;
    const file = pkg.zip.file(path);
    if (!file) return null;
    const text = await partText(file);
    const decl = /^\s*<\?xml[^>]*\?>/.exec(text);
    const doc = parseXml(text, path);
    // (an edited part is written in UTF-8, whatever it was read in)
    pkg.parts.set(path, { doc, decl: decl ? decl[0].trim().replace(/(encoding\s*=\s*)(["'])utf-16\2/iu, '$1$2UTF-8$2') : XML_DECL, dirty: false });
    return doc;
  }

  /** The text of a part: in UTF-8, or in UTF-16, which its first two bytes say. */
  async function partText(file) {
    const bytes = await file.async('uint8array');
    const utf16 = bytes[0] === 0xff && bytes[1] === 0xfe ? 'utf-16le' : bytes[0] === 0xfe && bytes[1] === 0xff ? 'utf-16be' : '';
    return new TextDecoder(utf16 || 'utf-8').decode(bytes);
  }

  function markDirty(pkg, path) { pkg.parts.get(path).dirty = true; }

  function relationships(doc) {
    return Array.from(doc.getElementsByTagNameNS(PKG_RELS, 'Relationship')).map((r) => ({
      id: r.getAttribute('Id'), type: r.getAttribute('Type') || '', target: r.getAttribute('Target') || '',
      external: r.getAttribute('TargetMode') === 'External', el: r,
    }));
  }

  const relType = (rel, name) => rel.type === REL_BASE + name || rel.type.endsWith(`/relationships/${name}`);

  /**
   * Open a .docx.
   * @param {ArrayBuffer|Uint8Array} bytes
   * @param {Object} JSZip   the JSZip constructor
   */
  async function open(bytes, JSZip) {
    let zip;
    try {
      zip = await JSZip.loadAsync(bytes);
    } catch (e) {
      throw new Error('This is not a Word document (.docx): it is not a zip package. A .doc file must first be saved as .docx in Word.');
    }
    const pkg = { zip, parts: new Map(), mainPath: '', rels: null, relsPath: '', nextId: 1 };
    const rootRelsDoc = await readPart(pkg, '_rels/.rels');
    if (!rootRelsDoc) throw new Error('This zip file is not a Word document: it has no _rels/.rels.');
    const officeDoc = relationships(rootRelsDoc).find((r) => relType(r, 'officeDocument'));
    if (!officeDoc) throw new Error('This package has no main document part.');
    pkg.mainPath = resolveTarget('', officeDoc.target);
    const main = await readPart(pkg, pkg.mainPath);
    if (!main) throw new Error(`The main document part ${pkg.mainPath} is missing.`);
    if (main.documentElement.namespaceURI === W_STRICT) {
      throw new Error('This document is saved as "Strict Open XML", which this page does not read. In Word, save it as "Word Document (.docx)" and try again.');
    }
    if (main.documentElement.namespaceURI !== W) throw new Error('The main part is not a WordprocessingML document.');

    pkg.relsPath = relsPathFor(pkg.mainPath);
    pkg.relsDoc = await readPart(pkg, pkg.relsPath);
    pkg.rels = pkg.relsDoc ? relationships(pkg.relsDoc) : [];
    const partFor = (name) => {
      const r = pkg.rels.find((x) => relType(x, name) && !x.external);
      return r ? resolveTarget(pkg.mainPath, r.target) : null;
    };
    pkg.footnotesPath = partFor('footnotes');
    pkg.endnotesPath = partFor('endnotes');
    pkg.settingsPath = partFor('settings');
    pkg.commentsPath = partFor('comments');
    pkg.stylesPath = partFor('styles');
    pkg.numberingPath = partFor('numbering');
    pkg.peoplePath = partFor('people');
    for (const p of [pkg.footnotesPath, pkg.endnotesPath, pkg.settingsPath, pkg.stylesPath, pkg.numberingPath]) if (p) await readPart(pkg, p);

    // Revision ids must be unique: start above every w:id in every part
    // that can carry one.
    let maxId = 0;
    const idParts = [pkg.mainPath, pkg.footnotesPath, pkg.endnotesPath, pkg.commentsPath,
      ...pkg.rels.filter((r) => (relType(r, 'header') || relType(r, 'footer')) && !r.external).map((r) => resolveTarget(pkg.mainPath, r.target))];
    for (const path of idParts) {
      if (!path) continue;
      const doc = await readPart(pkg, path);
      if (!doc) continue;
      for (const node of doc.getElementsByTagNameNS('*', '*')) {
        const v = node.getAttributeNS(W, 'id');
        if (v && /^\d+$/.test(v) && Number(v) > maxId && Number(v) < 2e9) maxId = Number(v);
      }
    }
    pkg.nextId = maxId + 1;
    pkg.since = pkg.nextId;
    pkg.pieces = new Set();
    return pkg;
  }

  /* ---------------------------------------------------------------------
     Stories and paragraphs, in document order
     --------------------------------------------------------------------- */

  const SKIP_BLOCK = new Set(['sectPr', 'tblPr', 'tblGrid', 'trPr', 'tcPr', 'sdtPr', 'sdtEndPr', 'customXmlPr', 'pPr']);

  function collectParagraphs(rootEl) {
    const out = [];
    (function walk(el) {
      for (const child of kids(el)) {
        if (isW(child, 'p')) { out.push(child); continue; }
        if (child.namespaceURI === W && SKIP_BLOCK.has(child.localName)) continue;
        if (child.namespaceURI === MC && child.localName === 'Fallback') continue;
        walk(child);
      }
    }(rootEl));
    return out;
  }

  function stories(pkg) {
    const out = [];
    const main = pkg.parts.get(pkg.mainPath).doc;
    const body = main.getElementsByTagNameNS(W, 'body')[0];
    if (body) out.push({ story: 'body', part: pkg.mainPath, paragraphs: collectParagraphs(body) });
    for (const [path, tag, story] of [[pkg.footnotesPath, 'footnote', 'footnote'], [pkg.endnotesPath, 'endnote', 'endnote']]) {
      if (!path || !pkg.parts.has(path)) continue;
      const doc = pkg.parts.get(path).doc;
      const paragraphs = [];
      for (const note of doc.getElementsByTagNameNS(W, tag)) {
        const type = note.getAttributeNS(W, 'type');
        if (type === 'separator' || type === 'continuationSeparator' || type === 'continuationNotice') continue;
        paragraphs.push(...collectParagraphs(note));
      }
      out.push({ story, part: path, paragraphs });
    }
    return out;
  }

  /* ---------------------------------------------------------------------
     Fields
     --------------------------------------------------------------------- */

  function classifyInstr(instr) {
    const s = instr.trim();
    if (/^ADDIN\s+ZOTERO_ITEM\b/.test(s)) return 'zotero';
    if (/^ADDIN\s+ZOTERO_BIBL\b/.test(s)) return 'zotero-bibliography';
    if (/^ADDIN\s+EN\.CITE\.DATA\b/.test(s)) return 'endnote-data';
    if (/^ADDIN\s+EN\.CITE\b/.test(s)) return 'endnote';
    if (/^ADDIN\s+EN\.REFLIST\b/.test(s)) return 'endnote-bibliography';
    if (/^ADDIN\s+CSL_CITATION\b/.test(s)) return 'mendeley';
    if (/^ADDIN\s+(?:Mendeley\s+Bibliography\s+)?CSL_BIBLIOGRAPHY\b/.test(s)) return 'mendeley-bibliography';
    const word = /^([A-Za-z]+)/.exec(s);
    return word ? word[1].toUpperCase() : 'FIELD';
  }

  const CITATION_KINDS = new Set(['zotero', 'endnote', 'mendeley']);
  const KIND_LABEL = { zotero: 'Zotero', endnote: 'EndNote', mendeley: 'Mendeley' };

  /** The (surname, year, uri) of each item an existing citation field cites. */
  function citedItems(field) {
    const read = ZFZotero.readCitationField(field.instr);
    return (read ? read.items : []).map(({ uri, itemData }) => {
      const d = itemData || {};
      const who = (d.author || d.editor || [])[0] || {};
      const dp = d.issued && d.issued['date-parts'] && d.issued['date-parts'][0];
      return {
        surname: who.family || who.literal || '',
        year: dp && dp[0] !== undefined ? String(dp[0]) : '',
        uri,
        title: d.title || '',
      };
    });
  }

  /* ---------------------------------------------------------------------
     The text of a paragraph

     A model holds the paragraph's visible text and, for every run, where
     its text starts and ends in that string, what encloses it, and which
     fields are open around it. `stack` is the field stack at the start of
     the paragraph; the model leaves it as it stands at the end.
     --------------------------------------------------------------------- */

  /** What a w: child of a run adds to the paragraph's text. */
  function childText(ch) {
    switch (ch.localName) {
      case 't': return ch.textContent;
      case 'tab': case 'ptab': return '\t';
      case 'br': case 'cr': return '\n';
      case 'noBreakHyphen': return '-';
      case 'sym': return '￼';
      default: return '';
    }
  }

  /** The length of that text, for any node of a run. */
  const childLength = (ch) => (isW(ch) ? childText(ch).length : 0);

  function buildModel(p, stack, options, fieldSerial) {
    const model = { p, text: '', shown: '', runs: [], fields: [] };
    const visible = () => stack.every((e) => e.phase === 'result');
    const blanked = () => stack.some((e) => e.field.protect);

    function processRun(r, containers) {
      const rec = { run: r, start: model.text.length, end: 0, containers, stack: stack.map((e) => ({ field: e.field, phase: e.phase })), fieldChars: [], hasInstr: false, nonText: [] };
      for (const ch of kids(r)) {
        if (ch.namespaceURI !== W) { rec.nonText.push('embedded content'); continue; }
        const local = ch.localName;
        if (local === 'fldChar') {
          const type = ch.getAttributeNS(W, 'fldCharType');
          if (type === 'begin') {
            const parent = stack.length ? stack[stack.length - 1].field : null;
            const field = { serial: fieldSerial.next++, instr: '', kind: null, protect: false, recode: false, parent, beginRun: r, beginModel: model, sepModel: null, endModel: null, resultStart: null, resultEnd: null };
            stack.push({ field, phase: 'instr' });
            model.fields.push(field);
            rec.fieldChars.push(field);
          } else if (type === 'separate' && stack.length) {
            const top = stack[stack.length - 1];
            classify(top.field);
            top.phase = 'result';
            top.field.sepModel = model;
            top.field.resultStart = model.text.length;
            rec.fieldChars.push(top.field);
          } else if (type === 'end' && stack.length) {
            const top = stack.pop();
            if (!top.field.kind) classify(top.field);
            top.field.endModel = model;
            top.field.endRun = r;
            if (top.field.sepModel === model) top.field.resultEnd = model.text.length;
            rec.fieldChars.push(top.field);
          }
          continue;
        }
        if (local === 'instrText') {
          rec.hasInstr = true;
          const top = stack[stack.length - 1];
          if (top && top.phase === 'instr') top.field.instr += ch.textContent;
          continue;
        }
        if (NON_TEXT_NAMES[local]) { rec.nonText.push(NON_TEXT_NAMES[local]); continue; }
        if (!BENIGN.has(local)) { rec.nonText.push(`a w:${local} element`); continue; }
        if (!visible()) continue;
        const text = childText(ch);
        model.shown += local === 'noBreakHyphen' ? '\u2011' : text;
        model.text += blanked() ? ' '.repeat(text.length) : text;
      }
      rec.end = model.text.length;
      model.runs.push(rec);
    }

    function classify(field) {
      field.kind = classifyInstr(field.instr);
      if (CITATION_KINDS.has(field.kind)) {
        const ours = options.created && options.created.has(field.beginRun);
        field.recode = !ours && !!(options.recode && options.recode[field.kind]);
        field.protect = !field.recode;
      }
    }

    // A citation that Zotero keeps as a bookmark, as a document may be set to:
    // its text stands between the two marks, and is to be left as a field's is.
    const bookmarked = (start) => /^ZOTERO_BREF_/u.test(start.getAttributeNS(W, 'name') || '')
      && Array.from(p.getElementsByTagNameNS(W, 'bookmarkEnd')).some((end) => end.getAttributeNS(W, 'id') === start.getAttributeNS(W, 'id'));

    (function walk(node, containers) {
      for (const ch of kids(node)) {
        if (ch.namespaceURI !== W) continue;
        const local = ch.localName;
        if (local === 'r') processRun(ch, containers);
        else if (local === 'bookmarkStart' && bookmarked(ch)) {
          const field = { serial: fieldSerial.next++, instr: '', kind: 'zotero', protect: true, recode: false, parent: null, bookmark: ch.getAttributeNS(W, 'id'), beginModel: model, sepModel: model, endModel: null, resultStart: model.text.length, resultEnd: null };
          stack.push({ field, phase: 'result' });
          model.fields.push(field);
        } else if (local === 'bookmarkEnd') {
          const at = stack.findIndex((e) => e.field.bookmark && e.field.bookmark === ch.getAttributeNS(W, 'id'));
          if (at >= 0) Object.assign(stack.splice(at, 1)[0].field, { endModel: model, resultEnd: model.text.length });
        } else if (local === 'del' || local === 'moveFrom') continue;
        else if (SPLITTABLE.has(local) || local === 'moveTo' || local === 'fldSimple' || local === 'sdt' || local === 'sdtContent') walk(ch, [...containers, ch]);
      }
    }(p, []));
    return model;
  }

  /* ---------------------------------------------------------------------
     Styles: a paragraph's outline level and whether a run is bold or
     raised, from its own properties, else its style's, following w:basedOn.

     Outline levels: which paragraphs are headings, and of what level (0 for
     Heading 1). From the paragraph's own w:outlineLvl, else its style's; a
     style named "heading N" is level N-1 even without one. Level 9 is body
     text. The parser uses this to find where a reference list under a
     heading ends.

     Bold: the run's own w:b, else its character style's, else its
     paragraph style's, else the document default. Word toggles bold between
     the style levels; here a style that sets it simply sets it, which is
     right unless styles are stacked against each other. The parser uses
     this to tell an abbreviated name in bold from the same words in prose.

     Raised: w:vertAlign, found the same way.

     The list a paragraph is in: its own w:numPr, else its style's.
     --------------------------------------------------------------------- */
  const wVal = (el) => (el ? el.getAttributeNS(W, 'val') : null);
  /** What a w:numPr says: the list, '0' for none, and the level in it. */
  const listIn = (numPr) => {
    const [id, level] = [wVal(childW(numPr, 'numId')), wVal(childW(numPr, 'ilvl'))];
    return { id, level: level === null ? null : Number(level) };
  };

  function readStyles(pkg) {
    const part = pkg.stylesPath && pkg.parts.get(pkg.stylesPath);
    const styles = new Map(); // "type:styleId" -> what the style sets itself
    let paraDefault = null;
    let docBold = false;
    // What run properties say themselves of each: true, false, or undefined.
    const boldIn = (rPr) => { const b = childW(rPr, 'b'); return b ? onOff(b) : undefined; };
    const raisedIn = (rPr) => { const v = childW(rPr, 'vertAlign'); return v ? wVal(v) === 'superscript' : undefined; };
    if (part) {
      docBold = !!boldIn(childW(childW(part.doc.getElementsByTagNameNS(W, 'docDefaults')[0], 'rPrDefault'), 'rPr'));
      for (const st of part.doc.getElementsByTagNameNS(W, 'style')) {
        const type = st.getAttributeNS(W, 'type');
        const id = st.getAttributeNS(W, 'styleId');
        if (type === 'paragraph' && st.getAttributeNS(W, 'default') === '1') paraDefault = id;
        if (id === null) continue; // nothing can name it
        const lvl = childW(childW(st, 'pPr'), 'outlineLvl');
        const name = childW(st, 'name');
        const based = childW(st, 'basedOn');
        styles.set(`${type}:${id}`, {
          outline: lvl ? Number(lvl.getAttributeNS(W, 'val')) : null,
          name: name ? name.getAttributeNS(W, 'val') : '',
          bold: boldIn(childW(st, 'rPr')),
          raised: raisedIn(childW(st, 'rPr')),
          list: listIn(childW(childW(st, 'pPr'), 'numPr')),
          basedOn: based ? based.getAttributeNS(W, 'val') : null,
        });
      }
    }
    /** What `own` says of the style, or where it says nothing (undefined)
        of the style it is based on, and so on; null if none says. */
    const inherited = (type, id, own, depth = 0) => {
      const st = id !== null && styles.get(`${type}:${id}`);
      if (!st || depth > 20) return null;
      const v = own(st);
      return v !== undefined ? v : inherited(type, st.basedOn, own, depth + 1);
    };
    const ownLevel = (st) => {
      if (Number.isInteger(st.outline)) return st.outline >= 9 ? null : st.outline;
      const heading = /^heading\s*([1-9])$/i.exec(st.name);
      return heading ? Number(heading[1]) - 1 : undefined;
    };
    const styleOf = (pPr) => {
      const ps = childW(pPr, 'pStyle');
      return ps ? ps.getAttributeNS(W, 'val') : paraDefault;
    };
    /** What run `r` of paragraph `p` is: as it says itself, else as its
        character style does, else its paragraph's style, else `usual`. */
    function ofRun(r, p, own, ofStyle, usual) {
      const rPr = childW(r, 'rPr');
      const said = own(rPr);
      if (said !== undefined) return said;
      const rs = childW(rPr, 'rStyle');
      const byChar = rs ? inherited('character', wVal(rs), ofStyle) : null;
      if (byChar !== null) return byChar;
      const byPara = inherited('paragraph', styleOf(childW(p, 'pPr')), ofStyle);
      return byPara !== null ? byPara : usual;
    }
    return {
      /** The outline level of paragraph `p`, null for body text. */
      level(p) {
        const pPr = childW(p, 'pPr');
        const own = childW(pPr, 'outlineLvl');
        if (own) {
          const v = Number(own.getAttributeNS(W, 'val'));
          return Number.isInteger(v) && v < 9 ? v : null;
        }
        return inherited('paragraph', styleOf(pPr), ownLevel);
      },
      /** Whether the text of run `r` in paragraph `p` is bold, or raised. */
      bold: (r, p) => ofRun(r, p, boldIn, (st) => st.bold, docBold),
      raised: (r, p) => ofRun(r, p, raisedIn, (st) => st.raised, false),
      /** The list paragraph `p` is in, as { id, level }, or null. */
      list(p) {
        const pPr = childW(p, 'pPr');
        const own = listIn(childW(pPr, 'numPr'));
        const of = (key) => (own[key] !== null ? own[key] : inherited('paragraph', styleOf(pPr), (st) => (st.list[key] !== null ? st.list[key] : undefined)));
        const id = of('id');
        return id === null || id === '0' ? null : { id, level: of('level') || 0 };
      },
    };
  }

  /**
   * The number Word gives a paragraph, in the first level of a list
   * numbered 1, 2, 3, or null: a function to ask of the body's paragraphs
   * in order. Lists made from one definition (w:abstractNum) count on from
   * one another, unless a list says where it starts. The definition of a
   * list in a list style is another: that which the style is made of
   * (w:numStyleLink names the style, and w:styleLink says whose it is).
   */
  function readNumbering(pkg, styles) {
    const part = pkg.numberingPath && pkg.parts.get(pkg.numberingPath);
    const all = (name) => (part ? Array.from(part.doc.getElementsByTagNameNS(W, name)) : []);
    const first = (el, local) => kids(el).find((c) => isW(c, local) && c.getAttributeNS(W, 'ilvl') === '0');
    const starts = new Map(); // definition -> the first number, where it is numbered 1, 2, 3
    const lists = new Map();
    const ofStyle = new Map(all('abstractNum').map((a) => [wVal(childW(a, 'styleLink')), a.getAttributeNS(W, 'abstractNumId')]));
    const meant = new Map(all('abstractNum').map((a) => { const [id, style] = [a.getAttributeNS(W, 'abstractNumId'), wVal(childW(a, 'numStyleLink'))]; return [id, (style && ofStyle.get(style)) || id]; }));
    for (const a of all('abstractNum')) {
      const lvl = first(a, 'lvl');
      const shown = lvl && (wVal(childW(lvl, 'numFmt')) || 'decimal') === 'decimal' && (wVal(childW(lvl, 'lvlText')) || '').includes('%1');
      if (shown) starts.set(a.getAttributeNS(W, 'abstractNumId'), Number(wVal(childW(lvl, 'start')) || 0));
    }
    for (const n of all('num')) {
      const from = wVal(childW(first(n, 'lvlOverride'), 'startOverride'));
      const definition = wVal(childW(n, 'abstractNumId'));
      lists.set(n.getAttributeNS(W, 'numId'), { definition: meant.get(definition) || definition, from: from === null ? null : Number(from), begun: false });
    }
    const last = new Map(); // definition -> the last number given
    return (p) => {
      const at = styles.list(p);
      const list = at && at.level === 0 ? lists.get(at.id) : null;
      if (!list || !starts.has(list.definition)) return null;
      const restarts = list.from !== null && !list.begun;
      list.begun = true;
      const number = restarts ? list.from : last.has(list.definition) ? last.get(list.definition) + 1 : starts.get(list.definition);
      last.set(list.definition, number);
      return number;
    };
  }

  /** [start, end) ranges of a model's text where `test(rec)` holds, adjacent ones joined. */
  function rangesWhere(model, test) {
    const out = [];
    for (const rec of model.runs) {
      if (rec.end <= rec.start || !test(rec)) continue;
      const last = out[out.length - 1];
      if (last && last[1] === rec.start) last[1] = rec.end; else out.push([rec.start, rec.end]);
    }
    return out;
  }

  /**
   * Read every paragraph of the document.
   *
   * @param {Object} pkg
   * @param {{recode?: {endnote?: boolean, mendeley?: boolean, zotero?: boolean}}} options
   * @returns {{paras: Array<{text: string, story: string, level: number|null, number: number|null, cell: boolean, bold: Array, raised: Array, fixed: Array}>, models: Array, fields: Array}}
   *          number: the one Word gives a paragraph of a numbered list;
   *          cell: whether it stands in a table; bold, raised: where the
   *          text is that; fixed: where it is the result of a field that is
   *          not a citation to convert (a table of contents, a
   *          cross-reference), as [start, end) ranges
   */
  function analyse(pkg, options = {}) {
    const paras = [];
    const models = [];
    const fields = [];
    const fieldSerial = { next: 1 };
    const styles = readStyles(pkg);
    const numberOf = readNumbering(pkg, styles);
    for (const s of stories(pkg)) {
      const stack = [];
      for (const p of s.paragraphs) {
        const startStack = stack.map((e) => ({ field: e.field, phase: e.phase }));
        const model = buildModel(p, stack, options, fieldSerial);
        model.startStack = startStack;
        model.story = s.story;
        model.part = s.part;
        model.index = models.length;
        models.push(model);
        fields.push(...model.fields);
        paras.push({
          text: model.text, story: s.story, level: s.story === 'body' ? styles.level(p) : null, number: s.story === 'body' ? numberOf(p) : null,
          cell: inCell(p),
          bold: rangesWhere(model, (rec) => styles.bold(rec.run, p)),
          raised: rangesWhere(model, (rec) => styles.raised(rec.run, p)),
          fixed: rangesWhere(model, (rec) => rec.stack.some((e) => !e.field.recode)),
        });
      }
    }
    return { paras, models, fields };
  }

  function inCell(p) {
    for (let e = p.parentNode; e && e.nodeType === 1; e = e.parentNode) if (isW(e, 'tc')) return true;
    return false;
  }

  /**
   * The text that is read and not converted: { where, text } for every
   * paragraph of the text boxes ('text box'), the headers and the footers
   * ('header', 'footer'). A text box is in the file twice, for Word of today
   * and of before (mc:Fallback): it is read once. The headers of a document's
   * parts often say the same: each text once.
   */
  function elsewhere(pkg, options = {}) {
    const out = [];
    const serial = { next: 1 };
    const seen = new Set();
    const take = (where, p) => {
      const { text } = buildModel(p, [], options, serial);
      if (!text.trim() || (where !== 'text box' && seen.has(text))) return;
      seen.add(text);
      out.push({ where, text });
    };
    for (const path of [pkg.mainPath, pkg.footnotesPath, pkg.endnotesPath]) {
      const part = path && pkg.parts.get(path);
      for (const box of part ? part.doc.getElementsByTagNameNS(W, 'txbxContent') : []) {
        let old = false;
        for (let e = box.parentNode; e && !old; e = e.parentNode) old = e.namespaceURI === MC && e.localName === 'Fallback';
        if (!old) for (const p of collectParagraphs(box)) take('text box', p);
      }
    }
    for (const where of ['header', 'footer']) {
      for (const r of pkg.rels.filter((x) => relType(x, where) && !x.external)) {
        const part = pkg.parts.get(resolveTarget(pkg.mainPath, r.target));
        if (part) for (const p of collectParagraphs(part.doc.documentElement)) take(where, p);
      }
    }
    return out;
  }

  /** What the document already holds, for the page to report. */
  function inventory(pkg, analysed) {
    const count = (path, names) => {
      if (!path || !pkg.parts.has(path)) return 0;
      const doc = pkg.parts.get(path).doc;
      return names.reduce((n, name) => n + doc.getElementsByTagNameNS(W, name).length, 0);
    };
    const revisions = [pkg.mainPath, pkg.footnotesPath, pkg.endnotesPath]
      .reduce((n, path) => n + count(path, ['ins', 'del', 'moveFrom', 'moveTo', 'rPrChange', 'pPrChange']), 0);
    const byKind = {};
    for (const f of analysed.fields) byKind[f.kind] = (byKind[f.kind] || 0) + 1;
    const existing = analysed.fields.filter((f) => f.kind === 'zotero').map((f) => ({ field: f, items: citedItems(f) }));
    return {
      paragraphs: analysed.models.length,
      footnoteParagraphs: analysed.models.filter((m) => m.story !== 'body').length,
      revisions,
      trackingOn: trackingIsOn(pkg),
      fieldsByKind: byKind,
      existingZotero: existing,
    };
  }

  function trackingIsOn(pkg) {
    const part = pkg.settingsPath && pkg.parts.get(pkg.settingsPath);
    const track = part && part.doc.getElementsByTagNameNS(W, 'trackRevisions')[0];
    return !!track && onOff(track);
  }

  /* ---------------------------------------------------------------------
     Planning a replacement

     Which runs a span [start, end) of a paragraph's text covers, extended
     over any citation field that is to be converted, or the reason it
     cannot be replaced.
     --------------------------------------------------------------------- */

  function plan(model, start, end) {
    const include = new Set();
    let changed = true;
    while (changed) {
      changed = false;
      for (const rec of model.runs) {
        for (const e of rec.stack) {
          const f = e.field;
          if (!f.recode || include.has(f)) continue;
          const overlaps = rec.end > rec.start ? rec.start < end && rec.end > start : rec.start > start && rec.start < end;
          if (!overlaps) continue;
          if (f.beginModel !== model || f.endModel !== model || f.sepModel !== model) {
            return { error: `the ${KIND_LABEL[f.kind]} citation around it runs over more than one paragraph` };
          }
          include.add(f);
          start = Math.min(start, f.resultStart);
          end = Math.max(end, f.resultEnd);
          changed = true;
        }
      }
    }

    // A field nested in a converted one (EndNote keeps EN.CITE.DATA inside
    // the instruction of EN.CITE) goes with it.
    const within = (f) => { for (let x = f; x; x = x.parent) if (include.has(x)) return true; return false; };
    const inField = (rec) => rec.stack.some((e) => within(e.field)) || rec.fieldChars.some(within);
    const covered = [];
    model.runs.forEach((rec, i) => {
      const width = rec.end - rec.start;
      if ((width > 0 && rec.start < end && rec.end > start) || (width === 0 && rec.start > start && rec.start < end) || inField(rec)) covered.push(i);
    });
    if (!covered.length) return { error: 'its text could not be found in the document' };
    for (let k = 1; k < covered.length; k++) {
      if (covered[k] !== covered[k - 1] + 1) return { error: 'its text is interleaved with other content' };
    }
    const runs = covered.map((i) => model.runs[i]);
    for (const rec of runs) {
      for (const c of rec.containers) {
        if (!SPLITTABLE.has(c.localName)) return { error: CONTAINER_REASON[c.localName] || `the text is inside a w:${c.localName} element` };
      }
      for (const e of rec.stack) {
        if (within(e.field)) continue;
        if (e.field.protect) return { error: `it overlaps a citation that is already a ${KIND_LABEL[e.field.kind]} field` };
        return { error: `the text is the result of a ${e.field.kind} field` };
      }
      for (const f of rec.fieldChars) {
        if (!within(f)) return { error: `it contains part of ${KIND_LABEL[f.kind] ? `a ${KIND_LABEL[f.kind]} citation` : `a ${f.kind || 'Word'} field`}` };
      }
      const hard = rec.nonText.filter((d) => !inField(rec) || /reference|comment|mark/.test(d));
      if (hard.length) return { error: `the text contains ${hard[0]}` };
    }
    return { start, end, runs, include };
  }

  /* ---------------------------------------------------------------------
     Editing
     --------------------------------------------------------------------- */

  function preserve(t) { t.setAttributeNS(XML_NS, 'xml:space', 'preserve'); }

  /** A new w:id on `e`, the other piece of a change that was cut in two: ids must be unique. */
  function freshId(pkg, e) {
    pkg.pieces.add(pkg.nextId);
    e.setAttributeNS(W, `${prefixIn(e.ownerDocument, W, 'w')}:id`, String(pkg.nextId++));
  }

  function revisionAttrs(pkg, rev) {
    return { id: String(pkg.nextId++), author: rev.author, date: rev.date };
  }

  function renameW(node, local) {
    const n = wEl(node.ownerDocument, local);
    for (const a of Array.from(node.attributes)) n.setAttributeNS(a.namespaceURI, a.name, a.value);
    while (node.firstChild) n.appendChild(node.firstChild);
    node.parentNode.replaceChild(n, node);
    return n;
  }

  /** Split a run so that its first k visible characters stay in it. */
  function splitRun(pkg, run, k) {
    const right = run.cloneNode(false);
    const rPr = childW(run, 'rPr');
    if (rPr) {
      // A tracked formatting change (w:rPrChange) in the properties carries
      // an id, which the copy must not share.
      const copy = rPr.cloneNode(true);
      for (const e of copy.getElementsByTagNameNS(W, '*')) {
        if (e.hasAttributeNS(W, 'id')) freshId(pkg, e);
      }
      right.appendChild(copy);
    }
    let acc = 0;
    let moving = false;
    for (const ch of Array.from(run.childNodes)) {
      if (ch === rPr) continue;
      if (moving) { right.appendChild(ch); continue; }
      const len = childLength(ch);
      if (acc + len <= k) {
        acc += len;
        if (acc === k && len > 0) moving = true;
        continue;
      }
      const cut = k - acc;
      const t2 = ch.cloneNode(false);
      t2.textContent = ch.textContent.slice(cut);
      ch.textContent = ch.textContent.slice(0, cut);
      preserve(ch);
      preserve(t2);
      right.appendChild(t2);
      moving = true;
      acc = k;
    }
    run.parentNode.insertBefore(right, run.nextSibling);
  }

  /** Where a span's edges fall inside one of `runs`, as [run, offset]: the
      right edge first, so that cutting in this order leaves the left
      offset counting from its run's own start. */
  function edgesInside(runs, start, end) {
    const out = [];
    for (const at of [end, start]) {
      const rec = runs.find((r) => r.start < at && at < r.end);
      if (rec) out.push([rec, at]);
    }
    return out;
  }

  /** A run holding a field character or instruction, which is never cut. */
  const holdsFieldCode = ([rec]) => rec.fieldChars.length > 0 || rec.hasInstr;

  /** Cut the runs there and read the paragraph again. */
  function cutAt(pkg, model, cuts, options) {
    for (const [rec, at] of cuts) splitRun(pkg, rec.run, at - rec.start);
    return rebuild(model, options);
  }

  /** Split every container between `node` and `p` after `node`; the top-
      level element after which new content can go at node's position. */
  function splitAfter(pkg, node, p) {
    while (node.parentNode !== p) {
      const parent = node.parentNode;
      let after = false;
      for (let s = node.nextSibling; s; s = s.nextSibling) {
        if (s.nodeType === 1 || (s.nodeType === 3 && s.data.trim())) { after = true; break; }
      }
      if (after) {
        const clone = parent.cloneNode(false);
        const props = kids(parent).find((c) => c.namespaceURI === W && /Pr$/.test(c.localName));
        if (props) clone.appendChild(props.cloneNode(true));
        if (REVISION.has(parent.localName)) freshId(pkg, clone);
        while (node.nextSibling) clone.appendChild(node.nextSibling);
        parent.parentNode.insertBefore(clone, parent.nextSibling);
      }
      node = parent;
    }
    return node;
  }

  function isEmptyContainer(c) {
    return !kids(c).some((k) => !(k.namespaceURI === W && /Pr$/.test(k.localName)));
  }

  /** A run's properties for new text: without its revision marks, and
      without the character style of a hyperlink it stood in. */
  function runProps(rec) {
    const rPr = childW(rec.run, 'rPr');
    if (!rPr) return null;
    const copy = rPr.cloneNode(true);
    for (const c of kids(copy)) {
      if (c.namespaceURI === W && (c.localName === 'rPrChange' || REVISION.has(c.localName))) copy.removeChild(c);
      else if (isW(c, 'rStyle') && rec.containers.some((x) => x.localName === 'hyperlink')) copy.removeChild(c);
    }
    return copy;
  }

  /** The run properties the new field's text takes: the first replaced run's. */
  const resultRunProps = (runs) => runProps(runs.find((r) => r.end > r.start) || runs[0]);

  // w:rPr children that come before w:b (ECMA-376 Part 1, 17.3.2.28).
  const BEFORE_BOLD = new Set(['rStyle', 'rFonts']);

  /** Run properties made bold: w:b where the schema puts it, or switched on. */
  function withBold(doc, rPr) {
    const props = rPr || wEl(doc, 'rPr');
    const b = childW(props, 'b');
    if (b) {
      b.removeAttributeNS(W, 'val');
    } else {
      const before = kids(props).find((c) => !(c.namespaceURI === W && BEFORE_BOLD.has(c.localName)));
      props.insertBefore(wEl(doc, 'b'), before || null);
    }
    return props;
  }

  /**
   * The text of [pl.start, pl.end) as new runs, each with the properties
   * of the run it comes from, and those inside the `bold` ranges bold:
   * the result of a citation whose text is kept.
   */
  function keptRuns(doc, model, pl, bold) {
    const out = [];
    for (const rec of pl.runs) {
      const a = Math.max(rec.start, pl.start);
      const b = Math.min(rec.end, pl.end);
      if (b <= a) continue;
      const cuts = [a, b];
      for (const [x, y] of bold) for (const c of [x, y]) if (c > a && c < b) cuts.push(c);
      cuts.sort((m, n) => m - n);
      for (let k = 0; k + 1 < cuts.length; k++) {
        const [x, y] = [cuts[k], cuts[k + 1]];
        const text = model.shown.slice(x, y).replace(/[\t\n]/g, ' ').replace(/￼/g, '');
        if (!text) continue;
        const r = wEl(doc, 'r');
        let rPr = runProps(rec);
        if (bold.some(([u, v]) => x >= u && y <= v)) rPr = withBold(doc, rPr);
        if (rPr) r.appendChild(rPr);
        const t = wEl(doc, 't');
        preserve(t);
        t.textContent = text;
        r.appendChild(t);
        out.push(r);
      }
    }
    return out;
  }

  function randomId(n = 8) {
    const abc = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
    return Array.from(crypto.getRandomValues(new Uint8Array(n)), (b) => abc[b % abc.length]).join('');
  }

  // What joins the numbers of a locator.
  const JOINED = /\s*[–&]\s*|[,;]\s+(?:(?:and|och|og|und|et|samt)\s+)?|\s+(?:and|och|og|und|et|samt)\s+/gu;

  /**
   * A locator as Zotero reads it, and what of it has to go into the suffix.
   * Zotero takes a hyphen for one between two pages unless it is written
   * "\-": "3\-64" comes out as "fig. 3-64", "3-64" as "figs. 3–64". And in
   * a locator with such a hyphen its engine knows only the first of the
   * signs and words that join the numbers: of "3\-64, 3\-65, 3\-66 and
   * 3\-67" it prints "3-64, 3-65, 3-66 3-67". Two of them are right.
   */
  function locatorParts(locator) {
    if (!locator.includes('-')) return [locator, ''];
    const second = [...locator.matchAll(JOINED)][1];
    const end = second ? second.index : locator.length;
    return [locator.slice(0, end).replace(/-/gu, '\\-'), locator.slice(end)];
  }

  /**
   * The Zotero field instruction for one group of references. A citation
   * whose text is kept gets "dontUpdate", which is what Zotero records when
   * you edit a citation's text in Word and keep the change: Refresh leaves
   * its text alone, and still puts its items in the bibliography.
   *
   * A work that the group has twice is one item of the citation, unless
   * something else is said of it the second time: "(Smith 2020, p. 4; Smith
   * 2020, p. 10)" is two. But of "(Smith 2020, p. 4; cf. Smith 2020)" a style
   * that prints an author's years together would print "cf." and no more: the
   * second is then words after the first, as it was typed.
   *
   * A style may sort the works of a citation. It is told not to ("unsorted",
   * as Zotero's own box has it) where their order says something: where words
   * stand with one of them, "(Smith 2019, cited in Jones 2018)", and where
   * one is named in the text and others are not, "Smith (2019; Jones 2018)",
   * whose lone year must not come after Jones.
   *
   * @param {Object} group  a citation as the parser gives it, and the item of each of its refs in `items`
   * @param {string} text   the text the field will show
   * @param {boolean} keep  whether Zotero is to keep that text
   * @param {boolean} raised  whether it is shown raised, "text³"
   */
  function citationInstruction(group, text, keep, raised) {
    const said = new Map(); // item -> what has been said of it
    const citationItems = [];
    // (a suffix that begins with a letter has its space from Zotero, but not after more words of our own)
    const then = (words, suffix) => words + (words && /^[\p{L}&[(]/u.test(suffix || '') ? ' ' : '') + (suffix || '');
    for (const [k, ref] of group.refs.entries()) {
      const item = group.items[k];
      const last = citationItems[citationItems.length - 1];
      const of = [ref.locator ? `${ref.locatorLabel} ${ref.locator}` : '', ref.prefix || '', ref.suffix || ''].join('\n').trim();
      if (said.has(item.itemId) && (!of || said.get(item.itemId).has(of))) continue;
      said.set(item.itemId, (said.get(item.itemId) || new Set()).add(of));
      if (of && !ref.locator && last && last.id === item.itemId) {
        const typed = group.text.slice(ref.span[0] - group.start, ref.span[1] - group.start);
        last.suffix = then(`${last.suffix || ''}; ${ref.prefix}${ref.prefix && !/\s$/u.test(ref.prefix) ? ' ' : ''}${typed}`, ref.suffix);
        continue;
      }
      const ci = { id: item.itemId, uris: [item.uri], itemData: item.csl };
      const [locator, rest] = locatorParts(ref.locator || '');
      if (locator) { ci.locator = locator; ci.label = ref.locatorLabel || 'page'; }
      if (ref.prefix) ci.prefix = ref.prefix;
      if (rest || ref.suffix) ci.suffix = then(rest, ref.suffix);
      if (ref.suppressAuthor) ci['suppress-author'] = true;
      citationItems.push(ci);
    }
    const named = citationItems.filter((ci) => ci['suppress-author']).length;
    const ordered = citationItems.length > 1 && (citationItems.some((ci) => ci.prefix || ci.suffix) || (named > 0 && named < citationItems.length));
    const formatted = raised ? `\\super ${text}\\nosupersub{}` : text; // Zotero keeps it as RTF
    const properties = Object.assign(ordered ? { unsorted: true } : {}, { formattedCitation: formatted, plainCitation: text }, keep ? { dontUpdate: true } : {}, { noteIndex: 0 });
    const json = { citationID: randomId(), properties, citationItems, schema: CSL_SCHEMA };
    return ` ADDIN ZOTERO_ITEM CSL_CITATION ${JSON.stringify(json)} `;
  }

  /**
   * Replace [start, end) of a paragraph with a Zotero field. With
   * how.keep the field keeps the text as it stands, run by run, and Zotero
   * is told to keep it; how.bold are ranges of it to make bold; how.raised
   * says that its text is raised.
   *
   * @returns {{ok: true, deleted: string, inserted: string} | {ok: false, reason: string}}
   */
  function replaceSpan(pkg, model, start, end, group, rev, options, how = {}) {
    let pl = plan(model, start, end);
    if (pl.error) return { ok: false, reason: pl.error };

    // Cut the runs at the span's edges, then read again.
    const cuts = edgesInside(pl.runs, pl.start, pl.end);
    if (cuts.some(holdsFieldCode)) return { ok: false, reason: 'its edge falls inside a field character run' };
    if (cuts.length) {
      model = cutAt(pkg, model, cuts, options);
      pl = plan(model, pl.start, pl.end);
      if (pl.error) return { ok: false, reason: pl.error };
    }

    const doc = model.p.ownerDocument;
    const shown = model.shown.slice(pl.start, pl.end);
    const display = shown.replace(/[\t\n]/g, ' ').replace(/￼/g, '');
    const rPr = how.keep ? null : resultRunProps(pl.runs);
    const kept = how.keep ? keptRuns(doc, model, pl, how.bold || []) : null;

    const last = pl.runs[pl.runs.length - 1].run;
    const marker = doc.createComment('zoterify');
    last.parentNode.insertBefore(marker, last.nextSibling);

    // The old text: a tracked deletion, or gone.
    const groups = [];
    for (const rec of pl.runs) {
      const g = groups[groups.length - 1];
      const prev = g && g[g.length - 1];
      let adjacent = false;
      if (prev && prev.parentNode === rec.run.parentNode) {
        adjacent = true;
        for (let s = prev.nextSibling; s && s !== rec.run; s = s.nextSibling) {
          if (s.nodeType === 1 || (s.nodeType === 3 && s.data.trim())) { adjacent = false; break; }
        }
      }
      if (adjacent) g.push(rec.run); else groups.push([rec.run]);
    }
    const touched = new Set(pl.runs.flatMap((r) => r.containers));
    for (const g of groups) {
      if (rev) {
        const del = wEl(doc, 'del', revisionAttrs(pkg, rev));
        g[0].parentNode.insertBefore(del, g[0]);
        for (const run of g) {
          del.appendChild(run);
          for (const t of Array.from(run.getElementsByTagNameNS(W, 't'))) renameW(t, 'delText');
          for (const t of Array.from(run.getElementsByTagNameNS(W, 'instrText'))) renameW(t, 'delInstrText');
        }
      } else {
        for (const run of g) run.parentNode.removeChild(run);
      }
    }

    // The new field: begin, instruction, separate, text, end -- as Zotero
    // writes it, with the formatting on the text run only.
    const runs = [];
    const fld = (type) => { const r = wEl(doc, 'r'); r.appendChild(wEl(doc, 'fldChar', { fldCharType: type })); return r; };
    runs.push(fld('begin'));
    if (options.created) options.created.add(runs[0]);
    const ir = wEl(doc, 'r');
    const it = wEl(doc, 'instrText');
    preserve(it);
    it.textContent = xmlText(citationInstruction(group, display, !!how.keep, !!how.raised));
    ir.appendChild(it);
    runs.push(ir);
    runs.push(fld('separate'));
    if (kept) {
      runs.push(...kept);
    } else {
      const tr = wEl(doc, 'r');
      if (rPr) tr.appendChild(rPr);
      const t = wEl(doc, 't');
      preserve(t);
      t.textContent = display;
      tr.appendChild(t);
      runs.push(tr);
    }
    runs.push(fld('end'));

    const anchor = splitAfter(pkg, marker, model.p);
    const where = anchor.nextSibling;
    if (rev) {
      const ins = wEl(doc, 'ins', revisionAttrs(pkg, rev));
      for (const r of runs) ins.appendChild(r);
      model.p.insertBefore(ins, where);
    } else {
      for (const r of runs) model.p.insertBefore(r, where);
    }
    marker.parentNode.removeChild(marker);
    if (!rev) {
      for (const c of touched) if (c.parentNode && isEmptyContainer(c)) c.parentNode.removeChild(c);
    }
    markDirty(pkg, model.part);
    return { ok: true, deleted: shown, inserted: display };
  }

  function rebuild(model, options) {
    const stack = model.startStack.map((e) => ({ field: e.field, phase: e.phase }));
    const fresh = buildModel(model.p, stack, options, { next: 1e9 });
    return Object.assign(fresh, { startStack: model.startStack, story: model.story, part: model.part, index: model.index });
  }

  /* ---------------------------------------------------------------------
     settings.xml, people.xml, relationships, content types
     --------------------------------------------------------------------- */

  // CT_Settings children that come before w:trackRevisions (ECMA-376 Part 1,
  // 17.15.1.78). It goes in front of the first child not in this list.
  const SETTINGS_BEFORE_TRACK = new Set(['writeProtection', 'view', 'zoom', 'removePersonalInformation',
    'removeDateAndTime', 'doNotDisplayPageBoundaries', 'displayBackgroundShape', 'printPostScriptOverText',
    'printFractionalCharacterWidth', 'printFormsData', 'embedTrueTypeFonts', 'embedSystemFonts',
    'saveSubsetFonts', 'saveFormsData', 'mirrorMargins', 'alignBordersAndEdges', 'bordersDoNotSurroundHeader',
    'bordersDoNotSurroundFooter', 'gutterAtTop', 'hideSpellingErrors', 'hideGrammaticalErrors',
    'activeWritingStyle', 'proofState', 'formsDesign', 'attachedTemplate', 'linkStyles',
    'stylePaneFormatFilter', 'stylePaneSortMethod', 'documentType', 'mailMerge', 'revisionView']);

  async function setTracking(pkg, on) {
    if (!pkg.settingsPath) {
      if (!on) return;
      pkg.settingsPath = await newPart(pkg, 'settings.xml', `<w:settings xmlns:w="${W}"/>`, `${REL_BASE}settings`, CT_SETTINGS, false);
    }
    const doc = pkg.parts.get(pkg.settingsPath).doc;
    const settings = doc.documentElement;
    const existing = settings.getElementsByTagNameNS(W, 'trackRevisions')[0];
    if (!on) {
      if (existing) { existing.parentNode.removeChild(existing); markDirty(pkg, pkg.settingsPath); }
      return;
    }
    if (existing) {
      if (existing.hasAttributeNS(W, 'val')) existing.removeAttributeNS(W, 'val');
    } else {
      const before = kids(settings).find((c) => !(c.namespaceURI === W && SETTINGS_BEFORE_TRACK.has(c.localName)));
      settings.insertBefore(wEl(doc, 'trackRevisions'), before || null);
    }
    markDirty(pkg, pkg.settingsPath);
  }

  function addRelationship(pkg, type, target) {
    if (!pkg.relsDoc) {
      pkg.relsDoc = parseXml(`<Relationships xmlns="${PKG_RELS}"/>`, pkg.relsPath);
      pkg.parts.set(pkg.relsPath, { doc: pkg.relsDoc, decl: XML_DECL, dirty: true });
    }
    const ids = new Set(relationships(pkg.relsDoc).map((r) => r.id));
    let n = ids.size + 1;
    while (ids.has(`rId${n}`)) n++;
    const r = pkg.relsDoc.createElementNS(PKG_RELS, 'Relationship');
    r.setAttribute('Id', `rId${n}`);
    r.setAttribute('Type', type);
    r.setAttribute('Target', target);
    pkg.relsDoc.documentElement.appendChild(r);
    markDirty(pkg, pkg.relsPath);
    pkg.rels = relationships(pkg.relsDoc);
  }

  async function addOverride(pkg, partName, contentType) {
    const doc = await readPart(pkg, '[Content_Types].xml');
    const has = Array.from(doc.getElementsByTagNameNS(CT_NS, 'Override')).some((o) => o.getAttribute('PartName') === partName);
    if (has) return;
    const o = doc.createElementNS(CT_NS, 'Override');
    o.setAttribute('PartName', partName);
    o.setAttribute('ContentType', contentType);
    doc.documentElement.appendChild(o);
    markDirty(pkg, '[Content_Types].xml');
  }

  /**
   * A new part beside the main document, with its relationship and its
   * content type; its path. `name`, or with `unique` the first of name,
   * name2, name3 ... that the package does not hold.
   */
  async function newPart(pkg, name, rootXml, type, contentType, unique) {
    let path = resolveTarget(pkg.mainPath, name);
    for (let n = 2; unique && (pkg.zip.file(path) || pkg.parts.has(path)); n++) path = resolveTarget(pkg.mainPath, name.replace(/\.xml$/, `${n}.xml`));
    pkg.parts.set(path, { doc: parseXml(rootXml, path), decl: XML_DECL, dirty: true });
    addRelationship(pkg, type, path.slice(dirOf(pkg.mainPath).length));
    await addOverride(pkg, `/${path}`, contentType);
    return path;
  }

  /** List the revision author in word/people.xml, as Word itself does. */
  async function addPerson(pkg, author) {
    if (!pkg.peoplePath) {
      pkg.peoplePath = await newPart(pkg, 'people.xml', `<w15:people xmlns:mc="${MC}" xmlns:w15="${W15}" mc:Ignorable="w15"/>`, REL_PEOPLE, CT_PEOPLE, true);
    }
    const doc = await readPart(pkg, pkg.peoplePath);
    const exists = Array.from(doc.getElementsByTagNameNS(W15, 'person')).some((p) => p.getAttributeNS(W15, 'author') === author);
    if (exists) return;
    const person = newEl(doc, W15, 'w15', 'person', { author });
    person.appendChild(newEl(doc, W15, 'w15', 'presenceInfo', { providerId: 'None', userId: author }));
    doc.documentElement.appendChild(person);
    markDirty(pkg, pkg.peoplePath);
  }

  /* ---------------------------------------------------------------------
     Comments
     --------------------------------------------------------------------- */

  /** word/comments.xml, made with its relationship and content type when
      the document has no comments yet. */
  async function commentsPart(pkg) {
    if (!pkg.commentsPath) {
      pkg.commentsPath = await newPart(pkg, 'comments.xml', `<w:comments xmlns:w="${W}"/>`, `${REL_BASE}comments`, CT_COMMENTS, true);
    }
    return readPart(pkg, pkg.commentsPath);
  }

  /** `s` without what no XML file may hold, such as half of a character of two: one such, and Word opens no part of the document. */
  const xmlText = (s) => s.replace(/[^\t\n\r\u0020-\ud7ff\ue000-\ufffd\u{10000}-\u{10ffff}]/gu, '');

  /** The comment itself, one paragraph per line; its id. */
  async function newComment(pkg, lines, who) {
    const doc = await commentsPart(pkg);
    const id = String(pkg.nextId++);
    const initials = who.author.split(/\s+/).filter(Boolean).map((w) => Array.from(w)[0]).join('').toUpperCase().slice(0, 9);
    const c = wEl(doc, 'comment', { id, author: who.author, date: who.date, initials: initials || 'Z' });
    lines.forEach((line, k) => {
      const p = wEl(doc, 'p');
      if (k === 0) {
        const mark = wEl(doc, 'r');
        mark.appendChild(wEl(doc, 'annotationRef'));
        p.appendChild(mark);
      }
      const r = wEl(doc, 'r');
      const t = wEl(doc, 't');
      preserve(t);
      t.textContent = xmlText(line);
      r.appendChild(t);
      p.appendChild(r);
      c.appendChild(p);
    });
    doc.documentElement.appendChild(c);
    markDirty(pkg, pkg.commentsPath);
    return id;
  }

  const coveredRuns = (model, start, end) => model.runs.filter((r) => r.end > r.start && r.start < end && r.end > start);

  /**
   * A comment on [start, end) of a paragraph. The runs are cut at the
   * edges so the range covers the citation and no more; a citation in the
   * result of a field (an EndNote citation left as it was) gets the range
   * around the whole field, which its program may rewrite. The comment
   * reference goes after the range, outside any hyperlink or insertion it
   * ends in.
   */
  async function addComment(pkg, model, start, end, lines, who, options) {
    let runs = coveredRuns(model, start, end);
    if (!runs.length) return false;
    const cuts = edgesInside(runs, start, end).filter((c) => !holdsFieldCode(c));
    if (cuts.length) {
      model = cutAt(pkg, model, cuts, options);
      runs = coveredRuns(model, start, end);
    }
    let first = runs[0].run;
    let last = runs[runs.length - 1].run;
    const outer = (rec) => (rec.stack.length ? rec.stack[0].field : null);
    const f0 = outer(runs[0]);
    if (f0 && f0.beginRun && model.p.contains(f0.beginRun)) first = f0.beginRun;
    const f1 = outer(runs[runs.length - 1]);
    if (f1 && f1.endRun && model.p.contains(f1.endRun)) last = f1.endRun;

    markAround(model.p, first, last, await newComment(pkg, lines, who));
    markDirty(pkg, model.part);
    return true;
  }

  /** Range marks from before `first` to after `last`, and the comment
      reference after them at the level of the paragraph. */
  function markAround(p, first, last, id) {
    const doc = p.ownerDocument;
    first.parentNode.insertBefore(wEl(doc, 'commentRangeStart', { id }), first);
    const rangeEnd = wEl(doc, 'commentRangeEnd', { id });
    last.parentNode.insertBefore(rangeEnd, last.nextSibling);
    let top = rangeEnd;
    while (top.parentNode !== p) top = top.parentNode;
    const ref = wEl(doc, 'r');
    ref.appendChild(wEl(doc, 'commentReference', { id }));
    p.insertBefore(ref, top.nextSibling);
  }

  /**
   * A comment on a citation in a footnote or endnote goes on the note's
   * mark in the body text instead, its first line saying which citation it
   * is about. Comments belong to the main document: the Open XML SDK does
   * not resolve one anchored inside a note, and that is not worth risking
   * on a document Word must open.
   */
  async function addNoteComment(pkg, analysed, model, text, lines, who) {
    let note = model.p;
    while (note && !(isW(note, 'footnote') || isW(note, 'endnote'))) note = note.parentNode;
    if (!note) return false;
    const noteId = note.getAttributeNS(W, 'id');
    const main = pkg.parts.get(pkg.mainPath).doc;
    const mark = Array.from(main.getElementsByTagNameNS(W, `${note.localName}Reference`)).find((r) => r.getAttributeNS(W, 'id') === noteId);
    const run = mark && mark.parentNode;
    const body = run && analysed.models.find((m) => m.story === 'body' && m.p.contains(run));
    if (!body) return false;
    const where = note.localName === 'footnote' ? 'footnote' : 'endnote';
    markAround(body.p, run, run, await newComment(pkg, [`In the ${where} marked here, at “${text}”:`, ...lines], who));
    markDirty(pkg, pkg.mainPath);
    return true;
  }

  /** A comment at the start of the document: on the first body paragraph
      with text that is not inside a field, before its first run. */
  async function addOpeningComment(pkg, analysed, lines, who) {
    const model = analysed.models.find((m) => m.story === 'body' && m.text.trim() && !m.startStack.length) || analysed.models.find((m) => m.story === 'body');
    if (!model) return false;
    const p = model.p;
    const doc = p.ownerDocument;
    const id = await newComment(pkg, lines, who);
    const at = kids(p).find((c) => !isW(c, 'pPr')) || null;
    const ref = wEl(doc, 'r');
    ref.appendChild(wEl(doc, 'commentReference', { id }));
    for (const node of [wEl(doc, 'commentRangeStart', { id }), wEl(doc, 'commentRangeEnd', { id }), ref]) p.insertBefore(node, at);
    markDirty(pkg, model.part);
    return true;
  }

  /* ---------------------------------------------------------------------
     Writing the citations
     --------------------------------------------------------------------- */

  /** A time as Word writes it: that of the clock on the wall, and a Z after it all the same. */
  const wordDate = (d) => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().replace(/\.\d{3}Z$/, 'Z');

  /**
   * Write Zotero fields for resolved citations into an opened package.
   *
   * @param {Object} pkg        from open()
   * @param {Object} analysed   from analyse(pkg, options) -- must be the
   *                            reading the citations were found in
   * @param {Array<{para: number, start: number, end: number, refs: Array, items: Array, problem: ?string}>} groups
   *        groups as zoterify-parse.js finds them, each with the library item
   *        every reference resolves to (null when it is unresolved)
   * @param {{track: boolean, keepTracking: boolean, author: string, recode: Object, date?: Date, boldNames?: boolean,
   *          commentText?: function(Object, string, boolean): ?Array<string>,
   *          summaryText?: function({written: Array, skipped: Array}): ?Array<string>}} options
   *        commentText, when given, is asked for the lines of a comment on
   *        each group left as text -- with the reason, and whether it was the
   *        writer that refused it -- and summaryText for a comment at the
   *        start of the document
   * @returns {Promise<{written: Array, skipped: Array<{group, reason, commented}>, summarised: boolean}>}
   *
   * A citation by abbreviated name ("the Data report", "(Data report,
   * Section 6.1)") keeps its text: no citation style prints the name, so a
   * Refresh would otherwise turn "the Data report" into "the (SKB 2010)".
   * With boldNames the names in it are made bold.
   */
  async function writeCitations(pkg, analysed, groups, options) {
    const who = { author: xmlText(options.author || '') || 'Zoterify', date: wordDate(options.date || new Date()) };
    const rev = options.track ? who : null;
    const jobs = groups.map((g) => ({
      group: g, model: g.para, start: g.start, end: g.end,
      reason: g.problem || (g.items.some((it) => !it) ? 'not every reference in it is resolved yet' : null),
    }));
    // Later positions first, so earlier offsets in the paragraph hold.
    jobs.sort((a, b) => (a.model - b.model) || (b.start - a.start) || (b.end - a.end));
    const written = [];
    const skipped = [];
    const opts = Object.assign({}, options, { created: new WeakSet() });
    let comments = 0;
    for (const job of jobs) {
      let reason = job.reason;
      if (!reason) {
        const names = job.group.refs.filter((ref) => ref.abbrev);
        const how = { keep: names.length > 0, bold: options.boldNames ? names.filter((ref) => ref.at).map((ref) => ref.at) : [], raised: job.group.style === 'raised' };
        const res = replaceSpan(pkg, rebuild(analysed.models[job.model], opts), job.start, job.end, job.group, rev, opts, how);
        if (res.ok) { written.push({ group: job.group, deleted: res.deleted, inserted: res.inserted }); continue; }
        reason = res.reason;
      }
      const entry = { group: job.group, reason, commented: false };
      const lines = options.commentText ? options.commentText(job.group, reason, !job.reason) : null;
      if (lines && lines.length) {
        const model = analysed.models[job.model];
        const from = Number.isInteger(job.group.authorStart) ? Math.min(job.group.authorStart, job.start) : job.start;
        entry.commented = model.story === 'body'
          ? await addComment(pkg, rebuild(model, opts), from, job.end, lines, who, opts)
          : await addNoteComment(pkg, analysed, model, model.shown.slice(from, job.end), lines, who);
        if (entry.commented) comments++;
      }
      skipped.push(entry);
    }
    skipped.sort((a, b) => (a.group.para - b.group.para) || (a.group.start - b.group.start));
    const result = { written, skipped, summarised: false };
    const summary = options.summaryText ? options.summaryText(result) : null;
    if (summary && summary.length) result.summarised = await addOpeningComment(pkg, analysed, summary, who);
    if ((written.length && rev) || comments || result.summarised) await addPerson(pkg, who.author);
    await setTracking(pkg, !!options.keepTracking);
    return result;
  }

  /** What was changed in a package, for the check: the parts edited or
      made; the first of the ids given to changes and comments; and those of
      them that the pieces of a change that was there before were given. */
  const edits = (pkg) => ({ parts: [...pkg.parts].filter(([, part]) => part.dirty).map(([path]) => path), since: pkg.since, pieces: pkg.pieces });

  /** The edited package as bytes. Parts that were not touched are copied. */
  async function save(pkg) {
    const serializer = new XMLSerializer();
    for (const [path, part] of pkg.parts) {
      if (!part.dirty) continue;
      const xml = serializer.serializeToString(part.doc).replace(/^\s*<\?xml[^>]*\?>\s*/, '');
      // No folder entries: an OPC package has none, and the original had none.
      pkg.zip.file(path, `${part.decl}\r\n${xml}`, { createFolders: false });
    }
    return pkg.zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE', compressionOptions: { level: 6 } });
  }

  return { open, analyse, elsewhere, inventory, writeCitations, edits, save, partText, citationInstruction };
}));
