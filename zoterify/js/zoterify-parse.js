/* ==========================================================================
   ZOTERIFY.HTML: FINDING CITATIONS AND THE REFERENCE LIST

   Reads paragraph texts and returns the citations in them, grouped as they
   stand in the text: one group per parenthesis, per narrative citation and
   per bracket of numbers. It also finds the reference list and reads its
   entries, so a citation can be tied to the entry it points to.

   A document cites by number in one way: "[3]", "text³" or "text (3)". The
   first is read as it stands; for the others zoterify-numbers.js tells which
   numbers cite. Which way it is, parseDocument finds out by the numbered
   reference list: the way that cites the most of it.

   How a paragraph is read
   -----------------------
   The text is cut into lexemes -- words, numbers, spaces, punctuation --
   with two kinds merged into single lexemes: years ("2020", "2020a", and
   "n.d.", "u.å.", "in press" ...) and "et al." with its Swedish and German
   forms. Every lexeme keeps its offsets in the text. Four digits are no
   year when an era follows ("2000 AD") or when they are part of a file's
   name ("SDM2026.zip"); and in three places they are only doubtfully one
   (doubt): in a date ("2020-09-28"), glued to capitals ("UHSD2025", a
   model's name) and in the future. A doubtful year makes a citation only
   when the document's reference list has the work; otherwise it is put
   aside, and parseDocument says so.

   Citations are found from their years. In a parenthesis each year is an
   anchor: the name phrase just before it, read backwards, is its author list
   ("Smith", "Smith & Jones", "van der Berg", "Svensk Kärnbränslehantering
   AB", "Smith et al."), and what follows it may be a locator (", p. 12",
   ": 45–47", ", kap. 3"). A year with no names before it, straight after
   another reference ("Smith 2019, 2020"), belongs to the same authors. A
   parenthesis that begins with a year takes its author from the words in
   front of it -- "Smith (2020)", "Smith et al. (2014, 20; cf. ...)" -- and
   that author is marked to stay in the text.

   Slashes round a year ("/Smith 2002/", as SKB's older reports have them)
   and square brackets are read as a parenthesis is, when a citation is all
   there is in them. In running text without any of these a citation is
   found when it has "et al." ("as Smith et al. 2020 show"), and one of two
   names when the reference list has the work.

   Where the names begin is not always plain: "In southern Sweden, Smith and
   Jones (2020)" is by two, "Berg, Smith and Jones (2020)" by three, and
   "Ministry of the Environment (2010)" is one name. Such a reference has
   several readings (readings), and the first of them that the reference
   list has is taken; failing that, one that the rest of the text has, or the
   user's library (options.library, which a matcher of zoterify-match.js is).

   Characters that take no room, such as a soft hyphen, are left out before
   the text is read, and counted in again in every place that is given
   (withoutUnseen).

   Nothing inside a parenthesis is dropped. Words that are not part of a
   reference -- "see", "cf.", "e.g.", or a whole clause -- become the prefix
   of the reference after them or the suffix of the one before, so that a
   Zotero citation built from the group prints them too.

   The reference list begins at a heading ("References", "Referenser",
   "Litteratur" ...) followed by entries or, without one, at a long dense run
   of entries. It ends at the next heading of the same level when the
   document's outline levels are known, otherwise after its last entry. Its
   paragraphs are not searched for citations.

   SKB's reports cite in three more ways, and each is read as a reference
   of its own: by report number ("SKB TR-11-01", "SKB (R-09-20)", "SKBdoc
   1175208"); by designation, where the number after the colon tells one
   regulation or standard from another ("SSMFS 2008:37", "SOU 2010:6",
   "SS-EN 1992-1-1:2005") and is not a page; and by an abbreviated name ("Data
   report, Section 6.1") entered under "References with abbreviated names".
   An entry's own report number ("SKB, 2011. Title. SKB TR-11-01, ...") is
   kept with it, and settles which item "(SKB 2011)" means.

   The user may list abbreviated names too, each with what it refers to
   ("Data report: SKB TR-10-52"; readNameList). A listed name is a
   citation wherever it stands in running text -- "as the Data report
   shows" -- when it is in bold, as SKB writes it, or, for when the bold
   was forgotten, written exactly as listed and inside a sentence: "the
   data report" in lower case and not in bold is ordinary prose, and in
   SKB's PSAR reports the names not in bold were mostly the starts of
   titles and other works' names ("the SR-Site Geosphere process report").

   The problem, and the idea of solving it against the local Zotero
   database, come from Identifyer for Zotero by Jonas Bååth; the design, the
   code and the word lists here are this page's own.

   Runs under Node for zoterify/tests/ and in the browser as
   ZFParse. It knows nothing about Word files.
   ========================================================================== */
