/* ==========================================================================
   ENSDF.HTML, THE PAGE: A LIST OF THE READER'S OWN

   One of the Find nuclides view's ways to look (ensdf-ui-find.js): nuclides
   put in a list by name, by the panel's button or from the answer to a
   spectrum, and set side by side, or with all their lines in one table, for
   a program that evaluates spectra (ensdf-library.js).

   The list is kept by the names of its nuclides, which mean the same in
   every database. One that came with a link is shown for that visit, and
   the reader's own is left as it was. The map of the page's files is in
   ensdf-ui-core.js.
   ========================================================================== */
(function (ui) {
  'use strict';

  // What this file uses of the files before it.
  const {
    // ensdf-ui-core.js
    $, esc, state, saveState, keptOf, keepBehind, borrow, keep, supHtml, statedModes, fmtDate, offerUndo,
    // ensdf-ui-save.js
    releaseName,
    // ensdf-ui-panel.js
    renderHead, detailFor, tableValue, signedHtml, lifeHtml, figuresHtml,
    // ensdf-ui-find.js
    finder, found, progress, badFields, orderHead, linkTo, settled, viewOpen, renderFind, minIHtml, iHtml, eText, count, plural, series,
    // ensdf-ui-lists.js
    modesHtml,
  } = ui;

  const C = KVOT_ENSDF_CORE;
  const CITE = KVOT_ENSDF_CITE;
  const DOM = KVOT_ENSDF_DOM;
  const INV = KVOT_ENSDF_INVENTORY;
  const LIBRARY = KVOT_ENSDF_LIBRARY;
  const LINES = KVOT_ENSDF_LINES;
  const MOST = KVOT_ENSDF_SETTINGS.MOST_OWN;

  /* How many lines a table shows before it asks. */
  const PAGE = 200;
  /* The daughters that can be counted with a nuclide: those of the Radiation tab's menu. */
  const WITH = [['', 'by itself'], ...C.LIFE_OPTIONS.filter((o) => o.life >= 60).map((o) => [o.id, `with daughters under ${o.span}`]), ['all', 'with shorter-lived daughters']];

  let last = null;         // what is on show: {here, gone, lost, rows}, and for a table of lines without: the nuclides that have none, and why
  let showAll = false;
  let job = 0;

  /* ---------------------------------------------------------------------
     The list
     --------------------------------------------------------------------- */
  const same = (p, q) => p.z === q.z && p.a === q.a && p.k === q.k;
  const nameIn = (w) => C.name(w.z, w.a, w.k, state.idx.get(w.z, w.a));

  /* The list as states of the database on show, each with the name it is kept by; and the names it does not have. */
  function resolve() {
    const here = [], gone = [];
    for (const name of state.own.list) {
      const p = state.idx && C.findState(state.idx, name);
      if (!p) gone.push(name);
      else if (!here.some((w) => same(w, p))) here.push({ ...p, name });
    }
    return { here, gone };
  }
  const ownHas = (w) => resolve().here.some((x) => same(x, w));

  /* Which list is on show: 'own', the reader's, or one that came with a link, the same one still when nuclides are put in it or taken off. */
  const isLinked = () => state.borrowed.has('own.list');
  let brought = { list: null, mark: null };
  let joined = null;       // one that the reader has made their own
  function listOnShow() {
    if (!isLinked()) return 'own';
    if (brought.list !== state.own.list) brought = { list: state.own.list, mark: {} };
    return brought.mark;
  }
  /* The list changed: kept, or for this visit where it came with a link. */
  function setList(list) {
    const mark = listOnShow();
    if (mark === 'own') state.own.list = list;
    else { borrow([['own.list', list]]); brought = { list, mark }; }
    if (viewOpen('own')) settled(); else saveState();
    renderHead();
  }

  /**
   * States put in the list.
   * @returns {string} why some were not: '' for none
   */
  function put(states) {
    const list = state.own.list.slice();
    let full = false;
    for (const w of states) {
      const { key } = nameIn(w);
      if (ownHas(w) || list.includes(key)) continue;
      if (list.length >= MOST) full = true; else list.push(key);
    }
    if (list.length > state.own.list.length) setList(list);
    return full ? `The list holds ${MOST} nuclides, and is full.` : '';
  }

  /* The names in the field, put in the list. What cannot be read stays in it, and why is said. */
  function takeNames() {
    const field = $('nzOwnText'), text = field.value.trim();
    if (!text || !state.idx) { field.focus(); return; }
    const { list, bad } = LIBRARY.names(text, state.idx);
    const why = put(list);
    field.value = bad.map((b) => b.text).join(' ');
    renderOwn();
    const by = new Map();
    for (const b of bad) by.set(b.why, (by.get(b.why) || []).concat(`“${b.text}”`));
    badFields([[field, [...by].map(([w, names]) => `${series(names.slice(0, 8).concat(names.length > 8 ? [`${names.length - 8} more`] : []))} ${names.length > 1 ? MANY[w] : w}.`).concat(why || []).join(' ')]]);
    field.focus();
  }
  /* What names() says of one, said of several. */
  const MANY = { 'is not the name of a nuclide': 'are not names of nuclides', 'needs its mass number too': 'need their mass numbers too', 'is not in this database': 'are not in this database' };

  /* Nuclides taken off, with a way to have them back: in the list they were taken off, which another may have come in the place of. */
  function takeOff(names, text) {
    const was = state.own.list.slice(), off = was.filter((n) => names.includes(n)), from = listOnShow();
    setList(was.filter((n) => !off.includes(n)));
    /* Each in its place again, among those there now. */
    const back = (now) => {
      const list = now.slice();
      was.forEach((n, i) => { if (off.includes(n) && !list.includes(n) && list.length < MOST) list.splice(i, 0, n); });
      return list;
    };
    offerUndo(text, () => {
      const now = listOnShow(), are = off.length > 1 ? 'are' : 'is';
      if (now === from || (now === 'own' && from === joined)) setList(back(state.own.list));
      else if (from === 'own') {
        keepBehind('own.list', back(keptOf('own.list')));
        notifyUser(`${series(off)} ${are} in your own list again. The list on show came with a link.`, { tone: 'success' });
      } else notifyUser(`${series(off)} ${are === 'are' ? 'were' : 'was'} in a list that came with a link, and is not here any longer.`);
      renderOwn();
    });
  }

  /* Nuclides found elsewhere on the page, put in the list, and the list shown. */
  function ownPut(states) {
    const why = put(states);
    state.finder = 'own';
    renderFind();
    settled();
    if (why) badFields([[$('nzOwnText'), why]]);
  }

  /* ---------------------------------------------------------------------
     What is on show of it
     --------------------------------------------------------------------- */
  const detailOf = (a) => state.details.get(a) || null;

  /* The details the list needs, those not here yet, a few at a time; to the mass numbers whose file did not come. */
  async function readDetails(masses, wanted) {
    const need = masses.filter((a) => !state.details.has(a)), of = need.length, lost = [];
    let read = 0;
    const tell = () => { if (wanted() && of > read) progress(`Reading the data of ${plural(of, 'mass number', 'mass numbers')}${read ? `: ${read} of them so far` : ''}…`); };
    /* Said only where it takes a while. */
    const wait = setTimeout(tell, 150);
    const one = async () => {
      while (need.length && wanted()) {
        const a = need.shift();
        try { await detailFor(a); } catch (e) { lost.push(a); ignoreFailure('ensdf:own', e); }
        read += 1;
        if (!(read % 5)) tell();
      }
    };
    await Promise.all(Array.from({ length: 6 }, one));
    clearTimeout(wait);
    return lost;
  }

  async function runOwn() {
    const my = ++job;
    const src = state.source, O = state.own;
    last = null;
    showAll = false;
    if (!src || !state.idx) { found({}); return; }
    if (!O.list.length) { found({ sum: linkedHtml(), empty: EMPTY }); return; }
    const { here, gone } = resolve();
    const wanted = () => my === job && src === state.source;
    const masses = LIBRARY.masses(state.idx, here, O.with);
    /* What is here already is drawn at once: a nuclide taken off is gone as the button is pressed. */
    const lost = masses.some((a) => !state.details.has(a)) ? await readDetails(masses, wanted) : [];
    if (!wanted()) return;
    last = { here, gone, lost: new Set(lost), rows: [], without: [] };
    if (O.show === 'side') drawSide(); else drawLines();
  }
  /* The view drawn again where the list is on show: another way to look has nothing of it. */
  const renderOwn = () => { if (viewOpen('own')) { controls(); runOwn(); } };

  const example = (names, shown) => `<button type="button" class="nz-link" data-on-click="nz:ownExample" data-names="${names}">${shown}</button>`;
  const EMPTY = '<h2>A list of your own</h2>'
    + '<p>Put nuclides in it by name, in the field above, or with <b>Add to my list</b> over the panel. They are set side by side, with their half-lives, energies, heat and strongest lines, or with every line they have in one table, for a program that evaluates spectra.</p>'
    + `<p class="nz-dim">Try ${example('241Am 109Cd 57Co 139Ce 85Sr 113Sn 137Cs 88Y 60Co', 'a calibration source')}, ${example('99mTc 18F 68Ga 131I 177Lu 223Ra 225Ac', 'nuclides of nuclear medicine')} or ${example('90Sr 137Cs 238Pu 239Pu 240Pu 241Pu 241Am 244Cm', 'spent fuel')}.</p>`;

  const withText = () => (WITH.find(([id]) => id === state.own.with) || WITH[0])[1];
  /* Over a list that came with a link: that it is not the reader's own, and how it may be. */
  function linkedHtml() {
    if (!isLinked()) return '';
    const own = keptOf('own.list');
    return ` <span class="nz-dim">It came with a link, and is not kept.</span> <button type="button" class="nz-link" data-on-click="nz:ownKeep">${own.length ? 'Add it to my own list' : 'Keep it'}</button>${own.length ? ` or <button type="button" class="nz-link" data-on-click="nz:ownBack">show my own</button>` : ''}`;
  }

  const link = (w, tab) => linkTo(w.z, w.a, w.k, tab);
  /* What is said under either table: the nuclides that are not here, and the files that did not come. */
  function missingNotes() {
    const { here, gone, lost } = last, notes = [];
    if (gone.length) notes.push(`Not in ${esc(releaseName())}, and left in the list: ${esc(gone.join(', '))}. <button type="button" class="nz-link" data-on-click="nz:ownGone">Take ${gone.length > 1 ? 'them' : 'it'} off</button>`);
    if (lost.size) {
      const whose = here.filter((w) => LIBRARY.masses(state.idx, [w], state.own.with).some((a) => lost.has(a)));
      notes.push(`<b>Lines of ${series(whose.map((w) => link(w, 'radiation')))} are missing here:</b> the data of mass number ${series([...lost].sort((p, q) => p - q).map(String))} could not be loaded. <button type="button" class="nz-link" data-on-click="nz:linesAgain">Try again</button>`);
    }
    return notes;
  }

  /* An order of the rows by a number, the largest first or turned round; what has no such number is last either way. */
  const byNumber = (v, rev) => (p, q) => {
    const a = v(p), b = v(q);
    if (Number.isNaN(a) || Number.isNaN(b)) return (Number.isNaN(a) - Number.isNaN(b)) || (p.n - q.n);
    return a === b ? p.n - q.n : (b > a) !== rev ? 1 : -1;
  };
  const byName = (p, q) => (p.z - q.z) || (p.a - q.a) || (p.k - q.k) || (p.n - q.n);
  const turned = (rows) => (state.own.rev ? rows.slice().reverse() : rows);

  /* ---------------------------------------------------------------------
     Side by side
     --------------------------------------------------------------------- */
  const SIDE = { life: (r) => r.facts.life, activity: (r) => r.facts.activity, energy: (r) => r.facts.energy, heat: (r) => r.facts.perG };
  const num = (v) => supHtml(INV.numText(v));

  function sideRows() {
    const how = state.own.with;
    return last.here.map((w, i) => {
      const nuc = state.idx.get(w.z, w.a), carried = LIBRARY.taken(state.idx, w, how), facts = LIBRARY.facts(state.idx, w, carried);
      const lines = (kind, most) => LIBRARY.strongest(w, carried, detailOf, kind, most);
      return { ...w, n: i + 1, nuc, st: nuc.s[w.k], carried, facts, g: lines('g', 3), al: lines('a', 2) };
    });
  }

  /* The energy of a decay, and beside it that of its three kinds of radiation. */
  function energyHtml({ facts }) {
    if (!facts.emit) return '';
    const parts = ['α', 'electrons', 'photons'].map((t, i) => [t, facts.emit[i]]).filter(([, v]) => v > 0);
    return `${facts.partly ? '≥ ' : ''}${num(facts.energy)}${parts.length > 1 ? `<div class="nz-sub">${parts.map(([t, v]) => `<span class="nz-whole">${t} ${num(v)}</span>`).join(' · ')}</div>` : `<div class="nz-sub">${parts[0][0]}</div>`}`;
  }
  const signOf = (l) => { const s = LINES.signOf(l); return s && `${s} `; };
  const lineText = (l) => `${esc(String(+l.e.toPrecision(5)))} <span class="nz-dim">(${signOf(l)}${iHtml(l.i)})</span>`;
  function linesHtml(s) {
    if (s.lines.length) return s.lines.map(lineText).join('<br>');
    return s.relative ? '<span class="nz-dim">only relative</span>' : '';
  }
  const carriedHtml = (r) => (r.carried.length > 3 ? `${r.carried.length} daughters` : r.carried.map((c) => link(c, 'nuclide')).join(', '));

  function drawSide() {
    const how = state.own.with, rows = last.rows = sideRows();
    const { by, rev } = state.own, now = SIDE[by] || by === 'name' ? by : '';
    /* The largest first is down, for a number; for names and the list's own order, turned round is. */
    const h = (col, label, cls) => orderHead(label, { by: col, now, down: SIDE[col] ? !rev : rev, action: 'nz:ownSort', cls });
    const alpha = rows.some((r) => r.al.lines.length);
    const shown = SIDE[now] ? rows.slice().sort(byNumber(SIDE[now], rev)) : turned(now ? rows.slice().sort(byName) : rows);
    const html = [`<table class="nz-table nz-own-table"><caption class="nz-sr">The nuclides of the list, side by side</caption><thead><tr>${h('', 'No.')}${h('name', 'Nuclide', 'text')}${h('life', 'T½', 'text')}<th scope="col" class="text">Decay</th>${h('activity', 'Bq/g')}${h('energy', 'MeV per decay')}${h('heat', 'W/g')}`
      + `<th scope="col">γ rays, keV (%)</th>${alpha ? '<th scope="col">α particles, keV (%)</th>' : ''}${how ? '<th scope="col" class="text">Counted with it</th>' : ''}<th scope="col" class="text">Literature to</th></tr></thead><tbody>`];
    for (const r of shown) {
      html.push(`<tr><td class="nz-dim">${r.n}</td><th scope="row" class="text nz-lines-nuc">${link(r, 'nuclide')} <button type="button" class="nz-x" data-on-click="nz:ownOff" data-name="${esc(r.name)}" aria-label="Take ${esc(nameIn(r).text)} off the list">×</button></th>`
        + `<td class="text">${lifeHtml(r.st)}</td><td class="text nz-wrap">${modesHtml(r.st)}</td><td>${signedHtml(r.facts.aSign, r.facts.activity)}</td><td>${energyHtml(r)}</td><td>${signedHtml(r.facts.gSign, r.facts.perG)}</td>`
        + `<td>${linesHtml(r.g)}</td>${alpha ? `<td>${linesHtml(r.al)}</td>` : ''}${how ? `<td class="text nz-wrap">${carriedHtml(r)}</td>` : ''}<td class="text">${esc(cutOf(r.nuc))}</td></tr>`);
    }
    html.push('</tbody></table>');
    const some = (f) => rows.some(f);
    const notes = [];
    if (some((r) => r.facts.emit)) {
      notes.push(`MeV per decay is the energy of the α particles, electrons and photons, without that of the neutrinos; W/g is the heat of a gram of the nuclide. Bq/g is the activity of a gram of the nuclide by itself.${some((r) => r.facts.partly) ? ' “≥” marks an energy that is not all known, or leaves out that of fission.' : ''}`);
    }
    if (some((r) => r.facts.aSign)) notes.push('Where ENSDF has the half-life only as a limit, or as about so much, the activity and the heat of a gram are known no better: they are at most so much where it is at least so much.');
    if (how && some((r) => r.carried.length)) notes.push(`Energy, heat and lines are with those of the daughters named: each at the share of the nuclide’s decays that passes through it, as many as there are once they decay as fast as they are made.`);
    notes.push(`The strongest lines are given by their energy, and in brackets how many there are of them in 100 decays of the nuclide.${some((r) => r.g.lines.some((l) => l.made)) ? ' The 511 keV of positrons are worked out, two photons for each: ENSDF has no record of them.' : ''}`);
    const n = rows.length;
    show({
      sum: `<b>${plural(n, 'nuclide', 'nuclides')}</b>${n > 1 ? ', side by side' : ''}${how ? `, ${esc(withText())}` : ''}.`,
      table: n ? html.join('') : '', notes,
      save: { title: 'Nuclides side by side', name: 'ensdf-my-nuclides', tables: () => [sideTable(shown)] },
    });
  }
  /* Up to when the literature was read for a nuclide's evaluation, or the month it came into ENSDF. */
  const cutOf = (nuc) => { const ev = nuc.ev || []; return ev[5] ? CITE.day(ev[5]) : fmtDate(ev[1]); };

  /* Whatever of the list is on show, with what both tables have. */
  function show({ sum, table, notes, save }) {
    const ids = new Set(last.here.map((w) => w.z * 1000 + w.a));
    found({
      sum: sum + linkedHtml(), table, notes: notes.concat(missingNotes()),
      chart: { ids, text: `${plural(ids.size, 'nuclide', 'nuclides')} of ${isLinked() ? 'a list' : 'my list'}` },
      save: last.here.length ? { ...save, about: [['Nuclides', last.here.map((w) => nameIn(w).text).join(' ')], ['Daughters', withText()], ...(save.about || [])] } : null,
    });
  }

  const T = (name, width) => ({ name, width, text: true });
  const figures = (v, n = 6) => (Number.isFinite(v) ? +v.toPrecision(n) : '');
  const lineList = (s) => (s.lines.length ? s.lines.map((l) => `${eText(l.e)} (${signOf(l)}${+l.i.toPrecision(4)})`).join('; ') : s.relative ? 'only relative intensities' : '');
  function sideTable(rows) {
    return {
      name: 'Nuclides',
      columns: [T('nuclide'), 'Z', 'A', 'level (keV)', T('half-life'), T('uncertainty'), 'half-life (s)', T('decays (%)', 30), { name: 'specific activity (Bq/g)', width: 16 },
        ...['alpha particles', 'electrons', 'photons'].map((p) => ({ name: `energy per decay: ${p} (MeV)`, width: 18 })), T('some of that energy is not known or not counted', 18), 'heat (W/g)', 'heat (W/TBq)',
        T('strongest gamma rays, keV (%)', 40), T('strongest alpha particles, keV (%)', 30), T('counted with it', 30), T('literature cut-off'), T('the specific activity is', 12), T('the heat of a gram is', 12)],
      rows: rows.map((r) => {
        const { st, facts: f } = r;
        return [nameIn(r).text, r.z, r.a, st.e, st.st ? 'stable' : st.t || '', st.dt || '', st.st ? 'Infinity' : st.ts ?? '', C.asciiText(statedModes(st).join('; ')), figures(f.activity),
          ...(f.emit ? f.emit.map((v) => figures(v)) : ['', '', '']), f.emit && f.partly ? 'yes' : '', figures(f.perG), figures(f.perTBq),
          lineList(r.g), lineList(r.al), r.carried.map((c) => C.name(c.z, c.a, c.k, state.idx.get(c.z, c.a)).text).join(' '), cutOf(r.nuc), C.asciiText(f.aSign), Number.isFinite(f.perG) ? C.asciiText(f.gSign) : ''];
      }),
    };
  }

  /* ---------------------------------------------------------------------
     All their lines
     --------------------------------------------------------------------- */
  const KIND = { g: { names: 'γ rays', of: 'gamma' }, a: { names: 'α particles', of: 'alpha' } };
  /* Why a nuclide has no line in the table, as names() has it, after the names of those it is true of. */
  const WHY = {
    stable: () => 'stable', 'only relative intensities': () => 'with only relative intensities in ENSDF', 'none so strong': () => `with none of ${state.own.minI} % or more`,
    'only upper limits': () => 'with only upper limits', 'no intensities': () => 'with no intensities', 'none in this database': (kind) => `with no ${KIND[kind].names} in this database`,
  };

  function drawLines() {
    const O = state.own, kind = O.show, { here, lost } = last;
    if (!last.rows.length) {
      const lib = LIBRARY.library(state.idx, here, { how: O.with, kind, minI: O.minI, detailOf });
      last.rows = lib.rows.map((r, i) => ({ ...r, n: i }));
      /* One whose file did not come is told as that, and not as one without lines. */
      last.without = lib.without.filter((x) => !lost.has(x.who.a));
    }
    const now = ['energy', 'intensity'].includes(O.by) ? O.by : '';
    const rows = now === 'intensity' ? last.rows.slice().sort(byNumber((r) => r.i, O.rev)) : turned(now ? last.rows.slice().sort((p, q) => (p.e - q.e) || (p.n - q.n)) : last.rows);
    const h = (by, label, cls) => orderHead(label, { by, now, down: by === 'intensity' ? !O.rev : O.rev, action: 'nz:ownSort', cls });
    const shown = showAll ? rows : rows.slice(0, PAGE), via = !!O.with;
    /* The uncertainty is the file's own; of a daughter's line, at the share it is given off here. */
    const strength = (r) => (r.made || r.f !== 1 || r.line.more ? `${signOf(r.line)}${iHtml(r.i)}` : tableValue(r.line.row[2], r.line.row[3]));
    const body = shown.map((r) => `<tr><th scope="row" class="text nz-lines-nuc">${link(r.who, 'radiation')}</th><td class="text">${supHtml(r.st.st ? 'stable' : C.halfLifeShort(r.st) || '?')}</td>`
      + `<td>${r.made ? '511.0' : tableValue(DOM.energyText(r.line.row[0], r.line.row[1]), r.line.row[1])}</td><td>${strength(r)}</td>`
      + `${via ? `<td class="text">${same(r.from, r.who) ? '' : link(r.from, 'radiation')}</td>` : ''}<td class="text">${r.made ? '<span class="nz-dim">annihilation</span>' : supHtml(C.modeText(r.line.mode))}</td></tr>`);
    const n = rows.length, { names, of } = KIND[kind];
    const table = !n ? '' : `<table class="nz-table nz-own-table"><caption class="nz-sr">The ${names} of the nuclides of the list</caption><thead><tr>${h('', 'Nuclide', 'text')}<th scope="col" class="text">T½</th>${h('energy', 'E (keV)')}${h('intensity', 'I (%)')}${via ? '<th scope="col" class="text">Given off by</th>' : ''}<th scope="col" class="text">Decay</th></tr></thead><tbody>${body.join('')}</tbody></table>`
      + (shown.length < n ? `<p><button type="button" class="nz-btn secondary" data-on-click="nz:ownAll" data-rest="The first ${count(shown.length)} of ${count(n)} lines.">Show all ${count(n)} lines</button></p>` : '');
    const notes = [];
    if (n) {
      notes.push(`I is how many there are in 100 decays of the nuclide a line is listed under${via ? ': of a daughter’s line, at the share of those decays that passes through the daughter, as many as there are once it decays as fast as it is made' : ''}.`);
      const small = rows.find((r) => !r.made && /^\d+$/.test(String(r.line.row[1] || '').trim()));
      if (small) notes.push(figuresHtml([[DOM.energyText(small.line.row[0], small.line.row[1]), small.line.row[1], 'keV']]).replace(/^<p class="nz-note">|<\/p>$/g, ''));
      if (rows.some((r) => r.made)) notes.push('The line at 511.0 keV, the annihilation of positrons, is worked out, two photons for each positron: ENSDF has no record of it.');
    }
    if (last.without.length) {
      const by = new Map();
      for (const x of last.without) by.set(x.why, (by.get(x.why) || []).concat(x.who));
      notes.push(`Not in the table: ${[...by].map(([w, whose]) => `${series(whose.map((x) => link(x, 'radiation')))}, ${WHY[w](kind)}`).join('; ')}.`);
    }
    if (kind === 'g') notes.push('X-rays are not records in ENSDF, and are not here.');
    const least = O.minI > 0 ? ` of ${O.minI} % or more` : '';
    show({
      sum: `<b>${n ? count(n) : 'No'} ${n === 1 ? names.replace(/s$/, '') : names}</b>${least} from ${plural(here.filter((w) => last.rows.some((r) => same(r.who, w))).length, 'nuclide', 'nuclides')} of ${here.length}${via ? `, ${esc(withText())}` : ''}.`,
      table, notes,
      save: n ? { title: `The ${of === 'gamma' ? 'gamma rays' : 'alpha particles'} of a list of nuclides`, name: `ensdf-${of}-library`, about: [['Intensity at least (% of decays)', O.minI || 'any']], tables: () => [libraryTable(rows, of)] } : null,
    });
  }

  function libraryTable(rows, of) {
    const lifeUnc = (st) => { const e = C.halfLifeError(st); return Number.isFinite(e) && st.ts > 0 ? +(e * st.ts).toPrecision(3) : ''; };
    return {
      name: 'Lines',
      columns: [T('nuclide'), 'Z', 'A', T('half-life'), 'half-life (s)', { name: 'uncertainty of the half-life (s)', width: 16 }, `${of} energy (keV)`, { name: 'uncertainty of the energy (keV)', width: 16 },
        { name: 'intensity (% of the nuclide’s decays)', width: 18 }, { name: 'uncertainty of the intensity (%)', width: 16 }, T('the intensity is'), T('given off by'), { name: 'share of the nuclide’s decays through it', width: 18 }, T('data set', 34)],
      rows: rows.map((r) => [nameIn(r.who).text, r.who.z, r.who.a, r.st.t || '', r.st.ts ?? '', lifeUnc(r.st), r.e, r.de, r.i, r.di, r.made ? 'worked out, two for each positron' : r.is, nameIn(r.from).text, figures(r.f), r.set]),
    };
  }

  /* ---------------------------------------------------------------------
     Settings
     --------------------------------------------------------------------- */
  function controls() {
    const O = state.own;
    if (!WITH.some(([id]) => id === O.with)) O.with = '';
    if (![...$('nzOwnMinI').options].some((o) => +o.value === O.minI)) O.minI = 0;
    $('nzOwnShow').value = O.show;
    $('nzOwnWith').value = O.with;
    $('nzOwnMinI').value = String(O.minI);
    $('nzOwnMinIField').hidden = O.show === 'side';
    $('nzOwnClear').hidden = !O.list.length;
  }

  /* Names are written with a hyphen here: the panel is plain text, which has no superscripts. */
  const OWN_TOPIC = {
    kicker: 'Find nuclides',
    title: 'My list of nuclides',
    lead: 'A list you put together yourself, such as the sources on a shelf or the nuclides of a waste stream. It is set side by side for comparison, or gives every line its nuclides have, as the library that a program for γ or α spectra works from.',
    sections: [
      { heading: 'Putting nuclides in it', list: [
        `Type or paste names in the field, up to ${MOST} nuclides: \`60Co, Cs-137 Ra-226\`, one after the other or one on each line, and press Enter.`,
        '**Add to my list**, over the panel, puts the nuclide shown there in the list, and pressed again takes it off.',
        'The answer to a whole spectrum can be put in it with one press.',
      ] },
      { heading: 'Show', choices: [
        ['side by side', 'Half-life, decay, activity and heat of a gram, energy per decay, and the strongest lines. A press on a heading puts the list in that column’s order; **No.** is the order you put it together in.'],
        ['γ rays, α particles', 'Every line of the nuclides in one table, down to the **Intensity** chosen. **Save** has each with its uncertainty, the half-life in seconds and the data set it is from, as a workbook or a CSV file.'],
      ] },
      { heading: 'Each nuclide', text: 'A nuclide can be counted by itself, or with the short-lived daughters that follow it: Cs-137 has the 661.7 keV of Ba-137m, Ra-226 those of Bi-214. Each is counted at the share of the nuclide’s decays that passes through it, as many as there are once the daughters decay as fast as they are made.' },
      { heading: 'Where it is kept', text: 'In this browser, by the names of the nuclides, and so for every database. **Copy link** makes an address that has the list in it: whoever opens it sees your list, and keeps their own.' },
    ],
    more: { label: 'Finding nuclides', id: 'nzHelpLines' },
  };

  finder('own', {
    setup: () => {
      $('nzOwnWith').innerHTML = WITH.map(([id, text]) => `<option value="${esc(id)}">${esc(text)}</option>`).join('');
      $('nzOwnMinI').innerHTML = minIHtml;
    },
    controls,
    draw: runOwn,
    leave: () => { job += 1; },
    topic: ['own', OWN_TOPIC],
  });

  /* A setting of the way changed: looked up again, and kept. */
  function set(field, value) {
    state.own[field] = value;
    controls();
    runOwn();
    settled();
  }

  registerActions({
    /* The panel's button: the nuclide shown, in the list or off it. */
    'nz:ownAdd': () => {
      const w = state.sel;
      if (!w || !state.idx) return;
      const name = nameIn(w).text, had = resolve().here.find((x) => same(x, w));
      if (had) takeOff([had.name], `${name} is off the list.`);
      else {
        const why = put([w]);
        if (why) notifyUser(why); else notifyUser(`${name} is in ${isLinked() ? 'the list that came with the link' : 'your list'}, under Find nuclides.`, { tone: 'success' });
      }
      renderOwn();
    },
    'nz:ownTake': () => takeNames(),
    'nz:ownKey': (ev) => { if (ev.key === 'Enter' && !ev.shiftKey && !ev.isComposing) { ev.preventDefault(); takeNames(); } },
    'nz:ownText': (ev, el) => { if (el.getAttribute('aria-invalid')) badFields([[el, '']]); },
    'nz:ownOff': async (ev, el) => {
      const all = [...$('nzLinesTable').querySelectorAll('.nz-x')], at = all.indexOf(el);
      takeOff([el.dataset.name], `${el.dataset.name} is off the list.`);
      controls();
      await runOwn();
      /* The keyboard goes to the next in the list, or the one before the last. */
      const left = $('nzLinesTable').querySelectorAll('.nz-x');
      (left[Math.min(at, left.length - 1)] || $('nzOwnText')).focus();
    },
    'nz:ownGone': () => { const { gone } = resolve(); takeOff(gone, `${series(gone)} ${gone.length > 1 ? 'are' : 'is'} off the list.`); renderOwn(); },
    'nz:ownClear': () => { takeOff(state.own.list, 'The list is empty.'); renderOwn(); $('nzOwnText').focus(); },
    /* A list that came with a link, made the reader's own, after what they have in theirs; or theirs shown again. */
    'nz:ownKeep': () => {
      const linked = state.own.list, own = keptOf('own.list'), all = own.concat(linked.filter((n) => !own.includes(n)));
      joined = listOnShow();
      state.own.list = all.slice(0, MOST);
      keep('own.list');
      if (all.length > MOST) notifyUser(`The list holds ${MOST} nuclides: the last ${all.length - MOST} of the link’s are not in it.`);
      renderHead();
      renderOwn();
      settled();
    },
    'nz:ownBack': () => {
      const own = keptOf('own.list');
      borrow([['own.list', own]]);
      state.borrowed.delete('own.list');
      renderHead();
      renderOwn();
      settled();
    },
    'nz:ownExample': (ev, el) => {
      const { list } = LIBRARY.names(el.dataset.names, state.idx);
      put(list);
      renderOwn();
      settled();
    },
    /* The two tables have their own headings, and orders. */
    'nz:ownShow': (ev, el) => { state.own.by = ''; state.own.rev = false; set('show', el.value); },
    'nz:ownWith': (ev, el) => set('with', el.value),
    'nz:ownMinI': (ev, el) => set('minI', +el.value || 0),
    'nz:ownSort': (ev, el) => {
      const O = state.own, { by } = el.dataset;
      if (O.by === by) O.rev = !O.rev; else { O.by = by; O.rev = false; }
      if (last) { if (O.show === 'side') drawSide(); else drawLines(); }
      settled();
    },
    'nz:ownAll': () => { showAll = true; if (last) drawLines(); },
  });

  // What the files after this one use of it.
  Object.assign(ui, {
    ownHas, ownPut,
  });
}(EnsdfUI));
