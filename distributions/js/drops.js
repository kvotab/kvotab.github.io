/* ==========================================================================
   distributions.html: FILES DROPPED ON THE PAGE

   A file may be dropped anywhere on the page, whichever tab is open: a saved
   set of distributions is opened, anything else goes to the Fit tab as data
   (app.takeFile). While one is held over the page a sign says so. Left to
   itself the browser would open the file in the place of the page.
   ========================================================================== */

/* dragover comes again and again while a file is held over the page; after this long without one, in ms, it has gone. */
const GONE_MS = 600;

export function setupDrops(app) {
  const sign = document.getElementById('dsDropSign');
  let timer = null;
  const holdsFiles = (ev) => !!ev.dataTransfer && [...ev.dataTransfer.types].includes('Files');
  /* a window of the page over the rest takes no file */
  const busy = () => !!document.querySelector('dialog[open]');
  const hide = () => { clearTimeout(timer); sign.hidden = true; };

  document.addEventListener('dragover', (ev) => {
    if (!holdsFiles(ev)) return;
    ev.preventDefault();
    if (busy()) { ev.dataTransfer.dropEffect = 'none'; return; }
    ev.dataTransfer.dropEffect = 'copy';
    sign.hidden = false;
    clearTimeout(timer);
    timer = setTimeout(hide, GONE_MS);
  });
  document.addEventListener('drop', (ev) => {
    hide();
    if (!holdsFiles(ev)) return;
    ev.preventDefault();
    if (busy()) return;
    const entries = [...ev.dataTransfer.items].map((i) => (i.webkitGetAsEntry ? i.webkitGetAsEntry() : null));
    const files = [...ev.dataTransfer.files];
    if (entries.some((e) => e && e.isDirectory)) { app.status('That is a folder: drop a file of data, or a saved set.', 'error'); return; }
    if (files.length > 1) app.status(`One file at a time: ${files[0].name} is the one opened.`);
    if (files.length) app.takeFile(files[0]);
  });
}
