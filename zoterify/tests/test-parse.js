#!/usr/bin/env node
/* zoterify-parse.js: what it finds in a paragraph, and the reference list.

   Each case is a paragraph and the groups the parser must return, written
   out by hand: the kind of group, the text it covers, and for each
   reference its label, locator, prefix, suffix and whether its author is
   left in the text.

       node zoterify/tests/test-parse.js

   Exit status is 0 when every check passes. */
'use strict';

const P = require('../js/zoterify-parse.js');

let checks = 0;
const failures = [];
function check(label, got, want) {
  checks++;
  const a = JSON.stringify(got);
  const b = JSON.stringify(want);
  if (a !== b) failures.push(`${label}\n     got  ${a}\n     want ${b}`);
}

/** A group as [kind, text, ...references]; a reference as its label with
    " @label:value", " <prefix>", " >suffix<" and " [a]" (author left in the
    text) added where they apply. */
function describe(g) {
  return [g.kind, g.text, ...g.refs.map((r) => {
    let s = P.refLabel(r);
    if (r.locator) s += ` @${r.locatorLabel}:${r.locator}`;
    if (r.prefix) s += ` <${r.prefix}>`;
    if (r.suffix) s += ` >${r.suffix}<`;
    if (r.suppressAuthor) s += ' [a]';
    return s;
  })].concat(g.problem ? [`! ${g.problem}`] : []);
}
const found = (text) => P.findInParagraph(text).map(describe);

