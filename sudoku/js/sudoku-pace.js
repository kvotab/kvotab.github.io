/* ==========================================================================
   SUDOKU - LOOKING BACK ON A GAME (SU_PACE)

   What a solved game tells about itself: how the digits came in as the time
   went, where the longest stop was, and which technique would have been the
   way on from there. The page notes every digit that comes and goes with
   the second of the game's time it did so (game.pace: second, cell * 10 +
   digit, second, ...; digit 0 when it was taken away).

     read(givens, pace, solution)   the board as it went: [{ at, right }], the
                                    moments when the number of right digits
                                    grew, or null when the notes do not lead
                                    to the solution (a game begun before they
                                    were taken, or cut off)
     wayOn(values)                  the hardest of the steps that lead to the
                                    next digit from a board: { step, hard }
     look(givens, pace, solution, secs)
                                    { line, end, all, stop } or null. line:
                                    [[second, share filled], ...] from 0 to
                                    end; all: the digits that were to be
                                    filled in; stop: { from, to, secs, left,
                                    cell, digit, step }, or null when no stop
                                    stands out
   ========================================================================== */
const SU_PACE = ((L) => {
  'use strict';

  // A stop is told of when it is half a minute long or more, and twice as long as the game's usual one.
  const LEAST = 30;

  function read(givens, pace, solution) {
    if (!Array.isArray(pace) || !pace.length || pace.length % 2 || !solution) return null;
    const v = Int8Array.from(givens), moments = [];
    let right = 0, most = 0;
    for (let k = 0; k < pace.length; k += 2) {
      const at = pace[k], cell = (pace[k + 1] / 10) | 0, digit = pace[k + 1] % 10;
      if (!(cell >= 0 && cell < 81) || givens[cell]) return null;
      if (v[cell] === solution[cell]) right--;
      v[cell] = digit;
      if (digit && digit === solution[cell]) {
        right++;
        // (a digit taken away and put back is no step on)
        if (right > most) { most = right; moments.push({ at, cell, digit, right, values: Int8Array.from(v, (d, i) => (d === solution[i] ? d : 0)) }); }
      }
    }
    return v.every((d, i) => d === solution[i]) ? moments : null;
  }

  function wayOn(values) {
    const s = L.makeState(Int8Array.from(values));
    let hard = null;
    for (let k = 0; k < 80; k++) {
      const step = L.nextStep(s, {});
      if (!step) return null;
      if (!hard || L.TECH[step.t].index > L.TECH[hard.t].index) hard = step;
      if (step.place.length) return { step, hard };
      L.apply(s, step);
    }
    return null;
  }

  function look(givens, pace, solution, secs) {
    const moments = read(givens, pace, solution);
    if (!moments || moments.length < 5) return null;
    const all = moments.length, end = Math.max(secs || 0, moments[all - 1].at, 1);
    const line = [[0, 0]];
    for (const m of moments) line.push([m.at, m.right / all]);
    // (several digits in one second are one point of the line)
    const thin = line.filter((p, k) => k === line.length - 1 || line[k + 1][0] !== p[0]);
    let stop = null;
    const waits = [];
    moments.forEach((m, k) => {
      const from = k ? moments[k - 1].at : 0, wait = m.at - from;
      waits.push(wait);
      if (!stop || wait > stop.secs) stop = { from, to: m.at, secs: wait, left: all - k, cell: m.cell, digit: m.digit, before: k ? moments[k - 1].values : Int8Array.from(givens) };
    });
    waits.sort((a, b) => a - b);
    if (stop.secs < LEAST || stop.secs < 2 * waits[waits.length >> 1]) stop = null;
    else {
      const way = wayOn(stop.before);
      stop.step = way ? way.hard : null;
    }
    return { line: thin, end, all, stop };
  }

  return { LEAST, read, wayOn, look };
})(typeof SU_LOGIC !== 'undefined' ? SU_LOGIC : require('./sudoku-logic.js'));

if (typeof module !== 'undefined' && module.exports) module.exports = SU_PACE;
