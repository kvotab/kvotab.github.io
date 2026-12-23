/* ==========================================================================
   SKB REFERENCE CHECKER — word

   A copy of the report with what was found as Word comments, each at its
   words. The text is not changed, and the file that was opened is left as it
   is: zoterify-docx.js opens the bytes that were read, puts in the comments
   and passes everything else through as it was.

   Word has comments in the running text only. One about a footnote goes to
   the note's mark in the text and says so, one about a text box to the
   paragraph the box is in, and what has no such place (a header, a footer,
   the reference list as a whole) is listed in a comment at the start.

   One of the skbref-*.js classic scripts, which share one global scope
   (README-skbref.md has the load order).
   ========================================================================== */
'use strict';

const WORD_WRITER_SRC = './zoterify/js/zoterify-docx.js?v=20261222';
const COMMENT_CHOICES = Object.freeze({ levels: ['fix', 'judge'], most: 25, author: 'SKB Reference Checker' });
/* How many findings without a place the comment at the start lists. */
const LISTED_AT_THE_START = 40;

/* ── What is asked first ──────────────────────────────────────────────────── */

/* Which findings are to be comments, how many for one rule and in whose
   name: {levels, most, author}, or null where the dialog was left. */
async function askAboutComments(left) {
  const now = { ...COMMENT_CHOICES, ...keepRead('comments', {}) }, count = level => left.filter(finding => finding.level === level).length;
  const levels = Object.entries(LEVELS).map(([level, { label }]) =>
    `<label class="sr-check"><input type="checkbox" name="level" value="${level}"${now.levels.includes(level) && count(level) ? ' checked' : ''}${count(level) ? '' : ' disabled'}> <span>${label}, ${plural(count(level), 'finding')}</span></label>`).join('');
  const most = [10, 25, 50, 100, 0].map(value => `<option value="${value}"${value === now.most ? ' selected' : ''}>${value || 'Every place'}</option>`).join('');
  const answer = await askDialog({
    title: 'Word copy with comments',
    body: `<p>A copy of ${escHtml(analysis.document.filename)} with each finding as a comment at its words. Neither the text nor the file you opened is changed. What is ticked off is left out.</p>
      <fieldset><legend>Comments on</legend>${levels}</fieldset>
      <div class="sr-two"><div class="sr-row"><label for="comments-most">Comments on one rule, at most</label><select id="comments-most" name="most">${most}</select></div>
      <div class="sr-row"><label for="comments-author">The comments are from</label><input id="comments-author" name="author" value="${escHtml(now.author)}" autocomplete="off" spellcheck="false"></div></div>`,
    buttons: [['cancel', 'Cancel'], ['save', 'Save the copy', true]],
    ready: dialog => {
      const boxes = [...dialog.querySelectorAll('[name="level"]')], save = dialog.querySelector('button[value="save"]');
      const show = () => { save.disabled = !boxes.some(box => box.checked); };
      dialog.querySelector('form').addEventListener('input', show);
      show();
    }
  });
  if (!answer) return null;
  const choices = { levels: answer.fields.getAll('level'), most: Number(answer.fields.get('most')), author: String(answer.fields.get('author') || '').trim() || COMMENT_CHOICES.author };
  keepWrite('comments', choices);
  return choices;
}

/* ── What a comment says ──────────────────────────────────────────────────── */

/* A finding as the paragraphs of a comment: its own sentence, else what its
   rule says, then the rest, and last its weight and the guide. */
function commentLines(finding) {
  const notes = findingNotes(finding), rule = ruleCatalogue().get(finding.ruleId);
  const own = finding.description && finding.description !== '?' && finding.description !== rule?.description;
  return [...(own ? [] : [ruleHeading(finding)]), ...notes, `${LEVELS[finding.level].label} · ${rule?.guide || finding.source || ''}`];
}

/* The places a finding is commented at: a source that the list has under
   another name or year has to be put right wherever it is cited. */
