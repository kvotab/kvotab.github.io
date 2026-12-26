/* ==========================================================================
   SMUI.HTML: A FILE FROM A WEB ADDRESS

   File > Open from Web Address… (and Home's button) asks for the address
   of a file on the web, fetches it, and opens it as a file from the disk
   is opened: by its name and its first bytes (SM.app.openFiles).

   The browser fetches the file itself, straight from the address: nothing
   goes by way of this site. The request carries no cookies and not this
   page's address (credentials 'omit', no referrer); the browser names the
   site that asks, as for every file a page reads from another site (the
   Origin header). A page can read
   a file of another site only where that site allows it (its answer's
   Access-Control-Allow-Origin header: GitHub's raw files and many open
   data sites have it); where it does not, the fetch fails as it does for
   an address that cannot be reached, a page cannot tell which, and the
   dialog says both. The address of a file's page on GitHub is read as the
   file's own.

   The file's name is the one the site gives it (Content-Disposition, where
   a page may see it), else the end of the address; a name with no ending
   gets one from what the site says the file is (Content-Type). An answer
   that is a web page is refused: read as text it would make a table of
   markup.

     SM.web.open(app, address, { go })    the dialog, an address in its box
                                          (go: fetched at once)
     SM.web.fetchFile(address, { signal, progress })
                                          a promise of { file, url }
     SM.web.target(address)               the address as it is fetched (a
                                          URL); an Error says what is wrong
   ========================================================================== */
