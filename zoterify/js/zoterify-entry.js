/* ==========================================================================
   ZOTERIFY.HTML: A REFERENCE-LIST ENTRY AS A ZOTERO ITEM

   Reads an entry of the document's reference list into the parts it is made
   of -- authors, year, title, and the report, journal, book or chapter it
   is -- so that the works a library lacks can be handed to Zotero as a file
   to import (File > Import, "CSL JSON") rather than typed in again.

       Öhman J, Follin S, Odén M, 2014. SR-PSU Hydrogeological modelling.
       TD11 – Temperate climate conditions. SKB P-14-04, Svensk
       Kärnbränslehantering AB.

       Elmgren R, 1989. Man's impact on the ecosystem of the Baltic Sea.
       Ambio 18, 326–332.

   How an entry is taken apart
   ---------------------------
   The authors end at the year. What follows is the title and then the
   publication, and it is the publication that is recognised, from the end:
   an SKB report number and its publisher; "In:" and the book of a chapter;
   a journal, with its volume and pages; a place and a publisher. What is
   left before it is the title, whatever full stops it has in it. A journal
   is told from a title's last sentence by how it is written: every word of
   it but the small ones has a capital.

   An entry gives less than a database: given names are initials here, and
   an abbreviated journal stays abbreviated. An entry with a DOI is better
   added in Zotero by that (doiOf), which fetches the whole record.

   How often it is right is measured in zoterify/tests/README.md.

   Runs under Node for zoterify/tests/ and in the browser as ZFEntry.
   ========================================================================== */
