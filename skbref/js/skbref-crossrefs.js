/* ==========================================================================
   SKB REFERENCE CHECKER — crossrefs

   The document's own figures, tables, sections, appendices and equations,
   and where its text names them: numbers that lead nowhere, figures nobody
   mentions, numbers given twice or skipped, fields Word could not resolve.

   One of the skbref-*.js classic scripts, which share one global scope
   (README-skbref.md has the load order).
   ========================================================================== */
'use strict';

const HYPHEN_IN_NUMBER = '[-\\u2010\\u2011]';
/* 3-7, 3.7, 12, A-1, B2-3. */
const ELEMENT_NUMBER = String.raw`(?:[A-Z]${HYPHEN_IN_NUMBER}?)?\d+(?:(?:${HYPHEN_IN_NUMBER}{1,2}|\.)\d+)*`;

/* What a number is called in the text and in a caption or a heading. */
const ELEMENT_KINDS = {
  figure: { names: String.raw`Figures?|Figs?\.|Figur(?:er|en|erna)?|Bild(?:er)?`, number: ELEMENT_NUMBER, label: ['Figure', 'Figur'] },
  table: { names: String.raw`Tables?|Tabs?\.|Tabell(?:er|en|erna)?`, number: ELEMENT_NUMBER, label: ['Table', 'Tabell'] },
  section: { names: String.raw`Sections?|Sects?\.|Subsections?|Avsnitt(?:en)?|Chapters?|Chaps?\.|Kapitel|Kap\.`, number: String.raw`(?:[A-Z]\.?)?\d+(?:\.\d+)*`, label: ['Section', 'Avsnitt'] },
  appendix: { names: 'Appendix|Appendices|Bilag(?:a|or|orna)', number: String.raw`(?:[A-Z]|\d{1,2})(?![\p{L}\d])`, label: ['Appendix', 'Bilaga'] },
  equation: { names: String.raw`Equations?|Eqs?\.|Eqns?\.|Ekvation(?:er|en|erna)?|Ekv\.`, number: String.raw`(?:\(${ELEMENT_NUMBER}[a-z]?\)|${ELEMENT_NUMBER})`, label: ['Equation', 'Ekvation'] }
};

/* Between two numbers of one mention: "3-1, 3-2 and 3-4", "3-1 to 3-4". */
const NUMBER_SEPARATOR = String.raw`\s*(?:,\s*(?:and|och|or|eller)?|;|&|/|(?:and|och|or|eller|to|till|through)\b|[–-])\s*`;
const RANGE_SEPARATOR = /^\s*(?:to|till|through|[–-])\s*$/;

/* The names in the text, "figur 3-1" as well as "Figur 3-1". */
const namesInText = names => names.replace(/(?<!\p{L})\p{Lu}/gu, letter => `[${letter}${letter.toLowerCase()}]`);

/* The end of a number in the text. "A section 10 m long", "5 kap. 3 §" and
   "Section 3.3, 62.0 % of it" name one number less than they hold. */
const NUMBER_ENDS = String.raw`(?![\p{L}\d]|\.\d)(?!\s*(?:§|%|°|(?:${LONG_UNIT}|m)(?![\p{L}\d])))`;

const MENTION_PATTERNS = Object.entries(ELEMENT_KINDS).map(([kind, { names, number }]) => ({
  kind,
  /* "Figure 3-7a" is Figure 3-7: a letter after the number is a part. */
  mention: new RegExp(String.raw`(?<![\p{L}\d])(?:${namesInText(names)})\s*(${number}[a-z]?${NUMBER_ENDS}(?:${NUMBER_SEPARATOR}${number}[a-z]?${NUMBER_ENDS})*)`, 'gu'),
  number: new RegExp(String.raw`(${number})[a-z]?(?![\p{L}\d])`, 'gu')
}));

/* The number a figure is known by, whichever dash or point it is written
   with: "3–7", "3.7" and "3-7" are one figure. */
