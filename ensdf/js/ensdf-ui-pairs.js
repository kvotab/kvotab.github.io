/* ==========================================================================
   ENSDF.HTML, THE PAGE: GAMMA RAYS IN COINCIDENCE

   The table under a decay scheme: which two of its gamma rays come in one
   decay, how often, and the energy of the peak where both are caught at
   once. ensdf-coincidence.js works it out from the scheme. It is of every
   ray the data sets drawn place, drawn or not; with one of them picked out
   in the drawing it is of those that come with it. The scheme's own file,
   ensdf-ui-scheme.js, says when to draw it, and puts the whole of it into
   the files it saves. The map of the page's files is in ensdf-ui-core.js.
   ========================================================================== */
(function (ui) {
  'use strict';

  // What this file uses of the files before it.
  const {
    // ensdf-ui-core.js
    $, supHtml, redraw,
  } = ui;

  const C = KVOT_ENSDF_CORE;
  const CO = KVOT_ENSDF_COINCIDENCE;
  const INV = KVOT_ENSDF_INVENTORY;
  const DOM = KVOT_ENSDF_DOM;

  /* So many are shown at first; so many when all are asked for, the rest being in the files. */
  const FEW = 12, MANY = 1000;
  const NBSP = String.fromCharCode(0xA0);

  let blocks = [];         // the decays in the drawing, as ensdf-ui-scheme.js has them: {scheme, mode, z, a, nuc, …}
  let picked = null;       // the ray picked out in it: {block, ray}
  let by = 'both', turned = false, whole = false;

  const known = new WeakMap();   // a scheme -> its pairs
  function pairsOf(b) {
    if (!known.has(b.scheme)) known.set(b.scheme, CO.pairs(b.scheme, b.z));
    return known.get(b.scheme);
  }

  const count = (n) => n.toLocaleString('en');
  const decayOf = (b) => `${C.modeText(b.mode)} → ${C.plainName(b.z, b.a, 0, b.nuc)}`;
  const listed = (list) => (list.length < 2 ? list.join('') : `${list.slice(0, -1).join(', ')} and ${list[list.length - 1]}`);
  /* The peak where both are caught at once: their energies' sum, to the place that both have. */
  function sumText(r, q) {
    const places = (t) => (/\.(\d+)/.exec(String(t)) || ['', ''])[1].length;
    return (r.e + q.e).toFixed(Math.min(places(r.row[0]), places(q.row[0])));
  }
  const often = (p) => (p >= 1 ? p.toFixed(2) : p >= 0.001 ? p.toPrecision(3) : INV.numText(p));
  const part = (p, i) => (i > 0 ? `${p >= 1e-5 * i ? (100 * p / i).toPrecision(3) : INV.numText(100 * p / i)}${NBSP}%` : '–');

  /* What each heading orders by; the most frequent first, and the lowest energy. */
  const ORDER = {
    both: (x, y) => y.p - x.p,
    first: (x, y) => x.r.e - y.r.e || y.p - x.p,
    then: (x, y) => x.q.e - y.q.e || y.p - x.p,
    sum: (x, y) => (x.r.e + x.q.e) - (y.r.e + y.q.e),
  };
  function rowsNow() {
    const rows = [];
    blocks.forEach((b, n) => {
      if (picked && picked.block !== n) return;
      for (const x of pairsOf(b).list) if (!picked || x.i === picked.ray || x.j === picked.ray) rows.push({ ...x, b, r: b.scheme.rays[x.i], q: b.scheme.rays[x.j] });
    });
    rows.sort(ORDER[by]);
    return turned ? rows.reverse() : rows;
  }

  /* What is not in the table, and which rays it says are by themselves. */
  function notes(shown) {
    const out = [];
    if (shown.some((x) => x.about)) out.push('≈ stands where the database lacks a conversion coefficient or an intensity that could change the figure by more than a twentieth.');
    for (const b of blocks) {
      const s = b.scheme, got = pairsOf(b), who = blocks.length > 1 ? `<b>${supHtml(C.modeText(b.mode))}</b>: ` : '';
      const least = got.free.length ? s.rays[got.free[0]].i / 1000 : 0, free = got.free.filter((i) => s.rays[i].i >= least).slice(0, 6);
      if (free.length && !picked) out.push(`${who}By ${free.length > 1 ? 'themselves' : 'itself'}, or with another γ ray in less than 1 % of the decays that give ${free.length > 1 ? 'them' : 'it'}: ${listed(free.map((i) => DOM.energyText(s.rays[i].row[0])))} keV.`);
      if (got.late.length) {
        const levels = got.late.slice(0, 3).map((l) => { const x = s.levels[l]; return `${DOM.energyText(x.text)} keV${x.t ? ` (${C.halfLifeText({ t: x.t, dt: x.dt })})` : ''}`; });
        out.push(`${who}What leaves the ${got.late.length > 1 ? 'levels' : 'level'} at ${listed(levels)}${got.late.length > 3 ? ` and ${got.late.length - 3} more` : ''} comes too late to be in coincidence with what led there.`);
      }
      const not = ['X-rays'];
      if (s.feeds.some((f) => f.kind === 'ec' && parseFloat(f.row[1]) > 0)) not.push('the 511 keV photons of its positrons');
      if (got.open.length) not.push(`${got.open.length === 1 ? 'a γ ray' : `${count(got.open.length)} γ rays`} without an intensity in the data set`);
      if (got.weak) not.push(`${got.weak === 1 ? 'one pair' : `${count(got.weak)} pairs`} ${s.relative ? 'that come far more seldom' : 'that come in less than one decay in a million'}`);
      out.push(`${who}Not listed: ${listed(not)}.`);
    }
    return out;
  }

  function table(rows) {
    const shown = rows.slice(0, whole ? MANY : FEW), two = blocks.length > 1;
    const head = (label, key) => ui.orderHead(label, { by: key, now: by, down: (key === 'both') !== turned, action: 'nz:pairSort' });
    const relative = blocks.map((b) => b.scheme.relative), mixed = new Set(relative).size > 1;
    const of = picked ? DOM.energyText(blocks[picked.block].scheme.rays[picked.ray].row[0]) : '';
    const n = rows.length, says = picked
      ? `In coincidence with ${of} keV, picked out in the drawing: ${n === 1 ? 'one γ ray' : `${count(n)} γ rays`}.`
      : `${n === 1 ? 'One pair' : `${count(n)} pairs`} of γ rays in coincidence.`;
    const line = (x) => `<tr>${two ? `<td class="text">${supHtml(decayOf(x.b))}</td>` : ''}<td>${DOM.energyText(x.r.row[0])}</td><td>${DOM.energyText(x.q.row[0])}</td>`
      + `<td>${x.about ? `≈${NBSP}` : ''}${supHtml(often(x.p))}${mixed && x.b.scheme.relative ? ' relative' : ''}</td><td>${supHtml(part(x.p, x.r.i))}</td><td>${supHtml(part(x.p, x.q.i))}</td><td>${sumText(x.r, x.q)}</td></tr>`;
    return `<div class="nz-table-wrap"><table class="nz-table nz-chain-tab nz-pairs"><caption>${says} Of the first, of the second: in how many of the decays that give it the other comes too.</caption>
      <thead><tr>${two ? '<th scope="col" class="text">Decay</th>' : ''}${head('First, keV', 'first')}${head('Second, keV', 'then')}${head(relative.every(Boolean) ? 'Both, relative' : 'Both in 100 decays', 'both')}<th scope="col">Of the first</th><th scope="col">Of the second</th>${head('Sum, keV', 'sum')}</tr></thead>
      <tbody>${shown.map(line).join('')}</tbody></table></div>`
      + (shown.length < n ? `<p><button type="button" class="nz-btn secondary" data-on-click="nz:pairAll" data-rest="The first ${count(shown.length)} of ${count(n)} pairs."${whole ? ' hidden' : ''}>Show ${n > MANY ? `${count(MANY)} of ${count(n)}` : `all ${count(n)}`} pairs</button></p>` : '')
      + (whole && n > MANY ? `<p class="nz-note">The first ${count(MANY)}: the files that Save writes have all ${count(n)}.</p>` : '')
      + `<ul class="nz-note">${notes(shown).map((t) => `<li>${t}</li>`).join('')}</ul>`;
  }

  function draw() {
    const box = $('nzSchemePairs');
    const some = blocks.filter((b) => b.scheme.rays.length > 1);
    if (!some.length) { box.innerHTML = ''; return; }
    redraw(box, () => {
      const rows = rowsNow();
      if (rows.length) box.innerHTML = table(rows);
      else if (picked) box.innerHTML = `<p class="nz-cap">No other γ ray is in coincidence with ${DOM.energyText(blocks[picked.block].scheme.rays[picked.ray].row[0])} keV, picked out in the drawing.</p>`;
      else if (some.every((b) => b.scheme.shares)) box.innerHTML = '<p class="nz-note">How often two of the γ rays are in coincidence cannot be worked out: the data set gives each only relative to the others from the same level.</p>';
      else box.innerHTML = '<p class="nz-cap">No two of its γ rays are in coincidence.</p>';
    }, () => box.querySelector('button'));
  }

  /**
   * The table drawn, or taken away.
   *
   * @param {Array} now - the decays in the drawing, none where there is no drawing
   * @param {{block: number, ray: number}|null} [what] - what is picked out in it; a level is no ray
   */
  function renderPairs(now, what = null) {
    if (now.length !== blocks.length || now.some((b, i) => b.scheme !== blocks[i].scheme)) whole = false;
    blocks = now;
    picked = what && what.ray !== undefined ? what : null;
    draw();
  }

  /** The same for a file, every pair of it, with the way of decay as the scheme's other tables write it. */
  function pairTable(now, way) {
    const rows = now.flatMap((b) => pairsOf(b).list.map((x) => {
      const r = b.scheme.rays[x.i], q = b.scheme.rays[x.j], per = (i) => (i > 0 ? +(100 * x.p / i).toPrecision(5) : '');
      return [way(b), r.row[0], q.row[0], +x.p.toPrecision(5), per(r.i), per(q.i), sumText(r, q), x.about ? 'yes' : 'no'];
    }));
    return { name: 'Coincidences', columns: [{ name: 'decay', width: 16, text: true }, 'first gamma keV', 'second gamma keV', 'intensity of both', 'of the first %', 'of the second %', 'sum keV', { name: 'only about', text: true }], rows };
  }

  registerActions({
    'nz:pairSort': (ev, el) => { if (el.dataset.by === by) turned = !turned; else { by = el.dataset.by; turned = false; } draw(); },
    'nz:pairAll': () => { whole = true; draw(); },
  });

  // What the files after this one use of it.
  Object.assign(ui, {
    renderPairs, pairTable,
  });
}(EnsdfUI));
