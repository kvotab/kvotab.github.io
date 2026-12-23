/* ==========================================================================
   SKB REFERENCE CHECKER — rules

   The three rule tables — review terminology, citation shape and the
   official SKB writing rules — and the metadata that gives each rule a
   stable id, a readable name and its legacy ids.

   One of the skbref-*.js classic scripts, which share one global scope; the
   four-space indent is deliberate (README-skbref.md says why).
   ========================================================================== */
'use strict';

    /*
      Review-word and expression rules. Rules with enabled: false correspond to lines
      prefixed with # in the source list and remain available for revision.
      topic: what a rule is about where that is not the project's terminology;
      coveredBy: the official rule that says the same of a longer match.
    */
    const FORBIDDEN_WORD_RULES = [
      {
            "enabled": true,
            "pattern": "\\bBRT\\b",
            "description": "bör vara 1BRT"
      },
      {
            "enabled": true,
            "pattern": "\\b[Ff]lux(?:es)?\\b",
            "description": "Använd release? (om det gäller activity release)"
      },
      {
            "enabled": true,
            "pattern": "\\bSVAFO\\b",
            "custom": "require-ab-prefix",
            "description": "bör vara AB SVAFO"
      },
      {
            "enabled": true,
            "pattern": "\\b[Aa]nnual effective dose\\b",
            "description": "Använd sparsamt"
      },
      {
            "enabled": true,
            "pattern": "\\b[Cc]ommitted dose\\b",
            "description": "?"
      },
      {
            "enabled": true,
            "pattern": "\\b[Ff]ractures?\\b",
            "description": "Använd inte för betong"
      },
      {
            "enabled": true,
            "pattern": "\\b[Ff]racturing\\b",
            "description": "Använd inte för betong"
      },
      {
            "enabled": true,
            "pattern": "\\b[Cc]racks?\\b",
            "description": "Använd inte för berg"
      },
      {
            "enabled": true,
            "pattern": "\\b[Pp]rogen(?:y|ies)\\b",
            "description": "Använd: decay product"
      },
      {
            "enabled": true,
            "pattern": "\\b[Dd]aughter products?\\b",
            "description": "Använd: decay product"
      },
      {
            "enabled": true,
            "pattern": "\\b[Dd]eposit(?:s|ed|ing)?\\b",
            "description": "?"
      },
      {
            "enabled": true,
            "pattern": "\\b[Dd]ose-deliverer\\b",
            "description": "?"
      },
      {
            "enabled": true,
            "pattern": "\\b[Gg]rout(?:s|ed|ing)?\\b",
            "description": "kringgjutning använd inte för igjutning"
      },
      {
            "enabled": true,
            "pattern": "\\b[Ff]ar-field\\b",
            "description": "bör oftast vara geosphere"
      },
      {
            "enabled": true,
            "pattern": "\\b[Mm]ass flux\\b",
            "description": "?"
      },
      {
            "enabled": true,
            "pattern": "\\b[Ee]mbedment\\b",
            "description": "igjutning använd inte för kringgjutning"
      },
      {
            "enabled": true,
            "pattern": "\\b[Pp]lacing\\b",
            "description": "Kan ibland vara location"
      },
      {
            "enabled": true,
            "pattern": "\\b[Pp]lace\\b",
            "description": "Kan ibland vara location"
      },
      {
            "enabled": true,
            "pattern": "\\b[Ll]ow and intermediate level waste\\b",
            "description": "bör vara low- and intermediate-level waste"
      },
      {
            "enabled": true,
            "pattern": "\\b[Pp]eak\\b",
            "description": "bör oftast vara maximum"
      },
      {
            "enabled": true,
            "pattern": "\\b[Nn]ear field\\b",
            "description": "bör vara near-field"
      },
      {
            "enabled": true,
            "pattern": "\\b[Nn]earfield\\b",
            "description": "bör vara near-field"
      },
      {
            "enabled": true,
            "pattern": "\\b[Oo]perational phase\\b",
            "description": "Använd:operational period"
      },
      {
            "enabled": true,
            "pattern": "\\b[Oo]perating period\\b",
            "description": "Använd:operational period"
      },
      {
            "enabled": true,
            "pattern": "\\b[Cc]onservative(?:ly)?\\b",
            "description": "använd cautious eller pessimistic"
      },
      {
            "enabled": true,
            "pattern": "\\b[Nn]uclides?\\b",
            "description": "bör vara radionuclide(s)"
      },
      {
            "enabled": true,
            "pattern": "\\b[Uu]plift(?:ed|ing|s)?\\b",
            "description": "Använd inte om det gäller havsnivån"
      },
      {
            "enabled": true,
            "pattern": "\\b[Rr]ebound(?:s|ing|ed)?\\b",
            "description": "Använd inte om det gäller havsnivån"
      },
      {
            "enabled": true,
            "pattern": "\\b[Ll]and rise\\b",
            "description": "Använd inte om det gäller havsnivån"
      },
      {
            "enabled": true,
            "pattern": "\\b[Rr]etention factors?\\b",
            "description": "?"
      },
      {
            "enabled": true,
            "pattern": "(?<![Tt]he)\\s+PSAR\\b",
            "description": "PSAR som inte föregås av the"
      },
      {
            "enabled": true,
            "pattern": "(?<![Tt]he)\\s+SR-PSU\\b",
            "description": "SR-PSU som inte föregås av the"
      },
      {
            "enabled": true,
            "pattern": "\\b[Ss]horeline development\\b",
            "description": "shoreline displacement/regression?"
      },
      {
            "enabled": true,
            "pattern": "\\b[Ss]horeline evolution\\b",
            "description": "shoreline displacement/regression?"
      },
      {
            "enabled": true,
            "pattern": "\\b[Ss]horelevel\\b",
            "description": "Menar du: shoreline?n"
      },
      {
            "enabled": true,
            "pattern": "\\b[Ss]hore-line\\b",
            "description": "?"
      },
      {
            "enabled": true,
            "pattern": "\\b[Ss]hore-level\\b",
            "description": "relative sea-level?"
      },
      {
            "enabled": true,
            "pattern": "\\b[Ss]orption distribution coefficients?\\b",
            "description": "?"
      },
      {
            "enabled": true,
            "pattern": "\\b[Ll]inear distribution coefficients?\\b",
            "description": "?"
      },
      {
            "enabled": true,
            "pattern": "\\b[Ss]orption partitioning coefficients?\\b",
            "description": "?"
      },
      {
            "enabled": true,
            "pattern": "\\b[Ss]orption reduction coefficients?\\b",
            "description": "?"
      },
      {
            "enabled": true,
            "pattern": "\\b[Tt]he Silo\\b",
            "description": "det ska inte vara stort S här"
      },
      {
            "enabled": true,
            "pattern": "\\b[Cc]onstruction concrete\\b",
            "description": "Använd: structural concrete"
      },
      {
            "enabled": true,
            "pattern": "\\b[Ww]aste containers?\\b",
            "description": "Använd: waste packaging"
      },
      {
            "enabled": true,
            "pattern": "\\b[Rr]epository sections?\\b",
            "description": "Använd: waste vault"
      },
      {
            "enabled": true,
            "pattern": "\\b[Rr]epository vaults?\\b",
            "description": "Använd: waste vault"
      },
      {
            "enabled": true,
            "pattern": "\\b[Pp]ipes?\\b",
            "description": "channels?"
      },
      {
            "enabled": true,
            "pattern": "\\b[Dd]iversionary\\b",
            "description": "'gas evacuation system'?"
      },
      {
            "enabled": false,
            "pattern": "SKB\\s\\(\\s?[12]",
            "description": "old style SKB reference",
            "topic": "citations"
      },
      {
            "enabled": true,
            "id": "review-terminology-old-style-skb-reference-1ifsy",
            "pattern": "\\bSKB\\s+[12]\\d{3}\\b",
            "description": "SKB cited by year. This is the normal form in 1215757 (SKB 2010); citing by report number instead (SKB TR-10-53) is an allowed exception when many SKB reports without authors are cited. Check that the document keeps to one form.",
            "topic": "citations"
      },
      {
            "enabled": true,
            "pattern": "\\d%(?![\\p{L}\\p{N}])",
            "description": "missing space before unit",
            "topic": "numbers",
            "coveredBy": "official-technical-use-a-non-breaking-space-between-a-number-and-or"
      },
      {
            "enabled": true,
            "pattern": "\\d°C(?!\\p{L})",
            "description": "missing space before unit",
            "topic": "numbers",
            "coveredBy": "official-technical-use-a-non-breaking-space-between-the-number-and-c"
      },
      {
            "enabled": false,
            "pattern": "[0-9]m ",
            "description": "missing space before unit",
            "topic": "numbers"
      },
      {
            "enabled": true,
            "pattern": "\\d(?:meters?|metres?)(?!\\p{L})",
            "description": "missing space before unit",
            "topic": "numbers"
      },
      {
            "enabled": true,
            "pattern": "\\dmm(?!\\p{L})",
            "description": "missing space before unit",
            "topic": "numbers",
            "coveredBy": "official-technical-use-a-non-breaking-space-between-a-numerical-value-and-a-u"
      },
      {
            "enabled": true,
            "pattern": "\\dyears(?!\\p{L})",
            "description": "missing space before unit",
            "topic": "numbers"
      },
      {
            "enabled": true,
            "pattern": "\\b\\d{1,3}0000(?:\\d+)?\\b",
            "description": "missing space in large number",
            "topic": "numbers",
            "coveredBy": "official-technical-divide-a-number-of-five-digits-or-more-into-groups-of-thre"
      },
      {
            "enabled": false,
            "pattern": "Crawford et al.",
            "description": "most often only Crawford",
            "topic": "citations"
      },
      {
            "enabled": false,
            "pattern": "Mårtensson et al. 2022 ",
            "description": "Eller ska det vara?:2021",
            "topic": "citations"
      },
      {
            "enabled": false,
            "pattern": "(?<!s)[iy]ze",
            "description": "American English?",
            "topic": "wording"
      },
      {
            "enabled": false,
            "pattern": "\\s{2,}",
            "description": "more than 1 whitespace",
            "topic": "typography"
      },
      {
            "enabled": false,
            "pattern": "0 0",
            "description": "non non-breaking half space",
            "topic": "numbers"
      },
      {
            "enabled": false,
            "pattern": "[0-9],[0-9]",
            "description": "?",
            "topic": "numbers"
      },
      {
            "enabled": false,
            "pattern": "\\bchapter [0-9]",
            "description": "not capitalized",
            "topic": "typography"
      },
      {
            "enabled": false,
            "pattern": "\\bsection [0-9]",
            "description": "not capitalized",
            "topic": "typography"
      },
      {
            "enabled": false,
            "pattern": "\\bfigure [0-9]",
            "description": "not capitalized",
            "topic": "typography"
      },
      {
            "enabled": false,
            "pattern": "\\btable [0-9]",
            "description": "not capitalized",
            "topic": "typography"
      },
      {
            "enabled": true,
            "pattern": "\\b\\d+(?:\\.\\d+)*\\.X\\b",
            "description": "Trasig referens",
            "topic": "crossref"
      },
      {
            "enabled": true,
            "pattern": "#",
            "description": "Trasig referens",
            "topic": "crossref"
      },
      {
            "enabled": false,
            "id": "technical-scientific-notation-e-obsolete",
            "pattern": "[0-9][eE]",
            "description": "Disabled: superseded by the precise official scientific-notation rule."
      },
      {
            "enabled": true,
            "pattern": "\\bet\\.\\s*al\\.?\\b",
            "description": "Är det en onödig punkt efter \"et\" ?",
            "topic": "citations"
      },
      {
            "enabled": true,
            "pattern": "\\bet al(?!\\.)\\b",
            "description": "Saknas punkt efter \"al\"",
            "topic": "citations"
      },
      {
            "enabled": true,
            "pattern": "\\bKd\\b",
            "description": "Kolla att det är kursivt K och nedsänkt och rakt d",
            "topic": "numbers"
      },
      {
            "enabled": false,
            "pattern": "(?<!Figure) [0-9]{1,}-[0-9]{1,}-[0-9]{1,}-[0-9]{1,}",
            "description": "Ska det vara intervall, med tankstreck?",
            "topic": "crossref"
      },
      {
            "enabled": true,
            "pattern": "\\b[Cc]olors?\\b",
            "description": "American English? BE=colour",
            "topic": "wording"
      },
      {
            "enabled": true,
            "pattern": "\\b[Mm]ath\\b",
            "description": "American English? BE=maths",
            "topic": "wording"
      },
      {
            "enabled": true,
            "pattern": "\\b[Mm]ail\\b",
            "description": "American English? BE=post",
            "topic": "wording"
      },
      {
            "enabled": true,
            "pattern": "\\b[Tt]rapezoids?\\b",
            "description": "American English? BE=trapezium",
            "topic": "wording"
      },
      {
            "enabled": true,
            "pattern": "\\b[Dd]efenses?\\b",
            "description": "American English? BE=defence",
            "topic": "wording"
      },
      {
            "enabled": true,
            "pattern": "\\b[Aa]luminum\\b",
            "description": "American English? BE=aluminium",
            "topic": "wording"
      },
      {
            "enabled": true,
            "pattern": "\\b[Cc]anceled\\b",
            "description": "American English? BE=cancelled",
            "topic": "wording"
      },
      {
            "enabled": true,
            "pattern": "\\b[Ff]ulfill(?:s|ed|ing|ment)?\\b",
            "description": "American English? BE=fulfil",
            "topic": "wording"
      },
      {
            "enabled": true,
            "pattern": "\\b[Aa]ging\\b",
            "description": "American English? BE=ageing",
            "topic": "wording"
      },
      {
            "enabled": true,
            "pattern": "\\b[Cc]enters?\\b",
            "description": "American English? BE=centre",
            "topic": "wording"
      },
      {
            "enabled": true,
            "pattern": "\\b[Ss]occer\\b",
            "description": "American English? BE=football",
            "topic": "wording"
      },
      {
            "enabled": true,
            "pattern": "\\b[Mm]illimeters?\\b",
            "description": "American English? BE=millimetre",
            "topic": "wording"
      },
      {
            "enabled": true,
            "pattern": "\\b[Kk]ilometers?\\b",
            "description": "American English? BE=kilometre",
            "topic": "wording"
      },
      {
            "enabled": true,
            "pattern": "\\b[Cc]entimeters?\\b",
            "description": "American English? BE=centimetre",
            "topic": "wording"
      },
      {
            "enabled": true,
            "pattern": "\\b[Mm]eter\\b",
            "description": "American English? BE=metre",
            "topic": "wording"
      },
      {
            "enabled": true,
            "pattern": "\\b[Cc]haracteriz(?:e|es|ed|ing|ation)\\b",
            "description": "American English? BE=characterise",
            "topic": "wording"
      },
      {
            "enabled": true,
            "pattern": "\\b[Cc]ivilizations?\\b",
            "description": "American English? BE=civilisation",
            "topic": "wording"
      },
      {
            "enabled": true,
            "pattern": "\\b[Oo]rganiz(?:e|es|ed|ing|ation)\\b",
            "description": "American English? BE=organise",
            "topic": "wording"
      },
      {
            "enabled": true,
            "pattern": "\\b[Bb]ehaviors?\\b",
            "description": "American English? BE=behaviour",
            "topic": "wording"
      },
      {
            "enabled": true,
            "pattern": "\\b[Rr]umors?\\b",
            "description": "American English? BE=rumour",
            "topic": "wording"
      },
      {
            "enabled": true,
            "pattern": "\\b[Dd]onuts?\\b",
            "description": "American English? BE=doughnut",
            "topic": "wording"
      },
      {
            "enabled": true,
            "pattern": "\\b[Yy]ogurts?\\b",
            "description": "American English? BE=yoghurt",
            "topic": "wording"
      },
      {
            "enabled": true,
            "pattern": "\\b[Gg]rays?\\b",
            "description": "American English? BE=grey (om det inte handlar om absorberad dos)",
            "topic": "wording"
      },
      {
            "enabled": true,
            "pattern": "\\b[Ff]orward(?!s)\\b",
            "description": "American English? bör sluta med s på BE",
            "topic": "wording"
      },
      {
            "enabled": true,
            "pattern": "\\b[Tt]oward(?!s)\\b",
            "description": "American English? bör sluta med s på BE",
            "topic": "wording"
      },
      {
            "enabled": true,
            "pattern": "\\b[Rr]ightward(?!s)\\b",
            "description": "American English? bör sluta med s på BE",
            "topic": "wording"
      },
      {
            "enabled": true,
            "pattern": "\\b[Ss]ophisticated\\b",
            "description": "Använd inte om barriers"
      },
      {
            "enabled": true,
            "pattern": "\\b[Aa]dvanced\\b",
            "description": "Använd inte om barriers"
      },
      {
            "enabled": true,
            "pattern": "\\b[Ee]ffective(?:ly|ness)?\\b",
            "description": "Undvik för barriers"
      },
      {
            "enabled": false,
            "pattern": "(left|right) panel",
            "description": "Vissa dubbelfigurer har utgått"
      },
      {
            "enabled": false,
            "pattern": "pane",
            "description": "Vi skriver i regel panel"
      },
      {
            "enabled": true,
            "pattern": "\\b[Ss]ection\\.0(?:\\d|\\b)",
            "description": "Trasig referens",
            "topic": "crossref"
      },
      {
            "enabled": true,
            "pattern": "\\b(\\p{L}{2,})\\s+\\1\\b(?![-\\u2011])",
            "flags": "giu",
            "description": "upprepat ord",
            "topic": "wording"
      },
      {
            "enabled": true,
            "pattern": "\\bBiosphere synthesis(?!\\s+report\\b)",
            "description": "BS som inte följs av 'report'"
      },
      {
            "enabled": true,
            "pattern": "\\b[Cc]oncrete grout\\b",
            "description": "skriv bara grout"
      },
      {
            "enabled": false,
            "pattern": "extended SFR",
            "description": "Kan ibland räcka med bara 'SFR'"
      },
      {
            "enabled": false,
            "pattern": "[Ff]uel damage",
            "description": "?"
      },
      {
            "enabled": true,
            "pattern": "\\b[Ff]uel-damage\\b",
            "description": "Bör vara utan bindestreck?"
      },
      {
            "enabled": true,
            "pattern": "\\bSEQ\\b",
            "description": "Trasig referens",
            "topic": "crossref"
      },
      {
            "enabled": true,
            "pattern": "\\b[Hh]ittar inte\\b",
            "description": "Trasig referens",
            "topic": "crossref"
      },
      {
            "enabled": true,
            "pattern": "\\b[Ff]loor\\b",
            "description": "Kan ibland vara slab"
      },
      {
            "enabled": false,
            "pattern": "[Ss]lab",
            "description": "Bra jobbat"
      },
      {
            "enabled": false,
            "pattern": "[Rr]oof",
            "description": "Troligen OK, men Johan vill ha ceiling på vissa ställen"
      },
      {
            "enabled": false,
            "pattern": "[Cc]ompared to",
            "description": "Ska ofta vara compared with",
            "topic": "wording"
      },
      {
            "enabled": false,
            "pattern": "[Cc]ompared with",
            "description": "Ska ibland (men sällan) vara compared to",
            "topic": "wording"
      },
      {
            "enabled": true,
            "pattern": "\\b[Vv]alues in parentheses\\b",
            "description": "Troligen OK (om det inte ska vara brackets)"
      },
      {
            "enabled": true,
            "pattern": "\\b[Vv]alues in brackets\\b",
            "description": "Bör ofta vara parentheses, som är ett specialfall av brackets"
      },
      {
            "enabled": true,
            "pattern": "\\b[Aa]nnual near-field release\\b",
            "description": "Vi skriver oftast 'Annual release from the near-field'"
      },
      {
            "enabled": false,
            "pattern": "[Mm]igration",
            "description": "Lite överanvänt, kan man tycka."
      },
      {
            "enabled": true,
            "pattern": "\\b1-2BMA\\b",
            "description": "Ska vara annat streck"
      },
      {
            "enabled": true,
            "pattern": "\\b1-2BTF\\b",
            "description": "Ska vara annat streck"
      },
      {
            "enabled": true,
            "pattern": "\\b1-5BLA\\b",
            "description": "Ska vara annat streck"
      },
      {
            "enabled": true,
            "pattern": "\\bF-PSAR\\b",
            "description": "Ska oftast vara SR-PSU"
      },
      {
            "enabled": true,
            "pattern": "\\bFPSAR\\b",
            "description": "Kan vara F-PSAR, men oftast SR-PSU"
      },
      {
            "enabled": true,
            "pattern": "\\bMain report\\b",
            "description": "Ska oftast vara: Post-closure safety report"
      },
      {
            "enabled": true,
            "pattern": "\\b[Kk]aisson\\b",
            "description": "Felstavning som slunkit igenom några gånger",
            "topic": "wording"
      },
      {
            "enabled": true,
            "pattern": "\\b(?:[Kk]|[Cc])aisoon\\b",
            "description": "Felstavning som slunkit igenom några gånger",
            "topic": "wording"
      },
      {
            "enabled": true,
            "pattern": "\\b(?:[Kk]|[Cc])aison\\b",
            "description": "Felstavning som slunkit igenom några gånger",
            "topic": "wording"
      },
      {
            "enabled": true,
            "pattern": "\\b[Cc]apasity\\b",
            "description": "Felstavning som slunkit igenom några gånger",
            "topic": "wording"
      },
      {
            "enabled": true,
            "pattern": "\\b[Cc]autiuos\\b",
            "description": "Felstavning som slunkit igenom några gånger",
            "topic": "wording"
      },
      {
            "enabled": true,
            "pattern": "\\b[Cc]autius\\b",
            "description": "Felstavning som slunkit igenom några gånger",
            "topic": "wording"
      },
      {
            "enabled": true,
            "pattern": "\\b[Cc]autios\\b",
            "description": "Felstavning som slunkit igenom några gånger",
            "topic": "wording"
      },
      {
            "enabled": true,
            "pattern": "\\b[Ss]qrutinised?\\b",
            "description": "Felstavning som slunkit igenom några gånger",
            "topic": "wording"
      },
      {
            "enabled": false,
            "pattern": "Inventory report",
            "description": "Ska förmodligen vara 'SKB R-18-07'"
      },
      {
            "enabled": true,
            "pattern": "\\b[Dd]isposed of\\b",
            "description": "Det kanske räcker med 'disposed' utan 'of'"
      },
      {
            "enabled": false,
            "pattern": "\\bBMA\\b",
            "description": "Menar du verkligen BÅDA BMA"
      },
      {
            "enabled": false,
            "pattern": "\\bBLA\\b",
            "description": "Menar du verkligen ALLA BLA"
      },
      {
            "enabled": false,
            "pattern": "\\bBTF\\b",
            "description": "Menar du verkligen BÅDA BTF"
      },
      {
            "enabled": true,
            "pattern": "\\bFigur\\b",
            "description": "Fel språk? (kan vara krashad korsreferens)",
            "topic": "crossref"
      },
      {
            "enabled": true,
            "pattern": "\\bTabell\\b",
            "description": "Fel språk? (kan vara krashad korsreferens)",
            "topic": "crossref"
      },
      {
            "enabled": false,
            "pattern": "Huvudrapporten",
            "description": "?"
      },
      {
            "enabled": true,
            "pattern": "\\b[Pp]ost closure(?: safety)?\\b",
            "description": "saknas '-' ?"
      },
      {
            "enabled": false,
            "pattern": "Tables 7-4 to 7-4",
            "description": "typo i RNT (gör till pattern) ?",
            "topic": "crossref"
      },
      {
            "enabled": false,
            "pattern": "global warming",
            "description": "så heter inte basfallet längre ?"
      },
      {
            "enabled": true,
            "pattern": "\\b[Rr]eference inventory (?:at|by) 2075\\b",
            "description": "Använd: Reference inventory for"
      },
      {
            "enabled": true,
            "pattern": "\\bSR-PSU\\s+\\(PSAR\\)\\.",
            "description": "Använd: the PSAR"
      },
      {
            "enabled": true,
            "pattern": "\\bModel tools summary report\\b",
            "description": "Bör nog vara: Model tools report"
      },
      {
            "enabled": true,
            "pattern": "\\bÅstrand\\s+et\\s+al\\.\\s*\\(2021\\)",
            "description": "should be 2022",
            "topic": "citations"
      },
      {
            "enabled": true,
            "pattern": "\\bMårtensson\\s+et\\s+al\\.\\s+2021\\b",
            "description": "Ska det vara?:2022",
            "topic": "citations"
      },
      {
            "enabled": true,
            "pattern": "\\b[Ww]ith regards\\b",
            "description": "Google: 'With regard to is the only spelling of this phrase that you should use.'",
            "topic": "wording"
      },
      {
            "enabled": true,
            "pattern": "\\bFacilia\\b",
            "description": "företaget finns ej mer, ska det vara SKB,Kemakta,Kvot AB eller nåt annat?"
      },
      {
            "enabled": false,
            "pattern": "\\bSDM\\b",
            "description": "Överväg att skriva SDM-PSU"
      },
      {
            "enabled": true,
            "pattern": "\\bcalculate case\\b",
            "description": "calculation case?",
            "topic": "wording"
      },
      {
            "enabled": true,
            "pattern": "\\b[Dd]ifferences? to\\b",
            "description": "differences from?",
            "topic": "wording"
      },
      {
            "enabled": true,
            "pattern": "\\b[Dd]oses for humans\\b",
            "description": "doses to humans?",
            "topic": "wording"
      },
      {
            "enabled": true,
            "pattern": "\\brates for non-human\\b",
            "description": "rates to non-human?",
            "topic": "wording"
      },
      {
            "enabled": false,
            "pattern": "are covered",
            "description": "are to be covered?"
      },
      {
            "enabled": false,
            "pattern": "are disposed",
            "description": "are to be disposed?"
      },
      {
            "enabled": false,
            "pattern": "are installed",
            "description": "are to be installed ?"
      },
      {
            "enabled": true,
            "pattern": "\\b[Cc]riterions\\b",
            "description": "criteria",
            "topic": "wording"
      },
      {
            "enabled": true,
            "pattern": "\\b[Ff]orecasted\\b",
            "description": "forecast?",
            "topic": "wording"
      },
      {
            "enabled": true,
            "pattern": "\\brepresented with\\b",
            "description": "represented by? om det handlar om compartments"
      },
      {
            "enabled": true,
            "pattern": "\\bembayments?\\b",
            "description": "bay"
      },
      {
            "enabled": true,
            "pattern": "\\b[Uu]nclosed repository\\b",
            "description": "ska vara: unsealed repository"
      },
      {
            "enabled": true,
            "pattern": "\\b[Ss]ections?\\s+[0-9]+(?![0-9.])\\b",
            "description": "Section där det borde vara Chapter?",
            "topic": "crossref"
      },
      {
            "enabled": true,
            "pattern": "\\b[Cc]hapters?\\s+[0-9]+\\.[0-9]+\\b",
            "description": "Chapter där det borde vara Section?",
            "topic": "crossref"
      },
      {
            "enabled": true,
            "pattern": "\\b[Ss]eabed\\b",
            "description": "Använd: sea om submerged är det som avses"
      },
      {
            "enabled": true,
            "pattern": "\\bSFR is submerged\\b",
            "description": "Kan behöva omformuleras"
      },
      {
            "enabled": true,
            "pattern": "\\b[Aa]ssessment time\\b",
            "description": "Använd helst: asessment period (undvik: time period,time frame eller time span )"
      },
      {
            "enabled": true,
            "pattern": "\\bdemonstrating fulfilment\\b",
            "description": "Ändra RNT-rapport beskrivningen? (Är listan med huvudreferenser uppdaterad)"
      },
      {
            "enabled": false,
            "pattern": "Model tools summary report",
            "description": "Model tools report?"
      },
      {
            "enabled": false,
            "pattern": "Assessment activities and input data report",
            "description": "Activities and input data report?"
      },
      {
            "enabled": true,
            "pattern": "\\bFEP-report\\b",
            "description": "FEP report?"
      },
      {
            "enabled": true,
            "pattern": "\\bFHA-report\\b",
            "description": "FHA report?"
      },
      {
            "enabled": true,
            "pattern": "\\bPost-closure safety Report\\b",
            "description": "Det bör vara litet r"
      },
      {
            "enabled": true,
            "pattern": "\\bActivities and input data Report\\b",
            "description": "Det bör vara litet r"
      },
      {
            "enabled": true,
            "pattern": "\\bWaste process Report\\b",
            "description": "Det bör vara litet r"
      },
      {
            "enabled": true,
            "pattern": "\\bBarrier process Report\\b",
            "description": "Det bör vara litet r"
      },
      {
            "enabled": true,
            "pattern": "\\bBiosphere synthesis Report\\b",
            "description": "Det bör vara litet r"
      },
      {
            "enabled": true,
            "pattern": "\\bClimate Report\\b",
            "description": "Det bör vara litet r"
      },
      {
            "enabled": true,
            "pattern": "\\bData Report\\b",
            "description": "Det bör vara litet r"
      },
      {
            "enabled": true,
            "pattern": "\\bFEP Report\\b",
            "description": "Det bör vara litet r"
      },
      {
            "enabled": true,
            "pattern": "\\bFHA Report\\b",
            "description": "Det bör vara litet r"
      },
      {
            "enabled": true,
            "pattern": "\\bGeosphere process Report\\b",
            "description": "Det bör vara litet r"
      },
      {
            "enabled": true,
            "pattern": "\\bInitial state Report\\b",
            "description": "Det bör vara litet r"
      },
      {
            "enabled": true,
            "pattern": "\\bModel tools Report\\b",
            "description": "Det bör vara litet r"
      },
      {
            "enabled": true,
            "pattern": "\\bRadionuclide transport Report\\b",
            "description": "Det bör vara litet r"
      },
      {
            "enabled": true,
            "pattern": "\\b[Ff]low barriers?\\b",
            "description": "Hydraulic barriers?"
      }
];

    /*
      Patterns that indicate likely malformed in-text citations. These rules
      are intentionally separate from normal citation extraction so they can
      report suspicious text without changing cross-reference results.
    */
    const POTENTIAL_INVALID_CITATION_RULES = [
      /* Clearly malformed variants of "Surname et al. (2024)". */
      {
        pattern: String.raw`\b[\p{L}][\p{L}'’\-]{0,24}\s+et\.al\.?\s*\((?:1[89]|20)\d{2}(?:,\s*(?:1[89]|20)\d{2})*\)`,
        description: 'Use “et al.” rather than “et.al.”.'
      },
      {
        pattern: String.raw`\b[\p{L}][\p{L}'’\-]{0,24}\s+et\.\s+al\.?\s*\((?:1[89]|20)\d{2}(?:,\s*(?:1[89]|20)\d{2})*\)`,
        description: 'Remove the period after “et”; write “et al.”.'
      },
      {
        pattern: String.raw`\b[\p{L}][\p{L}'’\-]{0,24}\s+et\s+al(?!\.)\s*\((?:1[89]|20)\d{2}(?:,\s*(?:1[89]|20)\d{2})*\)`,
        description: 'Add a period after “al”; write “et al.”.'
      },

      /* Punctuation that is normally not used in narrative citations. */
      {
        pattern: String.raw`\b[\p{L}][\p{L}'’\-]{0,24},\s*\((?:1[89]|20)\d{2}\)`,
        description: 'Possible stray comma between the author name and the parenthesized year.'
      },
      {
        pattern: String.raw`\b[\p{L}][\p{L}'’\-]{0,24}\s+&\s+[\p{L}][\p{L}'’\-]{0,24}\s*\((?:1[89]|20)\d{2}\)`,
        description: 'In narrative text, use “and” rather than “&” between two authors.'
      },
      {
        pattern: String.raw`\b[\p{L}][\p{L}'’\-]{0,24},\s+and\s+[\p{L}][\p{L}'’\-]{0,24}\s*\((?:1[89]|20)\d{2}\)`,
        description: 'Possible unnecessary comma before “and” in a two-author narrative citation.'
      },

      /* Typographical damage to an SKB report number. The number itself may be
         written either way round — "SKB (TR-14-09)" and "(SKB TR-14-09)" are
         both correct — so only malformed numbers are reported here. */
      {
        pattern: String.raw`\bSKB\s+${SKB_REPORT_SERIES}\s+\d{2,}-\d+\b`,
        description: 'A hyphen appears to be missing between the report series and year, for example “SKB TR-23-01”.'
      },
      {
        pattern: String.raw`\bSKB\s+${SKB_REPORT_SERIES}-\d{2,}\s+-?\s*\d+\b`,
        description: 'The SKB report number contains suspicious whitespace around its second hyphen.'
      },

      /* Kept for possible future use, but disabled because these are valid. */
      {
        enabled: false,
        id: 'citation-citation-place-the-report-number-directly-after-skb-for-example-skb',
        legacyIds: ['citation-u5r7dl'],
        pattern: String.raw`\bSKB\s*\(\s*${SKB_REPORT_NUMBER}\s*\)`,
        description: 'Disabled: an SKB report may be cited as “SKB (TR-14-09)” or as “(SKB TR-14-09)”; both are correct.'
      },
      {
        enabled: false,
        pattern: String.raw`\b[\p{L}][\p{L}'’\-]{0,24}\s*\((?:1[89]|20)\d{2}\)`,
        description: 'Disabled: a single-author narrative citation such as “Smith (2020)” is valid.'
      },
      {
        enabled: false,
        pattern: String.raw`\b[\p{L}][\p{L}'’\-]{0,24}\s+and\s+[\p{L}][\p{L}'’\-]{0,24}\s*\((?:1[89]|20)\d{2}\)`,
        description: 'Disabled: a two-author narrative citation such as “Smith and Jones (2020)” is valid.'
      },
      {
        enabled: false,
        pattern: String.raw`\(\s*SKB\s+${SKB_REPORT_NUMBER}\s*\)`,
        description: 'Disabled: a correctly formed SKB report citation may validly occur inside sentence-level parentheses.'
      }
    ];

    /* The topics findings are sorted under, in the order the page shows them. */
    const RULE_TOPICS = Object.freeze({
      match: 'Citations and the list',
      list: 'Reference list as written',
      citations: 'Citations as written',
      crossref: 'Figures, tables and sections',
      numbers: 'Numbers, units and chemistry',
      wording: 'Spelling and wording',
      typography: 'Typography and headings',
      terminology: 'Project terminology',
      own: 'Rules of your own'
    });

    /* The three SKB guides the official rules come from. */
    const SKB_RULE_SOURCES = Object.freeze({
      references: 'Angivande av referenser i publika rapporter inklusive engelsk guide',
      handbook: 'Skrivhandboken – En guide för skrivregler på SKB',
      technical: 'Fördjupade skrivregler för publika rapporter: storheter, enheter, matematik och kemi samt språk',
      /* Not in the guides: this page's own look at the document's numbering
         and at its parentheses. */
      page: 'The document itself'
    });
    const SKB_GUIDE_NUMBERS = Object.freeze({ references: '1215757', handbook: '1715629', technical: '1469987' });

    /* A number as a report writes it: 5, 2.5, 2,5, 10 000 with any space. */
    const NUMBER = String.raw`\d+(?:[.,]\d+)*(?:[ \u00a0\u2009\u202f]\d{3}(?!\d))*(?:[.,]\d+)?`;
    /* The unit symbols that follow one. The micro sign has two code points. */
    const LONG_UNIT = String.raw`(?:kg|mg|[µμ]g|ng|km|cm|dm|mm|[µμ]m|nm|ha|mL|ml|[µμ]L|ms|min|Hz|kHz|MHz|Pa|kPa|MPa|GPa|kN|MN|mV|kV|mA|kW|MW|GW|kWh|MWh|GWh|TWh|kJ|MJ|mol|mmol|kmol|[µμ]mol|Bq|kBq|MBq|GBq|TBq|PBq|Gy|mGy|[µμ]Gy|Sv|mSv|[µμ]Sv|eV|keV|MeV|MWd)`;
    const UNIT = String.raw`(?:${LONG_UNIT}|m|g|s|h|d|V|A|W|J|K|L|N)`;

    /*
      High-confidence text checks derived from the three official SKB guides,
      each group from one section of one guide (at) and on one topic. Beside
      its pattern a rule may have
        language  'en' or 'sv': only where the text is in that language;
        where     'text' or 'table': only outside, or only in, a table;
        needs     what the document must let it see (FULL_CAPABILITIES);
        custom    a test of its own in findOfficialSkbTextIssues.
    */
    const guideRules = (source, at, topic, rules) => rules.map(rule => ({ source, at, topic, ...rule }));
    const OFFICIAL_SKB_TEXT_RULES = [
      /* ── 1469987, numbers and units ── */
      ...guideRules('technical', '3.1', 'numbers', [
        { pattern: String.raw`${NUMBER}[ \t\u2009]*(?:%|‰)`, description: 'Use a non-breaking space between a number and % or ‰.', needs: 'space-characters' },
        { pattern: String.raw`${NUMBER}[ \t\u2009]*°C`, description: 'Use a non-breaking space between the number and °C.', needs: 'space-characters' },
        { pattern: String.raw`(?<![\p{L}\d.,])${NUMBER}[ \t\u2009]*${UNIT}[23²³]?(?:/\p{L}{1,4}[23²³]?)?(?![\p{L}\d])`, description: 'Use a non-breaking space between a numerical value and a unit symbol.', custom: 'not-a-nuclide', needs: 'space-characters' },
        { id: 'technical-scientific-notation-e', pattern: String.raw`(?<![\p{L}\d.,])\d+(?:[.,]\d+)?[eE][+−-]?\d+(?![\p{L}\d])`, where: 'text', description: 'Do not use E notation in running text; use × 10 with an exponent.' },
        { id: 'technical-scientific-notation-e-table', pattern: String.raw`(?<![\p{L}\d.,])\d+(?:[.,]\d+)?[eE][+−-]?\d+(?![\p{L}\d])`, where: 'table', severity: 'review', description: 'A table writes numbers with E notation. The guide wants × 10 with an exponent, but accepts E in a long table brought in from, for example, Excel.' },
        { pattern: String.raw`(?<![\d.,])[1-9]\d{0,2}(?:,\d{3})+(?![\d,])`, description: 'Use spaces, not commas, as thousands separators.', language: 'en' },
        { pattern: String.raw`(?<![\p{L}\d.,\-–/:#_])(?<!(?<!\p{L})(?:SKBdoc|SKBmod|[Dd]ok(?:ument)?|[Dd]oc(?:ument)?|[Ii][Dd]|[Nn]os?|[Nn]r|ISO|IEC|EN|SS|SIS|ASTM|DIN|SFS|ISBN|ISSN|[Pp]roject|[Pp]rojekt|[Rr]eport|[Rr]apport|[Vv]er|[Vv]ersion|[Jj]obs?|pp?|sid|s|tel|Tel|phone)[.:]?\s{0,2}(?:\d+[,;]?\s+(?:(?:and|och)\s+)?)?)[1-9]\d{4,}(?:\.\d+)?(?=[ \u00a0]?(?:%|‰|°C)|[ \u00a0](?:AD|BC|BP|${UNIT}|(?!ver|in\b|och\b|and\b|is\b)\p{Ll}{2,})(?![\p{L}\d]))`, severity: 'review', custom: 'body-text', description: 'Divide a number of five digits or more into groups of three with spaces, for example 45 000.' },
        { pattern: String.raw`\b(?:from|between)\s+[-+−]?${NUMBER}\s*[–-]\s*[-+−]?${NUMBER}(?![\d-]|[.,]\d)`, description: 'Do not combine “from” or “between” with a dash range; use “from … to” or “between … and”.' },
        { pattern: String.raw`(?<![\p{L}\d.,–-])\d+(?:[.,]\d+)*\s+[–—-]\s+\d+(?:[.,]\d+)*(?![\p{L}\d]|[.,]\d)`, description: 'Write a range with an en dash and no surrounding spaces, for example 2001–2004 and Sections 4.1–4.3.' },
        { pattern: String.raw`(?<![\p{L}\d.,])\d+(?:[.,]\d+)?\s*[xX]\s*10(?:\^[-+−]?\d+|[-+−–]\d+|[⁰¹²³⁴⁵⁶⁷⁸⁹⁻]+|[1-9]\d?(?!\d))`, description: 'Use the multiplication sign ×, not the letter x, in scientific notation.' },
        { pattern: String.raw`(?<![\p{L}\d.,])\d+(?:[.,]\d+)?\s*[xX]\s*(?!10[⁰¹²³⁴⁵⁶⁷⁸⁹^])\d+(?:[.,]\d+)?(?![\p{L}\d])`, description: 'Use the multiplication sign × between numbers, not the letter x.' },
        { pattern: String.raw`(?<![\p{L}\d.,])\d+(?:[.,]\d+)?\s*[∙·]\s*\d+(?:[.,]\d+)?(?![\p{L}\d])`, description: 'Multiply numbers with the multiplication sign ×, not a half-high dot.' },
        { pattern: String.raw`(?<=[\s(])\.\d+`, description: 'Write the integer zero in a decimal number between 0 and 1, for example 0.25.' },
        { pattern: String.raw`(?<![\p{L}\d.,])\d+(?:[.,]\d+)?\s*–\s*\d+(?:[.,]\d+)?\s*×\s*10`, description: 'Use “to”, not an en dash, for a range written with powers of ten, and write out both values.' },
        { pattern: String.raw`(?<![\p{L}\d.,–-])[−<>~∼≈-]\s?\d+(?:[.,]\d+)?\s*–\s*[+−<>~∼≈-]?\s?\d+(?:[.,]\d+)?|(?<![\p{L}\d.,–-])\d+(?:[.,]\d+)?\s*–\s*[−<>~∼≈]\s?\d+(?:[.,]\d+)?`, description: 'Use “to”, not an en dash, when a value in a range is negative or carries a modifying sign.' },
        { pattern: String.raw`(?<![\p{L}\d.,])\d+(?:[.,]\d+)?\s*–\s*\d+(?:[.,]\d+)?\s+(?:million|billion|thousand|miljoner|miljarder)\b`, description: 'Use “to”, not an en dash, when numbers combine digits and words, and write out both values.' },
        { pattern: String.raw`(?<![\d,.])(?:\d{1,3},\d{1,2}|0,\d{3,})(?![\d,]|-\p{L})`, description: 'Use a point as the decimal separator in English text; a comma is the Swedish decimal separator.', severity: 'review', language: 'en' },
        { pattern: String.raw`(?<![\p{L}\d.,-])\d+(?:[.,]\d+)?[-‐‑](?:${LONG_UNIT}|m)(?![\p{L}\d])`, description: 'Write a number and a unit symbol with a space also before a noun, for example a 5 kg weight.', language: 'en' }
      ]),
      ...guideRules('technical', '2.1', 'numbers', [
        { pattern: String.raw`\b(?:a few|several|many|some|ett fåtal|några)\s+(?:mm|cm|km|kg|mg|µg|ml|mL|nm|µm|kW|MW|kJ|MJ)\b`, flags: 'giu', description: 'Use the unit name, not the unit symbol, when the unit is not preceded by a number.' },
        { pattern: String.raw`(?<![\p{L}\d.,])\d+(?:[.,]\d+)?\s*([A-Za-zµμΩ°]{1,4})\s*[–-]\s*\d+(?:[.,]\d+)?\s*\1(?![\p{L}\d])`, description: 'Give the unit symbol only at the end of a range, for example 30–50 mA.' },
        { pattern: String.raw`(?<![\/:\w])(?:${UNIT}|a|yr?|year|person)[23²³]?\/(?:${UNIT}|a|yr?|year|person)[23²³]?\/(?:${UNIT}|a|yr?|year|person)[23²³]?(?![\/\w])`, description: 'No unit expression may contain more than one solidus; use negative exponents or parentheses.' },
        { pattern: String.raw`(?<![\p{L}\d.,])\d+(?:[.,]\d+)?\s*(?:kgs|kms|cms|mms|mols|secs|hrs|Ls|mLs)\b`, description: 'Unit symbols take no plural ending.' }
      ]),
      ...guideRules('technical', '4.4', 'numbers', [
        { pattern: String.raw`(?<=^|[\s(])[<>≤≥≈≠=±~∼]${NUMBER}`, custom: 'not-raised', description: 'Only + and − are written against the number. Every other mathematical sign takes a space, for example “pH < 7” and “≈ 100 m”.' },
        { pattern: String.raw`\b(?:where|Where|där|Där)\s+[\p{L}][\p{L}\d]{0,3}\s*=\s*[\p{L}]{3,}`, description: 'Write “is” rather than an equals sign when explaining a quantity symbol in running text.' }
      ]),
      ...guideRules('technical', 'appendix 3', 'numbers', [
        { pattern: String.raw`(?:^|\s)(?:<<|>>)(?=\s|\d|\p{L})`, description: 'Use ≪ or ≫, not two angle brackets.' },
        { pattern: String.raw`\d\s*•\s*\d`, description: 'Use the half-high dot ∙ or the multiplication sign ×, not a bullet •.' },
        { pattern: String.raw`(?<![\p{L}\d.,])\d+(?:[.,]\d+)?\s*(?:[oO0]C\b|[º˚]\s?C?)`, description: 'Use the degree sign in °C, not the letter o or the digit 0.' },
        { pattern: String.raw`∅`, description: 'Use ⌀ for a diameter and φ for the Greek letter; ∅ is the empty set.' },
        { pattern: String.raw`(?<![\p{L}\d.,])\d+(?:[.,]\d+)?\s*u(?:m|s|g|L|mol|F|A|V|W|Sv|Gy|S)\b`, description: 'The micro prefix is µ, not the letter u; write µm, µg, µs.' },
        { pattern: String.raw`(?<=(?:^|[\s(=<>≤≥≈±~]))(?<!\d\s)[-–]\d+(?:[.,]\d+)?(?![\p{L}\d]|[-–/]\d|[.,]\d)`, severity: 'review', custom: 'not-raised', description: 'Write a negative number with the minus sign −, not with a hyphen or a dash.' }
      ]),

      /* ── 1469987, section 5: chemistry ── */
      ...guideRules('technical', '5', 'numbers', [
        { pattern: String.raw`\b[A-Z][A-Za-z0-9]*\s*[×x*]\s*\d*H2O\b`, description: 'Write water of crystallisation with a half-high dot surrounded by spaces, for example CuSO4 ∙ 5H2O.' },
        { pattern: String.raw`\b[A-Z][A-Za-z0-9]*[∙·]\d*H2O\b`, description: 'Surround the half-high dot with spaces in water of crystallisation, for example CuSO4 ∙ 5H2O.' },
        { pattern: String.raw`↔`, description: 'Use ⇄ for a reaction that runs in both directions, not ↔.', severity: 'review' }
      ]),
      ...guideRules('technical', '5', 'wording', [
        { pattern: String.raw`\b[Ss]ulph(?:ur|ate|ide|uric|urous|ite)\w*\b`, description: 'IUPAC spelling is used for this element: write sulfur, sulfate, sulfide, sulfuric. Section 5 of the guide overrides the British spelling listed in section 6.1.5.' },
        { pattern: String.raw`\b[Cc]esium\b`, description: 'IUPAC spelling is used for this element: write caesium.' },
        { pattern: String.raw`\b[Aa]luminum\b`, description: 'IUPAC spelling is used for this element: write aluminium.' },
        { pattern: String.raw`\b[Pp]hosphorous\s+(?:acid|content|concentration|release|transport|species|budget)\b`, description: 'The element is phosphorus; phosphorous is the adjective. Check which is intended.', severity: 'review' }
      ]),

      /* ── 1469987, section 6.1: SKB writes British English ── */
      ...guideRules('technical', '6.1', 'wording', [
        { pattern: String.raw`\b(?:colors?|colored|coloring|labor|labors|behaviors?|flavors?|odors?|harbors?|honors?|humors?|neighbors?|rumors?|splendor)\b`, description: 'American spelling: British English writes -our (colour, labour, behaviour).' },
        { pattern: String.raw`\b(?:meters?|liters?|centers?|centered|centering|calibers?|fibers?|maneuvers?|specters?|lusters?|somber|theaters?|saltpeter|meager|ocher)\b`, description: 'American spelling: British English writes -re (metre, litre, centre, fibre). Note that words ending in -meter, such as thermometer, keep -er.' },
        { pattern: String.raw`\b(?:real|recogn|critic|emphas|util|summar|minim|standard|styl|character|local|organ|normal|optim|visual|final|initial)(?:ize|izes|ized|izing|ization|izations)\b`, description: 'American spelling: British English prefers -ise and -isation (realise, minimise, standardisation).' },
        { pattern: String.raw`\b(?:analyz|catalyz|hydrolyz|paralyz)(?:e|es|ed|ing|er)?\b`, description: 'American spelling: British English writes -yse (analyse, catalyse, hydrolyse).' },
        { pattern: String.raw`\b(?:analogs?|catalogs?|dialogs?)\b`, description: 'American spelling: British English writes -ogue (analogue, catalogue, dialogue).' },
        { pattern: String.raw`\b(?:defense|offense|pretense)s?\b`, description: 'American spelling: British English writes -ence (defence, offence, pretence).' },
        { pattern: String.raw`\b(?:archeolog|paleontolog|paleo|medieval|encyclopedia)\w*\b`, description: 'American spelling: British English keeps ae or oe (archaeology, palaeontology, mediaeval, encyclopaedia).' },
        { pattern: String.raw`\b(?:modeling|modeled|labeled|labeling|traveled|traveler|traveling|canceled|canceling|counselor|equaling|signaled|signaling|totaled|fueled|fueling)\b`, description: 'American spelling: British English doubles the final l (modelling, labelled, traveller, cancelled).' },
        { pattern: String.raw`\b(?:aging|sizable|salable)\b`, description: 'American spelling: British English keeps the silent e (ageing, sizeable, saleable).' },
        { id: 'official-technical-american-spelling-british-english-writes-mould-grey-artefa', pattern: String.raw`\b(?:molds?|molded|molding|grays?|grayish|artifacts?|oriented|tires?)\b`, description: 'American spelling: British English writes mould, grey, artefact, orientated, tyre. Check which sense is intended.' }
      ].map(rule => ({ flags: 'gu', severity: 'review', language: 'en', ...rule }))),

      /* ── 1469987, sections 6.2–6.6: abbreviations, dashes, capitals ── */
      ...guideRules('technical', '6.2.1', 'wording', [
        { pattern: String.raw`\b(?:E\.g\.|I\.e\.)`, description: 'Do not begin a sentence with e.g. or i.e.; spell out “For example” or rewrite.' },
        { pattern: String.raw`\be\.g\.,`, description: 'In British English, do not place a comma directly after e.g.' },
        { pattern: String.raw`\bi\.e\.,`, description: 'In British English, do not place a comma directly after i.e.' },
        { pattern: String.raw`\bcf\.,`, description: 'In British English, do not place a comma directly after cf.' },
        { pattern: String.raw`(?<=[\p{L}\d%)\]]\s)(?<!\b[Ss]ee\s)(?:e\.g\.|i\.e\.|cf\.)`, description: 'Put a comma, a dash or a parenthesis before e.g., i.e. and cf.', severity: 'review', language: 'en' },
        { pattern: String.raw`\be\.g\.[^.!?]{0,80}\betc\.`, description: 'Do not use etc. in a list introduced by e.g.' },
        { pattern: String.raw`\bi\.e\.[^.!?]{0,80}\betc\.`, description: 'Do not use etc. in a list introduced by i.e.' },
        { id: 'official-technical-the-abbreviation-etc-must-end-with-a-period-and-should-be', pattern: String.raw`\betc\b(?!\.)|(?<=[\p{L}\d%)\]]\s)etc\.`, description: 'The abbreviation etc. ends with a full stop and is always preceded by a comma.', language: 'en' },
        { pattern: String.raw`,\s*e\.g\.(?=\s*$|\s+[A-ZÅÄÖ])`, description: 'Do not end a sentence with e.g.; the examples belong after it.' }
      ]),
      ...guideRules('technical', '6.2.2', 'numbers', [
        { pattern: String.raw`(?<![\p{L}\d.,])\d+(?:BC|AD|BP)\b`, description: 'Leave a space between the year and BC, AD or BP.' }
      ]),
      ...guideRules('technical', '6.3', 'typography', [
        { pattern: String.raw`\b\d{1,2}\s+\p{L}{3,}–\d{1,2}\s+\p{L}{3,}|\b\d+\s+(?:BC|AD|BP)–\d`, description: 'Space the en dash when either side of the range contains a space, for example “29 September – 2 October”.' }
      ]),
      ...guideRules('technical', '6.4', 'typography', [
        { pattern: String.raw`\b(?:figures?|tables?|chapters?|sections?)\s+[A-Z]?\d+(?:[.\-–]\d+)*|\bappendi(?:x|ces)\s+(?:[A-Z]\b|[A-Z]?\d+)`, description: 'A numbered Figure, Table, Chapter, Section or Appendix starts with a capital letter in English.', language: 'en' }
      ]),
      ...guideRules('technical', '6.6', 'wording', [
        { pattern: String.raw`\b(?:and/or)\b`, description: 'Avoid “and/or”; rewrite with “or both” or another unambiguous construction.' },
        { pattern: String.raw`\b(?:wasn't|weren't|isn't|aren't|doesn't|don't|didn't|can't|couldn't|shouldn't|wouldn't|hasn't|haven't|hadn't)\b`.replaceAll("'", "['’]"), flags: 'giu', description: 'Avoid contracted forms in scientific text.' }
      ]),

      /* ── 1715629, the writing handbook ── */
      ...guideRules('handbook', '7.6', 'numbers', [
        /* In Swedish the groups are separated by spaces, and a comma is the
           decimal sign. A group never starts with 0 ("0.001" is a decimal),
           and the number must stand in running text: a bare table cell
           carries no reliable language, and SKB's templates mark such cells
           Swedish in English reports. */
        { pattern: String.raw`(?<=\p{L}[^.!?]{0,60}\s)[1-9]\d{0,2}(?:\.\d{3})+(?![\d.,])`, description: 'Use spaces, not full stops, between groups of digits, for example 10 000.', language: 'sv', severity: 'review' }
      ]),
      ...guideRules('handbook', '11.2', 'numbers', [
        { pattern: String.raw`\b(?:[Ff]rån|[Mm]ellan)\s+[-+−]?\d+(?:[.,]\d+)?\s*[–-]\s*[-+−]?\d+(?:[.,]\d+)?(?![\d-])`, description: 'Do not combine “från” or “mellan” with an en dash; write “mellan 13 och 14” or “13–14”.', language: 'sv' }
      ]),
      ...guideRules('handbook', '11.3', 'typography', [
        { pattern: String.raw`[\p{L}\d]+\s+/\s+[\p{L}\d]+`, description: 'A solidus is never surrounded by spaces.', severity: 'review' }
      ]),
      ...guideRules('handbook', '7.3', 'typography', [
        { pattern: String.raw`"[^"]{1,200}"|"`, description: 'Use typographic quotation marks (” ” in Swedish), not the straight ASCII quotation mark.', severity: 'review' }
      ]),
      ...guideRules('handbook', '7.4', 'wording', [
        { pattern: String.raw`\b(?:SKB|SSM|OKG)('s|´s|’s)\b`, description: 'In Swedish, write the genitive with colon and s, for example SKB:s.', language: 'sv' },
        { pattern: String.raw`\b(?:t\.ex\.|bl\.a\.|d\.v\.s\.|m\.fl\.|o\.s\.v\.|fr\.o\.m\.|t\.o\.m\.|m\.m\.)`, flags: 'giu', description: 'SKB writes abbreviations without full stops: t ex, bl a, dvs, m fl, osv.', language: 'sv' }
      ]),
      ...guideRules('handbook', '7.5', 'wording', [
        { pattern: String.raw`\b[Ii]dag\b`, description: 'Write “i dag” as two words.' },
        { pattern: String.raw`\b[Ii]stället\b`, description: 'Write “i stället” as two words.' },
        { pattern: String.raw`\b[Ss]kall\b`, description: 'SKB recommends “ska” rather than “skall”.' },
        { pattern: String.raw`\b[Tt]idplan(?:en|er|erna|s)?\b`, description: 'Use “tidsplan” rather than “tidplan”.' },
        { pattern: String.raw`\b[Hh]uvudtidsplan(?:en|er|erna|s)?\b`, description: 'Use “huvudtidplan”, which is the dominant form.' },
        { pattern: String.raw`\b[Hh]emsida(?:n|or|orna)?\b`, description: 'Use “webbplats” rather than “hemsida”.' },
        { pattern: String.raw`\b[Mm]ail(?:et|en|ar)?\b`, description: 'Use “mejl” or “e-post” rather than “mail”.' },
        { pattern: String.raw`\b[Uu]tbränt kärnbränsle\b`, description: 'Use “använt kärnbränsle”.' },
        { pattern: String.raw`\b[Uu]ttjänt\s+kärnbränsle\b`, description: 'Use “använt kärnbränsle”.' },
        { pattern: String.raw`\b[Ss]kippschakt\b`, description: 'Use “skipschakt”.' },
        { pattern: String.raw`\b[Pp]ressrelease\b`, description: 'Use “pressmeddelande”.' },
        { pattern: String.raw`\b[Bb]ränsleflask(?:a|an|or|orna)\b`, description: 'Use “transportbehållare för använt kärnbränsle”.' },
        { pattern: String.raw`\b[Rr]adioaktiv\s+strålning\b`, description: 'The source is radioactive, not the radiation: write “joniserande strålning” or “strålning från radioaktiva ämnen”.' }
      ].map(rule => ({ language: 'sv', ...rule }))),
      ...guideRules('handbook', '7.1', 'typography', [
        { pattern: String.raw`(?<=[\p{L}\d,;)]\s+)(?:Miljöbalken|Kärntekniklagen|Strålskyddslagen|Kärnteknikförordningen)\b`, description: 'Names of laws are written with a lower-case initial: miljöbalken, kärntekniklagen.', severity: 'review', language: 'sv' }
      ]),
      ...guideRules('handbook', '12', 'typography', [
        { pattern: String.raw`(?<=[\p{L}\d,;)]\s+)(?:Figur|Tabell)\s+\d+(?:[.\-–]\d+)*`, description: 'In Swedish running text, write numbered references with lower-case “figur” and “tabell”.', language: 'sv' },
        { pattern: String.raw`\b(?:figur|tabell)\s+\d+(?:[.\-–]\d+)*`, description: 'In English running text, write numbered references as “Figure” and “Table”.', language: 'en' }
      ]),
      ...guideRules('handbook', '18', 'wording', [
        { pattern: String.raw`\b(?:CLAB|ClAB|clab)\b`, description: 'The facility name is written “Clab”.' },
        { pattern: String.raw`\bSKB\s+AB\b`, description: 'The company designation AB is used only with the full name Svensk Kärnbränslehantering AB; the abbreviation is SKB alone.' },
        { pattern: String.raw`\bForsmark\s+Kraftgrupp\b`, description: 'The owner’s name is Forsmarks Kraftgrupp AB.' },
        { pattern: String.raw`\bOKG\s+AB\b`, description: 'In legal contexts the owner’s name is OKG Aktiebolag, not OKG AB.' }
      ]),
      ...guideRules('handbook', '19', 'typography', [
        { pattern: String.raw`(?<=\p{L}[^.!?]{0,80}\s\(?)(?<![\d/-])(?:19|20)\d{2}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\d|3[01])(?![\d-])`, where: 'text', custom: 'body-text', severity: 'review', description: 'Write a date in running text in words, for example 23 April 2020.' }
      ]),

      /* ── 1215757, appendix 2: the in-text citation errors the guide lists ── */
      ...guideRules('references', 'appendix 2', 'citations', [
        { pattern: String.raw`\b((?:1[89]|20)\d{2})[a-z]\s*,\s*\1[a-z]\b`, description: 'Do not repeat the year for works by the same author in the same year; write “(1993a, b)”.' },
        { pattern: String.raw`\([^()]*\((?:1[89]|20)\d{2}[a-z]?\)[^()]*\)`, description: 'Do not put the year in a second pair of parentheses inside a citation; write “(see van der Wal et al. 2001)”.' },
        { pattern: String.raw`\b(?:[Aa]ccording to|[Bb]ased on|[Ee]nligt)\s+\((?=[^()]{0,60}(?:1[89]|20)\d{2})`, description: 'When the author’s name is part of the sentence, only the year belongs in parentheses; write “According to Brydsten (2009)”.' },
        { pattern: String.raw`\b(?:Chapters?|Sections?|Figures?|Tables?|Appendix|Appendices|Kapitel|Avsnitt|Bilaga)\s+\d+(?:[.\-]\d+)*(?:\s*[–-]\s*\d+(?:[.\-]\d+)*)?\s+(?:of|in|i)\s+[A-ZÅÄÖÀ-Þ][^()]{0,40}\((?:1[89]|20)\d{2}`, description: 'Put a precise location after the year inside the parentheses; write “Holmén (2005, Chapter 5)”.' }
      ])
    ];

    /*
      The rules that are checked by code rather than by a pattern: what each
      says, and where its guide says it. A finding may say more of its own
      place (ruleIssue in skbref-checks.js). also: what the rule says in a
      report in the other language.
    */
    const CODED_CHECKS = (() => {
      const from = (source, at, topic, checks) => Object.fromEntries(Object.entries(checks).map(([name, check]) => [name, { source, at, topic, ...check }]));
      return {
        /* ── A citation against the list ── */
        ...from('references', '5', 'match', {
          notListed: { id: 'match-cited-not-listed', description: 'A source cited in the text is not in the reference list.' },
          citedOtherwise: { id: 'match-cited-otherwise', description: 'A citation is written differently from its entry in the reference list.' },
          notCited: { id: 'match-listed-not-cited', description: 'An entry of the reference list is not cited in the text.' },
          citedAlike: { id: 'match-entries-cited-alike', description: 'Two entries of the reference list would be cited in the same way.' }
        }),
        ...from('page', '', 'match', {
          noList: { id: 'match-no-list', severity: 'review', description: 'There is no reference list to compare the citations with.' },
          zoteroNotUpdated: { id: 'match-zotero-not-updated', description: 'Zotero has not updated the report: its automatic updates are switched off.' }
        }),

        /* ── The citations as they are written ── */
        ...from('references', 'appendix 2', 'citations', {
          commaBeforeYear: { description: 'Do not place a comma between the author name and publication year in an SKB Harvard in-text citation.' },
          semicolon: { description: 'Separate different sources with commas, not semicolons, in an SKB Harvard citation; the same between a source and its page or section.' },
          ownPart: { description: 'Name the part of this report first and join it to the source with “and”, for example “(see Section 2.5 and Lin et al. 2006)”.' },
          uprightEtAl: { description: 'Write et al. in upright (roman) type, never in italics.' }
        }),
        ...from('references', '3.2.1', 'citations', {
          ampersand: { description: 'Use “and”, not &, between two authors in an English in-text citation.', also: 'Use “och”, not &, between two authors in a Swedish in-text citation.' },
          editorSuffix: { description: 'Do not include the editor suffix “(ed)” in an in-text citation; cite the editor surname and year only.' },
          pageStop: { description: 'Write p or pp without a period in an English page citation.' },
          pageCount: { description: 'Write p before one page and pp before several, for example p 112 and pp 34–36.' },
          yearOrder: { description: 'Give the years of one author in order, the earliest first.' },
          quotationPage: { severity: 'review', description: 'Give the page a quotation is taken from, for example (Hernqvist 2009, p 9).' },
          inParentheses: { id: 'citation-in-parentheses', severity: 'review', description: 'Write a citation in parentheses, “(Wiley 1995)”, or its year where the author is named in the sentence, “Wiley (1995)”.' },
          spokenForm: { id: 'citation-personal-communication', description: 'Write a personal communication with the person’s initials and the year: “(Smith P 1999, personal communication)”.', also: 'Write a personal communication with the person’s initials and the year: “(Smith P 1999, personligt meddelande)”.' }
        }),
        ...from('references', '4.13', 'citations', {
          undatedForm: { id: 'citation-no-date', description: 'Write “n d”, no date given, for the year of a source that has none: “(SMHI, n d)”.', also: 'Write “u å” for the year of a source that has none, in a Swedish report: “(SMHI, u å)”.' }
        }),
        ...from('references', '6', 'citations', {
          swedishPage: { description: 'Use “s” for page references in Swedish text, not p or pp.' }
        }),

        /* ── Figures, tables and sections ── */
        ...from('page', '', 'crossref', {
          brokenField: { id: 'crossref-broken-field', description: 'A cross-reference is broken: Word could not find what it refers to.' },
          noTarget: { id: 'crossref-no-target', description: 'The text refers to a figure, table, section or appendix that the document does not have.' },
          neverMentioned: { id: 'crossref-never-mentioned', severity: 'review', description: 'A figure or table is not mentioned in the text.' },
          numberTwice: { id: 'crossref-number-twice', description: 'Two figures or two tables have the same number.' },
          numberSkipped: { id: 'crossref-number-skipped', severity: 'review', description: 'The numbers of the figures or tables skip one or more.' },
          typedNumber: { id: 'crossref-typed-number', severity: 'info', description: 'A reference to a figure, table or section is typed by hand, where the document’s others are Word cross-references. It will not follow when the numbers change.' }
        }),

        /* ── Numbers, units and chemistry ── */
        ...from('technical', '3.1', 'numbers', {
          adjacentElements: { description: 'Join two adjacent numbered elements with “and”, not with an en dash.' },
          rangeHyphen: { description: 'Use an en dash (–), not a hyphen, in a range.' },
          exponentNotRaised: { description: 'Write the exponent raised, for example 2.4 × 10⁻⁵.' }
        }),
        ...from('technical', '3.2', 'numbers', {
          numeralFirst: { severity: 'review', description: 'A sentence should not begin with a numeral; spell out the number or rewrite the sentence.' }
        }),
        ...from('technical', '4.1', 'numbers', {
          italicSymbol: { severity: 'review', description: 'Write quantity symbols in italics, for example “where V is the volume”.' }
        }),
        ...from('technical', '4.4', 'numbers', {
          operatorSpaces: { description: 'Mathematical binary operators and relation signs should be surrounded by spaces.' }
        }),
        ...from('technical', '5', 'numbers', {
          coefficient: { description: 'Write the coefficient directly against the formula in a chemical reaction, for example 2HCl.' },
          atomCount: { severity: 'review', description: 'Write the number of atoms as a subscript in a chemical formula, for example H2SO4.' },
          massNumber: { severity: 'review', description: 'Write the mass number as a superscript before the element symbol, for example 37Cl.' }
        }),
        ...from('technical', 'appendix 3', 'numbers', {
          subtractionHyphen: { severity: 'review', description: 'Possible subtraction written with a hyphen. Use a true minus sign and surround a binary subtraction operator with spaces. If this is an identifier or range, review it manually.' },
          exponentHyphen: { severity: 'review', description: 'Write a negative exponent with the minus sign −, not with a hyphen or a dash.' }
        }),

        /* ── Typography and headings ── */
        ...from('page', '', 'typography', {
          loneParenthesis: { id: 'typography-lone-parenthesis', description: 'A parenthesis is opened and not closed, or closed and not opened.' }
        }),
        ...from('handbook', '6', 'typography', {
          headingStop: { description: 'Headings do not end with a full stop.' },
          headingLong: { severity: 'review', description: 'Keep headings as short as possible, preferably fewer than six words.' }
        }),
        ...from('handbook', '9', 'typography', {
          underline: { description: 'Do not underline text; use bold or italic when emphasis is needed.' }
        }),
        ...from('handbook', '13', 'typography', {
          captionStop: { severity: 'review', description: 'The caption of a figure ends with a full stop.' }
        }),
        ...from('technical', '6.5', 'typography', {
          uprightLatin: { description: 'Write common Latin terms and abbreviations such as in situ, e.g. and cf. in upright (roman) type.' }
        }),

        /* ── The reference list as it is written ── */
        ...from('references', '3.2.2', 'list', {
          boldNowhere: { id: 'list-bold-nowhere', description: 'Write the author, the year and the full stop after it in bold at the start of every reference.' },
          boldStop: { description: 'Write the full stop after the year in bold too.' },
          boldHeading: { description: 'Write the author, the year and the full stop after it in bold.' },
          pageLabel: { description: 'Write page numbers in the reference list without p, pp or s; the label belongs to in-text citations only.' },
          pageHyphen: { description: 'Use an en dash (–), not a hyphen, in page and numerical ranges.' },
          editorMark: { description: 'Write the editor mark as (ed) or (eds), in lower case and without a full stop.', also: 'Write the editor mark as (red), without a full stop.' },
          edition: { description: 'Write the edition as 2nd ed, 3rd ed, 4th ed.' },
          raisedOrdinal: { description: 'Do not write the ordinal suffix of an edition in superscript; write 4th ed.' },
          languageNote: { severity: 'review', description: 'Write the language note with a full stop inside the parenthesis, for example (In Swedish.).', also: 'Write the language note with a full stop inside the parenthesis, for example (På tyska.).' },
          etAlInList: { description: 'Write all author names in the reference list; do not use et al.' },
          authorsJoined: { description: 'Separate all authors with commas in the reference list; do not use and, och or &.' },
          initials: { description: 'Do not place a comma after the surname or periods after author initials.' },
          noYear: { id: 'list-no-year', description: 'The reference has no year.' },
          yearForm: { id: 'list-year-form', description: 'Write the year of publication after a comma, without parentheses: “Smith J, 2010.”' },
          yearStop: { id: 'list-no-stop-after-year', description: 'Write a full stop after the year of publication.' },
          tooShort: { id: 'list-entry-too-short', severity: 'review', description: 'The reference is very short; something may be missing.' }
        }),
        ...from('references', '3.2.1', 'list', {
          spokenSource: { description: 'A personal communication is cited in the text only and must not appear in the reference list.' }
        }),
        ...from('references', '4.1', 'list', {
          publisher: { severity: 'review', description: 'Give the publisher, Svensk Kärnbränslehantering AB, after the SKB report number.' },
          skbdocVersion: { description: 'An SKBdoc reference must include its version.' },
          skbPlace: { description: 'Do not give publication place or country for an SKB report.' }
        }),
        ...from('references', '4.4', 'list', {
          issueNumber: { description: 'Do not give the issue number within a journal volume.' },
          volumeWord: { description: 'Write a journal volume number without the abbreviation “vol”.' },
          volumeComma: { id: 'list-comma-before-volume', description: 'Do not place a comma between the name of a journal and its volume.' },
          journalAbbreviated: { id: 'list-journal-abbreviated', severity: 'review', description: 'Write the name of a journal in full.' },
          doiForm: { id: 'list-doi-form', description: 'Give a DOI as a link, https://doi.org/…, at the end of the reference.' }
        }),
        ...from('references', '4.7', 'list', {
          volumeStop: { severity: 'review', description: 'Write the volume of a multivolume work as Vol 2, without a full stop.' }
        }),
        ...from('references', '4.13', 'list', {
          webAddress: { description: 'Introduce a web address with “Available at:”.', also: 'Introduce a web address with “Tillgänglig:”.' },
          accessDate: { id: 'list-no-access-date', severity: 'review', description: 'Give the date a web page was read, in square brackets after its address: [24 September 2011].' },
          addressOnly: { id: 'list-address-only', description: 'The reference is only a web address; give its author, title and the date it was read.' }
        }),
        ...from('references', '5', 'list', {
          order: { id: 'list-order', description: 'The reference list is in alphabetical order, with the works of one author in the order the guide gives.' },
          yearLetters: { id: 'list-year-letters', description: 'Works by the same author from the same year are told apart by the letters a, b, c after the year.' },
          letterOrder: { id: 'list-letters-by-title', severity: 'review', description: 'The letters after the year follow the alphabetical order of the titles.' },
          skbNotice: { description: 'Add the prescribed availability notice for SKB publications before the reference list.' },
          skbdocNotice: { description: 'Add the prescribed availability notice for SKBdoc documents before the reference list.' },
          numberGap: { id: 'list-number-gap', description: 'A number is missing from the numbered list.' }
        }),
        ...from('references', '6', 'list', {
          swedishForm: { id: 'list-swedish-form', description: 'A Swedish publication writes the abbreviations of a reference in Swedish.' }
        }),
        ...from('references', 'appendix 1', 'list', {
          finalStop: { id: 'list-no-final-stop', severity: 'info', description: 'A reference ends with a full stop, unless it ends with a link.' },
          linkStop: { id: 'list-stop-after-link', severity: 'info', description: 'Do not write a full stop after a link at the end of a reference.' }
        })
      };
    })();

    const RULE_ID_OVERRIDES = Object.freeze({
      '\\b[Pp]eak\\b': 'terminology-peak',
      '\\b[Mm]ail\\b': 'language-en-mail',
      '\\b\\d+(?:\\.\\d+)*\\.X\\b': 'reference-broken-cross-reference-x',
      '\\b[Ss]ection\\.0(?:\\d|\\b)': 'reference-broken-section-zero',
      '\\b(\\p{L}{2,})\\s+\\1\\b(?![-\\u2011])': 'language-repeated-word',
      '\\b\\d+(?:\\.\\d+)?[eE][+−-]?\\d+\\b': 'technical-scientific-notation-e',
      '\\b[Ff]lux(?:es)?\\b': 'terminology-flux',
      '\\b[Gg]rout(?:s|ed|ing)?\\b': 'terminology-grout',
      '\\b[Cc]onservative(?:ly)?\\b': 'language-conservative',
      '\\b[Cc]olors?\\b': 'language-us-color',
      '\\b[Oo]rganiz(?:e|es|ed|ing|ation)\\b': 'language-us-organize',
      '\\b[Bb]ehaviors?\\b': 'language-us-behavior',
      '\\b[Ss]ections?\\s+[0-9]+(?![0-9.])\\b': 'reference-section-vs-chapter',
      '\\b[Cc]hapters?\\s+[0-9]+\\.[0-9]+\\b': 'reference-chapter-vs-section',
      '\\d%(?![\\p{L}\\p{N}])': 'unit-missing-space-percent',
      '\\d°C(?!\\p{L})': 'unit-missing-space-celsius',
      '\\dmm(?!\\p{L})': 'unit-missing-space-millimetre',
      '\\dyears(?!\\p{L})': 'unit-missing-space-years',
      '\\b\\d{1,3}0000(?:\\d+)?\\b': 'number-missing-grouping-space'
    });

    function stableRuleHash(value) {
      let hash = 2166136261;
      for (const character of String(value)) {
        hash ^= character.codePointAt(0);
        hash = Math.imul(hash, 16777619);
      }
      return (hash >>> 0).toString(36);
    }

    function readableRuleSlug(value){return String(value||'').normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[åä]/g,'a').replace(/ö/g,'o').replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'').slice(0,58).replace(/-+$/g,'');}
    function ruleDisplayName(rule,family){const d=String(rule.label||rule.description||'').trim();if(d&&d!=='?')return d.charAt(0).toUpperCase()+d.slice(1);return `Review ${String(rule.pattern||family).replace(/\\b/g,'').slice(0,65)}`;}
    function createReadableRuleId(rule,family,used){const category=readableRuleSlug(rule.category||family)||family,name=readableRuleSlug(rule.label||rule.description||rule.pattern)||'unnamed-rule';let id=`${family}-${category}-${name}`;if(used.has(id))id+=`-${stableRuleHash(`${rule.pattern}|${rule.description||''}`).slice(0,5)}`;used.add(id);return id;}
    function ensureRuleMetadata(rules,family,defaults={}){const used=new Set();for(const rule of rules){rule.category||=defaults.category||family;rule.severity||=defaults.severity||'review';rule.flags||=defaults.flags||'gu';if(defaults.topic)rule.topic||=defaults.topic;rule.label||=ruleDisplayName(rule,family);const previous=rule.id||RULE_ID_OVERRIDES[rule.pattern]||`${family}-${stableRuleHash(`${rule.pattern}|${rule.description||''}`)}`;const readable=!/^\w+-[a-z0-9]{5,8}$/.test(previous)&&previous.split('-').length>=3;const canonical=readable?previous:createReadableRuleId(rule,family,used);rule.legacyIds=[...new Set([...(rule.legacyIds||[]),previous].filter(id=>id&&id!==canonical))];rule.id=canonical;used.add(canonical);}return rules;}

    /* The same for the checks that are code. The id is made from what the
       check says; what it says in the other language has given ids too. */
    function ensureCheckMetadata(checks) {
      const idOf = text => `official-${readableRuleSlug(text)}`;
      for (const check of Object.values(checks)) {
        check.id ||= idOf(check.description);
        check.label ||= check.description;
        check.category ||= 'technical';
        check.severity ||= 'warning';
        check.legacyIds = check.also ? [idOf(check.also)] : [];
      }
      return checks;
    }
