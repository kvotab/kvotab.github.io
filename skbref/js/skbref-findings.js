/* ==========================================================================
   SKB REFERENCE CHECKER — findings

   Everything the checks found, as one list: which rule, how it weighs, where
   in the document as its reader finds it, and what is ticked off. The views,
   the exports and the Word comments all read this list.

   One of the skbref-*.js classic scripts, which share one global scope
   (README-skbref.md has the load order).
   ========================================================================== */
'use strict';

/* How a finding weighs, by the severity its rule gives it. */
const LEVELS = Object.freeze({
  fix: { label: 'To correct', about: 'A guide says otherwise, or something does not lead where it should.' },
  judge: { label: 'To judge', about: 'Often right as it stands: read the place and decide.' },
  minor: { label: 'Minor', about: 'A small thing about form.' }
});
function levelOf(severity) {
  return severity === 'review' ? 'judge' : severity === 'info' ? 'minor' : 'fix';
}

/* ── The rules, as one list ───────────────────────────────────────────────── */

/* What a rule or a finding is about: the rules of a pack do not say. */
function topicOf(rule) { return rule.topic || (rule.packName === OWN_PACK_NAME ? 'own' : 'terminology'); }

/* Where a rule comes from, as a reader would look it up. */
function guideReference(rule) {
  const number = SKB_GUIDE_NUMBERS[rule.source];
  if (number) return `SKBdoc ${number}${rule.at ? `, ${/^\d/.test(rule.at) ? 'section ' : ''}${rule.at}` : ''}`;
  if (rule.source === 'page') return 'This page’s own check, not from a guide';
  return rule.packName || 'SKB Harvard, as this page reads it';
}

let catalogue = null;
/* The rule packs have changed: the list is made again when it is asked for. */
function rulesChanged() { catalogue = null; }

/*
  Every rule the page has, by its id: {id, name, description, topic, level,
  guide, family, rule}. A check that is code may share its id with a rule of
  a pattern, where the two look for the same thing.
*/
function ruleCatalogue() {
  if (catalogue) return catalogue;
  catalogue = new Map();
  const add = (rules, family) => {
    for (const rule of rules) {
      if (catalogue.has(rule.id)) continue;
      catalogue.set(rule.id, {
        id: rule.id, name: rule.label, description: rule.description, topic: topicOf(rule),
        level: levelOf(rule.severity), guide: guideReference(rule), family, rule
      });
    }
  };
  const coded = Object.values(CODED_CHECKS);
  add(coded.filter(rule => rule.topic === 'match'), 'match');
  add(coded.filter(rule => rule.topic !== 'match'), 'official');
  add(OFFICIAL_SKB_TEXT_RULES, 'official');
  add(POTENTIAL_INVALID_CITATION_RULES, 'citation');
  add(activeReviewRules(), 'review');
  return catalogue;
}

/* ── Where things are ─────────────────────────────────────────────────────── */

/*
  The document's headings, in order: {level, title, paragraph, chapter},
  where chapter is the heading of the first level it stands under. Each
  paragraph gets .heading, the last heading at or before it.
*/
function readOutline(paragraphs) {
  const outline = [];
  const levelIn = paragraph => {
    if (!String(paragraph.text || '').trim() || CONTENTS_STYLE.test(paragraph.style || '')) return 0;
    return headingLevel(paragraph.style || '') || (Number.isInteger(paragraph.outlineLevel) ? paragraph.outlineLevel + 1 : 0);
  };
  const top = Math.min(...paragraphs.map(levelIn).filter(Boolean));
  let heading = null, chapter = null;
  for (const paragraph of paragraphs) {
    const level = levelIn(paragraph);
    if (level) {
      heading = { level, title: headingTitle(paragraph).replace(/\s+/g, ' ').trim(), paragraph, chapter: null };
      if (level === top) chapter = heading;
      heading.chapter = chapter;
      outline.push(heading);
    }
    paragraph.heading = heading;
  }
  return outline;
}

/* The part of a Word file that is not its running text, by name: "Footnotes",
   "Header 2"; '' for the text itself and for a PDF's pages. */
function partName(item) {
  const part = item.sourcePart || 'word/document.xml';
  return part === 'word/document.xml' || /^pdf\/page/.test(part) ? '' : item.sourceLabel || part;
}

/*
  Where a finding is, as a reader of the document finds it: the chapter it is
  counted under, the numbered heading above it, and the table or the page.
*/
function describePlace(item, paragraph, tables) {
  const part = partName(item);
  const heading = paragraph?.heading || null;
  const page = /^pdf\/page-(\d+)/.exec(item.sourcePart || '')?.[1];
  const table = paragraph?.table ? [tables.get(paragraph.table.id) || 'table', `row ${paragraph.table.row + 1}`].join(', ') : '';
  const note = paragraph?.noteNumber ? `${part.replace(/s$/, '')} ${paragraph.noteNumber}` : '';
  const detail = [note || part, page ? `page ${page}` : '', part ? '' : table].filter(Boolean).join(' · ');
  return {
    chapter: part || heading?.chapter?.title || (heading ? heading.title : 'Before the first heading'),
    heading: part ? '' : heading?.title || '',
    detail: detail.charAt(0).toUpperCase() + detail.slice(1)
  };
}

