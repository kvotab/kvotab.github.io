#!/usr/bin/env node
/* zoterify-docx.js: what a citation in the copy tells Zotero.

   The field code of a citation -- its works, the places cited, the words
   around them -- and the text of a part of the document: what of the writer
   needs no browser.

       node zoterify/tests/test-field.js

   What Zotero prints of such codes was seen in its own engine, and is
   described in README.md. That the codes come whole into a document and back
   is for test-copy.py.

   Exit status is 0 when every check passes. */
'use strict';

const D = require('../js/zoterify-docx.js');
const P = require('../js/zoterify-parse.js');

let checks = 0;
const failures = [];
function check(label, got, want) {
  checks++;
  const a = JSON.stringify(got);
  const b = JSON.stringify(want);
  if (a !== b) failures.push(`${label}\n     got  ${a}\n     want ${b}`);
}

const FRAME = /^ ADDIN ZOTERO_ITEM CSL_CITATION (\{.*\}) $/su;
/** The JSON of the code for the first citation of `text`, each work of it an item of its own in Zotero. */
function code(text, { keep = false, raised = false } = {}) {
  const [group] = P.parseDocument([{ text, story: 'body' }]).groups;
  const ids = new Map();
  group.items = group.refs.map((ref) => {
    const key = P.refKey(ref);
    if (!ids.has(key)) ids.set(key, ids.size + 1);
    const n = ids.get(key);
    return { itemId: n, uri: `http://zotero.org/users/local/x/items/${n}`, csl: { id: n, type: 'book', title: P.refLabel(ref) } };
  });
  return JSON.parse(FRAME.exec(D.citationInstruction(group, group.text, keep, raised))[1]);
}
/** What it says of its works, each as [work, "label locator", prefix, suffix, whether its author is left out]. */
const said = (text, options) => code(text, options).citationItems.map((ci) => {
  const row = [ci.itemData.title, ci.locator === undefined ? '' : `${ci.label} ${ci.locator}`, ci.prefix || '', ci.suffix || '', !!ci['suppress-author']];
  while (row.length > 1 && !row[row.length - 1]) row.pop();
  return row;
});
const unsorted = (text) => code(text).properties.unsorted === true;

/* ---- the code ------------------------------------------------------------------ */
{
  const one = code('It is so (Smith 2020).');
  check('a citation of one work', [one.citationItems, one.schema], [
    [{ id: 1, uris: ['http://zotero.org/users/local/x/items/1'], itemData: { id: 1, type: 'book', title: 'Smith 2020' } }], 'https://github.com/citation-style-language/schema/raw/master/csl-citation.json']);
  check('... with the text it shows, and nothing it need not say', one.properties, { formattedCitation: '(Smith 2020)', plainCitation: '(Smith 2020)', noteIndex: 0 });
  check('each citation has an id of its own', [/^[A-Za-z0-9]{8,}$/u.test(one.citationID), one.citationID !== code('It is so (Smith 2020).').citationID], [true, true]);
  check('a text that Zotero is to keep', code('(Smith 2020)', { keep: true }).properties, { formattedCitation: '(Smith 2020)', plainCitation: '(Smith 2020)', dontUpdate: true, noteIndex: 0 });
  check('one that is raised, as Zotero writes it', code('(Smith 2020)', { raised: true }).properties.formattedCitation, '\\super (Smith 2020)\\nosupersub{}');
  check('signs that JSON and a field have uses of their own for', code('(Smith 2020, "a \\ b" {c})').citationItems[0].suffix, ', "a \\ b" {c}');
}

/* ---- where in a work ------------------------------------------------------------- */
// A hyphen in a number is no dash between two.
check('a place', said('(Smith 2020, p. 5; Jones 2019, Chapter 3; Berg 2018, pp. 12, 15–18)'),
  [['Smith 2020', 'page 5'], ['Jones 2019', 'chapter 3'], ['Berg 2018', 'page 12, 15–18']]);
check('a number with a hyphen in it is one number', said('(Smith 2020, Figure 3-64; Jones 2019, Table 7-11a; Berg 2018, Equation C.1-2)'),
  [['Smith 2020', 'figure 3\\-64'], ['Jones 2019', 'table 7\\-11a'], ['Berg 2018', 'equation C.1\\-2']]);
check('... and pages from one to another are two', said('(Smith 2020, pp. 3-64)'), [['Smith 2020', 'page 3–64']]);
check('two such numbers', [said('(Smith 2020, Figures 3-64 and 3-65)'), said('(Smith 2020, Tables 4-1 to 4-3)')],
  [[['Smith 2020', 'figure 3\\-64 and 3\\-65']], [['Smith 2020', 'table 4\\-1–4\\-3']]]);