const CASES = [
  // ---- parenthetical, one reference
  ['(SSMFS 2008:37, 5 §)', [['parenthesis', '(SSMFS 2008:37, 5 §)', 'SSMFS 2008:37 @section:5']]],
  ['(SFS 1984:3, 10–12 §§; Smith 2020)', [['parenthesis', '(SFS 1984:3, 10–12 §§; Smith 2020)', 'SFS 1984:3 @section:10–12', 'Smith 2020']]],
  ['Erosion is slow (Smith, 2020) in most holes.', [['parenthesis', '(Smith, 2020)', 'Smith 2020']]],
  ['(Smith 2020)', [['parenthesis', '(Smith 2020)', 'Smith 2020']]],
  ['(Smith & Jones, 2020)', [['parenthesis', '(Smith & Jones, 2020)', 'Smith & Jones 2020']]],
  ['(Smith and Jones 2020)', [['parenthesis', '(Smith and Jones 2020)', 'Smith & Jones 2020']]],
  ['(Andersson och Berglund 2020)', [['parenthesis', '(Andersson och Berglund 2020)', 'Andersson & Berglund 2020']]],
  ['(Cousins, O’Gorman, and Stierand 2010)', [['parenthesis', '(Cousins, O’Gorman, and Stierand 2010)', 'Cousins, O’Gorman & Stierand 2010']]],
  ['(Smith et al., 2020)', [['parenthesis', '(Smith et al., 2020)', 'Smith et al. 2020']]],
  ['(Smith et al 2020)', [['parenthesis', '(Smith et al 2020)', 'Smith et al. 2020']]],
  ['(Smith m.fl. 2020)', [['parenthesis', '(Smith m.fl. 2020)', 'Smith et al. 2020']]],
  ['(Smith m. fl., 2020)', [['parenthesis', '(Smith m. fl., 2020)', 'Smith et al. 2020']]],
  ['(Müller u. a. 2019)', [['parenthesis', '(Müller u. a. 2019)', 'Müller et al. 2019']]],
  ['(van der Berg 2019)', [['parenthesis', '(van der Berg 2019)', 'van der Berg 2019']]],
  ['(de la Cruz, 2018)', [['parenthesis', '(de la Cruz, 2018)', 'de la Cruz 2018']]],
  ['(af Klercker 2001)', [['parenthesis', '(af Klercker 2001)', 'af Klercker 2001']]],
  ['(Åkesson, 2019)', [['parenthesis', '(Åkesson, 2019)', 'Åkesson 2019']]],
  ['(Öberg 2020)', [['parenthesis', '(Öberg 2020)', 'Öberg 2020']]],
  ['(Dvořák, 2020)', [['parenthesis', '(Dvořák, 2020)', 'Dvořák 2020']]],
  ['(Vargas-Sánchez and López-Guzmán 2022)', [['parenthesis', '(Vargas-Sánchez and López-Guzmán 2022)', 'Vargas-Sánchez & López-Guzmán 2022']]],
  ['(SKB 2010)', [['parenthesis', '(SKB 2010)', 'SKB 2010']]],
  ['(Svensk Kärnbränslehantering AB 2010)', [['parenthesis', '(Svensk Kärnbränslehantering AB 2010)', 'Svensk Kärnbränslehantering AB 2010']]],
  ['(Intergovernmental Panel on Climate Change (IPCC) 2022)', [['parenthesis', '(Intergovernmental Panel on Climate Change (IPCC) 2022)', 'Intergovernmental Panel on Climate Change 2022']]],
  ['(J. Smith 2020)', [['parenthesis', '(J. Smith 2020)', 'Smith 2020']]],
  ['(Smith, Ed., 2023)', [['parenthesis', '(Smith, Ed., 2023)', 'Smith 2023']]],
  // ---- years
  ['(Smith 2020a)', [['parenthesis', '(Smith 2020a)', 'Smith 2020a']]],
  ['(Smith 2020a, b)', [['parenthesis', '(Smith 2020a, b)', 'Smith 2020a', 'Smith 2020b']]],
  ['(Smith 2019, 2020)', [['parenthesis', '(Smith 2019, 2020)', 'Smith 2019', 'Smith 2020']]],
  ['(Aschemann-Witzel et al. 2017; 2018a)', [['parenthesis', '(Aschemann-Witzel et al. 2017; 2018a)', 'Aschemann-Witzel et al. 2017', 'Aschemann-Witzel et al. 2018a']]],
  ['(SKB, n.d.)', [['parenthesis', '(SKB, n.d.)', 'SKB n.d.']]],
  ['(Nilsson u.å.)', [['parenthesis', '(Nilsson u.å.)', 'Nilsson u.å.']]],
  ['(Jones, in press)', [['parenthesis', '(Jones, in press)', 'Jones in press']]],
  ['(Jones forthcoming)', [['parenthesis', '(Jones forthcoming)', 'Jones forthcoming']]],
  // ---- locators
  ['(Smith, 2020, p. 45)', [['parenthesis', '(Smith, 2020, p. 45)', 'Smith 2020 @page:45']]],
  ['(Smith 2020: 12–14)', [['parenthesis', '(Smith 2020: 12–14)', 'Smith 2020 @page:12–14']]],
  ['(Smith, 2020:88)', [['parenthesis', '(Smith, 2020:88)', 'Smith 2020 @page:88']]],
  ['(Smith 2020, pp. 3-4)', [['parenthesis', '(Smith 2020, pp. 3-4)', 'Smith 2020 @page:3–4']]],
  ['(Smith 2020, s. 12 f.)', [['parenthesis', '(Smith 2020, s. 12 f.)', 'Smith 2020 @page:12 f.']]],
  ['(Smith 2020, ch. 3)', [['parenthesis', '(Smith 2020, ch. 3)', 'Smith 2020 @chapter:3']]],
  ['(Smith 2020, kap. 3)', [['parenthesis', '(Smith 2020, kap. 3)', 'Smith 2020 @chapter:3']]],
  ['(Smith 2020, sec. 2)', [['parenthesis', '(Smith 2020, sec. 2)', 'Smith 2020 @section:2']]],
  ['(Smith 2020, fig. 4)', [['parenthesis', '(Smith 2020, fig. 4)', 'Smith 2020 @figure:4']]],
  ['(Smith 2020, 141)', [['parenthesis', '(Smith 2020, 141)', 'Smith 2020 @page:141']]],
  // ---- several references
  ['(Smith, 2020; Jones, 2019)', [['parenthesis', '(Smith, 2020; Jones, 2019)', 'Smith 2020', 'Jones 2019']]],
  ['(Smith 2020 and Jones 2019)', [['parenthesis', '(Smith 2020 and Jones 2019)', 'Smith 2020', 'Jones 2019']]],
  ['(Andersson 2010, Berglund and Lindborg 2017)', [['parenthesis', '(Andersson 2010, Berglund and Lindborg 2017)', 'Andersson 2010', 'Berglund & Lindborg 2017']]],
  ['(Omori et al. 1974, 1975, Sielicki et al. 1978, Shirai and Hisatsuka 1979, Grbić-Galić et al. 1990)',
    [['parenthesis', '(Omori et al. 1974, 1975, Sielicki et al. 1978, Shirai and Hisatsuka 1979, Grbić-Galić et al. 1990)',
      'Omori et al. 1974', 'Omori et al. 1975', 'Sielicki et al. 1978', 'Shirai & Hisatsuka 1979', 'Grbić-Galić et al. 1990']]],
  // ---- words around references are kept
  ['(see Smith 2020)', [['parenthesis', '(see Smith 2020)', 'Smith 2020 <see>']]],
  ['(cf. Stone et al. 2018)', [['parenthesis', '(cf. Stone et al. 2018)', 'Stone et al. 2018 <cf.>']]],
  ['(e.g. Myhrvold 2011)', [['parenthesis', '(e.g. Myhrvold 2011)', 'Myhrvold 2011 <e.g.>']]],
  ['(se även Nilsson 2019)', [['parenthesis', '(se även Nilsson 2019)', 'Nilsson 2019 <se även>']]],
  ['(see Garcia & Lopez, 2021; Brown 2019)', [['parenthesis', '(see Garcia & Lopez, 2021; Brown 2019)', 'Garcia & Lopez 2021 <see>', 'Brown 2019']]],
  ['(Smith 2020, emphasis added; see also Jones 2021, p. 3)',
    [['parenthesis', '(Smith 2020, emphasis added; see also Jones 2021, p. 3)', 'Smith 2020 >emphasis added<', 'Jones 2021 @page:3 <see also>']]],
  ['(the basis of justification in Boltanski and Thévenot 2006, 141–2)',
    [['parenthesis', '(the basis of justification in Boltanski and Thévenot 2006, 141–2)', 'Boltanski & Thévenot 2006 @page:141–2 <the basis of justification in>']]],
  ['(Smith 2020, for a review)', [['parenthesis', '(Smith 2020, for a review)', 'Smith 2020 >for a review<']]],
  ['(Smith 2020-45-12; Jones 2020-09-45)', [['parenthesis', '(Smith 2020-45-12; Jones 2020-09-45)', 'Smith 2020 >-45-12<', 'Jones 2020 >-09-45<']]],
  ['(Smith 2019, PSAR_2020)', [['parenthesis', '(Smith 2019, PSAR_2020)', 'Smith 2019 >PSAR_2020<']]],
  // ---- ... a date among them: its day is no page, and its year needs no author
  ['(Smith 2019, 28 September 2020)', [['parenthesis', '(Smith 2019, 28 September 2020)', 'Smith 2019 >28 September 2020<']]],
  ['(Smith 2019, 28/9/2020)', [['parenthesis', '(Smith 2019, 28/9/2020)', 'Smith 2019 >28/9/2020<']]],
  ['(Smith 2019, 28)', [['parenthesis', '(Smith 2019, 28)', 'Smith 2019 @page:28']]],
  ['(Smith 2019, 141 March 2020)', [['parenthesis', '(Smith 2019, 141 March 2020)', 'Smith 2019 @page:141 >March 2020<']]],
  ['(SKB 2015, hämtad 28 sept. 2020)', [['parenthesis', '(SKB 2015, hämtad 28 sept. 2020)', 'SKB 2015 >hämtad 28 sept. 2020<']]],
  ['(SKB 2015, accessed May 28, 2020)', [['parenthesis', '(SKB 2015, accessed May 28, 2020)', 'SKB 2015 >accessed May 28, 2020<']]],
  ['(Brown et al. 2008, public release: November 2021)', [['parenthesis', '(Brown et al. 2008, public release: November 2021)', 'Brown et al. 2008 >public release: November 2021<']]],
  ['(Smith 2019, updated in 2021)', [['parenthesis', '(Smith 2019, updated in 2021)', 'Smith 2019 >updated in 2021<', '! a year in it has no author']]],
  // ---- narrative
  ['As Smith (2020) showed.', [['narrative', '(2020)', 'Smith 2020 [a]']]],
  ['As Smith (2020, p. 4) showed.', [['narrative', '(2020, p. 4)', 'Smith 2020 @page:4 [a]']]],
  ['Results from Öhman et al. (2014) agree.', [['narrative', '(2014)', 'Öhman et al. 2014 [a]']]],
  ['As Smith & Jones (2020) note.', [['narrative', '(2020)', 'Smith & Jones 2020 [a]']]],
  ['As Smith, Jones and Brown (2020) note.', [['narrative', '(2020)', 'Smith, Jones & Brown 2020 [a]']]],
  ['In Sweden, Smith (2020) found it.', [['narrative', '(2020)', 'Smith 2020 [a]']]],
  ['Enligt Smith (2020) är det så.', [['narrative', '(2020)', 'Smith 2020 [a]']]],
  ['Smith m.fl. (2019) visade det.', [['narrative', '(2019)', 'Smith et al. 2019 [a]']]],
  ['Pellegrino’s (2021) argument holds.', [['narrative', '(2021)', 'Pellegrino 2021 [a]']]],
  ['a point made by M Nilsson (2020, 67–76).', [['narrative', '(2020, 67–76)', 'Nilsson 2020 @page:67–76 [a]']]],
  ['Swedish Food Agency (2025) recommends it.', [['narrative', '(2025)', 'Swedish Food Agency 2025 [a]']]],
  ['the times Gunia & Gunia, (2022).', [['narrative', '(2022)', 'Gunia & Gunia 2022 [a]']]],
  ['Lane argues that “quality is contingent” (2014, 20).', [['narrative', '(2014, 20)', 'Lane 2014 @page:20 [a]']]],
  ['This follows Lane (2014, 20; cf. Bildtgård 2010) closely.',
    [['parenthesis', '(2014, 20; cf. Bildtgård 2010)', 'Lane 2014 @page:20 [a]', 'Bildtgård 2010 <cf.>']]],
  ['Following Hedin et al. (2014, 20; cf. Bildtgård 2010), we go on.',
    [['parenthesis', '(2014, 20; cf. Bildtgård 2010)', 'Hedin et al. 2014 @page:20 [a]', 'Bildtgård 2010 <cf.>']]],
  ['First sentence. And Smith (2020) showed it.', [['narrative', '(2020)', 'Smith 2020 [a]']]],
  // ---- numbered
  ['Results [1], [2, 3] and [4-6] agree.', [['numbered', '[1]', '[1]'], ['numbered', '[2, 3]', '[2]', '[3]'], ['numbered', '[4-6]', '[4]', '[5]', '[6]']]],
  ['As shown [7–9, 12].', [['numbered', '[7–9, 12]', '[7]', '[8]', '[9]', '[12]']]],
  // ---- nested and bare
  ['(see Annex D of Publication 100 (ICRP, 2006) and Publication 141 (ICRP, 2019)).',
    [['parenthesis', '(ICRP, 2006)', 'ICRP 2006'], ['parenthesis', '(ICRP, 2019)', 'ICRP 2019']]],
  ['(For more details see Publication 100 (ICRP, 2006). In Publication 30 (ICRP, 1980), the',
    [['parenthesis', '(ICRP, 2006)', 'ICRP 2006'], ['parenthesis', '(ICRP, 1980)', 'ICRP 1980']]],
  ['MDH Engineered Solutions Corp 2003', [['bare', 'MDH Engineered Solutions Corp 2003', 'MDH Engineered Solutions Corp 2003']]],
  ['Hallema et al. 2015 ', [['bare', 'Hallema et al. 2015', 'Hallema et al. 2015']]],
  // ---- as SKB's reports cite: report numbers
  ['The safety case (SKB TR-11-01) holds.', [['parenthesis', '(SKB TR-11-01)', 'SKB TR-11-01']]],
  ['As reported in SKB (TR-10-66), it holds.', [['narrative', '(TR-10-66)', 'SKB TR-10-66 [a]']]],
  ['Data are given in SKB TR-11-01 and SKB R-09-20.', [['narrative', 'TR-11-01', 'SKB TR-11-01 [a]'], ['narrative', 'R-09-20', 'SKB R-09-20 [a]']]],
  ['(SKB TR-10-52, Section 3.2)', [['parenthesis', '(SKB TR-10-52, Section 3.2)', 'SKB TR-10-52 @section:3.2']]],
  ['(SKB TR 99-01; SKB P-04-221)', [['parenthesis', '(SKB TR 99-01; SKB P-04-221)', 'SKB TR-99-01', 'SKB P-04-221']]],
  ['(SKB TR‑11‑01)', [['parenthesis', '(SKB TR‑11‑01)', 'SKB TR-11-01']]],
  ['(SKB R-09-20, R-09-22)', [['parenthesis', '(SKB R-09-20, R-09-22)', 'SKB R-09-20', 'SKB R-09-22']]],
  ['(SKB 2011, TR-11-01)', [['parenthesis', '(SKB 2011, TR-11-01)', 'SKB TR-11-01']]],
  ['the report (TR-10-66)', [['parenthesis', '(TR-10-66)', 'SKB TR-10-66']]],
  ['(SKBdoc 1175208)', [['parenthesis', '(SKBdoc 1175208)', 'SKBdoc 1175208']]],
  ['(see SKB R-09-20; Smith 2020)', [['parenthesis', '(see SKB R-09-20; Smith 2020)', 'SKB R-09-20 <see>', 'Smith 2020']]],
  ['(SDM, SKB R-11-04)', [['parenthesis', '(SDM, SKB R-11-04)', 'SKB R-11-04 <SDM>']]],
  ['(i.e. SAFE SKB R-98-43 and SAR-08 SKB R-08-130)',
    [['parenthesis', '(i.e. SAFE SKB R-98-43 and SAR-08 SKB R-08-130)', 'SKB R-98-43 <i.e. SAFE> >and SAR-08<', 'SKB R-08-130']]],
  // ---- designations: the number after the colon is not a page
  ['Limits are set (SSMFS 2008:37).', [['parenthesis', '(SSMFS 2008:37)', 'SSMFS 2008:37']]],
  ['Limits are set in SSMFS (2008:21).', [['narrative', '(2008:21)', 'SSMFS 2008:21 [a]']]],
  ['(SSMFS 2008:37, Section 10)', [['parenthesis', '(SSMFS 2008:37, Section 10)', 'SSMFS 2008:37 @section:10']]],
  ['as required in SSMFS 2008:21 (SSM 2008).', [['parenthesis', '(SSM 2008)', 'SSM 2008']]],
  ['(SFS 1984:3; SOU 2010:6; Ds 2007:30)', [['parenthesis', '(SFS 1984:3; SOU 2010:6; Ds 2007:30)', 'SFS 1984:3', 'SOU 2010:6', 'Ds 2007:30']]],
  ['(SS-EN 1936:1999)', [['parenthesis', '(SS-EN 1936:1999)', 'SS-EN 1936:1999']]],
  ['(SSMFS 2008:21 and 2008:37)', [['parenthesis', '(SSMFS 2008:21 and 2008:37)', 'SSMFS 2008:21', 'SSMFS 2008:37']]],
  ['(Smith 2019 and 2020)', [['parenthesis', '(Smith 2019 and 2020)', 'Smith 2019', 'Smith 2020']]],
  ['(SKI Report 2008:12)', [['parenthesis', '(SKI Report 2008:12)', 'SKI Report 2008:12']]],
  ['(Smith 2020:88)', [['parenthesis', '(Smith 2020:88)', 'Smith 2020 @page:88']]],
  // ---- initials after a name, an editor's mark, a dotted section
  ['Vallery C (2001) showed it.', [['narrative', '(2001)', 'Vallery 2001 [a]']]],
  ['(Höglund L O 2005; Johannesson L-E 2014)', [['parenthesis', '(Höglund L O 2005; Johannesson L-E 2014)', 'Höglund 2005', 'Johannesson 2014']]],
  ['Aquilonius (ed) (2010) describes the site.', [['narrative', '(2010)', 'Aquilonius 2010 [a]']]],
  ['(Aquilonius (ed) 2010)', [['parenthesis', '(Aquilonius (ed) 2010)', 'Aquilonius 2010']]],
  ['(SKB, 2008, 2009)', [['parenthesis', '(SKB, 2008, 2009)', 'SKB 2008', 'SKB 2009']]],
  ['(Smith 2020, sec. 2.3.1)', [['parenthesis', '(Smith 2020, sec. 2.3.1)', 'Smith 2020 @section:2.3.1']]],
  // ---- surnames that are words too
  ['Shown before (He et al. 2019).', [['parenthesis', '(He et al. 2019)', 'He et al. 2019']]],
  ['As in He et al. (2019) and May et al. (2001).', [['narrative', '(2019)', 'He et al. 2019 [a]'], ['narrative', '(2001)', 'May et al. 2001 [a]']]],
  ['By Anderson & May (1991).', [['narrative', '(1991)', 'Anderson & May 1991 [a]']]],
  ['(May and Anderson 1987; Han & Li 2012; see You 2011)', [['parenthesis', '(May and Anderson 1987; Han & Li 2012; see You 2011)', 'May & Anderson 1987', 'Han & Li 2012', 'You 2011 <see>']]],
  ['As He, Zhang and Ren (2016) say.', [['narrative', '(2016)', 'He, Zhang & Ren 2016 [a]']]],
  ['As Das (2015) shows.', [['narrative', '(2015)', 'Das 2015 [a]']]],
  ['However, Smith et al. (2019) show.', [['narrative', '(2019)', 'Smith et al. 2019 [a]']]],
  ['In May, Smith et al. (2019) show.', [['narrative', '(2019)', 'Smith et al. 2019 [a]']]],
  ['Given Smith (2019), both Lind and Berg (2020) hold.', [['narrative', '(2019)', 'Smith 2019 [a]'], ['narrative', '(2020)', 'Lind & Berg 2020 [a]']]],
  ['(National Audit Office 2019)', [['parenthesis', '(National Audit Office 2019)', 'National Audit Office 2019']]],
  ['(He Y 2019)', [['parenthesis', '(He Y 2019)', 'He 2019']]],
  // ---- not citations
  ['(12 March 2020)', []],
  ['(May 2019)', []],
  ['(April and May 2019)', []],
  ['(Winter 2005)', []],
  ['(MAY 2019)', []],
  ['(In 2017)', []],
  ['(Given 2019 prices)', []],
  ['(Box A 2019)', []],
  ['Both A and B (2019) hold.', []],
  ['(Das 2019 erschienene Buch)', []],
  ['(Version 2019)', []],
  ['(Updated 2019)', []],
  ['The (2019) value', []],
  ['This happened in 2020.', []],
  ['(which happened in 2020)', []],
  ['(approximately 1999 samples)', []],
  ['(Figure 3, 2020 data)', []],
  ['(Table 2)', []],
  ['(March 2020)', []],
  ['(Tabell 3, 2019)', []],
  ['(p < 0.05)', []],
  ['(see below)', []],
  ['Results and discussion', []],
  ['Andersson J, 2010. A title of a report.', []],
  ['The results (2020) were clear.', []],
  ['Technical Report TR-11-01', []],
  ['SKB TR-11-01', []],
  ['Initial state report\nSKB TR-23-02', []],
  ['The reports:\tSKB TR-23-02\tSKB TR-23-03', []],
];