function elementKey(kind, number) {
  const plain = String(number).replace(/[()\s]/g, '').replace(/[\u2010-\u2015\u2212]+|--+/g, '-').replace(/(?<=\d)[a-z]$/, '').toUpperCase();
  return kind === 'section' ? plain.replace(/^([A-Z])(?=\d)/, '$1.') : plain.replace(/\./g, '-');
}

/* The chapter a number is in: "3" of 3-7 and of 3.2.1; '' of a plain 7. */
function elementChapter(key) { return key.match(/^([A-Z]|\d+)[-.]/)?.[1] || ''; }

/* ── What the document has ────────────────────────────────────────────────── */

const CAPTION_START = new RegExp(String.raw`^\s*(Figure|Fig\.|Figur|Bild|Table|Tabell)\s+(${ELEMENT_NUMBER.replaceAll(HYPHEN_IN_NUMBER, '[-\\u2010-\\u2015]')}|\d+[\u2013\u2014]\d+)(?![\p{L}\d])`, 'u');
const CAPTION_STYLE = /caption|beskrivning|figurtext|tabelltext|bildtext|figuretext|tabletext/;
/* What follows the number in a sentence, and never in a caption. */
const SENTENCE_AFTER_NUMBER = /^[a-z]?\s*(?:\([^)]{0,60}\)\s*)?(?:(?:and|och|to|till|in|i|of|av|for|för|as|som|below|above|nedan|ovan)\s|,|\)|[;–-]|(?:also\s+|clearly\s+|further\s+)?(?:shows?|presents?|gives?|illustrates?|displays?|lists?|summari[sz]es?|provides?|contains?|is|are|was|were|can|could|may|has|have|compares?|describes?|depicts?|indicates?|demonstrates?|includes?|visar|redovisar|ger|presenterar|innehåller|är|illustrerar|sammanfattar|beskriver|återger|kan|har)\b)/iu;

/*
  The captions of figures and tables: {kind, number, key, paragraph, label}.
  A paragraph that begins "Figure 3-7" is one if Word counts it (a SEQ
  field) or its style says so, or, where no such caption has the number, if
  it goes on as no sentence would.
*/
function readCaptions(paragraphs) {
  const captions = [], guessed = new Set();
  for (const paragraph of paragraphs) {
    const text = paragraph.text || '';
    if (paragraph.isReferenceList || CONTENTS_STYLE.test(paragraph.style || '')) continue;
    const match = text.match(CAPTION_START);
    if (!match) continue;
    const counted = (paragraph.fields || []).some(field => /^SEQ$/i.test(field.type || '') || /^\s*SEQ\s/i.test(field.instruction || ''));
    const after = text.slice(match[0].length);
    /* A line of a contents list ends with its page: "Figure 3-7 … 41". */
    if (!counted && /(?:\.{4,}|\t)\s*\d+\s*$/.test(text)) continue;
    if (!counted && !CAPTION_STYLE.test(paragraph.style || '') && (SENTENCE_AFTER_NUMBER.test(after) || text.length > 1500 || !after.trim() && !/bold/.test(paragraph.style || ''))) continue;
    const kind = /^[Tt]/.test(match[1]) ? 'table' : 'figure';
    const caption = { kind, number: match[2], key: elementKey(kind, match[2]), paragraph, label: `${match[1]} ${match[2]}`, end: match[0].length };
    if (!counted && !CAPTION_STYLE.test(paragraph.style || '')) guessed.add(caption);
    captions.push(caption);
  }
  const certain = new Set(captions.filter(caption => !guessed.has(caption)).map(({ kind, key }) => `${kind} ${key}`));
  return captions.filter(caption => !guessed.has(caption) || !certain.has(`${caption.kind} ${caption.key}`));
}

