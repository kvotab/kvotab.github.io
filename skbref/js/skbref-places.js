/* ==========================================================================
   SKB REFERENCE CHECKER — places

   Where in a Word document a paragraph is, as its reader sees it: the number
   Word gives a heading ("3.2.1"), and the table, row and cell a paragraph is
   in, with the name the table goes by ("Table 4-3").

   A .docx holds no heading's number as text: it is counted from numbering.xml
   as Word counts it. Pages are not told. The marks Word leaves where it last
   broke one (w:lastRenderedPageBreak) are too few: of 80 reports tried, 56
   came out more than 5 % short of the pages Word itself had counted, and one
   of 241 pages came out as 9.

   One of the skbref-*.js classic scripts, which share one global scope.
   ========================================================================== */
'use strict';

/* ── Numbers as Word writes them ──────────────────────────────────────────── */

function romanNumeral(value) {
  const parts = [[1000, 'm'], [900, 'cm'], [500, 'd'], [400, 'cd'], [100, 'c'], [90, 'xc'], [50, 'l'], [40, 'xl'], [10, 'x'], [9, 'ix'], [5, 'v'], [4, 'iv'], [1, 'i']];
  let left = value, text = '';
  for (const [size, letters] of parts) while (left >= size) { text += letters; left -= size; }
  return text;
}

/* 1 is a, 26 is z, 27 is aa: Word repeats the letter. */
function letterNumeral(value) {
  return String.fromCharCode(97 + (value - 1) % 26).repeat(Math.floor((value - 1) / 26) + 1);
}

/* A count in one of numbering.xml's formats. One it does not know is written
   with digits, as most of them are but for their script. */
function numberInFormat(value, format) {
  if (format === 'none') return '';
  if (value < 1) return String(value);
  switch (format) {
    case 'lowerLetter': return letterNumeral(value);
    case 'upperLetter': return letterNumeral(value).toUpperCase();
    case 'lowerRoman': return romanNumeral(value);
    case 'upperRoman': return romanNumeral(value).toUpperCase();
    case 'decimalZero': return String(value).padStart(2, '0');
    default: return String(value);
  }
}

/* ── numbering.xml ────────────────────────────────────────────────────────── */

function wordNumber(node) {
  const value = Number.parseInt(wVal(node), 10);
  return Number.isInteger(value) ? value : null;
}

/* A level of a list (w:lvl): how it counts and what it writes. */
function readNumberingLevel(node) {
  return {
    start: wordNumber(wChild(node, 'start')) ?? 1,
    format: wVal(wChild(node, 'numFmt')) || 'decimal',
    text: wVal(wChild(node, 'lvlText')) || '',
    restart: wordNumber(wChild(node, 'lvlRestart')),
    legal: wToggle(node, 'isLgl') === true,
    style: wVal(wChild(node, 'pStyle')) || ''
  };
}

function wIndex(node, name) {
  const value = Number.parseInt(node.getAttribute(`w:${name}`) ?? node.getAttributeNS(WORD_NS, name), 10);
  return Number.isInteger(value) ? value : null;
}

/*
  The lists of a document: for a w:numId, the list it is an instance of
  (several may count on in one list) and its levels, with the start a level
  is given anew where the instance says so.
*/
function parseNumbering(xml) {
  const lists = new Map(), instances = new Map(), byStyleLink = new Map();
  if (!xml) return instances;
  const doc = parseXml(xml);
  for (const node of doc.getElementsByTagNameNS(WORD_NS, 'abstractNum')) {
    const id = wIndex(node, 'abstractNumId');
    const levels = new Map();
    for (let child = node.firstElementChild; child; child = child.nextElementSibling) {
      if (child.localName === 'lvl') levels.set(wIndex(child, 'ilvl'), readNumberingLevel(child));
    }
    const list = { id, levels, usesStyle: wVal(wChild(node, 'numStyleLink')) || '' };
    lists.set(id, list);
    const link = wVal(wChild(node, 'styleLink'));
    if (link) byStyleLink.set(link, list);
  }
  for (const node of doc.getElementsByTagNameNS(WORD_NS, 'num')) {
    const listed = lists.get(wordNumber(wChild(node, 'abstractNumId')));
    if (!listed) continue;
    /* A list that only names a list style is the list that style defines. */
    const list = !listed.levels.size && byStyleLink.get(listed.usesStyle) || listed;
    const levels = new Map(list.levels), starts = new Map();
    for (let child = node.firstElementChild; child; child = child.nextElementSibling) {
      if (child.localName !== 'lvlOverride') continue;
      const level = wIndex(child, 'ilvl');
      const own = wChild(child, 'lvl');
      if (own) levels.set(level, readNumberingLevel(own));
      const start = wordNumber(wChild(child, 'startOverride'));
      if (start !== null) starts.set(level, start);
    }
    instances.set(String(wIndex(node, 'numId')), { list: list.id, levels, starts });
  }
  return instances;
}

/* The list instance and level a paragraph is numbered by, or null: its own,
   else its style's. A w:numId of 0 takes a style's numbering away. */
