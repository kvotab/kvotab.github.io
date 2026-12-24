/* ==========================================================================
   FARF31.HTML: A NUCLIDE, OR THE CHAIN IT STARTS, FROM THE DECAY DATA

   The dialog behind "Nuclide or chain…", and the half-life of a name typed
   in the table that the page does not have itself. The data are ICRP
   Publication 107's (resources/js/rndecaydata.js), fetched the first time
   they are asked for; a nuclide the page has a half-life of its own for
   keeps that one.
   ========================================================================== */
/* global decaydata, KvotInfo */
(function (F) {
  'use strict';

  const { $, el, C, D, T, state, fmt } = F;

  let index = null;
  async function data() {
    if (!index) { await F.script('./resources/js/rndecaydata.js?v=20260911'); index = D.indexOf(decaydata); }
    return index;
  }

  /**
   * The half-lives of nuclides just named in the table (Farf31Case.unsure).
   * Each takes the place of the one its row had, unless that was typed: then
   * it is offered.
   * @param {Array<{name, old, was}>} rows  `old` is the name the row had, and
   *   `was` its half-life
   * @param {string} [told]  what has been said of the change, which stays said
   */
  async function lookUp(rows, told = '') {
    let all = null;
    try { all = await data(); } catch (e) { /* said below */ }
    const of = (name) => ((all && D.nuclide(all, name)) || {}).thalf, unnamed = (name) => /^N\d+$/.test(name), row = (name) => state.kase.nuclides.find((n) => n.name === name);
    const got = [], lacks = [], other = [];
    for (const { name, old, was } of rows) {
      const n = row(name), own = D.halfLife(name), x = own || of(name), typed = was !== (unnamed(old) ? 1e4 : D.halfLife(old) || of(old));
      if (!n || n.thalf !== was) continue;   // renamed again, taken out, or given one meanwhile
      if (!x) { if (!typed || !unnamed(old)) lacks.push(name); } else if (!typed) got.push({ name, x, own }); else if (!own && Math.abs(x / was - 1) > 0.1) other.push({ name, x });   // of the page's own the remarks under the table tell
    }
    const said = (list) => list.map((q) => `${q.name} ${fmt(q.x)} a`).join(', ');
    const put = (list) => {
      for (const { name, x } of list) if (row(name)) row(name).thalf = x;
      const from = (words, some) => (some.length ? `${words}: ${said(some)}.` : '');
      F.commit(`the half-life of ${list.map((q) => q.name).join(', ')}`, { told: [told, from('The page’s own half-life', list.filter((q) => q.own)), from('By ICRP Publication 107', list.filter((q) => !q.own))].filter(Boolean).join(' ') });
    };
    if (got.length) put(got);
    if (lacks.length) F.say(`The page does not know the half-life of ${lacks.join(', ')}: give it in the table.`);
    else if (other.length) F.say(`The half-life in the table is not that of ICRP Publication 107: ${said(other)}.`, { label: 'Use that', run: () => put(other) });
  }

  /** What the dialog's fields ask for: { rows, words }, rows empty when nothing can be added. */
  function asked() {
    const name = $('f31ChainName').value.trim(), all = $('f31ChainAll').checked, q = T.quantity($('f31ChainShort').value, 'time');
    $('f31ChainShort').disabled = !all;
    if (!name) return { rows: [], words: ['Type a nuclide: U238, Ra-226, Be10.'] };
    if (!index) return { rows: [], words: ['The decay data are being fetched…'] };
    if (F.fieldError($('f31ChainShort'), all && (q.error || !(q.value >= 0)) ? 'A time, in years or with its unit' : '')) return { rows: [], words: [] };
    const c = D.chain(index, name, all ? q.value : Infinity);
    if (!c) return { rows: [], words: [`${name} is not in the decay data.`] };
    const rows = c.rows.map((r) => ({ name: r.name, thalf: D.halfLife(r.name) || r.thalf }));
    const have = new Set(state.kase.nuclides.map((n) => n.name.toUpperCase())), known = rows.filter((r) => have.has(r.name.toUpperCase()));
    const time = (x) => (x === Infinity ? 'stable' : x >= 1 ? `${fmt(x)} a` : x * 365.2422 >= 1 ? `${fmt(x * 365.2422, 3)} d` : x * 8765.8 >= 1 ? `${fmt(x * 8765.8, 3)} h` : `${fmt(x * 8765.8 * 60, 3)} min`);
    const words = [el('p', { class: 'f31-chain-line' }, rows.flatMap((r, i) => [...(i ? [' → '] : []), el('b', { text: r.name }), ` ${time(r.thalf)}`]), all && c.end ? ` → ${c.end}, stable` : '')];
    if (all && c.left.length) words.push(el('p', { class: 'f31-muted', text: `Left out, as they live shorter: ${c.left.map((r) => `${r.name} ${time(r.thalf)}`).join(', ')}.` }));
    if (all) for (const n of c.notes) words.push(el('p', { class: 'f31-note', text: n }));
    if (known.length) words.push(el('p', { class: 'f31-muted', text: `${known.map((r) => r.name).join(', ')} ${known.length === 1 ? 'is' : 'are'} in the case already${known.length < rows.length ? ': “Add” puts in the others, and cuts the chain there' : ''}.` }));
    return { rows, words, none: known.length === rows.length };
  }

  function redraw() {
    const a = asked();
    $('f31ChainSeen').replaceChildren(...a.words);
    $('f31ChainAdd').disabled = !a.rows.length || a.none;
    $('f31ChainPut').disabled = !a.rows.length;
  }

  function use(after) {
    const rows = asked().rows.map((r, i) => ({ ...r, daughter: true, source: i === 0 }));
    if (!rows.length) return;
    $('f31ChainDialog').close();
    C.setNuclides(state.kase, rows, after);
    if (!after) F.forgetColors();
    const lacks = state.kase.nuclides.filter((n) => rows.some((r) => r.name === n.name) && n.kd === 0).map((n) => n.name);
    F.commit(rows.length === 1 ? `${rows[0].name} added` : `the chain of ${rows[0].name}`, { fresh: !after, told: lacks.length ? `Kd is 0 for ${lacks.join(', ')}: set it in the table.` : '' });
  }

  async function open() {
    const box = $('f31ChainDialog');
    redraw();
    box.showModal();
    $('f31ChainName').focus();
    $('f31ChainName').select();
    try { await data(); redraw(); } catch (e) { $('f31ChainSeen').textContent = 'The decay data did not load. A nuclide can still be typed in the table, with its half-life.'; }
  }

  /** One of the page's own chains, in place of the nuclides there are. */
  function preset(id) {
    const p = D.PRESETS.find((q) => q.id === id);
    if (!p) return;
    const names = p.chain || p.singles;
    C.setNuclides(state.kase, names.map((name, i) => ({ name, daughter: !!p.chain, source: !p.chain || i === 0 })), false);
    F.forgetColors();
    const lacks = state.kase.nuclides.filter((n) => n.kd === 0).map((n) => n.name);
    F.commit(`${p.label.split(':')[0]}`, { fresh: true, told: `${p.label.split(':')[0]}: ${lacks.length ? `Kd is 0 for ${lacks.join(', ')}, which the case had no value for: set it in the table.` : 'loaded.'}` });
  }

  $('f31ChainName').addEventListener('input', redraw);
  $('f31ChainShort').addEventListener('input', redraw);
  $('f31ChainAll').addEventListener('change', redraw);
  $('f31ChainForm').addEventListener('submit', (ev) => { ev.preventDefault(); use(ev.submitter.value !== 'put'); });
  $('f31ChainClose').addEventListener('click', () => $('f31ChainDialog').close());

  /* The dialog lies over all of the page: what its (i) says has to be in it
     to be seen. Escape shuts that first, and only then the dialog. */
  document.addEventListener('kvot-info-change', (ev) => { if (ev.detail.key && $('f31ChainDialog').open) $('f31ChainDialog').append(document.querySelector('.info-panel')); });
  $('f31ChainDialog').addEventListener('keydown', (ev) => { if (ev.key === 'Escape' && !ev.defaultPrevented && KvotInfo.current()) { ev.preventDefault(); KvotInfo.close(); } });
  $('f31ChainDialog').addEventListener('close', () => { if (KvotInfo.current() === 'dlg:chain') KvotInfo.close(); });

  Object.assign(F, { lookUp, openChain: open, preset });
}(window.F31));
