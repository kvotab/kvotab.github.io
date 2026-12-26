/* ==========================================================================
   MESSAGES

   What the page has told its reader in this visit, kept: a banner is gone
   after some seconds, and of several that come at once the last covers the
   others. Of an error the banner has a Details button, and from then on a
   sign stands in the files bar. Both open the list, with a report of the
   problem to copy or to send by e-mail: the version, the browser, what kinds
   of files are open, and what went wrong. Nothing is sent by the page.

   resources/js/kvot-errors.js is where failures are reported on all of the
   site's pages; this one listens to it.
   ========================================================================== */

'use strict';   // see the script manifest in rb.html for why

/** How many are kept. */
const MESSAGES_KEPT = 100;

/** How long a banner that the reader had the mouse or the keyboard in stays after they have left it, in ms. */
const BANNER_AFTER = 4000;

/** Who a report is written to: the address at the foot of the site's pages. */
const REPORTS_TO = 'pa@kvotab.se';

/** How much of a report goes with a mail link: longer addresses are cut off by some programs, without a word. */
const REPORT_MAILED = 1500;

/**
 * @typedef {Object} Message
 * @property {Date} at
 * @property {'error'|'info'|'success'} tone
 * @property {string} text - What the reader was told; '' where it was kept from them
 * @property {string} context - What was being done, by the name its reporter gave it
 * @property {string} detail - The error, with where in the page it came from
 */

/** What there has been, the first first. @type {Message[]} */
const _messages = [];

/** Of the errors told while the banner has been up: how many. */
let _bannerErrors = 0;

/** An error as a report has it: what it says, and the first few places it came through, without the addresses of the scripts. */
function errorDetail(error) {
  if (!error) return '';
  const said = error.message ? `${error.name || 'Error'}: ${error.message}` : String(error);
  const places = String(error.stack || '').split('\n').filter(line => /:\d+:\d+/.test(line) && !line.includes(error.message || '\0')).slice(0, 5)
    .map(line => line.trim().replace(/\(?\b(?:https?|file|blob|vscode-webview)[^\s)]*?([^/\s)?]+)(?:\?[^:\s)]*)?(:\d+:\d+)\)?/, '$1$2'));
  return [said, ...places].join('\n');
}

/** Keep one, the first of too many going; and show in the bar that there have been errors. */
function keepMessage(message) {
  const kept = { at: new Date(), tone: 'info', text: '', context: '', detail: '', ...message };
  _messages.push(kept);
  if (_messages.length > MESSAGES_KEPT) _messages.shift();
  showMessagesSign();
  return kept;
}

/** The sign in the files bar: there from the first error that the reader was told of. */
function showMessagesSign() {
  const sign = document.getElementById('rbMessages');
  if (!sign) return;
  const errors = _messages.filter(({ tone, text }) => tone === 'error' && text).length;
  sign.hidden = !errors;
  const words = `${errors} ${errors === 1 ? 'message' : 'messages'} of what went wrong: read ${errors === 1 ? 'it' : 'them'}, or report a problem`;
  sign.title = words;
  sign.setAttribute('aria-label', words);
}

/** The banner's own button to the list, of an error; and the banner kept up while its reader is in it. */
function dressBanner(tone) {
  const banner = document.getElementById('failureBanner');
  if (!banner) return;
  let more = banner.querySelector('.failure-banner-more');
  if (!more) {
    more = _el('button', 'failure-banner-more');
    more.type = 'button';
    more.addEventListener('click', () => {
      hideFailureBanner();
      document.getElementById('rbMessages')?.focus();   // (what the keyboard comes back to, the banner being gone)
      openMessages();
    });
    banner.insertBefore(more, banner.querySelector('.failure-banner-close'));
    const stay = () => clearTimeout(_failureBannerTimer);
    const go = () => { clearTimeout(_failureBannerTimer); _failureBannerTimer = setTimeout(hideFailureBanner, BANNER_AFTER); };
    banner.addEventListener('pointerenter', stay);
    banner.addEventListener('focusin', stay);
    banner.addEventListener('pointerleave', go);
    banner.addEventListener('focusout', go);
  }
  if (banner.matches(':hover, :focus-within')) clearTimeout(_failureBannerTimer);
  more.hidden = tone !== 'error';
  more.textContent = _bannerErrors > 1 ? `All ${_bannerErrors} messages` : 'Details';
}