for (const [text, want] of CASES) check(`found in ${JSON.stringify(text)}`, found(text), want);

/* A year with no author beside other references is flagged; it is not written. */
check('an unattributed year is a problem', P.findInParagraph('(The value in 2020 and Smith 2019)').map((g) => g.problem), ['a year in it has no author']);

/* What SKB's forms carry besides their labels. */
{
  const ref = (text) => P.findInParagraph(text)[0].refs[0];
  check('a report number, with the year it implies', [ref('(SKB TR-11-01)').report, ref('(SKB TR-11-01)').yearKey, ref('(SKB R-99-12)').yearKey], ['TR-11-01', '2011', '1999']);
  check('a designation keeps its year apart', [ref('(SSMFS 2008:37)').designation, ref('(SSMFS 2008:37)').yearKey, ref('(SSMFS 2008:37)').locator], ['SSMFS 2008:37', '2008', '']);
  check('... also where the number in it looks like a year', [ref('(SFS 2010:1969)').designation, ref('(SFS 2010:1969)').yearKey], ['SFS 2010:1969', '2010']);
  check('initials are kept for telling authors apart', ref('Vallery C (2001) showed it.').initials, ['C']);
  check('... and those in front of a name; in running text not with a word in front of them, which may be the given name or begin the sentence',
    [ref('As J. Smith (2020) says.').given, ref('(Clay J. Smith 2020)').given, ref('Clay J. Smith (2020) says.').given], ['J', 'Clay J', '']);
  check('two designations of one year are two decisions', P.refKey(ref('(SSMFS 2008:37)')) === P.refKey(ref('(SSMFS 2008:21)')), false);
  check('... and the author-year reading is not one of them', P.refKey(ref('(SSMFS 2008:37)')) === P.refKey(ref('(SSMFS 2008)')), false);
  check('a report number cited two ways is one decision', P.refKey(ref('(SKB TR-11-01)')), P.refKey(ref('(SKB 2011, TR-11-01)')));
}
check('report numbers in a text', P.reportsIn('SKB TR 99-01, SKBF/KBS TR 83-01, NWMO TR-2010-01 and SKBdoc 1175208'), ['TR-99-01', 'TR-83-01', 'SKBdoc 1175208']);
check('... only SKB\'s when asked', P.reportsIn('Posiva TR-12-01 and SKB R-12-05', true), ['R-12-05']);
check('designations as compared', ['SKI Report 2008:12', 'SS-EN 1936:1999', 'SSI FS 2000:10', 'Ds 2007:30'].map(P.designationKey),
  ['SKI 2008:12', 'SSEN 1936:1999', 'SSIFS 2000:10', 'DS 2007:30']);
check('designations found in a text', P.designationsIn('Svensk författningssamling SFS 2003:778. Also SKI Rapport 2004:5'),
  [['SFS 2003:778', 'FÖRFATTNINGSSAMLINGSFS 2003:778', 'SVENSKFÖRFATTNINGSSAMLINGSFS 2003:778'], ['SKI 2004:5', 'ALSOSKI 2004:5']]);

/* ---- offsets -------------------------------------------------------------- */
{
  const text = 'The value (Smith, 2020; Jones 2019) and As Brown (2018) said.';
  const gs = P.findInParagraph(text);
  check('a group covers exactly its parenthesis', gs.map((g) => text.slice(g.start, g.end)), ['(Smith, 2020; Jones 2019)', '(2018)']);
  check('a narrative group knows where its author starts', text.slice(gs[1].authorStart, gs[1].end), 'Brown (2018)');
}

/* ---- where each reference stands --------------------------------------------- */
{
  const at = (text, options) => { const d = P.parseDocument([{ text, story: 'body' }], options); return d.refs.map((r) => text.slice(...r.span)); };
  check('a reference stands from its first name to the end of its locator', at('It is (see Smith 2020, p. 4; van der Berg & Jones 2019; cf. SKB 2011, TR-11-01).'),
    ['Smith 2020, p. 4', 'van der Berg & Jones 2019', 'SKB 2011, TR-11-01']);
  check('... each of several years where it stands, and from its year on where the author is outside', at('As Smith (2019, 2020a, b) and (Jones 2018, 2021, p. 7) say.'),
    ['2019', '2020a', 'b', 'Jones 2018', '2021, p. 7']);
  check('... in a cell, in running text, a designation, a number and a range of them',
    [at('Smith et al. 2020; Jones 2019'), at('As SKB TR-11-01 shows here.'), at('Limits (SSMFS 2008:37, 5 §).'), at('Shown [2, 4–6] and [1].')],
    [['Smith et al. 2020', 'Jones 2019'], ['TR-11-01'], ['SSMFS 2008:37, 5 §'], ['2', '4–6', '4–6', '4–6', '1']]);
  check('... and a listed name', at('As the Data report shows (Data report, Section 3).', { names: P.readNameList('Data report: SKB TR-10-52').names }), ['Data report', 'Data report, Section 3']);
}