/* The numbered headings, by section key, and the appendices, by letter. */
function readNumberedHeadings(paragraphs) {
  const sections = new Map(), appendices = new Map();
  for (const paragraph of paragraphs) {
    if (!headingLevel(paragraph.style || '') && !Number.isInteger(paragraph.outlineLevel)) continue;
    const text = String(paragraph.text || '').trim();
    if (!text || CONTENTS_STYLE.test(paragraph.style || '')) continue;
    const appendix = `${paragraph.number || ''} ${text}`.trim().match(/^(?:Appendix|Bilaga)\s+([A-Z]|\d{1,2})(?![\p{L}\d.])/iu);
    if (appendix) appendices.set(appendix[1].toUpperCase(), paragraph);
    const number = String(paragraph.number || text.match(/^(?:[A-Z]\.?)?\d{1,2}(?:\.\d{1,3})*(?=\.?\s+\p{L})/u)?.[0] || '').replace(/\.$/, '');
    if (/^(?:[A-Z]\.?)?\d+(?:\.\d+)*$/.test(number)) sections.set(elementKey('section', number), paragraph);
    else if (/^[A-Z]$/.test(number)) appendices.set(number, paragraph);
  }
  return { sections, appendices };
}

/* The chapters a file has no more than the heading of: one chapter of a
   report is written in a file with the others' headings for the numbers. */
function chaptersWithoutText(paragraphs, sections) {
  const heads = new Map([...sections].filter(([key]) => !key.includes('.')).map(([key, paragraph]) => [paragraph, key]));
  const lines = new Map();
  let chapter = null;
  for (const paragraph of paragraphs) {
    if (heads.has(paragraph)) lines.set(chapter = heads.get(paragraph), 0);
    else if (chapter && paragraph.text?.trim()) lines.set(chapter, lines.get(chapter) + 1);
  }
  return new Set([...lines].filter(([, count]) => count < 3).map(([key]) => key));
}

/* The equations numbered at the right margin, "(4-5)" at a paragraph's end,
   or in a caption of their own, "Equation 4-5". */
const EQUATION_NUMBER = new RegExp(String.raw`(?:(?:^|[\t\s])\(|^(?:Equation|Eq\.|Ekvation|Ekv\.)\s*\(?)(${ELEMENT_NUMBER})[a-z]?\)?\s*$`);

function readEquationNumbers(paragraphs) {
  const equations = new Set();
  for (const { text = '' } of paragraphs) {
    const match = text.match(EQUATION_NUMBER);
    if (match && text.length < 400) equations.add(elementKey('equation', match[1]));
  }
  return equations;
}

/* ── What the text names ──────────────────────────────────────────────────── */

const ANY_ELEMENT = Object.values(ELEMENT_KINDS).map(({ names }) => namesInText(names)).join('|');
/* "in Öhman and Odén (2018)", "of the PSAR", "in the Data report": the
   number is another work's. "in this report" and "in Section 3" are not. */
const OF_ANOTHER_WORK_AFTER = new RegExp(String.raw`^\)?(?:\s*\([^()]{0,40}\))?\s*,?\s*(?:in|of|from|by|to|i|av|från|ur|till)\s+\(?(?!(?:this|the\s+present|the\s+current|denna|detta|den\s+här|föreliggande|${ANY_ELEMENT})(?![\p{L}]))(?:(?:the|their|its|that|his|her|an?|den|det|deras)\s+)?(?:\p{Lu}|(?:[\p{Ll}-]+\s+){0,5}(?:reports?|rapport(?:en)?|guide|assessment|documents?|regulations?|standard|publication|paper|study|föreskrift\p{L}*|\p{Ll}*(?:lag|balk|förordning)(?:en)?)(?![\p{L}]))`, 'u');
/* "(SKB 2019, Section 10.2)", "SSMFS 2008:21 Section 6", "the Data
   report, Table 3-1", "(TR-10-52) / Table 6-90", "(Smith in prep., Figure
   6-8)", "(Smith 201X, Chapter 5)". */
