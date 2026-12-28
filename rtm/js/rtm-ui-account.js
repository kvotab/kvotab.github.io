/* ==========================================================================
   RTM.HTML, THE PAGE: WHAT IS TO BE SAID OF THE RUN ON SHOW

   A run that is done is not always one to rely on. Over the tabs that draw
   it, a line each says (the rules are rtm-account.js, asked in the worker):

     of an earlier text   the text in the page is another than the one run
     stopped early        how far it came, and why it came no further
     made of nothing      a species that was used when it had run out
     does not close       a sum that nothing in the model changes, and that
                          changed all the same
     full pores           minerals that would take up more room than there is
     a coarse grid        what the grid alone does to it, which the list under
                          the text has with what would do (rtm-checks.js)

   each with the line of the model it is about, and what can be done.

   About this run, a window: everything that says which run it is and how it
   was made, as it goes with every file saved of it (runRecord). A sweep, a
   fit, an uncertainty and a diagram have a record of their own (madeFrom):
   they keep what they were asked with, and say when the text is another.
   ========================================================================== */
(function (ui) {
  'use strict';

  // What this file uses of the files before it.
  const {
    // rtm-ui-core.js
    $, someOf, howMany, redraw, state, CHARTS, notice, noNotice, setStatus, fileStem, timesOf, fmtTime,
    fmtNumber,
    // rtm-ui-solver.js
    methodName, otherSettings, solverSet,
    // rtm-ui-charts.js
    shownUnit, valueWords, checkVerdict, canCheck, checkRun, fmtTol, quantityOf, besideRun, besideTold,
    // rtm-ui-panel.js
    showTab, openWindow,
    // rtm-ui-text.js
    asideWhen, textTitle, toClipboard,
    // rtm-ui-run.js
    goLine, run, methodSteps,
  } = ui;

  /** A text as a run sees it: its comments, its blank lines and what blanks it is written with left out. */
  const asRun = (text) => text.split('\n').map((l) => l.replace(/(^|\s)#.*$/, '').trim().replace(/\s+/g, ' ')).filter(Boolean).join('\n');

  /** Whether two texts are one model to a run. */
  const sameModel = (a, b) => a === b || asRun(a) === asRun(b);
  /** Whether the run on show, one that failed, or what a tab has worked out itself is of another text than the one in the page; a number being tried is of the text it is tried in. */
  const isStale = (ran) => !sameModel(ran.of, state.text);

  /** How the page writes a time and an amount of run r, or of one of model m that gave nothing, for the words of rtm-account.js. */
  const words = (r, m = r && r.model) => ({
    time: (t) => timesOf(m, () => fmtTime(t)),
    length: (x, far) => RtmColumn.written(x, far, 3),
    number: fmtNumber,
    cells: (n) => howMany(n, 'cell'),
    amount: (name, v) => (r ? valueWords(r, name || '', v, shownUnit(r)) : String(Number(v.toPrecision(4)))),
  });

  /**
   * Where a line of the run's text is in the text in the page: its number where the text is the same there, else the one
   * line that reads as it did; 0 where there is none, or more than one.
   */
  function lineNow(n, ranText) {
    const was = ranText.split('\n')[n - 1];
    const now = state.text.split('\n');
    if (was === undefined) return 0;
    if (now[n - 1] === was) return n;
    const at = now.indexOf(was);
    return at >= 0 && now.indexOf(was, at + 1) < 0 ? at + 1 : 0;
  }

  /** Why a run came no further, in words. `ended`: how it ended, with what it was given; `r`, what there is of it, or null. */
  const whyWords = (ended, r) => RtmAccount.whyWords(ended.why, words(r, r ? r.model : ended.model), { said: ended.error, maxSteps: ended.solver ? ended.solver.maxSteps : 0 });
  /** How far it came: "5.00 s of 10.0 s". */
  const farWords = (ended, r) => timesOf(r ? r.model : ended.model, () => `${fmtTime(ended.reached)} of ${fmtTime(ended.asked)}`);

  /** Whether a run was ended by a press of Stop. */
  const byHandOf = (ended) => !!ended.why && ended.why.kind === 'stopped';

  /** What the status line says of a run that failed. */
  const failedWords = (ended, r) => `The run failed: ${ended.reached > 0 ? `it stopped at ${farWords(ended, r)}, as ` : ''}${whyWords(ended, r)}`;

  /** What is said over the charts of a run that did not come to its end, or that could not begin. `r`, what there is of it, or null. */
  const endedSaid = (f, r) => (byHandOf(f) ? `This run was stopped at ${farWords(f, r)}.`
    : `${f.reached > 0 ? `This run stopped at ${farWords(f, r)}: ` : 'The run could not begin: '}${whyWords(f, r)}`);

  // What has been said of a run and put away.
  const putAway = new Set();

  /** What is to be said of a run's grid, as the list under the text has it (rtm-checks.js). What is so at TEND is not said of a run to another time. */
  const ofItsGrid = (r, ran) => {
    const toTend = !(ran.solver.tend > 0 && Number(ran.solver.tend) !== r.model.settings.TEND);
    return (r.model.problems || []).filter((p) => p.ofRun && (toTend || p.unless !== 'tend'));
  };

  /** What is to be known of the run on show before its numbers are used, a sentence each, for paper: what the notices over its tabs say. */
  function cautions() {
    const { result: r, ran } = state;
    if (!r || !ran) return [];
    const f = words(r);
    const { nothing = [], worst = null, filled = null } = r.account || {};
    return [r.ended ? `${endedSaid({ ...ran, ...r.ended }, r)} What is drawn ends there.` : '',
      ...nothing.map((x) => RtmAccount.nothingWords(x, f)), nothing.length ? '' : RtmAccount.sumWords(worst, f),
      RtmAccount.filledWords(filled, f), ...ofItsGrid(r, ran).map((p) => p.ofRun)].filter(Boolean);
  }

  /**
   * WHAT IS SAID OVER THE TABS of the run on show, on those that draw it; and on the Model tab while the text there is the
   * one that was run. Each line of the text it names is a link to it, and none where the text has no such line any more.
   */
  function tellRun() {
    const { ran, result, failed } = state;
    const chart = CHARTS[state.tab];
    const drawn = !!chart && !!chart.ofRun;
    const there = !!result && !!ran && !state.running;
    const stale = there && isStale(ran);
    const own = state.running ? null : ownOf(chart);
    if (drawn && stale) {
      notice('stale', `This is the run of ${asideWhen(ran.at)}, of the text before it was changed.`, { tone: 'warn', buttons: [
        { word: 'Run it as it is now', action: 'rtm:run' }, { word: 'What has changed', action: 'rtm:versionsOfRun' }] });
    } else if (own && own.said && isStale(own.asked)) {
      notice('stale', `${own.said} ${asideWhen(own.asked.at)}, from the text before it was changed.`, { tone: 'warn', buttons: [
        { word: own.again[0], action: own.again[1] }, { word: 'What has changed', action: 'rtm:versionsOfRun' }] });
    } else noNotice('stale');

    const about = { word: 'About this run', action: 'rtm:aboutRun' };
    // One that failed with nothing to show: said of the text it is of, whatever run is on the charts.
    const nothingCame = !!failed && !failed.partial && !state.running && !isStale(failed) && (drawn || state.tab === 'model');
    const ended = there && result.ended && (drawn || (state.tab === 'model' && !stale)) ? result.ended : null;
    if (nothingCame || ended) {
      const f = nothingCame ? failed : { ...ran, ...ended };
      const r = nothingCame ? null : result;
      const steps = f.why && f.why.kind === 'steps' && f.solver ? f.solver.maxSteps * 10 : 0;
      notice('ended', `${endedSaid(f, r)}${r && drawn ? ' What is drawn ends there.' : ''}`, { tone: byHandOf(f) ? 'warn' : 'error', lines: (n) => lineNow(n, f.text),
        buttons: [...(steps && !stale ? [{ word: `Allow ${steps.toLocaleString('en')} steps`, action: 'rtm:moreSteps', value: String(steps) }] : []),
          ...(r && state.runBefore && !stale ? [{ word: 'Show the run before it', action: 'rtm:runBefore' }] : []), ...(r ? [about] : [])] });
    } else noNotice('ended');

    const account = there && (drawn || (state.tab === 'model' && !stale)) ? result.account : null;
    const nothing = account ? account.nothing : [];
    if (nothing.length) {
      const x = nothing[0];
      const more = nothing.length - 1;
      const at = lineNow(x.lines[0].line, ran.text);
      notice('nothing', `${RtmAccount.nothingWords(x, words(result))}${more ? ` So ${more === 1 ? 'was' : 'were'} ${someOf(nothing.slice(1).map((y) => y.species), 4)}.` : ''}`, {
        tone: 'error', lines: (n) => lineNow(n, ran.text),
        buttons: [...(x.lines.length === 1 && at && RtmAccount.stopWith(lineOf(at), x.species, x.most)
          ? [{ word: 'Let the rate stop with it', action: 'rtm:stopWith', value: `${at} ${x.most} ${x.species}` }] : []), about] });
    } else noNotice('nothing');
    // What was made of nothing is why a sum does not close: said once.
    const off = account && !nothing.length ? RtmAccount.sumWords(account.worst, words(result)) : '';
    if (off) {
      notice('sum', off, { tone: 'error', buttons: [...(canCheck(result) && !state.checkBusy && !(state.checkNow && state.checkNow.r === result)
        ? [{ word: 'Check the run', action: 'rtm:checkRun' }] : []), about] });
    } else noNotice('sum');
    // Not a fault of the run: what the model leaves out, and from when it matters.
    const full = account ? RtmAccount.filledWords(account.filled, words(result)) : '';
    if (full && !putAway.has(full)) {
      notice('filled', full, { tone: 'warn', buttons: [...(quantityOf(ROOM) && !(state.tab === 'profile' && state.profileSpecies === ROOM)
        ? [{ word: 'Draw their volume', action: 'rtm:drawRoom' }] : []), about, { word: 'Close', action: 'rtm:putAway', value: full }] });
    } else noNotice('filled');
    const coarse = drawn && there ? ofItsGrid(result, ran).find((p) => !putAway.has(p.ofRun)) : null;
    if (coarse) {
      notice('grid', coarse.ofRun, { tone: 'warn', buttons: [...(stale ? [] : [{ word: 'What would do', action: 'rtm:toGrid', value: coarse.ofRun }]),
        { word: 'Close', action: 'rtm:putAway', value: coarse.ofRun }] });
    } else noNotice('grid');
    $('rtmCheck').disabled = !canCheck(result) || state.running;
    $('rtmRunAboutOpen').disabled = !result;
  }

  /** Whether anything of a run is not to be relied on: what the status line says of it. */
  const accountSaid = (r) => !!(r && r.account && (r.account.nothing.length || RtmAccount.sumWords(r.account.worst, words(r))
    || RtmAccount.filledWords(r.account.filled, words(r))));

  const lineOf = (n) => state.text.split('\n')[n - 1] || '';

  /** The rate on a line made to go to nought with a species, as if typed. */
  function stopWith(said) {
    const [n, most, species] = /^(\d+) (\S+) (.*)$/.exec(said).slice(1);
    const line = Number(n);
    const now = lineOf(line);
    const fixed = RtmAccount.stopWith(now, species, Number(most));
    if (!fixed) { setStatus(`Line ${line} has changed since the run.`, 'warn'); return; }
    let from = 0;
    for (const l of state.text.split('\n').slice(0, line - 1)) from += l.length + 1;
    showTab('model');
    ui.typeOver(from, from + now.length, fixed, { tag: { label: `The change of line ${line}` } });
    goLine(line);
  }

  // The volume of the minerals, as the charts' pickers know it.
  const ROOM = 'vol(minerals)';
  /** The volume of the minerals along the column, on Against distance, as if chosen there. */
  function drawRoom() {
    showTab('profile');
    $('rtmProfileAxis').value = 'fracture';
    $('rtmProfileSpecies').value = ROOM;
    $('rtmProfileSpecies').dispatchEvent(new Event('change', { bubbles: true }));
    $('rtmProfileSpecies').focus();
    tellRun();
  }

  /** What is said of the grid in the list under the text, the keyboard on the first button that would put it right. */
  function toGrid(ofRun) {
    showTab('model');
    const i = state.problems.findIndex((p) => p.ofRun === ofRun);
    if (i < 0) return;
    const b = $('rtmModelNote').querySelector(`.rtm-fix[data-problem="${i}"]`);
    if (b) b.focus(); else if (state.problems[i].line) goLine(state.problems[i].line);
  }

  /** So many steps allowed, in the settings too, and the model run again. */
  function moreSteps(n) {
    state.solver.maxSteps = String(n);
    solverSet();
    run();
  }

  /* ---------------------------------------------------------------------
     About this run
     --------------------------------------------------------------------- */
  /** Where the method or a tolerance of a run is from: the text, the settings column, or neither. */
  const whence = (solver, key, name) => (!solver.from ? '' : { text: `, as ${name} in the text says`, panel: ', given in the settings column' }[solver.from[key]] || ', the page’s own');
  const two = (v) => String(v).padStart(2, '0');
  /** A moment as a report writes it: 2026-12-26 12:08. */
  const moment = (at) => { const d = new Date(at); return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}:${two(d.getMinutes())}`; };
  const pageVersion = () => {
    const b = document.documentElement.dataset.build || '';
    return b ? `${b.slice(0, 4)}-${b.slice(4, 6)}-${b.slice(6, 8)}${b.slice(8) ? ` (${b.slice(8)})` : ''}` : '';
  };

  // What every record begins with: which text it is of, and what made it.
  const textRows = (ran) => [
    ['Model', textTitle(ran.text)],
    ['File', ran.file || state.modelName || fileStem()],
    ['Its text, SHA-256', ran.sum || ''],
    ['Database', RtmDatabases.inText(ran.text) && `${RtmDatabases.inText(ran.text)}: PHREEQC wrote the text with it`],
  ];
  const madeBy = () => ['Made by', `Reactive Transport, https://kvotab.se/rtm.html${pageVersion() ? `, version ${pageVersion()}` : ''}`];
  // And how the equations were solved, where each choice is from.
  const solverRows = (solver) => {
    const other = otherSettings(solver);
    return [
      ['Method', `${methodName(solver)}${whence(solver, 'method', 'METHOD')}`],
      ['Tolerances', `${fmtTol(solver.rtol)} relative${whence(solver, 'rtol', 'RTOL')}; ${fmtTol(solver.atol)} absolute${whence(solver, 'atol', 'ATOL')}`],
      ['Other settings', other.length ? other.map(([name, v]) => `${name}: ${v}`).join('; ') : 'the page’s own'],
    ];
  };

  /**
   * What a run was asked with, as two runs are set against each other (rtm-beside.js): its text, and what the settings column
   * made of the time, the method and the rest. ran, what it was given; m, its model.
   */
  function askedOf({ text, solver }, m) {
    const from = solver.from || {};
    return { text, column: [
      ['Simulated time', words(null, m).time(solver.tend || m.settings.TEND), solver.tend > 0],
      ['Method', methodName(solver), from.method === 'panel'],
      ['Relative tolerance', fmtTol(solver.rtol), from.rtol === 'panel'],
      ['Absolute tolerance', fmtTol(solver.atol), from.atol === 'panel'],
      ...otherSettings(solver).map(([what, value]) => [what, value, true]),
    ] };
  }

  /** How many of the points a run kept are no steps of the solver's but were read between two, in words; '' where none is. */
  function betweenSteps(r) {
    const n = r.between ? r.between.reduce((a, b) => a + b, 0) : 0;
    return n ? `, ${n.toLocaleString('en')} of them read between two steps` : '';
  }

  /**
   * WHICH RUN IT IS AND HOW IT WAS MADE: [[what, value]], in the order a report has them, for the window and for every file
   * saved of the run. r and ran: the run on show and what it was given, or one kept.
   */
  function runRecord(r = state.result, ran = state.ran) {
    if (!r || !ran) return [];
    const m = r.model;
    const { solver } = ran;
    const st = r.stats || {};
    // An explicit method, and FBDF by GMRES, factorise nothing.
    const matrix = !st.ndecomps ? 'no iteration matrix' : st.lu === 'refactor' ? 'sparse LU keeping its pivots' : st.sparse ? 'sparse LU' : 'dense LU';
    const methods = methodSteps(st);
    const f = words(r);
    const account = r.account || { nothing: [], sums: 0, worst: null };
    const off = RtmAccount.sumWords(account.worst, f);
    const checked = state.checkNow && state.checkNow.r === r ? checkVerdict(state.checkNow, r, shownUnit(r)) : null;
    const rows = [
      ...textRows(ran),
      ['Run', `${moment(ran.at)}, in ${ran.ms >= 10 ? (ran.ms / 1000).toFixed(2) : 'under 0.01'} s`],
      madeBy(),
      ['What was solved', `${m.transport ? `${RtmColumn.round(m) ? RtmColumn.what(m, words(r)) : `a column of ${howMany(m.fracture, 'cell')}`}${m.matrix ? ` and ${howMany(m.matrix.n, 'layer')} of rock behind each` : ''}` : 'a batch'}: ${
        m.nspecies} species, ${howMany(m.nreactions, 'reaction')} with a rate, ${m.nequilibria ? `${howMany(m.nequilibria, 'relation')} at equilibrium, ` : ''}${howMany(m.states, 'equation')}`],
      ...(m.transport && m.byCell.length ? [['Its material', RtmColumn.made(m, words(r))]] : []),
      ...(m.transport && !m.shape.plain ? [['Amounts in it and through its ends', m.shape.counted.per]] : []),
      ['Simulated time', `${f.time(r.ended ? r.ended.asked : solver.tend || m.settings.TEND)}, ${solver.tend > 0 ? 'given in the settings column' : 'TEND in the text'}`],
      ...solverRows(solver),
      ['Steps', `${(st.nsteps || 0).toLocaleString('en')} taken${r.ended ? '' : `, ${(st.nfailed || 0).toLocaleString('en')} rejected`}${methods ? `: ${methods}` : ''}; ${r.n.toLocaleString('en')} points kept${betweenSteps(r)}; ${matrix}`],
      ['How it ended', !r.ended ? 'at the time asked for' : byHandOf(r.ended) ? `it was stopped by hand at ${f.time(r.ended.reached)}`
        : `it stopped at ${f.time(r.ended.reached)}: ${whyWords({ ...ran, ...r.ended }, r)}`],
      ...(r.ended && r.ended.error && r.ended.why ? [['The solver’s own words', r.ended.error]] : []),
      ['Used when it had run out', account.nothing.length ? account.nothing.map((x) => RtmAccount.nothingWords(x, f)).join(' ') : 'nothing'],
      ['Balance', off || (account.sums ? `closes: of ${howMany(account.sums, 'sum')} that nothing in the model changes, the furthest off is ${account.worst.name}, by ${
        account.worst.share < 1e-13 ? 'less than 1 in 10¹³' : `${Number((100 * account.worst.share).toPrecision(2))} %`}` : 'there is no sum that the model’s lines all leave as it is')],
      ['Room the minerals take', RtmAccount.roomWords(account.filled, f)],
      ['Checked', checked ? checked.said : 'not solved again more carefully'],
      ...(m.warnings && m.warnings.length ? [['The page warned of', m.warnings.join(' ')]] : []),
    ];
    return rows.filter(([, v]) => v !== '');
  }

  /*
    WHAT A TAB WORKS OUT BY RUNS OF ITS OWN -- a sweep, a fit, the runs of an
    uncertainty, a diagram -- stays there while the text is changed and the
    model is run again. It keeps what it was asked with (askedNow), so that a
    file saved of it says that text and those settings, and never what has
    been written or run since. Its entry in CHARTS has `asked`, which gives

      { asked, said, again: [words, action], textIs, about, rows }

    -- said, how the notice over the tab begins; textIs, what its text is
    called in a file, and about, what its record is; rows(), what the tab has to
    say of it, [[what, value]], or whole, all of it -- or null where the run on
    show is drawn.
  */
  /** The text, the settings and the moment, to go with the answer; solver null where nothing is solved over time; m, the model as it is compiled; and what else the tab has to keep. The sum comes a moment later, into this same object: it is passed on, not copied. */
  function askedNow(text, { solver = null, m = null, ...more } = {}) {
    const asked = { text, of: text, solver, at: Date.now(), file: state.modelName || fileStem(), model: m, ...more };
    sumOf(asked);
    return asked;
  }
  const ownOf = (chart) => (chart && chart.asked ? chart.asked() : null);
  /** What a tab's chart was made from, for a file saved of it: { text, textIs, about, rows }. */
  function madeFrom(chart) {
    const own = ownOf(chart);
    if (!own) {
      const ran = state.ran || state;
      const beside = chart.ofRun ? besideRun() : null;
      return { text: ran.text, textIs: 'the model text the run was made with', about: 'about the run',
        rows: [...(chart.ofRun || chart.asked ? runRecord() : []), ...(beside ? [['Beside it', besideTold(beside)]] : [])] };
    }
    const { asked } = own;
    const tend = !asked.solver ? 0 : asked.solver.tend || (asked.model ? asked.model.settings.TEND : 0);
    return { text: asked.text, textIs: own.textIs, about: own.about, rows: own.whole || [
      ...textRows(asked),
      ['Worked out', moment(asked.at)],
      madeBy(),
      ...timesOf(asked.model, own.rows),
      ...(tend ? [['Simulated time', `${timesOf(asked.model, () => fmtTime(tend))}, ${asked.solver.tend > 0 ? 'given in the settings column' : 'TEND in the text'}`]] : []),
      ...(asked.solver ? solverRows(asked.solver) : []),
    ].filter(([, v]) => v !== '') };
  }

  function renderAboutRun() {
    const rows = runRecord();
    redraw($('rtmRunAboutBody'), rows.length ? [(() => {
      const table = document.createElement('table');
      table.className = 'rtm-facts-table';
      for (const [what, v] of rows) {
        const tr = table.insertRow();
        const th = document.createElement('th');
        th.scope = 'row';
        th.textContent = what;
        tr.append(th);
        tr.insertCell().textContent = v;
      }
      return table;
    })()] : []);
    $('rtmRunAboutNone').hidden = rows.length > 0;
    $('rtmRunAboutCopy').disabled = !rows.length;
    $('rtmRunAboutCheck').hidden = !canCheck(state.result) || !!(state.checkNow && state.checkNow.r === state.result);
  }

  function aboutRun() {
    $('rtmRunAboutSaid').textContent = 'It goes with every file saved of the run.';
    renderAboutRun();
    openWindow('rtmRunAbout');
  }

  async function copyAbout() {
    const said = (await toClipboard(runRecord().map(([what, v]) => `${what}: ${v}`).join('\n'))) ? 'It is on the clipboard.' : 'The browser would not let it onto the clipboard.';
    $('rtmRunAboutSaid').textContent = said;
  }

  /** The SHA-256 of a run's text, worked out once: a file saved of the run says which text it is of. */
  async function sumOf(ran) {
    if (ran.sum || !(window.crypto && crypto.subtle)) return;
    try {
      const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(ran.text)));
      ran.sum = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
    } catch (e) { ignoreFailure('the sum of the run’s text', e); }
  }

  registerActions({
    'rtm:stopWith': (ev, b) => stopWith(b.dataset.value),
    'rtm:moreSteps': (ev, b) => moreSteps(Number(b.dataset.value)),
    'rtm:toGrid': (ev, b) => toGrid(b.dataset.value),
    'rtm:putAway': (ev, b) => { putAway.add(b.dataset.value); tellRun(); },
    'rtm:drawRoom': () => drawRoom(),
    'rtm:aboutRun': () => aboutRun(),
    'rtm:aboutRunCopy': () => { copyAbout(); },
    'rtm:aboutRunCheck': () => { $('rtmRunAbout').close(); checkRun(); },
    'rtm:aboutRunReport': () => { $('rtmRunAbout').close(); ui.openReport(); },
  });

  // What the files after this one use of it, and those before it by ui.name.
  Object.assign(ui, {
    isStale, sameModel, tellRun, cautions, failedWords, accountSaid, runRecord, askedOf, pageVersion, moment, sumOf, askedNow, madeFrom,
  });
}(RtmUI));
