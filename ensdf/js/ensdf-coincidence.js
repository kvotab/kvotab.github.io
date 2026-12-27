/* ==========================================================================
   ENSDF.HTML: GAMMA RAYS IN COINCIDENCE

   Which gamma rays of a decay are given off together, one after the other
   on the way down the daughter's levels, and how often. Two that reach a
   detector at once are counted as one of their energies' sum: the peak of
   each loses that count, and a peak at the sum gains it. The closer the
   source, the more of them do, and who measures there corrects for it with
   these figures; and an unexplained peak may be such a sum. No DOM in it,
   so Node runs it too.

     pairs()      every two rays of a scheme that one decay may give
     mostOf()     about how large a conversion coefficient may be, for a
                  ray that the database has none for

   How often: a ray i that ends in level B, and a ray j that leaves level C,
   which is B or lies under it, are given off together in

       I(i) x way(B, C) x I(j) / T(C)

   of 100 decays. T(C) is all that leaves C, each transition with those that
   give an electron in the ray's place, I (1 + cc), and way(B, C) the share
   of the times the nucleus stands at B that it comes to C: 1 where they are
   one level, and otherwise found from the bottom up, each way out of a level
   by its part of T. It is never more often than j is given off at all, which
   the intensities of a file, each with its uncertainty, may make it. A level
   that lives a microsecond or more ends it: what leaves it is no longer at
   the same time.

   A ray that the file gives no intensity is not counted, but for one that is
   the only way out of its level: the 140.5 keV of 99Tc after 99Mo, which the
   file leaves open since most of it comes later, by way of the isomer. What
   comes to that level leaves by it, whatever its intensity.

   One global: KVOT_ENSDF_COINCIDENCE (module.exports under Node). Takes a
   scheme of KVOT_ENSDF_SCHEME (ensdf-scheme.js), and nothing else.
   ========================================================================== */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.KVOT_ENSDF_COINCIDENCE = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /* Two rays that come together less often than this, in 100 decays, are counted and not listed; of a data set with
     relative intensities, less than this part of 100 times its strongest ray. */
  const LEAST = 1e-4;
  /* A missing conversion coefficient that could change a figure by more than this part of it is said to. */
  const MATTERS = 0.05;
  /* A ray that another comes with in less than this part of the decays that give it is as good as free of them. */
  const FREE = 0.01;

  /**
   * About how large a conversion coefficient may be: the larger of what those
   * of M1 and of E2 transitions are by a line through the ones a release has
   * (ensdf/tests/test-coincidence.js holds it against them). It serves only
   * to tell where one that is missing matters, and is in no figure.
   *
   * @param {number} e - the ray's energy, keV
   * @param {number} z - the atomic number of the nuclide that gives it
   */
  const mostOf = (e, z) => Math.max(2.4e-4 * z ** 4.99 * e ** -2.56, 43 * z ** 2.71 * e ** -3.08);

  /* From one level of spin 0 to another no gamma ray leads: such a transition gives an electron, or a pair of them. */
  const noRay = (r, levels) => /^[([]*E0[)\]]*$/.test(String(r.row[4] || '').trim()) || (/^0[+-]$/.test(levels[r.from].j) && /^0[+-]$/.test(levels[r.to].j));

  /**
   * The pairs of gamma rays that one decay may give.
   *
   * @param {Object} s - scheme() of ensdf-scheme.js
   * @param {number} z - the daughter's atomic number
   * @returns {{list: Array<{i: number, j: number, p: number, about: boolean}>, weak: number, free: number[], open: number[], late: number[]}}
   *   list: the most frequent first; i and j are places in s.rays, i the one
   *     given off first; p in how many of 100 decays both are, or in the data
   *     set's own measure where its intensities are relative; about: what the
   *     database does not have, a conversion coefficient or an intensity,
   *     could change p by more than a twentieth
   *   weak: how many more come together too seldom to be listed
   *   free: the rays that no other comes with, or one in less than a
   *     hundredth of the decays that give them, the most intense first
   *   open: the rays left out, since the file gives them no intensity
   *   late: the levels, places in s.levels, that break a cascade
   *   Nothing at all where the data set's intensities compare only the rays
   *   from one and the same level (s.shares).
   */
  function pairs(s, z) {
    const out = { list: [], weak: 0, free: [], open: [], late: [] };
    if (s.shares) return out;
    const { rays, levels } = s;
    const seen = rays.map((r) => r.i > 0 && !r.upper);
    /* What a ray counts as among those of its level: its intensity, and 1 for one that is the only way out. */
    const only = rays.map((r, i) => !seen[i] && !r.upper && levels[r.from].out.length === 1);
    const light = rays.map((r, i) => (seen[i] ? r.i : only[i] && !noRay(r, levels) ? 1 : 0));
    /* All transitions of its kind, with the coefficients the database has; and with as much as what it does not have may
       be: a coefficient, an intensity that is given as a limit, and a tenth of the others for one that is not given. */
    const kc = (r) => (r.cc > 0 ? r.cc : 0), kcMost = (r) => (r.cc >= 0 ? r.cc : mostOf(r.e, z));
    const all = rays.map((r, i) => (seen[i] ? r.i * (1 + kc(r)) : only[i] ? 1 + (light[i] ? kc(r) : 0) : 0));
    const leave = (T) => levels.map((l) => l.out.reduce((t, i) => t + T[i], 0));
    const T = leave(all);
    const most = rays.map((r, i) => (seen[i] ? r.i * (1 + kcMost(r)) : only[i] ? 1 + (light[i] ? kcMost(r) : 0) : r.upper ? (r.i || 0) * (1 + kcMost(r)) : T[r.from] / 10));
    const M = leave(most);
    /* From each level, the share of the times it is come to that `goal` is come to as well. A ray's level is always over the one it ends in. */
    const wayTo = (goal, part, total) => {
      const way = new Float64Array(levels.length);
      way[goal] = 1;
      for (let l = goal + 1; l < levels.length; l++) {
        if (levels[l].late || !total[l]) continue;
        let share = 0;
        for (const i of levels[l].out) if (part[i]) share += part[i] * way[rays[i].to];
        way[l] = share / total[l];
      }
      return way;
    };
    const least = s.relative ? LEAST / 100 * rays.reduce((top, r, i) => (seen[i] && r.i > top ? r.i : top), 0) : LEAST;
    const others = new Float64Array(rays.length);   // for each ray, how many others come with it, in 100 decays
    levels.forEach((l, c) => {
      if (l.late && l.in.length && l.out.length) out.late.push(c);
      if (l.late || !T[c]) return;
      const way = wayTo(c, all, T), wide = wayTo(c, most, M);
      rays.forEach((r, i) => {
        if (!seen[i] || !way[r.to]) return;
        for (const j of l.out) {
          if (!light[j]) continue;
          const often = (w, total) => { const p = r.i * w[r.to] * light[j] / total[c]; return seen[j] ? Math.min(p, r.i, rays[j].i) : p; };
          const p = often(way, T);
          others[i] += p;
          others[j] += p;
          if (p < least) { out.weak += 1; continue; }
          out.list.push({ i, j, p, about: Math.abs(often(wide, M) - p) > MATTERS * p });
        }
      });
    });
    out.list.sort((a, b) => (b.p - a.p) || (rays[a.i].e - rays[b.i].e) || (rays[a.j].e - rays[b.j].e));
    const used = new Set(out.list.map((x) => x.j));
    out.open = rays.map((r, i) => i).filter((i) => !seen[i] && !used.has(i));
    out.free = rays.map((r, i) => i).filter((i) => seen[i] && others[i] < FREE * rays[i].i).sort((a, b) => rays[b].i - rays[a].i);
    return out;
  }

  return { LEAST, mostOf, pairs };
});
