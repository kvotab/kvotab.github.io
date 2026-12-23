/* ==========================================================================
   SKB REFERENCE CHECKER — example

   An invented report to try the page on, made as a Word file in the browser:
   headings numbered by Word, a figure and two tables with captions, a
   footnote and a reference list, with one or two faults of most kinds. The
   authors are trees, and nothing in it is true.

   One of the skbref-*.js classic scripts, which share one global scope
   (README-skbref.md has the load order).
   ========================================================================== */
'use strict';

/*
  The report's text, a paragraph a line as [style, text]. In a text **bold**
  is bold and [1] the mark of the footnote. A table is ['table', rows].
*/
const EXAMPLE_TEXT = [
  ['Title', 'Water in a hill that does not exist'],
  ['Normal', 'This report is invented, to try the page on. Its authors are trees, and its faults are there on purpose.'],
  ['Heading1', 'Introduction'],
  ['Normal', 'The hill has been drilled since the sixties (Alder and Birch 2004, Cedar 2009). Its water is fresh near the surface and salt at depth (Elm, 2012), which Hazel & Larch (2015) put down to the ice.'],
  ['Normal', 'The site is described in Chapter 2 and the results in Chapter 3. What they mean for a well is discussed in Chapter 5.'],
  ['Heading1', 'The hill'],
  ['Heading2', 'Rock and seams'],
  ['Normal', 'The rock is granite, at 12°C where it was drilled deepest. Two seams run through it, one of them open and in the center of the hill, see Figure 2-1 and Figure 2-3.'],
  ['Picture', '(A picture of the hill would stand here.)'],
  ['Caption', '**Figure 2-1.** The hill from the south, with its two seams.'],
  ['Normal', 'Three holes were drilled (Table 2-1). The deepest took four months (Maple et al 2016).'],
  ['Caption', '**Table 2-1.** The holes, with the depth and the flow of each.'],
  ['table', [['Hole', 'Depth', 'Flow'], ['A', '120m', '3L/min'], ['B', '260m', '1L/min'], ['C', '410m', '2L/min']]],
  ['Heading2', 'Water'],
  ['Normal', 'The water in hole C holds 5 to 6 g/l of salt, that is 1,5 times as much as in hole B[1]. Pumping lowered the level by 10 % in a week, i.e. more than expected (Oak 2001).'],
  ['Heading1', 'Results'],
  ['Normal', 'The flow through the hill is 0.7 litres a minute, as estimated by Pine and Rowan (2019). It has not changed since the measurements by Spruce (1987).'],
  ['Normal', 'A well in the open seam would give fresh water for 30 - 40 years. The model is described in Section 2.4, and its input in Table 2-1.'],
  ['Heading1', 'References'],
  ['Normal', '**Alder A, Birch B, 2004.** Wells in small hills. Journal of Invented Hydrology 12, 1–14.'],
  ['Normal', '**Elm E, 2012.** Salt in old water. Journal of Invented Hydrology 20, 101-118.'],
  ['Normal', '**Cedar C, 2008.** The depth of wells. Hilltown: The Hill Survey. (Report 7)'],
  ['Normal', '**Hazel H, Larch L, 2015.** Ice over the hill. Journal of Invented Geology 3, 55–71.'],
  ['Normal', '**Maple M., Oak O. & Pine P., 2016.** Drilling in granite. Hill Engineering 8, 20–29. doi:10.1000/invented'],
  ['Normal', '**Oak O, 2001.** Pumping tests. Hill Engineering 1, 3–9.'],
  ['Normal', '**Oak O, 2001.** The level of the water. Hill Engineering 1, 44–52.'],
  ['Normal', 'Pine P, Rowan R, 2019. How water leaves a hill. Journal of Invented Hydrology 27, 9–33.'],
  ['Normal', '**Willow W, 1998.** The brook below the hill. Hilltown: The Hill Survey. (Report 2)']
];
const EXAMPLE_FOOTNOTE = 'Hole A was not sampled (Aspen 2011).';