/* ── From citations and entries ───────────────────────────────────────────── */

/* What a citation has at its place in the text. */
function citationPlace(citation, paragraphs) {
  const paragraph = paragraphs[citation.paraIndex] || null;
  const start = Number.isFinite(citation.matchStart) ? citation.matchStart : null;
  const end = Number.isFinite(citation.matchEnd) ? citation.matchEnd : null;
  return {
    match: start === null ? citation.key : citation.paraText.slice(start, end), paragraph,
    context: citation.paraText, matchStart: start, matchEnd: end
  };
}

/* The other works in the list by a name a citation has: "Smith 2003" is
   cited, and the list has Smith 2008 and Smith and Jones 2003. */
function entriesBySameName(citation, entries) {
  if (citation.type !== 'author-year') return [];
  const name = normaliseKey(stripCitationInitials(String(citation.author || citation.key).split(/\s+(?:and|och|&|et)\s/)[0]));
  return entries.filter(entry => normaliseKey(readEntryOpening(entry.body)?.names[0].name || '') === name).slice(0, 6);
}

/*
  What citations and the list say of each other, as findings: a source cited
  and not listed, one written otherwise in the list, an entry never cited, two
  entries cited alike. A source cited at many places is one finding, which
  has them all in citations. Without a list that is one finding and not one
  for each source; list: its heading, and whether Zotero has yet to write it.
*/
function findMatchIssues(report, entries, paragraphs, list) {
  const issues = [], missing = groupBy(report.orphanCites, citation => normaliseKey(citation.key));
  if (!entries.length) {
    const { heading, isWaiting } = list, [[first] = []] = [...missing.values()];
    /* Where Zotero has yet to write the list, that is what is told of. */
    if (!first || isWaiting) return issues;
    const cited = `${plural(missing.size, 'source')} ${missing.size === 1 ? 'is' : 'are'} cited`;
    issues.push(checkIssue('noList', heading ? {
      match: heading.text.trim(), paragraph: heading, context: heading.text, matchStart: heading.text.search(/\S/), matchEnd: heading.text.trimEnd().length,
      description: `${cited}, and under this heading there is nothing that reads as an entry.`
    } : {
      ...citationPlace(first, paragraphs),
      description: `${cited}, and the file has no reference list to find ${missing.size === 1 ? 'it' : 'them'} in. That is as it should be if this is one chapter of a report.`
    }));
    return issues;
  }
  for (const citations of missing.values()) {
    const first = citations[0], near = first.suggestion;
    const others = entriesBySameName(first, entries).filter(entry => entry !== near);
    issues.push({
      ...checkIssue('notListed', {
        ...citationPlace(first, paragraphs),
        description: `${first.key} is cited, and the reference list has no such entry.${near ? ` The nearest is ${near.key}.` : ''}`
      }),
      citations, citationKey: first.key, nearest: near || null, sameName: others
    });
  }
  for (const citations of groupBy(report.otherwiseCites, citation => normaliseKey(citation.key)).values()) {
    const first = citations[0], listed = [...new Set(first.writtenOtherwise.map(entry => entry.key))];
    issues.push({
      ...checkIssue('citedOtherwise', {
        ...citationPlace(first, paragraphs),
        description: `${first.key} is cited, and the reference list has ${listed.join(' and ')}. One of the two is to be put right.`
      }),
      citations, citationKey: first.key, nearest: first.writtenOtherwise[0], sameName: []
    });
  }
  for (const entry of report.uncitedRefs) {
    const as = entry.suggestedFor?.length ? ` Is it cited as ${entry.suggestedFor.join(' or ')}?` : '';
    issues.push(entryIssue('notCited', entry, { match: entryNameAndYear(entry), description: `${entry.key} is in the reference list, and the text never cites it.${as}` }));
  }
  for (const list of report.duplicateKeys) {
    const [first] = list, people = new Set(list.map(firstInitial));
    issues.push({
      ...entryIssue('citedAlike', first, {
        match: entryNameAndYear(first),
        description: `${list.length} entries are cited as ${first.key}. ${people.size === list.length && !people.has('')
          ? 'They are by different people: write the initial in the text, “Smith A (2003)”.'
          : 'Tell them apart by letters after the year, 2003a and 2003b, in the list and in the text.'}`
      }),
      alike: list
    });
  }
  return issues;
}

/* ── The list ─────────────────────────────────────────────────────────────── */

/* The findings by the family their rules belong to, as they are exported. */
const RULE_FAMILIES = Object.freeze([['match', 'Citations and the list'], ['official', 'Official SKB rule'], ['citation', 'Citation rule'], ['review', 'Review rule']]);

