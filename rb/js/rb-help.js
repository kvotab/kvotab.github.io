/* ==========================================================================
   HELP

   The page's help (#rbHelpText in rb.html), a part for each subject, in a
   panel at the window's right side, over the page and not in its way: the
   tree and the chart stay as they are, and work under it. The ? at the files
   bar's right end opens it at its start, and an (i) at the part it is about.
   A list of the parts stands first, a search finds the lines that have some
   words, and at the foot are the version and a way to report a problem.
   Escape, the × and the ? close it.
   ========================================================================== */

'use strict';   // see the script manifest in rb.html for why

/** What was pressed to open the help, which has the keyboard again when it is closed. */
let _helpFrom = null;

/** The keys named in a part of the page as they are called on this computer: data-mac has a Mac's name for one. */
function nameKeys(root) {
  if (MAC_KEYS) for (const key of root.querySelectorAll('[data-mac]')) key.textContent = key.dataset.mac;
}

/** The help panel, made the first time it is opened. */
function helpPanel() {
  let panel = document.getElementById('rbHelpPanel');
  if (panel) return panel;
  panel = _el('aside', 'rb-help');
  panel.id = 'rbHelpPanel';
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-label', 'Help');
  panel.hidden = true;

  const head = _el('div', 'rb-help-head');
  const field = _el('input', 'rb-help-search');
  field.type = 'search';
  field.placeholder = 'Search the help';
  field.setAttribute('aria-label', 'Search the help');
  field.autocomplete = 'off';
  field.spellcheck = false;
  field.addEventListener('input', () => searchHelp(field.value));
  const close = _el('button', 'rb-help-close', '×');
  close.type = 'button';
  close.setAttribute('aria-label', 'Close the help');
  close.addEventListener('click', () => closeHelp(true));
  head.append(_el('h3', '', 'Help'), field, close);

  // The page's own text (rb.html): nothing of a file's is in it
  const body = _el('div', 'rb-help-body');
  body.tabIndex = 0;
  const text = document.getElementById('rbHelpText').content.cloneNode(true);
  for (const other of text.querySelectorAll(window.KVOT_VSCODE_BUILD ? '.rb-site-only' : '.rb-vscode-only')) other.remove();
  nameKeys(text);
  const parts = _el('nav', 'rb-help-parts');
  parts.setAttribute('aria-label', 'The parts of the help');
  for (const topic of text.querySelectorAll('.help-topic')) {
    const heading = topic.querySelector('h4');
    const go = _el('button', '', heading.textContent);
    go.type = 'button';
    go.addEventListener('click', () => { showHelpTopic(topic.dataset.topic); });
    parts.append(go);
    // (where the keyboard goes with the reader who chose it from the list)
    heading.tabIndex = -1;
  }
  const none = _el('p', 'rb-help-none');
  none.setAttribute('role', 'status');
  none.hidden = true;

  const foot = _el('div', 'rb-help-foot');
  const report = _el('button', 'rb-btn', 'Report a problem');
  report.type = 'button';
  report.addEventListener('click', () => { openMessages(); });
  foot.append(report);
  if (!window.KVOT_VSCODE_BUILD) {
    const privacy = _el('a', '', 'Privacy');
    privacy.href = './privacy.html';
    foot.append(privacy);
  }
  foot.append(_el('span', '', `Version ${pageVersion()}`));
  body.append(parts, none, text);

  panel.append(head, body, foot);
  panel.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;
    event.stopPropagation();
    // (first what was searched for)
    if (field.value) { field.value = ''; searchHelp(''); } else closeHelp(true);
  });
  document.body.appendChild(panel);
  return panel;
}

/** What stands by itself in the help and is found by itself: a line of a list or of the keys, a paragraph. */
const HELP_LINES = 'li, .help-topic > p, tr:not(:has(> th))';

/**
 * Show only the lines of the help that have all the words, marked in them.
 *
 * @param {string} term - '' for all of it
 */
