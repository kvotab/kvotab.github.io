/* ==========================================================================
   ZOTERIFY.HTML: MATCHING CITATIONS TO THE ZOTERO LIBRARY

   For each reference the parser found, the library item it means, and how
   sure that is. A reference is scored against every item whose first
   creator's name begins with the same letter, on three separate things:

     name   how well the cited authors fit the item's creators: the first
            name by Jaro–Winkler similarity of the folded names ("Öhman" and
            "Ohman" are one name), a second cited author against the second
            creator, and the number of names. For a link the names must be
            the same, or a slip of one letter ("Petterson"), and as many as
            the item has, or "et al." for three and more: "Berglund" is not
            "Berg", nor "Jones et al." a work by Jones and Marsh. Such items
            are only offered. An organisation is also known by its acronym,
            with its state or without ("DOE", "US DOE"), and by either half
            of a name with a slash ("NEA" in "OECD/NEA"), which is only
            offered;
     year   the distance between the cited year and the item's, with "n.d."
            fitting an item without a date;
     entry  when the document's own reference list has the entry this
            reference points to, how much of the item's title appears in it.

   A number that names one work comes before all of that: an SKB report
   number ("TR-11-01") found in an item's Report Number, or a designation
   ("SSMFS 2008:37") found in its number or title, whether the citation
   gives it or its reference-list entry does ("SKB, 2011. ... SKB
   TR-11-01"). A citation by number that no item carries is only offered
   items, never matched -- those by the same name and of the same year
   without a number, and any with the title of its entry: "SSMFS 2008:37"
   is not "SSMFS 2008:21", nor any other SKB report of 2011 "TR-11-01". An
   abbreviated name ("Data report") has no author; its entry's title words
   find it. A name from the user's list is found by what the list gives for
   it alone: a report number, designation, item key, author and year, or
   words.

   From these a reference is
     matched    one item fits the name and the year, clearly better than any
                other -- or its title is in the reference-list entry and no
                other's is;
     ambiguous  several fit equally well: the user chooses;
     year       nothing fits the year but an item within the year tolerance
                does: the user confirms;
     possible   only looser fits, of any year, to offer;
     none       nothing near.

   With the option byTitle the title in the entry decides more. Of several
   items that fit the authors and the year, the one whose title the entry
   has word for word is linked, however much of its subject the others share.
   An item whose authors and year fit is not linked against the title, but
   offered; items that fit loosely and have another title are no longer
   offers for this work but `near` it, other works of the same authors; and
   the title is looked for in the whole library, where the work may be under
   another first name or another year. A citation that several entries of the
   list fit equally well (ref.entries) is linked only where all of them lead
   to one item by its title or number: otherwise what each leads to is
   offered. And an entry cited by number that was not read to its authors
   and its year is known by its title, with a creator's name and the year.

   A work that is in several libraries is as many items that fit equally
   well. With the option prefer, one library's goes before the others'.

   The thresholds are calibrated on 500 citations whose true items are
   known, from Word documents already coded with Zotero (see
   zoterify/tests/README.md).
   ========================================================================== */