check('... of more, Zotero reads the first two, and the rest are words after them', said('(Smith 2020, Figures 3-64, 3-65 and 3-66)'), [['Smith 2020', 'figure 3\\-64, 3\\-65', '', ' and 3-66']]);
check('... with a space before what follows them', said('(Smith 2020, Figures 3-64, 3-65, 3-66 and the map)'), [['Smith 2020', 'figure 3\\-64, 3\\-65', '', ', 3-66 and the map']]);
check('numbers without hyphens are all its own', said('(Smith 2020, avsnitt 8.3.2, 9.2.2 och 9.3)'), [['Smith 2020', 'section 8.3.2, 9.2.2 och 9.3']]);

/* ---- the words around a work ------------------------------------------------------ */
check('the words before and after, with the comma', said('(see Smith 2020, in this volume)'), [['Smith 2020', '', 'see', ', in this volume']]);
check('a work cited in another leads to that other', said('(Smith 1990, cited in Jones 2018)'), [['Smith 1990'], ['Jones 2018', '', 'cited in']]);
check('a work whose author is in the text', said('Smith (2020, p. 5) says'), [['Smith 2020', 'page 5', '', '', true]]);
check('... and all its years', said('Smith (2019, 2020) says'), [['Smith 2019', '', '', '', true], ['Smith 2020', '', '', '', true]]);

/* ---- a work twice ------------------------------------------------------------------ */
check('a work that is there twice is one item', said('(Smith 2020; Jones 2019; Smith 2020)'), [['Smith 2020'], ['Jones 2019']]);
check('... and so with its page, if the page is the same', said('(Smith 2020, p. 4; Smith 2020, p. 4)'), [['Smith 2020', 'page 4']]);
check('... but not with two', said('(Smith 2020, p. 4; Smith 2020, p. 10)'), [['Smith 2020', 'page 4'], ['Smith 2020', 'page 10']]);
check('... nor where words stand with the second', said('(Smith 2020; see also Smith 2020, p. 10)'), [['Smith 2020'], ['Smith 2020', 'page 10', 'see also']]);
check('... nor, after another, where it is words alone', said('So (Smith 2020, p. 4; Jones 2019; cf. Smith 2020)'), [['Smith 2020', 'page 4'], ['Jones 2019'], ['Smith 2020', '', 'cf.']]);
check('words alone with a work that stands just before are words after it, as they were typed', [
  said('So (Smith 2020, p. 4; cf. Smith, 2020)'), said('So (Smith 2020; Smith 2020, in this volume)'), said('So (Smith 2020, in part; cf. Smith 2020 in full; cf. Smith 2020 in full)')],
[[['Smith 2020', 'page 4', '', '; cf. Smith, 2020']], [['Smith 2020', '', '', '; Smith 2020, in this volume']], [['Smith 2020', '', '', ', in part; cf. Smith 2020 in full']]]);
check('... a second time without a place adds nothing', said('(Smith 2020, p. 4; Smith 2020)'), [['Smith 2020', 'page 4']]);

/* ---- whether a style may sort them -------------------------------------------------- */
check('works alone may be sorted, and with their places', [unsorted('(Smith 2020; Jones 2019)'), unsorted('(Smith 2020, p. 5; Jones 2019, Figure 3-64)')], [false, false]);
check('... not where words lead from one to the next', [unsorted('(Smith 1990, cited in Jones 2018)'), unsorted('(Smith 2020; see also Jones 2019)'), unsorted('(Smith 2020, in this volume; Jones 2019)')], [true, true, true]);
check('... nor where the first alone has its author in the text', [unsorted('Smith (2019; Jones 2018) says'), unsorted('Smith (2019, 2018) says')], [true, false]);
check('one work has no order', [unsorted('(see Smith 2020)'), unsorted('Smith (2020) says')], [false, false]);

/* ---- a part of the document --------------------------------------------------------- */
(async () => {
  const text = '<?xml version="1.0"?><a>Öhman 𝛼</a>';
  const le = Buffer.from(text, 'utf16le');
  const file = (...bytes) => ({ async: async () => new Uint8Array(Buffer.concat(bytes)) });
  check('a part in UTF-8, with the mark before it and without', [await D.partText(file(Buffer.from(text))), await D.partText(file(Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from(text)))], [text, text]);
  check('... and in UTF-16, either way round', [await D.partText(file(Buffer.from([0xff, 0xfe]), le)), await D.partText(file(Buffer.from([0xfe, 0xff]), Buffer.from(le).swap16()))], [text, text]);
})().then(() => {
  console.log(`${checks} checks`);
  if (failures.length) {
    console.log(`${failures.length} FAILED:`);
    for (const f of failures) console.log(`  ${f}`);
    process.exitCode = 1; // not process.exit(): it can cut the output short in a pipe
  } else {
    console.log('all passed');
  }
});