// The site's reporters, heard: they do what they did, and what they are given is kept
(function hearMessages() {
  const report = window.reportFailure;
  const show = window.showFailureBanner;
  let reported = null;   // the failure under report, whose words the banner is given
  window.reportFailure = (context, error, options = {}) => {
    reported = keepMessage({ tone: 'error', context: String(context), detail: errorDetail(error) });
    try {
      report(context, error, options);
      // (what is told whole, the reason in it; the site's own has the error's words in brackets after `userMessage`)
      if (options.told) window.showFailureBanner(options.told);
    } finally { reported = null; }
  };
  window.showFailureBanner = (text, tone = 'error') => {
    const up = document.querySelector('#failureBanner.show');
    if (!up) _bannerErrors = 0;
    if (tone === 'error') _bannerErrors++;
    if (reported) {
      reported.text = String(text);
      showMessagesSign();
    } else {
      keepMessage({ tone, text: String(text) });
    }
    show(text, tone);
    dressBanner(tone);
  };
})();


/* ── what is said of a failure ────────────────────────────────────────── */

/** What browsers say of a request that had no answer, or none that the page may read: Chrome, Firefox and Safari. */
const NO_ANSWER = /^(?:Failed to fetch|NetworkError when attempting to fetch resource\.?|Load failed)$/;

/** What they say where there is no more memory. */
const NO_MEMORY = /allocation failed|out of memory|allocation size overflow|invalid (?:typed )?array (?:buffer )?length/i;

/** What they say of a read past the end of a file's bytes (a DataView's). */
const PAST_END = /outside the bounds|out of bounds access|index that is out of range/i;

/** What a server means by its answer. */
const ANSWERS = [[/^40[13]$/, 'it does not give the file to everyone'], [/^4(?:04|10)$/, 'there is no such file there'],
                 [/^429$/, 'it has been asked too often, and may answer in a while'], [/^5/, 'it is in trouble itself, and may answer later']];

/**
 * Why something failed, in a sentence or two for the reader. What was written
 * for them stands as it is; what the browser or the script itself has thrown
 * is put in words, with what can be done where there is anything.
 *
 * @param {Error|string} error
 * @returns {string}
 */