/* ---- names for comparing ---------------------------------------------------- */
check('fold unfolds accents and drops particles', ['Öhman', 'Bååth', 'van der Berg', 'Straße', 'Łukasiewicz', 'O’Gorman'].map(P.fold),
  ['ohman', 'baath', 'berg', 'strasse', 'lukasiewicz', 'ogorman']);

/* ---- reference list entries ------------------------------------------------ */
const entry = (t) => { const e = P.readEntry(t); return e && [e.num, e.authors, e.yearKey + e.letter]; };
check('SKB style', entry('Andersson J, Ström A, Svemar C, Almén K-E, 2000. What requirements does the repository make?'),
  [null, ['Andersson', 'Ström', 'Svemar', 'Almén'], '2000']);
check('APA style', entry('Smith, J. A., & Jones, B. (2020a). A title. Journal, 1(2), 3–4.'), [null, ['Smith', 'Jones'], '2020a']);
check('particles', entry('van der Berg, K. (2019). Title.'), [null, ['van der Berg'], '2019']);
check('an organisation', entry('SKB, 2010. Long-term safety for the repository.'), [null, ['SKB'], '2010']);
check('an editor', entry('Andersson E (red.), 2010. The limnic ecosystems.'), [null, ['Andersson'], '2010']);
check('numbered', entry('12. Smith J, Jones A. A title. Journal. 2020;12:3-4.'), [12, ['Smith', 'Jones'], '2020']);
check('bracketed number, no year', entry('[3] Smith J. A title without a year.'), [3, [], '']);
check('a sentence is not an entry', entry('The results (Smith, 2020) show a trend.'), null);
check('nor prose that starts with a name', entry('Last paragraph (Brown, 2018).'), null);
check('surnames that are words too: before initials, or before a given name or a year for the likely ones',
  ['He Y, Zhang X, 2019. A title.', 'May, Robert M., 1973. A title.', 'So K, 2019. A title.', 'In, J., 2017. A title.', 'Andra, 2005. A title.', 'Box, G. E. P., & Cox, D. R. (1964). A title.'].map((t) => entry(t)),
  [[null, ['He', 'Zhang'], '2019'], [null, ['May', 'Robert'], '1973'], [null, ['So'], '2019'], [null, ['In'], '2017'], [null, ['Andra'], '2005'], [null, ['Box', 'Cox'], '1964']]);
check('... but no caption, no sentence and no month', ['Table A, 2019. A caption.', 'However, Smith, 2020. No.', 'In 2019, Smith found it.', 'In May, 2019, it rained.', 'May, 2019. No.', 'Version 2, 2019. No.'].map((t) => entry(t)),
  [null, null, null, null, null, null]);
check('nor an abbreviated series name', entry('Post-closure safety report, 2023. Post-closure safety for SFR.'), null);
const field = (t, k) => { const e = P.readEntry(t); return e && e[k]; };
check('an entry keeps its SKB report number',
  field('SKB, 2011. Long-term safety for the final repository. SKB TR-11-01, Svensk Kärnbränslehantering AB.', 'report'), 'TR-11-01');
check('... its own, not one its title is about',
  field('Smith J, 2012. Comments on SKB TR-11-01. SKB R-12-05, Svensk Kärnbränslehantering AB.', 'report'), 'R-12-05');
check('... and no other organisation\'s', field('Hellä P, 2012. Title. Posiva TR-12-01, Posiva Oy.', 'report'), '');
check('an entry under a designation', [entry('SSMFS 2008:21. Strålsäkerhetsmyndighetens föreskrifter.'), field('SSMFS 2008:21. Strålsäkerhetsmyndighetens föreskrifter.', 'designation')],
  [[null, ['SSMFS'], '2008'], 'SSMFS 2008:21']);
check('an entry under an SKBdoc number', field('SKBdoc 1175208 ver 5.0. Title of the memo. Svensk Kärnbränslehantering AB.', 'report'), 'SKBdoc 1175208');
check('an entry under a report number', [entry('SKB R-09-20. Site descriptive modelling.'), field('SKB R-09-20. Site descriptive modelling.', 'report')],
  [[null, ['SKB'], '2009'], 'R-09-20']);
const abbrev = (t) => { const e = P.readAbbreviatedEntry(t); return e && [e.abbrev, e.yearKey, e.report]; };
check('an abbreviated name, under its heading',
  abbrev('Data report, 2010. Data report for the safety assessment SR-Site. SKB TR-10-52, Svensk Kärnbränslehantering AB.'), ['Data report', '2010', 'TR-10-52']);
check('... but not an author list', [abbrev('Andolfsson T, 2013. Title.'), abbrev('Höglund L O, 2005. Title.'), abbrev('Johannesson L-E, 2014. Title.')], [null, null, null]);

check('headings', ['References', 'Referenser', '7 References', 'Litteraturförteckning:', 'A.3 Literature', 'These references were checked'].map(P.isListHeading),
  [true, true, true, true, true, false]);

/* ---- a document ------------------------------------------------------------- */
{
  // An SKB report's list: works under abbreviated names first, then the others.
  const texts = [
    'Introduction', 'Erosion was measured (Smith, 2020; Jones 2019).', 'As Brown (2018) showed, and [1].',
    'The Data report gives the rates (Data report, Section 2.1; SKB 2011).',
    'Limits are set in SSMFS 2008:21 and (SSMFS 2008:37).',
    'References', 'Smith J, 2020. Buffer erosion in dilute groundwater. Applied Clay Science 185.',
    'Jones A, 2019. Sulphide transport. Journal of Hydrology 5.', 'References with abbreviated names',
    'Data report, 2019. Data report for the safety assessment. SKB TR-19-05, Svensk Kärnbränslehantering AB.',
    'Other references', 'Brown P, 2018. Groundwater flow at Forsmark.',
    'SKB, 2011. Long-term safety for the final repository. SKB TR-11-01, Svensk Kärnbränslehantering AB.',
    'SSMFS 2008:21. Strålsäkerhetsmyndighetens föreskrifter om säkerhet i kärntekniska anläggningar.',
    'Uncited U, 2001. Never cited anywhere.', 'Appendix A', 'The appendix cites (Smith, 2020) again.',
  ];
  const levels = [0, null, null, null, null, 0, null, null, 1, null, 1, null, null, null, null, 0, null];
  const doc = P.parseDocument(texts.map((text, i) => ({ text, story: 'body', level: levels[i] })));
  const who = (e) => e && (e.authors[0] || e.abbrev);
  check('the list begins at its heading and ends at the next of its level, past its two parts', [doc.list.start, doc.list.end], [5, 15]);
  check('its entries, the abbreviated name among them', doc.list.entries.map(who), ['Smith', 'Jones', 'Data report', 'Brown', 'SKB', 'SSMFS', 'Uncited']);
  check('citations before and after it, none inside', doc.groups.map((g) => [g.para, g.text]),
    [[1, '(Smith, 2020; Jones 2019)'], [2, '(2018)'], [3, '(Data report, Section 2.1; SKB 2011)'], [4, '(SSMFS 2008:37)'], [16, '(Smith, 2020)']]);
  check('a number in brackets is none where the list has no numbers, and is put aside', doc.aside.map((x) => [x.why, x.para, x.text, texts[x.para].slice(x.start, x.end)]),
    [['number', 2, '[1]', '[1]']]);
  check('an abbreviated name in a parenthesis is a reference, with its locator', doc.groups[2].refs.map((r) => [r.label, r.locatorLabel, r.locator]),
    [['Data report', 'section', '2.1'], ['SKB 2011', '', '']]);
  check('each reference tied to its entry -- a designation only to its own', doc.refs.filter((r) => r.num === null).map((r) => who(r.entry)),
    ['Smith', 'Jones', 'Brown', 'Data report', 'SKB', null, 'Smith']);
  check('entries keep their report numbers', doc.refs.filter((r) => r.entry && r.entry.report).map((r) => r.entry.report), ['TR-19-05', 'TR-11-01']);
  check('the uncited entry; a name or designation in running text counts as cited', P.uncitedEntries(doc).map((e) => e.text), ['Uncited U, 2001. Never cited anywhere.']);
  check('... unless an existing Zotero citation cites it', P.uncitedEntries(doc, [['Uncited', '2001']]), []);
  check('same authors and year, one key', doc.refs[0].key === doc.refs[doc.refs.length - 1].key, true);
  const flat = P.parseDocument(texts.map((text) => ({ text, story: 'body' })));
  check('without outline levels the list ends after its last entry', [flat.list.start, flat.list.end], [5, 15]);
  check('... and reads the same entries', flat.list.entries.map(who), doc.list.entries.map(who));
  const alone = P.parseDocument(['Intro (Data report and Climate report).', 'Rates (as described in the Climate report) and (see Climate report, 2020).',
    'Data report\nSKB TR-19-05', 'References with abbreviated names', 'Data report, 2019. Data for the assessment.',
    'Climate report, 2020. Climate for the assessment.', 'Other references', 'Brown P, 2018. Groundwater flow at Forsmark.']
    .map((text) => ({ text, story: 'body' })));
  check('the heading of abbreviated names may begin the list itself', [alone.list.start, alone.list.entries.map(who)],
    [3, ['Data report', 'Climate report', 'Brown']]);
  check('an abbreviated name is cited alone or after a lead-in, not inside prose, nor as a label in a figure',
    alone.groups.map((g) => describe(g)), [['parenthesis', '(Data report and Climate report)', 'Data report', 'Climate report'], ['parenthesis', '(see Climate report, 2020)', 'Climate report 2020 <see>']]);
  const prose = ['Intro.', ...Array.from({ length: 12 }, (_, k) => `Following Abarca et al. (20${10 + k}), the flow is ${k}.`)];
  check('a run of prose with citations is not a reference list', P.parseDocument(prose.map((text) => ({ text, story: 'body' }))).list, null);
  const notes = P.parseDocument([{ text: 'Body.', story: 'body' }, { text: 'A note (Smith 2020).', story: 'footnote' }]);
  check('footnotes are read', notes.groups.map((g) => [g.story, g.text]), [['footnote', '(Smith 2020)']]);
}

