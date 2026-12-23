/* ==========================================================================
   SUDOKU - THE WORKER

   sudoku.html's heavy work, away from the page so that it never stalls:
   making a new puzzle of a level ({ make: level, seed }) and reading a
   picture ({ scan: { gray, w, h, corners, still } }, SU_SCAN.read); { model }
   hands it the digit reader's weights. Each message has an id, and the
   answer carries it back with { result } or { error }.
   ========================================================================== */
/* global SU_CORE, SU_GEN, SU_SCAN */
importScripts('./sudoku-core.js?v=20261129b', './sudoku-logic.js?v=20261129', './sudoku-gen.js?v=20261129', './sudoku-scan.js?v=20261223');

self.onmessage = (e) => {
  const m = e.data || {};
  try {
    if (m.model) {
      SU_SCAN.setModel(m.model);
      self.postMessage({ id: m.id, result: true });
    } else if (m.make) {
      const p = SU_GEN.make(m.make, SU_CORE.rng(m.seed >>> 0), { tries: 2000 });
      self.postMessage({ id: m.id, result: p ? { puzzle: SU_CORE.format(p.puzzle), score: p.score } : null });
    } else if (m.scan) {
      const s = m.scan;
      const r = SU_SCAN.read(s.gray, s.w, s.h, SU_CORE, { corners: s.corners || null, still: !!s.still });
      self.postMessage({ id: m.id, result: r });
    } else self.postMessage({ id: m.id, error: 'unknown request' });
  } catch (err) {
    self.postMessage({ id: m.id, error: String(err && err.message || err) });
  }
};
