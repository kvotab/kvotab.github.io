/* ==========================================================================
   distributions.html: THE DISTRIBUTIONS AS CODE, ON THE PAGE

   A window with the set as a Python script, or each distribution as
   Kompartment writes it (code.js makes both), to copy or to save. It
   follows the distributions while it is open: a Monte Carlo that is still
   being drawn comes in when it is.
   ========================================================================== */

import { pythonText, kompartmentText } from './code.js';
import { download } from './format.js';
import { el, copyText } from './dom.js';

export function setupCode(app) {
  const $ = (id) => document.getElementById(id);
  const box = $('dsCode');
  const kind = () => (document.querySelector('input[name="dsCodeKind"]:checked') || {}).value || 'python';
  let script = '';

  const list = (letters) => (letters.length < 2 ? letters.join('') : `${letters.slice(0, -1).join(', ')} and ${letters[letters.length - 1]}`);

  function render() {
    if (!box.open) return;
    const { items, left, pending } = app.codeItems();
    const python = kind() === 'python';
    $('dsCodeText').hidden = !python;
    $('dsCodeTable').hidden = python;
    $('dsCodeTable').parentElement.hidden = python;
    $('dsCodeSave').hidden = !python;
    const notes = [];
    if (python) {
      notes.push('A script for NumPy and SciPy: each distribution under its letter, with pdf, cdf, sf, ppf, isf, mean, std and rvs.');
      if (items.some((it) => it.mc)) notes.push('A Monte Carlo distribution is drawn there anew, with random numbers of NumPy’s own.');
      script = pythonText(items, { left });
      if ($('dsCodeText').textContent !== script) $('dsCodeText').textContent = script;
    } else {
      notes.push('What the PDF column of a Kompartment data workbook takes, for each distribution that Kompartment has.');
      const rows = items.map((it) => ({ it, got: kompartmentText(it) }));
      script = rows.filter((r) => r.got.text).map((r) => `${r.it.letter}\t${r.it.title}\t${r.got.text}`).join('\n');
      $('dsCodeTable').replaceChildren(...rows.map(({ it, got }) => el('tr', {},
        el('th', { scope: 'row', class: 'text' }, el('b', { text: it.letter }), ` ${it.title}`),
        got.text ? el('td', { class: 'text' }, el('code', { text: got.text })) : el('td', { class: 'text dim', text: `${got.why}.` }),
        el('td', {}, got.text ? el('button', { type: 'button', class: 'ds-btn small secondary', 'data-on-click': 'ds:codeCopyOne', 'data-text': got.text, 'aria-label': `Copy ${it.letter}`, text: 'Copy' }) : null))));
    }
    if (left.length) notes.push(`${list(left)} ${left.length > 1 ? 'have errors and are' : 'has an error and is'} left out.`);
    if (pending.length) notes.push(`${list(pending)} ${pending.length > 1 ? 'are' : 'is'} still being drawn.`);
    $('dsCodeNote').textContent = notes.join(' ');
    $('dsCodeCopy').disabled = !script;
  }

  let saidTimer = null;
  async function copy(text, what) {
    const said = $('dsCodeSaid');
    try { await copyText(text); said.textContent = what; } catch (e) { said.textContent = 'The browser did not let the page copy; select the text and copy it by hand.'; }
    clearTimeout(saidTimer);
    saidTimer = setTimeout(() => { said.textContent = ''; }, 4000);
  }

  registerActions({
    'ds:code': () => { box.showModal(); $('dsCodeSaid').textContent = ''; render(); $('dsCodeText').scrollTop = 0; },
    'ds:codeKind': render,
    'ds:codeCopy': () => copy(script, kind() === 'python' ? 'The script is copied.' : 'Copied, a line for each distribution.'),
    'ds:codeCopyOne': (ev, b) => copy(b.dataset.text, 'Copied.'),
    'ds:codeSave': () => download(app.fileName('distributions.py'), script, 'text/x-python;charset=utf-8'),
    'ds:dialogClose': (ev, b) => b.closest('dialog').close(),
  });
  /* a press beside the window shuts it */
  for (const d of document.querySelectorAll('dialog.ds-dialog')) {
    d.addEventListener('pointerdown', (ev) => {
      if (ev.target !== d) return;
      const r = d.getBoundingClientRect();
      if (ev.clientX < r.left || ev.clientX > r.right || ev.clientY < r.top || ev.clientY > r.bottom) d.close();
    });
  }
  return { render };
}