const CITATION_AFTER = /^[a-z]?\s*\((?:see\s+|från\s+|from\s+|after\s+|efter\s+)?\p{Lu}[^()]*(?:1[89]|20)\d{2}[a-z]?\)/u;
const OF_ANOTHER_WORK_BEFORE = new RegExp(String.raw`(?:(?:1[89]|20)(?:\d{2}[a-z]?|\d{2}-\d{1,3}|\dX|XX)|\bin\s+(?:prep\.?|preparation|press)|${SKB_REPORT_NUMBER}|\d:\d{1,4}|\b(?:report|rapport(?:en)?|guide|handbook|PSAR|Publication\s+\d+))(?:\s+ver\.?\s*[\d.]+)?\s*[)\]]?\s*[,:;/]?\s*(?:general\s+advice\s*(?:to|on)?\s*)?\(?$`, 'iu');

/*
  Where a paragraph names figures, tables, sections, appendices and
  equations of the document's own: {kind, key, start, end, through}, where
  through holds the keys of a range between its ends.
*/
function readMentions(paragraph, dashed) {
  const text = paragraph.text || '', mentions = [];
  for (const { kind, mention, number } of MENTION_PATTERNS) {
    for (const match of text.matchAll(mention)) {
      const listStart = match.index + match[0].length - match[1].length;
      mentions.push({ kind, start: match.index, end: match.index + match[0].length, listStart, list: match[1], number });
    }
  }
  mentions.sort((a, b) => a.start - b.start);
  const own = [];
  let foreignEnd = -1, last = null;
  for (const { kind, start, end, listStart, list, number } of mentions) {
    const before = text.slice(Math.max(0, start - 60), start);
    /* What follows one of another work's goes with it: "(SKB 2019, Section
       3.1, Figure 3-2)", "TR-11-01, Table 7-7 to Table 7-10". */
    const goesOn = foreignEnd >= 0 && /^[\s,&]*(?:and|och|to|till|through|–)?\s*$/.test(text.slice(foreignEnd, start));
    const after = OF_ANOTHER_WORK_AFTER.test(text.slice(end, end + 160));
    if (goesOn || after || OF_ANOTHER_WORK_BEFORE.test(before)) {
      /* "Table 3-9 and Table 3-10 of the Initial state report". */
      for (let from = start; after && own.length && /^\s*(?:,|and|och|&)\s*$/.test(text.slice(own.at(-1).end, from));) from = own.pop().at;
      foreignEnd = end;
      last = null;
      continue;
    }
    /* "Figure C-1 to Figure C-5". */
    if (last?.kind === kind && RANGE_SEPARATOR.test(text.slice(last.end, start))) last.through = keysBetween(last.key, elementKey(kind, list.match(new RegExp(number.source, 'u'))?.[1] || ''));
    const numbers = [...list.matchAll(number)].map(found => ({ key: elementKey(kind, found[1]), start: listStart + found.index, end: listStart + found.index + found[0].length }));
    for (let index = 0; index < numbers.length; index++) {
      const { key, start: from, end: to } = numbers[index];
      const next = numbers[index + 1];
      /* "in Figure 6-2, 5000 AD and 11 000 AD in Figure 6-8"; and "Figure
         3-2and", where only the 3 is read as a number. */
      if (dashed[kind] && !key.includes('-') && (index || /^[-\u2010\u2011]\d/.test(text.slice(to)))) continue;
      const range = next && RANGE_SEPARATOR.test(text.slice(to, next.start));
      /* "Figure 3–7" where the figures are numbered by chapter. */
      if (range && dashed[kind] && /^\d+$/.test(key) && /^\d+$/.test(next.key)) {
        own.push({ kind, key: `${key}-${next.key}`, start: from, end: next.end, through: [], at: start });
        index++;
        continue;
      }
      own.push({ kind, key, start: from, end: to, through: range ? keysBetween(key, next.key) : [], at: start });
    }
    last = own.at(-1);
  }
  return own;
}

/* 3-7 to 3-10 is 3-8 and 3-9 between; none where the two differ before
   their last number. */
function keysBetween(first, last) {
  const [, head, from] = first.match(/^(.*?)(\d+)$/) || [], [, otherHead, to] = last.match(/^(.*?)(\d+)$/) || [];
  if (from === undefined || head !== otherHead || to - from > 200) return [];
  return Array.from({ length: Math.max(0, to - from - 1) }, (_, index) => `${head}${Number(from) + index + 1}`);
}

