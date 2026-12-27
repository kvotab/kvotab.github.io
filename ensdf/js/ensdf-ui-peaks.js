/* ==========================================================================
   ENSDF.HTML, THE PAGE: THE NUCLIDES BEHIND A WHOLE SPECTRUM

   One of the Find nuclides view's ways to look (ensdf-ui-find.js): the
   peaks of a gamma spectrum, typed or pasted, and the nuclides that together
   explain them (ensdf-peaks.js). Here are its settings, and its two tables:
   the nuclides, each with the peaks it explains and the strong lines it
   ought to have and has not, and the peaks one by one, each with the line
   that explains it, or with what else may have made it. The map of the
   page's files is in ensdf-ui-core.js.
   ========================================================================== */
(function (ui) {
  'use strict';

  // What this file uses of the files before it.
  const {
    // ensdf-ui-core.js
    $, esc, state, supHtml,
    // ensdf-ui-find.js
    finder, found, badFields, linkTo, settled, whenTyped, linesNow, lookUp, lifeOf, livesHtml, iHtml, eText, plural, series,
  } = ui;

  const C = KVOT_ENSDF_CORE;
  const PEAKS = KVOT_ENSDF_PEAKS;
  const UNITS = KVOT_ENSDF_UNITS;

  /* The numbers of the bar: each one's field, and what is said of one that is none. */
  const NUMBERS = {
    tol: ['nzPeaksTol', 'How far off a line may be is a number of keV above 0.'],
    from: ['nzPeaksFrom', 'The lowest energy measured is a number of keV.'],
    to: ['nzPeaksTo', 'The highest energy measured is a number of keV.'],
  };
  const readNumber = (f, text) => { const v = UNITS.number(text); return v === null || !(f === 'tol' ? v > 0 && v <= 100 : v >= 0 && v <= 1e5) ? NaN : v; };
  /* As much text as is kept; a table of peaks is kept as their energies alone. */
  const MOST_TEXT = 2000;

  let last = null;         // the last answer: {res, list, opt, life, src}
  let job = 0;

  const nameOf = (o) => C.name(o.z, o.a, o.k, state.idx.get(o.z, o.a)).text;
  const lifeText = (st) => (st.st ? 'stable' : C.halfLifeShort(st) || '?');
  const link = (o) => linkTo(o.z, o.a, o.k, 'radiation');
  const pct = (share) => (share >= 0.995 && share < 1 ? '> 99' : String(Math.round(100 * share)));

  /* What was read in the field, under it: how many peaks, and from which column of a table. */
  function sayRead(p) {
    const of = p.columns > 1 ? `, from column ${p.column} of ${p.columns}` : '';
    $('nzPeaksSay').textContent = p.list.length ? `${plural(p.list.length, 'peak', 'peaks')}${of}${p.more ? `: the first ${PEAKS.MOST} are taken` : ''}` : '';
  }

  async function runPeaks() {
    const my = ++job;
    const S = state.peaks;
    const p = PEAKS.read(S.text);
    badFields([
      [$('nzPeaksE'), p.bad.length ? `Not read as an energy: ${p.bad.slice(0, 5).join(' ')}${p.bad.length > 5 ? ' …' : ''}. Energies are in keV, or have MeV after them, with a blank or a line between.` : ''],
      ...Object.entries(NUMBERS).map(([f, [id, why]]) => [$(id), Number.isNaN(readNumber(f, $(id).value)) ? why : '']),
      ...(S.from < S.to ? [] : [[$('nzPeaksTo'), 'The highest energy measured lies above the lowest.']]),
    ]);
    last = null;
    if (!state.source || !state.idx || !p.list.length) { found({ empty: p.bad.length ? '' : EMPTY }); return; }
    if (!(S.from < S.to)) { found({}); return; }
    const src = state.source;
    const rd = await linesNow(() => my === job);
    if (!rd) return;
    const life = lifeOf(S.life);
    const opt = { peaks: p.list, tol: S.tol, from: S.from, to: S.to, minLifeS: life.s };
    last = { res: PEAKS.explain(rd, state.idx, opt), list: p.list, opt, life, src };
    drawPeaks();
  }

  const example = (text, life, shown) => `<button type="button" class="nz-link" data-on-click="nz:peaksExample" data-text="${text}" data-life="${life}">${shown}</button>`;
  const EMPTY = '<h2>Which nuclides are behind these peaks?</h2>'
    + '<p>Type or paste the energies of the peaks of a γ spectrum, in keV. The nuclides that together explain them are listed, with the strong lines that each of them ought to show as well.</p>'
    + `<p class="nz-dim">Try ${example('59.5 88.0 122.1 136.5 165.9 391.7 514.0 661.7 898.0 1173.2 1332.5 1836.1', '1d', 'a calibration source')}, ${example('238.6 295.2 351.9 583.2 609.3 911.2 969.0 1120.3 1460.8 1764.5 2614.5', '10y', 'the natural background')} or ${example('63.3 92.6 143.8 163.4 185.7 205.3 766.4 1001.0', '1y', 'uranium')}.</p>`;

  /* ---------------------------------------------------------------------
     The answer
     --------------------------------------------------------------------- */
  /* The peaks that nuclides were looked for: those in the range measured, but for the one at 511 keV. */
  const looked = () => last.list.length - last.res.outside.length - last.res.aside.length;
  const explained = () => new Set(last.res.found.flatMap((f) => f.hits.map((h) => h.peak)).filter((p) => !last.res.aside.includes(p))).size;

  function sumHtml() {
    const { res, life } = last;
    const n = res.found.length, of = looked(), got = explained();
    const out = [];
    if (n) {
      out.push(`<b>${n === 1 ? 'One nuclide explains' : `${n} nuclides together explain`} ${got === of ? (of === 1 ? 'the peak' : `all ${of} peaks`) : `${got} of the ${of} peaks`}.</b>${life.s ? ` Looked for among nuclides with a half-life of at least ${esc(life.span)}.` : ''}`);
      out.push('<span class="nz-dim">It is a suggestion to check, not an identification.</span>');
      out.push(`<button type="button" class="nz-link" data-on-click="nz:peaksOwn">Put ${n === 1 ? 'it' : 'them'} in my list</button>`);
    } else if (of) {
      out.push(`<b>No nuclide${life.s ? ` with a half-life of at least ${esc(life.span)}` : ''} explains ${of === 1 ? 'the peak' : 'these peaks'} well enough.</b>`);
      out.push('<span class="nz-dim">Those that come nearest are listed with it. A wider ± or a shorter half-life may find others.</span>');
    } else out.push('<b>There is no peak to look for</b> in the range measured.');
    return out.join(' ');
  }

  /* So many lines by their energy and intensity, and the rest counted. */
  const linesText = (ls, most) => ls.slice(0, most).map((l) => `${esc(eText(l.e))} <span class="nz-dim">(${iHtml(l.i)} %)</span>`).concat(ls.length > most ? [`${ls.length - most} more`] : []);

  function nuclidesTable() {
    const { res, list } = last;
    const rows = res.found.map((f) => `<tr><th scope="row" class="text nz-lines-nuc">${link(f)}</th><td class="text">${supHtml(lifeText(f.st))}</td>`
      + `<td class="text nz-wrap">${f.hits.map((h) => esc(eText(list[h.peak]))).join(', ')}</td><td>${esc(pct(f.share))} %</td>`
      + `<td class="text nz-wrap">${f.missing.length ? series(linesText(f.missing, 4)) : '<span class="nz-dim">none</span>'}</td>`
      + `<td class="text nz-wrap">${f.or.length ? f.or.map(link).join(', ') : ''}</td></tr>`);
    return '<table class="nz-table nz-peaks-table"><caption class="nz-cap">The nuclides</caption><thead><tr><th scope="col" class="text">Nuclide</th><th scope="col" class="text">T½</th><th scope="col" class="text">Explains the peaks at</th><th scope="col">Of its lines, seen</th><th scope="col" class="text">Strong lines without a peak</th><th scope="col" class="text">As likely</th></tr></thead>'
      + `<tbody>${rows.join('')}</tbody></table>`;
  }

  /* A peak that others of the list account for, in words. */
  const MADE = {
    escape: (of) => `${of} less 511 keV: one of the two photons that a pair ends in has left the detector`,
    escape2: (of) => `${of} less 1022 keV: both of the photons that a pair ends in have left the detector`,
    sum: (of) => `${of} counted as one`,
  };
  const madeOf = (e) => PEAKS.arithmetic(e, last.list, last.opt.tol).slice(0, 2).map((m) => MADE[m.what](m.of.map(eText).join(' and ')));

  /* What stands beside a peak that nothing explains: what else may have made it, and the nuclides that come nearest. */
  function leftHtml(l) {
    const made = madeOf(last.list[l.peak]);
    const near = l.near.map((c) => `${link(c)}, with ${esc(pct(c.share))} % of its lines seen${c.missing.length ? ` and without ${series(linesText(c.missing, 2))}` : ''}`);
    return `<b>Not explained.</b>${made.length ? ` It may be ${esc(made.join(', or '))}.` : ''} ${near.length ? `Nearest: ${near.join('; ')}.` : 'No nuclide asked for has a line there.'}`;
  }

  function peaksTable() {
    const { res, list } = last;
    const rows = [];
    const order = list.map((e, i) => i).filter((i) => !res.outside.includes(list[i])).sort((p, q) => list[p] - list[q]);
    for (const i of order) {
      const by = res.found.flatMap((f) => f.hits.filter((h) => h.peak === i).map((h) => ({ f, h })));
      const left = res.left.find((l) => l.peak === i);
      const aside = !by.length && res.aside.includes(i);
      const lines = by.length ? by.map(({ f, h }) => {
        const own = h.from.z === f.z && h.from.a === f.a && h.from.k === f.k;
        return `<td class="text nz-lines-nuc">${link(f)}${own ? '' : ` <span class="nz-dim">via</span> ${link(h.from)}`}</td><td>${esc(eText(h.e))}</td><td class="nz-dim">${esc(offText(h.de))}</td><td>${iHtml(h.i)}</td>`;
      }) : [`<td class="text nz-wrap" colspan="4">${left ? leftHtml(left) : aside ? ASIDE : ''}</td>`];
      rows.push(...lines.map((td, j) => `<tr>${j ? '' : `<th scope="rowgroup"${lines.length > 1 ? ` rowspan="${lines.length}"` : ''}>${esc(eText(list[i]))}</th>`}${td}</tr>`));
    }
    return '<table class="nz-table nz-peaks-table"><caption class="nz-cap">The peaks, one by one</caption><thead><tr><th scope="col">Peak (keV)</th><th scope="col" class="text">Nuclide</th><th scope="col">Its line (keV)</th><th scope="col">ΔE</th><th scope="col">I (%)</th></tr></thead>'
      + `<tbody>${rows.join('')}</tbody></table>`;
  }
  const ASIDE = 'The annihilation of positrons, which many nuclides and every γ ray above 1022 keV give rise to: no nuclide is chosen by it.';
  const offText = (de) => { const t = Math.abs(de).toFixed(2); return `${+t === 0 ? '' : de > 0 ? '+' : '−'}${t}`; };

  function notesOf() {
    const { res, opt, life } = last;
    const notes = [];
    if (res.found.length) notes.push('Nuclides are taken one after the other, the one that explains the most of what is left first. “Of its lines, seen” is the part of a nuclide’s γ rays in the range measured that have a peak, each counted by its intensity and, above 150 keV, by about 1/E, as a germanium detector sees them. A strong line counts for a tenth of the strongest or more.');
    if (res.found.some((f) => f.or.length)) notes.push('“As likely” names others that explain the same peaks nearly as well: what is known of the sample decides between them.');
    notes.push(life.s ? `Each nuclide has the lines of the shorter-lived nuclides that follow it in its decay chain as well, down to the next that lives at least ${esc(life.span)}, as many as there are once they decay as fast as it makes them. A line marked “via” is one of theirs.`
      : 'With any half-life, every nuclide and isomer stands for itself, without its daughters. Ask for a half-life, and <sup>226</sup>Ra has the lines of <sup>214</sup>Bi.');
    if (res.outside.length) notes.push(`Outside the range measured, and not looked for: ${esc(res.outside.map(eText).join(', '))} keV.`);
    notes.push(`X-rays are not records in ENSDF, and are not found here. Lines nearer to each other than the ± of ${esc(eText(opt.tol))} keV cannot be told apart: 186.2 keV of <sup>226</sup>Ra and 185.7 keV of <sup>235</sup>U are half a keV from each other.`);
    return notes;
  }

  function drawPeaks() {
    const { res, life } = last;
    const ids = new Set(res.found.map((f) => f.z * 1000 + f.a));
    found({
      sum: sumHtml(),
      table: `${res.found.length ? nuclidesTable() : ''}${res.outside.length < last.list.length ? peaksTable() : ''}`,
      notes: notesOf(),
      chart: { ids, text: `${plural(ids.size, 'nuclide that explains', 'nuclides that together explain')} the peaks of a spectrum` },
      save: {
        title: 'The nuclides behind the peaks of a spectrum',
        name: 'ensdf-spectrum',
        about: [
          ['Peaks (keV)', last.list.map(eText).join(' ')], ['Tolerance (keV)', eText(last.opt.tol)], ['Range measured (keV)', `${eText(last.opt.from)} to ${eText(last.opt.to)}`],
          ['Half-life at least', life.span || 'any'], ['Note', 'A suggestion to check, not an identification'],
        ],
        tables,
      },
    });
  }

  const T = (name, width) => ({ name, width, text: true });
  function tables() {
    const { res, list } = last;
    const keV = (ls) => ls.map((l) => eText(l.e)).join(' ');
    const peaks = [];
    list.forEach((e, i) => {
      const by = res.found.flatMap((f) => f.hits.filter((h) => h.peak === i).map((h) => [e, nameOf(f), h.e, +h.de.toFixed(3), +h.i.toPrecision(6), nameOf(h.from), '']));
      if (by.length) { peaks.push(...by); return; }
      const l = res.left.find((x) => x.peak === i);
      peaks.push([e, '', '', '', '', '', res.outside.includes(e) ? 'outside the range measured' : l ? C.asciiText([`not explained${madeOf(e).map((m) => `; may be ${m}`).join('')}`, ...(l.near.length ? [`nearest: ${l.near.map(nameOf).join(', ')}`] : [])].join('; ')) : 'annihilation of positrons']);
    });
    return [{
      name: 'Nuclides',
      columns: [T('nuclide'), 'Z', 'A', T('half-life'), 'half-life (s)', T('explains the peaks at (keV)', 30), { name: 'of its lines, seen (%)', width: 14 }, T('strong lines without a peak (keV)', 30), T('as likely', 20)],
      rows: res.found.map((f) => [nameOf(f), f.z, f.a, f.st.st ? 'stable' : f.st.t || '', f.st.st ? 'Infinity' : f.st.ts ?? '', f.hits.map((h) => eText(list[h.peak])).join(' '), +(100 * f.share).toPrecision(3), keV(f.missing), f.or.map(nameOf).join(' ')]),
    }, {
      name: 'Peaks',
      columns: ['peak (keV)', T('nuclide'), 'line (keV)', 'difference (keV)', { name: 'intensity (% of the nuclide’s decays)', width: 18 }, T('given off by'), T('note', 40)],
      rows: peaks,
    }];
  }

  /* ---------------------------------------------------------------------
     Settings
     --------------------------------------------------------------------- */
  function controls() {
    const S = state.peaks, field = $('nzPeaksE');
    if (field.value !== S.text) field.value = S.text;
    for (const [f, [id]] of Object.entries(NUMBERS)) $(id).value = eText(S[f]);
    $('nzPeaksLife').value = lifeOf(S.life).id;
    sayRead(PEAKS.read(S.text));
  }

  /* Names are written with a hyphen here: the panel is plain text, which has no superscripts. */
  const PEAKS_TOPIC = {
    kicker: 'Find nuclides',
    title: 'The nuclides behind a whole spectrum',
    lead: 'The peaks of a measured spectrum are seldom one nuclide’s. Type or paste them, and they are shared out among the nuclides that together explain them, with what speaks against each: the strong lines it ought to have, and has not.',
    sections: [
      { heading: 'Peaks', list: [
        'Energies in keV, with a blank, a semicolon or a line between. A comma is the decimal mark, `661,7`; where an energy has a point, a comma sets energies apart too. Energies in MeV have the unit after them, or at the head of their column. An uncertainty after an energy, `661.66(2)`, is left aside.',
        'A table from a spectrum program can be pasted whole. The energies are taken from the column with **energy**, **keV** or **MeV** at its head, or else from the first that is all numbers; which one it was is said under the field.',
        'At most 100 peaks are taken.',
      ] },
      { heading: 'Settings', choices: [
        ['±', 'How far a line may be from its peak, in keV. About half the width of a peak at half its height is a good start: 1 keV for germanium.'],
        ['Measured from, to', 'The energies the spectrum covers. A line outside of them is not missed in a nuclide that ought to have it.'],
        ['Half-life at least', 'Leaves out what cannot be in the sample any more. Every nuclide then has the lines of its shorter-lived daughters as well: with a day, Cs-137 has the 661.7 keV of Ba-137m.'],
      ] },
      { heading: 'How nuclides are chosen', text: [
        'First the nuclide that explains the most, then the one that explains the most of what is left, until nothing is left that any nuclide explains well enough. A nuclide counts for more the nearer its lines are to the peaks, and the more of its lines there are peaks for.',
        'A line is weighted by its intensity and by how well a germanium detector sees it, about as 1/E above 150 keV. The areas of the peaks are not asked for and not used, and neither is the efficiency of the detector: the answer is a suggestion to check, and no identification.',
      ] },
      { heading: 'Peaks that no nuclide gives', list: [
        '**511 keV** is the annihilation of positrons. It is there in nearly every spectrum, and no nuclide is chosen by it.',
        'A peak 511 or 1022 keV under a strong one above 1022 keV is its escape peak, and one at the sum of two others may be both counted as one: where a peak is not explained, and others of the list make it so, it is said beside it.',
        'X-rays are not records in ENSDF, and stay unexplained: those of lead, 72 to 87 keV, are in most spectra.',
      ] },
      { heading: 'Show on chart, and Save', text: '**Show on chart** picks the nuclides out on the chart of nuclides. **Save** has both tables, as a workbook or a CSV file. **Put them in my list** sets them side by side, or lists all their lines.' },
    ],
    more: { label: 'Finding nuclides', id: 'nzHelpLines' },
  };

  finder('peaks', {
    setup: () => { $('nzPeaksLife').innerHTML = livesHtml; },
    controls,
    draw: runPeaks,
    leave: () => { job += 1; },
    topic: ['peaks', PEAKS_TOPIC],
  });

  registerActions({
    'nz:peaksText': (ev, el) => {
      const p = PEAKS.read(el.value);
      state.peaks.text = p.columns > 1 || el.value.length > MOST_TEXT ? p.list.map(eText).join(' ') : el.value;
      sayRead(p);
      whenTyped(runPeaks);
    },
    'nz:peaksNumber': (ev, el) => {
      /* Text on its way to a number leaves it as it was. */
      const v = readNumber(el.dataset.field, el.value);
      if (Number.isNaN(v)) return;
      badFields([[el, '']]);
      state.peaks[el.dataset.field] = v;
      whenTyped(runPeaks);
    },
    'nz:peaksNumberDone': (ev, el) => { if (Number.isNaN(readNumber(el.dataset.field, el.value))) badFields([[el, NUMBERS[el.dataset.field][1]]]); },
    'nz:peaksLife': (ev, el) => { state.peaks.life = el.value; runPeaks(); settled(); },
    'nz:peaksExample': (ev, el) => { state.peaks.life = el.dataset.life; lookUp('peaks', el.dataset.text); },
    'nz:peaksOwn': () => { if (last) ui.ownPut(last.res.found); },
  });
}(EnsdfUI));
