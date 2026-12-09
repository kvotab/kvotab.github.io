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

    /* styles.xml as the resolvers below read it: each style's own language
       and bold, what it is based on, the default styles and the document
       defaults. */
    function parseWordStyles(xml) {
      const model = {
        styles: new Map(),
        defaultStyles: { paragraph: '', character: '' },
        docDefault: { language: 'unknown', raw: '', source: 'none' },
        docDefaultBold: null
      };
      if (!xml) return model;
      const doc = new DOMParser().parseFromString(xml, 'application/xml');
      const attribute = (node, name) => node.getAttribute(`w:${name}`) || node.getAttributeNS(WORD_NS, name) || '';
      for (const node of doc.getElementsByTagNameNS(WORD_NS, 'style')) {
        const id = attribute(node, 'styleId');
        if (!id) continue;
        const rPr = wChild(node, 'rPr');
        const language = wordLanguage(rPr);
        const style = {
          id,
          basedOn: wVal(wChild(node, 'basedOn')) || '',
          type: attribute(node, 'type'),
          isDefault: ['1', 'true'].includes(attribute(node, 'default').toLowerCase()),
          name: wVal(wChild(node, 'name')) || id,
          language: language.language, rawLanguage: language.raw,
          bold: wToggle(rPr, 'b')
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

    /* The paragraphs of one part of a .docx (document.xml, footnotes.xml …). */
    function parseDocXml(xml, stylesXml = '') {
      const doc = new DOMParser().parseFromString(xml, 'application/xml');
      const styleModel = parseWordStyles(stylesXml);
      const paragraphs = [...doc.getElementsByTagNameNS(WORD_NS, 'p')].map((node, index) => {
        const pPr = wChild(node, 'pPr');
        const extracted = extractTextFromParagraph(node, styleModel);
        const leadingTrim = extracted.text.length - extracted.text.trimStart().length;
        const text = extracted.text.trim();
        /* Offsets into the text as extracted, moved into the trimmed text. */
        const trimmed = ranges => ranges.map(range => ({
          ...range,
          start: Math.max(0, range.start - leadingTrim),
          end: Math.max(0, Math.min(text.length, range.end - leadingTrim))
        })).filter(range => range.end > range.start);
        const language = classifyParagraphLanguage(text, { counts: extracted.languageCounts });
        let isInTable = false;
        for (let ancestor = node.parentNode; ancestor && !isInTable; ancestor = ancestor.parentNode) {
          isInTable = ancestor.nodeType === 1 && ancestor.namespaceURI === WORD_NS && ancestor.localName === 'tbl';
        }
        return {
          text, fields: extracted.fields, formatSpans: trimmed(extracted.formatSpans),
          style: (wVal(wChild(pPr, 'pStyle')) || '').toLowerCase(),
          isInTable,
          numId: wVal(wChild(wChild(pPr, 'numPr'), 'numId')) || '', index,
          language: language.language, languageConfidence: language.confidence,
          languageEvidence: language.evidence, languageRanges: trimmed(extracted.languageRanges)
        };
      });
      assignSections(paragraphs);
      return paragraphs;
    }

    /* The parts of a .docx read besides the main document. */
    const AUXILIARY_PART_RE = /^word\/(?:(footnotes|endnotes|comments)|(header|footer)(\d+))\.xml$/i;

    /* What a finding in such a part says it is in: "Footnotes", "Header 2". */
    function auxiliaryPartLabel(partName) {
      const [, whole, numbered, number] = partName.match(AUXILIARY_PART_RE);
      const name = (whole || numbered).toLowerCase();
      const label = name[0].toUpperCase() + name.slice(1);
      return numbered ? `${label} ${number}` : label;
    }

    /*
      A .docx as paragraphs: the main document's, and apart from them those
      of its footnotes, endnotes, comments, headers and footers, in the order
      the archive lists the parts. Each paragraph knows its part, its place in
      the part (localIndex) and its place in the whole (index).
    */
    async function readDocxDocument(file) {
      const zip = await JSZip.loadAsync(await file.arrayBuffer());
      setProgress(15);
      showStatus('Unzipping .docx…');
      const docXml = await zip.file('word/document.xml')?.async('string');
      if (!docXml) throw new Error('word/document.xml not found — is this a valid .docx?');
      const stylesXml = await zip.file('word/styles.xml')?.async('string') || '';
      setProgress(30);
      showStatus('Parsing document…');
      await yieldToBrowser();
      const paragraphs = parseDocXml(docXml, stylesXml);
      for (const paragraph of paragraphs) {
        Object.assign(paragraph, { localIndex: paragraph.index, sourcePart: 'word/document.xml', sourceLabel: 'Main document' });
      }
      const auxiliaryParagraphs = [];
      for (const partName of Object.keys(zip.files).filter(name => AUXILIARY_PART_RE.test(name))) {
        const label = auxiliaryPartLabel(partName);
        const base = paragraphs.length + auxiliaryParagraphs.length;
        for (const paragraph of parseDocXml(await zip.file(partName).async('string'), stylesXml)) {
          Object.assign(paragraph, {
            localIndex: paragraph.index, index: base + paragraph.index,
            sourcePart: partName, sourceLabel: label,
            documentRegion: 'auxiliary', regionLabel: label
          });
          auxiliaryParagraphs.push(paragraph);
        }
      }
      return { paragraphs, auxiliaryParagraphs };
    }

    /*
      A paragraph's text as one string, and, in offsets into it, the field
      codes in it, the formatting of each run, and the language of each run
      with the letters in each language. Text and ranges come from one walk,
      so the ranges cannot drift from the text: a tab is one character in
      both.
    */
    function extractTextFromParagraph(node, styleModel) {
      let text = '';
      const stack = [];
      const extractedFields = [];
      const formatSpans = [];
      const languageRanges = [];
      const languageCounts = { sv: 0, en: 0, other: 0, unknown: 0 };
      let hyperlinkDepth = 0;
      let runDepth = 0;
      (function walk(parent) {
        for (let child = parent.firstChild; child; child = child.nextSibling) {
          if (child.nodeType !== 1) continue;
          if (child.namespaceURI !== WORD_NS) { walk(child); continue; }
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
            /* A run inside a run (a text box's) is part of the outer run's text. */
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
              stack.push({ instruction: '', result: '', inResult: false, start: null, end: null });
            } else if (type === 'separate' && stack.length) {
              const field = stack.at(-1);
              field.inResult = true;
              field.start = text.length;
            } else if (type === 'end' && stack.length) {
              const field = stack.pop();
              field.end = text.length;
              const instruction = field.instruction.replace(/\s+/g, ' ').trim();
              const isZoteroCitation = /^ADDIN\s+ZOTERO_ITEM\s+CSL_CITATION\b/i.test(instruction);
              const isZoteroBibliography = /^ADDIN\s+ZOTERO_BIBL\b/i.test(instruction);
              extractedFields.push({
                type: instruction.match(/^([A-Z]+)/i)?.[1]?.toUpperCase() || 'FIELD',
                instruction, result: field.result,
                start: field.start ?? field.end ?? text.length,
                end: field.end ?? text.length,
                isZoteroCitation, isZoteroBibliography
              });
            }
          } else if (child.localName === 'instrText' && stack.length) {
            stack.at(-1).instruction += child.textContent || '';
          } else if (child.localName === 'tab') {
            text += '\t';
          } else if (child.localName === 'br' || child.localName === 'cr') {
            text += ' ';
          } else if (child.localName === 't') {
            const value = child.textContent || '';
            text += value;
            for (const field of stack) if (field.inResult) field.result += value;
          } else walk(child);
        }
      })(node);
      return { text, fields: extractedFields, formatSpans, languageRanges, languageCounts };
    }
