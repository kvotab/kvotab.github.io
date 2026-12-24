/* ==========================================================================
   ENSDF.HTML: HOW AN EVALUATION IS CITED

   What NNDC asks for (https://www.nndc.bnl.gov/ensdf/): for the data of ten
   nuclides or fewer, the evaluation they are from, where it has been
   printed; for more, or for an evaluation that is in ENSDF only, the
   database itself with the date of the release. Both put together here from
   what ENSDF says of an evaluation: its authors, which it has now in
   capitals and now not, with marks for their addresses, and where it was
   printed, "NDS 114, 1849 (2013)". No DOM in it, so Node runs it too.

     people()      the authors, one by one
     printed()     journal, volume, page and year
     evaluation()  an evaluation as it is cited, or '' for one never printed
     database()    a release as it is cited

   One global: KVOT_ENSDF_CITE (module.exports under Node).
   ========================================================================== */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.KVOT_ENSDF_CITE = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const ARCHIVE = 'https://www.nndc.bnl.gov/ensdfarchivals/';
  const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

  /* A word in capitals as a name has it: MCCUTCHAN is McCutchan, AJZENBERG-SELOVE
     Ajzenberg-Selove, YU. Yu. Initials stay as they are. */
  function nameCase(word) {
    return word.split('-').map((part) => {
      if (/^(?:[A-Z]\.)+$/.test(part)) return part;
      const w = part.charAt(0) + part.slice(1).toLowerCase();
      return w.replace(/^Mc(?=[a-z]{3})(.)/, (m, c) => `Mc${c.toUpperCase()}`);
    }).join('-');
  }

  /**
   * The authors of an evaluation: "YU. KHAZOV AND A. RODIONOV, F.G. KONDEV".
   *
   * @param {string} text - as ENSDF has them
   * @returns {{names: string[], more: boolean}} each name with its initials
   *   closed up, "F.G. Kondev"; more where the file ends in "et al."
   */
  function people(text) {
    let t = String(text || '')
      /* The marks that point to an author's address: {+#}, {+1, (a). */
      .replace(/\{[^{}]*\}?/g, '').replace(/\(\w\)/g, '')
      /* ENSDF's own character set: ~U is a U with two dots. */
      .replace(/~U/g, String.fromCharCode(0xDC)).replace(/~u/g, String.fromCharCode(0xFC)).replace(/~/g, '');
    let more = false;
    t = t.replace(/,?\s*\bet\s+al\.?,?\s*$/i, () => { more = true; return ''; });
    const names = t.split(/\s*,\s*(?:and\s+)?|\s+and\s+/i).map((n) => n.trim()).filter(Boolean).map((n) => {
      /* Initials close up, and stand clear of the name: "J. K. Tuli", "J.Katakura", "S. -C. WU". */
      let s = n.replace(/\.\s*-\s*/g, '.-').replace(/\.\s+(?=[A-Z][a-z]?\.)/g, '.').replace(/\.(?=[^\s.,-]{3,}$)/, '. ');
      /* Some files have the family name alone in capitals. */
      const loud = !/[a-z]/.test(s);
      s = s.split(' ').map((w) => (loud || /^[A-Z][A-Z-]{2,}$/.test(w) ? nameCase(w) : w)).join(' ');
      return s;
    });
    return { names, more };
  }

  /**
   * Where an evaluation was printed: "NDS 114, 1849 (2013)", "NP A541, 1
   * (1992)", "NDS 177, 509, 2021".
   *
   * @returns {{journal: string, volume: string, page: string, year: string}|null}
   *   null for one that is in ENSDF only
   */
  function printed(cit) {
    const m = /\b(NDS|NP)\s+(A?\d+)[\s,]+(\d+)[\s,]*\(?\s*((?:19|20)\d\d)\b/.exec(String(cit || ''));
    return m ? { journal: m[1] === 'NDS' ? 'Nucl. Data Sheets' : 'Nucl. Phys.', volume: m[2], page: m[3], year: m[4] } : null;
  }

  const list = (names, more) => (more ? `${names.join(', ')} et al.` : names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`);

  /**
   * An evaluation as it is cited: "E. Browne and J.K. Tuli, Nucl. Data
   * Sheets 114, 1849 (2013)."
   *
   * @param {{authors: string, cit: string}} ev
   * @returns {string} '' where it was never printed
   */
  function evaluation({ authors, cit }) {
    const p = printed(cit);
    if (!p) return '';
    const who = people(authors);
    return `${who.names.length ? `${list(who.names, who.more)}, ` : ''}${p.journal} ${p.volume}, ${p.page} (${p.year}).`;
  }

  /**
   * A release of the database as it is cited. Its date is in its id,
   * YYMMDD, or YYMM; files opened by themselves have none.
   */
  function database(release) {
    const m = /^(\d\d)(\d\d)(\d\d)?$/.exec((release && release.id) || '');
    const month = m && MONTHS[+m[2] - 1];
    const when = month ? ` as of ${month}${m[3] ? ` ${+m[3]},` : ''} 20${m[1]}` : '';
    return `From ENSDF database${when}. Version available at ${ARCHIVE}`;
  }

  return { people, printed, evaluation, database };
});
