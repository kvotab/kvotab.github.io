/* ==========================================================================
   PREMIÄR - THE PLAYERS' OWN LIST (premiar-own.js)

   The players may add films and songs of their own to the game: a line for
   each, with its year, its title, who performs it (a song) and the address
   of its video on YouTube. This file reads such a text.

   A line may have its parts in any order, apart from each other by
   semicolons, tabs (as copied from a spreadsheet) or upright bars: the
   part with an address is the video, the first that is only a year is the
   year, and of the others the first is the title and the second the
   performer. A line with no such marks in it is read too, as people write
   them: "ABBA - Waterloo (1974) https://youtu.be/...". Empty lines, and
   those that begin with #, are passed over.

   Pure: no page, no network. Node runs this file for the tests.

     PM_OWN.read(text, what)      {cards, bad}: the cards of the game, each
                                  {id, y, t, sv, by, v, d, own}, and the lines
                                  that could not be read, each {n, why, text}
                                  (why: 'link', 'year', 'title', 'twice', 'many')
     PM_OWN.video(text)           the id of the YouTube video an address leads to
   ========================================================================== */

const PM_OWN = (() => {
  'use strict';

  const MAX = 500;                 // films or songs in a list
  const LONG = 120;                // letters of a title or a name
  const FIRST = 1880;              // the years the game takes (premiar-game.js)
  const LAST = 2100;

  // An address of a video on YouTube, in any of the forms it is given in.
  const LINK = /(?:https?:\/\/)?(?:[a-z]+\.)?(?:youtu\.be\/|youtube(?:-nocookie)?\.com\/(?:watch\/?\?(?:[^\s;|]*?&)?v=|embed\/|shorts\/|live\/|v\/))([A-Za-z0-9_-]{11})(?![A-Za-z0-9_-])[^\s;|]*/i;
  const MARKS = /[\t;|]/;

  function video(text) {
    const m = LINK.exec(String(text || ''));
    return m ? m[1] : '';
  }

  const tidy = (x) => x.replace(/\s+/g, ' ').trim().replace(/^"(.*)"$/, '$1').trim();
  const cut = (x) => x.slice(0, LONG).trim();

  function yearOf(text) {
    const y = Number(text);
    return y >= FIRST && y <= LAST ? y : 0;
  }

  // The year among the parts of a line, and the parts without it: a part
  // that is only a year, else a year in brackets, else one at the end or
  // the beginning of a part.
  function takeYear(parts) {
    const only = parts.findIndex((p) => /^\(?\d{4}\)?$/.test(p) && yearOf(p.replace(/[()]/g, '')));
    if (only >= 0) return { y: yearOf(parts[only].replace(/[()]/g, '')), rest: parts.filter((p, i) => i !== only) };
    for (const form of [/[([](\d{4})[)\]]/, /(?:^|[\s,])(\d{4})$/, /^(\d{4})(?=[\s,:.-])/]) {
      for (let i = 0; i < parts.length; i++) {
        const m = form.exec(parts[i]);
        const y = m ? yearOf(m[1]) : 0;
        if (!y) continue;
        const left = tidy((parts[i].slice(0, m.index) + ' ' + parts[i].slice(m.index + m[0].length)).replace(/^[\s,:.\-–—]+|[\s,:\-–—]+$/g, ''));
        return { y, rest: parts.map((p, k) => (k === i ? left : p)).filter(Boolean) };
      }
    }
    return { y: 0, rest: parts };
  }

  function readLine(line, what) {
    const m = LINK.exec(line);
    if (!m) return { why: 'link' };
    const parts = (line.slice(0, m.index) + '\t' + line.slice(m.index + m[0].length)).split(MARKS).map(tidy)
      .map((p) => p.replace(/^[-–—,:]\s+|\s+[-–—,:]$/g, '')).filter((p) => /[\p{L}\p{N}]/u.test(p));
    const { y, rest } = takeYear(parts);
    if (!y) return { why: 'year' };
    let [t, by] = rest;
    if (!t) return { why: 'title' };
    // "ABBA - Waterloo": who performs a song comes first
    const two = what === 'music' && !by ? /^(.+?)\s+[-–—]\s+(.+)$/.exec(t) : null;
    if (two) [, by, t] = two;
    return { card: { id: 'y' + m[1], y, t: cut(t), sv: '', by: what === 'music' ? cut(by || '') : '', v: m[1], d: 0, own: true } };
  }

  // what: 'films' or 'music'.
  function read(text, what) {
    const cards = [];
    const bad = [];
    const seen = new Set();
    String(text || '').split(/\r\n|\r|\n/).forEach((raw, i) => {
      const line = raw.trim();
      if (!line || line[0] === '#') return;
      const r = readLine(raw, what);
      const why = r.why || (seen.has(r.card.v) ? 'twice' : '') || (cards.length >= MAX ? 'many' : '');
      if (why) {
        bad.push({ n: i + 1, why, text: line.slice(0, LONG) });
        return;
      }
      seen.add(r.card.v);
      cards.push(r.card);
    });
    return { cards, bad };
  }

  return { MAX, LONG, read, video };
})();

if (typeof module !== 'undefined') module.exports = PM_OWN;