(function (root, factory) {
  'use strict';
  const api = factory(typeof ZFParse !== 'undefined' ? ZFParse : require('./zoterify-parse.js'));
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.ZFEntry = api;
}(typeof self !== 'undefined' ? self : this, function (ZFParse) {
  'use strict';

  const tidy = (s) => String(s || '').replace(/\s+/gu, ' ').trim();
  const SKB = 'Svensk Kärnbränslehantering AB';

  /** The DOI in a text, '' without one. */
  function doiOf(text) {
    const m = /\b10\.\d{4,9}\/[^\s"<>]+/u.exec(String(text || ''));
    if (!m) return '';
    let doi = m[0].replace(/[.,;:]+$/u, '');
    // A closing bracket is the DOI's own when it has the opening one too.
    while (/[)\]]$/u.test(doi) && (doi.match(/[([]/gu) || []).length < (doi.match(/[)\]]/gu) || []).length) doi = doi.slice(0, -1).replace(/[.,;:]+$/u, '');
    return doi;
  }

  const URL_RE = /\bhttps?:\/\/[^\s"<>]+/u;
  function urlOf(text) {
    const m = URL_RE.exec(text);
    return m && !/doi\.org\//u.test(m[0]) ? m[0].replace(/[.,;:)\]]+$/u, '') : '';
  }

  /* ---------------------------------------------------------------------
     Authors
     --------------------------------------------------------------------- */

  // "J", "J A", "J.A.", "L.-G.", "P-A": initials and nothing else.
  const INITIALS = /^(?:\p{Lu}\p{Ll}?\.?[\s‐-]?){1,4}$/u;
  const ONLY_CAPITALS = /^(?:\p{Lu}\.?[\s‐-]*){1,4}$/u;
  // "Ray D.": a given name with an initial.
  const GIVEN = /^\p{Lu}[\p{Ll}’'-]+(?:\s+\p{Lu}\.?)+$/u;

  /** "R.P." and "R P" as Zotero has them: "R. P."; "L.-G." is left "L.-G.". */
  function initials(s) {
    if (!ONLY_CAPITALS.test(tidy(s))) return tidy(s);
    return tidy(s).replace(/\./gu, '').replace(/[\s]+/gu, '').replace(/(\p{Lu})(?=(.?))/gu, (c, a, next) => (next === '-' || next === '‐' ? `${a}.` : `${a}. `)).trim();
  }

  /** The authors of an entry, as { family, given } or { literal }. */
  function authorsOf(text) {
    const s = tidy(text).replace(/\((?:eds?|red|hrsg)\.?\)/giu, ' ').replace(/,?\s*(?:et\s+al|m\.?\s*fl)\.?/giu, ' ')
      .replace(/\s*[,;]?\s+(?:&|and|och|und)\s+/giu, ', ').replace(/[\s,;.]+$/u, (end) => (end.includes('.') ? '.' : ''));
    const parts = s.split(/\s*[,;]\s*/u).map(tidy).filter(Boolean);
    const out = [];
    for (let k = 0; k < parts.length; k++) {
      const part = parts[k];
      const own = /^(.*?\p{Ll}.*?)\s+((?:\p{Lu}\.?[\s‐-]?){1,4})$/u.exec(part);
      if (own) { out.push({ family: own[1], given: initials(own[2]) }); continue; }
      const next = parts[k + 1];
      if (next && (ONLY_CAPITALS.test(next) || GIVEN.test(next) || (INITIALS.test(next) && next.length <= 6)) && !/^\p{Lu}{2,}$/u.test(part)) {
        out.push({ family: part, given: initials(next) });
        k++;
        continue;
      }
      out.push({ literal: part.replace(/\.$/u, '') });
    }
    return out;
  }

  /* ---------------------------------------------------------------------
     The publication, recognised from the end
     --------------------------------------------------------------------- */

  // Where a sentence ends: a full stop, question or exclamation mark before
  // a space, but not after a single capital ("The U.S. Registry") or a word
  // that is written short ("No. 15", "8 Aug. 1955").
  const SHORT = /(?:^|[\s.(])(?:\p{Lu}|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sept?|Oct|Nov|Dec|Nos?|Nr|Vols?|Pt|Dr|St|Ed|ver|v)$/u;
  function boundaries(s) {
    const out = [];
    for (const m of s.matchAll(/[.?!][\])”"’]?\s+(?=[\p{Lu}\p{N}[“"])/gu)) {
      if (m[0][0] === '.' && SHORT.test(s.slice(0, m.index))) continue;
      out.push({ at: m.index, next: m.index + m[0].length, mark: m[0][0] });
    }
    return out;
  }
  /** The text up to a boundary, with its question or exclamation mark. */
  const upTo = (s, b) => tidy(s.slice(0, b.at + (b.mark === '.' ? 0 : 1)));
  const trimEnd = (s) => tidy(s).replace(/[\s.,;:]+$/u, '');

  const SMALL = /^(?:of|the|and|in|for|on|to|a|an|och|för|i|av|der|die|das|und|für|de|la|le|et|des|du|della|&|–|-)$/u;
  // How a journal is written: at most nine words, each but the small ones with a capital.
  function isTitleCased(s) {
    const words = tidy(s).split(' ').filter(Boolean);
    return words.length > 0 && words.length <= 9 && !SMALL.test(words[0]) && words.every((w) => SMALL.test(w) || /^[(“"]?[\p{Lu}\p{N}]/u.test(w)) && words.some((w) => /\p{Lu}/u.test(w));
  }

  const RANGE = '[A-Za-z]?\\d+(?:\\s*[-–—]\\s*[A-Za-z]?\\d+)?';
  const NUMBER_RE = /(?:(?:SKBF?(?:\/KBS)?|KBS)[\s-]*(?:(?:TR|R|P|IPR|RD|SR|TM|U|F|AR|TD|PIR|ITD|TU|ICR|TS)[\s\-‐‑–]?\d{2}[-‐‑–]\d{1,4}[a-z]?|(?:TR|R)[\s-]\d{1,3}(?!\d))|SKBdoc\s+\d{5,8}(?:,?\s*ver(?:sion)?\.?\s*[\d.]*\d)?)/gu;
  const VOLUME_RE = new RegExp(`^(.*?)[,\\s]\\s*(?:vol(?:ume)?\\.?\\s*)?(\\d{1,4})\\s*(?:\\(\\s*([^()]{1,24})\\s*\\))?\\s*(?:(?:[.,:;]\\s*|\\s+)(?:(?:pp?|s)\\.?\\s*)?(${RANGE})?)?\\s*$`, 'iu');

  // "(In Swedish.)", "(På svenska)" at the end: about the work, not of it.
  const withoutLanguage = (s) => tidy(s).replace(/\(\s*(?:in|på)\s+\p{L}+\.?\s*\)\.?\s*$/iu, '');

  /** A report by its number: "Title. SKB TR-11-01, Svensk Kärnbränslehantering AB." */
  function asReport(rest) {
    const m = [...rest.matchAll(NUMBER_RE)].pop();
    const title = m ? trimEnd(rest.slice(0, m.index)) : '';
    if (!title) return null;
    const after = withoutLanguage(rest.slice(m.index + m[0].length));
    const end = boundaries(`${after} `)[0];
    const publisher = trimEnd((end ? after.slice(0, end.at) : after).replace(/^[\s.,)]+/u, ''));
    return { type: 'report', title, number: tidy(m[0]), publisher: /\p{L}{3}/u.test(publisher) ? publisher : SKB };
  }

  /** An entry under its number, with the year after it or not at all:
      "SKB R-08-130. SKB 2008. Safety analysis SFR 1. Svensk Kärnbränslehantering AB.",
      "SKBdoc 1256019 ver 1.0, Hydrogeological model data and results." */
  function underNumber(whole) {
    const m = NUMBER_RE.exec(whole);
    NUMBER_RE.lastIndex = 0;
    if (!m || m.index > 0) return null;
    const said = /^[\s.,)]*(?:SKB,?\s+((?:19|20)\d{2})[a-z]?\s*[.,]\s*)?(.*)$/su.exec(whole.slice(m[0].length));
    const title = trimEnd(withoutLanguage(said[2]).replace(/[.,]\s*Svensk Kärnbränslehantering AB\.?\s*$/iu, ''));
    return title ? { type: 'report', title, number: tidy(m[0]), publisher: SKB, year: said[1] || '' } : null;
  }

  // Another organisation's report: a last sentence that is a name in
  // capitals and a number, "ORNL 2304", "USTUR-0177-01", "Posiva Working
  // Report 2021-14", perhaps with its publisher after a comma.
  const OTHER_NUMBER = /^((?:\p{Lu}[\p{L}\p{N}/.-]*\s+){0,4}[\p{Lu}\p{N}/.:-]*\d[\p{Lu}\p{N}/.:-]*)(?:,\s*(.+))?$/u;
  function asOtherReport(rest) {
    const s = trimEnd(withoutLanguage(rest));
    const ends = boundaries(`${s} `);
    for (let k = ends.length - 1; k >= 0 && k >= ends.length - 3; k--) {
      const part = s.slice(ends[k].next, ends[k + 1] ? ends[k + 1].at : undefined);
      const m = OTHER_NUMBER.exec(part);
      if (!m || !/\p{Lu}{2}|\b(?:Report|Rapport|Note|Publication|Series)\b/u.test(m[1]) || !/\d{2}/u.test(m[1])) continue;
      const imprint = asBook(`x. ${ends[k + 1] ? s.slice(ends[k + 1].next) : m[2] || ''}`);
      const publisher = imprint ? imprint.publisher : trimEnd(m[2] || (ends[k + 1] ? s.slice(ends[k + 1].next) : ''));
      return Object.assign({ type: 'report', title: upTo(s, ends[k]), number: m[1] }, publisher ? { publisher } : {}, imprint ? { place: imprint.place } : {});
    }
    return null;
  }

  const MEETING = /\b(?:Proceedings|Proc|Conference|Symposium|Congress|Workshop|Colloquium|Meeting)\b/iu;

  /** A chapter, or a paper of a meeting: "Title. In: Editors (eds). Book. Place: Publisher, 1–20." */
  function asChapter(rest) {
    const m = /[.?!]\s+In:?\s+(?=[\p{Lu}[])/u.exec(rest);
    if (!m) return null;
    const title = upTo(rest, { at: m.index, mark: rest[m.index] });
    let book = tidy(rest.slice(m.index + m[0].length));
    const eds = /^(.{2,200}?)\s*\(\s*(?:eds?|red|hrsg)\.?\s*\)[.,:]?\s*/iu.exec(book);
    if (eds) book = book.slice(eds[0].length);
    // ", pp. 324–350" and perhaps the publisher after it, or the numbers alone at the end
    const pages = new RegExp(`[,.:]\\s*pp?\\.\\s*(${RANGE})(?=[\\s.,]|$)|,\\s+(?:s\\.\\s*)?(${RANGE})\\s*\\.?\\s*$`, 'iu').exec(book);
    const after = pages ? trimEnd(book.slice(pages.index + pages[0].length).replace(/^[\s.,]+/u, '')) : '';
    if (pages) book = book.slice(0, pages.index);
    const imprint = asBook(book);
    const end = imprint ? null : boundaries(book)[0];
    const container = imprint ? imprint.title : trimEnd(end ? upTo(book, end) : book);
    return Object.assign({ type: MEETING.test(container) ? 'paper' : 'chapter', title, container },
      imprint ? { publisher: imprint.publisher, place: imprint.place } : after && after.length <= 80 && !URL_RE.test(after) ? { publisher: after } : {},
      pages ? { pages: pages[1] || pages[2] } : {}, eds ? { editors: authorsOf(eds[1]) } : {});
  }

  /** An article: "Title. Journal 21, 225–237.", "Journal, 64(2-3), 91-115." */
  function asArticle(rest) {
    const s = trimEnd(rest.replace(URL_RE, '').replace(/\bdoi:?\s*10\.\S+/iu, ''));
    const m = VOLUME_RE.exec(s);
    if (!m) return null;
    const ends = boundaries(`${m[1]} `);
    // The journal is what begins with the first sentence end after which every
    // word has its capital; or, with pages to tell it by, the last sentence:
    // "Engineering geology, 149, 57–69."
    let b = ends.find((x) => isTitleCased(trimEnd(m[1].slice(x.next))));
    if (!b && m[4] && ends.length && trimEnd(m[1].slice(ends[ends.length - 1].next)).split(' ').length <= 8) b = ends[ends.length - 1];
    if (!b) return null;
    // "Health Phys.": a journal's own full stop is part of its short name.
    const journal = m[1].slice(b.next).trim();
    return Object.assign({ type: 'article', title: upTo(m[1], b), container: /\p{L}\.$/u.test(journal) ? journal : trimEnd(journal), volume: m[2] },
      m[3] ? { issue: tidy(m[3]) } : {}, m[4] ? { pages: m[4] } : {});
  }

  /** A book: "Title. Berlin: Springer." */
  function asBook(rest) {
    const s = trimEnd(rest);
    for (const b of boundaries(`${s} `).reverse()) {
      const m = /^(\p{Lu}[^:]{1,48}):\s*(\p{Lu}[^:]*)$/u.exec(s.slice(b.next));
      if (m && isTitleCased(m[1])) return { type: 'book', title: upTo(s, b), place: trimEnd(m[1]), publisher: trimEnd(m[2]) };
    }
    return null;
  }

  /** What stands after the year, taken apart. */
  function publication(rest) {
    const known = asReport(rest) || asChapter(rest) || asArticle(rest) || asOtherReport(rest) || asBook(rest);
    if (known) return known;
    const s = tidy(rest.replace(URL_RE, ''));
    const b = boundaries(`${s} `)[0];
    if (!b) return { type: 'document', title: trimEnd(s) };
    const after = trimEnd(s.slice(b.next));
    return Object.assign({ type: 'document', title: upTo(s, b) }, after && after.length <= 120 ? { publisher: after } : {});
  }

  /**
   * An entry taken apart: { type, authors, year, letter, title, container,
   * volume, issue, pages, number, publisher, place, editors, doi, url },
   * with those it gives; null when no title can be read. `abbrev` is the
   * abbreviated name an entry is under ("Data report, 2010. ..."), which is
   * no author: such a work is by the one who published it.
   */
  function read(text, abbrev = '') {
    const whole = tidy(text).replace(/^(?:\[\d{1,4}\]|\d{1,4}[.)])\s+/u, '');
    const links = { doi: doiOf(whole), url: urlOf(whole) };
    const out = { authors: [], year: '', letter: '' };
    let made = underNumber(whole);
    // The year, with "in prep." or the like after it, and what follows.
    const m = made ? null : /^(.*?\p{L}.*?)[\s,.]*[\s,(]((?:1[6-9]|20)\d{2})([a-z]?)\)?\s*(?:,?\s*\(?(?:in prep(?:aration)?|in press|unpublished|submitted|i tryck|opubl(?:icerat)?)\.?\)?)?\s*[.,:]?\s+(.*)$/su.exec(whole);
    if (made) {
      const report = ZFParse.readEntry(text);
      Object.assign(out, { authors: [{ literal: 'SKB' }], year: made.year || (report && report.year) || '' });
      delete made.year;
    } else if (m) {
      // "2024. R-24-07 Baseline Forsmark. Geology, Stockholm: Svensk ...":
      // the number before the title, and the place after a comma
      const lead = /^((?:SKB\s+)?(?:TR|R|P)-\d{2}-\d{1,4})[\s.,:]+(?=\p{Lu})/u.exec(m[4]);
      const body = lead ? m[4].slice(lead[0].length) : m[4];
      const imprint = lead && /^(.*\p{L}.*?),\s+(\p{Lu}\p{L}+(?:\s\p{Lu}\p{L}+)?):\s*(\p{Lu}[^:]*?)[\s.]*$/su.exec(body);
      made = imprint ? { title: trimEnd(imprint[1]), place: imprint[2], publisher: imprint[3] } : publication(body);
      if (lead) Object.assign(made, { type: 'report', number: lead[1] });
      const publisher = /^SKB/u.test(made.number || '') ? 'SKB' : made.publisher || m[1];
      Object.assign(out, { authors: abbrev ? [{ literal: publisher }] : authorsOf(m[1]), year: m[2], letter: m[3] });
    }
    if (!made || !made.title || !/\p{L}/u.test(made.title)) return null;
    for (const [k, v] of Object.entries(Object.assign(made, links))) if (v && v.length) out[k] = v;
    return out;
  }

  /* ---------------------------------------------------------------------
     As Zotero imports it
     --------------------------------------------------------------------- */

  const CSL_TYPE = { report: 'report', article: 'article-journal', chapter: 'chapter', paper: 'paper-conference', book: 'book', document: 'document' };

  /** What `read` returns, as an item of CSL-JSON. */
  function toCsl(e, id) {
    const item = { id, type: CSL_TYPE[e.type] || 'document', title: e.title };
    if (e.authors.length) item.author = e.authors;
    if (e.editors && e.editors.length) item.editor = e.editors;
    if (/^\d{4}$/u.test(e.year)) item.issued = { 'date-parts': [[Number(e.year)]] };
    const put = { 'container-title': e.container, volume: e.volume, issue: e.issue, page: (e.pages || '').replace(/\s*[–—-]\s*/gu, '-'), number: e.number, publisher: e.publisher, 'publisher-place': e.place, DOI: e.doi, URL: e.url };
    for (const [k, v] of Object.entries(put)) if (v) item[k] = v;
    return item;
  }

  /** Entries of a reference list as the CSL-JSON file Zotero imports, and
      those no title could be read from. */
  function importFile(entries) {
    const items = [];
    const unread = [];
    entries.forEach((entry, k) => {
      const e = read(entry.text, entry.abbrev);
      if (e) items.push(toCsl(e, `zoterify-${k + 1}`)); else unread.push(entry);
    });
    return { items, unread, json: `${JSON.stringify(items, null, 1)}\n` };
  }

  return { read, doiOf, toCsl, importFile };
}));