/* ---- years that are none ------------------------------------------------------ */
{
  const body = (...texts) => texts.map((text) => ({ text, story: 'body' }));
  const seen = (doc) => doc.groups.map((g) => describe(g));
  const aside = (doc) => doc.aside.map((x) => [x.why, x.text]);
  for (const text of ['Heights are given in the system RH 2000 (RH 2000).', 'It was funded by the EU (Horizon 2020).',
    'The shoreline (Forsmark, 2000 AD) and later (Forsmark, 5000 BC).', 'In Swedish (Birka, 800 e.Kr.; Birka 1700 f.Kr.).',
    'The file is SDM2026.zip (see SDM2026.zip).', 'In the workbook (Model_2020_08.xlsx, PSAR\\2020\\Main).', 'On that day (Forsmark, 28/9/2020).']) {
    check(`no citation in ${JSON.stringify(text)}`, found(text), []);
  }
  check('a standard is a designation, with the year of its edition', P.findInParagraph('Concrete (SS-EN 1992-1-1:2005) and quality (ISO 9001:2015).').map((g) => [g.refs[0].designation, g.refs[0].yearKey]),
    [['SS-EN 1992-1-1:2005', '2005'], ['ISO 9001:2015', '2015']]);
  check('... and is found in a title by its number', P.designationsIn('Eurocode 2, SS-EN 1992-1-1:2005, Design of concrete structures').map((k) => k[1]), ['SSEN 1992-1-1:2005']);

  const list = ['References', 'Lindmark L, Öhman J, 2025. Updated site description.', 'Smith J, 2020. Buffer erosion.', 'Jones A, 2019. Sulphide transport.', 'Brown P, 2018. Groundwater flow.'];
  const doubtful = P.parseDocument(body(
    'The updated description (UHSD2025; Lindmark and Öhman, 2025) is used.', 'Its files (AHn 2020-09-28, Smith 2020) are kept.',
    'The model times [2500, 2750, 3000] of the figure (Plan 2085).', 'The model UHSD2025 alone (UHSD2025).', ...list));
  check('a model\'s name, a date, a year to come and a list of numbers are no citations; the words stay with the citation beside them',
    seen(doubtful), [['parenthesis', '(UHSD2025; Lindmark and Öhman, 2025)', 'Lindmark & Öhman 2025 <UHSD2025>'],
      ['parenthesis', '(AHn 2020-09-28, Smith 2020)', 'Smith 2020 <AHn 2020-09-28>']]);
  check('... but are put aside, each with why', aside(doubtful),
    [['name', 'UHSD2025'], ['date', 'AHn 2020-09-28'], ['future', 'Plan 2085'], ['number', '[2500, 2750, 3000]'], ['number', '[2500, 2750, 3000]'],
      ['number', '[2500, 2750, 3000]'], ['name', 'UHSD2025']].filter((x, k) => k < 4 || k > 5));
  check('... unless the list has the work', seen(P.parseDocument(body('The model (UHSD2025).', ...list.slice(0, 1), 'UHSD, 2025. Updated description of the site.', ...list.slice(2)))),
    [['parenthesis', '(UHSD2025)', 'UHSD 2025']]);
  const key = doubtful.aside.find((x) => x.why === 'name').ref;
  check('... or the user says that it is one', seen(P.parseDocument(body('The model (UHSD2025).', ...list), { cited: new Set([P.refKey(key)]) })), [['parenthesis', '(UHSD2025)', 'UHSD 2025']]);
  const [next, later] = [1, 2].map((k) => new Date().getFullYear() + k);
  const coming = P.parseDocument(body(`The report (Plan ${next}; Plan ${later}).`, ...list));
  check('the year to come may be printed on what is out already, the one after it may not', [seen(coming), aside(coming)],
    [[['parenthesis', `(Plan ${next}; Plan ${later})`, `Plan ${next} >Plan ${later}<`]], [['future', `Plan ${later}`]]]);
  const file = P.parseDocument(body('The model (Lager B2020; Smith 2019).', ...list));
  check('a letter and four digits are no year at all, and nothing is put aside', [seen(file), aside(file)], [[['parenthesis', '(Lager B2020; Smith 2019)', 'Smith 2019 <Lager B2020>']], []]);
  const programs = P.parseDocument(body('Excel 2019', 'It was made (Excel 2019, 2021).'));
  check('a program is put aside with every year after it, and a cell of a table with where it stands', [seen(programs), programs.aside.map((x) => [x.why, x.para, x.text, x.start, x.end])],
    [[], [['name', 0, 'Excel 2019', 0, 10], ['name', 1, 'Excel 2019', 13, 23], ['name', 1, '2021', 25, 29]]]);
  // "[–]" and "[-]" are the unit of what has none: no number is in them.
  const units = P.parseDocument(body('Porosity [–] and sorption [ - , - ] in cell [3].', 'As shown [1] and [2].'));
  check('brackets with no number in them, beside some that cite', units.refs.map((r) => r.label), ['[3]', '[1]', '[2]']);
  check('... and nothing but such', P.parseDocument(body('Porosity [–].', 'Sorption [-].')).refs.length, 0);
  const three = ['References', '[1] Smith J, 2020. A title.', '[2] Jones A, 2019. A title.', '[3] Brown P, 2018. A title.'];
  const far = P.parseDocument(body('As shown [3], [16] and [17].', ...three));
  check('a number a little past the list is a citation without an entry, one far past it is none', [seen(far), aside(far)],
    [[['numbered', '[3]', '[3]'], ['numbered', '[16]', '[16]']], [['number', '[17]']]]);
  const [low, high] = ['As [1] and [2, 3] show.', 'The masses [500] and [44].'].map((t) => P.parseDocument(body(t)));
  check('without a list, numbers cite where most of those up to the greatest occur', [seen(low).length, aside(low), seen(high), aside(high)], [2, [], [], [['number', '[500]'], ['number', '[44]']]]);
  // Words that may be names: what the list says, and what is put aside without it.
  const words = ['It thawed (May 1973; March 1991) and froze (In 2017), as Smith and In (2017) say.', 'He (2019) saw it (Page 2005), and used it (Excel 2019; Microsoft Office 2016).',
    'On that day (12 March 1991), or later (May 1974).', 'The first (So & Lee 2019).'];
  const named = ['May R M, 1973. Stability of model ecosystems.', 'March J, 1991. Exploration and exploitation.', 'Smith J, In J, 2017. Pilot studies.', 'He Y, Li X, 2019. Sorption on clay.', 'So K, Lee J, 2019. Ice on lakes.',
    'Page L, 2005. A title in full.', 'Excel A, 2019. A work of that name.'];
  const by = P.parseDocument(body(...words, 'References', ...named));
  check('a word that the list has as an author of that year is one, the first where no other is cited, but no date', seen(by), [
    ['parenthesis', '(May 1973; March 1991)', 'May 1973', 'March 1991'], ['narrative', '(2017)', 'Smith & In 2017 [a]'], ['narrative', '(2019)', 'He 2019 [a]'], ['parenthesis', '(Page 2005)', 'Page 2005'],
    ['parenthesis', '(Excel 2019; Microsoft Office 2016)', 'Excel 2019 >Microsoft Office 2016<'], ['parenthesis', '(So & Lee 2019)', 'So & Lee 2019']]);
  check('... each tied to its entry', by.refs.map((r) => r.entry && r.entry.authors[0]), ['May', 'March', 'Smith', 'He', 'Page', 'Excel', 'So']);
  const bare = P.parseDocument(body(...words));
  check('without a list, what may be the person before, a page or a program is put aside', aside(bare), [['word', 'He (2019)'], ['word', 'Page 2005'], ['name', 'Excel 2019'], ['name', 'Microsoft Office 2016']]);
  const plain = body('Erosion (Smith 2020; Jones 2019), and as Smith (2020) says.', ...list);
  const without = P.parseDocument(plain, { aside: new Set(['smith|2020']) });
  check('what the user says is no citation is put aside wherever it stands, its words kept with its neighbour', [seen(without), aside(without)],
    [[['parenthesis', '(Smith 2020; Jones 2019)', 'Jones 2019 <Smith 2020>']], [['user', 'Smith 2020'], ['user', 'Smith (2020)']]]);
  check('... and the next year of the same authors stays, with the words of the first', seen(P.parseDocument(body('Erosion (Smith 2020, 2021).', ...list), { aside: new Set(['smith|2020']) })),
    [['parenthesis', '(Smith 2020, 2021)', 'Smith 2021 <Smith 2020>']]);
  check('... after another citation too', seen(P.parseDocument(body('Erosion (Berg 2018; Smith 2020, 2021).', ...list), { aside: new Set(['smith|2020']) })),
    [['parenthesis', '(Berg 2018; Smith 2020, 2021)', 'Berg 2018', 'Smith 2021 <Smith 2020>']]);
  check('an address of what is put aside is one of the text', without.aside.map((x) => plain[x.para].text.slice(x.start, x.end)), ['Smith 2020', 'Smith (2020)']);
}

