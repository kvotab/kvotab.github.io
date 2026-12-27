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
    fig: 'figure', figs: 'figure', figure: 'figure', figur: 'figure', tab: 'table', table: 'table', tabell: 'table',
    app: 'appendix', appendix: 'appendix', bilaga: 'appendix', para: 'paragraph', vol: 'volume', eq: 'equation',
    n: 'note', note: 'note', fn: 'note', not: 'note', l: 'line', line: 'line',
  }));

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
  const INITIALS = /^\p{Lu}(?:[-‐]\p{Lu})*$/u;
  // Initials after a surname, as SKB writes them when two authors share
  // one: "Vallery C (2001)", "Höglund L O", "Johannesson L-E".
  const TRAILING_INITIAL = /^\p{Lu}(?:[-‐]\p{Lu})?$/u;
  const DASH = /^[-‐‑‒–—−]$/u;

  /** A name for comparing: letters only, lower case, accents and ligatures
      unfolded, particles in front dropped. "Öhman" and "Ohman" agree. */
  const FOLD_MAP = { ß: 'ss', æ: 'ae', œ: 'oe', ø: 'o', ł: 'l', đ: 'd', þ: 'th', ı: 'i', ð: 'd' };
  function fold(name) {
    let s = String(name || '').toLowerCase().replace(/[ßæœøłđþıð]/g, (c) => FOLD_MAP[c]);
    s = s.normalize('NFKD').replace(/\p{M}/gu, '').replace(/[’']/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
    const words = s.split(' ').filter(Boolean);
    while (words.length > 1 && PARTICLES.has(words[0])) words.shift();
    return words.join(' ');
  }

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

  /* ---------------------------------------------------------------------
     Lexemes
     --------------------------------------------------------------------- */

  const RAW_RE = /([\p{L}\p{M}]+(?:['’\-‐][\p{L}\p{M}]+)*)|(\d+)|(\s+)|([\s\S])/gu;

  function rawTokens(text) {
    const out = [];
    for (const m of text.matchAll(RAW_RE)) {
      const type = m[1] ? 'w' : m[2] ? 'n' : m[3] ? 's' : 'p';
      out.push({ type, s: m[0], a: m.index, b: m.index + m[0].length });
    }
    return out;
  }

  // Sequences of raw tokens: 's' a space, '.' a full stop, '?' optional.
  const ET_AL = [
    ['et', '.?', 's', 'al', '.?'], ['et', '.', 'al', '.?'], ['m', '.?', 's?', 'fl', '.?'], ['mfl', '.?'],
    ['u', '.', 's?', 'a', '.'], ['and', 's', 'others'], ['med', 's', 'flera'],
  ];
  const YEAR_WORDS = [
    [['n', '.?', 's?', 'd', '.?'], 'nd'], [['nd', '.'], 'nd'], [['u', '.?', 's?', 'å', '.?'], 'nd'],
    [['o', '.', 's?', 'J', '.'], 'nd'], [['in', 's', 'press'], 'inpress'], [['forthcoming'], 'inpress'],
    [['in', 's', 'prep', '.?'], 'inpress'], [['i', 's', 'tryck'], 'inpress'], [['under', 's', 'tryckning'], 'inpress'],
    [['im', 's', 'Druck'], 'inpress'], [['unpublished'], 'unpublished'], [['opubl', '.?'], 'unpublished'],
  ];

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
        else ok = t.type === 'w' && t.s.toLowerCase() === want.toLowerCase();
      }
      if (ok) k++;
      else if (!optional) return -1;
    }
    return k;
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
        if (!glued && nxt && nxt.type === 'w' && /^\p{Ll}$/u.test(nxt.s)) {
          out.push({ type: 'year', s: tok.s + nxt.s, a: tok.a, b: nxt.b, year: tok.s, letter: nxt.s, key: tok.s, doubt: doubtOf(t, i) });
          i += 2;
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
        for (const pat of ET_AL) {
          const k = matchSeq(t, i, pat);
          if (k > 0) { hit = { type: 'etal', k }; break; }
        }
        for (const [pat, key] of hit ? [] : YEAR_WORDS) {
          const k = matchSeq(t, i, pat);
          if (k > 0) { hit = { type: 'year', k, key }; break; }
        }
        if (hit) {
          const last = t[hit.k - 1];
          const lx = { type: hit.type, s: text.slice(tok.a, last.b), a: tok.a, b: last.b };
          if (hit.type === 'year') Object.assign(lx, { year: '', letter: '', key: hit.key });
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

  function isNameWord(lx) {
    if (!lx || lx.type !== 'w') return false;
    const s = stripPossessive(lx.s);
    return s.length > 1 && UPPER.test(s) && (!!lx.isName || !NOT_NAMES.has(s));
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
   *   - beside a co-author: "Anderson & May (1991)", "(He and Zhang 2019)";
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

  /**
   * One name ending at lexeme j, not reaching lo: its words, where it
   * starts, an acronym given after it ("... Climate Change (IPCC)"), the
   * initials after it ("Vallery C") and those in front of it ("J. Smith"),
   * which tell namesakes apart. In a parenthesis a word in front of the
   * initials is a given name, "Ray D. Lloyd"; in running text it may be any
   * word that begins a sentence.
   */
  function atomBackward(L, j, lo, narrative) {
    let alias = '';
    if (isPunct(L[j], ')')) {
      const inner = back(L, j - 1);
      const open = back(L, inner - 1);
      if (!(inner > lo && L[inner].type === 'w' && /^\p{Lu}{2,}$/u.test(L[inner].s) && isPunct(L[open], '('))) return null;
      alias = L[inner].s;
      j = back(L, open - 1);
    }
    const initials = [];
    while (initials.length < 3 && j - 2 > lo && L[j].type === 'w' && TRAILING_INITIAL.test(L[j].s) && isSpace(L[j - 1])
      && L[j - 1].s.length <= 2 && (isNameWord(L[j - 2]) || (L[j - 2].type === 'w' && TRAILING_INITIAL.test(L[j - 2].s)))) {
      initials.unshift(L[j].s);
      j -= 2;
    }
    if (j <= lo || !isNameWord(L[j])) return null;
    const parts = [stripPossessive(L[j].s)];
    let given = [];
    let start = j;
    let k = j - 1;
    for (;;) {
      if (isPunct(L[k], '.') && k - 1 > lo && isInitial(L[k - 1])) { given.unshift(L[k - 1].s); start = k - 1; k -= 2; continue; } // "J.Smith"
      if (!(isSpace(L[k]) && L[k].s.length <= 2) || k - 1 <= lo) break;
      const w = L[k - 1];
      if (isPunct(w, '.') && k - 2 > lo && isInitial(L[k - 2])) { given.unshift(L[k - 2].s); start = k - 2; k -= 3; continue; } // "J. Smith"
      if (!w || w.type !== 'w') break;
      if (isNameWord(w)) {
        if (given.length) {
          if (narrative) given = [];
          else { given.unshift(w.s); start = k - 1; }
          break;
        }
        parts.unshift(w.s);
        start = k - 1;
        k -= 2;
        continue;
      }
      if (PARTICLES.has(w.s)) { parts.unshift(w.s); start = k - 1; k -= 2; continue; }
      if (isInitial(w)) { given.unshift(w.s); start = k - 1; k -= 2; continue; } // "M Nilsson"
      if (NAME_JOINERS.has(w.s) && isSpace(L[k - 2]) && k - 3 > lo && isNameWord(L[k - 3])) {
        parts.unshift(L[k - 3].s, w.s);
        start = k - 3;
        k -= 4;
        continue;
      }
      break;
    }
    return { name: parts.join(' '), alias, initials: initials.join(' '), given: given.join(' '), start };
  }

  /**
   * The authors ending at lexeme j: names joined by "and", "&" or commas,
   * with "et al." after them. In running text a comma joins names only in a
   * list that ends in "and" or "&" ("A, B and C") or where both names have
   * their initials after them ("Kruseman G, de Ridder N (1994)"), so "In
   * Sweden, Smith (2020)" is Smith's alone.
   */
  function namesBackward(L, j, lo, narrative) {
    j = back(L, j);
    let etAl = false;
    if (j > lo && L[j].type === 'etal') {
      etAl = true;
      j = back(L, j - 1);
      if (isPunct(L[j], ',')) j = back(L, j - 1);
    }
    const atoms = [];
    let seenAnd = false;
    for (;;) {
      const atom = atomBackward(L, j, lo, narrative);
      if (!atom) break;
      atoms.unshift(atom);
      let k = back(L, atom.start - 1);
      if (k <= lo) break;
      let joined = false;
      if (isPunct(L[k], '&') || (L[k].type === 'w' && CONNECTORS.has(L[k].s))) {
        joined = true;
        seenAnd = true;
        k = back(L, k - 1);
        if (isPunct(L[k], ',')) k = back(L, k - 1);
      } else if (isPunct(L[k], ',')) {
        const before = atomBackward(L, back(L, k - 1), lo, narrative);
        if (!narrative || seenAnd || (atom.initials && before && before.initials)) {
          joined = true;
          k = back(L, k - 1);
        }
      }
      if (!joined || !atomBackward(L, k, lo, narrative)) break;
      j = k;
    }
    if (!atoms.length) return null;
    return {
      names: atoms.map((a) => a.name), aliases: atoms.map((a) => a.alias), initials: atoms.map((a) => a.initials),
      given: atoms[0].given, etAl, start: atoms[0].start,
    };
  }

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

  /** A locator after lexeme i: ", p. 12", ": 45–47", ", kap. 3", ", 141 f.", ", 5 §" */
  function locatorAfter(L, i, hi) {
    let k = ahead(L, i + 1, hi);
    if (!(isPunct(L[k], ',') || isPunct(L[k], ':'))) return null;
    const colon = isPunct(L[k], ':');
    k = ahead(L, k + 1, hi);
    let label = null;
    if (L[k] && (L[k].type === 'w' || isPunct(L[k], '§'))) {
      label = LOCATOR_LABELS.get(L[k].s) || LOCATOR_LABELS.get(L[k].s.toLowerCase()) || null;
      if (!label) return null;
      k++;
      if (isPunct(L[k], '.')) k++;
      k = ahead(L, k, hi);
    }
    const first = L[k];
    if (label && first && first.type === 'w' && /^[ivxlc]+$/iu.test(first.s)) return { label, value: first.s, end: k };
    const numeric = first && (first.type === 'n' || (first.type === 'year' && first.year && (label || colon)));
    if (!numeric || (!label && !colon && first.type === 'n' && (first.s.length > 4 || isDay(L, k)))) return null;
    let value = first.type === 'year' ? first.year : first.s;
    let end = k;
    // "Section 3.2.1"
    while (isPunct(L[end + 1], '.') && L[end + 2] && L[end + 2].type === 'n' && L[end + 1].a === L[end].b && L[end + 2].a === L[end + 1].b) {
      value += `.${L[end + 2].s}`;
      end += 2;
    }
    const m = ahead(L, end + 1, hi);
    const dash = L[m] && L[m].type === 'p' && /[-–—‐]/u.test(L[m].s);
    if (dash) {
      const n = ahead(L, m + 1, hi);
      if (L[n] && (L[n].type === 'n' || (L[n].type === 'year' && L[n].year))) {
        value += `–${L[n].type === 'year' ? L[n].year : L[n].s}`;
        end = n;
      }
    } else if (L[m] && L[m].type === 'w' && /^ff?$/u.test(L[m].s)) {
      value += ` ${L[m].s}${isPunct(L[m + 1], '.') ? '.' : ''}`;
      end = isPunct(L[m + 1], '.') ? m + 1 : m;
    }
    // "SSMFS 2008:37, 5 §", "5–7 §§", as Swedish writes the sections of a regulation
    let s = ahead(L, end + 1, hi);
    if (!label && isPunct(L[s], '§')) {
      while (isPunct(L[s + 1], '§')) s++;
      [label, end] = ['section', s];
    }
    return { label: label || 'page', value, end };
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
     parenthesis, to the end of its locator. */
  function makeRef(fields) {
    return Object.assign({
      authors: [], aliases: [], initials: [], given: '', etAl: false, year: '', letter: '', yearKey: '', num: null,
      report: '', designation: '', abbrev: '', target: null, at: null, bold: null,
      locator: '', locatorLabel: '', prefix: '', suffix: '', suppressAuthor: false, follows: false, doubt: '', entry: null, entries: null, span: null,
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

  const SKB_NAMES = (start) => ({ names: ['SKB'], aliases: [''], initials: [''], etAl: false, start });
  const NO_NAMES = { names: [], aliases: [], initials: [], etAl: false, start: 0 };

  const yearFields = (lx) => ({ year: lx.year || lx.s, letter: lx.letter || '', yearKey: lx.year ? lx.year : lx.key });
  const tidy = (s) => s.replace(/\s+/g, ' ').trim();
  const trimSeparators = (s) => s.replace(/^[\s,;]+|[\s,;]+$/gu, '');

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
    let coveredTo = -1;
    for (const [open, close] of pairs) {
      if (open < coveredTo) continue;
      let lastClose = -1;
      for (const [o, c] of pairs) if (c < open && c > lastClose && !isEditorMark(L, o, c)) lastClose = c;
      const g = readParenthesis(text, L, open, close, lastClose, para, story, context);
      if (g) { groups.push(g); coveredTo = close; }
    }
    if (!pairs.length) {
      const bare = readBare(text, para, story, context);
      if (bare) groups.push(bare);
    }
    const stands = (g) => !isAside(context, g.refs[0], { para, story, start: g.start, end: g.end }, text, g.refs, g.doubt);
    if (!groups.some((g) => g.kind === 'bare')) groups.push(...readRunningReports(text, L, pairs, para, story).filter(stands));
    const numbered = context && context.numbered ? context.numbered(text, L, para, story) : readNumbered(text, L, para, story);
    groups.push(...numbered.filter((g) => g.style === 'square' || !groups.some((o) => o.start < g.end && g.start < o.end)).filter(stands));
    const f = { bold: [], fixed: [], heading: false, ...(format || {}) };
    for (const g of groups) for (const r of g.refs) if (r.at) r.bold = isCovered(f.bold, text, r.at[0], r.at[1]);
    groups.push(...readListedNames(text, groups, para, story, context, f).filter(stands));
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
    if (L[close].b - L[open].a > 600) return null;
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
        const names = lx.type === 'report' && j > lo && L[j].type === 'w' && L[j].s === 'SKB' ? SKB_NAMES(j) : namesBackward(L, j, lo, false);
        let before = null;
        if (names) unit = { names, startIdx: names.start, y };
        else if (prev && onlySeparators(prev.endIdx, y)) {
          if (lx.type === 'report' && !prev.report && !prev.abbrev && !prev.designation && prev.y !== null) {
            // "(SKB 2011, TR-11-01)": the number of the report just cited
            prev.report = lx;
            prev.endIdx = y;
            if (!prev.locator) {
              prev.locator = locatorAfter(L, y, close);
              if (prev.locator) prev.endIdx = prev.locator.end;
            }
            first = false;
            continue;
          }
          unit = { names: prev.names, startIdx: y, y, followOn: true };
        } else if (first && onlySeparators(open, y) && (before = beforeParenthesis(L, open, lastClose))) {
          unit = { names: before, startIdx: y, y, external: true };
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
      }
      first = false;
      if (!unit) continue;
      if (unit.endIdx === undefined) unit.endIdx = y;
      const loc = locatorAfter(L, unit.endIdx, close);
      if (loc) unit.endIdx = loc.end;
      unit.locator = loc;
      units.push(unit);
      // "2020a, b": further letters of the same year
      const yl = unit.y !== null ? L[unit.y] : null;
      let k = unit.endIdx + 1;
      while (yl && yl.type === 'year' && yl.letter) {
        let m = ahead(L, k, close);
        if (!isPunct(L[m], ',')) break;
        m = ahead(L, m + 1, close);
        const w = L[m];
        const after = L[m + 1];
        if (!(w && w.type === 'w' && /^\p{Ll}$/u.test(w.s))) break;
        if (after && !(isSpace(after) || isPunct(after, ',') || isPunct(after, ';') || isPunct(after, ')'))) break;
        units.push({ names: unit.names, abbrev: unit.abbrev, target: unit.target, startIdx: m, y: m, endIdx: m, followOn: true, letterOf: yl, letter: w.s });
        k = m + 1;
      }
    }
    if (!units.length) return null;

    const made = units.map((u) => {
      let yf = { year: '', letter: '', yearKey: '' };
      if (u.letterOf) yf = { year: u.letterOf.year, letter: u.letter, yearKey: u.letterOf.year };
      else if (u.y !== null && L[u.y].type === 'year') yf = yearFields(L[u.y]);
      else if (u.report) yf = { year: u.report.year, letter: '', yearKey: u.report.year };
      return makeRef(Object.assign(yf, {
        authors: u.names.names, aliases: u.names.aliases, initials: u.names.initials || [], given: u.names.given || '', etAl: u.names.etAl,
        report: u.report ? u.report.key : '', designation: u.designation || '', abbrev: u.abbrev || '',
        target: u.target || null, at: u.at || null,
        locator: u.locator ? u.locator.value : '', locatorLabel: u.locator ? u.locator.label : '',
        suppressAuthor: !!u.external, follows: !!u.followOn, doubt: u.doubt || '',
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
    // after the last, its suffix; between two, up to a semicolon the suffix
    // of the first, after it the prefix of the second (or, with no
    // semicolon, a prefix only if it is a lead-in such as "see").
    // A bare "and" between two is dropped: Zotero puts its own delimiter there.
    const between = (from, to) => (to > from + 1 ? text.slice(L[from + 1].a, L[to - 1].b) : '');
    for (let n = 0; n <= units.length; n++) {
      if (n > 0 && n < units.length && units[n].followOn) continue;
      const raw = between(n === 0 ? open : units[n - 1].endIdx, n === units.length ? close : units[n].startIdx);
      if (!trimSeparators(raw)) continue;
      if (n > 0 && n < units.length && JOINS_ONLY.test(trimSeparators(raw).trim())) continue;
      if (n === 0) { refs[0].prefix = tidy(trimSeparators(raw)); continue; }
      if (n === units.length) { refs[n - 1].suffix = tidy(trimSeparators(raw)); continue; }
      const semi = raw.indexOf(';');
      const head = semi >= 0 ? tidy(trimSeparators(raw.slice(0, semi))) : '';
      const tail = tidy(trimSeparators(semi >= 0 ? raw.slice(semi + 1) : raw));
      if (head) refs[n - 1].suffix = head;
      if (!tail) continue;
      if (semi >= 0 || LEAD_INS.test(tail)) refs[n].prefix = tail;
      else refs[n - 1].suffix = tidy(`${refs[n - 1].suffix} ${tail}`);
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

  /** The authors of "Smith (2020)", read in front of the parenthesis. */
  function beforeParenthesis(L, open, lastClose) {
    let j = back(L, open - 1);
    if (isPunct(L[j], ')')) { // "Aquilonius (ed) (2010)"
      let o = j - 1;
      while (o > lastClose && !isPunct(L[o], '(')) o--;
      if (o > lastClose && isEditorMark(L, o, j)) j = back(L, o - 1);
    }
    if (isPunct(L[j], ',')) j = back(L, j - 1); // "Gunia & Gunia, (2022)"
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
        const names = namesBackward(L, j, lastClose, true);
        if (names) return names;
        j = back(L, j - 1);
      }
    }
    return namesBackward(L, j, lastClose, true);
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
          const loc = said && (said.type === 'w' || isPunct(said, '§')) ? locatorAfter(L, at, L.length) : null;
          if (loc) k = ahead(L, loc.end + 1);
          nums.push(Object.assign({ num: a, span: [t.a, loc ? L[loc.end].b : t.b] }, loc ? { locator: loc.value, locatorLabel: loc.label } : null));
        }
        if (isPunct(L[k], close)) { ok = true; break; }
        if (!isPunct(L[k], ',') && !isPunct(L[k], ';')) break;
        k++;
      }
      if (!ok || !nums.length || nums.some(({ num }) => num < 1)) continue;
      out.push(numberedGroup(text, para, story, style, L[i].a, L[k].b, nums));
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
   * none in its text.
   */
  function readEntry(text, number = null) {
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
    let authors = authorsUpTo(L, yi);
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
        authors = (stop > 0 && authorsUpTo(L, stop)) || authors;
        yi = yearOfWork(L);
      }
    }
    if (!authors || (!authors.length && num === null)) return numberedOnly;
    // What stands between the first surname and the next comma, or the one
    // after it: "Lloyd, Ray D.," and "Höglund L O,".
    const at = authors.length ? body.indexOf(authors[0]) + authors[0].length : body.length;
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
  const GIVEN_FIRST = new RegExp(`((?:\\p{Lu}\\p{Ll}?\\.[\\s\\-‐]*){1,4})((?:(?:${[...PARTICLES].join('|')})\\s+)*\\p{Lu}[\\p{L}\\p{M}'’\\-‐]+)(?=\\s*(?:[,;:(“"]|and\\s|&|och\\s|und\\s|et\\s+al))`, 'uy');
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
  const AUTHOR_LIST_END = /\p{L}{2,}\s+\p{Lu}(?:[-‐]\p{Lu})?(?:\s+\p{Lu}(?:[-‐]\p{Lu})?){0,3}$/u;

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
  function authorsUpTo(L, end) {
    const authors = [];
    let current = [];
    let words = 0;
    const flush = () => { if (current.length) authors.push(current.join(' ')); current = []; };
    for (let i = 0; i < end; i++) {
      const lx = L[i];
      if (lx.type === 's') continue;
      if (lx.type === 'etal') { flush(); continue; }
      if (lx.type === 'report') return null;
      if (lx.type === 'p') {
        if (',;&.'.includes(lx.s)) flush();
        else if (DASH.test(lx.s) && isPunct(L[i - 1], '.') && L[i + 1] && INITIALS.test(L[i + 1].s)) continue; // "L.-G."
        else if (!'()[]:'.includes(lx.s)) return null;
        continue;
      }
      if (lx.type === 'n' || ++words > 300) return null;
      const s = lx.s;
      if (CONNECTORS.has(s)) { flush(); continue; }
      if (EDITOR_MARK.test(s)) continue;
      if (INITIALS.test(s) || (/^\p{Lu}{2,3}$/u.test(s) && current.length)) continue;
      if (PARTICLES.has(s)) { current.push(s); continue; }
      if (NAME_JOINERS.has(s) && current.length) { current.push(s); continue; }
      if (!authors.length && !current.length && NOT_NAMES.has(s) && beginsEntry(L, i)) { current.push(s); continue; }
      // "La Pointe P R": a word that begins sentences, but a particle here
      const particle = PARTICLES.has(s.toLowerCase()) && isSpace(L[i + 1]) && L[i + 2] && L[i + 2].type === 'w' && UPPER.test(L[i + 2].s) && !INITIALS.test(L[i + 2].s);
      if (UPPER.test(s) && (particle || !(authors.length === 0 && current.length === 0 && NOT_NAMES.has(s)))) { current.push(s); continue; }
      return null;
    }
    flush();
    return authors;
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
  function findReferenceLists(texts, levels = [], numbers = []) {
    const n = texts.length;
    let abbreviated = false;
    const inPart = texts.map((t) => {
      const part = partHeading(t);
      if (part) abbreviated = part === 'abbreviated';
      return part ? null : abbreviated;
    });
    /** Paragraph i as an entry; with the number Word gives it, in a list. */
    const read = (i, number) => (inPart[i] === null || !texts[i].trim() ? null
      : (inPart[i] && readAbbreviatedEntry(texts[i])) || readEntry(texts[i], number));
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
          const whole = (last.abbrev && readAbbreviatedEntry(text)) || readEntry(text, last.num);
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
  const entryKey = (name, yearKey) => `${fold(name).split(' ')[0]}|${yearKey}`;

  /** One decision covers every citation with the same key: first three
      authors, the first one's initials where they are given, et al., year
      and letter -- or the number, or a listed name, whatever year is given
      with it. Where a second reference list makes another work of it
      (ref.list), "@2" is put after it. */
  function refKey(ref) {
    return `${workKey(ref)}${ref.list ? `@${ref.list + 1}` : ''}`;
  }
  function workKey(ref) {
    if (ref.num !== null) return `#${ref.num}`;
    if (ref.target) return `n|${fold(ref.abbrev)}`;
    if (ref.abbrev) return `a|${fold(ref.abbrev)}|${ref.yearKey}${ref.letter}`;
    if (ref.designation) return `d|${designationKey(ref.designation)}`;
    if (ref.report) return `r|${ref.report}`;
    const given = squashGiven(ref.given || (ref.initials && ref.initials[0]));
    return `${ref.authors.slice(0, 3).map(fold).join('+')}${given ? `~${given}` : ''}${ref.etAl ? '+etal' : ''}|${ref.yearKey}${ref.letter}`;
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
    const when = ref.year ? `${ref.year}${ref.letter}` : ref.yearKey;
    return `${who} ${when}`;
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
      for (const key of new Set([entryKey(e.authors[0], e.yearKey + e.letter), entryKey(e.authors[0], e.yearKey)])) byKey.set(key, [...(byKey.get(key) || []), e]);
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
    const near = (a, b) => nameSimilarity(fold(a), fold(b));
    if (near(ref.authors[0], entry.authors[0]) < 0.85) return -1;
    const count = entry.authors.length;
    let agree = fold(ref.authors[0]) === fold(entry.authors[0]) ? 1 : 0;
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
    for (const key of new Set([entryKey(ref.authors[0], ref.yearKey + ref.letter), entryKey(ref.authors[0], ref.yearKey)])) {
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
   */
  function parseDocument(paras, options = {}) {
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
    const lists = findReferenceLists(textsOfLists(bodyIdx.map((i) => paras[i])), bodyIdx.map((i) => whole(paras[i].level)), bodyIdx.map((i) => whole(paras[i].number)))
      .map((f) => indexedList(f, bodyIdx));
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
    const wrote = lists.flatMap((l) => l.entries).map((e) => e.authors.map((a) => entryKey(a, e.yearKey)));
    const [authorYears, firstYears] = [new Set(wrote.flat()), new Set(wrote.map((keys) => keys[0]))];
    const last = (para) => { const l = nextOf(numbered, para); return l ? l.lastNumber : Infinity; };
    const context = {
      abbrevs, listed, aside: [],
      numbered: options.numbers === 'square' ? null : citingNumbers(options.numbers, paras, skip, last),
      isAuthor: (name, yearKey, first) => (first ? firstYears : authorYears).has(entryKey(name, yearKey)),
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
    groups.forEach((g, gi) => g.refs.forEach((r, ri) => {
      r.group = gi;
      r.index = ri;
      if (r.target) r.entry = (given.get(fold(r.abbrev)) || {}).entry || null;
      else tie(r, g.para);
      if (!r.target && !r.entry && !r.entries && lists.length) {
        const known = (short) => entriesOf(short, g.para).some((e) => e.authors.length && fold(e.authors[0]) === fold(short.authors[0]));
        if (shortenName(r, g, paras[g.para].text, known)) tie(r, g.para);
      }
      refs.push(r);
    }));
    // "Consult Petrone et al. (2020)", where the text cites "Petrone et al. 2020" too
    const keys = new Set(refs.map(refKey));
    for (const r of refs) {
      if (r.entry || r.entries) continue;
      if (shortenName(r, groups[r.group], paras[groups[r.group].para].text, (short) => keys.has(refKey(short)))) tie(r, groups[r.group].para);
    }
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
   * Words in front of a name that begin like one and are none of it -- "in
   * the PSAR in Hedin (2020)", "Consult Petrone et al. (2020)" -- are given
   * back to the text when `known` says that what is left is a reference
   * the document has. Returns whether they were.
   */
  function shortenName(ref, group, text, known) {
    if (!ref.authors.length || ref.num !== null || ref.abbrev || ref.report || ref.designation) return false;
    const words = ref.authors[0].split(' ');
    for (let k = 1; k < words.length; k++) {
      if (!UPPER.test(words[k])) continue;
      const short = Object.assign({}, ref, { authors: [words.slice(k).join(' '), ...ref.authors.slice(1)] });
      if (fold(short.authors[0]) === fold(ref.authors[0]) || !known(short)) continue; // "van Loon" is Loon's own name
      ref.authors = short.authors;
      if (ref.follows) return true; // the words stand before the reference it follows
      if (ref.suppressAuthor) {
        let at = group.authorStart;
        for (const w of words.slice(0, k)) at = Math.max(at, text.indexOf(w, at) + w.length);
        while (/\s/u.test(text[at])) at++;
        group.authorStart = at;
      } else {
        ref.prefix = tidy(`${ref.prefix} ${words.slice(0, k).join(' ')}`);
      }
      return true;
    }
    return false;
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
      const alike = nameSimilarity(fold(ref.authors[0]), fold(e.authors[0]));
      const apart = year !== null && /^\d{4}$/u.test(e.yearKey) ? Math.abs(year - Number(e.yearKey)) : null;
      if (alike < 0.85 || (alike < 0.97 && apart !== 0) || apart === null) continue;
      // What the co-authors say comes before a year or two.
      const agree = authorsAgree(ref, e);
      near.push([e, apart + (agree < 0 ? 5 : 0) + (1 - alike), agree]);
    }
    return near.sort((a, b) => (a[1] - b[1]) || (b[2] - a[2])).slice(0, limit).map(([e]) => e);
  }

  /** Entries of the reference lists that no citation points to. `alsoCited`
      are [surname, year] pairs cited by fields that were left as they were. */
  function uncitedEntries(parsed, alsoCited = []) {
    const cited = new Set(parsed.refs.flatMap((r) => r.entries || [r.entry]).filter(Boolean));
    for (const e of parsed.mentioned || []) cited.add(e);
    const keys = new Set(alsoCited.map(([s, y]) => entryKey(s, String(y).slice(0, 4))));
    return parsed.lists.flatMap((l) => l.entries).filter((e) => !cited.has(e) && !(e.authors.length && keys.has(entryKey(e.authors[0], e.yearKey))));
  }

  return {
    parseDocument, findInParagraph, readEntry, readAbbreviatedEntry, isListHeading, uncitedEntries, nearestEntries,
    readNameList, nameLine,
    fold, jaroWinkler, nameSimilarity, refKey, refLabel, reportsIn, designationsIn, designationKey,
  };
}));
