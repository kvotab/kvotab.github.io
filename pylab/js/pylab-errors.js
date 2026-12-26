/* ==========================================================================
   PYLAB.HTML: ERRORS EXPLAINED

   After an error in the Command Window stands Explain: pressed, a box opens
   under it with what the error means, the variables of its line as they were
   then, what usually brings it about and what to do (the texts are the
   engine's: plab/errorhelp.py). In the Editor the line where the program
   stopped is marked, with the message at its end, until the line is changed
   or a command is run.

   PL.errors = {
       toggle(app, n, link)   the box of error n under its link, or away
       box(app, x)            the box for what the engine says of an error
       stopped(app, m)        the line marked in the Editor, if it has the file
       clear(app)             no line marked any more
   }
   ========================================================================== */
(function (root) {
  'use strict';
  const PL = root.PL || (root.PL = {});
  const U = PL.util;
  const el = U.el;

  /* A text whose code stands between backticks. */
  const said = (text) => text.split('`').map((s, i) => (i % 2 ? el('code', null, s) : s));

  async function toggle(app, n, link) {
    const had = link._explained;
    if (had && had.isConnected) { had.remove(); link._explained = null; link.setAttribute('aria-expanded', 'false'); return; }
    let x = null;
    try { x = await PL.engine.call('explain_error', n); } catch (e) { x = null; }
    if (link._explained && link._explained.isConnected) return;
    if (!x) { U.toast('What there was to say of that error is no longer kept.'); return; }
    const b = box(app, x);
    link._explained = b;
    link.setAttribute('aria-expanded', 'true');
    (link.closest('.o-explain') || link).after(b);
    b.addEventListener('keydown', (ev) => { if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); toggle(app, n, link); link.focus(); } });
    // (all of it in view where there is room for it, else from its beginning)
    const view = link.closest('.pl-bs-pane') || app.cmd.el, r = b.getBoundingClientRect(), v = view.getBoundingClientRect();
    if (r.bottom > v.bottom) view.scrollTop += Math.min(r.bottom - v.bottom + 8, r.top - v.top - 4);
    b.focus({ preventScroll: true });
  }

  function box(app, x) {
    const list = (title, items) => (items.length ? [el('h4', null, title), el('ul', null, items.map((s) => el('li', null, said(s))))] : []);
    const see = x.see.flatMap((name, i) => [i ? ', ' : '', el('a', { href: '#', class: 'pl-helplink', onclick: (ev) => { ev.preventDefault(); app.openHelp(name, U.byKeys()); } }, name)]);
    const vars = x.vars.length ? el('div', { class: 'pl-tablebox' }, el('table', { class: 'pl-list' },
      el('caption', null, x.line && x.name ? `Line ${x.line} of ${x.name}: its variables, as they were then` : 'The variables of that line, as they were then'),
      el('thead', null, el('tr', null, ['Name', 'Size', 'Class', 'Value'].map((t) => el('th', { scope: 'col' }, t)))),
      el('tbody', null, x.vars.map((v) => el('tr', null, el('th', { scope: 'row' }, v.name), el('td', null, v.size), el('td', null, v.class), el('td', { class: 'v' }, v.value)))))) : '';
    return el('div', { class: 'pl-explain', role: 'group', tabindex: '-1', 'aria-label': `Explanation: ${x.message.split('\n')[0]}`, translate: 'yes' },
      x.what ? el('p', null, said(x.what)) : '',
      x.found.length ? el('p', { class: 'found' }, x.found.flatMap((s, i) => [i ? el('br') : '', ...said(s)])) : '',
      vars,
      list('What usually brings it about', x.why),
      list('What to do', x.do),
      x.internal ? details(x) : '',
      see.length ? el('p', { class: 'see' }, 'Help: ', see) : '');
  }

  /* A fault of PyLAB's own: all that a report of it needs, to be copied. */
  function details(x) {
    const e = PL.app && PL.app.versions;
    const text = [`PyLAB ${document.documentElement.dataset.build || ''}${e ? `, Python ${e.python}, NumPy ${e.numpy}, SciPy ${e.scipy}` : ''}`, navigator.userAgent, `Line: ${x.source}`,
      ...x.vars.map((v) => `  ${v.name}: ${v.size} ${v.class}`), '', x.internal].join('\n');
    const copy = el('button', { class: 'pl-btn', type: 'button' }, 'Copy the details');
    copy.addEventListener('click', () => { navigator.clipboard.writeText(text).then(() => U.toast('Copied.'), () => U.toast('The browser did not let it be copied: select the text below.')); });
    return el('details', null, el('summary', null, 'Details'), copy, el('pre', { translate: 'no' }, text));
  }

  function stopped(app, m) {
    if (!m.path || !m.line) return;
    const doc = app.docs.find((d) => d.kind === 'file' && d.key === m.path);
    // (the lines of a text changed since it was saved are not those that ran)
    if (doc && !doc.dirty) doc.editor.setFault(m.line, m.message.split('\n')[0]);
  }

  function clear(app) { for (const d of app.docs) if (d.editor && d.editor.fault) d.editor.setFault(0); }

  PL.errors = { toggle, box, stopped, clear };
})(window);