/* ---- names ------------------------------------------------------------------ */
{
  const body = (...texts) => texts.map((text) => ({ text, story: 'body' }));
  const list = ['References', 'Hedin A, 2020. Corrosion calculations.', 'Petrone J, Sohlenius G, Ising J, 2020. Depth of regolith.', 'Kruseman G, de Ridder N, 1994. Pumping test data.', 'van Loon L, 2010. Diffusion.'];
  const doc = P.parseDocument(body('See the calculations in the PSAR in Hedin (2020).', 'Regolith (Petrone et al. 2020). Consult Petrone et al. (2020) for it.',
    'It is found in Kruseman G, de Ridder N (1994).', 'As van Loon (2010) shows (see also van Loon 2010).', ...list));
  check('words in front of a name go back to the text, or into the prefix, when the document cites what is left', doc.groups.map((g) => describe(g)), [
    ['narrative', '(2020)', 'Hedin 2020 [a]'], ['parenthesis', '(Petrone et al. 2020)', 'Petrone et al. 2020'], ['narrative', '(2020)', 'Petrone et al. 2020 [a]'],
    ['narrative', '(1994)', 'Kruseman & de Ridder 1994 [a]'], ['narrative', '(2010)', 'van Loon 2010 [a]'], ['parenthesis', '(see also van Loon 2010)', 'van Loon 2010 <see also>']]);
  const texts = body('See the calculations in the PSAR in Hedin (2020).', 'Regolith (Petrone et al. 2020). Consult Petrone et al. (2020) for it.');
  check('... and the author begins after them', [doc.groups[0], doc.groups[2]].map((g) => texts[g.para].text.slice(g.authorStart, g.end)), ['Hedin (2020)', 'Petrone et al. (2020)']);
  check('every one of them is tied to its entry', doc.refs.every((r) => !!r.entry), true);
  const two = P.parseDocument(body('Two of a name (Ray D. Lloyd et al., 1972; R.D. Evans et al., 1972; J. Lloyd et al., 1972).', 'And Evans et al. (1972).'));
  check('given names and initials tell namesakes apart, in the label only where there is another', two.refs.map((r) => r.label),
    ['Ray D Lloyd et al. 1972', 'R D Evans et al. 1972', 'J Lloyd et al. 1972', 'Evans et al. 1972']);
  check('... and in the key', new Set(two.refs.map((r) => r.key)).size, 4);
  check('... initials alone too', P.parseDocument(body('Two (M Nilsson 2020; K Nilsson 2020).')).refs.map((r) => [r.label, r.key]), [['M Nilsson 2020', 'nilsson~m|2020'], ['K Nilsson 2020', 'nilsson~k|2020']]);
  check('without a list, what the text cites elsewhere tells where a name begins', P.parseDocument(texts).refs.map((r) => r.label), ['PSAR in Hedin 2020', 'Petrone et al. 2020', 'Petrone et al. 2020']);
  check('... in a parenthesis the words in front of it are the prefix', P.parseDocument(body('Corrosion (Consult Hedin 2020).', ...list)).groups.map((g) => describe(g)), [['parenthesis', '(Consult Hedin 2020)', 'Hedin 2020 <Consult>']]);
}

/* ---- a citation and its entry ------------------------------------------------- */
{
  const body = (...texts) => texts.map((text) => ({ text, story: 'body' }));
  const list = ['References', 'Öhman J, Vidstrand P, 2014. SR-PSU Bedrock hydrogeology. TD12 – Water-supply wells in rock. SKB P-14-05, Svensk Kärnbränslehantering AB.',
    'Öhman J, Follin S, Odén M, 2014. SR-PSU Hydrogeological modelling. TD11 – Temperate climate conditions. SKB P-14-04, Svensk Kärnbränslehantering AB.',
    'Smith J, 2020. The first work of that year on erosion.', 'Smith J, 2020. Quite another work, about sulphide.',
    'Lloyd, Ray D., Jee W, Atherton D, 1972. Americium in beagles.', 'Lloyd, John, Bruenger F, Mays C, 1972. Californium in hamsters.',
    'Jones A, 2019. Sulphide transport in clay.', 'Jones A, 2019. Sulphide transport in clay. Journal of Hydrology 5.'];
  const reports = (text) => P.parseDocument(body(text, ...list)).refs.map((r) => (r.entry ? r.entry.para : (r.entries || []).map((e) => e.para)));
  check('of two works by one first author in one year, the one whose other authors are cited', reports('(Öhman et al. 2014); (Öhman & Vidstrand 2014); (Öhman, Follin & Odén 2014)'), [3, 2, 3]);
  check('... with a slip in the second name', reports('(Öhman & Vistrand 2014)'), [2]);
  check('... and both where the citation does not tell', [reports('(Öhman 2014)'), reports('(Smith 2020)')], [[[2, 3]], [[4, 5]]]);
  check('... none where the cited authors are others', reports('(Öhman & Selroos 2014); (Smith et al. 2020)'), [[], []]);
  check('the given name tells two of a surname apart', reports('(Ray D. Lloyd et al., 1972); (R. D. Lloyd et al., 1972); (J. Lloyd et al., 1972); (Lloyd et al. 1972)'), [6, 6, 7, [6, 7]]);
  check('one work entered twice is one entry', reports('(Jones 2019)'), [8]);
  const fits = (text, ...entries) => P.parseDocument(body(text, 'References', ...entries, 'Holm L, 2016. A title.', 'Lind M, 2015. A title.')).refs.map((r) => (r.entry ? r.entry.para : (r.entries || []).map((e) => e.para)));
  check('... two reports of like titles are two by their numbers', fits('(SKB 2010)', 'SKB, 2010. Data report for the safety assessment. SKB TR-10-52, Svensk Kärnbränslehantering AB.',
    'SKB, 2010. Data report for the safety assessment. SKB TR-10-53, Svensk Kärnbränslehantering AB.'), [[2, 3]]);
  check('a name alone is rather the work of that author alone, two names the work of those two',
    fits('(Berg 2020); (Berg & Lund 2020)', 'Berg A, Lund B, Dahl C, 2020. Copper in clay.', 'Berg A, 2020. Sulphide in rock.', 'Berg A, Lund B, 2020. Uranium in water.'), [3, 4]);
  check('"et al." is the entry that has it, a name alone the one that has not',
    fits('(Hursh et al. 1969; Hursh 1969)', 'Hursh J B, et al., 1969. Oral ingestion of uranium by man.', 'Hursh J B, 1969. The loss of thorium from the skeleton.'), [2, 3]);
  check('two of a surname with the same first initial are told apart by all of them',
    fits('(R. D. Lloyd et al. 1972); (R.P. Lloyd et al. 1972)', 'Lloyd, R.D., Jee W, Atherton D, 1972. Americium in beagles.', 'Lloyd, R.P., Bruenger F, Mays C, 1972. Californium in hamsters.'), [2, 3]);
  const apart = P.parseDocument(['(Dang, Jaiswal, et al., 1992); (Dang, Pullat et al. 1992); (Dang et al. 1992); (Dang, Jaiswal, Murthy, et al. 1992); (Dang, Smith, et al. 1992); (Berg, Lund, et al. 2001)', 'References',
    'Dang H S, Pullat V R, Pillai K C, 1992. Uranium in urine.', 'Dang H S, Jaiswal D D, Murthy K B S, Sunta C M, 1992. Thorium in bio-assay.', 'Berg A, Lund B, 2001. A work of two.', 'Smith J, 2020. A title.'].map((text) => ({ text, story: 'body' })));
  check('co-authors named before "et al." tell the entries apart, and are in the label', apart.refs.map((r) => [r.label, r.entry ? r.entry.para : (r.entries || []).map((e) => e.para)]),
    [['Dang, Jaiswal et al. 1992', 3], ['Dang, Pullat et al. 1992', 2], ['Dang et al. 1992', [2, 3]], ['Dang, Jaiswal, Murthy et al. 1992', 3], ['Dang, Smith et al. 1992', []], ['Berg, Lund et al. 2001', 4]]);
  check('entries that a citation may point to are not uncited', P.uncitedEntries(P.parseDocument(body('(Öhman 2014; Smith 2020; Lloyd et al. 1972; Jones 2019)', ...list))).length, 1);
}