function paragraphNumbering(pPr, styleModel, instances) {
  const own = wChild(pPr, 'numPr');
  const style = wVal(wChild(pPr, 'pStyle')) || styleModel.defaultStyles.paragraph;
  const numId = wVal(wChild(own, 'numId')) ?? styleChainValue(style, styleModel, item => item.numId);
  const instance = instances.get(String(numId));
  if (!instance) return null;
  let level = wordNumber(wChild(own, 'ilvl')) ?? styleChainValue(style, styleModel, item => item.numLevel);
  if (level === null) {
    level = 0;
    for (const [index, item] of instance.levels) if (item.style && item.style === style) level = index;
  }
  return instance.levels.has(level) ? { numId: String(numId), instance, level } : null;
}

/*
  Counts the numbered paragraphs of a document in their order and gives each
  its number as Word writes it. A level counts on until a paragraph of a
  level above it; an instance that gives a start begins there the first time
  it is used.
*/
function createNumberCounter() {
  const counts = new Map(), begun = new Set();
  return ({ numId, instance, level }) => {
    if (!counts.has(instance.list)) counts.set(instance.list, new Map());
    const count = counts.get(instance.list);
    const startOf = index => instance.starts.get(index) ?? instance.levels.get(index)?.start ?? 1;
    if (instance.starts.has(level) && !begun.has(`${numId}|${level}`)) {
      begun.add(`${numId}|${level}`);
      count.set(level, startOf(level));
    } else count.set(level, count.has(level) ? count.get(level) + 1 : startOf(level));
    /* A level is counted afresh after one above it, or after the level its
       w:lvlRestart names and those above that; 0 is never. */
    for (const index of [...count.keys()]) {
      if (index <= level) continue;
      const restart = instance.levels.get(index)?.restart ?? index;
      if (restart !== 0 && level < restart) count.delete(index);
    }
    const shown = instance.levels.get(level);
    if (shown.format === 'bullet') return '';
    return shown.text.replace(/%([1-9])/g, (_, digit) => {
      const index = Number(digit) - 1;
      const format = shown.legal ? 'decimal' : instance.levels.get(index)?.format || 'decimal';
      return numberInFormat(count.get(index) ?? startOf(index), format);
    }).trim();
  };
}

/* ── Tables ───────────────────────────────────────────────────────────────── */

/* The closest ancestor of node that is a WordprocessingML element of this
   name, looked for no further up than the paragraph a text box is in. */
function wAncestor(node, name) {
  for (let ancestor = node.parentNode; ancestor?.nodeType === 1; ancestor = ancestor.parentNode) {
    if (ancestor.namespaceURI !== WORD_NS) continue;
    if (ancestor.localName === name) return ancestor;
    if (ancestor.localName === 'txbxContent') return null;
  }
  return null;
}

/* Says for each paragraph, asked for in the document's order, which table,
   row and cell it is in, each counted from 0; null outside a table. */
function createTableCounter() {
  const tables = new Map();
  return node => {
    const cell = wAncestor(node, 'tc');
    const row = cell && wAncestor(cell, 'tr');
    const table = row && wAncestor(row, 'tbl');
    if (!table) return null;
    if (!tables.has(table)) tables.set(table, { id: tables.size, rows: new Map() });
    const { id, rows } = tables.get(table);
    if (!rows.has(row)) rows.set(row, { index: rows.size, cells: new Map() });
    const { index, cells } = rows.get(row);
    if (!cells.has(cell)) cells.set(cell, cells.size);
    return { id, row: index, cell: cells.get(cell) };
  };
}

/* The name a table goes by, "Table 4-3", from the caption beside it. */
const TABLE_CAPTION = /^(?:Table|Tabell)\s+[A-Z]?\d+(?:[-.–]\d+)*/i;

/*
  The names of the document's tables, by their index: the caption in one of
  the three paragraphs with text before the table, else in the table's own
  first row, else in one of the two after it. A table without one has none.
*/
function tableNames(paragraphs) {
  const places = new Map();
  paragraphs.forEach((paragraph, index) => {
    if (!paragraph.table) return;
    const place = places.get(paragraph.table.id);
    if (place) place.last = index; else places.set(paragraph.table.id, { first: index, last: index });
  });
  const nameIn = paragraph => normaliseHeadingText(paragraph.text).match(TABLE_CAPTION)?.[0];
  const near = (from, step, count) => {
    for (let index = from, left = count; left > 0 && paragraphs[index]; index += step) {
      if (paragraphs[index].table) return undefined;
      if (!paragraphs[index].text) continue;
      const name = nameIn(paragraphs[index]);
      if (name) return name;
      left--;
    }
    return undefined;
  };
  const names = new Map();
  for (const [id, { first, last }] of places) {
    const inside = paragraphs.slice(first, last + 1).find(item => item.table?.id === id && item.table.row === 0 && nameIn(item));
    const name = near(first - 1, -1, 3) || (inside && nameIn(inside)) || near(last + 1, 1, 2);
    if (name) names.set(id, name);
  }
  return names;
}

/* ── What a reader is told ────────────────────────────────────────────────── */

/* A heading as its page shows it: its number and its text. */
function headingTitle(paragraph) {
  return [paragraph.number, paragraph.text].filter(Boolean).join(' ');
}