function commentPlaces(finding) {
  if (finding.ruleId !== CODED_CHECKS.citedOtherwise.id) return [{ index: finding.paragraphIndex, start: finding.matchStart, end: finding.matchEnd }];
  return finding.citations.map(citation => ({ index: citation.paraIndex, start: citation.matchStart, end: citation.matchEnd }));
}

/* ── Where in the file ────────────────────────────────────────────────────── */

/* Whether words of this page's text stand at a place of the writer's, which
   has a line break, a hard hyphen and a symbol as characters of their own. */
function standsAt(shown, at, words) {
  if (at < 0 || at + words.length > shown.length) return false;
  for (let index = 0; index < words.length; index++) {
    const there = shown[at + index], here = words[index];
    if (there !== here && there !== '\ufffc' && !(there === '\u2011' && here === '-') && !(/\s/.test(there) && /\s/.test(here))) return false;
  }
  return true;
}

/* The words' place in the writer's text of the paragraph: where they are
   here, else the nearest place that has them, else the whole paragraph.
   (The writer leaves formulas out of its text, which this page reads, and
   has the invisible characters, which this page leaves out.) */
function placeInShown(shown, text, start, end) {
  const invisible = new Set(shown.match(INVISIBLE_CHARACTERS));
  if (invisible.size) {
    const at = [...Array(shown.length).keys()].filter(index => !invisible.has(shown[index]));
    const place = placeInShown(at.map(index => shown[index]).join(''), text, start, end);
    return place.end > place.start ? { start: at[place.start], end: at[place.end - 1] + 1 } : { start: 0, end: shown.length };
  }
  const first = shown.length - shown.trimStart().length, whole = { start: first, end: shown.trimEnd().length };
  if (!Number.isFinite(start) || !(end > start)) return whole;
  const words = text.slice(start, end), at = first + start;
  for (let away = 0; away <= shown.length; away++) {
    for (const from of away ? [at - away, at + away] : [at]) if (standsAt(shown, from, words)) return { start: from, end: from + words.length };
  }
  return whole;
}

/*
  Says for one of this page's paragraphs which of the writer's models has it,
  and whether by a text box in it; null where none has. Both read the
  paragraphs of a part in the order of the file; the writer has none for the
  headers and footers, and none for a text box's own paragraphs.
*/
function createModelFinder(pkg, models) {
  const byNode = new Map(models.map(model => [model.p, model])), nodes = new Map();
  return paragraph => {
    const part = paragraph.partPath;
    if (!nodes.has(part)) nodes.set(part, [...pkg.parts.get(part)?.doc.getElementsByTagNameNS(WORD_NS, 'p') || []].filter(node => !within(node, MC_NS, 'Fallback')));
    const own = nodes.get(part)[paragraph.localIndex];
    for (let node = own; node; node = node.parentNode) if (byNode.has(node)) return { model: byNode.get(node), inBox: node !== own };
    return null;
  };
}

/*
  The comments, as the writer takes them, and the findings that have no place
  for one: {groups, elsewhere, commented}, the last a Set of the findings that
  have a comment. Two findings about the same words share one. Of a rule with
  more places than are asked for, the last that has a comment says how many
  have none.
*/
function commentsFor(findings, most, find) {
  const groups = new Map(), elsewhere = [], commented = new Set();
  for (const { findings: list } of findingsByRule(findings)) {
    const places = list.flatMap(finding => commentPlaces(finding).map(place => ({ finding, ...place })));
    let used = 0, last = null;
    for (const { finding, index, start, end } of places) {
      const paragraph = analysis.all[index], found = paragraph && find(paragraph);
      if (!found || !found.model.shown.trim()) { if (!elsewhere.includes(finding)) elsewhere.push(finding); continue; }
      if (most && used >= most) continue;
      const { model, inBox } = found, words = String(finding.match || '').slice(0, 80);
      const at = inBox ? placeInShown(model.shown, '') : placeInShown(model.shown, paragraph.text, start, end);
      /* The words of a note are written in its comment. */
      if (model.story !== 'body') at.end = Math.min(at.end, at.start + 80);
      const key = `${model.index} ${at.start} ${at.end}`, lines = commentLines(finding);
      if (inBox) lines.unshift(`In the text box here${words ? `, at “${words}”` : ''}:`);
      if (groups.has(key)) groups.get(key).lines.push('', ...lines);
      else groups.set(key, { para: model.index, ...at, refs: [], items: [], problem: 'comment', lines });
      last = groups.get(key);
      commented.add(finding);
      used++;
    }
    const without = places.length - used - places.filter(({ finding }) => elsewhere.includes(finding)).length;
    if (last && without > 0) last.lines.push(`The rule is broken at ${plural(without, 'more place', 'more places')}, without a comment.`);
  }
  return { groups: [...groups.values()], elsewhere, commented };
}

