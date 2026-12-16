/* ==========================================================================
   ENSDF DATABASES IN A PAGE'S MENU

   What a page that reads ENSDF offers of it in its menu of databases, what
   it says of a release that is at NNDC but not here, and how it takes the
   files a visitor opens. The Chart of Nuclides (ensdf.html) and
   Radionuclide Decay Chains (rdc.html) both have such a menu, and offer the
   same releases in the same words. Where the databases come from is
   ensdf-sources.js.

     entries()      the menu's ENSDF entries, in three groups
     optgroups()    groups of entries as the menu's markup
     afterRead()    what the menu holds once files a visitor opened are read
     getDialog()    the dialog for a release to download from NNDC
     showGet()      that dialog shown in the page's <dialog>
     closeGet()     and closed
     filesToRead()  of the files chosen or dropped, those to read
     dropFiles()    files dropped anywhere on the page opened

   One global, KVOT_ENSDF_MENU. Needs kvot-safe.js (kvotEscapeHtml,
   kvotFileTooLarge) and kvot-errors.js (notifyUser), when it is called.
   ========================================================================== */
(function () {
  'use strict';

  const esc = (s) => kvotEscapeHtml(s);

  /**
   * The menu's ENSDF entries: the releases on this site, those opened in
   * this browser (the newest first, and one this browser would not keep,
   * for this visit), and the rest of NNDC's archive, less what is to hand.
   * @param {Object} have - {releases, stored, transient, archive}, as
   *   ensdf-sources.js gives them; archive null while it is not to be listed
   * @returns {{here: Array, opened: Array, nndc: Array}} lists of {value, text}
   */
  function entries(have) {
    const here = have.releases.map((r) => ({ value: `b:${r.id}`, text: `${r.label} (on this site)` }));
    const opened = have.stored.slice().sort((p, q) => q.opened - p.opened)
      .map((s) => ({ value: `s:${s.key}`, text: `${s.label} (opened ${new Date(s.opened).toISOString().slice(0, 10)})` }));
    if (have.transient) opened.push({ value: have.transient.key, text: `${have.transient.label} (opened)` });
    const labels = new Set(have.releases.concat(have.stored, have.transient ? [have.transient] : []).map((r) => r.label));
    /* No longer than "(on this site)": a menu is as wide as its widest entry. */
    const nndc = ((have.archive && have.archive.releases) || []).filter((r) => !labels.has(r.label)).map((r) => ({
      value: `n:${r.id}`,
      text: r.label + (r.missing ? ' (incomplete)' : r.files.length > 1 ? ` (${r.files.length} parts)` : ''),
    }));
    return { here, opened, nndc };
  }

  /**
   * Groups of entries as a <select>'s markup; a group with none is left out.
   * @param {Array} groups - [label, entries] pairs
   * @returns {string}
   */
  function optgroups(groups) {
    return groups.map(([label, list]) => (list.length
      ? `<optgroup label="${esc(label)}">${list.map((o) => `<option value="${esc(o.value)}">${esc(o.text)}</option>`).join('')}</optgroup>`
      : '')).join('');
  }

  /**
   * What the menu holds once files a visitor opened have been read: every
   * database now kept in this browser, or, where the browser would not keep
   * this one, it for this visit.
   * @param {Object} have - {stored, transient}, changed in place
   * @param {Object} res - what ensdf-sources.js read() gave for the files
   */
  function afterRead(have, res) {
    if (res.stored) { have.stored = res.stored; return; }
    have.stored = have.stored.filter((x) => x.key !== res.key);
    have.transient = { key: res.src.key, label: res.src.label, src: res.src };
  }

  /**
   * A release in NNDC's archive that is not to hand: which file or files to
   * download -- before 2022 a release came in parts by mass number -- and
   * the way to open them once they are here.
   * @param {Object} archive - NNDC's archive, as ensdf-sources.js gives it
   * @param {string} id - the release's id in it
   * @param {Object} page - the page's own classes and words: dim and warn,
   *   the classes of the small print and of a warning; list, the class of
   *   the list of parts ('' for none); lacks, what a missing part leaves
   *   ("so <lacks> no nuclides there"); kept, where it is offered once opened
   * @returns {{title: string, body: string, button: string}|null} the body
   *   as markup, or null for a release the archive does not list
   */
  function getDialog(archive, id, page) {
    const rel = archive && archive.releases.find((r) => r.id === id);
    if (!rel) return null;
    const many = rel.files.length > 1;
    const dash = (range) => range.replace('-', '–');
    const link = (f, i) => `<a href="${esc(archive.base + f)}" target="_blank" rel="noopener noreferrer" download>${esc(f.split('/').pop())}</a>`
      + (rel.parts ? ` <span class="${page.dim}">A = ${esc(dash(rel.parts[i]))}</span>` : '');
    const files = many
      ? `<ul${page.list ? ` class="${page.list}"` : ''}>${rel.files.map((f, i) => `<li>${link(f, i)}</li>`).join('')}</ul>`
      : link(rel.files[0], 0);
    return {
      title: `${rel.label} from NNDC`,
      body: '<p>This release is not on this site. Download it from NNDC’s archive and open it here: the page reads it in your browser, in a few seconds, and uploads nothing. It cannot fetch the release for you, as NNDC’s server does not let other sites read its files.</p>'
        + `<ol><li>Download ${many ? `its ${rel.files.length} parts, one for each range of mass numbers:${files}` : `${files}.`}</li>`
        + `<li>Choose <b>Open the downloaded ${many ? 'files' : 'file'}…</b>${many ? ' and pick the parts together' : ''}, or drop ${many ? 'them' : 'it'} on the page.</li></ol>`
        + (rel.missing ? `<p class="${page.warn}">NNDC lists no part of this release for A = ${esc(rel.missing.map(dash).join(', '))}, so ${page.lacks} no nuclides there.</p>` : '')
        + `<p class="${page.dim}">It is then kept in this browser, ${page.kept}, until you choose Forget.</p>`,
      button: `Open the downloaded ${many ? 'files' : 'file'}…`,
    };
  }

  /**
   * The dialog for a release that is not to hand, shown: getDialog()'s
   * title, body and button in the page's <dialog id="`id`">, whose parts
   * are `id`Title, `id`Body and `id`Open. Nothing for a release the
   * archive does not list.
   * @param {string} id - the <dialog>'s id
   * @param {Object} archive
   * @param {string} release - the release's id in the archive
   * @param {Object} page - the page's classes and words, as getDialog() takes them
   */
  function showGet(id, archive, release, page) {
    const get = getDialog(archive, release, page);
    if (!get) return;
    document.getElementById(`${id}Title`).textContent = get.title;
    document.getElementById(`${id}Body`).innerHTML = get.body;
    document.getElementById(`${id}Open`).textContent = get.button;
    const dlg = document.getElementById(id);
    if (!dlg.open) dlg.showModal();
  }

  /** The <dialog id="`id`"> closed, if it is open. */
  function closeGet(id) {
    const dlg = document.getElementById(id);
    if (dlg.open) dlg.close();
  }

  /**
   * Of the files a visitor chose or dropped, those to read: the ones that
   * hold something, or null if none does or, together, they are more than
   * the page reads (the visitor is told so). `before` runs once there is a
   * file to read and before its size is judged: the pages close their NNDC
   * dialog there.
   * @param {FileList|Array<File>} files
   * @param {Function} before
   * @returns {Array<File>|null}
   */
  function filesToRead(files, before) {
    const list = Array.from(files || []).filter((f) => f && f.size);
    if (!list.length) return null;
    before();
    const total = list.reduce((t, f) => t + f.size, 0);
    const limit = kvotFileTooLarge({ name: list.length === 1 ? list[0].name : 'The selection', size: total }, 1024 * 1024 * 1024);
    if (limit.tooLarge) { notifyUser(limit.reason); return null; }
    return list;
  }

  /**
   * Files dropped anywhere on the page are opened: `mark` carries the class
   * `cls` while files are held over the page, and `open` is given the files
   * dropped.
   * @param {Element} mark
   * @param {string} cls
   * @param {Function} open
   */
  function dropFiles(mark, cls, open) {
    let depth = 0;
    const holdsFiles = (ev) => !!ev.dataTransfer && Array.from(ev.dataTransfer.types || []).includes('Files');
    const body = document.body;
    body.addEventListener('dragenter', (ev) => { if (!holdsFiles(ev)) return; depth++; mark.classList.add(cls); ev.preventDefault(); });
    body.addEventListener('dragover', (ev) => { if (holdsFiles(ev)) ev.preventDefault(); });
    body.addEventListener('dragleave', () => { depth = Math.max(0, depth - 1); if (!depth) mark.classList.remove(cls); });
    body.addEventListener('drop', (ev) => {
      depth = 0;
      mark.classList.remove(cls);
      if (!ev.dataTransfer || !ev.dataTransfer.files.length) return;
      ev.preventDefault();
      open(ev.dataTransfer.files);
    });
  }

  window.KVOT_ENSDF_MENU = { entries, optgroups, afterRead, getDialog, showGet, closeGet, filesToRead, dropFiles };
})();