/* The report as the bytes of a Word file: the parts Word itself needs. */
async function buildExample() {
  const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"', head = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
  const run = (text, properties = '') => (text ? `<w:r>${properties && `<w:rPr>${properties}</w:rPr>`}<w:t xml:space="preserve">${escHtml(text)}</w:t></w:r>` : '');
  const runs = text => text.split('**').map((piece, index) => piece.split('[1]').map(part => run(part, index % 2 ? '<w:b/>' : ''))
    .join('<w:r><w:rPr><w:rStyle w:val="FootnoteReference"/></w:rPr><w:footnoteReference w:id="1"/></w:r>')).join('');
  const paragraph = (style, text) => `<w:p>${style === 'Normal' ? '' : `<w:pPr><w:pStyle w:val="${style}"/></w:pPr>`}${runs(text)}</w:p>`;
  const table = rows => `<w:tbl><w:tblPr><w:tblStyle w:val="TableGrid"/><w:tblW w:w="6000" w:type="dxa"/></w:tblPr><w:tblGrid>${rows[0].map(() => '<w:gridCol w:w="2000"/>').join('')}</w:tblGrid>${rows.map((row, at) =>
    `<w:tr>${row.map(cell => `<w:tc><w:tcPr><w:tcW w:w="2000" w:type="dxa"/></w:tcPr>${paragraph('Normal', at ? cell : `**${cell}**`)}</w:tc>`).join('')}</w:tr>`).join('')}</w:tbl>`;
  const body = EXAMPLE_TEXT.map(([style, text]) => (style === 'table' ? table(text) : paragraph(style, text))).join('');

  const style = (id, name, rest, type = 'paragraph') => `<w:style w:type="${type}" w:styleId="${id}"><w:name w:val="${name}"/>${type === 'paragraph' ? '<w:basedOn w:val="Normal"/><w:next w:val="Normal"/>' : ''}${rest}</w:style>`;
  const heading = (level, size) => style(`Heading${level}`, `heading ${level}`, `<w:qFormat/><w:pPr><w:keepNext/><w:numPr><w:ilvl w:val="${level - 1}"/><w:numId w:val="1"/></w:numPr><w:spacing w:before="320" w:after="120"/><w:outlineLvl w:val="${level - 1}"/></w:pPr><w:rPr><w:b/><w:sz w:val="${size}"/></w:rPr>`);
  const edges = ['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map(edge => `<w:${edge} w:val="single" w:sz="4" w:space="0" w:color="auto"/>`).join('');
  const styles = `<w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:cs="Arial"/><w:sz w:val="21"/><w:lang w:val="en-GB"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="140" w:line="276" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>
<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>
<w:style w:type="table" w:default="1" w:styleId="TableNormal"><w:name w:val="Normal Table"/><w:tblPr><w:tblInd w:w="0" w:type="dxa"/><w:tblCellMar><w:top w:w="0" w:type="dxa"/><w:left w:w="108" w:type="dxa"/><w:bottom w:w="0" w:type="dxa"/><w:right w:w="108" w:type="dxa"/></w:tblCellMar></w:tblPr></w:style>
<w:style w:type="table" w:styleId="TableGrid"><w:name w:val="Table Grid"/><w:basedOn w:val="TableNormal"/><w:tblPr><w:tblBorders>${edges}</w:tblBorders></w:tblPr></w:style>
${style('Title', 'Title', '<w:qFormat/><w:rPr><w:b/><w:sz w:val="40"/></w:rPr>')}${heading(1, 30)}${heading(2, 25)}${style('Caption', 'caption', '<w:qFormat/><w:rPr><w:sz w:val="19"/></w:rPr>')}${style('Picture', 'Picture', '<w:qFormat/><w:pPr><w:keepNext/><w:jc w:val="center"/></w:pPr><w:rPr><w:i/></w:rPr>')}
${style('FootnoteText', 'footnote text', '<w:rPr><w:sz w:val="18"/></w:rPr>')}${style('FootnoteReference', 'footnote reference', '<w:rPr><w:vertAlign w:val="superscript"/></w:rPr>', 'character')}`;
  const levels = Array.from({ length: 9 }, (_, level) => `<w:lvl w:ilvl="${level}"><w:start w:val="1"/><w:numFmt w:val="decimal"/>${level < 2 ? `<w:pStyle w:val="Heading${level + 1}"/>` : ''}<w:lvlText w:val="${Array.from({ length: level + 1 }, (_unused, at) => `%${at + 1}`).join('.')}"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="720" w:hanging="720"/></w:pPr></w:lvl>`).join('');
  const separator = (id, type) => `<w:footnote w:type="${type}" w:id="${id}"><w:p><w:r><w:${type}/></w:r></w:p></w:footnote>`;

  const type = 'application/vnd.openxmlformats-officedocument.wordprocessingml', office = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  const parts = [['document', body + '<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1417" w:right="1417" w:bottom="1417" w:left="1417" w:header="708" w:footer="708" w:gutter="0"/></w:sectPr>'],
    ['styles', styles], ['numbering', `<w:abstractNum w:abstractNumId="0"><w:multiLevelType w:val="multilevel"/>${levels}</w:abstractNum><w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num>`],
    ['footnotes', `${separator(-1, 'separator')}${separator(0, 'continuationSeparator')}<w:footnote w:id="1"><w:p><w:pPr><w:pStyle w:val="FootnoteText"/></w:pPr><w:r><w:rPr><w:rStyle w:val="FootnoteReference"/></w:rPr><w:footnoteRef/></w:r>${run(` ${EXAMPLE_FOOTNOTE}`)}</w:p></w:footnote>`]];
  const zip = new JSZip(), add = (name, text) => zip.file(name, text, { createFolders: false });
  add('[Content_Types].xml', `${head}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>${parts.map(([name]) => `<Override PartName="/word/${name}.xml" ContentType="${type}.${name === 'document' ? 'document.main' : name}+xml"/>`).join('')}</Types>`);
  add('_rels/.rels', `${head}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${office}/officeDocument" Target="word/document.xml"/></Relationships>`);
  add('word/_rels/document.xml.rels', `${head}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${parts.slice(1).map(([name], index) => `<Relationship Id="rId${index + 1}" Type="${office}/${name}" Target="${name}.xml"/>`).join('')}</Relationships>`);
  for (const [name, inside] of parts) {
    const inBody = name === 'document';
    add(`word/${name}.xml`, `${head}<w:${name} ${W}>${inBody ? '<w:body>' : ''}${inside}${inBody ? '</w:body>' : ''}</w:${name}>`);
  }
  return zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
}

/* Open it as a report that was chosen would be. */
async function openExample() {
  await handleFile(new File([await buildExample()], 'An invented report.docx', { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' }));
  if (currentDocument) currentDocument.example = true;
}