(function (root) {
  'use strict';
  const SM = root.SM || (root.SM = {});
  const { el } = SM.util;

  // a file's ending by what a site says it is, for a name that has none
  const ENDINGS = {
    'text/csv': '.csv', 'text/tab-separated-values': '.tsv', 'text/plain': '.txt', 'application/json': '.json',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': '.xlsx', 'application/x-hdf5': '.h5', 'application/x-hdf': '.h5',
    'application/x-netcdf': '.nc', 'application/x-ipynb+json': '.ipynb', 'text/x-python': '.py', 'application/x-stata-dta': '.dta',
    'application/vnd.ms-excel': '.xls', 'application/vnd.ms-excel.sheet.binary.macroenabled.12': '.xlsb', 'application/vnd.oasis.opendocument.spreadsheet': '.ods',
    'application/x-spss-sav': '.sav', 'application/vnd.apache.parquet': '.parquet', 'application/vnd.apache.arrow.file': '.arrow', 'application/vnd.apache.arrow.stream': '.arrow',
  };

  const LOCAL = /^(localhost|127(\.\d+){3}|\[::1\])$/i;

  function target(address) {
    let text = String(address == null ? '' : address).trim();
    if (!text) throw new Error('Type or paste the address of a file.');
    if (/\s/.test(text)) throw new Error('An address has no blanks in it.');
    // example.org/data.csv: the scheme put before it
    if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(text) && !/^(data|blob|file|javascript|mailto|about):/i.test(text)) text = `https://${text}`;
    let url;
    try { url = new URL(text); } catch (e) { throw new Error('That is not an address a browser can go to.'); }
    if (url.protocol !== 'https:' && url.protocol !== 'http:') throw new Error('A web address begins with https://');
    if (url.protocol === 'http:' && root.location && root.location.protocol === 'https:' && !LOCAL.test(url.hostname)) {
      throw new Error('This page is on https, and a browser lets it read https addresses only. Try the address with https:// at its start.');
    }
    // a file's page on GitHub: the file itself
    const m = url.hostname === 'github.com' ? /^\/([^/]+)\/([^/]+)\/(?:blob|raw)\/(.+)$/.exec(url.pathname) : null;
    if (m) url = new URL(`https://raw.githubusercontent.com/${m[1]}/${m[2]}/${m[3]}`);
    url.hash = '';
    return url;
  }

  // the first bytes of a web page
  function looksLikePage(u8) {
    if (!u8 || !u8.length) return false;
    let s = '';
    for (let i = 0; i < Math.min(u8.length, 600); i++) s += String.fromCharCode(u8[i]);
    return /^(\xef\xbb\xbf)?\s*(<!doctype\s+html|<html[\s>])/i.test(s);
  }

  function nameOf(res, url, type) {
    let name = '';
    const cd = res.headers.get('content-disposition') || '';
    let m = /filename\*\s*=\s*utf-8''([^;]+)/i.exec(cd);
    if (m) { try { name = decodeURIComponent(m[1].trim()); } catch (e) { name = ''; } }
    if (!name) { m = /filename\s*=\s*(?:"([^"]*)"|([^;]+))/i.exec(cd); if (m) name = (m[1] != null ? m[1] : m[2]).trim(); }
    if (!name) {
      let path = url.pathname;
      try { path = new URL(res.url || url.href).pathname; } catch (e) { /* the address asked for */ }
      const last = path.split('/').filter(Boolean).pop() || '';
      try { name = decodeURIComponent(last); } catch (e) { name = last; }
    }
    // a name and nothing else: no folders, nothing a file's name cannot hold
    name = name.split(/[\\/]/).pop().replace(/[\u0000-\u001f\u007f<>:"|?*]/g, '_').trim();
    if (!name) name = url.hostname;
    if (!/\.[A-Za-z0-9]{1,9}$/.test(name) && ENDINGS[type]) name += ENDINGS[type];
    return name;
  }

  async function fetchFile(address, { signal = null, progress = null } = {}) {
    const url = target(address);
    let res;
    try {
      res = await root.fetch(url.href, { signal, credentials: 'omit', referrerPolicy: 'no-referrer', redirect: 'follow' });
    } catch (e) {
      if (e && e.name === 'AbortError') throw e;
      throw new Error(`The file could not be fetched from ${url.hostname}. Either the address is not right or cannot be reached, or the site does not let a web page read its files (most sites do not). In that case download the file with the browser, and open it from the disk.`);
    }
    if (!res.ok) throw new Error(res.status === 404 ? `There is no file at that address: ${url.hostname} answers 404.` : `${url.hostname} answers ${res.status}${res.statusText ? ` ${res.statusText}` : ''}, and no file.`);
    const total = Number(res.headers.get('content-length')) || 0;
    const chunks = [];
    let got = 0;
    if (res.body && res.body.getReader) {
      const reader = res.body.getReader();
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        chunks.push(value);
        got += value.length;
        // (a file sent packed is longer than the length the site names)
        if (progress) progress(got, got <= total ? total : 0);
      }
    } else {
      const all = new Uint8Array(await res.arrayBuffer());
      chunks.push(all);
      got = all.length;
    }
    if (!got) throw new Error('The address answers with an empty file.');
    const type = (res.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
    const name = nameOf(res, url, type);
    // (some programs write a web page's table under the name .xls: that is a data file)
    if ((type === 'text/html' || type === 'application/xhtml+xml' || looksLikePage(chunks[0])) && !/\.xls$/i.test(name)) {
      throw new Error('That address is a web page, not a data file. Look on the page for a link to the file itself (Download, or Raw), and use that link\'s address. A table that the page itself shows can be copied there and pasted here, or opened from the page saved as a file.');
    }
    return { file: new File(chunks, name, type ? { type } : {}), url: url.href };
  }

  const size = (n) => (n < 1e6 ? `${Math.max(1, Math.round(n / 1e3))} kB` : `${(n / 1e6).toFixed(1)} MB`);

  function open(app, address = '', { go = false } = {}) {
    const input = el('input', { type: 'text', inputmode: 'url', class: 'sm-web-address', id: SM.util.uid('f'), autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', placeholder: 'https://' });
    input.value = address || '';
    const says = el('p', { class: 'sm-web-says', role: 'status' });
    const body = el('div', { class: 'sm-web' },
      el('p', { class: 'sm-dialog-lead', text: 'The address of a file on the web: a table (CSV or other text, Excel, SPSS, Stata, SAS, JMP, Parquet, HDF5, MATLAB), or a project, a notebook or a script, as File > Open takes them from the disk. This browser fetches it straight from the address.' }),
      el('div', { class: 'sm-form' }, el('div', { class: 'full' }, el('label', { for: input.id, text: 'Web address' })), el('div', { class: 'full' }, input)),
      says);
    let ctl = null;          // the fetch under way
    let okBtn = null;
    const wrong = (text) => { says.textContent = text; says.classList.add('is-error'); };
    const fetchIt = async () => {
      if (ctl) return false;
      says.classList.remove('is-error');
      let url;
      try { url = target(input.value); } catch (e) { wrong(e.message); input.focus(); return false; }
      const mine = new AbortController();
      ctl = mine;
      if (okBtn) okBtn.disabled = true;
      says.textContent = `Fetching from ${url.hostname}…`;
      try {
        const got = await fetchFile(input.value, { signal: mine.signal, progress: (n, of) => { says.textContent = `Fetching from ${url.hostname}… ${size(n)}${of ? ` of ${size(of)}` : ''}`; } });
        says.textContent = `Opening ${got.file.name}…`;
        const res = await app.openFiles([got.file], { origin: got.url, quiet: true, signal: mine.signal });
        if (res[0] && !res[0].ok) throw new Error(`${got.file.name}: ${res[0].error}`);
        return true;
      } catch (e) {
        if (!(e && e.name === 'AbortError')) wrong(e.message || String(e));      // (aborted: the dialog was closed)
        return false;
      } finally {
        if (ctl === mine) ctl = null;
        if (okBtn) okBtn.disabled = false;
      }
    };
    const dlg = SM.ui.dialog({
      title: 'Open from Web Address', body, narrow: true, info: 'file:web', className: 'sm-web-dialog',
      buttons: [{ label: 'Cancel' }, { label: 'Open', primary: true, action: fetchIt }],
      onClose: () => { if (ctl) ctl.abort(); },
    });
    okBtn = dlg.el.querySelector('.sm-dialog-foot .primary');
    if (go && input.value) okBtn.click();
    return dlg;
  }

  SM.commands.register({
    menu: 'File', label: 'Open from Web Address…', order: 22,
    action: (app) => { open(app); },
    about: 'Opens a file that is on the web, by its address: a table (CSV or other text, Excel, SPSS, Stata, SAS, JMP, Parquet, HDF5, MATLAB), a project, a notebook or a script. The browser fetches it straight from the address, where the site lets a page read it.',
    topics: {
      'file:web': {
        kicker: 'File', title: 'Open from Web Address',
        lead: 'Opens a file that is on the web by its address, as File > Open opens one from the disk: a table (CSV or other delimited text, Excel, OpenDocument, SPSS, Stata, SAS, JMP, Parquet, HDF5, MATLAB), or a table, project, notebook or JSL script of this page. Your browser fetches the file straight from the address; nothing goes by way of this site.',
        sections: [
          { heading: 'The address', list: [
            'The address of the file itself, the one a download link has: it mostly ends in the file\'s name (…/data.csv). An address typed with nothing before the site\'s name gets https:// put before it.',
            'The address of a file\'s page on GitHub (github.com/…/blob/…) is read as the address of the file.',
            'What kind of file it is, is told by the end of its name, by what the site says it is where the name has no ending, and for HDF5 and MATLAB files by their first bytes.',
            'While it is fetched the dialog says how much has come; Cancel, or closing the dialog, stops it.',
          ] },
          { heading: 'When it does not open', list: [
            'A browser lets a page read a file from another site only where that site allows it. GitHub and many sites that publish data do; most others do not. The fetch fails as it does for an address that is wrong or cannot be reached, and a page is not told which. Download the file with the browser and open it from the disk: File > Open, or drop it on the page.',
            'An address that shows a web page, with a download link on it, is not the file: use the address of the link.',
            'This page is on https, and a browser lets it read https addresses only.',
          ] },
          { heading: 'What the site sees', text: 'A request for the file, as for any download: your network address, and when. The page sends no cookies with it, and not the address of this page; the browser names the site that asks, as it does whenever a page reads a file of another site. While **Keep my work in this browser** is ticked, the address goes on the list of recent files (File > Open Recent), which is kept in this browser and nowhere else.' },
        ],
        more: { label: 'Data tables', id: 'help-tables' },
      },
    },
  });

  SM.web = Object.freeze({ open, fetchFile, target });
}(typeof self !== 'undefined' ? self : this));
