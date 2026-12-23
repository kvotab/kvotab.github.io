/* ==========================================================================
   SKB REFERENCE CHECKER — docx

   Reading a .docx: run properties, the style chain for language and bold,
   the paragraph model everything downstream consumes, and the parts of the
   archive it is read from.

   One of the skbref-*.js classic scripts, which share one global scope; the
   four-space indent is deliberate (README-skbref.md says why).
   ========================================================================== */
'use strict';

    const WORD_NS = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
    const MC_NS = 'http://schemas.openxmlformats.org/markup-compatibility/2006';
    const MATH_NS = 'http://schemas.openxmlformats.org/officeDocument/2006/math';

    const NO_WORD_FILE = 'It is damaged, or no Word file. If Word opens it, save it there under a new name and open that.';

    /* XML as a document. Of a file that breaks off in the middle a browser
       gives what comes before the break, which would be checked as if it were
       the whole report. */
    function parseXml(xml) {
      const doc = new DOMParser().parseFromString(xml, 'application/xml');
      if (doc.getElementsByTagName('parsererror').length) throw new Error(NO_WORD_FILE);
      return doc;
    }

    /* Whether an element lies inside an element of this namespace and name. */
    function within(node, namespace, name) {
      for (let ancestor = node.parentNode; ancestor; ancestor = ancestor.parentNode) {
        if (ancestor.nodeType === 1 && ancestor.namespaceURI === namespace && ancestor.localName === name) return true;
      }
      return false;
    }

    /*
      The child element of node with this name, or null. Properties are read
      from an element's own children and never from its descendants: below a
      run's properties lies the formatting a tracked change replaced
      (w:rPrChange), and below a paragraph that anchors a text box lie the
      text box's own paragraphs, runs and properties.
    */
    function wChild(node, name) {
      for (let child = node?.firstChild; child; child = child.nextSibling) {
        if (child.nodeType === 1 && child.namespaceURI === WORD_NS && child.localName === name) return child;
      }
      return null;
    }
    function wVal(node) { return node ? node.getAttribute('w:val') ?? node.getAttributeNS(WORD_NS, 'val') : null; }

    /*
      A toggle property (bold, italic, underline) of a set of properties: true
      or false where they set it, null where they say nothing. "Not set" has
      to stay distinct from "off", because Word resolves a property down a
      chain of styles and only an explicit value ends the search: a style that
      switches bold on would otherwise be cancelled by every ancestor that
      never mentioned it.
    */
    function wToggle(props, name) {
      const node = wChild(props, name);
      if (!node) return null;
      const value = wVal(node);
      return value === null || !['0', 'false', 'none', 'off'].includes(String(value).toLowerCase());
    }

    function normaliseWordLanguage(value) {
      const language = String(value || '').trim().toLowerCase().replace('_','-');
      if (/^sv(?:-|$)/.test(language)) return 'sv';
      if (/^en(?:-|$)/.test(language)) return 'en';
      return language ? 'other' : 'unknown';
    }

    /* The language a set of run properties names, 'unknown' when none. */
    function wordLanguage(props) {
      const raw = wVal(wChild(props, 'lang')) || '';
      return { language: normaliseWordLanguage(raw), raw };
    }

    function countLetters(value) {
      return (String(value || '').match(/\p{L}/gu) || []).length;
    }

    function inferLanguageFromText(value) {
      const words = String(value || '').toLowerCase().match(/\p{L}+/gu) || [];
      if (words.length < 3) return { language: 'unknown', confidence: 0, evidence: { sv:0, en:0 } };
      const svWords = new Set(['och','att','som','inte','är','för','med','av','till','den','det','en','ett','kan','ska','har','från','vid','eller','samt']);
      const enWords = new Set(['and','that','which','not','is','are','for','with','of','to','the','a','an','can','shall','has','from','at','or']);
      let sv=0,en=0; for(const word of words){if(svWords.has(word))sv++;if(enWords.has(word))en++;}
      const total=sv+en; if(total<2 || sv===en)return{language:'unknown',confidence:0,evidence:{sv,en}};
      const language=sv>en?'sv':'en'; return{language,confidence:Math.min(.75,Math.max(.5,Math.abs(sv-en)/total)),evidence:{sv,en}};
    }

    /* An outline level as a number, 0 to 9, or null where none is given. */
    function outlineLevelValue(node) {
      const value = Number.parseInt(wVal(node), 10);
      return value >= 0 && value <= 9 ? value : null;
    }

    /* styles.xml as the resolvers below read it: each style's own language,
       bold and outline level, what it is based on, the default styles and
       the document defaults. */
    function parseWordStyles(xml) {
      const model = {
        styles: new Map(),
        defaultStyles: { paragraph: '', character: '' },
        docDefault: { language: 'unknown', raw: '', source: 'none' },
        docDefaultBold: null
      };
      if (!xml) return model;
      const doc = parseXml(xml);
      const attribute = (node, name) => node.getAttribute(`w:${name}`) || node.getAttributeNS(WORD_NS, name) || '';
      for (const node of doc.getElementsByTagNameNS(WORD_NS, 'style')) {
        const id = attribute(node, 'styleId');
        if (!id) continue;
        const rPr = wChild(node, 'rPr');
        const language = wordLanguage(rPr);
        const name = wVal(wChild(node, 'name')) || id;
        /* Word's own heading styles are named "heading 1" to "heading 9" in
           every language, and are headings even where no level is written. */
        const builtInHeading = name.match(/^heading ([1-9])$/i);
        const style = {
          id,
          basedOn: wVal(wChild(node, 'basedOn')) || '',
          type: attribute(node, 'type'),
          isDefault: ['1', 'true'].includes(attribute(node, 'default').toLowerCase()),
          name,
          language: language.language, rawLanguage: language.raw,
          bold: wToggle(rPr, 'b'),
          outlineLevel: outlineLevelValue(wChild(wChild(node, 'pPr'), 'outlineLvl'))
            ?? (builtInHeading ? Number(builtInHeading[1]) - 1 : null),
          /* The list a style numbers its paragraphs by (skbref-places.js). */
          numId: wVal(wChild(wChild(wChild(node, 'pPr'), 'numPr'), 'numId')),
          numLevel: wordNumber(wChild(wChild(wChild(node, 'pPr'), 'numPr'), 'ilvl'))
        };
        model.styles.set(id, style);
        if (style.isDefault && Object.hasOwn(model.defaultStyles, style.type)) model.defaultStyles[style.type] = id;
      }
      const defaults = wChild(wChild(doc.getElementsByTagNameNS(WORD_NS, 'docDefaults')[0], 'rPrDefault'), 'rPr');
      const language = wordLanguage(defaults);
      model.docDefault = { language: language.language, raw: language.raw, source: 'document default' };
      model.docDefaultBold = wToggle(defaults, 'b');
      return model;
    }

    /* The first value that a style, or a style it is based on, gives: read
       turns a style into a value, or null where the style says nothing. */
    function styleChainValue(id, model, read) {
      const visited = new Set();
      for (let style = model.styles.get(id); style && !visited.has(style.id); style = model.styles.get(style.basedOn)) {
        visited.add(style.id);
        const value = read(style);
        if (value !== null) return value;
      }
      return null;
    }
    const styleBold = style => typeof style.bold === 'boolean' ? style.bold : null;
    const styleLanguage = style => style.language === 'unknown' ? null
      : { language: style.language, raw: style.rawLanguage, source: `${style.type || 'style'} style: ${style.name} (${style.id})` };
    function resolveStyleLanguage(id, model) { return styleChainValue(id, model, styleLanguage); }

    /*
      A paragraph's outline level, 0 for a top-level heading, or null for
      body text (level 9): its own, else its style's, following w:basedOn. A
      custom heading style, such as SKB's "Appendix Rubrik", is usually based
      on one of Word's.
    */
    function resolveOutlineLevel(pPr, model) {
      const level = outlineLevelValue(wChild(pPr, 'outlineLvl'))
        ?? styleChainValue(wVal(wChild(pPr, 'pStyle')) || model.defaultStyles.paragraph, model, style => style.outlineLevel);
      return level === 9 ? null : level;
    }

    /*
      Where a run's properties come from, in the order Word's resolution is
      taken here: the run's own formatting, its character style, the
      paragraph mark's own formatting, the paragraph's style, the document
      default. The first that says anything decides.
    */
    function runPropertySources(run, paragraph, model) {
      const rPr = wChild(run, 'rPr');
      const pPr = wChild(paragraph, 'pPr');
      return {
        rPr,
        characterStyle: wVal(wChild(rPr, 'rStyle')) || model.defaultStyles.character,
        paragraphRPr: wChild(pPr, 'rPr'),
        paragraphStyle: wVal(wChild(pPr, 'pStyle')) || model.defaultStyles.paragraph
      };
    }

    function resolveRunBold(sources, model) {
      return wToggle(sources.rPr, 'b')
        ?? styleChainValue(sources.characterStyle, model, styleBold)
        ?? wToggle(sources.paragraphRPr, 'b')
        ?? styleChainValue(sources.paragraphStyle, model, styleBold)
        ?? model.docDefaultBold === true;
    }

    function resolveRunLanguage(sources, model) {
      const own = wordLanguage(sources.rPr);
      if (own.language !== 'unknown') return { ...own, source: 'run direct formatting' };
      const character = resolveStyleLanguage(sources.characterStyle, model);
      if (character) return character;
      const mark = wordLanguage(sources.paragraphRPr);
      if (mark.language !== 'unknown') return { ...mark, source: 'paragraph direct formatting' };
      const paragraphStyle = resolveStyleLanguage(sources.paragraphStyle, model);
      if (paragraphStyle) return paragraphStyle;
      if (model.docDefault.language !== 'unknown') return model.docDefault;
      return { language: 'unknown', raw: '', source: 'no language metadata' };
    }

    /*
      Character formatting that the writing guides care about. Superscript,
      subscript, italic and underline carry meaning in chapters 4 and 5 of
      1469987 and cannot be seen in the plain text alone. Bold comes from the
      style chain as well as from the run: a run with no formatting of its own
      can still be bold through its style.
    */
    function runFormatting(sources, model) {
      const vertAlign = String(wVal(wChild(sources.rPr, 'vertAlign')) || '').toLowerCase();
      return {
        sup: vertAlign === 'superscript',
        sub: vertAlign === 'subscript',
        italic: wToggle(sources.rPr, 'i') === true,
        underline: wToggle(sources.rPr, 'u') === true,
        /* As Zotero underlines a citation it has yet to update. */
        dashed: wVal(wChild(sources.rPr, 'u')) === 'dash',
        bold: resolveRunBold(sources, model)
      };
    }

    function classifyParagraphLanguage(text, metadata) {
      const counts={sv:0,en:0,other:0,unknown:0,...metadata.counts};
      const totalLetters=Math.max(1,countLetters(text));
      const markedTotal=counts.sv+counts.en+counts.other;
      const metadataCoverage=Math.min(1,markedTotal/totalLetters);
      const inferred=inferLanguageFromText(text);
      if(markedTotal>0&&metadataCoverage>=.5){
        const ranked=[['sv',counts.sv],['en',counts.en],['other',counts.other]].sort((a,b)=>b[1]-a[1]);
        const dominance=ranked[0][1]/markedTotal;
        if(dominance>=.7)return{language:ranked[0][0],confidence:dominance*metadataCoverage,evidence:counts,source:'word-language',metadataCoverage};
        return{language:'mixed',confidence:Math.max(.5,1-dominance),evidence:counts,source:'word-language',metadataCoverage};
      }
      if(inferred.language!=='unknown')return{language:inferred.language,confidence:Math.min(.75,Math.max(inferred.confidence,metadataCoverage*.6)),evidence:{...counts,inferredSv:inferred.evidence.sv,inferredEn:inferred.evidence.en},source:markedTotal?'word-language+text-fallback':'text-fallback',metadataCoverage};
      if(markedTotal>0){const ranked=[['sv',counts.sv],['en',counts.en],['other',counts.other]].sort((a,b)=>b[1]-a[1]),dominance=ranked[0][1]/markedTotal;return{language:dominance>=.7?ranked[0][0]:'mixed',confidence:dominance*metadataCoverage,evidence:counts,source:'sparse-word-language',metadataCoverage};}
      return{language:'unknown',confidence:0,evidence:counts,source:'unknown',metadataCoverage:0};
    }

    function calculateDocumentLanguage(paragraphs) {
      const distribution = { sv: 0, en: 0, other: 0, unknown: 0, mixed: 0 };
      let mixedParagraphs = 0;
      for (const paragraph of paragraphs) {
        const letters = countLetters(paragraph.text);
        if (paragraph.language === 'mixed') {
          mixedParagraphs++;
          const evidence = paragraph.languageEvidence || {};
          const marked = (evidence.sv || 0) + (evidence.en || 0) + (evidence.other || 0);
          if (marked) {
            distribution.sv += evidence.sv || 0;
            distribution.en += evidence.en || 0;
            distribution.other += evidence.other || 0;
            distribution.unknown += Math.max(0, letters - marked);
          } else distribution.mixed += letters;
        } else if (['sv', 'en', 'other'].includes(paragraph.language)) distribution[paragraph.language] += letters;
        else distribution.unknown += letters;
      }
      const total=Object.values(distribution).reduce((a,b)=>a+b,0),known=distribution.sv+distribution.en+distribution.other,ranked=[['sv',distribution.sv],['en',distribution.en],['other',distribution.other]].sort((a,b)=>b[1]-a[1]),dominantShare=total?ranked[0][1]/total:0,knownCoverage=total?known/total:0;
      return{language:dominantShare>=.7&&knownCoverage>=.7?ranked[0][0]:knownCoverage>=.5?'mixed':'unknown',confidence:dominantShare,knownCoverage,distribution,mixedParagraphs,totalLetters:total};
    }

    function languageAtRange(paragraph,start,end) {
      const overlaps=(paragraph.languageRanges||[]).filter(range=>range.start<end&&start<range.end&&['sv','en'].includes(range.language));
      if(!overlaps.length)return{language:paragraph.language,confidence:paragraph.languageConfidence||0};
      const counts={sv:0,en:0};for(const range of overlaps)counts[range.language]+=Math.max(0,Math.min(end,range.end)-Math.max(start,range.start));
      const total=counts.sv+counts.en;if(!total)return{language:paragraph.language,confidence:paragraph.languageConfidence||0};
      const language=counts.sv===counts.en?'mixed':counts.sv>counts.en?'sv':'en';return{language,confidence:Math.max(counts.sv,counts.en)/total};
    }

    /*
      The paragraphs of one part of a .docx (document.xml, footnotes.xml …),
      in document order. A text box's paragraphs are paragraphs of their own,
      after the one the text box is anchored in, and are read once: Word
      writes a drawing twice, the second time (mc:Fallback) for programs
      that cannot read the first.

      A paragraph has the number Word writes before it and the table, row and
      cell it is in (skbref-places.js).
    */
    function parseDocXml(xml, stylesXml = '', numberingXml = '') {
      const doc = parseXml(xml);
      const styleModel = parseWordStyles(stylesXml);
      const numbering = parseNumbering(numberingXml);
      const numberOf = createNumberCounter(), tableOf = createTableCounter();
      const nodes = [...doc.getElementsByTagNameNS(WORD_NS, 'p')].filter(node => !within(node, MC_NS, 'Fallback'));
      return nodes.map((node, index) => {
        const pPr = wChild(node, 'pPr');
        const extracted = extractTextFromParagraph(node, styleModel);
        const leadingTrim = extracted.text.length - extracted.text.trimStart().length;
        const text = extracted.text.trim();
        /* Word gives no number to a paragraph whose mark a tracked change took
           away, which is part of the one after it, nor to one that holds
           nothing but a section's end. */
        const unnumbered = wChild(wChild(pPr, 'rPr'), 'del') || !text && wChild(pPr, 'sectPr');
        const listed = unnumbered ? null : paragraphNumbering(pPr, styleModel, numbering);
        const table = tableOf(node);
        const note = wAncestor(node, 'footnote') || wAncestor(node, 'endnote');
        /* Offsets into the text as extracted, moved into the trimmed text,
           and a language range's text with them. */
        const trimmed = ranges => ranges.map(range => {
          const start = Math.max(0, range.start - leadingTrim);
          const end = Math.max(0, Math.min(text.length, range.end - leadingTrim));
          return 'text' in range ? { ...range, start, end, text: text.slice(start, end) } : { ...range, start, end };
        }).filter(range => range.end > range.start);
        const fields = extracted.fields.map(field => ({ ...field, start: Math.max(0, field.start - leadingTrim), end: Math.min(text.length, Math.max(0, field.end - leadingTrim)) }));
        const language = classifyParagraphLanguage(text, { counts: extracted.languageCounts });
        return {
          text, fields, formatSpans: trimmed(extracted.formatSpans),
          equations: extracted.equations.map(equation => ({ ...equation, at: Math.max(0, equation.at - leadingTrim) })),
          style: (wVal(wChild(pPr, 'pStyle')) || '').toLowerCase(),
          outlineLevel: resolveOutlineLevel(pPr, styleModel),
          number: listed ? numberOf(listed) : '',
          isInTable: within(node, WORD_NS, 'tbl'), table,
          noteId: note ? note.getAttribute('w:id') ?? note.getAttributeNS(WORD_NS, 'id') : null,
          numId: wVal(wChild(wChild(pPr, 'numPr'), 'numId')) || '', index,
          language: language.language, languageConfidence: language.confidence,
          languageEvidence: language.evidence, languageRanges: trimmed(extracted.languageRanges)
        };
      });
    }

    /* The parts of a .docx read besides the main document, in the order they
       are taken. */
    const AUXILIARY_PARTS = ['footnotes', 'endnotes', 'comments', 'header', 'footer'];
    const PARTS_READ = new Set(['officeDocument', 'styles', 'numbering', ...AUXILIARY_PARTS]);

    /* The archive of a .docx. Word keeps a file that has a password, and one
       in the form it had before 2007, as a file of another kind. */
    async function unzipWordFile(bytes) {
      try {
        return await JSZip.loadAsync(bytes);
      } catch (error) {
        const older = bytes.byteLength > 8 && new DataView(bytes).getUint32(0) === 0xD0CF11E0;
        throw new Error(older
          ? 'It is protected by a password, or it is an older Word file (.doc) under another name. In Word, save it without the password as “Word Document (.docx)” and open that.'
          : NO_WORD_FILE);
      }
    }

    /*
      The parts that one part of a .docx, or the file itself (path ''), names
      as its own, of those that are read: {type, path}, "styles" and
      "word/styles.xml". They mostly go by those names, but a file that Word
      on the web has written may have "word/document2.xml".
    */
    async function relatedParts(zip, path) {
      const folder = path.slice(0, path.lastIndexOf('/') + 1);
      const xml = await zip.file(`${folder}_rels/${path.slice(folder.length)}.rels`)?.async('string');
      const parts = [...(xml ? parseXml(xml).getElementsByTagNameNS('*', 'Relationship') : [])]
        .map(node => ({ type: (node.getAttribute('Type') || '').split('/').at(-1), target: node.getAttribute('Target') || '' }))
        .filter(({ type }) => PARTS_READ.has(type))
        .map(({ type, target }) => ({ type, path: new URL(target, `file:///${folder}`).pathname.slice(1) }));
      return uniqueBy(parts.filter(part => zip.file(part.path)), part => part.path);
    }

    /*
      The notes, comments, headers and footers among a document's parts, in
      order, "Header 2" before "Header 10": each with the name a finding in it
      says it is in, and the one the page knows it by.
    */
    function auxiliaryParts(parts) {
      return parts.filter(({ type }) => AUXILIARY_PARTS.includes(type)).map(({ type, path }) => {
        const number = /^(?:header|footer)$/.test(type) ? path.match(/(\d+)\.xml$/i)?.[1] || '' : '';
        return { type, path, number, sourcePart: `word/${type}${number}.xml`, label: `${type[0].toUpperCase()}${type.slice(1)} ${number}`.trim() };
      }).sort((a, b) => AUXILIARY_PARTS.indexOf(a.type) - AUXILIARY_PARTS.indexOf(b.type) || a.number - b.number);
    }

    /* The number Word shows for each footnote or endnote, by its id: the
       notes are counted by their marks in the text, but for one with a mark
       of its own. */
    function noteNumbers(docXml, kind) {
      const numbers = new Map();
      for (const [mark] of docXml.matchAll(new RegExp(`<\\w+:${kind}Reference\\b[^>]*>`, 'g'))) {
        const id = mark.match(/\bid="(-?\d+)"/)?.[1];
        if (id !== undefined && !numbers.has(id) && !/customMarkFollows="(?:1|true|on)"/.test(mark)) numbers.set(id, numbers.size + 1);
      }
      return numbers;
    }

    /*
      A .docx as paragraphs: the main document's, and apart from them those
      of its footnotes, endnotes, comments, headers and footers, in that
      order; and the file's bytes. Each paragraph knows its part, by the name
      the page has for it (sourcePart) and the file's own (partPath), its place
      in the part (localIndex) and its place in the whole (index).
    */
    async function readDocxDocument(file) {
      const bytes = await file.arrayBuffer();
      const zip = await unzipWordFile(bytes);
      setProgress(15);
      say('Unzipping .docx…');
      const mainPath = (await relatedParts(zip, '')).find(({ type }) => type === 'officeDocument')?.path || 'word/document.xml';
      const docXml = await zip.file(mainPath)?.async('string');
      if (!docXml?.includes(WORD_NS)) {
        throw new Error(docXml?.includes('http://purl.oclc.org/ooxml/wordprocessingml/main')
          ? 'It is saved as “Strict Open XML Document”, which this page does not read. In Word, save it as “Word Document (.docx)” and open that.'
          : NO_WORD_FILE);
      }
      const parts = await relatedParts(zip, mainPath);
      const contentOf = async type => { const part = parts.find(item => item.type === type); return part ? zip.file(part.path).async('string') : ''; };
      const stylesXml = await contentOf('styles'), numberingXml = await contentOf('numbering');
      setProgress(30);
      say('Parsing document…');
      await yieldToBrowser();
      const paragraphs = parseDocXml(docXml, stylesXml, numberingXml);
      for (const paragraph of paragraphs) {
        Object.assign(paragraph, { localIndex: paragraph.index, sourcePart: 'word/document.xml', partPath: mainPath, sourceLabel: 'Main document' });
      }
      const auxiliaryParagraphs = [];
      for (const { type, path, sourcePart, label } of auxiliaryParts(parts)) {
        const base = paragraphs.length + auxiliaryParagraphs.length;
        const numbers = /notes$/.test(type) ? noteNumbers(docXml, type.slice(0, -1)) : new Map();
        for (const paragraph of parseDocXml(await zip.file(path).async('string'), stylesXml)) {
          Object.assign(paragraph, {
            localIndex: paragraph.index, index: base + paragraph.index,
            sourcePart, partPath: path, sourceLabel: label, noteNumber: numbers.get(paragraph.noteId) || 0
          });
          auxiliaryParagraphs.push(paragraph);
        }
      }
      return { paragraphs, auxiliaryParagraphs, bytes };
    }

    /*
      What a paragraph's text passes by: properties, which are not text (a
      paragraph's tab stops are w:tab elements in its w:pPr); what a tracked
      change took away (w:del, w:moveFrom), as Word shows the document with
      its changes accepted; and a text box's content, whose paragraphs are
      paragraphs of their own.
    */
    const NOT_PARAGRAPH_TEXT = new Set(['pPr', 'rPr', 'del', 'moveFrom', 'txbxContent']);

    /* What a run's character elements stand for in the text. */
    const RUN_CHARACTERS = { tab: '\t', ptab: '\t', br: ' ', cr: ' ', noBreakHyphen: '-' };

    /*
      The Symbol font's characters from 0x20 on, as Unicode's table of the
      font gives them (VENDORS/APPLE/SYMBOL.TXT): 0xB4 is ×, 0x61 α. A
      glyph with no character of its own is U+FFFC.
    */
    const SYMBOL_FONT = [
      /* 0x20 */ ' !\u2200#\u2203%&\u220D()\u2217+,\u2212./',
      /* 0x30 */ '0123456789:;<=>?',
      /* 0x40 */ '\u2245\u0391\u0392\u03A7\u0394\u0395\u03A6\u0393\u0397\u0399\u03D1\u039A\u039B\u039C\u039D\u039F',
      /* 0x50 */ '\u03A0\u0398\u03A1\u03A3\u03A4\u03A5\u03C2\u03A9\u039E\u03A8\u0396[\u2234]\u22A5_',
      /* 0x60 */ '\uFFFC\u03B1\u03B2\u03C7\u03B4\u03B5\u03C6\u03B3\u03B7\u03B9\u03D5\u03BA\u03BB\u03BC\u03BD\u03BF',
      /* 0x70 */ '\u03C0\u03B8\u03C1\u03C3\u03C4\u03C5\u03D6\u03C9\u03BE\u03C8\u03B6{|}\u223C\uFFFC',
      /* 0x80 */ '\uFFFC\uFFFC\uFFFC\uFFFC\uFFFC\uFFFC\uFFFC\uFFFC\uFFFC\uFFFC\uFFFC\uFFFC\uFFFC\uFFFC\uFFFC\uFFFC',
      /* 0x90 */ '\uFFFC\uFFFC\uFFFC\uFFFC\uFFFC\uFFFC\uFFFC\uFFFC\uFFFC\uFFFC\uFFFC\uFFFC\uFFFC\uFFFC\uFFFC\uFFFC',
      /* 0xa0 */ '\u20AC\u03D2\u2032\u2264\u2044\u221E\u0192\u2663\u2666\u2665\u2660\u2194\u2190\u2191\u2192\u2193',
      /* 0xb0 */ '\u00B0\u00B1\u2033\u2265\u00D7\u221D\u2202\u2022\u00F7\u2260\u2261\u2248\u2026\u23D0\u23AF\u21B5',
      /* 0xc0 */ '\u2135\u2111\u211C\u2118\u2297\u2295\u2205\u2229\u222A\u2283\u2287\u2284\u2282\u2286\u2208\u2209',
      /* 0xd0 */ '\u2220\u2207\u00AE\u00A9\u2122\u220F\u221A\u22C5\u00AC\u2227\u2228\u21D4\u21D0\u21D1\u21D2\u21D3',
      /* 0xe0 */ '\u25CA\u3008\u00AE\u00A9\u2122\u2211\u239B\u239C\u239D\u23A1\u23A2\u23A3\u23A7\u23A8\u23A9\u23AA',
      /* 0xf0 */ '\uFFFC\u3009\u222B\u2320\u23AE\u2321\u239E\u239F\u23A0\u23A4\u23A5\u23A6\u23AB\u23AC\u23AD\uFFFC'
    ].join('');

    /*
      The character a symbol (w:sym) stands for: a Symbol-font character as
      itself; any other font's, a Wingdings arrow, as an object replacement
      character: something stands there, and it is no space. Word gives the
      character in the private-use area, 0xF0B4 for 0xB4.
    */
    function symbolCharacter(node) {
      let code = parseInt(node.getAttribute('w:char') || '', 16);
      if (code >= 0xF000 && code <= 0xF0FF) code -= 0xF000;
      const symbolFont = (node.getAttribute('w:font') || '').trim().toLowerCase() === 'symbol';
      return symbolFont && code >= 0x20 && code <= 0xFF ? SYMBOL_FONT[code - 0x20] : '\uFFFC';
    }

    /* What a text can hold that is never seen and would stand between two
       words: marks of the writing's direction, which some copies of Word put
       before the number of a cross-reference, and places for a line to break. */
    const INVISIBLE_CHARACTERS = /[\u200b\u200e\u200f\u202a-\u202e\u2060\u2066-\u2069\ufeff]/g;

    /*
      A paragraph's text as one string, and, in offsets into it, the field
      codes in it, the formatting of each run, the equations, which are no
      part of the text, and the language of each run with the letters in each
      language. Text and ranges come from one walk, so the ranges cannot drift
      from the text: a tab is one character in both.
    */
    function extractTextFromParagraph(node, styleModel) {
      let text = '';
      const stack = [];
      const extractedFields = [];
      const formatSpans = [];
      const equations = [];
      const languageRanges = [];
      const languageCounts = { sv: 0, en: 0, other: 0, unknown: 0 };
      let hyperlinkDepth = 0;
      let runDepth = 0;
      /* Not in a field's code, which Word does not show. */
      const add = characters => { if (!stack.some(field => field.start === null)) text += characters; };
      (function walk(parent) {
        for (let child = parent.firstChild; child; child = child.nextSibling) {
          if (child.nodeType !== 1) continue;
          if (child.namespaceURI !== WORD_NS) {
            if (child.namespaceURI === MATH_NS && child.localName === 'oMath') {
              equations.push({ at: text.length, text: [...child.getElementsByTagNameNS(MATH_NS, 't')].map(({ textContent }) => textContent).join('') });
            }
            if (child.namespaceURI !== MC_NS || child.localName !== 'Fallback') walk(child);
            continue;
          }
          if (NOT_PARAGRAPH_TEXT.has(child.localName)) continue;
          if (child.localName === 'hyperlink') {
            hyperlinkDepth++; walk(child); hyperlinkDepth--; continue;
          }
          if (child.localName === 'r') {
            const start = text.length;
            const sources = runPropertySources(child, node, styleModel);
            const formatting = runFormatting(sources, styleModel);
            runDepth++; walk(child); runDepth--;
            if (text.length === start) continue;
            formatSpans.push({ start, end: text.length, inHyperlink: hyperlinkDepth > 0, ...formatting });
            /* A run inside a run (a ruby's, East Asian phonetic text) is
               part of the outer run's text. */
            if (runDepth === 0) {
              const language = resolveRunLanguage(sources, styleModel);
              const runText = text.slice(start);
              const letters = countLetters(runText);
              languageCounts[language.language] = (languageCounts[language.language] || 0) + letters;
              const previous = languageRanges.at(-1);
              if (previous && previous.end === start && previous.language === language.language && previous.source === language.source) {
                previous.end = text.length; previous.letters += letters; previous.text += runText;
              } else {
                languageRanges.push({ start, end: text.length, language: language.language, rawLanguage: language.raw, source: language.source, letters, text: runText });
              }
            }
            continue;
          }
          if (child.localName === 'fldChar') {
            const type = child.getAttribute('w:fldCharType');
            if (type === 'begin') {
              stack.push({ instruction: '', start: null });
            } else if (type === 'separate' && stack.length) {
              stack.at(-1).start = text.length;
            } else if (type === 'end' && stack.length) {
              const field = stack.pop();
              const instruction = field.instruction.replace(/\s+/g, ' ').trim();
              extractedFields.push({
                type: instruction.match(/^([A-Z]+)/i)?.[1]?.toUpperCase() || 'FIELD',
                instruction,
                /* What the field shows: the text from its separator on. */
                result: field.start === null ? '' : text.slice(field.start),
                start: field.start ?? text.length,
                end: text.length,
                isZoteroCitation: /^ADDIN\s+ZOTERO_ITEM\s+CSL_CITATION\b/i.test(instruction),
                isZoteroBibliography: /^ADDIN\s+ZOTERO_BIBL\b/i.test(instruction)
              });
            }
          } else if (child.localName === 'instrText' && stack.length) {
            stack.at(-1).instruction += child.textContent || '';
          } else if (child.localName === 'sym') {
            add(symbolCharacter(child));
          } else if (Object.hasOwn(RUN_CHARACTERS, child.localName)) {
            add(RUN_CHARACTERS[child.localName]);
          } else if (child.localName === 't') {
            add((child.textContent || '').replace(INVISIBLE_CHARACTERS, ''));
          } else walk(child);
        }
      })(node);
      return { text, fields: extractedFields, formatSpans, equations, languageRanges, languageCounts };
    }
