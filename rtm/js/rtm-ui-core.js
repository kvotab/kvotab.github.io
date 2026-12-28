/* ==========================================================================
   RTM.HTML, THE PAGE: WHAT EVERY PART OF IT USES

   The page is the rtm-ui files, loaded in this order (rtm.html):

     rtm-ui-core          the state and what is kept of it for the next visit, the
                          worker, the status line and the time axis
     rtm-ui-libs          what is fetched when it is first needed, and what is
                          said where it does not come; and what others have
                          made: what draws the charts, what reads and writes
                          .zip and Excel files
     rtm-ui-solver        the solver's settings: the controls, and as the worker
                          is given them
     rtm-ui-lanes         many runs at once, through several workers, and the Stop
                          that keeps the finished
     rtm-ui-pq            PHREEQC as the page has it: its state, database, worker
     rtm-ui-pqcheck       slips in an input for PHREEQC, listed under it, and
                          what PHREEQC warns of
     rtm-ui-charts        what is drawn and where (the species picker, the runs
                          kept beside, the cells, the units), Against time,
                          Against distance, Gradient
     rtm-ui-composition   the Composition tab
     rtm-ui-diagrams      the Diagrams tab
     rtm-ui-sweeps        the Sweeps tab
     rtm-ui-fit           the Fit tab
     rtm-ui-uncertainty   the Uncertainty tab
     rtm-ui-export        a chart saved as a figure, numbers or a page; the run
                          as CSV and as an HDF5 file
     rtm-ui-panel         the settings column, the tabs, the full window
     rtm-ui-figure        a chart as a picture for a report: SVG, PNG, copied,
                          and the window it is laid out in
     rtm-ui-text          the model text: the examples, the colouring, the texts
                          put aside, what has changed, files
     rtm-ui-gallery       the examples as cards, and the reader's own models
     rtm-ui-new           a model to begin from: a few questions, and its text
     rtm-ui-phreeqc       the PHREEQC tab
     rtm-ui-batch         the Batch tab
     rtm-ui-run           compiling and running; the Jacobian checked and drawn
     rtm-ui-account       what is to be said of the run on show, and how it was made;
                          and what a tab's own runs were asked with
     rtm-ui-equations     the window with the equations of the model, written out
     rtm-ui-report        a report of the model and what came of it, to print, to
                          keep as a PDF or to send
     rtm-ui-kept          what is kept of the work: the text's earlier versions,
                          the last run; and what is said where nothing can be
     rtm-ui-beside        the runs kept to compare with: Keep this run, and the
                          window with their names and what differs between them
     rtm-ui-topics        what the (i) panels say
     rtm-ui-help          the Help tab: its contents, and the box that looks
                          through it
     rtm-ui-edit          the model text's editing aids: Find and Replace, a
                          name changed everywhere, lines commented out, and
                          the keys the page answers to
     rtm-ui-offer         words offered at the cursor while the text is typed
     rtm-ui-problems      what is wrong with the text, and what may be: the list
                          under it, each with its line and what puts it right
     rtm-ui-tune          Try a number: a number of the text on a slider, and
                          the runs that follow it
     rtm-ui-offline       the copy of the page kept for work without a network,
                          a newer version of it, and the page as an app
     rtm-ui-cases         the window that solves problems whose answer is known,
                          and says how far off the page is
     rtm-ui-keeps         the window that lists all that is kept in the
                          browser, and forgets it
     rtm-ui-work          all of that as one file, and out of it again
     rtm-ui               the page started

   None of the chemistry is here: the compiler is rtm-model.js, the solvers are
   facsimile-solver.js and the ode_julia ports, and the work happens in
   rtm-worker.js on a Worker thread. These files keep the state, draw the charts
   and say what happened.

   One global, RtmUI, which these files share and nothing else reads. Each file
   is one function, given RtmUI as `ui`:

     - what it uses of the files before it, it takes from ui by name at its top;
     - what the files after it use of it, it gives ui at its end;
     - what it uses of a file after it, it reads as ui.name where it is used --
       never while the files load, when that name is not there yet;
     - what changes and is read by more than one file is a field of `state`,
       since a name taken from ui is the value it had when the file loaded;
     - its own data-on-* actions it registers itself, at its end.

   rtm/tests/test-ui-files.js checks that the files keep to this. One more
   rule, which test-ui-aids.py's part press is for: a list or a table with
   buttons or fields in it that is drawn again while the page is used is
   written by redraw, a button's own word too; and what moves such things
   when the worker answers, or a timer goes off, goes through afterPress.
   ========================================================================== */
