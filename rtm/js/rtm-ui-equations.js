/* ==========================================================================
   RTM.HTML, THE PAGE: THE EQUATIONS OF THE MODEL

   A window with what the solver is given for the text in the page, written
   as a paper has it. What the equations are is worked out in the worker,
   beside the model it compiles, and rtm-equations.js writes them; here is the
   window: its parts, each with its heading, a row of words over them that go
   to each, the lines of the text they come from as links, and all of it on
   the clipboard as LaTeX. The report has them as a part of its own.
   ========================================================================== */
(function (ui) {
  'use strict';

  // What this file uses of the files before it.
  const {
    // rtm-ui-core.js
    $, redraw, state, requestSoon,
    // rtm-ui-panel.js
    openWindow,
    // rtm-ui-text.js
    textTitle, toClipboard,
  } = ui;

  // What was last worked out, and of which text; and the text that the window is of.
  const last = { text: null, parts: [] };
  let shown = null;

  /** The equations of a text, its parts as rtm-equations.js has them. A text that does not compile is refused as any compile of it is. */
  async function equationsOf(text) {
    if (last.text !== text) {
      const { parts } = await requestSoon({ type: 'equations', text });
      Object.assign(last, { text, parts });
    }
    return last.parts;
  }

  function say(text, tone = '') {
    const el = $('rtmEquationsSaid');
    el.textContent = text;
    el.classList.toggle('error', tone === 'error');
  }

  const lineLink = (n) => `<button type="button" class="rtm-line-link" data-on-click="rtm:goLine" data-line="${n}">line ${n}</button>`;
  const idOf = (part) => `rtmEquations-${part.key}`;

  /** The parts in the window, what goes to each of them over the first. */
  function draw(parts) {
    redraw($('rtmEquationsBody'), !parts.length ? '' : `<p class="rtm-eq-parts">${parts.map((p) => `<button type="button" class="rtm-more" data-on-click="rtm:equationsPart" data-part="${p.key}">${p.title}</button>`).join('')}</p>
${parts.map((p) => `<section aria-labelledby="${idOf(p)}"><h3 id="${idOf(p)}" tabindex="-1">${p.title}</h3>\n${RtmEquations.html(p, { line: lineLink })}</section>`).join('\n')}`);
    $('rtmEquationsCopy').disabled = !parts.length;
  }

  async function openEquations() {
    const { text } = state;
    const box = openWindow('rtmEquations');
    if (shown !== text) {
      shown = text;
      draw([]);
      $('rtmEquationsBody').scrollTop = 0;
    }
    say(last.text === text ? '' : 'Working them out…');
    try {
      const parts = await equationsOf(text);
      if (!box.open || shown !== text) return;
      draw(parts);
      say('MathMLElement' in window ? '' : 'This browser does not set equations: copy them as LaTeX.');
    } catch (e) {
      if (box.open && shown === text) say(`They could not be worked out: ${e.message}`, 'error');
    }
  }

  function toPart(key) {
    const head = $(`rtmEquations-${key}`);
    head.scrollIntoView({ block: 'start' });
    head.focus({ preventScroll: true });
  }

  async function copy() {
    const latex = RtmEquations.latex(last.parts, textTitle(shown));
    say((await toClipboard(latex)) ? 'They are on the clipboard, as LaTeX.' : 'The browser would not let them onto the clipboard.');
  }

  registerActions({
    'rtm:equations': () => { openEquations(); },
    'rtm:equationsPart': (ev, b) => toPart(b.dataset.part),
    'rtm:equationsCopy': () => { copy(); },
  });

  // What the files after this one use of it.
  Object.assign(ui, {
    equationsOf,
  });
}(RtmUI));