/* ---- more than one list, and lists that are not plain --------------------------- */
{
  const at = (rows) => rows.map(([text, level, number]) => ({ text, story: 'body', level: Number.isInteger(level) ? level : null, number }));
  const works = (n, name) => Array.from({ length: n }, (_, k) => [`${name}${'abcdefgh'[k]} A, 20${10 + k}. The title of number ${k} in full.`]);
  const spans = (doc) => doc.lists.map((l) => [l.start, l.end, l.entries.length]);
  const two = P.parseDocument(at([['Main text (Alfaa 2010; Betaa 2010).', null], ['References', 0], ...works(5, 'Alfa'), ['Appendix A', 0], ['More (Betaa 2010; Alfaa 2010; Betaz 2011).'],
    ['References', 1], ...works(3, 'Beta'), ['Appendix B', 0], ['Last (Betab 2011).']]));
  check('an appendix has a list of its own', spans(two), [[1, 7, 5], [9, 13, 3]]);
  check('... the longest is the document\'s', two.list.start, 1);
  check('... and a citation is looked for in the list it is under, then in the others', two.refs.map((r) => (r.entry ? r.entry.para : null)), [2, 10, 10, 2, null, 11]);
  const numbers = P.parseDocument(at([['Main [1] and [2, 3].', null], ['References', 0], ['[1] Smith J, 2020. A title.'], ['[2] Jones A, 2019. A title.'], ['[3] Brown P, 2018. A title.'],
    ['Appendix', 0], ['Its own [1].'], ['References', 1], ['[1] Berg K, 2017. A title.'], ['[2] Holm L, 2016. A title.'], ['[3] Lind M, 2015. A title.']]));
  check('a number means what it means in the list it is under', numbers.refs.map((r) => [r.label, r.entry.para]), [['[1]', 2], ['[2]', 3], ['[3]', 4], ['[1] (list 2)', 8]]);
  check('... so there are two decisions for it', numbers.refs[0].key === numbers.refs[3].key, false);
  const ranges = at([['Dense [1], wet [2, 3] and old [1–3].', null], ['References', 0], ['[1] Smith J, 2020. A title.'], ['[2] Jones A, 2019. A title.'], ['[3] Brown P, 2018. A title.']]);
  const without = P.parseDocument(ranges, { aside: new Set(['#2']) });
  check('a number that the user says is no citation takes its brackets with it, each put aside under that number', [without.refs.map((r) => r.label), without.aside.map((x) => [x.text, x.why, P.refKey(x.ref)])],
    [['[1]'], [['[2, 3]', 'user', '#2'], ['[1–3]', 'user', '#2']]]);
  check('what no citation points to in the list of an appendix is uncited too', P.uncitedEntries(two).map((e) => e.authors[0]), ['Alfab', 'Alfac', 'Alfad', 'Alfae', 'Betac']);
  const theirs = (skb) => at([['Main (SKB 2011; Smith 2020).', null], ['References', 0], ['SKB, 2011. Long-term safety for the final repository. SKB TR-11-01, Svensk Kärnbränslehantering AB.'], ['Smith J, 2020. A title of one work.'], ['Brown P, 2018. Groundwater flow.'],
    ['Appendix', 0], ['Its own (SKB 2011; Smith 2020).'], ['References', 1], [skb], ['Smith J, 2020. A title of one work.'], ['Lind M, 2015. A third title.']]);
  const other = P.parseDocument(theirs('SKB, 2011. Groundwater chemistry at the repository depth. SKB R-11-05, Svensk Kärnbränslehantering AB.'));
  check('an author and year that means another work in the list of an appendix is another reference', other.refs.map((r) => [r.label, r.key, r.entry.report]),
    [['SKB 2011', 'skb|2011', 'TR-11-01'], ['Smith 2020', 'smith|2020', ''], ['SKB 2011 (list 2)', 'skb|2011@2', 'R-11-05'], ['Smith 2020', 'smith|2020', '']]);
  check('... and one where both lists have the same work', P.parseDocument(theirs('SKB, 2011. Long-term safety for the final repository. SKB TR-11-01.')).refs.map((r) => r.label), ['SKB 2011', 'Smith 2020', 'SKB 2011', 'Smith 2020']);
  check('... either is put aside by what the user says of it', P.parseDocument(theirs('SKB, 2011. Groundwater chemistry. SKB R-11-05.'), { aside: new Set(['skb|2011@2']) }).refs.map((r) => r.label), ['Smith 2020', 'Smith 2020']);
  const auto = P.parseDocument(at([['As shown [2].', null], ['1. A numbered paragraph of the text, which is no entry.'], ['References', 0], ['Smith J, 2020. A title.', null, 1], ['Jones A, 2019. A title.', null, 2], ['Brown P, 2018. A title.', null, 3]]));
  check('the numbers Word gives the entries are theirs', auto.refs.map((r) => [r.label, r.entry && r.entry.authors[0]]), [['[2]', 'Jones']]);
  const heads = P.parseDocument(at([['Intro (Smith 2020).'], ['References', 0], ['SKB reports', 1], ...works(3, 'Alfa'), ['Other', 1], ['Smith J, 2020. A title.'], ['Appendix', 0], ['Text.']]));
  check('headings below the list\'s own divide it', [spans(heads), heads.refs[0].entry && heads.refs[0].entry.para], [[[1, 8, 4]], 7]);
  const short = P.parseDocument(at([['Intro (Smith 2020).'], ['References', 0], ['Smith J, 2020. A title.'], ['Jones A, 2019. A title.'], ['Appendix', 0], ['Text.']]));
  check('a short list is one where it is all there is under its heading', spans(short), [[1, 4, 2]]);
  check('... but a chapter of that name is not', P.parseDocument(at([['References', 0], ['Smith J, 2020. A title is discussed here.'], ['The next is prose.'], ['And so is this.'], ['And this.'], ['Text', 0]])).lists.length, 0);
  const chapter = P.parseDocument(at([['Intro (Alfaa 2010).'], ['References', 0], ['1. The reports that this work rests on are listed last.'], ['2. They are ordered by the name of the author.'], ['3. The standards stand in a table of their own.'],
    ['Text', 0], ['References', 0], ...works(5, 'Alfa')]));
  check('... nor one of numbered paragraphs, beside the list', [spans(chapter), chapter.refs[0].entry.para], [[[6, null, 5]], 7]);
  const inside = P.parseDocument(at([['Intro (Betaa 2010).'], ['References', 0], ...works(3, 'Alfa'), ['Literature', 1], ...works(3, 'Beta'), ['The reports may be had of SKB (Alfaa 2010).'], ['Appendix', 0], ['Text.']]));
  check('a heading of that name within the list begins no other, and what stands below the last entry is not read', [spans(inside), inside.refs.length, inside.refs[0].entry.para], [[[1, 10, 6]], 1, 6]);
  const headless = P.parseDocument(at([...Array.from({ length: 6 }, (_, k) => [`Paragraph ${'abcdef'[k]} of the text says nothing of anybody.`]), ['It cites (Alfab 2011).'], ...works(7, 'Alfa')]));
  check('without a heading, a long dense run of entries after the text is the list', [spans(headless), headless.refs.map((r) => r.entry.para)], [[[7, null, 7]], [8]]);
  const ends = P.parseDocument(at([['Intro (Smith 2020).'], ['References', 0], ['Smith J, 2020. A page about clay. https://example.org/clay'], ['The address is that of the first edition.'], ['Jones A, 2019. A title without its full stop'], ['Reports', 1],
    ['Brown P, 2018. A title.'], ['End', 0]]));
  check('an entry that ends in an address is whole, and none goes on past a heading', ends.list.entries.map((e) => e.text),
    ['Smith J, 2020. A page about clay. https://example.org/clay', 'Jones A, 2019. A title without its full stop', 'Brown P, 2018. A title.']);
  const broken = P.parseDocument(at([['Intro (Öhman 2008; Smith 2020).'], ['References', 0], ['Öhman J, 2008. Site investigation of the area at'], ['Forsmark, stage 2.3 of the work.'], ['SKB R-08-95, Svensk Kärnbränslehantering AB.'],
    ['Smith J, 2020. A title.'], ['Jones A, 2019. A title.'], ['End', 0]]));
  check('an entry broken over lines is one, and has the number on its last line', broken.list.entries.map((e) => [e.para, e.authors[0], e.report, e.text]),
    [[2, 'Öhman', 'R-08-95', 'Öhman J, 2008. Site investigation of the area at Forsmark, stage 2.3 of the work. SKB R-08-95, Svensk Kärnbränslehantering AB.'], [5, 'Smith', '', 'Smith J, 2020. A title.'], [6, 'Jones', '', 'Jones A, 2019. A title.']]);
  const appendix = P.parseDocument(at([['Intro (Alfaa 2010).'], ['References', 0], ...works(4, 'Alfa'), ...Array.from({ length: 45 }, (_, k) => [`A paragraph of the appendix, number ${'abcdefghij'[k % 10]}, without a heading.`]), ['It cites (Alfab 2011).']]));
  check('what follows the last entry at length is no part of the list', [spans(appendix), appendix.refs.length], [[[1, 6, 4]], 2]);
  const long = 'Gosling S, Müller Schmied H, ' + Array.from({ length: 40 }, (_, k) => `Author${'abcdefghijklmnopqrst'[k % 20]}${'xy'[k >> 5]} A`).join(', ') + ', 2019. A title.';
  check('initials in front of the names in a numbered list, and the year last', [
    entry('5. J. Smith, A. B. Jones, Copper in 1995 and later. Science 12, 45–56 (2020).'), entry('[6] J.-P. Smith and A. van der Berg, “Copper,” J. Nucl. Mater., vol. 12, pp. 45–56, Mar. 2020.'),
    entry('8. Ch. Smith, A.B. Jones, C. Berg, et al., Copper, J. Nucl. Mater. 12 (2020) 45–56.')],
  [[5, ['Smith', 'Jones'], '2020'], [6, ['Smith', 'van der Berg'], '2020'], [8, ['Smith', 'Jones', 'Berg'], '2020']]);
  check('... with "et al." and the year after the journal, whatever years are in the title and among the pages', [
    entry('2. Smith J, Jones AB, et al. Copper in 1995 and later. J Nucl Mater. 2020;18(4):1901-1910.'), entry('3. Smith J, Jones AB. Copper in 1995. J Nucl Mater 2020 Mar 3. Available from: https://a.se/2021')],
  [[2, ['Smith', 'Jones'], '2020'], [3, ['Smith', 'Jones'], '2020']]);
  check('... which is no list of names without its number', entry('J. Smith, A. B. Jones, Copper. Science 12, 45–56 (2020).'), null);
  check('an entry of forty authors', P.readEntry(long).authors.length, 42);
  check('initials with full stops and a hyphen, and a particle with a capital', [entry('Omberg, L.-G., & Norden, S. (2011). A title.'), entry('La Pointe P R, 1995. A title of it.')],
    [[null, ['Omberg', 'Norden'], '2011'], [null, ['La Pointe'], '1995']]);
}