function whyFailed(error) {
  const said = String((error && error.message) || error || '').trim();
  const kind = (error && error.name) || '';
  if (NO_ANSWER.test(said)) {
    return navigator.onLine === false ? 'There is no connection to the internet.'
      : 'No answer came that the page may read: the address is wrong, the server cannot be reached, or it does not let other sites read its files (CORS). A file that has been downloaded can be opened from this computer.';
  }
  const [, status] = /^HTTP (\d{3})\b/.exec(said) || [];
  if (status) return `The server answered ${said}: ${(ANSWERS.find(([number]) => number.test(status)) || [0, 'it does not give the file'])[1]}.`;
  if (kind === 'RuntimeError' || /^Aborted\(/.test(said)) return 'The part of the page that reads HDF5 has stopped. Load the page again to go on.';
  if (kind === 'NotReadableError') return 'The browser cannot read it: it has been changed or moved since it was chosen, or another program holds it. Choose it again.';
  if (kind === 'NotFoundError') return 'It is no longer where it was.';
  if (PAST_END.test(said)) return 'It ends before all that it says it holds: it is cut short, or damaged.';
  if (NO_MEMORY.test(said)) return 'There is not enough memory for it. Close files that are not needed, or other tabs, and try again.';
  if (['TypeError', 'RangeError', 'ReferenceError', 'InternalError'].includes(kind)) return `It is a fault of this page (${said}).`;
  return said && `${said.charAt(0).toUpperCase()}${said.slice(1)}${/[.!?…]\)?$/.test(said) ? '' : '.'}`;
}

/** The same of a file, whose name its error may begin with: without it. */
function whyNotRead(name, error) {
  const said = String((error && error.message) || error || '').trim();
  const start = [`${name}: `, `${name} could not be read: `].find(words => said.startsWith(words));
  return start ? whyFailed(said.slice(start.length)) : said.startsWith(`${name} `) ? whyFailed(`it${said.slice(name.length)}`) : whyFailed(error);
}

/** What is told of a file that could not be opened (reportFailure's `told`). */
function notOpened(name, error, from = '') {
  return `${name} could not be opened${from}. ${whyNotRead(name, error)}`.trim();
}


/* ── the report ───────────────────────────────────────────────────────── */

/** Which version of the page this is: the day its scripts were last changed; in VS Code, the extension's build. */
function pageVersion() {
  const host = window.KVOT_VSCODE_BUILD;
  if (host) return String(host);
  const days = [...document.scripts].map(script => (/[?&]v=(\d{8})\b/.exec(script.src) || [])[1]).filter(Boolean).sort();
  const last = days[days.length - 1];
  return last ? `${last.slice(0, 4)}-${last.slice(4, 6)}-${last.slice(6)}` : 'unknown';
}

/** An open file in a few words that do not say which it is: "HDF5 (.h5), 14 MB, in memory". */
function fileInReport(fileKey) {
  const file = loadedFiles[fileKey];
  const source = sourceOf(fileKey);
  const size = (source && source.was && source.was.size) || (loadedFileBuffers[fileKey] || {}).byteLength;
  const ending = (/\.\w{1,6}(?:\.gz)?$/.exec((source && source.name) || fileKey) || ['no ending'])[0].toLowerCase();
  return [ending, size ? kvotFormatBytes(size) : '', lazyStateOf(file) ? 'read a piece at a time' : openedOnlyHere(fileKey) ? 'converted as it was opened' : 'in memory',
    source && source.url ? 'from an address' : '', fileStates[fileKey] ? '' : 'not ticked'].filter(Boolean).join(', ');
}

/** The report of a problem: text for its reader to read, change and send. */
function problemReport() {
  const clock = (at) => at.toTimeString().slice(0, 8);
  const full = document.documentElement.classList.contains('rb-full') ? ', full window' : '';
  const told = _messages.filter(({ tone, text }) => tone === 'error' || text);
  return [
    'What I did, and what happened:', '', '',
    `Data Browser, version ${pageVersion()}${window.KVOT_VSCODE_BUILD ? ' (in VS Code)' : ` at ${location.host || 'a copy on this computer'}`}`,
    `Browser: ${navigator.userAgent}`,
    `Window: ${innerWidth} × ${innerHeight}, ${devicePixelRatio} ${devicePixelRatio === 1 ? 'dot' : 'dots'} a pixel, ${isDarkTheme() ? 'dark' : 'light'}${full}`,
    `Files open: ${fileOrder.length ? '' : 'none'}`, ...fileOrder.map(fileKey => `  ${fileInReport(fileKey)}`),
    '', told.length ? 'Messages:' : 'No messages.',
    ...told.map(({ at, tone, text, context, detail }) => [`${clock(at)} ${tone === 'error' ? '' : '(not an error) '}${text || '(not told)'}`,
      ...[context && `in ${context}`, detail].filter(Boolean).flatMap(part => part.split('\n')).map(line => `    ${line}`)].join('\n')),
    '',
  ].join('\n');
}


/* ── the list ─────────────────────────────────────────────────────────── */

/** The dialog, made the first time that it is opened. */
function messagesDialog() {
  let dialog = document.getElementById('messagesDialog');
  if (dialog) return dialog;
  dialog = _el('div', 'url-dialog-overlay');
  dialog.id = 'messagesDialog';
  dialog.style.display = 'none';
  const box = _el('div', 'url-dialog rb-msg-dialog');
  box.setAttribute('role', 'dialog');
  box.setAttribute('aria-modal', 'true');
  box.setAttribute('aria-labelledby', 'messagesDialogTitle');
  const title = _el('h3', '', 'Messages and problem reports');
  title.id = 'messagesDialogTitle';
  const list = _el('ul', 'rb-msg-list');
  list.tabIndex = 0;
  list.setAttribute('aria-label', 'What has gone wrong in this visit');
  const none = _el('p', 'rb-msg-none', 'Nothing has gone wrong in this visit.');
  const name = _el('label', 'rb-msg-label', 'A report of a problem');
  name.htmlFor = 'messagesReport';
  const say = _el('p', '', 'The page sends nothing by itself. Write at the top what you did, read the rest, take out what you like (a file’s name may stand in a message), and copy it or have it in an e-mail.');
  const report = _el('textarea', 'rb-msg-report');
  report.id = 'messagesReport';
  report.spellcheck = false;
  report.rows = 10;

  const buttons = _el('div', 'url-dialog-buttons');
  const status = _el('span', 'python-copied');
  status.setAttribute('role', 'status');
  const button = (className, text, press) => {
    const made = _el('button', `url-btn ${className}`, text);
    made.type = 'button';
    made.addEventListener('click', press);
    return made;
  };
  const clear = button('url-btn-cancel', 'Clear', () => {
    _messages.length = 0;
    showMessagesSign();
    showMessages();
    report.focus();
  });
  clear.title = 'Forget the messages so far';
  const mail = _el('a', 'url-btn url-btn-load', 'Write an e-mail');
  // (its address as it is pressed: the report may have been changed)
  const address = () => {
    const text = report.value;
    const cut = text.length > REPORT_MAILED ? `${text.slice(0, REPORT_MAILED)}\n… (the rest: press Copy, and paste it here)` : text;
    mail.href = `mailto:${REPORTS_TO}?subject=${encodeURIComponent('Data Browser: a problem')}&body=${encodeURIComponent(cut)}`;
  };
  mail.addEventListener('pointerdown', address);   // (so that a menu's Copy has it too)
  mail.addEventListener('click', address);
  mail.href = `mailto:${REPORTS_TO}`;
  buttons.append(status, clear, button('url-btn-cancel', 'Close', closeMessages),
    button('url-btn-cancel', 'Copy', async () => { status.textContent = await rbCopyText(report.value) ? 'Copied' : 'Could not copy: mark the text, and copy it with the keys'; }), mail);

  box.append(title, none, list, name, say, report, buttons);
  dialog.appendChild(box);
  dialog.addEventListener('click', (event) => { if (event.target === dialog) closeMessages(); });
  document.body.appendChild(dialog);
  return dialog;
}

/** What there is, in the dialog: the last error first, and what is not one left to the report. */
function showMessages() {
  const dialog = messagesDialog();
  const list = dialog.querySelector('.rb-msg-list');
  const errors = _messages.filter(({ tone, text }) => tone === 'error' && text).reverse();
  list.replaceChildren(...errors.map(({ at, text, detail, context }) => {
    const line = document.createElement('li');
    const time = _el('time', '', at.toTimeString().slice(0, 5));
    time.dateTime = at.toISOString();
    line.append(time, _el('span', 'rb-msg-text', text));
    if (detail) {
      const fold = _el('details', '');
      fold.append(_el('summary', '', 'Technical details'), _el('pre', '', `in ${context}\n${detail}`));
      line.appendChild(fold);
    }
    return line;
  }));
  list.hidden = !errors.length;
  dialog.querySelector('.rb-msg-none').hidden = !!errors.length;
  dialog.querySelector('.rb-msg-report').value = problemReport();
  dialog.querySelector('.python-copied').textContent = '';
}

/** Open the list of messages, with a report of a problem under it. */
function openMessages() {
  showMessages();
  const dialog = messagesDialog();
  const report = dialog.querySelector('.rb-msg-report');
  putDialogUp(dialog, closeMessages, report);
  // (where what was done is to be written)
  report.setSelectionRange(31, 31);
  report.scrollTop = 0;
}

function closeMessages() {
  putDialogAway(messagesDialog());
}