function searchHelp(term) {
  const body = document.querySelector('#rbHelpPanel .rb-help-body');
  const words = term.toLowerCase().split(/\s+/).filter(Boolean);
  let found = 0;
  for (const topic of body.querySelectorAll('.help-topic')) {
    // (a word of its heading is one that all its lines have)
    const about = topic.querySelector('h4').textContent.toLowerCase();
    let here = 0;
    for (const line of topic.querySelectorAll(HELP_LINES)) {
      const said = `${about} ${line.textContent.toLowerCase()}`;
      line.hidden = !words.every(word => said.includes(word));
      if (!line.hidden) here++;
    }
    for (const part of topic.querySelectorAll('tbody')) part.hidden = !part.querySelector('tr:has(> td):not([hidden])');
    topic.hidden = !here;
    found += here;
  }
  body.querySelector('.rb-help-parts').hidden = words.length > 0;
  const none = body.querySelector('.rb-help-none');
  none.hidden = !words.length;
  none.textContent = found ? `${found} ${found === 1 ? 'line has' : 'lines have'} ${words.length > 1 ? 'these words' : 'this'}.` : 'Nothing in the help has these words.';
  markInHelp(body, words);
  body.scrollTop = 0;
}

/** The words searched for, marked where they stand, in a browser that can mark a text without changing it. */
function markInHelp(body, words) {
  if (!window.CSS || !CSS.highlights) return;
  CSS.highlights.delete('rb-help-found');
  if (!words.length) return;
  const marks = [];
  const walk = document.createTreeWalker(body, NodeFilter.SHOW_TEXT);
  for (let node = walk.nextNode(); node; node = walk.nextNode()) {
    if (!node.parentElement.closest('.help-topic') || node.parentElement.closest('[hidden]')) continue;
    const text = node.nodeValue.toLowerCase();
    for (const word of words) {
      for (let at = text.indexOf(word); at >= 0; at = text.indexOf(word, at + word.length)) {
        marks.push(new StaticRange({ startContainer: node, startOffset: at, endContainer: node, endOffset: at + word.length }));
      }
    }
  }
  CSS.highlights.set('rb-help-found', new Highlight(...marks));
}

/** The help at one of its parts, with the keyboard on its heading. */
function showHelpTopic(name) {
  const body = document.querySelector('#rbHelpPanel .rb-help-body');
  const topic = body.querySelector(`.help-topic[data-topic="${CSS.escape(name)}"]`);
  if (!topic) return;
  body.scrollTop += topic.getBoundingClientRect().top - body.getBoundingClientRect().top - 8;
  topic.querySelector('h4').focus({ preventScroll: true });
}

/** Open the help, or close it where it is open. */
function toggleHelp() {
  const panel = document.getElementById('rbHelpPanel');
  if (panel && !panel.hidden) closeHelp(true);
  else openHelp();
}

/**
 * @param {string} [topic] - The part to open it at; its start without
 * @param {HTMLElement|null} [from] - What was pressed for it; the ? without
 */
function openHelp(topic = '', from = null) {
  const panel = helpPanel();
  panel.hidden = false;
  _helpFrom = from || document.getElementById('rbHelp');
  document.getElementById('rbHelp').setAttribute('aria-expanded', 'true');
  const field = panel.querySelector('.rb-help-search');
  if (field.value) { field.value = ''; searchHelp(''); }
  panel.querySelector('.rb-help-body').scrollTop = 0;
  if (topic) showHelpTopic(topic);
  else panel.querySelector('.rb-help-close').focus();
}

/** The help at the part an (i) is about; a second press closes it. */
function openHelpAt(topic, from) {
  const panel = document.getElementById('rbHelpPanel');
  if (panel && !panel.hidden && _helpFrom === from) closeHelp(true);
  else openHelp(topic, from);
}

/**
 * @param {boolean} [returnFocus=false] - Whether the keyboard goes back to what opened it
 */
function closeHelp(returnFocus = false) {
  const panel = document.getElementById('rbHelpPanel');
  if (!panel || panel.hidden) return;
  panel.hidden = true;
  const button = document.getElementById('rbHelp');
  button.setAttribute('aria-expanded', 'false');
  const from = _helpFrom;
  _helpFrom = null;
  if (returnFocus) (from && from.isConnected && from.getClientRects().length ? from : button).focus();
}

// Escape closes it from the ? too, which keeps the keyboard while it is open
document.getElementById('rbHelp').addEventListener('keydown', (event) => {
  if (event.key === 'Escape') closeHelp(true);
});

// The tip above the panel names keys too
nameKeys(document);
