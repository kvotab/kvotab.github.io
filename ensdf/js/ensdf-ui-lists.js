/* ==========================================================================
   ENSDF.HTML, THE PAGE: LISTS OF NUCLIDES

   Two of the Find nuclides view's ways to look (ensdf-ui-find.js, which
   keeps which of them is on show): by half-life and decay, and by what
   differs from another source -- ICRP Publication 107, or another database
   of the page's menu. What is found is ensdf-select.js's. Here are the
   settings, the list, and what is said over and under it.

   What to compare with is read when it is first asked for, and then kept.
   ICRP 107 is the file Radionuclide Decay Chains (rdc.html) draws from. A
   database that was opened is read in a worker of its own, let go as soon as
   its states are here: the page's worker (ensdf-sources.js) holds the
   details of the databases last used, and has to go on holding those of the
   one on show. The map of the page's files is in ensdf-ui-core.js.
   ========================================================================== */
(function (ui) {
  'use strict';

  // What this file uses of the files before it.
  const {
    // ensdf-ui-core.js
    $, esc, state, supHtml, statedModes, assumedBranches,
    // ensdf-ui-panel.js
    signedHtml, lifeHtml,
    // ensdf-ui-find.js
    finder, found, progress, badFields, orderHead, linkTo, settled, whenTyped, notNow, viewOpen, lifeOf, livesHtml, plural, count, series,
  } = ui;

  const C = KVOT_ENSDF_CORE;
  const INV = KVOT_ENSDF_INVENTORY;
  const SELECT = KVOT_ENSDF_SELECT;
  const DERIVE = KVOT_ENSDF_DERIVE;
  const SRC = KVOT_ENSDF_SOURCES;
  const MENU = KVOT_ENSDF_MENU;
  const UNITS = KVOT_ENSDF_UNITS;

  /* The stamp of the worker is ensdf-sources.js's, and of ICRP 107 rdc.html's. */
  const WORKER_URL = './ensdf/js/ensdf-worker.js?v=20261226a';
  const ICRP_URL = './resources/js/rndecaydata.js?v=20260911';
  const ICRP = { key: 'icrp', label: 'ICRP Publication 107', short: 'ICRP 107' };
  /* How many rows a list shows before it asks. */
  const PAGE = 200;
  const SHARES = [[0, 'any'], [0.01, '≥ 0.01 %'], [0.1, '≥ 0.1 %'], [1, '≥ 1 %'], [10, '≥ 10 %'], [50, '≥ 50 %']];
  /* The ways of decay that are neither a decay to choose nor a share of the decays. */
  const NO_MODE = ['any', 'all', 'stable'];
  const STATES = { all: ['nuclide or isomer', 'nuclides and isomers'], ground: ['nuclide', 'nuclides'], isomers: ['isomer', 'isomers'] };

  let listed = null;       // the list on show: {rows, cols, by, rev, sum, notes, text, name, title, about, table}
  let wholeList = false;
  let turn = 0;            // counts the lists asked for: one still being read is dropped when another is

  /* ---------------------------------------------------------------------
     A list, however it was found
     --------------------------------------------------------------------- */
  const link = (r) => linkTo(r.z, r.a, r.k, 'nuclide');
  const nameOf = (r) => C.name(r.z, r.a, r.k, r.nuc).text;
  /* Names under a list: so many, and the rest counted. */
  const names = (rows, most = 24) => series(rows.slice(0, most).map(link).concat(rows.length > most ? [`${count(rows.length - most)} more`] : []));
  const NAME = { by: 'name', label: 'Nuclide', text: true, html: (r) => (r.k < 0 ? supHtml(r.o.name) : link(r)) };

  /* What a state decays by, as ENSDF states it, and where it does not, as the page takes it to. */
  function modesHtml(st) {
    if (st.st) return '';
    const said = statedModes(st).concat(assumedBranches(st).map((b) => `${C.modeText(b[0])} (inferred)`));
    return said.length ? said.map((m) => `<span class="nz-whole">${supHtml(m)}</span>`).join(', ') : '<span class="nz-dim">not known</span>';
  }

  /* Nothing to list: a line in its place, or nothing at all. */
  function noList(html) {
    listed = null;
    found({ sum: html || '' });
  }

  /* Names go up, everything else starts with the largest. */
  const headOf = (c) => (c.by ? orderHead(c.label, { by: c.by, now: listed.by, down: (c.by !== 'name') !== listed.rev, action: 'nz:listSort', cls: c.text ? 'text' : '' })
    : `<th scope="col"${c.text ? ' class="text"' : ''}>${c.label}</th>`);

  function drawList(next) {
    listed = next;
    const { cols } = listed;
    /* A column gone with a setting takes the order it gave with it, and which way round that was. */
    if (!cols.some((c) => c.by === listed.by)) { listed.by = 'life'; listed.rev = false; }
    const rows = listed.rows = SELECT.sorted(listed.rows, listed.by, listed.rev);
    const shown = wholeList ? rows : rows.slice(0, PAGE);
    const cell = (c, r) => (c === NAME ? `<th scope="row" class="text nz-lines-nuc">${c.html(r)}</th>` : `<td${c.text ? ` class="text${c.wrap ? ' nz-wrap' : ''}"` : ''}>${c.html(r)}</td>`);
    const here = rows.filter((r) => r.st), ids = new Set(here.map((r) => r.z * 1000 + r.a));
    found({
      sum: listed.sum,
      table: !rows.length ? '' : `<table class="nz-table nz-list-table"><caption class="nz-sr">${esc(C.spoken(listed.text))}</caption><thead><tr>${cols.map(headOf).join('')}</tr></thead><tbody>${
        shown.map((r) => `<tr>${cols.map((c) => cell(c, r)).join('')}</tr>`).join('')}</tbody></table>${
        shown.length < rows.length ? `<p><button type="button" class="nz-btn secondary" data-on-click="nz:listAll" data-rest="The first ${count(shown.length)} of ${count(rows.length)}.">Show all ${count(rows.length)}</button></p>` : ''}`,
      notes: listed.notes,
      /* The chart has one cell for a nuclide and its isomers, which the list counts apart. */
      chart: { ids, text: `${C.asciiText(listed.text)}${ids.size < here.length ? ', an isomer shown by its nuclide' : ''}` },
      save: rows.length ? { title: listed.title, name: listed.name, about: listed.about, tables: () => [listed.table()] } : null,
    });
  }

  /* The list the settings ask for, looked up again. */
  function renderList() {
    turn += 1;
    wholeList = false;
    if (!state.idx) { noList(); return; }
    if (state.finder === 'lives') listLives();
    else listDiffs(turn);
  }
  const leave = () => { turn += 1; };

  /* ---------------------------------------------------------------------
     By half-life and decay
     --------------------------------------------------------------------- */
  const FIELDS = { from: 'nzLivesFrom', to: 'nzLivesTo', elements: 'nzLivesElements' };
  const unread = (f) => (f === 'elements' ? SELECT.elements(state.lives.elements).bad.length > 0 : Number.isNaN(SELECT.time(state.lives[f])));
  const decayWords = () => (SELECT.DECAYS.find(([id]) => id === state.lives.decay) || SELECT.DECAYS[0])[1];

  /* What was asked for, in words, with how many have it: "61 nuclides and isomers with α decay and a half-life of 1 y or more". */
  function livesText(n, ask) {
    const L = state.lives;
    const [one, many] = STATES[L.states];
    const kind = L.decay === 'stable' ? 'stable ' : L.decay === 'any' && ask.from === null && ask.to === null ? 'radioactive ' : '';
    const having = [];
    if (!NO_MODE.includes(L.decay)) having.push(`${decayWords()}${ask.share ? ` in at least ${ask.share} % of their decays` : ''}`);
    if (ask.from !== null && ask.to !== null) having.push(`a half-life between ${ask.words[0]} and ${ask.words[1]}`);
    /* Which no stable one falls short of. */
    else if (ask.from !== null && L.decay !== 'stable') having.push(`a half-life of ${ask.words[0]} or more`);
    else if (ask.to !== null) having.push(`a half-life of ${ask.words[1]} or less`);
    const of = ask.elements ? ` of ${ask.elements.size > 6 ? `${ask.elements.size} elements` : series([...ask.elements].map((z) => C.ELEMENTS[z][0]))}` : '';
    const all = `${n ? count(n) : 'No'} ${kind}${n === 1 || !n ? one : many}`;
    return [all, `${of}${having.length ? ` with ${series(having)}` : ''}${L.decay === 'all' && ask.from !== null ? ', the stable ones counted' : ''}`];
  }

  /* Why a field cannot be read, and what to write in it: '' for one that can be. */
  const whyUnread = (f) => (!unread(f) ? '' : f === 'elements' ? `Not read as an element: ${SELECT.elements(state.lives.elements).bad.join(' ')}. Write symbols, names or atomic numbers: Cs Ba, 57-71.`
    : `Not read as a half-life: ${state.lives[f].trim()}. Write a number and its unit: 30 d, 5.3 h, 2.1 My.`);

  function listLives() {
    const L = state.lives;
    const fields = Object.entries(FIELDS).map(([f, id]) => [$(id), whyUnread(f)]);
    badFields(fields);
    if (fields.some(([, why]) => why)) { noList(); return; }
    const ask = { from: SELECT.time(L.from), to: SELECT.time(L.to), elements: SELECT.elements(L.elements).set, share: NO_MODE.includes(L.decay) ? 0 : L.share, words: [SELECT.timeText(L.from), SELECT.timeText(L.to)] };
    /* The longer one typed first is the longer one all the same. */
    if (ask.from !== null && ask.to !== null && ask.from > ask.to) { [ask.from, ask.to] = [ask.to, ask.from]; ask.words.reverse(); }
    const rows = SELECT.select(state.idx, { from: ask.from, to: ask.to, decay: L.decay, share: ask.share, elements: ask.elements, states: L.states });
    const mode = !NO_MODE.includes(L.decay);
    const partly = (r) => !Number.isNaN(r.energy) && DERIVE.notAll(r.st);
    const cols = [
      NAME,
      { by: 'life', label: 'T½', text: true, html: (r) => lifeHtml(r.st) },
      { label: 'Decay', text: true, wrap: true, html: (r) => modesHtml(r.st) },
    ];
    if (mode) cols.push({ by: 'share', label: 'Share (%)', html: (r) => (Number.isNaN(r.share) ? '?' : supHtml(INV.numText(r.share))) });
    cols.push(
      { by: 'energy', label: 'MeV per decay', html: (r) => signedHtml(partly(r) ? '≥' : '', r.energy) },
      { by: 'activity', label: 'Bq/g', html: (r) => signedHtml(r.aSign, r.activity) },
    );
    const notes = [];
    if (rows.length) {
      notes.push(`MeV per decay is the energy of the α particles, electrons and photons of the nuclide’s own decay, without its daughters’${rows.some(partly) ? '; “≥” marks one that is not all known, or that leaves out the energy of fission' : ''}. Bq/g is the activity of a gram of the nuclide by itself.`);
      if (mode) notes.push(`The share is of all the decays of the nuclide${L.decay === 'bn' ? ', the ways of giving off one neutron or more taken together' : ''}; “?” is a decay ENSDF names without a share. One with only an upper limit was looked for and not seen, and is not listed.`);
      if (rows.some((r) => r.aSign)) notes.push('A half-life ENSDF gives only as a limit, or as about so much, counts as that value. The activity of a gram is then known no better: it is at most so much where the half-life is at least so much.');
    }
    const [all, asked] = livesText(rows.length, ask);
    drawList({
      rows, cols, by: L.by, rev: L.rev, notes,
      sum: `<b>${esc(all)}</b>${supHtml(asked)}.${rows.length || !(ask.from !== null || ask.to !== null || mode) ? '' : ' <span class="nz-dim">Other bounds, or any decay, may find some.</span>'}`,
      text: `${all}${asked}`,
      title: 'Nuclides by half-life and decay',
      name: `ensdf-half-lives${mode ? `-${L.decay}` : ''}`,
      about: [['Listed', C.asciiText(`${all}${asked}`)]],
      table: () => livesTable(mode),
    });
  }

  const T = (name, width) => ({ name, width, text: true });
  function livesTable(mode) {
    const columns = [T('nuclide'), 'Z', 'A', 'level (keV)', T('half-life'), T('uncertainty'), 'half-life (s)', T('decays (%)', 30)];
    if (mode) columns.push({ name: `${C.asciiText(decayWords())}, share of the decays (%)`, width: 18 });
    columns.push({ name: 'energy per decay: alpha particles (MeV)', width: 18 }, { name: 'energy per decay: electrons (MeV)', width: 18 }, { name: 'energy per decay: photons (MeV)', width: 18 }, T('some of that energy is not known or not counted', 18), 'specific activity (Bq/g)', T('the specific activity is', 12));
    const rows = listed.rows.map((r) => {
      const st = r.st;
      const line = [nameOf(r), r.z, r.a, st.e, st.st ? 'stable' : st.t || '', st.dt || '', st.st ? 'Infinity' : st.ts ?? '', C.asciiText(statedModes(st).join('; '))];
      if (mode) line.push(Number.isNaN(r.share) ? '' : r.share);
      line.push(...(st.emit && !st.st ? st.emit : ['', '', '']), st.emit && !st.st && DERIVE.notAll(st) ? 'yes' : '', Number.isNaN(r.activity) ? '' : +r.activity.toPrecision(6), C.asciiText(r.aSign));
      return line;
    });
    return { name: 'Nuclides', columns, rows };
  }

  /* ---------------------------------------------------------------------
     By what differs from another source
     --------------------------------------------------------------------- */
  /* The databases of the page's menu that are to hand, but for the one on show. */
  function databases() {
    const all = state.releases.map((r) => [`b:${r.id}`, r.label]).concat(state.stored.map((r) => [`s:${r.key}`, r.label]));
    for (const t of state.transient) all.push([t.key, t.label]);
    return all.filter(([key]) => !state.source || key !== state.source.key);
  }

  /* The menu of what to compare with, drawn again only where it has changed. */
  let menuHas = '';
  function fillWith() {
    const all = [[ICRP.key, ICRP.label]].concat(databases());
    const sel = $('nzDiffsWith');
    const has = JSON.stringify(all);
    if (has !== menuHas) {
      menuHas = has;
      sel.innerHTML = all.map(([key, label]) => `<option value="${esc(key)}">${esc(label)}</option>`).join('');
    }
    /* A database kept in the settings may not be here any more, or be the one on show. */
    const key = all.some(([k]) => k === state.diffs.with) ? state.diffs.with : ICRP.key;
    sel.value = key;
    return { key, label: all.find(([k]) => k === key)[1] };
  }

  function icrpRecords() {
    return new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = ICRP_URL;
      s.onload = () => (typeof decaydata === 'undefined' ? reject(new Error('its file did not hold it')) : resolve(decaydata));
      s.onerror = () => { s.remove(); reject(new Error('its file did not arrive')); };
      document.head.appendChild(s);
    });
  }

  /* The summary of a database that was opened, read in a worker of its own. */
  function summaryOf(files, progress) {
    return new Promise((resolve, reject) => {
      const w = new Worker(WORKER_URL);
      const end = (settle, v) => { w.terminate(); settle(v); };
      w.onmessage = (ev) => {
        const m = ev.data || {};
        if (m.type === 'progress') progress(m);
        else if (m.type === 'opened') end(resolve, m.summary);
        else if (m.type === 'error') end(reject, new Error(m.message));
      };
      /* A browser may tell of an error after the worker was let go: it is no one's any more. */
      w.onerror = (ev) => { ev.preventDefault(); end(reject, new Error('it could not be read in this browser')); };
      w.postMessage({ type: 'open', id: 1, files });
    });
  }

  /* What tells one thing to compare with from another. Files of one name and size have one key, and may
     have been changed before they were opened again: then the time they were opened, or what was read of them. */
  function identity(key) {
    const loose = MENU.unkept(state, key);
    if (loose) return loose.src;
    const rec = state.stored.find((r) => `s:${r.key}` === key);
    return rec ? `${key} ${rec.opened}` : key;
  }

  /* What a key of the menu stands for, as something to compare with: {label, short, icrp, list}. */
  const READ = new Map();
  function otherOf(key, label) {
    const id = identity(key);
    let p = READ.get(id);
    if (!p) {
      p = readOther(key, label);
      READ.set(id, p);
      p.catch(() => READ.delete(id));
    }
    return p;
  }
  async function readOther(key, label) {
    if (key === ICRP.key) return { ...ICRP, icrp: true, list: SELECT.fromIcrp(await icrpRecords()) };
    let summary;
    const loose = MENU.unkept(state, key);
    if (key.startsWith('b:')) summary = (await SRC.builtinSource(state.releases.find((r) => `b:${r.id}` === key))).summary;
    else if (loose) summary = loose.src.summary;
    else {
      const rec = (await SRC.IDB.list()).find((r) => `s:${r.key}` === key);
      if (!rec) throw new Error('it is no longer kept in this browser');
      /* How far it has come is said while the reader waits for it, and not over a list they went on to. */
      summary = await summaryOf(rec.files, (p) => { if (waitingFor === key && viewOpen('diffs') && !(p.done % 10)) progress(`Reading ${label}: ${p.done} of ${p.total} files…`); });
    }
    return { label, short: label, icrp: false, list: SELECT.fromIndex(C.index(summary)) };
  }
  let waitingFor = '';

  /* A difference in per cent: "+74.7 %", "−24.8 %", "+15,200 %". */
  function diffText(d) {
    const v = Math.abs(d);
    if (v === Infinity) return '—';
    const t = v >= 1000 ? Number(v.toPrecision(3)).toLocaleString('en') : String(Number(v.toPrecision(3)));
    return `${d < 0 ? '−' : '+'}${t} %`;
  }

  /*
    A half-life of ICRP 107 in the unit ENSDF gives this one in, so that the
    two can be read beside each other: 0.103 By as 1.03×10⁸ y. It keeps the
    figures the publication gives; a unit that is not a power of ten off needs
    three at the least, 2.68 m as 161 s.
  */
  function inUnitOf(st, o) {
    if (o.stable) return 'stable';
    const unit = C.halfLifeParts(st).unit;
    const there = SELECT.unitOf(o.unit), here = SELECT.unitOf(unit);
    if (!(here > 0) || !(there > 0)) return `${o.num} ${o.unit}`;
    const scale = Math.log10(there / here);
    const figures = o.num.replace(/^0*\.?0*|\./g, '').length;
    const v = o.ts / here, n = Math.max(1, figures, Math.abs(scale - Math.round(scale)) < 1e-9 ? 0 : 3);
    return `${v >= 1e5 || v < 1e-3 ? C.expText(v.toExponential(n - 1)) : v.toLocaleString('en', { useGrouping: false, maximumSignificantDigits: n })} ${unit}`;
  }
  /* The heading of a column of the other source's: by its name where that is short. */
  const inOther = (what, other) => `${what} ${other.short.length > 18 ? 'there' : `in ${esc(other.short)}`}`;
  const thereLife = (r) => (r.o.st ? lifeHtml(r.o.st) : supHtml(r.st ? inUnitOf(r.st, r.o) : r.o.stable ? 'stable' : `${r.o.num} ${r.o.unit}`));
  /* A ground state here that the other source has as an isomer, or the other way round, by the name it has there. */
  const asNamed = (r) => (r.turned ? ` <span class="nz-dim">as ${supHtml(r.o.name)}</span>` : '');

  async function listDiffs(my) {
    const D = state.diffs;
    const src = state.source;
    const { key, label } = fillWith();
    badFields([[$('nzDiffsLeast'), D.what !== 'only' && $('nzDiffsLeast').getAttribute('aria-invalid') ? PCT_BAD : '']]);
    /* Still what the reader waits for: no other list was asked for since, and no other database is on show. */
    const wanted = () => my === turn && src === state.source && viewOpen('diffs');
    $('nzDiffsLeastField').hidden = D.what === 'only';
    let other;
    try {
      waitingFor = key;
      /* Said only where it takes a while: what was read before is here at once. */
      const wait = setTimeout(() => { if (wanted()) noList(`Reading ${esc(label)}…`); }, 60);
      try { other = await otherOf(key, label); } finally { clearTimeout(wait); }
    } catch (e) {
      if (wanted()) noList(`${esc(label)} could not be read: ${esc(e && e.message ? e.message : 'it did not arrive')}. <button type="button" class="nz-link" data-on-click="nz:listAgain">Try again</button>`);
      ignoreFailure('ensdf:compare', e);
      return;
    }
    if (!wanted()) return;
    waitingFor = '';
    const life = lifeOf(D.life);
    const res = SELECT.compare(state.idx, other.list, { what: D.what, least: D.least, life: life.s, asIcrp: other.icrp });
    const living = life.s ? ` of ${life.span} or more` : '';
    drawList({ ...(D.what === 'only' ? onlyIn(res, other, living) : apart(res, other, living)), by: D.by, rev: D.rev });
  }

  /* The nuclides that differ, in half-life or in energy per decay. */
  function apart(res, other, living) {
    const D = state.diffs;
    const energy = D.what === 'energy';
    const what = energy ? 'energy per decay' : 'half-life';
    const n = res.rows.length, of = res.compared;
    const by = D.least > 0 ? ` by ${D.least} % or more` : '';
    const parts = ['α particles', 'electrons', 'photons'];
    /* Which of the three kinds of radiation is furthest apart. */
    const mostly = (r) => parts[[0, 1, 2].reduce((m, i) => (Math.abs(r.parts[i] - r.o.emit[i]) > Math.abs(r.parts[m] - r.o.emit[m]) ? i : m), 0)];
    const cols = [NAME];
    if (energy) {
      cols.push(
        { by: 'life', label: 'T½', text: true, html: (r) => lifeHtml(r.st) },
        { label: 'MeV here', html: (r) => supHtml(INV.numText(r.here)) },
        { label: inOther('MeV', other), html: (r) => supHtml(INV.numText(r.there)) },
      );
    } else {
      cols.push(
        { by: 'life', label: 'T½ here', text: true, html: (r) => lifeHtml(r.st) },
        { label: inOther('T½', other), text: true, html: (r) => thereLife(r) + asNamed(r) },
      );
    }
    /* A half-life that is a limit makes its difference one. */
    const limit = (r) => { const q = energy ? '' : C.halfLifeParts(r.st).q; return /^[<>≤≥]/.test(q || '') ? `${q} ` : ''; };
    cols.push({ by: 'diff', label: 'Difference', html: (r) => esc(limit(r) + diffText(r.d)) });
    if (energy) cols.push({ label: 'Mostly in', text: true, html: (r) => mostly(r) });
    const notes = [];
    if (n) notes.push(`The difference is the value here, in ${esc(state.source.label)}, less that of ${esc(other.label)}, in per cent of the latter.`);
    if (energy) {
      notes.push('The energy is that of the α particles, electrons and photons of one decay together, and the last column says in which of them the two are furthest apart.');
      if (other.icrp) {
        notes.push('An isomer that lives less than a minute is counted with the nuclide that feeds it, as ICRP 107 counts it.');
        notes.push(`The mean energy of the β particles of a forbidden decay depends on the shape taken for their spectrum: ICRP 107 has it higher for <sup>87</sup>Rb, <sup>99</sup>Tc and <sup>135</sup>Cs, among others.`);
      }
      notes.push(`A decay scheme that is known only in part gives too little energy.${res.partly ? ` ${plural(res.partly, 'nuclide', 'nuclides')} for which a source says that some of it is not known ${res.partly === 1 ? 'is' : 'are'} left out.` : ''}`);
    } else {
      const here = res.stable.filter((r) => r.st.st), there = res.stable.filter((r) => !r.st.st);
      if (there.length) notes.push(`Stable in ${esc(other.label)}, and here with a half-life or a limit to it: ${names(there)}.`);
      if (here.length) notes.push(`Stable here, and with a half-life in ${esc(other.label)}: ${names(here)}.`);
    }
    if (res.turned.length) notes.push(`The ground state here is an isomer in ${esc(other.label)}, or the other way round, for ${names(res.turned)}: each is compared with the state that has its half-life.`);
    const than = `from ${other.label}${by}`;
    const which = living ? (energy ? ` of nuclides with a half-life${living}` : living) : '';
    let sum;
    if (n) sum = `<b>${count(n)} of ${plural(of, what, energy ? 'energies per decay' : 'half-lives')}</b>${esc(which)} ${n === 1 ? 'differs' : 'differ'} ${esc(than)}.`;
    else if (of) sum = `<b>No ${what}</b>${esc(which)} differs ${esc(than)}: ${plural(of, 'was', 'were')} compared.`;
    else sum = `<b>Nothing to compare:</b> no ${what}${esc(which)} is given both here and in ${esc(other.label)}.`;
    return {
      rows: res.rows, cols, notes, sum,
      text: `${plural(n, 'nuclide', 'nuclides')} whose ${what} differs ${than}`,
      title: 'What differs from another source',
      name: `ensdf-${energy ? 'energy' : 'half-life'}-differences`,
      about: [['Compared with', other.label], ['Listed', `${what} differs ${than}${living ? `, half-life${living}` : ''}`]],
      table: () => apartTable(other, energy),
    };
  }

  function apartTable(other, energy) {
    const columns = [T('nuclide'), 'Z', 'A', T('half-life'), T('uncertainty'), 'half-life (s)', T(`name in ${other.short}`), T(`half-life in ${other.short}`), `half-life in ${other.short} (s)`];
    if (energy) columns.push('MeV per decay', `MeV per decay in ${other.short}`);
    columns.push('difference (%)');
    if (energy) for (const p of ['alpha particles', 'electrons', 'photons']) columns.push(`${p} (MeV)`, `${p} in ${other.short} (MeV)`);
    const rows = listed.rows.map((r) => {
      const o = r.o, st = r.st;
      const line = [nameOf(r), r.z, r.a, st.t || '', st.dt || '', st.ts ?? '', C.asciiText(o.name), o.st ? o.st.t || '' : `${o.num} ${o.unit}`, Number.isNaN(o.ts) ? '' : +o.ts.toPrecision(6)];
      if (energy) line.push(+r.here.toPrecision(6), +r.there.toPrecision(6));
      line.push(Number.isFinite(r.d) ? +r.d.toPrecision(5) : '');
      if (energy) for (let i = 0; i < 3; i++) line.push(+r.parts[i].toPrecision(6), +o.emit[i].toPrecision(6));
      return line;
    });
    return { name: 'Differences', columns, rows };
  }

  /* The nuclides that only one of the two has. ICRP 107 is of radionuclides, so what is stable is no loss to it. */
  function onlyIn(res, other, living) {
    const fresh = res.fresh.filter((r) => !other.icrp || !r.st.st);
    const gone = res.alone.filter((o) => !other.icrp || !o.stable)
      .map((o) => { const nuc = state.idx.get(o.z, o.a); return { key: `there:${o.name}`, z: o.z, a: o.a, k: -1, nuc, st: null, life: o.stable ? Infinity : o.ts, o }; });
    const dash = '<span class="nz-dim">—</span>';
    const cols = [
      NAME,
      { by: 'life', label: 'T½ here', text: true, html: (r) => (r.st ? lifeHtml(r.st) : dash) },
      { label: inOther('T½', other), text: true, html: (r) => (r.o ? thereLife(r) : dash) },
    ];
    if (fresh.length) cols.push({ label: 'Decay', text: true, wrap: true, html: (r) => (r.st ? modesHtml(r.st) : '') });
    const all = (n) => plural(n, 'nuclide or isomer', 'nuclides and isomers');
    const having = living ? ` with a half-life${living}` : '';
    const here = esc(state.source.label), there = esc(other.label);
    const missing = (n, from, to) => (n ? `<b>${all(n)}</b> of ${from}${esc(having)} ${n === 1 ? 'is' : 'are'} not in ${to}.` : `Every nuclide and isomer of ${from}${esc(having)} is in ${to}.`);
    return {
      rows: fresh.concat(gone), cols,
      notes: other.icrp ? ['ICRP Publication 107 has 1,252 radionuclides, those of most use in radiation protection. The stable nuclides of ENSDF are not listed.'] : [],
      sum: `${missing(fresh.length, here, there)} ${missing(gone.length, there, here)}`,
      text: `${all(fresh.length)} of ${state.source.label}${having} not in ${other.label}`,
      title: 'Nuclides that only one of two sources has',
      name: 'ensdf-nuclides-only-in-one',
      about: [['Compared with', other.label], ...(living ? [['Listed', `half-life${living}`]] : [])],
      table: () => ({
        name: 'Nuclides', columns: [T('nuclide'), 'Z', 'A', T('half-life'), 'half-life (s)', T(`in ${other.short}`)],
        rows: listed.rows.map((r) => {
          const st = r.st;
          return st ? [nameOf(r), r.z, r.a, st.st ? 'stable' : st.t || '', st.st ? 'Infinity' : st.ts ?? '', 'no']
            : [C.asciiText(r.o.name), r.z, r.a, r.o.stable ? 'stable' : r.o.st ? r.o.st.t || '' : `${r.o.num} ${r.o.unit}`, r.o.stable ? 'Infinity' : Number.isNaN(r.o.ts) ? '' : +r.o.ts.toPrecision(6), 'only there'];
        }),
      }),
    };
  }

  /* ---------------------------------------------------------------------
     Settings
     --------------------------------------------------------------------- */
  const pctText = (v) => String(+v.toPrecision(4));
  const PCT_BAD = 'The least difference is a number of per cent.';
  /* Per cent as typed: NaN for what is none. */
  const readPct = (text) => UNITS.number(text) ?? NaN;
  const put = (id, value) => { if ($(id).value !== value) $(id).value = value; };

  function setupLives() {
    $('nzLivesDecay').innerHTML = SELECT.DECAYS.map(([id, text]) => `<option value="${id}">${esc(C.asciiText(text))}</option>`).join('');
    $('nzLivesShare').innerHTML = SHARES.map(([v, t]) => `<option value="${v}">${esc(t)}</option>`).join('');
  }
  function livesControls() {
    const L = state.lives;
    if (!SELECT.DECAYS.some(([id]) => id === L.decay)) L.decay = 'any';
    if (!SHARES.some(([v]) => v === L.share)) L.share = 0;
    for (const [f, id] of Object.entries(FIELDS)) put(id, L[f]);
    $('nzLivesDecay').value = L.decay;
    $('nzLivesStates').value = L.states;
    $('nzLivesShare').value = String(L.share);
    $('nzLivesShareField').hidden = NO_MODE.includes(L.decay);
  }
  function diffsControls() {
    const D = state.diffs;
    fillWith();
    D.life = lifeOf(D.life).id;
    $('nzDiffsWhat').value = D.what;
    put('nzDiffsLeast', pctText(D.least));
    $('nzDiffsLeastField').hidden = D.what === 'only';
    $('nzDiffsLife').value = D.life;
  }

  /* Names are written with a hyphen here: the panel is plain text, which has no superscripts. */
  const LIVES_TOPIC = {
    kicker: 'Find nuclides',
    title: 'Nuclides by half-life and decay',
    lead: 'Every ground state and isomer of the database whose half-life lies between the two typed, and that decays in the way chosen, the longest lived first.',
    sections: [
      { heading: 'Half-life', list: [
        'A number and its unit: `30 d`, `5.3 h`, `2.1 My`. A number by itself is in years, and a comma is a decimal mark too.',
        'The units are ns, µs, ms, s, min, h, d, y, ky, My and Gy, or the words: `12 hours`.',
        'A field left empty sets no bound.',
      ] },
      { heading: 'Decay', text: [
        'With a decay chosen, the list has the states ENSDF gives it for, with its share of their decays; **Share of the decays** leaves out those with less. Spontaneous fission of 1 % or more finds Cf-252 and its like, delayed neutrons the fission products that go on giving neutrons after a reactor stops.',
        'Delayed neutrons are a part of beta decay in ENSDF, and are counted by themselves here.',
      ] },
      { heading: 'Elements', text: 'Symbols, names or atomic numbers, and a hyphen from one to another: `Cs Ba`, `57-71`, `U-Cm`.' },
      { heading: 'The columns', list: [
        '**MeV per decay** is the energy of the α particles, electrons and photons of the nuclide’s own decay, as its Nuclide tab gives it, neutrinos and daughters left out. **≥** marks one that is not all known, and one of a nuclide that fissions, whose fragments are not counted.',
        '**Bq/g** is the activity of a gram of the nuclide by itself.',
        'A press on a heading puts the list in that column’s order, and again turns it round.',
      ] },
      { heading: 'Show on chart, and Save', text: '**Show on chart** picks the nuclides listed out on the chart of nuclides, the others drawn faint, until **Show all** in the box over the legend. **Save** has the list as a workbook or a CSV file, with the energies of the three kinds of radiation apart.' },
    ],
    more: { label: 'Finding nuclides', id: 'nzHelpLines' },
  };

  const DIFFS_TOPIC = {
    kicker: 'Find nuclides',
    title: 'What differs from other data',
    lead: 'The half-lives, or the energies given off per decay, of the database on show beside those of another source, and the nuclides for which the two are apart by the per cent typed or more.',
    sections: [
      { heading: 'From', choices: [
        ['ICRP Publication 107', 'The decay data of 1,252 radionuclides that ICRP published in 2008 for its dose coefficients. Other tools of this site can use it as well, and this list says where that makes a difference.'],
        ['Another database', 'A release of ENSDF on this site, or one opened in this browser with **Open ENSDF…**: what has changed from one release to the next.'],
      ] },
      { heading: 'In', choices: [
        ['half-life', 'The half-life here less the other one, in per cent of the other. Under the list are the nuclides that are stable in only one of the two.'],
        ['energy per decay', 'The energy of the α particles, electrons and photons of one decay, neutrinos left out.'],
        ['nuclides listed', 'The nuclides and isomers that only one of the two has.'],
      ] },
      { heading: 'Which state is which', text: 'An isomer is found in the other source by the energy of its level, and in ICRP 107, which gives none, by its half-life. The two sources do not always agree on which of two states is the ground state: such a nuclide is compared by its half-life, and is named under the list.' },
      { heading: 'Half-life', text: 'With a half-life chosen, only the nuclides that live that long in one source or the other are compared.' },
    ],
    more: { label: 'Finding nuclides', id: 'nzHelpLines' },
  };

  finder('lives', { setup: setupLives, controls: livesControls, draw: renderList, leave, topic: ['lives', LIVES_TOPIC] });
  finder('diffs', { setup: () => { $('nzDiffsLife').innerHTML = livesHtml; }, controls: diffsControls, draw: renderList, leave, topic: ['diffs', DIFFS_TOPIC] });

  registerActions({
    'nz:livesText': (ev, el) => {
      const f = el.dataset.field;
      state.lives[f] = el.value.slice(0, 100);
      /* Text on its way to a half-life or an element leaves the list as it was. */
      if (unread(f)) { notNow(); return; }
      badFields([[el, '']]);
      whenTyped(renderList);
    },
    'nz:livesDone': (ev, el) => { if (unread(el.dataset.field)) { renderList(); settled(); } },
    'nz:livesSet': (ev, el) => {
      const f = el.dataset.field;
      state.lives[f] = f === 'share' ? +el.value || 0 : el.value;
      livesControls();
      renderList();
      settled();
    },
    'nz:diffsSet': (ev, el) => {
      state.diffs[el.dataset.field] = el.value;
      diffsControls();
      renderList();
      settled();
    },
    'nz:diffsLeast': (ev, el) => {
      const v = readPct(el.value);
      if (!(v >= 0)) return;
      badFields([[el, '']]);
      state.diffs.least = v;
      whenTyped(renderList);
    },
    'nz:diffsLeastDone': (ev, el) => { if (!(readPct(el.value) >= 0)) badFields([[el, PCT_BAD]]); },
    'nz:listSort': (ev, el) => {
      if (!listed) return;
      const S = state[state.finder];
      const by = el.dataset.by;
      S.rev = listed.by === by ? !listed.rev : false;
      S.by = by;
      drawList({ ...listed, by, rev: S.rev });
      settled();
    },
    'nz:listAll': () => { wholeList = true; if (listed) drawList(listed); },
    'nz:listAgain': () => renderList(),
  });

  // What the files after this one use of it.
  Object.assign(ui, {
    modesHtml,
  });
}(EnsdfUI));