/* ---- citations the list has no entry for ------------------------------------------ */
{
  const doc = P.parseDocument(['(Smith 2019; Jonas 2019; Brown & Lind 2017; Zzyzx 1999; SKB TR-11-01; Smith 2020)', 'References', 'Smith J, 2020. A title.', 'Smith J, 2012. A title.', 'Jones A, 2019. A title.',
    'Brown P, 2017. A title.', 'Brown P, Lind M, 2018. A title.'].map((text) => ({ text, story: 'body' })));
  const near = doc.refs.map((r) => P.nearestEntries(doc, r).map((e) => e.text.slice(0, -10)));
  check('the nearest entries: another year of the author, a name a letter off in the same year; co-authors before years',
    near, [['Smith J, 2020', 'Smith J, 2012'], ['Jones A, 2019'], ['Brown P, Lind M, 2018', 'Brown P, 2017'], [], [], []]);
  check('... as many as asked for', P.nearestEntries(doc, doc.refs[0], 1).length, 1);
  check('... none by another name in another year', P.nearestEntries(doc, P.findInParagraph('(Jonas 2017)')[0].refs[0]), []);
}

/* ---- the user's list of abbreviated names ------------------------------------ */
{
  const read = P.readNameList([
    'Data report: SKB TR-10-52', 'Main report\tTR-11-01', 'Limits: SSMFS 2008:37', 'Lane book: LANE0014',
    'Group item: http://zotero.org/groups/777/items/OHMAN014', 'The old one: SKB 2010', 'Erosion paper: buffer erosion dilute',
    'Climate report, 2020. Climate for the assessment. Svensk Kärnbränslehantering AB.', '# a note', '', 'no colon',
    'Data report: SKB TR-10-53', '“Fuel report”, 2010: SKB TR-10-46',
  ].join('\n'));
  check('the list: each name with what it refers to',
    read.names.map((n) => [n.name, n.target.kind, n.target.report || n.target.designation || n.target.key || n.target.text]),
    [['Data report', 'report', 'TR-10-52'], ['Main report', 'report', 'TR-11-01'], ['Limits', 'designation', 'SSMFS 2008:37'],
      ['Lane book', 'key', 'LANE0014'], ['Group item', 'key', 'OHMAN014'], ['The old one', 'author', 'SKB 2010'],
      ['Erosion paper', 'words', 'buffer erosion dilute'], ['Climate report', 'words', 'Climate for the assessment 2020'],
      ['Fuel report', 'report', 'TR-10-46']]);
  check('... an item link with its library, an author and year read as a citation, SKB\'s numbers told from anyone\'s',
    [read.names[4].target.library, read.names[5].target.authors, read.names[5].target.yearKey, read.names[0].target.skb, read.names[1].target.skb],
    ['groups/777', ['SKB'], '2010', true, false]);
  check('lines it cannot read, and a name given twice', read.problems, [
    { line: 11, reason: 'there is no colon between the name and what it refers to' },
    { line: 12, reason: '“Data report” is listed twice; the first is used' }]);
  check('the line for an entry under "References with abbreviated names"',
    ['Data report, 2010. Data report for the safety assessment SR-Site. SKB TR-10-52, Svensk Kärnbränslehantering AB.',
      'Climate report, 2020. Climate for the assessment. Svensk Kärnbränslehantering AB.', 'Memo, 2020.'].map((t) => P.nameLine(P.readAbbreviatedEntry(t))),
    ['Data report: SKB TR-10-52', 'Climate report: Climate for the assessment 2020', '']);

  const names = P.readNameList('Data report: SKB TR-10-52\nClimate report: SKB TR-10-49').names;
  const bolded = 'In bold, the Data Report is the name.';
  const at = bolded.indexOf('Data Report');
  const paras = [
    { text: 'The Data report', level: 0 },
    { text: 'As the Data report shows, and the data report does not, rates are low (Data report, Section 2.1).' },
    { text: bolded, bold: [[at, at + 'Data Report'.length]] },
    { text: 'Data report\nSKB TR-10-52' },
    { text: 'Contents: Climate report 7', fixed: [[0, 26]] },
    { text: 'Smith (2020, as in the Data report) agrees; see the Climate report (Section 3).' },
    { text: 'References', level: 0 },
    { text: 'SKB, 2010. Data report for the safety assessment SR-Site. SKB TR-10-52, Svensk Kärnbränslehantering AB.' },
    { text: 'Smith J, 2020. Buffer erosion. Applied Clay Science 185.' },
    { text: 'Uncited U, 2001. Never cited anywhere.' },
  ].map((p) => Object.assign({ story: 'body', level: null }, p));
  const doc = P.parseDocument(paras, { names });
  check('a listed name is a citation in running text -- in bold even with a capital out of place, not in bold only as listed -- and in a parenthesis;'
    + ' not in a heading, alone on its line, in a field\'s result, or inside another citation',
  doc.groups.map((g) => [g.para, ...describe(g)]), [
    [1, 'inline', 'Data report', 'Data report'], [1, 'parenthesis', '(Data report, Section 2.1)', 'Data report @section:2.1'],
    [2, 'inline', 'Data Report', 'Data report'],
    [5, 'narrative', '(2020, as in the Data report)', 'Smith 2020 >as in the Data report< [a]'], [5, 'inline', 'Climate report', 'Climate report']]);
  const named = doc.refs.filter((r) => r.abbrev);
  check('where each name stands, and whether it is in bold', named.map((r) => [paras[doc.groups[r.group].para].text.slice(...r.at), r.bold]),
    [['Data report', false], ['Data report', false], ['Data Report', true], ['Climate report', false]]);
  check('one decision for a name, wherever and however it is cited', [...new Set(named.map((r) => r.key))], ['n|data report', 'n|climate report']);
  check('a name is tied to the entry with its report number', named.map((r) => r.entry && r.entry.authors[0]), ['SKB', 'SKB', 'SKB', null]);
  check('... which is cited, then', P.uncitedEntries(doc).map((e) => e.text), ['Uncited U, 2001. Never cited anywhere.']);
  check('without a reference list, the names are found all the same',
    P.parseDocument(paras.slice(0, 6), { names }).groups.map((g) => g.text), ['Data report', '(Data report, Section 2.1)', 'Data Report', '(2020, as in the Data report)', 'Climate report']);
  check('without the list, a name in running text is not a citation', P.parseDocument(paras).groups.map((g) => g.text), ['(2020, as in the Data report)']);

  // From SKB's PSAR reports: what the name must not be taken for.
  const bold = (text, words) => ({ text, story: 'body', bold: [[text.indexOf(words), text.indexOf(words) + words.length]] });
  const more = P.parseDocument([
    bold('The Activities and input data report is another report.', 'Activities and input data report'),
    bold('As in the Data Report, bold with a capital out of place.', 'Data Report'),
    { text: 'Initial state report for the safety assessment SR-PSU (SKB TR-14-02).', story: 'body' },
    { text: 'As described in the SR-Site Geosphere process report (SKB TR-10-48).', story: 'body' },
    { text: 'As SKB’s Data report shows, not in bold.', story: 'body' },
  ], { names: P.readNameList('Data report: SKB TR-10-52\nInitial state report: SKB TR-23-02\nGeosphere process report: SKB TR-14-05').names });
  check('in bold, the first letter as listed ("input data report" is another report\'s name, "Data Report" this one\'s);'
    + ' not in bold, not at the start of a line, where it begins a title, nor after a qualifier such as "SR-Site"',
  more.groups.map((g) => [g.para, g.kind, g.text]),
  [[1, 'inline', 'Data Report'], [2, 'parenthesis', '(SKB TR-14-02)'], [3, 'parenthesis', '(SKB TR-10-48)'], [4, 'inline', 'Data report']]);
}

console.log(`${CASES.length} paragraphs: ${checks} checks`);
if (failures.length) {
  console.log(`${failures.length} FAILED:`);
  for (const f of failures) console.log(`  ${f}`);
  process.exitCode = 1; // not process.exit(): it can cut the output short in a pipe
} else {
  console.log('all passed');
}