const RtmUI = {};
(function (ui) {
  'use strict';

  const $ = (id) => document.getElementById(id);
  /*
    PLOTLY, each chart's drawing and clearing kept in order. Plotly.react
    can leave work to finish after it returns -- the margins its axes need,
    worked out and the chart drawn again a moment later -- and a chart
    purged in between leaves that work nothing to finish on: a TypeError
    in the console, reading '_redrawFromAutoMarginCount' of undefined, as
    when the last two species ticked on Against time are unticked at once.
    Here a chart's purge waits for its last drawing to finish; asked for
    again while it waits, it is the same purge. A chart drawn again before
    it has come is drawn afresh, by newPlot, which clears it first: whoever
    asked for the purge wanted nothing of the old drawing in the new one --
    a legend laid out for a width the box no longer has.

    The library itself is fetched beside the page: it may come after it, and
    it may not come at all (rtm-ui-libs.js). `there` says whether it has, and
    is asked before anything is drawn or cleared; came(lib) hands it over.

    And what is done to a chart by hand -- a part of it zoomed in on, a curve
    put out by a press on its name, a surface turned -- is in its next
    drawing too (rtm-view.js), whether the chart was cleared in between or
    not, until another model is opened (afresh). While a part of a chart is
    looked at, a button on it gives the whole of it back, as a double click
    on it does.

    A chart is drawn with the formulas in its words as print has them, Ca+2
    with its charge raised (ui.asPrinted, rtm-ui-charts.js). `asked` gives it
    as the page asked for it, its names as the model writes them: what is
    read off a chart, a table's headings and all, is read off that.

    A chart that is wanted somewhere else than on its tab, in a picture or on
    paper, is asked for by takes(draw): what `draw` would put on the page is
    given back, and the page stays as it is. `itself` is the library, for a
    drawing that is not one of the page's charts (rtm-ui-figure.js).
  */
  const Plotly = (() => {
    let P = null;
    // Each chart's last drawing still going, a promise; or the purge waiting on one, a mark of its own.
    const pending = new WeakMap();
    const purgeWaits = (gd) => { const was = pending.get(gd); return !!was && typeof was.then !== 'function'; };
    const drawn = (gd, pr) => {
      if (pr && typeof pr.then === 'function') {
        pending.set(gd, pr);
        const done = () => { if (pending.get(gd) === pr) pending.delete(gd); };
        pr.then(done, done);
      }
      return pr;
    };
    // Of each chart's last drawing: what the page asked for, and of its axes, which of them show a part, the model it is of,
    // and, once it has been cleared, what had been done to it by hand.
    const views = new WeakMap();
    let model = 0;
    // While charts are taken rather than shown: by the element each is for, what would be drawn there; null for one that would be cleared.
    // `asTyped`: with the names in it as the model writes them.
    let taking = null;
    let asTyped = false;
    const byHand = (gd) => {
      const view = views.get(gd);
      if (!view || view.model !== model) return null;
      if (gd._fullLayout) {
        // A curve is known by the name the page gives it, however it is shown.
        const data = gd.data.map((t, i) => ({ visible: t.visible, name: view.asked.data[i].name }));
        view.hand = RtmView.took(view, { data, layout: gd.layout, full: gd._fullLayout });
      }
      return view.hand;
    };
    const offerWhole = (gd) => {
      const on = !!gd._fullLayout && views.has(gd) && views.get(gd).zoomed.size > 0;
      if (on && !gd.querySelector('.rtm-whole')) {
        gd.insertAdjacentHTML('beforeend', '<button type="button" class="rtm-btn secondary small rtm-whole" data-on-click="rtm:whole">Whole chart</button>');
      }
      const button = gd.querySelector('.rtm-whole');
      if (!button) return;
      button.hidden = !on;
      if (on) button.style.right = `${gd._fullLayout._size.r + 6}px`;
    };
    // Plotly's own ways back to the whole, a double click and the house, go by what the first drawing asked of each axis:
    // here by what this one asks.
    const settled = (gd, view) => {
      if (views.get(gd) !== view || !gd._fullLayout) return;
      for (const [a, { range }] of Object.entries(view.own)) {
        const axis = gd._fullLayout[a];
        if (axis) [axis._rangeInitial0, axis._rangeInitial1] = (view.zoomed.has(a) ? range : axis.autorange !== true && axis.range) || [];
      }
      gd.removeAllListeners('plotly_relayout');
      gd.on('plotly_relayout', (said) => { RtmView.heard(views.get(gd), said); offerWhole(gd); });
      offerWhole(gd);
    };
    const draw = (how, gd, data, layout, ...rest) => {
      const { own, zoomed, ...asked } = RtmView.next(byHand(gd), gd.dataset.about, data, layout);
      if (taking) { taking.set(gd, asTyped ? asked : ui.asPrinted(asked, gd)); return Promise.resolve(gd); }
      const view = { own, zoomed, model, asked, hand: null };
      views.set(gd, view);
      const shown = ui.asPrinted(asked, gd);
      // An axis that is to the scale of another no more is put back by Plotly to where it was before it came to be so, wherever
      // it is asked to be now: a Piper diagram's, in the first of the Stiff diagrams drawn after it. So it is not told of that.
      if (!Object.values(shown.layout).some((v) => v && v.scaleanchor)) {
        for (const axis of Object.values(gd._fullLayout || {})) if (axis && axis._inputDomain) delete axis._inputDomain;
      }
      const pr = drawn(gd, P[how](gd, shown.data, shown.layout, ...rest));
      pr.then(() => settled(gd, view));
      return pr;
    };
    const clear = (gd) => { P.purge(gd); offerWhole(gd); return gd; };
    /** Whether a chart's legend stands elsewhere than it is asked to stand by the chart as it is. */
    const astray = (gd) => {
      const { legend, _size: size } = gd._fullLayout || {};
      const el = gd.querySelector('.legend');
      if (!el || !legend || legend.yref === 'container' || legend.yanchor !== 'top' || !(size.h > 0)) return false;
      const at = el.getBoundingClientRect().top - gd.getBoundingClientRect().top;
      return Math.abs(at - (size.t + size.h * (1 - legend.y))) > 2 && at + legend._effHeight < gd._fullLayout.height - 1;
    };
    // A chart fitted to its box. Plotly places the legend before it knows how much of the box the legend leaves the chart, and
    // not again where that is another part than it was, one row of names now for two: it is fitted once more then.
    const fit = (gd) => P.Plots.resize(gd).then(() => (astray(gd) ? P.Plots.resize(gd) : gd));
    return {
      get there() { return !!P; },
      /** Whether what is drawn just now is taken, and not shown: a tab need not be open for that. */
      get taken() { return !!taking; },
      came: (lib) => { P = lib; },
      get version() { return P ? P.version : ''; },
      get Plots() { return { resize: taking ? () => {} : fit }; },
      get itself() { return P; },
      takes(go, typed = false) {
        taking = new Map();
        asTyped = typed;
        try { go(); return taking; } finally { taking = null; asTyped = false; }
      },
      toImage: (...args) => P.toImage(...args),
      react: (gd, ...args) => {
        if (taking || !purgeWaits(gd)) return draw('react', gd, ...args);
        pending.delete(gd);
        return draw('newPlot', gd, ...args);
      },
      newPlot: (gd, ...args) => draw('newPlot', gd, ...args),
      purge: (gd) => {
        if (taking) { taking.set(gd, null); return gd; }
        byHand(gd);
        const pr = pending.get(gd);
        if (!pr) return clear(gd);
        if (purgeWaits(gd)) return gd;
        const wait = {};
        pending.set(gd, wait);
        const go = () => { if (pending.get(gd) === wait) { pending.delete(gd); clear(gd); } };
        pr.then(go, go);
        return gd;
      },
      /** What a chart shows as the page asked for it, { data, layout }, its names as the model writes them; null where it shows nothing. */
      asked: (gd) => (gd && gd.data && gd.data.length && views.has(gd) ? views.get(gd).asked : null),
      /** The axes of a chart that show a part, each with the range the page asks for it, null for all that is drawn. */
      parts: (gd) => (views.has(gd) ? [...views.get(gd).zoomed.keys()].map((a) => [a, views.get(gd).own[a].range]) : []),
      whole(gd) {
        return P.relayout(gd, Object.fromEntries(this.parts(gd).map(([a, range]) => (range ? [`${a}.range`, [...range]] : [`${a}.autorange`, true]))));
      },
      /** What was done by hand to the charts of one model is not done to those of the next. */
      afresh: () => { model++; },
    };
  })();
  /** Text made safe to write into markup, an attribute's value included. */
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  /** "a", "a and b", "a, b and c". */
  const listOf = (xs) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);
  /** "a, b and c", or the first `max` of them and how many more. */
  function someOf(names, max = 10) {
    return names.length <= max ? listOf(names) : `${names.slice(0, max).join(', ')} and ${names.length - max} more`;
  }
  /** "1 water", "1,200 waters": a count with its word. */
  const howMany = (n, word) => `${RtmLook.count(n)} ${word}${n === 1 ? '' : 's'}`;
  /** The type-7 quantile q (0 to 1) of sorted values, as R and NumPy give it: between the two values it falls between. */
  function quantile(sorted, q) {
    const h = (sorted.length - 1) * q;
    const lo = Math.floor(h);
    return lo + 1 < sorted.length ? sorted[lo] + (h - lo) * (sorted[lo + 1] - sorted[lo]) : sorted[lo];
  }

  /* ---------------------------------------------------------------------
     Drawn anew, and nothing taken from under the hands

     A click is what a browser makes of a press and a release on one and the
     same element, and the keyboard is in an element too. A list or a table
     written anew in between takes both away: the button pressed does
     nothing, and what is typed next goes nowhere. It is often the press
     itself, or the Tab key, that has it written, for it leaves the field
     that was typed in. So what has buttons or fields in it is written by
     redraw, which leaves every element in its place that is still called
     for; and what the worker sends waits while a button is down
     (afterPress), as it can move the button as well.
     --------------------------------------------------------------------- */
  let typing = null;           // the field typed in, until what stands in it is taken
  let keyed = null;            // the button pressed last by a key, while the keyboard has gone nowhere else
  let before = null;           // what had the keyboard as the press or the key that is being answered began
  let pressed = 0;             // while a button is down: the timer the wait for it ends by
  const waiting = [];          // what is to be done once it is up
  function pressOver() {
    clearTimeout(pressed);
    pressed = 0;
    for (const go of waiting.splice(0)) go();
  }
  const pressOverIn = (ms) => { clearTimeout(pressed); pressed = setTimeout(pressOver, ms); };
  /** What `go` does, done now; or, with a button down, as soon as it is up. */
  function afterPress(go) { if (pressed) waiting.push(go); else go(); }
  const within = (ev, what) => !!ev.target.closest && !!ev.target.closest(what);
  const HANDS = {
    // A second at the most: a button can be held, and not every release is told.
    pointerdown: (ev) => {
      keyed = null;
      before = document.activeElement;
      if (ev.isPrimary && !ev.button && within(ev, 'button, a, summary, label, input:not([type="range"])')) pressOverIn(1000);
    },
    keydown: (ev) => {
      before = document.activeElement;
      if (ev.key === ' ' && within(ev, 'button, summary, input[type="checkbox"]')) pressOverIn(1000);
    },
    // The click comes with the release; a finger's, a moment after it.
    pointerup: (ev) => { if (pressed) pressOverIn(ev.pointerType === 'mouse' ? 0 : 400); },
    keyup: () => { if (pressed) pressOverIn(0); },
    click: (ev) => {
      if (!ev.detail && ev.target === document.activeElement) keyed = ev.target;
      if (pressed) pressOverIn(0);
    },
    pointercancel: () => { if (pressed) pressOverIn(0); },
    input: (ev) => { typing = ev.target; },
    change: () => { typing = null; },
    // The window left for another is not the field left.
    blur: () => { if (document.activeElement !== typing) typing = null; },
    focus: (ev) => { if (ev.target !== keyed) keyed = null; },
  };
  for (const [type, does] of Object.entries(HANDS)) window.addEventListener(type, does, { capture: true, passive: true });
  // A button that is off while its own work goes on, as Run is, loses the keyboard: it has it back once it is on again.
  new MutationObserver(() => {
    if (keyed && !keyed.disabled && document.activeElement === document.body) keyed.focus({ preventScroll: true });
  }).observe(document.documentElement, { subtree: true, attributes: true, attributeFilter: ['disabled'] });

  /*
    The second press of two in a hurry falls on what the first has brought
    under the pointer: a card of the window it opened, the page behind the
    one it shut, the row below the one it took away. It was not meant for
    that, and is passed over. On the thing pressed first it counts as ever,
    unless that opens and shuts something: what the first press opened stays
    open. Two that a hand makes one after the other are not in a hurry,
    whatever the computer has been told to take for a double click.
  */
  const HURRY = 600;
  const pressable = (at) => (at.closest ? at.closest('label') || at.closest('button, a, summary, input, select, textarea, dialog, [data-on-click]') : null);
  const opens = (on) => !!on && on.matches('[aria-expanded], [popovertarget]');
  let hit = { on: null, at: 0 };   // what the last press that counted was on, and when
  let passing = false;             // whether the press going on is passed over
  const passOver = (ev) => { ev.preventDefault(); ev.stopImmediatePropagation(); };
  window.addEventListener('mousedown', (ev) => {
    const on = pressable(ev.target);
    passing = ev.detail > 1 && ev.timeStamp - hit.at < HURRY && (on !== hit.on || opens(on));
    if (passing) passOver(ev);
    else hit = { on, at: ev.timeStamp };
  }, true);
  for (const type of ['mouseup', 'click', 'dblclick']) {
    // A click by a key, or by the page itself, is none of a press (detail 0).
    window.addEventListener(type, (ev) => { if (passing && ev.detail > 1) passOver(ev); }, true);
  }

  /** What had the keyboard as the press being answered began: a button pressed takes it from there, and in Safari has it not. */
  const keyboardWas = () => before;

  const numbers = new WeakMap();
  let given = 0;
  /**
   * A number of its own for a thing with a row or a card in a list that is known by its place in it: written there as
   * data-of, the row of one is not taken for that of another, come to stand in its place, with the keyboard still on it.
   */
  function ownNumber(thing) {
    if (!numbers.has(thing)) numbers.set(thing, ++given);
    return numbers.get(thing);
  }

  // What is pressed, typed in or looked at for itself; and what makes one of them the one it is, whatever state it is in.
  const USED = 'button, a, summary, input, select, textarea, img, [data-on-click]';
  const calledBy = (el) => [...el.attributes].filter((a) => /^(id|name|type|href|src|data-.+)$/.test(a.name)
    || (a.name === 'value' && /^(checkbox|radio)$/.test(el.type))).map((a) => `${a.name} ${a.value}`).sort().join('\n');
  /** What a node is known by from one drawing to the next: its kind, and the first button or field in it; a box of many (data-rows), its kind. */
  function knownBy(node) {
    const used = !node.matches || node.matches('[data-rows]') ? null : node.matches(USED) ? node : node.querySelector(USED);
    return used ? `${node.nodeName}\n${calledBy(used)}` : node.nodeName;
  }
  /** The children of `was` made what those of `now` are, by as few changes as will do; a button is never made into another. */
  function patch(was, now) {
    const old = [...was.childNodes];
    const names = old.map(knownBy);
    let at = 0;
    for (const n of [...now.childNodes]) {
      const name = knownBy(n);
      // The one with the same button in it, further on it may be; one with none is made of the next, or is new.
      const to = name === names[at] ? at : name === n.nodeName ? -1 : names.indexOf(name, at);
      if (to < 0) { was.insertBefore(n, old[at] || null); continue; }
      while (at < to) old[at++].remove();
      const o = old[at++];
      if (!n.matches) { if (o.data !== n.data) o.data = n.data; continue; }
      for (const a of [...o.attributes]) if (!n.hasAttribute(a.name)) o.removeAttribute(a.name);
      for (const a of n.attributes) if (o.getAttribute(a.name) !== a.value) o.setAttribute(a.name, a.value);
      patch(o, n);
      if (!n.matches('input, select, textarea')) continue;
      if (o.checked !== n.checked) o.checked = n.checked;
      if (o.value !== n.value && o !== typing) o.value = n.value;
    }
    while (at < old.length) old[at++].remove();
  }
  /**
   * A box written anew: with markup, or with a list of elements and texts. A button's own word is written by it too, as
   * redraw(button, [word]): to Safari a button whose word is written again, be it the same word, is not the one pressed.
   */
  function redraw(box, what) {
    let next = document.createDocumentFragment();
    if (typeof what === 'string') {
      const t = document.createElement('template');
      t.innerHTML = what;
      next = t.content;
    } else next.append(...what);
    patch(box, next);
  }

  const STORAGE_KEY = 'kvot-rtm-v1';
  const WORKER_URL = 'rtm/js/rtm-worker-entry.js?v=20261228';
  const DEFAULT_WIDTH = 330;

  /* ---------------------------------------------------------------------
     State

     One object that every file of the page reads. What is written out here
     is what was chosen and what the page has: the choices are kept for the
     next visit (KEPT and KEPT_PARTS below), the text compiled and the run
     are not. A file adds to it, where its own code begins, what it holds
     that other files read or change while the page is used -- the Diagrams
     tab's state.dgResult, the diagram last worked out, which a new text
     takes away.
     --------------------------------------------------------------------- */
  const state = {
    text: typeof RTM_DEFAULT_MODEL === 'string' ? RTM_DEFAULT_MODEL : '',
    // facsimile.html's settings, since the two pages run the same solver, with
    // this page's own defaults: a tighter rtol, and a stalled Newton correction
    // taken (see stagnationTol in solverPayload).
    solver: {
      // An empty method or tolerance is as the text has it, METHOD, RTOL and ATOL, and else the page's own (SOLVER_DEFAULTS).
      method: '', bdf: false, tend: '', rtol: '', atol: '', matrix: 'auto', norm: 'max',
      maxOrder: 5, minOrder: 1, hmax: '0', h0: '0', normControl: false, jacobianMode: 'analytic', kappa: '1e-3',
      maxJacAge: '20', belowTolRun: '5', stagnationTol: '0.5',
      maxSteps: '500000', maxPoints: '4000', nonNegative: true, autoAtol: false, smoothEst: true,
    },
    modelNumber: 0,        // how many models have been put in the page whole: a run asked for is of the one there then
    picked: [],            // species names drawn on the time chart
    // The colours given to species and quantities, [name, number] pairs, and the model they are of (hueNumbers, rtm-ui-charts.js).
    hues: { model: 0, homes: [] },
    cell: 0,               // which cell the time chart is of
    layer: 0,              // 0 the fracture, j the j-th matrix layer behind it
    profileAxis: 'fracture',
    profileLayer: 0,
    gradLayer: 0,
    profileSpecies: '',
    profileTimes: '',      // empty for a spread over the run; else a list
    // The slider's time on Against distance, in the model's unit: null for the Times; and how fast play goes through the run.
    profileAt: null,
    profilePace: '10',
    gradSpecies: '',
    gradScale: 'YlOrRd',
    gradView: 'map',       // the gradient as a map, as contours of it, or as a surface
    gradTMin: '',          // where its log time axis starts: empty for before anything in it begins to move (firstChange)
    // Where each log concentration axis starts (floorOver): empty for the least drawn, or twelve powers of ten below a curve's highest.
    yFrom: '',
    profileYFrom: '',
    gradCFrom: '',
    // The unit a concentration is shown in (CONC_UNITS): empty for the model's own.
    concUnit: '',
    // What time is shown in: '' the model's own unit, s, min, h, d or a another, 'pv' pore volumes (on Against time,
    // Against distance and Gradient; elsewhere the model's own unit).
    timeIn: '',
    // Against time at several cells: the list typed in Cells; empty for the one cell Cell chooses.
    cells: '',
    // Under Against time, where each curve is half-way and what has gone out of the column (breakthrough numbers).
    btc: false,
    every: true,           // every species in numbers, under Against time
    // The list of what to draw on Against time, as tall as its corner was dragged; 0 for its own height.
    seriesHeight: 0,
    toldSevenDays: false,  // that Safari does not keep things for long (rtm-ui-keeps.js): said once
    // The composition tab: what it shows, of which element, in what, as what, along the run or the column, where.
    compView: 'where',
    compBeside: false,     // the water as PHREEQC lists it, with PHREEQC's own numbers beside
    compBudgetOf: '',      // a budget over the run: 'element:Ca' or 'species:X'
    compBudgetBy: 'where', // by where it is held, by each <REACTIONS> line ('lines'), or where an element goes ('flows')
    compBudgetAt: 'column', // by each line: over the whole column, or at a cell (its number)
    compElement: '',
    compIn: 'water',
    compAs: 'percent',
    compAlong: 'time',
    compCell: 0,
    compLayer: 0,
    compTimes: '',
    compTMin: '',
    // The column at the slider's one time, in the model's unit: null for At; and how fast play goes through the run.
    compAt: null,
    compPace: '10',
    // Principal components: of what, and whether an amount is taken as its log.
    compPcaVars: '',
    compPcaLog: true,
    // The runs kept to compare with (Keep this run), in the order they were kept (holdKept, rtm-ui-charts.js), and which of them is
    // drawn beside the run on show, by its key; '' for none.
    keptRuns: [],
    beside: '',
    // Of the choices above, what the page has made itself at a model's first run, for the charts to open on something: { gradSpecies: 'Ca+2' }.
    opensOn: {},
    // The Diagrams tab: whose water, and what is varied over what range; then what is drawn of it.
    dg: {
      cell: 0, at: 'start',
      x: { kind: 'pH', sp: '', from: '2', to: '12', n: '101' },
      y: { kind: '', sp: '', from: '-12', to: '16', n: '41', phases: '' },
      show: 'shares', el: '', in: 'water', q: '', satAt: 0,
    },
    // The Sweeps tab: what is varied over what values, the cell kept; then what is drawn of the runs.
    sw: { what: '', values: '', what2: '', values2: '', cell: 0, show: 'summary', key: '', of: 'end', logT: true },
    // The Fit tab: the numbers fitted and where each starts, and the <DATA> columns left out.
    fit: { params: [], off: [] },
    // The Uncertainty tab: each number drawn and its distribution, how many runs, how drawn, the cell kept; the last fit's
    // correlations where its numbers were taken; then what is drawn of the runs.
    unc: { rows: [], n: '100', scheme: 'lhs', seed: '1', cell: 0, useCorr: true, corr: null, show: 'time', key: '', of: 'end' },
    figure: { ...RtmFigure.CHOICES }, // a chart as a picture: its size, its type and the rest, as last chosen
    // The report: who writes them; the parts ticked or not by hand; and of each model reported on, its title and notes where they were typed.
    report: { author: '', parts: {}, said: [] },
    tab: 'time',
    syntax: true,          // colour the model text in the editor
    lineNumbers: true,     // the line numbers beside the model text
    offers: true,          // words offered as the model text is typed
    findCase: false,       // Find in the model text: capitals count
    findWord: false,       // and only what is not part of a longer word
    modelName: null,       // the name Save… offers: what the text was saved under, or opened from; null, its title's (fileStem)
    sideWidth: null,
    footHeight: null,      // the run's area, as tall as its top edge was dragged; null, as its buttons and status need
    sections: {},
    compiled: null,        // the summary from the worker
    compileError: null,
    problems: [],          // what is wrong with the text, or may be: { line, said, tone, fixes } (rtm-ui-problems.js)
    compiledText: null,    // the text that summary, or that error, is of: the tests wait for it to be the text in the box
    mostEquations: 0,      // of how many equations the reader has said to build a model all the same (rtm:fix, checkSize)
    result: null,          // { t, states, n, width, model, stats }
    runBefore: null,       // the last whole run of the text, where one that ended before its time has taken its place: as showRun takes it
    running: false,
    ran: null,             // the solver options and text the last run was given
    verify: null,
    storedStamp: null,
    storedEdited: null,
    textNote: null,        // what the status line adds the next time the text is compiled, and the tone it is said in: null, as all is well
    textNoteTone: null,
    runMs: null,           // how long the last whole run of this model took, drawing and all, in milliseconds
  };

  /*
    THE TABS AND THE CHARTS, each given here by the part of the page that
    draws it, so that what shows a tab, saves a chart or fits the charts to
    the window again reads one list.

    TABS, by a tab's name (data-tab in rtm.html): `show`, what showing it
    draws -- given the charts cleared to be drawn afresh (showTab) -- and
    `plots: false` where it has no chart to fit to the window afterwards. A
    tab with nothing to draw is still named, since a visit opens on the tab
    the last one ended on only where the page has that tab.

    CHARTS, by the name a chart's Export menu gives it (data-pane): `plot`,
    the element it is drawn in, and `draw`, what draws it there; `note`, the
    element that says what it shows; `name`, what a page saved of it is called;
    `file`, the parts of its files' names, whatever it is saved as: the tab, and
    what is drawn there, after what `of` says it is of where that is not the
    model; `table`, its numbers for CSV and Excel, { head, rows }, where it has
    any, and `text`, what it lists as text; `ofRun`, that it is of the run on
    show, a kept run beside it, and there is nothing to save before one; `asked`,
    what it was made with
    where the tab makes runs of its own (madeFrom, rtm-ui-account.js); `ended`,
    how the run that it is of ended, where that is another than the one on show,
    or may be;
    `ofBatch`, that it is of a batch through PHREEQC, whose own input goes
    under it.
  */
  const TABS = Object.create(null);
  const CHARTS = Object.create(null);

  /** How fast play goes through a run (runPlayer): the whole run in so many seconds, or a stored point a frame. */
  const PLAY_PACES = ['5', '10', '30', 'points'];

  /** The solver settings as the page ships them, before a visit's own are read over them, SOLVER_UNSET; and what they come to where the text says nothing either: the (i) panels quote these as the defaults. */
  const SOLVER_UNSET = Object.freeze({ ...state.solver });
  const SOLVER_DEFAULTS = Object.freeze({ ...SOLVER_UNSET, method: 'ndf', rtol: '1e-6', atol: '1e-20' });

  /*
    AFTER ALL OF IT WAS FORGOTTEN (rtm-ui-keeps.js, rtm-store.js) the page writes nothing until something is done in it:
    closed at once, it leaves nothing in the browser. `touched` is settled then; and at once at any other visit.
  */
  let untouched = RtmStore.forgotten;
  const touched = new Promise((resolve) => {
    if (!untouched) { resolve(); return; }
    const now = () => { untouched = false; resolve(); };
    for (const kind of ['pointerdown', 'keydown', 'drop']) window.addEventListener(kind, now, { capture: true, once: true });
  });

  /** A cheap, stable fingerprint. Not a checksum: only equality. */
  function stampOf(text) {
    const s = String(text);
    let h = 5381;
    for (let i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0;
    return `${s.length.toString(36)}-${h.toString(36)}`;
  }

  /*
    KEPT TWICE, for the next visit and for this tab. The page is often open in
    two tabs, a model in each. The next visit begins with what the last of
    them left (localStorage, which all tabs share); a tab loaded again goes
    on with its own (sessionStorage), whatever another has written since.
    Each writing says which life of the page wrote it, and when: a tab's own
    is passed over only where the last writing was by the same life and is
    the later -- as where the reader, or a test, has cleared the shared one,
    which clears both. Where the browser has no room for the shared one, the
    tab's own says that it stands alone.
  */
  const life = Math.random().toString(36).slice(2);
  const readKept = (store, key) => {
    try {
      const v = JSON.parse(store().getItem(key) || 'null');
      return v && typeof v === 'object' ? v : null;
    } catch (e) { return null; }
  };
  const lifeBefore = (readKept(() => sessionStorage, STORAGE_KEY) || {}).life || '';
  /** What was kept under a key, for this tab; null where there is none. */
  function keptFor(key) {
    const last = readKept(() => localStorage, key);
    const own = readKept(() => sessionStorage, key);
    if (!last) return own && own.alone ? own : null;
    return own && (last.life !== own.life || own.keptAt > last.keptAt) ? own : last;
  }
  /** Kept under a key from now on: whether the next visit has it, or why not. After all of it was forgotten, as soon as something is done. */
  function keepAs(key, value) {
    if (untouched) { touched.then(() => keepAs(key, value)); return null; }
    const entry = { ...value, life, keptAt: Date.now() };
    let why = null;
    try { localStorage.setItem(key, JSON.stringify(entry)); } catch (e) { why = e; }
    try { sessionStorage.setItem(key, JSON.stringify(why ? { ...entry, alone: true } : entry)); } catch (e) { /* the shared one is there, or it is said below */ }
    return why;
  }

  /*
    WHAT IS KEPT BETWEEN VISITS (STORAGE_KEY). KEPT names each
    field of state that is one value, with what a stored value must be for
    it to be taken: one that is not leaves the page's own. KEPT_PARTS are the
    fields that are more than one value, each taking what it can of what was
    stored. A field is kept from one visit to the next by being named here.
  */
  const isText = (v) => typeof v === 'string';
  const isFlag = (v) => typeof v === 'boolean';
  const isCount = (v) => Number.isInteger(v) && v >= 0;
  const isTimeOrNone = (v) => v === null || Number.isFinite(v);
  const among = (...values) => (v) => values.includes(v);
  const KEPT = {
    text: (v) => isText(v) && v.trim() !== '',
    cell: (v) => Number.isFinite(v) || v === 'left' || v === 'right',
    tab: isText,
    syntax: isFlag,
    lineNumbers: isFlag,
    offers: isFlag,
    findCase: isFlag,
    findWord: isFlag,
    modelName: (v) => isText(v) && v !== '',
    sideWidth: Number.isFinite,
    footHeight: (v) => Number.isFinite(v) && v > 0,
    layer: Number.isFinite,
    profileAxis: among('matrix', 'fracture'),
    profileLayer: Number.isFinite,
    gradLayer: Number.isFinite,
    profileSpecies: isText,
    profileTimes: isText,
    profileAt: isTimeOrNone,
    profilePace: (v) => PLAY_PACES.includes(v),
    gradSpecies: isText,
    gradScale: isText,
    gradView: among('map', 'contour', 'surface'),
    gradTMin: isText,
    yFrom: isText,
    profileYFrom: isText,
    gradCFrom: isText,
    concUnit: (v) => isText(v) && (v === '' || !!ui.CONC_UNITS[v]),
    timeIn: (v) => v === '' || v === 'pv' || SHOW_UNITS.some(([sym]) => sym === v),
    cells: isText,
    btc: isFlag,
    every: isFlag,
    seriesHeight: (v) => Number.isFinite(v) && v >= 0,
    toldSevenDays: isFlag,
    compView: among('where', 'listing', 'budget', 'fronts', 'piper', 'durov', 'schoeller', 'stiff', 'ussl', 'wilcox', 'pca'),
    compBeside: isFlag,
    compBudgetOf: isText,
    compBudgetBy: among('where', 'lines', 'flows'),
    compBudgetAt: (v) => v === 'column' || Number.isInteger(v),
    compElement: isText,
    compIn: among('water', 'all'),
    compAs: among('percent', 'amount'),
    compAlong: among('time', 'distance'),
    compCell: isCount,
    compLayer: isCount,
    compTimes: isText,
    compTMin: isText,
    compPcaVars: isText,
    compPcaLog: isFlag,
    compAt: isTimeOrNone,
    compPace: (v) => PLAY_PACES.includes(v),
    beside: isText,
  };
  const KEPT_PARTS = {
    solver: (v, s) => {
      if (!v || typeof v !== 'object') return;
      for (const [key, own] of Object.entries(state.solver)) if (typeof v[key] === typeof own) state.solver[key] = v[key];
      // Kept before a text could give them: the page's own, which nobody had chosen, are none.
      if (!s.solverUnset) for (const key of ['method', 'rtol', 'atol']) if (state.solver[key] === SOLVER_DEFAULTS[key]) state.solver[key] = '';
    },
    picked: (v) => { if (Array.isArray(v)) state.picked = v.filter((x) => typeof x === 'string'); },
    // (Of the text they are kept with, which is the model a visit begins with.)
    hues: (v) => {
      if (v && Array.isArray(v.homes)) state.hues.homes = v.homes.filter((x) => Array.isArray(x) && isText(x[0]) && isCount(x[1]) && x[1] < 10);
    },
    sections: (v) => { if (v && typeof v === 'object') state.sections = Object.fromEntries(Object.entries(v).filter(([, open]) => isFlag(open))); },
    opensOn: (v) => { for (const key of ['profileSpecies', 'gradSpecies']) if (v && isText(v[key])) state.opensOn[key] = v[key]; },
    dg: (v) => {
      if (!v || typeof v !== 'object') return;
      const d = state.dg;
      if (isCount(v.cell)) d.cell = v.cell;
      if (v.at === 'start' || v.at === 'end') d.at = v.at;
      for (const key of ['x', 'y']) {
        const ax = v[key];
        if (!ax || typeof ax !== 'object') continue;
        if (['pH', 'pe', 'Eh', 'la', 'ratio', 'tot', ...(key === 'y' ? ['', 'pHheld', 'sat'] : [])].includes(ax.kind)) d[key].kind = ax.kind;
        for (const f of ['sp', 'from', 'to', 'n']) if (isText(ax[f])) d[key][f] = ax[f];
      }
      if (v.y && isText(v.y.phases)) d.y.phases = v.y.phases;
      if (isCount(v.satAt)) d.satAt = v.satAt;
      for (const f of ['show', 'el', 'q']) if (isText(v[f])) d[f] = v[f];
      if (v.in === 'water' || v.in === 'all') d.in = v.in;
    },
    sw: (v) => {
      if (!v || typeof v !== 'object') return;
      for (const f of ['what', 'values', 'what2', 'values2', 'show', 'key']) if (isText(v[f])) state.sw[f] = v[f];
      if (isCount(v.cell)) state.sw.cell = v.cell;
      if (['end', 'max', 'min'].includes(v.of)) state.sw.of = v.of;
      if (isFlag(v.logT)) state.sw.logT = v.logT;
    },
    fit: (v) => {
      if (!v || typeof v !== 'object') return;
      if (Array.isArray(v.params)) {
        state.fit.params = v.params.filter((x) => x && isText(x.what) && isText(x.start))
          .slice(0, 4).map((x) => ({ what: x.what, start: x.start }));
      }
      if (Array.isArray(v.off)) state.fit.off = v.off.filter((x) => typeof x === 'string');
    },
    unc: (v) => {
      if (!v || typeof v !== 'object') return;
      const u = state.unc;
      if (Array.isArray(v.rows)) {
        u.rows = v.rows.filter((r) => r && isText(r.what) && ui.UN_FAMILIES[r.family]).slice(0, 8)
          .map((r) => ({ what: r.what, family: r.family, a: String(r.a ?? ''), b: String(r.b ?? ''), c: String(r.c ?? '') }));
      }
      for (const f of ['n', 'seed', 'key']) if (isText(v[f])) u[f] = v[f];
      if (['lhs', 'sobol', 'random'].includes(v.scheme)) u.scheme = v.scheme;
      if (['time', 'profile', 'spread', 'matters', 'indices'].includes(v.show)) u.show = v.show;
      if (['end', 'max', 'min'].includes(v.of)) u.of = v.of;
      if (isCount(v.cell)) u.cell = v.cell;
      if (isFlag(v.useCorr)) u.useCorr = v.useCorr;
      if (v.corr && Array.isArray(v.corr.whats) && v.corr.whats.every(isText) && Array.isArray(v.corr.m)
        && v.corr.m.every((row) => Array.isArray(row) && row.every((x) => x === null || isText(x) || Number.isFinite(x)))) u.corr = v.corr;
    },
    figure: (v) => { state.figure = RtmFigure.chosen(v); },
    report: (v) => {
      if (!v || typeof v !== 'object') return;
      if (isText(v.author)) state.report.author = v.author;
      for (const [key, on] of Object.entries(v.parts || {})) if (isFlag(on)) state.report.parts[key] = on;
      if (Array.isArray(v.said)) state.report.said = v.said.filter((s) => s && isText(s.of) && isText(s.title) && isText(s.notes)).slice(0, 12);
    },
  };

  // What the "from" of a log time axis held in a state stored without `fromsBlank`: the page's own number, not one typed.
  const LOG_FROM_WAS = '1e-6';

  const saveState = () => { if (!afresh) ui.keptSaid(keepAs(STORAGE_KEY, stateNow())); };
  /** All that is kept under it, as it is now. */
  function stateNow() {
    const kept = {};
    for (const key of [...Object.keys(KEPT), ...Object.keys(KEPT_PARTS)]) kept[key] = state[key];
    return {
      ...kept,
      // Which built-in model this text was written against, and whether the
      // reader had changed it. Without both, a stored text shadows a built-in
      // model that has moved on and no amount of reloading shifts it -- it is
      // in localStorage, not the cache. See migrateStoredText.
      modelStamp: stampOf(RTM_DEFAULT_MODEL),
      textEdited: state.text !== RTM_DEFAULT_MODEL,
      // A "from" of a log time axis may be blank (LOG_FROM_WAS); so may the method and the tolerances (KEPT_PARTS.solver).
      fromsBlank: true,
      solverUnset: true,
    };
  }

  /** What is kept for the next start cut down to the text: the settings, one of which the page may not be able to start with, let go. */
  let afresh = false;         // the page is about to be loaded again on the text alone: nothing more is written
  function keepTextOnly() {
    afresh = true;
    let text = state.text;
    try { const s = keptFor(STORAGE_KEY); if (s && typeof s.text === 'string') text = s.text; } catch (e) { /* the text in the page, then */ }
    keepAs(STORAGE_KEY, { text, modelStamp: stampOf(RTM_DEFAULT_MODEL), textEdited: text !== RTM_DEFAULT_MODEL });
  }

  /*
    ANOTHER START FOR THIS TAB: what the page is to find as it is loaded again, in the place of what is kept of it now --
    the work out of a file (rtm-ui-work.js) -- and what was there before put back in its turn. From either on nothing else
    is written: what the page has in hand is not what is to be there.
  */
  const BOXES = [() => localStorage, () => sessionStorage];
  /** What lies under these keys, letter by letter, for keysBack. */
  const keysNow = (keys) => BOXES.map((box) => Object.fromEntries(keys.map((key) => { try { return [key, box().getItem(key)]; } catch (e) { return [key, null]; } })));
  function keysBack(was) {
    afresh = true;
    BOXES.forEach((box, i) => {
      for (const [key, value] of Object.entries(was[i])) {
        try { if (value === null) box().removeItem(key); else box().setItem(key, value); } catch (e) { /* a browser that has let go of it meanwhile */ }
      }
    });
  }
  /**
   * `kept`, [key, value] as keepAs takes them, of a life of the page by the name `of`: what that kept, a run or a batch, is
   * this tab's own the next time; and `plain`, [key, text], what all tabs share. It throws where there is no room for them,
   * and everything is as it was.
   */
  function startWith(of, kept, plain) {
    const was = keysNow([...kept, ...plain].map(([key]) => key));
    try {
      for (const [key, value] of kept) {
        const entry = JSON.stringify({ ...value, life: of, keptAt: Date.now() });
        localStorage.setItem(key, entry);
        // (Without room for its own the tab takes the shared one; an older one of its own would go before that.)
        try { sessionStorage.setItem(key, entry); } catch (e) { sessionStorage.removeItem(key); }
      }
      for (const [key, text] of plain) localStorage.setItem(key, text);
    } catch (e) {
      keysBack(was);
      afresh = false;
      throw e;
    }
    afresh = true;
  }

  function loadState() {
    try {
      const s = keptFor(STORAGE_KEY);
      if (!s) return;
      for (const [key, taken] of Object.entries(KEPT)) if (taken(s[key])) state[key] = s[key];
      for (const [key, take] of Object.entries(KEPT_PARTS)) take(s[key], s);
      if (!s.fromsBlank) for (const key of ['gradTMin', 'compTMin']) if (state[key] === LOG_FROM_WAS) state[key] = '';
      state.storedStamp = typeof s.modelStamp === 'string' ? s.modelStamp : null;
      state.storedEdited = typeof s.textEdited === 'boolean' ? s.textEdited : null;
    } catch (e) { /* what cannot be taken is left: the page's own stands */ }
  }

  /**
   * Bring a stored text forward when the built-in model has changed.
   *
   * Whether the reader edited it cannot be worked out here -- a stored text
   * that differs from today's built-in differs either because they changed it
   * or because the built-in did, and afterwards the two look the same -- so it
   * is recorded at save time. A state stored before that was recorded is asked
   * the question anyway, which errs towards keeping the reader's text.
   */
  function migrateStoredText() {
    if (state.storedStamp === stampOf(RTM_DEFAULT_MODEL)) return;
    if (state.text === RTM_DEFAULT_MODEL) return;
    const edited = state.storedEdited === null ? true : state.storedEdited;
    if (edited) {
      state.textNote = 'Note: the built-in model has been updated since the text on the Model tab '
        + 'was saved, and that text is what you are looking at — it is kept in this browser and a '
        + 'reload does not touch it. "Reset to the built-in model" takes the new one.';
      return;
    }
    state.text = RTM_DEFAULT_MODEL;
    state.textNote = 'The built-in model has been updated, and this is the new one.';
  }

  /* ---------------------------------------------------------------------
     The worker, or the page itself
     --------------------------------------------------------------------- */
  let worker = null;
  let workerKind = 'none';       // 'worker' | 'inline'
  let workerSolvers = null;
  let answers = 0;               // how many times this worker has answered: none, and it has not come up
  let neverUp = 0;               // how many in a row have not
  let nextId = 1;
  const pending = new Map();
  /*
    A page opened straight off the disk cannot start a Worker: the browser will
    not let a file:// document load a file:// script as one. Everything then
    runs on the page's own thread, which works -- the solvers are all here as
    ordinary scripts, the ported ones included -- but the page cannot repaint
    until the run is over, so Stop does nothing and the progress bar cannot
    move. Serving the folder is the fix, and is worth saying rather than
    leaving someone to wonder why the page went quiet.
  */
  const INLINE_NOTE = 'There is no background worker here, so a run holds the page until it '
    + 'finishes: the progress bar cannot move and Stop cannot be heard.';
  const SERVE_NOTE = location.protocol === 'file:'
    ? ' A page opened from the disk cannot start one. Serving this folder — '
      + '"python3 resources/tests/serve.py 8000" in it, then the address it prints — gives you a '
      + 'background worker, a live progress bar and a Stop that works.'
    : '';

  function ensureWorker() {
    if (worker || workerKind === 'inline') return;
    if (typeof Worker === 'undefined') { workerKind = 'inline'; return; }
    try {
      const w = new Worker(WORKER_URL);
      worker = w;
      workerKind = 'worker';
      answers = 0;
      w.onmessage = (ev) => { answers += 1; neverUp = 0; receive(ev.data); };
      w.onerror = (ev) => { ev.preventDefault(); broke(w, ev.message); };
      w.onmessageerror = () => broke(w, 'what it sent could not be read');
      askCapabilities();
    } catch (e) {
      worker = null;
      workerKind = 'inline';
    }
  }

  /*
    A WORKER THAT BREAKS DOWN. What waits on it would wait for good, and the
    page with it: Run off, the bar standing still. So each question it had
    in hand is settled. One that is quickly done is asked again, once, of a
    new worker. A run, a sweep and the like, which may be what broke it, are
    told that it has: the next Run starts a worker of its own. One that never
    came up -- its scripts could not be fetched -- is started once more, and
    where that does not come up either, the page, which has the same scripts,
    does the work itself until there is a network again.
  */
  const LONG = new Set(['run', 'sweep', 'fit', 'each', 'check', 'diagram', 'verify']);
  function broke(w, why) {
    if (w !== worker) return;
    const up = answers > 0;
    if (!up) neverUp += 1;
    letGo();
    const left = [...pending.values()];
    pending.clear();
    if (neverUp > 1) {
      workerKind = 'inline';
      setStatus(`The background worker does not start. ${INLINE_NOTE}`, 'warn');
    }
    for (const entry of left) {
      if (!up || (!entry.again && !LONG.has(entry.message.type))) {
        entry.again = up;
        send(entry);
      } else {
        const what = why ? String(why).replace(/^Uncaught (Error: )?/, '') : '';
        entry.reject(Object.assign(new Error(`the background worker broke down in the middle of it${what ? ` (${what})` : ''}. A new one is started for the next.`),
          { broke: true, cause: what }));
      }
    }
  }
  window.addEventListener('online', () => { if (neverUp > 1) { neverUp = 0; workerKind = 'none'; } });

  /** The worker stopped, whatever it is doing. One stopped may still say that it failed: nobody listens. */
  function letGo() {
    if (!worker) return;
    worker.onmessage = null;
    worker.onmessageerror = null;
    worker.onerror = (ev) => ev.preventDefault();
    worker.terminate();
    worker = null;
    workerKind = 'none';
  }

  function askCapabilities() {
    request({ type: 'capabilities' }).then((reply) => {
      workerSolvers = reply.solvers || null;
    }).catch(() => { workerSolvers = null; });
  }

  function receive(msg) {
    const entry = pending.get(msg.id);
    if (!entry) return;
    if (msg.type === 'progress' || msg.type === 'kept') { if (entry.onProgress) entry.onProgress(msg); return; }
    afterPress(() => {
      // Stopped while it waited: nobody asks for it any more.
      if (!pending.delete(msg.id)) return;
      if (msg.type === 'error') entry.reject(Object.assign(new Error(msg.error), msg));
      else entry.resolve(msg);
    });
  }

  function request(message, onProgress) {
    return new Promise((resolve, reject) => { send({ message, onProgress, resolve, reject, again: false }); });
  }

  /** A question that is soon answered, and waited for: where the worker is in the middle of something long, the page answers it itself. */
  function requestSoon(message) {
    const here = [...pending.values()].some((e) => LONG.has(e.message.type));
    return new Promise((resolve, reject) => { send({ message, resolve, reject, again: false, here }); });
  }

  /** A question put to the worker, or to the page where there is none. */
  function send(entry) {
    ensureWorker();
    const id = nextId++;
    const full = { ...entry.message, equations: state.mostEquations, id };
    pending.set(id, entry);
    if (worker && !entry.here) {
      try { worker.postMessage(full); } catch (e) { pending.delete(id); entry.reject(e); }
      return;
    }
    // Inline: the same handler, called directly. It replies synchronously,
    // so the promise settles before this returns.
    try {
      self.handleRtmMessage(full, (reply) => receive(reply));
    } catch (e) {
      pending.delete(id);
      entry.reject(e);
    }
  }

  /**
   * A question to the worker about run r. The worker keeps the last runs it
   * was sent under their keys (message.runKey) and says so -- missing -- when
   * it no longer has the one asked about, having made a run since or been
   * started again: the question is then put again with the run itself, and
   * with the text it was made with where `text` gives one.
   */
  async function askAboutRun(r, message, onProgress, text) {
    // (What tells how far it has come has been asked for by a button, and is waited for there.)
    const over = onProgress ? () => {} : expected();
    try {
      let reply = await request(message, onProgress);
      if (reply.missing) {
        reply = await request({ ...message, ...(text === undefined ? {} : { text }),
          t: Float64Array.from(r.t), states: Float64Array.from(r.states), n: r.n, width: r.width, between: r.between }, onProgress);
      }
      return reply;
    } finally { over(); }
  }
  /** What the charts have asked of a run and has not come yet: a promise each, kept when the one who asked has had the answer. */
  const coming = new Set();
  function expected() {
    let over;
    const one = new Promise((done) => { over = done; });
    coming.add(one);
    return () => { coming.delete(one); setTimeout(over, 0); };
  }
  /** Waits for all that the charts have asked for by now; whether there was anything. */
  async function answersCome() {
    if (!coming.size) return false;
    await Promise.all(coming);
    return true;
  }

  /**
   * Why this method cannot be run here, or null.
   *
   * The ported solvers used to be refused whenever there was no worker. They
   * are loaded on the page as ordinary scripts and run perfectly well there,
   * so what that refusal actually did was stop anyone who had opened the file
   * from disk from using them at all. It is a warning now, not a refusal --
   * see inlineWarning.
   */
  function methodRefusal(method) {
    ensureWorker();
    if (worker && workerSolvers && !workerSolvers.includes(method)) {
      return `The background worker does not have ${method}. That usually means the browser is `
        + 'holding an older copy of it; reload the page, with a hard reload if that does not do it.';
    }
    if ((/^julia_/.test(method) || method === 'auto') && typeof FacsimileOdeJulia === 'undefined') {
      return `${method} is not loaded on this page. Reload it, with a hard reload if that does `
        + 'not do it.';
    }
    // Equilibria held throughout the run are algebraic equations, which the
    // NDF solves and Auto hands to it at once; the others take no mass matrix.
    const m = state.compiled;
    if (m && m.heldEquilibria && method !== 'ndf' && method !== 'auto') {
      return 'EQUILIBRATE = always holds the equilibria as algebraic equations, which only the NDF '
        + 'solves (Auto hands such a model to it). Choose NDF, with or without its BDF formulas, or '
        + 'give the equilibria a kf and EQUILIBRATE = 1 to run them as fast pairs.';
    }
    return null;
  }

  /** Whether the page does the work itself, there being no worker: a run then holds it until it ends. */
  const worksInline = () => workerKind === 'inline';

  /** What to say before a run that will hold the page, or ''. */
  function inlineWarning() {
    if (workerKind !== 'inline') return '';
    return ` ${INLINE_NOTE}${SERVE_NOTE}`;
  }

  // What a press of Stop stops: the long ones, and what is worked out for a diagram that is drawn.
  const STOPPED = new Set([...LONG, 'diagramBounds', 'diagramLadder', 'diagramCouples']);
  /**
   * The worker ended in the middle of its work, by Stop. What it was at never hears of it: whoever stops it sets that
   * right. What only waited for its turn -- a text to compile, the pH for a chart -- is asked of the next worker; but a
   * text to compile not where that is what is stopped (`compiling`).
   */
  function endWorker(compiling) {
    if (!worker) return;
    const left = [...pending.values()].filter(({ message: { type } }) => !STOPPED.has(type) && !(compiling && type === 'compile'));
    letGo();
    pending.clear();
    left.forEach(send);
  }

  /** Let the browser paint before something that will block it. A tab out of sight paints nothing, and is not waited for. */
  function repaint() {
    return new Promise((done) => {
      requestAnimationFrame(() => requestAnimationFrame(done));
      setTimeout(done, document.hidden ? 0 : 500);
    });
  }

  /** A script brought in when it is first needed; `integrity`, the hash of the one file it may be. */
  function loadScript(src, integrity) {
    return new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = src;
      if (integrity) { s.integrity = integrity; s.crossOrigin = 'anonymous'; }
      s.onload = () => resolve();
      s.onerror = () => reject(new Error(`${src.split('?')[0]} could not be loaded`));
      document.head.appendChild(s);
    });
  }

  /** The example the picker stands on, or the model of the reader's own: its id there and its name; null where on none. */
  function picked() {
    const sel = $('rtmExample');
    return sel && sel.value ? { id: sel.value, name: sel.selectedOptions[0].textContent } : null;
  }

  /**
   * What everything that is saved is of, as each file's name begins (rtm-names.js): the file that was opened, the example or
   * the reader's own model, by the name Save… offers for it; else the title of the text.
   */
  const fileStem = () => RtmNames.stem(state.modelName, ui.modelAbout(state.text).title);
  /** The name of a file without what it ends in: what it is of, then `parts`, the tab it is saved from and what is drawn there, and `last`. */
  const fileName = (parts = [], of = fileStem(), last = '') => RtmNames.file(of, parts, last);

  /** The (i) panels written again: called wherever what they quote of the page changes. */
  const infoRefresh = () => { if (typeof KvotInfo !== 'undefined') afterPress(() => KvotInfo.refresh()); };

  /* ---------------------------------------------------------------------
     Status and progress
     --------------------------------------------------------------------- */
  function setStatus(text, tone) {
    const el = $('rtmStatus');
    el.textContent = text;
    // The box is a fixed height and scrolls; a new message starts at its
    // beginning rather than wherever the last one had been scrolled to.
    el.scrollTop = 0;
    el.className = 'rtm-status'
      + (tone === 'error' ? ' error' : tone === 'warn' ? ' warn' : tone === 'ok' ? ' ok' : '');
  }

  /*
    NOTICES, the lines under the tabs: what is to be seen until it is over,
    whichever tab is open and whatever the status line says meanwhile -- no
    charts yet, a browser that keeps nothing, a newer version of the page.
    One for each `key`: said again, it is written anew in its place.
  */
  const notices = new Map();
  /**
   * A notice: `said`, its words; `buttons`, [{ word, action, value }], an action of the page's each; `shut`, whether it can be
   * put away; `lines`, where it names lines of a model text, which line of the text in the page each is now, for a link to it.
   */
  function notice(key, said, { buttons = [], tone = '', shut = false, lines = null } = {}) {
    const was = notices.get(key);
    // The same again: nothing under the pointer is written anew.
    if (was && was.said === said && was.tone === tone && JSON.stringify(was.buttons) === JSON.stringify(buttons)) { was.lines = lines; return; }
    notices.set(key, { said, buttons, tone, shut, lines });
    drawNotices();
  }
  /** That notice over. */
  function noNotice(key) { if (notices.delete(key)) drawNotices(); }
  function drawNotices() {
    afterPress(() => {
      const button = ({ word, action, value }, key) => `<button type="button" class="rtm-more" data-on-click="${esc(action)}" data-notice="${esc(key)}"${
        value === undefined ? '' : ` data-value="${esc(value)}"`}>${esc(word)}</button>`;
      redraw($('rtmNotices'), [...notices].map(([key, { said, buttons, tone, shut }]) => `<p class="rtm-notice${tone ? ` ${tone}` : ''}">${esc(said)}${
        buttons.map((b) => ` ${button(b, key)}`).join('')}${shut ? ` ${button({ word: 'Close', action: 'rtm:noNotice' }, key)}` : ''}</p>`).join(''));
      // rtm-ui-run.js: "line 12" a link to it, where the text in the page still has it.
      [...notices.values()].forEach(({ lines }, i) => { if (lines) ui.linkLines($('rtmNotices').children[i], lines); });
    });
  }

  let busySince = 0;
  /** How long the work whose bar is on has gone on, in milliseconds; 0 where there is none. */
  const busyFor = () => (busySince ? Date.now() - busySince : 0);

  function setProgress(frac) {
    const bar = $('rtmProgress');
    titleProgress(frac);
    busySince = frac === null ? 0 : busySince || Date.now();
    if (frac === null) { bar.hidden = true; return; }
    bar.hidden = false;
    $('rtmProgressFill').style.width = `${Math.max(1.5, Math.min(100, frac * 100))}%`;
  }

  /*
    THE BROWSER'S OWN TAB, while the bar is on: its title says how far the
    work has come -- "43 % · Reactive Transport" -- so that a long run, a
    sweep, a fit or a batch can be left for another tab or another window
    and still be followed. Where the work ends while the page is out of
    sight, the title says how it ended, Done, Failed or Stopped, until the
    page is looked at again; where it ends in sight the title is the page's
    own again at once, the status line having said it. How it ended is read
    off the status line a moment after the bar goes, since the line is
    written before the bar is taken away by some of the page's parts and
    after it by others.
  */
  const PAGE_TITLE = document.title;
  let titleBusy = false;
  let titleTimer = null;
  function titleProgress(frac) {
    clearTimeout(titleTimer);
    if (frac !== null) {
      titleBusy = true;
      document.title = `${Math.round(Math.max(0, Math.min(1, frac)) * 100)} % · ${PAGE_TITLE}`;
      return;
    }
    if (!titleBusy) return;
    titleBusy = false;
    if (!document.hidden) { document.title = PAGE_TITLE; return; }
    titleTimer = setTimeout(() => {
      if (titleBusy) return;
      const line = $('rtmStatus');
      const how = line.classList.contains('error') ? 'Failed' : /^Stopped/.test(line.textContent) ? 'Stopped' : 'Done';
      document.title = document.hidden ? `${how} · ${PAGE_TITLE}` : PAGE_TITLE;
    }, 60);
  }
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && !titleBusy) { clearTimeout(titleTimer); document.title = PAGE_TITLE; }
  });

  /*
    THE UNIT A TIME IS WRITTEN IN is that of the model it is a time of, and
    the page has times of several: of the run on show; of the text, which may
    have been given another unit since that run; of a run that goes on, and of
    a sweep or a fit, each of a text of its own. Asked with nothing said, it
    is the run's on show, and the text's where there is no run. What is
    written of another model is written by timesOf(m, ...), and what is said
    of the text -- its facts, the solver's settings -- with textUnit.
  */
  let timesModel = null;
  /** What `write` gives, every time in it in the unit of model m; of no model, as where nothing is said. */
  function timesOf(m, write) {
    const was = timesModel;
    timesModel = m;
    try { return write(); } finally { timesModel = was; }
  }
  /** A model's own time unit, and what one of them is in seconds: seconds of a model that says nothing, and before there is one. */
  function timeUnit(m = timesModel || (state.result ? state.result.model : state.compiled)) {
    /*
      A clock that is no time (CLOCK = reaction added (mmol)): its unit, one
      to each of the model's own, its words what an axis is titled, and no
      ladder of times to climb. `plural` is how the unit is said after "a
      number of".
    */
    if (m && m.clock) {
      return { name: m.clock.unit || 'unit', symbol: m.clock.unit, seconds: 1, clock: m.clock.label,
        plural: m.clock.unit || 'units on its clock' };
    }
    const u = (m && m.timeUnit) || { name: 'second', symbol: 's', seconds: 1 };
    return { ...u, plural: `${u.name}s` };
  }
  /** The unit of the text in the page; while it does not compile, that of the run on show. */
  const textUnit = () => timeUnit(state.compiled || undefined);

  /**
   * What the text's <DATA> has measured, its times in the unit of what is
   * drawn: values typed after a run are set beside it, and the text may have
   * been given another unit in between.
   */
  function dataNow() {
    const data = (state.compiled && state.compiled.data) || [];
    const per = textUnit().seconds / timeUnit().seconds;
    if (per === 1) return data;
    return data.map((tab) => ({ ...tab, ...(Number.isFinite(tab.at) ? { at: tab.at * per } : {}),
      rows: tab.kind === 'time' ? tab.rows.map(([t, ...row]) => [t * per, ...row]) : tab.rows }));
  }

  /**
   * A time in the model's own unit, written for a person: in the unit Time in
   * shows, where one is chosen.
   *
   * Else scaled up the ladder when that reads better -- 5000 s is 1.39 h -- but
   * never below the model's own unit: a model written in years has nothing to
   * say about seconds, and "3.16e7 s" where the reader wrote 1 would answer a
   * question nobody asked.
   */
  /** A time's number for a person: to three figures, those from a thousand to a million written out -- 1890, not 1.89e+3. */
  const fmtTimeNumber = (v) => {
    const r = Number(v.toPrecision(3));
    return Math.abs(r) >= 1e3 && Math.abs(r) < 1e6 ? String(r) : v.toPrecision(3);
  };

  const fmtTime = (t) => {
    const clock = timeUnit();
    // A clock that is no time: the number in its own unit, never scaled up a ladder of times.
    if (clock.clock) return `${fmtTimeNumber(t)}${clock.symbol ? ` ${clock.symbol}` : ''}`;
    const st = shownTime();
    if (st.fixed) return `${fmtTimeNumber(t * st.per)} ${st.sym}`;
    const u = timeUnit();
    const s = t * u.seconds;
    const ladder = [[1, 's'], [60, 'min'], [3600, 'h'], [86400, 'd'], [365.25 * 86400, 'a']];
    let pick = Math.max(0, ladder.findIndex(([sec]) => sec === u.seconds));
    while (pick + 1 < ladder.length && Math.abs(s) >= ladder[pick + 1][0]) pick++;
    return `${fmtTimeNumber(s / ladder[pick][0])} ${ladder[pick][1]}`;
  };

  /** A number for a person: as written when it is short, to four figures when it is not. */
  const fmtNumber = (v) => {
    if (!Number.isFinite(v)) return String(v);
    if (String(v).length <= 8) return String(v);
    return Math.abs(v) >= 1e-3 && Math.abs(v) < 1e6 ? String(Number(v.toPrecision(4))) : v.toExponential(3);
  };

  /** A number as a table writes it: four figures. */
  const fit4 = (v) => (Math.abs(v) >= 1e-3 && Math.abs(v) < 1e5 ? String(Number(v.toPrecision(4))) : v.toExponential(3));

  /** A pe, or the range of pe over the cells: [lowest, highest]. */
  const fmtPe = ([lo, hi]) => (Math.abs(hi - lo) < 5e-3 ? lo.toFixed(2) : `${lo.toFixed(2)} to ${hi.toFixed(2)}`);
  // A potential, from volts, in millivolts: one, or the range over the cells.
  const fmtMv = ([lo, hi]) => (Math.abs(hi - lo) < 5e-5 ? `${(lo * 1e3).toFixed(1)} mV`
    : `${(lo * 1e3).toFixed(1)} to ${(hi * 1e3).toFixed(1)} mV`);

  /*
    Times may be written with a unit, because a model whose TEND is in years is
    painful to talk to in seconds. The units are the ones fmtTime prints back,
    so what is typed and what appears in the legend agree.
  */
  const TIME_UNITS = { s: 1, min: 60, h: 3600, d: 86400, a: 365.25 * 86400, y: 365.25 * 86400 };

  /**
   * "0, 1 h, 30 d, 500 y, 2 PV" -> times in the model's own unit, plus whatever could not be read.
   *
   * A unit is glued to its number first, so that a space between the two does
   * not split them, and a bare list of numbers still separates on spaces. With
   * a decimal comma it is 0,5 h; 1 h.
   * PV is pore volumes, where the water flows. A bare number is read on the
   * time axis ax (timeAxis) where there is one -- in the unit Time in shows,
   * or in pore volumes -- and in the model's own unit where there is none.
   */
  function parseTimes(text, ax = null) {
    const glued = String(text).replace(/(\d)\s+(s|min|h|d|a|y|pv)\b/gi, '$1$2');
    const times = [];
    const bad = [];
    const own = timeUnit().seconds;
    const tw = poreTime();
    const { words, why } = RtmNotation.listed(glued);
    if (why) return { times, bad: [String(text).trim()], why };
    for (const tok of words) {
      const m = /^([0-9]*\.?[0-9]+(?:[eE][-+]?[0-9]+)?)(s|min|h|d|a|y|pv)?$/i.exec(tok);
      if (!m) { bad.push(tok); continue; }
      const unit = m[2] ? m[2].toLowerCase() : '';
      if (unit === 'pv') {
        if (tw > 0) times.push(Number(m[1]) * tw);
        else bad.push(tok);
        continue;
      }
      if (!unit && ax) { times.push(Number(m[1]) / ax.per); continue; }
      // A bare number is in the model's own unit; a suffixed one is converted
      // into it, so "500 a" means the same thing whatever the model counts in.
      times.push((Number(m[1]) * (unit ? TIME_UNITS[unit] : own)) / own);
    }
    return { times, bad };
  }

  /**
   * What a box for one number holds, as Number reads it, with a decimal comma (0,5) and print's minus sign taken as they are
   * meant. A comma before three digits may as well stand for thousands (1,250): that is read as no number, and said to be none.
   */
  function typedNumber(text) {
    const t = String(text).trim().replace(/\u2212/g, '-');
    if (/^[-+]?[1-9]\d{0,2},\d{3}$/.test(t)) return NaN;
    return Number(t.replace(/^([-+]?\d*),(\d+(?:[eE][-+]?\d+)?)$/, '$1.$2'));
  }

  /** The stored point nearest a wanted time; the run is stored thinned. */
  function nearestIndex(t, want) {
    let best = 0;
    let gap = Infinity;
    for (let i = 0; i < t.length; i++) {
      const d = Math.abs(t[i] - want);
      if (d < gap) { gap = d; best = i; }
    }
    return best;
  }

  /*
    TIME IN, on Against time, Against distance and Gradient: one choice for
    the three of how a time is shown -- in the model's own unit, as it comes;
    in another of seconds to years; or, where the water flows, in the pore
    volumes that have flowed into the column, t/t_w, t_w the time the water
    takes to cross it: TRAVEL_TIME, or LENGTH over the pore-water speed
    |VELOCITY|/POROSITY. The flow is one number for the whole run, so a pore
    volume is a fixed length of time, and every axis is the model's time
    scaled: ax.per, what a time of the model is multiplied by to be on it.
    The model and its run are as they are; only the showing changes. A run
    kept beside counts in its own pore volumes: two runs at different speeds
    line up.
  */
  const SHOW_UNITS = [['s', 'seconds', 1], ['min', 'minutes', 60], ['h', 'hours', 3600], ['d', 'days', 86400],
    ['a', 'years', 365.25 * 86400]];
  /**
   * The time unit times are shown in, on every tab and wherever the page writes
   * one: { fixed, per, sym } -- the unit Time in has chosen, or the model's own
   * where none is, or where pore volumes are, which only the three charts with
   * Time in are drawn in. per is what a time of the model is multiplied by.
   */
  function shownTime() {
    const own = timeUnit();
    // A clock that is no time is shown in its own unit alone.
    if (own.clock) return { fixed: false, per: 1, sym: own.symbol };
    const want = SHOW_UNITS.find(([sym]) => sym === state.timeIn && sym !== own.symbol);
    return want ? { fixed: true, per: own.seconds / want[2], sym: want[0] } : { fixed: false, per: 1, sym: own.symbol };
  }
  /** What an axis of times is titled: time in the unit shown, or what a clock that is no time counts (CLOCK). */
  const timeTitle = () => timeUnit().clock || `time (${shownTime().sym})`;
  /** A time of the model as it is shown; anything not a number as it is. */
  const showT = (t) => (Number.isFinite(t) ? t * shownTime().per : t);
  /**
   * A number typed on one time axis -- { per } -- written on another, to six figures and no more of them than it takes: so
   * 4 years, 1.2623e+8 seconds, are 4 years again and not 3.99999.
   */
  const turnTime = (v, from, to) => {
    const exact = (v / from.per) * to.per;
    const x = [1, 2, 3, 4, 5, 6].map((figures) => Number(exact.toPrecision(figures))).find((y) => Math.abs(y - exact) <= 5e-6 * Math.abs(exact));
    return x !== 0 && (Math.abs(x) < 1e-3 || Math.abs(x) >= 1e6) ? x.toExponential() : String(x);
  };
  /** The bare numbers of a list of times written on another axis; those with a unit as they were typed. */
  const turnBareTimes = (text, from, to) => String(text).replace(
    /(^|[\s,;])([0-9]*\.?[0-9]+(?:[eE][-+]?[0-9]+)?)(?!\s*(?:s|min|h|d|a|y|pv)\b)(?=$|[\s,;])/gi,
    (all, lead, num) => `${lead}${turnTime(Number(num), from, to)}`);
  /** A pore volume of run r -- the time its water takes to cross the column, in its model's unit -- or 0 where it does not flow. */
  function poreTime(r = state.result) {
    const m = r ? r.model : state.compiled;
    return m && m.transport && m.travelTime > 0 ? m.travelTime : 0;
  }
  /**
   * The time axis run r is shown on: { pv, fixed, tw, per, sym, title, why } -- pv whether in pore volumes, fixed whether
   * in a unit chosen (pore volumes or a time unit not the model's), tw a pore volume (0 where the water does not flow),
   * per what a time of the model is multiplied by to be on the axis, sym what a number on it is in, why the note's words
   * where pore volumes are chosen and r has none.
   */
  function timeAxis(r = state.result) {
    const tw = poreTime(r);
    // A clock that is no time: titled with what it counts, as the model's CLOCK says it.
    const own = timeUnit();
    if (own.clock) return { pv: false, fixed: false, tw, per: 1, sym: own.symbol, title: own.clock, why: '' };
    if (state.timeIn === 'pv' && tw > 0) return { pv: true, fixed: true, tw, per: 1 / tw, sym: 'PV', title: 'pore volumes', why: '' };
    const m = r ? r.model : state.compiled;
    const st = shownTime();
    return { pv: false, fixed: st.fixed, tw, per: st.per, sym: st.sym, title: `time (${st.sym})`,
      why: state.timeIn === 'pv' && m ? `time in ${timeUnit().plural}: ${m.transport ? 'the water does not flow' : 'a batch has no pore volumes'}` : '' };
  }
  /** Run r's stored times on the axis: its own, or scaled, kept with the run. */
  function axisTimes(r, ax) {
    if (ax.per === 1) return r.t;
    if (!r.axisT || r.axisT.per !== ax.per) r.axisT = { per: ax.per, x: Float64Array.from(r.t, (t) => t * ax.per) };
    return r.axisT.x;
  }
  /** A time of the run, in the model's unit, for a person on the axis: 1.25 PV, 3.50 h, or as fmtTime writes it. */
  const fmtOnAxis = (ax, t) => (ax.fixed ? `${fmtTimeNumber(t * ax.per)} ${ax.sym}` : fmtTime(t));
  /** A number on the axis -- a "from" -- for a person. */
  const fmtAxisNumber = (ax, v) => (ax.fixed ? `${Number(v.toPrecision(3))} ${ax.sym}` : fmtTime(v));

  // The Time in selects, on Against time, Against distance and Gradient, as one: what the run on show can be shown in.
  const TIME_SELECTS = ['rtmTimeInTime', 'rtmTimeInProfile', 'rtmTimeInGrad'];
  function renderTimeIn() {
    const r = state.result || (state.compiled ? { model: state.compiled } : null);
    const flows = poreTime(r) > 0;
    // Every time unit, the model's own said so; pore volumes only where the water flows.
    const u = timeUnit();
    const own = u.symbol;
    // A clock that is no time is shown in nothing else: the one choice, its words.
    const html = u.clock ? `<option value="">${esc(u.clock)}</option>`
      : SHOW_UNITS.map(([sym, name]) => `<option value="${sym}">${name}${sym === own ? ' (the model’s)' : ''}</option>`).join('')
        + (flows ? '<option value="pv">pore volumes</option>' : '');
    const ax = timeAxis(r);
    for (const id of TIME_SELECTS) {
      const sel = $(id);
      if (!sel) continue;
      sel.innerHTML = html;
      sel.value = u.clock ? '' : ax.pv ? 'pv' : ax.sym;
      sel.disabled = !!u.clock;
    }
    // A "from" is read on the axis.
    $('rtmTMinUnit').textContent = ax.sym;
    $('rtmGradTMinUnit').textContent = ax.sym;
  }
  /*
    What was typed on one time axis, put on the other, so that the picture
    stays as it was: each "from", and each bare number of the Times; a time
    with its unit means the same on either and stays as typed.
  */
  function retypeTimes(from, to) {
    for (const id of ['rtmTMin', 'rtmGradTMin']) {
      const el = $(id);
      const v = typedNumber(el.value);
      if (el.value.trim() && Number.isFinite(v)) el.value = turnTime(v, from, to);
    }
    state.gradTMin = $('rtmGradTMin').value;
    const times = $('rtmProfileTimes');
    times.value = turnBareTimes(times.value, from, to);
    state.profileTimes = times.value;
  }
  /** Composition's "from" and Times, in the unit shown, put in another: pore volumes are not among them. */
  function retypeShown(from, to) {
    const v = typedNumber(state.compTMin);
    if (String(state.compTMin).trim() && Number.isFinite(v)) state.compTMin = turnTime(v, from, to);
    state.compTimes = turnBareTimes(state.compTimes, from, to);
    $('rtmCompTMin').value = state.compTMin;
    $('rtmCompTimes').value = state.compTimes;
  }

  registerActions({ 'rtm:noNotice': (ev, el) => noNotice(el.dataset.notice) });

  // What the files after this one use of it.
  Object.assign(ui, {
    $, Plotly, esc, listOf, someOf, howMany, quantile, afterPress, redraw, keyboardWas, ownNumber, DEFAULT_WIDTH, state, TABS, CHARTS, PLAY_PACES, SOLVER_UNSET, SOLVER_DEFAULTS, WORKER_URL,
    life, lifeBefore, touched, keptFor, keepAs, stampOf, saveState, stateNow, keysNow, keysBack, startWith, keepTextOnly, loadState, migrateStoredText, request, requestSoon, askAboutRun, answersCome, methodRefusal, worksInline, inlineWarning, endWorker,
    repaint, loadScript, picked, fileStem, fileName, infoRefresh, setStatus, notice, noNotice, busyFor, setProgress, timesOf, timeUnit, textUnit, dataNow, fmtTime, fmtNumber, fit4,
    fmtPe, fmtMv, parseTimes, typedNumber, nearestIndex, SHOW_UNITS, shownTime, timeTitle, showT, poreTime, timeAxis, axisTimes,
    fmtOnAxis, fmtAxisNumber, renderTimeIn, retypeTimes, retypeShown,
  });
}(RtmUI));
