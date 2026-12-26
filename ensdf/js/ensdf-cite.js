/* ==========================================================================
   ENSDF.HTML: AN EVALUATION CITED, AND A DATA SET NAMED

   What NNDC asks for (https://www.nndc.bnl.gov/ensdf/): for the data of ten
   nuclides or fewer, the evaluation they are from, where it has been
   printed; for more, or for an evaluation that is in ENSDF only, the
   database itself with the date of the release. Both put together here from
   what ENSDF says of an evaluation: its authors, which it has now in
   capitals and now not, with marks for their addresses, and where it was
   printed, "NDS 114, 1849 (2013)".

   And how the names of the data sets, which the file has in capitals of one
   width, "226RA A DECAY (1603 Y)" and "177HF(N,G) E=TH", are written out as
   nuclides and reactions are. No DOM in it, so Node runs it too.

     people()      the authors, one by one
     printed()     journal, volume, page and year
     evaluation()  an evaluation as it is cited, or '' for one never printed
     database()    a release as it is cited
     setName()     a data set's name written out
     day()         a day of the file's, "14-NOV-2012", as the page writes one

   One global: KVOT_ENSDF_CITE (module.exports under Node). Takes the elements
   and the names of the decay modes from KVOT_ENSDF_CORE (ensdf-core.js),
   which must load first.
   ========================================================================== */
