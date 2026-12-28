/* ==========================================================================
   RTM.HTML: WHAT IS WRITTEN OVER WHAT IS HANDED ON

   The name of every file that the page saves, and the heading of every column
   in it, each written in one manner wherever it is from, with no page in it:

     stem(file, title)     what a file is of, as its name begins: the file
                           that was opened, else the model's title
     file(of, parts, last)
                           the whole name: what it is of, the tab, what is
                           drawn there; and what the name of every file of a
                           run ends in that did not reach its end, part
     head(thing, unit, where, when)
                           a column's heading
     corner(what, down, across)
                           the heading in the corner of a table of numbers
                           over two things

   A NAME is in small letters with _ between what it is made of:

       acidcolumn_time_cell0       the example, Against time, the cell
       mywater_map_pH              the file that was opened, the map, what of
       mywater_map_pH_part         the same, of a run that stopped on its way

   What the model calls by a name -- a species, a quantity -- keeps its
   letters as they are, since Co is not CO: mywater_distance_Ca+2. No name has
   a sign in it that Windows refuses, \ / : * ? " < > | and those that are not
   seen, nor ends in a full stop or a blank, nor is one of the words by which
   Windows calls its devices; and none is longer than MOST characters. Where
   one would be, what the file is of gives way first, as the reader knows it.

   A HEADING says the thing, its unit, where and when, in that order:

       Ca+2 (mol/kgw) at cell 0 (0.0025 m)
       H+ (mol/kgw) at 8.02 h
       SI(Calcite) at cell 0 (0.0025 m), 8.02 h
       pH: distance (m) down, time (h) across

   rtm/tests/test-names.js runs these in Node.

   One global, RtmNames.
   ========================================================================== */
(function (root, factory) {
  const api = factory();
  root.RtmNames = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // The characters of a name, what it ends in (.csv) not counted; and how many of them a title may take, and what it is of at the least.
  const MOST = 80;
  const TITLE = 40;
  const LEAST = 16;
  // What Windows calls its devices by: no file may be, whatever it ends in.
  const DEVICE = /^(?:con|prn|aux|nul|com[0-9]|lpt[0-9])(?:\.|$)/i;

  /**
   * A text as a part of a name: its letters and figures, whatever language they are of, with the + - and . of a formula and a
   * number; everything else, a blank or a bracket, is one _ between them.
   */
  const part = (text) => String(text === null || text === undefined ? '' : text).normalize('NFC')
    .replace(/[^\p{L}\p{M}\p{N}+.-]+/gu, '_').replace(/^[_.]+|[_.]+$/g, '');

  /** The first `most` characters of a name, cut between two words of it where that leaves half of them or more. */
  function cut(name, most) {
    const all = Array.from(name);
    if (all.length <= most) return name;
    const kept = all.slice(0, most).join('');
    const at = all[most] === '_' ? kept.length : kept.lastIndexOf('_');
    return (at >= kept.length / 2 ? kept.slice(0, at) : kept).replace(/[_.]+$/, '');
  }

  /**
   * What a file is of: `file`, the name of the one that was opened, the folders it is in and what it ends in left out; without
   * one, the model's own title, its first words; without that, the page.
   */
  function stem(file, title = '') {
    // (Not begun with a sign: a command line takes -a for an option, and a name that begins with a full stop is not shown.)
    const small = (text) => part(text).toLowerCase().replace(/^[-+_.]+/, '');
    return small(String(file || '').replace(/^.*[\\/]/, '').replace(/\.[^. ]{1,8}$/, '')) || cut(small(title), TITLE) || 'rtm';
  }

  /** The name of a file: `of`, what it is of (stem), then the parts given, those that are empty left out; `last` stays whatever is cut. */
  function file(of, parts = [], last = '') {
    const end = last ? `_${last}` : '';
    const rest = parts.map(part).filter(Boolean).join('_');
    const room = MOST - end.length;
    const lead = cut(of, Math.max(LEAST, room - (rest ? Array.from(rest).length + 1 : 0)));
    const name = `${lead}${rest ? `_${cut(rest, room - Array.from(lead).length - 1)}` : ''}${end}`;
    return DEVICE.test(name) ? `rtm_${name}` : name;
  }

  /** A text with the unit it is in: Ca+2 (mol/kgw); one that says it already, or that has none, as it is; × 10³ without brackets. */
  const withUnit = (text, unit) => (!unit || text.includes(`(${unit})`) ? text : /^×/.test(unit) ? `${text} ${unit}` : `${text} (${unit})`);

  /** The same text without that unit, where the numbers beside it have it: share (kg/m3) is share. */
  const bare = (text, unit) => (unit ? text.replace(` (${unit})`, '') : text);

  /** A column's heading. `where` and `when` are places and times as the page says them, cell 0 (0.0025 m) and 8.02 h, or ''. */
  const head = (thing, unit = '', where = '', when = '') => {
    const at = [where, when].filter(Boolean).join(', ');
    return `${withUnit(thing, unit)}${at ? ` at ${at}` : ''}`;
  };

  /** What the first cell says of a table of `what` with one thing down its first column and another along its first row. */
  const corner = (what, down, across) => `${what}: ${down} down, ${across} across`;

  return { MOST, part, cut, stem, file, withUnit, bare, head, corner };
}));