/* ── The checks ───────────────────────────────────────────────────────────── */

const BROKEN_FIELD = /(?:Error!\s*(?:Reference source not found|Bookmark not defined|No text of specified style in document|Not a valid \p{L}+[^.]*)|Fel!\s*(?:Hittar inte referenskälla|Bokmärket är inte definierat|Det finns ingen text med angivet format i dokumentet|Ogiltig[^.]*))\.?/giu;

/*
  Everything the check finds, and the captions it read, which the page
  lists too. A document may be one chapter of a report, so a number is
  missed only in a chapter the document has, or in a document that is whole.
*/
function checkCrossReferences(paragraphs, capabilities = FULL_CAPABILITIES) {
  const issues = [];
  const body = paragraphs.filter(paragraph => !paragraph.isReferenceList && !CONTENTS_STYLE.test(paragraph.style || ''));
  const main = body.filter(paragraph => !/(?:footnotes|endnotes|comments|header\d*|footer\d*)\.xml$/.test(paragraph.sourcePart || ''));
  const captions = readCaptions(main);
  const { sections, appendices } = readNumberedHeadings(main);
  const equations = readEquationNumbers(main);
  const keys = { figure: new Set(), table: new Set(), section: new Set(sections.keys()), appendix: new Set(appendices.keys()), equation: equations };
  const captionParagraphs = new Set(captions.map(({ paragraph }) => paragraph));
  for (const { kind, key } of captions) keys[kind].add(key);
  const dashed = Object.fromEntries(Object.entries(keys).map(([kind, set]) => [kind, [...set].some(key => key.includes('-'))]));
  const chapters = new Set([...sections.keys()].map(key => key.split('.')[0]));
  for (const { key } of captions) if (elementChapter(key)) chapters.add(elementChapter(key));
  /* A chapter saved by itself has its sections and not its own heading. */
  for (const chapter of [...chapters]) keys.section.add(chapter);
  const whole = ['1', '2', '3'].every(chapter => sections.has(chapter));
  /* An equation's number is read by its place on the line, a heading by its
     style and a caption's end by its paragraph, which a PDF has none of. */
  const guessing = capabilities['field-codes'] === false;
  const enough = { figure: 1, table: 1, section: guessing ? Infinity : 3, appendix: 1, equation: guessing ? Infinity : 3 };
  const headingsOnly = chaptersWithoutText(main, sections);
  /* A chapter with no numbered sections at all is one left out of the file. */
  const hasChapter = (kind, key) => {
    const chapter = elementChapter(key);
    if (headingsOnly.has(chapter)) return false;
    if (kind === 'section' && chapter) return [...sections.keys()].some(other => other !== key && other.startsWith(`${chapter}.`));
    return whole || !chapter && kind !== 'section' || chapters.has(chapter || key);
  };

  const at = (paragraph, start, end, context) => ({
    match: paragraph.text.slice(start, end), paragraph,
    context: context || contextAround(paragraph.text, start, end, 70), matchStart: start, matchEnd: end
  });

  const mentioned = new Set();
  let linked = 0;
  const typed = [], missing = new Map(), found = new Map();
  const add = (map, kind, item) => (map.get(kind) || map.set(kind, []).get(kind)).push(item);
  for (const paragraph of body) {
    for (const match of (paragraph.text || '').matchAll(BROKEN_FIELD)) issues.push(checkIssue('brokenField', at(paragraph, match.index, match.index + match[0].length)));
    const caption = captionParagraphs.has(paragraph) ? captions.find(item => item.paragraph === paragraph) : null;
    for (const mention of readMentions(paragraph, dashed)) {
      if (caption && mention.start < caption.end) continue;
      const { kind, key, start, end, through } = mention;
      for (const each of [key, ...through]) mentioned.add(`${kind} ${each}`);
      const name = `${ELEMENT_KINDS[kind].label[paragraph.language === 'sv' ? 1 : 0]} ${paragraph.text.slice(start, end)}`;
      if (keys[kind].size >= enough[kind] && !keys[kind].has(key) && hasChapter(kind, key) && !CITATION_AFTER.test(paragraph.text.slice(end, end + 160))) {
        add(missing, kind, checkIssue('noTarget', { ...at(paragraph, mention.at, end), description: key === '0'
          ? `“${name}” is what Word writes for a cross-reference to a paragraph that has no number.`
          : `The document has no ${name}.` }));
        continue;
      }
      if (keys[kind].has(key)) add(found, kind, key);
      if (capabilities['field-codes'] === false || kind === 'equation') continue;
      const inField = (paragraph.fields || []).some(field => /^(?:REF|PAGEREF|HYPERLINK|NOTEREF)$/i.test(field.type || '') && field.start <= start && field.end >= end - 1);
      if (inField) linked++; else if (keys[kind].has(key)) typed.push({ paragraph, mention, name });
    }
  }
  /* Where most of a kind lead nowhere, it is the reading of what the
     document has that fails, and not the text. */
  for (const [kind, list] of missing) if (list.length <= (found.get(kind)?.length || 0)) issues.push(...list);
  if (linked > typed.length) {
    for (const { paragraph, mention } of typed) issues.push(checkIssue('typedNumber', at(paragraph, mention.at, mention.end)));
  }

  const seen = new Map();
  for (const caption of captions) {
    const { kind, key, label, paragraph, end } = caption;
    const place = at(paragraph, 0, end, contextAround(paragraph.text, 0, end, 120));
    const id = `${kind} ${key}`;
    if (seen.has(id)) {
      if (!/\b(?:cont(?:inued|\.|’d|'d)?|forts(?:ättning|\.)?)\b/i.test(paragraph.text.slice(end, end + 60)) && !/\(forts|\(cont/i.test(paragraph.text)) {
        issues.push(checkIssue('numberTwice', { ...place, description: `Two ${kind}s are numbered ${label}.` }));
      }
      continue;
    }
    seen.set(id, caption);
    if (!mentioned.has(id)) issues.push(checkIssue('neverMentioned', { ...place, description: `${label} is not mentioned in the text.` }));
    if (kind === 'figure' && !guessing && paragraph.text.trim().length > end + 3 && !/[.!?…:)”"]\s*$/.test(paragraph.text)) {
      const stop = paragraph.text.trimEnd().length, from = Math.max(end, stop - 24);
      /* The last words, from the start of one. */
      issues.push(checkIssue('captionStop', at(paragraph, from + paragraph.text.slice(from, stop).match(/^\S*\s+(?=\S)/)?.[0].length || from, stop)));
    }
  }

  /* The numbers of a chapter run 1, 2, 3 … in the order of the document. */
  for (const kind of ['figure', 'table']) {
    const byChapter = new Map();
    for (const caption of captions.filter(item => item.kind === kind)) {
      const chapter = elementChapter(caption.key), number = Number(caption.key.match(/(\d+)$/)[1]);
      if (!byChapter.has(chapter)) byChapter.set(chapter, new Map());
      if (!byChapter.get(chapter).has(number)) byChapter.get(chapter).set(number, caption);
    }
    for (const numbers of byChapter.values()) {
      let expected = 1;
      for (const number of [...numbers.keys()].sort((a, b) => a - b)) {
        const caption = numbers.get(number);
        if (number > expected && number - expected < 20) {
          const name = missing => caption.label.replace(/\d+$/, String(missing));
          const gap = number - expected === 1 ? name(expected) : `${name(expected)} to ${name(number - 1).replace(/^\D+\s/, '')}`;
          issues.push(checkIssue('numberSkipped', { ...at(caption.paragraph, 0, caption.end, contextAround(caption.paragraph.text, 0, caption.end, 120)), description: `There is no ${gap} before ${caption.label}.` }));
        }
        expected = number + 1;
      }
    }
  }
  return { issues, captions };
}