(function (root, factory) {
  const node = typeof module === 'object' && module.exports;
  const api = factory(node ? require('./ensdf-core.js') : root.KVOT_ENSDF_CORE);
  if (node) module.exports = api;
  else root.KVOT_ENSDF_CITE = api;
})(typeof self !== 'undefined' ? self : this, function (C) {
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

  /* ---------------------------------------------------------------------
     The names of the data sets
     --------------------------------------------------------------------- */
  const PRIME = String.fromCharCode(0x2032);
  /* The light particles by their letters, and those of more than one. */
  const LETTERS = { N: 'n', P: 'p', D: 'd', T: 't', A: 'α', G: 'γ', E: 'e', X: 'x', F: 'F', "'": PRIME };
  const WORDS = [['MU-', 'μ⁻'], ['MU+', 'μ⁺'], ['PI+', 'π⁺'], ['PI-', 'π⁻'], ['PI', 'π'], ['NU', 'ν'], ['K-', 'K⁻'], ['K+', 'K⁺'], ['E-', 'e⁻'], ['E+', 'e⁺']];
  const symbolOf = (up) => C.ELEMENTS.find(([sym], z) => z > 0 && sym.toUpperCase() === up);

  /* "3HE" is helium of mass 3, "3N" three neutrons: a nuclide has at least as many nucleons as protons, and not much
     more than three times as many. */
  function nuclide(text) {
    const m = /^(\d{1,3})([A-Z]{1,2})$/.exec(text);
    const el = m && symbolOf(m[2]);
    if (!el) return '';
    const z = C.ELEMENTS.indexOf(el), a = Number(m[1]);
    return a >= z && a <= 3 * z + 4 ? `${C.sup(m[1])}${el[0]}` : '';
  }

  /* What goes into a reaction, or comes out of it: "N", "3HE", "2NG", "16OG", "A'G", "POL D". Read from the left, a
     nuclide before the letters it is made of; and as it stands where there is a letter in it that is none of these. */
  function particle(text) {
    const t = text.trim();
    if (/ /.test(t)) return t.split(/ +/).map(particle).join(' ');
    if (t === 'POL' || t === 'HI' || t === 'X') return t === 'POL' ? 'pol' : t;
    let out = '';
    for (let i = 0; i < t.length;) {
      const word = WORDS.find(([w]) => t.startsWith(w, i));
      const m = /^\d{1,3}[A-Z]{1,2}/.exec(t.slice(i));
      const who = m && [m[0], m[0].slice(0, -1)].find(nuclide);
      if (word) { out += word[1]; i += word[0].length; } else if (who) { out += nuclide(who); i += who.length; } else if (/\d/.test(t[i])) { out += /^\d+/.exec(t.slice(i))[0]; i += /^\d+/.exec(t.slice(i))[0].length; } else if (LETTERS[t[i]]) { out += LETTERS[t[i]]; i++; } else return t;
    }
    return out;
  }

  /* The units in what follows a name, as they are written, and its words in small letters: those of five letters and
     more, and a few short ones, since the others are abbreviations. */
  const REST = [[/(\d) ?(US)\b/g, '$1 µs'], [/(\d) ?(Y|D|H|M|S|MS|NS|PS|FS|AS)\b/g, (m, n, u) => `${n} ${u === 'M' ? 'min' : u.toLowerCase()}`],
    [/\bKEV\b/g, 'keV'], [/\bMEV\b/g, 'MeV'], [/\bGEV\b/g, 'GeV'], [/\bEV\b/g, 'eV'], [/\bE=TH\b/g, 'E=thermal'],
    [/\bMOSSBAUER\b/g, 'Mössbauer'], [/\bCOULOMB\b/g, 'Coulomb'], [/\b(?:[A-Z]{5,}|RES|ATOM|SET|NOT|LOW|HIGH|SPIN|REST|FROM|DATA|FAST|COLD|TWO|AVG|AV|MOM|COIN)\b/g, (w) => w.toLowerCase()]];
  const rest = (text) => REST.reduce((t, [what, by]) => t.replace(what, by), text).replace(/^:\s*(?=\S)/, ': ');

  /* The nuclides before a decay or a reaction, one or more: '' where one of them is none. */
  function targets(text) {
    const all = text.split(',').map((x) => nuclide(x.trim()) || heavy(x.trim()) || natural(x.trim()));
    return all.every(Boolean) ? all.join(', ') : '';
  }
  /* "26710", element 110 by its number, which has two figures there; and "1NN", the neutron. */
  function heavy(text) {
    if (text === '1NN' || text === '1N') return '¹n';
    const m = /^(\d{3})(\d\d)$/.exec(text);
    const el = m && C.ELEMENTS[100 + Number(m[2])];
    return el ? `${C.sup(m[1])}${el[0]}` : '';
  }
  /* A target of the element as it is found: "PB". */
  const natural = (text) => { const el = /^[A-Z]{1,2}$/.test(text) && symbolOf(text); return el ? el[0] : ''; };

  /**
   * A data set's name written out: "226RA A DECAY (1603 Y)" is ²²⁶Ra α decay
   * (1603 y), "177HF(N,G) E=TH" ¹⁷⁷Hf(n,γ) E=thermal, "ADOPTED LEVELS, GAMMAS"
   * Adopted levels, gammas.
   *
   * @param {string} dsid - as ENSDF has it
   * @returns {string} with raised figures as characters; as it stands, where
   *   it is none of these
   */
  function setName(dsid) {
    const t = String(dsid || '').trim();
    /* The nuclides that decay, one or more, and how: "248CM,252CF SF DECAY". */
    const d = /^([\dA-Z,]+) +([\dA-Z+-]+) +DECAY\b(.*)$/.exec(t);
    const who = d && targets(d[1]);
    if (who) return `${who} ${C.modeText(d[2])} decay${rest(d[3])}`;
    /* A reaction, or several of them after one another: "36AR(A,PG),(A,P)". */
    let out = '', left = t;
    for (;;) {
      const r = /^(,? *)([\dA-Z]*(?:, ?[\dA-Z]+)*)\(([^() ][^()]*,[^()]+)\)/.exec(left);
      const of = r && r[2] ? targets(r[2]) : '';
      if (!r || (r[1] && !out) || (r[2] && !of)) break;
      out += `${out ? ', ' : ''}${of}(${r[3].split(',').map(particle).join(',')})`;
      left = left.slice(r[0].length);
    }
    if (out) return out + rest(left);
    if (/^[A-Z][A-Z,: ]+$/.test(t)) return t.charAt(0) + t.slice(1).toLowerCase().replace(/: *(hi|li)$/, (m, x) => `: ${x === 'hi' ? 'HI' : 'Li'}`).replace(/:(?=\S)/g, ': ');
    return t;
  }

  /** A day of the file's, "14-NOV-2012", "1-Jan-2010": "14 Nov 2012"; anything else as it stands. */
  function day(text) {
    const m = /^(\d{1,2})-([A-Za-z]{3})[a-z]*-(\d{4})$/i.exec(String(text || '').trim());
    return m ? `${+m[1]} ${m[2].charAt(0).toUpperCase()}${m[2].slice(1).toLowerCase()} ${m[3]}` : String(text || '');
  }

  return { people, printed, evaluation, database, setName, day };
});
