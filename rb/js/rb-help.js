/* ==========================================================================
   HELP

   The page's help is the text it opens with (the welcome panel, written in
   rb.html), which a selection takes the place of. The ? at the files bar's
   right end opens it again in a panel at the window's right side, over the
   page and not in its way: the tree and the chart stay as they are, and
   work under it. Escape, the × and the ? close it.
   ========================================================================== */

'use strict';   // see the script manifest in rb.html for why

/** The help panel, made the first time it is opened. */
function helpPanel() {
  let panel = document.getElementById('rbHelpPanel');
  if (panel) return panel;
  panel = document.createElement('aside');
  panel.id = 'rbHelpPanel';
  panel.className = 'rb-help';
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-label', 'Help');
  panel.hidden = true;

  const head = document.createElement('div');
  head.className = 'rb-help-head';
  const title = document.createElement('h3');
  title.textContent = 'Help';
  const close = document.createElement('button');
  close.type = 'button';
  close.className = 'rb-help-close';
  close.setAttribute('aria-label', 'Close the help');
  close.textContent = '×';
  close.addEventListener('click', () => closeHelp(true));
  head.append(title, close);

  const body = document.createElement('div');
  body.className = 'rb-help-body';
  body.tabIndex = 0;
  // The page's own text, as it stood in rb.html when the page was loaded
  // (rb-state.js): nothing of a file's is in it.
  body.innerHTML = INFO_PANEL_DEFAULT_MESSAGE;

  panel.append(head, body);
  panel.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') { event.stopPropagation(); closeHelp(true); }
  });
  document.body.appendChild(panel);
  return panel;
}

/** Open the help, or close it where it is open. */
function toggleHelp() {
  const panel = document.getElementById('rbHelpPanel');
  if (panel && !panel.hidden) closeHelp(true);
  else openHelp();
}

function openHelp() {
  const panel = helpPanel();
  panel.hidden = false;
  const button = document.getElementById('rbHelp');
  if (button) button.setAttribute('aria-expanded', 'true');
  panel.querySelector('.rb-help-body').scrollTop = 0;
  panel.querySelector('.rb-help-close').focus();
}

/**
 * @param {boolean} [returnFocus=false] - Whether the keyboard goes back to the ? that opened it
 */
function closeHelp(returnFocus = false) {
  const panel = document.getElementById('rbHelpPanel');
  if (!panel || panel.hidden) return;
  panel.hidden = true;
  const button = document.getElementById('rbHelp');
  if (button) {
    button.setAttribute('aria-expanded', 'false');
    if (returnFocus) button.focus();
  }
}

// Escape closes it from the ? too, which keeps the keyboard while it is open
(function () {
  const button = document.getElementById('rbHelp');
  if (!button) return;
  button.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') closeHelp(true);
  });
})();
