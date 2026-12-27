/* ==========================================================================
   ZOTERIFY.HTML, THE PAGE: WHAT IS HANDED OVER

   A file, to where the browser puts what it downloads or to a place that is
   chosen for it; and text, to the clipboard.
   ========================================================================== */
(function (ui) {
  'use strict';

  // What this file uses of the files before it.
  const {
    // zoterify-ui-core.js
    setStatus,
  } = ui;

  /** A file for the user, under a name. */
  function download(name, data, type) {
    const url = URL.createObjectURL(new Blob([data], { type }));
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  }

  /** Text put on the clipboard, and `said` about it. */
  async function copy(text, said) {
    try {
      await navigator.clipboard.writeText(text);
    } catch (e) {
      setStatus('The browser did not let the page copy.', 'error');
      return;
    }
    setStatus(said, 'ok');
  }

  // What the files after this one use of it.
  Object.assign(ui, {
    download, copy,
  });
}(ZFUi));
