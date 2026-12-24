/* ==========================================================================
   EROSION_CORROSION.HTML: VARIATIONS

   The case run many times with something changed: one input over several
   values, every uncertain input in turn, or the variants such a case is
   commonly run with. The upper half says what is run (ECVary makes the
   plan), the lower shows one key output of all the runs in a chart, and all
   of them in a table.
   ========================================================================== */
(function (F) {
  'use strict';

  const { $, el, C, T, V, state, fmtYears, count, table } = F;

  const KINDS = [
    ['range', 'One input', 'One input over several values, the rest as in the case. A second one gives a line for each of its values.'],
    ['each', 'Each in turn', 'Every uncertain input that is a number, one at a time, lower and higher than in the case: the longest bars are what the answer hangs on.'],
    ['usual', 'Usual variants', 'What such a case is commonly asked: a criterion off, a pessimistic assumption, another model, less copper. Each is the case with that one change.'],
  ];

  /* ----------------------------------------------------------------------
     What is to be run
     ---------------------------------------------------------------------- */

  const tables = () => state.hydro.map((h) => h.table);
  const inputs = () => V.inputs(tables(), state.series);
  const year = () => state.kase.params.secPerYear;

  /** The plan as it is set, whatever the store or an earlier case left there. */
  function planNow() {
    const p = F.isMap(state.plan) ? state.plan : {};
    const list = inputs();
    const known = (key) => list.some((q) => q.key === key);
    const text = (x) => (typeof x === 'string' ? x.slice(0, 400) : '');
    const picks = (x) => (Array.isArray(x) ? x.filter((v) => typeof v === 'string').slice(0, 60) : []);
    const plan = {
      kind: KINDS.some(([k]) => k === p.kind) ? p.kind : 'range',
      x: known(p.x) ? p.x : 'fTDilute', xText: text(p.xText), xPick: picks(p.xPick),
      line: known(p.line) && p.line !== p.x ? p.line : '', lineText: text(p.lineText), linePick: picks(p.linePick),
      step: V.STEPS.some(([s]) => s === p.step) ? p.step : '2',
      off: picks(p.off), on: picks(p.on),
    };
    for (const which of ['x', 'line']) {
      const input = list.find((q) => q.key === plan[which]);
      if (!input) continue;
      if (input.type === 'number' && !plan[`${which}Text`]) plan[`${which}Text`] = V.suggestion(state.kase, input.key);
      if (input.type === 'choice') {
        const there = input.options.map((o) => String(o.value));
        plan[`${which}Pick`] = plan[`${which}Pick`].filter((v) => there.includes(v));
        if (!plan[`${which}Pick`].length) plan[`${which}Pick`] = there.slice(0, V.MOST_LINES);
      }
    }
    return plan;
  }

  function change(set) { state.plan = { ...planNow(), ...set }; F.save(); F.draw(); }

  /** Whether a usual variant is ticked: until somebody has said, by ECVary's own choice. */
  const ticked = (plan, u) => (plan.on.includes(u.id) ? true : plan.off.includes(u.id) ? false : V.USUAL_FIRST.has(u.label));

  /** The runs of the plan: { kind, runs, error, ... } of ECVary. */
  function runsOf(plan) {
    if (plan.kind === 'each') return V.each(state.kase, plan.step);
    if (plan.kind === 'usual') {
      const runs = V.usual(state.kase, tables(), state.series).filter((u) => ticked(plan, u));
      return { kind: 'usual', runs, error: runs.length ? '' : 'Tick at least one.' };
    }
    const list = inputs();
    const part = (which) => {
      const input = list.find((q) => q.key === plan[which]);
      if (!input) return null;
      const got = V.valuesOf(input, input.type === 'choice' ? plan[`${which}Pick`] : plan[`${which}Text`], year());
      return { input, values: got.values, error: got.error, which };
    };
    const x = part('x');
    const line = plan.line ? part('line') : null;
    const bad = [x, line].find((q) => q && q.error);
    if (bad) return { kind: 'range', runs: [], error: bad.error, at: bad.which };
    return V.range(state.kase, x, line, state.series);
  }

  /* ----------------------------------------------------------------------
     The fields
     ---------------------------------------------------------------------- */

  const unitOf = (input) => (input.unit && input.unit !== '−' ? ` ${input.unit}` : '');

  /** The line of fields for the input that is varied, or for the lines; its `write` puts into it what the plan and the case have. */
  function inputLine(plan, which) {
    const [text, picks] = [`${which}Text`, `${which}Pick`];
    const input = inputs().find((q) => q.key === plan[which]);
    const pick = el('select', { 'aria-label': which === 'x' ? 'The input that is varied' : 'The input there is a line for each value of',
      on: { change: () => change({ [which]: pick.value, [text]: '', [picks]: [], ...(which === 'x' && planNow().line === pick.value ? { line: '' } : {}) }) } });
    const [here, idle] = [0, 1].map(() => el('span', { class: 'ec-muted' }));
    let field = null;
    let put = () => {};
    if (input && input.type === 'number') {
      const box = el('input', { type: 'text', class: 'wide', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', 'aria-label': `Values of ${input.label}`, 'data-values': which, on: { change: () => change({ [text]: box.value.trim() }) } });
      field = el('div', { class: 'ec-tool' }, el('label', {}, 'over ', box, unitOf(input) && el('span', { class: 'ec-unit', text: input.unit })));
      put = (p) => { F.putField(box, p[text]); here.textContent = `${T.fmt(state.kase.params[input.key])}${unitOf(input)} in the case`; };
    } else if (input) {
      const all = input.options.map((o) => {
        const v = String(o.value);
        const box = el('input', { type: 'checkbox' });
        const own = el('small', { text: ' as in the case' });
        box.addEventListener('change', () => { const now = planNow()[picks]; const next = input.options.map((q) => String(q.value)).filter((q) => (q === v ? box.checked : now.includes(q))); if (!next.length) { box.checked = true; F.say('One at least is needed.'); return; } change({ [picks]: next }); });
        return { v, box, own, label: el('label', { class: 'ec-check' }, box, el('span', {}, o.label, own)) };
      });
      field = el('div', { class: 'ec-vary-ticks', role: 'group', 'aria-label': `Values of ${input.label}` }, all.map((o) => o.label));
      put = (p) => { const now = String(V.present(state.kase, input.key, state.series)); for (const o of all) { o.box.checked = p[picks].includes(o.v); o.own.hidden = o.v !== now; } };
    }
    const line = el('div', { class: 'ec-vary-line' }, el('span', { class: 'ec-vary-name', text: which === 'x' ? 'Vary' : 'A line for each' }), pick, field, here, idle);
    line.write = (p) => {
      F.fillSelect(pick, [...(which === 'line' ? [['', '– none –']] : []), ...inputs().filter((q) => which === 'x' || q.key !== p.x).map((q) => [q.key, q.label, q.group])], p[which]);
      put(p);
      const why = input && C.idle(state.kase, input.key);
      idle.textContent = why ? `${T.capital(why)}: it changes nothing here.` : '';
      for (const e of [here, idle]) e.hidden = !e.textContent;
    };
    return line;
  }

  function stepLine() {
    const step = el('select', { on: { change: () => change({ step: step.value }) } }, F.options(V.STEPS.map(([v, label]) => [v, label])));
    const line = el('div', { class: 'ec-tool' }, el('label', {}, 'Each input ', step));
    line.write = (p) => { step.value = p.step; };
    return line;
  }

  function usualTicks(plan) {
    const all = V.usual(state.kase, tables(), state.series);
    const groups = [...new Set(all.map((u) => u.group))];
    const set = (list, on) => { const p = planNow(); const ids = list.map((u) => u.id); change({ on: [...p.on.filter((q) => !ids.includes(q)), ...(on ? ids : [])], off: [...p.off.filter((q) => !ids.includes(q)), ...(on ? [] : ids)] }); };
    return el('div', { class: 'ec-usual' }, groups.flatMap((g) => [el('b', { text: g }), ...all.filter((u) => u.group === g).map((u) => el('label', { class: 'ec-check' },
      el('input', { type: 'checkbox', checked: ticked(plan, u), on: { change: (ev) => set([u], ev.target.checked) } }), el('span', {}, u.label, u.why ? el('small', { text: ` ${u.why}` }) : null)))]),
    el('div', { class: 'ec-actions' }, el('button', { type: 'button', class: 'ec-btn secondary small', text: 'All', on: { click: () => set(all, true) } }), el('button', { type: 'button', class: 'ec-btn secondary small', text: 'None', on: { click: () => set(all, false) } })));
  }

  let shape = '';
  /** The fields for the plan. They are made anew when something else is asked for, and written in place when a value is another: a list of theirs may hang open. */
  function drawSetup(plan) {
    F.segments($('ecVarKind'), 'What is varied', KINDS.map(([v, t]) => [v, t]), plan.kind, (kind) => change({ kind }));
    $('ecVarSays').textContent = KINDS.find(([k]) => k === plan.kind)[2];
    const box = $('ecVarSetup');
    const asked = plan.kind === 'range' ? [plan.x, plan.line].map((key) => inputs().find((q) => q.key === key) || null)
      : plan.kind === 'usual' ? V.usual(state.kase, tables(), state.series).map((u) => [u.id, u.label, u.why, ticked(plan, u)]) : [];
    const now = JSON.stringify([plan.kind, asked]);
    if (now !== shape) {
      shape = now;
      F.anew(box, () => box.replaceChildren(...(plan.kind === 'range' ? [inputLine(plan, 'x'), inputLine(plan, 'line')] : plan.kind === 'usual' ? [usualTicks(plan)] : [stepLine()])));
    }
    for (const line of box.children) if (line.write) line.write(plan);
  }

  /* ----------------------------------------------------------------------
     Running
     ---------------------------------------------------------------------- */

  let going = null;       // { stop } while the runs are made
  // the next piece of work, after what else the page has to do: a timer would wait longer, and stop in a hidden tab
  const pause = () => new Promise((next) => { const c = new MessageChannel(); c.port1.onmessage = () => { c.port1.close(); next(); }; c.port2.postMessage(0); });

  async function runStudy() {
    if (going) return;
    const why = F.cannot();
    const plan = planNow();
    const p = why ? { error: why } : runsOf(plan);
    if (p.error) { drawVary(); return; }
    state.plan = plan;
    const mine = going = { stop: false };
    const base = { kase: C.copy(state.kase), label: 'The case', isBase: true };
    const bar = $('ecVarBar');
    bar.hidden = false;
    bar.firstElementChild.style.width = '0';
    drawFoot(p);
    const of = tables();
    const key = caseKey();      // the case can be changed while they are made
    const all = { ...p, runs: [base, ...p.runs] };
    const done = await V.execute(all, of, {
      pause, stopped: () => mine.stop,
      progress: (n, m) => { bar.firstElementChild.style.width = `${(100 * n / m).toFixed(1)}%`; $('ecVarNote').textContent = `${(n - 1).toLocaleString('en')} of ${(m - 1).toLocaleString('en')} runs…`; },
    });
    await F.released();
    going = null;
    bar.hidden = true;
    if (!done && !p.runs.some((r) => r.out)) { drawFoot(p); return; }
    state.study = { ...p, base, key, whole: done, many: of.length };
    F.draw();
  }
  function stopStudy() { if (going) going.stop = true; }
  const caseKey = () => JSON.stringify([C.forJson({ ...state.kase, name: '' }), state.hydro.map((h) => h.id)]);

  function drawFoot(p) {
    $('ecVarRun').hidden = !!going;
    $('ecVarStop').hidden = !going;
    const why = F.cannot() || p.error;
    $('ecVarRun').disabled = !!why;
    const note = $('ecVarNote');
    note.classList.toggle('error', !!why);
    if (going) { note.textContent = 'Running…'; return; }
    note.textContent = why || `${count(p.runs.length, 'run')} beside the case itself`;
    for (const box of document.querySelectorAll('#ecVarSetup [data-values]')) F.fieldError(box, p.at === box.dataset.values ? p.error : '');
    if (p.at) note.textContent = '';
  }

  /* ----------------------------------------------------------------------
     What came out
     ---------------------------------------------------------------------- */

  const out = () => F.outOf(state.view.varOut);
  const valueText = (o, x) => (x === null || x === undefined || x === Infinity ? (o.time ? 'never' : 'none') : (o.time ? fmtYears : o.f)(x));

  /** One input over its values, and a line for each of another: a chart of lines, or of rows where the values are choices. */
  function overFigure(st, o) {
    const { x, line } = st;
    if (x.input.type === 'choice' && !line) return F.rangeFigure([{ name: st.base.label, s: st.base.out[o.key], strong: true }, ...st.runs.filter((r) => r.out).map((r) => ({ name: r.label, s: r.out[o.key] }))], o, state.view.varLogY, `v|${o.key}|${state.view.varLogY}`);
    const logY = state.view.varLogY;
    const choice = x.input.type === 'choice';
    const logX = !choice && state.view.varLogX && x.values.every((v) => v.value > 0);
    const lines = line ? line.values : [null];
    const traces = [];
    const at = (r) => (choice ? x.values.findIndex((v) => v.value === r.x) : r.x);
    lines.forEach((l, li) => {
      const runs = st.runs.filter((r) => r.line === li && r.out && r.out[o.key].mean !== null).sort((a, b) => at(a) - at(b));
      if (!runs.length) return;
      const s = runs.map((r) => r.out[o.key]);
      const color = F.color(li);
      if (lines.length === 1 && s.some((q) => q.max > q.min)) {
        const c = [1, 3, 5].map((k) => parseInt(color.slice(k, k + 2), 16));
        const edge = (y, fill) => ({ type: 'scatter', mode: 'lines', x: runs.map(at), y, line: { width: 0, simplify: false }, hoverinfo: 'skip', showlegend: false, ...(fill ? { fill: 'tonexty', fillcolor: `rgba(${c.join(',')},0.16)` } : {}) });
        traces.push(edge(s.map((q) => q.min), false), edge(s.map((q) => q.max), true));
      }
      traces.push(F.line({ mode: choice ? 'markers' : 'lines+markers', x: runs.map(at), y: s.map((q) => q.mean), name: l ? F.plain(l.label) : o.short, marker: { size: 8, color, line: { color: F.ink('--bg-primary'), width: 1.5 } }, line: { color },
        ...F.told(runs.map((r, j) => `${valueText(o, s[j].mean)}${s[j].max > s[j].min ? ` (${valueText(o, s[j].min)} to ${valueText(o, s[j].max)})` : ''}`), !l) }));
    });
    if (!traces.length) return { empty: o.time ? 'It never happens in any of the runs.' : 'There is nothing to draw.' };
    const unit = x.input.unit && x.input.unit !== '−' ? ` (${x.input.unit})` : '';
    const xs = x.values.map((v) => v.value);
    const own = V.present(state.study.base.kase, x.input.key, state.series);
    const pad = (a, b) => (b - a) * 0.03 || Math.abs(a) * 0.1 || 1;
    let range = null;
    if (!choice) { const [a, b] = [Math.min(...xs), Math.max(...xs)].map((v) => (logX ? Math.log10(v) : v)); range = [a - pad(a, b), b + pad(a, b)]; }
    const inRange = !choice && typeof own === 'number' && (!logX || own > 0) && (logX ? Math.log10(own) : own) >= range[0] && (logX ? Math.log10(own) : own) <= range[1];
    return {
      traces,
      layout: F.layout({
        x: choice ? F.axis(x.input.label, false, [-0.5, xs.length - 0.5], { tickmode: 'array', tickvals: xs.map((_, i) => i), ticktext: x.values.map((v) => F.plain(v.label)), tickangle: 'auto' }) : F.axis(`${x.input.label}${unit}`, logX, range),
        y: F.axis(`${o.label}${o.unit ? ` (${o.unit})` : ''}`, logY, null, logY ? {} : { rangemode: 'tozero' }), keep: `v|${x.input.key}|${o.key}|${logX}|${logY}`,
        down: inRange ? [{ x: own, text: 'the case', dash: 'dot' }] : [], extra: { margin: { l: 70, r: 18, t: 26, b: 50 } },
      }),
    };
  }

  /** Each input in turn: how far the output goes from that of the case, to either side. */
  function eachFigure(st, o) {
    const was = st.base.out[o.key].mean;
    const all = V.ranked(st, st.base.out, o.key);
    const rows = all.filter((r) => r.change > 0).slice(0, 25);
    if (!rows.length) return { empty: was === null ? 'It never happens in any of the runs.' : 'None of them changes it.' };
    const seen = rows.flatMap((r) => [r.low, r.high]).filter((e) => e && Number.isFinite(e.value)).map((e) => e.value);
    const log = state.view.varLogY && [...seen, was].every((v) => v === null || v > 0);
    const far = Math.max(...seen, was || 0) * 1.15;              // where a time that never comes is drawn
    const start = was === null ? far : was;
    const at = (r) => rows.length - 1 - rows.indexOf(r);
    const place = (v) => (v === Infinity ? far : v);
    const bar = (end, name, color) => {
      const has = rows.filter((r) => r[end] && r[end].value !== null && place(r[end].value) !== start);
      return { type: 'bar', orientation: 'h', name, y: has.map(at), base: has.map((r) => (log ? Math.min(start, place(r[end].value)) : start)), x: has.map((r) => (log ? Math.abs(place(r[end].value) - start) : place(r[end].value) - start)), width: 0.62, marker: { color },
        text: has.map((r) => `${F.plain(r.label)}: ${r[end].text}<br>${valueText(o, r[end].value)}, against ${valueText(o, was)}`), textposition: 'none', hovertemplate: '%{text}<extra></extra>' };
    };
    const cut = (s) => (s.length > 40 ? `${s.slice(0, 39)}…` : s);
    const soft = F.ink('--text-secondary');
    // what the input was at the end of its bar
    const ends = rows.flatMap((r) => ['low', 'high'].filter((e) => r[e] && place(r[e].value) !== start).map((e) => { const v = place(r[e].value); const right = v > start; return { x: log ? Math.log10(v) : v, y: at(r), text: `${r[e].text}${r[e].value === Infinity ? ': never' : ''}`, xanchor: right ? 'left' : 'right', xshift: right ? 4 : -4, showarrow: false, font: { size: 11, color: soft } }; }))
      // both ends on one side: the shorter bar's words would lie on the longer
      .filter((a, i, list) => !list.some((b) => b !== a && b.y === a.y && b.xanchor === a.xanchor && (a.xanchor === 'left' ? b.x > a.x : b.x < a.x)));
    const xs = [...seen, start, ...(rows.some((r) => [r.low, r.high].some((e) => e && e.value === Infinity)) ? [far] : [])];
    const [lo, hi] = [Math.min(...xs), Math.max(...xs)].map((v) => (log ? Math.log10(v) : v));
    const room = 0.2 * (hi - lo || 1);
    return {
      traces: [bar('low', 'the input lower', F.color(1)), bar('high', 'the input higher', F.color(0))], high: 90 + 25 * rows.length,
      layout: F.layout({
        x: F.axis(`${o.label}${o.unit ? ` (${o.unit})` : ''}`, log, [lo - room, hi + room], {}), y: F.axis('', false, [-0.6, rows.length - 0.4], { title: { text: '' }, tickmode: 'array', tickvals: rows.map(at), ticktext: rows.map((r) => F.plain(cut(r.label))), showgrid: false, fixedrange: true }), keep: `e|${o.key}|${log}`,
        extra: {
          barmode: 'overlay', hovermode: 'closest', annotations: ends, margin: { l: 20, r: 24, t: 24, b: 48 },
          shapes: [{ type: 'line', x0: start, x1: start, yref: 'paper', y0: 0, y1: 1, line: { color: F.ink('--text-primary'), width: 1.4 } }],
        },
      }),
      quiet: all.filter((r) => !(r.change > 0)).map((r) => r.label), left: all.filter((r) => r.change > 0).slice(25).map((r) => r.label),
    };
  }

  function varyFigure() {
    const st = state.study;
    if (!st) return { empty: '' };
    const o = out();
    if (!st.base.out) return { empty: `The case itself could not be run: ${st.base.error}` };
    if (st.kind === 'each') return eachFigure(st, o);
    if (st.kind === 'usual') return F.rangeFigure([{ name: 'The case', s: st.base.out[o.key], strong: true }, ...st.runs.filter((r) => r.out).map((r) => ({ name: r.label, s: r.out[o.key] }))], o, state.view.varLogY, `u|${o.key}|${state.view.varLogY}`);
    return overFigure(st, o);
  }

  const take = (r) => { const kase = C.copy(r.kase); kase.name = ''; F.takeCase({ kase, notes: [] }, 'the case of a variation', 'The case of the variation is taken.'); F.showTab('summary'); };

  /** The runs with all their key outputs. */
  function drawRuns(st) {
    const keys = F.SHOWN_OUTPUTS;
    const heads = keys.map((k) => ({ text: F.HEADS[k], cls: 'wrap' }));
    const nums = (r) => (r.out ? keys.map((k) => F.numberCell(r.out[k], F.outOf(k))) : [r.error || 'not run', ...keys.slice(1).map(() => '')]);
    const button = (r) => el('button', { type: 'button', class: 'ec-btn secondary small', text: 'Take it', 'aria-label': `Take the case ${nameOf(st, r)}`, on: { click: () => take(r) } });
    const first = st.kind === 'range' ? [st.x.input.label, ...(st.line ? [{ text: st.line.input.label, cls: 'wrap' }] : [])] : st.kind === 'each' ? ['Input', 'value'] : ['Variant'];
    const cells = (r) => (st.kind === 'range' ? [r.label, ...(st.line ? [st.line.values[r.line].label] : [])] : st.kind === 'each' ? [r.label, r.x] : [el('span', {}, r.label, r.why ? el('small', { text: ` ${r.why}` }) : null)]);
    const own = first.map((_, i) => (i ? '' : el('b', { text: 'The case' })));
    const ran = st.runs.filter((r) => r.out || r.error);
    const most = 400;
    $('ecVarTable').replaceChildren(el('h3', { text: 'The runs' }), table([...first, ...heads, ''], [{ cls: 'now', cells: [...own, ...nums(st.base), ''] }, ...ran.slice(0, most).map((r) => [...cells(r), ...nums(r), button(r)])], { caption: 'The runs and what they come to', text: st.kind === 'range' ? [] : [0], cls: 'ec-runs' }),
      ...(ran.length > most ? [el('p', { class: 'ec-muted', text: `The first ${most} of ${ran.length}: the files have them all.` })] : []));
  }
  const nameOf = (st, r) => (r.isBase ? 'The case' : st.kind === 'range' ? `${st.x.input.label} ${r.label}${st.line ? `, ${st.line.input.label} ${st.line.values[r.line].label}` : ''}` : st.kind === 'each' ? `${r.label} ${r.x}` : r.label);

  function drawVary() {
    const plan = planNow();
    drawSetup(plan);
    if (!going) drawFoot(F.cannot() ? { runs: [], error: '' } : runsOf(plan));
    const st = state.study;
    $('ecVarOut').hidden = !st;
    if (!st) return;
    F.fillSelect($('ecVarWhat'), V.OUTPUTS.map((o) => [o.key, o.label]), state.view.varOut);
    $('ecVarLogXBox').hidden = !(st.kind === 'range' && st.x.input.type === 'number');
    const figure = varyFigure();
    const said = [];
    if (!st.whole) { const n = st.runs.filter((r) => r.out).length; said.push(`Stopped: ${n} of ${count(st.runs.length, 'run')} ${n === 1 ? 'was' : 'were'} made.`); }
    if (st.key !== caseKey()) said.push('The case or its data have been changed since these runs were made: press Run for new ones.');
    const failed = st.runs.filter((r) => r.error);
    if (failed.length) said.push(`${count(failed.length, 'run')} could not be made: ${T.listed(failed.map((r) => `${nameOf(st, r)}: ${r.error}`), 3)}`);
    if (figure.left && figure.left.length) said.push(`The ${figure.high ? 'chart has the 25 that change it the most' : ''}; less than those: ${T.listed(figure.left, 30)}.`);
    $('ecVarSaid').replaceChildren(...said.map((t) => el('li', { text: t })));
    // which end of the bars is which, over them; and under them what makes no difference
    const bars = st.kind === 'each' && !figure.empty;
    $('ecVarEnds').hidden = !bars;
    if (bars) $('ecVarEnds').replaceChildren(...[['the input lower', 1], ['the input higher', 0]].map(([text, c]) => el('span', { class: 'ec-key' }, F.keyFill(F.color(c)), text)));
    const quiet = bars && figure.quiet.length > 0;
    $('ecVarQuiet').hidden = !quiet;
    if (quiet) $('ecVarQuiet').textContent = `Without any effect on this: ${figure.quiet.join(', ')}.`;
    if (st.kind === 'range' && st.line && !figure.empty) F.legend($('ecVarKeys'), st.line.input.label, [], st.line.values.map((v, i) => ({ id: `l${i}`, name: v.label, color: F.color(i), mark: st.x.input.type === 'choice' ? 'round' : '', cells: [] })));
    else $('ecVarKeys').hidden = true;
    $('ecChartVary').style.height = figure.high ? `${figure.high}px` : '';
    drawRuns(st);
    F.show('ecChartVary', figure);
  }

  /** The runs for a file: what was changed and all the key outputs, the numbers in full. */
  function varyRows() {
    const st = state.study;
    const many = st.many > 1;
    const heads = V.OUTPUTS.flatMap((o) => { const n = `${o.label}${o.unit ? ` (${o.unit})` : ''}`; return many ? [`${n}, mean`, 'min', 'max'] : [n]; });
    const value = (x) => (x === null ? '' : x);
    const what = st.kind === 'range' ? [`${st.x.input.label}${st.x.input.unit && st.x.input.unit !== '−' ? ` (${st.x.input.unit})` : ''}`, ...(st.line ? [st.line.input.label] : [])] : st.kind === 'each' ? ['Input', 'Value'] : ['Variant', 'What it is'];
    const own = (r) => (r.isBase ? ['The case', ...what.slice(1).map(() => '')] : st.kind === 'range' ? [typeof r.x === 'number' ? r.x : r.label, ...(st.line ? [st.line.values[r.line].label] : [])] : st.kind === 'each' ? [r.label, r.value] : [r.label, r.why || '']);
    return [[...what, ...heads], ...[st.base, ...st.runs].filter((r) => r.out).map((r) => [...own(r), ...V.OUTPUTS.flatMap((o) => { const s = r.out[o.key]; return many ? [value(s.mean), value(s.min), value(s.max)] : [value(s.mean)]; })])];
  }

  Object.assign(F, { drawVary, varyFigure, varyRows, runStudy, stopStudy, studying: () => !!going });
}(window.EC));
