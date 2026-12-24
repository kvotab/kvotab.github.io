/* ==========================================================================
   FARF31.HTML: A STUDY OF MANY RUNS, SET UP AND RUN

   The upper half of the Variations tab: which inputs are varied and how
   (farf31-vary.js has the rules), the one button that runs them, and how far
   that has got. What comes out of it is farf31-ui-study.js's.
   ========================================================================== */
(function (F) {
  'use strict';

  const { $, el, C, V, T, state, fmt, numberText, options } = F;

  const KINDS = [
    ['range', 'One input over a range', 'The case is run with each of the values, everything else as it is.'],
    ['each', 'Each input, up and down', 'One input at a time is divided and multiplied by the factor: which of them matter, and which way.'],
    ['random', 'Random inputs', 'In every run each of these inputs is drawn from its distribution, independently of the others.'],
    ['table', 'A table of tubes', 'One run for every row of a table: the stream tubes of a flow calculation, with their own tw, F and the rest.'],
  ];

  const plan = () => { if (!state.plan) state.plan = V.plan({}); return state.plan; };
  const list = () => V.inputs(state.kase);
  const kindOf = (key) => list().find((i) => i.key === key);

  /** A change of the study: kept, and what it asks for counted again. */
  function changed(rebuild) {
    if (rebuild) $('f31VarSetup').dataset.shape = '';
    F.save();
    F.draw();
  }

  /* ----------------------------------------------------------------------
     The runs asked for, made anew only when the case or the study changes
     ---------------------------------------------------------------------- */

  let asked = { key: null, jobs: null };
  function keyNow() {
    const p = plan(), m = C.modelInput(state.kase);
    return JSON.stringify([p.kind, p[p.kind], m.error || F.inputText(m.input), state.kase.nuclides.map((n) => n.factor)]);
  }
  function jobs() {
    const key = keyNow();
    if (asked.key !== key) asked = { key, jobs: V.jobs(state.kase, plan()) };
    return asked.jobs;
  }

  /* ----------------------------------------------------------------------
     The fields of each kind
     ---------------------------------------------------------------------- */

  const inputOptions = (now) => { const all = list().map((i) => [i.key, `${i.label}${i.unit && !V.isFactor(i) ? ` (${i.unit})` : ''}`]); if (now && !all.some(([key]) => key === now)) all.push([now, `${now} (not in this case)`]); return options(all); };
  const field = (label, control, unit) => el('div', { class: 'f31-tool' }, el('label', {}, label, ' ', control, unit && el('span', { class: 'f31-unit', text: unit })));
  const text = (id, value, o = {}) => el('input', { type: 'text', id, value, 'data-was': value, autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', ...o });

  function rangeFields() {
    const p = plan().range;
    if (!kindOf(p.input)) { p.input = 'F'; p.values = ''; }
    if (!p.values) p.values = V.startRange(kindOf(p.input));
    const values = text('f31VarValues', p.values, { class: 'wide', on: { change: (ev) => { p.values = ev.target.value; F.takenField(ev.target); changed(); } } });
    return [
      field('Input', el('select', { id: 'f31VarInput', value: p.input, on: { change: (ev) => { p.input = ev.target.value; p.values = V.startRange(kindOf(p.input)); changed(true); } } }, inputOptions(p.input))),
      field('Values', values, kindOf(p.input).unit === '×' ? 'factors' : kindOf(p.input).unit),
      el('p', { class: 'f31-muted', text: `A list, or ranges: 1e4..1e6/4 is four values to the decade, 10..100:10 every ten.${kindOf(p.input).unit === '×' ? '' : ` The case has ${fmt(kindOf(p.input).base)}.`}` }),
    ];
  }

  function eachFields() {
    const p = plan().each, every = V.eachInputs(list()), all = every.filter(V.canScale), not = every.filter((i) => !V.canScale(i));
    const set = (keys) => { p.off = keys; changed(true); };
    return [
      field('Divided and multiplied by', text('f31VarBy', numberText(p.by), { class: 'short', on: { change: (ev) => { const x = T.number(ev.target.value); if (F.fieldError(ev.target, x > 1 ? '' : 'A number above 1')) return; F.takenField(ev.target); p.by = x; changed(); } } })),
      el('div', { class: 'f31-actions' }, el('button', { type: 'button', class: 'f31-btn secondary small', text: 'All', on: { click: () => set([]) } }), el('button', { type: 'button', class: 'f31-btn secondary small', text: 'None', on: { click: () => set(all.map((i) => i.key)) } })),
      el('div', { class: 'f31-ticks' }, all.map((i) => el('label', { class: 'f31-check' }, el('input', { type: 'checkbox', checked: !p.off.includes(i.key), on: { change: (ev) => { p.off = ev.target.checked ? p.off.filter((q) => q !== i.key) : [...p.off, i.key]; changed(); } } }), el('span', {}, `${i.label} `, el('small', { text: `${fmt(i.base)}${i.unit ? ` ${i.unit}` : ''}` }))))),
      not.length ? el('p', { class: 'f31-muted', text: `Not ${V.listed(not.map((i) => i.short), 12)}: 0 or infinite in the case, which no factor changes.` }) : '',
    ];
  }

  /** Numbers for a distribution to start from, around what the case has. */
  function startAt(inp, family) {
    const f = V.FAMILIES[family], x = inp.base;
    const p = x > 0 && Number.isFinite(x) ? f.start(x) : f.start({ Kd: 0.01, Ka: 1e-3, length: 1 }[inp.kind] || 10);
    return p.map((v) => Number(v.toPrecision(3))).map((v, q) => (inp.key === 'eps' && !/^σ/.test(f.of[q]) ? Math.min(1, v) : v));
  }
  function addDraw(key) {
    const p = plan().random, inp = kindOf(key) || list().find((i) => !p.rows.some((r) => r.input === i.key) && i.key !== 'aw' && i.key !== 'length') || list()[0];
    p.rows.push({ input: inp.key, family: 'loguniform', p: startAt(inp, 'loguniform') });
  }

  /** The nuclide that the most comes out of, as far as is known. */
  function chief() {
    const R = state.result, all = state.kase.nuclides;
    const top = R && !R.empty && R.peaks.length ? R.names[R.peaks.reduce((b, p, i, a) => (p.rate > a[b].rate ? i : b), 0)] : '';
    return all.find((n) => n.name === top) || all[0];
  }

  function randomFields() {
    const p = plan().random;
    if (!p.rows.length) { addDraw('F'); if (chief()) addDraw(`kd:${C.keyOf(chief().name)}`); }
    const whole = (id, key, lo, hi) => text(id, String(p[key]), { class: 'short', on: { change: (ev) => { const x = T.number(ev.target.value); if (F.fieldError(ev.target, Number.isInteger(x) && x >= lo && x <= hi ? '' : `A whole number from ${lo} to ${hi.toLocaleString('en')}`)) return; F.takenField(ev.target); p[key] = x; changed(); } } });
    // the i-th number of the q-th distribution, in the input's own unit
    const number = (r, q, i) => {
      const inp = kindOf(r.input), name = V.FAMILIES[r.family].of[i];
      const set = (ev) => {
        const v = T.quantity(ev.target.value, inp && !/^σ of log/.test(name) ? inp.kind : 'number');
        if (F.fieldError(ev.target, v.error)) return;
        r.p[i] = v.value;
        ev.target.value = numberText(v.value);
        F.takenField(ev.target);
        changed();
      };
      return field(name, text(`f31Draw${q}p${i}`, numberText(r.p[i]), { class: 'short', on: { change: set } }));
    };
    const rows = p.rows.map((r, q) => {
      const inp = kindOf(r.input);
      const what = el('select', { 'aria-label': 'Input', value: r.input, on: { change: (ev) => { r.input = ev.target.value; r.p = startAt(kindOf(r.input), r.family); changed(true); } } }, inputOptions(r.input));
      const how = el('select', { 'aria-label': 'Its distribution', value: r.family, on: { change: (ev) => { r.family = ev.target.value; if (inp) r.p = startAt(inp, r.family); changed(true); } } }, options(Object.entries(V.FAMILIES).map(([key, g]) => [key, g.label])));
      const out = el('button', { type: 'button', class: 'f31-icon', 'aria-label': `Take out ${inp ? inp.label : r.input}`, text: '×', on: { click: () => { p.rows.splice(q, 1); changed(true); $('f31DrawAdd').focus(); } } });
      return el('div', { class: 'f31-draw' }, what, how, el('span', { class: 'f31-draw-p' }, V.FAMILIES[r.family].of.map((name, i) => number(r, q, i)), inp && inp.unit ? el('span', { class: 'f31-unit', text: inp.unit === '×' ? 'a factor' : inp.unit }) : ''), out);
    });
    return [
      ...rows,
      el('div', { class: 'f31-tools' }, el('button', { type: 'button', id: 'f31DrawAdd', class: 'f31-btn secondary small', text: 'Add an input', on: { click: () => { addDraw(); changed(true); const all = document.querySelectorAll('.f31-draw'); all[all.length - 1].querySelector('select').focus(); } } }),
        field('Runs', whole('f31VarN', 'n', 2, V.MAX_RUNS)), field('Seed', whole('f31VarSeed', 'seed', 0, 4294967295)),
        el('label', { class: 'f31-check' }, el('input', { type: 'checkbox', checked: p.lhs, on: { change: (ev) => { p.lhs = ev.target.checked; changed(); } } }), el('span', { text: 'spread evenly (Latin hypercube)' }))),
    ];
  }

  function tableFields() {
    const p = plan().table;
    return [
      el('div', { class: 'f31-tool wide' }, el('label', { for: 'f31TubesText', text: 'A row for each tube, with a heading: name, tw (a), F (a/m), Pe, weight …' }),
        el('textarea', { id: 'f31TubesText', spellcheck: 'false', rows: 6, placeholder: 'name\ttw (a)\tF (a/m)\tweight\nhole 1\t35\t4.1e4\t1\nhole 2\t120\t3.8e5\t1', value: p.text, on: { change: (ev) => { p.text = ev.target.value; p.use = null; changed(true); } } })),
      el('div', { class: 'f31-actions' }, el('button', { type: 'button', class: 'f31-btn secondary small', text: 'Open a table…', on: { click: () => $('f31TubesFile').click() } }), el('span', { class: 'f31-muted', text: 'Pasted from a spreadsheet, a .csv or an .xlsx' })),
      el('div', { id: 'f31TubesMap' }, tubesMap()),
    ];
  }

  /** The columns of the table, and what each is taken for. */
  function tubesMap() {
    const p = plan().table;
    if (!p.text.trim()) return [];
    const tab = V.readTubes(p.text, state.kase, p.use);
    if (!tab.columns.length) return [];
    const all = [['', '– not used –'], ['name', 'the tube’s name'], ['weight', 'its weight'], ...list().map((i) => [i.key, i.label])];
    const set = (col, key) => { p.use = tab.columns.map((c, q) => (q === col ? key : c.key)); changed(true); $(`f31Tube${col}`).focus(); };
    return F.table(tab.columns.map((c) => c.head || `column ${c.col + 1}`), [
      tab.columns.map((c) => el('span', {}, el('select', { id: `f31Tube${c.col}`, 'aria-label': `What ${c.head || `column ${c.col + 1}`} is`, value: c.key, on: { change: (ev) => set(c.col, ev.target.value) } }, options(all)), c.log ? el('small', { text: ' as 10 to the power of it' }) : '')),
      ...tab.rows.slice(0, 3).map((r) => r.cells.map((c) => T.clip(c, 24))),
      ...(tab.rows.length > 3 ? [{ cls: 'dim', cells: tab.columns.map((c, q) => (q ? '' : `… ${tab.rows.length - 3} more`)) }] : []),
    ], { caption: 'The columns of the table', text: tab.columns.map((c, q) => q) });
  }

  /** A table opened from a file. */
  function openTubes(content, name) {
    const p = plan();
    p.kind = 'table';
    p.table = { text: content, use: null };
    F.showTab('vary');
    changed(true);
    F.say(`${name} is read: say what its columns are, and run it.`);
  }

  const FIELDS = { range: rangeFields, each: eachFields, random: randomFields, table: tableFields };

  function drawSetup() {
    const p = plan(), box = $('f31VarSetup');
    const shape = JSON.stringify([p.kind, list().map((i) => [i.key, i.label, p.kind === 'random' ? 0 : i.base])]);
    for (const b of $('f31VarKind').children) { const on = b.dataset.kind === p.kind; b.setAttribute('aria-checked', String(on)); b.tabIndex = on ? 0 : -1; }
    $('f31VarSays').textContent = KINDS.find(([key]) => key === p.kind)[2];
    if (box.dataset.shape !== shape) { box.replaceChildren(...FIELDS[p.kind]()); box.dataset.shape = shape; }
    const j = jobs(), n = j.jobs.length, note = $('f31VarNote'), run = $('f31VarRun');
    run.textContent = work ? 'Running…' : n > 1 ? `Run these ${n.toLocaleString('en')}` : 'Run';
    run.disabled = !!work || !!j.error;
    $('f31VarStop').hidden = !work;
    if (!work) { note.textContent = j.error || j.notes.join(' '); note.classList.toggle('error', !!j.error); }
  }

  /* ----------------------------------------------------------------------
     Running it
     ---------------------------------------------------------------------- */

  let work = null;

  function run() {
    const j = jobs();
    if (work || j.error) return;
    const kase = C.copy(state.kase), t = T.quantity(state.view.varT, 'time').value;
    const study = {
      kind: plan().kind, plan: JSON.parse(JSON.stringify(plan())), key: keyNow(), kase, jobs: j.jobs, base: null, runs: new Array(j.jobs.length), nuclides: kase.nuclides, inputs: V.inputs(kase),
      want: { times: V.lattice(kase), factors: kase.nuclides.map((n) => n.factor), t: t > 0 ? t : 0 }, made: 0, began: performance.now(), over: false,
    };
    const n = j.jobs.length + 1;
    let told = 0;
    state.study = study;
    $('f31VarBar').hidden = false;
    work = F.many([j.base.input, ...j.jobs.map((q) => q.input)], study.want, {
      each: (q, result, made) => {
        if (q) study.runs[q - 1] = result; else study.base = result;
        study.made = made;
        const now = performance.now();
        if (now - told < 100 && made < n) return;
        told = now;
        const left = (now - study.began) / made * (n - made) / 1000;
        $('f31VarBar').firstElementChild.style.width = `${(100 * made / n).toFixed(1)}%`;
        $('f31VarNote').textContent = `${made.toLocaleString('en')} of ${n.toLocaleString('en')} runs${left > 3 ? `, about ${left > 90 ? `${Math.round(left / 60)} min` : `${Math.round(left)} s`} left` : ''}`;
        $('f31VarNote').classList.remove('error');
      },
      done: () => end(),
    });
    F.draw();
  }

  function end(stopped) {
    const st = state.study;
    work = null;
    $('f31VarBar').hidden = true;
    st.over = true; st.stopped = !!stopped;
    st.took = performance.now() - st.began;
    F.draw();
  }

  function stop() {
    if (!work) return;
    work.stop();
    end(true);
  }

  $('f31VarKind').replaceChildren(...KINDS.map(([kind, name]) => el('button', { type: 'button', role: 'radio', 'data-kind': kind, text: name, on: { click: () => { plan().kind = kind; changed(true); } } })));
  $('f31VarKind').addEventListener('keydown', (ev) => {
    const way = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[ev.key];
    if (!way) return;
    ev.preventDefault();
    const q = (KINDS.findIndex(([kind]) => kind === plan().kind) + way + KINDS.length) % KINDS.length;
    plan().kind = KINDS[q][0];
    changed(true);
    $('f31VarKind').children[q].focus();
  });

  Object.assign(F, { drawSetup, runStudy: run, stopStudy: stop, openTubes, studyKey: keyNow, studying: () => !!work });
}(window.F31));