(function (root, factory) {
  'use strict';
  const api = factory(typeof ZFParse !== 'undefined' ? ZFParse : require('./zoterify-parse.js'));
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.ZFMatch = api;
}(typeof self !== 'undefined' ? self : this, function (ZFParse) {
  'use strict';

  const { fold, forms, partsOf, isAcronym, yearsOf, reportsIn, designationsIn, designationKey, jaroWinkler, nameSimilarity } = ZFParse;

  /* ---------------------------------------------------------------------
     Titles, numbers and designations of an item
     --------------------------------------------------------------------- */

  const TITLE_STOP = new Set(['the', 'and', 'for', 'with', 'from', 'into', 'upon', 'about', 'under', 'over', 'between',
    'och', 'med', 'för', 'från', 'till', 'inom', 'samt', 'der', 'die', 'das', 'und', 'mit', 'von', 'les', 'des', 'une',
    'report', 'rapport', 'technical', 'report', 'svensk', 'karnbranslehantering']);

  function titleWords(s) {
    return new Set(fold(s).split(' ').filter((w) => w.length >= 3 && !TITLE_STOP.has(w) && !/^\d+$/.test(w)));
  }

  /** What an entry of the reference list says of a title: the words in it,
      and those of `own`, its title where that follows the year, "Smith J,
      2020. The title. Journal". Of a chapter's entry only what is before
      "In:" counts: the book it is in is another work. */
  const IN_A_BOOK = /[.,]\s+(?:In|I)\s?:\s/u;
  const AFTER_THE_YEAR = /(?:1[89]|20)\d\d\p{Ll}?[?)]*\s?[.,:]?\s+(.{8,}?)(?:[.?!](?:\s|$)|[,;:(]|$)/u; // (as far as it is title for certain)
  function wordsOfEntry(text) {
    const [chapter] = text.split(IN_A_BOOK);
    const own = titleWords((AFTER_THE_YEAR.exec(chapter) || ['', ''])[1]);
    const said = own.size > 1 ? chapter : text;
    return { all: titleWords(said), own, text: fold(said) };
  }

  /** Whether one name may be the other with a slip of the pen: a letter more,
      less or another, or two that have changed places. */
  function isSlip(a, b) {
    let from = 0;
    while (from < a.length && a[from] === b[from]) from++;
    let [x, y] = [a.length, b.length];
    while (x > from && y > from && a[x - 1] === b[y - 1]) { x--; y--; }
    const [m, n] = [x - from, y - from];
    return (m <= 1 && n <= 1) || (m === 2 && n === 2 && a[from] === b[from + 1] && a[from + 1] === b[from]);
  }

  /** "Intergovernmental Panel on Climate Change" -> "IPCC"; with `of`, the
      letter of that word too: "Department of Energy" -> "DOE". */
  function acronymOf(name, of) {
    const words = name.split(/\s+/u).filter((w) => /^\p{Lu}/u.test(w) || (of && w === 'of'));
    return words.filter((w) => w !== 'of').length >= 2 ? words.map((w) => w[0]).join('').toUpperCase() : '';
  }

  /** The acronyms a name may be cited by: its own, when it is one, and of a
      state's office those with and without the state, "USGS" and "GS" for
      "U.S. Geological Survey", "USEPA" and "EPA" for "US EPA". */
  function acronymsOf(full) {
    const name = full.replace(/^The\s/u, '');
    const state = (forms(name).find((s) => /^u[sk] /u.test(s)) || '').slice(0, 2).toUpperCase();
    const bare = state ? name.replace(/^(?:U\.?\s?[SK]\.?|United\s(?:States(?:\sof\sAmerica)?|Kingdom))\s|\s*\(U\.?\s?[SK]\.?\)\s*$/u, '') : name;
    const some = /^\p{Lu}{2,}$/u.test(bare) ? [bare] : [acronymOf(bare), acronymOf(bare, true)].filter(Boolean);
    return state ? [...some, ...some.map((s) => state + s)] : some;
  }

  /** A name as it is compared: its forms, and its parts where a slash joins them, "OECD/NEA". */
  const asCompared = (name) => ({ raw: name, folded: fold(name), forms: forms(name), parts: partsOf(name) });

  /** An item's SKB report numbers: from its number field -- after "SKB"
      unless SKB published it -- and an SKBdoc number from its title. */
  function itemReports(item) {
    const csl = item.csl || {};
    const number = csl.number || '';
    const bySkb = /svensk k[äa]rnbr[äa]nslehantering|^skb$/iu.test([csl.publisher || '', ...item.authors].join('\n'));
    const keys = new Set(reportsIn(number, !bySkb));
    for (const k of reportsIn(item.title || '')) if (k.startsWith('SKBdoc')) keys.add(k);
    return keys;
  }

  /** An item's designations, in every form designationsIn gives. */
  function itemDesignations(item) {
    const csl = item.csl || {};
    const keys = new Set();
    for (const source of [csl.number, item.title, csl['title-short']]) {
      for (const forms of designationsIn(source || '')) for (const k of forms) keys.add(k);
    }
    return keys;
  }

  /** The first word of a name, folded: "Berg" of "van der Berg K". */
  const firstWord = (name) => fold(name).split(' ')[0];

  /** The initials that stand in capitals after a name, "Smith JA". Those of
      an organisation are none of a person's, "Forsmark SSM", and neither is
      the number of "Chapin III". */
  const initialsIn = (name) => (/\p{Ll}\s(?!(?:I{2,3}|IV|VI*)$)(\p{Lu}{2,3})$/u.exec(name) || ['', ''])[1];

  /** Whether all of `items` are one work, entered more than once. */
  function oneWork(items) {
    const work = (item) => `${fold(item.title || '')}|${item.year || ''}`;
    return items.length > 1 && !!fold(items[0].title || '') && items.every((it) => work(it) === work(items[0]));
  }

  /* ---------------------------------------------------------------------
     The matcher
     --------------------------------------------------------------------- */

  // Balanced, lenient and strict: the least name similarity for a fit, how
  // far ahead the best must be to be taken without asking, and whether that is
  // `free`: of a work with other authors than are named, more or fewer, and of
  // a name that may be a slip though the library has somebody called so.
  const LEVELS = {
    lenient: { name: 0.86, margin: 0.03, free: true },
    balanced: { name: 0.9, margin: 0.05, free: false },
    strict: { name: 0.94, margin: 0.08, free: false },
  };

  const OTHER_TITLE = 0.34; // of a title's words, no more than chance and a common subject put in an entry

  /** No item for the reference; `note` says why when that is not plain. */
  const nothing = (ref, note) => Object.assign({ ref, status: 'none', item: null, confidence: 0, candidates: [] }, note ? { note } : {});

  /**
   * options: level ('lenient', 'balanced', 'strict'), yearTolerance (0, 1 or
   * 2 years), all (every item that fits is among the candidates, not only
   * the first few), byTitle (see above) and prefer (the libraryId of the
   * library whose record of a work is taken where several have it).
   */
  function createMatcher(library, options = {}) {
    const level = LEVELS[options.level] || LEVELS.balanced;
    const tolerance = Number.isInteger(options.yearTolerance) ? options.yearTolerance : 1;
    const first = (list, n) => (options.all ? list : list.slice(0, n));

    /** The items that carry the number, key or words a reference gives, `by`
        which of them: matched when there is one, else ambiguous. */
    const carrying = (ref, items, by) => ({
      ref, status: items.length === 1 ? 'matched' : 'ambiguous', item: items[0], confidence: 1, entryConfirmed: false, by,
      candidates: first(items, 6).map((item) => ({ item, confidence: 1, entryConfirmed: false, by })),
    });

    const prepared = library.map((item) => {
      const names = (item.authors.length ? item.authors : item.editors).map(asCompared);
      const people = (item.csl && (item.authors.length ? item.csl.author : item.csl.editor)) || [];
      return {
        item,
        names,
        slash: names.some((n) => n.parts),
        given: people[0] && people[0].given ? Array.from(fold(people[0].given))[0] || '' : '',
        acronyms: new Set(names.flatMap((n) => acronymsOf(n.raw))),
        year: /^\d{4}$/.test(item.year || '') ? Number(item.year) : null,
        title: titleWords(item.title || ''),
        reports: itemReports(item),
        designations: itemDesignations(item),
      };
    });
    const byInitial = new Map();
    const byAcronym = new Map();
    const byReport = new Map();
    const byDesignation = new Map();
    // Report numbers of any organisation: a name's list entry says whose.
    const byAnyReport = new Map();
    const add = (map, key, p) => { if (!map.has(key)) map.set(key, []); map.get(key).push(p); };
    const called = new Set(prepared.flatMap((p) => p.names.flatMap((n) => n.forms))); // what the library's authors are called
    /** What a name may begin with, in each of its forms and parts. */
    const initialsOf = (name) => new Set([...name.forms, ...(name.parts || [])].filter(Boolean).map((s) => Array.from(s)[0]));
    for (const p of prepared) {
      for (const k of reportsIn((p.item.csl && p.item.csl.number) || '')) add(byAnyReport, k, p);
      for (const k of p.reports) add(byReport, k, p);
      for (const k of p.designations) add(byDesignation, k, p);
      if (!p.names.length || !p.names[0].folded) continue;
      for (const c of initialsOf(p.names[0])) add(byInitial, c, p);
      for (const a of p.acronyms) add(byAcronym, a, p);
    }

    // A part of a name with a slash is its author perhaps: it is offered, and
    // linked only where the title in the reference list says so.
    const PART = level.name - 0.03;

    /** How alike two names are (asCompared), in the forms that are nearest. */
    function similar(a, b) {
      if (a.forms.length === 1 && b.forms.length === 1 && !a.parts && !b.parts) return nameSimilarity(a.folded, b.folded);
      let most = 0;
      for (const x of a.forms) for (const y of b.forms) most = Math.max(most, nameSimilarity(x, y));
      if (most === 1 || !a.parts === !b.parts) return most;
      return [...(a.parts || b.parts)].some((s) => (a.parts ? b : a).forms.includes(s)) ? PART : Math.min(most, PART);
    }

    /** How alike two names are, for a link: the same name, one with a word
        more, or a slip of it, "Petterson" for "Pettersson", if the library has
        nobody called so. "Berglund" is no slip for "Berg", nor "Persson" for
        "Petersson": their works are not the cited one's, and only offered. */
    function likeOne(a, b) {
      const how = similar(a, b);
      if (how === 1 || how <= PART) return how;
      const slip = level.free || !a.forms.some((x) => called.has(x));
      return a.forms.some((x) => b.forms.some((y) => x.startsWith(`${y} `) || y.startsWith(`${x} `) || (slip && isSlip(x, y)))) ? how : PART;
    }

    /** Whether the names of both are the same but for a slash: "OECD/NEA" and an item by OECD and NEA. */
    function slashed(cited, p) {
      if (!p.slash && !cited.some((n) => n.parts)) return false;
      const [own, its] = [cited, p.names].map((names) => names.flatMap((n) => n.parts || [n.folded]));
      return own.length === its.length && own.every((s) => its.some((t) => nameSimilarity(s, t) >= 0.9));
    }

    /** The capitals a cited author may be an acronym in: "SMHI", and both "USEPA" and "EPA" for "U.S. EPA". */
    const capitalsOf = (name, alias) => {
      const state = /^(U)\.?\s?([SK])\.?\s(\p{Lu}{2,})$/u.exec(name);
      return [alias, /^\p{Lu}{2,}$/u.test(name) ? name : '', ...(state ? [state.slice(1).join(''), state[3]] : [])].filter(Boolean);
    };

    /** Whether an acronym has the letters of a person's name and no more: "DOE 2002" and a work by T. Doe. */
    const inCapitals = (name, p) => name.length <= 4 && isAcronym(name) && !!p.given && !isAcronym(p.names[0].raw);

    /** How the cited authors (asCompared) fit an item's creators, 0–1. For a
        link there must be as many: "Jones et al. 2018" is hardly the work of
        Jones and Marsh, nor "Brown 1999" one by four. */
    function nameFit(cited, aliases, etAl, p) {
      const count = p.names.length;
      const fit = nameLikeness(cited, aliases, etAl, p, likeOne);
      return level.free || slashed(cited, p) || (etAl ? count > 2 : count === cited.length) ? fit : Math.min(fit, PART);
    }

    /** ... and by the names alone, `like` saying how alike two are; similar,
        where the title says that it is the work. */
    function nameLikeness(cited, aliases, etAl, p, like) {
      if (slashed(cited, p)) return etAl ? 1 - 0.25 : 1;
      let n1 = like(cited[0], p.names[0]);
      if (inCapitals(cited[0].raw, p)) n1 = Math.min(n1, PART);
      for (const a of capitalsOf(cited[0].raw, aliases[0])) {
        if (p.acronyms.has(a) || (p.names[0].folded === fold(a) && !inCapitals(a, p))) n1 = 1;
      }
      const count = p.names.length;
      if (etAl) {
        // "Smith, Jones, et al.": Jones is named to tell this work from another of Smith's.
        const second = cited.length > 1 && count > 1 ? like(cited[1], p.names[1]) : 1;
        const fit = n1 - (count === 1 ? 0.25 : count === 2 ? 0.08 : 0);
        return second < 0.85 ? fit - 0.2 : second <= PART ? Math.min(fit, PART) : fit;
      }
      if (cited.length === 1) return n1 - (count === 2 ? 0.06 : count > 2 ? 0.04 : 0);
      const n2 = count > 1 ? like(cited[1], p.names[1]) : 0;
      const fit = 0.7 * n1 + 0.3 * n2 - 0.04 * Math.min(2, Math.abs(count - cited.length));
      // "Andersson and Nilsson 2009" is not by Andersson and Persson, however much the whole is alike
      const theirs = like === similar || cited.slice(1, count).every((n) => p.names.some((its, k) => k > 0 && like(n, its) > PART));
      return theirs ? fit : Math.min(fit, PART);
    }

    /** Whether the first author may be the item's, by a part of a name or by its letters only. */
    const byPart = (cited, p) => (!cited[0].parts !== !p.names[0].parts && !slashed(cited, p)) || inCapitals(cited[0].raw, p);

    /** Distance in years; 0 when both are undated, null when unknown. Of two
        years in one reference, "Freud 1900/1953", the nearer counts. */
    function yearDistance(ref, p) {
      if (!ref.yearKey) return null; // "SKBdoc 1175208" says nothing of its year
      if (/^\d{4}$/.test(ref.yearKey)) return p.year === null ? null : Math.min(...yearsOf(ref).map((y) => Math.abs(Number(y) - p.year)));
      if (ref.yearKey === 'nd') return p.year === null ? 0 : null;
      return p.year === null || p.year >= new Date().getFullYear() - 2 ? 0 : null; // in press, unpublished
    }

    /** Share of the item's title words found in the reference-list entry
        (wordsOfEntry). A title of one word says nothing when it is there, but
        something when it is not. With the item's number in the entry, "KBS TR
        99", the title may be in another language. And where a part of the
        words is there, the entry's own title decides: with less than half of
        it in the item's, that is another work on the same thing. */
    function entryFit(entry, p) {
      if (p.title.size < 2) return entry.text.includes(fold(p.item.title || '')) ? null : 0;
      const shared = (some, others) => [...some].filter((w) => others.has(w)).length / some.size;
      const fit = shared(p.title, entry.all);
      if (fit >= 0.7) return fit;
      const number = fold((p.item.csl && p.item.csl.number) || '');
      if (/\p{L}.*\d/u.test(number) && ` ${entry.text} `.includes(` ${number} `)) return Math.max(fit, OTHER_TITLE);
      return fit < OTHER_TITLE || entry.own.size < 4 || shared(entry.own, p.title) >= 0.5 ? fit : 0;
    }

    /** Items that cannot be the work a number names: any with another SKB
        report number, or another designation of the same name and year. */
    function ruledOut(ref, p) {
      const e = ref.entry || {};
      // An entry's number rules others out only when no item has it: when
      // one does but did not fit the entry, the number is what is in doubt.
      const entryReport = e.report && !byReport.has(e.report);
      const entryDesignation = e.designation && !byDesignation.has(designationKey(e.designation));
      if ((ref.report || entryReport) && p.reports.size) return true;
      const designation = ref.designation || (entryDesignation ? e.designation : '');
      if (!designation) return false;
      const key = designationKey(designation);
      const series = key.slice(0, key.indexOf(':') + 1);
      for (const k of p.designations) if (k.startsWith(series) && k !== key) return true;
      return false;
    }

    /** The items whose first creator a cited name may be. */
    function poolOf(name, alias) {
      const pool = new Set();
      for (const c of initialsOf(name)) for (const p of byInitial.get(c) || []) pool.add(p);
      for (const a of capitalsOf(name.raw, alias)) for (const p of byAcronym.get(a) || []) pool.add(p);
      return pool;
    }

    /** Whether the library has a work of the year by just the authors of
        `ref`. The finder asks it whose names are before a year. */
    function knows(ref) {
      if (!ref.authors.length || !ref.yearKey) return false;
      const cited = ref.authors.map(asCompared);
      for (const p of poolOf(cited[0], (ref.aliases || [])[0])) {
        const count = p.names.length;
        if (yearDistance(ref, p) !== 0 || (ref.etAl ? count < Math.max(2, cited.length) : cited.length > 1 && count !== cited.length)) continue;
        const first = (similar(cited[0], p.names[0]) === 1 && !inCapitals(cited[0].raw, p)) || capitalsOf(cited[0].raw, (ref.aliases || [])[0]).some((a) => p.acronyms.has(a));
        if (first && cited.slice(1).every((n, k) => similar(n, p.names[k + 1]) >= 0.9)) return true;
      }
      return false;
    }

    /** The entries of the reference list that `ref` is or may be. */
    const entriesOf = (ref) => ref.entries || (ref.entry ? [ref.entry] : []);

    function score(ref) {
      let authors = ref.authors;
      let aliases = ref.aliases || [];
      let yearRef = ref;
      if (ref.num !== null) {
        if (!ref.entry || !ref.entry.authors.length) return [];
        authors = ref.entry.authors;
        aliases = [];
        yearRef = ref.entry;
      }
      if (!authors.length) return [];
      const cited = authors.map(asCompared);
      if (!cited[0].folded) return [];
      const pool = poolOf(cited[0], aliases[0]);
      const entries = entriesOf(ref).map((e) => wordsOfEntry(e.text));
      // "Vallery C", "C. Vallery", "Vallery CD": the initial written beside the name against the given name
      const initial = ref.num === null ? Array.from(fold((ref.initials && ref.initials[0]) || ref.given || initialsIn(authors[0])))[0] || '' : '';
      const out = [];
      for (const p of pool) {
        if (ruledOut(ref, p)) continue;
        const given = initial && p.given ? (p.given === initial ? 0.03 : -0.15) : 0;
        const fit = nameFit(cited, aliases, ref.etAl, p);
        let name = fit + (fit > PART ? given : Math.min(0, given)); // (an initial makes no link of what is only to be offered)
        if (name < level.name - 0.12) continue;
        const fits = entries.map((entry) => entryFit(entry, p)).filter((f) => f !== null);
        const e = fits.length ? Math.max(...fits) : null;
        if (e !== null && e >= 0.7) name = Math.max(name, byPart(cited, p) ? level.name : nameLikeness(cited, aliases, ref.etAl, p, similar) + given);
        const bonus = e === null ? 0 : e >= 0.7 ? 0.06 : e < 0.25 ? -0.06 : 0;
        out.push({ item: p.item, name, dy: yearDistance(yearRef, p), entry: e, conf: Math.max(0, Math.min(1, name + bonus)) });
      }
      return out;
    }

    const byConf = (a, b) => (b.conf - a.conf) || ((b.entry || 0) - (a.entry || 0)) || (a.item.itemId - b.item.itemId);
    const candidate = (s) => ({ item: s.item, confidence: s.conf, entryConfirmed: s.entry !== null && s.entry >= 0.7 });

    /** The items carrying the report number or designation the citation or
        its entry gives, or null when none does. A number read from the
        entry is taken only for items whose creators and year fit the
        entry too: the entry may name another report in passing. */
    function byNumber(ref) {
      const e = ref.entry || {};
      const tries = [];
      if (ref.report) tries.push(['report', ref.report, false]);
      if (ref.designation) tries.push(['designation', designationKey(ref.designation), false]);
      if (e.report && e.report !== ref.report) tries.push(['report', e.report, true]);
      if (e.designation && !ref.designation) tries.push(['designation', designationKey(e.designation), true]);
      const fitsEntry = (p) => {
        if (!e.authors || !e.authors.length) return true;
        if (!p.names.length) { const fit = entryFit(wordsOfEntry(e.text), p); return fit === null || fit >= OTHER_TITLE; } // (the number of the book a chapter is in)
        if (nameLikeness(e.authors.map(asCompared), [], false, p, similar) < level.name - 0.12) return false;
        const dy = yearDistance(e, p);
        return dy === null || dy <= tolerance;
      };
      for (const [by, key, fromEntry] of tries) {
        const hits = ((by === 'report' ? byReport : byDesignation).get(key) || [])
          .filter((p) => !fromEntry || fitsEntry(p)).sort((a, b) => a.item.itemId - b.item.itemId);
        const own = by === 'report' && !fromEntry && ref.dated ? hits.filter((p) => isBy(ref, p)) : hits;
        if (own.length) return carrying(ref, own.map((p) => p.item), by);
        if (hits.length) return disputed(ref, hits.map((p) => p.item), by);
      }
      return null;
    }

    /** Whether a report may be by the author named with its number: all are
        SKB's, whoever wrote them, and one without an author may be anyone's. */
    const SKB = /^SKB$|k[äa]rnbr[äa]nslehantering|nuclear fuel and waste management/iu;
    function isBy(ref, p) {
      const cited = asCompared(ref.authors[0]);
      const names = [...p.names, ...(p.item.authors.length ? p.item.editors.map(asCompared) : [])];
      return !names.length || SKB.test(cited.raw) || names.some((n) => similar(cited, n) >= level.name - 0.12) || nameFit([cited], ref.aliases || [], false, p) >= level.name - 0.12;
    }

    /** "(Sandell et al. 2013, R-13-36)", where others wrote R-13-36: the name
        or the number is a slip, and which of them only the reader can tell.
        What each leads to is offered, first what fits the name and the year. */
    function disputed(ref, numbered, by) {
      const named = byName(Object.assign({}, ref, { report: '' }));
      const its = carrying(ref, numbered, by).candidates;
      const others = first(named.candidates.filter((c) => !numbered.includes(c.item)), 4);
      const fits = others.length > 0 && (named.status === 'matched' || named.status === 'ambiguous');
      return {
        ref, status: fits ? 'ambiguous' : 'possible', item: fits ? others[0].item : null, confidence: 0, candidates: fits ? [...others, ...its] : [...its, ...others],
        note: `The item with the number ${ref.report} is by other authors than the citation names.`,
      };
    }

    // The items each title word is in, for finding a title in the library.
    let withWord = null;
    function indexWords() {
      withWord = new Map();
      prepared.forEach((p, k) => { if (p.title.size >= 3) for (const w of p.title) add(withWord, w, k); });
    }

    /**
     * The items whose title is in the entry, whoever's name and whatever
     * year they are under: at least three words, all but a few of them in
     * the entry, and a creator or the year in it too, so that a title of
     * common words does not turn up.
     */
    const titled = new Map();
    function itemsTitled(entry) {
      if (titled.has(entry.text)) return titled.get(entry.text);
      if (!withWord) indexWords();
      const hits = new Map();
      for (const w of titleWords(entry.text)) for (const k of withWord.get(w) || []) hits.set(k, (hits.get(k) || 0) + 1);
      const words = new Set(fold(entry.text).split(' '));
      const out = [];
      for (const [k, n] of hits) {
        const p = prepared[k];
        const fit = n / p.title.size;
        if (fit < 0.8) continue;
        const dy = yearDistance(entry, p);
        const named = p.names.some((nm) => nm.folded && words.has(firstWord(nm.folded)));
        if (named || dy === 0) out.push({ item: p.item, entry: fit, dy: dy === null ? 99 : dy, conf: fit, size: p.title.size, named });
      }
      out.sort((a, b) => (Number(b.named && b.dy === 0) - Number(a.named && a.dy === 0)) || (b.size * b.entry - a.size * a.entry) || (a.dy - b.dy) || (a.item.itemId - b.item.itemId));
      titled.set(entry.text, out);
      return out;
    }

    /** An abbreviated name: the items whose title is in the entry. */
    const titleCache = new Map();
    function byTitle(ref) {
      const e = ref.entry;
      if (!e) return nothing(ref);
      if (titleCache.has(e.text)) return Object.assign({}, titleCache.get(e.text), { ref });
      const entry = wordsOfEntry(e.text);
      const scored = [];
      for (const p of prepared) {
        if (p.title.size < 3) continue;
        const fit = entryFit(entry, p);
        if (fit < 0.5) continue;
        const dy = p.year === null || !/^\d{4}$/.test(e.yearKey) ? null : Math.abs(p.year - Number(e.yearKey));
        scored.push({ item: p.item, entry: fit, dy, conf: fit });
      }
      scored.sort(byConf);
      const exact = scored.filter((s) => s.dy === 0 && s.entry >= 0.8);
      let result;
      if (exact.length && (exact.length === 1 || exact[0].conf - exact[1].conf >= 0.1)) {
        result = { status: 'matched', item: exact[0].item, confidence: exact[0].conf, entryConfirmed: true, candidates: first(exact, 6).map(candidate) };
      } else if (exact.length) {
        result = { status: 'ambiguous', item: exact[0].item, confidence: exact[0].conf, candidates: first(exact.filter((s) => exact[0].conf - s.conf < 0.1), 6).map(candidate) };
      } else if (scored.length) {
        result = { status: 'possible', item: null, confidence: 0, candidates: first(scored, 5).map(candidate) };
      } else {
        result = nothing(null);
      }
      titleCache.set(e.text, result);
      return Object.assign({}, result, { ref });
    }

    /** Of items that fit the authors and the year equally well, the one
        whose title stands in the entry word for word, or null. Five words
        at the least: a short title may be the beginning of another's. Of
        two such titles the longer is meant when it has the other in it. */
    function wordForWord(ref, exact) {
      if (!options.byTitle || !ref.entry || exact.length < 2) return null;
      const text = ` ${fold(ref.entry.text)} `;
      const said = exact.filter((s) => s.entry === 1).map((s) => ({ s, title: fold(s.item.title || '') }))
        .filter(({ title }) => title.split(' ').length >= 5 && text.includes(` ${title} `))
        .sort((a, b) => b.title.length - a.title.length);
      return said.length && said.slice(1).every(({ title }) => title !== said[0].title && said[0].title.includes(title)) ? said[0].s : null;
    }

    function byName(ref) {
      const scored = score(ref);
      const fits = scored.filter((s) => s.name >= level.name);
      const exact = fits.filter((s) => s.dy === 0).sort(byConf);
      const said = wordForWord(ref, exact);
      if (said) {
        return { ref, status: 'matched', item: said.item, confidence: said.conf, entryConfirmed: true, fit: said.entry,
          candidates: first([said, ...exact.filter((s) => s !== said)], 6).map(candidate) };
      }
      if (exact.length) {
        const [top, second] = exact;
        const confirmed = top.entry !== null && top.entry >= 0.7 && (!second || second.entry === null || second.entry < 0.5);
        if (!second || confirmed || top.conf - second.conf >= level.margin) {
          return { ref, status: 'matched', item: top.item, confidence: top.conf, entryConfirmed: confirmed, fit: top.entry, candidates: first(exact, 6).map(candidate) };
        }
        const close = first(exact.filter((s) => top.conf - s.conf < 0.1), 6);
        return { ref, status: 'ambiguous', item: top.item, confidence: top.conf, fit: top.entry, candidates: close.map(candidate) };
      }
      const off = fits.filter((s) => s.dy !== null && s.dy > 0 && s.dy <= tolerance)
        .sort((a, b) => (a.dy - b.dy) || byConf(a, b));
      if (off.length) return { ref, status: 'year', item: off[0].item, confidence: off[0].conf * 0.85, fit: bestFit(off), candidates: first(off, 4).map(candidate) };
      const loose = scored.filter((s) => s.name >= level.name - 0.06).sort((a, b) => (b.name - a.name) || ((a.dy === null ? 99 : a.dy) - (b.dy === null ? 99 : b.dy)));
      if (loose.length) return { ref, status: 'possible', item: null, confidence: 0, fit: bestFit(loose), candidates: first(loose, 5).map(candidate) };
      return nothing(ref);
    }

    /** How well the best of the scored items fits the entry's title; null with no entry to go by. */
    const bestFit = (scored) => scored.reduce((best, s) => (s.entry === null ? best : Math.max(best === null ? 0 : best, s.entry)), null);

    /**
     * What the title in the entry makes of a result by name (`byTitle`).
     * `result.fit` says how much of the title of the item linked, or of the
     * best one offered, the entry has: with too little of it that item is
     * another work, whoever wrote it and when.
     */
    function judgedByTitle(ref, result) {
      const { entry } = ref;
      if (!entry || titleWords(entry.text).size < 4) return result; // nothing to judge by
      const judged = Number.isFinite(result.fit);
      const itsTitle = judged && result.fit >= OTHER_TITLE;
      if (itsTitle && result.status !== 'possible') return result;
      const offered = (candidates, note) => Object.assign({ ref, status: 'possible', item: null, confidence: 0, candidates }, note ? { note } : {});
      const has = result.candidates.filter((c) => c.entryConfirmed);
      const others = result.candidates.filter((c) => !c.entryConfirmed);
      const found = first(itemsTitled(entry).filter((s) => !has.some((c) => c.item === s.item)), 5)
        .map((s) => ({ item: s.item, confidence: s.conf, entryConfirmed: true, by: 'title' }));
      if (found.length) {
        return offered([...has, ...found, ...others.filter((c) => !found.some((f) => f.item === c.item))],
          has.length ? '' : 'Its title in the reference list is that of an item under another name or year.');
      }
      if (has.length) return offered([...has, ...others]);
      if (!judged || itsTitle) return result;
      if (result.status === 'matched') return offered(result.candidates, 'The authors and the year fit an item, but the title in the reference list is another.');
      if (result.status === 'ambiguous') return Object.assign(result, { note: 'None of the items has the title that the reference list gives.' });
      return Object.assign(nothing(ref), { near: result.candidates });
    }

    /** A citation by number whose entry was not read to its authors and
        year, "World Health Organization. Guidelines ... 2017.": the item
        whose title stands there word for word, with a creator's name and
        the year. Of a title in another's the longer is meant. */
    function byWholeTitle(ref) {
      const { entry } = ref;
      if (!options.byTitle || ref.num === null || !entry || (entry.authors.length && entry.yearKey)) return null;
      const text = ` ${fold(entry.text)} `;
      const hits = itemsTitled(entry).map((s) => ({ s, title: fold(s.item.title) }))
        .filter(({ s, title }) => s.named && s.item.year && text.includes(` ${s.item.year} `) && text.includes(` ${title} `))
        .sort((a, b) => b.title.length - a.title.length);
      if (!hits.length) return null;
      const alone = hits.slice(1).every(({ title }) => title !== hits[0].title && hits[0].title.includes(title));
      return {
        ref, status: alone ? 'matched' : 'ambiguous', item: hits[0].s.item, confidence: 1, entryConfirmed: alone, fit: 1,
        candidates: first(hits, 6).map(({ s }) => ({ item: s.item, confidence: 1, entryConfirmed: true })),
      };
    }

    /** A citation that several entries fit: what each leads to is offered. */
    function bySeveral(ref) {
      const each = ref.entries.map((entry) => match(Object.assign({}, ref, { entry, entries: null })));
      const linked = each.filter((r) => r.status === 'matched');
      // One item for all of them, with the title of each: the list has the work twice.
      if (linked.length === each.length && linked.every((r) => r.item === linked[0].item && (r.entryConfirmed || r.by))) return Object.assign({}, linked[0], { ref });
      const candidates = [];
      const take = (c) => { if (!candidates.some((o) => o.item === c.item)) candidates.push(c); };
      for (const r of linked) take(r.candidates.find((c) => c.item === r.item) || { item: r.item, confidence: r.confidence, entryConfirmed: !!r.entryConfirmed });
      const others = each.filter((r) => r.status !== 'matched');
      for (const r of [...others, byName(ref)]) for (const c of r.candidates) take(c);
      const note = `The reference list has ${ref.entries.length} works that this may be.`;
      if (!candidates.length) return nothing(ref, note);
      return { ref, status: linked.length ? 'ambiguous' : 'possible', item: linked.length ? linked[0].item : null, confidence: 0, candidates, note };
    }

    /** A name from the user's list: the items that carry the report number
        or designation it is given, have the item key, fit the author and
        year, or contain all the words. */
    function byTarget(ref) {
      const t = ref.target;
      if (t.kind === 'author') {
        const as = { authors: t.authors, aliases: t.aliases, initials: t.initials, etAl: t.etAl, year: t.year, letter: t.letter, yearKey: t.yearKey };
        return Object.assign(byName(Object.assign({}, ref, as, { entry: null })), { ref });
      }
      const items = (ps) => (ps || []).map((p) => p.item).sort((a, b) => a.itemId - b.itemId);
      let hits = [];
      let by = t.kind;
      if (t.kind === 'report') hits = items(byReport.get(t.report) || (t.skb ? null : byAnyReport.get(t.report)));
      else if (t.kind === 'designation') hits = items(byDesignation.get(designationKey(t.designation)));
      else if (t.kind === 'key') hits = library.filter((it) => it.key === t.key && (!t.library || it.uri.includes(`/${t.library}/items/`)));
      if (!hits.length && (t.kind === 'key' || t.kind === 'words')) {
        hits = searchLibrary(library, t.text, 7);
        by = 'words';
      }
      if (hits.length) return carrying(ref, hits, by);
      const what = { report: `the report number ${t.report}`, designation: `the designation ${t.designation}`, key: `the key ${t.key}` }[t.kind]
        || `all the words “${t.text}”`;
      return nothing(ref, `No item in the library has ${what}, which your list gives for “${ref.abbrev}”.`);
    }

    /** `result`, where the choice is between records of one work: that of
        the library that goes first is taken, or else it is said. */
    function noted(result) {
      if (result.status !== 'ambiguous' || result.note || !oneWork(result.candidates.map((c) => c.item))) return result;
      const own = result.candidates.filter((c) => c.item.libraryId === options.prefer);
      if (own.length !== 1) return Object.assign(result, { note: 'One work, which the library has more than once.' });
      return Object.assign(result, { status: 'matched', item: own[0].item, preferred: true, candidates: [own[0], ...result.candidates.filter((c) => c !== own[0])] });
    }

    function match(ref) {
      if (ref.target) return noted(byTarget(ref));
      if (options.byTitle && ref.entries) return bySeveral(ref);
      const said = byNumber(ref) || byWholeTitle(ref);
      if (said) return noted(said);
      const e = ref.entry || {};
      const own = ref.report || ref.designation;
      const listed = e.report || e.designation;
      let result = ref.abbrev && !(e.authors && e.authors.length) ? byTitle(ref) : byName(ref);
      if (options.byTitle) result = judgedByTitle(ref, result);
      noted(result);
      if (own) return byOwnNumber(ref, own, result);
      if (!listed) return result;
      const present = (e.report && byReport.has(e.report)) || (e.designation && byDesignation.has(designationKey(e.designation)));
      const note = present
        ? `The reference list gives the number ${listed}, but the item with that number has other authors or another year.`
        : `No item in the library has the number ${listed} that the reference list gives.`;
      return Object.assign(result, { note: result.note ? `${result.note} ${note}` : note });
    }

    /** A citation by a number that no item has: it is not matched to an item
        without that number. Offered are those that have the title its entry
        gives, and those by the same name whose year fits, but none for
        looking a little like it. */
    function byOwnNumber(ref, own, result) {
      const without = `No item in the library has the number ${own}`;
      const fits = result.status !== 'possible' && result.status !== 'none';
      const candidates = fits ? result.candidates : result.candidates.filter((c) => c.entryConfirmed);
      if (!candidates.length) return nothing(ref, `${without}.`);
      const note = fits ? `${without}; items by the same name and year are only offered.` : `${without}, but one has the title that the reference list gives.`;
      return { ref, status: 'possible', item: null, confidence: 0, candidates, note };
    }

    /** The names of two words or more that are not of a person: for the
        finder, to read them as they are, "Sveriges geologiska undersökning". */
    const organisations = [...new Set(library.flatMap(({ csl }) => ['author', 'editor'].flatMap((role) => (csl && csl[role]) || []))
      .map((c) => c.literal || (c.given ? '' : c.family) || '').filter((s) => /\S\s+\S/u.test(s)))];

    return { match, knows, organisations };
  }

  /* ---------------------------------------------------------------------
     Picking an item by hand: every word of the query must occur in the
     creators, year, title or number ("TR-11-01", "SSMFS 2008:21");
     creators count for more, and earlier hits.
     --------------------------------------------------------------------- */

  // What each item of a library is looked for in, made once for each library:
  // in a large one it takes a moment, so the page has it made (prepareSearch)
  // before anybody types.
  const searched = new WeakMap();
  function searchTexts(library) {
    if (!searched.has(library)) {
      searched.set(library, library.map((item) => {
        const names = fold([...item.authors, ...item.editors].join(' '));
        return { item, names: names.length, text: `${names} ${item.year || ''} ${fold(item.title || '')} ${fold((item.csl && item.csl.number) || '')}` };
      }));
    }
    return searched.get(library);
  }

  function searchLibrary(library, query, limit = 8) {
    const words = fold(query).split(' ').filter(Boolean);
    if (!words.length) return [];
    // A report number is looked up as one, not as the words "tr 11 01".
    const reports = reportsIn(query);
    if (reports.length) {
      return library.filter((item) => { const has = itemReports(item); return reports.some((k) => has.has(k)); })
        .sort((a, b) => a.itemId - b.itemId).slice(0, limit);
    }
    const scored = [];
    for (const { item, names, text } of searchTexts(library)) {
      let score = 0;
      let ok = true;
      for (const w of words) {
        const at = text.indexOf(w);
        if (at < 0) { ok = false; break; }
        score += (at < names ? 3 : 1) + w.length / 10;
      }
      if (ok) scored.push([item, score]);
    }
    return scored.sort((a, b) => (b[1] - a[1]) || (a[0].itemId - b[0].itemId)).slice(0, limit).map(([item]) => item);
  }

  return { createMatcher, searchLibrary, prepareSearch: searchTexts, jaroWinkler, nameSimilarity, LEVELS };
}));