/*
  A mark a finding is known by the next time the document is read: from its
  rule, its words and the words around it, and not from its place, which moves
  as the document is edited. The same words with the same rule a second time
  get a number.
*/
function markFinding(finding, seen) {
  const text = finding.fullContext || '';
  const around = Number.isFinite(finding.matchStart) ? text.slice(Math.max(0, finding.matchStart - 40), finding.matchStart) + '\u0000' + text.slice(finding.matchEnd, finding.matchEnd + 40) : text.slice(0, 80);
  const words = `${finding.ruleId}|${partName(finding).replace(/\s*\d+$/, '')}|${finding.citationKey || finding.match}|${finding.citationKey ? '' : around}`.normalize('NFC').toLowerCase().replace(/\s+/g, ' ');
  const count = seen.get(words) || 0;
  seen.set(words, count + 1);
  return stableRuleHash(`${words}|${count}`) + stableRuleHash(`${count}|${words.split('').reverse().join('')}`);
}

/*
  The one list, in the document's order, from the findings of each family.
  Each finding gets what the page shows of it: family, level, place, a mark
  and an id of its own.
*/
function listFindings(byFamily, paragraphs, tables) {
  const seen = new Map(), findings = [];
  for (const [family] of RULE_FAMILIES) {
    for (const item of byFamily[family]) {
      const paragraph = paragraphs[item.paragraphIndex] || null;
      /* What was found in an entry of the list is placed in the paragraph it
         stands in, of which the entry may be a part or have several. */
      if (paragraph && Number.isFinite(item.matchStart)) item.fullContext = paragraph.text;
      findings.push(Object.assign(item, {
        family, level: levelOf(item.severity), topic: topicOf(item),
        place: describePlace(item, paragraph, tables), mark: markFinding(item, seen)
      }));
    }
  }
  findings.sort((a, b) => (a.paragraphIndex ?? Infinity) - (b.paragraphIndex ?? Infinity) || (a.matchStart ?? 0) - (b.matchStart ?? 0));
  findings.forEach((finding, index) => { finding.id = `f${index + 1}`; });
  return findings;
}

/* How many places a finding stands for: a rule a table breaks over and over
   is one finding. */
function findingPlaces(finding) { return 1 + (finding.repeats || 0); }

/*
  Findings under the rule they break, as [{key, first, findings}]: what is to
  be corrected first, then in the topics' order, the rule most often broken
  first.
*/
function findingsByRule(findings) {
  const topics = Object.keys(RULE_TOPICS), levels = Object.keys(LEVELS);
  return [...groupBy(findings, finding => `${finding.level} ${finding.ruleId}`)]
    .map(([key, list]) => ({ key, first: list[0], findings: list }))
    .sort((a, b) => levels.indexOf(a.first.level) - levels.indexOf(b.first.level)
      || topics.indexOf(a.first.topic) - topics.indexOf(b.first.topic) || b.findings.length - a.findings.length);
}

/* ── What is said of a finding, on the page and in what is saved ──────────── */

/* A rule as a heading over its findings: one about a word by the word. */
function ruleHeading(finding) {
  if (finding.family !== 'review') return ruleCatalogue().get(finding.ruleId)?.description || finding.description;
  return `“${truncate(finding.match.trim(), 40)}”: ${finding.description && finding.description !== '?' ? finding.description : 'to be looked at'}`;
}

/* A place in words: "3.2 Flow · Table 3-1, row 2". */
function placeText({ chapter, heading, detail }) { return [heading, detail].filter(Boolean).join(' · ') || chapter; }

/* Where a citation is, as a finding's place. */
function citationWhere(citation) {
  citation.where ||= describePlace(citation, analysis.all[citation.paraIndex], analysis.tables);
  return citation.where;
}

/* The headings a source is cited under, each once. */
function headingsCited(citations) {
  return [...new Set(citations.map(citation => { const { heading, detail, chapter } = citationWhere(citation); return heading || detail || chapter; }))];
}

/* What there is to say of a finding besides its rule, in sentences: its own,
   the entries it is about, and the other places it stands for. */
function findingNotes(finding) {
  const notes = [], says = finding.description;
  if (says && says !== '?' && says !== ruleCatalogue().get(finding.ruleId)?.description) notes.push(says);
  if (finding.nearest) notes.push(`${finding.ruleId === CODED_CHECKS.citedOtherwise.id ? 'In the list' : 'The nearest in the list'}: ${finding.nearest.body}`);
  if (finding.sameName?.length) notes.push(`Others in the list by the same name: ${finding.sameName.map(entry => entry.key).join(', ')}.`);
  if (finding.alike) notes.push(...finding.alike.map(entry => entry.body));
  if (finding.repeats) notes.push(`The same in ${plural(finding.repeats, 'more place', 'more places')} of this table.`);
  if (finding.citations?.length > 1) notes.push(`Cited at ${plural(finding.citations.length, 'place')}: ${headingsCited(finding.citations).join(' · ')}.`);
  return notes;
}

/* What has changed since the document was last read: marks gone, marks new. */
function compareReadings(before, findings) {
  if (!before) return null;
  const now = new Set(findings.map(({ mark }) => mark));
  return {
    readAt: before.readAt,
    gone: before.findings.filter(({ mark }) => !now.has(mark)),
    fresh: new Set(findings.filter(({ mark }) => !before.marks.has(mark)).map(({ mark }) => mark))
  };
}