(function (root, factory) {
  'use strict';
  // A page that has no use for raised numbers leaves zoterify-numbers.js out (skbref.html).
  const api = factory(typeof ZFNumbers !== 'undefined' ? ZFNumbers : typeof require === 'function' ? require('./zoterify-numbers.js') : null);
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.ZFParse = api;
}(typeof self !== 'undefined' ? self : this, function (ZFNumbers) {
  'use strict';

  /* ---------------------------------------------------------------------
     Words
     --------------------------------------------------------------------- */

  // Lower-case name particles: "van der Berg", "de la Cruz", "af Klercker".
  const PARTICLES = new Set(['af', 'al', 'da', 'das', 'de', 'del', 'della', 'den', 'der', 'des', 'di', 'do', 'dos',
    'du', 'el', 'la', 'le', 'lo', 'ten', 'ter', 'van', 'von', 'vom', 'zu', 'zur']);

  // Words that begin sentences, and in capitals before a name are part of it:
  // "La Pointe", "De Geer", "Los Alamos".
  const LEADING = new Set([...PARTICLES, 'los', 'las', 'les']);

  // Lower-case words allowed inside an organisation's name, between two
  // capitalised words: "Panel on Climate Change", "Ministry of the Environment".
  const NAME_JOINERS = new Set(['of', 'for', 'on', 'the', 'in', 'at', 'för', 'av', 'i', 'vid', 'für', 'des']);

  // Words that join co-authors.
  const CONNECTORS = new Set(['and', 'och', 'og', 'und', 'et', 'y', 'ja']);

  /* Capitalised words that are no name by themselves: they begin
     sentences, name parts of documents, introduce citations or are months.
     Some are surnames all the same, "He et al. 2019", "Anderson & May
     1991": what is around them tells (nameWords). */
  const NOT_NAMES = new Set([
    // articles, pronouns, determiners
    'A', 'An', 'The', 'This', 'That', 'These', 'Those', 'It', 'Its', 'We', 'Our', 'Us', 'They', 'Their', 'He', 'She',
    'His', 'Her', 'I', 'You', 'Your', 'One', 'Some', 'Any', 'All', 'Each', 'Every', 'Both', 'Many', 'Most', 'Several',
    'Such', 'Other', 'Others', 'Another', 'No', 'None',
    'En', 'Ett', 'Den', 'Det', 'De', 'Detta', 'Denna', 'Dessa', 'Vi', 'Jag', 'Han', 'Hon', 'Hen', 'Man', 'Vår', 'Våra',
    'Deras', 'Alla', 'Varje', 'Båda', 'Många', 'Flera', 'Andra', 'Ingen',
    'Der', 'Die', 'Das', 'Ein', 'Eine', 'Wir', 'Sie', 'Es',
    'Le', 'La', 'Les', 'Un', 'Une', 'El', 'Los', 'Las',
    // words that start sentences
    'In', 'On', 'At', 'By', 'For', 'From', 'To', 'Of', 'With', 'Without', 'Within', 'Into', 'Over', 'Under', 'Above',
    'Below', 'Between', 'Among', 'Through', 'During', 'After', 'Before', 'Since', 'Until', 'Unlike', 'Like', 'As',
    'And', 'Or', 'But', 'Nor', 'Yet', 'So', 'If', 'When', 'Where', 'While', 'Whereas', 'Although', 'Though',
    'Because', 'However', 'Moreover', 'Furthermore', 'Therefore', 'Thus', 'Hence', 'Also', 'Here', 'There', 'Then',
    'Now', 'Recently', 'Previously', 'Earlier', 'Later', 'Finally', 'First', 'Second', 'Third', 'Similarly',
    'Likewise', 'Indeed', 'Notably', 'Accordingly', 'According', 'Following', 'Using', 'Based', 'Given',
    'På', 'Av', 'För', 'Från', 'Till', 'Med', 'Utan', 'Inom', 'Över', 'Mellan', 'Genom', 'Efter', 'Före', 'Innan',
    'Sedan', 'Vid', 'Hos', 'Mot', 'Om', 'Och', 'Eller', 'Men', 'Samt', 'Som', 'När', 'Där', 'Här', 'Då', 'Eftersom',
    'Medan', 'Trots', 'Även', 'Också', 'Dessutom', 'Vidare', 'Slutligen', 'Tidigare', 'Senare', 'Enligt', 'Liksom',
    'Både', 'Exempelvis', 'Alltså', 'Därför', 'Således',
    'Nach', 'Laut', 'Gemäß', 'Bei', 'Mit', 'Von', 'Für', 'Und', 'Oder', 'Aber', 'Auch',
    'Selon', 'Pour', 'Avec', 'Dans', 'Según', 'Para',
    // words that introduce a citation
    'See', 'Cf', 'Compare', 'Contra', 'Eg', 'Ie', 'Viz', 'Ibid', 'Ibidem', 'Op', 'Cit', 'Se', 'Jfr', 'Jämför',
    'Bl', 'Siehe', 'Vgl', 'Voir', 'Ver',
    // parts of documents
    'Table', 'Tables', 'Figure', 'Figures', 'Fig', 'Figs', 'Chapter', 'Chapters', 'Section', 'Sections', 'Appendix',
    'Appendices', 'Annex', 'Page', 'Pages', 'Part', 'Eq', 'Equation', 'Equations', 'Box', 'Note', 'Notes', 'Volume',
    'Tabell', 'Tabeller', 'Figur', 'Figurer', 'Kapitel', 'Avsnitt', 'Bilaga', 'Bilagor', 'Sida', 'Ekvation', 'Del',
    'Abbildung', 'Tabelle', 'Abschnitt', 'Anhang',
    // months and seasons
    'January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November',
    'December', 'Jan', 'Feb', 'Mar', 'Apr', 'Jun', 'Jul', 'Aug', 'Sep', 'Sept', 'Oct', 'Nov', 'Dec',
    'Januari', 'Februari', 'Mars', 'Maj', 'Juni', 'Juli', 'Augusti', 'Oktober', 'Spring', 'Summer', 'Autumn', 'Fall',
    'Winter', 'Våren', 'Sommaren', 'Hösten', 'Vintern',
    'JANUARY', 'FEBRUARY', 'MARCH', 'APRIL', 'MAY', 'JUNE', 'JULY', 'AUGUST', 'SEPTEMBER', 'OCTOBER', 'NOVEMBER',
    'DECEMBER', 'JANUARI', 'FEBRUARI', 'MARS', 'MAJ', 'JUNI', 'JULI', 'AUGUSTI', 'OKTOBER',
    // what is said of a version or of a page on the web
    'Version', 'Release', 'Revision', 'Revised', 'Edition', 'Draft', 'Copyright', 'Updated', 'Published', 'Accessed',
    'Retrieved', 'Utgåva', 'Utkast', 'Uppdaterad', 'Reviderad', 'Publicerad', 'Hämtad', 'Besökt',
  ]);
  // Those that hardly anything but a citation puts before a year, "(Das
  // 2015)"; Andra is also the French agency for radioactive waste.
  const NAMES_TOO = new Set(['An', 'Andra', 'Both', 'Box', 'Das', 'Given', 'Han', 'He', 'Her', 'Hon', 'Le', 'Man', 'Page', 'Sie', 'You']);
  // Of these, the ones that can stand for a person named before: "He (2019) shows".
  const PRONOUNS = new Set(['An', 'Han', 'He', 'Her', 'Hon', 'Man', 'Sie', 'You']);
  // The months, by which a number or a year is one of a date: "28 September 2020", "sept. 2020".
  const MONTHS = new Set(['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december',
    'januari', 'februari', 'mars', 'maj', 'juni', 'juli', 'augusti', 'oktober', 'januar', 'februar', 'märz', 'mai', 'dezember',
    'jan', 'feb', 'mar', 'apr', 'jun', 'jul', 'aug', 'sep', 'sept', 'oct', 'okt', 'nov', 'dec', 'dez']);
  const MONTHS_TOO = new Set(['March', 'April', 'May', 'June', 'July', 'August', 'Mars', 'Maj', 'Jan', 'Jun', 'Mar',
    'Spring', 'Summer', 'Autumn', 'Fall', 'Winter', 'MARCH', 'APRIL', 'MAY', 'JUNE', 'JULY', 'AUGUST', 'MARS', 'MAJ']);
  // Those that name a part of a document: "Table A, 2019" is its caption.
  const PARTS = new Set(['Table', 'Tables', 'Figure', 'Figures', 'Fig', 'Figs', 'Chapter', 'Chapters', 'Section', 'Sections', 'Appendix',
    'Appendices', 'Annex', 'Pages', 'Part', 'Eq', 'Equation', 'Equations', 'Note', 'Notes', 'Volume', 'Tabell', 'Tabeller', 'Figur',
    'Figurer', 'Kapitel', 'Avsnitt', 'Bilaga', 'Bilagor', 'Sida', 'Ekvation', 'Del', 'Abbildung', 'Tabelle', 'Abschnitt', 'Anhang',
    'Version', 'Release', 'Revision', 'Edition', 'Draft', 'Utgåva', 'Utkast']);
  // A program that is named by a year, with or without who makes it: "Excel
  // 2019", but not "National Audit Office 2019".
  const PROGRAM = /^(?:(?:Microsoft|MS|Autodesk) )?(?:Access|AutoCAD|Excel|Office|Outlook|PowerPoint|Project|Revit|SharePoint|SQL Server|Visio|Visual Studio|Windows(?: Server)?|Word)$/;

  // Headings a reference list goes under, in lower case without numbering
  // or a trailing colon.
  const LIST_HEADINGS = new Set([
    'references', 'reference list', 'list of references', 'bibliography', 'literature', 'literature cited',
    'cited literature', 'works cited', 'sources', 'sources cited',
    'referenser', 'referenslista', 'referensförteckning', 'litteratur', 'litteraturförteckning', 'litteraturlista',
    'källor', 'källförteckning', 'källhänvisningar', 'citerad litteratur',
    'referanser', 'litteraturliste', 'kilder', 'referencer', 'lähteet', 'kirjallisuus',
    'literatur', 'literaturverzeichnis', 'quellen', 'quellenverzeichnis',
    'bibliographie', 'références', 'referencias', 'bibliografía', 'bibliografia', 'riferimenti',
  ]);

  // Locator labels as they are abbreviated, and the CSL label each means.
  const LOCATOR_LABELS = new Map(Object.entries({
    p: 'page', pp: 'page', page: 'page', pages: 'page', s: 'page', ss: 'page', sid: 'page', sidan: 'page', sidor: 'page',
    S: 'page', Seite: 'page', ch: 'chapter', chap: 'chapter', chapter: 'chapter', kap: 'chapter', kapitel: 'chapter',
    sec: 'section', sect: 'section', section: 'section', avsnitt: 'section', avsn: 'section', '§': 'section',
    fig: 'figure', figure: 'figure', figur: 'figure', tab: 'table', table: 'table', tabell: 'table',
    app: 'appendix', appendix: 'appendix', bilaga: 'appendix', para: 'paragraph', vol: 'volume',
    eq: 'equation', eqn: 'equation', equation: 'equation', ekv: 'equation', ekvation: 'equation',
    n: 'note', note: 'note', fn: 'note', not: 'note', l: 'line', line: 'line',
  }));
  // Those of several places, "Figures 3 and 4".
  const PLURAL_LABELS = new Map(Object.entries({
    chs: 'chapter', chaps: 'chapter', chapters: 'chapter', secs: 'section', sects: 'section', sections: 'section', '§§': 'section',
    figs: 'figure', figures: 'figure', figurer: 'figure', tabs: 'table', tables: 'table', tabeller: 'table',
    apps: 'appendix', appendices: 'appendix', bilagor: 'appendix', vols: 'volume',
    eqs: 'equation', eqns: 'equation', equations: 'equation', ekvationer: 'equation',
  }));
  // What is numbered within its chapter, "Table 4-1": a hyphen there is part
  // of the number, where elsewhere it stands between two, "pp. 3-4".
  const BY_CHAPTER = new Set(['figure', 'table', 'equation', 'appendix']);

  // What alone, between two references, introduces the second one.
  const LEAD_INS = /^(?:see(?: also)?|cf\.?|compare|e\.\s?g\.,?|i\.\s?e\.,?|also|but see|contra|se(?: även| också)?|jfr\.?|jämför|t\.\s?ex\.|bl\.\s?a\.|vgl\.?|siehe|voir)[,:]?$/iu;

  // SKB's report series: "SKB TR-11-01", "SKB R-09-20", "SKB P-04-221", and
  // in older reports "SKB TR 99-01" and "SKB AR 94-12".
  const SKB_SERIES = ['TR', 'R', 'P', 'IPR', 'RD', 'SR', 'TM', 'U', 'F', 'AR', 'TD', 'PIR', 'ITD', 'TU', 'ICR', 'TS'];
  const SKB_SERIES_SET = new Set(SKB_SERIES);

  /* A designation names a publication and numbers it within a year: "SFS
     1984:3", "SSMFS 2008:21", "SOU 2010:6", "SS-EN 1936:1999", "SKI Report
     2008:12". Its first word is in capitals, or is one of these. */
  const DESIGNATION_WORDS = new Set(['Ds', 'Dir', 'Prop', 'Skr', 'Bet']);
  // Words a designation may carry or leave out: "SKI Report 2008:12" is "SKI 2008:12".
  const SERIES_WORDS = new Set(['report', 'reports', 'rapport', 'rapporter', 'no', 'nr']);

  // SKB's reference lists come in two parts: works entered under an
  // abbreviated name ("Data report, 2010."), then all others.
  const ABBREVIATED_HEADINGS = new Set(['references with abbreviated names', 'referenser med förkortade namn']);
  const OTHER_HEADINGS = new Set(['other references', 'övriga referenser']);

  // Names that end in a year: a height system, programmes.
  const NAMED_YEARS = new Set(['RH 2000', 'Horizon 2020', 'Horisont 2020', 'Agenda 2030']);
  // After a year, what makes it one of a calendar and not of a publication.
  const ERAS = new Set(['AD', 'BC', 'BCE', 'CE', 'BP']);

  // Nothing but a word joining two references: "(Smith 2020 and Jones 2019)".
  const JOINS_ONLY = /^(?:and|och|og|und|&)$/iu;
  const UPPER = /^\p{Lu}/u;
  const QUOTES_CLOSE = { '”': '“', '"': '"', '»': '«', '’': '‘' };
  const EDITOR_MARK = /^(?:eds?|red|hrsg|comp|coord)$/iu;
  const INITIALS = /^\p{Lu}(?:[-‐‑]\p{Lu})*$/u;
  // Initials after a surname, as SKB writes them when two authors share
  // one: "Vallery C (2001)", "Höglund L O", "Johannesson L-E".
  const TRAILING_INITIAL = /^\p{Lu}(?:[-‐‑]\p{Lu})?$/u;
  const DASH = /^[-‐‑‒–—−]$/u;

  /** A name for comparing: letters only, lower case, accents and ligatures
      unfolded, particles in front dropped. "Öhman" and "Ohman" agree. */
  const FOLD_MAP = { ß: 'ss', æ: 'ae', œ: 'oe', ø: 'o', ł: 'l', đ: 'd', þ: 'th', ı: 'i', ð: 'd' };
  // What takes no room in a text: soft hyphens, spaces and joiners of no width.
  const UNSEEN = /[\u00ad\u200b-\u200d\u2060\ufeff]/gu;
  /** `read`, a function of a string, remembering what short ones gave: a
      document has the same names and words again and again. */
  function remembered(read) {
    const known = new Map();
    return (s) => {
      if (typeof s !== 'string' || s.length > 60) return read(s);
      let out = known.get(s);
      if (out === undefined) {
        if (known.size >= 50000) known.clear();
        out = read(s);
        known.set(s, out);
      }
      return out;
    };
  }
  // An apostrophe, and what is typed for one: "O´Hara", "Smith`s", "D‘Angelo".
  const APOSTROPHES = /['’‘´`′ʼʻ]/gu;
  const fold = remembered((name) => {
    let s = String(name || '').replace(UNSEEN, '').replace(/^\s*['’‘]t\s+/u, '').toLowerCase().replace(/[ßæœøłđþıð]/g, (c) => FOLD_MAP[c]);
    s = s.replace(APOSTROPHES, '').normalize('NFKD').replace(/\p{M}/gu, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
    const words = s.split(' ').filter(Boolean);
    while (words.length > 1 && PARTICLES.has(words[0])) words.shift();
    return words.join(' ');
  });

  /* ---------------------------------------------------------------------
     How alike two names are
     --------------------------------------------------------------------- */

  /** Jaro–Winkler similarity, 0–1, with the usual prefix scale 0.1 over at
      most four characters. */
  function jaroWinkler(a, b) {
    if (a === b) return 1;
    const s = Array.from(a);
    const t = Array.from(b);
    if (!s.length || !t.length) return 0;
    const range = Math.max(0, Math.floor(Math.max(s.length, t.length) / 2) - 1);
    const sFlags = new Uint8Array(s.length);
    const tFlags = new Uint8Array(t.length);
    let matches = 0;
    for (let i = 0; i < s.length; i++) {
      const lo = Math.max(0, i - range);
      const hi = Math.min(t.length - 1, i + range);
      for (let j = lo; j <= hi; j++) {
        if (tFlags[j] || s[i] !== t[j]) continue;
        sFlags[i] = 1;
        tFlags[j] = 1;
        matches++;
        break;
      }
    }
    if (!matches) return 0;
    let transpositions = 0;
    let k = 0;
    for (let i = 0; i < s.length; i++) {
      if (!sFlags[i]) continue;
      while (!tFlags[k]) k++;
      if (s[i] !== t[k]) transpositions++;
      k++;
    }
    const m = matches;
    const jaro = (m / s.length + m / t.length + (m - transpositions / 2) / m) / 3;
    let prefix = 0;
    while (prefix < 4 && prefix < s.length && prefix < t.length && s[prefix] === t[prefix]) prefix++;
    return jaro + prefix * 0.1 * (1 - jaro);
  }

  /** Two names, folded: equal, one the other plus words ("Svensk
      Kärnbränslehantering AB" and "Svensk Kärnbränslehantering"), or as
      similar as Jaro–Winkler says. */
  function nameSimilarity(a, b) {
    if (!a || !b) return 0;
    if (a === b) return 1;
    if (b.startsWith(`${a} `) || a.startsWith(`${b} `)) return 0.97;
    return jaroWinkler(a, b);
  }

  /** The parts of a name such as "OECD/NEA", folded; null for one without a slash. */
  const partsOf = (name) => (/[^\s/]\/[^\s/]/u.test(name) ? name.split('/').map(fold).filter(Boolean) : null);

  /** Whether two names are the same, written in any of their forms. */
  const sameName = (a, b) => forms(a).some((x) => forms(b).includes(x));

  /** Two names as they are written: how alike, 0–1. "OECD/NEA" is not OECD,
      though it begins with it, nor is NEA: one of its parts is at the most
      PART_OF alike. */
  const PART_OF = 0.84;
  function alike(a, b) {
    if (sameName(a, b)) return 1;
    const most = Math.max(...forms(a).flatMap((x) => forms(b).map((y) => nameSimilarity(x, y))));
    return !partsOf(a) === !partsOf(b) ? most : Math.min(most, PART_OF);
  }

  /* ---------------------------------------------------------------------
     Lexemes
     --------------------------------------------------------------------- */

  const RAW_RE = /([\p{L}\p{M}]+(?:['’‘´`′\-‐‑][\p{L}\p{M}]+)*)|(\d+)|(\s+)|([\s\S])/gu;
  // "n.d.-a", "in press-a": the letter is none of the word before it.
  const LETTERED = /^(d|nd|å|press|prep|tryck|tryckning|Druck|forthcoming|unpublished)([-‐‑])([a-h])$/u;

  function rawTokens(text) {
    const out = [];
    const accents = /[‘´`′]/u.test(text); // for an apostrophe, in a word or straight after one
    for (const m of text.matchAll(RAW_RE)) {
      const type = m[1] ? 'w' : m[2] ? 'n' : m[3] ? 's' : 'p';
      const lettered = type === 'w' && LETTERED.exec(m[0]);
      const said = accents && (type === 'w' || (type === 'p' && out.length && out[out.length - 1].type === 'w')) ? m[0].replace(/[‘´`′]/gu, '’') : m[0];
      let a = m.index;
      for (const [s, kind] of lettered ? [[lettered[1], 'w'], [lettered[2], 'p'], [lettered[3], 'w']] : [[said, type]]) {
        out.push({ type: kind, s, a, b: a + s.length });
        a += s.length;
      }
    }
    return out;
  }

  // Sequences of raw tokens: 's' a space, '.' a full stop, '?' optional.
  const ET_AL = [
    ['et', '.?', 's', 'al', '.?'], ['et', '.', 'al', '.?'], ['m', '.?', 's?', 'fl', '.?'], ['mfl', '.?'],
    ['u', '.', 's?', 'a', '.'], ['and', 's', 'others'], ['med', 's', 'flera'],
    ...['co-workers', 'coworkers', 'colleagues', 'collaborators', 'associates'].map((w) => ['and', 's', w]),
    ...['medarbetare', 'kollegor'].map((w) => ['och', 's', w]),
  ];
  const YEAR_WORDS = [
    [['n', '.?', 's?', 'd', '.?'], 'nd'], [['nd', '.'], 'nd'], [['u', '.?', 's?', 'å', '.?'], 'nd'],
    [['o', '.', 's?', 'J', '.'], 'nd'], [['in', 's', 'press'], 'inpress'], [['forthcoming'], 'inpress'],
    [['in', 's', 'prep', '.?'], 'inpress'], [['i', 's', 'tryck'], 'inpress'], [['under', 's', 'tryckning'], 'inpress'],
    [['im', 's', 'Druck'], 'inpress'], [['unpublished'], 'unpublished'], [['opubl', '.?'], 'unpublished'],
  ];

  /** A word as the patterns have it: in small letters, with one kind of hyphen, without "’s". */
  const plainWord = (s) => s.toLowerCase().replace(/['’]s$/u, '').replace(/[‐‑]/gu, '-');

  // The patterns by the word that each begins with.
  const PHRASES = new Map();
  for (const [type, pat, key] of [...ET_AL.map((pat) => ['etal', pat, '']), ...YEAR_WORDS.map(([pat, key]) => ['year', pat, key])]) {
    const first = pat[0].toLowerCase();
    PHRASES.set(first, [...(PHRASES.get(first) || []), { type, pat, key }]);
  }

  /** The index after a pattern of raw tokens starting at i, or -1. */
  function matchSeq(tokens, i, pattern) {
    let k = i;
    for (const part of pattern) {
      const optional = part.length > 1 && part.endsWith('?');
      const want = optional ? part.slice(0, -1) : part;
      const t = tokens[k];
      let ok = false;
      if (t) {
        if (want === 's') ok = t.type === 's' && t.s.length <= 2;
        else if (want === '.') ok = t.type === 'p' && t.s === '.';
        else ok = t.type === 'w' && plainWord(t.s) === want.toLowerCase();
      }
      if (ok) k++;
      else if (!optional) return -1;
    }
    return k;
  }

  /** The letter after the words for a year at raw token k, "n.d.-a", "n.d.a"
      or "n.d. a", as { letter, k } with the index after it, or null. */
  function letterAfter(t, k) {
    const at = t[k] && ((t[k].type === 'p' && DASH.test(t[k].s)) || t[k].s === ' ') ? k + 1 : k;
    const [lx, next] = [t[at], t[at + 1]];
    if (!lx || lx.type !== 'w' || !/^[a-h]$/u.test(lx.s) || (next && (next.type === 'w' || next.type === 'n'))) return null;
    return at > k && t[k].type === 's' && next && !',;)]'.includes(next.s) ? null : { letter: lx.s, k: at + 1 };
  }

  /** The letters after the year at raw token i: "2020a", "2020B" and "2020
      a", and "2020a–c", as { letter, upTo, k } with the index after them. */
  function yearLetters(t, i) {
    const nxt = t[i + 1];
    const ends = (k) => !t[k] || t[k].type === 's' || (t[k].type === 'p' && !DASH.test(t[k].s) && t[k].s !== '_');
    if (nxt && nxt.type === 'w') {
      const range = /^([a-h])[-‐‑]([a-h])$/u.exec(nxt.s);
      if (range && range[2] > range[1] && ends(i + 2)) return { letter: range[1], upTo: range[2], k: i + 2 };
      const [dash, to] = [t[i + 2], t[i + 3]];
      if (/^[a-h]$/u.test(nxt.s) && dash && dash.type === 'p' && DASH.test(dash.s) && to && /^[a-h]$/u.test(to.s) && to.s > nxt.s && ends(i + 4)) return { letter: nxt.s, upTo: to.s, k: i + 4 };
      if (/^\p{Ll}$/u.test(nxt.s) || (/^[A-H]$/u.test(nxt.s) && ends(i + 2))) return { letter: nxt.s.toLowerCase(), upTo: '', k: i + 2 };
    }
    const [lx, after] = [t[i + 2], t[i + 3]];
    return nxt && nxt.s === ' ' && lx && /^[a-h]$/u.test(lx.s) && (!after || ',;)]'.includes(after.s)) ? { letter: lx.s, upTo: '', k: i + 3 } : null;
  }

  function isYearNumber(s) {
    if (s.length !== 4) return false;
    const y = Number(s);
    return y >= 1600 && y <= 2099;
  }

  /** The year of a report numbered with two digits: 11 is 2011, 94 is 1994. */
  function reportYear(yy) {
    const n = Number(yy);
    return String(n <= (new Date().getFullYear() % 100) + 1 ? 2000 + n : 1900 + n);
  }

  /** A report number starting at raw token i -- "TR-11-01", "TR 99-01",
      "SKBdoc 1175208" -- as one lexeme, with the index after it. */
  function reportAt(t, i) {
    const w = t[i];
    const lexeme = (end, key, year) => ({
      k: end, lx: { type: 'report', s: t.slice(i, end).map((x) => x.s).join(''), a: w.a, b: t[end - 1].b, key, year },
    });
    if (w.s === 'SKBdoc') {
      const n = t[i + 2];
      if (isSpace(t[i + 1]) && t[i + 1].s.length <= 2 && n && n.type === 'n' && /^\d{5,8}$/.test(n.s)) return lexeme(i + 3, `SKBdoc ${n.s}`, '');
      return null;
    }
    if (!SKB_SERIES_SET.has(w.s)) return null;
    let k = i + 1;
    if (t[k] && ((t[k].type === 'p' && DASH.test(t[k].s)) || t[k].s === ' ')) k++;
    const yy = t[k];
    const dash = t[k + 1];
    const nn = t[k + 2];
    if (!(yy && yy.type === 'n' && yy.s.length === 2 && dash && dash.type === 'p' && DASH.test(dash.s) && nn && nn.type === 'n' && nn.s.length <= 4)) return null;
    let end = k + 3;
    let letter = '';
    if (t[end] && t[end].type === 'w' && /^\p{Ll}$/u.test(t[end].s)) { letter = t[end].s; end++; }
    if (t[end] && (t[end].type === 'w' || t[end].type === 'n')) return null;
    return lexeme(end, `${w.s}-${yy.s}-${nn.s}${letter}`, reportYear(yy.s));
  }

  const REPORT_RE = new RegExp(`(?<![\\p{L}\\p{N}])(${SKB_SERIES.join('|')})[-‐‑‒–— ]?(\\d{2})[-‐‑‒–—](\\d{1,4})([a-z]?)(?![\\p{L}\\p{N}])`, 'gu');
  const SKBDOC_RE = /(?<![\p{L}\p{N}])SKBdoc\s*(?:id\s*)?(\d{5,8})(?!\d)/giu;

  /**
   * The SKB report numbers in a text, in order, as keys: "TR-11-01",
   * "SKBdoc 1175208". With `skbOnly` a number counts only after "SKB" or
   * "KBS" ("SKB R-09-20", "SKBF/KBS TR 83-01"), since other organisations
   * number their reports alike.
   */
  function reportsIn(text, skbOnly) {
    const s = String(text || '');
    const found = [];
    for (const m of s.matchAll(REPORT_RE)) {
      if (skbOnly && !/(?:SKB|KBS)[\s-]*$/u.test(s.slice(Math.max(0, m.index - 6), m.index))) continue;
      found.push([m.index, `${m[1]}-${m[2]}-${m[3]}${m[4]}`]);
    }
    for (const m of s.matchAll(SKBDOC_RE)) found.push([m.index, `SKBdoc ${m[1]}`]);
    return found.sort((a, b) => a[0] - b[0]).map(([, key]) => key);
  }

  /** A designation's name part as compared: series words dropped, capitals,
      no spaces or hyphens. "SKI Report" is "SKI", "SS-EN" is "SSEN". */
  function designationWords(prefix) {
    return String(prefix).split(/[\s\-‐‑]+/u).filter((w) => w && !SERIES_WORDS.has(w.toLowerCase()));
  }
  const squeeze = (words) => words.join('').toUpperCase();

  // A designation's number: a year and a number in it ("2008:37"), or a
  // standard's number, with its parts, and its year ("1992-1-1:2005").
  const DESIGNATION_NUMBER = '(?:1[6-9]|20)\\d{2}:\\d{1,4}|\\d{3,5}(?:-\\d{1,2}){0,3}:(?:19|20)\\d{2}';
  // A whole designation: its name and its number.
  const DESIGNATION_RE = new RegExp(`^(.*\\S)\\s+((?:${DESIGNATION_NUMBER})[a-z]?)$`, 'u');
  const DESIGNATION_NUMBERS_RE = new RegExp(`(?<![\\d:])(${DESIGNATION_NUMBER})(?!\\d)`, 'gu');

  /** "SSMFS 2008:37" -> "SSMFS 2008:37", "SKI Report 2008:12" -> "SKI 2008:12", as compared. */
  function designationKey(designation) {
    const m = DESIGNATION_RE.exec(String(designation).trim());
    return m ? `${squeeze(designationWords(m[1]))} ${m[2]}` : String(designation).toUpperCase();
  }

  /**
   * The designations in a text, each as its keys: with the last one, two
   * and three words before the number, so "Svensk författningssamling SFS
   * 2003:778" gives "SFS 2003:778" among others.
   */
  function designationsIn(text) {
    const s = String(text || '');
    const out = [];
    for (const m of s.matchAll(DESIGNATION_NUMBERS_RE)) {
      const head = s.slice(Math.max(0, m.index - 48), m.index).split(/[,;.()[\]]/u).pop();
      const words = designationWords(head).slice(-3);
      const keys = [];
      for (let n = 1; n <= words.length; n++) keys.push(`${squeeze(words.slice(-n))} ${m[1]}`);
      if (keys.length) out.push(keys);
    }
    return out;
  }

  /** A standard's number starting at raw token i, "1992-1-1:2005" or
      "9001:2015", as one lexeme with the year of its edition, and the index
      after it; null for "1936:1999", which is read as a year and a number. */
  function standardAt(t, i) {
    if (t[i].s.length < 3 || t[i].s.length > 5 || (t[i - 1] && t[i - 1].type !== 's')) return null;
    let k = i + 1;
    while (k < i + 7 && t[k] && t[k].type === 'p' && DASH.test(t[k].s) && t[k + 1] && t[k + 1].type === 'n' && t[k + 1].s.length <= 2) k += 2;
    const year = t[k + 1];
    if ((k === i + 1 && isYearNumber(t[i].s)) || !isPunct(t[k], ':') || !year || year.type !== 'n' || !isYearNumber(year.s)) return null;
    const s = t.slice(i, k + 2).map((x) => (x.type === 'p' && DASH.test(x.s) ? '-' : x.s)).join('');
    return { k: k + 2, lx: { type: 'year', s, a: t[i].a, b: year.b, year: year.s, letter: '', key: year.s, standard: s } };
  }

  /** The index after a date written from its year, at raw token i --
      "2020-09-28", "2020/9/28" -- or -1. */
  function dateEnd(t, i) {
    const [sep, month, again, day] = t.slice(i + 1, i + 5);
    const upTo = (x, max) => !!x && x.type === 'n' && x.s.length <= 2 && Number(x.s) >= 1 && Number(x.s) <= max;
    return sep && sep.type === 'p' && (DASH.test(sep.s) || sep.s === '/' || sep.s === '.') && upTo(month, 12)
      && again && again.s === sep.s && upTo(day, 31) ? i + 5 : -1;
  }

  /** Whether the four digits at raw token i are no year of publication:
      the end of a date ("28/9/2020"), a year of a calendar ("2000 AD"), part
      of a file's name or path ("SDM2026.zip", "PSAR_2020"), or a name that
      ends in a year ("RH 2000"). */
  function isNoYear(t, i) {
    const [prev, nxt] = [t[i - 1], t[i + 1]];
    const near = (lx) => (isSpace(lx) && lx.s.length <= 2);
    const wordBefore = near(prev) && t[i - 2] && t[i - 2].type === 'w' ? t[i - 2].s : '';
    const after = near(nxt) ? i + 2 : i + 1;
    const wordAfter = t[after] && t[after].type === 'w' ? t[after].s : '';
    if (prev && prev.type === 'p' && '-/'.includes(prev.s) && t[i - 2] && t[i - 2].type === 'n' && t[i - 3] && t[i - 3].s === prev.s && t[i - 4] && t[i - 4].type === 'n') return true;
    if (ERAS.has(wordAfter) || wordBefore === 'AD' || NAMED_YEARS.has(`${wordBefore} ${t[i].s}`)) return true;
    if ((wordAfter === 'e' || wordAfter === 'f') && matchSeq(t, after + 1, ['.?', 's?', 'kr']) > 0) return true;
    if ((prev && '_\\'.includes(prev.s)) || (nxt && '_\\'.includes(nxt.s))) return true;
    if (prev && prev.type === 'w' && /^\p{Lu}$/u.test(prev.s)) return true;
    return !!nxt && nxt.s === '.' && !!t[i + 2] && t[i + 2].type === 'w' && /^\p{Ll}/u.test(t[i + 2].s);
  }

  /** Why the four digits at raw token i, if a year at all, are doubtfully
      one: 'name' in capitals just before it ("UHSD2025") or of a program
      ("Excel 2019"), or 'future'. */
  function doubtOf(t, i) {
    const prev = t[i - 1];
    if (prev && prev.type === 'w' && !/\p{Ll}/u.test(prev.s)) return 'name';
    const words = [];
    for (let k = i - 1; isSpace(t[k]) && t[k - 1] && t[k - 1].type === 'w' && UPPER.test(t[k - 1].s); k -= 2) words.unshift(t[k - 1].s);
    if (PROGRAM.test(words.join(' '))) return 'name';
    return Number(t[i].s) > new Date().getFullYear() + 1 ? 'future' : '';
  }

  /** Lexemes: raw tokens with years, report numbers and "et al." merged. */
  function lexemes(text) {
    const t = rawTokens(text);
    const out = [];
    for (let i = 0; i < t.length;) {
      const tok = t[i];
      const report = tok.type === 'w' ? reportAt(t, i) : null;
      if (report) {
        out.push(report.lx);
        i = report.k;
        continue;
      }
      const standard = tok.type === 'n' ? standardAt(t, i) : null;
      if (standard) {
        out.push(standard.lx);
        i = standard.k;
        continue;
      }
      if (tok.type === 'n' && isYearNumber(tok.s) && !isNoYear(t, i)) {
        const prev = t[i - 1];
        const glued = prev && (prev.type === 'n' || (prev.s === '.' && t[i - 2] && t[i - 2].type === 'n'));
        const nxt = t[i + 1];
        const date = glued ? -1 : dateEnd(t, i);
        if (date > 0) {
          out.push({ type: 'year', s: t.slice(i, date).map((x) => x.s).join(''), a: tok.a, b: t[date - 1].b, year: tok.s, letter: '', key: tok.s, doubt: 'date' });
          i = date;
          continue;
        }
        const letters = glued ? null : yearLetters(t, i);
        if (letters) {
          const end = t[letters.k - 1].b;
          out.push({ type: 'year', s: text.slice(tok.a, end), a: tok.a, b: end, year: tok.s, letter: letters.letter, upTo: letters.upTo, key: tok.s, doubt: doubtOf(t, i) });
          i = letters.k;
          continue;
        }
        if (!glued && !(nxt && nxt.type === 'w')) {
          out.push({ type: 'year', s: tok.s, a: tok.a, b: tok.b, year: tok.s, letter: '', key: tok.s, doubt: doubtOf(t, i) });
          i++;
          continue;
        }
      }
      if (tok.type === 'w') {
        let hit = null;
        for (const { type, pat, key } of PHRASES.get(plainWord(tok.s)) || []) {
          const k = matchSeq(t, i, pat);
          if (k > 0) { hit = { type, k, key }; break; }
        }
        if (hit) {
          const said = text.slice(tok.a, t[hit.k - 1].b);
          const lettered = hit.type === 'year' ? letterAfter(t, hit.k) : null;
          if (lettered) hit.k = lettered.k;
          // "Smith et al.’s (2020)"
          if (hit.type === 'etal' && t[hit.k] && /^['’]$/u.test(t[hit.k].s) && t[hit.k + 1] && t[hit.k + 1].s === 's') hit.k += 2;
          const last = t[hit.k - 1];
          const lx = { type: hit.type, s: text.slice(tok.a, last.b), a: tok.a, b: last.b };
          if (hit.type === 'year') Object.assign(lx, { year: '', said, letter: lettered ? lettered.letter : '', key: hit.key });
          out.push(lx);
          i = hit.k;
          continue;
        }
      }
      out.push(tok);
      i++;
    }
    return out;
  }

  /* ---------------------------------------------------------------------
     Reading names backwards
     --------------------------------------------------------------------- */

  const isSpace = (lx) => !!lx && lx.type === 's';
  const isPunct = (lx, ch) => !!lx && lx.type === 'p' && lx.s === ch;
  const back = (L, j) => { while (j >= 0 && isSpace(L[j])) j--; return j; };
  const ahead = (L, k, hi = L.length) => { while (k < hi && isSpace(L[k])) k++; return k; };
  const stripPossessive = (s) => s.replace(/['’]s$/u, '');
  const isInitial = (lx) => !!lx && lx.type === 'w' && INITIALS.test(lx.s) && !NOT_NAMES.has(lx.s);

  // Names with a particle in lower case in one word with them, "al-Harbi",
  // "d’Angelo", and by a slip "vanEijk", which is "van Eijk".
  const GLUED = /^(?:(?:al|el|ad|ar|as|ash|at|az|an|ul|bin|ibn)[-‐‑]|(?:d|l|t|all|dell)['’])\p{Lu}\p{L}/u;
  const RUN_ON = /^([Vv]an|[Vv]on|[Dd]e|[Dd]er|[Dd]en|[Ll]a|[Ll]e|[Dd]i|[Dd]u|[Dd]a|[Tt]er|[Tt]en)(?=\p{Lu}\p{Ll})/u;
  const apart = (s) => (UPPER.test(s) ? s : s.replace(RUN_ON, '$1 '));
  const isCapital = (s) => UPPER.test(s) || GLUED.test(s) || RUN_ON.test(s);

  /** The forms a name is compared in, folded: as it is; with a particle that
      it has in one word set apart, "LaPointe" being "pointe" as "La Pointe"
      is; and, of a state's office, "us geological survey" for "U.S. ...",
      "US ...", "United States ..." and "... (U.S.)". */
  const STATE = /^(?:u ?s|united states(?: of america)?) (?=\S)|^u ?k (?=\S)|^united kingdom (?=\S)/u;
  const forms = remembered((name) => {
    const raw = String(name || '');
    const out = [fold(raw)];
    const add = (s) => { if (s && !out.includes(s)) out.push(s); };
    if (RUN_ON.test(raw)) add(fold(raw.replace(RUN_ON, '$1 ')));
    const before = STATE.exec(out[0]);
    if (before) add(`${/k/u.test(before[0]) ? 'uk' : 'us'} ${out[0].slice(before[0].length)}`);
    const after = /^(.+\S)\s*\((U\.?\s?[SK])\.?\)\s*$/u.exec(raw); // as libraries enter it
    if (after) add(`${fold(after[2]).replace(' ', '')} ${fold(after[1])}`);
    return Object.freeze(out); // (it is remembered)
  });

  function isNameWord(lx) {
    if (!lx || lx.type !== 'w') return false;
    const s = stripPossessive(lx.s);
    return s.length > 1 && isCapital(s) && (!!lx.isName || !NOT_NAMES.has(s));
  }

  /** From the word at lexeme i to the year it would be cited with, with
      nothing but names and what joins them between: { y, names, etAl }, the
      year's index and what there is besides the word; or null. */
  function yearAfter(L, i) {
    const out = { y: -1, names: 0, etAl: false };
    for (let k = i + 1; k < L.length && k < i + 60; k++) {
      const { type, s } = L[k];
      if (type === 'year') return Object.assign(out, { y: k });
      if (type === 's' || (type === 'p' && ',&.('.includes(s))) continue;
      if (type === 'etal') { out.etAl = true; continue; }
      if (type !== 'w') return null;
      if (CONNECTORS.has(s) || PARTICLES.has(s) || INITIALS.test(s)) continue;
      if (!UPPER.test(s) || (NOT_NAMES.has(s) && !NAMES_TOO.has(s))) return null;
      out.names++;
    }
    return null;
  }

  /**
   * Marks, in the lexemes of a paragraph, the words of NOT_NAMES that are
   * names where they stand (isName):
   *   - before "et al.": "He et al. (2019)", "(May et al. 1973)";
   *   - where a reference list has an author of that name with that year,
   *     the first one where no other is cited (`context.isAuthor`): "(March
   *     1991)";
   *   - beside a co-author: "Anderson & May (1991)", "(He and Zhang 2019)",
   *     and any of them as the second of two, "(Thomas and Till 1984)";
   *   - before its year, or initials and its year, for those of NAMES_TOO:
   *     "(Das 2015)", "(He Y 2019)". In "He (2019) shows", which may be
   *     somebody named before, and in "(Page 2005)" the year is in doubt,
   *     'word'; "(Box A 2019)" is a part of a text.
   * "12 March 2020" stays a date whoever is in the list.
   */
  function nameWords(L, context) {
    for (let i = 0; i < L.length; i++) {
      const lx = L[i];
      if (lx.type !== 'w') continue;
      const s = stripPossessive(lx.s);
      if (s.length < 2 || !NOT_NAMES.has(s)) continue;
      const joined = (k) => !!L[k] && (isPunct(L[k], '&') || (L[k].type === 'w' && CONNECTORS.has(L[k].s)));
      const plain = (k) => !!L[k] && L[k].type === 'w' && L[k].s.length > 1 && UPPER.test(L[k].s) && !NOT_NAMES.has(L[k].s);
      let next = ahead(L, i + 1);
      const comma = isPunct(L[next], ',');
      if (comma) next = ahead(L, next + 1);
      if (L[next] && L[next].type === 'etal') { lx.isName = true; continue; }
      const prev = back(L, i - 1);
      const [month, too] = [MONTHS_TOO.has(s), NAMES_TOO.has(s)];
      if (month && L[prev] && L[prev].type === 'n') continue;
      const alone = !!L[next] && (L[next].type === 'year' || (isPunct(L[next], '(') && !!L[next + 1] && L[next + 1].type === 'year'));
      if (!alone && !comma && !joined(next) && !(L[next] && L[next].type === 'w' && INITIALS.test(L[next].s))) continue;
      const to = yearAfter(L, i);
      if (!to) continue;
      const second = joined(prev) && (plain(back(L, prev - 1)) || isPunct(L[back(L, prev - 1)], ','));
      if (alone && second && !PARTS.has(s) && plain(back(L, prev - 1))) { lx.isName = true; continue; }
      if (context && context.isAuthor && context.isAuthor(s, L[to.y].year || L[to.y].key, alone && !second)) { lx.isName = true; continue; }
      if ((month || too) && ((joined(next) && plain(ahead(L, next + 1))) || (alone && second))) { lx.isName = true; continue; }
      if (!too) continue;
      const part = s === 'Page' || s === 'Box';
      if (!alone) {
        const initialed = !part && L.slice(i + 1, to.y).every((x) => x.type === 's' || x.type === 'p' || INITIALS.test(x.s));
        lx.isName = to.names > 0 || to.etAl || initialed;
        continue;
      }
      const after = L[ahead(L, to.y + 1)];
      if (after && !(after.type === 'p' && '),;:&'.includes(after.s)) && !joined(ahead(L, to.y + 1))) continue; // "Given 2019 prices"
      lx.isName = true;
      if (part || (isPunct(L[next], '(') && PRONOUNS.has(s))) L[to.y].doubt = L[to.y].doubt || 'word';
    }
    return L;
  }

  /* ---- Organisations, whose names may have words in lower case or an "and" in them ---- */

  // What the names of Swedish authorities end in; all but their first word are in lower case.
  const AUTHORITY = '(?:myndighet(?:en)?|byrån?|verk(?:et)?|institut(?:et)?|inspektion(?:en)?|undersökning(?:en)?|styrelsen?|nämnd(?:en)?|råd(?:et)?'
    + '|universitet(?:et)?|högskolan?|akademien?|departement(?:et)?|kommission(?:en)?|kommittén?|förbund(?:et)?|förening(?:en)?|sällskap(?:et)?|kraftnät|vern|undersøkelse)';
  const LOWER = '\\p{Ll}[\\p{Ll}-]*';
  const AUTHORITIES = [
    `(?:Statens|Sveriges|Statistiska|Svenska|Svenskt|Kungliga|Kungl\\.?|Nationella|Nationellt|Europeiska|Nordiska|Norges) (?:${LOWER} ){0,4}\\p{Ll}*${AUTHORITY}(?: för(?: ${LOWER}){1,4})?`,
    `\\p{Lu}\\p{Ll}+- (?:och|&) \\p{Ll}*${AUTHORITY}`, // "Havs- och vattenmyndigheten"
    `(?:Myndigheten|Institutet|Rådet|Centrum|Stiftelsen|Nämnden|Delegationen|Institutionen) för(?: ${LOWER}){1,5}`,
  ];
  // Those of a place are so common in running text that only a parenthesis or a list tells that they are authors.
  const OF_A_PLACE = ['Länsstyrelsen i \\p{Lu}\\p{L}+(?: \\p{Lu}\\p{L}+| och \\p{Lu}\\p{L}+)? län',
    '\\p{Lu}[\\p{L}-]+ (?:universitet|tekniska högskola|högskola|kommun|stad|landsting)'];
  const [AUTHORITY_END, AUTHORITY_OR_PLACE_END] = [AUTHORITIES, [...AUTHORITIES, ...OF_A_PLACE]]
    .map((some) => new RegExp(`(?<![\\p{L}\\p{N}-])(?:${some.join('|')})$`, 'u'));
  // The words that such a name begins with, and those that one of a place ends in.
  const BEGINS_AUTHORITY = new Set(['Statens', 'Sveriges', 'Statistiska', 'Svenska', 'Svenskt', 'Kungliga', 'Kungl', 'Nationella', 'Nationellt', 'Europeiska',
    'Nordiska', 'Norges', 'Myndigheten', 'Institutet', 'Rådet', 'Centrum', 'Stiftelsen', 'Nämnden', 'Delegationen', 'Institutionen']);
  const ENDS_PLACE = new Set(['län', 'universitet', 'högskola', 'kommun', 'stad', 'landsting']);
  /** Whether the name of an authority may end at lexeme j, in lower case: by the nearest capital before it. */
  function mayBeAuthority(L, j, lo) {
    for (let k = j - 1; k > lo && k > j - 24; k--) {
      const { type, s } = L[k];
      if (type === 'w' && UPPER.test(s)) return BEGINS_AUTHORITY.has(s) || ENDS_PLACE.has(L[j].s) || isPunct(L[k + 1], '-');
      if (type !== 'w' && type !== 's' && !(type === 'p' && '-&.'.includes(s))) return false;
    }
    return false;
  }

  // What an organisation is, in the names that English and German write with an "and": "Department of Energy and Climate Change".
  const KINDS = '(?:Bundes(?:amt|anstalt|ministerium)|Gesellschaft|Ministerium|Academy|Administration|Agency|Association|Authority|Board|Bureau|Cent(?:er|re)s?|Commission|Committee|Council|Department|Directorate|Division|Executive'
    + '|Faculty|Federation|Foundation|Inspectorate|Institut(?:e|es|ion)|Laborator(?:y|ies)|Ministry|Office|Organi[sz]ation|Panel|Programme|Service|School|Society|Survey|Union|University)';
  const [KIND, KIND_OF, KIND_LAST] = [`(?:^|\\s)${KINDS}(?:\\s|$)`, `(?:^|\\s)${KINDS}\\s(?:of|for|on|für)\\s`, `\\s${KINDS}$`].map((s) => new RegExp(s, 'u'));
  // Before "and", what an organisation is for and nobody is called: "Food and Agriculture Organization".
  const FIELDS = /^(?:Agriculture|Air|Climate|Earth|Economic|Education|Energy|Environment(?:al)?|Fisheries|Food|Forestry|Health|Housing|Industry|Land|Marine|Mines|Nuclear|Oceanic|Radiation|Research|Safety|Science|Social|Soil|Space|Trade|Transport|Waste|Water)$/u;
  const isAcronym = (s) => /\p{Lu}{2}/u.test(s) && !/\p{Ll}/u.test(s);

  /** Names with an "and" between the last two that are one organisation's,
      as its name, or '' for several authors. `joints`: what stands between
      each two of them, as written. */
  function oneOrganisation(names, joints) {
    const n = names.length;
    if (n < 2 || joints[n - 2] === ',' || joints.slice(0, -1).some((s) => s !== ',') || !UPPER.test(names[0])) return '';
    const whole = names[0] + joints.map((s, k) => `${s === ',' ? ',' : ` ${s}`} ${names[k + 1]}`).join('');
    if (KIND_OF.test(names[0])) return names.slice(1).some((s) => KIND.test(s) || isAcronym(s)) ? '' : whole;
    return n === 2 && KIND_LAST.test(names[1]) && !KIND.test(names[0]) && !isAcronym(names[0]) && (names[0].includes(' ') || FIELDS.test(names[0])) ? whole : '';
  }

  /** The names in `names` that are of two words or more, for organisationAt:
      a Map from the last word of each to the words of those that end in it. */
  function organisationIndex(names) {
    const out = new Map();
    const seen = new Set();
    for (const name of names) {
      const words = wordsOf(name);
      const key = words.join(' ');
      // "Smith and Jones", two authors put in the field of one organisation, is none.
      const people = /[,&]|\s(?:and|och|und)\s/u.test(name) && name.split(/\s*(?:,|&|\s(?:and|och|und)\s)\s*/u).every((s) => !/\s/u.test(s.trim()));
      if (words.length < 2 || seen.has(key) || people) continue;
      seen.add(key);
      const last = words[words.length - 1];
      if (!out.has(last)) out.set(last, []);
      out.get(last).push(words);
    }
    for (const some of out.values()) some.sort((a, b) => b.length - a.length);
    return out;
  }
  const wordsOf = (name) => fold(name).split(' ').filter((w) => w && !CONNECTORS.has(w));

  /** The organisation whose name ends at lexeme j, not reaching lo, as
      { name, start }, or null: one that `known` (organisationIndex) has, or
      one named as Swedish authorities are. */
  function organisationAt(L, j, lo, known, narrative) {
    if (!(j > lo) || L[j].type !== 'w') return null;
    const some = known && known.get(wordsOf(L[j].s).pop());
    const text = (from) => L.slice(from, j + 1).map((lx) => (lx.type === 's' ? ' ' : lx.s)).join('');
    if (some) {
      const words = [];
      const from = []; // the lexeme each word is of
      for (let k = j; k > lo && k > j - 40; k--) {
        const { type, s } = L[k];
        if (type === 'w') for (const w of wordsOf(s).reverse()) { words.unshift(w); from.unshift(k); }
        else if (type !== 's' && !(type === 'p' && (',&.\'’'.includes(s) || DASH.test(s)))) break;
      }
      for (const name of some) {
        const at = words.length - name.length;
        if (at < 0 || name.some((w, k) => w !== words[at + k]) || (at > 0 && from[at - 1] === from[at])) continue;
        const start = from[at];
        // (not the end of a longer name, "Nuclear Energy Agency")
        if (UPPER.test(L[start].s) && !(isSpace(L[start - 1]) && start - 2 > lo && isNameWord(L[start - 2]))) return { name: text(start), start };
      }
    }
    if (UPPER.test(L[j].s) || !mayBeAuthority(L, j, lo)) return null;
    const first = Math.max(lo + 1, j - 24);
    const m = (narrative ? AUTHORITY_END : AUTHORITY_OR_PLACE_END).exec(text(first));
    if (!m) return null;
    let [start, at] = [first, 0];
    while (at < m.index) at += L[start].type === 's' ? 1 : L[start].s.length, start++;
    return { name: m[0], start };
  }

  /* ---- One name ---- */

  // "U.S. Congress": not a person with those initials, as one word in lower case else would be.
  const OF_A_STATE = new Set(['Congress', 'Government', 'Senate', 'House', 'Navy', 'Army', 'Treasury', 'Nirex', 'Parliament']);

  /** The initials after a surname that have stops, or a comma before them --
      "Smith, J. A.", "Smith J.A.", "Tang, D. H" -- ending at lexeme j, as
      { initials, j }, the surname's last word, or null. */
  function initialsAfter(L, j, lo) {
    const initials = [];
    let k = j;
    let stops = false;
    while (k > lo && initials.length < 4) {
      const i = isPunct(L[k], '.') ? k - 1 : k;
      if (!(i > lo && L[i].type === 'w' && TRAILING_INITIAL.test(L[i].s))) break;
      if (i < k) stops = true;
      initials.unshift(L[i].s);
      k = i - 1;
      if (isSpace(L[k]) && L[k].s.length <= 2) k--;
      else if (L[k] && L[k].type === 'p' && DASH.test(L[k].s) && isPunct(L[k - 1], '.')) k--; // "J.-E."
      else if (!isPunct(L[k], '.')) break; // "J.E."
    }
    const comma = isPunct(L[k], ',');
    if (comma) k = back(L, k - 1);
    return initials.length && (stops || comma) && k > lo && isNameWord(L[k]) && /\p{Ll}/u.test(L[k].s) ? { initials, j: k } : null;
  }

  /**
   * One name ending at lexeme j, not reaching lo: its words, where it
   * starts, an acronym given after it ("... Climate Change (IPCC)"), the
   * initials after it ("Vallery C", "Smith, J. A.") and those in front of it
   * ("J. Smith"), which tell namesakes apart. In a parenthesis a word in
   * front of the initials is a given name, "Ray D. Lloyd"; in running text
   * it may be any word that begins a sentence. `known` are organisations
   * (organisationIndex).
   */
  function atomBackward(L, j, lo, narrative, known) {
    let alias = '';
    if (isPunct(L[j], ')')) {
      const inner = back(L, j - 1);
      const open = back(L, inner - 1);
      if (!(inner > lo && L[inner].type === 'w' && /^\p{Lu}{2,}$/u.test(L[inner].s) && isPunct(L[open], '('))) return null;
      alias = L[inner].s;
      j = back(L, open - 1);
    }
    const whole = organisationAt(L, j, lo, known, narrative);
    if (whole) return { name: whole.name, alias, initials: '', given: '', start: whole.start };
    // "SR-Site SKB 2010": nothing in front of it is part of SKB's name ("Posiva/SKB" is a name too)
    if (j > lo && L[j].type === 'w' && stripPossessive(L[j].s) === 'SKB' && !isPunct(L[j - 1], '/')) return { name: 'SKB', alias, initials: '', given: '', start: j };
    const stopped = j > lo ? initialsAfter(L, j, lo) : null;
    const initials = stopped ? stopped.initials : [];
    if (stopped) j = stopped.j;
    while (!stopped && initials.length < 3 && j - 2 > lo && L[j].type === 'w' && TRAILING_INITIAL.test(L[j].s) && isSpace(L[j - 1])
      && L[j - 1].s.length <= 2 && (isNameWord(L[j - 2]) || (L[j - 2].type === 'w' && TRAILING_INITIAL.test(L[j - 2].s)))) {
      initials.unshift(L[j].s);
      j -= 2;
    }
    if (j <= lo || !isNameWord(L[j])) return null;
    const parts = [apart(stripPossessive(L[j].s))];
    let given = [];
    let start = j;
    let k = j - 1;
    for (;;) {
      // "OECD/NEA" is one name, for what is in capitals in it; "Smith/Jones" are two (namesBackward)
      if (isPunct(L[k], '/') && k - 1 > lo && !given.length && isNameWord(L[k - 1]) && (isAcronym(L[k - 1].s) || isAcronym(L[start].s))) {
        parts[0] = `${L[k - 1].s}/${parts[0]}`;
        start = k - 1;
        k -= 2;
        continue;
      }
      if (isPunct(L[k], '.') && k - 1 > lo && isInitial(L[k - 1])) { given.unshift(L[k - 1].s); start = k - 1; k -= 2; continue; } // "J.Smith"
      if (!(isSpace(L[k]) && L[k].s.length <= 2) || k - 1 <= lo) break;
      const w = L[k - 1];
      const [before, mark] = [L[k - 2], k - 2 > lo];
      if (mark && isPunct(w, '.') && /^Ste?$/u.test(before.s)) { parts.unshift(`${before.s}.`); start = k - 2; k -= 3; continue; } // "St. John"
      if (mark && w.s === 't' && /^['’‘]$/u.test(before.s)) { parts.unshift(`${before.s}t`); start = k - 2; k -= 3; continue; } // "’t Hooft"
      if (mark && isPunct(w, '.') && isInitial(before)) { given.unshift(before.s); start = k - 2; k -= 3; continue; } // "J. Smith"
      if (!w || w.type !== 'w') break;
      if (isNameWord(w)) {
        if (given.length) {
          if (narrative) given = [];
          else { given.unshift(w.s); start = k - 1; }
          break;
        }
        parts.unshift(apart(w.s));
        start = k - 1;
        k -= 2;
        continue;
      }
      if (PARTICLES.has(w.s) || (!given.length && UPPER.test(w.s) && LEADING.has(w.s.toLowerCase()))) { parts.unshift(w.s); start = k - 1; k -= 2; continue; }
      if (isInitial(w)) { given.unshift(w.s); start = k - 1; k -= 2; continue; } // "M Nilsson"
      // "Panel on Climate Change", "Ministry of the Environment"
      const joiner = w.s === 'the' && isSpace(before) && k - 3 > lo && L[k - 3].type === 'w' && L[k - 3].s !== 'the' && NAME_JOINERS.has(L[k - 3].s) ? k - 3 : k - 1;
      if (NAME_JOINERS.has(w.s) && isSpace(L[joiner - 1]) && joiner - 2 > lo && isNameWord(L[joiner - 2])) {
        parts.unshift(...L.slice(joiner - 2, k).filter((lx) => lx.type === 'w').map((lx) => lx.s));
        start = joiner - 2;
        k = joiner - 3;
        continue;
      }
      break;
    }
    let name = parts.join(' ');
    // "U.S. Geological Survey", "U.S. EPA"
    if (/^U[SKN]$/u.test(given.join('')) && (parts.length > 1 || isAcronym(name) || OF_A_STATE.has(name))) { name = `${given.join('.')}. ${name}`; given = []; }
    return { name, alias, initials: initials.join(' '), given: given.join(' '), start, stopped: !!stopped };
  }

  /* ---- Several names ---- */

  // Words that begin a sentence with a place: "In Sweden, Smith and Jones (2020)".
  const BEFORE_A_PLACE = new Set(['In', 'At', 'On', 'From', 'For', 'Near', 'Outside', 'Within', 'Under', 'Over', 'Across', 'Throughout', 'Since', 'During', 'Around',
    'I', 'Vid', 'På', 'Från', 'För', 'Inom', 'Utanför', 'Nära', 'Hos', 'Under', 'Sedan', 'Runt']);
  const CUTS = /^[,/]$/u; // what may also stand between an author and a word that is none: "Forsmark, Smith 2020", "the SI / SKB 2010b convention"
  const MOST_NAMES = 8; // that commas may join in running text, where a list of places may stand before them

  /**
   * The authors ending at lexeme j: names joined by "and", "&" or commas,
   * with "et al." after them. In running text a comma joins names for
   * certain only in a list that ends in "and" or "&" ("A, B and C") or in
   * ", et al.", or where both names have their initials after them
   * ("Kruseman G, de Ridder N (1994)"): "In Sweden, Smith (2020)" is
   * Smith's alone. What else commas and slashes join is given too, in
   * `chain`, all the names there are, `cut` of them being left out here, and
   * what stands between each two: which of them it is by, the reference list
   * and the library may tell (see readings).
   */
  function namesBackward(L, j, lo, narrative, known) {
    j = back(L, j);
    let etAl = false;
    let sure = true; // that the next comma joins names
    if (j > lo && L[j].type === 'etal') {
      etAl = true;
      j = back(L, j - 1);
      if (isPunct(L[j], ',')) j = back(L, j - 1);
      else if (narrative) sure = false;
    } else if (narrative) sure = false;
    let atoms = [];
    let joints = [];
    let kept = 0;
    let atom = atomBackward(L, j, lo, narrative, known);
    for (let certain = true; atom;) {
      atoms.unshift(atom);
      if (certain) kept = atoms.length;
      let k = back(L, atom.start - 1);
      if (k <= lo || (!certain && atoms.length >= MOST_NAMES)) break;
      let joint = '';
      const comma = isPunct(L[k], ',');
      if (isPunct(L[k], '&') || (L[k].type === 'w' && CONNECTORS.has(L[k].s)) || (isPunct(L[k], '/') && (k === atom.start - 1 || !narrative))) {
        joint = L[k].s;
        if (joint !== '/') sure = true;
        k = back(L, k - 1);
        if (isPunct(L[k], ',')) k = back(L, k - 1);
      } else if (comma) {
        joint = ',';
        k = back(L, k - 1);
      }
      const before = joint ? atomBackward(L, k, lo, narrative, known) : null;
      if (!before) break;
      if (comma && !sure && !(atom.initials && before.initials)) certain = false;
      joints.unshift(joint);
      atom = before;
    }
    if (!atoms.length) return null;
    const whole = kept === atoms.length && !etAl && atoms.every((a) => !a.initials && !a.given) && oneOrganisation(atoms.map((a) => a.name), joints);
    if (whole) {
      atoms = [Object.assign({}, atoms[0], { name: whole, alias: atoms[atoms.length - 1].alias })];
      joints = [];
      kept = 1;
    }
    let cut = atoms.length - kept;
    // "In Sweden, Smith and Jones (2020)"
    const lead = L[back(L, atoms[0].start - 1)];
    if (narrative && !cut && joints[0] === ',' && atoms.length > (etAl ? 1 : 2) && lead && lead.type === 'w' && BEFORE_A_PLACE.has(lead.s)) cut = 1;
    return Object.assign(namesFrom(atoms, cut), {
      etAl, start: atoms[cut].start, stopped: atoms[cut].stopped,
      chain: joints.some((s) => CUTS.test(s)) ? { atoms: atoms.map((a) => Object.assign({ at: L[a.start].a }, a)), joints, cut } : null,
    });
  }

  /** The fields of a reference that say who it is by, of a chain of names without its first `cut`. */
  const namesFrom = (atoms, cut) => {
    const some = atoms.slice(cut);
    return { names: some.map((a) => a.name), aliases: some.map((a) => a.alias), initials: some.map((a) => a.initials), given: some[0].given };
  };

  /* ---------------------------------------------------------------------
     Locators
     --------------------------------------------------------------------- */

  const isMonth = (lx) => !!lx && lx.type === 'w' && MONTHS.has(lx.s.toLowerCase());

  /** Whether the number at lexeme k is the day of a date: "28 September
      2020", "28/9/2020". */
  function isDay(L, k) {
    if (!/^(?:0?[1-9]|[12]\d|3[01])$/u.test(L[k].s)) return false;
    if (isMonth(L[ahead(L, k + 1)])) return true;
    const [sep, month, again, year] = L.slice(k + 1, k + 5);
    return !!year && sep.type === 'p' && (DASH.test(sep.s) || sep.s === '/' || sep.s === '.') && again.s === sep.s
      && month.type === 'n' && Number(month.s) >= 1 && Number(month.s) <= 12 && /^\d{4}$/u.test(year.s);
  }

  /** Whether the year at lexeme y ends a date: "November 2021", "28 sept.
      2020", "May 28, 2020". */
  function endsDate(L, y) {
    let k = back(L, y - 1);
    if (isPunct(L[k], ',')) k = back(L, k - 1);
    if (L[k] && L[k].type === 'n' && L[k].s.length <= 2) k = back(L, k - 1);
    if (isPunct(L[k], '.')) k = back(L, k - 1);
    return isMonth(L[k]);
  }

  /*
   * The pieces a place is made of. A number may have more numbers after
   * points and hyphens and a letter at either end: "3.2.1", "7-11a", "A2-1",
   * "C.12", "e12".
   */
  const AND = '(?:and|och|og|und|et|samt)';
  const PLACE_NUMBER = /(?:\p{Lu}{1,2}[.‐‑-]?|(?!p)\p{Ll})?\d+(?:[.‐‑-]\d+)*(?:\p{L}(?![\p{L}\p{N}]))?/uy;
  const PLACE_ROMAN = /(?:[ivxlc]+|[IVXLC]+)(?![\p{L}\p{N}])/uy;
  const PLACE_LETTER = /\p{L}(?![\p{L}\p{N}])/uy;
  const THOUSANDS = /\d{1,3}(?:,\d{3})+(?![\d,])/uy;
  const PLACE_DASH = /\s*[-‐‑‒–—−]\s*|\s+(?:to|till|bis)\s+/uy;
  const PLACE_JOINER = new RegExp(`\\s*,\\s*(?:${AND}\\s+|&\\s*)?|\\s*&\\s*|\\s+${AND}\\s+`, 'uy');
  const PAGE_AGAIN = /(?:pp?|ss?)\.?\s?(?=\d)/uy; // "p. 3–p. 5"
  const AND_FOLLOWING = /\s*(ff?)(\.?)(?![\p{L}\p{N}])/uy; // "12 f.", "12ff"
  const HYPHENS = /[‐‑-]/gu;
  // After a number that says nothing of what it is, when it is a page. An
  // amount has its unit there ("10 mg", "5 MPa", "12 %"), a law its chapter
  // ("2 kap. 3 §") and an edition its ending ("2nd ed.").
  const AFTER_PAGE = new RegExp(`^(?:$|[\\s]*[\\])},;.:§–—-]|\\s*["”’»]|\\s+(?:(?!\\p{L}{0,2}(?:Pa|Bq|Sv|Gy|W|Wh|V|Hz|J|N|A|K|C|M)(?!\\p{L}))\\p{Lu}|[(\\["“‘&]|(?:${AND}|in|i|hos|see|se|cf|jfr|cited|quoted|citerad|emphasis|my|n|note|fn|not)(?!\\p{L})))`, 'u');
  const AMOUNTS = new RegExp(`^\\s*(?:,|&|${AND}\\s)\\s*(?!(?:1[6-9]|20)\\d\\d)\\d+\\s*[\\p{Ll}%‰°]`, 'u'); // "10, 20 and 30 m"
  /** What a sticky pattern finds at offset k of s, or ''. */
  const readAt = (re, s, k) => { re.lastIndex = k; const m = re.exec(s); return m ? m[0] : ''; };

  /** Whether `b` comes after `a`: "3.4" after "3.2", "A9" after "A7"; of pages also "50" after "147", which is 150. */
  function comesAfter(a, b, pages) {
    const [x, y] = [a, b].map((s) => (s.match(/\d+/gu) || []).map(Number));
    for (let k = 0; k < Math.max(x.length, y.length); k++) if ((x[k] || 0) !== (y[k] || 0)) { if ((y[k] || 0) > (x[k] || 0)) return true; break; }
    return !!pages && /^\d+$/u.test(a + b) && b.length < a.length && Number(a.slice(0, -b.length) + b) > Number(a);
  }

  /** One number of a place at offset k of s, or two with a dash between
      them, { a, b, end }, b being '' without one; null when none is there.
      `letter`: a letter alone will do, "3a, b". */
  function placeAt(s, k, label, letter) {
    const one = (from, alone) => {
      const t = readAt(PLACE_NUMBER, s, from);
      if (t) return /^\p{L}/u.test(t) && (!label || (label !== 'page' && /^\p{Ll}/u.test(t))) ? '' : t;
      return (label && readAt(PLACE_ROMAN, s, from)) || (alone ? readAt(PLACE_LETTER, s, from) : '');
    };
    const capital = (BY_CHAPTER.has(label) || label === 'section' || label === 'chapter') && /\p{Lu}/u.test(s[k] || ''); // "Appendix A"
    let a = (label === 'page' && readAt(THOUSANDS, s, k)) || one(k, letter || capital);
    if (!a) return null;
    let end = k + a.length;
    const thousands = /^\d{1,3}(?:,\d{3})+$/u.test(a);
    const following = (!label || !BY_CHAPTER.has(label)) && !/^\p{L}+$/u.test(a) && /\d(?:f)?$/u.test(a);
    if (following) { // the f of "12f" is none of its number
      const bare = a.replace(/f$/u, '');
      const f = readAt(AND_FOLLOWING, s, k + bare.length);
      if (f) { const [, ff, stop] = /(ff?)(\.?)$/u.exec(f); return { a: `${bare} ${ff}${stop}`, b: '', end: k + bare.length + f.length }; }
    }
    if (/[\p{L}\p{N}]/u.test(s[end] || '')) return null; // "2nd", "3D-model"
    a = a.replace(/,/gu, '');
    const dash = readAt(PLACE_DASH, s, end);
    if (!dash) return { a, b: '', end };
    const at = end + dash.length + (label === 'page' ? readAt(PAGE_AGAIN, s, end + dash.length).length : 0);
    const b = (thousands && readAt(THOUSANDS, s, at)) || one(at, /\p{L}$/u.test(a));
    if (!b || /[\p{L}\p{N}]/u.test(s[at + b.length] || '')) return { a, b: '', end };
    end = at + b.length;
    return { a, b: b.replace(/,/gu, ''), end, dash: dash.trim() };
  }

  /**
   * The numbers of a place as the field is to have them: an en dash between
   * two that it spans, "pp. 3–4", and a hyphen where it is part of one,
   * "Table 4-1". Which a hyphen is, its label tells: figures, tables,
   * equations and appendices are numbered so, and it spans two of them only
   * in "Figures 3-5", where the numbers go upwards; elsewhere it spans two
   * unless the second is the lower, "p. 4-1".
   */
  function spanned(items, label, many) {
    const halves = (it) => { const h = it.b ? [it.a, it.b] : it.a.split(HYPHENS); return h.length === 2 && h[0] && h[1] ? h : null; };
    const pages = !BY_CHAPTER.has(label) && label !== 'section' && label !== 'chapter';
    let last = '';
    const upwards = many && items.every((it) => {
      const h = halves(it);
      const fits = (!last || comesAfter(last, h ? h[0] : it.a)) && (!h || comesAfter(h[0], h[1]));
      last = h ? h[1] : it.a;
      return fits;
    });
    return items.map((it) => {
      const plain = (s) => s.replace(HYPHENS, '-');
      const h = halves(it);
      if (it.b) {
        // "Table 4–1", written with the longer dash
        const number = BY_CHAPTER.has(label) && /^\d+$/u.test(it.a) && /^\d+\p{L}?$/u.test(it.b) && !comesAfter(it.a, it.b);
        return `${plain(it.a)}${number ? '-' : '–'}${plain(it.b)}`;
      }
      const spans = h && /^\d/u.test(h[1]) && /^(?:\p{L}{0,2}\d|\d)/u.test(h[0]) && (BY_CHAPTER.has(label) ? upwards : comesAfter(h[0], h[1], pages));
      return spans ? `${h[0]}–${h[1]}` : plain(it.a);
    });
  }

  /**
   * A locator after lexeme i, { label, value, end }: ", p. 12", ": 45–47",
   * ", kap. 3", ", 141 f.", ", 5 §"; and several of one label, ", pp. 12,
   * 15–18", ", Figures 3-64 and 3-65". In its value a hyphen is part of a
   * number and an en dash spans two (see spanned). What is not read here
   * stays in the words after the reference, as it is written.
   */
  function locatorAfter(text, L, i, hi) {
    let k = ahead(L, i + 1, hi);
    if (k >= hi || !(isPunct(L[k], ',') || isPunct(L[k], ':'))) return null;
    const colon = isPunct(L[k], ':');
    k = ahead(L, k + 1, hi);
    let [label, many] = [null, false];
    if (k < hi && (L[k].type === 'w' || isPunct(L[k], '§'))) {
      const s = isPunct(L[k], '§') && isPunct(L[k + 1], '§') ? '§§' : L[k].s;
      const named = (map) => map.get(s) || map.get(s.toLowerCase()) || null;
      many = !!named(PLURAL_LABELS);
      label = named(LOCATOR_LABELS) || named(PLURAL_LABELS);
      k += s === '§§' ? 2 : 1;
      if (!label || (s === 'S' && L[k] && L[k].type === 'n')) return null; // "S3" is the number of something
      if (isPunct(L[k], '.')) k++;
      k = ahead(L, k, hi);
    }
    const first = L[k];
    if (k >= hi || first.type === 'report') return null;
    if (!label && !(first.type === 'n' && (colon || (first.s.length <= 4 && !isDay(L, k)))) && !(first.type === 'year' && first.year && colon)) return null;

    const from = first.a;
    const s = text.slice(from, Math.min(hi < L.length ? L[hi].a : text.length, from + 240));
    const starts = (at) => L.find((lx, n) => n >= k && lx.a === from + at);
    const items = [];
    const joiners = [];
    let end = 0;
    for (let at = 0; ;) {
      const last = items[items.length - 1];
      const it = placeAt(s, at, label, !!last && /\d-?\p{L}$/u.test(last.b || last.a));
      if (!it) break;
      if (last) {
        // A further one: not the next year, "Smith 2019, p. 4, 2020", nor another
        // report, and with nothing after it that makes it an amount.
        const lx = starts(at);
        const parts = (x) => x.a.split(/[.‐‑-]/u).length;
        if (!lx || lx.type === 'report' || lx.type === 'year' || !/^\s*(?:$|[,;:.)\]§&]|(?:and|och|og|und|et|samt)\s)/u.test(s.slice(it.end))) break;
        if (BY_CHAPTER.has(label) && /\d/u.test(it.a) && parts(it) !== parts(items[0])) break; // "Figure 3-61, 97"
      }
      items.push(it);
      end = it.end;
      const joiner = readAt(PLACE_JOINER, s, end);
      if (!joiner) break;
      joiners.push(joiner.replace(/\s+/gu, ' '));
      at = end + joiner.length;
    }
    if (!items.length) return null;
    if (!label) {
      const sign = /^\s*§+/u.exec(s.slice(end)); // "SSMFS 2008:37, 5 §", "5–7 §§", as Swedish writes the sections of a regulation
      if (sign) { label = 'section'; end += sign[0].length; }
      else if (items.some((it) => /[.]\d|^0/u.test(it.a)) || !AFTER_PAGE.test(s.slice(end)) || AMOUNTS.test(s.slice(end))) return null;
    }
    const values = spanned(items, label || 'page', many);
    // Several under a label of several: only numbers that Zotero counts, or it
    // would print "Section 4.10 and 5.4".
    if (many && !(values.length > 1 || /–/u.test(values[0]))) return null;
    if (many && !values.every((v) => v.split('–').every((n) => /^(?:\d+(?:-\d+)*\p{L}?|\p{Ll})$/u.test(n)))) return null;
    const last = L.findIndex((lx, n) => n >= k && lx.b === from + end);
    if (last < 0) return null;
    return { label: label || 'page', value: values.map((v, n) => v + (n + 1 < values.length ? joiners[n] : '')).join(''), end: last };
  }

  /* ---------------------------------------------------------------------
     One paragraph
     --------------------------------------------------------------------- */

  /* report is an SKB report number ("TR-11-01"), designation a
     designation ("SSMFS 2008:37"), abbrev an abbreviated name ("Data
     report"); initials are those written after each author's name, given
     the initials or given names in front of the first ("Ray D. Lloyd"). An
     abbreviated name has `at`, where it stands in the paragraph, and
     `bold`; one from the user's list has `target`, what the list says it
     refers to (see nameTarget). `follows` marks a further year of the
     reference before it, and `doubt` says why the year may be none (see
     lexemes). `entry` is the entry of the reference list it points to,
     `entries` those it may point to when several fit it equally well.
     `span` is where it stands in the paragraph, [start, end): from its
     first author, or from its year when the author is outside the
     parenthesis, to the end of its locator. `chain` are the names it may be
     by, where commas or slashes join them (see namesBackward), and `also` the earlier
     year of "Freud 1900/1953". `dated` says of a report number that its
     authors are named too, with a year: "(Jones et al. 2010, R-09-20)". */
  function makeRef(fields) {
    return Object.assign({
      authors: [], aliases: [], initials: [], given: '', etAl: false, year: '', letter: '', yearKey: '', num: null,
      report: '', designation: '', abbrev: '', target: null, at: null, bold: null,
      locator: '', locatorLabel: '', prefix: '', suffix: '', suppressAuthor: false, follows: false, doubt: '', entry: null, entries: null, span: null,
      chain: null, also: '', dated: false,
    }, fields);
  }

  /** Whether `ref` is no citation here, because the user or the reference
      list says so (context.putAside gives the reason, and the reference it
      goes by): it is then noted in context.aside, with where it stands.
      `bracket`: the references of the bracket a number stands in, which cite
      or do not together; `doubt`: why the number may be none, by what stands
      around it. */
  function isAside(context, ref, at, text, bracket, doubt) {
    const by = context && context.putAside ? context.putAside(ref, at.para, bracket, doubt) : null;
    if (by) context.aside.push(Object.assign(by, { text: text.slice(at.start, at.end) }, at));
    return !!by;
  }

  /** Whether the report number `report` after a cited year, with `between`
      between them, is that of the work just cited: "(Jones et al. 2010,
      R-09-20)", "(SKB 2010 #TR-10-54)". A report comes out a year before
      its number at the earliest, and seldom more than six after. */
  function isNumberOf(year, report, between) {
    const late = year.year ? Number(year.year) - Number(report.year) : 0;
    return /^\s*[,;]?\s*#?$/u.test(between) && !(late < -1 || late > 6);
  }

  const SKB_NAMES = (start) => ({ names: ['SKB'], aliases: [''], initials: [''], etAl: false, start });
  const NO_NAMES = { names: [], aliases: [], initials: [], etAl: false, start: 0 };

  const yearFields = (lx) => ({ year: lx.year || lx.said, letter: lx.letter || '', yearKey: lx.year ? lx.year : lx.key });
  const tidy = (s) => s.replace(/\s+/g, ' ').trim();
  const trimSeparators = (s) => s.replace(/^[\s,;]+|[\s,;]+$/gu, '');

  /* The words around a reference as Zotero's citation is to have them: with
     the comma or the colon that parts them from it, and with a space where
     the text has one and Zotero does not put it there by itself. It does
     beside a letter, before a bracket and after a comma or a stop, but not
     before "2nd ed.", which would come out as "Smith 20192nd ed.". */
  const LETTERS = 'a-zA-Z\\u00c0-\\u017f\\u0370-\\u052f';
  const SPACED_BEFORE = new RegExp(`^[&[(${LETTERS}]`, 'u');
  const SPACED_AFTER = new RegExp(`[.;:&,!?)\\]\\d${LETTERS}]["'”’»]*$`, 'u');
  function asSuffix(raw) {
    const [, parts, words] = /^([\s,;]*)([\s\S]*?)[\s,;]*$/u.exec(raw);
    const mark = /[,;]/u.exec(parts);
    return `${mark ? `${mark[0]} ` : parts && !SPACED_BEFORE.test(words) ? ' ' : ''}${tidy(words)}`;
  }
  function asPrefix(raw) {
    const words = tidy(raw.replace(/^[\s,;]+/u, ''));
    return /\s$/u.test(raw) && !SPACED_AFTER.test(words) ? `${words} ` : words;
  }

  // What stands alone between two references, and is left to the style's own delimiter.
  const JOINS = `(?:and|och|og|und|&|/|\\+)`;
  // A slash there is a bracket of its own: "(see /Smith 2002/)", "/Smith 2002/, /Berg 2003/".
  const unslashed = (raw) => raw.replace(/(?<![\p{L}\p{N}])\/(?=\s*$)|^\s*\/(?![\p{L}\p{N}])/gu, '');
  // Words that lead to the reference after them, as all there is of a phrase: "see, for example,".
  const LEADS = /^(?:(?:but|see|also|cf|compare|contra|e|g|i|for|example|instance|and|se|även|också|jfr|jämför|t|ex|till|exempel|bl|a|vgl|siehe|voir)(?:[.,:\s]+|$))+$/iu;

  /**
   * The words between two references: those that go with the one before and
   * those that lead to the one after, as [after, before]. A semicolon parts
   * them. Without one, what runs on into the next reference leads to it --
   * "Table 3 in", "cited in", "and, for the rock," -- and what a comma or an
   * "and" ends goes with the one before: ", emphasis added,", " Section 4 and".
   * An "and" between two references is dropped: the style puts its own
   * delimiter there.
   */
  function partedWords(raw) {
    const semi = raw.indexOf(';');
    if (semi >= 0) return [raw.slice(0, semi), raw.slice(semi + 1).replace(new RegExp(`^[\\s,;]*${JOINS}[\\s,;]*$`, 'iu'), '')];
    const words = trimSeparators(raw).trim();
    if (!words || new RegExp(`^${JOINS}$`, 'iu').test(words)) return ['', ''];
    if (LEADS.test(words)) return ['', raw.replace(new RegExp(`^[\\s,]*(?:and|och|og|und|&)[\\s,]+`, 'iu'), '')];
    const ends = new RegExp(`[\\s,]+${JOINS}[\\s,]*$`, 'iu').exec(raw);
    if (ends) return [raw.slice(0, ends.index), ''];
    const begins = new RegExp(`^[\\s,]*(?:and|och|og|und|&)([\\s,]+)`, 'iu').exec(raw);
    const comma = /,\s*$/u.test(raw);
    if (begins) return comma && !begins[1].includes(',') ? [raw, ''] : ['', raw.slice(begins[0].length)];
    // The last comma or "and" within it parts "emphasis added, see" and "Section 4 and Table 3 in".
    const within = [...raw.matchAll(/(?<=[^\s,])(?:,\s+|,?\s+(?:and|och|og|und|&)\s+)(?=\p{L})/giu)].pop();
    const last = within && raw.slice(within.index + within[0].length);
    if (comma) return last && LEADS.test(last) ? [raw.slice(0, within.index), last] : [raw, ''];
    return last ? [raw.slice(0, within.index), last] : ['', raw];
  }

  /** Every matched pair of parentheses, [open, close] lexeme indexes,
      outer before inner. An unclosed "(" is ignored, not its insides. */
  function parentheses(L) {
    const out = [];
    const stack = [];
    L.forEach((lx, i) => {
      if (isPunct(lx, '(')) stack.push(i);
      else if (isPunct(lx, ')') && stack.length) out.push([stack.pop(), i]);
    });
    return out.sort((x, y) => x[0] - y[0]);
  }

  /** What else citations are put between, as [open, close] lexeme indexes:
      slashes, "/Smith 2002/", as older reports of SKB's have them, and square
      brackets, "[Smith et al., 2020]". Only those with a letter and a number
      in them; whether what is there is a citation, isCitation tells. */
  function otherBrackets(L) {
    const out = [];
    const told = (from, to) => L.slice(from, to).some((lx) => lx.type === 'year' || lx.type === 'report') && L[to].b - L[from].a <= 300;
    let slash = -1;
    let square = -1;
    L.forEach((lx, i) => {
      if (lx.type !== 'p') return;
      const [prev, next] = [L[i - 1], L[i + 1]];
      if (lx.s === '[') square = i;
      if (lx.s === ']' && square >= 0) { if (told(square, i)) out.push([square, i]); square = -1; }
      if (lx.s !== '/') return;
      const opens = (!prev || prev.type === 's' || '([“"‘\'–—'.includes(prev.s)) && !!next && next.type !== 's' && next.s !== '/';
      const closes = !!prev && prev.type !== 's' && prev.s !== '/' && (!next || next.type === 's' || (next.type === 'p' && '.,;:)]”"’\'–—-!?'.includes(next.s)));
      if (closes && slash >= 0) { if (told(slash, i)) out.push([slash, i]); slash = -1; } else slash = opens ? i : slash;
    });
    return out;
  }

  /** Whether what stands between slashes, or square brackets, is a citation
      and nothing else: every reference in it has its author or its number,
      and no other words are there than "see" and the like, or after one. */
  function isCitation(g, slashes) {
    return !!g && !g.problem && g.refs.every((r) => (r.authors.length || r.report || r.abbrev || r.designation)
      && (!r.prefix || LEADS.test(r.prefix)) && (!r.suffix || (slashes && r.suffix.length <= 120)));
  }

  /** "(ed)", "(eds.)": an editor's mark, part of the name before it. */
  function isEditorMark(L, open, close) {
    let k = back(L, close - 1);
    if (isPunct(L[k], '.')) k = back(L, k - 1);
    return k > open && L[k].type === 'w' && EDITOR_MARK.test(L[k].s) && back(L, k - 1) === open;
  }

  /**
   * The groups of citations in one paragraph, in order. A parenthesis that
   * is a citation keeps what is inside it ("(IPCC (2019) ...)"); one that
   * is prose is looked into, so "(see Annex D of Publication 100 (ICRP,
   * 2006))" gives the inner citation. A short paragraph that is nothing but
   * citations -- a table's source column -- is a group without parentheses.
   * `context.abbrevs` are the abbreviated names of the reference list and
   * the user's list, `context.listed` the user's alone,
   * `context.putAside` says which references are none, and `context.numbered`
   * gives the numbers that cite, where they are not in square brackets. `format` says what
   * the text looks like: `bold` and `fixed` (the result of a field such as
   * a table of contents) as [start, end) ranges, and whether the paragraph
   * is a heading.
   */
  function findInParagraph(text, para = 0, story = 'body', context = null, format = null) {
    const L = nameWords(lexemes(text), context);
    const groups = [];
    const pairs = parentheses(L);
    const taken = []; // those that are citations
    for (const [open, close] of [...pairs, ...otherBrackets(L)].sort((x, y) => x[0] - y[0])) {
      if (taken.some(([, c]) => open < c)) continue;
      let lastClose = -1;
      for (const [o, c] of [...pairs, ...taken]) if (c < open && c > lastClose && !isEditorMark(L, o, c)) lastClose = c;
      const round = isPunct(L[open], '(');
      const own = round || !context ? context : Object.assign({}, context, { aside: [] });
      const g = readParenthesis(text, L, open, close, lastClose, para, story, own);
      if (!g || !(round || isCitation(g, isPunct(L[open], '/')))) continue;
      if (own !== context) context.aside.push(...own.aside);
      groups.push(g);
      taken.push([open, close]);
    }
    if (!pairs.length && !taken.length) {
      const bare = readBare(text, para, story, context);
      if (bare) groups.push(bare);
    }
    const f = { bold: [], fixed: [], heading: false, ...(format || {}) };
    const stands = (g, start = g.start) => !isAside(context, g.refs[0], { para, story, start, end: g.end }, text, g.refs, g.doubt);
    if (!groups.some((g) => g.kind === 'bare')) {
      const inside = [...pairs, ...taken];
      groups.push(...readRunningReports(text, L, inside, para, story).filter((g) => stands(g)));
      if (!f.heading) groups.push(...readRunningNames(text, L, inside, para, story, context, f).filter((g) => stands(g, g.authorStart)));
    }
    const numbered = context && context.numbered ? context.numbered(text, L, para, story) : readNumbered(text, L, para, story);
    groups.push(...numbered.filter((g) => g.style === 'square' || !groups.some((o) => o.start < g.end && g.start < o.end)).filter((g) => stands(g)));
    for (const g of groups) for (const r of g.refs) if (r.at) r.bold = isCovered(f.bold, text, r.at[0], r.at[1]);
    groups.push(...readListedNames(text, groups, para, story, context, f).filter((g) => stands(g)));
    return groups.sort((x, y) => x.start - y.start);
  }

  /** The line [start, end) that [a, b) stands in: a paragraph's lines and
      a table row's cells are cut by line breaks and tabs. */
  function lineAround(text, a, b) {
    const after = text.slice(b).search(/[\n\t]/u);
    return [Math.max(text.lastIndexOf('\n', a), text.lastIndexOf('\t', a)) + 1, after < 0 ? text.length : b + after];
  }

  /** Whether every character of [a, b) but spaces lies in one of the ranges. */
  function isCovered(ranges, text, a, b) {
    for (let k = a; k < b; k++) {
      if (/\s/u.test(text[k])) continue;
      if (!ranges.some(([x, y]) => k >= x && k < y)) return false;
    }
    return true;
  }

  // A name as compared when case matters: one space for any run of spaces,
  // one hyphen for any hyphen.
  const squash = (s) => s.replace(/\s+/gu, ' ').replace(/[-‐‑]/gu, '-');
  // Its first letter as listed, when listed as a capital: "Data report" is
  // not found in "Activities and input data report", another report's name.
  const sameStart = (shown, name) => name[0] === name[0].toLowerCase() || shown[0] === name[0];
  // A qualifier just before a name makes it another work's: "the SR-Site
  // Geosphere process report", "the SR-PSU FHA report".
  const QUALIFIER = /(?:^|\s)\p{Lu}[\p{Lu}\p{N}]+(?:[-‐‑][\p{L}\p{N}]+)*\s+$/u;

  /**
   * The names of the user's list standing in running text, "as the Data
   * report shows": each a citation of its own. A name in bold is taken
   * with its first letter as listed; one not in bold only when written
   * exactly as listed and inside a sentence -- not at the start of a line,
   * where it begins a title ("Initial state report for the safety
   * assessment SR-PSU"), nor after a qualifier. Neither is taken in a
   * heading, in the result of a field, in another citation, or alone on
   * its line, where it labels rather than cites.
   */
  function readListedNames(text, groups, para, story, context, format) {
    const out = [];
    if (!context || !context.listed || !context.listed.length || format.heading) return out;
    const used = groups.map((g) => [Math.min(g.authorStart, g.start), g.end]);
    for (const ab of context.listed) {
      for (const m of text.matchAll(ab.re)) {
        const a = m.index;
        const b = a + m[0].length;
        if (used.some(([x, y]) => a < y && b > x) || format.fixed.some(([x, y]) => a < y && b > x)) continue;
        const bold = isCovered(format.bold, text, a, b);
        if (!sameStart(m[0], ab.name) || (!bold && squash(m[0]) !== squash(ab.name))) continue;
        const [from, to] = lineAround(text, a, b);
        const before = text.slice(from, a);
        if (!/[\p{L}\p{N}]/u.test(before + text.slice(b, to))) continue;
        if (!bold && (!before.trim() || QUALIFIER.test(before))) continue;
        used.push([a, b]);
        out.push({
          para, story, kind: 'inline', start: a, end: b, text: m[0], authorStart: a,
          refs: [makeRef({ abbrev: ab.name, target: ab.target, at: [a, b], span: [a, b], bold })], problem: null,
        });
      }
    }
    return out;
  }

  /** "Smith & Jones 2019; SKB 2010" as the whole of a short paragraph. A
      cell with a report number or an abbreviated name is left: it is a
      label -- "Initial state report / SKB TR-23-02" in a figure of the
      reports, or the document's own number -- more often than a source. */
  function readBare(text, para, story, context) {
    const trimmed = text.trim();
    if (trimmed.length < 6 || trimmed.length > 160 || !UPPER.test(trimmed)) return null;
    const wrapped = `(${trimmed.replace(/[.;,]$/u, '')})`;
    const W = nameWords(lexemes(wrapped), context);
    const own = context && Object.assign({}, context, { aside: [] });
    const g = readParenthesis(wrapped, W, 0, W.length - 1, 0, para, story, own);
    const start = text.indexOf(trimmed);
    // Put aside when it is the whole paragraph; in a longer one it is a word.
    for (const x of own ? own.aside : []) if (x.start === 1 && x.end === wrapped.length - 1) context.aside.push(Object.assign(x, { start, end: start + x.end - 1 }));
    if (!g || g.problem || g.refs.some((r) => r.prefix || r.suffix || r.suppressAuthor)) return null;
    if (g.refs.some((r) => r.report || r.abbrev)) return null;
    const end = start + wrapped.length - 2;
    for (const r of g.refs) r.span = r.span.map((k) => k - 1 + start);
    return Object.assign(g, { kind: 'bare', start, end, text: text.slice(start, end), authorStart: start });
  }

  /** Where the abbreviated names stand between lexemes open and close:
      first lexeme -> { end, name, target }, the longest name first. */
  function abbreviationSpans(text, L, open, close, context) {
    const out = new Map();
    if (!context || !context.abbrevs || !context.abbrevs.length) return out;
    const from = L[open].b;
    const inner = text.slice(from, L[close].a);
    const taken = [];
    for (const ab of context.abbrevs) {
      for (const m of inner.matchAll(ab.re)) {
        const a = from + m.index;
        const b = a + m[0].length;
        if (taken.some(([x, z]) => a < z && b > x)) continue;
        const si = L.findIndex((lx) => lx.a === a);
        const ei = L.findIndex((lx) => lx.b === b);
        if (si <= open || ei >= close || ei < si) continue;
        taken.push([a, b]);
        out.set(si, { end: ei, name: ab.name, target: ab.target || null });
      }
    }
    return out;
  }

  /** "2008:37" glued to the year lexeme y, or a standard's "1992-1-1:2005"
      that is lexeme y: the number of a designation. */
  function designationNumber(L, y) {
    if (L[y].standard) return { value: L[y].standard, end: y };
    const colon = L[y + 1];
    const n = L[y + 2];
    if (!(L[y].year && !L[y].letter && isPunct(colon, ':') && colon.a === L[y].b && n && n.a === colon.b)) return null;
    const digits = n.type === 'n' || (n.type === 'year' && n.year && !n.letter) ? n.s : '';
    return /^\d{1,4}$/u.test(digits) ? { value: `${L[y].year}:${digits}`, end: y + 2 } : null;
  }

  function isDesignationPrefix(name) {
    const first = String(name || '').split(' ')[0];
    return /^\p{Lu}{2,}(?:[-‐]\p{Lu}{1,4})*$/u.test(first) || DESIGNATION_WORDS.has(first);
  }

  /*
   * The anchors of a parenthesis are its years, its report numbers and the
   * abbreviated names in it. A year right after a name in capitals and a
   * colon is a designation, "SSMFS 2008:37": the 37 is the regulation, not
   * a page, and read as "SSMFS 2008" it would fit every SSMFS of that year.
   */
  function readParenthesis(text, L, open, close, lastClose, para, story, context) {
    // A long one is prose, unless it is full of years.
    const length = L[close].b - L[open].a;
    if (length > 600 && L.slice(open, close).filter((lx) => lx.type === 'year' || lx.type === 'report').length < length / 120) return null;
    const known = context && context.organisations;
    const depth = new Map();
    let d = 0;
    for (let i = open + 1; i < close; i++) {
      if (isPunct(L[i], '(')) d++;
      depth.set(i, d);
      if (isPunct(L[i], ')')) d = Math.max(0, d - 1);
    }
    const onlySeparators = (from, to) => {
      for (let k = from + 1; k < to; k++) if (!(isSpace(L[k]) || isPunct(L[k], ',') || isPunct(L[k], ';') || JOINS_ONLY.test(L[k].s))) return false;
      return true;
    };
    const spans = abbreviationSpans(text, L, open, close, context);
    const units = [];
    let unattributed = false;
    let first = true;
    for (let y = open + 1; y < close; y++) {
      const lx = L[y];
      const prev = units[units.length - 1];
      if ((prev && y <= prev.endIdx) || depth.get(y) > 0) continue;
      const span = spans.get(y);
      if (!span && lx.type !== 'year' && lx.type !== 'report') continue;
      const lo = prev ? prev.endIdx : open;
      let unit = null;
      if (span) {
        // "Data report", "(see Data report, 2010)"; but in "(... is
        // described in the Data report)" the name is part of the prose.
        const lead = trimSeparators(text.slice(L[lo].b, lx.a)).trim();
        if (lead && !LEAD_INS.test(lead) && !(prev && JOINS_ONLY.test(lead))) continue;
        unit = { names: NO_NAMES, abbrev: span.name, target: span.target, at: [lx.a, L[span.end].b], startIdx: y, y: null, endIdx: span.end };
        let k = ahead(L, span.end + 1, close);
        if (isPunct(L[k], ',')) k = ahead(L, k + 1, close);
        if (k < close && L[k].type === 'year') { unit.y = k; unit.endIdx = k; }
      } else {
        let j = back(L, y - 1);
        if (isPunct(L[j], ',')) j = back(L, j - 1);
        // "Smith, Ed., 2023", "Smith (ed.) 2010"
        if (isPunct(L[j], '.') && L[j - 1] && EDITOR_MARK.test(L[j - 1].s)) j = back(L, j - 2);
        else if (isPunct(L[j], ')') && L[j - 1] && (EDITOR_MARK.test(L[j - 1].s) || isPunct(L[j - 1], '.'))) {
          let o = j - 1;
          while (o > lo && !isPunct(L[o], '(')) o--;
          if (o > lo) j = back(L, o - 1);
        }
        if (isPunct(L[j], ',')) j = back(L, j - 1);
        // A report number's author is the "SKB" in front of it, whatever
        // precedes that: "(SDM, SKB R-11-04)", "SAFE SKB R-98-43".
        if (isGenitive(L, j, lo)) j--; // "Jones’ 2020"
        const names = lx.type === 'report' && j > lo && L[j].type === 'w' && L[j].s === 'SKB' ? SKB_NAMES(j) : namesBackward(L, j, lo, false, known);
        let before = null;
        if (names) unit = { names, startIdx: names.start, y };
        else if (prev && onlySeparators(prev.endIdx, lx.type === 'report' && isPunct(L[y - 1], '#') ? y - 1 : y)) {
          const aYear = lx.type === 'report' && !prev.report && !prev.abbrev && !prev.designation && prev.y !== null;
          if (aYear && isNumberOf(L[prev.y], lx, text.slice(L[prev.endIdx].b, lx.a))) {
            // "(SKB 2011, TR-11-01)": the number of the report just cited
            prev.report = lx;
            prev.endIdx = y;
            if (!prev.locator) {
              prev.locator = locatorAfter(text, L, y, close);
              if (prev.locator) prev.endIdx = prev.locator.end;
            }
            first = false;
            continue;
          }
          unit = aYear && prev.names.names.join() !== 'SKB' ? { names: SKB_NAMES(y), startIdx: y, y } // "(Smith 2002 and TR-04-11)"
            : { names: prev.names, startIdx: y, y, followOn: true, inText: prev.inText };
        } else if (first && onlySeparators(open, y) && (before = beforeParenthesis(L, open, lastClose, known))) {
          unit = { names: before, startIdx: y, y, external: true, inText: true };
        } else if (lx.type === 'report') {
          unit = { names: SKB_NAMES(y), startIdx: y, y }; // "(TR-10-66)": the series are SKB's
        } else if (lx.doubt !== 'date' && !lx.standard && !endsDate(L, y)) {
          unattributed = true; // a date needs no author
        }
        if (unit && lx.type === 'report') unit.report = lx;
        if (unit && lx.type === 'year') {
          const num = designationNumber(L, y);
          const prefix = unit.names.names[unit.names.names.length - 1];
          if (num && isDesignationPrefix(prefix)) {
            unit.designation = `${prefix} ${num.value}`;
            unit.endIdx = num.end;
          } else if (lx.standard) {
            unit = null; // "(Type 316:2015)": a number and a year, but no standard's name
          }
        }
        if (unit) unit.doubt = lx.doubt || (unit.followOn && prev.doubt) || '';
        // "Freud, 1900/1953": the year of the work and that of the edition at hand
        const later = L[y + 2];
        if (unit && !unit.followOn && !unit.external && !unit.designation && lx.year && !lx.letter && isPunct(L[y + 1], '/') && later && later.type === 'year' && later.year > lx.year
          && !unit.names.aliases.some((s) => /^(?:E[CGU]|EEC|EEG)$/u.test(s))) Object.assign(unit, { y: y + 2, endIdx: y + 2, also: lx.year });
      }
      first = false;
      if (!unit) continue;
      if (unit.endIdx === undefined) unit.endIdx = y;
      const loc = locatorAfter(text, L, unit.endIdx, close);
      if (loc) unit.endIdx = loc.end;
      unit.locator = loc;
      units.push(unit);
      // "2020a, b": further letters of the same year
      const yl = unit.y !== null ? L[unit.y] : null;
      let k = unit.endIdx + 1;
      const further = (at, letter) => units.push({ names: unit.names, abbrev: unit.abbrev, target: unit.target, startIdx: at, y: at, endIdx: at, followOn: true, inText: unit.inText, letterOf: yl, letter });
      if (yl && yl.upTo) { // "2020a–c": a place said after them is the last one's
        const place = unit.locator;
        const end = unit.endIdx;
        if (place) Object.assign(unit, { locator: null, endIdx: unit.y });
        for (let c = yl.letter.codePointAt(0) + 1; c <= yl.upTo.codePointAt(0); c++) further(unit.y, String.fromCodePoint(c));
        Object.assign(units[units.length - 1], { locator: place, endIdx: end });
      }
      while (yl && yl.type === 'year' && yl.letter) {
        let m = ahead(L, k, close);
        if (!isPunct(L[m], ',')) break;
        m = ahead(L, m + 1, close);
        const w = L[m];
        const after = L[m + 1];
        if (!(w && w.type === 'w' && /^\p{Ll}$/u.test(w.s))) break;
        if (after && !(isSpace(after) || isPunct(after, ',') || isPunct(after, ';') || isPunct(after, ')'))) break;
        further(m, w.s);
        k = m + 1;
      }
      const end = units[units.length - 1];
      if (end !== unit && !end.locator) { // "2020a, b, p. 5"
        end.locator = locatorAfter(text, L, end.endIdx, close);
        if (end.locator) end.endIdx = end.locator.end;
      }
    }
    if (!units.length) return null;

    const made = units.map((u) => {
      let yf = { year: '', letter: '', yearKey: '' };
      if (u.letterOf) yf = Object.assign(yearFields(u.letterOf), { letter: u.letter });
      else if (u.y !== null && L[u.y].type === 'year') yf = yearFields(L[u.y]);
      else if (u.report) yf = { year: u.report.year, letter: '', yearKey: u.report.year };
      return makeRef(Object.assign(yf, {
        authors: u.names.names, aliases: u.names.aliases, initials: u.names.initials || [], given: u.names.given || '', etAl: u.names.etAl,
        report: u.report ? u.report.key : '', designation: u.designation || '', abbrev: u.abbrev || '',
        dated: !!u.report && !u.letterOf && u.y !== null && L[u.y].type === 'year',
        target: u.target || null, at: u.at || null,
        locator: u.locator ? u.locator.value : '', locatorLabel: u.locator ? u.locator.label : '',
        suppressAuthor: !!u.inText, follows: !!u.followOn, doubt: u.doubt || '', chain: u.names.chain || null, also: u.also || '',
        span: [L[u.external ? u.y : u.startIdx].a, L[u.endIdx].b],
      }));
    });

    // Those put aside are words like any other: the units around them take
    // their text as a prefix or a suffix, as they take "see" or a clause.
    const refs = [];
    const all = units.splice(0);
    all.forEach((u, n) => {
      const from = u.external ? u.names.start : u.startIdx;
      const aside = { para, story, start: L[from].a, end: Math.max(L[u.endIdx].b, u.external ? L[close].b : 0) };
      if (isAside(context, made[n], aside, text)) return;
      if (n > 0 && units[units.length - 1] !== all[n - 1]) u.followOn = false;
      units.push(u);
      refs.push(made[n]);
    });
    if (!units.length) return null;

    // The words between references, kept: before the first, its prefix;
    // after the last, its suffix; between two, parted among them.
    const between = (from, to) => (to > from + 1 ? text.slice(L[from + 1].a, L[to - 1].b) : '');
    for (let n = 0; n <= units.length; n++) {
      if (n > 0 && n < units.length && units[n].followOn) continue;
      const raw = unslashed(between(n === 0 ? open : units[n - 1].endIdx, n === units.length ? close : units[n].startIdx));
      const [after, before] = n === 0 ? ['', raw] : n === units.length ? [raw, ''] : partedWords(raw);
      if (trimSeparators(after)) refs[n - 1].suffix = asSuffix(after);
      if (trimSeparators(before)) refs[n].prefix = asPrefix(before);
    }
    const external = !!units[0].external;
    const start = L[open].a;
    const end = L[close].b;
    return {
      para, story, kind: external && units.length === 1 ? 'narrative' : 'parenthesis',
      start, end, text: text.slice(start, end), authorStart: external ? L[units[0].names.start].a : start,
      refs, problem: unattributed ? 'a year in it has no author' : null,
    };
  }

  /** Whether lexeme j is the apostrophe of a name in the genitive, "Jones’
      (2020)", and not the end of a quotation: none begins before it. */
  function isGenitive(L, j, lo) {
    if (!(j - 1 > lo && /^['’]$/u.test(L[j].s) && isNameWord(L[j - 1]) && /[sxz]$/iu.test(L[j - 1].s))) return false;
    for (let k = j - 1; k > lo; k--) if (L[k].s === '‘' || (L[k].s === L[j].s && (k === 0 || L[k - 1].type !== 'w') && L[k + 1].type !== 's')) return false;
    return true;
  }

  /** Whether the words before lexeme i are those of a sentence. */
  const inSentence = (L, i) => L.slice(0, i).some((lx) => lx.type === 'w' && /^\p{Ll}{2}/u.test(lx.s) && !CONNECTORS.has(lx.s) && !PARTICLES.has(lx.s) && !EDITOR_MARK.test(lx.s));

  /** The authors of "Smith (2020)", read in front of the parenthesis. Initials
      with stops, "as Smith, J. (2020) shows", only within a sentence: what
      begins with them is an entry of a list. */
  function beforeParenthesis(L, open, lastClose, known) {
    const names = namesBefore(L, open, lastClose, known);
    return names && names.stopped && !inSentence(L, names.start) ? null : names;
  }

  function namesBefore(L, open, lastClose, known) {
    let j = back(L, open - 1);
    if (isPunct(L[j], ')')) { // "Aquilonius (ed) (2010)"
      let o = j - 1;
      while (o > lastClose && !isPunct(L[o], '(')) o--;
      if (o > lastClose && isEditorMark(L, o, j)) j = back(L, o - 1);
    }
    if (isPunct(L[j], ',')) j = back(L, j - 1); // "Gunia & Gunia, (2022)"
    if (isGenitive(L, j, lastClose)) j--;
    // "Lane argues that “quoted words” (2014)": step over the quotation, and
    // then over up to three lower-case words, to the name.
    if (L[j] && L[j].type === 'p' && QUOTES_CLOSE[L[j].s]) {
      const opener = QUOTES_CLOSE[L[j].s];
      let k = j - 1;
      while (k > lastClose && !isPunct(L[k], opener)) k--;
      if (k <= lastClose) return null;
      j = back(L, k - 1);
      if (isPunct(L[j], ':') || isPunct(L[j], ',')) j = back(L, j - 1);
      for (let words = 0; words < 3 && j > lastClose && L[j].type === 'w' && L[j].s === L[j].s.toLowerCase(); words++) {
        const names = namesBackward(L, j, lastClose, true, known);
        if (names) return names;
        j = back(L, j - 1);
      }
    }
    return namesBackward(L, j, lastClose, true, known);
  }

  /**
   * "as Smith et al. 2020 show" in running text, with no parenthesis: the
   * names stay in the text and the year becomes the citation, "Smith et al.
   * (2020)". Two names, "Smith and Jones 2020", only when the reference list
   * has them (context.isListed), one alone never: "Sweden 2020". Nor what
   * begins a paragraph, unless a sentence goes on after it: that is an entry
   * of a list, "Smith et al. 2020. Title".
   */
  function readRunningNames(text, L, pairs, para, story, context, format) {
    const out = [];
    for (let y = 1; y < L.length; y++) {
      const lx = L[y];
      if (lx.type !== 'year' || !lx.year || lx.doubt || lx.standard || pairs.some(([o, c]) => o < y && y < c)) continue;
      let j = back(L, y - 1);
      if (isPunct(L[j], ',')) j = back(L, j - 1);
      const lo = Math.max(-1, ...pairs.filter(([, c]) => c < y).map(([, c]) => c));
      if (j <= lo || (L[j].type !== 'etal' && L[j].type !== 'w')) continue;
      const names = namesBackward(L, j, lo, true, context && context.organisations);
      if (!names || names.stopped || !(names.etAl || names.names.length === 2)) continue;
      const next = L[ahead(L, y + 1)];
      const goesOn = !!next && ((next.type === 'w' && /^\p{Ll}/u.test(next.s)) || (isPunct(next, ',') && !UPPER.test((L[ahead(L, ahead(L, y + 1) + 1)] || { s: 'A' }).s)) || isPunct(next, '('));
      if (!inSentence(L, names.start) && !goesOn) continue;
      const ref = (at, more) => makeRef(Object.assign(yearFields(L[at]), {
        authors: names.names, aliases: names.aliases, initials: names.initials, given: names.given, etAl: names.etAl, chain: names.chain, suppressAuthor: true, span: [L[at].a, L[at].b],
      }, more));
      const refs = [ref(y)];
      if (!names.etAl && !(context && context.isListed && context.isListed(refs[0], para))) continue;
      let end = y;
      // "Smith et al. 2019, 2020 and 2021"
      for (;;) {
        let k = ahead(L, end + 1);
        if (!isPunct(L[k], ',') && !(L[k] && JOINS_ONLY.test(L[k].s))) break;
        k = ahead(L, k + 1);
        if (L[k] && JOINS_ONLY.test(L[k].s)) k = ahead(L, k + 1);
        const further = L[k];
        if (!further || further.type !== 'year' || !further.year || further.doubt || (L[k + 1] && !isSpace(L[k + 1]) && !(L[k + 1].type === 'p' && '.,;:)'.includes(L[k + 1].s)))) break;
        refs.push(ref(k, { follows: true }));
        end = k;
      }
      // "Smith et al. 2020, p. 5", said to be a page
      const place = L[ahead(L, ahead(L, end + 1) + 1)];
      const loc = place && place.type === 'w' && /^(?:pp?|s|sid|sidan|sidorna)$/u.test(place.s) ? locatorAfter(text, L, end, L.length) : null;
      if (loc) { const r = refs[refs.length - 1]; Object.assign(r, { locator: loc.value, locatorLabel: loc.label, span: [r.span[0], L[loc.end].b] }); end = loc.end; }
      const [a, b] = [lx.a, L[end].b];
      if (format.fixed.some(([x, z]) => a < z && b > x)) continue;
      out.push({ para, story, kind: 'narrative', start: a, end: b, text: text.slice(a, b), authorStart: L[names.start].a, refs, problem: null });
      y = end;
    }
    return out;
  }

  /**
   * "SKB TR-11-01" in running text: SKB stays as text and the number
   * becomes the citation, so it reads "SKB (2011)" once Zotero formats it.
   * A number on a line of its own -- a cover, a table cell, a figure of the
   * reports -- is left alone: it labels a report rather than cites it.
   */
  function readRunningReports(text, L, pairs, para, story) {
    const out = [];
    L.forEach((lx, y) => {
      if (lx.type !== 'report' || !lx.year || pairs.some(([o, c]) => o < y && y < c)) return;
      const j = back(L, y - 1);
      if (!(j >= 0 && L[j].type === 'w' && L[j].s === 'SKB')) return;
      const line = text.slice(...lineAround(text, L[j].a, lx.b));
      if (line.trim().length < lx.b - L[j].a + 12) return;
      out.push({
        para, story, kind: 'narrative', start: lx.a, end: lx.b, text: lx.s, authorStart: L[j].a,
        refs: [makeRef({ authors: ['SKB'], aliases: [''], initials: [''], report: lx.key, year: lx.year, yearKey: lx.year, suppressAuthor: true, span: [lx.a, lx.b] })],
        problem: null,
      });
    });
    return out;
  }

  /** "[3]", "[1, 4–6]", "[3, p. 12; 7]": numbers in the brackets of a style. */
  function readNumbered(text, L, para, story, style = 'square') {
    const [open, close] = style === 'round' ? ['(', ')'] : ['[', ']'];
    const out = [];
    for (let i = 0; i < L.length; i++) {
      if (!isPunct(L[i], open)) continue;
      const nums = [];
      let k = i + 1;
      let ok = false;
      for (;;) {
        k = ahead(L, k);
        const t = L[k];
        if (!t || !/^\d{1,4}$/u.test(t.s)) break;
        const a = Number(t.s);
        const at = k;
        k = ahead(L, k + 1);
        if (L[k] && L[k].type === 'p' && /[-–—‐]/u.test(L[k].s)) {
          k = ahead(L, k + 1);
          const u = L[k];
          if (!u || !/^\d{1,4}$/u.test(u.s) || Number(u.s) < a || Number(u.s) - a > 300) break;
          for (let v = a; v <= Number(u.s); v++) nums.push({ num: v, span: [t.a, u.b] }); // each number of "4–6" stands there
          k = ahead(L, k + 1);
        } else {
          // Only a locator that says what it is: "[3, 12]" is two works.
          const said = isPunct(L[k], ',') || isPunct(L[k], ':') ? L[ahead(L, k + 1)] : null;
          const loc = said && (said.type === 'w' || isPunct(said, '§')) ? locatorAfter(text, L, at, L.length) : null;
          if (loc) k = ahead(L, loc.end + 1);
          nums.push(Object.assign({ num: a, span: [t.a, loc ? L[loc.end].b : t.b] }, loc ? { locator: loc.value, locatorLabel: loc.label } : null));
        }
        if (isPunct(L[k], close)) { ok = true; break; }
        if (!isPunct(L[k], ',') && !isPunct(L[k], ';')) break;
        k++;
      }
      if (!ok || !nums.length || nums.some(({ num }) => num < 1)) continue;
      const last = out[out.length - 1];
      // "[1]–[3]" is "[1–3]"
      const from = last && /^\s?[-‐‑–—]\s?$/u.test(text.slice(last.end, L[i].a)) ? last.refs[last.refs.length - 1] : null;
      if (from && !from.locator && nums[0].num > from.num && nums[0].num - from.num <= 300) {
        const span = [from.span[0], nums[0].span[1]];
        const among = Array.from({ length: nums[0].num - from.num - 1 }, (_, n) => ({ num: from.num + n + 1, span }));
        const before = last.refs.map((r) => ({ num: r.num, span: r.span, locator: r.locator, locatorLabel: r.locatorLabel }));
        out[out.length - 1] = numberedGroup(text, para, story, style, last.start, L[k].b, [...before, ...among, ...nums]);
      } else out.push(numberedGroup(text, para, story, style, L[i].a, L[k].b, nums));
      i = k;
    }
    return out;
  }

  const numberedGroup = (text, para, story, style, start, end, nums, doubt = '') => ({
    para, story, kind: 'numbered', style, start, end, text: text.slice(start, end), authorStart: start, refs: nums.map((n) => makeRef(n)), problem: null, doubt,
  });

  /**
   * The numbers that cite in `style`, 'raised' or 'round', as a function of
   * a paragraph for findInParagraph; none at all in 'none'. `last` gives the
   * highest number of the list that a paragraph's citations belong to.
   */
  function citingNumbers(style, paras, skip, last) {
    if (style === 'raised') {
      const marks = ZFNumbers.raised(paras, { skip, last });
      return (text, L, para, story) => (marks.get(para) || []).map((m) => numberedGroup(text, para, story, style, m.start, m.end, m.nums.map(([num, span]) => ({ num, span })), m.why));
    }
    if (style !== 'round') return () => [];
    return (text, L, para, story) => {
      if (Number.isInteger(paras[para].level)) return [];
      const marks = readNumbered(text, L, para, story, style).map((group) => ({ group, start: group.start, end: group.end, nums: group.refs.map((r) => [r.num, r.span]) }));
      return ZFNumbers.round(text, marks, { cell: !!paras[para].cell, last: last(para) }).map((m) => Object.assign(m.group, { doubt: m.why }));
    };
  }

  /* ---------------------------------------------------------------------
     Reference list entries
     --------------------------------------------------------------------- */

  const ENTRY_NUMBER_RE = /^\s*(?:\[(\d{1,4})\]|(\d{1,4})[.)])\s+/u;
  const LEAD_REPORT_RE = new RegExp(`^\\s*SKB[\\s-]*(?:${SKB_SERIES.join('|')})[-‐‑‒–— ]?\\d{2}[-‐‑‒–—]\\d{1,4}[a-z]?(?![\\p{L}\\p{N}])`, 'u');

  /** An entry's number -- "[12]", "12.", "12)" -- and the text after it. */
  function entryNumber(text) {
    const m = ENTRY_NUMBER_RE.exec(text);
    return m ? { num: Number(m[1] || m[2]), body: text.slice(m[0].length) } : { num: null, body: text };
  }

  /**
   * An entry of a reference list -- number, authors, year -- or null when
   * the paragraph does not begin like one. The authors must come first, as
   * names, initials, particles and joining words only: that is what tells
   * "Smith J, 2020. Title." from "The results (Smith, 2020) show".
   * `number` is the one Word gives the paragraph, for an entry that has
   * none in its text, and `known` are organisations (organisationIndex).
   */
  function readEntry(text, number = null, known = null) {
    const own = entryNumber(text);
    const [num, body] = [own.num === null && Number.isInteger(number) ? number : own.num, own.body];
    if (body.trim().length < 12 || body.length > 3000) return null;
    // The report's own number comes after its title ("... SKB TR-11-01,
    // Svensk Kärnbränslehantering AB."), so the last one is taken: one in
    // the title is a report the work is about.
    const report = reportsIn(body, true).pop() || '';
    const base = { num, authors: [], etAl: false, given: '', year: '', letter: '', yearKey: '', report, designation: '', abbrev: '', text: text.trim() };
    // "SKBdoc 1175208 ver 5.0. Title."
    const skbdoc = /^\s*SKBdoc\s+(\d{5,8})/u.exec(body);
    if (skbdoc) return Object.assign(base, { report: `SKBdoc ${skbdoc[1]}` });
    // "SKB TR-11-01. Title.", entered under its number
    const lead = LEAD_REPORT_RE.exec(body);
    if (lead) {
      const key = reportsIn(lead[0])[0];
      return Object.assign(base, { authors: ['SKB'], report: key, year: reportYear(key.split('-')[1]), yearKey: reportYear(key.split('-')[1]) });
    }
    const numberedOnly = num !== null ? base : null;
    const L = lexemes(body.slice(0, 2000)); // "Gosling S, Müller Schmied H, ..." can have forty authors
    let yi = L.findIndex((lx) => lx.type === 'year');
    if (yi < 0) return numberedOnly;
    let authors = authorsUpTo(L, yi, known);
    const etal = L.findIndex((lx) => lx.type === 'etal');
    if (num !== null) {
      const first = givenFirst(body);
      if (first) return Object.assign(base, first, yearFields(L[yearOfWork(L)]));
      // "12. Smith J, Jones A. Title. Journal. 2020;12:3": in a numbered
      // list the year may come last, one of the title before it, and the
      // authors end at a full stop.
      const stop = L.findIndex((lx, i) => (i > 0 && isPunct(lx, '.') && isSpace(L[i + 1]) && L[i - 1].type === 'w' && /^\p{Lu}{1,3}$/u.test(L[i - 1].s)) || (etal >= 0 && i === etal + 1));
      const ofTitle = (lx) => lx.type === 'w' && !UPPER.test(lx.s) && !CONNECTORS.has(lx.s) && !PARTICLES.has(lx.s);
      if (!authors || (stop > 0 && L.slice(stop + 1, yi).some(ofTitle))) {
        authors = (stop > 0 && authorsUpTo(L, stop, known)) || authors;
        yi = yearOfWork(L);
      }
    }
    if (!authors || (!authors.length && num === null)) return numberedOnly;
    // What stands between the first surname and the next comma, or the one
    // after it: "Lloyd, Ray D.," and "Höglund L O,".
    const whose = authors.length ? body.indexOf(authors[0]) : -1;
    const at = whose < 0 ? body.length : whose + authors[0].length;
    const given = /^\s*,?\s+([\p{L}.\s‐-]{1,30}?)\s*[,;&(]/u.exec(body.slice(at, at + 60));
    const entry = Object.assign(base, { authors, etAl: etal >= 0 && etal < yi, given: given ? tidy(given[1]) : '' }, yearFields(L[yi]));
    // "SSMFS 2008:21. Title."
    const dn = authors.length === 1 ? designationNumber(L, yi) : null;
    if (dn && isDesignationPrefix(authors[0])) entry.designation = `${authors[0]} ${dn.value}`;
    return entry;
  }

  /*
   * "J. Smith, A. B. Jones, and C. van der Berg, Title ...": initials in
   * front, as the numbered lists of Science, the IEEE and Elsevier begin.
   * What has a full stop after it is no name: "J. Chem. Phys."
   */
  const GIVEN_FIRST = new RegExp(`((?:\\p{Lu}\\p{Ll}?\\.[\\s\\-‐]*){1,4})((?:(?:${[...PARTICLES].join('|')})\\s+)*\\p{Lu}[\\p{L}\\p{M}'’\\-‐‑]+)(?=\\s*(?:[,;:(“"]|and\\s|&|och\\s|und\\s|et\\s+al))`, 'uy');
  const NEXT_NAME = /,?\s*(?:and|&|och|und)\s+|,\s*/uy;
  function givenFirst(body) {
    const authors = [];
    let given = '';
    let at = body.search(/\S/u);
    for (let more = true; more;) {
      GIVEN_FIRST.lastIndex = at;
      const m = GIVEN_FIRST.exec(body);
      if (!m) break;
      authors.push(tidy(m[2]));
      given = given || tidy(m[1]);
      NEXT_NAME.lastIndex = at = GIVEN_FIRST.lastIndex;
      more = NEXT_NAME.test(body);
      if (more) at = NEXT_NAME.lastIndex;
    }
    return authors.length ? { authors, given, etAl: /^[\s,]*et\s+al\b/u.test(body.slice(at)) } : null;
  }

  /** The year of an entry that has it last: the one in brackets or before
      ";12:3", else the last one that is not of an address or of the day it
      was read, nor one of the pages 1901–1910. */
  function yearOfWork(L) {
    const years = L.flatMap((lx, i) => (lx.type === 'year' ? [i] : []));
    const told = years.find((i) => (isPunct(L[i - 1], '(') && isPunct(L[i + 1], ')')) || isPunct(L[i + 1], ';') || isMonth(L[i + 2]));
    if (told !== undefined) return told;
    const away = L.findIndex((lx) => lx.type === 'w' && /^(?:https?|doi|accessed|available|retrieved|hämtad)$/iu.test(lx.s));
    const between = (lx) => isPunct(lx, ':') || (!!lx && DASH.test(lx.s));
    const plain = years.filter((i) => (away < 0 || i < away) && !between(L[i - 1]) && !between(L[i + 1]));
    return plain.length ? plain[plain.length - 1] : years[0];
  }

  /*
   * An author list ends in a surname and initials -- "Andolfsson T",
   * "Höglund L O", "Johannesson L-E" -- and an abbreviated name does not:
   * "Post-closure safety report", "Data report". Both are written "<name>,
   * <year>.", and only this tells them apart.
   */
  const AUTHOR_LIST_END = /\p{L}{2,}\s+\p{Lu}(?:[-‐‑]\p{Lu})?(?:\s+\p{Lu}(?:[-‐‑]\p{Lu})?){0,3}$/u;

  /** "Data report, 2010. Data report for the safety assessment SR-Site.
      SKB TR-10-52, ..." under "References with abbreviated names". */
  function readAbbreviatedEntry(text) {
    const { num, body } = entryNumber(text);
    const m = /^\s*(.+?)\s*,\s*((?:1[6-9]|20)\d{2})([a-z]?)\s*\./u.exec(body);
    if (!m || m[1].length > 120 || AUTHOR_LIST_END.test(m[1]) || /[()]/u.test(m[1])) return null;
    return {
      num, authors: [], year: m[2], letter: m[3], yearKey: m[2],
      report: reportsIn(body, true).pop() || '', designation: '', abbrev: tidy(m[1]), text: text.trim(),
    };
  }

  /** Whether a word of NOT_NAMES at the start of an entry is its author, for
      the initials after it, "He Y, 2019", "In, J., 2017", but not "Table A,
      2019"; for the likelier ones also before a given name, "May, Robert
      M., 1973", or a year, "Andra, 2005". */
  function beginsEntry(L, i) {
    const s = L[i].s;
    const [month, too] = [MONTHS_TOO.has(s), NAMES_TOO.has(s)];
    let k = ahead(L, i + 1);
    const comma = isPunct(L[k], ',');
    if (comma) k = ahead(L, k + 1);
    const w = L[k];
    if (!w) return false;
    if (w.type === 'w' && INITIALS.test(w.s)) return !PARTS.has(s) || (comma && isPunct(L[k + 1], '.'));
    if (!comma || !(month || too)) return false;
    return (w.type === 'w' && UPPER.test(w.s) && !NOT_NAMES.has(w.s)) || (too && w.type === 'year');
  }

  /** The names in lexemes [0, end) of an entry, or null if anything but
      names, initials, particles and joining words is there. */
  function authorsUpTo(L, end, known) {
    const authors = [];
    let joints = []; // what stands before each but the first
    let current = [];
    let words = 0;
    let initials = 0;
    let joint = ',';
    const flush = () => {
      if (current.length) { if (authors.length) joints.push(joint); authors.push(current.join(' ')); joint = ','; }
      current = [];
    };
    const organisations = new Map(); // first lexeme -> { end, name }
    for (let j = end - 1; j >= 0; j--) {
      const org = L[j].type === 'w' ? organisationAt(L, j, -1, known, false) : null;
      if (org) { organisations.set(org.start, { end: j, name: org.name }); j = org.start; }
    }
    for (let i = 0; i < end; i++) {
      const lx = L[i];
      const org = organisations.get(i);
      if (org && !current.length) {
        current = [org.name];
        i = org.end;
        const k = ahead(L, i + 1);
        if (isPunct(L[k], '(') && L[k + 1] && isAcronym(L[k + 1].s) && isPunct(L[k + 2], ')')) i = k + 2; // "... (SSI)"
        continue;
      }
      if (lx.type === 's') continue;
      if (lx.type === 'etal') { flush(); continue; }
      if (lx.type === 'report') return null;
      if (lx.type === 'p') {
        const next = L[i + 1];
        if (',;&.'.includes(lx.s)) { flush(); if (lx.s === '&') joint = '&'; }
        else if (DASH.test(lx.s) && isPunct(L[i - 1], '.') && next && INITIALS.test(next.s)) continue; // "L.-G."
        else if (lx.s === '/' && current.length && isNameWord(next)) { // "OECD/NEA" is one name, "Smith/Jones" two
          if (isAcronym(L[i - 1].s) || isAcronym(next.s)) { current.push(`${current.pop()}/${next.s}`); i++; } else flush();
        } else if (/^['’‘]$/u.test(lx.s) && next && next.s === 't' && isSpace(L[i + 2])) { current.push(`${lx.s}t`); i++; } // "’t Hooft G"
        else if (!'()[]:'.includes(lx.s)) return null;
        continue;
      }
      if (lx.type === 'n' || ++words > 300) return null;
      const s = lx.s;
      if (CONNECTORS.has(s)) { flush(); joint = s; continue; }
      if (EDITOR_MARK.test(s)) continue;
      // "U.S. Geological Survey", "St. John W"
      if (s === 'U' && !current.length && isPunct(L[i + 1], '.') && L[i + 2] && /^[SKN]$/u.test(L[i + 2].s) && isPunct(L[i + 3], '.') && isNameWord(L[ahead(L, i + 4)])) {
        current.push(`U.${L[i + 2].s}.`, L[ahead(L, i + 4)].s);
        i = ahead(L, i + 4);
        continue;
      }
      if (/^Ste?$/u.test(s) && isPunct(L[i + 1], '.')) { current.push(`${s}.`); i++; continue; }
      if (INITIALS.test(s) || (/^\p{Lu}{2,3}$/u.test(s) && current.length)) { initials++; continue; }
      if (PARTICLES.has(s)) { current.push(s); continue; }
      if (NAME_JOINERS.has(s) && current.length) { current.push(s); continue; }
      if (!authors.length && !current.length && NOT_NAMES.has(s) && beginsEntry(L, i)) { current.push(s); continue; }
      // "La Pointe P R": a word that begins sentences, but a particle here
      const particle = PARTICLES.has(s.toLowerCase()) && isSpace(L[i + 1]) && L[i + 2] && L[i + 2].type === 'w' && UPPER.test(L[i + 2].s) && !INITIALS.test(L[i + 2].s);
      if (isCapital(s) && (particle || !(authors.length === 0 && current.length === 0 && NOT_NAMES.has(s)))) { current.push(apart(s)); continue; }
      return null;
    }
    flush();
    const whole = initials ? '' : oneOrganisation(authors, joints);
    return whole ? [whole] : authors;
  }

  function normaliseHeading(text) {
    return text.trim().toLowerCase()
      .replace(/^(?:\d+(?:\.\d+)*|[a-z](?:\.\d+)*|[ivx]+)\.?\s+/u, '')
      .replace(/[:.]$/u, '').trim();
  }

  const isListHeading = (text) => text.length < 60 && LIST_HEADINGS.has(normaliseHeading(text));

  /** 'abbreviated' or 'other' for the heading of either part of SKB's list, else ''. */
  function partHeading(text) {
    if (text.length >= 60) return '';
    const h = normaliseHeading(text);
    return ABBREVIATED_HEADINGS.has(h) ? 'abbreviated' : OTHER_HEADINGS.has(h) ? 'other' : '';
  }

  /*
   * A line that carries on the entry before it, where a list was broken
   * into lines: the entry has not come to its full stop, or the line is
   * the report number and its publisher alone, "SKB R-08-95, Svensk
   * Kärnbränslehantering AB.", which on its own would read as an entry
   * under its number.
   */
  const UNFINISHED = /[^\s.)\]”"»]\s*$/u;
  const NUMBER_THEN_NAME = new RegExp(`${LEAD_REPORT_RE.source}\\s*,\\s*\\p{L}`, 'u');
  function carriesOn(entry, text, own) {
    if (own) return NUMBER_THEN_NAME.test(text) && !entry.report;
    return UNFINISHED.test(entry.text) && !/https?:\S+\s*$/u.test(entry.text);
  }

  /**
   * The reference lists, as body paragraph indexes { start, end, entries },
   * in the order they stand. `levels` are outline levels (0 for Heading 1)
   * where the document has them, `numbers` the numbers Word gives the
   * paragraphs of a numbered list.
   *
   * Every heading of a list with entries under it begins one: a report's
   * own, and those of its appendices. When none has three entries, a
   * shorter list is taken where it is all there is under its heading. With
   * no heading at all, the longest dense run of entries is the list.
   */
  function findReferenceLists(texts, levels = [], numbers = [], known = null) {
    const n = texts.length;
    let abbreviated = false;
    const inPart = texts.map((t) => {
      const part = partHeading(t);
      if (part) abbreviated = part === 'abbreviated';
      return part ? null : abbreviated;
    });
    /** Paragraph i as an entry; with the number Word gives it, in a list. */
    const read = (i, number) => (inPart[i] === null || !texts[i].trim() ? null
      : (inPart[i] && readAbbreviatedEntry(texts[i])) || readEntry(texts[i], number, known));
    const typed = texts.map((t, i) => read(i));
    const entryAt = (i) => ((typed[i] && typed[i].num !== null) || !Number.isInteger(numbers[i]) || Number.isInteger(levels[i]) ? typed[i] : read(i, numbers[i]));
    const nonEmpty = (i) => texts[i].trim().length > 0;
    const isEntry = (e) => !!e && (e.authors.length > 0 || e.num !== null || !!e.abbrev || !!e.report);
    // Not merely a numbered paragraph.
    const isWork = (e) => !!e && ((e.authors.length > 0 && !!e.yearKey) || !!e.abbrev || !!e.report);

    /** Past the last entry of a run that tolerates `gap` other paragraphs in a row. */
    function endOfRun(from, gap, at, stop = n) {
      let last = from - 1;
      let other = 0;
      for (let i = from; i < stop; i++) {
        if (isEntry(at(i))) { last = i; other = 0; } else if (nonEmpty(i) && ++other > gap) break;
      }
      return last + 1;
    }

    /** What stands under a heading: where its section ends, how many of the
        next fifteen paragraphs are entries, and works, and how many there are. */
    function under(h) {
      const own = Number.isInteger(levels[h]) ? levels[h] : null;
      let section = n;
      if (own !== null) for (let i = h + 1; i < n && section === n; i++) if (Number.isInteger(levels[i]) && levels[i] <= own && !partHeading(texts[i])) section = i;
      const seen = { start: h, section, own, entries: 0, works: 0, paragraphs: 0, first: false };
      for (let i = h + 1; i < section && seen.paragraphs < 15; i++) {
        if (!nonEmpty(i)) continue;
        const e = entryAt(i);
        if (isEntry(e)) seen.entries++;
        if (isWork(e)) { seen.works++; if (!seen.paragraphs) seen.first = true; }
        seen.paragraphs++;
      }
      // Up to the next heading of its level, unless what follows the last
      // entry is an appendix whose headings are of other levels.
      seen.end = endOfRun(h + 1, own !== null ? 40 : 6, entryAt, section);
      if (own !== null && section - seen.end <= 40) seen.end = section;
      return seen;
    }

    let found = [];
    // The headings of lists; failing them, that of SKB's abbreviated
    // names, which may stand without one.
    for (const isHeading of [isListHeading, (t) => partHeading(t) === 'abbreviated']) {
      if (found.length) break;
      const all = [];
      for (let h = 0; h < n; h++) if (isHeading(texts[h])) all.push(under(h));
      const full = all.filter((u) => u.entries >= 3);
      // The longest is the document's; another only when it is a list of
      // works and not a chapter of that name with numbered paragraphs.
      const size = (u) => { let k = 0; for (let i = u.start; i < u.end; i++) if (isEntry(entryAt(i))) k++; return k; };
      const main = full.reduce((best, u) => (best && size(best) > size(u) ? best : u), null);
      found = full.filter((u) => u === main || (u.works >= 3 && 2 * u.works >= u.paragraphs));
      if (!found.length) {
        const short = all.filter((u) => u.works && 2 * u.works >= u.paragraphs && (u.own !== null || u.first)).pop();
        if (short) found = [short];
      }
      // A list within another's section is part of it.
      found = found.filter((u, k) => !found.slice(0, k).some((v) => u.start < v.end));
    }
    if (!found.length) {
      // No heading: the longest run of entries, if it is long, dense, and
      // not at the start of the document.
      let best = null;
      const at = (i) => typed[i];
      for (let i = 0; i < n; i++) {
        if (!isEntry(typed[i])) continue;
        const e = endOfRun(i, 6, at);
        let count = 0;
        let other = 0;
        for (let k = i; k < e; k++) { if (isEntry(typed[k])) count++; else if (nonEmpty(k)) other++; }
        if (!best || count > best.count) best = { start: i, end: e, count, other };
        i = e - 1;
      }
      if (best && best.count >= 6 && best.count >= 3 * best.other && best.start >= 0.3 * n) found = [best];
    }

    return found.map(({ start, end }) => {
      const entries = [];
      let open = -1; // the last paragraph of the entry that may go on
      for (let i = start; i < end; i++) {
        if (!nonEmpty(i)) continue;
        const e = entryAt(i);
        const last = entries[entries.length - 1];
        const heads = inPart[i] === null || Number.isInteger(levels[i]) || isListHeading(texts[i]);
        if (last && open === i - 1 && !heads && carriesOn(last, texts[i], isEntry(e))) {
          const text = tidy(`${last.text} ${texts[i]}`);
          const whole = (last.abbrev && readAbbreviatedEntry(text)) || readEntry(text, last.num, known);
          if (whole) { Object.assign(last, whole, { index: last.index }); open = i; continue; }
        }
        if (isEntry(e)) { entries.push(Object.assign({ index: i }, e)); open = i; }
      }
      return { start, end, entries };
    });
  }

  /* ---------------------------------------------------------------------
     The user's list of abbreviated names
     --------------------------------------------------------------------- */

  // A Zotero item key, alone or at the end of the item's URI or link:
  // "ABCD2345", "http://zotero.org/groups/777/items/ABCD2345",
  // "zotero://select/library/items/ABCD2345".
  const ITEM_KEY_RE = /^(?:(?:\S*?\/)?(?:((?:users|groups)\/\d+)\/)?items\/)?([A-Z0-9]{8})$/u;

  /**
   * What a name in the list refers to, from what is written after it: an
   * SKB report number ("SKB TR-10-52", "SKBdoc 1175208"), a designation
   * ("SSMFS 2008:37"), a Zotero item key or URI, an author and year ("SKB
   * 2010", "Smith et al. 2020a"), or else words that the item's creators,
   * year, title or number must all contain.
   */
  function nameTarget(reference) {
    const text = tidy(reference);
    const report = reportsIn(text)[0];
    // "SKB TR-12-01" is SKB's alone; "TR-12-01" may be anyone's.
    if (report) return { kind: 'report', report, skb: reportsIn(text, true)[0] === report, text };
    if (DESIGNATION_RE.test(text)) return { kind: 'designation', designation: text, text };
    const key = ITEM_KEY_RE.exec(text);
    if (key) return { kind: 'key', key: key[2], library: key[1] || '', text };
    const gs = findInParagraph(`(${text})`);
    const r = gs.length === 1 && !gs[0].problem && gs[0].refs.length === 1 ? gs[0].refs[0] : null;
    if (r && r.authors.length && r.yearKey && !r.prefix && !r.suffix && !r.locator && !r.report && !r.designation) {
      return {
        kind: 'author', authors: r.authors, aliases: r.aliases, initials: r.initials, etAl: r.etAl,
        year: r.year, letter: r.letter, yearKey: r.yearKey, text,
      };
    }
    return { kind: 'words', text };
  }

  /** The title of a reference-list entry: what follows "Name, 2010." up to the next full stop. */
  function entryTitle(text) {
    const m = /^\s*(?:\[\d{1,4}\]\s*|\d{1,4}[.)]\s+)?.+?,\s*(?:1[6-9]|20)\d{2}[a-z]?\s*\.\s*(.*)$/u.exec(text);
    if (!m) return '';
    const stop = m[1].search(/\.(?:\s|$)/u);
    return (stop < 0 ? m[1] : m[1].slice(0, stop)).trim();
  }

  /** What an entry under "References with abbreviated names" refers to:
      its report number, or else its title and year. */
  function entryReference(entry) {
    if (entry.report) return entry.report.startsWith('SKBdoc') ? entry.report : `SKB ${entry.report}`;
    const title = entryTitle(entry.text);
    return title ? tidy(`${title} ${entry.year}`) : '';
  }

  /** The line of the list for such an entry, "Data report: SKB TR-10-52",
      or '' when it gives nothing to find the work by. */
  function nameLine(entry) {
    const reference = entryReference(entry);
    return reference ? `${entry.abbrev}: ${reference}` : '';
  }

  const QUOTES_AROUND = /^["“”'‘’*]+|["“”'‘’*]+$/gu;
  const YEAR_AFTER = /,\s*(?:1[6-9]|20)\d{2}[a-z]?$/u;

  /**
   * The user's list: one name per line as it stands in the text, a colon
   * or a tab, and what it refers to -- "Data report: SKB TR-10-52". An
   * entry pasted from "References with abbreviated names" ("Data report,
   * 2010. Title. SKB TR-10-52, ...") does as well. A line that starts with
   * # is a note. Returns { names: [{ name, target, line }], problems:
   * [{ line, reason }] }.
   */
  function readNameList(text) {
    const names = [];
    const problems = [];
    const seen = new Set();
    String(text || '').split(/\r\n?|\n/u).forEach((raw, k) => {
      const line = raw.trim();
      if (!line || line.startsWith('#')) return;
      const problem = (reason) => problems.push({ line: k + 1, reason });
      let name;
      let reference;
      const tab = line.indexOf('\t');
      const entry = tab < 0 ? readAbbreviatedEntry(line) : null;
      if (tab >= 0) {
        [name, reference] = [line.slice(0, tab), line.slice(tab + 1)];
      } else if (entry && !entry.abbrev.includes(':')) {
        [name, reference] = [entry.abbrev, entryReference(entry)];
      } else {
        const sep = /:\s/u.exec(line) || /:/u.exec(line);
        if (!sep) { problem('there is no colon between the name and what it refers to'); return; }
        [name, reference] = [line.slice(0, sep.index), line.slice(sep.index + sep[0].length)];
      }
      name = tidy(tidy(name).replace(YEAR_AFTER, '').replace(QUOTES_AROUND, ''));
      reference = tidy(reference);
      if (!/\p{L}/u.test(name)) { problem('the name has no letters'); return; }
      if (!reference) { problem(`nothing is given for “${name}” to refer to`); return; }
      if (seen.has(fold(name))) { problem(`“${name}” is listed twice; the first is used`); return; }
      seen.add(fold(name));
      names.push({ name, target: nameTarget(reference), line: k + 1 });
    });
    return { names, problems };
  }

  /* ---------------------------------------------------------------------
     A whole document
     --------------------------------------------------------------------- */

  /** Entries are found by the first word of the first author and the year. */
  const entryKeys = (name, yearKey) => forms(name).map((s) => `${s.split(' ')[0]}|${yearKey}`);
  /** ... of a reference that gives two years, by either: the later first. */
  const yearsOf = (ref) => [ref.yearKey, ref.also].filter(Boolean);

  /** One decision covers every citation with the same key: first three
      authors -- all of them where that is not enough (ref.allNames) --, the
      first one's initials where they are given, et al., year and letter --
      or the number, or a listed name, whatever year is given with it. An
      author named beside an SKB report's number is part of it, "~sandell":
      of a number that is a slip, another work is meant than by the number
      alone. Where a second reference list makes another work of it
      (ref.list), "@2" is put after it. */
  function refKey(ref) {
    return `${workKey(ref)}${ref.list ? `@${ref.list + 1}` : ''}`;
  }
  function workKey(ref) {
    if (ref.num !== null) return `#${ref.num}`;
    if (ref.target) return `n|${fold(ref.abbrev)}`;
    if (ref.abbrev) return `a|${fold(ref.abbrev)}|${ref.yearKey}${ref.letter}`;
    if (ref.designation) return `d|${designationKey(ref.designation)}`;
    if (ref.report) return `r|${ref.report}${ref.dated && ref.authors[0] !== 'SKB' ? `~${fold(ref.authors[0])}` : ''}`;
    const given = squashGiven(ref.given || (ref.initials && ref.initials[0]));
    return `${(ref.allNames ? ref.authors : ref.authors.slice(0, 3)).map(fold).join('+')}${given ? `~${given}` : ''}${ref.etAl ? '+etal' : ''}|${ref.yearKey}${ref.letter}`;
  }

  /** "Smith & Jones 2020", "Smith et al. 2020a", "Smith, Jones et al. 2020",
      "[3]", "SKB TR-11-01", "SSMFS 2008:37", "Data report"; `full`, with
      what tells it from another of that name: "Vallery C 2001", "[3] (list 2)". */
  function refLabel(ref, full) {
    if (full && ref.list) return `${refLabel(Object.assign({}, ref, { list: 0 }), full)} (list ${ref.list + 1})`;
    if (ref.num !== null) return `[${ref.num}]`;
    if (ref.abbrev) return ref.year ? `${ref.abbrev} ${ref.year}${ref.letter}` : ref.abbrev;
    if (ref.designation) return ref.designation;
    if (ref.report) return ref.report.startsWith('SKBdoc') ? ref.report : `${ref.authors[0] || 'SKB'} ${ref.report}`;
    const a = full && ref.authors.length ? [[ref.given, ref.authors[0], ref.initials[0]].filter(Boolean).join(' '), ...ref.authors.slice(1)] : ref.authors;
    let who = a[0] || '?';
    if (ref.etAl) who = `${a.join(', ')} et al.`;
    else if (a.length === 2) who = `${a[0]} & ${a[1]}`;
    else if (a.length > 2) who = `${a.slice(0, -1).join(', ')} & ${a[a.length - 1]}`;
    const year = ref.also ? `${ref.also}/${ref.year}` : ref.year || ref.yearKey;
    return `${who} ${year}${ref.letter && !/\d$/u.test(year) ? '-' : ''}${ref.letter}`; // "2020a", "n.d.-a"

  }

  /** A pattern finding an abbreviated name in text, as a whole phrase,
      whatever its case and whichever hyphen it is written with. */
  function abbreviationPattern(name) {
    const words = name.split(/\s+/u).map((w) => w.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&').replace(/[-‐‑]/gu, '[-‐‑]'));
    return new RegExp(`(?<![\\p{L}\\p{N}])${words.join('\\s+')}(?![\\p{L}\\p{N}])`, 'giu');
  }

  /** A reference list as parseDocument uses it: its place as indexes into
      the document's paragraphs, and its entries by what cites them. */
  function indexedList(found, bodyIdx) {
    const entries = found.entries.map((e) => Object.assign({}, e, { para: bodyIdx[e.index] }));
    const [byKey, byNum, byReport, byDesignation, byAbbrev] = [new Map(), new Map(), new Map(), new Map(), new Map()]; // byKey: all of them
    const first = (map, key, e) => { if (key && !map.has(key)) map.set(key, e); };
    for (const e of entries) {
      if (e.num !== null) first(byNum, e.num, e);
      first(byReport, e.report, e);
      if (e.designation) first(byDesignation, designationKey(e.designation), e);
      if (e.abbrev) first(byAbbrev, fold(e.abbrev), e);
      if (!e.authors.length || !e.yearKey) continue;
      for (const key of new Set([...entryKeys(e.authors[0], e.yearKey + e.letter), ...entryKeys(e.authors[0], e.yearKey)])) byKey.set(key, [...(byKey.get(key) || []), e]);
    }
    return {
      start: bodyIdx[found.start], end: found.end < bodyIdx.length ? bodyIdx[found.end] : null,
      entries, byKey, byNum, byReport, byDesignation, byAbbrev, lastNumber: Math.max(0, ...byNum.keys()),
    };
  }

  /** "R. D." and "R.D." are the same initials. */
  const squashGiven = (s) => fold(s).replace(/ /gu, '');

  /**
   * How well an entry's authors are the cited ones, or -1 when they are
   * others: "Smith & Jones 2020" is not an entry of Smith's alone, nor
   * "Smith et al. 2020", and "R. Smith" is not J. Smith. Names before "et
   * al." are there to tell two works apart: "Smith, Jones, et al. 2020" is
   * not Smith, Berg and Lund. A work cited by one name may be an entry of
   * several, but one of that author's alone is the better.
   */
  function authorsAgree(ref, entry) {
    const near = (a, b) => alike(a, b);
    if (near(ref.authors[0], entry.authors[0]) < 0.85) return -1;
    const count = entry.authors.length;
    let agree = sameName(ref.authors[0], entry.authors[0]) ? 1 : 0;
    const given = squashGiven(ref.given || ref.initials[0]);
    if (given && entry.given) {
      const own = squashGiven(entry.given);
      if (given[0] !== own[0]) return -1;
      if (given === own) agree += 4;
    }
    const named = ref.authors.length;
    for (let k = 1; k < Math.min(count, named); k++) if (near(ref.authors[k], entry.authors[k]) < 0.85) return -1;
    if (ref.etAl) return count > Math.max(2, named) || entry.etAl ? agree + 2 : count > 1 && count >= named ? agree : -1;
    if (named === 1) return agree + (count === 1 && !entry.etAl ? 2 : 0);
    if (count < 2) return entry.etAl ? agree : -1;
    return agree + (count === named ? 2 : 0);
  }

  /** Whether two entries are one work entered twice. */
  function sameEntry(a, b) {
    if (a.report && b.report) return a.report === b.report;
    if (a.letter !== b.letter) return false;
    const after = (e) => new Set(fold(e.text.slice(e.text.indexOf(e.year) + 4)).split(' ').filter((w) => w.length > 2));
    const [x, y] = [after(a), after(b)];
    let both = 0;
    for (const w of x) if (y.has(w)) both++;
    return both >= 0.8 * Math.min(x.size, y.size);
  }

  /** The entries of list `l` that `ref` may point to: one as a rule, several
      when they fit it equally well and are different works, or none. */
  function entriesIn(l, ref) {
    const one = (e) => (e ? [e] : []);
    if (ref.num !== null) return one(l.byNum.get(ref.num));
    if (ref.abbrev) return one(l.byAbbrev.get(fold(ref.abbrev)));
    // A designation has its own entry or none: under "SSMFS|2008" the
    // entry would be whichever SSMFS of 2008 the list has.
    if (ref.designation) return one(l.byDesignation.get(designationKey(ref.designation)));
    if (ref.report) return one(l.byReport.get(ref.report));
    if (!ref.authors.length) return [];
    for (const key of new Set(yearsOf(ref).flatMap((y) => [...entryKeys(ref.authors[0], y + ref.letter), ...entryKeys(ref.authors[0], y)]))) {
      const rated = (l.byKey.get(key) || []).map((e) => [e, authorsAgree(ref, e)]).filter(([, agree]) => agree >= 0);
      const best = Math.max(...rated.map(([, agree]) => agree));
      const out = [];
      for (const [e, agree] of rated) if (agree === best && !out.some((o) => sameEntry(o, e))) out.push(e);
      if (out.length) return out;
    }
    return [];
  }

  /** Whether numbers in brackets cite: without a list to tell, citations
      number the works from 1 on, so most numbers up to the greatest occur.
      "[–]", the unit of what has none, holds no number. */
  function numbersCite(paras) {
    const all = new Set();
    let most = 0;
    for (const p of paras) for (const m of p.text.matchAll(/\[([\d\s,;–—‐-]+)\]/gu)) for (const [d] of m[1].matchAll(/\d+/gu)) { all.add(Number(d)); most = Math.max(most, Number(d)); }
    return all.size >= 0.3 * most;
  }

  /**
   * paras: [{ text, story, level, number, bold, fixed }] in document order;
   * story is 'body', 'footnote' or 'endnote', level the outline level of a
   * heading or null, number the one Word gives a paragraph of a numbered
   * list or null, bold and fixed as findInParagraph takes them.
   *
   * options.names: the user's list of abbreviated names, from readNameList.
   * options.aside and options.cited: the keys of what the user says is no
   * citation, and of what is one although its year is doubtful.
   *
   * Returns { groups, refs, list, lists, mentioned, aside }: group.para
   * indexes paras, ref.group indexes groups, list is the longest of the
   * reference lists, mentioned holds the entries named in running text
   * without a citation -- "the Data report", "SSMFS 2008:21" -- which are
   * not written as fields but are not uncited either, and aside what was
   * read as a citation and put aside: { ref, why, text, para, start, end },
   * why being 'user', 'date', 'name', 'future' (see lexemes), 'word' (see
   * nameWords), 'number', a number in brackets that is none of the
   * reference list's, or one of the reasons of zoterify-numbers.js. `style`
   * is the way in which numbers cite, and `besides` the ways they might:
   * for each of the others, how many of the lists' entries it would cite.
   *
   * options.numbers: the way in which they do: 'square' "[3]", 'raised',
   * 'round' "(3)" or 'none'; or 'auto', and it is found out. A document
   * whose Zotero citations are left as they are (options.coded) cites in
   * them, and what is left of it is a poor witness.
   *
   * options.library: what the library can tell of whose names stand in the
   * text, for what the reference list does not say: { organisations, knows },
   * the names of its organisations and whether it has a work by the authors
   * and of the year of a reference (see createMatcher).
   */
  function parseDocument(paras, options = {}) {
    const seen = paras.map(withoutUnseen);
    if (seen.every((p, i) => p === paras[i])) return parseSeen(paras, options);
    const parsed = parseSeen(seen, options);
    // The offsets are to be those of the texts that were given.
    const back = (i) => (seen[i].offsets ? (k) => seen[i].offsets[k] : (k) => k);
    const span = (r, at) => r && r.map(at);
    for (const g of parsed.groups) {
      const at = back(g.para);
      for (const r of g.refs) Object.assign(r, { span: span(r.span, at), at: span(r.at, at) });
      Object.assign(g, { start: at(g.start), end: at(g.end), authorStart: at(g.authorStart) });
      g.text = paras[g.para].text.slice(g.start, g.end);
    }
    for (const a of parsed.aside) Object.assign(a, { start: back(a.para)(a.start), end: back(a.para)(a.end) });
    return parsed;
  }

  /** A paragraph without the characters in it that take no room, which a word
      may have within it; with `offsets`, where each of the others stood. */
  function withoutUnseen(p) {
    if (p.text.search(UNSEEN) < 0) return p;
    const offsets = [];
    const now = []; // the offset that each had, as it is now
    for (let k = 0, n = 0; k <= p.text.length; k++) {
      now.push(n);
      if (k < p.text.length && p.text[k].search(UNSEEN) >= 0) continue;
      offsets.push(k);
      n++;
    }
    const moved = (ranges) => ranges && ranges.map(([a, b]) => [now[a], now[b]]);
    return Object.assign({}, p, { text: p.text.replace(UNSEEN, ''), bold: moved(p.bold), raised: moved(p.raised), fixed: moved(p.fixed), offsets });
  }

  function parseSeen(paras, options) {
    const read = (numbers) => parseWith(paras, Object.assign({}, options, { numbers }));
    if (options.numbers !== 'auto') return read(options.numbers || 'square');
    const square = read('square');
    const numbered = square.lists.reduce((sum, l) => sum + l.byNum.size, 0);
    const cited = new Set(square.refs.flatMap((r) => r.entries || [r.entry]).filter(Boolean)).size;
    const [most, n] = Object.entries(square.besides).reduce((a, b) => (b[1] > a[1] ? b : a), ['', 1]);
    return n > Math.max(1, cited) && (2 * n >= numbered || (!cited && !options.coded)) ? read(most) : square;
  }

  /** The body's texts to find the lists in. An entry that has its number as
      "¹Smith", "(1) Smith" or "1<tab>Smith" gets it as "1. Smith": the next
      number under the heading of a list, or where it is a work by itself. */
  function textsOfLists(body) {
    let next = 0; // under a heading of a list: the number to come
    return body.map((p) => {
      if (isListHeading(p.text)) { next = 1; return p.text; }
      const own = ZFNumbers && !Number.isInteger(p.level) && !p.cell && entryNumber(p.text).num === null ? ZFNumbers.listNumber(p) : null;
      if (!own) return p.text;
      const text = `${own.num}. ${own.rest}`;
      if (next && own.num >= next && own.num < next + 3) { next = own.num + 1; return text; }
      const e = readEntry(text);
      return e && e.authors.length && e.yearKey ? text : p.text;
    });
  }

  function parseWith(paras, options) {
    const bodyIdx = [];
    paras.forEach((p, i) => { if (p.story === 'body') bodyIdx.push(i); });
    const whole = (v) => (Number.isInteger(v) ? v : null);
    const library = options.library || null;
    const ofLibrary = library ? library.organisations : [];
    const lists = findReferenceLists(textsOfLists(bodyIdx.map((i) => paras[i])), bodyIdx.map((i) => whole(paras[i].level)), bodyIdx.map((i) => whole(paras[i].number)), organisationIndex(ofLibrary))
      .map((f) => indexedList(f, bodyIdx));
    // An entry of one author without initials may be an organisation's.
    const ofLists = lists.flatMap((l) => l.entries).filter((e) => e.authors.length === 1 && !e.given).map((e) => e.authors[0]);
    const list = lists.reduce((best, l) => (best && best.entries.length >= l.entries.length ? best : l), null);
    const skip = new Set();
    for (const l of lists) for (const i of bodyIdx) if (i >= l.start && (l.end === null || i < l.end)) skip.add(i);

    // A citation's entry is looked for in the first list after it -- an
    // appendix may have its own -- then in the longest, then in the others.
    // A number means what it means in the list it is under alone.
    const numbered = lists.filter((l) => l.byNum.size);
    const nextOf = (some, para) => some.find((l) => l.start > para) || (some.includes(list) ? list : some[some.length - 1]) || null;
    const entriesOf = (ref, para) => {
      if (ref.num !== null) { const l = nextOf(numbered, para); return l ? entriesIn(l, ref) : []; }
      for (const l of new Set([nextOf(lists, para), list, ...lists])) { const some = l ? entriesIn(l, ref) : []; if (some.length) return some; }
      return [];
    };
    const tie = (ref, para) => {
      const some = entriesOf(ref, para);
      ref.entry = some.length === 1 ? some[0] : null;
      ref.entries = some.length > 1 ? some : null;
    };
    const inAny = (get) => { for (const l of lists) { const e = get(l); if (e) return e; } return null; };

    // The names: the user's, each tied to its entry in the list when there
    // is one -- under the name, or with the report number or designation
    // it is given -- and then the lists' own.
    const longestFirst = (a, b) => b.name.length - a.name.length;
    const entryNamed = ({ name, target }) => inAny((l) => l.byAbbrev.get(fold(name))
      || (target.report && l.byReport.get(target.report))
      || (target.designation && l.byDesignation.get(designationKey(target.designation))));
    const listed = (options.names || []).map((nm) => ({ name: nm.name, target: nm.target, entry: entryNamed(nm), re: abbreviationPattern(nm.name) }))
      .sort(longestFirst);
    const given = new Map(listed.map((ab) => [fold(ab.name), ab]));
    const own = new Map();
    for (const l of lists) for (const [k, e] of l.byAbbrev) if (!given.has(k) && !own.has(k)) own.set(k, { name: e.abbrev, target: null, entry: e, re: abbreviationPattern(e.abbrev) });
    const abbrevs = [...listed, ...own.values()].sort(longestFirst);

    let bracketsCite = null; // read when first asked for
    const isOfList = (num, para) => {
      const l = nextOf(numbered, para);
      if (l) return num <= 2 * l.lastNumber + 10;
      if (lists.length) return false;
      if (bracketsCite === null) bracketsCite = numbersCite(paras);
      return bracketsCite;
    };
    // What the user says of a work holds in every list; of a number, in its own.
    const said = (which) => new Set([...(options[which] || [])].map((key) => (key.startsWith('#') ? key : key.replace(/@\d+$/u, ''))));
    const [asideKeys, citedKeys] = [said('aside'), said('cited')];
    // Who wrote what is in the lists and when, and who as its first author.
    const wrote = lists.flatMap((l) => l.entries).map((e) => e.authors.map((a) => entryKeys(a, e.yearKey)[0]));
    const [authorYears, firstYears] = [new Set(wrote.flat()), new Set(wrote.map((keys) => keys[0]))];
    const last = (para) => { const l = nextOf(numbered, para); return l ? l.lastNumber : Infinity; };
    const context = {
      abbrevs, listed, aside: [],
      numbered: options.numbers === 'square' ? null : citingNumbers(options.numbers, paras, skip, last),
      organisations: organisationIndex([...ofLibrary, ...ofLists]),
      isListed: (ref, para) => entriesOf(ref, para).length > 0,
      isAuthor: (name, yearKey, first) => entryKeys(name, yearKey).some((key) => (first ? firstYears : authorYears).has(key)),
      putAside(ref, para, bracket = [ref], doubt = '') {
        if (ref.num !== null) for (const r of bracket) r.list = Math.max(0, numbered.indexOf(nextOf(numbered, para)));
        const named = bracket.find((r) => asideKeys.has(refKey(r)));
        if (named) return { ref: named, why: 'user' }; // (by that one of them the user takes it back)
        if (bracket.some((r) => citedKeys.has(refKey(r)))) return null;
        let why = doubt;
        if (ref.num === null && ref.doubt && !entriesOf(ref, para).length) why = ref.doubt;
        if (options.numbers === 'square' && ref.num !== null && !bracket.some((r) => isOfList(r.num, para))) why = 'number';
        return why ? { ref, why } : null;
      },
    };

    const groups = [];
    const mentioned = new Set();
    paras.forEach((p, i) => {
      if (skip.has(i) || !p.text.trim()) return;
      const format = { bold: p.bold || [], fixed: p.fixed || [], heading: p.story === 'body' && Number.isInteger(p.level) };
      groups.push(...findInParagraph(p.text, i, p.story, context, format));
      if (!lists.length) return;
      for (const ab of abbrevs) if (ab.entry && p.text.search(ab.re) >= 0) mentioned.add(ab.entry);
      for (const keys of designationsIn(p.text)) for (const k of keys) { const e = inAny((l) => l.byDesignation.get(k)); if (e) mentioned.add(e); }
      for (const k of reportsIn(p.text)) { const e = inAny((l) => l.byReport.get(k)); if (e) mentioned.add(e); }
    });
    const refs = [];
    const families = []; // each reference with the further years of its authors
    groups.forEach((g, gi) => g.refs.forEach((r, ri) => {
      r.group = gi;
      r.index = ri;
      if (r.target) r.entry = (given.get(fold(r.abbrev)) || {}).entry || null;
      else tie(r, g.para);
      if (r.follows && ri) families[families.length - 1].push(r); else families.push([r]);
      refs.push(r);
    }));
    const isTied = (family) => family.some((r) => r.entry || r.entries);
    const readBy = (family, known) => {
      const g = groups[family[0].group];
      if (!family[0].target && readAnew(family, g, paras[g.para].text, (r, how) => known(r, g.para, how))) for (const r of family) tie(r, g.para);
    };
    // Whose names they are, the lists tell; then the rest of the text --
    // "Consult Petrone et al. (2020)", where it cites "Petrone et al. 2020"
    // too -- and then the library.
    if (lists.length) {
      for (const family of families) {
        if (isTied(family) && !(family[0].chain && family[0].chain.cut)) continue;
        readBy(family, (r, para, { own }) => entriesOf(r, para).some((e) => own || (e.authors.length && sameName(e.authors[0], r.authors[0]))));
      }
    }
    // (a reading that is a guess itself says nothing of another)
    const keys = new Set(refs.filter((r) => !(r.chain && r.chain.cut)).map(refKey));
    for (const family of families) if (!isTied(family)) readBy(family, (r, para, { own, less }) => !own && !less && keys.has(refKey(r)));
    // (but "US DOE 2002" is nothing by a Doe)
    if (library) for (const family of families) if (!isTied(family)) readBy(family, (r, para, { short, less }) => !less && !(short && isAcronym(r.authors[0])) && library.knows(r));
    // "SKB 2011" in an appendix with a list of its own may be another work
    // than in the report: two references, then.
    const works = new Map(); // key -> [{ entry, refs }]
    for (const r of lists.length > 1 ? refs : []) {
      if (!r.entry || r.num !== null) continue;
      const key = refKey(r);
      if (!works.has(key)) works.set(key, []);
      const same = works.get(key).find((w) => w.entry === r.entry || sameEntry(w.entry, r.entry));
      if (same) same.refs.push(r); else works.get(key).push({ entry: r.entry, refs: [r] });
    }
    for (const some of works.values()) {
      if (some.length > 1) for (const w of some) for (const r of w.refs) r.list = lists.findIndex((l) => l.entries.includes(w.entry));
    }
    // Two works by more than three authors may have the first three in common.
    const firsts = new Map();
    for (const r of refs) if (r.authors.length > 3 && r.num === null) { const key = refKey(r); firsts.set(key, [...(firsts.get(key) || []), r]); }
    for (const some of firsts.values()) if (new Set(some.map((r) => r.authors.map(fold).join('+'))).size > 1) for (const r of some) r.allNames = true;
    // Two references of one label -- two authors of one surname, one number
    // in two lists -- are told apart by what tells them apart.
    const labels = new Map();
    for (const r of refs) {
      r.key = refKey(r);
      r.label = refLabel(r);
      if (!labels.has(r.label)) labels.set(r.label, new Set());
      labels.get(r.label).add(r.key);
    }
    for (const r of refs) if (labels.get(r.label).size > 1) r.label = refLabel(r, true);
    const besides = {};
    for (const style of numbered.length ? ['square', ...(ZFNumbers ? ['raised', 'round'] : [])] : []) {
      if (style !== options.numbers) besides[style] = citedIn(style, paras, skip, (para) => nextOf(numbered, para));
    }
    return { groups, refs, list, lists, mentioned, aside: context.aside, style: options.numbers, besides };
  }

  /** How many entries the numbers written in `style` would cite; `listAt` gives the list that a paragraph's belong to. */
  function citedIn(style, paras, skip, listAt) {
    const read = style === 'square' ? readNumbered : citingNumbers(style, paras, skip, (para) => listAt(para).lastNumber);
    const any = { square: /\[\s*\d/u, round: /\(\s*\d/u, raised: /[\d⁰¹²³⁴-⁹]/u }[style];
    const cited = new Set();
    paras.forEach((p, i) => {
      if (skip.has(i) || !any.test(p.text)) return;
      for (const g of read(p.text, style === 'raised' ? null : lexemes(p.text), i, p.story)) {
        if (!g.doubt) for (const r of g.refs) { const e = listAt(i).byNum.get(r.num); if (e) cited.add(e); }
      }
    });
    return cited.size;
  }

  /**
   * The readings of who a reference is by, the longest first: the names that
   * commas and slashes join before it, all of them and then without the first
   * -- in "cf. Berg, Smith et al. (2020)" Berg may be another's -- and each also
   * without words that begin like a name and are none of it, "the PSAR in
   * Hedin (2020)", "Consult Petrone et al. (2020)". `who` are the fields of
   * the reference, `cut` how many names are left out, `at` where the first
   * begins. `own` marks the reading that it has, `short` one without such
   * words, and `less` one that leaves out a co-author for all that is known:
   * "(Berg, Smith et al. 2020)" is Smith's only if the reference list says so.
   * What slashes join may be one name too, "(OECD / NEA 2012)".
   * In running text a place may stand there, "in southern Sweden, Smith and
   * Jones (2020)", and the two names that are left are evidence enough.
   */
  function readings(ref, text, from) {
    const { atoms, joints } = ref.chain || { atoms: ref.authors.map((name, k) => ({ name, alias: ref.aliases[k] || '', initials: ref.initials[k] || '', given: k ? '' : ref.given, at: from })), joints: [] };
    const own = ref.chain ? ref.chain.cut : 0;
    const joined = ref.etAl || joints.some((s) => s !== ',');
    const out = [];
    atoms.forEach((atom, cut) => {
      if (cut && !CUTS.test(joints[cut - 1])) return;
      const some = namesFrom(atoms, cut);
      const less = joined && cut > own && !(ref.suppressAuthor && some.names.length > 1);
      const who = (first, at, more, { names, aliases, initials, given } = some) => ({ who: { authors: [first, ...names.slice(1)], aliases, initials, given }, cut, at, less, ...more });
      out.push(who(atom.name, atom.at, { own: cut === own }));
      let last = cut;
      while (joints[last] === '/') last++;
      if (last > cut) out.push(who(atoms.slice(cut, last + 1).map((a) => a.name).join('/'), atom.at, {}, namesFrom(atoms, last)));
      const words = atom.name.split(' ');
      let at = atom.at;
      for (let k = 1; k < words.length; k++) {
        at = Math.max(at, text.indexOf(words[k - 1], at) + words[k - 1].length);
        while (/\s/u.test(text[at] || '')) at++;
        const short = words.slice(k).join(' ');
        if (UPPER.test(words[k]) && fold(short) !== fold(atom.name)) out.push(who(short, at, { short: true })); // ("van Loon" is Loon's own name)
      }
    });
    return out;
  }

  /**
   * Gives a reference, and the further years of the same authors after it,
   * the first of its readings that `known` says there is. Returns whether it
   * is another than it had. The words that are none of its names then are
   * given back to the text, or are its prefix in a parenthesis.
   */
  function readAnew(family, group, text, known) {
    const [ref] = family;
    if (!ref.authors.length || ref.num !== null || ref.abbrev || ref.report || ref.designation) return false;
    const from = ref.suppressAuthor ? group.authorStart : ref.span[0];
    const found = readings(ref, text, from).find((how) => family.some((r) => known(how.own ? r : Object.assign({}, r, how.who, { chain: null }), how)));
    if (!found || found.own) return false;
    for (const r of family) {
      Object.assign(r, found.who);
      if (r.chain) r.chain = Object.assign({}, r.chain, { cut: found.cut });
    }
    if (ref.suppressAuthor) group.authorStart = found.at;
    else {
      ref.prefix = asPrefix(`${ref.prefix}${ref.prefix && !/\s$/u.test(ref.prefix) ? ' ' : ''}${text.slice(from, found.at)}`);
      ref.span = [found.at, ref.span[1]];
    }
    return true;
  }

  /**
   * The entries nearest a reference that has none, the nearest first: by
   * its first author in another year, or by a name a letter or so off in
   * the same year. One of them is wrong then, the citation or the list.
   */
  function nearestEntries(parsed, ref, limit = 3) {
    if (ref.entry || ref.entries || !ref.authors.length || ref.report || ref.designation) return [];
    const year = /^\d{4}$/u.test(ref.yearKey) ? Number(ref.yearKey) : null;
    const near = [];
    for (const e of parsed.lists.flatMap((l) => l.entries)) {
      if (!e.authors.length) continue;
      const similar = alike(ref.authors[0], e.authors[0]);
      const years = year !== null && /^\d{4}$/u.test(e.yearKey) ? Math.abs(year - Number(e.yearKey)) : null;
      if (similar < 0.85 || (similar < 0.97 && years !== 0) || years === null) continue;
      // What the co-authors say comes before a year or two.
      const agree = authorsAgree(ref, e);
      near.push([e, years + (agree < 0 ? 5 : 0) + (1 - similar), agree]);
    }
    return near.sort((a, b) => (a[1] - b[1]) || (b[2] - a[2])).slice(0, limit).map(([e]) => e);
  }

  /** Entries of the reference lists that no citation points to. `alsoCited`
      are [surname, year] pairs cited by fields that were left as they were. */
  function uncitedEntries(parsed, alsoCited = []) {
    const cited = new Set(parsed.refs.flatMap((r) => r.entries || [r.entry]).filter(Boolean));
    for (const e of parsed.mentioned || []) cited.add(e);
    const keys = new Set(alsoCited.flatMap(([s, y]) => entryKeys(s, String(y).slice(0, 4))));
    return parsed.lists.flatMap((l) => l.entries).filter((e) => !cited.has(e) && !(e.authors.length && entryKeys(e.authors[0], e.yearKey).some((k) => keys.has(k))));
  }

  return {
    parseDocument, findInParagraph, readEntry, readAbbreviatedEntry, isListHeading, uncitedEntries, nearestEntries,
    readNameList, nameLine,
    fold, forms, partsOf, alike, isAcronym, yearsOf, jaroWinkler, nameSimilarity, refKey, refLabel, reportsIn, designationsIn, designationKey,
  };
}));