/* The comment at the start of the copy. */
function openingLines(findings, count, elsewhere) {
  const { filename, readAt } = analysis.document, of = level => findings.filter(finding => finding.level === level).length;
  const lines = [`What the SKB Reference Checker found in ${filename}, read ${writtenDate(readAt)}: ${Object.entries(LEVELS).filter(([level]) => of(level)).map(([level, { label }]) => `${of(level).toLocaleString('en')} ${label.toLowerCase()}`).join(', ')}. ${plural(count, 'finding')} ${count === 1 ? 'has' : 'have'} a comment in the text.`];
  if (elsewhere.length) {
    lines.push('Not in the running text:');
    for (const finding of elsewhere.slice(0, LISTED_AT_THE_START)) {
      const about = finding.paragraphIndex === null ? 'The reference list' : `${placeText(finding.place)}${finding.match ? `, “${truncate(String(finding.match), 80)}”` : ''}`;
      lines.push(`${about}: ${commentLines(finding).slice(0, -1).join(' ')}`);
    }
    if (elsewhere.length > LISTED_AT_THE_START) lines.push(`and ${(elsewhere.length - LISTED_AT_THE_START).toLocaleString('en')} more.`);
  }
  return lines;
}

/* The copy as bytes, with how many findings it has comments for. */
async function buildWordCopy({ levels, most, author }) {
  await loadScript(WORD_WRITER_SRC);
  const pkg = await ZFDocx.open(analysis.document.bytes, JSZip), read = ZFDocx.analyse(pkg, {});
  const findings = analysis.findings.filter(finding => levels.includes(finding.level) && !findingIsDone(finding));
  const { groups, elsewhere, commented } = commentsFor(findings, most, createModelFinder(pkg, read.models));
  await ZFDocx.writeCitations(pkg, read, groups, {
    track: false, keepTracking: ZFDocx.inventory(pkg, read).trackingOn, author, date: new Date(),
    commentText: group => group.lines, summaryText: () => openingLines(findings, commented.size, elsewhere)
  });
  return { bytes: await ZFDocx.save(pkg), count: commented.size, comments: groups.length + 1 };
}

async function saveWordWithComments() {
  if (!analysis || analysis.document.format !== 'docx') return;
  const left = analysis.findings.filter(finding => !findingIsDone(finding));
  if (!left.length) { say('There is nothing to comment on: nothing was found, or it is all ticked off.', 'warn'); return; }
  const choices = await askAboutComments(left);
  if (!choices) return;
  say('Writing the comments…');
  setProgress(0, true);
  await yieldToBrowser();
  try {
    const { bytes, count } = await buildWordCopy(choices), name = `${reportBaseName()}-comments.docx`;
    downloadFile(bytes, 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', name);
    say(`${name} is saved, with comments on ${plural(count, 'finding')}.`, 'ok');
  } catch (error) {
    say(`The copy could not be written: ${error.message}`, 'warn');
  } finally {
    hideProgress();
  }
}
